# Exports BandIt v2 (Watcharasupat, Wu and Orife, Netflix; "Remastering Divide and Remaster", 2024) for the app: the multilingual
# cinematic separator, which splits a film or video's sound into speech (dialogue), music and effects. Code Apache-2.0
# (github.com/kwatcharasupat/bandit-v2), weights CC BY-SA 4.0 (zenodo.org/records/12701995, checkpoint-multi.ckpt).
# The model (bandit-mus64): 48 kHz, mono, STFT n 2048 hop 512 (Hann, centered, reflect, "window" normalized), 64 overlapping
# musical bands -> 128 features each -> 8 pairs of bidirectional GRUs (256) across time then across bands -> per stem and band an
# MLP (128 -> 512 tanh -> GLU) giving a complex mask, weighted per bin and overlap-added.
# Written here as one graph with the app's RoFormer input and output (StemNative.rofo runs the STFT, masks and iSTFT in Java, at
# 48 kHz: the app resamples the song to 48 kHz and the stems back):
#   In:  X [1, T, 4100] spectrogram, last axis ((freq * 2 + stereo) * 2 + re/im), unnormalized   Out: [1, 3, T, 4100] complex masks
#   (speech, music, sfx), same layout. Left and right go through the mono model as a batch of two, as the authors' inference does.
# The GRUs stay ONNX GRU ops (the CPU runs them well); there is no NPU version: an NPU graph would have to unroll thousands of steps.
# Checked against the authors' own model code (bandit-v2 repo, its pieces loaded from the same weights).
# Usage: bandit_export.py <checkpoint-multi.ckpt> <T> <out app.onnx (fp16 weights, fp32 maths)> [<bandit-v2 repo dir> for the check]
import sys, math, os, types, pickle, torch, torch.nn as nn, numpy as np, onnx
from onnx import helper, numpy_helper, TensorProto

STEMS = ['speech', 'music', 'sfx']
NB, EMB, MLP, NF = 64, 128, 512, 1025


def musical_bands(fs=48000, nfft=2048, n_bands=64):
    """bandit-v2's MusicalBandsplitSpecification (musical_filterbank, scale 'constant'): band (start, end) bins and per-bin weights."""
    hz_to_midi = lambda f: 12 * (np.log2(np.asanyarray(f)) - np.log2(440.0)) + 69   # librosa's, written out (no librosa needed)
    midi_to_hz = lambda n: 440.0 * (2.0 ** ((np.asanyarray(n) - 69.0) / 12.0))
    n_freqs = nfft // 2 + 1
    f_min, f_max = fs / nfft, fs / 2
    nfft2 = 2 * (n_freqs - 1)
    df = fs / nfft2
    f_max = f_max or fs / 2
    f_min = f_min or fs / nfft2
    n_octaves = np.log2(f_max / f_min)
    n_octaves_per_band = n_octaves / n_bands
    bandwidth_mult = np.power(2.0, n_octaves_per_band)
    low_midi = max(0, hz_to_midi(f_min))
    high_midi = hz_to_midi(f_max)
    midi_points = np.linspace(low_midi, high_midi, n_bands)
    hz_pts = midi_to_hz(midi_points)
    low_pts = hz_pts / bandwidth_mult
    high_pts = hz_pts * bandwidth_mult
    low_bins = np.floor(low_pts / df).astype(int)
    high_bins = np.ceil(high_pts / df).astype(int)
    fb = np.zeros((n_bands, n_freqs))
    for i in range(n_bands):
        fb[i, low_bins[i]:high_bins[i] + 1] = 1.0
    fb[0, :low_bins[0]] = 1.0
    fb[-1, high_bins[-1] + 1:] = 1.0
    fb = torch.as_tensor(fb)
    specs, weights = [], []
    wsum = fb.sum(0)
    for i in range(n_bands):
        nz = torch.nonzero(fb[i]).flatten()
        s, e = int(nz[0]), int(nz[-1]) + 1
        specs.append((s, e)); weights.append(fb[i, s:e] / wsum[s:e])
    return specs, weights


