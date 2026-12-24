package com.pressplay.media;

import ai.onnxruntime.OnnxTensor;
import ai.onnxruntime.OrtEnvironment;
import ai.onnxruntime.OrtSession;

import android.content.Context;
import android.content.SharedPreferences;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileReader;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.FloatBuffer;
import java.util.Collections;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.IdentityHashMap;
import java.util.Map;

/**
 * One place for the hardware decisions: how many threads (big cores only), NNAPI vs CPU
 * (measured once per model per phone and remembered), and a safe fall back to CPU if an
 * NNAPI session breaks while running. Also hands out direct buffers so tensors are not copied.
 */
final class Accel {
    private static SharedPreferences prefs;
    private static int threadsCache = 0;
    // Per-split overrides from the page's "Custom" optimization level. Set at the start of a split, cleared when it ends.
    private static volatile int customThreads = 0;       // 0 = automatic (fast cores only, max MAX_THREADS)
    private static volatile boolean customSpin = false;  // true = idle pool threads busy-wait (faster, hotter)
    private static volatile boolean customLean = false;  // true = low-RAM session settings even for small models
    private static volatile boolean fastMode = false;    // no optimization level: spinning pool, and the memory arena stays on for big models when RAM allows
    private static long totalRam = 0;

    static void setCustom(int threads, boolean spin, boolean lean) { setCustom(threads, spin, lean, false); }

    static void setCustom(int threads, boolean spin, boolean lean, boolean fast) {
        customThreads = Math.max(0, threads); customSpin = spin || fast; customLean = lean; fastMode = fast && !lean;
    }

    /** Custom level: NPU sessions opened while this is set run the HTP at its top clock ("burst"; hotter). */
    static volatile boolean burst = false;

    static void clearCustom() { customThreads = 0; customSpin = false; customLean = false; fastMode = false; burst = false; }

    /** Demucs (316 MB) with the arena on peaks around 1-1.5 GB: only on phones with about 6 GB of RAM or more. */
    private static boolean roomy() { return totalRam >= 5_500_000_000L; }
    /** Upper limit for inference threads. 4 fast cores finish about as quickly as 6 (the slower mid cores
     *  make the pool wait at every sync point) and draw noticeably less power. Raise to 5 or 6 if you prefer speed. */
    private static final int MAX_THREADS = 4;
    /** Bump this when session settings change, so old "NNAPI vs CPU" timing verdicts are measured again. */
    private static final String TUNE_VER = ":v6";   // v6: a failed load of a ready-made NPU file no longer leaves a CPU verdict (v5: timeouts), so old ones are dropped once
    private static String tuneKey(String key, File f) { return key + ":" + f.length() + TUNE_VER; }

    // "Retry the NPU every time": remembered CPU verdicts and crash guards are ignored (and not written) while a split runs.
    private static volatile boolean ignoreVerdicts = false;
    static void setIgnoreVerdicts(boolean b) { ignoreVerdicts = b; }
    /** The remembered road for a model, or null when none is kept (or the retry switch is on). */
    private static String verdict(String tk) { return ignoreVerdicts || prefs == null ? null : prefs.getString(tk, null); }
    private static boolean isTimeout(Throwable e) { return e instanceof java.util.concurrent.TimeoutException; }
    /** Only a real failure (error, crash, NaN) keeps a model on the CPU. A timeout never does: the compile finishes in the background. */
    private static void rememberCpu(String tk, Throwable e) { if (!isTimeout(e) && !(e instanceof PrebuiltLoadFail)) remember(tk, "CPU"); }
    /** A ready-made NPU file did not load. Its own failure count (badKey) decides when to stop trying, not a CPU verdict:
     *  a single failure can be passing (low memory at that moment), and one failure used to keep the model on the CPU for good. */
    static final class PrebuiltLoadFail extends Exception { PrebuiltLoadFail(String m) { super(m); } }
    /** Failed loads of a ready-made NPU file before the app stops trying it (until "Retry the NPU every time" or a re-download). */
    static final int PREBUILT_TRIES = 3;
    /** Failures recorded for this model's ready-made file: "count|message" (an older plain message counts as 1). */
    private static int badCount(String v) { if (v == null) return 0; int i = v.indexOf('|'); try { return i > 0 ? Integer.parseInt(v.substring(0, i)) : 1; } catch (NumberFormatException e) { return 1; } }
    private static String badMsg(String v) { if (v == null) return ""; int i = v.indexOf('|'); return i > 0 && v.substring(0, i).matches("\\d+") ? v.substring(i + 1) : v; }
    /** True when the ready-made file has failed too often to be tried again (the retry switch overrides it). */
    private static boolean prebuiltGivenUp(File f) { return !ignoreVerdicts && prefs != null && badCount(prefs.getString(badKey(f), null)) >= PREBUILT_TRIES; }
    private static void clearTrying(String tk) {
        if (prefs != null && "TRYING".equals(prefs.getString(tk, null))) prefs.edit().remove(tk).apply();
    }
    /** Model files whose NPU compile is running right now (it can outlive the wait for it), and the crash-guard key to settle when it ends. */
    private static final java.util.Set<String> COMPILING = java.util.Collections.synchronizedSet(new java.util.HashSet<String>());
    private static final Map<String, String> TRYING_FOR = Collections.synchronizedMap(new HashMap<String, String>());
    /** Graph finalization on the HTP: "1" prepares faster than the default "0" (the compiled graph is saved, so this is paid once). "2"/"3" prepare longer for a faster graph. */
    private static final String QNN_FINALIZE_MODE = "1";
    private static final Map<OrtSession, Sess> REG = Collections.synchronizedMap(new IdentityHashMap<OrtSession, Sess>());
    /** Every NPU load in this app process, in order (file, loaded or failed, when), for the "Why?" text when a load fails. */
    private static final java.util.List<String> NPU_LOADS = Collections.synchronizedList(new java.util.ArrayList<String>());
    private static void npuLoad(File f, String what) {
        synchronized (NPU_LOADS) {
            NPU_LOADS.add(f.getName() + " " + what + " at " + new java.text.SimpleDateFormat("HH:mm:ss", java.util.Locale.US).format(new java.util.Date()));
            if (NPU_LOADS.size() > 30) NPU_LOADS.remove(0);
        }
    }
    /** What the app had on the NPU when a load failed: models open now, earlier NPU loads in this process, and the process age. */
    static String npuState() {
        StringBuilder b = new StringBuilder();
        java.util.List<String> open = new java.util.ArrayList<>();
        synchronized (REG) { for (Sess x : REG.values()) if (x.nn || x.nn0) open.add((x.key != null ? x.key : x.f.getName()) + (x.nn ? "" : " (moved to CPU)")); }
        java.util.List<String> warm = new java.util.ArrayList<>();
        synchronized (WARM) { for (Sess x : WARM.values()) if (x.nn) warm.add(x.key != null ? x.key : x.f.getName()); }
        b.append(" Open on the NPU now: ").append(open.isEmpty() ? "none" : String.join(", ", open));
        b.append(". Kept warm: ").append(warm.isEmpty() ? "none" : String.join(", ", warm));
        synchronized (NPU_LOADS) { b.append(". NPU loads since the app started: ").append(NPU_LOADS.isEmpty() ? "none" : String.join("; ", NPU_LOADS)); }
        try {
            if (android.os.Build.VERSION.SDK_INT >= 24) {
                long up = android.os.SystemClock.elapsedRealtime() - android.os.Process.getStartElapsedRealtime();
                b.append(". App process running for ").append(up / 60000L).append(" min ").append(up / 1000L % 60L).append(" s");
            }
        } catch (Throwable ignored) { }
        return b.append('.').toString();
    }

    static synchronized void init(Context c) {
        if (prefs == null) prefs = c.getApplicationContext().getSharedPreferences("ppv_accel", Context.MODE_PRIVATE);
        if (libDir == null) {
            libDir = c.getApplicationInfo().nativeLibraryDir;
            // The NPU (cDSP) loads its half of QNN (libQnnHtpV**Skel.so) from these folders: the app's own libraries first.
            try { android.system.Os.setenv("ADSP_LIBRARY_PATH", libDir + ";/vendor/dsp/cdsp;/vendor/lib/rfsa/adsp;/system/lib/rfsa/adsp;/dsp", true); } catch (Throwable ignored) { }
        }
        if (totalRam == 0) {
            try {
                android.app.ActivityManager am = (android.app.ActivityManager) c.getSystemService(Context.ACTIVITY_SERVICE);
                android.app.ActivityManager.MemoryInfo mi = new android.app.ActivityManager.MemoryInfo();
                am.getMemoryInfo(mi);
                totalRam = mi.totalMem;
            } catch (Throwable ignored) { totalRam = -1; }
        }
    }

    static void clearTune() {
        if (prefs != null) prefs.edit().clear().apply();
    }

    private static void remember(String k, String v) {
        if (ignoreVerdicts && ("CPU".equals(v) || "TRYING".equals(v))) return;
        if (prefs != null) prefs.edit().putString(k, v).apply();
    }

    private static String libDir = null;
    private static Boolean qnnOk = null;

    /** Snapdragon phone with the QNN HTP backend packed in the APK. */
    static synchronized boolean qnn() {
        if (qnnOk != null) return qnnOk;
        boolean soc = false;
        try {
            String m = android.os.Build.VERSION.SDK_INT >= 31 ? android.os.Build.SOC_MANUFACTURER : "";
            soc = "QTI".equalsIgnoreCase(m) || "Qualcomm".equalsIgnoreCase(m) || android.os.Build.HARDWARE.toLowerCase().contains("qcom");
        } catch (Throwable ignored) { }
        return qnnOk = soc && libDir != null && new File(libDir, "libQnnHtp.so").exists();
    }

