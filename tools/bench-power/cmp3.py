import sys,re,json,glob
from statistics import median
d=sys.argv[1] if len(sys.argv)>1 else '/tmp/logs/last'
R={}
for f in glob.glob(d+'/*.txt'):
    if f.endswith('who.txt'): continue
    for l in open(f,errors='replace'):
        m=re.match(r'^ROW (\S+)\s+(\S+)\s+(\{.*\})',l)
        if m: R.setdefault(m[2],{}).setdefault(m[1],[]).append(json.loads(m[3]))
TAGS=sorted({t for s in R for t in R[s]},key=lambda t:['old','plain','new'].index(t))
K=['chip','gcpu','main','script','style','layout','renderer','gpu','mainFrames','rasterMs','rasters','commit','paints','styles']
print('state'.ljust(24),*[k.rjust(15) for k in K])
g=lambda s,t,k: ('%.0f'%median([r.get(k,0) for r in R[s][t]])) if t in R[s] else '-'
for s in sorted(R): print(s.ljust(24),*['>'.join(g(s,t,k) for t in TAGS).rjust(15) for k in K])
