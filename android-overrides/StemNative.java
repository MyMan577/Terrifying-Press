package com.pressplay.media;

import ai.onnxruntime.OnnxTensor;
import ai.onnxruntime.OrtEnvironment;
import ai.onnxruntime.OrtSession;
import ai.onnxruntime.TensorInfo;

import java.io.BufferedOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.FloatBuffer;
import java.util.Arrays;

/** Native Spleeter 4-stem and MDX-Net separation. Same maths as the JS versions, same STFT as SpleeterNative. */
final class StemNative {
    private static final int SR = SpleeterNative.SR, N = SpleeterNative.N, HOP = SpleeterNative.HOP,
            T = SpleeterNative.T, F = SpleeterNative.F, BINS = SpleeterNative.BINS, PAD = SpleeterNative.PAD;
    private static final float[] WIN = SpleeterNative.WIN;

    // ---------- Spleeter 4 stems: one U-Net per stem, ratio masks over all four ----------
    // idx[o] = which stems (0 vocals, 1 drums, 2 bass, 3 other) are summed into output o.
    static void sp4(OrtEnvironment env, Accel.Sess[] ss, SpleeterNative.Audio au, int[][] idx, File[] files,
                    SpleeterNative.Progress prog) throws Exception {
        spMask(env, ss, ss.length, F, new long[] {2, 1, T, F}, au, idx, files, prog);
    }

    // Spleeter 5 stems: ONE session whose outputs are the five stem estimates, in the order
    // 0 vocals, 1 piano, 2 drums, 3 bass, 4 other. idx[o] indexes into those five.
    static void sp5(OrtEnvironment env, Accel.Sess one, SpleeterNative.Audio au, int[][] idx, File[] files,
                    SpleeterNative.Progress prog) throws Exception {
        // The model's own input shape decides: the 16 kHz variant is [windows, 2, T, 1536], the original [2, windows, T, 1024].
        long[] sh = null;
        try { sh = ((TensorInfo) one.s.getInputInfo().get(one.inName).getInfo()).getShape(); } catch (Throwable ignored) { }
        boolean ok = sh != null && sh.length == 4;
        int f = ok && sh[3] > 0 && sh[3] <= BINS ? (int) sh[3] : F;
        long[] dims = ok && sh[1] == 2 ? new long[] {1, 2, T, f} : new long[] {2, 1, T, f};
        spMask(env, new Accel.Sess[] {one}, 5, f, dims, au, idx, files, prog);
    }

    // nStems = how many stem estimates there are: ss.length (one model per stem) or, with a single session, its output count.
    private static void spMask(OrtEnvironment env, Accel.Sess[] ss, int nStems, final int F, final long[] dims, SpleeterNative.Audio au, int[][] idx, File[] files,
                    SpleeterNative.Progress prog) throws Exception {
        final int len = au.len, ns = nStems, no = files.length;
        final float[][] pcm = au.ch;
        int Lp = PAD + len + PAD;
        Lp += (HOP - ((Lp - N) % HOP)) % HOP;
        final int nFrames = (Lp - N) / HOP + 1, nSeg = (int) Math.ceil(nFrames / (double) T), SEG = T * HOP, RB = SEG + N;

        final float[][][] ov = new float[no][2][RB];
        final float[][] sRe = new float[2][T * BINS], sIm = new float[2][T * BINS];
        final float[] x = new float[2 * T * F], den = new float[2 * T * F];
        // per-worker scratch: the spectrogram's two channels and the outputs' masks and inverse FFTs run on several cores
        final int W = Math.max(1, Math.min(4, Runtime.getRuntime().availableProcessors() / 2));
        final float[][] wre = new float[W][N], wim = new float[W][N], wmk = new float[W][BINS];
        // the stems' estimates, copied out of the model's buffers in one read each (value by value is slow on Android)
        final float[][] Vs = new float[ns][2 * T * F];
        final java.util.concurrent.ExecutorService pool = java.util.concurrent.Executors.newFixedThreadPool(W);
        final FloatBuffer inBuf = Accel.directFloats(x.length);
        final ByteBuffer[] bb = new ByteBuffer[no];
        final OutputStream[] os = new OutputStream[no];
        try {
            for (int o = 0; o < no; o++) {
                bb[o] = ByteBuffer.allocate(SEG * 4).order(ByteOrder.LITTLE_ENDIAN);
                os[o] = new BufferedOutputStream(new FileOutputStream(files[o]), 1 << 16);
                SpleeterNative.wavHeader(os[o], len);
            }
            for (int s = 0; s < nSeg; s++) {
                Arrays.fill(x, 0f);
                for (int c = 0; c < 2; c++) { Arrays.fill(sRe[c], 0f); Arrays.fill(sIm[c], 0f); }
                final int fs = s;
                par(pool, 2, (c, wk) -> {
                    final float[] re = wre[wk], im = wim[wk];
                    for (int t = 0; t < T; t++) {
                        int fr = fs * T + t;
                        if (fr >= nFrames) break;
                        int o0 = fr * HOP - PAD;
                        for (int k = 0; k < N; k++) {
                            int j = o0 + k;
                            re[k] = (j >= 0 && j < len ? pcm[c][j] : 0f) * WIN[k];
                            im[k] = 0f;
                        }
                        SpleeterNative.fft(re, im, false);
                        int rb = t * BINS;
                        for (int k = 0; k < BINS; k++) { sRe[c][rb + k] = re[k]; sIm[c][rb + k] = im[k]; }
                        int xb = c * T * F + t * F;
                        for (int k = 0; k < F; k++) x[xb + k] = (float) Math.sqrt(re[k] * re[k] + im[k] * im[k]);
                    }
                });
                Accel.fill(inBuf, x);

                final OrtSession.Result[] rs = new OrtSession.Result[ss.length];
                try {
                    final FloatBuffer[] V = new FloatBuffer[ns];
                    Arrays.fill(den, 1e-10f);
                    if (ss.length == 1 && ns > 1) {                 // one model, one run, several outputs
                        rs[0] = Accel.run(env, ss[0], inBuf, dims);
                        if (rs[0].size() >= ns) {                    // one output per stem
                            for (int i = 0; i < ns; i++) V[i] = ((OnnxTensor) rs[0].get(i)).getFloatBuffer();
                        } else {                                     // one output "estimates" shaped [stems, 2, 1, T, F]: stem i starts at i * (2*T*F)
                            FloatBuffer all = ((OnnxTensor) rs[0].get(0)).getFloatBuffer();
                            if (all.remaining() < (long) ns * den.length)
                                throw new java.io.IOException("Model output has " + all.remaining() + " values, expected " + ((long) ns * den.length));
                            for (int i = 0; i < ns; i++) {
                                FloatBuffer d = all.duplicate();
                                d.position(all.position() + i * den.length);
                                V[i] = d.slice();
                            }
                        }
                    } else {
                        for (int i = 0; i < ns; i++) {
                            rs[i] = Accel.run(env, ss[i], inBuf, dims);
                            V[i] = ((OnnxTensor) rs[i].get(0)).getFloatBuffer();
                        }
                    }
                    for (int i = 0; i < ns; i++) { FloatBuffer d = V[i].duplicate(); d.position(0); d.get(Vs[i], 0, den.length); }
                    for (int i = 0; i < ns; i++) { final float[] vi = Vs[i]; for (int j = 0; j < den.length; j++) { float v = vi[j]; den[j] += v * v; } }
                    // each output and channel on its own: the same sums in the same order as one after another
                    par(pool, no * 2, (oc, wk) -> {
                        final int o = oc >> 1, c = oc & 1;
                        final float[] re = wre[wk], im = wim[wk], mk = wmk[wk];
                        for (int t = 0; t < T; t++) {
                            if (fs * T + t >= nFrames) break;
                            int base = c * T * F + t * F, rb = t * BINS, tb = t * HOP;
                            for (int k = 0; k < F; k++) {
                                float a = 0f;
                                for (int si : idx[o]) { float v = Vs[si][base + k]; a += v * v + 2.5e-11f; }
                                mk[k] = a / den[base + k];
                            }
                            float avg = 0f;
                            for (int k = 0; k < F; k++) avg += mk[k];
                            avg /= F;
                            for (int k = F; k < BINS; k++) mk[k] = avg;
                            for (int k = 0; k < BINS; k++) {
                                float r = sRe[c][rb + k] * mk[k], i2 = sIm[c][rb + k] * mk[k];
                                re[k] = r; im[k] = i2;
                                if (k > 0 && k < N / 2) { re[N - k] = r; im[N - k] = -i2; }
                            }
                            SpleeterNative.fft(re, im, true);
                            float[] ob = ov[o][c];
                            for (int k = 0; k < N; k++) ob[tb + k] += re[k] / N * WIN[k] / 1.5f;
                        }
                    });
                } finally {
                    for (OrtSession.Result r : rs) if (r != null) r.close();
                }

                for (int o = 0; o < no; o++) {
                    bb[o].clear();
                    for (int q = 0; q < SEG; q++) {
                        int j = s * SEG + q - PAD;
                        if (j < 0) continue;
                        if (j >= len) break;
                        SpleeterNative.putSample(bb[o], ov[o][0][q]);
                        SpleeterNative.putSample(bb[o], ov[o][1][q]);
                    }
                    os[o].write(bb[o].array(), 0, bb[o].position());
                    for (int c = 0; c < 2; c++) {
                        System.arraycopy(ov[o][c], SEG, ov[o][c], 0, RB - SEG);
                        Arrays.fill(ov[o][c], RB - SEG, RB, 0f);
                    }
                }
                if (prog != null) prog.onProgress((s + 1) / (double) nSeg);
            }
        } finally {
            pool.shutdownNow();
            for (OutputStream o : os) if (o != null) { try { o.close(); } catch (Exception ignored) { } }
        }
    }

    // ---------- mixed-radix FFT (radix 2/3/5, Stockham) for MDX's non power-of-two size ----------
    static final class MixedFft {
        final int n, st;
        final int[] R, M, S;
        final double[][] wr, wi, tr, ti;
        final double[] yr, yi, gr = new double[5], gi = new double[5];

        MixedFft(int n) {
            this.n = n;
            int[] fac = new int[32];
            int nf = 0, t = n;
            for (int r : new int[] {5, 3, 2}) while (t % r == 0) { fac[nf++] = r; t /= r; }
            if (t != 1) throw new IllegalArgumentException("FFT size " + n + " not supported");
            st = nf;
            R = new int[nf]; M = new int[nf]; S = new int[nf];
            wr = new double[nf][]; wi = new double[nf][]; tr = new double[nf][]; ti = new double[nf][];
            int len = n, s = 1;
            for (int q = 0; q < nf; q++) {
                int r = fac[q], m = len / r;
                R[q] = r; M[q] = m; S[q] = s;
                wr[q] = new double[r * r]; wi[q] = new double[r * r];
                tr[q] = new double[m * r]; ti[q] = new double[m * r];
                for (int u = 0; u < r; u++) for (int k = 0; k < r; k++) {
                    double a = -2 * Math.PI * ((u * k) % r) / r;
                    wr[q][u * r + k] = Math.cos(a); wi[q][u * r + k] = Math.sin(a);
                }
                for (int p = 0; p < m; p++) for (int u = 0; u < r; u++) {
                    double a = -2 * Math.PI * p * u / len;
                    tr[q][p * r + u] = Math.cos(a); ti[q][p * r + u] = Math.sin(a);
                }
                len = m; s *= r;
            }
            yr = new double[n]; yi = new double[n];
        }

        /** In place, forward. */
        void run(double[] xr, double[] xi) {
            double[] ar = xr, ai = xi, br = yr, bi = yi;
            for (int q = 0; q < st; q++) {
                final int r = R[q], m = M[q], s = S[q];
                final double[] Wr = wr[q], Wi = wi[q], Tr = tr[q], Ti = ti[q];
                if (r == 2) {                                             // the same sums in the same order as below, written out for radix 2 (several times quicker)
                    final double w0r = Wr[0], w0i = Wi[0], w1r = Wr[1], w1i = Wi[1], w2r = Wr[2], w2i = Wi[2], w3r = Wr[3], w3i = Wi[3];
                    for (int p = 0; p < m; p++) {
                        final double c0 = Tr[2 * p], d0 = Ti[2 * p], c1 = Tr[2 * p + 1], d1 = Ti[2 * p + 1];
                        final int a0 = s * p, a1 = s * (p + m), o0 = s * (2 * p), o1 = s * (2 * p + 1);
                        for (int qq = 0; qq < s; qq++) {
                            final double g0r = ar[a0 + qq], g0i = ai[a0 + qq], g1r = ar[a1 + qq], g1i = ai[a1 + qq];
                            double sr = 0, si = 0;
                            sr += g0r * w0r - g0i * w0i; si += g0r * w0i + g0i * w0r;
                            sr += g1r * w1r - g1i * w1i; si += g1r * w1i + g1i * w1r;
                            br[o0 + qq] = sr * c0 - si * d0; bi[o0 + qq] = sr * d0 + si * c0;
                            sr = 0; si = 0;
                            sr += g0r * w2r - g0i * w2i; si += g0r * w2i + g0i * w2r;
                            sr += g1r * w3r - g1i * w3i; si += g1r * w3i + g1i * w3r;
                            br[o1 + qq] = sr * c1 - si * d1; bi[o1 + qq] = sr * d1 + si * c1;
                        }
                    }
                } else
                for (int p = 0; p < m; p++) for (int qq = 0; qq < s; qq++) {
                    for (int k = 0; k < r; k++) { int idx = qq + s * (p + k * m); gr[k] = ar[idx]; gi[k] = ai[idx]; }
                    for (int u = 0; u < r; u++) {
                        double sr = 0, si = 0;
                        for (int k = 0; k < r; k++) {
                            double cr = Wr[u * r + k], ci = Wi[u * r + k];
                            sr += gr[k] * cr - gi[k] * ci;
                            si += gr[k] * ci + gi[k] * cr;
                        }
                        double c = Tr[p * r + u], d = Ti[p * r + u];
                        int o = qq + s * (r * p + u);
                        br[o] = sr * c - si * d;
                        bi[o] = sr * d + si * c;
                    }
                }
                double[] tmp = ar; ar = br; br = tmp;
                tmp = ai; ai = bi; bi = tmp;
            }
            if (ar != xr) { System.arraycopy(ar, 0, xr, 0, n); System.arraycopy(ai, 0, xi, 0, n); }
        }
    }

