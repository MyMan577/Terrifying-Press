package com.pressplay.media;

import android.os.Process;
import android.util.Base64;

import ai.onnxruntime.OnnxTensor;
import ai.onnxruntime.OrtEnvironment;
import ai.onnxruntime.OrtSession;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;
import org.json.JSONObject;

import androidx.core.content.ContextCompat;
import android.content.Intent;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.FloatBuffer;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Runs ONNX models natively with ONNX Runtime (multi-threaded, XNNPACK when available).
 * JavaScript sends tensors as base64 float32 and gets base64 float32 back.
 */
@CapacitorPlugin(name = "OnnxSeparator")
public class OnnxSeparatorPlugin extends Plugin {

    private final Map<String, Accel.Sess> sessions = new HashMap<>();
    private OrtEnvironment env;

    @Override
    public void load() {
        Accel.init(getContext());
        Mem.init(getContext());
        // Kept (warm) stem models give their memory back as soon as the phone asks for it
        getContext().getApplicationContext().registerComponentCallbacks(new android.content.ComponentCallbacks2() {
            @Override public void onTrimMemory(int level) {
                if (level == android.content.ComponentCallbacks2.TRIM_MEMORY_UI_HIDDEN) return;   // only the screen went away: keep them for the timer
                if (level >= android.content.ComponentCallbacks2.TRIM_MEMORY_RUNNING_LOW) Accel.dropWarm();
            }
            @Override public void onLowMemory() { Accel.dropWarm(); }
            @Override public void onConfigurationChanged(android.content.res.Configuration c) { }
        });
        Accel.stageListener = note -> {                   // live NPU steps (download progress, loading, CPU fallback) on the page
            JSObject e = new JSObject();
            e.put("fraction", 0.0);
            e.put("note", note);
            notifyListeners("progress", e);
        };
        Accel.runListener = (model, accel, sec, why, failed, switched) -> {   // where the first piece really ran (or why it failed), for a toast at the start
            JSObject e = new JSObject();
            e.put("model", model);
            e.put("accel", accel);
            if (sec >= 0) e.put("firstSec", sec);
            if (why != null) e.put("why", why);
            e.put("failed", failed);
            e.put("switched", switched);
            notifyListeners("ran", e);
        };
    }

    private synchronized OrtEnvironment env() {
        if (env == null) env = Accel.env();
        return env;
    }

    private File modelFile(String id) {
        File dir = new File(getContext().getFilesDir(), "models");
        dir.mkdirs();
        if (id.startsWith("qw/")) {                                   // Qwen's .onnx files look for their .data files by exact name
            new File(dir, "qw").mkdirs();
            return new File(dir, id);
        }
        return new File(dir, id + (id.startsWith("lm_") ? ".litertlm" : ".onnx"));
    }

    /** The last NPU failure's full text, saved when it happened, so it can be read and copied after a crash. */
    @PluginMethod
    public void lastNpuFail(PluginCall call) {
        Accel.init(getContext());
        JSObject r = new JSObject();
        String v = Accel.lastNpuFail(Boolean.TRUE.equals(call.getBoolean("clear", false)));
        if (v != null) r.put("text", v);
        call.resolve(r);
    }

    @PluginMethod
    public void exists(PluginCall call) {
        String id = call.getString("id");
        JSObject r = new JSObject();
        r.put("ready", id != null && modelFile(id).exists() && modelFile(id).length() > 1024);
        call.resolve(r);
    }

    @PluginMethod
    public void remove(PluginCall call) {
        String id = call.getString("id");
        if (id != null) {
            Accel.dropWarm();   // a kept stem model may hold this file
            if (id.equals("ss_audio")) SoundHear.drop(20000);
            unloadById(id);
            if (id.startsWith("llm_")) { llm.cancel(); llm.close(); }
            if (id.startsWith("lm_")) { lite.close(); }
            Accel.qnnCache(modelFile(id)).delete();
            Accel.forgetSlow(modelFile(id));
            Accel.forgetPrebuiltFailure(modelFile(id));
            modelFile(id).delete();
        }
        call.resolve();
    }

    @PluginMethod
    public void download(PluginCall call) {
        final String id = call.getString("id");
        final String url = call.getString("url");
        if (id == null || url == null) { call.reject("id and url are required"); return; }
        new Thread(() -> {
            File out = modelFile(id);
            File tmp = new File(out.getParentFile(), (id.startsWith("qw/") ? out.getName() : id) + ".part");
            try {
                if (out.exists() && out.length() > 1024) { call.resolve(); return; }
                try {                                                    // several connections at once; falls through to the single download if the server cannot do ranges
                    final int[] lastPct = { -1 };
                    FastDownload.fetch(url, tmp, (got, total) -> {
                        int p = (int) (got * 100 / total);
                        if (p != lastPct[0]) {
                            lastPct[0] = p;
                            JSObject e = new JSObject();
                            e.put("id", id);
                            e.put("percent", p);
                            notifyListeners("download", e);
                        }
                    });
                    if (!tmp.renameTo(out)) throw new IOException("Could not save the model file");
                    call.resolve();
                    return;
                } catch (FastDownload.NoRanges nr) {
                    tmp.delete();
                }
                plainDownload(id, url, tmp);
                if (!tmp.renameTo(out)) throw new IOException("Could not save the model file");
                call.resolve();
            } catch (Exception e) {
                tmp.delete();
                call.reject(e.getMessage() != null ? e.getMessage() : e.toString());
            }
        }).start();
    }

    /**
     * One connection, for servers without ranges or small files. A stall ("Read timed out") or a dropped connection is
     * retried a few times, carrying on from the bytes already saved when the server allows it; a 4xx answer is final.
     */
    private void plainDownload(String id, String url, File tmp) throws IOException {
        final int tries = 4;
        long got = 0, total = -1;
        int last = -1;
        byte[] buf = new byte[1 << 16];
        for (int attempt = 1; ; attempt++) {
            HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
            try {
                c.setInstanceFollowRedirects(true);
                c.setConnectTimeout(20000);
                c.setReadTimeout(45000);
                c.setRequestProperty("Accept-Encoding", "identity");
                if (got > 0) c.setRequestProperty("Range", "bytes=" + got + "-");
                c.connect();
                int code = c.getResponseCode();
                if (code == 416) { got = 0; throw new IOException("Download failed (HTTP 416)"); }   // resume refused: start over
                if (code / 100 == 4) throw new FastDownload.HttpError(code);
                if (code / 100 != 2) throw new IOException("Download failed (HTTP " + code + ")");
                boolean resume = got > 0 && code == 206;
                if (!resume) { got = 0; long n = c.getContentLengthLong(); total = n > 0 ? n : -1; }
                try (InputStream in = c.getInputStream(); OutputStream o = new FileOutputStream(tmp, resume)) {
                    int r;
                    while ((r = in.read(buf)) > 0) {
                        o.write(buf, 0, r);
                        got += r;
                        if (total > 0) {
                            int p = (int) (got * 100 / total);
                            if (p != last) {
                                last = p;
                                JSObject e = new JSObject();
                                e.put("id", id);
                                e.put("percent", p);
                                notifyListeners("download", e);
                            }
                        }
                    }
                }
                if (total > 0 && got < total) throw new IOException("Download incomplete");
                return;
            } catch (FastDownload.HttpError e) {
                throw e;
            } catch (IOException e) {
                if (attempt >= tries) throw e;
                FastDownload.pause(attempt);
            } finally { c.disconnect(); }
        }
    }

    private final WhisperNative whisper = new WhisperNative();

    private static int[] ints(JSONArray a) throws org.json.JSONException {
        int[] r = new int[a == null ? 0 : a.length()];
        for (int i = 0; i < r.length; i++) r[i] = a.getInt(i);
        return r;
    }

    /** One 30 s Whisper window: log-mel features in (base64 float32), generated token ids out. Models: <id>.onnx in the models folder. */
    @PluginMethod
    public void whisperRun(PluginCall call) {
        Accel.init(getContext());
        final String encId = call.getString("enc"), decId = call.getString("dec"), b64 = call.getString("mel");
        final JSONArray dimsJ = call.getArray("dims"), langIdsJ = call.getArray("langIds"), supJ = call.getArray("suppress"), bsupJ = call.getArray("beginSuppress");
        if (encId == null || decId == null || b64 == null || dimsJ == null) { call.reject("enc, dec, mel and dims are required"); return; }
        final File ef = modelFile(encId), df = modelFile(decId);
        if (!ef.exists() || !df.exists()) { call.reject("Whisper model not downloaded"); return; }
        final String encFloatId = call.getString("encFloat");                 // optional float encoder for the phone GPU/NPU
        final File ff = encFloatId != null && modelFile(encFloatId).exists() && modelFile(encFloatId).length() > 1024 ? modelFile(encFloatId) : null;
        final WhisperNative.Cfg c = new WhisperNative.Cfg();
        c.sot = call.getInt("sot", 0); c.eot = call.getInt("eot", 0); c.noTs = call.getInt("noTs", 0); c.tsBegin = call.getInt("tsBegin", 0);
        c.task = call.getInt("task", 0); c.lang = call.getInt("lang", 0); c.maxTokens = call.getInt("maxTokens", 224);
        c.useLang = call.getBoolean("useLang", false); c.timestamps = call.getBoolean("timestamps", true);
        new Thread(() -> {
            try { Process.setThreadPriority(5); } catch (Throwable ignored) { }   // before the sessions open, so the ORT thread pool inherits it
            try {
                c.langIds = ints(langIdsJ); c.suppress = ints(supJ); c.beginSuppress = ints(bsupJ);
                byte[] raw = Base64.decode(b64, Base64.NO_WRAP);
                ByteBuffer d = ByteBuffer.allocateDirect(raw.length).order(ByteOrder.nativeOrder());
                d.put(raw);
                d.rewind();
                long[] dims = new long[dimsJ.length()];
                for (int i = 0; i < dims.length; i++) dims[i] = dimsJ.getLong(i);
                whisperMem.begin();
                WhisperNative.Out o;
                try {
                if (!whisperMem.wasLoaded()) Mem.room(whisperMem, ef.length() + df.length());
                o = whisper.run(env(), encId + "|" + decId + (ff != null ? "|gpu" : ""), ef, df, ff, d.asFloatBuffer(), dims, c);
                } finally { whisperMem.end(); }
                JSONArray t = new JSONArray();
                for (int v : o.tokens) t.put(v);
                JSObject r = new JSObject();
                r.put("tokens", t);
                r.put("lang", o.lang);
                r.put("accel", o.accel);
                call.resolve(r);
            } catch (Throwable e) {
                call.reject("Whisper: " + (e.getMessage() != null ? e.getMessage() : e.toString()));
            }
        }).start();
    }

