package com.pressplay.media;

import android.content.Context;
import android.content.SharedPreferences;
import android.media.MediaCodec;
import android.media.MediaExtractor;
import android.media.MediaFormat;
import android.net.Uri;

import ai.onnxruntime.OnnxTensor;
import ai.onnxruntime.OrtSession;

import java.io.File;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.FloatBuffer;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.locks.ReentrantLock;

/**
 * Sound Search's listening, start to finish on this side: opens a song only at the (up to three) 15-second parts it listens to, and
 * runs the model on them. On the Snapdragon 8 Gen 3 the model runs on the NPU through a ready-made file (Accel.PREBUILT) that takes the
 * log-mel picture instead of the sound; the picture is worked out here. Elsewhere the app's own file takes the sound as it is.
 * Two songs are read at once while the model hears a third.
 */
final class SoundHear {
    static final int RATE = 32000, WIN = 480960, OUT = 682;
    private static final int FRAMES = 1504, HOP = 320, FFT = 1024, BINS = 513, MELS = 128;
    static final class Busy extends Exception { Busy() { super("busy"); } }
    /** One part of a song: where it starts (seconds), its sound (mono, 32 kHz) and how loud it is. */
    static final class Part { double at; float[] x; float rms; FloatBuffer pic; }
    static final class Heard { double[] at; float[] out; String accel; long readMs, modelMs; }

    // ---------- the parts of a song ----------
    /** Where to listen in a song of n samples: the same places as sound-search.js, which reads the songs this class cannot open. */
    static long[] places(long n) {
        if (n <= WIN) return new long[] {0};
        if (n < 2L * WIN) return new long[] {(n - WIN) / 2};
        double[] p = n < 3.5 * WIN ? new double[] {.15, .85} : new double[] {.2, .5, .8};
        long[] a = new long[p.length];
        for (int i = 0; i < a.length; i++) a[i] = Math.round((n - WIN) * p[i]);
        return a;
    }

    /** Exactly WIN samples; a shorter sound repeats. */
    static float[] fill(float[] x, int n) {
        float[] w = new float[WIN];
        for (int o = 0; o < WIN; o += n) System.arraycopy(x, 0, w, o, Math.min(n, WIN - o));
        return w;
    }

    static float rms(float[] w) {
        double s = 0;
        for (int i = 0; i < w.length; i += 16) s += w[i] * w[i];
        return (float) Math.sqrt(s / (w.length / 16));
    }

    private static final Semaphore READERS = new Semaphore(2);

    /** The parts to listen to. Empty: too short or silent (skip the song). Throws when the file cannot be read this way. */
    static List<Part> read(Context c, String uri, double durHint) throws Exception {
        READERS.acquire();
        try (Reader r = new Reader(c, uri)) {
            double dur = r.durUs > 0 ? r.durUs / 1e6 : durHint;
            if (!(dur > 0)) throw new IOException("no length");
            List<Part> l = new ArrayList<>();
            long n = Math.round(dur * RATE);
            for (long a : places(n)) {
                float[] x = r.mono(a / (double) RATE, (n <= WIN ? dur + 1 : WIN / (double) RATE) + .01);
                if (x.length < RATE * 3) { if (n <= WIN) return new ArrayList<>(); continue; }
                if (n > WIN && x.length < WIN / 2) continue;          // the file ended earlier than it said
                Part p = new Part(); p.at = a / (double) RATE;
                p.x = x.length >= WIN ? java.util.Arrays.copyOf(x, WIN) : fill(x, x.length); p.rms = rms(p.x); l.add(p);
            }
            if (l.isEmpty()) throw new IOException("nothing could be read");
            return loud(l);
        } finally { READERS.release(); }
    }

    /** Leaves out parts far quieter than the loudest one; nothing is left of a silent song. */
    static List<Part> loud(List<Part> l) {
        float top = 0;
        for (Part p : l) top = Math.max(top, p.rms);
        List<Part> o = new ArrayList<>();
        if (top > 1e-4f) for (Part p : l) if (p.rms > top * .1f) o.add(p);
        return o;
    }

    /** Opens a song once and decodes pieces of it. */
    private static final class Reader implements AutoCloseable {
        private final MediaExtractor ex = new MediaExtractor();
        private MediaCodec codec;
        private int rate, chans, pcm = 2;
        private boolean used = false;
        long durUs = 0;

