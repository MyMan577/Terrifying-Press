
import java.nio.ByteBuffer
import kotlin.math.*

object C { const val ENCODING_PCM_16BIT = 2; const val ENCODING_PCM_24BIT = 21; const val ENCODING_PCM_32BIT = 22 }
class AudioFormat(val sampleRate: Int, val channelCount: Int, val encoding: Int) { companion object { val NOT_SET = AudioFormat(-1, -1, -1) } }
abstract class BaseAudioProcessor { private var o = ByteBuffer.allocateDirect(1 shl 16).order(java.nio.ByteOrder.nativeOrder())
  protected fun replaceOutputBuffer(n: Int): ByteBuffer { o.clear(); return o }
  fun configure(f: AudioFormat) = onConfigure(f)
  protected abstract fun onConfigure(f: AudioFormat): AudioFormat; protected open fun onFlush() {}; protected open fun onReset() {}; abstract fun queueInput(b: ByteBuffer) }
fun main() {
  val rate = 48000; val fr = 4800; val inb = ByteBuffer.allocateDirect(fr * 4).order(java.nio.ByteOrder.nativeOrder()); val rnd = java.util.Random(1)
  for (i in 0 until fr) { val v = (sin(i * 0.05) * 9000 + sin(i * 0.31) * 5000 + rnd.nextInt(3000)).toInt().toShort(); inb.putShort(v); inb.putShort((v * 0.8).toInt().toShort()) }
  val eq = FloatArray(10) { if (it % 2 == 0) 4f else -3f }
  fun pq(n: Int) = DoubleArray(n * 4) { val k = it / 4; when (it % 4) { 0 -> 0.0; 1 -> 30.0 * Math.pow(1.17, k.toDouble()); 2 -> 1.4; else -> if (k % 2 == 0) 3.0 else -2.0 } }
  val L = listOf("nothing on" to FxParams(), "10-band EQ" to FxParams(eqOn = true, eq = eq), "boost 200%" to FxParams(gain = 2f), "bass" to FxParams(bass = 0.5f), "headphone profile (10 filters)" to FxParams(peq = pq(10), peqPre = -5f), "31 bands" to FxParams(peq = pq(31), peqPre = -5f), "48 filters" to FxParams(peq = pq(48), peqPre = -5f), "reverb" to FxParams(reverb = 0.4f), "everything" to FxParams(true, eq, 2f, 0.5f, 0.3f, 0.2f, 0.2f, 0.2f, 0.2f, 0.2f, pq(10), -5f))
  for (round in 0..1) for ((n, p) in L) { val x = FxAudioProcessor(); x.configure(AudioFormat(rate, 2, 2)); x.params = p
    val warm = if (round == 0) 100 else 50; for (i in 0 until warm) { inb.rewind(); x.queueInput(inb) }
    val t = System.nanoTime(); for (i in 0 until 200) { inb.rewind(); x.queueInput(inb) }; if (round == 1) println("FXTIME %-32s %.2f ms of work a second of music".format(n, (System.nanoTime() - t) / 1e6 / 20)) }
  val x = FxAudioProcessor(); x.configure(AudioFormat(rate, 2, 2)); for (i in 0 until 30) { inb.rewind(); x.queueInput(inb) }
  val f = ByteArray(512); val w = ByteArray(512); var sink = 0
  for (r in 0..2) { val t = System.nanoTime(); for (i in 0 until 6000) { x.analyse(f, w, FxAudioProcessor.UNSET) }; val a = System.nanoTime(); for (i in 0 until 6000) sink += java.util.Base64.getEncoder().encodeToString(f).length; val b = System.nanoTime()
    if (r == 2) println("FFTTIME spectrum %.2f ms a second, as text %.2f ms a second (60 a second) %d".format((a - t) / 1e6 / 100, (b - a) / 1e6 / 100, sink and 1)) }
}