    @PluginMethod
    public void whisperUnload(PluginCall call) {
        whisper.close();
        whisperMem.gone();
        call.resolve();
    }

    // ---------- Parakeet TDT (ParakeetNative): preprocessor + encoder + greedy token-and-duration decoding, all native ----------
    private final ParakeetNative parakeet = new ParakeetNative();

    /** One chunk of 16 kHz mono audio (base64 float32, n samples). Models: <pre>.onnx, <enc>.onnx, <dec>.onnx in the models folder. */
    @PluginMethod
    public void parakeetRun(PluginCall call) {
        Accel.init(getContext());
        final String preId = call.getString("pre"), encId = call.getString("enc"), decId = call.getString("dec"), b64 = call.getString("pcm");
        final int n = call.getInt("n", 0), vocab = call.getInt("vocab", 0), blank = call.getInt("blank", -1);
        final float eager = call.getFloat("eager", 0f);
        final boolean npu = Boolean.TRUE.equals(call.getBoolean("npu", false));   // the ready-made NPU encoder (Snapdragon 8 Gen 3), when asked
        if (preId == null || encId == null || decId == null || b64 == null || n <= 0 || blank < 0) { call.reject("pre, enc, dec, pcm, n and blank are required"); return; }
        final File pf = modelFile(preId), ef = modelFile(encId), df = modelFile(decId);
        if (!pf.exists() || !ef.exists() || !df.exists()) { call.reject("Parakeet model not downloaded"); return; }
        new Thread(() -> {
            try { Process.setThreadPriority(5); } catch (Throwable ignored) { }
            try {
                final String k = preId + "|" + encId + "|" + decId;
                if (!parakeet.loaded(k)) whisper.close();                    // never hold both big models in memory
                byte[] raw = Base64.decode(b64, Base64.NO_WRAP);
                ByteBuffer d = ByteBuffer.allocateDirect(raw.length).order(ByteOrder.nativeOrder());
                d.put(raw);
                d.rewind();
                parakeetMem.begin();
                ParakeetNative.Out o;
                try {
                    if (!parakeetMem.wasLoaded()) Mem.room(parakeetMem, ef.length());
                    o = parakeet.run(env(), k, pf, ef, df, d.asFloatBuffer(), Math.min(n, raw.length / 4), vocab, blank, npu, eager);
                } finally { parakeetMem.end(); }
                JSONArray t = new JSONArray(), f = new JSONArray(), u = new JSONArray();
                for (int i = 0; i < o.tokens.length; i++) { t.put(o.tokens[i]); f.put(o.frames[i]); u.put(o.durs[i]); }
                JSObject r = new JSObject();
                r.put("tokens", t);
                r.put("frames", f);
                r.put("durs", u);
                r.put("nFrames", o.nFrames);
                r.put("accel", o.accel);
                if (o.npuNote != null) r.put("npuNote", o.npuNote);
                call.resolve(r);
            } catch (Throwable e) {
                call.reject("Parakeet: " + (e.getMessage() != null ? e.getMessage() : e.toString()));
            }
        }).start();
    }

    @PluginMethod
    public void parakeetUnload(PluginCall call) {
        parakeet.close();
        parakeetMem.gone();
        call.resolve();
    }

    private final QwenNative qwen = new QwenNative();

    @PluginMethod
    public void qwenRun(PluginCall call) {
        Accel.init(getContext());
        final String b64 = call.getString("mel");
        final int len = call.getInt("len", 0);
        if (b64 == null || len < 8 || len > 3000) { call.reject("mel and len are required"); return; }
        new Thread(() -> {
            try {
                whisper.close(); parakeet.close();
                byte[] raw = Base64.decode(b64, Base64.NO_WRAP);
                ByteBuffer d = ByteBuffer.allocateDirect(raw.length).order(ByteOrder.nativeOrder());
                d.put(raw); d.rewind();
                JSObject r = new JSObject();
                qwenMem.begin();
                try {
                    if (!qwenMem.wasLoaded()) Mem.room(qwenMem, 1_500_000_000L);
                    r.put("text", qwen.run(env(), new File(modelFile("qw/x").getParent()), d.asFloatBuffer(), 3000, len));
                } finally { qwenMem.end(); }
                call.resolve(r);
            } catch (Throwable e) {
                qwen.close();
                call.reject("Qwen: " + (e.getMessage() != null ? e.getMessage() : e.toString()));
            }
        }).start();
    }

    @PluginMethod
    public void qwenUnload(PluginCall call) {
        new Thread(() -> { qwen.close(); qwenMem.gone(); call.resolve(); }).start();
    }

    // ---------- Chat model (LlmNative): tokenizing stays in JS, only token ids cross the bridge ----------
    private final LlmNative llm = new LlmNative();
    private volatile File llmFile = null;      // the chat model that is meant to be loaded: opened again if Mem closed it

    /** Loads a decoder-only ONNX chat model with past_key_values inputs (e.g. SmolLM2 int8). File: <id>.onnx in the models folder. */
    @PluginMethod
    public void llmLoad(PluginCall call) {
        Accel.init(getContext());
        final String id = call.getString("id");
        if (id == null) { call.reject("id is required"); return; }
        final File f = modelFile(id);
        if (!f.exists()) { call.reject("Chat model not downloaded: " + id); return; }
        new Thread(() -> {
            chatMem.begin();
            try { Mem.room(chatMem, f.length()); llm.load(env(), f); llmFile = f; call.resolve(); }
            catch (Throwable e) { llm.close(); llmFile = null; call.reject("Chat model: " + (e.getMessage() != null ? e.getMessage() : e.toString())); }
            finally { chatMem.end(); }
        }).start();
    }

    /** prompt = token ids. Emits "llmToken" {id} for every new token, resolves with all new ids (the stop token is not included). */
    @PluginMethod
    public void llmGenerate(PluginCall call) {
        final JSONArray promptJ = call.getArray("prompt"), eosJ = call.getArray("eos");
        if (promptJ == null || promptJ.length() == 0) { call.reject("prompt is required"); return; }
        if (!llm.loaded() && llmFile == null) { call.reject("Chat model not loaded"); return; }
        final int maxNew = call.getInt("maxNew", 60);
        final Boolean sampleArg = call.getBoolean("sample", true);
        final Double tempArg = call.getDouble("temp", 0.5), topPArg = call.getDouble("topP", 0.9), repArg = call.getDouble("rep", 1.1);
        final boolean sample = sampleArg == null || sampleArg;
        final double temp = tempArg == null ? 0.5 : tempArg, topP = topPArg == null ? 0.9 : topPArg, rep = repArg == null ? 1.1 : repArg;
        final Boolean reuseArg = call.getBoolean("reuse", false);
        final boolean reuse = reuseArg != null && reuseArg;           // Speedworks: keep the chat's memory between messages
        new Thread(() -> {
            try { Process.setThreadPriority(5); } catch (Throwable ignored) { }
            chatMem.begin();
            try {
                final File lf = llmFile;
                if (!llm.loaded() && lf != null) { Mem.room(chatMem, lf.length()); llm.load(env(), lf); }   // closed while idle: open it again
                int[] out = llm.generate(env(), ints(promptJ), maxNew, ints(eosJ), sample, temp, topP, rep, id -> {
                    JSObject e = new JSObject();
                    e.put("id", id);
                    notifyListeners("llmToken", e);
                }, reuse);
                JSONArray t = new JSONArray();
                for (int v : out) t.put(v);
                JSObject r = new JSObject();
                r.put("tokens", t);
                call.resolve(r);
            } catch (Throwable e) {
                call.reject("Chat model: " + (e.getMessage() != null ? e.getMessage() : e.toString()));
            } finally { chatMem.end(); }
        }).start();
    }

    @PluginMethod
    public void llmCancel(PluginCall call) {
        llm.cancel();
        call.resolve();
    }

    @PluginMethod
    public void llmUnload(PluginCall call) {
        llm.cancel();
        llmFile = null;
        new Thread(() -> { llm.close(); chatMem.gone(); call.resolve(); }).start();   // close() waits for a running generate() to stop
    }

    // ---------- Chat model through LiteRT-LM (.litertlm): plain text in, text out, no tokenizer in JS ----------
    private final LiteRtLlm lite = new LiteRtLlm();
    private volatile java.util.concurrent.Callable<String> lmAgain = null;   // loads it as it was loaded last: used if Mem closed it

    // Every big model kept between calls (Mem): how long it may sit unused, and how to close it. The page lets go of the chat
    // model by itself after a while; its time here is only for when the page could not.
    private final Mem.Holder whisperMem = new Mem.Holder("Whisper", 120_000L, whisper::close), parakeetMem = new Mem.Holder("Parakeet", 120_000L, parakeet::close),
            qwenMem = new Mem.Holder("Qwen speech", 120_000L, qwen::close), chatMem = new Mem.Holder("Bloopy's chat", 20 * 60_000L, () -> { lite.close(); llm.close(); }),
            splitMem = new Mem.Holder("stem split", 0, null);

    /** Loads <id>.litertlm (id starts with "lm_"). gpu=true tries the GPU first and falls back to the CPU. Resolves {backend}. */
    @PluginMethod
    public void lmLoad(PluginCall call) {
        final String id = call.getString("id");
        if (id == null) { call.reject("id is required"); return; }
        final File f = modelFile(id);
        if (!f.exists()) { call.reject("Chat model not downloaded: " + id); return; }
        final Boolean g = call.getBoolean("gpu", false);
        final boolean gpu = g != null && g;
        final int threads = call.getInt("threads", 0);
        new Thread(() -> {
            chatMem.begin();
            try {
                File cache = new File(getContext().getCacheDir(), "litertlm");
                cache.mkdirs();
                Mem.room(chatMem, f.length());
                String b = lite.load(f, cache, gpu, threads);
                lmAgain = () -> { Mem.room(chatMem, f.length()); return lite.load(f, cache, gpu, threads); };
                JSObject r = new JSObject();
                r.put("backend", b);
                call.resolve(r);
            } catch (Throwable e) {
                lite.close(); lmAgain = null;
                call.reject("Chat model: " + (e.getMessage() != null ? e.getMessage() : e.toString()));
            } finally { chatMem.end(); }
        }).start();
    }

