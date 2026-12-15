package com.pressplay.media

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
import android.os.SystemClock
import android.util.LruCache
import android.view.View
import android.widget.RemoteViews
import android.widget.RemoteViewsService
import androidx.media3.common.util.UnstableApi
import org.json.JSONArray
import org.json.JSONObject
import java.util.TimeZone

/**
 * More home screen widgets (the player ones are in NowPlayingWidget.kt):
 *
 * - Up Next ([UpNextWidget]): the songs coming after the one playing. Tap one to jump to it.
 * - Playlists ([PlaylistsWidget]): your playlists with a cover each. Tap one to shuffle it.
 * - Rediscover ([RediscoverWidget]): a song from the library, a new one each day; the dice picks another.
 * - Sleep Timer ([SleepWidget]): a live countdown to when the music stops, and 15 / 30 / 60 / Off.
 * - Streak ([StreakWidget]): days in a row listened, level and hours played.
 *
 * The page owns the queue, playlists, sleep timer and streak, so it sends what these show (see pp-widgets.js,
 * "phone widgets") through [LibraryPlugin.setWidgetData]. That is kept on disk, so the widgets still show the
 * latest state after the app is closed. Rediscover picks from the library copy Android keeps ([Catalog]).
 * Every tap goes through [WidgetActionActivity].
 */
@UnstableApi
object MoreWidgets {
    private const val PREFS = "pp_widgets"
    private val main = Handler(Looper.getMainLooper())

    // main thread only: what each kind was last drawn from, so an unchanged part is not sent again
    private val drawn = HashMap<String, String>()

