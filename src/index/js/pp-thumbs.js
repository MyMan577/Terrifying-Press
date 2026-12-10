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
    // a picture with bars: blown up so only what is inside them fills the box
    'body[data-th] :has(> img.th-crop){ overflow:hidden !important; }' +
    'body[data-th] img.th-crop{ position:absolute !important; inset:auto !important; left:var(--cx) !important; top:var(--cy) !important; width:var(--cw) !important; height:var(--ch) !important; max-width:none !important; max-height:none !important; object-fit:fill !important; transform:none !important; }' +
    'body[data-th="round"] :is(' + SEL + '){ border-radius:50% !important; }';
  document.head.appendChild(css);

  var pending = new Set(), raf = 0;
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
  // Inside the picture: { x, y, w, h } as parts of 1, or null when there are no bars. Bars come in pairs, on opposite
  // sides and about the same size: solid ones (one colour, as when a square cover is padded out to 16:9), or blurred
  // ones (the cover blown up and blurred behind itself) that end in a straight, sharp edge and leave a squarish picture.
  // A single strip (a coloured frame, the sky in a video) is part of the picture and is kept.
  function findBars(d, w, h){
    function px(x, y){ var i = (y * w + x) * 4; return [d[i], d[i + 1], d[i + 2]]; }
    function far(a, b){ return Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2])); }
    function at(col, n, i){ return col ? px(n, i) : px(i, n); }
    function axis(col){
      var len = col ? w : h, run = col ? h : w, det = [], i, n;
      for (n = 0; n < len; n++){
        var s = 0, prev = at(col, n, 0);
        for (i = 0; i < run; i++){ var c = at(col, n, i); s += far(c, prev); prev = c; if (n + 1 < len) s += far(c, at(col, n + 1, i)); }
        det.push(s / run);
      }
      function solidRun(from, step){
        var ref = at(col, from, 0), k = 0;
        for (n = from; k < len * 0.45; n += step, k++){
          var off = 0; for (i = 0; i < run; i++) if (far(at(col, n, i), ref) > 28) off++;
          if (off > run * 0.04) break;
        }
        return k;
      }
      var a = solidRun(0, 1), b = solidRun(len - 1, -1);
      if (a >= len * 0.05 && b >= len * 0.05 && Math.abs(a - b) <= len * 0.06) return [a, b, 0];
      // blurred: much less detail than the middle, then a straight edge right across
      var mid = det.slice(Math.floor(len / 3), Math.ceil(len * 2 / 3)).sort(function(x, y){ return x - y; }), med = mid[mid.length >> 1] || 0;
      if (med < 6) return [0, 0, 0];
      var softRun = function(from, step){ var k = 0; for (n = from; k < len * 0.45 && det[n] < med * 0.55; n += step) k++; return k; };
      var edge = function(n, step){
        var o = n - 2 * step, q = n + step; if (o < 0 || o >= len || q < 0 || q >= len) return false;
        var hit = 0; for (i = 0; i < run; i++) if (far(at(col, o, i), at(col, q, i)) > 24) hit++;
        return hit >= run * 0.5;
      };
      // then cut exactly at the sharpest line just around where the blur ends
      var snap = function(k, left){
        var best = -1, e = -1;
        for (var j = Math.max(0, k - 2); j <= Math.min(len - 1, k + 3); j++){ var m = left ? j : len - 1 - j; if (det[m] > best){ best = det[m]; e = m; } }
        return left ? e + 1 : len - 1 - e;
      };
      a = softRun(0, 1); b = softRun(len - 1, -1);
      if (a && b){ a = snap(a, true) + 1; b = snap(b, false) + 1; }   // and one more line, so no blur peeks in
      if (a >= len * 0.08 && b >= len * 0.08 && Math.abs(a - b) <= len * 0.06 && edge(a, 1) && edge(len - 1 - b, -1)) return [a, b, 1];
      return [0, 0, 0];
    }
    var X = axis(true), Y = axis(false), l = X[0], r = X[1], t = Y[0], b = Y[1];
    if (!l && !r && !t && !b) return null;
    var cw = w - l - r, ch = h - t - b, ar = cw / ch;
    if (cw < w * 0.3 || ch < h * 0.3 || ar < 0.6 || ar > 1.9) return null;
    if ((X[2] || Y[2]) && (ar < 0.8 || ar > 1.25)) return null;
    if (Math.abs(Math.log(ar / (w / h))) < 0.06) return null;      // a frame all round: the shape is the same, keep it
    return { x: l / w, y: t / h, w: cw / w, h: ch / h };
  }
  function cropImg(img, c){
    var st = img.style;
    if (!c){ if (img.classList.contains('th-crop')){ img.classList.remove('th-crop'); ['--cw', '--ch', '--cx', '--cy'].forEach(function(k){ st.removeProperty(k); }); } return; }
    img.classList.add('th-crop');
    var p = img.parentElement; if (p && getComputedStyle(p).position === 'static') p.style.position = 'relative';
    st.setProperty('--cw', (100 / c.w).toFixed(3) + '%'); st.setProperty('--ch', (100 / c.h).toFixed(3) + '%');
    st.setProperty('--cx', (-100 * c.x / c.w).toFixed(3) + '%'); st.setProperty('--cy', (-100 * c.y / c.h).toFixed(3) + '%');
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
  function shapeBox(box){
    if (!box || !box.isConnected) return;
    var homeRow = box.classList.contains('ph-thumb') && !!box.closest('.ph-row:not(.expanded)');
    if (!homeRow && !box.classList.contains('th-h') && !box.classList.contains('th-w')){
      // big art that fills its container's width, or a box with a size of its own (list rows, small widgets, the mini
      // player)? The second keeps that size as its slot, and the picture sits in it, centred, in its own shape, so the
      // text beside it still lines up row after row.
      var p = box.parentElement, bw = box.offsetWidth, bh = box.offsetHeight, pw = p ? p.clientWidth : 0;
      if (!bw || !bh) return;                                // not laid out yet: the next look will do it
      if (pw && bw >= pw * 0.9) box.classList.add('th-w');
      else { box.classList.add('th-h'); box.dataset.thSlot = bw + 'x' + bh; }
    }
    var r = targetRatio(box), v = r.toFixed(4);
    var im = liveImg(box); if (im) cropImg(im, shape === 'auto' ? trimOf(im) : null);
    if (box.classList.contains('th-h')){
      var sl = box.dataset.thSlot.split('x'), sw = +sl[0], sh = +sl[1];
      var w = Math.min(sw, sh * r), h = w / r; if (h > sh){ h = sh; w = h * r; }
      var st = box.style, key = v + '|' + sw + 'x' + sh;
      if (box.dataset.thKey !== key){
        box.dataset.thKey = key;
        st.setProperty('width', w.toFixed(1) + 'px', 'important'); st.setProperty('height', h.toFixed(1) + 'px', 'important');
        st.setProperty('min-width', '0', 'important'); st.setProperty('flex', 'none', 'important');
        st.setProperty('margin-block', ((sh - h) / 2).toFixed(1) + 'px', 'important'); st.setProperty('margin-inline', ((sw - w) / 2).toFixed(1) + 'px', 'important');
      }
      return;
    }
    if (box.style.getPropertyValue('--th-ar') !== v){
      box.style.setProperty('--th-ar', v);
      var card = box.closest('.ph-card'); if (card) card.style.setProperty('--th-ar', v);
    }
  }
  function flush(){ raf = 0; pending.forEach(shapeBox); pending.clear(); }
  function queue(box){ if (box){ pending.add(box); if (!raf) raf = requestAnimationFrame(flush); } }
  function scan(root){
    if (!root || root.nodeType !== 1) return;
    if (root.matches && root.matches(SEL)) queue(root);
    else if (root.closest && root.closest(SEL)) queue(root.closest(SEL));
    if (root.querySelectorAll) root.querySelectorAll(SEL).forEach(queue);
  }
  // a picture finishing loading (load does not bubble, but it can be caught on the way down)
  document.addEventListener('load', function(e){ var t = e.target; if (t && t.tagName === 'IMG' && t.closest) queue(t.closest(SEL)); }, true);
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
    var paint = function(){ seg.querySelectorAll('[data-th]').forEach(function(x){ x.classList.toggle('toggled', x.dataset.th === shape); x.setAttribute('aria-pressed', String(x.dataset.th === shape)); }); sl.value = size; if (val) val.textContent = size + '%'; };
    seg.addEventListener('click', function(e){ var x = e.target.closest('[data-th]'); if (!x) return; shape = x.dataset.th; lsSet(KEY_SHAPE, shape); apply(); paint(); });
    sl.addEventListener('input', function(){ size = +sl.value; lsSet(KEY_SIZE, String(size)); apply(); paint(); });
    paint();
  }
  function boot(){ apply(); start(); wire(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
  window.PPThumbs = { refresh: function(){ scan(document.body); } };
})();