    /** system (text), history ([{role, text}]), user (text). Emits "lmText" {text} per piece, resolves {text}. */
    @PluginMethod
    public void lmChat(PluginCall call) {
        final String user = call.getString("user");
        if (user == null || user.isEmpty()) { call.reject("user is required"); return; }
        if (!lite.loaded() && lmAgain == null) { call.reject("Chat model not loaded"); return; }
        final String system = call.getString("system", "");
        final JSONArray hj = call.getArray("history");
        final int maxNew = call.getInt("maxNew", 60);
        final Double t = call.getDouble("temp", 0.5), p = call.getDouble("topP", 0.9), r = call.getDouble("rep", 1.1);
        final int topK = call.getInt("topK", 40);
        final Boolean reuseArg = call.getBoolean("reuse", false);
        final boolean reuse = reuseArg != null && reuseArg;           // Speedworks: keep the chat's memory between messages
        new Thread(() -> {
            try { Process.setThreadPriority(5); } catch (Throwable ignored) { }
            chatMem.begin();
            try {
                final java.util.concurrent.Callable<String> again = lmAgain;
                if (!lite.loaded() && again != null) again.call();   // closed while idle: open it again
                List<String[]> hist = new ArrayList<>();
                if (hj != null) for (int i = 0; i < hj.length(); i++) {
                    org.json.JSONObject o = hj.getJSONObject(i);
                    hist.add(new String[] { o.optString("role", "user"), o.optString("text", "") });
                }
                String out = lite.chat(system, hist, user, maxNew, t == null ? 0.5 : t, p == null ? 0.9 : p, topK, r == null ? 1.1 : r, piece -> {
                    JSObject e = new JSObject();
                    e.put("text", piece);
                    notifyListeners("lmText", e);
                }, reuse);
                JSObject res = new JSObject();
                res.put("text", out);
                call.resolve(res);
            } catch (Throwable e) {
                call.reject("Chat model: " + (e.getMessage() != null ? e.getMessage() : e.toString()));
            } finally { chatMem.end(); }
        }).start();
    }

    @PluginMethod
    public void lmCancel(PluginCall call) {
        lite.cancel();
        call.resolve();
    }

    @PluginMethod
    public void lmUnload(PluginCall call) {
        lmAgain = null;
        new Thread(() -> { lite.close(); chatMem.gone(); call.resolve(); }).start();
    }

    // ---------- Translator (Hy-MT3 / Hy-MT2 in .litertlm files): its own engine, so Bloopy's chat model is never swapped out under it ----------
    private final LiteRtLlm liteTr = new LiteRtLlm();
    private volatile String trLoadedId = null;
    private volatile java.util.concurrent.Callable<String> trAgain = null;
    private final Mem.Holder trMem = new Mem.Holder("translator", 300_000L, liteTr::close);

    /** Loads <id>.litertlm for translating (id starts with "lm_"). Already loaded: resolves at once. Resolves {backend}. */
    @PluginMethod
    public void trLoad(PluginCall call) {
        final String id = call.getString("id");
        if (id == null) { call.reject("id is required"); return; }
        final File f = modelFile(id);
        if (!f.exists()) { call.reject("Translator not downloaded: " + id); return; }
        final Boolean g = call.getBoolean("gpu", true);
        final boolean gpu = g == null || g;
        new Thread(() -> {
            trMem.begin();
            try {
                synchronized (liteTr) {
                    if (!id.equals(trLoadedId) || !liteTr.loaded()) {
                        trLoadedId = null;
                        File cache = new File(getContext().getCacheDir(), "litertlm");
                        cache.mkdirs();
                        trAgain = () -> { Mem.room(trMem, f.length()); return liteTr.load(f, cache, gpu, 0); };
                        trAgain.call();
                        trLoadedId = id;
                    }
                }
                JSObject r = new JSObject();
                r.put("backend", liteTr.backend());
                call.resolve(r);
            } catch (Throwable e) {
                liteTr.close(); trLoadedId = null; trAgain = null;
                call.reject("Translator: " + (e.getMessage() != null ? e.getMessage() : e.toString()));
            } finally { trMem.end(); }
        }).start();
    }

    /** One text in, its translation out (a fresh conversation each time, as the Hy-MT models expect). Resolves {text}. */
    @PluginMethod
    public void trRun(PluginCall call) {
        final String prompt = call.getString("prompt");
        if (prompt == null || prompt.isEmpty()) { call.reject("prompt is required"); return; }
        if (!liteTr.loaded() && trAgain == null) { call.reject("Translator not loaded"); return; }
        final int maxNew = call.getInt("maxNew", 512);
        final Double rep = call.getDouble("rep", 1.05);
        new Thread(() -> {
            try { Process.setThreadPriority(5); } catch (Throwable ignored) { }
            trMem.begin();
            try {
                synchronized (liteTr) { if (!liteTr.loaded() && trAgain != null) trAgain.call(); }   // closed while idle: open it again
                String out = liteTr.chat(null, new ArrayList<>(), prompt, maxNew, 0.0, 1.0, 1, rep == null ? 1.05 : rep, null);
                JSObject res = new JSObject();
                res.put("text", out);
                call.resolve(res);
            } catch (Throwable e) {
                call.reject("Translator: " + (e.getMessage() != null ? e.getMessage() : e.toString()));
            } finally { trMem.end(); }
        }).start();
    }

    @PluginMethod
    public void trCancel(PluginCall call) {
        liteTr.cancel();
        call.resolve();
    }

    @PluginMethod
    public void trUnload(PluginCall call) {
        new Thread(() -> { trAgain = null; liteTr.close(); trLoadedId = null; trMem.gone(); call.resolve(); }).start();
    }

    private Throttle thermalProbe;

    /** Lets the page ask how warm the phone is: factor 0 = cool, higher = rest more between units of work. */
    @PluginMethod
    public synchronized void thermal(PluginCall call) {
        if (thermalProbe == null) thermalProbe = new Throttle(getContext(), 0);
        JSObject r = new JSObject();
        r.put("factor", thermalProbe.peek());
        call.resolve(r);
    }

    @PluginMethod
    public void load(PluginCall call) {
        Accel.init(getContext());
        final String id = call.getString("id");
        if (id == null) { call.reject("id is required"); return; }
        final File f = modelFile(id);
        if (!f.exists()) { call.reject("Model not downloaded: " + id); return; }
        final boolean wantNnapi = call.getBoolean("nnapi", false);
        final boolean tune = call.getBoolean("tune", true);   // false = skip the NNAPI vs CPU timing race
        final JSONArray shapeJ = call.getArray("shape");   // optional: lets Accel time NNAPI vs CPU once for this model and keep the winner
        new Thread(() -> {
            try {
                long[] shape = null;
                if (shapeJ != null && shapeJ.length() > 0) { shape = new long[shapeJ.length()]; for (int i = 0; i < shape.length; i++) shape[i] = shapeJ.getLong(i); }
                Accel.Sess x = Accel.open(env(), id, f, wantNnapi, shape, tune);
                synchronized (sessions) {
                    Accel.Sess old = sessions.put(id, x);
                    if (old != null) Accel.close(old);
                }
                JSObject r = new JSObject();
                r.put("inputName", x.inName);
                r.put("outputName", x.outName);
                r.put("accel", x.accel());
                call.resolve(r);
            } catch (Throwable e) {
                call.reject("Could not load model " + id + ": " + (e.getMessage() != null ? e.getMessage() : e.toString()));
            }
        }).start();
    }

    @PluginMethod
    public void run(PluginCall call) {
        final String id = call.getString("id");
        final String b64 = call.getString("data");
        final JSONArray dimsJson = call.getArray("dims");
        final boolean all = Boolean.TRUE.equals(call.getBoolean("all", false));   // every output (Basic Pitch: onsets, notes, contours), not just the first
        new Thread(() -> {
            Accel.Sess x;
            synchronized (sessions) { x = sessions.get(id); }
            if (x == null) { call.reject("Model not loaded: " + id); return; }
            try {
                byte[] raw = Base64.decode(b64, Base64.NO_WRAP);
                ByteBuffer d = ByteBuffer.allocateDirect(raw.length).order(ByteOrder.nativeOrder());
                d.put(raw);
                d.rewind();
                FloatBuffer in = d.asFloatBuffer();
                long[] dims = new long[dimsJson.length()];
                for (int i = 0; i < dims.length; i++) dims[i] = dimsJson.getLong(i);

                JSObject r = runOnce(x, in, dims, all);
                if (r == null && !"CPU".equals(x.accel())) {
                    // NNAPI (fp16) produced NaN/Inf: reopen this model on the plain CPU, keep it there, and redo the call
                    Accel.Sess cpu = Accel.open(env(), id, modelFile(id), false, null);
                    synchronized (sessions) { Accel.Sess old = sessions.put(id, cpu); if (old != null) Accel.close(old); }
                    x = cpu;
                    in.rewind();
                    r = runOnce(x, in, dims, all);
                }
                if (r == null) { call.reject("Model " + id + " returned NaN/Inf"); return; }
                call.resolve(r);
            } catch (Throwable e) {
                call.reject(e.getMessage() != null ? e.getMessage() : e.toString());
            }
        }).start();
    }

    /** Runs one session; returns null when an output holds NaN/Inf. With all, the outputs after the first go in "more" as {data, dims}. */
    private JSObject runOnce(Accel.Sess x, FloatBuffer in, long[] dims, boolean all) throws Exception {
        try (OrtSession.Result res = Accel.run(env(), x, in, dims)) {
            JSObject r = outJson((OnnxTensor) res.get(0));
            if (r == null) return null;
            r.put("outputName", x.outName);
            if (all && res.size() > 1) {
                JSONArray more = new JSONArray();
                for (int k = 1; k < res.size(); k++) { JSObject o = outJson((OnnxTensor) res.get(k)); if (o == null) return null; more.put(o); }
                r.put("more", more);
            }
            return r;
        }
    }

    /** One float output as base64 little-endian data and its dims; null when it holds NaN/Inf. */
    private static JSObject outJson(OnnxTensor out) throws Exception {
        FloatBuffer ob = out.getFloatBuffer();
        int n = ob.remaining();
        for (int i = 0; i < n; i++) { float v = ob.get(ob.position() + i); if (Float.isNaN(v) || Float.isInfinite(v)) return null; }
        byte[] ba = new byte[n * 4];
        ByteBuffer.wrap(ba).order(ByteOrder.LITTLE_ENDIAN).asFloatBuffer().put(ob);   // one copy out
        JSONArray od = new JSONArray();
        for (long dd : out.getInfo().getShape()) od.put(dd);
        JSObject r = new JSObject();
        r.put("data", Base64.encodeToString(ba, Base64.NO_WRAP));
        r.put("dims", od);
        return r;
    }

    /** Tells the page when the ready-made NPU graph is downloaded (first time only, instead of compiling it on the phone). */
    private void prebuiltNote(File mf, boolean nnapi) {
        if (!nnapi || !Accel.qnn() || Accel.qnnCache(mf).exists() || Accel.prebuilt(mf) == null) return;
        JSObject e = new JSObject();
        e.put("fraction", 0.0);
        e.put("note", "Downloading the ready-made NPU version of this model (first time only, no compiling on the phone)…");
        notifyListeners("progress", e);
    }

