// Progress bars that slide (styles: pp-bars.css, options: Settings > Progress bars).
// The app sets each bar's inner element width when work moves on, often in big steps (a chunk, a segment, a file).
// Here each bar's drawn fill (--ppb-p) chases that value smoothly, and between steps keeps creeping forward at the
// speed the work has been going, never past where the next step is likely to land. When a bar goes back (a new job)
// it starts again at once. Nothing the app reads or sets is changed.
(function(){
  'use strict';
  var TRACKS = '#ppv-bar, .ppv-pbar, #cutter-progress-track, #storage-usage-bar, .bbx-prog, .ppb-demo';
  var ls = function(k, d){ try { var v = localStorage.getItem(k); return v == null ? d : v; } catch(e){ return d; } };
  var save = function(k, v){ try { localStorage.setItem(k, v); } catch(e){} };
  var OPT = { size: ['ppBarSize', 'm'], look: ['ppBarLook', 'gradient'], color: ['ppBarColor', 'accent'], shape: ['ppBarShape', 'round'],
              pct: ['ppBarPct', '1'], smooth: ['ppBarSmooth', '1'], custom: ['ppBarCustom', '#6ee7d0'] };
  var COLORS = { teal: '#2dd4bf', blue: '#60a5fa', violet: '#a78bfa', pink: '#f472b6', amber: '#fbbf24', green: '#4ade80' };
  var get = function(n){ return ls(OPT[n][0], OPT[n][1]); };
  var root = document.documentElement;
  var applyOpts = function(){
    root.setAttribute('data-ppb-size', get('size')); root.setAttribute('data-ppb-look', get('look'));
    root.setAttribute('data-ppb-shape', get('shape')); root.setAttribute('data-ppb-pct', get('pct'));
    var c = get('color'); root.setAttribute('data-ppb-color', c);
    var hex = c === 'custom' ? get('custom') : COLORS[c];
    if (hex) root.style.setProperty('--ppb-c1', hex); else root.style.removeProperty('--ppb-c1');
  };
  applyOpts();

  // ---------- the sliding ----------
  var st = new WeakMap(), live = new Set(), raf = 0, last = 0;
  var fillOf = function(t){ return t.firstElementChild; };
  var read = function(t){ var f = fillOf(t); if (!f) return 0; var w = parseFloat(f.style.width); return isFinite(w) ? Math.max(0, Math.min(100, w)) : 0; };
  var paint = function(t, s){ t.style.setProperty('--ppb-p', (s / 100).toFixed(4)); t.style.setProperty('--ppb-n', String(Math.round(s))); };
  var watch = function(t){
    if (st.has(t)) return;
    var v = read(t), s = { target: v, shown: v, rate: 0, step: 0, at: performance.now() };
    st.set(t, s); paint(t, v); live.add(t);
    var f = fillOf(t); if (f) new MutationObserver(function(){ moved(t); }).observe(f, { attributes: true, attributeFilter: ['style'] });
  };
  var moved = function(t){
    var s = st.get(t); if (!s) return;
    var v = read(t), now = performance.now(); if (v === s.target) return;
    if (v < s.target) { s.rate = 0; s.step = 0; if (v < s.shown) s.shown = v; }   // went back: a new job, start from there
    else {
      var dt = Math.max(50, now - s.at), r = (v - s.target) / dt * 1000;
      s.rate = s.rate ? s.rate * .5 + r * .5 : r; s.step = v - s.target;
    }
    s.target = v; s.at = now; live.add(t); wake();
  };
  var tick = function(now){
    raf = 0; var dt = Math.min(100, now - (last || now)); last = now;
    var smooth = get('smooth') === '1', busy = false;
    live.forEach(function(t){
      var s = st.get(t);
      if (!t.isConnected || !s) { live.delete(t); return; }
      var aim = s.target;
      if (smooth && s.target > 0 && s.target < 100 && s.rate > 0) {
        // keep moving at the recent speed, but stop short of where the next step should land
        var ahead = s.rate * (now - s.at) / 1000;
        aim = Math.min(s.target + ahead, s.target + s.step * .9, 99.5);
      }
      if (!smooth) s.shown = aim;
      else s.shown += (aim - s.shown) * (1 - Math.exp(-dt / (aim >= 100 ? 90 : 160)));
      if (Math.abs(aim - s.shown) < .02) s.shown = aim;
      paint(t, s.shown);
      var creeping = smooth && s.rate > 0 && s.target < 100 && aim < Math.min(s.target + s.step * .9, 99.5) - .02;
      if (s.shown !== aim || creeping) busy = true; else if (!creeping) live.delete(t);
    });
    last = busy ? now : 0;
    if (busy) raf = requestAnimationFrame(tick);
  };
  var wake = function(){ if (!raf) raf = requestAnimationFrame(tick); };

  // find bars as they appear (the Stems panel, the Library sections, the beat bubble's job cards)
  var scan = function(n){ if (n.nodeType !== 1) return; if (n.matches(TRACKS)) watch(n); n.querySelectorAll && n.querySelectorAll(TRACKS).forEach(watch); };
  new MutationObserver(function(ms){
    for (var i = 0; i < ms.length; i++) { var a = ms[i].addedNodes; for (var j = 0; j < a.length; j++) scan(a[j]); }
  }).observe(document.documentElement, { childList: true, subtree: true });
  scan(document.documentElement);

  // ---------- Settings > Progress bars ----------
  var demoT = 0;
  var demo = function(){
    var host = document.getElementById('ppb-section'); if (!host) return;
    var d = host.querySelector('.ppb-demo i'); if (!d) return;
    clearTimeout(demoT);
    var p = 0;
    var step = function(){
      if (!host.isConnected) return;
      if (!ppPodOn() && host.getClientRects().length) {       // only while Settings is open
        p = p >= 100 ? 0 : Math.min(100, p + 6 + Math.random() * 16);
        d.style.width = p.toFixed(1) + '%';
      }
      demoT = setTimeout(step, p >= 100 ? 1600 : 900 + Math.random() * 900);
    };
    step();
  };
  var wire = function(){
    var host = document.getElementById('ppb-section'); if (!host) return;
    host.querySelectorAll('[data-ppb]').forEach(function(el){
      var n = el.getAttribute('data-ppb');
      if (el.type === 'checkbox') el.checked = get(n) === '1'; else el.value = get(n);
      el.addEventListener(el.type === 'color' ? 'input' : 'change', function(){
        save(OPT[n][0], el.type === 'checkbox' ? (el.checked ? '1' : '0') : el.value);
        if (n === 'color' && el.value === 'custom') save(OPT.custom[0], get('custom'));
        applyOpts(); sync();
      });
    });
    var sync = function(){
      var row = document.getElementById('ppb-custom-row'); if (row) row.hidden = get('color') !== 'custom';
      var pr = document.getElementById('ppb-pct-row'); if (pr) pr.classList.toggle('ppb-off', !/^(l|xl)$/.test(get('size')));
    };
    sync(); if (window.ppWhenSeen) window.ppWhenSeen(host, demo); else demo();   // the moving sample, only once Settings can show it
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire); else wire();
  window.ppBars = { refresh: applyOpts };
})();