class _Dummy:
    def __init__(self, *a, **k): pass
    def __setstate__(self, s): pass
    def __call__(self, *a, **k): return self


class _Unpickler(pickle.Unpickler):
    """Opens the Lightning checkpoint without running anything from it: torch's own tensor rebuilders and plain containers are allowed,
    every other class in the file (its hyper-parameters, optimizer, callbacks) becomes an empty stand-in."""
    OK = {('collections', 'OrderedDict'), ('torch._utils', '_rebuild_tensor_v2'), ('torch._utils', '_rebuild_parameter'),
          ('torch', 'FloatStorage'), ('torch', 'HalfStorage'), ('torch', 'BFloat16Storage'), ('torch', 'LongStorage'),
          ('torch', 'IntStorage'), ('torch', 'BoolStorage'), ('torch', 'DoubleStorage'), ('torch', 'float32'), ('torch', 'float16'),
          ('torch', 'bfloat16'), ('torch', 'float64'), ('torch', 'int64'), ('torch', 'Size'), ('torch.storage', 'UntypedStorage'),
          ('torch._tensor', '_rebuild_from_type_v2'), ('torch', 'Tensor'), ('builtins', 'set'), ('builtins', 'slice')}
    def find_class(self, mod, name):
        if (mod, name) in self.OK: return super().find_class(mod, name)
        return _Dummy


def load_weights(f):
    try:
        sd = torch.load(f, map_location='cpu', weights_only=True)
    except Exception:
        pm = types.SimpleNamespace(Unpickler=_Unpickler, load=pickle.load, __name__='pickle')
        sd = torch.load(f, map_location='cpu', weights_only=False, pickle_module=pm)
    if 'state_dict' in sd: sd = sd['state_dict']
    W = {k[6:] if k.startswith('model.') else k: v for k, v in sd.items() if isinstance(v, torch.Tensor)}
    return {k: v.float() if v.is_floating_point() else v for k, v in W.items()}