    /** Tells the page when a model is about to be compiled for the NPU (first time only). */
    private void npuNote(String key, File mf, boolean nnapi) {
        prebuiltNote(mf, nnapi);
        if (!Accel.npuCompiles(key, mf, nnapi)) return;
        JSObject e = new JSObject();
        e.put("fraction", 0.0);
        e.put("note", "Preparing the NPU for this model (first time only, up to " + (Accel.qnnLimitMs(mf) / 60000 + 1) + " min; it uses the CPU if that takes too long)…" + why(mf));
        notifyListeners("progress", e);
    }

    private static String why(File mf) { String w = Accel.noPrebuiltWhy(mf); return w.isEmpty() ? "" : " [" + w + "]"; }

    /** Tells the page when Demucs is about to compile for the NPU (first time only, up to a few minutes). */
    private void demucsNote(String key, File mf, boolean nnapi) {
        prebuiltNote(mf, nnapi);
        if (!Accel.demucsCompiles(key, mf, nnapi)) return;
        JSObject e = new JSObject();
        e.put("fraction", 0.0);
        e.put("note", "Preparing Demucs for the NPU (first time only, up to " + (Accel.NPU_LIMIT_S / 60 + 1) + " minutes; it uses the CPU if that takes too long)…" + why(mf));
        notifyListeners("progress", e);
    }

