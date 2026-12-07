// ===================== Loading screen: scenes and background (runs before anything else is drawn) =====================
// Customize > Loading screen picks a scene: a whole-screen animation behind the app's name, not a spinner in the middle.
// Every scene moves only transform and opacity, so it keeps running smoothly while the app is busy starting.
// Saved in localStorage 'ppLoaderAnim' ('classic' is the old bars; 'random' picks a different scene each start).
// The app background (Customize > App background, with "Everywhere" on) is painted here too, before the first frame.
(function(){
  var l = document.getElementById('pp-loader');
  function rnd(a, b){ return a + Math.random() * (b - a); }
  function wave(w, h, amp, n){   // a sine path w wide (n periods) for the Waves scene, closed at the bottom
    var d = 'M0 ' + h / 2, p = w / n;
    for (var i = 0; i < n; i++){ var x = i * p; d += ' Q' + (x + p / 4) + ' ' + (h / 2 - amp) + ' ' + (x + p / 2) + ' ' + h / 2 + ' T' + (x + p) + ' ' + h / 2; }
    return d + ' V' + h + ' H0 Z';
  }
  var SCENES = {
    // a wall of level bars across the whole width, each at its own speed
    eq: function(){ var h = ''; for (var i = 0; i < 28; i++) h += '<i style="--d:' + rnd(.7, 1.6).toFixed(2) + 's;--w:' + rnd(-1.4, 0).toFixed(2) + 's;--h:' + rnd(.35, 1).toFixed(2) + '"></i>'; return '<div class="ldx-eq">' + h + '</div>'; },
    // layers of sea that roll across the screen
    waves: function(){
      var h = '';
      for (var i = 0; i < 4; i++) h += '<svg class="ldx-w" style="--i:' + i + '" viewBox="0 0 1200 200" preserveAspectRatio="none"><path d="' + wave(1200, 200, 34 - i * 5, 4) + '"/></svg>';
      return '<div class="ldx-waves">' + h + '</div>';
    },
    // soft light that drifts all over
    aurora: function(){ var h = ''; for (var i = 0; i < 5; i++) h += '<i style="--i:' + i + ';--x:' + rnd(-20, 70).toFixed(0) + '%;--y:' + rnd(-10, 70).toFixed(0) + '%;--d:' + rnd(9, 16).toFixed(1) + 's"></i>'; return '<div class="ldx-aurora">' + h + '</div>'; },
    // music notes and sparks floating up from the bottom of the screen
    rise: function(){
      var G = ['♪', '♫', '♩', '♬', '•', '•'], h = '';
      for (var i = 0; i < 34; i++) h += '<i style="--x:' + rnd(0, 100).toFixed(1) + '%;--d:' + rnd(4, 9).toFixed(2) + 's;--w:' + rnd(-9, 0).toFixed(2) + 's;--s:' + rnd(.6, 1.6).toFixed(2) + ';--sw:' + rnd(-40, 40).toFixed(0) + 'px">' + G[i % G.length] + '</i>';
      return '<div class="ldx-rise">' + h + '</div>';
    },
    // a retro sun over a grid floor that runs toward you
    grid: function(){ return '<div class="ldx-grid"><div class="ldx-sun"></div><div class="ldx-floor"><div class="ldx-lines"></div></div></div>'; },
    // the screen fills like a glass, a wave riding on top
    fill: function(){ return '<div class="ldx-fill"><div class="ldx-liq"><svg viewBox="0 0 1200 60" preserveAspectRatio="none"><path d="' + wave(1200, 60, 16, 4) + '"/></svg></div></div>'; },
    // tiles that light up in a ripple from one corner to the other
    tiles: function(){ var h = '', C = 8, R = 15; for (var r = 0; r < R; r++) for (var c = 0; c < C; c++) h += '<i style="--k:' + (r + c) + '"></i>'; return '<div class="ldx-tiles">' + h + '</div>'; },
    // rings that open out from every corner of the screen, like sound
    rings: function(){ var h = '', P = [[0,0],[100,0],[0,100],[100,100],[50,50]]; P.forEach(function(p, j){ for (var i = 0; i < 3; i++) h += '<i style="--x:' + p[0] + '%;--y:' + p[1] + '%;--w:' + (-(i * 1.2 + j * .45)).toFixed(2) + 's"></i>'; }); return '<div class="ldx-rings">' + h + '</div>'; }
  };
  var LIST = [['classic','Classic bars'],['eq','Level wall'],['waves','Waves'],['aurora','Aurora'],['rise','Rising notes'],['grid','Retro grid'],['fill','Filling up'],['tiles','Tile ripple'],['rings','Sound rings'],['random','Surprise me']];
  window.__ppLdScenes = LIST;
  window.__ppLdScene = function(name){ return SCENES[name] ? SCENES[name]() : ''; };
  window.__ppLdPick = function(){
    var p = 'classic'; try { p = localStorage.getItem('ppLoaderAnim') || 'classic'; } catch(e){}
    if (p === 'random'){ var k = Object.keys(SCENES); p = k[Math.floor(Math.random() * k.length)]; }
    return SCENES[p] || p === 'classic' ? p : 'classic';
  };
  // The app background, the same way Customize draws it (11-two-finger-gestures-ui-customize.js buildBackgroundCSS).
  window.__ppBootBg = function(el, a){
    if (!a || a.type === 'default' || a.everywhere === false) return false;
    var s = el.style, c1 = a.color1 || '#0c0d10', c2 = a.color2 || '#3a5f57', ang = a.angle != null ? a.angle : 135;
    if (a.type === 'color'){ s.backgroundColor = a.color || '#0c0d10'; s.backgroundImage = 'none'; }
    else if (a.type === 'gradient') s.background = 'linear-gradient(' + ang + 'deg,' + c1 + ',' + c2 + ')';
    else if (a.type === 'animated'){ s.background = 'linear-gradient(' + ang + 'deg,' + c1 + ',' + c2 + ',' + c1 + ')'; el.classList.add('ppxp-anim-bg'); }
    else if (a.type === 'oled') s.background = a.look === 'glow' ? '#000 radial-gradient(140% 50% at 50% 108%, rgba(var(--accent-rgb,110,231,208),.2), rgba(var(--accent-rgb,110,231,208),0) 72%)' : a.look === 'dim' ? 'linear-gradient(180deg,#0d0d0f 0%,#000 38%)' : '#000';
    else if (a.type === 'image' && a.dataUrl){
      var dim = (a.dim != null ? a.dim : 30) / 100;
      s.backgroundImage = (dim > 0 ? 'linear-gradient(rgba(0,0,0,' + dim + '),rgba(0,0,0,' + dim + ')),' : '') + 'url("' + a.dataUrl + '")';
      s.backgroundSize = a.fit === 'contain' ? 'contain' : a.fit === 'tile' ? 'auto' : 'cover';
      s.backgroundRepeat = a.fit === 'tile' ? 'repeat' : 'no-repeat'; s.backgroundPosition = 'center'; s.backgroundColor = '#0b0c0e';
    } else return false;
    return true;
  };
  if (!l) return;
  try {
    var pick = window.__ppLdPick(), box = l.querySelector('.pp-ldx');
    if (pick !== 'classic' && box){ l.setAttribute('data-ldx', pick); box.innerHTML = SCENES[pick](); }
  } catch(e){}
  try {
    var cu = JSON.parse(localStorage.getItem('playerUICustomization') || 'null');
    if (window.__ppBootBg(l, cu && cu.app)) l.classList.add('pp-ld-bg');
  } catch(e){}
})();
