/* Error log: everything that goes wrong is noted on this phone only, so it can be copied into a bug report from Settings.
   Nothing is sent anywhere. Loaded first so it also catches errors while the app starts. The alarm page loads it too.

   What reaches it:
     error, promise   nothing caught it, so whatever was running stopped there
     handled          a catch block caught it and the app carried on. tools/assemble.py makes every catch block in the app
                      report here (ppCaught), and .catch(...) on a promise does too, so nothing has to be added by hand
     console          console.error, and a console.warn that is about a failure
     load, playback   a script, style or picture of the app, a song or a video that would not load
     freeze, stall    the page stopped answering, or a song or video should be playing but does not move
     closed           Android ended the app: a crash, not responding, out of memory (StoragePlugin.exits)
   What is left out: harmless() below, the browser's routine refusals, which change nothing for the person or the player.
   The same problem again is counted on its first entry, so one that repeats cannot push the others out. */
(function(){
  var ALARM = /alarm\.html$/.test(location.pathname), KEY = ALARM ? 'ppErrorLogAlarm' : 'ppErrorLog', MAX = 150;
  var SERIOUS = { error: 3, promise: 3, playback: 3, closed: 3, freeze: 3, stall: 3, load: 2, console: 1, handled: 0 };
  var buf = null, timer = 0, dirty = false, wrote = 0;
  function read(k){ try { var l = JSON.parse(localStorage.getItem(k)); return Array.isArray(l) ? l : []; } catch(e){ return []; } }
  function load(){ return buf || (buf = read(KEY)); }
  function flush(){ clearTimeout(timer); timer = 0; if (!dirty) return; dirty = false; wrote = Date.now(); try { localStorage.setItem(KEY, JSON.stringify(load())); } catch(e){} sync(); }
  // Saved at once for something serious (the app may be about to close), else within a second.
  function save(now){ dirty = true; if (now && Date.now() - wrote > 1000) flush(); else if (!timer) timer = setTimeout(flush, 800); }
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', function(){ if (document.hidden) flush(); });

  // ---- what was going on: the screen, and the last thing tapped (its name in the code, never a song's title) ----
  var tap = '', tapAt = 0;
  window.addEventListener('click', function(e){
    var t = e.target && e.target.closest && (e.target.closest('button, a, input, select, summary, label, [role="button"], [data-act]') || e.target); if (!t) return;
    var n = t.id ? '#' + t.id : '';
    for (var i = 0; !n && i < t.attributes.length; i++){ var a = t.attributes[i]; if (/^data-/.test(a.name)) n = a.name + (/^[\w:|.-]{1,30}$/.test(a.value) ? '=' + a.value : ''); }
    tap = n || t.tagName.toLowerCase() + (typeof t.className === 'string' && t.className ? '.' + t.className.trim().split(/\s+/)[0] : ''); tapAt = Date.now();
  }, true);
  function around(){
    var b = document.body, o = [];
    if (!b) return 'starting';
    if (document.getElementById('pp-loader')) o.push('starting');
    if (ALARM) o.push('alarm');
    var g = document.querySelector('#pp-game.open iframe'); if (g){ var gn = /games\/([\w-]+)/.exec(g.src || ''); o.push(gn ? 'in the game ' + gn[1] : 'in a page over the app'); }
    if (window.ppPodOn && window.ppPodOn()) o.push('in PressPod');
    if (b.hasAttribute('data-pl-player')) o.push('player open, layout ' + (b.getAttribute('data-lsa-mode') || 'classic')); else if (b.getAttribute('data-pl-view')) o.push('on ' + b.getAttribute('data-pl-view'));
    if (document.hidden) o.push('in the background');
    if (tap && Date.now() - tapAt < 4000) o.push('just tapped ' + tap);
    return o.join(', ');
  }

  // ---- adding ----
  function add(kind, msg, where, at){
    try {
      msg = String(msg == null ? '' : msg).slice(0, 1500); if (!msg) return null;
      var l = load(), t = at || Date.now(), i, x;
      for (i = l.length - 1; i >= 0; i--) if (l[i].k === kind && l[i].m === msg && (l[i].w || '') === (where || '')) break;
      if (i >= 0){ x = l.splice(i, 1)[0]; x.n = (x.n || 1) + 1; if (!x.f) x.f = x.t; x.t = t; }
      else x = { t: t, k: kind, m: msg, w: where || '' };
      if (!at) x.a = around();
      l.push(x);
      while (l.length > MAX){                                          // full: the oldest one the app got over goes first
        for (i = 0; i < l.length - 1 && SERIOUS[l[i].k] !== 0; i++);
        l.splice(i < l.length - 1 ? i : 0, 1);
      }
      save(SERIOUS[kind] === 3);
      return x;
    } catch(e){ return null; }
  }
  function describe(e){
    if (e == null) return '';
    if (typeof e !== 'object' && typeof e !== 'function') return String(e);
    var name = e.name || '', msg = e.message || '', head = msg ? (name && msg.indexOf(name) !== 0 ? name + ': ' : '') + msg : name;
    if (!head){ try { head = JSON.stringify(e); } catch(x){} if (!head || head === '{}') head = String(e); }
    if (e.code != null && typeof e.code !== 'object' && String(e.code) !== '0' && !(typeof DOMException === 'function' && e instanceof DOMException)) head += ' (' + e.code + ')';
    var st = e.stack ? String(e.stack).split('\n').filter(function(s){ return /^\s*at |@/.test(s); }).slice(0, 8).join('\n') : '';
    return head + (st ? '\n' + st : '');
  }
  // An error object is noted once, however many hands it passes through (caught, printed, thrown on). If it turns out
  // to be worse than it first looked, its entry is raised to the worse kind.
  var known = typeof WeakMap === 'function' ? new WeakMap() : null;
  function note(kind, e, where, before){
    var obj = e && typeof e === 'object', had = obj && known && known.get(e);
    if (had){ if (had.x && SERIOUS[kind] > SERIOUS[had.x.k]){ had.x.k = kind; if (where) had.x.w = where; save(true); } return; }
    if (harmless(e, kind)){ if (obj && known) known.set(e, {}); return; }
    var x = add(kind, (before ? before + ' ' : '') + describe(e), where);
    if (obj && known) known.set(e, { x: x });
  }

  // ---- what is not worth noting ----
  var REFUSED = { AbortError: 1, NotAllowedError: 1 };                 // a play() cut short, something canceled, a permission turned down
  function harmless(e, kind){
    var msg = String((e && e.message) || e || ''), name = (e && e.name) || '';
    if (!msg && !name) return true;
    if (REFUSED[name] || /^ResizeObserver loop|play\(\) request was interrupted|No active pointer with the given id/.test(msg)) return true;
    if (/^(user )?cancell?ed\b|\bcancell?ed by (the )?user/i.test(msg)) return true;
    if (navigator.onLine === false && /Failed to fetch|NetworkError|Load failed|Unable to resolve host/i.test(msg)) return true;   // no internet: nothing is broken
    if (kind !== 'handled') return false;
    if (e && e.ppSay) return true;   // an answer for the person ("nothing new to find"), not a fault
    // caught on purpose: asking whether something exists or is supported, and reading a setting that was never saved
    if (name === 'NotSupportedError' || name === 'SecurityError') return true;
    if (name === 'SyntaxError' && /Unexpected end of JSON input|"undefined" is not valid JSON/.test(msg)) return true;
    return (e && e.code === 'UNIMPLEMENTED') || /not implemented on (web|android)/i.test(msg);
  }

  // ---- errors nothing caught, and things that would not load ----
  window.addEventListener('error', function(e){
    if (!e) return;
    var t = e.target;
    if (e.message){
      var w = String(e.filename || '').split('/').pop() + ':' + (e.lineno || 0) + ':' + (e.colno || 0);
      if (!harmless(e.error || e.message, 'error')) note('error', e.error || e.message, w);
      return;
    }
    if (!t || !t.tagName) return;
    if (t.tagName === 'SCRIPT') add('load', 'A script did not load: ' + (t.src || ''));
    else if (t.tagName === 'LINK' && /stylesheet/.test(t.rel)) add('load', 'A style did not load: ' + (t.href || ''));
    else if (t.tagName === 'IMG'){ if (t.isConnected && (/^(blob|file|content):/.test(t.src) || (t.src || '').indexOf(location.origin + '/') === 0)) add('load', 'A picture could not be shown' + (t.id || t.className ? ' (' + (t.id || String(t.className).split(' ')[0]) + ')' : '')); }
    else if (t.tagName === 'AUDIO' || t.tagName === 'VIDEO'){
      var el = (t.id && document.getElementById(t.id)) || t, er = el.error || t.error;       // by id: the native player stands in for it
      if (!er || /Empty src|MEDIA_ELEMENT_ERROR: Empty/i.test(er.message || '') || !(el.currentSrc || el.src)) return;   // emptied on purpose
      add('playback', (t.tagName === 'AUDIO' ? 'A song' : 'A video') + ' could not be played: ' + (er.message || '') + ' (code ' + er.code + ')');
    }
  }, true);
  window.addEventListener('unhandledrejection', function(e){ if (e) note('promise', e.reason == null ? 'A promise failed without a reason' : e.reason); });
  window.addEventListener('webglcontextlost', function(e){ if (e.target && e.target.isConnected) add('error', 'The graphics chip dropped a picture (WebGL context lost)' + (e.target.id ? ', ' + e.target.id : '')); }, true);

  // ---- errors the app prints ----
  function printed(args, warn){
    var a = [].slice.call(args), err = a.find(function(x){ return x && typeof x === 'object' && (x instanceof Error || (typeof DOMException === 'function' && x instanceof DOMException)); });
    var words = a.filter(function(x){ return x !== err; }).map(function(x){ if (x && typeof x === 'object'){ try { return JSON.stringify(x); } catch(e){} } return String(x); }).join(' ');
    if (/^\s*(\x1b\[[\d;]*m)?\d{4}-\d\d-\d\d[^\n]*\[[WIV]:/.test(words)) return;                // the AI runtime's own warnings
    if (err) note(warn ? 'handled' : 'console', err, '', words);
    else if (words && !harmless(words, 'console') && (!warn || /fail|error|could ?n.t|could not|cannot|unavailable|corrupt|timed? ?out|crash/i.test(words))) add(warn ? 'handled' : 'console', words);
  }
  ['error', 'warn'].forEach(function(k){
    var was = console[k];
    console[k] = function(){ try { printed(arguments, k === 'warn'); } catch(e){} return was.apply(console, arguments); };
  });

  // ---- errors the app catches and carries on from ----
  // At most 40 a second are looked at, so one thrown on every frame costs nothing.
  var sec = 0, inSec = 0;
  window.ppCaught = function(e){
    try {
      if (e == null) return;
      var s = Math.floor(Date.now() / 1000); if (s !== sec){ sec = s; inSec = 0; } if (++inSec > 40) return;
      note('handled', e);
    } catch(x){}
  };
  var pc = Promise.prototype.catch;
  Promise.prototype.catch = function(fn){
    return pc.call(this, typeof fn !== 'function' ? fn : function(e){ window.ppCaught(e); return fn.call(this, e); });
  };
  // a background worker that does not start, or sends something that cannot be read, tells only its own object
  if (window.Worker && window.Proxy){
    var W = window.Worker;
    window.Worker = new Proxy(W, { construct: function(T, args, N){
      var w = Reflect.construct(T, args, N === window.Worker ? T : N);
      w.addEventListener('error', function(e){ if (!e.message) add('load', 'A background worker did not start'); });   // its other errors reach the window above
      w.addEventListener('messageerror', function(){ add('error', 'A message from a background worker could not be read'); });
      return w;
    } });
  }

  // ---- freezes: the page answered nothing for a second or more while on screen ----
  // The start has its own check (loader-finish.js), so nothing is counted until the loading screen is gone.
  var FREEZE = 1000;
  (function(){
    if (typeof PerformanceObserver !== 'function') return;
    var types = PerformanceObserver.supportedEntryTypes || [], loaf = types.indexOf('long-animation-frame') >= 0; if (!loaf && types.indexOf('longtask') < 0) return;
    var ready = 0;
    new PerformanceObserver(function(list){
      if (!ready){ if (document.body && !document.getElementById('pp-loader') && document.readyState === 'complete') ready = performance.now(); return; }
      list.getEntries().forEach(function(x){
        var ms = loaf ? x.blockingDuration : x.duration; if (ms < FREEZE || document.hidden) return;
        var who = (x.scripts || []).slice().sort(function(a, b){ return b.duration - a.duration; }).slice(0, 3).map(function(s){
          return '  ' + Math.round(s.duration) + ' ms in ' + (s.sourceFunctionName || 'a function') + ' (' + s.invoker + ') ' + String(s.sourceURL || '').split('/').pop() + (s.sourceCharPosition >= 0 ? ' at character ' + s.sourceCharPosition : ''); });
        add('freeze', 'The app stopped answering for ' + (ms / 1000).toFixed(1) + ' s' + (who.length ? '\n' + who.join('\n') : ''));
      });
    }).observe({ type: loaf ? 'long-animation-frame' : 'longtask' });
  })();

  // ---- playback that should be moving and is not ----
  var STUCK = 4000, GIVEUP = 15000, watch = {};
  function look(id, kind){
    var el = document.getElementById(id), w = watch[id] || (watch[id] = { pos: -1, at: 0, seen: 0, told: false }), now = performance.now(), S = el && el.__pp;
    var gap = now - w.seen; w.seen = now;
    var on = el && !el.paused && !el.ended && !(S && S.active && S.state === 'ready' && !S.playing) &&   // ready but held: a call or another app has the sound
      (el.currentSrc || el.src) && !(el.duration > 0 && el.currentTime > el.duration - 0.7), pos = on ? el.currentTime : -1;
    var src = on ? el.currentSrc || el.src : '';
    var moved = !on || w.src !== src || Math.abs(pos - w.pos) > 0.05;
    if (moved || gap > 3000){                                          // gap: the phone was asleep or held this page back, so nothing is known
      if (moved && w.at && !w.gone && el && (!on || w.src === src) && now - w.at >= STUCK && gap <= 3000) tell(((now - w.at) / 1000).toFixed(0) + ' s, then ' + (on ? 'went on' : 'was stopped'));
      w.pos = pos; w.src = src; w.at = on ? now : 0; w.gone = false; return;
    }
    if (!w.gone && now - w.at >= GIVEUP){ w.gone = true; tell('more than ' + GIVEUP / 1000 + ' s'); }
    function tell(t){
      var net = /^https?:/.test(w.src) && w.src.indexOf(location.origin) !== 0;
      add('stall', 'A ' + kind + ' stood still for ' + t + ' (at ' + Math.round(Math.max(0, w.pos)) + ' s; ' + (S && S.active ? 'phone player, ' + S.state : 'web player, ready ' + el.readyState + ', network ' + el.networkState) + (el.seeking ? ', seeking' : '') + (net ? ', from the internet' : '') + ')');
    }
  }

  // ---- the app closed by Android since last time (StoragePlugin.exits) ----
  // Where the app is, and how much memory its page holds, is noted every ten seconds on screen, so that a crash, which leaves
  // no time to note anything, can be told from the last of these.
  var SEEN = 'ppErrorLogSeen', last = null; try { last = JSON.parse(localStorage.getItem(SEEN)); } catch(e){}
  function seen(){
    if (document.hidden) return; var m = performance.memory && performance.memory.usedJSHeapSize;
    try { localStorage.setItem(SEEN, JSON.stringify({ t: Date.now(), a: around() + (m ? ', page memory ' + Math.round(m / 1048576) + ' MB' : '') })); } catch(e){}
  }
  if (!ALARM) setTimeout(function(){ seen(); setInterval(seen, 10000); }, 6000);
  function exits(){
    var P = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.PPStorage, K = 'ppErrorLogExit'; if (ALARM || !P || !P.exits) return;
    var since = 0; try { since = +localStorage.getItem(K) || 0; } catch(e){}
    // once, crashes in native code already in the log are read again: Android's own report of them is shown now
    var A = 'ppErrorLogTrace', again = since; try { if (!localStorage.getItem(A)) again = 0; } catch(e){}
    P.exits({ since: since, again: again }).then(function(r){
      var newest = since; try { localStorage.setItem(A, '1'); } catch(e){}
      ((r && r.list) || []).slice().reverse().forEach(function(x){ newest = Math.max(newest, x.t); 
        for (var l = load(), i = l.length - 1; i >= 0; i--) if (l[i].k === 'closed' && l[i].t === x.t && /native code/.test(l[i].m)) l.splice(i, 1);
        var y = add('closed', x.why + (x.more ? '\n' + x.more : ''), '', x.t);
        if (y && last && x.t >= last.t - 1000 && x.t - last.t < 20000) y.a = last.a;
      });
      load().sort(function(a, b){ return a.t - b.t; }); save();
      try { localStorage.setItem(K, String(newest)); } catch(e){}
    }, function(){});
  }

  // ---- Settings > Error log ----
  function all(){ return ALARM ? load() : load().concat(read('ppErrorLogAlarm')).sort(function(a, b){ return a.t - b.t; }); }
  function text(){
    var l = all(), out = ['Press Play ' + (window.Capacitor && Capacitor.ppDesktop ? 'for Windows ' : '') + (+window.PP_BUILD ? (window.PP_VERSION || '1.0') + '.' + window.PP_BUILD : 'local build'), navigator.userAgent, 'Copied ' + new Date().toISOString(), ''];
    if (!l.length) out.push('No errors noted.');
    l.forEach(function(x){
      out.push('[' + new Date(x.t).toISOString() + '] ' + x.k + (x.n > 1 ? ' (x' + x.n + (x.f ? ' since ' + new Date(x.f).toISOString() : '') + ')' : '') + (x.w ? ' at ' + x.w : ''));
      if (x.a) out.push('While: ' + x.a);
      out.push(x.m); out.push('');
    });
    return out.join('\n');
  }
  function sync(){
    var el = document.getElementById('errlog-status'); if (!el) return;
    var l = all(), n = l.length;
    el.textContent = n ? n + ' problem' + (n === 1 ? '' : 's') + ' noted. The newest was ' + new Date(l[n - 1].t).toLocaleString() + '.' : 'No problems noted.';
  }
  function flash(btn, msg){ var o = btn.textContent; btn.textContent = msg; setTimeout(function(){ btn.textContent = o; }, 1800); }
  function copy(btn){
    var t = text();
    var fallback = function(){
      try {
        var ta = document.createElement('textarea'); ta.value = t; ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select(); var ok = document.execCommand('copy'); ta.remove();
        flash(btn, ok ? 'Copied' : 'Could not copy');
      } catch(e){ flash(btn, 'Could not copy'); }
    };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(function(){ flash(btn, 'Copied'); }, fallback);
      else fallback();
    } catch(e){ fallback(); }
  }
  window.ppErrorLog = { add: add, text: text, clear: function(){ buf = []; dirty = false; try { localStorage.removeItem(KEY); localStorage.removeItem('ppErrorLogAlarm'); } catch(e){} sync(); } };
  document.addEventListener('DOMContentLoaded', function(){
    var c = document.getElementById('errlog-copy-btn'), s = document.getElementById('errlog-share-btn'), x = document.getElementById('errlog-clear-btn');
    if (c) c.addEventListener('click', function(){ copy(c); });
    if (x) x.addEventListener('click', function(){ window.ppErrorLog.clear(); });
    var Sh = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Share;
    if (s && Sh && Sh.share){
      s.hidden = false;
      s.addEventListener('click', function(){ Sh.share({ title: 'Press Play error log', text: text() }).then(null, function(){}); });
    }
    if (window.ppEvery) window.ppEvery(function(){ look('audio', 'song'); look('video-el', 'video'); }, 1000);
    setTimeout(exits, 4000);
    sync();
  });
})();