    /**
     * Whole separation in Java (decode, STFT, model, masks, WAV out) for Spleeter 4 stems and MDX-Net.
     * kind "demucs": model, sources (model order). kind "sp4": prefix ("sp4_" or "sp4f_"), stems = wanted names. kind "mdx": model, nfft, dimF, dimT, comp, swap.
     * kind "scnet": model (SCNet spectrogram graph; stems from drums, bass, other, vocals).
     * kind "rofo": model (RoFormer mask graph), sources (default bass, drums, other, vocals, guitar, piano: BS-RoFormer SW), hop
     * (STFT hop, default 512; Mel-Band RoFormer 441), sr (the model's sample rate, default 44100; BandIt v2 48000), cpu (the NPU
     * only through a ready-made file, never compiled on the phone). A 1-stem model's other output is the mix minus its stem; swap puts its stem
     * in Instrumental and the rest in Vocals (dereverb: Instrumental = the song without reverb).
     * kind "multi": passes = [{kind:"mdx", model, nfft, dimF, dimT, comp, stem} | {kind:"demucs", model, sources, stems:[names it supplies]}
     * | {kind:"drumsep", model, stems:[Kick, Snare, Cymbals, Toms]} | {kind:"drumsep", arch:"mdx23c", model, nfft, hop, dimF, dimT, overlap,
     * stems:[the parts in the model's order]}]. A Demucs pass's "Instrumental" is its input minus its vocals.
     * A DrumSep pass splits the Drums of the Demucs pass before it (kept in memory, also when Drums itself is not wanted).
     * Each pass is one model run (one model in memory at a time) and writes only the wanted stems it supplies. The mdx pass whose
     * stem is "Vocals" also writes Instrumental (mix minus its vocals).
     * kind "vr": model (UVR VR v5.1 mask graph), vr = {bins, pre_filter_start, pre_filter_stop, offset, window, bands: [{sr, hl,
     * n_fft, crop_start, crop_stop, hpf_start, hpf_stop, lpf_start, lpf_stop, convert_channels}]}, invert (synthesize 1 - mask),
     * sstem (name of the synthesized stem), ostem (name of the input minus it). CPU.
     */
    @PluginMethod
    public void separate(PluginCall call) {
        Accel.init(getContext());
        final String kind = call.getString("kind");
        final String input = call.getString("input");
        final JSONArray stemsJ = call.getArray("stems");
        final String prefix = call.getString("prefix", "sp4_");
        final String model = call.getString("model", "mdx_voc");
        final JSONArray srcJ = call.getArray("sources");
        final boolean nnapi = call.getBoolean("nnapi", true);
        final boolean tune = call.getBoolean("tune", true);   // false = skip the NNAPI vs CPU timing race
        final int nfft = call.getInt("nfft", 7680), dimF = call.getInt("dimF", 3072), dimT = call.getInt("dimT", 256);
        final JSONArray passesJ = call.getArray("passes");
        final double comp = call.getDouble("comp", 1.021);
        final int cThreads = call.getInt("threads", 0);        // custom level: 0 = automatic
        final boolean cSpin = call.getBoolean("spin", false), cLean = call.getBoolean("lean", false);
        final boolean retry = call.getBoolean("retry", false);   // "Retry the NPU every time": remembered CPU choices and crash guards are ignored
        final boolean w8 = call.getBoolean("w8", false);   // "8-bit NPU models" (opt-in; Accel.PREBUILT_W8)
        final boolean fast = call.getBoolean("fast", false);   // no optimization level picked: full speed, rest only at critical heat
        // Custom level speed-ups: less = less overlap between pieces (RoFormer, SCNet, Demucs), burst = NPU at its top clock,
        // pipe = the next piece is prepared on the CPU while the NPU runs (RoFormer, MDX)
        final boolean less = call.getBoolean("less", false), burst = call.getBoolean("burst", false), pipe = call.getBoolean("pipe", false);
        final boolean ownWav = call.getBoolean("wav", false);   // Custom blend: input is a WAV one of our own steps wrote. Read as it is, and kept (later steps need it too)
        final double duty = call.getDouble("duty", 0.0);   // optional fixed extra rest (0.2 = sleep 20% of each chunk's time); thermal easing is always on
        if (kind == null || input == null || stemsJ == null) { call.reject("kind, input and stems are required"); return; }
        new Thread(() -> {
            // Slightly below the UI/audio threads, but NOT the background cgroup (that pins work to the little cores).
            // Set before any session opens so the ONNX Runtime thread pool inherits it.
            try { Process.setThreadPriority(5); } catch (Throwable ignored) { }
            Accel.setCustom(cThreads, cSpin, cLean, fast);   // before any session opens; cleared in the finally below
            Accel.burst = burst;
            Accel.setIgnoreVerdicts(retry);
            Accel.setW8(w8);
            final Throttle th = new Throttle(getContext(), duty, fast);
            // No optimization level picked (fast): the NPU runs at its top clock ("burst") while the phone is cool and drops to
            // sustained when it warms (Throttle.cool). The levels keep sustained; Custom's own burst switch sets the whole split.
            final boolean autoBurst = fast && !burst;
            Accel.runPerf = autoBurst ? (th.cool() ? "burst" : "sustained_high_performance") : null;
            final List<Accel.Sess> open = new ArrayList<>();
            final Map<String, File> outs = new LinkedHashMap<>();
            Accel.lastNpuNote = null;
            Accel.lastRunAccel = null;
            Accel.resetTimes();
            boolean okSplit = false;
            splitMem.begin();
            Mem.room(splitMem, 2_000_000_000L);   // idle speech, chat and translation models make way
            SoundHear.splitStarts();   // Sound Search lets go of its model first (and stays quiet until the finally below)
            long t0 = System.currentTimeMillis(), tDec = 0;
            StemTap tap = null;   // tapStems: these stems' samples go to the page while the split runs (it encodes them meanwhile)
            try {
                final String[] want = new String[stemsJ.length()];
                for (int i = 0; i < want.length; i++) want[i] = stemsJ.getString(i);
                File dir = new File(getContext().getCacheDir(), "stems");
                dir.mkdirs();
                String stamp = String.valueOf(System.currentTimeMillis());
                for (String n : want) outs.put(n, new File(dir, stamp + "-" + n + ".wav"));
                final JSONArray tapJ = call.getArray("tapStems");
                if (tapJ != null && tapJ.length() > 0) {
                    Map<String, File> tapOuts = new LinkedHashMap<>();
                    for (int i = 0; i < tapJ.length(); i++) { String n = tapJ.getString(i); if (outs.containsKey(n)) tapOuts.put(n, outs.get(n)); }
                    if (!tapOuts.isEmpty()) {
                        tap = new StemTap(tapOuts, dir, stamp + "-tap", new StemTap.Sink() {
                            public void piece(String stem, String path, int seq, int sr, int ch) {
                                JSObject e = new JSObject();
                                e.put("stem", stem); e.put("path", path); e.put("seq", seq); e.put("sr", sr); e.put("ch", ch);
                                notifyListeners("stemPiece", e);
                            }
                            public void end(String stem, boolean ok) {
                                JSObject e = new JSObject();
                                e.put("stem", stem); e.put("end", true); e.put("ok", ok);
                                notifyListeners("stemPiece", e);
                            }
                        });
                        tap.start();
                    }
                }
                SpleeterNative.Progress prog = fr -> {
                    JSObject e = new JSObject();
                    e.put("fraction", fr);
                    if (Accel.lastRunAccel != null) e.put("accel", Accel.lastRunAccel);   // where the last piece really ran
                    if (autoBurst) { Accel.runPerf = th.cool() ? "burst" : "sustained_high_performance"; e.put("burst", "burst".equals(Accel.runPerf)); }
                    notifyListeners("progress", e);
                    if (fr < 1.0) th.tick();   // runs per chunk on this worker thread: eases off when the phone warms up
                };
                File inFile = new File(input);
                long td0 = System.nanoTime();
                SpleeterNative.Audio au = ownWav ? StemBlend.readWav(inFile) : SpleeterNative.decode(inFile);
                tDec = System.nanoTime() - td0;
                if (!ownWav) inFile.delete();   // the decoded audio is in memory now
                String accel;
                if ("sp4".equals(kind)) {
                    String[] names = {"vocals", "drums", "bass", "other"};
                    Accel.Sess[] ss = new Accel.Sess[4];
                    for (int i = 0; i < 4; i++) {
                        File mf = modelFile(prefix + names[i]);
                        if (!mf.exists()) throw new IOException("Model not downloaded: " + prefix + names[i]);
                        npuNote(prefix + names[i], mf, nnapi);
                        try { ss[i] = Accel.open(env(), prefix + names[i], mf, nnapi, new long[] {2, 1, SpleeterNative.T, SpleeterNative.F}, tune); }
                        catch (Throwable e) { throw new IOException("Could not load model " + prefix + names[i] + ": " + (e.getMessage() != null ? e.getMessage() : e.toString())); }
                        open.add(ss[i]);
                    }
                    int[][] idx = new int[want.length][];
                    File[] files = new File[want.length];
                    for (int i = 0; i < want.length; i++) {
                        switch (want[i]) {
                            case "Vocals": idx[i] = new int[] {0}; break;
                            case "Drums": idx[i] = new int[] {1}; break;
                            case "Bass": idx[i] = new int[] {2}; break;
                            case "Other": idx[i] = new int[] {3}; break;
                            default: idx[i] = new int[] {1, 2, 3}; break;   // Instrumental
                        }
                        files[i] = outs.get(want[i]);
                    }
                    StemNative.sp4(env(), ss, au, idx, files, prog);
                    int nn = 0;
                    for (Accel.Sess s : ss) if (s.nn) nn++;
                    accel = nn == 4 ? Accel.accelName() : nn == 0 ? "CPU" : Accel.accelName() + "+CPU";
                } else if ("sp5".equals(kind)) {
                    // Spleeter 5 stems: one model file ("sp5_all"), five outputs: vocals, piano, drums, bass, other
                    String key = prefix + "all";
                    File mf = modelFile(key);
                    if (!mf.exists()) throw new IOException("Model not downloaded: " + key);
                    final String ak = "sp5v2_all";   // fresh speed-test/NPU verdict key: an earlier failed attempt may have left a CPU verdict under the old one
                    npuNote(ak, mf, nnapi);
                    Accel.Sess s5;
                    // no speed test (shape null): the model's input shape differs between versions, and StemNative reads it from the session
                    try { s5 = Accel.open(env(), ak, mf, nnapi, null, false); }
                    catch (Throwable e) { throw new IOException("Could not load model " + key + ": " + (e.getMessage() != null ? e.getMessage() : e.toString())); }
                    open.add(s5);
                    int[][] idx = new int[want.length][];
                    File[] files = new File[want.length];
                    for (int i = 0; i < want.length; i++) {
                        switch (want[i]) {
                            case "Vocals": idx[i] = new int[] {0}; break;
                            case "Piano": idx[i] = new int[] {1}; break;
                            case "Drums": idx[i] = new int[] {2}; break;
                            case "Bass": idx[i] = new int[] {3}; break;
                            case "Other": idx[i] = new int[] {4}; break;
                            default: idx[i] = new int[] {1, 2, 3, 4}; break;   // Instrumental
                        }
                        files[i] = outs.get(want[i]);
                    }
                    StemNative.sp5(env(), s5, au, idx, files, prog);
                    accel = s5.nn ? Accel.accelName() : "CPU";
                } else if ("demucs".equals(kind)) {
                    File mf = modelFile(model);
                    if (!mf.exists()) throw new IOException("Model not downloaded: " + model);
                    Accel.Sess s;
                    demucsNote(model, mf, nnapi);
                    try { s = Accel.openDemucs(env(), model, mf, nnapi, StemNative.DEMUCS_SEG, tune); }   // Snapdragon NPU when asked (timed against the CPU only with the speed-test box), else CPU
                    catch (Throwable e) { throw new IOException("Could not load model " + model + ": " + (e.getMessage() != null ? e.getMessage() : e.toString())); }
                    open.add(s);
                    List<String> srcs = new ArrayList<>();
                    for (int i = 0; i < srcJ.length(); i++) srcs.add(srcJ.getString(i));
                    int[][] rows = new int[want.length][];
                    File[] files = new File[want.length];
                    for (int i = 0; i < want.length; i++) {
                        if ("Instrumental".equals(want[i])) {
                            List<Integer> r = new ArrayList<>();
                            for (int k = 0; k < srcs.size(); k++) if (!"vocals".equals(srcs.get(k))) r.add(k);
                            rows[i] = new int[r.size()];
                            for (int k = 0; k < rows[i].length; k++) rows[i][k] = r.get(k);
                        } else {
                            rows[i] = new int[] {srcs.indexOf(want[i].toLowerCase())};
                        }
                        files[i] = outs.get(want[i]);
                    }
                    StemNative.demucs(env(), s, au, rows, files, prog, fast || less);
                    accel = s.accel();
                } else if ("scnet".equals(kind)) {
                    // SCNet: sources drums, bass, other, vocals. NPU/NNAPI when it wins the timing race, CPU otherwise (Accel)
                    File mf = modelFile(model);
                    if (!mf.exists()) throw new IOException("Model not downloaded: " + model);
                    npuNote(model, mf, nnapi);
                    Accel.Sess s;
                    try { s = Accel.open(env(), model, mf, nnapi, new long[] {1, 4, StemNative.SC_F, StemNative.SC_T}, tune); }
                    catch (Throwable e) { throw new IOException("Could not load model " + model + ": " + (e.getMessage() != null ? e.getMessage() : e.toString())); }
                    open.add(s);
                    List<String> srcs = java.util.Arrays.asList("drums", "bass", "other", "vocals");
                    int[][] rows = new int[want.length][];
                    File[] files = new File[want.length];
                    for (int i = 0; i < want.length; i++) {
                        rows[i] = "Instrumental".equals(want[i]) ? new int[] {0, 1, 2} : new int[] {srcs.indexOf(want[i].toLowerCase())};
                        if (rows[i][0] < 0) throw new IOException("SCNet has no stem " + want[i]);
                        files[i] = outs.get(want[i]);
                    }
                    StemNative.scnet(env(), s, au, rows, files, prog, less);
                    accel = s.accel();
                } else if ("rofo".equals(kind)) {
                    // RoFormer: BS-RoFormer SW (6 stems, NPU via its ready-made context, as for Demucs), or a 1-stem BS / Mel-Band RoFormer (CPU).
                    // sr: the model's own rate (BandIt v2: 48000): the song is resampled to it and each stem back to 44.1 kHz.
                    // cpu: a model the phone itself can't compile for the NPU (BandIt v2's GRUs): the NPU is used only through its
                    // ready-made file (Accel.PREBUILT, Snapdragon 8 Gen 3); other phones run it on the CPU and compile nothing.
                    final int rsr = call.getInt("sr", SpleeterNative.SR);
                    final boolean rcpu = call.getBoolean("cpu", false);
                    File mf = modelFile(model);
                    if (!mf.exists()) throw new IOException("Model not downloaded: " + model);
                    final boolean rnn = nnapi && (!rcpu || Accel.prebuilt(mf) != null);
                    if (rnn) npuNote(model, mf, nnapi);
                    Accel.Sess s;
                    try { s = Accel.open(env(), model, mf, rnn, new long[] {1, StemNative.RF_T, StemNative.RF_C}, tune); }
                    catch (Throwable e) { throw new IOException("Could not load model " + model + ": " + (e.getMessage() != null ? e.getMessage() : e.toString())); }
                    open.add(s);
                    List<String> srcs = new ArrayList<>();
                    if (srcJ != null) for (int i = 0; i < srcJ.length(); i++) srcs.add(srcJ.getString(i));
                    if (srcs.isEmpty()) srcs.addAll(java.util.Arrays.asList("bass", "drums", "other", "vocals", "guitar", "piano"));
                    final boolean one = srcs.size() == 1, rswap = call.getBoolean("swap", false);
                    int[][] rows = new int[want.length][];
                    File[] files = new File[want.length];
                    for (int i = 0; i < want.length; i++) {
                        boolean inst = "Instrumental".equals(want[i]);
                        if (one) {            // 1-stem model: its stem (Vocals, or Instrumental with swap) and the mix minus it
                            if (!inst && !"Vocals".equals(want[i])) throw new IOException("This RoFormer has no stem " + want[i]);
                            rows[i] = inst != rswap ? new int[] {StemNative.MIX, ~0} : new int[] {0};
                        } else if (inst) {    // everything but the vocals
                            List<Integer> r = new ArrayList<>();
                            for (int k = 0; k < srcs.size(); k++) if (!"vocals".equals(srcs.get(k))) r.add(k);
                            rows[i] = new int[r.size()]; for (int k = 0; k < r.size(); k++) rows[i][k] = r.get(k);
                        } else {
                            rows[i] = new int[] {srcs.indexOf(want[i].toLowerCase())};
                            if (rows[i][0] < 0) throw new IOException("BS-RoFormer has no stem " + want[i]);
                        }
                        files[i] = outs.get(want[i]);
                    }
                    if (rsr == SpleeterNative.SR) StemNative.rofoOut(env(), s, null, au, rows, files, prog, less, pipe, call.getInt("hop", StemNative.RF_H), call.getInt("outHop", 0));   // outHop: Speedworks 2x, masks smoothed back to the model's own step
                    else {
                        final int n0 = au.len;
                        SpleeterNative.Audio ra = StemNative.resample(au, SpleeterNative.SR, rsr);
                        au.ch = null;   // only the resampled song is needed from here
                        File[] rf = new File[files.length];
                        for (int i = 0; i < files.length; i++) rf[i] = new File(files[i].getPath() + ".sr.wav");
                        try {
                            StemNative.rofo(env(), s, ra, rows, rf, prog, less, pipe, call.getInt("hop", StemNative.RF_H));
                            ra = null;
                            for (int i = 0; i < files.length; i++) StemNative.resampleWav(rf[i], files[i], rsr, SpleeterNative.SR, n0);
                        } finally { for (File f : rf) f.delete(); }
                    }
                    accel = s.accel();
                } else if ("mega".equals(kind)) {
                    // MVSep Mega in parts: the shared trunk (model) and one head per wanted track (sources[i] = the head for stems[i]).
                    // Heads are opened in groups of up to 8 (each is about 50 MB in memory on the CPU); the trunk runs once per group.
                    if (srcJ == null || srcJ.length() != want.length) throw new IOException("Mega needs one instrument per track");
                    File tf = modelFile(model);
                    if (!tf.exists()) throw new IOException("Model not downloaded: " + model);
                    npuNote(model, tf, nnapi);
                    Accel.Sess trunk;
                    try { trunk = Accel.open(env(), model, tf, nnapi, new long[] {1, 256, StemNative.RF_C}, tune); }
                    catch (Throwable e) { throw new IOException("Could not load model " + model + ": " + (e.getMessage() != null ? e.getMessage() : e.toString())); }
                    open.add(trunk);
                    final int G = 8, nG = (want.length + G - 1) / G;
                    for (int g = 0; g < nG; g++) {
                        final int a0 = g * G, a1 = Math.min(want.length, a0 + G), gg = g;
                        // Instrumental is the mix minus the All vocals head, so it shares that head with All vocals when both are wanted
                        List<String> keys = new ArrayList<>();
                        for (int i = a0; i < a1; i++) if (!keys.contains(srcJ.getString(i))) keys.add(srcJ.getString(i));
                        Accel.Sess[] hs = new Accel.Sess[keys.size()];
                        int[][] rows = new int[a1 - a0][];
                        File[] files = new File[a1 - a0];
                        try {
                            for (int k = 0; k < keys.size(); k++) {
                                String hk = keys.get(k);
                                File hf = modelFile(hk);
                                if (!hf.exists()) throw new IOException("Instrument not downloaded: " + hk.replaceFirst("^mega_", ""));
                                try { hs[k] = Accel.open(env(), hk, hf, nnapi, new long[] {1, 62, 256, 256}, tune); }
                                catch (Throwable e) { throw new IOException("Could not load model " + hk + ": " + (e.getMessage() != null ? e.getMessage() : e.toString())); }
                            }
                            for (int i = a0; i < a1; i++) {
                                int k = keys.indexOf(srcJ.getString(i));
                                rows[i - a0] = "Instrumental".equals(want[i]) ? new int[] {StemNative.MIX, ~k} : new int[] {k};
                                files[i - a0] = outs.get(want[i]);
                            }
                            SpleeterNative.Progress gp = fr -> prog.onProgress((gg + fr) / nG);
                            StemNative.rofo(env(), trunk, hs, au, rows, files, gp, less, pipe, call.getInt("hop", StemNative.RF_H));
                        } finally {
                            for (Accel.Sess h : hs) if (h != null) Accel.close(h);
                        }
                    }
                    accel = trunk.accel();
                } else if ("vr".equals(kind)) {
                    JSObject vj = call.getObject("vr");
                    if (vj == null) throw new IOException("vr settings are required");
                    StemNative.VrCfg c = new StemNative.VrCfg();
                    c.bins = vj.getInt("bins"); c.preStart = vj.getInt("pre_filter_start"); c.preStop = vj.getInt("pre_filter_stop");
                    c.offset = vj.getInt("offset"); c.window = vj.getInt("window");
                    JSONArray bj = vj.getJSONArray("bands");
                    c.b = new StemNative.VrBand[bj.length()];
                    for (int d = 0; d < c.b.length; d++) {
                        JSONObject o = bj.getJSONObject(d); StemNative.VrBand b = new StemNative.VrBand();
                        b.sr = o.getInt("sr"); b.hl = o.getInt("hl"); b.nfft = o.getInt("n_fft"); b.cropStart = o.getInt("crop_start"); b.cropStop = o.getInt("crop_stop");
                        b.hpfStart = o.getInt("hpf_start"); b.hpfStop = o.getInt("hpf_stop"); b.lpfStart = o.getInt("lpf_start"); b.lpfStop = o.getInt("lpf_stop");
                        b.stereoN = "stereo_n".equals(o.optString("convert_channels"));
                        if (d > 0 && c.b[d - 1].sr > b.sr) throw new IOException("VR bands must go up in rate");
                        c.b[d] = b;
                    }
                    if (c.b[c.b.length - 1].sr != 44100) throw new IOException("The top VR band must be 44.1 kHz");
                    for (int d = 0; d + 1 < c.b.length; d++) if (c.b[d + 1].sr % c.b[d].sr != 0) throw new IOException("VR band rates must divide each other");
                    final String sStem = call.getString("sstem", "Vocals"), oStem = call.getString("ostem", "Instrumental");
                    for (String w2 : want) if (!w2.equals(sStem) && !w2.equals(oStem)) throw new IOException("This model has no stem " + w2);
                    File mf = modelFile(model);
                    if (!mf.exists()) throw new IOException("Model not downloaded: " + model);
                    // NPU only with a ready-made graph (Snapdragon 8 Gen 3; window fixed at 2 x 673 x 512, LSTMs on the CPU), else CPU
                    final boolean vrNpu = nnapi && Accel.hasPrebuilt(mf);
                    if (vrNpu) npuNote(model, mf, true);
                    Accel.Sess s;
                    try { s = Accel.open(env(), model, mf, vrNpu, null); }
                    catch (Throwable e) { throw new IOException("Could not load model " + model + ": " + (e.getMessage() != null ? e.getMessage() : e.toString())); }
                    open.add(s);
                    StemNative.vr(env(), s, au, c, call.getBoolean("invert", false), outs.get(sStem), outs.get(oStem), prog);
                    accel = s.accel();
                } else if ("multi".equals(kind)) {
                    if (passesJ == null) throw new IOException("passes are required");
                    List<JSONObject> todo = new ArrayList<>();      // only the passes that supply a wanted stem
                    boolean demucsNeeded = false, drumsNeeded = false;   // drumsNeeded: a DrumSep pass needs the Drums of a Demucs pass
                    for (int i = 0; i < passesJ.length(); i++) {
                        JSONObject p = passesJ.getJSONObject(i);
                        if (!"drumsep".equals(p.optString("kind"))) continue;
                        JSONArray st = p.getJSONArray("stems");
                        for (int k = 0; k < st.length(); k++) if (outs.containsKey(st.getString(k))) drumsNeeded = true;
                    }
                    for (int i = 0; i < passesJ.length(); i++) {
                        JSONObject p = passesJ.getJSONObject(i);
                        if (!"demucs".equals(p.optString("kind"))) continue;
                        JSONArray st = p.getJSONArray("stems");
                        for (int k = 0; k < st.length(); k++) if (outs.containsKey(st.getString(k)) || (drumsNeeded && "Drums".equals(st.getString(k)))) demucsNeeded = true;
                    }
                    for (int i = 0; i < passesJ.length(); i++) {
                        JSONObject p = passesJ.getJSONObject(i);
                        boolean need = false;
                        if ("demucs".equals(p.optString("kind")) || "drumsep".equals(p.optString("kind"))) {
                            boolean dsp = "drumsep".equals(p.optString("kind"));
                            JSONArray st = p.getJSONArray("stems");
                            for (int k = 0; k < st.length(); k++) if (outs.containsKey(st.getString(k)) || (!dsp && drumsNeeded && "Drums".equals(st.getString(k)))) need = true;
                        }
                        else {
                            String st = p.getString("stem");
                            // a vocal pass before Demucs always runs: Demucs then gets the song without those vocals (less singing leaks into piano, guitar, other)
                            need = outs.containsKey(st) || ("Vocals".equals(st) && (outs.containsKey("Instrumental") || demucsNeeded));
                        }
                        if (need) todo.add(p);
                    }
                    SpleeterNative.Audio demucsIn = au;                // what Demucs separates: the song, or the song minus the vocal pass's vocals
                    SpleeterNative.Audio drumsIn = null;               // the Drums a Demucs pass kept in memory for DrumSep
                    List<String> used = new ArrayList<>();
                    for (int pi = 0; pi < todo.size(); pi++) {
                        final JSONObject p = todo.get(pi);
                        final double lo = pi / (double) todo.size(), span = 1.0 / todo.size();
                        SpleeterNative.Progress pp = fr -> prog.onProgress(Math.min(0.999, lo + fr * span));
                        String pm = p.getString("model");
                        File mf = modelFile(pm);
                        if (!mf.exists()) throw new IOException("Model not downloaded: " + pm);
                        boolean dm = "demucs".equals(p.optString("kind")), dsp = "drumsep".equals(p.optString("kind"));
                        if (dsp && drumsIn == null) {
                            if (demucsNeeded) throw new IOException("DrumSep needs the Drums of the Demucs pass before it");
                            drumsIn = au;                              // no Demucs pass in this set: the input is a drum track already (a Custom blend step)
                        }
                        if (dm) demucsNote(pm, mf, nnapi); else if (!dsp) npuNote(pm, mf, nnapi); else if (Accel.hasPrebuilt(mf)) npuNote(pm, mf, nnapi);
                        Accel.Sess s;
                        // DrumSep: the NPU only with its ready-made graph (Snapdragon 8 Gen 3); no compile on the phone (LSTMs, two inputs)
                        try { s = dsp ? Accel.open(env(), pm, mf, nnapi && Accel.hasPrebuilt(mf), "mdx23c".equals(p.optString("arch")) ? new long[] {1, 4, p.getInt("dimF"), p.optInt("dimT", 256)} : null) : dm ? Accel.openDemucs(env(), pm, mf, nnapi, StemNative.DEMUCS_SEG, tune) : Accel.open(env(), pm, mf, nnapi, new long[] {1, 4, p.getInt("dimF"), p.optInt("dimT", 256)}, tune); }
                        catch (Throwable e) { throw new IOException("Could not load model " + pm + ": " + (e.getMessage() != null ? e.getMessage() : e.toString())); }
                        try {
                            if (dsp && "mdx23c".equals(p.optString("arch"))) {
                                // DrumSep MDX23C: six parts; "stems" are the names in the model's own order ("sources")
                                JSONArray st = p.getJSONArray("stems");
                                List<String> mine = new ArrayList<>();
                                List<Integer> tg = new ArrayList<>();
                                for (int k = 0; k < st.length(); k++) if (outs.containsKey(st.getString(k))) { mine.add(st.getString(k)); tg.add(k); }
                                int[][] rows = new int[mine.size()][];
                                File[] files = new File[mine.size()];
                                for (int k = 0; k < rows.length; k++) { rows[k] = new int[] {tg.get(k)}; files[k] = outs.get(mine.get(k)); }
                                StemNative.mdxStems(env(), s, drumsIn, p.getInt("nfft"), p.getInt("hop"), p.getInt("dimF"), p.optInt("dimT", 256), st.length(),
                                        p.optDouble("overlap", 0), rows, files, pp);
                                drumsIn = null;
                            } else if (dsp) {
                                List<String> srcs = java.util.Arrays.asList("kick", "snare", "cymbals", "toms"), mine = new ArrayList<>();
                                JSONArray st = p.getJSONArray("stems");
                                for (int k = 0; k < st.length(); k++) if (outs.containsKey(st.getString(k))) mine.add(st.getString(k));
                                int[][] rows = new int[mine.size()][];
                                File[] files = new File[mine.size()];
                                for (int k = 0; k < rows.length; k++) {
                                    rows[k] = new int[] {srcs.indexOf(mine.get(k).toLowerCase())};
                                    if (rows[k][0] < 0) throw new IOException("DrumSep has no stem " + mine.get(k));
                                    files[k] = outs.get(mine.get(k));
                                }
                                StemNative.drumsep(env(), s, drumsIn, rows, files, pp);
                                drumsIn = null;
                            } else if (dm) {
                                JSONArray sj = p.getJSONArray("sources"), st = p.getJSONArray("stems");
                                List<String> srcs = new ArrayList<>(), mine = new ArrayList<>();
                                for (int k = 0; k < sj.length(); k++) srcs.add(sj.getString(k));
                                for (int k = 0; k < st.length(); k++) if (outs.containsKey(st.getString(k)) || (drumsNeeded && "Drums".equals(st.getString(k)))) mine.add(st.getString(k));
                                int[][] rows = new int[mine.size()][];
                                File[] files = new File[mine.size()];
                                float[][][] mem = new float[mine.size()][][];
                                for (int k = 0; k < rows.length; k++) {
                                    String nm = mine.get(k);
                                    // Instrumental from this pass = the input minus its vocals (Demucs FT: only the vocal model's vocals are good)
                                    rows[k] = "Instrumental".equals(nm) ? new int[] {StemNative.MIX, ~srcs.indexOf("vocals")} : new int[] {srcs.indexOf(nm.toLowerCase())};
                                    if ("Instrumental".equals(nm) ? !srcs.contains("vocals") : rows[k][0] < 0) throw new IOException("Demucs has no stem " + nm);
                                    files[k] = outs.get(nm);                 // null: only kept in memory (Drums for DrumSep)
                                    if (drumsNeeded && "Drums".equals(nm)) mem[k] = new float[2][demucsIn.len];
                                }
                                StemNative.demucs(env(), s, demucsIn, rows, files, mem, pp, fast || less);
                                for (int k = 0; k < rows.length; k++) if (mem[k] != null) { drumsIn = new SpleeterNative.Audio(); drumsIn.ch = mem[k]; drumsIn.len = demucsIn.len; }
                            } else {
                                String st = p.getString("stem");
                                boolean feed = "Vocals".equals(st) && demucsNeeded && demucsIn == au;
                                float[][] rest = feed ? new float[2][au.len] : null;
                                StemNative.mdx(env(), s, au, p.getInt("nfft"), p.getInt("dimF"), p.optInt("dimT", 256), p.optDouble("comp", 1.035),
                                        outs.get(st), "Vocals".equals(st) ? outs.get("Instrumental") : null, rest, pp, pipe);
                                if (feed) { SpleeterNative.Audio r = new SpleeterNative.Audio(); r.ch = rest; r.len = au.len; demucsIn = r; }
                            }
                            String a = s.accel();
                            if (!used.contains(a)) used.add(a);
                        } finally { Accel.close(s); }   // one model in memory at a time
                    }
                    prog.onProgress(1.0);
                    StringBuilder ab = new StringBuilder();
                    for (String a : used) { if (ab.length() > 0) ab.append('+'); ab.append(a); }
                    accel = ab.length() > 0 ? ab.toString() : "CPU";
                } else {
                    File mf = modelFile(model);
                    if (!mf.exists()) throw new IOException("Model not downloaded: " + model);
                    Accel.Sess s;
                    npuNote(model, mf, nnapi);
                    try { s = Accel.open(env(), model, mf, nnapi, new long[] {1, 4, dimF, dimT}, tune); }
                    catch (Throwable e) { throw new IOException("Could not load model " + model + ": " + (e.getMessage() != null ? e.getMessage() : e.toString())); }
                    open.add(s);
                    // swap: the model outputs the instrumental (UVR "Inst" models), so its output goes to Instrumental and the rest to Vocals
                    boolean swap = call.getBoolean("swap", false);
                    StemNative.mdx(env(), s, au, nfft, dimF, dimT, comp, swap ? outs.get("Instrumental") : outs.get("Vocals"), swap ? outs.get("Vocals") : outs.get("Instrumental"), null, prog, pipe);
                    accel = s.accel();
                }
                JSObject files = new JSObject();
                for (Map.Entry<String, File> e : outs.entrySet()) files.put(e.getKey(), e.getValue().getAbsolutePath());
                JSObject r = new JSObject();
                r.put("files", files);
                r.put("seconds", (System.currentTimeMillis() - t0) / 1000.0);
                r.put("accel", accel);
                // where the time went: reading the song, loading the model (0 when it was still loaded), the model's own runs,
                // and the rest (the audio maths before and after each piece, writing the stems) is seconds minus these
                r.put("tDecode", tDec / 1e9);
                r.put("tLoad", Accel.loadNanos / 1e9);
                r.put("tModel", Accel.runNanos / 1e9);
                boolean allWarm = !open.isEmpty();
                for (Accel.Sess s : open) if (!s.warm) allWarm = false;
                r.put("warm", allWarm);
                okSplit = true;
                if (Accel.lastNpuNote != null) r.put("npuNote", Accel.lastNpuNote);   // why the NPU was not used
                if (tap != null) { tap.finish(); r.put("tapped", true); tap = null; }   // every stem's last piece and verdict go out before the result
                call.resolve(r);
            } catch (Throwable e) {
                if (tap != null) { tap.abort(); tap = null; }
                for (File f : outs.values()) f.delete();
                call.reject(e.getMessage() != null ? e.getMessage() : e.toString());
            } finally {
                // a finished split keeps its models loaded for the next one (Accel.park; freed after a few minutes, on low memory
                // or when another model loads); after a failure they are closed
                SoundHear.splitEnds();
                splitMem.end();
                for (Accel.Sess s : open) { if (okSplit) Accel.park(s); else Accel.close(s); }
                Accel.clearCustom();
                Accel.runPerf = null;
                Accel.setIgnoreVerdicts(false);
                Accel.setW8(false);
            }
        }).start();
    }

