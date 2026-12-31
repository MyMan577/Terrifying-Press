package com.pressplay.media

import android.Manifest
import android.app.PictureInPictureParams
import android.content.Intent
import android.content.pm.ActivityInfo
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.util.Rational
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebChromeClient
import android.webkit.WebView
import androidx.activity.OnBackPressedCallback
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.media3.common.util.UnstableApi
import com.getcapacitor.BridgeActivity
import com.getcapacitor.BridgeWebChromeClient
import com.getcapacitor.WebViewListener

/**
 * Hosts the WebView UI on top of a native video surface. The video is decoded by MediaCodec and
 * drawn by a SurfaceView sitting *under* a transparent WebView, so frames never pass through the
 * page compositor (that path is what dropped frames). HTML controls and subtitles still draw over it.
 */
@UnstableApi
class MainActivity : BridgeActivity() {

    companion object {
        @Volatile var instance: MainActivity? = null
        /** The native video picture (our own GL renderer), when the native video setting is on. */
        @Volatile var playerView: NativeVideoView? = null
        /**
         * Native SurfaceView video under the WebView: the "Native video player (beta)" setting (default off).
         * The page asks for it through PPPlayer.setNativeVideo, which also saves it here for the next start.
         */
        @Volatile var nativeVideo = false
        /** Between onStart and onStop: the app is on screen (or in picture-in-picture), so the page is running. */
        @Volatile var visible = false
        private const val PREFS = "pp_video"
        /** When the page's process ended lately (onPageGone). */
        private val goneAt = ArrayList<Long>()
        /** This start only opens the page again: what the app was opened with (a file, a widget button) was done already. */
        private var again = false
        private const val PAGE_BG = 0xFF0C0D10.toInt()   // until the page reports its own color
    }

