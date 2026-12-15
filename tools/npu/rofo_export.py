# Exports BS-RoFormer SW (6 stems: bass, drums, other, vocals, guitar, piano) for the app, rewritten for the Snapdragon NPU.
# The network is written here from scratch (Music-Source-Separation-Training's BSRoformer, same weights): what the NPU needs -
#   * no value is squared before it is scaled down: RMSNorm's sum of squares overflows fp16 (max 65504) on raw spectrogram
#     values of a few hundred, which is what made Demucs' stems silent (see fp16_fix.py); every norm divides by the largest |x| first;
#   * rotary position embedding as fixed cos/sin tables, its pair swap folded into the q/k weights;
#   * bands of one width run as one batched MatMul; every tensor has rank <= 4; no STFT inside (Java does it);
#   * norm gains and the attention scale folded into the next weights; attention heads merged without a transpose.
# In:  X [1, T, 4100]  spectrogram, last axis ((freq * 2 + stereo) * 2 + re/im)   Out: [1, 6, T, 4100] complex masks, same layout.
# Usage: rofo_export.py <weights.safetensors> <T> <out npu fp32.onnx> <out app.onnx (fp16 weights, fp32 maths)>
import sys, math, torch, torch.nn as nn, numpy as np, onnx
from onnx import helper, numpy_helper, TensorProto
from safetensors.torch import load_file

CFG = dict(dim=256, depth=12, heads=8, dim_head=64, num_stems=6,
           freqs_per_bands=(2,) * 24 + (4,) * 12 + (12,) * 8 + (24,) * 8 + (48,) * 8 + (128, 129))   # BS-Rofo-SW-Fixed.yaml

def groups(fpb):
    """consecutive bands of the same width: (first band, count, width in inputs = f * 2 stereo * 2 complex)"""
    out, i = [], 0
    while i < len(fpb):
        j = i
        while j < len(fpb) and fpb[j] == fpb[i]: j += 1
        out.append((i, j - i, fpb[i] * 4)); i = j
    return out

def safe_norm(x, g):
    """F.normalize(x) * sqrt(d) * gamma, without overflowing fp16: x is divided by its largest value first."""
    m = x.abs().amax(-1, keepdim=True).clamp_min(1e-4)
    y = x / m
    return y * torch.rsqrt((y * y).sum(-1, keepdim=True).clamp_min(1e-8)) * g