/** Immutable snapshot of every effect knob. Swapped atomically from the plugin thread. */
class FxParams(
    val eqOn: Boolean = false,
    val eq: FloatArray = FloatArray(10),   // dB per band, same 10 bands as the web EQ
    val gain: Float = 1f,                  // master / per-track boost, linear (1 = off, up to 10)
    val bass: Float = 0f,                  // 0..1
    val reverb: Float = 0f,                // 0..1
    val filter: Float = 0f,                // -1 (lowpass sweep) .. 1 (highpass sweep)
    val distortion: Float = 0f,            // 0..1
    val bitcrush: Float = 0f,              // 0..1
    val echo: Float = 0f,                  // 0..1
    val tremolo: Float = 0f,               // 0..1
    // Parametric EQ (pp-peq.js): up to PEQ_MAX filters as [type, Hz, Q, dB] each (type 0 peak, 1 low shelf,
    // 2 high shelf), and a preamp in dB, usually negative so the boosts don't clip (AutoEq profiles give one).
    val peq: DoubleArray = DoubleArray(0),
    val peqPre: Float = 0f
) {
    val peqOn: Boolean get() = peq.size >= 4 && (abs(peqPre) >= 0.05f || (peq.indices step 4).any { abs(peq.getOrElse(it + 3) { 0.0 }) >= 0.05 })
    val neutral: Boolean
        get() = (!eqOn || eq.all { abs(it) < 0.05f }) && !peqOn && abs(gain - 1f) < 0.001f &&
                bass < 0.01f && reverb < 0.01f && abs(filter) < 0.01f && distortion < 0.01f &&
                bitcrush < 0.01f && echo < 0.01f && tremolo < 0.01f
}

private class Biquad {
    var b0 = 1.0; var b1 = 0.0; var b2 = 0.0; var a1 = 0.0; var a2 = 0.0
    private var z1 = 0.0; private var z2 = 0.0
    fun process(x: Double): Double {
        val y = b0 * x + z1
        z1 = b1 * x - a1 * y + z2
        z2 = b2 * x - a2 * y
        if (abs(z1) < 1e-25) z1 = 0.0
        if (abs(z2) < 1e-25) z2 = 0.0
        return y
    }
    fun reset() { z1 = 0.0; z2 = 0.0 }
    private fun set(nb0: Double, nb1: Double, nb2: Double, na0: Double, na1: Double, na2: Double) {
        b0 = nb0 / na0; b1 = nb1 / na0; b2 = nb2 / na0; a1 = na1 / na0; a2 = na2 / na0
    }
    fun identity() { b0 = 1.0; b1 = 0.0; b2 = 0.0; a1 = 0.0; a2 = 0.0 }
    // The same formulas the WebView's BiquadFilterNode uses, so a knob sounds the same in both engines.
    private fun w(sr: Double, f: Double) = 2 * PI * min(f, sr * 0.49) / sr
    fun peaking(sr: Double, f: Double, q: Double, db: Double) {
        val a = 10.0.pow(db / 40.0); val w = w(sr, f)
        val al = sin(w) / (2 * q); val c = cos(w)
        set(1 + al * a, -2 * c, 1 - al * a, 1 + al / a, -2 * c, 1 - al / a)
    }
    fun lowShelf(sr: Double, f: Double, db: Double) {
        val a = 10.0.pow(db / 40.0); val w = w(sr, f)
        val c = cos(w); val al = sin(w) / 2 * sqrt(2.0); val sa = 2 * sqrt(a) * al
        set(a * ((a + 1) - (a - 1) * c + sa), 2 * a * ((a - 1) - (a + 1) * c), a * ((a + 1) - (a - 1) * c - sa),
            (a + 1) + (a - 1) * c + sa, -2 * ((a - 1) + (a + 1) * c), (a + 1) + (a - 1) * c - sa)
    }
    /** Low or high shelf with a Q (RBJ cookbook, as EqualizerAPO and AutoEq use them; Q 0.707 is the usual slope). */
    fun shelfQ(sr: Double, f: Double, q: Double, db: Double, high: Boolean) {
        val a = 10.0.pow(db / 40.0); val w = w(sr, f)
        val c = cos(w); val al = sin(w) / (2 * max(q, 0.05)); val sa = 2 * sqrt(a) * al
        val s = if (high) -1.0 else 1.0
        set(a * ((a + 1) - s * (a - 1) * c + sa), s * 2 * a * ((a - 1) - s * (a + 1) * c), a * ((a + 1) - s * (a - 1) * c - sa),
            (a + 1) + s * (a - 1) * c + sa, -s * 2 * ((a - 1) + s * (a + 1) * c), (a + 1) + s * (a - 1) * c - sa)
    }
    /** [qDb] is the resonance in dB, as Web Audio defines Q for lowpass and highpass. */
    fun lowpass(sr: Double, f: Double, qDb: Double) {
        val w = w(sr, f); val c = cos(w); val al = sin(w) / (2 * 10.0.pow(qDb / 20.0))
        set((1 - c) / 2, 1 - c, (1 - c) / 2, 1 + al, -2 * c, 1 - al)
    }
    fun highpass(sr: Double, f: Double, qDb: Double) {
        val w = w(sr, f); val c = cos(w); val al = sin(w) / (2 * 10.0.pow(qDb / 20.0))
        set((1 + c) / 2, -(1 + c), (1 + c) / 2, 1 + al, -2 * c, 1 - al)
    }
}

