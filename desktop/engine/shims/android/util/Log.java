package android.util;
public class Log {
    private static int p(String t, String m, Throwable e) { System.err.println(t + ": " + m); if (e != null) e.printStackTrace(); return 0; }
    public static int d(String t, String m) { return p(t, m, null); }
    public static int i(String t, String m) { return p(t, m, null); }
    public static int w(String t, String m) { return p(t, m, null); }
    public static int w(String t, String m, Throwable e) { return p(t, m, e); }
    public static int e(String t, String m) { return p(t, m, null); }
    public static int e(String t, String m, Throwable e) { return p(t, m, e); }
}
