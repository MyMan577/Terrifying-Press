// Parametric EQ: any number of filters (up to 16) with their own type, frequency, Q and gain, plus a preamp, on top of
// the 10-band graphic EQ. Settings > Playback & audio > Parametric EQ. Headphone profiles from AutoEq (or any
// EqualizerAPO "ParametricEQ.txt") can be imported from a file or pasted in.
//
// One set of formulas (RBJ cookbook, the same ones EqualizerAPO and AutoEq use) drives both engines:
//   - the native player (FxAudioProcessor.kt, Biquad.peaking / shelfQ), sent through PPNative's effect provider;
//   - the page's Web Audio graph (16-booster-...: rewireFilterChain), as IIRFilterNodes with these exact coefficients,
//     because Web Audio's own shelf filters ignore Q.
// State: localStorage ppPeqV1 = { on, pre (dB), name, bands: [{ t: 'pk'|'ls'|'hs', f (Hz), q, g (dB) }] }.
//
// The 31-band graphic EQ (Settings > Playback & audio > 31-band equalizer) runs on the same engine: 31 peak filters at the
// ISO third-octave frequencies, Q 4.32 (one third of an octave wide), ahead of the parametric filters.
// State: localStorage ppGeq31V1 = { on, g: [31 gains in dB] }.
(function(){
  var KEY = 'ppPeqV1', MAX = 16, TYPES = { pk: 0, ls: 1, hs: 2 };
  var st = load();
  var G31_F = [20, 25, 31.5, 40, 50, 63, 80, 100, 125, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500, 3150, 4000, 5000, 6300, 8000, 10000, 12500, 16000, 20000];
  var G31_Q = 4.32, G31_KEY = 'ppGeq31V1';
  var g31 = (function(){
    var o = null; try { o = JSON.parse(localStorage.getItem(G31_KEY) || 'null'); } catch(e){}
    var g = (o && Array.isArray(o.g) ? o.g : []).slice(0, 31).map(function(v){ return num(v, 0, -12, 12); });
    while (g.length < 31) g.push(0);
    return { on: !!(o && o.on), g: g };
  })();
  function saveG31(){ try { localStorage.setItem(G31_KEY, JSON.stringify(g31)); } catch(e){ if (typeof ppCaught === 'function') ppCaught(e); } changed(); }
  // Every filter that plays: the 31 bands (when on) and then the parametric ones (when on)
  function allBands(){
    var out = [];
    if (g31.on) g31.g.forEach(function(v, i){ if (Math.abs(v) >= 0.05) out.push({ t: 'pk', f: G31_F[i], q: G31_Q, g: v }); });
    if (st.on) st.bands.forEach(function(b){ if (Math.abs(b.g) >= 0.05) out.push(b); });
    return out;
  }
  function preDb(){ return st.on ? st.pre : 0; }
  function load(){
    var o = null; try { o = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch(e){}
    if (!o || typeof o !== 'object') o = {};
    var bands = Array.isArray(o.bands) ? o.bands.filter(ok).slice(0, MAX) : [];
    return { on: !!o.on, pre: num(o.pre, 0, -30, 12), name: typeof o.name === 'string' ? o.name.slice(0, 80) : '', bands: bands };
  }
  function num(v, d, lo, hi){ v = +v; if (!isFinite(v)) v = d; return Math.min(hi, Math.max(lo, v)); }
  function ok(b){ return b && TYPES.hasOwnProperty(b.t) && isFinite(+b.f) && isFinite(+b.q) && isFinite(+b.g); }
  function clean(b){ return { t: TYPES.hasOwnProperty(b.t) ? b.t : 'pk', f: num(b.f, 1000, 10, 24000), q: num(b.q, 1, 0.05, 30), g: num(b.g, 0, -30, 30) }; }
  function save(){
    try { localStorage.setItem(KEY, JSON.stringify(st)); } catch(e){ if (typeof ppCaught === 'function') ppCaught(e); }
    changed();
  }
  function active(){ return Math.abs(preDb()) >= 0.05 || allBands().length > 0; }

  // ---------- coefficients (normalised: a0 = 1) ----------
  function coefs(b, sr){
    var A = Math.pow(10, b.g / 40), w = 2 * Math.PI * Math.min(b.f, sr * 0.49) / sr, c = Math.cos(w), al = Math.sin(w) / (2 * Math.max(b.q, 0.05));
    var r;
    if (b.t === 'pk') r = [1 + al * A, -2 * c, 1 - al * A, 1 + al / A, -2 * c, 1 - al / A];
    else {
      var s = b.t === 'hs' ? -1 : 1, sa = 2 * Math.sqrt(A) * al;
      r = [A * ((A + 1) - s * (A - 1) * c + sa), s * 2 * A * ((A - 1) - s * (A + 1) * c), A * ((A + 1) - s * (A - 1) * c - sa),
           (A + 1) + s * (A - 1) * c + sa, -s * 2 * ((A - 1) + s * (A + 1) * c), (A + 1) + s * (A - 1) * c - sa];
    }
    return { b: [r[0] / r[3], r[1] / r[3], r[2] / r[3]], a: [1, r[4] / r[3], r[5] / r[3]] };
  }
  // Magnitude in dB of the whole parametric EQ at f (for the curve)
  function responseDb(f, sr){
    var db = preDb(), w = 2 * Math.PI * f / sr;
    allBands().forEach(function(b){
      if (Math.abs(b.g) < 0.05) return;
      var k = coefs(b, sr), cr = Math.cos(w), ci = -Math.sin(w), c2r = Math.cos(2 * w), c2i = -Math.sin(2 * w);
      var nr = k.b[0] + k.b[1] * cr + k.b[2] * c2r, ni = k.b[1] * ci + k.b[2] * c2i;
      var dr = 1 + k.a[1] * cr + k.a[2] * c2r, di = k.a[1] * ci + k.a[2] * c2i;
      db += 10 * Math.log10((nr * nr + ni * ni) / (dr * dr + di * di));
    });
    return db;
  }

  // ---------- EqualizerAPO / AutoEq import ----------
  // "Preamp: -6.2 dB" and "Filter 1: ON PK Fc 105 Hz Gain 2.9 dB Q 0.70" (LSC / HSC / LS / HS for shelves).
  function parse(text){
    var out = { pre: 0, bands: [] };
    String(text || '').split(/\r?\n/).forEach(function(line){
      var m = line.match(/^\s*preamp\s*:\s*(-?[\d.]+)\s*db/i);
      if (m){ out.pre = num(m[1], 0, -30, 12); return; }
      m = line.match(/^\s*filter\s*\d*\s*:\s*on\s+(pk|peq|peak|lsc?|hsc?|lowshelf|highshelf)\b(?:\s+[\d.]+\s*db)?\s+fc\s+([\d.]+)\s*hz\s+gain\s+(-?[\d.]+)\s*db(?:\s+q\s+([\d.]+))?/i);
      if (!m || out.bands.length >= MAX) return;
      var t = /^(ls|lowshelf)/i.test(m[1]) ? 'ls' : /^(hs|highshelf)/i.test(m[1]) ? 'hs' : 'pk';
      out.bands.push(clean({ t: t, f: m[2], q: m[4] != null ? m[4] : 0.707, g: m[3] }));
    });
    return out;
  }

  // ---------- Web Audio ----------
  function sig(){ return active() ? JSON.stringify([preDb(), allBands()]) : ''; }
  function nodes(ctx){
    var out = [];
    if (!active()) return out;
    if (Math.abs(preDb()) >= 0.05){ var g = ctx.createGain(); g.gain.value = Math.pow(10, preDb() / 20); out.push(g); }
    allBands().forEach(function(b){
      if (Math.abs(b.g) < 0.05) return;
      var k = coefs(b, ctx.sampleRate);
      try { out.push(ctx.createIIRFilter(k.b, k.a)); } catch(e){ if (typeof ppCaught === 'function') ppCaught(e); }
    });
    return out;
  }
  // Native player: [type, Hz, Q, dB] per filter, flattened
  function nativeParams(){
    if (!active()) return { peq: [], peqPre: 0 };
    var a = [];
    allBands().forEach(function(b){ a.push(TYPES[b.t], b.f, b.q, b.g); });
    return { peq: a, peqPre: preDb() };
  }
  function changed(){
    try { if (typeof window.__ppRewireEq === 'function') window.__ppRewireEq(); } catch(e){ if (typeof ppCaught === 'function') ppCaught(e); }
    draw();
  }

  window.PPPeq = { g31: function(){ return g31; }, active: active, sig: sig, nodes: nodes, nativeParams: nativeParams, parse: parse, coefs: coefs, state: function(){ return st; } };

  // ---------- UI ----------
  var sec = null, canvas = null, list = null, onCb = null, preIn = null, nameEl = null;
  var TYPE_NAMES = [['pk', 'Peak'], ['ls', 'Low shelf'], ['hs', 'High shelf']];
  function el(tag, cls, txt){ var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function field(label, val, step, min, max, onIn){
    var w = el('label', 'peq-f'); w.appendChild(el('span', null, label));
    var i = el('input'); i.type = 'number'; i.step = step; i.min = min; i.max = max; i.value = val; i.inputMode = 'decimal';
    i.addEventListener('change', function(){ onIn(i); });
    w.appendChild(i); return w;
  }
  function renderBands(){
    list.textContent = '';
    st.bands.forEach(function(b, idx){
      var row = el('div', 'peq-band');
      var sel = el('select'); TYPE_NAMES.forEach(function(t){ var o = el('option', null, t[1]); o.value = t[0]; sel.appendChild(o); }); sel.value = b.t;
      sel.addEventListener('change', function(){ b.t = sel.value; save(); });
      row.appendChild(sel);
      row.appendChild(field('Hz', Math.round(b.f), 1, 10, 24000, function(i){ b.f = num(i.value, b.f, 10, 24000); i.value = Math.round(b.f); save(); }));
      row.appendChild(field('dB', b.g, 0.1, -30, 30, function(i){ b.g = num(i.value, b.g, -30, 30); i.value = b.g; save(); }));
      row.appendChild(field('Q', b.q, 0.01, 0.05, 30, function(i){ b.q = num(i.value, b.q, 0.05, 30); i.value = b.q; save(); }));
      var x = el('button', 'peq-x', '\u2715'); x.type = 'button'; x.setAttribute('aria-label', 'Remove this filter');
      x.addEventListener('click', function(){ st.bands.splice(idx, 1); save(); renderBands(); });
      row.appendChild(x);
      list.appendChild(row);
    });
  }
  function renderTop(){
    if (onCb) onCb.checked = st.on;
    if (preIn) preIn.value = st.pre;
    if (nameEl){ nameEl.textContent = st.name ? 'Profile: ' + st.name : ''; nameEl.hidden = !st.name; }
  }
  function draw(){
    if (!canvas || !canvas.isConnected) return;
    var dpr = window.devicePixelRatio || 1, W = canvas.clientWidth || 300, Hh = canvas.clientHeight || 120;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(Hh * dpr);
    var c = canvas.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, Hh);
    var cs = getComputedStyle(document.documentElement), acc = (cs.getPropertyValue('--accent') || '#7c5cff').trim(), dim = 'rgba(128,128,128,.35)';
    var R = 15, y = function(db){ return Hh / 2 - (db / R) * (Hh / 2 - 6); }, x = function(f){ return Math.log(f / 20) / Math.log(1000) * W; };
    c.strokeStyle = dim; c.lineWidth = 1; c.font = '10px system-ui, sans-serif'; c.fillStyle = dim;
    [100, 1000, 10000].forEach(function(f){ c.beginPath(); c.moveTo(x(f), 0); c.lineTo(x(f), Hh); c.stroke(); c.fillText(f >= 1000 ? f / 1000 + 'k' : f, x(f) + 3, Hh - 3); });
    c.beginPath(); c.moveTo(0, y(0)); c.lineTo(W, y(0)); c.stroke();
    c.strokeStyle = acc; c.lineWidth = 2; c.globalAlpha = st.on ? 1 : 0.4; c.beginPath();
    for (var px = 0; px <= W; px += 2){ var f = 20 * Math.pow(1000, px / W), d = Math.max(-R, Math.min(R, responseDb(f, 48000))); if (px) c.lineTo(px, y(d)); else c.moveTo(px, y(d)); }
    c.stroke(); c.globalAlpha = 1;
  }
  function importText(text, name){
    var p = parse(text);
    if (!p.bands.length){ toast('No filters found. Use a ParametricEQ.txt file from AutoEq or EqualizerAPO.'); return; }
    st.bands = p.bands; st.pre = p.pre; st.on = true; st.name = name || '';
    save(); renderTop(); renderBands();
    toast('Imported ' + p.bands.length + ' filters' + (p.pre ? ', preamp ' + p.pre + ' dB' : ''));
  }
  function toast(m){ try { if (window.ppToast) window.ppToast(m); else if (typeof showToast === 'function') showToast(m); } catch(e){} }
  function buildG31(){
    var pane = document.getElementById('sidebar-pane-settings'); if (!pane || document.getElementById('geq31-section')) return;
    var css = el('style'); css.textContent =
      '#geq31-section .g31-row{display:flex;gap:2px;overflow-x:auto;padding:6px 2px 4px;-webkit-overflow-scrolling:touch}' +
      '#geq31-section .g31-b{flex:0 0 30px;display:flex;flex-direction:column;align-items:center;font-size:10px;color:var(--text-dim)}' +
      '#geq31-section .g31-b input{writing-mode:vertical-lr;direction:rtl;-webkit-appearance:slider-vertical;appearance:slider-vertical;width:22px;height:150px;margin:4px 0;accent-color:var(--accent)}' +
      '#geq31-section .g31-v{font-variant-numeric:tabular-nums;min-height:13px}' +
      '#geq31-section .peq-btns{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px}';
    document.head.appendChild(css);
    var s = el('div', 'settings-section'); s.id = 'geq31-section';
    s.innerHTML = '<div class="settings-section-label">31-band equalizer</div>' +
      '<div class="settings-row"><div class="settings-row-text"><div class="settings-row-title">31-band equalizer</div>' +
      '<div class="settings-row-sub">A slider for every third of an octave, from 20 Hz to 20 kHz, up to 12 dB each way. It plays together with the 10-band equalizer and the parametric EQ; the curve under Parametric EQ shows the two together.</div></div>' +
      '<label class="settings-switch"><input type="checkbox" id="g31-on"><span class="settings-switch-track"><span class="settings-switch-thumb"></span></span></label></div>' +
      '<div class="g31-row" role="group" aria-label="31 band sliders"></div>' +
      '<div class="peq-btns"><button type="button" class="g31-flat">Flat</button></div>';
    var on = s.querySelector('#g31-on'), row = s.querySelector('.g31-row');
    on.checked = g31.on;
    on.addEventListener('change', function(){ g31.on = on.checked; saveG31(); });
    var vals = [], t31 = 0;
    G31_F.forEach(function(f, i){
      var b = el('div', 'g31-b'), v = el('span', 'g31-v'), r = el('input');
      r.type = 'range'; r.min = -12; r.max = 12; r.step = 0.5; r.value = g31.g[i];
      var name = f >= 1000 ? (f / 1000) + 'k' : String(f);
      r.setAttribute('aria-label', name + ' hertz'); r.setAttribute('orient', 'vertical');
      var show = function(){ var x = +r.value; v.textContent = x ? (x > 0 ? '+' : '') + x : '0'; };
      show(); vals.push([r, show]);
      // While dragging, the sound follows a moment later (rebuilding the page's filters on every step would click)
      r.addEventListener('input', function(){ g31.g[i] = +r.value; show(); if (!g31.on){ g31.on = true; on.checked = true; } clearTimeout(t31); t31 = setTimeout(saveG31, 120); });
      r.addEventListener('change', function(){ clearTimeout(t31); saveG31(); });
      b.appendChild(v); b.appendChild(r); b.appendChild(el('span', null, name));
      row.appendChild(b);
    });
    s.querySelector('.g31-flat').addEventListener('click', function(){
      g31.g = g31.g.map(function(){ return 0; }); vals.forEach(function(x){ x[0].value = 0; x[1](); }); saveG31();
    });
    pane.appendChild(s);
  }
  function build(){
    var pane = document.getElementById('sidebar-pane-settings'); if (!pane || document.getElementById('peq-section')) return;
    var css = el('style'); css.textContent =
      '#peq-section canvas{width:100%;height:120px;display:block;margin:8px 0;border-radius:10px;background:rgba(127,127,127,.08)}' +
      '#peq-section .peq-band{display:flex;gap:6px;align-items:flex-end;flex-wrap:wrap;margin:6px 0}' +
      '#peq-section .peq-band select{flex:1 1 96px;min-width:90px}' +
      '#peq-section .peq-f{display:flex;flex-direction:column;font-size:11px;color:var(--text-dim);flex:1 1 60px}' +
      '#peq-section .peq-f input{width:100%;min-width:0;box-sizing:border-box}' +
      '#peq-section .peq-x{flex:0 0 auto;padding:6px 10px}' +
      '#peq-section .peq-btns{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px}' +
      '#peq-section textarea{width:100%;box-sizing:border-box;min-height:90px;margin-top:8px;font:12px ui-monospace,monospace}' +
      '#peq-section .peq-name{font-size:12px;color:var(--text-dim);margin-top:4px}';
    document.head.appendChild(css);
    sec = el('div', 'settings-section'); sec.id = 'peq-section';
    sec.innerHTML = '<div class="settings-section-label">Parametric EQ</div>' +
      '<div class="settings-row"><div class="settings-row-text"><div class="settings-row-title">Parametric EQ</div>' +
      '<div class="settings-row-sub">Your own filters, each with its frequency, gain and width (Q), after the 10-band equalizer. Import a headphone profile from AutoEq (its ParametricEQ.txt) to correct your headphones.</div></div>' +
      '<label class="settings-switch"><input type="checkbox" id="peq-on"><span class="settings-switch-track"><span class="settings-switch-thumb"></span></span></label></div>' +
      '<div class="peq-name" hidden></div><canvas aria-label="Frequency response of the parametric EQ"></canvas>' +
      '<div class="settings-row"><div class="settings-row-text"><div class="settings-row-title">Preamp</div><div class="settings-row-sub">Lowers the level first, so boosts don\u2019t clip. dB.</div></div></div>' +
      '<div class="peq-list"></div>' +
      '<div class="peq-btns"><button type="button" class="peq-add">Add filter</button><button type="button" class="peq-file">Import file</button>' +
      '<button type="button" class="peq-paste">Paste profile</button><button type="button" class="peq-clear">Clear</button></div>' +
      '<textarea class="peq-text" hidden placeholder="Preamp: -6.2 dB&#10;Filter 1: ON LSC Fc 105 Hz Gain 2.9 dB Q 0.70&#10;..."></textarea>' +
      '<div class="peq-btns"><button type="button" class="peq-apply" hidden>Use this profile</button></div>' +
      '<input type="file" class="peq-input" accept=".txt,text/plain" hidden>';
    canvas = sec.querySelector('canvas'); list = sec.querySelector('.peq-list'); onCb = sec.querySelector('#peq-on'); nameEl = sec.querySelector('.peq-name');
    var preRow = sec.querySelectorAll('.settings-row')[1];
    var pf = field('dB', st.pre, 0.1, -30, 12, function(i){ st.pre = num(i.value, st.pre, -30, 12); i.value = st.pre; save(); });
    pf.style.flex = '0 0 90px'; preRow.appendChild(pf); preIn = pf.querySelector('input');
    onCb.addEventListener('change', function(){ st.on = onCb.checked; save(); });
    sec.querySelector('.peq-add').addEventListener('click', function(){
      if (st.bands.length >= MAX){ toast('Up to ' + MAX + ' filters.'); return; }
      st.bands.push({ t: 'pk', f: 1000, q: 1, g: 0 }); st.on = true; save(); renderTop(); renderBands();
    });
    sec.querySelector('.peq-clear').addEventListener('click', function(){ st.bands = []; st.pre = 0; st.name = ''; save(); renderTop(); renderBands(); });
    var fileIn = sec.querySelector('.peq-input');
    sec.querySelector('.peq-file').addEventListener('click', function(){ fileIn.value = ''; fileIn.click(); });
    fileIn.addEventListener('change', function(){
      var f = fileIn.files && fileIn.files[0]; if (!f) return;
      if (f.size > 200000){ toast('That file is too big to be an EQ profile.'); return; }
      f.text().then(function(t){ importText(t, f.name.replace(/\.txt$/i, '').replace(/ ParametricEQ$/i, '')); }, function(){ toast('Could not read that file.'); });
    });
    var ta = sec.querySelector('.peq-text'), ap = sec.querySelector('.peq-apply');
    sec.querySelector('.peq-paste').addEventListener('click', function(){ ta.hidden = !ta.hidden; ap.hidden = ta.hidden; if (!ta.hidden) ta.focus(); });
    ap.addEventListener('click', function(){ importText(ta.value, ''); ta.value = ''; ta.hidden = true; ap.hidden = true; });
    pane.appendChild(sec);
    renderTop(); renderBands();
    requestAnimationFrame(draw);
    if (window.ResizeObserver) new ResizeObserver(function(){ draw(); }).observe(canvas);
  }
  build();
  buildG31();
  changed();   // a saved profile goes into a graph that was built before this script ran
})();