private class Comb(size: Int) {
    private val buf = FloatArray(max(1, size)); private var i = 0; private var store = 0f
    fun process(x: Float, feedback: Float, damp: Float): Float {
        val out = buf[i]
        store = out * (1 - damp) + store * damp
        if (abs(store) < 1e-20f) store = 0f
        buf[i] = x + store * feedback
        if (++i >= buf.size) i = 0
        return out
    }
    fun clear() { buf.fill(0f); store = 0f; i = 0 }
}

private class Allpass(size: Int) {
    private val buf = FloatArray(max(1, size)); private var i = 0
    fun process(x: Float): Float {
        val b = buf[i]
        val out = -x + b
        buf[i] = x + b * 0.5f
        if (++i >= buf.size) i = 0
        return out
    }
    fun clear() { buf.fill(0f); i = 0 }
}

/** Everything one channel needs. Sizes depend on the sample rate. */
private class Chan(sr: Double, index: Int) {
    val eq = Array(10) { Biquad() }
    val peq = Array(FxAudioProcessor.PEQ_MAX) { Biquad() }
    val sub = Biquad(); val shelf = Biquad(); val peak = Biquad()
    val exLp = Biquad(); val exHp = Biquad()
    val lp = Biquad(); val hp = Biquad()
    val wetHp = Biquad(); val wetLp = Biquad()
    val spk = Biquad()                         // boost on the phone's own speaker: cuts the bass it cannot play
    var crushHold = 0.0; var crushCount = 0
    val echo = FloatArray(max(1, (sr * 0.24).roundToInt()))
    val pre = FloatArray(max(1, (sr * 0.018).roundToInt())); var preIdx = 0
    var dark = 0.0
    private val k = sr / 44100.0; private val spread = if (index % 2 == 1) 23 else 0
    val combs = Array(8) { Comb(((intArrayOf(1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617)[it] + spread) * k).toInt()) }
    val aps = Array(4) { Allpass(((intArrayOf(556, 441, 341, 225)[it] + spread) * k).toInt()) }
    fun clear() {
        eq.forEach { it.reset() }
        peq.forEach { it.reset() }
        sub.reset(); shelf.reset(); peak.reset(); exLp.reset(); exHp.reset(); lp.reset(); hp.reset(); wetHp.reset(); wetLp.reset()
        crushHold = 0.0; crushCount = 0; echo.fill(0f); pre.fill(0f); preIdx = 0; dark = 0.0
        combs.forEach { it.clear() }; aps.forEach { it.clear() }
    }
}

/**
 * Native version of the page's Web Audio effect chain, stage for stage and with the same knob curves, so a song
 * sounds the same whether ExoPlayer or the WebView plays it:
 *
 *   EQ -> boost -> bass (rumble filter, shelf, punch peak, harmonics) -> DJ filter -> distortion -> bitcrush
 *      -> tremolo -> echo -> reverb -> loudness (boost only: speaker rumble cut, saturation) -> look-ahead limiter
 *
 * It also keeps the last few seconds of its output, stamped with the playback clock, so the visualizer can be
 * shown the sound that is leaving the speaker right now instead of sound that is still waiting in the buffer.
 */
class FxAudioProcessor : BaseAudioProcessor() {
    companion object {
        const val PEQ_MAX = 48                    // filters: the 31-band EQ's plus up to 16 parametric ones (pp-peq.js)
        private val EQ_FREQS = doubleArrayOf(31.0, 60.0, 170.0, 350.0, 500.0, 1000.0, 3500.0, 6000.0, 10000.0, 16000.0)
        private const val FFT_N = 1024
        private const val RING = 1 shl 17               // about 2.7 s at 48 kHz
        const val UNSET = Long.MIN_VALUE
        private const val ROOM_GAIN = 44.0              // loudness of the room model itself (measured), divided back out
        private const val LIM_CEIL = 0.944                // -0.5 dBFS: the limiter keeps peaks under this
        private const val LIM_LOOKAHEAD_S = 0.004         // it sees peaks this early, so it turns down smoothly instead of clipping
        /** True while sound comes out of the phone's own speaker (nothing plugged in or paired). Set by [PlaybackService]. */
        @Volatile @JvmStatic var onSpeaker = false
        private fun easeIn(v: Double, curve: Double) = sign(v) * abs(v).pow(curve)
        private fun easeOut(v: Double, curve: Double) = sign(v) * (1 - (1 - abs(v)).pow(curve))
        /** The page's waveshaper curve (makeDistortionCurve) as a function. */
        private fun shape(x: Double, k: Double): Double {
            val c = if (x > 1) 1.0 else if (x < -1) -1.0 else x
            return (3 + k) * c * (PI / 9) / (PI + k * abs(c))
        }
        private fun shapeK(amount: Double) = easeIn(amount, 2.2) * 320
    }

