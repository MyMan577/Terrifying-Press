import sys,glob,json,numpy as np
from PIL import Image
d=sys.argv[1]; L=lambda n: np.asarray(Image.open(n).convert('RGB')).astype(int)
for j in sorted(glob.glob(d+'/glass-*.json')):
    k=j[:-5]; l,t,r,b=json.load(open(j)); c=lambda v: L(k+'-'+v+'.png')[t:b,l:r]; out=[]
    for a,v in (('blur','again'),('blur','sat'),('blur','none'),('noglow','noneglow')):
        x=np.abs(c(a)-c(v)).max(2); ys,xs=np.nonzero(x>1); out.append('%s-%s largest %d, over 1: %.2f%%, over 3: %.2f%%%s'%(a,v,x.max(),(x>1).mean()*100,(x>3).mean()*100,' rows %d-%d'%(ys.min(),ys.max()) if len(ys) else ''))
    print('GLASSCMP',k.split('glass-')[1],'|',' | '.join(out))
