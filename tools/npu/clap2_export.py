# LAION CLAP2-M (audio and text in one space, Apache-2.0) and its music emotion heads (40 emotions + arousal + valence, CC BY 4.0) as the
# two files Sound Search downloads (src/vocal-separator/21-sound-search.js). The weights are the authors' own, stored as fp16 (fp32 math).
#
#   clap2m_audio.onnx  waveform [1, 480960] mono 32 kHz (15.03 s)  -> [1, 682]: 640 sound numbers (unit length), then the 42 heads as
#                      music z-scores (0 = average for music, 1 = one standard deviation above), in the order of HEADS below
#   clap2m_text.onnx   token ids as float32 [1, 64] (the app's model bridge carries floats only) -> [1, 1280]: the 640 numbers of the
#                      text (unit length), then the average of BG, plain captions that say nothing special about a song
#
# The log-mel front end (open_clip's: centered reflect-padded Hann STFT 1024/320, 128 HTK mels 50..16000 Hz, dB) is inside the audio graph.
# The length is fixed so the last 16-frame patch is full: 480960 samples = 1504 frames = 94 patches in time, 8 in frequency.
#
# Usage: clap2_export.py <out dir> [gtzan genres folder for the search check]
import glob, json, math, os, sys, time
import numpy as np, torch, torch.nn as nn, torch.nn.functional as F
import onnxruntime as ort

if hasattr(F, 'rms_norm'):   # the exporter has no rule for the built-in one: the same math in plain operations
    def _rms(x, shape, weight=None, eps=None):
        eps = torch.finfo(x.dtype).eps if eps is None else eps
        x = x * torch.rsqrt(x.pow(2).mean(-1, keepdim=True) + eps)
        return x if weight is None else x * weight
    F.rms_norm = _rms
    torch.rms_norm = _rms
import open_clip
from open_clip.audio.dsp import mel_filterbank
from huggingface_hub import hf_hub_download
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from rofo_export import half_weights

HUB = 'hf-hub:laion/clap2-medium-audioxl-s1B'
N, SR, L = 480960, 32000, 64
BG = ['A song.', 'Music is playing.', 'A piece of recorded music.', 'A pop song with vocals.', 'An instrumental track.', 'A rock song with electric guitar and drums.',
      'An electronic track with synthesizers and a beat.', 'A slow and quiet song.', 'A fast and loud song.', 'A person sings over a band.', 'A hip hop beat with rapping.',
      'A piano plays a melody.', 'An acoustic guitar plays chords.', 'An orchestra plays.', 'A jazz band plays.', 'A happy, upbeat song.', 'A sad, slow ballad.',
      'A dark and tense piece of music.', 'A calm, relaxing piece of music.', 'A dance track with a steady kick drum.', 'A folk song with a gentle voice.',
      'A heavy metal song with distorted guitars.', 'A soul song with warm vocals.', 'A soundtrack from a film or a game.']


class Audio(nn.Module):
    def __init__(self, clap, ck):
        super().__init__()
        self.audio = clap.audio
        k = torch.arange(513)[:, None] * torch.arange(1024)[None] * (2 * math.pi / 1024)
        w = torch.hann_window(1024)
        self.register_buffer('basis', torch.cat([torch.cos(k) * w, -torch.sin(k) * w])[:, None].float())   # [1026, 1, 1024]
        self.register_buffer('fb', mel_filterbank(513, 50.0, 16000.0, 128, SR))
        f = torch.arange(8).repeat_interleave(94); t = torch.arange(94).repeat(8)
        self.register_buffer('coord', torch.stack([f, t], 1)[None].long())
        self.register_buffer('valid', torch.ones(1, 752, dtype=torch.bool))
        vit = clap.audio.encoder.vit   # the positions never change here: worked out once, outside the graph (the exporter cannot follow the copy)
        with torch.no_grad(): rope = vit._generate_rope_naflex(torch.zeros(1, 752 + vit.num_prefix_tokens, 640), self.coord)
        vit._generate_rope_naflex = lambda x, coord: rope
        for n in ('ln_weight', 'ln_bias', 'w1', 'b1', 'w2', 'b2', 'w3', 'b3', 'clip_min', 'clip_max', 'music_pred_mean'):
            self.register_buffer(n, ck[n].float().clone())
        self.register_buffer('sd', ck['music_pred_std'].float().clamp(min=1e-4))

    def patches(self, x):
        x = F.pad(x[:, None], (512, 512), mode='reflect')
        s = F.conv1d(x, self.basis, stride=320)
        p = s[:, :513] ** 2 + s[:, 513:] ** 2                       # [1, 513, 1504]
        mel = 10.0 * torch.log10(torch.clamp(p.transpose(1, 2) @ self.fb, min=1e-10))   # [1, 1504, 128]
        return mel.reshape(1, 94, 16, 8, 16).permute(0, 3, 1, 4, 2).reshape(1, 752, 256)

    def forward(self, x):
        e = self.audio({'patches': self.patches(x), 'patch_coord': self.coord, 'patch_valid': self.valid})
        mu = e.mean(-1, keepdim=True); var = ((e - mu) ** 2).mean(-1, keepdim=True)
        h = ((e - mu) * torch.rsqrt(var + 1e-5))[None] * self.ln_weight[:, None] + self.ln_bias[:, None]
        h = F.gelu(torch.matmul(h, self.w1) + self.b1)
        h = F.gelu(torch.matmul(h, self.w2) + self.b2)
        raw = (torch.matmul(h, self.w3) + self.b3).reshape(1, 42)
        raw = torch.minimum(torch.maximum(raw, self.clip_min[None]), self.clip_max[None])
        return torch.cat([e / e.norm(dim=-1, keepdim=True), (raw - self.music_pred_mean[None]) / self.sd[None]], -1)


