# Packs NPU pieces into one ONNX model that ONNX Runtime 1.22 (QNN EP) loads as-is: one QNN context holds every piece's graph;
# the first EPContext node carries it (embed mode, main_context=1), the others name their graph in it (main_context=0).
# CPU-only ops (SCNet's LSTMs) stay ordinary nodes between them.
# Usage: assemble.py <model with piece boundary names> <out.onnx> <context.bin>[,<context2.bin>,...] <piece1.onnx> <piece2.onnx> ...
#        (each piece's graph in the context is named after its file stem). With one context per piece (comma list, in piece order;
#        compiled in parallel by npu-models-parallel.yml) every piece's EPContext node carries its own context (main_context=1):
#        ONNX Runtime 1.22's QNN EP loads each main context, each with its own spill-fill buffer (max_size, which would group them
#        to share one, is only written with SHARE_SPILL=1: that group broke BS-RoFormer SW on the phone).
import sys, os, re, json, subprocess, onnx
from onnx import helper, TensorProto
full, outf, ctxarg, pieces = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4:]
CTXS=ctxarg.split(","); assert len(CTXS) in (1, len(pieces)), "one context, or one per piece"
GRAPHS={}; BLOB={}
for ctxbin in CTXS:
    subprocess.run(["qnn-context-binary-utility","--context_binary",ctxbin,"--json_file",ctxbin+".json"],check=True,capture_output=True)
    for gg in json.load(open(ctxbin+".json"))["info"]["graphs"]: GRAPHS[gg["info"]["graphName"]]=gg["info"]; BLOB[gg["info"]["graphName"]]=ctxbin
m=onnx.load(full); g=m.graph
san=lambda s: (("_" if re.match(r"\d", s) else "") + re.sub(r"[^A-Za-z0-9_]", "_", s))
covered=set(); covnames=set(); ep=[]; vinfo={}; loaded=set()
for pon in pieces:
    sub=onnx.load(pon,load_external_data=False)
    assert os.path.basename(pon)[:-5] in GRAPHS, (pon, sorted(GRAPHS))
    gi=GRAPHS[os.path.basename(pon)[:-5]]
    q_in={t["info"]["name"]:t["info"] for t in gi["graphInputs"]}; q_out={t["info"]["name"]:t["info"] for t in gi["graphOutputs"]}
    ins=[i.name for i in sub.graph.input if san(i.name) in q_in]; outs=[o.name for o in sub.graph.output]   # the converter drops unused inputs
    assert len(ins)==len(q_in), (pon, ins, list(q_in))
    for x in ins: assert q_in[san(x)]["dataType"]=="QNN_DATATYPE_FLOAT_32"; vinfo[x]=q_in[san(x)]["dimensions"]
    for x in outs: assert san(x) in q_out and q_out[san(x)]["dataType"]=="QNN_DATATYPE_FLOAT_32", x; vinfo[x]=q_out[san(x)]["dimensions"]
    cb=BLOB[gi["graphName"]]; first=cb not in loaded; loaded.add(cb)
    if first:   # one context = its weights + its own spill-fill buffer, mapped on the NPU at load
        need=(os.path.getsize(cb)+max(int(GRAPHS[k]["graphBlobInfo"][0]["info"]["spillFillBufferSize"]) for k in GRAPHS if BLOB[k]==cb))/1e6
        print(f"{gi['graphName']}: context {os.path.getsize(cb)/1e6:.0f} MB + spill-fill = {need:.0f} MB")
        # On the S24 Ultra every context that loaded needed at most 487 MB (Kim); every one that failed (QNN 4000) needed 582 MB or more.
        assert need <= float(os.environ.get("MAX_CTX_MB", "480")), f"{gi['graphName']} needs {need:.0f} MB on the NPU, over the {os.environ.get('MAX_CTX_MB', '480')} MB a context can map on the phone: cut it into more pieces"
    extra=dict(main_context=1, ep_cache_context=open(cb,"rb").read()) if first else dict(main_context=0)
    if first and len(CTXS)>1 and os.environ.get("SHARE_SPILL")=='1':   # off: on the S24 Ultra the shared group made BS-RoFormer SW fail on its first run (QNN error 1003) and did not let ViperX load (4000). max_size: ONNX Runtime registers the contexts as one group sharing one spill-fill buffer only when
        extra["max_size"]=max(int(GRAPHS[k]["graphBlobInfo"][0]["info"]["spillFillBufferSize"]) for k in GRAPHS if BLOB[k]==cb)   # it is set; without it every context gets its own (BS-RoFormer ViperX: 8 x 585 MB, which the phone's NPU cannot map)
    ep.append(helper.make_node("EPContext",[san(x) for x in ins],[san(x) for x in outs],name=gi["graphName"],domain="com.microsoft",
        embed_mode=1, ep_sdk_version="2.33.0", partition_name=gi["graphName"], source="QNN", **extra))
    for x in ins:
        if san(x)!=x: ep.append(helper.make_node("Identity",[x],[san(x)],name="in_"+san(x)))
    for x in outs:
        if san(x)!=x: ep.append(helper.make_node("Identity",[san(x)],[x],name="out_"+san(x)))
    covered|={o for n in sub.graph.node for o in n.output}
    covnames|={n.name for n in sub.graph.node if n.name}   # an 8-bit (QDQ) piece can rename a node's output, never its name
allnodes=ep+[n for n in g.node if not any(o in covered for o in n.output) and not (n.name and n.name in covnames)]
avail={i.name for i in g.input}|{t.name for t in g.initializer}; ordered=[]; left=allnodes[:]
while left:                                                    # topological order
    prog=False
    for n in list(left):
        if all((not i) or i in avail for i in n.input):
            ordered.append(n); avail|=set(n.output); left.remove(n); prog=True
    assert prog, [n.name for n in left][:5]
used={i for n in ordered for i in n.input}
io={v.name for v in list(g.input)+list(g.output)}
vi=[helper.make_tensor_value_info(nm, TensorProto.FLOAT, d) for x,d in vinfo.items() for nm in {x, san(x)} if nm not in io]
gr=helper.make_graph(ordered, g.name, list(g.input), list(g.output), [t for t in g.initializer if t.name in used], value_info=vi)
om=helper.make_model(gr, opset_imports=list(m.opset_import)+[helper.make_opsetid("com.microsoft",1)], ir_version=m.ir_version)
onnx.save(om,outf); print("written",outf,"nodes",len(ordered),"EPContext",sum(n.op_type=="EPContext" for n in ordered))
