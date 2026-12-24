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
  // Pod mode covers the whole app (pp-pod.js): nothing under it is seen, so what only draws waits until it is left. The
  // window event 'pppodcover' says when that changes.
  window.ppPodOn = function(){ return document.documentElement.classList.contains('pp-pod'); };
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
