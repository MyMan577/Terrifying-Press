package com.pressplay.media;

import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.BatteryManager;
import android.os.Build;
import android.os.PowerManager;
import android.os.SystemClock;

/**
 * Keeps long separations (MDX-Net, Demucs, Spleeter) from cooking the chip.
 * Call tick() once per finished chunk on the worker thread.
 * Full speed while the phone is cool. When it warms up, sleeps a share of each chunk's
 * own working time, so it eases off smoothly instead of hitting a hard thermal throttle.
 * Reads three signals, because OEMs differ: thermal headroom (API 30+, forecast),
 * thermal status (API 29+), and battery temperature (every device).
 */
final class Throttle {
    private final Context ctx;
    private final PowerManager pm;
    private final double baseline;   // fixed extra duty from the app (0 = adaptive only)
    private final boolean fast;      // no optimization level picked: only rest when the phone itself reports critical heat
    private long last = 0;           // when the current chunk started
    private long probedAt = 0;
    private double cached = 0;

    Throttle(Context c, double baselineDuty) { this(c, baselineDuty, false); }

    Throttle(Context c, double baselineDuty, boolean fastMode) {
        fast = fastMode;
        ctx = c.getApplicationContext();
        pm = (PowerManager) ctx.getSystemService(Context.POWER_SERVICE);
        baseline = Math.max(0, Math.min(2, baselineDuty));
    }

    /** Sleeps (if needed) after a chunk. Sleep = chunk working time x factor, capped at 8 s. */
    void tick() {
        long now = SystemClock.elapsedRealtime();
        if (last == 0) { last = now; return; }                 // first chunk: just start the clock
        long work = Math.max(1, now - last);
        double f = Math.max(baseline, factor(now));
        long ms = (long) Math.min(8000, work * f);
        if (ms > 20) {
            try { Thread.sleep(ms); }
            catch (InterruptedException e) { Thread.currentThread().interrupt(); }
        }
        last = SystemClock.elapsedRealtime();
    }

    /** Current rest factor without sleeping (used by the page through the plugin's thermal() method). */
    synchronized double peek() { return factor(SystemClock.elapsedRealtime()); }

    private double factor(long now) {
        if (now - probedAt < 1500) return cached;              // headroom must not be polled faster than ~1/s
        probedAt = now;
        if (fast) return (cached = fastFactor());
        double f = 0;
        try {
            if (Build.VERSION.SDK_INT >= 30 && pm != null) {   // forecast 10 s ahead; 1.0 = severe throttling
                float h = pm.getThermalHeadroom(10);
                if (!Float.isNaN(h)) f = Math.max(f, h >= 1f ? 2.0 : ramp(h, 0.9, 1.0, 1.0));   // only close to throttling (0.75 kept a warm phone resting most of the split)
            }
            if (Build.VERSION.SDK_INT >= 29 && pm != null) {
                int s = pm.getCurrentThermalStatus();
                f = Math.max(f, s <= 1 ? 0 : s == 2 ? 0.5 : s == 3 ? 1.5 : 4.0);
            }
            // Battery temperature only on phones with no thermal API (below Android 10). A battery at 39-45 C is normal during a long
            // split (more so while charging), and Android already lowers the clocks itself, so it used to slow every warm split twice.
            Intent b = Build.VERSION.SDK_INT >= 29 ? null : ctx.registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
            if (b != null) {
                double t = b.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, 0) / 10.0;
                if (t > 0) f = Math.max(f, ramp(t, 39, 45, 1.5));
            }
        } catch (Throwable ignored) { }
        return (cached = f);
    }

    /** Fast mode: Android already lowers the clocks itself as the chip warms, so extra rest is only added at
     *  critical heat. The battery-temperature fallback is only used on phones with no thermal API (below Android 10). */
    private double fastFactor() {
        double f = 0;
        try {
            if (Build.VERSION.SDK_INT >= 29 && pm != null) {
                int s = pm.getCurrentThermalStatus();
                f = s >= 5 ? 2.0 : s == 4 ? 0.5 : 0;               // CRITICAL = 4, EMERGENCY = 5, SHUTDOWN = 6
            } else {
                Intent b = ctx.registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
                if (b != null) {
                    double t = b.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, 0) / 10.0;
                    if (t > 0) f = ramp(t, 45, 50, 1.5);
                }
            }
        } catch (Throwable ignored) { }
        return f;
    }

    private boolean hot = false;
    private long coolAt = 0;
    private boolean coolCached = true;

    /** True while the phone is cool enough for the NPU's top clock ("burst"): Android's 10-second heat forecast below 0.6 and no
     *  throttling reported. Once it reaches 0.8 (or any throttling) it stays false until the forecast is back under 0.6, so the
     *  clock does not flip every piece. Phones without the forecast (below Android 11) go by the thermal status alone. */
    synchronized boolean cool() {
        long now = SystemClock.elapsedRealtime();
        if (now - coolAt < 1500) return coolCached;            // headroom must not be polled faster than ~1/s
        coolAt = now;
        try {
            float h = Build.VERSION.SDK_INT >= 30 && pm != null ? pm.getThermalHeadroom(10) : Float.NaN;
            int st = Build.VERSION.SDK_INT >= 29 && pm != null ? pm.getCurrentThermalStatus() : 0;
            if (hot) { if (st == 0 && (Float.isNaN(h) || h < 0.6f)) hot = false; }
            else if (st >= 1 || (!Float.isNaN(h) && h >= 0.8f)) hot = true;
        } catch (Throwable ignored) { hot = true; }
        return coolCached = !hot;
    }

    private static double ramp(double v, double lo, double hi, double max) {
        return v <= lo ? 0 : v >= hi ? max : (v - lo) / (hi - lo) * max;
    }
}
