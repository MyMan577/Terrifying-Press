package android.content;

import java.io.File;
import java.util.HashMap;
import java.util.Map;

/** The little of Android's Context the engine asks for, on a computer: two folders, saved settings and the memory report. */
public class Context {
    public static final int MODE_PRIVATE = 0;
    public static final String ACTIVITY_SERVICE = "activity", POWER_SERVICE = "power";
    private static final File DATA = new File(System.getProperty("pp.data", "pp-data")), CACHE = new File(System.getProperty("pp.cache", "pp-cache"));
    private static final Map<String, SharedPreferences> PREFS = new HashMap<>();

    public Context getApplicationContext() { return this; }
    public File getFilesDir() { DATA.mkdirs(); return DATA; }
    public File getCacheDir() { CACHE.mkdirs(); return CACHE; }
    public File getExternalFilesDir(String kind) { return null; }
    public SharedPreferences getSharedPreferences(String name, int mode) {
        synchronized (PREFS) { return PREFS.computeIfAbsent(name, n -> new SharedPreferences(new File(getFilesDir(), "prefs_" + n + ".json"))); }
    }
    public Object getSystemService(String name) {
        return ACTIVITY_SERVICE.equals(name) ? new android.app.ActivityManager() : POWER_SERVICE.equals(name) ? new android.os.PowerManager() : null;
    }
    public android.content.pm.ApplicationInfo getApplicationInfo() { return new android.content.pm.ApplicationInfo(); }
    public ContentResolver getContentResolver() { return new ContentResolver(); }
    public void registerComponentCallbacks(ComponentCallbacks c) { }
    public Intent registerReceiver(Object r, IntentFilter f) { return null; }
    public boolean stopService(Intent i) { return true; }
}
