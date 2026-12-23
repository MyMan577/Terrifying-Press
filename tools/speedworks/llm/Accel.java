package com.pressplay.media;
import ai.onnxruntime.*;
import java.io.File;import java.nio.*;import java.util.*;
final class Accel {
    static String lastRunAccel;
    static final class Sess {
        OrtSession s; File f; String key; boolean nn; String inName, outName;
        Sess(OrtSession s) throws Exception { this.s = s; inName = s.getInputNames().iterator().next(); outName = s.getOutputNames().iterator().next(); }
        int dim(int i, int def) { try { long[] sh = ((TensorInfo) s.getInputInfo().get(inName).getInfo()).getShape(); return sh.length > i && sh[i] > 0 ? (int) sh[i] : def; } catch (Exception e) { return def; } }
    }
    static OrtSession build(OrtEnvironment env, File f, boolean a, boolean b) throws Exception { OrtSession.SessionOptions o = new OrtSession.SessionOptions(); o.setIntraOpNumThreads(4); return env.createSession(f.getAbsolutePath(), o); }
    static Sess wrap(OrtSession s) { try { return new Sess(s); } catch (Exception e) { throw new RuntimeException(e); } }
    static String accelName() { return "NPU"; }
    static void close(Sess x) { }
    static FloatBuffer directFloats(int n) { return ByteBuffer.allocateDirect(n * 4).order(ByteOrder.nativeOrder()).asFloatBuffer(); }
    static void fill(FloatBuffer b, float[] a) { b.clear(); b.put(a); b.rewind(); }
    static OrtSession.Result run(OrtEnvironment env, Sess x, FloatBuffer in, long[] dims) throws Exception {
        try (OnnxTensor t = OnnxTensor.createTensor(env, in, dims)) { return x.s.run(Collections.singletonMap(x.inName, t)); }
    }
}
