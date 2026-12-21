package com.pressplay.media;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.RandomAccessFile;
import java.nio.ByteBuffer;
import java.nio.channels.FileChannel;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Takes one song out of a whole-album file (CUE sheet) with no loss: the sound is copied, never encoded again to a lossy format.
 * The new file has the song's own tags, plus whatever else the album file said about the album (and its cover).
 *
 *  FLAC   cut at the exact sample. Whole frames are copied; the two frames at the ends are unpacked and stored as they are.
 *         Every frame is decoded on the way, so a damaged one is noticed and the new file gets a true checksum.
 *  WAV, AIFF   cut at the exact sample.
 *  ALAC, AAC (m4a), MP3, Opus, Vorbis   whole packets are copied. They hold 20 to 90 ms each, so the file also says how much of the
 *         first and last one to skip (edit list, LAME tag, pre-skip, granule position): players that follow it start on the exact sample.
 *
 * Plain Java with no Android in it, so it can be run and tested on a computer.
 */
final class SongCutter {
    static final class Tags {
        String title = "", artist = "", album = "", albumArtist = "", composer = "", genre = "", year = "", track = "", disc = "";
        byte[] cover;          // null: none
        boolean ownCover;      // picked in the app: replaces the one in the file
    }
    static final class Unsupported extends IOException { Unsupported(String m) { super(m); } }

    /** Seconds in the album file; end <= start means "to the end of the file". Returns the new file's extension. */
    static String cut(FileChannel ch, File out, double start, double end, Tags t) throws Exception {
        In in = new In(ch);
        long p = 0;
        if (in.size > 10 && in.str(0, 3).equals("ID3")) p = 10 + in.sync(6) + ((in.u8(5) & 0x10) != 0 ? 10 : 0);   // an ID3 tag can sit in front of any of these
        String m = p + 12 <= in.size ? in.str(p, 4) : "";
        out.delete();
        try (RandomAccessFile o = new RandomAccessFile(out, "rw")) {
            Out w = new Out(o);
            String ext;
            if (m.equals("fLaC")) { new Flac(in, w).cut(p, start, end, t); ext = "flac"; }
            else if (m.equals("RIFF") || m.equals("RF64")) { wav(in, w, p, start, end, t); ext = "wav"; }
            else if (m.equals("FORM")) { aiff(in, w, p, start, end, t); ext = "aiff"; }
            else if (m.equals("OggS")) ext = new Ogg(in, w).cut(p, start, end, t);
            else if (in.str(p + 4, 4).equals("ftyp")) { new Mp4(in, w).cut(p, start, end, t); ext = "m4a"; }
            else if (Mp3.header(in, p) != 0 || p > 0) { new Mp3(in, w).cut(p, start, end, t); ext = "mp3"; }
            else throw new Unsupported("this kind of album file can't be split without losing quality");
            w.flush();
            return ext;
        } catch (Exception | Error e) { out.delete(); throw e; }
    }

    // ================================================== reading and writing ==================================================
    static final class In {
        final FileChannel c; final long size;
        byte[] w = new byte[0]; long at = 0; int n = 0;
        In(FileChannel c) throws IOException { this.c = c; size = c.size(); }
        /** Makes [p, p+len) readable in w (less at the end of the file); returns its index in w. */
        int need(long p, int len) throws IOException {
            if (p < 0 || p > size) throw new IOException("the album file is damaged");
            if (p >= at && p + Math.min(len, size - p) <= at + n) return (int) (p - at);
            int cap = (int) Math.min(size - p, Math.max(len, 1 << 20));
            if (w.length < cap) w = new byte[cap];
            ByteBuffer b = ByteBuffer.wrap(w, 0, cap);
            at = p; n = 0;
            while (b.hasRemaining()) { int k = c.read(b, p + n); if (k <= 0) break; n += k; }
            return 0;
        }
        byte[] bytes(long p, int len) throws IOException {
            if (len < 0 || p + len > size) throw new IOException("the album file is damaged");
            int i = need(p, len); return Arrays.copyOfRange(w, i, i + len);
        }
        int u8(long p) throws IOException { if (p >= size) throw new IOException("the album file is damaged"); return w[need(p, 1)] & 255; }
        long be(long p, int k) throws IOException { byte[] b = bytes(p, k); long v = 0; for (byte x : b) v = v << 8 | (x & 255); return v; }
        long le(long p, int k) throws IOException { byte[] b = bytes(p, k); long v = 0; for (int i = k - 1; i >= 0; i--) v = v << 8 | (b[i] & 255); return v; }
        int sync(long p) throws IOException { return u8(p) << 21 | u8(p + 1) << 14 | u8(p + 2) << 7 | u8(p + 3); }
        String str(long p, int k) throws IOException { return new String(bytes(p, (int) Math.max(0, Math.min(k, size - p))), StandardCharsets.ISO_8859_1); }
    }
    static final class Out {
        final RandomAccessFile f; final byte[] b = new byte[1 << 18]; int n = 0; long pos = 0;
        Out(RandomAccessFile f) { this.f = f; }
        void put(byte[] x) throws IOException { put(x, 0, x.length); }
        void put(byte[] x, int o, int len) throws IOException {
            if (n + len > b.length) flush();
            if (len > b.length) f.write(x, o, len); else { System.arraycopy(x, o, b, n, len); n += len; }
            pos += len;
        }
        void put(String s) throws IOException { put(s.getBytes(StandardCharsets.ISO_8859_1)); }
        void copy(In in, long p, long len) throws IOException {
            while (len > 0) { int k = (int) Math.min(len, 1 << 18), i = in.need(p, k); if (in.at + in.n < p + k) throw new IOException("the album file ends too early"); put(in.w, i, k); p += k; len -= k; }
        }
        void flush() throws IOException { if (n > 0) f.write(b, 0, n); n = 0; }
        void patch(long p, byte[] x) throws IOException { flush(); f.seek(p); f.write(x); f.seek(pos); }
    }
    static final class Buf extends ByteArrayOutputStream {
        Buf be(long v, int k) { for (int i = k - 1; i >= 0; i--) write((int) (v >>> (8 * i))); return this; }
        Buf le(long v, int k) { for (int i = 0; i < k; i++) write((int) (v >>> (8 * i))); return this; }
        Buf add(byte[] x) { write(x, 0, x.length); return this; }
        Buf add(String s) { return add(s.getBytes(StandardCharsets.ISO_8859_1)); }
    }
    static long be(byte[] b, int p, int k) { long v = 0; for (int i = 0; i < k; i++) v = v << 8 | (b[p + i] & 255); return v; }
    static long le(byte[] b, int p, int k) { long v = 0; for (int i = k - 1; i >= 0; i--) v = v << 8 | (b[p + i] & 255); return v; }

    /** [first, last+1) in samples. The last song runs to the very end: its length in the library is only rounded. */
    static long[] range(double start, double end, double rate, long total) throws IOException {
        long a = Math.max(0, Math.round(start * rate)), b = end > start ? Math.round(end * rate) : total;
        if (total > 0 && (b > total || total - b < rate / 2)) b = total;
        if (b <= a) throw new IOException("the song is not in the album file");
        return new long[]{ a, b };
    }

    // ================================================== tags ==================================================
    /** What the file says about the album stays; what belongs to one song is replaced. */
    static boolean perSong(String k) {
        k = k.toUpperCase(Locale.ROOT).replace(' ', '_');
        return k.equals("TITLE") || k.equals("ARTIST") || k.equals("TRACKNUMBER") || k.equals("TRACK") || k.equals("CUESHEET") || k.startsWith("CUE_") || k.startsWith("REPLAYGAIN_TRACK")
            || k.equals("LYRICS") || k.equals("UNSYNCEDLYRICS") || k.equals("SYNCEDLYRICS") || k.equals("ISRC") || k.startsWith("ACOUSTID") || k.equals("MUSICBRAINZ_TRACKID")
            || k.equals("MUSICBRAINZ_RELEASETRACKID") || k.startsWith("CHAPTER") || k.equals("ITUNSMPB") || k.equals("R128_TRACK_GAIN") || k.equals("LOG") || k.equals("ACCURATERIPRESULT");
    }
    static boolean has(String s) { return s != null && !s.trim().isEmpty(); }
    /** Who the album is by: the file's album artist, else the artist it gave for the whole album. */
    static String albumArtist(String inFile, String fileArtist, Tags t) {
        return has(t.albumArtist) ? t.albumArtist : has(inFile) ? inFile : has(fileArtist) ? fileArtist : "";
    }
    static String mime(byte[] c) { return c.length > 3 && (c[0] & 255) == 0x89 ? "image/png" : c.length > 11 && c[0] == 'R' && c[8] == 'W' ? "image/webp" : c.length > 3 && c[0] == 'G' ? "image/gif" : "image/jpeg"; }
    static int[] dims(byte[] c) {
        if (mime(c).equals("image/png") && c.length > 24) return new int[]{ (int) be(c, 16, 4), (int) be(c, 20, 4), 24 };
        for (int p = 2; mime(c).equals("image/jpeg") && p + 9 < c.length && (c[p] & 255) == 0xFF; ) {
            int m = c[p + 1] & 255;
            if (m >= 0xC0 && m <= 0xCF && m != 0xC4 && m != 0xC8 && m != 0xCC) return new int[]{ (int) be(c, p + 7, 2), (int) be(c, p + 5, 2), 24 };
            p += 2 + (int) be(c, p + 2, 2);
        }
        return new int[]{ 0, 0, 0 };
    }
    static byte[] flacPicture(byte[] c) {
        String m = mime(c); int[] d = dims(c);
        return new Buf().be(3, 4).be(m.length(), 4).add(m).be(0, 4).be(d[0], 4).be(d[1], 4).be(d[2], 4).be(0, 4).be(c.length, 4).add(c).toByteArray();
    }

