import sys, os
from PIL import Image, ImageChops
d = sys.argv[1]
for name in ['home', 'playlists', 'library', 'settings', 'layout']:
    a, b = Image.open(f'{d}/old-{name}.png').convert('RGB'), Image.open(f'{d}/new-{name}.png').convert('RGB')
    if a.size != b.size: print('DIFF', name, 'sizes', a.size, b.size); continue
    x = ImageChops.difference(a, b).convert('L').point(lambda v: 255 if v > 24 else 0)
    n = sum(x.histogram()[255:]); box = x.getbbox()
    print('DIFF', name, f'{100 * n / (a.size[0] * a.size[1]):.3f}% of pixels differ', 'where', box)
import difflib, re
a = re.sub(r'>\s*<', '>\n<', open(f'{d}/old-home.html').read()).split('\n'); b = re.sub(r'>\s*<', '>\n<', open(f'{d}/new-home.html').read()).split('\n')
dl = [l for l in difflib.unified_diff(a, b, lineterm='', n=0) if not l.startswith('@@')]
print('HOMEDOM', len(a), len(b), 'lines;', len(dl), 'diff lines'); print('\n'.join(x[:300] for x in dl[:40]))
for nm in ['lib1', 'lib2']:
    a = re.sub(r'>\s*<', '>\n<', open(f'{d}/old-{nm}.html').read()).split('\n'); b = re.sub(r'>\s*<', '>\n<', open(f'{d}/new-{nm}.html').read()).split('\n')
    dl = [l for l in difflib.unified_diff(a, b, lineterm='', n=0) if not l.startswith('@@')]
    print('LIBDOM', nm, len(a), len(b), 'lines;', len(dl), 'diff lines'); print('\n'.join(x[:300] for x in dl[:20]))
