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

  // ---------- UI: one Equalizer, three pages ----------
  // The Equalizer menu (#eq-dropdown, opened from the player's EQ pill or its Menu) becomes three pages: the 10-band EQ
  // that was there, the 31-band EQ and the parametric EQ. A strip of three names sits under the menu's title: tap one,
  // or swipe sideways anywhere on the page that is not a control (a slider, the curve, a field or a button) to move on.
  // A touch that starts on a control only works that control. Everything is edited by touch:
  //   10 and 31 bands: the sliders (31 bands in three groups of 10 or 11: Bass, Mids, Treble, so they fit a phone).
  //   Parametric: drag a point on the curve (sideways is frequency, up and down is gain), pinch to make it wider or
  //   narrower (Q), double-tap empty space to add a filter there. The chosen filter's type, numbers and Remove sit under it.
  var TYPE_NAMES = [['pk', 'Peak'], ['ls', 'Low shelf'], ['hs', 'High shelf']];
  var PAGES = ['10 bands', '31 bands', 'Parametric'], PAGE_KEY = 'ppEqPageV1';
  var root = null, pages = [], strip = null, page = 0, sel = 0;
  var c31 = null, cPeq = null, on31 = null, onPeq = null, preIn = null, nameEl = null, edit = null, chips = null;
  function el(tag, cls, txt){ var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function toast(m){ try { if (window.ppToast) window.ppToast(m); else if (typeof showToast === 'function') showToast(m); } catch(e){} }
  var CSS =
    '#eq-dropdown .eqp-strip{display:flex;gap:4px;margin:4px 0 8px;padding:3px;border-radius:999px;background:rgba(127,127,127,.12);touch-action:pan-y}' +
    '#eq-dropdown .eqp-strip button{flex:1;border:0;border-radius:999px;background:none;color:var(--text-dim);font-size:12px;padding:6px 4px;min-width:0}' +
    '#eq-dropdown .eqp-strip button.on{background:var(--accent);color:#fff}' +
    '#eq-dropdown .eqp-page{touch-action:pan-y}#eq-dropdown .eqp-page[hidden]{display:none !important}' +
    '#eq-dropdown .eqp-top{display:flex;align-items:center;gap:8px;margin-bottom:6px;font-size:12px;color:var(--text-dim)}#eq-dropdown .eqp-top span{flex:1}' +
    '#eq-dropdown canvas{width:100%;display:block;border-radius:10px;background:rgba(127,127,127,.08);touch-action:none}' +
    '#eq-dropdown .g31-tabs{display:flex;gap:4px;margin:8px 0 2px}#eq-dropdown .g31-tabs button{flex:1;font-size:12px;padding:5px 2px}' +
    '#eq-dropdown .g31-tabs button.on{border-color:var(--accent);color:var(--accent)}' +
    '#eq-dropdown .g31-row{display:flex;justify-content:space-between;padding:2px 0}' +
    '#eq-dropdown .g31-b{flex:1 1 0;min-width:0;display:flex;flex-direction:column;align-items:center;font-size:9.5px;color:var(--text-dim)}' +
    '#eq-dropdown .g31-b input{writing-mode:vertical-lr;direction:rtl;-webkit-appearance:slider-vertical;appearance:slider-vertical;width:22px;height:150px;margin:4px 0;padding:0;accent-color:var(--accent)}' +
    '#eq-dropdown .g31-v{font-variant-numeric:tabular-nums;min-height:12px}' +
    '#eq-dropdown .peq-chips{display:flex;gap:4px;flex-wrap:wrap;margin:6px 0}#eq-dropdown .peq-chips button{min-width:30px;padding:4px 8px;font-size:12px}' +
    '#eq-dropdown .peq-chips button.on{border-color:var(--accent);color:var(--accent)}' +
    '#eq-dropdown .peq-edit{display:flex;gap:6px;align-items:flex-end;flex-wrap:wrap}' +
    '#eq-dropdown .peq-edit select{flex:1 1 90px;min-width:84px}' +
    '#eq-dropdown .peq-f{display:flex;flex-direction:column;font-size:11px;color:var(--text-dim);flex:1 1 52px;min-width:0}' +
    '#eq-dropdown .peq-f input{width:100%;min-width:0;box-sizing:border-box}' +
    '#eq-dropdown .pq-btns{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}#eq-dropdown .pq-btns button{flex:1 1 auto;font-size:12px;padding:6px 8px}' +
    '#eq-dropdown textarea{width:100%;box-sizing:border-box;min-height:80px;margin-top:6px;font:12px ui-monospace,monospace}' +
    '#eq-dropdown .pq-sub{font-size:11.5px;color:var(--text-dim);margin:6px 0 0}';
  function sw(label, checked, onChange){
    var l = el('label', 'settings-switch'); l.innerHTML = '<input type="checkbox"><span class="settings-switch-track"><span class="settings-switch-thumb"></span></span>';
    var i = l.querySelector('input'); i.checked = checked; i.setAttribute('aria-label', label);
    i.addEventListener('change', function(){ onChange(i.checked); });
    return l;
  }
  function field(label, val, step, min, max, onIn){
    var w = el('label', 'peq-f'); w.appendChild(el('span', null, label));
    var i = el('input'); i.type = 'number'; i.step = step; i.min = min; i.max = max; i.value = val; i.inputMode = 'decimal';
    i.addEventListener('change', function(){ onIn(i); });
    w.appendChild(i); return w;
  }
  function show(n){
    page = Math.max(0, Math.min(PAGES.length - 1, n));
    pages.forEach(function(pg, k){ pg.hidden = k !== page; });
    [].forEach.call(strip.children, function(b, k){ b.classList.toggle('on', k === page); b.setAttribute('aria-selected', k === page ? 'true' : 'false'); });
    try { localStorage.setItem(PAGE_KEY, String(page)); } catch(e){}
    requestAnimationFrame(draw);
  }

  // ---------- curve ----------
  var R = 15;
  function geo(cv){ var W = cv.clientWidth || 300, H = cv.clientHeight || 110; return { W: W, H: H,
    x: function(f){ return Math.log(f / 20) / Math.log(1000) * W; }, f: function(px){ return 20 * Math.pow(1000, Math.max(0, Math.min(1, px / W))); },
    y: function(db){ return H / 2 - (db / R) * (H / 2 - 8); }, g: function(py){ return (H / 2 - py) / (H / 2 - 8) * R; } }; }
  function draw(){ drawOn(c31, false); drawOn(cPeq, true); }
  function drawOn(cv, pts){
    if (!cv || !cv.isConnected || !cv.clientWidth) return;
    var dpr = window.devicePixelRatio || 1, G = geo(cv), W = G.W, H = G.H;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    var c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
    var acc = (getComputedStyle(document.documentElement).getPropertyValue('--accent') || '#7c5cff').trim(), dim = 'rgba(128,128,128,.35)';
    c.strokeStyle = dim; c.lineWidth = 1; c.font = '10px system-ui, sans-serif'; c.fillStyle = dim;
    [100, 1000, 10000].forEach(function(f){ c.beginPath(); c.moveTo(G.x(f), 0); c.lineTo(G.x(f), H); c.stroke(); c.fillText(f >= 1000 ? f / 1000 + 'k' : f, G.x(f) + 3, H - 3); });
    c.beginPath(); c.moveTo(0, G.y(0)); c.lineTo(W, G.y(0)); c.stroke();
    c.strokeStyle = acc; c.lineWidth = 2; c.globalAlpha = (st.on || g31.on) ? 1 : 0.4; c.beginPath();
    for (var px = 0; px <= W; px += 2){ var d = Math.max(-R, Math.min(R, responseDb(G.f(px), 48000))); if (px) c.lineTo(px, G.y(d)); else c.moveTo(px, G.y(d)); }
    c.stroke(); c.globalAlpha = 1;
    if (!pts) return;
    st.bands.forEach(function(b, k){
      c.beginPath(); c.arc(G.x(b.f), G.y(Math.max(-R, Math.min(R, b.g))), k === sel ? 9 : 6, 0, Math.PI * 2);
      c.fillStyle = k === sel ? acc : 'rgba(128,128,128,.8)'; c.fill();
      c.fillStyle = '#fff'; c.font = '9px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(String(k + 1), G.x(b.f), G.y(Math.max(-R, Math.min(R, b.g)))); c.textAlign = 'start'; c.textBaseline = 'alphabetic';
    });
  }
  // Touch on the parametric curve: drag a point, pinch to change its Q, double-tap empty space to add one
  function wireCurve(cv){
    var drag = -1, pinch0 = 0, q0 = 1, lastTap = 0, t = 0;
    function pos(e){ var r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
    function nearest(p){ var G = geo(cv), best = -1, bd = 28 * 28; st.bands.forEach(function(b, k){ var dx = G.x(b.f) - p.x, dy = G.y(b.g) - p.y, d = dx * dx + dy * dy; if (d < bd){ bd = d; best = k; } }); return best; }
    var later = function(){ clearTimeout(t); t = setTimeout(save, 120); };
    cv.addEventListener('touchstart', function(e){
      if (e.touches.length === 2 && st.bands[sel]){
        pinch0 = Math.abs(e.touches[0].clientX - e.touches[1].clientX) || 1; q0 = st.bands[sel].q; drag = -1; e.preventDefault(); return;
      }
      if (e.touches.length !== 1) return;
      var p = pos(e.touches[0]), k = nearest(p), now = Date.now();
      if (k >= 0){ drag = sel = k; renderEdit(); draw(); e.preventDefault(); return; }
      if (now - lastTap < 350 && st.bands.length < MAX){
        var G = geo(cv); st.bands.push({ t: 'pk', f: Math.round(G.f(p.x)), q: 1, g: Math.round(Math.max(-R, Math.min(R, G.g(p.y))) * 10) / 10 });
        sel = drag = st.bands.length - 1; st.on = true; if (onPeq) onPeq.querySelector('input').checked = true; save(); renderEdit();
        e.preventDefault();
      }
      lastTap = now;
    }, { passive: false });
    cv.addEventListener('touchmove', function(e){
      var b = st.bands[sel];
      if (e.touches.length === 2 && pinch0 && b){
        var d = Math.abs(e.touches[0].clientX - e.touches[1].clientX) || 1;
        b.q = Math.round(num(q0 * pinch0 / d, b.q, 0.1, 20) * 100) / 100;   // fingers apart: wider (lower Q)
        renderEdit(true); draw(); later(); e.preventDefault(); return;
      }
      if (drag < 0 || !b) return;
      var G = geo(cv), p = pos(e.touches[0]);
      b.f = Math.round(num(G.f(p.x), b.f, 20, 20000)); b.g = Math.round(num(G.g(p.y), b.g, -R, R) * 10) / 10;
      renderEdit(true); draw(); later(); e.preventDefault();
    }, { passive: false });
    cv.addEventListener('touchend', function(e){ if (!e.touches.length){ if (drag >= 0 || pinch0) save(); drag = -1; pinch0 = 0; } });
    // Mouse (the browser version on a computer): drag a point, double-click to add
    var md = -1;
    cv.addEventListener('mousedown', function(e){ var k = nearest(pos(e)); if (k >= 0){ md = sel = k; renderEdit(); draw(); } });
    window.addEventListener('mousemove', function(e){ var b = st.bands[md]; if (md < 0 || !b) return; var G = geo(cv), p = pos(e); b.f = Math.round(num(G.f(p.x), b.f, 20, 20000)); b.g = Math.round(num(G.g(p.y), b.g, -R, R) * 10) / 10; renderEdit(true); draw(); later(); });
    window.addEventListener('mouseup', function(){ if (md >= 0) save(); md = -1; });
    cv.addEventListener('dblclick', function(e){ if (nearest(pos(e)) >= 0 || st.bands.length >= MAX) return; var G = geo(cv), p = pos(e); st.bands.push({ t: 'pk', f: Math.round(G.f(p.x)), q: 1, g: Math.round(G.g(p.y) * 10) / 10 }); sel = st.bands.length - 1; st.on = true; save(); renderEdit(); });
    cv.addEventListener('wheel', function(e){ var b = st.bands[sel]; if (!b) return; e.preventDefault(); b.q = Math.round(num(b.q * (e.deltaY > 0 ? 0.9 : 1.1), b.q, 0.1, 20) * 100) / 100; renderEdit(true); draw(); later(); }, { passive: false });
  }
  // The chosen filter: chips to pick one, then its type, numbers and Remove
  function renderEdit(numbersOnly){
    if (!edit) return;
    if (sel >= st.bands.length) sel = st.bands.length - 1;
    var b = st.bands[sel];
    if (numbersOnly && b && edit.dataset.for === String(sel)){
      var ins = edit.querySelectorAll('input'); ins[0].value = Math.round(b.f); ins[1].value = b.g; ins[2].value = b.q; return;
    }
    chips.textContent = '';
    st.bands.forEach(function(x, k){ var c = el('button', k === sel ? 'on' : '', String(k + 1)); c.type = 'button'; c.setAttribute('aria-label', 'Filter ' + (k + 1)); c.addEventListener('click', function(){ sel = k; renderEdit(); draw(); }); chips.appendChild(c); });
    edit.textContent = ''; edit.dataset.for = String(sel);
    if (!b){ edit.appendChild(el('p', 'pq-sub', 'No filters yet. Double-tap the curve, or tap Add, to place one.')); return; }
    var s2 = el('select'); TYPE_NAMES.forEach(function(t){ var o = el('option', null, t[1]); o.value = t[0]; s2.appendChild(o); }); s2.value = b.t;
    s2.addEventListener('change', function(){ b.t = s2.value; save(); });
    edit.appendChild(s2);
    edit.appendChild(field('Hz', Math.round(b.f), 1, 10, 24000, function(i){ b.f = num(i.value, b.f, 10, 24000); i.value = Math.round(b.f); save(); }));
    edit.appendChild(field('dB', b.g, 0.1, -30, 30, function(i){ b.g = num(i.value, b.g, -30, 30); i.value = b.g; save(); }));
    edit.appendChild(field('Q', b.q, 0.01, 0.05, 30, function(i){ b.q = num(i.value, b.q, 0.05, 30); i.value = b.q; save(); }));
    var x = el('button', null, 'Remove'); x.type = 'button';
    x.addEventListener('click', function(){ st.bands.splice(sel, 1); save(); renderEdit(); });
    edit.appendChild(x);
  }
  function renderTop(){
    if (onPeq) onPeq.querySelector('input').checked = st.on;
    if (preIn) preIn.value = st.pre;
    if (nameEl){ nameEl.textContent = st.name ? 'Profile: ' + st.name : ''; nameEl.hidden = !st.name; }
  }
  function importText(text, name){
    var p = parse(text);
    if (!p.bands.length){ toast('No filters found. Use a ParametricEQ.txt file from AutoEq or EqualizerAPO.'); return; }
    st.bands = p.bands; st.pre = p.pre; st.on = true; st.name = name || ''; sel = 0;
    save(); renderTop(); renderEdit();
    toast('Imported ' + p.bands.length + ' filters' + (p.pre ? ', preamp ' + p.pre + ' dB' : ''));
  }

  function build31(pg){
    var top = el('div', 'eqp-top'); top.appendChild(el('span', null, 'A slider every third of an octave, \u00b112 dB'));
    on31 = sw('31-band equalizer on or off', g31.on, function(v){ g31.on = v; saveG31(); }); top.appendChild(on31);
    pg.appendChild(top);
    c31 = el('canvas'); c31.style.height = '70px'; c31.setAttribute('aria-hidden', 'true'); pg.appendChild(c31);
    var GROUPS = [['Bass', 0, 11], ['Mids', 11, 21], ['Treble', 21, 31]], tabs = el('div', 'g31-tabs'), row = el('div', 'g31-row'), cur = 0, t31 = 0;
    tabs.setAttribute('role', 'tablist'); row.setAttribute('role', 'group');
    function group(gi){
      cur = gi; row.textContent = '';
      [].forEach.call(tabs.children, function(b, n){ b.classList.toggle('on', n === gi); });
      for (var i = GROUPS[gi][1]; i < GROUPS[gi][2]; i++) (function(i){
        var f = G31_F[i], b = el('div', 'g31-b'), v = el('span', 'g31-v'), r = el('input'), name = f >= 1000 ? (f / 1000) + 'k' : String(f);
        r.type = 'range'; r.min = -12; r.max = 12; r.step = 0.5; r.value = g31.g[i];
        r.setAttribute('aria-label', name + ' hertz'); r.setAttribute('orient', 'vertical');
        var txt = function(){ var x = +r.value; v.textContent = x ? (x > 0 ? '+' : '') + x : '0'; }; txt();
        // While dragging, the sound follows a moment later (rebuilding the page's filters on every step would click)
        r.addEventListener('input', function(){ g31.g[i] = +r.value; txt(); if (!g31.on){ g31.on = true; on31.querySelector('input').checked = true; } draw(); clearTimeout(t31); t31 = setTimeout(saveG31, 120); });
        r.addEventListener('change', function(){ clearTimeout(t31); saveG31(); });
        b.appendChild(v); b.appendChild(r); b.appendChild(el('span', null, name)); row.appendChild(b);
      })(i);
    }
    GROUPS.forEach(function(g, n){
      var lo = G31_F[g[1]], hi = G31_F[g[2] - 1], fmt = function(f){ return f >= 1000 ? f / 1000 + 'k' : f; };
      var b = el('button', null, g[0]); b.type = 'button'; b.setAttribute('role', 'tab'); b.title = fmt(lo) + ' to ' + fmt(hi) + ' Hz';
      b.addEventListener('click', function(){ group(n); }); tabs.appendChild(b);
    });
    pg.appendChild(tabs); pg.appendChild(row); group(0);
    var btns = el('div', 'pq-btns'), flat = el('button', null, 'Flat'); flat.type = 'button';
    flat.addEventListener('click', function(){ g31.g = g31.g.map(function(){ return 0; }); group(cur); saveG31(); });
    btns.appendChild(flat); pg.appendChild(btns);
  }
  function buildPeq(pg){
    var top = el('div', 'eqp-top'); top.appendChild(el('span', null, 'Drag a point; pinch to widen it; double-tap to add'));
    onPeq = sw('Parametric EQ on or off', st.on, function(v){ st.on = v; save(); }); top.appendChild(onPeq);
    pg.appendChild(top);
    nameEl = el('div', 'pq-sub'); nameEl.hidden = true; pg.appendChild(nameEl);
    cPeq = el('canvas'); cPeq.style.height = '130px'; cPeq.setAttribute('aria-label', 'Parametric EQ curve: drag the numbered points to change the filters'); pg.appendChild(cPeq);
    wireCurve(cPeq);
    chips = el('div', 'peq-chips'); pg.appendChild(chips);
    edit = el('div', 'peq-edit'); pg.appendChild(edit);
    var pre = el('div', 'peq-edit'); pre.style.marginTop = '8px';
    var pf = field('Preamp dB', st.pre, 0.1, -30, 12, function(i){ st.pre = num(i.value, st.pre, -30, 12); i.value = st.pre; save(); });
    pre.appendChild(pf); preIn = pf.querySelector('input'); pg.appendChild(pre);
    var btns = el('div', 'pq-btns');
    [['Add', function(){ if (st.bands.length >= MAX){ toast('Up to ' + MAX + ' filters.'); return; } st.bands.push({ t: 'pk', f: 1000, q: 1, g: 0 }); sel = st.bands.length - 1; st.on = true; save(); renderTop(); renderEdit(); }],
     ['Import file', function(){ fileIn.value = ''; fileIn.click(); }],
     ['Paste profile', function(){ ta.hidden = !ta.hidden; ap.hidden = ta.hidden; if (!ta.hidden) ta.focus(); }],
     ['Clear', function(){ st.bands = []; st.pre = 0; st.name = ''; save(); renderTop(); renderEdit(); }]].forEach(function(a){
      var b = el('button', null, a[0]); b.type = 'button'; b.addEventListener('click', a[1]); btns.appendChild(b);
    });
    pg.appendChild(btns);
    var ta = el('textarea'); ta.hidden = true; ta.placeholder = 'Preamp: -6.2 dB\nFilter 1: ON LSC Fc 105 Hz Gain 2.9 dB Q 0.70\n...'; pg.appendChild(ta);
    var ap = el('button', null, 'Use this profile'); ap.type = 'button'; ap.hidden = true;
    ap.addEventListener('click', function(){ importText(ta.value, ''); ta.value = ''; ta.hidden = true; ap.hidden = true; });
    pg.appendChild(ap);
    var fileIn = el('input'); fileIn.type = 'file'; fileIn.accept = '.txt,text/plain'; fileIn.hidden = true; pg.appendChild(fileIn);
    fileIn.addEventListener('change', function(){
      var f = fileIn.files && fileIn.files[0]; if (!f) return;
      if (f.size > 200000){ toast('That file is too big to be an EQ profile.'); return; }
      f.text().then(function(t){ importText(t, f.name.replace(/\.txt$/i, '').replace(/ ParametricEQ$/i, '')); }, function(){ toast('Could not read that file.'); });
    });
    renderTop(); renderEdit();
  }
  // Sideways swipe between pages: only from a touch that starts off every control
  function wireSwipe(area){
    var x0 = 0, y0 = 0, t0 = 0, ok = false;
    var CONTROL = 'input, select, textarea, canvas, [type="range"], .g31-row, .peq-edit, .peq-chips';
    area.addEventListener('touchstart', function(e){
      ok = e.touches.length === 1 && !(e.target.closest && e.target.closest(CONTROL));
      if (!ok) return; x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; t0 = Date.now();
    }, { passive: true });
    area.addEventListener('touchend', function(e){
      if (!ok) return; ok = false;
      var t = e.changedTouches[0]; if (!t) return;
      var dx = t.clientX - x0, dy = t.clientY - y0;
      if (Math.abs(dx) < 45 || Math.abs(dx) < Math.abs(dy) * 1.6 || Date.now() - t0 > 800) return;
      show(page + (dx < 0 ? 1 : -1));
    }, { passive: true });
  }
  function build(){
    var dd = document.getElementById('eq-dropdown'); if (!dd || document.getElementById('eqp-strip')) return;
    var css = el('style'); css.id = 'pp-eq-pages-style'; css.textContent = CSS; document.head.appendChild(css);
    var head = document.getElementById('eq-header');
    strip = el('div', 'eqp-strip no-swipe'); strip.id = 'eqp-strip'; strip.setAttribute('role', 'tablist');
    PAGES.forEach(function(n, k){ var b = el('button', null, n); b.type = 'button'; b.setAttribute('role', 'tab'); b.addEventListener('click', function(){ show(k); }); strip.appendChild(b); });
    // Page 1 is what the menu held before (everything after its title row), moved as it is, with its ids and handlers
    var p0 = el('div', 'eqp-page no-swipe');
    [].slice.call(dd.children).forEach(function(c){ if (c !== head) p0.appendChild(c); });
    var p1 = el('div', 'eqp-page no-swipe'), p2 = el('div', 'eqp-page no-swipe');
    dd.insertBefore(strip, head ? head.nextSibling : dd.firstChild);   // right under the title (appended when nothing follows it)
    dd.appendChild(p0); dd.appendChild(p1); dd.appendChild(p2);
    pages = [p0, p1, p2];
    build31(p1); buildPeq(p2);
    wireSwipe(dd);
    var saved = 0; try { saved = parseInt(localStorage.getItem(PAGE_KEY) || '0', 10) || 0; } catch(e){}
    show(saved);
    if (window.ResizeObserver) [c31, cPeq].forEach(function(c){ new ResizeObserver(function(){ draw(); }).observe(c); });
  }
  build();
  changed();   // a saved profile goes into a graph that was built before this script ran
})();
