package com.pressplay.media

import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.drawable.ColorDrawable
import android.content.Context
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Bundle
import android.system.ErrnoException
import android.system.Os
import android.system.OsConstants
import java.io.File
import java.io.IOException
import java.security.MessageDigest
import java.util.concurrent.Executors
import android.os.Build
import android.view.PixelCopy
import android.view.SurfaceView
import java.io.ByteArrayOutputStream
import android.os.Handler
import android.os.Looper
import android.util.Base64
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.Effect
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.PlaybackException
import androidx.media3.common.PlaybackParameters
import androidx.media3.common.Player
import androidx.media3.common.Tracks
import androidx.media3.common.TrackSelectionOverride
import androidx.media3.common.VideoSize
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.SeekParameters
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/**
 * JS <-> ExoPlayer bridge. The web app keeps the playlist and all UI; this plugin only
 * plays the item it is handed, plus (optionally) one "next" item for gapless / background advance.
 */
@UnstableApi
@CapacitorPlugin(name = "PPPlayer")
class NativePlayerPlugin : Plugin() {

    companion object {
        @Volatile var instance: NativePlayerPlugin? = null
        @Volatile var videoPlaying = false
        @Volatile var videoAspect = 16f / 9f
    }

    private val main = Handler(Looper.getMainLooper())
    private var svc: PlaybackService? = null
    private var kind = "audio"
    private var currentItem: MediaItem? = null
    private var nextUri: String? = null
    private var ticking = false
    private var vizTicking = false
    private var viz = false
    private var vizWave = true
    // Each spectrum is made this far before its sound is heard and sent with the time it will be: the page keeps it
    // until then (native-bridge.js), so how long the hop into the page takes does not move the bars.
    private var vizLeadUs = 120_000L
    private var inBackground = false
    private var quiet = false               // Pod mode is on the screen: it shows whole seconds (setQuiet)
    private var skipping = false        // skipToQueued is moving the player on: "advanced" says it was a skip
    private val freq = ByteArray(512)
    private val wave = ByteArray(512)

    // Source handling. The player is only ever handed a source that is verified seekable with a known
    // length (see SourceResolver); the duration is probed independently so the UI never depends on
    // what an extractor happens to report. [loadGen]/[nextGen] discard results of superseded loads.
    private val bg = Executors.newCachedThreadPool()
    private var loadGen = 0
    private var nextGen = 0
    private var srcOrig: String? = null            // the uri the web app asked for (what JS compares against)
    @Volatile private var probedDurMs = -1L

    override fun load() { instance = this }

    // ---------- what the sound goes to, and the battery (Customize > Automatic) ----------
    // The page is told ("phone") when headphones, a speaker, a car or a TV connects or goes, and when the charger is
    // plugged in or the battery's level changes. Nothing is watched until the page asks once (phone()).
    private var devCb: android.media.AudioDeviceCallback? = null
    private var battRx: android.content.BroadcastReceiver? = null
    private var phoneLast = ""

    private fun phoneNow(): JSObject {
        val o = JSObject()
        val outs = com.getcapacitor.JSArray()
        val seen = HashSet<String>()
        try {
            val am = context.getSystemService(Context.AUDIO_SERVICE) as android.media.AudioManager
            for (d in am.getDevices(android.media.AudioManager.GET_DEVICES_OUTPUTS)) {
                val type = when (d.type) {
                    android.media.AudioDeviceInfo.TYPE_BLUETOOTH_A2DP, 26 /* BLE headset */, 27 /* BLE speaker */, 23 /* hearing aid */ -> "bt"
                    android.media.AudioDeviceInfo.TYPE_WIRED_HEADSET, android.media.AudioDeviceInfo.TYPE_WIRED_HEADPHONES,
                    android.media.AudioDeviceInfo.TYPE_LINE_ANALOG, android.media.AudioDeviceInfo.TYPE_AUX_LINE -> "wire"
                    android.media.AudioDeviceInfo.TYPE_USB_HEADSET, android.media.AudioDeviceInfo.TYPE_USB_DEVICE -> "usb"
                    android.media.AudioDeviceInfo.TYPE_HDMI, android.media.AudioDeviceInfo.TYPE_DOCK -> "tv"
                    else -> continue
                }
                val name = d.productName?.toString()?.trim() ?: ""
                if (!seen.add("$type|$name")) continue
                outs.put(JSObject().put("type", type).put("name", name))
            }
        } catch (_: Exception) {}
        o.put("outs", outs)
        try {
            val b = context.registerReceiver(null, android.content.IntentFilter(android.content.Intent.ACTION_BATTERY_CHANGED))
            if (b != null) {
                val lv = b.getIntExtra(android.os.BatteryManager.EXTRA_LEVEL, -1); val sc = b.getIntExtra(android.os.BatteryManager.EXTRA_SCALE, 100)
                if (lv >= 0 && sc > 0) o.put("batt", lv * 100 / sc)
                o.put("charging", b.getIntExtra(android.os.BatteryManager.EXTRA_PLUGGED, 0) != 0)
            }
        } catch (_: Exception) {}
        return o
    }

    private fun phoneChanged() {
        val o = phoneNow(); val s = o.toString()
        if (s == phoneLast) return
        phoneLast = s; notifyListeners("phone", o)
    }

    @PluginMethod
    fun phone(call: PluginCall) {
        main.post {
            if (devCb == null) try {
                val cb = object : android.media.AudioDeviceCallback() {
                    override fun onAudioDevicesAdded(added: Array<out android.media.AudioDeviceInfo>?) = phoneChanged()
                    override fun onAudioDevicesRemoved(removed: Array<out android.media.AudioDeviceInfo>?) = phoneChanged()
                }
                (context.getSystemService(Context.AUDIO_SERVICE) as android.media.AudioManager).registerAudioDeviceCallback(cb, main)
                devCb = cb
            } catch (_: Exception) {}
            if (battRx == null) try {
                val rx = object : android.content.BroadcastReceiver() {
                    override fun onReceive(c: Context?, i: android.content.Intent?) = phoneChanged()
                }
                context.registerReceiver(rx, android.content.IntentFilter(android.content.Intent.ACTION_BATTERY_CHANGED))
                battRx = rx
            } catch (_: Exception) {}
            val o = phoneNow(); phoneLast = o.toString()
            call.resolve(o)
        }
    }

    private fun phoneStop() {
        devCb?.let { try { (context.getSystemService(Context.AUDIO_SERVICE) as android.media.AudioManager).unregisterAudioDeviceCallback(it) } catch (_: Exception) {} }
        battRx?.let { try { context.unregisterReceiver(it) } catch (_: Exception) {} }
        devCb = null; battRx = null
    }
    fun emitPip(on: Boolean) { notifyListeners("pip", JSObject().put("on", on)) }
    // The pool is NOT shut down here: the playback service (and its player) outlives this plugin, and a callback that was
    // already on its way (a track change, a load finishing) would then hit a dead pool ("Task ... rejected from
    // ThreadPoolExecutor[Terminated]"). A cached pool's idle threads end by themselves after a minute.
    // What must stop is this plugin hearing the player: a newer page/activity attaches its own plugin instead.
    override fun handleOnDestroy() {
        phoneStop()
        PlaybackService.instance?.clearMirror(); main.removeCallbacksAndMessages(null)
        abTicking = false; abGapping = false
        svc?.let { s ->
            try { s.player.removeListener(listener) } catch (_: Exception) {}
            if (s.onCommand === onCmd) s.onCommand = null
        }
        if (awake) { awake = false; PageAwake.set("media", false) }
        svc = null
        if (instance === this) instance = null
    }
    private val onCmd: (String) -> Unit = { c ->
        val done = when (c) { "next" -> navStep(1) || skipToQueued(); "prev" -> navStep(-1) || (navIdx < 0 && restartInBackground()); else -> false }
        if (!done) notifyListeners("cmd", JSObject().put("name", c))
    }

    // ---------- Next / Previous while the app is hidden ----------
    // The page hands over the songs its own Next and Previous buttons would pick (setNav): [... prev2, prev1, current,
    // next1, next2 ...]. Off-screen, a press moves along that list here, without the page, which Android may be holding
    // (every press used to wait there and run at once when the app was opened). The page is told with "external" and
    // lines itself up with what is playing when it runs again; then it sends a fresh list.
    private var nav: List<JSObject> = emptyList()
    private var navIdx = -1               // where in [nav] the player is; -1: no usable list
    private fun navInvalidate() { nav = emptyList(); navIdx = -1 }

