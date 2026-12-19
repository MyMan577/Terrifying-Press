# 8-bit weights for the NPU pieces of a model cut by split_runs.py (no CPU ops between pieces: MDX23C, Demucs, RoFormers).
# Each piece is calibrated on music (the input the app feeds the model: tools/npu/calib.py), quantized to QDQ ONNX with
# ONNX Runtime's settings for the Qualcomm NPU (8-bit symmetric weights per channel, as the converter requires, activations 8 or 16 bits), and written over the piece
# file; build.sh converts the pieces listed in <base>_quantized.txt with qairt-quantizer, which takes those encodings. A piece given
# 0 bits stays float (16-bit on the NPU). Then the whole model is run on the CPU, float pieces against these, on music the
# calibration did not see, and the build stops when the output drifts too far (MIN_SNR dB, signal to difference, worst clip).
# Usage: quantize.py <base> <calib.npz> <eval.npz> <bits: one value, one per piece (e.g. 0,16,16,16,16,0), or edges>
# Measured for MDX23C InstVoc HQ (Dec 2026): all 8-bit -22 dB (unusable), 16-bit activations everywhere 3.8 dB on a quiet-vocal clip,
# first and last pieces float 30.2 dB worst / 38.2 mean.
import sys, os, json, gc, numpy as np, onnx, onnxruntime as ort
from onnxruntime.quantization import QuantType, quantize, CalibrationDataReader
from onnxruntime.quantization.execution_providers.qnn import get_qnn_qdq_config
base, calib, evalf = sys.argv[1], sys.argv[2], sys.argv[3]
SPEC = sys.argv[4] if len(sys.argv) > 4 else "8"   # activation bits: one value, one per piece, or "edges" (first and last float, the rest 16)
MIN_SNR = float(os.environ.get("MIN_SNR", "25"))
import re
KEEP = re.compile(os.environ["QFLOAT"]) if os.environ.get("QFLOAT") else None   # nodes left in float (16-bit on the NPU)
WORK = os.environ.get("QWORK", base + "_q")
os.makedirs(WORK, exist_ok=True)
plan = json.load(open(base + "_plan.json"))
assert all(k == "npu" for k, _ in plan["order"]), "pieces with CPU ops between them are not handled here"
runs = sorted(plan["runs"], key=lambda r: r["run"])
ACTS = [0] + [16] * (len(runs) - 2) + [0] if SPEC == "edges" else [int(a) for a in SPEC.split(",")]
assert len(runs) > 2 or SPEC != "edges", "edges needs at least 3 pieces"
so = ort.SessionOptions(); so.enable_cpu_mem_arena = False; so.log_severity_level = 3

# Calibration without ONNX Runtime's augmented graph: that graph keeps every activation of a piece alive at once (a RoFormer piece
# needed well over 24 GB and the runner was shut down). Here the float piece is run with a few of its tensors as outputs at a
# time, up to CHUNK_MB of them, and each tensor's min and max are kept. Same ranges, more runs.
import importlib
from onnxruntime.quantization import calibrate as _cal
CHUNK_MB = int(os.environ.get("CHUNK_MB", "3000"))
PIECE = [None]   # the float piece being calibrated (set before each quantize call)
def _aug(self):
    self._tensors, _ = self.select_tensors_to_calibrate(self.model); self._ranges = {}
def _no_session(self): self.infer_session = None
def _collect(self, reader):
    feeds = []
    while True:
        d = reader.get_next()
        if not d: break
        feeds.append(d)
    m = onnx.load(PIECE[0]); inferred = onnx.shape_inference.infer_shapes(m, data_prop=True).graph
    shp = {v.name: [d.dim_value for d in v.type.tensor_type.shape.dim] for v in list(inferred.value_info) + list(inferred.output)}
    gin_names = {i.name for i in m.graph.input}
    def upd(t, a):
        a = np.asarray(a); mn, mx = float(np.nanmin(a)), float(np.nanmax(a)); o = self._ranges.get(t)
        self._ranges[t] = (min(mn, o[0]), max(mx, o[1])) if o else (mn, mx)
    todo = []
    for t in sorted(self._tensors):
        if t in gin_names:
            for d in feeds: upd(t, d[t])
        else: todo.append(t)
    chunks, cur, size = [], [], 0
    for t in todo:
        b = 4 * int(np.prod(shp[t])) if shp.get(t) and all(shp[t]) else 64 << 20
        if cur and size + b > CHUNK_MB << 20: chunks.append(cur); cur, size = [], 0
        cur.append(t); size += b
    if cur: chunks.append(cur)
    for c in chunks:
        g = m.graph; del g.output[:]; g.output.extend(onnx.helper.make_empty_tensor_value_info(t) for t in c)
        s = ort.InferenceSession(m.SerializeToString(), so, providers=["CPUExecutionProvider"])
        for d in feeds:
            for t, a in zip(c, s.run(c, d)): upd(t, a)
        del s; gc.collect()
    print(f"  calibrated {len(self._ranges)} tensors in {len(chunks)} passes over {len(feeds)} clips", flush=True)
