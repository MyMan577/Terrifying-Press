# Compares the app's two drum splitters on drum tracks whose parts are known, and checks the DrumSep MDX23C export.
#
#   old: DrumSep v2 (HDemucs, the app's drumsep2.onnx): kick, snare, cymbals, toms
#   new: DrumSep MDX23C (aufr33 and jarredou, ep 141, exported by mdx23c_export.py ... drumsep6): kick, snare, toms, hh, ride, crash
#   five (optional, env NEW5 = its file, NEW5_PARTS = its parts in order, NEW5_CKPT and NEW5_CFG to check the export against
#        torch): DrumSep 5 parts (jarredou, MDX23C): kick, snare, toms, hh, cymbals (ride and crash together)
#
# Both run here the way the app runs them (numpy copies of StemNative.drumsep and StemNative.mdxStems), on drum grooves played by
# General MIDI drum kits through FluidSynth, each part rendered on its own so the true parts are known. Score: SDR in dB over the
# whole track (10 log10 of true energy over error energy, as MVSep's checker), higher is cleaner. Cymbals = hi-hat + ride + crash.
#
# python3 tools/npu/drumsep_check.py drumsep6.onnx drumsep2.onnx ckpt work_dir sf2 [sf2 ...]
import sys, os, time, json, subprocess, numpy as np, onnxruntime as ort

SR = 44100
PARTS = ['kick', 'snare', 'toms', 'hh', 'ride', 'crash']
NOTES = {'kick': [35, 36], 'snare': [38, 40, 37], 'toms': [41, 43, 45, 47, 48, 50], 'hh': [42, 44, 46], 'ride': [51, 59, 53], 'crash': [49, 57, 55, 52]}


