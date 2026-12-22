package com.pressplay.media;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.RandomAccessFile;
import java.util.Map;
import java.util.zip.CRC32;

/**
 * Hands the stems' samples to the page while the split is still running, so the page can encode them to MP3 on the
 * otherwise idle CPU cores instead of after the split. Every engine writes its stems front to back (a 44-byte WAV header,
 * then the samples), so this reads each stem file's new samples every 400 ms and copies them into small numbered piece
 * files (raw 16-bit samples), which the page fetches, feeds to its encoder and deletes.
 *
 * Safety net: when the split ends, each stem file's samples are read back once and compared (length and CRC32) with
 * what was handed over. Only a stem that matches is reported ok; for any other the page encodes the finished WAV as
 * before, so the saved MP3 is always the same as without this.
 */
final class StemTap {
    interface Sink { void piece(String stem, String path, int seq, int sr, int ch); void end(String stem, boolean ok); }

    private static final int MIN = 1 << 20, MAX = 4 << 20;   // a piece: 1 MB (about 6 s of stereo) to 4 MB

    private final Map<String, File> outs;
    private final String[] names;
    private final long[] done;
    private final int[] seq, sr, ch;
    private final boolean[] bad, started;
    private final CRC32[] crc;
    private final Sink sink;
    private final File dir;
    private final String stamp;
    private volatile boolean stop;
    private Thread thread;

    StemTap(Map<String, File> outs, File dir, String stamp, Sink sink) {
        this.outs = outs; this.dir = dir; this.stamp = stamp; this.sink = sink;
        names = outs.keySet().toArray(new String[0]);
        int n = names.length;
        done = new long[n]; seq = new int[n]; sr = new int[n]; ch = new int[n];
        bad = new boolean[n]; started = new boolean[n];
        crc = new CRC32[n];
        for (int i = 0; i < n; i++) crc[i] = new CRC32();
    }

    void start() {
        thread = new Thread(() -> {
            while (!stop) {
                try { Thread.sleep(400); } catch (InterruptedException e) { return; }
                if (!stop) pass(false);
            }
        }, "stem-tap");
        thread.setDaemon(true);
        try { thread.setPriority(Thread.MIN_PRIORITY + 1); } catch (Throwable ignored) { }
        thread.start();
    }

    /** The split finished and its files are closed: hand over the rest, check each stem, and say which are ok. */
    void finish() {
        stopThread();
        pass(true);
        for (int i = 0; i < names.length; i++) {
            boolean ok = !bad[i] && started[i] && verify(i);
            sink.end(names[i], ok);
        }
    }

    /** The split failed: stop, and tell the page that nothing it got is usable. */
    void abort() {
        stopThread();
        for (int i = 0; i < names.length; i++) sink.end(names[i], false);
    }

    private void stopThread() {
        stop = true;
        if (thread != null) {
            thread.interrupt();
            try { thread.join(5000); } catch (InterruptedException ignored) { Thread.currentThread().interrupt(); }
        }
    }

    private synchronized void pass(boolean last) {
        for (int i = 0; i < names.length; i++) {
            if (bad[i]) continue;
            File f = outs.get(names[i]);
            if (f == null || !f.exists()) continue;
            try (RandomAccessFile raf = new RandomAccessFile(f, "r")) {
                long len = raf.length();
                if (!started[i]) {
                    if (len < 44) continue;
                    byte[] h = new byte[44];
                    raf.readFully(h);
                    if (!header(h, i)) { bad[i] = true; continue; }
                    started[i] = true;
                }
                while (true) {
                    long avail = len - 44 - done[i];
                    avail -= avail % 4;   // whole stereo frames (mono: whole sample pairs; the page keeps any odd remainder)
                    if (avail <= 0 || (!last && avail < MIN)) break;
                    int n = (int) Math.min(avail, MAX);
                    byte[] b = new byte[n];
                    raf.seek(44 + done[i]);
                    raf.readFully(b);
                    File p = new File(dir, stamp + "-" + i + "-" + seq[i] + ".pcm");
                    try (FileOutputStream o = new FileOutputStream(p)) { o.write(b); }
                    crc[i].update(b);
                    done[i] += n;
                    sink.piece(names[i], p.getAbsolutePath(), seq[i]++, sr[i], ch[i]);
                }
            } catch (IOException e) {
                bad[i] = true;
            }
        }
    }

    /** Only the plain 44-byte header every engine writes: PCM, 16-bit, 1 or 2 channels. */
    private boolean header(byte[] h, int i) {
        if (h[0] != 'R' || h[1] != 'I' || h[2] != 'F' || h[3] != 'F' || h[8] != 'W' || h[9] != 'A' || h[10] != 'V' || h[11] != 'E') return false;
        if (h[12] != 'f' || h[13] != 'm' || h[14] != 't' || h[36] != 'd' || h[37] != 'a' || h[38] != 't' || h[39] != 'a') return false;
        int tag = (h[20] & 0xff) | (h[21] & 0xff) << 8, c = (h[22] & 0xff) | (h[23] & 0xff) << 8;
        int rate = (h[24] & 0xff) | (h[25] & 0xff) << 8 | (h[26] & 0xff) << 16 | (h[27] & 0xff) << 24;
        int bits = (h[34] & 0xff) | (h[35] & 0xff) << 8;
        if (tag != 1 || bits != 16 || c < 1 || c > 2 || rate <= 0) return false;
        sr[i] = rate; ch[i] = c;
        return true;
    }

    /** The finished file's samples are exactly what was handed over (whole 4-byte units; any odd tail is checked too). */
    private boolean verify(int i) {
        File f = outs.get(names[i]);
        try (RandomAccessFile raf = new RandomAccessFile(f, "r")) {
            long data = raf.length() - 44;
            if (data - data % 4 != done[i]) return false;
            if (data % 4 != 0) return false;   // the engines always write whole frames; anything else goes the old way
            byte[] h = new byte[44];
            raf.readFully(h);
            int keepSr = sr[i], keepCh = ch[i];
            if (!header(h, i) || sr[i] != keepSr || ch[i] != keepCh) return false;
            CRC32 c = new CRC32();
            byte[] b = new byte[1 << 20];
            long left = data;
            while (left > 0) {
                int n = (int) Math.min(b.length, left);
                raf.readFully(b, 0, n);
                c.update(b, 0, n);
                left -= n;
            }
            return c.getValue() == crc[i].getValue();
        } catch (IOException e) {
            return false;
        }
    }
}
