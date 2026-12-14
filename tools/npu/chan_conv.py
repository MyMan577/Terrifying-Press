import sys, onnx, numpy as np
from onnx import shape_inference, numpy_helper as nh, helper
m=onnx.load(sys.argv[1]); g=m.graph
si=shape_inference.infer_shapes(m).graph
sh={v.name:[d.dim_value for d in v.type.tensor_type.shape.dim] for v in list(si.value_info)+list(si.input)}
init={t.name:t for t in g.initializer}; k=0; out=[]
for n in g.node:
    if n.op_type in ('Mul','Add','Sub','Div'):
        hit=None
        for j,i in enumerate(n.input):
            o=n.input[1-j]
            if i in init and len(init[i].dims)==2 and init[i].dims[1]==1 and len(sh.get(o,[]))==3 and sh[o][1]==init[i].dims[0]:
                if j==1 or n.op_type in ('Mul','Add'): hit=(i,o)
        if hit:
            c,x=hit; v=nh.to_array(init[c]).reshape(-1).astype(np.float32); C=v.size
            if n.op_type=='Mul': w,b=v,None
            elif n.op_type=='Div': w,b=1.0/v,None
            elif n.op_type=='Add': w,b=np.ones(C,np.float32),v
            else: w,b=np.ones(C,np.float32),-v
            wn=n.name+'_dw_w'; g.initializer.append(nh.from_array(w.reshape(C,1,1),wn)); ins=[x,wn]
            if b is not None: bn=n.name+'_dw_b'; g.initializer.append(nh.from_array(b,bn)); ins.append(bn)
            out.append(helper.make_node('Conv',ins,list(n.output),name=n.name+'_dw',group=C,kernel_shape=[1])); k+=1; continue
    out.append(n)
del g.node[:]; g.node.extend(out); onnx.save(m,sys.argv[2]); print('as conv',k)
