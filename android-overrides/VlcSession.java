package com.pressplay.media;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;

import org.videolan.libvlc.LibVLC;
import org.videolan.libvlc.MediaPlayer;
import org.videolan.libvlc.RendererItem;
import org.videolan.libvlc.interfaces.IMedia;
import org.videolan.libvlc.interfaces.IVLCVout;
import org.videolan.libvlc.util.VLCVideoLayout;
import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;

import java.util.ArrayList;
import java.util.List;

/**
 * One playback on the VLC engine (a file in the VLC player, or a cast). It lives apart from the screen so it keeps
 * going while the player screen is closed: casting and audio carry on in the background, with a media notification,
 * lock-screen controls and Bluetooth buttons ({@link VlcPlaybackService}). {@link VlcPlayerActivity} is only the
 * controls on top of it. Main thread only.
 */
public final class VlcSession {

    /** [state]: what was changed in the player (JSON, see {@link #stateJson}), for the page to keep; may be null. */
    public interface Closed { void closed(String uri, long posMs, long durMs, boolean ended, String error, String state); }
    public interface Listener { void changed(int what); }
    public static final int CHANGED_STATE = 1, CHANGED_TIME = 2, CHANGED_PICTURE = 3, CHANGED_OVER = 4, CHANGED_BUFFER = 5,
        /** A new MediaPlayer (the subtitle look changed): the screen attaches its views again. */
        CHANGED_PLAYER = 6, CHANGED_SEEK = 7, CHANGED_SLEEP = 8,
        /** A video started and is held (silent, at its start) until its picture shows: the screen watches for it. */
        CHANGED_HOLD = 9;

    /** Set by {@link VlcPlugin}; told once when a session ends, with where it stopped. */
    static volatile Closed onClosed;
    /** The running session, or null. */
    static VlcSession current;

    private final Context app;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final List<Listener> listeners = new ArrayList<>();
    final String uri, title, subUri;
    final boolean isVideo;
    final long stopMs;
    /** Set while casting: picture and sound go to this device and the phone is the remote. */
    RendererItem castTo;

    MediaPlayer mp;
    private VlcEngine.Opened opened;
    private final SharedPreferences prefs;
    boolean deint, passthrough, spherical, ended, over;
    String error;
    long lastTime, length;
    float rate = 1f;
    /** How full the buffer is, 0-100 (below 100 the picture waits for data). */
    float buffering = 100f;
    IMedia.VideoTrack videoTrack;
    private LibVLC mpLib;

    // ---- the app's player features (from the page, see vlcContext in 29b-vlc-engine-network-shares.js) ----
    /** What the page sent: theme, eq, filter, memc, ab, marks, sleep, sub, gestures, speed. Never null. */
    final JSONObject ctx;
    boolean eqOn;
    float[] eqGains, eqFreqs;
    /** The EQ preset picked here, or null (kept as the page had it). */
    String eqPreset;
    private boolean eqChanged;
    /** The video filter picked here (an id of ctx.filter.presets), or the page's. */
    String filterId;
    private boolean filterChanged;
    /** A-B loop in ms of the file, or -1. */
    long abA = -1, abB = -1;
    private boolean abChanged;
    /** Bookmarks: [{t: ms, label}]. */
    JSONArray marks = new JSONArray();
    private boolean marksChanged;
    /** Sleep timer: "off", "duration" (at {@link #sleepAt}, uptime ms) or "track" (end of this video). */
    String sleepMode = "off";
    long sleepAt;
    int sleepFadeSec;
    boolean sleepFired;
    private boolean sleepChanged;
    /** Subtitle look: {size, color, font, style:{scale, outline, shadow, bg, bold}}. */
    JSONObject sub;
    private boolean subChanged;
    private final float startRate;
    /** "next" / "prev": leave the player and have the page play that track. */
    String cmd;
    /** Subtitle files loaded here, added again whenever the media restarts. */
    private final List<String> extraSubs = new ArrayList<>();
    private int volumeBeforeFade = -1;

    private MediaSession ms;
    private AudioManager audio;
    private AudioFocusRequest focusReq;
    private boolean pausedByFocus;

