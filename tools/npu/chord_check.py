# Chords: does hearing the stems give better chords than hearing the whole song?
# Test songs whose chords are known: the 7-second MUSDB18 previews (test set) with only their vocals and drums kept, plus a real
# guitar accompaniment from GuitarSet (Xi et al. 2018, CC BY 4.0; the "comp" takes, each with its chords written down) laid in.
# The song's own bass and other parts are left out, so the guitar's chords are the only chords in it. Note: the singer is not
# in the guitar's key, which makes the whole song harder for a chord finder than most real songs.
# For every clip, the chord finder (BTC, models/btc_chords.onnx) hears:
#   guitar      the guitar alone (the best a split could give)
#   song        guitar + vocals + drums
#   stems       BS-RoFormer SW's split of the song, the pitched stems only (bass + other + guitar + piano), as the app gives it
#   song_nv     guitar + drums (no singer)
#   stems_nv    SW's pitched stems of that
# Score: mir_eval's weighted chord symbol recall (the share of time with the right chord): majmin (root and major/minor/none) and
# sevenths (root, triad and seventh), for several smoothing strengths (the cost of a chord change; 0 is the model's frame by
# frame answer).
# Usage: chord_check.py <btc_chords.onnx> <bsrofo_sw.onnx> <GuitarSet annotation dir> <GuitarSet parquet files, comma-separated>
#   env: N (clips, default 8), SKIP (MUSDB songs to pass over first), SEED, OUT (json)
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
    return lg[:int(np.ceil(len(m) / 2048))]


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
    fr = 10 / 108; t = np.arange(len(path)) * fr
    est_iv = np.stack([t, t + fr], 1); est_iv[-1, 1] = max(est_iv[-1, 1], dur)
    est_lab = [LABELS[i] for i in path]
    est_iv, est_lab = mir_eval.util.adjust_intervals(est_iv, est_lab, ref_iv.min(), ref_iv.max(), mir_eval.chord.NO_CHORD, mir_eval.chord.NO_CHORD)
    iv, rl, el = mir_eval.util.merge_labeled_intervals(ref_iv, ref_lab, est_iv, est_lab)
    w = mir_eval.util.intervals_to_durations(iv)
    return {k: float(mir_eval.chord.weighted_accuracy(f(rl, el), w)) for k, f in (('majmin', mir_eval.chord.majmin), ('sevenths', mir_eval.chord.sevenths))}


def chords_of(jams_file):
    """GuitarSet's chords as played from the lead sheet ('instructed'), [(start, end)], [label]"""
    j = json.load(open(jams_file)); anns = [a for a in j['annotations'] if a['namespace'] == 'chord']
    pick = anns[0]
    for a in anns:
        if 'instructed' in json.dumps(a.get('annotation_metadata', {})).lower(): pick = a; break
    iv = np.array([[d['time'], d['time'] + d['duration']] for d in pick['data']]); lab = [d['value'] for d in pick['data']]
    return iv, lab


def comps(parquet, ann_dir, want, rng):
    import pyarrow.parquet as pq, pyarrow as pa, soundfile as sf
    t = pa.concat_tables([pq.read_table(f, columns=['track_id', 'audio_mono_mic']) for f in parquet.split(',')])
    ids = [x.as_py() for x in t.column('track_id')]
    rows = [r for r in rng.permutation(len(ids)) if ids[r].endswith('_comp') and os.path.exists(os.path.join(ann_dir, ids[r] + '.jams'))][:want]
    out = []
    for r in rows:
        a, s = sf.read(io.BytesIO(t.column('audio_mono_mic')[int(r)].as_py()['bytes']), dtype='float32', always_2d=True)
        assert s == SR
        out.append((ids[r], a.mean(1), chords_of(os.path.join(ann_dir, ids[r] + '.jams'))))
    print(f'{len(out)} comp takes with chords (of {len(ids)} takes)', flush=True)
    return out


