# Demucs frequency-branch DConv: Transpose(0,2,1,3) -> Reshape[F,C,T] -> {1-D convs, GroupNorm(1) as Reshape/InstanceNorm/Reshape,
# Gelu, GLU, residual} -> Reshape[1,F,C,T] -> Transpose(0,2,1,3). Rewritten to run on [1,C,F,T] (batch 1): Conv1d k -> Conv2d 1xk,
# GroupNorm(1) per row -> mean/var over axes (1,3). Same maths.
import sys, onnx, numpy as np
from onnx import shape_inference, numpy_helper as nh, helper
m=onnx.load(sys.argv[1]); g=m.graph
si=shape_inference.infer_shapes(m).graph
sh={v.name:[d.dim_value for d in v.type.tensor_type.shape.dim] for v in list(si.value_info)+list(si.input)}
init={t.name:t for t in g.initializer}
prod={o:n for n in g.node for o in n.output}
cons={}
for n in g.node:
    for i in n.input: cons.setdefault(i,[]).append(n)
def attr(n,k,d=None):
    for a in n.attribute:
        if a.name==k: return helper.get_attribute_value(a)
    return d
def perm(n): return list(attr(n,"perm",[]))
newinit=[]; c=[0]
def const(arr,base):
    c[0]+=1; nm=f"{base}_ub{c[0]}"; newinit.append(nh.from_array(np.array(arr),nm)); return nm
