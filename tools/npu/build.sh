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
convert() {  # a piece quantize.py made 8-bit (listed in <name>_quantized.txt) goes through the quantizer, which takes its QDQ encodings
  local b=${1%_r[0-9]*}
  if [ -f "${b}_quantized.txt" ] && grep -qx "$1" "${b}_quantized.txt"; then convq "$1"; return; fi
  $CONV -i "$1.onnx" -o "$1.dlc" --float_bitwidth 16 --preserve_io_datatype > "$1.conv.log" 2>&1 || { tail -20 "$1.conv.log"; exit 1; }
}
convq() {
  local QZ="$P $QNN_SDK_ROOT/bin/x86_64-linux-clang/qairt-quantizer" help fb io=""
  help=$($QZ --help 2>&1 || true)
  fb=$(grep -o -- '--enable_float_fallback\|--float_fallback' <<<"$help" | head -1)
  [ -n "$fb" ] || { echo "$help" | head -80; echo "qairt-quantizer has no float fallback option"; exit 1; }
  grep -q -- '--preserve_io_datatype' <<<"$help" && io=--preserve_io_datatype
  mkdir -p float   # same file name as the output: the graph inside is named after it, and assemble.py looks it up by the piece's name
  $CONV -i "$1.onnx" -o "float/$1.dlc" --preserve_io_datatype > "$1.conv.log" 2>&1 || { tail -30 "$1.conv.log"; exit 1; }
  $QZ --input_dlc "float/$1.dlc" --output_dlc "$1.dlc" $fb --float_bitwidth 16 $io >> "$1.conv.log" 2>&1 || { tail -30 "$1.conv.log"; exit 1; }
  echo "$1: 8-bit weights ($fb $io); ops left in float:"
  sed -n '/Following OPs fallback to float/,/^[0-9]\{4\}-/p' "$1.conv.log" | head -40 || true
}
# 8-bit weights (QUANT = activation bits per piece, 0 = that piece stays 16-bit float, or "edges": first and last piece float, the
# rest 16-bit activations): quantize.py calibrates every piece on clips made the way the app feeds the model (calib.py, QCAL = its
# mode and numbers) from librosa's example recordings (pinned), and stops the build if the result drifts too far from the float
# model on a recording it did not calibrate on.
LIBROSA_DATA=d151e0470d92f6bd3c8822e0f255e4376bdf6184
quant() {  # quant <short name>
  local n=$1 a="$W/librosa-data/audio"
  rm -f "$n.onnx" "$n.basic.onnx" "$n".[a-h].onnx "$n.npu.onnx" "$n.fixed.onnx" "$n.s.onnx"   # cut into pieces already; the calibration needs the disk
  if [ ! -d "$a" ]; then
    git init -q "$W/librosa-data" && git -C "$W/librosa-data" fetch -q --depth 1 https://github.com/librosa/data "$LIBROSA_DATA" && git -C "$W/librosa-data" checkout -q FETCH_HEAD
  fi
  $P "$here/calib.py" "$n.calib.npz" "${QCLIPS:-2}" $QCAL -- "$a/Kevin_MacLeod_-_Vibe_Ace.hq.ogg" "$a/admiralbob77_-_Choice_-_Drum-bass.hq.ogg" \
    "$a/Hungarian_Dance_number_5_-_Allegro_in_F_sharp_minor_(string_orchestra).hq.ogg" "$a/Kevin_MacLeod_-_P_I_Tchaikovsky_Dance_of_the_Sugar_Plum_Fairy.hq.ogg" \
    "$a/442789__lena-orsa__happy-music-pistachio-ice-cream-ragtime.hq.ogg" "$a/sorohanro_-_solo-trumpet-06.hq.ogg" "$a/198-209-0000.hq.ogg"
  $P "$here/calib.py" "$n.eval.npz" 3 $QCAL -- "$a/Karissa_Hobbs_-_Lets_Go_Fishin.hq.ogg"
  EVAL_MASK="${EVAL_MASK:-}" $P "$here/quantize.py" "$n" "$n.calib.npz" "$n.eval.npz" "$QUANT"
  rm -rf "${n}_q" "$n.calib.npz" "$n.eval.npz"
}

