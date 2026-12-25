// ===================== The visualizer in the music player layouts other than Disc (look: pp-layout-viz.css) =====================
// Disc draws its ring on #viz (17-sidebar-resize-visualizer.js). The other layouts used to hide it, because their cover box
// is not Disc's ring box. Here each gets its own canvas, #pl-viz, in the room its cover leaves, fed by the same sound
// analysis (window.__ppVizLevels):
//   Turntable          bars round the record, outside the platter (the tonearm swings over them)
//   Artwork            bars standing out round the cover's edges, wherever the page leaves room; round with Frame > Circle.
//                      Where the cover fills the room (Card fills the room, Fill the screen) they become a row over its foot.
//   Big cover          a row of bars in the gap under the cover (over the cover's foot when there is no gap)
//   Up next            a row over the foot of the cover card (it fills the room)
// Only Bars, Blocks and Pulse (and Off) are drawn here: Wave, Scope and 3D disc need Disc's round cover, so the picker
// hides them in these layouts and a saved one draws as Bars. Round a video (body.pl-vlay) only with Visualizer >
// Show round videos on (off by default).
// Nothing here writes styles on the page per frame: the canvas is placed only when the room changes (checked twice a
// second), and every frame only draws on it.
(function(){
  'use strict';
  var body = document.body, $ = function(id){ return document.getElementById(id); };
  var HIDE = { wave:1, scope:1, disc3d:1 }, N = 32;
  function mode(){ return body.getAttribute('data-lsa-mode') || ''; }
  function layoutOn(){ var m = mode(); return !!m && m !== 'classic' && body.classList.contains('player-layout'); }
  // a layout of its own is on screen: Disc's canvas stays off and this one draws
  function owns(){ return layoutOn() && body.hasAttribute('data-pl-player') && !body.classList.contains('pl-video') && !window.ppLite; }
  function style(s){ return layoutOn() && HIDE[s] ? 'bars' : s; }

  var cv = null, ctx = null, P = null, key = '', dpr = 1;
  function wrap(){
    var vw = $('viz-wrap'); if (!vw) return null;
    if (cv && ctx.dead){ cv.remove(); cv = null; key = ''; }   // the graphics chip went away and stayed away: a plain canvas from here
    if (!cv){ cv = document.createElement('canvas'); cv.id = 'pl-viz'; cv.setAttribute('aria-hidden', 'true'); ctx = (window.PPGL2D && PPGL2D(cv)) || cv.getContext('2d'); }   // drawn by the graphics chip where it can be
    if (cv.parentNode !== vw) vw.insertBefore(cv, vw.firstChild);
    return vw;
  }
  function box(el){
    if (!el) return null;
    var r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1 && getComputedStyle(el).visibility !== 'hidden' ? r : null;
  }
  function hide(){ if (cv && cv.classList.contains('on')){ cv.classList.remove('on'); key = ''; } if (cv) cv.removeAttribute('data-row-top'); P = null; }
  // round a video only with Visualizer > Show round videos (then the captions needn't keep clear of it either)
  function videoOff(){ var L = window.__ppVizLevels && window.__ppVizLevels(); return body.classList.contains('pl-vlay') && !(L && L.video); }

  // ---- where it goes: the room round the cover, between the top bar, the controls and the screen's edges ----
  function place(){
    if (!owns() || videoOff()){ hide(); return; }
    var vw = wrap(); if (!vw) return;
    var W = vw.offsetWidth, H = vw.offsetHeight;
    if (!W || !H || getComputedStyle(vw).display === 'none'){ hide(); return; }
    // the box unscaled (a beat may be scaling it): the scale is about its middle, so the middle holds
    var wr = vw.getBoundingClientRect(), mx = wr.left + wr.width / 2, my = wr.top + wr.height / 2;
    var c = { l:mx - W / 2, t:my - H / 2, r:mx + W / 2, b:my + H / 2 }, wb = c;
    // round a video the bars go round the picture itself, which can be smaller than the cover box (pp-video-layouts.js)
    var pic = body.classList.contains('pl-vlay') && window.PPVideoFit && PPVideoFit.pic && PPVideoFit.pic();
    if (pic && pic.w > 20 && pic.h > 20){ c = { l:pic.x, t:pic.y, r:pic.x + pic.w, b:pic.y + pic.h }; W = pic.w; H = pic.h; }
    var f = { l:0, t:0, r:window.innerWidth, b:window.innerHeight };
    var tb = box($('menu-btn')) || box($('immersive-btn')); f.t = tb ? tb.bottom + 4 : 50;
    // anything on the player page beside the cover bounds the room on that side
    ['pl-next', 'extra-transport', 'controls-col', 'now-playing', 'pl-lq'].forEach(function(id){
      var r = box($(id)); if (!r) return;
      if (r.bottom <= c.t + 2) f.t = Math.max(f.t, r.bottom + 6);
      else if (r.top >= c.b - 2) f.b = Math.min(f.b, r.top - 6);
      else if (r.right <= c.l + 2) f.l = Math.max(f.l, r.right + 6);
      else if (r.left >= c.r - 2) f.r = Math.min(f.r, r.left - 6);
    });
    // Turntable round a video: the bars round the record keep off the picture and the title beside the record
    if (body.classList.contains('pl-vlay') && mode() === 'deck'){
      var vp = window.PPVideoFit && PPVideoFit.picAny && PPVideoFit.picAny(), tt = box($('np-title'));
      var obs = []; if (vp) obs.push({ left:vp.x, top:vp.y, right:vp.x + vp.w, bottom:vp.y + vp.h }); if (tt) obs.push(tt);
      obs.forEach(function(r){
        if (r.bottom <= c.t + 2) f.t = Math.max(f.t, r.bottom + 4);
        else if (r.top >= c.b - 2) f.b = Math.min(f.b, r.top - 4);
        else if (r.right <= c.l + 2) f.l = Math.max(f.l, r.right + 4);
        else if (r.left >= c.r - 2) f.r = Math.min(f.r, r.left - 4);
      });
    }
    f.l = Math.min(f.l, c.l); f.t = Math.min(f.t, c.t); f.r = Math.max(f.r, c.r); f.b = Math.max(f.b, c.b);
    var m = mode(), rad = getComputedStyle(vw).borderTopLeftRadius || '0', kind, R = 0, row = null;
    var round = m === 'deck' || (/%$/.test(rad) && parseFloat(rad) >= 49) || parseFloat(rad) >= Math.min(W, H) / 2 - 1;
    if (m === 'deck'){ kind = 'ring'; R = W * 0.535 + 3; }              // outside the platter's rim (it sits 3.5% past the record)
    else if (round){ kind = 'ring'; R = Math.min(W, H) / 2 + 5; }
    else if (m === 'big' || m === 'next' || pic) kind = 'row';     // round a video: a row in the band kept under it
    else {
      kind = 'rect';
      // no room on any side (the cover fills its room): a row over its foot instead
      if (Math.max(c.t - f.t, f.b - c.b, c.l - f.l, f.r - c.r) < 22) kind = 'row';
    }
    if (kind === 'row'){
      var gap = f.b - c.b, gapUp = c.t - f.t, vid = body.classList.contains('pl-vlay');
      if (gap >= 40){ var h = Math.min(gap - 14, 96); row = { base:c.b + 8 + h, h:h, over:false }; }
      // a video lies on the cover box: the row never goes over it, so with no room under it, it goes above
      else if (vid && gapUp >= 40){ var h2 = Math.min(gapUp - 14, 96); row = { base:c.t - 8, h:h2, over:false }; }
      else if (vid) kind = 'rect';
      else row = { base:c.b - Math.max(8, Math.min(H * 0.03, 16)), h:Math.min(H * 0.22, 92), over:true };
    }
    // only as much of the room as the bars, rings and lines can ever reach (draw() and drawRow()): every dot of the canvas
    // is laid over the page again on each frame, empty or not
    var far;
    if (row){
      f.t = Math.max(f.t, row.base - row.h * 1.25 - 14); f.b = Math.min(f.b, row.base + (row.over ? 12 : row.h * 0.3 + 12));
      f.l = Math.max(f.l, c.l - 4); f.r = Math.min(f.r, c.r + 4);
    } else if (kind === 'ring'){
      far = R + 1.3 * (body.classList.contains('pl-vlay') ? 78 : Math.min(R * 0.34, 78)) + 16;
      var mx2 = c.l + W / 2, my2 = c.t + H / 2;
      f = { l:Math.max(f.l, mx2 - far), t:Math.max(f.t, my2 - far), r:Math.min(f.r, mx2 + far), b:Math.min(f.b, my2 + far) };
    } else {
      far = 1.3 * Math.min(Math.min(W, H) * 0.17, 84) + 18;
      f = { l:Math.max(f.l, c.l - far), t:Math.max(f.t, c.t - far), r:Math.min(f.r, c.r + far), b:Math.min(f.b, c.b + far) };
    }
    // the canvas is that part, placed in the cover box's own coordinates
    var k = [kind, Math.round(f.l - wb.l), Math.round(f.t - wb.t), Math.round(f.r - f.l), Math.round(f.b - f.t), W, H, row && row.over].join(',');
    dpr = Math.min(2, window.devicePixelRatio || 1);
    if (k !== key){
      key = k;
      var s = cv.style;
      s.left = Math.round(f.l - wb.l) + 'px'; s.top = Math.round(f.t - wb.t) + 'px';
      s.width = Math.round(f.r - f.l) + 'px'; s.height = Math.round(f.b - f.t) + 'px';
      cv.width = Math.round(Math.round(f.r - f.l) * dpr); cv.height = Math.round(Math.round(f.b - f.t) * dpr);   // the size on the page times dpr, so the picture is never stretched
      cv.classList.toggle('pv-over', !!(row && row.over));
    }
    cv.classList.add('on');
    // where a row over the cover's foot starts (the captions keep above it: vocal-separator stLayout)
    var rt = row && row.over ? String(Math.round(row.base - row.h)) : '';
    if (cv.getAttribute('data-row-top') !== rt){ if (rt) cv.setAttribute('data-row-top', rt); else cv.removeAttribute('data-row-top'); }
    var ox = Math.round(f.l - c.l), oy = Math.round(f.t - c.t);
    P = { kind:kind, w:Math.round(f.r - f.l), h:Math.round(f.b - f.t),
      x:-ox, y:-oy, cw:W, ch:H, cx:-ox + W / 2, cy:-oy + H / 2, R:R,
      r:Math.min(parseFloat(rad) || 0, Math.min(W, H) / 2), row:row ? { base:row.base - c.t - oy, h:row.h, over:row.over } : null };
  }

  // ---- the color: the player's accent there (Artwork can take it from the cover) ----
  var rgb = [110, 231, 208], rgbAt = 0;
  function accent(now){
    if (now - rgbAt < 1000) return rgb;
    rgbAt = now;
    var vw = $('viz-wrap'); if (!vw) return rgb;
    var v = getComputedStyle(vw).getPropertyValue('--accent').trim(), m;
    if ((m = /^#([0-9a-f]{6})$/i.exec(v))){ var n = parseInt(m[1], 16); rgb = [n >> 16, (n >> 8) & 255, n & 255]; }
    else if ((m = /^#([0-9a-f]{3})$/i.exec(v))) rgb = m[1].split('').map(function(h){ return parseInt(h + h, 16); });
    else if ((m = /rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)/i.exec(v))) rgb = [+m[1], +m[2], +m[3]];
    return rgb;
  }
  function col(lv, a){
    var wh = lv * lv * 0.55;
    return rgba(Math.round(rgb[0] + (255 - rgb[0]) * wh), Math.round(rgb[1] + (255 - rgb[1]) * wh), Math.round(rgb[2] + (255 - rgb[2]) * wh), a);
  }
  function acc(a){ return rgba(rgb[0], rgb[1], rgb[2], a); }
  function rgba(r, g, b, a){ return ctx.gl ? [r, g, b, a] : 'rgba(' + r + ',' + g + ',' + b + ',' + a.toFixed(3) + ')'; }   // numbers save the graphics chip's side reading a text

  // ---- the shape the bars stand on: a point along it (u from 0 to 1, the top middle first) and the way out ----
  // rect: the cover's outline, on a rounder path so the bars fan evenly round the corners; ring: a circle; row: a line
  function shape(){
    var g = 5;
    if (P.kind === 'ring'){
      var R = P.R;
      return { at:function(u){ var a = -Math.PI / 2 + u * Math.PI * 2, x = Math.cos(a), y = Math.sin(a); return [P.cx + x * R, P.cy + y * R, x, y]; },
        path:function(d){ ctx.beginPath(); ctx.arc(P.cx, P.cy, R + d, 0, Math.PI * 2); }, len:Math.PI * 2 * R,
        // round a video the record is small (the picture has the room): longer bars, so they still read; room() keeps them on screen
        L0:body.classList.contains('pl-vlay') ? Math.min(Math.max(R * 0.55, 36), 78) : Math.min(R * 0.34, 78) };
    }
    var ax = P.cw / 2 + g, ay = P.ch / 2 + g, rc = Math.min(Math.max(P.r + g, Math.min(ax, ay) * 0.22), Math.min(ax, ay));
    var sx = ax - rc, sy = ay - rc, q = Math.PI * rc / 2, segs = [2 * sx, q, 2 * sy, q, 2 * sx, q, 2 * sy, q], L = 4 * (sx + sy) + 4 * q;
    return {
      at:function(u){
        var s = ((u * L + sx) % L + L) % L;               // from the top middle, clockwise
        for (var i = 0; i < 8; i++){
          if (s <= segs[i] || i === 7){
            var f = segs[i] ? s / segs[i] : 0;
            if (i === 0) return [P.cx - sx + s, P.cy - ay, 0, -1];
            if (i === 2) return [P.cx + ax, P.cy - sy + s, 1, 0];
            if (i === 4) return [P.cx + sx - s, P.cy + ay, 0, 1];
            if (i === 6) return [P.cx - ax, P.cy + sy - s, -1, 0];
            var cc = [[sx, -sy, -Math.PI / 2], [sx, sy, 0], [-sx, sy, Math.PI / 2], [-sx, -sy, Math.PI]][(i - 1) / 2];
            var t = cc[2] + f * Math.PI / 2, nx = Math.cos(t), ny = Math.sin(t);
            return [P.cx + cc[0] + nx * rc, P.cy + cc[1] + ny * rc, nx, ny];
          }
          s -= segs[i];
        }
      },
      path:function(d){ var x = P.cx - P.cw / 2 - d, y = P.cy - P.ch / 2 - d, w = P.cw + 2 * d, h = P.ch + 2 * d, r = Math.max(0, Math.min(P.r + d, w / 2, h / 2));
        ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h); },
      len:L, L0:Math.min(Math.min(P.cw, P.ch) * 0.17, 84)
    };
  }
  // how far a bar can reach from (x, y) going (nx, ny) before it leaves the room
  function room(x, y, nx, ny){
    var m = 3, a = 1e9, b = 1e9;
    if (nx > 0.001) a = (P.w - m - x) / nx; else if (nx < -0.001) a = (x - m) / -nx;
    if (ny > 0.001) b = (P.h - m - y) / ny; else if (ny < -0.001) b = (y - m) / -ny;
    return Math.max(0, Math.min(a, b));
  }

  // ---- the levels, smoothed here too so they settle when the song stops ----
  var lv = new Float32Array(N), pulse = 0, beatAt = 0, waves = [], spinPh = 0, spinV = 0, lastT = 0, raf = 0;
  function playing(){ var b = $('play-btn'); return !!(b && b.classList.contains('is-playing')); }
  function wanted(){
    if (!P || document.hidden || ppUnder() || !window.__ppVizLevels) return false;
    var L = window.__ppVizLevels(); if (!L || L.style === 'off') return false;
    return !body.classList.contains('pl-vlay') || !!L.video;      // round a video only with Visualizer > Show round videos
  }
  function frame(ts){
    raf = 0;
    if (!wanted()){ if (ctx && cv) ctx.clearRect(0, 0, cv.width, cv.height); return; }
    var now = performance.now();
    window.__ppVizWant = window.__ppVizLayoutWant = now;          // keeps the player's analysis running, at full rate
    var L = window.__ppVizLevels(), on = playing(), dt = lastT ? Math.min(0.1, (ts - lastT) / 1000) : 0.016; lastT = ts;
    var kFall = 1 - Math.exp(-dt / 0.19), mxL = 0;
    for (var k = 0; k < N; k++){
      var t = on && L.bands ? L.bands[k] || 0 : 0;
      lv[k] = t >= lv[k] ? t : lv[k] + (t - lv[k]) * kFall;
      if (lv[k] > mxL) mxL = lv[k];
    }
    pulse = on ? L.pulse || 0 : pulse * Math.exp(-dt / 0.14);
    if (L.beatAt && L.beatAt !== beatAt){ beatAt = L.beatAt; if (on){ waves.push(0.0001); if (waves.length > 4) waves.shift(); spinV += 0.25; } }
    for (var i = waves.length - 1; i >= 0; i--){ waves[i] += dt / 0.7; if (waves[i] >= 1) waves.splice(i, 1); }
    spinV *= Math.exp(-dt * 1.5);
    spinPh = L.spin ? (spinPh + dt * (0.012 + spinV)) % 1 : 0;
    accent(now);
    draw(style(L.style));
    if (on || mxL > 0.004 || waves.length || pulse > 0.01) raf = requestAnimationFrame(frame);
    else lastT = 0;
  }
  function kick(){ if (!raf && wanted()) raf = requestAnimationFrame(frame); }

  function draw(st){
    var w = cv.width, h = cv.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, w, h);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (P.kind === 'row') return drawRow(st);
    var S = shape(), L0 = S.L0, blocks = st === 'blocks';
    var bass = 0, rest = 0;
    for (var k = 0; k < N; k++){ if (k < 9) bass += lv[k] / 9; else rest += lv[k] / (N - 9); }
    if (st === 'pulse'){
      // a band of light round the cover as thick as the bass is loud, rings thrown off by each kick, and a thin
      // line further out that follows everything above the bass
      waves.forEach(function(wv){ ctx.strokeStyle = acc(0.5 * (1 - wv) * (1 - wv)); ctx.lineWidth = 6 * (1 - wv) + 1; S.path(4 + L0 * 1.3 * wv); ctx.stroke(); });
      var th = 2 + Math.pow(bass, 1.6) * L0 * 0.4;
      ctx.strokeStyle = acc(0.1 + bass * 0.18); ctx.lineWidth = th * 2; S.path(4 + th); ctx.stroke();
      ctx.strokeStyle = col(bass, 0.45 + bass * 0.55); ctx.lineWidth = th; S.path(4 + th / 2); ctx.stroke();
      ctx.strokeStyle = rgba(255, 255, 255, 0.12 + rest * 0.6); ctx.lineWidth = 1.2;
      S.path(4 + th + 7 + rest * L0 * 0.35); ctx.stroke();
      return;
    }
    var n = N * 2, gap = S.len / n, bw = Math.max(2, Math.min(gap * 0.46, 7)), seg = L0 / 10;
    if (waves.length){                                            // the outline thrown off by the last kick
      var wv = waves[waves.length - 1];
      ctx.strokeStyle = acc(0.34 * (1 - wv)); ctx.lineWidth = 4 * (1 - wv) + 1; S.path(4 + L0 * (0.15 + 0.85 * wv)); ctx.stroke();
    }
    ctx.lineCap = blocks ? 'butt' : 'round';
    for (var pass = 0; pass < 2; pass++){                         // 0: soft glow behind the loud ones, 1: the bars
      ctx.setLineDash(pass && blocks ? [seg * 0.68, seg * 0.32] : []);
      for (var i = 0; i < n; i++){
        var kk = i < N ? i : n - 1 - i, v = lv[kk];                 // mirrored: bass meets bass at the top, treble at the foot
        if (!pass && v < 0.3) continue;
        var p = S.at(((i + 0.5) / n + spinPh) % 1);
        var len = blocks ? Math.max(1, Math.round(v * 10)) * seg - seg * 0.32 : 2 + v * L0;
        len = Math.min(len, room(p[0], p[1], p[2], p[3]) - bw);
        if (len <= 0.5) continue;
        ctx.strokeStyle = pass ? col(v, 0.35 + v * 0.65) : acc((v - 0.3) * 0.22);
        ctx.lineWidth = pass ? (kk < 9 ? bw * (1.3 - 0.3 * kk / 9) : bw) : bw * 2.4;
        ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(p[0] + p[2] * len, p[1] + p[3] * len); ctx.stroke();
      }
    }
    ctx.setLineDash([]); ctx.lineCap = 'butt';
    ctx.strokeStyle = acc(0.1 + pulse * 0.5); ctx.lineWidth = 1 + pulse * 2; S.path(3); ctx.stroke();
  }
  // a mirrored row (bass in the middle, treble out at the ends), with a faint reflection when it has room under it
  function drawRow(st){
    var R = P.row, base = R.base, maxUp = R.h, span = P.cw * 0.9, x0 = P.cx, n = N * 2, sp = span / n, bw = Math.max(2, Math.min(sp * 0.5, 7));
    var blocks = st === 'blocks', seg = maxUp / 10;
    if (R.over){                                                  // over the cover: a soft shade under the bars so they read
      var gr = ctx.createLinearGradient(0, base - maxUp - 10, 0, base + 8);
      gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,.42)');
      ctx.fillStyle = gr; ctx.fillRect(P.x, base - maxUp - 10, P.cw, maxUp + 18);
    }
    if (st === 'pulse'){
      var bass = 0, rest = 0;
      for (var k = 0; k < N; k++){ if (k < 9) bass += lv[k] / 9; else rest += lv[k] / (N - 9); }
      waves.forEach(function(wv){
        ctx.strokeStyle = acc(0.45 * (1 - wv) * (1 - wv)); ctx.lineWidth = 3 * (1 - wv) + 1;
        var y = base - maxUp * wv; ctx.beginPath(); ctx.moveTo(x0 - span / 2, y); ctx.lineTo(x0 + span / 2, y); ctx.stroke();
      });
      var th = 2 + Math.pow(bass, 1.6) * maxUp * 0.5, g = ctx.createLinearGradient(0, base - th * 1.8, 0, base);
      g.addColorStop(0, acc(0)); g.addColorStop(1, col(bass, 0.4 + bass * 0.5));
      ctx.fillStyle = g; ctx.fillRect(x0 - span / 2, base - th * 1.8, span, th * 1.8);
      ctx.strokeStyle = rgba(255, 255, 255, 0.12 + rest * 0.6); ctx.lineWidth = 1.2;
      var y2 = base - th * 1.8 - 6 - rest * maxUp * 0.3; ctx.beginPath(); ctx.moveTo(x0 - span / 2, y2); ctx.lineTo(x0 + span / 2, y2); ctx.stroke();
      return;
    }
    ctx.strokeStyle = acc(0.12 + pulse * 0.5); ctx.lineWidth = 1 + pulse * 1.5;
    ctx.beginPath(); ctx.moveTo(x0 - span / 2, base + 0.5); ctx.lineTo(x0 + span / 2, base + 0.5); ctx.stroke();
    if (waves.length){                                            // a line rising off the kick
      var wv = waves[waves.length - 1], yy = base - maxUp * (0.1 + 0.9 * wv);
      ctx.strokeStyle = acc(0.3 * (1 - wv)); ctx.lineWidth = 3 * (1 - wv) + 1;
      ctx.beginPath(); ctx.moveTo(x0 - span / 2, yy); ctx.lineTo(x0 + span / 2, yy); ctx.stroke();
    }
    var refl = !R.over && P.h - base > 10;
    for (var pass = refl ? 0 : 1; pass < 2; pass++){              // 0: the reflection, 1: the bars
      ctx.setLineDash(pass && blocks ? [seg * 0.68, seg * 0.32] : []);
      for (var k2 = 0; k2 < N; k2++){
        var v = lv[k2], len = blocks ? Math.max(1, Math.round(v * 10)) * seg - seg * 0.32 : 2 + v * maxUp;
        ctx.strokeStyle = pass ? col(v, 0.4 + v * 0.6) : col(v, 0.06 + v * 0.12);
        ctx.lineWidth = k2 < 9 ? bw * (1.3 - 0.3 * k2 / 9) : bw;
        ctx.beginPath();
        for (var side = -1; side <= 1; side += 2){
          var u = side * (k2 + 0.5) * sp + spinPh * span, x = x0 + (((u + span / 2) % span) + span) % span - span / 2;
          if (pass){ ctx.moveTo(x, base - 1); ctx.lineTo(x, base - 1 - len); }
          else { ctx.moveTo(x, base + 3); ctx.lineTo(x, base + 3 + Math.min(len * 0.3, P.h - base - 4)); }
        }
        ctx.stroke();
      }
    }
    ctx.setLineDash([]);
  }

  // the picker: light the style that is really drawn (Wave, Scope and 3D disc are hidden here by the CSS)
  var lastOwn = null, lastMode = null;
  function repaint(){
    var m = mode() + '|' + layoutOn();
    if (m !== lastMode){ lastMode = m; if (window.__ppVizPaint) try { window.__ppVizPaint(); } catch(e){} }
  }
  function tick(){
    place(); repaint();
    var o = owns(); if (o !== lastOwn){ lastOwn = o; if (!o && ctx && cv) ctx.clearRect(0, 0, cv.width, cv.height); }
    if (!raf && ctx && cv && !wanted()){ ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height); }
    kick();
  }
  window.PPLayoutViz = { owns:owns, style:style, refresh:function(){ key = ''; tick(); } };
  if (window.MutationObserver) new MutationObserver(function(){ setTimeout(tick, 60); })
    .observe(body, { attributes:true, attributeFilter:['data-lsa-mode', 'data-pl-player', 'class', 'data-lsa-art-frame', 'data-lsa-art-room'] });
  window.addEventListener('resize', function(){ setTimeout(tick, 120); });
  window.addEventListener('ppstudio', function(){ setTimeout(tick, 120); });
  document.addEventListener('visibilitychange', kick); window.addEventListener('pppodcover', kick);
  ['play', 'playing'].forEach(function(ev){ document.addEventListener(ev, kick, true); });
  { var pb = $('play-btn'); if (pb && window.MutationObserver) new MutationObserver(kick).observe(pb, { attributes:true, attributeFilter:['class'] }); }
  { var seg = $('viz-style-seg'); if (seg) seg.addEventListener('click', function(){ setTimeout(function(){ kick(); if (window.__ppVizPaint) window.__ppVizPaint(); }, 0); }); }
  setInterval(function(){ if ((body.hasAttribute('data-pl-player') || P) && !ppPodOn()) tick(); }, 500);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', tick); else tick();
})();