class Rofo(nn.Module):
    def __init__(self, T, W):
        super().__init__()
        c = CFG
        self.T, self.depth, self.H, self.dh, self.dim = T, c['depth'], c['heads'], c['dim_head'], c['dim']
        self.fpb = c['freqs_per_bands']; self.nb = len(self.fpb); self.G = groups(self.fpb); self.S = c['num_stems']
        assert sum(self.fpb) == 1025
        P = lambda t: nn.Parameter(t.float().contiguous(), requires_grad=False)
        sd = math.sqrt(self.dim)
        # band split: per group gamma [nb, din], W [nb, din, 256], b [nb, 1, 256]
        self.bs_g, self.bs_w, self.bs_b = nn.ParameterList(), nn.ParameterList(), nn.ParameterList()
        for (b0, n, din) in self.G:
            self.bs_g.append(P(torch.stack([W[f'band_split.to_features.{b}.0.gamma'] * math.sqrt(din) for b in range(b0, b0 + n)])[:, None, :]))
            self.bs_w.append(P(torch.stack([W[f'band_split.to_features.{b}.1.weight'].t() for b in range(b0, b0 + n)])))
            self.bs_b.append(P(torch.stack([W[f'band_split.to_features.{b}.1.bias'] for b in range(b0, b0 + n)])[:, None, :]))
        # rotary: interleaved pairs, R = rotate_half as a matrix, folded into the q/k weights
        R = torch.zeros(self.dh, self.dh)
        for i in range(self.dh // 2): R[2 * i + 1, 2 * i] = -1; R[2 * i, 2 * i + 1] = 1
        Rb = torch.block_diag(*[R] * self.H)
        self.blocks = nn.ModuleList()
        for l in range(self.depth):
            for t in (0, 1):   # 0 time, 1 freq
                p = f'layers.{l}.{t}.layers.0.'
                m = nn.Module()
                qkv = W[p + '0.to_qkv.weight']  # [1536, 256] rows: (qkv h d)
                inner = self.H * self.dh
                g = W[p + '0.norm.gamma'] * sd
                wq, wk, wv = (qkv[i * inner:(i + 1) * inner].t() * g[:, None] for i in range(3))   # [256, 512], norm gamma folded in
                wq = wq * self.dh ** -0.5
                m.wq, m.wqr, m.wk, m.wkr, m.wv = P(wq), P(wq @ Rb), P(wk), P(wk @ Rb), P(wv)
                m.wg, m.bg = P(W[p + '0.to_gates.weight'].t() * g[:, None]), P(W[p + '0.to_gates.bias'])
                m.wo = P(W[p + '0.to_out.0.weight'].t().reshape(self.H, self.dh, self.dim))   # [8, 64, 256]: per head, rows (h d)
                g2 = W[p + '1.net.0.gamma'] * sd
                m.w1, m.b1 = P(W[p + '1.net.1.weight'].t() * g2[:, None]), P(W[p + '1.net.1.bias'])
                m.w2, m.b2 = P(W[p + '1.net.4.weight'].t()), P(W[p + '1.net.4.bias'])
                N = T if t == 0 else self.nb
                fr = W[p + '0.rotary_embed.freqs']
                ang = torch.arange(N).float()[:, None] * fr[None, :]
                ang = ang.repeat_interleave(2, -1)   # [N, 64]
                m.cos, m.sin = P(ang.cos().repeat(1, self.H)), P(ang.sin().repeat(1, self.H))   # [N, 512]
                self.blocks.append(m)
        self.fg = P(W['final_norm.gamma'] * sd)
        # mask estimators per group: W1 [S, n, 256, 1024], W2 [S, n, 1024, 2 din]
        self.m_w1, self.m_b1, self.m_w2, self.m_b2 = (nn.ParameterList() for _ in range(4))
        for (b0, n, din) in self.G:
            st = lambda k, tr: torch.stack([torch.stack([(W[f'mask_estimators.{s}.to_freqs.{b}.0.{k}'].t() if tr else W[f'mask_estimators.{s}.to_freqs.{b}.0.{k}'][None, :]) for b in range(b0, b0 + n)]) for s in range(self.S)])
            w1, b1, w2, b2 = st('0.weight', 1), st('0.bias', 0), st('2.weight', 1), st('2.bias', 0)
            w1 = w1 * self.fg[None, None, :, None]   # final norm gamma folded in
            self.m_w1.append(P(w1)); self.m_b1.append(P(b1)); self.m_w2.append(P(w2)); self.m_b2.append(P(b2))

    def attn_ff(self, m, x):
        B, N, _ = x.shape
        H, dh = self.H, self.dh
        y = safe_norm(x, 1.0)
        q = (y @ m.wq) * m.cos + (y @ m.wqr) * m.sin
        k = (y @ m.wk) * m.cos + (y @ m.wkr) * m.sin
        v = y @ m.wv
        q, k, v = (z.reshape(B, N, H, dh).transpose(1, 2) for z in (q, k, v))
        a = torch.softmax(q @ k.transpose(-1, -2), -1) @ v              # [B, H, N, dh]
        gate = torch.sigmoid(y @ m.wg + m.bg).transpose(1, 2)[..., None]  # [B, H, N, 1]
        # heads merged by a per-head MatMul and a sum, not transpose + reshape + MatMul: the HTP compiler cannot tile that
        # for 512 frames into the 8 MB of VTCM ("not sufficiently tiled to fit in TCM")
        x = x + ((a * gate) @ m.wo).sum(1)
        y = safe_norm(x, 1.0)
        h = torch.nn.functional.gelu(y @ m.w1 + m.b1)
        return x + h @ m.w2 + m.b2

    def forward(self, X):
        T = self.T
        x = X.reshape(T, 4100)
        feats = []
        for gi, (b0, n, din) in enumerate(self.G):
            s = sum(self.fpb[:b0]) * 4
            xs = x[:, s:s + n * din].reshape(T, n, din).transpose(0, 1)        # [n, T, din]
            feats.append(safe_norm(xs, self.bs_g[gi]) @ self.bs_w[gi] + self.bs_b[gi])
        x = torch.cat(feats, 0)                                                # [62, T, 256]  (band, time)
        for l in range(self.depth):
            x = self.attn_ff(self.blocks[2 * l], x)                            # attention over time
            x = self.attn_ff(self.blocks[2 * l + 1], x.transpose(0, 1))        # attention over bands
            x = x.transpose(0, 1)
        y = safe_norm(x, 1.0)                                                  # final norm (gamma in m_w1)
        outs = []
        for gi, (b0, n, din) in enumerate(self.G):
            yg = y[b0:b0 + n][None]                                            # [1, n, T, 256]
            h = torch.tanh(yg @ self.m_w1[gi] + self.m_b1[gi])                  # [S, n, T, 1024]
            o = h @ self.m_w2[gi] + self.m_b2[gi]                              # [S, n, T, 2 din]
            o = o[..., :din] * torch.sigmoid(o[..., din:])                     # GLU
            outs.append(o.transpose(1, 2).reshape(self.S, T, n * din))
        return torch.cat(outs, -1)[None]                                       # [1, 6, T, 4100]


def half_weights(src, dst):
    """Big float initializers stored as fp16 with a Cast back to fp32: half the download, fp32 maths on the CPU."""
    m = onnx.load(src); g = m.graph; casts = []
    for t in g.initializer:
        if t.data_type == TensorProto.FLOAT and np.prod(t.dims) >= 1024:
            a = numpy_helper.to_array(t).astype(np.float16); name = t.name
            t.CopyFrom(numpy_helper.from_array(a, name + '_h'))
            casts.append(helper.make_node('Cast', [name + '_h'], [name], to=TensorProto.FLOAT, name='cast_' + name))
    rest = list(g.node); del g.node[:]; g.node.extend(casts + rest)
    onnx.checker.check_model(m, full_check=False)
    onnx.save(m, dst)


if __name__ == '__main__':
    wf, T, out_npu, out_app = sys.argv[1], int(sys.argv[2]), sys.argv[3], sys.argv[4]
    m = Rofo(T, load_file(wf)).eval()
    X = torch.randn(1, T, 4100) * 10
    with torch.no_grad():
        torch.onnx.export(m, (X,), out_npu, input_names=['spec'], output_names=['masks'], opset_version=17, do_constant_folding=True, dynamo=False)
    half_weights(out_npu, out_app)
    import onnxruntime as ort
    with torch.no_grad(): ref = m(X).numpy()
    for f in (out_npu, out_app):
        y = ort.InferenceSession(f, providers=['CPUExecutionProvider']).run(None, {'spec': X.numpy()})[0]
        err = np.sqrt(np.mean((y - ref) ** 2) / np.mean(ref ** 2))
        print(f, 'rel rms err vs torch %.2e' % err); assert err < (1e-4 if f == out_npu else 5e-2), f
