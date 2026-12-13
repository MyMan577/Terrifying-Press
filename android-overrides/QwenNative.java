package com.pressplay.media;

import ai.onnxruntime.*;
import org.json.*;
import java.io.*;
import java.nio.*;
import java.nio.channels.FileChannel;
import java.nio.charset.StandardCharsets;
import java.util.*;

/** Qwen3-ASR 0.6B (ONNX export: conv + transformer encoder, decoder init/step, raw float32 token embeddings). Follows onnx_inference.py. */
final class QwenNative {
    private static final int HID = 1024, AUDIO_START = 151669, AUDIO_END = 151670, AUDIO_PAD = 151676,
            IM_START = 151644, IM_END = 151645, EOT = 151643, NL = 198, SYSTEM = 8948, USER = 872, ASSISTANT = 77091;
    private OrtSession conv, trans, init, step;
    private FloatBuffer embed;
    private String[] vocab;
    private final Map<Integer, Integer> bytes = new HashMap<>();   // GPT-2 byte alphabet -> byte

    synchronized void close() {
        for (OrtSession s : new OrtSession[]{conv, trans, init, step}) if (s != null) try { s.close(); } catch (Throwable ignored) { }
        conv = trans = init = step = null; embed = null; vocab = null;
    }

    private void ensure(OrtEnvironment env, File dir) throws Exception {
        if (step != null) return;
        try {
            conv = Accel.build(env, new File(dir, "encoder_conv.onnx"), false, false);
            trans = Accel.build(env, new File(dir, "encoder_transformer.onnx"), false, true);
            init = Accel.build(env, new File(dir, "decoder_init.int8.onnx"), false, true);
            step = Accel.build(env, new File(dir, "decoder_step.int8.onnx"), false, true);
            try (RandomAccessFile f = new RandomAccessFile(new File(dir, "embed_tokens.bin"), "r")) {
                embed = f.getChannel().map(FileChannel.MapMode.READ_ONLY, 0, f.length()).order(ByteOrder.LITTLE_ENDIAN).asFloatBuffer();
            }
            File tf = new File(dir, "tokenizer.json");
            byte[] raw = new byte[(int) tf.length()];
            try (DataInputStream in = new DataInputStream(new FileInputStream(tf))) { in.readFully(raw); }
            JSONObject root = new JSONObject(new String(raw, StandardCharsets.UTF_8));
            JSONObject v = root.getJSONObject("model").getJSONObject("vocab");
            vocab = new String[151936];
            for (Iterator<String> it = v.keys(); it.hasNext(); ) { String t = it.next(); vocab[v.getInt(t)] = t; }
            JSONArray added = root.getJSONArray("added_tokens");
            for (int i = 0; i < added.length(); i++) {
                JSONObject a = added.getJSONObject(i);
                if (a.getString("content").equals("<asr_text>")) vocab[a.getInt("id")] = "<asr_text>";
            }
            bytes.clear();
            for (int b = 0, n = 0; b < 256; b++) {
                boolean plain = (b >= 33 && b <= 126) || (b >= 161 && b <= 172) || b >= 174;
                bytes.put(plain ? b : 256 + n++, b);
            }
        } catch (Exception e) { close(); throw e; }
    }

    private static FloatBuffer buf(int n) { return ByteBuffer.allocateDirect(n * 4).order(ByteOrder.nativeOrder()).asFloatBuffer(); }

    private float[] row(int id) { float[] r = new float[HID]; FloatBuffer d = embed.duplicate(); d.position(id * HID); d.get(r); return r; }

    private static int argmaxLast(OnnxTensor t) {
        long[] sh = t.getInfo().getShape(); int v = (int) sh[2]; FloatBuffer f = t.getFloatBuffer();
        int off = (int) (sh[1] - 1) * v, best = 0; float m = -Float.MAX_VALUE;
        for (int i = 0; i < v; i++) { float x = f.get(off + i); if (x > m) { m = x; best = i; } }
        return best;
    }