    @PluginMethod
    fun setNav(call: PluginCall) {
        val forUri = call.getString("forUri") ?: ""
        fun list(key: String): List<JSObject> {
            val a = call.data.optJSONArray(key) ?: return emptyList()
            val out = ArrayList<JSObject>()
            for (i in 0 until a.length()) {
                val o = a.optJSONObject(i) ?: break
                if (o.optString("uri", "").isEmpty()) break
                out.add(try { JSObject.fromJSONObject(o) } catch (_: Exception) { break })
            }
            return out
        }
        val cur = call.data.optJSONObject("cur")?.let { try { JSObject.fromJSONObject(it) } catch (_: Exception) { null } }
        val next = list("next"); val prev = list("prev")
        main.post {
            // Only for the song that is loaded: a list for an older one (the player has moved on since) is dropped.
            if (cur == null || forUri.isEmpty() || forUri != srcOrig || AlarmRing.owns) { call.resolve(); return@post }
            nav = prev.reversed() + listOf(cur) + next
            navIdx = prev.size
            call.resolve()
        }
    }

    /** Main thread. Moves [dir] songs along the page's list while the app is hidden. False: the page decides. */
    private fun navStep(dir: Int): Boolean {
        if (!inBackground || AlarmRing.owns || navIdx < 0) return false
        val s = svc ?: return false
        if (s.sessionPlayer() is WebMirrorPlayer) return false   // a video in the web engine: only the page can move it
        val to = navIdx + dir
        if (to < 0 || to >= nav.size) return false
        val d = nav[to]
        val orig = d.optString("uri", "")
        if (orig.isEmpty()) return false
        navIdx = to
        val k = if (d.optString("kind", "") == "video") "video" else "audio"
        val gen = ++loadGen
        nextGen++                                   // anything queued as "next" belonged to the song being left
        s.cancelCrossfade()
        srcOrig = orig; probedDurMs = -1L
        runBg {
            val file = cueFile(orig)
            val play = try { SourceResolver.playable(context, file) } catch (e: Exception) { file }
            main.post {
                if (gen != loadGen) return@post        // a newer press (or a load from the page) came first
                val item = buildItem(orig, play, d)
                currentItem = item; nextUri = null
                probeAsync(orig, play)
                kind = k
                s.setMediaAudio(AudioAttributes.Builder().setUsage(C.USAGE_MEDIA)
                    .setContentType(if (k == "video") C.AUDIO_CONTENT_TYPE_MOVIE else C.AUDIO_CONTENT_TYPE_MUSIC).build())
                applyVideoTrack(s.player)
                s.player.setMediaItem(item, 0L)
                s.player.prepare()
                s.player.playWhenReady = true         // the app's Next and Previous always play the song they move to
                MainActivity.instance?.showVideoLayer(kind == "video")
                notifyListeners("external", snapshot("external"))
            }
        }
        return true
    }

    /**
     * Notification / headset / car "next" while the app is off-screen. Android can hold the page's scripts until it
     * is shown again, so the press waited there and every held press ran at once when the app was opened.
     * The page has already queued the song it would pick (shuffle, repeat and queues included), so move to it here,
     * exactly as when a song ends by itself: the page hears "advanced" and follows whenever it runs again.
     * A queue started from outside the page (a home screen widget, a car) is moved along the same way.
     * Main thread. False when nothing is queued (repeat one, end of the list, sleep after this song): the page decides.
     */
    private fun skipToQueued(): Boolean {
        if (!inBackground || AlarmRing.owns) return false
        val s = svc ?: return false
        if (s.sessionPlayer() is WebMirrorPlayer) return false
        val p = s.player
        if (!p.hasNextMediaItem()) return false
        s.xfAdvancing = true; skipping = true    // reported to the page as an automatic advance, not a seek
        try { p.seekToNextMediaItem() } finally { s.xfAdvancing = false; skipping = false }
        p.playWhenReady = true               // the app's Next button always plays the song it moves to
        return true
    }

    /**
     * Previous while the app is off-screen and the page has no list for this song (it was started from a widget or a
     * car, and the page has not run since): start the song again rather than wait for the page, which Android may be
     * holding. Main thread.
     */
    private fun restartInBackground(): Boolean {
        if (!inBackground || AlarmRing.owns) return false
        val s = svc ?: return false
        if (s.sessionPlayer() is WebMirrorPlayer) return false
        val p = s.player
        if (p.mediaItemCount == 0) return false
        p.seekTo(0L)
        p.playWhenReady = true
        return true
    }

    /** Run off the main thread; never throws, even while the plugin is being torn down. */
    private fun runBg(task: () -> Unit) {
        try { bg.execute(task) } catch (_: java.util.concurrent.RejectedExecutionException) { Thread(task, "pp-player-bg").start() }
    }

    // ---------- plumbing ----------
    private fun withSvc(call: PluginCall?, block: (PlaybackService) -> Unit) {
        PlaybackService.whenReady(context) { s ->
            attach(s)
            try { block(s) } catch (e: Exception) { call?.reject(e.message ?: "native player error") }
        }
    }

    /**
     * While something is loaded (playing or paused, so its notification can be pressed), the page keeps running when
     * the app is hidden: it answers the notification's Next and Previous (see PageAwake).
     */
    private var awake = false
    private fun syncAwake(p: Player) {
        val on = p.mediaItemCount > 0 && p.playbackState != Player.STATE_IDLE
        if (on == awake) return
        awake = on
        PageAwake.set("media", on)
    }

    private fun attach(s: PlaybackService) {
        if (svc === s) return
        svc = s
        s.player.addListener(listener)
        syncAwake(s.player)
        s.onCommand = onCmd
        MainActivity.playerView?.player = s.player
    }

    /** ExoPlayer's duration, or the independently probed one when the extractor could not tell. */
    private fun durMs(p: Player): Long = if (p.duration != C.TIME_UNSET) p.duration else probedDurMs

    /** The uri the web app knows this item by (the playable uri may be a verified local copy). */
    private fun origOf(item: MediaItem?): String? =
        item?.mediaMetadata?.extras?.getString("orig") ?: item?.localConfiguration?.uri?.toString()

    private fun probeAsync(orig: String?, src: String? = orig) {
        probedDurMs = -1L
        if (orig == null || src == null) return
        runBg {
            val d = SourceResolver.probeDurationMs(context, src)
            if (srcOrig == orig) {
                probedDurMs = d
                // Only matters when ExoPlayer's own parser could not tell the length: tell the page once we know it.
                if (d > 0) main.post { if (svc?.player?.duration == C.TIME_UNSET && srcOrig == orig) notifyListeners("state", snapshot("duration")) }
            }
        }
    }

    private fun snapshot(why: String): JSObject {
        val p = svc?.player
        val o = JSObject()
        o.put("why", why)
        if (AlarmRing.owns) o.put("alarm", true)      // the alarm's song, not the app's (native-bridge.js leaves it alone)
        if (p == null) return o
        o.put("playing", p.isPlaying)
        o.put("playWhenReady", p.playWhenReady || abGapping)   // an A-B pause between repeats is not the user's pause
        o.put("state", when (p.playbackState) {
            Player.STATE_IDLE -> "idle"; Player.STATE_BUFFERING -> "buffering"
            Player.STATE_READY -> "ready"; else -> "ended"
        })
        o.put("posMs", p.currentPosition)
        o.put("durMs", durMs(p))
        o.put("rate", p.playbackParameters.speed.toDouble())
        o.put("uri", origOf(p.currentMediaItem))
        val vs = p.videoSize
        o.put("vw", vs.width); o.put("vh", vs.height)
        val fps = p.videoFormat?.frameRate ?: -1f
        if (fps > 0f) o.put("fps", fps.toDouble())
        return o
    }

    private fun bitsOf(enc: Int): Int = when (enc) {
        C.ENCODING_PCM_8BIT -> 8
        C.ENCODING_PCM_16BIT, C.ENCODING_PCM_16BIT_BIG_ENDIAN -> 16
        C.ENCODING_PCM_24BIT -> 24
        C.ENCODING_PCM_32BIT, C.ENCODING_PCM_FLOAT -> 32
        else -> 0
    }

    /** What is playing, technically: container/codec, bit depth, sample rate, channels, bitrate, decoder, output depth. */
    @PluginMethod
    fun audioInfo(call: PluginCall) = withSvc(call) { s ->
        val o = JSObject()
        val f = s.player.audioFormat
        if (f != null) {
            o.put("mime", f.sampleMimeType ?: "")
            o.put("codecs", f.codecs ?: "")
            if (f.sampleRate > 0) o.put("rate", f.sampleRate)
            if (f.channelCount > 0) o.put("ch", f.channelCount)
            val br = if (f.averageBitrate > 0) f.averageBitrate else f.bitrate
            if (br > 0) o.put("bitrate", br)
            o.put("bits", bitsOf(f.pcmEncoding))
        }
        o.put("decoder", s.audioDecoder)
        o.put("hiRes", s.hiRes)
        val enc = s.vizClock?.pcmEncoding ?: -1
        val decBits = bitsOf(enc)
        o.put("decodedBits", decBits)
        // With hi-res on, 24-bit and 32-bit audio leaves as 32-bit float; with Upconvert 16-bit on, 16-bit audio too.
        val fl = s.hiSink?.floatActive == true
        o.put("outBits", if (fl) 32 else if (decBits > 0) 16 else 0)
        o.put("outFloat", fl)
        o.put("upconverted", s.hiSink?.upconverting == true)
        o.put("bitPerfect", BitPerfect.active)
        call.resolve(o)
    }

