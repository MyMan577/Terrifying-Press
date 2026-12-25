# Drum parts from a whole song, the way people use Drum kit: which drum stem DrumSep should be given, and whether MVSep Mega's own
# drum heads (kick, snare, toms, hi-hat) do better on the song itself.
#
# Test songs: the 7-second MUSDB18 previews (test set) with their own drums left out (vocals + bass + other), and a drum groove laid
# over them whose parts are known: General MIDI kits through FluidSynth, each part rendered on its own (drumsep_check.py's grooves).
# Every model runs the way the app runs it:
#   demucs   HTDemucs (the app's htdemucs_fp16weights.onnx, as StemNative.demucs: 343980-sample pieces, 25% overlap, linear fades)
#   sw       BS-RoFormer SW (bsrofo_sw.onnx, as StemNative.rofo: STFT n 2048 hop 512, pieces every half piece, linear fades)
#   mega     MVSep Mega: its trunk once per piece, then one head per instrument (hop 512, as StemNative's mega path)
#   ds5      DrumSep 5 parts on a drum stem (drumsep5_mdx23c.onnx, as StemNative.mdxStems, overlap 0.75)
# Ways to get drum parts, each scored against the true parts (SDR in dB over the clip, higher is cleaner):
#   demucs>ds5   the app's Drum kit, 5 parts, today
#   sw>ds5       SW's Drums stem into DrumSep 5 parts
#   mega>ds5     Mega's Drum kit head into DrumSep 5 parts
#   mega         Mega's kick, snare, toms and hi-hat heads on the song (no cymbals head: cymbals = its drums minus those four)
#   true>ds5     the true drums into DrumSep 5 parts: the best any drum stem could do
# Usage: drumkit_check.py demucs.onnx sw.onnx ds5.onnx mega_trunk.onnx mega_heads_dir work_dir sf2 [sf2 ...]
#   env: N (songs, default 2), SKIP (MUSDB songs to pass over first), SEED, OUT (json with every number)
import os, sys, time, json, gc, numpy as np, onnxruntime as ort
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import drumsep_check as D

SR, N_FFT = 44100, 2048
WIN = (0.5 - 0.5 * np.cos(2 * np.pi * np.arange(N_FFT) / N_FFT)).astype(np.float32)
DS5_PARTS = ['kick', 'snare', 'toms', 'hh', 'cymbals']
SCORED = ['drums', 'kick', 'snare', 'toms', 'hh', 'cymbals']


def sess(f):
    so = ort.SessionOptions(); so.enable_cpu_mem_arena = False; so.intra_op_num_threads = os.cpu_count()
    return ort.InferenceSession(f, so, providers=['CPUExecutionProvider'])


