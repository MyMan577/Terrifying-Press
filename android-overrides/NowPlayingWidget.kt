package com.pressplay.media

import android.app.Activity
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.BitmapShader
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Shader
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import android.view.View
import android.widget.RemoteViews
import androidx.media3.common.util.UnstableApi

/**
 * The home screen widgets. All three are drawn here.
 *
 * - Now Playing ([NowPlayingWidget]): what is playing, with previous / play-pause / next and a progress line.
 *   Its look follows its size: narrow (cover and play), wide (the classic row), large (adds the time and
 *   10-second skips) or square (the cover filling it, as the Cover widget).
 * - Cover ([CoverWidget]): the cover of what is playing, with its title and play-pause.
 * - Quick Actions ([ActionsWidget]): Shuffle everything, Resume, Random, Sleep 30 and Library.
 *
 * While the playback service is alive, the player buttons drive its player directly. When it is not (the app
 * was closed), play opens the app and resumes what was last played, and the rest opens the app.
 */
@UnstableApi
class NowPlayingWidget : AppWidgetProvider() {

    companion object {
        private const val ACT = "com.pressplay.media.WIDGET_CMD"
        private const val FLAGS = PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        private const val TICK_MS = 2000L
        private val main = Handler(Looper.getMainLooper())

        // main thread only
        private var appCtx: Context? = null
        private var queued = false
        private var lastSig: String? = null
        private var lastPos = 0L
        private var lastAt = 0L
        /** Which layout each Now Playing widget was last drawn with, so the progress tick only touches those that have a progress line. */
        private val drawnWith = HashMap<Int, String>()

        // the cover of the current song, decoded once
        private var artKey: String? = null
        private var cover: Bitmap? = null   // square, for the Cover layout
        private var thumb: Bitmap? = null   // small and rounded, for the rows

        /** Any thread. Redraws every placed widget from the current player state, soon. Cheap no-op when none is placed. */
        fun refresh(ctx: Context) {
            val app = ctx.applicationContext
            main.post {
                appCtx = app
                if (queued) return@post
                queued = true
                main.postDelayed({ queued = false; draw(app, false) }, 120)
            }
        }

        /** Main thread. [force]: draw even if nothing seems to have changed (a widget was just placed or resized). */
        internal fun draw(ctx: Context, force: Boolean) {
            try {
                appCtx = ctx
                val mgr = AppWidgetManager.getInstance(ctx)
                val np = mgr.getAppWidgetIds(ComponentName(ctx, NowPlayingWidget::class.java))
                val cv = mgr.getAppWidgetIds(ComponentName(ctx, CoverWidget::class.java))
                if (np.isEmpty() && cv.isEmpty()) {
                    main.removeCallbacks(tick)
                    val p = PlaybackService.instance?.sessionPlayer()
                    MoreWidgets.onPlayer(ctx, p != null && p.mediaItemCount > 0 && p.playWhenReady)
                    return
                }
                val s = snap(ctx)
                val now = SystemClock.elapsedRealtime()
                // Web videos report their position every second; only a real change (or a seek) needs a redraw.
                val sig = listOf(s.live, s.title, s.artist, s.playing, artKey, s.dur, np.joinToString(), cv.joinToString()).joinToString("|")
                val expected = lastPos + if (s.playing) now - lastAt else 0
                if (!force && sig == lastSig && Math.abs(s.pos - expected) < 1500) return
                lastSig = sig; lastPos = s.pos; lastAt = now
                drawnWith.keys.retainAll(np.toSet())
                for (id in np) {
                    val layout = layoutFor(mgr, id)
                    drawnWith[id] = layout
                    mgr.updateAppWidget(id, build(ctx, layout, s))
                }
                if (cv.isNotEmpty()) mgr.updateAppWidget(cv, build(ctx, "pp_widget_cover", s))
                MoreWidgets.onPlayer(ctx, s.playing)
                main.removeCallbacks(tick)
                if (s.playing && s.dur > 0 && drawnWith.values.any { it != "pp_widget_small" && it != "pp_widget_cover" }) main.postDelayed(tick, TICK_MS)
            } catch (_: Exception) {}
        }

        /** Moves the progress lines along while something plays, without sending the cover again. Slows right down while the screen is off. */
        private val tick = object : Runnable {
            override fun run() {
                val ctx = appCtx ?: return
                try {
                    val p = PlaybackService.instance?.sessionPlayer() ?: return
                    if (!p.isPlaying) return
                    val pm = ctx.getSystemService(Context.POWER_SERVICE) as PowerManager
                    if (!pm.isInteractive) { main.postDelayed(this, 10_000); return }
                    val ids = drawnWith.filterValues { it != "pp_widget_small" && it != "pp_widget_cover" }.keys.toIntArray()
                    if (ids.isEmpty()) return
                    val d = p.duration
                    if (d <= 0) return
                    val v = RemoteViews(ctx.packageName, id(ctx, "pp_widget", "layout"))
                    v.setProgressBar(id(ctx, "pp_w_prog", "id"), 1000, (1000 * p.currentPosition / d).toInt().coerceIn(0, 1000), false)
                    AppWidgetManager.getInstance(ctx).partiallyUpdateAppWidget(ids, v)
                    main.postDelayed(this, TICK_MS)
                } catch (_: Exception) {}
            }
        }

        private fun id(ctx: Context, name: String, type: String) = ctx.resources.getIdentifier(name, type, ctx.packageName)

        /** The layout that suits a Now Playing widget's size (in dp, as the home screen reports it in portrait). */
        private fun layoutFor(mgr: AppWidgetManager, wid: Int): String {
            val o = mgr.getAppWidgetOptions(wid)
            val w = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0).let { if (it <= 0) 250 else it }
            val h = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0).let { if (it <= 0) 60 else it }
            return when {
                w < 200 && h >= 140 -> "pp_widget_cover"
                w < 200 -> "pp_widget_small"
                h >= 160 -> "pp_widget_large"
                else -> "pp_widget"
            }
        }

        private class Snap(val live: Boolean, val title: String?, val artist: String?, val playing: Boolean, val pos: Long, val dur: Long)

        private fun snap(ctx: Context): Snap {
            val p = PlaybackService.instance?.sessionPlayer()
            if (p != null && p.mediaItemCount > 0) {
                val md = p.mediaMetadata
                try {
                    val data = md.artworkData
                    val uri = md.artworkUri
                    val key = when {
                        data != null -> "d" + data.size + ":" + data.contentHashCode()
                        uri != null && (uri.scheme == null || uri.scheme == "file") -> "u" + uri
                        else -> null
                    }
                    if (key != artKey) {
                        artKey = key
                        val full = when {
                            data != null -> decodeBytes(data)
                            key != null -> decodeFile(uri?.path)
                            else -> null
                        }
                        cover = full?.let { square(it, 480) }
                        thumb = cover?.let { rounded(square(it, 160), 0.18f) }
                    }
                } catch (_: Throwable) { artKey = null; cover = null; thumb = null }
                return Snap(true, md.title?.toString(), md.artist?.toString(), p.playWhenReady,
                    p.currentPosition.coerceAtLeast(0), p.duration.let { if (it > 0) it else 0 })
            }
            artKey = null; cover = null; thumb = null
            val prefs = ctx.getSharedPreferences("pp_resume", Context.MODE_PRIVATE)
            return Snap(false, prefs.getString("title", null), prefs.getString("artist", null), false, 0, 0)
        }

        // ---------- covers: read only as many pixels as the widget needs ----------
        private fun sampleFor(w: Int, h: Int, target: Int): Int { var s = 1; while (maxOf(w, h) / (s * 2) >= target) s *= 2; return s }

        private fun decodeFile(path: String?): Bitmap? {
            if (path == null) return null
            val bo = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            BitmapFactory.decodeFile(path, bo)
            return BitmapFactory.decodeFile(path, BitmapFactory.Options().apply { inSampleSize = sampleFor(bo.outWidth, bo.outHeight, 480) })
        }

        private fun decodeBytes(data: ByteArray): Bitmap? {
            val bo = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            BitmapFactory.decodeByteArray(data, 0, data.size, bo)
            return BitmapFactory.decodeByteArray(data, 0, data.size, BitmapFactory.Options().apply { inSampleSize = sampleFor(bo.outWidth, bo.outHeight, 480) })
        }

        /** The middle square of [b], at most [max] pixels a side. */
        private fun square(b: Bitmap, max: Int): Bitmap {
            val side = minOf(b.width, b.height)
            val out = minOf(side, max).coerceAtLeast(1)
            val crop = if (b.width == b.height) b else Bitmap.createBitmap(b, (b.width - side) / 2, (b.height - side) / 2, side, side)
            return if (side == out) crop else Bitmap.createScaledBitmap(crop, out, out, true)
        }

        /** [b] with rounded corners ([r] is the radius as a share of its side). */
        private fun rounded(b: Bitmap, r: Float): Bitmap {
            val out = Bitmap.createBitmap(b.width, b.height, Bitmap.Config.ARGB_8888)
            val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { shader = BitmapShader(b, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP) }
            val rad = b.width * r
            Canvas(out).drawRoundRect(RectF(0f, 0f, b.width.toFloat(), b.height.toFloat()), rad, rad, paint)
            return out
        }

        private fun clock(ms: Long): String {
            val s = ms / 1000
            return if (s >= 3600) "%d:%02d:%02d".format(s / 3600, s / 60 % 60, s % 60) else "%d:%02d".format(s / 60, s % 60)
        }

        // ---------- what a tap does ----------
        /** For the other widgets. */
        internal fun openAppIntent(ctx: Context) = openApp(ctx)
        /** Play-pause: drives the player when one is loaded, else opens the app and resumes. */
        internal fun playIntent(ctx: Context): PendingIntent {
            val p = PlaybackService.instance?.sessionPlayer()
            return if (p != null && p.mediaItemCount > 0) cmd(ctx, "toggle", 12) else WidgetActionActivity.intent(ctx, "resume")
        }
        /** (playing, loaded) */
        internal fun playState(): Pair<Boolean, Boolean> {
            val p = PlaybackService.instance?.sessionPlayer()
            val live = p != null && p.mediaItemCount > 0
            return Pair(live && p!!.playWhenReady, live)
        }

        private fun openApp(ctx: Context): PendingIntent = PendingIntent.getActivity(
            ctx, 10, Intent(ctx, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP), FLAGS
        )

        private fun cmd(ctx: Context, name: String, req: Int): PendingIntent = PendingIntent.getBroadcast(
            ctx, req, Intent(ctx, NowPlayingWidget::class.java).setAction(ACT).putExtra("cmd", name), FLAGS
        )

        private fun build(ctx: Context, layout: String, s: Snap): RemoteViews {
            val v = RemoteViews(ctx.packageName, id(ctx, layout, "layout"))
            val isCover = layout == "pp_widget_cover"
            v.setTextViewText(id(ctx, "pp_w_title", "id"), s.title?.takeUnless { it.isBlank() } ?: "Press Play")
            v.setTextViewText(id(ctx, "pp_w_artist", "id"), s.artist?.takeUnless { it.isBlank() } ?: if (s.live) "" else "Tap play to carry on")

            val artId = id(ctx, "pp_w_art", "id")
            if (isCover) {
                val c = cover
                if (c != null) v.setImageViewBitmap(artId, c) else v.setImageViewResource(artId, 0)
                v.setViewVisibility(id(ctx, "pp_w_note_big", "id"), if (c != null) View.GONE else View.VISIBLE)
            } else {
                val t = thumb
                if (t != null) v.setImageViewBitmap(artId, t) else v.setImageViewResource(artId, id(ctx, "pp_w_note", "drawable"))
            }
            v.setImageViewResource(id(ctx, "pp_w_play", "id"), id(ctx, if (s.playing) "pp_w_ic_pause" else "pp_w_ic_play", "drawable"))

            if (layout == "pp_widget" || layout == "pp_widget_large") {
                val prog = id(ctx, "pp_w_prog", "id")
                v.setProgressBar(prog, 1000, if (s.dur > 0) (1000 * s.pos / s.dur).toInt().coerceIn(0, 1000) else 0, false)
                v.setViewVisibility(prog, if (s.live) View.VISIBLE else View.INVISIBLE)
            }
            if (layout == "pp_widget_large") {
                val el = id(ctx, "pp_w_elapsed", "id")
                val du = id(ctx, "pp_w_dur", "id")
                v.setChronometer(el, SystemClock.elapsedRealtime() - s.pos, null, s.playing && s.live)
                v.setTextViewText(du, if (s.dur > 0) clock(s.dur) else "")
                v.setViewVisibility(el, if (s.live) View.VISIBLE else View.INVISIBLE)
                v.setViewVisibility(du, if (s.live) View.VISIBLE else View.INVISIBLE)
            }

            val open = openApp(ctx)
            v.setOnClickPendingIntent(id(ctx, "pp_w_root", "id"), open)
            if (isCover) v.setOnClickPendingIntent(artId, open)
            // Nothing loaded: play opens the app and carries on with what was last played.
            v.setOnClickPendingIntent(id(ctx, "pp_w_play", "id"), if (s.live) cmd(ctx, "toggle", 12) else WidgetActionActivity.intent(ctx, "resume"))
            val more = mapOf("pp_w_prev" to Pair("prev", 11), "pp_w_next" to Pair("next", 13), "pp_w_back" to Pair("back", 14), "pp_w_fwd" to Pair("fwd", 15))
            if (layout == "pp_widget" || layout == "pp_widget_large") for ((view, c) in more) {
                if ((view == "pp_w_back" || view == "pp_w_fwd") && layout != "pp_widget_large") continue
                v.setOnClickPendingIntent(id(ctx, view, "id"), if (s.live) cmd(ctx, c.first, c.second) else open)
            }
            return v
        }

        internal fun drawAll(ctx: Context) = draw(ctx.applicationContext, true)
    }

    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) { drawAll(context) }

    override fun onAppWidgetOptionsChanged(context: Context, appWidgetManager: AppWidgetManager, appWidgetId: Int, newOptions: Bundle) {
        drawAll(context)   // resized: maybe a different layout now
    }

    override fun onReceive(context: Context, intent: Intent) {
        super.onReceive(context, intent)
        if (intent.action != ACT) return
        try {
            val p = PlaybackService.instance?.sessionPlayer()
            if (p == null || p.mediaItemCount == 0) {
                // The service went away since the widget was drawn: open the app instead.
                context.startActivity(Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            } else when (intent.getStringExtra("cmd")) {
                "toggle" -> if (p.playWhenReady) p.pause() else p.play()
                "next" -> p.seekToNext()
                "prev" -> p.seekToPrevious()
                "back" -> p.seekTo((p.currentPosition - 10_000).coerceAtLeast(0))
                "fwd" -> { val d = p.duration; p.seekTo(if (d > 0) minOf(d - 500, p.currentPosition + 10_000).coerceAtLeast(0) else p.currentPosition + 10_000) }
            }
        } catch (_: Exception) {}
        drawAll(context)
    }
}