    /** Vorbis comments (FLAC, Opus, Vorbis). pictures: the cover goes in here too (not in FLAC, which has a block for it). */
    static byte[] comments(byte[] old, Tags t, boolean pictures) {
        String vendor = "Press Play", fileArtist = "", fileAA = "";
        List<String> keep = new ArrayList<>(); boolean pic = false;
        try {
            if (old != null) {
                int p = 0, n = (int) le(old, p, 4); vendor = new String(old, 4, n, StandardCharsets.UTF_8); p = 4 + n;
                int cnt = (int) le(old, p, 4); p += 4;
                for (int i = 0; i < cnt; i++) {
                    n = (int) le(old, p, 4); p += 4;
                    String s = new String(old, p, n, StandardCharsets.UTF_8); p += n;
                    int e = s.indexOf('='); if (e < 0) continue;
                    String k = s.substring(0, e).toUpperCase(Locale.ROOT), v = s.substring(e + 1);
                    if (k.equals("ARTIST") && fileArtist.isEmpty()) fileArtist = v;
                    if (k.equals("ALBUMARTIST") || k.equals("ALBUM ARTIST")) { if (fileAA.isEmpty()) fileAA = v; continue; }
                    boolean p1 = k.equals("METADATA_BLOCK_PICTURE") || k.equals("COVERART") || k.equals("COVERARTMIME");
                    if (p1 && t.ownCover && t.cover != null) continue;
                    if (p1) pic = true;
                    if (perSong(k) || (k.equals("ALBUM") && has(t.album)) || (k.equals("GENRE") && has(t.genre)) || (k.equals("COMPOSER") && has(t.composer))
                        || (k.equals("DISCNUMBER") && has(t.disc)) || (k.equals("DATE") && has(t.year) && !v.startsWith(t.year))) continue;
                    keep.add(s);
                }
            }
        } catch (RuntimeException e) { /* a damaged comment block: what was read so far is kept */ }
        List<String> all = new ArrayList<>();
        String[][] mine = { { "TITLE", t.title }, { "ARTIST", t.artist }, { "ALBUM", t.album }, { "ALBUMARTIST", albumArtist(fileAA, fileArtist, t) }, { "TRACKNUMBER", t.track },
            { "DISCNUMBER", t.disc }, { "DATE", t.year }, { "GENRE", t.genre }, { "COMPOSER", t.composer } };
        for (String[] m : mine) {
            if (!has(m[1])) continue;
            boolean kept = false;
            if (m[0].equals("DATE")) for (String s : keep) if (s.toUpperCase(Locale.ROOT).startsWith("DATE=")) kept = true;   // the file's date is fuller than a year
            if (!kept) all.add(m[0] + "=" + m[1]);
        }
        all.addAll(keep);
        if (pictures && !pic && t.cover != null) all.add("METADATA_BLOCK_PICTURE=" + java.util.Base64.getEncoder().encodeToString(flacPicture(t.cover)));
        Buf b = new Buf();
        byte[] v = vendor.getBytes(StandardCharsets.UTF_8);
        b.le(v.length, 4).add(v).le(all.size(), 4);
        for (String s : all) { byte[] x = s.getBytes(StandardCharsets.UTF_8); b.le(x.length, 4).add(x); }
        return b.toByteArray();
    }

    /** An ID3v2 tag for the song, made from the album file's own (old: the whole tag, or null). */
    static byte[] id3(byte[] old, Tags t) {
        int ver = old != null && old.length > 10 && (old[3] == 3 || old[3] == 4) ? old[3] : 3;
        List<byte[]> keep = new ArrayList<>(); String fileArtist = "", fileAA = ""; boolean pic = false, date = false;
        if (old != null && old.length > 10 && old[3] == ver) {
            byte[] b = Arrays.copyOfRange(old, 10, old.length);
            if (ver == 3 && (old[5] & 0x80) != 0) { Buf u = new Buf(); for (int i = 0; i < b.length; i++) { u.write(b[i]); if ((b[i] & 255) == 0xFF && i + 1 < b.length && b[i + 1] == 0) i++; } b = u.toByteArray(); }
            int p = 0;
            if ((old[5] & 0x40) != 0 && b.length > 4) p = ver == 3 ? 4 + (int) be(b, 0, 4) : (b[0] << 21 | b[1] << 14 | b[2] << 7 | b[3]);
            while (p + 10 <= b.length && b[p] != 0) {
                String id = new String(b, p, 4, StandardCharsets.ISO_8859_1);
                long n = ver == 4 ? (b[p + 4] << 21 | b[p + 5] << 14 | b[p + 6] << 7 | b[p + 7]) : be(b, p + 4, 4);
                if (n <= 0 || p + 10 + n > b.length) break;
                byte[] fr = Arrays.copyOfRange(b, p, p + 10 + (int) n); p += 10 + (int) n;
                String v = id.charAt(0) == 'T' && fr[9] == 0 ? text(fr) : "";
                if (id.equals("TPE1")) fileArtist = v;
                if (id.equals("TPE2")) { fileAA = v; continue; }
                if (id.equals("APIC")) { if (t.ownCover && t.cover != null) continue; pic = true; }
                if ("TIT2 TPE1 TRCK TLEN CHAP CTOC USLT SYLT MCDI TSRC UFID TSIZ".contains(id)) continue;
                if ((id.equals("TXXX") && perSong(v.split("\u0000", 2)[0])) || (id.equals("TALB") && has(t.album)) || (id.equals("TCON") && has(t.genre)) || (id.equals("TCOM") && has(t.composer)) || (id.equals("TPOS") && has(t.disc))) continue;
                if (id.equals("TYER") || id.equals("TDRC")) { if (has(t.year) && !v.startsWith(t.year)) continue; date = true; }
                keep.add(fr);
            }
        }
        Buf f = new Buf();
        String[][] mine = { { "TIT2", t.title }, { "TPE1", t.artist }, { "TALB", t.album }, { "TPE2", albumArtist(fileAA, fileArtist, t) }, { "TRCK", t.track }, { "TPOS", t.disc },
            { ver == 4 ? "TDRC" : "TYER", date ? "" : t.year }, { "TCON", t.genre }, { "TCOM", t.composer } };
        for (String[] m : mine) if (has(m[1])) {
            byte[] s = m[1].getBytes(ver == 4 ? StandardCharsets.UTF_8 : StandardCharsets.UTF_16LE);
            Buf x = new Buf(); if (ver == 4) x.write(3); else x.be(0x01FFFE, 3); x.add(s);
            frame(f, m[0], x.toByteArray(), ver);
        }
        for (byte[] k : keep) f.add(k);
        if (!pic && t.cover != null) frame(f, "APIC", new Buf().be(0, 1).add(mime(t.cover)).be(0, 1).be(3, 1).be(0, 1).add(t.cover).toByteArray(), ver);
        byte[] body = f.toByteArray(); int n = body.length;
        return new Buf().add("ID3").be(ver, 1).be(0, 2).be(n >> 21 & 127, 1).be(n >> 14 & 127, 1).be(n >> 7 & 127, 1).be(n & 127, 1).add(body).toByteArray();
    }
    private static void frame(Buf f, String id, byte[] x, int ver) {
        int n = x.length; f.add(id);
        if (ver == 4) f.be(n >> 21 & 127, 1).be(n >> 14 & 127, 1).be(n >> 7 & 127, 1).be(n & 127, 1); else f.be(n, 4);
        f.be(0, 2).add(x);
    }
    private static String text(byte[] fr) {
        if (fr.length < 11) return "";
        java.nio.charset.Charset c = fr[10] == 1 ? StandardCharsets.UTF_16 : fr[10] == 2 ? StandardCharsets.UTF_16BE : fr[10] == 3 ? StandardCharsets.UTF_8 : StandardCharsets.ISO_8859_1;
        String s = new String(fr, 11, fr.length - 11, c); while (s.endsWith("\u0000")) s = s.substring(0, s.length() - 1); return s;
    }
    static byte[] id3At(In in, long p) throws IOException { return in.size > p + 10 && in.str(p, 3).equals("ID3") ? in.bytes(p, (int) Math.min(in.size - p, 10L + in.sync(p + 6))) : null; }

