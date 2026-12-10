/* Thumbnail shape and size, everywhere a song or video shows its picture: home cards, list rows, widgets, the mini
   player, the queue and the Beat Bubble. They used to be one fixed box (a 16:9 card, or a small square), so album art
   was cropped into a wide strip and a video frame into a square.
   Shape (Settings > Look > Thumbnails): Auto = each picture keeps its own shape (a square cover is square, a video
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

  var pending = new Set(), raf = 0;
  function ratioOf(img){ var w = img.naturalWidth, h = img.naturalHeight; return w > 0 && h > 0 ? Math.max(0.6, Math.min(1.9, w / h)) : 0; }
  // The shape a box should take: forced by the setting, or the picture's own (Auto), or the box's usual shape when empty
  function targetRatio(box){
    if (shape === 'square' || shape === 'round') return 1;
    if (shape === 'wide') return 1.7778;
    var img = box.querySelector('img'), r = 0;
    if (img && img.complete && getComputedStyle(img).display !== 'none') r = ratioOf(img);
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
