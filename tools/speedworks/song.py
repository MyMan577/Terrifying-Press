import sys, numpy as np, librosa
x, sr = librosa.load(librosa.ex(sys.argv[1]), sr=44100, mono=False)
if x.ndim == 1: x = np.stack([x, x])
o = int(float(sys.argv[2]) * sr); x = x[:, o:o + int(float(sys.argv[3]) * sr)]
x.astype('<f4').tofile(sys.argv[4]); print('song', x.shape[1] / sr, 's')
