package com.pressplay.media

import android.content.Context
import android.view.Surface
import android.view.SurfaceView
import org.json.JSONArray
import org.json.JSONObject

/**
 * The VLC player's picture, drawn by the app's own renderer ([NativeVideoView]) instead of libVLC's: libVLC still
 * decodes (in hardware where it can) but into this view's surface, so the app's video filters, motion smoothing,
 * sharpening, debanding and upscaling all work on VLC videos too, on the GPU, without software decoding.
 * A plain-typed front for the Java player screen. Main thread.
 */
class VlcPicture(ctx: Context) {
    private val v = NativeVideoView(ctx)
    private val filters = FilterParams()

    val view: SurfaceView get() = v

    /** [cb] gets the surface to hand libVLC, as soon as the renderer has made it. */
    fun onSurface(cb: (Surface) -> Unit) { v.onInput = cb }
    /** Frames shown so far: 0 while playing means the picture is not getting through. */
    fun shown(): Long = v.framesShown
    /** [cb] once, when the next frame is on screen. */
    fun onNextFrame(cb: () -> Unit) = v.onNextFrame(cb)
    fun details(): String = "frames in ${v.framesIn}, shown ${v.framesShown}, " + v.details()

    /** Status of smoothing / enhancement (input fps, bypass, failure), as the app's menu shows it. */
    fun onStatus(cb: (String) -> Unit) { v.onStatus = { m -> cb(JSONObject(m as Map<*, *>).toString()) } }

    fun setVideo(width: Int, height: Int, pixelRatio: Float, fps: Float) = v.setSourceVideo(width, height, pixelRatio, fps)
    fun setPlaying(playing: Boolean) = v.setSourcePlaying(playing)
    fun seeked() = v.sourceSeeked()

    /** The page's filter chain as flat 8-float ops (see [FilterParams]); null or empty for none. */
    fun setFilter(ops: FloatArray?) {
        if (ops == null || ops.size < 8) { v.filter = null; return }
        filters.set(ops, ops.size / 8)
        v.filter = filters
    }

    /** How the picture fills the screen: fit "contain" / "cover" / "fill", and a zoom / forced-ratio scale. */
    fun setView(fit: String, sx: Float, sy: Float) = v.setView(NativeVideoView.ViewParams(fit, sx, sy, 0f, 0f))

    /** Motion smoothing and picture enhancement, as the page's nativeMemcConfig() gives them. */
    fun setMemc(json: String?) {
        val o = try { if (json.isNullOrEmpty()) JSONObject() else JSONObject(json) } catch (e: Exception) { JSONObject() }
        v.setMemc(NativeVideoView.MemcConfig(
            mode = o.optString("mode", "off"),
            delayMs = 0f,                                  // libVLC keeps sound and picture in step itself
            maxIn = o.optInt("maxIn", 50),
            outFps = o.optInt("outFps", 120),
            strength = o.optDouble("strength", 0.5).toFloat(),
            quality = o.optInt("quality", 1),
            upscale = o.optInt("upscale", 0),
            sharp = o.optDouble("sharp", 0.0).toFloat(),
            deband = o.optBoolean("deband", false),
            deblock = o.optBoolean("deblock", false),
            anime = o.optBoolean("anime", false),
            compare = false,
            ai = "off",                                    // the AI upscaler's model lives in the page
            split = 0.5f))
    }

    fun release() = v.release()

    companion object {
        /** A JSON array of numbers to floats (for the filter ops the page sends). */
        @JvmStatic fun floats(a: JSONArray?): FloatArray? {
            if (a == null) return null
            return FloatArray(a.length()) { a.optDouble(it, 0.0).toFloat() }
        }
    }
}