    @Volatile var params: FxParams = FxParams()
    private var applied: FxParams? = null

    private var sr = 44100.0
    private var ch = 2
    private var chans = Array(2) { Chan(44100.0, it) }
    private var tmp = DoubleArray(2)
    private var echoIdx = 0
    private var tremPhase = 0.0

    // cached per-refresh
    private var eqOn = false; private val eqActive = BooleanArray(10)
    private var peqN = 0; private var peqPreLin = 1.0
    /** Bit-perfect USB output is on (BitPerfect in PlaybackService.kt): every sample passes through untouched. */
    @Volatile var bitPerfect = false
    private var bassOn = false; private var exK = 0.0; private var exGain = 0.0
    private var lpOn = false; private var hpOn = false
    private var distOn = false; private var distK = 0.0
    private var crushOn = false; private var crushStep = 1.0; private var crushEvery = 1
    private var tremOn = false; private var tremDepth = 0.0
    private var echoOn = false; private var echoWet = 0f; private var echoFb = 0f
    private var revOn = false; private var revWet = 0.0; private var revDry = 1.0; private var revDark = 0.1; private var revNorm = 1.0
    private var gainTarget = 1.0; private var gainNow = 1.0; private var gainK = 1.0
    // Look-ahead limiter: the sound is held back laN frames; the gain follows the lowest gain any of them needs.
    // Two releases, fast and slow, blended: loud without pumping.
    private var g1 = 0.0; private var g2 = 0.0; private var limAtk = 1.0; private var limRel = 1.0; private var limRelS = 1.0
    private var laN = 1; private var laBuf = DoubleArray(2); private var laPos = 0
    private var dqV = DoubleArray(3); private var dqI = LongArray(3); private var dqH = 0; private var dqN = 0; private var fi = 0L
    // Loudness (boost above 100% only): smooth saturation that grows with the boost, so 600% is clearly louder than 300%.
    private var driveT = 0.0; private var driveNow = 0.0; private var boostB = 0.0; private var spkApplied = false

    override fun onConfigure(inputAudioFormat: AudioFormat): AudioFormat {
        if (inputAudioFormat.encoding != C.ENCODING_PCM_16BIT || inputAudioFormat.channelCount !in 1..8) {
            return AudioFormat.NOT_SET // inactive: audio passes through untouched
        }
        setup(inputAudioFormat.sampleRate, inputAudioFormat.channelCount)
        return inputAudioFormat
    }

    /** Sets the chain up for [rate] Hz, [channels] channels (16-bit through the processor pipeline, or float via [HiResFxSink]). */
    private fun setup(rate: Int, channels: Int) {
        sr = rate.toDouble(); ch = channels
        chans = Array(ch) { Chan(sr, it) }
        tmp = DoubleArray(ch)
        echoIdx = 0
        gainK = 1 - exp(-1 / (0.015 * sr))
        laN = max(1, (LIM_LOOKAHEAD_S * sr).roundToInt()); laBuf = DoubleArray(laN * ch)
        dqV = DoubleArray(laN + 2); dqI = LongArray(laN + 2)
        limAtk = 1 - exp(-4.0 / laN); limRel = 1 - exp(-1 / (0.04 * sr)); limRelS = 1 - exp(-1 / (0.4 * sr))
        // The page's reverb is a convolution with a decaying burst of low-passed noise. Here a room model is voiced to
        // match it: the same dark tone (the noise's one-pole filter) and the same loudness for the same knob position.
        val fc = -ln(1 - 0.12) * 48000 / (2 * PI)
        revDark = 1 - exp(-2 * PI * fc / sr)
        revNorm = 0.00125 * (44100.0 / 48000.0) * sqrt(48000 * 2.8) * sqrt(24000 / (fc * atan(24000 / fc))) / ROOM_GAIN
        synchronized(clk) { this.rate = rate }
        applied = null
        clearState()
    }