def demucs(s, x, seg=343980):
    """StemNative.demucs: [1, 2, seg] in, [1, 4, 2, seg] out (drums, bass, other, vocals); 25% overlap, linear cross-fades."""
    L = x.shape[1]; ov = seg >> 2; stride = seg - ov; nch = max(1, int(np.ceil(L / stride)))
    acc = np.zeros((4, 2, L + seg)); wt = np.zeros(L + seg)
    for i in range(nch):
        a = i * stride; e = min(a + seg, L); cl = e - a
        inp = np.zeros((1, 2, seg), np.float32); inp[0, :, :cl] = x[:, a:e]
        y = s.run(None, {s.get_inputs()[0].name: inp})[0][0]
        j = np.arange(cl); g = np.ones(cl)
        if i > 0: g = np.minimum(g, np.where(j < ov, j / (ov - 1), 1))
        if e < L: g = np.minimum(g, np.where(j >= seg - ov, (seg - 1 - j) / (ov - 1), 1))
        acc[:, :, a:e] += y[:, :, :cl] * g; wt[a:e] += g
    return (acc[:, :, :L] / np.maximum(wt[:L], 1e-8)).astype(np.float32)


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
    return (y / np.maximum(wsq, 1e-8))[:, N_FFT // 2:N_FFT // 2 + length].astype(np.float32)


def rofo(masks_fn, T, x, hop, nout):
    """StemNative.rofo: pieces of T frames every half piece, linear fades over a tenth, DC bin zeroed. masks_fn(Xi) -> [nout, T, 4100]."""
    L = (T - 1) * hop; step = L // 2; fade = L // 10; n = x.shape[1]; pad = L
    xp = np.pad(x, ((0, 0), (pad, pad + L)), mode='reflect' if n > pad + L else 'constant')
    out = np.zeros((nout,) + xp.shape, np.float32); wsum = np.zeros(xp.shape[1], np.float32)
    w = np.ones(L, np.float32); w[:fade] = np.linspace(0, 1, fade, dtype=np.float32); w[-fade:] = w[:fade][::-1]
    for s in range(0, xp.shape[1] - L + 1, step):
        if s + L <= pad - L // 4 or s >= pad + n + L // 4: continue
        X = stft(xp[:, s:s + L], hop); X[:, 0] = 0
        Xi = np.stack([X.real, X.imag], -1).transpose(2, 1, 0, 3).reshape(1, T, 4100).astype(np.float32)
        M = masks_fn(Xi)
        for k in range(nout):
            m = M[k].reshape(T, 1025, 2, 2)
            out[k, :, s:s + L] += istft(X * (m[..., 0] + 1j * m[..., 1]).transpose(2, 1, 0), L, hop) * w
        wsum[s:s + L] += w
    return out[:, :, pad:pad + n] / np.maximum(wsum, 1e-8)


def sdr(ref, est):
    return float(10 * np.log10((np.sum(ref.astype(np.float64) ** 2) + 1e-9) / (np.sum((ref - est).astype(np.float64) ** 2) + 1e-9)))


def main():
    import musdb
    f_dm, f_sw, f_ds5, f_trunk, heads_dir, work = sys.argv[1:7]; sf2s = sys.argv[7:]
    os.makedirs(work, exist_ok=True)
    want, skip = int(os.environ.get('N', 2)), int(os.environ.get('SKIP', 0))
    db = musdb.DB(download=True, subsets='test')
    kits = [('standard', 0), ('room', 8), ('power', 16), ('jazz', 32), ('electronic', 24)]
    clips = []
    for i, tr in enumerate(db.tracks):
        if i < skip: continue
        if len(clips) >= want: break
        base = sum(tr.targets[s].audio.T.astype(np.float32) for s in ('vocals', 'bass', 'other'))
        if np.sqrt(np.mean(base ** 2)) < 0.01: continue
        n = base.shape[1]; secs = n / SR
        rng = np.random.default_rng(int(os.environ.get('SEED', 25)) * 1000 + i)
        sf2 = sf2s[i % len(sf2s)]; kn, kit = kits[i % len(kits)]
        if os.path.basename(sf2).lower().startswith('timgm') and kn not in ('standard', 'jazz'): kn, kit = 'standard', 0
        ev, bpm = D.groove(rng, secs + 1)
        parts = {}
        for p in D.PARTS:
            mf = os.path.join(work, '%d-%s.mid' % (i, p)); D.write_mid(mf, [e for e in ev if e[1] == p], kit)
            parts[p] = D.render(mf, sf2, mf[:-4] + '.wav', secs)[:, :n].astype(np.float32)
        drums = sum(parts.values()); lvl = rng.uniform(-4, 2)
        g = np.float32(10 ** (lvl / 20) * np.sqrt(np.mean(base ** 2)) / (np.sqrt(np.mean(drums ** 2)) + 1e-9))
        truth = {'kick': parts['kick'], 'snare': parts['snare'], 'toms': parts['toms'], 'hh': parts['hh'], 'cymbals': parts['ride'] + parts['crash']}
        truth = {k: v * g for k, v in truth.items()}; truth['drums'] = drums * g
        mix = base + truth['drums']; sc = np.float32(min(1.0, 0.99 / np.abs(mix).max()))
        name = '%s / %s-%s' % (tr.name[:26], os.path.basename(sf2).split('.')[0][:8], kn)
        clips.append(dict(name=name, mix=mix * sc, truth={k: v * sc for k, v in truth.items()}, est={}))
    print('clips:', [c['name'] for c in clips], flush=True)
    secs = {}

    t0 = time.time(); s = sess(f_dm)
    for c in clips: c['est']['demucs'] = demucs(s, c['mix'])[0]
    del s; gc.collect(); secs['demucs'] = time.time() - t0

    t0 = time.time(); s = sess(f_sw); T = s.get_inputs()[0].shape[1]
    for c in clips: c['est']['sw'] = rofo(lambda X: s.run(None, {s.get_inputs()[0].name: X})[0][0], T, c['mix'], 512, 6)[1]   # bass, drums, ...
    del s; gc.collect(); secs['sw'] = time.time() - t0

    t0 = time.time(); tk = sess(f_trunk); T = tk.get_inputs()[0].shape[1]
    hk = ['drums', 'kick', 'snare', 'toms', 'hh']; hs = [sess(os.path.join(heads_dir, 'mega_%s.onnx' % h)) for h in hk]
    def mega_fn(X):
        y = tk.run(None, {tk.get_inputs()[0].name: X})[0]
        return np.stack([h.run(None, {h.get_inputs()[0].name: y})[0][0, 0] for h in hs])
    for c in clips:
        o = rofo(mega_fn, T, c['mix'], 512, len(hk))
        c['est']['mega'] = o[0]; c['mega'] = dict(zip(hk[1:], o[1:]))
        c['mega']['cymbals'] = o[0] - o[1:].sum(0)   # Mega has no cymbals head here: what its drum kit holds beyond the other four
        c['mega']['drums'] = o[0]
    del tk, hs; gc.collect(); secs['mega'] = time.time() - t0

    t0 = time.time(); s = sess(f_ds5); rows = []
    for c in clips:
        r = dict(song=c['name']); tr = c['truth']
        for src in ('demucs', 'sw', 'mega', 'true'):
            d = tr['drums'] if src == 'true' else c['est'][src]
            b = D.mdx_stems(s, d, nt=5, parts=DS5_PARTS, overlap_frac=0.75)
            if src != 'true': r[src + '>ds5_drums'] = sdr(tr['drums'], d)
            for p in DS5_PARTS:
                if np.sum(tr[p] ** 2) > 1e-6: r[src + '>ds5_' + p] = sdr(tr[p], b[p])
        for p in SCORED:
            if np.sum(tr[p] ** 2) > 1e-6: r['mega_' + p] = sdr(tr[p], c['mega'][p])
        rows.append(r)
        print(json.dumps({k: (round(v, 2) if isinstance(v, float) else v) for k, v in r.items()}), flush=True)
    secs['ds5 x4'] = time.time() - t0
    ways = ['demucs>ds5', 'sw>ds5', 'mega>ds5', 'mega', 'true>ds5']
    print('\nmean SDR (dB) over the clips that have the part:')
    for p in SCORED:
        line = '%-8s' % p
        for w in ways:
            xs = [r[w + '_' + p] for r in rows if w + '_' + p in r]
            if xs: line += '  %s %6.2f (n=%d)' % (w, np.mean(xs), len(xs))
        print(line)
    print('model time:', {k: round(v) for k, v in secs.items()})
    if os.environ.get('OUT'): json.dump(rows, open(os.environ['OUT'], 'w'), indent=1)


if __name__ == '__main__':
    main()
