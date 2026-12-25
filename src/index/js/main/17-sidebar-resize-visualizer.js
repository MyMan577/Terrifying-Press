  // ---------- Sidebar resize / expand-to-fullscreen ----------
  (function initSidebarResize(){
    const appEl = document.getElementById('app');
    const sidebarEl = document.getElementById('sidebar');
    const handle = document.getElementById('sidebar-resize-handle');
    const SIDEBAR_WIDTH_KEY = 'playerSidebarWidth';
    const SIDEBAR_HEIGHT_KEY = 'playerSidebarHeight';
    const MIN_WIDTH = 240;
    const MIN_HEIGHT = 180;

    function isNarrow(){ return window.matchMedia('(max-width: 720px)').matches; }

    function applyWidth(px){
      appEl.style.gridTemplateColumns = px + 'px 1fr';
      resizeCanvas();
    }
    function applyHeight(px){
      sidebarEl.style.height = px + 'px';
      sidebarEl.style.maxHeight = px + 'px';
    }

    function loadWidth(){
      try {
        const v = parseInt(localStorage.getItem(SIDEBAR_WIDTH_KEY), 10);
        if (v && v >= MIN_WIDTH) applyWidth(Math.min(v, window.innerWidth - 80));
      } catch(e){}
    }
    function loadHeight(){
      try {
        const v = parseInt(localStorage.getItem(SIDEBAR_HEIGHT_KEY), 10);
        // A size dragged in an older version could leave the track list a sliver; keep it between a quarter and
        // three quarters of the screen.
        if (v && v >= MIN_HEIGHT) applyHeight(Math.max(Math.round(window.innerHeight * 0.25), Math.min(v, Math.round(window.innerHeight * 0.75))));
      } catch(e){}
    }

    // A width picked while wide (inline grid-template-columns) or a height
    // picked while narrow (inline sidebar max-height) is only meaningful in
    // the layout it was set for - left in place across a rotation, it fights
    // the other layout's own CSS (e.g. portrait's single-column grid rule
    // can't win against a leftover desktop column width, since inline style
    // always beats a stylesheet rule of equal or lesser specificity). Clear
    // whichever one doesn't apply to the current layout and reapply the
    // other from its saved value every time the breakpoint is crossed.
    let wasNarrow = isNarrow();
    function reconcileLayout(){
      const narrow = isNarrow();
      if (narrow === wasNarrow) return;
      wasNarrow = narrow;
      if (narrow){
        appEl.style.gridTemplateColumns = '';
        loadHeight();
      } else {
        sidebarEl.style.height = '';
        sidebarEl.style.maxHeight = '';
        loadWidth();
      }
    }
    window.addEventListener('resize', reconcileLayout);
    window.addEventListener('orientationchange', () => setTimeout(reconcileLayout, 60));

    if (isNarrow()) loadHeight(); else loadWidth();

    // --- Drag to resize (desktop side handle / portrait bottom handle) ---
    let dragging = false;
    handle.addEventListener('pointerdown', (e) => {
      dragging = true;
      handle.classList.add('active');
      handle.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    handle.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      if (isNarrow()){
        const rect = sidebarEl.getBoundingClientRect();
        const max = Math.round(window.innerHeight * 0.75);
        const h = Math.max(Math.max(MIN_HEIGHT, Math.round(window.innerHeight * 0.25)), Math.min(e.clientY - rect.top, max));
        applyHeight(h);
      } else {
        const max = window.innerWidth - 80;
        const w = Math.max(MIN_WIDTH, Math.min(e.clientX, max));
        applyWidth(w);
      }
    });
    function endDrag(e){
      if (!dragging) return;
      dragging = false;
      handle.classList.remove('active');
      try {
        if (isNarrow()){
          const h = sidebarEl.getBoundingClientRect().height;
          localStorage.setItem(SIDEBAR_HEIGHT_KEY, String(Math.round(h)));
        } else {
          const w = sidebarEl.getBoundingClientRect().width;
          localStorage.setItem(SIDEBAR_WIDTH_KEY, String(Math.round(w)));
        }
      } catch(err){ if (typeof ppCaught === "function") ppCaught(err); }
    }
    handle.addEventListener('pointerup', endDrag);
    handle.addEventListener('pointercancel', endDrag);

  })();

  let vizSensitivity = 1;       // effective multiplier currently in use (0.25 - 2.5)
  let globalVizSensitivity = 1; // universal ("all songs") sensitivity, kept aside while an override is active
  let trackVizSensOverrideActive = false;
  const TRACK_VIZ_SENS_KEY = 'playerTrackVizSensitivity';

  function loadTrackVizSensitivities(){
    try { return JSON.parse(localStorage.getItem(TRACK_VIZ_SENS_KEY)) || {}; }
    catch(e){ return {}; }
  }
  function saveTrackVizSensOverride(dbId, value){
    const all = loadTrackVizSensitivities();
    if (value == null) delete all[dbId];
    else all[dbId] = value;
    try { localStorage.setItem(TRACK_VIZ_SENS_KEY, JSON.stringify(all)); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); }
  }
  function getSavedTrackVizSens(dbId){
    const v = loadTrackVizSensitivities()[dbId];
    return typeof v === 'number' ? v : null; // null = no override for this track
  }

  // ---------- Visualizer ----------
  // 64 bars, mirrored left/right: bass at the top of the ring, treble at the bottom, so a kick is one clear
  // bulge instead of two or three random bars. Bands are spaced by pitch (log), 40 Hz - 14 kHz. The old layout
  // split the spectrum almost evenly by frequency, which gave everything below ~1.2 kHz (kick, bass, most of a
  // voice) a single bar and spent the other 47 on treble hiss.
  const VIZ_BANDS = 32;
  const vizLevel = new Float32Array(VIZ_BANDS);   // what is drawn, 0..1
  const vizAvg = new Float32Array(VIZ_BANDS);     // slow average per band: hits are measured against it
  // Each band's own range in this song: lo follows its quiet moments, hi its loud ones. A bar shows where the band is
  // inside that range, so a loud, steady (compressed) song still moves instead of sitting at one height.
  const vizLo = new Float32Array(VIZ_BANDS), vizHi = new Float32Array(VIZ_BANDS); let vizRangeT = 0;
  const vizGroup = new Float32Array(VIZ_BANDS);   // level of a bar together with its neighbors (for the glow)
  const VIZ_BASS = 9;                             // the lowest bands (to about 200 Hz) get extra weight
  let vizBandPos = null, vizBandPosFor = '';      // [first bin, last bin] (fractional) per band
  let vizBassAvg = 0, vizPulse = 0, vizBeatAt = 0, vizWave = 0, vizScaleSet = '';
  const vizWaves = [];                            // 'pulse' style: several rings can be traveling at once
  const vizBandV = new Float32Array(VIZ_BANDS);  // each band's raw level this frame (for the beat tracker)
  // style: bars | blocks | pulse | wave | scope | disc3d (see 17b) | off.  haptics: 0 off, 1 light, 2 strong
  // Off draws nothing (the kick still vibrates and the Visualizer widget still gets its levels).
  const VIZ_STYLES = ['bars', 'blocks', 'pulse', 'wave', 'scope', 'disc3d', 'off'];
  // cover: ring (round cover, visualizer around it) | square (whole cover, bars round its edges) | below (whole cover, bars under it)
  const VIZ_PRES = ['ring', 'square', 'below'];
  let vizStyle = 'bars', hapticBass = 0, vizPres = 'ring';
  try { const v = localStorage.getItem('ppVizStyle'); if (VIZ_STYLES.includes(v)) vizStyle = v; } catch(e){}
  try { const v = localStorage.getItem('ppVizPres'); if (VIZ_PRES.includes(v)) vizPres = v; } catch(e){}
  // Square and Bars below show the whole picture in its own shape: a wide video frame gets a wide box, a tall poster a
  // tall one, album art a square. vizArtW / vizArtH are the box's size as a share of the cover area (the canvas reads them).
  let vizArtW = 0.72, vizArtH = 0.72;
  // Spin (Visualizer > Spin the bars): the bars slowly travel round the cover (Ring, Square) or along the row (Bars
  // below), and a kick gives them a push. vizSpinPh is how far round, in laps (0..1). Off: they stay put.
  let vizSpinOn = true, vizSpinPh = 0, vizSpinV = 0, vizSpinT = 0;
  try { vizSpinOn = localStorage.getItem('ppVizSpin') !== '0'; } catch(e){}
  // Visualizer > Cover thumps with the beat: off keeps the cover still in every layout (no kick scale on the cover, no
  // Breathes with the bass in Artwork, no swelling ring or 3D disc). body.viz-no-thump tells the layouts' CSS and scripts.
  // Visualizer > Show round videos: in the music layouts a video takes the cover's place; the visualizer is drawn round
  // it only when this is on (off by default). pp-layout-viz.js reads it from __ppVizLevels().video.
  let vizVideo = false;
  try { vizVideo = localStorage.getItem('ppVizVideo') === '1'; } catch(e){}
  let vizThump = true;
  try { vizThump = localStorage.getItem('ppVizThump') !== '0'; } catch(e){}
  document.body.classList.toggle('viz-no-thump', !vizThump);
  function vizSpin(){
    const now = performance.now(), dts = Math.min(0.1, (now - (vizSpinT || now)) / 1000); vizSpinT = now;
    if (!vizSpinOn){ vizSpinPh = vizSpinV = 0; return; }
    vizSpinV = vizSpinV * Math.exp(-dts * 1.5) + (vizWave > 0 && vizWave < 0.05 ? 0.25 : 0);   // a kick's push, fading
    vizSpinPh = (vizSpinPh + dts * (0.012 + vizSpinV)) % 1;
  }
  function vizFitArt(){
    const ring = document.getElementById('art-ring'), img = document.getElementById('art-img');
    if (!ring) return;
    if (vizPres === 'ring'){ ring.style.inset = ''; ring.style.borderRadius = ''; return; }
    const shown = img && img.style.display !== 'none' && img.naturalWidth > 0 && img.naturalHeight > 0;
    const cut = shown && window.PPThumbs ? PPThumbs.trim(img) : null;        // bars around the picture are not part of it
    const A = shown ? img.naturalWidth * (cut ? cut.w : 1) / (img.naturalHeight * (cut ? cut.h : 1)) : 1;
    const M = vizPres === 'square' ? 0.72 : 0.74;                 // the largest the picture may be, as a share of the box
    const w = A >= 1 ? M : M * A, h = A >= 1 ? M / A : M;
    vizArtW = w; vizArtH = h;
    const pc = v => (v * 100).toFixed(3) + '%';
    if (vizPres === 'square') ring.style.inset = pc((1 - h) / 2) + ' ' + pc((1 - w) / 2);
    else ring.style.inset = pc(Math.max(0, 0.74 - h)) + ' ' + pc((1 - w) / 2) + ' 26% ' + pc((1 - w) / 2);   // sits right on top of the bars
    const px = (vizWrap.clientWidth || 300) * Math.min(w, h) * 0.06;
    ring.style.borderRadius = px.toFixed(1) + 'px';
  }
  { const img = document.getElementById('art-img'); if (img) img.addEventListener('load', vizFitArt); }
  addEventListener('resize', () => vizFitArt());
  function vizApplyPres(){
    vizWrap.classList.toggle('pres-square', vizPres === 'square');
    vizWrap.classList.toggle('pres-below', vizPres === 'below');
    vizFitArt();
    vizWrap.classList.toggle('viz-off', vizStyle === 'off');
    const note = document.getElementById('viz-pres-note');
    if (note) note.style.display = vizPres !== 'ring' && !['bars', 'blocks', 'off'].includes(vizStyle) ? '' : 'none';
  }
  try { hapticBass = Math.max(0, Math.min(2, parseInt(localStorage.getItem('ppHapticBass'), 10) || 0)); } catch(e){}
  (function(){
    const styleSeg = document.getElementById('viz-style-seg'), hapSeg = document.getElementById('viz-haptic-seg'), presSeg = document.getElementById('viz-pres-seg');
    const paint = () => {
      // a layout other than Disc draws only some styles (pp-layout-viz.js): the one it actually draws is lit
      const eff = window.PPLayoutViz ? PPLayoutViz.style(vizStyle) : vizStyle;
      styleSeg.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === eff));
      if (presSeg) presSeg.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === vizPres));
      vizApplyPres();
      hapSeg.querySelectorAll('button').forEach(b => b.classList.toggle('on', +b.dataset.v === hapticBass));
    };
    styleSeg.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      vizStyle = VIZ_STYLES.includes(b.dataset.v) ? b.dataset.v : 'bars';
      if (vizStyle === 'disc3d' && !v3Init()) vizStyle = 'bars';     // no WebGL: stay on the plain bars
      try { localStorage.setItem('ppVizStyle', vizStyle); } catch(x){ if (typeof ppCaught === "function") ppCaught(x); }
      vizIdle = false;                                                // draw the new style even while paused
      if (vizStyle === 'off'){ vizSetMode('off'); v3Tilt(false); vizSetDiscScale(1); vizC.clearRect(0, 0, vizC.canvas.width, vizC.canvas.height); }
      paint();
    });
    // for a look that belongs to a song (pp-looks.js)
    window.__ppVizStyle = v => { if (v && v !== vizStyle){ const b = styleSeg.querySelector('button[data-v="' + v + '"]'); if (b) b.click(); } return vizStyle; };
    window.__ppVizStyles = () => [...styleSeg.querySelectorAll('button[data-v]')].map(b => [b.dataset.v, b.textContent.trim()]);
    if (presSeg) presSeg.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      vizPres = VIZ_PRES.includes(b.dataset.v) ? b.dataset.v : 'ring';
      try { localStorage.setItem('ppVizPres', vizPres); } catch(x){ if (typeof ppCaught === "function") ppCaught(x); }
      vizIdle = false;
      paint();
    });
    { const spinTog = document.getElementById('viz-spin-toggle');
      const videoTog = document.getElementById('viz-video-toggle');
      if (videoTog){ videoTog.checked = vizVideo; videoTog.addEventListener('change', () => {
        vizVideo = videoTog.checked;
        try { localStorage.setItem('ppVizVideo', vizVideo ? '1' : '0'); } catch(x){ if (typeof ppCaught === "function") ppCaught(x); }
        vizIdle = false; if (window.PPLayoutViz) PPLayoutViz.refresh(); }); }
      const thumpTog = document.getElementById('viz-thump-toggle');
      if (thumpTog){ thumpTog.checked = vizThump; thumpTog.addEventListener('change', () => {
        vizThump = thumpTog.checked; document.body.classList.toggle('viz-no-thump', !vizThump);
        try { localStorage.setItem('ppVizThump', vizThump ? '1' : '0'); } catch(x){ if (typeof ppCaught === "function") ppCaught(x); }
        if (!vizThump) vizSetDiscScale(1);
        vizIdle = false; }); }
      if (spinTog){ spinTog.checked = vizSpinOn; spinTog.addEventListener('change', () => { vizSpinOn = spinTog.checked; try { localStorage.setItem('ppVizSpin', vizSpinOn ? '1' : '0'); } catch(x){ if (typeof ppCaught === "function") ppCaught(x); } vizIdle = false; }); } }
    hapSeg.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      hapticBass = +b.dataset.v; try { localStorage.setItem('ppHapticBass', String(hapticBass)); } catch(x){ if (typeof ppCaught === "function") ppCaught(x); }
      paint();
      if (hapticBass && navigator.vibrate){ try { navigator.vibrate(hapticBass === 2 ? 30 : 14); } catch(x){} }   // feel what was picked
    });
    paint();
    window.__ppVizPaint = paint;
    // Timing: only the native player can be shifted (the page's own is timed by vizTapTime).
    const trimRow = document.getElementById('viz-trim-row'), trim = document.getElementById('viz-trim'), trimVal = document.getElementById('viz-trim-value');
    if (trimRow && PPNative.enabled && PPNative.vizTrim){
      const show = (v) => { trimVal.textContent = v === 0 ? 'Automatic' : (v > 0 ? v + ' ms later' : -v + ' ms earlier'); };
      window.__ppVizTrimPaint = () => { trim.value = PPNative.vizTrim(); show(PPNative.vizTrim()); };   // the timing test changed it
      trimRow.style.display = '';
      trim.value = PPNative.vizTrim(); show(PPNative.vizTrim());
      trim.addEventListener('input', () => { const v = parseInt(trim.value, 10) || 0; show(v); PPNative.setVizTrim(v); });
      ppPresetRow({ after: trim, key: 'ppPresetVizTrim', unit: 'ms', def: 100, min: -300, max: 300, step: 10, title: 'Visualizer timing preset (ms)',
        get: () => PPNative.vizTrim(), set: (v) => { trim.value = v; show(v); PPNative.setVizTrim(v); } });
    }
  })();
  let vizRgb = [110, 231, 208], vizRgbAt = 0;

  function vizBandBins(nBins, sampleRate){
    const binHz = sampleRate / (nBins * 2), lo = 40, hi = Math.min(14000, sampleRate * 0.45), out = [];
    for (let k = 0; k <= VIZ_BANDS; k++) out.push(lo * Math.pow(hi / lo, k / VIZ_BANDS) / binHz);
    return out;
  }
  // Loudest point of the spectrum between two (fractional) bins. Low bands are narrower than one bin, so the
  // value is interpolated there; averaging wide bands would water a single loud note down.
  function vizBandPeak(raw, a, b){
    const at = (x) => { const i = Math.max(0, Math.min(raw.length - 2, Math.floor(x))), f = Math.max(0, Math.min(1, x - i)); return raw[i] * (1 - f) + raw[i + 1] * f; };
    let m = Math.max(at(a), at(b), at((a + b) / 2));
    for (let i = Math.ceil(a); i <= Math.floor(b) && i < raw.length; i++) if (raw[i] > m) m = raw[i];
    return m / 255;
  }
  function vizAccent(now){
    if (now - vizRgbAt < 1000) return vizRgb;
    vizRgbAt = now;
    try {
      const m = /^#?([0-9a-f]{6})$/i.exec(getComputedStyle(document.getElementById('viz-wrap') || document.body).getPropertyValue('--accent').trim());   // a theme sets it on <body>, a song's look (pp-looks.js) here too
      if (m){ const n = parseInt(m[1], 16); vizRgb = [n >> 16, (n >> 8) & 255, n & 255]; }
    } catch(e){ if (typeof ppCaught === "function") ppCaught(e); }
    return vizRgb;
  }
  function vizSetDiscScale(s){
    // steps of 0.001: under half a dot of the screen at the cover's edge
    const v = s > 1.0005 ? s.toFixed(3) : '';
    if (v === vizScaleSet) return;
    vizScaleSet = v;
    // A held animation moved to its place, instead of a style: nothing that watches the page's styles wakes up for it,
    // and the cover keeps the picture it was drawn with (redrawing it at every size was most of the work here).
    try {
      clearTimeout(vizScaleOff);
      if (!v){ if (vizScaleAn){ vizScaleAn.currentTime = 0; vizScaleOff = setTimeout(() => { if (vizScaleAn){ vizScaleAn.cancel(); vizScaleAn = null; } }, 3000); } return; }
      if (!vizScaleAn){ vizScaleAn = artRing.animate([{ scale: '1' }, { scale: '1.1' }], { duration: 1000, fill: 'both' }); vizScaleAn.pause(); }
      vizScaleAn.currentTime = (+v - 1) * 10000;
    } catch(e){ if (typeof ppCaught === "function") ppCaught(e); }
  }
  let vizScaleAn = null, vizScaleOff = 0;

  // Not drawn while the canvas is off screen (sidebar full screen, app in the background): offsetParent is
  // null whenever an ancestor is display:none.
  // The player-style layout keeps the closed player page drawn but invisible (visibility:hidden), so offsetParent
  // alone said "visible" and the ring was drawn every frame behind Home and the Library, slowing their animations.
  let vizBoxAt = -1e9, vizBoxOn = false;
  function vizIsVisible(){
    if (window.ppLite) return false;   // Lite has no visualizer: nothing is drawn
    if (vizStyle === 'off' || ppUnder()) return false;
    const b = document.body;
    if (b.classList.contains('player-layout') && !b.hasAttribute('data-pl-player')) return false;
    if (window.PPLayoutViz && PPLayoutViz.owns()) return false;   // Artwork, Big cover, Up next, Turntable draw their own (pp-layout-viz.js)
    if (document.hidden || vizWrap.style.display === 'none') return false;
    // Whether anything round it is switched off is asked five times a second, not on every frame: the question makes the
    // page work out all its styles on the spot.
    const now = performance.now();
    if (now - vizBoxAt > 200){ vizBoxAt = now; vizBoxOn = vizWrap.offsetParent !== null; }
    return vizBoxOn;
  }
  // The levels the ring draws (32 bands, 0..1) and the kick, for the Visualizer widget and the layouts' own visualizer
  // (pp-layout-viz.js), with the chosen style, Spin, and when the last beat landed (a rAF time). Read only, never changed.
  window.__ppVizLevels = () => ({ bands: vizLevel, pulse: Math.min(1, vizPulse * vizSensitivity), style: vizStyle, video: vizVideo, spin: vizSpinOn, beatAt: vizBeatAt });
  // Where a style is drawn: bars, blocks, pulse, wave and scope on the graphics chip (pp-gl2d.js) when it can be used, the rest (and
  // everything, without WebGL) on the plain canvas. Each has a canvas of its own; the one in use is #viz, the other is hidden.
  let vizC = ctx, vizGC = null, vizGCTried = false;
  function vizTarget(st){
    let to = ctx;
    if (st === 'bars' || st === 'blocks' || st === 'pulse' || ((st === 'wave' || st === 'scope') && window.PPGL2D && PPGL2D.lines())){
      if (!vizGCTried){
        vizGCTried = true;
        const c = document.createElement('canvas'); c.id = 'viz-spare'; c.setAttribute('aria-hidden', 'true'); canvas.after(c);
        vizGC = window.PPGL2D ? window.PPGL2D(c) : null; if (!vizGC) c.remove();
      }
      if (vizGC && vizGC.ok) to = vizGC;
    }
    if (to !== vizC){
      vizC.clearRect(0, 0, vizC.canvas.width, vizC.canvas.height);
      vizC.canvas.id = 'viz-spare'; to.canvas.id = 'viz'; vizC = to;
    }
    if (vizC !== ctx) vizSyncCanvas(vizC.canvas);
  }
  // a color for the canvas in use: numbers for the graphics chip, the usual text for the plain canvas
  const vizCol = (r, g, b, a) => vizC !== ctx ? [r, g, b, a] : `rgba(${r},${g},${b},${a.toFixed(3)})`;
  let vizLast = 0, vizIdle = false, vizEverLive = false;
  // While there is nothing to draw it only looks again every 100 ms (250 ms with the app in the background), without
  // asking for a frame: each frame asked for makes the whole page check itself for changes.
  function vizNeeds(){
    const live = audioCtx && isPlaying && currentIndex !== -1, shown = vizIsVisible();
    const hapticOnly = !shown && live && !document.hidden && (hapticBass > 0 || (window.__ppVizWant || 0) > performance.now() - 700);
    return !((!shown && !hapticOnly) || (vizIdle && !live));
  }
  function vizWait(){ setTimeout(() => { if (vizNeeds()) requestAnimationFrame(drawViz); else vizWait(); }, ppPodOn() ? 500 : document.hidden ? 250 : 100); }
  function drawViz(ts){
    const vizLive = audioCtx && isPlaying && currentIndex !== -1;
    const vizShown = vizIsVisible();
    // Haptics follow the kick anywhere in the app, so the analysis keeps running (without drawing) while the
    // ring is off screen, as long as the app itself is on screen.
    // A Visualizer widget (pp-widgets.js) on Home or a page wants the levels too: it stamps __ppVizWant while it is on screen.
    const widgetWants = (window.__ppVizWant || 0) > performance.now() - 700;
    const hapticOnly = !vizShown && (hapticBass > 0 || widgetWants) && vizLive && !document.hidden;
    if ((!vizShown && !hapticOnly) || (vizIdle && !vizLive)){ vizLast = 0; vizWait(); return; }
    // Under PressPod only its own visualizer (15 pictures a second) or the haptics read the levels: no frames for that
    if (ppPodOn()) setTimeout(() => drawViz(performance.now()), hapticBass > 0 ? 30 : 60); else requestAnimationFrame(drawViz);
    // 60 fps: smooth falls and peaks without paying for 120. Lite and Focus draw at 30 (the motion is time-based, so it moves the same).
    // A layout's own visualizer (pp-layout-viz.js) is on screen though this canvas is not: full rate for it too.
    const layoutWants = (window.__ppVizLayoutWant || 0) > performance.now() - 700;
    if (ts - vizLast < ((hapticOnly && !layoutWants) || window.ppSaver ? 30 : 15)) return;
    const dt = vizLast ? Math.min(0.1, (ts - vizLast) / 1000) : 0.016;
    vizLast = ts;

    const w = canvas.width, h = canvas.height, S = Math.min(w, h);
    const cx = w / 2, cy = h / 2;

    let raw = null;
    if (vizLive){
      const g = currentGraph();
      vizTapTime(g);
      g.vizAnalyser.getByteFrequencyData(g.dataArray);
      raw = g.dataArray;
      // The native player's spectrum is at the song's own sample rate, not the page's: with the wrong one every
      // bar sat about 8% off its pitch on 44.1 kHz songs, and songs at different rates looked different.
      const vizSr = (PPNative.vizRate && PPNative.vizRate()) || audioCtx.sampleRate;
      const key = raw.length + '|' + vizSr;
      if (key !== vizBandPosFor){ vizBandPos = vizBandBins(raw.length, vizSr); vizBandPosFor = key; }
      vizEverLive = true;
    } else if (!vizEverLive){
      return; // never had data to show yet, nothing to draw or decay
    }

    // --- levels ---
    const kAvg = 1 - Math.exp(-dt / 0.9), kRise = 1 - Math.exp(-dt / 0.028), kFall = 1 - Math.exp(-dt / 0.19);
    let bass = 0;
    for (let k = 0; k < VIZ_BANDS; k++){
      let target = 0;
      if (raw){
        // v is on the analyser's dB scale (0 = -100 dB, 1 = -30 dB), tilted up toward the treble, which is
        // naturally much quieter than the bass.
        const v = Math.min(1, vizBandPeak(raw, vizBandPos[k], vizBandPos[k + 1]) * (1 + 0.42 * k / (VIZ_BANDS - 1)));
        vizBandV[k] = v;
        if (k < 7) bass += v / 7;
        // Two parts: how loud the band is (curved, so "fairly loud" is not already a full bar), plus how far it
        // just jumped above its own recent average. The jump is what makes hits, notes and syllables visible.
        // The average only feeds the jump term, so a steady loud band cannot creep up to full on its own.
        const hit = Math.max(0, v - vizAvg[k]);
        vizAvg[k] += (v - vizAvg[k]) * kAvg;
        // the band's range in this song: a new start (or a long silence) snaps it to the band; then the floor sinks
        // fast into quiet moments and creeps up slowly, the ceiling jumps up to peaks and creeps down slowly
        if (vizRangeT < 0.05){ vizLo[k] = v * 0.8; vizHi[k] = Math.max(v, vizLo[k] + 0.1); }
        vizLo[k] += (v - vizLo[k]) * (v < vizLo[k] ? 1 - Math.exp(-dt / 0.25) : 1 - Math.exp(-dt / 3));
        vizHi[k] += (v - vizHi[k]) * (v > vizHi[k] ? 1 - Math.exp(-dt / 0.03) : 1 - Math.exp(-dt / 2));
        vizLo[k] = Math.max(0, Math.min(vizLo[k], vizHi[k] - 0.16));     // a held note stays tall: the floor never climbs right up to it
        const span = Math.max(0.1, vizHi[k] - vizLo[k]), rel = Math.max(0, Math.min(1, (v - vizLo[k]) / span));
        const bassW = k < VIZ_BASS ? 1.3 - 0.3 * k / VIZ_BASS : 1;      // the bass is the star: taller and punchier
        // how loud the band is overall (a quiet band stays shorter) times where it is in its own range, plus the jumps
        target = Math.min(1, ((0.35 + 0.65 * v) * Math.pow(rel, 1.3) * 0.85 + hit * 2.2 * bassW) * bassW * vizSensitivity);
      } else {
        vizAvg[k] *= 1 - kAvg;
      }
      vizLevel[k] += (target - vizLevel[k]) * (target > vizLevel[k] ? kRise : kFall);
    }
    vizRangeT = raw && !(PPNative.vizWaiting && PPNative.vizWaiting()) ? vizRangeT + dt : 0;   // from the first real spectrum on

    // --- stems (if this song was split) and the beat (tracked and predicted, see 17b) ---
    const stems = vizStemsNow(dt);
    const beat = vizBeatStep(ts, raw ? vizBandV : null, stems);
    if (beat > 0){
      vizBeatAt = ts;
      vizPulse = Math.min(1, 0.5 + beat * 0.5);
      vizWave = 0.0001;
      vizWaves.push(0.0001); if (vizWaves.length > 4) vizWaves.shift();
      vizDraw3DBeat();
      if (hapticBass && navigator.vibrate && !document.hidden){
        try { navigator.vibrate(Math.round((hapticBass === 2 ? 34 : 16) * (0.6 + 0.4 * vizPulse))); } catch(e){}
      }
    }
    if (raw) vizBassAvg += (bass - vizBassAvg) * (1 - Math.exp(-dt / 0.35));
    vizPulse *= Math.exp(-dt / 0.14);
    if (vizWave > 0){ vizWave += dt / 0.45; if (vizWave >= 1) vizWave = 0; }
    for (let i = vizWaves.length - 1; i >= 0; i--){ vizWaves[i] += dt / 0.7; if (vizWaves[i] >= 1) vizWaves.splice(i, 1); }
    const pulse = Math.min(1, vizPulse * vizSensitivity);
    vizSetDiscScale(vizStyle === 'off' || !vizThump ? 1 : 1 + pulse * 0.05);   // the disc thumps with the kick (unless turned off)

    let maxLv = 0;
    for (let k = 0; k < VIZ_BANDS; k++) if (vizLevel[k] > maxLv) maxLv = vizLevel[k];
    vizIdle = !raw && maxLv < 0.004 && vizPulse < 0.01;
    if (!vizShown){ v3Tilt(false); return; }
    if (vizStyle === 'disc3d' && v3.failed) vizStyle = 'bars';
    // Square and Bars below draw bars or blocks; the round styles need the round cover
    const st = vizPres === 'ring' ? vizStyle : (vizStyle === 'blocks' ? 'blocks' : 'bars');
    const wantsWave = st === 'wave' || st === 'scope';
    if (wantsWave) vizReadWave(raw ? currentGraph() : null, !!raw, dt);
    vizSetMode(st);
    if (st !== 'disc3d') v3Tilt(false);

    // --- draw ---
    vizTarget(st);
    vizC.clearRect(0, 0, w, h);
    // The canvas is 20% larger than the ring box (see #viz), so the disc radius (0.36 of the box) is 0.30 here.
    const baseR = S * 0.307 * (1 + (vizThump ? pulse * 0.05 : 0)) + S * 0.006;
    const maxLen = S * 0.5 - baseR - S * 0.02;
    const [cr, cg, cb] = vizAccent(ts);
    const barW = Math.max(2, (Math.PI * 2 * baseR / (VIZ_BANDS * 2)) * 0.42);
    vizC.lineCap = 'butt';   // square ends
    const pal = vizPalette([cr, cg, cb]);
    vizSpin();
    const spinA = vizSpinPh * Math.PI * 2;
    if (vizPres !== 'ring'){ vizDrawFlat(w, h, S, [cr, cg, cb], pulse, st === 'blocks'); return; }
    if (vizStyle === 'disc3d' && vizDraw3D(ts, dt, pal, pulse, stems, !!raw)) return;
    if (vizStyle === 'wave' || vizStyle === 'scope'){
      let avg = 0; for (let k = 0; k < VIZ_BANDS; k++) avg += vizLevel[k] / VIZ_BANDS;
      if (vizStyle === 'wave'){ vizDrawWaveRing(vizC, cx, cy, baseR, maxLen, S, pal, pulse, stems, avg); return; }
      vizDrawScope(ts, pal, pulse, stems);
      // the ring around the disc keeps the beat rings and the stem glow, so it is not empty under the line
      vizDrawStemRing(vizC, cx, cy, baseR, maxLen, S, stems, pal);
      for (const wv of vizWaves){
        vizC.strokeStyle = vizRgba(pal.acc, 0.45 * (1 - wv) * (1 - wv)); vizC.lineWidth = S * 0.01 * (1 - wv) + 1;
        vizC.beginPath(); vizC.arc(cx, cy, baseR + maxLen * wv, 0, Math.PI * 2); vizC.stroke();
      }
      return;
    }

    if (vizStyle === 'pulse'){
      // Bass only: a band of light around the disc as thick as the bass is loud, rings thrown off by each kick,
      // and one thin line further out that follows everything above the bass.
      let bassLv = 0, restLv = 0;
      for (let k = 0; k < VIZ_BANDS; k++){ if (k < VIZ_BASS) bassLv += vizLevel[k] / VIZ_BASS; else restLv += vizLevel[k] / (VIZ_BANDS - VIZ_BASS); }
      if (stems && stems.has.bass) bassLv = Math.max(bassLv * 0.5, stems.bass);      // the bass stem itself, when there is one
      if (stems && stems.has.vocals) vizDrawStemRing(vizC, cx, cy, baseR, maxLen, S, { has: { vocals: true }, vocals: stems.vocals }, pal);
      for (const wv of vizWaves){
        vizC.strokeStyle = vizCol(cr, cg, cb, 0.5 * (1 - wv) * (1 - wv));
        vizC.lineWidth = S * 0.012 * (1 - wv) + 1;
        vizC.beginPath(); vizC.arc(cx, cy, baseR + maxLen * wv, 0, Math.PI * 2); vizC.stroke();
      }
      const thick = S * 0.004 + Math.pow(bassLv, 1.6) * maxLen * 0.6;
      const grad = vizC.createRadialGradient(cx, cy, baseR, cx, cy, baseR + thick * 1.6);
      grad.addColorStop(0, vizCol(cr, cg, cb, 0.3 + bassLv * 0.5));
      grad.addColorStop(1, `rgba(${cr},${cg},${cb},0)`);
      vizC.fillStyle = grad;
      vizC.beginPath(); vizC.arc(cx, cy, baseR + thick * 1.6, 0, Math.PI * 2); vizC.arc(cx, cy, baseR, 0, Math.PI * 2, true); vizC.fill();
      const w2 = Math.round(cr + (255 - cr) * bassLv * 0.6), g3 = Math.round(cg + (255 - cg) * bassLv * 0.6), b3 = Math.round(cb + (255 - cb) * bassLv * 0.6);
      vizC.strokeStyle = vizCol(w2, g3, b3, 0.45 + bassLv * 0.55);
      vizC.lineWidth = thick;
      vizC.beginPath(); vizC.arc(cx, cy, baseR + thick / 2, 0, Math.PI * 2); vizC.stroke();
      vizC.strokeStyle = `rgba(255,255,255,${(0.12 + restLv * 0.6).toFixed(3)})`;
      vizC.lineWidth = Math.max(1, S * 0.003);
      vizC.beginPath(); vizC.arc(cx, cy, baseR + thick + S * 0.012 + restLv * maxLen * 0.35, 0, Math.PI * 2); vizC.stroke();
      return;
    }
    // 'blocks': the same bars cut into stacked segments, lit a whole segment at a time
    const blocks = vizStyle === 'blocks', VIZ_SEGS = 10, segStep = maxLen / VIZ_SEGS;

    vizDrawStemRing(vizC, cx, cy, baseR, maxLen, S, stems, pal);
    if (vizWave > 0){   // ring thrown off by a kick
      vizC.strokeStyle = vizCol(cr, cg, cb, 0.34 * (1 - vizWave));
      vizC.lineWidth = S * 0.006 * (1 - vizWave) + 1;
      vizC.beginPath(); vizC.arc(cx, cy, baseR + maxLen * (0.15 + 0.85 * vizWave), 0, Math.PI * 2); vizC.stroke();
    }
    // Soft glow behind a GROUP of bars that are up together (not an outline around single bars): one faint
    // wedge of light per band, fading outwards, whose strength follows the band and its neighbors. Neighboring
    // wedges overlap into one patch of light. The bass glows sooner and brighter, and flares on a kick.
    for (let k = 0; k < VIZ_BANDS; k++){
      const l0 = vizLevel[Math.max(0, k - 2)], l1 = vizLevel[Math.max(0, k - 1)], l3 = vizLevel[Math.min(VIZ_BANDS - 1, k + 1)], l4 = vizLevel[Math.min(VIZ_BANDS - 1, k + 2)];
      vizGroup[k] = Math.min(vizLevel[k], (l0 + l1 * 2 + vizLevel[k] * 3 + l3 * 2 + l4) / 9 * 1.25);   // a lone tall bar does not count
    }
    const step = Math.PI / VIZ_BANDS;
    for (let k = 0; k < VIZ_BANDS; k++){
      const isBass = k < VIZ_BASS, thr = isBass ? 0.34 : 0.5;
      let gl = (vizGroup[k] - thr) / (1 - thr);
      if (isBass) gl = Math.max(gl, 0) + pulse * 0.45 * (1 - k / VIZ_BASS);
      if (gl <= 0.02) continue;
      gl = Math.min(1, gl);
      const outer = Math.min(S * 0.5, baseR + (S * 0.006 + vizLevel[k] * maxLen) * 1.2 + S * 0.02);
      const grad = vizC.createRadialGradient(cx, cy, baseR, cx, cy, outer);
      const al = gl * (isBass ? 0.34 : 0.22);
      grad.addColorStop(0, vizCol(cr, cg, cb, al));
      grad.addColorStop(0.55, vizCol(cr, cg, cb, al * 0.45));
      grad.addColorStop(1, `rgba(${cr},${cg},${cb},0)`);
      vizC.fillStyle = grad;
      for (let side = -1; side <= 1; side += 2){
        const mid = -Math.PI / 2 + side * (k + 0.5) * step + spinA, a0 = mid - step * 0.95, a1 = mid + step * 0.95;   // wider than one band: wedges blend
        vizC.beginPath(); vizC.arc(cx, cy, baseR, a0, a1); vizC.arc(cx, cy, outer, a1, a0, true); vizC.closePath(); vizC.fill();
      }
    }
    vizC.setLineDash(blocks ? [segStep * 0.68, segStep * 0.32] : []);
    for (let k = 0; k < VIZ_BANDS; k++){            // plain sharp bars, bass ones a little thicker
      const lv = vizLevel[k];
      const len = blocks ? Math.max(1, Math.round(lv * VIZ_SEGS)) * segStep - segStep * 0.32 : S * 0.006 + lv * maxLen;
      const white = lv * lv * 0.55;
      const r = Math.round(cr + (255 - cr) * white), g2 = Math.round(cg + (255 - cg) * white), b = Math.round(cb + (255 - cb) * white);
      vizC.strokeStyle = vizCol(r, g2, b, 0.35 + lv * 0.65);
      vizC.lineWidth = k < VIZ_BASS ? barW * (1.35 - 0.35 * k / VIZ_BASS) : barW;
      const off = (k + 0.5) / VIZ_BANDS * Math.PI;
      vizC.beginPath();
      for (let side = -1; side <= 1; side += 2){
        const a = -Math.PI / 2 + side * off + spinA, ca = Math.cos(a), sa = Math.sin(a);
        vizC.moveTo(cx + ca * baseR, cy + sa * baseR);
        vizC.lineTo(cx + ca * (baseR + len), cy + sa * (baseR + len));
      }
      vizC.stroke();
    }
    vizC.setLineDash([]);
    // base ring, brighter on a kick
    vizC.strokeStyle = vizCol(cr, cg, cb, 0.1 + pulse * 0.5);
    vizC.lineWidth = 1 + pulse * S * 0.004;
    vizC.beginPath(); vizC.arc(cx, cy, baseR - S * 0.004, 0, Math.PI * 2); vizC.stroke();
  }
  // Square and Bars below (Visualizer > Cover): the same 32 levels, as straight bars around the square cover
  // (bass at the top center, mirrored down both sides) or as a mirrored row under it (bass in the middle).
  // The cover box is the canvas shrunk by 1.2 (see #viz); the cover's place in it matches the CSS for .pres-*.
  function vizDrawFlat(w, h, S, rgb, pulse, blocks){
    const [cr, cg, cb] = rgb, B = S / 1.2, cx = w / 2, cy = h / 2;
    { const img = document.getElementById('art-img'), key = img ? img.currentSrc + '|' + img.style.display + '|' + img.naturalWidth + 'x' + img.naturalHeight : ''; if (key !== vizDrawFlat.key){ vizDrawFlat.key = key; vizFitArt(); } }   // a new picture, or none
    const col = (lv, a) => { const wh = lv * lv * 0.55; return vizCol(Math.round(cr + (255 - cr) * wh), Math.round(cg + (255 - cg) * wh), Math.round(cb + (255 - cb) * wh), a); };
    const rr = (x, y, ww, hh, r) => { vizC.beginPath(); if (vizC.roundRect) vizC.roundRect(x, y, ww, hh, r); else vizC.rect(x, y, ww, hh); };
    const SEGS = 10;
    if (vizPres === 'square'){
      // The outline of the picture: its own shape (see vizFitArt), with rounded corners. The bars stand evenly all the way
      // round it, fanning out at the corners, and slowly travel round it (a kick gives them a push). Bass sits where the
      // two mirrored halves meet. No bar runs past the canvas, so nothing goes off the screen.
      const th = vizThump ? 1 + pulse * 0.05 : 1, ax = B * vizArtW / 2 * th, ay = B * vizArtH / 2 * th;
      // the bars follow a rounder path than the cover's own corners, so they fan out evenly round each corner
      const rcov = Math.min(ax, ay) * 0.12, rc = Math.min(ax, ay) * 0.34, sx = ax - rc, sy = ay - rc, q = Math.PI * rc / 2;
      const segs = [2 * sx, q, 2 * sy, q, 2 * sx, q, 2 * sy, q], P = 4 * (sx + sy) + 4 * q;
      // a point on the outline, s along it from the top-left end of the top edge (clockwise): position and outward normal
      const at = s0 => {
        let s = ((s0 % P) + P) % P;
        for (let i = 0; i < 8; i++){
          if (s <= segs[i] || i === 7){
            const f = segs[i] ? s / segs[i] : 0;
            switch (i){
              case 0: return [-sx + s, -ay, 0, -1];
              case 2: return [ax, -sy + s, 1, 0];
              case 4: return [sx - s, ay, 0, 1];
              case 6: return [-ax, sy - s, -1, 0];
              default: {                                           // corner arcs
                const c = [[sx, -sy, -Math.PI / 2], [sx, sy, 0], [-sx, sy, Math.PI / 2], [-sx, -sy, Math.PI]][(i - 1) / 2];
                const t = c[2] + f * Math.PI / 2, nx = Math.cos(t), ny = Math.sin(t);
                return [c[0] + nx * rc, c[1] + ny * rc, nx, ny];
              }
            }
          }
          s -= segs[i];
        }
      };
      const N = VIZ_BANDS * 2, gap = P / N, bw = Math.max(2, gap * 0.46), L0 = S * 0.17, lim = S * 0.47, g = S * 0.01, bSeg = L0 / SEGS;
      const top0 = sx;                                           // the top center, measured along the outline
      if (vizWave > 0){                                         // the outline thrown off by a kick
        const d = L0 * (0.15 + 0.85 * vizWave);
        vizC.strokeStyle = vizCol(cr, cg, cb, 0.34 * (1 - vizWave)); vizC.lineWidth = S * 0.006 * (1 - vizWave) + 1;
        rr(cx - ax - d, cy - ay - d, 2 * (ax + d), 2 * (ay + d), rcov + d); vizC.stroke();
      }
      vizC.lineCap = blocks ? 'butt' : 'round';
      for (let pass = 0; pass < 2; pass++){                     // 0: soft glow behind, 1: the sharp bars
        vizC.setLineDash(pass && blocks ? [bSeg * 0.68, bSeg * 0.32] : []);
        for (let i = 0; i < N; i++){
          const k = i < VIZ_BANDS ? i : N - 1 - i, lv = vizLevel[k];   // mirrored: bass meets bass, treble meets treble
          if (!pass && lv < 0.3) continue;
          const [px, py, nx, ny] = at(top0 + (i + 0.5) * gap + vizSpinPh * P);
          let len = blocks ? Math.max(1, Math.round(lv * SEGS)) * bSeg - bSeg * 0.32 : S * 0.006 + lv * L0;
          // keep the whole bar on the canvas
          const room = Math.min(nx ? (lim - Math.abs(px)) / Math.abs(nx) : 1e9, ny ? (lim - Math.abs(py)) / Math.abs(ny) : 1e9) - g - bw;
          len = Math.max(0, Math.min(len, room));
          vizC.strokeStyle = pass ? col(lv, 0.35 + lv * 0.65) : vizCol(cr, cg, cb, (lv - 0.3) * 0.22);
          vizC.lineWidth = pass ? (k < VIZ_BASS ? bw * (1.3 - 0.3 * k / VIZ_BASS) : bw) : bw * 2.4;
          vizC.beginPath(); vizC.moveTo(cx + px + nx * g, cy + py + ny * g); vizC.lineTo(cx + px + nx * (g + len), cy + py + ny * (g + len)); vizC.stroke();
        }
      }
      vizC.lineCap = 'butt'; vizC.setLineDash([]);
      vizC.strokeStyle = vizCol(cr, cg, cb, 0.1 + pulse * 0.5); vizC.lineWidth = 1 + pulse * S * 0.004;
      rr(cx - ax - S * 0.003, cy - ay - S * 0.003, 2 * ax + S * 0.006, 2 * ay + S * 0.006, rcov); vizC.stroke();
      return;
    }
    // below: the cover sits in the top 74% of the box; the bars stand on a line near the box's bottom edge,
    // with a faint reflection under it (the canvas runs 10% past the box)
    const top = cy - B / 2, base = top + B * 0.975, maxUp = B * 0.19, span = B * 0.96, n = VIZ_BANDS * 2;
    const spacing = span / n, barW = Math.max(2, spacing * 0.5), segStep = maxUp / SEGS;
    vizC.strokeStyle = vizCol(cr, cg, cb, 0.12 + pulse * 0.5); vizC.lineWidth = 1 + pulse * S * 0.003;
    vizC.beginPath(); vizC.moveTo(cx - span / 2, base + 0.5); vizC.lineTo(cx + span / 2, base + 0.5); vizC.stroke();
    if (vizWave > 0){                                           // a line rising off a kick
      const y = base - maxUp * (0.1 + 0.9 * vizWave);
      vizC.strokeStyle = vizCol(cr, cg, cb, 0.3 * (1 - vizWave)); vizC.lineWidth = S * 0.004 * (1 - vizWave) + 1;
      vizC.beginPath(); vizC.moveTo(cx - span / 2, y); vizC.lineTo(cx + span / 2, y); vizC.stroke();
    }
    for (let pass = 0; pass < 2; pass++){                       // 0: reflection, 1: the bars
      vizC.setLineDash(pass && blocks ? [segStep * 0.68, segStep * 0.32] : []);
      for (let k = 0; k < VIZ_BANDS; k++){
        const lv = vizLevel[k];
        const len = blocks ? Math.max(1, Math.round(lv * SEGS)) * segStep - segStep * 0.32 : S * 0.005 + lv * maxUp;
        vizC.strokeStyle = pass ? col(lv, 0.35 + lv * 0.65) : col(lv, 0.08 + lv * 0.14);
        vizC.lineWidth = k < VIZ_BASS ? barW * (1.3 - 0.3 * k / VIZ_BASS) : barW;
        vizC.beginPath();
        for (let side = -1; side <= 1; side += 2){
          // spinning: the whole row slides along, and what leaves one end comes back in at the other
          const u = side * (k + 0.5) * spacing + vizSpinPh * span, x = cx + (((u + span / 2) % span) + span) % span - span / 2;
          if (pass){ vizC.moveTo(x, base - 1); vizC.lineTo(x, base - 1 - len); }
          else { vizC.moveTo(x, base + 2); vizC.lineTo(x, base + 2 + len * 0.3); }
        }
        vizC.stroke();
      }
    }
    vizC.setLineDash([]);
  }
  requestAnimationFrame(drawViz);

