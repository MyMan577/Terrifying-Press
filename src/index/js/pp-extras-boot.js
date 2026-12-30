/* Features that can be switched off (Settings > Features; the list is in pp-extras.js). One that was never switched is on,
   except levels, games and the disc clicker, which are optional extras:
   Runs in <head>, right after pp-installed and before anything else saves, so it can tell a new install from a phone that
   already used Press Play:
     new install            all three start off (the app opens as just the player)
     phone already in use   all three start on, so nobody's app changes under them
   Turning one off only hides it. Saved progress (ppXpSaveV1 levels and streak, ppPointsV1 Points, discClickerSaveV1 and
   pppSaveV1 clicker, each game's own save) is never touched, and levels keep counting quietly, so turning it back on later
   shows everything as it would have been. With Levels off, every level reward counts as unlocked (isUnlocked, 33-...). */
(function(){
  var K = 'ppExtrasV1', st = null;
  function rd(k){ try { return localStorage.getItem(k); } catch(e){ return null; } }
  try { st = JSON.parse(rd(K) || 'null'); } catch(e){ st = null; }
  if (!st || typeof st !== 'object'){
    var at = parseInt(rd('ppInstalledAt') || '0', 10) || 0;
    // pp-installed writes a time only on a phone with no saved data, and only on this very start.
    var fresh = at > 0 && Date.now() - at < 10 * 60000 && !rd('ppXpSaveV1') && !rd('ppPointsV1') && !rd('discClickerSaveV1');
    st = { levels: !fresh, games: !fresh, clicker: !fresh };
    try { localStorage.setItem(K, JSON.stringify(st)); } catch(e){}
  }
  function paint(){
    var c = document.documentElement.classList;
    c.toggle('pp-x-nolevels', st.levels === false);
    c.toggle('pp-x-nogames', st.games === false);
    c.toggle('pp-x-noclicker', st.clicker === false);
    for (var k in st) c.toggle('pp-off-' + k, st[k] === false);
  }
  // PressPod covers the whole app (pp-pod.js): nothing under it is seen, so what only draws waits until it is left. The
  // window event 'pppodcover' says when that changes.
  // The open queue does the same for the page and the player under it once it has come to rest (rest() in pp-queue.js).
  // A page of its own over the app (ppOpenPage in pp-games.js) covers it too: ppGameOn(). What only draws or looks after the
  // screen asks ppRests(), true under either of the two.
  window.ppUnder = function(){ return document.documentElement.classList.contains('pp-under') || window.ppRests(); };
  window.ppGameOn = function(){ return document.documentElement.classList.contains('pp-page'); };
  window.ppRests = function(){ return window.ppPodOn() || window.ppGameOn(); };
  window.ppPodOn = function(){ return document.documentElement.classList.contains('pp-pod'); };
  // Under PressPod the app's slow checks (every setInterval of 250 ms or more) run together, four times a second, or twice
  // with the screen off, each still at its own pace. One by one they woke the phone some seventy times a second. At all
  // other times they are ordinary intervals. Under a page of its own they do the same, and only once a second while nothing plays.
  (function(){
    var SI = window.setInterval, CI = window.clearInterval, CT = window.clearTimeout, jobs = new Map(), n = 1e9, beat = 0, on = false;
    function alone(j){ j.id = SI.call(window, j.run, j.ms); }
    function tick(){
      var t = performance.now();
      jobs.forEach(function(j){
        if (j.gone || t < j.due - 20) return;
        j.due += j.ms; if (j.due < t) j.due = t + j.ms;
        try { j.run(); } catch(e){ setTimeout(function(){ throw e; }, 0); }
      });
    }
    function together(){
      var now = window.ppRests(), t = performance.now(); CI.call(window, beat); beat = 0;
      if (now !== on){ on = now; jobs.forEach(function(j){ if (on){ CI.call(window, j.id); j.id = 0; j.due = t + j.ms; } else alone(j); }); }
      if (on) beat = SI.call(window, tick, window.ppGameOn() && !document.querySelector('#play-btn.is-playing') ? 1000 : document.hidden ? 500 : 250);
    }
    window.setInterval = function(fn, ms){
      if (typeof fn !== 'function' || !(ms >= 250)) return SI.apply(window, arguments);
      var a = [].slice.call(arguments, 2), j = { ms:+ms, run:function(){ fn.apply(window, a); } };
      if (on) j.due = performance.now() + j.ms; else alone(j);
      jobs.set(++n, j); return n;
    };
    function stop(own){ return function(k){ var j = jobs.get(k); if (!j) return own.call(window, k); j.gone = true; jobs.delete(k); if (j.id) CI.call(window, j.id); }; }
    window.clearInterval = stop(CI); window.clearTimeout = stop(CT);
    window.addEventListener('pppodcover', together); window.addEventListener('pppagepace', together); document.addEventListener('visibilitychange', function(){ if (on) together(); });
  })();
  // What is built out of sight (a Settings section, say) can wait: ppWhenSeen(el, fn) runs fn once, when el comes near
  // the screen, or when the app has gone quiet after the loading screen, whichever is first. Built at start, such parts
  // added to the freeze while the app opened (the drawings in Settings > Layout were a third of it).
  window.ppWhenSeen = function(el, fn){
    var done = false, io = null;
    function go(){ if (done) return; done = true; if (io) io.disconnect(); fn(); }
    if (!el || !window.IntersectionObserver) return void setTimeout(go, 0);
    io = new IntersectionObserver(function(es){ if (es.some(function(e){ return e.isIntersecting; })) go(); }, { rootMargin: '600px 0px' });
    io.observe(el);
    function idle(){ setTimeout(function(){ if (window.requestIdleCallback) requestIdleCallback(go, { timeout: 2000 }); else go(); }, 300); }
    if (window.__ppLoading === false) idle(); else window.addEventListener('pp-loader-done', idle, { once: true });
    setTimeout(go, 35000);   // the loading screen gives up at 25 s and says so; this is in case it never did
  };
  window.ppExtra = function(n){ return st[n] !== false; };
  window.ppExtraSet = function(n, v){
    st[n] = !!v;
    try { localStorage.setItem(K, JSON.stringify(st)); } catch(e){ if (typeof ppCaught === 'function') ppCaught(e); }
    paint();
    try { window.dispatchEvent(new CustomEvent('ppextras', { detail: { name: n, on: !!v } })); } catch(e){}
  };
  // a button of the player's menu whose feature is off (the slot names are the feature names)
  window.ppToolOff = function(n){ return st[n] === false; };
  paint();
})();