    override fun onFlush() { clearState() }
    override fun onReset() { clearState(); applied = null }

    private fun clearState() {
        chans.forEach { it.clear() }
        echoIdx = 0; tremPhase = 0.0; g1 = 0.0; g2 = 0.0
        laBuf.fill(0.0); laPos = 0; dqH = 0; dqN = 0; fi = 0L
    }

    private fun refresh(p: FxParams) {
        eqOn = p.eqOn
        peqPreLin = if (p.peqOn) 10.0.pow(p.peqPre.coerceIn(-30f, 12f) / 20.0) else 1.0
        val bassT = easeOut(p.bass.toDouble().coerceIn(0.0, 1.0), 2.0)
        val filterT = easeIn(p.filter.toDouble().coerceIn(-1.0, 1.0), 1.5)
        for (c in chans) {
            for (b in 0 until 10) {
                val g = if (p.eqOn) p.eq.getOrElse(b) { 0f }.toDouble() else 0.0
                eqActive[b] = abs(g) >= 0.05
                if (eqActive[b]) c.eq[b].peaking(sr, EQ_FREQS[b], 1.0, g) else c.eq[b].identity()
            }
            peqN = 0
            if (p.peqOn) {
                var k = 0
                while (k + 3 < p.peq.size && peqN < PEQ_MAX) {
                    val t = p.peq[k].toInt(); val f = p.peq[k + 1].coerceIn(10.0, 24000.0)
                    val q = p.peq[k + 2].coerceIn(0.05, 30.0); val g = p.peq[k + 3].coerceIn(-30.0, 30.0)
                    k += 4
                    if (abs(g) < 0.05) continue
                    val b = c.peq[peqN++]
                    when (t) { 1 -> b.shelfQ(sr, f, q, g, false); 2 -> b.shelfQ(sr, f, q, g, true); else -> b.peaking(sr, f, q, g) }
                }
            }
            c.sub.highpass(sr, 28.0, 0.5)
            c.shelf.lowShelf(sr, 110.0, bassT * 9.0)
            c.peak.peaking(sr, 65.0, 0.9, bassT * 4.0)
            c.exLp.lowpass(sr, 65.0 * 4.2, 0.7)
            c.exHp.highpass(sr, 65.0 * 3, 0.7)
            if (filterT < 0) c.lp.lowpass(sr, 20000.0 * (150.0 / 20000.0).pow(-filterT), 0.7)
            if (filterT > 0) c.hp.highpass(sr, 20.0 * (6000.0 / 20.0).pow(filterT), 0.7)
            c.wetHp.highpass(sr, 120.0, 0.5)
            c.wetLp.lowpass(sr, 5200.0, 0.5)
        }
        // Boost: 0 at 100%, 1 at 1000%. The rumble cut rises from 80 to 180 Hz with it (speaker only).
        boostB = if (p.gain > 1f) min(1.0, log10(p.gain.toDouble())) else 0.0
        driveT = sqrt(boostB)
        for (c in chans) c.spk.highpass(sr, 80.0 + 100.0 * boostB, -3.0)
        bassOn = p.bass > 0f; exK = shapeK(min(1.0, bassT * 0.6)); exGain = bassT * 0.85
        lpOn = filterT < 0; hpOn = filterT > 0
        distOn = p.distortion > 0f; distK = shapeK(p.distortion.toDouble().coerceIn(0.0, 1.0))
        // Bit depth and sample-and-hold, as in the page's bitcrusher (which runs at 48 kHz).
        val crush = easeIn(p.bitcrush.toDouble().coerceIn(0.0, 1.0), 1.8)
        crushOn = crush > 0.001
        crushStep = 0.5.pow(16 - crush * 13)
        crushEvery = max(1, (1 + (crush * 38 * sr / 48000.0).roundToInt()))
        val tremT = easeOut(p.tremolo.toDouble().coerceIn(0.0, 1.0), 2.0)
        tremOn = p.tremolo > 0f; tremDepth = tremT / 2
        echoOn = p.echo > 0f; echoWet = p.echo * 0.55f; echoFb = p.echo * 0.42f
        revOn = p.reverb > 0f; revWet = p.reverb.toDouble(); revDry = 1 - p.reverb * 0.7
        gainTarget = p.gain.toDouble()
    }

