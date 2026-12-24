
/* Sound Search: find songs by describing how they sound, and a map of the library's moods. */
(() => {
  // TOKENS START (tools/npu/clap2_tokens.js checks this part against the authors' tokenizer when the model is built)
  // The text model's words: GPT-2's byte pairs (r50k_base). The file lists every piece as "base64 rank", best merge first.
  const readRanks = txt => { const m = new Map(); for (const l of txt.split('\n')) { const i = l.indexOf(' '); if (i > 0) m.set(atob(l.slice(0, i)), +l.slice(i + 1)); } return m; };
  const TOK_RE = /'s|'t|'re|'ve|'m|'ll|'d| ?\p{L}+| ?\p{N}+| ?[^\s\p{L}\p{N}]+|\s+(?!\S)|\s+/gu;
  function toIds(ranks, text) {                                         // -> token ids, with the start and end marks
    const ids = [50259], enc = new TextEncoder();
    for (const w of String(text).match(TOK_RE) || []) {
      const p = Array.from(enc.encode(w), b => String.fromCharCode(b));
      while (p.length > 1) {
        let at = -1, best = Infinity;
        for (let i = 0; i + 1 < p.length; i++) { const r = ranks.get(p[i] + p[i + 1]); if (r < best) { best = r; at = i; } }
        if (at < 0) break;
        p.splice(at, 2, p[at] + p[at + 1]);
      }
      for (const x of p) ids.push(ranks.get(x));
    }
    ids.push(50257); return ids;
  }
  // TOKENS END

  // ---------- the models ----------
  // LAION CLAP2-M (Apache 2.0) hears 15 seconds of a song, or reads a sentence, and answers with 640 numbers; a song and a sentence that
  // describes it get numbers that point the same way. The audio file also holds LAION's 42 music emotion heads (CC BY 4.0). Both files
  // are built by tools/npu/clap2_export.py. Everything runs on the phone. App only.
  const K = window.PPVocals && window.PPVocals._kit; if (!K || !K.NATIVE) return;
  const { NP } = K, REL = 'https://github.com/MyMan577/Terrifying-Press/releases/download/clap2-1/';
  const FILES = { ss_audio: [REL + 'clap2m_audio.onnx', 'the listening model'], ss_text: [REL + 'clap2m_text.onnx', 'the reading model'] };
  const WORDS = 'https://huggingface.co/laion/clap2-medium-audioxl-s1B/resolve/main/open_clip_tiktoken/r50k_base.tiktoken';
  const D = 640, H = 42, WIN = 480960, RATE = 32000, TXT = 64, MAX_MIN = 15;   // songs over 15 minutes are skipped: decoding one whole takes too much memory
  const AROUSAL = 40, VALENCE = 41;
  // The emotion heads worth showing, as words for a song (the unsure ones, like envy or shame, are left out), each with its color's hue
  const FEEL = { 0: ['tender', 335], 1: ['playful', 45], 2: ['angry', 5], 4: ['majestic', 265], 6: ['focused', 190], 8: ['thoughtful', 205], 10: ['at ease', 150], 13: ['tense', 15],
    15: ['joyful', 52], 18: ['weary', 225], 19: ['eerie', 285], 21: ['hopeful', 85], 23: ['lovestruck', 325], 25: ['trippy', 300], 27: ['longing', 240], 28: ['menacing', 355],
    29: ['aching', 230], 30: ['blissful', 170], 31: ['confident', 30], 32: ['soothing', 160], 33: ['sad', 218], 37: ['cheeky', 38], 38: ['grateful', 130], 39: ['triumphant', 60] };
  const ls = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) {} return null; };
  const have = async k => { try { return !!(await NP.exists({ id: k })).ready; } catch (e) { return false; } };
  const ready = async () => (await have('ss_audio')) && (await have('ss_text')) && !!(await K.idbGet('ss_words'));
  async function install(status) {
    const names = Object.keys(FILES);
    for (let i = 0; i < names.length; i++) {
      const k = names[i], [url, nm] = FILES[k]; if (await have(k)) continue;
      const say = t => { const m = /(\d+)%/.exec(t); status('Downloading ' + nm + ' (' + (i + 1) + ' of ' + names.length + ')' + (m ? ' ' + m[1] + '%' : '\u2026'), m ? (i + m[1] / 100) / names.length : i / names.length); };
      say(''); await K.nativeFetch(k, url, say);
    }
    if (!(await K.idbGet('ss_words'))) {
      if (window.ppNet && !ppNet.ok('models')) throw new Error('Cannot download the word list. ' + ppNet.why('models'));
      status('Downloading the word list\u2026', 1); await K.fetchPart('ss_words', WORDS, null, false);
    }
  }
  // One model in memory at a time per job; each is let go when it has been quiet for a while.
  const open = {}, timers = {};
  const load = async id => { clearTimeout(timers[id]); if (!open[id]) open[id] = NP.load({ id, nnapi: false, tune: false }).catch(e => { delete open[id]; throw e; }); await open[id]; };
  const letGo = (id, ms) => { clearTimeout(timers[id]); timers[id] = setTimeout(() => { if (open[id]) { delete open[id]; NP.unload({ id }).catch(() => {}); } }, ms); };
  const infer = async (id, f32, dims) => { const r = await NP.run({ id, data: await K.toB64(f32), dims }); return K.fromB64(r.data); };

  // ---------- reading a description ----------
  // The average of 140 very different descriptions, each asked the same three ways ("bank" in tools/npu/clap2_queries.json, printed by
  // clap2_overlap.py). Taking it off a search leaves what is special about it. Measured on 300 songs and 84 other searches: the song that
  // came back most often went from 26% of the searches to 13%, and on 120 songs of similar styles from 44% to 26%.
  const USUAL = Float32Array.from(atob('Af4F/wD/+gcBAAT/Bgb//wKBAAEDBQIACfj//P4G/wP/BgP4BP8EBgIG/QYEBfsF//gBCvwA/v4C/Pz4AQAA/AECA//6AQEBAAH6AP3+A//8+/70//7+AwYD/QcGBQL8/PkBA/v3BgIC/AUAAvkA/QIAAP0A/AT59AMD/voGAgADCgAABQAKAQEG+v0AAAEBBAQF/gAKDQMC+gL/Aw0G+AUFAvsBAP34AvwI+//8/wABAAD8/QAGAAUIAAAFAAD9//4DAvkFCwEC/voE+gb///8B/wD8+PID//4E//4J//r9AAH9AAEA/wECBPgBCv8BBPIBAvj3+AL//wQFAAH7/AIDAf/9+wP6AfgGAP//BQUACgUFAAD/+vkACQD7//8AhwEBBAD+AAf+AQT//v//Av//AAT9+wYCAf8BA/wA//8E+gQEAf4EAAP7Af8AAwAFB/8AAwD/AwMBAAgKAQX8/v8HAP8CCvcCCf3zAQUABAAAAwH+/wD9+wL6/P4ICAD/Cf8B///8AQQDAQAEAAYAAgED+gIEAAL8AgQHAP8PBgb6/vgA/vz/AgEABPX9Agv+/gMIBgD8+v4L/wABBwMIAP/+AQQD/AUN/v8E/fgBAf8B/gD7Bw///AEFCv8G/QgA9wL2Avz3AAACAAL9AAUAAAP/A/MB//0BAgP/+QL8Bgb9+wP49wEC/QQB/wcHAgD8AQsAAP7+CAX8+wL+/Pb/9gAA9gIBAf/2BAMA/wAIAv4FBgMBAwQFDAMFAAH6AAD8BAH8c/4AAQD/AP/9/f0B/AEBBf8A/v74//0CBPn8/gIAA/8AB/8AAAIA+wj+//8EBwD8A/r8BAAAAgH/AP0C+w=='), c => ((c.charCodeAt(0) << 24) >> 24) * 0.00394419);
  let ranks = null; const asked = new Map();
  const sentence = q => { q = q.trim().replace(/\s+/g, ' '); return q[0].toUpperCase() + q.slice(1) + (/[.!?]$/.test(q) ? '' : '.'); };
  async function readText(q) {                                            // -> what the text points at, minus what every description has in common
    const key = q.trim().toLowerCase(); if (asked.has(key)) return asked.get(key);
    if (!ranks) { const b = await K.idbGet('ss_words'); if (!b) throw new Error('The word list is missing. Download Sound Search again.'); ranks = readRanks(new TextDecoder().decode(b)); }
    await load('ss_text');
    try {
      const one = async t => {
        const ids = toIds(ranks, t), x = new Float32Array(TXT).fill(50258), n = Math.min(TXT, ids.length);
        for (let i = 0; i < n; i++) x[i] = ids[i]; if (ids.length > TXT) x[TXT - 1] = 50257;
        return infer('ss_text', x, [1, TXT]);
      };
      // Asked three ways and averaged, less what every description has in common. Without that last part a few songs sit close to any
      // sentence at all and turn up in every search: see USUAL.
      const p = q.trim().replace(/[.!?]+$/, ''), v = new Float32Array(D);
      for (const t of [sentence(q), 'Music that sounds like ' + p + '.', 'A song with the feeling of ' + p + '.']) { const a = await one(t); for (let i = 0; i < D; i++) v[i] += a[i] / 3; }
      for (let i = 0; i < D; i++) v[i] -= USUAL[i];
      asked.set(key, v); return v;
    } finally { letGo('ss_text', 90000); }
  }

  // ---------- hearing the songs ----------
  // One record per song in the app's model store, "snd_<song id>" (about 2 KB): up to 3 windows of 640 numbers as int8, where each window
  // starts, and the song's average emotion scores. Float32 head: [version, windows, start x3, scale x3, 42 scores], then the int8 numbers.
  const HEAD = 8 + H, songs = new Map(); let loaded = null, skips = {};
  try { skips = JSON.parse(ls('ppSndSkip') || '{}') || {}; } catch (e) {}
  function unpack(b) {
    if (!(b instanceof ArrayBuffer) || b.byteLength < HEAD * 4 + D) return null;
    const f = new Float32Array(b, 0, HEAD), n = f[1]; if (f[0] !== 1 || !(n >= 1 && n <= 3) || b.byteLength !== HEAD * 4 + n * D) return null;
    const q = new Int8Array(b, HEAD * 4), e = new Float32Array(n * D), m = new Float32Array(D); let l = 0;
    for (let w = 0; w < n; w++) for (let i = 0; i < D; i++) { const v = q[w * D + i] * f[5 + w]; e[w * D + i] = v; m[i] += v; }
    for (let i = 0; i < D; i++) l += m[i] * m[i]; l = Math.sqrt(l) || 1; for (let i = 0; i < D; i++) m[i] /= l;
    return { n, at: [f[2], f[3], f[4]], e, m, h: f.slice(8, 8 + H) };
  }
  const loadAll = () => loaded || (loaded = K.idb().then(db => new Promise(res => {
    const q = db.transaction('models').objectStore('models').openCursor(IDBKeyRange.bound('snd_', 'snd_\uffff'));
    q.onsuccess = () => { const c = q.result; if (!c) return res(); const r = unpack(c.value); if (r) songs.set(String(c.key).slice(4), r); c.continue(); };
    q.onerror = () => res();
  })).catch(e => { loaded = null; throw e; }));
  // The song's record from the model's answer: at = where each window starts, o = 682 numbers a window.
  async function keep(t, at, o) {
    const n = at.length; if (!(n >= 1 && n <= 3) || o.length < n * (D + H)) throw new Error('unexpected answer from the listening model');
    const buf = new ArrayBuffer(HEAD * 4 + n * D), f = new Float32Array(buf, 0, HEAD), q = new Int8Array(buf, HEAD * 4);
    f[0] = 1; f[1] = n;
    for (let k = 0; k < n; k++) {
      const b = k * (D + H); let mx = 1e-9;
      for (let i = 0; i < D; i++) mx = Math.max(mx, Math.abs(o[b + i]));
      f[2 + k] = at[k]; f[5 + k] = mx / 127; for (let i = 0; i < D; i++) q[k * D + i] = Math.round(o[b + i] * 127 / mx);
      for (let i = 0; i < H; i++) f[8 + i] += o[b + D + i] / n;
    }
    await K.idbPut('snd_' + t.dbId, buf); songs.set(String(t.dbId), unpack(buf)); return true;
  }
  // The app opens a song by itself, only at the windows it listens to, and runs the model there too (SoundHear.java: on the NPU where the
  // phone has a ready-made file for it). A song it cannot open that way is decoded whole by the page, one at a time.
  let turn = Promise.resolve();
  const busy = e => /^busy$/.test(K.errText(e).trim()) || /\bbusy\b/.test(String(e && e.message));
  async function hear(t, npu) {                                           // -> true when heard, false when this song has to be skipped
    let dur = +t.duration || 0; if (!dur) dur = await K.mediaDur(t.url);
    if (dur > MAX_MIN * 60) return false;
    const uri = String(t.nativeUri || '').split('#pp-cue=')[0]; let r = null;
    if (uri && !/^(blob|data|https?):/i.test(uri)) {
      try { r = await NP.soundHear({ uri, dur, npu }); }
      catch (e) { if (busy(e)) throw e; console.warn('sound search reads this song the slow way:', t.title, e); }
    }
    if (!r) {
      const w = turn = turn.catch(() => {}).then(() => windows(t)), l = await w; if (!l) return false;
      const all = new Float32Array(l.length * WIN); l.forEach((x, k) => { all.set(x.w, k * WIN); x.w = null; });
      r = await NP.soundHear({ data: await K.toB64(all), at: l.map(x => x.a), npu });
    }
    if (r.skip) return false; job.accel = r.accel || '';
    return keep(t, r.at, await K.fromB64(r.out));
  }
  async function windows(t) {
    let x = await K.decodeMono(t.url, RATE); const n = x.length; if (n < RATE * 3) return null;
    let from = n <= WIN ? [0] : n < WIN * 2 ? [(n - WIN) >> 1] : n < WIN * 3.5 ? [.15, .85] : [.2, .5, .8];
    if (n >= WIN * 2) from = from.map(p => Math.round((n - WIN) * p));
    const wins = [];
    for (const a of from) {
      let w; if (n >= WIN) w = x.slice(a, a + WIN); else { w = new Float32Array(WIN); for (let o = 0; o < WIN; o += n) w.set(x.subarray(0, Math.min(n, WIN - o)), o); }   // a short clip repeats
      let s = 0; for (let i = 0; i < WIN; i += 16) s += w[i] * w[i]; wins.push({ a: a / RATE, w, rms: Math.sqrt(s / (WIN / 16)) });
    }
    x = null;
    const top = Math.max(...wins.map(w => w.rms)); if (!(top > 1e-4)) return null;   // silence
    return wins.filter(w => w.rms > top * .1);
  }
  const API = () => window.__ppApi, library = () => API() ? API().tracks().filter(t => !t.stem && t.dbId != null && t.url && !t.remoteUrl && !t.cueOf && t.cueStart == null) : [];   // not streams, nor songs inside a whole-album file
  const waiting = () => library().filter(t => !songs.has(String(t.dbId)) && !skips[t.dbId]);
  const job = { on: false, stop: false, done: 0, ms: 0, now: '', err: '', accel: '', prep: '' }; let onJob = () => {};
  const pace = () => job.on && job.done >= 3 ? job.ms / job.done : 0;     // measured: real time per song, rests included
  const eta = left => { const m = pace() * left / 60000; return !m ? '' : m < 1 ? 'under a minute left' : m >= 90 ? 'about ' + Math.round(m / 60) + ' hours left' : 'about ' + Math.round(m) + ' min left'; };
  const LANES = 3;                                                        // two songs being opened while the model hears a third
  async function listen() {
    if (job.on) return; Object.assign(job, { on: true, stop: false, done: 0, ms: 0, err: '', accel: '' }); ls('ppSndOn', '1');
    let bad = 0, fail = null, note = null, told = 0, since = 0; const at = new Set();
    try {
      await loadAll();
      const awake = text => NP.keepAlive({ on: true, title: 'Listening to your songs', text: text || 'Sound Search is getting to know your library' }).catch(() => {}); awake(); onJob();
      // Phones with a ready-made NPU file: it comes once (about 150 MB), unless downloads are switched off. The CPU does it without.
      let npu = await have('ss_audio.onnx.qnn');
      if (!npu && (!window.ppNet || ppNet.ok('models')) && !K.heavy()) {
        try { note = await NP.addListener('progress', e => { const m = e && e.note && /(\d+) of (\d+) MB/.exec(e.note); if (m && job.on && !K.heavy()) { job.prep = 'Getting the NPU version: ' + m[1] + ' of ' + m[2] + ' MB'; onJob(); } }); } catch (e) {}
        try { const r = await NP.soundPrepare({}); npu = !!r.npu; if (r.note) console.warn('sound search runs on the CPU:', r.note); } catch (e) { console.warn(e); }
        job.prep = ''; if (note) { note.remove(); note = null; }
      }
      let quiet = null;
      const lane = async () => {
        for (;;) {
          if (job.stop || fail) return;
          if (K.heavy()) {                                                // two big models at once run out of memory: this one goes until the split is done
            if (!quiet) { job.ms += since ? performance.now() - since : 0; since = 0; quiet = NP.soundStop({}).catch(() => {}); }
            job.now = 'Waiting for the split or transcription to finish'; onJob(); await new Promise(r => setTimeout(r, 2000)); continue;
          }
          if (quiet) { quiet = null; awake(); }                           // the split let the phone sleep again when it finished
          if (!since) since = performance.now();
          const w = waiting().filter(t => !at.has(t.dbId)), t = w[Math.floor(Math.random() * w.length)]; if (!t) return;   // in no order: in library order the first songs heard were all by the same few artists, so early searches had nothing else to pick
          at.add(t.dbId); job.now = t.title || ''; onJob();
          const t0 = performance.now(); let ok = false, again = false;
          try { ok = await hear(t, npu); bad = 0; }
          catch (e) { again = busy(e); if (!again) { console.warn('sound search could not hear', t.title, e); if (++bad >= 4) fail = e; } }
          if (again) { at.delete(t.dbId); await new Promise(r => setTimeout(r, 1000)); continue; }
          if (!ok) { skips[t.dbId] = 1; ls('ppSndSkip', JSON.stringify(skips)); }
          at.delete(t.dbId); const now = performance.now();
          if (ok) job.done++; if (since) { job.ms += now - since; since = now; }
          if (now - told > 15000 && job.done > 2) { told = now; const left = waiting().length; if (left) awake(library().length - left + ' of ' + library().length + ' songs heard, ' + eta(left)); }
          onJob(); await K.tick(); await K.ease(now - t0, 0);             // rests only when the phone is hot
        }
      };
      await Promise.all(Array.from({ length: LANES }, lane)); if (fail) throw fail;
    } catch (e) { job.err = K.errText(e); }
    finally { if (note) note.remove(); job.prep = ''; job.on = false; job.now = ''; NP.soundStop({}).catch(() => {}); if (!K.heavy()) NP.keepAlive({ on: false }).catch(() => {}); onJob(); }
  }

  // ---------- finding ----------
  const dot = (a, b, o) => { let s = 0; for (let i = 0; i < D; i++) s += a[i] * b[o + i]; return s; };
  const known = () => { const tr = API().tracks(), out = []; for (let i = 0; i < tr.length; i++) { const r = !tr[i].stem && songs.get(String(tr[i].dbId)); if (r) out.push({ i, t: tr[i], r }); } return out; };
  const spread = a => { const m = a.reduce((x, y) => x + y, 0) / (a.length || 1); return { m, sd: Math.sqrt(a.reduce((x, y) => x + (y - m) * (y - m), 0) / (a.length || 1)) || 1 }; };
  // Every song scored against v: its average sound, plus a little for its best window (which is also where playback can start).
  function rank(v, mood) {
    const l = known(); if (!l.length) return [];
    for (const s of l) {
      let best = -9, at = 0; for (let w = 0; w < s.r.n; w++) { const c = dot(v, s.r.e, w * D); if (c > best) { best = c; at = s.r.at[w]; } }
      s.raw = .75 * dot(v, s.r.m, 0) + .25 * best; s.at = at;
    }
    const z = spread(l.map(s => s.raw)), A = spread(l.map(s => s.r.h[AROUSAL])), V = spread(l.map(s => s.r.h[VALENCE]));
    for (const s of l) s.z = (s.raw - z.m) / z.sd + .9 * (mood.a || 0) * (s.r.h[AROUSAL] - A.m) / A.sd + .9 * (mood.v || 0) * (s.r.h[VALENCE] - V.m) / V.sd;
    return l.sort((a, b) => b.z - a.z);
  }
  function likeThis(dbId, mood) {                                         // songs that sound like this one: measured from the library's own average, or everything looks alike
    const me = songs.get(String(dbId)), l = known(); if (!me) return [];
    const c = new Float32Array(D); for (const s of l) for (let i = 0; i < D; i++) c[i] += s.r.m[i] / l.length;
    const v = new Float32Array(D); for (let i = 0; i < D; i++) v[i] = me.m[i] - c[i];
    return rank(v, mood).filter(s => String(s.t.dbId) !== String(dbId));
  }
  const feels = (r, n) => Object.keys(FEEL).map(k => [FEEL[k], r.h[k]]).filter(x => x[1] > .5).sort((a, b) => b[1] - a[1]).slice(0, n).map(x => x[0]);

  // ---------- the page ----------
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const IDEAS = ['dreamy synths for a night drive', 'rainy day jazz with a soft piano', 'huge drums and screaming guitars', 'a quiet voice and an acoustic guitar', 'sunny summer party', 'something to fall asleep to',
    'an epic film soundtrack with a choir', 'dusty lo-fi hip hop beat', 'angry rap with heavy bass', 'warm 70s soul', 'video game boss fight', 'Japanese city pop', 'lonely and beautiful strings', 'funky slap bass',
    '80s pop with big synths', 'slow song about heartbreak', 'fast electronic workout music', 'a crowd singing along at a concert', 'spooky and strange', 'music for deep focus', 'a violin solo', 'bright happy ukulele', 'dark techno in a warehouse', 'gospel choir'];
  const SVG = (d, w) => '<svg viewBox="0 0 24 24" width="' + (w || 20) + '" height="' + (w || 20) + '" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
  const I = { wave: '<path d="M3 12h1.5M7.5 8v8M11 5v14M14.5 9v6"/><circle cx="18.5" cy="16.5" r="3"/><path d="M20.8 18.8L22.5 20.5"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', go: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    play: '<path d="M8 5.5v13l11-6.5z" fill="currentColor"/>', add: '<path d="M4 7h11M4 12h11M4 17h6M18 13v7M14.5 16.5h7"/>', like: '<path d="M4 9c3-4 5 4 8 0s5 4 8 0M4 16c3-4 5 4 8 0s5 4 8 0"/>', note: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>' };
  document.head.appendChild(Object.assign(document.createElement('style'), { textContent: `
    #ppss-open{flex:none;width:44px;border-radius:10px;border:1px solid var(--line,#2b2d35);background:var(--bg-elev,#16171b);color:var(--accent,#6ee7d0);display:inline-flex;align-items:center;justify-content:center;cursor:pointer}
    #search-row:has(#ppss-open){display:flex;gap:8px}#search-row:has(#ppss-open) #track-search{flex:1;min-width:0}
    #pp-sound-panel{position:fixed;inset:0;z-index:99980;display:none;flex-direction:column;background:var(--bg,#0c0d10);color:var(--text,#e8e8ea);font:14px/1.45 'Inter',system-ui,sans-serif;padding-top:env(safe-area-inset-top,0px)}
    #pp-sound-panel.open{display:flex}
    #pp-sound-panel button{font:inherit;color:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent}
    #pp-sound-panel [hidden]{display:none!important}
    .ppss-top{display:flex;align-items:center;gap:10px;padding:14px 16px 10px;max-width:760px;width:100%;margin:0 auto;box-sizing:border-box}
    .ppss-top h2{flex:1;min-width:0;margin:0;font-size:18px;font-weight:750;letter-spacing:-.03em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .ppss-x{width:40px;height:40px;border-radius:50%;border:0;background:var(--bg-elev,#16171b);display:inline-flex;align-items:center;justify-content:center}
    .ppss-tabs{display:flex;gap:4px;padding:4px;border-radius:12px;background:var(--bg-elev,#16171b)}
    .ppss-tabs button{border:0;background:transparent;border-radius:9px;padding:7px 10px;white-space:nowrap;font-weight:650;font-size:13px;color:var(--text-dim,#8b8c93)}
    .ppss-tabs button[aria-selected=true]{background:color-mix(in srgb,var(--accent,#6ee7d0) 18%,transparent);color:var(--text,#e8e8ea)}
    .ppss-body{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:4px 16px calc(24px + env(safe-area-inset-bottom,0px));max-width:760px;width:100%;margin:0 auto;box-sizing:border-box}
    .ppss-ask{display:flex;gap:8px;align-items:center;padding:6px 6px 6px 16px;border-radius:18px;border:1.5px solid color-mix(in srgb,var(--accent,#6ee7d0) 45%,transparent);background:var(--bg-elev,#16171b)}
    .ppss-ask input{flex:1;min-width:0;border:0;background:transparent;color:inherit;font:500 16px 'Inter',system-ui,sans-serif;padding:10px 0;outline:0}
    .ppss-ask input::placeholder{color:var(--text-dim,#8b8c93)}
    .ppss-ask button{flex:none;width:44px;height:44px;border-radius:13px;border:0;background:var(--accent,#6ee7d0);color:#06231d!important;display:inline-flex;align-items:center;justify-content:center}
    .ppss-chips{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}
    .ppss-chips button{border:1px solid var(--line,#2b2d35);background:transparent;border-radius:999px;padding:9px 14px;font-size:13px;text-align:left}
    .ppss-chips button[aria-pressed=true]{border-color:var(--accent,#6ee7d0);background:color-mix(in srgb,var(--accent,#6ee7d0) 16%,transparent)}
    .ppss-note{color:var(--text-dim,#8b8c93);font-size:13px;margin:8px 0}
    .ppss-act{display:flex;gap:8px;margin:12px 0 6px}
    .ppss-act button,.ppss-big{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;border-radius:13px;border:1px solid var(--line,#2b2d35);background:var(--bg-elev,#16171b);padding:0 16px;font-weight:650}
    .ppss-act .go,.ppss-big{background:var(--accent,#6ee7d0);border-color:transparent;color:#06231d!important}
    .ppss-row{position:relative;display:flex;align-items:center;gap:12px;width:100%;border:0;background:transparent;padding:9px 0;text-align:left;border-top:1px solid var(--r-line,rgba(255,255,255,.07))}
    .ppss-row>button{border:0;background:transparent;padding:0}
    .ppss-main{flex:1;min-width:0;display:flex;align-items:center;gap:12px;text-align:left}
    .ppss-art{flex:none;width:50px;height:50px;border-radius:10px;overflow:hidden;background:var(--bg-elev,#16171b);display:inline-flex;align-items:center;justify-content:center;color:var(--text-dim,#8b8c93)}
    .ppss-art img{width:100%;height:100%;object-fit:cover}
    .ppss-t{flex:1;min-width:0}.ppss-t b,.ppss-t small{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.ppss-t b{font-weight:650}.ppss-t small{color:var(--text-dim,#8b8c93);font-size:12.5px}
    .ppss-m{display:block;height:4px;border-radius:2px;margin-top:6px;background:color-mix(in srgb,var(--text,#fff) 9%,transparent)}.ppss-m i{display:block;height:100%;border-radius:2px;background:var(--accent,#6ee7d0)}
    .ppss-sim{flex:none;width:44px;height:44px;border-radius:50%;color:var(--text-dim,#8b8c93)!important;display:inline-flex;align-items:center;justify-content:center}
    .ppss-row.now b{color:var(--accent,#6ee7d0)}
    .ppss-job{border:1px solid var(--line,#2b2d35);border-radius:16px;padding:14px;margin:12px 0;background:var(--bg-elev,#16171b)}
    .ppss-job .bar{height:6px;border-radius:3px;background:color-mix(in srgb,var(--text,#fff) 10%,transparent);margin:10px 0;overflow:hidden}.ppss-job .bar i{display:block;height:100%;background:var(--accent,#6ee7d0);width:0;transition:width .4s}
    .ppss-job .r{display:flex;align-items:center;gap:10px}.ppss-job .r>div{flex:1;min-width:0}.ppss-job button{min-height:40px;border-radius:12px;border:1px solid var(--line,#2b2d35);background:transparent;padding:0 14px;font-weight:650}
    .ppss-job small{display:block;color:var(--text-dim,#8b8c93);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .ppss-hero{text-align:center;padding:26px 8px 8px}.ppss-hero svg{color:var(--accent,#6ee7d0)}.ppss-hero h3{font-size:21px;margin:12px 0 6px;letter-spacing:-.02em}.ppss-hero p{color:var(--text-dim,#8b8c93);margin:0 auto 16px;max-width:420px}
    .ppss-mapwrap{position:relative;width:100%;height:min(54vh,54dvh,720px);min-height:260px;border-radius:20px;overflow:hidden;background:radial-gradient(120% 90% at 80% 10%,#2b2440 0,transparent 60%),radial-gradient(120% 90% at 10% 90%,#0f2a33 0,transparent 60%),#08090c;border:1px solid var(--line,#2b2d35)}
    .ppss-mapwrap canvas{position:absolute;inset:0;width:100%;height:100%;touch-action:none}
    .ppss-mapwrap span{position:absolute;font-size:11.5px;font-weight:650;color:#ffffff9c;pointer-events:none;letter-spacing:.02em}
    .ppss-mapwrap .ppss-kinds{position:absolute;inset:0;pointer-events:none}.ppss-mapwrap.eight>span{display:none}
    #pp-sound-panel .ppss-kinds button{position:absolute;pointer-events:auto;min-width:64px;min-height:44px;padding:0 10px;border:0;background:transparent;font-size:13px;font-weight:700;color:hsl(var(--h),85%,72%);text-shadow:0 1px 4px #000}
    #pp-sound-panel .ppss-kinds button[aria-pressed=true]{color:#fff;text-decoration:underline;text-decoration-color:hsl(var(--h),85%,65%);text-decoration-thickness:3px;text-underline-offset:5px}
    .ppss-body.map{display:flex;flex-direction:column}
    @media (orientation:landscape) and (max-height:520px){.ppss-top{padding:8px 16px 6px}.ppss-mapwrap{height:calc(100dvh - 78px);min-height:180px}}
  ` }));
  const box = document.createElement('div'); box.id = 'pp-sound-panel'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'Sound Search');
  box.innerHTML = '<div class="ppss-top"><h2>Sound Search</h2><div class="ppss-tabs" role="tablist"><button type="button" role="tab" data-tab="find" aria-selected="true">Describe</button><button type="button" role="tab" data-tab="map" aria-selected="false">Mood map</button></div>' +
    '<button type="button" class="ppss-x" id="ppss-close" aria-label="Close">' + SVG(I.x) + '</button></div>' +
    '<div class="ppss-body"><div id="ppss-get" hidden></div><div id="ppss-job" class="ppss-job" hidden></div>' +
    '<div id="ppss-find" hidden><form class="ppss-ask"><input type="text" enterkeyhint="search" autocomplete="off" maxlength="200" aria-label="Describe a sound" placeholder="Describe a sound"><button type="submit" aria-label="Find songs">' + SVG(I.go, 22) + '</button></form>' +
    '<div class="ppss-chips" id="ppss-ideas"></div><div id="ppss-out"></div></div>' +
    '<div id="ppss-map" hidden><div class="ppss-mapwrap"><canvas></canvas><span style="top:10px;left:50%;transform:translateX(-50%)">Energetic</span><span style="bottom:10px;left:50%;transform:translateX(-50%)">Calm</span>' +
    '<span style="left:10px;top:50%;transform:translateY(-50%)">Dark</span><span style="right:10px;top:50%;transform:translateY(-50%)">Bright</span><div class="ppss-kinds" hidden></div></div><div class="ppss-chips" style="margin:10px 0 0"><button type="button" id="ppss-eight" aria-pressed="false">Eight moods</button></div><div id="ppss-pick"></div></div></div>';
  document.body.appendChild(box);
  const $ = s => box.querySelector(s), body = $('.ppss-body'), out = $('#ppss-out'), inp = $('.ppss-ask input'), cv = $('canvas'), pick = $('#ppss-pick');
  let tab = 'find', isReady = false, shown = [], mood = { a: 0, v: 0 }, last = null, token = 0;

  const art = t => { let s = null; try { s = window.__ppThumbSrc && window.__ppThumbSrc(t); } catch (e) {} return '<span class="ppss-art">' + (s ? '<img alt="" loading="lazy" decoding="async" src="' + esc(s) + '">' : SVG(I.note, 22)) + '</span>'; };
  const rows = (l, max) => {
    const top = l.length ? l[0].z : 1, low = Math.min(0, top - 2), cur = API().currentIndex();
    return l.slice(0, max).map(s => '<div class="ppss-row' + (s.i === cur ? ' now' : '') + '"><button type="button" class="ppss-main" data-play="' + s.i + '">' + art(s.t) + '<span class="ppss-t"><b>' + esc(s.t.title) + '</b><small>' +
      esc([s.t.artist].concat(feels(s.r, 2).map(f => f[0])).filter(Boolean).join(' \u00b7 ')) + '</small>' + (s.z != null ? '<span class="ppss-m"><i style="width:' + Math.round(100 * Math.max(.04, Math.min(1, (s.z - low) / (top - low || 1)))) + '%"></i></span>' : '') +
      '</span></button><button type="button" class="ppss-sim" data-sim="' + s.i + '" aria-label="Songs that sound like ' + esc(s.t.title) + '">' + SVG(I.like) + '</button></div>').join('');
  };
  const acts = n => '<div class="ppss-act"><button type="button" class="go" data-all="1">' + SVG(I.play, 18) + 'Play ' + n + '</button><button type="button" data-save="1">' + SVG(I.add, 18) + 'Save as playlist</button></div>';
  function play(list, i, at) {
    const A = API(), t = A.tracks()[i]; if (!t) return; A.play(i, list.map(s => s.i));
    if (at > 1) {                                                       // start at the part that fits: once, when this song starts to play
      const el = document.getElementById(t.kind === 'video' ? 'video-el' : 'audio'); if (!el) return;
      const f = () => { el.removeEventListener('playing', f); clearTimeout(tm); const c = A.tracks()[A.currentIndex()]; if (c && c.dbId === t.dbId) el.currentTime = at; }, tm = setTimeout(() => el.removeEventListener('playing', f), 8000);
      el.addEventListener('playing', f);
    }
  }
  function save(list, name) {
    const A = API(), pl = A.createPlaylist(name); pl.order = list.map(s => s.t.dbId);
    list.forEach(s => A.addToPlaylist(s.t.dbId, pl.id)); A.commitPlaylists(); return pl;
  }
  const cut = l => { const n = l.findIndex(s => s.z < 1.1); return l.slice(0, Math.max(5, Math.min(20, n < 0 ? l.length : n))); };   // the ones that stand out, never fewer than 5

  // ---- Describe ----
  function ideas() { const a = IDEAS.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } $('#ppss-ideas').innerHTML = a.slice(0, 6).map(t => '<button type="button" data-idea="' + esc(t) + '">' + esc(t[0].toUpperCase() + t.slice(1)) + '</button>').join(''); }
  function showFound() {
    if (!last) return;
    const l = last.sim != null ? likeThis(last.sim, mood) : rank(last.v, mood);
    if (!l.length) { out.innerHTML = '<p class="ppss-note">No songs heard yet. Let Sound Search listen to a few first.</p>'; return; }
    shown = cut(l); shown.name = last.name; last.n = l.length; const left = waiting().length;
    const M = (k, d, t) => '<button type="button" data-mood="' + k + d + '" aria-pressed="' + (mood[k] === d) + '">' + t + '</button>';
    out.innerHTML = '<p class="ppss-note" role="status">' + (left ? '<b>Only ' + l.length + ' of your ' + (l.length + left) + ' songs were searched.</b> The rest still have to be heard, and results get more varied as they are. ' : '') + esc(last.head) + (l[0].z < 2 && known().length > 60 && !mood.a && !mood.v ? ' Nothing stands out for that, so these are the closest.' : '') + '</p>' +
      '<div class="ppss-chips" id="ppss-more" style="margin:6px 0" hidden><button type="button" data-again="1"></button></div><div class="ppss-chips" style="margin:6px 0">' + M('a', -1, 'Calmer') + M('a', 1, 'More energy') + M('v', -1, 'Darker') + M('v', 1, 'Brighter') + '</div>' + acts(shown.length) + rows(shown, 30);
  }
  async function find(q) {
    q = String(q || '').trim(); if (!q) return; inp.value = q; inp.blur(); $('#ppss-ideas').hidden = true; mood = { a: 0, v: 0 };
    const me = ++token; out.innerHTML = '<p class="ppss-note" role="status">Finding songs that sound like that\u2026</p>';
    try {
      const v = await readText(q); if (me !== token) return;
      last = { v, name: q[0].toUpperCase() + q.slice(1, 48), head: 'Closest in sound first. Tap a song to start at the part that fits.' }; showFound();
    } catch (e) { console.error(e); if (me === token) out.innerHTML = '<p class="ppss-note">Search failed: ' + esc(K.errText(e)) + '</p>'; }
  }
  function similar(i) {
    const t = API().tracks()[i]; if (!t) return; token++; mood = { a: 0, v: 0 }; setTab('find'); $('#ppss-ideas').hidden = true; inp.value = '';
    last = { sim: t.dbId, name: 'Sounds like ' + t.title, head: 'Songs that sound like \u201c' + t.title + '\u201d.' }; showFound(); body.scrollTop = 0;
  }

  // ---- Mood map ----
  // Left to right: dark to bright. Bottom to top: calm to energetic. Each song is a light in the color of its strongest feeling.
  // "Eight moods" (off at first, remembered): the map is cut into eight slices round its middle, the same ring as Beat Buddies' types
  // (www/games/beats/core.js). Lights take their slice's color, and tapping a name picks everything in it. [name, hue, where its name sits]
  const KINDS = [['Angry', 354, 'left:4px;top:4px'], ['Hyped', 26, 'left:50%;top:4px;transform:translateX(-50%)'], ['Joyful', 46, 'right:4px;top:4px'], ['Playful', 78, 'right:4px;top:50%;transform:translateY(-50%)'],
    ['Mellow', 156, 'right:4px;bottom:4px'], ['Dreamy', 190, 'left:50%;bottom:4px;transform:translateX(-50%)'], ['Blue', 226, 'left:4px;bottom:4px'], ['Eerie', 278, 'left:4px;top:50%;transform:translateY(-50%)']];
  const kindOf = d => (Math.round((Math.atan2(.5 - d.y, .5 - d.x) / Math.PI * 180 - 45) / 45) + 8) % 8, kinds = $('.ppss-kinds');
  let eight = ls('ppSndEight') === '1';
  kinds.innerHTML = KINDS.map((k, i) => '<button type="button" data-kind="' + i + '" aria-pressed="false" style="--h:' + k[1] + ';' + k[2] + '">' + k[0] + '</button>').join('');
  const markKind = n => kinds.querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-pressed', String(i === n)));
  function setEight(on) { eight = on; kinds.hidden = !on; $('.ppss-mapwrap').classList.toggle('eight', on); $('#ppss-eight').setAttribute('aria-pressed', String(on)); markKind(-1); }
  let dots = [], path = null, sel = null, born = 0, raf = 0;
  function place() {
    const l = known(), pos = k => { const a = l.map(s => s.r.h[k]).sort((x, y) => x - y), z = spread(a); return v => { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < v) lo = m + 1; else hi = m; }
      const r = a.length > 1 ? lo / (a.length - 1) : .5, g = 1 / (1 + Math.exp(-1.5 * (v - z.m) / z.sd)); return .06 + .88 * (.55 * r + .45 * g); }; };   // half by order, half by distance: spread out, but clusters stay clusters
    const X = pos(VALENCE), Y = pos(AROUSAL);
    dots = l.map(s => { const f = feels(s.r, 1)[0]; return Object.assign(s, { x: X(s.r.h[VALENCE]), y: 1 - Y(s.r.h[AROUSAL]), hue: f ? f[1] : 200, sat: f ? 90 : 12 }); });
  }
  const glow = {}; const sprite = (h, s) => { const k = h + '/' + s; if (glow[k]) return glow[k]; const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, 'hsla(' + h + ',' + s + '%,86%,1)'); r.addColorStop(.16, 'hsla(' + h + ',' + s + '%,68%,.95)'); r.addColorStop(.36, 'hsla(' + h + ',' + s + '%,58%,.28)'); r.addColorStop(1, 'hsla(' + h + ',' + s + '%,50%,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return glow[k] = c; };
  function draw() {
    raf = 0; if (tab !== 'map' || !box.classList.contains('open')) return;
    const w = cv.clientWidth, h = cv.clientHeight, dpr = Math.min(3, window.devicePixelRatio || 1); if (!w || !h) return;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    const g = cv.getContext('2d'), now = performance.now(), k = Math.min(1, (now - born) / 800), e = 1 - Math.pow(1 - k, 3); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    g.strokeStyle = 'rgba(255,255,255,.07)'; g.lineWidth = 1; g.beginPath(); if (!eight) { g.moveTo(w / 2, 34); g.lineTo(w / 2, h - 34); g.moveTo(52, h / 2); g.lineTo(w - 52, h / 2); g.stroke(); }
    const size = Math.max(13, Math.min(30, 260 / Math.sqrt(dots.length + 40) * 1.6)), cur = API().currentIndex(), on = sel && sel.set;
    if (eight) { g.beginPath(); for (let i = 0; i < 8; i++) { const t = (i + .5) * Math.PI / 4, c = Math.cos(t), q = Math.sin(t), l = .5 / Math.max(Math.abs(c), Math.abs(q)); g.moveTo((.5 + c * .05) * w, (.5 + q * .05) * h); g.lineTo((.5 + c * l) * w, (.5 + q * l) * h); } g.stroke(); }
    g.globalCompositeOperation = 'lighter';
    for (const d of dots) { const x = (.5 + (d.x - .5) * e) * w, y = (.5 + (d.y - .5) * e) * h, s = on && on.has(d.i) ? size * 1.5 : size; g.globalAlpha = on && !on.has(d.i) ? .28 : .95; g.drawImage(eight ? sprite(KINDS[kindOf(d)][1], 90) : sprite(d.hue, d.sat), x - s, y - s, s * 2, s * 2); }
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    const p = dots.find(d => d.i === cur); if (p) { g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.arc((.5 + (p.x - .5) * e) * w, (.5 + (p.y - .5) * e) * h, size * .62, 0, 7); g.stroke(); }
    if (path && path.length > 1) { g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 2.5; g.lineJoin = g.lineCap = 'round'; g.setLineDash(sel ? [1, 7] : []); g.beginPath(); path.forEach((q, i) => i ? g.lineTo(q[0] * w, q[1] * h) : g.moveTo(q[0] * w, q[1] * h)); if (sel && sel.loop) g.closePath(); g.stroke(); g.setLineDash([]); }
    if (k < 1) redraw();
  }
  const redraw = () => { if (!raf) raf = requestAnimationFrame(draw); };
  const areaName = l => { const x = l.reduce((a, d) => a + d.x, 0) / l.length, y = 1 - l.reduce((a, d) => a + d.y, 0) / l.length, A = y > .6 ? 'energetic' : y < .4 ? 'calm' : '', V = x > .6 ? 'bright' : x < .4 ? 'dark' : ''; const n = [A, V].filter(Boolean).join(' and '); return n ? n[0].toUpperCase() + n.slice(1) : 'In between'; };
  function hint() { markKind(-1); pick.innerHTML = '<p class="ppss-note">' + (dots.length ? (eight ? 'Tap a mood for its songs, or a light for one song.' : 'Tap a light for its song.') + ' Circle an area to play what\u2019s inside. Or draw a line and the music follows it.' : 'Songs show up here as Sound Search hears them.') + '</p>'; }
  function ended() {
    const w = cv.clientWidth, h = cv.clientHeight, P = path.map(p => [p[0] * w, p[1] * h]); let len = 0; for (let i = 1; i < P.length; i++) len += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
    if (len < 22) {                                                     // a tap: the nearest light
      const q = P[0]; let b = null, bd = 34; for (const d of dots) { const r = Math.hypot(d.x * w - q[0], d.y * h - q[1]); if (r < bd) { bd = r; b = d; } }
      path = null; if (!b) { sel = null; hint(); return redraw(); }
      sel = { set: new Set([b.i]) }; delete b.z; b.at = 0; shown = [b]; shown.name = b.t.title; pick.innerHTML = rows(shown, 1) + '<p class="ppss-note">' + esc((eight ? [KINDS[kindOf(b)][0].toLowerCase()] : []).concat(feels(b.r, 4).map(f => f[0])).filter((x, i, a) => a.indexOf(x) === i).join(', ') || 'No single feeling stands out.') + '</p>'; return redraw();
    }
    const gap = Math.hypot(P[0][0] - P[P.length - 1][0], P[0][1] - P[P.length - 1][1]), loop = gap < Math.max(40, len * .22); let l = [];
    if (loop) l = dots.filter(d => { const x = d.x * w, y = d.y * h; let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > y) !== (P[j][1] > y) && x < (P[j][0] - P[i][0]) * (y - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; });
    else {                                                              // a journey: the nearest unused song at each step along the line
      const n = Math.min(20, Math.max(6, Math.round(len / 26)), dots.length), used = new Set(); let seg = 1, walked = 0;
      for (let s = 0; s < n; s++) {
        const goal = n > 1 ? len * s / (n - 1) : 0; let sl = Math.hypot(P[seg][0] - P[seg - 1][0], P[seg][1] - P[seg - 1][1]);
        while (seg < P.length - 1 && walked + sl < goal) { walked += sl; seg++; sl = Math.hypot(P[seg][0] - P[seg - 1][0], P[seg][1] - P[seg - 1][1]); }
        const f = sl ? Math.min(1, Math.max(0, (goal - walked) / sl)) : 0, x = P[seg - 1][0] + (P[seg][0] - P[seg - 1][0]) * f, y = P[seg - 1][1] + (P[seg][1] - P[seg - 1][1]) * f; let b = null, bd = 1e9;
        for (const d of dots) { if (used.has(d.i)) continue; const r = Math.hypot(d.x * w - x, d.y * h - y); if (r < bd) { bd = r; b = d; } }
        if (b && bd < Math.max(w, h) * .22) { used.add(b.i); l.push(b); }
      }
    }
    if (!l.length) { path = null; sel = null; hint(); const n = pick.querySelector('p'); if (n && dots.length) n.textContent = 'No songs there. Try a bigger circle or another spot.'; return redraw(); }
    picked(l, loop, loop ? areaName(l) + ' songs' : 'From ' + areaName(l.slice(0, 1)).toLowerCase() + ' to ' + areaName(l.slice(-1)).toLowerCase());
  }
  function picked(l, area, name) {
    l.forEach(d => { delete d.z; d.at = 0; });
    if (area) for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; }   // an area has no order: shuffled
    sel = { set: new Set(l.map(d => d.i)), loop: area }; shown = l; shown.name = name;
    pick.innerHTML = '<p class="ppss-note">' + esc(name) + '</p>' + acts(l.length) + rows(l, 60); redraw();
  }
  function pickKind(n) {
    const l = dots.filter(d => kindOf(d) === n); path = sel = null; hint();
    if (l.length) { picked(l, true, KINDS[n][0] + ' songs'); markKind(n); } else { if (dots.length) pick.querySelector('p').textContent = 'No ' + KINDS[n][0].toLowerCase() + ' songs yet.'; redraw(); }
  }
  const at = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };
  cv.addEventListener('pointerdown', e => { if (!dots.length || e.button) return; try { cv.setPointerCapture(e.pointerId); } catch (x) {} sel = null; markKind(-1); path = [at(e)]; cv._pid = e.pointerId; redraw(); });
  cv.addEventListener('pointermove', e => { if (cv._pid !== e.pointerId || !path) return; const p = at(e), q = path[path.length - 1]; if (Math.hypot((p[0] - q[0]) * cv.clientWidth, (p[1] - q[1]) * cv.clientHeight) > 3) { path.push([Math.max(0, Math.min(1, p[0])), Math.max(0, Math.min(1, p[1]))]); redraw(); } });
  cv.addEventListener('pointerup', e => { if (cv._pid !== e.pointerId) return; cv._pid = null; if (path) ended(); });
  cv.addEventListener('pointercancel', () => { cv._pid = null; path = null; redraw(); });
  addEventListener('resize', () => redraw()); setEight(eight);

  // ---- the state of things ----
  let jobAt = -1;
  function drawJob() {
    const el = $('#ppss-job'), left = isReady ? waiting().length : 0, n = isReady ? library().filter(t => songs.has(String(t.dbId))).length : 0; el.hidden = !isReady || (!left && !job.on && !job.err);
    if (!el.hidden) {
      if (!el.firstChild) { el.innerHTML = '<div class="r"><div><b></b><small></small><small></small></div><button type="button" data-job="1"></button></div><div class="bar"><i></i></div>'; }
      el.querySelector('b').textContent = n + ' of ' + (n + left) + ' songs heard';
      const [s1, s2] = el.querySelectorAll('small'), p = pace();
      // the time left has its own line: after a long song title it was cut off
      const cap = t => t[0].toUpperCase() + t.slice(1); s1.textContent = job.on ? job.prep || (p && !K.heavy() ? cap(eta(left)) + ' \u00b7 ' + (p < 9950 ? (p / 1000).toFixed(1) : Math.round(p / 1000)) + ' s a song' + (/NPU/.test(job.accel) ? ' on the NPU' : '') : 'Working out how long it takes\u2026') : job.err ? 'Stopped: ' + job.err : left + ' song' + (left === 1 ? ' is' : 's are') + ' waiting to be heard';
      s2.textContent = job.on ? job.now || 'Starting\u2026' : ''; s2.hidden = !job.on || !!job.prep;
      el.querySelector('button').textContent = job.on ? 'Pause' : n ? 'Continue' : 'Start'; el.querySelector('.bar i').style.width = (100 * n / Math.max(1, n + left)) + '%';
    }
    const more = $('#ppss-more'), extra = last && last.n ? n - last.n : 0;   // heard since these results were made: offered, not swapped in under a finger
    if (more) { more.hidden = extra < 1 || (left > 0 && extra < Math.max(5, last.n * .1)); more.firstChild.textContent = 'Search again with ' + extra + ' more song' + (extra === 1 ? '' : 's'); }
    if (tab === 'map' && !path && !sel && n !== jobAt && box.classList.contains('open')) { place(); hint(); redraw(); }
    jobAt = n;
  }
  onJob = drawJob;
  function drawGet(msg, frac) {
    const g = $('#ppss-get'); g.hidden = isReady; $('#ppss-find').hidden = !isReady || tab !== 'find'; $('#ppss-map').hidden = !isReady || tab !== 'map'; box.querySelector('.ppss-tabs').hidden = !isReady; if (isReady) return;
    g.innerHTML = '<div class="ppss-hero">' + SVG(I.wave, 58) + '<h3>Find songs by how they sound</h3><p>Type something like \u201cdreamy synths for a night drive\u201d and get the songs in your library that sound like it. Titles and tags don\u2019t matter: an AI on your phone listens to the music itself.</p>' +
      (msg ? '<div class="ppss-job"><b role="status">' + esc(msg) + '</b><div class="bar"><i style="width:' + Math.round(100 * (frac || 0)) + '%"></i></div></div>' : '<button type="button" class="ppss-big" data-get="1">Download it (about 330 MB)</button><p style="margin-top:14px">One download. Your music never leaves the phone.</p>') + '</div>';
  }
  function setTab(t) {
    tab = t; box.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === t))); drawGet();
    if (t === 'map' && isReady) { place(); path = sel = null; born = performance.now(); hint(); redraw(); }
  }
  let getting = false;
  async function get() {
    if (getting) return; getting = true; drawGet('Starting\u2026', 0);
    try { await install((m, f) => { if (!isReady) drawGet(m, f); }); isReady = true; setTab(tab); drawJob(); listen(); }
    catch (e) { drawGet(); $('#ppss-get').insertAdjacentHTML('beforeend', '<p class="ppss-note" style="text-align:center">Download failed: ' + esc(K.errText(e)) + '</p>'); }
    finally { getting = false; }
  }
  async function show(q) {
    box.classList.add('open'); isReady = await ready(); if (isReady) { try { await loadAll(); } catch (e) { console.warn(e); } }
    if (!last) { ideas(); $('#ppss-ideas').hidden = false; }
    if (!getting) setTab(tab); drawJob();
    if (isReady && ls('ppSndOn') === '1' && !job.on && waiting().length) listen();   // new songs since last time
    if (isReady && q) { setTab('find'); find(q); }
  }
  const hide = () => { box.classList.remove('open'); inp.blur(); };
  box.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if (b.id === 'ppss-close') hide();
    else if (d.tab) setTab(d.tab);
    else if (d.kind) pickKind(+d.kind);
    else if (b.id === 'ppss-eight') { setEight(!eight); ls('ppSndEight', eight ? '1' : '0'); path = sel = null; hint(); redraw(); }
    else if (d.get) get();
    else if (d.job) { if (job.on) { job.stop = true; ls('ppSndOn', '0'); b.textContent = 'Pausing\u2026'; } else listen(); }
    else if (d.again) showFound();
    else if (d.idea) find(d.idea);
    else if (d.mood) { const k = d.mood[0], v = +d.mood.slice(1); mood[k] = mood[k] === v ? 0 : v; showFound(); }
    else if (d.play) { const s = shown.find(x => x.i === +d.play); play(shown, +d.play, s && s.at); setTimeout(() => { box.querySelectorAll('.ppss-row').forEach(r => r.classList.toggle('now', r.querySelector('[data-play]').dataset.play === d.play)); redraw(); }, 60); }
    else if (d.sim) similar(+d.sim);
    else if (d.all && shown.length) play(shown, shown[0].i, 0);
    else if (d.save && shown.length) { save(shown, shown.name); b.disabled = true; b.textContent = 'Saved to Playlists'; }
  });
  $('.ppss-ask').addEventListener('submit', e => { e.preventDefault(); find(inp.value); });
  inp.addEventListener('input', () => { if (!inp.value) { token++; last = null; out.innerHTML = ''; ideas(); $('#ppss-ideas').hidden = false; } });

  // ---------- ways in ----------
  // Library: the button next to the search box (it takes along what was typed there). Settings > Smart features can hide it.
  const row = document.getElementById('search-row');
  if (row) {
    const b = document.createElement('button'); b.type = 'button'; b.id = 'ppss-open'; b.title = 'Sound Search'; b.setAttribute('aria-label', 'Sound Search: find songs by how they sound'); b.innerHTML = SVG(I.wave, 22);
    b.onclick = () => { const s = document.getElementById('track-search'); show(s && s.value.trim()); }; row.appendChild(b);
    const vis = () => { b.style.display = ls('ppvShowSound') === '0' ? 'none' : ''; }; vis(); document.addEventListener('change', e => { if (e.target && /^ppv-fs-/.test(e.target.id || '')) setTimeout(vis, 0); });
  }
  // Beat Buddies (www/games/beats): the 42 emotion scores of a short clip (mono, 32 kHz; it repeats to fill the window), or null when the
  // listening model is not here or the phone is busy with a split; and the scores of every song heard so far.
  async function hearClip(x) {
    const n = x.length; if (n < RATE * .3 || K.heavy() || !(await have('ss_audio'))) return null;
    const w = new Float32Array(WIN); for (let o = 0; o < WIN; o += n) w.set(x.subarray(0, Math.min(n, WIN - o)), o);
    await load('ss_audio');
    try { const o = await infer('ss_audio', w, [1, WIN]); return o.length < D + H ? null : Array.from(o.slice(D, D + H)); } finally { letGo('ss_audio', 60000); }
  }
  const emotions = async () => { await loadAll(); const o = {}; songs.forEach((r, id) => { o[id] = Array.from(r.h); }); return o; };
  // PressPod (pp-pod-ai.js): the same search without this page
  const look = async q => { await loadAll(); const l = rank(await readText(q), { a: 0, v: 0 }); return cut(l).map(s => s.i); };
  const state = () => ({ on: job.on, heard: known().length, left: waiting().length, err: job.err || '' });
  const hear2 = async on => { if (on) { isReady = await ready(); if (isReady && !job.on) { await loadAll(); listen(); } } else { job.stop = true; ls('ppSndOn', '0'); } };
  window.PPSound = { look, state, hearAll: hear2, open: show, install, ready, hearClip, emotions, forget: () => { job.stop = true; songs.clear(); skips = {}; ls('ppSndSkip', '{}'); ls('ppSndOn', '0'); last = null; out.innerHTML = ''; } };
})();