    /** Custom blend: decodes the song once, into the WAV every step and mix of the blend reads. Resolves with path and seconds of music. */
    @PluginMethod
    public void blendSong(PluginCall call) {
        final String input = call.getString("input");
        if (input == null) { call.reject("input is required"); return; }
        new Thread(() -> {
            File in = new File(input);
            File out = null;
            try {
                SpleeterNative.Audio au = SpleeterNative.decode(in);
                out = blendFile("song");
                // files a blend or split left behind when the app was closed partway (a finished one deletes its own)
                File[] old = out.getParentFile().listFiles();
                if (old != null) for (File f : old) if (System.currentTimeMillis() - f.lastModified() > 12 * 3600_000L) f.delete();
                StemBlend.writeWav(au, out);
                JSObject r = new JSObject();
                r.put("path", out.getAbsolutePath());
                r.put("seconds", au.len / (double) SpleeterNative.SR);
                call.resolve(r);
            } catch (Throwable e) {
                if (out != null) out.delete();
                call.reject(e.getMessage() != null ? e.getMessage() : e.toString());
            } finally { in.delete(); }
        }).start();
    }

    /**
     * Custom blend: puts finished stems together into one WAV (StemBlend.mix). groups: [{mode: "avg" | "min" | "max", files: [paths]}],
     * the groups are added up; from (optional): the song, and the result is the song minus the mix. Resolves with path.
     */
    @PluginMethod
    public void blendStems(PluginCall call) {
        final JSONArray groupsJ = call.getArray("groups");
        final String from = call.getString("from");
        if (groupsJ == null || groupsJ.length() == 0) { call.reject("groups are required"); return; }
        new Thread(() -> {
            try {
                List<StemBlend.Group> groups = new ArrayList<>();
                for (int i = 0; i < groupsJ.length(); i++) {
                    JSONObject g = groupsJ.getJSONObject(i);
                    JSONArray fj = g.getJSONArray("files");
                    List<File> files = new ArrayList<>();
                    for (int k = 0; k < fj.length(); k++) files.add(new File(fj.getString(k)));
                    groups.add(new StemBlend.Group(g.optString("mode", "avg"), files));
                }
                File out = blendFile("mix");
                StemBlend.mix(groups, from != null ? new File(from) : null, out, null);
                JSObject r = new JSObject();
                r.put("path", out.getAbsolutePath());
                call.resolve(r);
            } catch (Throwable e) {
                call.reject(e.getMessage() != null ? e.getMessage() : e.toString());
            }
        }).start();
    }

