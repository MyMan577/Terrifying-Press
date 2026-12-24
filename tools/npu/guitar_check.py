# Compares guitar splitters on songs whose guitar is known. Real songs (the 7-second MUSDB18 previews, test set) with their own
# "other" stem left out, so the song holds no guitar of its own, plus a real guitar recording from GuitarSet (Xi et al. 2018,
# CC BY 4.0; 360 takes of acoustic guitar, each caught by a microphone and by a pickup) laid over it. Three kinds of guitar:
#   mic     the acoustic guitar through its microphone
#   pickup  the same take through the pickup (the sound of a clean electric guitar)
#   drive   the pickup driven into soft clipping and a speaker-like low pass (a rough overdriven electric guitar)
# The guitar is mono, panned somewhere between the middle and the side, 6 to 0 dB under the song. Every model runs the way the
# app runs a RoFormer (StemNative.rofo): STFT n 2048 at the model's hop, pieces of T frames every half piece, linear fades.
#   Guitar SDR:  the model's guitar against the true guitar.
#   Rest SDR:    the song minus that guitar against the song without it (what the app gives as No guitar / Instrumental).
# Usage: guitar_check.py <GuitarSet parquet files, comma-separated> <name>=<model.onnx>[+<head.onnx>][:<hop>[:<stem index>]] ...
#        (a model with +head is MVSep Mega in parts: the trunk, then that instrument's head)
#   env: N (songs, default 2), SKIP (songs to pass over first), SEED, OUT (json with every number), MSST (a clone of
#        Music-Source-Separation-Training) with REF_CKPT and REF_CFG: check the first model's file against the authors' own code
import os, sys, time, json, gc, io, numpy as np, onnxruntime as ort

N_FFT, SR = 2048, 44100
WIN = (0.5 - 0.5 * np.cos(2 * np.pi * np.arange(N_FFT) / N_FFT)).astype(np.float32)   # periodic Hann, as torch.hann_window