    /** Name of the accelerated road on this phone, for the result line. */
    static String accelName() { return qnn() ? "NPU" : "NNAPI"; }

    /** A loaded model plus where it runs. s is replaced if NNAPI fails at run time. */
    static final class Sess {
        OrtSession s;
        final File f;
        final String key;
        boolean nn;
        String inName, outName;

        Sess(OrtSession s, File f, String key, boolean nn) throws Exception {
            this.s = s; this.f = f; this.key = key; this.nn = nn; this.nn0 = nn;
            inName = s.getInputNames().iterator().next();
            outName = s.getOutputNames().iterator().next();
        }
        String accel() { return nn ? accelName() : "CPU"; }
        void names() throws Exception { inName = s.getInputNames().iterator().next(); outName = s.getOutputNames().iterator().next(); }
        /** Size of input axis i in this model file, or def when that axis is free. (The NPU and CPU files of one model can differ:
         *  ViperX's NPU file takes 256-frame pieces, its CPU file 512.) */
        int dim(int i, int def) { long[] sh = inShape(s); return sh != null && sh.length > i && sh[i] > 0 ? (int) sh[i] : def; }
        String guard, guardVal;   // openDemucs crash guard: pref key to settle after the first good accelerated run
        boolean ranOnce;          // the first NPU run is timed and has a limit (a stuck NPU run would otherwise hang the split)
        boolean told0;            // SoundHear: the first good answer on the NPU was noted
        boolean told, failTold;   // the page was told where the first piece ran / that a run failed
        String why;               // why this model opened on the CPU when the NPU was wanted (null: no NPU failure while opening it)
        String warmKey;           // set by open(): the model and settings it was opened with, so park() can keep it for the next split
        boolean warm;             // taken from the warm models: no load this split
        boolean wanted;           // the NPU was asked for when it was opened
        final boolean nn0;        // where it opened (nn can turn false later: a fallback to the CPU partway)
    }

    private static volatile String seenNote = null;
    /** Registers a session. A CPU one keeps the NPU note made while it was opened (not an older model's), for the page's toast. */
    private static Sess reg(Sess x) {
        String n = lastNpuNote;
        if (!x.nn && n != null && n != seenNote) x.why = n;
        seenNote = n;
        REG.put(x.s, x);
        return x;
    }

    /** Look up the Sess for a session opened through open(); unknown sessions are wrapped as CPU. */
    // ---------- Warm models: the last split's models stay loaded for WARM_MS, so the next split with the same model and settings
    // starts at once instead of loading 100-650 MB again (other apps keep their model loaded too). Any other model load (build(),
    // the AI chat's engine) or low memory frees them first, so they never sit beside a second big model.
    static final long WARM_MS = 5 * 60_000L;
    private static final Map<String, Sess> WARM = new java.util.LinkedHashMap<>();
    private static final java.util.concurrent.ScheduledExecutorService WARM_TIMER = java.util.concurrent.Executors.newSingleThreadScheduledExecutor(r -> { Thread t = new Thread(r, "warm-models"); t.setDaemon(true); return t; });
    private static java.util.concurrent.ScheduledFuture<?> warmExpiry = null;

    /** The model and every setting its session was built with: a warm session is reused only when all of them match. */
    private static String warmKey(String key, File f, boolean want) {
        return key + "|" + f.getAbsolutePath() + "|" + f.length() + "|" + f.lastModified() + "|" + want + "|" + customThreads + "|" + customSpin + "|" + customLean + "|" + fastMode + "|" + burst + "|" + ignoreVerdicts + "|" + w8;
    }
    private static synchronized Sess takeWarm(String wk) {
        Sess w = WARM.remove(wk);
        if (w == null) return null;
        w.told = false; w.failTold = false; w.warm = true;   // the page hears where it runs again, as on a fresh load
        return w;
    }
    /** Keeps a finished split's model loaded for the next split (or closes it when it cannot be reused as it is). */
    static synchronized void park(Sess x) {
        if (x == null) return;
        if (x.warmKey == null || (x.nn0 && !x.nn)) { close(x); return; }   // moved to the CPU partway: the next split should try the NPU again
        Sess old = WARM.put(x.warmKey, x);
        if (old != null && old != x) close(old);
        if (warmExpiry != null) warmExpiry.cancel(false);
        warmExpiry = WARM_TIMER.schedule(Accel::dropWarm, WARM_MS, java.util.concurrent.TimeUnit.MILLISECONDS);
    }
    /** Closes every warm model (another model is about to load, memory is low, or they were not used in time). */
    static synchronized void dropWarm() {
        if (WARM.isEmpty()) return;
        for (Sess x : WARM.values()) close(x);
        WARM.clear();
    }

    // Time spent this split, for the result line ("loading 9 s, model 180 s, …"): reset by the plugin at the start of a split.
    // Wall-clock time, not the sum of every thread's runs: the worker pools run several pieces at once, and adding each run's
    // own time up counted the same seconds two to four times (the model line could read longer than the whole split).
    // model = time while at least one piece is running; loading = time while a model loads and nothing runs. Together they
    // never exceed the split.
    static volatile long loadNanos = 0, runNanos = 0;
    private static final Object CLK = new Object();
    private static int runsActive = 0, loadsActive = 0;
    private static long clkSince = System.nanoTime();
    private static void clk(int dRun, int dLoad) {
        synchronized (CLK) {
            long now = System.nanoTime();
            if (runsActive > 0) runNanos += now - clkSince; else if (loadsActive > 0) loadNanos += now - clkSince;
            clkSince = now; runsActive = Math.max(0, runsActive + dRun); loadsActive = Math.max(0, loadsActive + dLoad);
        }
    }
    static void resetTimes() { synchronized (CLK) { loadNanos = 0; runNanos = 0; clkSince = System.nanoTime(); } }

    static Sess wrap(OrtSession s) {
        Sess x = REG.get(s);
        if (x != null) return x;
        try { return new Sess(s, null, null, false); } catch (Exception e) { throw new RuntimeException(e); }
    }

    static void close(Sess x) {
        if (x == null) return;
        REG.remove(x.s);
        try { x.s.close(); } catch (Exception ignored) { }
    }

    /** Threads = the fast cores only. Little cores slow the whole pool down. */
    static synchronized int threads() {
        if (customThreads > 0) return Math.max(1, Math.min(customThreads, Runtime.getRuntime().availableProcessors()));   // the user's pick wins over the automatic limit
        if (threadsCache > 0) return threadsCache;
        int n = Math.max(1, Runtime.getRuntime().availableProcessors());
        long[] fr = new long[n];
        long max = 0;
        for (int i = 0; i < n; i++) {
            try (BufferedReader r = new BufferedReader(new FileReader("/sys/devices/system/cpu/cpu" + i + "/cpufreq/cpuinfo_max_freq"))) {
                fr[i] = Long.parseLong(r.readLine().trim());
                max = Math.max(max, fr[i]);
            } catch (Throwable ignored) { }
        }
        int big = 0;
        if (max > 0) for (int i = 0; i < n; i++) if (fr[i] >= max * 7 / 10) big++;
        int t = big > 0 ? big : n - 2;
        threadsCache = Math.max(1, Math.min(MAX_THREADS, Math.min(t, n > 1 ? n - 1 : 1)));
        return threadsCache;
    }

    static OrtSession build(OrtEnvironment env, File f, boolean nnapi) throws Exception {
        return build(env, f, nnapi, customLean || (f.length() > 100000000L && !(fastMode && roomy())));
    }

    /** lowMem = no extra memory pools or copies of the weights (right for one huge model, wrong for loops that run a session thousands of times). */
    static OrtSession build(OrtEnvironment env, File f, boolean nnapi, boolean lowMem) throws Exception {
        // Free the kept models first when a big model loads, and before every NPU load whatever the file size: the NPU's memory
        // is small, and an NPU model kept from the last split made the next one fail to load (SCNet Large's file is only 45 MB).
        if (f.length() > 50_000_000L || (nnapi && qnn())) dropWarm();
        if (nnapi && qnn()) {
            final String id = f.getAbsolutePath();
            if (COMPILING.contains(id)) throw new java.util.concurrent.TimeoutException("the NPU is still compiling this model from the last split (it keeps going in the background); this split runs on the CPU");
            if (compileTimedOut(f) && prebuilt(f) == null) throw new java.util.concurrent.TimeoutException("the NPU compile for this model ran out of time before and never finished, so it is not started again (delete and re-download the model to try once more); this split runs on the CPU");
            ensurePrebuilt(f);                                   // the download is not part of the load time limit
            return limited(id, f, () -> buildQnn(env, f), qnnLimitMs(f));
        }
        return buildPlain(env, f, nnapi, lowMem);
    }

    /**
     * Time limit for an NPU load. The first one compiles the model for the HTP and can take minutes (or never finish if the
     * phone's NPU driver stalls), which left every split stuck on "Loading models". Past the limit the caller gets an
     * exception, so open() remembers CPU for that model and loads it on the CPU; the late NPU session is closed when it lands.
     * Three minutes plus a second per 2 MB of model (SCNet Large: about 3.5 minutes, Demucs, 316 MB: about 5.5).
     */
    /** Live step notes for the page (download progress, loading, fallback). Set by the separator plugin; may be null. */
    interface StageListener { void stage(String note); }
    static volatile StageListener stageListener = null;
    static void stage(String note) { StageListener l = stageListener; if (l != null) { try { l.stage(note); } catch (Throwable ignored) { } } }

