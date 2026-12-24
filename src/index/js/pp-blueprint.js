// ===================== Blueprints: a small drawing of a screen for each layout choice =====================
// Settings > Layout and Layout studio's sheets show every choice as a drawing of the screen with that one choice made
// (and everything else as it is now), so a choice shows what it does instead of only naming it. The part the choice
// changes is drawn in full and the rest is dimmed. The drawings read the same choices as Layout studio
// (window.PPStudio.all), so they always match what the screen will look like.
//
//   PPBlueprint.can(sid)                  whether this screen can be drawn ('aud', 'vid', 'lib', 'pls', 'set')
//   PPBlueprint.draw(sid, v, focus, cls)  the drawing (an <svg>) for the choices v; focus: the option key to bring out
//   PPBlueprint.seg(sid, o, cur, a)       one option as a row of drawn choices; a.wrap: attributes for the row,
//                                          a.btn(value): attributes for each choice's button
// An option the drawings do not know (one added later) comes out as plain text buttons, as before.
(function(){
  'use strict';
  var A = 'var(--accent)', T = 'var(--text)', D = 'var(--text-dim)', L = 'var(--line)', BG = 'var(--bg, #0c0d10)';
  var COV = 'url(#pbp-cov)', CC = '#f07a5a', DEEP = '#3d1c16', SOLID = '#552a23';
  var W = 60, H = 100;
  function esc(v){ return String(v == null ? '' : v).replace(/[&<>"']/g, function(c){ return { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]; }); }
  function n(x){ return Math.round(x * 100) / 100; }

  // the shared paints (one hidden <svg>, so every drawing can use them)
  function defs(){
    if (document.getElementById('pp-bp-defs') || !document.body) return;
    var d = document.createElement('div');
    d.innerHTML = '<svg id="pp-bp-defs" width="0" height="0" aria-hidden="true" focusable="false" style="position:absolute;width:0;height:0;overflow:hidden;pointer-events:none"><defs>' +
      '<linearGradient id="pbp-cov" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffb35c"/><stop offset=".5" stop-color="#ec5f6e"/><stop offset="1" stop-color="#6a4bd0"/></linearGradient>' +
      '<linearGradient id="pbp-tint" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7e3242"/><stop offset="1" stop-color="#241a46"/></linearGradient>' +
      '<linearGradient id="pbp-fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".85"/></linearGradient>' +
      '<linearGradient id="pbp-vid" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2d4766"/><stop offset=".62" stop-color="#d48a62"/><stop offset=".63" stop-color="#2a2f3b"/><stop offset="1" stop-color="#171a22"/></linearGradient>' +
      '<radialGradient id="pbp-glow"><stop offset=".45" stop-color="' + CC + '" stop-opacity=".75"/><stop offset="1" stop-color="' + CC + '" stop-opacity="0"/></radialGradient>' +
      '</defs></svg>';
    document.body.appendChild(d.firstChild);
  }

  // ---------- a drawing being built ----------
  // Each mark has a tag (the part it belongs to); with a focus, marks of other parts are dimmed.
  function Pad(focus){ this.o = []; this.f = focus || null; }
  Pad.prototype.op = function(tag, op){
    var o = op == null ? 1 : op;
    if (!this.f || !tag) return o;
    var tags = String(tag).split(' ');
    return tags.some(function(t){ return this.f.indexOf(t) >= 0; }, this) ? o : o * 0.26;
  };
  Pad.prototype.hit = function(tag){
    if (!this.f || !tag) return false;
    return String(tag).split(' ').some(function(t){ return this.f.indexOf(t) >= 0; }, this);
  };
  // the box round everything of the focused part, so a choice's drawing can be cropped to it
  Pad.prototype.box = function(tag, x, y, w, h){
    if (!this.hit(tag)) return;
    var b = this.bb; if (!b){ this.bb = [x, y, x + w, y + h]; return; }
    b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x + w); b[3] = Math.max(b[3], y + h);
  };
  Pad.prototype.add = function(s, tag, op, extra){
    var o = this.op(tag, op);
    this.o.push(s.replace('/>', (o < 1 ? ' opacity="' + n(o) + '"' : '') + (extra || '') + '/>'));
  };
  Pad.prototype.r = function(x, y, w, h, rx, fill, tag, op, extra){
    if (w <= 0 || h <= 0) return;
    this.box(tag, x, y, w, h);
    this.add('<rect x="' + n(x) + '" y="' + n(y) + '" width="' + n(w) + '" height="' + n(h) + '" rx="' + n(rx || 0) + '" fill="' + fill + '"/>', tag, op, extra);
  };
  Pad.prototype.c = function(cx, cy, r, fill, tag, op, extra){ this.box(tag, cx - r, cy - r, 2 * r, 2 * r); this.add('<circle cx="' + n(cx) + '" cy="' + n(cy) + '" r="' + n(r) + '" fill="' + fill + '"/>', tag, op, extra); };
  Pad.prototype.p = function(d, fill, tag, op, extra){ this.pbox(d, tag); this.add('<path d="' + d + '" fill="' + fill + '"/>', tag, op, extra); };
  Pad.prototype.ln = function(d, stroke, sw, tag, op, extra){ this.pbox(d, tag); this.add('<path d="' + d + '" fill="none" stroke="' + stroke + '" stroke-width="' + n(sw) + '" stroke-linecap="round" stroke-linejoin="round"/>', tag, op, extra); };
  // a path's box, roughly: the points it starts and moves to (absolute commands; relative ones are short)
  Pad.prototype.pbox = function(d, tag){
    if (!this.hit(tag)) return;
    var re = /([MLQA])([^MLQAZHVhvlaqmz]*)/g, m, self = this;
    while ((m = re.exec(d))){
      var nums = m[2].split(/[ ,]+/).filter(Boolean).map(Number);
      if (m[1] === 'A') nums = nums.slice(5);
      for (var i = 0; i + 1 < nums.length; i += 2) self.box(tag, nums[i], nums[i + 1], 0, 0);
    }
  };
  Pad.prototype.svg = function(cls, vb){
    return '<svg class="pbp' + (cls ? ' ' + cls : '') + '" viewBox="' + (vb || '0 0 ' + W + ' ' + H) + '" aria-hidden="true" focusable="false">' + this.o.join('') + '</svg>';
  };
  // a line of text
  Pad.prototype.t = function(x, y, w, h, fill, tag, op){ this.r(x, y, w, h, h / 2, fill || T, tag, op == null ? 1 : op); };

  // a picture in one of the app's shapes
  function shapePath(x, y, w, h, kind){
    var r;
    switch (kind){
      case 'circle': case 'disc': r = Math.min(w, h) / 2;
        return 'M' + n(x + w / 2 - r) + ',' + n(y + h / 2) + 'a' + n(r) + ',' + n(r) + ' 0 1,0 ' + n(2 * r) + ',0a' + n(r) + ',' + n(r) + ' 0 1,0 ' + n(-2 * r) + ',0Z';
      case 'leaf': r = Math.min(w, h) * 0.45;
        return 'M' + n(x) + ',' + n(y + r) + 'A' + n(r) + ',' + n(r) + ' 0 0 1 ' + n(x + r) + ',' + n(y) + 'H' + n(x + w) + 'V' + n(y + h - r) + 'A' + n(r) + ',' + n(r) + ' 0 0 1 ' + n(x + w - r) + ',' + n(y + h) + 'H' + n(x) + 'Z';
      case 'arch': r = w / 2;
        return 'M' + n(x) + ',' + n(y + h) + 'V' + n(y + r) + 'A' + n(r) + ',' + n(r) + ' 0 0 1 ' + n(x + w) + ',' + n(y + r) + 'V' + n(y + h) + 'Z';
      case 'hexagon':
        return 'M' + n(x + w * .25) + ',' + n(y) + 'H' + n(x + w * .75) + 'L' + n(x + w) + ',' + n(y + h / 2) + 'L' + n(x + w * .75) + ',' + n(y + h) + 'H' + n(x + w * .25) + 'L' + n(x) + ',' + n(y + h / 2) + 'Z';
      default:
        r = kind === 'square' || kind === 'sharp' || kind === 'edge' ? 0 : kind === 'squircle' ? Math.min(w, h) * .32 : Math.min(w, h) * .14;
        return 'M' + n(x + r) + ',' + n(y) + 'H' + n(x + w - r) + (r ? 'Q' + n(x + w) + ',' + n(y) + ' ' + n(x + w) + ',' + n(y + r) : '') + 'V' + n(y + h - r) +
          (r ? 'Q' + n(x + w) + ',' + n(y + h) + ' ' + n(x + w - r) + ',' + n(y + h) : '') + 'H' + n(x + r) + (r ? 'Q' + n(x) + ',' + n(y + h) + ' ' + n(x) + ',' + n(y + h - r) : '') +
          'V' + n(y + r) + (r ? 'Q' + n(x) + ',' + n(y) + ' ' + n(x + r) + ',' + n(y) : '') + 'Z';
    }
  }
  function pic(P, x, y, w, h, kind, tag, fill, op){
    P.box(tag, x, y, w, h);
    P.p(shapePath(x, y, w, h, kind), fill || COV, tag, op);
    if (kind === 'disc'){ var r = Math.min(w, h) / 2; P.c(x + w / 2, y + h / 2, r * .14, BG, tag); P.c(x + w / 2, y + h / 2, r * .62, 'none', tag, .5, ' stroke="#000" stroke-opacity=".25" stroke-width="' + n(r * .05) + '"'); }
  }
  // a video's picture (16:9) in the middle of a box, for the music layouts showing a video
  function vidPic(P, x, y, w, h, kind, tag){
    var vw = Math.min(w, h * 16 / 9), vh = vw * 9 / 16, vx = x + (w - vw) / 2, vy = y + (h - vh) / 2;
    P.box(tag, vx, vy, vw, vh);
    P.p(shapePath(vx, vy, vw, vh, kind === 'circle' ? 'round' : kind), 'url(#pbp-vid)', tag);
    P.c(vx + vw * .68, vy + vh * .45, vh * .1, '#ffd38a', tag, .8);
    return { x:vx, y:vy, w:vw, h:vh };
  }
  function chevD(P, x, y, tag){ P.ln('M' + n(x) + ',' + n(y) + 'l1.6,1.6l1.6,-1.6', D, .8, tag); }
  function chevron(P, x, y, tag){ P.ln('M' + n(x + 1.6) + ',' + n(y) + 'l-1.6,1.6l1.6,1.6', D, .8, tag); }
  function dots(P, x, y, tag){ [0, 1.4, 2.8].forEach(function(d){ P.c(x, y + d, .45, D, tag); }); }

  // ---------- the music and video player's controls (shared) ----------
  var BTN = { s:6, m:8, l:10 };
  function seekH(v){ return 3 + (v.times === 'below' ? 2.8 : 0); }
  function drawSeek(P, v, y, ac, wide){
    var x0 = v.sedge === 'edge' ? 0 : 5, x1 = v.sedge === 'edge' ? W : W - 5, th = { thin:.6, thick:2.2 }[v.seek] || 1.2, cy = y + 1.5;
    if (v.times === 'sides'){ P.t(x0 + (x0 ? 0 : 2), cy - .8, 4.5, 1.6, D, 'seek', .9); P.t(x1 - (x0 ? 4.5 : 6.5), cy - .8, 4.5, 1.6, D, 'seek', .9); x0 += x0 ? 6 : 8; x1 -= x0 > 8 ? 6 : 8; }
    var mid = x0 + (x1 - x0) * .38;
    if (v.wave === 'wavy'){
      var d = 'M' + n(x0) + ',' + n(cy), k = 0;
      for (var x = x0; x < mid; x += 2){ d += 'Q' + n(x + 1) + ',' + n(cy + (k++ % 2 ? 1.3 : -1.3)) + ' ' + n(Math.min(x + 2, mid)) + ',' + n(cy); }
      P.ln(d, ac, Math.max(th, .8), 'seek acc');
    } else P.r(x0, cy - th / 2, mid - x0, th, th / 2, ac, 'seek acc');
    P.r(mid, cy - th / 2, x1 - mid, th, th / 2, D, 'seek', .55);
    P.c(mid, cy, Math.max(th, 1.1) * .95, ac, 'seek acc');
    if (v.times === 'below'){ P.t(x0, y + 3.6, 5, 1.5, D, 'seek', .9); P.t(x1 - 5, y + 3.6, 5, 1.5, D, 'seek', .9); }
  }
  function tri(P, cx, cy, s, fill, tag, dir){
    var a = dir < 0 ? -1 : 1;
    P.p('M' + n(cx - s * .45 * a) + ',' + n(cy - s * .55) + 'L' + n(cx + s * .55 * a) + ',' + n(cy) + 'L' + n(cx - s * .45 * a) + ',' + n(cy + s * .55) + 'Z', fill, tag);
  }
  function skip(P, cx, cy, s, dir, tag){ tri(P, cx - s * .2 * dir, cy, s * .7, T, tag, dir); P.r(cx + s * .42 * dir - .35, cy - s * .38, .7, s * .76, 0, T, tag); }
  function btnH(v){ return (BTN[v.btn] || 8) + 2; }
  function drawButtons(P, v, y, ac, tagExtra){
    var s = BTN[v.btn] || 8, cy = y + s / 2 + 1, cx = W / 2, tag = 'btn' + (tagExtra ? ' ' + tagExtra : '');
    var gap = v.spread === 'center' ? s * .9 + 4 : s * .9 + 9, side = v.spread === 'center' ? gap + s * .7 + 3 : 24;
    if (v.tbar === 'bar'){
      P.r(3, cy - s / 2 - 1.2, W - 6, s + 2.4, (s + 2.4) / 2, L, 'btn', .95);
      [cx - gap / 2 - s * .45, cx + gap / 2 + s * .45].forEach(function(x){ P.r(x - .2, cy - s * .3, .4, s * .6, 0, D, 'btn', .6); });
    }
    if (v.play === 'filled') { P.c(cx, cy, s / 2, ac, tag + ' acc'); tri(P, cx + s * .05, cy, s * .42, BG, tag, 1); }
    else if (v.play === 'ring'){ P.c(cx, cy, s / 2 - .4, 'none', tag + ' acc', 1, ' stroke="' + ac + '" stroke-width=".8"'); tri(P, cx + s * .05, cy, s * .4, T, tag, 1); }
    else tri(P, cx + s * .05, cy, s * .6, T, tag, 1);
    skip(P, cx - gap, cy, s * .55, -1, tag); skip(P, cx + gap, cy, s * .55, 1, tag);
    // shuffle and repeat, small, at the sides
    P.r(cx - side - 1.4, cy - .5, 2.8, 1, .5, D, tag, .8); P.r(cx + side - 1.4, cy - .5, 2.8, 1, .5, D, tag, .8);
  }
  function pills(P, x0, x1, y, kind, tag, spreadOut){
    var w = kind === 'icon' ? 3 : kind === 'name' ? 7 : 8.5, nb = Math.max(1, Math.min(4, Math.floor((x1 - x0 + 1.5) / (w + 1.5))));
    var gap = spreadOut ? (x1 - x0 - nb * w) / Math.max(1, nb - 1) : 1.5;
    for (var i = 0; i < nb; i++){
      var x = x0 + i * (w + gap);
      P.r(x, y, w, 3, 1.5, 'none', tag, 1, ' stroke="' + L + '" stroke-width=".5"');
      if (kind !== 'name') P.r(x + .8, y + .8, 1.4, 1.4, .4, D, tag);
      if (kind !== 'icon') P.r(x + (kind === 'name' ? 1.2 : 2.8), y + 1.1, w - (kind === 'name' ? 2.4 : 4), .8, .4, D, tag, .8);
    }
  }
  function volBar(P, x0, x1, y, tag){
    P.r(x0, y + 1, 1.5, 1.2, .3, D, tag);
    P.r(x0 + 2.5, y + 1.25, x1 - x0 - 2.5, .7, .35, D, tag, .5);
    P.r(x0 + 2.5, y + 1.25, (x1 - x0 - 2.5) * .6, .7, .35, T, tag, .9);
    P.c(x0 + 2.5 + (x1 - x0 - 2.5) * .6, y + 1.6, .9, T, tag);
  }
  // the rows under the play buttons (and the tools above the seek bar): returns { above, below } builders and heights
  function footRows(v, video){
    var tools = v.tools || 'show', vol = v.vol || 'inline', kind = video ? 'auto' : (v.tname || 'auto');
    var above = [], below = [];
    var toolsRow = function(P, y, spreadOut, x1){ pills(P, 5, x1 || W - 5, y, kind, 'tools', spreadOut); };
    if (tools !== 'off' && !video && v.tpos === 'above'){
      above.push({ h:4.5, draw:function(P, y){ toolsRow(P, y, true); } });
      if (vol !== 'off') below.push({ h:4, draw:function(P, y){ volBar(P, 5, W - 5, y, 'vol'); } });
    } else if (tools === 'show' && vol === 'inline'){
      below.push({ h:4.5, draw:function(P, y){ toolsRow(P, y, false, 33); volBar(P, 36, W - 5, y, 'vol'); } });
    } else {
      if (tools !== 'off') below.push({ h:4.5, draw:function(P, y){ toolsRow(P, y, tools === 'center'); } });
      if (vol !== 'off') below.push({ h:4, draw:function(P, y){ volBar(P, 5, W - 5, y, 'vol'); } });
    }
    if (!video && v.lq === 'row') below.push({ h:4.5, draw:function(P, y){
      [[5, 'lq'], [W - 15, 'lq']].forEach(function(b){ P.r(b[0], y + .5, 10, 3, 1.5, L, b[1]); P.r(b[0] + 1.5, y + 1.6, 7, .8, .4, T, b[1], .8); });
    } });
    return { above:above, below:below };
  }
  // the controls, stacked up from the bottom: returns their top
  // the music player's rows in the order set in Arrange (Order of the rows), when that is not the usual one
  var ROWS = ['now-playing', 'pw-player-zone', 'seek-row', 'transport', 'extra-transport', 'controls-footer'];
  function rowOrder(){
    try {
      var A = window.PPWidgets && window.PPWidgets.arrange, l = A && A.list('rows');
      if (!l || !l.length) return null;
      var usual = l.every(function(x, i){ return x.shown && x.key === ROWS[i]; });
      return usual ? null : l;
    } catch(e){ return null; }
  }
  function controls(P, v, ac, bottom, opt){
    opt = opt || {};
    var F = footRows(v, opt.video), rows = [], order = opt.video ? null : rowOrder();
    var seekRow = { h:seekH(v) + 1, draw:function(P, y){ drawSeek(P, v, y, ac); } }, btnRow = { h:btnH(v) + 1, draw:function(P, y){ drawButtons(P, v, y, ac); } };
    if (order){
      order.forEach(function(x){
        if (!x.shown) return;
        if (x.key === 'now-playing' && opt.title) rows.push(opt.title);
        else if (x.key === 'seek-row') rows.push(seekRow);
        else if (x.key === 'transport') rows.push(btnRow);
        else if (x.key === 'extra-transport' && v.tools !== 'off') rows.push({ h:4.5, draw:function(P, y){ pills(P, 5, W - 5, y, v.tname || 'auto', 'tools', v.tools === 'center'); } });
        else if (x.key === 'controls-footer' && v.vol !== 'off') rows.push({ h:4, draw:function(P, y){ volBar(P, 5, W - 5, y, 'vol'); } });
      });
      if (v.lq === 'row') rows.push(F.below[F.below.length - 1]);
    } else {
      if (opt.title) rows.push(opt.title);
      F.above.forEach(function(r){ rows.push(r); });
      rows.push(seekRow); rows.push(btnRow);
      F.below.forEach(function(r){ rows.push(r); });
    }
    var hTot = rows.reduce(function(a, r){ return a + r.h; }, 0), top = bottom - hTot;
    if (opt.measure) return top;
    var y = top; rows.forEach(function(r){ r.draw(P, y); y += r.h; });
    return top;
  }
  function stackH(v, opt){ return 100 - controls(null, v, A, 100, Object.assign({ measure:true }, opt || {})); }
  function titleRow(v, big, tag){
    var th = big ? 3.4 : 2.6;
    return { h:th + 5, draw:function(P, y){
      var w1 = big ? 34 : 28, w2 = big ? 18 : 16, c = v.talign === 'center';
      P.t(c ? (W - w1) / 2 : 5, y + .5, w1, th, T, tag || 'title');
      P.t(c ? (W - w2) / 2 : 5, y + th + 1.6, w2, 1.8, D, tag || 'title', .9);
    } };
  }
  function topBar(P, tag){ chevron(P, 3, 3.2, tag || 'top'); dots(P, W - 3.5, 3.4, tag || 'top'); }

  // ---------- the music player ----------
  function layOf(id){ return ((window.PPLayouts && window.PPLayouts.list) || []).find(function(l){ return l.id === id; }) || null; }
  function audCover(P, v, top, bottom){
    if (v.cover === 'off') return;
    var avail = bottom - top, f = { s:.45, m:.6, l:.78, xl:1 }[v.cover] || .78, d = Math.min(W * f, avail - 2), shape = v.shape || 'disc';
    var x = (W - d) / 2, y = v.cover === 'xl' ? top : top + (avail - d) / 2;
    if (v.cover === 'xl'){ d = Math.min(W, avail); x = (W - d) / 2; }
    if (shape === 'disc' && (v.mode || 'classic') === 'classic'){
      // the visualizer round the disc
      var cx = x + d / 2, cy = y + d / 2, r = d / 2 + 1, bars = 28, s = '';
      for (var i = 0; i < bars; i++){
        var a = i / bars * Math.PI * 2, len = 1.2 + ((i * 7) % 5) * .45;
        s += 'M' + n(cx + Math.cos(a) * r) + ',' + n(cy + Math.sin(a) * r) + 'L' + n(cx + Math.cos(a) * (r + len)) + ',' + n(cy + Math.sin(a) * (r + len));
      }
      P.ln(s, A, .7, 'cover viz', .7);
      d -= 1; x += .5; y += .5;
    }
    pic(P, x, y, d, d, shape, 'cover');
  }
  function audPanel(P, v, top){
    var p = v.panel;
    if (p === 'fade') P.r(0, top - 8, W, H - top + 8, 0, 'url(#pbp-fade)', 'panel');
    else if (p === 'card') P.r(2, top - 2.5, W - 4, H - top + 1, 4, L, 'panel', .95);
    else if (p === 'glass') P.r(2, top - 2.5, W - 4, H - top + 1, 4, '#fff', 'panel', .09, ' stroke="#fff" stroke-opacity=".3" stroke-width=".5"');
  }
  function drawAud(v, focus){
    var P = new Pad(focus), mode = v.mode || 'classic', lay = layOf(mode), base = lay ? (lay.base || lay.id) : 'classic';
    if (lay && lay.fixed) Object.keys(lay.fixed).forEach(function(k){ v[k] = lay.fixed[k]; });
    if (focus && focus.indexOf('side') >= 0) return drawSide(v, P);
    if (base === 'art') return drawArt(v, P, lay);
    if (base === 'deck') return drawDeck(v, P);
    if (base === 'mine' && window.PPCanvas) return window.PPCanvas.paint(P, CANVAS);
    // Disc: the app's own look
    P.r(0, 0, W, H, 0, BG, 'bg');
    topBar(P);
    if (v.title === 'bar'){ P.t(10, 2.6, 24, 2.2, T, 'title'); P.t(10, 5.9, 15, 1.4, D, 'title', .9); }
    var opt = { title:v.title === 'flow' ? titleRow(v, false) : null }, top = 100 - stackH(v, opt) - 2;
    audPanel(P, v, top);
    audCover(P, v, 10, top - 2);
    controls(P, v, A, 98, opt);
    return P;
  }
  // Artwork, Big cover and Up next
  function drawArt(v, P, lay){
    var mode = lay.id, ac = v['art-accent'] === 'cover' ? CC : A, room = v['art-room'] || 'group';
    // the backdrop
    var bgv = mode === 'big' ? ({ deep:DEEP, dark:'#050506' }[v['big-shade']] || BG) : null;
    if (bgv) P.r(0, 0, W, H, 0, bgv, 'bg');
    else {
      var b = v['art-bg'] || 'app';
      if (b === 'blur'){ P.r(0, 0, W, H, 0, COV, 'bg'); P.r(0, 0, W, H, 0, '#000', 'bg', .5); }
      else if (b === 'tint') P.r(0, 0, W, H, 0, 'url(#pbp-tint)', 'bg');
      else if (b === 'solid') P.r(0, 0, W, H, 0, SOLID, 'bg');
      else P.r(0, 0, W, H, 0, BG, 'bg');
    }
    var opt = { title:titleRow(v, true) }, sh = stackH(v, opt), top = 10;
    if (mode === 'next'){
      // what plays next, on top
      var nn = +(v['next-n'] || 2);
      for (var i = 0; i < nn; i++){ var yy = 10 + i * 7; pic(P, 4, yy, 5, 5, 'round', 'list'); P.t(11, yy + .8, 22, 1.6, T, 'list'); P.t(11, yy + 3.2, 13, 1.2, D, 'list', .9); }
      top = 10 + nn * 7 + 1;
    }
    var bottomAt = 98, ctop = bottomAt - sh;
    // the cover
    var sizeF = { l:.82, m:.64 }[v['art-size']] || 1, frame = v['art-frame'] || 'round';
    var area = { x:4, y:top, w:W - 8, h:ctop - top - 3 };
    var full = room === 'screen';
    if (room === 'fill' || mode === 'next'){ area = { x:mode === 'next' ? 0 : 3, y:top, w:mode === 'next' ? W : W - 6, h:ctop - top - 3 }; }
    var d = Math.min(area.w, area.h) * sizeF;
    if (frame === 'edge' && sizeF === 1 && !full){ d = Math.min(W, area.h); area.x = 0; area.w = W; }
    var cx, cy;
    if (full){
      P.r(0, 0, W, H, 0, v.__video ? 'url(#pbp-vid)' : COV, 'cover');
      P.r(0, ctop - 12, W, H - ctop + 12, 0, 'url(#pbp-fade)', 'cover');
    } else {
      if (room === 'group'){
        var tot = d + 3 + sh, y0 = 10 + Math.max(0, (88 - tot) / 2);
        cx = W / 2; cy = y0 + d / 2; ctop = y0 + d + 3; bottomAt = ctop + sh;
      } else if (room === 'top'){ cx = W / 2; cy = top + d / 2; }
      else { cx = W / 2; cy = area.y + area.h / 2; }
      if (room === 'square'){ var cs = Math.min(area.w, area.h); P.r(cx - cs / 2, cy - cs / 2, cs, cs, 3, '#fff', 'cover', .07); d = Math.min(d, cs - 6); }
      if (room === 'fill' || mode === 'next'){
        var card = mode === 'next' && v['next-card'] === 'blur';
        if (card){ P.r(area.x, area.y, area.w, area.h, 0, COV, 'cover', .55); P.r(area.x, area.y, area.w, area.h, 0, '#000', 'cover', .45); }
        else if (mode !== 'next') P.r(area.x, area.y, area.w, area.h, 3, '#fff', 'cover', .07);
        if (mode === 'next') d = Math.min(area.w, area.h);
      }
      var x = cx - d / 2, y = cy - d / 2, glow = v['art-glow'] || 'soft', round = frame === 'circle' ? 'circle' : frame === 'round' ? 'round' : 'square';
      if (glow !== 'off' && mode === 'art'){
        P.add('<ellipse cx="' + n(cx) + '" cy="' + n(cy) + '" rx="' + n(d * .78) + '" ry="' + n(d * .78) + '" fill="url(#pbp-glow)"/>', 'cover', glow === 'beat' ? .95 : .6, glow === 'beat' ? ' class="pbp-beat"' : '');
        if (glow === 'beat'){ [3, 5.5].forEach(function(e, i){ P.p(shapePath(x - e, y - e, d + 2 * e, d + 2 * e, round === 'circle' ? 'circle' : 'round'), 'none', 'cover', i ? .35 : .7, ' stroke="' + CC + '" stroke-width=".6"'); }); }
      }
      if (frame === 'mat'){ P.r(x - 2.2, y - 2.2, d + 4.4, d + 4.4, .6, '#eee6da', 'cover'); }
      P.o.push(v['art-motion'] === 'breathe' ? '<g class="pbp-breathe" style="transform-origin:' + n(cx) + 'px ' + n(cy) + 'px">' : '<g>');
      if (v.__video) vidPic(P, mode === 'next' || frame === 'edge' ? 0 : x, y, mode === 'next' || frame === 'edge' ? W : d, d, round, 'cover');
      else pic(P, x, y, d, d, round, 'cover');
      P.o.push('</g>');
      if (v['art-motion'] === 'breathe'){ var e2 = d / 2 + 2.2; [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function(q){ P.ln('M' + n(cx + q[0] * e2) + ',' + n(cy + q[1] * (e2 - 1.6)) + 'v' + n(q[1] * 1.6) + 'h' + n(-q[0] * 1.6), CC, .6, 'cover'); }); }
    }
    topBar(P);
    if (v['art-dock'] === 'glass') P.r(2, ctop - 2.5, W - 4, bottomAt - ctop + 3.5, 4, '#fff', 'panel', .1, ' stroke="#fff" stroke-opacity=".28" stroke-width=".5"');
    controls(P, v, ac, bottomAt, opt);
    return P;
  }
  // Sideways (landscape): which side the cover goes
  function drawSide(v, P){
    var y0 = 28, h = 44, left = v['art-side'] !== 'right', cs = h - 8, cx0 = left ? 4 : W - 4 - cs, tx = left ? cs + 8 : 4, tw = W - cs - 12;
    P.r(0, y0, W, h, 3, BG, 'bg', 1, ' stroke="' + L + '" stroke-width=".6"');
    pic(P, cx0, y0 + 4, cs, cs, 'round', 'side');
    P.t(tx, y0 + 6, tw * .8, 2.4, T, 'side'); P.t(tx, y0 + 10, tw * .5, 1.5, D, 'side');
    P.r(tx, y0 + 18, tw, .9, .45, A, 'side');
    var cx = tx + tw / 2; tri(P, cx + .3, y0 + 25, 3.4, T, 'side', 1); skip(P, cx - 7, y0 + 25, 2.4, -1, 'side'); skip(P, cx + 7, y0 + 25, 2.4, 1, 'side');
    pills(P, tx, tx + tw, y0 + 32, 'icon', 'side');
    return P;
  }
  // Turntable
  function drawDeck(v, P){
    var bg = { grey:'#2a2b30', dark:'#060607', cover:SOLID }[v['deck-bg']] || BG;
    P.r(0, 0, W, H, 0, bg, 'bg');
    topBar(P);
    var opt = { title:titleRow(v, true) }, sh = stackH(v, opt), top = 98 - sh, area = top - 12;
    var r = Math.min(W * .42, area * .46), cx = W / 2 - (v['deck-arm'] === 'off' ? 0 : 2), cy = 10 + area / 2;
    if (v.__video){ var vp = vidPic(P, 4, 11, W - 8, area * .5, 'round', 'cover'); r = Math.min(W * .3, (area - vp.h - 4) * .46); cy = vp.y + vp.h + 3 + r; }
    var spin = v['deck-spin'] !== 'still';
    P.o.push(spin ? '<g class="pbp-spin" style="transform-origin:' + n(cx) + 'px ' + n(cy) + 'px">' : '<g>');
    P.c(cx, cy, r, '#101012', 'cover rec', 1, ' stroke="#3a3a40" stroke-width=".5"');
    [.92, .8, .68].forEach(function(f){ P.c(cx, cy, r * f, 'none', 'cover rec', .9, ' stroke="#2a2a30" stroke-width=".35"'); });
    var lr = r * ({ l:.55, s:.24 }[v['deck-label']] || .36);
    if (v['deck-art'] === 'plain'){ P.c(cx, cy, lr, '#e1d4bd', 'cover label'); P.r(cx - lr * .5, cy - lr * .35, lr, lr * .16, .3, '#8a7a62', 'cover label'); }
    else pic(P, cx - lr, cy - lr, lr * 2, lr * 2, 'circle', 'cover label');
    P.c(cx, cy, .7, '#999', 'cover');
    P.o.push('</g>');
    if (spin) P.ln('M' + n(cx - r - 1.6) + ',' + n(cy + 3) + 'A' + n(r + 1.6) + ',' + n(r + 1.6) + ' 0 0 1 ' + n(cx - r * .55) + ',' + n(cy - r - 1.1), A, .6, 'cover spin', .9);
    if (v['deck-arm'] !== 'off'){
      var px = cx + r + 3.4, py = cy - r + 2, ang = v['deck-trace'] === 'fixed' ? .96 : .7, nx = cx + r * ang * .7, ny = cy + r * ang * .55;
      P.c(px, py, 1.6, '#8b8f99', 'cover arm');
      P.ln('M' + n(px) + ',' + n(py) + 'L' + n(px + .5) + ',' + n(ny - 4) + 'L' + n(nx) + ',' + n(ny), '#c9ccd4', .9, 'cover arm');
      P.r(nx - 1.4, ny - .8, 2.8, 1.6, .4, '#c9ccd4', 'cover arm');
      if (v['deck-trace'] !== 'fixed') P.ln('M' + n(nx - 1) + ',' + n(ny + 2.4) + 'l-3,-1.6m0,0l1.4,-.2m-1.4,.2l.6,1.2', A, .5, 'cover trace');
    }
    controls(P, v, A, 98, opt);
    return P;
  }

  // ---------- the video player ----------
  function drawVid(v, focus){
    // the video in the music player's layout (every layout but Disc): the picture takes the cover's place
    if (v.__k === 'vlay' && v.vlay !== 'full'){
      var a = all('aud');
      if (a && a.mode && a.mode !== 'classic'){ a.__video = true; a.__k = ''; return drawAud(a, ['cover']); }
    }
    var P = new Pad(focus);
    P.r(0, 0, W, H, 0, 'url(#pbp-vid)', 'pic');
    P.c(W * .68, 46, 5, '#ffd38a', 'pic', .8);
    P.p('M0,64L14,52L24,60L36,48L50,58L60,52V100H0Z', '#20242e', 'pic', .9);
    var vt = v.vtools || 'above', opt = { video:true };
    if (vt === 'above') opt.title = { h:5, draw:function(P, y){ pills(P, 5, W - 5, y, 'auto', 'vtools', false); } };
    var top = 98 - stackH(v, opt), bg = v.bg || 'fade';
    if (bg === 'fade') P.r(0, top - 10, W, H - top + 10, 0, 'url(#pbp-fade)', 'panel');
    else if (bg === 'bar') P.r(0, top - 2.5, W, H - top + 2.5, 0, '#0b0c10', 'panel', .93);
    else if (bg === 'glass') P.r(2, top - 2.5, W - 4, H - top + 1, 4, '#fff', 'panel', .14, ' stroke="#fff" stroke-opacity=".35" stroke-width=".5"');
    topBar(P, 'top');
    if (v.title !== 'off'){ P.t(10, 2.7, 26, 2.2, T, 'top title'); }
    if (vt === 'top') pills(P, 5, W - 5, 11, 'auto', 'vtools', false);
    controls(P, v, A, 98, opt);
    return P;
  }

  // ---------- the Library list ----------
  function drawLib(v, focus){
    var P = new Pad(focus);
    P.r(0, 0, W, H, 0, BG, 'bg');
    P.t(4, 3, 18, 3, T, 'head'); P.r(W - 9, 2.6, 5, 3.6, 1.8, L, 'head');
    var y = 10;
    if (v.top === 'slim'){ [0, 1, 2].forEach(function(i){ P.r(W - 6 - i * 6, y, 4, 4, 1.2, L, 'top'); P.r(W - 4.8 - i * 6, y + 1.5, 1.6, 1, .4, T, 'top', .8); }); y += 7; }
    else {
      [[4, 9], [15, 9], [26, 11]].forEach(function(c){ P.r(c[0], y, c[1], 4, 2, L, 'top'); P.r(c[0] + 1.5, y + 1.5, c[1] - 3, 1, .5, T, 'top', .8); });
      y += 6; [[4, 8, A], [14, 9, D], [25, 7, D], [34, 10, D]].forEach(function(c){ P.r(c[0], y, c[1], 3, 1.5, 'none', 'top', 1, ' stroke="' + c[2] + '" stroke-width=".5"'); });
      y += 6;
    }
    listRows(P, v, y, { shape:v.tshape || 'round', thumb:v.thumb || 'm', view:v.view || 'rows', sub:v.sub || 'all', num:v.num !== 'off', acts:v.acts || 'show', div:v.div === 'lines', hl:v.hl || 'soft' });
    return P;
  }
  // rows of songs (the Library, an open playlist); returns nothing, draws until the screen ends
  function listRows(P, v, y, o){
    var view = o.view;
    if (o.tag){ var P0 = P; P = Object.create(P0); ['r', 'c', 'p', 'ln', 't', 'box'].forEach(function(m){ P[m] = function(){ var a = [].slice.call(arguments), ti = { r:6, c:4, p:2, ln:3, t:5, box:0 }[m]; a[ti] = o.tag + ' ' + (a[ti] || ''); return P0[m].apply(P0, a); }; }); }
    if (view === 'grid2' || view === 'grid3'){
      var cols = view === 'grid2' ? 2 : 3, gap = 3, tw = (W - 8 - gap * (cols - 1)) / cols, i = 0;
      while (y < H - 4){
        for (var c = 0; c < cols; c++){
          var x = 4 + c * (tw + gap), playing = i === 1;
          pic(P, x, y, tw, tw, o.shape, 'thumb', playing && o.hl === 'bold' ? A : COV, playing ? 1 : .85);
          if (playing && o.hl !== 'bold') P.p(shapePath(x - .6, y - .6, tw + 1.2, tw + 1.2, o.shape), 'none', 'hl', 1, ' stroke="' + A + '" stroke-width=".7"');
          P.t(x, y + tw + 1.5, tw * .8, 1.6, playing && o.hl === 'bold' ? A : T, 'list');
          if (o.sub !== 'off') P.t(x, y + tw + 4, tw * .5, 1.2, D, 'sub', .9);
          i++;
        }
        y += tw + (o.sub !== 'off' ? 8 : 5.5);
      }
      return;
    }
    var compact = view === 'compact', cards = view === 'cards';
    var ts = o.thumb === 'off' ? 0 : ({ s:5, m:7, l:10 }[o.thumb] || 7) * (compact ? .8 : 1);
    var texth = 2 + (o.sub !== 'off' ? 3 : 0), rowH = Math.max(ts, texth) + (compact ? 2 : 3.6) + (cards ? 2.4 : 0), k = 0;
    while (y + rowH < H + rowH * .6){
      var playing = k === 1, x = cards ? 5 : 3, cyy = y + rowH / 2;
      if (cards) P.r(2, y + .6, W - 4, rowH - 1.2, 2.4, L, 'list', .9);
      if (playing && o.hl === 'soft') P.r(cards ? 2 : 0, y + (cards ? .6 : 0), cards ? W - 4 : W, rowH - (cards ? 1.2 : 0), cards ? 2.4 : 0, A, 'hl', .16);
      if (playing && o.hl === 'bar') P.r(cards ? 2.6 : .6, y + 1.5, 1.1, rowH - 3, .5, A, 'hl');
      if (o.num){ P.t(x, cyy - .7, 2.4, 1.4, D, 'num'); x += 4; }
      if (ts){ pic(P, x, cyy - ts / 2, ts, ts, o.shape, 'thumb'); x += ts + 2.5; }
      var bold = playing && o.hl === 'bold';
      P.t(x, cyy - texth / 2, 22 - (o.acts !== 'off' ? 0 : -6), bold ? 2.2 : 1.8, bold ? A : T, bold ? 'list hl' : 'list');
      if (o.sub === 'all'){ P.t(x, cyy - texth / 2 + 3.2, 12, 1.3, D, 'sub', .9); P.t(x + 14, cyy - texth / 2 + 3.2, 6, 1.3, D, 'sub', .6); }
      else if (o.sub === 'artist') P.t(x, cyy - texth / 2 + 3.2, 12, 1.3, D, 'sub', .9);
      if (o.acts === 'show' || (o.acts === 'tap' && k === 2)){ P.r(W - (cards ? 12 : 10), cyy - 1.3, 2.6, 2.6, .7, 'none', 'acts', 1, ' stroke="' + D + '" stroke-width=".5"'); P.r(W - (cards ? 8 : 6), cyy - 1.3, 2.6, 2.6, .7, 'none', 'acts', 1, ' stroke="' + D + '" stroke-width=".5"'); }
      if (o.acts === 'tap' && k === 2) P.c(W - 3, cyy + 2.2, 1, A, 'acts', .7);
      if (o.div && !cards) P.r(3, y + rowH - .2, W - 6, .35, 0, D, 'div', .55);
      y += rowH; k++;
    }
  }

  // ---------- the Playlists page ----------
  function drawPls(v, focus){
    var P = new Pad(focus);
    P.r(0, 0, W, H, 0, BG, 'bg');
    var open = v.__k === 'head' || v.__k === 'trk' || v.__k === 'cshape';
    if (open){
      topBar(P, 'top');
      var y;
      if (v.head === 'hero'){ var cs = 30; pic(P, (W - cs) / 2, 9, cs, cs, v.pshape || 'round', 'head'); P.t((W - 26) / 2, 42, 26, 2.6, T, 'head'); P.t((W - 14) / 2, 46, 14, 1.4, D, 'head'); y = 51; }
      else { pic(P, 4, 9, 16, 16, v.pshape || 'round', 'head'); P.t(23, 12, 26, 2.6, T, 'head'); P.t(23, 16.5, 16, 1.4, D, 'head'); P.r(23, 20, 10, 3.4, 1.7, A, 'head'); y = 29; }
      var trk = v.trk || 'normal';
      listRows(P, v, y, { shape:v.cshape || 'round', thumb:trk === 'compact' ? 's' : trk === 'big' ? 'l' : 'm', view:trk === 'compact' ? 'compact' : 'rows', sub:'artist', num:false, acts:'off', div:false, hl:'soft', tag:'trk' });
      return P;
    }
    P.t(4, 3, 20, 3, T, 'head'); P.r(W - 9, 2.6, 5, 3.6, 1.8, L, 'head');
    var y2 = 10, view = v.view || 'list', wide = v.shape !== 'square', shape = v.pshape || 'round';
    var meta = function(x, yy, w){ var dy = 0; if (v.counts !== 'off'){ P.r(x, yy, 1.2, 1.2, .3, A, 'counts', .8); P.t(x + 2, yy, w * .3, 1.2, D, 'counts'); P.r(x + 3 + w * .3, yy, 1.2, 1.2, .3, A, 'counts', .8); P.t(x + 5 + w * .3, yy, w * .25, 1.2, D, 'counts'); dy = 2.4; } if (v.dur !== 'off') P.t(x, yy + dy, w * .35, 1.2, D, 'dur', .8); };
    if (view === 'grid2' || view === 'grid3'){
      var cols = view === 'grid2' ? 2 : 3, gap = 3, tw = (W - 8 - gap * (cols - 1)) / cols, th = wide ? tw * 9 / 16 : tw;
      while (y2 < H - 4){
        for (var c = 0; c < cols; c++){ var x = 4 + c * (tw + gap); pic(P, x, y2, tw, th, shape, 'cover'); P.t(x, y2 + th + 1.4, tw * .75, 1.6, T, 'list'); meta(x, y2 + th + 4, tw); }
        y2 += th + 4 + (v.counts !== 'off' ? 2.4 : 0) + (v.dur !== 'off' ? 2.4 : 0) + 2.5;
      }
      return P;
    }
    var ch = ({ s:6, m:9, l:12 }[v.cover] || 9) * (view === 'compact' ? .75 : 1), cw = wide ? ch * 16 / 9 : ch, cards = view === 'cards';
    var rowH = ch + (view === 'compact' ? 2.5 : 4) + (cards ? 2 : 0);
    while (y2 < H){
      if (cards) P.r(2, y2 + .5, W - 4, rowH - 1, 2.4, L, 'list', .9);
      var xx = cards ? 4.5 : 3, cy = y2 + rowH / 2;
      pic(P, xx, cy - ch / 2, cw, ch, shape, 'cover');
      var tx = xx + cw + 2.5, tw2 = W - tx - 4;
      P.t(tx, cy - (view === 'compact' ? 1 : 3), tw2 * .8, 1.8, T, 'list');
      if (view !== 'compact') meta(tx, cy + .4, tw2);
      y2 += rowH;
    }
    return P;
  }

  // ---------- Settings ----------
  function chevR(P, x, y, tag){ P.ln('M' + n(x) + ',' + n(y) + 'l1.6,1.6l-1.6,1.6', D, .8, tag); }
  function drawSet(v, focus){
    var P = new Pad(focus), list = v.nav === 'list' || v.__k === 'fold' || v.__k === 'jump';
    P.r(0, 0, W, H, 0, BG, 'bg');
    P.t(4, 3, 20, 3, T, 'head');
    var y = 10;
    if (!list && focus && focus.indexOf('nav') >= 0){
      // a menu, one group at a time
      for (var m = 0; m < 8; m++){ P.r(3, y, W - 6, 8, 2, L, 'nav', .9); P.r(5, y + 2, 4, 4, 1.2, A, 'nav', .8); P.t(12, y + 3.2, 22, 1.8, T, 'nav'); chevR(P, W - 7, y + 2.4, 'nav'); y += 10; }
      return P;
    }
    if (list && v.jump === 'on'){ [[3, 10, A], [14, 9, D], [24, 11, D], [36, 9, D], [46, 11, D]].forEach(function(c){ P.r(c[0], y, c[1], 3.4, 1.7, 'none', 'jump', 1, ' stroke="' + c[2] + '" stroke-width=".55"'); P.r(c[0] + 1.6, y + 1.3, c[1] - 3.2, .8, .4, c[2] === A ? A : T, 'jump', .8); }); y += 6; }
    if (!list){ chevron(P, 3, 10.2, 'nav'); y += 4.5; }
    var style = v.style || 'cards', dens = { compact:1.6, roomy:4.6 }[v.dens] || 3, desc = v.desc || 'short';
    function rowsIn(x0, x1, yy, nRows){
      for (var r = 0; r < nRows; r++){
        yy += dens / 2;
        P.t(x0, yy, (x1 - x0) * .55, 1.8, T, 'rows');
        var off = r === 1;
        P.r(x1 - 5, yy - .2, 5, 2.6, 1.3, off ? L : A, 'rows', off ? 1 : .9); P.c(off ? x1 - 3.7 : x1 - 1.3, yy + 1.1, 1, off ? D : BG, 'rows');
        yy += 2.8;
        if (desc !== 'off'){
          var lines = desc === 'full' ? 3 : 2;
          for (var l2 = 0; l2 < lines; l2++){ P.t(x0, yy + .2, (x1 - x0 - 8) * (l2 === lines - 1 ? .5 : .92), 1.1, D, 'desc', .9); yy += 1.9; }
          if (desc === 'short') P.t(x0 + (x1 - x0 - 8) * .5 + 1.5, yy - 1.7, 4.5, 1.1, A, 'desc', .9);
        }
        yy += dens / 2 + .6;
        if (style === 'flat' && r < nRows - 1) P.r(x0, yy - .4, x1 - x0, .25, 0, L, 'style');
      }
      return yy;
    }
    function heading(yy){
      var hv = v.heads || 'normal', fold = list && v.fold === 'on';
      if (hv === 'big'){ P.t(3, yy, 24, 3.4, T, 'heads'); if (fold) chevD(P, W - 7, yy + .6, 'fold'); yy += 5.6; }
      else if (hv === 'accent'){ P.t(3, yy + .6, 16, 1.4, A, 'heads'); if (fold) chevD(P, W - 7, yy + .2, 'fold'); yy += 3.8; }
      else { P.t(3, yy, 18, 2.4, T, 'heads'); if (fold) chevD(P, W - 7, yy + .3, 'fold'); yy += 4.4; }
      return yy;
    }
    // a card drawn behind what was drawn since 'from'
    function behind(from, x, y0, w, h){ P.r(x, y0, w, h, 3, L, 'style', .7); P.o.splice(from, 0, P.o.pop()); }
    var groups = list ? 4 : 1;
    for (var g = 0; g < groups && y < H - 6; g++){
      y = heading(y);
      if (list && v.fold === 'on' && g > 0){ y += 1.5; continue; }
      if (style === 'cards'){
        var from = P.o.length, y0 = y;
        for (var s = 0; s < 2; s++){ P.t(6, y + 1.6, 12, 1.2, D, 'rows', .8); y = rowsIn(6, W - 6, y + 3.6, 2); }
        behind(from, 2, y0, W - 4, y - y0 + 1.4); y += 4;
      } else if (style === 'float'){
        for (var s2 = 0; s2 < 2; s2++){ var f2 = P.o.length, ys = y; y = rowsIn(6, W - 6, y + 1.4, 2); behind(f2, 2, ys, W - 4, y - ys + 1); y += 3; }
      } else {
        for (var s3 = 0; s3 < 2; s3++){ P.t(3, y + .6, 12, 1.2, D, 'rows', .8); y = rowsIn(3, W - 3, y + 3, 2) + 1.4; }
      }
    }
    return P;
  }

  // ---------- which part each option changes ----------
  var FOCUS = {
    aud:{ title:['title'], talign:['title'], cover:['cover', 'viz'], shape:['cover'], seek:['seek'], wave:['seek'], times:['seek'], sedge:['seek'],
      btn:['btn'], play:['btn'], spread:['btn'], tbar:['btn'], tools:['tools'], tname:['tools'], tpos:['tools'], vol:['vol'], lq:['lq'], panel:['panel'],
      'art-bg':['bg'], 'art-accent':['acc'], 'art-side':['side'], 'art-frame':['cover'], 'art-room':['cover', 'panel'], 'art-size':['cover'], 'art-glow':['cover'],
      'art-motion':['cover'], 'art-dock':['panel'], 'big-shade':['bg'], 'next-n':['list'], 'next-card':['cover'],
      'deck-bg':['bg'], 'deck-arm':['arm'], 'deck-trace':['arm', 'trace'], 'deck-spin':['rec', 'label', 'spin'], 'deck-art':['label'], 'deck-label':['label'] },
    vid:{ vlay:['cover', 'pic', 'panel', 'seek', 'btn'], bg:['panel'], title:['title'], vtools:['vtools'], seek:['seek'], wave:['seek'], times:['seek'], btn:['btn'], play:['btn'], spread:['btn'], tools:['tools'], vol:['vol'] },
    lib:{ view:['list', 'thumb', 'sub', 'hl', 'acts', 'num', 'div'], div:['div'], hl:['hl'], thumb:['thumb'], tshape:['thumb'], sub:['sub'], num:['num'], acts:['acts'], top:['top'] },
    pls:{ view:['list', 'cover', 'counts', 'dur'], cover:['cover'], counts:['counts'], dur:['dur'], pshape:['cover'], shape:['cover'], head:['head'], trk:['trk'], cshape:['trk'] },
    set:{ nav:['nav', 'jump', 'heads', 'style', 'rows', 'desc', 'fold'], style:['style'], heads:['heads'], fold:['fold', 'heads'], jump:['jump'], dens:['rows', 'desc', 'style'], desc:['desc'] }
  };
  var DRAW = { aud:drawAud, vid:drawVid, lib:drawLib, pls:drawPls, set:drawSet };

  // short names for the drawn choices (the full name is on the row and read out)
  var SHORT = {
    'title:bar':'Top bar', 'title:flow':'Above', 'tools:show':'By volume', 'tools:center':'Own row', 'tname:auto':'Icon + name', 'tname:icon':'Icons', 'tname:name':'Names',
    'tpos:below':'Below', 'tpos:above':'Above seek', 'vol:inline':'By tools', 'vol:row':'Own row', 'lq:off':'In menu', 'lq:row':'Buttons',
    'tbar:bar':'Bar', 'spread:spread':'Spread', 'spread:center':'Grouped', 'times:sides':'Beside', 'times:below':'Under', 'sedge:inset':'Inside', 'sedge:edge':'Edge',
    'panel:fade':'Fade', 'panel:glass':'Frosted', 'play:filled':'Filled', 'cover:xl':'Edge',
    'art-bg:app':'App', 'art-bg:blur':'Blurred', 'art-bg:tint':'Colours', 'art-bg:solid':'One colour', 'art-accent:app':'App accent', 'art-accent:cover':'From cover',
    'art-side:left':'Left', 'art-side:right':'Right', 'art-frame:edge':'Edge', 'art-frame:sharp':'Square', 'art-frame:circle':'Circle', 'art-frame:round':'Rounded',
    'art-room:group':'Together', 'art-room:center':'Centered', 'art-room:top':'Top', 'art-room:square':'Square card', 'art-room:fill':'Card fills', 'art-room:screen':'Full screen',
    'art-size:max':'Biggest', 'art-glow:soft':'Soft', 'art-glow:beat':'Beat', 'art-motion:breathe':'Breathes', 'art-dock:glass':'Frosted',
    'big-shade:app':'App', 'big-shade:deep':'Deep colour', 'big-shade:dark':'Near black', 'next-card:plain':'Plain', 'next-card:blur':'Blurred',
    'deck-bg:app':'App', 'deck-bg:cover':'Cover', 'deck-trace:follow':'Moves in', 'deck-trace:fixed':'Stays', 'deck-spin:spin':'Turns', 'deck-art:cover':'Cover', 'deck-art:plain':'Plain', 'deck-label:m':'Real size',
    'bg:fade':'Fade', 'bg:bar':'Bar', 'bg:glass':'Frosted', 'vtools:above':'Above seek', 'vlay:music':'Music layout', 'vlay:full':'Full screen', 'vtools:top':'Top', 'view:compact':'Compact', 'view:grid2':'Grid ×2', 'view:grid3':'Grid ×3',
    'div:lines':'Lines', 'hl:soft':'Soft', 'hl:bar':'Bar', 'hl:bold':'Bold', 'sub:all':'All', 'sub:artist':'Artist', 'acts:tap':'On tap', 'top:full':'All', 'top:slim':'Slim',
    'head:side':'Beside', 'head:hero':'Big on top', 'trk:big':'Big', 'nav:menu':'Menu', 'nav:list':'Long list', 'style:cards':'Per group', 'style:float':'Per section', 'style:flat':'Flat',
    'heads:accent':'Accent caps', 'fold:off':'Open', 'fold:on':'Fold', 'jump:on':'Jump bar', 'dens:compact':'Tight', 'desc:short':'Two lines', 'desc:full':'In full'
  };
  function short(k, c){ return SHORT[k + ':' + c[0]] || (c[1].length > 14 ? c[1].split(/[ ,]/)[0] : c[1]); }

  function all(sid, over){ var S = window.PPStudio; return S && S.all ? S.all(sid, over) : null; }
  function pad(sid, v, focusKey){
    if (!DRAW[sid] || !v) return null;
    defs();
    var f = focusKey && focusKey !== 'mode' ? (FOCUS[sid] && FOCUS[sid][focusKey]) || [focusKey] : null;
    try { return DRAW[sid](Object.assign({ __k:focusKey || '' }, v), f); } catch(e){ console.warn('[blueprint]', e); return null; }
  }
  function draw(sid, v, focusKey, cls){ var P = pad(sid, v, focusKey); return P ? P.svg(cls) : ''; }
  // the band of the screen the option's choices change (the same for all its choices, so they compare), or the
  // whole screen when that is most of it
  function band(pads){
    var b = null;
    pads.forEach(function(P){ var x = P && P.bb; if (!x) return; if (!b) b = x.slice(); else { b[1] = Math.min(b[1], x[1]); b[3] = Math.max(b[3], x[3]); } });
    if (!b) return null;
    var y0 = Math.max(0, b[1] - 5), y1 = Math.min(H, b[3] + 5), MIN = 36;
    if (y1 - y0 < MIN){ var mid = (y0 + y1) / 2; y0 = Math.max(0, Math.min(H - MIN, mid - MIN / 2)); y1 = y0 + MIN; }
    if (y1 - y0 > 68) return null;
    return '0 ' + n(y0) + ' ' + W + ' ' + n(y1 - y0);
  }
  // each choice of an option drawn: { vb, svgs }
  function choices(sid, o){
    var pads = DRAW[sid] ? o.c.map(function(c){ var ov = {}; ov[o.k] = c[0]; return pad(sid, all(sid, ov), o.k); }) : [];
    var vb = band(pads), cls = vb ? 'pbp-band' : '';
    return { vb:vb, svgs:pads.map(function(P){ return P ? P.svg(cls, vb) : ''; }) };
  }
  function seg(sid, o, cur, a){
    a = a || {};
    var ch = choices(sid, o), vb = ch.vb, drawn = ch.svgs;
    var useless = !drawn.length || drawn.some(function(s){ return !s; }) || drawn.every(function(s){ return s === drawn[0]; });
    var curC = o.c.find(function(c){ return c[0] === cur; }) || o.c[0];
    if (useless) return '<div class="ls-opt"><label>' + esc(o.label) + '</label><div class="ls-seg"' + (a.wrap || '') + '>' + o.c.map(function(c){
      return '<button type="button" ' + a.btn(c[0]) + (c[0] === cur ? ' class="on" aria-pressed="true"' : ' aria-pressed="false"') + '>' + esc(c[1]) + '</button>'; }).join('') + '</div></div>';
    return '<div class="ls-opt ls-bpo"><label><span>' + esc(o.label) + '</span><em>' + esc(curC[1]) + '</em></label><div class="ls-seg ls-bps' + (vb ? ' ls-bps-band' : '') + '"' + (a.wrap || '') + '>' + o.c.map(function(c, i){
      return '<button type="button" ' + a.btn(c[0]) + ' title="' + esc(c[1]) + '" aria-label="' + esc(c[1]) + '"' + (c[0] === cur ? ' class="on" aria-pressed="true"' : ' aria-pressed="false"') + '>' +
        drawn[i] + '<span>' + esc(short(o.k, c)) + '</span></button>'; }).join('') + '</div></div>';
  }
  // what a My player design is drawn with (pp-widgets-canvas.js: cvPaint)
  var CANVAS = { c:{ bg:BG, cov:COV, cc:CC, a:A, t:T, d:D, l:L }, pic:pic, tri:tri,
    skip:function(P, cx, cy, s, dir, tag, fill){ tri(P, cx - s * .2 * dir, cy, s * .7, fill, tag, dir); P.r(cx + s * .42 * dir - .35, cy - s * .38, .7, s * .76, 0, fill, tag); } };
  function design(paint, cls){ defs(); var P = new Pad(null); paint(P, CANVAS); return P.svg(cls); }
  window.PPBlueprint = { design:design, can:function(sid){ return !!DRAW[sid]; }, draw:draw, seg:seg, choices:choices, all:all, defs:defs };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', defs); else defs();
})();
