# Chords: does hearing the stems give better chords than hearing the whole song?
# Test songs whose chords are known exactly, built here: a chord progression in a random key (the main chords of the key, some with
# sevenths), played by a General MIDI comping part (piano, electric piano, guitars, organ, strings or a pad, as block chords, strums,
# broken chords or held chords) and a bass on the roots and fifths, rendered with fluidsynth and two different sound fonts. Over it,
# the vocals and drums of a real song: the 7-second MUSDB18 previews (test set). The singer is not in the progression's key, which
# makes the whole song harder for a chord finder than most real songs; the built backing is cleaner and plainer than a real band.
# For every clip, the chord finder (BTC, models/btc_chords.onnx) hears:
#   harmony     the chords and bass alone (the best a split could give)
#   song        harmony + vocals + drums
#   stems       BS-RoFormer SW's split of the song, the pitched stems only (bass + other + guitar + piano), as the app gives it
#   song_nv     harmony + drums (no singer)
#   stems_nv    SW's pitched stems of that
# Score: mir_eval's weighted chord symbol recall (the share of time with the right chord): majmin (root and major/minor) and
# sevenths (root, triad and seventh), for several smoothing strengths (the cost of a chord change; 0 is the model's frame by
# frame answer). Frames are timed as the app times them (piece k, frame i: k * 10 s + i * 2048 / 22050 s).
# Usage: chord_check.py <btc_chords.onnx> <bsrofo_sw.onnx> <sound font> [<sound font> ...]
#   env: N (clips, default 6), SKIP (MUSDB songs to pass over first), SEED, OUT (json)
import os, sys, io, json, time, glob, numpy as np, onnxruntime as ort
import mir_eval
from scipy.signal import resample_poly
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