    /** Why the last NPU attempt fell back to the CPU (shown on the page with the result), or null. */
    static volatile String lastNpuNote = null;
    private static void npuFailed(Throwable e) {
        String m = e == null ? "" : (e.getMessage() != null ? e.getMessage() : e.getClass().getSimpleName());
        if (m.length() > 5000) m = m.substring(0, 5000) + "…";   // shown in full behind the progress line's Why? (with the driver's own lines)
        lastNpuNote = e instanceof java.util.concurrent.TimeoutException || e instanceof PrebuiltLoadFail ? m : "NPU failed: " + m;
        // written at once (commit, not apply): if the app crashes right after, the next start can still show and copy it
        if (prefs != null) prefs.edit().putString("lastNpuFail", new java.text.SimpleDateFormat("d MMM HH:mm:ss", java.util.Locale.US).format(new java.util.Date()) + ": " + lastNpuNote).commit();
    }
    /** The last NPU failure saved by npuFailed (kept across a crash), or null. clear: forget it. */
    static String lastNpuFail(boolean clear) {
        if (prefs == null) return null;
        String v = prefs.getString("lastNpuFail", null);
        if (clear) prefs.edit().remove("lastNpuFail").apply();
        return v;
    }

    /** True when opening this model on the NPU compiles it first (slow, once per model): the page shows a note. */
    static boolean npuCompiles(String key, File f, boolean wantNpu) {
        if (!wantNpu || !qnn() || prefs == null) return false;
        String v = verdict(tuneKey(key, f));
        return !"CPU".equals(v) && !qnnCache(f).exists() && !compileTimedOut(f) && prebuilt(f) == null;
    }

    /** Three minutes plus a second per 2 MB (SCNet Large: about 3.5 minutes; Demucs, 316 MB: about 5.5). Past it the split runs on the CPU,
     *  the compile keeps going in the background and the next split uses its saved graph. If it never lands (app closed, driver stall),
     *  the model is marked and the NPU compile is not started again, so a split never waits on it twice. */
    static long qnnLimitMs(File f) { return 180_000L + f.length() / 2_000L; }

    /** Marker: this model's NPU compile ran past its limit and no saved graph came of it. Honored even with "Retry the NPU every time"
     *  (that switch retries remembered CPU verdicts, not a compile known to run for ages). Cleared when a graph is saved, the model is replaced or deleted. */
    private static String slowKey(File f) { return "qnnslow:" + f.getAbsolutePath() + ":" + f.length(); }
    static boolean compileTimedOut(File f) { return prefs != null && prefs.getBoolean(slowKey(f), false) && !qnnCache(f).exists(); }
    private static void markSlow(File f, boolean slow) {
        if (prefs == null) return;
        if (slow) prefs.edit().putBoolean(slowKey(f), true).commit(); else prefs.edit().remove(slowKey(f)).apply();
    }
    static void forgetSlow(File f) { markSlow(f, false); }

    private static OrtSession limited(final String id, final File f, java.util.concurrent.Callable<OrtSession> job, long ms) throws Exception {
        COMPILING.add(id);
        final Object lock = new Object();
        final OrtSession[] got = new OrtSession[1];
        final Throwable[] err = new Throwable[1];
        final boolean[] done = new boolean[1], late = new boolean[1];
        Thread t = new Thread(() -> {
            OrtSession r = null; Throwable e0 = null;
            try { r = job.call(); } catch (Throwable e) { e0 = e; }
            COMPILING.remove(id);
            if (r != null && qnnCache(f).exists()) markSlow(f, false);   // the graph was saved: the next load takes seconds
            String tk = TRYING_FOR.remove(id);                    // the compile ended without killing the app: settle its crash guard
            if (tk != null) { if (e0 != null) rememberCpu(tk, e0); else clearTrying(tk); }
            synchronized (lock) {
                if (late[0]) { if (r != null) { try { r.close(); } catch (Exception ignored) { } } return; }
                got[0] = r; err[0] = e0; done[0] = true; lock.notifyAll();
            }
        }, "npu-load");
        t.setDaemon(true);
        t.start();
        synchronized (lock) {
            long end = System.currentTimeMillis() + ms;
            while (!done[0]) {
                long left = end - System.currentTimeMillis();
                if (left <= 0) break;
                lock.wait(left);
            }
            if (!done[0]) { late[0] = true; markSlow(f, true); stage("The NPU load passed " + ms / 1000 + " s; switching to the CPU…"); throw new java.util.concurrent.TimeoutException("the NPU is still compiling after " + ms / 1000 + " s. This split runs on the CPU; the compile keeps going and the next one uses it"); }
        }
        if (err[0] instanceof Exception) throw (Exception) err[0];
        if (err[0] != null) throw new RuntimeException(err[0]);
        return got[0];
    }