    override fun queueInput(inputBuffer: ByteBuffer) {
        val n = inputBuffer.remaining()
        if (n == 0) return
        val out = replaceOutputBuffer(n)
        run(n / (2 * ch),
            copy = { val s = inputBuffer.getShort(); out.putShort(s); s / 32768.0f },
            read = { inputBuffer.getShort() / 32768.0 },
            write = { x ->
                // TPDF dither: the effects' result has far more than 16 bits; rounding it plainly leaves distortion that
                // follows the music. Two uniform randoms (difference = triangular, +-1 LSB) turn that into a steady,
                // far quieter hiss. Only reached when an effect is on; neutral playback is copied bit for bit above.
                val s = (x * 32767.0 + dither()).roundToInt().coerceIn(-32768, 32767)
                out.putShort(s.toShort())
                s / 32768.0f
            })
        // Any trailing partial frame is dropped (never happens with whole-frame PCM).
        inputBuffer.position(inputBuffer.limit())
        out.flip()
    }

    private var rng = 0x2545F491
    /** Triangular noise in -1..1 (16-bit steps), from a cheap xorshift generator. */
    private fun dither(): Double {
        var r = rng
        r = r xor (r shl 13); r = r xor (r ushr 17); r = r xor (r shl 5)
        val a = (r and 0xffff) / 65536.0
        val b = ((r ushr 16) and 0xffff) / 65536.0
        rng = r
        return a - b
    }

    // ---------- Hi-res: the same chain on 24-bit, 32-bit and float PCM, giving 32-bit float ----------
    private var hiCh = 0; private var hiRate = 0

    /** [HiResFxSink] is about to send this stream: set the chain up for it (the processor pipeline is not used then). */
    fun configureHiRes(rate: Int, channels: Int) {
        if (channels !in 1..8) { hiCh = 0; return }
        if (channels != hiCh || rate != hiRate || ch != channels || sr != rate.toDouble()) setup(rate, channels)
        hiCh = channels; hiRate = rate
        applied = null
    }
    fun flushHiRes() { clearState() }
    /** True when [configureHiRes] accepted the stream. */
    val hiResReady: Boolean get() = hiCh in 1..8

    /**
     * Runs the chain over [frames] frames of [enc] PCM (C.ENCODING_PCM_16BIT, _24BIT, _32BIT or _FLOAT, little-endian) from
     * [input] (absolute reads from its position; the buffer itself is not moved) into [out] as 32-bit float.
     * Nothing is rounded to 16 bits: the full depth goes to the output. Above 0 dBFS it is shaped exactly like the
     * 16-bit path (limiter, then the soft knee), so it sounds the same, just with more resolution.
     */
    fun processHiRes(input: ByteBuffer, enc: Int, frames: Int, out: ByteBuffer) {
        var i = input.position()
        val read: () -> Double = when (enc) {
            C.ENCODING_PCM_24BIT -> { {
                val v = (input.get(i).toInt() and 0xff) or ((input.get(i + 1).toInt() and 0xff) shl 8) or (input.get(i + 2).toInt() shl 16)
                i += 3; v / 8388608.0 } }
            C.ENCODING_PCM_32BIT -> { { val v = input.getInt(i); i += 4; v / 2147483648.0 } }
            C.ENCODING_PCM_16BIT -> { { val v = input.getShort(i); i += 2; v / 32768.0 } }   // upconverted 16-bit
            else -> { { val v = input.getFloat(i); i += 4; v.toDouble() } }
        }
        run(frames,
            copy = { val x = read().toFloat(); out.putFloat(x); x },
            read = read,
            write = { x -> val f = x.toFloat(); out.putFloat(f); f })
    }

