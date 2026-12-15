package com.pressplay.media;

import android.app.Activity;
import android.app.Dialog;
import android.app.PendingIntent;
import android.app.PictureInPictureParams;
import android.app.RemoteAction;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.ActivityInfo;
import android.content.res.ColorStateList;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.Typeface;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.Icon;
import android.graphics.drawable.RippleDrawable;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.provider.OpenableColumns;
import android.provider.Settings;
import android.util.Rational;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.ScaleGestureDetector;
import android.view.Surface;
import android.view.SurfaceView;
import android.view.VelocityTracker;
import android.view.View;
import android.view.ViewConfiguration;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.HorizontalScrollView;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.ScrollView;
import android.widget.SeekBar;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;
import org.videolan.libvlc.MediaPlayer;
import org.videolan.libvlc.interfaces.IMedia;
import org.videolan.libvlc.util.VLCVideoLayout;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.function.IntConsumer;

/**
 * The full-screen VLC player: the controls on top of a {@link VlcSession}. Used for files neither the WebView nor
 * ExoPlayer can play (WMV, RealMedia, VC-1, DTS soundtracks, odd AVIs, streams, shares), on request (deinterlace,
 * 360° look-around, passthrough), and as the remote while casting.
 *
 * It works like the app's own player. The page sends its theme and settings (see vlcContext in
 * 29b-vlc-engine-network-shares.js) and gets back what was changed here:
 *  - the picture is drawn by the app's renderer ({@link VlcPicture}), so its video filters, motion smoothing and
 *    picture enhancement apply, with libVLC still decoding in hardware (VLC's own view is kept for 360° video and
 *    as a fallback, Settings in More);
 *  - the EQ, the A-B loop, bookmarks, the sleep timer, the subtitle look, speed and the gesture map carry over;
 *  - picture-in-picture, rotate, previous / next track (handed back to the page).
 * Closing it ends the playback. Leaving it any other way keeps the sound going in the background with a
 * notification, as the app does with a video; the picture comes back on return.
 */
public class VlcPlayerActivity extends Activity implements VlcSession.Listener {

    static volatile VlcPlayerActivity current;

    private static final String PREFS = "pp_vlc_player";
    private static final String PIP_TOGGLE = "com.pressplay.media.VLC_PIP_TOGGLE";
    private static final long SKIP_MS = 10000;

    private final Handler main = new Handler(Looper.getMainLooper());
    private VlcSession session;
    private SharedPreferences prefs;
    private boolean userSeeking, closing, spherical360Told, controlsShown = true, inPip, pipJustLeft;

    // picture: the app's renderer, or VLC's own view
    private VlcPicture picture;
    private SurfaceView subsView;
    private Surface inputSurface;
    private VLCVideoLayout videoLayout;
    private boolean useRenderer;
    private float frameRateSet;
    private int fitIdx = 0;
    private float zoom = 1f;
    private static final String[] FITS = { "contain", "cover", "fill" };
    private static final String[] FIT_NAMES = { "Fit", "Fill (crop)", "Stretch" };
    private boolean memcOff, enhanceOff;

    // theme (from the page; the app's defaults until it has sent one)
    private int accent = 0xFF6EE7D0, onAccent = 0xFF0C0D10, surface = 0xFF16171B, fg = 0xFFE8E8EA, fgDim = 0xFF8B8C93;
    private float round = 1f;
    private Typeface medium, bold;

    private FrameLayout root, videoBox;
    private LinearLayout bar, top, hint, info;
    private ImageView playBtn, hintIcon;
    private TextView curText, durText, titleText, subText, speedBtn, hintText, skipLeft, skipRight, abPill, sleepPill;
    private ProgressBar spinner;
    private SeekBar seek;
    private int scaleIdx = 0;
    private static final MediaPlayer.ScaleType[] SCALES = {
        MediaPlayer.ScaleType.SURFACE_BEST_FIT, MediaPlayer.ScaleType.SURFACE_FIT_SCREEN, MediaPlayer.ScaleType.SURFACE_FILL,
        MediaPlayer.ScaleType.SURFACE_16_9, MediaPlayer.ScaleType.SURFACE_4_3, MediaPlayer.ScaleType.SURFACE_221_1,
        MediaPlayer.ScaleType.SURFACE_235_1, MediaPlayer.ScaleType.SURFACE_ORIGINAL };
    private static final String[] SCALE_NAMES = { "Fit", "Fit screen", "Fill (crop)", "16:9", "4:3", "2.21:1", "2.35:1", "Original size" };
    private static final float[] SPEEDS = { 0.25f, 0.5f, 0.75f, 1f, 1.25f, 1.5f, 1.75f, 2f, 3f };

    private final Runnable hideControls = () -> setControls(false);
    private final Runnable hideHint = () -> fadeOut(hint);
    private final Runnable hideSkip = () -> { fadeOut(skipLeft); fadeOut(skipRight); skipAccum = 0; };
    private final Runnable tick = new Runnable() {
        @Override public void run() {
            if (session == null || session.over) return;
            if (controlsShown && !inPip) { refreshTime(); refreshPills(); }   // nothing to update while hidden
            main.postDelayed(this, 250);
        }
    };

    private long skipAccum;
    private int skipSide;
    private long lastScrub;

    private final BroadcastReceiver pipReceiver = new BroadcastReceiver() {
        @Override public void onReceive(Context c, Intent i) { if (session != null) session.toggle(); }
    };
    private boolean pipReceiverOn;

    public static Intent intent(Context ctx, String uri, String title, String kind, long startMs, String subtitle) {
        return intent(ctx, uri, title, kind, startMs, subtitle, null);
    }

