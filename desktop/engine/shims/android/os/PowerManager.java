package android.os;
/** A computer slows itself down when it is hot: nothing to report. */
public class PowerManager {
    public float getThermalHeadroom(int s) { return Float.NaN; }
    public int getCurrentThermalStatus() { return 0; }
}
