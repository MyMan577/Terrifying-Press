# Speedworks test: the sound cost of a slimmed RoFormer (some transformer layers skipped, no training) and of coarser STFT
# hops, alone and together. Runs the model in PyTorch on a real song in pieces of T frames, the way the app does (STFT, the
# model's complex masks, iSTFT), and gives each variant's SNR against the full model at its own hop (higher = closer; the 8-bit
# builds had to reach 25 dB) and how much of the model's work it keeps.
# Usage: slim.py <checkpoint> <model key> <T> <song.f32> <variant> ...   variant = hop:skipped layers, e.g. 441: 441:11 882:10,11
import sys, time, torch, numpy as np
sys.path.insert(0, 'tools/npu')
import rofo_export as R
ck, key, T, song = sys.argv[1], sys.argv[2], int(sys.argv[3]), sys.argv[4]
variants = sys.argv[5:]
c = R.CFGS[key]
W = R.load_weights(ck)
if c.get('conformer'): W = {k: v.float() if v.is_floating_point() else v for k, v in W.items()}   # its checkpoint holds half-precision weights
print('rotary freqs in the weights:', sorted({k.split('.')[-1] for k in W if 'rotary' in k}) or 'none (the default table)', flush=True)
m = R.Rofo(T, W, c).eval(); del W
torch.set_num_threads(4)
import os
win = torch.hann_window(2048)
def run(hop, skip):
    return sep(x, hop, skip)
NATIVE = int(os.environ.get('SLIM_NATIVE_HOP', '441'))
STEM = int(os.environ.get('SLIM_STEM', '0'))   # which of the model's stems is scored as the vocals (SW: 3)
def rope(k):   # the time transformers' rotary tables for a step k times the model's own (k = 1: as exported)
    for l in range(c['depth']):
        b = m.blocks[2 * l]
        ang = (torch.arange(T).float() * k)[:, None] * b.fr[None, :]
        ang = ang.repeat_interleave(2, -1)
        b.cos.data = ang.cos().repeat(1, m.H); b.sin.data = ang.sin().repeat(1, m.H)
