# Chords: BTC (Bi-directional Transformer for Chord recognition, Park et al., ISMIR 2019; github.com/jayg996/BTC-ISMIR19, MIT),
# its large-vocabulary model (170 chords), as one ONNX file the app can run with no audio code of its own:
#   in:  audio [B, 220500]: 10 s of mono sound at 22050 Hz (the length BTC was trained on; a shorter last piece is padded with 0)
#   out: logits [B, 108, 170]: a score for each chord, 108 frames over the 10 s
# Inside: the constant-Q spectrum BTC was trained on (librosa.cqt, 144 bins from C1, 24 a octave, hop 2048, log(|C| + 1e-6)),
# done as one strided convolution per octave with librosa's own wavelets at the full rate (librosa's octave-by-octave
# resampling is an approximation of this; the chords agree on 99.3% of the frames of BTC's example song), then BTC's
# normalization and the transformer. The wavelets are stored in half precision (they are exact enough: see the check below).
# Usage: btc_export.py <BTC-ISMIR19 clone> <out.onnx> [test audio]
import sys, numpy as np, torch, torch.nn as nn, librosa, yaml
SR, HOP, NB, BPO, T, N = 22050, 2048, 144, 24, 108, 220500
src, out = sys.argv[1], sys.argv[2]
sys.path.insert(0, src)
from btc_model import BTC_model
from utils.hparams import HParams

cfg = HParams(**yaml.safe_load(open(src + '/run_config.yaml')))
cfg.model['num_chords'] = 170
ck = torch.load(src + '/test/btc_model_large_voca.pt', map_location='cpu', weights_only=False)
btc = BTC_model(config=cfg.model).eval(); btc.load_state_dict(ck['model'])
MEAN, STD = float(ck['mean']), float(ck['std'])

freqs = librosa.cqt_frequencies(NB, fmin=librosa.note_to_hz('C1'), bins_per_octave=BPO)
filt, lens = librosa.filters.wavelet(freqs=freqs, sr=SR, filter_scale=1, norm=1, window='hann', pad_fft=False)
filt = filt * np.sqrt(lens)[:, None]                 # librosa.cqt's scale: |C| = |<x, wavelet>| * sqrt(length)
W = filt.shape[1]; C0 = W // 2


class Chords(nn.Module):
    def __init__(self):
        super().__init__()
        self.btc = btc; self.oct = []
        for o in range(NB // BPO):
            k = filt[o * BPO:(o + 1) * BPO]
            L = min(W, int(np.ceil(lens[o * BPO])) + 2); L += 1 - L % 2   # odd, centered on the bank's center
            a = C0 - L // 2
            k = k[:, a:a + L]
            w = np.concatenate([k.real, -k.imag], 0)[:, None, :].astype(np.float16)   # x . conj(k): real and imaginary parts
            self.register_buffer('w%d' % o, torch.from_numpy(w))
            self.oct.append((a, L))
        pe = btc.self_attn_layers.timing_signal[:, :T, :].float()
        self.register_buffer('pe', pe)

    def cqt(self, x):
        xp = torch.nn.functional.pad(x[:, None, :], (C0, C0 + HOP))
        outs = []
        for o, (a, L) in enumerate(self.oct):
            w = getattr(self, 'w%d' % o).float()
            seg = xp[:, :, a:a + (T - 1) * HOP + L]
            y = torch.nn.functional.conv1d(seg, w, stride=HOP)     # [B, 48, T]
            re, im = y[:, :BPO], y[:, BPO:]
            outs.append(torch.sqrt(re * re + im * im))
        return torch.log(torch.cat(outs, 1) + 1e-6)                # [B, 144, T]

    def forward(self, x):
        f = (self.cqt(x).transpose(1, 2) - MEAN) / STD
        L = self.btc.self_attn_layers
        h = L.embedding_proj(f) + self.pe
        h, _ = L.self_attn_layers((h, []))
        h = L.layer_norm(h)
        return self.btc.output_layer.output_projection(h)


m = Chords().eval()
x = torch.zeros(1, N)
with torch.no_grad():
    torch.onnx.export(m, (x,), out, input_names=['audio'], output_names=['logits'], opset_version=17,
                      dynamic_axes={'audio': {0: 'b'}, 'logits': {0: 'b'}}, dynamo=False)
import onnx
from onnx import numpy_helper, helper, TensorProto
mo = onnx.load(out); g = mo.graph; casts = []
for init in list(g.initializer):                       # big weights stored in half precision, made float again as the file loads
    a = numpy_helper.to_array(init)
    if a.dtype != np.float32 or a.size < 4096: continue
    name = init.name; g.initializer.remove(init)
    g.initializer.append(numpy_helper.from_array(a.astype(np.float16), name + '_h'))
    casts.append(helper.make_node('Cast', [name + '_h'], [name], to=TensorProto.FLOAT))
for c in reversed(casts): g.node.insert(0, c)
onnx.checker.check_model(mo); onnx.save(mo, out)
print('wrote', out, 'nodes', len(g.node), 'half-precision weights', len(casts))

if len(sys.argv) > 3:                                   # the file against BTC as its own code runs it (librosa features)
    import onnxruntime as ort
    y, _ = librosa.load(sys.argv[3], sr=SR, mono=True)
    s = ort.InferenceSession(out, providers=['CPUExecutionProvider'])
    chunks = [np.pad(y[i:i + N], (0, max(0, N - len(y[i:i + N])))) for i in range(0, len(y), N)]
    po = np.concatenate([s.run(None, {'audio': c[None].astype(np.float32)})[0][0].argmax(-1) for c in chunks])
    ref = []
    with torch.no_grad():
        for i in range(0, len(y), N):
            c = y[i:i + N]
            F = np.log(np.abs(librosa.cqt(c, sr=SR, n_bins=NB, bins_per_octave=BPO, hop_length=HOP)) + 1e-6)
            F = (F.T - MEAN) / STD; n = F.shape[0]; F = np.pad(F, ((0, T - n), (0, 0)))
            hh, _ = btc.self_attn_layers(torch.tensor(F, dtype=torch.float32)[None])
            ref.append(btc.output_layer.output_projection(hh)[0, :n].argmax(-1).numpy())
    ref = np.concatenate(ref); n = min(len(ref), len(po))
    print('ONNX file vs BTC with librosa: same chord on %.2f%% of %d frames' % (100 * np.mean(ref[:n] == po[:n]), n))
