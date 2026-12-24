# Finds where an exported Mel-Band RoFormer (rofo_export.py's rewrite) and the authors' own MelBandRoformer
# (Music-Source-Separation-Training) part ways: the same spectrogram goes through both, stage by stage (band split, each layer,
# mask estimators, the averaged masks), and each stage's relative error is printed.
# Usage: mel_ref.py <ckpt> <config.yaml> <rofo_export config name> <msst clone> [T]
import sys, math, inspect, torch, numpy as np, yaml

ckpt, cfgf, name, msst = sys.argv[1:5]
T = int(sys.argv[5]) if len(sys.argv) > 5 else 64
sys.path.insert(0, msst); sys.path.insert(0, __file__.rsplit('/', 1)[0])
from models.bs_roformer.mel_band_roformer import MelBandRoformer
import rofo_export as R
from einops import rearrange, pack, unpack

cfg = yaml.load(open(cfgf), Loader=yaml.FullLoader)['model']
net = MelBandRoformer(**{k: v for k, v in cfg.items() if k in set(inspect.signature(MelBandRoformer.__init__).parameters)}).eval()
sd = torch.load(ckpt, map_location='cpu', weights_only=True); sd = sd.get('state_dict', sd)
print('load', net.load_state_dict(sd, strict=False))
W = {k: v.float() if v.is_floating_point() else v for k, v in R.load_weights(ckpt).items()}
m = R.Rofo(T, W, R.CFGS[name]).eval()
err = lambda a, b: float(torch.sqrt(torch.mean((a - b) ** 2) / torch.mean(b ** 2)))

torch.manual_seed(0)
X = torch.randn(1, T, 4100) * 3
with torch.no_grad():
    # authors' path on the same spectrogram
    xs = X.reshape(1, T, 2050, 2).permute(0, 2, 1, 3)                  # b (f s) t c
    x = xs[:, net.freq_indices]                                         # b idx t c
    x = rearrange(x, 'b f t c -> b t (f c)')
    a = net.band_split(x)                                               # b t bands d
    # export's path
    xx = X.reshape(T, 4100); feats = []
    for gi, (b0, n, din) in enumerate(m.G):
        xg = xx[:, m.gidx[gi]].permute(1, 0, 2)
        feats.append(R.safe_norm(xg, m.bs_g[gi]) @ m.bs_w[gi] + m.bs_b[gi])
    e = torch.cat(feats, 0)                                             # bands T d
    print('band split          rel err %.2e' % err(e.transpose(0, 1), a[0]))
    for l, blk in enumerate(net.layers):
        tt, ft = blk[-2], blk[-1]
        a = rearrange(a, 'b t f d -> b f t d'); a, ps = pack([a], '* t d'); a = tt(a); a, = unpack(a, ps, '* t d')
        a = rearrange(a, 'b f t d -> b t f d'); a, ps = pack([a], '* f d'); a = ft(a); a, = unpack(a, ps, '* f d')
        e = m.layer(m.blocks[2 * l], e); e = m.layer(m.blocks[2 * l + 1], e.transpose(0, 1)).transpose(0, 1)
        print('layer %d             rel err %.2e' % (l, err(e.transpose(0, 1), a[0])))
    me = net.mask_estimators[0](a)                                      # b t (inputs)
    mine = m.heads(e)                                                   # 1 1 T 4100 (averaged)
    m.ref = True
    # the export's estimator output before averaging, in band order
    outs = []
    for gi, (b0, n, din) in enumerate(m.G):
        gm = m.m_w[gi]; h = e[b0:b0 + n][None]
        for k in range(m.nlin):
            h = h @ gm.w0[k] + gm.b0[k]
            if k < m.nlin - 1: h = torch.tanh(h)
        outs.append((h[..., :din] * torch.sigmoid(h[..., din:])).transpose(1, 2).reshape(T, n * din))
    print('mask estimator      rel err %.2e' % err(torch.cat(outs, -1), me[0]))
    # authors' averaging, as in MelBandRoformer.forward
    masks = rearrange(me[:, None], 'b n t (f c) -> b n f t c', c=2)
    out = torch.zeros(1, 1, 2050, T, 2).scatter_add_(2, net.freq_indices[None, None, :, None, None].expand(1, 1, -1, T, 2), masks)
    denom = net.num_bands_per_freq.repeat_interleave(2) if net.num_bands_per_freq.numel() * 2 == 2050 else net.num_bands_per_freq
    out = out / denom.clamp(min=1e-8)[None, None, :, None, None]
    ref = out[0, 0].permute(1, 0, 2).reshape(T, 4100)
    print('averaged masks      rel err %.2e' % err(mine[0, 0], ref))
    print('freq_indices len', net.freq_indices.numel(), 'num_bands_per_freq len', net.num_bands_per_freq.numel(), 'export bands', sum(len(b) for b in m.bins), 'first/last band bins', m.bins[0][:4], m.bins[-1][-4:])
