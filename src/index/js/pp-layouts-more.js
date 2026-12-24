// Music player layouts Big cover, Up next and Turntable: the parts CSS cannot draw (list in pp-layouts.js, look in pp-layouts-more.css).
(function(){
  var body = document.body, $ = function(id){ return document.getElementById(id); };
  var NAMES = { 'speed-btn':'Speed', 'extras-btn':'Marks', 'ab-loop-btn':'A-B', 'cutter-btn':'Cut', 'download-btn':'Download', 'sleep-btn':'Timer', 'eq-btn':'EQ', 'boost-btn':'Boost',
    'fx-btn':'Effects', 'cast-btn':'Cast', 'song-info-btn':'Info', 'ppv-btn':'Stems', 'mashup-btn':'Mashup', 'clicker-btn':'Clicker', 'spatial-btn':'Space', 'customize-btn':'Look', 'viz-sens-btn':'Sens.' };
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"]/g, function(c){ return { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' }[c]; }); }
  // short names for the pills (Big cover and Up next show them)
  function names(){
    var row = $('extra-transport'); if (!row) return;
    [].forEach.call(row.querySelectorAll('.pill-btn'), function(b){
      if (b.dataset.lbl) return;
      var n = NAMES[b.id] || ((b.getAttribute('aria-label') || b.title || '').split(/[\s(:,]/)[0]);
      if (n) b.dataset.lbl = n;
    });
  }
  // Up next: the next songs above the cover
  var list, sig = '';
  function upNext(){
    if (body.getAttribute('data-lsa-mode') !== 'next' || !body.hasAttribute('data-pl-player')){ if (list) list.hidden = true; return; }
    if (!list){
      list = document.createElement('div'); list.id = 'pl-next';
      list.addEventListener('click', function(e){
        var r = e.target.closest('[data-i]'); if (!r) return;
        var W = (window.__ppApi && window.__ppApi.w) || (window.__ppQueue && window.__ppQueue.w), i = +r.getAttribute('data-i');
        if (W && W.jump) W.jump(i);
      });
      ($('main') || body).appendChild(list);
      if ('ResizeObserver' in window) new ResizeObserver(function(){ if (!list.hidden) body.style.setProperty('--pl-next-h', list.offsetHeight + 'px'); }).observe(list);
    }
    list.hidden = false;
    var A = window.__ppApi, W = (A && A.w) || (window.__ppQueue && window.__ppQueue.w), n = +(body.getAttribute('data-lsa-next-n') || 2);
    var ids = W && W.upNext ? W.upNext(n) : [], tr = A && A.tracks ? A.tracks() : [];
    // the cover as the page can show it (the song's own cover, or a frame of a video): the phone's file path
    // (nativeArt) can't be loaded in the page, which drew broken pictures here
    var arts = ids.map(function(i){ var t = tr[i]; try { return t && window.__ppThumbSrc ? window.__ppThumbSrc(t) || '' : ''; } catch(e){ return ''; } });
    var s = n + ':' + ids.join(',') + ':' + ids.map(function(i){ return tr[i] && tr[i].title; }).join('|') + ':' + arts.map(function(a){ return a ? a.length + a.slice(-12) : ''; }).join(',');
    if (s === sig) return; sig = s;
    list.innerHTML = '<div class="pn-h">Up next</div>' + (ids.length ? ids.map(function(i, k){
      var t = tr[i] || {}, art = arts[k];
      return '<button type="button" class="pn-row" data-i="' + i + '">' + (art ? '<img alt="" loading="lazy" src="' + esc(art) + '" onerror="this.replaceWith(document.createElement(\'i\'))">' : '<i></i>') +
        '<span><b>' + esc(t.title || 'Untitled') + '</b><small>' + esc(t.artist && t.artist !== 'Video' && t.artist !== 'Unknown artist' ? t.artist : '') + '</small></span></button>';   // a video with no artist reads "Video": left out
    }).join('') : '<div class="pn-none">Nothing after this song</div>');
    body.style.setProperty('--pl-next-h', list.offsetHeight + 'px');
  }
  // Turntable: the record and its tonearm inside the cover box
  function deck(){
    var vw = $('viz-wrap'); if (!vw || vw.querySelector('.tt-deck')) return;
    var d = document.createElement('div'); d.className = 'tt-deck'; d.setAttribute('aria-hidden', 'true');
    d.innerHTML = '<div class="tt-plat"></div><div class="tt-rec"><canvas class="tt-gv"></canvas></div>';
    var pin = document.createElement('div'); pin.className = 'tt-pin'; pin.setAttribute('aria-hidden', 'true');
    var arm = document.createElement('div'); arm.className = 'tt-arm'; arm.setAttribute('aria-hidden', 'true');
    // one drawing on a 100x100 grid over the record. The pivot stands off the record at 99,6; the tube runs into the
    // counterweight behind it and under a tapered headshell, whose needle rests on the outer grooves at 77,78.
    arm.innerHTML = '<svg viewBox="0 0 100 100" fill="none"><defs>' +
      '<linearGradient id="tt-m" x1="0" x2="1"><stop offset="0" stop-color="#9da0a6"/><stop offset=".5" stop-color="#eef0f2"/><stop offset="1" stop-color="#8a8d93"/></linearGradient></defs>' +
      '<circle cx="99" cy="6" r="4.4" fill="#1d1e21" stroke="#55575c" stroke-width=".35"/>' +
      '<line x1="100.2" y1="1.4" x2="82" y2="71.8" stroke="#3c3e42" stroke-width="1.35" stroke-linecap="butt"/>' +
      '<line x1="100.2" y1="1.4" x2="82" y2="71.8" stroke="url(#tt-m)" stroke-width=".85" stroke-linecap="butt"/>' +
      '<g transform="translate(100.25 1.16) rotate(14.5)"><rect x="-2.1" y="-2.6" width="4.2" height="5" rx=".9" fill="url(#tt-m)" stroke="#4d4f54" stroke-width=".3"/></g>' +
      '<circle cx="99" cy="6" r="1.7" fill="url(#tt-m)" stroke="#3a3b3f" stroke-width=".3"/>' +
      '<g transform="translate(82 71.8) rotate(39)">' +
        '<path d="M-.75 -1.2 L.75 -1.2 L1.45 1.6 L1.25 8 L-1.25 8 L-1.45 1.6 Z" fill="#2a2b2f" stroke="#a7aaaf" stroke-width=".3" stroke-linejoin="round"/>' +
        '<path d="M1.4 2.6 q1.9 -.1 2.4 -1.5" stroke="#c9ccd1" stroke-width=".5" stroke-linecap="round" fill="none"/>' +
        '<rect x="-.95" y="5.8" width="1.9" height="2.3" rx=".3" fill="#111214"/></g></svg>';
    vw.insertBefore(d, vw.firstChild); vw.appendChild(pin); vw.appendChild(arm);
  }
  // lyrics and queue as two buttons along the bottom (any layout, when chosen)
  function lq(){
    var col = $('controls-col'); if (!col || $('pl-lq')) return;
    var r = document.createElement('div'); r.id = 'pl-lq';
    r.innerHTML = '<button type="button" data-a="ly"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h16M4 12h10M4 18h13"/></svg>LYRICS</button>' +
      '<button type="button" data-a="q">QUEUE<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 6h13M3 12h13M3 18h9"/><path d="M17 15v6l4-3z" fill="currentColor"/></svg></button>';
    r.addEventListener('click', function(e){
      var b = e.target.closest('[data-a]'); if (!b) return;
      if (b.dataset.a === 'q'){ if (window.ppOpenQueue) window.ppOpenQueue(); return; }
      var x = $('extras-btn'); if (x) x.click();
      setTimeout(function(){ var t = document.querySelector('[data-pt="ly"]'); if (t) t.click(); }, 120);
    });
    col.appendChild(r);
  }
  // the record turns and the arm swings on while the song plays
  function playState(){ var b = $('play-btn'); body.classList.toggle('tt-on', !!(b && b.classList.contains('is-playing'))); }
  (function(){ var b = $('play-btn'); if (b && window.MutationObserver) new MutationObserver(playState).observe(b, { attributes:true, attributeFilter:['class'] }); playState(); })();
  // The needle follows the song: grooves are evenly spaced, so its distance from the middle shrinks steadily from the
  // first groove to the last, where it stays when the song ends (radii from deckR below). The arm turns about its pivot
  // (99,6), 65.9 from the middle; the needle is 75.3 from the pivot and at 0deg sits 31.09deg off the pivot-to-middle line.
  // A 12" LP, on a radius of 50: first groove 146 mm of 151 (48.35), last groove 10 mm outside the label (+3.3).
  function deckR(){ var l = { l:.46, s:.26 }[body.getAttribute('data-lsa-deck-label')] || .331; return [48.35, l * 50 + 3.3]; }
  function armFor(r){ var c = (4343 + 5670 - r * r) / 9924; return 31.09 - Math.acos(Math.max(-1, Math.min(1, c))) * 180 / Math.PI; }
  function trace(){
    if (body.getAttribute('data-lsa-mode') !== 'deck') return;
    var sk = $('seek'), mx = sk ? +sk.max || 0 : 0, p = mx > 0 ? Math.max(0, Math.min(1, (+sk.value - (+sk.min || 0)) / (mx - (+sk.min || 0)))) : -1;
    body.classList.toggle('tt-cued', p >= 0);
    var R = deckR();
    // the angle goes on the arm alone, and only when it moves: a custom property set on <body> restyles and lays out the
    // whole page, and each layout made the scrolled quick-buttons strip snap again, so it twitched twice a second
    var arm = document.querySelector('.tt-arm');
    if (p >= 0 && arm){ var deg = armFor(R[0] - (R[0] - R[1]) * p).toFixed(2) + 'deg'; if (arm.style.getPropertyValue('--tt-arm') !== deg) arm.style.setProperty('--tt-arm', deg); }
    var im = $('art-img'); body.classList.toggle('tt-noart', !(im && im.style.display !== 'none' && im.naturalWidth > 0 && im.getAttribute('src')));
  }
  // The grooves, one per turn of the record at 33 1/3 rpm (1.8 s a turn), cut evenly from the first groove (r 47.5) to the
  // last (r 26): a short song has few, wide grooves, a long one many fine ones. Drawn at the screen's own resolution; where
  // they would be finer than its pixels, every n-th groove is drawn so they still read.
  var gvKey = '';
  function grooves(){
    var cv = document.querySelector('.tt-gv'), sk = $('seek'); if (!cv || !sk) return;
    var size = cv.clientWidth, dpr = window.devicePixelRatio || 1, dur = (+sk.max || 0) - (+sk.min || 0);
    var R = deckR(), key = size + ':' + dpr + ':' + Math.round(dur) + ':' + R[1]; if (!size || key === gvKey) return; gvKey = key;
    var px = Math.round(size * dpr); cv.width = cv.height = px;
    var g = cv.getContext('2d'), c = px / 2, u = c / 50;
    g.clearRect(0, 0, px, px);
    if (!(dur > 0)) return;
    var n = Math.max(1, Math.round(dur / 1.8)), r0 = R[0] * u, r1 = R[1] * u, sp = (r0 - r1) / n;
    var step = Math.max(1, Math.ceil(1.6 / sp)), w = Math.max(0.6, Math.min(sp * step * 0.42, 3 * dpr));
    g.lineWidth = w; g.strokeStyle = 'rgba(255,255,255,.06)';
    for (var i = 0; i <= n; i += step){ g.beginPath(); g.arc(c, c, r0 - i * sp, 0, Math.PI * 2); g.stroke(); }
    // the first and last grooves, where the needle drops in and where it ends
    g.strokeStyle = 'rgba(255,255,255,.11)'; g.lineWidth = Math.max(1, w);
    [r0, r1].forEach(function(r){ g.beginPath(); g.arc(c, c, r, 0, Math.PI * 2); g.stroke(); });
  }
  setInterval(function(){ if (ppPodOn()) return; trace(); if (body.getAttribute('data-lsa-mode') === 'deck') grooves(); }, 500);
  // CC (captions and lyrics) and Back to video sit in the top bar, left of fullscreen and of any buttons the studio put
  // there, in every music layout: on the cover's corners they covered the record, the picture and each other. They go
  // back on the cover box when the player is closed, on a video, or on the classic page.
  var own;
  function topCount(){
    var n = 0; [].forEach.call(own.children, function(b){ if (getComputedStyle(b).display !== 'none') n++; });
    var np = $('now-playing'); if (np && np.style.getPropertyValue('--pl-tb-own') !== String(n)) np.style.setProperty('--pl-tb-own', n);
  }
  function topBtns(){
    var vw = $('viz-wrap'), want = body.classList.contains('player-layout') && body.hasAttribute('data-pl-player') && !body.classList.contains('pl-video');
    if (!own){ own = document.createElement('div'); own.id = 'pl-tb-own'; body.appendChild(own); }
    ['to-video-btn', 'ppv-acc'].forEach(function(id){
      var b = $(id), host = want ? own : vw; if (!b || !host) return;
      if (b.parentNode !== host) host.appendChild(b);
      if (!b.__ppTb && window.MutationObserver){ b.__ppTb = 1; new MutationObserver(topCount).observe(b, { attributes:true, attributeFilter:['style'] }); }
    });
    topCount();
  }
  if (window.MutationObserver){
    new MutationObserver(topBtns).observe(body, { attributes:true, attributeFilter:['class', 'data-pl-player'] });
    var vwo = $('viz-wrap'); if (vwo) new MutationObserver(function(){ if ($('ppv-acc') && $('ppv-acc').parentNode === vwo) topBtns(); }).observe(vwo, { childList:true });
  }
  var qv = -1;
  function tick(){
    names(); deck(); lq(); topBtns();
    var v = window.__ppQueue && window.__ppQueue.version ? window.__ppQueue.version() : 0;
    if (v !== qv || body.getAttribute('data-lsa-mode') === 'next'){ qv = v; upNext(); }
  }
  window.addEventListener('ppstudio', function(){ sig = ''; tick(); });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', tick); else tick();
  setInterval(function(){ if (body.hasAttribute('data-pl-player') && !ppPodOn()) tick(); }, 1000);
})();
