package android.content;
public class Intent {
    public static final String ACTION_BATTERY_CHANGED = "battery";
    public Intent(Context c, Class<?> k) { }
    public Intent putExtra(String k, String v) { return this; }
    public int getIntExtra(String k, int d) { return d; }
}