def main():
    import musdb
    btc = ort.InferenceSession(sys.argv[1], providers=['CPUExecutionProvider'])
    so = ort.SessionOptions(); so.enable_cpu_mem_arena = False
    sw = ort.InferenceSession(sys.argv[2], so, providers=['CPUExecutionProvider'])
    rng = np.random.default_rng(int(os.environ.get('SEED', 24)))
    want, skip = int(os.environ.get('N', 8)), int(os.environ.get('SKIP', 0))
    gs = comps(sys.argv[4], sys.argv[3], 120, rng)
    db = musdb.DB(download=True, subsets='test')
    L = 7 * SR; res = {}; t0 = time.time()
    for i, tr in enumerate(db.tracks):
        if i < skip: continue
        if len(res) >= want: break
        voc = tr.targets['vocals'].audio.T.astype(np.float32); drm = tr.targets['drums'].audio.T.astype(np.float32)
        if np.sqrt(np.mean(voc ** 2)) < 0.01: continue
        tid, g, (riv, rlab) = gs[i % len(gs)]
        e = np.convolve(g ** 2, np.ones(SR), 'same')                       # 7 s of the take where it is loudest
        s0 = int(np.clip(np.argmax(e[L // 2:len(g) - L // 2]) if len(g) > L else 0, 0, max(0, len(g) - L)))
        n = min(L, voc.shape[1], len(g) - s0); g = g[s0:s0 + n]
        r2 = np.random.default_rng(1000 + i); th = r2.uniform(np.pi / 8, 3 * np.pi / 8); lvl = r2.uniform(-6, 0)
        base = voc[:, :n] + drm[:, :n]
        g = g * np.float32(10 ** (lvl / 20) * np.sqrt(np.mean(base ** 2)) / (np.sqrt(np.mean(g ** 2)) + 1e-9))
        gt = (np.stack([g * np.cos(th), g * np.sin(th)]) * np.sqrt(2)).astype(np.float32)
        song = base + gt; song_nv = drm[:, :n] + gt
        sc = np.float32(min(1.0, 0.99 / max(np.abs(song).max(), np.abs(song_nv).max()))); song *= sc; song_nv *= sc; gt *= sc
        # the clip's chords: the take's, moved to the clip's start and cut to its length
        iv = riv - s0 / SR; keep = (iv[:, 1] > 0) & (iv[:, 0] < n / SR)
        iv = np.clip(iv[keep], 0, n / SR); lab = [l for l, k in zip(rlab, keep) if k]
        heard = {'guitar': gt, 'song': song, 'stems': split(sw, song, HOP_SW, SW_PITCHED),
                 'song_nv': song_nv, 'stems_nv': split(sw, song_nv, HOP_SW, SW_PITCHED)}
        name = f'{tr.name[:22]} + {tid}'; res[name] = {}
        for k, x in heard.items():
            lg = chord_logits(btc, x)
            res[name][k] = {str(p): score(smooth(lg, p), iv, lab, n / SR) for p in PENS}
        print(f'{name:48s} ' + '  '.join(f'{k} {res[name][k]["2.0"]["majmin"]:.2f}' for k in heard) + f'  ({time.time() - t0:.0f} s)', flush=True)
    print(f'\n{len(res)} clips, 7 s each. Share of time with the right chord (mean over clips):')
    for p in PENS:
        print(f' smoothing {p}:')
        for k in ('guitar', 'song', 'stems', 'song_nv', 'stems_nv'):
            mm = np.array([r[k][str(p)]['majmin'] for r in res.values()]); sv = np.array([r[k][str(p)]['sevenths'] for r in res.values()])
            print(f'   {k:9s} majmin {mm.mean():.3f}  sevenths {sv.mean():.3f}')
    if os.environ.get('OUT'): json.dump(res, open(os.environ['OUT'], 'w'), indent=1)


if __name__ == '__main__':
    main()
