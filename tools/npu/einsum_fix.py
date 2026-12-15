# Einsum (DrumSep's local attention) as MatMul / Mul / Add, which the QNN converter takes:
#   bhct,bhcs->bhts = (a^T) @ b;  bhts,bhct->bhcs = b @ a;  fts,bhfs->bhts (constant A) = sum over f of A[f] * B[:, :, f:f+1, :].
import sys, onnx, numpy as np
from onnx import helper, numpy_helper as nh
m = onnx.load(sys.argv[1]); g = m.graph
init = {t.name: t for t in g.initializer}
out = []; k = 0
for n in g.node:
    if n.op_type != "Einsum": out.append(n); continue
    eq = helper.get_attribute_value(n.attribute[0]).decode().replace(" ", ""); a, b = n.input; y = n.output[0]; p = n.name + f"_fix{k}"; k += 1; first = len(out)
    if eq == "bhct,bhcs->bhts":
        out += [helper.make_node("Transpose", [a], [p + "_t"], perm=[0, 1, 3, 2]), helper.make_node("MatMul", [p + "_t", b], [y])]
    elif eq == "bhts,bhct->bhcs":
        out.append(helper.make_node("MatMul", [b, a], [y]))
    elif eq == "fts,bhfs->bhts" and a in init:
        A = nh.to_array(init[a]); F = A.shape[0]; terms = []
        out.append(helper.make_node("Split", [b, p + "_one"], [f"{p}_b{f}" for f in range(F)], axis=2))
        g.initializer.append(nh.from_array(np.ones(F, np.int64), p + "_one"))
        for f in range(F):
            g.initializer.append(nh.from_array(A[f].astype(A.dtype), f"{p}_A{f}"))
            out.append(helper.make_node("Mul", [f"{p}_b{f}", f"{p}_A{f}"], [f"{p}_m{f}"])); terms.append(f"{p}_m{f}")
        acc = terms[0]
        for f in range(1, F):
            nm = y if f == F - 1 else f"{p}_s{f}"; out.append(helper.make_node("Add", [acc, terms[f]], [nm])); acc = nm
    else:
        sys.exit(f"einsum_fix: no rewrite for {eq}")
    for j, x in enumerate(out[first:]): x.name = f"{p}_{j}"
for j, x in enumerate(out):                    # new nodes are named after the Einsum they replace (split_runs.py's CPU_NODES matches names)
    if not x.name: x.name = f"node_fix{j}"
del g.node[:]; g.node.extend(out)
onnx.checker.check_model(m); onnx.save(m, sys.argv[2]); print(f"{sys.argv[2]}: {k} Einsum rewritten")
