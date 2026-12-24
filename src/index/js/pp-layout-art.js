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
    abImg.style.backgroundImage = u; body.style.setProperty('--art-url', u);
    bd.classList.toggle('ab-none', !src);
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
  // pp-layout-art.css). With anything else behind it (a picture, a gradient, the blurred cover, a glow that beats) it stays.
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
  function glassColour(){
    if (!body.hasAttribute('data-pl-player') || body.classList.contains('pl-video') || body.classList.contains('pl-vlay')) return null;
    var cc = document.getElementById('controls-col'), art = body.getAttribute('data-lsa-base') === 'art'; if (!cc || (!art && body.getAttribute('data-lsa-panel') !== 'glass')) return null;
    if (art && (/^(blur|tint|solid)$/.test(body.getAttribute('data-lsa-art-bg')) || body.getAttribute('data-lsa-art-room') === 'screen' || body.getAttribute('data-lsa-art-glow') === 'beat')) return null;
    var r = cc.getBoundingClientRect();
    if (['viz-wrap', 'viz', 'pl-next', 'video-wrap', 'dc-widget'].some(function(id){ var e = document.getElementById(id); return e && getComputedStyle(e).visibility !== 'hidden' && hit(e.getBoundingClientRect(), r); })) return null;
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
    else if (body.hasAttribute('data-glass')) body.removeAttribute('data-glass');
  }
  // while the page is still moving into place the panel is frosted as before; looked at again once it has settled
  function glassSoon(){ if (!glassT) glassT = setTimeout(function(){ glassT = 0; glass(); clearTimeout(glassT2); glassT2 = setTimeout(glass, 1000); }, 250); }
  new MutationObserver(glassSoon).observe(body, { attributes:true, attributeFilter:['data-pl-player', 'data-lsa-mode', 'data-lsa-base', 'data-lsa-panel', 'data-lsa-art-bg', 'data-lsa-art-room', 'data-lsa-art-dock', 'data-lsa-art-size', 'data-lsa-art-glow', 'style', 'class'] });
  new MutationObserver(glassSoon).observe(document.documentElement, { attributes:true, attributeFilter:['class', 'style'] });
  var mainEl = document.getElementById('main'); if (mainEl) new MutationObserver(glassSoon).observe(mainEl, { attributes:true, attributeFilter:['class', 'style'] });
  img.addEventListener('load', glassSoon);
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
  }
  body.style.removeProperty('--art-beat');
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
