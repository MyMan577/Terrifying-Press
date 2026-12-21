package com.pressplay.media;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.database.Cursor;
import android.media.MediaMetadataRetriever;
import android.net.Uri;
import android.os.Build;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.MimeTypeMap;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.BufferedOutputStream;
import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.Arrays;
import java.util.Locale;
import java.util.zip.CRC32;

import org.json.JSONObject;

/**
 * Streams a big export (the library backup .zip) straight into Download/Press Play.
 * Before: the page wrote the whole file to the app cache, then saveToDevice copied it again, so a backup needed twice its size
 * in free space and every byte was handled twice. Now each chunk goes directly into the final file: one copy, no cache file.
 * One export at a time. Capacitor runs plugin calls one after another on a single thread, so begin/write/end keep their order.
 */
@CapacitorPlugin(name = "PPBackup")
public class BackupPlugin extends Plugin {
    private static final String REL = "Download/Press Play";
    private final Object lock = new Object();
    private OutputStream out;
    private Uri uri;
    private long written;

    @PluginMethod
    public void begin(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) { call.reject("unsupported"); return; }   // the page falls back to the old way
        String name = call.getString("name", "export");
        String mime = call.getString("mime", "application/octet-stream");
        synchronized (lock) {
            abortLocked();
            try {
                ContentResolver r = getContext().getContentResolver();
                ContentValues cv = new ContentValues();
                cv.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
                cv.put(MediaStore.MediaColumns.MIME_TYPE, mime);
                cv.put(MediaStore.MediaColumns.RELATIVE_PATH, REL);
                cv.put(MediaStore.MediaColumns.IS_PENDING, 1);
                uri = r.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, cv);
                if (uri == null) throw new IllegalStateException("MediaStore insert failed");
                OutputStream o = r.openOutputStream(uri);
                if (o == null) throw new IllegalStateException("Could not open the output file");
                out = new BufferedOutputStream(o, 1 << 20);
                written = 0;
                call.resolve();
            } catch (Throwable e) {
                abortLocked();
                call.reject(e.getMessage() != null ? e.getMessage() : e.toString());
            }
        }
    }

    /** data = base64 of the next piece of the file, in order. */
    @PluginMethod
    public void write(PluginCall call) {
        String data = call.getString("data");
        synchronized (lock) {
            if (out == null) { call.reject("No export in progress"); return; }
            try {
                byte[] b = Base64.decode(data == null ? "" : data, Base64.NO_WRAP);
                out.write(b);
                written += b.length;
                call.resolve();
            } catch (Throwable e) {
                abortLocked();
                call.reject(e.getMessage() != null ? e.getMessage() : e.toString());
            }
        }
    }

    /**
     * Copies a file the library only links to (a song picked from the phone, a thumbnail saved by the app) straight into
     * the export, without passing its bytes through the page. head = base64 of what goes just before it (the zip entry's
     * header): written only once the file has opened, so a file that is gone fails alone and the export carries on.
     * Resolves { crc, size } of the copied bytes, for the zip's directory.
     */
    @PluginMethod
    public void copyUri(PluginCall call) {
        String u = call.getString("uri");
        String head = call.getString("head");
        synchronized (lock) {
            if (out == null) { call.reject("No export in progress"); return; }
            InputStream in;
            try {
                in = open(u);
                if (in == null) throw new IllegalStateException("Could not open " + u);
            } catch (Throwable e) {
                call.reject(e.getMessage() != null ? e.getMessage() : e.toString(), "missing");   // nothing written yet
                return;
            }
            try {
                if (head != null && !head.isEmpty()) {
                    byte[] h = Base64.decode(head, Base64.NO_WRAP);
                    out.write(h);
                    written += h.length;
                }
                CRC32 crc = new CRC32();
                byte[] buf = new byte[1 << 20];
                long n = 0;
                int r;
                while ((r = in.read(buf)) > 0) { out.write(buf, 0, r); crc.update(buf, 0, r); n += r; }
                written += n;
                JSObject o = new JSObject();
                o.put("crc", crc.getValue());
                o.put("size", n);
                call.resolve(o);
            } catch (Throwable e) {
                abortLocked();   // part of an entry is in the file: the export cannot be finished
                call.reject(e.getMessage() != null ? e.getMessage() : e.toString(), "write");
            } finally {
                try { in.close(); } catch (Throwable ignored) { }
            }
        }
    }

    private InputStream open(String u) throws Exception {
        if (u == null || u.isEmpty()) throw new IllegalArgumentException("No file");
        if (u.startsWith("/")) return new FileInputStream(u);
        if (u.startsWith("file://")) return new FileInputStream(Uri.parse(u).getPath());
        return getContext().getContentResolver().openInputStream(Uri.parse(u));
    }

    @PluginMethod
    public void end(PluginCall call) {
        synchronized (lock) {
            if (out == null || uri == null) { call.reject("No export in progress"); return; }
            try {
                out.close();
                out = null;
                ContentValues cv = new ContentValues();
                cv.put(MediaStore.MediaColumns.IS_PENDING, 0);
                getContext().getContentResolver().update(uri, cv, null, null);
                JSObject r = new JSObject();
                r.put("uri", uri.toString());
                r.put("location", REL);
                r.put("bytes", written);
                uri = null;
                call.resolve(r);
            } catch (Throwable e) {
                abortLocked();
                call.reject(e.getMessage() != null ? e.getMessage() : e.toString());
            }
        }
    }

    /** Throws away a half-written export (error, or the page gave up). */
    @PluginMethod
    public void abort(PluginCall call) {
        synchronized (lock) { abortLocked(); }
        call.resolve();
    }

    private void abortLocked() {
        if (out != null) { try { out.close(); } catch (Throwable ignored) { } out = null; }
        if (uri != null) { try { getContext().getContentResolver().delete(uri, null, null); } catch (Throwable ignored) { } uri = null; }
        written = 0;
    }

    // ---------- Download track: one library file, byte for byte ----------
    /**
     * Copies a song or video into Download/Press Play under its own file name, with nothing changed in it. extras are small files
     * that go next to it under the same name ({ end: ".lrc", what, data: base64, cover }): a cover that is already inside the
     * file is left out. Runs on its own thread and apart from the backup above, so either can run while the other does.
     * cue = { start, end (seconds), title, artist, album, albumArtist, composer, genre, year, track, disc, cover, art }: the song is
     * one part of a whole-album file (CUE sheet), so only that part is saved, with those tags, still lossless (SongCutter).
     * Resolves { name, location, bytes, kept, failed } (kept and failed: the extras' "what", joined with |).
     */
    @PluginMethod
    public void saveFile(final PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) { call.reject("this needs Android 10 or newer"); return; }
        new Thread(() -> {
            try {
                String given = call.getString("uri");
                final String u = given == null ? null : given.split("#pp-cue=")[0];      // the page's own mark on songs of a CUE sheet
                final JSObject cue = call.getObject("cue");
                String name = call.getString("name", "");
                if (name == null || name.isEmpty()) name = displayName(u == null ? null : Uri.parse(u));
                if (name == null || name.isEmpty()) name = call.getString("fallback", "track");
                long[] n = new long[1];
                Uri saved;
                File part = null;
                if (cue != null) {
                    part = File.createTempFile("song", ".part", getContext().getCacheDir());
                    try { name = stem(call.getString("fallback", "track")) + "." + cutSong(u, cue, part); }
                    catch (Throwable e) { part.delete(); throw e; }
                }
                InputStream in = part != null ? new FileInputStream(part) : open(u);
                if (in == null) throw new IllegalStateException("its file could not be opened");
                try { saved = put(name, in, part != null ? part.length() : sizeOf(u), n); }
                finally { try { in.close(); } catch (Throwable ignored) { } if (part != null) part.delete(); }

                String real = displayName(saved);          // "Song (1).flac" when there is a Song.flac already
                if (real == null || real.isEmpty()) real = name;
                String base = stem(real);
                StringBuilder kept = new StringBuilder(), failed = new StringBuilder();
                JSArray extras = call.getArray("extras", new JSArray());
                for (int i = 0; extras != null && i < extras.length(); i++) {
                    JSONObject x = extras.optJSONObject(i);
                    if (x == null) continue;
                    try {
                        byte[] b = Base64.decode(x.optString("data"), Base64.NO_WRAP);
                        if (x.optBoolean("cover") && Arrays.equals(b, coverIn(u))) continue;
                        put(base + x.optString("end"), new ByteArrayInputStream(b), b.length, new long[1]);
                        kept.append(x.optString("what")).append('|');
                    } catch (Throwable e) { failed.append(x.optString("what")).append('|'); }
                }
                JSObject o = new JSObject();
                o.put("name", real);
                o.put("location", REL);
                o.put("bytes", n[0]);
                o.put("kept", kept.toString());
                o.put("failed", failed.toString());
                call.resolve(o);
            } catch (Throwable e) {
                call.reject(e.getMessage() != null ? e.getMessage() : e.toString());
            }
        }, "pp-save-track").start();
    }

    private static String stem(String n) { int dot = n.lastIndexOf('.'); return dot > 0 ? n.substring(0, dot) : n; }

    /** Writes one song of an album file to part; returns its extension. */
    private String cutSong(String u, JSObject cue, File part) throws Exception {
        SongCutter.Tags t = new SongCutter.Tags();
        t.title = cue.optString("title"); t.artist = cue.optString("artist"); t.album = cue.optString("album"); t.albumArtist = cue.optString("albumArtist");
        t.composer = cue.optString("composer"); t.genre = cue.optString("genre"); t.year = cue.optString("year"); t.track = cue.optString("track"); t.disc = cue.optString("disc");
        String own = cue.optString("cover"), art = cue.optString("art");
        if (!own.isEmpty()) { t.cover = Base64.decode(own, Base64.NO_WRAP); t.ownCover = true; }
        else t.cover = coverIn(u);
        if (t.cover == null && !art.isEmpty()) {
            File f = new File(art.startsWith("file://") ? Uri.parse(art).getPath() : art);
            if (f.length() > 0 && f.length() < 20_000_000) try (FileInputStream in = new FileInputStream(f)) {
                byte[] b = new byte[(int) f.length()]; int n = 0, k;
                while (n < b.length && (k = in.read(b, n, b.length - n)) > 0) n += k;
                if (n == b.length) t.cover = b;
            } catch (Exception ignored) { }
        }
        try (FileInputStream in = u.startsWith("/") || u.startsWith("file://") ? (FileInputStream) open(u)
                : new android.os.ParcelFileDescriptor.AutoCloseInputStream(getContext().getContentResolver().openFileDescriptor(Uri.parse(u), "r"))) {
            return SongCutter.cut(in.getChannel(), part, cue.optDouble("start", 0), cue.optDouble("end", 0), t);
        }
    }

    /** Writes one file into Download/Press Play. expect: how long it has to be, or -1. A copy that comes out short is deleted. */
    private Uri put(String name, InputStream in, long expect, long[] count) throws Exception {
        ContentResolver r = getContext().getContentResolver();
        String ext = name.lastIndexOf('.') >= 0 ? name.substring(name.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT) : "";
        // The type Android itself gives this extension: with any other one MediaStore adds a second extension to the name
        String mime = ext.isEmpty() ? null : MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
        ContentValues cv = new ContentValues();
        cv.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
        cv.put(MediaStore.MediaColumns.MIME_TYPE, mime != null ? mime : "application/octet-stream");
        cv.put(MediaStore.MediaColumns.RELATIVE_PATH, REL);
        cv.put(MediaStore.MediaColumns.IS_PENDING, 1);
        Uri to = r.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, cv);
        if (to == null) throw new IllegalStateException("Android did not make the file");
        try {
            long n = 0;
            OutputStream o = r.openOutputStream(to);
            if (o == null) throw new IllegalStateException("Android did not open the new file");
            try {
                byte[] buf = new byte[1 << 20];
                int k;
                while ((k = in.read(buf)) > 0) { o.write(buf, 0, k); n += k; }
                o.flush();
            } finally { o.close(); }
            if (n == 0 || (expect >= 0 && n != expect)) throw new IllegalStateException("the copy came out incomplete");
            count[0] = n;
            cv.clear();
            cv.put(MediaStore.MediaColumns.IS_PENDING, 0);
            r.update(to, cv, null, null);
            return to;
        } catch (Throwable e) {
            try { r.delete(to, null, null); } catch (Throwable ignored) { }
            throw e;
        }
    }

    private String displayName(Uri u) {
        if (u == null) return null;
        if (u.getScheme() == null || "file".equals(u.getScheme())) return u.getLastPathSegment();
        try (Cursor c = getContext().getContentResolver().query(u, new String[]{ MediaStore.MediaColumns.DISPLAY_NAME }, null, null, null)) {
            return c != null && c.moveToFirst() ? c.getString(0) : null;
        } catch (Throwable e) { return null; }
    }

    private long sizeOf(String u) {
        try {
            if (u.startsWith("/")) return new File(u).length();
            if (u.startsWith("file://")) return new File(Uri.parse(u).getPath()).length();
            try (android.content.res.AssetFileDescriptor d = getContext().getContentResolver().openAssetFileDescriptor(Uri.parse(u), "r")) {
                return d == null ? -1 : d.getLength();   // -1 when unknown
            }
        } catch (Throwable e) { return -1; }
    }

    /** The picture inside the file, as it is stored there. */
    private byte[] coverIn(String u) {
        MediaMetadataRetriever r = new MediaMetadataRetriever();
        try {
            r.setDataSource(getContext(), u.startsWith("/") ? Uri.fromFile(new File(u)) : Uri.parse(u));
            return r.getEmbeddedPicture();
        } catch (Throwable e) { return null; }
        finally { try { r.release(); } catch (Throwable ignored) { } }
    }
}