    /**
     * The effect chain for [frames] frames. [copy] passes one sample through untouched (all effects neutral),
     * [read] fetches the next sample (-1..1), [write] stores one result and gives back what was stored, for the
     * visualizer. Samples come and go in interleaved channel order.
     */
    private inline fun run(frames: Int, copy: () -> Float, read: () -> Double, write: (Double) -> Float) {
        val p = params
        if (p !== applied) { refresh(p); applied = p }
        if (onSpeaker != spkApplied) { spkApplied = onSpeaker; chans.forEach { it.spk.reset() } }
        val spkOn = spkApplied && boostB > 0.0
        val bypass = bitPerfect || p.neutral && abs(gainNow - 1.0) < 0.001 && g1 > -0.01 && g2 > -0.01 && driveNow < 1e-3
        val tremInc = 2 * PI * 5.2 / sr
        var rp = wPos
        val t = tmp

        for (f in 0 until frames) {
            var mono = 0f
            if (bypass) {
                // Keep the look-ahead line filled, so turning an effect on doesn't start with a gap.
                val o = laPos * ch
                for (c in 0 until ch) { val v = copy(); laBuf[o + c] = v.toDouble(); mono += v }
                if (++laPos >= laN) laPos = 0
                fi++
            } else {
                gainNow += (gainTarget - gainNow) * gainK
                driveNow += (driveT - driveNow) * gainK
                val trem = if (tremOn) (1 - tremDepth) + tremDepth * sin(tremPhase) else 1.0
                var peak = 0.0
                for (c in 0 until ch) {
                    val st = chans[c]
                    var x = read()
                    if (eqOn) for (b in 0 until 10) if (eqActive[b]) x = st.eq[b].process(x)
                    if (peqPreLin != 1.0) x *= peqPreLin
                    for (b in 0 until peqN) x = st.peq[b].process(x)
                    x *= gainNow
                    var side = 0.0                                  // echo repeats and bass harmonics join after the reverb
                    if (bassOn) {
                        val s = st.sub.process(x)
                        x = st.peak.process(st.shelf.process(s))
                        side += st.exHp.process(shape(st.exLp.process(s), exK)) * exGain
                    }
                    if (lpOn) x = st.lp.process(x)
                    if (hpOn) x = st.hp.process(x)
                    if (distOn) x = shape(x, distK)
                    if (crushOn) {
                        if (++st.crushCount >= crushEvery) { st.crushCount = 0; st.crushHold = Math.rint(x / crushStep) * crushStep }
                        x = st.crushHold
                    }
                    x *= trem
                    if (echoOn) {
                        val e = st.echo; val i = if (echoIdx < e.size) echoIdx else 0
                        val d = e[i]
                        e[i] = (x + d * echoFb).toFloat()
                        side += d * echoWet
                    }
                    if (revOn) {
                        val d = st.pre[st.preIdx]; st.pre[st.preIdx] = x.toFloat()
                        if (++st.preIdx >= st.pre.size) st.preIdx = 0
                        st.dark += (st.wetLp.process(st.wetHp.process(d.toDouble())) - st.dark) * revDark
                        if (abs(st.dark) < 1e-25) st.dark = 0.0
                        val inp = st.dark.toFloat()
                        var r = 0f
                        for (cb in st.combs) r += cb.process(inp, 0.945f, 0.25f)
                        for (ap in st.aps) r = ap.process(r)
                        x = x * revDry + r * revNorm * revWet
                    }
                    x += side
                    if (spkOn) x = st.spk.process(x)
                    if (driveNow > 1e-3) x = tanh(driveNow * x) / driveNow
                    t[c] = x
                    val a = abs(x); if (a > peak) peak = a
                }
                if (echoOn && ++echoIdx >= chans[0].echo.size) echoIdx = 0
                if (tremOn) { tremPhase += tremInc; if (tremPhase > 2 * PI) tremPhase -= 2 * PI }

                // Look-ahead limiter: the gain needed for this frame joins a sliding minimum over the next laN frames,
                // and the sound that leaves now is the frame from laN ago, so the gain is already down when its peak
                // arrives (all channels together, so the stereo picture stays put).
                val req = if (peak > LIM_CEIL) 20 * log10(LIM_CEIL / peak) else 0.0
                val cap = dqV.size
                while (dqN > 0 && dqV[(dqH + dqN - 1) % cap] >= req) dqN--
                val bk = (dqH + dqN) % cap; dqV[bk] = req; dqI[bk] = fi; dqN++
                while (dqI[dqH] < fi - laN) { dqH = (dqH + 1) % cap; dqN-- }
                val hold = dqV[dqH]
                g1 += (hold - g1) * (if (hold < g1) limAtk else limRel)
                g2 += (hold - g2) * (if (hold < g2) limAtk else limRelS)
                val gDb = if (g2 < g1) 0.7 * g1 + 0.3 * g2 else g1
                val lg = if (gDb < -0.001) 10.0.pow(gDb / 20) else 1.0
                val o = laPos * ch
                for (c in 0 until ch) {
                    var x = laBuf[o + c] * lg
                    laBuf[o + c] = t[c]
                    // Whatever still gets past is rounded off, never cut off (no step in the curve, so no crackle).
                    val a = abs(x)
                    if (a > 0.92) x = sign(x) * (0.92 + 0.08 * tanh((a - 0.92) / 0.08))
                    mono += write(x)
                }
                if (++laPos >= laN) laPos = 0
                fi++
            }
            ring[rp] = mono / ch; rp = (rp + 1) and (RING - 1)
        }
        synchronized(clk) { wPos = rp; clkFrames += frames }
    }

