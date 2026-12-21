# Cuts a model into NPU pieces: at CPU-only ops (LSTM, which stay on the CPU), and with a third argument N also into about N
# equal pieces by graph order (big graphs compile far faster in pieces). Tensors crossing a cut (skip connections too) become
# piece inputs/outputs, renamed b0, b1, ... so the NPU graphs keep their names. Usage: split_runs.py <in.onnx> <base> [N]
import sys, json, onnx
src, base = sys.argv[1], sys.argv[2]; CPU={"LSTM"}
import os, re
# CPU_NODES (a regex on node names): more nodes kept on the CPU, e.g. attention whose scores pass the 16-bit float range (DrumSep)
CPURE=re.compile(os.environ["CPU_NODES"]) if os.environ.get("CPU_NODES") else None
oncpu=lambda n: n.op_type in CPU or bool(CPURE and CPURE.search(n.name))
ARG=sys.argv[3] if len(sys.argv)>3 else "1"; BLOCK=ARG[1:] if ARG.startswith("@") else None; PARTS=1 if BLOCK else int(ARG)
m=onnx.shape_inference.infer_shapes(onnx.load(src)); g=m.graph
init={t.name for t in g.initializer}
def regroup(g, prefix):
    # "@prefix": three pieces - everything feeding the block, the block (the convex hull of the nodes named prefix*, so helper
    # nodes between them come along), everything after. Nodes are reordered so each piece is one stretch; returns the 2 cuts.
    nodes=list(g.node); prod={o:k for k,n in enumerate(nodes) for o in n.output}
    cons={}
    for k,n in enumerate(nodes):
        for i in n.input:
            if i in prod: cons.setdefault(prod[i],set()).add(k)
    seed={k for k,n in enumerate(nodes) if n.name.startswith(prefix)}
    def reach(start, nxt):
        seen=set(start); st=list(start)
        while st:
            for j in nxt(st.pop()):
                if j not in seen: seen.add(j); st.append(j)
        return seen
    up=lambda k: {prod[i] for i in nodes[k].input if i in prod}
    down=lambda k: cons.get(k,())
    hull=reach(seed,down)&reach(seed,up)
    pre=reach(hull,up)-hull
    order=[k for k in range(len(nodes)) if k in pre]+[k for k in range(len(nodes)) if k in hull]+[k for k in range(len(nodes)) if k not in pre and k not in hull]
    del g.node[:]; g.node.extend(nodes[k] for k in order)
    print(f"block {prefix}: {len(pre)} nodes before, {len(hull)} in it, {len(nodes)-len(pre)-len(hull)} after")
    return {len(pre), len(pre)+len(hull)}
# Cut points for PARTS: near each even split, where the fewest bytes cross (a big tensor crossing a cut becomes a graph input the
# NPU cannot tile into its 8 MB of on-chip memory, which fails the compile).
import numpy as np
sh={v.name:[d.dim_value for d in v.type.tensor_type.shape.dim] for v in list(g.value_info)+list(g.input)+list(g.output)}
N=len(g.node); idx={}; last={}
for k,n in enumerate(g.node):
    for o in n.output: idx[o]=k
    for i in n.input:
        if i: last[i]=k
cost=np.zeros(N+1)
for t,c in last.items():
    if t in init or t not in idx: continue
    b=4*int(np.prod(sh.get(t,[1<<20]) or [1]))
    cost[idx[t]+1:c+1]+=b                     # crosses every cut i with producer < i <= last consumer
CUTS=regroup(g, BLOCK) if BLOCK else set()
if BLOCK:                                     # positions changed: recompute the indices used below
    idx={o:k for k,n in enumerate(g.node) for o in n.output}
