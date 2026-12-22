package com.pressplay.media;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.Closeable;
import java.io.EOFException;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.RandomAccessFile;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/**
 * The mixing side of Custom blend (src/vocal-separator/03b-custom-blend.js). The models run one after another and leave their
 * stems as WAV files (16-bit stereo, 44.1 kHz, all as long as the song); this puts those files together into the sound the next
 * model gets, or into a finished stem. It streams the files in small blocks, so its memory use does not grow with the song.
 *
 * A mix is a list of groups that are added up. The files of one group are the same stem from different models, and they are
 * blended into one: averaged sample by sample, or put together in the spectrum (keeping, for each frequency and moment, the
 * quietest or the loudest of them). With "from" set, the result is that song minus the mix.
 */
final class StemBlend {
    private static final int SR = SpleeterNative.SR, N = SpleeterNative.N, HOP = SpleeterNative.HOP, PAD = N - HOP;
    private static final int BLOCK = HOP * 16;
    /** Models can place their output a little early or late. A blend looks this far each way for a better fit (23 ms). */
    static final int MAX_LAG = 1024;

    static final class Group {
        final String mode;        // "avg", "min" or "max"
        final List<File> files;
        Group(String mode, List<File> files) { this.mode = mode; this.files = files; }
    }

    private StemBlend() { }

    /** Writes a mix (or from minus the mix) as a WAV file. */
    static void mix(List<Group> groups, File from, File out, SpleeterNative.Progress prog) throws IOException {
        List<Source> open = new ArrayList<>();
        boolean ok = false;
        try {
            long len = 0;
            for (Group g : groups) for (File f : g.files) len = Math.max(len, frames(f));
            FileSource song = null;
            if (from != null) { song = new FileSource(from, 0); open.add(song); len = frames(from); }
            if (len <= 0) throw new IOException("Nothing to blend");
            if (len > Integer.MAX_VALUE / 8) throw new IOException("This song is too long to blend");
            List<Source> parts = new ArrayList<>();
            for (Group g : groups) {
                if (g.files.isEmpty()) continue;
                List<FileSource> in = new ArrayList<>();
                for (int i = 0; i < g.files.size(); i++) {
                    FileSource s = new FileSource(g.files.get(i), i == 0 ? 0 : lag(g.files.get(0), g.files.get(i)));
                    open.add(s);
                    in.add(s);
                }
                parts.add(in.size() == 1 ? in.get(0) : "min".equals(g.mode) || "max".equals(g.mode) ? new SpectrumSource(in, "max".equals(g.mode)) : new AverageSource(in));
            }
            float[][] sum = new float[2][BLOCK], b = new float[2][BLOCK];
            ByteBuffer bb = ByteBuffer.allocate(BLOCK * 4).order(ByteOrder.LITTLE_ENDIAN);
            try (OutputStream o = new BufferedOutputStream(new FileOutputStream(out), 1 << 16)) {
                SpleeterNative.wavHeader(o, (int) len);
                for (long at = 0; at < len; at += BLOCK) {
                    int n = (int) Math.min(BLOCK, len - at);
                    for (float[] c : sum) Arrays.fill(c, 0f);
                    for (Source p : parts) {
                        p.read(b, BLOCK);
                        for (int c = 0; c < 2; c++) for (int i = 0; i < n; i++) sum[c][i] += b[c][i];
                    }
                    if (song != null) {
                        song.read(b, BLOCK);
                        for (int c = 0; c < 2; c++) for (int i = 0; i < n; i++) sum[c][i] = b[c][i] - sum[c][i];
                    }
                    bb.clear();
                    for (int i = 0; i < n; i++) { SpleeterNative.putSample(bb, sum[0][i]); SpleeterNative.putSample(bb, sum[1][i]); }
                    o.write(bb.array(), 0, bb.position());
                    if (prog != null) prog.onProgress(Math.min(1.0, (at + n) / (double) len));
                }
            }
            ok = true;
        } finally {
            for (Source s : open) try { s.close(); } catch (IOException ignored) { }
            if (!ok) out.delete();
        }
    }

    /** Writes decoded audio as a 16-bit WAV: the song every step of a blend starts from. */
    static void writeWav(SpleeterNative.Audio au, File out) throws IOException {
        ByteBuffer bb = ByteBuffer.allocate(BLOCK * 4).order(ByteOrder.LITTLE_ENDIAN);
        try (OutputStream o = new BufferedOutputStream(new FileOutputStream(out), 1 << 16)) {
            SpleeterNative.wavHeader(o, au.len);
            for (int at = 0; at < au.len; at += BLOCK) {
                int n = Math.min(BLOCK, au.len - at);
                bb.clear();
                for (int i = 0; i < n; i++) { SpleeterNative.putSample(bb, au.ch[0][at + i]); SpleeterNative.putSample(bb, au.ch[1][at + i]); }
                o.write(bb.array(), 0, bb.position());
            }
        }
    }