class Bandit(nn.Module):
    def __init__(self, W, T):
        super().__init__()
        self.T = T
        self.specs, fw = musical_bands()
        for s in STEMS:   # the checkpoint's own per-bin weights, where it keeps them, must be the ones worked out here
            for i in range(NB):
                k = f'mask_estim.{s}.freq_weights/{i}'
                if k in W: assert torch.allclose(W[k].double(), fw[i].double(), atol=1e-6), k
        self.bw = [e - s for s, e in self.specs]
        P = lambda t: nn.Parameter(t.float().contiguous(), requires_grad=False)
        self.ln_g, self.ln_b, self.fc_w, self.fc_b = nn.ParameterList(), nn.ParameterList(), nn.ParameterList(), nn.ParameterList()
        for i in range(NB):
            q = f'band_split.norm_fc_modules.{i}.combined.'
            self.ln_g.append(P(W[q + '0.weight'])); self.ln_b.append(P(W[q + '0.bias']))
            self.fc_w.append(P(W[q + '1.weight'].t())); self.fc_b.append(P(W[q + '1.bias']))
        # 16 residual GRUs, alternately across time and across bands (seqband.0, 2, 4, ...; the odd entries are transposes)
        self.rn_g, self.rn_b, self.rnn, self.rfc_w, self.rfc_b = nn.ParameterList(), nn.ParameterList(), nn.ModuleList(), nn.ParameterList(), nn.ParameterList()
        for j in range(16):
            q = f'tf_model.seqband.{2 * j}.'
            self.rn_g.append(P(W[q + 'norm.weight'])); self.rn_b.append(P(W[q + 'norm.bias']))
            g = nn.GRU(EMB, 256, num_layers=1, batch_first=True, bidirectional=True)
            g.load_state_dict({k: W[q + 'rnn.' + k] for k in g.state_dict()})
            for p in g.parameters(): p.requires_grad_(False)
            self.rnn.append(g)
            self.rfc_w.append(P(W[q + 'fc.weight'].t())); self.rfc_b.append(P(W[q + 'fc.bias']))
        # mask estimators: the LayerNorm gains and the first linear of the 3 stems as one batched matmul per band:
        # W1 [64, 128, 3 * 512]; the output linear per band [3, 512, 4 * bw] with the per-bin weights folded into the GLU's value half
        w1, b1, self.w2, self.b2 = [], [], nn.ParameterList(), nn.ParameterList()
        for i in range(NB):
            ws, bs, w2s, b2s = [], [], [], []
            for s in STEMS:
                q = f'mask_estim.{s}.norm_mlp.{i}.'
                g, be = W[q + 'norm.weight'], W[q + 'norm.bias']
                A, a = W[q + 'hidden.0.weight'].t(), W[q + 'hidden.0.bias']           # [128, 512]
                ws.append(g[:, None] * A); bs.append(be @ A + a)
                B, b = W[q + 'output.0.weight'].t().clone(), W[q + 'output.0.bias'].clone()   # [512, 4 bw]: value half then gate half
                f = fw[i].float().repeat_interleave(2)                                    # per (bin, re/im) of the value half
                B[:, :2 * self.bw[i]] *= f; b[:2 * self.bw[i]] *= f
                w2s.append(B); b2s.append(b)
            w1.append(torch.cat(ws, 1)); b1.append(torch.cat(bs, 0))
            self.w2.append(P(torch.stack(w2s))); self.b2.append(P(torch.stack(b2s))[:, None, :])
        self.w1 = P(torch.stack(w1)); self.b1 = P(torch.stack(b1)[:, None, :])
        # overlap-add: the bands' bins side by side (2142 of them) and a zero; out bin f = sum over k of col idx[k, f]
        pos = [[] for _ in range(NF)]; c = 0
        for (s, e) in self.specs:
            for f in range(s, e): pos[f].append(c); c += 1
        self.ncol = c; K = max(len(p) for p in pos)
        self.idx = torch.tensor([[p[k] if k < len(p) else c for p in pos] for k in range(K)], dtype=torch.long)

    peak = None   # a dict: the largest |value| per kind of tensor is kept there (NPU form only)

    def trk(self, k, t):
        if self.peak is not None: self.peak[k] = max(self.peak.get(k, 0.0), float(t.abs().max()))
        return t

    steps = False   # True: the GRUs step by step in torch (gru_steps); the ONNX file gets them from gru_unroll.py
    npu = False   # True: the Snapdragon NPU's form (gru_steps, safe_ln, no tensor above rank 4); same maths

    def ln(self, x, g, b):
        if not self.npu: return nn.functional.layer_norm(x, (x.shape[-1],), g, b, 1e-5)
        # the NPU works in 16-bit floats (max 65504): a raw spectrogram or the residual stream squared overflows them, so each row
        # is divided by its largest value first (a LayerNorm gives the same for any scale, up to its eps)
        # (written out so that eps scales with it: (sqrt(eps) / m)^2, which may underflow to 0 but never overflows)
        m = x.abs().amax(-1, keepdim=True).clamp_min(1e-4)
        y = x / m
        self.trk('norm input', x)
        d = y - y.mean(-1, keepdim=True)
        e = (math.sqrt(1e-5) / m) ** 2
        y = d * torch.rsqrt((d * d).mean(-1, keepdim=True) + e)
        if g is not None: y = y * g + b
        return y

    def gru_steps(self, j, y):
        """nn.GRU (bidirectional, batch first) written out step by step, both directions in one batched MatMul per step, as the
        NPU has no GRU op. y [B, S, 128] -> [B, S, 512] (forward then backward, as nn.GRU)."""
        g, H = self.rnn[j], 256
        B, S, _ = y.shape
        Wi = torch.cat([g.weight_ih_l0, g.weight_ih_l0_reverse], 0).t()          # [128, 2 * 768]
        bi = torch.cat([g.bias_ih_l0, g.bias_ih_l0_reverse], 0)
        bh = [g.bias_hh_l0, g.bias_hh_l0_reverse]
        bi = bi + torch.cat([torch.cat([b[:2 * H], torch.zeros(H, dtype=y.dtype)]) for b in bh])  # the r and z parts of the hidden bias join the input's
        R = torch.stack([g.weight_hh_l0.t(), g.weight_hh_l0_reverse.t()])[None]   # [1, 2, 256, 768]
        bn = torch.stack([bh[0][2 * H:], bh[1][2 * H:]])[None, :, None, :]       # [1, 2, 1, 256]
        xp = self.trk('gru input part', y @ Wi + bi).reshape(B, S, 2, 3 * H)                                # all steps' input parts at once
        rev = torch.arange(S - 1, -1, -1)
        xs = torch.stack([xp[:, :, 0], xp[:, rev, 1]], 0).permute(2, 0, 1, 3)     # [S, 2, B, 768]: step t, backward at S - 1 - t
        xrz, xn = xs[..., :2 * H].split(1, 0), xs[..., 2 * H:].split(1, 0)        # S pieces each [1, 2, B, .]
        h = torch.zeros(1, 2, B, H, dtype=y.dtype); outs = []
        for t in range(S):
            hr = self.trk('gru state part', h @ R)
            rz = torch.sigmoid(xrz[t] + hr[..., :2 * H])
            n = torch.tanh(xn[t] + rz[..., :H] * (hr[..., 2 * H:] + bn))
            h = n + rz[..., H:] * (h - n)
            outs.append(h)
        o = torch.cat(outs, 0)                                                    # [S, 2, B, H]
        return torch.cat([o[:, 0], o[rev, 1]], -1).transpose(0, 1)                # [B, S, 512]

    def forward(self, X):
        T = self.T
        x = X.reshape(T, NF, 2, 2).permute(2, 0, 1, 3) * (1.0 / math.sqrt(768.0))   # [ch, T, f, re/im], torchaudio's "window" norm
        z = []
        for i, (s, e) in enumerate(self.specs):
            xb = self.ln(x[:, :, s:e, :].reshape(2, T, 2 * (e - s)), self.ln_g[i], self.ln_b[i])
            z.append(xb @ self.fc_w[i] + self.fc_b[i])
        z = torch.stack(z, 1)                                                     # [ch, band, T, emb]
        for j in range(16):
            B0, U, A_, E = z.shape
            y = self.ln(z, self.rn_g[j], self.rn_b[j]).reshape(B0 * U, A_, E)
            y = (self.gru_steps(j, y) if self.steps else self.rnn[j](y)[0]).reshape(B0, U, A_, 512)
            z = self.trk('residual', y @ self.rfc_w[j] + self.rfc_b[j] + z).transpose(1, 2)
        n = self.ln(z, None, None)                                                # [ch, band, T, emb]
        h = torch.tanh(self.trk('mask hidden', n @ self.w1[None] + self.b1[None]))                        # [ch, band, T, 3 * 512]
        outs = []
        for i in range(NB):
            hb = h[:, i].reshape(2 * T, 3, MLP).transpose(0, 1)                   # [3, ch * T, 512]
            o = self.trk('mask out', hb @ self.w2[i] + self.b2[i])                # [3, ch * T, 4 bw]
            k = 2 * self.bw[i]
            outs.append((o[..., :k] * torch.sigmoid(o[..., k:])).reshape(6, T, self.bw[i], 2))
        m = torch.cat(outs + [torch.zeros(6, T, 1, 2, dtype=h.dtype)], 2)                        # [stem * ch, T, cols + 1, re/im]
        y = m[:, :, self.idx[0]]
        for k in range(1, self.idx.shape[0]): y = y + m[:, :, self.idx[k]]      # [stem * ch, T, f, re/im]
        return y.reshape(3, 2, T * NF, 2).permute(0, 2, 1, 3).reshape(1, 3, T, NF * 4)


