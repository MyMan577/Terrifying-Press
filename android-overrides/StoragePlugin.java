package com.pressplay.media;

import android.app.ActivityManager;
import android.app.ApplicationExitInfo;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.StatFs;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.PrintWriter;
import java.io.StringWriter;
import java.util.zip.ZipFile;

/** Real device storage numbers (the WebView's navigator.storage.estimate() only reports its own small quota). */
@CapacitorPlugin(name = "PPStorage")
public class StoragePlugin extends Plugin {

    // ---- for Settings > Error log (pp-errlog.js): why the app closed by itself ----
    private static final String CRASH = "pp_crash";
    private static boolean watching = false;

    /** Keeps the text of a crash for the next start, then lets Android handle it as always. */
    @Override
    public void load() {
        if (watching) return;
        watching = true;
        final Context app = getContext().getApplicationContext();
        final Thread.UncaughtExceptionHandler before = Thread.getDefaultUncaughtExceptionHandler();
        Thread.setDefaultUncaughtExceptionHandler((thread, e) -> {
            try {
                StringWriter w = new StringWriter();
                e.printStackTrace(new PrintWriter(w));
                String s = "Thread " + thread.getName() + "\n" + w;
                app.getSharedPreferences(CRASH, Context.MODE_PRIVATE).edit()
                    .putLong("t", System.currentTimeMillis())
                    .putString("text", s.length() > 1300 ? s.substring(0, 1300) : s).commit();   // commit: the app is about to be gone
            } catch (Throwable ignored) { }
            if (before != null) before.uncaughtException(thread, e);
        });
    }

    /**
     * The times Android ended the app since `since` (ms) for a reason that is a fault: {list:[{t, why, more}]}, newest
     * first. Closing it yourself, an update and the like are left out, and so is being removed from memory while the
     * app was neither on screen nor playing: that is how Android normally works. Crashes in native code are also given
     * since `again`, with what Android wrote down about them.
     */
    @PluginMethod
    public void exits(final PluginCall call) {
        final long since = call.getData().optLong("since", 0), again = Math.min(since, call.getData().optLong("again", since));
        new Thread(() -> {
            JSArray list = new JSArray();
            try {
                SharedPreferences p = getContext().getSharedPreferences(CRASH, Context.MODE_PRIVATE);
                long crashAt = p.getLong("t", 0);
                String crash = p.getString("text", "");
                boolean told = crashAt <= since;
                if (Build.VERSION.SDK_INT >= 30) {
                    ActivityManager am = (ActivityManager) getContext().getSystemService(Context.ACTIVITY_SERVICE);
                    for (ApplicationExitInfo x : am.getHistoricalProcessExitReasons(null, 0, 16)) {
                        if (x.getTimestamp() <= (x.getReason() == ApplicationExitInfo.REASON_CRASH_NATIVE ? again : since)) continue;
                        boolean inUse = x.getImportance() <= ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND_SERVICE;
                        String why = exitReason(x.getReason(), inUse);
                        if (why == null) continue;
                        // the page runs in a process of its own (Android System WebView), which can end by itself
                        boolean page = x.getProcessName() != null && x.getProcessName().contains("sandboxed_process");
                        if (page) why = x.getReason() == ApplicationExitInfo.REASON_CRASH_NATIVE ? "The app's page crashed (the web page's own engine)" : why + " (its page)";
                        StringBuilder more = new StringBuilder();
                        if (x.getDescription() != null) more.append(x.getDescription());
                        if (x.getReason() == ApplicationExitInfo.REASON_CRASH && !told && Math.abs(x.getTimestamp() - crashAt) < 15000) {
                            more.append('\n').append(crash);
                            told = true;
                        }
                        if (x.getReason() == ApplicationExitInfo.REASON_ANR) more.append('\n').append(mainThread(x));
                        if (x.getReason() == ApplicationExitInfo.REASON_CRASH_NATIVE) more.append('\n').append(nativeCrash(x));
                        if (x.getReason() == ApplicationExitInfo.REASON_LOW_MEMORY || !inUse || page && x.getPss() > 0) more.append("\nMemory in use: ").append(x.getPss() / 1024).append(" MB");
                        byte[] ai = x.getProcessStateSummary();   // the AI models that were loaded (Mem)
                        if (!page && ai != null && ai.length > 0) more.append("\nAI models loaded: ").append(new String(ai, "UTF-8"));
                        list.put(exit(x.getTimestamp(), why, more.toString()));
                    }
                }
                long goneAt = p.getLong("page", 0);
                if (goneAt > since) list.put(exit(goneAt, "The app opened its page again", p.getString("pageWhy", "")));
                if (!told) list.put(exit(crashAt, "The app crashed", crash));   // Android 10 and older keep no list
            } catch (Throwable e) {
                call.reject("exit reasons: " + e);
                return;
            }
            JSObject o = new JSObject();
            o.put("list", list);
            call.resolve(o);
        }).start();
    }