/** The Cover widget. Drawn by [NowPlayingWidget], which also answers its play button. */
@UnstableApi
class CoverWidget : AppWidgetProvider() {
    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) { NowPlayingWidget.drawAll(context) }
    override fun onAppWidgetOptionsChanged(context: Context, appWidgetManager: AppWidgetManager, appWidgetId: Int, newOptions: Bundle) { NowPlayingWidget.drawAll(context) }
}

/** The Quick Actions widget: five buttons, each one of the app's actions (see [WidgetActionActivity]). It never changes. */
@UnstableApi
class ActionsWidget : AppWidgetProvider() {
    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        val ctx = context.applicationContext
        fun id(name: String, type: String) = ctx.resources.getIdentifier(name, type, ctx.packageName)
        val v = RemoteViews(ctx.packageName, id("pp_widget_actions", "layout"))
        for (a in listOf("shuffle", "resume", "random", "sleep", "library"))
            v.setOnClickPendingIntent(id("pp_wa_$a", "id"), WidgetActionActivity.intent(ctx, a))
        try { appWidgetManager.updateAppWidget(appWidgetIds, v) } catch (_: Exception) {}
    }
}

/**
 * Runs one of the app's actions for a widget button. This screen is see-through and closes at once.
 * With the app on screen, the page runs it. Otherwise the phone's player does it straight away ([WidgetActions]):
 * Android holds the page while the app is off-screen, so a tap handed to it used to wait until the app was opened.
 * Only what needs the app (Library, an empty library) opens it, and the page runs it there (MainActivity.handleIntent).
 */
