/* Coasting: a swipe keeps a list gliding after the finger lifts.
   Android only flings when the finger is still moving at the instant it lifts, but most thumbs slow down or stop for a
   moment just before letting go, so the swipe dies or stutters. Here the swipe's speed is read from its fastest stretch
   in the last moments before the lift (not the lift itself), and a short pause before lifting is forgiven. A finger held
   still for longer than that really meant to stop. Settings > Gestures > Scrolling: a switch and a strength slider. */
(function(){
  var KEY_ON = 'ppCoastOn', KEY_STR = 'ppCoastStr';
  function lsGet(k){ try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v){ try { localStorage.setItem(k, v); } catch (e) {} }
  var on = lsGet(KEY_ON) !== '0', str = +(lsGet(KEY_STR) || 45);
  if (!(str >= 0 && str <= 100)) str = 45;
  var PAUSE_MAX = 200;       // ms the finger may rest before lifting and still coast
  var LOOK = 260;            // ms before the finger stopped that count towards its speed
  // What counts as a flick is the same at every strength (strength only sets how far it glides): the finger must travel
  // a real distance at a real speed, so a small nudge or a slow drag never sends the screen flying.
  var MIN_V = 0.6;           // px/ms at its fastest
  var MIN_TRAVEL = (window.PPTouch && PPTouch.SWIPE_MIN) || 40;   // px the finger moved in all
  var DEAD_V = 0.3;          // px/ms taken off the speed, so a just-fast-enough flick glides only a little
  // strength 0..100: how long the glide lasts (time constant) and how much of the swipe's speed it starts with
  function tau(){ return 260 + str * 9; }             // 260 ms .. 1160 ms
  function boost(){ return 0.9 + str * 0.0035; }      // 0.9x .. 1.25x

  var samples = [], startTop = 0, scroller = null, coast = null, multi = false;
  function scrollable(el){
    for (; el && el !== document.body && el !== document.documentElement; el = el.parentElement){
      if (el.scrollHeight <= el.clientHeight + 2) continue;
      var cs = getComputedStyle(el), oy = cs.overflowY;
      if (oy === 'auto' || oy === 'scroll') return cs.scrollSnapType && cs.scrollSnapType !== 'none' ? null : el;   // snapping pages keep their own feel
    }
    var se = document.scrollingElement;
    return se && se.scrollHeight > se.clientHeight + 2 ? se : null;
  }
  function stop(){
    if (!coast) return;
    cancelAnimationFrame(coast.raf);
    coast.el.style.overflowY = coast.ov;
    coast = null;
  }
  document.addEventListener('touchstart', function(e){
    stop();                                            // a touch catches a gliding list
    multi = e.touches.length > 1; samples = []; scroller = null;
    if (!on || multi) return;
    var t = e.touches[0];
    scroller = scrollable(e.target);
    if (scroller) startTop = scroller.scrollTop;
    samples.push([performance.now(), t.clientX, t.clientY]);
  }, { capture: true, passive: true });
  document.addEventListener('touchmove', function(e){
    if (!scroller || multi || e.touches.length > 1){ multi = true; return; }
    var t = e.touches[0]; samples.push([performance.now(), t.clientX, t.clientY]);
    if (samples.length > 40) samples.splice(0, samples.length - 40);
  }, { capture: true, passive: true });
  document.addEventListener('touchend', function(e){
    var el = scroller; scroller = null;
    if (!on || multi || !el || e.touches.length || samples.length < 3) return;
    if (Math.abs(el.scrollTop - startTop) < 8) return;         // the list did not scroll: a tap, a slider, a drag of something else
    var now = performance.now(), s = samples;
    // when the finger last really moved
    var lastMove = s[s.length - 1][0];
    for (var i = s.length - 1; i > 0; i--){ if (Math.abs(s[i][2] - s[i - 1][2]) > 1.5){ lastMove = s[i][0]; break; } }
    var pause = now - lastMove;
    if (pause > PAUSE_MAX) return;                             // held still: meant to stop here
    // the fastest stretch (at least 60 ms long, so one jumpy touch reading is not a flick) in the moments before it stopped
    var best = 0, from = lastMove - LOOK;
    for (var a = 0; a < s.length; a++){
      if (s[a][0] < from || s[a][0] > lastMove) continue;
      for (var b = a + 1; b < s.length && s[b][0] <= lastMove; b++){
        var dt = s[b][0] - s[a][0]; if (dt < 60) continue;
        var dx = s[b][1] - s[a][1], dy = s[b][2] - s[a][2];
        if (Math.abs(dx) > Math.abs(dy) * 1.2) break;          // sideways: leave it to whatever swipes sideways
        var v = dy / dt; if (Math.abs(v) > Math.abs(best)) best = v;
        break;
      }
    }
    // it must go the same way the list moved
    var dir = el.scrollTop - startTop; if (!best || (best > 0) === (dir > 0) || Math.abs(best) < MIN_V) return;
    if (Math.abs(s[s.length - 1][2] - s[0][2]) < MIN_TRAVEL) return;   // a short nudge, not a swipe
    var v0 = -Math.sign(best) * (Math.abs(best) - DEAD_V) * boost() * (1 - 0.35 * pause / PAUSE_MAX); // a longer rest before lifting keeps a bit less speed
    v0 = Math.max(-8, Math.min(8, v0));
    glide(el, v0);
  }, { capture: true, passive: true });
  document.addEventListener('touchcancel', function(){ scroller = null; }, { capture: true, passive: true });

  function glide(el, v){
    stop();
    // hold the list still for Android's own fling (if it started one), and move it from here
    var c = coast = { el: el, ov: el.style.overflowY, raf: 0 }, last = performance.now(), T = tau(), carry = 0;
    el.style.overflowY = 'hidden';
    var step = function(now){
      if (coast !== c) return;
      var dt = Math.min(34, now - last); last = now;
      // Move on from where the list is now, not from where the glide left it: a long song list lays out its rows as they
      // come near the screen, and the browser nudges the scroll position each time to keep things in place. Taking that
      // nudge as "someone else moved the list" used to stop the glide dead, over and over. carry keeps the part of a pixel
      // the list could not move yet, so a slow end still creeps on smoothly.
      var max = el.scrollHeight - el.clientHeight, from = el.scrollTop, want = from + v * dt + carry;
      v *= Math.exp(-dt / T);
      if (want <= 0 || want >= max){ el.scrollTop = Math.max(0, Math.min(max, want)); stop(); return; }
      el.scrollTop = want; carry = want - el.scrollTop;
      if (Math.abs(carry) > 2){ stop(); return; }                // the list would not move (it hit something): let go
      if (Math.abs(v) < 0.02){ stop(); return; }
      c.raf = requestAnimationFrame(step);
    };
    c.raf = requestAnimationFrame(step);
  }
  window.addEventListener('wheel', stop, { passive: true });
  document.addEventListener('visibilitychange', stop);

  // ---- Settings ----
  function label(){ return str < 20 ? 'Light' : str < 45 ? 'Gentle' : str < 65 ? 'Medium' : str < 85 ? 'Strong' : 'Max'; }
  function wire(){
    var tg = document.getElementById('coast-toggle'), sl = document.getElementById('coast-strength-slider'),
        val = document.getElementById('coast-strength-value'), row = document.getElementById('coast-strength-row');
    if (!tg || !sl) return;
    var paint = function(){ tg.checked = on; sl.value = str; sl.disabled = !on; if (val) val.textContent = label(); if (row) row.classList.toggle('off', !on); };
    tg.addEventListener('change', function(){ on = tg.checked; lsSet(KEY_ON, on ? '1' : '0'); if (!on) stop(); paint(); });
    sl.addEventListener('input', function(){ str = +sl.value; lsSet(KEY_STR, String(str)); paint(); });
    paint();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire); else wire();
  window.PPCoast = { stop: stop, on: function(){ return on; } };
})();