    // ---------- MDX-Net (UVR): vocal spectrogram model, instrumental = mix - vocals ----------
    static void mdx(OrtEnvironment env, Accel.Sess ss, SpleeterNative.Audio au, int NF, int DF, double comp,
                    File outV, File outI, SpleeterNative.Progress prog) throws Exception {
        mdx(env, ss, au, NF, DF, 256, comp, outV, outI, prog);
    }

    // DT: time frames per chunk (the model's last input dimension: 256 for most UVR models, 128 or 512 for the kuielab sets).
    // outV gets what the model outputs (its primary stem), outI gets the mix minus that.
    static void mdx(OrtEnvironment env, Accel.Sess ss, SpleeterNative.Audio au, int NF, int DF, int DT, double comp,
                    File outV, File outI, SpleeterNative.Progress prog) throws Exception {
        mdx(env, ss, au, NF, DF, DT, comp, outV, outI, null, prog);
    }

    // rest (optional, [2][au.len]): also gets the mix minus the model's stem, in memory (the hybrids feed it to Demucs).
    static void mdx(OrtEnvironment env, Accel.Sess ss, SpleeterNative.Audio au, int NF, int DF, int DT, double comp,
                    File outV, File outI, float[][] rest, SpleeterNative.Progress prog) throws Exception {
        mdx(env, ss, au, NF, DF, DT, comp, outV, outI, rest, prog, false);
    }

    /** pipe: the next chunk's spectrogram is made on another thread while the model runs this one (the NPU used to wait on it). */
    static void mdx(OrtEnvironment env, Accel.Sess ss, SpleeterNative.Audio au, int NF, int DF, int DT, double comp,
                    File outV, File outI, float[][] rest, SpleeterNative.Progress prog, boolean pipe) throws Exception {
        final int H = 1024, half = NF >> 1, chunk = H * (DT - 1), gen = chunk - NF;
        final int len = au.len, nChunks = Math.max(1, (int) Math.ceil(len / (double) gen));
        final float[][] pcm = au.ch;
        final MixedFft fft = new MixedFft(NF);
        final double[] w = new double[NF];
        for (int i = 0; i < NF; i++) w[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / NF);
        final double[] env2 = new double[chunk];
        for (int t = 0; t < DT; t++) for (int i = 0; i < NF; i++) {
            int q = t * H - half + i;
            if (q >= 0 && q < chunk) env2[q] += w[i] * w[i];
        }
        final double[] re = new double[NF], im = new double[NF];
        final float[][] XX = {new float[4 * DF * DT], pipe ? new float[4 * DF * DT] : null};
        // MixedFft keeps scratch buffers. With pipe, the spectrogram thread gets its own (both slots), apart from the inverse below.
        final MixedFft[] ffts = {pipe ? new MixedFft(NF) : fft, pipe ? new MixedFft(NF) : null};
        final double[][] pre = {pipe ? new double[NF] : re, pipe ? new double[NF] : null}, pim = {pipe ? new double[NF] : im, pipe ? new double[NF] : null};
        final int fChunks = nChunks;
        // Spectrogram of chunk j into XX[b] (reads the audio only, so it can run while the model works on the chunk before).
        final Job stft = (j, b) -> {
            final float[] X = XX[b];
            final double[] r = pre[b], m = pim[b];
            final MixedFft ff = ffts[b];
            final int base = j * gen - half;
            Arrays.fill(X, 0f);
            for (int t = 0; t < DT; t++) {
                int st = t * H - half;
                for (int i = 0; i < NF; i++) {
                    int q = st + i;
                    if (q < 0) q = -q; else if (q >= chunk) q = 2 * (chunk - 1) - q;   // reflect padding
                    int a = base + q;
                    boolean ok = a >= 0 && a < len;
                    r[i] = (ok ? pcm[0][a] : 0f) * w[i];
                    m[i] = (ok ? pcm[1][a] : 0f) * w[i];
                }
                ff.run(r, m);
                for (int k = 3; k < DF; k++) {   // split the two real signals back apart
                    double a = r[k], b2 = m[k], c2 = r[NF - k], d = m[NF - k];
                    X[(0 * DF + k) * DT + t] = (float) ((a + c2) / 2);
                    X[(1 * DF + k) * DT + t] = (float) ((b2 - d) / 2);
                    X[(2 * DF + k) * DT + t] = (float) ((b2 + d) / 2);
                    X[(3 * DF + k) * DT + t] = (float) ((c2 - a) / 2);
                }
            }
        };
        final java.util.concurrent.ExecutorService pool = pipe ? java.util.concurrent.Executors.newSingleThreadExecutor() : null;
        // pipe: chunk j's inverse STFT and writing run on their own thread while the model runs chunk j + 1. Chunks still finish
        // one after another, in order, so the output is the same as before, byte for byte.
        final java.util.concurrent.ExecutorService postEx = pipe ? java.util.concurrent.Executors.newSingleThreadExecutor() : null;
        final float[][] acc = new float[2][chunk];
        final float[][] Ys = new float[pipe ? 2 : 1][];   // the model's output, copied out once per chunk (reading a direct buffer value by value is slow on Android)
        final FloatBuffer inBuf = Accel.directFloats(4 * DF * DT);
        final long[] dims = {1, 4, DF, DT};
        final ByteBuffer bv = ByteBuffer.allocate(gen * 4).order(ByteOrder.LITTLE_ENDIAN);
        final ByteBuffer bi2 = ByteBuffer.allocate(gen * 4).order(ByteOrder.LITTLE_ENDIAN);
        final OutputStream[] oo = new OutputStream[2];   // [vocals, instrumental]
        java.util.concurrent.Future<?> post = null;      // pipe: the chunk before's inverse STFT and writing, still running
        try {
            if (outV != null) { oo[0] = new BufferedOutputStream(new FileOutputStream(outV), 1 << 16); SpleeterNative.wavHeader(oo[0], len); }
            if (outI != null) { oo[1] = new BufferedOutputStream(new FileOutputStream(outI), 1 << 16); SpleeterNative.wavHeader(oo[1], len); }
            final OutputStream oV = oo[0], oI = oo[1];
            for (int j = 0; j < nChunks; j++) {
                final int cur = pipe ? j & 1 : 0;
                if (j == 0 || !pipe) stft.run(j, cur);
                Accel.fill(inBuf, XX[cur]);
                java.util.concurrent.Future<?> next = null;
                if (pipe && j + 1 < fChunks) { final int jj = j + 1; next = pool.submit(() -> { stft.run(jj, jj & 1); return null; }); }
                final int yi = j % Ys.length;
                try (OrtSession.Result res = Accel.run(env, ss, inBuf, dims)) {
                    final FloatBuffer Yb = ((OnnxTensor) res.get(0)).getFloatBuffer();
                    final int yn = 4 * DF * DT;
                    if (Ys[yi] == null) Ys[yi] = new float[yn];
                    FloatBuffer d = Yb.duplicate(); d.position(0); d.get(Ys[yi], 0, yn);
                }
                final float[] Y = Ys[yi];
                final int fj = j;
                final java.util.concurrent.Callable<Void> maths = () -> {
                    Arrays.fill(acc[0], 0f);
                    Arrays.fill(acc[1], 0f);
                    for (int t = 0; t < DT; t++) {
                        Arrays.fill(re, 0.0);
                        Arrays.fill(im, 0.0);
                        for (int k = 0; k < DF; k++) {
                            double Ar = Y[k * DT + t], Ai = k > 0 ? Y[(DF + k) * DT + t] : 0;
                            double Br = Y[(2 * DF + k) * DT + t], Bi = k > 0 ? Y[(3 * DF + k) * DT + t] : 0;
                            re[k] = Ar - Bi;
                            im[k] = -(Ai + Br);
                            if (k > 0) { re[NF - k] = Ar + Bi; im[NF - k] = Ai - Br; }
                        }
                        fft.run(re, im);
                        int st = t * H - half;
                        for (int i = 0; i < NF; i++) {
                            int q = st + i;
                            if (q >= 0 && q < chunk) {
                                double g = w[i] / NF;
                                acc[0][q] += (float) (re[i] * g);
                                acc[1][q] -= (float) (im[i] * g);
                            }
                        }
                    }
                    int start = fj * gen, n = Math.min(gen, len - start);
                    bv.clear();
                    bi2.clear();
                    for (int i = 0; i < n; i++) {
                        double e = Math.max(env2[half + i], 1e-8);
                        float v0 = (float) (acc[0][half + i] / e * comp), v1 = (float) (acc[1][half + i] / e * comp);
                        if (oV != null) { SpleeterNative.putSample(bv, v0); SpleeterNative.putSample(bv, v1); }
                        if (oI != null) { SpleeterNative.putSample(bi2, pcm[0][start + i] - v0); SpleeterNative.putSample(bi2, pcm[1][start + i] - v1); }
                        if (rest != null) { rest[0][start + i] = pcm[0][start + i] - v0; rest[1][start + i] = pcm[1][start + i] - v1; }
                    }
                    if (oV != null) oV.write(bv.array(), 0, bv.position());
                    if (oI != null) oI.write(bi2.array(), 0, bi2.position());
                    return null;
                };
                // the chunk before's maths (they ran while the model worked on this one); progress (and the heat pause) stays on
                // this thread, with the model idle, as before
                if (post != null) { done(post); post = null; if (prog != null) prog.onProgress(j / (double) nChunks); }
                if (next != null) done(next);   // the next chunk's spectrogram (made while the model ran)
                if (postEx != null) post = postEx.submit(maths);
                else { maths.call(); if (prog != null) prog.onProgress((j + 1) / (double) nChunks); }
            }
            if (post != null) { done(post); post = null; if (prog != null) prog.onProgress(1.0); }   // the last chunk's maths
        } finally {
            if (post != null) { try { post.get(); } catch (Throwable ignored) { } }   // failed partway: let the chunk's maths finish before the files close
            if (postEx != null) postEx.shutdownNow();
            if (pool != null) pool.shutdownNow();
            for (OutputStream o : oo) if (o != null) { try { o.close(); } catch (Exception ignored) { } }
        }
    }