demucs() {  # demucs <short name> <url> <size> <output file>
  if later; then pieces "$1" "$4" x; return; fi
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
drumsep() {  # drumsep <short name> <url> <size> <output file>: DrumSep v2 (HDemucs, inputs mix and mag); its LSTMs stay on the CPU
  if later; then pieces "$1" "$4" x; return; fi
  local n=$1; fetch "$n.onnx" "$2" "$3"
  $P "$here/basic_opt.py" "$n.onnx" "$n.basic.onnx"
  $P -c "import sys,onnx,onnxsim; m,ok=onnxsim.simplify(onnx.load(sys.argv[1])); assert ok; onnx.save(m,sys.argv[2])" "$n.basic.onnx" "$n.s.onnx"   # folds the shape plumbing (NonZero) away
  $P "$here/einsum_fix.py" "$n.s.onnx" "$n.a.onnx"
  $P "$here/opset20.py" "$n.a.onnx" "$n.b.onnx"
  $P "$here/gelu_fuse.py" "$n.b.onnx" "$n.c.onnx"
  $P "$here/opset20.py" "$n.c.onnx" "$n.c.onnx"
  $P "$here/chan_conv.py" "$n.c.onnx" "$n.d.onnx"      # as Demucs: channel-wise constants, frequency-branch layout, N/(N-1), dilations
  $P "$here/unbatch.py" "$n.d.onnx" "$n.e.onnx"
  $P "$here/fp16_fix.py" "$n.e.onnx" "$n.f.onnx"
  $P "$here/dilation_fix.py" "$n.f.onnx" "$n.g.onnx"
  $P "$here/gelu_fuse.py" "$n.g.onnx" "$n.h.onnx"       # the GELUs unbatch.py rewrote
  $P "$here/opset20.py" "$n.h.onnx" "$n.npu.onnx"
  $P "$here/verify.py" "$n.basic.onnx" "$n.npu.onnx"
  # the attention after the LSTMs of the two deepest encoders scores past 65504 (16-bit floats): it stays on the CPU with them
  CPU_NODES='/encoder\.[45]/dconv/layers\.[01]/layers\.[01]\.[3-6]/' SEPCTX=1 pieces "$n" "$4" 2
}
graph() {  # graph <short name> <url> <size> <output file> <input shape, or - when fixed already> <pieces>: a graph the NPU takes as it is
  # (UVR VR): fixed input shape, constants folded; LSTMs stay on the CPU (split_runs.py)
  if later; then pieces "$1" "$4" x; return; fi
  local n=$1; fetch "$n.onnx" "$2" "$3"
  if [ "$5" = - ]; then $P "$here/basic_opt.py" "$n.onnx" "$n.basic.onnx"
  else $P "$here/fix_dims.py" "$n.onnx" "$n.fixed.onnx" "$5"; $P "$here/basic_opt.py" "$n.fixed.onnx" "$n.basic.onnx"; fi
  $P "$here/opset20.py" "$n.basic.onnx" "$n.npu.onnx"
  $P "$here/verify.py" "$n.basic.onnx" "$n.npu.onnx"
  pieces "$n" "$4" "$6"
}
# STAGE (npu-models-parallel.yml): prep = export and cut only; piece (with PIECE=k) = convert and compile piece k into a context of
# its own; pack = put the pieces' contexts into the output file. Unset = everything here, all pieces in one context.
later() { [ "${STAGE:-}" = piece ] || [ "${STAGE:-}" = pack ]; }
pieces() {  # pieces <short name> <output file> <N>: cut, convert and compile into one context, pack
  local n=$1 runs=() k f
  later || $P "$here/split_runs.py" "$n.npu.onnx" "$n" "$3"
  if [ -n "${QUANT:-}" ] && ! later; then : "${QCAL:?QUANT needs QCAL}"; quant "$n"; fi
  case "${STAGE:-}" in
    prep) return 0 ;;
    piece) k=${n}_r$PIECE; [ -f "$k.onnx" ] || { echo "$n has no piece $PIECE"; return 0; }; convert "$k"; compile "$k.v75" "$k"; return 0 ;;
  esac
  for f in $(ls "${n}"_r[0-9]*.onnx | sort -V); do runs+=("${f%.onnx}"); done
  if [ "${STAGE:-}" = pack ]; then
    local ctx=""; for k in "${runs[@]}"; do ctx="$ctx$k.v75.bin,"; done
    $P "$here/assemble.py" "${n}_renamed.onnx" "$D/$2" "${ctx%,}" $(for k in "${runs[@]}"; do printf '%s.onnx ' "$k"; done)
    return 0
  fi
  for k in "${runs[@]}"; do convert "$k"; done
  if [ -n "${SEPCTX:-}" ]; then   # one context per piece, compiled one after another: one compile holding every piece ran a runner out of memory
    local ctx=""; for k in "${runs[@]}"; do compile "$k.v75" "$k"; ctx="$ctx$k.v75.bin,"; done
    $P "$here/assemble.py" "${n}_renamed.onnx" "$D/$2" "${ctx%,}" $(for k in "${runs[@]}"; do printf '%s.onnx ' "$k"; done)
    return 0
  fi
  compile "$n.v75" "${runs[@]}"
  $P "$here/assemble.py" "${n}_renamed.onnx" "$D/$2" "$n.v75.bin" $(for k in "${runs[@]}"; do printf '%s.onnx ' "$k"; done)
}
scnet() {  # scnet <short name> <url> <size> <output file>
  if later; then pieces "$1" "$4" x; return; fi
  local n=$1; fetch "$n.onnx" "$2" "$3"
  $P "$here/basic_opt.py" "$n.onnx" "$n.basic.onnx"
  $P "$here/unbatch.py" "$n.basic.onnx" "$n.npu.onnx"
  $P "$here/verify.py" "$n.basic.onnx" "$n.npu.onnx"
  pieces "$n" "$4" 1
}
rofo() {  # rofo <short name> <weights url> <size> <output file> <app model file or -> [config] [pieces] [frames]: a RoFormer written for the NPU by
  # rofo_export.py (config: a CFGS name, default sw). "-": the app's file is published elsewhere (rofo-models.yml), only the NPU file is made here.
  if later; then pieces "$1" "$4" x; return; fi
  local n=$1 w; case "$2" in *.safetensors) w=$n.safetensors ;; *) w=$n.ckpt ;; esac
  fetch "$w" "$2" "$3"
  local app="$D/$5"; [ "$5" = - ] && app="$n.app.onnx"
  # frames: piece length (default 512). ViperX takes 256: at 512 its eight pieces need 8 x 585 MB of NPU working memory, more
  # than one NPU session can map (it failed to load, QNN error 4000). The app reads the length from the file (StemNative.rofo).
  $P "$here/rofo_export.py" "$w" "${8:-512}" "$n.onnx" "$app" "${6:-sw}"
  $P "$here/basic_opt.py" "$n.onnx" "$n.basic.onnx"
  $P "$here/opset20.py" "$n.basic.onnx" "$n.b.onnx"
  $P "$here/gelu_fuse.py" "$n.b.onnx" "$n.c.onnx"           # the converter takes Gelu, not the Erf form torch exports
  $P "$here/opset20.py" "$n.c.onnx" "$n.npu.onnx"
  $P "$here/verify.py" "$n.basic.onnx" "$n.npu.onnx"
  SEPCTX=1 SPLIT_BY=weights pieces "$n" "$4" "${7:-6}"
}
mdx23c() {  # mdx23c <short name> <weights url> <size> <output file> [config]: MDX23C written out by mdx23c_export.py (spectrogram in and out)
  if later; then pieces "$1" "$4" x; return; fi
  local n=$1; fetch "$n.ckpt" "$2" "$3"
  KEEP_FULL=1 $P "$here/mdx23c_export.py" "$n.ckpt" "$n.app.onnx" 256 "${5:-instvoc}" && mv "$n.app.onnx.full.onnx" "$n.onnx"
  $P "$here/basic_opt.py" "$n.onnx" "$n.basic.onnx"
  $P "$here/opset20.py" "$n.basic.onnx" "$n.b.onnx"
  $P "$here/gelu_fuse.py" "$n.b.onnx" "$n.c.onnx"
  $P "$here/opset20.py" "$n.c.onnx" "$n.npu.onnx"
  $P "$here/verify.py" "$n.basic.onnx" "$n.npu.onnx"
  SEPCTX=1 pieces "$n" "$4" 6
}
# MVSep Mega (ZFTurbo and MVSep, MIT): 53 instruments on one BS-RoFormer, built in parts so each instrument downloads on its own:
# the trunk (spectrogram -> band features, shared) and one head per instrument (band features -> its mask). 256-frame pieces, as rofo6.
MEGA_URL=https://github.com/ZFTurbo/Music-Source-Separation-Training/releases/download/v1.0.21/mvsep_mega_model_bs_roformer_53_stems_v1.ckpt
megaone() {  # megaone <short name> <part: mega-trunk | mega-head:<instrument>> <output file> <pieces>
  local n=$1; fetch mega.ckpt "$MEGA_URL" 1368919887
  $P "$here/rofo_export.py" mega.ckpt 256 "$n.onnx" "$n.app.onnx" "$2"   # the app's CPU files come from rofo-models.yml (same export)
  $P "$here/basic_opt.py" "$n.onnx" "$n.basic.onnx"
  $P "$here/opset20.py" "$n.basic.onnx" "$n.b.onnx"
  $P "$here/gelu_fuse.py" "$n.b.onnx" "$n.c.onnx"
  $P "$here/opset20.py" "$n.c.onnx" "$n.npu.onnx"
  $P "$here/verify.py" "$n.basic.onnx" "$n.npu.onnx"
  SEPCTX=1 SPLIT_BY=weights pieces "$n" "$3" "$4"
  rm -f "$n".*.onnx "$n.onnx" "${n}"_r*   # a job builds several heads: keep the disk free
}
mega() {  # mega trunk | mega h<k>: the trunk, or heads 9k .. 9k+8 (in the order of rofo_export.MEGA)
  if [ "$1" = trunk ]; then megaone mgt mega-trunk mega_trunk.v75.qnn.onnx 6; return; fi
  local k=${1#h} j=0 inst
  for inst in $($P -c "import sys; sys.path.insert(0, '$here'); from rofo_export import MEGA; print(' '.join(MEGA[$k * 9:$k * 9 + 9]))"); do
    megaone "mgh$((k * 9 + j))" "mega-head:$inst" "mega_$inst.v75.qnn.onnx" 1; j=$((j + 1))
  done
}
parakeet() {  # parakeet <short name> <output file> <pieces> <frames>: Parakeet TDT 0.6B v2's encoder (istupakov's ONNX export, float32
  # weights in a .data file beside it) with fixed-size input, folded masks and 16-bit weights (parakeet_prep.py); the app's own
  # preprocessor and decoder stay on the CPU. The NPU file replaces the app's int8 encoder (pk_enc.onnx) on Snapdragon 8 Gen 3.
  if later; then pieces "$1" "$2" x; return; fi
  local n=$1 B=https://huggingface.co/istupakov/parakeet-tdt-0.6b-v2-onnx/resolve/main
  fetch "$n.onnx" "$B/encoder-model.onnx" 3410015
  fetch encoder-model.onnx.data "$B/encoder-model.onnx.data" 2476376064
  $P "$here/parakeet_prep.py" "$n.onnx" "$n.prep.onnx" "$4"
  $P "$here/parakeet_verify.py" "$n.onnx" "$n.prep.onnx" "$4"
  rm -f "$n.onnx" encoder-model.onnx.data
  $P "$here/opset20.py" "$n.prep.onnx" "$n.npu.onnx"
  rm -f "$n.prep.onnx"
  SEPCTX=1 SPLIT_BY=weights pieces "$n" "$2" "$3"
}
bandit() {  # bandit <short name> <output file> <pieces>: BandIt v2 (Netflix; CC BY-SA 4.0) written for the NPU by bandit_export.py: its
  # bidirectional GRUs step by step (the NPU has no GRU op), 16-bit-safe norms, 256-frame pieces. The app's CPU file comes from rofo-models.yml.
  if later; then pieces "$1" "$2" x; return; fi
  local n=$1
  fetch "$n.ckpt" https://huggingface.co/jsoncx/bandit-v2/resolve/main/checkpoint-multi.ckpt 446680129   # the authors' checkpoint-multi.ckpt:
  echo "fea2868787551b0cff36cfcf7c3622a3  $n.ckpt" | md5sum -c -                                         # the MD5 Zenodo lists for it
  BANDIT_NPU=1 $P "$here/bandit_export.py" "$n.ckpt" 256 "$n.onnx"
  rm -f "$n.ckpt"
  $P "$here/basic_opt.py" "$n.onnx" "$n.basic.onnx"
  $P "$here/opset20.py" "$n.basic.onnx" "$n.npu.onnx"
  $P "$here/verify.py" "$n.basic.onnx" "$n.npu.onnx"
  SEPCTX=1 pieces "$n" "$2" "$3"   # by node count: the GRU steps are most of the nodes and few of the weights
}
clap2() {  # clap2 <short name> <output file> <pieces>: Sound Search's listening model, from the app's own file: patches in, 682 numbers out
  # (clap2_npu.py). The first projection (its numbers reach 600, where 16 bits are coarse), the last one and the mood heads stay on the CPU:
  # a few milliseconds in full precision.
  if later; then pieces "$1" "$2" x; return; fi
  local n=$1; fetch "$n.app.onnx" https://github.com/MyMan577/Terrifying-Press/releases/download/clap2-1/clap2m_audio.onnx 150435852
  $P "$here/clap2_npu.py" "$n.app.onnx" "$n.basic.onnx"
  $P "$here/opset20.py" "$n.basic.onnx" "$n.b.onnx"
  $P "$here/gelu_fuse.py" "$n.b.onnx" "$n.c.onnx"
  $P "$here/opset20.py" "$n.c.onnx" "$n.d.onnx"
  $P -c "import sys,onnx; m=onnx.load(sys.argv[1]); g=m.graph; c=[x for x in g.node if x.op_type=='Constant']
for x in c: t=x.attribute[0].t; t.name=x.output[0]; g.initializer.append(t); g.node.remove(x)
onnx.save(m,sys.argv[2])" "$n.d.onnx" "$n.npu.onnx"   # the converter's loose constants would each become a piece
  $P "$here/verify.py" "$n.basic.onnx" "$n.npu.onnx"
  CPU_NODES='^/(?!audio/encoder/vit/(blocks|norm/|Slice|attn_pool))' SEPCTX=1 SPLIT_BY=weights pieces "$n" "$2" "$3"
  if [ -n "${CLIPS:-}" ] && [ -z "${STAGE:-}" ]; then $P "$here/clap2_check.py" "$n" "$CLIPS"; fi   # real clips: 16-bit rounding against the app's file, and Qualcomm's own NPU simulator
}
HF=https://huggingface.co/Myman577/Splitter/resolve/main
case "${1:-all}" in
  scnet)       scnet  scs  https://huggingface.co/audiojs/scnet/resolve/e71bcdb42bce1d62b7fae25ba90fcbcf90f73f46/scnet.int8.onnx 12900277 scnet.v75.qnn.onnx ;;
  scnet_l)     scnet  scl  https://huggingface.co/audiojs/scnet-large/resolve/95f22d9e68f6cab78aef358f1a0de248d4edf805/scnet-large.int8.onnx 45082486 scnet-large.v75.qnn.onnx ;;
  demucs4)     demucs hd4  $HF/htdemucs.onnx 316446953 htdemucs.v75.qnn.onnx ;;
  demucs6)     demucs hd6  $HF/htdemucs_6s.onnx 258159781 htdemucs_6s.v75.qnn.onnx ;;
  rofo6)       rofo   rf6  https://huggingface.co/Ryan5453/unblend/resolve/6a39938a4d3bf16e243ce826f2b9e76a8a18a4f7/bs_roformer_sw.safetensors 698840448 bsrofo_sw.v75.qnn.onnx - sw 8 256 ;;   # NPU file only (the app keeps npu-prebuilt-5/bsrofo_sw.onnx); 256-frame pieces: at 512 it did not fit (4000)
  # the CPU RoFormers (app files on the rofo-cpu-1 release) and MDX23C: weights as in rofo-models.yml
  rofo_kara)   rofo rka https://huggingface.co/anvuew/karaoke_bs_roformer/resolve/main/karaoke_bs_roformer_anvuew.ckpt 204486925 bsrofo_karaoke.v75.qnn.onnx - kara 6 ;;
  rofo_kim)    rofo rkm https://huggingface.co/KimberleyJSN/melbandroformer/resolve/main/MelBandRoformer.ckpt 913106900 melrofo_vocals_kim.v75.qnn.onnx - melvoc 8 ;;
  rofo_derev)  rofo rdv https://huggingface.co/anvuew/dereverb_mel_band_roformer/resolve/main/dereverb_mel_band_roformer_anvuew_sdr_19.1729.ckpt 913107578 melrofo_dereverb.v75.qnn.onnx - melderev 8 ;;
  rofo_crowd)  rofo rcw https://huggingface.co/oulianov/mel_band_roformer_crowd_aufr33_viperx/resolve/main/mel_band_roformer_crowd_aufr33_viperx_sdr_8.7144.ckpt 913096801 melrofo_crowd.v75.qnn.onnx - melcrowd 8 ;;
  rofo_denoise) rofo rdn https://huggingface.co/poiqazwsx/melband-roformer-denoise/resolve/main/denoise_mel_band_roformer_aufr33_sdr_27.9959.ckpt 913097300 melrofo_denoise.v75.qnn.onnx - meldenoise 8 ;;
  rofo_guitar) rofo rgt https://huggingface.co/becruily/mel-band-roformer-guitar/resolve/main/becruily_guitar.ckpt 45142183 melrofo_guitar_becruily.v75.qnn.onnx - melguitar 4 ;;   # becruily's guitar (dim 256, depth 4)
  rofo_mf)     rofo rmf https://huggingface.co/Sucial/Chorus_Male_Female_BS_Roformer/resolve/main/model_chorus_bs_roformer_ep_267_sdr_24.1275.ckpt 527121477 bsrofo_male_female.v75.qnn.onnx - malefemale 8 ;;
  rofo_viperx) rofo rvx https://github.com/TRvlvr/model_repo/releases/download/all_public_uvr_models/model_bs_roformer_ep_317_sdr_12.9755.ckpt 639331213 bsrofo_vocals_viperx.v75.qnn.onnx - viperx 8 256 ;;
  # Speedworks test: ViperX with its time positions twice as far apart, for STFT steps of 882 (rofo_export.py, name suffix _c2)
  rofo_viperx_c2) rofo rvc2 https://github.com/TRvlvr/model_repo/releases/download/all_public_uvr_models/model_bs_roformer_ep_317_sdr_12.9755.ckpt 639331213 bsrofo_vocals_viperx_c2.v75.qnn.onnx - viperx_c2 8 256 ;;
  # Speedworks test: Kim (Mel-Band RoFormer vocals) with its time positions twice as far apart, for STFT steps of 882
  rofo_kim_c2) rofo rkc2 https://huggingface.co/KimberleyJSN/melbandroformer/resolve/main/MelBandRoformer.ckpt 913106900 melrofo_vocals_kim_c2.v75.qnn.onnx - melvoc_c2 8 256 ;;   # 256-frame pieces: at 512 its first piece needed 565 MB of the 480 MB a context can map
  # BS Conformer (Medium; ZFTurbo, MIT): 4 stems; app file on rofo-cpu-1 (rofo-models.yml conf); 256-frame pieces, as SW and ViperX
  rofo_conf)   rofo rcf https://github.com/ZFTurbo/Music-Source-Separation-Training/releases/download/v1.0.18/fused_model_bs_conformer_sdr_9.18.ckpt 149464276 bsconf_4stem.v75.qnn.onnx - conf 6 256 ;;
  # MVSep Mega in parts (named rofo_* so npu-models.yml installs torch for them): the trunk, and six jobs of up to 9 heads (53 instruments)
  rofo_mega_trunk) mega trunk ;;
  rofo_mega_h[0-5]) mega "${1#rofo_mega_}" ;;
  # BandIt v2 (speech, music, effects; named rofo_* so the workflows install torch): NPU file next to the app's CPU file on rofo-cpu-1
  rofo_bandit) bandit bdt bandit_v2_dme.v75.qnn.onnx 8 ;;
  mdx23c)      mdx23c m23 https://github.com/TRvlvr/model_repo/releases/download/all_public_uvr_models/MDX23C-8KFFT-InstVoc_HQ.ckpt 448101203 mdx23c_instvoc_hq.v75.qnn.onnx ;;
  # 8-bit weights and 16-bit activations for the four middle pieces (most of the weights, about half the work); the first and last
  # pieces, which take and give the raw spectrogram, stay 16-bit float: 8-bit there put audible noise into quiet passages.
  mdx23c_w8)   QUANT=edges QCAL="mdx 8192 4096 256" mdx23c m23 https://github.com/TRvlvr/model_repo/releases/download/all_public_uvr_models/MDX23C-8KFFT-InstVoc_HQ.ckpt 448101203 mdx23c_instvoc_hq.w8.v75.qnn.onnx ;;
  # Demucs FT (StemSplitio's export, pinned): the same network as htdemucs with other weights, so the same rewrite; the app runs
  # the half-precision-weight copies, which get these (built from the full-precision files, as demucs4s gets htdemucs's)
  dft_vocals|dft_drums|dft_bass|dft_other)
               st=${1#dft_}; demucs "ft$st" https://huggingface.co/StemSplitio/htdemucs-ft-onnx/resolve/8616370ed541bc183dbe15fb0d54d5f49918f47e/htdemucs_ft_$st.onnx 316446953 htdemucs_ft_$st.v75.qnn.onnx ;;
  # DrumSep MDX23C (aufr33 and jarredou; six parts out; named mdx23c_* so npu-models.yml installs torch): app file drumsep6_mdx23c.onnx on rofo-cpu-1 (rofo-models.yml drumsep6), NPU file next to it
  mdx23c_drumsep6) mdx23c ds6 https://github.com/openmirlab/mdxnet-infer/releases/download/weights-drumsep-v1/aufr33-jarredou_DrumSep_model_mdx23c_ep_141_sdr_10.8059.ckpt 437652699 drumsep6_mdx23c.v75.qnn.onnx drumsep6 ;;
  # DrumSep 5 parts (jarredou; every part out): its PyTorch checkpoint is no longer online, so ov_import.py reads the weights from
  # Intel's OpenVINO copy (checked against OpenVINO there); app file drumsep5_mdx23c.onnx on rofo-cpu-1 (rofo-models.yml drumsep5), NPU file next to it
  mdx23c_drumsep5)
               if ! later; then OV=https://huggingface.co/Intel/drumsep_mdx23c_jarredou_openvino/resolve/main
                 [ -s mdx23c_fwd.bin ] || { curl -fsSL --retry 4 -O "$OV/mdx23c_fwd.xml" && curl -fsSL --retry 4 -O "$OV/mdx23c_fwd.bin"; }
                 [ -s ds5.ckpt ] || $P "$here/ov_import.py" mdx23c_fwd.xml drumsep5 ds5.ckpt; fi
               mdx23c ds5 - "$( [ -s ds5.ckpt ] && stat -c %s ds5.ckpt || echo 0)" drumsep5_mdx23c.v75.qnn.onnx drumsep5 ;;
  drumsep)     drumsep dsp https://huggingface.co/Acapellas/drumsep-v2-onnx/resolve/6ea700a7b5318266443ba9a1a23fdb3958a62599/drumsep_v2_w10_f16w.onnx 168050967 drumsep_v2.v75.qnn.onnx ;;
  # UVR VR (the app's window: 2 channels, 673 bins, 512 frames)
  vr_deecho)   graph vde  https://huggingface.co/LeeAeron/uvr_vr/resolve/d1cd356c2e04ab8756735124719eef8d3d071079/UVR-De-Echo-Normal.onnx 126805755 uvr_deecho_normal.v75.qnn.onnx 1,2,673,512 2 ;;
  vr_deecho_a) graph vda  https://huggingface.co/LeeAeron/uvr_vr/resolve/d1cd356c2e04ab8756735124719eef8d3d071079/UVR-De-Echo-Aggressive.onnx 126805755 uvr_deecho_aggressive.v75.qnn.onnx 1,2,673,512 2 ;;
  vr_dereverb) graph vdr  https://huggingface.co/LeeAeron/uvr_vr/resolve/d1cd356c2e04ab8756735124719eef8d3d071079/UVR-DeEcho-DeReverb.onnx 223250504 uvr_deecho_dereverb.v75.qnn.onnx 1,2,673,512 2 ;;
  vr_bve)      graph vbv  https://huggingface.co/LeeAeron/uvr_vr/resolve/d1cd356c2e04ab8756735124719eef8d3d071079/UVR-BVE-4B_SN-44100-1.onnx 223250504 uvr_bve.v75.qnn.onnx 1,2,673,512 2 ;;
  # the same 8-bit treatment (first and last piece float, the rest 8-bit weights and 16-bit activations); app switch: Accel.PREBUILT_W8
  demucs4_w8)  QUANT=edges QCAL="wave 343980" demucs hd4 $HF/htdemucs.onnx 316446953 htdemucs.w8.v75.qnn.onnx ;;
  demucs6_w8)  QUANT=edges QCAL="wave 343980" demucs hd6 $HF/htdemucs_6s.onnx 258159781 htdemucs_6s.w8.v75.qnn.onnx ;;
  dft_vocals_w8|dft_drums_w8|dft_bass_w8|dft_other_w8)
               st=${1#dft_}; st=${st%_w8}; QUANT=edges QCAL="wave 343980" demucs "ft$st" https://huggingface.co/StemSplitio/htdemucs-ft-onnx/resolve/8616370ed541bc183dbe15fb0d54d5f49918f47e/htdemucs_ft_$st.onnx 316446953 htdemucs_ft_$st.w8.v75.qnn.onnx ;;
  rofo6_rs)    rofo   rf6r https://huggingface.co/Ryan5453/unblend/resolve/6a39938a4d3bf16e243ce826f2b9e76a8a18a4f7/bs_roformer_sw.safetensors 698840448 bsrofo_sw_rs.v75.qnn.onnx - sw_rs 8 256 ;;   # Speedworks test: rotary split (rofo_export.py), same math, about 17% fewer sums
  rofo6_w8)    QUANT=edges QCAL="rofo 256 512" QCLIPS=1 EVAL_MASK=1 rofo rf6 https://huggingface.co/Ryan5453/unblend/resolve/6a39938a4d3bf16e243ce826f2b9e76a8a18a4f7/bs_roformer_sw.safetensors 698840448 bsrofo_sw.w8.v75.qnn.onnx - sw 8 256 ;;
  rofo_kim_w8) QUANT=edges QCAL="rofo 512 441" QCLIPS=1 EVAL_MASK=1 rofo rkm https://huggingface.co/KimberleyJSN/melbandroformer/resolve/main/MelBandRoformer.ckpt 913106900 melrofo_vocals_kim.w8.v75.qnn.onnx - melvoc 8 ;;
  rofo_viperx_w8) QUANT=edges QCAL="rofo 256 441" EVAL_MASK=1 rofo rvx https://github.com/TRvlvr/model_repo/releases/download/all_public_uvr_models/model_bs_roformer_ep_317_sdr_12.9755.ckpt 639331213 bsrofo_vocals_viperx.w8.v75.qnn.onnx - viperx 8 256 ;;
  # Parakeet TDT 0.6B v2 encoder for captions: 3601 frames = the app's longest piece (30 s plus 3 s each side, 100 frames a second, +1)
  parakeet)    parakeet pke parakeet_tdt_enc.v75.qnn.onnx 6 3601 ;;
  # Sound Search's listening model (LAION CLAP2-M; app file on clap2-1): NPU file next to it
  clap2)       clap2 cl2 clap2m_audio.v75.qnn.onnx 3 ;;
  all)         for m in scnet scnet_l demucs4 demucs6 rofo6; do "$0" "$m"; done ;;
  *)           echo "usage: $0 [scnet|scnet_l|demucs4|demucs6|all]"; exit 2 ;;
esac