SR = 44100; N_FFT = 2048; HOP_SW = 512
WIN = (0.5 - 0.5 * np.cos(2 * np.pi * np.arange(N_FFT) / N_FFT)).astype(np.float32)
SW_PITCHED = (0, 2, 4, 5)   # SW's stems: bass, drums, other, vocals, guitar, piano
ROOTS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
QUALS = ['min', 'maj', 'dim', 'aug', 'min6', 'maj6', 'min7', 'minmaj7', 'maj7', '7', 'dim7', 'hdim7', 'sus2', 'sus4']
LABELS = [ROOTS[i // 14] + ('' if i % 14 == 1 else ':' + QUALS[i % 14]) for i in range(168)] + ['X', 'N']
PENS = (0.0, 1.0, 2.0, 4.0, 8.0)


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


def split(sess, x, hop, keep):
    """the app's way of running a RoFormer (pieces of T frames every half piece, linear fades); the sum of the stems in keep"""
    T = sess.get_inputs()[0].shape[1]
    L = (T - 1) * hop; step = L // 2; fade = L // 10
    n = x.shape[1]; pad = L
    xp = np.pad(x, ((0, 0), (pad, pad + L)), mode='reflect' if n > pad + L else 'constant')
    out = np.zeros_like(xp); wsum = np.zeros(xp.shape[1], np.float32)
    w = np.ones(L, np.float32); w[:fade] = np.linspace(0, 1, fade, dtype=np.float32); w[-fade:] = w[:fade][::-1]
    for s in range(0, xp.shape[1] - L + 1, step):
        if s + L <= pad - L // 4 or s >= pad + n + L // 4: continue
        X = stft(xp[:, s:s + L], hop); X[:, 0] = 0
        Xi = np.stack([X.real, X.imag], -1).transpose(2, 1, 0, 3).reshape(1, T, 4100).astype(np.float32)
        M = sess.run(None, {sess.get_inputs()[0].name: Xi})[0][0]
        Ms = sum(M[k] for k in keep).reshape(T, 1025, 2, 2)
        y = istft(X * (Ms[..., 0] + 1j * Ms[..., 1]).transpose(2, 1, 0), L, hop)
        out[:, s:s + L] += y * w; wsum[s:s + L] += w
    return (out / np.maximum(wsum, 1e-8))[:, pad:pad + n]


def chord_logits(sess, x):
    """x: stereo 44.1 kHz -> BTC's chord scores, [frames, 170], a frame every 10/108 s (the app pads the last 10 s with 0)"""
    m = resample_poly(x.mean(0), 1, 2).astype(np.float32); N = 220500
    ch = [np.pad(m[i:i + N], (0, N - len(m[i:i + N]))) for i in range(0, len(m), N)]
    lg = sess.run(None, {'audio': np.stack(ch)})[0].reshape(-1, 170)
    i = np.arange(lg.shape[0]); return lg[(i // 108) * 10 + (i % 108) * 2048 / 22050 < len(m) / 22050]


def smooth(lg, pen):
    """the most likely chord path when each change costs pen (in log probability); the app does the same (chordsPath)"""
    lp = lg - lg.max(1, keepdims=True); lp = lp - np.log(np.exp(lp).sum(1, keepdims=True))
    if pen <= 0: return lp.argmax(1)
    n, C = lp.shape; sc = lp[0].copy(); back = np.zeros((n, C), np.int32)
    for t in range(1, n):
        b = int(sc.argmax()); stay = sc; move = sc[b] - pen
        back[t] = np.where(stay >= move, np.arange(C), b)
        sc = np.maximum(stay, move) + lp[t]
    path = np.zeros(n, np.int32); path[-1] = int(sc.argmax())
    for t in range(n - 1, 0, -1): path[t - 1] = back[t, path[t]]
    return path


def score(path, ref_iv, ref_lab, dur):
    i = np.arange(len(path)); t = (i // 108) * 10 + (i % 108) * 2048 / 22050
    est_iv = np.stack([t, np.append(t[1:], max(dur, t[-1] + .093))], 1)
    est_lab = [LABELS[i] for i in path]
    est_iv, est_lab = mir_eval.util.adjust_intervals(est_iv, est_lab, ref_iv.min(), ref_iv.max(), mir_eval.chord.NO_CHORD, mir_eval.chord.NO_CHORD)
    iv, rl, el = mir_eval.util.merge_labeled_intervals(ref_iv, ref_lab, est_iv, est_lab)
    w = mir_eval.util.intervals_to_durations(iv)
    return {k: float(mir_eval.chord.weighted_accuracy(f(rl, el), w)) for k, f in (('majmin', mir_eval.chord.majmin), ('sevenths', mir_eval.chord.sevenths))}


NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
IV = {'maj': (0, 4, 7), 'min': (0, 3, 7), 'maj7': (0, 4, 7, 11), 'min7': (0, 3, 7, 10), '7': (0, 4, 7, 10)}
MAJOR = [(0, 'maj', 'maj7'), (2, 'min', 'min7'), (4, 'min', 'min7'), (5, 'maj', 'maj7'), (7, 'maj', '7'), (9, 'min', 'min7')]
MINOR = [(0, 'min', 'min7'), (5, 'min', 'min7'), (7, 'maj', '7'), (8, 'maj', 'maj7'), (10, 'maj', '7'), (3, 'maj', 'maj7')]
COMP = [0, 4, 24, 25, 27, 16, 48, 89]; BASS = [32, 33, 34, 38]


def built(rng, secs, sf2, tmp):
    """a chord progression rendered with sf2: stereo [2, n], chord intervals, labels"""
    import mido, subprocess, soundfile as sf
    key = int(rng.integers(12)); deg = MAJOR if rng.random() < .65 else MINOR
    bpm = float(rng.uniform(80, 140)); beat = 60 / bpm; style = ['block', 'strum', 'arp', 'pad'][int(rng.integers(4))]
    prog = []; t = 0.0
    while t < secs:
        d, tri, sev = deg[int(rng.integers(len(deg)))] if prog else deg[0]
        q = sev if rng.random() < .3 else tri; L = beat * (2 if rng.random() < .5 else 4)
        if prog and prog[-1][2] == (key + d) % 12 and prog[-1][3] == q: continue
        prog.append((t, t + L, (key + d) % 12, q)); t += L
    ev = []
    def note(t0, t1, ch, n, v): ev.append((t0, mido.Message('note_on', channel=ch, note=int(n), velocity=int(v)))); ev.append((t1, mido.Message('note_off', channel=ch, note=int(n), velocity=0)))
    for t0, t1, r, q in prog:
        base = 48 + r if r < 7 else 36 + r                              # voicing near C3..C5
        tones = [base + i for i in IV[q]]
        if rng.random() < .5: tones = tones[1:] + [tones[0] + 12]       # an inversion now and then (the bass keeps the root)
        nb = int(round((t1 - t0) / beat))
        if style == 'pad': [note(t0, t1, 0, n, 70) for n in tones]
        for b in range(nb):
            tb = t0 + b * beat
            if style == 'block': [note(tb, tb + beat * .9, 0, n, 80) for n in tones]
            elif style == 'strum' and b % 2 == 0: [note(tb + k * .018, t0 + (b + 2) * beat * .98 if b + 2 <= nb else t1, 0, n, 85) for k, n in enumerate(tones)]
            elif style == 'arp':
                for h in range(2): note(tb + h * beat / 2, tb + (h + 1) * beat / 2, 0, tones[(2 * b + h) % len(tones)] + 12, 75)
            if b % 2 == 0: note(tb, tb + beat * 1.8, 1, 28 + r + (7 if b % 4 == 2 and rng.random() < .4 else 0), 90)
    mid = mido.MidiFile(ticks_per_beat=960); tr = mido.MidiTrack(); mid.tracks.append(tr)
    tr.append(mido.MetaMessage('set_tempo', tempo=500000))             # 1 s = 1920 ticks
    tr.append(mido.Message('program_change', channel=0, program=COMP[int(rng.integers(len(COMP)))], time=0))
    tr.append(mido.Message('program_change', channel=1, program=BASS[int(rng.integers(len(BASS)))], time=0))
    ev.sort(key=lambda e: (e[0], e[1].type == 'note_on')); last = 0
    for tm, m in ev:
        k = int(round(min(tm, secs + .5) * 1920)); tr.append(m.copy(time=k - last)); last = k
    mf, wav = tmp + '.mid', tmp + '.wav'; mid.save(mf)
    subprocess.run(['fluidsynth', '-ni', '-F', wav, '-r', str(SR), '-g', '0.6', '-R', '0', '-C', '0', '-O', 'float', '-T', 'wav', sf2, mf], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    a, sr = sf.read(wav, dtype='float32', always_2d=True); assert sr == SR
    n = int(secs * SR); a = a[:n].T; a = np.pad(a, ((0, 0), (0, max(0, n - a.shape[1]))))
    iv = np.array([[p[0], min(p[1], secs)] for p in prog if p[0] < secs]); lab = [NAMES[p[2]] + ':' + p[3] for p in prog if p[0] < secs]
    return a, iv, lab, dict(key=NAMES[key], minor=deg is MINOR, bpm=round(bpm), style=style)


def main():
    import musdb
    btc = ort.InferenceSession(sys.argv[1], providers=['CPUExecutionProvider'])
    so = ort.SessionOptions(); so.enable_cpu_mem_arena = False
    sw = ort.InferenceSession(sys.argv[2], so, providers=['CPUExecutionProvider'])
    rng = np.random.default_rng(int(os.environ.get('SEED', 24)))
    want, skip = int(os.environ.get('N', 6)), int(os.environ.get('SKIP', 0)); fonts = sys.argv[3:]
    db = musdb.DB(download=True, subsets='test')
    L = 7 * SR; res = {}; t0 = time.time()
    for i, tr in enumerate(db.tracks):
        if i < skip: continue
        if len(res) >= want: break
        voc = tr.targets['vocals'].audio.T.astype(np.float32); drm = tr.targets['drums'].audio.T.astype(np.float32)
        if np.sqrt(np.mean(voc ** 2)) < 0.01: continue
        n = min(L, voc.shape[1]); r2 = np.random.default_rng(1000 + i)
        gt, iv, lab, info = built(r2, n / SR, fonts[i % len(fonts)], '/tmp/chk%d' % i)
        base = voc[:, :n] + drm[:, :n]; lvl = r2.uniform(-6, 0)
        gt = gt * np.float32(10 ** (lvl / 20) * np.sqrt(np.mean(base ** 2)) / (np.sqrt(np.mean(gt ** 2)) + 1e-9))
        song = base + gt; song_nv = drm[:, :n] + gt
        sc = np.float32(min(1.0, 0.99 / max(np.abs(song).max(), np.abs(song_nv).max()))); song *= sc; song_nv *= sc; gt *= sc
        heard = {'harmony': gt, 'song': song, 'stems': split(sw, song, HOP_SW, SW_PITCHED),
                 'song_nv': song_nv, 'stems_nv': split(sw, song_nv, HOP_SW, SW_PITCHED)}
        name = f"{tr.name[:22]} | {info['key']}{'m' if info['minor'] else ''} {info['bpm']} {info['style']}"; res[name] = {}
        for k, x in heard.items():
            lg = chord_logits(btc, x)
            res[name][k] = {str(p): score(smooth(lg, p), iv, lab, n / SR) for p in PENS}
        print(f'{name:48s} ' + '  '.join(f'{k} {res[name][k]["2.0"]["majmin"]:.2f}' for k in heard) + f'  ({time.time() - t0:.0f} s)', flush=True)
    print(f'\n{len(res)} clips, 7 s each. Share of time with the right chord (mean over clips):')
    for p in PENS:
        print(f' smoothing {p}:')
        for k in ('harmony', 'song', 'stems', 'song_nv', 'stems_nv'):
            mm = np.array([r[k][str(p)]['majmin'] for r in res.values()]); sv = np.array([r[k][str(p)]['sevenths'] for r in res.values()])
            print(f'   {k:9s} majmin {mm.mean():.3f}  sevenths {sv.mean():.3f}')
    if os.environ.get('OUT'): json.dump(res, open(os.environ['OUT'], 'w'), indent=1)


if __name__ == '__main__':
    main()