def reference(repo, W, check=True):
    """The authors' model pieces (band split, GRU stack, overlapping mask estimators) with the same weights."""
    sys.path.insert(0, repo)
    for n in ('torchaudio', 'torchaudio.functional', 'torchaudio.transforms'): sys.modules.setdefault(n, types.ModuleType(n))
    sys.modules['torchaudio'].functional = sys.modules['torchaudio.functional']
    from src.models.bandit.utils import MusicalBandsplitSpecification
    from src.models.bandit.bandsplit import BandSplitModule
    from src.models.bandit.tfmodel import SeqBandModellingModule
    from src.models.bandit.maskestim import OverlappingMaskEstimationModule
    class Ref(nn.Module):
        def __init__(self):
            super().__init__()
            sp = MusicalBandsplitSpecification(nfft=2048, fs=48000, n_bands=64); bs = sp.get_band_specs()
            self.band_split = BandSplitModule(in_channels=1, band_specs=bs, emb_dim=128)
            self.tf_model = SeqBandModellingModule(n_modules=8, emb_dim=128, rnn_dim=256, bidirectional=True, rnn_type='GRU')
            self.mask_estim = nn.ModuleDict({s: OverlappingMaskEstimationModule(in_channels=1, band_specs=bs, freq_weights=sp.get_freq_weights(),
                n_freq=1025, emb_dim=128, mlp_dim=512, use_freq_weights=True) for s in STEMS})
        def forward(self, x):                                                     # x complex [ch, 1, f, T] -> [3, ch, 1, f, T]
            q = self.tf_model(self.band_split(x))
            return torch.stack([self.mask_estim[s](q) for s in STEMS])
    r = Ref().eval()
    sd = r.state_dict()
    miss = [k for k in sd if k not in W and 'freq_weights' not in k]
    assert not (check and miss), miss[:5]
    r.load_state_dict({k: W.get(k, sd[k]).to(sd[k].dtype) for k in sd})
    return r


