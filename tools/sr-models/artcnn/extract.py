#!/usr/bin/env python3
"""Reads the ArtCNN C4 models (ONNX, from github.com/Artoriuz/ArtCNN, folder ONNX/) into weights.json for
tools/build_sr_models.py, so the build itself needs only NumPy. Needs the onnx package to run.
Usage: python3 tools/sr-models/artcnn/extract.py path/to/ArtCNN/ONNX
"""
import base64, json, os, sys
import onnx
from onnx import numpy_helper

NAMES = ['ArtCNN_C4F16', 'ArtCNN_C4F32', 'ArtCNN_C4F32_DS']

def read(path):
    g = onnx.load(path).graph
    init = {t.name: numpy_helper.to_array(t) for t in g.initializer}
    convs = []
    for n in g.node:
        if n.op_type == 'Conv':
            w, b = init[n.input[1]], init[n.input[2]]
            convs.append({'shape': list(w.shape), 'w': base64.b64encode(w.astype('float32').tobytes()).decode(),
                          'b': base64.b64encode(b.astype('float32').tobytes()).decode()})
    ops = [n.op_type for n in g.node]
    # the C4 graph: conv0, conv1..conv5 (ReLU after 1-4), add conv0, conv6, DepthToSpace (DCR, 2), Clip
    assert ops == ['Conv', 'Conv', 'Relu', 'Conv', 'Relu', 'Conv', 'Relu', 'Conv', 'Relu', 'Conv', 'Add', 'Conv', 'DepthToSpace', 'Clip'], ops
    return convs

def main():
    src = sys.argv[1]
    out = {n: read(os.path.join(src, n + '.onnx')) for n in NAMES}
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'weights.json'), 'w') as f:
        json.dump(out, f, separators=(',', ':'))

if __name__ == '__main__':
    main()
