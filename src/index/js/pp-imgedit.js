// ---------- Picture editor: crop, collage and cut-out previews ----------
// One editor for every place that takes a picture: song thumbnails and covers, playlist thumbnails, backgrounds, widget
// pictures and the ringing screen. Several pictures can go into one frame and each moves, sizes and turns on its own (drag,
// pinch, or the sliders). The previews show how the result is cut in each shape it is shown in.
//
//   PPImageEdit.open(sources, opts) -> Promise<Blob|null>   (null: cancelled; rejects when no picture could be opened)
//     sources: Files, Blobs, image URLs, canvases or images
//     opts: { title, preset: 'track' | 'playlist' | 'screen' | 'free', out (longest side in px), transparent (allow
//             see-through), quality, aspects: [[label, ratio]] (0 = the first picture's own), previews: [[label, shape, ratio, height]] }
//   PPImageEdit.toDataURL(blob) -> Promise<string>
// ---------- Thumbnail resolution (Settings > Thumbnail resolution) ----------
// The longest side, in px, that new thumbnails are made at: the picture editor's result, video thumbnails and frames,
// covers, and embedded cover art (bigger ones are scaled down to it). The AI artwork upscaler also aims at it.
// 0 is "Full": every picture keeps its own size (nothing scaled, nothing upscaled).
(function(){
  'use strict';
  var KEY = 'ppThumbRes', OK = [0, 320, 512, 800, 1080, 1440, 2048], DEF = 800;
  window.ppThumbResChoices = OK.slice();
  window.ppThumbRes = function(){
    var v = NaN; try { v = parseInt(localStorage.getItem(KEY), 10); } catch(e){}
    return OK.indexOf(v) >= 0 ? v : DEF;
  };
  window.ppSetThumbRes = function(v){
    v = parseInt(v, 10); if (OK.indexOf(v) < 0) return;
    try { localStorage.setItem(KEY, String(v)); } catch(e){}
    try { window.dispatchEvent(new CustomEvent('pp-thumb-res', { detail: v })); } catch(e){}
  };
  // A picture scaled down so its longest side is at most the thumbnail resolution (never up: that is the AI's job).
  // Resolves with the same blob when it already fits or cannot be read.
  window.ppFitThumb = function(blob, max){
    max = max || window.ppThumbRes();
    if (!blob || !max || typeof createImageBitmap !== 'function') return Promise.resolve(blob);   // Full: as it is
    return createImageBitmap(blob).then(function(bmp){
      var k = max / Math.max(bmp.width, bmp.height);
      if (k >= 1){ if (bmp.close) bmp.close(); return blob; }
      var c = document.createElement('canvas'); c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
      var x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(bmp, 0, 0, c.width, c.height);
      if (bmp.close) bmp.close();
      var see = /png|webp|gif/i.test(blob.type || '');
      return new Promise(function(res){ c.toBlob(function(b){ res(b || blob); }, see ? 'image/webp' : 'image/jpeg', 0.9); });
    }).catch(function(){ return blob; });
  };
})();

