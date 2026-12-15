# Gives every Conv / ConvTranspose without a bias a zero bias: Qualcomm's quantizer (per-channel, 8-bit weights) stops with
# "quantizePerChannel: No bias info" on convolutions that have none (Demucs' channel-wise convs from chan_conv.py, for one).
# Same output. Usage: add_bias.py <in.onnx> <out.onnx>
import sys, onnx, numpy as np
from onnx import numpy_helper as nh
m = onnx.load(sys.argv[1]); g = m.graph
init = {t.name: t for t in g.initializer}
added = 0
for n in g.node:
    if n.op_type not in ('Conv', 'ConvTranspose') or (len(n.input) > 2 and n.input[2]): continue
    w = init.get(n.input[1])
    if w is None: continue
    grp = next((a.i for a in n.attribute if a.name == 'group'), 1)
    oc = w.dims[0] if n.op_type == 'Conv' else w.dims[1] * grp
    name = n.name + '_zero_bias' if n.name else n.output[0] + '_zero_bias'
    g.initializer.append(nh.from_array(np.zeros(oc, np.float32), name))
    while len(n.input) < 3: n.input.append('')
    n.input[2] = name; added += 1
onnx.save(m, sys.argv[2]); print('zero bias added to', added, 'convolutions')
