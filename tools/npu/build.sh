#!/usr/bin/env bash
# Builds the ready-made Snapdragon NPU (HTP v75, Snapdragon 8 Gen 3) versions of Demucs, SCNet and BS-RoFormer SW that the app downloads
# (Accel.PREBUILT). Needs QNN_SDK_ROOT = Qualcomm QAIRT 2.33.0 (the QNN runtime the app's ONNX Runtime 1.22 ships), Python 3.10
# with numpy 1.26, onnx 1.16, onnxruntime 1.22, and the SDK's converter dependencies. Output: dist/*.v75.qnn.onnx
#
# Why: the phone's own NPU compile never finished for these models. Their exports fold frequency bands into the batch axis
# ([512, 48, 336] and the like), which the HTP compiler handles one item at a time, and Demucs has 6-D tensors, an Erf-based GELU and
# per-channel scales the converter rejects. The rewrites below (unbatch.py, fix6d.py, gelu_fuse.py, chan_conv.py, stft_fix.py, fp16_fix.py, dilation_fix.py) give the same output
# (verify.py) in a form the NPU compiles in minutes; the big models are compiled in pieces (split_runs.py) and packed into
# one ONNX file with one QNN context (assemble.py). SCNet's LSTMs stay on the CPU, as they already do on the phone.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd); W=${WORK:-$PWD/npu-work}; D=${DIST:-$PWD/dist}; mkdir -p "$W" "$D"
P=${PYTHON:-python3}; CONV="$P $QNN_SDK_ROOT/bin/x86_64-linux-clang/qairt-converter"
export PATH=$QNN_SDK_ROOT/bin/x86_64-linux-clang:$PATH
cd "$W"
fetch() { [ -s "$1" ] || curl -fsSL --retry 4 -o "$1" "$2"; [ "$(stat -c %s "$1")" = "$3" ] || { echo "$1: unexpected size $(stat -c %s "$1"), want $3 (update Accel.PREBUILT)"; exit 1; }; }
compile() {  # compile <context name> <graph> ... : all graphs in one HTP v75 context
  local out=$1; shift; local names="" dl=""
  for gname in "$@"; do names="$names\"$gname\","; dl="$dl$gname.dlc,"; done
  echo "{\"graphs\":[{\"graph_names\":[${names%,}],\"fp16_relaxed_precision\":1,\"vtcm_mb\":8,\"O\":3}],\"devices\":[{\"soc_model\":57,\"dsp_arch\":\"v75\"}]}" > "$out.htp.json"
  echo "{\"backend_extensions\":{\"shared_library_path\":\"$QNN_SDK_ROOT/lib/x86_64-linux-clang/libQnnHtpNetRunExtensions.so\",\"config_file_path\":\"$W/$out.htp.json\"}}" > "$out.be.json"
  local s=$(date +%s)
  qnn-context-binary-generator --backend libQnnHtp.so --model libQnnModelDlc.so --dlc_path "${dl%,}" --binary_file "$out" --output_dir . --config_file "$out.be.json" --log_level error
  echo "$out: compiled in $(( $(date +%s) - s )) s"
}
# QUANT: unset = 16-bit float (the standard build); w8 = "Forced 8-bit": every layer gets 8-bit weights (per channel)
# and 16-bit activations; hyb = "Hybrid 8-bit": the same, except the layers 8-bit hurts most stay 16-bit float (hybrid.py).
# Activation ranges come from calib.py's clips. The output file gets .w8 / .hyb before .v75.qnn.onnx (Accel.PREBUILT variants).
V=${QUANT:+.$QUANT}
QFLAGS="--weights_bitwidth 8 --act_bitwidth 16 --bias_bitwidth 32 --use_per_channel_quantization"
convert() {
  if [ -z "${QUANT:-}" ]; then $CONV -i "$1.onnx" -o "$1.dlc" --float_bitwidth 16 --preserve_io_datatype > "$1.conv.log" 2>&1 || { tail -20 "$1.conv.log"; exit 1; }; return; fi
  [ -s "$1.il.txt" ] || { echo "$1: no calibration input list (calib.py runs in the export step when QUANT is set)"; exit 1; }
  $P "$here/add_bias.py" "$1.onnx" "qb_$1.onnx"          # the per-channel quantizer needs a bias on every convolution
  local ov=""; [ "$QUANT" = hyb ] && { $P "$here/hybrid.py" "qb_$1.onnx" "$1.hyb.json"; ov="--quantization_overrides $1.hyb.json"; }
  $CONV -i "qb_$1.onnx" -o "$1.f.dlc" --preserve_io_datatype $ov > "$1.conv.log" 2>&1 || { tail -20 "$1.conv.log"; exit 1; }
  qairt-quantizer --input_dlc "$1.f.dlc" --output_dlc "$1.dlc" --input_list "$1.il.txt" $QFLAGS --preserve_io_datatype > "$1.quant.log" 2>&1 || { tail -20 "$1.quant.log"; exit 1; }
}