    // ================================================== WAV, AIFF ==================================================
    static void wav(In in, Out o, long p, double start, double end, Tags t) throws IOException {
        boolean rf = in.str(p, 4).equals("RF64");
        long q = p + 12, data = -1, dlen = 0, ds = 0; byte[] fmt = null, tag = null; List<byte[]> keep = new ArrayList<>();
        while (q + 8 <= in.size) {
            String id = in.str(q, 4); long n = in.le(q + 4, 4);
            if (id.equals("ds64")) ds = in.le(q + 16, 8);
            if (id.equals("data")) { if (rf && n == 0xFFFFFFFFL) n = ds; if (n == 0 || q + 8 + n > in.size) n = in.size - q - 8; data = q + 8; dlen = n; }
            else if (id.equals("fmt ")) fmt = in.bytes(q + 8, (int) n);
            else if (id.equalsIgnoreCase("id3 ")) tag = id3At(in, q + 8);
            else if (id.equals("bext")) keep.add(in.bytes(q, (int) (8 + n + (n & 1))));
            q += 8 + n + (n & 1);
        }
        if (fmt == null || data < 0) throw new IOException("the album file is damaged");
        int f = (int) le(fmt, 0, 2); if (f == 0xFFFE && fmt.length >= 26) f = (int) le(fmt, 24, 2);
        if (f != 1 && f != 3 && f != 6 && f != 7) throw new Unsupported("this kind of WAV can't be split without losing quality");
        int block = (int) le(fmt, 12, 2); double rate = le(fmt, 4, 4);
        long[] r = range(start, end, rate, dlen / block); long len = (r[1] - r[0]) * block;
        if (len > 0xF0000000L) throw new IOException("the song is too long for a WAV file");
        Buf info = new Buf().add("INFO");
        String[][] m = { { "INAM", t.title }, { "IART", t.artist }, { "IPRD", t.album }, { "ITRK", t.track }, { "ICRD", t.year }, { "IGNR", t.genre } };
        for (String[] x : m) if (has(x[1])) { byte[] s = (x[1] + "\0").getBytes(StandardCharsets.UTF_8); info.add(x[0]).le(s.length, 4).add(s); if ((s.length & 1) == 1) info.write(0); }
        byte[] li = info.toByteArray(), id = id3(tag, t);
        long total = 4 + 8 + fmt.length + (fmt.length & 1) + 8 + len + (len & 1) + 8 + li.length + 8 + id.length + (id.length & 1);
        for (byte[] k : keep) total += k.length;
        o.put("RIFF"); o.put(new Buf().le(total, 4).toByteArray()); o.put("WAVE");
        o.put("fmt "); o.put(new Buf().le(fmt.length, 4).add(fmt).toByteArray()); if ((fmt.length & 1) == 1) o.put(new byte[1]);
        for (byte[] k : keep) o.put(k);
        o.put("data"); o.put(new Buf().le(len, 4).toByteArray()); o.copy(in, data + r[0] * block, len); if ((len & 1) == 1) o.put(new byte[1]);
        o.put("LIST"); o.put(new Buf().le(li.length, 4).add(li).toByteArray());
        o.put("id3 "); o.put(new Buf().le(id.length, 4).add(id).toByteArray()); if ((id.length & 1) == 1) o.put(new byte[1]);
    }
    static void aiff(In in, Out o, long p, double start, double end, Tags t) throws IOException {
        String kind = in.str(p + 8, 4); byte[] comm = null, tag = null, fver = null; long data = -1, dlen = 0, q = p + 12;
        while (q + 8 <= in.size) {
            String id = in.str(q, 4); long n = in.be(q + 4, 4);
            if (id.equals("COMM")) comm = in.bytes(q + 8, (int) n);
            else if (id.equals("FVER")) fver = in.bytes(q, (int) (8 + n));
            else if (id.equals("SSND")) { n = Math.min(n, in.size - q - 8); long off = in.be(q + 8, 4); data = q + 16 + off; dlen = n - 8 - off; }
            else if (id.equals("ID3 ")) tag = id3At(in, q + 8);
            q += 8 + n + (n & 1);
        }
        if (comm == null || data < 0) throw new IOException("the album file is damaged");
        String c = kind.equals("AIFC") ? new String(comm, 18, 4, StandardCharsets.ISO_8859_1) : "NONE";
        if (!"NONE sowt twos fl32 FL32 fl64 FL64 in24 in32 raw ".contains(c)) throw new Unsupported("this kind of AIFF can't be split without losing quality");
        int block = (int) (be(comm, 0, 2) * ((be(comm, 6, 2) + 7) / 8));
        int ex = (int) be(comm, 8, 2) & 0x7FFF; double rate = (be(comm, 10, 8) >>> 1) * Math.pow(2, ex - 16383 - 62);
        long[] r = range(start, end, rate, Math.min(be(comm, 2, 4), dlen / block)); long len = (r[1] - r[0]) * block;
        byte[] n4 = new Buf().be(r[1] - r[0], 4).toByteArray(); System.arraycopy(n4, 0, comm, 2, 4);
        byte[] id = id3(tag, t);
        long total = 4 + (fver == null ? 0 : fver.length) + 8 + comm.length + (comm.length & 1) + 16 + len + (len & 1) + 8 + id.length + (id.length & 1);
        o.put("FORM"); o.put(new Buf().be(total, 4).toByteArray()); o.put(kind); if (fver != null) o.put(fver);
        o.put("COMM"); o.put(new Buf().be(comm.length, 4).add(comm).toByteArray()); if ((comm.length & 1) == 1) o.put(new byte[1]);
        o.put("SSND"); o.put(new Buf().be(8 + len, 4).be(0, 8).toByteArray()); o.copy(in, data + r[0] * block, len); if ((len & 1) == 1) o.put(new byte[1]);
        o.put("ID3 "); o.put(new Buf().be(id.length, 4).add(id).toByteArray()); if ((id.length & 1) == 1) o.put(new byte[1]);
    }

    // ================================================== FLAC ==================================================
    static final class Flac {
        static final int[] C8 = new int[256], C16 = new int[256];
        static {
            for (int i = 0; i < 256; i++) {
                int a = i, b = i << 8;
                for (int k = 0; k < 8; k++) { a = (a & 0x80) != 0 ? (a << 1) ^ 7 : a << 1; b = (b & 0x8000) != 0 ? (b << 1) ^ 0x8005 : b << 1; }
                C8[i] = a & 255; C16[i] = b & 0xFFFF;
            }
        }
        static int crc8(byte[] b, int p, int e) { int c = 0; for (; p < e; p++) c = C8[c ^ (b[p] & 255)]; return c; }
        static int crc16(byte[] b, int p, int e) { int c = 0; for (; p < e; p++) c = (c << 8 & 0xFFFF) ^ C16[(c >> 8) ^ (b[p] & 255)]; return c; }

        final In in; final Out o;
        int rate, chans, bps, minB, maxB, maxF; long total, first;
        // the frame read last
        int fBlock, fHead, fCh, fLen, fIdx, rcode, scode;   // rcode, scode: how the album's frames give their rate and depth
        long fSample; final long[][] s = new long[8][];
        // bit reader
        private byte[] b; private int bp, bend, cacheN; private long cache;

        Flac(In in, Out o) { this.in = in; this.o = o; }