        Reader(Context c, String uri) throws Exception {
            try {
                Uri u = Uri.parse(uri);
                if ("content".equals(u.getScheme())) ex.setDataSource(c, u, null);
                else ex.setDataSource("file".equals(u.getScheme()) ? u.getPath() : uri);
                MediaFormat f = null;
                for (int i = 0; i < ex.getTrackCount() && f == null; i++) {
                    MediaFormat t = ex.getTrackFormat(i);
                    String m = t.getString(MediaFormat.KEY_MIME);
                    if (m != null && m.startsWith("audio/")) { ex.selectTrack(i); f = t; }
                }
                if (f == null) throw new IOException("no audio track");
                rate = f.getInteger(MediaFormat.KEY_SAMPLE_RATE); chans = f.getInteger(MediaFormat.KEY_CHANNEL_COUNT);
                if (f.containsKey(MediaFormat.KEY_DURATION)) durUs = f.getLong(MediaFormat.KEY_DURATION);
                codec = MediaCodec.createDecoderByType(f.getString(MediaFormat.KEY_MIME));
                codec.configure(f, null, null, 0);
                codec.start();
            } catch (Throwable e) { close(); throw e; }
        }

        private void format() {
            MediaFormat o = codec.getOutputFormat();
            rate = o.getInteger(MediaFormat.KEY_SAMPLE_RATE); chans = o.getInteger(MediaFormat.KEY_CHANNEL_COUNT);
            pcm = o.containsKey("pcm-encoding") ? o.getInteger("pcm-encoding") : 2;
        }

        /** sec seconds from start on (fewer at the end of the song), both channels averaged, at 32 kHz. */
        float[] mono(double start, double sec) throws Exception {
            final long from = Math.round(start * 1e6), stop = System.currentTimeMillis() + 30000;
            if (used) codec.flush();
            used = true;
            ex.seekTo(Math.max(0, from - 120000), MediaExtractor.SEEK_TO_PREVIOUS_SYNC);   // a little earlier: the first frames after a jump come out damaged
            float[] x = new float[0]; int n = 0, want = Integer.MAX_VALUE; boolean fed = false, sized = false;
            MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
            while (n < want) {
                if (System.currentTimeMillis() > stop) throw new IOException("reading took too long");
                for (int ii; !fed && (ii = codec.dequeueInputBuffer(0)) >= 0; ) {
                    int size = ex.readSampleData(codec.getInputBuffer(ii), 0);
                    if (size < 0) { codec.queueInputBuffer(ii, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM); fed = true; }
                    else { codec.queueInputBuffer(ii, 0, size, Math.max(0, ex.getSampleTime()), 0); ex.advance(); }
                }
                int oi = codec.dequeueOutputBuffer(info, 5000);
                if (oi == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) { format(); continue; }
                if (oi < 0) continue;
                if (info.size > 0) {
                    if (!sized) { sized = true; format(); want = (int) Math.ceil(sec * rate); x = new float[want]; }
                    ByteBuffer b = codec.getOutputBuffer(oi);
                    b.position(info.offset); b.limit(info.offset + info.size);
                    b = b.slice().order(ByteOrder.nativeOrder());
                    int bytes = pcm == 4 || pcm == 22 ? 4 : pcm == 21 ? 3 : pcm == 3 ? 1 : 2, frames = b.remaining() / (bytes * chans);
                    long skip = n > 0 ? 0 : Math.max(0, Math.round((from - info.presentationTimeUs) * (double) rate / 1e6));
                    for (long i = skip; i < frames && n < want; i++) {
                        int at = (int) i * chans * bytes; float l = sample(b, at, pcm);
                        x[n++] = chans > 1 ? (l + sample(b, at + bytes, pcm)) * .5f : l;
                    }
                }
                codec.releaseOutputBuffer(oi, false);
                if ((info.flags & MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) break;
            }
            if (n < x.length) x = java.util.Arrays.copyOf(x, n);
            return to32k(x, rate);
        }

        private static float sample(ByteBuffer b, int at, int pcm) {
            switch (pcm) {
                case 4: return b.getFloat(at);
                case 3: return ((b.get(at) & 255) - 128) / 128f;
                case 21: return ((b.get(at) & 255) << 8 | (b.get(at + 1) & 255) << 16 | b.get(at + 2) << 24) / 2147483648f;
                case 22: return b.getInt(at) / 2147483648f;
                default: return b.getShort(at) / 32768f;
            }
        }

        @Override public void close() {
            try { if (codec != null) codec.release(); } catch (Throwable ignored) { }
            ex.release();
        }
    }

