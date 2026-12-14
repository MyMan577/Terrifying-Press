# Every rewrite must give the original model's output: random input, both models on the CPU, compare.
import sys, numpy as np, onnxruntime as ort
P = ["CPUExecutionProvider"]
a = ort.InferenceSession(sys.argv[1], providers=P); b = ort.InferenceSession(sys.argv[2], providers=P)
i = a.get_inputs()[0]
x = (np.random.default_rng(0).standard_normal(i.shape) * 0.1).astype(np.float32)
ya = a.run(None, {i.name: x})[0]; yb = b.run(None, {b.get_inputs()[0].name: x})[0]
d = float(np.abs(ya - yb).max()); ref = float(np.abs(ya).max())
print(f"{sys.argv[2]}: max diff {d:.2e} (output peak {ref:.3f})")
if d > 1e-3 * max(ref, 1.0): sys.exit("rewritten model does not match the original")