        void cut(long p, double start, double end, Tags t) throws Exception {
            byte[] si = null, com = null; List<byte[]> pics = new ArrayList<>();
            p += 4;
            for (boolean last = false; !last; ) {
                int h = in.u8(p), n = (int) in.be(p + 1, 3); last = (h & 128) != 0;
                if ((h & 127) == 0) si = in.bytes(p + 4, n); else if ((h & 127) == 4) com = in.bytes(p + 4, n); else if ((h & 127) == 6) pics.add(in.bytes(p + 4, n));
                p += 4 + n;
            }
            if (si == null) throw new IOException("the album file is damaged");
            first = p;
            minB = (int) be(si, 0, 2); maxB = (int) be(si, 2, 2); maxF = (int) be(si, 7, 3);
            long v = be(si, 10, 8); rate = (int) (v >>> 44); chans = (int) (v >>> 41 & 7) + 1; bps = (int) (v >>> 36 & 31) + 1; total = v & 0xFFFFFFFFFL;
            for (int c = 0; c < chans; c++) s[c] = new long[65536];
            long[] r = range(start, end, rate, total); long a = r[0], e = r[1] > 0 ? r[1] : Long.MAX_VALUE;

            // header blocks; the numbers in the first one are filled in at the end
            if (t.ownCover && t.cover != null) { List<byte[]> k = new ArrayList<>(); for (byte[] x : pics) if (be(x, 0, 4) != 3) k.add(x); pics = k; pics.add(0, flacPicture(t.cover)); }
            else if (pics.isEmpty() && t.cover != null) pics.add(flacPicture(t.cover));
            o.put("fLaC"); block(0, si, false); block(4, comments(com, t, false), false);
            for (byte[] x : pics) block(6, x, false);
            block(1, new byte[2048], true);

            // nearest frame at or before the first sample
            long lo = first, hi = in.size;
            while (hi - lo > 1 << 17) {
                long mid = lo + (hi - lo) / 2, f = find(mid, hi);
                if (f >= 0 && fSample <= a) lo = f; else hi = mid;
            }
            MessageDigest md = MessageDigest.getInstance("MD5");
            byte[] pcm = new byte[65536 * chans * ((bps + 7) / 8)];
            long q = lo, done = 0; int lowB = 65535, highB = 0, prevB = 0, lowF = Integer.MAX_VALUE, highF = 0;
            long[][] hold = null; int holdN = 0;      // the start of the song, when it is too short for a frame of its own
            while (q < in.size && done < e - a) {
                if (!read(q)) {
                    if (total == 0 || in.size - q < 256) break;          // tags after the sound
                    throw new IOException("the album file is damaged at this song");
                }
                q += fLen;
                long f0 = fSample, f1 = f0 + fBlock;
                if (f1 <= a) continue;
                if (f0 > a + done + holdN) throw new IOException("the album file has a gap at this song");
                int x = (int) Math.max(0, a - f0), y = (int) Math.min(fBlock, e - f0);
                md5(md, pcm, x, y);
                byte[] fr; int n = y - x;
                if (holdN > 0) {
                    for (int c = 0; c < chans; c++) { long[] j = new long[holdN + n]; System.arraycopy(hold[c], 0, j, 0, holdN); System.arraycopy(s[c], x, j, holdN, n); hold[c] = j; }
                    n += holdN; holdN = 0; fr = raw(hold, 0, n, done);
                } else if (n < 16 && f0 + y < e && done == 0) {
                    hold = new long[chans][]; for (int c = 0; c < chans; c++) hold[c] = Arrays.copyOfRange(s[c], x, y); holdN = n; continue;
                } else fr = n == fBlock ? renumber(done) : raw(s, x, y, done);
                o.put(fr); done += n;
                if (prevB > 0) lowB = Math.min(lowB, prevB); prevB = n; highB = Math.max(highB, n); lowF = Math.min(lowF, fr.length); highF = Math.max(highF, fr.length);
            }
            if (holdN > 0) { byte[] fr = raw(hold, 0, holdN, done); o.put(fr); done += holdN; prevB = highB = holdN; lowF = highF = fr.length; }
            if (done == 0 || (e != Long.MAX_VALUE && done != e - a)) throw new IOException("the album file ends before this song does");
            if (lowB == 65535) lowB = prevB;
            Buf n = new Buf().be(Math.max(16, lowB), 2).be(Math.max(16, highB), 2).be(lowF, 3).be(highF, 3).be((long) rate << 44 | (long) (chans - 1) << 41 | (long) (bps - 1) << 36 | done, 8).add(md.digest());
            o.patch(8, n.toByteArray());
        }
        private void block(int type, byte[] x, boolean last) throws IOException { o.put(new Buf().be(type | (last ? 128 : 0), 1).be(x.length, 3).toByteArray()); o.put(x); }

        /** First whole frame that starts at or after p (its checksum has to be right), or -1. */
        private long find(long p, long hi) throws IOException {
            for (; p < hi; p++) { if (in.u8(p) != 0xFF) continue; if (p + 1 < in.size && (in.u8(p + 1) & 0xFE) == 0xF8 && read(p)) return p; }
            return -1;
        }
        private int[] head(int i) {     // { blocksize, channels code, bits, header length } or null; sets fSample
            byte[] b = in.w; int lim = in.n;
            if (i + 16 > lim && i + 6 > lim) return null;
            if ((b[i] & 255) != 0xFF || (b[i + 1] & 0xFE) != 0xF8) return null;
            boolean var = (b[i + 1] & 1) != 0; int bc = b[i + 2] >> 4 & 15, rc = b[i + 2] & 15, cc = b[i + 3] >> 4 & 15, sc = b[i + 3] >> 1 & 7;
            if (bc == 0 || rc == 15 || cc > 10 || sc == 3 || (b[i + 3] & 1) != 0) return null;
            int p = i + 4, x = b[p++] & 255, more = x < 0x80 ? 0 : x < 0xC0 ? -1 : x < 0xE0 ? 1 : x < 0xF0 ? 2 : x < 0xF8 ? 3 : x < 0xFC ? 4 : x < 0xFE ? 5 : x == 0xFE ? 6 : -1;
            if (more < 0 || p + more + 5 > lim) return null;
            long num = more == 0 ? x : more == 6 ? 0 : x & (0x3F >> more);
            for (int k = 0; k < more; k++) { int y = b[p++] & 255; if ((y & 0xC0) != 0x80) return null; num = num << 6 | (y & 63); }
            int n = bc == 1 ? 192 : bc <= 5 ? 576 << (bc - 2) : bc == 6 ? (b[p++] & 255) + 1 : bc == 7 ? ((b[p] & 255) << 8 | (b[p + 1] & 255)) + 1 : 256 << (bc - 8);
            if (bc == 7) p += 2;
            if (rc == 12) p++; else if (rc == 13 || rc == 14) p += 2;
            if (p >= lim || crc8(b, i, p) != (b[p] & 255)) return null;
            int bits = sc == 0 ? bps : new int[]{ 0, 8, 12, 0, 16, 20, 24, 32 }[sc], ch = cc < 8 ? cc + 1 : 2;
            if (bits != bps || ch != chans || n > Math.max(maxB, 16)) return null;
            fSample = var ? num : num * (minB == maxB ? maxB : minB);
            return new int[]{ n, cc, bits, p + 1 - i };
        }
        /** Decodes the frame at p into s and checks it. */
        private boolean read(long p) throws IOException {
            int want = Math.max(maxF, 0) + 64; if (maxF == 0) want = (maxB * chans * (bps + 1) / 8) + 4096;
            for (int tries = 0; tries < 2; tries++) {
                int i = in.need(p, want); int[] h = head(i); if (h == null) return false;
                b = in.w; bp = i + h[3]; bend = in.n; cache = 0; cacheN = 0;
                try {
                    for (int c = 0; c < chans; c++) sub(s[c], h[0], h[2] + ((h[1] == 8 && c == 1) || (h[1] == 9 && c == 0) || (h[1] == 10 && c == 1) ? 1 : 0));
                    int e = bp - cacheN / 8;
                    if (e + 2 > in.n || crc16(b, i, e) != ((b[e] & 255) << 8 | (b[e + 1] & 255))) return false;
                    long[] l = s[0], r = s[1];
                    if (h[1] == 8) for (int k = 0; k < h[0]; k++) r[k] = l[k] - r[k];
                    else if (h[1] == 9) for (int k = 0; k < h[0]; k++) l[k] += r[k];
                    else if (h[1] == 10) for (int k = 0; k < h[0]; k++) { long side = r[k], m = l[k] << 1 | (side & 1); l[k] = (m + side) >> 1; r[k] = (m - side) >> 1; }
                    fBlock = h[0]; fCh = h[1]; fHead = h[3]; fLen = e + 2 - i; fIdx = i; rcode = b[i + 2] & 15; if (rcode > 11) rcode = 0; scode = b[i + 3] & 14;
                    return true;
                } catch (ArrayIndexOutOfBoundsException x) { want = (maxB * chans * (bps + 1) / 8) * 2 + 65536; if (p + in.n >= in.size && tries == 1) return false; }
                catch (IOException x) { return false; }
            }
            return false;
        }
        private long bits(int n) {
            if (n == 0) return 0;
            if (n > 32) { long h = bits(n - 32); return h << 32 | bits(32); }
            while (cacheN < n) { if (bp >= bend) throw new ArrayIndexOutOfBoundsException(); cache = cache << 8 | (b[bp++] & 255); cacheN += 8; }
            cacheN -= n; return cache >>> cacheN & ((1L << n) - 1);
        }
        private long sbits(int n) { return n == 0 ? 0 : bits(n) << (64 - n) >> (64 - n); }
        private int unary() {
            int n = 0;
            for (;;) {
                if (cacheN == 0) { if (bp >= bend) throw new ArrayIndexOutOfBoundsException(); cache = b[bp++] & 255; cacheN = 8; }
                long m = cache & ((1L << cacheN) - 1);
                if (m == 0) { n += cacheN; cacheN = 0; continue; }
                int lead = Long.numberOfLeadingZeros(m) - (64 - cacheN);
                cacheN -= lead + 1; return n + lead;
            }
        }
        private void sub(long[] x, int n, int bits) throws IOException {
            if (bits(1) != 0) throw new IOException();
            int type = (int) bits(6), waste = 0;
            if (bits(1) != 0) waste = unary() + 1;
            bits -= waste; if (bits <= 0) throw new IOException();
            if (type == 0) Arrays.fill(x, 0, n, sbits(bits));
            else if (type == 1) for (int i = 0; i < n; i++) x[i] = sbits(bits);
            else if (type >= 8 && type <= 12) {
                int k = type - 8; if (k > n) throw new IOException(); for (int i = 0; i < k; i++) x[i] = sbits(bits);
                rest(x, n, k);
                for (int i = k; i < n; i++) x[i] += k == 0 ? 0 : k == 1 ? x[i - 1] : k == 2 ? 2 * x[i - 1] - x[i - 2] : k == 3 ? 3 * x[i - 1] - 3 * x[i - 2] + x[i - 3] : 4 * x[i - 1] - 6 * x[i - 2] + 4 * x[i - 3] - x[i - 4];
            } else if (type >= 32) {
                int k = type - 31; if (k > n) throw new IOException(); for (int i = 0; i < k; i++) x[i] = sbits(bits);
                int prec = (int) bits(4) + 1, shift = (int) sbits(5); if (prec == 16 || shift < 0) throw new IOException();
                long[] c = new long[k]; for (int i = 0; i < k; i++) c[i] = sbits(prec);
                rest(x, n, k);
                for (int i = k; i < n; i++) { long v = 0; for (int j = 0; j < k; j++) v += c[j] * x[i - 1 - j]; x[i] += v >> shift; }
            } else throw new IOException();
            if (waste > 0) for (int i = 0; i < n; i++) x[i] <<= waste;
        }
        private void rest(long[] x, int n, int k) throws IOException {
            int m = (int) bits(2); if (m > 1) throw new IOException();
            int pb = m == 0 ? 4 : 5, esc = m == 0 ? 15 : 31, parts = 1 << (int) bits(4), i = k;
            if (n % parts != 0 || n / parts < k) throw new IOException();
            for (int p = 0; p < parts; p++) {
                int r = (int) bits(pb), stop = (p + 1) * (n / parts);
                if (r == esc) { int w = (int) bits(5); for (; i < stop; i++) x[i] = sbits(w); }
                else for (; i < stop; i++) { long v = (long) unary() << r | bits(r); x[i] = (v >>> 1) ^ -(v & 1); }
            }
        }
        private void md5(MessageDigest md, byte[] out, int x, int y) {
            int w = (bps + 7) / 8, p = 0;
            for (int i = x; i < y; i++) for (int c = 0; c < chans; c++) { long v = s[c][i]; for (int k = 0; k < w; k++) { out[p++] = (byte) v; v >>= 8; } }
            md.update(out, 0, p);
        }
        private static void number(Buf f, long v) {
            if (v < 0x80) { f.write((int) v); return; }
            int more = v < 0x800 ? 1 : v < 0x10000 ? 2 : v < 0x200000 ? 3 : v < 0x4000000 ? 4 : v < 0x80000000L ? 5 : 6;
            f.write((int) ((0xFF00 >> (more + 1) & 255) | (more == 6 ? 0 : v >>> (6 * more))));
            for (int k = more - 1; k >= 0; k--) f.write((int) (0x80 | (v >>> (6 * k) & 63)));
        }
        /** The frame as it is, with its place in the new file (frames of different sizes are numbered by sample). */
        private byte[] renumber(long at) {
            byte[] b = in.w; int i = fIdx, p = i + 4 + Math.max(1, lead(b[i + 4] & 255));
            Buf f = new Buf(); f.write(0xFF); f.write(0xF9); f.write(b, i + 2, 2); number(f, at); f.write(b, p, i + fHead - 1 - p);
            byte[] h = f.toByteArray(); f.write(crc8(h, 0, h.length)); f.write(b, i + fHead, fLen - fHead - 2);
            byte[] all = f.toByteArray(); f.be(crc16(all, 0, all.length), 2); return f.toByteArray();
        }
        private static int lead(int x) { int n = 0; while ((x & 0x80 >> n) != 0) n++; return n; }
        /** Samples x to y stored as they are. */
        private byte[] raw(long[][] s, int x, int y, long at) {
            int n = y - x; Buf f = new Buf(); f.write(0xFF); f.write(0xF9); f.write(0x70 | rcode); f.write(chans - 1 << 4 | scode); number(f, at); f.be(n - 1, 2);
            byte[] h = f.toByteArray(); f.write(crc8(h, 0, h.length));
            long acc = 0; int k = 0;
            for (int c = 0; c < chans; c++) {
                acc = acc << 8 | 2; k += 8;
                for (int i = x; i < y; i++) { while (k >= 8) { k -= 8; f.write((int) (acc >>> k)); } acc = acc << bps | (s[c][i] & ((1L << bps) - 1)); k += bps; }
                while (k >= 8) { k -= 8; f.write((int) (acc >>> k)); }
            }
            if (k > 0) f.write((int) (acc << (8 - k)));
            byte[] all = f.toByteArray(); f.be(crc16(all, 0, all.length), 2); return f.toByteArray();
        }
    }

