// ===================== Artwork layout: what it needs at run time (look: pp-layout-art.css) =====================
// - #art-backdrop: when chosen, the cover again, blurred (or just its colours), behind the whole player
// - the cover's own shape (--art-ar), with any bars around the picture cut away, so it is shown whole, never cropped
// - two colours picked from the cover (--art-c1, --art-c2) and a readable accent (--art-ink) for the glow,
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
  var on = function(){ var m = body.getAttribute('data-lsa-mode'); return !!m && m !== 'classic'; };   // every layout but Disc uses the cover's colours
  var shown = function(){ return body.getAttribute('data-lsa-base') === 'art' && body.hasAttribute('data-pl-player') && !body.classList.contains('pl-video'); };

  // ---- the picture: its shape and its colours ----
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
  // brighten a colour until it reads on a dark backdrop, keeping its hue
  function lift(c, min){ c = c.slice(); for (var i = 0; i < 12 && lum(c) < min; i++) c = c.map(function(v){ return v + (255 - v) * 0.18; }); return c; }
  function colours(){
    var c1 = [40, 42, 52], c2 = [16, 17, 22];
    if (hasPic()){
      try {
        var cv = document.createElement('canvas'); cv.width = cv.height = 24;
        var x = cv.getContext('2d', { willReadFrequently:true }); x.drawImage(img, 0, 0, 24, 24);
        var d = x.getImageData(0, 0, 24, 24).data, sum = [0, 0, 0], n = 0, best = null, bestS = -1;
        for (var i = 0; i < d.length; i += 4){
          var r = d[i], g = d[i + 1], b = d[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b);
          sum[0] += r; sum[1] += g; sum[2] += b; n++;
          // the most colourful pixel that is neither near black nor near white
          var sat = mx ? (mx - mn) / mx : 0, score = sat * (mx / 255) * (mx > 40 && mn < 235 ? 1 : 0.2);
          if (score > bestS){ bestS = score; best = [r, g, b]; }
        }
        var avg = [sum[0] / n, sum[1] / n, sum[2] / n];
        c1 = bestS > 0.12 ? best : avg; c2 = avg;
      } catch(e){ /* a picture from another origin cannot be read: keep the neutral colours */ }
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
    if (src !== lastSrc){ lastSrc = src; colours(); }
  }
  img.addEventListener('load', function(){ setTimeout(sync, 0); });
  new MutationObserver(function(){ setTimeout(sync, 0); }).observe(img, { attributes:true, attributeFilter:['src', 'style'] });
  new MutationObserver(function(){ lastSrc = ''; sync(); loop(); }).observe(body, { attributes:true, attributeFilter:['data-lsa-mode', 'data-lsa-art-glow', 'data-lsa-art-motion', 'data-pl-player', 'class'] });

  // ---- the frosted panel behind the controls ----
  // Blurring what is behind it was over half of the player's drawing work: it is worked out again on every frame while
  // anything near it moves, and the visualizer always does. Where the page behind it is already smooth (a colour, a
  // gradient, the blurred cover) a blur changes nothing, so only the colour lift is kept (body[data-glass="flat"], see
  // pp-layout-art.css). With a picture as the background, or the cover reaching behind the panel, it stays a real blur.
  var glassT = 0;
  function hit(a, b){ return a && b && a.width > 1 && b.width > 1 && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom; }
  function glass(){
    glassT = 0;
    if (!body.hasAttribute('data-pl-player') || body.classList.contains('pl-video')) return;
    var cc = document.getElementById('controls-col'), bg = body.getAttribute('data-lsa-art-bg'); if (!cc) return;
    var smooth = on() && (bg === 'blur' || bg === 'tint' || bg === 'solid' || body.getAttribute('data-lsa-art-room') === 'screen');
    if (!smooth) smooth = ![document.documentElement, body, document.getElementById('app'), document.getElementById('main')].some(function(e){ return e && /url\(/.test(getComputedStyle(e).backgroundImage); });
    var r = cc.getBoundingClientRect();
    if (smooth) smooth = !['viz-wrap', 'pl-next', 'video-wrap', 'dc-widget'].some(function(id){ var e = document.getElementById(id); return e && getComputedStyle(e).visibility !== 'hidden' && hit(e.getBoundingClientRect(), r); });
    if (smooth) body.setAttribute('data-glass', 'flat'); else body.removeAttribute('data-glass');
  }
  function glassSoon(){ if (!glassT) glassT = setTimeout(function(){ glass(); setTimeout(glass, 1200); }, 250); }   // again once the page has finished sliding in
  new MutationObserver(glassSoon).observe(body, { attributes:true, attributeFilter:['data-pl-player', 'data-lsa-mode', 'data-lsa-panel', 'data-lsa-art-bg', 'data-lsa-art-room', 'data-lsa-art-dock', 'data-lsa-art-size', 'style', 'class'] });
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
    return shown() && !document.hidden && (g === 'beat' || (m === 'breathe' && !body.classList.contains('viz-no-thump'))) && typeof window.__ppBassLevel === 'function';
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
  document.addEventListener('visibilitychange', loop);
  ['play', 'playing'].forEach(function(ev){ document.addEventListener(ev, loop, true); });
  setInterval(loop, 1500);   // the player opening or a track starting by other ways

  window.PPLayoutArt = { sync: function(){ lastSrc = ''; sync(); } };
  sync();
})();
