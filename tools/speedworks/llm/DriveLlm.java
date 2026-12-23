package com.pressplay.media;
import ai.onnxruntime.*;import java.io.*;import java.nio.file.*;import java.util.*;
public class DriveLlm {
  static int[] read(String f) throws Exception { String[] p = new String(Files.readAllBytes(Paths.get(f))).trim().split("[,\\s]+"); int[] r = new int[p.length]; for (int i = 0; i < p.length; i++) r[i] = Integer.parseInt(p[i]); return r; }
  public static void main(String[] a) throws Exception {
    OrtEnvironment env = OrtEnvironment.getEnvironment();
    LlmNative llm = new LlmNative(); llm.load(env, new File(a[0]));
    int turns = Integer.parseInt(a[1]); int[] eos = {151645, 151643};
    for (String mode : new String[] {"off", "on", "off", "on"}) {
      boolean reuse = mode.equals("on"); StringBuilder sb = new StringBuilder(mode + ":");
      llm.close(); llm.load(env, new File(a[0]));
      for (int t = 1; t <= turns; t++) {
        int[] pr = read(a[2] + "/p" + t + ".txt");
        long t0 = System.nanoTime(); final long[] first = {0};
        int[] out = llm.generate(env, pr, 30, eos, false, 0, 0.9, 1.1, id -> { if (first[0] == 0) first[0] = System.nanoTime(); }, reuse);
        sb.append(String.format(" turn%d(%d tok) first %.2f s total %.2f s, %d new, out %s;", t, pr.length, (first[0]-t0)/1e9, (System.nanoTime()-t0)/1e9, out.length, Arrays.toString(Arrays.copyOf(out, Math.min(out.length, 12)))));
      }
      System.out.println(sb);
    }
  }
}