    /** Starts playing what [in] describes (see {@link VlcPlayerActivity#intent}), ending any earlier session. Null on failure. */
    static VlcSession start(Context ctx, Intent in) {
        if (current != null) current.end(false, null);
        String rName = in.getStringExtra("renderer");
        RendererItem r = null;
        if (rName != null && !rName.isEmpty()) {
            r = VlcEngine.renderer(rName);
            if (r == null) { report(in.getStringExtra("uri"), 0, 0, false, "That cast device is no longer available. Search again."); return null; }
        }
        VlcSession s = new VlcSession(ctx, in, r);
        current = s;
        if (!s.startMedia(in.getLongExtra("startMs", 0))) { if (current == s) current = null; return null; }
        s.requestFocus();
        VlcPlaybackService.start(ctx);
        return s;
    }

    private VlcSession(Context ctx, Intent in, RendererItem r) {
        app = ctx.getApplicationContext();
        String u = in.getStringExtra("uri");
        uri = u == null ? "" : u;
        String t = in.getStringExtra("title");
        title = t == null ? "" : t;
        subUri = in.getStringExtra("sub");
        isVideo = !"audio".equals(in.getStringExtra("kind"));
        stopMs = in.getLongExtra("stopMs", 0);
        castTo = r;
        prefs = app.getSharedPreferences("pp_vlc_player", Context.MODE_PRIVATE);
        // Deinterlacing is for this file only: it forces software decoding, and left on it made every later video
        // (4K and HEVC above all) stutter and drop frames.
        deint = false;
        passthrough = prefs.getBoolean("passthrough", false);
        JSONObject c;
        try { String cs = in.getStringExtra("ctx"); c = cs == null || cs.isEmpty() ? new JSONObject() : new JSONObject(cs); }
        catch (Exception e) { c = new JSONObject(); }
        this.ctx = c;
        readContext();
        startRate = rate;
        setUpMediaSession();
    }

    /** Playing a video on this phone's own screen (it needs the player screen; casting and audio do not). */
    boolean isLocalVideo() { return isVideo && castTo == null; }
    boolean isPlaying() { return mp != null && mp.isPlaying(); }
    String castName() { return castTo == null ? null : (castTo.displayName == null || castTo.displayName.isEmpty() ? castTo.name : castTo.displayName); }

    void addListener(Listener l) { if (!listeners.contains(l)) listeners.add(l); }
    void removeListener(Listener l) { listeners.remove(l); }
    private void emit(int what) { for (Listener l : new ArrayList<>(listeners)) l.changed(what); }

    long time() {
        if (holding) return holdAt;
        if (mp != null) { long t = mp.getTime(); if (t >= 0) lastTime = t; long l = mp.getLength(); if (l > 0) length = l; }
        return lastTime;
    }

    // ---------------------------------------------------------------- playback

