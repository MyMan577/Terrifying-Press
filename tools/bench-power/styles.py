import sys,glob,io,base64,numpy as np
from PIL import Image
d,m=sys.argv[1:3]; ims=[]
for v in ('bars','blocks','pulse','wave','scope','off'):
    try: a,b=[Image.open('%s/%s-%s-%s.png'%(d,t,m,v)).convert('RGB') for t in ('old','new')]
    except Exception as e: print('missing',v,e); continue
    x=np.abs(np.asarray(a).astype(int)-np.asarray(b).astype(int)).max(2); ys,xs=np.nonzero(x>24)
    print('STYLE',m.ljust(8),v.ljust(7),'largest %d, over 8: %.3f%%, over 24: %.3f%%%s'%(x.max(),(x>8).mean()*100,(x>24).mean()*100,' box %d,%d-%d,%d'%(xs.min(),ys.min(),xs.max(),ys.max()) if len(ys) else ''))
    ims+=[a,b]
ims+=[Image.open(f).convert('RGB') for f in sorted(glob.glob(d+'/loss-%s-*.png'%m))]
w,h=ims[0].size; W,H=w//3,h//3; o=Image.new('RGB',(W*8,H*((len(ims)+7)//8)))
for k,i in enumerate(ims): o.paste(i.resize((W,H)),((k%8)*W,(k//8)*H))
f=io.BytesIO(); o.save(f,'JPEG',quality=55); print('SHOT styles-'+m,base64.b64encode(f.getvalue()).decode())