    /**
     * NPU graphs compiled ahead of time with Qualcomm's QAIRT 2.33 (the QNN runtime this ONNX Runtime ships), for models the
     * phone's own compiler cannot finish in any usable time. Demucs and SCNet Large were also reworked for the NPU first
     * (no 6-D tensors, GELU as one op, per-channel scales as depthwise 1x1 convs; same output). A context binary only runs on
     * the NPU generation it was built for, so each entry names its chip. Matched on the model's id and exact size.
     */
    private static final String PREBUILT_BASE = "https://github.com/MyMan577/Terrifying-Press/releases/download/";
    private static final String[][] PREBUILT = {
        // model file, its size in bytes, chip (Build.SOC_MODEL prefix), file on the release
        // npu-prebuilt-2: Demucs with the STFT and inverse STFT as 4-wide convolutions over 1024 channels (stft_fix.py);
        // in -1 they were 4096-wide one-channel convolutions and one 8-second piece took over 90 s on the NPU.
        // npu-prebuilt-3: the input's spread no longer comes out as 0 on the NPU (N/(N-1) with N above the 16-bit float
        // limit, fp16_fix.py); in -2 every stem was multiplied by 0 and came out silent.
        // npu-prebuilt-4: no dilated convolutions (dilation_fix.py); in -3 they were wrong at every 2000-sample tile edge on
        // the NPU, which put clicks and noise into the stems (drums 9.5 dB from the CPU result).
        {"demucs4.onnx", "316446953", "SM8650", "npu-prebuilt-4/htdemucs.v75.qnn.onnx"},     // Snapdragon 8 Gen 3 (HTP v75)
        {"demucs4s.onnx", "165612636", "SM8650", "npu-prebuilt-4/htdemucs.v75.qnn.onnx"},    // same network, half-precision weights: same graph
        {"demucs6.onnx", "258159781", "SM8650", "npu-prebuilt-4/htdemucs_6s.v75.qnn.onnx"},
        {"scnet.onnx", "12900277", "SM8650", "npu-prebuilt-1/scnet.v75.qnn.onnx"},
        // npu-prebuilt-7 (the RoFormers repacked so their pieces share one spill-fill buffer, max_size): used again for SW and ViperX,
        // whose unshared files do not fit the one NPU session an app gets. On the S24 Ultra SW then failed on its first run (QNN error
        // 1003); run failures now carry the driver's log to find out why.
        // An NPU session can map about 3.75 GB, so the pieces' own buffers have to fit in that: Kim's 8 x 411 MB do.
        // npu-prebuilt-8: BS-RoFormer SW written for the NPU (tools/npu/rofo_export.py), six pieces, one context each, 256-frame
        // pieces. The 512-frame file (-5) did not load on the S24 Ultra (QNN error 4000), and its -7 repack with one shared
        // spill-fill group loaded but failed on the first run (1003). StemNative.rofo reads the piece length from the file.
        {"rofo6.onnx", "363276766", "SM8650", "npu-prebuilt-10/bsrofo_sw.v75.qnn.onnx"},   // -10: estimators per stem, at most 12 bands and 32 outputs per MatMul (-7, -8, -9 stopped the NPU in the piece with the 24 narrowest bands, 1003); 256-frame pieces, about 870 MB on the NPU in all
        // npu-prebuilt-6: the 1-stem RoFormers and MDX23C (app files on rofo-cpu-1), the four Demucs FT networks (built from the
        // full-precision copies of the half-precision files the app runs)
        {"rofo_kara.onnx", "116065900", "SM8650", "npu-prebuilt-6/bsrofo_karaoke.v75.qnn.onnx"},
        {"rofo_kim.onnx", "467514238", "SM8650", "npu-prebuilt-6/melrofo_vocals_kim.v75.qnn.onnx"},
        {"rofo_derev.onnx", "467514238", "SM8650", "npu-prebuilt-6/melrofo_dereverb.v75.qnn.onnx"},
        {"rofo_crowd.onnx", "467514238", "SM8650", "npu-prebuilt-6/melrofo_crowd.v75.qnn.onnx"},
        {"rofo_denoise.onnx", "467514238", "SM8650", "npu-prebuilt-6/melrofo_denoise.v75.qnn.onnx"},
        {"rofo_mf.onnx", "277283193", "SM8650", "npu-prebuilt-6/bsrofo_male_female.v75.qnn.onnx"},
        // npu-prebuilt-8: ViperX built with 256-frame pieces (at 512 its 8 x 585 MB buffers did not fit); StemNative.rofo reads the length
        {"rofo_viperx.onnx", "346054357", "SM8650", "npu-prebuilt-11/bsrofo_vocals_viperx.v75.qnn.onnx"},   // -11: 256-frame pieces, no shared buffer (about 1.9 GB on the NPU in all, biggest piece 369 MB), the 6-stem's band fix
        // Speedworks "2x faster ViperX" (a test, off by default): ViperX with its time positions 2x apart, run at STFT step 882
        {"rofo_viperx_c2.onnx", "347632419", "SM8650", "speedworks-1/bsrofo_vocals_viperx_c2.v75.qnn.onnx"},
        // Speedworks "2x faster vocals" with Kim (Mel-Band RoFormer vocals, time positions 2x apart; 256-frame pieces, as ViperX)
        {"rofo_kim_c2.onnx", "467525479", "SM8650", "speedworks-1/melrofo_vocals_kim_c2.v75.qnn.onnx"},
        {"rofo6_rs.onnx", "354720142", "SM8650", "speedworks-1/bsrofo_sw_rs.v75.qnn.onnx"},   // Speedworks test: SW with the rotary split (rofo_export.py sw_rs)
        {"mdx23c.onnx", "224370793", "SM8650", "npu-prebuilt-6/mdx23c_instvoc_hq.v75.qnn.onnx"},
        // BS Conformer (4 stems; app and NPU file on rofo-cpu-1, build.sh rofo_conf): six pieces, 256 frames, as SW and ViperX (253 MB)
        {"rofo_conf.onnx", "158183343", "SM8650", "rofo-cpu-1/bsconf_4stem.v75.qnn.onnx"},
        // becruily's guitar (Mel-Band RoFormer, dim 256, depth 4; app and NPU file on rofo-cpu-1, build.sh rofo_guitar): four pieces, 512 frames
        {"rofo_guitar.onnx", "50751062", "SM8650", "rofo-cpu-1/melrofo_guitar_becruily.v75.qnn.onnx"},
        // BandIt v2 (speech, music, effects; app and NPU file on rofo-cpu-1, build.sh rofo_bandit): its GRUs written out step by step,
        // eight pieces, 256 frames (2.7 s at 48 kHz); the app's CPU file takes 751. Phones without this file never try the NPU (cpu flag).
        {"bandit.onnx", "74410127", "SM8650", "rofo-cpu-1/bandit_v2_dme.v75.qnn.onnx"},
        {"dft_vocals.onnx", "165612636", "SM8650", "npu-prebuilt-6/htdemucs_ft_vocals.v75.qnn.onnx"},
        {"dft_drums.onnx", "165612636", "SM8650", "npu-prebuilt-6/htdemucs_ft_drums.v75.qnn.onnx"},
        {"dft_bass.onnx", "165612636", "SM8650", "npu-prebuilt-6/htdemucs_ft_bass.v75.qnn.onnx"},
        {"dft_other.onnx", "165612636", "SM8650", "npu-prebuilt-6/htdemucs_ft_other.v75.qnn.onnx"},
        // DrumSep v2 (its LSTMs and the attention after them on the CPU), UVR VR (window 2 x 673 x 512, LSTMs on the CPU)
        {"drumsep2.onnx", "168050967", "SM8650", "npu-prebuilt-6/drumsep_v2.v75.qnn.onnx"},
        // DrumSep MDX23C (six drum parts; app and NPU file on rofo-cpu-1, build.sh mdx23c_drumsep6): six pieces, as MDX23C InstVoc HQ
        {"drumsep6.onnx", "219149147", "SM8650", "rofo-cpu-1/drumsep6_mdx23c.v75.qnn.onnx"},
        // DrumSep 5 parts (jarredou; weights read from Intel's OpenVINO copy by tools/npu/ov_import.py; build.sh mdx23c_drumsep5): six pieces, as DrumSep MDX23C
        {"drumsep5.onnx", "219145051", "SM8650", "rofo-cpu-1/drumsep5_mdx23c.v75.qnn.onnx"},
        {"vr_deecho.onnx", "126805755", "SM8650", "npu-prebuilt-6/uvr_deecho_normal.v75.qnn.onnx"},
        {"vr_deecho_a.onnx", "126805755", "SM8650", "npu-prebuilt-6/uvr_deecho_aggressive.v75.qnn.onnx"},
        {"vr_dereverb.onnx", "223250504", "SM8650", "npu-prebuilt-6/uvr_deecho_dereverb.v75.qnn.onnx"},
        {"vr_bve.onnx", "223250504", "SM8650", "npu-prebuilt-6/uvr_bve.v75.qnn.onnx"},
        // npu-prebuilt-14: Parakeet TDT 0.6B v2's encoder for captions (build.sh parakeet), in place of the app's int8 encoder; fixed
        // 3601 feature frames (the longest piece), no length input: ParakeetNative pads each piece and decodes only its real frames
        // Sound Search's listening model (LAION CLAP2-M; app and NPU file on clap2-1, build.sh clap2): takes the log-mel picture that
        // SoundHear works out, not the sound. Only SoundHear opens it on the NPU
        {"ss_audio.onnx", "150435852", "SM8650", "clap2-1/clap2m_audio.v75.qnn.onnx"},
        {"pk_enc.onnx", "636386400", "SM8650", "npu-prebuilt-14/parakeet_tdt_enc.v75.qnn.onnx"},
    };
    /** Opt-in 8-bit files (stem settings: "8-bit NPU models"), used instead of the entry above while w8 is on.
     *  npu-prebuilt-12: MDX23C with 8-bit weights in its four middle pieces (tools/npu/quantize.py, build.sh mdx23c_w8; 26 dB worst,
     *  37 dB average from the float model on a held-out song; 146 MB instead of 209). Switching re-downloads the other file. */
    private static final String[][] PREBUILT_W8 = {
        {"mdx23c.onnx", "224370793", "SM8650", "npu-prebuilt-12/mdx23c_instvoc_hq.w8.v75.qnn.onnx"},
        // npu-prebuilt-13: Demucs with 8-bit weights in its cross-transformer (the first and last pieces stay 16-bit; LayerNorm and
        // the per-channel scales stay float). 41-51 dB from the float model on a held-out song; 254 MB instead of 300 (6 stems 244/260).
        {"demucs4.onnx", "316446953", "SM8650", "npu-prebuilt-13/htdemucs.w8.v75.qnn.onnx"},
        {"demucs4s.onnx", "165612636", "SM8650", "npu-prebuilt-13/htdemucs.w8.v75.qnn.onnx"},
        {"demucs6.onnx", "258159781", "SM8650", "npu-prebuilt-13/htdemucs_6s.w8.v75.qnn.onnx"},
        {"dft_vocals.onnx", "165612636", "SM8650", "npu-prebuilt-13/htdemucs_ft_vocals.w8.v75.qnn.onnx"},
        {"dft_drums.onnx", "165612636", "SM8650", "npu-prebuilt-13/htdemucs_ft_drums.w8.v75.qnn.onnx"},
        {"dft_bass.onnx", "165612636", "SM8650", "npu-prebuilt-13/htdemucs_ft_bass.w8.v75.qnn.onnx"},
        {"dft_other.onnx", "165612636", "SM8650", "npu-prebuilt-13/htdemucs_ft_other.w8.v75.qnn.onnx"},
        // BS-RoFormer ViperX: 8-bit weights in its middle pieces (LayerNorm float). 28.6 dB from the float model on a held-out song
        // (masks applied to the song); 341 MB instead of 450.
        {"rofo_viperx.onnx", "346054357", "SM8650", "npu-prebuilt-13/bsrofo_vocals_viperx.w8.v75.qnn.onnx"},
    };
    /** Set for each split from the stem settings; cleared when it ends. */
    private static volatile boolean w8 = false;
    static void setW8(boolean b) { w8 = b; }
    private static String soc() {
        try { return android.os.Build.VERSION.SDK_INT >= 31 ? android.os.Build.SOC_MODEL : ""; } catch (Throwable e) { return ""; }
    }
    private static String fromKey(File f) { return "prebuiltfrom:" + f.getName() + ":" + f.length(); }
    private static String badKey(File f) { return "prebuiltbad:" + f.getName() + ":" + f.length() + ":" + prebuilt(f); }   // a new ready-made file starts with no failures
    /** True when this model has a ready-made NPU graph for this phone's chip (whether or not it worked). */
    static boolean hasPrebuilt(File f) { return prebuilt(f) != null; }

    /** The one ONNX Runtime environment, logging at VERBOSE: ONNX Runtime hands the NPU library's own messages (why a context did
     *  not load) to its default logger at VERBOSE only, so at the default level they were thrown away. Sessions log at WARNING
     *  (quiet()), which also sets the NPU library to report warnings and errors only. Every plugin gets its environment here. */
    static synchronized OrtEnvironment env() {
        try { return OrtEnvironment.getEnvironment(ai.onnxruntime.OrtLoggingLevel.ORT_LOGGING_LEVEL_VERBOSE, "pp"); }
        catch (Throwable e) { return OrtEnvironment.getEnvironment(); }
    }
    static void quiet(OrtSession.SessionOptions o) {
        try { o.setSessionLogLevel(ai.onnxruntime.OrtLoggingLevel.ORT_LOGGING_LEVEL_WARNING); } catch (Throwable ignored) { }
    }

