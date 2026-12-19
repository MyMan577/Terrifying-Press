// Tilt parallax (Settings > Downloads > Add-ons). Off by default.
// Tilting the phone moves what is on screen in layers: the background stays put as the far layer, text and rows
// float a little above it, pictures a little more, and the cover on the player the most. The movement is small
// (about 10px at most), smoothed, and drifts back to centre on its own, so holding the phone at a new angle soon
// counts as straight again. It holds still while a finger is down, so sliders and buttons never move under it,
// and it turns itself off with the system's reduce-motion setting. The motion sensor is only listened to while
// the switch is on and the app is on screen. iPhone and iPad browsers ask before sharing motion: the switch (or,
// on a later visit, the first tap) asks for it.
(function(){
  var KEY = 'ppParallaxV1', root = document.documentElement;
  function rd(){ try { return localStorage.getItem(KEY) === '1'; } catch(e){ return false; } }
  var want = rd();
  var calmQ = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  var hasSensor = typeof window.DeviceOrientationEvent !== 'undefined';
  var needsAsk = hasSensor && typeof DeviceOrientationEvent.requestPermission === 'function';   // iPhone, iPad
  var granted = !needsAsk, denied = false;

  // ---- layers: [selector, depth]. Depths add up for nested parts (a picture inside a card moves with the card, plus a bit).
  var PX = 5;   // one unit of depth at full tilt
  var LAYERS = [
    ['#pl-home .ph-title-row, #pl-home .ph-tag, #pl-home .ph-sec-head, #pl-home .ph-chips, #pl-home .pgr-strip, #pl-home .ph-pl-titlebar, .pp-sg-row, .pp-sg-title, #pl-home .ph-empty', 0.45],
    ['#pl-home .ph-card, #pl-home .ph-pl-head, #pl-home .ph-trk, #playlist .track, #np-title, #np-artist, .pw-t-clock, .pw-t-level', 0.8],
    ['#pl-home .ph-card .ph-thumb, #pl-home .ph-pl-head .ph-thumb, #playlist .track-thumb', 0.6],
    ['#pl-home .ph-hero .ph-thumb', 0.8],
    ['body:not(.pl-video) #art-ring', 2]
  ];
  var css = 'html.pp-plx{--plx-x:0;--plx-y:0}' + LAYERS.map(function(l){
    return l[0].split(',').map(function(s){ return 'html.pp-plx ' + s.trim(); }).join(',') +
      '{translate:calc(var(--plx-x) * ' + (l[1] * PX).toFixed(2) + 'px) calc(var(--plx-y) * ' + (l[1] * PX).toFixed(2) + 'px)}';
  }).join('') +
  '#pp-plx-note{margin-top:6px;font-size:12px;color:var(--text-dim)}#pp-plx-note:empty{display:none}';
  var st = document.createElement('style'); st.id = 'pp-parallax-style'; st.textContent = css; document.head.appendChild(st);

  // ---- motion
  var tx = 0, ty = 0, cx = 0, cy = 0;           // target and shown offset, -1..1
  var bx = null, by = null;                      // the angle that counts as straight (drifts toward the current angle)
  var lastT = 0, raf = 0, held = 0, listening = false, gotEvent = false, waitTimer = 0;
  var RANGE = 18;                                // degrees from straight for full movement
  function clamp(v){ return v < -1 ? -1 : v > 1 ? 1 : v; }
  function angle(){ var a = (screen.orientation && typeof screen.orientation.angle === 'number') ? screen.orientation.angle : (window.orientation || 0); return ((a % 360) + 360) % 360; }
  function onTilt(e){
    if (e.beta == null || e.gamma == null) return;
    if (!gotEvent){ gotEvent = true; note(''); }
    var a = angle(), x, y;
    if (a === 90){ x = e.beta; y = -e.gamma; } else if (a === 270){ x = -e.beta; y = e.gamma; } else if (a === 180){ x = -e.gamma; y = -e.beta; } else { x = e.gamma; y = e.beta; }
    var now = performance.now(), dt = lastT ? Math.min(0.25, (now - lastT) / 1000) : 0; lastT = now;
    if (bx == null){ bx = x; by = y; }
    // recentre: the straight angle follows the phone slowly (about 3 s), so a new way of holding it settles back to the middle
    var k = 1 - Math.exp(-dt / 3);
    bx += (x - bx) * k; by += (y - by) * k;
    var nx = clamp((x - bx) / RANGE), ny = clamp((y - by) / RANGE);
    // soft edge: small tilts move nearly in proportion, big ones ease in to the limit
    tx = Math.sin(nx * Math.PI / 2); ty = Math.sin(ny * Math.PI / 2);
    kick();
  }
  function kick(){ if (!raf && listening) raf = requestAnimationFrame(frame); }
  var prevF = 0;
  function frame(t){
    raf = 0;
    var dt = prevF ? Math.min(0.1, (t - prevF) / 1000) : 0.016; prevF = t;
    if (held){ prevF = 0; return; }             // a finger is down: hold still
    var k = 1 - Math.exp(-dt / 0.12);            // smoothing, about 0.12 s
    var nx = cx + (tx - cx) * k, ny = cy + (ty - cy) * k;
    var moved = Math.abs(nx - cx) * PX * 2 > 0.04 || Math.abs(ny - cy) * PX * 2 > 0.04;
    cx = nx; cy = ny;
    root.style.setProperty('--plx-x', cx.toFixed(3));
    root.style.setProperty('--plx-y', cy.toFixed(3));
    if (moved || Math.abs(tx - cx) > 0.004 || Math.abs(ty - cy) > 0.004) raf = requestAnimationFrame(frame);
    else prevF = 0;
  }
  function down(){ held++; }
  function up(){ setTimeout(function(){ held = Math.max(0, held - 1); if (!held) kick(); }, 120); }

  function active(){ return want && !calmQ.matches && hasSensor && granted && !document.hidden; }
  function listen(on){
    if (on === listening) return;
    listening = on;
    if (on){
      bx = by = null; lastT = 0;
      window.addEventListener('deviceorientation', onTilt);
      clearTimeout(waitTimer);
      waitTimer = setTimeout(function(){ if (listening && !gotEvent) note('No tilt readings yet. This phone or browser may not share its motion sensor.'); }, 2500);
    } else {
      window.removeEventListener('deviceorientation', onTilt);
      clearTimeout(waitTimer);
      if (raf){ cancelAnimationFrame(raf); raf = 0; }
    }
  }
  function apply(){
    var a = active();
    listen(a);
    root.classList.toggle('pp-plx', want && !calmQ.matches);
    if (!a){ tx = ty = cx = cy = 0; root.style.setProperty('--plx-x', '0'); root.style.setProperty('--plx-y', '0'); }
    sync();
  }
  // iPhone and iPad: motion is shared only after the person allows it, from a tap.
  function ask(){
    if (!needsAsk || granted || denied) return Promise.resolve(granted);
    return DeviceOrientationEvent.requestPermission().then(function(r){
      granted = r === 'granted'; denied = !granted;
      if (denied) note('Motion access was turned down, so tilting can’t move anything. You can allow it in the browser’s settings for this site and turn this back on.');
      apply(); return granted;
    }).catch(function(){ return false; });
  }
  // On a later visit the browser may need a tap again before it shares motion: the first tap anywhere asks.
  function firstTap(){ document.removeEventListener('click', firstTap, true); if (want && needsAsk && !granted && !denied) ask(); }
  if (needsAsk) document.addEventListener('click', firstTap, true);

  document.addEventListener('pointerdown', down, true);
  document.addEventListener('pointerup', up, true);
  document.addEventListener('pointercancel', up, true);
  document.addEventListener('visibilitychange', apply);
  if (calmQ.addEventListener) calmQ.addEventListener('change', apply); else if (calmQ.addListener) calmQ.addListener(apply);
  window.addEventListener('orientationchange', function(){ bx = by = null; });

  // ---- the switch, in Add-ons (pp-extras.js draws that section)
  var cb = null, noteEl = null;
  function note(t){ if (noteEl) noteEl.textContent = t; }
  function sync(){
    if (!cb) return;
    cb.checked = want;
    if (calmQ.matches && want) note('Your phone is set to reduce motion, so this stays still.');
    else if (!want || (gotEvent && !denied)) { if (!denied) note(''); }
  }
  function build(){
    var sec = document.getElementById('pp-extras-section');
    if (!sec || document.getElementById('pp-plx-row')) return !!sec;
    var row = document.createElement('div'); row.className = 'settings-row ppx-tile'; row.id = 'pp-plx-row';
    row.innerHTML = (window.ppAddonIcon ? window.ppAddonIcon('parallax') : '') + '<div class="settings-row-text"><div class="settings-row-title">Tilt parallax</div>' +
      '<div class="settings-row-sub">Tilt the phone and the screen moves in layers: the background stays, text and rows float above it, pictures a bit more and the cover on the player the most. Holds still while you touch the screen.</div>' +
      '<div id="pp-plx-note"></div></div>' +
      '<label class="settings-switch"><input type="checkbox" id="pp-plx-toggle"><span class="settings-switch-track"><span class="settings-switch-thumb"></span></span></label>';
    sec.appendChild(row);
    cb = row.querySelector('input'); noteEl = row.querySelector('#pp-plx-note');
    if (!hasSensor) note('This browser doesn’t share a motion sensor.');
    cb.addEventListener('change', function(){
      want = cb.checked;
      try { localStorage.setItem(KEY, want ? '1' : '0'); } catch(e){ if (typeof ppCaught === 'function') ppCaught(e); }
      if (want && needsAsk && !granted){ denied = false; ask(); }   // this tap counts as the one the browser needs
      apply();
      try { if (window.ppToast) window.ppToast('Tilt parallax ' + (want ? 'on' : 'off')); } catch(e){}
    });
    sync();
    return true;
  }
  if (!build()){ var tries = 0, iv = setInterval(function(){ if (build() || ++tries > 40) clearInterval(iv); }, 500); }
  apply();
})();
