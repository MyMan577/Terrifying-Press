# Opset 20 (needed for the Gelu op); Split nodes without sizes get num_outputs, which opset 18+ requires.
import sys, onnx
from onnx import version_converter as vc, helper
m = onnx.load(sys.argv[1])
if max(o.version for o in m.opset_import if o.domain in ("", "ai.onnx")) < 20: m = vc.convert_version(m, 20)
for x in m.graph.node:
    if x.op_type == "Split" and (len(x.input) < 2 or not x.input[1]) and not any(a.name == "num_outputs" for a in x.attribute):
        x.attribute.append(helper.make_attribute("num_outputs", len(x.output)))
onnx.save(m, sys.argv[2])
