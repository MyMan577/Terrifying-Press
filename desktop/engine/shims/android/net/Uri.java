package android.net;

import java.io.File;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;

/** file:///C:/Music/a%20song.mp3, or a plain path. */
public class Uri {
    private final String s;
    private Uri(String s) { this.s = s; }
    public static Uri parse(String s) { return new Uri(s); }
    public static Uri fromFile(File f) { return new Uri(f.toURI().toString()); }
    /** One letter before the colon is a Windows drive, not a scheme. */
    public String getScheme() { int i = s.indexOf(':'); return i > 1 && s.substring(0, i).matches("[A-Za-z][A-Za-z0-9+.-]*") ? s.substring(0, i) : null; }
    public String getPath() {
        String p = s;
        if ("file".equals(getScheme())) {
            p = p.substring(5);
            if (p.startsWith("//")) p = p.substring(2);
            int q = p.indexOf('#'); if (q >= 0) p = p.substring(0, q);
            p = URLDecoder.decode(p.replace("+", "%2B"), StandardCharsets.UTF_8);
        }
        return p;
    }
    public String getLastPathSegment() { return new File(getPath()).getName(); }
    @Override public String toString() { return s; }
}
