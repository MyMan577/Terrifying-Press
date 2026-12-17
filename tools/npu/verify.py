# Every rewrite must give the original model's output: random input, both models on the CPU, compare (every input and output).
import sys, numpy as np, onnxruntime as ort
P = ["CPUExecutionProvider"]
so = ort.SessionOptions(); so.enable_cpu_mem_arena = False   # one model at a time, no arena: a GitHub runner has 7 GB (ViperX)
a = ort.InferenceSession(sys.argv[1], so, providers=P)
rng = np.random.default_rng(0)
x = {i.name: (rng.standard_normal(i.shape) * 0.1).astype(np.float32) for i in a.get_inputs()}
ins = [i.name for i in a.get_inputs()]; ya = a.run(None, x); del a
b = ort.InferenceSession(sys.argv[2], so, providers=P)
yb = b.run(None, {j.name: x[i] for i, j in zip(ins, b.get_inputs())}); del b
for k, (p, q) in enumerate(zip(ya, yb)):
    d = float(np.abs(p - q).max()); ref = float(np.abs(p).max())
    print(f"{sys.argv[2]}: output {k}: max diff {d:.2e} (output peak {ref:.3f})")
    if d > 1e-3 * max(ref, 1.0): sys.exit("rewritten model does not match the original")
