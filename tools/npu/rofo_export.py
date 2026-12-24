# Exports a RoFormer separator for the app: BS-RoFormer SW (6 stems, also rewritten for the Snapdragon NPU), and the 1-stem
# BS-RoFormer karaoke and Mel-Band RoFormer models (vocals, dereverb), which the app runs on the CPU.
# The network is written here from scratch (Music-Source-Separation-Training's BSRoformer / MelBandRoformer, same weights): what the NPU needs -
#   * no value is squared before it is scaled down: RMSNorm's sum of squares overflows fp16 (max 65504) on raw spectrogram
#     values of a few hundred, which is what made Demucs' stems silent (see fp16_fix.py); every norm divides by the largest |x| first;
#   * rotary position embedding as fixed cos/sin tables, its pair swap folded into the q/k weights;
#   * bands of one width run as one batched MatMul; every tensor has rank <= 4; no STFT inside (Java does it);
#   * norm gains and the attention scale folded into the next weights; attention heads merged without a transpose.
# Mel-Band RoFormer: its bands overlap (a mel filter bank decides which bins each band reads), so the inputs are picked with one
# Gather per band width and the masks of overlapping bands are averaged inside the graph (a Gather per overlap layer): the app sees
# the same input and output as for BS-RoFormer. Each of its transformers ends in an RMSNorm, and it has no final norm.
# In:  X [1, T, 4100]  spectrogram, last axis ((freq * 2 + stereo) * 2 + re/im)   Out: [1, S, T, 4100] complex masks, same layout.
# Usage: rofo_export.py <weights .safetensors or .ckpt> <T> <out npu fp32.onnx> <out app.onnx (fp16 weights, fp32 math)> [model]
#   model: sw (default), kara (anvuew BS-RoFormer karaoke), melvoc (Kim Mel-Band RoFormer vocals), melderev (anvuew dereverb),
#          melcrowd (crowd removal), meldenoise (noise removal), malefemale (male / female voices), viperx (BS-RoFormer ViperX 1297 vocals),
#          melvoc-<name>: any other Mel-Band RoFormer of Kim's design (dim 384, depth 6, 60 bands), e.g. Aname's Duality,
#          mega-trunk / mega-head:<instrument>: MVSep Mega (ZFTurbo, MIT; 53 instruments) cut in two, so each instrument downloads on its own:
#            trunk: spectrogram in, the shared band features out: X [1, T, 4100] -> feats [1, 62, T, 256] (band split, the 24 transformers, final norm)
#            head:  feats [1, 62, T, 256] -> masks [1, 1, T, 4100] (that instrument's mask estimator; same layout as the other RoFormers)
#          The trunk then one head gives what the whole model gives for that instrument (checked below against the uncut model).
#          conf: BS Conformer (Medium; ZFTurbo, MIT): BS-RoFormer's band split and mask estimators around Conformer blocks, 4 stems
#            (drums, bass, other, vocals). Checked below against conf_ref, a plain transcription of the original model.
import sys, math, torch, torch.nn as nn, numpy as np, onnx
from onnx import helper, numpy_helper, TensorProto

SW = (2,) * 24 + (4,) * 12 + (12,) * 8 + (24,) * 8 + (48,) * 8 + (128, 129)
CFGS = {
    'sw':       dict(dim=256, depth=12, heads=8, dim_head=64, num_stems=6, freqs_per_bands=SW),   # BS-Rofo-SW-Fixed.yaml
    'kara':     dict(dim=256, depth=12, heads=8, dim_head=64, num_stems=1, freqs_per_bands=SW),   # karaoke_bs_roformer_anvuew.yaml
    'melvoc':   dict(dim=384, depth=6, heads=8, dim_head=64, num_stems=1, mel_bands=60),          # config_vocals_mel_band_roformer_kj.yaml
    'melderev': dict(dim=384, depth=6, heads=8, dim_head=64, num_stems=1, mel_bands=60),          # dereverb_mel_band_roformer_anvuew.yaml
    'melcrowd': dict(dim=384, depth=6, heads=8, dim_head=64, num_stems=1, mel_bands=60),          # model_mel_band_roformer_crowd.yaml (aufr33, viperx)
    'meldenoise': dict(dim=384, depth=6, heads=8, dim_head=64, num_stems=1, mel_bands=60),        # model_mel_band_roformer_denoise.yaml (aufr33)
    'malefemale': dict(dim=384, depth=8, heads=8, dim_head=64, num_stems=2, freqs_per_bands=SW),  # config_chorus_male_female_bs_roformer.yaml (Sucial)
    'viperx':   dict(dim=512, depth=12, heads=8, dim_head=64, num_stems=1, freqs_per_bands=SW),   # model_bs_roformer_ep_317_sdr_12.9755.yaml
    'mega':     dict(dim=256, depth=12, heads=8, dim_head=64, num_stems=53, freqs_per_bands=SW),  # mvsep_mega_model_bs_roformer_53_stems.yaml (mlp_expansion 2: read from the weights)
    'conf':     dict(dim=256, depth=6, heads=8, dim_head=64, num_stems=4, freqs_per_bands=SW, conformer=True),   # BS Conformer (Medium), ZFTurbo v1.0.18: drums, bass, other, vocals
}
# MVSep Mega's instruments, in its mask estimators' order (training.instruments of mvsep_mega_model_bs_roformer_53_stems.yaml)
MEGA = ['accordion', 'acoustic-guitar', 'back-vocal', 'banjo', 'bass', 'bassoon', 'bells', 'bowed_strings', 'brass', 'cello', 'clarinet',
        'congas', 'digital-piano', 'dobro', 'double-bass', 'drums', 'electric-guitar', 'flute', 'french-horn', 'glockenspiel', 'guitar',
        'harmonica', 'harp', 'harpsichord', 'hh', 'keys', 'kick', 'lead-vocal', 'mandolin', 'marimba', 'oboe', 'organ', 'percussion',
        'piano', 'saxophone', 'sitar', 'snare', 'strings', 'synth', 'tambourine', 'timpani', 'toms', 'triangle', 'trombone', 'trumpet',
        'tuba', 'ukulele', 'viola', 'violin', 'vocal', 'wind', 'wind-chimes', 'woodwind']
