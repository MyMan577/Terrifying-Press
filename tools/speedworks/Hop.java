package com.pressplay.media;
import ai.onnxruntime.*;import java.io.*;import java.nio.*;import java.nio.file.*;
/** Speedworks test: runs the app's own RoFormer code (StemNative.rofo) on a song with a given STFT hop. */
public class Hop {
  public static void main(String[] a) throws Exception {
    OrtEnvironment env = OrtEnvironment.getEnvironment();
    OrtSession.SessionOptions so = new OrtSession.SessionOptions(); so.setIntraOpNumThreads(4);
    Accel.Sess ss = new Accel.Sess(env.createSession(a[0], so));
    byte[] raw = Files.readAllBytes(Paths.get(a[1]));           // float32 little-endian: all of left, then all of right
    FloatBuffer fb = ByteBuffer.wrap(raw).order(ByteOrder.LITTLE_ENDIAN).asFloatBuffer();
    int n = fb.remaining() / 2;
    SpleeterNative.Audio au = new SpleeterNative.Audio(); au.len = n; au.ch = new float[2][n]; fb.get(au.ch[0]); fb.get(au.ch[1]);
    int hop = Integer.parseInt(a[3]);
    int[][] rows = { {0}, {StemNative.MIX, ~0} };
    File[] files = { new File(a[2] + "-vocals.wav"), new File(a[2] + "-instrumental.wav") };
    long t0 = System.nanoTime();
    final int[] pieces = {0};
    int outHop = a.length > 4 ? Integer.parseInt(a[4]) : 0;   // Speedworks smoothing: masks back at this step
    if (outHop > 0) StemNative.rofoOut(env, ss, null, au, rows, files, f -> pieces[0]++, true, true, hop, outHop);
    else StemNative.rofo(env, ss, null, au, rows, files, f -> pieces[0]++, true, true, hop);
    System.out.printf("hop %d: %.1f s, %d pieces%n", hop, (System.nanoTime() - t0) / 1e9, pieces[0]);
  }
}