    /** The NPU driver's own error and warning lines since `since` (ms), from this app's part of the system log: ONNX Runtime only
     *  passes on a number (QNN error 4000), the reason is in these lines (QnnDsp, adsprpc, fastrpc). "" when there are none. */
    static String driverLog(long since) {
        try {
            java.text.SimpleDateFormat fmt = new java.text.SimpleDateFormat("MM-dd HH:mm:ss.SSS", java.util.Locale.US);
            Process p = new ProcessBuilder("logcat", "-d", "-v", "time", "-T", fmt.format(new java.util.Date(since - 1000)), "onnxruntime:V", "*:W").redirectErrorStream(true).start();
            java.util.ArrayDeque<String> lib = new java.util.ArrayDeque<>(), rpc = new java.util.ArrayDeque<>();
            try (java.io.BufferedReader r = new java.io.BufferedReader(new java.io.InputStreamReader(p.getInputStream()))) {
                for (String l; (l = r.readLine()) != null; ) {
                    if (!l.matches("(?i).*(qnn|htp|dsp|rpc|onnxruntime|context|graph).*")) continue;
                    // ONNX Runtime's own verbose lines (memory arena growth etc.) are noise: only its QNN lines and its errors/warnings stay
                    if (l.contains("onnxruntime") && !l.matches("(?i).*(qnn|htp|dsp).*") && !l.matches("^\\d\\d-\\d\\d [\\d:.]+ [EWF]/.*")) continue;
                    if (l.contains("bfc_arena") || l.matches(".*onnxruntime\\(\\d+\\):\\s*$")) continue;
                    String t = l.length() > 19 ? l.substring(19).trim() : l;   // drop the date and time
                    if (t.length() > 300) t = t.substring(0, 300) + "\u2026";
                    // the NPU library's own lines (QnnDsp <E> ..., through ONNX Runtime) first; the fastrpc channel lines after
                    java.util.ArrayDeque<String> q = t.matches("(?i).*(qnn|htp|onnxruntime).*") && !t.contains("fastrpc") ? lib : rpc;
                    q.addLast(t); if (q.size() > (q == lib ? 16 : 6)) q.removeFirst();
                }
            }
            p.destroy();
            java.util.List<String> all = new java.util.ArrayList<>(lib); all.addAll(rpc);
            return String.join(" / ", all);
        } catch (Throwable e) { return ""; }
    }
    /** Forgets a failed ready-made graph (the model was deleted, so the next download tries it again). */
    static void forgetPrebuiltFailure(File f) { if (prefs != null && f != null) prefs.edit().remove(badKey(f)).apply(); }
    /** Download address of a ready-made NPU graph for this model on this phone, or null. */
    static String prebuilt(File f) {
        if (f == null) return null;
        String soc = soc(); if (soc == null) soc = "";
        if (w8) for (String[] p : PREBUILT_W8)
            if (p[0].equals(f.getName()) && Long.parseLong(p[1]) == f.length() && soc.toUpperCase(java.util.Locale.ROOT).startsWith(p[2])) return PREBUILT_BASE + p[3];
        for (String[] p : PREBUILT)
            if (p[0].equals(f.getName()) && Long.parseLong(p[1]) == f.length() && soc.toUpperCase(java.util.Locale.ROOT).startsWith(p[2])) return PREBUILT_BASE + p[3];
        String mega = megaPrebuilt(f, soc);
        if (mega != null) return mega;
        return null;
    }
    /** MVSep Mega (NPU files sit in the mega-cpu-1 pre-release next to the app files; build.sh rofo_mega_trunk and rofo_mega_h0 .. h5): the shared trunk (mega.onnx, from mega-cpu-1's
     *  mega_trunk.onnx) and one small head per instrument (mega_<instrument>.onnx), each with its own ready-made NPU file. */
    private static String megaPrebuilt(File f, String soc) {
        String n = f.getName();
        if (!n.startsWith("mega") || !soc.toUpperCase(java.util.Locale.ROOT).startsWith("SM8650")) return null;
        if (n.equals("mega.onnx") && f.length() == 66076464L) return PREBUILT_BASE + "mega-cpu-1/mega_trunk.v75.qnn.onnx";
        if (n.startsWith("mega_") && n.endsWith(".onnx") && f.length() == 25151903L) return PREBUILT_BASE + "mega-cpu-1/" + n.replace(".onnx", ".v75.qnn.onnx");
        return null;
    }
    /** Why this model has no ready-made NPU graph on this phone (shown in the compile note), or "" when it has one. */
    static String noPrebuiltWhy(File f) {
        if (f == null || prebuilt(f) != null || !(f.getName().startsWith("demucs") || f.getName().startsWith("scnet") || f.getName().startsWith("rofo") || f.getName().startsWith("dft_") || f.getName().startsWith("mdx23c") || f.getName().startsWith("drumsep"))) return "";
        String soc = soc(); if (soc == null || soc.isEmpty()) soc = "unknown chip";
        return "no ready-made NPU version for " + f.getName() + " (" + f.length() + " bytes) on " + soc;
    }
    /** Downloads the ready-made graph if this model has one and it is not on the phone yet. Throws when the download fails. */
    static void ensurePrebuilt(File f) throws Exception {
        if (prebuilt(f) == null) return;
        File ctx = qnnCache(f);
        if (ctx.exists() && ctx.lastModified() < f.lastModified()) ctx.delete();
        String url = prebuilt(f), had = prefs == null ? null : prefs.getString(fromKey(f), null);
        if (had != null && !url.equals(had) && prefs != null) prefs.edit().remove(badKey(f)).apply();   // a new file: its old failures do not count
        if (prebuiltGivenUp(f)) return;   // buildQnn explains it
        if (ctx.exists() && !url.equals(had)) {               // downloaded from an older release (or compiled here): fetch the new one
            ctx.delete();
            if (prefs != null) prefs.edit().remove(tuneKey(f.getName().replace(".onnx", ""), f)).remove(badKey(f)).apply();
        }
        if (ctx.exists()) return;
        if (!fetchPrebuilt(f, ctx)) throw new java.util.concurrent.TimeoutException("could not download the ready-made NPU version (" + lastFetchError + "); this split runs on the CPU and the next one tries again");
        if (prefs != null) prefs.edit().putString(fromKey(f), url).apply();
        stage("Loading the ready-made NPU version (" + ctx.length() / 1_000_000L + " MB)…");
    }
    private static volatile String lastFetchError = "no connection?";
    /** Fetches the ready-made graph into the cache file. False when there is none or the download fails (the phone then compiles as before). */
    private static boolean fetchPrebuilt(File f, File ctx) {
        String url = prebuilt(f);
        if (url == null) return false;
        File part = new File(ctx.getPath() + ".part");
        try {
            java.net.HttpURLConnection c = (java.net.HttpURLConnection) new java.net.URL(url).openConnection();
            c.setInstanceFollowRedirects(true);
            c.setConnectTimeout(20000); c.setReadTimeout(45000);
            int code = c.getResponseCode();
            if (code != 200) { c.disconnect(); lastFetchError = "server answered " + code; return false; }
            long want = c.getContentLengthLong(), got = 0, t0 = System.currentTimeMillis(), shown = 0;
            stage("Downloading the ready-made NPU version (first time only, no compiling on the phone)… 0 of " + Math.max(0, want) / 1_000_000L + " MB");
            try (java.io.InputStream in = c.getInputStream(); java.io.OutputStream out = new java.io.FileOutputStream(part)) {
                byte[] b = new byte[1 << 16]; int n;
                while ((n = in.read(b)) > 0) {
                    out.write(b, 0, n); got += n;
                    long now = System.currentTimeMillis();
                    if (now - shown > 1000) {
                        shown = now;
                        long kbs = got / Math.max(1, now - t0);   // bytes per ms = kB/s
                        stage("Downloading the ready-made NPU version (first time only)… " + got / 1_000_000L + " of " + Math.max(0, want) / 1_000_000L + " MB, " + kbs / 1000 + "." + (kbs % 1000) / 100 + " MB/s");
                    }
                }
            } finally { c.disconnect(); }
            if (want > 0 && part.length() != want) { part.delete(); lastFetchError = "download cut off at " + part.length() / 1_000_000L + " MB"; return false; }
            ctx.delete();
            return part.renameTo(ctx);
        } catch (Throwable e) { part.delete(); lastFetchError = e.getClass().getSimpleName() + (e.getMessage() != null ? ": " + e.getMessage() : ""); return false; }
    }

    /** Compiled NPU graph saved next to the model, so only the first load pays the (long) compile. */
    static File qnnCache(File f) { return new File(f.getParentFile(), f.getName() + ".qnn.onnx"); }

