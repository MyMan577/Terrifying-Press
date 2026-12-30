package com.pressplay.media;

import android.content.Context;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStreamReader;
import java.io.PrintStream;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;
import org.json.JSONObject;

/**
 * Runs the Android app's own AI plugins on a computer, for the Windows app (desktop/main.js starts it).
 * One JSON object a line: in {id, plugin, method, data}, out {id, ok} or {id, error, code}, and events {plugin, event, data}.
 * Calls start one after another on this thread, as in Capacitor; long work goes to threads the plugins start themselves.
 */
public final class Host {
    /** What the app does with a whole-album file on Android in BackupPlugin: one song of it, with its tags. */
    @CapacitorPlugin(name = "DeskCut")
    public static final class Cutter extends Plugin {
        @PluginMethod public void cut(PluginCall call) {
            new Thread(() -> {
                try (FileInputStream in = new FileInputStream(call.getString("path"))) {
                    JSObject c = call.getObject("cue");
                    SongCutter.Tags t = new SongCutter.Tags();
                    t.title = c.optString("title"); t.artist = c.optString("artist"); t.album = c.optString("album"); t.albumArtist = c.optString("albumArtist");
                    t.composer = c.optString("composer"); t.genre = c.optString("genre"); t.year = c.optString("year"); t.track = c.optString("track"); t.disc = c.optString("disc");
                    if (!c.optString("cover").isEmpty()) { t.cover = android.util.Base64.decode(c.optString("cover"), 0); t.ownCover = c.optBoolean("ownCover"); }
                    String ext = SongCutter.cut(in.getChannel(), new File(call.getString("to")), c.optDouble("start", 0), c.optDouble("end", 0), t);
                    call.resolve(new JSObject().put("ext", ext));
                } catch (Throwable e) { call.reject(e.getMessage() != null ? e.getMessage() : e.toString()); }
            }).start();
        }
    }

    public static void main(String[] a) throws Exception {
        final PrintStream out = new PrintStream(new FileOutputStream(java.io.FileDescriptor.out), false, "UTF-8");
        System.setOut(System.err);                       // only answers go to the app
        final Context ctx = new Context();
        final Map<String, Plugin> plugins = new HashMap<>();
        final Map<String, Method> methods = new HashMap<>();
        for (Plugin p : new Plugin[] { new OnnxSeparatorPlugin(), new SpleeterSeparatorPlugin(), new EmbedPlugin(), new Cutter() }) {
            String name = p.getClass().getAnnotation(CapacitorPlugin.class).name();
            plugins.put(name, p);
            for (Method m : p.getClass().getMethods()) if (m.isAnnotationPresent(PluginMethod.class)) methods.put(name + "." + m.getName(), m);
            p.attach(ctx, (event, data) -> send(out, new JSONObject().put("plugin", name).put("event", event).put("data", data)));
        }
        send(out, new JSONObject().put("ready", true).put("methods", methods.keySet()));
        BufferedReader in = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8), 1 << 20);
        for (String line; (line = in.readLine()) != null; ) {
            final Object id;
            final JSONObject q;
            try { q = new JSONObject(line); id = q.get("id"); } catch (Exception e) { System.err.println("not a call: " + e); continue; }
            JSONObject data = q.optJSONObject("data") == null ? new JSONObject() : q.getJSONObject("data");
            data.put("nnapi", false);                    // there is no Android NPU here: don't try one each time
            PluginCall call = new PluginCall(data, (ok, err, code) ->
                send(out, err == null && ok != null ? new JSONObject().put("id", id).put("ok", ok) : new JSONObject().put("id", id).put("error", err == null ? "failed" : err).put("code", code)));
            Method m = methods.get(q.optString("plugin") + "." + q.optString("method"));
            if (m == null) { call.reject("not implemented", "UNIMPLEMENTED"); continue; }
            try { m.invoke(plugins.get(q.getString("plugin")), call); }
            catch (InvocationTargetException e) { e.getCause().printStackTrace(); call.reject(String.valueOf(e.getCause().getMessage() != null ? e.getCause().getMessage() : e.getCause())); }
        }
        System.exit(0);                                  // the app is gone
    }

    private static void send(PrintStream out, JSONObject o) { String s = o.toString(); synchronized (out) { out.println(s); out.flush(); } }
}
