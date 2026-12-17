# Prints what Qualcomm's qnn-context-binary-utility reports for every NPU piece of the given ready-made files
# (graph names, sizes, spill-fill / VTCM / memory figures), so two models can be compared.
import sys, json, subprocess, onnx
def walk(o, path, out):
    if isinstance(o, dict):
        for k, v in o.items():
            if k in ('graphInputs', 'graphOutputs', 'tensors'): out.append((path + '.' + k, 'count=%d' % len(v))); continue
            walk(v, path + '.' + k, out)
    elif isinstance(o, list):
        if len(o) > 20: out.append((path, 'list len %d' % len(o))); return
        for i, v in enumerate(o): walk(v, '%s[%d]' % (path, i), out)
    else: out.append((path, o))
for f in sys.argv[1:]:
    m = onnx.load(f)
    print('#####', f)
    for n in m.graph.node:
        if n.op_type != 'EPContext': continue
        bs = [a.s for a in n.attribute if a.name == 'ep_cache_context']
        if not bs: print('==', n.name, 'graph in an earlier context'); continue
        b = bs[0]
        bn = n.name + '.bin'; open(bn, 'wb').write(b)
        r = subprocess.run(['qnn-context-binary-utility', '--context_binary', bn, '--json_file', bn + '.json'], capture_output=True, text=True)
        print('==', n.name, len(b), 'bytes, rc', r.returncode, r.stderr[-400:])
        if r.returncode: continue
        out = []; walk(json.load(open(bn + '.json')), '', out)
        for p, v in out: print('  ', p, '=', v)