    // ---------- MDX23C with several targets (DrumSep MDX23C: kick, snare, toms, hh, ride, crash) ----------
    // The ONNX file is spectrogram in, every target's spectrogram out (tools/npu/mdx23c_export.py ... drumsep6): in [1, 4, DF, DT]
    // (L re, L im, R re, R im; the first DF bins of an NF-point STFT, Hann window, hop H, reflect-padded at the chunk's ends, as
    // torch.stft(center=True) on the chunk), out [1, 4 * nt, DF, DT], target t in channels 4t .. 4t + 3. Nothing is zeroed: the low
    // bins hold the kick. A chunk is H * (DT - 1) samples; the middle (all but NF / 2 at each end) is kept. olap > 0: chunks overlap
    // by that share of the kept part and are cross-faded linearly over it (tools/npu/drumsep_check.py mdx_stems is the same in numpy).
    // rows[o] = the targets summed into output o.
    static void mdxStems(OrtEnvironment env, Accel.Sess ss, SpleeterNative.Audio au, int NF, int H, int DF, int DT, int nt, double olap,
                         int[][] rows, File[] files, SpleeterNative.Progress prog) throws Exception {
        final int half = NF >> 1, chunk = H * (DT - 1), keep = chunk - NF;
        final int step = olap > 0 ? Math.max(1, (int) (keep * (1 - olap))) : keep, fade = keep - step;
        final int len = au.len, no = files.length;
        final float[][] pcm = au.ch;
        final MixedFft fft = new MixedFft(NF);
        final double[] w = new double[NF];
        for (int i = 0; i < NF; i++) w[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / NF);
        final double[] env2 = new double[chunk];
        for (int t = 0; t < DT; t++) for (int i = 0; i < NF; i++) { int q = t * H - half + i; if (q >= 0 && q < chunk) env2[q] += w[i] * w[i]; }
        final double[] re = new double[NF], im = new double[NF];
        final float[] X = new float[4 * DF * DT];
        final FloatBuffer inBuf = Accel.directFloats(4 * DF * DT);
        final long[] dims = {1, 4, DF, DT};
        final int yn = 4 * nt * DF * DT;
        // The model's output for two chunks: while the parts of one are turned back into sound (on several cores, a part per core), the
        // next chunk's spectrogram is made and the model runs on it. Every part's sums are the same as when it all ran in turn.
        final float[][] Ys = new float[2][yn];
        final int W = Math.max(1, Math.min(no, Runtime.getRuntime().availableProcessors() - 2));
        final MixedFft[] wfft = new MixedFft[W];
        final double[][] wre = new double[W][NF], wim = new double[W][NF];
        final double[][][] wola = new double[W][2][chunk];
        for (int k = 0; k < W; k++) wfft[k] = new MixedFft(NF);
        // acc[o]: what is not written yet, from the current chunk's start (keep + fade samples are enough: the next chunk starts a step on)
        final int span = keep + fade;
        final float[][][] acc = new float[no][2][span];
        final float[] wt = new float[span];
        final ByteBuffer[] bb = new ByteBuffer[no];
        final OutputStream[] os = new OutputStream[no];
        final java.util.concurrent.ExecutorService pool = java.util.concurrent.Executors.newFixedThreadPool(W);
        final java.util.concurrent.ExecutorService postEx = java.util.concurrent.Executors.newSingleThreadExecutor();
        java.util.concurrent.Future<Integer> post = null;
        try {
            for (int o = 0; o < no; o++) {
                bb[o] = ByteBuffer.allocate(span * 8).order(ByteOrder.LITTLE_ENDIAN);
                os[o] = new BufferedOutputStream(new FileOutputStream(files[o]), 1 << 16); SpleeterNative.wavHeader(os[o], len);
            }
            int written = 0;
            for (int j = 0; ; j++) {
                final int start = j * step, base = start - half;
                final boolean last = start + keep >= len;
                Arrays.fill(X, 0f);
                for (int t = 0; t < DT; t++) {
                    int st = t * H - half;
                    for (int i = 0; i < NF; i++) {
                        int q = st + i;
                        if (q < 0) q = -q; else if (q >= chunk) q = 2 * (chunk - 1) - q;   // reflect padding
                        int a = base + q;
                        boolean ok = a >= 0 && a < len;
                        re[i] = (ok ? pcm[0][a] : 0f) * w[i];
                        im[i] = (ok ? pcm[1][a] : 0f) * w[i];
                    }
                    fft.run(re, im);
                    X[(0 * DF) * DT + t] = (float) re[0];                // bin 0: both channels are real there
                    X[(2 * DF) * DT + t] = (float) im[0];
                    for (int k = 1; k < DF; k++) {                        // split the two real signals back apart
                        double a = re[k], b2 = im[k], c2 = re[NF - k], d = im[NF - k];
                        X[(0 * DF + k) * DT + t] = (float) ((a + c2) / 2);
                        X[(1 * DF + k) * DT + t] = (float) ((b2 - d) / 2);
                        X[(2 * DF + k) * DT + t] = (float) ((b2 + d) / 2);
                        X[(3 * DF + k) * DT + t] = (float) ((c2 - a) / 2);
                    }
                }
                Accel.fill(inBuf, X);
                final float[] Y = Ys[j & 1];
                try (OrtSession.Result res = Accel.run(env, ss, inBuf, dims)) {
                    FloatBuffer d = ((OnnxTensor) res.get(0)).getFloatBuffer().duplicate();
                    if (d.capacity() < yn) throw new java.io.IOException("the model gave " + d.capacity() + " values, " + yn + " expected");
                    d.position(0); d.get(Y, 0, yn);
                }
                if (post != null) { written += doneInt(post); post = null; if (prog != null) prog.onProgress(Math.min(1.0, written / (double) len)); }
                final int n = Math.min(keep, len - start), fj = j;
                post = postEx.submit(() -> {
                    for (int i = 0; i < n; i++) {
                        float g = 1f;
                        if (fade > 0 && fj > 0 && i < fade) g = (i + 1) / (float) (fade + 1);
                        if (fade > 0 && !last && i >= keep - fade) g = Math.min(g, (keep - i) / (float) (fade + 1));
                        wt[i] += g;
                    }
                    final int out = last ? n : step;                     // samples that no later chunk adds to
                    par(pool, no, (o, wk) -> {
                        final double[] r2 = wre[wk], i2 = wim[wk];
                        final double[][] ola = wola[wk];
                        Arrays.fill(ola[0], 0.0); Arrays.fill(ola[1], 0.0);
                        for (int t = 0; t < DT; t++) {
                            int st = t * H - half;
                            if (st + NF <= half || st >= half + n) continue;  // a frame that reaches none of the kept samples
                            Arrays.fill(r2, 0.0); Arrays.fill(i2, 0.0);
                            for (int k = 0; k < DF; k++) {
                                double Ar = 0, Ai = 0, Br = 0, Bi = 0;
                                for (int tg : rows[o]) {
                                    int b0 = tg * 4 * DF;
                                    Ar += Y[(b0 + k) * DT + t]; Br += Y[(b0 + 2 * DF + k) * DT + t];
                                    if (k > 0) { Ai += Y[(b0 + DF + k) * DT + t]; Bi += Y[(b0 + 3 * DF + k) * DT + t]; }
                                }
                                r2[k] = Ar - Bi;
                                i2[k] = -(Ai + Br);
                                if (k > 0) { r2[NF - k] = Ar + Bi; i2[NF - k] = Ai - Br; }
                            }
                            wfft[wk].run(r2, i2);
                            int lo = Math.max(0, half - st), hi = Math.min(NF, half + n - st);
                            for (int i = lo; i < hi; i++) { int q = st + i; double g = w[i] / NF; ola[0][q] += r2[i] * g; ola[1][q] -= i2[i] * g; }
                        }
                        for (int c = 0; c < 2; c++) {
                            final float[] a = acc[o][c];
                            for (int i = 0; i < n; i++) {
                                float g = 1f;
                                if (fade > 0 && fj > 0 && i < fade) g = (i + 1) / (float) (fade + 1);
                                if (fade > 0 && !last && i >= keep - fade) g = Math.min(g, (keep - i) / (float) (fade + 1));
                                a[i] += (float) (ola[c][half + i] / Math.max(env2[half + i], 1e-8)) * g;
                            }
                        }
                        final ByteBuffer b = bb[o];
                        b.clear();
                        for (int i = 0; i < out; i++) {
                            float g = Math.max(wt[i], 1e-8f);
                            SpleeterNative.putSample(b, acc[o][0][i] / g);
                            SpleeterNative.putSample(b, acc[o][1][i] / g);
                        }
                        os[o].write(b.array(), 0, b.position());
                        if (!last) for (int c = 0; c < 2; c++) { System.arraycopy(acc[o][c], step, acc[o][c], 0, span - step); Arrays.fill(acc[o][c], span - step, span, 0f); }
                    });
                    if (!last) { System.arraycopy(wt, step, wt, 0, span - step); Arrays.fill(wt, span - step, span, 0f); }
                    return out;
                });
                if (last) break;
            }
            written += doneInt(post); post = null;
            if (prog != null) prog.onProgress(Math.min(1.0, written / (double) len));
        } finally {
            if (post != null) { try { post.get(); } catch (Throwable ignored) { } }
            postEx.shutdownNow();
            pool.shutdownNow();
            for (OutputStream o : os) if (o != null) { try { o.close(); } catch (Exception ignored) { } }
        }
    }

    private static int doneInt(java.util.concurrent.Future<Integer> f) throws Exception {
        try { return f.get(); }
        catch (java.util.concurrent.ExecutionException e) { Throwable c = e.getCause(); if (c instanceof Exception) throw (Exception) c; if (c instanceof Error) throw (Error) c; throw e; }
    }

    // ---------- Demucs (waveform in, stems out; the STFT is inside the ONNX graph) ----------
    // rows[o] = source indices summed into output o. 25% overlap with linear cross-fades, like the JS version.
    static final int DEMUCS_SEG = 343980;

    static void demucs(OrtEnvironment env, Accel.Sess ss, SpleeterNative.Audio au, int[][] rows, File[] files,
                       SpleeterNative.Progress prog) throws Exception {
        demucs(env, ss, au, rows, files, prog, false);
    }

    /** fast = 12.5% overlap instead of 25%: about 15% less model time; the seams are still cross-faded. */
    static void demucs(OrtEnvironment env, Accel.Sess ss, SpleeterNative.Audio au, int[][] rows, File[] files,
                       SpleeterNative.Progress prog, boolean fast) throws Exception {
        demucs(env, ss, au, rows, files, null, prog, fast);
    }

    /** A row entry: source index r adds that source, ~r (negative) subtracts it, MIX adds the input itself
     *  (Instrumental from a vocal-only model such as Demucs FT's = {MIX, ~vocals}). */
    static final int MIX = Integer.MIN_VALUE;

    /** mem (optional): mem[o] = [2][au.len] also gets output o at full precision (unclipped), for a later pass.
     *  files[o] may be null when the output is only wanted in memory. */
    static void demucs(OrtEnvironment env, Accel.Sess ss, SpleeterNative.Audio au, int[][] rows, File[] files, float[][][] mem,
                       SpleeterNative.Progress prog, boolean fast) throws Exception {
        final int SEGN = DEMUCS_SEG, overlap = fast ? SEGN >> 3 : SEGN >> 2, stride = SEGN - overlap;
        final int len = au.len, no = files.length, nChunks = Math.max(1, (int) Math.ceil(len / (double) stride));
        final float[][] pcm = au.ch;
        final float[][][] acc = new float[no][2][SEGN];
        final float[] weight = new float[SEGN], w = new float[SEGN];
        // two input slots: chunk i's mixing (which reads its input) runs on its own thread while the model runs chunk i + 1. The
        // chunks still finish one after another, in order, so the output is the same as before, byte for byte.
        final float[][] xs = {new float[2 * SEGN], new float[2 * SEGN]};
        final float[] ys = new float[SEGN];   // one source channel of the model's output, copied out in one read (value by value is slow on Android)
        final java.util.concurrent.ExecutorService postEx = java.util.concurrent.Executors.newSingleThreadExecutor();
        java.util.concurrent.Future<?> post = null;   // the chunk before's mixing and writing, still running
        final FloatBuffer inBuf = Accel.directFloats(2 * SEGN);
        final long[] dims = {1, 2, SEGN};
        final ByteBuffer bb = ByteBuffer.allocate(stride * 4).order(ByteOrder.LITTLE_ENDIAN);
        final OutputStream[] os = new OutputStream[no];
        try {
            for (int o = 0; o < no; o++) {
                if (files[o] == null) continue;
                os[o] = new BufferedOutputStream(new FileOutputStream(files[o]), 1 << 16);
                SpleeterNative.wavHeader(os[o], len);
            }
            for (int i = 0; i < nChunks; i++) {
                final int start = i * stride, end = Math.min(start + SEGN, len), cl = end - start;
                final boolean last = i == nChunks - 1, firstChunk = i == 0;
                final float[] x = xs[i & 1];
                Arrays.fill(x, 0f);
                System.arraycopy(pcm[0], start, x, 0, cl);
                System.arraycopy(pcm[1], start, x, SEGN, cl);
                Accel.fill(inBuf, x);
                final OrtSession.Result res = Accel.run(env, ss, inBuf, dims);
                boolean handed = false;   // res is closed by the mixing job once it is handed over
                try {
                    final FloatBuffer y = ((OnnxTensor) res.get(0)).getFloatBuffer();   // [1, S, 2, SEG]
                    final java.util.concurrent.Callable<Void> maths = () -> {
                        try {
                            for (int j = 0; j < cl; j++) {
                                float g = 1f;
                                if (!firstChunk && j < overlap) g = j / (float) (overlap - 1);
                                if (end < len && j >= SEGN - overlap) g = Math.min(g, (SEGN - 1 - j) / (float) (overlap - 1));
                                w[j] = g;
                                weight[j] += g;
                            }
                            for (int o = 0; o < no; o++) for (int c = 0; c < 2; c++) {
                                final float[] a = acc[o][c];
                                for (int r : rows[o]) {
                                    if (r == MIX) { for (int j = 0; j < cl; j++) a[j] += x[c * SEGN + j] * w[j]; continue; }
                                    final float sg = r < 0 ? -1f : 1f;
                                    final int base = ((r < 0 ? ~r : r) * 2 + c) * SEGN;
                                    { FloatBuffer d = y.duplicate(); d.position(base); d.get(ys, 0, cl); }
                                    for (int j = 0; j < cl; j++) a[j] += sg * ys[j] * w[j];
                                }
                            }
                        } finally { res.close(); }
                        final int n = last ? cl : stride;
                        for (int o = 0; o < no; o++) {
                            bb.clear();
                            final float[][] m = mem == null ? null : mem[o];
                            for (int j = 0; j < n; j++) {
                                float wt = Math.max(weight[j], 1e-8f), l = acc[o][0][j] / wt, r = acc[o][1][j] / wt;
                                if (os[o] != null) { SpleeterNative.putSample(bb, l); SpleeterNative.putSample(bb, r); }
                                if (m != null) { m[0][start + j] = l; m[1][start + j] = r; }
                            }
                            if (os[o] != null) os[o].write(bb.array(), 0, bb.position());
                            if (!last) for (int c = 0; c < 2; c++) {
                                System.arraycopy(acc[o][c], stride, acc[o][c], 0, SEGN - stride);
                                Arrays.fill(acc[o][c], SEGN - stride, SEGN, 0f);
                            }
                        }
                        if (!last) {
                            System.arraycopy(weight, stride, weight, 0, SEGN - stride);
                            Arrays.fill(weight, SEGN - stride, SEGN, 0f);
                        }
                        return null;
                    };
                    // the chunk before's mixing (it ran while the model worked on this one); progress (and the heat pause) stays
                    // on this thread, with the model idle, as before
                    if (post != null) { done(post); post = null; if (prog != null) prog.onProgress(i / (double) nChunks); }
                    handed = true;
                    post = postEx.submit(maths);
                } finally { if (!handed) res.close(); }
            }
            if (post != null) { done(post); post = null; if (prog != null) prog.onProgress(1.0); }   // the last chunk's mixing
        } finally {
            if (post != null) { try { post.get(); } catch (Throwable ignored) { } }   // failed partway: let the chunk's mixing finish before the files close
            postEx.shutdownNow();
            for (OutputStream o : os) if (o != null) { try { o.close(); } catch (Exception ignored) { } }
        }
    }

