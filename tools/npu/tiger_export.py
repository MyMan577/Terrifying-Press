# Converts the TIGER-DnR LiteRT graphs (litert-community/TIGER-DnR-LiteRT: dialogue, effects, music) to ONNX for the app
# (StemNative.tiger), and checks each against the LiteRT interpreter.
#
# Each graph takes a 12.06 s mono chunk (531968 samples) reflect-padded by 1024 on both sides ([1, 534016]) and returns the
# real and imaginary STFT of 3 sources ([1, 3, 1025, 1040] each, n_fft 2048, hop 512, periodic Hann). Each graph supplies one
# stem: dialogue = source 2 of the dialogue graph, effects = source 1 of the effects graph, music = source 0 of the music graph.
#
# tf2onnx 1.17 does not read three things these newer LiteRT files use, so this script fixes them in the installed tf2onnx first:
#   - op codes stored only in BuiltinCode (it reads DeprecatedBuiltinCode, so DEQUANTIZE came out as ADD),
#   - ADD without a fused_activation_function option,
#   - weights stored after the flatbuffer (buffer offset and size) instead of inside it.
# After converting: Resize's deprecated tf_half_pixel_for_nn becomes asymmetric (the same for these whole-number upscales),
# the inputs and outputs get plain names (mix, real, imag) and the weights that are exact in float16 (the network's
# weights, float16 in the LiteRT file) are stored as float16: nothing changes.
#
# python3 tools/npu/tiger_export.py in.tflite out.onnx
import sys, os, subprocess, importlib.util, numpy as np

PATCHES = {
    'tflite_utils.py': [
        ("        code = lookup_enum(op_code.DeprecatedBuiltinCode(), 'BuiltinOperator')",
         "        code = lookup_enum(max(op_code.DeprecatedBuiltinCode(), op_code.BuiltinCode()), 'BuiltinOperator')"),
        ("    model = Model.GetRootAsModel(buf, 0)",
         "    global _RAW\n    _RAW = buf\n    model = Model.GetRootAsModel(buf, 0)"),
        ("""        if not buf.DataIsNone() and tensor.Buffer() > 0:
            # For const values we use TF to decode the binary data from the buffer
            t = tensor_pb2.TensorProto()
            t.tensor_content = buf.DataAsNumpy().tobytes()""",
         """        ext = buf.DataIsNone() and tensor.Buffer() > 0 and buf.Size() > 0 and buf.Offset() > 1
        if (not buf.DataIsNone() or ext) and tensor.Buffer() > 0:
            # For const values we use TF to decode the binary data from the buffer
            t = tensor_pb2.TensorProto()
            t.tensor_content = bytes(_RAW[buf.Offset():buf.Offset() + buf.Size()]) if ext else buf.DataAsNumpy().tobytes()"""),
    ],
    'tflite_handlers/tfl_math.py': [
        ("""    activation_fn = node.attr['fused_activation_function'].s
    del node.attr['fused_activation_function']""",
         """    if 'fused_activation_function' not in node.attr: return
    activation_fn = node.attr['fused_activation_function'].s
    del node.attr['fused_activation_function']"""),
    ],
    'graph_matcher.py': [
        ("        if op.type in pattern.op_type_set:", "        if op is None: return False\n        if op.type in pattern.op_type_set:"),
    ],
}


def patch_tf2onnx():
    root = os.path.dirname(importlib.util.find_spec('tf2onnx').origin)
    for rel, reps in PATCHES.items():
        p = os.path.join(root, rel); s = open(p).read()
        for old, new in reps:
            if new in s: continue
            assert s.count(old) == 1, 'tf2onnx changed: cannot patch ' + rel
            s = s.replace(old, new)
        open(p, 'w').write(s)


def tidy(src, dst):
    import onnx
    from onnx import helper, numpy_helper, TensorProto
    m = onnx.load(src); g = m.graph
    for n in g.node:
        if n.op_type == 'Resize':
            for a in n.attribute:
                if a.name == 'coordinate_transformation_mode' and a.s == b'tf_half_pixel_for_nn': a.s = b'asymmetric'
    ren = {g.input[0].name: 'mix', g.output[0].name: 'real', g.output[1].name: 'imag'}
    for n in g.node:
        for i, x in enumerate(n.input):
            if x in ren: n.input[i] = ren[x]
        for i, x in enumerate(n.output):
            if x in ren: n.output[i] = ren[x]
    for v in list(g.input) + list(g.output): v.name = ren.get(v.name, v.name)
    new_init, casts = [], []
    for t in g.initializer:
        a = numpy_helper.to_array(t)
        if a.dtype == np.float32 and a.size >= 256 and np.array_equal(a.astype(np.float16).astype(np.float32), a):   # exact in float16 only
            new_init.append(numpy_helper.from_array(a.astype(np.float16), t.name + '_f16'))
            casts.append(helper.make_node('Cast', [t.name + '_f16'], [t.name], to=TensorProto.FLOAT))
        else: new_init.append(t)
    del g.initializer[:]; g.initializer.extend(new_init)
    old = list(g.node); del g.node[:]; g.node.extend(casts + old)
    onnx.checker.check_model(m); onnx.save(m, dst)


if __name__ == '__main__':
    src, dst = sys.argv[1], sys.argv[2]
    patch_tf2onnx()
    raw = dst + '.raw.onnx'
    subprocess.run([sys.executable, '-m', 'tf2onnx.convert', '--tflite', src, '--output', raw, '--opset', '17'], check=True)
    tidy(raw, dst); os.remove(raw)
    from ai_edge_litert.interpreter import Interpreter
    import onnxruntime as ort
    x = (np.random.default_rng(1).standard_normal(534016) * 0.1).astype(np.float32)[None]
    it = Interpreter(model_path=src); it.allocate_tensors(); it.set_tensor(it.get_input_details()[0]['index'], x); it.invoke()
    ref = [it.get_tensor(o['index']) for o in sorted(it.get_output_details(), key=lambda o: o['index'])]
    y = ort.InferenceSession(dst, providers=['CPUExecutionProvider']).run(['real', 'imag'], {'mix': x})
    for a, b in zip(ref, y):
        err = np.sqrt(np.mean((a - b) ** 2) / np.mean(a ** 2)); print(dst, 'rel rms err vs LiteRT %.2e' % err); assert err < 1e-4
