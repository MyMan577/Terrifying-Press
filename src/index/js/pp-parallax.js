// Tilt parallax (Settings > Downloads > Add-ons). Off by default.
//
// Tilting the phone moves the screen in layers. The background is the far plane and stays put; on top of it every
// main screen has several depth planes: headings and text float a little, chips and pills more, pictures more again,
// and the cover on the player (and the big Continue card on Home) tips like a 3D card, with a shine that slides across
// it and a soft shadow that moves the other way.
//
// Built to stay smooth:
//  - Movement is a Web Animation on `translate` (and `rotate`, `scale`) added on top of whatever else animates there.
//    Nothing writes to an element's style or classes per frame, so no other code (layout animations, observers)
//    reacts to it, and a frame needs no layout and no repaint. The shine and the shadow are pre-drawn layers that slide.
//  - Everything on screen moves: every panel, bar, sheet, menu and overlay is a plate found automatically (the
//    outermost positioned box that holds nothing pinned to the screen), and the items listed below sit at their own
//    depths on top of their plate. Kept still: a game while it is played and the tutorial's highlights; the video
//    picture moves with its own Video parallax switch.
//  - Only what is on screen moves (IntersectionObserver), and at most a set number of elements at a time.
//  - The sensor only stores a target. Drawing happens once per display frame (requestAnimationFrame) through a spring
//    with a slight overshoot, and stops completely once everything is still.
//  - If frames come slowly while it moves, it drops to fewer layers by itself (and climbs back when there is room).
//  - It holds still while a finger is down, so sliders and buttons never move under it; it follows the system's
//    reduce-motion setting; the sensor is only listened to while the switch is on and the app is on screen.
//  - iPhone and iPad browsers share motion only after a tap: the switch (or, on a later visit, the first tap) asks.
(function(){
  var KEY = 'ppParallaxV1', SKEY = 'ppParallaxStrV1', VKEY = 'ppParallaxVideoV1', root = document.documentElement;
  function rd(k){ try { return localStorage.getItem(k); } catch(e){ return null; } }
  function wr(k, v){ try { localStorage.setItem(k, v); } catch(e){ if (typeof ppCaught === 'function') ppCaught(e); } }
  var want = rd(KEY) === '1';
  var strength = Math.max(0.4, Math.min(2, parseFloat(rd(SKEY)) || 1));
  var videoOn = rd(VKEY) === '1';   // Video parallax: its own switch, off by default
  var calmQ = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  var hasSensor = typeof window.DeviceOrientationEvent !== 'undefined';
  var needsAsk = hasSensor && typeof DeviceOrientationEvent.requestPermission === 'function';   // iPhone, iPad
  var granted = !needsAsk, denied = false;

  var PX = 6;   // pixels for one unit of depth at full tilt and strength 1
  // [selector, depth, 3D tilt in degrees at full tilt, extras]. Depth below 0 moves the other way (the far plane).
  // A picture inside a card and the card's text get different depths, which is what makes the card look layered.
  // Five depth tiers. Every moving thing sits on exactly one, and its final place on screen is its tier's offset however
  // deeply it is nested (a child moves only by the difference to the nearest moving box around it), so everything on
  // the same tier moves exactly the same amount: the screen is a few clean planes, not a pile of sums.
  var T = { back: -0.6, surface: 0.4, card: 0.75, content: 1.1, front: 1.6 };
  // [selector, tier offset, 3D tilt in degrees at full tilt, extras]. The first matching line wins.
  var SPECS = [
    // front: the covers, the big Continue card's picture and the play button
    ['body:not(.pl-video) #art-ring', T.front, 7, 'sheen shadow'],
    ['#pl-home .ph-hero .ph-thumb', T.front, 5, 'sheen'],
    ['.pq-now .pq-art-big', T.front, 5, 'sheen'],
    ['.plx-pv-f', T.front, 12, 'sheen shadow'],
    // content: pictures and icons
    ['.ppx-ico, .dl-ico', T.content, 8, 'sheen'],
    ['#pl-home .ph-thumb, #ed-strip .ph-thumb, #playlist .track-thumb, .pq-art, .lib-group-art, .pwf-art, .pp-sg-ic, #pl-mini-art, .pw-img', T.content, 0],
    // card: song rows, cards, chips, widget boxes, folder tiles, settings rows and cards, player buttons, the seek bar
    ['#playlist .track, .pq-row, .lib-group, .found-bundle-head, #pl-home .ph-card, #pl-home .ph-lrow, #pl-home .ph-trk, #pl-home .ph-pl-head', T.card, 0],
    ['#pl-home .ph-chip, .pgr-sb, .pw-box, .pwf-tile, .pp-sg-row, .ppx-tile, .dl-card', T.card, 0],
    // (the player's button bars move as whole bars: their buttons slide into place with their own animation)
    ['#transport, #extra-transport, #seek-row, #vol-row, .plx-pv-m', T.card, 0],
    // back: the visualizer ring behind the cover, and the preview's backdrop
    ['body:not(.pl-video) #viz, .plx-pv-b', T.back, 0],
    // Video parallax (its own switch): the picture and the layers drawn over it move together, zoomed so no edge shows
    ['#video-el, #video-delay-canvas, #memc-canvas', 1, 0, 'video']
  ];
  // Everything else (text, headings, panels, bars, menus, sheets, widgets' insides) is on the surface tier, carried
  // by the plates below.
  var CAPS = [40, 120, 320];   // most elements moved at once, by quality step; a tier moves whole or not at all
  var tier = 2;

  // One set of values on the page root drives everything; each moving element only carries its own depth difference
  // (--plx-d), set once when it starts moving. Typed, so the browser doesn't re-parse them each frame.
  try {
    [['--plx-x', '<length>', '0px'], ['--plx-y', '<length>', '0px'], ['--plx-vx', '<length>', '0px'], ['--plx-vy', '<length>', '0px'],
     ['--plx-rx', '<number>', '0'], ['--plx-ry', '<number>', '0.001'], ['--plx-ra', '<angle>', '0deg'], ['--plx-sx', '<number>', '0'], ['--plx-sy', '<number>', '0'],
     ['--plx-vz', '<number>', '1']].forEach(function(p){ CSS.registerProperty({ name: p[0], syntax: p[1], inherits: true, initialValue: p[2] }); });
  } catch(e){}
  var css =
    'html.pp-plx .plx-m{translate:calc(var(--plx-x) * var(--plx-d, 0)) calc(var(--plx-y) * var(--plx-d, 0));will-change:translate}' +
    // a box that already uses translate for something of its own (the mini player's slide-in) moves by transform instead
    'html.pp-plx .plx-mt{transform:translate(calc(var(--plx-x) * var(--plx-d, 0)), calc(var(--plx-y) * var(--plx-d, 0)));will-change:transform}' +
    'html.pp-plx .plx-r{rotate:var(--plx-rx) var(--plx-ry) 0 calc(var(--plx-ra) * var(--plx-rd, 0));will-change:translate,rotate}' +
    'html.pp-plx .plx-sheen{translate:calc(var(--plx-sx) * var(--plx-w, 30px)) calc(var(--plx-sy) * var(--plx-w, 30px))}' +
    'html.pp-plx.pp-plx-vid body.pl-video[data-pl-player] .plx-v{translate:var(--plx-vx) var(--plx-vy);scale:var(--plx-vz);will-change:translate,scale}' +
    'html.pp-plx #viz-wrap, html.pp-plx .ph-hero, html.pp-plx .ppx-tile, html.pp-plx .plx-pv{perspective:700px}' +
    // the shine: a soft light pre-drawn once, larger than its card, that only slides (clipped by the card)
    '.plx-sheen{position:absolute;inset:-60%;pointer-events:none;z-index:3;will-change:translate;' +
      'background:radial-gradient(circle at 50% 50%, rgba(255,255,255,.22), rgba(255,255,255,.07) 22%, rgba(255,255,255,0) 45%)}' +
    // the shadow: pre-blurred once, slides the other way
    '.plx-shadow{position:absolute;pointer-events:none;z-index:0;border-radius:50%;will-change:translate;box-shadow:0 18px 40px rgba(0,0,0,.55)}' +
    // the live preview
    '.plx-pv{position:relative;height:92px;margin-top:10px;border-radius:calc(14px*var(--ui-round,1));overflow:hidden;touch-action:none;cursor:grab;' +
      'background:linear-gradient(160deg,#141526,#0b0c14);border:1px solid color-mix(in srgb, var(--text) 10%, transparent)}' +
    '.plx-pv-b{position:absolute;inset:-14px;background:radial-gradient(60% 80% at 25% 30%, color-mix(in srgb, var(--accent) 45%, transparent), transparent 70%),radial-gradient(50% 70% at 80% 75%, rgba(139,92,255,.45), transparent 70%)}' +
    '.plx-pv-m{position:absolute;left:12%;right:38%;top:22%;bottom:22%;border-radius:10px;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.12)}' +
    '.plx-pv-m i{position:absolute;left:10px;right:30%;height:6px;border-radius:3px;background:rgba(255,255,255,.28)}.plx-pv-m i:nth-child(1){top:12px}.plx-pv-m i:nth-child(2){top:24px;right:50%}.plx-pv-m i:nth-child(3){top:36px;right:40%}' +
    '.plx-pv-fw{position:absolute;right:12%;top:50%;width:58px;height:58px;margin-top:-29px}' +
    '.plx-pv-f{position:absolute;inset:0;border-radius:50%;overflow:hidden;z-index:1;background:conic-gradient(from 30deg, var(--accent), #8b5cff, #ff5fd8, var(--accent))}' +
    '.plx-pv-f::after{content:"";position:absolute;inset:38%;border-radius:50%;background:#0b0c14}' +
    '.plx-pv-hint{position:absolute;left:10px;bottom:6px;font-size:10.5px;color:rgba(255,255,255,.55);pointer-events:none}' +
    '.plx-vrow{display:flex;align-items:center;gap:12px;margin-top:12px}.plx-vrow>div{flex:1;min-width:0}.plx-vrow b{display:block;font-weight:600;font-size:14px}.plx-vrow small{display:block;font-size:12px;color:var(--text-dim);margin-top:2px}' +
    '.plx-str{display:flex;align-items:center;gap:10px;margin-top:10px;font-size:12.5px;color:var(--text-dim)}.plx-str input{flex:1}' +
    '#viz-wrap.viz-3d .plx-shadow, body.pl-video #viz-wrap .plx-shadow{display:none}' +
    '#pp-plx-note{margin-top:6px;font-size:12px;color:var(--text-dim)}#pp-plx-note:empty{display:none}' +
    '#pp-plx-row{flex-wrap:wrap}#pp-plx-row .plx-more{flex:1 0 100%}#pp-plx-row .plx-more[hidden]{display:none}';
  var st = document.createElement('style'); st.id = 'pp-parallax-style'; st.textContent = css; document.head.appendChild(st);

  // ---------- plates: every panel, bar, sheet, menu and overlay ----------
  // A moving box becomes the frame of reference for anything inside it that is positioned against the screen or an
  // outer box, so a plate must be positioned itself and must not hold anything pinned to the screen (position:fixed,
  // found from the style sheets), a frame (a game) or anything that has to stay still. Where a box does hold one, its
  // children are tried instead.
  // never move as a plate, nor what holds them: a game while it is played and the tutorial (its highlights sit on what
  // they point at). The video picture and the layers drawn over it move only with the Video parallax switch.
  var STILL = '#pp-tut, #pp-game, iframe, video, #video-delay-canvas, #memc-canvas';
  var SKIP = STILL + ', script, style, link, template, audio, .plx-sheen, .plx-shadow';
  var PLATE = ['', T.surface, 0, 'plate'], PLATE_FIXED = PLATE;
  var fixedSel = null, sheetsN = -1, plates = [], platesAt = 0;
  function fixedSelectors(){
    if (document.styleSheets.length === sheetsN && fixedSel !== null) return fixedSel;
    sheetsN = document.styleSheets.length;
    var out = {};
    function walkRules(rules){
      for (var i = 0; i < rules.length; i++){
        var r = rules[i];
        if (r.cssRules && !r.selectorText) { walkRules(r.cssRules); continue; }
        if (!r.style || r.style.position !== 'fixed' || !r.selectorText) continue;
        r.selectorText.split(',').forEach(function(sel){
          var last = sel.trim().split(/[\s>+~]+/).pop() || '';
          last = last.replace(/::?[a-z-]+(\([^)]*\))?/gi, '').replace(/\[[^\]]*\]/g, '');
          if (/^[#.a-z][\w#.-]*$/i.test(last)) out[last] = 1;
        });
      }
    }
    for (var i = 0; i < document.styleSheets.length; i++){ try { walkRules(document.styleSheets[i].cssRules || []); } catch(e){} }
    fixedSel = Object.keys(out).join(',');
    return fixedSel;
  }
  // a box that is not positioned can still move if nothing inside it is positioned against something outside it
  function staticSafe(el){
    var budget = 300, stack = [];
    for (var c = el.firstElementChild; c; c = c.nextElementSibling) stack.push(c);
    while (stack.length){
      if (--budget < 0) return false;
      var n = stack.pop(), p = getComputedStyle(n).position;
      if (p === 'absolute' || p === 'fixed') return false;
      if (p === 'static') for (var k = n.firstElementChild; k; k = k.nextElementSibling) stack.push(k);   // relative or sticky: shields what is inside
    }
    return true;
  }
  function findPlates(){
    var pins = [], sel = fixedSelectors();
    try { if (sel) pins = [].slice.call(document.querySelectorAll(sel)); } catch(e){
      sel.split(',').forEach(function(q){ try { pins = pins.concat([].slice.call(document.querySelectorAll(q))); } catch(err){} });
    }
    pins = pins.concat([].slice.call(document.querySelectorAll('[style*="fixed"], ' + STILL)));
    var out = [];
    function walk(el, lvl){
      if (lvl > 12 || out.length >= 160 || el.nodeType !== 1) return;
      if (el.matches(SKIP)) return;
      var cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden') return;
      var holds = false;
      for (var i = 0; i < pins.length; i++){ var p = pins[i]; if (p !== el && el.contains(p)){ holds = true; break; } }
      // (a plate that is already moving shows our own offset in its style: keep it as it is)
      var mine = el._plxOn && el._plxS && el._plxS[3] === 'plate';
      var tOk = mine ? !el._plxUseT : (!cs.translate || cs.translate === 'none'), fOk = mine ? el._plxUseT : (!cs.transform || cs.transform === 'none');
      if (!holds && (tOk || fOk) && (cs.position !== 'static' || (cs.display !== 'inline' && cs.display !== 'contents' && staticSafe(el)))){
        el._plxPlate = PLATE; if (!mine) el._plxUseT = !tOk; out.push(el); return;
      }
      for (var c = el.firstElementChild; c; c = c.nextElementSibling) walk(c, lvl + 1);
    }
    for (var c = document.body.firstElementChild; c; c = c.nextElementSibling) walk(c, 0);
    return out;
  }

  // ---------- the elements on screen ----------
  var io = null, watched = new Set(), onScreen = new Set(), active = [], rescanT = 0;
  // finds new matching elements (and lets go of ones that left the page); runs a moment after the page changes
  function rescan(){
    rescanT = 0;
    if (!running()) return;
    if (!io) io = new IntersectionObserver(function(es){
      es.forEach(function(e){ if (e.isIntersecting) onScreen.add(e.target); else { onScreen.delete(e.target); park(e.target); } });
      pick(); kick();
    }, { rootMargin: '300px' });   // well before a row scrolls into view, so it is already at its depth
    watched.forEach(function(el){ if (!el.isConnected){ io.unobserve(el); watched.delete(el); onScreen.delete(el); park(el); } });
    // plates (at most once a second: it reads styles)
    var now = Date.now();
    if (now - platesAt > 1000){
      platesAt = now;
      var np = findPlates();
      plates.forEach(function(el){ if (np.indexOf(el) < 0){ el._plxPlate = null; if (!el._plxS || el._plxS[3] === 'plate'){ io.unobserve(el); watched.delete(el); onScreen.delete(el); park(el); el._plxS = null; } } });
      np.forEach(function(el){ if (!el._plxS){ el._plxS = el._plxPlate; } if (!watched.has(el)){ watched.add(el); io.observe(el); } });
      plates = np;
    } else if (!rescanT) { rescanT = setTimeout(rescan, 1000 - (now - platesAt)); }
    SPECS.forEach(function(s){
      var list; try { list = document.querySelectorAll(s[0]); } catch(e){ return; }
      // long lists: up to 1500 of each kind (the observer is cheap; only those on screen ever move)
      for (var i = 0, n = 0; i < list.length && n < 1500 && watched.size < 5000; i++){
        var el = list[i];
        if (el._plxS && el._plxS[3] === 'plate'){ park(el); el._plxS = s; }   // a listed item keeps its own depth even if it is also a plate
        if (watched.has(el)) continue;
        el._plxS = s; watched.add(el); io.observe(el); n++;
      }
    });
    pick();
  }
  function schedule(recs){
    if (rescanT || !running()) return;
    // only new elements matter (text that changes, like the clock or the time played, does not)
    if (recs){ var any = false; for (var i = 0; i < recs.length && !any; i++){ var a = recs[i].addedNodes; for (var j = 0; j < a.length; j++) if (a[j].nodeType === 1 && !(a[j].className && /plx-(sheen|shadow)/.test(a[j].className))){ any = true; break; } } if (!any) return; }
    rescanT = setTimeout(rescan, 250);
  }
  // the elements that move this frame: deepest first, up to the tier's cap
  // the elements that move: plates always, then whole tiers (front, content, card, back) while they fit in the cap, so
  // two things on the same tier never move differently
  var ORDER = [T.front, T.content, T.card, T.back];
  function pick(){
    var by = {}, pl = [];
    onScreen.forEach(function(el){ if (!el.isConnected || !el._plxS) return; if (el._plxS[3] === 'plate') pl.push(el); else (by[el._plxS[1]] = by[el._plxS[1]] || []).push(el); });
    var keep = pl.slice(0, 120), room = CAPS[tier];
    ORDER.forEach(function(t){ var g = by[t]; if (g && g.length <= room){ keep = keep.concat(g); room -= g.length; } });
    var vid = []; for (var k in by) if (ORDER.indexOf(+k) < 0) vid = vid.concat(by[k]);   // the video layers
    keep = keep.concat(vid);
    active.slice().forEach(function(el){ if (keep.indexOf(el) < 0) park(el); });
    keep.forEach(function(el){ if (!el._plxOn) wake(el); });
    active = keep;
    // each one's nearest moving box around it: it moves only by the difference to that box's tier
    active.forEach(function(el){
      var p = el.parentElement; while (p && !p._plxOn) p = p.parentElement;
      var s = el._plxS; if (s[3] === 'video') return;
      var d = s[1] - (p && p._plxS && p._plxS[3] !== 'video' ? p._plxS[1] : 0);
      if (el._plxD !== d){ el._plxD = d; el.style.setProperty('--plx-d', d.toFixed(3)); }
      if (el._plxShadow){ var sd = d - 1.7 * s[1]; if (el._plxShadow._plxD !== sd){ el._plxShadow._plxD = sd; el._plxShadow.style.setProperty('--plx-d', sd.toFixed(3)); } }
    });
    if (keep.length) kick();
  }
  function wake(el){
    var s = el._plxS; el._plxOn = true; el._plxD = null;
    var ex = s[3] || '';
    if (ex === 'video'){ el.classList.add('plx-v'); fitVideo(); return; }
    var useT = ex === 'plate' ? el._plxUseT : (getComputedStyle(el).translate || 'none') !== 'none';
    el.classList.add(useT ? 'plx-mt' : 'plx-m'); el._plxCls = useT ? 'plx-mt' : 'plx-m';
    if (ex === 'plate') return;
    if (s[2]){ el.classList.add('plx-r'); el.style.setProperty('--plx-rd', (s[2] * Math.min(1.5, strength)).toFixed(2)); }
    if (ex.indexOf('sheen') >= 0 && !el._plxSheen){
      if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
      var sh = document.createElement('div'); sh.className = 'plx-sheen'; sh.setAttribute('aria-hidden', 'true');
      sh.style.setProperty('--plx-w', Math.round((el.offsetWidth || 100) * 0.35) + 'px'); el.appendChild(sh); el._plxSheen = sh;
    }
    if (ex.indexOf('shadow') >= 0 && !el._plxShadow && el.parentNode){
      var sd = document.createElement('div'); sd.className = 'plx-shadow plx-m'; sd.setAttribute('aria-hidden', 'true');
      el.parentNode.insertBefore(sd, el); el._plxShadow = sd; fitShadow(el);
    }
  }
  function park(el){
    if (!el._plxOn) return;
    el._plxOn = false; el._plxD = null;
    el.classList.remove('plx-m', 'plx-mt', 'plx-r', 'plx-v'); el.style.removeProperty('--plx-d'); el.style.removeProperty('--plx-rd');
    if (el._plxSheen){ el._plxSheen.remove(); el._plxSheen = null; }
    if (el._plxShadow){ el._plxShadow.remove(); el._plxShadow = null; }
    var i = active.indexOf(el); if (i >= 0) active.splice(i, 1);
  }
  // the shadow copies its card's box once (and again when the size changes), then only slides
  function fitShadow(el){
    var sd = el._plxShadow; if (!sd) return;
    sd.style.left = el.offsetLeft + 'px'; sd.style.top = (el.offsetTop + 4) + 'px';
    sd.style.width = el.offsetWidth + 'px'; sd.style.height = el.offsetHeight + 'px';
    sd.style.borderRadius = getComputedStyle(el).borderRadius;
  }
  window.addEventListener('resize', function(){ active.forEach(function(el){ fitShadow(el); if (el._plxSheen) el._plxSheen.style.setProperty('--plx-w', Math.round((el.offsetWidth || 100) * 0.35) + 'px'); }); fitVideo(); });

  // ---------- motion: a target from the sensor, a spring that follows it ----------
  var tx = 0, ty = 0, x = 0, y = 0, vx = 0, vy = 0;
  var bx = null, by = null, lastT = 0, raf = 0, held = 0, listening = false, gotEvent = false, waitTimer = 0, dragging = false;
  var RANGE = 16;   // degrees from straight for the full movement
  function clamp(v){ return v < -1 ? -1 : v > 1 ? 1 : v; }
  function angle(){ var a = (screen.orientation && typeof screen.orientation.angle === 'number') ? screen.orientation.angle : (window.orientation || 0); return ((a % 360) + 360) % 360; }
  function onTilt(e){
    if (e.beta == null || e.gamma == null) return;
    if (!gotEvent){ gotEvent = true; note(''); }
    var a = angle(), ax, ay;
    if (a === 90){ ax = e.beta; ay = -e.gamma; } else if (a === 270){ ax = -e.beta; ay = e.gamma; } else if (a === 180){ ax = -e.gamma; ay = -e.beta; } else { ax = e.gamma; ay = e.beta; }
    var now = performance.now(), dt = lastT ? Math.min(0.25, (now - lastT) / 1000) : 0; lastT = now;
    if (bx == null){ bx = ax; by = ay; }
    var k = 1 - Math.exp(-dt / 3.5);            // the straight angle follows the phone slowly, so a new grip settles to the middle
    bx += (ax - bx) * k; by += (ay - by) * k;
    if (dragging) return;
    // a One Euro filter: steady when the phone is still (sensor noise never reaches the screen), quick when it moves
    tx = oneEuro(fx, Math.sin(clamp((ax - bx) / RANGE) * Math.PI / 2), dt);
    ty = oneEuro(fy, Math.sin(clamp((ay - by) / RANGE) * Math.PI / 2), dt);
    kick();
  }
  var fx = { v: null, d: 0 }, fy = { v: null, d: 0 };
  function lp(cut, dt){ var r = 2 * Math.PI * cut * dt; return r / (r + 1); }
  function oneEuro(f, v, dt){
    if (f.v == null || !dt){ f.v = v; f.d = 0; return v; }
    f.d += lp(1, dt) * ((v - f.v) / dt - f.d);
    f.v += lp(0.9 + 0.8 * Math.abs(f.d), dt) * (v - f.v);
    return f.v;
  }
  function kick(){ if (!raf && active.length && (listening || dragging || x || y || vx || vy)) raf = requestAnimationFrame(frame); }

  var prevF = 0, slow = 0, quick = 0, ema = 16.7, lastMs = 0;
  var K = 140, C = 2 * 0.62 * Math.sqrt(140);   // spring: quick, with a slight overshoot
  function frame(t){
    raf = 0;
    var ms = prevF ? t - prevF : 16.7; prevF = t;
    if (held && !dragging){ prevF = 0; return; }   // a finger is down: hold still (it picks up again on release)
    var dt = Math.min(ms, 50) / 1000;
    for (var s = dt; s > 1e-6; s -= 1 / 120){     // the spring, in small steps for stability
      var h = Math.min(s, 1 / 120);
      vx += (K * (tx - x) - C * vx) * h; x += vx * h;
      vy += (K * (ty - y) - C * vy) * h; y += vy * h;
    }
    var c0 = performance.now(); draw(); lastMs = performance.now() - c0;
    var moving = Math.abs(tx - x) > 0.002 || Math.abs(ty - y) > 0.002 || Math.abs(vx) > 0.01 || Math.abs(vy) > 0.01;
    // frame pacing: slow frames while moving lower the tier, a long run of quick ones raises it again
    if (moving && ms < 200){
      ema += (ms - ema) * 0.08;
      if (ema > 24){ if (++slow > 40 && tier > 0){ tier--; slow = 0; quick = 0; pick(); } } else slow = 0;
      if (ema < 15){ if (++quick > 300 && tier < 2){ tier++; quick = 0; pick(); } } else quick = 0;
    }
    if (moving) raf = requestAnimationFrame(frame);
    else prevF = 0;
  }
  // one write of the shared values per frame (only when something moved by more than a fiftieth of a pixel)
  var last = {};
  function setVar(k, v){ if (last[k] !== v){ last[k] = v; root.style.setProperty(k, v); } }
  function draw(){
    // on the video player the controls move at 30%
    var vid = document.body.classList.contains('pl-video') && document.body.hasAttribute('data-pl-player');
    var S = strength * PX * (vid ? 0.3 : 1), m = Math.min(1, Math.sqrt(x * x + y * y));
    setVar('--plx-x', (x * S).toFixed(2) + 'px'); setVar('--plx-y', (y * S).toFixed(2) + 'px');
    setVar('--plx-rx', (-y).toFixed(3)); setVar('--plx-ry', (x + 0.001).toFixed(3)); setVar('--plx-ra', m.toFixed(3) + 'deg');
    setVar('--plx-sx', (-x).toFixed(3)); setVar('--plx-sy', (-y).toFixed(3));
    // the video picture (Video parallax): up to about 10px at 100% the other way from the controls
    var vOn = videoOn && vid, A = 10 * strength;
    root.classList.toggle('pp-plx-vid', !!videoOn);
    setVar('--plx-vx', (vOn ? -x * A : 0).toFixed(2) + 'px'); setVar('--plx-vy', (vOn ? -y * A : 0).toFixed(2) + 'px');
    if (vOn) nativeVideo(-x * A, -y * A, vz); else if (nvLast && nvLast !== '0,0,1.0000') nativeVideo(0, 0, 1);
  }
  // the video's zoom: just enough to hide the edges at the largest offset (worked out on start and resize only)
  var vz = 1;
  function fitVideo(){
    var wrap = document.getElementById('video-wrap'), r = wrap ? wrap.getBoundingClientRect() : null;
    var A = 10 * strength, h = r && r.width ? Math.min(r.width, r.height) : 400;
    vz = 1 + 2.2 * A / Math.max(120, h); setVar('--plx-vz', vz.toFixed(4));
  }
  // On the phone, with the native video player, the picture is drawn by the app under the page, where the page can't
  // move it: the same offset and zoom go to the app's renderer (at most once a frame, only when they change).
  var nvLast = '', nvAt = 0;
  function nativeVideo(px, py, z){
    var P = window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.PPPlayer;
    if (!P || !P.setVideoParallax) return;
    var d = window.devicePixelRatio || 1, k = Math.round(px * d) + ',' + Math.round(py * d) + ',' + z.toFixed(4);
    var t = performance.now(); if (k === nvLast || (t - nvAt < 12 && !(px === 0 && py === 0))) return;
    nvLast = k; nvAt = t;
    try { var r = P.setVideoParallax({ dx: Math.round(px * d), dy: Math.round(py * d), s: z }); if (r && r.catch) r.catch(function(){}); } catch(e){}
  }
  function down(e){ if (e && e.target && e.target.closest && e.target.closest('.plx-pv')) return; held++; }
  function up(){ setTimeout(function(){ held = Math.max(0, held - 1); if (!held) kick(); }, 120); }

  // ---------- on and off ----------
  function running(){ return want && !calmQ.matches && !document.hidden; }
  function listen(on){
    if (on === listening) return;
    listening = on;
    if (on){
      bx = by = null; lastT = 0; fx.v = fy.v = null;
      window.addEventListener('deviceorientation', onTilt);
      clearTimeout(waitTimer);
      waitTimer = setTimeout(function(){ if (listening && !gotEvent) note('No tilt readings yet: this phone or browser may not share its motion sensor. You can still drag the preview to try it.'); }, 2500);
    } else {
      window.removeEventListener('deviceorientation', onTilt);
      clearTimeout(waitTimer);
    }
  }
  var mo = null;
  function apply(){
    var r = running();
    root.classList.toggle('pp-plx', r);
    listen(r && hasSensor && granted);
    if (r){
      if (!mo){ mo = new MutationObserver(schedule); mo.observe(document.body, { childList: true, subtree: true }); }
      rescan();
    } else {
      if (mo){ mo.disconnect(); mo = null; }
      clearTimeout(rescanT); rescanT = 0;
      platesAt = 0; plates.forEach(function(el){ el._plxPlate = null; if (el._plxS && el._plxS[3] === 'plate') el._plxS = null; }); plates = [];
      if (io){ io.disconnect(); }
      watched.clear(); onScreen.clear();
      tx = ty = x = y = vx = vy = 0; active.slice().forEach(park); active = []; draw();
      if (raf){ cancelAnimationFrame(raf); raf = 0; }
    }
    sync();
  }
  function ask(){
    if (!needsAsk || granted || denied) return Promise.resolve(granted);
    return DeviceOrientationEvent.requestPermission().then(function(res){
      granted = res === 'granted'; denied = !granted;
      if (denied) note('Motion access was turned down, so tilting can’t move anything. You can allow it in the browser’s settings for this site, then switch this off and on.');
      apply(); return granted;
    }).catch(function(){ return false; });
  }
  function firstTap(){ document.removeEventListener('click', firstTap, true); if (want && needsAsk && !granted && !denied) ask(); }
  if (needsAsk) document.addEventListener('click', firstTap, true);

  document.addEventListener('pointerdown', down, true);
  document.addEventListener('pointerup', up, true);
  document.addEventListener('pointercancel', up, true);
  document.addEventListener('visibilitychange', apply);
  if (calmQ.addEventListener) calmQ.addEventListener('change', apply); else if (calmQ.addListener) calmQ.addListener(apply);
  window.addEventListener('orientationchange', function(){ bx = by = null; });

  // ---------- its card in Add-ons: switch, strength and a live preview you can also drag ----------
  var cb = null, noteEl = null;
  function note(t){ if (noteEl) noteEl.textContent = t; }
  function sync(){
    if (!cb) return;
    cb.checked = want;
    var more = document.getElementById('plx-more'); if (more) more.hidden = !want;
    if (want && calmQ.matches) note('Your phone is set to reduce motion, so this stays still.');
    else if (!want) note('');
  }
  function build(){
    var sec = document.getElementById('pp-extras-section');
    if (!sec || document.getElementById('pp-plx-row')) return !!sec;
    var row = document.createElement('div'); row.className = 'settings-row ppx-tile'; row.id = 'pp-plx-row';
    row.innerHTML = (window.ppAddonIcon ? window.ppAddonIcon('parallax') : '') +
      '<div class="settings-row-text"><div class="settings-row-title">Tilt parallax</div>' +
      '<div class="settings-row-sub">Tilt the phone and the screen moves in layers: the background stays back, text floats, pictures come forward, and the player’s cover tips like a card with a shine across it. Holds still while you touch the screen.</div>' +
      '<div id="pp-plx-note"></div></div>' +
      '<label class="settings-switch"><input type="checkbox" id="pp-plx-toggle"><span class="settings-switch-track"><span class="settings-switch-thumb"></span></span></label>' +
      '<div class="plx-more" id="plx-more" hidden>' +
        '<div class="plx-pv" aria-label="Preview: tilt the phone or drag here"><div class="plx-pv-b"></div><div class="plx-pv-m"><i></i><i></i><i></i></div>' +
          '<div class="plx-pv-fw"><div class="plx-pv-f"></div></div><div class="plx-pv-hint">Tilt the phone, or drag here</div></div>' +
        '<label class="plx-str">Strength <input type="range" min="0.4" max="2" step="0.1" id="plx-strength" aria-label="Parallax strength"><span id="plx-str-v"></span></label>' +
      '</div>';
    sec.appendChild(row);
    // Video parallax: a separate switch, on its own card right under this one
    var vrow = document.createElement('div'); vrow.className = 'settings-row ppx-tile'; vrow.id = 'pp-plx-video-row';
    vrow.innerHTML = (window.ppAddonIcon ? window.ppAddonIcon('video') : '') +
      '<div class="settings-row-text"><div class="settings-row-title">Video parallax</div>' +
      '<div class="settings-row-sub">A separate switch: the video picture itself moves with the tilt too, zoomed about 5% so no edge shows. Works with Tilt parallax on. Subtitles stay put.</div></div>' +
      '<label class="settings-switch"><input type="checkbox" id="plx-video-toggle"><span class="settings-switch-track"><span class="settings-switch-thumb"></span></span></label>';
    sec.appendChild(vrow);
    cb = row.querySelector('#pp-plx-toggle'); noteEl = row.querySelector('#pp-plx-note');
    var sl = row.querySelector('#plx-strength'), sv = row.querySelector('#plx-str-v');
    sl.value = strength; sv.textContent = Math.round(strength * 100) + '%';
    sl.addEventListener('input', function(){
      strength = parseFloat(sl.value) || 1; sv.textContent = Math.round(strength * 100) + '%'; wr(SKEY, String(strength));
      active.forEach(function(el){ if (el._plxS[2]) el.style.setProperty('--plx-rd', (el._plxS[2] * Math.min(1.5, strength)).toFixed(2)); });
      fitVideo(); draw();
    });
    var vcb = vrow.querySelector('#plx-video-toggle');
    vcb.checked = videoOn;
    vcb.addEventListener('change', function(){
      videoOn = vcb.checked; wr(VKEY, videoOn ? '1' : '0');
      if (videoOn && !want){ try { if (window.ppToast) window.ppToast('Video parallax works once Tilt parallax is on'); } catch(e){} }
      fitVideo(); draw(); kick();
      try { if (window.ppToast) window.ppToast('Video parallax ' + (videoOn ? 'on' : 'off')); } catch(e){}
    });
    if (!hasSensor) note('This browser doesn’t share a motion sensor. You can still drag the preview to see it.');
    cb.addEventListener('change', function(){
      want = cb.checked; wr(KEY, want ? '1' : '0');
      if (want && needsAsk && !granted){ denied = false; ask(); }   // this tap is the one the browser needs
      apply();
      try { if (window.ppToast) window.ppToast('Tilt parallax ' + (want ? 'on' : 'off')); } catch(e){}
    });
    // drag the preview to tilt by hand (for a phone with no sensor, or just to play)
    var pv = row.querySelector('.plx-pv');
    pv.addEventListener('pointerdown', function(e){ if (!running()) return; dragging = true; try { pv.setPointerCapture(e.pointerId); } catch(err){} move(e); });
    pv.addEventListener('pointermove', function(e){ if (dragging) move(e); });
    function move(e){ var r = pv.getBoundingClientRect(); tx = clamp((e.clientX - r.left) / r.width * 2 - 1); ty = clamp((e.clientY - r.top) / r.height * 2 - 1); kick(); }
    function end(){ if (!dragging) return; dragging = false; tx = ty = 0; kick(); }
    pv.addEventListener('pointerup', end); pv.addEventListener('pointercancel', end);
    sync();
    if (running()) schedule();
    return true;
  }
  if (!build()){ var tries = 0, iv = setInterval(function(){ if (build() || ++tries > 40) clearInterval(iv); }, 500); }
  apply();
  // for checking on a phone (console): tier, how many move, and the last frame's drawing time in ms
  window.__ppParallax = { tier: function(){ return tier; }, active: function(){ return active.length; }, drawMs: function(){ return lastMs; } };
})();