    static float[] to32k(float[] x, int rate) {
        if (rate == RATE || x.length == 0) return x;
        StemNative.Resampler r = new StemNative.Resampler(rate, RATE);
        float[] o = new float[(int) r.outLen(x.length)];
        r.run(x, 0, o, 0, 0, o.length);
        return o;
    }

    // ---------- the log-mel picture (NPU only) ----------
    // The front end inside the app's own file (tools/npu/clap2_export.py): centered, reflect-padded Hann STFT 1024/320, power, 128 HTK mels
    // from 50 to 16000 Hz, dB; then 16 x 16 patches, eight rows of 94, each frequency first.
    private static final float[] HANN = new float[FFT], COS = new float[FFT / 2], SIN = new float[FFT / 2];
    private static final int[] REV = new int[FFT], MLO = new int[MELS];
    private static final float[][] MEL = new float[MELS][];
    static {
        for (int i = 0; i < FFT; i++) { HANN[i] = (float) (.5 - .5 * Math.cos(2 * Math.PI * i / FFT)); REV[i] = Integer.reverse(i) >>> 22; }
        for (int i = 0; i < FFT / 2; i++) { COS[i] = (float) Math.cos(2 * Math.PI * i / FFT); SIN[i] = (float) -Math.sin(2 * Math.PI * i / FFT); }
        double lo = mel(50), hi = mel(RATE / 2.0); double[] f = new double[MELS + 2];
        for (int i = 0; i < f.length; i++) f[i] = 700 * (Math.pow(10, (lo + (hi - lo) * i / (MELS + 1)) / 2595) - 1);
        for (int m = 0; m < MELS; m++) {
            double[] w = new double[BINS]; int a = BINS, b = -1;
            for (int k = 0; k < BINS; k++) {
                double h = k * (RATE / 2.0) / (BINS - 1);
                w[k] = Math.max(0, Math.min((h - f[m]) / (f[m + 1] - f[m]), (f[m + 2] - h) / (f[m + 2] - f[m + 1])));
                if (w[k] > 0) { a = Math.min(a, k); b = k; }
            }
            MLO[m] = b < 0 ? 0 : a; MEL[m] = new float[b < 0 ? 0 : b - a + 1];
            for (int k = 0; k < MEL[m].length; k++) MEL[m][k] = (float) w[a + k];
        }
    }
    private static double mel(double hz) { return 2595 * Math.log10(1 + hz / 700); }

    static void patches(float[] x, FloatBuffer out) {
        float[] re = new float[FFT], im = new float[FFT], pa = new float[BINS], pb = new float[BINS];
        for (int t = 0; t < FRAMES; t += 2) {                                 // two frames in one transform: one as the real part, one as the imaginary
            int s = t * HOP - FFT / 2;
            for (int i = 0; i < FFT; i++) { int j = REV[i]; re[j] = at(x, s + i) * HANN[i]; im[j] = at(x, s + HOP + i) * HANN[i]; }
            fft(re, im);
            for (int k = 0; k < BINS; k++) {
                int q = (FFT - k) & (FFT - 1);
                float ar = (re[k] + re[q]) * .5f, ai = (im[k] - im[q]) * .5f, br = (im[k] + im[q]) * .5f, bi = (re[q] - re[k]) * .5f;
                pa[k] = ar * ar + ai * ai; pb[k] = br * br + bi * bi;
            }
            row(pa, t, out); row(pb, t + 1, out);
        }
    }
    private static float at(float[] x, int i) { return x[i < 0 ? -i : i >= x.length ? 2 * x.length - 2 - i : i]; }
    private static void row(float[] p, int t, FloatBuffer out) {
        for (int m = 0; m < MELS; m++) {
            float[] w = MEL[m]; float s = 0; int lo = MLO[m];
            for (int k = 0; k < w.length; k++) s += w[k] * p[lo + k];
            // frame t, mel m -> row m/16 of 94 patches, patch t/16 in it; inside a patch the mel comes first
            out.put(((m >> 4) * 94 + (t >> 4)) * 256 + (m & 15) * 16 + (t & 15), (float) (10 * Math.log10(Math.max(s, 1e-10f))));
        }
    }
    private static void fft(float[] re, float[] im) {                         // radix 2, input already in bit-reversed order
        for (int len = 2; len <= FFT; len <<= 1) {
            int h = len >> 1, st = FFT / len;
            for (int i = 0; i < FFT; i += len) for (int j = 0, k = 0; j < h; j++, k += st) {
                int a = i + j, b = a + h; float wr = COS[k], wi = SIN[k], r = re[b] * wr - im[b] * wi, m = re[b] * wi + im[b] * wr;
                re[b] = re[a] - r; im[b] = im[a] - m; re[a] += r; im[a] += m;
            }
        }
    }

