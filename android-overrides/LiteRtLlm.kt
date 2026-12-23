package com.pressplay.media

import com.google.ai.edge.litertlm.Backend
import com.google.ai.edge.litertlm.Contents
import com.google.ai.edge.litertlm.Conversation
import com.google.ai.edge.litertlm.ConversationConfig
import com.google.ai.edge.litertlm.Engine
import com.google.ai.edge.litertlm.EngineConfig
import com.google.ai.edge.litertlm.InputData
import com.google.ai.edge.litertlm.Message
import com.google.ai.edge.litertlm.MessageCallback
import com.google.ai.edge.litertlm.RepetitionPenaltyConfig
import com.google.ai.edge.litertlm.ResponseCallback
import com.google.ai.edge.litertlm.SamplerConfig
import com.google.ai.edge.litertlm.Session
import com.google.ai.edge.litertlm.SessionConfig
import java.io.File
import java.util.concurrent.CountDownLatch

/** Gets each streamed piece of text. Java calls it with a lambda. */
fun interface TextSink { fun on(delta: String) }

/**
 * Chat model through Google's LiteRT-LM (.litertlm files). JS sends plain text and gets text back, so no tokenizer is needed there.
 * Written in Kotlin on purpose: the plugin (Java) only sees File/String/List, never the LiteRT-LM classes themselves.
 * Engine start-up takes seconds, so load() must be called from a background thread.
 */
class LiteRtLlm {
    private var engine: Engine? = null
    @Volatile private var active: Conversation? = null
    @Volatile private var activeSession: Session? = null
    @Volatile private var cancelled = false
    private var backendUsed = "CPU"
    // Speedworks "keep the chat's memory": the last reply's conversation stays open, with what it was started from, so the next
    // message only adds its own turn instead of running the whole chat again. Off unless reuse is passed.
    private var kept: Conversation? = null
    private var keptKey: String? = null                 // the system text and sampler settings it was made with
    private var keptHist: List<Array<String>> = emptyList()
    private var keptUser: String? = null

    private fun dropKept() {
        val c = kept; kept = null; keptKey = null; keptHist = emptyList(); keptUser = null
        if (c != null) { try { c.close() } catch (_: Throwable) { } }
    }

    @Synchronized
    fun load(model: File, cacheDir: File?, tryGpu: Boolean, cpuThreads: Int): String {
        close()
        Accel.dropWarm()   // kept stem models give their memory to the chat model
        val cache = cacheDir?.absolutePath
        var gpuErr: Throwable? = null
        if (tryGpu) {
            try {
                engine = start(model, Backend.GPU(), cache)
                backendUsed = "GPU"
                return backendUsed
            } catch (e: Throwable) { gpuErr = e; engine = null }      // GPU runtime missing or unsupported: use the CPU
        }
        try {
            engine = start(model, Backend.CPU(threadCount = if (cpuThreads > 0) cpuThreads else null), cache)
            backendUsed = "CPU"
            return backendUsed
        } catch (e: Throwable) {
            engine = null
            throw Exception(describe(e) + (if (gpuErr != null) " (GPU also failed: " + describe(gpuErr) + ")" else ""))
        }
    }

    private fun start(model: File, backend: Backend, cache: String?): Engine {
        // no maxNumTokens: use the model's own limit (some builds only allow 1280)
        val e = Engine(EngineConfig(modelPath = model.absolutePath, backend = backend, cacheDir = cache))
        try { e.initialize() } catch (x: Throwable) { try { e.close() } catch (_: Throwable) { }; throw x }
        return e
    }

    fun loaded(): Boolean = engine != null
    fun backend(): String = backendUsed

    fun cancel() {
        cancelled = true
        val c = active
        if (c != null) { try { c.cancelProcess() } catch (_: Throwable) { } }
        val s = activeSession
        if (s != null) { try { s.cancelProcess() } catch (_: Throwable) { } }
    }

    @Synchronized
    fun close() {
        cancel()
        dropKept()
        val c = active; active = null
        if (c != null) { try { c.close() } catch (_: Throwable) { } }
        val e = engine; engine = null
        if (e != null) { try { e.close() } catch (_: Throwable) { } }
    }

    /**
     * One reply. history = {role, text} pairs ("user" or "assistant") from before the new user message.
     * Streams text pieces to sink and returns the whole reply. A cancel returns what was written so far.
     */
    @Synchronized
    fun chat(system: String?, history: List<Array<String>>, user: String, maxNew: Int, temp: Double, topP: Double,
             topK: Int, rep: Double, sink: TextSink?): String = chat(system, history, user, maxNew, temp, topP, topK, rep, sink, false)