    /** [renderer]: the name of a cast target from {@link VlcEngine#discoverRenderers}, or null to play here. */
    public static Intent intent(Context ctx, String uri, String title, String kind, long startMs, String subtitle, String renderer) {
        return new Intent(ctx, VlcPlayerActivity.class)
            .putExtra("renderer", renderer == null ? "" : renderer)
            .putExtra("uri", uri).putExtra("title", title == null ? "" : title)
            .putExtra("kind", kind == null ? "video" : kind).putExtra("startMs", startMs)
            .putExtra("sub", subtitle == null ? "" : subtitle)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_ANIMATION);
    }

    /** Remembers the page's theme ({accent, onAccent, surface, text, textDim, round}) for this screen. */
    static void saveTheme(Context ctx, String json) {
        if (json == null || json.length() < 3) return;
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString("theme", json).apply();
    }

    private void loadTheme() {
        String json = prefs.getString("theme", null);
        if (json != null) {
            try {
                JSONObject o = new JSONObject(json);
                accent = color(o.optString("accent"), accent);
                surface = color(o.optString("surface"), surface);
                fg = color(o.optString("text"), fg);
                fgDim = color(o.optString("textDim"), fgDim);
                round = (float) Math.max(0, Math.min(2.5, o.optDouble("round", 1)));
                String oa = o.optString("onAccent");
                onAccent = oa.isEmpty() ? contrastOn(accent) : color(oa, contrastOn(accent));
            } catch (Exception ignored) {}
        }
        // A light theme's surface would put dark text on a black video screen: keep the sheets dark and the text light.
        if (lum(surface) > 0.45) { surface = 0xFF16171B; fg = 0xFFE8E8EA; fgDim = 0xFF8B8C93; }
        if (lum(fg) < 0.5) fg = 0xFFE8E8EA;
        if (Build.VERSION.SDK_INT >= 28) {
            medium = Typeface.create(Typeface.DEFAULT, 600, false);
            bold = Typeface.create(Typeface.DEFAULT, 700, false);
        } else {
            medium = Typeface.create("sans-serif-medium", Typeface.NORMAL);
            bold = Typeface.DEFAULT_BOLD;
        }
    }

    private static int color(String s, int fb) {
        try { return s == null || s.isEmpty() ? fb : (Color.parseColor(s) | 0xFF000000); } catch (Exception e) { return fb; }
    }
    private static double lum(int c) { return (0.2126 * Color.red(c) + 0.7152 * Color.green(c) + 0.0722 * Color.blue(c)) / 255.0; }
    private static int contrastOn(int c) { return lum(c) > 0.55 ? 0xFF0C0D10 : 0xFFFFFFFF; }
    private static int alpha(int c, float a) { return (c & 0x00FFFFFF) | (Math.round(a * 255) << 24); }

    private int dp(float v) { return (int) TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics()); }
    private float r(float v) { return dp(v) * round; }

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        Intent in = getIntent();
        // From the notification / lock screen: show the session that is already playing.
        if (in.getBooleanExtra("resume", false)) session = VlcSession.current;
        else session = VlcSession.start(this, in);
        if (session == null) { finish(); return; }
        current = this;
        session.addListener(this);
        prefs = getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        loadTheme();
        Window w = getWindow();
        w.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        w.setBackgroundDrawable(new ColorDrawable(Color.BLACK));
        if (Build.VERSION.SDK_INT >= 28)
            w.getAttributes().layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        if (Build.VERSION.SDK_INT >= 30) w.setDecorFitsSystemWindows(false);
        // Once: the black-screen check of an earlier version may have switched this on by itself (it no longer saves it)
        if (!prefs.getBoolean("vlcOwnViewReset1", false)) prefs.edit().remove("vlcOwnView").putBoolean("vlcOwnViewReset1", true).apply();
        useRenderer = session.isLocalVideo() && !prefs.getBoolean("vlcOwnView", false) && !session.spherical;
        buildUi();
        attachVideo();
        onPicture();
        refreshState();
        refreshBuffering();
        main.post(tick);
        bump();
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        // A new file while the screen is up: start it (resume intents just bring the screen forward).
        if (intent.getBooleanExtra("resume", false) || intent.getStringExtra("uri") == null) return;
        if (session != null) { session.removeListener(this); session.detachViews(); }
        session = VlcSession.start(this, intent);      // ends the old one
        if (session == null) { finish(); return; }
        intent.putExtra("resume", true);              // the rebuilt screen shows this session instead of starting it again
        setIntent(intent);
        recreate();
    }

    // ---------------------------------------------------------------- the picture

    private void buildPicture() {
        videoBox.removeAllViews();
        if (picture != null) { picture.release(); picture = null; }
        inputSurface = null;
        videoLayout = null;
        subsView = null;
        if (useRenderer) {
            try {
                picture = new VlcPicture(this);
                videoBox.addView(picture.getView(), new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
                subsView = new SurfaceView(this);
                subsView.setZOrderMediaOverlay(true);
                subsView.getHolder().setFormat(PixelFormat.TRANSLUCENT);
                videoBox.addView(subsView, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
                picture.onSurface(s -> { inputSurface = s; attachVideo(); return kotlin.Unit.INSTANCE; });
                applyPictureSettings();
                // No surface from the renderer in time (its GL setup failed): VLC's own view instead.
                main.postDelayed(() -> { if (useRenderer && inputSurface == null && session != null && !session.over) switchToOwnView(); }, 2500);
                blackSecs = 0;
                main.removeCallbacks(rendererWatch);
                main.postDelayed(rendererWatch, 1000);
                return;
            } catch (Throwable t) {
                useRenderer = false;
                picture = null;
            }
        }
        videoLayout = new VLCVideoLayout(this);
        videoBox.addView(videoLayout, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    }

    /**
     * Playing with nothing reaching the screen for 3 s: VLC's own view for this video (a safety net; the setting under
     * Picture > Drawn by is left as it is).
     */
    private int blackSecs;
    private final Runnable rendererWatch = new Runnable() {
        @Override public void run() {
            if (!useRenderer || picture == null || session == null || session.over) return;
            if (picture.shown() > 0) return;                       // the picture is getting through
            if (session.isPlaying() && !session.videoHidden) blackSecs++;
            if (blackSecs >= 3) {
                switchToOwnView();
                session.restartHere();                             // a fresh video output, made for the new view
                onPicture();
                Toast.makeText(VlcPlayerActivity.this, "No picture from the app's renderer: showing this video with VLC's own view", Toast.LENGTH_LONG).show();
                return;
            }
            main.postDelayed(this, 1000);
        }
    };

    /** What the picture pipeline is doing, to tell where a missing picture gets lost (tap to refresh). */
    private String pictureDetails() {
        StringBuilder b = new StringBuilder();
        b.append(useRenderer ? "App's renderer" : "VLC's own view");
        b.append(" · VLC outputs ").append(session.voutCount);
        if (useRenderer) b.append(" · layout ").append(session.layoutW).append('x').append(session.layoutH);
        if (session.waitingForPicture()) b.append(" · waiting for a surface");
        IMedia.VideoTrack vt = session.videoTrack;
        if (vt != null) b.append(" · track ").append(vt.width).append('x').append(vt.height).append(' ').append(vt.codec);
        else b.append(" · no video track yet");
        if (useRenderer) {
            b.append(" · surface ").append(inputSurface == null ? "none" : inputSurface.isValid() ? "ok" : "invalid");
            if (picture != null) b.append(" · ").append(picture.details());
        } else if (videoLayout != null) {
            b.append(" · view ").append(videoLayout.getWidth()).append('x').append(videoLayout.getHeight());
        }
        return b.toString();
    }

    /** A held video (see VlcSession.beginHold) starts once the renderer shows its first frame. */
    private void watchFirstFrame() {
        if (session == null || !session.holding || !useRenderer || picture == null) return;
        final VlcSession s = session;
        picture.onNextFrame(() -> { s.pictureReady(); return kotlin.Unit.INSTANCE; });
    }

    private void switchToOwnView() {
        if (!useRenderer) return;
        session.detachViews();
        useRenderer = false;
        buildPicture();
        attachVideo();
    }

    /** Hands libVLC the picture's surface (the renderer's, or VLC's own view). */
    private void attachVideo() {
        if (session == null || session.over || !session.isLocalVideo()) return;
        if (useRenderer) {
            if (inputSurface == null) return;
            int w = videoBox.getWidth() > 0 ? videoBox.getWidth() : getResources().getDisplayMetrics().widthPixels;
            int h = videoBox.getHeight() > 0 ? videoBox.getHeight() : getResources().getDisplayMetrics().heightPixels;
            session.attachSurface(inputSurface, subsView, w, h);
            watchFirstFrame();
            if (picture != null) picture.setPlaying(session.isPlaying());
        } else if (videoLayout != null) {
            session.attachViews(videoLayout);
            if (scaleIdx != 0 && session.mp != null) session.mp.setVideoScale(SCALES[scaleIdx]);
        }
    }

    /** Filter, smoothing, enhancement and fit, from the page's settings and what was picked here. */
    private void applyPictureSettings() {
        if (picture == null) return;
        picture.setFilter(filterOps(session.filterId));
        JSONObject m = session.ctx.optJSONObject("memc");
        try {
            JSONObject c = m == null ? new JSONObject() : new JSONObject(m.toString());
            if (memcOff) c.put("mode", "off");
            if (enhanceOff) { c.put("upscale", 0); c.put("sharp", 0); c.put("deband", false); c.put("deblock", false); c.put("anime", false); }
            picture.setMemc(c.toString());
        } catch (Exception e) { picture.setMemc(null); }
        picture.setView(FITS[fitIdx], zoom, zoom);
    }

    private float[] filterOps(String id) {
        JSONObject f = session.ctx.optJSONObject("filter");
        JSONArray ps = f == null ? null : f.optJSONArray("presets");
        if (ps == null || id == null) return null;
        for (int i = 0; i < ps.length(); i++) {
            JSONObject p = ps.optJSONObject(i);
            if (p != null && id.equals(p.optString("id"))) return VlcSession.floats(p.optJSONArray("ops"));
        }
        return null;
    }

    private boolean memcOnInApp() {
        JSONObject m = session.ctx.optJSONObject("memc");
        return m != null && !"off".equals(m.optString("mode", "off"));
    }
    private boolean enhanceOnInApp() {
        JSONObject m = session.ctx.optJSONObject("memc");
        return m != null && (m.optInt("upscale", 0) > 0 || m.optDouble("sharp", 0) > 0 || m.optBoolean("deband") || m.optBoolean("deblock") || m.optBoolean("anime"));
    }

    // ---------------------------------------------------------------- building the screen

    private void buildUi() {
        boolean localVideo = session.isLocalVideo();
        root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);
        videoBox = new FrameLayout(this);
        root.addView(videoBox, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        if (localVideo) buildPicture();
        // libVLC lays subtitles out in the screen area it is told about
        videoBox.addOnLayoutChangeListener((v, l, t, rr, bb, ol, ot, or, ob) -> {
            if (useRenderer && session != null && (rr - l != or - ol || bb - t != ob - ot)) session.setWindowSize(rr - l, bb - t);
        });

        // Audio and casting have no picture here: the title over an accent badge instead.
        info = new LinearLayout(this);
        info.setOrientation(LinearLayout.VERTICAL);
        info.setGravity(Gravity.CENTER_HORIZONTAL);
        info.setPadding(dp(32), 0, dp(32), 0);
        if (!localVideo) {
            ImageView art = new ImageView(this);
            art.setImageDrawable(icon(session.castTo != null ? "cast" : "audio", accent));
            art.setScaleType(ImageView.ScaleType.CENTER_INSIDE);
            art.setPadding(dp(28), dp(28), dp(28), dp(28));
            art.setBackground(rounded(alpha(accent, 0.16f), r(28)));
            info.addView(art, new LinearLayout.LayoutParams(dp(112), dp(112)));
            TextView t = text(session.title, 20, fg, bold);
            t.setGravity(Gravity.CENTER);
            t.setMaxLines(3);
            t.setPadding(0, dp(20), 0, dp(4));
            info.addView(t);
            TextView s = text(session.castTo != null ? "Casting to " + session.castName() : "Playing on the VLC engine", 14, fgDim, null);
            s.setGravity(Gravity.CENTER);
            info.addView(s);
        }
        root.addView(info, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER));

        // touch layer: the app's gesture map, brightness / volume, 360° look-around
        View touch = new View(this);
        touch.setOnTouchListener(new Touch(touch));
        root.addView(touch, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        spinner = new ProgressBar(this);
        spinner.setIndeterminate(true);
        spinner.setIndeterminateTintList(ColorStateList.valueOf(accent));
        spinner.setVisibility(View.GONE);
        root.addView(spinner, new FrameLayout.LayoutParams(dp(52), dp(52), Gravity.CENTER));

        // double-tap bubbles, one per side
        skipLeft = skipBubble();
        skipRight = skipBubble();
        FrameLayout.LayoutParams sl = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER_VERTICAL | Gravity.START);
        sl.setMarginStart(dp(48));
        root.addView(skipLeft, sl);
        FrameLayout.LayoutParams sr = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER_VERTICAL | Gravity.END);
        sr.setMarginEnd(dp(48));
        root.addView(skipRight, sr);

        // gesture readout (brightness, volume, speed, zoom...)
        hint = new LinearLayout(this);
        hint.setGravity(Gravity.CENTER_VERTICAL);
        hint.setPadding(dp(14), dp(8), dp(16), dp(8));
        hint.setBackground(rounded(0xB3000000, r(20)));
        hint.setVisibility(View.GONE);
        hintIcon = new ImageView(this);
        hint.addView(hintIcon, new LinearLayout.LayoutParams(dp(20), dp(20)));
        hintText = text("", 14, Color.WHITE, medium);
        hintText.setPadding(dp(8), 0, 0, 0);
        hint.addView(hintText);
        FrameLayout.LayoutParams hl = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER_HORIZONTAL | Gravity.TOP);
        hl.topMargin = dp(72);
        root.addView(hint, hl);

        // ---- top bar: Back / Close, the title, Hide, PiP, rotate, the menu
        top = new LinearLayout(this);
        top.setOrientation(LinearLayout.HORIZONTAL);
        top.setGravity(Gravity.CENTER_VERTICAL);
        top.setBackground(new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM, new int[] { 0x99000000, 0x4D000000, 0x00000000 }));
        top.addView(iconButton(localVideo ? "back" : "close", localVideo ? "Close" : (session.castTo != null ? "Stop casting" : "Stop"), v -> close()));
        LinearLayout titles = new LinearLayout(this);
        titles.setOrientation(LinearLayout.VERTICAL);
        titles.setPadding(dp(6), 0, dp(6), 0);
        titleText = text(session.title, 16, Color.WHITE, medium);
        titleText.setSingleLine(true);
        titleText.setEllipsize(android.text.TextUtils.TruncateAt.END);
        titleText.setShadowLayer(dp(3), 0, dp(1), 0xE6000000);
        titles.addView(titleText);
        subText = text(session.castTo != null ? "Casting to " + session.castName() : "VLC engine", 12, alpha(Color.WHITE, 0.7f), null);
        subText.setSingleLine(true);
        subText.setShadowLayer(dp(3), 0, dp(1), 0xE6000000);
        titles.addView(subText);
        top.addView(titles, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        if (!localVideo) top.addView(iconButton("hide", "Hide (keeps playing)", v -> finish()));
        if (localVideo) {
            if (Build.VERSION.SDK_INT >= 26 && getPackageManager().hasSystemFeature(android.content.pm.PackageManager.FEATURE_PICTURE_IN_PICTURE))
                top.addView(iconButton("pip", "Picture-in-picture", v -> enterPip()));
            top.addView(iconButton("rotate", "Rotate screen", v -> rotate()));
        }
        top.addView(iconButton("more", "More", v -> more()));
        root.addView(top, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.TOP));

        // ---- bottom: the seek bar, then the buttons
        bar = new LinearLayout(this);
        bar.setOrientation(LinearLayout.VERTICAL);
        bar.setBackground(new GradientDrawable(GradientDrawable.Orientation.BOTTOM_TOP, new int[] { 0xB8000000, 0x59000000, 0x00000000 }));
        LinearLayout seekRow = new LinearLayout(this);
        seekRow.setGravity(Gravity.CENTER_VERTICAL);
        curText = timeLabel(Gravity.START | Gravity.CENTER_VERTICAL);
        seekRow.addView(curText, new LinearLayout.LayoutParams(dp(58), dp(32)));
        seek = new SeekBar(this);
        styleSeek(seek);
        seek.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            @Override public void onProgressChanged(SeekBar s, int p, boolean fromUser) {
                if (!fromUser || session.length <= 0) return;
                long t = session.length * p / 1000;
                curText.setText(fmt(t));
                // a live picture while dragging: key frames only, a few times a second
                long now = SystemClock.uptimeMillis();
                if (session.isLocalVideo() && now - lastScrub > 180) { lastScrub = now; session.seekTo(t, true); }
            }
            @Override public void onStartTrackingTouch(SeekBar s) { userSeeking = true; main.removeCallbacks(hideControls); }
            @Override public void onStopTrackingTouch(SeekBar s) {
                userSeeking = false;
                if (session.length > 0) session.seekTo(session.length * s.getProgress() / 1000, true);
                else if (session.mp != null) session.mp.setPosition(s.getProgress() / 1000f, true);
                bump();
            }
        });
        seekRow.addView(seek, new LinearLayout.LayoutParams(0, dp(32), 1));
        durText = timeLabel(Gravity.END | Gravity.CENTER_VERTICAL);
        seekRow.addView(durText, new LinearLayout.LayoutParams(dp(58), dp(32)));
        bar.addView(seekRow);

        LinearLayout btns = new LinearLayout(this);
        btns.setGravity(Gravity.CENTER_VERTICAL);
        if (session.castTo == null) btns.addView(iconButton("prev", "Previous track", v -> trackCmd("prev")));
        btns.addView(skipButton(false));
        playBtn = iconButton("pause", "Play / pause", v -> session.toggle());
        playBtn.setPadding(dp(6), dp(6), dp(6), dp(6));
        LinearLayout.LayoutParams pl = new LinearLayout.LayoutParams(dp(52), dp(52));
        pl.setMargins(dp(2), 0, dp(2), 0);
        btns.addView(playBtn, pl);
        btns.addView(skipButton(true));
        if (session.castTo == null) btns.addView(iconButton("next", "Next track", v -> trackCmd("next")));
        btns.addView(new View(this), new LinearLayout.LayoutParams(0, 1, 1));
        abPill = pill("A-B", v -> abSheet());
        btns.addView(abPill, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(44)));
        sleepPill = pill("", v -> sleepSheet());
        btns.addView(sleepPill, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(44)));
        speedBtn = pill("1×", v -> pickSpeed());
        speedBtn.setContentDescription("Speed");
        btns.addView(speedBtn, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(44)));
        btns.addView(iconButton("audio", "Audio track", v -> pickAudio()));
        btns.addView(iconButton("subs", "Subtitles", v -> subsSheet()));
        if (localVideo) btns.addView(iconButton("tune", "Picture", v -> pictureSheet()));
        HorizontalScrollView hs = new HorizontalScrollView(this);
        hs.setHorizontalScrollBarEnabled(false);
        hs.setFillViewport(true);
        hs.addView(btns, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        bar.addView(hs);
        root.addView(bar, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM));

        // Keep the controls clear of the camera cut-out and the system bars, without moving when the bars show / hide.
        root.setOnApplyWindowInsetsListener((v, ins) -> { applyInsets(ins); return ins; });

        setContentView(root);
        refreshPills();
        immersive();
    }

    @SuppressWarnings("deprecation")
    private void applyInsets(WindowInsets ins) {
        int l, t, rr, b;
        if (Build.VERSION.SDK_INT >= 30) {
            android.graphics.Insets i = ins.getInsetsIgnoringVisibility(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
            l = i.left; t = i.top; rr = i.right; b = i.bottom;
        } else {
            l = ins.getStableInsetLeft(); t = ins.getStableInsetTop(); rr = ins.getStableInsetRight(); b = ins.getStableInsetBottom();
            if (Build.VERSION.SDK_INT >= 28 && ins.getDisplayCutout() != null) {
                android.view.DisplayCutout c = ins.getDisplayCutout();
                l = Math.max(l, c.getSafeInsetLeft()); t = Math.max(t, c.getSafeInsetTop());
                rr = Math.max(rr, c.getSafeInsetRight()); b = Math.max(b, c.getSafeInsetBottom());
            }
        }
        int side = dp(8);
        top.setPadding(Math.max(side, l + dp(4)), Math.max(dp(6), t), Math.max(side, rr + dp(4)), dp(28));
        bar.setPadding(Math.max(dp(12), l + dp(8)), dp(36), Math.max(dp(12), rr + dp(8)), Math.max(dp(8), b + dp(2)));
    }

    // ---------------------------------------------------------------- widgets in the app's style

    private TextView text(String s, float sp, int color, Typeface tf) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextColor(color);
        t.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp);
        t.setIncludeFontPadding(false);
        if (tf != null) t.setTypeface(tf);
        return t;
    }

    private TextView timeLabel(int gravity) {
        TextView t = text("0:00", 12, Color.WHITE, medium);
        t.setFontFeatureSettings("tnum");              // digits of one width: the label doesn't wobble as it counts
        t.setGravity(gravity);
        t.setShadowLayer(dp(2), 0, dp(1), 0xCC000000);
        return t;
    }

    private TextView pill(String label, View.OnClickListener l) {
        TextView t = text(label, 13, Color.WHITE, medium);
        t.setGravity(Gravity.CENTER);
        t.setPadding(dp(10), 0, dp(10), 0);
        t.setMinWidth(dp(44));
        t.setBackground(pressable(null, r(14)));
        t.setOnClickListener(v -> { l.onClick(v); bump(); });
        return t;
    }

    private Drawable icon(String name, int tint) {
        int id = getResources().getIdentifier("pp_vlc_ic_" + name, "drawable", getPackageName());
        if (id == 0) return null;
        Drawable d = getDrawable(id).mutate();
        d.setTint(tint);
        return d;
    }

    private GradientDrawable rounded(int fill, float radius) {
        GradientDrawable g = new GradientDrawable();
        g.setColor(fill);
        g.setCornerRadius(radius);
        return g;
    }

    /** A ripple in the accent colour over an optional rounded fill. */
    private Drawable pressable(Integer fill, float radius) {
        GradientDrawable mask = rounded(Color.WHITE, radius);
        return new RippleDrawable(ColorStateList.valueOf(alpha(accent, 0.28f)), fill == null ? null : rounded(fill, radius), mask);
    }

    private ImageView iconButton(String name, String label, View.OnClickListener l) {
        ImageView b = new ImageView(this);
        b.setImageDrawable(icon(name, Color.WHITE));
        b.setScaleType(ImageView.ScaleType.FIT_CENTER);
        b.setPadding(dp(10), dp(10), dp(10), dp(10));
        b.setContentDescription(label);
        GradientDrawable mask = new GradientDrawable();
        mask.setShape(GradientDrawable.OVAL);
        mask.setColor(Color.WHITE);
        b.setBackground(new RippleDrawable(ColorStateList.valueOf(alpha(accent, 0.3f)), null, mask));
        b.setLayoutParams(new LinearLayout.LayoutParams(dp(44), dp(44)));
        b.setOnClickListener(v -> { l.onClick(v); bump(); });
        if (Build.VERSION.SDK_INT >= 26) b.setTooltipText(label);
        return b;
    }

    /** Back / on 10 s: the round arrow with "10" in it. */
    private View skipButton(boolean forward) {
        FrameLayout f = new FrameLayout(this);
        ImageView arrow = new ImageView(this);
        arrow.setImageDrawable(icon(forward ? "forward" : "replay", Color.WHITE));
        arrow.setPadding(dp(8), dp(8), dp(8), dp(8));
        f.addView(arrow, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        TextView ten = text("10", 8.5f, Color.WHITE, bold);
        ten.setGravity(Gravity.CENTER);
        FrameLayout.LayoutParams tl = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT);
        tl.topMargin = dp(3);                            // the circle's middle sits a little below the icon's
        f.addView(ten, tl);
        GradientDrawable mask = new GradientDrawable();
        mask.setShape(GradientDrawable.OVAL);
        mask.setColor(Color.WHITE);
        f.setBackground(new RippleDrawable(ColorStateList.valueOf(alpha(accent, 0.3f)), null, mask));
        f.setContentDescription(forward ? "On 10 seconds" : "Back 10 seconds");
        f.setOnClickListener(v -> { skipBy(forward ? SKIP_MS : -SKIP_MS); bump(); });
        f.setLayoutParams(new LinearLayout.LayoutParams(dp(44), dp(44)));
        return f;
    }

    private TextView skipBubble() {
        TextView t = text("", 15, Color.WHITE, bold);
        t.setPadding(dp(18), dp(12), dp(18), dp(12));
        t.setBackground(rounded(0x99000000, r(24)));
        t.setVisibility(View.GONE);
        return t;
    }

    private void styleSeek(SeekBar s) {
        s.setMax(1000);
        s.setSplitTrack(false);
        s.setPadding(dp(10), 0, dp(10), 0);
        if (Build.VERSION.SDK_INT >= 29) { s.setMinHeight(dp(4)); s.setMaxHeight(dp(4)); }
        s.setProgressTintList(ColorStateList.valueOf(accent));
        s.setProgressBackgroundTintList(ColorStateList.valueOf(0x59FFFFFF));
        s.setSecondaryProgressTintList(ColorStateList.valueOf(0x80FFFFFF));
        GradientDrawable thumb = new GradientDrawable();
        thumb.setShape(GradientDrawable.OVAL);
        thumb.setColor(accent);
        thumb.setSize(dp(14), dp(14));
        s.setThumb(thumb);
        s.setThumbOffset(dp(7));
        s.setBackground(null);
    }

    // ---------------------------------------------------------------- session events

    @Override public void changed(int what) {
        switch (what) {
            case VlcSession.CHANGED_STATE:
                refreshState(); refreshBuffering();
                if (picture != null) picture.setPlaying(session.isPlaying());
                updatePipParams();
                break;
            case VlcSession.CHANGED_TIME: refreshTime(); break;
            case VlcSession.CHANGED_PICTURE: onPicture(); refreshBuffering(); break;
            case VlcSession.CHANGED_BUFFER: refreshBuffering(); break;
            case VlcSession.CHANGED_SEEK: if (picture != null) picture.seeked(); break;
            case VlcSession.CHANGED_PLAYER: attachVideo(); break;      // a new player (new subtitle look): show it again
            case VlcSession.CHANGED_HOLD: watchFirstFrame(); refreshTime(); break;
            case VlcSession.CHANGED_SLEEP:
                refreshPills();
                if (session.sleepFired) { Toast.makeText(this, "Sleep timer: stopped", Toast.LENGTH_SHORT).show(); setControls(true); }
                break;
            case VlcSession.CHANGED_OVER:
                if (session != null && session.error != null) Toast.makeText(this, session.error, Toast.LENGTH_LONG).show();
                closing = true;
                finish();
                break;
            default: break;
        }
    }

    private void refreshState() {
        if (playBtn != null) {
            boolean playing = session.isPlaying();
            playBtn.setImageDrawable(icon(playing ? "pause" : "play", Color.WHITE));
            playBtn.setContentDescription(playing ? "Pause" : "Play");
        }
        if (speedBtn != null) {
            speedBtn.setText(speedName(session.rate));
            speedBtn.setTextColor(session.rate == 1f ? Color.WHITE : accent);
        }
        // paused: keep the controls up; playing: let them fade after a while
        if (!session.isPlaying() && !controlsShown && !inPip) setControls(true);
        bump();
    }

    /** The A-B and sleep pills: shown only while they are on, in the accent colour. */
    private void refreshPills() {
        if (abPill == null) return;
        boolean ab = session.abA >= 0 && session.abB > session.abA;
        abPill.setVisibility(ab ? View.VISIBLE : View.GONE);
        abPill.setTextColor(accent);
        String sl = "duration".equals(session.sleepMode) ? "☾ " + Math.max(1, (session.sleepLeftMs() + 59999) / 60000) + " min"
            : "track".equals(session.sleepMode) ? "☾ End" : null;
        sleepPill.setVisibility(sl == null ? View.GONE : View.VISIBLE);
        if (sl != null) { sleepPill.setText(sl); sleepPill.setTextColor(accent); }
    }

    private void refreshBuffering() {
        if (spinner == null || session == null) return;
        boolean show = (session.buffering < 100f || session.holding) && !session.over && !inPip;
        spinner.setVisibility(show ? View.VISIBLE : View.GONE);
    }

    private void onPicture() {
        IMedia.VideoTrack vt = session.videoTrack;
        if (vt == null || !session.isLocalVideo()) return;
        if (session.spherical) {
            // 360° video needs VLC's own view (it draws the look-around itself)
            if (useRenderer) switchToOwnView();
            if (!spherical360Told) { spherical360Told = true; Toast.makeText(this, "360° video: drag to look around", Toast.LENGTH_LONG).show(); }
        }
        boolean sideways = vt.orientation == IMedia.VideoTrack.Orientation.LeftBottom || vt.orientation == IMedia.VideoTrack.Orientation.RightTop;
        if (vt.width > 0 && vt.height > 0) {
            boolean wide = sideways ? vt.height > vt.width : vt.width > vt.height;
            if (!rotatedByUser) setRequestedOrientation(wide ? ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE : ActivityInfo.SCREEN_ORIENTATION_FULL_USER);
        }
        float fps = vt.frameRateNum > 0 && vt.frameRateDen > 0 ? vt.frameRateNum / (float) vt.frameRateDen : 0f;
        if (picture != null) {
            float par = vt.sarNum > 0 && vt.sarDen > 0 ? vt.sarNum / (float) vt.sarDen : 1f;
            if (sideways) picture.setVideo(vt.height, vt.width, 1f / par, fps);
            else picture.setVideo(vt.width, vt.height, par, fps);
        } else {
            matchFrameRate(fps);
        }
        updatePipParams();
    }

    /**
     * VLC's own view: tells Android the video's frame rate, so a 120 Hz screen switches to a whole multiple of it.
     * (The app's renderer does this itself.)
     */
    private void matchFrameRate(float fps) {
        if (Build.VERSION.SDK_INT < 30 || fps < 10 || fps > 121 || Math.abs(fps - frameRateSet) < 0.01f || videoLayout == null) return;
        SurfaceView sv = findSurface(videoLayout);
        if (sv == null) return;
        Surface s = sv.getHolder().getSurface();
        if (s == null || !s.isValid()) { main.postDelayed(() -> matchFrameRate(fps), 300); return; }
        try { s.setFrameRate(fps, Surface.FRAME_RATE_COMPATIBILITY_FIXED_SOURCE); frameRateSet = fps; } catch (Throwable ignored) {}
    }

    private static SurfaceView findSurface(View v) {
        if (v instanceof SurfaceView) return (SurfaceView) v;
        if (v instanceof ViewGroup) {
            ViewGroup g = (ViewGroup) v;
            for (int i = 0; i < g.getChildCount(); i++) { SurfaceView s = findSurface(g.getChildAt(i)); if (s != null) return s; }
        }
        return null;
    }

    // ---------------------------------------------------------------- gestures (the app's gesture map)

    private static final String[] STANDARD_GESTURES = {
        "tapLeft", "none", "tapCenter", "playPause", "tapRight", "none",
        "doubleLeft", "seekBack10", "doubleCenter", "playPause", "doubleRight", "seekFwd10",
        "tripleLeft", "prev", "tripleCenter", "mute", "tripleRight", "next",
        "pinchOut", "zoomIn", "pinchIn", "zoomOut", "twoFingerTap", "playPause",
        "twoSwipeUp", "speedUp", "twoSwipeDown", "speedDown", "twoSwipeLeft", "seekBack60", "twoSwipeRight", "seekFwd60",
        "swipeUp", "volUp", "swipeDown", "volDown", "swipeLeft", "prev", "swipeRight", "next" };

    private boolean gesturesOn() {
        JSONObject g = session.ctx.optJSONObject("gestures");
        return g == null || g.optBoolean("on", true);
    }

    private String gesture(String slot) {
        JSONObject g = session.ctx.optJSONObject("gestures");
        JSONObject map = g == null ? null : g.optJSONObject("map");
        if (map != null && map.has(slot)) return map.optString(slot, "none");
        for (int i = 0; i < STANDARD_GESTURES.length; i += 2) if (STANDARD_GESTURES[i].equals(slot)) return STANDARD_GESTURES[i + 1];
        return "none";
    }

    /**
     * Taps (single, double, triple per third of the screen), swipes, pinches and two-finger gestures, run through the
     * app's gesture map. A slow drag up or down changes brightness (left) or volume (right); a quick flick is a swipe.
     * On a 360° video a drag looks around.
     */
    private final class Touch implements View.OnTouchListener {
        private final View v;
        private final ScaleGestureDetector scale;
        private final int slop;
        private VelocityTracker vt;
        private float downX, downY, lastX, lastY, twoX, twoY, startLevel;
        private long downAt;
        private boolean dragging, multi, pinched, twoMoved;
        private int dragMode;           // 0 none, 1 brightness, 2 volume, 3 look around, 4 swipe only
        private int taps;
        private String tapZone;
        private float pinchScale = 1f;
        private final Runnable resolveTaps = () -> { int n = taps; taps = 0; onTaps(n, tapZone); };

        Touch(View v) {
            this.v = v;
            slop = ViewConfiguration.get(VlcPlayerActivity.this).getScaledTouchSlop();
            scale = new ScaleGestureDetector(VlcPlayerActivity.this, new ScaleGestureDetector.SimpleOnScaleGestureListener() {
                @Override public boolean onScaleBegin(ScaleGestureDetector d) { pinchScale = 1f; return true; }
                @Override public boolean onScale(ScaleGestureDetector d) { pinchScale *= d.getScaleFactor(); return true; }
                @Override public void onScaleEnd(ScaleGestureDetector d) {
                    if (pinchScale > 1.15f) { pinched = true; runAction(gesture("pinchOut")); }
                    else if (pinchScale < 0.87f) { pinched = true; runAction(gesture("pinchIn")); }
                }
            });
        }

        private String zone(float x) { float w = v.getWidth(); return x < w / 3f ? "Left" : x > w * 2f / 3f ? "Right" : "Center"; }

        @Override public boolean onTouch(View view, MotionEvent e) {
            if (session == null) return false;
            scale.onTouchEvent(e);
            if (vt == null) vt = VelocityTracker.obtain();
            vt.addMovement(e);
            switch (e.getActionMasked()) {
                case MotionEvent.ACTION_DOWN:
                    downX = lastX = e.getX(); downY = lastY = e.getY(); downAt = SystemClock.uptimeMillis();
                    dragging = false; multi = false; pinched = false; twoMoved = false; dragMode = 0;
                    return true;
                case MotionEvent.ACTION_POINTER_DOWN:
                    if (e.getPointerCount() == 2) {
                        multi = true;
                        twoX = (e.getX(0) + e.getX(1)) / 2; twoY = (e.getY(0) + e.getY(1)) / 2;
                        if (dragMode == 1 || dragMode == 2) restoreLevel();
                        dragMode = 4;
                    }
                    return true;
                case MotionEvent.ACTION_MOVE: {
                    if (multi) {
                        if (e.getPointerCount() >= 2) {
                            float cx = (e.getX(0) + e.getX(1)) / 2, cy = (e.getY(0) + e.getY(1)) / 2;
                            if (Math.hypot(cx - twoX, cy - twoY) > dp(40)) twoMoved = true;
                        }
                        return true;
                    }
                    float dx = e.getX() - downX, dy = e.getY() - downY;
                    if (!dragging && Math.hypot(dx, dy) > slop) {
                        dragging = true;
                        float edge = dp(48);
                        if (session.spherical && session.mp != null) dragMode = 3;
                        else if (!session.isLocalVideo() || downY < edge || downY > v.getHeight() - edge || Math.abs(dy) < Math.abs(dx)) dragMode = 4;
                        else if (downX < v.getWidth() / 2f) { dragMode = 1; startLevel = level = brightness(); }
                        else { dragMode = 2; startLevel = level = volumeLevel(); }
                    }
                    if (dragging) {
                        float mx = e.getX() - lastX, my = e.getY() - lastY;
                        if (dragMode == 3) {
                            float k = 90f / Math.max(1, v.getWidth());
                            session.mp.updateViewpoint(-mx * k, -my * k, 0, 0, false);
                        } else if (dragMode == 1 || dragMode == 2) {
                            level = Math.max(0f, Math.min(1f, level - my / (v.getHeight() * 0.6f)));
                            if (dragMode == 1) setBrightness(level); else setVolume(level);
                            showHint(dragMode == 1 ? "bright" : "volume", Math.round(level * 100) + "%");
                        }
                    }
                    lastX = e.getX(); lastY = e.getY();
                    return true;
                }
                case MotionEvent.ACTION_UP: {
                    long dur = SystemClock.uptimeMillis() - downAt;
                    vt.computeCurrentVelocity(1000);
                    float vx = vt.getXVelocity(), vy = vt.getYVelocity();
                    vt.recycle(); vt = null;
                    main.postDelayed(hideHint, 700);
                    if (!gesturesOn()) { if (!dragging && !multi) setControls(!controlsShown); return true; }
                    if (multi) {
                        if (pinched) return true;
                        float dx = lastX - downX, dy = lastY - downY;
                        if (twoMoved) runAction(gesture(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "twoSwipeRight" : "twoSwipeLeft") : (dy > 0 ? "twoSwipeDown" : "twoSwipeUp")));
                        else if (dur < 350) runAction(gesture("twoFingerTap"));
                        return true;
                    }
                    if (dragging) {
                        if (dragMode == 3) return true;
                        // a flick (fast and short) is a swipe; a slow drag was brightness / volume
                        float dx = e.getX() - downX, dy = e.getY() - downY;
                        boolean flick = dur < 300 && Math.max(Math.abs(vx), Math.abs(vy)) > dp(900);
                        if (flick) {
                            if (dragMode == 1 || dragMode == 2) restoreLevel();
                            runAction(gesture(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "swipeRight" : "swipeLeft") : (dy > 0 ? "swipeDown" : "swipeUp")));
                        }
                        return true;
                    }
                    taps++;
                    tapZone = zone(e.getX());
                    main.removeCallbacks(resolveTaps);
                    main.postDelayed(resolveTaps, taps >= 3 ? 0 : 260);
                    return true;
                }
                case MotionEvent.ACTION_CANCEL:
                    if (vt != null) { vt.recycle(); vt = null; }
                    main.postDelayed(hideHint, 700);
                    return true;
                default: return true;
            }
        }

        private float level;
        private void restoreLevel() {
            if (dragMode == 1) setBrightness(startLevel); else if (dragMode == 2) setVolume(startLevel);
            fadeOut(hint);
        }
    }

    private void onTaps(int n, String zone) {
        if (n <= 0 || zone == null) return;
        String slot = (n == 1 ? "tap" : n == 2 ? "double" : "triple") + zone;
        String action = gesture(slot);
        if (n == 1) {
            // a tap with nothing on it shows / hides the controls; one that does something shows them too
            if ("none".equals(action)) { setControls(!controlsShown); return; }
            runAction(action);
            if (!controlsShown) setControls(true);
            return;
        }
        if (n == 2 && action.startsWith("seek")) {        // double-tap skipping adds up, with a bubble on its side
            long ms = seekMs(action);
            if (ms != 0) { doubleTapSkip(ms); return; }
        }
        runAction(action);
    }

    private static long seekMs(String a) {
        switch (a) {
            case "seekFwd10": return 10000; case "seekBack10": return -10000;
            case "seekFwd30": return 30000; case "seekBack30": return -30000;
            case "seekFwd60": return 60000; case "seekBack60": return -60000;
            default: return 0;
        }
    }

    /** Runs one of the app's gesture actions (see GESTURE_ACTIONS in the page). The page-only ones do nothing here. */
    private void runAction(String a) {
        if (a == null || session == null) return;
        long ms = seekMs(a);
        if (ms != 0) { skipBy(ms); showHint(ms > 0 ? "forward" : "replay", (ms > 0 ? "+" : "−") + Math.abs(ms / 1000) + " s"); return; }
        switch (a) {
            case "playPause": session.toggle(); break;
            case "restart": session.seekTo(0); break;
            case "next": trackCmd("next"); break;
            case "prev": trackCmd("prev"); break;
            case "volUp": case "volDown": {
                float l = Math.max(0f, Math.min(1f, volumeLevel() + ("volUp".equals(a) ? 0.1f : -0.1f)));
                setVolume(l);
                showHint("volume", Math.round(l * 100) + "%");
                break;
            }
            case "mute": {
                if (session.mp == null) break;
                boolean muted = session.mp.getVolume() == 0;
                session.mp.setVolume(muted ? 100 : 0);
                showHint("volume", muted ? "Sound on" : "Muted");
                break;
            }
            case "speedUp": case "speedDown": case "speedReset": {
                float r = "speedReset".equals(a) ? 1f : Math.max(0.25f, Math.min(4f, session.rate + ("speedUp".equals(a) ? 0.25f : -0.25f)));
                session.setRate(r);
                refreshState();
                showHint("forward", speedName(r));
                break;
            }
            case "zoomIn": case "zoomOut": case "zoomReset": case "cycleZoom": {
                if ("zoomReset".equals(a)) { zoom = 1f; fitIdx = 0; }
                else if ("cycleZoom".equals(a)) zoom = zoom >= 1.99f ? 1f : zoom + 0.25f;
                else zoom = Math.max(1f, Math.min(3f, zoom + ("zoomIn".equals(a) ? 0.25f : -0.25f)));
                applyFit();
                showHint("aspect", Math.round(zoom * 100) + "%");
                break;
            }
            case "cycleFit": {
                if (useRenderer) { fitIdx = (fitIdx + 1) % FITS.length; applyFit(); showHint("aspect", FIT_NAMES[fitIdx]); }
                else { scaleIdx = (scaleIdx + 1) % SCALES.length; if (session.mp != null) session.mp.setVideoScale(SCALES[scaleIdx]); showHint("aspect", SCALE_NAMES[scaleIdx]); }
                break;
            }
            case "nextFilter": {
                JSONObject f = session.ctx.optJSONObject("filter");
                JSONArray ps = f == null ? null : f.optJSONArray("presets");
                if (ps == null || ps.length() == 0 || !useRenderer) break;
                int idx = 0;
                for (int i = 0; i < ps.length(); i++) if (ps.optJSONObject(i).optString("id").equals(session.filterId)) idx = i;
                JSONObject p = ps.optJSONObject((idx + 1) % ps.length());
                pickFilter(p.optString("id"));
                showHint("tune", p.optString("label"));
                break;
            }
            case "nextEqPreset": {
                JSONObject eq = session.ctx.optJSONObject("eq");
                JSONArray ps = eq == null ? null : eq.optJSONArray("presets");
                if (ps == null || ps.length() == 0) break;
                int idx = -1;
                for (int i = 0; i < ps.length(); i++) if (sameGains(VlcSession.floats(ps.optJSONObject(i).optJSONArray("gains")), session.eqGains)) idx = i;
                JSONObject p = ps.optJSONObject((idx + 1) % ps.length());
                session.setEq(!"flat".equals(p.optString("id")) || session.eqOn, p.optString("id"), VlcSession.floats(p.optJSONArray("gains")));
                showHint("audio", "EQ: " + p.optString("label"));
                break;
            }
            case "frameFwd": case "frameBack": {
                if (session.mp == null) break;
                session.pause();
                IMedia.VideoTrack vt = session.videoTrack;
                long step = vt != null && vt.frameRateNum > 0 ? Math.max(8, 1000L * vt.frameRateDen / vt.frameRateNum) : 40;
                session.seekTo(session.time() + ("frameFwd".equals(a) ? step : -step), false);
                break;
            }
            case "fullscreen": case "immersive": setControls(!controlsShown); break;
            default: break;
        }
    }

    private static boolean sameGains(float[] a, float[] b) {
        if (a == null || b == null || a.length != b.length) return false;
        for (int i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > 0.01f) return false;
        return true;
    }

    private void doubleTapSkip(long ms) {
        int side = ms < 0 ? -1 : 1;
        if (skipSide != side) skipAccum = 0;
        skipSide = side;
        skipAccum += Math.abs(ms);
        skipBy(ms);
        TextView b = side < 0 ? skipLeft : skipRight;
        (side < 0 ? skipRight : skipLeft).setVisibility(View.GONE);
        b.setText((side < 0 ? "« −" : "+") + (skipAccum / 1000) + " s" + (side < 0 ? "" : " »"));
        b.animate().cancel();
        b.setAlpha(1f);
        b.setVisibility(View.VISIBLE);
        main.removeCallbacks(hideSkip);
        main.postDelayed(hideSkip, 800);
    }

    private void skipBy(long ms) {
        session.skip(ms);
        refreshTime();
    }

    /** Previous / next track: the page plays it (in its own player, or here again if it needs VLC). */
    private void trackCmd(String c) {
        session.cmd = c;
        close();
    }

    private float brightness() {
        float b = getWindow().getAttributes().screenBrightness;
        if (b >= 0) return b;
        try { return Settings.System.getInt(getContentResolver(), Settings.System.SCREEN_BRIGHTNESS) / 255f; } catch (Exception e) { return 0.5f; }
    }

    private void setBrightness(float b) {
        WindowManager.LayoutParams lp = getWindow().getAttributes();
        lp.screenBrightness = Math.max(0.01f, b);       // this screen only; the phone's setting comes back on leaving
        getWindow().setAttributes(lp);
    }

    private float volumeLevel() {
        AudioManager am = (AudioManager) getSystemService(AUDIO_SERVICE);
        int max = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC);
        return max <= 0 ? 0 : am.getStreamVolume(AudioManager.STREAM_MUSIC) / (float) max;
    }

    private void setVolume(float f) {
        AudioManager am = (AudioManager) getSystemService(AUDIO_SERVICE);
        int max = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC);
        int want = Math.round(f * max);
        if (want != am.getStreamVolume(AudioManager.STREAM_MUSIC)) am.setStreamVolume(AudioManager.STREAM_MUSIC, want, 0);
    }

    private void showHint(String iconName, String label) {
        main.removeCallbacks(hideHint);
        hintIcon.setImageDrawable(icon(iconName, accent));
        hintText.setText(label);
        hint.animate().cancel();
        hint.setAlpha(1f);
        hint.setVisibility(View.VISIBLE);
        main.postDelayed(hideHint, 1200);
    }

    private void fadeOut(View v) {
        if (v == null || v.getVisibility() != View.VISIBLE) return;
        v.animate().alpha(0f).setDuration(180).withEndAction(() -> { v.setVisibility(View.GONE); v.setAlpha(1f); }).start();
    }

    // ---------------------------------------------------------------- controls

    private void setControls(boolean on) {
        if (bar == null) return;
        if (inPip) on = false;
        controlsShown = on;
        for (View v : new View[] { top, bar }) {
            v.animate().cancel();
            if (on) {
                if (v.getVisibility() != View.VISIBLE) { v.setAlpha(0f); v.setVisibility(View.VISIBLE); }
                v.animate().alpha(1f).setDuration(160).start();
            } else {
                v.animate().alpha(0f).setDuration(220).withEndAction(() -> v.setVisibility(View.INVISIBLE)).start();
            }
        }
        if (on) { refreshTime(); refreshPills(); bump(); } else immersive();
    }

    /** Keeps the controls up for a few more seconds (only over a playing video; audio and casting keep them). */
    private void bump() {
        main.removeCallbacks(hideControls);
        if (session != null && session.isLocalVideo() && session.isPlaying() && controlsShown) main.postDelayed(hideControls, 3500);
    }

    private void close() {
        closing = true;
        if (session != null) session.end(false, null);
        finish();
    }

    private void refreshTime() {
        if (session == null || curText == null || userSeeking) return;
        long t = session.time(), len = session.length;
        curText.setText(fmt(t));
        durText.setText(len > 0 ? fmt(len) : "--:--");
        int p = len > 0 ? (int) (t * 1000 / len) : (session.mp != null ? (int) (session.mp.getPosition() * 1000) : 0);
        if (seek.getProgress() != p) seek.setProgress(p);
        if (len > 0 && session.abA >= 0 && session.abB > session.abA) {
            seek.setSecondaryProgress((int) (session.abB * 1000 / len));     // the loop's end, as a lighter mark
        } else seek.setSecondaryProgress(0);
    }

    private static String fmt(long ms) {
        long s = Math.max(0, ms / 1000), h = s / 3600, m = (s % 3600) / 60;
        return h > 0 ? String.format(Locale.ROOT, "%d:%02d:%02d", h, m, s % 60) : String.format(Locale.ROOT, "%d:%02d", m, s % 60);
    }

    private static String speedName(float r) {
        String s = String.format(Locale.ROOT, "%.2f", r).replaceAll("0+$", "").replaceAll("\\.$", "");
        return s + "×";
    }

    private void applyFit() {
        if (picture != null) picture.setView(FITS[fitIdx], zoom, zoom);
        else if (session.mp != null) session.mp.setScale(zoom <= 1f ? 0f : zoom);
    }

    private boolean rotatedByUser;

    private void rotate() {
        rotatedByUser = true;
        boolean landscape = getResources().getConfiguration().orientation == Configuration.ORIENTATION_LANDSCAPE;
        setRequestedOrientation(landscape ? ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT : ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
    }

    // ---------------------------------------------------------------- bottom sheets

    /** A sheet that slides up from the bottom, in the app's colours. Shown without bringing back the system bars. */
    private Dialog sheet(String title, View body) {
        Dialog d = new Dialog(this);
        d.requestWindowFeature(Window.FEATURE_NO_TITLE);
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(surface);
        float rad = r(20);
        bg.setCornerRadii(new float[] { rad, rad, rad, rad, 0, 0, 0, 0 });
        box.setBackground(bg);
        box.setPadding(0, dp(10), 0, dp(12));
        View grab = new View(this);
        grab.setBackground(rounded(alpha(fg, 0.25f), dp(2)));
        LinearLayout.LayoutParams gl = new LinearLayout.LayoutParams(dp(36), dp(4));
        gl.gravity = Gravity.CENTER_HORIZONTAL;
        gl.bottomMargin = dp(10);
        box.addView(grab, gl);
        if (title != null) {
            TextView t = text(title, 16, fg, bold);
            t.setPadding(dp(20), dp(4), dp(20), dp(10));
            box.addView(t);
        }
        box.addView(body);
        // leave room for the navigation bar
        box.setOnApplyWindowInsetsListener((v, ins) -> {
            int b = Build.VERSION.SDK_INT >= 30
                ? ins.getInsetsIgnoringVisibility(WindowInsets.Type.navigationBars()).bottom
                : ins.getStableInsetBottom();
            v.setPadding(0, dp(10), 0, dp(12) + b);
            return ins;
        });
        d.setContentView(box);
        Window w = d.getWindow();
        if (w != null) {
            w.setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
            int sw = getResources().getDisplayMetrics().widthPixels;
            w.setLayout(Math.min(sw, dp(560)), ViewGroup.LayoutParams.WRAP_CONTENT);
            w.setGravity(Gravity.BOTTOM);
            w.setDimAmount(0.45f);
            w.setWindowAnimations(android.R.style.Animation_InputMethod);
            if (Build.VERSION.SDK_INT >= 28)
                w.getAttributes().layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            if (Build.VERSION.SDK_INT >= 30) w.setDecorFitsSystemWindows(false);
            // not focusable while it opens, so it keeps this screen's full-screen mode; then focusable for keys
            w.addFlags(WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE);
        }
        d.setOnDismissListener(x -> { immersive(); bump(); refreshPills(); });
        d.setOnShowListener(x -> {
            if (w == null) return;
            hideBars(w);
            w.clearFlags(WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE);
        });
        main.removeCallbacks(hideControls);
        return d;
    }

    /** One sheet row: a label, an optional value on the right, marked in the accent colour when [on]. */
    private LinearLayout row(String label, String value, boolean on, View.OnClickListener click, View.OnLongClickListener longClick) {
        LinearLayout row = new LinearLayout(this);
        row.setGravity(Gravity.CENTER_VERTICAL);
        row.setPadding(dp(20), 0, dp(16), 0);
        row.setMinimumHeight(dp(52));
        row.setBackground(pressable(null, 0));
        TextView l = text(label, 15, on ? accent : fg, on ? medium : null);
        l.setMaxLines(2);
        row.addView(l, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        if (value != null && !value.isEmpty()) {
            TextView val = text(value, 14, fgDim, null);
            val.setPadding(dp(12), 0, 0, 0);
            row.addView(val);
        }
        if (on) {
            ImageView ck = new ImageView(this);
            ck.setImageDrawable(icon("check", accent));
            LinearLayout.LayoutParams cl = new LinearLayout.LayoutParams(dp(20), dp(20));
            cl.setMarginStart(dp(12));
            row.addView(ck, cl);
        }
        if (click != null) row.setOnClickListener(click);
        if (longClick != null) row.setOnLongClickListener(longClick);
        return row;
    }

    private ScrollView scroller(LinearLayout list, int rows) {
        ScrollView sc = new ScrollView(this);
        sc.addView(list);
        int maxH = (int) (getResources().getDisplayMetrics().heightPixels * 0.6f);
        sc.setLayoutParams(new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, Math.min(rows * dp(52), maxH)));
        return sc;
    }

    /** One choice per row; [checked] is marked in the accent colour. Picking closes the sheet. */
    private void listSheet(String title, String[] labels, String[] values, int checked, IntConsumer pick) {
        LinearLayout list = new LinearLayout(this);
        list.setOrientation(LinearLayout.VERTICAL);
        Dialog[] holder = new Dialog[1];
        for (int i = 0; i < labels.length; i++) {
            final int k = i;
            list.addView(row(labels[i], values == null ? null : values[i], i == checked,
                v -> { if (holder[0] != null) holder[0].dismiss(); pick.accept(k); }, null),
                new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        }
        holder[0] = sheet(title, scroller(list, labels.length));
        holder[0].show();
    }

    /** A value with − / + steps (audio and subtitle delay). Stays open while adjusting. */
    private void stepSheet(String title, long[] steps, java.util.function.LongSupplier get, java.util.function.LongConsumer set, String unit) {
        LinearLayout body = new LinearLayout(this);
        body.setOrientation(LinearLayout.VERTICAL);
        body.setPadding(dp(16), 0, dp(16), dp(4));
        TextView val = text("", 30, fg, bold);
        val.setGravity(Gravity.CENTER);
        val.setFontFeatureSettings("tnum");
        val.setPadding(0, dp(4), 0, dp(14));
        body.addView(val, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        Runnable show = () -> { long v = get.getAsLong(); val.setText((v > 0 ? "+" : "") + v + " " + unit); val.setTextColor(v == 0 ? fg : accent); };
        show.run();
        LinearLayout row = new LinearLayout(this);
        row.setGravity(Gravity.CENTER);
        for (long st : steps) {
            TextView b = text(st == 0 ? "Reset" : (st > 0 ? "+" : "−") + Math.abs(st), 14, st == 0 ? onAccent : fg, medium);
            b.setGravity(Gravity.CENTER);
            b.setPadding(dp(4), 0, dp(4), 0);
            b.setBackground(pressable(st == 0 ? accent : alpha(fg, 0.08f), r(12)));
            b.setOnClickListener(v -> { set.accept(st == 0 ? 0 : get.getAsLong() + st); show.run(); });
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, dp(44), 1);
            lp.setMargins(dp(3), 0, dp(3), 0);
            row.addView(b, lp);
        }
        body.addView(row);
        TextView note = text("Positive: later than the picture", 12, fgDim, null);
        note.setGravity(Gravity.CENTER);
        note.setPadding(0, dp(12), 0, 0);
        body.addView(note, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        sheet(title, body).show();
    }

    /** A sheet of rows built by [fill], rebuilt after every pick (for sheets that stay open). */
    private void liveSheet(String title, java.util.function.Consumer<LinearLayout> fill) {
        LinearLayout list = new LinearLayout(this);
        list.setOrientation(LinearLayout.VERTICAL);
        fill.accept(list);
        sheet(title, scroller(list, Math.max(list.getChildCount(), 4))).show();
    }

    // ---------------------------------------------------------------- the choices

    private void pickTrack(String title, MediaPlayer.TrackDescription[] tracks, int currentId, IntConsumer pick) {
        if (tracks == null || tracks.length == 0) { Toast.makeText(this, "No " + title.toLowerCase(Locale.ROOT) + " in this file", Toast.LENGTH_SHORT).show(); return; }
        String[] names = new String[tracks.length];
        int checked = -1;
        for (int i = 0; i < tracks.length; i++) {
            names[i] = tracks[i].name == null ? ("Track " + tracks[i].id) : tracks[i].name;
            if (tracks[i].id == currentId) checked = i;
        }
        listSheet(title, names, null, checked, i -> pick.accept(tracks[i].id));
    }

    private void pickAudio() {
        MediaPlayer mp = session.mp;
        if (mp != null) pickTrack("Audio track", mp.getAudioTracks(), mp.getAudioTrack(), id -> mp.setAudioTrack(id));
    }

    /** Subtitles: the tracks, then load a file, sync and look. */
    private void subsSheet() {
        MediaPlayer mp = session.mp;
        if (mp == null) return;
        Dialog[] h = new Dialog[1];
        LinearLayout list = new LinearLayout(this);
        list.setOrientation(LinearLayout.VERTICAL);
        MediaPlayer.TrackDescription[] tracks = mp.getSpuTracks();
        int cur = mp.getSpuTrack();
        if (tracks != null) for (MediaPlayer.TrackDescription t : tracks) {
            String name = t.name == null ? "Track " + t.id : t.name;
            list.addView(row(name, null, t.id == cur, v -> { mp.setSpuTrack(t.id); h[0].dismiss(); }, null));
        }
        list.addView(row("Load subtitle file…", ".srt  .vtt  .ass", false, v -> { h[0].dismiss(); pickSubtitleFile(); }, null));
        list.addView(row("Sync", (mp.getSpuDelay() / 1000) + " ms", false, v -> { h[0].dismiss(); subDelay(); }, null));
        if (session.isLocalVideo()) list.addView(row("Look", "Size, colour, outline…", false, v -> { h[0].dismiss(); subLookSheet(); }, null));
        h[0] = sheet("Subtitles", scroller(list, list.getChildCount()));
        h[0].show();
    }

    private void subDelay() {
        stepSheet("Subtitle sync", new long[] { -500, -100, 0, 100, 500 },
            () -> session.mp == null ? 0 : session.mp.getSpuDelay() / 1000,
            v -> { if (session.mp != null) session.mp.setSpuDelay(v * 1000); }, "ms");
    }

    private static final int PICK_SUB = 41;

    private void pickSubtitleFile() {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")
            .putExtra(Intent.EXTRA_MIME_TYPES, new String[] { "application/x-subrip", "text/vtt", "text/x-ssa", "text/plain", "application/octet-stream", "*/*" });
        try { startActivityForResult(i, PICK_SUB); } catch (Exception e) { Toast.makeText(this, "No file picker on this phone", Toast.LENGTH_SHORT).show(); }
    }

    @Override protected void onActivityResult(int req, int res, Intent data) {
        super.onActivityResult(req, res, data);
        if (req != PICK_SUB || res != RESULT_OK || data == null || data.getData() == null) return;
        Uri u = data.getData();
        // libVLC reads the subtitle from a plain file: copy it into the cache first, off the main thread
        new Thread(() -> {
            String name = "subtitle.srt";
            try (android.database.Cursor c = getContentResolver().query(u, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
                if (c != null && c.moveToFirst()) { String n = c.getString(0); if (n != null && !n.isEmpty()) name = n.replaceAll("[^A-Za-z0-9._ -]", "_"); }
            } catch (Exception ignored) {}
            File dir = new File(getCacheDir(), "pp-vlc-subs");
            dir.mkdirs();
            File f = new File(dir, System.currentTimeMillis() + "-" + name);
            boolean ok = false;
            try (InputStream in = getContentResolver().openInputStream(u); OutputStream out = new FileOutputStream(f)) {
                byte[] buf = new byte[16384];
                int n;
                long total = 0;
                while (in != null && (n = in.read(buf)) > 0 && total < 20_000_000) { out.write(buf, 0, n); total += n; }
                ok = in != null;
            } catch (Exception ignored) {}
            final boolean done = ok;
            main.post(() -> {
                if (!done || session == null || session.over) { Toast.makeText(this, "Couldn't read that file", Toast.LENGTH_SHORT).show(); return; }
                session.addSubtitleFile(f);
                Toast.makeText(this, "Subtitles loaded", Toast.LENGTH_SHORT).show();
            });
        }, "pp-vlc-sub").start();
    }

    /** The app's subtitle look (Subtitles > Look in the app). A change restarts the picture where it is (about a second). */
    private void subLookSheet() {
        liveSheet("Subtitle look", list -> fillSubLook(list));
    }

    private JSONObject subLook() {
        try { return session.sub == null ? new JSONObject().put("size", "m").put("color", "#ffffff").put("font", "default").put("style", new JSONObject()) : new JSONObject(session.sub.toString()); }
        catch (Exception e) { return new JSONObject(); }
    }

    private void fillSubLook(LinearLayout list) {
        list.removeAllViews();
        JSONObject look = subLook();
        JSONObject st = look.optJSONObject("style");
        if (st == null) st = new JSONObject();
        final JSONObject style = st;
        String[][] presets = { { "box", "Box", "100", "0", "0", "70", "0" }, { "outline", "Outline", "100", "3", "3", "0", "1" }, { "cinema", "Cinema", "110", "2", "6", "0", "0" } };
        list.addView(groupLabel("Look"));
        for (String[] p : presets) {
            boolean on = style.optInt("scale", 100) == Integer.parseInt(p[2]) && style.optInt("outline", 0) == Integer.parseInt(p[3])
                && style.optInt("shadow", 0) == Integer.parseInt(p[4]) && style.optInt("bg", 70) == Integer.parseInt(p[5]) && style.optInt("bold", 0) == Integer.parseInt(p[6]);
            list.addView(row(p[1], null, on, v -> {
                try { style.put("scale", Integer.parseInt(p[2])).put("outline", Integer.parseInt(p[3])).put("shadow", Integer.parseInt(p[4])).put("bg", Integer.parseInt(p[5])).put("bold", Integer.parseInt(p[6])); look.put("style", style); } catch (Exception ignored) {}
                applySubLook(look, list);
            }, null));
        }
        list.addView(groupLabel("Size"));
        String[][] sizes = { { "s", "Small" }, { "m", "Medium" }, { "l", "Large" } };
        for (String[] s : sizes) list.addView(row(s[1], null, s[0].equals(look.optString("size", "m")), v -> { put(look, "size", s[0]); applySubLook(look, list); }, null));
        list.addView(groupLabel("Colour"));
        String[][] colors = { { "#ffffff", "White" }, { "#ffeb3b", "Yellow" }, { "#4dd0e1", "Aqua" }, { "#69f0ae", "Green" }, { "#64b5f6", "Blue" }, { "#f48fb1", "Pink" }, { "#ffb74d", "Orange" } };
        for (String[] c : colors) list.addView(row(c[1], null, c[0].equalsIgnoreCase(look.optString("color", "#ffffff")), v -> { put(look, "color", c[0]); applySubLook(look, list); }, null));
        list.addView(groupLabel("Font"));
        String[][] fonts = { { "default", "Sans" }, { "serif", "Serif" }, { "mono", "Mono" }, { "condensed", "Narrow" }, { "impact", "Heavy" }, { "casual", "Casual" } };
        for (String[] f : fonts) list.addView(row(f[1], null, f[0].equals(look.optString("font", "default")), v -> { put(look, "font", f[0]); applySubLook(look, list); }, null));
        list.addView(groupLabel("Text"));
        list.addView(row("Bold", null, style.optInt("bold", 0) != 0, v -> {
            try { style.put("bold", style.optInt("bold", 0) != 0 ? 0 : 1); look.put("style", style); } catch (Exception ignored) {}
            applySubLook(look, list);
        }, null));
    }

    private static void put(JSONObject o, String k, Object v) { try { o.put(k, v); } catch (Exception ignored) {} }

    private TextView groupLabel(String s) {
        TextView t = text(s.toUpperCase(Locale.ROOT), 11, fgDim, medium);
        t.setLetterSpacing(0.08f);
        t.setPadding(dp(20), dp(14), dp(20), dp(4));
        return t;
    }

    private void applySubLook(JSONObject look, LinearLayout list) {
        session.setSubLook(look);
        Toast.makeText(this, "Subtitle look changed", Toast.LENGTH_SHORT).show();
        fillSubLook(list);
    }

    /** Picture: filter, smoothing, enhancement, fit and zoom, and which view draws it. */
    private void pictureSheet() {
        liveSheet("Picture", this::fillPicture);
    }

    private void fillPicture(LinearLayout list) {
        list.removeAllViews();
        list.addView(groupLabel("Picture details"));
        TextView det = text(pictureDetails(), 13, fgDim, null);
        det.setPadding(dp(20), dp(4), dp(16), dp(10));
        det.setOnClickListener(v -> fillPicture(list));
        list.addView(det);
        if (useRenderer) {
            JSONObject f = session.ctx.optJSONObject("filter");
            JSONArray ps = f == null ? null : f.optJSONArray("presets");
            String fl = "Normal";
            if (ps != null) for (int i = 0; i < ps.length(); i++) if (ps.optJSONObject(i).optString("id").equals(session.filterId)) fl = ps.optJSONObject(i).optString("label");
            list.addView(row("Filter", fl, false, v -> filterSheet(), null));
            if (memcOnInApp()) list.addView(row("Motion smoothing (from the app)", memcOff ? "Off" : "On", !memcOff, v -> { memcOff = !memcOff; applyPictureSettings(); fillPicture(list); }, null));
            if (enhanceOnInApp()) list.addView(row("Picture enhance (from the app)", enhanceOff ? "Off" : "On", !enhanceOff, v -> { enhanceOff = !enhanceOff; applyPictureSettings(); fillPicture(list); }, null));
            list.addView(groupLabel("Size"));
            for (int i = 0; i < FITS.length; i++) {
                final int k = i;
                list.addView(row(FIT_NAMES[i], null, fitIdx == i && zoom == 1f, v -> { fitIdx = k; zoom = 1f; applyFit(); fillPicture(list); }, null));
            }
            list.addView(row("Zoom", Math.round(zoom * 100) + "%", zoom > 1f, v -> { zoom = zoom >= 2.9f ? 1f : zoom + 0.25f; applyFit(); fillPicture(list); }, null));
        } else {
            list.addView(groupLabel("Size"));
            for (int i = 0; i < SCALES.length; i++) {
                final int k = i;
                list.addView(row(SCALE_NAMES[i], null, scaleIdx == i, v -> { scaleIdx = k; if (session.mp != null) session.mp.setVideoScale(SCALES[k]); fillPicture(list); }, null));
            }
        }
        list.addView(groupLabel("Drawn by"));
        boolean own = prefs.getBoolean("vlcOwnView", false);
        list.addView(row("The app's renderer: filters, smoothing, enhance", null, !own, v -> setOwnView(false, list), null));
        list.addView(row("VLC's own view", null, own, v -> setOwnView(true, list), null));
    }

    private void setOwnView(boolean own, LinearLayout list) {
        prefs.edit().putBoolean("vlcOwnView", own).apply();
        boolean want = !own && !session.spherical;
        if (want != useRenderer) {
            session.detachViews();
            useRenderer = want;
            buildPicture();
            attachVideo();
            onPicture();
        }
        fillPicture(list);
    }

    private void filterSheet() {
        JSONObject f = session.ctx.optJSONObject("filter");
        JSONArray ps = f == null ? null : f.optJSONArray("presets");
        if (ps == null || ps.length() == 0) { Toast.makeText(this, "No filters from the app", Toast.LENGTH_SHORT).show(); return; }
        String[] names = new String[ps.length()];
        int checked = -1;
        for (int i = 0; i < ps.length(); i++) {
            names[i] = ps.optJSONObject(i).optString("label");
            if (ps.optJSONObject(i).optString("id").equals(session.filterId)) checked = i;
        }
        listSheet("Filter", names, null, checked, k -> pickFilter(ps.optJSONObject(k).optString("id")));
    }

    private void pickFilter(String id) {
        session.setFilter(id);
        if (picture != null) picture.setFilter(filterOps(id));
    }

    private void pickSpeed() {
        String[] names = new String[SPEEDS.length];
        int checked = -1;
        for (int i = 0; i < SPEEDS.length; i++) { names[i] = SPEEDS[i] == 1f ? "Normal" : speedName(SPEEDS[i]); if (Math.abs(SPEEDS[i] - session.rate) < 0.001f) checked = i; }
        listSheet("Speed", names, null, checked, k -> { session.setRate(SPEEDS[k]); refreshState(); });
    }

    private void eqSheet() {
        JSONObject eq = session.ctx.optJSONObject("eq");
        JSONArray ps = eq == null ? null : eq.optJSONArray("presets");
        liveSheet("Equalizer", list -> fillEq(list, ps));
    }

    private void fillEq(LinearLayout list, JSONArray ps) {
        list.removeAllViews();
        list.addView(row("Equalizer", session.eqOn ? "On" : "Off", session.eqOn, v -> { session.setEq(!session.eqOn, null, null); fillEq(list, ps); }, null));
        if (ps == null) return;
        list.addView(groupLabel("Preset"));
        for (int i = 0; i < ps.length(); i++) {
            JSONObject p = ps.optJSONObject(i);
            float[] g = VlcSession.floats(p.optJSONArray("gains"));
            list.addView(row(p.optString("label"), null, session.eqOn && sameGains(g, session.eqGains),
                v -> { session.setEq(true, p.optString("id"), g); fillEq(list, ps); }, null));
        }
    }

    private void abSheet() {
        liveSheet("A-B loop", this::fillAb);
    }

    private void fillAb(LinearLayout list) {
        list.removeAllViews();
        long now = session.time();
        boolean on = session.abA >= 0 && session.abB > session.abA;
        list.addView(row("Set A here", session.abA >= 0 ? "A = " + fmt(session.abA) : fmt(now), false, v -> {
            long t = session.time();
            session.setAb(t, session.abB > t + 50 ? session.abB : -1);
            fillAb(list); refreshPills();
        }, null));
        list.addView(row("Set B here", session.abB >= 0 ? "B = " + fmt(session.abB) : fmt(now), false, v -> {
            long t = session.time();
            if (session.abA < 0) session.setAb(0, t);
            else if (t > session.abA + 50) session.setAb(session.abA, t);
            else Toast.makeText(this, "B has to come after A", Toast.LENGTH_SHORT).show();
            fillAb(list); refreshPills();
        }, null));
        if (on) list.addView(row("Jump to A", null, false, v -> session.seekTo(session.abA), null));
        if (session.abA >= 0 || session.abB >= 0) list.addView(row("Clear the loop", null, false, v -> { session.setAb(-1, -1); fillAb(list); refreshPills(); }, null));
    }

    private void marksSheet() {
        liveSheet("Bookmarks", this::fillMarks);
    }

    private void fillMarks(LinearLayout list) {
        list.removeAllViews();
        long now = session.time();
        list.addView(row("+ Bookmark " + fmt(now), null, false, v -> {
            long t = Math.round(session.time() / 100.0) * 100;
            session.addMark(t, "Bookmark " + (session.marks.length() + 1));
            Toast.makeText(this, "Bookmarked " + fmt(t), Toast.LENGTH_SHORT).show();
            fillMarks(list);
        }, null));
        for (int i = 0; i < session.marks.length(); i++) {
            JSONObject m = session.marks.optJSONObject(i);
            if (m == null) continue;
            final int k = i;
            long t = m.optLong("t");
            list.addView(row(m.optString("label", "Bookmark"), fmt(t), false, v -> session.seekTo(t),
                v -> { session.removeMark(k); Toast.makeText(this, "Bookmark removed", Toast.LENGTH_SHORT).show(); fillMarks(list); return true; }));
        }
        if (session.marks.length() > 0) {
            TextView note = text("Tap to jump · hold to remove", 12, fgDim, null);
            note.setPadding(dp(20), dp(8), dp(20), 0);
            list.addView(note);
        }
    }

    private void sleepSheet() {
        liveSheet("Sleep timer", this::fillSleep);
    }

    private void fillSleep(LinearLayout list) {
        list.removeAllViews();
        boolean off = "off".equals(session.sleepMode);
        list.addView(row("Off", null, off, v -> { session.setSleep(0, true); fillSleep(list); refreshPills(); }, null));
        int[] mins = { 5, 15, 30, 45, 60, 90, 120 };
        for (int m : mins) list.addView(row(m + " minutes", null, false, v -> { session.setSleep(m * 60000L, true); fillSleep(list); refreshPills(); }, null));
        list.addView(row("End of this video", null, "track".equals(session.sleepMode), v -> { session.setSleepEndOfVideo(); fillSleep(list); refreshPills(); }, null));
        if ("duration".equals(session.sleepMode)) {
            TextView note = text("Stops in " + fmt(session.sleepLeftMs()) + (session.sleepFadeSec > 0 ? ", fading out" : ""), 13, accent, medium);
            note.setPadding(dp(20), dp(10), dp(20), 0);
            list.addView(note, 0);
        }
    }

    private void more() {
        MediaPlayer mp = session.mp;
        if (mp == null) return;
        boolean local = session.isLocalVideo();
        List<String> labels = new ArrayList<>(), values = new ArrayList<>();
        List<Runnable> acts = new ArrayList<>();
        if (local) { labels.add("Picture"); values.add("Filter, smoothing, size"); acts.add(this::pictureSheet); }
        labels.add("Equalizer"); values.add(session.eqOn ? "On" : "Off"); acts.add(this::eqSheet);
        labels.add("Speed"); values.add(speedName(session.rate)); acts.add(this::pickSpeed);
        labels.add("A-B loop"); values.add(session.abA >= 0 && session.abB > session.abA ? fmt(session.abA) + " – " + fmt(session.abB) : "Off"); acts.add(this::abSheet);
        labels.add("Bookmarks"); values.add(session.marks.length() > 0 ? String.valueOf(session.marks.length()) : ""); acts.add(this::marksSheet);
        labels.add("Sleep timer"); values.add("duration".equals(session.sleepMode) ? fmt(session.sleepLeftMs()) : "track".equals(session.sleepMode) ? "End of video" : "Off"); acts.add(this::sleepSheet);
        labels.add("Subtitles"); values.add(""); acts.add(this::subsSheet);
        labels.add("Audio delay"); values.add((mp.getAudioDelay() / 1000) + " ms");
        acts.add(() -> stepSheet("Audio delay", new long[] { -100, -10, 0, 10, 100 },
            () -> session.mp == null ? 0 : session.mp.getAudioDelay() / 1000,
            v -> { if (session.mp != null) session.mp.setAudioDelay(v * 1000); }, "ms"));
        labels.add("Chapters"); values.add(""); acts.add(this::chapters);
        if (local) {
            labels.add("Deinterlace (old TV / DVD), this video"); values.add(session.deint ? "On" : "Off");
            acts.add(() -> {
                session.setDeinterlace(!session.deint);
                Toast.makeText(this, session.deint ? "Deinterlacing on for this video (software decoding)" : "Deinterlacing off", Toast.LENGTH_SHORT).show();
            });
        }
        labels.add("Dolby / DTS passthrough to a receiver"); values.add(session.passthrough ? "On" : "Off");
        acts.add(() -> {
            session.setPassthrough(!session.passthrough);
            Toast.makeText(this, session.passthrough
                ? "Passthrough on: Dolby / DTS go untouched to an HDMI or USB receiver that supports them"
                : "Passthrough off", Toast.LENGTH_LONG).show();
        });
        listSheet(null, labels.toArray(new String[0]), values.toArray(new String[0]), -1, k -> acts.get(k).run());
    }

    private void chapters() {
        MediaPlayer mp = session.mp;
        MediaPlayer.Chapter[] ch = mp == null ? null : mp.getChapters(-1);
        if (ch == null || ch.length == 0) { Toast.makeText(this, "No chapters in this file", Toast.LENGTH_SHORT).show(); return; }
        String[] names = new String[ch.length], times = new String[ch.length];
        int now = mp.getChapter();
        for (int i = 0; i < ch.length; i++) {
            names[i] = ch[i].name == null || ch[i].name.isEmpty() ? "Chapter " + (i + 1) : ch[i].name;
            times[i] = fmt(ch[i].timeOffset);
        }
        listSheet("Chapters", names, times, now, k -> session.seekTo(ch[k].timeOffset));
    }

    // ---------------------------------------------------------------- picture-in-picture

    private PictureInPictureParams pipParams() {
        if (Build.VERSION.SDK_INT < 26) return null;
        PictureInPictureParams.Builder b = new PictureInPictureParams.Builder();
        IMedia.VideoTrack vt = session.videoTrack;
        if (vt != null && vt.width > 0 && vt.height > 0) {
            boolean sideways = vt.orientation == IMedia.VideoTrack.Orientation.LeftBottom || vt.orientation == IMedia.VideoTrack.Orientation.RightTop;
            int w = sideways ? vt.height : vt.width, h = sideways ? vt.width : vt.height;
            double ar = Math.max(1 / 2.39, Math.min(2.39, w / (double) h));    // the range Android accepts
            b.setAspectRatio(new Rational((int) Math.round(ar * 1000), 1000));
        }
        boolean playing = session.isPlaying();
        int iconId = getResources().getIdentifier(playing ? "pp_vlc_ic_pause" : "pp_vlc_ic_play", "drawable", getPackageName());
        if (iconId != 0) {
            PendingIntent pi = PendingIntent.getBroadcast(this, 0, new Intent(PIP_TOGGLE).setPackage(getPackageName()),
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
            List<RemoteAction> acts = new ArrayList<>();
            acts.add(new RemoteAction(Icon.createWithResource(this, iconId), playing ? "Pause" : "Play", playing ? "Pause" : "Play", pi));
            b.setActions(acts);
        }
        return b.build();
    }

    private void enterPip() {
        if (Build.VERSION.SDK_INT < 26 || !session.isLocalVideo()) return;
        if (!pipReceiverOn) {
            if (Build.VERSION.SDK_INT >= 33) registerReceiver(pipReceiver, new IntentFilter(PIP_TOGGLE), Context.RECEIVER_NOT_EXPORTED);
            else registerReceiver(pipReceiver, new IntentFilter(PIP_TOGGLE));
            pipReceiverOn = true;
        }
        try { enterPictureInPictureMode(pipParams()); } catch (Exception e) { Toast.makeText(this, "Picture-in-picture is off for this app", Toast.LENGTH_SHORT).show(); }
    }

    private void updatePipParams() {
        if (Build.VERSION.SDK_INT < 26 || !inPip) return;
        try { setPictureInPictureParams(pipParams()); } catch (Exception ignored) {}
    }

    @Override public void onPictureInPictureModeChanged(boolean isInPip, Configuration cfg) {
        super.onPictureInPictureModeChanged(isInPip, cfg);
        inPip = isInPip;
        if (isInPip) {
            main.removeCallbacks(hideControls);
            for (View v : new View[] { top, bar, hint, skipLeft, skipRight, spinner }) if (v != null) { v.animate().cancel(); v.setVisibility(View.INVISIBLE); }
            controlsShown = false;
        } else {
            pipJustLeft = true;        // closed (then onStop follows) or brought back to full screen (then onResume)
            setControls(true);
        }
    }

    // ---------------------------------------------------------------- full screen

    private void immersive() { hideBars(getWindow()); }

    @SuppressWarnings("deprecation")
    private static void hideBars(Window w) {
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController c = w.getInsetsController();
            if (c != null) {
                c.hide(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
                c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            }
        } else {
            w.getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
        }
    }

    @Override public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) immersive();
    }

    @Override public boolean onKeyDown(int keyCode, KeyEvent event) {
        if (session == null) return super.onKeyDown(keyCode, event);
        switch (keyCode) {
            case KeyEvent.KEYCODE_SPACE: case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE: case KeyEvent.KEYCODE_HEADSETHOOK: session.toggle(); return true;
            case KeyEvent.KEYCODE_MEDIA_PLAY: session.play(); return true;
            case KeyEvent.KEYCODE_MEDIA_PAUSE: session.pause(); return true;
            case KeyEvent.KEYCODE_DPAD_LEFT: case KeyEvent.KEYCODE_MEDIA_REWIND: skipBy(-SKIP_MS); return true;
            case KeyEvent.KEYCODE_DPAD_RIGHT: case KeyEvent.KEYCODE_MEDIA_FAST_FORWARD: skipBy(SKIP_MS); return true;
            case KeyEvent.KEYCODE_MEDIA_NEXT: trackCmd("next"); return true;
            case KeyEvent.KEYCODE_MEDIA_PREVIOUS: trackCmd("prev"); return true;
            default: return super.onKeyDown(keyCode, event);
        }
    }

    @Override public void onBackPressed() { close(); }

    // ---------------------------------------------------------------- lifecycle

    @Override protected void onResume() {
        super.onResume();
        pipJustLeft = false;
    }

    @Override protected void onStart() {
        super.onStart();
        if (session == null || session.over || !session.isLocalVideo()) return;
        frameRateSet = 0;
        attachVideo();
        session.hideVideo(false);           // back from the background: the picture again, where the sound has got to
        if (session.videoTrack != null) main.postDelayed(() -> { if (session != null && !session.over) onPicture(); }, 300);
    }

    @Override protected void onStop() {
        super.onStop();
        if (session == null || session.over || !session.isLocalVideo() || isInMultiWindowMode() && !inPip) return;
        if (pipJustLeft) { pipJustLeft = false; close(); return; }   // the picture-in-picture window was closed
        if (inPip) return;
        // Left (Home, another app, screen off): the sound carries on in the background with the notification,
        // as the app does with a video; the picture stops until you come back. A paused video stays paused.
        if (session.isPlaying()) session.hideVideo(true);
        session.detachViews();
    }

    @Override protected void onDestroy() {
        main.removeCallbacksAndMessages(null);
        if (pipReceiverOn) { try { unregisterReceiver(pipReceiver); } catch (Exception ignored) {} pipReceiverOn = false; }
        if (session != null) {
            session.removeListener(this);
            if (!session.over) {
                session.detachViews();
                // Gone without Close (e.g. the system cleared it) and not playing on in the background: end it.
                if (session.isLocalVideo() && !closing && !isChangingConfigurations() && !session.videoHidden) session.end(false, null);
            }
        }
        if (picture != null) { picture.release(); picture = null; }
        if (current == this) current = null;
        super.onDestroy();
    }
}