assert len(MEGA) == 53
CFG = CFGS['sw']
# Speedworks "coarser time steps, tuned": a model name ending in _c<k> (viperx_c2) is that model with its time positions k times
# apart, for STFT steps k times its own (each piece then covers k times as much of the song). 1 = the model as trained.
TIME_SCALE = 1.0
# Speedworks "rotary split": a model name ending in _rs (sw_rs) writes the rotary position step with half the sums. The q and k
# weights' columns are split into each pair's first and second number (a, b); then a' = a cos - b sin, b' = b cos + a sin, and each
# head's q and k are (a', b') joined, which gives the same scores. The same math as the default form, which runs two more [dim, inner] MatMuls (q @ R, k @ R) instead.
ROT_SPLIT = False


def mel_bands(n_bands, sr=44100, n_fft=2048):
    """Which STFT bins each band reads: librosa.filters.mel(sr, n_fft, n_mels) > 0 (Slaney scale and norm), with the first and the
    last bin forced in, as MelBandRoformer does. Returns a list of bin lists."""
    def hz_to_mel(f):
        f = np.asanyarray(f, dtype=np.float64); fsp = 200.0 / 3; mels = f / fsp
        min_log_hz = 1000.0; min_log_mel = min_log_hz / fsp; logstep = np.log(6.4) / 27.0
        return np.where(f >= min_log_hz, min_log_mel + np.log(np.maximum(f, 1e-10) / min_log_hz) / logstep, mels)
    def mel_to_hz(m):
        m = np.asanyarray(m, dtype=np.float64); fsp = 200.0 / 3; freqs = fsp * m
        min_log_hz = 1000.0; min_log_mel = min_log_hz / fsp; logstep = np.log(6.4) / 27.0
        return np.where(m >= min_log_mel, min_log_hz * np.exp(logstep * (m - min_log_mel)), freqs)
    nb = 1 + n_fft // 2
    fftfreqs = np.fft.rfftfreq(n=n_fft, d=1.0 / sr)
    mel_f = mel_to_hz(np.linspace(hz_to_mel(0.0), hz_to_mel(sr / 2.0), n_bands + 2))
    fdiff = np.diff(mel_f); ramps = np.subtract.outer(mel_f, fftfreqs)
    w = np.zeros((n_bands, nb), dtype=np.float32)
    for i in range(n_bands):
        w[i] = np.maximum(0, np.minimum(-ramps[i] / fdiff[i], ramps[i + 2] / fdiff[i + 1]))
    w *= (2.0 / (mel_f[2:n_bands + 2] - mel_f[:n_bands]))[:, None]
    w[0, 0] = 1.0; w[-1, -1] = 1.0
    m = w > 0
    assert m.any(0).all(), 'every bin must be in a band'
    return [list(np.nonzero(m[b])[0]) for b in range(n_bands)]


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
    def __init__(self, T, W, c=None, stems=None, part='all'):
        super().__init__()
        c = c or CFG
        self.T, self.depth, self.H, self.dh, self.dim = T, c['depth'], c['heads'], c['dim_head'], c['dim']
        self.stems = list(stems) if stems is not None else list(range(c['num_stems']))   # which mask estimators to keep
        self.S = len(self.stems)
        self.part = part   # 'all': spectrogram -> masks; 'trunk': spectrogram -> band features; 'head': band features -> masks
        self.mel = 'mel_bands' in c
        if self.mel:
            self.bins = mel_bands(c['mel_bands'])
            self.fpb = tuple(len(b) for b in self.bins)
        else:
            self.fpb = c['freqs_per_bands']; assert sum(self.fpb) == 1025
            self.bins, f0 = [], 0
            for w in self.fpb: self.bins.append(list(range(f0, f0 + w))); f0 += w
        self.nb = len(self.fpb); self.G = groups(self.fpb)
        P = lambda t: nn.Parameter(t.float().contiguous(), requires_grad=False)
        sd = math.sqrt(self.dim)
        # inputs each band reads, in MelBandRoformer's order: bin, stereo, re/im
        cols = [[(f * 2 + ch) * 2 + ri for f in bb for ch in (0, 1) for ri in (0, 1)] for bb in self.bins]
        if self.mel:   # one Gather per group of same-width bands: index [n, din]
            self.gidx = [torch.tensor([cols[b] for b in range(b0, b0 + n)], dtype=torch.long) for (b0, n, din) in self.G]
        # band split: per group gamma [nb, din], W [nb, din, dim], b [nb, 1, dim]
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
        self.onorm = []   # MelBandRoformer: the RMSNorm that ends each transformer (gain * sqrt(dim)), or None
        self.conf = bool(c.get('conformer'))   # BS Conformer: each transformer layer is a Conformer block (see conf_block)
        for l in range(self.depth):
            for t in (0, 1):   # 0 time, 1 freq
                p = f'layers.{l}.{t}.layers.0.'
                a = p + ('attn.' if self.conf else '0.')   # the attention's weights
                m = nn.Module()
                qkv = W[a + 'to_qkv.weight']  # [3 * inner, dim] rows: (qkv h d)
                inner = self.H * self.dh
                g = W[a + 'norm.gamma'] * sd
                wq, wk, wv = (qkv[i * inner:(i + 1) * inner].t() * g[:, None] for i in range(3))   # [dim, inner], norm gamma folded in
                wq = wq * self.dh ** -0.5
                if ROT_SPLIT:
                    ia = torch.tensor([h * self.dh + 2 * i for h in range(self.H) for i in range(self.dh // 2)])
                    m.wqa, m.wqb, m.wka, m.wkb, m.wv = P(wq[:, ia]), P(wq[:, ia + 1]), P(wk[:, ia]), P(wk[:, ia + 1]), P(wv)
                else:
                    m.wq, m.wqr, m.wk, m.wkr, m.wv = P(wq), P(wq @ Rb), P(wk), P(wk @ Rb), P(wv)
                m.wg, m.bg = P(W[a + 'to_gates.weight'].t() * g[:, None]), P(W[a + 'to_gates.bias'])
                m.wo = P(W[a + 'to_out.0.weight'].t().reshape(self.H, self.dh, self.dim))   # [H, dh, dim]: per head, rows (h d)
                if self.conf:
                    self.conf_weights(m, W, p, P, sd)
                else:
                    g2 = W[p + '1.net.0.gamma'] * sd
                    m.w1, m.b1 = P(W[p + '1.net.1.weight'].t() * g2[:, None]), P(W[p + '1.net.1.bias'])
                    m.w2, m.b2 = P(W[p + '1.net.4.weight'].t()), P(W[p + '1.net.4.bias'])
                N = T if t == 0 else self.nb
                fr = W.get(a + 'rotary_embed.freqs')
                if fr is None: fr = 1.0 / (10000 ** (torch.arange(0, self.dh, 2).float() / self.dh))   # RotaryEmbedding's default
                ang = (torch.arange(N).float() * (TIME_SCALE if t == 0 else 1.0))[:, None] * fr[None, :]   # TIME_SCALE: Speedworks coarser steps
                if ROT_SPLIT: m.cos, m.sin = P(ang.cos().repeat(1, self.H)), P(ang.sin().repeat(1, self.H))   # [N, inner / 2]: one angle per pair
                else:
                    ang = ang.repeat_interleave(2, -1)   # [N, dh]
                    m.cos, m.sin = P(ang.cos().repeat(1, self.H)), P(ang.sin().repeat(1, self.H))   # [N, inner]
                on = f'layers.{l}.{t}.norm.gamma'
                if on in W: m.og = P(W[on] * sd)
                self.blocks.append(m)
        self.has_final = 'final_norm.gamma' in W
        self.fg = P(W['final_norm.gamma'] * sd) if self.has_final else None
        # mask estimators per group: a stack of Linear layers with Tanh between, then GLU. Layer k: W [S, n, in, out], b [S, n, 1, out]
        nlin, s0 = 0, (self.stems[0] if self.stems else 0)
        while self.S and f'mask_estimators.{s0}.to_freqs.0.0.{2 * nlin}.weight' in W: nlin += 1
        self.nlin = nlin
        self.m_w = nn.ModuleList()
        for (b0, n, din) in (self.G if self.S else ()):   # a Mega trunk has no mask estimators
            gm = nn.Module(); gm.w = nn.ParameterList(); gm.b = nn.ParameterList()
            for k in range(nlin):
                w = torch.stack([torch.stack([W[f'mask_estimators.{s}.to_freqs.{b}.0.{2 * k}.weight'].float().t() for b in range(b0, b0 + n)]) for s in self.stems])
                bb = torch.stack([torch.stack([W[f'mask_estimators.{s}.to_freqs.{b}.0.{2 * k}.bias'].float()[None, :] for b in range(b0, b0 + n)]) for s in self.stems])
                if k == 0 and self.has_final: w = w * self.fg[None, None, :, None]   # final norm gamma folded in
                gm.w.append(P(w)); gm.b.append(P(bb))
            # the last layer is padded to at least 16 outputs per GLU half (zeros, sliced off again), see forward()
            gm.w0 = [t.data.clone() for t in gm.w]; gm.b0 = [t.data.clone() for t in gm.b]   # unchanged weights for the reference path (not exported)
            gm.dp = max(din, 16)
            if gm.dp > din:
                w, bb = gm.w[nlin - 1].data, gm.b[nlin - 1].data
                wp = torch.zeros(*w.shape[:-1], 2 * gm.dp); bp = torch.zeros(*bb.shape[:-1], 2 * gm.dp)
                wp[..., :din] = w[..., :din]; wp[..., gm.dp:gm.dp + din] = w[..., din:]
                bp[..., :din] = bb[..., :din]; bp[..., gm.dp:gm.dp + din] = bb[..., din:]
                gm.w[nlin - 1] = P(wp); gm.b[nlin - 1] = P(bp)
            self.m_w.append(gm)
        if self.mel:   # averaging the overlapping bands: out[p] = sum over layers L of O[idx_L[p]] / count[p]; O has a zero last column
            Dtot = sum(len(cc) for cc in cols); zero = Dtot
            owner = [[] for _ in range(4100)]; off = 0
            for cc in cols:
                for j, pidx in enumerate(cc): owner[pidx].append(off + j)
                off += len(cc)
            nl = max(len(o) for o in owner)
            self.oidx = [torch.tensor([o[L] if L < len(o) else zero for o in owner], dtype=torch.long) for L in range(nl)]
            self.ocnt = P(1.0 / torch.tensor([max(1, len(o)) for o in owner], dtype=torch.float32))

    def attn(self, m, x):
        """the attention's contribution (to be added to x)"""
        B, N, _ = x.shape
        H, dh = self.H, self.dh
        y = safe_norm(x, 1.0)
        v = y @ m.wv
        if ROT_SPLIT:
            qa, qb, ka, kb = y @ m.wqa, y @ m.wqb, y @ m.wka, y @ m.wkb   # [B, N, inner / 2] each
            qa, qb = qa * m.cos - qb * m.sin, qb * m.cos + qa * m.sin
            ka, kb = ka * m.cos - kb * m.sin, kb * m.cos + ka * m.sin
            qa, qb, ka, kb = (z.reshape(B, N, H, dh // 2).transpose(1, 2) for z in (qa, qb, ka, kb))
            q, k = torch.cat((qa, qb), -1), torch.cat((ka, kb), -1)        # one score MatMul (two summed needed 1.2 GB of NPU memory)
            v = v.reshape(B, N, H, dh).transpose(1, 2)
            a = torch.softmax(q @ k.transpose(-1, -2), -1) @ v
        else:
            q = (y @ m.wq) * m.cos + (y @ m.wqr) * m.sin
            k = (y @ m.wk) * m.cos + (y @ m.wkr) * m.sin
            q, k, v = (z.reshape(B, N, H, dh).transpose(1, 2) for z in (q, k, v))
            a = torch.softmax(q @ k.transpose(-1, -2), -1) @ v              # [B, H, N, dh]
        gate = torch.sigmoid(y @ m.wg + m.bg).transpose(1, 2)[..., None]  # [B, H, N, 1]
        # heads merged by a per-head MatMul and a sum, not transpose + reshape + MatMul: the HTP compiler cannot tile that
        # for 512 frames into the 8 MB of VTCM ("not sufficiently tiled to fit in TCM")
        return ((a * gate) @ m.wo).sum(1)

    @staticmethod
    def ff(x, w1, b1, w2, b2):
        """RMSNorm (gain in w1), Linear, GELU, Linear: the feed-forward's contribution"""
        return torch.nn.functional.gelu(safe_norm(x, 1.0) @ w1 + b1) @ w2 + b2

    def attn_ff(self, m, x):
        x = x + self.attn(m, x)
        x = x + self.ff(x, m.w1, m.b1, m.w2, m.b2)
        if hasattr(m, 'og'): x = safe_norm(x, m.og)                      # MelBandRoformer: the transformer's output norm
        return x

    # BS Conformer (ZFTurbo, Music-Source-Separation-Training models/bs_roformer/bs_conformer.py): each transformer layer is one
    # ConformerBlock: x += FF1(x) / 2; x += attention; x += conv module; x += FF2(x) / 2; then RMSNorm. The conv module is
    # RMSNorm, pointwise conv to 2 x inner, GLU, depthwise conv (kernel 31, zero padding) along the sequence, BatchNorm, SiLU,
    # pointwise conv back. Here: the halves of the macaron FFs folded into their last Linear, the pointwise convs as MatMuls (the GLU's
    # two halves as two MatMuls), BatchNorm (eval) folded into the depthwise conv, which runs as one Conv2d over a single image
    # [1, inner, batch, sequence] with a 1 x 31 kernel (no batch axis for the NPU to walk one item at a time).
    def conf_weights(self, m, W, p, P, sd):
        for f in ('ff1', 'ff2'):
            q = p + f + '.ff.net.'
            g = W[q + '0.gamma'] * sd
            setattr(m, f + '_w1', P(W[q + '1.weight'].t() * g[:, None])); setattr(m, f + '_b1', P(W[q + '1.bias']))
            setattr(m, f + '_w2', P(W[q + '4.weight'].t() * 0.5)); setattr(m, f + '_b2', P(W[q + '4.bias'] * 0.5))
        q = p + 'conv.net.'
        g = W[q + '0.gamma'] * sd
        w = W[q + '2.weight'][:, :, 0].t() * g[:, None]                 # [dim, 2 * inner]
        b = W[q + '2.bias']
        inner = w.shape[1] // 2
        m.cw_a, m.cb_a, m.cw_g, m.cb_g = P(w[:, :inner]), P(b[:inner]), P(w[:, inner:]), P(b[inner:])   # GLU: a * sigmoid(gate)
        dw, db = W[q + '4.weight'].float(), W[q + '4.bias'].float()      # [inner, 1, k]
        if q + '5.running_var' in W:                                    # BatchNorm1d (eval, eps 1e-5) folded into the depthwise conv
            s = W[q + '5.weight'] / torch.sqrt(W[q + '5.running_var'] + 1e-5)
            dw = dw * s[:, None, None]; db = (db - W[q + '5.running_mean']) * s + W[q + '5.bias']
        m.dw, m.db = P(dw[:, :, None, :]), P(db)                        # [inner, 1, 1, k]
        m.cw_o, m.cb_o = P(W[q + '7.weight'][:, :, 0].t()), P(W[q + '7.bias'])   # [inner, dim]
        m.og = P(W[p + 'out_norm.gamma'] * sd)

    def conf_block(self, m, x):                                          # x [B, N, dim], the sequence along N
        x = x + self.ff(x, m.ff1_w1, m.ff1_b1, m.ff1_w2, m.ff1_b2)
        x = x + self.attn(m, x)
        y = safe_norm(x, 1.0)
        h = (y @ m.cw_a + m.cb_a) * torch.sigmoid(y @ m.cw_g + m.cb_g)     # [B, N, inner]
        h = h.permute(2, 0, 1)[None]                                       # [1, inner, B, N]
        k = m.dw.shape[-1]
        h = torch.nn.functional.conv2d(h, m.dw, m.db, padding=(0, k // 2), groups=h.shape[1])
        h = h * torch.sigmoid(h)                                           # SiLU
        x = x + h.reshape(h.shape[1:]).permute(1, 2, 0) @ m.cw_o + m.cb_o
        x = x + self.ff(x, m.ff2_w1, m.ff2_b1, m.ff2_w2, m.ff2_b2)
        return safe_norm(x, m.og)

    def layer(self, m, x):
        return self.conf_block(m, x) if self.conf else self.attn_ff(m, x)

    def forward(self, X):
        if self.part == 'head': return self.heads(X[0])
        y = self.trunk(X)
        return y[None] if self.part == 'trunk' else self.heads(y)

    def trunk(self, X):
        T = self.T
        x = X.reshape(T, 4100)
        feats = []
        for gi, (b0, n, din) in enumerate(self.G):
            if self.mel: xs = x[:, self.gidx[gi]].permute(1, 0, 2)               # [n, T, din]
            else:
                s = sum(self.fpb[:b0]) * 4
                xs = x[:, s:s + n * din].reshape(T, n, din).transpose(0, 1)    # [n, T, din]
            feats.append(safe_norm(xs, self.bs_g[gi]) @ self.bs_w[gi] + self.bs_b[gi])
        x = torch.cat(feats, 0)                                                # [bands, T, dim]  (band, time)
        for l in range(self.depth):
            x = self.layer(self.blocks[2 * l], x)                              # attention over time
            x = self.layer(self.blocks[2 * l + 1], x.transpose(0, 1))          # attention over bands
            x = x.transpose(0, 1)
        return safe_norm(x, 1.0) if self.has_final else x                      # final norm (gamma in the first mask layer)

    def heads(self, y):                                                        # y [bands, T, dim]
        T = self.T
        outs = []
        for gi, (b0, n, din) in enumerate(self.G):
            gm = self.m_w[gi]
            if getattr(self, 'ref', False):              # check only: the original batched form with the unpadded weights
                h = y[b0:b0 + n][None]
                for k in range(self.nlin):
                    h = h @ gm.w0[k] + gm.b0[k]
                    if k < self.nlin - 1: h = torch.tanh(h)
                o = h[..., :din] * torch.sigmoid(h[..., din:])
                outs.append(o.transpose(1, 2).reshape(self.S, T, n * din))
                continue
            # several stems: one estimator per stem, each the same graph as a one-stem model's ([n, T, dim] @ [n, dim, out]).
            # The single [1, n, T, dim] @ [S, n, dim, out] (batch broadcast over the stems) is only in the 6-stem: on the S24 Ultra
            # its NPU piece holding the estimators stopped the NPU process (DspTransport 0x10, 1003) in both -7 and -8.
            # In -9 the NPU still stopped in the piece holding only the 24 narrowest bands ([24, T, 1024] @ [24, 1024, 16]); the
            # piece before it, with groups of 8 and 12 bands and 32 to 192 outputs, ran. So at most 12 bands per MatMul and at least
            # 16 outputs per GLU half (dp): every MatMul then has a shape that ran on the S24 Ultra ([12, T, 1024] @ [12, 1024, 32]).
            per = []
            for si in range(self.S):
                ch = []
                for c0 in range(0, n, 12):
                    c1 = min(n, c0 + 12)
                    h = y[b0 + c0:b0 + c1]                                     # [<=12, T, dim]
                    for k in range(self.nlin):
                        h = h @ gm.w[k][si][c0:c1] + gm.b[k][si][c0:c1]        # [<=12, T, out]
                        if k < self.nlin - 1: h = torch.tanh(h)
                    ch.append(h[..., :din] * torch.sigmoid(h[..., gm.dp:gm.dp + din]))   # GLU
                o = torch.cat(ch, 0) if len(ch) > 1 else ch[0]                 # [n, T, din]
                per.append(o.transpose(0, 1).reshape(T, n * din))
            outs.append(torch.stack(per))                                      # [S, T, n * din]
        o = torch.cat(outs, -1)                                                # [S, T, bands' inputs]
        if self.mel:
            o = torch.cat([o, torch.zeros_like(o[..., :1])], -1)
            o = sum(o[..., ix] for ix in self.oidx) * self.ocnt
        return o[None]                                                         # [1, S, T, 4100]


def conf_ref(W, c, X):
    """BS Conformer written plainly from the original (bs_conformer.py: RMSNorm as F.normalize * sqrt(d) * gamma, rotary as
    rotary_embedding_torch's interleaved pairs, nn.Conv1d and BatchNorm1d in eval), from spectrogram X [1, T, 4100] to the complex
    masks [1, S, T, 4100]. Only to check the rewrite above; slow."""
    F = torch.nn.functional
    W = {k: v.float() for k, v in W.items()}
    T = X.shape[1]; dim, H, dh = c['dim'], c['heads'], c['dim_head']
    rms = lambda x, g: F.normalize(x, dim=-1) * x.shape[-1] ** 0.5 * g
    def lin(x, q): return F.linear(x, W[q + '.weight'], W.get(q + '.bias'))
    def ff(x, q): return lin(F.gelu(lin(rms(x, W[q + '.0.gamma']), q + '.1')), q + '.4')
    def rot(x, fr):                                       # x [B, H, N, dh]
        ang = (torch.arange(x.shape[2]).float()[:, None] * fr[None, :]).repeat_interleave(2, -1)
        x2 = x.reshape(*x.shape[:-1], dh // 2, 2); xr = torch.stack((-x2[..., 1], x2[..., 0]), -1).reshape(x.shape)
        return x * ang.cos() + xr * ang.sin()
    def attn(x, q):
        B, N, _ = x.shape; y = rms(x, W[q + 'norm.gamma'])
        qkv = F.linear(y, W[q + 'to_qkv.weight']).reshape(B, N, 3, H, dh).permute(2, 0, 3, 1, 4)
        fr = W.get(q + 'rotary_embed.freqs', 1.0 / (10000 ** (torch.arange(0, dh, 2).float() / dh)))
        qq, kk, vv = rot(qkv[0], fr), rot(qkv[1], fr), qkv[2]
        o = torch.softmax(qq @ kk.transpose(-1, -2) * dh ** -0.5, -1) @ vv
        o = o * torch.sigmoid(lin(y, q + 'to_gates')).transpose(1, 2)[..., None]
        return F.linear(o.transpose(1, 2).reshape(B, N, H * dh), W[q + 'to_out.0.weight'])
    def conv(x, q):
        h = rms(x, W[q + '0.gamma']).transpose(1, 2)
        h = F.glu(F.conv1d(h, W[q + '2.weight'], W[q + '2.bias']), dim=1)
        k = W[q + '4.weight'].shape[-1]
        h = F.conv1d(h, W[q + '4.weight'], W[q + '4.bias'], padding=(k - 1) // 2, groups=h.shape[1])
        if q + '5.running_var' in W:
            h = F.batch_norm(h, W[q + '5.running_mean'], W[q + '5.running_var'], W[q + '5.weight'], W[q + '5.bias'], False, 0.0, 1e-5)
        h = F.silu(h)
        return F.conv1d(h, W[q + '7.weight'], W[q + '7.bias']).transpose(1, 2)
    def block(x, p):
        x = x + 0.5 * ff(x, p + 'ff1.ff.net'); x = x + attn(x, p + 'attn.'); x = x + conv(x, p + 'conv.net.')
        x = x + 0.5 * ff(x, p + 'ff2.ff.net'); return rms(x, W[p + 'out_norm.gamma'])
    fpb = c['freqs_per_bands']; x = X.reshape(T, 4100); feats, s = [], 0
    for b, f in enumerate(fpb):
        xi = x[:, s:s + f * 4]; s += f * 4
        feats.append(lin(rms(xi, W[f'band_split.to_features.{b}.0.gamma']), f'band_split.to_features.{b}.1'))
    x = torch.stack(feats, 1)                             # [T, bands, dim]
    for l in range(c['depth']):
        x = block(x.transpose(0, 1), f'layers.{l}.0.layers.0.').transpose(0, 1)   # over time
        x = block(x, f'layers.{l}.1.layers.0.')                                   # over bands
    x = rms(x, W['final_norm.gamma'])
    outs = []
    for si in range(c['num_stems']):
        o = []
        for b in range(len(fpb)):
            q = f'mask_estimators.{si}.to_freqs.{b}.0.'; h = x[:, b]; k = 0
            while q + f'{2 * (k + 1)}.weight' in W: h = torch.tanh(lin(h, q + f'{2 * k}')); k += 1
            o.append(F.glu(lin(h, q + f'{2 * k}'), dim=-1))
        outs.append(torch.cat(o, -1))
    return torch.stack(outs)[None]


def half_weights(src, dst):
    """Big float initializers stored as fp16 with a Cast back to fp32: half the download, fp32 math on the CPU."""
    m = onnx.load(src); g = m.graph; casts = []
    for t in g.initializer:
        if t.data_type == TensorProto.FLOAT and np.prod(t.dims) >= 1024:
            a = numpy_helper.to_array(t).astype(np.float16); name = t.name
            t.CopyFrom(numpy_helper.from_array(a, name + '_h'))
            casts.append(helper.make_node('Cast', [name + '_h'], [name], to=TensorProto.FLOAT, name='cast_' + name))
    rest = list(g.node); del g.node[:]; g.node.extend(casts + rest)
    onnx.checker.check_model(m, full_check=False)
    onnx.save(m, dst)


def load_weights(f):
    if f.endswith('.safetensors'):
        from safetensors.torch import load_file
        return load_file(f)
    sd = torch.load(f, map_location='cpu', weights_only=True)   # tensors only: no code runs from the file
    if 'state_dict' in sd: sd = sd['state_dict']
    return {k[6:] if k.startswith('model.') else k: v for k, v in sd.items()}


def mega_part(W, T, arg):
    """mega-trunk / mega-head:<instrument> -> (model to export, its input, its input and output names, the uncut reference model or None)."""
    c = CFGS['mega']
    keep = None if arg == 'mega-trunk' else 'mask_estimators.%d.' % MEGA.index(arg.split(':', 1)[1])
    # the checkpoint holds half-precision weights: only the ones this part needs, as fp32 (all 53 estimators would be 2.6 GB)
    W = {k: v.float() for k, v in W.items() if not k.startswith('mask_estimators.') or (keep and k.startswith(keep))}
    if arg == 'mega-trunk':
        m = Rofo(T, W, c, stems=[], part='trunk').eval()
        return m, torch.randn(1, T, 4100) * 10, ('spec', 'feats'), None
    si = MEGA.index(arg.split(':', 1)[1])
    m = Rofo(T, W, c, stems=[si], part='head').eval()
    full = Rofo(T, W, c, stems=[si], part='all').eval()   # same weights, uncut: trunk then head must give exactly this
    return m, None, ('feats', 'masks'), full


if __name__ == '__main__':
    wf, T, out_npu, out_app = sys.argv[1], int(sys.argv[2]), sys.argv[3], sys.argv[4]
    arg = sys.argv[5] if len(sys.argv) > 5 else 'sw'
    import re
    if arg.endswith('_rs'): arg, ROT_SPLIT = arg[:-3], True
    _m = re.match(r'(.+)_c(\d+(?:\.\d+)?)$', arg)
    if _m: arg, TIME_SCALE = _m.group(1), float(_m.group(2))
    import gc
    W = load_weights(wf)
    names, full = ('spec', 'masks'), None
    if arg.startswith('mega-'):
        m, X, names, full = mega_part(W, T, arg)
        if X is None:   # a head: its input is the trunk's output for a random spectrogram, as on the phone
            X0 = torch.randn(1, T, 4100) * 10
            with torch.no_grad():
                X = full.trunk(X0)[None]; ref_full = full(X0).numpy()
            del full; gc.collect()
            with torch.no_grad(): e = m(X).numpy()
            e = np.sqrt(np.mean((e - ref_full) ** 2) / np.mean(ref_full ** 2)); print('trunk + head vs the uncut model: rel rms err %.2e' % e); assert e < 1e-5
    else:
        CFG = CFGS['melvoc'] if arg.startswith('melvoc-') else CFGS[arg]   # melvoc-<name>: another vocal model of Kim's design (Duality, fine-tunes)
        if CFG.get('conformer'): W = {k: v.float() if v.is_floating_point() else v for k, v in W.items()}   # its checkpoint may hold half-precision weights
        m = Rofo(T, W, CFG).eval()
        X = torch.randn(1, T, 4100) * 10
        if ROT_SPLIT:   # the rotary split against the default form, same weights
            ROT_SPLIT = False; m0 = Rofo(T, W, CFG).eval()
            with torch.no_grad(): r0 = m0(X).numpy()
            ROT_SPLIT = True
            with torch.no_grad(): r1 = m(X).numpy()
            e = np.sqrt(np.mean((r1 - r0) ** 2) / np.mean(r0 ** 2)); print('rotary split vs the default form: rel rms err %.2e' % e); assert e < 1e-5
            del m0, r0, r1; gc.collect()
        if CFG.get('conformer'):   # the rewrite against a plain transcription of the original BS Conformer
            with torch.no_grad(): r0, r1 = conf_ref(W, CFG, X).numpy(), m(X).numpy()
            e = np.sqrt(np.mean((r1 - r0) ** 2) / np.mean(r0 ** 2)); print('BS Conformer rewrite vs the original: rel rms err %.2e' % e); assert e < 1e-4
            del r0, r1
    del W; gc.collect()   # the checkpoint's own tensors: the model holds its reshaped copies (ViperX: 6.6 GB peak with both, the runner has 7)
    with torch.no_grad():
        torch.onnx.export(m, (X,), out_npu, input_names=[names[0]], output_names=[names[1]], opset_version=17, do_constant_folding=True, dynamo=False)
    # verify one thing at a time and free each before the next: a GitHub runner has 7 GB, and ViperX (dim 512) went past it
    import onnxruntime as ort
    with torch.no_grad(): ref = m(X).numpy()
    if m.S:   # the per-stem, split and padded estimators must give what the original batched ones give (a Mega trunk has none)
        m.ref = True
        with torch.no_grad(): ref0 = m(X).numpy()
        m.ref = False
        e0 = np.sqrt(np.mean((ref - ref0) ** 2) / np.mean(ref0 ** 2)); print('rel rms err vs the original estimators %.2e' % e0); assert e0 < 1e-5
    del m; gc.collect()
    half_weights(out_npu, out_app); gc.collect()
    so = ort.SessionOptions(); so.enable_cpu_mem_arena = False   # the arena keeps its peak until the session goes
    for f in (out_npu, out_app):
        sess = ort.InferenceSession(f, so, providers=['CPUExecutionProvider'])
        y = sess.run(None, {names[0]: X.numpy()})[0]; del sess; gc.collect()
        err = np.sqrt(np.mean((y - ref) ** 2) / np.mean(ref ** 2))
        print(f, 'rel rms err vs torch %.2e' % err); assert err < (1e-4 if f == out_npu else 5e-2), f