    // ---------- SCNet (complex spectrogram in and out; STFT/iSTFT here) ----------
    // Music-Source-Separation-Training's demix() as @audio/neural-separate runs it: input normalized by its mean and deviation,
    // 11 s segments every 2.75 s, linear fades over a tenth, reflected borders. Per segment: STFT n 4096, hop 1024, no window,
    // centered (reflect), x 1/sqrt(n), [1, 4, 2049, 476] in, [1, 16, 2049, 476] out (source, channel, re/im), iSTFT.
    // rows[o] = source indices (drums, bass, other, vocals) summed into output o. Streams: only one segment's sums in memory.
    static final int SC_L = 485100, SC_T = 476, SC_F = 2049, SC_N = 4096, SC_H = 1024;

    private static int reflect(int i, int n) {
        if (n == 1) return 0;
        int p = 2 * (n - 1);
        i %= p; if (i < 0) i += p;
        return i < n ? i : p - i;
    }

    interface Job { void run(int i, int worker) throws Exception; }

    /** Runs job(0..count-1) on the pool; worker w takes i = w, w+W, ... so each worker can keep its own buffers. */
    /** Waits for a job and rethrows what it threw (not wrapped), so errors read the same as when the work ran inline. */
    private static void done(java.util.concurrent.Future<?> f) throws Exception {
        try { f.get(); }
        catch (java.util.concurrent.ExecutionException e) { Throwable c = e.getCause(); if (c instanceof Exception) throw (Exception) c; if (c instanceof Error) throw (Error) c; throw e; }
    }

    private static void par(java.util.concurrent.ExecutorService pool, int count, Job job) throws Exception {
        final int W = ((java.util.concurrent.ThreadPoolExecutor) pool).getCorePoolSize();
        final java.util.List<java.util.concurrent.Future<?>> fs = new java.util.ArrayList<>();
        for (int w = 0; w < Math.min(W, count); w++) {
            final int wk = w;
            fs.add(pool.submit(() -> { for (int i = wk; i < count; i += W) job.run(i, wk); return null; }));
        }
        for (java.util.concurrent.Future<?> f : fs) f.get();
    }

    static void scnet(OrtEnvironment env, Accel.Sess ss, SpleeterNative.Audio au, int[][] rows, File[] files,
                      SpleeterNative.Progress prog) throws Exception { scnet(env, ss, au, rows, files, prog, false); }

    /** less: segments overlap by a tenth instead of 40% (about 1.5x faster, seams still cross-faded). */
    static void scnet(OrtEnvironment env, Accel.Sess ss, SpleeterNative.Audio au, int[][] rows, File[] files,
                      SpleeterNative.Progress prog, boolean less) throws Exception {
        final int L = SC_L, T = SC_T, F = SC_F, n = SC_N, hop = SC_H, half = n >> 1;
        final int N0 = au.len, no = files.length, step = less ? L * 9 / 10 : L * 3 / 5, border = L - step;   // 40% overlap: 4x overlap (the reference default) ran the model ~3x more often than Demucs for a gain nobody hears
        final float[][] pcm = au.ch;
        double mean = 0, sq = 0;
        for (int i = 0; i < N0; i++) mean += (pcm[0][i] + pcm[1][i]) * 0.5;
        mean /= Math.max(1, N0);
        for (int i = 0; i < N0; i++) { double d = (pcm[0][i] + pcm[1][i]) * 0.5 - mean; sq += d * d; }
        final double std = Math.sqrt(sq / Math.max(1, N0 - 1)) + 1e-8;
        final float fm = (float) mean, inv = (float) (1 / std);
        final boolean wide = N0 > 2 * border;
        final int off = wide ? border : 0, M = wide ? N0 + 2 * border : N0;
        int nSeg = 0;
        for (int s = 0; ; s += step) { nSeg++; if (s + L >= M) break; }
        final int fade = L / 10, P = Math.max(L, (T - 1) * hop), OL = (T - 1) * hop + n;
        final float scale = (float) (1 / Math.sqrt(n));
        final float[][] seg = new float[2][P];
        final float[] X = new float[4 * F * T];
        final float[] envl = new float[OL];
        // The spectrogram work is spread over a few threads (it used to run on one while the model sat idle). Each worker owns its buffers.
        final int W = Math.max(1, Math.min(4, Runtime.getRuntime().availableProcessors() / 2));
        final float[][] wre = new float[W][n], wim = new float[W][n], wola = new float[W][OL], wZr = new float[W][T * F], wZi = new float[W][T * F];
        final java.util.concurrent.ExecutorService pool = java.util.concurrent.Executors.newFixedThreadPool(W);
        for (int t = 0; t < T; t++) for (int i = 0; i < n; i++) envl[t * hop + i] += 1f;
        final float[][][] acc = new float[no][2][L];
        final float[] wsum = new float[L];
        final FloatBuffer inBuf = Accel.directFloats(X.length);
        final long[] dims = {1, 4, F, T};
        final ByteBuffer bb = ByteBuffer.allocate(L * 4).order(ByteOrder.LITTLE_ENDIAN);
        final OutputStream[] os = new OutputStream[no];
        try {
            for (int o = 0; o < no; o++) { os[o] = new BufferedOutputStream(new FileOutputStream(files[o]), 1 << 16); SpleeterNative.wavHeader(os[o], N0); }
            for (int k = 0; k < nSeg; k++) {
                final int start = k * step, len = Math.min(L, M - start);
                final boolean refl = len > L / 2, last = k == nSeg - 1;
                par(pool, 2, (c, wk) -> {
                    final float[] re = wre[wk], im = wim[wk];
                    final float[] sg = seg[c], src = pcm[c];
                    Arrays.fill(sg, 0f);
                    for (int i = 0; i < L; i++) {
                        int q = i < len ? i : refl ? reflect(i, len) : -1;
                        if (q < 0) continue;
                        int xi = start + q, j = wide ? reflect(xi - border, N0) : xi;
                        sg[i] = (src[j] - fm) * inv;
                    }
                    for (int t = 0; t < T; t++) {
                        int pos = t * hop - half;
                        for (int i = 0; i < n; i++) { re[i] = sg[reflect(pos + i, P)]; im[i] = 0f; }
                        SpleeterNative.fft(re, im, false);
                        int br = (2 * c) * F * T, bi = (2 * c + 1) * F * T;
                        for (int f = 0; f < F; f++) { X[br + f * T + t] = re[f] * scale; X[bi + f * T + t] = im[f] * scale; }
                    }
                });
                Accel.fill(inBuf, X);
                try (OrtSession.Result res = Accel.run(env, ss, inBuf, dims)) {
                    final FloatBuffer Y = ((OnnxTensor) res.get(0)).getFloatBuffer();
                    final boolean firstSeg = k == 0;
                    par(pool, no * 2, (oc, wk) -> {
                        final int o = oc >> 1, c = oc & 1;
                        final float[] re = wre[wk], im = wim[wk], ola = wola[wk], Zr = wZr[wk], Zi = wZi[wk];
                        Arrays.fill(ola, 0f);
                        Arrays.fill(Zr, 0f); Arrays.fill(Zi, 0f);
                        for (int s : rows[o]) {   // [F, T] planes read in order, stored frame-major
                            int br = 2 * (s * 2 + c) * F * T, bi = br + F * T;
                            for (int f = 0, q = 0; f < F; f++) for (int t = 0; t < T; t++, q++) { Zr[t * F + f] += Y.get(br + q); Zi[t * F + f] += Y.get(bi + q); }
                        }
                        for (int t = 0; t < T; t++) {
                            Arrays.fill(re, 0f); Arrays.fill(im, 0f);
                            System.arraycopy(Zr, t * F, re, 0, F); System.arraycopy(Zi, t * F, im, 0, F);
                            for (int f = 1; f < half; f++) { re[n - f] = re[f]; im[n - f] = -im[f]; }
                            im[0] = 0f; im[half] = 0f;
                            SpleeterNative.fft(re, im, true);
                            final float g = 1f / (n * scale);
                            for (int i = 0, p = t * hop; i < n; i++) ola[p + i] += re[i] * g;
                        }
                        final float[] a = acc[o][c];
                        for (int i = 0; i < len; i++) {
                            float w = 1f;
                            if (!firstSeg && i < fade) w = i / (float) (fade - 1);
                            if (!last && i >= L - fade) w = Math.min(w, (L - 1 - i) / (float) (fade - 1));
                            float e = envl[half + i];
                            a[i] += (e > 1e-8f ? ola[half + i] / e : 0f) * w;
                        }
                    });
                }
                for (int i = 0; i < len; i++) {
                    float w = 1f;
                    if (k > 0 && i < fade) w = i / (float) (fade - 1);
                    if (!last && i >= L - fade) w = Math.min(w, (L - 1 - i) / (float) (fade - 1));
                    wsum[i] += w;
                }
                final int done = last ? len : step;   // samples [start, start + upto) get no more segments
                final float sc = (float) std;
                for (int o = 0; o < no; o++) {
                    bb.clear();
                    for (int i = 0; i < done; i++) {
                        int oi = start + i - off;
                        if (oi < 0 || oi >= N0) continue;
                        float wt = wsum[i] > 0 ? wsum[i] : 1f;
                        SpleeterNative.putSample(bb, acc[o][0][i] / wt * sc);
                        SpleeterNative.putSample(bb, acc[o][1][i] / wt * sc);
                    }
                    os[o].write(bb.array(), 0, bb.position());
                    if (!last) for (int c = 0; c < 2; c++) { System.arraycopy(acc[o][c], step, acc[o][c], 0, L - step); Arrays.fill(acc[o][c], L - step, L, 0f); }
                }
                if (!last) { System.arraycopy(wsum, step, wsum, 0, L - step); Arrays.fill(wsum, L - step, L, 0f); }
                if (prog != null) prog.onProgress((k + 1) / (double) nSeg);
            }
        } finally {
            pool.shutdownNow();
            for (OutputStream o : os) if (o != null) { try { o.close(); } catch (Exception ignored) { } }
        }
    }