    /** mel: [128, stride] row-major; only the first len frames are real audio. */
    synchronized String run(OrtEnvironment env, File dir, FloatBuffer mel, int stride, int len) throws Exception {
        ensure(env, dir);
        int chunks = (len + 99) / 100, width = Math.min(100, len);
        FloatBuffer in = buf(chunks * 128 * width);
        for (int c = 0; c < chunks; c++) for (int m = 0; m < 128; m++) for (int f = 0; f < width; f++) {
            int g = c * 100 + f; in.put(g < len ? mel.get(m * stride + g) : 0f);
        }
        in.rewind();
        float[] hidden; int tokens = 0, dim;
        try (OnnxTensor t = OnnxTensor.createTensor(env, in, new long[]{chunks, 1, 128, width});
             OrtSession.Result r = conv.run(Collections.singletonMap("padded_mel_chunks", t))) {
            OnnxTensor o = (OnnxTensor) r.get(0);
            long[] sh = o.getInfo().getShape(); int L = (int) sh[1]; dim = (int) sh[2];
            FloatBuffer out = o.getFloatBuffer(); hidden = new float[chunks * L * dim];
            for (int c = 0; c < chunks; c++) {
                int n = Math.min(100, len - c * 100);
                for (int k = 0; k < 3; k++) n = (n - 1) / 2 + 1;
                FloatBuffer d = out.duplicate(); d.position(c * L * dim); d.get(hidden, tokens * dim, n * dim); tokens += n;
            }
        }
        List<Integer> ids = new ArrayList<>(Arrays.asList(IM_START, SYSTEM, NL, IM_END, NL, IM_START, USER, NL, AUDIO_START));
        int audioAt = ids.size();
        for (int i = 0; i < tokens; i++) ids.add(AUDIO_PAD);
        ids.addAll(Arrays.asList(AUDIO_END, IM_END, NL, IM_START, ASSISTANT, NL));
        int seq = ids.size();
        FloatBuffer emb = buf(seq * HID);
        FloatBuffer h = buf(tokens * dim); h.put(hidden, 0, tokens * dim); h.rewind();
        FloatBuffer mask = buf(tokens * tokens);
        Map<String, OnnxTensor> feed = new HashMap<>();
        try (OnnxTensor ht = OnnxTensor.createTensor(env, h, new long[]{tokens, dim});
             OnnxTensor mt = OnnxTensor.createTensor(env, mask, new long[]{1, 1, tokens, tokens})) {
            feed.put("hidden_states", ht); feed.put("attention_mask", mt);
            try (OrtSession.Result r = trans.run(feed)) {
                FloatBuffer audio = ((OnnxTensor) r.get(0)).getFloatBuffer();
                for (int i = 0; i < seq; i++) if (ids.get(i) != AUDIO_PAD) { emb.position(i * HID); emb.put(row(ids.get(i))); }
                emb.position(audioAt * HID); emb.put(audio);
            }
        }
        emb.rewind();
        LongBuffer pos = ByteBuffer.allocateDirect(seq * 8).order(ByteOrder.nativeOrder()).asLongBuffer();
        for (int i = 0; i < seq; i++) pos.put(i, i);
        feed.clear();
        OrtSession.Result res;
        try (OnnxTensor e = OnnxTensor.createTensor(env, emb, new long[]{1, seq, HID});
             OnnxTensor p = OnnxTensor.createTensor(env, pos, new long[]{1, seq})) {
            feed.put("input_embeds", e); feed.put("position_ids", p);
            res = init.run(feed);
        }
        ByteArrayOutputStream text = new ByteArrayOutputStream();
        try {
            for (int n = 0; n < 256; n++) {
                int next = argmaxLast((OnnxTensor) res.get(0));
                if (next == IM_END || next == EOT) break;
                String tk = next < vocab.length ? vocab[next] : null;
                if ("<asr_text>".equals(tk)) text.reset();          // drop the "language X" preamble
                else if (tk != null) for (int i = 0; i < tk.length(); i++) { Integer b = bytes.get((int) tk.charAt(i)); if (b != null) text.write(b); }
                FloatBuffer one = buf(HID); one.put(row(next)); one.rewind();
                LongBuffer at = ByteBuffer.allocateDirect(8).order(ByteOrder.nativeOrder()).asLongBuffer(); at.put(0, seq + n);
                try (OnnxTensor e = OnnxTensor.createTensor(env, one, new long[]{1, 1, HID});
                     OnnxTensor p = OnnxTensor.createTensor(env, at, new long[]{1, 1})) {
                    feed.clear();
                    feed.put("input_embeds", e); feed.put("position_ids", p);
                    feed.put("past_keys", (OnnxTensor) res.get(1)); feed.put("past_values", (OnnxTensor) res.get(2));
                    OrtSession.Result nr = step.run(feed);
                    res.close(); res = nr;
                }
            }
        } finally { res.close(); }
        return new String(text.toByteArray(), StandardCharsets.UTF_8).trim();
    }
}