def masks(x, hop, skip):   # the model's complex masks at this hop: [2, 1025, F], and the STFT they belong to
    m.skip = set(skip)
    S = torch.stft(x, 2048, hop, window=win, center=True, pad_mode='reflect', return_complex=True)
    F = S.shape[2]; P = -(-F // T) * T
    Sp = torch.zeros(2, 1025, P, dtype=S.dtype); Sp[:, :, :F] = S
    X = torch.stack([Sp.real, Sp.imag], -1).permute(2, 1, 0, 3).reshape(P, 4100)
    out = torch.zeros(P, 4100)
    with torch.no_grad():
        for p in range(0, P, T): out[p:p + T] = m(X[p:p + T][None])[0, STEM]
    M = out.reshape(P, 1025, 2, 2); M = torch.complex(M[..., 0], M[..., 1]).permute(2, 1, 0)[:, :, :F]
    M[:, 0, :] = 0
    return M, S, P // T
def sep2(x, hop, skip, mode):   # mode: '' plain, 'i' masks interpolated to the model's own hop, 'r' rotary tables scaled, 'ir' both
    n = x.shape[1]
    rope(hop / NATIVE if 'r' in mode else 1.0)
    t0 = time.time()
    M, S, npc = masks(x, hop, skip)
    dt = time.time() - t0
    rope(1.0)
    if 'i' in mode and hop != NATIVE:
        Sn = torch.stft(x, 2048, NATIVE, window=win, center=True, pad_mode='reflect', return_complex=True)
        Fn, Fc = Sn.shape[2], M.shape[2]
        pos = torch.arange(Fn).float() * NATIVE / hop
        i0 = pos.floor().long().clamp(0, Fc - 1); i1 = (i0 + 1).clamp(0, Fc - 1); w = (pos - pos.floor())[None, None, :]
        Mi = M[:, :, i0] * (1 - w) + M[:, :, i1] * w
        y = torch.istft(Sn * Mi, 2048, NATIVE, window=win, center=True, length=n)
    else:
        y = torch.istft(S * M, 2048, hop, window=win, center=True, length=n)
    return y.numpy(), dt, npc
def sep(x, hop, skip):
    n = x.shape[1]
    m.skip = set(skip)
    S = torch.stft(x, 2048, hop, window=win, center=True, pad_mode='reflect', return_complex=True)   # [2, 1025, F]
    F = S.shape[2]; P = -(-F // T) * T
    Sp = torch.zeros(2, 1025, P, dtype=S.dtype); Sp[:, :, :F] = S
    X = torch.stack([Sp.real, Sp.imag], -1).permute(2, 1, 0, 3).reshape(P, 4100)   # frame, ((freq * 2 + stereo) * 2 + re/im)
    out = torch.zeros(P, 4100)
    t0 = time.time()
    with torch.no_grad():
        for p in range(0, P, T): out[p:p + T] = m(X[p:p + T][None])[0, STEM]
    dt = time.time() - t0
    M = out.reshape(P, 1025, 2, 2); M = torch.complex(M[..., 0], M[..., 1]).permute(2, 1, 0)[:, :, :F]   # [2, 1025, F]
    M[:, 0, :] = 0
    y = torch.istft(S * M, 2048, hop, window=win, center=True, length=n)
    return y.numpy(), dt, P // T
if song == 'musdb':   # score against the true stems: MUSDB18's 7-second sample set (vocals, and the rest as the instrumental)
    import musdb
    db = musdb.DB(download=True, subsets='test'); db = list(db)[:int(os.environ.get('SLIM_TRACKS', '50'))]
    tracks = [(torch.from_numpy(t.audio.T.astype(np.float32).copy()), t.targets['vocals'].audio.T, t.targets['accompaniment'].audio.T, t.name) for t in db]
    sdr = lambda ref, est: 10 * np.log10(np.sum(ref ** 2) / max(1e-12, np.sum((ref - est) ** 2)))
    print(f'| variant | work kept | vocals SDR vs true stems | instrumental SDR | ({len(tracks)} songs, median) |\n|---|---|---|---|---|')
    for v in variants:
        h, sk, *md = v.split(':'); h = int(h); sk = [int(i) for i in sk.split(',') if i]; md = md[0] if md else ''
        sv, sa = [], []
        for mix, tv, ta, nm in tracks:
            if mix.abs().max() < 1e-4: continue
            y = sep2(mix, h, sk, md)[0]; sv.append(sdr(tv, y)); sa.append(sdr(ta, mix.numpy() - y))
        kept = 441 / h * (c['depth'] - len(sk)) / c['depth']
        print(f'| hop {h}, skip [{",".join(map(str, sk))}] {md} | {kept:.0%} | {np.median(sv):.2f} dB | {np.median(sa):.2f} dB | |', flush=True)
    sys.exit(0)
raw = np.fromfile(song, dtype='<f4'); x = torch.from_numpy(raw.reshape(2, -1).copy())
out_dir = os.environ.get('SLIM_OUT')
print(f'| variant | pieces | model seconds | work kept | vocals SNR vs full model |\n|---|---|---|---|---|')
ref = None
for v in variants:
    h, sk, *md = v.split(':'); h = int(h); sk = [int(i) for i in sk.split(',') if i]; md = md[0] if md else ''
    y, dt, np_ = sep2(x, h, sk, md)
    if out_dir:   # the first 15 s of the vocals, for listening
        import soundfile as sf; os.makedirs(out_dir, exist_ok=True)
        sf.write(f'{out_dir}/vocals-hop{h}' + (f'-skip{"-".join(map(str, sk))}' if sk else '') + (f'-{md}' if md else '') + '.wav', y[:, :44100 * 15].T, 44100)
    if ref is None: ref, rdt, rp = y, dt, np_
    snr = 10 * np.log10(np.sum(ref ** 2) / max(1e-12, np.sum((ref - y) ** 2)))
    kept = np_ / rp * (c['depth'] - len(sk)) / c['depth']
    print(f'| hop {h}, skip [{",".join(map(str, sk))}] {md} | {np_} | {dt:.1f} | {kept:.0%} | {snr:.1f} dB |', flush=True)
