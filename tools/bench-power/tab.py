import re,json,glob
from statistics import median
R={}
for f in glob.glob('/tmp/logs/last/*.txt'):
    for l in open(f,errors='replace'):
        m=re.match(r'^ROW (\S+)\s+(\S+)\s+(\{.*\})',l)
        if m: R.setdefault(m[2],{}).setdefault(m[1],[]).append(json.loads(m[3]))
print("per frame ms: chip | graphics cpu | page process | frames/s  (old new)")
for s in sorted(R):
    print(s.ljust(24),' | '.join('  '.join('%.1f'%median([(r[k]/max(r['mainFrames'],1) if k!='mainFrames' else r[k]) for r in R[s][t]]) for t in ('old','new') if t in R[s]) for k in ('chip','gcpu','renderer','mainFrames')))
