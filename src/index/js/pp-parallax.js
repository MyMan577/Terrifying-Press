// Tilt parallax (Settings > Features > Tilt). Off by default.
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
  var T = { back: -0.7, surface: 0.4, card: 0.85, content: 1.35, front: 1.9, libRow: 0.6, libArt: 0.8 };
  // [selector, tier offset, 3D tilt in degrees at full tilt, extras]. The first matching line wins.
  // 3D: the third number is how far it tips toward the tilt, around its own middle, seen through a vanishing point
  // (the box around it gets a perspective). A thing inside another tipping thing tips only by the difference, like
  // the depth. 'sheen' adds a light that slides across it; 'soft' a fainter one for big surfaces.
  var SPECS = [
    // front: the covers, the big Continue card's picture and the play button
    ['body:not(.pl-video) #art-ring', T.front, 9, 'sheen shadow'],
    ['#pl-home .ph-hero .ph-thumb', T.front, 8, 'sheen'],
    ['.pq-now .pq-art-big', T.front, 8, 'sheen'],
    ['.plx-pv-f', T.front, 12, 'sheen shadow'],
    // content: every picture and icon (song covers, video thumbnails, album and artist art, widget pictures)
    ['.ppx-ico, .dl-ico, .pp-sg-ic', T.content, 10, 'sheen'],
    ['#pl-home .ph-thumb, #ed-strip .ph-thumb, .pq-art, .pwf-art, #pl-mini-art, .pw-img, .pw-art, .pw-np-art', T.content, 10, 'sheen'],
    // the Library: a light shift only, no tip (you chose this)
    ['#playlist .track-thumb, .lib-group-art', T.libArt, 0],
    ['#playlist .track, .lib-group, .found-bundle-head', T.libRow, 0],
    // card: cards, widget boxes, folder tiles, the mini player, rows, chips, settings rows and cards, player bars
    ['#pl-home .ph-card, .pwf-tile', T.card, 7],
    ['.pw-box, .ppx-tile, .dl-card', T.card, 5, 'soft'],
    ['#pl-mini', T.card, 6, 'soft'],
    ['.pq-row, #pl-home .ph-lrow, #pl-home .ph-trk, #pl-home .ph-pl-head', T.card, 4],
    ['#pl-home .ph-chip, .pgr-sb, .pp-sg-row', T.card, 5],
    // (the player's button bars move and tip as whole bars: their buttons slide into place with their own animation)
    // (My player has no bars: each control moves by itself, level with the box behind it)
    ['body[data-lsa-mode="mine"]:not(.pl-video) :is(#transport, #extra-transport) > *', T.card, 5],
    ['body[data-lsa-mode="mine"]:not(.pl-video) :is(#np-title, #np-artist, #seek-row > *, #vol-row)', T.card, 0],
    ['#transport, #extra-transport, #seek-row, #vol-row, .plx-pv-m', T.card, 4],
    // back: the visualizer ring behind the cover, and the preview's backdrop
    ['body:not(.pl-video) #viz, .plx-pv-b', T.back, 0],
    // Video parallax (its own switch): the picture and the layers drawn over it move and tip together, zoomed so no
    // edge shows, with a light across it under the subtitles
    ['#video-el, #video-delay-canvas, #memc-canvas', 1, 4, 'video']
  ];
  // Everything else (text, headings, panels, bars, menus, sheets, widgets' insides) is on the surface tier, carried
  // by the plates below.
  var CAPS = [20, 60, 130];   // most elements moved at once, by quality step; a tier moves whole or not at all
  var tier = 2;

  var css =
    // the preview gives its own depth; everywhere else a box gets a perspective only when it is safe (persp below)
    'html.pp-plx .plx-pv{perspective:900px}' +
    // pages never scroll sideways, even if a tipped card pokes a pixel past the edge
    'html.pp-plx .sidebar-pane{overflow-x:hidden}' +
    // the parallax card's own rows always wrap inside the card
    '#pp-plx-row .plx-more{min-width:0;max-width:100%}#pp-plx-row :is(.plx-mrow, .plx-str) > span{min-width:0;white-space:normal;overflow-wrap:anywhere}#pp-plx-row .plx-mrow > :not(span){flex:none}' +
    // the meter (Show meter on the parallax card)
    '#plx-meter{position:fixed;right:8px;bottom:calc(150px + env(safe-area-inset-bottom,0px));z-index:2147483000;pointer-events:none;font:600 10px/1.35 ui-monospace,monospace;color:#fff;background:rgba(0,0,0,.55);padding:5px 7px;border-radius:8px;white-space:pre;opacity:.85}' +
    // the shine: a soft light pre-drawn once, larger than its card, that only slides (clipped by the card)
    '.plx-sheen{position:absolute;inset:0;overflow:hidden;border-radius:inherit;pointer-events:none;z-index:3}' +
    '.plx-sheen i{position:absolute;inset:-60%;background:radial-gradient(circle at 50% 50%, rgba(255,255,255,.22), rgba(255,255,255,.07) 22%, rgba(255,255,255,0) 45%)}' +
    '.plx-sheen.soft i{background:radial-gradient(circle at 50% 50%, rgba(255,255,255,.10), rgba(255,255,255,.035) 24%, rgba(255,255,255,0) 46%)}' +
    '.plx-vsheen{position:absolute;inset:0;overflow:hidden;pointer-events:none}' +
    '.plx-vsheen i{position:absolute;inset:-40%;background:radial-gradient(circle at 50% 50%, rgba(255,255,255,.13), rgba(255,255,255,.04) 24%, rgba(255,255,255,0) 46%)}' +
    // pictures and cards that had no shadow get a soft one (drawn once; it tips with them)
    'html.pp-plx :is(.pq-art, .pwf-art, .pw-img, .pp-sg-ic, .ppx-ico, .dl-ico){box-shadow:0 6px 14px -4px rgba(0,0,0,.55)}' +
    'html.pp-plx :is(.pw-box, .ppx-tile, .dl-card, .pwf-tile){box-shadow:0 10px 24px -12px rgba(0,0,0,.6)}' +
    // the shadow: pre-blurred once, slides the other way
    '.plx-shadow{position:absolute;pointer-events:none;z-index:0;border-radius:50%;box-shadow:0 18px 40px rgba(0,0,0,.55)}' +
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
    '.plx-mrow{display:flex;align-items:center;gap:10px;margin-top:10px;font-size:12.5px;color:var(--text-dim)}.plx-mrow span{flex:1}' +
    '.plx-str{display:flex;align-items:center;gap:10px;margin-top:10px;font-size:12.5px;color:var(--text-dim)}.plx-str input{flex:1}' +
    '#viz-wrap.viz-3d .plx-shadow, body.pl-video #viz-wrap .plx-shadow{display:none}' +
    '#pp-plx-note{margin-top:6px;font-size:12px;color:var(--text-dim)}#pp-plx-note:empty{display:none}' +
    '#pp-plx-row{flex-wrap:wrap}#pp-plx-row .plx-more{flex:1 0 100%}#pp-plx-row .plx-more[hidden]{display:none}';
  var st = document.createElement('style'); st.id = 'pp-parallax-style'; st.textContent = css; document.head.appendChild(st);

  // ---------- moving one element: a Web Animation that holds a value, updated only when the value changes ----------
  // (plain 'replace' animations of translate, rotate and scale run on the GPU side, need no layout or repaint, and
  // touch neither the element's style nor its classes, so no other code reacts to them)
  var canAnim = !!(document.documentElement.animate && window.KeyframeEffect && KeyframeEffect.prototype.setKeyframes);
  var updates = 0;
  function setFx(el, kf){
    if (!canAnim) return;
    updates++;
    var a = el._plxA;
    if (a && a.playState !== 'idle'){ try { a.effect.setKeyframes([kf, kf]); return; } catch(e){} }
    try { el._plxA = el.animate([kf, kf], { duration: 1e9, fill: 'both' }); } catch(e){ el._plxA = null; }
  }
  function clearFx(el){ if (el._plxA){ try { el._plxA.cancel(); } catch(e){} el._plxA = null; } el._plxK = null; }

  // ---------- plates: every panel, bar, sheet, menu and overlay ----------
  // A moving box becomes the frame of reference for anything inside it that is positioned against the screen or an
  // outer box, so a plate must be positioned itself and must not hold anything pinned to the screen (position:fixed,
  // found from the style sheets), a frame (a game) or anything that has to stay still. Where a box does hold one, its
  // children are tried instead.
  // never move as a plate, nor what holds them: a game while it is played and the tutorial (its highlights sit on what
  // they point at). The video picture and the layers drawn over it move only with the Video parallax switch.
  var STILL = '#pp-tut, #pp-game, iframe, video, #video-delay-canvas, #memc-canvas';
  var SKIP = STILL + ', script, style, link, template, audio, .plx-sheen, .plx-shadow, .plx-vsheen';
  var PLATE = ['', T.surface, 0, 'plate'], PLATE_FIXED = PLATE;
  var fixedSel = null, sheetsN = -1, plates = [], platesAt = 0, fixedPins = [];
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
    pins = pins.concat([].slice.call(document.querySelectorAll('[style*="fixed"]')));
    fixedPins = pins.slice();
    pins = pins.concat([].slice.call(document.querySelectorAll(STILL)));
    var out = [];
    function walk(el, lvl){
      if (lvl > 12 || out.length >= 160 || el.nodeType !== 1) return;
      if (el.matches(SKIP)) return;
      var cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden') return;
      var holds = false;
      for (var i = 0; i < pins.length; i++){ var p = pins[i]; if (p !== el && el.contains(p)){ holds = true; break; } }
      if (!holds && (cs.position !== 'static' || (cs.display !== 'inline' && cs.display !== 'contents' && staticSafe(el)))){
        el._plxPlate = PLATE; out.push(el); return;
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
    [].forEach.call(document.querySelectorAll('.sidebar-pane'), function(p){ if (p.scrollLeft) p.scrollLeft = 0; });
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
    if (recs){ var any = false; for (var i = 0; i < recs.length && !any; i++){ var a = recs[i].addedNodes; for (var j = 0; j < a.length; j++) if (a[j].nodeType === 1 && !(a[j].className && /plx-v?(sheen|shadow)/.test(a[j].className))){ any = true; break; } } if (!any) return; }
    rescanT = setTimeout(rescan, 250);
  }
  // the elements that move this frame: deepest first, up to the tier's cap
  // the elements that move: plates always, then whole tiers (front, content, card, back) while they fit in the cap, so
  // two things on the same tier never move differently
  var ORDER = [T.front, T.content, T.libArt, T.card, T.libRow, T.back];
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
      var pm = p && p._plxS && p._plxS[3] !== 'video';
      el._plxD = s[1] - (pm ? p._plxS[1] : 0); el._plxK = null;
      el._plxR = el._plxBig ? 0 : Math.max(0, s[2] - (pm && !p._plxBig ? p._plxS[2] : 0));
      if (el._plxShadow) el._plxShadow._plxK = null;
    });
    if (keep.length) kick();
  }
  function wake(el){
    var s = el._plxS; el._plxOn = true; el._plxD = 0; el._plxR = s[2]; el._plxK = null;
    el._plxBig = s[3] !== 'video' && (el.offsetHeight > innerHeight * 0.45 || el.offsetWidth > innerWidth + 1);   // too big to tip: it only shifts
    var ex = s[3] || '';
    if (ex === 'plate') return;
    if (s[2] && !el._plxBig) persp(el);
    if (ex === 'video'){ fitVideo(); return; }
    if (ex.indexOf('sheen') >= 0 || ex.indexOf('soft') >= 0) addSheen(el, ex.indexOf('sheen') < 0);
    if (ex.indexOf('shadow') >= 0 && !el._plxShadow && el.parentNode){
      var sd = document.createElement('div'); sd.className = 'plx-shadow'; sd.setAttribute('aria-hidden', 'true');
      el.parentNode.insertBefore(sd, el); el._plxShadow = sd; fitShadow(el);
    }
  }
  // a box that has nothing pinned to the screen inside it
  function freeOfPins(p){ for (var i = 0; i < fixedPins.length; i++){ var f = fixedPins[i]; if (f !== p && p.contains(f)) return false; } return true; }
  // the vanishing point: a tipping thing looks 3D only through a perspective on the box around it. Given once when it
  // wakes (never per frame) and taken back when nothing inside tips any more. Only where it changes no layout: the box
  // holds nothing pinned to the screen and nothing placed against a box further out.
  function persp(el){
    var p = el.parentElement;
    if (!p || p === document.body || p === root) return;
    if (p._plxPN){ p._plxPN++; el._plxPP = p; return; }
    var cs = getComputedStyle(p);
    if ((cs.perspective && cs.perspective !== 'none') || !freeOfPins(p)) return;
    // a perspective makes the box the frame that position:fixed things inside it are placed in, so a box pinned to the
    // screen (like the player's controls, whose title bar is pinned to the top) or holding anything pinned never gets one
    // (nor the box round the song's title: that is pinned to the top only once the player is open)
    if (cs.position === 'fixed' || p.querySelector('#now-playing') || holdsFixed(p)) return;
    // never a page or a long list: only a card, a row of cards or a small box around the tipping thing
    if (/(auto|scroll)/.test(cs.overflowY) || p.offsetHeight > innerHeight * 0.6 || p.offsetWidth > innerWidth + 1) return;
    if (cs.position === 'static' && !staticSafe(p)) return;
    var d = Math.max(520, Math.min(1500, 2.4 * Math.max(p.offsetWidth, p.offsetHeight)));
    p._plxPN = 1; p._plxPO = p.style.perspective; p.style.perspective = Math.round(d) + 'px';
    el._plxPP = p;
  }
  // looks at the computed position of everything inside (up to 600 boxes; a bigger box counts as holding one)
  function holdsFixed(p){
    var all = p.getElementsByTagName('*'); if (all.length > 600) return true;
    for (var i = 0; i < all.length; i++){ var e = all[i]; if (e.className && /plx-/.test(e.className)) continue; if (getComputedStyle(e).position === 'fixed') return true; }
    return false;
  }
  function unpersp(el){
    var p = el._plxPP; el._plxPP = null;
    if (p && --p._plxPN <= 0){ p._plxPN = 0; p.style.perspective = p._plxPO || ''; }
  }
  // the light: a soft glow pre-drawn once, inside a box clipped to the item's shape, that only slides
  function addSheen(el, soft){
    if (el._plxSheen || /^(IMG|VIDEO|CANVAS|INPUT|TEXTAREA|SELECT|svg|SVG|PICTURE)$/.test(el.tagName)) return;
    if (getComputedStyle(el).position === 'static'){ if (!staticSafe(el)) return; el.style.position = 'relative'; el._plxPos = 1; }
    var box = document.createElement('div'); box.className = 'plx-sheen' + (soft ? ' soft' : ''); box.setAttribute('aria-hidden', 'true');
    var i = document.createElement('i'); box.appendChild(i); el.appendChild(box);
    el._plxSheen = i; el._plxSheenBox = box; el._plxW = Math.round((el.offsetWidth || 100) * 0.35);
  }
  function park(el){
    if (!el._plxOn) return;
    el._plxOn = false; clearFx(el); unpersp(el);
    if (el._plxSheenBox){ el._plxSheenBox.remove(); el._plxSheenBox = el._plxSheen = null; if (el._plxPos){ el.style.position = ''; el._plxPos = 0; } }
    if (el._plxShadow){ el._plxShadow.remove(); el._plxShadow = null; }
    if (el._plxS && el._plxS[3] === 'video') videoSheen(false);
    var i = active.indexOf(el); if (i >= 0) active.splice(i, 1);
  }
  // the shadow copies its card's box once (and again when the size changes), then only slides
  function fitShadow(el){
    var sd = el._plxShadow; if (!sd) return;
    sd.style.left = el.offsetLeft + 'px'; sd.style.top = (el.offsetTop + 4) + 'px';
    sd.style.width = el.offsetWidth + 'px'; sd.style.height = el.offsetHeight + 'px';
    sd.style.borderRadius = getComputedStyle(el).borderRadius;
  }
  window.addEventListener('resize', function(){ active.forEach(function(el){ fitShadow(el); if (el._plxSheen) el._plxW = Math.round((el.offsetWidth || 100) * 0.35); el._plxK = null; }); fitVideo(); });

  // ---------- motion: a target from the sensor, a spring that follows it ----------
  var tx = 0, ty = 0, x = 0, y = 0, vx = 0, vy = 0;
  var lastT = 0, raf = 0, held = 0, listening = false, gotEvent = false, waitTimer = 0, dragging = false;
  var RANGE = 16;   // degrees from straight for the full movement
  function clamp(v){ return v < -1 ? -1 : v > 1 ? 1 : v; }
  function angle(){ var a = (screen.orientation && typeof screen.orientation.angle === 'number') ? screen.orientation.angle : (window.orientation || 0); return ((a % 360) + 360) % 360; }
  // The tilt is read as the phone's whole orientation (the browser's angles turned into one rotation, a quaternion)
  // and compared with a resting orientation. The raw angles flip around when the phone is held near upright (beta near
  // 90 degrees makes the other two jump), which is what made the tilt go wrong after a while; the rotation they
  // describe never jumps. Turning about the phone's own up-down line moves the screen sideways, tipping about its
  // side-to-side line moves it up and down, at any angle it is held. The resting orientation follows the phone slowly,
  // so wherever it is held becomes the middle after a few seconds (quickly after a big change, like lying down; this
  // also soaks up the compass drift some phones have), and Recenter (the button, a two-finger tap, coming back to the
  // app, turning the phone) makes the way it is held right now the middle.
  var D2R = Math.PI / 180, rest = null, RR = RANGE * D2R;
  function qmul(p, r){ return [p[0]*r[0] - p[1]*r[1] - p[2]*r[2] - p[3]*r[3], p[0]*r[1] + p[1]*r[0] + p[2]*r[3] - p[3]*r[2], p[0]*r[2] - p[1]*r[3] + p[2]*r[0] + p[3]*r[1], p[0]*r[3] + p[1]*r[2] - p[2]*r[1] + p[3]*r[0]]; }
  function quat(e){
    var a = (e.alpha || 0) * D2R / 2, b = e.beta * D2R / 2, g = e.gamma * D2R / 2;
    return qmul(qmul([Math.cos(a), 0, 0, Math.sin(a)], [Math.cos(b), Math.sin(b), 0, 0]), [Math.cos(g), 0, Math.sin(g), 0]);
  }
  function qnorm(v){ var l = Math.sqrt(v[0]*v[0] + v[1]*v[1] + v[2]*v[2] + v[3]*v[3]) || 1; return [v[0]/l, v[1]/l, v[2]/l, v[3]/l]; }
  function onTilt(e){
    if (e.beta == null || e.gamma == null) return;
    if (!gotEvent){ gotEvent = true; note(''); }
    sensorN++;
    var u = quat(e);
    var now = performance.now(), dt = lastT ? Math.min(0.25, (now - lastT) / 1000) : 0; lastT = now;
    if (!rest){ rest = u; fx.v = fy.v = null; }
    var dot = rest[0]*u[0] + rest[1]*u[1] + rest[2]*u[2] + rest[3]*u[3];
    if (dot < 0){ u = [-u[0], -u[1], -u[2], -u[3]]; dot = -dot; }
    // follows slowly while it is a small tilt to look; the further off, the quicker (a new grip settles in about a second)
    var off = 2 * Math.acos(Math.min(1, dot)) / D2R, tau = off < 6 ? 3 : off > 14 ? 0.35 : 3 - 2.65 * (off - 6) / 8;
    var k = 1 - Math.exp(-dt / tau);
    rest = qnorm([rest[0] + (u[0] - rest[0]) * k, rest[1] + (u[1] - rest[1]) * k, rest[2] + (u[2] - rest[2]) * k, rest[3] + (u[3] - rest[3]) * k]);
    if (dragging) return;
    // the turn from the resting orientation, in the phone's own frame
    var rel = qmul([rest[0], -rest[1], -rest[2], -rest[3]], u); if (rel[0] < 0) rel = [-rel[0], -rel[1], -rel[2], -rel[3]];
    var dx = 2 * rel[2], dy = 2 * rel[1], a = angle(), ax, ay;
    if (a === 90){ ax = dy; ay = -dx; } else if (a === 270){ ax = -dy; ay = dx; } else if (a === 180){ ax = -dx; ay = -dy; } else { ax = dx; ay = dy; }
    // a One Euro filter: steady when the phone is still (sensor noise never reaches the screen), quick when it moves
    tx = oneEuro(fx, Math.sin(clamp(ax / RR) * Math.PI / 2), dt);
    ty = oneEuro(fy, Math.sin(clamp(ay / RR) * Math.PI / 2), dt);
    kick();
  }
  // makes the way the phone is held right now the middle; the screen glides back to center
  function recenter(say){
    rest = null; fx.v = fy.v = null; tx = ty = 0; kick();
    if (say){ try { if (window.ppToast) window.ppToast('Tilt recentered'); } catch(e){} }
  }
  // a quick two-finger tap anywhere recenters (not on the video, where a two-finger tap has its own action)
  var tf = null;
  document.addEventListener('touchstart', function(e){
    if (!want) return;
    if (e.touches.length === 2){ var t0 = e.touches[0], t1 = e.touches[1];
      tf = (e.target && e.target.closest && e.target.closest('#video-wrap, canvas, input, textarea, .pp-peq, #pp-game, #pp-tut')) ? null :
        { t: performance.now(), p: [t0.clientX, t0.clientY, t1.clientX, t1.clientY] }; }
    else if (e.touches.length > 2) tf = null;
  }, { passive: true, capture: true });
  document.addEventListener('touchmove', function(e){
    if (!tf || e.touches.length < 2) return;
    var t0 = e.touches[0], t1 = e.touches[1], p = tf.p;
    if (Math.abs(t0.clientX - p[0]) + Math.abs(t0.clientY - p[1]) > 14 || Math.abs(t1.clientX - p[2]) + Math.abs(t1.clientY - p[3]) > 14) tf = null;
  }, { passive: true, capture: true });
  document.addEventListener('touchend', function(e){
    if (!tf || e.touches.length) return;
    var ok = performance.now() - tf.t < 350; tf = null;
    if (ok && running()) recenter(true);
  }, { passive: true, capture: true });
  var fx = { v: null, d: 0 }, fy = { v: null, d: 0 };
  function lp(cut, dt){ var r = 2 * Math.PI * cut * dt; return r / (r + 1); }
  function oneEuro(f, v, dt){
    if (f.v == null || !dt){ f.v = v; f.d = 0; return v; }
    f.d += lp(1, dt) * ((v - f.v) / dt - f.d);
    f.v += lp(1.6 + 1.4 * Math.abs(f.d), dt) * (v - f.v);
    return f.v;
  }
  function kick(){ if (!raf && active.length && (listening || dragging || x || y || vx || vy)) raf = requestAnimationFrame(frame); }

  var prevF = 0, slow = 0, quick = 0, ema = 16.7, lastMs = 0, frameN = 0, frameMsSum = 0, frameMsMax = 0, updN = 0, sensorN = 0;
  var K = 260, C = 2 * 0.7 * Math.sqrt(260);   // spring: quick, with a slight overshoot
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
    frameN++; frameMsSum += ms; if (ms > frameMsMax) frameMsMax = ms; updN += updates;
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
  // each moving element gets a new value only when it changes by a quarter pixel (or a tenth of a degree)
  function q(v, step){ return Math.round(v / step) * step; }
  function draw(){
    updates = 0;
    // on the video player the controls move at 30%
    var vid = document.body.classList.contains('pl-video') && document.body.hasAttribute('data-pl-player');
    var S = strength * PX * (vid ? 0.3 : 1), m = Math.min(1, Math.sqrt(x * x + y * y)), rs = Math.min(1.5, strength);
    var vOn = videoOn && vid, A = 10 * strength;
    for (var i = 0; i < active.length; i++){
      var el = active[i], s = el._plxS;
      if (s[3] === 'video'){
        var vx2 = vOn ? q(-x * A, 0.25) : 0, vy2 = vOn ? q(-y * A, 0.25) : 0, vd = vOn ? q(m * s[2] * rs, 0.1) : 0;
        var vk = vx2 + ',' + vy2 + ',' + (vOn ? vz : 1) + ',' + vd;
        if (el._plxK !== vk){
          el._plxK = vk;
          if (vOn) setFx(el, { translate: vx2 + 'px ' + vy2 + 'px', scale: String(vz), rotate: vd > 0 ? (-y).toFixed(3) + ' ' + (x + 0.0001).toFixed(3) + ' 0 ' + vd.toFixed(1) + 'deg' : '0deg' });
          else clearFx(el), el._plxK = vk;
        }
        continue;
      }
      var px = q(x * el._plxD * S, 0.25), py = q(y * el._plxD * S, 0.25);
      var deg = el._plxR ? q(m * el._plxR * rs, 0.1) : 0;
      var k = px + ',' + py + ',' + deg;
      if (el._plxK === k) continue;
      el._plxK = k;
      var kf = { translate: px + 'px ' + py + 'px' };
      if (el._plxR) kf.rotate = deg > 0 ? (-y).toFixed(3) + ' ' + (x + 0.0001).toFixed(3) + ' 0 ' + deg.toFixed(1) + 'deg' : '0deg';
      setFx(el, kf);
      if (el._plxSheenBox && el._plxSheenBox.parentNode !== el) el.appendChild(el._plxSheenBox);   // its picture was redrawn
      if (el._plxSheen) setFx(el._plxSheen, { translate: q(-x * el._plxW, 0.5) + 'px ' + q(-y * el._plxW, 0.5) + 'px' });
      if (el._plxShadow){ var sd = (el._plxD - 1.7 * s[1]) * S; setFx(el._plxShadow, { translate: q(x * sd, 0.25) + 'px ' + q(y * sd, 0.25) + 'px' }); }
    }
    var vdeg = 4 * Math.min(1.5, strength);
    if (vOn){
      nativeVideo(-x * A, -y * A, vz, -y * m * vdeg, x * m * vdeg);
      if (videoSheen(true)){ var sk = q(-x * vshW, 0.5) + 'px ' + q(-y * vshW, 0.5) + 'px'; if (vsh._plxK !== sk){ vsh._plxK = sk; setFx(vsh, { translate: sk }); } }
    } else {
      if (nvLast && nvLast !== '0,0,1.0000,0.0,0.0') nativeVideo(0, 0, 1, 0, 0);
      if (vshBox) videoSheen(false);
    }
  }
  // the light across the video: a layer in the video box over the picture (the phone's own video sits under the page,
  // so it shows there too) and under the subtitles and controls. Made once, then it only slides.
  var vsh = null, vshBox = null, vshW = 0;
  function videoSheen(on){
    if (!on){ if (vshBox){ clearFx(vsh); vshBox.remove(); vshBox = vsh = null; } return false; }
    var wrap = document.getElementById('video-wrap'); if (!wrap) return false;
    if (vshBox && vshBox.parentNode === wrap) return true;
    var after = document.getElementById('memc-canvas') || document.getElementById('video-el'); if (!after || after.parentNode !== wrap) return false;
    vshBox = document.createElement('div'); vshBox.className = 'plx-vsheen'; vshBox.setAttribute('aria-hidden', 'true');
    var z = 0; ['video-el', 'video-delay-canvas', 'memc-canvas'].forEach(function(id){ var e = document.getElementById(id); if (e){ var n = parseInt(getComputedStyle(e).zIndex, 10); if (n > z) z = n; } });
    if (z) vshBox.style.zIndex = String(z);
    vsh = document.createElement('i'); vshBox.appendChild(vsh);
    wrap.insertBefore(vshBox, after.nextSibling);
    vshW = Math.round((wrap.offsetWidth || 400) * 0.3);
    return true;
  }
  // the video's zoom: just enough to hide the edges at the largest offset (worked out on start and resize only)
  var vz = 1;
  function fitVideo(){
    var wrap = document.getElementById('video-wrap'), r = wrap ? wrap.getBoundingClientRect() : null;
    var A = 10 * strength, h = r && r.width ? Math.min(r.width, r.height) : 400;
    vz = +(1 + 2.2 * A / Math.max(120, h)).toFixed(4); active.forEach(function(el){ if (el._plxS[3] === 'video') el._plxK = null; });
  }
  // On the phone, with the native video player, the picture is drawn by the app under the page, where the page can't
  // move it: the same offset and zoom go to the app's renderer (at most once a frame, only when they change).
  var nvLast = '', nvAt = 0;
  function nativeVideo(px, py, z, rx, ry){
    var P = window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.PPPlayer;
    if (!P || !P.setVideoParallax) return;
    var d = window.devicePixelRatio || 1, k = Math.round(px * d) + ',' + Math.round(py * d) + ',' + z.toFixed(4) + ',' + rx.toFixed(1) + ',' + ry.toFixed(1);
    var t = performance.now(); if (k === nvLast || (t - nvAt < 12 && !(px === 0 && py === 0))) return;
    nvLast = k; nvAt = t;
    try { var r = P.setVideoParallax({ dx: Math.round(px * d), dy: Math.round(py * d), s: z, rx: +rx.toFixed(2), ry: +ry.toFixed(2) }); if (r && r.catch) r.catch(function(){}); } catch(e){}
  }
  function down(e){ if (e && e.target && e.target.closest && e.target.closest('.plx-pv')) return; held++; }
  function up(){ setTimeout(function(){ held = Math.max(0, held - 1); if (!held) kick(); }, 120); }

  // ---------- on and off ----------
  function running(){ return want && !document.body.classList.contains('pc-edit') && !calmQ.matches && !document.hidden && !ppPodOn(); }
  function listen(on){
    if (on === listening) return;
    listening = on;
    if (on){
      rest = null; lastT = 0; fx.v = fy.v = null;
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
  document.addEventListener('visibilitychange', apply); window.addEventListener('pppodcover', apply);
  window.addEventListener('pcedit', apply);   // My player's editor: nothing drifts away from its outline
  if (calmQ.addEventListener) calmQ.addEventListener('change', apply); else if (calmQ.addListener) calmQ.addListener(apply);
  window.addEventListener('orientationchange', function(){ recenter(false); });
  if (screen.orientation && screen.orientation.addEventListener) screen.orientation.addEventListener('change', function(){ recenter(false); });
  document.addEventListener('visibilitychange', function(){ if (!document.hidden) recenter(false); });

  // ---------- its options, on its page in Settings > Features: switch, strength and a live preview you can also drag ----------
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
        '<label class="plx-mrow"><span>Show meter (frames per second, frame time, items moving, sensor rate)</span><input type="checkbox" id="plx-meter-toggle"></label>' +
        '<div class="plx-mrow"><span>Tilt off-center? Recenter makes the way you hold the phone now the middle (a two-finger tap does it too).</span><button type="button" class="pill-btn" id="plx-recenter">Recenter</button></div>' +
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
      active.forEach(function(el){ el._plxK = null; }); fitVideo(); draw();
    });
    row.querySelector('#plx-recenter').addEventListener('click', function(){ recenter(true); });
    var mcb = row.querySelector('#plx-meter-toggle');
    mcb.checked = rd('ppParallaxMeterV1') === '1'; meter(mcb.checked);
    mcb.addEventListener('change', function(){ wr('ppParallaxMeterV1', mcb.checked ? '1' : '0'); meter(mcb.checked); });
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
  // the meter: real numbers from the phone, four times a second
  var meterEl = null, meterT = 0;
  function meter(on){
    clearInterval(meterT); meterT = 0;
    if (!on){ if (meterEl){ meterEl.remove(); meterEl = null; } return; }
    if (!meterEl){ meterEl = document.createElement('div'); meterEl.id = 'plx-meter'; meterEl.setAttribute('aria-hidden', 'true'); document.body.appendChild(meterEl); }
    var t0 = performance.now();
    function tick(){
      var t = performance.now(), sec = (t - t0) / 1000; t0 = t;
      var fps = frameN / sec, avg = frameN ? frameMsSum / frameN : 0;
      meterEl.textContent = (!running() ? 'parallax off' : frameN ? 'moving ' + fps.toFixed(0) + ' fps' : 'still (no work)') + '\n' +
        (frameN ? 'frame ' + avg.toFixed(1) + ' ms avg, ' + frameMsMax.toFixed(0) + ' ms worst\n' : '') +
        'moving items ' + active.length + ' (step ' + tier + ' of 2)\n' +
        'updates ' + (frameN ? (updN / frameN).toFixed(0) : 0) + ' a frame, work ' + lastMs.toFixed(2) + ' ms\n' +
        'sensor ' + (sensorN / sec).toFixed(0) + ' a second';
      frameN = 0; frameMsSum = 0; frameMsMax = 0; updN = 0; sensorN = 0;
    }
    tick(); meterT = setInterval(tick, 250);
  }
  if (!build()){ var tries = 0, iv = setInterval(function(){ if (build() || ++tries > 40) clearInterval(iv); }, 500); }
  apply();
  // for checking on a phone (console): tier, how many move, and the last frame's drawing time in ms
  window.__ppParallax = { tier: function(){ return tier; }, active: function(){ return active.length; }, drawMs: function(){ return lastMs; }, tilt: function(){ return [tx, ty, x, y]; } };
})();
