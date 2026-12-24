import re,json,glob
for f in sorted(glob.glob('/tmp/logs/last/*.txt')):
    if '/reg-' in f: continue
    for l in open(f,errors='replace'):
        m=re.match(r'^ROW (\S+)\s+(\S+)\s+(\{.*\})',l)
        if m:
            r=json.loads(m[3]); n=max(r['mainFrames'],1)
            print(m[2].ljust(26),'fps %3.0f'%r['mainFrames'],'| chip/frame %6.1f gcpu/frame %4.1f'%(r['chip']/n,r['gcpu']/n),'| main %4.0f script %3.0f style %3.0f layout %3.0f styles/s %3.0f layouts/s %3.0f page process %4.0f chip %5.0f'%(r['main'],r['script'],r['style'],r['layout'],r['styles'],r['layouts'],r['renderer'],r['chip']))
        elif re.match(r'^(LYRICS|FAIL|ERRORS|SCROLL)',l): print(l[:200].rstrip())
