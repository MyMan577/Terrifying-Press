package android.media;

import java.util.HashMap;
import java.util.Map;

public class MediaFormat {
    public static final String KEY_MIME = "mime", KEY_SAMPLE_RATE = "sample-rate", KEY_CHANNEL_COUNT = "channel-count", KEY_DURATION = "durationUs";
    final Map<String, Object> m = new HashMap<>();
    MediaExtractor from;
    MediaFormat(MediaExtractor e, int rate, int chans, long durUs) {
        from = e; m.put(KEY_MIME, "audio/raw"); m.put(KEY_SAMPLE_RATE, rate); m.put(KEY_CHANNEL_COUNT, chans);
        if (durUs > 0) m.put(KEY_DURATION, durUs);
    }
    public boolean containsKey(String k) { return m.containsKey(k); }
    public String getString(String k) { return (String) m.get(k); }
    public int getInteger(String k) { return ((Number) m.get(k)).intValue(); }
    public long getLong(String k) { return ((Number) m.get(k)).longValue(); }
}
