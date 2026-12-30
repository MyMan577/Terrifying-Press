package android.media;

import java.io.IOException;
import java.io.InputStream;
import java.nio.ByteBuffer;

/** See MediaExtractor: decoded 16-bit sound from FFmpeg, a piece at a time. */
public class MediaCodec {
    public static final int BUFFER_FLAG_END_OF_STREAM = 4, INFO_OUTPUT_FORMAT_CHANGED = -2, INFO_TRY_AGAIN_LATER = -1;
    public static class BufferInfo { public int offset, size, flags; public long presentationTimeUs; }
    private MediaFormat f;
    private Process p;
    private InputStream in;
    private long bytes, startUs;
    private final byte[] buf = new byte[1 << 16];
    private int got;

    public static MediaCodec createDecoderByType(String mime) { return new MediaCodec(); }
    public void configure(MediaFormat f, Object surface, Object crypto, int flags) { this.f = f; }
    public void start() { }
    public int dequeueInputBuffer(long us) { return 0; }
    public ByteBuffer getInputBuffer(int i) { return ByteBuffer.allocate(0); }
    public void queueInputBuffer(int i, int at, int size, long time, int flags) { }
    public MediaFormat getOutputFormat() { return f; }

    private void open() throws IOException {
        startUs = f.from.seekUs; bytes = 0;
        p = new ProcessBuilder(MediaExtractor.ffmpeg(), "-v", "error", "-nostdin", "-ss", String.format(java.util.Locale.ROOT, "%.6f", startUs / 1e6), "-i", f.from.path,
            "-map", "0:a:0", "-f", "s16le", "-ar", "" + f.getInteger(MediaFormat.KEY_SAMPLE_RATE), "-ac", "" + f.getInteger(MediaFormat.KEY_CHANNEL_COUNT), "-")
            .redirectError(ProcessBuilder.Redirect.INHERIT).start();
        in = p.getInputStream();
    }
    public int dequeueOutputBuffer(BufferInfo b, long us) {
        try {
            if (in == null) open();
            got = in.readNBytes(buf, 0, buf.length);          // whole frames: less only at the end
            int frame = 2 * f.getInteger(MediaFormat.KEY_CHANNEL_COUNT);
            b.offset = 0; b.size = got - got % frame; b.flags = got < buf.length ? BUFFER_FLAG_END_OF_STREAM : 0;
            b.presentationTimeUs = startUs + bytes / frame * 1_000_000L / f.getInteger(MediaFormat.KEY_SAMPLE_RATE);
            bytes += got;
            if (b.flags != 0 && bytes == 0 && p.waitFor() != 0) throw new IllegalStateException("This file's sound could not be read");
            return 0;
        } catch (IOException | InterruptedException e) { throw new IllegalStateException("reading the sound failed: " + e.getMessage(), e); }
    }
    public ByteBuffer getOutputBuffer(int i) { return ByteBuffer.wrap(buf); }
    public void releaseOutputBuffer(int i, boolean show) { }
    public void flush() { stop(); }
    public void stop() { if (p != null) p.destroy(); p = null; in = null; }
    public void release() { stop(); }
}
