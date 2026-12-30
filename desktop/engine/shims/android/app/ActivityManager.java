package android.app;

import java.lang.management.ManagementFactory;

/** How much memory the computer has, and how much of it is free. */
public class ActivityManager {
    public static class MemoryInfo { public long availMem, totalMem, threshold; public boolean lowMemory; }
    public void getMemoryInfo(MemoryInfo m) {
        com.sun.management.OperatingSystemMXBean os = (com.sun.management.OperatingSystemMXBean) ManagementFactory.getOperatingSystemMXBean();
        m.totalMem = os.getTotalMemorySize();
        m.availMem = os.getFreeMemorySize();
        try (java.io.BufferedReader r = new java.io.BufferedReader(new java.io.FileReader("/proc/meminfo"))) {   // Linux counts its file cache as used
            for (String s; (s = r.readLine()) != null; ) if (s.startsWith("MemAvailable:")) m.availMem = Long.parseLong(s.replaceAll("\\D+", "")) * 1024;
        } catch (Exception notLinux) { }
        m.threshold = 400_000_000L;
        m.lowMemory = m.availMem < m.threshold;
    }
    public void setProcessStateSummary(byte[] b) { }
}