    /** Main thread. See [PageAwake]. */
    private fun applyPagePriority(lowerWhenHidden: Boolean) {
        if (Build.VERSION.SDK_INT < 26) return
        try { bridge?.webView?.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, lowerWhenHidden) } catch (_: Exception) {}
    }

    /**
     * The page runs in a process of its own. When that crashes, or Android closes it for its memory, Android ends the whole
     * app, music too, unless the app says it can go on: so the page is opened again, as after Back, and what plays goes on
     * (the page takes the song over from the player service, PPNative.adopt). Out of sight with nothing playing the screen
     * is just closed: the next tap on the icon opens it. A page that keeps crashing is not opened for ever.
     */
    private fun onPageGone(detail: RenderProcessGoneDetail?): Boolean {
        val now = SystemClock.elapsedRealtime()
        goneAt.removeAll { now - it > 60_000 }
        goneAt.add(now)
        if (Build.VERSION.SDK_INT < 26 || goneAt.size > 2) return false
        try { StoragePlugin.pageGone(applicationContext, detail?.didCrash() ?: true) } catch (_: Exception) {}
        val open = visible || PageAwake.active()
        PageAwake.set("game", false)   // the game was in that page (GameModePlugin)
        window.decorView.post { if (!isFinishing && !isDestroyed) { if (open) { again = true; recreate() } else finish() } }
        return true
    }
    private var backdrop = PAGE_BG
    private var seeThrough = false

    private var inPip = false
    private var rect = intArrayOf(0, 0, 0, 0)
    private var rectVisible = false

    override fun onCreate(savedInstanceState: Bundle?) {
        // existing vocal-separation plugins (Java)
        registerPlugin(OnnxSeparatorPlugin::class.java)
        registerPlugin(SpleeterSeparatorPlugin::class.java)
        registerPlugin(BackupPlugin::class.java)   // streams big exports (library backup) straight into Download/Press Play
        registerPlugin(EmbedPlugin::class.java)     // native MiniLM sentence embeddings
        registerPlugin(StoragePlugin::class.java)   // real device free/used space for the Storage bar
        registerPlugin(TranslatePlugin::class.java) // on-device lyrics translation (ML Kit)
        registerPlugin(SpeechPlugin::class.java)    // Bloopy's native voice (the phone's own text-to-speech)
        // native player layer
        registerPlugin(NativePlayerPlugin::class.java)
        registerPlugin(LibraryPlugin::class.java)
        registerPlugin(JobsPlugin::class.java)
        registerPlugin(NotifyPlugin::class.java)     // reminders, tips and rewards (pp-notify.js), shown with the app closed
        registerPlugin(GameModePlugin::class.java)   // games page: 120 Hz lock, screen awake, renderer priority
        registerPlugin(VlcPlugin::class.java)        // VLC engine: formats nothing else plays, network shares
        super.onCreate(savedInstanceState)
        instance = this
        bridge?.addWebViewListener(object : WebViewListener() {
            override fun onRenderProcessGone(webView: WebView?, detail: RenderProcessGoneDetail?): Boolean = onPageGone(detail)
        })
        PageAwake.attach { lower -> applyPagePriority(lower) }   // also applies the current reasons to this new window
        nativeVideo = getSharedPreferences(PREFS, MODE_PRIVATE).getBoolean("native", false)
        installVideoLayer()
        installKeyboardFit()
        installBack()
        installFullscreen()   // after installBack: the last callback added runs first, so Back leaves fullscreen before anything else
        if (again) again = false else handleIntent(intent)
        askPermissions()
    }

    /**
     * Keeps the page above the on-screen keyboard. On this phone the keyboard slid over the page without the page getting
     * shorter (adjustResize had no effect), so popups and dialogs for editing a title or artist ended up under it. When the
     * keyboard is up, the WebView's bottom edge is lifted by exactly the part the keyboard covers, so the page really is
     * shorter and everything fixed to it moves up. If the system already resized the window, the overlap is 0 and nothing
     * changes.
     */
    private var kbGap = 0
    private fun installKeyboardFit() {
        if (bridge?.webView == null) return
        val decor = window.decorView
        val imeOf = { insets: WindowInsetsCompat ->
            if (insets.isVisible(WindowInsetsCompat.Type.ime())) insets.getInsets(WindowInsetsCompat.Type.ime()).bottom else 0
        }
        // Read at the top of the window, before any view uses the insets up; the window's own handling still runs.
        ViewCompat.setOnApplyWindowInsetsListener(decor) { v, insets ->
            val ime = imeOf(insets)
            v.post { fitKeyboard(ime) }
            ViewCompat.onApplyWindowInsets(v, insets)
        }
        // Backup: some keyboards only show up as a layout change.
        decor.viewTreeObserver.addOnGlobalLayoutListener {
            val ins = ViewCompat.getRootWindowInsets(decor) ?: return@addOnGlobalLayoutListener
            fitKeyboard(imeOf(ins))
        }
    }
    private fun fitKeyboard(ime: Int) {
        val web = bridge?.webView ?: return
        val lp = web.layoutParams as? ViewGroup.MarginLayoutParams ?: return
        val loc = IntArray(2)
        web.getLocationInWindow(loc)
        val winH = window.decorView.height
        if (winH <= 0) return
        val fullBottom = loc[1] + web.height + kbGap                  // where the WebView ends without our lift
        val gap = if (ime > 0) (fullBottom - (winH - ime)).coerceIn(0, winH / 2 + ime) else 0
        if (gap == kbGap) return
        kbGap = gap
        lp.bottomMargin = gap
        web.layoutParams = lp
    }

    private fun installVideoLayer() {
        if (!nativeVideo || playerView != null) return      // off: video plays in the normal web <video>
        val web = bridge.webView
        val parent = web.parent as ViewGroup
        val pv = NativeVideoView(this).apply {
            visibility = View.GONE
            layoutParams = ViewGroup.MarginLayoutParams(0, 0)
        }
        parent.addView(pv, 0)          // index 0 = behind the WebView
        playerView = pv
        PlaybackService.instance?.let { pv.player = it.player }
    }

    /** Switches the native video layer on or off right away and remembers it. Main thread. */
    fun setNativeVideo(on: Boolean) {
        getSharedPreferences(PREFS, MODE_PRIVATE).edit().putBoolean("native", on).apply()
        nativeVideo = on
        if (on) { installVideoLayer(); return }
        val pv = playerView ?: return
        pv.release()
        (pv.parent as? ViewGroup)?.removeView(pv)
        playerView = null
        setSeeThrough(false)
    }

    /**
     * The WebView is only see-through while a native video is actually on screen. A transparent WebView
     * makes every page frame blend over the window, so keeping it opaque the rest of the time keeps the UI fast.
     */
    private fun setSeeThrough(on: Boolean) {
        if (on == seeThrough) return
        seeThrough = on
        bridge?.webView?.setBackgroundColor(if (on) Color.TRANSPARENT else backdrop)
    }

    fun setBackdropColor(c: Int) {
        backdrop = c
        window?.setBackgroundDrawable(android.graphics.drawable.ColorDrawable(c))
        if (!seeThrough) bridge?.webView?.setBackgroundColor(c)
    }

    /** Fit mode, zoom, pan and forced ratio, as the page's view menu and gestures set them. */
    fun setVideoView(p: NativeVideoView.ViewParams) { playerView?.setView(p) }

    // ---------- called from NativePlayerPlugin (main thread) ----------
    fun showVideoLayer(show: Boolean) {
        val pv = playerView ?: return
        if (!show) { pv.visibility = View.GONE; setSeeThrough(false); return }
        if (rectVisible || inPip) { pv.visibility = View.VISIBLE; setSeeThrough(true) }
    }

    /** x/y/w/h are device pixels relative to the WebView's top-left. */
    fun placeVideo(x: Int, y: Int, w: Int, h: Int, visible: Boolean) {
        rect = intArrayOf(x, y, w, h); rectVisible = visible && w > 0 && h > 0
        if (inPip) return
        val pv = playerView ?: return
        val lp = pv.layoutParams
        // Only a real size change lays the view out again: zoom and pan send the same box many times a second, and
        // setting the layout params every time made Android measure and lay out the video view on every frame.
        if (lp.width != w || lp.height != h) { lp.width = w; lp.height = h; pv.layoutParams = lp }
        if (pv.translationX != x.toFloat()) pv.translationX = x.toFloat()
        if (pv.translationY != y.toFloat()) pv.translationY = y.toFloat()
        val show = rectVisible && NativePlayerPlugin.instance != null
        pv.visibility = if (show) View.VISIBLE else View.GONE
        setSeeThrough(show)
    }

    fun keepScreenOn(on: Boolean) {
        runOnUiThread {
            if (on) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }
    }

    // ---------- Back button / back gesture ----------
    /**
     * Without this, Back went straight to the default and closed the app, whatever was open. Each press now goes to the page
     * first: window.ppBack() closes the top-most thing (a menu, dialog, the queue, the player, a folder, a game, another tab)
     * and says whether it did. Only when nothing is left does the app go to the background, like Home, so music keeps playing
     * and the page is still there when you come back.
     */
    private var backBusy = false
    private val pageBack = object : OnBackPressedCallback(true) {
        override fun handleOnBackPressed() {
            val web = bridge?.webView
            if (web == null) { moveTaskToBack(true); return }
            if (backBusy) return               // the page is still answering the last press
            backBusy = true
            var answered = false
            val fallback = Runnable {          // a page that is stuck or still loading never answers
                if (answered) return@Runnable
                answered = true; backBusy = false
                if (web.canGoBack()) web.goBack() else moveTaskToBack(true)
            }
            web.postDelayed(fallback, 1500)
            web.evaluateJavascript("(function(){try{return !!(window.ppBack&&window.ppBack());}catch(e){return false;}})()") { r ->
                if (answered) return@evaluateJavascript
                answered = true; backBusy = false
                web.removeCallbacks(fallback)
                if (r != "true") { if (web.canGoBack()) web.goBack() else moveTaskToBack(true) }
            }
        }
    }

    private fun installBack() { onBackPressedDispatcher.addCallback(this, pageBack) }

    // ---------- Fullscreen (the page's requestFullscreen) ----------
    /**
     * Capacitor's own WebChromeClient answers every fullscreen request by canceling it straight away and never showing the
     * fullscreen view, so the page went into fullscreen with nothing on screen: a black screen. Here the WebView's fullscreen
     * view is really shown over the whole window, with the status and navigation bars hidden (swipe from an edge to peek)
     * and the camera cutout used too. Back leaves fullscreen. The page's exitFullscreen() comes back through onHideCustomView.
     */
    private var fsView: View? = null
    private var fsCallback: WebChromeClient.CustomViewCallback? = null
    private var fsCutoutBefore = 0
    private val fsBack = object : OnBackPressedCallback(false) {
        override fun handleOnBackPressed() { hideFullscreen(true) }
    }

    private fun installFullscreen() {
        val b = bridge ?: return
        val web = b.webView ?: return
        web.setWebChromeClient(object : BridgeWebChromeClient(b) {
            override fun onShowCustomView(view: View?, callback: WebChromeClient.CustomViewCallback?) {
                if (view == null) { callback?.onCustomViewHidden(); return }
                showFullscreen(view, callback)
            }
            override fun onHideCustomView() { hideFullscreen(false) }
        })
        onBackPressedDispatcher.addCallback(this, fsBack)
    }

    private fun showFullscreen(view: View, callback: WebChromeClient.CustomViewCallback?) {
        if (fsView != null) hideFullscreen(true)
        val decor = window.decorView as? ViewGroup ?: run { callback?.onCustomViewHidden(); return }
        fsView = view; fsCallback = callback
        // See-through only while the native video layer is showing: then the picture under the page must still show.
        view.setBackgroundColor(if (seeThrough) Color.TRANSPARENT else Color.BLACK)
        decor.addView(view, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        if (Build.VERSION.SDK_INT >= 28) {
            val lp = window.attributes
            fsCutoutBefore = lp.layoutInDisplayCutoutMode
            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
            window.attributes = lp
        }
        val ctl = WindowCompat.getInsetsController(window, decor)
        ctl.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        ctl.hide(WindowInsetsCompat.Type.systemBars())
        fsBack.isEnabled = true
    }

    /** [tellPage]: the app ended it (Back, a second request), so the WebView is told to leave fullscreen too. */
    private fun hideFullscreen(tellPage: Boolean) {
        val v = fsView ?: return
        val cb = fsCallback
        fsView = null; fsCallback = null
        fsBack.isEnabled = false
        (v.parent as? ViewGroup)?.removeView(v)
        if (Build.VERSION.SDK_INT >= 28) {
            val lp = window.attributes
            lp.layoutInDisplayCutoutMode = fsCutoutBefore
            window.attributes = lp
        }
        WindowCompat.getInsetsController(window, window.decorView).show(WindowInsetsCompat.Type.systemBars())
        if (tellPage) try { cb?.onCustomViewHidden() } catch (_: Exception) {}
    }

    /** Screen orientation for the page ("landscape", "portrait", or anything else to follow the sensor again). */
    fun lockOrientation(o: String) {
        requestedOrientation = when (o) {
            "landscape" -> ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
            "portrait" -> ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT
            else -> ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
        }
    }

    // ---------- Picture-in-picture ----------
    fun enterPip() {
        if (Build.VERSION.SDK_INT < 26 || !packageManager.hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE)) return
        val a = NativePlayerPlugin.videoAspect.coerceIn(0.42f, 2.39f)
        val b = PictureInPictureParams.Builder().setAspectRatio(Rational((a * 1000).toInt(), 1000))
        if (Build.VERSION.SDK_INT >= 31) b.setAutoEnterEnabled(NativePlayerPlugin.videoPlaying)
        try { enterPictureInPictureMode(b.build()) } catch (_: Exception) {}
    }

    override fun onUserLeaveHint() {
        super.onUserLeaveHint()
        if (NativePlayerPlugin.videoPlaying) enterPip()
    }

    override fun onPictureInPictureModeChanged(isInPictureInPictureMode: Boolean, newConfig: Configuration) {
        super.onPictureInPictureModeChanged(isInPictureInPictureMode, newConfig)
        inPip = isInPictureInPictureMode
        val pv = playerView ?: return
        val web = bridge.webView
        if (inPip) {
            web.visibility = View.INVISIBLE
            val lp = pv.layoutParams; lp.width = ViewGroup.LayoutParams.MATCH_PARENT; lp.height = ViewGroup.LayoutParams.MATCH_PARENT
            pv.layoutParams = lp; pv.translationX = 0f; pv.translationY = 0f; pv.visibility = View.VISIBLE
        } else {
            web.visibility = View.VISIBLE
            placeVideo(rect[0], rect[1], rect[2], rect[3], rectVisible)
        }
        NativePlayerPlugin.instance?.emitPip(isInPictureInPictureMode)
    }

    // ---------- lifecycle: don't decode video nobody can see ----------
    override fun onStart() { super.onStart(); visible = true; NativePlayerPlugin.instance?.setBackground(false) }
    override fun onStop() {
        super.onStop()
        visible = false
        if (!inPip) NativePlayerPlugin.instance?.setBackground(true)
    }

    // ---------- "Open with" / "Share to" ----------
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleIntent(intent)
        LibraryPlugin.instance?.pushOpen()
    }

    private fun handleIntent(i: Intent?) {
        i ?: return
        val uris = mutableListOf<Uri>()
        // Widget buttons and app shortcuts: an action for the page to run (pp-widgets.js). Not again when reopened from Recents.
        val fresh = (i.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) == 0
        when (i.action) {
            "com.pressplay.media.RESUME" -> if (fresh) LibraryPlugin.queueAction("resume")
            "com.pressplay.media.LIBRARY" -> if (fresh) LibraryPlugin.queueAction("library")
            WidgetActionActivity.ACTION -> i.getStringExtra("act")?.let { if (fresh && WidgetActionActivity.valid(it)) LibraryPlugin.queueAction(it) }
            "android.media.action.MEDIA_PLAY_FROM_SEARCH" -> LibraryPlugin.queueSearch(i.getStringExtra(android.app.SearchManager.QUERY) ?: "")
            // Streams and network shares are not files: the page adds them like "Open URL" (played by ExoPlayer,
            // or by the VLC engine for what ExoPlayer cannot take). Local files keep the library's import path.
            Intent.ACTION_VIEW -> i.data?.let { if (it.scheme?.lowercase() in remoteSchemes) VlcPlugin.queueUrl(it.toString()) else uris.add(it) }
            Intent.ACTION_SEND -> streamExtra(i)?.let { uris.add(it) }
            Intent.ACTION_SEND_MULTIPLE ->
                if (Build.VERSION.SDK_INT >= 33) i.getParcelableArrayListExtra(Intent.EXTRA_STREAM, Uri::class.java)?.let { uris.addAll(it) }
                else @Suppress("DEPRECATION") i.getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM)?.let { uris.addAll(it) }
        }
        if (uris.isNotEmpty()) LibraryPlugin.queueOpen(uris)
    }

    private val remoteSchemes = setOf("http", "https", "rtsp", "rtsps", "rtmp", "rtmps", "mms", "mmsh", "smb", "ftp", "ftps", "sftp", "nfs", "udp", "rtp", "srt")

    private fun streamExtra(i: Intent): Uri? =
        if (Build.VERSION.SDK_INT >= 33) i.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
        else @Suppress("DEPRECATION") i.getParcelableExtra(Intent.EXTRA_STREAM)

    /**
     * Asks for notifications (Android 13+) and for access to the device's audio and video, in one system prompt.
     * Media access is only asked once so a "Don't allow" is never nagged about; the system picker keeps working either way.
     */
    private fun askPermissions() {
        val need = mutableListOf<String>()
        if (Build.VERSION.SDK_INT >= 33 && !granted(Manifest.permission.POST_NOTIFICATIONS))
            need.add(Manifest.permission.POST_NOTIFICATIONS)

        val prefs = getSharedPreferences("pp_permissions", MODE_PRIVATE)
        if (!prefs.getBoolean("asked_media", false)) {
            val missing = mediaPermissions().filter { !granted(it) }
            if (missing.isNotEmpty()) need.addAll(missing)
            prefs.edit().putBoolean("asked_media", true).apply()
        }

        if (need.isNotEmpty()) ActivityCompat.requestPermissions(this, need.toTypedArray(), 7)
    }

    private fun mediaPermissions(): Array<String> =
        if (Build.VERSION.SDK_INT >= 33) arrayOf(Manifest.permission.READ_MEDIA_AUDIO, Manifest.permission.READ_MEDIA_VIDEO)
        else arrayOf(Manifest.permission.READ_EXTERNAL_STORAGE)

    private var mediaDone: (() -> Unit)? = null

    /** Called from LibraryPlugin ("Scan phone"): shows the media prompt if needed, then runs [done] either way. */
    fun requestMediaAccess(done: () -> Unit) {
        val need = mediaPermissions().filter { !granted(it) }
        if (need.isEmpty()) { done(); return }
        mediaDone = done
        ActivityCompat.requestPermissions(this, need.toTypedArray(), 8)
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == 8) { val cb = mediaDone; mediaDone = null; cb?.invoke() }
    }

    private fun granted(permission: String) =
        ContextCompat.checkSelfPermission(this, permission) == PackageManager.PERMISSION_GRANTED

    override fun onDestroy() {
        if (instance === this) { instance = null; playerView?.release(); playerView = null; PageAwake.attach(null) }
        super.onDestroy()
    }
}

