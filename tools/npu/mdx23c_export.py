# Exports an MDX23C (TFC-TDF-Net v3) checkpoint for the app's MDX-Net path (StemNative.mdx).
#
# The app's MDX path does the STFT and iSTFT itself (hop 1024, Hann window, the first dimF bins, channels L re, L im, R re, R im),
# which is the same spectrogram MDX23C makes inside its network. So the graph here is spectrogram in, spectrogram out:
# spec [1, 4, dim_f, dim_t] -> the first target's spectrogram [1, 4, dim_f, dim_t] (for InstVoc HQ: Vocals). The app makes the
# Instrumental as the song minus that.
#
# The network is written out here from the TFC-TDF-Net v3 design (Kim, Jung et al., "Sound Demixing Challenge 2023 music demixing
# track technical report: TFC-TDF-UNet v3"), with the layer names of the published checkpoints, so they load as they are.
#
# DrumSep (aufr33 and jarredou, ep 141, 6 targets: kick, snare, toms, hh, ride, crash): n_fft 2048, hop 512, dim_f 1024, and every
# target comes out: spec [1, 4, 1024, dim_t] -> [1, 24, 1024, dim_t], target t in channels 4t .. 4t + 3 (StemNative.mdxStems).
#
# DrumSep 5 parts (jarredou, drumsep_5stems_mdx23c_jarredou: kick, snare, toms, hh, cymbals): its settings are read from the
# config it is published with (yaml:<path>), every target out, as drumsep6.
#
# python3 tools/npu/mdx23c_export.py MDX23C-8KFFT-InstVoc_HQ.ckpt out.onnx [dim_t] [instvoc|drumsep6|yaml:<config.yaml>]
import sys, numpy as np, torch, torch.nn as nn

CFGS = {
    # model_2_stem_full_band_8k.yaml (InstVoc HQ): n_fft 8192, hop 1024; the first target (Vocals) only
    'instvoc': dict(dim_f=4096, num_subbands=4, num_scales=5, scale=(2, 2), num_blocks_per_scale=2, num_channels=128, growth=128,
                    bottleneck_factor=4, num_targets=2, all_targets=False),
    # aufr33-jarredou_DrumSep_model_mdx23c_ep_141_sdr_10.8059.yaml: n_fft 2048, hop 512; all six targets
    'drumsep6': dict(dim_f=1024, num_subbands=4, num_scales=5, scale=(2, 2), num_blocks_per_scale=2, num_channels=128, growth=128,
                     bottleneck_factor=4, num_targets=6, all_targets=True),
}
CFG = CFGS['instvoc']


def cfg_from_yaml(path):
    """A published MSST config (audio + model + training sections) -> a CFGS entry with every target out. Only the design written
    out below is accepted (GELU, InstanceNorm); anything else stops the export rather than giving a wrong model."""
    import yaml
    y = yaml.safe_load(open(path)); a, m, t = y['audio'], y['model'], y['training']
    assert str(m.get('act', 'gelu')).lower() == 'gelu' and 'instance' in str(m.get('norm', 'InstanceNorm')).lower(), m
    c = dict(dim_f=a['dim_f'], num_subbands=m['num_subbands'], num_scales=m['num_scales'], scale=tuple(m['scale']),
             num_blocks_per_scale=m['num_blocks_per_scale'], num_channels=m['num_channels'], growth=m['growth'],
             bottleneck_factor=m['bottleneck_factor'], num_targets=len(t['instruments']), all_targets=True)
    print('config', path, '-> n_fft', a.get('n_fft'), 'hop', a.get('hop_length'), 'dim_t', a.get('dim_t'), 'instruments', t['instruments'], c)
    return c


def cfg(name): return cfg_from_yaml(name[5:]) if name.startswith('yaml:') else CFGS[name]


def norm(c): return nn.InstanceNorm2d(c, affine=True)


