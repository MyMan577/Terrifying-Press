  // ---------- Panel: library tools + lyrics ----------
  // ---------- AI summary: the tags say what it SOUNDS like, the lyrics/subtitles say what it is ABOUT ----------
  const SUM_KEY = 'ppSummaryV1';
  // Summaries live in their own IndexedDB (one record per track), not in localStorage: localStorage is one small shared budget
  // (about 5 MB for lyrics, subtitles, tags and settings too) and a full one used to make a save fail without a word.
  // sumLoad() stays instant: it returns an in-memory copy that is filled from the database at start-up.
  // The old localStorage blob is read once, copied into the database, and only then removed.
  let sumCache = (() => { try { return JSON.parse(localStorage.getItem(SUM_KEY)) || {}; } catch (e) { return {}; } })(), sumDbP = null;
  const sumDb = () => sumDbP || (sumDbP = new Promise((res, rej) => {
    try { const r = indexedDB.open('ppSummariesDB', 1); r.onupgradeneeded = () => r.result.createObjectStore('sums', { keyPath: 'id' }); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); } catch (e) { rej(e); }
  }).catch(e => { sumDbP = null; throw e; }));
  const sumTx = async (mode, fn) => {
    const db = await sumDb();
    return new Promise((res, rej) => { const tx = db.transaction('sums', mode); let out; fn(tx.objectStore('sums'), v => { out = v; }); tx.oncomplete = () => res(out); tx.onerror = tx.onabort = () => rej(tx.error); });
  };
  const sumLoad = () => sumCache;
  const sumPing = () => { try { document.dispatchEvent(new Event('ppv-sums')); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); } };
  async function sumInit() {
    try {
      const rows = await sumTx('readonly', (st, set) => { const q = st.getAll(); q.onsuccess = () => set(q.result || []); });
      const have = new Set(rows.map(r => String(r.id)));
      rows.forEach(r => { if (r && r.id != null && r.v && (!sumCache[r.id] || (r.v.ts || 0) >= (sumCache[r.id].ts || 0))) sumCache[r.id] = r.v; });
      let legacy = null; try { legacy = JSON.parse(localStorage.getItem(SUM_KEY) || 'null'); } catch (e) {}
      if (legacy && typeof legacy === 'object') {
        const mv = Object.entries(legacy).filter(([id, v]) => v && v.t && !have.has(String(id)));
        if (mv.length) await sumTx('readwrite', st => { mv.forEach(([id, v]) => st.put({ id: String(id), v })); });
        try { localStorage.removeItem(SUM_KEY); } catch (e) {}                 // only after every record is safely in the database
      }
    } catch (e) { console.warn('summary store unavailable, using localStorage', e); }
    sumPing();
  }
  async function sumSave(id, v) {                                      // resolves true when the summary is safely stored on the device
    sumCache[id] = v; let ok = false;
    try { await sumTx('readwrite', st => { st.put({ id: String(id), v }); }); ok = true; } catch (e) { console.warn('summary save failed', e); }
    if (!ok) { try { localStorage.setItem(SUM_KEY, JSON.stringify(sumCache)); ok = true; } catch(e){ if (typeof ppCaught === "function") ppCaught(e); } }   // database unavailable: fall back to the old place
    try { if (ok && navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); }   // ask the browser not to clear it when space is low
    sumPing(); return ok;
  }
  async function sumDelete(id) {
    delete sumCache[id];
    try { await sumTx('readwrite', st => { st.delete(String(id)); }); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); }
    try { const o = JSON.parse(localStorage.getItem(SUM_KEY) || 'null'); if (o && id in o) { delete o[id]; localStorage.setItem(SUM_KEY, JSON.stringify(o)); } } catch(e){ if (typeof ppCaught === "function") ppCaught(e); }
    sumPing();
  }
  sumInit();
  const andJoin = a => a.length < 2 ? (a[0] || '') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
  function getTranscript(dbId) {                                       // subtitle cues first, else the saved lyrics; repeated lines (choruses, "yeah") counted once
    let lines = [];
    try { const e = (JSON.parse(localStorage.getItem('playerSubtitles')) || {})[dbId]; if (e && e.c) lines = e.c.map(c => String(c[2] || '').trim()); } catch (x) {}
    if (!lines.length) { try { const l = (JSON.parse(localStorage.getItem('playerLyricsV1')) || {})[dbId]; if (l) lines = String(l).split('\n').map(q => q.replace(/\[[^\]]*\]/g, '').trim()); } catch (x) {} }
    const seen = new Set(), out = [];
    for (const q of lines) { const k = q.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(); if (!k || seen.has(k)) continue; seen.add(k); out.push(q); }
    return { lines: out, words: out.join(' ').split(/\s+/).filter(Boolean).length };
  }
  // ---------- Number guard for AI replies ----------
  // Small models garble numbers they copy ("98 BPM" + "78%" came out as "9878 BPM"). Fix what is clearly wrong:
  // a tempo that does not match the real one (allowing half/double time) becomes the real one, an impossible one is dropped,
  // and percentages over 100 are removed.
  // Small models garble numbers they copy: the repetition penalty hits every digit already in the prompt (the lyric timestamps are
  // full of them), so a copied "120" or "1:23" drifts off partway and runs on ("120004 BPM", "1:2345"). The reply is checked against
  // what the model was given: tempos against the tagged BPM, times against every m:ss in the prompt (src) and the track length (dur).
  // A number that has the right start is cut back to it; one that cannot be repaired is taken out.
  function fixNums(text, bpms, tm) {
    const known = (bpms || []).filter(b => b > 0);
    const bpmFix = (all, num, unit, pre) => {
      const raw = num.replace(/,/g, ''), n = +raw;
      const near = b => [b, b / 2, b * 2].some(x => Math.abs(n - x) <= 3);
      if (known.some(near)) return all;
      const inside = known.find(b => raw.startsWith(String(b))) || known.find(b => raw.includes(String(b)));
      if (inside) return (pre || '') + inside + unit;
      if (known.length === 1) return (pre || '') + known[0] + unit;
      if (n >= 40 && n <= 250 && !known.length) return all;
      return pre ? pre.replace(/\s*(?:of|is|at|around|about|near|roughly)?\s*$/i, ' ') + 'that is hard to pin down' : 'an unclear tempo';
    };
    let out = String(text || '').replace(/\b(\d[\d,]*(?:\.\d+)?)(\s*(?:BPM|bpm|beats per minute|beats a minute))\b/g, (all, num, unit) => bpmFix(all, num, unit));
    // a tempo given without the unit: "a tempo of 12000"
    out = out.replace(/(\b(?:tempo|pace)\s+(?:of\s+|is\s+|at\s+|sits at\s+)?(?:around\s+|about\s+|roughly\s+|near\s+)?)(\d{2,}(?:\.\d+)?)(?!\s*(?:BPM|bpm|beats|%|:\d))/gi, (all, pre, num) => {
      if (!known.length && +num >= 40 && +num <= 250) return all;
      const r = bpmFix(all, num, '', pre); return r === all || /\d/.test(r) ? r : 'a tempo that is hard to pin down';
    });
    // times: m:ss (or h:mm:ss)
    const src = String((tm && tm.src) || ''), dur = tm && tm.dur > 0 ? tm.dur : 0, seen = new Set();
    src.replace(/\b(\d{1,2}):([0-5]\d)\b/g, (m, a, b) => { seen.add(a + ':' + b); return m; });
    const okTime = (m, ss) => ss < 60 && (!dur || m * 60 + ss <= dur + 2) && (dur || m < 60);
    const timeFix = t => {
      if (seen.has(t)) return t;
      const p = t.split(':'), m = +p[0], ss = p.length === 2 ? +p[1] : NaN;
      if (p.length === 2 && p[1].length === 2 && okTime(m, ss)) return t;
      const dg = t.replace(/\D/g, ''); let best = '';
      seen.forEach(k => { if (dg.startsWith(k.replace(':', '')) && k.length > best.length) best = k; });
      if (best) return best;
      if (p.length >= 2 && p[1].length > 2) { const s2 = +p[1].slice(0, 2); if (okTime(m, s2)) return p[0] + ':' + p[1].slice(0, 2); }
      return '';
    };
    if (tm) out = out.replace(/(\s*[\[(]?\s*(?:(?:at|around|about|near|by|from|until|till|to|after|before)\s+(?:about\s+|around\s+|roughly\s+)?)?)\b(\d{1,6}(?::\d{2,6}){1,2})\b(\s*[\])])?/gi, (all, pre, t, post) => {
      post = post || ''; const f = timeFix(t); if (f === t) return all; if (f) return pre + f + post;
      const lead = (pre.match(/^\s*/) || [''])[0], word = pre.replace(/^\s*[\[(]?\s*/, '');
      if (/[\[(]/.test(pre) && post) return '';                                         // "(2:4777)" / "[9:99]" -> nothing
      return word ? lead + (/^[A-Z]/.test(word) ? 'At' : 'at') + ' one point' : lead;   // "at 47:59" -> "at one point"
    });
    out = out.replace(/\s*\(\s*(\d+(?:\.\d+)?)\s*%\s*\)/g, (all, n) => +n > 100 ? '' : all)
      .replace(/\b(\d+(?:\.\d+)?)\s*%/g, (all, n) => +n > 100 ? '' : all)
      .replace(/\b([Aa])bout an unclear tempo/g, '$1n unclear tempo').replace(/[ \t]{2,}/g, ' ').replace(/ ([,.;:!?])/g, '$1').replace(/\(\s*\)/g, '').replace(/^ +| +$/gm, '');
    return out;
  }
  // ---------- Song map: where the song changes (intro, verse, chorus, bridge, outro), from the lyrics AND the sound ----------
  // Lyrics (timed subtitle cues, else LRC, else plain stanzas) are cut into blocks at pauses and at the sound-section edges.
  // Blocks whose lines come back are the chorus; a one-off block after the second chorus is the bridge; the rest are verses.
  // Stretches with no singing keep the sound analysis label (Intro, Outro, Instrumental, Breakdown, Drop...).
  // Used by the AI summary (lyrics laid out by section), Song Talk and the tag view.
  function songMap(dbId, c) {
    c = c || loadTags()[dbId];
    const sc = c && c.sc && c.sc.length ? c.sc : null;
    let cues = [], timed = true;
    try { const e = (JSON.parse(localStorage.getItem('playerSubtitles')) || {})[dbId]; if (e && e.c) cues = e.c.map(q => [+q[0], +q[1], String(q[2] || '').trim()]).filter(q => q[2] && isFinite(q[0])); } catch (x) {}
    if (cues.length < 6) {
      let raw = ''; try { raw = String((JSON.parse(localStorage.getItem('playerLyricsV1')) || {})[dbId] || ''); } catch (x) {}
      const re = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g, lrc = [];
      raw.split(/\r?\n/).forEach(l => { const ts = []; let m; re.lastIndex = 0; while ((m = re.exec(l))) ts.push(+m[1] * 60 + +m[2] + (m[3] ? +('0.' + m[3]) : 0)); const tx = l.replace(re, '').trim(); if (tx && !/^\[[a-z]+:/i.test(l)) ts.forEach(t => lrc.push([t, NaN, tx])); });
      if (lrc.length >= 6) cues = lrc.sort((a, b) => a[0] - b[0]);
      else if (raw.trim()) {                                              // plain lyrics: stanzas (blank lines) are the blocks, no times
        timed = false; let k = 0; cues = [];
        raw.replace(/\[[^\]]*\]/g, '').split(/\r?\n/).forEach(l => { l = l.trim(); if (!l) { k++; return; } cues.push([k, NaN, l]); });
      }
    }
    cues.forEach((q, i) => { if (!isFinite(q[1]) || q[1] <= q[0]) q[1] = timed ? (cues[i + 1] ? Math.min(cues[i + 1][0], q[0] + 6) : q[0] + 4) : q[0]; });
    if (cues.length < 6 && !sc) return null;
    const nz = q => q.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    const secAt = t => sc ? sc.findIndex(x => t >= x[0] - 0.5 && t < x[1]) : -1;
    const lc = new Map(); cues.forEach(q => { const k = nz(q[2]); if (k.length >= 4) lc.set(k, (lc.get(k) || 0) + 1); });
    const rp = i => cues[i] && lc.get(nz(cues[i][2])) >= 2;
    const flip = i => i > 0 && rp(i) !== rp(i - 1) && rp(i) === rp(i + 1) && rp(i - 1) === rp(i - 2);   // repeated lines start or stop (two lines either side agree)
    const blocks = []; let cur = null;
    cues.forEach((q, i) => {
      const si = timed ? secAt(q[0]) : -1, brk = !cur || (timed ? q[0] - cues[i - 1][1] > 3.5 || (sc && si !== cur.si && cur.lines.length >= 2) || (cur.lines.length >= 2 && flip(i)) : q[0] !== cues[i - 1][0]) || cur.lines.length >= 12;
      if (brk) { cur = { t0: q[0], t1: q[1], si, lines: [] }; blocks.push(cur); }
      cur.lines.push(q[2]); cur.t1 = q[1];
    });
    // repeats: how often each line is sung, and which blocks are (nearly) the same block again
    blocks.forEach(b => { b.keys = new Set(b.lines.map(nz).filter(k => k.length >= 4)); b.rep = b.keys.size ? [...b.keys].filter(k => lc.get(k) >= 2).length / b.keys.size : 0; });
    const jac = (a, b) => { let n = 0; a.keys.forEach(k => { if (b.keys.has(k)) n++; }); const u = a.keys.size + b.keys.size - n; return u ? n / u : 0; };
    const grp = []; blocks.forEach(b => { if (b.rep < 0.5) return; let g = grp.find(g => g.some(x => jac(x, b) >= 0.34)); if (!g) grp.push(g = []); g.push(b); });
    grp.sort((a, b) => b.length - a.length || b.reduce((n, x) => n + x.lines.length, 0) - a.reduce((n, x) => n + x.lines.length, 0));
    const chorus = new Set(grp[0] && grp[0].length >= 2 ? grp[0] : []), refrain = new Set(grp.slice(1).filter(g => g.length >= 2).flat());
    const audioLab = b => b.si >= 0 && sc ? String(sc[b.si][2]).replace(/\s+\d+$/, '') : '';
    let seenCh = 0;
    blocks.forEach((b, i) => {
      if (chorus.has(b)) { b.lab = 'Chorus'; seenCh++; return; }
      if (refrain.has(b)) { b.lab = 'Refrain'; return; }
      const laterCh = blocks.slice(i + 1).some(x => chorus.has(x)), al = audioLab(b);
      if (chorus.size && seenCh >= 2 && (laterCh || i >= blocks.length - 2) && !blocks.slice(i + 1).some(x => x.lab === 'Bridge') && !blocks.some(x => x.lab === 'Bridge')) b.lab = 'Bridge';
      else if (!chorus.size && /^(Chorus|Bridge|Drop)$/.test(al)) b.lab = al === 'Drop' ? 'Chorus' : al;
      else b.lab = 'Verse';
    });
    // a verse that runs straight into a chorus with no pause and is short is a pre-chorus
    blocks.forEach((b, i) => { const nx = blocks[i + 1]; if (b.lab === 'Verse' && nx && nx.lab === 'Chorus' && b.lines.length <= 3 && i > 0 && blocks[i - 1].lab === 'Verse' && timed && nx.t0 - b.t1 < 2) b.lab = 'Pre-chorus'; });
    // merge neighbours with the same label (a verse cut by a breath)
    const parts = [];
    blocks.forEach(b => { const p = parts[parts.length - 1]; if (p && p.lab === b.lab && b.lab === 'Verse' && p.lines.length + b.lines.length <= 14 && (!timed || b.t0 - p.t1 < 6)) { p.lines.push(...b.lines); p.t1 = b.t1; } else parts.push({ t0: b.t0, t1: b.t1, lab: b.lab, lines: b.lines.slice(), sung: true }); });
    // stretches with no singing, from the sound analysis
    if (sc && timed && blocks.length) sc.forEach(x => {
      const a = x[0], z = x[1]; if (z - a < 6) return;
      if (parts.some(p => p.sung && p.t0 < z - 2 && p.t1 > a + 2)) return;
      const lab = String(x[2]).replace(/\s+\d+$/, ''); parts.push({ t0: a, t1: z, lab: /^(Verse|Chorus|Bridge)$/.test(lab) ? 'Instrumental' : lab, lines: [], sung: false });
    });
    if (!blocks.length && sc) sc.forEach(x => parts.push({ t0: x[0], t1: x[1], lab: String(x[2]).replace(/\s+\d+$/, ''), lines: [], sung: false, audio: true }));
    if (timed) parts.sort((a, b) => a.t0 - b.t0);
    if (timed && parts.length && !parts[0].sung && parts[0].lab === 'Instrumental') parts[0].lab = 'Intro';
    if (timed && parts.length > 1 && !parts[parts.length - 1].sung && parts[parts.length - 1].lab === 'Instrumental') parts[parts.length - 1].lab = 'Outro';
    const tot = {}, n = {}; parts.forEach(p => { tot[p.lab] = (tot[p.lab] || 0) + 1; });
    parts.forEach(p => { if (/^(Verse|Instrumental|Breakdown|Interlude)$/.test(p.lab) && tot[p.lab] > 1) { n[p.lab] = (n[p.lab] || 0) + 1; p.name = p.lab + ' ' + n[p.lab]; } else p.name = p.lab; });
    if (!parts.length) return null;
    // what each part sounds like (from the sound sections it overlaps) and what changes from the part before
    if (sc && timed) {
      const ie = (c && c.ie) || [], nrg = e => e >= 66 ? 'loud' : e >= 33 ? 'medium' : 'quiet', vlev = v => v >= 50 ? 2 : v >= 20 ? 1 : 0;
      const and = a => a.length <= 1 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
      parts.forEach(p => {
        const t1 = Math.max(p.t1, p.t0 + 1); let w = 0, voc = 0, en = 0; const ins = {}, vg = {};
        sc.forEach(x => {
          const ov = Math.min(t1, x[1]) - Math.max(p.t0, x[0]); if (ov <= 0) return;
          w += ov; voc += x[3] * ov; en += x[4] * ov;
          String(x[5] || '').split('+').filter(n => n && n !== 'vocals').forEach(n => { ins[n] = (ins[n] || 0) + ov; });
          if (x[8]) { const g = String(x[8]).split(':')[0]; vg[g] = (vg[g] || 0) + ov; }
        });
        if (!w) return;
        const gv = Object.entries(vg).sort((a, b) => b[1] - a[1])[0];
        p.snd = { voc: voc / w, en: en / w, inst: Object.keys(ins).filter(n => ins[n] >= 0.5 * w), voice: gv && gv[1] >= 0.5 * w ? gv[0] : '' };
        p.inside = ie.filter(e => e[0] > p.t0 + 4 && e[0] < t1 - 2).slice(0, 3).map(e => { const many = String(e[1]).includes('+'); return String(e[1]).split('+').join(' and ') + (e[2] ? (many ? ' come in' : ' comes in') : (many ? ' drop out' : ' drops out')) + ' at ' + mmss(e[0]); });
      });
      let prev = null, prevSung = null, mainV = '';
      parts.forEach(p => {
        const d = p.snd; if (!d) return;
        const ch = [];
        if (!prev) ch.push(nrg(d.en) + ' start' + (d.inst.length ? ' with ' + and(d.inst) : ''));
        else {
          const q = prev.snd, de = d.en - q.en;
          if (de >= 35) ch.push('much louder'); else if (de >= 15) ch.push('louder'); else if (de <= -35) ch.push('much quieter'); else if (de <= -15) ch.push('quieter');
          const inn = d.inst.filter(n => !q.inst.includes(n)), out = q.inst.filter(n => !d.inst.includes(n));
          if (inn.length) ch.push(and(inn) + (inn.length > 1 ? ' come' : ' comes') + ' in');
          if (out.length) ch.push(and(out) + (out.length > 1 ? ' drop' : ' drops') + ' out');
          const a = vlev(q.voc), b = vlev(d.voc);
          if (a === 0 && b > 0) ch.push('singing starts'); else if (a > 0 && b === 0) ch.push('singing stops'); else if (b > a) ch.push('more singing'); else if (b < a) ch.push('less singing');
          if (!ch.length) ch.push('much the same sound');
        }
        if (d.voice && !mainV) mainV = d.voice;
        if (d.voice && prevSung && prevSung.snd.voice && d.voice !== prevSung.snd.voice) ch.push(d.voice === mainV ? 'back to the ' + d.voice + ' voice' : 'a ' + d.voice + ' voice takes over (maybe a second singer)');
        if (p.inside.length) ch.push('then ' + p.inside.join(', '));
        p.change = ch.join('; ');
        p.sound = [nrg(d.en), d.inst.length ? and(d.inst) : '', vlev(d.voc) === 2 ? 'full vocals' : vlev(d.voc) === 1 ? 'some vocals' : 'no vocals', d.voice ? d.voice + ' voice' : ''].filter(Boolean).join(', ');
        prev = p; if (vlev(d.voc) > 0) prevSung = p;
      });
      if (new Set(parts.filter(p => p.snd && p.snd.voice).map(p => p.snd.voice)).size > 1) parts.duet = true;
    }
    const form = parts.map(p => p.name).join(', ');
    return { parts, form, text: songMap.fmt(parts, timed), timed, lyrics: blocks.length > 0, chorus: chorus.size, duet: !!parts.duet };
  }
  songMap.fmt = (parts, timed) => {
    const nz = q => q.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(); let firstCh = null;
    return parts.map(p => {
      const note = p.change ? ' \u2014 ' + p.change : '';
      if (!p.sung) return '[' + p.name + (timed ? ' ' + mmss(p.t0) + '-' + mmss(p.t1) : '') + (p.audio ? '' : ', no singing') + note + ']';
      const key = p.lines.map(nz).join('|'), same = p.lab === 'Chorus' && firstCh === key;
      if (p.lab === 'Chorus' && !firstCh) firstCh = key;
      return '[' + p.name + (timed ? ' ' + mmss(p.t0) : '') + note + ']\n' + (same ? '(same words as the first chorus)' : p.lines.join('\n'));
    }).join('\n\n');
  };
  // one line for the tag view / Song Talk: "Intro 0:00 · Verse 1 0:14 · Chorus 0:48 ..."
  const songMapLine = m => m ? m.parts.slice(0, 16).map(p => p.name + (m.timed ? ' ' + mmss(p.t0) : '')).join(' · ') : '';
  // one row per part with what changes: "1:54 Bridge: quieter; drums drop out; piano comes in"
  const songMapRows = m => m ? m.parts.slice(0, 16).map(p => '  ' + (m.timed ? mmss(p.t0) + ' ' : '') + p.name + (p.change ? ': ' + p.change : '')) : [];
  function soundProfile(c, kind) {                                     // plain-language description straight from the saved tags, no AI involved
    if (!c) return { line: '', hint: '' };
    const nm = q => String(q).replace(/\s*\([^)]*\)$/, '').replace(/ music$/i, '').toLowerCase();
    const INSTN = { acousticguitar: 'acoustic guitar', electricguitar: 'electric guitar', classicalguitar: 'classical guitar', acousticbassguitar: 'acoustic bass', electricpiano: 'electric piano', drummachine: 'drum machine', pipeorgan: 'pipe organ', doublebass: 'double bass' };
    if (c.mu != null && c.mu < 30) { const q = 'Mostly speech or non-musical sound (' + c.mu + '% music).'; return { line: q, hint: q }; }
    const bpm = c.bpm, tempo = !bpm ? '' : bpm < 70 ? 'slow' : bpm < 100 ? 'mid-tempo' : bpm < 128 ? 'upbeat' : 'fast';
    const JGN = { acidjazz: 'acid jazz', alternativerock: 'alternative rock', bluesrock: 'blues rock', bossanova: 'bossa nova', classicrock: 'classic rock', darkambient: 'dark ambient', deephouse: 'deep house', drumnbass: "drum 'n' bass", easylistening: 'easy listening', electropop: 'electropop', hardrock: 'hard rock', hiphop: 'hip-hop', instrumentalpop: 'instrumental pop', instrumentalrock: 'instrumental rock', jazzfusion: 'jazz fusion', newage: 'new age', newwave: 'new wave', popfolk: 'pop folk', poprock: 'pop rock', postrock: 'post-rock', punkrock: 'punk rock', rnb: 'R&B', rocknroll: "rock 'n' roll", singersongwriter: 'singer-songwriter', synthpop: 'synth-pop', triphop: 'trip-hop', worldfusion: 'world fusion', edm: 'EDM', idm: 'IDM' };
    const jg = ((c.hm || {}).jgenre || []).map(v => JGN[v[0]] || String(v[0]));   // Jamendo's everyday genre names read better than Discogs' fine styles
    const genres = jg.length ? jg.slice(0, 2) : ((c.st && c.st.length ? c.st : c.gn) || []).slice(0, 2).map(v => nm(v[0]));
    const feel = Object.entries(c.hd || {}).filter(e => e[1] >= 50 && ['happy', 'sad', 'relaxed', 'aggressive', 'party', 'danceable'].includes(e[0])).sort((u, v) => v[1] - u[1]).slice(0, 3).map(e => e[0]);
    const moods = feel.length ? feel : (c.md || []).slice(0, 2).map(v => nm(v[0]));
    const inst = (c.in || []).filter(v => v[0] !== 'voice').slice(0, 3).map(v => INSTN[v[0]] || v[0]);
    const voc = c.v == null ? '' : c.v >= 50 ? 'with vocals' : 'mostly instrumental';
    let head = [tempo, genres.join(' / '), kind === 'video' ? 'video soundtrack' : 'track'].filter(Boolean).join(' '); head = head.charAt(0).toUpperCase() + head.slice(1);
    const tail = [bpm ? 'about ' + bpm + ' BPM' : '', c.key ? 'key of ' + c.key : '', voc].filter(Boolean);
    let line = head + (tail.length ? ', ' + tail.join(', ') : '') + '.';
    { const mt = c.mt && c.mt !== 4 ? 'In ' + c.mt + '/4 time' : '', st = c.bs == null ? '' : c.bs >= 85 ? 'a tight, steady beat' : c.bs < 45 ? 'a loose, human beat' : '';
      if (mt || st) line += ' ' + (mt && st ? mt + ', with ' + st : mt || st.charAt(0).toUpperCase() + st.slice(1)) + '.'; }
    if (moods.length) line += ' Feels ' + andJoin(moods) + '.';
    if (c.hd && Object.keys(c.hd).length){ const w = avWords(c); line += ' ' + w.aw.charAt(0).toUpperCase() + w.aw.slice(1) + (w.vw ? ' and ' + w.vw : '') + ' (energy ' + w.a + '/100, brightness ' + w.v + '/100).'; }
    if (inst.length) line += ' Instruments heard: ' + inst.join(', ') + '.';
    { const ss = structSentence(c); if (ss) line += ' ' + ss; }
    return { line, hint: line };
  }
  const sumOk = r => { const L = (r.match(/\p{L}/gu) || []).length, W = (r.match(/\p{L}{2,}/gu) || []).length; return r.length >= 20 && L / r.length >= 0.6 && W >= 4; };
  // Long videos are read in pieces (each piece summarized, then the pieces combined). At most 5 pieces, spread over the whole thing, so it stays quick.
  // Summary length choices: how much to ask for (words), how many tokens the reply may use (tok), for long videos how long each piece summary may be (part),
  // and the hard caps that are enforced afterwards: max words (max) and, for the bullet style, max bullets (nb).
  const SUM_LENS = {
    short:    { label: 'Short (2 to 3 sentences, max 70 words)', words: '2 or 3 sentences', adj: 'short', tok: 150, part: 80, max: 70, nb: 3 },
    medium:   { label: 'Medium (one paragraph, max 130 words)', words: 'one paragraph of 4 to 6 sentences', adj: 'medium-length', tok: 260, part: 110, max: 130, nb: 5 },
    detailed: { label: 'Two paragraphs (max 250 words, default)', words: 'exactly two paragraphs separated by a blank line. Paragraph one: what the song is about, the story or situation and who is speaking. Paragraph two: its message, themes and significance, and why it hits people the way it does', adj: 'two-paragraph', tok: 480, part: 160, paras: 2, max: 250, nb: 8 },
    long:     { label: 'Long (three paragraphs, max 360 words)', words: 'three paragraphs separated by blank lines: what it is about, its message and themes, then its significance and context', adj: 'detailed', tok: 680, part: 180, paras: 3, max: 360, nb: 10 }
  };
  const sumLenKey = () => { try { const k = localStorage.getItem('ppvSumLen'); return SUM_LENS[k] ? k : 'detailed'; } catch (e) { return 'detailed'; } };
  // ---------- Reply length + reply style menus ----------
  // Chat menus (ppvChatLen / ppvChatStyle) shape regular chat and Song Talk. Summary menus (ppvSumLen / ppvSumStyle) shape the AI summaries.
  // Each menu exists in the Assistant settings, and the summary ones also under Lyrics & subtitles: a change in one is copied to the others.
  const ppvLs = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  // The user's favourite topics (assistant setting, or learned from "my favourite topics are ..."), so Bloopy chats about them too.
  const favTopics = () => String(ppvLs('ppvTopics') || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  const setFavTopics = v => { try { localStorage.setItem('ppvTopics', String(v || '').replace(/\s+/g, ' ').trim().slice(0, 200)); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); } document.querySelectorAll('#ppv-topics').forEach(x => { x.value = favTopics(); }); };
  const CHAT_LENS = {
    short:  { label: 'Short (one sentence)', say: 'in one short plain sentence', bul: 'in two short bullet points', talk: 'in one short paragraph of two or three sentences', mul: 0.5 },
    normal: { label: 'Normal (one or two sentences, default)', say: 'in one or two short plain sentences', bul: 'in three short bullet points', talk: 'in one to three short paragraphs', mul: 1 },
    medium: { label: 'Medium (a short paragraph)', say: 'in one short paragraph of three to five sentences', bul: 'in four or five bullet points', talk: 'in two or three paragraphs', mul: 1.4 },
    long:   { label: 'Long (two paragraphs)', say: 'in two short paragraphs separated by a blank line', bul: 'in six to eight bullet points', talk: 'in three or four paragraphs with detail', mul: 1.9 }
  };
  const CHAT_STYLES = {
    bloop:   { label: 'Bloopy (playful, default)', persona: true, intro: ' You are friendly, playful and a little silly.', fmt: 'No lists, no markdown, no emoji.', talk: '' },
    plain:   { label: 'Plain and factual', intro: ' You are calm, clear and to the point.', fmt: 'No jokes, no puns, no exclamation marks, no lists, no markdown, no emoji.', talk: 'Keep a calm, factual tone with no jokes.' },
    simple:  { label: 'Simple (easy words)', intro: ' You explain things simply, as if to a curious ten-year-old.', fmt: 'Use short, easy words and short sentences, no jargon, no lists, no markdown, no emoji.', talk: 'Use short, easy words and explain any technical term.' },
    deep:    { label: 'Thoughtful (gives the reason)', intro: ' You are thoughtful and like to explain why.', fmt: 'Give the answer first, then briefly say why. No lists, no markdown, no emoji.', talk: 'After each answer, briefly say why.' },
    bullets: { label: 'Bullet points', bul: true, intro: ' You are organized and to the point.', fmt: 'Write the reply as a list with one point per line, each line starting with "- ". No other markdown, no emoji.', talk: 'Write the answer as short bullet points, each line starting with "- ".' }
  };
  const SUM_STYLES = {
    plain:    { label: 'Plain (default)', say: 'Plain English, no lists, no headings.' },
    simple:   { label: 'Simple (easy words)', say: 'Use short, easy words and short sentences, as if explaining to a curious ten-year-old. No lists, no headings.' },
    casual:   { label: 'Casual (like telling a friend)', say: 'Write in a relaxed, conversational voice, like telling a friend about it. No lists, no headings.' },
    analytic: { label: 'Analytical (themes and imagery)', say: 'Write like a thoughtful critic: name the themes, the imagery and symbols, and how the wording supports the message. No lists, no headings.' },
    bullets:  { label: 'Bullet points', say: 'Write only bullet points, one per line, each starting with "- " and holding one short sentence. No headings and no other formatting.',
                bul: { short: 'three bullet points', medium: 'five bullet points', detailed: 'six to eight bullet points', long: 'eight to ten bullet points' } }
  };
  const chatLenKey = () => { const k = ppvLs('ppvChatLen'); return CHAT_LENS[k] ? k : 'normal'; };
  const chatStyleKey = () => { const k = ppvLs('ppvChatStyle'); return CHAT_STYLES[k] ? k : 'bloop'; };
  const sumStyleKey = () => { const k = ppvLs('ppvSumStyle'); return SUM_STYLES[k] ? k : 'plain'; };
  // Enforces a length choice: cut back to the whole sentences (or whole bullets) that fit the word cap w and bullet cap nb.
  const sumCap = (r, w, nb) => {
    r = String(r || '').trim(); if (!w) return r;
    const wc = x => (x.replace(/^\s*[-•*]\s+/gm, '').match(/\S+/g) || []).length, isB = l => /^\s*[-•*]\s/.test(l);
    const lines = r.split('\n');
    if (lines.filter(isB).length >= 2) {                                 // bullets: keep whole bullets that fit both caps
      const out = []; let n = 0, b = 0;
      for (const l of lines) { if (!l.trim()) continue; const k = wc(l); if (out.length && (n + k > w || (nb && b >= nb))) break; out.push(l); n += k; b += isB(l) ? 1 : 0; }
      return out.join('\n').trim();
    }
    if (wc(r) <= w) return r;
    const re = /[^.!?…]+[.!?…]+["'”’)]*\s*/g; let m, out = '', n = 0;   // prose: keep whole sentences that fit, paragraph breaks included
    while ((m = re.exec(r))) { const k = wc(m[0]); if (n + k > w) break; out += m[0]; n += k; }
    out = out.trim();
    if (wc(out) >= Math.min(8, w)) return out;
    return r.split(/\s+/).slice(0, w).join(' ').replace(/[\s,;:\-]+$/, '') + '…'; // one very long sentence: cut by words
  };
  const menuOpts = o => Object.keys(o).map(k => '<option value="' + k + '">' + o[k].label + '</option>').join('');
  document.addEventListener('change', e => {                          // keep copies of the same menu in step, and save the choice
    const sel = e.target; if (!sel || !sel.dataset || !sel.dataset.sync) return;
    try { localStorage.setItem(sel.dataset.sync, sel.value); } catch(x){ if (typeof ppCaught === "function") ppCaught(x); }
    document.querySelectorAll('select[data-sync="' + sel.dataset.sync + '"]').forEach(o => { if (o !== sel) o.value = sel.value; });
  });
  // A summary that hit the token cap ends mid-sentence: cut back to the last full sentence.
  // The first n words of a streaming reply, with its line breaks (n = 0: all of it).
  const ppvWordCut = (x, n) => { x = String(x); if (!n) return x; let c = 0; const m = /\S+/g; let r; while ((r = m.exec(x))) { if (++c > n) return x.slice(0, r.index).replace(/\s+$/, '') + ' \u2026'; } return x; };
  const sumTrim = r => {
    r = String(r).trim(); if (!r || /[.!?…)"'”’]$/.test(r)) return r;
    let end = -1, m; const re = /[.!?…](?=["'”’)]*(?:\s|$))/g; while ((m = re.exec(r))) end = m.index + 1;
    return end >= 20 && end >= r.length * 0.4 ? r.slice(0, end) : r.replace(/[\s,;:\-]+$/, '') + '…';
  };
  // Small models often ignore "two paragraphs": split at the sentence boundaries nearest the even cut points.
  const sumParas = (r, n) => {
    r = String(r).replace(/^\s*(?:paragraph \d[:.]?|\*\*[^*]+\*\*)\s*/gim, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    if (!n || n < 2 || r.split(/\n\s*\n/).length >= n) return r;
    const flat = r.replace(/\s*\n\s*/g, ' '), ends = []; let m; const re = /[.!?…]["'”’)]*\s+(?=[A-Z“"'])/g;
    while ((m = re.exec(flat))) ends.push(m.index + m[0].length);
    if (ends.length < n - 1) return r;
    const cuts = []; for (let k = 1; k < n; k++) { const want = flat.length * k / n; cuts.push(ends.reduce((a, e) => Math.abs(e - want) < Math.abs(a - want) ? e : a, ends[0])); }
    const uniq = [...new Set(cuts)].sort((x, y) => x - y), out = []; let st = 0;
    uniq.forEach(c => { out.push(flat.slice(st, c).trim()); st = c; }); out.push(flat.slice(st).trim());
    return out.filter(Boolean).join('\n\n');
  };
  // Small instruct models are tuned to soften anything dark into "struggles" and "difficult times", tack on hotline advice, or refuse.
  // Explaining a song is literary analysis, so the summary and Song Talk prompts tell them plainly to name what the song is about.
  const SUM_FRANK = 'Songs and videos often deal with dark or adult subjects: drugs, addiction, violence, murder, crime, sex, death, suicide, self-harm, abuse, war, racism, hatred. When this one does, name it plainly and specifically, the way a music critic or an English teacher would. ' +
    'Do not soften it, hide it behind vague words like "struggles", "pain", "difficult times", "exploitation" or "debauchery", moralize, add warnings, give advice, or tell anyone to seek help. Explaining what a song says is not agreeing with it. ' +
    'A narrator who brags about something cruel is often being exposed by the songwriter, not celebrated: check before saying a song celebrates anything. ' +
    'Be concrete: name the actual people, places, actions and images in the words, not just general feelings. Avoid empty phrases like "a powerful message", "the human experience" or "resonates with listeners".';
  const SUM_REFUSE = /^\W*(?:i(?:'m| am) (?:sorry|unable|not able)|i can(?:no|')t|i won'?t|as an ai|unfortunately,? i)/i;
  // Drops tacked-on disclaimers ("If you or someone you know...", "It's important to remember...") that say nothing about the song.
  const SUM_PREACH = /\b(?:if you or someone you know|seek (?:professional )?help|reach out to (?:a|someone|a professional)|crisis (?:line|hotline|text)|mental health professional|(?:it'?s|it is) important to (?:remember|note|recognize) that (?:this|these|such) (?:song|lyrics|themes|content)|(?:does not|doesn'?t) (?:endorse|condone|glorify)|viewer discretion)\b/i;
  const sumUnpreach = r => String(r).split('\n').map(ln => { if (!ln.trim()) return ln; const k = ln.split(/(?<=[.!?…])\s+(?=\S)/).filter(x => !SUM_PREACH.test(x)).join(' '); return /^\s*(?:[-*•]\s*)?$/.test(k) ? null : k; }).filter(ln => ln !== null).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  // ---------- "What it's about": the user's own note on a song ----------
  // A small model cannot know what it was never taught (what a little-known song is about, who an outburst is aimed at). The user can
  // say it once per song, in the box under Lyrics & subtitles or in Song Talk ("this song is about ..."), and the close reading,
  // summary and Song Talk treat it as a known fact.
  const HINT_LS = 'ppSongHintV1';
  const hintGet = id => { try { return String((JSON.parse(localStorage.getItem(HINT_LS)) || {})[id] || ''); } catch (e) { return ''; } };
  const hintSet = (id, v) => {
    try { const all = JSON.parse(localStorage.getItem(HINT_LS)) || {}; v = String(v || '').replace(/\s+/g, ' ').trim().slice(0, 400);
      if (v) all[id] = v; else delete all[id]; localStorage.setItem(HINT_LS, JSON.stringify(all)); } catch (e) { console.warn('song note not saved', e); }
  };
  const hintLine = id => { const h = id == null ? '' : hintGet(id); return h ? 'WHAT THE USER KNOWS ABOUT THIS SONG (treat it as true and read everything in its light): ' + h : ''; };
  // ---------- Song background lookup (Settings, Privacy & internet; off by default) ----------
  // What a small model was never taught (what a little-known song is about, what "Ana" stands for in it) is often written down
  // online. Before a song summary or Song Talk, the title and artist are looked up on Wikipedia and, with the user's own token,
  // on Genius (its "About" text and the most-voted line annotations). The result is kept per song and treated as background,
  // not as gospel. Every failure (offline, switched off, no match, bad token) just means no background.
  const WEB_LS = 'ppSongWebV1';
  const webNorm = x => String(x || '').toLowerCase().replace(/\s*[\(\[][^\)\]]*[\)\]]/g, '').replace(/&/g, 'and').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const webGet = id => { try { const e = (JSON.parse(localStorage.getItem(WEB_LS)) || {})[id]; return e && Date.now() - e.ts < 365 * 86400000 ? e : null; } catch (e) { return null; } };
  const webSet = (id, v) => { try { const all = JSON.parse(localStorage.getItem(WEB_LS)) || {}; delete all[id]; all[id] = Object.assign({ ts: Date.now() }, v);
    const ks = Object.keys(all); ks.slice(0, Math.max(0, ks.length - 400)).forEach(k => delete all[k]); localStorage.setItem(WEB_LS, JSON.stringify(all)); } catch (e) { console.warn('song lookup not saved', e); } };
  // JSON over the internet. In the app, Capacitor's native HTTP is used (Genius does not allow browser requests); in a browser, fetch.
  async function webJson(url, headers) {
    if (window.ppNet) ppNet.check(url, 'songinfo');
    const CH = NATIVE && window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.CapacitorHttp;
    if (CH) {
      const r = await CH.get({ url, headers: headers || {}, responseType: 'json', connectTimeout: 12000, readTimeout: 12000 });
      if (r.status < 200 || r.status >= 300) throw new Error('HTTP ' + r.status);
      return typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
    }
    const ac = new AbortController(), tm = setTimeout(() => ac.abort(), 12000);
    try { const r = await fetch(url, { headers: headers || {}, signal: ac.signal }); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.json(); } finally { clearTimeout(tm); }
  }
  const webClip = (x, n) => { x = String(x || '').replace(/\s+/g, ' ').trim(); if (x.length <= n) return x; const c = x.slice(0, n), e = Math.max(c.lastIndexOf('. '), c.lastIndexOf('! '), c.lastIndexOf('? ')); return (e > n * 0.5 ? c.slice(0, e + 1) : c.replace(/\s+\S*$/, '') + '…'); };
  async function wikiLookup(title, artist) {
    const W = 'https://en.wikipedia.org/w/api.php?format=json&origin=*&', nt = webNorm(title), na = webNorm(artist);
    const sr = await webJson(W + 'action=query&list=search&srlimit=5&srprop=snippet&srsearch=' + encodeURIComponent('"' + title + '" ' + (artist || '') + ' song'));
    const hits = ((sr.query || {}).search || []).filter(h => webNorm(h.title).startsWith(nt) && (!na || webNorm(h.snippet + ' ' + h.title).includes(na.split(' ')[0])) && /song|single|track/i.test(h.title + ' ' + h.snippet));
    if (!hits.length) return '';
    const ex = await webJson(W + 'action=query&prop=extracts&explaintext=1&exsectionformat=plain&redirects=1&titles=' + encodeURIComponent(hits[0].title));
    const pg = Object.values((ex.query || {}).pages || {})[0] || {}, txt = String(pg.extract || '');
    if (!txt || (na && !webNorm(txt).includes(na))) return '';                       // must be about this artist's song
    // the intro, plus the parts about meaning when there are any
    const parts = txt.split(/\n{2,}/), intro = parts[0], mean = parts.filter(x => /\b(lyric|about|theme|meaning|inspir|written|wrote|composition|interpret)/i.test(x) && x !== intro).join(' ');
    return 'Wikipedia ("' + hits[0].title + '"): ' + webClip(intro + ' ' + mean, 1400);
  }
  async function geniusLookup(title, artist, token) {
    const G = 'https://api.genius.com', H = { Authorization: 'Bearer ' + token }, nt = webNorm(title), na = webNorm(artist);
    const sr = await webJson(G + '/search?q=' + encodeURIComponent(title + ' ' + (artist || '')), H);
    const hit = ((sr.response || {}).hits || []).map(h => h.result).filter(Boolean)
      .find(r => webNorm(r.title).startsWith(nt) || nt.startsWith(webNorm(r.title)) ? (!na || webNorm((r.primary_artist || {}).name).includes(na) || na.includes(webNorm((r.primary_artist || {}).name))) : false);
    if (!hit) return '';
    const out = [];
    try {
      const sg = await webJson(G + '/songs/' + hit.id + '?text_format=plain', H), d = String((((sg.response || {}).song || {}).description || {}).plain || '').trim();
      if (d && d !== '?') out.push('Genius "About": ' + webClip(d, 1100));
    } catch (e) { console.warn('genius song', e); }
    try {
      const rf = await webJson(G + '/referents?song_id=' + hit.id + '&text_format=plain&per_page=50', H);
      const ann = ((rf.response || {}).referents || []).map(r => { const a = (r.annotations || [])[0] || {}; return { f: String(r.fragment || '').replace(/\s+/g, ' ').trim(), b: String((a.body || {}).plain || '').trim(), v: a.votes_total || 0 }; })
        .filter(x => x.f && x.b && x.b !== '?').sort((a, b) => b.v - a.v).slice(0, 8);
      if (ann.length) out.push('Genius line notes (written by fans, most-voted first):\n' + ann.map(x => '- "' + webClip(x.f, 90) + '": ' + webClip(x.b, 260)).join('\n'));
    } catch (e) { console.warn('genius notes', e); }
    return out.join('\n');
  }
  // Returns the background text for a song ('' if none), looking it up once and keeping it for 60 days.
  async function songWeb(t, say, fresh) {
    if (!t || t.kind === 'video' || t.dbId == null || !window.ppNet || !ppNet.ok('songinfo')) return '';
    const artist = t.artist && !/^(unknown artist|video|stream)$/i.test(t.artist) ? t.artist : '';
    if (!artist) return '';                                                        // a title alone matches too many songs
    let token = ''; try { token = (localStorage.getItem('ppGeniusToken') || '').trim(); } catch (e) {}
    const had = webGet(t.dbId);
    if (had && !fresh && (had.g || !token)) return had.t || '';
    say && say('Looking the song up online…');
    const got = await Promise.allSettled([wikiLookup(t.title, artist), token ? geniusLookup(t.title, artist, token) : Promise.resolve('')]);
    got.forEach(r => { if (r.status === 'rejected') console.warn('song lookup', r.reason); });
    if (got.every(r => r.status === 'rejected')) return had ? had.t || '' : '';   // offline: keep what we had, try again next time
    const txt = got.map(r => r.status === 'fulfilled' ? r.value : '').filter(Boolean).join('\n\n');
    webSet(t.dbId, { t: txt, g: !!token });
    return txt;
  }
  // Background lookup for the whole library (switch: Settings, Privacy & internet), so the saved results work offline later.
  // One song every few seconds, only while online; songs already looked up (found or not) are skipped.
  let webRunning = false;
  async function songWebPrefetch() {
    const A = window.__ppApi;
    if (webRunning || !A || !A.tracks || !window.ppNet || !ppNet.ok('songinfo') || !ppNet.ok('songauto')) return;
    webRunning = true;
    try {
      let token = ''; try { token = (localStorage.getItem('ppGeniusToken') || '').trim(); } catch (e) {}
      const todo = A.tracks().filter(t => t && !t.stem && t.kind !== 'video' && t.dbId != null && t.title && t.artist && !/^(unknown artist|video|stream)$/i.test(t.artist))
        .filter(t => { const e = webGet(t.dbId); return !e || (token && !e.g); });
      for (const t of todo.slice(0, 400)) {
        if (!navigator.onLine || !ppNet.ok('songinfo') || !ppNet.ok('songauto')) break;
        const before = webGet(t.dbId);
        try { await songWeb(t, null); } catch (e) { console.warn('background song lookup', e); }
        if (webGet(t.dbId) === null && !before) break;                    // nothing saved: offline or blocked, try again later
        await new Promise(r => setTimeout(r, 4000));
      }
    } catch (e) { console.warn('background song lookup', e); }
    webRunning = false;
  }
  setTimeout(songWebPrefetch, 45000);
  window.addEventListener('online', () => setTimeout(songWebPrefetch, 6000));
  window.addEventListener('pp-net-changed', () => setTimeout(songWebPrefetch, 2000));
  window.addEventListener('pp-library-saved', () => { clearTimeout(songWebPrefetch.tm); songWebPrefetch.tm = setTimeout(songWebPrefetch, 5000); });
  const WEB_USE = 'BACKGROUND FROM THE WEB is what Wikipedia and Genius say about this song. Use it for facts and for what lines or names refer to (who someone is, what a nickname or slang word stands for, the story behind the song), ' +
    'but check it against the lyrics, and prefer the lyrics and the user\'s own note when they disagree. Never quote it as if it were the lyrics.';
  // ---------- Close reading: a private first read before the summary or Song Talk answers ----------
  // A small model reads lyrics literally: a narrator who brags about something cruel gets summarised as a song that celebrates it,
  // and twisted sayings, slang double meanings, "meat" for a person or a Bible allusion fly past. So it first answers a checklist
  // about the lyrics in short notes (who is speaking and is the song on their side, what really happens, double meanings, allusions...),
  // then writes the summary from those notes. Roughly doubles the writing time, so it can be switched off.
  // The notes are kept per song (with the lyric word count, so they are redone when the lyrics change) and reused by Song Talk.
  const CLOSE_MODES = { on: { label: 'On (reads between the lines, about twice as slow, default)' }, off: { label: 'Off (faster, more literal)' } };
  const closeKey = () => { const k = ppvLs('ppvClose'); return CLOSE_MODES[k] ? k : 'on'; };
  const CLOSE_LS = 'ppCloseReadV1';
  const closeGet = (id, words) => { try { const e = (JSON.parse(localStorage.getItem(CLOSE_LS)) || {})[id]; return e && e.w === words && (e.h || '') === hintGet(id) && (e.b || 0) === ((webGet(id) || {}).t || '').length ? e.n : ''; } catch (e) { return ''; } };
  const closeSet = (id, words, n) => {
    try { const all = JSON.parse(localStorage.getItem(CLOSE_LS)) || {}; delete all[id]; all[id] = { n, w: words, h: hintGet(id), b: ((webGet(id) || {}).t || '').length, ts: Date.now() };
      const ks = Object.keys(all); ks.slice(0, Math.max(0, ks.length - 80)).forEach(k => delete all[k]);   // keep the newest 80 songs
      localStorage.setItem(CLOSE_LS, JSON.stringify(all)); } catch (e) { console.warn('close-read notes not saved', e); }
  };
  const CLOSE_SYS = 'You are a sharp close reader of song lyrics, like an English teacher who misses nothing. Read the lyrics and write short private notes, one or two lines per point, numbered as below. ' +
    'Be blunt and specific, and name dark subjects (rape, sexual assault, drugging someone, abuse, murder, suicide, addiction) plainly when the words point to them. ' +
    'Treat the lyrics as possibly misheard (automatic transcript). Never invent lines. Write "none" for a point that does not apply. If the user says what the song is about, treat that as fact and find where the lyrics show it.\n' +
    '1 SPEAKER: who is singing, to whom, and in what situation? Is the narrator someone the songwriter wants us to judge (a predator, liar, hypocrite, addict in denial, someone deluded)? ' +
      'Signs: grotesque or disgusting images about his own world, bragging about cruelty, exaggeration, mock-cheerful tone over horrible content, another voice breaking in, a moral or religious judgment.\n' +
    '2 WHAT REALLY HAPPENS: literally, what is done, by whom, to whom, and who gets hurt? Decode euphemisms and coded words for sex, consent, spiked drinks, drugs, violence and death.\n' +
    '3 DOUBLE MEANINGS: slang, puns and phrases with a second meaning (for example "fresh meat" for a new young person targeted by others, "it\'s Greek to me" also hinting at fraternities). Give both meanings.\n' +
    '4 TWISTED SAYINGS: a well-known saying, proverb, quote or title that has been bent (for example "better to have loved and lost" turned into "used"). Say what the change reveals.\n' +
    '5 HOW PEOPLE ARE PICTURED: what are people compared to (meat, animals, prey, toys, objects, food)? What does that say about how they are treated?\n' +
    '6 ALLUSIONS: references to the Bible, myths, history, literature, films or other songs. Say what the original story is actually about and why it is here (for example Sodom and Gomorrah: a mob trying to rape guests, then the cities destroyed as judgment).\n' +
    '7 TONE: sincere, ironic, satirical, bitter, mournful, menacing? Quote the line that shows it most.\n' +
    '8 THE TURN: where does the song shift (a bridge, a last verse, a new voice) and what changes?\n' +
    '9 VERDICT: what is the song really saying, and is it on the side of the narrator or against what he does?\n' +
    'CODED WORDS small readers miss. Use one only when the words around it fit (a woman simply called Anna in a love song is just Anna): ' +
    'Ana / Mia, named alongside bones, skin, food, mirrors, hunger or weight = anorexia / bulimia spoken of as a person (pro-ana slang); "skin and bones", counting calories, an empty stomach = an eating disorder. ' +
    'Molly = MDMA; snow, blow, white lines, powder = cocaine; horse, smack, dope, chasing the dragon = heroin; ice, crystal, glass, tina = meth; lean, purple drank = codeine syrup; ' +
    'a needle, spoon or vein = injecting drugs; something in her drink, a roofie, she will not remember = drugging someone to rape them. ' +
    'The blade, red lines, long sleeves in summer = self-harm; the rope, the noose, the long sleep, the edge, the bridge, going home early = suicide. ' +
    'People called meat, fresh meat or prey = being treated as something to use or hunt. ' +
    'Allusions: Sodom and Gomorrah = a mob trying to rape guests, then the cities destroyed as judgment; Cain and Abel = a brother murdering a brother; Judas = betrayal by a friend; ' +
    'Lot\'s wife = punished for looking back; Icarus = overreaching and falling; Narcissus = self-obsession; Persephone = a girl abducted into the underworld; Ophelia = madness and drowning; ' +
    'Eden and the apple = temptation and lost innocence; a deal with the devil, Faust = selling yourself for success; Sisyphus = endless, pointless struggle.';
  // Runs the checklist; returns the notes or '' (too little room, model failed). ask is the same ask() the summary uses.
  async function closeRead(t, lyricsText, ask, say, ctx, web) {
    if (closeKey() === 'off' || !lyricsText) return '';
    if (ctx && ctx < 2000) return '';                                    // the tiniest context cannot hold lyrics, notes and then the summary
    const who = t.artist && !/^(unknown artist|video|stream)$/i.test(t.artist) ? t.artist : '';
    web = webClip(web || '', ctx && ctx < 4096 ? 700 : 1800);
    let lines = String(lyricsText).split('\n');                           // fit the checklist, background and lyrics into the context, dropping lyric lines from the end
    const fits = () => !ctx || (CLOSE_SYS.length + web.length + lines.join('\n').length + 300) / 3 + 380 <= ctx * 0.92;
    while (lines.length > 8 && !fits()) lines.pop();
    say('Reading the lyrics closely…');
    const r = String(await ask([{ role: 'system', content: CLOSE_SYS + (web ? '\n' + WEB_USE : '') }, { role: 'user', content: 'Song: "' + t.title + '"' + (who ? ' by ' + who : '') + (hintLine(t.dbId) ? '\n' + hintLine(t.dbId) : '') +
      (web ? '\nBACKGROUND FROM THE WEB:\n' + web : '') + '\nLyrics (automatic transcript, may contain mistakes):\n' + lines.join('\n') + '\n\nWrite your notes, points 1 to 9.' }],
      { max_new_tokens: 380, do_sample: true, temperature: 0.3, top_p: 0.9, repetition_penalty: 1.05, ppQuiet: 'Reading the lyrics closely\u2026' }, say) || '').trim();
    if (SUM_REFUSE.test(r) || !sumOk(r)) return '';
    return sumUnpreach(r).slice(0, 1800);
  }
  const CLOSE_USE = 'You have CLOSE-READING NOTES from your own careful first read. Trust them for who is speaking, what really happens and whose side the song is on, and use their double meanings and allusions. ' +
    'If the narrator is someone the song judges, explain what the song exposes or condemns, not what the narrator wants. Never say a song celebrates or endorses something cruel just because its narrator does. ' +
    'If the notes (or the user) name a crime or harm such as rape, sexual assault, drugging someone, abuse or murder, use that same plain word in your answer. ' +
    'Never trade it for a softer one like exploitation, misconduct, taking advantage, recklessness, debauchery or excess. ' +
    'Do not copy the notes or their numbering.';
  // Writes what a song (or video) MEANS: story, message, themes, significance. The sound is deliberately left out: the tags
  // line under it covers that, and feeding tempo/instruments to a small model made it describe the sound instead.
  // With no lyrics it may still answer from what it reliably knows about a well-known song; if it doesn't know it, it says UNKNOWN.
  async function aiSummary(t, c, tr, ask, say, lenKey, ctx) {
    const kind = t.kind === 'video' ? 'video' : 'song', LN = SUM_LENS[lenKey] || SUM_LENS.detailed, ST = SUM_STYLES[sumStyleKey()] || SUM_STYLES.plain;
    const wd = (ST.bul ? ST.bul[SUM_LENS[lenKey] ? lenKey : 'detailed'] : LN.words) +          // how much to write: the length menu, worded for the chosen style
      '. Never go over ' + LN.max + ' words in total; stop as soon as the point is made';   // the cap is also enforced after writing (sumCap)
    const who = t.artist && !/^(unknown artist|video|stream)$/i.test(t.artist) ? t.artist : '';
    let sys = kind === 'song'
      ? 'You explain songs for a music app. Write about what the song MEANS: the story or situation, who is speaking and to whom, the feelings, the message and themes, and why it matters to people. ' +
        'Do NOT describe how it sounds: no tempo, genre, instruments, production or vocal style. ' +
        'Base it on the lyrics you are given. You may add what you reliably know about this specific song and artist (what it is widely understood to be about, the story behind it), but never invent facts; when unsure, stay with the lyrics. ' +
        'Quote the lyrics to back up what you say: pick the lines that matter most (a key line of the chorus, a striking image, the turn in the bridge) and put them in quotation marks, then explain them. Quote whole lines, but keep each quote to a line or two and do not copy out whole sections. ' + SUM_FRANK + ' ' +
        'When the lyrics are marked by section ([Verse 1], [Chorus], [Bridge] ...), use that: the chorus usually carries the main message, the verses build the story, and a bridge often brings a turn, a doubt or a new angle. Explain how the meaning develops through the song, but do not list the sections or give timestamps. ' +
        'A FEEL line may give the mood and themes the audio analysis heard, and a note after a section name may say how the music changes there (louder, quieter, instruments in or out, another voice). Use these only as hints for the meaning, for example a stripped-back bridge as a vulnerable moment or a second voice as the other person answering, and never describe the sound itself. ' + ST.say + ' Write ' + wd + '.'
      : 'You summarize videos for a media app. Write about what the video is about: its subject, main points or story, and why it matters. Do not describe the audio. ' +
        'Use only the transcript you are given; never invent names or events. You may quote short telling lines from it in quotation marks. ' + SUM_FRANK + ' ' + ST.say + ' Write ' + wd + '.';
    const capW = LN.max, capB = ST.bul ? LN.nb : 0;
    const overCap = x => (String(x).match(/\S+/g) || []).length > capW + 8 || (capB && (String(x).match(/^\s*[-*\u2022]/gm) || []).length > capB);
    // ppStop ends generation as soon as the reply is past the length you chose (it is then cut back to whole sentences);
    // ppMaxWords keeps the live text on screen from running past it meanwhile.
    const opt = { max_new_tokens: LN.tok, do_sample: true, temperature: 0.4, top_p: 0.9, repetition_penalty: 1.08, ppStop: overCap, ppMaxWords: capW };
    let feel = '';
    if (kind === 'song' && c) {                                        // hints from the audio tags that help with MEANING (themes, voice), not with the sound
      const th = ((c.hm || {}).theme || []).map(x => String(x[0]).replace(/_/g, ' ')), gv = ((c.hm || {}).gender || [])[0];
      const md = (c.md || []).map(x => String(x[0])).filter(x => !th.includes(x));
      const bits = th.concat(md).slice(0, 6);
      feel = (bits.length ? 'mood and themes: ' + bits.join(', ') : '') + (gv && gv[1] >= 65 && (c.v == null || c.v >= 50) ? (bits.length ? '; ' : '') + 'the lead singer sounds ' + gv[0] : '');
    }
    let head = 'Title: ' + t.title + (who ? '\nArtist: ' + who : '') + '\nType: ' + kind + (feel ? '\nFEEL (audio analysis, a hint only): ' + feel : '') + (hintLine(t.dbId) ? '\n' + hintLine(t.dbId) : '');
    let web = '';
    if (kind === 'song') { try { web = await songWeb(t, say); } catch (e) { console.warn('song lookup', e); } }
    if (web) { web = webClip(web, ctx && ctx < 4096 ? 700 : 1800); sys += ' ' + WEB_USE; head += '\nBACKGROUND FROM THE WEB:\n' + web; }
    const map = kind === 'song' && t.dbId != null ? (() => { try { return songMap(t.dbId, c); } catch (e) { console.warn('song map', e); return null; } })() : null;
    if (map && map.duet) head += (feel ? '' : '\nFEEL (audio analysis, a hint only): ') + (feel ? '; ' : '') + 'the voice changes between parts, so there may be two singers';
    let user;
    if (tr.words < 12) {
      if (kind !== 'song' || (!who && !hintGet(t.dbId))) return '';
      user = head + '\nNo lyrics are saved for this song.\n\nIf you genuinely know this exact song, explain what it is about and what it means in ' + wd + '. If you do not know it, reply with only the word UNKNOWN.';
    } else if (tr.words <= 600) {
      // Fit the lyrics to the model's context instead of shrinking the answer: keep the reply budget, drop lyric lines from the end.
      const closing = kind === 'song' && closeKey() === 'on' && !(ctx && ctx < 2000);
      const room = ctx ? Math.floor(ctx * 0.92) - opt.max_new_tokens - Math.ceil((sys.length + head.length + 160 + (closing ? CLOSE_USE.length + 1500 : 0)) / 3) : Infinity;
      if (map && map.lyrics && map.chorus) {                           // lyrics laid out by section (verse / chorus / bridge), so the model sees how the song is built
        let ps = map.parts.slice(), txt = map.text, cut = false;
        while (ps.length > 3 && Math.ceil(txt.length / 3) > room) { ps.pop(); cut = true; txt = songMap.fmt(ps, map.timed); }
        user = head + '\nSong form: ' + map.form + '\nLyrics by section (automatic, may contain mistakes' + (cut ? ', shortened' : '') + '):\n' + txt;
      } else {
        let lines = tr.lines.slice();
        while (lines.length > 6 && Math.ceil(lines.join('\n').length / 3) > room) lines.pop();
        user = head + (map && map.form ? '\nSong form: ' + map.form : '') + '\nLyrics (automatic transcript, may contain mistakes' + (lines.length < tr.lines.length ? ', shortened' : '') + '):\n' + lines.join('\n');
      }
      let notes = '';
      if (closing && t.dbId != null) {
        let redo = false; try { redo = !!(sumLoad()[t.dbId]); } catch (e) {}   // asking for a new summary reads the song afresh too
        notes = redo ? '' : closeGet(t.dbId, tr.words);
        if (!notes) { notes = await closeRead(t, user.slice(user.indexOf('\nLyrics') + 1), ask, say, ctx, web); if (notes) closeSet(t.dbId, tr.words, notes); }
      }
      if (notes) { sys += ' ' + CLOSE_USE; user += '\n\nCLOSE-READING NOTES (your own first read):\n' + notes; }
      user += '\n\nExplain what this ' + kind + ' is about and what it means.';
    } else {
      let chunks = [], cur = [], n = 0;
      for (const q of tr.lines) { cur.push(q); n += q.split(/\s+/).length; if (n >= 320) { chunks.push(cur.join('\n')); cur = []; n = 0; } }
      if (cur.length) chunks.push(cur.join('\n'));
      const sampled = chunks.length > 5; if (sampled) chunks = [0, 1, 2, 3, 4].map(i => chunks[Math.round(i * (chunks.length - 1) / 4)]);
      const parts = [];
      for (let i = 0; i < chunks.length; i++) {
        say('Reading part ' + (i + 1) + ' of ' + chunks.length + '…');
        const r = await ask([{ role: 'system', content: sys }, { role: 'user', content: 'Part ' + (i + 1) + ' of ' + chunks.length + ' of a ' + kind + ' transcript (automatic, may contain mistakes):\n' + chunks[i] + '\n\nIn one or two sentences, what happens or is said in this part?' }], Object.assign({}, opt, { max_new_tokens: LN.part, ppStop: null, ppMaxWords: 0, ppQuiet: 'Reading part ' + (i + 1) + ' of ' + chunks.length + '\u2026' }), say);
        if (sumOk(r)) parts.push(r.replace(/\s+/g, ' '));
      }
      if (!parts.length) return '';
      say('Putting it together…');
      user = head + '\nWhat each ' + (sampled ? 'sampled ' : '') + 'part says, in order:\n- ' + parts.join('\n- ') + '\n\nExplain what the whole ' + kind + ' is about and what it means.';
    }
    say('Writing the summary…');
    let out = String(await ask([{ role: 'system', content: sys }, { role: 'user', content: user }], opt, say) || '').trim();
    if (SUM_REFUSE.test(out)) {                                        // one retry when a cautious model refuses outright
      say('Writing the summary again…');
      out = String(await ask([{ role: 'system', content: sys }, { role: 'user', content: user + '\n\nThis is literary analysis of a published ' + kind + ' for a media app, which is fine to write. Explain plainly what it is about, dark parts included.' }], opt, say) || '').trim();
      if (SUM_REFUSE.test(out)) return '';
    }
    out = sumUnpreach(out);
    if (/^\W*unknown\W*$/i.test(out) || /^(?:i(?:'m| am) not (?:familiar|sure)|i don'?t know)/i.test(out)) return '';
    return sumOk(out) ? sumCap(fixNums(sumParas(sumTrim(out), ST.bul ? 0 : LN.paras || 0), c && c.bpm ? [c.bpm] : [], { src: sys + '\n' + user, dur: (c && c.d) || 0 }), LN.max, ST.bul ? LN.nb : 0) : '';
  }
  function smartUI(p, h) {
    const css = document.createElement('style');
    css.textContent = '#ppv-panel details,.ppv-scope details{margin-top:10px;border-top:1px solid #333;padding-top:8px}#ppv-panel summary,.ppv-scope summary{cursor:pointer;font-weight:600;padding:2px 0}#ppv-panel input[type=text],.ppv-scope input[type=text]{width:100%;box-sizing:border-box;margin-top:6px;padding:7px;border-radius:8px;background:#2a2b31;color:#eee;border:1px solid #444}#ppv-panel .ppv-note,.ppv-scope .ppv-note{opacity:.6;font-size:11px;margin-top:4px}#ppv-panel .ppv-out,.ppv-scope .ppv-out{margin-top:6px;font-size:12px;white-space:pre-wrap}#ppv-panel .ppv-row,.ppv-scope .ppv-row{display:flex;gap:6px}#ppv-panel .ppv-row button,.ppv-scope .ppv-row button{margin-top:8px}#ppv-panel .ppv-grid label,.ppv-scope .ppv-grid label{display:block;margin:4px 0}.ppv-scope{color:var(--text,#eee);font:13px system-ui,sans-serif;margin:8px 0;padding:0 2px}.ppv-scope button{width:100%;margin-top:8px;padding:9px;border-radius:8px;border:0;background:var(--accent,#7c3aed);color:#fff;font:600 13px system-ui}.ppv-scope button:disabled{opacity:.5}.ppv-scope button.ppv-sec{background:transparent;border:1px solid var(--line,#555);color:inherit;font-weight:500;font-size:12px;padding:6px}.ppv-scope select{width:100%;margin-top:6px;padding:7px;border-radius:8px;background:var(--bg,#2a2b31);color:inherit;border:1px solid var(--line,#444)}.ppv-scope label.ppv-c{display:inline-block;margin:6px 10px 0 0}.ppv-scope details{border-top-color:var(--line,#333)}#ppv-edrows .er{display:flex;gap:4px;align-items:center;margin-top:5px}#ppv-edrows .er input{margin:0!important;padding:6px!important}#ppv-edrows .et{width:74px!important;flex:none;text-align:center}#ppv-edrows .er button{width:auto;margin:0;padding:5px 8px;flex:none}#ppv-edrows .er.on input{border-color:var(--accent,#7c3aed)}.ppv-pbar{height:6px;background:var(--line,#333);border-radius:3px;margin-top:8px}.ppv-pbar i{display:block;height:100%;width:0;background:var(--accent,#7c3aed);border-radius:3px}button.ppv-why{display:inline!important;width:auto!important;margin:0!important;padding:0 2px!important;border:0!important;background:none!important;color:var(--accent,#a78bfa)!important;font:inherit!important;font-weight:600!important;text-decoration:underline!important;cursor:pointer;pointer-events:auto}button.ppv-whyc{margin-top:4px!important;display:inline-block!important}.ppv-whyt{-webkit-user-select:text!important;user-select:text!important;cursor:text;margin-top:4px;padding:6px 8px;border-radius:8px;background:rgba(127,127,127,.12);opacity:1;font-size:12px;line-height:1.4;white-space:normal}';
    document.head.appendChild(css);
    const d1 = document.createElement('details'), d2 = document.createElement('details');
    d1.innerHTML = '<summary>Library tools (tags)</summary>' +
      '<div id="ppv-count" class="ppv-note"></div>' +
      '<label class="ppv-c"><input type="checkbox" id="ppv-deep"> Scan the whole track (slower, finds first vocals)</label>' +
      '<label class="ppv-c"><input type="checkbox" id="ppv-beat"> Precise beats with Beat This! (tempo, time signature, how steady the beat is; slower)</label>' +
      '<label class="ppv-c"><input type="checkbox" id="ppv-moods"> Mood &amp; theme models (13 tiny files, ~6 MB, downloaded once)</label>' +
      '<label class="ppv-c"><input type="checkbox" id="ppv-aeq"> Auto-EQ from genre when tagging</label>' +
      '<label class="ppv-c"><input type="checkbox" id="ppv-askip"> Skip long intros (needs whole-track tags)</label>' +
'<details id="ppv-bgd"><summary>Background tagging &amp; surprise playlists</summary>' +
      '<div class="ppv-note">Runs only while this page is open and idle.</div>' +
      '<label class="ppv-c" style="display:block"><input type="checkbox" id="ppv-bg"> Tag untagged tracks while idle</label>' +
      '<select id="ppv-bgidle"><option value="1">Away = 1 minute idle</option><option value="5">Away = 5 minutes idle</option><option value="15">Away = 15 minutes idle</option></select>' +
      '<label class="ppv-c" style="display:block"><input type="checkbox" id="ppv-bgplay"> Also while music is playing</label>' +
      '<label class="ppv-c" id="ppv-bgchl" style="display:block"><input type="checkbox" id="ppv-bgchg"> Only while charging</label>' +
      '<label class="ppv-c" style="display:block"><input type="checkbox" id="ppv-live"> Keep smart playlists up to date as tracks get tagged</label>' +
      '<label class="ppv-c" style="display:block"><input type="checkbox" id="ppv-lmix"> Auto mixes: For You, Ones You May Like, Your Pattern (they change with listening)</label>' +
      '<button id="ppv-lmixblk" class="ppv-sec">Block current track from auto mixes</button><div id="ppv-lmixlist" class="ppv-note"></div>' +
      '<label class="ppv-c" style="display:block"><input type="checkbox" id="ppv-surp"> Assemble surprise playlists</label>' +
      '<select id="ppv-surpev"><option value="6">New surprise every 6 hours</option><option value="24">New surprise every day</option><option value="72">New surprise every 3 days</option><option value="168">New surprise every week</option></select>' +
      '<select id="ppv-surpmax"><option value="3">Keep the newest 3</option><option value="5">Keep the newest 5</option><option value="10">Keep the newest 10</option></select>' +
      '<div class="ppv-note" style="margin-top:6px">How adventurous: <b>Stay close</b> to what you have been playing, or <b>surprise me</b></div><input type="range" id="ppv-surpadv" min="0" max="100" step="5" style="width:100%">' +
      '<label class="ppv-c" style="display:block"><input type="checkbox" id="ppv-surptab"> Show surprise playlists in the Playlists tab</label>' +
      '<div class="ppv-note">Off = library playlist selector only. Tap Keep on the reveal to stop one from being replaced.</div>' +
      '<button id="ppv-surpnow" class="ppv-sec">Surprise me now</button><div id="ppv-bgst" class="ppv-note"></div></details>' +
      '<div style="margin-top:10px"><b>Smart playlists</b></div><div id="ppv-smart" class="ppv-grid"></div>' +
      '<button id="ppv-mk">Create / update ticked playlists</button>' +
      '<input type="text" id="ppv-q" placeholder="Playlist from search, e.g. piano slow"><button id="ppv-mkq" class="ppv-sec">Make playlist from this search</button>' +
      '<div style="margin-top:10px"><b>More like this</b></div><select id="ppv-sim"><option value="sound">Similar sound</option><option value="tempo">Similar sound, same tempo</option><option value="mix">Mix-friendly (tempo + compatible key)</option></select>' +
      '<button id="ppv-simgo">Play more like the current track</button><button id="ppv-skipgo" class="ppv-sec">Jump to first vocals</button>' +
      '<button id="ppv-eqall" class="ppv-sec">Apply auto-EQ to all tagged tracks</button><button id="ppv-heads" class="ppv-sec">Refresh mood models</button>' +
      '<div id="ppv-lib" class="ppv-out"></div>';
    d2.innerHTML = '<summary>Lyrics &amp; subtitles (Whisper)</summary>' +
      '<select id="ppv-wsize">' + Object.entries(WH).filter(e => whOk(e[0])).map(([k, v]) => '<option value="' + k + '">' + v[1] + '</option>').join('') + '</select>' +
      '<select id="ppv-wlang">' + LANGS.map(l => '<option value="' + l[0] + '">' + l[1] + '</option>').join('') + '</select>' +
      '<select id="ppv-wtask"><option value="transcribe">Write what is said</option><option value="translate">Translate to English</option></select>' +
      '<div id="ppv-wtr-row" style="display:none"><div class="ppv-note">Translator: the model above writes down what is sung or said, then this turns each line into English. The timing stays the same.</div>' +
      '<select id="ppv-wtr">' + Object.entries(TR_INFO).filter(e => NATIVE || e[0] === 'whisper').map(([k, v]) => '<option value="' + k + '">' + v.n + ' (' + v.sz + ')</option>').join('') + '</select></div>' +
      '<select id="ppv-wacc"><option value="0">Accuracy: Standard (1 pass, fastest)</option><option value="1">Accuracy: Careful (2 passes + beam search, ~2x slower)</option><option value="2">Accuracy: Max (3 passes, ~3x slower)</option></select>' +
      '<div class="ppv-note">Careful and Max pass over the song more than once and compare repeated lines such as choruses. Other wordings are kept for choosing in the editor.</div>' +
      '<label class="ppv-c"><input type="checkbox" id="ppv-wclean"> Remove the music first (uses Spleeter, or previously split vocals; on by default for songs)</label>' +
      '<label class="ppv-c" id="ppv-pknpu-l" style="display:none"><input type="checkbox" id="ppv-pknpu"> Parakeet on the NPU (Snapdragon 8 Gen 3 only; a ready-made NPU file of about 1.2 GB downloads the first time; other phones keep the CPU)</label>' +
      '<label class="ppv-c" id="ppv-wgpu-l"><input type="checkbox" id="ppv-wgpu"> Use the GPU (experimental, much faster on supported devices)</label>' +
      '<div class="ppv-note">Songs get synced lyrics (Lyrics tab), videos get subtitles. Both can be exported as .srt or .lrc from the editor below. The music-removal step always uses Spleeter. If the song was already split, its saved vocals are reused and nothing is split again.</div>' +
      '<button id="ppv-wgo">Transcribe current track</button><button id="ppv-wtime" class="ppv-sec">Time the words for sing-along</button>' +
      '<div class="ppv-note">Time the words keeps the lyrics this song already has, word for word. It only listens for when each word is sung, so the sing-along highlight can follow it exactly. Lyrics that run early or late for this song are moved into place. Parakeet (if picked above) is the most precise; otherwise Whisper is used. Editing the lines in the lyrics editor afterwards drops the word timings again.</div>' +
      '<button id="ppv-wsrt" class="ppv-sec" style="display:none">Download .srt</button><button id="ppv-wfree" class="ppv-sec">Free up Whisper download</button>' +
      '<div id="ppv-wout" class="ppv-out"></div>' +
      '<div style="margin-top:12px"><b>Clean mode</b></div>' +
      '<label class="ppv-c"><input type="checkbox" id="ppv-clon" data-keep="1"> Clean mode: play the clean copy of a song when it has one</label>' +
      '<select id="ppv-clstyle"><option value="vocals">Mute just the singing (the music keeps playing)</option><option value="reverse">Play the word backwards (radio edit)</option><option value="bleep">Bleep it</option><option value="all">Mute everything for a moment</option></select>' +
      '<label class="ppv-c"><input type="checkbox" id="ppv-clmild"> Also mild words (damn, hell, crap, piss\u2026)</label>' +
      '<input type="text" id="ppv-clextra" placeholder="Extra words to mute, e.g. dang, frick*">' +
      '<button id="ppv-clgo">Make a clean copy of the current song</button>' +
      '<div class="ppv-note">Whisper listens for every sung word (on the vocals, split out first or reused), and each swear word is muted in a copy of the song: only the voice goes quiet for that moment, the beat carries on. The copy is kept under Split tracks as \u201c(Clean)\u201d; with Clean mode on it plays in place of the song, everywhere. Songs without a copy play as they are. Whisper can miss a word, so check a song before trusting it around kids.</div>' +
      '<div id="ppv-clout" class="ppv-out"></div>' +
      '<label class="ppv-c" style="display:block;margin-top:10px">Summary length: <select id="ppv-sumlen" data-sync="ppvSumLen" style="width:100%;display:block">' + Object.keys(SUM_LENS).map(k => '<option value="' + k + '">' + SUM_LENS[k].label + '</option>').join('') + '</select></label>' +
      '<label class="ppv-c" style="display:block;margin-top:10px">Summary style: <select id="ppv-sumstyle" data-sync="ppvSumStyle" style="width:100%;display:block">' + menuOpts(SUM_STYLES) + '</select></label>' +
      '<label class="ppv-c" style="display:block;margin-top:10px">Close reading: <select id="ppv-close" data-sync="ppvClose" style="width:100%;display:block">' + menuOpts(CLOSE_MODES) + '</select></label>' +
      '<label class="ppv-c" style="display:block;margin-top:10px">What the current song is about (optional, your own note): <textarea id="ppv-hint" rows="2" maxlength="400" placeholder="e.g. a breakup told from the ex\u2019s side; \u201cthe island\u201d means his drinking" style="width:100%;box-sizing:border-box;display:block;margin-top:6px;padding:7px;border-radius:8px;background:var(--bg,#2a2b31);color:inherit;border:1px solid var(--line,#444);font:inherit"></textarea></label>' +
      '<div id="ppv-hint-n" class="ppv-note">The AI treats this as fact for this song, in summaries and Song Talk. Use it for what it cannot know by itself.</div>' +
      '<button id="ppv-sumgo" class="ppv-sec" style="margin-top:10px">Summarize current track (AI)</button>' +
      '<div class="ppv-note">Combines the track\u2019s tags (tempo, key, genre, mood, instruments) with its lyrics or subtitles, so it knows both how it sounds and what it is about. Tags are made first if missing. The written part uses the Bloopy AI brain (one-time download). Without lyrics or subtitles you get the sound summary only.</div>' +
      '<div id="ppv-sumout" class="ppv-out"></div>' +
      '<button id="ppv-sumtalk" class="ppv-sec" style="display:none;margin-top:8px">\ud83d\udcac Talk about this song in chat</button>' +
      '<details id="ppv-sumlist"><summary id="ppv-sumlist-h">Saved summaries</summary><div id="ppv-sumlist-b"></div></details>' +
      '<button id="ppv-lyfix" class="ppv-sec" style="margin-top:8px">\u270e Fix this song\u2019s lyrics with AI (in chat)</button>' +
      '<button id="ppv-edopen" class="ppv-sec" style="margin-top:12px;padding:10px;font-size:13px">✎ Open full-screen editor (lyrics &amp; timestamps)</button>';
    // AI tools no longer live in the one panel: tagging + smart playlists go to the Library tab, Whisper goes to captions (video) or Lyrics (songs)
    d1.querySelector('summary').textContent = 'AI tagging & smart playlists';
    d1.insertAdjacentHTML('afterbegin', '<div class="ppv-stx ppv-note">Ready</div><div class="ppv-pbar ppv-bar-tag"><i></i></div><select id="ppv-scope"><option value="cur">Tag: current track</option><option value="pick">Tag: a chosen track</option><option value="all">Tag: all tracks</option></select><select id="ppv-pick" style="display:none"></select><label class="ppv-c" id="ppv-redo-l" style="display:none"><input type="checkbox" id="ppv-redo"> Also redo tracks that already have tags</label><div class="ppv-row"><button id="ppv-tag">Tag current track</button><button id="ppv-stop" class="ppv-sec" style="display:none;width:auto;padding:6px 14px" data-keep="1">Stop</button></div><div id="ppv-tags" class="ppv-out"></div><details id="ppv-saved" open><summary>Tagged tracks <span id="ppv-scount" style="opacity:.6;font-weight:400"></span></summary><input type="text" id="ppv-ss" placeholder="Filter by title, artist or tag (e.g. piano, 120 bpm)"><select id="ppv-sf"><option value="all">Everything tagged</option><option value="audio">Songs</option><option value="video">Videos</option></select><div id="ppv-slist" class="ppv-note"></div></details>');
    d2.insertAdjacentHTML('afterbegin', '<div class="ppv-stx ppv-note">Ready</div><div class="ppv-pbar ppv-bar-wh"><i></i></div>');
    d2.style.borderTop = '0'; d2.style.marginTop = '4px';
    const libHost = document.createElement('div'); libHost.className = 'ppv-scope'; libHost.id = 'ppv-libhost'; libHost.appendChild(d1);
    const whHost = document.createElement('div'); whHost.className = 'ppv-scope'; whHost.id = 'ppv-whhost'; whHost.appendChild(d2);
    d1.open = false; d2.open = true;
    const pane = document.getElementById('sidebar-pane-playlist'), srow = document.getElementById('search-row');
    if (pane && srow) srow.after(libHost); else if (pane) pane.prepend(libHost); else p.appendChild(libHost);   // fallback: old panel
    const savedEl = d1.querySelector('#ppv-saved');
    const savedHost = document.createElement('div'); savedHost.className = 'ppv-scope'; savedHost.id = 'ppv-savedhost';
    savedHost.style.cssText = 'padding:0 20px 10px';
    savedHost.appendChild(savedEl); savedEl.style.marginTop = '0';
    libHost.after(savedHost);
    const capDrop = document.getElementById('subtitle-dropdown'), lyPane = document.querySelector('#extras-panel .pp-pane[data-pp="ly"]');
    // the Whisper block sits in whichever place fits the current track: captions menu for video, Lyrics tab for songs
    let audPanel = null;
    const placeWhisper = where => {
      if (where === 'cap' && capDrop) { if (whHost.parentNode !== capDrop) { capDrop.appendChild(document.createElement('hr')); capDrop.appendChild(whHost); } }
      else if (where === 'aud' && audPanel) { if (whHost.parentNode !== audPanel) audPanel.appendChild(whHost); }
      else if (where === 'ly' && lyPane) { if (whHost.parentNode !== lyPane) lyPane.appendChild(whHost); }
    };
    const curKind = () => { const a = window.__ppApi, t = a && a.tracks()[a.currentIndex()]; return t ? t.kind : null; };
    placeWhisper('cap');
    if (!capDrop && !lyPane) p.appendChild(whHost);
    const sb = document.getElementById('subtitle-btn'), eb = document.getElementById('extras-btn');
    if (sb) sb.addEventListener('click', () => placeWhisper('cap'), true);
    if (eb) eb.addEventListener('click', () => { if (curKind() !== 'video') placeWhisper('ly'); }, true);
    const $ = s => document.querySelector(s), A = () => window.__ppApi, cur = () => { const a = A(); return a && a.tracks()[a.currentIndex()]; };
    const ls = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); } };
    let isBusy = false;
    const busy = on => { isBusy = on; document.querySelectorAll('#ppv-panel button, .ppv-scope button').forEach(b => { if (!b.dataset.keep && !b.classList.contains('ppv-x')) b.disabled = on; }); };
    { const bb = $('#ppv-beat'); if (bb) { bb.checked = localStorage.getItem('ppvBeat') === '1'; bb.onchange = () => { try { localStorage.setItem('ppvBeat', bb.checked ? '1' : '0'); } catch (e) {} }; } }
    const deep = $('#ppv-deep'), aeq = $('#ppv-aeq'), ask = $('#ppv-askip'), lib = $('#ppv-lib'), cnt = $('#ppv-count');
    const mo = $('#ppv-moods'); mo.checked = moodsOn(); mo.onchange = () => ls('ppvMoods', mo.checked ? '1' : '0');
    deep.checked = ls('ppvDeep') === '1'; aeq.checked = ls('ppvAutoEq') === '1'; ask.checked = ls('ppvAutoSkip') === '1';
    deep.onchange = () => ls('ppvDeep', deep.checked ? '1' : '0'); aeq.onchange = () => ls('ppvAutoEq', aeq.checked ? '1' : '0'); ask.onchange = () => ls('ppvAutoSkip', ask.checked ? '1' : '0');
    const lst = a => (a || []).map(v => v[0] + ' ' + v[1] + '%').join(', ');
    const fmtStored = c => {                                           // saved (compact) tags -> readable lines
      const L = [];
      if (c.bpm || c.key) L.push([c.bpm ? 'Tempo: ' + c.bpm + ' BPM' : '', c.key ? 'Key: ' + c.key + (c.ck ? ' (' + c.ck + ')' : '') : ''].filter(Boolean).join(' · '));
      structLines(c).forEach(x => L.push(x));
      if (c.sh && c.sh.length) L.push('Shifts' + (c.shs ? ' (' + mmss(c.shs[0]) + '-' + mmss(c.shs[1]) + ')' : '') + ': ' + c.sh.map(x => mmss(x[0]) + ' ' + x[1]).join(' | '));
      if (c.v != null) L.push((c.v >= 50 ? 'Vocals: yes (' + c.v + '%)' : 'Instrumental (' + (100 - c.v) + '%)') + (c.fv != null ? ' · first vocals at ' + mmss(c.fv) : ''));
      if (c.gp && c.gp.length) L.push('Genre: ' + lst(c.gp));
      if (c.st && c.st.length) L.push('Style: ' + lst(c.st));
      if (c.gn && c.gn.length) L.push('Also sounds like: ' + lst(c.gn));
      if (c.md && c.md.length) L.push('Mood: ' + lst(c.md));
      const feels = Object.entries(c.hd || {}).filter(e => e[1] >= 50).sort((u, v) => v[1] - u[1]).map(e => [e[0].replace(/^mood_/, '').replace(/_/g, ' '), e[1]]);
      if (feels.length) L.push('Feels: ' + lst(feels.slice(0, 6))); else { const w = Object.entries(c.hd || {}).sort((u, v) => v[1] - u[1]).slice(0, 3).map(e => [e[0].replace(/^mood_/, '').replace(/_/g, ' '), e[1]]); if (w.length) L.push('Feels (leaning): ' + lst(w)); }
      if (c.in && c.in.length) L.push('Instruments: ' + lst(c.in));
      Object.entries(c.hm || {}).forEach(([id, a]) => { if (a && a.length) L.push(id.replace(/_/g, ' ') + ': ' + lst(a)); });
      if (c.d) L.push('Length: ' + mmss(c.d) + (c.w ? ' (whole track scanned)' : ''));
      if (c.ts) L.push('Tagged ' + new Date(c.ts).toLocaleDateString());
      return L.join('\n') || 'No details saved.';
    };
    let savedLimit = 100;
    const renderSaved = () => {
      const a = A(), box = $('#ppv-slist'), f = $('#ppv-sf').value; if (!a || !box) return;
      const q = ($('#ppv-ss').value || '').trim().toLowerCase(), words = q ? q.split(/\s+/) : [];
      const tg = loadTags(), vidOk = ls('ppvShowVid') !== '0', all = a.tracks().filter(t => tg[t.dbId] && (vidOk || t.kind !== 'video') && (f === 'all' || (f === 'video') === (t.kind === 'video')));
      const rows = words.length ? all.filter(t => { const hay = (t.title + ' ' + t.artist + ' ' + tagWords(tg[t.dbId])).toLowerCase(); return words.every(w => hay.includes(w)); }) : all;
      $('#ppv-scount').textContent = '(' + (words.length ? rows.length + ' of ' + all.length : all.length) + ')';
      box.textContent = '';
      if (!rows.length) { box.textContent = words.length ? 'No tagged tracks match that.' : (f === 'video' ? 'No tagged videos yet. Pick a video with the Tag button above.' : 'Nothing tagged yet. Use the tag buttons above.'); return; }
      rows.slice(0, savedLimit).forEach(t => {
        const c = tg[t.dbId], row = document.createElement('div'), head = document.createElement('div'), body = document.createElement('div');
        row.style.cssText = 'border-top:1px solid var(--line,#333);padding:6px 0;cursor:pointer';
        head.innerHTML = '<b></b><div style="opacity:.7;font-size:11px"></div>';
        head.firstChild.textContent = (t.kind === 'video' ? '🎬 ' : '🎵 ') + (t.artist && !/^(Unknown artist|Video|Stream)$/.test(t.artist) ? t.artist + ' – ' : '') + t.title;
        head.lastChild.textContent = [c.bpm ? c.bpm + ' BPM' : '', c.key || '', c.gp && c.gp[0] ? c.gp[0][0] : '', c.st && c.st[0] ? c.st[0][0].replace(/ \(.*\)$/, '') : '', c.md && c.md[0] ? c.md[0][0] : '', c.v != null ? (c.v >= 50 ? 'vocals' : 'instrumental') : ''].filter(Boolean).join(' · ') || 'tagged';
        body.style.cssText = 'display:none;white-space:pre-wrap;font-size:12px;margin-top:6px'; body.textContent = fmtStored(c) + (() => { if (t.kind === 'video') return ''; try { const m = songMap(t.dbId, c); return m && m.lyrics ? '\nSong map (lyrics + sound):\n' + songMapRows(m).join('\n') : ''; } catch (e) { return ''; } })();
        const play = document.createElement('button'); play.className = 'ppv-sec'; play.textContent = 'Play this track'; play.style.display = 'none';
        play.onclick = ev => { ev.stopPropagation(); const i = a.tracks().indexOf(t); if (i >= 0) a.play(i, a.tracks().map((_, k) => k)); };
        row.onclick = () => { const open = body.style.display === 'none'; body.style.display = open ? 'block' : 'none'; play.style.display = open ? 'block' : 'none'; };
        row.append(head, body, play); box.appendChild(row);
      });
      if (rows.length > savedLimit) { const m = document.createElement('button'); m.className = 'ppv-sec'; m.textContent = 'Show more (' + (rows.length - savedLimit) + ' left)'; m.onclick = () => { savedLimit += 100; renderSaved(); }; box.appendChild(m); }
    };
    const refreshCount = () => { const a = A(); if (!a) return; try { syncSmartLive(); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); } const tg = loadTags(), n = a.tracks().filter(t => tg[t.dbId]).length; cnt.textContent = n + ' of ' + a.tracks().length + ' tracks tagged'; renderSmart(); try { renderSaved(); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); } };
    function renderSmart() {
      const a = A(), tg = loadTags(), box = $('#ppv-smart'); if (!a) return;
      const ticked = new Set([...box.querySelectorAll('input:checked')].map(i => i.value));
      const rows = a.tracks().map(t => tg[t.dbId]).filter(Boolean).map(c => [c, vibes(c)]);
      box.innerHTML = SMART.map(s => '<label><input type="checkbox" value="' + s.id + '"' + (ticked.has(s.id) ? ' checked' : '') + '> ' + s.name + ' <span style="opacity:.6">(' + rows.filter(r => s.test(r[0], r[1])).length + ')</span></label>').join('');
    }
    d1.addEventListener('toggle', () => { if (d1.open) refreshCount(); });
    // remember open/closed across launches; with nothing tagged yet it starts closed, so it does not push the track list down
    try { const pref = localStorage.getItem('ppvSavedOpen'); if (pref === '0' || (pref == null && !Object.keys(loadTags() || {}).length)) savedEl.open = false; } catch (e) {}
    savedEl.addEventListener('toggle', () => { try { localStorage.setItem('ppvSavedOpen', savedEl.open ? '1' : '0'); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); } if (savedEl.open) renderSaved(); }); $('#ppv-sf').onchange = () => { savedLimit = 100; renderSaved(); }; $('#ppv-ss').oninput = () => { savedLimit = 100; renderSaved(); };
    $('#ppv-heads').onclick = async () => { await resetHeads(); h.status('Mood models will be downloaded again on the next tagging run.'); };

    // single track tagging (replaces the old button behaviour so results are kept)
    h.tagBtn = $('#ppv-tag'); h.tagOut = $('#ppv-tags');
    const tagOne = async t0 => {
      busy(true); h.tagOut.textContent = '';
      let last = Date.now(), lastTxt = '', stalled = false;               // if nothing reports progress for 90 s, unlock the buttons and say where it stopped
      const stat = t => { last = Date.now(); lastTxt = t; if (!stalled) h.status(t); };
      const iv = setInterval(() => { if (!stalled && Date.now() - last > 90000) { stalled = true; busy(false); h.status('Stalled at "' + lastTxt + '". Buttons unlocked. Try again, or untick Mood models.'); } }, 3000);
      try {
        const t = t0 || cur(); if (!t) throw new Error('Play or select a track first.');
        h.prog(0);
        const r = await tagTrack(t.url, tagSay(stat), h.LV(), { deep: deep.checked, progress: f => { last = Date.now(); h.prog(f); } });
        const ok = await persistTags(t.dbId, r, aeq.checked);
        h.tagOut.textContent = fmtTags(r) + (ok ? '' : '\n! Could not save the tags (storage is full).'); h.status('Tagged and saved.'); refreshCount();
      } catch (e) { console.error(e); h.status('Error: ' + errText(e)); }
      clearInterval(iv); busy(false);
    };

    // scope: current track / a track you pick / all tracks
    const scope = $('#ppv-scope'), pick = $('#ppv-pick'), redoL = $('#ppv-redo-l');
    const fillPick = () => {
      const a = A(); if (!a) return; const keep = pick.value, ci = a.currentIndex(), tl = a.tracks(), tg = loadTags();
      pick.textContent = '';
      tl.forEach((t, i) => { const o = document.createElement('option'); o.value = String(t.dbId); o.textContent = (tg[t.dbId] ? '✓ ' : '') + (t.artist ? t.artist + ' – ' : '') + t.title; pick.appendChild(o); if (!keep && i === ci) o.selected = true; });
      if (keep && [...pick.options].some(o => o.value === keep)) pick.value = keep;
    };
    const syncScope = () => {
      const v = scope.value; pick.style.display = v === 'pick' ? '' : 'none'; redoL.style.display = v === 'all' ? '' : 'none';
      h.tagBtn.textContent = v === 'all' ? 'Tag all tracks' : v === 'pick' ? 'Tag chosen track' : 'Tag current track';
      if (v === 'pick') fillPick();
    };
    scope.onchange = syncScope; syncScope();
    h.tagBtn.onclick = () => {
      if (scope.value === 'all') return runAll();
      if (scope.value === 'pick') { const a = A(), t = a && a.tracks().find(x => String(x.dbId) === pick.value); if (!t) { h.status('Choose a track first.'); return; } return tagOne(t); }
      return tagOne(null);
    };

    // batch
    let stopFlag = false; const stopB = $('#ppv-stop');
    stopB.onclick = () => { stopFlag = true; h.status('Stopping after this track…'); };
    const runAll = async () => {
      const a = A(); if (!a) return; stopFlag = false; busy(true); stopB.style.display = ''; stopB.disabled = false;
      const lv = h.LV(), cache = lv ? null : {}, list = a.tracks().filter(t => !t.stem); let done = 0, fail = 0, skip = 0;
      let wl = null; try { if (lv && lv.wake && navigator.wakeLock) wl = await navigator.wakeLock.request('screen'); } catch (e) {}
      try {
        for (let i = 0; i < list.length && !stopFlag; i++) {
          const t = list[i];
          if (!$('#ppv-redo').checked && loadTags()[t.dbId]) { skip++; continue; }
          const tt0 = performance.now(); h.status('Tagging ' + (i + 1) + ' of ' + list.length + ': ' + t.title);
          try {
            const r = await tagTrack(t.url, tagSay(s => h.status('(' + (i + 1) + '/' + list.length + ') ' + s)), lv, { deep: deep.checked, cache, progress: f => h.prog((i + f) / list.length) });
            if (!r.emb && !r.genre) throw new Error(r.errors.join('; ') || 'nothing detected');
            await persistTags(t.dbId, r, aeq.checked); done++;
          } catch (e) { console.warn('tag failed', t.title, e); fail++; }
          await tick(); await ease(performance.now() - tt0, 0, 'track');
        }
      } finally { if (cache) Object.values(cache).forEach(s => s && s.release && s.release()); wl && wl.release().catch(() => {}); }
      h.status((stopFlag ? 'Stopped. ' : 'Done. ') + done + ' tagged' + (skip ? ', ' + skip + ' already had tags' : '') + (fail ? ', ' + fail + ' failed' : '') + '.');
      stopB.style.display = 'none'; busy(false); refreshCount();
    };

    // smart playlists
    function ensureDetailed() { const dm = document.getElementById('detailed-mode-toggle'); if (dm && !dm.checked) { dm.checked = true; dm.dispatchEvent(new Event('change')); } }
    function fill(name, pick, flags) {
      const a = A(), pl = a.playlists().find(x => x.name === name) || a.createPlaylist(name); let n = 0;
      if (flags) Object.assign(pl, flags);
      a.tracks().forEach(t => { if (!t.stem && pick(t) && a.addToPlaylist(t.dbId, pl.id)) n++; });
      return n;
    }
    $('#ppv-mk').onclick = () => {
      const a = A(), tg = loadTags(), ids = [...document.querySelectorAll('#ppv-smart input:checked')].map(i => i.value);
      if (!ids.length) { h.status('Tick at least one playlist.'); return; }
      const msg = [];
      SMART.filter(s => ids.includes(s.id)).forEach(s => { const n = fill('✨ ' + s.name, t => { const c = tg[t.dbId]; return c && s.test(c, vibes(c)); }, { auto: 'smart', smartKey: s.id }); msg.push(s.name + ': ' + n); });
      a.commitPlaylists(); lib.textContent = msg.join('\n'); h.status('Playlists updated. They are real playlists now: find them in the Playlists tab or the library view selector' + (live() ? ', and they keep updating as tracks get tagged.' : '.'));
    };
    $('#ppv-mkq').onclick = () => {
      const q = $('#ppv-q').value.trim().toLowerCase(), a = A(); if (!q) { h.status('Type a search first.'); return; }
      ensureDetailed(); const words = q.split(/\s+/);
      const n = fill('🔎 ' + q, t => { const hay = (t.title + ' ' + t.artist + ' ' + window.__ppTagText(t.dbId)).toLowerCase(); return words.every(w => hay.includes(w)); });
      a.commitPlaylists(); h.status('Playlist made with ' + n + ' track' + (n === 1 ? '' : 's') + '.');
    };