def _compute(self):
    r = {}
    for t, (mn, mx) in self._ranges.items():
        if self.symmetric: mx = max(abs(mn), abs(mx)); mn = -mx
        r[t] = (np.array([mn], np.float32), np.array([mx], np.float32))
    self.calibrate_tensors_range = _cal.TensorsData(_cal.CalibrationMethod.MinMax, r); return self.calibrate_tensors_range
_cal.MinMaxCalibrater.augment_graph = _aug
_cal.MinMaxCalibrater.create_inference_session = _no_session
_cal.MinMaxCalibrater.collect_data = _collect
_cal.MinMaxCalibrater.compute_data = _compute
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
    # Stay float: LayerNormalization (ONNX Runtime's QNN settings refuse it with per-channel weights) and Mul by a constant vector
    # and bias-less depthwise convs (qairt-quantizer cannot quantize them per channel: "no bias info"; Demucs' scales, chan_conv.py)
    pm = onnx.load(fl, load_external_data=False)
    const = {t.name for t in pm.graph.initializer if int(np.prod(t.dims)) > 1}   # constants, also when made by nodes (Constant, Unsqueeze...)
    for n in pm.graph.node:
        if n.op_type == "Constant" or (n.input and all(i in const or not i for i in n.input)): const.update(n.output)
    ex = [n.name for n in pm.graph.node if (KEEP and KEEP.search(n.name)) or n.op_type == "LayerNormalization"
          or (n.op_type == "Mul" and any(i in const for i in n.input))
          or (n.op_type == "Conv" and len(n.input) < 3 and any(a.name == "group" and a.i > 1 for a in n.attribute))]   # chan_conv.py's bias-less depthwise scales
    del pm
    cfg = get_qnn_qdq_config(fl, Reader(r["ins"], NC), activation_type=w, weight_type=QuantType.QInt8, weight_symmetric=True, per_channel=True, nodes_to_exclude=ex or None)
    PIECE[0] = fl
    try: print(f"{f}: calibrating, {int(open('/proc/meminfo').read().split('MemAvailable:')[1].split()[0]) // 1024} MB free", flush=True)
    except Exception: pass
    quantize(fl, f, cfg)
    print(f"{f}: quantized (activations {ACT}-bit, weights 8-bit per channel, {len(ex)} nodes left in float), {os.path.getsize(f) / 1e6:.0f} MB", flush=True)
    drop("c", NC, need_later(k)); gc.collect()

open(base + "_quantized.txt", "w").write("\n".join(QUANTIZED) + "\n")   # build.sh converts these with the quantizer

# End to end on held-out music: float pieces against quantized ones, every model output, signal to difference per clip.
# EVAL_MASK=1 (RoFormer: complex masks [1, S, T, 4100] for an input [1, T, 4100]): compared as mask x input, the stems themselves.
outs_names = [o.name for o in onnx.load(base + "_renamed.onnx", load_external_data=False).graph.output]
E = np.load(evalf)["x"]; snrs = []
for i in range(len(E)):
    res = {}
    for tag, path in (("f", lambda r: os.path.join(WORK, os.path.basename(f"{base}_r{r['run']}.onnx"))), ("q", lambda r: f"{base}_r{r['run']}.onnx")):
        t = {gin: E[i:i + 1].astype(np.float32)}
        for k, r in enumerate(runs):
            s = sess(path(r)); ys = s.run(None, {x: t[x] for x in r["ins"]})
            t.update(zip([o.name for o in s.get_outputs()], ys)); del s
            for x in list(t):
                if x not in need_later(k) and x not in outs_names: del t[x]
        y = [t[o].astype(np.float64) for o in outs_names]
        if os.environ.get("EVAL_MASK"):
            X = E[i].astype(np.float64).reshape(1, 1, *E[i].shape[-2:-1], -1, 2); X = X[..., 0] + 1j * X[..., 1]
            y = [((m.reshape(*m.shape[:-1], -1, 2)[..., 0] + 1j * m.reshape(*m.shape[:-1], -1, 2)[..., 1]) * X) for m in y]
        res[tag] = y; gc.collect()
    num = sum(np.sum(np.abs(a) ** 2) for a in res["f"]); den = sum(np.sum(np.abs(a - b) ** 2) for a, b in zip(res["f"], res["q"]))
    snr = 10 * np.log10(num / max(den, 1e-30)); snrs.append(snr); print(f"held-out clip {i}: {snr:.1f} dB from the float model", flush=True)
print(f"8-bit vs float: worst {min(snrs):.1f} dB, mean {np.mean(snrs):.1f} dB (limit {MIN_SNR} dB)")
if min(snrs) < MIN_SNR: sys.exit("the 8-bit model is too far from the float one")