    private static JSObject exit(long t, String why, String more) {
        JSObject o = new JSObject();
        o.put("t", t);
        o.put("why", why);
        o.put("more", more.trim());
        return o;
    }

    /** null: not a fault. */
    static String exitReason(int reason, boolean inUse) {
        switch (reason) {
            case ApplicationExitInfo.REASON_CRASH: return "The app crashed";
            case ApplicationExitInfo.REASON_CRASH_NATIVE: return "The app crashed in native code (the player, the AI models or the web page's own engine)";
            case ApplicationExitInfo.REASON_ANR: return "The app stopped answering and was closed";
            case ApplicationExitInfo.REASON_INITIALIZATION_FAILURE: return "The app could not start";
            case ApplicationExitInfo.REASON_EXCESSIVE_RESOURCE_USAGE: return "Android closed the app for using too much";
            case ApplicationExitInfo.REASON_LOW_MEMORY: return inUse ? "The phone ran out of memory and closed the app while it was in use" : null;
            case ApplicationExitInfo.REASON_SIGNALED: return inUse ? "Android closed the app while it was in use" : null;
            default: return null;
        }
    }

    /** The app's page is gone (MainActivity): noted for the error log. */
    static void pageGone(Context c, boolean crashed) {
        c.getSharedPreferences(CRASH, Context.MODE_PRIVATE).edit().putLong("page", System.currentTimeMillis())
            .putString("pageWhy", crashed ? "It had crashed" : "Android had closed it to get memory back").apply();
    }

    /** What Android wrote down when native code crashed. "" when it kept nothing (before Android 12, or an old one). */
    private static String nativeCrash(ApplicationExitInfo x) {
        if (Build.VERSION.SDK_INT < 31) return "";
        try (InputStream in = x.getTraceInputStream()) {
            if (in == null) return "Android kept no report of it";
            ByteArrayOutputStream all = new ByteArrayOutputStream();
            byte[] part = new byte[65536];
            for (int n; (n = in.read(part)) > 0 && all.size() < 24 << 20; ) all.write(part, 0, n);
            return CrashReport.read(all.toByteArray());
        } catch (Exception e) { return ""; }
    }

    /** What the main thread was doing when the app stopped answering: its part of the report Android kept. */
    private static String mainThread(ApplicationExitInfo x) {
        if (Build.VERSION.SDK_INT < 30) return "";
        StringBuilder out = new StringBuilder();
        try (InputStream in = x.getTraceInputStream()) {
            if (in == null) return "";
            BufferedReader r = new BufferedReader(new InputStreamReader(in));
            boolean on = false;
            for (String s; (s = r.readLine()) != null && out.length() < 1000; ) {
                if (s.startsWith("\"main\"")) on = true;
                else if (on && s.trim().isEmpty()) break;
                else if (on && s.trim().startsWith("at ") || on && s.trim().startsWith("native:")) out.append(s.trim()).append('\n');
            }
        } catch (Exception e) { return ""; }
        return out.toString();
    }

    private static long dirSize(File f) {
        if (f == null || !f.exists()) return 0;
        if (f.isFile()) return f.length();
        long n = 0;
        File[] kids = f.listFiles();
        if (kids != null) for (File k : kids) n += dirSize(k);
        return n;
    }

    /**
     * Which APK suits this phone, for the update check: `abi` is the processor type Android prefers here ("arm64-v8a" on
     * nearly every phone), `apk` is the kind installed now: "arm64" (64-bit ARM only) or "universal" (every processor).
     */
    @PluginMethod
    public void phone(final PluginCall call) {
        JSObject o = new JSObject();
        o.put("abi", Build.SUPPORTED_ABIS.length > 0 ? Build.SUPPORTED_ABIS[0] : "");
        try (ZipFile z = new ZipFile(getContext().getPackageCodePath())) {
            o.put("apk", z.getEntry("lib/armeabi-v7a/libtranslate_jni.so") != null ? "universal" : "arm64");
        } catch (Exception e) { o.put("apk", ""); }
        call.resolve(o);
    }

    @PluginMethod
    public void info(final PluginCall call) {
        new Thread(() -> {
            try {
                File data = getContext().getFilesDir();
                StatFs fs = new StatFs(data.getAbsolutePath());
                long total = fs.getTotalBytes();
                long free = fs.getAvailableBytes();
                long used = dirSize(data) + dirSize(getContext().getCacheDir()) + dirSize(getContext().getExternalFilesDir(null));
                JSObject o = new JSObject();
                o.put("total", total);
                o.put("free", free);
                o.put("used", used);
                call.resolve(o);
            } catch (Exception e) {
                call.reject(e.getMessage() == null ? "storage info failed" : e.getMessage());
            }
        }).start();
    }
}