    @PluginMethod
    fun getAudioOptions(call: PluginCall) {
        val p = context.getSharedPreferences("pp_audio", Context.MODE_PRIVATE)
        call.resolve(JSObject().put("hiRes", p.getBoolean("hiRes", true)).put("up16", p.getBoolean("up16", false))
            .put("activeUp16", PlaybackService.instance?.up16 ?: p.getBoolean("up16", false))
            .put("adec", p.getString("adec", "auto")).put("vdec", p.getString("vdec", "auto"))
            .put("activeHiRes", PlaybackService.instance?.hiRes ?: p.getBoolean("hiRes", true))
            .put("bitPerfect", p.getBoolean("bitPerfect", false)).put("activeBitPerfect", BitPerfect.enabled)
            .put("bitPerfectStatus", BitPerfect.status))
    }

    /** Saved now, used the next time the playback service starts (the audio output is built once). */
    @PluginMethod
    fun setAudioOptions(call: PluginCall) {
        val e = context.getSharedPreferences("pp_audio", Context.MODE_PRIVATE).edit()
        call.getBoolean("hiRes")?.let { e.putBoolean("hiRes", it) }
        call.getBoolean("up16")?.let { e.putBoolean("up16", it) }
        call.getBoolean("bitPerfect")?.let { e.putBoolean("bitPerfect", it) }
        call.getString("adec")?.let { if (it == "auto" || it == "soft" || it == "hard") e.putString("adec", it) }
        call.getString("vdec")?.let { if (it == "auto" || it == "soft" || it == "hard") e.putString("vdec", it) }
        e.apply()
        call.resolve()
    }

    // While an alarm plays its songs on this player (AlarmActivity.kt), none of it is the app's: the page is told
    // nothing, so it does not follow the alarm's songs (which loaded them again from where you last stopped) and the
    // alarm's list is left whole. When the alarm stops, the player is back on the app's own song.
    private val listener = object : Player.Listener {
        override fun onEvents(player: Player, events: Player.Events) { syncAwake(player) }
        override fun onPlaybackStateChanged(state: Int) { if (AlarmRing.owns) return; notifyListeners("state", snapshot("state")); updateTicker() }
        override fun onIsPlayingChanged(isPlaying: Boolean) {
            if (AlarmRing.owns || stepping) return                       // a frame step's moment of play is not the user's
            videoPlaying = isPlaying && kind == "video"
            MainActivity.instance?.keepScreenOn(videoPlaying)
            notifyListeners("state", snapshot("playing")); updateTicker()
        }
        override fun onPositionDiscontinuity(o: Player.PositionInfo, n: Player.PositionInfo, reason: Int) {
            if (AlarmRing.owns || svc?.xfAdvancing == true) return       // a crossfade moving on: reported as "advanced" below
            if (reason == Player.DISCONTINUITY_REASON_SEEK || reason == Player.DISCONTINUITY_REASON_SEEK_ADJUSTMENT)
                notifyListeners("state", snapshot("seeked"))
        }
        override fun onMediaItemTransition(item: MediaItem?, reason: Int) {
            if (AlarmRing.owns) return
            if (reason == Player.MEDIA_ITEM_TRANSITION_REASON_PLAYLIST_CHANGED && item != null) {
                // Something outside the web UI (Android Auto, Assistant, a car kit, resume-on-button) started an item.
                val u = item.localConfiguration?.uri?.toString()
                if (u != null && u != currentItem?.localConfiguration?.uri?.toString()) {
                    currentItem = item; nextUri = null
                    srcOrig = origOf(item); probeAsync(srcOrig)
                    navInvalidate()
                    kind = if (item.mediaMetadata.mediaType == MediaMetadata.MEDIA_TYPE_VIDEO) "video" else "audio"
                    svc?.player?.let { applyVideoTrack(it) }
                    main.post { MainActivity.instance?.showVideoLayer(kind == "video") }
                    notifyListeners("external", snapshot("external"))
                }
            }
            // A crossfade moves the player on itself (a seek to the queued item): to the page it is the same as the
            // song ending and the next one starting.
            if (reason == Player.MEDIA_ITEM_TRANSITION_REASON_AUTO ||
                (reason == Player.MEDIA_ITEM_TRANSITION_REASON_SEEK && svc?.xfAdvancing == true)) {
                val p = svc?.player ?: return
                // Drop the finished item so the queue is just [current]; JS will queue the next one.
                if (p.currentMediaItemIndex > 0) p.removeMediaItems(0, p.currentMediaItemIndex)
                currentItem = p.currentMediaItem
                nextUri = null
                srcOrig = origOf(currentItem); probeAsync(srcOrig)
                // The song ended into the next one on the list: keep the place, so Next and Previous still work off-screen.
                if (navIdx >= 0 && navIdx + 1 < nav.size && nav[navIdx + 1].optString("uri", "") == srcOrig) navIdx++
                else navInvalidate()
                // The queued item may be the other kind (a song after a video): switch the picture with it.
                val k = currentItem?.mediaMetadata?.extras?.getString("kind") ?: ""
                if (k.isNotEmpty() && k != kind && (k != "video" || MainActivity.nativeVideo)) {
                    kind = k; applyVideoTrack(p)
                    main.post { MainActivity.instance?.showVideoLayer(kind == "video") }
                }
                notifyListeners("advanced", snapshot(if (skipping) "skip" else "advanced"))
            }
        }
        override fun onPlaybackParametersChanged(pp: PlaybackParameters) { if (AlarmRing.owns || stepping) return; notifyListeners("state", snapshot("rate")) }
        override fun onVideoSizeChanged(v: VideoSize) {
            if (AlarmRing.owns) return
            if (v.width > 0 && v.height > 0) videoAspect = v.width * v.pixelWidthHeightRatio / v.height
            notifyListeners("state", snapshot("size"))
        }
        override fun onTracksChanged(tracks: Tracks) {
            if (AlarmRing.owns) return      // (a song of the alarm's that will not play: the alarm rings its own sound)
            notifyListeners("tracks", JSObject())
            // A file can open fine and still carry a stream no decoder here can take (WMA audio, RealAudio,
            // VC-1 video...). ExoPlayer then just leaves that stream out, so the film is silent or the song never
            // makes a sound. Audio is handed to the VLC engine right here; for video the page is told, and opens
            // the VLC player.
            val groups = tracks.groups
            fun bad(type: Int) = groups.any { it.type == type } && groups.none { it.type == type && it.isSupported }
            val badA = bad(C.TRACK_TYPE_AUDIO)
            val badV = bad(C.TRACK_TYPE_VIDEO)
            if (!badA && !badV) return
            val itemKind = svc?.player?.currentMediaItem?.mediaMetadata?.extras?.getString("kind") ?: kind
            if (itemKind != "video" && badA && vlcRescue(null)) return      // (a "video" here is just cover art)
            notifyListeners("unsupported", JSObject().put("audio", badA).put("video", badV).put("uri", srcOrig ?: ""))
        }
        override fun onPlayerError(e: PlaybackException) {
            if (AlarmRing.owns) return
            if (vlcRescue(e)) return
            notifyListeners("error", JSObject().put("code", e.errorCodeName).put("message", e.message ?: "playback error"))
        }
    }

    // ---------- VLC engine fallback for audio ----------

    private val rescueCodes = setOf(
        PlaybackException.ERROR_CODE_DECODING_FORMAT_UNSUPPORTED, PlaybackException.ERROR_CODE_DECODING_FORMAT_EXCEEDS_CAPABILITIES,
        PlaybackException.ERROR_CODE_DECODER_INIT_FAILED, PlaybackException.ERROR_CODE_DECODER_QUERY_FAILED,
        PlaybackException.ERROR_CODE_DECODING_FAILED, PlaybackException.ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED,
        PlaybackException.ERROR_CODE_PARSING_CONTAINER_MALFORMED, PlaybackException.ERROR_CODE_AUDIO_TRACK_INIT_FAILED)
    private val rescuing = HashSet<String>()      // conversions running now
    private val rescueFailed = HashSet<String>()  // files the VLC engine could not read either (not retried this session)