    // ================================================== MP3 ==================================================
    static final class Mp3 {
        static final int[][] KB = { { 0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320 }, { 0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160 } };
        static final int[] SR = { 44100, 48000, 32000 };
        final In in; final Out o;
        Mp3(In in, Out o) { this.in = in; this.o = o; }

        static int header(In in, long p) throws IOException {
            if (p + 4 > in.size) return 0;
            int i = in.need(p, 4), h = (int) be(in.w, i, 4), v = h >> 19 & 3;
            return (h & 0xFFE00000) == 0xFFE00000 && v != 1 && (h >> 17 & 3) == 1 && (h >> 12 & 15) != 0 && (h >> 12 & 15) != 15 && (h >> 10 & 3) != 3 ? h : 0;
        }
        static boolean v1(int h) { return (h >> 19 & 3) == 3; }
        static int rate(int h) { int v = h >> 19 & 3; return SR[h >> 10 & 3] >> (v == 3 ? 0 : v == 2 ? 1 : 2); }
        static int size(int h) { return (v1(h) ? 144000 : 72000) * KB[v1(h) ? 0 : 1][h >> 12 & 15] / rate(h) + (h >> 9 & 1); }
        static int side(int h) { boolean mono = (h >> 6 & 3) == 3; return v1(h) ? (mono ? 17 : 32) : (mono ? 9 : 17); }
        static boolean same(int a, int b) { return ((a ^ b) & 0xFFFE0C00) == 0 && ((a >> 6 & 3) == 3) == ((b >> 6 & 3) == 3); }

