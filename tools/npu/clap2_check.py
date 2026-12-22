# Sound Search on the NPU against the app's own file, on real clips. Run by build.sh in its work folder after the pieces are compiled.
#   1) every tensor rounded to 16 bits (what the NPU calculates with): how far the 682 numbers move, and whether searches change
#   2) Qualcomm's own simulator of the NPU (libQnnHtp.so on a PC), piece by piece, on one clip
# Usage: clap2_check.py <short name> <genres folder>
import glob, json, os, re, subprocess, sys, time
import numpy as np, onnx, onnxruntime as ort, soundfile as sf
from onnx import helper, numpy_helper as nh

n, folder = sys.argv[1:3]; P = ['CPUExecutionProvider']; N, SR = 480960, 32000


def resample(x, a, b):
    k = int(round(len(x) * b / a)); X = np.fft.rfft(x); Y = np.zeros(k // 2 + 1, complex); m = min(len(X), len(Y)); Y[:m] = X[:m]
    return (np.fft.irfft(Y, k) * k / len(x)).astype(np.float32)


def mel_bank():                                                            # as open_clip's: 128 HTK mels, 50..16000 Hz, no area norm
    m = onnx.load(n + '.app.onnx'); t = [i for i in m.graph.initializer if i.name.startswith('fb')][0]; return nh.to_array(t).astype(np.float32)


FB = mel_bank(); assert FB.shape == (513, 128), FB.shape
HANN = 0.5 - 0.5 * np.cos(2 * np.pi * np.arange(1024) / 1024)


def patches(x):                                                            # the same maths as SoundHear.java
    y = np.pad(x, 512, mode='reflect'); f = np.stack([y[i * 320:i * 320 + 1024] for i in range(1504)]) * HANN
    p = np.abs(np.fft.rfft(f)) ** 2; mel = 10 * np.log10(np.maximum(p @ FB, 1e-10))
    return mel.reshape(94, 16, 8, 16).transpose(2, 0, 3, 1).reshape(1, 752, 256).astype(np.float32)


def rounded(src):                                                          # every result and weight on the NPU's side rounded to 16 bits
    m = onnx.load(src); out = []; npu = lambda q: re.match('/audio/encoder/vit/(blocks|norm/|Slice|attn_pool)', q.name)   # as CPU_NODES in build.sh
    for q in m.graph.node:
        q2 = onnx.NodeProto(); q2.CopyFrom(q); out.append(q2)
        if not npu(q): continue
        for k, o in enumerate(q.output):
            q2.output[k] = o + '__f'
            out += [helper.make_node('Cast', [o + '__f'], [o + '__h'], to=10), helper.make_node('Identity', [o + '__h'], [o + '__i']), helper.make_node('Cast', [o + '__i'], [o], to=1)]
    used = {i for q in m.graph.node if npu(q) for i in q.input}
    for t in m.graph.initializer:
        if t.data_type == 1 and t.name in used: t.CopyFrom(nh.from_array(nh.to_array(t).astype(np.float16).astype(np.float32), t.name))
    del m.graph.node[:]; m.graph.node.extend(out); del m.graph.value_info[:]
    so = ort.SessionOptions(); so.graph_optimization_level = ort.GraphOptimizationLevel.ORT_DISABLE_ALL
    return ort.InferenceSession(m.SerializeToString(), so, providers=P)


app = ort.InferenceSession(n + '.app.onnx', providers=P); low = rounded(n + '.npu.onnx')
E, F, H = [], [], []; first = None
for g in sorted(d for d in os.listdir(folder) if not d.startswith('.')):
    for f in sorted(glob.glob(os.path.join(folder, g, '*.wav')))[:15]:
        try: x, sr = sf.read(f, dtype='float32')
        except Exception as e: print('skip', f, e); continue
        x = resample(x, sr, SR)[:N]; x = np.pad(x, (0, N - len(x)))
        a = app.run(None, {app.get_inputs()[0].name: x[None]})[0][0]; p = patches(x); b = low.run(None, {'patches': p})[0][0]
        first = p if first is None else first; E.append(a); F.append(b)
E, F = np.stack(E), np.stack(F); c = (E[:, :640] * F[:, :640]).sum(1) / np.linalg.norm(F[:, :640], axis=1); d = np.abs(E[:, 640:] - F[:, 640:])
print('16-bit rounding, %d clips: cosine lowest %.6f, average %.6f; mood numbers off by %.3f on average, %.3f at most' % (len(E), c.min(), c.mean(), d.mean(), d.max()))
print('the furthest five:', np.sort(c)[:5].round(5).tolist())
if os.path.exists('/tmp/clap2m_text.onnx'):                                # searches over the clips: how many of the ten best stay the same
    import tiktoken
    T = ort.InferenceSession('/tmp/clap2m_text.onnx', providers=P); enc = tiktoken.get_encoding('r50k_base'); same = []; top1 = []
    V = {}
    for g, l in json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'clap2_queries.json'))).items():
        for q in l:
            i = [50259] + enc.encode(q[0].upper() + q[1:] + '.') + [50257]; x = np.full((1, 64), 50258, np.float32); x[0, :len(i)] = i[:64]
            V.setdefault(g == 'bank', []).append(T.run(None, {T.get_inputs()[0].name: x})[0][0][:640])
    u = np.mean(V[True], 0)
    for v in V[False]:
        a, b = (np.argsort(-(M[:, :640] @ (v - u)))[:10] for M in (E, F)); same.append(len(set(a) & set(b)) / 10); top1.append(a[0] == b[0])
        half = np.concatenate([E[::2], F[1::2]]); ref = np.concatenate([E[::2], E[1::2]])   # a library heard half by one and half by the other
        a, b = (np.argsort(-(M[:, :640] @ (v - u)))[:10] for M in (ref, half)); same[-1] = min(same[-1], len(set(a) & set(b)) / 10)
    print('%d searches: the ten best songs are the same in %.1f%% of places (half the songs heard each way included), the best song in %.1f%%' % (len(same), 100 * np.mean(same), 100 * np.mean(top1)))

