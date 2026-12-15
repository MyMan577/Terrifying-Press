package com.pressplay.media;

import android.app.Activity;
import android.app.Dialog;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ActivityInfo;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.media.AudioManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.util.TypedValue;
import android.view.GestureDetector;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.Surface;
import android.view.SurfaceView;
import android.view.View;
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

import org.json.JSONObject;
import org.videolan.libvlc.MediaPlayer;
import org.videolan.libvlc.interfaces.IMedia;
import org.videolan.libvlc.util.VLCVideoLayout;

import java.util.Locale;
import java.util.function.IntConsumer;

/**
 * The full-screen VLC player: the controls on top of a {@link VlcSession}. Used for files neither the WebView nor
 * ExoPlayer can play (WMV, RealMedia, VC-1, DTS soundtracks, odd AVIs, streams, shares), on request (deinterlace,
 * 360° look-around, passthrough), and as the remote while casting.
 * It is drawn like the app's own player (the page sends its theme colours, see {@link #saveTheme}): Back, the title
 * and the menu on top; the seek bar and the buttons at the bottom, over soft dark fades; choices open as bottom sheets.
 * Gestures: tap shows / hides the controls, double-tap the left or right side skips 10 s back or on, and on a video
 * a drag up or down on the left changes the brightness, on the right the volume (on a 360° video, drag looks around).
 * Closing it ends the playback. Leaving it any other way (Home, the lock screen) keeps a cast or audio going in the
 * background with a notification; a video on this screen pauses.
 */
public class VlcPlayerActivity extends Activity implements VlcSession.Listener {

    static volatile VlcPlayerActivity current;

    private static final String PREFS = "pp_vlc_player";
    private static final long SKIP_MS = 10000;

    private final Handler main = new Handler(Looper.getMainLooper());
    private VlcSession session;
    private VLCVideoLayout videoLayout;
    private boolean userSeeking, closing, spherical360Told, controlsShown = true;
    private float frameRateSet;

    // theme (from the page; the app's defaults until it has sent one)
    private int accent = 0xFF6EE7D0, onAccent = 0xFF0C0D10, surface = 0xFF16171B, fg = 0xFFE8E8EA, fgDim = 0xFF8B8C93;
    private float round = 1f;
    private Typeface medium, bold;

