"""Parakeet TDT 0.6B v2's encoder (istupakov's ONNX export, float32 with its weights in encoder-model.onnx.data) in the form the
NPU compiles: one float input, features [1, 128, F], and one output, the encoder states [1, 1024, F'].

- The length input becomes the constant F: the app zero-pads every piece's features to F frames (NeMo pads a batch with zeros the
  same way) and decodes only the frames the real audio gives. With the length fixed, the attention masks and the shape plumbing
  are constants, so ONNX Runtime folds them and no integer or boolean tensor is left between the NPU pieces.
- The length output (a constant now) is dropped.
- The weights are stored as 16-bit floats, each with a Cast just before the node that uses it (half the file, under protobuf's 2 GB limit, so the usual onnx
  tools can read it); the NPU runs 16-bit floats anyway (qairt-converter --float_bitwidth 16).

usage: parakeet_prep.py <encoder-model.onnx> <out.onnx> <F>
"""
import os, sys
import numpy as np
import onnx
import onnxruntime as ort
from onnx import helper, numpy_helper, TensorProto

src, out, F = sys.argv[1], sys.argv[2], int(sys.argv[3])
d = os.path.dirname(os.path.abspath(src))
fixed, basic = os.path.join(d, "pk_fixed.onnx"), os.path.join(d, "pk_basic.onnx")

m = onnx.load(src, load_external_data=False)   # the graph only; the weights stay in encoder-model.onnx.data beside it
g = m.graph
feats = [i for i in g.input if len(i.type.tensor_type.shape.dim) == 3]
assert len(feats) == 1, [i.name for i in g.input]
feat = feats[0]
for dim, v in zip(feat.type.tensor_type.shape.dim, [1, 128, F]):
    dim.Clear(); dim.dim_value = v
for i in [i for i in g.input if i is not feat]:
    dt = helper.tensor_dtype_to_np_dtype(i.type.tensor_type.elem_type)
    print(f"input {i.name}: becomes the constant {F}")
    g.initializer.append(numpy_helper.from_array(np.full([1], F, dtype=dt), i.name))
    g.input.remove(i)
for o in list(g.output)[1:]:
    print(f"output {o.name}: dropped")
    g.output.remove(o)
for dim in g.output[0].type.tensor_type.shape.dim: dim.Clear()
onnx.save(m, fixed)   # still points at encoder-model.onnx.data (same folder)

so = ort.SessionOptions()
so.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_BASIC
so.optimized_model_filepath = basic
so.add_session_config_entry("session.optimized_model_external_initializers_file_name", "pk_basic.onnx.data")
so.add_session_config_entry("session.optimized_model_external_initializers_min_size_in_bytes", "1024")
so.enable_cpu_mem_arena = False
ort.InferenceSession(fixed, so, providers=["CPUExecutionProvider"])
del so
print(f"{basic}: folded")

m = onnx.load(basic)   # weights into memory (about 2.5 GB)
g = m.graph
# Reshape with allowzero=1 (the export's torch "unsafe_view"): the converter takes only 0. The two mean the same when the target
# shape (a constant once the length is fixed) holds no 0, which is checked here.
inits = {t.name: t for t in g.initializer}; nz = 0
for nd in g.node:
    if nd.op_type != "Reshape": continue
    for at in nd.attribute:
        if at.name == "allowzero" and at.i == 1:
            assert nd.input[1] in inits and 0 not in numpy_helper.to_array(inits[nd.input[1]]).tolist(), nd.name
            at.i = 0; nz += 1
print(f"{nz} Reshape nodes: allowzero 1 -> 0 (no 0 in their shapes)")
casts, n16, kept = [], 0, 0
for t in list(g.initializer):
    if t.data_type != TensorProto.FLOAT or int(np.prod(t.dims)) < 1024: continue
    a = numpy_helper.to_array(t)
    if float(np.abs(a).max()) > 60000: kept += 1; continue   # would not fit a 16-bit float: leave it as it is
    h = numpy_helper.from_array(a.astype(np.float16), t.name + "__f16")
    g.initializer.remove(t); g.initializer.append(h)
    casts.append(helper.make_node("Cast", [h.name], [t.name], to=TensorProto.FLOAT, name=t.name + "__cast"))
    n16 += 1
# each Cast goes right before the first node that uses its weight, so the NPU pieces (split_runs.py cuts by graph order) each
# hold their own weights and their Casts: all Casts in front made a first piece of nothing but Casts
first = {}
for k, nd in enumerate(g.node):
    for i in nd.input: first.setdefault(i, k)
by = {}
for c in casts: by.setdefault(first.get(c.output[0], 0), []).append(c)
nodes = list(g.node); del g.node[:]
for k, nd in enumerate(nodes): g.node.extend(by.get(k, []) + [nd])
onnx.save(m, out)
for f in (fixed, basic, basic + ".data"):
    try: os.remove(f)
    except OSError: pass
print(f"{out}: {n16} weights as 16-bit floats ({kept} kept 32-bit), {len(g.node)} nodes, {os.path.getsize(out) / 1e6:.0f} MB")