# 2) the simulator. Each piece gets the full-precision inputs, so an error shows in the piece that makes it.
sdk = os.environ.get('QNN_SDK_ROOT')
plan = json.load(open(n + '_plan.json'))['runs']; m = onnx.load(n + '_renamed.onnx'); have = {o.name for o in m.graph.output}
for r in plan:
    for t in r['ins'] + r['outs']:
        if t not in have and t not in {i.name for i in m.graph.input}: have.add(t); m.graph.output.append(helper.make_tensor_value_info(t, 1, None))
s = ort.InferenceSession(m.SerializeToString(), providers=P); inp = s.get_inputs()[0].name; names = [o.name for o in s.get_outputs()]
val = dict(zip(names, s.run(None, {inp: first}))); val[inp] = first
for r in plan:
    k = '%s_r%d' % (n, r['run']); os.makedirs('sim', exist_ok=True); line = []
    for t in r['ins']: val[t].astype(np.float32).tofile('sim/%s_%s.raw' % (k, t)); line.append('%s:=sim/%s_%s.raw' % (t, k, t))
    open('sim/%s.txt' % k, 'w').write(' '.join(line) + '\n'); t0 = time.time()
    for how in (['--retrieve_context', k + '.v75.bin'], ['--model', 'libQnnModelDlc.so', '--dlc_path', k + '.dlc']):
        try:
            z = subprocess.run(['qnn-net-run', '--backend', sdk + '/lib/x86_64-linux-clang/libQnnHtp.so', *how, '--input_list', 'sim/%s.txt' % k, '--output_dir', 'sim/' + k, '--config_file', k + '.v75.be.json', '--use_native_input_files'], capture_output=True, text=True, timeout=1500)
        except subprocess.TimeoutExpired: print(k, how[0], 'simulator: over 25 minutes, stopped'); continue
        got = {t: glob.glob('sim/%s/Result_0/%s*.raw' % (k, t)) for t in r['outs']}
        if z.returncode or not all(got.values()): print(k, how[0], 'simulator did not run:', (z.stdout + z.stderr)[-600:]); continue
        for t in r['outs']:
            y = np.fromfile(got[t][0], np.float32); x = val[t].ravel().astype(np.float64)
            print('%s %s on the simulated NPU: cosine %.6f, error %.1f dB below the signal (%.0f s)' % (k, t, (x * y).sum() / np.linalg.norm(x) / np.linalg.norm(y), 10 * np.log10((x ** 2).sum() / ((x - y) ** 2).sum()), time.time() - t0) if y.size == x.size else '%s %s: %d numbers, want %d' % (k, t, y.size, x.size))
        break
assert np.isfinite(F).all() and c.min() > 0.995 and c.mean() > 0.9995, 'the 16-bit version drifts from the app file'