demucs() {  # demucs <short name> <url> <size> <output file>
  KIND=demucs; if later; then pieces "$1" "$4" x; return; fi
  local n=$1; fetch "$n.onnx" "$2" "$3"
  $P "$here/basic_opt.py" "$n.onnx" "$n.basic.onnx"
  $P "$here/fix6d.py" "$n.basic.onnx" "$n.a.onnx"
  $P "$here/opset20.py" "$n.a.onnx" "$n.b.onnx"
  $P "$here/gelu_fuse.py" "$n.b.onnx" "$n.c.onnx"
  $P "$here/opset20.py" "$n.c.onnx" "$n.c.onnx"
  $P "$here/chan_conv.py" "$n.c.onnx" "$n.d.onnx"
  $P "$here/unbatch.py" "$n.d.onnx" "$n.e.onnx"
  $P "$here/stft_fix.py" "$n.e.onnx" "$n.f.onnx"
  $P "$here/fp16_fix.py" "$n.f.onnx" "$n.g.onnx"
  $P "$here/dilation_fix.py" "$n.g.onnx" "$n.npu.onnx"
  $P "$here/verify.py" "$n.basic.onnx" "$n.npu.onnx"
  pieces "$n" "$4" @/crosstransformer/
}
# STAGE (npu-models-parallel.yml): prep = export and cut only; piece (with PIECE=k) = convert and compile piece k into a context of
# its own; pack = put the pieces' contexts into the output file. Unset = everything here, all pieces in one context.
later() { [ "${STAGE:-}" = piece ] || [ "${STAGE:-}" = pack ]; }
pieces() {  # pieces <short name> <output file> <N>: cut, convert and compile into one context, pack
  local n=$1 out=${2%.v75.qnn.onnx}$V.v75.qnn.onnx runs=() k f
  if ! later; then
    $P "$here/split_runs.py" "$n.npu.onnx" "$n" "$3"
    [ -z "${QUANT:-}${CALIB:-}" ] || $P "$here/calib.py" "$KIND" "${n}_renamed.onnx" "${n}_plan.json" "$n" "${CLIPS:-4}"
  fi
  case "${STAGE:-}" in
    prep) return 0 ;;
    piece) k=${n}_r$PIECE; [ -f "$k.onnx" ] || { echo "$n has no piece $PIECE"; return 0; }; convert "$k"; compile "$k$V.v75" "$k"; return 0 ;;
  esac
  for f in $(ls "${n}"_r[0-9]*.onnx | sort -V); do runs+=("${f%.onnx}"); done
  if [ "${STAGE:-}" = pack ]; then
    local ctx=""; for k in "${runs[@]}"; do ctx="$ctx$k$V.v75.bin,"; done
    $P "$here/assemble.py" "${n}_renamed.onnx" "$D/$out" "${ctx%,}" $(for k in "${runs[@]}"; do printf '%s.onnx ' "$k"; done)
    return 0
  fi
  for k in "${runs[@]}"; do convert "$k"; done
  compile "$n$V.v75" "${runs[@]}"
  $P "$here/assemble.py" "${n}_renamed.onnx" "$D/$out" "$n$V.v75.bin" $(for k in "${runs[@]}"; do printf '%s.onnx ' "$k"; done)
}
scnet() {  # scnet <short name> <url> <size> <output file>
  KIND=scnet; if later; then pieces "$1" "$4" x; return; fi
  local n=$1; fetch "$n.onnx" "$2" "$3"
  $P "$here/basic_opt.py" "$n.onnx" "$n.basic.onnx"
  $P "$here/unbatch.py" "$n.basic.onnx" "$n.npu.onnx"
  $P "$here/verify.py" "$n.basic.onnx" "$n.npu.onnx"
  pieces "$n" "$4" 1
}
rofo() {  # rofo <short name> <weights url> <size> <output file> <app model file>: BS-RoFormer SW, written for the NPU by rofo_export.py
  KIND=rofo; if later; then pieces "$1" "$4" x; return; fi
  local n=$1; fetch "$n.safetensors" "$2" "$3"
  $P "$here/rofo_export.py" "$n.safetensors" 512 "$n.onnx" "$D/$5"
  $P "$here/basic_opt.py" "$n.onnx" "$n.basic.onnx"
  $P "$here/opset20.py" "$n.basic.onnx" "$n.b.onnx"
  $P "$here/gelu_fuse.py" "$n.b.onnx" "$n.c.onnx"           # the converter takes Gelu, not the Erf form torch exports
  $P "$here/opset20.py" "$n.c.onnx" "$n.npu.onnx"
  $P "$here/verify.py" "$n.basic.onnx" "$n.npu.onnx"
  pieces "$n" "$4" 6
}
HF=https://huggingface.co/Myman577/Splitter/resolve/main
case "${1:-all}" in
  scnet)       scnet  scs  https://huggingface.co/audiojs/scnet/resolve/e71bcdb42bce1d62b7fae25ba90fcbcf90f73f46/scnet.int8.onnx 12900277 scnet.v75.qnn.onnx ;;
  scnet_l)     scnet  scl  https://huggingface.co/audiojs/scnet-large/resolve/95f22d9e68f6cab78aef358f1a0de248d4edf805/scnet-large.int8.onnx 45082486 scnet-large.v75.qnn.onnx ;;
  demucs4)     demucs hd4  $HF/htdemucs.onnx 316446953 htdemucs.v75.qnn.onnx ;;
  demucs6)     demucs hd6  $HF/htdemucs_6s.onnx 258159781 htdemucs_6s.v75.qnn.onnx ;;
  rofo6)       rofo   rf6  https://huggingface.co/Ryan5453/unblend/resolve/6a39938a4d3bf16e243ce826f2b9e76a8a18a4f7/bs_roformer_sw.safetensors 698840448 bsrofo_sw.v75.qnn.onnx bsrofo_sw.onnx ;;
  all)         for m in scnet scnet_l demucs4 demucs6 rofo6; do "$0" "$m"; done ;;
  *)           echo "usage: [QUANT=w8|hyb] $0 [scnet|scnet_l|demucs4|demucs6|rofo6|all]"; exit 2 ;;
esac
