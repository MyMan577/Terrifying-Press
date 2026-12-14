# Folds every 6-D Reshape->Pad->Pad chain whose pads only touch the last two dims into 4-D (leading dims merged).
import sys, onnx, numpy as np
from onnx import shape_inference, numpy_helper as nh
m=onnx.load(sys.argv[1]); g=m.graph
si=shape_inference.infer_shapes(m).graph
sh={v.name:[d.dim_value for d in v.type.tensor_type.shape.dim] for v in list(si.value_info)+list(si.input)}
init={t.name:t for t in g.initializer}
cons={}
for n in g.node:
    for i in n.input: cons.setdefault(i,[]).append(n)
k=0; outs=set()
for n in g.node:
    if n.op_type!="Reshape" or len(sh.get(n.output[0],[]))!=6: continue
    s=sh[n.output[0]]; lead=int(np.prod(s[:4]))
    nm=n.input[1]+f"_4d{k}"; g.initializer.append(nh.from_array(np.array([1,lead,s[4],s[5]],np.int64),nm)); n.input[1]=nm; outs.add(n.output[0])
    cur=n
    while True:
        nx=cons.get(cur.output[0],[])
        if len(nx)!=1 or nx[0].op_type!="Pad": break
        p=nx[0]; pads=nh.to_array(init[p.input[1]]); assert len(pads)==12 and not any(pads[[0,1,2,3,6,7,8,9]]), pads
        pn=p.input[1]+f"_4d{k}"; g.initializer.append(nh.from_array(np.array([0,0,pads[4],pads[5],0,0,pads[10],pads[11]],np.int64),pn)); p.input[1]=pn
        outs.add(p.output[0]); cur=p
    nxt=cons.get(cur.output[0],[]); assert all(c.op_type=="Reshape" for c in nxt), [c.op_type for c in nxt]
    k+=1
for vi in list(g.value_info):
    if vi.name in outs: g.value_info.remove(vi)
onnx.save(m,sys.argv[2]); print("6d chains fixed",k)
