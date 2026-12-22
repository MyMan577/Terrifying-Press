  // ---------- Subtitle mask: use the lyrics/subtitles to know where singing is ----------
  // Solos, breaks and other non-vocal sound that leaks into the Vocals stem get faded out of it, and the removed sound is ADDED to
  // Instrumental (and Other) so nothing is lost. Cue starts are trusted; cue ends are not, because online LRC lyrics end a line
  // exactly when the next one starts (so a solo between two lines would look like singing). The end is estimated from the text instead.
  const MASKS = [null, { pre: 0.35, post: 0.6, fade: 0.12, floor: 0.15 }, { pre: 0.25, post: 0.4, fade: 0.08, floor: 0.03 }, { pre: 0.15, post: 0.25, fade: 0.05, floor: 0 }];   // Gentle, Normal, Strong
  const NOVOCAL = /^[\s\[\]()\u266a\u266b*\-\u2013\u2014]*(instrumental|solo|guitar solo|music|interlude|intro|outro|break)?[\s\[\]()\u266a\u266b*\-\u2013\u2014]*$/i;
  function sungSecs(text) {                                          // rough time a line takes to sing, with room for held notes
    const t = String(text || '').trim(), cjk = (t.match(/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g) || []).length;
    return 0.8 + 0.4 * Math.max(t.split(/\s+/).filter(Boolean).length, cjk / 2, t.length / 7);
  }
  // Returns { spans: [[startSec, endSec], ...] } or { skip: 'why' } when the lyrics can't be trusted to cover the whole song.
  function subtitleSpans(dbId, level, dur, tag, ov) {
    const m = MASKS[level]; if (!m) return { skip: '' };
    let e; try { e = (JSON.parse(localStorage.getItem('playerSubtitles')) || {})[dbId]; } catch (x) {}
    const raw = ov && ov.length ? ov.map(q => [q.start, q.end, q.text, q.m]) : e && (Array.isArray(e) ? e.map(q => [q.start, q.end, q.text]) : e.c);
    if (!raw || raw.length < 3) return { skip: ' Subtitle mute skipped: this track has no synced lyrics or subtitles.' };
    const off = !ov && e && !Array.isArray(e) && isFinite(+e.o) ? +e.o : 0;     // positive offset = lines appear later (re-timed cues are already in media time)
    const trusted = !!(e && !Array.isArray(e) && /^whisper/i.test(e.n || ''));   // Whisper ends are measured, online ones are just "next line starts"
    const sp = [];
    for (const c of raw) {
      const s0 = +c[0], e0 = +c[1], txt = String(c[2] || '');
      if (!isFinite(s0) || !txt.trim() || NOVOCAL.test(txt)) continue;
      const len = sungSecs(txt), cap = trusted || c[3] ? len * 2 + 1.5 : len * 1.5 + 1;   // c[3]: line was re-timed from Whisper's own timestamps
      const end = e0 > s0 ? Math.min(e0, s0 + cap) : s0 + cap;
      sp.push([Math.max(0, s0 + off - m.pre), end + off + m.post]);
    }
    sp.sort((a, b) => a[0] - b[0]);
    const out = [];
    for (const q of sp) { const l = out[out.length - 1]; if (l && q[0] <= l[1] + 0.2) l[1] = Math.max(l[1], q[1]); else out.push([q[0], q[1]]); }
    if (!out.length) return { skip: ' Subtitle mute skipped: no sung lines found.' };
    const covered = out.reduce((n, q) => n + q[1] - q[0], 0), lastEnd = out[out.length - 1][1], firstStart = out[0][0];
    // Safety: if the lyrics stop early or start late, muting outside them would cut real singing. Use the tagger's first/last vocal time when known.
    if (tag && tag.lv != null && tag.lv > lastEnd + 3) return { skip: ' Subtitle mute skipped: the lyrics end before the singing does.' };
    if (tag && tag.fv != null && tag.fv < firstStart - 3) return { skip: ' Subtitle mute skipped: the singing starts before the lyrics do.' };
    if (dur && (covered < dur * 0.15 || (!(tag && tag.lv != null) && lastEnd < dur * 0.6))) return { skip: ' Subtitle mute skipped: the lyrics look incomplete.' };
    return { spans: out };
  }
  // Gain follows the spans with short fades. process(L, R, extra): scales the vocal chunk in place and adds what it removed to every [L, R] in extra.
  function makeMask(spans, level) {
    const m = MASKS[level]; if (!m || !spans || !spans.length) return null;
    const A = spans.map(q => Math.round(q[0] * SR)), B = spans.map(q => Math.round(q[1] * SR)), step = (1 - m.floor) / Math.max(1, Math.round(m.fade * SR));
    let pos = 0, si = 0, gain = m.floor;
    return {
      process(Lc, Rc, extra) {
        const n = Math.min(Lc.length, Rc.length), ex = (extra || []).filter(q => q && q[0] && q[0].length >= n && q[1].length >= n);
        for (let i = 0; i < n; i++, pos++) {
          while (si < A.length && pos >= B[si]) si++;
          const target = si < A.length && pos >= A[si] ? 1 : m.floor;
          gain += target > gain ? Math.min(step, target - gain) : -Math.min(step, gain - target);
          if (gain < 1) {
            const l = Lc[i], r = Rc[i], k = 1 - gain; Lc[i] = l * gain; Rc[i] = r * gain;
            for (const q of ex) { q[0][i] += l * k; q[1][i] += r * k; }
          }
        }
      }
    };
  }
  function maskChunks(mask, names, chunks) {                          // multi-stem models: chunks line up with names
    if (!mask) return; const vi = names.indexOf('Vocals'); if (vi < 0 || !chunks[vi]) return;
    mask.process(chunks[vi][0], chunks[vi][1], ['Instrumental', 'Other'].map(n => names.indexOf(n)).filter(i => i >= 0).map(i => chunks[i]));
  }
  // Re-time lyric lines (e.g. online LRC) against measured cues (e.g. Whisper): each line takes the start/end of the best-matching measured cue within 20 s.
  function alignLines(cues, ref) {
    const nz = t => String(t || '').toLowerCase().replace(/[^\p{L}\p{N}\s]+/gu, ' ').split(/\s+/).filter(Boolean);
    const rw = ref.map(r => ({ r, w: new Set(nz(r.text)) }));
    return cues.map(c => {
      const w = nz(c.text); if (!w.length) return c; let best = null, bs = 0;
      for (const q of rw) {
        if (Math.abs(q.r.start - c.start) > 20 || !q.w.size) continue;
        let hit = 0; for (const x of w) if (q.w.has(x)) hit++;
        const sc = hit / (w.length + q.w.size - hit); if (sc > bs) { bs = sc; best = q.r; }
      }
      return best && bs >= 0.35 ? { start: best.start, end: best.end > best.start ? best.end : c.end, text: c.text, m: true } : c;
    });
  }

  // Whisper first: lyrics that were not made by Whisper (online LRC, loaded files) have unreliable timing, so Whisper listens to the song
  // (vocals only) and each lyric line takes the start/end of the Whisper line it matches. Nothing is saved over the user's lyrics.
  // Returns { cues, matched, total } in media time, or null when there is nothing to re-time (no lyrics, or Whisper already made them).
  // ---------- Vocal vote: several AIs judge every half second "is someone singing here?" ----------
  // Judge 1: Spleeter's vocal stem is loud there. Judges 2 and 3: two cheap transcribers (Whisper Base, and Parakeet in the app if it is
  // downloaded, else Whisper Tiny) hear words there; what the words are does not matter. The split model itself is the 4th judge for
  // free: where it hears no vocals its Vocals stem is already silent. A judge that fails sits the vote out.
  // Returns { votes: Uint8Array per frame, nJ, F (frame seconds), x (Spleeter vocals, 16 kHz mono), note }.
  async function vocalVotes(t, o, status) {
    const x = await whAudio(t, Object.assign({ clean: true }, o), status);
    const F = 0.5, n = Math.max(1, Math.ceil(x.length / 16000 / F)), rms = new Float32Array(n);
    for (let i = 0; i < n; i++) { const a = Math.floor(i * F * 16000), b = Math.min(x.length, a + F * 16000); let s = 0; for (let j = a; j < b; j++) s += x[j] * x[j]; rms[i] = Math.sqrt(s / Math.max(1, b - a)); }
    const ref = Array.from(rms).sort((p, q) => p - q)[Math.floor(n * 0.95)] || 0, thr = Math.max(1e-3, ref * 0.12);
    const votes = new Uint8Array(n); let nJ = 1, note = '';
    for (let i = 0; i < n; i++) if (rms[i] >= thr) votes[i]++;
    let pk = false; try { pk = NATIVE && (await NP.exists({ id: PK_FILES[0][0] })).ready && (await NP.exists({ id: PK_FILES[1][0] })).ready; } catch (e) {}
    for (const [size, label] of [['base_en', 'Whisper Base'], pk ? ['parakeet', 'Parakeet'] : ['tiny_en', 'Whisper Tiny']]) {
      let cues = null;
      try { status('Listening for words (' + label + ')…'); cues = await transcribeRun(t, { size, lang: '', task: 'transcribe', clean: true, acc: 0, strength: o.strength, lv: o.lv, x }, status); }
      catch (e) { console.warn(label + ' vote failed', e); note += ' ' + label + ' could not vote (' + errText(e) + ').'; }
      finally { if (asr) { try { await asr.dispose(); } catch (e) {} asr = null; asrId = ''; } }
      if (!cues) continue;
      nJ++; const hit = new Uint8Array(n);
      for (const c of cues) {
        if (!/\p{L}/u.test(c.text || '')) continue;
        const e = c.end > c.start ? c.end : c.start + sungSecs(c.text);
        for (let i = Math.max(0, Math.floor((c.start - 0.25) / F)); i < Math.min(n, Math.ceil((e + 0.25) / F)); i++) hit[i] = 1;
      }
      for (let i = 0; i < n; i++) votes[i] += hit[i];
    }
    return { votes, nJ, F, x, note };
  }
  // Frames everyone agrees on are kept (all say singing) or cut (none do). The rest are "unsure" parts for the person to judge.
  function voteClips(v, nJ, F) {
    const keep = [], unsure = [];
    for (let i = 0; i < v.length;) {
      const k = v[i] === nJ ? 'k' : v[i] === 0 ? 'c' : 'u'; let j = i; while (j < v.length && (v[j] === nJ ? 'k' : v[j] === 0 ? 'c' : 'u') === k) j++;
      if (k === 'k') keep.push([i * F, j * F]);
      if (k === 'u') { let m = 0; for (let q = i; q < j; q++) m += v[q]; const l = unsure[unsure.length - 1];   // v: average vote, 1 decimal
        if (l && i * F - l.b <= F) { l.sum += m; l.n += j - i; l.b = j * F; } else unsure.push({ a: i * F, b: j * F, sum: m, n: j - i });
        const u = unsure[unsure.length - 1]; u.v = Math.round(u.sum / u.n * 10) / 10; }
      i = j;
    }
    return { keep, unsure };
  }
  // The verdicts come in 1 s steps, so a kept part's edge can be up to a second off. Each edge moves to the nearest clear pause in the
  // Vocals stem (x: 16 kHz mono) within 0.8 s: a 100 ms frame at most twice as loud as the quietest there, and that quietest under a
  // quarter of the typical level around the edge. No clear pause: the old fixed padding (0.1 s before, 0.2 s after).
  function sharpEdges(sp, x) {
    const W = 1600, n = Math.floor(x.length / W), e = new Float32Array(n);
    for (let i = 0; i < n; i++) { let s = 0; for (let j = i * W, k = j + W; j < k; j++) s += x[j] * x[j]; e[i] = s / W; }
    const pause = t => {
      const a = Math.max(0, Math.floor((t - 0.8) * 10)), b = Math.min(n - 1, Math.ceil((t + 0.8) * 10)); if (b - a < 6) return -1;
      const w = Array.from(e.subarray(a, b + 1)).sort((p, q) => p - q), lo = w[0], med = w[w.length >> 1];
      if (!(lo < med * 0.25)) return -1;
      let at = -1; for (let i = a; i <= b; i++) if (e[i] <= Math.max(lo * 2, 1e-10) && (at < 0 || Math.abs(i + 0.5 - t * 10) < Math.abs(at + 0.5 - t * 10))) at = i;
      return at;
    };
    const out = sp.map(([a, b]) => {
      const i = a > 0.5 ? pause(a) : -1, k = pause(b);
      const s = i >= 0 ? i * 0.1 : a - 0.1, f = k >= 0 ? (k + 1) * 0.1 : b + 0.2;
      return f - s >= 0.3 ? [Math.max(0, s), f] : [Math.max(0, a - 0.1), b + 0.2];
    });
    return mergeSpans(out);
  }
  const mergeSpans = sp => { const o = []; for (const q of sp.slice().sort((a, b) => a[0] - b[0])) { const l = o[o.length - 1]; if (l && q[0] <= l[1] + 0.3) l[1] = Math.max(l[1], q[1]); else o.push([q[0], q[1]]); } return o; };

  async function alignedCues(t, o, status) {
    let e; try { e = (JSON.parse(localStorage.getItem('playerSubtitles')) || {})[t.dbId]; } catch (x) {}
    if (!e || (!Array.isArray(e) && /^whisper/i.test(e.n || ''))) return null;
    const off = Array.isArray(e) || !isFinite(+e.o) ? 0 : +e.o;
    const raw = (Array.isArray(e) ? e.map(q => [q.start, q.end, q.text]) : e.c || []).map(q => ({ start: +q[0] + off, end: +q[1] + off, text: String(q[2] || '') })).filter(q => isFinite(q.start) && q.text.trim());
    if (raw.length < 3) return null;
    const sig = (Array.isArray(e) ? '' : e.n || '') + '|' + raw.length + '|' + raw[0].start.toFixed(2) + '|' + raw[raw.length - 1].start.toFixed(2);
    let cache = {}; try { cache = JSON.parse(localStorage.getItem('ppvAlign')) || {}; } catch (x) {}
    const hit = cache[t.dbId];
    if (hit && hit.sig === sig) { const cues = hit.c.map(q => ({ start: q[0], end: q[1], text: q[2], m: !!q[3] })); return { cues, matched: cues.filter(q => q.m).length, total: cues.length, cached: true }; }
    const sz0 = ls0('ppvWSize'), m0 = sz0 && WH[sz0] && WH[sz0][2], size = whOk(sz0) && m0 && !m0.big ? sz0 : 'base_en';   // never pops a big-download prompt mid-split
    const lg = ls0('ppvWLang');
    let ref;
    try { status('Whisper is checking where the lines really are…'); ref = await transcribeRun(t, { size, lang: whEn(size) ? '' : (lg === null ? 'english' : lg), task: 'transcribe', clean: true, acc: 0, strength: o.strength, lv: o.lv }, status); }
    finally { if (asr) { try { await asr.dispose(); } catch(x){ if (typeof ppCaught === "function") ppCaught(x); } asr = null; asrId = ''; } }   // give the memory back before the real split
    const cues = alignLines(raw, (ref || []).map(q => ({ start: q.start, end: q.end, text: q.text })));
    const out = { cues, matched: cues.filter(q => q.m).length, total: cues.length };
    try { cache[t.dbId] = { sig, c: cues.map(q => [+q.start.toFixed(2), +q.end.toFixed(2), q.text, q.m ? 1 : 0]) }; localStorage.setItem('ppvAlign', JSON.stringify(cache)); } catch(x){ if (typeof ppCaught === "function") ppCaught(x); }
    return out;
  }

  function makeEncoder(gate) {
    const mp3 = !!window.lamejs, enc = mp3 ? new lamejs.Mp3Encoder(2, SR, 192) : null, out = [];
    let cl = new Int16Array(0), cr = new Int16Array(0), n = 0;
    const cat = (a, b) => { if (!a.length) return b; const o = new Int16Array(a.length + b.length); o.set(a); o.set(b, a.length); return o; };
    const blk = (l, r) => { const b = enc.encodeBuffer(l, r); if (b.length) out.push(new Uint8Array(b)); };
    return {
      push(Lc, Rc) {
        if (gate) gate.process(Lc, Rc);
        const l = i16(Lc), r = i16(Rc); n += l.length;
        if (!mp3) { out.push(l, r); return; }
        const a = cat(cl, l), b = cat(cr, r), e = a.length - a.length % 1152;
        for (let i = 0; i < e; i += 1152) blk(a.subarray(i, i + 1152), b.subarray(i, i + 1152));
        cl = a.slice(e); cr = b.slice(e);
      },
      finish() {
        if (mp3) { if (cl.length) blk(cl, cr); const f = enc.flush(); if (f.length) out.push(new Uint8Array(f)); return { blob: new Blob(out, { type: 'audio/mpeg' }), ext: 'mp3' }; }
        const dv = new DataView(new ArrayBuffer(44 + n * 4)); const w = (o, s) => [...s].forEach((c, i) => dv.setUint8(o + i, c.charCodeAt(0)));
        w(0, 'RIFF'); dv.setUint32(4, 36 + n * 4, true); w(8, 'WAVEfmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 2, true);
        dv.setUint32(24, SR, true); dv.setUint32(28, SR * 4, true); dv.setUint16(32, 4, true); dv.setUint16(34, 16, true); w(36, 'data'); dv.setUint32(40, n * 4, true);
        let o = 44; for (let k = 0; k < out.length; k += 2) { const l = out[k], r = out[k + 1]; for (let i = 0; i < l.length; i++, o += 4) { dv.setInt16(o, l[i], true); dv.setInt16(o + 2, r[i], true); } }
        return { blob: new Blob([dv], { type: 'audio/wav' }), ext: 'wav' };
      }
    };
  }
  function encode(ch) { const e = makeEncoder(); e.push(ch[0], ch[1]); return e.finish(); }
  // The Android engines hand back 16-bit WAV (about 10 MB a minute). This turns it into a 192 kbps MP3 like the in-page
  // engines make (about 1.4 MB a minute). null: not a 16-bit PCM WAV, or no encoder.
  // The encoder is pure JS and slow, so it runs in background threads (several stems at once) and the page stays smooth.
  // wavMp3Core is also the worker's code (sent as text), so it must use nothing from this file.
  async function wavMp3Core(buf, onFrac, yieldFn) {
    const dv = new DataView(buf), len = buf.byteLength;
    const str = o => String.fromCharCode(dv.getUint8(o), dv.getUint8(o + 1), dv.getUint8(o + 2), dv.getUint8(o + 3));
    if (len < 44 || str(0) !== 'RIFF' || str(8) !== 'WAVE') return null;
    let p = 12, fmt = null, data = null;
    while (p + 8 <= len) {
      const id = str(p), sz = dv.getUint32(p + 4, true);
      if (id === 'fmt ') fmt = { tag: dv.getUint16(p + 8, true), ch: dv.getUint16(p + 10, true), sr: dv.getUint32(p + 12, true), bits: dv.getUint16(p + 22, true) };
      else if (id === 'data') { data = { off: p + 8, len: Math.min(sz, len - p - 8) }; break; }
      p += 8 + sz + (sz & 1);
    }
    if (!fmt || !data || fmt.tag !== 1 || fmt.bits !== 16 || fmt.ch < 1 || fmt.ch > 2) return null;
    const ch = fmt.ch, frames = Math.floor(data.len / (2 * ch));
    const pcm = data.off % 2 ? new Int16Array(buf.slice(data.off, data.off + frames * ch * 2)) : new Int16Array(buf, data.off, frames * ch);
    const enc = new lamejs.Mp3Encoder(ch, fmt.sr, 192), out = [], B = yieldFn ? 1152 * 16 : 1152 * 64;
    const L = new Int16Array(B), R = ch === 2 ? new Int16Array(B) : null;
    for (let i = 0, k = 0; i < frames; i += B, k++) {
      const n = Math.min(B, frames - i);
      if (R) for (let j = 0, s = i * 2; j < n; j++, s += 2) { L[j] = pcm[s]; R[j] = pcm[s + 1]; }
      else L.set(pcm.subarray(i, i + n));
      const b = enc.encodeBuffer(L.subarray(0, n), R ? R.subarray(0, n) : undefined);
      if (b.length) out.push(new Uint8Array(b));
      if (k % 4 === 3 && onFrac) onFrac(i / frames);
      if (yieldFn) await yieldFn();
    }
    const f = enc.flush(); if (f.length) out.push(new Uint8Array(f));
    if (onFrac) onFrac(1);
    return new Blob(out, { type: 'audio/mpeg' });
  }
  // Streaming MP3 (the native engines hand a stem over in pieces while the split runs): the same encoder and settings as
  // wavMp3Core, fed the same samples in the same order, so the MP3 is the same byte for byte (lamejs output does not depend
  // on how the samples are cut into calls). It also keeps stemSilent's verdict: 1-second windows of the interleaved samples.
  // op start {sr, ch, lim} -> state; op feed {buf: raw 16-bit samples}; op end -> {b: Blob, silent}.
  function mp3StreamCore(S, d) {
    if (d.op === 'start') return { enc: new lamejs.Mp3Encoder(d.ch, d.sr, 192), ch: d.ch, out: [], n: Math.max(1, d.sr) * d.ch, lim: d.lim, ws: 0, wc: 0, loud: false, tot: 0 };
    if (!S) throw new Error('no MP3 stream');
    if (d.op === 'feed') {
      const a = new Int16Array(d.buf, 0, d.buf.byteLength >> 1), ch = S.ch, frames = Math.floor(a.length / ch);
      let ws = S.ws, wc = S.wc;
      for (let j = 0; j < a.length; j++) { const v = a[j]; ws += v * v; if (++wc === S.n) { if (ws / wc > S.lim) S.loud = true; ws = 0; wc = 0; } }
      S.ws = ws; S.wc = wc;
      const B = 1152 * 64, L = new Int16Array(Math.min(B, frames)), R = ch === 2 ? new Int16Array(Math.min(B, frames)) : null;
      for (let i = 0; i < frames; i += B) {
        const k = Math.min(B, frames - i);
        if (R) for (let j = 0, q = i * 2; j < k; j++, q += 2) { L[j] = a[q]; R[j] = a[q + 1]; }
        else L.set(a.subarray(i, i + k));
        const b = S.enc.encodeBuffer(L.subarray(0, k), R ? R.subarray(0, k) : undefined);
        if (b.length) S.out.push(new Uint8Array(b));
      }
      S.tot += frames;
      return S;
    }
    if (d.op === 'end') {
      if (S.wc > 0 && S.ws / S.wc > S.lim) S.loud = true;
      const f = S.enc.flush(); if (f.length) S.out.push(new Uint8Array(f));
      return { b: new Blob(S.out, { type: 'audio/mpeg' }), silent: S.tot > 0 && !S.loud };
    }
    throw new Error('unknown MP3 stream step');
  }
  // One stem's streaming encoder on its own worker: feed(ArrayBuffer) in order, then end() -> Promise<{blob, silent}>.
  // null when workers are unavailable (the caller then encodes the finished WAV as before).
  function mp3Stream(sr, ch) {
    const P = mp3Workers(); if (!P || !window.lamejs) return null;
    let w; try { w = new Worker(P.url); } catch (e) { return null; }
    const id = 1, ret = {}; let failed = null, done = null;
    w.onmessage = e => { const d = e.data; if (!d || d.id !== id || !d.done) return; if (d.err) failed = new Error(d.err); if (done) { const r = done; done = null; d.err ? r.no(failed) : r.ok({ blob: d.b, silent: !!d.silent }); } w.terminate(); };
    w.onerror = e => { if (e && e.preventDefault) e.preventDefault(); failed = new Error((e && e.message) || 'MP3 worker failed'); if (done) { const r = done; done = null; r.no(failed); } try { w.terminate(); } catch (x) { } };
    w.postMessage({ id, op: 'start', sr, ch, lim: SILENT_RMS * SILENT_RMS });
    ret.feed = buf => { if (failed) throw failed; w.postMessage({ id, op: 'feed', buf }, [buf]); };
    ret.end = () => failed ? Promise.reject(failed) : new Promise((ok, no) => { done = { ok, no }; w.postMessage({ id, op: 'end' }); });
    ret.kill = () => { try { w.terminate(); } catch (x) { } };
    return ret;
  }
  // Worker pool: one thread per stem up to 6 (cores - 2), so a 4- or 6-stem split encodes in one round instead of two
  // (lamejs is single-threaded, about 7x real time per thread, and the split is finished by then, so the cores are free).
  // Each job holds its WAV in memory, so beyond 3 at once a job only starts while all running jobs together stay under
  // MP3_MEM bytes of WAV (a 4-minute stem is about 42 MB); 3 at once is always allowed, as before. Same MP3 files either way.
  const MP3_MEM = 360e6;
  let mp3Pool = null;
  function mp3Workers() {
    if (mp3Pool !== null) return mp3Pool;
    mp3Pool = false;
    try {
      if (typeof Worker === 'undefined') return false;
      const lame = new URL('./lame.min.js', document.baseURI).href;
      const src = 'importScripts(' + JSON.stringify(lame) + ');const core=' + wavMp3Core.toString() + ';\n' +
        'const stream=' + mp3StreamCore.toString() + ';let S=null;\n' +
        'onmessage=async e=>{const d=e.data;if(d.op){try{const r=stream(S,d);if(d.op===\'start\')S=r;else if(d.op===\'end\'){S=null;postMessage({id:d.id,b:r.b,silent:r.silent,done:1})}}catch(x){S=null;postMessage({id:d.id,err:String(x&&x.message||x),done:1})}return}' +
        'try{const b=await core(await d.blob.arrayBuffer(),f=>postMessage({id:d.id,f:f}));postMessage({id:d.id,b:b,done:1})}catch(x){postMessage({id:d.id,err:String(x&&x.message||x),done:1})}};';
      mp3Pool = { url: URL.createObjectURL(new Blob([src], { type: 'text/javascript' })), idle: [], busy: 0, wait: [], n: 0, timer: 0, bytes: 0,
        max: Math.max(1, Math.min(6, (navigator.hardwareConcurrency || 4) - 2)) };
    } catch (e) { console.warn('MP3 worker unavailable', e); mp3Pool = false; }
    return mp3Pool;
  }
  function wavToMp3Worker(blob, onFrac) {
    const P = mp3Workers(); if (!P) return Promise.reject(new Error('no MP3 worker'));
    const fits = sz => P.busy < Math.min(3, P.max) || (P.busy < P.max && P.bytes + sz <= MP3_MEM);
    return new Promise((resolve, reject) => {
      const start = () => {
        clearTimeout(P.timer);
        let w; try { w = P.idle.pop() || new Worker(P.url); } catch (e) { mp3Pool = false; next(); reject(e); return; }
        const id = ++P.n, sz = blob.size || 0; P.busy++; P.bytes += sz;
        const end = ok => {
          w.onmessage = w.onerror = null; P.busy--; P.bytes -= sz;
          if (ok) P.idle.push(w); else { w.terminate(); mp3Pool = false; }    // a broken worker: the rest use the main thread
          next();
        };
        w.onmessage = e => {
          const d = e.data; if (!d || d.id !== id) return;
          if (!d.done) { if (onFrac) onFrac(d.f); return; }
          end(true); if (d.err) reject(new Error(d.err)); else resolve(d.b || null);
        };
        w.onerror = e => { if (e && e.preventDefault) e.preventDefault(); end(false); reject(new Error((e && e.message) || 'MP3 worker failed')); };
        w.postMessage({ id, blob });
      };
      const next = () => {
        let started = false;
        while (P.wait.length && fits(P.wait[0].sz)) { P.wait.shift().go(); started = true; }   // in arrival order
        if (started || P.wait.length) return;
        if (!P.busy) P.timer = setTimeout(() => { if (!P.busy) { P.idle.forEach(x => x.terminate()); P.idle = []; } }, 20000);
      };
      if (!P.wait.length && fits(blob.size || 0)) start(); else P.wait.push({ go: start, sz: blob.size || 0 });
    });
  }
  async function wavToMp3(blob, onFrac) {
    if (!window.lamejs || !blob) return null;
    try { return await wavToMp3Worker(blob, onFrac); }
    catch (e) { console.warn('MP3 worker failed, encoding on the page', e); }
    return wavMp3Core(await blob.arrayBuffer(), onFrac, tick);
  }
  // 16-bit PCM WAV (what the Android engines hand back) -> { ch, sr, frames, pcm (interleaved Int16Array) }, else null.
  function wavPcm16(buf) {
    const dv = new DataView(buf), len = buf.byteLength;
    const str = o => String.fromCharCode(dv.getUint8(o), dv.getUint8(o + 1), dv.getUint8(o + 2), dv.getUint8(o + 3));
    if (len < 44 || str(0) !== 'RIFF' || str(8) !== 'WAVE') return null;
    let p = 12, fmt = null, data = null;
    while (p + 8 <= len) {
      const id = str(p), sz = dv.getUint32(p + 4, true);
      if (id === 'fmt ') fmt = { tag: dv.getUint16(p + 8, true), ch: dv.getUint16(p + 10, true), sr: dv.getUint32(p + 12, true), bits: dv.getUint16(p + 22, true) };
      else if (id === 'data') { data = { off: p + 8, len: Math.min(sz, len - p - 8) }; break; }
      p += 8 + sz + (sz & 1);
    }
    if (!fmt || !data || fmt.tag !== 1 || fmt.bits !== 16 || fmt.ch < 1 || fmt.ch > 2 || !fmt.sr) return null;
    const ch = fmt.ch, frames = Math.floor(data.len / (2 * ch));
    const pcm = data.off % 2 ? new Int16Array(buf.slice(data.off, data.off + frames * ch * 2)) : new Int16Array(buf, data.off, frames * ch);
    return { ch, sr: fmt.sr, frames, pcm };
  }
  // A stem with nothing in it: no stretch of one second anywhere louder than -50 dBFS (RMS). Rare instruments come out like
  // this on most songs (Mega's harp on a rock song); saving them only fills the phone. Not a WAV: never called silent.
  const SILENT_RMS = 32768 * Math.pow(10, -50 / 20);
  function pcmSilent(w) {
    const n = Math.max(1, w.sr) * w.ch, lim = SILENT_RMS * SILENT_RMS;
    for (let i = 0; i < w.pcm.length; i += n) {
      const end = Math.min(w.pcm.length, i + n); let s = 0;
      for (let j = i; j < end; j++) { const v = w.pcm[j]; s += v * v; }
      if (s / (end - i) > lim) return false;
    }
    return true;
  }
  async function stemSilent(blob) {
    if (!blob || !/wav/i.test(blob.type || '')) return false;
    const w = wavPcm16(await blob.arrayBuffer());
    return !!w && w.frames > 0 && pcmSilent(w);
  }
  // Smaller split tracks: Opus in an Ogg file at 96 kbps (about 0.7 MB a minute, half of the 192 kbps MP3), made by the
  // phone's own encoder (WebCodecs, through mediabunny). Opus works at 48 kHz, so the 44.1 kHz stem is resampled on the way.
  // null when this WebView can't encode Opus: the caller falls back to MP3. At most two run at once (each holds its WAV).
  const opusQ = { busy: 0, wait: [] };
  async function wavToOpus(blob, onFrac) {
    if (typeof AudioEncoder === 'undefined' || !blob) return null;
    if (opusQ.busy >= 2) await new Promise(r => opusQ.wait.push(r));
    opusQ.busy++;
    try {
      const w = wavPcm16(await blob.arrayBuffer()); if (!w) return null;
      const mb = mbLib || (mbLib = await import(MB));
      const q = new mb.Quality(96000);
      if (!(await mb.canEncodeAudio('opus', { numberOfChannels: w.ch, sampleRate: 48000, quality: q }))) return null;
      const out = new mb.Output({ format: new mb.OggOutputFormat(), target: new mb.BufferTarget() });
      const src = new mb.AudioSampleSource({ codec: 'opus', quality: q, transform: { sampleRate: 48000 } });
      out.addAudioTrack(src);
      await out.start();
      for (let i = 0; i < w.frames; i += w.sr) {        // one second per sample
        const n = Math.min(w.sr, w.frames - i);
        const s = new mb.AudioSample({ data: w.pcm.slice(i * w.ch, (i + n) * w.ch), format: 's16', numberOfChannels: w.ch, sampleRate: w.sr, timestamp: i / w.sr });
        await src.add(s); s.close();
        if (onFrac) onFrac(i / w.frames);
      }
      src.close();
      await out.finalize();
      if (onFrac) onFrac(1);
      return new Blob([out.target.buffer], { type: 'audio/ogg' });
    } finally {
      opusQ.busy--; const nx = opusQ.wait.shift(); if (nx) nx();
    }
  }
  function addSplit(files, info) {        // split tracks: kept out of "All tracks", grouped under "Split tracks"
    const A = window.__ppApi;
    if (A && A.addStemFiles) A.addStemFiles(files, info); else addToLibrary(files);
  }
  // Fast path: remux instead of re-record. The original video packets are copied as-is (no decode, no re-encode),
  // and only the stem's audio is added. Takes a second or two per stem instead of the full song length.
  const MB = 'https://cdn.jsdelivr.net/npm/mediabunny@1.65.0/dist/bundles/mediabunny.min.mjs';
  let mbLib = null, videoBlobFor = null, videoBlobCache = null;
  async function muxVideo(videoUrl, audioBlob, onFrac) {
    // A WAV stem would be copied into the MP4 as raw PCM, which Android's player can't decode: the video played silent.
    if (/wav/i.test(audioBlob.type || '')) { try { audioBlob = (await wavToMp3(audioBlob)) || audioBlob; } catch (e) { console.warn('WAV to MP3 failed:', e); } }
    try { return await muxVideoFast(videoUrl, audioBlob, onFrac); }
    catch (e) { console.warn('Fast video mux failed, using real-time re-record:', e); return muxVideoSlow(videoUrl, audioBlob, onFrac); }
  }
  async function muxVideoFast(videoUrl, audioBlob, onFrac) {
    const mb = mbLib || (mbLib = await import(MB));
    if (videoBlobFor !== videoUrl) { videoBlobCache = await (await fetch(videoUrl)).blob(); videoBlobFor = videoUrl; }   // fetched once, reused for every stem
    const vin = new mb.Input({ source: new mb.BlobSource(videoBlobCache), formats: mb.ALL_FORMATS });
    const vtrack = await vin.getPrimaryVideoTrack(); if (!vtrack) throw new Error('No video track.');
    const vcodec = vtrack.codec, vcfg = await vtrack.getDecoderConfig();
    const fmt = vcodec === 'vp8' ? new mb.WebMOutputFormat() : new mb.Mp4OutputFormat({ fastStart: 'in-memory' });
    if (!fmt.getSupportedCodecs().includes(vcodec)) throw new Error('Video codec ' + vcodec + ' not supported by the container.');
    const ain = new mb.Input({ source: new mb.BlobSource(audioBlob), formats: mb.ALL_FORMATS });
    const atrack = await ain.getPrimaryAudioTrack(); if (!atrack) throw new Error('No audio in stem.');
    const out = new mb.Output({ format: fmt, target: new mb.BufferTarget() });
    const vsrc = new mb.EncodedVideoPacketSource(vcodec); out.addVideoTrack(vsrc);
    const dur = await vtrack.computeDuration();
    // mp3 stems go straight into the mp4 untouched. Only codecs phones play inside a video are copied: the container also
    // takes raw PCM, FLAC and Vorbis, but Android plays a video with those as its sound silent. Anything else is encoded.
    let asrc, copyAudio = ['aac', 'mp3', 'opus'].includes(atrack.codec) && fmt.getSupportedCodecs().includes(atrack.codec);
    let encAudio = null;
    if (copyAudio) { asrc = new mb.EncodedAudioPacketSource(atrack.codec); }
    else {
      const codec = await mb.getFirstEncodableAudioCodec(fmt.getSupportedAudioCodecs ? fmt.getSupportedAudioCodecs() : ['aac', 'opus'], { numberOfChannels: 2, sampleRate: SR });
      if (!codec) throw new Error('No audio encoder available.');
      asrc = new mb.AudioBufferSource({ codec, bitrate: 192000 });
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      try { encAudio = await ctx.decodeAudioData(await audioBlob.arrayBuffer()); } finally { ctx.close && ctx.close(); }
    }
    out.addAudioTrack(asrc);
    await out.start();
    const vp = (async () => {
      const sink = new mb.EncodedPacketSink(vtrack); let first = true;
      for await (const pk of sink.packets()) {
        await vsrc.add(pk, first ? { decoderConfig: vcfg } : undefined); first = false;
        if (onFrac && dur) onFrac(Math.min(1, pk.timestamp / dur) * 0.9);
      }
      vsrc.close();
    })();
    const ap = (async () => {
      if (copyAudio) {
        const acfg = await atrack.getDecoderConfig(), sink = new mb.EncodedPacketSink(atrack); let first = true;
        for await (const pk of sink.packets()) { await asrc.add(pk, first ? { decoderConfig: acfg } : undefined); first = false; }
      } else await asrc.add(encAudio);
      asrc.close();
    })();
    await Promise.all([vp, ap]);
    await out.finalize(); onFrac && onFrac(1);
    return new Blob([out.target.buffer], { type: fmt.mimeType });
  }
  // Slow fallback: re-records the original video with a split stem as its sound. Real time: one pass per stem.
  async function muxVideoSlow(videoUrl, audioBlob, onFrac) {
    const mime = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find(m => window.MediaRecorder && MediaRecorder.isTypeSupported(m));
    if (!mime) throw new Error('This device cannot record video.');
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const v = document.createElement('video');
    try {
      const ab = await ctx.decodeAudioData(await audioBlob.arrayBuffer());
      v.src = videoUrl; v.muted = true; v.playsInline = true; v.preload = 'auto';
      await new Promise((res, rej) => { v.onloadedmetadata = res; v.onerror = () => rej(new Error('Could not load the original video.')); });
      const cs = v.captureStream || v.mozCaptureStream; if (!cs) throw new Error('Video capture is not supported here.');
      const dest = ctx.createMediaStreamDestination(), src = ctx.createBufferSource(); src.buffer = ab; src.connect(dest);
      const rec = new MediaRecorder(new MediaStream([...cs.call(v).getVideoTracks(), ...dest.stream.getAudioTracks()]), { mimeType: mime }), chunks = [];
      rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
      const stopped = new Promise(res => { rec.onstop = res; }), ended = new Promise(res => { v.onended = res; });
      v.ontimeupdate = () => onFrac && v.duration && onFrac(v.currentTime / v.duration);
      await ctx.resume(); rec.start(1000); v.currentTime = 0; await v.play(); src.start();
      await ended; rec.stop(); await stopped;
      return new Blob(chunks, { type: mime.split(';')[0] });
    } finally { try { v.pause(); v.removeAttribute('src'); v.load(); } catch (e) {} ctx.close && ctx.close(); }
  }
  function addToLibrary(files) {
    const inp = document.getElementById('file-input'); if (!inp) throw new Error('file-input not found');
    const dt = new DataTransfer(); files.forEach(f => dt.items.add(f));
    inp.files = dt.files; inp.dispatchEvent(new Event('change', { bubbles: true }));
  }

  // ---------- Demucs (waveform in, stems out; STFT is inside the ONNX graph) ----------
  // outs: [{name, rows:[source indices to sum]}]. 25% overlap with linear cross-fades, like demucs-onnx.
  async function separateDemucs(pcm, session, outs, onProgress, sink, pause = 0) {
    const len = pcm[0].length, overlap = DEMUCS_SEG >> 2, stride = DEMUCS_SEG - overlap, nChunks = Math.max(1, Math.ceil(len / stride));
    let full = null;
    if (!sink) {
      full = outs.map(() => [new Float32Array(len), new Float32Array(len)]);
      sink = (chunks, at) => chunks.forEach((c, k) => { full[k][0].set(c[0], at); full[k][1].set(c[1], at); });
    }
    // rolling buffers: index 0 = sample i*stride. After chunk i, samples before (i+1)*stride are final and get handed to the sink.
    const acc = outs.map(() => [new Float32Array(DEMUCS_SEG), new Float32Array(DEMUCS_SEG)]), weight = new Float32Array(DEMUCS_SEG);
    const x = new Float32Array(2 * DEMUCS_SEG), w = new Float32Array(DEMUCS_SEG);
    for (let i = 0; i < nChunks; i++) {
      const start = i * stride, end = Math.min(start + DEMUCS_SEG, len), cl = end - start, last = i === nChunks - 1;
      x.fill(0); x.set(pcm[0].subarray(start, end), 0); x.set(pcm[1].subarray(start, end), DEMUCS_SEG);
      const res = await session.run({ mix: new ort.Tensor('float32', x.slice(), [1, 2, DEMUCS_SEG]) }), y = res.stems.data;   // [1, S, 2, SEG]
      for (let j = 0; j < cl; j++) {
        let g = 1;
        if (i > 0 && j < overlap) g = j / (overlap - 1);                       // fade in (not on the very first chunk)
        if (end < len && j >= DEMUCS_SEG - overlap) g = Math.min(g, (DEMUCS_SEG - 1 - j) / (overlap - 1)); // fade out (not on the last)
        w[j] = g; weight[j] += g;
      }
      outs.forEach((o, k) => { for (let c = 0; c < 2; c++) { const a = acc[k][c]; for (const r of o.rows) { const base = (r * 2 + c) * DEMUCS_SEG; for (let j = 0; j < cl; j++) a[j] += y[base + j] * w[j]; } } });
      for (const r of Object.values(res)) r.dispose && r.dispose();           // release the output tensors right away
      const n = last ? cl : stride;
      sink(acc.map(ch => ch.map(a => { const o = new Float32Array(n); for (let j = 0; j < n; j++) o[j] = a[j] / Math.max(weight[j], 1e-8); return o; })), start);
      if (!last) { for (const ch of acc) for (const a of ch) { a.copyWithin(0, stride); a.fill(0, DEMUCS_SEG - stride); } weight.copyWithin(0, stride); weight.fill(0, DEMUCS_SEG - stride); }
      onProgress && onProgress((i + 1) / nChunks);
      await tick(); if (pause) await new Promise(r => setTimeout(r, pause));
    }
    return full && Object.fromEntries(outs.map((o, k) => [o.name, full[k]]));
  }

  // ---------- Spleeter 4 stems: one U-Net per stem, same STFT as the 2-stem path ----------
  // Ratio masks across all four stems sum to 1, so the stems add back up to the mix. Band above 11 kHz: per-frame mean mask.
  // Streams sink(chunks, startSample), chunks aligned with outs = [{ name, idx: [stem indices to sum] }].
  async function separate4(pcm, sessions, outs, onProgress, sink, pause = 0, ye = 0) {
    const len = pcm[0].length, ns = sessions.length;
    let L = PAD + len + PAD; L += (HOP - ((L - N) % HOP)) % HOP;
    const nFrames = (L - N) / HOP + 1, nSeg = Math.ceil(nFrames / T), SEG = T * HOP, RB = SEG + N;
    const out = outs.map(() => [new Float32Array(RB), new Float32Array(RB)]);
    const re = new Float32Array(N), im = new Float32Array(N), mk = new Float32Array(BINS);
    const specRe = [new Float32Array(T * BINS), new Float32Array(T * BINS)], specIm = [new Float32Array(T * BINS), new Float32Array(T * BINS)];
    const x = new Float32Array(2 * T * F), den = new Float32Array(2 * T * F);
    const inName = sessions[0].inputNames[0], outName = sessions[0].outputNames[0];
    for (let s = 0; s < nSeg; s++) {
      x.fill(0); specRe.forEach(a => a.fill(0)); specIm.forEach(a => a.fill(0));
      for (let c = 0; c < 2; c++) for (let t = 0; t < T; t++) {
        const fr = s * T + t; if (fr >= nFrames) break;
        const o0 = fr * HOP - PAD, src = pcm[c];
        for (let i = 0; i < N; i++) { const j = o0 + i; re[i] = (j >= 0 && j < len ? src[j] : 0) * win[i]; im[i] = 0; }
        fft(re, im);
        for (let k = 0; k < BINS; k++) { specRe[c][t * BINS + k] = re[k]; specIm[c][t * BINS + k] = im[k]; }
        for (let k = 0; k < F; k++) x[c * T * F + t * F + k] = Math.hypot(re[k], im[k]);
        if (ye && (t + 1) % ye === 0) await tick();
      }
      const mkFeed = () => ({ [inName]: new ort.Tensor('float32', x.slice(), [2, 1, T, F]) });
      den.fill(1e-10); const Vs = [];
      for (let i = 0; i < ns; i++) {
        const V = (await sessions[i].run(mkFeed()))[outName].data; Vs.push(V);
        for (let j = 0; j < den.length; j++) den[j] += V[j] * V[j];
        await tick();
      }
      for (let c = 0; c < 2; c++) for (let t = 0; t < T; t++) {
        const fr = s * T + t; if (fr >= nFrames) break;
        const base = c * T * F + t * F;
        for (let oi = 0; oi < outs.length; oi++) {
          for (let k = 0; k < F; k++) { let a = 0; for (const si of outs[oi].idx) { const v = Vs[si][base + k]; a += v * v + 2.5e-11; } mk[k] = a / den[base + k]; }
          let avg = 0; for (let k = 0; k < F; k++) avg += mk[k]; avg /= F;
          for (let k = F; k < BINS; k++) mk[k] = avg;
          for (let k = 0; k < BINS; k++) {
            const g = mk[k], r = specRe[c][t * BINS + k] * g, i = specIm[c][t * BINS + k] * g;
            re[k] = r; im[k] = -i;                                // conj for inverse-via-forward
            if (k > 0 && k < N / 2) { re[N - k] = r; im[N - k] = i; }
          }
          fft(re, im);
          const bo = t * HOP, ob = out[oi][c];
          for (let i = 0; i < N; i++) ob[bo + i] += (re[i] / N) * win[i] / 1.5;
        }
        if (ye && (t + 1) % ye === 0) await tick();
      }
      const a = Math.max(0, s * SEG - PAD), b = Math.min(len, (s + 1) * SEG - PAD);
      if (b > a) { const bs = a + PAD - s * SEG; sink(out.map(ch => ch.map(o => o.slice(bs, bs + b - a))), a); }
      for (const ch of out) for (const o of ch) { o.copyWithin(0, SEG, RB); o.fill(0, RB - SEG); }
      onProgress && onProgress((s + 1) / nSeg);
      await tick(); if (pause) await new Promise(r => setTimeout(r, pause));
    }
  }

  // ---------- MDX-Net (UVR) ----------
  // The ONNX graph takes a spectrogram [1, 4, dimF, dimT] (dimT 256 unless the model says otherwise) = [L re, L im, R re, R im] and returns the vocal spectrogram.
  // n_fft (7680 = 2^9*3*5) isn't a power of two, so this has its own mixed-radix FFT (radix 2/3/5, Stockham).
  function makeFFT(n) {
    const fac = []; let t = n; for (const r of [5, 3, 2]) while (t % r === 0) { fac.push(r); t /= r; }
    if (t !== 1) throw new Error('FFT size ' + n + ' not supported');
    const stages = []; let len = n, s = 1;
    for (const r of fac) {
      const m = len / r, wr = new Float64Array(r * r), wi = new Float64Array(r * r), tr = new Float64Array(m * r), ti = new Float64Array(m * r);
      for (let u = 0; u < r; u++) for (let k = 0; k < r; k++) { const a = -2 * Math.PI * ((u * k) % r) / r; wr[u * r + k] = Math.cos(a); wi[u * r + k] = Math.sin(a); }
      for (let p = 0; p < m; p++) for (let u = 0; u < r; u++) { const a = -2 * Math.PI * p * u / len; tr[p * r + u] = Math.cos(a); ti[p * r + u] = Math.sin(a); }
      stages.push({ r, m, s, wr, wi, tr, ti }); len = m; s *= r;
    }
    const yr = new Float64Array(n), yi = new Float64Array(n), gr = new Float64Array(5), gi = new Float64Array(5);
    return (xr, xi) => {                                              // in place, forward, Float64Array in
      let ar = xr, ai = xi, br = yr, bi = yi;
      for (const { r, m, s, wr, wi, tr, ti } of stages) {
        for (let p = 0; p < m; p++) for (let q = 0; q < s; q++) {
          for (let k = 0; k < r; k++) { const idx = q + s * (p + k * m); gr[k] = ar[idx]; gi[k] = ai[idx]; }
          for (let u = 0; u < r; u++) {
            let sr = 0, si = 0;
            for (let k = 0; k < r; k++) { const cr = wr[u * r + k], ci = wi[u * r + k]; sr += gr[k] * cr - gi[k] * ci; si += gr[k] * ci + gi[k] * cr; }
            const c = tr[p * r + u], d = ti[p * r + u], o = q + s * (r * p + u);
            br[o] = sr * c - si * d; bi[o] = sr * d + si * c;
          }
        }
        let tmp = ar; ar = br; br = tmp; tmp = ai; ai = bi; bi = tmp;
      }
      if (ar !== xr) { xr.set(ar); xi.set(ai); }
    };
  }

  // Chunks of 255 hops (256 frames). Each chunk keeps its middle and drops n_fft/2 samples at both ends, like UVR.
  // Streams sink(vocals:[L,R], instrumental:[L,R], startSample); instrumental = mix - vocals.
  async function separateMdx(pcm, session, cfg, onProgress, sink, pause = 0, ye = 0) {
    ye = ye || 16;                                                    // always give the UI a turn: this DSP is heavy even on a fast phone
    const NF = cfg.nfft, H = 1024, DF = cfg.dimF, DT = cfg.dimT || 256, half = NF >> 1, chunk = H * (DT - 1), gen = chunk - NF;
    const len = pcm[0].length, nChunks = Math.max(1, Math.ceil(len / gen)), fftN = makeFFT(NF);
    const w = new Float64Array(NF); for (let i = 0; i < NF; i++) w[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / NF);
    const env = new Float64Array(chunk);                              // sum of squared windows, for the inverse STFT
    for (let t = 0; t < DT; t++) for (let i = 0; i < NF; i++) { const q = t * H - half + i; if (q >= 0 && q < chunk) env[q] += w[i] * w[i]; }
    const re = new Float64Array(NF), im = new Float64Array(NF), X = new Float32Array(4 * DF * DT), acc = [new Float32Array(chunk), new Float32Array(chunk)];
    const inName = session.inputNames[0], outName = session.outputNames[0];
    for (let j = 0; j < nChunks; j++) {
      const base = j * gen - half; X.fill(0);
      for (let t = 0; t < DT; t++) {                                  // L in the real part, R in the imaginary part: one FFT does both channels
        const st = t * H - half;
        for (let i = 0; i < NF; i++) {
          let q = st + i; if (q < 0) q = -q; else if (q >= chunk) q = 2 * (chunk - 1) - q;   // reflect padding (center=True)
          const a = base + q, ok = a >= 0 && a < len;
          re[i] = (ok ? pcm[0][a] : 0) * w[i]; im[i] = (ok ? pcm[1][a] : 0) * w[i];
        }
        fftN(re, im);
        for (let k = 3; k < DF; k++) {                                // split the two real signals back apart
          const a = re[k], b = im[k], c2 = re[NF - k], d = im[NF - k];
          X[(0 * DF + k) * DT + t] = (a + c2) / 2; X[(1 * DF + k) * DT + t] = (b - d) / 2;          // L re, L im   (lowest 3 bins stay zero, like UVR)
          X[(2 * DF + k) * DT + t] = (b + d) / 2;  X[(3 * DF + k) * DT + t] = (c2 - a) / 2;          // R re, R im
        }
        if (ye && (t + 1) % ye === 0) await tick();
      }
      const res = await session.run({ [inName]: new ort.Tensor('float32', X.slice(), [1, 4, DF, DT]) }), Y = res[outName].data;
      await tick();
      acc[0].fill(0); acc[1].fill(0);
      for (let t = 0; t < DT; t++) {
        re.fill(0); im.fill(0);
        for (let k = 0; k < DF; k++) {
          const Ar = Y[k * DT + t], Ai = k ? Y[(DF + k) * DT + t] : 0, Br = Y[(2 * DF + k) * DT + t], Bi = k ? Y[(3 * DF + k) * DT + t] : 0;
          const zr = Ar - Bi, zi = Ai + Br;                           // Z = A + iB, so one inverse gives L (real) and R (imaginary)
          re[k] = zr; im[k] = -zi;                                    // conj for inverse-via-forward
          if (k > 0) { re[NF - k] = Ar + Bi; im[NF - k] = Ai - Br; }  // conj of Z[NF-k] = Ar+Bi + i(Ai-Br)
        }
        fftN(re, im);
        const st = t * H - half, o0 = acc[0], o1 = acc[1];
        for (let i = 0; i < NF; i++) { const q = st + i; if (q >= 0 && q < chunk) { const g = w[i] / NF; o0[q] += re[i] * g; o1[q] -= im[i] * g; } }
        if (ye && (t + 1) % ye === 0) await tick();
      }
      for (const r of Object.values(res)) r.dispose && r.dispose();
      const start = j * gen, n = Math.min(gen, len - start);
      const voc = acc.map(a => { const o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = a[half + i] / Math.max(env[half + i], 1e-8) * cfg.comp; return o; });
      const ins = voc.map((v, c) => { const o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = pcm[c][start + i] - v[i]; return o; });
      if (cfg.swap) sink(ins, voc, start); else sink(voc, ins, start);   // swap: the model outputs the instrumental
      onProgress && onProgress((j + 1) / nChunks);
      await tick(); if (pause) await new Promise(r => setTimeout(r, pause));
    }
  }

