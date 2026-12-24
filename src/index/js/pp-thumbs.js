/* Thumbnail shape and size, everywhere a song or video shows its picture: home cards, list rows, widgets, the mini
   player, the queue and the Beat Bubble. They used to be one fixed box (a 16:9 card, or a small square), so album art
   was cropped into a wide strip and a video frame into a square.
   Shape (Settings > Look > Thumbnails): Auto = each picture keeps its own shape, with any bars around it cut away
   (a square cover is square, even one saved as a wide picture with bars down the sides; a video
   frame wide, a poster tall); Square; Wide (16:9); Round. Size scales them (home cards and the small boxes).
   How: each thumbnail box is marked once it holds a picture, with that picture's shape as --th-ar. Boxes that have a
   set height (rows, widgets) keep it and get their width from the shape; boxes that fill their width (big widget art,
   grid cards) keep the width and get their height from it. Home cards in a sideways row keep one height, so their
   titles still line up. */
(function(){
  var SEL = '.ph-thumb, .track-thumb, .pw-art, .pw-np-art, .pw-qc-art, .pw-sotd-art, .pq-art-big, #pl-mini-art, .bb-cover, .lib-group-art';
  var KEY_SHAPE = 'ppThumbShape', KEY_SIZE = 'ppThumbSize';
  var SHAPES = ['auto', 'square', 'wide', 'round'];
  function lsGet(k){ try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v){ try { localStorage.setItem(k, v); } catch (e) {} }
  var shape = SHAPES.indexOf(lsGet(KEY_SHAPE)) >= 0 ? lsGet(KEY_SHAPE) : 'auto';
  var size = +(lsGet(KEY_SIZE) || 100); if (!(size >= 60 && size <= 160)) size = 100;

  var css = document.createElement('style'); css.id = 'pp-thumbs-css';
  css.textContent =
    'body[data-th] .th-h{ aspect-ratio:auto !important; }' +
    'body[data-th] .th-w{ height:auto !important; aspect-ratio:var(--th-fix, var(--th-ar, 1)) !important; }' +
    'body[data-th] .th-h:not(#pl-mini-art){ zoom:var(--th-scale, 1); }' +
    'body[data-th] .ph-dur{ white-space:nowrap; }' +
    // home cards in a sideways row: one height for all, each as wide as its picture
    'body[data-th] .ph-row:not(.expanded) .ph-card{ flex:0 0 auto !important; width:calc(var(--th-ph-h) * var(--th-fix, var(--th-ar, 1.7778))) !important; }' +
    'body[data-th] .ph-row:not(.expanded) .ph-thumb{ height:var(--th-ph-h) !important; width:100% !important; aspect-ratio:auto !important; }' +
    'body[data-th] .ph-row.expanded{ grid-template-columns:repeat(auto-fill, minmax(calc(150px * var(--th-scale, 1)), 1fr)) !important; }' +
    'body[data-th] :is(.th-h, .th-w, .ph-thumb) img{ object-fit:cover; }' +
    'body[data-th="round"] :is(' + SEL + '){ border-radius:50% !important; }';
  document.head.appendChild(css);

  // Boxes are shaped only once they are on screen or near it (the observer says so without making the browser lay out
  // the page). A Library of thousands of rows used to be shaped all at once at start, which held the app for over 10 s.
  var pending = new Set(), raf = 0;
  var seen = window.IntersectionObserver ? new IntersectionObserver(function(es){
    var ms = [];
    es.forEach(function(e){ if (e.isIntersecting){ seen.unobserve(e.target); var m = measureBox(e.target); if (m) ms.push(m); } });
    ms.forEach(writeBox);
  }, { rootMargin: '300px', scrollMargin: '300px' }) : null;   // scrollMargin: also just below the edge of a scrolling list
  // a box with no size yet (in a closed sheet or a hidden tab): shaped once it gets one
  var sized = window.ResizeObserver ? new ResizeObserver(function(es){
    es.forEach(function(e){ if (e.contentRect.width > 0 && e.contentRect.height > 0){ sized.unobserve(e.target); queue(e.target); } });
  }) : null;
  function ROWS(box){ return box.classList.contains('track-thumb') || (box.classList.contains('ph-thumb') && !!box.closest('.ph-trk')); }
  // Bars: many covers come as a wide picture with the square art in the middle and solid or blurred bars down the
  // sides (or top and bottom), so the file's own shape is not the picture's. Auto finds the real picture inside them
  // and shows just that. Each picture is looked at once, small, and remembered.
  var trims = new Map(), tc = null;
  function trimOf(img){
    var src = img.currentSrc || img.src; if (!src) return null;
    if (trims.has(src)) return trims.get(src);
    var res = null;
    try {
      var W = img.naturalWidth, H = img.naturalHeight, k = 96 / Math.max(W, H), w = Math.max(8, Math.round(W * k)), h = Math.max(8, Math.round(H * k));
      if (!tc) tc = document.createElement('canvas');
      tc.width = w; tc.height = h;
      var g = tc.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, w, h);
      res = findBars(g.getImageData(0, 0, w, h).data, w, h);
    } catch (e) { res = null; }                              // a picture from another site that may not be read
    if (trims.size > 600) trims.clear();
    trims.set(src, res);
    return res;
  }
  // The same look for list rows and cards, without holding the page. Covers are kept at full size (up to 3000 px), and
  // drawing one to look at it makes the page open the whole picture there and then: tens of ms each, a screenful at a
  // time, which stopped the app over and over while a list came into view. Here the browser opens the file and shrinks
  // it in the background, two at a time, and only the 96 px copy is looked at on the page.
  var BARS = 1;   // raise it when findBars changes, so saved answers are worked out again
  // Four pictures are looked up at a time (most were looked at on an earlier day: the file is only read and its saved
  // answer found), and still only two are opened at a time to be looked at, as a full-size cover takes a lot of memory.
  var opens = 0, openWait = [];
  function opening(){ if (opens < 2){ opens++; return Promise.resolve(); } return new Promise(function(r){ openWait.push(r); }); }
  function opened(){ var n = openWait.shift(); if (n) n(); else opens--; }
  var looks = [], looking = 0, looked = new Map(), idleFns = [];
  function askTrim(img, box){
    var src = img.currentSrc || img.src, q = looked.get(src);
    if (q){ q.add(box); return; }
    looked.set(src, new Set([box])); looks.push([src, img]); nextLook();
  }
  function nextLook(){
    while (looking < 4 && looks.length){ looking++; look.apply(null, looks.shift()).then(function(){ looking--; nextLook(); }); }
    if (!looking && !looks.length) idleFns.splice(0).forEach(function(f){ f(); });
    if (shownWait) shownCheck();
  }
  // The loading screen waits only for the pictures on the first screen (settled(true)), and those are looked at first.
  // It used to wait for every picture asked for, some fifty with Home's rows, most of them out of sight; those are
  // shaped a moment later, still out of sight.
  var shownWait = null;
  function onScreen(src){
    var b = looked.get(src); if (!b) return false;
    var vw = innerWidth, vh = innerHeight, hit = false;
    b.forEach(function(box){ if (hit || !box.isConnected) return; var r = box.getBoundingClientRect(); hit = r.width > 0 && r.bottom > 0 && r.top < vh && r.right > 0 && r.left < vw; });
    return hit;
  }
  function shownCheck(){
    if (!shownWait) return;
    if (shownWait.srcs.some(function(src){ return looked.has(src); })) return;   // a picture on the first screen is still being looked at
    var f = shownWait.done; shownWait = null; f();
  }
  function settleShown(done){
    var srcs = [], first = [], rest = [];
    looks.forEach(function(l){ if (onScreen(l[0])){ srcs.push(l[0]); first.push(l); } else rest.push(l); });
    looked.forEach(function(b, src){ if (srcs.indexOf(src) < 0 && !looks.some(function(l){ return l[0] === src; }) && onScreen(src)) srcs.push(src); });   // already being looked at
    looks = first.concat(rest);
    shownWait = { srcs: srcs, done: done }; shownCheck();
  }
  async function look(src, img){
    if (!trims.has(src)) try {
      var c = await PPCovers.open(src), res = PPCovers.bars(c.key, BARS);   // found on an earlier day (pp-covers.js)
      if (res === undefined){
        await opening();
        var W = img.naturalWidth, H = img.naturalHeight, k = 96 / Math.max(W, H), w = Math.max(8, Math.round(W * k)), h = Math.max(8, Math.round(H * k));
        var small; try { small = await createImageBitmap(c.file, { resizeWidth: w, resizeHeight: h, resizeQuality: 'low' }); } finally { opened(); }
        if (!tc) tc = document.createElement('canvas');
        tc.width = w; tc.height = h;
        var g = tc.getContext('2d', { willReadFrequently: true }); g.drawImage(small, 0, 0); small.close();
        res = findBars(g.getImageData(0, 0, w, h).data, w, h);
        PPCovers.setBars(c.key, BARS, res);
      }
      if (trims.size > 600) trims.clear();
      trims.set(src, res);
    } catch (e) { trimOf(img); }   // a drawing (SVG) or another site's picture: looked at the old way
    var boxes = looked.get(src); looked.delete(src);
    if (boxes) boxes.forEach(queue);
  }
  // Inside the picture: { x, y, w, h } as parts of 1, or null when there are no bars. Bars come in pairs, on opposite
  // sides and about the same size: solid ones (one color, as when a square cover is padded out to 16:9), or blurred
  // ones (the cover blown up and blurred behind itself) that end in a straight, sharp edge and leave a squarish picture.
  // A single strip (a colored frame, the sky in a video) is part of the picture and is kept. Bars can sit inside bars
  // (black above and below, then colored ones at the sides), so it looks again inside what is left, up to three times.
  function findBars(d, w, h){
    function px(x, y){ var i = (y * w + x) * 4; return [d[i], d[i + 1], d[i + 2]]; }
    function far(a, b){ return Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2])); }
    var R = { x0: 0, y0: 0, x1: w, y1: h };
    function axis(col){
      var len = col ? R.x1 - R.x0 : R.y1 - R.y0, run = col ? R.y1 - R.y0 : R.x1 - R.x0, other = run, det = [], i, n;
      var at = function(n, i){ return col ? px(R.x0 + n, R.y0 + i) : px(R.x0 + i, R.y0 + n); };
      for (n = 0; n < len; n++){
        var s = 0, prev = at(n, 0);
        for (i = 0; i < run; i++){ var c = at(n, i); s += far(c, prev); prev = c; if (n + 1 < len) s += far(c, at(n + 1, i)); }
        det.push(s / run);
      }
      function solidRun(from, step){
        var ref = at(from, 0), k = 0;
        for (n = from; k < len * 0.45; n += step, k++){
          var off = 0; for (i = 0; i < run; i++) if (far(at(n, i), ref) > 28) off++;
          if (off > run * 0.04) break;
        }
        return k;
      }
      var a = solidRun(0, 1), b = solidRun(len - 1, -1);
      if (a >= len * 0.05 && b >= len * 0.05 && Math.abs(a - b) <= len * 0.06) return [a, b];
      // blurred: much less detail than the middle, then a straight edge right across
      var mid = det.slice(Math.floor(len / 3), Math.ceil(len * 2 / 3)).sort(function(x, y){ return x - y; }), med = mid[mid.length >> 1] || 0;
      if (med < 6) return [0, 0];
      var softRun = function(from, step){ var k = 0; for (n = from; k < len * 0.45 && det[n] < med * 0.55; n += step) k++; return k; };
      var edge = function(n, step){
        var o = n - 2 * step, q = n + step; if (o < 0 || o >= len || q < 0 || q >= len) return false;
        var hit = 0; for (i = 0; i < run; i++) if (far(at(o, i), at(q, i)) > 24) hit++;
        return hit >= run * 0.5;
      };
      // then cut exactly at the sharpest line just around where the blur ends, and one line more so no blur peeks in
      var snap = function(k, left){
        var best = -1, e = -1;
        for (var j = Math.max(0, k - 2); j <= Math.min(len - 1, k + 3); j++){ var m = left ? j : len - 1 - j; if (det[m] > best){ best = det[m]; e = m; } }
        return left ? e + 2 : len - e;
      };
      a = softRun(0, 1); b = softRun(len - 1, -1);
      if (!(a >= len * 0.08 && b >= len * 0.08 && Math.abs(a - b) <= len * 0.06)) return [0, 0];
      a = snap(a, true); b = snap(b, false);
      if (!edge(a - 1, 1) || !edge(len - b, -1)) return [0, 0];
      var ar = col ? (len - a - b) / other : other / (len - a - b);
      return ar > 0.8 && ar < 1.25 ? [a, b] : [0, 0];
    }
    for (var pass = 0; pass < 3; pass++){
      var X = axis(true), Y = axis(false);
      if (!X[0] && !Y[0]) break;
      R = { x0: R.x0 + X[0], y0: R.y0 + Y[0], x1: R.x1 - X[1], y1: R.y1 - Y[1] };
      if (R.x1 - R.x0 < w * 0.3 || R.y1 - R.y0 < h * 0.3) return null;   // nearly all one color: leave it whole
    }
    var cw = R.x1 - R.x0, ch = R.y1 - R.y0, ar = cw / ch;
    if (cw === w && ch === h) return null;
    if (ar < 0.6 || ar > 1.9) return null;
    if (Math.abs(Math.log(ar / (w / h))) < 0.06) return null;      // a frame all round: the shape is the same, keep it
    return { x: R.x0 / w, y: R.y0 / h, w: cw / w, h: ch / h };
  }
  // Show only the picture inside the bars (object-view-box crops what the picture shows, then object-fit fills the box)
  function cropImg(img, c){
    if (!c){ if (img.classList.contains('th-crop')){ img.classList.remove('th-crop'); img.style.removeProperty('object-view-box'); } return; }
    var pc = function(v){ return (v * 100).toFixed(2) + '%'; };
    var ivb = 'inset(' + pc(c.y) + ' ' + pc(1 - c.x - c.w) + ' ' + pc(1 - c.y - c.h) + ' ' + pc(c.x) + ')';
    // only when it changes: every style write is seen by the observer below, which would queue the box again
    if (img.dataset.thIvb === ivb && img.classList.contains('th-crop')) return;
    img.dataset.thIvb = ivb;
    img.classList.add('th-crop');
    img.style.setProperty('object-view-box', ivb, 'important');
  }
  function liveImg(box){ var img = box.querySelector('img'); return img && img.complete && img.naturalWidth > 0 && getComputedStyle(img).display !== 'none' ? img : null; }
  function ratioOf(img){
    var w = img.naturalWidth, h = img.naturalHeight; if (!(w > 0 && h > 0)) return 0;
    if (shape === 'auto'){ var c = trimOf(img); if (c){ w *= c.w; h *= c.h; } }
    return Math.max(0.6, Math.min(1.9, w / h));
  }
  // The shape a box should take: forced by the setting, or the picture's own (Auto), or the box's usual shape when empty
  function targetRatio(box){
    if (shape === 'square' || shape === 'round') return 1;
    if (shape === 'wide') return 1.7778;
    var img = liveImg(box), r = 0;
    if (img) r = ratioOf(img);
    return r || (box.classList.contains('ph-thumb') ? 1.7778 : 1);
  }
  // Shaping a box reads the page's layout (its size, its parent's width, the picture's style) and then writes to it.
  // Done box by box, every read after a write makes the browser lay out the whole page again: with a big library
  // (thousands of rows) that held the app for 10 seconds and more at start. So each frame first measures every box
  // it takes on (reads only), then writes them all, and stops measuring after a few ms; the rest waits a frame.
  function measureBox(box){
    if (!box || !box.isConnected) return null;
    if (box.id === 'pl-mini-art' && /^(big|bubble|free)$/.test(document.body.dataset.mini || '')) return null;   // those mini players size the cover themselves (pp-own.css)
    var m = { box: box, cls: '', slot: '' };
    var homeRow = box.classList.contains('ph-thumb') && !!box.closest('.ph-row:not(.expanded)');
    if (!homeRow && !box.classList.contains('th-h') && !box.classList.contains('th-w')){
      // big art that fills its container's width, or a box with a size of its own (list rows, small widgets, the mini
      // player)? The second keeps that size as its slot, and the picture sits in it, centered, in its own shape, so the
      // text beside it still lines up row after row.
      var p = box.parentElement, bw = box.offsetWidth, bh = box.offsetHeight, pw = p ? p.clientWidth : 0;
      if (!bw || !bh){ m.wait = true; return m; }   // not laid out yet (a row off screen): look again when it comes into view
      if (pw && bw >= pw * 0.9) m.cls = 'th-w';
      else { m.cls = 'th-h'; m.slot = bw + 'x' + bh; }
    }
    m.img = liveImg(box);
    // not looked at for bars yet: shaped once that is known (it is asked for here), so it changes shape only once
    if (m.img && shape === 'auto' && !trims.has(m.img.currentSrc || m.img.src)){ askTrim(m.img, box); return null; }
    m.r = targetRatio(box);
    m.trim = m.img && shape === 'auto' ? trimOf(m.img) : null;
    return m;
  }
  function writeBox(m){
    var box = m.box;
    if (m.wait){ if (sized) sized.observe(box); return; }
    if (m.cls){ box.classList.add(m.cls); if (m.slot) box.dataset.thSlot = m.slot; }
    var r = m.r, v = r.toFixed(4);
    if (m.img) cropImg(m.img, m.trim);
    if (box.classList.contains('th-h')){
      var sl = (box.dataset.thSlot || '0x0').split('x'), sw = +sl[0], sh = +sl[1];
      if (!sw || !sh) return;
      // song rows (Library, an open playlist): a wide picture keeps the row's full height instead of shrinking into
      // the small square, so every row gets a 16:9 slot and the titles still line up
      if (ROWS(box) && (shape === 'auto' || shape === 'wide')) sw = Math.max(sw, Math.round(sh * 1.7778));
      var w = Math.min(sw, sh * r), h = w / r; if (h > sh){ h = sh; w = h * r; }
      var st = box.style, key = v + '|' + sw + 'x' + sh;
      if (box.dataset.thKey !== key){
        box.dataset.thKey = key;
        st.setProperty('width', w.toFixed(1) + 'px', 'important'); st.setProperty('height', h.toFixed(1) + 'px', 'important');
        st.setProperty('min-width', '0', 'important'); st.setProperty('flex', 'none', 'important');
        // A box that is placed by margins of its own (the Beat Bubble's cover, alone in the middle) says so with
        // --th-mi (its side margins) and --th-mb (the gap under it), or these would push it to the left.
        var my = ((sh - h) / 2).toFixed(1) + 'px';
        st.setProperty('margin-block', my + ' calc(' + my + ' + var(--th-mb, 0px))', 'important');
        st.setProperty('margin-inline', 'var(--th-mi, ' + ((sw - w) / 2).toFixed(1) + 'px)', 'important');
      }
      return;
    }
    if (box.style.getPropertyValue('--th-ar') !== v){
      box.style.setProperty('--th-ar', v);
      var card = box.closest('.ph-card'); if (card) card.style.setProperty('--th-ar', v);
    }
  }
  var BUDGET = 8;
  function flush(){
    raf = 0;
    var t0 = performance.now(), done = [];
    for (var it = pending.values(), n = it.next(); !n.done; n = it.next()){
      var box = n.value; pending.delete(box);
      var m = measureBox(box); if (m) done.push(m);
      if (performance.now() - t0 > BUDGET) break;
    }
    done.forEach(writeBox);
    if (pending.size && !raf) raf = requestAnimationFrame(flush);
  }
  function queue(box){
    if (!box) return;
    if (seen){ seen.unobserve(box); seen.observe(box); return; }   // observe again: it reports the box's place afresh
    pending.add(box); if (!raf) raf = requestAnimationFrame(flush);
  }
  function scan(root){
    if (!root || root.nodeType !== 1) return;
    if (root.matches && root.matches(SEL)) queue(root);
    else if (root.closest && root.closest(SEL)) queue(root.closest(SEL));
    if (root.querySelectorAll) root.querySelectorAll(SEL).forEach(queue);
  }
  // a picture finishing loading (load does not bubble, but it can be caught on the way down)
  // The big cover in the player has its bars cut away too, whatever the thumbnail setting (this runs before the
  // player's own load handler, so the visualizer's box already gets the picture's real shape).
  document.addEventListener('load', function(e){
    var t = e.target; if (!t || t.tagName !== 'IMG') return;
    if (t.id === 'art-img'){ cropImg(t, t.naturalWidth > 0 ? trimOf(t) : null); return; }
    if (t.closest) queue(t.closest(SEL));
  }, true);
  function start(){
    scan(document.body);
    new MutationObserver(function(list){
      if (!document.body.dataset.th) return;
      for (var i = 0; i < list.length; i++){
        var m = list[i];
        if (m.type === 'attributes'){ if (m.target.tagName === 'IMG' && m.target.closest) queue(m.target.closest(SEL)); continue; }
        for (var j = 0; j < m.addedNodes.length; j++) scan(m.addedNodes[j]);
      }
    }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'style'] });
  }

  function apply(){
    var b = document.body; if (!b) return;
    b.dataset.th = shape;
    var s = b.style;
    if (shape === 'auto') s.removeProperty('--th-fix'); else s.setProperty('--th-fix', shape === 'wide' ? '1.7778' : '1');
    s.setProperty('--th-scale', (size / 100).toFixed(2));
    s.setProperty('--th-ph-h', Math.round(88 * size / 100) + 'px');   // a 156 px wide 16:9 card is 88 px tall
    scan(b);
  }
  // ---- Settings ----
  function wire(){
    var seg = document.getElementById('thumb-shape-seg'), sl = document.getElementById('thumb-size-slider'), val = document.getElementById('thumb-size-value');
    if (!seg || !sl) return;
    var pv = document.getElementById('thumb-preview');
    var paint = function(){ seg.querySelectorAll('[data-th]').forEach(function(x){ x.classList.toggle('toggled', x.dataset.th === shape); x.setAttribute('aria-pressed', String(x.dataset.th === shape)); }); sl.value = size; if (val) val.textContent = size + '%';
      // the sample pictures under the buttons, in the chosen shape and size
      if (pv){ pv.setAttribute('data-shape', shape); pv.style.setProperty('--ths', (size / 100).toFixed(2)); } };
    seg.addEventListener('click', function(e){ var x = e.target.closest('[data-th]'); if (!x) return; shape = x.dataset.th; lsSet(KEY_SHAPE, shape); apply(); paint(); });
    sl.addEventListener('input', function(){ size = +sl.value; lsSet(KEY_SIZE, String(size)); apply(); paint(); });
    paint();
  }
  function boot(){ apply(); start(); wire(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
  // settled(): resolves once every picture asked for so far has been looked at and its box shaped; settled(true): only those on screen (the loading screen waits for that)
  // A list was given another cover size: the boxes are measured again as if new.
  function forget(sel){
    document.querySelectorAll(sel).forEach(function(b){
      ['width', 'height', 'min-width', 'flex', 'margin-block', 'margin-inline'].forEach(function(p){ b.style.removeProperty(p); });
      b.classList.remove('th-h', 'th-w'); delete b.dataset.thKey; delete b.dataset.thSlot;
      var i = b.querySelector('img'); if (i) cropImg(i, null);
      queue(b);
    });
  }
  var libSig = null;
  function libLook(){ var d = document.body.dataset, s = (d.lslThumb || '') + '|' + (d.lslView || ''); if (libSig !== null && s !== libSig) forget('#playlist .track-thumb'); libSig = s; }
  document.addEventListener('DOMContentLoaded', libLook); window.addEventListener('ppstudio', libLook);   // this file runs before the page's body is there
  window.PPThumbs = { forget: forget, refresh: function(){ scan(document.body); },
    settled: function(shown){ return new Promise(function(r){ setTimeout(function(){
      if (shown === true) settleShown(function(){ setTimeout(r, 50); });   // only what is on the first screen
      else if (looking || looks.length) idleFns.push(function(){ setTimeout(r, 50); }); else r(); }, 60); }); }, trim: function(img){ return img && img.naturalWidth > 0 ? trimOf(img) : null; }, bars: findBars };
})();