@UnstableApi
class WidgetActionActivity : Activity() {
    companion object {
        const val ACTION = "com.pressplay.media.WIDGET_ACTION"
        /** Quick Actions button name -> the page's action name (pp-widgets.js ACTIONS). */
        val PAGE = mapOf("shuffle" to "shuffleall", "resume" to "resume", "random" to "random", "sleep" to "sleep30", "library" to "library")
        /** Page actions with an argument (play a song or a playlist, set the sleep timer), from the other widgets. Anything else is ignored. */
        private val ARG = Regex("^(sleep:\\d{1,3}|track:[A-Za-z0-9_.:-]{1,160}|pl:[A-Za-z0-9_.:-]{1,160}|sleepoff|sleepend|playpause)$")
        /** The page's action for a widget's [act], or null if it is not one. */
        fun page(act: String): String? = PAGE[act] ?: act.takeIf { ARG.matches(it) }
        fun valid(page: String) = page in PAGE.values || ARG.matches(page)

        fun intent(ctx: Context, act: String): PendingIntent = PendingIntent.getActivity(
            ctx, 40,
            Intent(ctx, WidgetActionActivity::class.java).setAction(ACTION).putExtra("act", act)
                .setData(Uri.parse("ppw://act/" + Uri.encode(act)))   // one PendingIntent per action, not one rewritten for each
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_NO_ANIMATION),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )

        /** For list rows: each row fills in its own "act". Mutable so that it can. */
        fun template(ctx: Context): PendingIntent = PendingIntent.getActivity(
            ctx, 41,
            Intent(ctx, WidgetActionActivity::class.java).setAction(ACTION)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_NO_ANIMATION),
            PendingIntent.FLAG_MUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val act = intent?.getStringExtra("act") ?: ""
        val page = page(act)
        if (page != null) {
            val lib = LibraryPlugin.instance
            val onScreen = MainActivity.instance != null && MainActivity.visible
            val pageUp = lib != null && NativePlayerPlugin.instance != null && PlaybackService.instance?.onCommand != null
            when {
                page != "library" && onScreen && pageUp -> lib!!.pushAction(page)   // the page is running: it does it its own way
                WidgetActions.run(this, page) -> {}
                else -> startActivity(Intent(this, MainActivity::class.java).setAction(ACTION).putExtra("act", page)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP))
            }
        }
        finish()
        @Suppress("DEPRECATION") overridePendingTransition(0, 0)
    }
}
