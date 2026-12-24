package com.pressplay.media;

import android.app.ActivityManager;
import android.content.Context;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

/**
 * Keeps the big AI models from filling the phone's memory. Each one (0.5 to 2 GB) is a Holder. A model nobody is using is
 * closed when it has sat idle for its time, when another model needs the room, or when the phone runs short. Newer Android
 * versions no longer warn an app in use about low memory (onTrimMemory), so while a model is loaded this looks for itself.
 * What is loaded is also left with Android, so the error log can name it if the app is closed for memory after all.
 */
final class Mem {
    /** Always kept free for the rest of the phone, the player and the page. */
    static final long SPARE = 1_500_000_000L;
    private static final long LOOK_S = 10;
    private static final List<Holder> ALL = Collections.synchronizedList(new ArrayList<>());
    private static final ScheduledExecutorService TIMER = Executors.newSingleThreadScheduledExecutor(r -> { Thread t = new Thread(r, "model-memory"); t.setDaemon(true); return t; });
    private static volatile Context app;
    private static boolean looking = false;
    private static String told = "";

    static final class Holder {
        final String name;
        private final long idleMs;            // 0: something else decides how long it may stay
        private final Runnable close;         // null: only named in the report (its own code frees it)
        private int busy = 0;
        private boolean loaded = false, was = false;
        private long last = 0;

        Holder(String name, long idleMs, Runnable close) { this.name = name; this.idleMs = idleMs; this.close = close; ALL.add(this); }

        /** Around every load and run: it is never closed in between. Waits for a close that is under way. */
        void begin() { synchronized (this) { if (busy++ == 0) was = loaded; loaded = true; } tell(); look(); }
        void end() { synchronized (this) { busy = Math.max(0, busy - 1); last = System.nanoTime(); if (close == null && busy == 0) loaded = false; } tell(); }
        /** It was closed by its own code. */
        void gone() { synchronized (this) { if (busy == 0) loaded = false; } tell(); }

        /** Between begin() and end(): it was loaded already, so it needs no more room. */
        synchronized boolean wasLoaded() { return was; }
        synchronized boolean isLoaded() { return loaded; }
        private synchronized boolean idle() { return loaded && busy == 0 && close != null; }
        private synchronized long idleFor() { return (System.nanoTime() - last) / 1_000_000L; }
        private boolean drop() {
            synchronized (this) {
                if (!idle()) return false;
                try { close.run(); } catch (Throwable ignored) { }
                loaded = false;
            }
            tell();
            return true;
        }
        private synchronized String state() { return !loaded ? null : name + (busy > 0 ? " (working)" : ""); }
    }

    static void init(Context c) { if (app == null) app = c.getApplicationContext(); }

    /** Before a model of about `need` bytes loads: idle ones go, the longest unused first, until it fits with SPARE left over. */
    static void room(Holder keep, long need) {
        if (short_(need)) Accel.dropWarm();
        for (Holder h : idleOnes()) {
            if (h == keep) continue;
            if (!short_(need)) return;
            h.drop();
        }
    }

    private static List<Holder> idleOnes() {
        List<Holder> l = new ArrayList<>();
        synchronized (ALL) { for (Holder h : ALL) if (h.idle()) l.add(h); }
        l.sort((a, b) -> Long.compare(b.idleFor(), a.idleFor()));
        return l;
    }

    private static boolean short_(long need) {
        ActivityManager.MemoryInfo m = info();
        return m != null && (m.lowMemory || m.availMem - need < Math.min(SPARE, m.totalMem / 5));
    }

    private static ActivityManager.MemoryInfo info() {
        try {
            ActivityManager.MemoryInfo m = new ActivityManager.MemoryInfo();
            ((ActivityManager) app.getSystemService(Context.ACTIVITY_SERVICE)).getMemoryInfo(m);
            return m;
        } catch (Throwable e) { return null; }
    }

    private static synchronized void look() {
        if (looking) return;
        looking = true;
        TIMER.schedule(Mem::check, LOOK_S, TimeUnit.SECONDS);
    }

    /** One look: models past their time go, and all idle ones when the phone is nearly out. Runs only while one is loaded. */
    static void check() {
        try {
            for (Holder h : idleOnes()) if (h.idleMs > 0 && h.idleFor() >= h.idleMs) h.drop();
            ActivityManager.MemoryInfo m = info();
            if (m != null && (m.lowMemory || m.availMem < Math.max(m.threshold * 3 / 2, 600_000_000L))) {
                Accel.dropWarm();
                for (Holder h : idleOnes()) h.drop();
            }
        } catch (Throwable ignored) { }
        boolean any = false;
        synchronized (ALL) { for (Holder h : ALL) any |= h.isLoaded(); }
        synchronized (Mem.class) { looking = false; }
        if (any) look();
        else synchronized (ALL) { for (Holder h : ALL) if (h.isLoaded()) { look(); break; } }   // one loaded just now
    }

    /** Android keeps this line (128 bytes at most) with the reason the app ended: StoragePlugin.exits reads it back. */
    private static void tell() {
        StringBuilder b = new StringBuilder();
        synchronized (ALL) { for (Holder h : ALL) { String s = h.state(); if (s != null) b.append(b.length() > 0 ? ", " : "").append(s); } }
        String s = b.length() > 120 ? b.substring(0, 120) : b.toString();
        synchronized (Mem.class) {
            if (s.equals(told) || app == null || android.os.Build.VERSION.SDK_INT < 30) return;
            told = s;
            try { ((ActivityManager) app.getSystemService(Context.ACTIVITY_SERVICE)).setProcessStateSummary(s.getBytes("UTF-8")); } catch (Throwable ignored) { }
        }
    }
}