    fun id(ctx: Context, name: String, type: String) = ctx.resources.getIdentifier(name, type, ctx.packageName)
    private fun prefs(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    private fun ids(ctx: Context, cls: Class<*>): IntArray =
        try { AppWidgetManager.getInstance(ctx).getAppWidgetIds(ComponentName(ctx, cls)) } catch (_: Exception) { IntArray(0) }

    fun data(ctx: Context): JSONObject = try { JSONObject(prefs(ctx).getString("data", null) ?: "{}") } catch (_: Exception) { JSONObject() }

    /** Any thread. The page's latest state for the widgets. Says whether any widget that shows it is on the home screen. */
    fun setData(ctx: Context, json: String): Boolean {
        val app = ctx.applicationContext
        prefs(app).edit().putString("data", json).apply()
        main.post { drawFed(app, false) }
        return wanted(app)
    }

    fun wanted(ctx: Context) = listOf(UpNextWidget::class.java, PlaylistsWidget::class.java, SleepWidget::class.java, StreakWidget::class.java)
        .any { ids(ctx, it).isNotEmpty() }

    /** A widget fed by the page was just placed: ask the page for fresh data now rather than at its next slow check. */
    fun askPage() { try { LibraryPlugin.instance?.wantWidgetData() } catch (_: Exception) {} }

    /** Main thread. Redraws the widgets the page feeds. [force]: also those whose data did not change. */
    fun drawFed(ctx: Context, force: Boolean) {
        val d = data(ctx)
        fun changed(kind: String, part: String): Boolean {
            if (!force && drawn[kind] == part) return false
            drawn[kind] = part; return true
        }
        try { if (changed("up", d.optJSONArray("up").toString() + d.optJSONObject("cur"))) drawList(ctx, "up") } catch (_: Exception) {}
        try { if (changed("pls", d.optJSONArray("pls").toString())) drawList(ctx, "pls") } catch (_: Exception) {}
        try { if (changed("sleep", d.optJSONObject("sleep").toString())) drawSleep(ctx) } catch (_: Exception) {}
        try { if (changed("prog", d.optJSONObject("prog").toString() + today())) drawStreak(ctx) } catch (_: Exception) {}
    }

    // ---------- Up Next and Playlists: scrolling lists (rows come from WidgetListService) ----------
    private fun drawList(ctx: Context, kind: String) {
        val up = kind == "up"
        val wids = ids(ctx, if (up) UpNextWidget::class.java else PlaylistsWidget::class.java)
        if (wids.isEmpty()) return
        val mgr = AppWidgetManager.getInstance(ctx)
        val d = data(ctx)
        val rows = d.optJSONArray(if (up) "up" else "pls") ?: JSONArray()
        val sub = if (up) {
            val cur = d.optJSONObject("cur")?.optString("t", "").orEmpty()
            if (cur.isNotEmpty()) "After $cur" else if (rows.length() == 0) "" else "${rows.length()} songs"
        } else if (rows.length() == 1) "1 playlist" else "${rows.length()} playlists"
        for (wid in wids) {
            val v = RemoteViews(ctx.packageName, id(ctx, if (up) "pp_widget_upnext" else "pp_widget_playlists", "layout"))
            val list = id(ctx, "pp_wl_list", "id")
            val svc = Intent(ctx, WidgetListService::class.java).putExtra("kind", kind)
                .setData(Uri.parse("ppw://list/$kind/$wid"))   // one list per widget, not one shared by all
            @Suppress("DEPRECATION") v.setRemoteAdapter(list, svc)
            v.setEmptyView(list, id(ctx, "pp_wl_empty", "id"))
            v.setPendingIntentTemplate(list, WidgetActionActivity.template(ctx))
            v.setTextViewText(id(ctx, "pp_wl_sub", "id"), sub)
            v.setOnClickPendingIntent(id(ctx, "pp_wl_head", "id"), NowPlayingWidget.openAppIntent(ctx))
            val btn = id(ctx, "pp_wl_btn", "id")
            if (up) {
                val st = NowPlayingWidget.playState()
                v.setImageViewResource(btn, id(ctx, if (st.first) "pp_w_ic_pause" else "pp_w_ic_play", "drawable"))
                v.setOnClickPendingIntent(btn, NowPlayingWidget.playIntent(ctx))
            } else v.setOnClickPendingIntent(btn, WidgetActionActivity.intent(ctx, "shuffle"))
            mgr.updateAppWidget(wid, v)
        }
        mgr.notifyAppWidgetViewDataChanged(wids, id(ctx, "pp_wl_list", "id"))
    }

    /** Main thread. Up Next's play button follows the player (called by NowPlayingWidget whenever it redraws). */
    fun onPlayer(ctx: Context, playing: Boolean) {
        val wids = ids(ctx, UpNextWidget::class.java)
        if (wids.isEmpty()) return
        try {
            val v = RemoteViews(ctx.packageName, id(ctx, "pp_widget_upnext", "layout"))
            val btn = id(ctx, "pp_wl_btn", "id")
            v.setImageViewResource(btn, id(ctx, if (playing) "pp_w_ic_pause" else "pp_w_ic_play", "drawable"))
            v.setOnClickPendingIntent(btn, NowPlayingWidget.playIntent(ctx))
            AppWidgetManager.getInstance(ctx).partiallyUpdateAppWidget(wids, v)
        } catch (_: Exception) {}
    }

    // ---------- Sleep Timer ----------
    private var sleepCtx: Context? = null
    /** When the countdown runs out, show Off even if the page does not get to say so (it is held while the app is hidden). */
    private val sleepEnded = Runnable { drawn.remove("sleep"); sleepCtx?.let { try { drawSleep(it) } catch (_: Exception) {} } }
    private fun drawSleep(ctx: Context) {
        val wids = ids(ctx, SleepWidget::class.java)
        if (wids.isEmpty()) return
        val s = data(ctx).optJSONObject("sleep")
        val mode = s?.optString("mode", "off") ?: "off"
        val end = s?.optLong("end", 0L) ?: 0L
        val now = System.currentTimeMillis()
        val v = RemoteViews(ctx.packageName, id(ctx, "pp_widget_sleep", "layout"))
        val count = id(ctx, "pp_ws_count", "id")
        val state = id(ctx, "pp_ws_state", "id")
        main.removeCallbacks(sleepEnded)
        if (mode == "duration" && end > now) {
            v.setChronometer(count, SystemClock.elapsedRealtime() + (end - now), null, true)
            v.setChronometerCountDown(count, true)
            v.setViewVisibility(count, View.VISIBLE)
            v.setViewVisibility(state, View.GONE)
            sleepCtx = ctx
            main.postDelayed(sleepEnded, end - now + 1500)
        } else {
            v.setViewVisibility(count, View.GONE)
            v.setViewVisibility(state, View.VISIBLE)
            v.setTextViewText(state, when (mode) {
                "track" -> "After this song"
                "tracks" -> s?.optInt("left", 0).let { if (it == 1) "After 1 song" else "After $it songs" }
                else -> "Off"
            })
        }
        v.setOnClickPendingIntent(id(ctx, "pp_w_root", "id"), NowPlayingWidget.openAppIntent(ctx))
        for (k in listOf("15", "30", "60")) v.setOnClickPendingIntent(id(ctx, "pp_ws_$k", "id"), WidgetActionActivity.intent(ctx, "sleep:$k"))
        v.setOnClickPendingIntent(id(ctx, "pp_ws_off", "id"), WidgetActionActivity.intent(ctx, "sleepoff"))
        AppWidgetManager.getInstance(ctx).updateAppWidget(wids, v)
    }

    // ---------- Streak ----------
    /** The day number the page counts streaks in (local days since 1970). */
    private fun today(): Long { val now = System.currentTimeMillis(); return (now + TimeZone.getDefault().getOffset(now)) / 86_400_000L }

    private fun drawStreak(ctx: Context) {
        val wids = ids(ctx, StreakWidget::class.java)
        if (wids.isEmpty()) return
        val p = data(ctx).optJSONObject("prog")
        val v = RemoteViews(ctx.packageName, id(ctx, "pp_widget_streak", "layout"))
        val day = today()
        val last = p?.optLong("lastDay", 0L) ?: 0L
        var streak = p?.optInt("streak", 0) ?: 0
        // Same rule as the page: a streak survives a missed day (and one more per shield).
        if (streak > 0 && (last == 0L || day - last > 2 + (p?.optInt("shield", 0) ?: 0))) streak = 0
        val listened = streak > 0 && last == day
        v.setTextViewText(id(ctx, "pp_wk_count", "id"), streak.toString())
        v.setTextViewText(id(ctx, "pp_wk_flame", "id"), if (streak > 0) "🔥" else "🎧")
        val bits = ArrayList<String>()
        p?.optInt("level", 0)?.let { if (it > 0) bits.add("Level $it") }
        p?.optDouble("hours", 0.0)?.let { if (it >= 0.1) bits.add(if (it < 10) "%.1f h".format(it) else "${it.toInt()} h") }
        p?.optInt("best", 0)?.let { if (it > streak) bits.add("best $it") }
        v.setTextViewText(id(ctx, "pp_wk_stats", "id"), bits.joinToString(" · "))
        v.setTextViewText(id(ctx, "pp_wk_today", "id"), when {
            p == null -> "Play something to start a streak"
            listened -> "Listened today ✓"
            streak > 0 -> "Listen today to keep it going"
            else -> "Listen today to start one"
        })
        v.setOnClickPendingIntent(id(ctx, "pp_w_root", "id"), if (listened) NowPlayingWidget.openAppIntent(ctx) else WidgetActionActivity.intent(ctx, "resume"))
        AppWidgetManager.getInstance(ctx).updateAppWidget(wids, v)
    }

    // ---------- Rediscover ----------
    /** Main thread. [roll]: pick another song now. Otherwise a new one is picked once a day. */
    fun drawRediscover(ctx: Context, roll: Boolean) {
        val wids = ids(ctx, RediscoverWidget::class.java)
        if (wids.isEmpty()) return
        val pr = prefs(ctx)
        val day = today()
        val songs = Catalog.songs(ctx)
        var pick = songs.firstOrNull { it.id == pr.getString("rd_id", null) }
        if (roll || pick == null || pr.getLong("rd_day", -1) != day) {
            val others = songs.filter { it.id != pick?.id }.ifEmpty { songs }
            // Songs with a cover look better on the home screen: pick one of those most of the time.
            val withArt = others.filter { it.art.isNotEmpty() }
            pick = (if (withArt.isNotEmpty() && Math.random() < 0.8) withArt else others).randomOrNull()
            pr.edit().putString("rd_id", pick?.id).putLong("rd_day", day).apply()
        }
        val v = RemoteViews(ctx.packageName, id(ctx, "pp_widget_rediscover", "layout"))
        val art = pick?.art?.takeIf { it.isNotEmpty() }?.let { cover(it.removePrefix("file://"), 480, 0f) }
        val artId = id(ctx, "pp_w_art", "id")
        if (art != null) v.setImageViewBitmap(artId, art) else v.setImageViewResource(artId, 0)
        v.setViewVisibility(id(ctx, "pp_w_note_big", "id"), if (art != null) View.GONE else View.VISIBLE)
        v.setTextViewText(id(ctx, "pp_w_title", "id"), pick?.title?.ifBlank { null } ?: if (pick == null) "Nothing here yet" else "Untitled")
        v.setTextViewText(id(ctx, "pp_w_artist", "id"), pick?.artist ?: "Add music in Press Play")
        v.setOnClickPendingIntent(id(ctx, "pp_wd_roll", "id"), PendingIntent.getBroadcast(ctx, 70,
            Intent(ctx, RediscoverWidget::class.java).setAction(RediscoverWidget.ROLL), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
        val play = if (pick != null) WidgetActionActivity.intent(ctx, "track:" + pick.id) else NowPlayingWidget.openAppIntent(ctx)
        v.setOnClickPendingIntent(id(ctx, "pp_w_play", "id"), play)
        v.setOnClickPendingIntent(id(ctx, "pp_w_root", "id"), play)
        AppWidgetManager.getInstance(ctx).updateAppWidget(wids, v)
    }

    // ---------- covers ----------
    private val thumbs = LruCache<String, Bitmap>(48)

    /** A square cover read from [path], at most [px] a side, corners rounded by [round] of its side. Null if unreadable. */
    fun cover(path: String, px: Int, round: Float): Bitmap? {
        val key = "$path|$px|$round"
        thumbs.get(key)?.let { return it }
        return try {
            val bo = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            BitmapFactory.decodeFile(path, bo)
            if (bo.outWidth <= 0) return null
            var s = 1; while (maxOf(bo.outWidth, bo.outHeight) / (s * 2) >= px) s *= 2
            val b = BitmapFactory.decodeFile(path, BitmapFactory.Options().apply { inSampleSize = s }) ?: return null
            val side = minOf(b.width, b.height)
            var sq = if (b.width == b.height) b else Bitmap.createBitmap(b, (b.width - side) / 2, (b.height - side) / 2, side, side)
            if (side > px) sq = Bitmap.createScaledBitmap(sq, px, px, true)
            val out = if (round <= 0f) sq else {
                val r = Bitmap.createBitmap(sq.width, sq.height, Bitmap.Config.ARGB_8888)
                val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { shader = BitmapShader(sq, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP) }
                val rad = sq.width * round
                Canvas(r).drawRoundRect(RectF(0f, 0f, sq.width.toFloat(), sq.height.toFloat()), rad, rad, paint)
                r
            }
            thumbs.put(key, out); out
        } catch (_: Throwable) { null }
    }
}

/** Fills the Up Next and Playlists lists, a row at a time. */
@UnstableApi
class WidgetListService : RemoteViewsService() {
    override fun onGetViewFactory(intent: Intent): RemoteViewsFactory = Rows(applicationContext, intent.getStringExtra("kind") ?: "up")

    private class Rows(val ctx: Context, val kind: String) : RemoteViewsFactory {
        private var rows: List<JSONObject> = emptyList()
        override fun onCreate() {}
        override fun onDestroy() {}
        override fun onDataSetChanged() {
            val a = MoreWidgets.data(ctx).optJSONArray(if (kind == "up") "up" else "pls") ?: JSONArray()
            rows = (0 until a.length()).mapNotNull { a.optJSONObject(it) }
        }
        override fun getCount() = rows.size
        override fun getLoadingView(): RemoteViews? = null
        override fun getViewTypeCount() = 1
        override fun getItemId(position: Int) = position.toLong()
        override fun hasStableIds() = false

        override fun getViewAt(position: Int): RemoteViews {
            fun id(n: String, t: String) = MoreWidgets.id(ctx, n, t)
            val v = RemoteViews(ctx.packageName, id("pp_widget_list_row", "layout"))
            val r = rows.getOrNull(position) ?: return v
            val up = kind == "up"
            v.setTextViewText(id("pp_wr_title", "id"), r.optString(if (up) "t" else "n").ifBlank { "Untitled" })
            v.setTextViewText(id("pp_wr_sub", "id"), if (up) r.optString("a") else r.optInt("c").let { if (it == 1) "1 song" else "$it songs" })
            val art = r.optString("art").takeIf { it.isNotEmpty() }?.let { MoreWidgets.cover(it.removePrefix("file://"), 120, 0.18f) }
            if (art != null) v.setImageViewBitmap(id("pp_wr_art", "id"), art) else v.setImageViewResource(id("pp_wr_art", "id"), id("pp_w_note", "drawable"))
            v.setImageViewResource(id("pp_wr_icon", "id"), id(if (up) "pp_w_ic_play" else "pp_w_ic_shuffle", "drawable"))
            v.setOnClickFillInIntent(id("pp_wr_root", "id"), Intent().putExtra("act", (if (up) "track:" else "pl:") + r.optString("id")))
            return v
        }
    }
}

/** Fed by the page: draws from what it last sent. When placed, asks the page for fresh data. */
@UnstableApi
abstract class FedWidget : AppWidgetProvider() {
    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        MoreWidgets.drawFed(context.applicationContext, true)
        MoreWidgets.askPage()
    }
    override fun onAppWidgetOptionsChanged(context: Context, appWidgetManager: AppWidgetManager, appWidgetId: Int, newOptions: Bundle) {
        MoreWidgets.drawFed(context.applicationContext, true)
    }
}

@UnstableApi class UpNextWidget : FedWidget()
@UnstableApi class PlaylistsWidget : FedWidget()
@UnstableApi class SleepWidget : FedWidget()
@UnstableApi class StreakWidget : FedWidget()

@UnstableApi
class RediscoverWidget : AppWidgetProvider() {
    companion object { const val ROLL = "com.pressplay.media.REDISCOVER_ROLL" }
    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        try { MoreWidgets.drawRediscover(context.applicationContext, false) } catch (_: Exception) {}
    }
    override fun onReceive(context: Context, intent: Intent) {
        super.onReceive(context, intent)
        if (intent.action == ROLL) try { MoreWidgets.drawRediscover(context.applicationContext, true) } catch (_: Exception) {}
    }
}