        void cut(long p, double start, double end, Tags t) throws IOException {
            byte[] tag = id3At(in, 0);
            int h0 = 0; long lim = Math.min(in.size, p + (1 << 20));
            for (; p < lim; p++) { int h = header(in, p); if (h != 0) { int n = header(in, p + size(h)); if (n != 0 && same(h, n)) { h0 = h; break; } } }
            if (h0 == 0) throw new Unsupported("this kind of album file can't be split without losing quality");
            int spf = v1(h0) ? 1152 : 576, sr = rate(h0);
            // the info frame in front says how many samples the encoder added
            long origin = 0, valid = 0; String enc = "LAME3.100"; long x = p + 4 + ((h0 >> 16 & 1) == 0 ? 2 : 0) + side(h0); String id = in.str(p + 4 + side(h0), 4);
            if (!id.equals("Xing") && !id.equals("Info")) id = in.str(x, 4); else x = p + 4 + side(h0);
            if (id.equals("Xing") || id.equals("Info")) {
                int fl = (int) in.be(x + 4, 4); long q = x + 8, frames = 0; if ((fl & 1) != 0) { frames = in.be(q, 4); q += 4; } if ((fl & 2) != 0) q += 4; if ((fl & 4) != 0) q += 100; if ((fl & 8) != 0) q += 4;
                if (q + 24 < p + size(h0)) {
                    int d = (int) in.be(q + 21, 3); String e = in.str(q, 9);
                    if (d != 0 && e.charAt(0) >= ' ') { enc = e; origin = (d >> 12) + 529; if (frames > 0) valid = frames * spf - (d >> 12) - (d & 4095); }
                }
                p += size(h0);
            } else if (in.str(p + 36, 4).equals("VBRI")) p += size(h0);

            // where every frame starts
            long[] at = new long[1 << 14]; int n = 0; double stop = end > start ? end * sr + origin : Double.MAX_VALUE;
            while (p + 4 <= in.size) {
                int h = header(in, p);
                if (h == 0 || !same(h, h0)) {
                    long g = p + 1, e = Math.min(in.size - 4, p + 65536); while (g < e && !((h = header(in, g)) != 0 && same(h, h0) && (g + size(h) + 4 > in.size || header(in, g + size(h)) != 0))) g++;
                    if (g >= e) break; p = g; continue;
                }
                if (p + size(h) > in.size) break;
                if (n == at.length) at = Arrays.copyOf(at, n * 2); at[n++] = p; p += size(h);
            }
            if (valid <= 0) valid = n * (long) spf - origin;
            long[] r = range(start, end, sr, valid); long R = origin + r[0], len = r[1] - r[0];
            int f0 = (int) Math.max(0, R / spf - (spf == 1152 ? 1 : 2)), f1 = (int) Math.min(n - 1, (R + len - 1) / spf);
            if (f0 > f1) throw new IOException("the song is not in the album file");

            // Sound data of the frames before the first one that it still uses, carried by one silent frame
            int back = v1(h0) ? 511 : 255, have = 0; byte[] res = new byte[back];
            for (int k = f0 - 1; k >= 0 && have < back; k--) {
                int h = header(in, at[k]), off = 4 + ((h >> 16 & 1) == 0 ? 2 : 0) + side(h), m = Math.min(size(h) - off, back - have);
                if (m <= 0) continue;
                System.arraycopy(in.bytes(at[k] + size(h) - m, m), 0, res, back - have - m, m); have += m;
            }
            int hf = header(in, at[f0]); byte[] carrier = blank(hf, 4 + side(hf) + back); System.arraycopy(res, 0, carrier, carrier.length - back, back);
            int count = f1 - f0 + 2; long R2 = R - (long) f0 * spf + spf; int delay = (int) (R2 - 529), pad = (int) ((long) count * spf - R2 - len + 529);
            if (pad > 4095) pad = 4095; if (pad < 0) pad = 0;

            byte[] info = blank(hf, 4 + side(hf) + 156); long bytes = info.length + carrier.length + at[f1] + size(header(in, at[f1])) - at[f0];
            Buf b = new Buf().add("Xing").be(15, 4).be(count, 4).be(bytes, 4);
            for (int k = 0; k < 100; k++) { int f = f0 + (int) ((long) k * (count - 1) / 100); b.write(k == 0 ? 0 : (int) Math.min(255, 256 * (at[f] - at[f0] + info.length + carrier.length) / bytes)); }
            b.be(0, 4).add(enc).be(0, 12).be(delay << 12 | pad, 3).be(0, 4).be(bytes, 4).be(0, 2);
            System.arraycopy(b.toByteArray(), 0, info, 4 + side(hf), b.size());
            int crc = 0, ce = 4 + side(hf) + b.size(); for (int k = 0; k < ce; k++) { crc ^= info[k] & 255; for (int j = 0; j < 8; j++) crc = (crc & 1) != 0 ? crc >> 1 ^ 0xA001 : crc >> 1; }
            info[ce] = (byte) (crc >> 8); info[ce + 1] = (byte) crc;

            o.put(id3(tag, t)); o.put(info); o.put(carrier);
            for (int k = f0; k <= f1; k++) o.copy(in, at[k], size(header(in, at[k])));
        }
        /** A silent frame like h with room for at least this many bytes. */
        private static byte[] blank(int h, int room) throws IOException {
            h = (h | 0x10000) & ~0x230;                      // no checksum, no padding, plain channels
            for (int k = 1; k < 15; k++) { int g = (h & ~0xF000) | k << 12; if (size(g) >= room) { byte[] b = new byte[size(g)]; for (int i = 0; i < 4; i++) b[i] = (byte) (g >>> (24 - 8 * i)); return b; } }
            throw new Unsupported("this kind of MP3 can't be split without losing quality");
        }
    }

    // ================================================== M4A (ALAC, AAC) ==================================================
    static final class Mp4 {
        final In in; final Out o; byte[] m;
        Mp4(In in, Out o) { this.in = in; this.o = o; }
        static final class Box { String t; int s, d, e; }
        private List<Box> kids(int p, int e) {
            List<Box> l = new ArrayList<>();
            while (p + 8 <= e) { Box b = new Box(); long n = be(m, p, 4); b.t = new String(m, p + 4, 4, StandardCharsets.ISO_8859_1); b.s = p; b.d = p + 8; if (n == 1) { n = be(m, p + 8, 8); b.d += 8; } if (n == 0) n = e - p; if (n < 8 || p + n > e) break; b.e = (int) (p + n); l.add(b); p = b.e; }
            return l;
        }
        private Box kid(Box b, String... path) { for (String t : path) { Box f = null; if (b != null) for (Box k : kids(b.d, b.e)) if (k.t.equals(t)) { f = k; break; } b = f; } return b; }
        private byte[] raw(Box b) { return Arrays.copyOfRange(m, b.s, b.e); }
        static byte[] box(String t, byte[]... in) { int n = 8; for (byte[] x : in) if (x != null) n += x.length; Buf b = new Buf().be(n, 4).add(t); for (byte[] x : in) if (x != null) b.add(x); return b.toByteArray(); }

