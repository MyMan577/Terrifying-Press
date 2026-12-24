import sys,glob,numpy as np
from PIL import Image
d=sys.argv[1]
for f in sorted(glob.glob(d+'/old-glow-*.png')):
    a,b=[np.asarray(Image.open(x).convert('RGB')).astype(int) for x in (f,f.replace('/old-','/new-'))]; x=np.abs(a-b).max(2); ys,xs=np.nonzero(x>3)
    print('GLOWCMP',f.split('glow-')[1],'largest %d of 255, over 2: %.2f%%, over 4: %.2f%%'%(x.max(),(x>2).mean()*100,(x>4).mean()*100),'box %d,%d-%d,%d'%(xs.min(),ys.min(),xs.max(),ys.max()) if len(ys) else '')
