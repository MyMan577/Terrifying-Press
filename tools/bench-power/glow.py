import sys,glob,json,numpy as np
from PIL import Image
d=sys.argv[1]
for f in sorted(glob.glob(d+'/old-glow-*.png')):
    a,b=[np.asarray(Image.open(x).convert('RGB')).astype(int) for x in (f,f.replace('/old-','/new-'))]; x=np.abs(a-b).max(2)
    l,t,r,bt,rnd=json.load(open(f[:-3]+'json')); yy,xx=np.mgrid[:x.shape[0],:x.shape[1]]
    cov=((xx-(l+r)/2)**2+(yy-(t+bt)/2)**2<((r-l)/2)**2) if rnd else ((xx>=l)&(xx<=r)&(yy>=t)&(yy<=bt)); y=np.where(cov,0,x); ys,xs=np.nonzero(y>2)
    print('GLOWCMP',f.split('glow-')[1],rnd,'outside the cover: largest %d of 255, over 2: %.2f%%, over 4: %.2f%%'%(y.max(),(y>2).mean()*100,(y>4).mean()*100),'box %d,%d-%d,%d'%(xs.min(),ys.min(),xs.max(),ys.max()) if len(ys) else '')
