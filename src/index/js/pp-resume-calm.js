// Coming back to the app: open menus stay put.
// The menus, sheets and pop-ups fade or slide in when they open (CSS transitions with @starting-style, and keyframe
// animations such as the sheets' slide up). Leaving the app and coming back makes the WebView resize and re-lay out,
// and things that run on resize (moving a pop-up back into the page and out again, the sheet backdrop, a size
// breakpoint that flips for a moment) make those opening effects play again from the start. An open menu then
// vanished for a moment and came back as if it had just been opened.
// While the app is away, and for a short while after it is back, every transition and animation runs instantly, so
// whatever is open is simply still there. The quiet spell ends once the app has been back and still for a moment.
(function(){
  'use strict';
  var root = document.documentElement, CLS = 'pp-returning', QUIET_MS = 700, releaseTimer = 0;
  try {
    var st = document.createElement('style');
    st.id = 'pp-resume-calm-css';
    st.textContent = 'html.' + CLS + ' *, html.' + CLS + ' *::before, html.' + CLS + ' *::after{' +
      'transition-duration:0s !important; transition-delay:0s !important;' +
      'animation-duration:0s !important; animation-delay:0s !important; }';
    (document.head || root).appendChild(st);
  } catch(e){}

  function away(){
    clearTimeout(releaseTimer); releaseTimer = 0;
    root.classList.add(CLS);
  }
  // Back: keep things instant until the page has been visible, focused and the same size for a moment.
  function back(){
    if (!root.classList.contains(CLS) || document.hidden) return;
    clearTimeout(releaseTimer);
    releaseTimer = setTimeout(function(){ releaseTimer = 0; if (!document.hidden) root.classList.remove(CLS); }, QUIET_MS);
  }
  document.addEventListener('visibilitychange', function(){ if (document.hidden) away(); else back(); }, true);
  window.addEventListener('pagehide', away, true);
  window.addEventListener('pageshow', back, true);
  window.addEventListener('focus', back, true);
  // The window also loses focus when a game or video frame inside the app takes it: that is not leaving the app.
  window.addEventListener('blur', function(e){
    if (e.target !== window) return;
    setTimeout(function(){
      var a = document.activeElement;
      if (document.hasFocus() || (a && a.tagName === 'IFRAME')) return;
      away();
    }, 0);
  });
  // A resize while coming back (system bars, insets settling) restarts the wait, so nothing replays at the tail end.
  window.addEventListener('resize', function(){ if (releaseTimer) back(); });
  // Safety net: the first touch once the app is visible ends the quiet spell, in case no focus event arrives.
  document.addEventListener('pointerdown', function(){ if (!document.hidden && !releaseTimer) back(); }, true);
})();