    // ---------- Visualizer: a ring of the output, and the clock that says which part of it is audible ----------
    private val ring = FloatArray(RING)
    private val clk = Any()
    private var wPos = 0                 // next write index
    private var clkFrames = 0L           // frames written since the clock was last set
    private var clkBaseUs = UNSET        // playback time of frame 0
    private var rate = 44100
    val sampleRate: Int get() = synchronized(clk) { rate }

    /** The audio output was emptied (seek, new song, new format): the next buffer starts the clock again. */
    fun clockReset() { synchronized(clk) { clkBaseUs = UNSET; clkFrames = 0 } }

    /**
     * Called with the timestamp of every buffer before it is processed. The clock runs by counting samples, as the
     * audio output's own position does; it is only moved when the output moves its own (a jump in the timestamps).
     */
    fun clockBuffer(ptsUs: Long, resync: Boolean) {
        synchronized(clk) {
            if (clkBaseUs == UNSET) { clkBaseUs = ptsUs; clkFrames = 0; return }
            val expected = clkBaseUs + clkFrames * 1_000_000L / rate
            if (resync || abs(expected - ptsUs) > 200_000L) clkBaseUs += ptsUs - expected
        }
    }

    private val re = DoubleArray(FFT_N); private val im = DoubleArray(FFT_N)
    private val win = DoubleArray(FFT_N) { 0.5 - 0.5 * cos(2 * PI * it / (FFT_N - 1)) }

    /**
     * The sound around playback time [atUs] (or the newest sound when the time is not known):
     * [freq] like AnalyserNode.getByteFrequencyData (-100..-10 dB mapped to 0..255, the range the page sets), [wave] as 0..255 samples.
     */
    // Returns how far (us) the sound looked at is from [atUs]: 0, or below 0 when sound that new was not made yet.
    @Synchronized fun analyse(freq: ByteArray, wave: ByteArray, atUs: Long): Long {
        val end: Int; var back = 0L; var known = false; val hz: Int
        synchronized(clk) {
            end = wPos; hz = rate
            known = clkBaseUs != UNSET && atUs != UNSET
            if (known) back = (clkBaseUs + clkFrames * 1_000_000L / rate - atUs) * rate / 1_000_000L
        }
        val used = back.coerceIn((FFT_N / 2).toLong(), (RING - FFT_N).toLong())
        val start = end - used.toInt() - FFT_N / 2
        val step = max(1, FFT_N / wave.size)
        for (i in wave.indices) {
            val v = ring[(start + i * step) and (RING - 1)]
            wave[i] = (128 + v * 127).toInt().coerceIn(0, 255).toByte()
        }
        for (i in 0 until FFT_N) { re[i] = ring[(start + i) and (RING - 1)] * win[i]; im[i] = 0.0 }
        fft()
        for (i in 0 until min(freq.size, FFT_N / 2)) {
            val mag = sqrt(re[i] * re[i] + im[i] * im[i]) / FFT_N * 2
            val db = 20 * log10(max(mag, 1e-9))
            freq[i] = (((db + 100.0) / 90.0) * 255.0).coerceIn(0.0, 255.0).toInt().toByte()   // -100..-10 dB, as the page's analyser
        }
        return if (known) (back - used) * 1_000_000L / hz else 0L
    }

    private fun fft() {
        var j = 0
        for (i in 1 until FFT_N) {
            var bit = FFT_N shr 1
            while (j and bit != 0) { j = j xor bit; bit = bit shr 1 }
            j = j xor bit
            if (i < j) { val tr = re[i]; re[i] = re[j]; re[j] = tr; val ti = im[i]; im[i] = im[j]; im[j] = ti }
        }
        var len = 2
        while (len <= FFT_N) {
            val ang = -2 * PI / len; val wr = cos(ang); val wi = sin(ang)
            var i = 0
            while (i < FFT_N) {
                var cr = 1.0; var ci = 0.0
                for (k in 0 until len / 2) {
                    val ur = re[i + k]; val ui = im[i + k]
                    val vr = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci
                    val vi = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr
                    re[i + k] = ur + vr; im[i + k] = ui + vi
                    re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi
                    val nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr
                }
                i += len
            }
            len = len shl 1
        }
    }
}

