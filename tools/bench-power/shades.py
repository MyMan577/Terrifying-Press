import sys,glob,numpy as np
from PIL import Image
d=sys.argv[1]
for a in sorted(glob.glob(d+'/shades-chip-*.png')):
    x=np.asarray(Image.open(a).convert('RGB')).astype(int); y=np.asarray(Image.open(a.replace('-chip-','-plain-')).convert('RGB')).astype(int)
    e=np.abs(x-y).max(2); print('SHADES',a.split('chip-')[1][:-4].ljust(10),'dots that differ %5.1f%%'%((e>8).mean()*100),'mean color chip',x.reshape(-1,3).mean(0).round(1),'plain',y.reshape(-1,3).mean(0).round(1),'colors',len(np.unique(x.reshape(-1,3),axis=0)),len(np.unique(y.reshape(-1,3),axis=0)))
