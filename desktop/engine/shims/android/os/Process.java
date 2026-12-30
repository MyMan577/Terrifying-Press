package android.os;
public class Process {
    private static final long START = SystemClock.elapsedRealtime();
    /** Android's scale runs from -20 to 19. Only "below normal" matters here. */
    public static void setThreadPriority(int p) { Thread.currentThread().setPriority(p > 0 ? Thread.NORM_PRIORITY - 1 : Thread.NORM_PRIORITY); }
    public static int myPid() { return (int) ProcessHandle.current().pid(); }
    public static long getStartElapsedRealtime() { return START; }
}