class Text(nn.Module):
    def __init__(self, clap, bg):
        super().__init__()
        self.text = clap.text
        self.register_buffer('bg', bg)

    def forward(self, ids):
        e = self.text(ids.long())
        return torch.cat([e / e.norm(dim=-1, keepdim=True), self.bg[None]], -1)


def export(m, x, name, out, dst):
    tmp = dst + '.f32'
    with torch.no_grad():
        torch.onnx.export(m, (x,), tmp, input_names=[name], output_names=[out], opset_version=17, do_constant_folding=True, dynamo=False)
    half_weights(tmp, dst); os.remove(tmp)
    print(os.path.basename(dst), os.path.getsize(dst), 'bytes', flush=True)


def session(f, threads=4):
    o = ort.SessionOptions(); o.intra_op_num_threads = threads
    return ort.InferenceSession(f, o, providers=['CPUExecutionProvider'])


def cos(a, b): return float((a * b).sum() / np.linalg.norm(a) / np.linalg.norm(b))


if __name__ == '__main__':
    out = sys.argv[1]; os.makedirs(out, exist_ok=True)
    torch.manual_seed(0)
    clap, prep = open_clip.create_model_from_pretrained(HUB)
    clap = clap.float().eval(); tok = open_clip.get_tokenizer(HUB); prep = prep()
    ck = torch.load(hf_hub_download('laion/clap2m-music-emotion40-arousal-valence', 'clap2m_emotion42_stacked_bf16.pt'), map_location='cpu', weights_only=True)
    HEADS = list(ck['head_names']); print('HEADS', json.dumps(HEADS)); print({k: tuple(v.shape) for k, v in ck.items() if hasattr(v, 'shape')})
    ids = lambda t: tok([t] if isinstance(t, str) else t)
    cut = lambda i: (i[:, :L] if i.shape[1] >= L else F.pad(i, (0, L - i.shape[1]), value=50258)).float()
    print('tokenizer gives', tuple(ids('A song.').shape), ids('A song.')[0, :6].tolist())
    with torch.no_grad():
        bg = torch.cat([clap.encode_text(ids(t), normalize=True) for t in BG]).mean(0)
    A, T = Audio(clap, ck).eval(), Text(clap, bg).eval()
    fa, ft = os.path.join(out, 'clap2m_audio.onnx'), os.path.join(out, 'clap2m_text.onnx')
    t = torch.arange(N) / SR
    x = (0.3 * torch.sin(2 * math.pi * 220 * t) * (1 + torch.sin(2 * math.pi * 2 * t)) + 0.05 * torch.randn(N))[None]
    # 1) this rewrite against open_clip's own front end and tower
    with torch.no_grad():
        ref = clap.encode_audio({k: v[None] for k, v in prep((x, SR)).items()}, normalize=True)[0].numpy()
        mine = A(x)[0].numpy()
    print('audio rewrite vs open_clip: cosine %.6f' % cos(ref, mine[:640])); assert cos(ref, mine[:640]) > 0.9999
    export(A, x, 'waveform', 'out', fa); export(T, cut(ids('A calm piano melody.')), 'ids', 'out', ft)
    # 2) the app files against open_clip
    sa, st = session(fa), session(ft)
    o = sa.run(None, {'waveform': x.numpy()})[0][0]
    print('audio app file: cosine %.6f, heads max diff %.4f' % (cos(ref, o[:640]), np.abs(o[640:] - mine[640:]).max())); assert cos(ref, o[:640]) > 0.999
    for q in ['Dreamy synthesizers for a drive at night.', "It's a 90s hip-hop beat, slow & dusty.", 'Café jazz with brushed drums.']:
        with torch.no_grad(): r = clap.encode_text(ids(q), normalize=True)[0].numpy()
        g = st.run(None, {'ids': cut(ids(q)).numpy()})[0][0]
        c = cos(r, g[:640]); print('text app file: cosine %.6f' % c, q); assert c > 0.999
    t0 = time.time(); [sa.run(None, {'waveform': x.numpy()}) for _ in range(3)]; print('audio: %.2f s a window on this runner (4 threads)' % ((time.time() - t0) / 3))
    t0 = time.time(); [st.run(None, {'ids': cut(ids('A song.')).numpy()}) for _ in range(3)]; print('text: %.2f s' % ((time.time() - t0) / 3))
    # 3) token ids for the page's own tokenizer to match (tokens.json is read by the workflow's Node check)
    S = ['Dreamy synthesizers for a drive at night.', "It's a 90s hip-hop beat, slow & dusty.", 'Café jazz with brushed drums.', 'lo-fi   beats   to study', 'Музыка для сна', '日本のシティポップ', "Don't stop!!! 808s, 140 BPM", 'a\nb']
    json.dump([[s, [int(v) for v in ids(s)[0].tolist() if v != 50258]] for s in S], open('tokens.json', 'w'))
    # 4) does it find songs? 25 clips of each GTZAN genre, only for this check (nothing from it is kept)
    if len(sys.argv) > 2:
        import soundfile as sf
        from open_clip.audio.dsp import resample
        G = sorted(d for d in os.listdir(sys.argv[2]) if not d.startswith('.')); E, H, lab = [], [], []
        for gi, g in enumerate(G):
            for f in sorted(glob.glob(os.path.join(sys.argv[2], g, '*.wav')))[:25]:
                try: w, sr = sf.read(f, dtype='float32')
                except Exception as e: print('skip', f, e); continue
                w = resample(torch.from_numpy(w if w.ndim == 1 else w.mean(1))[None], sr, SR)[0]
                w = w[(len(w) - N) // 2:][:N] if len(w) > N else F.pad(w, (0, N - len(w)))
                r = sa.run(None, {'waveform': w[None].numpy()})[0][0]; E.append(r[:640]); H.append(r[640:]); lab.append(gi)
        E, H, lab = np.stack(E), np.stack(H), np.array(lab); np.savez('gtzan_emb.npz', E=E, H=H, lab=lab)
        emb = lambda q: st.run(None, {'ids': cut(ids(q)).numpy()})[0][0][:640]
        b = bg.numpy(); mean = E.mean(0)
        Q = {'blues': ['slow blues guitar', 'an old blues singer with a guitar'], 'classical': ['classical music', 'violins and an orchestra'], 'country': ['country song', 'a cowboy ballad with a twangy guitar'],
             'disco': ['70s disco', 'a disco party with strings and a funky bass'], 'hiphop': ['rap with heavy bass', 'hip hop beat'], 'jazz': ['smooth jazz saxophone', 'a jazz trio in a small club'],
             'metal': ['heavy metal', 'screaming and very distorted guitars'], 'pop': ['catchy pop song', 'a glossy pop hit with a female singer'], 'reggae': ['reggae', 'laid back offbeat guitar from Jamaica'], 'rock': ['classic rock', 'a rock band with a guitar solo']}
        cap = lambda q: q[0].upper() + q[1:] + '.'
        W = {'as typed': lambda q: emb(q), 'sentence': lambda q: emb(cap(q)), 'music that sounds like': lambda q: emb('Music that sounds like ' + q + '.'),
             'average of 3': lambda q: (emb(cap(q)) + emb('Music that sounds like ' + q + '.') + emb('A song with the feeling of ' + q + '.')) / 3}
        for wn, wf in W.items():
            V = [(g, wf(q)) for g, qs in Q.items() for q in qs]
            for sn, score in {'plain': lambda v: E @ v, 'minus bg*0.5': lambda v: E @ (v - .5 * b), 'minus bg': lambda v: E @ (v - b), 'songs centered': lambda v: (E - mean) @ v,
                              'centered, unit': lambda v: ((E - mean) / np.linalg.norm(E - mean, axis=1, keepdims=True)) @ v, 'centered unit, minus bg': lambda v: ((E - mean) / np.linalg.norm(E - mean, axis=1, keepdims=True)) @ (v - b)}.items():
                p = {}
                for g, v in V: top = np.argsort(-score(v))[:10]; p.setdefault(g, []).append((lab[top] == G.index(g)).mean())
                print('P@10 %-24s %-24s %.3f  ' % (wn, sn, np.mean([np.mean(a) for a in p.values()])), ' '.join('%s %.2f' % (g[:4], np.mean(a)) for g, a in p.items()))
        for q in ['dreamy synths for a night drive', 'something to fall asleep to', 'workout music', 'sad piano', 'angry', 'a summer party', 'sung in a church choir', 'polka accordion', 'bagpipes']:
            s = E @ (emb(cap(q)) - b); top = np.argsort(-s)[:8]
            print('"%s": best z %.2f, gap to median %.3f, plain best %.3f median %.3f:' % (q, (s.max() - s.mean()) / s.std(), s.max() - np.median(s), (E @ emb(cap(q))).max(), np.median(E @ emb(cap(q)))), ' '.join(G[lab[i]] for i in top))
        ai, vi = HEADS.index(next(h for h in HEADS if 'rousal' in h)), HEADS.index(next(h for h in HEADS if 'alence' in h))
        for gi, g in enumerate(G):
            m = H[lab == gi].mean(0); top = np.argsort(-m[:40])[:4]
            print('%-10s energy %+.2f  brightness %+.2f  ' % (g, m[ai], m[vi]), ', '.join('%s %+.1f' % (HEADS[i], m[i]) for i in top))
        print('z over all: sd per head', np.round(H.std(0), 2).tolist()); print('mean', np.round(H.mean(0), 2).tolist())
