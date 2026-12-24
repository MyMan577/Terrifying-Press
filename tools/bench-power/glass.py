import sys,glob,json,numpy as np
from PIL import Image
d=sys.argv[1]; L=lambda n: np.asarray(Image.open(n).convert('RGB')).astype(int)
for j in sorted(glob.glob(d+'/glass-*.json')):
    k=j[:-5]; l,t,r,b=json.load(open(j)); c=lambda v: L(k+'-'+v+'.png')[t:b,l:r]
    x=np.abs(c('now')-c('frosted')).max(2); ys,xs=np.nonzero(x>2)
    print('GLASSCMP',k.split('glass-')[1].ljust(20),'largest %d of 255, over 2: %.2f%%, over 4: %.2f%%%s'%(x.max(),(x>2).mean()*100,(x>4).mean()*100,' rows %d-%d of %d'%(ys.min(),ys.max(),b-t) if len(ys) else ''))