    /**
     * (Re)opens the file at [startMs] with the current options. Used at start, and when deinterlacing or passthrough
     * is switched (both only take effect on a fresh start of the media).
     */
    boolean startMedia(long startMs) {
        LibVLC lib = VlcEngine.playerLib(app, isVideo ? subtitleOptions() : null);
        if (lib == null) { end(false, "The VLC engine is not available on this phone"); return false; }
        boolean newPlayer = false;
        if (mp != null && mpLib != lib) {
            // The subtitle look lives in the libVLC instance: a new look needs a new player on the new instance.
            final MediaPlayer old = mp;
            final VlcEngine.Opened oldFile = opened;      // closed only once the old player has let go of it
            mp = null;
            opened = null;
            try { old.setEventListener(null); } catch (Throwable ignored) {}
            detachAll(old);
            new Thread(() -> {
                try { old.stop(); old.release(); } catch (Throwable ignored) {}
                if (oldFile != null) oldFile.closeFd();
            }, "pp-vlc-release").start();
            newPlayer = true;
        }
        VlcEngine.Opened o;
        try { o = VlcEngine.open(app, lib, uri); }
        catch (Exception e) { end(false, "Could not open the file: " + e.getMessage()); return false; }
        IMedia m = o.media;
        // Hardware first, software when the phone's decoder cannot take it. The deinterlacer works on decoded
        // pictures, so with it on decoding stays in software (the S24 does 1080i that way with ease).
        m.setHWDecoderEnabled(!deint, false);
        if (deint && isVideo) { m.addOption(":deinterlace=1"); m.addOption(":deinterlace-mode=yadif2x"); }
        if (startMs > 1000) m.addOption(":start-time=" + (startMs / 1000.0));
        if (stopMs > startMs) m.addOption(":stop-time=" + (stopMs / 1000.0));     // a CUE-sheet track ends here
        if (!isVideo) m.addOption(":no-video");
        if (mp == null) {
            mp = new MediaPlayer(lib);
            mpLib = lib;
            mp.setEventListener(this::onVlcEvent);
            if (castTo != null) mp.setRenderer(castTo);
        } else {
            mp.stop();
        }
        mp.setAudioDigitalOutputEnabled(passthrough);
        mp.setMedia(m);
        m.release();
        if (opened != null) opened.closeFd();
        opened = o;
        if (subUri != null && !subUri.isEmpty()) mp.addSlave(IMedia.Slave.Type.Subtitle, Uri.parse(VlcEngine.normalize(subUri)), true);
        for (String f : extraSubs) mp.addSlave(IMedia.Slave.Type.Subtitle, Uri.fromFile(new File(f)), true);
        applyEq();
        ended = false;
        beginHold(startMs);
        if (isLocalVideo() && !videoHidden && !mp.getVLCVout().areViewsAttached()) {
            // Nothing to draw the picture in yet (the player screen hands its surface over a moment later). Started
            // now, libVLC opens the video with no window and the picture stays black, so wait for attachSurface /
            // attachViews; if none comes, play anyway (the sound at least).
            pendingPlay = true;
            main.removeCallbacks(playPending);
            main.postDelayed(playPending, 2500);
        } else {
            mp.play();
        }
        if (rate != 1f) mp.setRate(rate);
        updateMediaSession();
        if (newPlayer) emit(CHANGED_PLAYER);
        return true;
    }

    /** Video outputs libVLC has open (0: it is not drawing a picture anywhere). For the picture details. */
    int voutCount;
    /** The picture size libVLC reported to the renderer (0 until it has: its fast output is not running). */
    int layoutW, layoutH;
    boolean waitingForPicture() { return pendingPlay; }

    // ---- holding a video until its picture shows ----
    // libVLC starts the sound as soon as it can, and the first picture can take a moment longer (the decoder warming
    // up, the surface arriving). So a video plays silently, shown as paused at its start with the spinner, until its
    // first frame is on screen; then it goes back to the start and plays with sound, picture and sound together.

    /** True while a video waits for its first picture. */
    boolean holding;
    private long holdAt;
    /** The picture goes to the app's renderer (it reports the first frame) rather than VLC's own view. */
    private boolean surfaceAttached;

    private void beginHold(long startMs) {
        main.removeCallbacks(holdTimeout);
        main.removeCallbacks(unmute);
        if (!isLocalVideo() || videoHidden) { holding = false; return; }
        holding = true;
        holdAt = Math.max(0, startMs);
        try { mp.setVolume(0); } catch (Throwable ignored) {}
        main.postDelayed(holdTimeout, 6000);     // no picture at all: play on, with sound (the screen falls back)
        emit(CHANGED_HOLD);
        emit(CHANGED_BUFFER);
    }

    /** The first frame is on screen. */
    void pictureReady() { if (holding) endHold(true); }

    private void endHold(boolean backToStart) {
        holding = false;
        main.removeCallbacks(holdTimeout);
        if (mp != null && backToStart) {
            long t = mp.getTime();
            if (t - holdAt > 100) { mp.setTime(holdAt, false); lastTime = holdAt; emit(CHANGED_SEEK); }
        }
        main.postDelayed(unmute, backToStart ? 120 : 0);    // after the jump back, so none of the skipped sound leaks out
        emit(CHANGED_BUFFER);
        emit(CHANGED_TIME);
    }
    private final Runnable holdTimeout = () -> { if (holding) endHold(false); };
    private final Runnable unmute = () -> {
        // the sleep timer's fade sets the volume itself
        if (mp != null && !over && volumeBeforeFade < 0) try { mp.setVolume(100); } catch (Throwable ignored) {}
    };

    /** Started before the picture had a surface: plays once one is attached (see startMedia). */
    private boolean pendingPlay;
    private final Runnable playPending = () -> {
        if (!pendingPlay) return;
        pendingPlay = false;
        if (mp != null && !over) mp.play();
    };
    private void playIfPending() { if (pendingPlay) { main.removeCallbacks(playPending); playPending.run(); } }

