import sys, glob, os, numpy as np
from PIL import Image
d = sys.argv[1]
for a in sorted(glob.glob(d + '/old-*.png')):
    b = a.replace('/old-', '/new-')
    if not os.path.exists(b): print('SAME', os.path.basename(a), 'no pair'); continue
    x, y = (np.asarray(Image.open(f).convert('RGB')).astype(int) for f in (a, b))
    if x.shape != y.shape: print('SAME', os.path.basename(a), 'sizes', x.shape, y.shape); continue
    m = np.abs(x - y).max(-1); q = np.argwhere(m > 6)
    print('SAME', os.path.basename(a)[4:], 'dots that differ', len(q), 'of', m.size, 'largest', m.max(), 'box (top left bottom right)', (q.min(0).tolist() + q.max(0).tolist()) if len(q) else '')