regions=0; remove=set(); addnodes={}   # addnodes: id(anchor node) -> list of new nodes inserted in its place
for t1 in g.node:
    if t1.op_type!="Transpose" or perm(t1)!=[0,2,1,3]: continue
    r1=cons.get(t1.output[0],[])
    if len(r1)!=1 or r1[0].op_type!="Reshape" or len(sh.get(r1[0].output[0],[]))!=3: continue
    r1=r1[0]; F,C,T=sh[r1.output[0]]
    # walk the region forward until Reshape->Transpose back to 4-D
    region=[]; frontier=[r1.output[0]]; endT=None; ok=True; seen=set()
    while frontier:
        x=frontier.pop()
        for n in cons.get(x,[]):
            if id(n) in seen: continue
            if n.op_type=="Reshape" and len(sh.get(n.output[0],[]))==4:
                t2=cons.get(n.output[0],[])
                if len(t2)==1 and t2[0].op_type=="Transpose" and perm(t2[0])==[0,2,1,3]:
                    endT=(n,t2[0]); seen.add(id(n)); continue
            seen.add(id(n)); region.append(n); frontier.extend(n.output)
    if endT is None: continue
    rename={r1.output[0]: t1.input[0]}            # 3-D name -> 4-D name
    out=[]; skip=set(); bad=False
    def nm(x): return rename.get(x,x)
    for n in [n for n in g.node if id(n) in seen and n is not endT[0]]:
        if id(n) in skip: continue
        if n.op_type=="Conv":
            w=nh.to_array(init[n.input[1]]); k=w.shape[2]
            d=attr(n,"dilations",[1])[0]; p=attr(n,"pads",[0,0]); s=attr(n,"strides",[1])[0]; grp=attr(n,"group",1)
            if s!=1: bad=True; break
            ins=[nm(n.input[0]), const(w.reshape(w.shape[0],w.shape[1],1,k),n.name+"_w")]+([n.input[2]] if len(n.input)>2 and n.input[2] else [])
            out.append(helper.make_node("Conv",ins,[n.output[0]],name=n.name+"_2d",group=grp,kernel_shape=[1,k],dilations=[1,d],pads=[0,p[0],0,p[1]],strides=[1,1]))
            rename[n.output[0]]=n.output[0]
        elif n.op_type=="Reshape" and sh.get(n.output[0],[None,None])[1]==1 and cons.get(n.output[0],[None])[0] is not None and cons[n.output[0]][0].op_type=="InstanceNormalization":
            inn=cons[n.output[0]][0]; r3=cons[inn.output[0]][0]
            eps=attr(inn,"epsilon",1e-5); sc=float(nh.to_array(init[inn.input[1]]).ravel()[0]); bi=float(nh.to_array(init[inn.input[2]]).ravel()[0])
            x=nm(n.input[0]); b=n.name+"_gn"; a3=const(np.array([3],np.int64),b+"_a3"); a1=const(np.array([1],np.int64),b+"_a1")
            mu=b+"_mu"; xc=b+"_xc"; sq=b+"_sq"; var=b+"_var"; ve=b+"_ve"; sd=b+"_sd"; y=b+"_y"; y2=b+"_y2"
            out+= [helper.make_node("ReduceMean",[x,a3],[mu+"0"],keepdims=1), helper.make_node("ReduceMean",[mu+"0",a1],[mu],keepdims=1),
                   helper.make_node("Sub",[x,mu],[xc]), helper.make_node("Mul",[xc,xc],[sq]),
                   helper.make_node("ReduceMean",[sq,a3],[var+"0"],keepdims=1), helper.make_node("ReduceMean",[var+"0",a1],[var],keepdims=1),
                   helper.make_node("Add",[var,const(np.array(eps,np.float32),b+"_eps")],[ve]), helper.make_node("Sqrt",[ve],[sd]),
                   helper.make_node("Div",[xc,sd],[y]), helper.make_node("Mul",[y,const(np.array(sc,np.float32),b+"_s")],[y2]),
                   helper.make_node("Add",[y2,const(np.array(bi,np.float32),b+"_b")],[r3.output[0]])]
            skip.update([id(inn),id(r3)])
        elif n.op_type=="ReduceMean":
            axes=list(attr(n,"axes",[]) or (nh.to_array(init[n.input[1]]).tolist() if len(n.input)>1 and n.input[1] in init else []))
            AX={0:2,1:1,2:3}                                   # [F,C,T] -> [1,C,F,T]
            if not axes or any(a not in AX for a in axes) or attr(n,"keepdims",1)!=1: bad=True; print("rm",axes); break
            nn=helper.make_node("ReduceMean",[nm(n.input[0])],list(n.output),name=n.name+"_4d",keepdims=1,axes=[AX[a] for a in axes])
            out.append(nn)
        elif n.op_type in ("Gelu","Sigmoid","Mul","Add","Sub","Div","Split","Pow","Sqrt","Erf","Relu","Tanh"):
            ins=[]
            for i in n.input:
                if i in init and len(init[i].dims)==3:            # per-channel constant [1,C,1] -> [1,C,1,1]
                    a=nh.to_array(init[i])
                    if a.shape[0]!=1 or a.shape[2]!=1: bad=True; break
                    ins.append(const(a.reshape(1,a.shape[1],1,1),i))
                else: ins.append(nm(i))
            if bad: break
            nn=helper.make_node(n.op_type,ins,list(n.output),name=n.name+"_4d")
            nn.attribute.extend(n.attribute)
            if n.op_type=="Split" and attr(n,"axis",0)!=1: bad=True; break
            out.append(nn)
        else: bad=True; print("unhandled",n.op_type,n.name); break
    if bad: continue
    rs,t2=endT
    out.append(helper.make_node("Identity",[nm(rs.input[0])],[t2.output[0]],name=t2.name+"_id"))
    addnodes[id(t1)]=out
    remove.update(seen); remove.update([id(t1),id(r1),id(rs),id(t2)]); regions+=1
nodes=[]
for n in g.node:
    if id(n) in addnodes: nodes.extend(addnodes[id(n)])
    elif id(n) not in remove: nodes.append(n)
del g.node[:]; g.node.extend(nodes); g.initializer.extend(newinit)
del g.value_info[:]
onnx.save(m,sys.argv[2]); print("regions rewritten",regions)