    @Synchronized
    fun chat(system: String?, history: List<Array<String>>, user: String, maxNew: Int, temp: Double, topP: Double,
             topK: Int, rep: Double, sink: TextSink?, reuse: Boolean): String {
        val e = engine ?: throw IllegalStateException("Chat model not loaded")
        cancelled = false
        val init = history.map { h -> if (h[0] == "assistant") Message.model(h[1]) else Message.user(h[1]) }
        val sys = if (system.isNullOrEmpty()) null else Contents.of(system)
        val sampler = SamplerConfig(topK = maxOf(1, topK), topP = topP.coerceIn(0.0, 1.0), temperature = maxOf(0.0, temp), seed = 0)
        val key = (system ?: "") + "\u0000" + maxOf(1, topK) + "/" + topP.coerceIn(0.0, 1.0) + "/" + maxOf(0.0, temp)
        // reuse: the kept conversation fits when it was made the same way and this chat is it plus the last exchange (the user's
        // message as it was sent, then a reply; the conversation holds the reply as the model wrote it)
        val fits = reuse && kept != null && key == keptKey && history.size == keptHist.size + 2 &&
            (0 until keptHist.size).all { history[it][0] == keptHist[it][0] && history[it][1] == keptHist[it][1] } &&
            history[keptHist.size][0] != "assistant" && history[keptHist.size][1] == keptUser && history[keptHist.size + 1][0] == "assistant"
        val out = StringBuilder()
        var err: Throwable? = null
        val done = CountDownLatch(1)
        var failure: Throwable? = null
        val conv: Conversation
        if (fits) { conv = kept!!; kept = null }
        else { dropKept(); conv = e.createConversation(ConversationConfig(systemInstruction = sys, initialMessages = init, samplerConfig = sampler)) }
        var keep = false
        active = conv
        try {
            conv.sendMessageAsync(
                Message.user(user),
                object : MessageCallback {
                    override fun onMessage(message: Message) {
                        val t = message.toString()
                        if (t.isNotEmpty()) { out.append(t); sink?.on(t) }
                    }
                    override fun onDone() { done.countDown() }
                    override fun onError(throwable: Throwable) { if (!cancelled) err = throwable; done.countDown() }
                },
                repetitionPenaltyConfig = RepetitionPenaltyConfig(repetitionPenalty = maxOf(1.0, rep).toFloat()),
                maxOutputToken = maxOf(1, maxNew),
            )
            done.await()
            failure = err
            keep = reuse && failure == null && !cancelled
        } catch (x: Throwable) {
            failure = x      // the template error is thrown right here, before any callback runs
        } finally {
            active = null
            if (keep) { kept = conv; keptKey = key; keptHist = history.map { arrayOf(it[0], it[1]) }; keptUser = user }
            else { try { conv.close() } catch (_: Throwable) { } }
        }
        if (failure != null) {
            // Some community builds (the 4-bit Qwen ones) ship a chat template that cannot take LiteRT-LM's list-shaped message
            // content. Skip the template: build the ChatML prompt here and run it through a raw Session.
            if (out.isEmpty() && Regex("apply template|unsupported types", RegexOption.IGNORE_CASE).containsMatchIn(describe(failure)))
                return rawChat(e, system, history, user, maxNew, sampler, sink)
            throw Exception(describe(failure))
        }
        return out.toString()
    }

    /** ChatML (Qwen) prompt run straight through a Session, no Jinja template involved. */
    private fun rawChat(e: Engine, system: String?, history: List<Array<String>>, user: String, maxNew: Int,
                        sampler: SamplerConfig, sink: TextSink?): String {
        val p = StringBuilder()
        if (!system.isNullOrEmpty()) p.append("<|im_start|>system\n").append(system).append("<|im_end|>\n")
        for (h in history) p.append("<|im_start|>").append(if (h[0] == "assistant") "assistant" else "user").append("\n").append(h[1]).append("<|im_end|>\n")
        p.append("<|im_start|>user\n").append(user).append("<|im_end|>\n<|im_start|>assistant\n")
        val out = StringBuilder()
        var err: Throwable? = null
        var pieces = 0
        val done = CountDownLatch(1)
        val session = e.createSession(SessionConfig(samplerConfig = sampler))
        activeSession = session
        try {
            session.generateContentStream(listOf(InputData.Text(p.toString())), object : ResponseCallback {
                override fun onNext(response: String) {
                    if (cancelled || response.isEmpty()) return
                    var t = response
                    val end = (out.toString() + t).indexOf("<|im_end|>")      // stop at the end-of-turn marker if the runtime does not
                    if (end >= 0) { t = (out.toString() + t).substring(0, end).substring(out.length); cancelled = true }
                    if (t.isNotEmpty()) { out.append(t); sink?.on(t) }
                    if (++pieces >= maxNew) cancelled = true
                    if (cancelled) { try { session.cancelProcess() } catch (_: Throwable) { } }
                }
                override fun onDone() { done.countDown() }
                override fun onError(throwable: Throwable) { if (!cancelled) err = throwable; done.countDown() }
            })
            done.await()
        } finally {
            activeSession = null
            try { session.close() } catch (_: Throwable) { }
        }
        val failure = err
        if (failure != null) throw Exception(describe(failure))
        return out.toString()
    }

    private fun describe(e: Throwable): String = e.message?.takeIf { it.isNotEmpty() } ?: e.toString()
}
