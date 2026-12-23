  // ---------- Custom blend: the person's own mix of stem models (Android app) ----------
  // A blend is a list of steps and a list of stems to get out:
  //   { id, name, steps: [{ k, m, in, x }], outs: [{ n, src, minus, how, by }] }
  // step: k = its own key (kept when steps are removed), m = a MODELS id, in = what it listens to (null: the song), x = extra Mega instruments.
  // What a step listens to and what a stem is made of are written the same way: src = [{ s: step key, n: stem name }], minus = the song
  // without those sounds instead of the sounds themselves, how = 'auto' | 'one' | 'add', by = 'avg' | 'min' | 'max'.
  // auto: the same stem from two models that heard the same thing is two tries at one sound, so they are blended into one; anything
  // else is added up. The models run one after another through the usual engines (run() below, one model in memory at a time) and leave
  // WAV files; StemBlend.java lines those up and mixes them. The builder screen is blendUI, further down; the Stems panel calls it.
  const BLEND_KEY = 'ppvBlends', BLEND_ON = 'ppvBlendOn', BLEND_MAX = 6;
  const BLEND_FAMS = { 'all vocals': 'vocals', 'drum kit': 'drums', 'all guitars': 'guitar' };   // Mega's names for the stems other models have too
  const blendFam = n => { const l = String(n).toLowerCase(); return BLEND_FAMS[l] || l; };
  const blendName = s => String(s || '').replace(/[\\/:*?"<>|,&]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);   // goes into file names and a comma-separated setting
  const blendStepName = m => ({ mega: 'Mega', drumsep: 'DrumSep v2', drumsep6: 'DrumSep MDX23C', drumsep5: 'DrumSep 5 parts' })[m] || String(MODELS[m].label).replace(/\s*\([^)]*\)\s*$/, '').replace(/^.*?·\s*/, '');
  // The models a step can use: everything the app runs natively, except sets that only exist to mix, and SCNet (the owner ruled it out)
  const blendModels = () => Object.keys(MODELS).filter(k => k !== 'blend' && k !== 'scnet');
  // The stems a step can give. Mega: the instruments that are downloaded, plus the ones added to this step (downloaded when needed).
  const blendStepStems = st => {
    if (!st || !MODELS[st.m]) return [];
    if (MODELS[st.m].kind !== 'mega') return stemNames(st.m);
    const names = [...new Set(megaPicked().map(megaName).concat(st.x || []))];
    return names.includes('All vocals') ? names.concat('Instrumental') : names;
  };
  const blendSrcOk = (x, steps) => x && Array.isArray(x.src) ? { src: x.src.filter(q => q && steps.some(s => s.k === q.s) && typeof q.n === 'string').map(q => ({ s: q.s, n: q.n })),
    minus: !!x.minus, how: ['one', 'add'].includes(x.how) ? x.how : 'auto', by: ['min', 'max'].includes(x.by) ? x.by : 'avg' } : null;
  // Reads a blend defensively: a model that is gone takes its step along, and what pointed at that step loses it.
  function blendClean(b) {
    if (!b || !Array.isArray(b.steps) || !Array.isArray(b.outs)) return null;
    const steps = [];
    for (const s of b.steps) {
      if (!s || !s.k || !MODELS[s.m] || !blendModels().includes(s.m)) continue;
      const x = blendSrcOk(s.in, steps);                               // only earlier steps can be listened to
      steps.push({ k: String(s.k), m: s.m, in: x && x.src.length ? x : null, x: Array.isArray(s.x) ? s.x.filter(n => MEGA_INST.some(i => megaName(i) === n)) : [] });
    }
    const outs = b.outs.map(o => { const x = o && blendSrcOk(o, steps), n = o && blendName(o.n); return x && x.src.length && n ? Object.assign({ n }, x) : null; }).filter(Boolean);
    return { id: String(b.id), name: blendName(b.name) || 'Blend', steps, outs };
  }
  const blendLoad = () => { try { const a = JSON.parse(localStorage.getItem(BLEND_KEY) || '[]'); return Array.isArray(a) ? a.map(blendClean).filter(Boolean) : []; } catch (e) { return []; } };
  const blendSave = a => { try { localStorage.setItem(BLEND_KEY, JSON.stringify(a)); } catch (e) { if (typeof ppCaught === 'function') ppCaught(e); } };
  const blendCur = () => { const a = blendLoad(); return a.find(b => b.id === ls0(BLEND_ON)) || a[0] || null; };

  // Which sounds are blended into one and which are added up: a list of groups, each a list of { s, n }.
  function blendGroups(x, steps) {
    const g = new Map();
    x.src.forEach((q, i) => {
      const st = steps.find(s => s.k === q.s), inp = st && st.in;
      // a model that heard "the song without X" found what X left behind: that belongs on top of X, not averaged with it
      const heard = inp && inp.minus ? JSON.stringify([inp.how, inp.by, inp.src.map(v => v.s + v.n).sort()]) : '';
      const k = x.how === 'one' ? '*' : x.how === 'add' ? '#' + i : blendFam(q.n) + '|' + heard;
      if (!g.has(k)) g.set(k, []);
      g.get(k).push(q);
    });
    return [...g.values()];
  }
  // The same in words: "the average of Vocals (1) and Vocals (2), plus Drums (3)"
  function blendSay(x, steps) {
    const one = q => q.n + ' (' + (steps.findIndex(s => s.k === q.s) + 1) + ')';
    const and = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
    const verb = { avg: 'the average of ', min: 'only what is in all of ', max: 'everything in any of ' }[x.by] || '';
    const t = blendGroups(x, steps).map(g => g.length > 1 ? verb + and(g.map(one)) : one(g[0])).join(', plus ');
    return x.minus ? 'the song without ' + t : t;
  }
  // The steps a set of outputs needs, and only the stems of each that something uses.
  function blendPlan(b, outs) {
    const need = new Map();
    const visit = x => x.src.forEach(q => {
      const st = b.steps.find(s => s.k === q.s); if (!st) return;
      const first = !need.has(q.s); if (first) need.set(q.s, new Set());
      need.get(q.s).add(q.n);
      if (first && st.in) visit(st.in);
    });
    outs.forEach(visit);
    return b.steps.filter(s => need.has(s.k)).map(s => ({ st: s, stems: [...need.get(s.k)] }));
  }
  const megaHeads = names => [...new Set(names.map(n => n === 'Instrumental' ? 'vocal' : MEGA_INST.find(k => megaName(k) === n)).filter(Boolean))];
  // [storage key, file] pairs of every model in a blend (parts() asks for the chosen one: "have it?", downloads)
  function blendParts(b) {
    const m = new Map();
    if (b) for (const { st, stems } of blendPlan(b, b.outs)) {
      if (MODELS[st.m].kind === 'mega') { m.set('mega', MODELS.mega.file); megaHeads(stems).forEach(k => m.set('mega_' + k, MG + 'mega_' + k + '.onnx')); }
      else parts(st.m).forEach(([k, f]) => m.set(k, f));
    }
    return [...m];
  }

  // Runs the chosen blend; returns { stem name: { blob, ext } } for the wanted stems, like nativeStems.
  async function runBlend(wanted, opts, status, onProgress) {
    if (!NATIVE) throw new Error('Custom blends run in the Android app only.');
    const b = blendCur(); if (!b) throw new Error('Make a blend first: tap New blend.');
    // The second pass, mute vocal gaps and the vocal check move sound out of Vocals into the others, so they need the blend's own Vocals even when it is not ticked
    const nm = opts.nmask || (opts.judge || +opts.gate > 0 ? {} : null);
    const hid = !!(nm || opts.second) && !wanted.includes('Vocals') && b.outs.some(o => o.n === 'Vocals') && (wanted.includes('Instrumental') || wanted.includes('Other'));
    const outs = b.outs.filter(o => wanted.includes(o.n) || (hid && o.n === 'Vocals'));
    if (!outs.length) throw new Error('Tick at least one stem.');
    const plan = blendPlan(b, outs), made = {}, temp = new Set(), t0 = Date.now(), log = [];
    { const heads = plan.filter(p => MODELS[p.st.m].kind === 'mega').flatMap(p => megaHeads(p.stems));   // downloaded for this blend: they show up (and can be deleted) in the Mega list
      if (heads.length) { try { localStorage.setItem('ppvMegaInst', [...new Set(megaPicked().concat(heads))].join(',')); } catch (e) { if (typeof ppCaught === 'function') ppCaught(e); } } }
    const drop = p => { temp.delete(p); NP.deleteFiles({ paths: [p] }).catch(() => {}); };
    const put = async (x, song) => {                                   // the sound an input or an output describes, as a new WAV file
      const r = await NP.blendStems({ groups: blendGroups(x, b.steps).map(g => ({ mode: x.by, files: g.map(q => made[q.s + '|' + q.n]) })), from: x.minus ? song : undefined });
      temp.add(r.path); return r.path;
    };
    try {
      status('Preparing audio…');
      const saved = await nativeInput(window.Capacitor.Plugins.SpleeterSeparator, opts.track);
      const song = (await NP.blendSong({ input: saved.path })).path; temp.add(song);
      for (let i = 0; i < plan.length; i++) {
        const { st, stems } = plan[i], tag = plan.length > 1 ? ' (step ' + (i + 1) + ' of ' + plan.length + ': ' + blendStepName(st.m) + ')' : '';
        try {
          let input = song;
          if (st.in) { status('Mixing what this step listens to…' + tag); input = await put(st.in, song); }
          if (MODELS[st.m].kind === 'spleeter') input = (await NP.blendStems({ groups: [{ mode: 'avg', files: [input] }] })).path;   // that engine deletes its input: give it a copy
          const r = await run(st.m, null, stems, Object.assign({}, opts, { second: null, judge: null, gate: 0, mask: null, nmask: null, streamMp3: false, pathOnly: true, inputPath: input }),
            t => status(t + tag), f => onProgress((i + f) / plan.length * (opts.second ? SECOND_AT : 0.98)));
          for (const n of stems) { if (!r[n] || !r[n].path) throw new Error('it gave no ' + n + ' stem'); made[st.k + '|' + n] = r[n].path; temp.add(r[n].path); }
          if (st.in) drop(input);
          const m = /\((\d+ s on [^:).]+)/.exec(window.__ppLastSep || ''); log.push(blendStepName(st.m) + (m ? ' ' + m[1] : ''));
        } catch (e) {
          throw new Error('Step ' + (b.steps.indexOf(st) + 1) + ' of this blend (' + blendStepName(st.m) + ') failed: ' + errText(e));
        }
        // a stem nothing later uses is deleted right away: each one is about 10 MB per minute of music
        const later = new Set(plan.slice(i + 1).filter(p => p.st.in).flatMap(p => p.st.in.src).concat(outs.flatMap(o => o.src)).map(q => q.s + '|' + q.n));
        for (const k in made) if (!later.has(k)) { drop(made[k]); delete made[k]; }
      }
      const files = {};
      for (const o of outs) { status('Blending ' + o.n + '…'); files[o.n] = await put(o, song); }
      Object.values(made).concat(opts.second ? [] : song).forEach(drop);
      window.__ppLastSep = ' (' + Math.round((Date.now() - t0) / 1000) + ' s: ' + log.join(', ') + ')';
      await stemsAfter(files, Object.assign({}, opts, { song }), nm, hid, status, onProgress);
      Object.values(files).forEach(p => temp.add(p));                   // the second pass puts new files in place of the blend's
      onProgress(1);
      const res = {};
      for (const n of wanted) if (files[n]) res[n] = { blob: await nativeGrab(files[n]), ext: 'wav' };
      return res;
    } finally { if (temp.size) NP.deleteFiles({ paths: [...temp] }).catch(() => {}); }
  }

  // ---------- Custom blend: the builder (shown in the Stems panel when Custom blend is the chosen model) ----------
  // box: its element. c: { status, info, groups (the model cards' texts), refresh, busy }. Returns { draw, editing }.
  const BLEND_CSS = '.cb{margin-top:10px;font:13px/1.45 Inter,system-ui,sans-serif;color:var(--text,#e8e8ea)}' +
    '#ppv-panel .cb button{width:auto;margin:0;font:600 12.5px/1.25 Inter,system-ui,sans-serif;cursor:pointer}' +
    '.cb .cb-dim{color:var(--text-dim,#8b8c93);font-size:12px}.cb .cb-row{display:flex;flex-wrap:wrap;gap:6px;align-items:center}' +
    '#ppv-panel .cb .cbseg{min-height:34px;padding:6px 12px;border-radius:999px;border:1px solid var(--line,#2b2d35);background:transparent;color:var(--text,#e8e8ea)}' +
    '#ppv-panel .cb .cbseg.on{border-color:var(--accent,#6ee7d0);background:color-mix(in srgb,var(--accent,#6ee7d0) 14%,transparent)}' +
    '#ppv-panel .cb .cbseg.plain{border-color:transparent;color:var(--accent,#6ee7d0);padding:6px 4px}#ppv-panel .cb .cbseg.go{background:var(--accent,#6ee7d0);border-color:transparent;color:#06231d}' +
    '#ppv-panel .cb .cbseg.warn{color:#f08a8d}' +
    '.cb .cb-card{margin:8px 0;padding:10px 12px;border:1px solid var(--line,#2b2d35);border-radius:14px}' +
    '.cb .cb-h{margin:16px 0 0;font:700 10.5px Inter,system-ui,sans-serif;letter-spacing:.06em;text-transform:uppercase;color:var(--text-dim,#8b8c93)}' +
    '.cb .cb-top{display:flex;align-items:center;gap:10px}.cb .cb-no{flex:none;width:22px;height:22px;border-radius:50%;display:grid;place-items:center;font:700 12px Inter,system-ui,sans-serif;background:var(--accent,#6ee7d0);color:#06231d}' +
    '.cb .cb-t{flex:1;min-width:0}.cb .cb-t b{display:block;font-size:14px;font-weight:650;overflow-wrap:anywhere}' +
    '#ppv-panel .cb .cbseg.x{flex:none;width:34px;padding:0;border-color:transparent;color:var(--text-dim,#8b8c93);font-size:17px}' +
    '.cb .cb-l{margin:10px 0 5px;font-weight:600;font-size:12.5px}.cb .cb-say{margin-top:8px;font-size:12.5px;color:var(--accent,#6ee7d0)}' +
    '.cb .cb-tag{display:inline-block;font-size:10px;font-weight:700;padding:1px 7px;border-radius:999px;background:var(--accent,#6ee7d0);color:#06231d;white-space:nowrap}' +
    '.cb input[type=text]{width:100%;box-sizing:border-box}.cb ol{margin:8px 0 0;padding-left:20px}.cb ol li{margin:3px 0}';
  // What the clean-up and voice models expect to hear, so a new step listens to it when an earlier step gives it
  const blendWants = m => m === 'drumsep' || m === 'drumsep6' || m === 'drumsep5' ? 'drums' : /^(rofo_mf|vr_|rofo_derev|rofo_denoise)/.test(m) ? 'vocals' : '';

  // The builder's star tags: what a model is recommended for in a blend. Dec 2026 test, the app's own engines on a song with
  // known stems (vocals SDR): ViperX 17.1 and Kim 17.0, averaged 17.3; SW 16.5, and well ahead of BS Conformer (13.9) on drums and bass; MDX23C
  // 16.1, the quickest of the strong ones. Demucs and DrumSep: from their published scores, not part of that test.
  const BLEND_REC = { rofo_viperx: 'vocals', rofo_kim: 'vocals', mdx23c: 'quick vocals', rofo6: '4 to 6 stems', demucs4s: 'quick 4 stems', drumsep6: 'drum parts' };

  function blendUI(box, c) {
    if (!document.getElementById('ppv-cb-css')) { const s = document.createElement('style'); s.id = 'ppv-cb-css'; s.textContent = BLEND_CSS; document.head.appendChild(s); }
    let ed = null, pick = null, sure = '', msg = '', drawn = 0;       // ed: the draft being edited, pick: the step whose model list is open, sure: what a second tap would delete
    const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
    const btn = (txt, cls, fn, label) => { const b = el('button', 'cbseg' + (cls ? ' ' + cls : ''), txt); b.type = 'button'; if (label) b.setAttribute('aria-label', label); b.onclick = e => { e.stopPropagation(); fn(); }; return b; };
    const pill = (txt, on, fn) => { const b = btn(txt, on ? 'on' : '', fn); b.setAttribute('aria-pressed', on ? 'true' : 'false'); return b; };
    const info = m => (c.info && c.info[m]) || { n: blendStepName(m), sz: '' };
    const newKey = () => { let i = 1; while (ed.steps.some(s => s.k === 's' + i)) i++; return 's' + i; };

    // The stems a blend offers by itself: each kind of stem once, from the first step that gives it plus every other step that heard the same thing.
    function offered(steps) {
      const m = new Map(), heard = st => st.in ? JSON.stringify([st.in.minus, st.in.how, st.in.by, st.in.src]) : '';
      steps.forEach(st => blendStepStems(st).forEach(n => {
        const f = blendFam(n), have = m.get(f);
        if (!have) m.set(f, { n: MODELS[st.m].kind === 'mega' && n === 'All vocals' ? 'Vocals' : n, h: heard(st), src: [{ s: st.k, n }] });
        else if (have.h === heard(st) && !have.src.some(q => q.s === st.k)) have.src.push({ s: st.k, n });
      }));
      return [...m.values()].map(o => ({ n: o.n, src: o.src, minus: false, how: 'auto', by: 'avg' }));
    }
    const autoOuts = () => { if (ed && ed.auto) ed.outs = offered(ed.steps); };
    // A step changed or went: whatever pointed at a stem that is no longer there loses it.
    function prune() {
      const ok = q => { const st = ed.steps.find(s => s.k === q.s); return !!st && blendStepStems(st).includes(q.n); };
      ed.steps.forEach(s => { if (s.in) { s.in.src = s.in.src.filter(ok); if (!s.in.src.length) { s.in = null; s.pickIn = false; } } });
      ed.outs.forEach(o => { o.src = o.src.filter(ok); });
      ed.outs = ed.outs.filter(o => o.src.length || o.fresh);
      autoOuts();
    }
    function setModel(st, m) {
      st.m = m; st.x = [];
      const i = ed.steps.indexOf(st), w = blendWants(m);
      if (w && !st.in) for (let k = i - 1; k >= 0; k--) {             // a clean-up or voice model: hand it the stem it is made for
        const n = blendStepStems(ed.steps[k]).find(x => blendFam(x) === w);
        if (n) { st.in = { src: [{ s: ed.steps[k].k, n }], minus: false, how: 'auto', by: 'avg' }; st.pickIn = true; break; }
      }
      prune();
    }
    // Tick pills for the stems of the given steps, under each step's number and name
    function sources(host, x, steps, done) {
      steps.forEach(st => {
        const no = ed.steps.indexOf(st) + 1, names = blendStepStems(st);
        host.appendChild(el('div', 'cb-dim', no + '. ' + info(st.m).n)).style.margin = '8px 0 4px';
        const row = el('div', 'cb-row');
        names.forEach(n => { const at = x.src.findIndex(q => q.s === st.k && q.n === n);
          row.appendChild(pill(n, at >= 0, () => { if (at >= 0) x.src.splice(at, 1); else x.src.push({ s: st.k, n }); done(); draw(); })); });
        if (!names.length) row.appendChild(el('span', 'cb-dim', 'Add an instrument to this step first.'));
        host.appendChild(row);
      });
    }
    // Just these or the song without them, and how several are put together
    function howTo(host, x, words, done) {
      const seg = el('div', 'cb-row'); seg.style.marginTop = '10px';
      seg.appendChild(pill(words[0], !x.minus, () => { x.minus = false; done(); draw(); }));
      seg.appendChild(pill(words[1], x.minus, () => { x.minus = true; done(); draw(); }));
      host.appendChild(seg);
      const menu = (val, opts, set) => { const s = el('select'); opts.forEach(([v, t]) => { const o = el('option', '', t); o.value = v; s.appendChild(o); }); s.value = val; s.onchange = () => { set(s.value); done(); draw(); }; host.appendChild(s); };
      if (x.src.length > 1) menu(x.how, [['auto', 'Blend matching stems, add up the rest'], ['one', 'Blend them all into one'], ['add', 'Add them all up']], v => { x.how = v; });
      if (blendGroups(x, ed.steps).some(g => g.length > 1)) menu(x.by, [['avg', 'Average them (the usual pick)'], ['min', 'Keep only what they agree on (less bleed, thinner)'], ['max', 'Keep what any of them found (fuller, more bleed)']], v => { x.by = v; });
    }

    function stepCard(st, i) {
      const card = el('div', 'cb-card'), top = el('div', 'cb-top'), t = el('div', 'cb-t');
      top.appendChild(el('span', 'cb-no', i + 1));
      if (st.m) {
        const f = info(st.m), d = el('div', 'cb-dim', f.sz); d.dataset.have = st.m;
        t.appendChild(el('b', '', f.n)); t.appendChild(d); top.appendChild(t);
        top.appendChild(btn(pick === st.k ? 'Close' : 'Change', 'plain', () => { pick = pick === st.k ? null : st.k; draw(); }));
      } else { t.appendChild(el('b', '', 'Pick a model')); top.appendChild(t); }
      if (ed.steps.length > 1) top.appendChild(btn('\u00d7', 'x', () => { ed.steps.splice(i, 1); if (pick === st.k) pick = null; prune(); draw(); }, 'Remove step ' + (i + 1)));
      card.appendChild(top);
      if (!st.m || pick === st.k) {
        card.appendChild(el('div', 'cb-dim', '\u2605 marks the models recommended for a blend. To average the same stem from two models, take two that are both good at it: a weaker one pulls the result down.')).style.marginTop = '8px';
        const s = el('select'), rec = m => (BLEND_REC[m] ? 0 : 1);
        s.setAttribute('aria-label', 'Model for step ' + (i + 1));
        blendModels().sort((a, b) => rec(a) - rec(b)).forEach(m => { const o = el('option', '', info(m).n); o.value = m; s.appendChild(o); });
        if (st.m) s.value = st.m; else s.selectedIndex = -1;
        card.appendChild(s);
        s.onchange = () => { if (!s.value) return; pick = null; setModel(st, s.value); draw(); };
        const cards = {}; blendModels().forEach(m => { cards[m] = Object.assign({}, info(m), { rec: BLEND_REC[m] || '' }); });   // here the badge says what a model is recommended for in a blend
        if (window.ppPickList) window.ppPickList(s, { info: cards, groups: c.groups, order: c.order, max: '46vh' });
        if (s.__ppPick) s.style.setProperty('display', 'none', 'important');   // the cards take its place (the sheet's own style shows every menu)
        if (!st.m) return card;
      }
      if (MODELS[st.m].kind === 'mega') {
        const s = el('select'), have = blendStepStems(st), o0 = el('option', '', 'Add an instrument\u2026'); o0.value = ''; s.appendChild(o0);
        MEGA_INST.map(megaName).filter(n => !have.includes(n)).forEach(n => { const o = el('option', '', n + ' (25 MB)'); o.value = n; s.appendChild(o); });
        s.onchange = () => { if (s.value) { st.x = (st.x || []).concat(s.value); autoOuts(); draw(); } };
        card.appendChild(s);
      }
      if (i > 0) {
        card.appendChild(el('div', 'cb-l', 'Listens to'));
        const seg = el('div', 'cb-row');
        seg.appendChild(pill('The whole song', !st.pickIn, () => { st.pickIn = false; st.in = null; prune(); draw(); }));
        seg.appendChild(pill('An earlier step', st.pickIn, () => { st.pickIn = true; draw(); }));
        card.appendChild(seg);
        if (st.pickIn) {
          const x = st.in || { src: [], minus: false, how: 'auto', by: 'avg' };
          sources(card, x, ed.steps.slice(0, i).filter(s => s.m), () => { st.in = x.src.length ? x : null; autoOuts(); });
          if (x.src.length) howTo(card, x, ['Just this', 'The song without it'], () => { st.in = x; autoOuts(); });
        }
      }
      const w = blendWants(st.m), okIn = !w || (st.in && !st.in.minus);
      card.appendChild(el('div', 'cb-say', 'Splits ' + (st.in ? blendSay(st.in, ed.steps) : 'the whole song') + ' into ' + (blendStepStems(st).join(', ') || 'nothing yet') + '.'));
      if (st.pickIn && !st.in) card.appendChild(el('div', 'cb-dim', 'Tick what this step should listen to. Until then it gets the whole song.'));
      else if (!okIn) card.appendChild(el('div', 'cb-dim', w === 'drums' ? 'This model needs a Drums stem from an earlier step.' : 'This model works best on a Vocals stem from an earlier step.'));
      return card;
    }
    function outCard(o, i) {
      const card = el('div', 'cb-card'), top = el('div', 'cb-top');
      if (o.open) {
        const nm = el('input'); nm.type = 'text'; nm.value = o.n; nm.placeholder = 'Name of this stem'; nm.maxLength = 40; nm.oninput = () => { o.n = nm.value; ed.auto = false; }; top.appendChild(nm);
      } else {
        const t = el('div', 'cb-t'); t.appendChild(el('b', '', o.n)); t.appendChild(el('div', 'cb-dim', o.src.length ? blendSay(o, ed.steps) : 'Nothing ticked yet')); top.appendChild(t);
      }
      top.appendChild(btn(o.open ? 'Done' : 'Edit', 'plain', () => { o.open = !o.open; if (o.open) ed.auto = false; draw(); }));
      top.appendChild(btn('\u00d7', 'x', () => { ed.auto = false; ed.outs.splice(i, 1); draw(); }, 'Remove ' + o.n));
      card.appendChild(top);
      if (o.open) {
        sources(card, o, ed.steps.filter(s => s.m), () => {});
        if (o.src.length) { howTo(card, o, ['Just these', 'The song without these'], () => {}); card.appendChild(el('div', 'cb-say', 'Gives you ' + blendSay(o, ed.steps) + '.')); }
      }
      return card;
    }

    function start(b) {
      ed = b ? JSON.parse(JSON.stringify(b)) : { id: 'b' + Date.now().toString(36), name: '', steps: [{ k: 's1', m: '', in: null, x: [] }], outs: [], auto: true };
      ed.steps.forEach(s => { s.pickIn = !!s.in; });
      pick = null; msg = ''; draw(); c.refresh();
      box.scrollIntoView({ block: 'start' });
    }
    function save() {
      const list = blendLoad(), b = JSON.parse(JSON.stringify(ed)), bad = t => { msg = t; draw(); };
      b.steps = b.steps.filter(s => s.m);
      if (!b.steps.length) return bad('Pick a model for step 1 first.');
      const drum = b.steps.find(s => (s.m === 'drumsep' || s.m === 'drumsep6' || s.m === 'drumsep5') && !(s.in && !s.in.minus));
      if (drum) return bad('Step ' + (b.steps.indexOf(drum) + 1) + ' (' + blendStepName(drum.m) + ') needs a Drums stem to listen to. Pick one under "An earlier step".');
      const seen = [];
      for (const o of b.outs) {
        const n = blendName(o.n) || 'Stem', want = n; o.n = want;
        for (let k = 2; seen.includes(o.n.toLowerCase()); k++) o.n = want + ' ' + k;
        seen.push(o.n.toLowerCase());
      }
      b.outs = b.outs.filter(o => o.src.length);
      if (!b.outs.length) return bad('Add at least one stem to get out.');
      const idle = b.steps.filter(s => !blendPlan(b, b.outs).some(q => q.st.k === s.k));
      if (idle.length) return bad('Nothing uses step ' + idle.map(s => b.steps.indexOf(s) + 1).join(' and ') + '. Add one of its stems, or remove the step.');
      if (!blendName(b.name)) { let k = 1; while (list.some(x => x.name === 'Blend ' + k)) k++; b.name = 'Blend ' + k; }
      const clean = blendClean(b), at = list.findIndex(x => x.id === b.id);
      if (at >= 0) list[at] = clean; else list.push(clean);
      blendSave(list); choose(clean.id);
      try { localStorage.setItem('ppvStems_blend', clean.outs.map(o => o.n).join(',')); } catch (e) { if (typeof ppCaught === 'function') ppCaught(e); }   // a new or changed blend starts with all its stems ticked
      ed = null; pick = null; msg = ''; draw(); c.refresh();
    }
    const choose = id => { try { localStorage.setItem(BLEND_ON, id); } catch (e) { if (typeof ppCaught === 'function') ppCaught(e); } };

    // "downloaded" or the size, filled in once the phone has answered
    async function marks(no) {
      for (const d of box.querySelectorAll('[data-have]')) {
        const m = d.dataset.have; if (m === 'mega') continue;
        try { if (await haveModel(m) && no === drawn) d.textContent = info(m).sz + ' \u00b7 \u2713 downloaded'; } catch (e) { }
      }
      const g = box.querySelector('[data-get]'); if (!g) return;
      try { if (!(await haveModel('blend')) && no === drawn) g.style.display = ''; } catch (e) { }
    }

    function draw() {
      const no = ++drawn, keep = [];
      for (let e = box; e; e = e.parentElement) if (e.scrollTop) keep.push([e, e.scrollTop]);   // a tap must not throw the sheet back to the top
      box.textContent = '';
      const root = el('div', 'cb'); box.appendChild(root);
      if (!ed) {
        const list = blendLoad(), cur = blendCur();
        root.appendChild(el('div', 'cb-dim', 'Pick the models, what each one hands to the next, and the stems you want. They run one after another, so a blend takes as long as its models together.'));
        const row = el('div', 'cb-row'); row.style.margin = '10px 0';
        list.forEach(b => row.appendChild(pill(b.name, cur && b.id === cur.id, () => { if (c.busy()) return; choose(b.id); sure = ''; draw(); c.refresh(); })));
        row.appendChild(btn('+ New blend', list.length ? '' : 'go', () => { if (!c.busy()) start(null); }));
        root.appendChild(row);
        if (cur) {
          const card = el('div', 'cb-card'), ol = el('ol');
          card.appendChild(el('b', '', cur.name));
          cur.steps.forEach(s => { const li = el('li', '', info(s.m).n); li.appendChild(el('span', 'cb-dim', ' splits ' + (s.in ? blendSay(s.in, cur.steps) : 'the whole song'))); ol.appendChild(li); });
          card.appendChild(ol);
          const ul = el('div'); ul.style.marginTop = '8px';
          cur.outs.forEach(o => { const d = el('div', '', o.n + ' '); d.appendChild(el('span', 'cb-dim', '= ' + blendSay(o, cur.steps))); ul.appendChild(d); });
          card.appendChild(ul);
          const bs = el('div', 'cb-row'); bs.style.marginTop = '10px';
          bs.appendChild(btn('Edit', '', () => { if (!c.busy()) start(cur); }));
          bs.appendChild(btn('Copy', '', () => { if (c.busy()) return; const b = JSON.parse(JSON.stringify(cur)); b.id = 'b' + Date.now().toString(36); b.name = blendName(cur.name.slice(0, 34) + ' copy'); start(b); }));
          bs.appendChild(btn(sure === cur.id ? 'Tap again to delete' : 'Delete', 'warn', () => {
            if (c.busy()) return;
            if (sure !== cur.id) { sure = cur.id; draw(); return; }
            sure = ''; const a = blendLoad().filter(b => b.id !== cur.id); blendSave(a); choose(a[0] ? a[0].id : ''); draw(); c.refresh();
          }));
          const get = btn('Download its models', 'go', async () => {
            if (c.busy()) return; get.disabled = true;
            try { await downloadModel('blend', c.status); c.status('Every model in ' + cur.name + ' is downloaded.'); } catch (e) { c.status('Error: ' + errText(e)); }
            draw(); c.refresh();
          });
          get.dataset.get = '1'; get.style.display = 'none'; bs.appendChild(get);
          card.appendChild(bs);
          root.appendChild(card);
        }
      } else {
        const nm = el('input'); nm.type = 'text'; nm.placeholder = 'Name of this blend (optional)'; nm.maxLength = 40; nm.value = ed.name; nm.oninput = () => { ed.name = nm.value; };
        root.appendChild(nm);
        root.appendChild(el('div', 'cb-h', 'Models, in order'));
        ed.steps.forEach((s, i) => root.appendChild(stepCard(s, i)));
        const last = ed.steps[ed.steps.length - 1];
        if (last && last.m && ed.steps.length < BLEND_MAX) root.appendChild(btn('+ Add a model', '', () => { ed.steps.push({ k: newKey(), m: '', in: null, x: [], pickIn: false }); draw(); }));
        if (ed.steps.some(s => s.m)) {
          root.appendChild(el('div', 'cb-h', 'Stems you get'));
          ed.outs.forEach((o, i) => root.appendChild(outCard(o, i)));
          const add = el('div', 'cb-row'), have = ed.outs.map(o => o.n.toLowerCase());
          if (!ed.auto) offered(ed.steps.filter(s => s.m)).filter(o => !have.includes(o.n.toLowerCase())).forEach(o => add.appendChild(btn('+ ' + o.n, '', () => { ed.outs.push(o); draw(); })));
          add.appendChild(btn('+ Your own mix', '', () => { ed.auto = false; ed.outs.push({ n: '', src: [], minus: false, how: 'auto', by: 'avg', open: true, fresh: true }); draw(); }));
          root.appendChild(add);
        }
        if (msg) root.appendChild(el('div', 'cb-say', msg)).style.color = '#f08a8d';
        const foot = el('div', 'cb-row'); foot.style.marginTop = '14px';
        foot.appendChild(btn('Save blend', 'go', save));
        foot.appendChild(btn('Cancel', '', () => { ed = null; pick = null; msg = ''; draw(); c.refresh(); }));
        root.appendChild(foot);
      }
      keep.forEach(([e, y]) => { e.scrollTop = y; });
      marks(no);
    }
    return { draw, editing: () => !!ed };
  }