    /** Reads a WAV this class (or an engine) wrote straight into memory, without the phone's media decoder. */
    static SpleeterNative.Audio readWav(File f) throws IOException {
        int len = (int) frames(f);
        SpleeterNative.Audio a = new SpleeterNative.Audio();
        a.len = len;
        a.ch = new float[2][len];
        float[][] b = new float[2][BLOCK];
        try (FileSource s = new FileSource(f, 0)) {
            for (int at = 0; at < len; at += BLOCK) {
                s.read(b, BLOCK);
                int n = Math.min(BLOCK, len - at);
                for (int c = 0; c < 2; c++) System.arraycopy(b[c], 0, a.ch[c], at, n);
            }
        }
        return a;
    }

    /** Stereo frames in a 16-bit stereo 44.1 kHz WAV. */
    static long frames(File f) throws IOException {
        try (RandomAccessFile r = new RandomAccessFile(f, "r")) {
            long[] d = OnnxSeparatorPlugin.wavData(r);
            if (d[2] != SR) throw new IOException("Expected 44.1 kHz audio");
            return d[1];
        }
    }

    // ---------- lining up ----------

    /**
     * How many samples b runs behind a (negative: ahead), so a blend can undo it. Compares the loudest stretches of the two
     * files. 0 unless they are clearly the same sound and clearly fit better moved, so two different stems are never shifted.
     */
    static int lag(File a, File b) throws IOException {
        final int W = 16384, SPOTS = 4;
        long len = Math.min(frames(a), frames(b));
        if (len < W + 2L * MAX_LAG) return 0;
        // the loudest window in each quarter of the song
        double[] best = new double[SPOTS];
        long[] at = new long[SPOTS];
        Arrays.fill(at, -1);
        float[][] buf = new float[2][BLOCK];
        try (FileSource s = new FileSource(a, 0)) {
            for (long p = 0; p < len; p += BLOCK) {
                s.read(buf, BLOCK);
                if (p < MAX_LAG || p + W + MAX_LAG > len) continue;
                double e = 0;
                for (int i = 0; i < BLOCK; i++) { double m = buf[0][i] + buf[1][i]; e += m * m; }
                int q = (int) Math.min(SPOTS - 1, p * SPOTS / len);
                if (e > best[q]) { best[q] = e; at[q] = p; }
            }
        }
        double[] cor = new double[2 * MAX_LAG + 1], eb = new double[2 * MAX_LAG + 1];
        double ea = 0;
        for (int q = 0; q < SPOTS; q++) {
            if (at[q] < 0 || best[q] <= 0) continue;
            float[] x = mono(a, at[q], W), y = mono(b, at[q] - MAX_LAG, W + 2 * MAX_LAG);
            for (float v : x) ea += v * (double) v;
            double e = 0;
            for (int i = 0; i < W; i++) e += y[i] * (double) y[i];
            for (int k = 0; k <= 2 * MAX_LAG; k++) {
                double c = 0;
                for (int i = 0; i < W; i++) c += x[i] * y[i + k];
                cor[k] += c;
                eb[k] += e;
                if (k < 2 * MAX_LAG) e += y[k + W] * (double) y[k + W] - y[k] * (double) y[k];
            }
        }
        if (ea <= 0) return 0;
        int top = MAX_LAG;
        double rTop = -2, r0 = cor[MAX_LAG] / Math.sqrt(ea * Math.max(eb[MAX_LAG], 1e-12));
        for (int k = 0; k <= 2 * MAX_LAG; k++) {
            double r = cor[k] / Math.sqrt(ea * Math.max(eb[k], 1e-12));
            if (r > rTop) { rTop = r; top = k; }
        }
        return rTop > 0.6 && rTop > r0 + 0.02 ? top - MAX_LAG : 0;
    }

    private static float[] mono(File f, long at, int n) throws IOException {
        float[] o = new float[n];
        byte[] raw = new byte[n * 4];
        try (RandomAccessFile r = new RandomAccessFile(f, "r")) {
            long[] d = OnnxSeparatorPlugin.wavData(r);
            r.seek(d[0] + at * 4);
            r.readFully(raw);
        }
        ByteBuffer bb = ByteBuffer.wrap(raw).order(ByteOrder.LITTLE_ENDIAN);
        for (int i = 0; i < n; i++) o[i] = (bb.getShort(i * 4) + bb.getShort(i * 4 + 2)) / 65536f;
        return o;
    }

    // ---------- sources: each hands over its samples front to back ----------

    private interface Source extends Closeable {
        /** The next n samples of both channels (silence once the sound is over). n is a multiple of HOP. */
        void read(float[][] dst, int n) throws IOException;
    }

    /** One WAV file, started shift samples later (or, below 0, held back by that many). */
    private static final class FileSource implements Source {
        private final InputStream in;
        private long left;
        private int wait;
        private final byte[] raw = new byte[BLOCK * 4];

