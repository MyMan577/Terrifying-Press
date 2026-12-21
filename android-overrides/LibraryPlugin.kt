package com.pressplay.media

import android.Manifest
import android.app.Activity
import android.content.ContentValues
import android.content.ContentUris
import android.content.Intent
import android.content.pm.PackageManager
import android.database.ContentObserver
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.DocumentsContract
import android.provider.MediaStore
import androidx.activity.result.ActivityResult
import androidx.core.content.ContextCompat
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import java.io.File
import java.security.MessageDigest
import java.util.UUID
import java.util.concurrent.Callable
import java.util.concurrent.Future
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.ThreadPoolExecutor
import java.util.concurrent.TimeUnit

/**
 * Library access through the Storage Access Framework: the app keeps *references* to the user's
 * files (persisted content:// grants) instead of copying every byte into IndexedDB.
 */
@CapacitorPlugin(name = "PPLibrary")
class LibraryPlugin : Plugin() {

    companion object {
        @Volatile var instance: LibraryPlugin? = null
        private val pending = mutableListOf<Uri>()
        private val AUDIO = setOf("mp3", "m4a", "aac", "flac", "wav", "ogg", "oga", "opus", "wma", "mka", "amr", "aiff", "aif")
        private val VIDEO = setOf("mp4", "m4v", "mkv", "webm", "mov", "avi", "3gp", "ts", "mts", "flv", "wmv", "mpg", "mpeg")
        private val SIDECAR = setOf("vtt", "srt", "ass", "ssa", "lrc")

        @Volatile private var pendingQuery: String? = null
        fun queueOpen(uris: List<Uri>) { synchronized(pending) { pending.addAll(uris) } }
        fun queueSearch(q: String) { pendingQuery = q }
        /** An action for the page to run (a home screen widget button or app shortcut), by its name in pp-widgets.js. */
        @Volatile private var pendingAction: String? = null
        fun queueAction(a: String) { pendingAction = a }
    }

    // Pools whose threads end by themselves when idle, so they never need shutting down: shutting them down in
    // handleOnDestroy made any late call (a scan finishing, a media-change event) fail with "Task ... rejected".
    private fun idlePool(n: Int) = ThreadPoolExecutor(n, n, 30, TimeUnit.SECONDS, LinkedBlockingQueue()).apply { allowCoreThreadTimeOut(true) }
    private val pool = idlePool(3)

    private val detailPool = idlePool(1)
    private var observer: ContentObserver? = null

    override fun load() {
        instance = this
        // Tell the page when the phone's media library changes (a download, a transfer), so it can look for new files.
        try {
            val ob = object : ContentObserver(Handler(Looper.getMainLooper())) {
                override fun onChange(selfChange: Boolean) { mediaChanged() }
            }
            context.contentResolver.registerContentObserver(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, true, ob)
            context.contentResolver.registerContentObserver(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, true, ob)
            observer = ob
        } catch (_: Exception) {}
    }
    private fun mediaChanged() { try { notifyListeners("mediaChanged", JSObject()) } catch (_: Exception) {} }
    override fun handleOnDestroy() {
        observer?.let { try { context.contentResolver.unregisterContentObserver(it) } catch (_: Exception) {} }
        observer = null
        if (instance === this) instance = null
    }