def stft(x, hop):
    xp = np.pad(x, ((0, 0), (N_FFT // 2, N_FFT // 2)), mode='reflect')
    nf = 1 + (xp.shape[1] - N_FFT) // hop
    idx = np.arange(N_FFT)[None, :] + hop * np.arange(nf)[:, None]
    return np.fft.rfft(xp[:, idx] * WIN, axis=-1).transpose(0, 2, 1)


def istft(X, length, hop):
    fr = np.fft.irfft(X.transpose(0, 2, 1), n=N_FFT, axis=-1) * WIN
    nf = fr.shape[1]; n = N_FFT + hop * (nf - 1)
    y = np.zeros((2, n), np.float64); wsq = np.zeros(n, np.float64)
    for i in range(nf):
        y[:, i * hop:i * hop + N_FFT] += fr[:, i]; wsq[i * hop:i * hop + N_FFT] += WIN ** 2
    y = y / np.maximum(wsq, 1e-8)
    return y[:, N_FFT // 2:N_FFT // 2 + length].astype(np.float32)


class Model:
    """One RoFormer file, or Mega's trunk followed by one head: spectrogram [1, T, 4100] in, masks [1, S, T, 4100] out."""
    def __init__(self, f, head=None):
        so = ort.SessionOptions(); so.enable_cpu_mem_arena = False
        self.s = ort.InferenceSession(f, so, providers=['CPUExecutionProvider'])
        self.h = ort.InferenceSession(head, so, providers=['CPUExecutionProvider']) if head else None
        self.T = self.s.get_inputs()[0].shape[1]

    def __call__(self, X):
        y = self.s.run(None, {self.s.get_inputs()[0].name: X})[0]
        return self.h.run(None, {self.h.get_inputs()[0].name: y})[0] if self.h else y


def masks(model, X):
    return model(X)


def separate(model, x, hop, stem):
    T = model.T
    L = (T - 1) * hop; step = L // 2; fade = L // 10
    n = x.shape[1]; pad = L
    xp = np.pad(x, ((0, 0), (pad, pad + L)), mode='reflect' if n > pad + L else 'constant')
    out = np.zeros_like(xp); wsum = np.zeros(xp.shape[1], np.float32)
    w = np.ones(L, np.float32); w[:fade] = np.linspace(0, 1, fade, dtype=np.float32); w[-fade:] = w[:fade][::-1]
    for s in range(0, xp.shape[1] - L + 1, step):
        if s + L <= pad - L // 4 or s >= pad + n + L // 4: continue
        X = stft(xp[:, s:s + L], hop); X[:, 0] = 0
        Xi = np.stack([X.real, X.imag], -1).transpose(2, 1, 0, 3).reshape(1, T, 4100).astype(np.float32)
        M = model(Xi)[0, stem].reshape(T, 1025, 2, 2)
        y = istft(X * (M[..., 0] + 1j * M[..., 1]).transpose(2, 1, 0), L, hop)
        out[:, s:s + L] += y * w; wsum[s:s + L] += w
    return (out / np.maximum(wsum, 1e-8))[:, pad:pad + n]


def sdr(ref, est):
    return 10 * np.log10((np.sum(ref ** 2) + 1e-9) / (np.sum((ref - est) ** 2) + 1e-9))


def guitars(parquet, want, rng):
    """want takes from GuitarSet: [(track id, mic [n], pickup [n])], 7 s each, from the loudest part of each take."""
    import pyarrow.parquet as pq, soundfile as sf
    import pyarrow as pa
    t = pa.concat_tables([pq.read_table(f, columns=['track_id', 'audio_mono_mic', 'audio_mono_pickup_mix']) for f in parquet.split(',')])
    rows = rng.permutation(t.num_rows)[:want]; out = []
    for r in rows:
        r = int(r); tid = t.column('track_id')[r].as_py()
        a = [sf.read(io.BytesIO(t.column(c)[r].as_py()['bytes']), dtype='float32', always_2d=True) for c in ('audio_mono_mic', 'audio_mono_pickup_mix')]
        assert all(s == SR for _, s in a), 'GuitarSet is 44.1 kHz'
        mic, pick = a[0][0].mean(1), a[1][0].mean(1); n = min(len(mic), len(pick))
        L = 7 * SR; e = np.convolve(mic[:n] ** 2, np.ones(SR), 'same')
        s0 = int(np.clip(np.argmax(e[L // 2:n - L // 2]) if n > L else 0, 0, max(0, n - L)))
        out.append((tid, mic[s0:s0 + L], pick[s0:s0 + L]))
    return out


def drive(x):
    """a rough overdriven electric guitar: gain into soft clipping, then a two-pole low pass near 4.5 kHz (a guitar speaker)"""
    from scipy.signal import butter, lfilter
    y = np.tanh(12 * x / (np.max(np.abs(x)) + 1e-9))
    b, a = butter(2, 4500 / (SR / 2)); y = lfilter(b, a, y)
    b, a = butter(1, 90 / (SR / 2), 'high'); return lfilter(b, a, y).astype(np.float32)


def ref_check(f, ckpt, cfgf, msst, hop):
    """the exported file against Music-Source-Separation-Training's own MelBandRoformer on one piece of noise-like music"""
    import torch, yaml
    sys.path.insert(0, msst)
    from models.bs_roformer.mel_band_roformer import MelBandRoformer
    cfg = yaml.load(open(cfgf), Loader=yaml.FullLoader)
    mc = dict(cfg['model'])
    import inspect
    ok = set(inspect.signature(MelBandRoformer.__init__).parameters)
    net = MelBandRoformer(**{k: v for k, v in mc.items() if k in ok}).eval()
    sd = torch.load(ckpt, map_location='cpu', weights_only=True); sd = sd.get('state_dict', sd)
    print('reference model: load', net.load_state_dict(sd, strict=False))
    m = Model(f); T = m.T; L = (T - 1) * hop
    rng = np.random.default_rng(1); x = (rng.standard_normal((2, L)) * 0.1).astype(np.float32)
    with torch.no_grad(): y_ref = net(torch.from_numpy(x)[None]).numpy()[0]
    y_ref = y_ref[0] if y_ref.ndim == 3 else y_ref
    X = stft(x, hop); X0 = X.copy(); X0[:, 0] = 0
    Xi = np.stack([X0.real, X0.imag], -1).transpose(2, 1, 0, 3).reshape(1, T, 4100).astype(np.float32)
    M = m(Xi)[0, 0].reshape(T, 1025, 2, 2)
    y = istft(X * (M[..., 0] + 1j * M[..., 1]).transpose(2, 1, 0), L, hop)
    sl = slice(N_FFT, L - N_FFT)   # the DC bin (zeroed here, as the app does) and the very ends aside
    e = np.sqrt(np.mean((y[:, sl] - y_ref[:, sl]) ** 2) / np.mean(y_ref[:, sl] ** 2))
    print('exported file vs the authors\' code: rel rms err %.3e' % e, flush=True)
    return float(e)


def main():
    import musdb
    pq_file = sys.argv[1]; models = []
    for a in sys.argv[2:]:
        k, spec = a.split('=', 1); p = spec.split(':')
        f, head = (p[0].split('+') + [None])[:2]
        models.append((k, f, head, int(p[1]) if len(p) > 1 else 441, int(p[2]) if len(p) > 2 else 0))
    rng = np.random.default_rng(int(os.environ.get('SEED', 24)))
    if os.environ.get('MSST'): ref_check(models[0][1], os.environ['REF_CKPT'], os.environ['REF_CFG'], os.environ['MSST'], models[0][3])
    db = musdb.DB(download=True, subsets='test')
    want, skip = int(os.environ.get('N', 2)), int(os.environ.get('SKIP', 0))
    gs = guitars(pq_file, 60, rng)   # the same takes in every job (same seed): job k uses takes from k on
    clips = []
    for i, tr in enumerate(db.tracks):
        if i < skip: continue
        if len(clips) >= 3 * want: break
        base = sum(tr.targets[s].audio.T.astype(np.float32) for s in ('vocals', 'drums', 'bass'))
        if np.sqrt(np.mean(base ** 2)) < 0.01: continue
        tid, mic, pick = gs[i % len(gs)]
        r2 = np.random.default_rng(1000 + i); th = r2.uniform(np.pi / 8, 3 * np.pi / 8); lvl = r2.uniform(-6, 0)
        n = min(base.shape[1], len(mic))
        for kind, g in (('mic', mic), ('pickup', pick), ('drive', drive(pick))):
            g = g[:n] * np.float32(10 ** (lvl / 20) * np.sqrt(np.mean(base ** 2)) / (np.sqrt(np.mean(g[:n] ** 2)) + 1e-9))
            gt = np.stack([g * np.cos(th), g * np.sin(th)]).astype(np.float32) * np.float32(np.sqrt(2))
            b = base[:, :n]; pk = np.max(np.abs(b + gt))
            sc = np.float32(min(1.0, 0.99 / pk))
            clips.append((f'{tr.name[:24]} / {kind}', kind, b * sc, gt * sc, tid))
    res = {c[0]: {} for c in clips}; secs = {}
    for k, f, head, hop, stem in models:
        m = Model(f, head); t0 = time.time()
        for name, kind, b, gt, tid in clips:
            est = separate(m, b + gt, hop, stem)
            res[name][k] = (sdr(gt, est), sdr(b, b + gt - est))
            print(f'{name:36s} {k:10s} guitar {res[name][k][0]:6.2f}  rest {res[name][k][1]:6.2f}', flush=True)
        secs[k] = time.time() - t0; del m; gc.collect()
    names = [m[0] for m in models]
    print(f'\n{len(clips)} clips, 7 s each, SDR in dB (higher is cleaner):')
    for kind in ('mic', 'pickup', 'drive', None):
        sel = [c[0] for c in clips if kind is None or c[1] == kind]
        print(f' {kind or "all"} ({len(sel)} clips):')
        for i, label in ((0, 'guitar'), (1, 'rest')):
            for k in names:
                v = np.array([res[s][k][i] for s in sel])
                wins = sum(1 for s in sel if res[s][k][i] == max(res[s][j][i] for j in names))
                print(f'   {label:6s} {k:12s} mean {v.mean():6.2f}  median {np.median(v):6.2f}  min {v.min():6.2f}  best on {wins}/{len(sel)}')
    for k in names: print(f' {k}: {secs[k]:.0f} s model time for {len(clips)} clips')
    if os.environ.get('OUT'):
        json.dump({s: {k: list(map(float, v)) for k, v in r.items()} for s, r in res.items()}, open(os.environ['OUT'], 'w'), indent=1)


if __name__ == '__main__':
    main()
