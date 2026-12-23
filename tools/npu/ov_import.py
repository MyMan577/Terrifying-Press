# Reads an MDX23C network that was published only as an OpenVINO IR (Intel/drumsep_mdx23c_jarredou_openvino: jarredou's 5-part
# DrumSep, whose PyTorch checkpoint is no longer online) back into mdx23c_export.Net, so it can be exported for the app like the others.
#
# Intel's IR is the network alone (their forward has no STFT or iSTFT), the same spectrogram-in, spectrogram-out graph that
# mdx23c_export.py writes. OpenVINO kept PyTorch's names on the weights: a conv or linear weight is "self.model.<parameter>_compressed",
# an InstanceNorm's scale and shift are "__module.model.<norm>/aten::instance_norm/Reshape_compressed" and "..Reshape_1_compressed".
# Each is matched by that name and checked by its shape; then the whole network is checked against OpenVINO itself on random
# spectrograms (scale and shift are swapped once if that check fails), so a wrong match cannot pass.
#
# python3 tools/npu/ov_import.py model.xml config_name out.pt
import sys, os, numpy as np, torch
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mdx23c_export as M


def forward_params(net, x):
    """[(name, tensor)] in the order the forward pass uses them (each leaf module's weight, then its bias)."""
    seen, order = set(), []
    names = {id(p): n for n, p in net.named_parameters()}
    def hook(mod, inp):
        for p in mod.parameters(recurse=False):
            if id(p) not in seen: seen.add(id(p)); order.append((names[id(p)], p))
    hs = [m.register_forward_pre_hook(hook) for m in net.modules() if not list(m.children())]
    with torch.no_grad(): net(x)
    for h in hs: h.remove()
    assert len(order) == len(names), (len(order), len(names))
    return order


def ir_weights(model):
    """Float weights of the IR (size > 1), in the order of the operation that first uses each (through any Convert)."""
    ops = list(model.get_ordered_ops()); pos = {op.get_friendly_name(): i for i, op in enumerate(ops)}
    def first_user(op, depth=0):
        best = None
        for o in op.outputs():
            for t in o.get_target_inputs():
                u = t.get_node()
                p = first_user(u, depth + 1) if u.get_type_name() in ('Convert', 'Reshape', 'Unsqueeze', 'Squeeze') and depth < 3 else pos[u.get_friendly_name()]
                if p is not None and (best is None or p < best): best = p
        return best
    out = []
    for op in ops:
        if op.get_type_name() != 'Constant': continue
        a = op.get_data()
        if a.dtype.kind != 'f' or a.size <= 1: continue
        out.append((first_user(op), op.get_friendly_name(), np.array(a, dtype=np.float32)))
    out.sort(key=lambda q: q[0])
    return out


def fit(p, a):
    """a reshaped (or transposed, for a Linear's weight) to p's shape, or None."""
    shp = tuple(p.shape)
    if a.shape == shp: return a
    if a.size != p.numel(): return None
    if p.dim() == 2 and a.ndim == 2 and a.shape == shp[::-1]: return a.T              # MatMul with the weight stored [in, out]
    if p.dim() == 1 and max(a.shape) == a.size: return a.reshape(shp)               # norm scale / shift stored [1, C, 1, 1]
    return None


if __name__ == '__main__':
    import openvino as ov
    xml, cname, out = sys.argv[1:4]
    m = ov.Core().read_model(xml)
    for i in m.inputs: print('IR input', i.get_any_name(), i.get_partial_shape())
    for o in m.outputs: print('IR output', o.get_any_name(), o.get_partial_shape())
    C = M.cfg(cname); net = M.Net(C).eval()
    ps = m.inputs[0].get_partial_shape()
    T = ps[3].get_length() if ps.rank.get_length() == 4 and ps[3].is_static else 256
    X = torch.randn(1, 4, C['dim_f'], T)
    order = forward_params(net, X); ws = ir_weights(m)
    print('parameters', len(order), 'IR float weights', len(ws))
    params = dict(order)
    def by_name(swap):
        sd = {}
        for _, nm, a in ws:
            nm = nm.replace('_compressed', '')
            if nm.startswith('self.model.'): k = nm[len('self.model.'):]
            elif '/aten::instance_norm/Reshape' in nm:
                mod = nm.split('/')[0].replace('__module.model.', ''); second = nm.endswith('Reshape_1')
                k = mod + ('.bias' if second != swap else '.weight')
            else: print('  unnamed IR weight', nm, a.shape); continue
            assert k in params and k not in sd, k
            v = fit(params[k], a); assert v is not None, (k, a.shape, tuple(params[k].shape)); sd[k] = torch.tensor(v)
        missing = [k for k in params if k not in sd]; assert not missing, missing[:5]
        return sd
    comp = ov.Core().compile_model(m, 'CPU', {'INFERENCE_PRECISION_HINT': 'f32'})
    xs = [(torch.randn(1, 4, C['dim_f'], T) * (10 ** k)).float() for k in range(3)]
    ys = [comp(x.numpy())[0] for x in xs]
    for swap in (False, True):
        net.load_state_dict(by_name(swap), strict=True)
        errs = []
        for x, y in zip(xs, ys):
            with torch.no_grad(): r = net(x).numpy()
            errs.append(float(np.sqrt(np.mean((y.reshape(r.shape) - r) ** 2) / np.mean(r ** 2))))
        print('torch (weights read from the IR, swap %s) vs OpenVINO: rel rms err' % swap, ['%.2e' % e for e in errs])
        if max(errs) < 2e-2: break
    assert max(errs) < 2e-2, errs
    torch.save(net.state_dict(), out)
    print('saved', out)
