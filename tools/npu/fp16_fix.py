"""Folds constant pairs the NPU's 16-bit floats cannot hold. Same output.

Demucs works out the spread of the input as sqrt(mean(d^2) * N / (N - 1)) with N = 687960 (and 2752512 for the
spectrogram). Both numbers are above 65504, the largest 16-bit float, so on the NPU the spread came out as 0 and
every stem was multiplied by 0: all stems silent. Mul(x, a) followed by Div(., b), with a and b single numbers,
becomes Mul(x, a / b). Afterwards no single-number constant above 65504 may be left on Mul/Div/Add/Sub.

usage: fp16_fix.py in.onnx out.onnx
"""
import sys
import numpy as np
import onnx
from onnx import numpy_helper as nh

LIMIT = 65504.0


def main(src, dst):
    m = onnx.load(src)
    g = m.graph
    init = {i.name: i for i in g.initializer}
    consts = {n.output[0]: n for n in g.node if n.op_type == "Constant"}

    def value(name):
        if name in init:
            return nh.to_array(init[name])
        n = consts.get(name)
        if n is not None and n.attribute and n.attribute[0].name == "value":
            return nh.to_array(n.attribute[0].t)
        return None

    def scalar(name):
        v = value(name)
        return float(v.reshape(-1)[0]) if v is not None and v.size == 1 and v.dtype.kind in "fiu" else None

    users = {}
    for n in g.node:
        for i in n.input:
            users.setdefault(i, []).append(n)
    outs = {o.name for o in g.output}
    drop, extra, folded = set(), [], 0
    for n in g.node:
        if n.op_type != "Mul" or len(n.input) != 2:
            continue
        k = 1 if scalar(n.input[1]) is not None else 0 if scalar(n.input[0]) is not None else None
        if k is None:
            continue
        a = scalar(n.input[k])
        u = users.get(n.output[0], [])
        if len(u) != 1 or n.output[0] in outs or u[0].op_type != "Div" or u[0].input[0] != n.output[0]:
            continue
        b = scalar(u[0].input[1])
        if b is None or b == 0 or (abs(a) <= LIMIT and abs(b) <= LIMIT):
            continue
        d = u[0]
        name = n.name.replace("/", "_") + "_f16"
        extra.append(nh.from_array(np.array(a / b, dtype=np.float32), name))
        n.input[k] = name
        n.output[0] = d.output[0]
        drop.add(id(d))
        folded += 1
    nodes = [n for n in g.node if id(n) not in drop]
    del g.node[:]
    g.node.extend(nodes)
    g.initializer.extend(extra)
    used = {i for n in g.node for i in n.input} | outs
    keep = [i for i in g.initializer if i.name in used]
    del g.initializer[:]
    g.initializer.extend(keep)
    bad = []
    for n in g.node:
        if n.op_type in ("Mul", "Div", "Add", "Sub"):
            for i in n.input:
                v = scalar(i)
                if v is not None and abs(v) > LIMIT:
                    bad.append((n.name, i, v))
    if bad:
        raise SystemExit("fp16_fix: constants still too big for 16-bit floats: %r" % bad[:5])
    onnx.save(m, dst)
    print("fp16_fix: folded", folded, "constant pairs")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