    void restartHere() { if (mp != null) startMedia(time()); }

    void attachViews(VLCVideoLayout layout) {
        if (mp == null || castTo != null || !isVideo) return;
        surfaceAttached = false;
        if (!mp.getVLCVout().areViewsAttached()) mp.attachViews(layout, null, true, false);
        playIfPending();
    }
    void detachViews() { if (mp != null) detachAll(mp); }

    /** Lets go of VLC's own view and of a surface attached directly (MediaPlayer.detachViews only does the first). */
    private static void detachAll(MediaPlayer p) {
        try {
            p.detachViews();
            IVLCVout vo = p.getVLCVout();
            if (vo.areViewsAttached()) vo.detachViews();
        } catch (Throwable ignored) {}
    }

    /** Playing the sound only, the picture off (the player screen is in the background). */
    boolean videoHidden;
    void hideVideo(boolean hide) {
        if (mp == null || hide == videoHidden) return;
        videoHidden = hide;
        try { mp.setVideoTrackEnabled(!hide); } catch (Throwable ignored) {}
    }

    /**
     * Decodes into [video] (the app's renderer, see {@link VlcPicture}) with subtitles drawn on [subs] above it.
     * [w] x [h]: the screen area, which libVLC lays the subtitles out in.
     */
    void attachSurface(android.view.Surface video, android.view.SurfaceView subs, int w, int h) {
        if (mp == null || castTo != null || !isVideo || video == null) return;
        surfaceAttached = true;
        IVLCVout vo = mp.getVLCVout();
        if (vo.areViewsAttached()) vo.detachViews();
        vo.setVideoSurface(video, null);
        if (subs != null) vo.setSubtitlesView(subs);
        if (w > 0 && h > 0) vo.setWindowSize(w, h);
        // The listener is not optional: libVLC's Android video output (MediaCodec decoding straight into the surface)
        // only opens when the app says it lays the picture out itself. Without one it falls back to its OpenGL
        // output, which drew nothing into this surface: a black screen. The renderer does the layout, from onPicture.
        vo.attachViews((vout, width, height, visW, visH, sarNum, sarDen) -> {
            layoutW = visW; layoutH = visH;
            emit(CHANGED_PICTURE);
        });
        playIfPending();
    }
    void setWindowSize(int w, int h) { if (mp != null && w > 0 && h > 0) mp.getVLCVout().setWindowSize(w, h); }

    void play() { if (mp == null || over) return; if (ended) { startMedia(0); return; } requestFocus(); mp.play(); }
    void pause() { if (pendingPlay) { pendingPlay = false; main.removeCallbacks(playPending); } if (mp != null && mp.isPlaying()) mp.pause(); }
    void toggle() { if (isPlaying()) pause(); else play(); }
    void seekTo(long ms) { seekTo(ms, false); }
    /** [fast]: jump to the nearest key frame (instant, for the seek bar) instead of decoding up to the exact time. */
    void seekTo(long ms, boolean fast) {
        if (mp == null) return;
        if (holding) endHold(false);
        long t = Math.max(0, ms);
        if (length > 0) t = Math.min(t, length - 500);
        mp.setTime(t, fast);
        lastTime = t;
        updateMediaSession();
        emit(CHANGED_SEEK);
    }
    void skip(long ms) { seekTo(time() + ms); }
    void setRate(float r) { rate = r; if (mp != null) mp.setRate(r); updateMediaSession(); }
    void setDeinterlace(boolean on) { deint = on; restartHere(); }
    void setPassthrough(boolean on) { passthrough = on; prefs.edit().putBoolean("passthrough", on).apply(); restartHere(); }