    /**
     * Audio ExoPlayer cannot decode (APE, WMA, RealAudio, raw .dts files...; Dolby and DTS inside a container are decoded by the FFmpeg extension) is decoded
     * once by the VLC engine into a WAV in the cache, then swapped in at the same spot, so it still plays with the EQ,
     * effects, queue and notification. True when a conversion was started (the error is then not reported).
     */
    private fun vlcRescue(e: PlaybackException?): Boolean {
        if (e != null && e.errorCode !in rescueCodes) return false
        // "Hardware only" means just the phone's hardware decoders: the VLC engine (software) is not slipped in instead.
        if (svc?.audioDecoderMode == "hard") {
            notifyListeners("notice", JSObject().put("msg", "This phone has no hardware decoder for this format. Set Audio decoder to Auto or Software only to play it."))
            return false
        }
        val p = svc?.player ?: return false
        val item = p.currentMediaItem ?: return false
        val itemKind = item.mediaMetadata.extras?.getString("kind") ?: kind
        if (itemKind == "video") return false            // videos go to the full-screen VLC player (the page decides)
        val src = item.localConfiguration?.uri?.toString() ?: return false
        // A converted file is never converted again; a second play of the original reuses the cached WAV (convertAudio
        // returns it at once).
        if (src.contains("/pp-vlc/c_") || src in rescueFailed || !rescuing.add(src)) return false
        val pos = p.currentPosition
        val wasPlaying = p.playWhenReady
        p.pause()
        notifyListeners("notice", JSObject().put("msg", "This format needs the VLC engine. Converting it once…"))
        VlcEngine.convertAudio(context, src, null, object : VlcEngine.Done {
            override fun ok(uri: String) {
                rescuing.remove(src)
                val pl = svc?.player ?: return
                val cur = pl.currentMediaItem
                if (cur == null || cur.localConfiguration?.uri?.toString() != src) return    // moved on meanwhile
                val swapped = cur.buildUpon().setUri(Uri.parse(uri)).build()
                pl.replaceMediaItem(pl.currentMediaItemIndex, swapped)
                if (currentItem?.localConfiguration?.uri?.toString() == src) currentItem = swapped
                pl.seekTo(pl.currentMediaItemIndex, pos)
                pl.prepare()
                pl.playWhenReady = wasPlaying
                notifyListeners("notice", JSObject().put("msg", "Playing through the VLC engine."))
            }
            override fun fail(message: String) {
                rescuing.remove(src); rescueFailed.add(src)
                notifyListeners("error", JSObject().put("code", e?.errorCodeName ?: "ERROR_CODE_DECODING_FORMAT_UNSUPPORTED")
                    .put("message", (e?.message ?: "This format is not supported") + " (VLC engine: " + message + ")"))
            }
        })
        return true
    }

    // Four times a second while the app is on screen. With it off screen once a second is plenty (listening time, the
    // saved position): each one wakes the page. The last stretch of a song keeps the full pace, because Skip outro
    // (up to 60 s) acts there.
    private fun tickWait(p: Player): Long {
        val left = p.duration.let { if (it == C.TIME_UNSET) 0L else it - p.currentPosition }
        val speed = p.playbackParameters.speed.coerceAtLeast(0.1f)
        return if ((inBackground || quiet) && left > 65_000L + (2000 * speed).toLong()) (1000 / speed).toLong().coerceIn(250L, 1000L) else 250L
    }
    private val ticker = object : Runnable {
        override fun run() {
            val p = svc?.player
            if (p != null && p.isPlaying) {
                notifyListeners("time", JSObject().put("posMs", p.currentPosition)
                    .put("durMs", durMs(p)))
                main.postDelayed(this, tickWait(p))
            } else ticking = false
        }
    }
    private fun updateTicker() {
        if (abUri != null && !abTicking && svc?.player?.isPlaying == true) { abTicking = true; main.post(abTick) }
        if (!ticking && svc?.player?.isPlaying == true) { ticking = true; main.post(ticker) }
        if (viz && !inBackground && !vizTicking && svc?.player?.isPlaying == true) { vizTicking = true; main.post(vizTick) }
    }

    private val vizTick = object : Runnable {
        override fun run() {
            val s = svc
            if (!viz || inBackground || s == null || !s.player.isPlaying) { vizTicking = false; return }   // off screen nobody sees it (setBackground starts it again)
            // The effect chain sees the sound up to a second before it reaches the speaker (it waits in the output
            // buffer, longer over Bluetooth). Ask for the part that is playing now, not the part just processed.
            val at = s.vizClock?.heardUs(vizLeadUs) ?: FxAudioProcessor.UNSET
            val wall = System.currentTimeMillis()               // the page's Date.now()
            val off = s.fx.analyse(freq, wave, at)
            val heard = if (at == FxAudioProcessor.UNSET) wall else wall + (vizLeadUs + off) / 1000L
            val d = JSObject().put("f", Base64.encodeToString(freq, Base64.NO_WRAP)).put("sr", s.fx.sampleRate).put("at", heard)
            if (vizWave) d.put("t", Base64.encodeToString(wave, Base64.NO_WRAP))      // only Wave, Scope and the like read it
            notifyListeners("fft", d)
            main.postDelayed(this, if (quiet) 30L else 16L)     // (Pod mode's visualizer draws 15 pictures a second)
        }
    }

    // ---------- A-B loop ----------
    // The page sets the loop (setAB); the jump back from B to A is made here. It used to be made by the page's own
    // timer, but while the app is hidden Android holds the page's scripts, so a song in the background just played on
    // past B. The page is told each time round ("ab") and keeps its counter, speed ramp and labels in step.
    private var abUri: String? = null       // the song the loop belongs to (the uri the page knows it by); null: no loop
    private var abA = 0L
    private var abB = 0L
    private var abPre = 0L                  // start this far before A
    private var abGap = 0L                  // pause this long between repeats
    private var abCount = 0                 // stop looping after this many times round; 0: forever
    private var abDone = 0
    private var abFinished = false
    private var abGapping = false
    private var abTicking = false

    @PluginMethod fun setAB(call: PluginCall) {
        val d = call.data
        val a = d.optLong("aMs", -1L); val b = d.optLong("bMs", -1L)
        val uri = d.optString("uri", "")
        val on = d.optBoolean("on", false) && a >= 0 && b > a && uri.isNotEmpty()
        withSvc(call) { s ->
            if (!on) { abUri = null; endAbGap(s.player, true) }
            else {
                if (uri != abUri) endAbGap(s.player, false)
                abUri = uri; abA = a; abB = b
                abPre = d.optLong("preMs", 0L).coerceIn(0L, 30_000L)
                abGap = d.optLong("gapMs", 0L).coerceIn(0L, 60_000L)
                abCount = d.optInt("count", 0).coerceIn(0, 999)
                abDone = d.optInt("done", 0).coerceAtLeast(0)
                abFinished = d.optBoolean("finished", false)
            }
            updateTicker()
            call.resolve()
        }
    }
    private fun emitAb() {
        notifyListeners("ab", JSObject().put("uri", abUri).put("done", abDone).put("finished", abFinished))
    }
    private val abGapEnd = Runnable { if (abGapping) { abGapping = false; svc?.player?.play() } }
    private fun endAbGap(p: Player?, resume: Boolean) {
        if (!abGapping) return
        abGapping = false; main.removeCallbacks(abGapEnd)
        if (resume) p?.play()
    }
    private val abTick = object : Runnable {
        override fun run() {
            val p = svc?.player
            if (p == null || abUri == null || !p.isPlaying) { abTicking = false; return }
            var wait = 250L
            if (!AlarmRing.owns && origOf(p.currentMediaItem) == abUri) {
                val pos = p.currentPosition
                if (abFinished) {
                    if (pos < abA - 500) { abDone = 0; abFinished = false; emitAb() }   // sought back before A: loop again
                } else if (pos >= abB - 15) {
                    abDone++
                    if (abCount > 0 && abDone >= abCount) abFinished = true            // done: play on past B
                    else {
                        val to = (abA - abPre).coerceAtLeast(0L)
                        if (abGap > 0) { abGapping = true; p.pause(); p.seekTo(to); main.postDelayed(abGapEnd, abGap) }
                        else p.seekTo(to)
                    }
                    emitAb()
                } else {
                    // Wake just before B rather than polling fast the whole time.
                    val speed = p.playbackParameters.speed.coerceAtLeast(0.1f)
                    wait = ((abB - pos) / speed - 8f).toLong().coerceIn(5L, 250L)
                }
            }
            main.postDelayed(this, wait)
        }
    }

