package com.pressplay.media

import android.content.Context
import androidx.media3.common.MediaItem
import androidx.media3.common.util.UnstableApi
import org.json.JSONArray
import org.json.JSONObject

/**
 * Home screen widget buttons, done by the phone's own player without the page.
 *
 * The page owns the queue, playlists and sleep timer, so these buttons used to hand their action to it
 * (LibraryPlugin.pushAction). While the app is off-screen Android holds the page (Samsung freezes it), so the tap
 * waited there and only ran once the app was opened. Now the action runs here at once, from the library copy Android
 * keeps ([Catalog]) and what the page last sent for the widgets ([MoreWidgets.data]): the song starts, the sleep
 * timer is set (PlaybackService.setSleep) and the widgets show it.
 *
 * What was set is left for the page as a hand-off ([take]): the queue that was started (or only "follow", for a song
 * from the page's own Up Next) and the sleep timer. When the
 * page runs again (it is told with "widgetHandoff", and asks again when it starts or comes on screen) it takes that
 * queue as its own and follows the song that is playing, without restarting it, and sets its own sleep timer to the
 * same end. See native-bridge.js (N.takeHandoff) and 28-clip-naming-native-engine-glue.js (hooks.widgetHandoff).
 */
@UnstableApi
object WidgetActions {
    private const val PREFS = "pp_widget_handoff"
    /** The most songs put on the player at once. The page takes the whole queue (the hand-off has all of it) when it runs. */
    private const val MAX_ITEMS = 300
    private val rnd = java.util.Random()

    /**
     * Main thread. Runs [page] (an action as pp-widgets.js names it: shuffleall, resume, random, playpause, sleep30,
     * sleep:N, sleepoff, sleepend, track:ID, pl:ID). False when it needs the app itself: opening the library, an empty
     * library, an alarm ringing or a video playing in the page. Then the caller opens the app with it, as before.
     */
    fun run(ctx: Context, page: String): Boolean {
        val app = ctx.applicationContext
        if (page == "library" || AlarmRing.owns) return false
        if (PlaybackService.instance?.sessionPlayer() is WebMirrorPlayer) return false   // only the page can drive a web video
        return try {
            when {
                page == "playpause" -> playPause(app)
                page == "resume" -> resume(app)
                page == "shuffleall" -> play(app, Catalog.playables(app).shuffled(rnd), 0)
                page == "random" -> Catalog.playables(app).let { all -> all.isNotEmpty() && play(app, all, rnd.nextInt(all.size)) }
                page.startsWith("pl:") -> {
                    val id = page.removePrefix("pl:")
                    play(app, Catalog.playables(app).filter { it.playlistIds.contains(id) }.shuffled(rnd), 0)
                }
                page.startsWith("track:") -> track(app, page.removePrefix("track:"))
                page == "sleep30" -> sleepFor(app, 30)
                page.startsWith("sleep:") -> page.removePrefix("sleep:").toIntOrNull()?.let { it in 1..999 && sleepFor(app, it) } ?: false
                page == "sleepoff" -> sleepOff(app)
                page == "sleepend" -> sleepEnd(app)
                else -> false
            }
        } catch (_: Exception) { false }
    }

    // ---------- playing ----------
    private fun loaded(): Boolean = PlaybackService.instance?.player?.let { it.mediaItemCount > 0 } == true

    private fun playPause(ctx: Context): Boolean {
        val s = PlaybackService.instance
        if (s == null || !loaded()) return resume(ctx)
        val p = s.sessionPlayer() ?: return false
        if (p.playWhenReady) p.pause() else p.play()
        return true
    }

    /** Resume: what is loaded carries on; with nothing loaded, the page's history (newest first) from where it stopped. */
    private fun resume(ctx: Context): Boolean {
        val s = PlaybackService.instance
        if (s != null && loaded()) { s.sessionPlayer()?.play(); return true }
        val byId = Catalog.playables(ctx).associateBy { it.id }
        val hist = ids(MoreWidgets.data(ctx).optJSONArray("hist")).mapNotNull { byId[it] }.distinctBy { it.id }
        val last = ctx.getSharedPreferences("pp_resume", Context.MODE_PRIVATE)
        val lastId = last.getString("id", null)
        val lastUri = last.getString("uri", null)
        val pos = last.getLong("pos", 0L)
        if (hist.isNotEmpty()) {
            val first = hist[0]
            return play(ctx, hist, 0, if (first.id == lastId || first.uri == lastUri) pos else 0L)
        }
        // No history sent yet (the app has not run since this update): the song the player last had.
        val one = byId[lastId] ?: Catalog.playables(ctx).firstOrNull { it.uri == lastUri } ?: return false
        return play(ctx, listOf(one), 0, pos)
    }