    /**
     * Qualcomm NPU (HTP) in fp16. Ops the NPU cannot take stay on the CPU. Free batch dims are fixed to 1 (the NPU
     * needs static shapes). The first load compiles the graph and saves it (EP context); later loads read that file.
     */
    private static OrtSession buildQnn(OrtEnvironment env, File f) throws Exception {
        File ctx = qnnCache(f);
        if (ctx.exists() && ctx.lastModified() < f.lastModified()) ctx.delete();   // model replaced: compile again
        if (hasPrebuilt(f)) {                                                    // ready-made graph for this chip: never compile on the phone
            String bad = prefs == null ? null : prefs.getString(badKey(f), null);
            final int fails = badCount(bad);
            if (prebuiltGivenUp(f)) throw new PrebuiltLoadFail("the ready-made NPU version failed to load " + fails + " times on this phone, so the CPU is used (turn on \u201cRetry the NPU every time\u201d, or delete and re-download the model, to try again). Last error: " + badMsg(bad));
            if (!ctx.exists()) {
                if (!fetchPrebuilt(f, ctx)) throw new java.util.concurrent.TimeoutException("could not download the ready-made NPU version (" + lastFetchError + "); this split runs on the CPU and the next one tries again");
                if (prefs != null) prefs.edit().putString(fromKey(f), prebuilt(f)).apply();
            }
            stage("Loading the ready-made NPU version (" + ctx.length() / 1_000_000L + " MB)" + (fails > 0 ? ", try " + (fails + 1) + " after a failed load" : "") + "\u2026");
            long t0 = System.currentTimeMillis();
            try {
                OrtSession s = env.createSession(ctx.getAbsolutePath(), qnnOpts(false, ctx));
                npuLoad(ctx, "loaded");
                markSlow(f, false);
                if (bad != null && prefs != null) prefs.edit().remove(badKey(f)).apply();   // it loads now: forget the earlier failures
                stage("NPU ready (loaded in " + (System.currentTimeMillis() - t0) / 1000 + " s)");
                return s;
            } catch (Throwable e) {
                String m = e.getMessage() != null ? e.getMessage() : e.getClass().getSimpleName();
                if (m.length() > 600) m = m.substring(0, 600) + "\u2026";
                final String st = npuState();
                npuLoad(ctx, "failed");
                m += st;
                final String drv = driverLog(t0);
                if (!drv.isEmpty()) m += " NPU driver log: " + drv;
                final int n = fails + 1;
                // The file is kept: a load failure (QNN 4000, no free NPU session) is not a damaged download, and deleting it made every retry download it again.
                if (prefs != null) prefs.edit().putString(badKey(f), n + "|" + m).apply();
                throw new PrebuiltLoadFail("the ready-made NPU version did not load (failure " + n + " of " + PREBUILT_TRIES + "; "
                    + (n >= PREBUILT_TRIES ? "the CPU is used from now on until \u201cRetry the NPU every time\u201d is on or the model is downloaded again"
                       : "the next split tries it again") + "): " + m);
            }
        }
        if (ctx.exists()) {
            try { OrtSession s = env.createSession(ctx.getAbsolutePath(), qnnOpts(false, ctx)); npuLoad(ctx, "loaded"); return s; }
            catch (Throwable e) { npuLoad(ctx, "failed"); ctx.delete(); }
        }
        try { OrtSession s = env.createSession(f.getAbsolutePath(), qnnOpts(true, ctx)); npuLoad(f, "compiled and loaded"); return s; }
        catch (Throwable e) {
            npuLoad(f, "compile failed");
            ctx.delete();
            // The context dump itself can fail on some graphs. Compiling again without it is fine for small models, but for big ones
            // (Demucs, SCNet Large) it doubles a many-minute compile and still saves nothing, so every split would compile again.
            if (f.length() > 40_000_000L) throw (e instanceof Exception) ? (Exception) e : new RuntimeException(e);
            OrtSession s = env.createSession(f.getAbsolutePath(), qnnOpts(false, ctx));
            npuLoad(f, "compiled and loaded");
            return s;
        }
    }

    private static OrtSession.SessionOptions qnnOpts(boolean dump, File ctx) throws Exception {
        OrtSession.SessionOptions o = new OrtSession.SessionOptions();
        quiet(o);
        o.setIntraOpNumThreads(threads());                  // for the ops left on the CPU
        try { o.addConfigEntry("session.intra_op.allow_spinning", customSpin ? "1" : "0"); } catch (Throwable ignored) { }
        o.setOptimizationLevel(OrtSession.SessionOptions.OptLevel.ALL_OPT);
        for (String d : new String[] {"batch_size", "batch", "N"}) { try { o.setSymbolicDimensionValue(d, 1); } catch (Throwable ignored) { } }
        if (dump) {
            o.addConfigEntry("ep.context_enable", "1");
            o.addConfigEntry("ep.context_embed_mode", "1");
            o.addConfigEntry("ep.context_file_path", ctx.getAbsolutePath());
        }
        Map<String, String> q = new HashMap<>();
        q.put("backend_path", "libQnnHtp.so");
        q.put("htp_performance_mode", burst ? "burst" : "sustained_high_performance");   // long splits: fast without the burst-mode heat spike, unless the custom level asks for burst
        q.put("enable_htp_fp16_precision", "1");                       // float models run in fp16 on the NPU
        if (dump) q.put("htp_graph_finalization_optimization_mode", QNN_FINALIZE_MODE);   // only the compiling load needs it
        o.addQnn(q);
        return o;
    }

    private static OrtSession buildPlain(OrtEnvironment env, File f, boolean nnapi, boolean lowMem) throws Exception {
        OrtSession.SessionOptions o = new OrtSession.SessionOptions();
        quiet(o);
        int th = threads();
        o.setIntraOpNumThreads(th);
        try { o.setInterOpNumThreads(1); } catch (Throwable ignored) { }
        // Idle pool threads normally busy-wait for the next op, which burns power for nothing.
        // These models are big convolutions, so sleeping between ops costs almost no speed.
        try { o.addConfigEntry("session.intra_op.allow_spinning", customSpin ? "1" : "0"); } catch (Throwable ignored) { }
        o.setOptimizationLevel(OrtSession.SessionOptions.OptLevel.ALL_OPT);
        if (lowMem) {   // Demucs (316 MB)
            try {
                o.setCPUArenaAllocator(false);
                o.setMemoryPatternOptimization(false);
                o.setExecutionMode(OrtSession.SessionOptions.ExecutionMode.SEQUENTIAL);
            } catch (Throwable ignored) { }
        }
        if (nnapi) {
            addNnapi(o);                                    // phone GPU / NPU, fp16 math when the runtime supports the flag
        } else {
            try {
                Map<String, String> xo = new HashMap<>();
                xo.put("intra_op_num_threads", String.valueOf(th));
                o.addXnnpack(xo);                           // fast CPU kernels; skipped silently if missing
            } catch (Throwable ignored) { }
        }
        return env.createSession(f.getAbsolutePath(), o);
    }

    /** NNAPI with the FP16 flag (the NPU is far faster and cooler in half precision). Falls back to plain NNAPI on older runtimes. */
    @SuppressWarnings({"unchecked", "rawtypes"})
    private static void addNnapi(OrtSession.SessionOptions o) throws Exception {
        try {
            Class<?> fc = Class.forName("ai.onnxruntime.providers.NNAPIFlags");
            Enum fp16 = Enum.valueOf((Class) fc, "USE_FP16");
            o.getClass().getMethod("addNnapi", EnumSet.class).invoke(o, EnumSet.of(fp16));
        } catch (Throwable t) {
            o.getClass().getMethod("addNnapi").invoke(o);
        }
    }

    static FloatBuffer directFloats(int n) {
        return ByteBuffer.allocateDirect(n * 4).order(ByteOrder.nativeOrder()).asFloatBuffer();
    }

    static void fill(FloatBuffer b, float[] a) {
        b.clear();
        b.put(a);
        b.rewind();
    }

    /**
     * Opens a model on the best road. With wantNnapi, the first time (and shape known) both roads
     * are timed on one real-sized input and the faster one is remembered for this model on this phone.
     * Pass shape = null to skip the timing (NNAPI is then used unless a past result says CPU).
     */
    static Sess open(OrtEnvironment env, String key, File f, boolean wantNnapi, long[] shape) throws Exception {
        return open(env, key, f, wantNnapi, shape, true);
    }

    /** tune = false: never run the NNAPI-vs-CPU race. A verdict from an earlier race is still honored, otherwise NNAPI is used
     *  as asked (run() already swaps to CPU on a crash or NaN and remembers it). */
    static Sess open(OrtEnvironment env, String key, File f, boolean wantNnapi, long[] shape, boolean tune) throws Exception {
        final String wk = warmKey(key, f, wantNnapi);
        Sess w = takeWarm(wk);
        if (w != null) return w;
        clk(0, 1);
        try { Sess s = open0(env, key, f, wantNnapi, shape, tune); s.warmKey = wk; s.wanted = wantNnapi; return s; }
        finally { clk(0, -1); }
    }

    private static Sess open0(OrtEnvironment env, String key, File f, boolean wantNnapi, long[] shape, boolean tune) throws Exception {
        if (!tune) shape = null;
        if (!wantNnapi) return reg(new Sess(build(env, f, false), f, key, false));
        String tk = tuneKey(key, f);
        String v = verdict(tk);
        if ("CPU".equals(v)) {
            final String rem = "an earlier NPU attempt failed or lost the speed test, so the CPU is remembered for this model (switch on \u201cRetry the NPU every time\u201d to try again)";
            if (lastNpuNote == null) lastNpuNote = rem;
            Sess cs = reg(new Sess(build(env, f, false), f, key, false));
            if (cs.why == null) cs.why = rem;
            return cs;
        }
        if ("NNAPI".equals(v)) {
            try { return reg(new Sess(build(env, f, true), f, key, true)); }
            catch (Throwable e) { npuFailed(e); rememberCpu(tk, e); return reg(new Sess(build(env, f, false), f, key, false)); }
        }
        OrtSession nn;
        try { nn = build(env, f, true); }
        catch (Throwable e) { npuFailed(e); rememberCpu(tk, e); return reg(new Sess(build(env, f, false), f, key, false)); }
        if (shape == null) return reg(new Sess(nn, f, key, true));
        OrtSession cp = build(env, f, false);
        long tn;
        try { tn = time(env, nn, shape); }
        catch (Throwable e) {
            try { nn.close(); } catch (Exception ignored) { }
            rememberCpu(tk, e);
            return reg(new Sess(cp, f, key, false));
        }
        long tc = time(env, cp, shape);
        boolean useNn = tn < tc * 0.85;   // NNAPI must win clearly: it can differ slightly in precision
        remember(tk, useNn ? "NNAPI" : "CPU");
        if (useNn) { try { cp.close(); } catch (Exception ignored) { } return reg(new Sess(nn, f, key, true)); }
        try { nn.close(); } catch (Exception ignored) { }
        return reg(new Sess(cp, f, key, false));
    }

