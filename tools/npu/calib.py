# Calibration and test clips for the 8-bit NPU builds (quantize.py): model input exactly as the app makes it, from music files.
#   mdx  <NF> <DF> <DT>   StemNative.mdx: Hann window of NF samples, hop 1024, DT frames, reflect padding inside the chunk, the first DF
#                         bins, channels L re, L im, R re, R im, bins 0-2 zeroed         -> [n, 4, DF, DT]
#   wave <SEG>            StemNative.demucs: the stereo samples of a SEG-sample segment   -> [n, 2, SEG]
#   rofo <T> <HOP>        StemNative.rofo: n_fft 2048, Hann, T frames centered on t*HOP in a (T-1)*HOP-sample segment (reflect padded),
#                         1025 bins, last axis (freq * 2 + stereo) * 2 + re/im           -> [n, T, 4100]
# Usage: calib.py <out.npz> <clips per file> <mode> <mode args...> -- <audio files...>   (decoded with ffmpeg, 44.1 kHz stereo)
import sys, subprocess, numpy as np
a = sys.argv; out, per, mode = a[1], int(a[2]), a[3]; sep = a.index("--"); args = [int(x) for x in a[4:sep]]; files = a[sep + 1:]
def decode(f):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", f, "-f", "f32le", "-ac", "2", "-ar", "44100", "-"], check=True, capture_output=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, 2).T
def refl(q, n): q = np.where(q < 0, -q, q); return np.where(q >= n, 2 * (n - 1) - q, q)
def hann(n): return 0.5 - 0.5 * np.cos(2 * np.pi * np.arange(n) / n)
if mode == "mdx":
    NF, DF, DT = args; H = 1024; L = H * (DT - 1); w = hann(NF)
    def make(x):
        X = np.zeros((4, DF, DT), np.float32)
        for t in range(DT):
            F = np.fft.rfft(x[:, refl(t * H - NF // 2 + np.arange(NF), L)] * w, axis=1)[:, :DF]; F[:, :3] = 0
            X[0, :, t], X[1, :, t], X[2, :, t], X[3, :, t] = F[0].real, F[0].imag, F[1].real, F[1].imag
        return X
elif mode == "wave":
    L, = args
    def make(x): return x.astype(np.float32).copy()
elif mode == "rofo":
    T, HOP = args; N = 2048; L = (T - 1) * HOP; w = hann(N)
    def make(x):
        X = np.zeros((T, 1025, 2, 2), np.float32)
        for t in range(T):
            F = np.fft.rfft(x[:, refl(t * HOP - N // 2 + np.arange(N), L)] * w, axis=1)   # [2, 1025]
            X[t, :, :, 0], X[t, :, :, 1] = F.real.T, F.imag.T
        return X.reshape(T, 4100)
else: sys.exit("mode: mdx, wave or rofo")
clips = []
for f in files:
    x = decode(f); n = x.shape[1]
    if n < L: x = np.pad(x, ((0, 0), (0, L - n))); n = L
    for s in np.linspace(0, n - L, per).astype(int): clips.append(make(x[:, s:s + L]))
np.savez(out, x=np.stack(clips)); print(out, len(clips), "clips of", clips[0].shape)
