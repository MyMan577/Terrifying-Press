# Compares karaoke models (lead vocal out, backing vocals left in the instrumental) on real songs: the 7-second MUSDB18 previews
# (test set), each with backing harmonies made from its own vocal and added to the mix, as many songs have them.
#   Lead SDR (harmonies): the song's vocal is the lead, the harmonies belong to the instrumental. The main number.
#   Lead SDR (as is):     the song without added harmonies, all of its vocal counted as lead (some MUSDB vocals hold real backing
#                         vocals, which a karaoke model is right to leave out, so this one only shows whether the lead stays whole).
# Each model file is run the way the app runs it (StemNative.rofo): STFT n 2048, hop 512, Hann, centered; [1, T, 4100] in
# (frame, freq * 2 stereo * 2 re/im), complex masks out; pieces of T frames every half piece, linear fades over a tenth; DC bin zeroed.
# Usage: karaoke_check.py <name>=<model.onnx> [<name>=<model.onnx> ...]   env: N (songs, default 12), SKIP (songs with singing to pass over first, default 0), SEED (default 7)
import os, sys, time, numpy as np, onnxruntime as ort

N_FFT, HOP, SR = 2048, 512, 44100
WIN = (0.5 - 0.5 * np.cos(2 * np.pi * np.arange(N_FFT) / N_FFT)).astype(np.float32)   # periodic Hann, as torch.hann_window


def stft(x):
    """x [2, L] -> [2, 1025, frames] complex, centered with reflected ends (torch.stft, center=True)"""
    xp = np.pad(x, ((0, 0), (N_FFT // 2, N_FFT // 2)), mode='reflect')
    nf = 1 + (xp.shape[1] - N_FFT) // HOP
    idx = np.arange(N_FFT)[None, :] + HOP * np.arange(nf)[:, None]
    return np.fft.rfft(xp[:, idx] * WIN, axis=-1).transpose(0, 2, 1)


def istft(X, length):
    fr = np.fft.irfft(X.transpose(0, 2, 1), n=N_FFT, axis=-1) * WIN   # [2, frames, n]
    nf = fr.shape[1]; n = N_FFT + HOP * (nf - 1)
    y = np.zeros((2, n), np.float64); wsq = np.zeros(n, np.float64)
    for i in range(nf):
        y[:, i * HOP:i * HOP + N_FFT] += fr[:, i]; wsq[i * HOP:i * HOP + N_FFT] += WIN ** 2
    y = y / np.maximum(wsq, 1e-8)
    return y[:, N_FFT // 2:N_FFT // 2 + length].astype(np.float32)


def separate(sess, x):
    """x [2, n] float32 -> the model's stem [2, n] (its mask times the song), as the app makes it"""
    T = sess.get_inputs()[0].shape[1]
    L = (T - 1) * HOP; step = L // 2; fade = L // 10
    n = x.shape[1]
    pad = L
    xp = np.pad(x, ((0, 0), (pad, pad + L)), mode='reflect' if n > pad + L else 'constant')
    out = np.zeros_like(xp); wsum = np.zeros(xp.shape[1], np.float32)
    w = np.ones(L, np.float32); w[:fade] = np.linspace(0, 1, fade, dtype=np.float32); w[-fade:] = w[:fade][::-1]
    for s in range(0, xp.shape[1] - L + 1, step):
        X = stft(xp[:, s:s + L])   # [2, 1025, T]
        X[:, 0] = 0
        Xi = np.stack([X.real, X.imag], -1).transpose(2, 1, 0, 3).reshape(1, T, 4100).astype(np.float32)   # frame, freq, stereo, re/im
        M = sess.run(None, {sess.get_inputs()[0].name: Xi})[0][0, 0].reshape(T, 1025, 2, 2)
        y = istft(X * (M[..., 0] + 1j * M[..., 1]).transpose(2, 1, 0), L)
        out[:, s:s + L] += y * w; wsum[s:s + L] += w
    return (out / np.maximum(wsum, 1e-8))[:, pad:pad + n]


def sdr(ref, est):
    return 10 * np.log10((np.sum(ref ** 2) + 1e-9) / (np.sum((ref - est) ** 2) + 1e-9))


def harmonies(voc, rng):
    """backing vocals from the lead: a third above and a fourth below, quieter, late, panned apart, with some reverb"""
    import librosa
    mono = voc.mean(0)
    ir_len = int(0.9 * SR); t = np.arange(ir_len) / SR
    out = np.zeros_like(voc)
    for semis, delay, pan in ((4, 0.012, 0.75), (-5, 0.021, 0.25)):
        h = librosa.effects.pitch_shift(mono, sr=SR, n_steps=semis)
        d = int(delay * SR); h = np.concatenate([np.zeros(d, np.float32), h[:len(h) - d]])
        ir = rng.standard_normal(ir_len).astype(np.float32) * np.exp(-t * 6.0); ir *= 0.25 / np.sqrt(np.sum(ir ** 2)); ir[0] = 1.0
        h = np.convolve(h, ir)[:len(h)]
        out[0] += h * pan; out[1] += h * (1 - pan)
    return (out * (10 ** (-8 / 20)) * np.sqrt(np.sum(voc ** 2) / (np.sum(out ** 2) + 1e-9))).astype(np.float32)   # 8 dB under the lead


def main():
    import musdb
    models = [a.split('=', 1) for a in sys.argv[1:]]
    so = ort.SessionOptions(); so.enable_cpu_mem_arena = False
    sess = {k: ort.InferenceSession(f, so, providers=['CPUExecutionProvider']) for k, f in models}
    db = musdb.DB(download=True, subsets='test')
    rng = np.random.default_rng(int(os.environ.get('SEED', 7)))
    want, skip = int(os.environ.get('N', 12)), int(os.environ.get('SKIP', 0))
    rows, secs = [], {k: 0.0 for k, _ in models}
    for tr in db.tracks:
        voc = tr.targets['vocals'].audio.T.astype(np.float32); acc = tr.targets['accompaniment'].audio.T.astype(np.float32)
        if np.sqrt(np.mean(voc ** 2)) < 0.02: continue   # previews with little or no singing
        if skip > 0: skip -= 1; continue
        back = harmonies(voc, rng)
        mix_h, mix_p = voc + back + acc, voc + acc
        r = {'song': tr.name[:28]}
        for k, _ in models:
            t0 = time.time()
            r[k + ' harm'] = sdr(voc, separate(sess[k], mix_h)); r[k + ' asis'] = sdr(voc, separate(sess[k], mix_p))
            secs[k] += time.time() - t0
        rows.append(r)
        print('  '.join(f'{v:6.2f}' if isinstance(v, float) else f'{v:28s}' for v in r.values()), flush=True)
        if len(rows) >= want: break
    print(f'\n{len(rows)} songs, 7 s each, lead SDR in dB (higher is cleaner):')
    names = [k for k, _ in models]
    for cond, label in (('harm', 'with added harmonies'), ('asis', 'as is')):
        print(f' {label}:')
        for k in names:
            v = np.array([r[k + ' ' + cond] for r in rows])
            wins = sum(1 for r in rows if r[k + ' ' + cond] == max(r[j + ' ' + cond] for j in names))
            print(f'   {k:10s} mean {v.mean():6.2f}  median {np.median(v):6.2f}  min {v.min():6.2f}  best on {wins}/{len(rows)}')
    for k in names: print(f' {k}: {secs[k]:.0f} s model time on this runner for {2 * len(rows)} clips')


if __name__ == '__main__':
    main()
