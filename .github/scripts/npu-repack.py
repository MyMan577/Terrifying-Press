# Adds max_size (the context's spill-fill buffer size, read with Qualcomm's qnn-context-binary-utility) to every main EPContext node
# of ready-made NPU files packed before assemble.py wrote it. With it ONNX Runtime 1.22 registers the contexts as one group sharing
# one spill-fill buffer; without it each context gets its own, and BS-RoFormer ViperX's eight (585 MB each) failed to load on the
# phone (QNN error 4000). Usage: npu-repack.py <in.onnx> <out.onnx>
import sys, json, subprocess, onnx
from onnx import helper
m = onnx.load(sys.argv[1])
for n in m.graph.node:
    if n.op_type != 'EPContext' or not any(a.name == 'main_context' and a.i == 1 for a in n.attribute): continue
    if any(a.name == 'max_size' for a in n.attribute): continue
    b = [a.s for a in n.attribute if a.name == 'ep_cache_context'][0]
    open('ctx.bin', 'wb').write(b)
    subprocess.run(['qnn-context-binary-utility', '--context_binary', 'ctx.bin', '--json_file', 'ctx.json'], check=True, capture_output=True)
    size = max(int(g['info']['graphBlobInfo'][0]['info']['spillFillBufferSize']) for g in json.load(open('ctx.json'))['info']['graphs'])
    n.attribute.append(helper.make_attribute('max_size', size))
    print(n.name, 'max_size', size)
onnx.save(m, sys.argv[2])
