package com.pressplay.media;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

/**
 * Reads the report Android keeps of a crash in native code (ApplicationExitInfo.getTraceInputStream, Android 12 and up)
 * and says it in a few lines: the signal, the message the code left, and where the thread that crashed was. The report is
 * a protocol buffer, "Tombstone" in Android's own tombstone.proto; only the few fields used here are read, and whatever
 * is not known is skipped. No Android classes in here, so it can be tried on any Java.
 */
final class CrashReport {
    private static final int FRAMES = 14;
    private final byte[] b;
    private int at, end;
    private int field, wire, from, to;   // the field just read: its number, its kind, and where its bytes are
    private long num;

    private CrashReport(byte[] b, int from, int to) { this.b = b; at = from; end = to; }

    /** "" when there is nothing in it that can be read. */
    static String read(byte[] all) {
        if (all == null || all.length == 0) return "";
        try {
            CrashReport r = new CrashReport(all, 0, all.length);
            StringBuilder out = new StringBuilder();
            long tid = -1;
            String signal = "", said = "";
            List<int[]> threads = new ArrayList<>();
            try { while (r.next()) {
                if (r.field == 6 && r.wire == 0) tid = r.num;
                else if (r.wire != 2) continue;
                else if (r.field == 10) signal = signal(new CrashReport(all, r.from, r.to));
                else if (r.field == 14) said = r.text();
                else if (r.field == 15) { String c = first(new CrashReport(all, r.from, r.to), 1); if (!c.isEmpty()) said += (said.isEmpty() ? "" : "\n") + c; }
                else if (r.field == 16) threads.add(new int[]{ r.from, r.to });
            } } catch (IllegalStateException e) { }   // cut short: what came before still counts
            if (!signal.isEmpty()) out.append(signal).append('\n');
            if (!said.isEmpty()) out.append(said.length() > 400 ? said.substring(0, 400) : said).append('\n');
            for (int[] t : threads) {
                CrashReport e = new CrashReport(all, t[0], t[1]);
                long id = -2;
                int f = 0, g = 0;
                while (e.next()) if (e.field == 1 && e.wire == 0) id = e.num; else if (e.field == 2 && e.wire == 2) { f = e.from; g = e.to; }
                if (id == tid && g > 0) { thread(new CrashReport(all, f, g), out); break; }
            }
            return out.toString().trim();
        } catch (RuntimeException e) { return ""; }
    }

    private static String signal(CrashReport r) {
        String name = "", code = "";
        long addr = 0;
        boolean has = false;
        while (r.next()) {
            if (r.field == 2 && r.wire == 2) name = r.text();
            else if (r.field == 4 && r.wire == 2) code = r.text();
            else if (r.field == 8 && r.wire == 0) has = r.num != 0;
            else if (r.field == 9 && r.wire == 0) addr = r.num;
        }
        return name + (code.isEmpty() ? "" : " " + code) + (has ? " at 0x" + Long.toHexString(addr) : "");
    }

    private static void thread(CrashReport r, StringBuilder out) {
        String build = "";
        int n = 0;
        while (r.next()) {
            if (r.wire != 2) continue;
            if (r.field == 2) out.append("Thread ").append(r.text()).append('\n');
            if (r.field != 4 || n >= FRAMES) continue;
            CrashReport f = new CrashReport(r.b, r.from, r.to);
            long pc = 0, off = 0;
            String fn = "", file = "", id = "";
            while (f.next()) {
                if (f.field == 1 && f.wire == 0) pc = f.num;
                else if (f.field == 5 && f.wire == 0) off = f.num;
                else if (f.wire != 2) continue;
                else if (f.field == 4) fn = f.text();
                else if (f.field == 6) file = f.text();
                else if (f.field == 8) id = f.text();
            }
            file = file.substring(file.lastIndexOf('/') + 1);
            out.append('#').append(n++).append(' ').append(file).append(" 0x").append(Long.toHexString(pc));
            if (!fn.isEmpty()) out.append(' ').append(fn.length() > 70 ? fn.substring(0, 70) : fn).append('+').append(off);
            out.append('\n');
            if (build.isEmpty() && !id.isEmpty() && file.contains("webview")) build = file + " " + id;
        }
        if (!build.isEmpty()) out.append(build).append('\n');
    }

    private static String first(CrashReport r, int field) {
        while (r.next()) if (r.field == field && r.wire == 2) return r.text();
        return "";
    }

    private String text() { return new String(b, from, to - from, StandardCharsets.UTF_8); }

    private boolean next() {
        if (at >= end) return false;
        long tag = varint();
        field = (int) (tag >>> 3);
        wire = (int) (tag & 7);
        if (wire == 0) num = varint();
        else {
            long len = wire == 2 ? varint() : wire == 1 ? 8 : wire == 5 ? 4 : -1;
            if (len < 0 || len > end - at) throw new IllegalStateException("not a report");
            from = at;
            to = at += (int) len;
        }
        return true;
    }

    private long varint() {
        long v = 0;
        for (int s = 0; s < 64; s += 7) {
            if (at >= end) throw new IllegalStateException("cut short");
            byte x = b[at++];
            v |= (long) (x & 127) << s;
            if (x >= 0) return v;
        }
        throw new IllegalStateException("not a number");
    }
}
