import sys, os, numpy as np
from PIL import Image
out, n = sys.argv[1], int(sys.argv[2]); os.makedirs(out, exist_ok=True)
rng = np.random.default_rng(7)
def photo(w, h):
    a = np.zeros((h, w, 3), np.float32)
    for o, amp in ((4, 70), (12, 45), (40, 28), (140, 16), (500, 9)):
        s = rng.normal(0, amp, (max(2, h * o // max(w, h)), max(2, w * o // max(w, h)), 3)).astype(np.float32)
        a += np.stack([np.asarray(Image.fromarray(s[..., c]).resize((w, h), Image.BICUBIC)) for c in range(3)], -1)
    return Image.fromarray(np.clip(a + 120, 0, 255).astype(np.uint8))
# a phone library's mix: store covers, hi-res covers, video thumbnails, a few PNGs
kinds = [(600, 600), (1000, 1000), (1400, 1400), (3000, 3000), (1280, 720), (1920, 1080), (3000, 3000), (1400, 1400), (640, 640), (3000, 3000)]
if len(sys.argv) > 3: kinds = [(250, 250), (240, 135), (200, 200), (260, 260), (160, 90), (256, 256)]   # small covers
from PIL import ImageFilter
def bars(sq, w, h, blurred):
    s = sq.resize((h, h), Image.BICUBIC)
    bg = sq.resize((w, w), Image.BICUBIC).crop((0, (w - h) // 2, w, (w + h) // 2)).filter(ImageFilter.GaussianBlur(w // 30)) if blurred else Image.new('RGB', (w, h), (12, 12, 14))
    bg.paste(s, ((w - h) // 2, 0)); return bg
base = {}
for i in range(n):
    k = kinds[i % len(kinds)]
    if (k, i % 3) not in base: base[(k, i % 3)] = photo(*k)
    im = base[(k, i % 3)].rotate(0)
    if k[0] > k[1] and i % 4 < 3: im = bars(im, k[0], k[1], i % 4 == 1)   # square covers padded out to a wide picture; im.putpixel((0, 0), (i % 256, 0, 0))
    im.save(f'{out}/{i}.jpg', quality=92)   # the app saves every cover as .jpg
print(n, 'covers', sum(os.path.getsize(f'{out}/{f}') for f in os.listdir(out)) // 1000000, 'MB')