    // ---------- pickers ----------
    @PluginMethod
    fun pickFiles(call: PluginCall) {
        val i = Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
            .setType("*/*")
            .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
            .putExtra(Intent.EXTRA_MIME_TYPES, arrayOf("audio/*", "video/*", "application/x-subrip", "text/*", "application/octet-stream"))
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION)
        startActivityForResult(call, i, "pickedFiles")
    }

    @ActivityCallback
    private fun pickedFiles(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        if (result.resultCode != Activity.RESULT_OK || result.data == null) { call.resolve(JSObject().put("entries", JSArray()).put("cancelled", true)); return }
        val uris = mutableListOf<Uri>()
        val d = result.data!!
        d.data?.let { uris.add(it) }
        d.clipData?.let { cd -> for (k in 0 until cd.itemCount) uris.add(cd.getItemAt(k).uri) }
        pool.execute {
            try {
                val entries = describeAll(uris.map { persist(it) })
                call.resolve(JSObject().put("entries", entries))
            } catch (e: Exception) { call.reject(e.message ?: "pick failed") }
        }
    }

    @PluginMethod
    fun pickFolder(call: PluginCall) {
        val i = Intent(Intent.ACTION_OPEN_DOCUMENT_TREE)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION or Intent.FLAG_GRANT_PREFIX_URI_PERMISSION)
        startActivityForResult(call, i, "pickedFolder")
    }

    @ActivityCallback
    private fun pickedFolder(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        val tree = result.data?.data
        if (result.resultCode != Activity.RESULT_OK || tree == null) { call.resolve(JSObject().put("cancelled", true)); return }
        try { context.contentResolver.takePersistableUriPermission(tree, Intent.FLAG_GRANT_READ_URI_PERMISSION) } catch (_: Exception) {}
        scan(tree, emptySet(), call)
    }

    /** Re-scan a previously granted folder; [known] = URIs already in the library (skipped). */
    @PluginMethod
    fun rescan(call: PluginCall) {
        val tree = call.getString("tree")?.let { Uri.parse(it) } ?: return call.reject("tree required")
        val known = HashSet<String>()
        call.data.optJSONArray("known")?.let { a -> for (k in 0 until a.length()) known.add(a.optString(k)) }
        scan(tree, known, call)
    }

    @PluginMethod
    fun listFolders(call: PluginCall) {
        val arr = JSArray()
        context.contentResolver.persistedUriPermissions.forEach { p ->
            if (p.isReadPermission && DocumentsContract.isTreeUri(p.uri)) arr.put(p.uri.toString())
        }
        call.resolve(JSObject().put("folders", arr))
    }

    // ---------- scanning ----------
    private class Found(val uri: Uri, val name: String, val mime: String?, val size: Long, val mod: Long, val sidecars: List<Pair<Uri, String>>)

    private fun scan(tree: Uri, known: Set<String>, call: PluginCall) {
        pool.execute {
            try {
                val found = ArrayList<Found>()
                walk(tree, DocumentsContract.getTreeDocumentId(tree), 0, found, known)
                stream(found, tree.toString(), call)
            } catch (e: Exception) { call.reject(e.message ?: "scan failed") }
        }
    }

    /** Reads tags and artwork for [found] on the pool and sends them to the page in batches (scanBatch / scanProgress). */
    private fun stream(found: List<Found>, tag: String, call: PluginCall) {
        val total = found.size
        var done = 0
        val batch = JSArray()
        val futures = ArrayList<Future<JSObject?>>()
        for (f in found) futures.add(pool.submit(Callable { describe(f.uri, f.name, f.mime, f.size, f.mod, f.sidecars) }))
        for (fu in futures) {
            val o = try { fu.get() } catch (_: Exception) { null }
            done++
            if (o != null) batch.put(o)
            if (batch.length() >= 25 || done == total) {
                if (batch.length() > 0) notifyListeners("scanBatch", JSObject().put("tree", tag).put("entries", copy(batch)))
                clear(batch)
                notifyListeners("scanProgress", JSObject().put("done", done).put("total", total))
            }
        }
        call.resolve(JSObject().put("tree", tag).put("total", total))
    }

    // ---------- whole-phone scan (needs the media permission) ----------
    private fun has(p: String) = ContextCompat.checkSelfPermission(context, p) == PackageManager.PERMISSION_GRANTED
    private fun audioOk() = if (Build.VERSION.SDK_INT >= 33) has(Manifest.permission.READ_MEDIA_AUDIO) else has(Manifest.permission.READ_EXTERNAL_STORAGE)
    private fun videoOk() = if (Build.VERSION.SDK_INT >= 33) has(Manifest.permission.READ_MEDIA_VIDEO) else has(Manifest.permission.READ_EXTERNAL_STORAGE)
    private fun access() = JSObject().put("audio", audioOk()).put("video", videoOk())

    /** Resolves {audio, video}: which kinds of media this app is currently allowed to read. */
    @PluginMethod
    fun mediaAccess(call: PluginCall) { call.resolve(access()) }

    /** Shows the system permission prompt if needed, then resolves {audio, video}. */
    @PluginMethod
    fun requestMediaAccess(call: PluginCall) {
        val a = MainActivity.instance
        if (a == null) { call.resolve(access()); return }
        a.runOnUiThread { a.requestMediaAccess { call.resolve(access()) } }
    }

    /** Finds every song (and, unless video=false, every video) on the phone. [known] = URIs already in the library (skipped). */
    @PluginMethod
    fun scanDevice(call: PluginCall) {
        val wantVideo = call.getBoolean("video", true) ?: true
        val known = HashSet<String>()
        call.data.optJSONArray("known")?.let { a -> for (k in 0 until a.length()) known.add(a.optString(k)) }
        val doAudio = audioOk()
        val doVideo = wantVideo && videoOk()
        if (!doAudio && !doVideo) { call.reject("Media access was not allowed"); return }
        pool.execute {
            try {
                val found = ArrayList<Found>()
                if (doAudio) queryStore(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, true, known, found)
                if (doVideo) queryStore(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, false, known, found)
                stream(found, "device", call)
            } catch (e: Exception) { call.reject(e.message ?: "scan failed") }
        }
    }

    private fun queryStore(base: Uri, audio: Boolean, known: Set<String>, out: MutableList<Found>) {
        val cols = arrayOf(
            MediaStore.MediaColumns._ID, MediaStore.MediaColumns.DISPLAY_NAME, MediaStore.MediaColumns.MIME_TYPE,
            MediaStore.MediaColumns.SIZE, MediaStore.MediaColumns.DATE_MODIFIED
        )
        // Music only: leaves out ringtones, alarms, notification sounds and voice recordings.
        val sel = if (audio) "${MediaStore.Audio.AudioColumns.IS_MUSIC} != 0 AND ${MediaStore.Audio.AudioColumns.IS_RINGTONE} = 0 AND " +
            "${MediaStore.Audio.AudioColumns.IS_ALARM} = 0 AND ${MediaStore.Audio.AudioColumns.IS_NOTIFICATION} = 0 AND ${MediaStore.MediaColumns.SIZE} > 0"
            else "${MediaStore.MediaColumns.SIZE} > 0"
        context.contentResolver.query(base, cols, sel, null, "${MediaStore.MediaColumns.DISPLAY_NAME} COLLATE NOCASE ASC")?.use { c ->
            while (c.moveToNext()) {
                val uri = ContentUris.withAppendedId(base, c.getLong(0))
                if (known.contains(uri.toString())) continue
                out.add(Found(uri, c.getString(1) ?: "", c.getString(2), c.getLong(3), c.getLong(4) * 1000L, emptyList()))
            }
        }
    }

    private fun copy(a: JSArray) = JSArray().also { n -> for (k in 0 until a.length()) n.put(a.get(k)) }
    private fun clear(a: JSArray) { for (k in a.length() - 1 downTo 0) a.remove(k) }

    private fun walk(tree: Uri, docId: String, depth: Int, out: MutableList<Found>, known: Set<String>) {
        if (depth > 12) return
        val children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, docId)
        val cols = arrayOf(
            DocumentsContract.Document.COLUMN_DOCUMENT_ID, DocumentsContract.Document.COLUMN_DISPLAY_NAME,
            DocumentsContract.Document.COLUMN_MIME_TYPE, DocumentsContract.Document.COLUMN_SIZE,
            DocumentsContract.Document.COLUMN_LAST_MODIFIED
        )
        data class Row(val id: String, val name: String, val mime: String?, val size: Long, val mod: Long)
        val rows = ArrayList<Row>()
        context.contentResolver.query(children, cols, null, null, null)?.use { c ->
            while (c.moveToNext()) rows.add(Row(c.getString(0), c.getString(1) ?: "", c.getString(2), c.getLong(3), c.getLong(4)))
        }
        val sidecars = rows.filter { ext(it.name) in SIDECAR }
        for (r in rows) {
            if (r.mime == DocumentsContract.Document.MIME_TYPE_DIR) { walk(tree, r.id, depth + 1, out, known); continue }
            if (kindOf(r.mime, r.name) == null) continue
            val uri = DocumentsContract.buildDocumentUriUsingTree(tree, r.id)
            if (known.contains(uri.toString())) continue
            val base = r.name.substringBeforeLast('.').lowercase()
            val mine = sidecars.filter { it.name.lowercase().startsWith(base) }
                .map { Pair(DocumentsContract.buildDocumentUriUsingTree(tree, it.id), it.name) }
            out.add(Found(uri, r.name, r.mime, r.size, r.mod, mine))
        }
    }

    // ---------- metadata ----------
    private fun ext(n: String) = n.substringAfterLast('.', "").lowercase()
    private fun kindOf(mime: String?, name: String): String? {
        if (mime != null) { if (mime.startsWith("audio/")) return "audio"; if (mime.startsWith("video/")) return "video" }
        val e = ext(name)
        return when { e in AUDIO -> "audio"; e in VIDEO -> "video"; else -> null }
    }

    private fun describeAll(uris: List<Uri>): JSArray {
        val arr = JSArray()
        val fs = uris.map { u -> pool.submit(Callable { describe(u, null, null, -1, 0, emptyList()) }) }
        fs.forEach { f -> try { f.get()?.let { arr.put(it) } } catch (_: Exception) {} }
        return arr
    }

    private fun queryName(uri: Uri): String? = try {
        context.contentResolver.query(uri, arrayOf(android.provider.OpenableColumns.DISPLAY_NAME), null, null, null)?.use { if (it.moveToFirst()) it.getString(0) else null }
    } catch (_: Exception) { null }

    private fun describe(uri: Uri, name0: String?, mime0: String?, size0: Long, mod: Long, sidecars: List<Pair<Uri, String>>): JSObject? {
        val name = name0 ?: queryName(uri) ?: uri.lastPathSegment ?: "media"
        val mime = mime0 ?: context.contentResolver.getType(uri)
        val kind = kindOf(mime, name) ?: return null
        val o = JSObject()
        o.put("uri", uri.toString()); o.put("name", name); o.put("mime", mime ?: ""); o.put("kind", kind)
        o.put("ext", ext(name)); o.put("size", size0); o.put("modified", mod)
        val sc = JSArray(); sidecars.forEach { sc.put(JSObject().put("uri", it.first.toString()).put("name", it.second)) }
        o.put("sidecars", sc)
        folderOf(uri)?.takeIf { it.isNotBlank() }?.let { o.put("folder", it) }
        val r = MediaMetadataRetriever()
        try {
            r.setDataSource(context, uri)
            fun md(k: Int) = r.extractMetadata(k)
            md(MediaMetadataRetriever.METADATA_KEY_TITLE)?.takeIf { it.isNotBlank() }?.let { o.put("title", it) }
            (md(MediaMetadataRetriever.METADATA_KEY_ARTIST) ?: md(MediaMetadataRetriever.METADATA_KEY_ALBUMARTIST))?.takeIf { it.isNotBlank() }?.let { o.put("artist", it) }
            md(MediaMetadataRetriever.METADATA_KEY_ALBUM)?.takeIf { it.isNotBlank() }?.let { o.put("album", it) }
            extraTags(r, o)
            val dur = md(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0L
            if (dur > 0) o.put("durationSec", dur / 1000.0)
            if (kind == "video") {
                var w = md(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toIntOrNull() ?: 0
                var h = md(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toIntOrNull() ?: 0
                val rot = md(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)?.toIntOrNull() ?: 0
                if (rot == 90 || rot == 270) { val t = w; w = h; h = t }
                if (w > 0) o.put("width", w); if (h > 0) o.put("height", h)
            }
            artFor(uri, kind, r, dur)?.let { p -> o.put("artPath", p) }
        } catch (_: Exception) {
            // Unreadable tags are fine: the entry still plays, JS falls back to the file name.
        } finally { try { r.release() } catch (_: Exception) {} }
        return o
    }

    /** Genre, track and disc number, year: what the album / genre views sort and group by. */
    private fun extraTags(r: MediaMetadataRetriever, o: JSObject) {
        fun md(k: Int): String? = try { r.extractMetadata(k) } catch (_: Exception) { null }
        fun num(k: Int): Int? = md(k)?.substringBefore('/')?.trim()?.toIntOrNull()
        md(MediaMetadataRetriever.METADATA_KEY_GENRE)?.takeIf { it.isNotBlank() }?.let { o.put("genre", it) }
        num(MediaMetadataRetriever.METADATA_KEY_CD_TRACK_NUMBER)?.let { o.put("track", it) }
        num(MediaMetadataRetriever.METADATA_KEY_DISC_NUMBER)?.let { o.put("disc", it) }
        num(MediaMetadataRetriever.METADATA_KEY_YEAR)?.let { o.put("year", it) }
        md(MediaMetadataRetriever.METADATA_KEY_ALBUMARTIST)?.trim()?.takeIf { it.isNotEmpty() }?.let { o.put("albumArtist", it) }
        md(MediaMetadataRetriever.METADATA_KEY_COMPOSER)?.trim()?.takeIf { it.isNotEmpty() }?.let { o.put("composer", it) }
    }

    /** The folder a file sits in, as a readable path such as "Music/Album". Null when it cannot be told. */
    private fun folderOf(uri: Uri): String? = try {
        if (uri.scheme == "file") {
            uri.path?.let { File(it).parent }
        } else if (uri.authority == MediaStore.AUTHORITY) {
            val modern = Build.VERSION.SDK_INT >= 29
            val col = if (modern) MediaStore.MediaColumns.RELATIVE_PATH else MediaStore.MediaColumns.DATA
            var out: String? = null
            context.contentResolver.query(uri, arrayOf(col), null, null, null)?.use { c ->
                if (c.moveToFirst()) {
                    val p = c.getString(0)
                    if (p != null) out = if (modern) p.trimEnd('/') else File(p).parent
                }
            }
            out
        } else if (DocumentsContract.isDocumentUri(context, uri)) {
            DocumentsContract.getDocumentId(uri).substringAfter(':').substringBeforeLast('/', "")
        } else null
    } catch (_: Exception) { null }

    /** Folder and extra tags for files already in the library (added before these were read). */
    @PluginMethod
    fun mediaDetails(call: PluginCall) {
        val uris = ArrayList<String>()
        call.data.optJSONArray("uris")?.let { a -> for (k in 0 until a.length()) uris.add(a.optString(k)) }
        detailPool.execute {
            val items = JSArray()
            for (s in uris) {
                try {
                    val uri = Uri.parse(s)
                    val o = JSObject().put("uri", s)
                    folderOf(uri)?.takeIf { it.isNotBlank() }?.let { o.put("folder", it) }
                    val r = MediaMetadataRetriever()
                    try {
                        r.setDataSource(context, uri)
                        r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ALBUM)?.takeIf { it.isNotBlank() }?.let { o.put("album", it) }
                        // what the file itself says, to tell which tags were edited in the library (Download track)
                        r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_TITLE)?.takeIf { it.isNotBlank() }?.let { o.put("title", it) }
                        (r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ARTIST) ?: r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ALBUMARTIST))
                            ?.takeIf { it.isNotBlank() }?.let { o.put("artist", it) }
                        extraTags(r, o)
                    } catch (_: Exception) {
                    } finally { try { r.release() } catch (_: Exception) {} }
                    items.put(o)
                } catch (_: Exception) {}
            }
            call.resolve(JSObject().put("items", items))
        }
    }

    /** Which of these library files are no longer on the phone. A file that cannot be checked counts as still there. */
    @PluginMethod
    fun missing(call: PluginCall) {
        val uris = ArrayList<String>()
        call.data.optJSONArray("uris")?.let { a -> for (k in 0 until a.length()) uris.add(a.optString(k)) }
        detailPool.execute {
            val gone = JSArray()
            for (s in uris) {
                try {
                    val uri = Uri.parse(s)
                    if (uri.scheme == "file") {
                        val p = uri.path
                        if (p != null && !File(p).exists()) gone.put(s)
                    } else if (uri.scheme == "content") {
                        val c = context.contentResolver.query(uri, null, null, null, null)
                        if (c != null) {
                            val n = c.count
                            c.close()
                            if (n == 0) gone.put(s)
                        }
                    }
                } catch (_: java.io.FileNotFoundException) {
                    gone.put(s)
                } catch (_: Exception) {}
            }
            call.resolve(JSObject().put("missing", gone))
        }
    }

    private fun decodeScaled(b: ByteArray, max: Int): Bitmap? {
        val bo = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(b, 0, b.size, bo)
        var s = 1; while (bo.outWidth / s > max * 2) s *= 2
        return BitmapFactory.decodeByteArray(b, 0, b.size, BitmapFactory.Options().apply { inSampleSize = s })
    }

    // ---------- cover art, at full resolution ----------
    // A song's embedded picture is saved as its own bytes: no shrinking, no second JPEG pass. Only a picture over 3000 px is
    // scaled (to 3000). A video's frame is saved up to 1920 px on its long side. Pictures saved by older versions were cut
    // to 512 px wide; those count as stale and are made again from the file (same path, so the library needs no change).
    private val ART_MAX = 3000
    private val FRAME_MAX = 1920
    private fun artFile(uri: Uri): File {
        val dir = File(context.filesDir, "art").apply { mkdirs() }
        val h = MessageDigest.getInstance("SHA-1").digest(uri.toString().toByteArray()).joinToString("") { "%02x".format(it) }
        return File(dir, "$h.jpg")
    }
    private fun artStale(f: File): Boolean {
        if (!f.exists() || f.length() == 0L) return true
        val bo = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(f.absolutePath, bo)
        return bo.outWidth <= 0 || bo.outWidth == 512
    }
    private fun writeAtomic(f: File, write: (java.io.OutputStream) -> Unit) {
        val tmp = File(f.parentFile, f.name + ".tmp")
        tmp.outputStream().use { write(it) }
        if (!tmp.renameTo(f)) { f.delete(); tmp.renameTo(f) }
    }
    private fun scaledTo(bmp: Bitmap, max: Int): Bitmap {
        val big = maxOf(bmp.width, bmp.height); if (big <= max) return bmp
        val k = max.toFloat() / big
        return Bitmap.createScaledBitmap(bmp, (bmp.width * k).toInt().coerceAtLeast(1), (bmp.height * k).toInt().coerceAtLeast(1), true)
    }
    /** The saved cover for this file, made (or made again, when stale or forced) from an open retriever. */
    private fun artFor(uri: Uri, kind: String, r: MediaMetadataRetriever, durMs: Long, force: Boolean = false): String? = try {
        val f = artFile(uri)
        if (force || artStale(f)) {
            if (kind == "video") {
                val bmp = r.getFrameAtTime(minOf(durMs * 100, 10_000_000L), MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
                if (bmp != null) writeAtomic(f) { scaledTo(bmp, FRAME_MAX).compress(Bitmap.CompressFormat.JPEG, 92, it) }
            } else {
                val b = r.embeddedPicture
                if (b != null) {
                    val bo = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                    BitmapFactory.decodeByteArray(b, 0, b.size, bo)
                    if (bo.outWidth > 0) {
                        if (maxOf(bo.outWidth, bo.outHeight) <= ART_MAX) writeAtomic(f) { it.write(b) }
                        else decodeScaled(b, ART_MAX)?.let { bmp -> writeAtomic(f) { o -> scaledTo(bmp, ART_MAX).compress(Bitmap.CompressFormat.JPEG, 95, o) } }
                    }
                }
            }
        }
        if (f.exists() && f.length() > 0L) f.absolutePath else null
    } catch (_: Exception) { null }

    /** Covers for files already in the library: made again at full size where the saved one is from an older version. */
    @PluginMethod
    fun refreshArt(call: PluginCall) {
        val items = ArrayList<Pair<String, String>>()
        call.data.optJSONArray("items")?.let { a -> for (k in 0 until a.length()) { val x = a.optJSONObject(k) ?: continue; items.add(Pair(x.optString("uri"), x.optString("kind", "audio"))) } }
        detailPool.execute {
            val out = JSArray()
            for ((s, kind) in items) {
                try {
                    val uri = Uri.parse(s)
                    if (!artStale(artFile(uri))) { out.put(JSObject().put("uri", s).put("artPath", artFile(uri).absolutePath).put("changed", false)); continue }
                    val r = MediaMetadataRetriever()
                    try {
                        r.setDataSource(context, uri)
                        val dur = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0L
                        val p = artFor(uri, kind, r, dur, true)
                        out.put(JSObject().put("uri", s).put("artPath", p).put("changed", p != null))
                    } finally { try { r.release() } catch (_: Exception) {} }
                } catch (_: Exception) {}
            }
            call.resolve(JSObject().put("items", out))
        }
    }

    // ---------- opened-from-outside ("Open with", "Share to") ----------
    /** Keep access across restarts; if the sender didn't offer a persistable grant, copy into app storage. */
    private fun persist(u: Uri): Uri {
        try { context.contentResolver.takePersistableUriPermission(u, Intent.FLAG_GRANT_READ_URI_PERMISSION); return u } catch (_: Exception) {}
        if (u.scheme == "file") return u
        return try {
            val dir = File(context.filesDir, "media").apply { mkdirs() }
            val nm = queryName(u) ?: "shared"
            val f = File(dir, UUID.randomUUID().toString().take(8) + "_" + nm.replace(Regex("[^\\w.\\- ]+"), "_"))
            context.contentResolver.openInputStream(u)?.use { i -> f.outputStream().use { o -> i.copyTo(o) } }
            Uri.fromFile(f)
        } catch (_: Exception) { u }
    }

    @PluginMethod
    fun getPendingOpen(call: PluginCall) {
        val list = synchronized(pending) { pending.toList().also { pending.clear() } }
        val q = pendingQuery; pendingQuery = null
        val a = pendingAction; pendingAction = null
        pool.execute {
            call.resolve(JSObject().put("entries", describeAll(list.map { persist(it) })).put("query", q).put("action", a))
        }
    }

    /** Called by MainActivity when an intent arrives while the app is already running. */
    fun pushOpen() {
        val q = pendingQuery; pendingQuery = null
        if (q != null) notifyListeners("voiceSearch", JSObject().put("query", q))
        pendingAction?.let { pendingAction = null; pushAction(it) }
        val list = synchronized(pending) { pending.toList().also { pending.clear() } }
        if (list.isEmpty()) return
        pool.execute { notifyListeners("openUris", JSObject().put("entries", describeAll(list.map { persist(it) }))) }
    }

    /** Runs an action in the page now (a widget button pressed while the app is in the background). */
    fun pushAction(a: String) { try { notifyListeners("appAction", JSObject().put("name", a)) } catch (_: Exception) {} }

    /** The page's queue, playlists, sleep timer and streak, for the home screen widgets (MoreWidgets.kt). Resolves {want}. */
    @PluginMethod
    fun setWidgetData(call: PluginCall) {
        val json = call.getString("json") ?: return call.reject("json required")
        call.resolve(JSObject().put("want", MoreWidgets.setData(context, json)))
    }

    /** A widget that shows that data was just placed: the page sends it now. */
    fun wantWidgetData() { try { notifyListeners("widgetWant", JSObject()) } catch (_: Exception) {} }

    /** A widget button just did something on the phone's player (WidgetActions): the page takes it when it runs. */
    fun pushHandoff() { try { notifyListeners("widgetHandoff", JSObject()) } catch (_: Exception) {} }

    /** What widget buttons set while the page was held (queue, sleep timer), once. Resolves {json}. See WidgetActions. */
    @PluginMethod
    fun takeWidgetHandoff(call: PluginCall) {
        call.resolve(JSObject().put("json", WidgetActions.take(context)))
    }

    // ---------- file helpers ----------
    @PluginMethod
    fun readText(call: PluginCall) {
        val uri = call.getString("uri")?.let { Uri.parse(it) } ?: return call.reject("uri required")
        val max = call.getInt("maxBytes") ?: 4_000_000
        pool.execute {
            try {
                val bytes = context.contentResolver.openInputStream(uri)?.use { it.readBytes() } ?: ByteArray(0)
                call.resolve(JSObject().put("text", String(bytes, 0, minOf(bytes.size, max), Charsets.UTF_8)))
            } catch (e: Exception) { call.reject(e.message ?: "read failed") }
        }
    }

    /** SHA-256 of each file's bytes, so byte-for-byte copies can be told apart from different files. Resolves {hashes: {uri: hex}}. */
    @PluginMethod
    fun hashFiles(call: PluginCall) {
        val uris = ArrayList<String>()
        call.data.optJSONArray("uris")?.let { a -> for (k in 0 until a.length()) uris.add(a.optString(k)) }
        pool.execute {
            val out = JSObject()
            val buf = ByteArray(256 * 1024)
            for (u in uris) {
                try {
                    val md = MessageDigest.getInstance("SHA-256")
                    val src = Uri.parse(u)
                    val input = if (src.scheme == "file" || src.scheme == null) File(src.path ?: u).inputStream() else context.contentResolver.openInputStream(src)
                    input?.use { s -> while (true) { val n = s.read(buf); if (n < 0) break; md.update(buf, 0, n) } } ?: continue
                    out.put(u, md.digest().joinToString("") { "%02x".format(it) })
                } catch (_: Exception) {}
            }
            call.resolve(JSObject().put("hashes", out))
        }
    }

    /** Export a file from app cache into Music/ or Movies/ (visible in the gallery/music apps). Android 10+. */
    @PluginMethod
    @androidx.annotation.RequiresApi(Build.VERSION_CODES.Q)
    fun saveToDevice(call: PluginCall) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return call.reject("unsupported")
        val path = call.getString("path") ?: return call.reject("path required")
        val name = call.getString("name") ?: "export"
        val kind = call.getString("kind") ?: "other"
        // MediaStore adds the MIME type's own extension when the name's doesn't match it: lyrics saved as text/plain came
        // out as "Song.lrc.txt". Downloads use the type of the name's extension, or a generic type Android leaves alone.
        val given = call.getString("mime") ?: "application/octet-stream"
        val ext = name.substringAfterLast('.', "").lowercase()
        val byExt = if (ext.isEmpty()) null else android.webkit.MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext)
        val mime = if (kind != "other") given else byExt ?: "application/octet-stream"
        pool.execute {
            try {
                val src = File(Uri.parse(path).path ?: path)
                val (col, rel) = when (kind) {
                    "audio" -> Pair(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, "Music/Press Play")
                    "video" -> Pair(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, "Movies/Press Play")
                    else -> Pair(MediaStore.Downloads.EXTERNAL_CONTENT_URI, "Download/Press Play")
                }
                val cv = ContentValues().apply {
                    put(MediaStore.MediaColumns.DISPLAY_NAME, name); put(MediaStore.MediaColumns.MIME_TYPE, mime)
                    put(MediaStore.MediaColumns.RELATIVE_PATH, rel); put(MediaStore.MediaColumns.IS_PENDING, 1)
                }
                val r = context.contentResolver
                val u = r.insert(col, cv) ?: throw IllegalStateException("MediaStore insert failed")
                r.openOutputStream(u)!!.use { out -> src.inputStream().use { it.copyTo(out) } }
                cv.clear(); cv.put(MediaStore.MediaColumns.IS_PENDING, 0); r.update(u, cv, null, null)
                src.delete()
                call.resolve(JSObject().put("uri", u.toString()).put("location", rel))
            } catch (e: Exception) { call.reject(e.message ?: "save failed") }
        }
    }

    /** Append a base64 chunk to a file in app storage (used to move legacy IndexedDB blobs onto disk). */
    @PluginMethod
    fun writeChunk(call: PluginCall) {
        val name = (call.getString("name") ?: return call.reject("name required")).replace(Regex("[^\\w.\\-]"), "_")
        val first = call.getBoolean("first", false) ?: false
        val bytes = android.util.Base64.decode(call.getString("base64") ?: "", android.util.Base64.DEFAULT)
        pool.execute {
            try {
                val f = File(File(context.filesDir, "media").apply { mkdirs() }, name)
                java.io.FileOutputStream(f, !first).use { it.write(bytes) }
                call.resolve(JSObject().put("uri", Uri.fromFile(f).toString()).put("size", f.length()))
            } catch (e: Exception) { call.reject(e.message ?: "write failed") }
        }
    }

    /** Delete a file we copied into app storage (never touches user files outside filesDir/media). */
    @PluginMethod
    fun deleteLocal(call: PluginCall) {
        val u = call.getString("uri") ?: return call.resolve()
        try {
            val f = File(Uri.parse(u).path ?: "").canonicalFile
            val root = File(context.filesDir, "media").canonicalFile
            if (f.path.startsWith(root.path + File.separator)) f.delete()
        } catch (_: Exception) {}
        call.resolve()
    }

    // ---------- the phone's folders (Home layouts: Folders widget, "Phone folders") ----------
    /** All files access ("Files and media: allow management of all files"): lets the app see and delete every media file. */
    private fun allFilesOk(): Boolean =
        if (Build.VERSION.SDK_INT >= 30) android.os.Environment.isExternalStorageManager()
        else has(Manifest.permission.READ_EXTERNAL_STORAGE)

    @PluginMethod
    fun allFilesAccess(call: PluginCall) { call.resolve(JSObject().put("granted", allFilesOk())) }

    /** Opens Android's "All files access" page for this app (resolves at once; the page checks again when the app comes back). */
    @PluginMethod
    fun requestAllFilesAccess(call: PluginCall) {
        if (allFilesOk()) { call.resolve(JSObject().put("granted", true)); return }
        if (Build.VERSION.SDK_INT >= 30) {
            try {
                val i = Intent(android.provider.Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION, Uri.parse("package:" + context.packageName))
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); context.startActivity(i)
            } catch (e: Exception) {
                try { val i = Intent(android.provider.Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION); i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); context.startActivity(i) } catch (_: Exception) {}
            }
            call.resolve(JSObject().put("granted", false).put("opened", true))
        } else {
            val a = MainActivity.instance
            if (a == null) { call.resolve(JSObject().put("granted", allFilesOk())); return }
            a.runOnUiThread { a.requestMediaAccess { call.resolve(JSObject().put("granted", allFilesOk())) } }
        }
    }

    private val filesUri: Uri get() = MediaStore.Files.getContentUri("external")
    private val pathCol: String get() = if (Build.VERSION.SDK_INT >= 29) MediaStore.MediaColumns.RELATIVE_PATH else MediaStore.MediaColumns.DATA
    private val mediaSel = "${MediaStore.Files.FileColumns.MEDIA_TYPE} IN (${MediaStore.Files.FileColumns.MEDIA_TYPE_AUDIO},${MediaStore.Files.FileColumns.MEDIA_TYPE_VIDEO}) AND ${MediaStore.MediaColumns.SIZE} > 0"
    /** The folder a row sits in: its relative path ("Download/Music") or, before Android 10, its parent directory. */
    private fun folderOfRow(p: String?): String? {
        if (p == null) return null
        val f = if (Build.VERSION.SDK_INT >= 29) p else (File(p).parent ?: return null)
        return f.trimEnd('/')
    }

    /** Every folder on the phone holding songs or videos: {path, name, audio, video, added}, newest first. */
    @PluginMethod
    fun deviceFolders(call: PluginCall) {
        pool.execute {
            try {
                class F { var a = 0; var v = 0; var newest = 0L }
                val map = LinkedHashMap<String, F>()
                val cols = arrayOf(MediaStore.MediaColumns._ID, MediaStore.Files.FileColumns.MEDIA_TYPE, pathCol, MediaStore.MediaColumns.DATE_ADDED)
                context.contentResolver.query(filesUri, cols, mediaSel, null, "${MediaStore.MediaColumns.DATE_ADDED} DESC")?.use { c ->
                    val iT = c.getColumnIndexOrThrow(MediaStore.Files.FileColumns.MEDIA_TYPE)
                    val iP = c.getColumnIndexOrThrow(pathCol)
                    val iD = c.getColumnIndexOrThrow(MediaStore.MediaColumns.DATE_ADDED)
                    while (c.moveToNext()) {
                        val path = folderOfRow(c.getString(iP)) ?: continue
                        if (path.isEmpty()) continue
                        val f = map.getOrPut(path) { F() }
                        if (c.getInt(iT) == MediaStore.Files.FileColumns.MEDIA_TYPE_VIDEO) f.v++ else f.a++
                        f.newest = maxOf(f.newest, c.getLong(iD))
                    }
                }
                val arr = JSArray()
                for ((path, f) in map) arr.put(JSObject().put("path", path).put("name", path.substringAfterLast('/'))
                    .put("audio", f.a).put("video", f.v).put("added", f.newest))
                call.resolve(JSObject().put("folders", arr).put("all", allFilesOk()))
            } catch (e: Exception) { call.reject(e.message ?: "could not list the folders") }
        }
    }

    /** The songs and videos directly in one folder (path as deviceFolders gave it), newest first. */
    @PluginMethod
    fun folderFiles(call: PluginCall) {
        val want = call.getString("path") ?: return call.reject("no folder")
        pool.execute {
            try {
                val arr = JSArray()
                val cols = arrayOf(MediaStore.MediaColumns._ID, MediaStore.Files.FileColumns.MEDIA_TYPE, pathCol, MediaStore.MediaColumns.DISPLAY_NAME,
                    MediaStore.MediaColumns.MIME_TYPE, MediaStore.MediaColumns.SIZE, MediaStore.MediaColumns.DATE_ADDED)
                val sel: String; val args: Array<String>
                if (Build.VERSION.SDK_INT >= 29) { sel = "$mediaSel AND $pathCol = ?"; args = arrayOf("$want/") }
                else { sel = "$mediaSel AND $pathCol LIKE ?"; args = arrayOf("$want/%") }
                context.contentResolver.query(filesUri, cols, sel, args, "${MediaStore.MediaColumns.DATE_ADDED} DESC")?.use { c ->
                    val iId = c.getColumnIndexOrThrow(MediaStore.MediaColumns._ID)
                    val iT = c.getColumnIndexOrThrow(MediaStore.Files.FileColumns.MEDIA_TYPE)
                    val iP = c.getColumnIndexOrThrow(pathCol)
                    val iN = c.getColumnIndexOrThrow(MediaStore.MediaColumns.DISPLAY_NAME)
                    val iM = c.getColumnIndexOrThrow(MediaStore.MediaColumns.MIME_TYPE)
                    val iS = c.getColumnIndexOrThrow(MediaStore.MediaColumns.SIZE)
                    val iD = c.getColumnIndexOrThrow(MediaStore.MediaColumns.DATE_ADDED)
                    while (c.moveToNext()) {
                        if (folderOfRow(c.getString(iP)) != want) continue   // not files in folders inside it
                        val video = c.getInt(iT) == MediaStore.Files.FileColumns.MEDIA_TYPE_VIDEO
                        val base = if (video) MediaStore.Video.Media.EXTERNAL_CONTENT_URI else MediaStore.Audio.Media.EXTERNAL_CONTENT_URI
                        val name = c.getString(iN) ?: "file"
                        arr.put(JSObject().put("uri", ContentUris.withAppendedId(base, c.getLong(iId)).toString()).put("name", name)
                            .put("kind", if (video) "video" else "audio").put("ext", name.substringAfterLast('.', "").lowercase())
                            .put("mime", c.getString(iM) ?: "").put("size", c.getLong(iS)).put("added", c.getLong(iD)).put("folder", want))
                    }
                }
                call.resolve(JSObject().put("files", arr))
            } catch (e: Exception) { call.reject(e.message ?: "could not read the folder") }
        }
    }

    /** Deletes media files from the phone (needs All files access). Resolves {deleted}. */
    @PluginMethod
    fun deleteMedia(call: PluginCall) {
        val list = call.data.optJSONArray("uris") ?: return call.resolve(JSObject().put("deleted", 0))
        if (!allFilesOk()) return call.reject("All files access is off")
        pool.execute {
            var n = 0
            for (k in 0 until list.length()) {
                try { if (context.contentResolver.delete(Uri.parse(list.optString(k)), null, null) > 0) n++ } catch (_: Exception) {}
            }
            call.resolve(JSObject().put("deleted", n))
        }
    }
}
