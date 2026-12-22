package com.pressplay.media;

import android.os.Build;
import android.os.StatFs;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.util.zip.ZipFile;

/** Real device storage numbers (the WebView's navigator.storage.estimate() only reports its own small quota). */
@CapacitorPlugin(name = "PPStorage")
public class StoragePlugin extends Plugin {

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