    /** A song from Up Next or Rediscover. In the queue: jump to it and keep the queue. Otherwise the library from it on. */
    private fun track(ctx: Context, id: String): Boolean {
        val s = PlaybackService.instance
        if (s != null && loaded()) {
            val p = s.player
            for (k in p.currentMediaItemIndex + 1 until p.mediaItemCount) if (p.getMediaItemAt(k).mediaId == id) {
                s.cancelCrossfade()
                // Reported like the song ending into that one, so the player code moves its place along with it.
                s.xfAdvancing = true
                try { p.seekTo(k, 0L) } finally { s.xfAdvancing = false }
                p.play()
                putHandoff(ctx, "follow", JSONObject().put("at", System.currentTimeMillis()))
                notifyPage()
                return true
            }
        }
        val all = Catalog.playables(ctx)
        val byId = all.associateBy { it.id }
        // The page's Up Next list: play from this song on and let the page keep its own queue (it follows the song).
        val upRows = MoreWidgets.data(ctx).optJSONArray("up") ?: JSONArray()
        val up = (0 until upRows.length()).mapNotNull { upRows.optJSONObject(it)?.optString("id")?.takeIf { v -> v.isNotEmpty() } }
        val at = up.indexOf(id)
        if (at >= 0) {
            val rest = up.drop(at).mapNotNull { byId[it] }
            if (rest.isNotEmpty() && rest[0].id == id) return play(ctx, rest, 0, 0L, handOff = false)
        }
        val k = all.indexOfFirst { it.id == id }
        return k >= 0 && play(ctx, all, k)
    }

    /**
     * Plays [list] from [start] (at [posMs]) on the phone's player, starting the playback service if it is not running.
     * [handOff]: leave the queue for the page to take as its own.
     */
    private fun play(ctx: Context, list: List<Catalog.Item>, start: Int, posMs: Long = 0L, handOff: Boolean = true): Boolean {
        if (list.isEmpty() || start !in list.indices) return false
        val now = System.currentTimeMillis()
        if (handOff) putHandoff(ctx, "queue", JSONObject().put("ids", JSONArray(list.map { it.id })).put("start", start).put("at", now))
        else putHandoff(ctx, "follow", JSONObject().put("at", now))   // the page keeps its queue and only follows the song
        // From the starting song on (the page takes the whole queue when it runs).
        val items: List<MediaItem> = list.subList(start, (start + MAX_ITEMS).coerceAtMost(list.size)).map { Catalog.mediaItem(it) }
        PlaybackService.whenReady(ctx) { s ->
            if (AlarmRing.owns) return@whenReady
            notifyPage()   // before the player moves, so a page that is running takes the queue before it follows the song
            s.cancelCrossfade()
            val p = s.player
            p.setMediaItems(items, 0, posMs.coerceAtLeast(0L))
            p.prepare()
            p.play()
        }
        return true
    }

    // ---------- sleep timer ----------
    /** The fade-out the page's sleep timer is set to (Settings > Sleep timer), in ms. */
    private fun fadeMs(ctx: Context): Long = (MoreWidgets.data(ctx).optDouble("fade", 0.0) * 1000).toLong().coerceIn(0L, 600_000L)

    private fun sleepFor(ctx: Context, minutes: Int): Boolean {
        val ms = minutes * 60_000L
        val end = System.currentTimeMillis() + ms
        PlaybackService.instance?.setSleep(ms, fadeMs(ctx))
        setSleep(ctx, JSONObject().put("mode", "duration").put("end", end))
        return true
    }

    private fun sleepOff(ctx: Context): Boolean {
        PlaybackService.instance?.setSleep(0L, 0L)
        setSleep(ctx, JSONObject().put("mode", "off"))
        return true
    }

    /** Stop at the end of this song: the player stops when what is left of it has played. */
    private fun sleepEnd(ctx: Context): Boolean {
        val s = PlaybackService.instance ?: return false
        val p = s.player
        val d = p.duration
        if (p.mediaItemCount == 0 || d <= 0) return false
        val left = ((d - p.currentPosition) / p.playbackParameters.speed.coerceAtLeast(0.1f)).toLong()
        s.setSleep((left - 150L).coerceAtLeast(1L), 0L)
        setSleep(ctx, JSONObject().put("mode", "track"))
        return true
    }

    /** The widgets show the new timer at once, and the page gets it as a hand-off. */
    private fun setSleep(ctx: Context, sleep: JSONObject) {
        putHandoff(ctx, "sleep", JSONObject(sleep.toString()).put("at", System.currentTimeMillis()))
        val d = MoreWidgets.data(ctx)
        d.put("sleep", JSONObject().put("mode", sleep.optString("mode")).put("end", sleep.optLong("end", 0L)).put("left", 0))
        MoreWidgets.setData(ctx, d.toString())
        notifyPage()
    }

    // ---------- the hand-off to the page ----------
    @Synchronized private fun putHandoff(ctx: Context, key: String, value: JSONObject) {
        val p = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val o = try { JSONObject(p.getString("h", null) ?: "{}") } catch (_: Exception) { JSONObject() }
        o.put(key, value)
        p.edit().putString("h", o.toString()).commit()
    }

    /** What the widgets set since the page last asked, as JSON ({} if nothing), and forgets it. Any thread. */
    @Synchronized fun take(ctx: Context): String {
        val p = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val s = p.getString("h", null) ?: return "{}"
        p.edit().remove("h").commit()
        return s
    }

    private fun notifyPage() { try { LibraryPlugin.instance?.pushHandoff() } catch (_: Exception) {} }

    private fun ids(a: JSONArray?): List<String> {
        if (a == null) return emptyList()
        val out = ArrayList<String>(a.length())
        for (k in 0 until a.length()) a.optString(k).takeIf { it.isNotEmpty() }?.let { out.add(it) }
        return out
    }
}
