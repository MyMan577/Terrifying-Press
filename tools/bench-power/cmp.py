import sys,glob,base64,io
from PIL import Image, ImageChops
import numpy as np
for a in sorted(glob.glob(sys.argv[1]+'/*-rest.png')):
    b=a.replace('-rest.png','-all.png'); x=Image.open(a).convert('RGB'); y=Image.open(b).convert('RGB'); d=np.asarray(ImageChops.difference(x,y)).max(2)
    ys,xs=np.where(d>3); print('CMP',a.split('/')[-1].ljust(34),'most',d.max(),'dots over 1:',int((d>1).sum()),'over 3:',int((d>3).sum()),'of',d.size,'where',(int(xs.min()),int(ys.min()),int(xs.max()),int(ys.max())) if len(xs) else '')
    if d.max()>3 and 'ql' in a:
        for t,i in (('rest',x),('all',y)):
            o=io.BytesIO(); i.resize((i.width//2,i.height//2)).save(o,'JPEG',quality=60); print('SHOT',a.split('/')[-1][:-9]+t,base64.b64encode(o.getvalue()).decode())