    // ---------- the model ----------
    private static final ReentrantLock RUN = new ReentrantLock(true);         // one part at a time; also held to open and close the model
    private static Accel.Sess sess = null;
    private static volatile boolean picture = false;                          // the open model takes the picture (NPU), not the sound
    private static volatile int splits = 0;                                   // stem splits running: they need the memory (and the NPU) to themselves

    /** Before a split loads its models: lets go of this one and hears nothing until splitEnds(). */
    static void splitStarts() { synchronized (READERS) { splits++; } drop(5000); }
    static void splitEnds() { synchronized (READERS) { splits = Math.max(0, splits - 1); } }

    static void drop(long waitMs) {
        boolean got = false;
        try { got = RUN.tryLock(waitMs, TimeUnit.MILLISECONDS); if (got && sess != null) { Accel.Sess s = sess; sess = null; Accel.close(s); } }
        catch (InterruptedException e) { Thread.currentThread().interrupt(); }
        finally { if (got) RUN.unlock(); }
    }

    /** Counts NPU starts that never reached a good answer: after two (the app died there) the CPU is used. */
    private static final String TRY = "npuTries:";
    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences("sound_hear", Context.MODE_PRIVATE); }

    static Heard hear(Context c, File model, List<Part> parts, boolean npu) throws Exception {
        final Heard h = new Heard(); final int n = parts.size();
        h.at = new double[n]; h.out = new float[n * OUT];
        for (int k = 0; k < n; k++) {
            final Part p = parts.get(k); h.at[k] = p.at;
            if (picture) { p.pic = Accel.directFloats(752 * 256); patches(p.x, p.pic); }   // worked out while the NPU is busy with another song
            RUN.lock();
            try {
                if (splits > 0) throw new Busy();
                final long t0 = System.currentTimeMillis();
                if (sess == null) open(c, model, npu);
                final float[] o = run(p);
                if (sess.nn && !sess.told0) { sess.told0 = true; prefs(c).edit().remove(TRY + model.length()).apply(); }
                System.arraycopy(o, 0, h.out, k * OUT, OUT);
                h.accel = sess.accel(); h.modelMs += System.currentTimeMillis() - t0;
            } finally { RUN.unlock(); }
            p.x = null; p.pic = null;
        }
        return h;
    }

    private static void open(Context c, File model, boolean npu) throws Exception {
        boolean go = npu && Accel.qnn() && Accel.hasPrebuilt(model) && Accel.qnnCache(model).exists();   // never compiled on the phone, never downloaded in here
        final String key = TRY + model.length(); final SharedPreferences s = prefs(c); final int tries = s.getInt(key, 0);
        if (tries >= 2) go = false;
        if (go) s.edit().putInt(key, tries + 1).commit();                     // written before the NPU is touched
        sess = Accel.open(Accel.env(), "ss_audio", model, go, null, false);
        picture = sess.nn;
        if (go && !sess.nn) s.edit().remove(key).apply();                     // it said no in an orderly way: Accel keeps that verdict itself
    }

    private static float[] run(Part p) throws Exception {
        for (int go = 0; ; go++) {
            final long[] shape = Accel.inShape(sess.s); final boolean pic = shape != null && shape.length == 3;
            final FloatBuffer in = pic && p.pic != null ? p.pic : Accel.directFloats(pic ? 752 * 256 : WIN);
            if (!pic) in.put(p.x); else if (in != p.pic) patches(p.x, in);
            in.rewind();
            try (OrtSession.Result r = Accel.run(Accel.env(), sess, in, pic ? new long[] {1, 752, 256} : new long[] {1, WIN})) {
                FloatBuffer o = ((OnnxTensor) r.get(0)).getFloatBuffer();
                if (o.remaining() < OUT) throw new IOException("unexpected answer from the listening model");
                float[] a = new float[OUT]; o.get(a);
                for (float v : a) if (Float.isNaN(v) || Float.isInfinite(v)) throw new IOException("the listening model gave no numbers");
                return a;
            } catch (Exception e) {
                // the NPU gave up and Accel put the app's own file in its place, which takes the sound instead of the picture: once more
                if (go > 0 || !pic || sess.nn) throw e;
                picture = false;
            }
        }
    }
}
