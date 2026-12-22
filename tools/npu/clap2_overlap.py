# Numbers for checking that different descriptions bring back different songs in Sound Search: reads descriptions with the app's text file,
# hears GTZAN clips with its audio file, and prints both as int8 lines, so ways of scoring can be compared without running the models again.
# Usage: clap2_overlap.py <clap2m_audio.onnx> <clap2m_text.onnx> <genres folder> <queries.json>
import base64, glob, json, os, sys
import numpy as np, onnxruntime as ort, soundfile as sf, tiktoken

o = ort.SessionOptions(); o.intra_op_num_threads = 4
A, T = (ort.InferenceSession(f, o, providers=['CPUExecutionProvider']) for f in sys.argv[1:3])
N, SR = 480960, 32000
enc = tiktoken.get_encoding('r50k_base')


def out(tag, v):
    v = np.asarray(v, np.float32); s = np.abs(v).max() / 127
    print('@@', tag, repr(float(s)), base64.b64encode(np.round(v / s).astype(np.int8).tobytes()).decode(), flush=True)


def text(t):
    i = [50259] + enc.encode(t) + [50257]; x = np.full((1, 64), 50258, np.float32); x[0, :len(i)] = i[:64]
    return T.run(None, {T.get_inputs()[0].name: x})[0][0]


def resample(x, a, b):
    n = int(round(len(x) * b / a)); X = np.fft.rfft(x); Y = np.zeros(n // 2 + 1, complex); m = min(len(X), len(Y)); Y[:m] = X[:m]
    return (np.fft.irfft(Y, n) * n / len(x)).astype(np.float32)


bank = []
for g, l in json.load(open(sys.argv[4])).items():
    for n, q in enumerate(l):
        for k, t in enumerate([q[0].upper() + q[1:] + '.', 'Music that sounds like ' + q + '.', 'A song with the feeling of ' + q + '.']):
            r = text(t); out('t %s %d %d' % (g, n, k), r[:640])
            if g == 'bank': bank.append(r[:640])
out('bg', r[640:])
out('usual', np.mean(bank, 0))   # USUAL in src/vocal-separator/21-sound-search.js
for g in sorted(d for d in os.listdir(sys.argv[3]) if not d.startswith('.')):
    for f in sorted(glob.glob(os.path.join(sys.argv[3], g, '*.wav')))[:30]:
        try: x, sr = sf.read(f, dtype='float32')
        except Exception as e: print('skip', f, e); continue
        x = resample(x, sr, SR); a = max(0, (len(x) - N) // 2); y = x[a:a + N]; y = np.pad(y, (0, N - len(y)))
        out('a %s %s 0' % (g, os.path.basename(f)), A.run(None, {A.get_inputs()[0].name: y[None]})[0][0][:640])
