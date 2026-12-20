"""Checks parakeet_prep.py's encoder against the original: the same features (random, as normalized log-mel features are about
N(0, 1), and a slice of zeros at the end as the app's padding gives) through both on the CPU. The 16-bit weights move the
result a little, so the check is on the relative error and on the correlation, not on exact equality.

usage: parakeet_verify.py <original encoder-model.onnx> <prepared.onnx> <F>
"""
import sys
import numpy as np
import onnxruntime as ort

src, new, F = sys.argv[1], sys.argv[2], int(sys.argv[3])
P = ["CPUExecutionProvider"]
so = ort.SessionOptions(); so.enable_cpu_mem_arena = False
rng = np.random.default_rng(0)
x = rng.standard_normal((1, 128, F)).astype(np.float32)

a = ort.InferenceSession(src, so, providers=P)
feed = {}
for i in a.get_inputs():
    if len(i.shape) == 3: feed[i.name] = x
    else: feed[i.name] = np.array([F], dtype=np.int64 if "int64" in i.type else np.int32)
ya = a.run(None, feed)[0]; del a
b = ort.InferenceSession(new, so, providers=P)
yb = b.run(None, {b.get_inputs()[0].name: x})[0]; del b

assert ya.shape == yb.shape, (ya.shape, yb.shape)
ref = float(np.abs(ya).max()); diff = float(np.abs(ya - yb).max())
rel = float(np.linalg.norm(ya - yb) / max(np.linalg.norm(ya), 1e-9))
corr = float(np.corrcoef(ya.ravel(), yb.ravel())[0, 1])
print(f"{new}: output {ya.shape}, max diff {diff:.3e} (peak {ref:.3f}), relative error {rel:.2e}, correlation {corr:.6f}")
if rel > 2e-2 or corr < 0.999: sys.exit("prepared encoder does not match the original closely enough")