def ref_masks(r, X, T):
    """Ref on the same input: unnormalized app spectrogram [1, T, 4100] -> masks in the app's layout [1, 3, T, 4100]."""
    x = X.reshape(T, NF, 2, 2).permute(2, 0, 1, 3) / math.sqrt(768.0)
    xc = torch.view_as_complex(x.contiguous()).permute(0, 2, 1)[:, None]        # [ch, 1, f, T]
    with torch.no_grad(): m = r(xc)                                               # [3, ch, 1, f, T]
    m = torch.view_as_real(m[:, :, 0])                                            # [3, ch, f, T, 2]
    return m.permute(0, 3, 2, 1, 4).reshape(1, 3, T, NF * 4)


def half_weights(src, dst):
    """Big float initializers stored as fp16 with a Cast back to fp32: half the download, fp32 maths on the CPU.
    The exporter writes each GRU's zero starting state as a constant as big as its batch (3 MB per band GRU at 751 frames): those
    inputs are dropped, zero being the GRU op's own default."""
    m = onnx.load(src); g = m.graph; casts = []
    prod = {o: n for n in g.node for o in n.output}
    def is_zero(name):
        n = prod.get(name)
        if n is None: return False
        if n.op_type == 'Constant': return n.attribute[0].name == 'value' and not numpy_helper.to_array(n.attribute[0].t).any()
        return n.op_type == 'Expand' and is_zero(n.input[0])
    for n in g.node:
        if n.op_type == 'GRU' and len(n.input) > 5 and n.input[5] and is_zero(n.input[5]): n.input[5] = ''
    while True:   # drop what nothing reads any more
        used = {i for n in g.node for i in n.input} | {o.name for o in g.output}
        keep = [n for n in g.node if any(o in used for o in n.output)]
        if len(keep) == len(g.node): break
        del g.node[:]; g.node.extend(keep)
    for t in g.initializer:
        if t.data_type == TensorProto.FLOAT and np.prod(t.dims) >= 1024:
            a = numpy_helper.to_array(t).astype(np.float16); name = t.name
            t.CopyFrom(numpy_helper.from_array(a, name + '_h'))
            casts.append(helper.make_node('Cast', [name + '_h'], [name], to=TensorProto.FLOAT, name='cast_' + name))
    rest = list(g.node); del g.node[:]; g.node.extend(casts + rest)
    onnx.checker.check_model(m, full_check=False)
    onnx.save(m, dst)