    private FrameLayout root;
    private LinearLayout bar, top, hint, info;
    private ImageView playBtn, hintIcon;
    private TextView curText, durText, titleText, subText, speedBtn, hintText, skipLeft, skipRight;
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
            if (controlsShown) refreshTime();          // nothing to update while the controls are hidden
            main.postDelayed(this, 250);
        }
    };

    // double-tap skipping adds up while the taps keep coming: "−30 s"
    private long skipAccum;
    private int skipSide;
    private long lastScrub;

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
        String json = getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("theme", null);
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
        loadTheme();
        Window w = getWindow();
        w.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        w.setBackgroundDrawable(new ColorDrawable(Color.BLACK));
        if (Build.VERSION.SDK_INT >= 28)
            w.getAttributes().layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        if (Build.VERSION.SDK_INT >= 30) w.setDecorFitsSystemWindows(false);
        buildUi();
        if (session.isLocalVideo()) session.attachViews(videoLayout);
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

    // ---------------------------------------------------------------- building the screen

    private void buildUi() {
        boolean localVideo = session.isLocalVideo();
        root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);
        videoLayout = new VLCVideoLayout(this);
        root.addView(videoLayout, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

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

        // touch layer: tap, double-tap, brightness / volume, 360° look-around
        View touch = new View(this);
        GestureDetector gd = new GestureDetector(this, new Gestures(touch));
        touch.setOnTouchListener((v, e) -> {
            boolean r = gd.onTouchEvent(e);
            int a = e.getActionMasked();
            if (a == MotionEvent.ACTION_UP || a == MotionEvent.ACTION_CANCEL) { dragMode = 0; main.postDelayed(hideHint, 700); }
            return r || a == MotionEvent.ACTION_DOWN;
        });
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

        // brightness / volume readout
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

        // ---- top bar: Back / Close, the title, Hide, the menu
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
                long now = android.os.SystemClock.uptimeMillis();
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
        btns.addView(skipButton(false));
        playBtn = iconButton("pause", "Play / pause", v -> session.toggle());
        playBtn.setPadding(dp(6), dp(6), dp(6), dp(6));
        LinearLayout.LayoutParams pl = new LinearLayout.LayoutParams(dp(52), dp(52));
        pl.setMargins(dp(4), 0, dp(4), 0);
        btns.addView(playBtn, pl);
        btns.addView(skipButton(true));
        btns.addView(new View(this), new LinearLayout.LayoutParams(0, 1, 1));
        speedBtn = text("1×", 13, Color.WHITE, medium);
        speedBtn.setGravity(Gravity.CENTER);
        speedBtn.setPadding(dp(10), 0, dp(10), 0);
        speedBtn.setMinWidth(dp(44));
        speedBtn.setBackground(pressable(null, r(14)));
        speedBtn.setContentDescription("Speed");
        speedBtn.setOnClickListener(v -> { pickSpeed(); bump(); });
        btns.addView(speedBtn, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(44)));
        btns.addView(iconButton("audio", "Audio track", v -> pickAudio()));
        btns.addView(iconButton("subs", "Subtitles", v -> pickSubs()));
        if (localVideo) btns.addView(iconButton("aspect", "Picture size", v -> pickScale()));
        HorizontalScrollView hs = new HorizontalScrollView(this);
        hs.setHorizontalScrollBarEnabled(false);
        hs.setFillViewport(true);
        hs.addView(btns, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        bar.addView(hs);
        root.addView(bar, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM));

        // Keep the controls clear of the camera cut-out and the system bars, without moving when the bars show / hide.
        root.setOnApplyWindowInsetsListener((v, ins) -> { applyInsets(ins); return ins; });

        setContentView(root);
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

    /** A ripple in the accent colour, clipped to a rounded shape (or a circle when [fill] is null and radius < 0). */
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
        f.setOnClickListener(v -> { skipBy(forward ? SKIP_MS : -SKIP_MS, false); bump(); });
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
            case VlcSession.CHANGED_STATE: refreshState(); refreshBuffering(); break;
            case VlcSession.CHANGED_TIME: refreshTime(); break;
            case VlcSession.CHANGED_PICTURE: onPicture(); refreshBuffering(); break;
            case VlcSession.CHANGED_BUFFER: refreshBuffering(); break;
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
        if (!session.isPlaying() && !controlsShown) setControls(true);
        bump();
    }

    private void refreshBuffering() {
        if (spinner == null || session == null) return;
        boolean show = session.buffering < 100f && !session.over;
        spinner.setVisibility(show ? View.VISIBLE : View.GONE);
    }

    private void onPicture() {
        IMedia.VideoTrack vt = session.videoTrack;
        if (vt == null || !session.isLocalVideo()) return;
        if (session.spherical && !spherical360Told) {
            spherical360Told = true;
            Toast.makeText(this, "360° video: drag to look around", Toast.LENGTH_LONG).show();
        }
        if (vt.width > 0 && vt.height > 0) {
            boolean sideways = vt.orientation == IMedia.VideoTrack.Orientation.LeftBottom || vt.orientation == IMedia.VideoTrack.Orientation.RightTop;
            boolean wide = sideways ? vt.height > vt.width : vt.width > vt.height;
            setRequestedOrientation(wide ? ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE : ActivityInfo.SCREEN_ORIENTATION_FULL_USER);
        }
        matchFrameRate(vt);
    }

    /**
     * Tells Android the video's frame rate, so a 120 Hz screen switches to a rate that is a whole multiple of it
     * (24 fps at 120 Hz, 25 / 50 fps at 100 Hz where the screen has it) instead of showing frames for uneven
     * times, which looks like stutter and skipped frames on pans.
     */
    private void matchFrameRate(IMedia.VideoTrack vt) {
        if (Build.VERSION.SDK_INT < 30 || vt.frameRateNum <= 0 || vt.frameRateDen <= 0) return;
        float fps = vt.frameRateNum / (float) vt.frameRateDen;
        if (fps < 10 || fps > 121 || Math.abs(fps - frameRateSet) < 0.01f) return;
        SurfaceView sv = findSurface(videoLayout);
        if (sv == null) return;
        Surface s = sv.getHolder().getSurface();
        if (s == null || !s.isValid()) { main.postDelayed(() -> { if (session != null && session.videoTrack != null) matchFrameRate(session.videoTrack); }, 300); return; }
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

    // ---------------------------------------------------------------- gestures

    /** 0: none yet, 1: brightness, 2: volume, 3: look around (360°), 4: ignored (started at a screen edge). */
    private int dragMode;
    private float dragLevel;

    private final class Gestures extends GestureDetector.SimpleOnGestureListener {
        private final View v;
        Gestures(View v) { this.v = v; }

        @Override public boolean onDown(MotionEvent e) { return true; }

        @Override public boolean onSingleTapConfirmed(MotionEvent e) { setControls(!controlsShown); return true; }

        @Override public boolean onDoubleTap(MotionEvent e) {
            float x = e.getX(), w = v.getWidth();
            if (x < w * 0.38f) doubleTapSkip(-1);
            else if (x > w * 0.62f) doubleTapSkip(1);
            else { session.toggle(); setControls(true); }
            return true;
        }

        @Override public boolean onScroll(MotionEvent e1, MotionEvent e2, float dx, float dy) {
            if (e1 == null || session == null) return false;
            if (dragMode == 0) {
                if (session.spherical && session.mp != null) dragMode = 3;
                else if (!session.isLocalVideo()) dragMode = 4;
                else {
                    // the top and bottom edges belong to the system bars' swipe
                    float edge = dp(48);
                    if (e1.getY() < edge || e1.getY() > v.getHeight() - edge) dragMode = 4;
                    else if (Math.abs(e2.getY() - e1.getY()) < Math.abs(e2.getX() - e1.getX())) dragMode = 4;
                    else if (e1.getX() < v.getWidth() / 2f) { dragMode = 1; dragLevel = brightness(); }
                    else { dragMode = 2; dragLevel = volumeLevel(); }
                }
            }
            if (dragMode == 3) {
                float k = 90f / Math.max(1, v.getWidth());
                session.mp.updateViewpoint(dx * k, dy * k, 0, 0, false);
            } else if (dragMode == 1 || dragMode == 2) {
                dragLevel = Math.max(0f, Math.min(1f, dragLevel + dy / (v.getHeight() * 0.6f)));
                if (dragMode == 1) setBrightness(dragLevel); else setVolume(dragLevel);
                showHint(dragMode == 1 ? "bright" : "volume", Math.round(dragLevel * 100) + "%");
            }
            return true;
        }
    }

    private void doubleTapSkip(int side) {
        if (skipSide != side) skipAccum = 0;
        skipSide = side;
        skipAccum += SKIP_MS;
        skipBy(side * SKIP_MS, true);
        TextView b = side < 0 ? skipLeft : skipRight;
        (side < 0 ? skipRight : skipLeft).setVisibility(View.GONE);
        b.setText((side < 0 ? "« −" : "+") + (skipAccum / 1000) + " s" + (side < 0 ? "" : " »"));
        b.animate().cancel();
        b.setAlpha(1f);
        b.setVisibility(View.VISIBLE);
        main.removeCallbacks(hideSkip);
        main.postDelayed(hideSkip, 800);
    }

    private void skipBy(long ms, boolean quiet) {
        session.skip(ms);
        refreshTime();
        if (!quiet) bump();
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
    }

    private void fadeOut(View v) {
        if (v == null || v.getVisibility() != View.VISIBLE) return;
        v.animate().alpha(0f).setDuration(180).withEndAction(() -> { v.setVisibility(View.GONE); v.setAlpha(1f); }).start();
    }

    // ---------------------------------------------------------------- controls

    private void setControls(boolean on) {
        if (bar == null) return;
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
        if (on) { refreshTime(); bump(); } else immersive();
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
    }

    private static String fmt(long ms) {
        long s = Math.max(0, ms / 1000), h = s / 3600, m = (s % 3600) / 60;
        return h > 0 ? String.format(Locale.ROOT, "%d:%02d:%02d", h, m, s % 60) : String.format(Locale.ROOT, "%d:%02d", m, s % 60);
    }

    private static String speedName(float r) {
        String s = String.format(Locale.ROOT, "%.2f", r).replaceAll("0+$", "").replaceAll("\\.$", "");
        return s + "×";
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
        // leave room for the navigation bar and a side cut-out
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
        d.setOnDismissListener(x -> { immersive(); bump(); });
        d.setOnShowListener(x -> {
            if (w == null) return;
            hideBars(w);
            w.clearFlags(WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE);
        });
        main.removeCallbacks(hideControls);
        return d;
    }

    /** One choice per row; [checked] is marked in the accent colour. Picking closes the sheet unless [stay]. */
    private void listSheet(String title, String[] labels, String[] values, int checked, boolean stay, IntConsumer pick) {
        LinearLayout list = new LinearLayout(this);
        list.setOrientation(LinearLayout.VERTICAL);
        ScrollView sc = new ScrollView(this);
        sc.addView(list);
        Dialog[] holder = new Dialog[1];
        for (int i = 0; i < labels.length; i++) {
            final int k = i;
            LinearLayout row = new LinearLayout(this);
            row.setGravity(Gravity.CENTER_VERTICAL);
            row.setPadding(dp(20), 0, dp(16), 0);
            row.setMinimumHeight(dp(52));
            row.setBackground(pressable(null, 0));
            boolean on = i == checked;
            TextView l = text(labels[i], 15, on ? accent : fg, on ? medium : null);
            l.setMaxLines(2);
            row.addView(l, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
            if (values != null && values[i] != null && !values[i].isEmpty()) {
                TextView val = text(values[i], 14, fgDim, null);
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
            row.setOnClickListener(v -> { if (!stay && holder[0] != null) holder[0].dismiss(); pick.accept(k); });
            list.addView(row, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        }
        int maxH = (int) (getResources().getDisplayMetrics().heightPixels * 0.6f);
        int want = labels.length * dp(52);
        sc.setLayoutParams(new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, Math.min(want, maxH)));
        holder[0] = sheet(title, sc);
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

    // ---------------------------------------------------------------- the choices

    private void pickTrack(String title, MediaPlayer.TrackDescription[] tracks, int currentId, IntConsumer pick) {
        if (tracks == null || tracks.length == 0) { Toast.makeText(this, "No " + title.toLowerCase(Locale.ROOT) + " in this file", Toast.LENGTH_SHORT).show(); return; }
        String[] names = new String[tracks.length];
        int checked = -1;
        for (int i = 0; i < tracks.length; i++) {
            names[i] = tracks[i].name == null ? ("Track " + tracks[i].id) : tracks[i].name;
            if (tracks[i].id == currentId) checked = i;
        }
        listSheet(title, names, null, checked, false, i -> pick.accept(tracks[i].id));
    }

    private void pickAudio() {
        MediaPlayer mp = session.mp;
        if (mp != null) pickTrack("Audio track", mp.getAudioTracks(), mp.getAudioTrack(), id -> mp.setAudioTrack(id));
    }

    private void pickSubs() {
        MediaPlayer mp = session.mp;
        if (mp != null) pickTrack("Subtitles", mp.getSpuTracks(), mp.getSpuTrack(), id -> mp.setSpuTrack(id));
    }

    private void pickScale() {
        if (session.mp == null) return;
        listSheet("Picture size", SCALE_NAMES, null, scaleIdx, false, k -> {
            scaleIdx = k;
            if (session.mp != null) session.mp.setVideoScale(SCALES[k]);
        });
    }

    private void pickSpeed() {
        String[] names = new String[SPEEDS.length];
        int checked = -1;
        for (int i = 0; i < SPEEDS.length; i++) { names[i] = SPEEDS[i] == 1f ? "Normal" : speedName(SPEEDS[i]); if (Math.abs(SPEEDS[i] - session.rate) < 0.001f) checked = i; }
        listSheet("Speed", names, null, checked, false, k -> { session.setRate(SPEEDS[k]); refreshState(); });
    }

    private void more() {
        MediaPlayer mp = session.mp;
        if (mp == null) return;
        boolean local = session.isLocalVideo();
        java.util.List<String> labels = new java.util.ArrayList<>(), values = new java.util.ArrayList<>();
        java.util.List<Runnable> acts = new java.util.ArrayList<>();
        labels.add("Speed"); values.add(speedName(session.rate)); acts.add(this::pickSpeed);
        labels.add("Audio delay"); values.add((mp.getAudioDelay() / 1000) + " ms");
        acts.add(() -> stepSheet("Audio delay", new long[] { -100, -10, 0, 10, 100 },
            () -> session.mp == null ? 0 : session.mp.getAudioDelay() / 1000,
            v -> { if (session.mp != null) session.mp.setAudioDelay(v * 1000); }, "ms"));
        labels.add("Subtitle delay"); values.add((mp.getSpuDelay() / 1000) + " ms");
        acts.add(() -> stepSheet("Subtitle delay", new long[] { -500, -100, 0, 100, 500 },
            () -> session.mp == null ? 0 : session.mp.getSpuDelay() / 1000,
            v -> { if (session.mp != null) session.mp.setSpuDelay(v * 1000); }, "ms"));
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
        listSheet(null, labels.toArray(new String[0]), values.toArray(new String[0]), -1, false, k -> acts.get(k).run());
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
        listSheet("Chapters", names, times, now, false, k -> session.seekTo(ch[k].timeOffset));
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
            case KeyEvent.KEYCODE_DPAD_LEFT: case KeyEvent.KEYCODE_MEDIA_REWIND: skipBy(-SKIP_MS, false); return true;
            case KeyEvent.KEYCODE_DPAD_RIGHT: case KeyEvent.KEYCODE_MEDIA_FAST_FORWARD: skipBy(SKIP_MS, false); return true;
            default: return super.onKeyDown(keyCode, event);
        }
    }

    @Override public void onBackPressed() { close(); }

    // ---------------------------------------------------------------- lifecycle

    @Override protected void onStart() {
        super.onStart();
        if (session != null && !session.over && session.isLocalVideo() && videoLayout != null) {
            session.attachViews(videoLayout);
            frameRateSet = 0;                         // a new surface: tell it the frame rate again
            if (session.videoTrack != null) main.postDelayed(() -> { if (session != null && session.videoTrack != null) matchFrameRate(session.videoTrack); }, 300);
        }
    }

    @Override protected void onStop() {
        super.onStop();
        // A video needs this screen: pause it and let go of the surface. A cast or audio keeps playing (notification).
        if (session != null && !session.over && session.isLocalVideo() && !isInMultiWindowMode()) { session.pause(); session.detachViews(); }
    }

    @Override protected void onDestroy() {
        main.removeCallbacksAndMessages(null);
        if (session != null) {
            session.removeListener(this);
            if (!session.over) {
                session.detachViews();
                // Gone without Close (e.g. the system cleared it): a video cannot carry on without its screen.
                if (session.isLocalVideo() && !closing && !isChangingConfigurations()) session.end(false, null);
            }
        }
        if (current == this) current = null;
        super.onDestroy();
    }
}
