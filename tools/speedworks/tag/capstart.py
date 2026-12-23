# Test only: caption start-up (Parakeet TDT 0.6B, the app's three files): load time of each, and one 30 s piece through the encoder.
import sys, time, numpy as np, onnxruntime as ort
d = sys.argv[1]
so = ort.SessionOptions(); so.intra_op_num_threads = 4
tot = 0
for f in ('nemo128.onnx', 'encoder-model.int8.onnx', 'decoder_joint-model.int8.onnx'):
    t0 = time.time(); s = ort.InferenceSession(d + '/' + f, so, providers=['CPUExecutionProvider']); t = time.time() - t0; tot += t
    print(f, 'load %.2f s' % t, [(i.name, i.shape) for i in s.get_inputs()])
    if f.startswith('nemo'): pre = s
    if f.startswith('encoder'): enc = s
print('all three loaded in %.2f s' % tot)
x = (np.random.randn(1, 16000 * 30) * 0.05).astype(np.float32)
t0 = time.time(); fe = pre.run(None, {pre.get_inputs()[0].name: x, pre.get_inputs()[1].name: np.array([x.shape[1]], dtype=np.int64)}); t1 = time.time()
ins = enc.get_inputs(); r = enc.run(None, {ins[0].name: fe[0], ins[1].name: fe[1].astype(np.int64)}); t2 = time.time()
print('30 s of audio: features %.2f s, encoder %.2f s' % (t1 - t0, t2 - t1))