    /**
     * Demucs on the Qualcomm NPU (QNN HTP). Plain NNAPI rejects or crawls on Demucs, so other phones stay on the CPU.
     * The NPU takes the convolutions and attention, and the ops it can't run (the STFT inside the graph) stay on the CPU.
     * tune (the "Speed test NPU vs CPU" checkbox): time one real segment on both roads and remember the faster one.
     * Without it the NPU is used as asked, and only a crash or NaN output moves Demucs to the CPU (remembered), like other models.
     * Crash guard: "TRYING" is written (synchronously) before the NPU is touched and cleared after the first good NPU run. If the
     * app dies in between (compile, race or first run), the next split finds "TRYING" and uses the CPU for good.
     * Needs a roomy phone: a race loads both copies of the 316 MB model.
     */
    static final int NPU_LIMIT_S = 480;    // outer limit (load + speed test); the compile itself has qnnLimitMs (Demucs: about 5.5 min)

    /** True when this Demucs load will compile the NPU graph first (slow, once): the page shows a note. */
    static boolean demucsCompiles(String key, File f, boolean wantNpu) {
        if (!wantNpu || !qnn() || !roomy() || prefs == null) return false;
        String v = verdict(tuneKey(key, f));
        return !"CPU".equals(v) && !"TRYING".equals(v) && !qnnCache(f).exists() && !COMPILING.contains(f.getAbsolutePath()) && !compileTimedOut(f) && prebuilt(f) == null;
    }

    static Sess openDemucs(OrtEnvironment env, String key, File f, boolean wantNpu, int seg, boolean tune) throws Exception {
        final String wk = warmKey("demucs:" + key, f, wantNpu);
        Sess w = takeWarm(wk);
        if (w != null) return w;
        clk(0, 1);
        try { Sess s = openDemucs0(env, key, f, wantNpu, seg, tune); s.warmKey = wk; s.wanted = wantNpu; return s; }
        finally { clk(0, -1); }
    }

    private static Sess openDemucs0(OrtEnvironment env, String key, File f, boolean wantNpu, int seg, boolean tune) throws Exception {
        if (!wantNpu || !qnn() || !roomy() || prefs == null) {   // each road to the CPU says why
            lastNpuNote = !wantNpu ? "the NPU is switched off" : prefs == null ? "settings not ready"
                : !qnn() ? "the NPU library was not found (libQnnHtp.so in " + libDir + ") or this is not a Qualcomm chip"
                : "Demucs on the NPU needs about 6 GB of RAM (this phone reports " + totalRam / 1_000_000L + " MB)";
            return open(env, key, f, false, null);
        }
        final String tk = tuneKey(key, f), id = f.getAbsolutePath();
        String v = verdict(tk);
        if (COMPILING.contains(id)) {                         // an earlier split's compile is still running: no second one, no verdict change
            lastNpuNote = "the NPU is still compiling Demucs from the last split (it keeps going in the background); this split runs on the CPU";
            return open(env, key, f, false, null);
        }
        if ("TRYING".equals(v)) {
            lastNpuNote = "the NPU crashed the app last time, so Demucs stays on the CPU (switch on \u201cRetry the NPU every time\u201d to try again)";
            remember(tk, "CPU"); return open(env, key, f, false, null);
        }
        if ("CPU".equals(v)) {
            lastNpuNote = "an earlier NPU attempt failed or lost the speed test, so the CPU is remembered for Demucs (switch on \u201cRetry the NPU every time\u201d to try again)";
            return open(env, key, f, false, null);
        }
        try { ensurePrebuilt(f); }                            // the download is not part of the load time limit
        catch (Exception e) { lastNpuNote = e.getMessage(); stage("Running Demucs on the CPU: " + e.getMessage()); return open(env, key, f, false, null); }
        final boolean race = tune && v == null;               // a verdict from an earlier race is honored
        if (!ignoreVerdicts) { prefs.edit().putString(tk, "TRYING").commit(); TRYING_FOR.put(id, tk); }
        // Time limit: the first NPU load compiles the whole 316 MB graph. If that (plus the race) is not done in the limit, this
        // split goes to the CPU. Nothing is remembered for a timeout: the compile keeps running (COMPILING), saves its graph, settles
        // the crash guard when it ends, and the next split loads the saved graph in seconds. Only a real failure keeps Demucs on the CPU.
        final Sess[] got = new Sess[1];
        final Throwable[] err = new Throwable[1];
        final boolean[] late = new boolean[1];
        Thread t = new Thread(() -> {
            Sess r = null; Throwable e0 = null;
            try { r = open(env, key, f, true, race ? new long[] {1, 2, seg} : null, race); } catch (Throwable e) { e0 = e; }
            synchronized (got) {
                if (late[0]) { if (r != null) close(r); if (e0 != null) rememberCpu(tk, e0); return; }
                got[0] = r; err[0] = e0; got.notifyAll();
            }
        }, "demucs-npu-load");
        t.start();
        Sess s;
        synchronized (got) {
            long end = System.currentTimeMillis() + NPU_LIMIT_S * 1000L;
            while (got[0] == null && err[0] == null) {
                long left = end - System.currentTimeMillis();
                if (left <= 0) break;
                got.wait(left);
            }
            if (got[0] == null && err[0] == null) late[0] = true;
            s = got[0];
        }
        if (s == null) {                                      // too slow, or failed: CPU for this split
            if (err[0] != null) { if (lastNpuNote == null) lastNpuNote = "NPU failed: " + err[0].getMessage(); TRYING_FOR.remove(id); clearTrying(tk); rememberCpu(tk, err[0]); }
            else if (lastNpuNote == null) lastNpuNote = "the NPU was still loading after " + NPU_LIMIT_S / 60 + " min; this split runs on the CPU and the NPU will be ready next time";
            stage("Running Demucs on the CPU instead: " + lastNpuNote);
            return open(env, key, f, false, null);
        }
        if (!s.nn) return s;                                  // the race, or a timeout inside the load, already left its note
        if (!ignoreVerdicts) prefs.edit().putString(tk, "TRYING").commit();   // the load worked: guard the first real run too
        s.guard = tk;
        s.guardVal = race || "NNAPI".equals(v) ? "NNAPI" : null;   // after the first good run: keep the verdict, or no note at all
        return s;
    }

    /** True when the input has sound but the first output is all (near) zero: a broken NPU graph, not a quiet song.
     *  The split is then stopped (owner's choice: no CPU run for this case). */
    private static boolean silentFromSound(FloatBuffer in, OrtSession.Result r) {
        try {
            float inPeak = 0f;
            int p = in.position(), n = in.limit();
            for (int i = 0; i < n; i++) inPeak = Math.max(inPeak, Math.abs(in.get(i)));
            in.position(p);
            if (inPeak < 1e-3f) return false;                    // a silent piece: silence out is right
            Object o = r.get(0);
            if (!(o instanceof OnnxTensor)) return false;
            FloatBuffer fb = ((OnnxTensor) o).getFloatBuffer();
            int q = fb.position(), m = fb.remaining();
            for (int i = 0; i < m; i++) if (Math.abs(fb.get(q + i)) > 1e-6f) return false;
            return true;
        } catch (Throwable t) { return false; }
    }

    /** True when the first output has no NaN/Inf (NNAPI fp16 can overflow). Anything unreadable counts as fine. */
    private static boolean allFinite(OrtSession.Result r) {
        try {
            Object o = r.get(0);
            if (!(o instanceof OnnxTensor)) return true;
            FloatBuffer fb = ((OnnxTensor) o).getFloatBuffer();
            int p = fb.position(), n = fb.remaining();
            for (int i = 0; i < n; i++) { float v = fb.get(p + i); if (Float.isNaN(v) || Float.isInfinite(v)) return false; }
            return true;
        } catch (Throwable t) { return true; }
    }

    /** The session's first input shape, or null when it cannot be read. */
    static long[] inShape(OrtSession s) {
        try { Object o = s.getInputInfo().values().iterator().next().getInfo(); return o instanceof ai.onnxruntime.TensorInfo ? ((ai.onnxruntime.TensorInfo) o).getShape() : null; }
        catch (Throwable e) { return null; }
    }

    private static long time(OrtEnvironment env, OrtSession s, long[] shape) throws Exception {
        long[] own = inShape(s);                      // a model file with fixed sizes is timed at its own sizes
        if (own != null && own.length == shape.length) { boolean fixed = true; for (long d : own) if (d <= 0) fixed = false; if (fixed) shape = own; }
        int n = 1;
        for (long d : shape) n *= (int) d;
        FloatBuffer b = directFloats(n);
        for (int i = 0; i < n; i++) b.put(i, 0.05f + (i % 13) * 0.01f);
        String in = s.getInputNames().iterator().next();
        long t = 0;
        for (int r = 0; r < 2; r++) {                 // run 1 warms up (NNAPI compiles here), run 2 is timed
            b.rewind();
            long t0 = System.nanoTime();
            try (OnnxTensor x = OnnxTensor.createTensor(env, b, shape);
                 OrtSession.Result res = s.run(Collections.singletonMap(in, x))) {
                res.get(0);
                if (!allFinite(res)) return Long.MAX_VALUE;   // a road that gives NaN never wins the race
            }
            t = System.nanoTime() - t0;
        }
        return t;
    }