    // ---------- transport ----------
    @PluginMethod
    fun loadMedia(call: PluginCall) {
        val orig = call.getString("uri") ?: return call.reject("uri required")
        kind = call.getString("kind") ?: "audio"
        val startMs = call.data.optLong("startMs", 0L).coerceAtLeast(0)   // PluginCall.getLong ignores JSON ints (returns null), so every value < 2^31 became 0
        val autoplay = call.getBoolean("autoplay", false) ?: false
        // companion: the soundtrack of a video the page's own <video> plays (its WebView cannot decode the sound). The
        // page keeps the notification (mirror) and the audio focus; this player only makes the sound, with the EQ and
        // effects, and the page keeps it in step with the picture.
        val companion = call.getBoolean("companion", false) ?: false
        if (!companion) main.post { PlaybackService.instance?.clearMirror() }     // ExoPlayer owns the notification again
        val gen = ++loadGen
        nextGen++                                   // any queued "next" belongs to the previous track
        main.post { navInvalidate() }               // the page picked a song: it sends the Next / Previous list for it
        if (!companion) main.post { PlaybackService.instance?.cancelCrossfade() }   // a new song was picked: the old one's fade-out stops
        if (!companion) main.post { endAbGap(svc?.player, false) }   // nor does an A-B pause between repeats carry over
        srcOrig = orig; probedDurMs = -1L
        runBg {
            // Off the main thread: verify the source can be seeked (copy it locally if it can't).
            // The length probe is NOT done here: parsing a whole video with MediaMetadataRetriever can take seconds,
            // and ExoPlayer reports the duration itself. It runs after the item is handed over (probeAsync below).
            val file = cueFile(orig)
            val play = try { SourceResolver.playable(context, file) } catch (e: Exception) { file }
            main.post {
                if (gen != loadGen) { call.resolve(); return@post }   // a newer load superseded this one
                withSvc(call) { s ->
                    val item = buildItem(orig, play, call.data)
                    currentItem = item; nextUri = null
                    probeAsync(orig, play)
                    s.setMediaAudio(                       // audio focus is handled, except during a call (see syncFocus)
                        AudioAttributes.Builder().setUsage(C.USAGE_MEDIA)
                            .setContentType(if (kind == "video" || companion) C.AUDIO_CONTENT_TYPE_MOVIE else C.AUDIO_CONTENT_TYPE_MUSIC).build(),
                        !companion)
                    applyVideoTrack(s.player)
                    s.player.setMediaItem(item, startMs)
                    s.player.prepare()
                    s.player.playWhenReady = autoplay
                    MainActivity.instance?.showVideoLayer(kind == "video")
                    call.resolve()
                }
            }
        }
    }

    /** [orig] is what the web app asked for; [play] is what ExoPlayer actually opens (same, or a verified local copy). */
    private fun buildItem(orig: String, play: String, d: JSObject): MediaItem {
        val md = MediaMetadata.Builder()
            .setTitle(d.optString("title", "")).setArtist(d.optString("artist", ""))
            .setAlbumTitle(d.optString("album", ""))
            .setExtras(Bundle().apply {
                putString("orig", orig); putString("kind", d.optString("kind", ""))
                if (d.optBoolean("companion", false)) putBoolean("companion", true)
            })
        val art = d.optString("artUri", "")
        if (art.isNotEmpty()) md.setArtworkUri(Uri.parse(art))
        val b64 = d.optString("artBase64", "")
        if (b64.isNotEmpty()) md.setArtworkData(Base64.decode(b64, Base64.DEFAULT), MediaMetadata.PICTURE_TYPE_FRONT_COVER)
        val id = d.optString("id", "")
        val b = MediaItem.Builder().setMediaId(if (id.isNotEmpty()) id else orig).setUri(Uri.parse(play)).setMediaMetadata(md.build())
        // A track from a CUE sheet: one stretch of a whole-album file. ExoPlayer plays just that part and reports
        // its own length and position, so the page sees an ordinary track.
        val cs = d.optLong("clipStartMs", -1L)
        val ce = d.optLong("clipEndMs", -1L)
        if (cs > 0 || ce > 0) {
            val clip = MediaItem.ClippingConfiguration.Builder().setStartPositionMs(maxOf(0L, cs))
            if (ce > cs) clip.setEndPositionMs(ce)
            b.setClippingConfiguration(clip.build())
        }
        return b.build()
    }

    /** CUE-sheet tracks share one file; the page tells them apart by a "#pp-cue=N" marker that the file does not have. */
    private fun cueFile(uri: String): String = uri.substringBefore("#pp-cue=")

    @PluginMethod fun play(call: PluginCall) = withSvc(call) { endAbGap(it.player, false); it.syncFocus(); it.player.play(); call.resolve() }
    @PluginMethod fun pause(call: PluginCall) = withSvc(call) { endAbGap(it.player, false); it.player.pause(); call.resolve() }
    @PluginMethod fun seek(call: PluginCall) {
        val ms = call.data.optLong("ms", 0L).coerceAtLeast(0)         // see loadMedia: getLong("ms") was always null here, so every seek went to 0
        // A time skip (+10 s...) may land on a key frame up to tolMs from the target: playback goes on at once instead of first
        // decoding every frame from the key frame before up to the exact spot. Every other seek stays exact.
        val tolUs = call.data.optLong("tolMs", 0L).coerceIn(0L, 5000L) * 1000L
        withSvc(call) { s ->
            val p = s.player
            if (ms > 1500 && p.playbackState == Player.STATE_READY && !p.isCurrentMediaItemSeekable) recoverSeek(s, ms)
            else if (tolUs > 0) {
                // The three run in order on the player's own thread: only this seek uses the looser rule.
                p.setSeekParameters(SeekParameters(tolUs, tolUs))
                p.seekTo(ms)
                p.setSeekParameters(SeekParameters.EXACT)
            }
            else p.seekTo(ms)
            call.resolve()
        }
    }

    // ---------- frame step ----------
    @Volatile private var stepping = false
    /**
     * One frame forward without a seek. A seek has to decode every frame from the key frame before it (often a second or
     * more of video) only to show one frame, which is why each step took so long. Instead the paused player runs for a
     * moment, slowly and with the sound off, until the next frame is drawn, then pauses on it. The decoder simply carries
     * on, so a step takes about one frame. If no frame comes (end of the video, still loading) it falls back to the exact
     * seek it used before. Resolves { ok, posMs }; ok false with busy true while a step is still running.
     */
    @PluginMethod fun stepFrame(call: PluginCall) = withSvc(call) { s ->
        val p = s.player
        if (stepping) { call.resolve(JSObject().put("ok", false).put("busy", true)); return@withSvc }
        val fmt = p.videoFormat
        if (fmt == null || p.playbackState != Player.STATE_READY || p.isPlaying) { call.resolve(JSObject().put("ok", false)); return@withSvc }
        val fps = if (fmt.frameRate > 1f) fmt.frameRate else 30f
        val fdUs = (1_000_000.0 / fps).toLong()
        val startUs = p.currentPosition * 1000L
        val oldPar = p.playbackParameters
        val oldVol = s.currentUserVolume
        // Slow enough that the frame after the next one is far off (about 120 ms away), so the pause lands before it is drawn.
        val speed = (1.5 * fdUs / 120_000.0).coerceIn(0.05, 1.0).toFloat()
        val fired = java.util.concurrent.atomic.AtomicBoolean(false)
        var done = false
        var frameListener: androidx.media3.exoplayer.video.VideoFrameMetadataListener? = null
        var timeout: Runnable? = null
        fun finish(ptsUs: Long) {
            if (done) return
            done = true
            timeout?.let { main.removeCallbacks(it) }
            frameListener?.let { try { p.clearVideoFrameMetadataListener(it) } catch (_: Exception) {} }
            p.pause()
            p.playbackParameters = oldPar
            s.setUserVolume(oldVol)
            stepping = false
            val ok = ptsUs >= 0 && Math.abs(ptsUs - startUs) < 5_000_000L
            if (!ok) p.seekTo((startUs + fdUs + fdUs / 2) / 1000L)        // no frame came: the old exact step
            val pos = if (ok) ptsUs / 1000L else p.currentPosition
            notifyListeners("state", snapshot("step").put("posMs", pos))
            call.resolve(JSObject().put("ok", ok).put("posMs", pos))
        }
        val l = androidx.media3.exoplayer.video.VideoFrameMetadataListener { ptsUs, releaseNs, _, _ ->
            if (fired.compareAndSet(false, true)) {
                // Pause just after it is on screen, so the player's clock has reached that frame too.
                val waitMs = ((releaseNs - System.nanoTime()) / 1_000_000L).coerceIn(0L, 150L) + 3L
                main.postDelayed({ finish(ptsUs) }, waitMs)
            }
        }
        frameListener = l
        stepping = true
        try {
            p.setVideoFrameMetadataListener(l)
            s.setUserVolume(0f)
            p.playbackParameters = PlaybackParameters(speed, oldPar.pitch)
            timeout = Runnable { finish(-1L) }.also { main.postDelayed(it, 800L) }
            p.play()
        } catch (e: Exception) {
            finish(-1L)
        }
    }

