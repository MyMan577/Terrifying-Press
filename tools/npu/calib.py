# Calibration data for 8-bit NPU builds: a few clips of synthetic music (bass, chords, a voice-like line, drums, at varied
# levels up to full scale), fed through the model's own front end as the app does, then through the whole model on the CPU;
# every NPU piece's inputs are written as raw float32 files with one input list per piece (<base>_r<k>.il.txt), which
# qairt-quantizer reads to set each activation's range. 8-bit weights alone do not need it; 16-bit activations do.
# Usage: calib.py <demucs|scnet|rofo> <base>_renamed.onnx <base>_plan.json <base> [clips]
import sys, os, json, numpy as np, onnx, onnxruntime as ort
from onnx import helper, TensorProto
kind, full, planf, base = sys.argv[1:5]; CLIPS = int(sys.argv[5]) if len(sys.argv) > 5 else 4
SR = 44100
def music(L, seed):
    r = np.random.default_rng(seed); t = np.arange(L) / SR; y = np.zeros((2, L))
    bpm = r.uniform(80, 160); beat = 60 / bpm; root = 55 * 2 ** (r.integers(0, 12) / 12)
    nb = int(L / SR / beat) + 1
    for b in range(nb):                               # bass, chords and a sung-like line, one change a beat
        s, e = int(b * beat * SR), min(L, int((b + 1) * beat * SR))
        if s >= L: break
        tt = t[s:e] - t[s]; env = np.exp(-tt * r.uniform(1, 4))
        deg = [0, 3, 5, 7, 10][r.integers(0, 5)]
        f = root * 2 ** (deg / 12)
        y[:, s:e] += 0.3 * np.tanh(2 * np.sin(2 * np.pi * f * tt)) * env
        for iv in (0, 4, 7, 12):
            pan = r.uniform(.3, 1)
            c = sum(np.sin(2 * np.pi * f * 4 * 2 ** (iv / 12) * h * tt + r.uniform(0, 6)) / h ** 1.3 for h in range(1, 9)) * .05
            y[0, s:e] += c * pan; y[1, s:e] += c * (1.3 - pan)
        fv = f * 8 * 2 ** (r.integers(-5, 8) / 12) * (1 + .01 * np.sin(2 * np.pi * 5.5 * tt))
        ph = np.cumsum(2 * np.pi * fv / SR); saw = sum(np.sin(h * ph) / h for h in range(1, 30))
        v = np.zeros_like(saw)
        for fm, bw in ((700, 80), (1200, 90), (2600, 120)):   # formants: a two-pole resonator each
            R = np.exp(-np.pi * bw / SR); a1, a2 = -2 * R * np.cos(2 * np.pi * fm / SR), R * R; o1 = o2 = 0.
            out = np.empty_like(saw)
            for i, x in enumerate(saw): o = x - a1 * o1 - a2 * o2; out[i] = o; o2, o1 = o1, o
            v += out
        v *= .2 / (np.abs(v).max() + 1e-9) * min(1, tt[-1] * 20) * r.uniform(0, 1.5)
        y[:, s:e] += v
        k = min(e - s, 6000); kk = np.arange(k)
        if b % 2 == 0: y[:, s:s + k] += .6 * np.sin(2 * np.pi * (50 + 80 * np.exp(-kk / 300)) * kk / SR) * np.exp(-kk / 1500)
        else: y[:, s:s + k] += .25 * r.standard_normal((2, k)) * np.exp(-kk / 1200)
        for hh in range(2):
            h0 = s + hh * (e - s) // 2; k = min(L - h0, 1500)
            if k > 0: y[:, h0:h0 + k] += .08 * np.diff(r.standard_normal((2, k + 1)), axis=1) * np.exp(-np.arange(k) / 300)
    y *= r.uniform(.3, .99) / (np.abs(y).max() + 1e-9)
    return y.astype(np.float32)
m = onnx.load(full); g = m.graph
xi = g.input[0]; shape = [d.dim_value for d in xi.type.tensor_type.shape.dim]
def frontend(a):
    if kind == 'demucs': return a[None]
    if kind == 'scnet':                               # StemNative.scnet: mean/deviation normalized, n 4096 hop 1024, no window, / sqrt(n)
        F, T, n, hop = shape[2], shape[3], 4096, 1024
        mono = a.mean(0); a = (a - mono.mean()) / (mono.std(ddof=1) + 1e-8)
        p = np.pad(a, ((0, 0), (n // 2, n // 2)), mode='reflect')
        fr = np.stack([p[:, t * hop:t * hop + n] for t in range(T)], 1)              # [2, T, n]
        S = np.fft.rfft(fr, axis=-1) / np.sqrt(n)                                    # [2, T, F]
        X = np.stack([S.real, S.imag], 1).transpose(0, 1, 3, 2).reshape(1, 4, F, T)  # (channel, re/im), f, t
        return X.astype(np.float32)
    if kind == 'rofo':                                # StemNative.rofo: Hann, n 2048, hop 512, centered, [1, T, (f, re/im, channel)]
        T, n, hop = shape[1], 2048, 512
        p = np.pad(a, ((0, 0), (n // 2, n // 2)), mode='reflect'); w = np.hanning(n + 1)[:-1]
        fr = np.stack([p[:, t * hop:t * hop + n] * w for t in range(T)], 1)
        S = np.fft.rfft(fr, axis=-1)                                                 # [2, T, F]
        X = np.stack([S.real, S.imag], -1).transpose(1, 2, 3, 0).reshape(1, T, -1)
        return X.astype(np.float32)
    raise SystemExit('kind: demucs, scnet or rofo')
need = shape[-1] if kind == 'demucs' else (shape[3] - 1) * 1024 if kind == 'scnet' else (shape[1] - 1) * 512
plan = json.load(open(planf))["runs"]
names = sorted({i for p in plan for i in p["ins"]})
have = {o.name for o in g.output}
for nm in names:
    if nm not in have and nm != xi.name: g.output.append(helper.make_tensor_value_info(nm, TensorProto.FLOAT, None))
so = ort.SessionOptions(); so.log_severity_level = 3; so.graph_optimization_level = ort.GraphOptimizationLevel.ORT_DISABLE_ALL
s = ort.InferenceSession(m.SerializeToString(), so, providers=["CPUExecutionProvider"])
outs = [o.name for o in s.get_outputs()]
d = os.path.abspath(base + "_cal"); os.makedirs(d, exist_ok=True)
lines = {p["run"]: [] for p in plan}
for c in range(CLIPS):
    x = frontend(music(need, 100 + c))
    vals = dict(zip(outs, s.run(None, {xi.name: x}))); vals[xi.name] = x
    for nm in names: vals[nm].astype('<f4').tofile(f"{d}/c{c}_{nm}.raw")
    for p in plan: lines[p["run"]].append(" ".join(f"{nm}:={d}/c{c}_{nm}.raw" for nm in p["ins"]))
    print(f"clip {c}: input peak {float(np.abs(x).max()):.3f}")
for k, ls in lines.items(): open(f"{base}_r{k}.il.txt", "w").write("\n".join(ls) + "\n")
print(f"calibration: {CLIPS} clips, {len(lines)} input lists")