    // ---------- Sample-rate change (BandIt v2 is a 48 kHz model; the song is decoded at 44.1 kHz) ----------
    /** Rational resampler, rate a -> b: windowed sinc (Kaiser, beta 8.6, 24 zero crossings at the lower rate, cut at 97% of the
     *  lower Nyquist), one tap table per phase, each table summing to 1. Output n sits at input position n * M / L. */
    static final class Resampler {
        final int L, M, half, taps; final float[][] h;
        Resampler(int a, int b) {
            int g = gcd(a, b); L = b / g; M = a / g;
            double fc = 0.97 * Math.min(1.0, (double) L / M);
            half = (int) Math.ceil(24 / fc); taps = 2 * half;
            h = new float[L][taps];
            double i0b = bessel0(8.6);
            for (int p = 0; p < L; p++) {
                double sum = 0;
                double[] t = new double[taps];
                for (int j = 0; j < taps; j++) {
                    double d = (double) p / L + half - 1 - j;   // distance from the output point to input sample k0 - half + 1 + j
                    double x = fc * d, s = x == 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x);
                    double r = d / half, w = Math.abs(r) >= 1 ? 0 : bessel0(8.6 * Math.sqrt(1 - r * r)) / i0b;
                    t[j] = fc * s * w; sum += t[j];
                }
                for (int j = 0; j < taps; j++) h[p][j] = (float) (t[j] / sum);
            }
        }
        long outLen(long n) { return (n * L + M - 1) / M; }
        /** Output samples [n0, n1) from in, which holds input samples [i0, i0 + in.length) (zero outside). */
        void run(float[] in, long i0, float[] out, int o0, long n0, long n1) {
            for (long n = n0; n < n1; n++) {
                long k = n * M / L; int p = (int) (n * M % L);
                long first = k - half + 1;
                float[] c = h[p]; float acc = 0f;
                for (int j = 0; j < taps; j++) {
                    long q = first + j - i0;
                    if (q >= 0 && q < in.length) acc += in[(int) q] * c[j];
                }
                out[o0 + (int) (n - n0)] = acc;
            }
        }
        private static int gcd(int a, int b) { return b == 0 ? a : gcd(b, a % b); }
        private static double bessel0(double x) {
            double s = 1, t = 1;
            for (int k = 1; k < 50; k++) { t *= (x / (2 * k)) * (x / (2 * k)); s += t; if (t < 1e-12 * s) break; }
            return s;
        }
    }

    /** The whole song at another rate (both channels; four workers). */
    static SpleeterNative.Audio resample(SpleeterNative.Audio au, int from, int to) throws Exception {
        final Resampler r = new Resampler(from, to);
        final int n = (int) r.outLen(au.len);
        final SpleeterNative.Audio o = new SpleeterNative.Audio();
        o.ch = new float[2][n]; o.len = n;
        final int W = Math.max(1, Math.min(4, Runtime.getRuntime().availableProcessors() / 2)), P = 8;
        final float[][] src = {au.ch[0].length == au.len ? au.ch[0] : Arrays.copyOf(au.ch[0], au.len), au.ch[1].length == au.len ? au.ch[1] : Arrays.copyOf(au.ch[1], au.len)};
        final java.util.concurrent.ExecutorService pool = java.util.concurrent.Executors.newFixedThreadPool(W);
        try {
            par(pool, 2 * P, (cp, wk) -> {   // each channel in P parts
                int c = cp / P, part = cp % P;
                long a = (long) n * part / P, b = (long) n * (part + 1) / P;
                float[] tmp = new float[(int) (b - a)];
                r.run(src[c], 0, tmp, 0, a, b);
                System.arraycopy(tmp, 0, o.ch[c], (int) a, tmp.length);
            });
        } finally { pool.shutdown(); }
        return o;
    }

    /** A 16-bit stereo WAV written at rate from (StemNative.rofo's output, whose header says 44.1 kHz whatever it holds) read in
     *  blocks, changed to rate to, and written as a stem of exactly frames frames. */
    static void resampleWav(File in, File out, int from, int to, int frames) throws Exception {
        final Resampler r = new Resampler(from, to);
        final int B = 1 << 16;
        try (java.io.RandomAccessFile f = new java.io.RandomAccessFile(in, "r");
             OutputStream os = new BufferedOutputStream(new FileOutputStream(out), 1 << 16)) {
            final long dataOff = 44, nIn = (f.length() - dataOff) / 4;
            SpleeterNative.wavHeader(os, frames);
            final float[][] blk = new float[2][B];
            final ByteBuffer ob = ByteBuffer.allocate(B * 4).order(ByteOrder.LITTLE_ENDIAN);
            for (long n0 = 0; n0 < frames; n0 += B) {
                final long n1 = Math.min(frames, n0 + B);
                long i0 = Math.max(0, n0 * r.M / r.L - r.half + 1), i1 = Math.min(nIn, (n1 - 1) * r.M / r.L + r.half + 1);
                int cnt = (int) Math.max(0, i1 - i0);
                byte[] raw = new byte[cnt * 4];
                f.seek(dataOff + i0 * 4); f.readFully(raw);
                ByteBuffer bb = ByteBuffer.wrap(raw).order(ByteOrder.LITTLE_ENDIAN);
                float[][] x = new float[2][cnt];
                for (int i = 0; i < cnt; i++) { x[0][i] = bb.getShort() / 32768f; x[1][i] = bb.getShort() / 32768f; }
                for (int c = 0; c < 2; c++) r.run(x[c], i0, blk[c], 0, n0, n1);
                ob.clear();
                for (int i = 0; i < n1 - n0; i++) { SpleeterNative.putSample(ob, blk[0][i]); SpleeterNative.putSample(ob, blk[1][i]); }
                os.write(ob.array(), 0, ob.position());
            }
        }
    }

    // ---------- BS-RoFormer SW (6 stems; complex masks out; STFT/iSTFT and the mask multiply here) ----------
    // Music-Source-Separation-Training's BSRoformer as tools/npu/rofo_export.py rewrote it for the NPU. Per segment: STFT n 2048,
    // hop 512, Hann window, centered (reflect), no scaling; in [1, T, 4100] (frame, then freq * 2 stereo * 2 re/im), out
    // [1, 6, T, 4100] complex masks (bass, drums, other, vocals, guitar, piano). 5.9 s segments (512 frames; the 13 s the model
    // was trained on needs a 1.3 GB attention table) every half segment, linear fades over a tenth, reflected borders, DC bin zeroed.
    // rows[o] = masks summed into output o: r adds mask r, ~r subtracts it, MIX adds the spectrogram itself (mask 1), so a 1-stem
    // model's Instrumental is {MIX, ~0}. The same code runs the 1-stem RoFormers (BS karaoke, hop 512; Mel-Band, hop 441: 5.1 s segments).
    static final int RF_T = 512, RF_N = 2048, RF_H = 512, RF_F = 1025, RF_C = 4100;

    /** Radix-2 FFT of any power-of-two size (SpleeterNative.fft is fixed at 4096). Inverse is unscaled. */
    static final class Fft {
        final int n; final int[] rev; final float[] cos, sin;
        Fft(int n) {
            this.n = n; rev = new int[n]; cos = new float[n / 2]; sin = new float[n / 2];
            int bits = Integer.numberOfTrailingZeros(n);
            for (int i = 0; i < n; i++) rev[i] = Integer.reverse(i) >>> (32 - bits);
            for (int i = 0; i < n / 2; i++) { cos[i] = (float) Math.cos(2 * Math.PI * i / n); sin[i] = (float) Math.sin(2 * Math.PI * i / n); }
        }
        void run(float[] re, float[] im, boolean inverse) {
            for (int i = 0; i < n; i++) {
                int j = rev[i];
                if (j > i) { float t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
            }
            float sign = inverse ? 1f : -1f;
            for (int size = 2; size <= n; size <<= 1) {
                int half = size >> 1, step = n / size;
                for (int s = 0; s < n; s += size)
                    for (int k = 0, w = 0; k < half; k++, w += step) {
                        float wr = cos[w], wi = sign * sin[w];
                        int a = s + k, b = a + half;
                        float tr = re[b] * wr - im[b] * wi, ti = re[b] * wi + im[b] * wr;
                        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
                    }
            }
        }
    }

    static void rofo(OrtEnvironment env, Accel.Sess ss, SpleeterNative.Audio au, int[][] rows, File[] files,
                     SpleeterNative.Progress prog) throws Exception { rofo(env, ss, au, rows, files, prog, false, false); }

    /** less: pieces overlap by a tenth instead of a half (about 1.8x faster, seams still cross-faded over 0.6 s).
     *  pipe: the next piece's spectrogram is made on the CPU while the NPU runs this one. */
    static void rofo(OrtEnvironment env, Accel.Sess ss, SpleeterNative.Audio au, int[][] rows, File[] files,
                     SpleeterNative.Progress prog, boolean less, boolean pipe) throws Exception {
        rofo(env, ss, au, rows, files, prog, less, pipe, RF_H);
    }

    /** The piece length (frames) is the model file's own: ViperX's NPU file takes 256 (its 512-frame pieces needed more NPU memory
     *  than a session has), the CPU files 512. If the model moves to another file mid-split and that one wants another length,
     *  the split starts over at that length. */
    static void rofo(OrtEnvironment env, Accel.Sess ss, SpleeterNative.Audio au, int[][] rows, File[] files,
                     SpleeterNative.Progress prog, boolean less, boolean pipe, int hop) throws Exception {
        rofo(env, ss, null, au, rows, files, prog, less, pipe, hop);
    }

    /** heads != null: MVSep Mega in parts. ss is the shared trunk (spectrogram [1, T, 4100] -> band features [1, 62, T, 256]) and
     *  heads[h] gives instrument h's mask from those features ([1, 1, T, 4100]); mask h then plays the part of stem h, as the
     *  stems of a many-stem RoFormer do (rows). The trunk runs once per piece for all the heads. */
    static void rofo(OrtEnvironment env, Accel.Sess ss, Accel.Sess[] heads, SpleeterNative.Audio au, int[][] rows, File[] files,
                     SpleeterNative.Progress prog, boolean less, boolean pipe, int hop) throws Exception {
        rofoOut(env, ss, heads, au, rows, files, prog, less, pipe, hop, 0);
    }

    /** outHop (Speedworks "2x faster ViperX"): the model runs on STFT steps of hop, a whole multiple of its own step outHop; its
     *  masks are then smoothed back to steps of outHop (linear in time) and applied to the song's own STFT at outHop, so the stems
     *  are rebuilt from the finer spectrogram. 0: masks applied at hop, as always. */
    static void rofoOut(OrtEnvironment env, Accel.Sess ss, Accel.Sess[] heads, SpleeterNative.Audio au, int[][] rows, File[] files,
                        SpleeterNative.Progress prog, boolean less, boolean pipe, int hop, int outHop) throws Exception {
        final int T = ss.dim(1, RF_T);
        try { rofo(env, ss, heads, au, rows, files, prog, less, pipe, hop, T, outHop); }
        catch (Exception e) {
            final int T2 = ss.dim(1, RF_T);
            if (T2 == T) throw e;
            rofo(env, ss, heads, au, rows, files, prog, less, pipe, hop, T2, outHop);
        }
    }

    static void rofo(OrtEnvironment env, Accel.Sess ss, Accel.Sess[] heads, SpleeterNative.Audio au, int[][] rows, File[] files,
                     SpleeterNative.Progress prog, boolean less, boolean pipe, int hop, int T) throws Exception {
        rofo(env, ss, heads, au, rows, files, prog, less, pipe, hop, T, 0);
    }

    static void rofo(OrtEnvironment env, Accel.Sess ss, Accel.Sess[] heads, SpleeterNative.Audio au, int[][] rows, File[] files,
                     SpleeterNative.Progress prog, boolean less, boolean pipe, int hop, int T, int outHop) throws Exception {
        final int n = RF_N, F = RF_F, C = RF_C, half = n >> 1;
        final int L = (T - 1) * hop;
        final int N0 = au.len, no = files.length, step = less ? L * 9 / 10 : L / 2, border = L - step;
        final float[][] pcm = au.ch;
        final boolean wide = N0 > 2 * border;
        final int off = wide ? border : 0, M = wide ? N0 + 2 * border : N0;
        int nSeg = 0;
        for (int s = 0; ; s += step) { nSeg++; if (s + L >= M) break; }
        final int fade = L / 10, OL = (T - 1) * hop + n;
        final Fft fft = new Fft(n);
        final float[] win = new float[n];
        for (int i = 0; i < n; i++) win[i] = (float) (0.5 - 0.5 * Math.cos(2 * Math.PI * i / n));   // torch.hann_window (periodic)
        final float[] envl = new float[OL];
        for (int t = 0; t < T; t++) for (int i = 0; i < n; i++) envl[t * hop + i] += win[i] * win[i];
        // outHop: the finer step the stems are rebuilt at (R = hop / outHop finer frames per model frame; 1 = off)
        final int R = outHop > 0 && outHop < hop && hop % outHop == 0 ? hop / outHop : 1, hn = hop / R, Tn = (T - 1) * R + 1;
        final float[] envN = R > 1 ? new float[OL] : null;
        if (R > 1) for (int t = 0; t < Tn; t++) for (int i = 0; i < n; i++) envN[t * hn + i] += win[i] * win[i];
        final float[][] segN = R > 1 ? new float[2][L] : null;
        final float[] XN = R > 1 ? new float[Tn * C] : null;   // the song's STFT at the finer step, for the piece whose maths run
        final float[][] seg = new float[2][L];
        // pipe: three spectrogram slots (piece k's audio maths, the NPU on k + 1 and the spectrogram of k + 2 can all be under way)
        final float[][] XX = pipe ? new float[][] {new float[T * C], new float[T * C], new float[T * C]} : new float[][] {new float[T * C]};
        final int NX = XX.length;
        final int W = Math.max(1, Math.min(4, Runtime.getRuntime().availableProcessors() / 2));
        final float[][] wre = new float[W][n], wim = new float[W][n], wola = new float[W][OL], wZr = new float[W][Math.max(T, Tn) * F], wZi = new float[W][Math.max(T, Tn) * F];
        final float[][] sre = pipe ? new float[W][n] : wre, sim = pipe ? new float[W][n] : wim;   // the spectrogram's own scratch: it can run beside the audio maths
        final java.util.concurrent.ExecutorService pool = java.util.concurrent.Executors.newFixedThreadPool(W);
        final java.util.concurrent.ExecutorService pre = pipe ? java.util.concurrent.Executors.newSingleThreadExecutor() : null;
        // pipe: piece k's audio maths (masks, inverse STFT, cross-fades, writing) run on their own thread while the NPU runs piece
        // k + 1; the pieces' maths still run one after another, in order, so the output is the same as before, byte for byte.
        final java.util.concurrent.ExecutorService postEx = pipe ? java.util.concurrent.Executors.newSingleThreadExecutor() : null;
        final int fM = M;
        // Spectrogram of piece k into Xk (reads the audio only, so it can run while the NPU works on the piece before).
        final Job stft = (k, buf) -> {
            final float[] Xk = XX[buf];
            final int start = k * step, len = Math.min(L, fM - start);
            final boolean refl = len > L / 2;
            par(pool, 2, (c, wk) -> {
                final float[] re = sre[wk], im = sim[wk];
                final float[] sg = seg[c], src = pcm[c];
                Arrays.fill(sg, 0f);
                for (int i = 0; i < L; i++) {
                    int q = i < len ? i : refl ? reflect(i, len) : -1;
                    if (q < 0) continue;
                    int xi = start + q, j = wide ? reflect(xi - border, N0) : xi;
                    sg[i] = src[j];
                }
                for (int t = 0; t < T; t++) {
                    int pos = t * hop - half;
                    for (int i = 0; i < n; i++) { re[i] = sg[reflect(pos + i, L)] * win[i]; im[i] = 0f; }
                    fft.run(re, im, false);
                    for (int f = 0, b = t * C + c * 2; f < F; f++, b += 4) { Xk[b] = re[f]; Xk[b + 1] = im[f]; }
                }
            });
        };
        final float[][][] acc = new float[no][2][L];
        final float[] wsum = new float[L];
        final float[][] Ya = new float[pipe ? 2 : 1][];   // this piece's masks, copied out of the model's output (two with pipe: k's maths read one while k + 1 fills the other)
        java.util.concurrent.Future<?> post = null;      // pipe: the audio maths of the piece before, still running
        final FloatBuffer inBuf = Accel.directFloats(T * C);
        final long[] dims = {1, T, C};
        final FloatBuffer[] featBuf = new FloatBuffer[1];   // Mega: the trunk's band features, handed to every head
        long[] featDims = null;
        final ByteBuffer bb = ByteBuffer.allocate(L * 4).order(ByteOrder.LITTLE_ENDIAN);
        final OutputStream[] os = new OutputStream[no];
        try {
            for (int o = 0; o < no; o++) { os[o] = new BufferedOutputStream(new FileOutputStream(files[o]), 1 << 16); SpleeterNative.wavHeader(os[o], N0); }
            for (int k = 0; k < nSeg; k++) {
                final int start = k * step, len = Math.min(L, M - start);
                final boolean last = k == nSeg - 1;
                final int cur = k % NX;
                final float[] X = XX[cur];
                if (k == 0 || !pipe) stft.run(k, cur);
                java.util.concurrent.Future<?> next = null;
                if (pipe && !last) { final int kk = k + 1; next = pre.submit(() -> { stft.run(kk, kk % NX); return null; }); }
                Accel.fill(inBuf, X);
                try (OrtSession.Result res = Accel.run(env, ss, inBuf, dims)) {
                    final OnnxTensor out0 = (OnnxTensor) res.get(0);
                    final FloatBuffer Yb = out0.getFloatBuffer();
                    // the masks into a plain array once per piece (one bulk copy): reading a direct buffer value by value in the
                    // loop below is slow on Android
                    final int yn = heads == null ? Yb.limit() : heads.length * T * C, yi = k % Ya.length;
                    if (Ya[yi] == null || Ya[yi].length < yn) Ya[yi] = new float[yn];
                    final float[] Y = Ya[yi];
                    if (heads == null) { FloatBuffer d = Yb.duplicate(); d.position(0); d.get(Y, 0, yn); }
                    else {                          // Mega: the trunk's features through each instrument's head, masks side by side
                        if (featDims == null) {
                            featDims = out0.getInfo().getShape();
                            featBuf[0] = Accel.directFloats(Yb.limit());
                        }
                        { FloatBuffer d = Yb.duplicate(); d.position(0); featBuf[0].clear(); featBuf[0].put(d); featBuf[0].flip(); }
                        for (int h = 0; h < heads.length; h++) {
                            featBuf[0].position(0);
                            try (OrtSession.Result hr = Accel.run(env, heads[h], featBuf[0], featDims)) {
                                FloatBuffer d = ((OnnxTensor) hr.get(0)).getFloatBuffer().duplicate(); d.position(0);
                                d.get(Y, h * T * C, T * C);
                            }
                        }
                    }
                    final boolean firstSeg = k == 0;
                    final int fStart = start, fLen = len; final boolean fLast = last;
                    final java.util.concurrent.Callable<Void> maths = () -> {
                        if (R > 1) par(pool, 2, (c, wk) -> {   // the song's own STFT at the finer step, read as the model's spectrogram is
                            final float[] re = wre[wk], im = wim[wk], sg = segN[c], src = pcm[c];
                            final boolean refl = fLen > L / 2;
                            Arrays.fill(sg, 0f);
                            for (int i = 0; i < L; i++) {
                                int q = i < fLen ? i : refl ? reflect(i, fLen) : -1;
                                if (q < 0) continue;
                                int xi = fStart + q, j = wide ? reflect(xi - border, N0) : xi;
                                sg[i] = src[j];
                            }
                            for (int t = 0; t < Tn; t++) {
                                int pos = t * hn - half;
                                for (int i = 0; i < n; i++) { re[i] = sg[reflect(pos + i, L)] * win[i]; im[i] = 0f; }
                                fft.run(re, im, false);
                                for (int f = 0, b = t * C + c * 2; f < F; f++, b += 4) { XN[b] = re[f]; XN[b + 1] = im[f]; }
                            }
                        });
                        par(pool, no * 2, (oc, wk) -> {
                            final int o = oc >> 1, c = oc & 1;
                            final float[] re = wre[wk], im = wim[wk], ola = wola[wk], Zr = wZr[wk], Zi = wZi[wk];
                            Arrays.fill(ola, 0f);
                            Arrays.fill(Zr, 0f); Arrays.fill(Zi, 0f);
                            if (R > 1) {              // masks smoothed to the finer step, on the song's own finer STFT
                                for (int s : rows[o]) {
                                    if (s == MIX) {
                                        for (int t = 0; t < Tn; t++) for (int f = 1; f < F; f++) { int b = t * C + (f * 2 + c) * 2; Zr[t * F + f] += XN[b]; Zi[t * F + f] += XN[b + 1]; }
                                        continue;
                                    }
                                    final float sg = s < 0 ? -1f : 1f;
                                    final int base = (s < 0 ? ~s : s) * T * C;
                                    for (int t = 0; t < Tn; t++) {
                                        final int q = t / R, q1 = Math.min(q + 1, T - 1);
                                        final float w1 = (t % R) / (float) R, w0 = 1f - w1;
                                        for (int f = 1; f < F; f++) {
                                            int b = t * C + (f * 2 + c) * 2, k0 = base + q * C + (f * 2 + c) * 2, k1 = base + q1 * C + (f * 2 + c) * 2;
                                            float xr = XN[b], xi = XN[b + 1];
                                            float mr = sg * (Y[k0] * w0 + Y[k1] * w1), mi = sg * (Y[k0 + 1] * w0 + Y[k1 + 1] * w1);
                                            Zr[t * F + f] += xr * mr - xi * mi; Zi[t * F + f] += xr * mi + xi * mr;
                                        }
                                    }
                                }
                                for (int t = 0; t < Tn; t++) {
                                    Arrays.fill(re, 0f); Arrays.fill(im, 0f);
                                    System.arraycopy(Zr, t * F, re, 0, F); System.arraycopy(Zi, t * F, im, 0, F);
                                    for (int f = 1; f < half; f++) { re[n - f] = re[f]; im[n - f] = -im[f]; }
                                    im[0] = 0f; im[half] = 0f;
                                    fft.run(re, im, true);
                                    for (int i = 0, p = t * hn; i < n; i++) ola[p + i] += re[i] / n * win[i];
                                }
                                final float[] a = acc[o][c];
                                for (int i = 0; i < fLen; i++) {
                                    float w = 1f;
                                    if (!firstSeg && i < fade) w = i / (float) (fade - 1);
                                    if (!fLast && i >= L - fade) w = Math.min(w, (L - 1 - i) / (float) (fade - 1));
                                    float e = envN[half + i];
                                    a[i] += (e > 1e-8f ? ola[half + i] / e : 0f) * w;
                                }
                                return;
                            }
                            for (int s : rows[o]) {   // spectrogram x complex mask, summed over the stems of this output
                                if (s == MIX) {       // the spectrogram itself
                                    for (int t = 0; t < T; t++) for (int f = 1; f < F; f++) { int b = t * C + (f * 2 + c) * 2; Zr[t * F + f] += X[b]; Zi[t * F + f] += X[b + 1]; }
                                    continue;
                                }
                                final float sg = s < 0 ? -1f : 1f;
                                final int base = (s < 0 ? ~s : s) * T * C;
                                for (int t = 0; t < T; t++) for (int f = 1; f < F; f++) {   // f = 0: DC bin zeroed
                                    int b = t * C + (f * 2 + c) * 2;
                                    float xr = X[b], xi = X[b + 1], mr = sg * Y[base + b], mi = sg * Y[base + b + 1];
                                    Zr[t * F + f] += xr * mr - xi * mi; Zi[t * F + f] += xr * mi + xi * mr;
                                }
                            }
                            for (int t = 0; t < T; t++) {
                                Arrays.fill(re, 0f); Arrays.fill(im, 0f);
                                System.arraycopy(Zr, t * F, re, 0, F); System.arraycopy(Zi, t * F, im, 0, F);
                                for (int f = 1; f < half; f++) { re[n - f] = re[f]; im[n - f] = -im[f]; }
                                im[0] = 0f; im[half] = 0f;
                                fft.run(re, im, true);
                                for (int i = 0, p = t * hop; i < n; i++) ola[p + i] += re[i] / n * win[i];
                            }
                            final float[] a = acc[o][c];
                            for (int i = 0; i < fLen; i++) {
                                float w = 1f;
                                if (!firstSeg && i < fade) w = i / (float) (fade - 1);
                                if (!fLast && i >= L - fade) w = Math.min(w, (L - 1 - i) / (float) (fade - 1));
                                float e = envl[half + i];
                                a[i] += (e > 1e-8f ? ola[half + i] / e : 0f) * w;
                            }
                        });
                        for (int i = 0; i < fLen; i++) {
                            float w = 1f;
                            if (!firstSeg && i < fade) w = i / (float) (fade - 1);
                            if (!fLast && i >= L - fade) w = Math.min(w, (L - 1 - i) / (float) (fade - 1));
                            wsum[i] += w;
                        }
                        final int upto = fLast ? fLen : step;   // samples [start, start + upto) get no more segments
                        for (int o = 0; o < no; o++) {
                            bb.clear();
                            for (int i = 0; i < upto; i++) {
                                int oi = fStart + i - off;
                                if (oi < 0 || oi >= N0) continue;
                                float wt = wsum[i] > 0 ? wsum[i] : 1f;
                                SpleeterNative.putSample(bb, acc[o][0][i] / wt);
                                SpleeterNative.putSample(bb, acc[o][1][i] / wt);
                            }
                            os[o].write(bb.array(), 0, bb.position());
                            if (!fLast) for (int c = 0; c < 2; c++) { System.arraycopy(acc[o][c], step, acc[o][c], 0, L - step); Arrays.fill(acc[o][c], L - step, L, 0f); }
                        }
                        if (!fLast) { System.arraycopy(wsum, step, wsum, 0, L - step); Arrays.fill(wsum, L - step, L, 0f); }
                        return null;
                    };
                    // the piece before's maths (they ran while the NPU worked on this one); progress (and the heat pause) stays
                    // on this thread, with the NPU idle, as before
                    if (post != null) { done(post); post = null; if (prog != null) prog.onProgress(k / (double) nSeg); }
                    if (next != null) done(next);   // the next piece's spectrogram, made while the NPU ran
                    if (postEx != null) post = postEx.submit(maths);
                    else { maths.call(); if (prog != null) prog.onProgress((k + 1) / (double) nSeg); }
                }
            }
            if (post != null) { done(post); post = null; if (prog != null) prog.onProgress(1.0); }   // the last piece's maths
        } finally {
            if (post != null) { try { post.get(); } catch (Throwable ignored) { } }   // failed partway: let the piece's maths finish before the files close
            if (postEx != null) postEx.shutdownNow();
            if (pre != null) pre.shutdownNow();
            pool.shutdownNow();
            for (OutputStream o : os) if (o != null) { try { o.close(); } catch (Exception ignored) { } }
        }
    }

    // ---------- UVR VR architecture (v5.1 multi-band models: De-Echo, DeEcho-DeReverb, BVE) ----------
    // The ONNX file is UVR's predict_mask: magnitudes [1, 2, bins + 1, window] scaled by the song's peak -> mask [1, 2, bins + 1,
    // window - 2 * offset]. Around it, UVR's band pipeline: the song resampled to each band's rate (whole-number factors only),
    // an STFT per band, the bands' crops stacked into one spectrogram, a low-pass at the top; after the mask each band is cut back
    // out, filtered with linear fades, inverted and resampled up, and the bands are added. Above the top band (about 17.5 kHz) the
    // models give nothing, so the stem that is not synthesized gets it (it is the input minus the synthesized one).
    static final class VrBand { int sr, hl, nfft, cropStart, cropStop, hpfStart, hpfStop, lpfStart, lpfStop; boolean stereoN; }
    static final class VrCfg { VrBand[] b; int bins, preStart, preStop, offset, window; }

    private static double besselI0(double x) {
        double s = 1, t = 1;
        for (int k = 1; k < 60; k++) { t *= (x / (2 * k)) * (x / (2 * k)); s += t; if (t < 1e-16 * s) break; }
        return s;
    }

    /** Low-pass for whole-number resampling by q: Kaiser-windowed sinc (beta 8), 24 * q taps each side, gain 1. */
    static double[] vrFir(int q) {
        final int half = 24 * q, m = 2 * half + 1;
        final double[] h = new double[m];
        double sum = 0;
        for (int i = 0; i < m; i++) {
            double xx = (i - half) / (double) q, sinc = xx == 0 ? 1 : Math.sin(Math.PI * xx) / (Math.PI * xx);
            double r = 2.0 * i / (m - 1) - 1;
            h[i] = sinc * besselI0(8.0 * Math.sqrt(Math.max(0, 1 - r * r))) / besselI0(8.0);
            sum += h[i];
        }
        for (int i = 0; i < m; i++) h[i] /= sum;
        return h;
    }

    static float[] vrDown(float[] x, int q) {
        if (q == 1) return x;
        final double[] h = vrFir(q); final int H = (h.length - 1) / 2, n = x.length, no = (n + q - 1) / q;
        final float[] y = new float[no];
        for (int o = 0; o < no; o++) {
            final int i = o * q; double acc = 0;
            for (int k = 0; k < h.length; k++) { int j = i + H - k; if (j >= 0 && j < n) acc += h[k] * x[j]; }
            y[o] = (float) acc;
        }
        return y;
    }

    static float[] vrUp(float[] x, int q) {
        if (q == 1) return x;
        final double[] h = vrFir(q); final int H = (h.length - 1) / 2, n = x.length * q;
        final float[] y = new float[n];
        for (int i = 0; i < n; i++) {
            double acc = 0;
            int k0 = (i + H) % q;                                       // only every q-th tap meets a non-zero input sample
            for (int k = k0; k < h.length; k += q) { int j = i + H - k; if (j >= 0 && j < n) acc += h[k] * x[j / q]; }
            y[i] = (float) (acc * q);
        }
        return y;
    }

    /** librosa.stft(center=True, reflect padding), periodic Hann: re/im [F][T], T = 1 + len / hl. */
    static float[][][] vrStft(float[] x, int n, int hl) {
        final int len = x.length, T = 1 + len / hl, F = n / 2 + 1;
        final MixedFft fft = new MixedFft(n);
        final double[] re = new double[n], im = new double[n], w = new double[n];
        for (int i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / n);
        final float[][] R = new float[F][T], I = new float[F][T];
        for (int t = 0; t < T; t++) {
            for (int i = 0; i < n; i++) {
                int q = t * hl + i - n / 2;
                if (q < 0) q = -q; if (q >= len) q = 2 * (len - 1) - q; if (q < 0) q = 0;
                re[i] = x[q] * w[i]; im[i] = 0;
            }
            fft.run(re, im);
            for (int f = 0; f < F; f++) { R[f][t] = (float) re[f]; I[f][t] = (float) im[f]; }
        }
        return new float[][][] {R, I};
    }

    /** librosa.istft (center=True), length (T - 1) * hl. */
    static float[] vrIstft(float[][] R, float[][] I, int n, int hl, int T) {
        final int F = n / 2 + 1, L = (T - 1) * hl;
        final MixedFft fft = new MixedFft(n);
        final double[] re = new double[n], im = new double[n], w = new double[n];
        for (int i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / n);
        final double[] y = new double[L], e = new double[L];
        for (int t = 0; t < T; t++) {
            for (int f = 0; f < F; f++) { re[f] = R[f][t]; im[f] = -I[f][t]; }       // conj(X), then fft, then conj: ifft
            im[0] = 0; im[F - 1] = 0;                                              // irfft drops the imaginary DC and Nyquist parts
            for (int f = 1; f < F - 1; f++) { re[n - f] = re[f]; im[n - f] = -im[f]; }
            fft.run(re, im);
            for (int i = 0; i < n; i++) {
                int j = t * hl + i - n / 2;
                if (j >= 0 && j < L) { y[j] += re[i] / n * w[i]; e[j] += w[i] * w[i]; }
            }
        }
        final float[] out = new float[L];
        for (int j = 0; j < L; j++) out[j] = (float) (y[j] / Math.max(e[j], 1e-11));
        return out;
    }

    private static double[] vrLp(int nb, int a, int b) {
        final double[] m = new double[nb];
        for (int i = 0; i < nb; i++) m[i] = i < a - 1 ? 1 : i <= b - 1 ? (b - a == 0 ? 1 : 1 - (i - (a - 1)) / (double) (b - a)) : 0;
        return m;
    }

    private static double[] vrHp(int nb, int a, int b) {    // b = hpf_stop - 1
        final double[] m = new double[nb];
        for (int i = 0; i < nb; i++) m[i] = i <= b ? 0 : i <= a + 1 ? (a - b == 0 ? 1 : (i - (b + 1)) / (double) (a - b)) : 1;
        return m;
    }

    /** The stacked spectrogram of one stretch of audio: [0] re, [1] im, each [2][bins + 1][l]. */
    static float[][][][] vrAnalyse(float[][] seg, VrCfg c) {
        final int nb = c.b.length, NB = c.bins + 1;
        final float[][][] waves = new float[nb][][];
        final float[][][][] sR = new float[nb][2][][], sI = new float[nb][2][][];
        waves[nb - 1] = seg;
        int l = Integer.MAX_VALUE;
        for (int d = nb - 1; d >= 0; d--) {
            if (d < nb - 1) { int q = c.b[d + 1].sr / c.b[d].sr; waves[d] = new float[][] {vrDown(waves[d + 1][0], q), vrDown(waves[d + 1][1], q)}; }
            float[][] w = waves[d];
            if (c.b[d].stereoN) {
                final int n = w[0].length; float[][] v = new float[2][n];
                for (int i = 0; i < n; i++) { v[0][i] = (w[0][i] + w[1][i] * .25f) / .9375f; v[1][i] = (w[1][i] + w[0][i] * .25f) / .9375f; }
                w = v;
            }
            for (int ch = 0; ch < 2; ch++) { float[][][] s = vrStft(w[ch], c.b[d].nfft, c.b[d].hl); sR[d][ch] = s[0]; sI[d][ch] = s[1]; }
            l = Math.min(l, sR[d][0][0].length);
        }
        final double[] pre = vrLp(NB, c.preStart, c.preStop);
        final float[][][] R = new float[2][NB][l], I = new float[2][NB][l];
        int off = 0;
        for (int d = 0; d < nb; d++) {
            final int h = c.b[d].cropStop - c.b[d].cropStart;
            for (int ch = 0; ch < 2; ch++) for (int k = 0; k < h; k++) {
                final float g = (float) pre[off + k];
                for (int t = 0; t < l; t++) { R[ch][off + k][t] = sR[d][ch][c.b[d].cropStart + k][t] * g; I[ch][off + k][t] = sI[d][ch][c.b[d].cropStart + k][t] * g; }
            }
            off += h;
        }
        return new float[][][][] {R, I};
    }

    /** Back to audio at the top band's rate: [2][(l - 1) * hl of the top band]. */
    static float[][] vrSynth(float[][][] R, float[][][] I, VrCfg c) {
        final int nb = c.b.length, l = R[0][0].length;
        float[][] wave = null;
        int off = 0;
        for (int d = 0; d < nb; d++) {
            final VrBand b = c.b[d]; final int F = b.nfft / 2 + 1, h = b.cropStop - b.cropStart;
            final double[] g = new double[F]; Arrays.fill(g, 1);
            if (d == nb - 1) { double[] hp = vrHp(F, b.hpfStart, b.hpfStop - 1); for (int f = 0; f < F; f++) g[f] *= hp[f]; }
            else if (d == 0) { double[] lp = vrLp(F, b.lpfStart, b.lpfStop); for (int f = 0; f < F; f++) g[f] *= lp[f]; }
            else { double[] hp = vrHp(F, b.hpfStart, b.hpfStop - 1), lp = vrLp(F, b.lpfStart, b.lpfStop); for (int f = 0; f < F; f++) g[f] *= hp[f] * lp[f]; }
            final float[][] w = new float[2][];
            for (int ch = 0; ch < 2; ch++) {
                final float[][] sr = new float[F][l], si = new float[F][l];
                for (int k = 0; k < h; k++) {
                    final int f = b.cropStart + k; final float gg = (float) g[f];
                    if (gg == 0f) continue;
                    for (int t = 0; t < l; t++) { sr[f][t] = R[ch][off + k][t] * gg; si[f][t] = I[ch][off + k][t] * gg; }
                }
                w[ch] = vrIstft(sr, si, b.nfft, b.hl, l);
            }
            if (b.stereoN) {
                final int n = w[0].length;
                for (int i = 0; i < n; i++) { float a = w[0][i], bb2 = w[1][i]; w[0][i] = a - bb2 * .25f; w[1][i] = bb2 - a * .25f; }
            }
            off += h;
            if (d == nb - 1) { for (int ch = 0; ch < 2; ch++) for (int i = 0; i < w[ch].length; i++) wave[ch][i] += w[ch][i]; }
            else {
                if (d > 0) for (int ch = 0; ch < 2; ch++) for (int i = 0; i < w[ch].length; i++) w[ch][i] += wave[ch][i];
                final int q = c.b[d + 1].sr / b.sr;
                wave = new float[][] {vrUp(w[0], q), vrUp(w[1], q)};
            }
        }
        return wave;
    }

    /** UVR VR model. invert = false: outS gets the masked spectrogram (the model's primary stem), outO = the input minus it;
     *  invert = true: outS gets (1 - mask) (the model's other stem), outO = the input minus that. Either file may be null.
     *  30 s pieces with 2 s cross-fades; the magnitudes are scaled by the whole song's peak, as UVR does. */
    static void vr(OrtEnvironment env, Accel.Sess ss, SpleeterNative.Audio au, VrCfg c, boolean invert, File outS, File outO,
                   SpleeterNative.Progress prog) throws Exception {
        final int SEG = 30 * 44100, overlap = 2 * 44100, stride = SEG - overlap, len = au.len, NB = c.bins + 1;
        final int W = c.window, off = c.offset, roi = W - 2 * off;
        final int nChunks = Math.max(1, (int) Math.ceil(Math.max(0, len - overlap) / (double) stride));
        double peak = 0;                                                 // first pass: the song's peak magnitude
        for (int ci = 0; ci < nChunks; ci++) {
            final int start = ci * stride, cl = Math.min(start + SEG, len) - start;
            final float[][] seg = {Arrays.copyOfRange(au.ch[0], start, start + cl), Arrays.copyOfRange(au.ch[1], start, start + cl)};
            final float[][][][] sp = vrAnalyse(seg, c);
            for (int ch = 0; ch < 2; ch++) for (int f = 0; f < NB; f++) for (int t = 0; t < sp[0][ch][f].length; t++)
                peak = Math.max(peak, Math.hypot(sp[0][ch][f][t], sp[1][ch][f][t]));
            if (prog != null) prog.onProgress(0.1 * (ci + 1) / nChunks);
        }
        final float sc = (float) (peak > 0 ? 1 / peak : 1);
        final float[][] accS = new float[2][SEG], accO = new float[2][SEG];
        final float[] weight = new float[SEG], wt = new float[SEG];
        final ByteBuffer bb = ByteBuffer.allocate(SEG * 8).order(ByteOrder.LITTLE_ENDIAN);
        final OrtSession sess = ss.s;
        final String in0 = sess.getInputNames().iterator().next();
        final float[] X = new float[2 * NB * W];
        OutputStream oS = null, oO = null;
        try {
            if (outS != null) { oS = new BufferedOutputStream(new FileOutputStream(outS), 1 << 16); SpleeterNative.wavHeader(oS, len); }
            if (outO != null) { oO = new BufferedOutputStream(new FileOutputStream(outO), 1 << 16); SpleeterNative.wavHeader(oO, len); }
            for (int ci = 0; ci < nChunks; ci++) {
                final int start = ci * stride, end = Math.min(start + SEG, len), cl = end - start;
                final boolean last = ci == nChunks - 1;
                final float[][] seg = {Arrays.copyOfRange(au.ch[0], start, end), Arrays.copyOfRange(au.ch[1], start, end)};
                final float[][][][] sp = vrAnalyse(seg, c);
                final float[][][] R = sp[0], I = sp[1];
                final int l = R[0][0].length, pr = roi - l % roi + off, nWin = (off + l + pr - 2 * off) / roi;
                final float[][][] mask = new float[2][NB][l];
                for (int wi = 0; wi < nWin; wi++) {
                    Arrays.fill(X, 0f);
                    for (int ch = 0; ch < 2; ch++) for (int f = 0; f < NB; f++) for (int k = 0; k < W; k++) {
                        final int t = wi * roi + k - off;                      // frame in the unpadded spectrogram
                        if (t >= 0 && t < l) X[(ch * NB + f) * W + k] = (float) Math.hypot(R[ch][f][t], I[ch][f][t]) * sc;
                    }
                    try (OnnxTensor tx = OnnxTensor.createTensor(env, FloatBuffer.wrap(X), new long[] {1, 2, NB, W});
                         OrtSession.Result res = sess.run(java.util.Collections.singletonMap(in0, tx))) {
                        final FloatBuffer M = ((OnnxTensor) res.get(0)).getFloatBuffer();
                        for (int ch = 0; ch < 2; ch++) for (int f = 0; f < NB; f++) for (int k = 0; k < roi; k++) {
                            final int t = wi * roi + k;
                            if (t < l) mask[ch][f][t] = M.get((ch * NB + f) * roi + k);
                        }
                    }
                    if (prog != null) prog.onProgress(0.1 + 0.9 * (ci + (wi + 1) / (double) (nWin + 1)) / nChunks);
                }
                for (int ch = 0; ch < 2; ch++) for (int f = 0; f < NB; f++) for (int t = 0; t < l; t++) {
                    final float m = invert ? 1f - mask[ch][f][t] : mask[ch][f][t];
                    R[ch][f][t] *= m; I[ch][f][t] *= m;
                }
                final float[][] y = vrSynth(R, I, c);
                for (int j = 0; j < cl; j++) {
                    float gg = 1f;
                    if (ci > 0 && j < overlap) gg = j / (float) (overlap - 1);
                    if (end < len && j >= SEG - overlap) gg = Math.min(gg, (SEG - 1 - j) / (float) (overlap - 1));
                    wt[j] = gg; weight[j] += gg;
                }
                for (int ch = 0; ch < 2; ch++) for (int j = 0; j < cl; j++) {
                    final float v = j < y[ch].length ? y[ch][j] : 0f;
                    accS[ch][j] += v * wt[j]; accO[ch][j] += (seg[ch][j] - v) * wt[j];
                }
                final int nn = last ? cl : stride;
                for (int o = 0; o < 2; o++) {
                    final OutputStream os = o == 0 ? oS : oO; final float[][] a = o == 0 ? accS : accO;
                    if (os == null) continue;
                    bb.clear();
                    for (int j = 0; j < nn; j++) {
                        final float w = Math.max(weight[j], 1e-8f);
                        SpleeterNative.putSample(bb, a[0][j] / w); SpleeterNative.putSample(bb, a[1][j] / w);
                    }
                    os.write(bb.array(), 0, bb.position());
                }
                if (!last) {
                    for (float[][] a : new float[][][] {accS, accO}) for (int ch = 0; ch < 2; ch++) { System.arraycopy(a[ch], stride, a[ch], 0, SEG - stride); Arrays.fill(a[ch], SEG - stride, SEG, 0f); }
                    System.arraycopy(weight, stride, weight, 0, SEG - stride); Arrays.fill(weight, SEG - stride, SEG, 0f);
                }
            }
        } finally {
            if (oS != null) try { oS.close(); } catch (Exception ignored) { }
            if (oO != null) try { oO.close(); } catch (Exception ignored) { }
        }
    }

    // ---------- DrumSep (HDemucs fine-tune: a drum track into kick, snare, cymbals, toms) ----------
    // The ONNX file (10 s window) leaves Demucs' STFT outside: in mix [1, 2, 441000] and mag [1, 4, 2048, 431] (Demucs' _spec:
    // n_fft 4096, hop 1024, "normalized", the signal reflect-padded so frame t is centred on sample t * 1024 + 512, channels
    // L re, L im, R re, R im, no Nyquist bin); out freq_out [1, 4, 4, 2048, 431] (the same layout per stem) and time_out
    // [1, 4, 2, 441000]. Each stem = inverse STFT of its freq_out (Demucs' _ispec) + its time_out.
    static final int DS_W = 441000, DS_N = 4096, DS_H = 1024, DS_F = 2048, DS_T = 431;

    /** rows[o] = stems (0 kick, 1 snare, 2 cymbals, 3 toms) summed into output o. 25% overlap with linear cross-fades, as Demucs. */
    static void drumsep(OrtEnvironment env, Accel.Sess ss, SpleeterNative.Audio au, int[][] rows, File[] files,
                        SpleeterNative.Progress prog) throws Exception {
        final int W = DS_W, n = DS_N, H = DS_H, F = DS_F, T = DS_T, overlap = W >> 2, stride = W - overlap, pad = H / 2 * 3;
        final int len = au.len, no = files.length, nChunks = Math.max(1, (int) Math.ceil(Math.max(0, len - overlap) / (double) stride));
        final float sc = (float) (1.0 / Math.sqrt(n));                 // torch.stft(normalized=True) and its inverse
        final Fft fft = new Fft(n);
        final float[] win = new float[n];
        for (int i = 0; i < n; i++) win[i] = (float) (0.5 - 0.5 * Math.cos(2 * Math.PI * i / n));   // torch.hann_window (periodic)
        // iSTFT window-square sum at output sample j: _ispec adds two empty frames at each end, so frames t' = 0..T+3 sit at
        // t' * H - 2 * H - pad (in output samples) and all of them count
        final float[] envl = new float[W];
        for (int t = 0; t < T + 4; t++) for (int i = 0; i < n; i++) { int j = (t - 2) * H - pad + i; if (j >= 0 && j < W) envl[j] += win[i] * win[i]; }
        final int WK = Math.max(1, Math.min(4, Runtime.getRuntime().availableProcessors() / 2));
        final java.util.concurrent.ExecutorService pool = java.util.concurrent.Executors.newFixedThreadPool(WK);
        final float[][] wre = new float[WK][n], wim = new float[WK][n], wola = new float[WK][W];
        final float[] x = new float[2 * W], mag = new float[4 * F * T];
        final float[][][] stem = new float[4][2][];                        // the chunk's stems, only those some output uses
        final boolean[] used = new boolean[4];
        for (int[] r : rows) for (int k : r) used[k] = true;
        for (int k = 0; k < 4; k++) if (used[k]) stem[k] = new float[][] {new float[W], new float[W]};
        final float[][][] acc = new float[no][2][W];
        final float[] weight = new float[W], w = new float[W];
        final ByteBuffer bb = ByteBuffer.allocate(W * 4).order(ByteOrder.LITTLE_ENDIAN);   // the last piece writes up to a whole window
        final OutputStream[] os = new OutputStream[no];
        final OrtSession sess = ss.s;
        final String inMix = sess.getInputNames().contains("mix") ? "mix" : sess.getInputNames().iterator().next();
        String im0 = null; for (String nm : sess.getInputNames()) if (!nm.equals(inMix)) im0 = nm;
        final String inMag = im0;
        try {
            for (int o = 0; o < no; o++) { os[o] = new BufferedOutputStream(new FileOutputStream(files[o]), 1 << 16); SpleeterNative.wavHeader(os[o], len); }
            for (int ci = 0; ci < nChunks; ci++) {
                final int start = ci * stride, end = Math.min(start + W, len), cl = end - start;
                final boolean last = ci == nChunks - 1;
                Arrays.fill(x, 0f);
                System.arraycopy(au.ch[0], start, x, 0, cl);
                System.arraycopy(au.ch[1], start, x, W, cl);
                par(pool, 2, (c, wk) -> {                                // STFT, one channel per worker
                    final float[] re = wre[wk], im = wim[wk];
                    for (int t = 0; t < T; t++) {
                        final int q0 = t * H - pad;
                        for (int i = 0; i < n; i++) {
                            int q = q0 + i;
                            if (q < 0) q = -q; else if (q >= W) q = 2 * (W - 1) - q;   // pad1d(mode='reflect')
                            re[i] = x[c * W + q] * win[i]; im[i] = 0f;
                        }
                        fft.run(re, im, false);
                        final int br = (c * 2) * F * T + t, bi = (c * 2 + 1) * F * T + t;
                        for (int f = 0; f < F; f++) { mag[br + f * T] = re[f] * sc; mag[bi + f * T] = im[f] * sc; }
                    }
                });
                java.util.Map<String, OnnxTensor> in = new java.util.HashMap<>();
                try (OnnxTensor tMix = OnnxTensor.createTensor(env, FloatBuffer.wrap(x), new long[] {1, 2, W});
                     OnnxTensor tMag = OnnxTensor.createTensor(env, FloatBuffer.wrap(mag), new long[] {1, 4, F, T})) {
                    in.put(inMix, tMix); in.put(inMag, tMag);
                    try (OrtSession.Result res = sess.run(in)) {
                        FloatBuffer fo = null, to = null;
                        for (java.util.Map.Entry<String, ai.onnxruntime.OnnxValue> e : res) {
                            FloatBuffer b = ((OnnxTensor) e.getValue()).getFloatBuffer();
                            if (b.capacity() == 4 * 2 * W) to = b; else fo = b;
                        }
                        final FloatBuffer FO = fo, TO = to;
                        par(pool, 8, (sc2, wk) -> {                       // inverse STFT + time branch, one stem channel per worker
                            final int k = sc2 >> 1, c = sc2 & 1;
                            if (!used[k]) return;
                            final float[] re = wre[wk], im = wim[wk], ola = wola[wk];
                            Arrays.fill(ola, 0f);
                            final int br = ((k * 4) + c * 2) * F * T, bi = br + F * T;
                            for (int t = 0; t < T; t++) {
                                Arrays.fill(re, 0f); Arrays.fill(im, 0f);
                                for (int f = 0; f < F; f++) { re[f] = FO.get(br + f * T + t); im[f] = FO.get(bi + f * T + t); }
                                for (int f = 1; f < F; f++) { re[n - f] = re[f]; im[n - f] = -im[f]; }   // bin F (Nyquist) stays 0
                                im[0] = 0f;
                                fft.run(re, im, true);
                                final int j0 = t * H - pad;
                                for (int i = 0; i < n; i++) { int j = j0 + i; if (j >= 0 && j < W) ola[j] += re[i] / n / sc * win[i]; }
                            }
                            final float[] out = stem[k][c];
                            final int tb = (k * 2 + c) * W;
                            for (int j = 0; j < W; j++) out[j] = (envl[j] > 1e-11f ? ola[j] / envl[j] : 0f) + TO.get(tb + j);
                        });
                    }
                }
                for (int j = 0; j < cl; j++) {
                    float g = 1f;
                    if (ci > 0 && j < overlap) g = j / (float) (overlap - 1);
                    if (end < len && j >= W - overlap) g = Math.min(g, (W - 1 - j) / (float) (overlap - 1));
                    w[j] = g; weight[j] += g;
                }
                for (int o = 0; o < no; o++) for (int c = 0; c < 2; c++) {
                    final float[] a = acc[o][c];
                    for (int k : rows[o]) { final float[] sgl = stem[k][c]; for (int j = 0; j < cl; j++) a[j] += sgl[j] * w[j]; }
                }
                final int nn = last ? cl : stride;
                for (int o = 0; o < no; o++) {
                    bb.clear();
                    for (int j = 0; j < nn; j++) {
                        float wt = Math.max(weight[j], 1e-8f);
                        SpleeterNative.putSample(bb, acc[o][0][j] / wt);
                        SpleeterNative.putSample(bb, acc[o][1][j] / wt);
                    }
                    os[o].write(bb.array(), 0, bb.position());
                    if (!last) for (int c = 0; c < 2; c++) { System.arraycopy(acc[o][c], stride, acc[o][c], 0, W - stride); Arrays.fill(acc[o][c], W - stride, W, 0f); }
                }
                if (!last) { System.arraycopy(weight, stride, weight, 0, W - stride); Arrays.fill(weight, W - stride, W, 0f); }
                if (prog != null) prog.onProgress((ci + 1) / (double) nChunks);
            }
        } finally {
            pool.shutdownNow();
            for (OutputStream o : os) if (o != null) { try { o.close(); } catch (Exception ignored) { } }
        }
    }
}
