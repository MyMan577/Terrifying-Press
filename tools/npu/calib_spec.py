# Spectrogram clips exactly as the app's MDX-Net path feeds a model (StemNative.mdx): 44.1 kHz stereo, Hann window of NF samples,
# hop 1024, DT frames, reflect padding inside the chunk, the first DF bins, channels L re, L im, R re, R im, bins 0-2 zeroed.
# Usage: calib_spec.py <out.npz> <NF> <DF> <DT> <clips per file> <audio files...>   (decoded with ffmpeg)
import sys, subprocess, numpy as np
out, NF, DF, DT, per = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4]), int(sys.argv[5]); files = sys.argv[6:]
H = 1024; half = NF // 2; chunk = H * (DT - 1); w = 0.5 - 0.5 * np.cos(2 * np.pi * np.arange(NF) / NF)
def decode(f):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", f, "-f", "f32le", "-ac", "2", "-ar", "44100", "-"], check=True, capture_output=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, 2).T
def spec(x):
    X = np.zeros((4, DF, DT), np.float32)
    for t in range(DT):
        q = t * H - half + np.arange(NF); q = np.where(q < 0, -q, q); q = np.where(q >= chunk, 2 * (chunk - 1) - q, q)
        F = np.fft.rfft(x[:, q] * w, axis=1)[:, :DF]; F[:, :3] = 0
        X[0, :, t], X[1, :, t], X[2, :, t], X[3, :, t] = F[0].real, F[0].imag, F[1].real, F[1].imag
    return X
clips = []
for f in files:
    a = decode(f); n = a.shape[1]
    if n < chunk: a = np.pad(a, ((0, 0), (0, chunk - n))); n = chunk
    for s in np.linspace(0, n - chunk, per).astype(int): clips.append(spec(a[:, s:s + chunk]))
np.savez(out, x=np.stack(clips)); print(out, len(clips), "clips")
