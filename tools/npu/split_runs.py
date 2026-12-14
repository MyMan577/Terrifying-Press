# Cuts a model into NPU pieces: at CPU-only ops (LSTM, which stay on the CPU), and with a third argument N also into about N
# equal pieces by graph order (big graphs compile far faster in pieces). Tensors crossing a cut (skip connections too) become
# piece inputs/outputs, renamed b0, b1, ... so the NPU graphs keep their names. Usage: split_runs.py <in.onnx> <base> [N]
import sys, json, onnx
from onnx.utils import Extractor
src, base = sys.argv[1], sys.argv[2]; CPU={"LSTM"}; PARTS=int(sys.argv[3]) if len(sys.argv)>3 else 1
m=onnx.shape_inference.infer_shapes(onnx.load(src)); g=m.graph
init={t.name for t in g.initializer}
runs=[[]]; cpu=[]; per=max(1,-(-len(g.node)//PARTS))
for n in g.node:                              # nodes are stored in topological order
    if n.op_type in CPU: cpu.append(n); runs.append([])
    else:
        if PARTS>1 and len(runs[-1])>=per: runs.append([])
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
        if i and i in owner and (n.op_type in CPU or owner[i]!=owner.get(n.output[0],-1)): cross.add(i)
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
m=onnx.load(base+"_renamed.onnx"); g=m.graph; e=Extractor(m)
plan=[]
# rebuild runs on renamed graph
runs=[[]]; order=[]
for n in g.node:
    if n.op_type in CPU: order.append(("cpu",n.name)); runs.append([])
    else:
        if PARTS>1 and len(runs[-1])>=per: runs.append([])
        if not runs[-1]: order.append(("npu",len(runs)-1))
        runs[-1].append(n)
for k,r in enumerate(runs):
    if not r: continue
    made={o for n in r for o in n.output}
    ins=sorted({i for n in r for i in n.input if i and i not in made and i not in init})
    later={i for n in g.node if n not in r for i in n.input}|{o.name for o in g.output}
    outs=sorted({o for o in made if o in later})
    sub=e.extract_model(ins,outs); onnx.save(sub,f"{base}_r{k}.onnx")
    plan.append({"run":k,"ins":ins,"outs":outs,"nodes":len(r)})
json.dump({"order":order,"runs":plan},open(base+"_plan.json","w"),indent=0)
print(len(plan),"NPU runs,",len(cpu),"CPU ops; run sizes",[p["nodes"] for p in plan])