        FileSource(File f, int shift) throws IOException {
            long[] d;
            try (RandomAccessFile r = new RandomAccessFile(f, "r")) { d = OnnxSeparatorPlugin.wavData(r); }
            left = d[1];
            in = new BufferedInputStream(new FileInputStream(f), 1 << 16);
            try {
                long skip = d[0];
                if (shift > 0) { long s = Math.min(shift, left); skip += s * 4; left -= s; }
                else wait = -shift;
                while (skip > 0) { long k = in.skip(skip); if (k <= 0) throw new EOFException("The stem file is cut short"); skip -= k; }
            } catch (IOException e) { in.close(); throw e; }
        }

        @Override public void read(float[][] dst, int n) throws IOException {
            int o = 0;
            while (wait > 0 && o < n) { dst[0][o] = 0f; dst[1][o] = 0f; o++; wait--; }
            int k = (int) Math.min(n - o, left), got = 0;
            while (got < k * 4) { int r = in.read(raw, got, k * 4 - got); if (r < 0) throw new EOFException("The stem file is cut short"); got += r; }
            left -= k;
            for (int i = 0; i < k; i++, o++) {
                dst[0][o] = (short) ((raw[i * 4] & 0xff) | raw[i * 4 + 1] << 8) / 32767f;   // the scale putSample writes with
                dst[1][o] = (short) ((raw[i * 4 + 2] & 0xff) | raw[i * 4 + 3] << 8) / 32767f;
            }
            for (; o < n; o++) { dst[0][o] = 0f; dst[1][o] = 0f; }
        }

        @Override public void close() throws IOException { in.close(); }
    }

    /** The plain average: what the models agree on stays, and mistakes only one of them makes get quieter. */
    private static final class AverageSource implements Source {
        private final List<FileSource> in;
        private final float[][] b = new float[2][BLOCK];
        AverageSource(List<FileSource> in) { this.in = in; }

        @Override public void read(float[][] dst, int n) throws IOException {
            for (float[] c : dst) Arrays.fill(c, 0, n, 0f);
            for (FileSource s : in) { s.read(b, n); for (int c = 0; c < 2; c++) for (int i = 0; i < n; i++) dst[c][i] += b[c][i]; }
            float g = 1f / in.size();
            for (int c = 0; c < 2; c++) for (int i = 0; i < n; i++) dst[c][i] *= g;
        }

        @Override public void close() { }
    }

    /** For each frequency and moment, the quietest (or loudest) of the models' sounds, phase included. */
    private static final class SpectrumSource implements Source {
        private final List<FileSource> in;
        private final boolean max;
        private final float[][][] win;      // [model][channel]: the N samples under the current window
        private final float[][] ola = new float[2][N], hop = new float[2][HOP];
        private final float[] re = new float[N], im = new float[N], br = new float[N / 2 + 1], bi = new float[N / 2 + 1], bp = new float[N / 2 + 1];
        private int lead = PAD / HOP;       // the first hops lie before the song starts

        SpectrumSource(List<FileSource> in, boolean max) { this.in = in; this.max = max; win = new float[in.size()][2][N]; }

        private void next() throws IOException {
            for (int m = 0; m < win.length; m++) {
                in.get(m).read(hop, HOP);
                for (int c = 0; c < 2; c++) { System.arraycopy(win[m][c], HOP, win[m][c], 0, PAD); System.arraycopy(hop[c], 0, win[m][c], PAD, HOP); }
            }
            for (int c = 0; c < 2; c++) {
                for (int m = 0; m < win.length; m++) {
                    for (int i = 0; i < N; i++) { re[i] = win[m][c][i] * SpleeterNative.WIN[i]; im[i] = 0f; }
                    SpleeterNative.fft(re, im, false);
                    for (int k = 0; k <= N / 2; k++) {
                        float p = re[k] * re[k] + im[k] * im[k];
                        if (m == 0 || (max ? p > bp[k] : p < bp[k])) { bp[k] = p; br[k] = re[k]; bi[k] = im[k]; }
                    }
                }
                for (int k = 0; k <= N / 2; k++) {
                    re[k] = br[k]; im[k] = bi[k];
                    if (k > 0 && k < N / 2) { re[N - k] = br[k]; im[N - k] = -bi[k]; }
                }
                SpleeterNative.fft(re, im, true);
                float[] o = ola[c];
                System.arraycopy(o, HOP, o, 0, PAD);
                Arrays.fill(o, PAD, N, 0f);
                for (int i = 0; i < N; i++) o[i] += re[i] / N * SpleeterNative.WIN[i] / 1.5f;
            }
        }

        @Override public void read(float[][] dst, int n) throws IOException {
            for (; lead > 0; lead--) next();
            for (int at = 0; at < n; at += HOP) { next(); for (int c = 0; c < 2; c++) System.arraycopy(ola[c], 0, dst[c], at, HOP); }
        }

        @Override public void close() { }
    }
}
