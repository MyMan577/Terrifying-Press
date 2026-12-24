import sys, os
from PIL import Image, ImageChops
d = sys.argv[1]
for name in ['home', 'playlists', 'library', 'settings', 'layout']:
    a, b = Image.open(f'{d}/old-{name}.png').convert('RGB'), Image.open(f'{d}/new-{name}.png').convert('RGB')
    if a.size != b.size: print('DIFF', name, 'sizes', a.size, b.size); continue
    x = ImageChops.difference(a, b).convert('L').point(lambda v: 255 if v > 24 else 0)
    n = sum(x.histogram()[255:]); box = x.getbbox()
    print('DIFF', name, f'{100 * n / (a.size[0] * a.size[1]):.3f}% of pixels differ', 'where', box)