    /**
     * The source turned out not to be seekable (ExoPlayer would silently restart it from 0). Make a local copy,
     * which always is, and continue from the requested position. The queued "next" item is dropped; JS re-queues it.
     */
    private fun recoverSeek(s: PlaybackService, ms: Long) {
        val orig = srcOrig
        val cur = s.player.currentMediaItem
        if (orig == null || cur == null) { s.player.seekTo(ms); return }
        val gen = loadGen
        val resume = s.player.playWhenReady
        runBg {
            val play = try { SourceResolver.localCopy(context, orig) } catch (e: Exception) { null }
            main.post {
                val p = svc?.player ?: return@post
                if (gen != loadGen) return@post
                if (play == null) { p.seekTo(ms); return@post }
                val item = cur.buildUpon().setUri(Uri.parse(play)).build()
                currentItem = item; nextUri = null
                p.setMediaItem(item, ms)
                p.prepare()
                p.playWhenReady = resume
            }
        }
    }
    @PluginMethod fun stop(call: PluginCall) = withSvc(call) {
        endAbGap(it.player, false); it.cancelCrossfade(); it.player.stop(); it.player.clearMediaItems(); videoPlaying = false
        MainActivity.instance?.keepScreenOn(false); call.resolve()
    }
    @PluginMethod fun setRate(call: PluginCall) {
        val rate = (call.getFloat("rate") ?: 1f).coerceIn(0.1f, 10f)
        val keepPitch = call.getBoolean("preservePitch", true) ?: true
        val shift = (call.getFloat("pitch") ?: 1f).coerceIn(0.25f, 4f)        // the pitch slider, on top of the speed
        val pitch = ((if (keepPitch) 1f else rate) * shift).coerceIn(0.1f, 10f)
        withSvc(call) { it.player.playbackParameters = PlaybackParameters(rate, pitch); call.resolve() }
    }
    @PluginMethod fun setVolume(call: PluginCall) {
        val v = (call.getFloat("volume") ?: 1f).coerceIn(0f, 1f)
        withSvc(call) { it.setUserVolume(v); call.resolve() }
    }
    /** Settings > Leaving the player: { other: pause | duck | mix, calls: keep | pause, notify, survive } (see PlaybackService). */
    @PluginMethod fun setPlaybackPrefs(call: PluginCall) {
        val e = context.getSharedPreferences("pp_playback", android.content.Context.MODE_PRIVATE).edit()
        call.getString("other")?.let { if (it in listOf("pause", "duck", "mix")) e.putString("other", it) }
        call.getString("calls")?.let { if (it in listOf("keep", "pause")) e.putString("calls", it) }
        call.getBoolean("notify")?.let { e.putBoolean("notify", it) }
        call.getBoolean("survive")?.let { e.putBoolean("survive", it) }
        e.commit()
        main.post { PlaybackService.instance?.prefsChanged() }
        call.resolve()
    }
    @PluginMethod fun setLoop(call: PluginCall) {
        val on = call.getBoolean("loop", false) ?: false
        withSvc(call) { it.player.repeatMode = if (on) Player.REPEAT_MODE_ONE else Player.REPEAT_MODE_OFF; call.resolve() }
    }
    @PluginMethod fun getState(call: PluginCall) = withSvc(call) { call.resolve(snapshot("get")) }

    /**
     * A page that has just started asks what is already loaded: the playback service outlives the page (the app was swiped
     * away, Android closed it, or the page was reloaded). This plugin takes the song as if it had loaded it itself. Resolves
     * the state plus kind, id and the sleep timer's time left, or {} when nothing is loaded. Never starts the service.
     */
    @PluginMethod
    fun adopt(call: PluginCall) {
        main.post {
            val s = PlaybackService.instance
            val item = try { s?.player?.currentMediaItem } catch (_: Exception) { null }
            if (s == null || item == null || AlarmRing.owns || s.player.playbackState == Player.STATE_IDLE || s.player.playbackState == Player.STATE_ENDED) {
                call.resolve(JSObject()); return@post
            }
            try {
                attach(s)
                val ex = item.mediaMetadata.extras
                currentItem = item
                nextUri = null
                navInvalidate()
                kind = ex?.getString("kind")?.takeIf { it.isNotEmpty() }
                    ?: if (item.mediaMetadata.mediaType == MediaMetadata.MEDIA_TYPE_VIDEO) "video" else "audio"
                if (srcOrig != origOf(item) || s.player.duration == C.TIME_UNSET) { srcOrig = origOf(item); probeAsync(srcOrig, item.localConfiguration?.uri?.toString()) }
                applyVideoTrack(s.player)
                MainActivity.instance?.showVideoLayer(kind == "video" && MainActivity.nativeVideo)
                updateTicker()
                val o = snapshot("adopt")
                o.put("kind", kind); o.put("id", item.mediaId); o.put("sleepMs", s.sleepLeftMs)
                if (ex?.getBoolean("companion", false) == true) o.put("companion", true)
                call.resolve(o)
            } catch (e: Exception) { call.reject(e.message ?: "adopt failed") }
        }
    }

    /**
     * Settings > Transitions, Crossfade: fade from this song into the queued next one over [ms], ending with the song.
     * The page calls this a little before the fade is due; the timing itself is done here. ok=false: nothing queued
     * (repeat one, end of the queue...) or the song is too short, and the normal gapless advance happens instead.
     */
    @PluginMethod
    fun crossfade(call: PluginCall) {
        val ms = call.data.optLong("ms", 0L).coerceIn(500L, 15000L)
        withSvc(call) { s ->
            if (kind != "audio" || nextUri == null) { call.resolve(JSObject().put("ok", false)); return@withSvc }
            call.resolve(JSObject().put("ok", s.startCrossfade(ms)))
        }
    }
    @PluginMethod fun cancelCrossfade(call: PluginCall) = withSvc(call) { it.cancelCrossfade(); call.resolve() }

    /** Sleep timer: stop playback { ms } from now, fading out over the last { fadeMs }. ms 0 = off. See PlaybackService. */
    @PluginMethod fun setSleep(call: PluginCall) {
        val ms = call.data.optLong("ms", 0L).coerceIn(0L, 24L * 3600_000L)
        val fade = call.data.optLong("fadeMs", 0L).coerceIn(0L, 900_000L)
        withSvc(call) { it.setSleep(ms, fade); call.resolve() }
    }

    /** Queue the item JS will play next so ExoPlayer advances by itself (gapless, works with the screen off). */
    @PluginMethod
    fun setNext(call: PluginCall) {
        val orig = call.getString("uri")
        val gen = ++nextGen
        if (orig.isNullOrEmpty()) { withSvc(call) { s -> clearNext(s); call.resolve() }; return }
        runBg {
            val file = cueFile(orig)
            val play = try { SourceResolver.playable(context, file) } catch (e: Exception) { file }
            main.post {
                if (gen != nextGen) { call.resolve(); return@post }
                withSvc(call) { s ->
                    clearNext(s)
                    s.player.addMediaItem(buildItem(orig, play, call.data)); nextUri = orig
                    call.resolve()
                }
            }
        }
    }

    private fun clearNext(s: PlaybackService) {
        val p = s.player
        if (p.mediaItemCount > 1) p.removeMediaItems(1, p.mediaItemCount)
        nextUri = null
    }

    /** Refresh title/artist/art on the live notification without restarting playback. */
    @PluginMethod
    fun updateMeta(call: PluginCall) {
        withSvc(call) { s ->
            val play = currentItem?.localConfiguration?.uri?.toString()
            if (play != null && s.player.mediaItemCount > 0) s.player.replaceMediaItem(0, buildItem(srcOrig ?: play, play, call.data))
            call.resolve()
        }
    }

    /**
     * The track the UI is on while the web engine (not ExoPlayer) plays it, e.g. a video. Written to the same
     * prefs PlaybackService.lastPlayed() reads, so a headset / notification / car "play" resumes what the person
     * actually sees instead of whatever ExoPlayer last paused on.
     */
    @PluginMethod
    fun setResume(call: PluginCall) {
        val uri = call.getString("uri")
        if (uri.isNullOrEmpty()) { call.resolve(); return }
        context.getSharedPreferences("pp_resume", Context.MODE_PRIVATE).edit()
            .putString("id", call.getString("id") ?: uri)
            .putString("uri", uri)
            .putString("title", call.getString("title"))
            .putString("artist", call.getString("artist"))
            .putLong("pos", call.data.optLong("posMs", 0L).coerceAtLeast(0))
            .apply()
        call.resolve()
    }

    /**
     * A video is playing in the web engine (the WebView's <video>), not in ExoPlayer. Show it in the media
     * notification anyway: the page reports its state here, and notification presses come back as "cmd" events
     * (play / pause / seek / next / prev). on=false hands the session back to ExoPlayer.
     */
    @PluginMethod
    fun mirror(call: PluginCall) {
        val on = call.getBoolean("on", false) ?: false
        if (!on) { main.post { PlaybackService.instance?.clearMirror() }; call.resolve(); return }
        val d = call.data
        val id = d.optString("id", "")
        val uri = d.optString("uri", "").ifEmpty { "pp://web/$id" }
        val item = buildItem(uri, uri, d)
        val pos = d.optLong("posMs", 0L).coerceAtLeast(0)
        val dur = d.optLong("durMs", -1L)
        val playing = d.optBoolean("playing", false)
        val rate = d.optDouble("rate", 1.0).toFloat().coerceIn(0.25f, 4f)
        PlaybackService.whenReady(context) { s ->
            try {
                s.mirror { name, p -> notifyListeners("cmd", JSObject().put("name", name).put("posMs", p)) }
                    .update(item, pos, dur, playing, rate)
                call.resolve()
            } catch (e: Exception) { call.reject(e.message ?: "mirror failed") }
        }
    }

