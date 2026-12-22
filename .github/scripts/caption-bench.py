# Times Parakeet TDT 0.6B captions on this runner's CPU, split by stage, with the same greedy TDT loop as
# android-overrides/ParakeetNative.java, and counts how many decoder calls repeat the previous call's token and state
# (frames where only the encoder column changed). Diagnostic only: prints a table, changes nothing.
import sys, time, numpy as np, onnxruntime as ort, librosa
d = sys.argv[1]
x = np.concatenate([librosa.load(librosa.ex(k), sr=16000, mono=True)[0] for k in ('libri1', 'libri2', 'libri3')]).astype(np.float32)
print(f'audio {len(x)/16000:.1f} s')
so = ort.SessionOptions(); so.intra_op_num_threads = 4
pre = ort.InferenceSession(f'{d}/nemo128.onnx', so); enc = ort.InferenceSession(f'{d}/encoder-model.int8.onnx', so); dec = ort.InferenceSession(f'{d}/decoder_joint-model.int8.onnx', so)
for s, nm in ((pre, 'pre'), (enc, 'enc'), (dec, 'dec')):
    print(nm, [(i.name, i.shape, i.type) for i in s.get_inputs()], '->', [(o.name, o.shape) for o in s.get_outputs()])
voc = [l.rsplit(' ', 1) for l in open(f'{d}/vocab.txt', encoding='utf8').read().splitlines() if l.strip()]
V = len(voc); blank = next((int(i) for t, i in voc if t == '<blk>'), V - 1)
t0 = time.time()
pi = pre.get_inputs()
feed = {pi[0].name: x[None, :]}
if len(pi) > 1: feed[pi[1].name] = np.array([len(x)], dtype=np.int64)
fe, fl = pre.run(None, feed)[:2]
t1 = time.time()
ei = enc.get_inputs()
eo = enc.run(None, {ei[0].name: fe, ei[1].name: fl.astype(np.int64)})
E, el = eo[0], int(eo[1][0]); t2 = time.time()
E = E[0].T if E.shape[1] != E.shape[2] and E.shape[1] > E.shape[2] else E[0]   # -> [T, D]
di = dec.get_inputs(); names = [i.name for i in di]
st = {i.name: np.zeros([1 if (isinstance(s, str) or s is None) else s for s in i.shape], dtype=np.float32) for i in di if i.name.startswith('input_states')}
last, t, calls, same, emitted, toks = blank, 0, 0, 0, 0, []
prev = None
tdec = 0.0
while t < el and calls < el * 12 + 200:
    f = {}
    for i in di:
        if i.name == 'encoder_outputs': f[i.name] = E[t][None, :, None]
        elif i.name == 'targets': f[i.name] = np.array([[last]], dtype=np.int32)
        elif i.name == 'target_length': f[i.name] = np.array([1], dtype=np.int32)
        else: f[i.name] = st[i.name]
    key = (last, id(st))
    if key == prev: same += 1
    prev = key
    a = time.time(); o = dec.run(None, f); tdec += time.time() - a; calls += 1
    lg = o[0].reshape(-1); tok = int(np.argmax(lg[:V])); dur = int(np.argmax(lg[V:])) if lg.size > V else 0
    if tok != blank:
        st = {k: o[j] for j, k in enumerate(st.keys(), start=2)}
        toks.append(tok); last = tok; emitted += 1
    if dur > 0: t += dur; emitted = 0
    elif tok == blank or emitted >= 10: t += 1; emitted = 0
t3 = time.time()
print(''.join(voc[k][0] for k in toks).replace('\u2581', ' ')[:300])
print(f'frames {el}, decoder calls {calls}, calls with the same token and state as the call before: {same} ({same/max(1,calls):.0%})')
print(f'| stage | seconds |\n|---|---|\n| mel | {t1-t0:.2f} |\n| encoder (CPU, int8) | {t2-t1:.2f} |\n| decoder loop | {t3-t2:.2f} (model {tdec:.2f}, {1000*tdec/max(1,calls):.2f} ms a call) |')
