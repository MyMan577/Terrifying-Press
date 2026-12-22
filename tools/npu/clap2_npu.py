# Sound Search's listening model (clap2m_audio.onnx, made by clap2_export.py) as the NPU graph: the same published weights, cut where the
# log-mel picture goes in, so the NPU gets [1, 752, 256] patches and the phone works the picture out itself (SoundHear.java, an FFT).
# Left out: the picture itself (its power values pass both ends of the 16-bit float range) and the attention mask, which is all "keep"
# here. Each attention is written out again without 5-D tensors: the numbers of a head go even ones first, then odd ones (the weights are
# reordered to match, which changes no score), so the turn by position is two plain halves. The norms scale their numbers down before
# they square them: the first one squares numbers over 600, past the 16-bit limit of 65504. Out: the app file's own 682 numbers.
#
# Usage: clap2_npu.py <clap2m_audio.onnx> <out.onnx>
import sys, os, numpy as np, onnx, onnxruntime as ort
from onnx import numpy_helper as nh, helper

src, dst = sys.argv[1], sys.argv[2]; T, D, H = 753, 640, 10; W = D // H
so = ort.SessionOptions(); so.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_BASIC; so.optimized_model_filepath = dst + '.b'
ort.InferenceSession(src, so, providers=['CPUExecutionProvider'], disabled_optimizers=['MatMulAddFusion'])   # folds the shape plumbing, the mask and the 16-bit weights
m = onnx.load(dst + '.b'); os.remove(dst + '.b'); g = m.graph
val = {t.name: nh.to_array(t) for t in g.initializer}; byname = {n.name: n for n in g.node}
new, extra = {}, []   # new: old tensor -> tensor to read in its place
def const(name, a, dt=np.float32): extra.append(nh.from_array(np.ascontiguousarray(a).astype(dt), name)); return name
nodes = []
def op(kind, ins, out, **kw): nodes.append((out, helper.make_node(kind, ins, [out], name=out, **kw))); return out

# the patches: the last tensor before the first weight MatMul after the only Log
log = [n for n in g.node if n.op_type == 'Log']; assert len(log) == 1, 'one log-mel picture expected'
cons = {}
for n in g.node:
    for i in n.input: cons.setdefault(i, []).append(n)
t = log[0].output[0]
while cons[t][0].op_type != 'MatMul':
    assert len(cons[t]) == 1, t; t = cons[t][0].output[0]
new[t] = 'patches'

order = np.concatenate([np.arange(0, W, 2), np.arange(1, W, 2)]); half = W // 2
heads = (np.arange(H)[:, None] * W + order[None]).ravel()
pre = '/audio/encoder/vit/'; blocks = sorted({n.name.split('/')[4] for n in g.node if n.name.startswith(pre + 'blocks.')}, key=lambda s: int(s.split('.')[1]))
shape = const('pp_heads', [1, T, H, W], np.int64); flat = const('pp_flat', [1, T, D], np.int64); scale = const('pp_scale', np.array(1 / np.sqrt(W)))
rope = {}
def weight(n): return next(val[i] for i in n.input if i in val)
for b in blocks:
    a = pre + b + '/attn/'; mm, ad = byname[a + 'qkv/MatMul'], byname[a + 'qkv/Add']; w, bi = weight(mm), weight(ad); x = [i for i in mm.input if i not in val][0]
    # the position tables, read from this block's own nodes: q * cos + turned(q) * sin
    c = [weight(byname[a + k]).reshape(T - 1, W) for k in ('Mul', 'Mul_1')]
    assert all(np.array_equal(v[:, 0::2], v[:, 1::2]) for v in c)          # each pair of numbers turns together
    if not rope:
        for k, v, first in (('cos', c[0], 1.0), ('sin', c[1], 0.0)):       # the register token (the first one) does not turn
            rope[k] = v; const('pp_' + k, np.concatenate([np.full((1, half), first), v[:, 0::2]])[None, None])
    assert np.array_equal(rope['cos'], c[0]) and np.array_equal(rope['sin'], c[1])
    q = {}
    for j, k in enumerate('qkv'):
        cols = np.arange(D) if k == 'v' else heads; p = a + 'pp_' + k
        op('MatMul', [x, const(p + '_w', w[:, j * D + cols])], p + '_m'); op('Add', [p + '_m', const(p + '_b', bi[j * D + cols])], p + '_a')
        op('Reshape', [p + '_a', shape], p + '_r'); op('Transpose', [p + '_r'], p, perm=[0, 2, 1, 3]); q[k] = p
    for k in 'qk':                                                         # (e, o) -> (e cos - o sin, o cos + e sin)
        p = q[k]; nodes.append((p + '_e', helper.make_node('Split', [p, const(p + '_s', [half, half], np.int64)], [p + '_e', p + '_o'], name=p + '_split', axis=3)))
        op('Mul', [p + '_e', 'pp_cos'], p + '_ec'); op('Mul', [p + '_o', 'pp_sin'], p + '_os'); op('Sub', [p + '_ec', p + '_os'], p + '_1')
        op('Mul', [p + '_o', 'pp_cos'], p + '_oc'); op('Mul', [p + '_e', 'pp_sin'], p + '_es'); op('Add', [p + '_oc', p + '_es'], p + '_2')
        op('Concat', [p + '_1', p + '_2'], p + '_t', axis=3); q[k] = p + '_t'
    p = a + 'pp_'
    op('Mul', [q['q'], scale], p + 'qs'); op('Transpose', [q['k']], p + 'kt', perm=[0, 1, 3, 2]); op('MatMul', [p + 'qs', p + 'kt'], p + 'score')
    op('Softmax', [p + 'score'], p + 'soft', axis=-1); op('MatMul', [p + 'soft', q['v']], p + 'mix'); op('Transpose', [p + 'mix'], p + 'back', perm=[0, 2, 1, 3])
    new[[i for i in byname[a + 'proj/MatMul'].input if i not in val][0]] = op('Reshape', [p + 'back', flat], p + 'out')
