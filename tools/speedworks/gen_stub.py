import re,sys
src=open(sys.argv[1]).read()
def method(s,sig):
    i=s.index(sig); j=s.index('{',i); d=0
    for k in range(j,len(s)):
        if s[k]=='{': d+=1
        elif s[k]=='}':
            d-=1
            if d==0: return s[s.rfind('\n',0,i)+1:k+1]
head=src[src.index('final class SpleeterNative'):src.index('static void fft(')]
out="package com.pressplay.media;\nimport java.io.*;import java.nio.*;\n"+head+method(src,'static void fft(')+"\n"+method(src,'static void wavHeader(')+"\n"+method(src,'static void putSample(')+"\n}\n"
open(sys.argv[2],'w').write(out)