    // ---------- effects ----------
    @PluginMethod
    fun setFx(call: PluginCall) {
        val d = call.data
        val arr = d.optJSONArray("eq")
        val eq = FloatArray(10) { i -> arr?.optDouble(i, 0.0)?.toFloat() ?: 0f }
        val params = FxParams(
            eqOn = d.optBoolean("eqOn", false), eq = eq,
            gain = d.optDouble("gain", 1.0).toFloat(), bass = d.optDouble("bass", 0.0).toFloat(),
            reverb = d.optDouble("reverb", 0.0).toFloat(), filter = d.optDouble("filter", 0.0).toFloat(),
            distortion = d.optDouble("distortion", 0.0).toFloat(), bitcrush = d.optDouble("bitcrush", 0.0).toFloat(),
            echo = d.optDouble("echo", 0.0).toFloat(), tremolo = d.optDouble("tremolo", 0.0).toFloat(),
            peq = d.optJSONArray("peq")?.let { a -> DoubleArray(a.length()) { a.optDouble(it, 0.0) } } ?: DoubleArray(0),
            peqPre = d.optDouble("peqPre", 0.0).toFloat()
        )
        withSvc(call) { it.fx.params = params; call.resolve() }
    }

    /** The web app's library, mirrored for Android Auto / Assistant / car kits (see Catalog). */
    @PluginMethod
    fun setCatalog(call: PluginCall) {
        val items = call.data.optJSONArray("items"); val pls = call.data.optJSONArray("playlists")
        Thread { Catalog.set(context, items, pls); call.resolve() }.start()
    }

    @PluginMethod
    fun setViz(call: PluginCall) {
        viz = call.getBoolean("on", false) ?: false
        vizWave = call.getBoolean("wave", true) ?: true
        val lead = call.data.optDouble("leadMs", Double.NaN)
        if (!lead.isNaN()) vizLeadUs = (lead.coerceIn(-2500.0, 1000.0) * 1000).toLong()
        withSvc(call) { updateTicker(); call.resolve() }
    }

    /** Pod mode covers the app: the page is told the time once a second and gets half as many spectrums. */
    @PluginMethod
    fun setQuiet(call: PluginCall) {
        val on = call.getBoolean("on", false) ?: false
        main.post {
            quiet = on
            if (!on && ticking) { main.removeCallbacks(ticker); main.post(ticker) }     // the time is right at once
        }
        call.resolve()
    }

    // ---------- video ----------
    @PluginMethod
    fun setVideoRect(call: PluginCall) {
        val x = call.getInt("x") ?: 0; val y = call.getInt("y") ?: 0
        val w = call.getInt("w") ?: 0; val h = call.getInt("h") ?: 0
        val vis = call.getBoolean("visible", true) ?: true
        val vp = NativeVideoView.ViewParams(
            fit = call.getString("fit") ?: "contain",
            sx = (call.getDouble("sx") ?: 1.0).toFloat(), sy = (call.getDouble("sy") ?: 1.0).toFloat(),
            tx = (call.getDouble("tx") ?: 0.0).toFloat(), ty = (call.getDouble("ty") ?: 0.0).toFloat())
        main.post { MainActivity.instance?.let { it.setVideoView(vp); it.placeVideo(x, y, w, h, vis) } }
        call.resolve()
    }

    /** Tilt parallax for native video: offset in device pixels and a zoom, on top of the view (page's Video parallax). */
    @PluginMethod
    fun setVideoParallax(call: PluginCall) {
        val dx = (call.getDouble("dx") ?: 0.0).toFloat(); val dy = (call.getDouble("dy") ?: 0.0).toFloat()
        val s = (call.getDouble("s") ?: 1.0).toFloat()
        val rx = (call.getDouble("rx") ?: 0.0).toFloat(); val ry = (call.getDouble("ry") ?: 0.0).toFloat()
        main.post { MainActivity.playerView?.setParallax(dx, dy, s, rx, ry) }
        call.resolve()
    }

    /**
     * Motion smoothing and the Bluetooth picture delay for native video, as the page's menu sets them.
     * The renderer reports back through the "memc" event (input fps, bypass, failure, extra delay).
     */
    @PluginMethod
    fun setMemc(call: PluginCall) {
        val c = NativeVideoView.MemcConfig(
            mode = call.getString("mode") ?: "off",
            delayMs = (call.getDouble("delayMs") ?: 0.0).toFloat(),
            maxIn = call.getInt("maxIn") ?: 50,
            outFps = call.getInt("outFps") ?: 120,
            strength = (call.getDouble("strength") ?: 0.5).toFloat(),
            quality = call.getInt("quality") ?: 1,
            upscale = call.getInt("upscale") ?: 0,
            sharp = (call.getDouble("sharp") ?: 0.0).toFloat(),
            deband = call.getBoolean("deband") ?: false,
            deblock = call.getBoolean("deblock") ?: false,
            anime = call.getBoolean("anime") ?: false,
            compare = call.getBoolean("compare") ?: false,
            ai = call.getString("ai") ?: "off",
            split = (call.getDouble("split") ?: 0.5).toFloat())
        main.post {
            MainActivity.playerView?.let { pv ->
                srModels[c.ai]?.let { pv.setSrModel(c.ai, it) }   // a new player view gets the model it needs
                pv.onStatus = { m ->
                    val o = JSObject()
                    for ((k, v) in m) o.put(k, v)
                    notifyListeners("memc", o)
                }
                pv.setMemc(c)
            }
            call.resolve()
        }
    }

    /** An AI upscaler as the page builds it (shader sources per pass); kept so a new player view can be given it too. */
    @PluginMethod
    fun setSrModel(call: PluginCall) {
        val id = call.getString("id") ?: run { call.reject("no id"); return }
        val o = call.getObject("spec") ?: run { call.reject("no spec"); return }
        val spec = try { parseSrSpec(o) } catch (e: Exception) { call.reject("bad model: ${e.message}"); return }
        main.post {
            srModels[id] = spec
            MainActivity.playerView?.setSrModel(id, spec)
            call.resolve()
        }
    }
    private val srModels = HashMap<String, NativeVideoView.SrSpec>()
    private fun parseSrSpec(o: org.json.JSONObject): NativeVideoView.SrSpec {
        val chans = HashMap<String, Int>()
        val co = o.getJSONObject("chans")
        for (k in co.keys()) chans[k] = co.getInt(k)
        val pa = o.getJSONArray("passes")
        val passes = ArrayList<NativeVideoView.SrPassSpec>()
        for (i in 0 until pa.length()) {
            val p = pa.getJSONObject(i)
            val oa = p.getJSONArray("outs")
            val sa = p.getJSONArray("slots")
            passes.add(NativeVideoView.SrPassSpec(p.getString("src"), p.getString("out"),
                IntArray(oa.length()) { oa.getInt(it) },
                List(sa.length()) { val s = sa.getJSONObject(it); Pair(s.getString("t"), s.getInt("part")) }))
        }
        return NativeVideoView.SrSpec(o.getString("name"), o.getString("kind"), o.getString("final"), chans, passes, o.getString("fin"))
    }

    /** 32x18 luma grid of the current native frame, for the page's auto-levels (it can't read native frames). */
    @PluginMethod
    fun sampleLuma(call: PluginCall) {
        main.post {
            val pv = MainActivity.playerView ?: run { call.reject("no native video"); return@post }
            pv.sampleLuma { arr ->
                if (arr == null) { call.reject("no frame yet"); return@sampleLuma }
                val ja = org.json.JSONArray()
                for (v in arr) ja.put(v.toDouble())
                call.resolve(JSObject().put("w", 32).put("h", 18).put("luma", ja))
            }
        }
    }

    /** The "Native video player (beta)" setting: installs or removes the native video layer and remembers it. */
    /** Turns the screen for fullscreen video: the Android WebView has no screen.orientation.lock of its own. */
    @PluginMethod
    fun lockOrientation(call: PluginCall) {
        val o = call.getString("orientation") ?: "any"
        main.post {
            val a = MainActivity.instance
            if (a == null) call.reject("no activity") else { a.lockOrientation(o); call.resolve() }
        }
    }
    @PluginMethod
    fun unlockOrientation(call: PluginCall) {
        main.post { MainActivity.instance?.lockOrientation("any"); call.resolve() }
    }

    @PluginMethod
    fun setNativeVideo(call: PluginCall) {
        val on = call.getBoolean("on", false) ?: false
        main.post {
            MainActivity.instance?.setNativeVideo(on)
            MainActivity.playerView?.let { pv -> svc?.let { pv.player = it.player } }
            call.resolve(JSObject().put("on", MainActivity.nativeVideo))
        }
    }

    private val filterParams = FilterParams()
    private val filterEffect = FilterEffect(filterParams)
    private var filterOn = false