    private static final java.util.concurrent.atomic.AtomicInteger blendNo = new java.util.concurrent.atomic.AtomicInteger();
    private File blendFile(String what) {
        File dir = new File(getContext().getCacheDir(), "stems");
        dir.mkdirs();
        return new File(dir, System.currentTimeMillis() + "-" + blendNo.incrementAndGet() + "-blend-" + what + ".wav");
    }

    /**
     * Subtitle mute for the native engines (same maths as makeMask in vocal-separator.js), run on the finished WAV files.
     * Outside the sung spans the Vocals stem fades down to "floor", and the sound taken out of it is ADDED to every extra
     * stem (Instrumental / Other) so nothing is lost. Streams the files in blocks and rewrites them in place.
     * vocals: path, extras: [paths], spans: [[startSec, endSec], ...], floor: 0..1, fade: seconds.
     */
    @PluginMethod
    public void maskStems(PluginCall call) {
        final String vocals = call.getString("vocals");
        final JSONArray extrasJ = call.getArray("extras");
        final JSONArray spansJ = call.getArray("spans");
        final double floor = call.getDouble("floor", 0.0), fade = call.getDouble("fade", 0.08);
        if (vocals == null || spansJ == null || spansJ.length() == 0) { call.reject("vocals and spans are required"); return; }
        new Thread(() -> {
            try {
                List<String> extras = new ArrayList<>();
                if (extrasJ != null) for (int i = 0; i < extrasJ.length(); i++) extras.add(extrasJ.getString(i));
                double[][] spans = new double[spansJ.length()][2];
                for (int i = 0; i < spans.length; i++) { JSONArray q = spansJ.getJSONArray(i); spans[i][0] = q.getDouble(0); spans[i][1] = q.getDouble(1); }
                long frames = applyMask(new File(vocals), extras, spans, (float) floor, fade);
                JSObject r = new JSObject();
                r.put("frames", frames);
                call.resolve(r);
            } catch (Throwable e) {
                call.reject(e.getMessage() != null ? e.getMessage() : e.toString());
            }
        }).start();
    }

    /** Finds the PCM data of a 16-bit stereo WAV: returns {dataOffset, frames, sampleRate}. */
    static long[] wavData(java.io.RandomAccessFile f) throws IOException {
        byte[] h = new byte[12];
        f.seek(0); f.readFully(h);
        if (!"RIFF".equals(new String(h, 0, 4, "US-ASCII")) || !"WAVE".equals(new String(h, 8, 4, "US-ASCII"))) throw new IOException("Not a WAV file");
        long pos = 12, rate = 0; int ch = 0, bits = 0;
        byte[] c = new byte[8];
        while (pos + 8 <= f.length()) {
            f.seek(pos); f.readFully(c);
            ByteBuffer b = ByteBuffer.wrap(c).order(ByteOrder.LITTLE_ENDIAN);
            String id = new String(c, 0, 4, "US-ASCII");
            long size = b.getInt(4) & 0xffffffffL;
            if ("fmt ".equals(id)) {
                byte[] fm = new byte[16]; f.readFully(fm);
                ByteBuffer fb = ByteBuffer.wrap(fm).order(ByteOrder.LITTLE_ENDIAN);
                ch = fb.getShort(2); rate = fb.getInt(4) & 0xffffffffL; bits = fb.getShort(14);
            } else if ("data".equals(id)) {
                if (ch != 2 || bits != 16) throw new IOException("Expected 16-bit stereo WAV");
                long avail = Math.min(size, f.length() - pos - 8);
                return new long[] {pos + 8, avail / 4, rate};
            }
            pos += 8 + size + (size & 1);
        }
        throw new IOException("WAV has no data");
    }

