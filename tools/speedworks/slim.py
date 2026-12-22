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
m = R.Rofo(T, W, c).eval(); del W
torch.set_num_threads(4)
raw = np.fromfile(song, dtype='<f4'); x = torch.from_numpy(raw.reshape(2, -1).copy())
n = x.shape[1]; win = torch.hann_window(2048)
def run(hop, skip):
    m.skip = set(skip)
    S = torch.stft(x, 2048, hop, window=win, center=True, pad_mode='reflect', return_complex=True)   # [2, 1025, F]
    F = S.shape[2]; P = -(-F // T) * T
    Sp = torch.zeros(2, 1025, P, dtype=S.dtype); Sp[:, :, :F] = S
    X = torch.stack([Sp.real, Sp.imag], -1).permute(2, 1, 0, 3).reshape(P, 4100)   # frame, ((freq * 2 + stereo) * 2 + re/im)
    out = torch.zeros(P, 4100)
    t0 = time.time()
    with torch.no_grad():
        for p in range(0, P, T): out[p:p + T] = m(X[p:p + T][None])[0, 0]
    dt = time.time() - t0
    M = out.reshape(P, 1025, 2, 2); M = torch.complex(M[..., 0], M[..., 1]).permute(2, 1, 0)[:, :, :F]   # [2, 1025, F]
    M[:, 0, :] = 0
    y = torch.istft(S * M, 2048, hop, window=win, center=True, length=n)
    return y.numpy(), dt, P // T
res = {}
print(f'| variant | pieces | model seconds | work kept | vocals SNR vs full model |\n|---|---|---|---|---|')
ref = None
for v in variants:
    h, sk = v.split(':'); h = int(h); sk = [int(i) for i in sk.split(',') if i]
    y, dt, np_ = run(h, sk)
    if ref is None: ref, rdt, rp = y, dt, np_
    snr = 10 * np.log10(np.sum(ref ** 2) / max(1e-12, np.sum((ref - y) ** 2)))
    kept = np_ / rp * (c['depth'] - len(sk)) / c['depth']
    print(f'| hop {h}, skip [{",".join(map(str, sk))}] | {np_} | {dt:.1f} | {kept:.0%} | {snr:.1f} dB |', flush=True)
