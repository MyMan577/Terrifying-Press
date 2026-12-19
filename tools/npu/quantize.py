# 8-bit weights for the NPU pieces of a model cut by split_runs.py (MDX-Net path models: spectrogram in, spectrogram out).
# Each piece is calibrated on music (the spectrograms the app feeds the model: tools/npu/calib_spec.py), quantized to QDQ ONNX with
# ONNX Runtime's settings for the Qualcomm NPU (8-bit symmetric weights per channel, as the converter requires, activations 8 or 16 bits), and written over the piece
# file; build.sh converts the pieces listed in <base>_quantized.txt with qairt-quantizer, which takes those encodings. A piece given
# 0 bits stays float (16-bit on the NPU). Then the whole model is run on the CPU, float pieces against these, on music the
# calibration did not see, and the build stops when the output drifts too far (MIN_SNR dB, signal to difference, worst clip).
# Usage: quantize.py <base> <calib.npz> <eval.npz> <bits: one value, or one per piece, e.g. 0,16,16,16,16,0>
# Measured for MDX23C InstVoc HQ (Dec 2026): all 8-bit -22 dB (unusable), 16-bit activations everywhere 3.8 dB on a quiet-vocal clip,
# first and last pieces float 30.2 dB worst / 38.2 mean.
import sys, os, json, gc, numpy as np, onnx, onnxruntime as ort
from onnxruntime.quantization import QuantType, quantize, CalibrationDataReader
from onnxruntime.quantization.execution_providers.qnn import get_qnn_qdq_config
base, calib, evalf = sys.argv[1], sys.argv[2], sys.argv[3]
ACTS = [int(a) for a in (sys.argv[4] if len(sys.argv) > 4 else "8").split(",")]   # activation bits: one value, or one per piece
MIN_SNR = float(os.environ.get("MIN_SNR", "25"))
import re
KEEP = re.compile(os.environ["QFLOAT"]) if os.environ.get("QFLOAT") else None   # nodes left in float (16-bit on the NPU)
WORK = os.environ.get("QWORK", base + "_q")
os.makedirs(WORK, exist_ok=True)
plan = json.load(open(base + "_plan.json"))
assert all(k == "npu" for k, _ in plan["order"]), "pieces with CPU ops between them are not handled here"
runs = sorted(plan["runs"], key=lambda r: r["run"])
so = ort.SessionOptions(); so.enable_cpu_mem_arena = False; so.log_severity_level = 3
def sess(f): return ort.InferenceSession(f, so, providers=["CPUExecutionProvider"])
gin = onnx.load(f"{base}_r{runs[0]['run']}.onnx", load_external_data=False).graph.input[0].name

def store(tag, i, name, a): np.save(os.path.join(WORK, f"{tag}{i}_{name}.npy"), a)
def load(tag, i, name): return np.load(os.path.join(WORK, f"{tag}{i}_{name}.npy"), mmap_mode="r")
def drop(tag, n, keep):
    for f in os.listdir(WORK):
        if f.startswith(tag) and f.endswith(".npy") and f.split("_", 1)[1][:-4] not in keep: os.remove(os.path.join(WORK, f))

class Reader(CalibrationDataReader):
    def __init__(self, ins, n): self.ins, self.n, self.i = ins, n, 0
    def get_next(self):
        if self.i >= self.n: return None
        d = {k: np.ascontiguousarray(load("c", self.i, k)) for k in self.ins}; self.i += 1; return d
    def rewind(self): self.i = 0

X = np.load(calib)["x"]; NC = len(X); QUANTIZED = []
for i in range(NC): store("c", i, gin, X[i:i + 1].astype(np.float32))
del X
need_later = lambda k: {t for r in runs[k + 1:] for t in r["ins"]}
for k, r in enumerate(runs):
    f = f"{base}_r{r['run']}.onnx"; fl = os.path.join(WORK, os.path.basename(f))
    if not os.path.exists(fl): os.replace(f, fl)            # keep the float piece; the quantized one takes its name
    if k + 1 < len(runs):                                   # the float piece's outputs: the next pieces' calibration input
        s = sess(fl)
        for i in range(NC):
            ys = s.run(None, {t: np.ascontiguousarray(load("c", i, t)) for t in r["ins"]})
            for o, y in zip([o.name for o in s.get_outputs()], ys): store("c", i, o, y)
        del s; gc.collect()
    ACT = ACTS[k] if len(ACTS) > 1 else ACTS[0]
    if ACT == 0:                                            # this piece stays in float (16-bit on the NPU)
        import shutil; shutil.copyfile(fl, f); print(f"{f}: left in float", flush=True)
        drop("c", NC, need_later(k)); gc.collect(); continue
    QUANTIZED.append(os.path.basename(f)[:-5])
    w = QuantType.QUInt16 if ACT == 16 else QuantType.QUInt8
    ex = [n.name for n in onnx.load(fl, load_external_data=False).graph.node if KEEP and KEEP.search(n.name)]
    cfg = get_qnn_qdq_config(fl, Reader(r["ins"], NC), activation_type=w, weight_type=QuantType.QInt8, weight_symmetric=True, per_channel=True, nodes_to_exclude=ex or None)
    quantize(fl, f, cfg)
    print(f"{f}: quantized (activations {ACT}-bit, weights 8-bit per channel, {len(ex)} nodes left in float), {os.path.getsize(f) / 1e6:.0f} MB", flush=True)
    drop("c", NC, need_later(k)); gc.collect()

open(base + "_quantized.txt", "w").write("\n".join(QUANTIZED) + "\n")   # build.sh converts these with the quantizer

# End to end on held-out music: float pieces vs quantized pieces, output spectrogram SNR per clip
E = np.load(evalf)["x"]; snrs = []
for i in range(len(E)):
    outs = {}
    for tag, path in (("f", lambda r: os.path.join(WORK, os.path.basename(f"{base}_r{r['run']}.onnx"))), ("q", lambda r: f"{base}_r{r['run']}.onnx")):
        t = {gin: E[i:i + 1].astype(np.float32)}
        for r in runs:
            s = sess(path(r)); ys = s.run(None, {x: t[x] for x in r["ins"]})
            t.update(zip([o.name for o in s.get_outputs()], ys)); del s
            for x in list(t):
                if x not in need_later(runs.index(r)) and x not in r["outs"]: del t[x]
        outs[tag] = t[runs[-1]["outs"][0]] if len(runs[-1]["outs"]) == 1 else None
        gc.collect()
    ref, q = outs["f"], outs["q"]
    snr = 10 * np.log10(np.sum(ref.astype(np.float64) ** 2) / max(np.sum((ref.astype(np.float64) - q) ** 2), 1e-30))
    snrs.append(snr); print(f"held-out clip {i}: {snr:.1f} dB from the float model", flush=True)
print(f"8-bit vs float: worst {min(snrs):.1f} dB, mean {np.mean(snrs):.1f} dB (limit {MIN_SNR} dB)")
if min(snrs) < MIN_SNR: sys.exit("the 8-bit model is too far from the float one")