def rel(a, b): return float(np.sqrt(np.mean((a - b) ** 2) / np.mean(b ** 2)))


def audio_check(app_file, T, r=None):
    """A test mix of librosa's example clips (speech: libri1; music: nutcracker; effects: robin and humpback), mono, 48 kHz: the app
    file through the app's STFT (n 2048, hop 512, Hann, reflect) in 8 s pieces, SDR of each stem against its clip; with r, the
    authors' model on the same pieces, stem by stem. Also the same mix left at 44.1 kHz and fed as if it were 48 kHz, which is what
    the app would do without resampling."""
    import librosa, onnxruntime as ort
    def clip(name, sr, n): y, _ = librosa.load(librosa.ex(name), sr=sr, mono=True, duration=n / sr + 1); return np.resize(y, n)
    sess = ort.InferenceSession(app_file, providers=['CPUExecutionProvider'])
    for sr in (48000, 44100):
        L = (T - 1) * 512; N = 3 * L
        src = [clip('libri1', sr, N), clip('nutcracker', sr, N), 0.5 * clip('robin', sr, N) + 0.5 * clip('humpback', sr, N)]
        src = [s / np.abs(s).max() * 0.3 for s in src]
        mix = sum(src)
        win = torch.hann_window(2048)
        outs = [np.zeros(N) for _ in range(3)]; refs = [np.zeros(N) for _ in range(3)]
        for k in range(3):
            seg = torch.tensor(mix[k * L:(k + 1) * L], dtype=torch.float32)
            Z = torch.stft(seg, 2048, 512, window=win, center=True, pad_mode='reflect', return_complex=True)   # [1025, T]
            Zs = torch.stack([Z, Z])                                                          # left = right
            X = torch.view_as_real(Zs).permute(2, 1, 0, 3).reshape(1, T, 4100)
            M = sess.run(None, {'spec': X.numpy()})[0].reshape(3, T, 1025, 2, 2)[:, :, :, 0]   # left channel
            Mc = torch.view_as_complex(torch.tensor(M).contiguous()).permute(0, 2, 1)        # [3, 1025, T]
            if r is not None: Mr = torch.view_as_complex(ref_masks(r, X, T).reshape(3, T, 1025, 2, 2)[:, :, :, 0].contiguous()).permute(0, 2, 1)
            for i in range(3):
                outs[i][k * L:(k + 1) * L] = torch.istft(Z * Mc[i], 2048, 512, window=win, center=True, length=L).numpy()
                if r is not None: refs[i][k * L:(k + 1) * L] = torch.istft(Z * Mr[i], 2048, 512, window=win, center=True, length=L).numpy()
        sdr = [10 * np.log10(np.sum(src[i] ** 2) / np.sum((src[i] - outs[i]) ** 2)) for i in range(3)]
        # where each stem's sound went: the share of output i that is source j (least-squares fit of the output on the three clips)
        A = np.stack(src, 1); share = []
        for i in range(3):
            c = np.linalg.lstsq(A, outs[i], rcond=None)[0]; share.append([float(np.sum((c[j] * src[j]) ** 2) / np.sum(outs[i] ** 2)) for j in range(3)])
        print('%d Hz: share of each output (speech, music, effects) from the speech, music and effects clips: %s' % (sr, [[round(v, 2) for v in r] for r in share]))
        line = '%d Hz mix: SDR speech %.1f dB, music %.1f dB, effects %.1f dB' % (sr, *sdr)
        if r is not None: line += '; app file vs the authors\' model: ' + ', '.join('%.1e' % rel(outs[i], refs[i]) for i in range(3))
        print(line)