print(len(blocks), 'attention blocks written out again')

# the pooling at the end: its keys and values without the 5-D step, and no mask
a = pre + 'attn_pool/'; w, bi = weight(byname[a + 'kv/MatMul']), weight(byname[a + 'kv/Add']); x = [i for i in byname[a + 'kv/MatMul'].input if i not in val][0]
ask = weight(byname[a + 'MatMul']); s1 = const('pp_pool', [1, T - 1, H, W], np.int64)
for j, k in enumerate('kv'):
    p = a + 'pp_' + k; op('MatMul', [x, const(p + '_w', w[:, j * D:j * D + D])], p + '_m'); op('Add', [p + '_m', const(p + '_b', bi[j * D:j * D + D])], p + '_a')
    op('Reshape', [p + '_a', s1], p + '_r'); op('Transpose', [p + '_r'], p, perm=[0, 2, 3, 1] if k == 'k' else [0, 2, 1, 3])
op('Mul', [a + 'pp_k', const('pp_half', weight(byname[a + 'Mul_2']).reshape(()))], a + 'pp_ks'); op('MatMul', [const('pp_ask', ask), a + 'pp_ks'], a + 'pp_score')
new[byname[a + 'Softmax'].input[0]] = a + 'pp_score'; new[[i for i in byname[a + 'MatMul_1'].input if i != byname[a + 'Softmax'].output[0]][0]] = a + 'pp_v'

# the norms: x / sqrt(mean(x^2) + e) = y / sqrt(mean(y^2) + e s^2) with y = x s
norms = 0
for n in g.node:
    if n.op_type != 'Pow' or not n.name.startswith(pre) or not n.name.endswith('/Pow') or 'attn_pool' in n.name: continue
    x, a = n.input[0], n.name[:-3]; s = 1 / 16 if a.endswith('norm_pre/') else 1 / 8; norms += 1
    y = op('Mul', [x, const(a + 'pp_s', np.array(s))], a + 'pp_y'); op('Mul', [y, y], a + 'pp_sq')
    nodes.append((a + 'pp_mean', helper.make_node('ReduceMean', [a + 'pp_sq'], [a + 'pp_mean'], name=a + 'pp_mean', axes=[-1], keepdims=1)))
    op('Add', [a + 'pp_mean', const(a + 'pp_e', np.array(weight(byname[a + 'Add']).reshape(()) * s * s))], a + 'pp_var')
    new[byname[a + 'Div'].output[0]] = op('Div', [y, op('Sqrt', [a + 'pp_var'], a + 'pp_root')], a + 'pp_n')
assert norms == 2 * len(blocks) + 2, norms

g.initializer.extend(extra)
every = list(g.node) + [n for _, n in nodes]
for n in every:
    for k, i in enumerate(n.input):
        if i in new: n.input[k] = new[i]
prod = {o: n for n in every for o in n.output}; done, out = set(), []
def visit(root):                                                           # what the output needs, each node after the ones it reads
    st = [(root, False)]
    while st:
        name, ready = st.pop(); n = prod.get(name)
        if n is None or id(n) in done: continue
        if ready: done.add(id(n)); out.append(n); continue
        st.append((name, True)); st += [(i, False) for i in reversed(n.input)]
visit(g.output[0].name)
used = {i for n in out for i in n.input}; ini = [x for x in g.initializer if x.name in used]
for x in ini:                                                              # the heads' b1, b2, b3: split_runs.py names its cuts like that
    if len(x.name) == 2 and x.name[0] in 'bw':
        for n in out:
            for k, i in enumerate(n.input):
                if i == x.name: n.input[k] = 'head_' + i
        x.name = 'head_' + x.name
gr = helper.make_graph(out, 'clap2m_audio_npu', [helper.make_tensor_value_info('patches', onnx.TensorProto.FLOAT, [1, 752, 256])],
                       [helper.make_tensor_value_info(g.output[0].name, onnx.TensorProto.FLOAT, [1, 682])], ini)
r = helper.make_model(gr, opset_imports=[o for o in m.opset_import if o.domain in ('', 'ai.onnx')], ir_version=m.ir_version)
r = onnx.shape_inference.infer_shapes(r); onnx.checker.check_model(r); onnx.save(r, dst)
print(dst, len(out), 'nodes,', os.path.getsize(dst) // 1000000, 'MB; ops:', sorted({n.op_type for n in out}))
