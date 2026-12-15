# "Hybrid 8-bit": quantization overrides that keep the layers 8-bit hurts most in 16-bit float, for qairt-converter
# --quantization_overrides; everything else gets 8-bit weights and 16-bit activations from qairt-quantizer.
# Kept in float: normalizations (LayerNorm, InstanceNorm, GroupNorm, and the ReduceMean/Pow/Sqrt/Div they are often written
# with), softmax, matmuls of two activations (attention scores and mixing: no weights to shrink, and the most range-sensitive
# values in a transformer), where only such layers read them. A piece's own inputs and outputs are left to the quantizer (16-bit): the NPU has no direct
# 32-bit to 16-bit float conversion at a graph's edge, and the compile fails on one. Usage: hybrid.py <piece.onnx> <overrides.json>
import sys, json, onnx
m = onnx.load(sys.argv[1], load_external_data=False); g = m.graph
init = {t.name for t in g.initializer}
NORM = {'LayerNormalization', 'InstanceNormalization', 'GroupNormalization', 'Softmax', 'ReduceMean', 'ReduceSumSquare',
        'ReduceL2', 'Pow', 'Sqrt', 'Div', 'Reciprocal'}
sens = lambda n: n.op_type in NORM or (n.op_type == 'MatMul' and all(i and i not in init for i in n.input[:2]))
cons = {}
for n in g.node:
    for i in n.input: cons.setdefault(i, []).append(n)
act, par = set(), set()
# Float where only sensitive layers read it: their inputs, and an output that feeds nothing but sensitive layers (softmax into the
# attention matmul). A tensor a weighted layer reads stays 16-bit integer: the NPU cannot run an 8-bit-weight layer on float input.
for n in g.node:
    if not sens(n): continue
    par.update(i for i in n.input if i in init)
    for t in [i for i in n.input if i and i not in init] + [o for o in n.output if o]:
        if cons.get(t) and all(sens(c) for c in cons[t]): act.add(t)
act -= {i.name for i in g.input} | {o.name for o in g.output}
F = [{"bitwidth": 16, "dtype": "float"}]
json.dump({"version": "0.6.1", "activation_encodings": {t: F for t in sorted(act)}, "param_encodings": {t: F for t in sorted(par)}},
          open(sys.argv[2], "w"), indent=0)
print(f"hybrid: {len(act)} activations and {len(par)} weights kept in 16-bit float")
