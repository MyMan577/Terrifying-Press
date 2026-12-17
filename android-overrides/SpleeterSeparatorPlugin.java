package com.pressplay.media;

import android.util.Base64;

import ai.onnxruntime.OrtEnvironment;
import ai.onnxruntime.OrtSession;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;

/** Capacitor entry point for the native 2-stem separator. */
@CapacitorPlugin(name = "SpleeterSeparator")
public class SpleeterSeparatorPlugin extends Plugin {

    private File modelFile(String id) {
        return new File(new File(getContext().getFilesDir(), "models"), id + ".onnx");
    }

    private static String msg(Throwable e) {
        return e.getMessage() != null ? e.getMessage() : e.toString();
    }

    /** Saves the track (base64) into the cache folder and returns its path. */
    @PluginMethod
    public void writeInput(PluginCall call) {
        final String name = call.getString("name", "input.audio");
        final String data = call.getString("data");
        if (data == null) { call.reject("data is required"); return; }
        new Thread(() -> {
            try {
                File f = new File(getContext().getCacheDir(), "in_" + name.replaceAll("[^A-Za-z0-9._-]", "_"));
                try (FileOutputStream o = new FileOutputStream(f)) {
                    o.write(Base64.decode(data, Base64.NO_WRAP));
                }
                JSObject r = new JSObject();
                r.put("path", f.getAbsolutePath());
                call.resolve(r);
            } catch (Throwable e) {
                call.reject(msg(e));
            }
        }).start();
    }

    /**
     * Copies a track's own file (uri: content://, file:// or a plain path) into the cache as the split's input, natively. The page
     * used to read the whole song into memory and send it over as base64 text (writeInput), which took seconds on long songs and
     * videos. Resolves with path, like writeInput. The copy is the split's to delete; the track's own file is never touched.
     */
    @PluginMethod
    public void copyInput(PluginCall call) {
        final String uri = call.getString("uri");
        final String name = call.getString("name", "input.audio");
        if (uri == null || uri.isEmpty()) { call.reject("uri is required"); return; }
        new Thread(() -> {
            File f = new File(getContext().getCacheDir(), "in_" + name.replaceAll("[^A-Za-z0-9._-]", "_"));
            try {
                android.net.Uri u = android.net.Uri.parse(uri);
                String sch = u.getScheme();
                try (java.io.InputStream in = "content".equals(sch) ? getContext().getContentResolver().openInputStream(u)
                         : new java.io.FileInputStream("file".equals(sch) ? u.getPath() : uri);
                     FileOutputStream o = new FileOutputStream(f)) {
                    if (in == null) throw new java.io.IOException("could not open " + uri);
                    byte[] b = new byte[1 << 20]; int n;
                    while ((n = in.read(b)) > 0) o.write(b, 0, n);
                }
                JSObject r = new JSObject();
                r.put("path", f.getAbsolutePath());
                call.resolve(r);
            } catch (Throwable e) {
                f.delete();
                call.reject(msg(e));
            }
        }).start();
    }

    /**
     * Separates a saved track into vocals and instrumental WAV files.
     * Options: sharp (number), nnapi (boolean, default true = try GPU/NPU first).
     * Emits "progress" events. Resolves with vocals, instrumental, seconds, accel.
     */
    @PluginMethod
    public void separate(PluginCall call) {
        final String input = call.getString("input");
        if (input == null) { call.reject("input is required"); return; }
        Double sharpArg = call.getDouble("sharp", 1.0);
        final double sharp = sharpArg == null ? 1.0 : sharpArg;
        Boolean nnArg = call.getBoolean("nnapi", true);
        final boolean useNnapi = nnArg == null ? true : nnArg;
        final boolean tune = call.getBoolean("tune", true);   // false = skip the NNAPI vs CPU timing race
        final String tag = String.valueOf(System.currentTimeMillis());
        new Thread(() -> {
            OrtSession vS = null, aS = null;
            long t0 = System.nanoTime();
            try {
                File vm = modelFile("sp_vocals"), am = modelFile("sp_accomp");
                if (!vm.exists() || !am.exists()) {
                    throw new IllegalStateException("The 2-stem model is not downloaded yet. Press Split again to download it.");
                }
                File dir = getContext().getCacheDir();
                File inFile = new File(input);
                SpleeterNative.Audio au = SpleeterNative.decode(inFile);
                inFile.delete();

                Accel.lastRunAccel = null;
                OrtEnvironment env = OrtEnvironment.getEnvironment();
                vS = SpleeterNative.open(env, vm, useNnapi, tune);
                aS = SpleeterNative.open(env, am, useNnapi, tune);

                File outV = new File(dir, "sep_" + tag + "_vocals.wav");
                File outA = new File(dir, "sep_" + tag + "_instrumental.wav");
                SpleeterNative.separate(env, vS, aS, au, sharp, outV, outA, f -> {
                    JSObject e = new JSObject();
                    e.put("fraction", f);
                    if (Accel.lastRunAccel != null) e.put("accel", Accel.lastRunAccel);   // where the last piece really ran
                    notifyListeners("progress", e);
                });

                double secs = (System.nanoTime() - t0) / 1e9;
                JSObject r = new JSObject();
                r.put("vocals", outV.getAbsolutePath());
                r.put("instrumental", outA.getAbsolutePath());
                r.put("seconds", secs);
                r.put("accel", SpleeterNative.accelUsed);
                call.resolve(r);
            } catch (Throwable e) {
                call.reject(msg(e));
            } finally {
                try { if (vS != null) vS.close(); } catch (Exception ignored) { }
                try { if (aS != null) aS.close(); } catch (Exception ignored) { }
            }
        }).start();
    }
}