    private void onVlcEvent(MediaPlayer.Event ev) {
        switch (ev.type) {
            case MediaPlayer.Event.Playing: case MediaPlayer.Event.Paused: case MediaPlayer.Event.Stopped:
                updateMediaSession(); VlcPlaybackService.refresh(); emit(CHANGED_STATE);
                if (ev.type == MediaPlayer.Event.Playing) startAbWatch();
                break;
            case MediaPlayer.Event.LengthChanged: length = ev.getLengthChanged(); updateMediaSession(); emit(CHANGED_TIME); break;
            case MediaPlayer.Event.TimeChanged: lastTime = ev.getTimeChanged(); break;
            case MediaPlayer.Event.Buffering: {
                float b = ev.getBuffering();
                boolean was = buffering < 100f, now = b < 100f;
                buffering = b;
                if (was != now || now) emit(CHANGED_BUFFER);
                break;
            }
            case MediaPlayer.Event.Vout:
                voutCount = ev.getVoutCount();
                // VLC's own view: its output opens with the first picture. The app's renderer says so itself.
                if (voutCount > 0 && !surfaceAttached) pictureReady();
                if (ev.getVoutCount() > 0) {
                    videoTrack = mp.getCurrentVideoTrack();
                    if (videoTrack != null && videoTrack.projection != IMedia.VideoTrack.Projection.Rectangular) spherical = true;
                    emit(CHANGED_PICTURE);
                }
                break;
            case MediaPlayer.Event.EndReached:
                ended = true;
                if ("track".equals(sleepMode)) { sleepFired = true; sleepMode = "off"; }   // "end of this video": stop here
                end(true, null);
                break;
            case MediaPlayer.Event.EncounteredError: end(false, "The VLC engine could not play this file either"); break;
            default: break;
        }
    }

    /** Ends the session: tells the page where it stopped, releases the player, and drops the notification. */
    void end(boolean finished, String err) {
        if (over) return;
        over = true;
        if (err != null) error = err;
        long pos = time();
        if (current == this) current = null;
        final MediaPlayer p = mp;
        final VlcEngine.Opened o = opened;
        mp = null;
        opened = null;
        main.post(() -> {                         // never release a player from inside its own event callback
            if (p != null) { try { p.setEventListener(null); } catch (Throwable ignored) {} detachAll(p); }
            // Stopping waits for libVLC's decoder and network threads, which can take seconds on a slow share:
            // off the main thread, so closing the player never freezes the app.
            new Thread(() -> {
                if (p != null) { try { p.stop(); p.release(); } catch (Throwable ignored) {} }
                if (o != null) o.closeFd();      // after the player has let go of the file
            }, "pp-vlc-release").start();
        });
        if (audio != null && focusReq != null) audio.abandonAudioFocusRequest(focusReq);
        if (ms != null) { try { ms.setActive(false); ms.release(); } catch (Throwable ignored) {} ms = null; }
        VlcPlaybackService.stop(app);
        main.removeCallbacks(abWatch);
        main.removeCallbacks(sleepTick);
        main.removeCallbacks(playPending);
        pendingPlay = false;
        main.removeCallbacks(holdTimeout);
        main.removeCallbacks(unmute);
        holding = false;
        reportState(uri, Math.max(0, pos), length, finished, error, stateJson());
        emit(CHANGED_OVER);
    }

    private static void report(String uri, long pos, long len, boolean finished, String err) { reportState(uri, pos, len, finished, err, null); }
    private static void reportState(String uri, long pos, long len, boolean finished, String err, String state) {
        Closed c = onClosed;
        if (c != null) c.closed(uri == null ? "" : uri, pos, len, finished, err, state);
    }

    // ---------------------------------------------------------------- the app's player features

    private void readContext() {
        JSONObject eq = ctx.optJSONObject("eq");
        if (eq != null) {
            eqOn = eq.optBoolean("on", false);
            eqGains = floats(eq.optJSONArray("gains"));
            eqFreqs = floats(eq.optJSONArray("freqs"));
        }
        JSONObject f = ctx.optJSONObject("filter");
        filterId = f == null ? "none" : f.optString("current", "none");
        JSONObject ab = ctx.optJSONObject("ab");
        if (ab != null && ab.optLong("b", -1) > ab.optLong("a", -1)) { abA = ab.optLong("a"); abB = ab.optLong("b"); }
        JSONArray m = ctx.optJSONArray("marks");
        if (m != null) marks = m;
        JSONObject sl = ctx.optJSONObject("sleep");
        if (sl != null) {
            sleepFadeSec = Math.max(0, sl.optInt("fade", 0));
            String mode = sl.optString("mode", "off");
            if ("duration".equals(mode) && sl.optLong("ms", 0) > 0) setSleep(sl.optLong("ms"), false);
            else if ("track".equals(mode)) sleepMode = "track";
        }
        sub = ctx.optJSONObject("sub");
        double sp = ctx.optDouble("speed", 1);
        if (sp >= 0.25 && sp <= 4) rate = (float) sp;
    }