        void cut(long p, double start, double end, Tags t) throws IOException {
            byte[] ftyp = null; long q = p;
            while (q + 8 <= in.size) {
                long n = in.be(q, 4); String ty = in.str(q + 4, 4); if (n == 1) n = in.be(q + 8, 8); if (n == 0) n = in.size - q; if (n < 8) break;
                if (ty.equals("ftyp")) ftyp = in.bytes(q, (int) n); if (ty.equals("moov")) m = in.bytes(q, (int) n);
                q += n;
            }
            if (m == null) throw new IOException("the album file is damaged");
            Box moov = kids(0, m.length).get(0), trak = null;
            for (Box k : kids(moov.d, moov.e)) if (k.t.equals("trak")) { Box h = kid(k, "mdia", "hdlr"); if (h != null && new String(m, h.d + 8, 4, StandardCharsets.ISO_8859_1).equals("soun")) { trak = k; break; } }
            Box st = kid(trak, "mdia", "minf", "stbl"), stsd = kid(st, "stsd"), stts = kid(st, "stts"), stsc = kid(st, "stsc"), stsz = kid(st, "stsz"), stco = kid(st, "stco"), co64 = kid(st, "co64"), mdhd = kid(trak, "mdia", "mdhd");
            if (stsd == null || stts == null || stsc == null || stsz == null || (stco == null && co64 == null) || mdhd == null) throw new Unsupported("this kind of M4A can't be split without losing quality");
            int n = (int) be(m, stsz.d + 8, 4), fixed = (int) be(m, stsz.d + 4, 4); if (n == 0) throw new Unsupported("this kind of M4A can't be split without losing quality");
            long scale = be(m, mdhd.d + (m[mdhd.d] == 1 ? 20 : 12), 4); String codec = new String(m, stsd.d + 12, 4, StandardCharsets.ISO_8859_1);
            int[] size = new int[n]; long[] dts = new long[n + 1], pos = new long[n];
            for (int i = 0; i < n; i++) size[i] = fixed != 0 ? fixed : (int) be(m, stsz.d + 12 + 4 * i, 4);
            for (int i = 0, e = 0, c = (int) be(m, stts.d + 4, 4); e < c; e++) { long k = be(m, stts.d + 8 + 8 * e, 4), d = be(m, stts.d + 12 + 8 * e, 4); for (; k > 0 && i < n; k--, i++) dts[i + 1] = dts[i] + d; }
            Box co = stco != null ? stco : co64; int w = stco != null ? 4 : 8, chunks = (int) be(m, co.d + 4, 4), sc = (int) be(m, stsc.d + 4, 4);
            for (int c = 0, e = 0, i = 0; c < chunks && i < n; c++) {
                while (e + 1 < sc && be(m, stsc.d + 8 + 12 * (e + 1), 4) <= c + 1) e++;
                long a = be(m, co.d + 8 + w * c, w); for (long k = be(m, stsc.d + 12 + 12 * e, 4); k > 0 && i < n; k--, i++) { pos[i] = a; a += size[i]; }
            }
            // Where the sound really starts: the edit list, or iTunes' own note
            long skip = 0, valid = dts[n]; Box elst = kid(trak, "edts", "elst"), ilst = kid(moov, "udta"); 
            Box meta = kid(ilst, "meta"); ilst = null; if (meta != null) { int d = new String(m, meta.d + 4, 4, StandardCharsets.ISO_8859_1).equals("hdlr") ? 0 : 4; for (Box k : kids(meta.d + d, meta.e)) if (k.t.equals("ilst")) ilst = k; }
            if (elst != null) { boolean v1 = m[elst.d] == 1; int c = (int) be(m, elst.d + 4, 4), z = v1 ? 20 : 12; for (int e = 0; e < c; e++) { long mt = v1 ? be(m, elst.d + 8 + z * e + 8, 8) : (int) be(m, elst.d + 8 + z * e + 4, 4); if (mt >= 0) { skip = mt; break; } } }
            valid -= skip;
            if (skip == 0 && ilst != null) for (Box k : kids(ilst.d, ilst.e)) if (k.t.equals("----")) {
                String s = new String(m, k.s, k.e - k.s, StandardCharsets.ISO_8859_1); int g = s.indexOf(" 00000000 ");
                if (s.contains("iTunSMPB") && g > 0) { String[] f = s.substring(g).trim().split("\\s+"); try { skip = Long.parseLong(f[1], 16); valid = Long.parseLong(f[3], 16); if (skip + valid > dts[n]) valid = dts[n] - skip; } catch (RuntimeException ignored) { } }
            }
            long[] r = range(start, end, scale, valid); long A = skip + r[0], E = A + r[1] - r[0];
            int i0 = 0, i1 = n - 1; while (i0 + 1 < n && dts[i0 + 1] <= A) i0++; while (i1 > i0 && dts[i1] >= E) i1--;
            if (!codec.equals("alac")) i0 = Math.max(0, i0 - 3);        // AAC sound is made from a packet and the ones before it
            int cnt = i1 - i0 + 1; long lead = A - dts[i0], len = E - A, dur = dts[i1 + 1] - dts[i0], bytes = 0; for (int i = i0; i <= i1; i++) bytes += size[i];

            Buf tt = new Buf(), sz = new Buf(); int runs = 0;
            for (int i = i0; i <= i1; ) { long d = dts[i + 1] - dts[i]; int j = i; while (j <= i1 && dts[j + 1] - dts[j] == d) j++; tt.be(j - i, 4).be(d, 4); runs++; i = j; }
            for (int i = i0; i <= i1; i++) sz.be(size[i], 4);
            final int per = 16; int nc = (cnt + per - 1) / per; Buf sch = new Buf().be(0, 4).be(cnt % per == 0 ? 1 : cnt < per ? 1 : 2, 4).be(1, 4).be(Math.min(per, cnt), 4).be(1, 4); if (cnt % per != 0 && cnt > per) sch.be(nc, 4).be(cnt % per, 4).be(1, 4);
            byte[] mh = new Buf().be(0, 12).be(scale, 4).be(len, 4).be(0x10000, 4).be(0x100, 2).be(0, 10).be(0x10000, 4).be(0, 12).be(0x10000, 4).be(0, 12).be(0x40000000, 4).be(0, 24).be(2, 4).toByteArray();
            byte[] tk = new Buf().be(7, 4).be(0, 8).be(1, 4).be(0, 4).be(len, 4).be(0, 8).be(0, 4).be(0x100, 2).be(0, 2).be(0x10000, 4).be(0, 12).be(0x10000, 4).be(0, 12).be(0x40000000, 4).be(0, 8).toByteArray();
            byte[] md = new Buf().be(0, 12).be(scale, 4).be(dur, 4).be(be(m, mdhd.d + (m[mdhd.d] == 1 ? 32 : 20), 2), 2).be(0, 2).toByteArray();
            Box hd = kid(trak, "mdia", "hdlr"), mi = kid(trak, "mdia", "minf"), sm = kid(mi, "smhd"), di = kid(mi, "dinf"); byte[] udta = box("udta", meta(ilst, t)), mv = null;
            if (ftyp == null) ftyp = box("ftyp", new Buf().add("M4A ").be(0, 4).add("M4A mp42isom").toByteArray());
            long base = 0;
            for (int pass = 0; pass < 2; pass++) {               // the second time round the length of the header is known
                Buf cc = new Buf().be(0, 4).be(nc, 4); long a = base; for (int c = 0, i = i0; c < nc; c++) { cc.be(a, 4); for (int k = 0; k < per && i <= i1; k++, i++) a += size[i]; }
                byte[] stbl = box("stbl", raw(stsd), box("stts", new Buf().be(0, 4).be(runs, 4).add(tt.toByteArray()).toByteArray()), box("stsc", sch.toByteArray()), box("stsz", new Buf().be(0, 8).be(cnt, 4).add(sz.toByteArray()).toByteArray()), box("stco", cc.toByteArray()));
                mv = box("moov", box("mvhd", mh), box("trak", box("tkhd", tk), box("edts", box("elst", new Buf().be(0, 4).be(1, 4).be(len, 4).be(lead, 4).be(0x10000, 4).toByteArray())),
                    box("mdia", box("mdhd", md), raw(hd), box("minf", sm != null ? raw(sm) : box("smhd", new byte[8]), di != null ? raw(di) : box("dinf", box("dref", new Buf().be(0, 4).be(1, 4).be(12, 4).add("url ").be(1, 4).toByteArray())), stbl))), udta);
                base = ftyp.length + mv.length + 8;
            }
            if (base + bytes > 0xFFFFFFFFL) throw new IOException("the song is too long for an M4A file");
            o.put(ftyp); o.put(mv); o.put(new Buf().be(8 + bytes, 4).add("mdat").toByteArray());
            for (int i = i0; i <= i1; i++) o.copy(in, pos[i], size[i]);
        }
        private byte[] meta(Box ilst, Tags t) {
            Buf l = new Buf(); String fileArtist = "", fileAA = ""; List<byte[]> keep = new ArrayList<>(); boolean pic = false, day = false;
            if (ilst != null) for (Box k : kids(ilst.d, ilst.e)) {
                Box d = kid(k, "data"); String v = d != null && d.e - d.d > 8 ? new String(m, d.d + 8, d.e - d.d - 8, StandardCharsets.UTF_8) : "";
                if (k.t.equals("\u00a9ART")) fileArtist = v;
                if (k.t.equals("aART")) { fileAA = v; continue; }
                if (k.t.equals("covr")) { if (t.ownCover && t.cover != null) continue; pic = true; }
                if (k.t.equals("----")) { Box nm = kid(k, "name"); if (nm != null && perSong(new String(m, nm.d + 4, nm.e - nm.d - 4, StandardCharsets.UTF_8))) continue; }
                if (k.t.equals("\u00a9day")) { if (has(t.year) && !v.startsWith(t.year)) continue; day = true; }
                if (k.t.equals("\u00a9nam") || k.t.equals("\u00a9ART") || k.t.equals("trkn") || k.t.equals("\u00a9lyr") || (k.t.equals("\u00a9alb") && has(t.album)) || ((k.t.equals("\u00a9gen") || k.t.equals("gnre")) && has(t.genre)) || (k.t.equals("\u00a9wrt") && has(t.composer)) || (k.t.equals("disk") && has(t.disc))) continue;
                keep.add(raw(k));
            }
            String[][] mine = { { "\u00a9nam", t.title }, { "\u00a9ART", t.artist }, { "\u00a9alb", t.album }, { "aART", albumArtist(fileAA, fileArtist, t) }, { "\u00a9gen", t.genre }, { "\u00a9wrt", t.composer }, { "\u00a9day", day ? "" : t.year } };
            for (String[] x : mine) if (has(x[1])) l.add(box(x[0], box("data", new Buf().be(1, 4).be(0, 4).add(x[1].getBytes(StandardCharsets.UTF_8)).toByteArray())));
            if (num(t.track) > 0) l.add(box("trkn", box("data", new Buf().be(0, 8).be(num(t.track), 4).be(0, 4).toByteArray())));
            if (num(t.disc) > 0) l.add(box("disk", box("data", new Buf().be(0, 8).be(num(t.disc), 4).be(0, 2).toByteArray())));
            for (byte[] k : keep) l.add(k);
            if (!pic && t.cover != null) l.add(box("covr", box("data", new Buf().be(mime(t.cover).equals("image/png") ? 14 : 13, 4).be(0, 4).add(t.cover).toByteArray())));
            return box("meta", new byte[4], box("hdlr", new Buf().be(0, 8).add("mdirappl").be(0, 9).toByteArray()), box("ilst", l.toByteArray()));
        }
        private static int num(String s) { try { return Integer.parseInt(s.trim().split("/")[0]); } catch (RuntimeException e) { return 0; } }
    }

    // ================================================== Ogg (Opus, Vorbis) ==================================================
    static final class Ogg {
        static final int[] CRC = new int[256];
        static { for (int i = 0; i < 256; i++) { int r = i << 24; for (int k = 0; k < 8; k++) r = r < 0 ? r << 1 ^ 0x04c11db7 : r << 1; CRC[i] = r; } }
        final In in; final Out o; int serial, seq = 0;
        Ogg(In in, Out o) { this.in = in; this.o = o; }

