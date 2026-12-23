# Test only: per-song cost of tagging (EffNet, AudioSet MN10) and Sound Search listening (CLAP2-M audio), on a CPU.
import sys, time, numpy as np, onnxruntime as ort, soundfile as sf
from scipy.signal import resample_poly
song, eff, mn, clap = sys.argv[1:5]
so = ort.SessionOptions(); so.intra_op_num_threads = 4
def T(f, *a):
    t0 = time.time(); r = f(*a); return r, time.time() - t0
(x, sr), td = T(sf.read, song)
x = x.mean(1) if x.ndim > 1 else x
print(f'song {len(x)/sr:.0f} s at {sr} Hz: decode {td:.2f} s')
x32, tr = T(lambda: resample_poly(x, 32000, sr).astype(np.float32))
print(f'resample to 32 kHz {tr:.2f} s')
for name, f in (('effnet', eff), ('mn10', mn), ('clap2 audio', clap)):
    s, tl = T(ort.InferenceSession, f, so, ['CPUExecutionProvider'])
    i = s.get_inputs()[0]; shp = [d if isinstance(d, int) and d > 0 else 1 for d in i.shape]
    if name == 'effnet': shp = [64, 128, 96]
    X = np.random.randn(*shp).astype(np.float32) * 0.1
    s.run(None, {i.name: X})
    _, t1 = T(s.run, None, {i.name: X})
    reps = {'effnet': 1, 'mn10': min(6, int(len(x32) // 160000)), 'clap2 audio': 3}[name]
    print(f'{name}: input {i.name} {shp}, load {tl:.2f} s, one run {t1:.2f} s, runs per song {reps}, per song {t1*reps:.2f} s')