    static float[] floats(JSONArray a) {
        if (a == null) return null;
        float[] f = new float[a.length()];
        for (int i = 0; i < f.length; i++) f[i] = (float) a.optDouble(i, 0);
        return f;
    }

    /** What the page should keep: only the parts changed here. */
    private String stateJson() {
        try {
            JSONObject o = new JSONObject();
            if (eqChanged) { JSONObject e = new JSONObject().put("on", eqOn); if (eqPreset != null) e.put("preset", eqPreset); o.put("eq", e); }
            if (filterChanged) o.put("filter", filterId);
            if (abChanged) o.put("ab", abA >= 0 && abB > abA ? new JSONObject().put("a", abA).put("b", abB) : JSONObject.NULL);
            if (marksChanged) o.put("marks", marks);
            if (subChanged && sub != null) o.put("sub", sub);
            if (Math.abs(rate - startRate) > 0.001f) o.put("speed", (double) rate);
            if (sleepChanged || sleepFired) {
                JSONObject s = new JSONObject().put("mode", sleepMode).put("fired", sleepFired);
                if ("duration".equals(sleepMode)) s.put("ms", Math.max(0, sleepAt - android.os.SystemClock.uptimeMillis()));
                o.put("sleep", s);
            }
            if (cmd != null) o.put("cmd", cmd);
            return o.length() == 0 ? null : o.toString();
        } catch (Exception e) { return null; }
    }

    // ---- EQ: the app's 10 bands, carried over to libVLC's 10 by their frequencies

    void setEq(boolean on, String presetId, float[] gains) {
        eqOn = on;
        if (gains != null) eqGains = gains;
        if (presetId != null) eqPreset = presetId;
        eqChanged = true;
        applyEq();
    }

    private void applyEq() {
        if (mp == null) return;
        if (!eqOn || eqGains == null || eqFreqs == null || eqGains.length != eqFreqs.length || eqGains.length < 2) { mp.setEqualizer(null); return; }
        try {
            MediaPlayer.Equalizer e = MediaPlayer.Equalizer.create();
            float peak = 0;
            for (int i = 0; i < MediaPlayer.Equalizer.getBandCount(); i++) {
                float g = gainAt(MediaPlayer.Equalizer.getBandFrequency(i));
                e.setAmp(i, Math.max(-20f, Math.min(20f, g)));
                peak = Math.max(peak, g);
            }
            e.setPreAmp(-peak * 0.5f);         // some headroom, so boosted bands don't clip
            mp.setEqualizer(e);
        } catch (Throwable ignored) {}
    }

    /** The app's EQ curve at [hz]: straight lines between its bands on a log-frequency scale. */
    private float gainAt(float hz) {
        float[] f = eqFreqs, g = eqGains;
        if (hz <= f[0]) return g[0];
        for (int i = 1; i < f.length; i++) {
            if (hz <= f[i]) {
                double t = (Math.log(hz) - Math.log(f[i - 1])) / (Math.log(f[i]) - Math.log(f[i - 1]));
                return (float) (g[i - 1] + (g[i] - g[i - 1]) * t);
            }
        }
        return g[g.length - 1];
    }

    // ---- video filter (drawn by the screen's renderer; kept here so it is reported back)

    void setFilter(String id) { filterId = id; filterChanged = true; }

    // ---- A-B loop

    void setAb(long a, long b) { abA = a; abB = b; abChanged = true; startAbWatch(); }

    private final Runnable abWatch = new Runnable() {
        @Override public void run() {
            if (over || mp == null || abA < 0 || abB <= abA) return;
            if (mp.isPlaying()) {
                long t = mp.getTime();
                if (t >= abB) seekTo(abA, false);
            }
            main.postDelayed(this, 40);
        }
    };
    private void startAbWatch() { main.removeCallbacks(abWatch); if (abA >= 0 && abB > abA) main.post(abWatch); }

    // ---- bookmarks

