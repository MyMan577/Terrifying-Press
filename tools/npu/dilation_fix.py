"""Removes dilation from convolutions: the NPU gets dilated convolutions wrong at its tile edges. Same output.

On the Snapdragon 8 Gen 3 NPU (QNN 2.33), Demucs' dilated 1-D convolutions (kernel 3, dilation 2) gave wrong values at
two positions every 2000 samples (where the NPU cuts a long row into tiles), which put clicks and noise into every stem.
A kernel with taps d apart equals a kernel with d - 1 zeros between the taps and no dilation:
  w = [a, b, c], dilation 2  ->  [a, 0, b, 0, c], dilation 1   (same padding, same output length)

usage: dilation_fix.py in.onnx out.onnx
"""
import sys
import numpy as np
import onnx
from onnx import helper, numpy_helper as nh


def main(src, dst):
    m = onnx.load(src)
    init = {i.name: i for i in m.graph.initializer}
    users = {}
    for n in m.graph.node:
        for i in n.input:
            users[i] = users.get(i, 0) + 1
    done = 0
    for n in m.graph.node:
        if n.op_type != "Conv" or len(n.input) < 2 or n.input[1] not in init:
            continue
        a = {x.name: x for x in n.attribute}
        if "dilations" not in a:
            continue
        dil = list(a["dilations"].ints)
        if all(d == 1 for d in dil):
            continue
        W = nh.to_array(init[n.input[1]])
        sp = W.ndim - 2
        k = list(W.shape[2:])
        nk = [(k[i] - 1) * dil[i] + 1 for i in range(sp)]
        W2 = np.zeros(W.shape[:2] + tuple(nk), W.dtype)
        W2[(slice(None), slice(None)) + tuple(slice(None, None, dil[i]) for i in range(sp))] = W
        name = n.input[1] + "_undilated"
        if users.get(n.input[1], 0) > 1 or name in init:
            name = n.name.replace("/", "_") + "_undilated_w"
        m.graph.initializer.append(nh.from_array(W2, name))
        init[name] = m.graph.initializer[-1]
        n.input[1] = name
        keep = [x for x in n.attribute if x.name not in ("dilations", "kernel_shape")]
        del n.attribute[:]
        n.attribute.extend(keep)
        n.attribute.extend([helper.make_attribute("kernel_shape", nk), helper.make_attribute("dilations", [1] * sp)])
        done += 1
    used = {i for n in m.graph.node for i in n.input}
    keep = [i for i in m.graph.initializer if i.name in used]
    del m.graph.initializer[:]
    m.graph.initializer.extend(keep)
    onnx.save(m, dst)
    print("dilation_fix: undilated", done, "convolutions")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