(function(){
  'use strict';
  if (window.PPImageEdit) return;
  var PAD = 26;
  // pictures are read in at up to this size: enough for the output, more for Full (their own size, up to 4096 px)
  function maxSrc(){ var r = window.ppThumbRes ? window.ppThumbRes() : 800; return r ? Math.max(2048, r) : 4096; }

  function portraitR(){ var w = innerWidth || 360, h = innerHeight || 640; return Math.min(w, h) / Math.max(w, h); }
  function presetOf(name){
    var pr = portraitR();
    var res = window.ppThumbRes ? window.ppThumbRes() : 800;
    if (name === 'track') return { aspects:[['Square', 1]], out:res, guide:'circle',
      previews:[['Player', 'circle', 1, 64], ['Library', 'list', 1, 44], ['Grid', 'r14', 1, 64], ['Square', 'sq', 1, 52], ['Hexagon', 'hex', 1, 58]] };
    // playlist thumbnails live in the saved playlists (local storage, a few MB in all), so they stop at 1280 px
    if (name === 'playlist') return { aspects:[['16:9', 16 / 9]], out:Math.min(1280, res || 1280),
      previews:[['Card', 'r8', 16 / 9, 72], ['Small', 'r6', 16 / 9, 40]] };
    if (name === 'screen') return { aspects:[['Screen', (innerWidth || 360) / (innerHeight || 640)], ['Portrait', pr], ['Sideways', 1 / pr], ['Square', 1], ['Original', 0]], out:1600,
      previews:[['Phone', 'r10', pr, 96], ['Sideways', 'r10', 1 / pr, 60], ['Tablet', 'r10', 4 / 3, 60]] };
    return { aspects:[['Original', 0], ['Square', 1], ['4:3', 4 / 3], ['16:9', 16 / 9], ['Banner', 3], ['3:4', 3 / 4], ['9:16', 9 / 16]], out:1280,
      previews:[['Banner', 'r10', 3, 44], ['Card', 'r10', 16 / 9, 64], ['Square', 'r10', 1, 64], ['Circle', 'circle', 1, 64]] };
  }
  var BGS = [['dark', 'Dark'], ['light', 'Light'], ['accent', 'Accent'], ['blur', 'Blurred'], ['clear', 'See-through'], ['color', 'Colour…']];
  // The library rows take the shape chosen in the layout studio.
  var LIST_SHAPES = { square:'sq', circle:'circle', squircle:'r30', leaf:'leaf', arch:'arch', hexagon:'hex' };

  function el(tag, cls, html){ var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function esc(s){ return String(s).replace(/[&<>"]/g, function(c){ return { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' }[c]; }); }
  function clamp(v, a, b){ return v < a ? a : v > b ? b : v; }

  // ---------- pictures in ----------
  function shrunk(img, w, h){
    var k = Math.min(1, maxSrc() / Math.max(w, h));
    if (k >= 1) return { src: img, iw: w, ih: h };
    var c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return { src: c, iw: c.width, ih: c.height };
  }
  function loadOne(x){
    return new Promise(function(resolve){
      if (!x) return resolve(null);
      if (x instanceof HTMLCanvasElement) return resolve(x.width && x.height ? { src: x, iw: x.width, ih: x.height, mime: 'image/png' } : null);
      if (x instanceof HTMLImageElement && x.complete && x.naturalWidth) return resolve(shrunk(x, x.naturalWidth, x.naturalHeight));
      var url = x, own = false, mime = '';
      if (typeof Blob !== 'undefined' && x instanceof Blob){ url = URL.createObjectURL(x); own = true; mime = x.type || ''; }
      else if (typeof x !== 'string') return resolve(null);
      else { var m = /^data:([^;,]+)/.exec(x); if (m) mime = m[1]; }
      var img = new Image();
      if (/^https?:/i.test(url) && url.indexOf(location.origin) !== 0) img.crossOrigin = 'anonymous';
      img.onload = function(){
        var r = null;
        try { r = shrunk(img, img.naturalWidth, img.naturalHeight); r.mime = mime; } catch(e){ r = null; }
        if (own) URL.revokeObjectURL(url);
        resolve(r);
      };
      img.onerror = function(){ if (own) URL.revokeObjectURL(url); resolve(null); };
      img.src = url;
    });
  }
  function loadAll(list){ return Promise.all([].slice.call(list || []).map(loadOne)).then(function(a){ return a.filter(Boolean); }); }

  // ---------- the editor ----------
  var ov = null, S = null;   // the overlay, and the open session

  function build(){
    ov = el('div'); ov.id = 'pp-imgedit-overlay';
    ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true');
    var B = function(a, t, title){ return '<button type="button" data-pa="' + a + '"' + (title ? ' title="' + title + '"' : '') + '>' + t + '</button>'; };
    ov.innerHTML =
      '<div class="pie-sheet">' +
        '<div class="pie-head"><button type="button" id="pp-imgedit-cancel" class="pie-hbtn">Cancel</button><b class="pie-title"></b>' +
          '<button type="button" id="pp-imgedit-apply" class="pie-hbtn pie-ok">Save</button></div>' +
        '<div class="pie-body">' +
          '<div class="pie-stage"><canvas class="pie-cv"></canvas></div>' +
          '<p class="pie-hint">Drag a picture to move it. Pinch to size and turn it. Anything outside the frame is cut off.</p>' +
          '<div class="pie-layers"></div>' +
          '<div class="pie-sel">' +
            '<label class="pie-sl"><span>Size</span><input type="range" data-ps="size" min="-400" max="300" step="1"><output data-po="size"></output></label>' +
            '<label class="pie-sl"><span>Turn</span><input type="range" data-ps="rot" min="-180" max="180" step="1"><output data-po="rot"></output></label>' +
            '<div class="pie-btns">' + B('fill', 'Fill frame') + B('fit', 'Whole picture') + B('center', 'Centre') + B('flip', 'Mirror') +
              B('up', '▲ Forward', 'Bring this picture in front') + B('down', '▼ Behind', 'Put this picture behind') + B('del', 'Remove', 'Take this picture out') + B('tile', 'Tile all', 'Lay every picture out side by side') + '</div>' +
          '</div>' +
          '<div class="pie-sec" data-sec="aspect"><p class="pie-lbl">Frame</p><div class="pie-chips" data-chips="aspect"></div></div>' +
          '<div class="pie-sec"><p class="pie-lbl">Behind the pictures</p><div class="pie-chips" data-chips="bg"></div><input type="color" class="pie-color" value="#203040"></div>' +
          '<div class="pie-sec"><p class="pie-lbl">How it looks</p><div class="pie-prevs"></div></div>' +
        '</div>' +
      '</div>' +
      '<input type="file" accept="image/*" multiple hidden class="pie-file">';
    document.body.appendChild(ov);

    ov.querySelector('#pp-imgedit-cancel').addEventListener('click', function(){ finish(null); });
    ov.querySelector('#pp-imgedit-apply').addEventListener('click', save);
    ov.addEventListener('click', function(e){ if (e.target === ov) finish(null); });

    var file = ov.querySelector('.pie-file');
    file.addEventListener('change', function(){
      var fs = [].slice.call(file.files || []); file.value = '';
      if (!fs.length || !S) return;
      var s = S;
      loadAll(fs).then(function(got){ if (S !== s || !got.length) return; addLayers(got, !S.layers.length); });   // into an empty frame: laid out as a fresh start
    });
    ov.querySelector('.pie-layers').addEventListener('click', function(e){
      var b = e.target.closest('button'); if (!b || !S) return;
      if (b.dataset.add != null){ file.click(); return; }
      S.sel = +b.dataset.i; refreshAll();
    });
    ov.querySelectorAll('[data-ps]').forEach(function(inp){
      inp.addEventListener('input', function(){
        var L = cur(); if (!L) return;
        if (inp.dataset.ps === 'size') L.s = Math.pow(2, +inp.value / 100);
        else L.rot = +inp.value * Math.PI / 180;
        refreshSliders(); dirty();
      });
    });
    ov.querySelector('.pie-btns').addEventListener('click', function(e){
      var b = e.target.closest('[data-pa]'); if (!b || !S) return;
      var a = b.dataset.pa, L = cur();
      if (a === 'tile'){ tile(); refreshAll(); return; }
      if (!L) return;
      if (a === 'fill' || a === 'fit'){ L.s = fitS(L, a === 'fill'); L.rot = 0; L.cx = L.cy = 0.5; }
      else if (a === 'center'){ L.cx = L.cy = 0.5; }
      else if (a === 'flip') L.flip = !L.flip;
      else if (a === 'up' || a === 'down'){
        var j = S.sel + (a === 'up' ? 1 : -1); if (j < 0 || j >= S.layers.length) return;
        S.layers[S.sel] = S.layers[j]; S.layers[j] = L; S.sel = j;
      } else if (a === 'del'){
        S.layers.splice(S.sel, 1); S.sel = Math.min(S.sel, S.layers.length - 1);
        if (S.aspectI != null && S.aspects[S.aspectI][1] === 0) setAspect(S.aspectI);
      }
      refreshAll();
    });
    ov.querySelector('[data-chips="aspect"]').addEventListener('click', function(e){
      var b = e.target.closest('[data-i]'); if (!b || !S) return; setAspect(+b.dataset.i); refreshAll();
    });
    var color = ov.querySelector('.pie-color');
    ov.querySelector('[data-chips="bg"]').addEventListener('click', function(e){
      var b = e.target.closest('[data-bg]'); if (!b || !S) return;
      if (b.dataset.bg === 'color'){ color.click(); }
      S.bg = b.dataset.bg; refreshChips(); dirty();
    });
    color.addEventListener('input', function(){ if (!S) return; S.color = color.value; S.bg = 'color'; refreshChips(); dirty(); });

    // ---- gestures on the stage ----
    var cv = ov.querySelector('.pie-cv'), pts = new Map(), g = null;
    function pos(e){ var r = cv.getBoundingClientRect(); return { x: e.clientX - r.left - S.ox, y: e.clientY - r.top - S.oy }; }
    function startOne(p){ var L = cur(); g = L ? { one: true, x: p.x, y: p.y, cx: L.cx, cy: L.cy } : null; }
    function startTwo(){
      var L = cur(); if (!L) { g = null; return; }
      var a = Array.from(pts.values()), dx = a[1].x - a[0].x, dy = a[1].y - a[0].y;
      g = { one: false, d: Math.hypot(dx, dy) || 1, ang: Math.atan2(dy, dx), mx: (a[0].x + a[1].x) / 2, my: (a[0].y + a[1].y) / 2, s: L.s, rot: L.rot, cx: L.cx, cy: L.cy };
    }
    cv.addEventListener('pointerdown', function(e){
      if (!S) return;
      e.preventDefault();
      try { cv.setPointerCapture(e.pointerId); } catch(x){}
      var p = pos(e); pts.set(e.pointerId, p);
      if (pts.size === 1){
        var hit = hitTest(p.x, p.y);
        if (hit >= 0 && hit !== S.sel){ S.sel = hit; refreshAll(); }
        startOne(p);
      } else if (pts.size === 2) startTwo();
    });
    cv.addEventListener('pointermove', function(e){
      if (!S || !pts.has(e.pointerId)) return;
      var p = pos(e); pts.set(e.pointerId, p);
      var L = cur(); if (!L || !g) return;
      if (g.one && pts.size === 1){
        L.cx = g.cx + (p.x - g.x) / S.fw; L.cy = g.cy + (p.y - g.y) / S.fh;
        if (Math.abs(L.cx - 0.5) < 0.015) L.cx = 0.5;   // a light pull to the middle
        if (Math.abs(L.cy - 0.5) < 0.015) L.cy = 0.5;
      } else if (!g.one && pts.size >= 2){
        var a = Array.from(pts.values()), dx = a[1].x - a[0].x, dy = a[1].y - a[0].y;
        L.s = clamp(g.s * (Math.hypot(dx, dy) || 1) / g.d, 0.04, 16);
        var r = g.rot + Math.atan2(dy, dx) - g.ang, q = Math.round(r / (Math.PI / 2)) * (Math.PI / 2);
        if (Math.abs(r - q) < 0.06) r = q;   // straight at every quarter turn
        L.rot = Math.atan2(Math.sin(r), Math.cos(r));
        L.cx = g.cx + ((a[0].x + a[1].x) / 2 - g.mx) / S.fw; L.cy = g.cy + ((a[0].y + a[1].y) / 2 - g.my) / S.fh;
      }
      refreshSliders(); dirty();
    });
    function up(e){
      if (!pts.has(e.pointerId)) return;
      pts.delete(e.pointerId);
      if (pts.size === 1) startOne(Array.from(pts.values())[0]);
      else if (pts.size === 0) g = null;
    }
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('wheel', function(e){
      var L = cur(); if (!L) return; e.preventDefault();
      if (e.shiftKey) L.rot += e.deltaY * 0.004; else L.s = clamp(L.s * Math.exp(-e.deltaY * 0.0015), 0.04, 16);
      refreshSliders(); dirty();
    }, { passive: false });
    window.addEventListener('resize', function(){ if (S){ layout(); dirty(); } });
    document.addEventListener('keydown', function(e){
      if (!S) return;
      if (e.key === 'Escape'){ e.stopPropagation(); finish(null); }
      else if ((e.key === 'Delete') && cur() && document.activeElement.tagName !== 'INPUT'){ ov.querySelector('[data-pa="del"]').click(); }
    }, true);
  }

  function cur(){ return S && S.layers[S.sel] || null; }
  // Width (as a share of the frame's width) at which a picture fills the frame, or fits in it whole.
  function fitS(L, fill){ var k = (S.fh / S.fw) * (L.iw / L.ih); return fill ? Math.max(1, k) : Math.min(1, k); }
  function ratio(){ var a = S.aspects[S.aspectI]; var r = a ? a[1] : 1; if (!r){ var L = S.layers[0]; r = L ? L.iw / L.ih : 1; } return clamp(r, 0.2, 5); }
  function setAspect(i){
    var was = S.r;
    S.aspectI = i; S.r = ratio(); layout();
    // one picture: keep it filling the new frame; more: keep where they are
    if (S.layers.length === 1 && was !== S.r){ var L = S.layers[0]; L.s = fitS(L, true); L.cx = L.cy = 0.5; L.rot = 0; }
  }
  function tile(){
    var n = S.layers.length; if (!n) return;
    var cols = clamp(Math.round(Math.sqrt(n * S.r)), 1, n), rows = Math.ceil(n / cols);
    S.layers.forEach(function(L, i){
      var c = i % cols, r = Math.floor(i / cols), inRow = r === rows - 1 ? n - cols * (rows - 1) : cols;
      var cw = 1 / cols, ch = 1 / rows, off = (cols - inRow) * cw / 2;
      // fit the cell: width share needed so neither side overflows it
      L.s = Math.min(cw, ch * (S.fh / S.fw) * (L.iw / L.ih)) * 0.96;
      L.cx = off + (c + 0.5) * cw; L.cy = (r + 0.5) * ch; L.rot = 0;
    });
  }
  function addLayers(got, initial){
    got.forEach(function(g, k){
      var L = { src: g.src, iw: g.iw, ih: g.ih, mime: g.mime || '', cx: 0.5, cy: 0.5, s: 1, rot: 0, flip: false };
      L.thumb = thumbOf(L);
      S.layers.push(L);
      if (!initial){ L.s = fitS(L, false) * 0.6; L.cx = 0.5 + ((S.layers.length % 3) - 1) * 0.12; L.cy = 0.5 + ((S.layers.length % 2) ? 0.08 : -0.08); }
    });
    if (initial){
      if (S.aspects[S.aspectI] && S.aspects[S.aspectI][1] === 0){ S.r = ratio(); layout(); }
      if (S.layers.length === 1){ var L = S.layers[0]; L.s = fitS(L, true); } else tile();
    }
    if (S.transparent && got.some(function(g){ return /png|webp|gif/i.test(g.mime || ''); }) && initial) S.bg = 'clear';
    S.sel = S.layers.length - 1;
    refreshAll();
  }
  function thumbOf(L){
    var c = document.createElement('canvas'); c.width = c.height = 96;
    var k = Math.min(96 / L.iw, 96 / L.ih), w = L.iw * k, h = L.ih * k;
    try { c.getContext('2d').drawImage(L.src, (96 - w) / 2, (96 - h) / 2, w, h); } catch(e){}
    return c;
  }
  function hitTest(x, y){
    for (var i = S.layers.length - 1; i >= 0; i--){
      var L = S.layers[i], w = L.s * S.fw, h = w * L.ih / L.iw;
      var dx = x - L.cx * S.fw, dy = y - L.cy * S.fh, c = Math.cos(L.rot), s = Math.sin(L.rot);
      var lx = dx * c + dy * s, ly = -dx * s + dy * c;
      if (Math.abs(lx) <= w / 2 && Math.abs(ly) <= h / 2) return i;
    }
    return -1;
  }

  // ---------- drawing ----------
  function accent(){ return (getComputedStyle(document.body).getPropertyValue('--accent') || '').trim() || '#5fd3b5'; }
  function checker(ctx, W, H){
    var n = Math.max(6, Math.round(Math.min(W, H) / 16));
    ctx.fillStyle = '#9a9a9a'; ctx.fillRect(0, 0, W, H); ctx.fillStyle = '#cfcfcf';
    for (var y = 0; y < H; y += n) for (var x = (Math.floor(y / n) % 2) * n; x < W; x += 2 * n) ctx.fillRect(x, y, n, n);
  }
  function paintBg(ctx, W, H, showClear){
    var b = S.bg;
    if (b === 'clear'){ if (showClear) checker(ctx, W, H); return; }
    if (b === 'blur'){
      ctx.fillStyle = '#101114'; ctx.fillRect(0, 0, W, H);
      var L = S.layers[0]; if (!L) return;
      ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip();
      ctx.filter = 'blur(' + Math.max(2, Math.round(Math.max(W, H) * 0.035)) + 'px) brightness(.8)';
      var k = Math.max(W / L.iw, H / L.ih) * 1.15;
      ctx.drawImage(L.src, (W - L.iw * k) / 2, (H - L.ih * k) / 2, L.iw * k, L.ih * k);
      ctx.restore(); return;
    }
    ctx.fillStyle = b === 'light' ? '#f2f2f2' : b === 'accent' ? accent() : b === 'color' ? S.color : '#101114';
    ctx.fillRect(0, 0, W, H);
  }
  function drawLayer(ctx, L, W, H){
    var w = L.s * W, h = w * L.ih / L.iw;
    ctx.save(); ctx.translate(L.cx * W, L.cy * H); ctx.rotate(L.rot); if (L.flip) ctx.scale(-1, 1);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(L.src, -w / 2, -h / 2, w, h);
    ctx.restore();
  }
  function renderTo(ctx, W, H, showClear){ paintBg(ctx, W, H, showClear); S.layers.forEach(function(L){ drawLayer(ctx, L, W, H); }); }

  function layout(){
    var stage = ov.querySelector('.pie-stage'), cv = ov.querySelector('.pie-cv');
    var aw = Math.max(200, stage.clientWidth || 320), maxH = clamp(innerHeight * 0.46, 220, 560);
    var fw = aw - 2 * PAD, fh = fw / S.r;
    if (fh > maxH - 2 * PAD){ fh = maxH - 2 * PAD; fw = fh * S.r; }
    S.fw = fw; S.fh = fh; S.ox = PAD; S.oy = PAD;
    S.dpr = Math.min(3, window.devicePixelRatio || 1);
    cv.style.width = (fw + 2 * PAD) + 'px'; cv.style.height = (fh + 2 * PAD) + 'px';
    cv.width = Math.round((fw + 2 * PAD) * S.dpr); cv.height = Math.round((fh + 2 * PAD) * S.dpr);
    buildPreviews();
  }
  function drawStage(){
    var cv = ov.querySelector('.pie-cv'), ctx = cv.getContext('2d'), d = S.dpr, W = S.fw, H = S.fh;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.setTransform(d, 0, 0, d, PAD * d, PAD * d);
    renderTo(ctx, W, H, true);
    // what falls outside the frame is dimmed: it will be cut off
    ctx.save(); ctx.fillStyle = 'rgba(8,9,12,.74)'; ctx.beginPath();
    ctx.rect(-PAD, -PAD, W + 2 * PAD, H + 2 * PAD); ctx.rect(0, 0, W, H); ctx.fill('evenodd'); ctx.restore();
    ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 1; ctx.strokeRect(0.5, 0.5, W - 1, H - 1);
    if (S.guide === 'circle'){ ctx.setLineDash([5, 5]); ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.beginPath(); ctx.arc(W / 2, H / 2, Math.min(W, H) / 2 - 1, 0, Math.PI * 2); ctx.stroke(); }
    var L = cur();
    if (L && S.layers.length > 1){
      var w = L.s * W, h = w * L.ih / L.iw;
      ctx.translate(L.cx * W, L.cy * H); ctx.rotate(L.rot);
      ctx.setLineDash([6, 4]); ctx.lineWidth = 2; ctx.strokeStyle = accent(); ctx.strokeRect(-w / 2, -h / 2, w, h);
    }
    ctx.restore();
  }
  function buildPreviews(){
    var box = ov.querySelector('.pie-prevs'); box.innerHTML = '';
    var listShape = LIST_SHAPES[document.body.getAttribute('data-lsl-tshape')] || 'r16';
    S.prevCvs = S.previews.map(function(p){
      var shape = p[1] === 'list' ? listShape : p[1], h = p[3] || 64, w = Math.round(h * p[2]);
      if (w > 170){ w = 170; h = Math.round(w / p[2]); }
      var f = el('figure', 'pie-pv'), wrap = el('div', 'pie-pvc pie-sh-' + shape), c = el('canvas');
      wrap.style.width = w + 'px'; wrap.style.height = h + 'px';
      c.width = Math.round(w * S.dpr); c.height = Math.round(h * S.dpr);
      wrap.appendChild(c); f.appendChild(wrap); f.appendChild(el('figcaption', '', esc(p[0]))); box.appendChild(f);
      return c;
    });
  }
  function drawPreviews(){
    // one small render of the result, cut to each shape the way the app shows it (filling the space, centred)
    var mw, mh, r = S.r; if (r >= 1){ mw = 340; mh = Math.round(340 / r); } else { mh = 340; mw = Math.round(340 * r); }
    var m = S.mc || (S.mc = document.createElement('canvas')); m.width = mw; m.height = mh;
    var mx = m.getContext('2d'); mx.clearRect(0, 0, mw, mh); renderTo(mx, mw, mh, false);
    S.prevCvs.forEach(function(c){
      var x = c.getContext('2d'), k = Math.max(c.width / mw, c.height / mh), w = mw * k, h = mh * k;
      x.clearRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high';
      x.drawImage(m, (c.width - w) / 2, (c.height - h) / 2, w, h);
    });
  }
  var raf = 0;
  function dirty(){ if (!raf) raf = requestAnimationFrame(function(){ raf = 0; if (!S) return; drawStage(); drawPreviews(); }); }

  function refreshLayers(){
    var box = ov.querySelector('.pie-layers'); box.innerHTML = '';
    S.layers.forEach(function(L, i){
      var b = el('button', 'pie-ly' + (i === S.sel ? ' on' : '')); b.type = 'button'; b.dataset.i = i;
      b.setAttribute('aria-label', 'Picture ' + (i + 1)); b.appendChild(L.thumb); box.appendChild(b);
    });
    var add = el('button', 'pie-ly pie-add', '<span>+</span><small>Add</small>'); add.type = 'button'; add.dataset.add = '';
    add.setAttribute('aria-label', 'Add pictures'); box.appendChild(add);
  }
  function refreshSliders(){
    var L = cur(), sel = ov.querySelector('.pie-sel');
    sel.classList.toggle('off', !L);
    ov.querySelector('[data-pa="tile"]').hidden = S.layers.length < 2;
    ov.querySelector('[data-pa="up"]').hidden = ov.querySelector('[data-pa="down"]').hidden = S.layers.length < 2;
    if (!L) return;
    var sz = ov.querySelector('[data-ps="size"]'), rt = ov.querySelector('[data-ps="rot"]');
    sz.value = Math.round(Math.log2(L.s) * 100); rt.value = Math.round(L.rot * 180 / Math.PI);
    ov.querySelector('[data-po="size"]').textContent = Math.round(L.s * 100) + '%';
    ov.querySelector('[data-po="rot"]').textContent = Math.round(L.rot * 180 / Math.PI) + '°';
  }
  function refreshChips(){
    var ab = ov.querySelector('[data-chips="aspect"]');
    ov.querySelector('[data-sec="aspect"]').hidden = S.aspects.length < 2;
    ab.innerHTML = S.aspects.map(function(a, i){ return '<button type="button" data-i="' + i + '" class="' + (i === S.aspectI ? 'on' : '') + '">' + esc(a[0]) + '</button>'; }).join('');
    ov.querySelector('[data-chips="bg"]').innerHTML = BGS.filter(function(b){ return b[0] !== 'clear' || S.transparent; }).map(function(b){
      var sw = b[0] === 'color' ? '<i style="background:' + S.color + '"></i>' : '';
      return '<button type="button" data-bg="' + b[0] + '" class="' + (b[0] === S.bg ? 'on' : '') + '">' + sw + b[1] + '</button>';
    }).join('');
  }
  function refreshAll(){ refreshLayers(); refreshSliders(); refreshChips(); dirty(); }

  function save(){
    if (!S) return;
    if (!S.layers.length){ finish(null); return; }
    var r = S.r, out = S.out, W, H;
    if (!out){
      // Full: the frame at the pictures' own pixel density (the sharpest one decides), up to 4096 px
      var pxPerFrame = 0;
      S.layers.forEach(function(L){ pxPerFrame = Math.max(pxPerFrame, L.iw / L.s); });
      out = clamp(Math.round(r >= 1 ? pxPerFrame : pxPerFrame / r), 64, 4096);
    }
    if (r >= 1){ W = out; H = Math.round(out / r); } else { H = out; W = Math.round(out * r); }
    var c = document.createElement('canvas'); c.width = Math.max(1, W); c.height = Math.max(1, H);
    var s = S, ctx = c.getContext('2d');
    // drawn at the frame's own scale: positions and sizes are shares of the frame, so they carry over exactly
    renderTo(ctx, c.width, c.height, false);
    var see = S.bg === 'clear', type = see ? 'image/webp' : 'image/jpeg', q = S.quality || (see ? 0.9 : 0.88);
    var btn = ov.querySelector('#pp-imgedit-apply'); btn.disabled = true;
    try {
      c.toBlob(function(b){
        btn.disabled = false;
        if (S !== s) return;
        if (b && see && b.type !== 'image/webp'){ c.toBlob(function(b2){ if (S === s) finish(b2); }, 'image/png'); return; }
        finish(b);
      }, type, q);
    } catch(e){ btn.disabled = false; finish(null); }
  }
  function finish(result){
    if (!S) return;
    var done = S.resolve; S = null;
    ov.classList.remove('open');
    document.documentElement.classList.remove('pie-lock');
    done(result || null);
  }

  function open(sources, opts){
    opts = opts || {};
    if (S) finish(null);
    var pre = presetOf(opts.preset);
    return loadAll(Array.isArray(sources) ? sources : sources ? [sources] : []).then(function(got){
      if (!got.length && sources && (!Array.isArray(sources) || sources.length)) throw new Error('That picture could not be opened.');
      if (!ov) build();
      return new Promise(function(resolve){
        var aspects = opts.aspects || pre.aspects;
        if (opts.aspect){ aspects = [['This area', opts.aspect]].concat(aspects.filter(function(a){ return Math.abs(a[1] - opts.aspect) > 0.01; })); }
        S = { resolve: resolve, layers: [], sel: -1, aspects: aspects, aspectI: 0, previews: opts.previews || pre.previews, guide: opts.guide || pre.guide,
              out: opts.out || pre.out, quality: opts.quality, transparent: !!opts.transparent, bg: opts.bg || 'dark', color: '#203040', r: 1 };
        ov.querySelector('.pie-title').textContent = opts.title || 'Edit picture';
        ov.classList.add('open');
        document.documentElement.classList.add('pie-lock');
        ov.querySelector('.pie-body').scrollTop = 0;
        S.r = ratio(); layout();
        addLayers(got, true);
        if (!got.length) refreshAll();
      });
    });
  }
  function toDataURL(blob){
    return new Promise(function(resolve, reject){
      if (!blob) return resolve('');
      var r = new FileReader(); r.onload = function(){ resolve(r.result); }; r.onerror = function(){ reject(r.error); }; r.readAsDataURL(blob);
    });
  }
  window.PPImageEdit = { open: open, toDataURL: toDataURL, isOpen: function(){ return !!S; } };
})();