/**
 * Keeps the page running while the app is off-screen, for as long as any reason holds ("media": something is loaded
 * in the player, "game": a game is open).
 *
 * By default Android lowers the page's process as soon as the app is hidden, and the system (Samsung especially)
 * then freezes it. Notification Next and Previous are answered by the page, because it owns shuffle, repeat and
 * queues, so they waited and all ran at once when the app was opened. Once no reason is left, the default comes back.
 *
 * Kept outside MainActivity (which is marked as using Media3's unstable API) so Java plugins can call it.
 */
object PageAwake {
    private val main = android.os.Handler(android.os.Looper.getMainLooper())
    private val reasons = mutableSetOf<String>()   // main thread only

    /** Main thread only. MainActivity's: called with true when the page may be lowered in the background again. */
    private var apply: ((Boolean) -> Unit)? = null

    /** Main thread. A new window (or null when it goes): the current reasons are applied to it at once. */
    fun attach(f: ((Boolean) -> Unit)?) { apply = f; f?.invoke(reasons.isEmpty()) }

    /** Main thread. Whether the page is being kept running in the background now. */
    fun active() = reasons.isNotEmpty()

    /** Any thread. */
    @JvmStatic fun set(why: String, on: Boolean) {
        main.post {
            val changed = if (on) reasons.add(why) else reasons.remove(why)
            if (changed) apply?.invoke(reasons.isEmpty())
        }
    }
}
