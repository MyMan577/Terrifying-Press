import sys,io,base64
from PIL import Image
ims=[Image.open(f).convert('RGB') for f in sys.argv[2:]]; w,h=ims[0].size; W,H=w//3,h//3; o=Image.new('RGB',(W*len(ims),H))
for k,i in enumerate(ims): o.paste(i.resize((W,H)),(k*W,0))
f=io.BytesIO(); o.save(f,'JPEG',quality=55); print('SHOT',sys.argv[1],base64.b64encode(f.getvalue()).decode())
