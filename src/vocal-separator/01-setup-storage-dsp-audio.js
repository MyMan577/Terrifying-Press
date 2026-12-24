/* Stem separator + smart tagger + Whisper lyrics for the player.
   Tagger extras: BPM, key, mood heads (public Essentia ONNX, optional checkbox), saved tags, search, smart playlists, auto-EQ, more-like-this.
   Lyrics: Whisper via transformers.js (needs internet the first time).
   Stem separator for the player. Models live on Hugging Face, app lives on GitHub.
   1) Set HF_BASE.  2) Upload the model files (names in MODELS below) to that repo.
   3) <script src="./vocal-separator.js" defer></script> before </body> in index.html. */
(() => {
  const HF_BASE = 'https://huggingface.co/Myman577/Splitter/resolve/main/';
  const SP4 = 'https://huggingface.co/Best-Practice/spleeter-4stems-onnx/resolve/main/';   // fallback host if a 4-stem file isn't in HF_BASE
  // Official UVR5 model release (settings from UVR's mdx_model_data/model_data.json). GitHub sends no CORS headers,
  // so these files can only be downloaded by the Android app (Java); models marked nativeOnly are hidden in the browser.
  const UVR = 'https://github.com/TRvlvr/model_repo/releases/download/all_public_uvr_models/';
  const RF = 'https://github.com/MyMan577/Terrifying-Press/releases/download/rofo-cpu-1/';
  const SPEEDWORKS = 'https://github.com/MyMan577/Terrifying-Press/releases/download/speedworks-1/';   // Speedworks test files (tuned models)
  // Speedworks "2x faster": the models with a version tuned for STFT steps twice their own: [its model id, its file, name for messages]
  const SPEEDWORKS_2X = {
    rofo_viperx: ['rofo_viperx_c2', 'bsrofo_vocals_viperx_c2.onnx', 'ViperX'],
    rofo_kim: ['rofo_kim_c2', 'melrofo_vocals_kim_c2.onnx', 'Kim'],
  };
  // Speedworks "quicker SW": BS-RoFormer SW with its rotary step written with half the sums (tools/npu/rofo_export.py sw_rs): the same
  // math, so the same stems up to rounding; its own files (Speedworks release; NPU file in Accel.PREBUILT). [model id, file, name]
  const SPEEDWORKS_RS = { rofo6: ['rofo6_rs', 'bsrofo_sw_rs.onnx', 'SW'] };
  // MVSep Mega (ZFTurbo and MVSep, MIT): one BS-RoFormer for 53 instruments, cut in parts by tools/npu/rofo_export.py: a shared trunk
  // (mega.onnx, spectrogram -> band features) and a small head per instrument (mega_<name>.onnx, band features -> its mask). Each
  // instrument is downloaded on its own from the Mega menu in the Stems panel; a split runs the trunk once per group of heads.
  const MG = 'https://github.com/MyMan577/Terrifying-Press/releases/download/mega-cpu-1/';
  const MEGA_INST = ['accordion', 'acoustic-guitar', 'back-vocal', 'banjo', 'bass', 'bassoon', 'bells', 'bowed_strings', 'brass', 'cello',
    'clarinet', 'congas', 'digital-piano', 'dobro', 'double-bass', 'drums', 'electric-guitar', 'flute', 'french-horn', 'glockenspiel',
    'guitar', 'harmonica', 'harp', 'harpsichord', 'hh', 'keys', 'kick', 'lead-vocal', 'mandolin', 'marimba', 'oboe', 'organ', 'percussion',
    'piano', 'saxophone', 'sitar', 'snare', 'strings', 'synth', 'tambourine', 'timpani', 'toms', 'triangle', 'trombone', 'trumpet', 'tuba',
    'ukulele', 'viola', 'violin', 'vocal', 'wind', 'wind-chimes', 'woodwind'];   // the order of the model's mask estimators
  // Track names. The broad ones say so, because they overlap the narrow ones (Guitar holds both guitars, Vocals all the voices).
  const MEGA_NAMES = { 'back-vocal': 'Backing vocals', 'lead-vocal': 'Lead vocals', vocal: 'All vocals', hh: 'Hi-hat', guitar: 'All guitars',
    strings: 'All strings', wind: 'All winds', keys: 'All keys', percussion: 'Percussion', drums: 'Drum kit', 'bowed_strings': 'Bowed strings' };
  const megaName = k => MEGA_NAMES[k] || (k[0].toUpperCase() + k.slice(1)).replace(/[-_]/g, ' ');
  // Instruments the person downloaded (Mega menu), in the model's order
  const megaPicked = () => { let a = []; try { a = (localStorage.getItem('ppvMegaInst') || '').split(','); } catch (e) {} return MEGA_INST.filter(k => a.includes(k)); };
  // One MDX pass of a multi-stem set. key: where the file is stored (shared with the 2-stem model of the same file, so nothing downloads twice).
  const KL = (set, stem, nfft, dimT) => ({ kind: 'mdx', key: 'mx_kl' + set + '_' + stem, file: UVR + 'kuielab_' + set + '_' + stem + '.onnx', stem: stem[0].toUpperCase() + stem.slice(1), nfft, dimF: 2048, dimT, comp: 1.035 });
  // Demucs FT (StemSplitio's ONNX export, MIT: same exporter and format as htdemucs.onnx, which is byte-identical to theirs):
  // four fine-tuned copies of the network, each trusted for one stem only (the Demucs "htdemucs_ft" bag).
  const FT = st => ({ kind: 'demucs', key: 'dft_' + st, file: 'https://huggingface.co/StemSplitio/htdemucs-ft-onnx/resolve/main/htdemucs_ft_' + st + '_fp16weights.onnx',
    sources: ['drums', 'bass', 'other', 'vocals'], stems: st === 'vocals' ? ['Vocals', 'Instrumental'] : [st[0].toUpperCase() + st.slice(1)] });
  // UVR VR models (v5.1, 4 bands; ONNX by LeeAeron, pinned): their band settings, from UVR's model data (4band_v3 / 4band_v3_sn).
  const VRB = (cc) => ({ bins: 672, pre_filter_start: 668, pre_filter_stop: 672, offset: 64, window: 512, bands: [
    { sr: 7350, hl: 80, n_fft: 640, crop_start: 0, crop_stop: 85, hpf_start: 0, hpf_stop: 0, lpf_start: 25, lpf_stop: 53 },
    { sr: 7350, hl: 80, n_fft: 320, crop_start: 4, crop_stop: 87, hpf_start: 25, hpf_stop: 12, lpf_start: 31, lpf_stop: 62 },
    { sr: 14700, hl: 160, n_fft: 512, crop_start: 17, crop_stop: 216, hpf_start: 48, hpf_stop: 24, lpf_start: 139, lpf_stop: 210 },
    { sr: 44100, hl: 480, n_fft: 960, crop_start: 78, crop_stop: 383, hpf_start: 130, hpf_stop: 86, lpf_start: 0, lpf_stop: 0, convert_channels: cc }] });
  const VRF = 'https://huggingface.co/LeeAeron/uvr_vr/resolve/d1cd356c2e04ab8756735124719eef8d3d071079/';
  // DrumSep MDX23C as a pass (Drum kit, 6 parts and the Custom blend step): n_fft 2048, hop 512, 1024 bins, 256 frames, parts in the model's order.
  // overlap 0.75 (the authors' default, 4 tries per spot): chunks overlap and are cross-faded. On 7 test grooves (tools/npu/drumsep_check.py, SEED 7)
  // against no overlap: kick 9.0 -> 11.1 dB, snare 7.9 -> 9.4, cymbals 6.9 -> 7.4, for about 3x the model time (0.5: 10.0, 8.8, 7.2 at 1.8x)
  const DS6 = { kind: 'drumsep', arch: 'mdx23c', key: 'drumsep6', file: RF + 'drumsep6_mdx23c.onnx', nfft: 2048, hop: 512, dimF: 1024, dimT: 256, overlap: 0.75, stems: ['Kick', 'Snare', 'Toms', 'Hi-hat', 'Ride', 'Crash'] };
  // DrumSep 5 parts (jarredou, MDX23C; no license stated, so non-commercial like DS6): kick, snare, toms, hi-hat, and ride and crash as one
  // Cymbals. Same design and settings as DS6 (tools/npu/mdx23c_export.py reads them from its config); stems in the model's own order.
  const DS5 = { kind: 'drumsep', arch: 'mdx23c', key: 'drumsep5', file: RF + 'drumsep5_mdx23c.onnx', nfft: 2048, hop: 512, dimF: 1024, dimT: 256, overlap: 0.75, stems: ['Kick', 'Snare', 'Toms', 'Hi-hat', 'Cymbals'] };
  const MODELS = {
    spleeter2: { label: 'Fast · 2 stems (~80 MB)', kind: 'spleeter', files: { vocals: 'spleeter-vocals.onnx', accomp: 'spleeter-accompaniment.onnx' }, sources: [] },
    spleeter4: { label: 'Spleeter · 4 stems (~79 MB)', kind: 'sp4', files: { vocals: 'vocals.fp16.onnx', drums: 'drums.fp16.onnx', bass: 'bass.fp16.onnx', other: 'other.fp16.onnx' }, sources: ['vocals', 'drums', 'bass', 'other'] },
    spleeter5: { label: 'Spleeter · 5 stems with piano (~100 MB, app only)', kind: 'sp4', five: true, nativeOnly: true, files: { all: 'https://huggingface.co/PaulChana/divider-models/resolve/main/spleeter_5stems/spleeter_5stems.onnx' }, sources: ['vocals', 'piano', 'drums', 'bass', 'other'] },
    // Middle tier: MDX-Net with 2048 bins, about 3x faster than Voc_FT on CPU, far cleaner than Spleeter.
    mdx_lite:  { label: 'Balanced vocals · MDX-Net Lite (~30 MB)', kind: 'mdx', file: UVR + 'UVR_MDXNET_1_9703.onnx', nativeOnly: true, sources: [], nfft: 6144, dimF: 2048, comp: 1.03 },
    mdx_kara:  { label: 'Karaoke 1 · lead vocal only, keeps backing vocals (~30 MB)', kind: 'mdx', file: UVR + 'UVR_MDXNET_KARA.onnx', nativeOnly: true, sources: [], nfft: 6144, dimF: 2048, comp: 1.035 },
    mdx_voc:   { label: 'Cleaner vocals · MDX-Net (~67 MB)', kind: 'mdx', file: 'UVR-MDX-NET-Voc_FT.onnx', sources: [], nfft: 7680, dimF: 3072, comp: 1.021 },
    // More 2-stem UVR models. swap: the model outputs the instrumental, so the vocals are what is left.
    mdx_kim2:  { label: 'Clearest vocals · Kim Vocal 2 (~64 MB, app only)', kind: 'mdx', file: UVR + 'Kim_Vocal_2.onnx', nativeOnly: true, sources: [], nfft: 7680, dimF: 3072, comp: 1.009 },
    mdx_insthq:{ label: 'Cleanest instrumental · MDX Inst HQ 3 (~64 MB, app only)', kind: 'mdx', file: UVR + 'UVR-MDX-NET-Inst_HQ_3.onnx', nativeOnly: true, sources: [], nfft: 6144, dimF: 3072, comp: 1.022, swap: true },
    mdx_insthq5:{ label: 'Newest instrumental · MDX Inst HQ 5 (~59 MB, app only)', kind: 'mdx', file: UVR + 'UVR-MDX-NET-Inst_HQ_5.onnx', nativeOnly: true, sources: [], nfft: 5120, dimF: 2560, comp: 1.01, swap: true },
    mdx_insthq4:{ label: 'Clean instrumental · MDX Inst HQ 4 (~59 MB, app only)', kind: 'mdx', file: UVR + 'UVR-MDX-NET-Inst_HQ_4.onnx', nativeOnly: true, sources: [], nfft: 5120, dimF: 2560, comp: 1.01, swap: true },
    mdx_kiminst:{ label: 'Clean instrumental · Kim Inst (~67 MB, app only)', kind: 'mdx', file: UVR + 'Kim_Inst.onnx', nativeOnly: true, sources: [], nfft: 7680, dimF: 3072, comp: 1.02, swap: true },
    // Karaoke 2: outputs the instrumental with the backing vocals kept, so the lead vocal is what is left.
    mdx_kara2: { label: 'Karaoke 2 · lead vocal only, keeps backing vocals (~53 MB, app only)', kind: 'mdx', file: UVR + 'UVR_MDXNET_KARA_2.onnx', nativeOnly: true, sources: [], nfft: 5120, dimF: 2048, comp: 1.065, swap: true },
    // Clean-up models (reverb, echo, noise, crowd): the engines still call their two outputs Vocals and Instrumental, so out gives the names
    // the app shows and saves instead (engine name -> name). The cleaned sound is first; the removed sound is never taken for a voice or a band part.
    // Reverb HQ (FoxJoy): outputs the reverb. Reverb (engine: Vocals) = the reverb that was removed, No reverb (engine: Instrumental) = the song without it.
    // It hears reverb as what differs between left and right, so reverb that is the same in both channels (mono) stays.
    mdx_reverb:{ label: 'Remove reverb · Reverb HQ (~67 MB, app only)', out: { Instrumental: 'No reverb', Vocals: 'Reverb' }, kind: 'mdx', file: UVR + 'Reverb_HQ_By_FoxJoy.onnx', nativeOnly: true, sources: [], nfft: 6144, dimF: 3072, dimT: 512, comp: 1.035 },
    // Crowd HQ 1: No crowd = the recording with the crowd taken out, Crowd = the crowd that was removed.
    mdx_crowd: { label: 'Remove crowd noise · Crowd HQ 1 (~59 MB, app only)', out: { Instrumental: 'No crowd', Vocals: 'Crowd' }, kind: 'mdx', file: UVR + 'UVR-MDX-NET_Crowd_HQ_1.onnx', nativeOnly: true, sources: [], nfft: 5120, dimF: 2560, comp: 1.0, swap: true },
    demucs4:   { label: 'Best · 4 stems (316 MB)', kind: 'demucs', file: 'htdemucs.onnx',    sources: ['drums', 'bass', 'other', 'vocals'] },
    // Same network and same speed as demucs4, weights stored in half precision: half the download (output within 43-70 dB of the full file).
    demucs4s:  { label: 'Best · 4 stems, smaller download (166 MB)', kind: 'demucs', file: 'https://huggingface.co/adowu/htdemucs-onnx/resolve/main/htdemucs_fp16weights.onnx', sources: ['drums', 'bass', 'other', 'vocals'] },
    demucs6:   { label: '6 stems + guitar/piano (~316 MB)', kind: 'demucs', file: 'htdemucs_6s.onnx', sources: ['drums', 'bass', 'other', 'vocals', 'guitar', 'piano'] },
    // BS-RoFormer SW (jarredou, CC BY-NC-SA 4.0): 6 stems, rewritten for the Snapdragon NPU (tools/npu/rofo_export.py); the file is built
    // and published with the NPU version (npu-prebuilt-5). STFT, masks and iSTFT run in Java (StemNative.rofo).
    rofo6:     { label: '6 stems, cleanest · BS-RoFormer SW (~360 MB + 640 MB NPU version, app only)', kind: 'rofo', nativeOnly: true, file: 'https://github.com/MyMan577/Terrifying-Press/releases/download/npu-prebuilt-5/bsrofo_sw.onnx', sources: ['bass', 'drums', 'other', 'vocals', 'guitar', 'piano'] },
    // BS Conformer (Medium; ZFTurbo, Music-Source-Separation-Training v1.0.18, MIT): BS-RoFormer's band split and mask estimators around
    // Conformer blocks, 4 stems in the model's order. MUSDB18 test SDR 9.18 avg, Multisong 8.84. Exported by tools/npu/rofo_export.py (conf),
    // app file and NPU file (256-frame pieces) on rofo-cpu-1. STFT hop 512, so hop is given (that also sends sources: Instrumental = all but vocals).
    rofo_conf: { label: '4 stems, clean and small · BS Conformer (~160 MB + 250 MB NPU version, app only)', kind: 'rofo', nativeOnly: true, hop: 512, sources: ['drums', 'bass', 'other', 'vocals'], file: RF + 'bsconf_4stem.onnx' },
    // 1-stem RoFormers: Snapdragon 8 Gen 3 NPU via ready-made files (npu-prebuilt-6), else CPU. Exported by tools/npu/rofo_export.py, published by .github/workflows/rofo-models.yml.
    // StemNative.rofo with hop (Mel-Band: 441) and Instrumental = the song minus the model's stem (swap: the stem is the Instrumental).
    rofo_kim:  { label: 'Cleanest vocals · Mel-Band RoFormer Kim (~470 MB, slow, app only)', kind: 'rofo', nativeOnly: true, hop: 441, sources: ['vocals'], file: RF + 'melrofo_vocals_kim.onnx' },
    rofo_kara: { label: 'Karaoke · BS-RoFormer, lead vocal only (~116 MB, slow, app only)', kind: 'rofo', nativeOnly: true, hop: 512, sources: ['vocals'], file: RF + 'bsrofo_karaoke.onnx' },
    // dereverb: the model gives the voice without reverb; with swap that is the engine's Instrumental (No reverb) and the reverb is its Vocals (Reverb)
    rofo_derev:{ label: 'Remove reverb · Mel-Band RoFormer dereverb (~470 MB, slow, app only)', out: { Instrumental: 'No reverb', Vocals: 'Reverb' }, kind: 'rofo', nativeOnly: true, hop: 441, swap: true, sources: ['vocals'], file: RF + 'melrofo_dereverb.onnx' },
    // MDX23C InstVoc HQ (UVR, TFC-TDF-Net v3): rewritten as spectrogram in, Vocals spectrogram out (tools/npu/mdx23c_export.py), so it runs
    // on the MDX-Net path (8192-point FFT, 4096 bins, 256 frames); NPU file in npu-prebuilt-6. On the CPU: about as clean as Kim's RoFormer and nearly 3x faster.
    mdx23c:    { label: 'Clean vocals · MDX23C InstVoc HQ (~225 MB, app only)', kind: 'mdx', nativeOnly: true, sources: [], file: RF + 'mdx23c_instvoc_hq.onnx', nfft: 8192, dimF: 4096, dimT: 256, comp: 1.0 },
    // ViperX 1297: the BS-RoFormer that started the RoFormer line in UVR (vocals SDR 12.97 against Kim's 11.4 on its test set).
    rofo_viperx:{ label: 'Vocals · BS-RoFormer ViperX 1297 (~350 MB, slow, app only)', kind: 'rofo', nativeOnly: true, hop: 441, sources: ['vocals'], file: RF + 'bsrofo_vocals_viperx.onnx' },
    // denoise (aufr33): the model gives the sound without noise; with swap that is the engine's Instrumental (No noise) and the noise its Vocals (Noise)
    rofo_denoise:{ label: 'Remove noise · Mel-Band RoFormer denoise (~470 MB, slow, app only)', out: { Instrumental: 'No noise', Vocals: 'Noise' }, kind: 'rofo', nativeOnly: true, hop: 441, swap: true, sources: ['vocals'], file: RF + 'melrofo_denoise.onnx' },
    // crowd (aufr33, viperx): the model gives the crowd, so Crowd (engine: Vocals) = the crowd and No crowd (engine: Instrumental) = the recording without it
    rofo_crowd:{ label: 'Remove crowd noise · Mel-Band RoFormer crowd (~470 MB, slow, app only)', out: { Instrumental: 'No crowd', Vocals: 'Crowd' }, kind: 'rofo', nativeOnly: true, hop: 441, sources: ['vocals'], file: RF + 'melrofo_crowd.onnx' },
    // Male/female (Sucial, CC BY-NC-SA 4.0): splits a vocal (best a Vocals stem) into the male and the female voices. stems replaces
    // the usual Vocals/Instrumental pair: Java finds each stem by its lower-case name in sources.
    rofo_mf:   { label: 'Male / female voices · BS-RoFormer (~270 MB, slow, app only)', kind: 'rofo', nativeOnly: true, hop: 441, sources: ['male', 'female'], stems: ['Male', 'Female'], file: RF + 'bsrofo_male_female.onnx' },
    // Guitar (becruily, Mel-Band RoFormer, dim 256, depth 4; no license stated, used non-commercially like SW): one stem, the guitars, so
    // Guitar (engine: Vocals) = the guitars and No guitar (engine: Instrumental) = the song without them. A small model made for guitar only;
    // compared with SW's and Mega's guitars by tools/npu/guitar_check.py. NPU file on rofo-cpu-1 (build.sh rofo_guitar).
    rofo_guitar:{ label: 'Guitar, cleanest · Mel-Band RoFormer by becruily (~@@MB@@ MB, app only)', out: { Instrumental: 'No guitar', Vocals: 'Guitar' }, kind: 'rofo', nativeOnly: true, hop: 441, sources: ['guitar'], file: RF + 'melrofo_guitar_becruily.onnx' },
    // BandIt v2 (Watcharasupat, Wu and Orife, Netflix; code Apache-2.0, weights CC BY-SA 4.0, zenodo.org/records/12701995, the multilingual
    // checkpoint): splits a film's or video's sound into speech, music and effects (Java finds each stem by its lower-case name in sources,
    // in the model's order). A 48 kHz mono model: sr has Java resample the song to 48 kHz and each stem back, and left and right go through
    // it as a pair. Snapdragon 8 Gen 3: NPU version with its GRUs written out step by step (build.sh rofo_bandit, 2.7 s pieces); cpu: other
    // phones never try to compile it for the NPU. Exported by tools/npu/bandit_export.py (CPU: 8 s pieces); both files on rofo-cpu-1.
    bandit:    { label: 'Speech, music, effects · BandIt v2 for films and videos (~75 MB + 240 MB NPU version, app only)', kind: 'rofo', nativeOnly: true, hop: 512, sr: 48000, cpu: true, sources: ['speech', 'music', 'effects'], stems: ['Speech', 'Music', 'Effects'], file: RF + 'bandit_v2_dme.onnx' },
    // UVR VR models, run by StemNative.vr (UVR's band pipeline in Java); the network on the NPU with npu-prebuilt-6's files, else CPU. invert: the file written from the model is the
    // removed part (echo, reverb; engine: Vocals) and the other stem the input minus it (engine: Instrumental), so the top end above the models' 17.5 kHz stays in the cleaned stem.
    vr_deecho: { label: 'Remove echo · UVR De-Echo Normal (~127 MB, app only)', out: { Instrumental: 'No echo', Vocals: 'Echo' }, kind: 'vr', nativeOnly: true, sources: [], file: VRF + 'UVR-De-Echo-Normal.onnx', vr: VRB(''), invert: true },
    vr_deecho_a:{ label: 'Remove echo, stronger · UVR De-Echo Aggressive (~127 MB, app only)', out: { Instrumental: 'No echo', Vocals: 'Echo' }, kind: 'vr', nativeOnly: true, sources: [], file: VRF + 'UVR-De-Echo-Aggressive.onnx', vr: VRB(''), invert: true },
    vr_dereverb:{ label: 'Remove echo and reverb · UVR DeEcho-DeReverb (~223 MB, app only)', out: { Instrumental: 'No echo or reverb', Vocals: 'Echo and reverb' }, kind: 'vr', nativeOnly: true, sources: [], file: VRF + 'UVR-DeEcho-DeReverb.onnx', vr: VRB(''), invert: true },
    // BVE: the model's own stem is the backing vocals; Lead = the input minus them (and keeps the top end).
    vr_bve:    { label: 'Lead / backing vocals · UVR BVE (~223 MB, app only)', kind: 'vr', nativeOnly: true, sources: [], stems: ['Lead', 'Backing'], file: VRF + 'UVR-BVE-4B_SN-44100-1.onnx', vr: VRB('stereo_n'), sstem: 'Backing', ostem: 'Lead' },
    // SCNet (starrytong/SCNet, MIT; int8 ONNX by audiojs): a small 4-stem model; the STFT runs in Java, the network on the NPU. (SCNet Large was removed: not worth keeping.)
    // On the S24 Ultra it is not faster than Demucs on the NPU and usually not cleaner, so it is not offered as the quick pick.
    mega:      { label: 'Mega · pick from 53 instruments, each downloaded on its own (BS-RoFormer, app only)', kind: 'mega', nativeOnly: true, file: MG + 'mega_trunk.onnx', sources: [] },
    scnet:     { label: 'Small 4 stems · SCNet (~13 MB, app only)', kind: 'scnet', nativeOnly: true, file: 'https://huggingface.co/audiojs/scnet/resolve/e71bcdb42bce1d62b7fae25ba90fcbcf90f73f46/scnet.int8.onnx', sources: ['drums', 'bass', 'other', 'vocals'] },
    // ---- Multi-stem sets (Android app): several models run one after another, each gives its own stems. ----
    // kuielab: the MDX-Net models that won the 2021 Music Demixing Challenge (one small model per stem; A has longer chunks).
    // Demucs FT: four runs of the full network (NPU: ready-made files in npu-prebuilt-6 for Snapdragon 8 Gen 3). Instrumental = the song minus the FT vocals.
    dft4:      { label: 'Best 4 stems, slow · Demucs FT (~660 MB, app only)', kind: 'multi', nativeOnly: true, sources: ['drums', 'bass', 'other', 'vocals'],
                 passes: [FT('vocals'), FT('drums'), FT('bass'), FT('other')] },
    // Drum kit: Demucs (the small file, so it shares its download and NPU version with demucs4s) splits the song, then DrumSep v2
    // (inagoy's HDemucs drum model fine-tuned by Gridshift, 10 s re-export by Acapellas; MIT) splits its drums. DrumSep: NPU with its ready-made file (Snapdragon 8 Gen 3), else CPU.
    // Drum kit, 6 parts: the same Demucs, then DrumSep MDX23C (aufr33 and jarredou, ep 141, TFC-TDF-Net v3; the authors state no license, so it
    // is treated as non-commercial, like SW). Kick, snare, toms, hi-hat, ride and crash. MVSep's drum test: kick 18.3, snare 13.6, toms 13.3 dB
    // against the older DrumSep's 14.1, 8.4 and 5.7. The app's MDX path with hop 512 and all six parts out (StemNative.mdxStems); exported by
    // tools/npu/mdx23c_export.py (drumsep6) on rofo-cpu-1 (NPU file next to it, build.sh mdx23c_drumsep6) and compared with DrumSep v2 by tools/npu/drumsep_check.py.
    // Drum kit, 5 parts: the same Demucs, then DrumSep 5 parts (DS5). On jarredou's 150-song drum test: kick 16.7, snare 11.5, toms 12.3,
    // hi-hat 4.0, ride + crash 6.4 dB, against DS6's 14.5, 9.8, 10.6, 3.2 and 6.1; tools/npu/drumsep_check.py compares all three here.
    drumkit5:  { label: 'Drum kit, 5 parts, cleanest · kick, snare, toms, hi-hat, cymbals + 4 stems (~380 MB, app only)', kind: 'multi', nativeOnly: true,
                 sources: ['drums', 'bass', 'other', 'vocals', 'kick', 'snare', 'toms', 'hi-hat', 'cymbals'],
                 passes: [{ kind: 'demucs', key: 'demucs4s', file: 'https://huggingface.co/adowu/htdemucs-onnx/resolve/main/htdemucs_fp16weights.onnx', sources: ['drums', 'bass', 'other', 'vocals'], stems: ['Vocals', 'Instrumental', 'Drums', 'Bass', 'Other'] }, DS5] },
    drumkit6:  { label: 'Drum kit, 6 parts · kick, snare, toms, hi-hat, ride, crash + 4 stems (~380 MB, app only)', kind: 'multi', nativeOnly: true,
                 sources: ['drums', 'bass', 'other', 'vocals', 'kick', 'snare', 'toms', 'hi-hat', 'ride', 'crash'],
                 passes: [{ kind: 'demucs', key: 'demucs4s', file: 'https://huggingface.co/adowu/htdemucs-onnx/resolve/main/htdemucs_fp16weights.onnx', sources: ['drums', 'bass', 'other', 'vocals'], stems: ['Vocals', 'Instrumental', 'Drums', 'Bass', 'Other'] }, DS6] },
    drumkit:   { label: 'Drum kit, older · kick, snare, cymbals, toms + 4 stems (~330 MB, app only)', kind: 'multi', nativeOnly: true, sources: ['drums', 'bass', 'other', 'vocals', 'kick', 'snare', 'cymbals', 'toms'],
                 passes: [{ kind: 'demucs', key: 'demucs4s', file: 'https://huggingface.co/adowu/htdemucs-onnx/resolve/main/htdemucs_fp16weights.onnx', sources: ['drums', 'bass', 'other', 'vocals'], stems: ['Vocals', 'Instrumental', 'Drums', 'Bass', 'Other'] },
                          { kind: 'drumsep', key: 'drumsep2', file: 'https://huggingface.co/Acapellas/drumsep-v2-onnx/resolve/main/drumsep_v2_w10_f16w.onnx', stems: ['Kick', 'Snare', 'Cymbals', 'Toms'] }] },
    mdx4_b:    { label: 'Quick 4 stems · MDX-Net B (~110 MB, app only)', kind: 'multi', nativeOnly: true, sources: ['vocals', 'drums', 'bass', 'other'],
                 passes: [KL('b', 'vocals', 6144, 256), KL('b', 'drums', 4096, 128), KL('b', 'bass', 16384, 256), KL('b', 'other', 8192, 256)] },
    mdx4_a:    { label: '4 stems · MDX-Net A, longer context (~119 MB, app only)', kind: 'multi', nativeOnly: true, sources: ['vocals', 'drums', 'bass', 'other'],
                 passes: [KL('a', 'vocals', 6144, 512), KL('a', 'drums', 4096, 512), KL('a', 'bass', 16384, 512), KL('a', 'other', 8192, 512)] },
    // DrumSep on its own: takes a drum track, so it is offered as a Custom blend step only (blendOnly; Drum kit above is it after Demucs)
    drumsep5:  { label: 'Drum parts, 5, cleanest · DrumSep 5 parts, for a Drums stem (~220 MB, app only)', kind: 'multi', nativeOnly: true, blendOnly: true, sources: ['kick', 'snare', 'toms', 'hi-hat', 'cymbals'], stems: DS5.stems.slice(), passes: [DS5] },
    drumsep6:  { label: 'Drum parts, 6 · DrumSep MDX23C, for a Drums stem (~220 MB, app only)', kind: 'multi', nativeOnly: true, blendOnly: true, sources: ['kick', 'snare', 'toms', 'hi-hat', 'ride', 'crash'], stems: DS6.stems.slice(), passes: [DS6] },
    drumsep:   { label: 'Drum parts, older · DrumSep v2, for a Drums stem (~170 MB, app only)', kind: 'multi', nativeOnly: true, blendOnly: true, sources: ['kick', 'snare', 'cymbals', 'toms'], stems: ['Kick', 'Snare', 'Cymbals', 'Toms'],
                 passes: [{ kind: 'drumsep', key: 'drumsep2', file: 'https://huggingface.co/Acapellas/drumsep-v2-onnx/resolve/main/drumsep_v2_w10_f16w.onnx', stems: ['Kick', 'Snare', 'Cymbals', 'Toms'] }] },
    // The person's own mix of the models above (03b-custom-blend.js): its stems and files follow the blend that is chosen
    blend:     { label: 'Custom blend · mix models your own way (app only)', kind: 'blend', nativeOnly: true, sources: [] }
  };
  const ORT = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/';
  const SR = 44100, N = 4096, HOP = 1024, T = 512, F = 1024, BINS = N / 2 + 1, PAD = N - HOP, DEMUCS_SEG = 343980, CTX = 64;
  const cap = w => w[0].toUpperCase() + w.slice(1);
  // ORT/emscripten often throws a bare number or an object with no .message, which showed up as "undefined".
  const OOM_HINT = ' Most likely the device ran out of memory: pick a lighter model (Fast 2 stems or Spleeter 4), set Optimization to Medium/Max, close other tabs, then retry.';
  let engineDead = false;                                             // set when the wasm engine aborts: it cannot be revived without reloading the page
  const errText = e => {
    if (e == null) return 'Unknown error.' + OOM_HINT;
    if (typeof e === 'number') return 'The audio engine crashed (code ' + e + ').' + OOM_HINT;
    let m = e.message || (typeof e === 'string' ? e : '');
    if (!m) { try { m = JSON.stringify(e); } catch(x){ if (typeof ppCaught === "function") ppCaught(x); } if (!m || m === '{}') m = String(e); }
    if (/abort|assertions|out of memory|memory access|alloc|bad_alloc|RangeError/i.test(m)) m += OOM_HINT;
    return m;
  };
  // Optimization levels, each one includes the one below it. [0] = off.
  //  1 Light  : the big RAM hogs only (CPU only, low-RAM download, basic graph optimization)
  //  2 Medium : + lean ONNX runtime, pauses between chunks, skip work for stems you didn't tick
  //  3 Max    : + longer pauses, UI yields inside the DSP loops, screen wake lock
  const LEVELS = [null,
    { name: 'Light', info: 'Basic savings: lowest memory use.', blob: true, lean: false, pause: [0, 0], skip: false, ye: 0, wake: false },
    { name: 'Medium', info: 'Light, plus short pauses and skipping unused stems.', blob: true, lean: true, pause: [80, 150], skip: true, ye: 0, wake: false },
    { name: 'Max', info: 'Medium, plus longer pauses and keeping the screen awake. Slowest, safest.', blob: true, lean: true, pause: [250, 400], skip: true, ye: 64, wake: true }
  ];
  // Custom level (option 4): the person picks each setting. Stored as JSON under ppvCustom.
  const CUSTOM_DEFAULT = { threads: 0, rest: 0, lean: false, skip: true, smooth: false, wake: false, blob: false, spin: false, less: true, burst: false, pipe: true };
  const customLoad = () => { try { return Object.assign({}, CUSTOM_DEFAULT, JSON.parse(localStorage.getItem('ppvCustom') || '{}')); } catch (e) { return Object.assign({}, CUSTOM_DEFAULT); } };
  const customLevel = () => {
    const c = customLoad(), d = Math.max(0, Math.min(1, (+c.rest || 0) / 100));     // rest = % of each chunk's working time spent idle
    return { name: 'Custom', custom: true, info: 'Custom mix. Pick each setting below.', blob: !!c.blob, lean: !!c.lean, skip: !!c.skip, ye: c.smooth ? 64 : 0, wake: !!c.wake,
      threads: Math.max(0, +c.threads || 0), spin: !!c.spin, less: !!c.less, burst: !!c.burst, pipe: !!c.pipe, duty: d, pause: [Math.round(500 * d), Math.round(800 * d)] };   // native sleeps via duty, the web path via the pause values (ms)
  };

  // ---------- native ONNX bridge (Android app only; the web version is unchanged) ----------
  const NATIVE = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
  const NP = NATIVE ? window.Capacitor.Plugins.OnnxSeparator : null;
  let curStatus = null;
  if (NATIVE) {
    // The separator only needs ort.Tensor from ORT; the real inference happens natively.
    if (!window.ort) window.ort = { Tensor: class { constructor(type, data, dims) { this.type = type; this.data = data; this.dims = dims; } } };
    NP.addListener('download', e => { if (curStatus) curStatus('Downloading ' + e.id.replace(/^sp[45]?_/, '') + ' ' + e.percent + '%'); });
  }
  const toB64Slow = f32 => {
    const u = new Uint8Array(f32.buffer, f32.byteOffset, f32.byteLength); let s = '';
    for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
    return btoa(s);
  };
  const fromB64Slow = b64 => { const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new Float32Array(u.buffer); };
  // Base64 done by the browser's own native code instead of a JavaScript loop over every byte (these tensors are megabytes).
  // If the WebView refuses either trick it switches to the loops above and stays there.
  let b64Fast = true;
  const toB64 = async f32 => {
    if (b64Fast) {
      try {
        const url = await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result)); fr.onerror = () => rej(fr.error); fr.readAsDataURL(new Blob([f32])); });
        const i = url.indexOf(','); if (i > 0) return url.slice(i + 1);
      } catch (e) { b64Fast = false; }
    }
    return toB64Slow(f32);
  };
  const fromB64 = async b64 => {
    if (b64Fast) {
      try { const buf = await (await fetch('data:application/octet-stream;base64,' + b64)).arrayBuffer(); if (buf.byteLength % 4 === 0) return new Float32Array(buf); }
      catch (e) { b64Fast = false; }
    }
    return fromB64Slow(b64);
  };
  async function nativeFetch(key, file, status) {
    if (window.ppNet && !ppNet.ok('models')) throw new Error('Cannot download ' + String(file).split('/').pop() + '. ' + ppNet.why('models'));
    const urls = /^https?:/.test(file) ? [file] : [HF_BASE + file, SP4 + file];   // same fallback as the web path
    let last = null;
    for (const url of urls) {
      try { curStatus = status; await NP.download({ id: key, url }); curStatus = null; return; }
      catch (e) { last = e; }
    }
    curStatus = null;
    const why = errText(last);
    if (/\b(401|403)\b/.test(why) && /huggingface\.co/.test(file)) throw new Error('Download refused for ' + file.split('/').pop() + ': Hugging Face wants a signed-in account for this model. Pick another one.');
    throw new Error('Download failed for ' + file + ': ' + why);
  }
  // NNAPI (phone GPU/NPU) for everything except Demucs, whose transformer ops run better on CPU. The Java side falls back to CPU by itself.
  // The tiny classifier heads (a few hundred KB) lose time compiling for NNAPI and copying data over: CPU is faster for them.
  const cpuOnly = new Set((() => { try { return JSON.parse(localStorage.getItem('ppvCpuOnly') || '[]'); } catch (e) { return []; } })());   // models whose NNAPI output came back NaN: always CPU
  const markCpu = key => { cpuOnly.add(key); try { localStorage.setItem('ppvCpuOnly', JSON.stringify([...cpuOnly])); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); } };
  const hasBad = d => { if (!d || !d.length) return true; const st = Math.max(1, (d.length / 512) | 0); for (let i = 0; i < d.length; i += st) if (!Number.isFinite(d[i])) return true; return !Number.isFinite(d[d.length - 1]); };
  const wantNnapi = key => { if (cpuOnly.has(key) || /^demucs/.test(key) || /^(tgh_|tg_hinst$|tg_hvoice$|tg_hgenre$|tg_effnet$|tg_effstyle$|tg_mn10$|tg_beat$|tg_adtof$|tg_swift$|tg_bpitch$|ww_)/.test(key)) return false;   // tagger models stay on CPU: NNAPI fp16 blurs the embedding and the in-graph log-mel, so every score came out weak
     try { return localStorage.getItem('ppvNnapi') !== '0'; } catch (e) { return true; } };
  const b64Memo = new WeakMap();
  // Where the tagging models ran ("NPU", "CPU"), for the tagging status line: "Listening on the NPU + CPU…".
  const tagHw = new Set();
  const tagOn = () => !tagHw.size ? '' : ' on the ' + (tagHw.size > 1 ? 'NPU + CPU' : [...tagHw][0]);
  const tagSay = f => t => f(String(t).replace(/^(Listening|Analysing sound|Analyzing sound)(?! on the )/, m => m + tagOn()));
  async function nativeSession(key) {
    let info = await NP.load({ id: key, nnapi: wantNnapi(key), tune: false });
    tagHw.add(/npu|nnapi|gpu/i.test(String(info.accel)) ? 'NPU' : 'CPU');   // no NNAPI-vs-CPU timing pass: the NaN check below already falls back to CPU if NNAPI misbehaves
    window.__ppLastSep = ' (on ' + info.accel + ')';
    const once = async feed => {
      const t = Object.values(feed)[0];
      let b = null;
      const small = /^(tgh_|tg_hinst$|tg_hvoice$|tg_hgenre$)/.test(key);   // the ~10 classifier heads all get the very same embedding: encode it once
      if (small) b = b64Memo.get(t.data);
      if (!b) { b = await toB64(t.data); if (small) b64Memo.set(t.data, b); }
      const r = await NP.run({ id: key, data: b, dims: Array.from(t.dims) });
      return { name: r.outputName, data: await fromB64(r.data), dims: r.dims };
    };
    return {
      inputNames: [info.inputName], outputNames: [info.outputName],
      run: async feed => {
        let o = await once(feed);
        if (hasBad(o.data) && wantNnapi(key)) {                      // NNAPI (fp16) overflowed: reload this model on the CPU and redo the call
          console.warn('NaN from NNAPI for', key, '- switching to CPU');
          markCpu(key); try { await NP.unload({ id: key }); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); }
          info = await NP.load({ id: key, nnapi: false });
          o = await once(feed);
        }
        if (hasBad(o.data)) throw new Error('model ' + key + ' returned invalid numbers');
        return { [o.name]: { data: o.data, dims: o.dims } };
      },
      release: () => { NP.unload({ id: key }).catch(() => {}); }
    };
  }

  // ---------- model storage (own IndexedDB, survives sw.js cache cleanup) ----------
  const idb = () => new Promise((res, rej) => {
    const r = indexedDB.open('ppSpleeterDB', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('models');
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
  const idbGet = async k => { const db = await idb(); return new Promise((res, rej) => { const q = db.transaction('models').objectStore('models').get(k); q.onsuccess = () => res(q.result || null); q.onerror = () => rej(q.error); }); };
  const idbPut = async (k, v) => { const db = await idb(); return new Promise((res, rej) => { const tx = db.transaction('models', 'readwrite'); tx.objectStore('models').put(v, k); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); };
  const idbDel = async k => { const db = await idb(); return new Promise((res, rej) => { const tx = db.transaction('models', 'readwrite'); tx.objectStore('models').delete(k); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); };
  // [storage key, file name] pairs a model needs
  const parts = id => { const m = MODELS[id]; return m.kind === 'blend' ? blendParts(blendCur()) : m.kind === 'spleeter' ? Object.entries(m.files).map(([k, f]) => ['sp_' + k, f]) : m.kind === 'sp4' ? Object.entries(m.files).map(([k, f]) => [(m.five ? 'sp5_' : 'sp4_') + k, f]) : m.kind === 'multi' ? m.passes.map(p => [p.key, p.file]) : m.kind === 'mega' ? [[id, m.file]].concat(megaPicked().map(k => ['mega_' + k, MG + 'mega_' + k + '.onnx'])) : [[id, m.file]]; };
  const legacyKey = k => k.replace('sp_', '');                      // v1 stored spleeter files as 'vocals'/'accomp'
  const getPart = async k => { const v = (await idbGet(k)) || (k.startsWith('sp_') ? await idbGet(legacyKey(k)) : null); return v instanceof Blob ? v.arrayBuffer() : v; };

  async function fetchPart(key, file, onProgress, low) {
    const abs = /^https?:/.test(file), alt = !abs && /^(vocals|drums|bass|other)(\.fp16)?\.onnx$/.test(file) ? SP4 + file : null;
    let r = await fetch(abs ? file : HF_BASE + file, { mode: 'cors' }).catch(e => { if (!alt) throw e; return { ok: false }; });
    if (!r.ok && alt) r = await fetch(alt, { mode: 'cors' });
    if (!r.ok) throw new Error('Download failed (' + r.status + ') for ' + file + '. Is it uploaded to the public HF repo?');
    const total = +r.headers.get('content-length') || 0, rd = r.body.getReader();
    if (low) {                                                       // chunks -> Blob: IndexedDB keeps it on disk instead of cloning 316 MB of RAM
      const bl = []; let n = 0;
      for (;;) { const { done, value } = await rd.read(); if (done) break; bl.push(value); n += value.length; onProgress && onProgress(n, total); }
      await idbPut(key, new Blob(bl)); return;
    }
    let out = total ? new Uint8Array(total) : null, chunks = [], got = 0;   // preallocate: avoids a 2x memory spike on the 316 MB files
    for (;;) {
      const { done, value } = await rd.read(); if (done) break;
      if (out && got + value.length <= out.length) out.set(value, got); else { if (out) { chunks.push(out.subarray(0, got)); out = null; } chunks.push(value); }
      got += value.length; onProgress && onProgress(got, total);
    }
    if (!out) { out = new Uint8Array(got); let o = 0; for (const c of chunks) { out.set(c, o); o += c.length; } }
    await idbPut(key, out.buffer);
  }

  // ---------- DSP ----------
  const cosT = new Float32Array(N / 2), sinT = new Float32Array(N / 2), rev = new Uint16Array(N);
  for (let i = 0; i < N / 2; i++) { cosT[i] = Math.cos(2 * Math.PI * i / N); sinT[i] = -Math.sin(2 * Math.PI * i / N); }
  for (let i = 0, b = Math.log2(N); i < N; i++) { let r = 0; for (let j = 0; j < b; j++) r |= ((i >> j) & 1) << (b - 1 - j); rev[i] = r; }
  const win = new Float32Array(N); for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N); // periodic Hann
  function fft(re, im) {
    for (let i = 0; i < N; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let size = 2; size <= N; size <<= 1) {
      const half = size >> 1, step = N / size;
      for (let s = 0; s < N; s += size) for (let k = 0, w = 0; k < half; k++, w += step) {
        const a = s + k, b = a + half, wr = cosT[w], wi = sinT[w];
        const tr = re[b] * wr - im[b] * wi, ti = re[b] * wi + im[b] * wr;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
      }
    }
  }
  // A yield to the page between steps. Not setTimeout: with the app in the background Android slows timers to one a
  // second, and after a few minutes to one a minute, which made background tagging crawl. A message is not slowed.
  const tickCh = new MessageChannel(), tickQ = [];
  tickCh.port1.onmessage = () => { const r = tickQ.shift(); if (r) r(); };
  const tick = () => new Promise(r => { tickQ.push(r); tickCh.port2.postMessage(0); });

  // ---------- pacing: rest when the phone is hot ----------
  // Call after a unit of heavy work (a batch, a slice, a track). Sleeps a share of that unit's own time when the phone is warm.
  // In the Android app the thermal reading comes from the native side. Anywhere else (no thermal data) it watches for the chip slowing
  // down: a unit much slower than the fastest unit of the same kind (per `size`) means throttling, so it rests.
  const EASE_BEST = {}; let thermalDead = false;
  async function ease(workMs, rest, key, size) {
    let f = rest || 0;
    if (NATIVE && NP && !thermalDead) { try { f = Math.max(f, (await NP.thermal()).factor || 0); } catch (e) { thermalDead = true; } }
    if (key && workMs > 400) {
      const per = workMs / (size || 1), b = EASE_BEST[key];
      if (!b || per < b) EASE_BEST[key] = per;
      else if (per > b * 1.6) f = Math.max(f, Math.min(1, (per / b - 1.6) / 1.4));
    }
    const ms = Math.min(8000, workMs * f);
    if (ms > 20) await sleepMs(ms);
  }
  // A rest that keeps its length with the app in the background: the page's own timers are slowed to once a minute
  // there, a worker's are not. Falls back to setTimeout if a worker cannot start.
  let sleepW = null, sleepN = 0; const sleepCb = new Map();
  function sleepMs(ms){
    return new Promise(r => {
      try {
        if (!sleepW){ sleepW = new Worker(URL.createObjectURL(new Blob(['onmessage=e=>setTimeout(()=>postMessage(e.data[0]),e.data[1])'], { type: 'text/javascript' }))); sleepW.onmessage = e => { const f = sleepCb.get(e.data); sleepCb.delete(e.data); if (f) f(); }; }
        const id = ++sleepN; sleepCb.set(id, r); sleepW.postMessage([id, ms]);
      } catch (e) { setTimeout(r, ms); }
    });
  }

  // 2:1 decimation 32 kHz -> 16 kHz with a 63-tap half-band low-pass (only 33 taps are non-zero), so ONE decode feeds both taggers.
  const HB = (() => {
    const n = 63, c = 31, ix = [], w = []; let sum = 0;
    for (let i = 0; i < n; i++) {
      const k = i - c; if (k !== 0 && k % 2 === 0) continue;                  // every even tap but the center is exactly zero
      const h = (k === 0 ? 0.5 : Math.sin(Math.PI * k / 2) / (Math.PI * k)) * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / (n - 1)));
      ix.push(k); w.push(h); sum += h;
    }
    return { ix: Int16Array.from(ix), w: Float32Array.from(w.map(v => v / sum)) };
  })();
  function down2(a, start, n) {                                                // n output samples; output i sits at input sample start + 2i
    const out = new Float32Array(n), L = a.length, ix = HB.ix, w = HB.w, T = ix.length;
    for (let i = 0; i < n; i++) {
      const p = start + 2 * i; let s = 0;
      if (p >= 31 && p + 31 < L) for (let t = 0; t < T; t++) s += a[p + ix[t]] * w[t];
      else for (let t = 0; t < T; t++) { const j = p + ix[t]; if (j >= 0 && j < L) s += a[j] * w[t]; }
      out[i] = s;
    }
    return out;
  }
  // The few 5 s windows the AudioSet tagger looks at (same positions as before), cut from an already decoded 32 kHz track.
  function audiosetWindows(x) {
    const W = 160000, nW = Math.max(1, Math.min(6, Math.floor(x.length / W))), out = [];   // 5 s at 32 kHz: the fixed input length of mn10_as.onnx (160000 samples)
    for (let w = 0; w < nW; w++) {
      const wav = new Float32Array(W), st = x.length > W ? Math.floor((x.length - W) * (w + 0.5) / nW) : 0;
      wav.set(x.subarray(st, st + W)); out.push(wav);
    }
    return out;
  }
  // Finds the stretches of a clip that hold speech or singing, so silence (intros, gaps, instrumental breaks) is never sent to Whisper.
  // Returns [[startSec, endSec], ...]. Gaps under 4 s stay inside a stretch, each stretch gets 1.5 s of padding, and if less than
  // 10% would be skipped (or the clip is too quiet to judge) the whole clip is returned unchanged.
  function speechRegions(x, sr) {
    const dur = x.length / sr, F = Math.round(sr * 0.5), n = Math.floor(x.length / F);
    if (n < 16) return [[0, dur]];
    const rms = new Float32Array(n);
    for (let i = 0; i < n; i++) { let s = 0; const a = i * F; for (let j = 0; j < F; j++) { const v = x[a + j]; s += v * v; } rms[i] = Math.sqrt(s / F); }
    const ref = Array.from(rms).sort((u, v) => u - v)[Math.floor(n * 0.9)];
    if (!(ref > 0.002)) return [[0, dur]];
    const thr = ref * 0.035, HOLD = 8, PAD = 3, spans = [];
    let a = -1, last = -1;
    for (let i = 0; i < n; i++) {
      if (rms[i] <= thr) continue;
      if (a >= 0 && i - last > HOLD) { spans.push([a, last]); a = -1; }
      if (a < 0) a = i;
      last = i;
    }
    if (a >= 0) spans.push([a, last]);
    if (!spans.length) return [[0, dur]];
    const out = [];
    for (const [u, v] of spans) {
      const s0 = Math.max(0, u - PAD) * 0.5, s1 = v + PAD + 1 >= n ? dur : Math.min(dur, (v + PAD + 1) * 0.5);
      if (out.length && s0 <= out[out.length - 1][1] + 0.01) out[out.length - 1][1] = Math.max(out[out.length - 1][1], s1); else out.push([s0, s1]);
    }
    const kept = out.reduce((m, r) => m + r[1] - r[0], 0);
    return kept > dur * 0.9 ? [[0, dur]] : out;
  }

  // pcm: [L, R] Float32Array at 44.1k. Finished audio is streamed to sink(vocals:[L,R], accomp:[L,R], startSample) one
  // segment at a time, so peak RAM stays flat. Without a sink it collects everything and returns {vocals, accomp}.
  // o.ctx   : frames of context the model sees on each side of a segment but doesn't keep (hides the seams between segments)
  // o.shift : also run a copy of the audio delayed by this many samples and average both (cuts artifacts, ~2x time)
  async function separate(pcm, sessions, onProgress, sharp = 1, sink, o = {}) {
    const { pause = 0, need = null, ye = 0, ctx = 0, shift = 0 } = o;
    const len = pcm[0].length, D = shift, Te = T - 2 * ctx, passes = D ? [0, D] : [0], np = passes.length;
    let L = PAD + len + PAD + D; L += (HOP - ((L - N) % HOP)) % HOP;
    const nFrames = (L - N) / HOP + 1, SEG = Te * HOP, RB = SEG + N + D;
    const nSeg = Math.max(Math.ceil(nFrames / Te), Math.ceil((PAD + len + D) / SEG));
    let full = null;
    if (!sink) {
      full = { vocals: [new Float32Array(len), new Float32Array(len)], accomp: [new Float32Array(len), new Float32Array(len)] };
      sink = (v, a, at) => { for (let c = 0; c < 2; c++) { full.vocals[c].set(v[c], at); full.accomp[c].set(a[c], at); } };
    }
    const outV = [new Float32Array(RB), new Float32Array(RB)], outA = [new Float32Array(RB), new Float32Array(RB)];   // rolling: index 0 = padded sample s*SEG - D
    const re = new Float32Array(N), im = new Float32Array(N), m = new Float32Array(BINS);
    const specRe = [new Float32Array(T * BINS), new Float32Array(T * BINS)], specIm = [new Float32Array(T * BINS), new Float32Array(T * BINS)];
    const x = new Float32Array(2 * T * F);
    for (let s = 0; s < nSeg; s++) {
      const fr0 = s * Te - ctx;
      if (s * Te < nFrames) for (let pi = 0; pi < np; pi++) {
        const sh = passes[pi];
        x.fill(0); specRe.forEach(a => a.fill(0)); specIm.forEach(a => a.fill(0));
        for (let c = 0; c < 2; c++) for (let t = 0; t < T; t++) {
          const fr = fr0 + t; if (fr < 0) continue; if (fr >= nFrames) break;
          const o0 = fr * HOP - PAD - sh, src = pcm[c];
          for (let i = 0; i < N; i++) { const j = o0 + i; re[i] = (j >= 0 && j < len ? src[j] : 0) * win[i]; im[i] = 0; }
          fft(re, im);
          for (let k = 0; k < BINS; k++) { specRe[c][t * BINS + k] = re[k]; specIm[c][t * BINS + k] = im[k]; }
          for (let k = 0; k < F; k++) x[c * T * F + t * F + k] = Math.hypot(re[k], im[k]);
          if (ye && (t + 1) % ye === 0) await tick();
        }
        const mkFeed = () => ({ x: new ort.Tensor('float32', x.slice(), [2, 1, T, F]) });   // a copy per run: the engine may take ownership of (detach) what it is given
        const V = (await sessions.vocals.run(mkFeed())).y.data;
        await tick();
        const A = sessions.accomp ? (await sessions.accomp.run(mkFeed())).y.data : null;
        for (let c = 0; c < 2; c++) for (let t = ctx; t < T - ctx; t++) {      // only the center frames are kept
          const fr = fr0 + t; if (fr >= nFrames) break;
          const base = c * T * F + t * F;
          for (let k = 0; k < F; k++) {
            if (A) { const v2 = V[base + k] ** 2, a2 = A[base + k] ** 2; m[k] = (v2 + 5e-11) / (v2 + a2 + 1e-10); }
            else m[k] = Math.min(1, V[base + k] / Math.max(x[base + k], 1e-9));
          }
          if (sharp !== 1) for (let k = 0; k < F; k++) { const a = Math.pow(m[k], sharp), b = Math.pow(1 - m[k], sharp); m[k] = a / (a + b + 1e-12); } // sharpen: less bleed, more artifacts
          let avg = 0; for (let k = F - 64; k < F; k++) avg += m[k]; avg /= 64;
          for (let k = F; k < BINS; k++) m[k] = avg;           // Spleeter zeroes >11kHz; hold the mask instead
          for (let pass = 0; pass < 2; pass++) {
            if (need && !(pass ? need.a : need.v)) continue;     // stem not requested: skip its inverse FFT
            const out = pass ? outA : outV;
            for (let k = 0; k < BINS; k++) {
              const g = pass ? 1 - m[k] : m[k], r = specRe[c][t * BINS + k] * g, i = specIm[c][t * BINS + k] * g;
              re[k] = r; im[k] = -i;                            // conj for inverse-via-forward
              if (k > 0 && k < N / 2) { re[N - k] = r; im[N - k] = i; }
            }
            fft(re, im);
            const bo = (t - ctx) * HOP + D - sh, ob = out[c];     // the delayed pass is written back at its true position
            for (let i = 0; i < N; i++) ob[bo + i] += (re[i] / N) * win[i] / 1.5;
          }
          if (ye && (t + 1) % ye === 0) await tick();
        }
        onProgress && onProgress(Math.min(1, (s * np + pi + 1) / (nSeg * np)));
        await tick(); if (pause) await new Promise(r => setTimeout(r, pause));
      }
      // buffer index 0 = padded sample s*SEG - D; everything before index SEG is final now. Hand it off, then slide.
      const a = Math.max(0, s * SEG - D - PAD), b = Math.min(len, (s + 1) * SEG - D - PAD);
      if (b > a) {
        const bs = a + PAD + D - s * SEG, sc = 1 / np, cut = ob => { const r = ob.slice(bs, bs + b - a); if (np > 1) for (let i = 0; i < r.length; i++) r[i] *= sc; return r; };
        sink(outV.map(cut), outA.map(cut), a);
      }
      for (const ob of outV.concat(outA)) { ob.copyWithin(0, SEG, RB); ob.fill(0, RB - SEG); }
    }
    onProgress && onProgress(1);
    return full;
  }

  // ---------- audio in/out ----------
  async function decode(url) {
    const buf = await (await fetch(url)).arrayBuffer();
    const ctx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: SR });
    const ab = await ctx.decodeAudioData(buf); ctx.close && ctx.close();
    const l = ab.getChannelData(0), r = ab.numberOfChannels > 1 ? ab.getChannelData(1) : l;
    return [l, r];                                                       // views into the AudioBuffer, no extra copy
  }
  const i16 = f => { const o = new Int16Array(f.length); for (let i = 0; i < f.length; i++) { const v = Math.max(-1, Math.min(1, f[i])); o[i] = v < 0 ? v * 32768 : v * 32767; } return o; };
  // Mutes the gaps between sung lines. Follows the vocal level, compares it with a slowly decaying recent peak,
  // and fades the stem down while it stays far below that peak. Keeps its state across chunks; edits chunks in place.
  const GATES = [null, { thr: 0.02, floor: 0.1 }, { thr: 0.05, floor: 0.03 }, { thr: 0.1, floor: 0 }];   // Gentle, Normal, Strong
  // Where the Vocals stem is really sung, for the app's native engines (which cannot run makeGate on a stream). Loudness is read in 50 ms
  // blocks and compared with the stem's own loud level (95th percentile of the whole song, so a long solo does not lower the bar the way
  // makeGate's slowly fading peak does). Blocks above the level's threshold are sung; gaps up to 0.6 s join; each span starts 0.15 s early and
  // ends 0.3 s late. Returns [[start, end], ...] in seconds, or [[-10, -9]] (mute everything) when the stem is silent.
  function gateSpans(x, sr, level) {
    const g = GATES[level]; if (!g || !x || !x.length) return null;
    const B = Math.max(1, Math.round(0.05 * sr)), n = Math.ceil(x.length / B), rms = new Float32Array(n);
    for (let i = 0; i < n; i++) { const a = i * B, b = Math.min(x.length, a + B); let q = 0; for (let j = a; j < b; j++) q += x[j] * x[j]; rms[i] = Math.sqrt(q / Math.max(1, b - a)); }
    const ref = Array.from(rms).sort((p, q) => p - q)[Math.floor(n * 0.95)] || 0;
    if (ref < 2e-4) return [[-10, -9]];
    const thr = g.thr * ref, out = [];
    for (let i = 0; i < n;) {
      if (rms[i] < thr) { i++; continue; }
      let j = i, gap = 0, end = i + 1;
      while (j < n && gap <= 12) { if (rms[j] >= thr) { end = j + 1; gap = 0; } else gap++; j++; }   // 12 blocks = 0.6 s
      const a = Math.max(0, i * 0.05 - 0.15), b = end * 0.05 + 0.3, l = out[out.length - 1];
      if (l && a <= l[1]) l[1] = Math.max(l[1], b); else out.push([a, b]);
      i = end;
    }
    return out.length ? out : [[-10, -9]];
  }
  const intersectSpans = (A, B) => { const o = []; let i = 0, j = 0; while (i < A.length && j < B.length) { const a = Math.max(A[i][0], B[j][0]), b = Math.min(A[i][1], B[j][1]); if (b > a) o.push([a, b]); if (A[i][1] < B[j][1]) i++; else j++; } return o.length ? o : [[-10, -9]]; };
  function makeGate(level) {
    const g = GATES[level]; if (!g) return null;
    const k = ms => 1 - Math.exp(-1 / (ms / 1000 * SR)), kEnvA = k(1), kEnvR = k(50), kGainA = k(4), kGainR = k(120), refDecay = Math.pow(0.5, 1 / (60 * SR)), holdN = Math.round(0.15 * SR);
    let env = 0, ref = 0, gain = 1, hold = 0;
    return {
      process(Lc, Rc) {
        for (let i = 0; i < Lc.length; i++) {
          const a = Math.max(Math.abs(Lc[i]), Math.abs(Rc[i]));
          env += (a - env) * (a > env ? kEnvA : kEnvR);
          ref = Math.max(env, ref * refDecay);
          if (env >= g.thr * ref) hold = holdN; else if (hold > 0) hold--;
          const target = hold > 0 ? 1 : g.floor;
          gain += (target - gain) * (target > gain ? kGainA : kGainR);
          Lc[i] *= gain; Rc[i] *= gain;
        }
      }
    };
  }

