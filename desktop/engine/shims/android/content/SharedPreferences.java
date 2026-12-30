package android.content;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.util.HashMap;
import java.util.Map;
import org.json.JSONObject;

/** Saved settings, one JSON file each. */
public class SharedPreferences {
    private final File file;
    private final JSONObject o;

    SharedPreferences(File f) {
        file = f;
        JSONObject x = null;
        try { if (f.exists()) x = new JSONObject(new String(Files.readAllBytes(f.toPath()), StandardCharsets.UTF_8)); } catch (Exception e) { System.err.println("settings not readable: " + f + " " + e); }
        o = x == null ? new JSONObject() : x;
    }
    public synchronized String getString(String k, String d) { return o.has(k) ? o.optString(k, d) : d; }
    public synchronized boolean getBoolean(String k, boolean d) { return o.optBoolean(k, d); }
    public synchronized int getInt(String k, int d) { return o.optInt(k, d); }
    public synchronized long getLong(String k, long d) { return o.optLong(k, d); }
    public synchronized float getFloat(String k, float d) { return (float) o.optDouble(k, d); }
    public synchronized boolean contains(String k) { return o.has(k); }
    public synchronized Map<String, ?> getAll() { return new HashMap<>(o.toMap()); }
    public Editor edit() { return new Editor(); }

    public class Editor {
        private final Map<String, Object> put = new HashMap<>();
        private boolean clear = false;
        private Editor set(String k, Object v) { put.put(k, v); return this; }
        public Editor putString(String k, String v) { return set(k, v); }
        public Editor putBoolean(String k, boolean v) { return set(k, v); }
        public Editor putInt(String k, int v) { return set(k, v); }
        public Editor putLong(String k, long v) { return set(k, v); }
        public Editor putFloat(String k, float v) { return set(k, (double) v); }
        public Editor remove(String k) { return set(k, null); }
        public Editor clear() { clear = true; return this; }
        public void apply() { commit(); }
        public boolean commit() {
            synchronized (SharedPreferences.this) {
                if (clear) for (String k : o.keySet().toArray(new String[0])) o.remove(k);
                put.forEach((k, v) -> { if (v == null) o.remove(k); else o.put(k, v); });
                try {
                    File t = new File(file.getPath() + ".tmp");
                    Files.write(t.toPath(), o.toString().getBytes(StandardCharsets.UTF_8));
                    Files.move(t.toPath(), file.toPath(), StandardCopyOption.REPLACE_EXISTING);
                    return true;
                } catch (Exception e) { System.err.println("settings not saved: " + e); return false; }
            }
        }
    }
}