    void addMark(long t, String label) {
        try {
            JSONArray out = new JSONArray();
            boolean put = false;
            for (int i = 0; i < marks.length(); i++) {
                JSONObject m = marks.getJSONObject(i);
                if (!put && m.optLong("t") > t) { out.put(new JSONObject().put("t", t).put("label", label)); put = true; }
                out.put(m);
            }
            if (!put) out.put(new JSONObject().put("t", t).put("label", label));
            marks = out;
            marksChanged = true;
        } catch (Exception ignored) {}
    }
    void removeMark(int i) { if (i >= 0 && i < marks.length()) { marks.remove(i); marksChanged = true; } }

    // ---- sleep timer

    /** [ms] from now (0 = off); [byUser] marks it as changed here. */
    void setSleep(long ms, boolean byUser) {
        main.removeCallbacks(sleepTick);
        restoreVolume();
        if (ms <= 0) { sleepMode = "off"; sleepAt = 0; }
        else { sleepMode = "duration"; sleepAt = android.os.SystemClock.uptimeMillis() + ms; main.post(sleepTick); }
        if (byUser) sleepChanged = true;
        emit(CHANGED_SLEEP);
    }
    void setSleepEndOfVideo() { main.removeCallbacks(sleepTick); restoreVolume(); sleepMode = "track"; sleepChanged = true; emit(CHANGED_SLEEP); }
    long sleepLeftMs() { return "duration".equals(sleepMode) ? Math.max(0, sleepAt - android.os.SystemClock.uptimeMillis()) : 0; }

    private final Runnable sleepTick = new Runnable() {
        @Override public void run() {
            if (over || !"duration".equals(sleepMode)) return;
            long left = sleepAt - android.os.SystemClock.uptimeMillis();
            if (left <= 0) {
                pause();
                restoreVolume();
                sleepMode = "off";
                sleepFired = true;
                emit(CHANGED_SLEEP);
                emit(CHANGED_STATE);
                return;
            }
            // fade out over the last seconds, as the app does
            if (sleepFadeSec > 0 && left < sleepFadeSec * 1000L && mp != null) {
                if (volumeBeforeFade < 0) volumeBeforeFade = Math.max(0, mp.getVolume());
                mp.setVolume((int) (volumeBeforeFade * left / (sleepFadeSec * 1000f)));
            }
            main.postDelayed(this, sleepFadeSec > 0 && left < sleepFadeSec * 1000L ? 100 : Math.min(1000, left));
        }
    };
    private void restoreVolume() { if (volumeBeforeFade >= 0 && mp != null) mp.setVolume(volumeBeforeFade); volumeBeforeFade = -1; }

    // ---- subtitles

    /** A subtitle file the user picked (copied into the cache), shown now and after any restart. */
    void addSubtitleFile(File f) {
        extraSubs.add(f.getAbsolutePath());
        if (mp != null) mp.addSlave(IMedia.Slave.Type.Subtitle, Uri.fromFile(f), true);
    }

    /** A new subtitle look: libVLC reads it when an instance is made, so playback restarts here on a new one. */
    void setSubLook(JSONObject look) {
        sub = look;
        subChanged = true;
        if (mp != null && isVideo) startMedia(time());
    }

    /** libVLC options for the app's subtitle look. */
    List<String> subtitleOptions() {
        List<String> o = new ArrayList<>();
        if (sub == null) return o;
        JSONObject st = sub.optJSONObject("style");
        if (st == null) st = new JSONObject();
        String size = sub.optString("size", "m");
        double base = "s".equals(size) ? 80 : "l".equals(size) ? 125 : 100;
        int scale = (int) Math.round(base * st.optDouble("scale", 100) / 100.0);
        o.add("--sub-text-scale=" + Math.max(30, Math.min(300, scale)));
        int color = 0xFFFFFF;
        try { color = android.graphics.Color.parseColor(sub.optString("color", "#ffffff")) & 0xFFFFFF; } catch (Exception ignored) {}
        o.add("--freetype-color=" + color);
        String font = sub.optString("font", "default");
        String fam = "serif".equals(font) ? "serif" : "mono".equals(font) ? "monospace" : "condensed".equals(font) ? "sans-serif-condensed"
            : "casual".equals(font) ? "casual" : "impact".equals(font) ? "sans-serif-black" : "sans-serif";
        o.add("--freetype-font=" + fam);
        if (st.optInt("bold", 0) != 0) o.add("--freetype-bold");
        double outline = st.optDouble("outline", 0);               // the app's slider: half-pixels of outline
        o.add("--freetype-outline-thickness=" + (outline <= 0 ? 0 : (int) Math.max(2, Math.min(12, Math.round(outline * 2)))));
        o.add("--freetype-outline-color=0");
        double shadow = st.optDouble("shadow", 0);
        o.add("--freetype-shadow-opacity=" + (shadow <= 0 ? 0 : (int) Math.min(255, 120 + shadow * 15)));
        o.add("--freetype-shadow-color=0");
        int bg = (int) Math.round(Math.max(0, Math.min(100, st.optDouble("bg", 0))) * 2.55);
        o.add("--freetype-background-opacity=" + bg);
        o.add("--freetype-background-color=0");
        return o;
    }

