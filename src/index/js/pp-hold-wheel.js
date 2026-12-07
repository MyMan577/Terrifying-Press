/* The hold wheel: hold a finger still and six commands open in a ring around it. Slide toward one and lift to run it;
   lift where it opened and the ring stays up, so a command can be tapped instead (a tap anywhere else closes it).
   Shared by every hold in the app: the screens and the tab bar (pp-widgets-layout.js) and the video / disc (part 10).
   Loaded early (after pp-touch.js); its elements are made on first use. Styles: css part 05, "#hold-wheel". */
(function(){
  // Clockwise from the top. deg: 0 = right, 90 = down (screen coordinates).
  var DIRS = [
    { id: 'n',  label: 'Up',         deg: -90 },
    { id: 'ne', label: 'Up right',   deg: -30 },
    { id: 'se', label: 'Down right', deg: 30 },
    { id: 's',  label: 'Down',       deg: 90 },
    { id: 'sw', label: 'Down left',  deg: 150 },
    { id: 'nw', label: 'Up left',    deg: -150 }
  ];
  var R = 96;        // finger to each command's centre
  var DEAD = 34;     // closer than this to the centre picks nothing
  var el = null, box, ring, hub, cur = null;

  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"]/g, function(c){ return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function buzz(ms){ try { if (navigator.vibrate) navigator.vibrate(ms); } catch(e){} }
  function build(){
    if (el) return;
    el = document.createElement('div');
    el.id = 'hold-wheel'; el.hidden = true;
    el.innerHTML = '<div class="hw-box"><div class="hw-ring"></div><div class="hw-hub"><span></span></div></div>';
    document.body.appendChild(el);
    box = el.querySelector('.hw-box'); ring = el.querySelector('.hw-ring'); hub = el.querySelector('.hw-hub span');
    el.addEventListener('click', function(e){ if (cur) cur._tap(e); });
    window.addEventListener('blur', function(){ if (cur) cur.cancel(); });
    document.addEventListener('visibilitychange', function(){ if (document.hidden && cur) cur.cancel(); });
  }
  // While the finger is down on an open wheel, the page must not scroll (Android would cancel the press for the scroll).
  function noScroll(e){ if (e.cancelable) e.preventDefault(); }

  /**
   * Opens the wheel at (x, y). items: six entries in DIRS order, each { label, short, icon (svg markup) } or null for an
   * empty place. onPick(i) runs the chosen one. Returns the controller, or null when every place is empty.
   */
  function open(o){
    var items = (o.items || []).slice(0, 6);
    while (items.length < 6) items.push(null);
    if (!items.some(Boolean)) return null;
    build();
    if (cur) cur.cancel();
    var cx, cy, fx = o.x, fy = o.y, pick = -2, sticky = false, stickyAt = 0, done = false;
    // Picking goes by where the finger moves from where it started (fx, fy), so it works the same when the ring had to
    // be moved to fit on the screen (a hold on the tab bar)
    var m = R + 40, vw = window.innerWidth, vh = window.innerHeight;
    cx = Math.min(Math.max(o.x, m), vw - m); cy = Math.min(Math.max(o.y, m + 40), vh - m);   // room for the label above
    box.style.left = cx + 'px'; box.style.top = cy + 'px';
    ring.innerHTML = DIRS.map(function(d, k){
      var it = items[k], r = d.deg * Math.PI / 180;
      return '<button type="button" class="hw-item' + (it ? '' : ' empty') + '" data-k="' + k + '" style="--x:' + (Math.cos(r) * R).toFixed(1) + 'px;--y:' + (Math.sin(r) * R).toFixed(1) + 'px">' +
        (it ? (it.icon || '') + '<small>' + esc(it.short || it.label) + '</small>' : '') + '</button>';
    }).join('');
    function setPick(i){
      if (i === pick) return;
      pick = i;
      ring.querySelectorAll('.hw-item').forEach(function(b, k){ b.classList.toggle('on', k === i); });
      hub.textContent = i >= 0 ? items[i].label : 'Slide to pick';
      if (i >= 0) buzz(6);
    }
    function pickAt(x, y){
      var dx = x - fx, dy = y - fy;
      if (Math.hypot(dx, dy) < DEAD) return -1;
      var a = Math.atan2(dy, dx) * 180 / Math.PI, best = -1, bestD = 1e9;
      DIRS.forEach(function(d, k){
        if (!items[k]) return;
        var diff = Math.abs(a - d.deg) % 360; if (diff > 180) diff = 360 - diff;
        if (diff < bestD){ bestD = diff; best = k; }
      });
      return bestD <= 45 ? best : -1;
    }
    function fingerUp(){ document.removeEventListener('touchmove', noScroll, { passive: false }); }
    function close(){
      if (done) return; done = true;
      fingerUp();
      el.classList.remove('open', 'sticky'); el.hidden = true;
      if (cur === ctl) cur = null;
      if (o.onClose) try { o.onClose(); } catch(e){}
    }
    function run(i){
      close();
      if (i >= 0 && items[i] && o.onPick) try { o.onPick(i); } catch(e){ if (typeof ppCaught === 'function') ppCaught(e); }
    }
    var ctl = {
      move: function(x, y){ if (!done && !sticky) setPick(pickAt(x, y)); },
      end: function(x, y){
        if (done || sticky) return;
        fingerUp();
        var k = pickAt(x, y);
        if (k >= 0){ run(k); return; }
        if (Math.hypot(x - fx, y - fy) < DEAD){
          // Lifted where it opened: it stays up for a tap. It now covers the screen, so that tap never reaches the page.
          sticky = true; stickyAt = performance.now(); el.classList.add('sticky');
          setPick(-1); hub.textContent = 'Tap one, or tap away';
          return;
        }
        close();   // lifted between two commands: nothing
      },
      cancel: close,
      /** True while a finger is choosing (not once it was left open for a tap, nor after it closed). */
      active: function(){ return !done && !sticky; },
      isOpen: function(){ return !done; },
      _tap: function(e){
        if (!sticky || performance.now() - stickyAt < 350) return;   // the click from the lift that left it open
        var b = e.target.closest && e.target.closest('.hw-item');
        run(b ? +b.dataset.k : -1);
      }
    };
    cur = ctl;
    setPick(-1);
    el.classList.remove('sticky', 'open'); el.hidden = false;
    document.addEventListener('touchmove', noScroll, { passive: false });
    requestAnimationFrame(function(){ if (!done) el.classList.add('open'); });
    buzz(12);
    return ctl;
  }

  // Settings > Hold gestures, the three main switches: what a hold may start anywhere in the app.
  //  layout: Edit this layout (from the wheel)   select: selecting songs, cards and rows   bubble: the Beat Bubble pop-up
  var TKEY = 'ppHoldToggles';
  function toggles(){
    var o = {}; try { o = JSON.parse(localStorage.getItem(TKEY) || '{}') || {}; } catch(e){}
    var oldLayout = true; try { oldLayout = localStorage.getItem('ppHoldLayout') !== '0'; } catch(e){}   // the old "Hold to edit the layout"
    return { layout: o.layout != null ? o.layout !== false : oldLayout, select: o.select !== false, bubble: o.bubble !== false };
  }

  window.PPHoldWheel = {
    /** May a hold start this ('layout', 'select' or 'bubble')? */
    allowed: function(name){ return toggles()[name] !== false; },
    setAllowed: function(name, on){ var t = toggles(); t[name] = !!on; try { localStorage.setItem(TKEY, JSON.stringify(t)); } catch(e){} },
    resetAllowed: function(){ try { localStorage.removeItem(TKEY); } catch(e){} },
    DIRS: DIRS,
    open: open,
    buzz: buzz,
    /** The wheel that is up, if any. */
    current: function(){ return cur; }
  };
})();