class Block(nn.Module):
    def __init__(self, in_c, c, f, bn):
        super().__init__()
        self.tfc1 = nn.Sequential(norm(in_c), nn.GELU(), nn.Conv2d(in_c, c, 3, 1, 1, bias=False))
        self.tdf = nn.Sequential(norm(c), nn.GELU(), nn.Linear(f, f // bn, bias=False), norm(c), nn.GELU(), nn.Linear(f // bn, f, bias=False))
        self.tfc2 = nn.Sequential(norm(c), nn.GELU(), nn.Conv2d(c, c, 3, 1, 1, bias=False))
        self.shortcut = nn.Conv2d(in_c, c, 1, 1, 0, bias=False)

    def forward(self, x):
        s = self.shortcut(x)
        x = self.tfc1(x)
        x = x + self.tdf(x)
        return self.tfc2(x) + s


class TFC_TDF(nn.Module):
    def __init__(self, in_c, c, l, f, bn):
        super().__init__()
        self.blocks = nn.ModuleList([Block(in_c if i == 0 else c, c, f, bn) for i in range(l)])

    def forward(self, x):
        for b in self.blocks: x = b(x)
        return x


class Scale(nn.Module):
    def __init__(self, in_c, out_c, scale, up):
        super().__init__()
        conv = nn.ConvTranspose2d if up else nn.Conv2d
        self.conv = nn.Sequential(norm(in_c), nn.GELU(), conv(in_c, out_c, scale, scale, bias=False))

    def forward(self, x): return self.conv(x)


class Net(nn.Module):
    def __init__(self, c_):
        super().__init__()
        k = self.k = c_['num_subbands']; self.nt = c_['num_targets']; self.all = c_.get('all_targets', False)
        dim_c = k * 2 * 2
        n, scale, l, c, g, bn = c_['num_scales'], c_['scale'], c_['num_blocks_per_scale'], c_['num_channels'], c_['growth'], c_['bottleneck_factor']
        f = c_['dim_f'] // k
        self.first_conv = nn.Conv2d(dim_c, c, 1, 1, 0, bias=False)
        self.encoder_blocks = nn.ModuleList()
        for _ in range(n):
            b = nn.Module(); b.tfc_tdf = TFC_TDF(c, c, l, f, bn); b.downscale = Scale(c, c + g, scale, False)
            f //= scale[1]; c += g; self.encoder_blocks.append(b)
        self.bottleneck_block = TFC_TDF(c, c, l, f, bn)
        self.decoder_blocks = nn.ModuleList()
        for _ in range(n):
            b = nn.Module(); b.upscale = Scale(c, c - g, scale, True)
            f *= scale[1]; c -= g; b.tfc_tdf = TFC_TDF(2 * c, c, l, f, bn); self.decoder_blocks.append(b)
        self.final_conv = nn.Sequential(nn.Conv2d(c + dim_c, c, 1, 1, 0, bias=False), nn.GELU(), nn.Conv2d(c, self.nt * dim_c, 1, 1, 0, bias=False))

    def forward(self, x):                      # x: [1, 4, F, T] (L re, L im, R re, R im)
        b, ch, F, T = x.shape; k = self.k
        x = x.reshape(b, ch * k, F // k, T)    # subbands as channels
        mix = x
        x = first = self.first_conv(x)
        x = x.transpose(-1, -2)                # [b, c, T, f]: the TDF layers mix frequencies
        skips = []
        for blk in self.encoder_blocks:
            x = blk.tfc_tdf(x); skips.append(x); x = blk.downscale(x)
        x = self.bottleneck_block(x)
        for blk in self.decoder_blocks:
            x = blk.upscale(x); x = torch.cat([x, skips.pop()], 1); x = blk.tfc_tdf(x)
        x = x.transpose(-1, -2) * first
        x = self.final_conv(torch.cat([mix, x], 1))   # [b, nt * ch * k, F/k, T]
        if self.all: return x.reshape(b, self.nt * ch, F, T)   # every target, each as [4, F, T]
        x = x[:, :ch * k]                             # first target only
        return x.reshape(b, ch, F, T)


def load(f):
    sd = torch.load(f, map_location='cpu', weights_only=True)   # tensors only: no code runs from the file
    if 'state_dict' in sd: sd = sd['state_dict']
    return {kk[6:] if kk.startswith('model.') else kk: v for kk, v in sd.items()}


def half_weights(src, dst):
    """Weights stored as float16, cast back to float32 when the model loads: half the download, same speed."""
    import onnx
    from onnx import helper, numpy_helper, TensorProto
    m = onnx.load(src); g = m.graph; new_init, nodes = [], []
    for t in g.initializer:
        a = numpy_helper.to_array(t)
        if a.dtype == np.float32 and a.size >= 1024:
            new_init.append(numpy_helper.from_array(a.astype(np.float16), t.name + '_f16'))
            nodes.append(helper.make_node('Cast', [t.name + '_f16'], [t.name], to=TensorProto.FLOAT))
        else: new_init.append(t)
    del g.initializer[:]; g.initializer.extend(new_init)
    old = list(g.node); del g.node[:]; g.node.extend(nodes + old)
    onnx.save(m, dst)


if __name__ == '__main__':
    wf, out = sys.argv[1], sys.argv[2]; T = int(sys.argv[3]) if len(sys.argv) > 3 else 256
    CFG = cfg(sys.argv[4] if len(sys.argv) > 4 else 'instvoc')
    m = Net(CFG).eval(); m.load_state_dict(load(wf), strict=True)
    X = torch.randn(1, 4, CFG['dim_f'], T)
    full = out + '.full.onnx'
    with torch.no_grad():
        torch.onnx.export(m, (X,), full, input_names=['input'], output_names=['output'], opset_version=17, do_constant_folding=True, dynamo=False)
        ref = m(X).numpy()
    half_weights(full, out)
    import onnxruntime as ort, os
    for f in (full, out):
        y = ort.InferenceSession(f, providers=['CPUExecutionProvider']).run(None, {'input': X.numpy()})[0]
        err = np.sqrt(np.mean((y - ref) ** 2) / np.mean(ref ** 2))
        print(f, 'rel rms err vs torch %.2e' % err); assert err < (1e-4 if f == full else 5e-2), f
    if not os.environ.get('KEEP_FULL'): os.remove(full)   # build.sh keeps the full-precision graph for the NPU build
