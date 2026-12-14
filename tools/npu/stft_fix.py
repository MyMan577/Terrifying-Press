"""Rewrites the STFT and inverse STFT convolutions into a form the Snapdragon NPU runs fast. Same output.

Demucs does its STFT as Conv1d(1 -> 2049 channels, kernel 4096, stride 1024) and the inverse as
ConvTranspose1d(2049 -> 1 channel, kernel 4096, stride 1024), on 2 and 12 signals at once. One input or output channel with
a 4096-wide kernel is close to the worst shape for the NPU (channels are padded to 32, huge kernels take a slow path):
one 8-second piece took over 90 s on a Galaxy S24 Ultra.

With K = m * S (4096 = 4 * 1024), cut the signal into blocks of S samples and use the S samples of a block as channels:
  Conv(x, W[O,1,K], stride S)        == Conv(blocks(x), W'[O,S,m], stride 1),   W'[o,c,j] = W[o,0,j*S+c]
  ConvTranspose(z, W[I,1,K], stride S) == unblocks(Conv(pad(z, m-1), W''[S,I,m])), W''[c,i,j] = W[i,0,(m-1-j)*S+c]
so both become small 4-wide convolutions over 1024 or 2049 channels, which is what the NPU is built for.

usage: stft_fix.py in.onnx out.onnx
"""
import sys
import numpy as np
import onnx
from onnx import helper, numpy_helper as nh


def attr(n, name, default=None):
    for a in n.attribute:
        if a.name == name:
            return helper.get_attribute_value(a)
    return default


def main(src, dst):
    m = onnx.load(src)
    g = m.graph
    init = {i.name: i for i in g.initializer}
    out_nodes, new_inits, done = [], [], 0
    for n in g.node:
        w = init.get(n.input[1]) if n.op_type in ("Conv", "ConvTranspose") and len(n.input) > 1 else None
        k = attr(n, "kernel_shape")
        st = attr(n, "strides")
        ok = (w is not None and len(w.dims) == 3 and k is not None and len(k) == 1 and st is not None
              and attr(n, "group", 1) == 1 and not any(attr(n, "pads", [0, 0])) and all(d == 1 for d in attr(n, "dilations", [1]))
              and k[0] % st[0] == 0 and k[0] // st[0] > 1 and st[0] >= 64 and not attr(n, "output_padding") and not attr(n, "output_shape"))
        if ok and n.op_type == "Conv" and w.dims[1] != 1: ok = False
        if ok and n.op_type == "ConvTranspose" and w.dims[1] != 1: ok = False
        if not ok:
            out_nodes.append(n)
            continue
        W = nh.to_array(w).astype(np.float32)
        S, K = st[0], k[0]
        mm = K // S
        p = n.name.replace("/", "_") + "_sf"
        x, y = n.input[0], n.output[0]
        bias = n.input[2] if len(n.input) > 2 and n.input[2] else None
        if n.op_type == "Conv":
            O = W.shape[0]
            W2 = W[:, 0, :].reshape(O, mm, S).transpose(0, 2, 1).copy()          # [O, S, m]
            new_inits += [nh.from_array(np.array([0, -1, S], np.int64), p + "_shape"), nh.from_array(W2, p + "_w")]
            out_nodes += [
                helper.make_node("Reshape", [x, p + "_shape"], [p + "_blk"], name=p + "/Reshape"),      # [B, L/S, S]
                helper.make_node("Transpose", [p + "_blk"], [p + "_ch"], perm=[0, 2, 1], name=p + "/Transpose"),   # [B, S, L/S]
                helper.make_node("Conv", [p + "_ch", p + "_w"] + ([bias] if bias else []), [y],
                                 kernel_shape=[mm], strides=[1], pads=[0, 0], name=p + "/Conv"),
            ]
        else:
            I = W.shape[0]
            W2 = W[:, 0, :].reshape(I, mm, S)[:, ::-1, :].transpose(2, 0, 1).copy()   # [S, I, m], taps reversed
            if bias:   # one output channel: the bias is the same for every sample
                raise SystemExit("ConvTranspose with a bias is not handled: " + n.name)
            new_inits += [nh.from_array(W2, p + "_w"), nh.from_array(np.array([0, 1, -1], np.int64), p + "_shape")]
            out_nodes += [
                helper.make_node("Conv", [x, p + "_w"], [p + "_u"], kernel_shape=[mm], strides=[1], pads=[mm - 1, mm - 1],
                                 name=p + "/Conv"),                                                     # [B, S, T+m-1]
                helper.make_node("Transpose", [p + "_u"], [p + "_t"], perm=[0, 2, 1], name=p + "/Transpose"),   # [B, T+m-1, S]
                helper.make_node("Reshape", [p + "_t", p + "_shape"], [y], name=p + "/Reshape"),        # [B, 1, (T+m-1)*S]
            ]
        done += 1
    if not done:
        raise SystemExit("stft_fix: no STFT convolution found")
    del g.node[:]
    g.node.extend(out_nodes)
    used = {i for nd in g.node for i in nd.input}
    keep = [i for i in g.initializer if i.name in used]
    del g.initializer[:]
    g.initializer.extend(keep + new_inits)
    del g.value_info[:]
    onnx.save(m, dst)
    print("stft_fix: rewrote", done, "STFT convolutions")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
