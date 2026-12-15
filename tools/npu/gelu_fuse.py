import sys, onnx, numpy as np
from onnx import numpy_helper as nh, helper
src, dst = sys.argv[1], sys.argv[2]
m=onnx.load(src); g=m.graph
init={t.name:nh.to_array(t) for t in g.initializer}
prod={o:n for n in g.node for o in n.output}
cons={}
for n in g.node:
    for i in n.input: cons.setdefault(i,[]).append(n)
def sc(name, v): return name in init and init[name].size==1 and abs(float(init[name].ravel()[0])-v)<1e-4
def other(n, name): return [i for i in n.input if i!=name][0]
drop=set(); new=[]; cnt=0
for e in [n for n in g.node if n.op_type=="Erf"]:
    dv=prod[e.input[0]]
    if dv.op_type!="Div" or not sc(dv.input[1],1.41421356): continue
    x=dv.input[0]
    a=cons[e.output[0]]; 
    if len(a)!=1 or a[0].op_type!="Add" or not sc(other(a[0],e.output[0]),1.0): continue
    a=a[0]; m1=cons[a.output[0]]
    if len(m1)!=1 or m1[0].op_type!="Mul" or other(m1[0],a.output[0])!=x: continue
    m1=m1[0]; m2=cons.get(m1.output[0],[])
    if len(cons[dv.output[0]])!=1: continue
    if len(m2)==1 and m2[0].op_type=="Mul" and sc(other(m2[0],m1.output[0]),0.5):
        m2=m2[0]
        drop.update(id(n) for n in (dv,e,a,m1,m2))
        new.append((m2, [helper.make_node("Gelu",[x],[m2.output[0]],name=e.name+"_gelu")]))
    else:   # x * (1 + erf(x / sqrt 2)) with the 0.5 folded elsewhere (DrumSep): 2 * Gelu(x)
        two=e.name+"_two"; g.initializer.append(nh.from_array(np.array(2.0,np.float32),two)); init[two]=np.array(2.0,np.float32)
        drop.update(id(n) for n in (dv,e,a,m1))
        new.append((m1, [helper.make_node("Gelu",[x],[e.name+"_g"],name=e.name+"_gelu"), helper.make_node("Mul",[e.name+"_g",two],[m1.output[0]],name=e.name+"_gelu2")]))
    cnt+=1
nodes=[]
rep={id(a):b for a,b in new}
for n in g.node:
    if id(n) in rep: nodes.extend(rep[id(n)])
    elif id(n) not in drop: nodes.append(n)
del g.node[:]; g.node.extend(nodes)
for o in m.opset_import:
    if o.domain in ("","ai.onnx"): o.version=max(o.version,20)
onnx.save(m,dst); print("fused", cnt, "of", sum(1 for n in nodes if n.op_type=="Erf")+cnt)