# ---------- test grooves ----------
def groove(rng, secs):
    """A random rock/pop/funk-like groove: [(time s, part, note, velocity)]."""
    bpm = rng.uniform(78, 165); beat = 60 / bpm; ev = []
    hh_div = rng.choice([2, 4]); ride_part = rng.random() < 0.35; open_hh = rng.random() < 0.4
    bar = 0
    while bar * 4 * beat < secs:
        t0 = bar * 4 * beat; fill = bar % 4 == 3 and rng.random() < 0.7
        pats = [[0, 2], [0, 2.5], [0, 1.5, 2], [0, 0.75, 2, 2.5], [0, 2, 3.5]]; kick_pat = pats[int(rng.integers(len(pats)))]
        for b in kick_pat: ev.append((t0 + b * beat, 'kick', 36 if rng.random() < .8 else 35, int(rng.integers(90, 127))))
        for b in [1, 3]: ev.append((t0 + b * beat, 'snare', 38 if rng.random() < .85 else 40, int(rng.integers(90, 127))))
        if rng.random() < 0.3: ev.append((t0 + float(rng.choice([1.75, 3.25, 2.75])) * beat, 'snare', 38, int(rng.integers(40, 70))))   # ghost notes
        cym = 'ride' if ride_part else 'hh'
        for i in range(4 * hh_div):
            if fill and i >= 2 * hh_div: break
            n = (51 if rng.random() < .9 else 53) if cym == 'ride' else (46 if open_hh and i % (2 * hh_div) == hh_div - 1 else 42)
            ev.append((t0 + i * beat / hh_div, cym, n, int(rng.integers(55, 110))))
        if cym == 'ride' and rng.random() < 0.6:
            for b in [1, 3]: ev.append((t0 + b * beat, 'hh', 44, int(rng.integers(50, 90))))   # pedal hi-hat
        if bar % 4 == 0 and rng.random() < 0.8: ev.append((t0, 'crash', int(rng.choice([49, 57])), int(rng.integers(90, 127))))
        if fill:
            toms = list(rng.permutation([50, 48, 47, 45, 43, 41]))[:4]; toms.sort(reverse=True)
            for i in range(8):
                ev.append((t0 + (2 + i / 4) * beat, 'toms', int(toms[min(3, i // 2)]), int(rng.integers(85, 127))))
            if rng.random() < 0.3: ev.append((t0 + 3.5 * beat, 'crash', 55, 100))
        bar += 1
    return [e for e in ev if e[0] < secs - 0.5], bpm


def write_mid(path, events, kit):
    import mido
    mid = mido.MidiFile(ticks_per_beat=960); tr = mido.MidiTrack(); mid.tracks.append(tr)
    tr.append(mido.MetaMessage('set_tempo', tempo=500000))                  # 120 bpm: 1 s = 1920 ticks
    tr.append(mido.Message('program_change', channel=9, program=kit, time=0))
    msgs = []
    for t, _, n, v in events:
        msgs.append((int(round(t * 1920)), mido.Message('note_on', channel=9, note=n, velocity=v)))
        msgs.append((int(round((t + 0.2) * 1920)), mido.Message('note_off', channel=9, note=n, velocity=0)))
    msgs.sort(key=lambda q: q[0]); last = 0
    for tk, m in msgs: tr.append(m.copy(time=tk - last)); last = tk
    mid.save(path)


def render(mid, sf2, wav, secs):
    subprocess.run(['fluidsynth', '-ni', '-F', wav, '-r', str(SR), '-g', '0.6', '-R', '0', '-C', '0', '-O', 'float', '-T', 'wav', sf2, mid],
                   check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    import soundfile as sf
    a, sr = sf.read(wav, dtype='float32', always_2d=True); assert sr == SR
    n = int(secs * SR); a = a[:n].T
    return np.pad(a, ((0, 0), (0, max(0, n - a.shape[1]))))


# ---------- old: DrumSep v2, as StemNative.drumsep ----------
def drumsep_v2(sess, au):
    W, n, H, F, T = 441000, 4096, 1024, 2048, 431
    overlap = W >> 2; stride = W - overlap; pad = H // 2 * 3; L = au.shape[1]
    nch = max(1, int(np.ceil(max(0, L - overlap) / stride)))
    sc = 1 / np.sqrt(n); win = (0.5 - 0.5 * np.cos(2 * np.pi * np.arange(n) / n)).astype(np.float64)
    envl = np.zeros(W)
    for t in range(T + 4):
        j = (t - 2) * H - pad + np.arange(n); ok = (j >= 0) & (j < W); envl[j[ok]] += win[ok] ** 2
    names = [i.name for i in sess.get_inputs()]; in_mix = 'mix' if 'mix' in names else names[0]; in_mag = [q for q in names if q != in_mix][0]
    acc = np.zeros((4, 2, L + W)); weight = np.zeros(L + W)
    idx = np.arange(T)[:, None] * H - pad + np.arange(n)[None, :]
    idx = np.where(idx < 0, -idx, idx); idx = np.where(idx >= W, 2 * (W - 1) - idx, idx)
    for ci in range(nch):
        s0 = ci * stride; e0 = min(s0 + W, L); cl = e0 - s0
        x = np.zeros((2, W), np.float32); x[:, :cl] = au[:, s0:e0]
        spec = np.fft.fft(x[:, idx] * win, axis=-1)[..., :F] * sc         # [2, T, F]
        mag = np.zeros((1, 4, F, T), np.float32)
        for c in range(2): mag[0, 2 * c] = spec[c].real.T; mag[0, 2 * c + 1] = spec[c].imag.T
        outs = sess.run(None, {in_mix: x[None], in_mag: mag})
        fo = [o for o in outs if o.size != 4 * 2 * W][0].reshape(4, 4, F, T); to = [o for o in outs if o.size == 4 * 2 * W][0].reshape(4, 2, W)
        g = np.ones(cl)
        j = np.arange(cl)
        if ci > 0: g = np.minimum(g, np.where(j < overlap, j / (overlap - 1), 1))
        if e0 < L: g = np.minimum(g, np.where(j >= W - overlap, (W - 1 - j) / (overlap - 1), 1))
        for k in range(4):
            for c in range(2):
                Z = np.zeros((T, n // 2 + 1), complex)
                Z[:, :F] = fo[k, 2 * c].T + 1j * fo[k, 2 * c + 1].T; Z[:, 0] = Z[:, 0].real
                fr = np.fft.irfft(Z, n, axis=-1) / sc * win              # [T, n]
                ola = np.zeros(W)
                for t in range(T):
                    jj = t * H - pad + np.arange(n); ok = (jj >= 0) & (jj < W); ola[jj[ok]] += fr[t, ok]
                y = np.where(envl > 1e-11, ola / np.maximum(envl, 1e-30), 0) + to[k, c]
                acc[k, c, s0:e0] += y[:cl] * g
        weight[s0:e0] += g
    out = acc[:, :, :L] / np.maximum(weight[:L], 1e-8)
    return dict(kick=out[0], snare=out[1], cymbals=out[2], toms=out[3])


# ---------- new: DrumSep MDX23C, as StemNative.mdxStems ----------
def mdx_stems(sess, au, NF=2048, H=512, DF=1024, DT=256, nt=6, overlap_frac=0.0, parts=None):
    """overlap_frac 0: chunks every chunk - NF samples, the middle kept (the app's MDX path); else chunks overlap by that much,
    cross-faded linearly (fades over the overlap)."""
    L = au.shape[1]; half = NF // 2; chunk = H * (DT - 1)
    win = 0.5 - 0.5 * np.cos(2 * np.pi * np.arange(NF) / NF)
    env2 = np.zeros(chunk)
    for t in range(DT):
        q = t * H - half + np.arange(NF); ok = (q >= 0) & (q < chunk); env2[q[ok]] += win[ok] ** 2
    q = np.arange(DT)[:, None] * H - half + np.arange(NF)[None, :]
    q = np.where(q < 0, -q, q); q = np.where(q >= chunk, 2 * (chunk - 1) - q, q)
    keep0, keep1 = half, chunk - half                                   # samples of a chunk that are used
    step = (keep1 - keep0) if overlap_frac <= 0 else int((keep1 - keep0) * (1 - overlap_frac))
    fade = (keep1 - keep0) - step
    acc = np.zeros((nt, 2, L + chunk)); wt = np.zeros(L + chunk)
    j = 0
    while True:
        start = j * step; base = start - half                            # chunk covers base .. base + chunk
        a = base + q; ok = (a >= 0) & (a < L)
        fr = np.where(ok[None], au[:, np.clip(a, 0, L - 1)], 0) * win     # [2, DT, NF]
        X = np.fft.rfft(fr, axis=-1)[..., :DF]                            # [2, DT, DF]
        inp = np.zeros((1, 4, DF, DT), np.float32)
        for c in range(2): inp[0, 2 * c] = X[c].real.T; inp[0, 2 * c + 1] = X[c].imag.T
        Y = sess.run(None, {sess.get_inputs()[0].name: inp})[0].reshape(nt, 4, DF, DT)
        n = keep1 - keep0; g = np.ones(n); i = np.arange(n)
        if fade > 0 and j > 0: g = np.minimum(g, np.where(i < fade, (i + 1) / (fade + 1), 1))
        last = start + n >= L
        if fade > 0 and not last: g = np.minimum(g, np.where(i >= n - fade, (n - i) / (fade + 1), 1))
        for k in range(nt):
            for c in range(2):
                Z = np.zeros((DT, NF // 2 + 1), complex); Z[:, :DF] = Y[k, 2 * c].T + 1j * Y[k, 2 * c + 1].T
                frs = np.fft.irfft(Z, NF, axis=-1) * win
                ola = np.zeros(chunk)
                for t in range(DT):
                    qq = t * H - half + np.arange(NF); okk = (qq >= 0) & (qq < chunk); ola[qq[okk]] += frs[t, okk]
                y = ola / np.maximum(env2, 1e-8)
                acc[k, c, start:start + n] += y[keep0:keep1] * g
        wt[start:start + n] += g
        if last: break
        j += 1
    out = acc[:, :, :L] / np.maximum(wt[:L], 1e-8)
    return {p: out[i] for i, p in enumerate(parts or PARTS)}


def sdr(ref, est):
    num = np.sum(ref.astype(np.float64) ** 2); den = np.sum((ref - est).astype(np.float64) ** 2)
    return 10 * np.log10((num + 1e-9) / (den + 1e-9))


def torch_check(ckpt, onnx_path, au, cfg='drumsep6'):
    """The export against the original network on one chunk of real drums: the app's STFT (as mdx_stems) against torch.stft, the
    ONNX file against the authors' network on that spectrogram, and the app's inverse against torch.istft."""
    import torch
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import mdx23c_export as M
    C = M.cfg(cfg); nt = C['num_targets']
    net = M.Net(C).eval(); net.load_state_dict(M.load(ckpt), strict=True)
    NF, H, DF, DT = 2048, 512, 1024, 256; chunk = H * (DT - 1); half = NF // 2
    xc = np.ascontiguousarray(au[:, SR:SR + chunk]).astype(np.float64)
    w = torch.hann_window(NF, dtype=torch.float64)
    S = torch.view_as_real(torch.stft(torch.tensor(xc), NF, H, window=w, center=True, return_complex=True))   # [2, 1025, 256, 2]
    S = S.permute(0, 3, 1, 2).reshape(4, NF // 2 + 1, DT)[:, :DF][None]
    win = 0.5 - 0.5 * np.cos(2 * np.pi * np.arange(NF) / NF)
    q = np.arange(DT)[:, None] * H - half + np.arange(NF)[None, :]
    q = np.where(q < 0, -q, q); q = np.where(q >= chunk, 2 * (chunk - 1) - q, q)
    X = np.fft.rfft(xc[:, q] * win, axis=-1)[..., :DF]
    mine = np.stack([X[0].real.T, X[0].imag.T, X[1].real.T, X[1].imag.T])[None]
    e = np.abs(mine - S.numpy()).max() / np.abs(S.numpy()).max(); print('STFT vs torch.stft: max err %.1e' % e); assert e < 1e-6
    with torch.no_grad(): ref = net(S.float()).numpy()
    got = ort.InferenceSession(onnx_path, providers=['CPUExecutionProvider']).run(None, {'input': S.float().numpy()})[0]
    e = np.sqrt(np.mean((got - ref) ** 2) / np.mean(ref ** 2)); print('ONNX vs torch network: rel rms err %.2e' % e); assert e < 0.05
    Y = ref.reshape(nt, 2, 2, DF, DT)
    Yc = torch.complex(torch.tensor(Y[:, :, 0], dtype=torch.float64), torch.tensor(Y[:, :, 1], dtype=torch.float64))
    Yc = torch.cat([Yc, torch.zeros(nt, 2, 1, DT, dtype=Yc.dtype)], 2).reshape(2 * nt, NF // 2 + 1, DT)
    r = torch.istft(Yc, NF, H, window=w, center=True, length=chunk).numpy().reshape(nt, 2, chunk)
    env2 = np.zeros(chunk)
    for t in range(DT):
        qq = t * H - half + np.arange(NF); ok = (qq >= 0) & (qq < chunk); env2[qq[ok]] += win[ok] ** 2
    Z = np.zeros((DT, NF // 2 + 1), complex); Z[:, :DF] = Y[0, 0, 0].T + 1j * Y[0, 0, 1].T
    fr = np.fft.irfft(Z, NF, axis=-1) * win; ola = np.zeros(chunk)
    for t in range(DT):
        qq = t * H - half + np.arange(NF); ok = (qq >= 0) & (qq < chunk); ola[qq[ok]] += fr[t, ok]
    mid = slice(half, chunk - half)
    e = np.abs(ola[mid] / env2[mid] - r[0, 0, mid]).max() / (np.abs(r[0, 0]).max() + 1e-12); print('iSTFT vs torch.istft: max err %.1e' % e); assert e < 1e-5


if __name__ == '__main__':
    new_f, old_f, ckpt, work = sys.argv[1:5]; sf2s = sys.argv[5:]
    os.makedirs(work, exist_ok=True)
    rng = np.random.default_rng(int(os.environ.get('SEED', 2026))); secs = 24
    OVS = [float(v) for v in os.environ.get('OVERLAPS', '0,0.5').split(',')]   # chunk overlaps to try for the new model
    kits = {'standard': 0, 'room': 8, 'power': 16, 'jazz': 32, 'electronic': 24}
    songs = []
    for si, sf2 in enumerate(sf2s):
        for kn, kit in kits.items():
            if os.path.basename(sf2).lower().startswith('timgm') and kn not in ('standard', 'jazz'): continue   # small font: few kits
            ev, bpm = groove(rng, secs); tag = '%s-%s' % (os.path.basename(sf2).split('.')[0], kn)
            parts = {}
            for p in PARTS:
                mf = os.path.join(work, tag + '-' + p + '.mid'); write_mid(mf, [e for e in ev if e[1] == p], kit)
                parts[p] = render(mf, sf2, mf[:-4] + '.wav', secs)
            songs.append((tag, bpm, parts))
    print('songs:', len(songs), [s[0] for s in songs])
    if ckpt != '-': torch_check(ckpt, new_f, sum(songs[0][2].values()).astype(np.float32))
    f5 = os.environ.get('NEW5'); p5 = os.environ.get('NEW5_PARTS', 'kick,snare,toms,hh,cymbals').lower().split(',')
    p5 = ['hh' if ('hat' in q or q == 'hh') else 'cymbals' if 'cym' in q else 'toms' if 'tom' in q else q for q in p5]
    if f5: assert sorted(p5) == sorted(['kick', 'snare', 'toms', 'hh', 'cymbals']), p5
    if f5 and os.environ.get('NEW5_CKPT'): torch_check(os.environ['NEW5_CKPT'], f5, sum(songs[0][2].values()).astype(np.float32), os.environ.get('NEW5_CFG'))
    so = ort.SessionOptions(); so.intra_op_num_threads = os.cpu_count()
    new = ort.InferenceSession(new_f, so, providers=['CPUExecutionProvider']); old = ort.InferenceSession(old_f, so, providers=['CPUExecutionProvider'])
    five = ort.InferenceSession(f5, so, providers=['CPUExecutionProvider']) if f5 else None
    rows = []; to = 0.0; tn = {v: 0.0 for v in OVS}; t5 = 0.0
    tagv = lambda v: 'new' if v == 0 else 'new%d' % round(v * 100)
    for tag, bpm, parts in songs:
        mix = sum(parts.values()).astype(np.float32); peak = np.abs(mix).max()
        if peak > 0.95: mix *= 0.95 / peak; parts = {k: v * 0.95 / peak for k, v in parts.items()}
        cym = parts['hh'] + parts['ride'] + parts['crash']
        t0 = time.time(); a = drumsep_v2(old, mix); to += time.time() - t0
        r = dict(song=tag, bpm=round(bpm))
        for p in ['kick', 'snare', 'toms']:
            if np.sum(parts[p] ** 2) > 1e-6: r['old_' + p] = sdr(parts[p], a[p])
        r['old_cymbals'] = sdr(cym, a['cymbals'])
        for v in OVS:
            t0 = time.time(); b = mdx_stems(new, mix, overlap_frac=v); tn[v] += time.time() - t0; k = tagv(v)
            for p in PARTS:
                if np.sum(parts[p] ** 2) > 1e-6: r[k + '_' + p] = sdr(parts[p], b[p])
            r[k + '_cymbals'] = sdr(cym, b['hh'] + b['ride'] + b['crash'])
            r[k + '_ridecrash'] = sdr(parts['ride'] + parts['crash'], b['ride'] + b['crash'])
        if five is not None:   # the five-part model, at the overlap the app uses for it (OVERLAP5, default 0.75)
            t0 = time.time(); b = mdx_stems(five, mix, nt=len(p5), parts=p5, overlap_frac=float(os.environ.get('OVERLAP5', 0.75))); t5 += time.time() - t0
            for p in ['kick', 'snare', 'toms', 'hh']:
                if np.sum(parts[p] ** 2) > 1e-6: r['five_' + p] = sdr(parts[p], b[p])
            r['five_ridecrash'] = sdr(parts['ride'] + parts['crash'], b['cymbals'])
            r['five_cymbals'] = sdr(cym, b['hh'] + b['cymbals'])
        rows.append(r)
        print(json.dumps({k: (round(v, 2) if isinstance(v, float) else v) for k, v in r.items()}), flush=True)
    print('\nmean SDR (dB) over the songs that have the part:')
    for p in ['kick', 'snare', 'toms', 'cymbals', 'hh', 'ridecrash', 'ride', 'crash']:
        line = '%-9s' % p
        for v in ['old'] + [tagv(o) for o in OVS] + (['five'] if five is not None else []):
            xs = [r[v + '_' + p] for r in rows if v + '_' + p in r]
            if xs: line += '  %s %6.2f (n=%d)' % (v, np.mean(xs), len(xs))
        print(line)
    audio = len(songs) * secs
    print('model + audio maths time for %d s of drums on this runner: old %.0f s; ' % (audio, to) + ', '.join('%s %.0f s' % (tagv(v), tn[v]) for v in OVS) + ('; five %.0f s' % t5 if five is not None else ''))
    if five is not None:   # per kit: which of the three is cleanest on each part
        for p in ['kick', 'snare', 'toms', 'cymbals']:
            wins = {}
            for r in rows:
                c = {v: r[v + '_' + p] for v in ['old'] + [tagv(o) for o in OVS] + ['five'] if v + '_' + p in r}
                if c: b = max(c, key=c.get); wins[b] = wins.get(b, 0) + 1
            print('cleanest %-8s on' % p, wins)
