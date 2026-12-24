# Compares vocal models on real songs: the 7-second MUSDB18 previews (test set) that have singing. Each model file is run the
# way the app runs a RoFormer (StemNative.rofo): STFT n 2048 at the model's hop, Hann, centered; [1, T, 4100] in (frame,
# freq * 2 stereo * 2 re/im), complex masks out; pieces of T frames every half piece, linear fades over a tenth; DC bin zeroed.
#   Vocals SDR:        the model's vocals against the song's own vocals.
#   Instrumental SDR:  the song minus those vocals against the song's accompaniment (what the app gives as Instrumental).
# Usage: vocal_check.py <name>=<model.onnx>[:<hop>[:<stem index>[:<pieces over each spot>[:<tta 0|1>]]]] ...   (hop 441 by default; stem index: which of the model's
#        masks is the vocals, 0 by default, 3 for BS-RoFormer SW)   env: N (songs, default 12), SKIP (songs with singing to pass over first)
# Prints one line per song, then a summary; with OUT=<file.json> also writes every number there.
import os, sys, time, json, gc, numpy as np, onnxruntime as ort

N_FFT, SR = 2048, 44100
WIN = (0.5 - 0.5 * np.cos(2 * np.pi * np.arange(N_FFT) / N_FFT)).astype(np.float32)   # periodic Hann, as torch.hann_window


def stft(x, hop):
    """x [2, L] -> [2, 1025, frames] complex, centered with reflected ends (torch.stft, center=True)"""
    xp = np.pad(x, ((0, 0), (N_FFT // 2, N_FFT // 2)), mode='reflect')
    nf = 1 + (xp.shape[1] - N_FFT) // hop
    idx = np.arange(N_FFT)[None, :] + hop * np.arange(nf)[:, None]
    return np.fft.rfft(xp[:, idx] * WIN, axis=-1).transpose(0, 2, 1)


def istft(X, length, hop):
    fr = np.fft.irfft(X.transpose(0, 2, 1), n=N_FFT, axis=-1) * WIN   # [2, frames, n]
    nf = fr.shape[1]; n = N_FFT + hop * (nf - 1)
    y = np.zeros((2, n), np.float64); wsq = np.zeros(n, np.float64)
    for i in range(nf):
        y[:, i * hop:i * hop + N_FFT] += fr[:, i]; wsq[i * hop:i * hop + N_FFT] += WIN ** 2
    y = y / np.maximum(wsq, 1e-8)
    return y[:, N_FFT // 2:N_FFT // 2 + length].astype(np.float32)


def separate(sess, x, hop, stem, ov=2, tta=0):
    """x [2, n] float32 -> the model's stem [2, n] (its mask times the song), as the app makes it. ov: pieces over each spot
    (the app: 2, a new piece every half piece); tta: also run the song with left and right swapped and upside down, and average."""
    if tta:
        return (separate(sess, x, hop, stem, ov) + separate(sess, x[::-1].copy(), hop, stem, ov)[::-1] - separate(sess, -x, hop, stem, ov)) / 3
    T = sess.get_inputs()[0].shape[1]
    L = (T - 1) * hop; step = L // ov; fade = L // 10
    n = x.shape[1]
    pad = L
    xp = np.pad(x, ((0, 0), (pad, pad + L)), mode='reflect' if n > pad + L else 'constant')
    out = np.zeros_like(xp); wsum = np.zeros(xp.shape[1], np.float32)
    w = np.ones(L, np.float32); w[:fade] = np.linspace(0, 1, fade, dtype=np.float32); w[-fade:] = w[:fade][::-1]
    for s in range(0, xp.shape[1] - L + 1, step):
        if s + L <= pad - L // 4 or s >= pad + n + L // 4: continue   # pieces that hold none of the song change nothing it gets
        X = stft(xp[:, s:s + L], hop)   # [2, 1025, T]
        X[:, 0] = 0
        Xi = np.stack([X.real, X.imag], -1).transpose(2, 1, 0, 3).reshape(1, T, 4100).astype(np.float32)   # frame, freq, stereo, re/im
        M = sess.run(None, {sess.get_inputs()[0].name: Xi})[0][0, stem].reshape(T, 1025, 2, 2)
        y = istft(X * (M[..., 0] + 1j * M[..., 1]).transpose(2, 1, 0), L, hop)
        out[:, s:s + L] += y * w; wsum[s:s + L] += w
    return (out / np.maximum(wsum, 1e-8))[:, pad:pad + n]


def sdr(ref, est):
    return 10 * np.log10((np.sum(ref ** 2) + 1e-9) / (np.sum((ref - est) ** 2) + 1e-9))


def main():
    import musdb
    models = []
    for a in sys.argv[1:]:
        k, spec = a.split('=', 1); p = spec.split(':')
        models.append((k, p[0], int(p[1]) if len(p) > 1 else 441, int(p[2]) if len(p) > 2 else 0, int(p[3]) if len(p) > 3 else 2, int(p[4]) if len(p) > 4 else 0))
    db = musdb.DB(download=True, subsets='test')
    want, skip = int(os.environ.get('N', 12)), int(os.environ.get('SKIP', 0))
    songs = []
    for tr in db.tracks:
        voc = tr.targets['vocals'].audio.T.astype(np.float32); acc = tr.targets['accompaniment'].audio.T.astype(np.float32)
        if np.sqrt(np.mean(voc ** 2)) < 0.02: continue   # previews with little or no singing
        if skip > 0: skip -= 1; continue
        songs.append((tr.name, voc, acc))
        if len(songs) >= want: break
    so = ort.SessionOptions(); so.enable_cpu_mem_arena = False
    res = {s[0]: {} for s in songs}; secs = {}
    for k, f, hop, stem, ov, tta in models:   # one model in memory at a time
        sess = ort.InferenceSession(f, so, providers=['CPUExecutionProvider'])
        t0 = time.time()
        for name, voc, acc in songs:
            v = separate(sess, voc + acc, hop, stem, ov, tta)
            res[name][k] = (sdr(voc, v), sdr(acc, voc + acc - v))
            print(f'{name[:30]:30s} {k:10s} vocals {res[name][k][0]:6.2f}  instrumental {res[name][k][1]:6.2f}', flush=True)
        secs[k] = time.time() - t0
        del sess; gc.collect()
    names = [m[0] for m in models]
    print(f'\n{len(songs)} songs, 7 s each, SDR in dB (higher is cleaner):')
    for i, label in ((0, 'vocals'), (1, 'instrumental')):
        print(f' {label}:')
        for k in names:
            v = np.array([res[s][k][i] for s in res])
            wins = sum(1 for s in res if res[s][k][i] == max(res[s][j][i] for j in names))
            print(f'   {k:10s} mean {v.mean():6.2f}  median {np.median(v):6.2f}  min {v.min():6.2f}  best on {wins}/{len(res)}')
    for k in names: print(f' {k}: {secs[k]:.0f} s model time on this runner for {len(songs)} clips')
    if os.environ.get('OUT'):
        json.dump({s: {k: list(map(float, v)) for k, v in r.items()} for s, r in res.items()}, open(os.environ['OUT'], 'w'), indent=1)


if __name__ == '__main__':
    main()
