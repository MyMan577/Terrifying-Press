# Gives the model's first input the fixed shape the app feeds it (comma-separated), then lets onnxsim fold the shape plumbing
# that the free dims kept alive. Usage: fix_dims.py <in.onnx> <out.onnx> <d0,d1,...>
import sys, onnx, onnxsim
m = onnx.load(sys.argv[1]); dims = [int(x) for x in sys.argv[3].split(',')]
for d, v in zip(m.graph.input[0].type.tensor_type.shape.dim, dims): d.Clear(); d.dim_value = v
for o in m.graph.output:
    for d in o.type.tensor_type.shape.dim: d.Clear()
s, ok = onnxsim.simplify(m); assert ok, "onnxsim could not check the simplified model"
onnx.save(s, sys.argv[2]); print(f"{sys.argv[2]}: {len(s.graph.node)} nodes, input {dims}")