# SPLIT_BY=weights: even shares of weight bytes instead of node count (a RoFormer's mask heads hold half its weights in its last
# few nodes; by node count they all land in one piece, too big for the phone's NPU to map: BS-RoFormer SW's last piece, 364 MB)
wsz={t.name:t.raw_data and len(t.raw_data) or 4*int(np.prod(t.dims) if len(t.dims) else 1) for t in g.initializer}
cumw=np.cumsum([0]+[sum(wsz.get(i,0) for i in n.input) for n in g.node])
for j in range(1,PARTS):
    t=j*N//PARTS
    if os.environ.get("SPLIT_BY")=="weights": t=int(np.searchsorted(cumw, cumw[-1]*j/PARTS)); t=min(max(t,1),N-1)
    lo,hi=max(1,t-N//(PARTS*4)),min(N-1,t+N//(PARTS*4))
    c=min(range(lo,hi+1),key=lambda i:cost[i]); CUTS.add(c)
    print(f"cut {j}: node {c} of {N}, {cost[c]/1e6:.1f} MB crossing (even split would cross {cost[t]/1e6:.1f} MB)")
runs=[[]]; cpu=[]
for k,n in enumerate(g.node):                 # nodes are stored in topological order
    if oncpu(n): cpu.append(n); runs.append([])
    else:
        if k in CUTS and runs[-1]: runs.append([])
        runs[-1].append(n)
runs=[r for r in runs if r]
owner={}
for k,r in enumerate(runs):
    for n in r:
        for o in n.output: owner[o]=k
gouts={o.name for o in g.output}; gins={i.name for i in g.input}
cross=set()
for n in g.node:
    for i in n.input:
        if i and i in owner and (oncpu(n) or owner[i]!=owner.get(n.output[0],-1)): cross.add(i)
cross|= {i for n in cpu for i in n.input if i and i not in init}|{o for n in cpu for o in n.output if o}|gouts|gins
ren={t:f"b{k}" for k,t in enumerate(sorted(cross))}
for n in g.node:
    for j,i in enumerate(n.input):
        if i in ren: n.input[j]=ren[i]
    for j,o in enumerate(n.output):
        if o in ren: n.output[j]=ren[o]
for v in list(g.input)+list(g.output)+list(g.value_info):
    if v.name in ren: v.name=ren[v.name]
onnx.save(m,base+"_renamed.onnx")
m=onnx.load(base+"_renamed.onnx"); g=m.graph
plan=[]
# rebuild runs on renamed graph
runs=[[]]; order=[]
for k,n in enumerate(g.node):
    if oncpu(n): order.append(("cpu",n.name)); runs.append([])
    else:
        if k in CUTS and runs[-1]: runs.append([])
        if not runs[-1]: order.append(("npu",len(runs)-1))
        runs[-1].append(n)
# each run's nodes by position (non-CPU nodes fill the runs in order), and who reads each tensor: comparing nodes as protobufs
# ("n not in r") made this quadratic, and BandIt's 35k nodes ran for over half an hour on a runner
it=(kk for kk,n in enumerate(g.node) if not oncpu(n))
members=[{next(it) for _ in r} for r in runs]
used_by={}
for kk,n in enumerate(g.node):
    for i in n.input:
        if i: used_by.setdefault(i,set()).add(kk)
gout={o.name for o in g.output}
# a piece as its own model: its nodes (in order), the tensors it reads and gives (with their shapes), the weights it uses. Linear
# in the graph's size; onnx's Extractor took minutes per piece on BandIt with the pure-Python protobuf the converter's onnx pins.
vi={v.name:v for v in list(g.value_info)+list(g.input)+list(g.output)}
inits={t.name:t for t in g.initializer}
def extract(ks,ins,outs):
    nodes=[g.node[kk] for kk in ks]
    need={i for n in nodes for i in n.input if i in inits}
    inner={o for n in nodes for o in n.output}-set(outs)
    gr=onnx.helper.make_graph(nodes,g.name,[vi[i] for i in ins],[vi[o] for o in outs],[inits[t] for t in sorted(need)],
                              value_info=[vi[t] for t in sorted(inner) if t in vi])
    return onnx.helper.make_model(gr,opset_imports=m.opset_import,ir_version=m.ir_version,producer_name=m.producer_name)
for k,r in enumerate(runs):
    if not r: continue
    made={o for n in r for o in n.output}
    ins=sorted({i for n in r for i in n.input if i and i not in made and i not in init})
    later={i for i in made if used_by.get(i,set())-members[k]}|gout
    outs=sorted({o for o in made if o in later})
    sub=extract(sorted(members[k]),ins,outs); onnx.save(sub,f"{base}_r{k}.onnx")
    plan.append({"run":k,"ins":ins,"outs":outs,"nodes":len(r)})
json.dump({"order":order,"runs":plan},open(base+"_plan.json","w"),indent=0)
print(len(plan),"NPU runs,",len(cpu),"CPU ops; run sizes",[p["nodes"] for p in plan])
