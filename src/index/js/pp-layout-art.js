// ===================== Artwork layout: what it needs at run time (look: pp-layout-art.css) =====================
// - #art-backdrop: when chosen, the cover again, blurred (or just its colors), behind the whole player
// - the cover's own shape (--art-ar), with any bars around the picture cut away, so it is shown whole, never cropped
// - two colors picked from the cover (--art-c1, --art-c2) and a readable accent (--art-ink) for the glow,
//   the backdrop's tint and, if chosen, the play button and seek bar
// - the glow and the breathing, from how loud the bass is (window.__ppBassLevel), only while they are on and seen
(function(){
  'use strict';
  var body = document.body, img = document.getElementById('art-img'), main = document.getElementById('main');
  if (!img || !main) return;
  var bd = document.createElement('div'); bd.id = 'art-backdrop'; bd.setAttribute('aria-hidden', 'true');
  bd.innerHTML = '<i class="ab-img"></i><i class="ab-tint"></i><i class="ab-shade"></i>';
  main.insertBefore(bd, main.firstChild);
  var abImg = bd.firstChild;
  // the same backdrop once more, frosted, for inside the panel (see glass() below)
  var gls = document.createElement('div'); gls.id = 'art-glass'; gls.setAttribute('aria-hidden', 'true');
  var bds = [0, 1].map(function(k){ var c = bd.cloneNode(true); c.removeAttribute('id'); c.className = 'art-behind' + (k ? ' ab-frost' : ''); gls.appendChild(c); return c; });
  var own = document.createElement('div'), ows = []; own.className = 'art-own'; gls.appendChild(own);       // nine boxes: the panel's piece of a background of your own, and its mirror pictures round it
  for (var oi = 0; oi < 9; oi++){ var ob = document.createElement('i'); ob.appendChild(document.createElement('b')); own.appendChild(ob); ows.push(ob); }
  var pcv = document.createElement('canvas'); gls.appendChild(pcv);
  var on = function(){ var m = body.getAttribute('data-lsa-mode'); return !!m && m !== 'classic'; };   // every layout but Disc uses the cover's colors
  var shown = function(){ return body.getAttribute('data-lsa-base') === 'art' && body.hasAttribute('data-pl-player') && !body.classList.contains('pl-video'); };

  // ---- the picture: its shape and its colors ----
  var lastSrc = '';
  function hasPic(){ return img.style.display !== 'none' && img.naturalWidth > 0 && !!img.getAttribute('src'); }
  function shape(){
    var r = 1;
    // a video in the layout (pp-video-layouts.js): the box takes the picture's own shape, burned-in bars left out
    if (body.classList.contains('pl-vlay') && window.PPVideoFit) r = PPVideoFit.aspect() || 1;
    else if (hasPic()){
      var c = window.PPThumbs && PPThumbs.trim ? PPThumbs.trim(img) : null;
      r = img.naturalWidth * (c ? c.w : 1) / (img.naturalHeight * (c ? c.h : 1));
      if (!(r > 0)) r = 1;
    }
    r = Math.max(0.5, Math.min(2.4, r));
    body.style.setProperty('--art-ar', r.toFixed(4));
    body.style.setProperty('--art-sq', Math.min(r, 1).toFixed(4));   // Square card: never wider than tall
    body.classList.toggle('art-wide', r > 1.15); body.classList.toggle('art-tall', r < 0.87);
  }
  function lum(c){ return (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255; }
  function hex(c){ return 'rgb(' + c.map(function(v){ return Math.round(v); }).join(',') + ')'; }
  // brighten a color until it reads on a dark backdrop, keeping its hue
  function lift(c, min){ c = c.slice(); for (var i = 0; i < 12 && lum(c) < min; i++) c = c.map(function(v){ return v + (255 - v) * 0.18; }); return c; }
  function colors(){
    var c1 = [40, 42, 52], c2 = [16, 17, 22];
    if (hasPic()){
      try {
        var cv = document.createElement('canvas'); cv.width = cv.height = 24;
        var x = cv.getContext('2d', { willReadFrequently:true }); x.drawImage(img, 0, 0, 24, 24);
        var d = x.getImageData(0, 0, 24, 24).data, sum = [0, 0, 0], n = 0, best = null, bestS = -1;
        for (var i = 0; i < d.length; i += 4){
          var r = d[i], g = d[i + 1], b = d[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b);
          sum[0] += r; sum[1] += g; sum[2] += b; n++;
          // the most colorful pixel that is neither near black nor near white
          var sat = mx ? (mx - mn) / mx : 0, score = sat * (mx / 255) * (mx > 40 && mn < 235 ? 1 : 0.2);
          if (score > bestS){ bestS = score; best = [r, g, b]; }
        }
        var avg = [sum[0] / n, sum[1] / n, sum[2] / n];
        c1 = bestS > 0.12 ? best : avg; c2 = avg;
      } catch(e){ /* a picture from another origin cannot be read: keep the neutral colors */ }
    }
    var ink = lift(c1, 0.42), s = body.style;
    s.setProperty('--art-c1', hex(c1)); s.setProperty('--art-c2', hex(c2)); s.setProperty('--art-ink', hex(ink));
    s.setProperty('--art-on-ink', lum(ink) > 0.6 ? '#0c0d10' : '#fff');
  }
  function sync(){
    if (!on()) return;
    var src = hasPic() ? img.currentSrc || img.src : '';
    var u = src ? 'url("' + src.replace(/"/g, '%22') + '")' : 'none';
    abImg.style.backgroundImage = u; bds.forEach(function(c){ c.firstChild.style.backgroundImage = u; }); body.style.setProperty('--art-url', u);
    bd.classList.toggle('ab-none', !src); bds.forEach(function(c){ c.classList.toggle('ab-none', !src); });
    shape();
    if (src !== lastSrc){ lastSrc = src; colors(); }
  }
  img.addEventListener('load', function(){ setTimeout(sync, 0); });
  new MutationObserver(function(){ setTimeout(sync, 0); }).observe(img, { attributes:true, attributeFilter:['src', 'style'] });
  new MutationObserver(function(){ lastSrc = ''; sync(); loop(); }).observe(body, { attributes:true, attributeFilter:['data-lsa-mode', 'data-lsa-art-glow', 'data-lsa-art-motion', 'data-pl-player', 'class'] });

  // ---- the frosted panel behind the controls ----
  // Frosting reads back what is behind the panel and works on it again for every frame, and beside a moving visualizer that
  // was about 40% of the drawing in Artwork and Up next. With one plain color behind the panel the result is one plain
  // color too, so it is worked out here once and the frosting is left out (body[data-glass="flat"] with --glass-c, see
  // pp-layout-art.css). With the player's own backdrop behind it (the
  // blurred cover, its colors) or the glow that beats, the panel shows a copy that was frosted once and kept
  // (body[data-glass="copy"], #art-glass). With anything else behind it (a
  // background that moves) it stays.
  var glassT = 0, glassT2 = 0;
  function hit(a, b){ return a.width > 1 && b.width > 1 && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom; }
  // the one color behind the panel, or null
  function plainBehind(){
    var e = document.getElementById('main');
    for (; e; e = e.parentElement){
      var c = getComputedStyle(e), before = getComputedStyle(e, '::before'), after = getComputedStyle(e, '::after');
      if (c.backgroundImage !== 'none' || [before, after].some(function(x){ return x.content !== 'none' && x.content !== 'normal' && x.display !== 'none' && (x.backgroundImage !== 'none' || !/, 0\)$/.test(x.backgroundColor)); })) return null;
      var m = /^rgba?\(([\d.]+), ([\d.]+), ([\d.]+)(?:, ([\d.]+))?\)$/.exec(c.backgroundColor); if (!m) return null;
      if (m[4] === undefined || +m[4] === 1) return [+m[1], +m[2], +m[3]];
      if (+m[4] > 0) return null;
    }
    return null;
  }
  function richer(c, s){       // the same sums as the CSS filter saturate(s)
    var l = 0.213 * c[0] + 0.715 * c[1] + 0.072 * c[2];
    return c.map(function(v){ return Math.max(0, Math.min(255, l + (v - l) * s)); });
  }
  // is anything else of the player behind the panel?
  function covered(r){
    return ['viz-wrap', 'viz', 'pl-next', 'video-wrap', 'dc-widget'].some(function(id){
      var e = document.getElementById(id); if (!e || getComputedStyle(e).visibility === 'hidden') return false;
      var b = e.getBoundingClientRect(), z = id === 'viz-wrap' && e.offsetWidth ? b.width / e.offsetWidth : 1;       // the cover as it is between two beats
      return hit(z > 1 ? { left:b.left + b.width * (1 - 1 / z) / 2, right:b.right - b.width * (1 - 1 / z) / 2, top:b.top + b.height * (1 - 1 / z) / 2, bottom:b.bottom - b.height * (1 - 1 / z) / 2, width:b.width / z, height:b.height / z } : b, r);
    });
  }
  // what the frosted copy lies on: 'none' when the player's own backdrop is there, the plain frosted color when only the
  // glow is, null when the panel has to be frosted live
  function glassUnder(){
    if (!body.hasAttribute('data-pl-player') || body.classList.contains('pl-video') || body.classList.contains('pl-vlay') || body.getAttribute('data-lsa-base') !== 'art' || body.getAttribute('data-lsa-art-dock') === 'none') return null;
    var cc = document.getElementById('controls-col'), own = getComputedStyle(bd).display !== 'none'; if (!cc) return null;
    if (['perf-light', 'video-ui-lite', 'pp-lite'].some(function(k){ return body.classList.contains(k); })) return null;       // frosting is switched off there
    gls.classList.toggle('back', own);
    if (body.getAttribute('data-lsa-art-glow') === 'beat' && !body.hasAttribute('data-glow')) return null;
    var r = cc.getBoundingClientRect(); if (r.width < 2 || r.height < 2 || covered(r)) return null;
    if (own){
      if (gls.parentNode !== cc) return 'none';
      var a = bd.getBoundingClientRect(), b = bds[1].getBoundingClientRect();
      gls.classList.remove('own-bg');
      return !b.width || Math.abs(a.left - b.left) + Math.abs(a.top - b.top) + Math.abs(a.width - b.width) + Math.abs(a.height - b.height) < 2 ? 'none' : null;
    }
    var c = plainBehind(); if (c) gls.classList.remove('own-bg');
    return c ? 'rgb(' + richer(c, 1.5).map(Math.round).join(',') + ')' : ownBg() ? 'none' : null;
  }
  // A gradient or picture of your own behind the panel, standing still: the piece behind the panel is copied into .art-own,
  // with its mirror pictures round it, because that is what the live frosting blurs at the panel's edges
  var LOOK = ['backgroundImage', 'backgroundColor', 'backgroundSize', 'backgroundPosition', 'backgroundRepeat', 'backgroundOrigin', 'backgroundClip'];
  function ownBg(){
    var plain = /^(none|normal)$/, e = document.getElementById('main'), c;
    for (; e; e = e.parentElement){
      c = getComputedStyle(e);
      if (['::before', '::after'].some(function(w){ var x = getComputedStyle(e, w); return !plain.test(x.content) && x.display !== 'none' && (x.backgroundImage !== 'none' || !/, 0\)$/.test(x.backgroundColor)); })) return false;
      if (c.backgroundImage !== 'none') break;
      if (!/, 0\)$/.test(c.backgroundColor)) return false;
    }
    if (!e || c.animationName !== 'none' || c.transitionDuration !== '0s' && e.classList.contains('ppxp-anim-bg') || /fixed|local/.test(c.backgroundAttachment) || c.filter !== 'none' || +c.opacity !== 1) return false;
    var r = (e === body ? document.documentElement : e).getBoundingClientRect(), p = document.getElementById('controls-col').getBoundingClientRect(), M = 80;
    ows.forEach(function(o, n){
      var i = n % 3 - 1, j = (n / 3 | 0) - 1, k = o.firstChild, q = o.style, w = k.style;
      LOOK.forEach(function(x){ if (k['_' + x] !== c[x]) w[x] = k['_' + x] = c[x]; });
      // the mirror pictures only as far as the blur reaches (80 px)
      q.left = M + i * p.width + 'px'; q.top = M + j * p.height + 'px'; q.width = p.width + 'px'; q.height = p.height + 'px'; q.transform = i || j ? 'scale(' + (i ? -1 : 1) + ',' + (j ? -1 : 1) + ')' : 'none';
      w.left = r.left - p.left + 'px'; w.top = r.top - p.top + 'px'; w.width = r.width + 'px'; w.height = r.height + 'px';
    });
    gls.classList.add('own-bg');
    return true;
  }
  function glassColour(){
    if (!body.hasAttribute('data-pl-player') || body.classList.contains('pl-video') || body.classList.contains('pl-vlay')) return null;
    var cc = document.getElementById('controls-col'), art = body.getAttribute('data-lsa-base') === 'art'; if (!cc || (!art && body.getAttribute('data-lsa-panel') !== 'glass')) return null;
    if (art && (/^(blur|tint|solid)$/.test(body.getAttribute('data-lsa-art-bg')) || body.getAttribute('data-lsa-art-room') === 'screen' || body.getAttribute('data-lsa-art-glow') === 'beat')) return null;
    var r = cc.getBoundingClientRect();
    if (covered(r)) return null;
    var c = plainBehind(); if (!c) return null;
    if (!art){ c = richer(c, 1.4); return 'rgb(' + c.map(function(v){ return Math.round(v + (255 - v) * 0.07); }).join(',') + ')'; }
    // Artwork's panel is see-through, and the cover's glow shows a little at its top edge: its own color is moved by what
    // the frosting would have added, so that it can stay see-through
    var up = richer(c, 1.5), P = [12, 13, 17].map(function(v, i){ return v + (up[i] - c[i]) * 0.66 / 0.34; });
    return P.every(function(v){ return v > -1 && v < 256; }) ? 'rgba(' + P.map(function(v){ return Math.max(0, Math.round(v)); }).join(',') + ',.34)' : null;
  }
  function glass(){
    var c = glassColour();
    if (c){ if (body.style.getPropertyValue('--glass-c') !== c) body.style.setProperty('--glass-c', c); if (body.getAttribute('data-glass') !== 'flat') body.setAttribute('data-glass', 'flat'); }
    else if ((c = glassUnder())){
      var cc = document.getElementById('controls-col'); if (gls.parentNode !== cc) cc.appendChild(gls);
      var fill = c === 'none' ? 'transparent' : c; if (body.style.getPropertyValue('--glass-b') !== fill) body.style.setProperty('--glass-b', fill);
      var rad = getComputedStyle(cc).borderRadius || '0px'; if (gls.style.getPropertyValue('--glass-r') !== rad) gls.style.setProperty('--glass-r', rad);
      if (body.getAttribute('data-glass') !== 'copy') body.setAttribute('data-glass', 'copy');
      if (c === 'none' && glassUnder() === null) body.removeAttribute('data-glass');       // it does not stand where the backdrop does
      else { gLast = ''; softGlow(); }
    }
    else if (body.hasAttribute('data-glass')) body.removeAttribute('data-glass');
  }
  // while the page is still moving into place the panel is frosted as before; looked at again once it has settled
  function glassSoon(){ if (!glassT) glassT = setTimeout(function(){ glassT = 0; glass(); clearTimeout(glassT2); glassT2 = setTimeout(glass, 1000); }, 250); }
  new MutationObserver(glassSoon).observe(body, { attributes:true, attributeFilter:['data-pl-player', 'data-lsa-mode', 'data-lsa-base', 'data-lsa-panel', 'data-lsa-art-bg', 'data-lsa-art-room', 'data-lsa-art-dock', 'data-lsa-art-size', 'data-lsa-art-glow', 'style', 'class'] });
  new MutationObserver(glassSoon).observe(document.documentElement, { attributes:true, attributeFilter:['class', 'style'] });
  var mainEl = document.getElementById('main'); if (mainEl) new MutationObserver(glassSoon).observe(mainEl, { attributes:true, attributeFilter:['class', 'style'] });
  img.addEventListener('load', glassSoon);
  if (window.ResizeObserver) new ResizeObserver(glassSoon).observe(document.getElementById('controls-col'));
  window.addEventListener('resize', glassSoon);
  window.addEventListener('ppstudio', glassSoon);
  glassSoon();

  // ---- the beat: glow and breathing ----
  var raf = 0, lv = 0, peak = 0.08;
  // The level goes on the cover box alone (its breathing scale and its glow are the only things that read it), and only
  // when it changes. Set on <body>, as before, it restyled and laid out the whole page on every frame, so the cover and
  // the blurred background behind it stuttered instead of moving smoothly.
  function beat(v){
    var vw = document.getElementById('viz-wrap'); if (!vw) return;
    if (vw.style.getPropertyValue('--art-beat') !== v) vw.style.setProperty('--art-beat', v);
    glow(v);
  }
  body.style.removeProperty('--art-beat');
  // Glow > Pulses with the beat. As a CSS shadow this was over two thirds of the player's drawing work: a blur of up to
  // 160 px made again, at full size, for every frame. Something that soft has no detail, so the same shadow is drawn here
  // at a sixth of the size and laid out large. (pp-layout-art.css leaves the CSS shadow out while body has data-glow.)
  var gcv = null, gx = null, gk = 1 / 6, gb = null, gAt = 0, gLast = '';
  function glowBox(vw){
    var W = vw.offsetWidth, H = vw.offsetHeight, r = vw.getBoundingClientRect(), z = W ? r.width / W : 1, cs = getComputedStyle(vw, '::before'), rad = cs.borderTopLeftRadius || '0';
    if (!W || !H) return null;
    var w = W * 0.88, h = H * 0.88, rr = /%$/.test(rad) ? Math.min(w, h) * parseFloat(rad) / 100 : parseFloat(rad) || 0;
    // the box, and as much round it as the shadow can reach on this screen (the cover's own scaling moves it a little)
    var l = Math.min(262, Math.max(0, r.left / z + W * 0.06) + 12), t = Math.min(262, Math.max(0, r.top / z + H * 0.06) + 12),
      R = Math.min(262, Math.max(0, (innerWidth - r.right) / z + W * 0.06) + 12), b = Math.min(262, Math.max(0, (innerHeight - r.bottom) / z + H * 0.06) + 12);
    var g = { w:w, h:h, r:Math.min(rr, w / 2, h / 2), l:Math.ceil(l / 6) * 6, t:Math.ceil(t / 6) * 6, cw:0, ch:0 };
    g.cw = Math.ceil((g.l + w + R) * gk); g.ch = Math.ceil((g.t + h + b) * gk);
    g.key = [W, H, g.l, g.t, g.cw, g.ch, g.r].map(Math.round).join();
    return g;
  }
  var lvl = 0, lamp = { color:'' };
  function glow(v){
    var vw = document.getElementById('viz-wrap'), on = vw && body.getAttribute('data-lsa-art-glow') === 'beat' && shown(), now = performance.now();
    if (!on){ if (gcv && gcv.isConnected){ gcv.remove(); body.removeAttribute('data-glow'); gLast = ''; gb = null; under(null); glassSoon(); } return; }
    if (!glowCanvas()) return;
    if (vw.firstChild !== gcv){ vw.insertBefore(gcv, vw.firstChild); gb = null; }
    if (!gb || now - gAt > 500){
      gAt = now; var g = glowBox(vw); if (!g) return;
      if (!gb || g.key !== gb.key){
        gb = g; gLast = ''; gcv.width = g.cw; gcv.height = g.ch; var s = gcv.style;
        s.left = (vw.offsetWidth * 0.06 - g.l) + 'px'; s.top = (vw.offsetHeight * 0.06 - g.t) + 'px'; s.width = g.cw / gk + 'px'; s.height = g.ch / gk + 'px';
        if (!body.hasAttribute('data-glow')){ body.setAttribute('data-glow', '1'); glassSoon(); }
      }
    }
    var ink = body.style.getPropertyValue('--art-ink') || 'rgb(136,170,221)', m = /rgba?\(([^)]+)\)/.exec(ink), key = v + ink; lvl = v; if (key === gLast) return; gLast = key;
    v = +v; paint(70 + v * 90, v * 22, 'rgba(' + (m ? m[1].split(',').slice(0, 3).join(',') : '136,170,221') + ',' + (0.28 + v * 0.52).toFixed(3) + ')');
    under(lamp);
  }
  // the box's shadow on the small canvas: how far it is blurred, how much bigger than the box it starts, its color
  function paint(blur, sp, color){
    lamp.color = color.replace(/^color\(srgb /, 'color(');
    var r = gb.r < sp ? gb.r + sp * (1 + Math.pow(gb.r / sp - 1, 3)) : gb.r + sp, far = 4000;
    gx.setTransform(1, 0, 0, 1, 0, 0); gx.clearRect(0, 0, gcv.width, gcv.height);
    gx.shadowColor = color; gx.shadowBlur = blur * gk; gx.shadowOffsetX = far; gx.fillStyle = '#000';
    gx.beginPath(); gx.roundRect((gb.l - sp) * gk - far, (gb.t - sp) * gk, (gb.w + 2 * sp) * gk, (gb.h + 2 * sp) * gk, r * gk); gx.fill();
    // like the CSS shadow, nothing under the box itself (its edge is hidden by the cover)
    gx.shadowColor = 'transparent'; gx.globalCompositeOperation = 'destination-out'; gx.beginPath(); gx.roundRect(gb.l * gk + 1, gb.t * gk + 1, gb.w * gk - 2, gb.h * gk - 2, Math.max(0, gb.r * gk - 1)); gx.fill(); gx.globalCompositeOperation = 'source-over';
  }
  function glowCanvas(){
    if (!gcv){ gcv = document.createElement('canvas'); gcv.id = 'art-glow-cv'; gcv.setAttribute('aria-hidden', 'true'); gx = gcv.getContext('2d'); if (!gx || !gx.roundRect) gcv = null; }
    return gcv;
  }
  // The soft glow stands still, so the panel's copy gets its share of it only when glass() looks again
  function softGlow(){
    if (body.getAttribute('data-lsa-art-glow') === 'beat') return;
    var vw = document.getElementById('viz-wrap'), cs = vw && getComputedStyle(vw, '::before'), m = cs && cs.display !== 'none' && /^(.+\)) 0px 0px ([\d.]+)px ([\d.]+)px$/.exec(cs.boxShadow), g = m && glowCanvas() && glowBox(vw);
    if (!g){ under(null); return; }
    gb = g; gcv.width = g.cw; gcv.height = g.ch; paint(+m[2], +m[3], m[1]); lvl = 0; pr = null; under(lamp);
  }
  // The part of the glow behind the panel, frosted like the rest of it (blur 26, saturate 1.5, the edges mirrored as the
  // browser does it): a few thousand dots, so it costs next to nothing.
  var pctx = null, tcv = null, tctx = null, pr = null, prAt = 0;
  function under(lit){
    if (body.getAttribute('data-glass') !== 'copy' || !lit){ if (pr){ pr = null; pcv.width = pcv.width; } return; }
    var now = performance.now();
    if (!pr || now - prAt > 500){
      prAt = now; var vw = document.getElementById('viz-wrap'), p = gls.getBoundingClientRect(), v = vw.getBoundingClientRect(), z = vw.offsetWidth ? v.width / vw.offsetWidth : 1;
      // the glow's place inside the panel, measured from the middle of the cover (which stays put while it grows)
      pr = { w:Math.max(2, Math.round(p.width * gk)), h:Math.max(2, Math.round(p.height * gk)), x:v.left + v.width / 2 - p.left, y:v.top + v.height / 2 - p.top, ox:-gb.w / 2 - gb.l, oy:-gb.h / 2 - gb.t, kx:0, ky:0 };
      pr.kx = pr.w / p.width; pr.ky = pr.h / p.height;
      if (!tcv){ tcv = document.createElement('canvas'); tctx = tcv.getContext('2d'); pctx = pcv.getContext('2d'); }
      var M = 14; if (pcv.width !== pr.w || pcv.height !== pr.h){ pcv.width = pr.w; pcv.height = pr.h; } if (tcv.width !== pr.w + 2 * M || tcv.height !== pr.h + 2 * M){ tcv.width = pr.w + 2 * M; tcv.height = pr.h + 2 * M; }
    }
    var m = 14, z2 = 1 + (body.getAttribute('data-lsa-art-motion') === 'breathe' && !body.classList.contains('viz-no-thump') ? +lvl * 0.028 : 0), W = pr.w, H = pr.h;
    tctx.setTransform(1, 0, 0, 1, 0, 0); tctx.clearRect(0, 0, tcv.width, tcv.height);
    for (var i = -1; i < 2; i++) for (var j = -1; j < 2; j++){       // the panel, and its mirror pictures round it
      tctx.save(); tctx.beginPath(); tctx.rect(m + i * W, m + j * H, W, H); tctx.clip();
      tctx.setTransform(i ? -1 : 1, 0, 0, j ? -1 : 1, m + (i < 0 ? 0 : i ? 2 * W : 0), m + (j < 0 ? 0 : j ? 2 * H : 0));
      tctx.drawImage(gcv, (pr.x + pr.ox * z2) * pr.kx, (pr.y + pr.oy * z2) * pr.ky, gcv.width / gk * z2 * pr.kx, gcv.height / gk * z2 * pr.ky);
      tctx.restore();
    }
    pctx.clearRect(0, 0, W, H); pctx.filter = 'blur(' + (26 * gk).toFixed(2) + 'px)'; pctx.drawImage(tcv, -m, -m); pctx.filter = 'none';
    // richer in color: the filter would cut off what is brighter than a color can be before it is mixed with what is under
    // it, so that part goes into how strong the glow is instead
    var n = lit.color.match(/[\d.]+/g).slice(0, 3).map(function(x){ return +x * (/^color\(/.test(lit.color) ? 255 : 1); }), l = 0.213 * n[0] + 0.715 * n[1] + 0.072 * n[2];
    n = n.map(function(x){ return Math.max(0, l + (x - l) * 1.5); }); var f = Math.max(1, Math.max.apply(0, n) / 255);
    if (f > 1.01){ pctx.globalCompositeOperation = 'lighter'; pctx.globalAlpha = f - 1; pctx.drawImage(pcv, 0, 0); pctx.globalAlpha = 1; }
    pctx.globalCompositeOperation = 'source-in'; pctx.fillStyle = 'rgb(' + n.map(function(x){ return Math.round(x / f); }).join(',') + ')'; pctx.fillRect(0, 0, W, H); pctx.globalCompositeOperation = 'source-over';
  }
  function wants(){
    var g = body.getAttribute('data-lsa-art-glow'), m = body.getAttribute('data-lsa-art-motion');
    // breathing is a thump: Visualizer > Cover thumps with the beat turned off (body.viz-no-thump) stills it
    return shown() && !document.hidden && !ppPodOn() && (g === 'beat' || (m === 'breathe' && !body.classList.contains('viz-no-thump'))) && typeof window.__ppBassLevel === 'function';
  }
  function tick(){
    raf = 0;
    if (!wants()){ beat('0'); return; }
    var v = window.__ppBassLevel();
    if (v < 0) v = 0;
    peak = Math.max(peak * 0.995, v, 0.04);          // follows the song's loudness, so quiet songs still move
    var t = Math.min(1, v / peak);
    lv = t > lv ? lv + (t - lv) * 0.55 : lv * 0.9;    // fast up, slow down
    beat(lv.toFixed(3));
    raf = requestAnimationFrame(tick);
  }
  function loop(){ if (!raf && wants()) raf = requestAnimationFrame(tick); else if (!wants()) beat('0'); }
  document.addEventListener('visibilitychange', loop); window.addEventListener('pppodcover', loop);
  ['play', 'playing'].forEach(function(ev){ document.addEventListener(ev, loop, true); });
  setInterval(loop, 1500);   // the player opening or a track starting by other ways

  window.PPLayoutArt = { sync: function(){ lastSrc = ''; sync(); } };
  sync();
})();