    static long applyMask(File vocals, List<String> extraPaths, double[][] spans, float floor, double fade) throws IOException {
        final int BLOCK = 16384;   // frames per pass
        java.io.RandomAccessFile v = new java.io.RandomAccessFile(vocals, "rw");
        List<java.io.RandomAccessFile> ex = new ArrayList<>();
        try {
            long[] vd = wavData(v);
            long frames = vd[1], sr = vd[2] > 0 ? vd[2] : SpleeterNative.SR;
            List<long[]> exd = new ArrayList<>();
            for (String p : extraPaths) {
                java.io.RandomAccessFile f = new java.io.RandomAccessFile(new File(p), "rw");
                ex.add(f);
                long[] d = wavData(f);
                exd.add(d);
                frames = Math.min(frames, d[1]);
            }
            int n = spans.length;
            long[] A = new long[n], B = new long[n];
            for (int i = 0; i < n; i++) { A[i] = Math.round(spans[i][0] * sr); B[i] = Math.round(spans[i][1] * sr); }
            float step = (1f - floor) / Math.max(1, Math.round(fade * sr));
            float gain = floor;
            int si = 0;
            byte[] vb = new byte[BLOCK * 4];
            byte[][] eb = new byte[ex.size()][BLOCK * 4];
            for (long start = 0; start < frames; start += BLOCK) {
                int cnt = (int) Math.min(BLOCK, frames - start), bytes = cnt * 4;
                long off = start * 4;
                v.seek(vd[0] + off); v.readFully(vb, 0, bytes);
                for (int k = 0; k < ex.size(); k++) { ex.get(k).seek(exd.get(k)[0] + off); ex.get(k).readFully(eb[k], 0, bytes); }
                ByteBuffer V = ByteBuffer.wrap(vb, 0, bytes).order(ByteOrder.LITTLE_ENDIAN);
                ByteBuffer[] E = new ByteBuffer[ex.size()];
                for (int k = 0; k < E.length; k++) E[k] = ByteBuffer.wrap(eb[k], 0, bytes).order(ByteOrder.LITTLE_ENDIAN);
                boolean touched = false;
                for (int i = 0; i < cnt; i++) {
                    long pos = start + i;
                    while (si < n && pos >= B[si]) si++;
                    float target = si < n && pos >= A[si] ? 1f : floor;
                    gain += target > gain ? Math.min(step, target - gain) : -Math.min(step, gain - target);
                    if (gain < 1f) {
                        touched = true;
                        int bi = i * 4;
                        float l = V.getShort(bi), r = V.getShort(bi + 2), k1 = 1f - gain;
                        V.putShort(bi, clip16(l * gain));
                        V.putShort(bi + 2, clip16(r * gain));
                        for (ByteBuffer e : E) {
                            e.putShort(bi, clip16(e.getShort(bi) + l * k1));
                            e.putShort(bi + 2, clip16(e.getShort(bi + 2) + r * k1));
                        }
                    }
                }
                if (touched) {   // blocks inside sung lines are left exactly as they were
                    v.seek(vd[0] + off); v.write(vb, 0, bytes);
                    for (int k = 0; k < ex.size(); k++) { ex.get(k).seek(exd.get(k)[0] + off); ex.get(k).write(eb[k], 0, bytes); }
                }
            }
            return frames;
        } finally {
            try { v.close(); } catch (IOException ignored) { }
            for (java.io.RandomAccessFile f : ex) try { f.close(); } catch (IOException ignored) { }
        }
    }

    private static short clip16(float x) {
        int s = Math.round(x);
        return (short) (s > 32767 ? 32767 : s < -32768 ? -32768 : s);
    }

    /** Keeps the process alive and the CPU awake while a split runs (screen off, app in background). */
    private static boolean keepSplit = false, keepPlay = false;

    /** mode "split" (default) = a stem split is running; mode "play" = background playback without the native player.
     *  The two are tracked separately and the service only stops when neither wants it, so pausing playback can't kill a split. */
    @PluginMethod
    public void keepAlive(PluginCall call) {
        boolean on = call.getBoolean("on", false);
        String mode = call.getString("mode", "split");
        try {
            synchronized (OnnxSeparatorPlugin.class) {
                if ("play".equals(mode)) keepPlay = on; else keepSplit = on;
                Intent i = new Intent(getContext(), KeepAliveService.class);
                if (keepSplit || keepPlay) {
                    i.putExtra("mode", keepSplit ? "split" : "play");
                    i.putExtra("title", call.getString("title"));   // other long jobs (Sound Search listening) say what they are
                    i.putExtra("text", call.getString("text"));
                    ContextCompat.startForegroundService(getContext(), i);
                } else {
                    getContext().stopService(i);
                }
            }
        } catch (Throwable ignored) { }   // never block a split because the service could not start
        call.resolve();
    }

    @PluginMethod
    public void clearTune(PluginCall call) {
        Accel.init(getContext());
        Accel.clearTune();
        call.resolve();
    }

    @PluginMethod
    public void deleteFiles(PluginCall call) {
        JSONArray a = call.getArray("paths");
        if (a != null) for (int i = 0; i < a.length(); i++) {
            try { new File(a.getString(i)).delete(); } catch (Exception ignored) { }
        }
        call.resolve();
    }

    /**
     * Settings, Downloads: every file in the models folder with its size, so the page can show what is installed
     * (models, half-finished downloads ending in .part, and NPU caches ending in .qnn.onnx) and how much space is left.
     */
    @PluginMethod
    public void listModels(PluginCall call) {
        File dir = new File(getContext().getFilesDir(), "models");
        dir.mkdirs();
        com.getcapacitor.JSArray a = new com.getcapacitor.JSArray();
        File[] fs = dir.listFiles();
        if (fs != null) for (File f : fs) {
            if (!f.isFile()) continue;
            JSObject o = new JSObject();
            o.put("name", f.getName());
            o.put("bytes", f.length());
            a.put(o);
        }
        JSObject r = new JSObject();
        r.put("files", a);
        r.put("free", dir.getUsableSpace());
        call.resolve(r);
    }

    /** Deletes one file from the models folder by its file name (a .part leftover or an NPU cache). Nothing outside it. */
    @PluginMethod
    public void removeRaw(PluginCall call) {
        String name = call.getString("name");
        if (name == null || name.isEmpty() || name.contains("/") || name.contains("\\") || name.startsWith(".")) {
            call.reject("bad name"); return;
        }
        File f = new File(new File(getContext().getFilesDir(), "models"), name);
        call.resolve(new JSObject().put("deleted", f.isFile() && f.delete()));
    }

    @PluginMethod
    public void unload(PluginCall call) {
        String id = call.getString("id");
        if (id != null) unloadById(id);
        call.resolve();
    }

    /** Sound Search, before it starts: fetches the ready-made NPU file when this phone has one ("progress" notes tell how far it is). */
    @PluginMethod
    public void soundPrepare(PluginCall call) {
        Accel.init(getContext());
        final File f = modelFile("ss_audio");
        new Thread(() -> {
            JSObject r = new JSObject();
            try { if (Accel.qnn()) Accel.ensurePrebuilt(f); } catch (Throwable e) { r.put("note", e.getMessage() != null ? e.getMessage() : e.toString()); }
            r.put("npu", Accel.qnn() && Accel.hasPrebuilt(f) && Accel.qnnCache(f).exists());
            call.resolve(r);
        }).start();
    }

    /**
     * Sound Search hears one song: up to three 15-second parts of it (SoundHear). uri (a file on the phone) and dur, or data: parts the page
     * decoded itself (base64 floats, mono, 32 kHz) and their starts in at. Gives at and out (682 numbers a part, base64), or skip (too short
     * or silent). Rejects with "busy" while a split runs. Several calls may run at once: files are read side by side, the model runs one part at a time.
     */
    @PluginMethod
    public void soundHear(PluginCall call) {
        Accel.init(getContext());
        final String uri = call.getString("uri"), data = call.getString("data");
        final double dur = call.getDouble("dur", 0.0);
        final JSONArray atJ = call.getArray("at");
        final boolean npu = call.getBoolean("npu", true);
        final File f = modelFile("ss_audio");
        new Thread(() -> {
            try { Process.setThreadPriority(5); } catch (Throwable ignored) { }   // as a split: below the page and the music, not in the slow background group
            try {
                final long t0 = System.currentTimeMillis();
                List<SoundHear.Part> l;
                if (data != null) {
                    FloatBuffer b = ByteBuffer.wrap(Base64.decode(data, Base64.NO_WRAP)).order(ByteOrder.LITTLE_ENDIAN).asFloatBuffer();
                    l = new ArrayList<>();
                    for (int k = 0; k < atJ.length(); k++) { SoundHear.Part p = new SoundHear.Part(); p.at = atJ.getDouble(k); p.x = new float[SoundHear.WIN]; b.get(p.x); l.add(p); }
                } else l = SoundHear.read(getContext(), uri, dur);
                JSObject r = new JSObject();
                if (l.isEmpty()) { r.put("skip", true); call.resolve(r); return; }
                final long t1 = System.currentTimeMillis();
                SoundHear.Heard h = SoundHear.hear(getContext(), f, l, npu);
                byte[] ba = new byte[h.out.length * 4];
                ByteBuffer.wrap(ba).order(ByteOrder.LITTLE_ENDIAN).asFloatBuffer().put(h.out);
                JSONArray at = new JSONArray();
                for (double a : h.at) at.put(a);
                r.put("at", at); r.put("out", Base64.encodeToString(ba, Base64.NO_WRAP)); r.put("accel", h.accel);
                r.put("readMs", t1 - t0); r.put("modelMs", h.modelMs);
                call.resolve(r);
            } catch (Throwable e) { call.reject(e.getMessage() != null ? e.getMessage() : e.toString()); }
        }).start();
    }

    /** Sound Search is done or paused: its model leaves the memory. */
    @PluginMethod
    public void soundStop(PluginCall call) {
        new Thread(() -> { SoundHear.drop(20000); call.resolve(); }).start();
    }

    private void unloadById(String id) {
        synchronized (sessions) {
            Accel.close(sessions.remove(id));
        }
    }
}