    /** NPU clock for the next runs: "burst" (top clock) or "sustained_high_performance". Null: the session's own setting.
     *  The separator sets it per piece from the phone's heat (Throttle.cool) when no optimization level was picked. */
    static volatile String runPerf = null;
    private static final Map<String, OrtSession.RunOptions> PERF_OPTS = new HashMap<>();
    private static synchronized OrtSession.RunOptions perfOpts(String mode) {
        OrtSession.RunOptions o = PERF_OPTS.get(mode);
        if (o == null) {
            try { o = new OrtSession.RunOptions(); o.addRunConfigEntry("qnn.htp_perf_mode", mode); }   // ONNX Runtime's per-run QNN clock (OnRunStart)
            catch (Throwable e) { return null; }
            PERF_OPTS.put(mode, o);
        }
        return o;
    }

    private static OrtSession.Result once(OrtEnvironment env, Sess x, FloatBuffer in, long[] dims) throws Exception {
        in.rewind();
        final String perf = runPerf;
        final OrtSession.RunOptions ro = perf != null && x.nn && qnn() ? perfOpts(perf) : null;
        try (OnnxTensor t = OnnxTensor.createTensor(env, in, dims)) {   // direct buffer: no copy
            return ro != null ? x.s.run(Collections.singletonMap(x.inName, t), ro) : x.s.run(Collections.singletonMap(x.inName, t));
        }
    }

    /** Runs the model. If an NNAPI session fails or returns NaN/Inf, swaps it for a CPU one, remembers that, and retries once. */
    /** Limit for the very first NPU run of a session (one piece of audio; normally a few seconds). */
    static final int FIRST_RUN_LIMIT_S = 90;

    /** First NPU run of a session, with a time limit. Null when it ran past the limit (it is abandoned: a native run can't be stopped). */
    private static OrtSession.Result firstRun(OrtEnvironment env, Sess x, FloatBuffer in, long[] dims) throws Exception {
        stage("Running the first piece on the NPU…");
        final Object lock = new Object();
        final OrtSession.Result[] got = new OrtSession.Result[1];
        final Exception[] err = new Exception[1];
        final boolean[] done = new boolean[1], late = new boolean[1];
        final long t0 = System.currentTimeMillis();
        Thread t = new Thread(() -> {
            OrtSession.Result r = null; Exception e0 = null;
            try { r = once(env, x, in, dims); } catch (Exception e) { e0 = e; } catch (Throwable e) { e0 = new RuntimeException(e); }
            synchronized (lock) {
                if (late[0]) { if (r != null) { try { r.close(); } catch (Exception ignored) { } } return; }
                got[0] = r; err[0] = e0; done[0] = true; lock.notifyAll();
            }
        }, "npu-first-run");
        t.setDaemon(true);
        t.start();
        synchronized (lock) {
            long end = t0 + FIRST_RUN_LIMIT_S * 1000L;
            while (!done[0]) {
                long left = end - System.currentTimeMillis();
                if (left <= 0) break;
                lock.wait(left);
            }
            if (!done[0]) { late[0] = true; return null; }
        }
        if (err[0] != null) throw err[0];
        stage("NPU running (first piece took " + (System.currentTimeMillis() - t0) / 100 / 10.0 + " s)");
        return got[0];
    }

    /** Where a model really ran, told to the page as soon as its first piece is done (and again the moment it falls back or fails). */
    /** switched: this model was on the NPU and has just been moved to the CPU (on its first piece or partway). */
    interface RunListener { void ran(String model, String accel, double firstSec, String why, boolean failed, boolean switched); }
    static volatile RunListener runListener = null;
    /** Where the last piece really ran ("NPU", "NNAPI" or "CPU"), read from the session that ran it; sent with every progress event. */
    static volatile String lastRunAccel = null;
    private static void told(Sess x, String accel, double sec, String why, boolean failed, boolean switched) {
        RunListener l = runListener;
        if (l == null) return;
        String m = x.key != null ? x.key : x.f != null ? x.f.getName() : "model";
        try { l.ran(m, accel, sec, why, failed, switched); } catch (Throwable ignored) { }
    }

    static OrtSession.Result run(OrtEnvironment env, Sess x, FloatBuffer in, long[] dims) throws Exception {
        final boolean wasNn = x.nn, first = !x.told;
        final long t0 = System.currentTimeMillis();
        final OrtSession.Result r;
        clk(1, 0);
        try { r = run0(env, x, in, dims); }
        catch (Exception e) {
            if (!x.failTold) { x.failTold = true; x.told = true; told(x, x.accel(), -1, e.getMessage() != null ? e.getMessage() : e.toString(), true, false); }
            throw e;
        }
        finally { clk(-1, 0); }
        lastRunAccel = x.accel();   // x.nn is the session that just ran this piece, after any fallback inside run0
        if (first || wasNn != x.nn) {
            x.told = true;
            // on the CPU: say why it is not on the NPU (a failed load, a remembered verdict, or the fallback that just happened)
            told(x, x.accel(), (System.currentTimeMillis() - t0) / 1000.0, x.nn ? null : wasNn ? lastNpuNote : x.why, false, wasNn && !x.nn);
        }
        return r;
    }

    /** An NPU run error with the driver's own lines since t added (QNN 1003 alone does not say what failed). */
    private static Exception withDriverLog(Exception e, long t) {
        final String drv = driverLog(t);
        if (drv.isEmpty()) return e;
        return new Exception((e.getMessage() != null ? e.getMessage() : e.toString()) + " NPU driver log: " + drv, e);
    }

    private static OrtSession.Result run0(OrtEnvironment env, Sess x, FloatBuffer in, long[] dims) throws Exception {
        if (x.nn && x.f != null && !x.ranOnce) synchronized (x) { if (!x.ranOnce) {   // other threads wait for the first run's verdict
            x.ranOnce = true;
            OrtSession.Result r0 = null; boolean failed = false;
            final long tr = System.currentTimeMillis();
            try { r0 = firstRun(env, x, in, dims); } catch (Exception e) { failed = true; npuFailed(withDriverLog(e, tr)); stage("The NPU failed on the first piece (" + lastNpuNote + "); switching to the CPU…"); }
            if (r0 == null && !failed) {             // stuck or far too slow: leave that run behind (its session is not closed under it)
                lastNpuNote = "the NPU took over " + FIRST_RUN_LIMIT_S + " s on the first piece (it should take a few seconds), so this split runs on the CPU";
                stage("The NPU was too slow on the first piece; switching to the CPU…");
                REG.remove(x.s);
                x.s = build(env, x.f, false);
                x.names();                                // the CPU model has its own input/output names (the NPU file's are b0, b1…)
                x.nn = false;
                REG.put(x.s, x);
                if (x.guard != null) { remember(x.guard, "CPU"); x.guard = null; }
                remember(tuneKey(x.key, x.f), "CPU");
                return once(env, x, in, dims);
            }
            if (r0 != null) {
                if (silentFromSound(in, r0)) {           // broken NPU output: stop the split, no CPU run, nothing saved
                    try { r0.close(); } catch (Exception ignored) { }
                    throw new Exception("the NPU returned silence for a piece that has sound, so the split was stopped (nothing was saved)");
                }
                if (allFinite(r0)) {
                    if (x.guard != null && prefs != null) {
                        if (x.guardVal == null) prefs.edit().remove(x.guard).apply(); else remember(x.guard, x.guardVal);
                        x.guard = null;
                    }
                    return r0;
                }
                try { r0.close(); } catch (Exception ignored) { }
                lastNpuNote = "the NPU gave invalid numbers (NaN) on the first piece";
            }
            OrtSession old = x.s;                     // failed or NaN: CPU from here, as below
            x.s = build(env, x.f, false);
            x.names();                                // the CPU model has its own input/output names (the NPU file's are b0, b1…)
            x.nn = false;
            REG.remove(old);
            REG.put(x.s, x);
            try { old.close(); } catch (Exception ignored) { }
            remember(tuneKey(x.key, x.f), "CPU");
            return once(env, x, in, dims);
        } }
        final long tr = System.currentTimeMillis();
        try {
            OrtSession.Result r = once(env, x, in, dims);
            if (!x.nn || x.f == null || allFinite(r)) {
                if (x.nn && x.guard != null && prefs != null) {   // first good NPU run: the crash guard is no longer needed
                    if (x.guardVal == null) prefs.edit().remove(x.guard).apply(); else remember(x.guard, x.guardVal);
                    x.guard = null;
                }
                return r;
            }
            try { r.close(); } catch (Exception ignored) { }
            lastNpuNote = "the NPU gave invalid numbers (NaN) partway through";
        } catch (Exception e) {
            if (!x.nn || x.f == null) throw e;
            npuFailed(withDriverLog(e, tr));
        }
        OrtSession old = x.s;
        x.s = build(env, x.f, false);
        x.names();                                // the CPU model has its own input/output names (the NPU file's are b0, b1…)
        x.nn = false;
        REG.remove(old);
        REG.put(x.s, x);
        try { old.close(); } catch (Exception ignored) { }
        remember(tuneKey(x.key, x.f), "CPU");
        return once(env, x, in, dims);
    }
}