    /**
     * The page's whole filter chain (presets, auto-levels, posterize, duotone, sharpen, clarity, adjust
     * sliders) as an ordered list of 8-float ops; see [FilterParams]. Runs on the GPU in one pass.
     */
    @PluginMethod
    fun setVideoFilter(call: PluginCall) {
        val arr = call.data.optJSONArray("ops")
        val n = (arr?.length() ?: 0) / 8
        val flat = FloatArray(n * 8) { k -> arr!!.optDouble(k, 0.0).toFloat() }
        filterParams.set(flat, n)
        val want = n > 0
        MainActivity.playerView?.let { pv ->
            // Our own renderer draws the filters itself, in the same pass as the picture: keep Media3's pipeline out of it.
            pv.filter = if (want) filterParams else null
            withSvc(call) { svc ->
                if (filterOn) { filterOn = false; svc.player.setVideoEffects(emptyList<Effect>()) }
                call.resolve()
            }
            return
        }
        withSvc(call) { svc ->
            if (want != filterOn) {          // only rebuild the GL pipeline when switching on/off, not per slider tick
                filterOn = want
                svc.player.setVideoEffects(if (want) listOf<Effect>(filterEffect) else emptyList<Effect>())
            }
            call.resolve()
        }
    }

    /** What is on screen right now (filters included), as PNG. The surface can't be read from JS. With w: a small, quick JPEG at most that wide. */
    @PluginMethod
    fun snapshot(call: PluginCall) {
        main.post {
            val sv: SurfaceView? = MainActivity.playerView
            if (Build.VERSION.SDK_INT < 24 || sv == null || sv.width <= 0 || sv.height <= 0) { call.reject("no video on screen"); return@post }
            // The view can have a size with nothing to draw on yet (a video still opening, or just closed). Asking for a
            // copy then throws, and here, on the main thread, that closed the whole app.
            if (!sv.isShown || !sv.holder.surface.isValid) { call.reject("no video on screen"); return@post }
            try {
            val max = call.getInt("w") ?: 0
            val small = max in 1 until sv.width
            val bmp = Bitmap.createBitmap(if (small) max else sv.width, if (small) maxOf(1, sv.height * max / sv.width) else sv.height, Bitmap.Config.ARGB_8888)
            PixelCopy.request(sv, bmp, { result ->
                if (result != PixelCopy.SUCCESS) { call.reject("copy failed ($result)"); return@request }
                Thread {
                    try {
                        val out = ByteArrayOutputStream()
                        bmp.compress(if (max > 0) Bitmap.CompressFormat.JPEG else Bitmap.CompressFormat.PNG, if (max > 0) 82 else 100, out)
                        call.resolve(JSObject().put("type", if (max > 0) "image/jpeg" else "image/png").put("png", Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)).put("w", bmp.width).put("h", bmp.height))
                    } catch (e: Exception) { call.reject(e.message ?: "encode failed") }
                }.start()
            }, main)
            } catch (e: Throwable) { call.reject("copy failed: ${e.message}") }
        }
    }

    /** Called by MainActivity: no point decoding video while the app is off-screen. */
    fun setBackground(bg: Boolean) {
        inBackground = bg
        if (!bg && ticking) { main.removeCallbacks(ticker); main.post(ticker) }     // back on screen: the time is right at once
        if (!bg) updateTicker()
        applyVideoTrack(svc?.player ?: return)
    }

    /**
     * The picture is only decoded when there is somewhere to show it. A video played as a song ("To MP3") used to
     * have its picture decoded and thrown away the whole time, which costs a lot on a 4K file.
     */
    private fun applyVideoTrack(p: Player) {
        val off = inBackground || kind != "video"
        if (p.trackSelectionParameters.disabledTrackTypes.contains(C.TRACK_TYPE_VIDEO) == off) return
        p.trackSelectionParameters = p.trackSelectionParameters.buildUpon()
            .setTrackTypeDisabled(C.TRACK_TYPE_VIDEO, off).build()
    }

    /** Window color behind the transparent WebView, so the area around the video matches the page. */
    @PluginMethod
    fun setBackdrop(call: PluginCall) {
        val c = call.getString("color")
        if (c != null) try {
            val col = Color.parseColor(c)
            main.post { MainActivity.instance?.setBackdropColor(col) }
        } catch (_: Exception) {}
        call.resolve()
    }

    @PluginMethod
    fun enterPip(call: PluginCall) { main.post { MainActivity.instance?.enterPip() }; call.resolve() }

    // ---------- embedded audio / subtitle tracks (MKV etc.) ----------
    @PluginMethod
    fun getTracks(call: PluginCall) = withSvc(call) { s ->
        val out = JSArray()
        s.player.currentTracks.groups.forEachIndexed { gi, g ->
            val type = when (g.type) { C.TRACK_TYPE_AUDIO -> "audio"; C.TRACK_TYPE_TEXT -> "text"; else -> null }
            if (type != null) for (ti in 0 until g.length) {
                val f = g.getTrackFormat(ti)
                out.put(JSObject().put("group", gi).put("track", ti).put("type", type)
                    .put("lang", f.language).put("label", f.label).put("codec", f.sampleMimeType)
                    .put("channels", f.channelCount).put("selected", g.isTrackSelected(ti)).put("supported", g.isTrackSupported(ti)))
            }
        }
        call.resolve(JSObject().put("tracks", out))
    }

    @PluginMethod
    fun selectTrack(call: PluginCall) {
        val type = call.getString("type") ?: "audio"
        val group = call.getInt("group") ?: -1
        val track = call.getInt("track") ?: 0
        withSvc(call) { s ->
            val ts = s.player.trackSelectionParameters.buildUpon()
            val tt = if (type == "text") C.TRACK_TYPE_TEXT else C.TRACK_TYPE_AUDIO
            if (group < 0) ts.setTrackTypeDisabled(tt, true)
            else {
                val g = s.player.currentTracks.groups.getOrNull(group)
                if (g == null) { call.reject("no such group"); return@withSvc }
                ts.setTrackTypeDisabled(tt, false).setOverrideForType(TrackSelectionOverride(g.mediaTrackGroup, track))
            }
            s.player.trackSelectionParameters = ts.build()
            call.resolve()
        }
    }
}


/**
 * Makes sure ExoPlayer is only ever given a source it can seek, and finds a track's duration without
 * relying on the extractor. A source that cannot be randomly read (a pipe-backed content:// provider) is
 * copied to the app cache once; local files and normal providers are used as they are.
 */
internal object SourceResolver {
    private fun randomAccess(ctx: Context, u: Uri): Boolean {
        if (u.scheme != "content") return true      // file paths: fine; http(s): the server decides, see recoverSeek
        return try {
            val afd = ctx.contentResolver.openAssetFileDescriptor(u, "r") ?: return false
            afd.use {
                try { Os.lseek(it.fileDescriptor, 0L, OsConstants.SEEK_CUR); true }
                catch (e: ErrnoException) { false }      // ESPIPE: a pipe, cannot seek
            }
        } catch (e: Exception) { true }
    }

    /** [uriStr] itself when it is seekable, otherwise a file:// copy of it. */
    fun playable(ctx: Context, uriStr: String): String =
        if (VlcEngine.needsVlcAccess(uriStr)) VlcEngine.fetchBlocking(ctx, uriStr)     // smb/ftp/sftp/nfs share: copy it first
        else if (randomAccess(ctx, Uri.parse(uriStr))) uriStr else localCopy(ctx, uriStr)

    private fun hash(s: String) = MessageDigest.getInstance("SHA-1").digest(s.toByteArray()).joinToString("") { "%02x".format(it) }

    fun localCopy(ctx: Context, uriStr: String): String {
        val u = Uri.parse(uriStr)
        val dir = File(ctx.cacheDir, "pp-seekable").apply { mkdirs() }
        val ext = (u.lastPathSegment ?: "").substringAfterLast('.', "").lowercase()
            .takeIf { it.length in 1..5 && it.all { c -> c.isLetterOrDigit() } } ?: "bin"
        val out = File(dir, hash(uriStr) + "." + ext)
        if (out.exists() && out.length() > 0) { out.setLastModified(System.currentTimeMillis()); return Uri.fromFile(out).toString() }
        val tmp = File(dir, out.name + "." + System.nanoTime() + ".part")
        val input = (if (u.scheme == "http" || u.scheme == "https") java.net.URL(uriStr).openStream()
                     else ctx.contentResolver.openInputStream(u)) ?: throw IOException("cannot open $uriStr")
        try {
            input.use { i -> tmp.outputStream().use { o -> i.copyTo(o, 64 * 1024) } }
            if (!tmp.renameTo(out) && !out.exists()) throw IOException("cannot store copy")
        } finally { tmp.delete() }
        // keep the cache small: the newest few copies cover the current and queued tracks
        dir.listFiles()?.filter { !it.name.endsWith(".part") }?.sortedByDescending { it.lastModified() }?.drop(6)?.forEach { it.delete() }
        return Uri.fromFile(out).toString()
    }

    /** Duration from the platform's own parser; -1 when it cannot tell. */
    fun probeDurationMs(ctx: Context, uriStr: String): Long {
        val r = MediaMetadataRetriever()
        return try {
            val u = Uri.parse(uriStr)
            if (u.scheme == "http" || u.scheme == "https") r.setDataSource(uriStr, HashMap<String, String>()) else r.setDataSource(ctx, u)
            r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: -1L
        } catch (e: Exception) { -1L } finally { try { r.release() } catch (e: Exception) {} }
    }
}