if __name__ == '__main__':
    wf, T, out_app = sys.argv[1], int(sys.argv[2]), sys.argv[3]
    repo = sys.argv[4] if len(sys.argv) > 4 else None
    W = load_weights(wf) if wf != 'random' else None
    if W is None:   # a self-test with random weights in the original layout (no checkpoint needed)
        r = reference(repo, {}, False)
        with torch.no_grad():   # each parameter once (the state dict names some twice: NormMLP's combined.* are the same modules)
            for p in r.parameters(): p.add_(0.02 * torch.randn_like(p))
        W = dict(r.state_dict())
    m = Bandit(W, T).eval()
    torch.manual_seed(0)
    X = torch.randn(1, T, 4100) * 3
    with torch.no_grad(): y = m(X).numpy()
    if repo:
        r = reference(repo, W); e = rel(y, ref_masks(r, X, T).numpy()); del r
        print('rewrite vs the authors\' model: rel rms err %.2e' % e); assert e < 1e-4
    if os.environ.get('BANDIT_NPU'):   # the NPU form (build.sh bandit): step-by-step GRUs, safe norms; fp32, which the converter takes to 16 bits
        m.npu = m.steps = True
        with torch.no_grad(): y2 = m(X).numpy(); e = rel(y2, y)
        print('NPU form vs the GRU form: rel rms err %.2e' % e); assert e < 1e-4
        if os.environ.get('BANDIT_FP16'):   # the same in 16-bit floats, as the NPU computes (slow on older torch's CPU half maths)
            with torch.no_grad():
                import copy; y3 = copy.deepcopy(m).half()(X.half()).float().numpy()
            e = rel(y3, y); print('NPU form in 16-bit floats vs fp32: rel rms err %.2e' % e); assert np.isfinite(y3).all() and e < 5e-2
        # the largest value the NPU form makes (every matmul, sum and state, tracked in torch) on a loud spectrogram: it must stay
        # well inside 16-bit floats (65504)
        m.peak = {}
        with torch.no_grad(): m(X * 30)
        where, peak = max(m.peak.items(), key=lambda kv: kv[1]); m.peak = None
        print('largest value in the NPU form on a loud input: %.1f (%s)' % (peak, where)); assert peak < 20000
        # exported with the GRU ops (a small graph, quick to export), then written out step by step by gru_unroll.py
        m.steps = False
        tmp = out_app + '.gru.onnx'
        with torch.no_grad():
            torch.onnx.export(m, (X,), tmp, input_names=['spec'], output_names=['masks'], opset_version=17, do_constant_folding=True, dynamo=False)
        import subprocess
        subprocess.run([sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'gru_unroll.py'), tmp, out_app], check=True)
        os.remove(tmp)
        import onnxruntime as ort
        so = ort.SessionOptions(); so.enable_cpu_mem_arena = False
        sess = ort.InferenceSession(out_app, so, providers=['CPUExecutionProvider'])
        e = rel(sess.run(None, {'spec': X.numpy()})[0], y); del sess
        print(out_app, 'rel rms err vs torch %.2e' % e, os.path.getsize(out_app), 'bytes'); assert e < 1e-4
        sys.exit(0)
    tmp = out_app + '.fp32.onnx'
    with torch.no_grad():
        torch.onnx.export(m, (X,), tmp, input_names=['spec'], output_names=['masks'], opset_version=17, do_constant_folding=True, dynamo=False)
    half_weights(tmp, out_app)
    import onnxruntime as ort
    for f in (tmp, out_app):
        sess = ort.InferenceSession(f, providers=['CPUExecutionProvider'])
        e = rel(sess.run(None, {'spec': X.numpy()})[0], y); del sess
        print(f, 'rel rms err vs torch %.2e' % e); assert e < (1e-4 if f == tmp else 2e-2), f
    os.remove(tmp)
    print(out_app, os.path.getsize(out_app), 'bytes')
    if wf != 'random' and os.environ.get('BANDIT_AUDIO'):
        audio_check(out_app, T, reference(repo, W) if repo else None)
