package android.media;

import java.io.File;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Android's file reader and decoder, as FFmpeg: this class only finds out what is in the file and where to start,
 * MediaCodec then hands out the decoded sound. So the engine's own reading code runs as it is.
 */
public class MediaExtractor {
    public static final int SEEK_TO_PREVIOUS_SYNC = 0;
    private static final Pattern DUR = Pattern.compile("Duration: (\\d+):(\\d+):([\\d.]+)"), AUDIO = Pattern.compile("Stream #\\S+.*?: Audio: .*?(\\d+) Hz, ([^,\\n]+)");
    static String ffmpeg() { return System.getProperty("pp.ffmpeg", "ffmpeg"); }
    String path;
    long seekUs = 0;
    private MediaFormat f;

    public void setDataSource(android.content.Context c, android.net.Uri u, java.util.Map<String, String> h) throws IOException { setDataSource(u.getPath()); }
    public void setDataSource(String p) throws IOException {
        File file = new File(p);
        if (!file.exists()) throw new IOException("The file is not there: " + p);
        path = file.getPath();
        Process q = new ProcessBuilder(ffmpeg(), "-hide_banner", "-nostdin", "-i", path).redirectErrorStream(true).start();
        String s;
        try { s = new String(q.getInputStream().readAllBytes(), StandardCharsets.UTF_8); } finally { q.destroy(); }
        Matcher a = AUDIO.matcher(s), d = DUR.matcher(s);
        if (!a.find()) return;
        long us = d.find() ? Math.round((Integer.parseInt(d.group(1)) * 3600 + Integer.parseInt(d.group(2)) * 60 + Double.parseDouble(d.group(3))) * 1e6) : 0;
        f = new MediaFormat(this, Integer.parseInt(a.group(1)), a.group(2).trim().startsWith("mono") ? 1 : 2, us);   // more than two channels come mixed down to two
    }
    public int getTrackCount() { return f == null ? 0 : 1; }
    public MediaFormat getTrackFormat(int i) { return f; }
    public void selectTrack(int i) { }
    public void seekTo(long us, int mode) { seekUs = us; }
    public int readSampleData(ByteBuffer b, int at) { return -1; }     // MediaCodec reads the file itself
    public long getSampleTime() { return -1; }
    public boolean advance() { return false; }
    public void release() { }
}