        private long pp; private int pserial; private List<byte[]> queue = new ArrayList<>(); private ByteArrayOutputStream part = new ByteArrayOutputStream(); private long gran = -1; private boolean started;
        /** Reads the next page of the stream: whole packets go to queue; gran is the page's position. */
        private boolean page() throws IOException {
            while (pp + 27 <= in.size) {
                if (!in.str(pp, 4).equals("OggS")) { pp++; continue; }
                int s = (int) in.le(pp + 14, 4), n = in.u8(pp + 26); byte[] lace = in.bytes(pp + 27, n); long q = pp + 27 + n; int len = 0; for (byte b : lace) len += b & 255;
                if (q + len > in.size) return false;
                long at = pp; pp = q + len;
                if (!started) { serial = pserial = s; started = true; } else if (s != pserial) continue;
                gran = in.le(at + 6, 8);
                int run = 0; for (byte b : lace) { run += b & 255; if ((b & 255) < 255) { part.write(in.bytes(q, run)); q += run; run = 0; queue.add(part.toByteArray()); part.reset(); } }
                if (run > 0) part.write(in.bytes(q, run));
                return true;
            }
            return false;
        }
        private void put(List<byte[]> ps, long g, int flags) throws IOException {
            // one or more whole packets; a long one runs over several pages
            Buf lace = new Buf(), body = new Buf(); boolean cont = false;
            for (int i = 0; i < ps.size(); i++) {
                byte[] p = ps.get(i); int k = 0;
                for (;;) {
                    if (lace.size() == 255) { emit(lace, body, k == 0 && i == 0 ? g : -1, (flags & 2) | (cont ? 1 : 0)); flags &= ~2; lace.reset(); body.reset(); cont = k > 0; }
                    int n = Math.min(255, p.length - k); lace.write(n); body.write(p, k, n); k += n; if (n < 255) break;
                }
            }
            emit(lace, body, g, flags | (cont ? 1 : 0));
        }
        private void emit(Buf lace, Buf body, long g, int flags) throws IOException {
            Buf b = new Buf().add("OggS").be(0, 1).be(flags, 1).le(g, 8).le(serial, 4).le(seq++, 4).le(0, 4).be(lace.size(), 1).add(lace.toByteArray()).add(body.toByteArray());
            byte[] x = b.toByteArray(); int c = 0; for (byte v : x) c = c << 8 ^ CRC[(c >>> 24 ^ v) & 255];
            for (int i = 0; i < 4; i++) x[22 + i] = (byte) (c >>> 8 * i); o.put(x);
        }
        static int opusDur(byte[] p) {
            if (p.length == 0) return 0; int toc = p[0] & 255, c = toc >> 3, f = c < 12 ? new int[]{ 480, 960, 1920, 2880 }[c & 3] : c < 16 ? new int[]{ 480, 960 }[c & 1] : 120 << (c & 3);
            return f * ((toc & 3) == 0 ? 1 : (toc & 3) < 3 ? 2 : p.length > 1 ? p[1] & 63 : 0);
        }
        String cut(long p, double start, double end, Tags t) throws IOException {
            pp = p; while (queue.isEmpty() && page()) { }
            if (queue.isEmpty()) throw new IOException("the album file is damaged");
            byte[] head = queue.get(0); boolean opus = new String(head, 0, Math.min(8, head.length), StandardCharsets.ISO_8859_1).equals("OpusHead"), vorbis = head.length > 29 && head[0] == 1 && new String(head, 1, 6, StandardCharsets.ISO_8859_1).equals("vorbis");
            if (!opus && !vorbis) throw new Unsupported("this kind of Ogg file can't be split without losing quality");
            int hp = opus ? 2 : 3; while (queue.size() < hp && page()) { }
            if (queue.size() < hp) throw new IOException("the album file is damaged");
            byte[] com = queue.get(1), setup = vorbis ? queue.get(2) : null; int cut = opus ? 8 : 7; byte[] list = comments(Arrays.copyOfRange(com, cut, com.length), t, true);
            Buf c2 = new Buf(); c2.write(com, 0, cut); c2.add(list); if (vorbis) c2.write(1);
            for (int i = 0; i < hp; i++) queue.remove(0);
            double rate = opus ? 48000 : le(head, 12, 4); long skip = opus ? le(head, 10, 2) : 0;
            int b0 = vorbis ? 1 << (head[28] & 15) : 0, b1 = vorbis ? 1 << (head[28] >> 4 & 15) : 0; boolean[] big = vorbis ? modes(setup) : null; int mb = 0; if (vorbis) while (1 << mb < big.length) mb++;

            // Packet times. The first page with sound tells what the first packet's time is.
            List<byte[]> buf = new ArrayList<>(); List<Long> ends = new ArrayList<>(); long time = 0, last = -1, total = lastGran(p) - skip; int prev = 0; boolean based = false;
            long[] r = range(start, end, rate, total); long A = skip + r[0], E = skip + r[1], pre = opus ? 48000 : 0;      // Opus settles over the second before; Vorbis only needs the packet before
            boolean open = false; long lead = 0, off = 0; List<byte[]> pg = new ArrayList<>(); long pgEnd = 0; int pgN = 0; boolean fin = false;
            while (!fin && (!queue.isEmpty() || page())) {
                if (!based && !queue.isEmpty()) {
                    long sum = 0; int pv = 0; for (byte[] k : queue) { if (opus) sum += opusDur(k); else { int z = big[(k[0] & 255) >> 1 & (1 << mb) - 1] ? b1 : b0; if (pv > 0) sum += (pv + z) / 4; pv = z; } }
                    if (gran > sum) time = gran - sum; based = true;
                }
                for (byte[] k : queue) {
                    int z = 0; long d; if (opus) d = opusDur(k); else { if (k.length == 0) continue; z = big[(k[0] & 255) >> 1 & (1 << mb) - 1] ? b1 : b0; d = prev > 0 ? (prev + z) / 4 : 0; prev = z; }
                    long s0 = time; time += d;
                    if (!open) {
                        if (time <= A) { buf.add(k); ends.add(time); while (buf.size() > 1 && ends.get(opus ? 0 : 1) <= A - pre) { buf.remove(0); last = ends.remove(0); } continue; }
                        // the song starts in this packet: the ones before it only warm the decoder up
                        open = true; buf.add(k); ends.add(time);
                        if (opus) off = last >= 0 ? last : time0(ends, buf); else off = ends.get(0);      // a Vorbis decoder gives nothing for the first packet
                        lead = A - off;
                        if (opus) { head[10] = (byte) lead; head[11] = (byte) (lead >> 8); if (lead > 65535) throw new IOException("the album file is damaged"); }
                        List<byte[]> one = new ArrayList<>(); one.add(head); put(one, 0, 2); one.clear(); one.add(c2.toByteArray()); if (vorbis) one.add(setup); put(one, 0, 0);
                        if (vorbis) {                                                   // the warm-up is told by a first page that counts fewer samples than it holds
                            fin = time >= E; put(buf, Math.min(time, E) - A, fin ? 4 : 0);
                        } else { for (int i = 0; i < buf.size(); i++) { pg.add(buf.get(i)); pgEnd = ends.get(i); } fin = time >= E; if (fin) { put(pg, E - off, 4); pg.clear(); } }
                        if (fin) break; continue;
                    }
                    pg.add(k); pgN += k.length; pgEnd = time;
                    if (time >= E) { put(pg, E - (opus ? off : A), 4); pg.clear(); fin = true; break; }
                    if (pg.size() >= 40 || pgN > 40000) { put(pg, pgEnd - (opus ? off : A), 0); pg.clear(); pgN = 0; }
                }
                queue.clear();
            }
            if (!open) throw new IOException("the song is not in the album file");
            if (!fin) throw new IOException("the album file ends before this song does");
            return opus ? "opus" : "ogg";
        }
        private static long time0(List<Long> ends, List<byte[]> buf) { return ends.get(0) - opusDur(buf.get(0)); }
        private long lastGran(long from) throws IOException {
            for (long w = 1 << 16; ; w *= 4) {
                long a = Math.max(from, in.size - w), g = -1;
                for (long q = a; q + 27 <= in.size; q++) if (in.u8(q) == 'O' && in.str(q, 4).equals("OggS") && (int) in.le(q + 14, 4) == serial) { long v = in.le(q + 6, 8); if (v >= 0) g = v; }
                if (g >= 0) return g; if (a == from) throw new IOException("the album file is damaged");
            }
        }
        /** Which modes use long blocks: the mode list is the last thing in the setup packet, so it is read from its end. */
        private static boolean[] modes(byte[] s) throws IOException {
            int bit = s.length * 8 - 1; while (bit > 0 && (s[bit >> 3] >> (bit & 7) & 1) == 0) bit--;          // the framing bit
            List<Boolean> l = new ArrayList<>(); int best = 0; int q = bit;
            while (q - 41 > 0 && l.size() < 64) {
                q -= 41; if (get(s, q + 1, 16) != 0 || get(s, q + 17, 16) != 0) break;
                l.add(0, get(s, q, 1) == 1); if (get(s, q - 6, 6) + 1 == l.size()) best = l.size();
            }
            if (best == 0) throw new IOException("the album file is damaged");
            boolean[] m = new boolean[best]; for (int i = 0; i < best; i++) m[i] = l.get(l.size() - best + i); return m;
        }
        private static int get(byte[] s, int bit, int n) { int v = 0; for (int i = 0; i < n; i++, bit++) v |= (s[bit >> 3] >> (bit & 7) & 1) << i; return v; }
    }
}
