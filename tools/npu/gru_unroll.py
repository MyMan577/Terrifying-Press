# Writes every ONNX GRU node out step by step in plain ops (MatMul, Split, Add, Sigmoid, Tanh, Mul, Sub, Concat, Gather): the
# Snapdragon NPU has no GRU op. Both directions of a bidirectional GRU share one batched MatMul per step; all steps' input parts
# come from one MatMul before the loop. ONNX GRU semantics (gate order z, r, h; linear_before_reset 1, as torch exports); the
# starting state must be zero (absent, or a zero constant / Expand of one); Y_h must be unused. No tensor above rank 4.
# Usage: gru_unroll.py <in.onnx> <out.onnx>      (fixed shapes: the sequence length and batch are read from the graph)
import sys, numpy as np, onnx
from onnx import helper, numpy_helper, TensorProto

src, dst = sys.argv[1], sys.argv[2]
m = onnx.shape_inference.infer_shapes(onnx.load(src))
g = m.graph
init = {t.name: t for t in g.initializer}
prod = {o: n for n in g.node for o in n.output}
shape = {v.name: [d.dim_value for d in v.type.tensor_type.shape.dim] for v in list(g.value_info) + list(g.input) + list(g.output)}
used = {i for n in g.node for i in n.input} | {o.name for o in g.output}


def const(name):
    if name in init: return numpy_helper.to_array(init[name])
    n = prod.get(name)
    if n is not None and n.op_type == 'Constant': return numpy_helper.to_array(n.attribute[0].t)
    if n is not None and n.op_type == 'Expand': v = const(n.input[0]); return None if v is None else v
    return None


new_nodes, new_init, k = [], [], [0]
def nm(s): k[0] += 1; return f'gru_u{k[0]}_{s}'
def add_init(a, s): n = nm(s); new_init.append(numpy_helper.from_array(np.ascontiguousarray(a), n)); return n
def node(op, ins, nout=1, **at):
    outs = [nm(op.lower()) for _ in range(nout)]
    new_nodes.append(helper.make_node(op, ins, outs, name=outs[0], **at)); return outs if nout > 1 else outs[0]

count = 0
for n in g.node:
    if n.op_type != 'GRU':
        new_nodes.append(n); continue
    at = {a.name: helper.get_attribute_value(a) for a in n.attribute}
    assert at.get('linear_before_reset', 0) == 1 and at.get('direction', b'forward') in (b'bidirectional', b'forward'), at
    assert len(n.output) < 2 or not n.output[1] or n.output[1] not in used, 'Y_h is used'
    W, R = const(n.input[1]), const(n.input[2])
    B = const(n.input[3]) if len(n.input) > 3 and n.input[3] else np.zeros((W.shape[0], 6 * R.shape[2]), np.float32)
    if len(n.input) > 5 and n.input[5]:
        h0 = const(n.input[5]); assert h0 is not None and not h0.any(), 'initial_h must be zero'
    D, H = W.shape[0], R.shape[2]
    S, Bt, I = shape[n.input[0]]
    assert S > 0 and Bt > 0, 'fixed shapes needed'
    # input parts of every step at once: [S, B, D * 3H], with the hidden biases of z and r folded in
    Wc = np.concatenate([W[d].T for d in range(D)], 1)                      # [I, D * 3H]
    bc = np.concatenate([B[d, :3 * H] + np.concatenate([B[d, 3 * H:5 * H], np.zeros(H, np.float32)]) for d in range(D)])
    xp = node('Add', [node('MatMul', [n.input[0], add_init(Wc.astype(np.float32), 'W')]), add_init(bc.astype(np.float32), 'b')])
    xp = node('Reshape', [xp, add_init(np.array([S, Bt, D, 3 * H], np.int64), 'shape')])
    rev = add_init(np.arange(S - 1, -1, -1, dtype=np.int64), 'rev')
    dirs = node('Split', [xp, add_init(np.ones(D, np.int64), 'ones')], D, axis=2) if D > 1 else [xp]
    if D > 1: dirs = [dirs[0], node('Gather', [dirs[1], rev], axis=0)]    # the backward direction's step t is time S - 1 - t
    xs = node('Transpose', [node('Concat', dirs, axis=2)], perm=[0, 2, 1, 3])   # [S, D, B, 3H]
    xzr, xh = node('Split', [xs, add_init(np.array([2 * H, H], np.int64), 'zrh')], 2, axis=3)
    one = add_init(np.ones(S, np.int64), 'steps')
    xzr = node('Split', [xzr, one], S, axis=0) if S > 1 else [xzr]
    xh = node('Split', [xh, one], S, axis=0) if S > 1 else [xh]
    Rt = add_init(np.stack([R[d].T for d in range(D)])[None].astype(np.float32), 'R')          # [1, D, H, 3H]
    rbh = add_init(B[:, 5 * H:][None, :, None, :].astype(np.float32), 'rbh')                  # [1, D, 1, H]
    s_zrh, s_zr = add_init(np.array([2 * H, H], np.int64), 'zrh'), add_init(np.array([H, H], np.int64), 'zr')
    h = add_init(np.zeros((1, D, Bt, H), np.float32), 'h0')
    hs = []
    for t in range(S):
        hzr, hh = node('Split', [node('MatMul', [h, Rt]), s_zrh], 2, axis=3)
        z, r = node('Split', [node('Sigmoid', [node('Add', [xzr[t], hzr])]), s_zr], 2, axis=3)
        c = node('Tanh', [node('Add', [xh[t], node('Mul', [r, node('Add', [hh, rbh])])])])
        h = node('Add', [c, node('Mul', [z, node('Sub', [h, c])])])
        hs.append(h)
    Y = node('Concat', hs, axis=0) if S > 1 else hs[0]                         # [S, D, B, H], step order
    if D > 1:
        yf, yb = node('Split', [Y, add_init(np.ones(D, np.int64), 'ones')], D, axis=1)
        Y = node('Concat', [yf, node('Gather', [yb, rev], axis=0)], axis=1)
    new_nodes.append(helper.make_node('Identity', [Y], [n.output[0]], name=nm('y')))
    count += 1

del g.node[:]; g.node.extend(new_nodes); g.initializer.extend(new_init)
while True:   # drop what nothing reads any more (the GRUs' own weights, the zero starting states)
    used = {i for n in g.node for i in n.input} | {o.name for o in g.output}
    keep = [n for n in g.node if any(o in used for o in n.output)]
    if len(keep) == len(g.node): break
    del g.node[:]; g.node.extend(keep)
live = {i for n in g.node for i in n.input}
keep = [t for t in g.initializer if t.name in live]; del g.initializer[:]; g.initializer.extend(keep)
del g.value_info[:]
onnx.checker.check_model(m, full_check=False)
onnx.save(m, dst)
print(f'{dst}: {count} GRUs written out step by step, {len(g.node)} nodes')