    // ---------------------------------------------------------------- audio focus

    private final AudioManager.OnAudioFocusChangeListener focus = change -> {
        if (mp == null || castTo != null) return;            // a cast plays on the TV: the phone's other sounds don't matter
        if (change == AudioManager.AUDIOFOCUS_LOSS || change == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) {
            if (mp.isPlaying()) { pausedByFocus = change == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT; mp.pause(); }
        } else if (change == AudioManager.AUDIOFOCUS_GAIN && pausedByFocus) { pausedByFocus = false; mp.play(); }
    };

    private void requestFocus() {
        if (castTo != null) return;
        if (audio == null) audio = (AudioManager) app.getSystemService(Context.AUDIO_SERVICE);
        if (focusReq == null) focusReq = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
            .setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA)
                .setContentType(isVideo ? AudioAttributes.CONTENT_TYPE_MOVIE : AudioAttributes.CONTENT_TYPE_MUSIC).build())
            .setOnAudioFocusChangeListener(focus, main).build();
        if (audio != null) audio.requestAudioFocus(focusReq);
    }

    // ---------------------------------------------------------------- media session (lock screen, Bluetooth, watch)

    MediaSession.Token token() { return ms == null ? null : ms.getSessionToken(); }

    private void setUpMediaSession() {
        try {
            ms = new MediaSession(app, "PressPlayVLC");
            ms.setCallback(new MediaSession.Callback() {
                @Override public void onPlay() { play(); }
                @Override public void onPause() { pause(); }
                @Override public void onStop() { end(false, null); }
                @Override public void onSeekTo(long pos) { seekTo(pos); }
                @Override public void onFastForward() { skip(10000); }
                @Override public void onRewind() { skip(-10000); }
                @Override public void onSkipToNext() { skip(30000); }
                @Override public void onSkipToPrevious() { skip(-10000); }
            }, main);
            Intent open = new Intent(app, VlcPlayerActivity.class).putExtra("resume", true)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            ms.setSessionActivity(android.app.PendingIntent.getActivity(app, 7, open,
                android.app.PendingIntent.FLAG_IMMUTABLE | android.app.PendingIntent.FLAG_UPDATE_CURRENT));
            ms.setActive(true);
        } catch (Throwable t) { ms = null; }
    }

    private void updateMediaSession() {
        if (ms == null) return;
        String sub = castTo != null ? "Casting to " + castName() : "VLC engine";
        ms.setMetadata(new MediaMetadata.Builder()
            .putString(MediaMetadata.METADATA_KEY_TITLE, title)
            .putString(MediaMetadata.METADATA_KEY_ARTIST, sub)
            .putLong(MediaMetadata.METADATA_KEY_DURATION, length > 0 ? length : -1)
            .build());
        boolean playing = isPlaying();
        ms.setPlaybackState(new PlaybackState.Builder()
            .setActions(PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY_PAUSE
                | PlaybackState.ACTION_SEEK_TO | PlaybackState.ACTION_FAST_FORWARD | PlaybackState.ACTION_REWIND
                | PlaybackState.ACTION_SKIP_TO_NEXT | PlaybackState.ACTION_SKIP_TO_PREVIOUS | PlaybackState.ACTION_STOP)
            .setState(playing ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED, time(), playing ? rate : 0f)
            .build());
    }
}
