import sys,glob,numpy as np
from PIL import Image
d=sys.argv[1]; L=lambda n: np.asarray(Image.open(n).convert('RGB')).astype(int)
for f in sorted(glob.glob(d+'/glass-*-blur.png')):
    if not f.endswith('-blur.png'): continue
    a=L(f); k=f[:-9]; out=[]
    for v in ('again','sat','none'):
        try: b=L(k+'-'+v+'.png')
        except Exception as e: out.append(v+' ?'); continue
        x=np.abs(a-b).max(2); ys,xs=np.nonzero(x>2); out.append('%s largest %d, dots over 2: %d%s'%(v,x.max(),(x>2).sum(),' rows %d-%d'%(ys.min(),ys.max()) if len(ys) else ''))
    print('GLASSCMP',k.split('glass-')[1],' | '.join(out))
