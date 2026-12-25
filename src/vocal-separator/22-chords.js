
/* Chords: a song's chords, found by BTC (MIT) and heard from the song's pitched stems when it has been split, shown as a chord
   sheet over the synced lyrics and, if wanted, live in the player. */
(() => {
  const K = window.PPVocals && window.PPVocals._kit; if (!K || !K.NATIVE) return;
  const { NP } = K, API = () => window.__ppApi;
  // BTC (Bi-directional Transformer for Chord recognition; Park, Choi, Bae and Lee, ISMIR 2019; github.com/jayg996/BTC-ISMIR19, MIT),
  // its 170-chord model, with the constant-Q spectrum it was trained on inside the same file (tools/npu/btc_export.py): 10 s of mono
  // sound at 22050 Hz in, a score for each of 170 chords out, 108 times over the 10 s. 11 MB.
  const ID = 'ch_btc', FILE = 'https://raw.githubusercontent.com/MyMan577/Terrifying-Press/main/models/btc_chords.onnx';
  const SR = 22050, N = 220500, FR = 108, HOP = 2048, C = 170, X = 168, NC = 169;
  // How much a change of chord costs (log probability) when the most likely path through the scores is picked. tools/npu/chord_check.py,
  // 48 built songs with known chords and real vocals and drums (Dec 24, 2026), share of time with the right chord (major/minor):
  // whole song 0.49, SW's pitched stems 0.69, the chords alone 0.67; 2 was the best of 0, 1, 2, 4 and 8 for the stems.
  const PEN = 2;
  const SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'], FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  // BTC's chord qualities, in the order of its outputs (root * 14 + quality), as they are written on a chord sheet
  const QUAL = ['m', '', 'dim', 'aug', 'm6', '6', 'm7', 'm(maj7)', 'maj7', '7', 'dim7', 'm7b5', 'sus2', 'sus4'];
  const MINORISH = new Set([0, 4, 6, 7]), MAJORISH = new Set([1, 5, 8, 9, 12, 13]);
  const ls = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) {} return null; };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const have = async () => { try { return !!(await NP.exists({ id: ID })).ready; } catch (e) { return false; } };
  const fmt = s => { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const media = () => { try { return API().media(); } catch (e) { return null; } };
  const nowPos = () => { const m = media(); return m && isFinite(m.currentTime) ? m.currentTime : 0; };
  const curTrack = () => { const A = API(); if (!A) return null; const t = A.tracks()[A.currentIndex()]; return t || null; };

  // ---------- what to listen to ----------
  // A split song keeps its stems in the library ("Title (Bass)" and so on). Chords are heard best without the singing and the drums:
  // the pitched stems summed (bass, guitar, piano, other and the like), or else a stem without the vocals (Instrumental), or else the song.
  const role = x => { const m = /\(\s*([^()]+?)\s*\)\s*$/.exec(x.title || ''); return m ? m[1].toLowerCase() : ''; };
  const VOX = /vocal|voice|lead|backing|choir|speech|dialog|karaoke|male|female|acapella/, DRUM = /drum|kick|snare|tom|hi-?hat|hh|ride|crash|cymbal|percussion|tambourine|congas|timpani|triangle|bells?$/;
  const INST = /instrumental|no vocals|accompaniment|music|karaoke track|without vocals|rest/;
  function sources(t) {
    const A = API(); if (!A || !t) return { kind: 'song', list: [t] };
    const id = String(t.dbId), title = String(t.title || '');
    const stems = A.tracks().filter(x => x && x.stem && x !== t && x.kind === 'audio' && (x.stemOf != null ? String(x.stemOf) === id : (x.stemSrc && x.stemSrc === title)));
    const pitched = [], seen = new Set(); let inst = null;
    for (const x of stems) {
      const r = role(x); if (!r || seen.has(r)) continue; seen.add(r);
      if (INST.test(r)) { inst = inst || x; continue; }
      if (VOX.test(r) || DRUM.test(r) || /effects|crowd|noise|reverb|echo|other.*drum/.test(r)) continue;
      pitched.push(x);
    }
    // the pitched stems only count as the whole music when the split had a catch-all part (Other) or several instruments
    if (pitched.length && (seen.has('other') || pitched.length >= 3)) return { kind: 'stems', list: pitched, names: pitched.map(role) };
    if (inst) return { kind: 'inst', list: [inst], names: [role(inst)] };
    return { kind: 'song', list: [t] };
  }
  const fromWord = s => s.kind === 'stems' ? 'the stems without the vocals and drums (' + s.names.join(', ') + ')' : s.kind === 'inst' ? 'the ' + s.names[0] + ' stem' : 'the whole song';

  // ---------- finding them ----------
  let busy = null;
  async function find(t, say) {
    if (busy) throw new Error('Already finding the chords of a song.');
    if (!t || t.dbId == null) throw new Error('Play a song first.');
    if (K.heavy()) throw new Error('The phone is busy splitting a song. Try again when it is done.');
    busy = t.dbId;
    try {
      if (!(await have())) {
        say('Downloading the chord finder (11 MB)\u2026', 0);
        await K.nativeFetch(ID, FILE, m => { const p = /(\d+)%/.exec(m); say('Downloading the chord finder (11 MB)' + (p ? ' ' + p[1] + '%' : '\u2026'), p ? p[1] / 500 : 0); });
      }
      const src = sources(t); let x = null;
      for (let i = 0; i < src.list.length; i++) {
        say(src.list.length > 1 ? 'Reading stem ' + (i + 1) + ' of ' + src.list.length + '\u2026' : 'Reading the song\u2026', 0.2 + 0.2 * i / src.list.length);
        const y = await K.decodeMono(src.list[i].url, SR);
        if (!x) x = y; else { const n = Math.min(x.length, y.length); for (let j = 0; j < n; j++) x[j] += y[j]; }
        await K.tick();
      }
      if (!x || x.length < SR) throw new Error('The song is too short.');
      const nCh = Math.ceil(x.length / N), lg = new Float32Array(nCh * FR * C);
      await NP.load({ id: ID, nnapi: false, tune: false });
      try {
        for (let k = 0; k < nCh; k++) {
          say('Listening for chords ' + Math.round(100 * k / nCh) + '%', 0.4 + 0.55 * k / nCh);
          const w = new Float32Array(N); w.set(x.subarray(k * N, Math.min(x.length, (k + 1) * N)));
          const r = await NP.run({ id: ID, data: await K.toB64(w), dims: [1, N] });
          lg.set((await K.fromB64(r.data)).subarray(0, FR * C), k * FR * C);
          await K.tick();
        }
      } finally { NP.unload({ id: ID }).catch(() => {}); }
      const dur = x.length / SR, segs = segments(path(lg, nCh * FR), nCh, dur);
      const rec = { v: 1, src: src.kind, names: src.names || [], dur: Math.round(dur * 10) / 10, at: Date.now(), segs, shift: 0 };
      await K.idbPut('chords:' + t.dbId, rec); cache.set(String(t.dbId), rec);
      return rec;
    } finally { busy = null; }
  }
  // The most likely chords when each change costs PEN (a Viterbi pass over the softmax of the scores), then "unknown chord" (X) is
  // given to its neighbors, as a chord sheet has no use for it.
  function path(lg, n) {
    const lp = new Float32Array(C), sc = new Float64Array(C), nx = new Float64Array(C), back = new Uint8Array(n * C), out = new Uint8Array(n);
    for (let t = 0; t < n; t++) {
      let m = -Infinity; for (let c = 0; c < C; c++) if (lg[t * C + c] > m) m = lg[t * C + c];
      let s = 0; for (let c = 0; c < C; c++) s += Math.exp(lg[t * C + c] - m); const ls0 = m + Math.log(s);
      for (let c = 0; c < C; c++) lp[c] = lg[t * C + c] - ls0;
      if (t === 0) { for (let c = 0; c < C; c++) sc[c] = lp[c]; continue; }
      let b = 0; for (let c = 1; c < C; c++) if (sc[c] > sc[b]) b = c;
      const mv = sc[b] - PEN;
      for (let c = 0; c < C; c++) { const stay = sc[c] >= mv; nx[c] = (stay ? sc[c] : mv) + lp[c]; back[t * C + c] = stay ? c : b; }
      sc.set(nx);
    }
    let b = 0; for (let c = 1; c < C; c++) if (sc[c] > sc[b]) b = c;
    out[n - 1] = b; for (let t = n - 1; t > 0; t--) out[t - 1] = back[t * C + out[t]];
    return out;
  }
  // frames -> [[start s, end s, chord index]]: frame i of 10 s piece k is heard at k * 10 + i * HOP / SR
  function segments(p, nCh, dur) {
    const segs = [];
    for (let k = 0; k < nCh; k++) for (let i = 0; i < FR; i++) {
      const t0 = k * 10 + i * HOP / SR; if (t0 >= dur) break;
      const c = p[k * FR + i], last = segs[segs.length - 1];
      if (last && last[2] === c) continue;
      if (last) last[1] = t0;
      segs.push([t0, dur, c]);
    }
    for (let i = 0; i < segs.length; i++) if (segs[i][2] === X) segs[i][2] = i > 0 ? segs[i - 1][2] : (segs[i + 1] ? segs[i + 1][2] : NC);
    const out = [];
    for (const s of segs) { const l = out[out.length - 1]; if (l && l[2] === s[2]) l[1] = s[1]; else out.push(s); }
    return out.map(s => [Math.round(s[0] * 100) / 100, Math.round(s[1] * 100) / 100, s[2]]);
  }
  const cache = new Map();
  async function load(dbId) {
    const k = String(dbId); if (cache.has(k)) return cache.get(k);
    let r = null; try { r = await K.idbGet('chords:' + k); } catch (e) {}
    cache.set(k, r && r.v === 1 ? r : null); return cache.get(k);
  }
  const save = (dbId, rec) => { cache.set(String(dbId), rec); K.idbPut('chords:' + dbId, rec).catch(() => {}); };

  // ---------- naming them ----------
  // The key the chords sit in (the major key whose six main chords take up the most time): it decides sharps or flats.
  const MAJ_DEG = [[0, 1], [2, 0], [4, 0], [5, 1], [7, 1], [9, 0]];   // I ii iii IV V vi: [semitones up, 1 major / 0 minor]
  function keyOf(segs, shift) {
    let best = 0, bs = -1;
    for (let k = 0; k < 12; k++) {
      let s = 0;
      for (const [a, b, c] of segs) {
        if (c >= X) continue; const r = ((c / 14 | 0) + shift + 12) % 12, q = c % 14, mj = MAJORISH.has(q) ? 1 : MINORISH.has(q) ? 0 : -1;
        if (MAJ_DEG.some(([d, m]) => (k + d) % 12 === r && m === mj)) s += b - a;
      }
      if (s > bs) { bs = s; best = k; }
    }
    return best;
  }
  const FLAT_KEYS = new Set([5, 10, 3, 8, 1]);   // F, Bb, Eb, Ab, Db major (and D, G, C, F, Bb minor)
  function name(c, shift, simple, flats) {
    if (c === NC) return 'N.C.'; if (c === X) return '?';
    const r = ((c / 14 | 0) + shift + 120) % 12; let q = c % 14;
    if (simple) q = MINORISH.has(q) ? 0 : (q === 2 || q === 10 || q === 11) ? 2 : q === 3 ? 3 : 1;
    return (flats ? FLAT : SHARP)[r] + QUAL[q];
  }
  // The capo that lets the most of the song be played with open chord shapes (none if the song already is)
  const OPEN = new Set(['C', 'G', 'D', 'A', 'E', 'Am', 'Em', 'Dm', 'C7', 'G7', 'D7', 'A7', 'E7', 'B7', 'Am7', 'Em7', 'Dm7', 'Cmaj7', 'Fmaj7', 'Asus2', 'Asus4', 'Dsus2', 'Dsus4', 'Esus4', 'F']);
  function capo(segs) {
    let best = 0, bs = -1;
    for (let k = 0; k <= 7; k++) {
      let s = 0; for (const [a, b, c] of segs) if (c < X && OPEN.has(name(c, -k, false, false))) s += b - a;
      if (s > bs * 1.15 || (k === 0 && s >= bs)) { bs = s; best = k; }
    }
    return best;
  }
  const at = (segs, t) => { let lo = 0, hi = segs.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (segs[m][0] <= t) { r = m; lo = m + 1; } else hi = m - 1; } return r; };

  // ---------- the chord sheet ----------
  const SVG = (p, s) => '<svg viewBox="0 0 24 24" width="' + (s || 20) + '" height="' + (s || 20) + '" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>';
  const IX = '<path d="M6 6l12 12M18 6L6 18"/>', IG = '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>';
  document.head.appendChild(Object.assign(document.createElement('style'), { textContent: `
    #pp-chords-panel{position:fixed;inset:0;z-index:99980;display:none;flex-direction:column;background:var(--bg,#0c0d10);color:var(--text,#e8e8ea);font:15px/1.4 'Inter',system-ui,sans-serif;padding-top:env(safe-area-inset-top,0px)}
    #pp-chords-panel.open{display:flex}
    #pp-chords-panel button{font:inherit;color:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent}
    #pp-chords-panel [hidden]{display:none!important}
    .ppch-top{display:flex;align-items:center;gap:10px;padding:14px 16px 6px;max-width:760px;width:100%;margin:0 auto;box-sizing:border-box}
    .ppch-top h2{flex:1;min-width:0;margin:0;font-size:18px;font-weight:750;letter-spacing:-.03em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .ppch-top h2 small{display:block;font-size:12.5px;font-weight:500;letter-spacing:0;color:var(--text-dim,#8b8c93);overflow:hidden;text-overflow:ellipsis}
    .ppch-x{flex:none;width:40px;height:40px;border-radius:50%;border:0;background:var(--bg-elev,#16171b);display:inline-flex;align-items:center;justify-content:center}
    .ppch-now{display:flex;align-items:baseline;gap:14px;padding:4px 16px 8px;max-width:760px;width:100%;margin:0 auto;box-sizing:border-box}
    .ppch-now b{font-size:38px;font-weight:800;letter-spacing:-.03em;color:var(--accent,#6ee7d0);min-width:2ch}
    .ppch-now span{font-size:18px;font-weight:650;color:var(--text-dim,#8b8c93)}
    .ppch-tools{display:flex;flex-wrap:wrap;gap:8px;padding:0 16px 10px;max-width:760px;width:100%;margin:0 auto;box-sizing:border-box}
    .ppch-tools button{min-height:40px;border-radius:12px;border:1px solid var(--line,#2b2d35);background:transparent;padding:0 12px;font-weight:650;font-size:13.5px}
    .ppch-tools button[aria-pressed=true]{border-color:var(--accent,#6ee7d0);background:color-mix(in srgb,var(--accent,#6ee7d0) 16%,transparent)}
    .ppch-tools .ppch-k{min-width:44px}
    .ppch-body{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:4px 16px calc(28px + env(safe-area-inset-bottom,0px));max-width:760px;width:100%;margin:0 auto;box-sizing:border-box}
    .ppch-note{color:var(--text-dim,#8b8c93);font-size:13px;margin:6px 0 12px}
    .ppch-big{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:46px;border-radius:13px;border:0;background:var(--accent,#6ee7d0);color:#06231d!important;padding:0 18px;font-weight:700}
    .ppch-sec{display:inline-flex;align-items:center;justify-content:center;min-height:40px;border-radius:12px;border:1px solid var(--line,#2b2d35);background:transparent;padding:0 14px;font-weight:650}
    .ppch-hero{text-align:center;padding:24px 8px}.ppch-hero svg{color:var(--accent,#6ee7d0)}.ppch-hero h3{font-size:20px;margin:12px 0 6px}.ppch-hero p{color:var(--text-dim,#8b8c93);margin:0 auto 16px;max-width:430px}
    .ppch-bar{height:6px;border-radius:3px;background:color-mix(in srgb,var(--text,#fff) 10%,transparent);margin:12px auto;max-width:360px;overflow:hidden}.ppch-bar i{display:block;height:100%;width:0;background:var(--accent,#6ee7d0);transition:width .3s}
    .ppch-line{padding:6px 0 10px;border-radius:10px}
    .ppch-line.now{background:color-mix(in srgb,var(--accent,#6ee7d0) 7%,transparent)}
    .ppch-w{display:inline-flex;flex-direction:column;vertical-align:bottom;margin-right:.3em}
    .ppch-w i{font-style:normal;font-weight:750;font-size:14px;color:var(--accent,#6ee7d0);min-height:1.25em;white-space:nowrap;padding-right:.35em}
    .ppch-w i:empty::before{content:"\\00a0"}
    .ppch-w span{font-size:16px}
    .ppch-row{display:flex;flex-wrap:wrap;gap:6px;padding:6px 0 10px}
    .ppch-c{min-width:58px;min-height:44px;border-radius:12px;border:1px solid var(--line,#2b2d35);background:var(--bg-elev,#16171b);padding:2px 10px;display:inline-flex;flex-direction:column;align-items:flex-start;justify-content:center}
    .ppch-c b{font-weight:750;font-size:15px}.ppch-c small{font-size:11px;color:var(--text-dim,#8b8c93)}
    .ppch-c.now,.ppch-w i.now{color:#06231d;background:var(--accent,#6ee7d0);border-color:transparent;border-radius:6px}
    .ppch-c.now small{color:#06231d}
    .ppch-gap{font-size:12px;color:var(--text-dim,#8b8c93);margin-top:4px}
    #pp-chord-chip{position:absolute;top:10px;left:50%;transform:translateX(-50%);z-index:6;display:none;align-items:baseline;gap:8px;padding:4px 14px;border-radius:999px;border:0;background:rgba(0,0,0,.45);color:#fff;font:700 20px/1.3 'Inter',system-ui,sans-serif;letter-spacing:-.02em;cursor:pointer;-webkit-tap-highlight-color:transparent}
    #pp-chord-chip small{font-size:13px;font-weight:600;opacity:.6}
    #pp-chord-chip.on{display:inline-flex}
    html.pp-off-stems #pp-chord-chip{display:none!important}
  ` }));
  const box = document.createElement('div'); box.id = 'pp-chords-panel'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'Chords');
  box.innerHTML = '<div class="ppch-top"><h2>Chords<small id="ppch-song"></small></h2><button type="button" class="ppch-x" data-x="1" aria-label="Close">' + SVG(IX) + '</button></div>' +
    '<div class="ppch-now" id="ppch-now" hidden><b></b><span></span></div>' +
    '<div class="ppch-tools" id="ppch-tools" hidden><button type="button" class="ppch-k" data-shift="-1" aria-label="Transpose down">\u2212</button><button type="button" data-shift="0" id="ppch-key">Key</button>' +
    '<button type="button" class="ppch-k" data-shift="1" aria-label="Transpose up">+</button><button type="button" data-capo="1" aria-pressed="false" id="ppch-capo">Capo</button>' +
    '<button type="button" data-simple="1" aria-pressed="false" id="ppch-simple">Simple chords</button><button type="button" data-chip="1" aria-pressed="false" id="ppch-chip">In the player</button>' +
    '<button type="button" data-copy="1">Copy</button></div>' +
    '<div class="ppch-body" id="ppch-body"></div>';
  document.body.appendChild(box);
  const $ = s => box.querySelector(s), body = $('#ppch-body');
  let cur = null, rec = null, simple = ls('ppChordsSimple') === '1', capoOn = false, timer = 0, lastScroll = 0, work = null;
  const flatsFor = r => FLAT_KEYS.has((keyOf(r.segs, r.shift) + 120) % 12);

  function hero(t) {
    const src = sources(t), split = src.kind !== 'song';
    body.innerHTML = '<div class="ppch-hero">' + SVG(IG, 40) + '<h3>Find the chords of this song</h3><p>' +
      (split ? 'It listens to ' + esc(fromWord(src)) + ', so the singing and the drums don\u2019t get in the way.' : 'It listens to the whole song. Split it into stems first and it hears the chords without the singing and the drums.') +
      ' It takes a few seconds and stays on the phone.</p><button type="button" class="ppch-big" data-go="1">Find the chords</button>' +
      '<div id="ppch-work" hidden><div class="ppch-bar"><i></i></div><div class="ppch-note" id="ppch-say"></div></div></div>';
  }
  function say(m, f) { const w = $('#ppch-work'); if (!w) return; w.hidden = false; $('#ppch-say').textContent = m; if (f != null) $('.ppch-bar i').style.width = Math.round(100 * Math.min(1, f)) + '%'; }
  async function go() {
    const t = cur; if (!t) return; const b = $('[data-go]'); if (b) b.disabled = true;
    try { work = t.dbId; const r = await find(t, say); if (cur === t) { rec = r; draw(); } }
    catch (e) { say('Could not find the chords: ' + K.errText(e)); if (b) b.disabled = false; }
    finally { work = null; }
  }
  // the synced lyrics of the song: [{ t, text }], or [] (LRC with [mm:ss.xx] stamps)
  function lyricLines(t) {
    let lrc = ''; try { lrc = (window.__ppLyrics && window.__ppLyrics.get(t.dbId)) || ''; } catch (e) {}
    const out = [];
    for (const l of String(lrc).split(/\r?\n/)) {
      const st = [], re = /\[(\d+):(\d+(?:\.\d+)?)\]/g; let m, end = 0;
      while ((m = re.exec(l))) { st.push(+m[1] * 60 + +m[2]); end = re.lastIndex; }
      const text = l.slice(end).replace(/<\d+:\d+(?:\.\d+)?>/g, '').trim();
      for (const s of st) out.push({ t: s, text });
    }
    return out.sort((a, b) => a.t - b.t);
  }
  function chordsText() {
    const r = rec, fl = flatsFor(r), sh = r.shift, lines = lyricLines(cur), segs = r.segs, o = [];
    if (capoOn && sh < 0) o.push('Capo ' + (-sh));
    if (lines.length) {
      let j = 0;
      lines.forEach((l, i) => {
        const end = i + 1 < lines.length ? lines[i + 1].t : r.dur; const cs = [];
        while (j < segs.length && segs[j][0] < end) { if (segs[j][2] !== NC) cs.push(name(segs[j][2], sh, simple, fl)); j++; }
        o.push((cs.length ? cs.join('  ') + '\n' : '') + (l.text || ''));
      });
    } else for (let i = 0; i < segs.length; i += 8) o.push(segs.slice(i, i + 8).map(s => name(s[2], sh, simple, fl)).join('  '));
    return o.join('\n');
  }
  function draw() {
    const r = rec, t = cur; if (!r || !t) return;
    const fl = flatsFor(r), sh = r.shift, segs = r.segs, lines = lyricLines(t), html = [];
    $('#ppch-tools').hidden = false; $('#ppch-now').hidden = false;
    const k = keyOf(segs, sh), mn = (() => { let mj = 0, mi = 0; for (const [a, b, c] of segs) if (c < X) { if ((c / 14 | 0) === (k + 9 - sh + 120) % 12 && MINORISH.has(c % 14)) mi += b - a; if ((c / 14 | 0) === (k - sh + 120) % 12 && MAJORISH.has(c % 14)) mj += b - a; } return mi > mj; })();
    $('#ppch-key').textContent = 'Key ' + (mn ? (fl ? FLAT : SHARP)[(k + 9) % 12] + 'm' : (fl ? FLAT : SHARP)[k]) + (sh ? ' (' + (sh > 0 ? '+' : '') + sh + ')' : '');
    $('#ppch-capo').setAttribute('aria-pressed', capoOn ? 'true' : 'false'); $('#ppch-capo').textContent = capoOn && sh < 0 ? 'Capo ' + (-sh) : 'Capo';
    $('#ppch-simple').setAttribute('aria-pressed', simple ? 'true' : 'false');
    $('#ppch-chip').setAttribute('aria-pressed', ls('ppChordChip') === '1' ? 'true' : 'false');
    const word = s => name(s[2], sh, simple, fl);
    html.push('<div class="ppch-note">Heard from ' + esc(fromWord({ kind: r.src, names: r.names })) + '. AI chords can be wrong, mostly on quick changes and unusual chords.' +
      (r.src === 'song' && sources(t).kind !== 'song' ? ' This song has been split since: <button type="button" class="ppch-sec" data-go="1">Find them again from the stems</button>' : '') + '</div>');
    const box2 = (s, i) => '<button type="button" class="ppch-c" data-seek="' + s[0] + '" data-i="' + i + '"><b>' + esc(word(s)) + '</b><small>' + fmt(s[0]) + '</small></button>';
    if (lines.length) {
      let j = 0;
      const gapRow = (a, b) => { const l = []; while (j < segs.length && segs[j][0] < b) { if (segs[j][1] > a + .25) l.push(box2(segs[j], j)); j++; } return l.length ? '<div class="ppch-row" data-from="' + a + '">' + l.join('') + '</div>' : ''; };
      html.push(gapRow(0, lines[0].t));
      lines.forEach((l, li) => {
        const t0 = l.t, t1 = li + 1 < lines.length ? lines[li + 1].t : r.dur, words = (l.text || '').split(/\s+/).filter(Boolean);
        if (!words.length) { html.push(gapRow(t0, t1)); return; }
        // chords that start in this line go over the word sung about then (the line's time shared out by letters); the chord already
        // playing as the line starts goes over its first word
        const len = words.reduce((a, w) => a + w.length + 1, 0), over = words.map(() => []);
        const sung = Math.min(t1 - t0, Math.max(1.5, len * 0.12));
        const i0 = at(segs, t0 + .05); if (i0 >= 0 && segs[i0][2] !== NC) over[0].push(i0);
        if (j <= i0) j = i0 + 1;
        const late = [];
        while (j < segs.length && segs[j][0] < t1) {
          const s = segs[j]; if (s[1] - s[0] >= .25 && s[2] !== NC) {
            const f = (s[0] - t0) / sung;
            if (f >= 1) late.push(j); else { let c = 0, w = 0; for (; w < words.length - 1; w++) { c += words[w].length + 1; if (c / len > f) break; } over[w].push(j); }
          }
          j++;
        }
        html.push('<div class="ppch-line" data-from="' + t0 + '" data-to="' + t1 + '">' + words.map((w, i) =>
          '<span class="ppch-w"><i>' + over[i].map(q => '<span data-i="' + q + '" data-seek="' + segs[q][0] + '">' + esc(word(segs[q])) + '</span>').join(' ') + '</i><span>' + esc(w) + '</span></span>').join('') +
          (late.length ? '<div class="ppch-row">' + late.map(q => box2(segs[q], q)).join('') + '</div>' : '') + '</div>');
      });
    } else {
      html.push('<div class="ppch-note">No synced lyrics for this song, so the chords are listed in time. Tap one to go there.</div>');
      for (let i = 0; i < segs.length; i += 8) html.push('<div class="ppch-row">' + segs.slice(i, i + 8).map((s, q) => box2(s, i + q)).join('') + '</div>');
    }
    html.push('<div class="ppch-tools" style="padding:14px 0 0"><button type="button" data-go="1">Find them again</button></div>');
    body.innerHTML = html.join('');
    body.querySelectorAll('.ppch-w i span[data-i]').forEach(s => { s.style.cursor = 'pointer'; });
    tick(true);
  }
  // the chord playing now, lit up, with the next one beside it
  let lit = -1;
  function tick(force) {
    if (!rec || !cur) return; const A = API(), t = A && A.tracks()[A.currentIndex()];
    if (!t || String(t.dbId) !== String(cur.dbId)) return;
    const p = nowPos(), i = at(rec.segs, p), fl = flatsFor(rec);
    const nxt = rec.segs.slice(i + 1).find(s => s[2] !== NC);
    const nb = $('#ppch-now b'), ns = $('#ppch-now span');
    nb.textContent = i >= 0 ? name(rec.segs[i][2], rec.shift, simple, fl) : ''; ns.textContent = nxt ? 'then ' + name(nxt[2], rec.shift, simple, fl) : '';
    if (i === lit && !force) return; lit = i;
    body.querySelectorAll('.now').forEach(e => e.classList.remove('now'));
    body.querySelectorAll('[data-i="' + i + '"]').forEach(e => e.classList.add('now'));
    let line = null; body.querySelectorAll('.ppch-line').forEach(l => { if (+l.dataset.from <= p + .05 && p < +l.dataset.to) line = l; });
    if (line) line.classList.add('now');
    const el = line || body.querySelector('.ppch-c.now');
    if (el && Date.now() - lastScroll > 4000) { const r = el.getBoundingClientRect(), b = body.getBoundingClientRect(); if (r.top < b.top + 40 || r.bottom > b.bottom - 40) { body.__auto = true; clearTimeout(body.__autoT); body.__autoT = setTimeout(() => { body.__auto = false; }, 900); body.scrollTo({ top: body.scrollTop + r.top - b.top - b.height / 3, behavior: 'smooth' }); } }
  }
  body.addEventListener('scroll', () => { if (!body.__auto) lastScroll = Date.now(); }, { passive: true });
  body.addEventListener('touchstart', () => { lastScroll = Date.now(); }, { passive: true });
  async function open(t) {
    t = t || curTrack();
    if (!t) { cur = rec = null; $('#ppch-song').textContent = ''; $('#ppch-tools').hidden = true; $('#ppch-now').hidden = true; body.innerHTML = '<div class="ppch-hero">' + SVG(IG, 40) + '<h3>Play a song first</h3><p>Then open Chords again to see its chords.</p></div>'; box.classList.add('open'); return; }
    cur = t; rec = null; lit = -1; capoOn = false;
    $('#ppch-song').textContent = [t.title, t.artist].filter(Boolean).join(' \u00b7 ');
    $('#ppch-tools').hidden = true; $('#ppch-now').hidden = true; box.classList.add('open');
    if (work != null && String(work) === String(t.dbId)) { hero(t); say('Still finding the chords\u2026'); return; }
    rec = await load(t.dbId);
    if (rec) { capoOn = rec.shift < 0 && rec.capo === true; draw(); } else hero(t);
    clearInterval(timer); timer = setInterval(() => { if (!document.hidden && box.classList.contains('open')) tick(false); }, 250);
  }
  const close = () => { box.classList.remove('open'); clearInterval(timer); };
  box.addEventListener('click', async e => {
    const b = e.target.closest('button,[data-seek]'); if (!b) return; const d = b.dataset;
    if (d.x) close();
    else if (d.go) { if (rec) { rec = null; hero(cur); } go(); }
    else if (d.seek != null) { const m = media(); if (m) { try { m.currentTime = +d.seek; } catch (er) {} } lastScroll = 0; setTimeout(() => tick(true), 120); }
    else if (!rec) return;
    else if (d.shift != null) { rec.shift = +d.shift === 0 ? 0 : Math.max(-11, Math.min(11, rec.shift + +d.shift)); if (rec.shift > 6) rec.shift -= 12; if (rec.shift < -6) rec.shift += 12; capoOn = false; rec.capo = false; save(cur.dbId, rec); draw(); }
    else if (d.capo) { if (capoOn) { capoOn = false; rec.shift = 0; } else { const c = capo(rec.segs); capoOn = c > 0; rec.shift = -c; if (!c) { $('#ppch-capo').textContent = 'No capo needed'; return; } } rec.capo = capoOn; save(cur.dbId, rec); draw(); }
    else if (d.simple) { simple = !simple; ls('ppChordsSimple', simple ? '1' : '0'); draw(); chip.last = ''; }
    else if (d.chip) { const on = ls('ppChordChip') !== '1'; ls('ppChordChip', on ? '1' : '0'); b.setAttribute('aria-pressed', on ? 'true' : 'false'); chipWatch(); }
    else if (d.copy) { const txt = [cur.title, cur.artist].filter(Boolean).join(' - ') + '\n\n' + chordsText(); try { await navigator.clipboard.writeText(txt); b.textContent = 'Copied'; } catch (er) { b.textContent = 'Could not copy'; } setTimeout(() => { b.textContent = 'Copy'; }, 1600); }
  });

  // ---------- the chord in the player ----------
  // A small chip over the cover with the chord playing now and the next one, for songs whose chords were found. Off unless switched on
  // (Chords > In the player). It looks four times a second while the app is in view, and not at all under PressPod.
  const chip = document.createElement('button'); chip.type = 'button'; chip.id = 'pp-chord-chip'; chip.setAttribute('aria-label', 'Chords'); chip.innerHTML = '<b></b><small></small>';
  chip.last = ''; chip.onclick = e => { e.stopPropagation(); open(); };
  let chipT = 0, chipFor = null;
  function chipWatch() {
    clearInterval(chipT); chip.classList.remove('on'); chipFor = null;
    if (ls('ppChordChip') !== '1') return;
    const host = document.getElementById('viz-wrap'); if (host && chip.parentNode !== host) host.appendChild(chip);
    chipT = setInterval(async () => {
      if (document.hidden || (window.ppPodOn && window.ppPodOn())) return;
      const t = curTrack(); if (!t || t.kind === 'video') { chip.classList.remove('on'); return; }
      if (chipFor !== t.dbId) { chipFor = t.dbId; chip.classList.remove('on'); await load(t.dbId); chip.last = ''; }
      const r = cache.get(String(t.dbId)); if (!r) { chip.classList.remove('on'); return; }   // found while playing: shows up by itself
      const i = at(r.segs, nowPos()), fl = flatsFor(r), nxt = r.segs.slice(i + 1).find(s => s[2] !== NC);
      const a = i >= 0 ? name(r.segs[i][2], r.shift, simple, fl) : '', b = nxt ? name(nxt[2], r.shift, simple, fl) : '', key = a + '|' + b;
      if (key !== chip.last) { chip.last = key; chip.firstChild.textContent = a; chip.lastChild.textContent = b ? '\u2192 ' + b : ''; }
      chip.classList.toggle('on', !!a);
    }, 250);
  }
  window.addEventListener('pppodcover', chipWatch);
  setTimeout(chipWatch, 1500);

  // ---------- ways in ----------
  // The Stems panel: a Chords section under the model list.
  (function add(n) {
    const p = document.getElementById('ppv-panel'), before = p && p.querySelector('#ppv-voc');
    if (!before) { if (n < 40) setTimeout(() => add(n + 1), 1000); return; }
    const d = document.createElement('details'); d.className = 'ppv-sec-d'; d.id = 'ppv-chords-d';
    d.innerHTML = '<summary>Chords</summary><div class="ppv-note" style="margin-top:6px">Finds the chords of the song that is playing (BTC, 11 MB), and shows them over its synced lyrics. A song that has been split is heard without its vocals and drums, which gives cleaner chords.</div>' +
      '<button type="button" id="ppv-chords-go" class="ppv-sec" style="margin-top:8px">Chords of this song</button>';
    before.parentNode.insertBefore(d, before);
    d.querySelector('#ppv-chords-go').onclick = () => open();
  })(0);
  window.PPChords = { open, find, load, sources, name: (c, shift, simple, flats) => name(c, shift || 0, !!simple, !!flats), at };
})();
