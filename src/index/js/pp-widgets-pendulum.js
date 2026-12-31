  // ===================== Press Play Pendulum: alarms and the Pomodoro =====================
  // A tab of its own with two parts. Alarms: daily (or one-off) alarms that start your music, the volume rising slowly;
  // on Android they are also set as real alarm clocks, so they ring with the app closed (NotifyPlugin.alarms in
  // JobsPlugin.kt). Pomodoro: a focus timer with its own tab: focus, a short break, focus again, and a long break every few rounds. It can start
  // your music when you focus and fade it out for breaks, keeps what you worked on, and shows today, the week and your
  // streak. The Pomodoro widget is a small window onto the same timer. Everything is kept in localStorage 'ppPomoV1'.
  // Times are kept as end times, so the timer is right after the app was in the background or closed: on coming back,
  // the phases that ended meanwhile are counted (and with "Start the next one by itself", it carries on from there).
  var POMO_ID = '__clock', PO_KEY = 'ppPomoV1';
  // Press Play Lite ("Just play. Nothing else.") leaves Pendulum out: no tab, no widgets, and no alarm or Pomodoro goes
  // off (the phone's alarm clocks are taken away too). Everything is kept, and comes back when Lite is switched off.
  // Focus keeps it. Switching mode reloads the app, so this is read once.
  var PEND_LITE = (function(){ try { return localStorage.getItem('ppLiteMode') === '1'; } catch(e){ return false; } })(), PEND_OFF = PEND_LITE || !!(window.ppToolOff && window.ppToolOff('pendulum'));
  window.addEventListener('ppextras', function(e){ if (e.detail && e.detail.name === 'pendulum'){ PEND_OFF = PEND_LITE || !e.detail.on; if (PEND_OFF && openPageId === POMO_ID) closePage(); applyTabs(); } });
     // POMO_ID: the tab's page id (pp-widgets-layout.js treats it as this tab)
  // The alarm page (www/alarm.html, opened by AlarmActivity.kt when an alarm goes off on Android) runs this file too,
  // for the ringing screen and its widgets only: there nothing rings, ticks or is saved; Snooze and Stop go to the page.
  var ALPAGE = window.__ppAlarmPage || null;
  var PO_DEF = { focus: 25, short: 5, long: 15, every: 4, auto: true, goal: 8, chime: true, buzz: true, awake: false, fm: 'resume', bm: 'pause' };
  var PO_NAME = { focus: 'Focus', short: 'Short break', long: 'Long break' };
  var PO = (function(){
    var p = {}; try { p = JSON.parse(localStorage.getItem(PO_KEY)) || {}; } catch(e){}
    p.s = Object.assign({}, PO_DEF, p.s || {});
    if (!PO_NAME[p.ph]) p.ph = 'focus';
    p.round = +p.round || 0; p.log = p.log || {}; p.hist = p.hist || []; p.task = p.task || '';
    return p;
  })();
  function poSave(){ if (ALPAGE) return; try { localStorage.setItem(PO_KEY, JSON.stringify(PO)); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); } }
  function poLen(ph){ return Math.max(1, +PO.s[ph] || PO_DEF[ph]) * 60000; }
  function poLeft(){ return PO.run ? Math.max(0, PO.end - Date.now()) : PO.left != null ? PO.left : poLen(PO.ph); }
  function poToday(){ return PO.log[dayKey(new Date())] || { n: 0, ms: 0 }; }
  function poNext(){ return PO.ph !== 'focus' ? 'focus' : (PO.round + 1) % Math.max(1, +PO.s.every || 4) === 0 ? 'long' : 'short'; }

  // ---------- going from one phase to the next ----------
  function poFinish(at, counted){
    if (PO.ph === 'focus' && counted){
      var k = dayKey(new Date(at)), d = PO.log[k] = PO.log[k] || { n: 0, ms: 0 };
      d.n++; d.ms += poLen('focus');
      PO.hist.unshift({ at: at, task: PO.task || '', min: Math.round(poLen('focus') / 60000) }); PO.hist = PO.hist.slice(0, 40);
      // a year of days is plenty
      var keys = Object.keys(PO.log); if (keys.length > 400) keys.sort(function(a, b){ return dayNum(a) - dayNum(b); }).slice(0, keys.length - 370).forEach(function(x){ delete PO.log[x]; });
    }
    var next = poNext();
    if (PO.ph === 'focus' && counted) PO.round++;
    PO.ph = next; PO.left = null;
    if (PO.s.auto){ PO.run = true; PO.end = at + poLen(next); } else { PO.run = false; }
    return next;
  }
  function poTick(){
    if (PEND_OFF || ALPAGE) return false;
    if (!PO.run || Date.now() < PO.end) return false;
    var next, n = 0, focusDone = 0;
    while (PO.run && Date.now() >= PO.end && n++ < 12){ if (PO.ph === 'focus') focusDone++; next = poFinish(PO.end, true); }
    poSave();
    poAlert(next, focusDone);
    poMusic(next, true);
    poPaint();
    return true;
  }
  setInterval(function(){ if (!poTick() && PO.run) poPaint(); }, 1000);
  document.addEventListener('visibilitychange', function(){ if (!document.hidden){ poTick(); poPaint(); } });

  function poAlert(next, focusDone){
    var t = poToday(), goal = +PO.s.goal || 0;
    var msg = next === 'focus' ? 'Break over. Back to it!' : (focusDone ? 'Nice work! ' + (goal && t.n === goal ? 'That’s your goal for today. ' : '') : '') + (next === 'long' ? 'Time for a long break.' : 'Take a short break.');
    if (!(RS.pomo && !document.hidden)) toast('🍅 ' + msg);
    if (PO.s.buzz) try { navigator.vibrate && navigator.vibrate(next === 'focus' ? [120, 80, 120] : [250, 120, 250, 120, 250]); } catch(e){}
    if (PO.s.chime) poChime(next);
  }
  // a soft bell: up for a break, down to go back to work
  function chimeAt(c, out, t0, next){
    var notes = next === 'focus' ? [1046.5, 784, 659.3] : [659.3, 784, 1046.5];
    notes.forEach(function(f, k){
      var t = t0 + k * 0.22;
      [1, 2.76].forEach(function(m, j){
        var o = c.createOscillator(), g = c.createGain(); o.type = 'sine'; o.frequency.value = f * m;
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(j ? 0.05 : 0.22, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + (j ? 0.5 : 1.4));
        o.connect(g); g.connect(out); o.start(t); o.stop(t + 1.5);
      });
    });
  }
  function poChime(next){
    // on Android it plays through the phone (speaker or headphones, Settings in the Pomodoro); here, in the page
    if (nativeSound()){ soundWav('chime-' + (next === 'focus' ? 'down' : 'up')).then(function(w){ if (w) nativeSound().playSound({ wav: w, loop: false, speaker: PO.s.out === 'speaker', louder: false }).catch(function(){}); }); return; }
    var c = sfxCtx(); if (!c) return;
    chimeAt(c, sfxOut, c.currentTime + 0.05, next);
  }

  // ---------- music for each phase ----------
  function poPlaylists(){ var A = api(); return A ? A.playlists().filter(function(p){ return !p.libOnly && !p.stemOf; }) : []; }
  function poPlayPl(id, shuf){
    var A = api(); if (!A) return false;
    var t = A.tracks(), mine = t.map(function(x, i){ return (x.playlistIds || []).indexOf(id) >= 0 && !x.stem ? i : -1; }).filter(function(i){ return i >= 0; });
    if (!mine.length) return false;
    var st = liveState();
    if (st.playing && st.t && (st.t.playlistIds || []).indexOf(id) >= 0) return true;    // already playing from it
    if (shuf){ playQ(shuffled(mine)); return true; }
    var q = A.orderFor ? A.orderFor(mine, id) : mine; playQ(Array.isArray(q) ? q : mine); return true;
  }
  var fadeT = 0;
  function poFadePause(){
    var vo = document.getElementById('volume'); if (!liveState().playing) return;
    if (!vo){ click('play-btn'); return; }
    clearInterval(fadeT);
    var v0 = +vo.value, k = 0;
    fadeT = setInterval(function(){
      k++; inputTo('volume', Math.round(v0 * (1 - k / 12)));
      if (k >= 12){ clearInterval(fadeT); if (liveState().playing) click('play-btn'); setTimeout(function(){ inputTo('volume', v0); }, 250); }
    }, 200);
  }
  function poMusic(ph, auto){
    var s = PO.s, st = liveState(), K = kit();
    if (ph === 'focus'){
      if (!PO.run) return;
      if (s.fm === 'resume'){ if (!st.playing){ if (K && K.hasTrack()) click('play-btn'); else runAction('shuffleall'); } }
      else if (s.fm === 'shuffle'){ if (!st.playing) runAction('shuffleall'); }
      else if (s.fm && s.fm !== 'none'){ if (!poPlayPl(s.fm) && !st.playing) runAction('shuffleall'); }
    } else {
      if (s.bm === 'pause') poFadePause();
      else if (s.bm && s.bm !== 'keep' && PO.run) poPlayPl(s.bm);
    }
  }

  // ---------- what the buttons do (the tab and the widget share them) ----------
  function poDo(op, v){
    if (op === 'go'){
      if (PO.run){ PO.left = Math.max(0, PO.end - Date.now()); PO.run = false; }
      else { PO.end = Date.now() + poLeft(); PO.left = null; PO.run = true; poMusic(PO.ph); }
    }
    else if (op === 'reset'){ PO.run = false; PO.left = null; }
    else if (op === 'skip'){ var was = PO.run; PO.run = true; var nx = poFinish(Date.now(), false); if (!was && !PO.s.auto){ PO.run = false; } toast('🍅 ' + PO_NAME[nx] + (PO.run ? ' started.' : '.')); poMusic(nx); }
    else if (op === 'phase'){ if (PO.run) return; PO.ph = v; PO.left = null; }
    else if (op === 'cycle'){ PO.run = false; PO.left = null; PO.ph = 'focus'; PO.round = 0; }
    poSave(); poWake(); poPaint();
  }

  // keeps the screen on while the timer runs and its tab is open (Settings in the tab)
  var wakeLock = null;
  function poWake(){
    var want = PO.s.awake && PO.run && openPageId === POMO_ID && !document.hidden;
    if (want && !wakeLock && navigator.wakeLock) navigator.wakeLock.request('screen').then(function(l){ wakeLock = l; l.addEventListener('release', function(){ wakeLock = null; }); }).catch(function(){});
    if (!want && wakeLock){ try { wakeLock.release(); } catch(e){} wakeLock = null; }
  }
  document.addEventListener('visibilitychange', poWake);

  // ---------- the tab ----------
  function fmtClock(ms){ var s = Math.ceil(ms / 1000), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return (h ? h + ':' + pad(m) : m) + ':' + pad(s % 60); }
  function poStreak(){
    var d = dayNum(dayKey(new Date())), n = 0, has = {};
    Object.keys(PO.log).forEach(function(k){ if (PO.log[k].n) has[dayNum(k)] = 1; });
    if (!has[d]) d--; while (has[d]){ n++; d--; }
    return n;
  }
  function seg(k, list, cur){ return '<div class="pw-seg ppp-seg" data-ppp-set="' + k + '">' + list.map(function(x){ return '<button type="button" data-v="' + x[0] + '"' + (String(cur) === String(x[0]) ? ' class="on"' : '') + '>' + x[1] + '</button>'; }).join('') + '</div>'; }
  function tog(k, label, sub){ return '<label class="ppp-tog"><span><b>' + label + '</b>' + (sub ? '<small>' + sub + '</small>' : '') + '</span><input type="checkbox" data-ppp-set="' + k + '"' + (PO.s[k] ? ' checked' : '') + '></label>'; }
  function opts(list, cur){ return list.map(function(x){ return '<option value="' + esc(x[0]) + '"' + (String(cur) === String(x[0]) ? ' selected' : '') + '>' + esc(x[1]) + '</option>'; }).join(''); }
  var R = 46, CIRC = 2 * Math.PI * R;
  var PEND_SEC_KEY = 'ppPendSec', pendSec = (function(){ try { return localStorage.getItem(PEND_SEC_KEY) === 'pomo' ? 'pomo' : 'alarms'; } catch(e){ return 'alarms'; } })();
  function pendGo(sec){ pendSec = sec; try { localStorage.setItem(PEND_SEC_KEY, sec); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); } if (openPageId === POMO_ID) renderPage(); else openPage(POMO_ID); }
  // A part of Pendulum placed on another screen (Edit layout > Move to): Pendulum's page is drawn for it with every
  // other part taken out, so all the code that paints and handles the tab works on it as it is. Kept up to date as a live widget.
  function pendPartHTML(key, sel){
    if (PEND_OFF) return '';
    var keep = pendSec, tmp = document.createElement('div');
    pendSec = /^pp-/.test(key) ? 'pomo' : /^pa-/.test(key) ? 'alarms' : pendSec;
    try { pomoPage(tmp, true); } finally { pendSec = keep; }
    var part = tmp.querySelector(sel.replace(/^#pw-page\s*>\s*/, '')); if (!part) return '';
    (function prune(node){ [].slice.call(node.children).forEach(function(c){ if (c === part) return; if (c.contains(part)) prune(c); else c.remove(); }); })(tmp.firstElementChild);
    tmp.firstElementChild.classList.add('ppd-part');
    return '<div class="pw-pend-part" data-pw-live="pendpart">' + tmp.innerHTML + '</div>';
  }
  T.pendpart = { name:'Pendulum', icon:'alarm', kind:'block', builtin:true, hidden:true, zones:[], render:function(){ return ''; },
    live:function(w){ var p = w.querySelector('.ppp[data-ppp]'); if (p) poPaintTab(p); if (w.querySelector('.ppa, .ppa-next-pill')) alPaint(); } };
  // Your own widgets on Pendulum (layout zone 'pend-top', edited with the rest of the tab: Edit layout, or hold an empty spot on it).
  function pendZoneHTML(){ var has = !!(zoneItems('pend-top', false) || []).length || isEd('pend-top'); if (has) startTick(); return has ? '<div class="pw-pend-zone">' + renderZone('pend-top', null) + '</div>' : ''; }
  function pomoPage(el, copy){
    el.innerHTML = '<div class="ppd" data-sec="' + pendSec + '"><header class="ppp-h"><div><small>Press Play</small><h1>Pendulum</h1></div>' +
      (pendSec === 'pomo' ? '<div class="ppp-today"><b class="ppp-tn">0</b><span class="ppp-tg"></span><small>today</small></div>' : '<div class="ppa-next-pill"></div>') + '</header>' + (copy ? '' : pendZoneHTML()) +
      '<div class="ppd-sw"><button type="button" data-pend="alarms"' + (pendSec === 'alarms' ? ' class="on"' : '') + '>' + svg('alarm') + 'Alarms</button><button type="button" data-pend="pomo"' + (pendSec === 'pomo' ? ' class="on"' : '') + '>' + svg('tomato') + 'Pomodoro</button></div>' +
      '<div class="ppd-body"></div></div>';
    var bodyEl = el.querySelector('.ppd-body');
    if (pendSec === 'pomo') pomoSection(bodyEl); else alarmsSection(bodyEl);
    if (copy) return;
    var top = el.querySelector('.ppd'); el._pppSig = null; poPaint(); alPaint();
  }
  function pomoSection(el){
    var s = PO.s, pls = poPlaylists().map(function(p){ return [p.id, 'Play “' + p.name + '”']; });
    var mins = function(list){ return list.map(function(n){ return [n, n + ' min']; }); };
    el.innerHTML = '<div class="ppp" data-ppp="1">' +
      '<div class="ppp-phases">' + ['focus', 'short', 'long'].map(function(ph){ return '<button type="button" data-ppp="phase" data-v="' + ph + '">' + PO_NAME[ph] + '</button>'; }).join('') + '</div>' +
      '<div class="ppp-ring"><svg viewBox="0 0 100 100" aria-hidden="true"><circle class="ppp-tr" cx="50" cy="50" r="' + R + '"/><circle class="ppp-pr" cx="50" cy="50" r="' + R + '" stroke-dasharray="' + CIRC.toFixed(2) + '"/></svg>' +
        '<div class="ppp-in"><small class="ppp-ph"></small><b class="ppp-t" role="timer" aria-live="off"></b><span class="ppp-end"></span><span class="ppp-dots"></span></div></div>' +
      '<input class="ppp-task" type="text" maxlength="80" placeholder="What are you working on?" value="' + esc(PO.task) + '" aria-label="What you are working on">' +
      '<div class="ppp-ctl"><button type="button" class="ppp-sm" data-ppp="reset" aria-label="Start this one again">' + svg('undo') + '<span>Reset</span></button>' +
        '<button type="button" class="ppp-go" data-ppp="go"><span class="ppp-go-i"></span><span class="ppp-go-t"></span></button>' +
        '<button type="button" class="ppp-sm" data-ppp="skip" aria-label="Skip to the next one">' + svg('next') + '<span>Skip</span></button></div>' +
      '<p class="ppp-next"></p>' +
      '<section class="ppp-card"><h2>' + svg('music') + 'Music</h2>' +
        '<label class="ppp-f"><span>When you focus</span><select data-ppp-set="fm">' + opts([['resume', 'Play my music (carry on)'], ['shuffle', 'Shuffle everything'], ['none', 'Leave the music alone']].concat(pls), s.fm) + '</select></label>' +
        '<label class="ppp-f"><span>On breaks</span><select data-ppp-set="bm">' + opts([['pause', 'Fade it out and pause'], ['keep', 'Keep it playing']].concat(pls), s.bm) + '</select></label>' +
        '<div class="ppp-np"></div></section>' +
      '<section class="ppp-card"><h2>' + svg('clock') + 'Timer</h2>' +
        '<div class="ppp-f"><span>Focus for</span>' + seg('focus', mins([15, 20, 25, 30, 45, 50, 60]), s.focus) + '</div>' +
        '<div class="ppp-f"><span>Short break</span>' + seg('short', mins([3, 5, 10]), s.short) + '</div>' +
        '<div class="ppp-f"><span>Long break</span>' + seg('long', mins([10, 15, 20, 30]), s.long) + '</div>' +
        '<div class="ppp-f"><span>Long break after</span>' + seg('every', [[2, '2 rounds'], [3, '3'], [4, '4'], [5, '5'], [6, '6']], s.every) + '</div>' +
        '<div class="ppp-f"><span>Daily goal</span>' + seg('goal', [[0, 'None'], [4, '4'], [6, '6'], [8, '8'], [10, '10'], [12, '12']], s.goal) + '</div>' +
        tog('auto', 'Start the next one by itself', 'A break starts when focus ends, and focus when the break ends.') + tog('chime', 'Chime') +
        (nativeSound() ? '<div class="ppp-f ppp-f-in"><span>The chime plays through</span>' + seg('out', [['speaker', 'Speaker, even with headphones in'], ['phones', 'Headphones when they’re in']], PO.s.out || 'phones') + '</div>' : '') + tog('buzz', 'Vibrate') +
        tog('awake', 'Keep the screen on', 'While the timer runs and this tab is open.') + '</section>' +
      '<section class="ppp-card"><h2>' + svg('chart') + 'Progress</h2><div class="ppp-stats"></div><div class="ppp-week"></div><div class="ppp-hist"></div>' +
        '<button type="button" class="ppp-link" data-ppp="cycle">Start a new set of rounds</button></section>' +
      '</div>';
  }
  function poPaint(){
    document.querySelectorAll('.ppp[data-ppp]').forEach(poPaintTab);   // the tab, and any part of it placed on another screen
    var t = poToday(), goal = +PO.s.goal || 0;
    document.querySelectorAll('.ppd .ppp-today').forEach(function(hd){ setText(hd.querySelector('.ppp-tn'), String(t.n)); setText(hd.querySelector('.ppp-tg'), goal ? '/' + goal : ''); hd.classList.toggle('ppp-won', !!goal && t.n >= goal); });
    document.querySelectorAll('[data-pw-live="focus"]').forEach(function(w){ T.focus.live(w, null); });
  }
  function poPaintTab(el){
    var left = poLeft(), len = poLen(PO.ph), t = poToday(), goal = +PO.s.goal || 0, every = Math.max(1, +PO.s.every || 4);
    el.dataset.ph = PO.ph; el.classList.toggle('ppp-run', !!PO.run);
    setText(el.querySelector('.ppp-t'), fmtClock(left));
    setText(el.querySelector('.ppp-ph'), PO_NAME[PO.ph] + (PO.ph === 'focus' ? ' · round ' + (PO.round % every + 1) + ' of ' + every : ''));
    setText(el.querySelector('.ppp-end'), PO.run ? 'until ' + new Date(PO.end).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : PO.left != null ? 'Paused' : 'Ready');
    var pr = el.querySelector('.ppp-pr'); if (pr) poRing(pr, CIRC * (left / len));
    var dots = ''; for (var k = 0; k < every; k++) dots += '<i' + (k < PO.round % every ? ' class="on"' : '') + '></i>';
    var dd = el.querySelector('.ppp-dots'); if (dd && dd._h !== dots){ dd._h = dots; dd.innerHTML = dots; }
    el.querySelectorAll('.ppp-phases button').forEach(function(b){ b.classList.toggle('on', b.dataset.v === PO.ph); b.disabled = !!PO.run && b.dataset.v !== PO.ph; });
    var go = el.querySelector('.ppp-go'); var gl = PO.run ? 'Pause' : PO.left != null ? 'Carry on' : PO.ph === 'focus' ? 'Start focus' : 'Start break';
    if (go && go._l !== gl){ go._l = gl; go.querySelector('.ppp-go-i').innerHTML = svg(PO.run ? 'pause' : 'play'); setText(go.querySelector('.ppp-go-t'), gl); }
    var nx = poNext(); setText(el.querySelector('.ppp-next'), 'Next: ' + PO_NAME[nx].toLowerCase() + ', ' + Math.round(poLen(nx) / 60000) + ' min');
    var st = liveState(), np = st.has ? '<span>' + svg(st.playing ? 'music' : 'pause') + '</span><b>' + esc(st.t.title) + '</b><small>' + (st.playing ? 'playing' : 'paused') + '</small>' : '<small>Nothing playing. Focus can start your music.</small>';
    var npEl = el.querySelector('.ppp-np'); if (npEl && npEl._h !== np){ npEl._h = np; npEl.innerHTML = np; }
    // the progress part changes only when a session is done
    var sig = JSON.stringify([PO.hist.length && PO.hist[0].at, t.n, dayKey(new Date())]);
    if (el._pppSig === sig || !el.querySelector('.ppp-stats')) return; el._pppSig = sig;
    var week = 0, days = [], max = 1;
    for (var i = 6; i >= 0; i--){ var d = new Date(); d.setDate(d.getDate() - i); var e = PO.log[dayKey(d)] || { n: 0, ms: 0 }; week += e.ms; days.push([d, e.n]); max = Math.max(max, e.n, goal); }
    var streak = poStreak(), total = Object.keys(PO.log).reduce(function(a, k){ return a + (PO.log[k].n || 0); }, 0);
    el.querySelector('.ppp-stats').innerHTML = [[String(t.n), 'sessions today'], [fmtMin(t.ms), 'focused today'], [fmtMin(week), 'this week'], [plural(streak, 'day'), 'streak'], [String(total), 'all time']]
      .map(function(x){ return '<div><b>' + esc(x[0]) + '</b><small>' + x[1] + '</small></div>'; }).join('');
    el.querySelector('.ppp-week').innerHTML = days.map(function(x, k){ return '<div class="ppp-bar' + (k === 6 ? ' ppp-bar-now' : '') + '"><i style="height:' + (x[1] / max * 100).toFixed(1) + '%"><em>' + (x[1] || '') + '</em></i><small>' + esc(x[0].toLocaleDateString(undefined, { weekday: 'narrow' })) + '</small></div>'; }).join('') +
      (goal ? '<span class="ppp-goal" style="bottom:calc(' + (goal / max * 100).toFixed(1) + '% * .78 + 20px)"></span>' : '');
    el.querySelector('.ppp-hist').innerHTML = PO.hist.length ? '<h3>Recent sessions</h3>' + PO.hist.slice(0, 8).map(function(h){
      var d = new Date(h.at), today = dayKey(d) === dayKey(new Date());
      return '<div class="ppp-hi"><span>' + svg('check') + '</span><b>' + esc(h.task || 'Focus') + '</b><small>' + esc((today ? '' : d.toLocaleDateString(undefined, { weekday: 'short' }) + ' ') + d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })) + ' · ' + h.min + ' min</small></div>'; }).join('')
      : '<p class="pw-otd-e">Finished focus sessions show up here, with what you worked on.</p>';
  }
  function fmtMin(ms){ var m = Math.round(ms / 60000); return m >= 60 ? Math.floor(m / 60) + 'h ' + (m % 60) + 'm' : m + ' min'; }
  document.addEventListener('click', function(e){
    var b = e.target.closest && e.target.closest('[data-ppp]:not(.ppp)'); if (!b || editing) return;
    poDo(b.dataset.ppp, b.dataset.v);
    if (b.dataset.ppp === 'cycle') toast('🍅 A new set of rounds: round 1.');
  });
  document.addEventListener('click', function(e){
    var b = e.target.closest && e.target.closest('.ppp-seg[data-ppp-set] button'); if (!b) return;
    var k = b.parentNode.dataset.pppSet, v = b.dataset.v; PO.s[k] = v !== '' && !isNaN(+v) ? +v : v;
    b.parentNode.querySelectorAll('button').forEach(function(x){ x.classList.toggle('on', x === b); });
    if (PO.left != null && (k === PO.ph)) PO.left = Math.min(PO.left, poLen(PO.ph));
    poSave(); document.querySelectorAll('.ppp[data-ppp]').forEach(function(el){ el._pppSig = null; }); poPaint();
  });
  document.addEventListener('change', function(e){
    var x = e.target; if (!x.dataset || !x.dataset.pppSet || x.closest('.ppp-seg')) return;
    PO.s[x.dataset.pppSet] = x.type === 'checkbox' ? x.checked : x.value; poSave(); poWake();
  });
  document.addEventListener('input', function(e){ if (e.target.classList && e.target.classList.contains('ppp-task')){ PO.task = e.target.value.slice(0, 80); clearTimeout(e.target._t); e.target._t = setTimeout(poSave, 400); } });

  function poRing(pr, to){ inDots(pr, to, (pr.ownerSVGElement.clientWidth || 200) / 100, 980, function(v){ pr.style.strokeDashoffset = v.toFixed(2); }, 'stroke .4s'); }

  // ---------- the widget: a small window onto the same timer ----------
  T.focus = { name:'Pomodoro', icon:'tomato', kind:'box', zones:['home','page','player','video'], w:'full', desc:'Focus and breaks, with your music. The full timer is in the Pendulum tab',
    fields:[['look','Look','seg',[['','Ring'],['bar','Slim']]],['card','On a card','toggle',true]],
    render:function(o){
      if (o.look === 'bar') return card(cardOn(o), '<div class="pw-po pw-po-bar" data-pw-live="focus"><button type="button" class="pw-po-go" data-ppp="go" aria-label="Start or pause"></button>' +
        '<div class="pw-po-m"><div class="pw-po-l"><b class="pw-po-t"></b><small class="pw-po-p"></small></div><div class="pw-lvl-bar"><i></i></div></div><button type="button" class="pw-po-open" data-pw-act="pomodoro" aria-label="Open the Pomodoro">' + svg('chevr') + '</button></div>');
      return card(cardOn(o), '<div class="pw-po" data-pw-live="focus"><div class="pw-po-ring"><svg viewBox="0 0 100 100" aria-hidden="true"><circle class="ppp-tr" cx="50" cy="50" r="' + R + '"/><circle class="ppp-pr" cx="50" cy="50" r="' + R + '" stroke-dasharray="' + CIRC.toFixed(2) + '"/></svg><div class="pw-po-in"><b class="pw-po-t"></b><small class="pw-po-p"></small></div></div>' +
        '<div class="pw-po-side"><div class="pw-po-h"><b>Pomodoro</b><small class="pw-po-d"></small></div><div class="pw-po-task"></div><div class="pw-sw-b"><button type="button" class="pw-po-go" data-ppp="go"></button><button type="button" data-ppp="skip">Skip</button><button type="button" data-pw-act="pomodoro">Open</button></div></div></div>');
    },
    live:function(el){
      var left = poLeft(), len = poLen(PO.ph), t = poToday(), goal = +PO.s.goal || 0;
      el.dataset.ph = PO.ph; el.classList.toggle('pw-po-run', !!PO.run);
      setText(el.querySelector('.pw-po-t'), fmtClock(left));
      setText(el.querySelector('.pw-po-p'), PO_NAME[PO.ph]);
      var pr = el.querySelector('.ppp-pr'); if (pr) poRing(pr, CIRC * (left / len));
      var bar = el.querySelector('.pw-lvl-bar i'); if (bar) inDots(bar, (1 - left / len) * 100, (bar.parentElement.clientWidth || 200) / 100, 480, function(v){ bar.style.width = v.toFixed(2) + '%'; });
      var go = el.querySelector('.pw-po-go'), gl = PO.run ? 'Pause' : PO.left != null ? 'Carry on' : 'Start';
      if (go._l !== gl){ go._l = gl; go.innerHTML = el.classList.contains('pw-po-bar') ? svg(PO.run ? 'pause' : 'play') : esc(gl); }
      go.classList.toggle('on', !!PO.run);
      setText(el.querySelector('.pw-po-d'), t.n + (goal ? ' of ' + goal : '') + ' today');
      setText(el.querySelector('.pw-po-task'), PO.task ? 'On: ' + PO.task : '');
    } };
  P.tomato = '<path d="M12 7.5c-4.6 0-8 2.9-8 6.6S7.4 21 12 21s8-3.2 8-6.9-3.4-6.6-8-6.6z"/><path d="M12 7.5c-.6-1.8-2.3-2.9-4.4-3 .9 1.6 2.5 2.6 4.4 3zm0 0c.6-1.8 2.3-2.9 4.4-3-.9 1.6-2.5 2.6-4.4 3zM12 7.5V3.5"/>';
  function pendLite(){ toast(!PEND_LITE ? ppModOff('pendulum') : 'Pendulum isn’t part of Press Play Lite. Your alarms are kept for when you switch Lite off.'); }
  ACTIONS.pomodoro = { label:'Pomodoro (Pendulum)', icon:'tomato', run:function(){ if (PEND_OFF) pendLite(); else pendGo('pomo'); } };
  ACTIONS.alarms = { label:'Alarms (Pendulum)', icon:'alarm', run:function(){ if (PEND_OFF) pendLite(); else pendGo('alarms'); } };
  P.alarm = '<circle cx="12" cy="13" r="8"/><polyline points="12 9 12 13 14.5 15"/><path d="M5 3 2 6M19 3l3 3M7 20l-1.5 2M17 20l1.5 2"/>';

  // The Pendulum tab: added once to the tab bar (before Settings); it can be moved or removed like any other.
  setTimeout(function(){
    try {
      if (PEND_OFF || localStorage.getItem('ppPendTabV1')) return;
      localStorage.setItem('ppPendTabV1', '1');
      L.tabs = L.tabs || tabsDefault();
      if (L.tabs.some(function(t){ return t.type === 'page' && t.page === POMO_ID; })) return;
      var at = L.tabs.findIndex(function(t){ return t.type === 'view' && t.view === 'settings'; });
      L.tabs.splice(at < 0 ? L.tabs.length : at, 0, { id: 'pomo', type: 'page', page: POMO_ID });
      save(true); applyTabs();
    } catch(e){}
  }, 0);

  // ===================== Pendulum: alarms =====================
  // Each alarm: { id, on, time 'HH:MM', days [0-6] ([] = once), label, music ('' shuffle everything, 'resume', 'none',
  // 'song' (one song, a.song, repeated until stopped) or a playlist id), shuf (a playlist plays shuffled), fade (minutes
  // the volume takes to rise), snooze (minutes, any 1-120), snoozeMax (how many snoozes it allows: null for no limit,
  // 0 for none), snoozed (snoozes used since it last rang on time), pomo (start a focus session when it is stopped),
  // last (the last time it went off: it never rings twice for one time), snoozeAt }. The alarm sound (tone) can also be
  // your own music: 'song' (a.song, repeated) or 'shuffle' (songs shuffled from a.toneFrom: '' everything or a playlist
  // id). Kept in 'ppAlarmsV2'.
  var AL_KEY = 'ppAlarmsV2', DAY_N = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
  var AL = (function(){ var a = []; try { a = JSON.parse(localStorage.getItem(AL_KEY)) || []; } catch(e){} return Array.isArray(a) ? a : []; })();
  var alOpen = null, RING = null;   // the alarm being edited in the tab; the alarm ringing now
  function alSave(){ if (ALPAGE) return; try { localStorage.setItem(AL_KEY, JSON.stringify(AL)); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); } alNative(); }
  function alById(id){ return AL.filter(function(a){ return a.id === id; })[0] || null; }
  function alNew(){ return { id: 'a' + uid(), on: true, time: '07:30', days: [1, 2, 3, 4, 5], label: '', wake: 'sound', tone: 'classic', louder: true, out: 'speaker', music: '', fade: 1, snooze: 9, ringFor: 10, loud: false, pomo: false, last: Date.now() }; }
  // what an alarm wakes you to: 'sound' (an alarm tone), 'both' (the tone, then music after 30 s) or 'music'
  // (alarms made before tones existed: music, or "just the alarm sound" for music 'none')
  function alWake(a){ return a.wake || (a.music === 'none' ? 'sound' : 'music'); }
  function songTone(k){ return k === 'song' || k === 'shuffle'; }
  // how long it rings before it stops by itself (minutes, 1-60; 10 to start with, like most alarm clocks)
  function alRingMin(a){ return Math.max(1, Math.min(60, Math.round(+a.ringFor || 10))); }
  // super loud: the alarm sound (never your music) at full volume from the first second, the phone's alarm volume
  // turned all the way up, and on the speaker only, never in headphones
  function alLoud(a){ return !!a.loud && alWake(a) !== 'music'; }
  // snoozes: how many are left this time (Infinity with no limit), and the length
  function alSnoozeMin(a){ return Math.max(1, Math.min(120, Math.round(+a.snooze || 9))); }
  function alSnoozeLeft(a){ return a.snoozeMax == null || a.snoozeMax === '' ? Infinity : Math.max(0, +a.snoozeMax - (+a.snoozed || 0)); }
  function alSnoozeBtn(a, attr){
    var left = alSnoozeLeft(a); if (!left) return '';
    return '<button type="button" ' + attr + '="snooze">Snooze ' + alSnoozeMin(a) + ' min' + (left !== Infinity ? '<small> · ' + left + ' left</small>' : '') + '</button>';
  }
  // your own songs, by their library id
  function songIdx(id){ var A = api(); if (!A || id == null) return -1; var t = A.tracks(); for (var i = 0; i < t.length; i++) if (t[i].dbId === id && !t[i].stem) return i; return -1; }
  function songName(id){ var A = api(), i = songIdx(id); if (i < 0) return ''; var t = A.tracks()[i]; return (t.title || t.name || 'Song') + (t.artist ? ' · ' + t.artist : ''); }
  // starts what an alarm plays: one song (kept going until the alarm is stopped), what you last played, a playlist
  // (shuffled or in order) or everything shuffled
  function alPlayFrom(m, a, shuf){
    alPlayFrom0(m, a, shuf);
    alSeekStart(a);
  }
  // the app's player may pick up a song where you last stopped it: put it where this alarm wants it
  function alSeekStart(a){
    if (!a) return;
    setTimeout(function(){
      var w = wapi(), st = liveState(); if (!w || !w.seek || !st.t) return;
      var sec = alStartFor(a, st.t); w.seek(sec == null ? 0 : sec);
    }, 700);
  }
  function alPlayFrom0(m, a, shuf){
    if (RING){ RING.loop = null; RING.played = false; }
    if (m === 'song'){
      var i = songIdx(a.song);
      if (i >= 0){ playQ([i]); if (RING) RING.loop = a.song; return; }
      toast('That song isn’t in your library any more. Shuffling everything.'); runAction('shuffleall'); return;
    }
    if (m === 'resume') runAction('resume');
    else if (m && m !== 'none' && m !== '' && poPlayPl(m, shuf)) {}
    else runAction('shuffleall');
  }
  // one song plays again when it ends, for as long as the alarm rings
  setInterval(function(){
    if (!RING || !RING.loop) return;
    if (liveState().playing){ RING.idle = 0; RING.played = true; return; }
    if (!RING.played || ++RING.idle < 2) return;
    RING.played = false;
    RING.idle = 0; var i = songIdx(RING.loop); if (i >= 0){ playQ([i]); alSeekStart(alById(RING.id)); }
  }, 1000);
  // the next time it goes off after `from`
  function alNext(a, from){
    if (!a.on) return null;
    if (a.snoozeAt && a.snoozeAt > from) return a.snoozeAt;
    var p = String(a.time || '07:30').split(':'), d = new Date(from); d.setSeconds(0, 0); d.setHours(+p[0] || 0, +p[1] || 0);
    for (var k = 0; k < 9; k++){
      if (d.getTime() > from && (!a.days || !a.days.length || a.days.indexOf(d.getDay()) >= 0)) return d.getTime();
      d.setDate(d.getDate() + 1);
    }
    return null;
  }
  function alSoonest(){ var best = null; AL.forEach(function(a){ var t = alNext(a, Date.now()); if (t && (!best || t < best.at)) best = { a: a, at: t }; }); return best; }
  function fmtTime(hm){ var p = String(hm).split(':'), d = new Date(); d.setHours(+p[0] || 0, +p[1] || 0, 0, 0); return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }); }
  function fmtIn(ms){ var m = Math.max(0, Math.round(ms / 60000)), d = Math.floor(m / 1440), h = Math.floor(m % 1440 / 60); return (d ? d + 'd ' : '') + (d || h ? h + 'h ' : '') + (m % 60) + 'm'; }
  function daysText(days){
    if (!days || !days.length) return 'Once';
    var s = days.slice().sort().join(',');
    if (s === '0,1,2,3,4,5,6') return 'Every day'; if (s === '1,2,3,4,5') return 'Weekdays'; if (s === '0,6') return 'Weekends';
    return days.slice().sort(function(x, y){ return ((x + 6) % 7) - ((y + 6) % 7); }).map(function(d){ return new Date(2024, 0, 7 + d).toLocaleDateString(undefined, { weekday: 'short' }); }).join(', ');
  }
  function wakeText(a){
    var w = alWake(a), t = toneText(a);
    return w === 'sound' ? t : w === 'both' ? t + ', then ' + musicText(a.music, a) : musicText(a.music, a);
  }
  function toneText(a){
    if (a.tone === 'song') return songName(a.song) || 'A song (none chosen)';
    if (a.tone === 'shuffle') return 'Songs, shuffled' + (a.toneFrom ? ' (' + plName(a.toneFrom) + ')' : '');
    return toneName(a.tone);
  }
  function plName(id){ var pl = poPlaylists().filter(function(p){ return p.id === id; })[0]; return pl ? pl.name : 'everything'; }
  function musicText(m, a){
    if (m === 'none') return 'Alarm sound only'; if (m === 'resume') return 'What you last played'; if (!m) return 'Everything, shuffled';
    if (m === 'song') return (a && songName(a.song)) || 'A song (none chosen)';
    var pl = poPlaylists().filter(function(p){ return p.id === m; })[0]; return pl ? pl.name + (a && a.shuf ? ', shuffled' : '') : 'Everything, shuffled';
  }

  // ---------- ringing ----------
  function alTick(){
    if (PEND_OFF || ALPAGE) return;
    var now = Date.now(), changed = alMergeActs();
    AL.forEach(function(a){
      if (!a.on) return;
      var due = alNext(a, a.last || now - 60000);
      if (!due || due > now) return;
      if (!(a.snoozeAt && due === a.snoozeAt)) a.snoozed = 0;   // on time (not a snooze): the snoozes start again
      a.last = due; a.snoozeAt = null; changed = true;
      if (!a.days || !a.days.length) a.on = false;   // a one-off alarm switches itself off
      // it would have stopped by now (the phone was off): let it go. On Android the phone rings it, on its own
      // alarm screen with the songs already playing (AlarmActivity.kt): the app only keeps count.
      if (now - due < alRingMin(a) * 60000 && !natScreen()) alRing(a, due);
    });
    if (changed){ alSave(); alPaint(); }
  }
  setInterval(alTick, 1000);
  document.addEventListener('visibilitychange', function(){
    if (ALPAGE) return;
    if (!document.hidden){
      alTick();
      var N = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.PPNotify;
      if (RING && RING.native && N && N.dismiss){ N.dismiss({ id: RING.native }).catch(function(){}); RING.native = null; }
      if (RING){ pendSec = 'alarms'; if (openPageId !== POMO_ID) openPage(POMO_ID); else renderPage(); }
    } else alNative();
  });
  window.addEventListener('pagehide', alNative);
  var beepT = 0, fadeUpT = 0, buzzT = 0;
  function alRing(a, at){
    alStopSound();
    RING = { id: a.id, at: at, t0: Date.now() };
    var N = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.PPNotify;
    // the app plays it now: quiet the phone's own alarm. Not while the app is in the background, where Android may keep
    // the app's sound quiet: the phone's alarm rings on, and is quieted when you come back to the app.
    if (N && N.dismiss && !document.hidden) N.dismiss({ id: a.id + '_' + at }).catch(function(){});
    else RING.native = a.id + '_' + at;
    var vo = document.getElementById('volume'), target = vo ? Math.max(30, +vo.value || 70) : 70;
    RING.vol = target;
    var wake = alWake(a);
    var rise = function(mins){
      if (!vo) return;
      clearInterval(fadeUpT); inputTo('volume', 4);
      var ms = mins * 60000, t0 = Date.now();
      fadeUpT = setInterval(function(){ var f = Math.min(1, (Date.now() - t0) / ms); inputTo('volume', Math.round(4 + (target - 4) * f)); if (f >= 1) clearInterval(fadeUpT); }, 1000);
    };
    var startMusic = function(){
      if (!RING || RING.id !== a.id) return;
      alPlayFrom(a.music === 'none' ? '' : a.music, a, !!a.shuf);
      if (+a.fade) rise(+a.fade);
    };
    if (wake === 'music') startMusic();
    else if (songTone(a.tone) && !alLoud(a)){
      // the alarm sound is your own music: one song over and over, or songs shuffled; "gets louder" over half a minute
      alPlayFrom(a.tone === 'song' ? 'song' : a.toneFrom || '', a, true);
      if (a.louder !== false) rise(0.5); else if (vo) inputTo('volume', target);
      if (wake === 'both') beepT = setTimeout(function(){ clearInterval(fadeUpT); if (vo) inputTo('volume', target); startMusic(); RING && (RING.music = true); alPaint(); }, 30000);
    }
    else {
      if (liveState().playing) click('play-btn');   // the alarm sound on its own, not over a song
      var tk = songTone(a.tone) ? 'classic' : a.tone || 'classic', loud = alLoud(a);
      // (the phone's own alarm, or a super loud one rung by the phone, is already ringing)
      if (!((tk === 'phone' || loud && nativeSound()) && RING.native)) tonePlay(tk, { louder: a.louder !== false, loud: loud, id: a.id, label: a.label, speaker: loud || a.out !== 'phones', maxMs: Math.max(1000, at + alRingMin(a) * 60000 - Date.now()) });
      if (wake === 'both') beepT = setTimeout(function(){ toneStop(); startMusic(); RING && (RING.music = true); alPaint(); }, 30000);
    }
    try { navigator.vibrate && navigator.vibrate([500, 250, 500, 250, 500]); } catch(e){}
    if (alLoud(a)) buzzT = setInterval(function(){ try { navigator.vibrate && navigator.vibrate([1000, 300, 1000]); } catch(e){} }, 2600);   // super loud: it keeps shaking
    if (!(RS.alarm && !document.hidden)) toast('⏰ ' + (a.label || 'Alarm') + ' · ' + fmtTime(a.time));   // the ringing screen says it already
    // show it: the Alarms part of the Pendulum tab, with Snooze and Stop
    if (!document.hidden && !(window.ppPodOn && ppPodOn())){ pendSec = 'alarms'; if (openPageId !== POMO_ID) openPage(POMO_ID); else renderPage(); }
    alPaint();
    // the time limit: it stops by itself (counted from when it was due, so a late start does not ring longer)
    RING.until = at + alRingMin(a) * 60000;
    setTimeout(function(){ if (RING && RING.id === a.id && RING.at === at){ alStop(false); toast('⏰ ' + (a.label || 'Alarm') + ' stopped by itself after ' + plural(alRingMin(a), 'minute') + '.'); } }, Math.max(1000, RING.until - Date.now()));
  }
  function alStopSound(){ clearTimeout(beepT); clearInterval(fadeUpT); clearInterval(buzzT); beepT = fadeUpT = buzzT = 0; toneStop(); try { navigator.vibrate && navigator.vibrate(0); } catch(e){} }
  function alStop(snooze){
    if (!RING) return;
    if (ALPAGE){   // the alarm page: Snooze and Stop go to the phone (and are noted for the app)
      var ap = alById(RING.id), sn = !!(snooze && ap && alSnoozeLeft(ap)), at = RING.at; RING = null;
      if (ALPAGE.done) ALPAGE.done(ap, at, sn, sn ? alSnoozeMin(ap) : 0, !!(ap && !sn && ap.pomo));
      return;
    }
    var a = alById(RING.id), vol = RING.vol;
    alStopSound(); RING = null;
    if (a && snooze && !alSnoozeLeft(a)) snooze = false;   // no snoozes left: it stops
    var focusNow = a && !snooze && a.pomo;
    if (liveState().playing && !(focusNow && alWake(a) !== 'sound')) click('play-btn');   // "then focus": the music carries on as focus music
    if (vol) setTimeout(function(){ inputTo('volume', vol); }, 200);
    if (a && snooze){
      a.snoozed = (+a.snoozed || 0) + 1; a.snoozeAt = Date.now() + alSnoozeMin(a) * 60000; a.on = true;
      var left = alSnoozeLeft(a);
      toast('Snoozing for ' + alSnoozeMin(a) + ' minutes.' + (left === Infinity ? '' : left ? ' ' + plural(left, 'snooze') + ' left.' : ' That was the last snooze.'));
    } else if (a) a.snoozed = 0;
    if (focusNow){ pendSec = 'pomo'; PO.ph = 'focus'; PO.left = null; PO.run = false; poDo('go'); renderPage(); toast('🍅 Focus started.'); }
    alSave(); alPaint();
  }

  // ---------- Android: the alarms are real alarm clocks too ----------
  // The next two times of each alarm (and a snooze) go to the phone, which rings them even with the app closed.
  // With an app new enough for it (PPNotify.alarmScreen), the phone does all of it: its own alarm screen opens by
  // itself (the ringing screen, with its widgets, www/alarm.html) and its player starts the songs straight away, no
  // tap needed. So each alarm goes with its songs, worked out here: "q" the music, "tq" when the alarm sound is your
  // own songs (up to 40 of them, in the order they play; songs not kept on the phone itself are left out).
  var natT = 0, natExact = null, natAcc = null;
  function natN(){ var N = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.PPNotify; return N && N.alarms ? N : null; }
  function natScreen(){ var N = natN(); return !!(N && typeof N.alarmScreen === 'function') && !PEND_OFF; }
  function alTrackJ(t){
    if (!t || t.kind === 'video' || t.stem) return null;
    var u = t.nativeUri || (t.remoteUrl && /^https?:/i.test(t.remoteUrl) ? t.remoteUrl : ''); if (!u) return null;
    var o = { id: String(t.dbId), u: String(u).split('#pp-cue=')[0], t: t.title || t.name || 'Song' };   // a CUE track: the album file, clipped (cs, ce)
    if (t.artist && t.artist !== 'Unknown artist') o.a = t.artist;
    if (t.album) o.al = t.album;
    if (t.nativeArt) o.art = String(t.nativeArt).replace(/^file:\/\//, '');
    if (t.cueStart != null){ o.cs = Math.round(t.cueStart * 1000); if (t.cueEnd > t.cueStart) o.ce = Math.round(t.cueEnd * 1000); }
    return o;
  }
  // Where an alarm's songs start: from the beginning (always, whatever "Remember playback position" says), where you
  // left off (that song's saved spot), or at a set time into each song (a.startAt, "1:30" or "90").
  function alSongs(a){ return alWake(a) !== 'sound' || (songTone(a.tone) && !alLoud(a)); }
  function alStartSec(a){ var s = parseClock(a.startAt); return isNaN(s) ? 0 : s; }
  // A time into a song, written however people write it (seconds; 0 for nothing written; NaN when it can't be read):
  //   1:30  1;30  1.30  1,30  1 30   minutes and seconds (and 1:02:30 with hours)
  //   90    seconds on their own
  //   1m30s  1 min 30  1 min 30 sec  1.5 min  90s  1h2m  1 hour 2 min   with units (a number after minutes is seconds)
  function parseClock(v){
    v = String(v == null ? '' : v).trim().toLowerCase(); if (!v) return 0;
    var sec = 0;
    if (/[a-z]/.test(v)){
      var re = /(\d+(?:[.,]\d+)?)\s*(h(?:ours?|rs?)?|m(?:in(?:ute)?s?)?|s(?:ec(?:ond)?s?)?)?/g, m, last = '', any = false;
      while ((m = re.exec(v))){
        var n = parseFloat(m[1].replace(',', '.')), u = (m[2] || '')[0] || '';
        if (!u) u = last === 'h' ? 'm' : last === 'm' || last === 's' ? 's' : 's';   // "1 min 30": the 30 is seconds
        sec += u === 'h' ? n * 3600 : u === 'm' ? n * 60 : n; last = u; any = true;
      }
      if (!any || v.replace(re, '').replace(/\band\b|[\s:;.,]/g, '') !== '') return NaN;   // anything else in it: not a time
    } else {
      var parts = v.split(/\s*[:;.,]\s*|\s+/);
      if (parts.length > 3 || parts.some(function(x){ return !/^\d+$/.test(x); })) return NaN;
      parts.forEach(function(x){ sec = sec * 60 + (+x); });
    }
    return Math.max(0, Math.min(6 * 3600, sec));
  }
  function fmtClockS(sec){
    sec = Math.round(sec); var h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), x = sec % 60;
    return (h ? h + ':' + (m < 10 ? '0' : '') + m : m) + ':' + (x < 10 ? '0' : '') + x;
  }
  function startAtNote(v){
    var s = parseClock(v);
    return isNaN(s) ? 'Not a time I can read. Try 1:30, 90 or 1m30s.' : s > 0 ? 'Starts ' + fmtClockS(s) + ' into each song' : 'Like 1:30, 90 or 1m30s';
  }
  function alStartFor(a, t){   // seconds into song t (null: the beginning)
    if (a.start === 'at'){ var at = alStartSec(a); return at > 0 && !(t && t.duration > 0 && at > t.duration - 5) ? at : null; }
    if (a.start === 'resume'){
      var A = api(), pos = {}; try { pos = (A && A.w && A.w.positions && A.w.positions()) || {}; } catch(e){}
      var p = t && pos[t.dbId]; return p > 3 && !(t.duration > 0 && p > t.duration - 15) ? p : null;
    }
    return null;
  }
  // m as in alPlayFrom: 'song', 'resume', a playlist id, or '' (everything, shuffled)
  function alQueue(m, a, shuf){
    var A = api(), K = kit(); if (!A) return null;
    var t = A.tracks(), idx = [];
    if (m === 'song'){
      var i = songIdx(a.song), one = i >= 0 ? alTrackJ(t[i]) : null;
      if (one){ var s1 = alStartFor(a, t[i]); if (s1 != null) one.st = Math.round(s1 * 1000); return { q: [one], loop: true }; }
      m = '';
    }
    if (m === 'resume' && K){ var byId = new Map(t.map(function(x, k){ return [x.dbId, k]; })); idx = K.history().map(function(h){ return byId.get(h.id); }).filter(function(k){ return k != null; }); }
    else if (m && m !== 'none'){
      idx = t.map(function(x, k){ return (x.playlistIds || []).indexOf(m) >= 0 && !x.stem ? k : -1; }).filter(function(k){ return k >= 0; });
      if (idx.length){ if (shuf) idx = shuffled(idx); else if (A.orderFor){ var o = A.orderFor(idx, m); if (Array.isArray(o)) idx = o; } }
    }
    if (!idx.length) idx = shuffled(t.map(function(x, k){ return k; }));
    var q = [], seen = {};
    for (var k = 0; k < idx.length && q.length < 40; k++){
      var j = alTrackJ(t[idx[k]]); if (!j || seen[j.id]) continue;
      seen[j.id] = 1;
      var st = alStartFor(a, t[idx[k]]); if (st != null) j.st = Math.round(st * 1000);   // ms into the song
      q.push(j);
    }
    return q.length ? { q: q, loop: false } : null;
  }
  function alItem(a, t){
    var w = alWake(a), it = { id: a.id + '_' + t, at: t, alarm: a.id, timeout: alRingMin(a) * 60000, loud: alLoud(a), wake: w, start: a.start === 'at' || a.start === 'resume' ? a.start : '',
      fade: +a.fade || 0, louder: a.louder !== false, label: a.label || 'Alarm', time: a.time,
      title: '⏰ ' + (a.label || 'Alarm') + ' · ' + fmtTime(a.time) };
    if (w !== 'sound'){ var m = alQueue(a.music === 'none' ? '' : a.music, a, !!a.shuf); if (m){ it.q = m.q; it.qLoop = m.loop; } }
    if (w !== 'music' && songTone(a.tone) && !alLoud(a)){ var s = alQueue(a.tone === 'song' ? 'song' : a.toneFrom || '', a, true); if (s){ it.tq = s.q; it.tqLoop = a.tone === 'song'; } }
    it.text = natScreen() ? (w === 'sound' ? 'Snooze or stop it.' : 'Your music is playing (' + musicText(a.music, a) + ').')
                          : (w === 'sound' ? 'Tap to stop it.' : 'Tap to start your music (' + musicText(a.music) + ').');
    return it;
  }
  function alNative(){
    if (ALPAGE) return;
    clearTimeout(natT);
    natT = setTimeout(function(){
      var N = natN(); if (!N) return;
      alMergeActs();
      var items = [], now = Date.now();
      if (!PEND_OFF) AL.forEach(function(a){
        var t = alNext(a, now), n = 0;
        while (t && n++ < 2){
          items.push(alItem(a, t));
          if (!a.days || !a.days.length || a.snoozeAt === t) break;
          t = alNext(Object.assign({}, a, { snoozeAt: null }), t);
        }
      });
      try { ringSnapSave(); } catch(e){ if (typeof ppCaught === 'function') ppCaught(e); }
      N.alarms({ items: items }).then(function(r){ natExact = r && r.exact; if (r && r.screen) natAcc = { overlay: !!r.overlay, fullScreen: r.fullScreen !== false }; alPaint(); }).catch(function(){});
      alSaveSounds();
    }, 300);
  }
  setTimeout(alNative, 2500);
  // What Snooze and Stop did on the alarm screen (it leaves a note in 'ppAlarmActV1'): counted here, as if done in the
  // app. "Stop and focus" starts the focus session. Says whether anything changed.
  var ACT_KEY = 'ppAlarmActV1';
  function alActs(){ var x = []; try { x = JSON.parse(localStorage.getItem(ACT_KEY)) || []; } catch(e){} return Array.isArray(x) ? x : []; }
  function alMergeActs(){
    var acts = alActs(); if (!acts.length) return false;
    var focus = false;
    acts.forEach(function(x){
      var a = x && alById(x.id); if (!a) return;
      if (x.at && !(a.last >= x.at)) a.last = x.at;
      if (x.snooze){ a.snoozed = (+a.snoozed || 0) + 1; a.snoozeAt = x.snoozeAt; a.on = true; }
      else { a.snoozed = 0; if (a.snoozeAt && a.snoozeAt <= (x.t || Date.now())) a.snoozeAt = null; if (!a.days || !a.days.length) a.on = false; if (x.focus) focus = true; }
    });
    if (ALPAGE) return true;   // the alarm page only reads them; the app clears them
    try { localStorage.removeItem(ACT_KEY); } catch(e){}
    alSave();
    if (focus){ PO.ph = 'focus'; PO.left = null; PO.run = false; poDo('go'); setTimeout(function(){ pendGo('pomo'); }, 600); toast('🍅 Focus started.'); }
    return true;
  }
  if (ALPAGE) alMergeActs();
  // "Display over other apps": without it Android only lets the alarm screen open by itself on a locked phone. Asked
  // for once when you set up your first alarm, and there is a button for it under the alarms.
  function alAskAccess(what){ var N = natN(); if (N && N.alarmScreen) N.alarmScreen({ ask: what }).catch(function(){}); }
  function alAccessOnce(){
    if (!natAcc || natAcc.overlay) return;
    try { if (localStorage.getItem('ppAlarmOverlayAsked')) return; localStorage.setItem('ppAlarmOverlayAsked', '1'); } catch(e){ return; }
    toast('So alarms can open by themselves, let Press Play display over other apps.');
    setTimeout(function(){ alAskAccess('overlay'); }, 1200);
  }
  document.addEventListener('visibilitychange', function(){ if (!document.hidden && natAcc) alNative(); });   // back from the settings page
  // a super loud alarm rings with the app closed through the phone (AlarmSound in JobsPlugin.kt, speaker only): it gets
  // its sound, rendered loud, ahead of time. The phone's own alarm sound needs nothing (the phone plays it).
  var savedSnd = {};
  function alSaveSounds(){
    var N = nativeSound(); if (!N || !N.saveSound) return;
    AL.forEach(function(a){
      var key = !PEND_OFF && alLoud(a) && a.tone !== 'phone' ? 'loud-' + (TONE_PAT[a.tone] ? a.tone : 'classic') : '';
      if (savedSnd[a.id] === key) return; savedSnd[a.id] = key;
      if (!key){ N.saveSound({ alarm: a.id }).catch(function(){}); return; }
      soundWav(key).then(function(w){ if (w && savedSnd[a.id] === key) N.saveSound({ alarm: a.id, wav: w }).catch(function(){}); });
    });
  }

  // ---------- the Alarms part of the tab ----------
  function alarmsSection(el){
    el.innerHTML = '<div class="ppa">' +
      '<div class="ppa-ring" hidden></div>' +
      '<div class="ppa-list"></div>' +
      '<button type="button" class="ppa-add" data-ppa="add">' + svg('plus') + 'Add an alarm</button>' +
      '<p class="ppa-note"></p></div>';
    el._sig = null; alPaint();
  }
  function alRowHTML(a){
    var at = alNext(a, Date.now()), open = alOpen === a.id, p = String(a.time).split(':'), d = new Date(); d.setHours(+p[0] || 0, +p[1] || 0, 0, 0);
    var tp = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }), m = tp.match(/^(.*?)(\s?[AaPp]\.?\s?[Mm]\.?)$/);
    var sub = [daysText(a.days), wakeText(a)].concat(alLoud(a) ? ['super loud'] : [], a.pomo ? ['then focus'] : []).join(' · ');
    var h = '<div class="ppa-al' + (a.on ? ' on' : '') + (open ? ' open' : '') + '" data-al="' + esc(a.id) + '">' +
      '<button type="button" class="ppa-main" data-ppa="edit"><span class="ppa-t">' + esc(m ? m[1] : tp) + (m ? '<small>' + esc(m[2].trim()) + '</small>' : '') + '</span>' +
        '<span class="ppa-m"><b>' + esc(a.label || 'Alarm') + '</b><small>' + esc(sub) + '</small>' + (a.on && at ? '<small class="ppa-in">' + (a.snoozeAt && a.snoozeAt > Date.now() ? 'Snoozed · ' : '') + 'in ' + fmtIn(at - Date.now()) + '</small>' : '') + '</span></button>' +
      '<button type="button" class="pw-al-sw" role="switch" aria-checked="' + !!a.on + '" data-ppa="tog" aria-label="Alarm on or off"><i></i></button>';
    if (open){
      var pls = poPlaylists().map(function(pl){ return [pl.id, pl.name]; });
      h += '<div class="ppa-ed">' +
        '<label class="ppp-f"><span>Time</span><input type="time" class="ppa-time" data-ppa-set="time" value="' + esc(a.time) + '"></label>' +
        '<label class="ppp-f"><span>Name</span><input type="text" class="ppa-in-t" data-ppa-set="label" maxlength="40" placeholder="Alarm" value="' + esc(a.label || '') + '"></label>' +
        '<div class="ppp-f"><span>Repeat</span><div class="ppa-days">' + DAY_N.map(function(n, k){ var dk = (k + 1) % 7; return '<button type="button" data-ppa="day" data-v="' + dk + '"' + ((a.days || []).indexOf(dk) >= 0 ? ' class="on"' : '') + ' aria-label="' + esc(new Date(2024, 0, 7 + dk).toLocaleDateString(undefined, { weekday: 'long' })) + '">' + DAY_N[dk] + '</button>'; }).join('') + '</div>' +
          '<div class="ppa-quick">' + [['once', 'Once'], ['all', 'Every day'], ['wk', 'Weekdays'], ['we', 'Weekends']].map(function(x){ return '<button type="button" data-ppa="days" data-v="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div></div>' +
        '<div class="ppp-f"><span>Wake up to</span>' + alSegS('wake', [['sound', 'Alarm sound'], ['both', 'Sound, then music'], ['music', 'Music']], alWake(a)) + '</div>' +
        (alWake(a) !== 'music' ? '<div class="ppp-f"><span>Alarm sound</span><div class="ppa-tone"><select data-ppa-set="tone">' +
            '<optgroup label="Alarm sounds">' + opts(TONES.concat(phoneTone() ? [['phone', 'The phone’s alarm sound']] : []), a.tone || 'classic') + '</optgroup>' +
            (a.loud ? '' : '<optgroup label="Your music">' + opts([['song', 'One song (plays over and over)'], ['shuffle', 'Songs, shuffled']], a.tone) + '</optgroup>') + '</select>' +
          (songTone(a.tone) ? '' : '<button type="button" data-ppa="hear">' + svg('play') + 'Hear it</button>') + '</div></div>' +
          (a.tone === 'song' ? songPick(a) : '') +
          (a.tone === 'shuffle' ? '<label class="ppp-f ppp-f-in"><span>Shuffled from</span><select data-ppa-set="toneFrom">' + opts([['', 'Everything']].concat(pls), a.toneFrom || '') + '</select></label>' : '') +
          '<label class="ppp-tog ppa-loud' + (a.loud ? ' on' : '') + '"><span><b>' + svg('vol') + 'Super loud</b><small>For heavy sleepers. Full volume from the first second' + (nativeSound() ? ', with the phone’s alarm volume turned all the way up' : '') + ', and it keeps vibrating. ' + (nativeSound() ? 'It only plays on the speaker, never in headphones.' : 'Take your headphones off: in a browser it plays wherever the sound goes.') + '</small></span><input type="checkbox" data-ppa-set="loud"' + (a.loud ? ' checked' : '') + '></label>' +
          (a.loud ? '' : '<label class="ppp-tog"><span><b>Gets louder</b><small>Starts quiet and rises over half a minute.</small></span><input type="checkbox" data-ppa-set="louder"' + (a.louder !== false ? ' checked' : '') + '></label>') +
          (nativeSound() && !songTone(a.tone) && !a.loud ? '<div class="ppp-f"><span>Plays through</span>' + alSegS('out', [['speaker', 'Speaker, even with headphones in'], ['phones', 'Headphones when they’re in']], a.out === 'phones' ? 'phones' : 'speaker') + '</div>' : '') : '') +
        (alWake(a) !== 'sound' ? '<label class="ppp-f"><span>' + (alWake(a) === 'both' ? 'Then the music (after 30 s)' : 'Music') + '</span><select data-ppa-set="music">' + opts([['', 'Everything, shuffled'], ['resume', 'What I last played'], ['song', 'One song (plays over and over)']].concat(pls), a.music === 'none' ? '' : a.music || '') + '</select></label>' +
          (a.music === 'song' && a.tone !== 'song' || a.music === 'song' && alWake(a) === 'music' ? songPick(a) : '') +
          (a.music && a.music !== 'none' && a.music !== 'resume' && a.music !== 'song' ? '<div class="ppp-f ppp-f-in"><span>The playlist plays</span>' + alSegS('shuf', [['', 'In order'], ['1', 'Shuffled']], a.shuf ? '1' : '') + '</div>' : '') +
          '<div class="ppp-f"><span>Music volume rises over</span>' + alSeg('fade', [[0, 'No fade'], [1, '1 min'], [3, '3 min'], [10, '10 min']], a.fade) + '</div>' : '') +
        (alSongs(a) ? '<div class="ppp-f"><span>Songs start</span>' + alSegS('start', [['', 'From the beginning'], ['resume', 'Where I left off'], ['at', 'At a set time']], a.start === 'resume' || a.start === 'at' ? a.start : '') +
          (a.start === 'at' ? '<label class="ppa-num ppa-startat"><input type="text" inputmode="text" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="24" data-ppa-set="startAt" placeholder="1:30" value="' + esc(a.startAt || '') + '" aria-label="Time into the song"><span class="ppa-startat-v">' + esc(startAtNote(a.startAt)) + '</span></label>' : '') + '</div>' : '') +
        '<div class="ppp-f"><span>Stops by itself after</span>' + alSeg('ringFor', [[1, '1 min'], [5, '5 min'], [10, '10 min'], [20, '20 min'], [30, '30 min']], alRingMin(a)) +
          alNum('ringFor', alRingMin(a), 1, 60, 'min') + '</div>' +
        '<div class="ppp-f"><span>Snooze for</span>' + alSeg('snooze', [[5, '5 min'], [9, '9 min'], [10, '10 min'], [15, '15 min']], alSnoozeMin(a)) +
          alNum('snooze', alSnoozeMin(a), 1, 120, 'min') + '</div>' +
        '<div class="ppp-f"><span>Snoozes allowed</span>' + alSeg('snoozeMax', [['', 'No limit'], [0, 'None'], [1, '1'], [2, '2'], [3, '3']], a.snoozeMax) +
          alNum('snoozeMax', a.snoozeMax, 0, 99, 'snoozes') + '</div>' +
        '<label class="ppp-tog"><span><b>Then start a Pomodoro</b><small>Stopping the alarm starts a focus session.</small></span><input type="checkbox" data-ppa-set="pomo"' + (a.pomo ? ' checked' : '') + '></label>' +
        '<div class="ppa-ed-b"><button type="button" data-ppa="test">' + svg('play') + 'Try it</button><button type="button" data-ppa="dup">' + svg('copy') + 'Duplicate</button><button type="button" class="pw-danger" data-ppa="del">' + svg('x') + 'Delete</button><button type="button" class="on" data-ppa="done">Done</button></div>' +
      '</div>';
    }
    return h + '</div>';
  }
  function alSegS(k, list, cur){ return '<div class="pw-seg ppp-seg" data-ppa-segs="' + k + '">' + list.map(function(x){ return '<button type="button" data-v="' + x[0] + '"' + (cur === x[0] ? ' class="on"' : '') + '>' + x[1] + '</button>'; }).join('') + '</div>'; }
  function alSeg(k, list, cur){ var c = cur == null || cur === '' ? '' : String(+cur); return '<div class="pw-seg ppp-seg" data-ppa-seg="' + k + '">' + list.map(function(x){ return '<button type="button" data-v="' + x[0] + '"' + (c === String(x[0]) ? ' class="on"' : '') + '>' + x[1] + '</button>'; }).join('') + '</div>'; }
  // any number, for what the buttons above it don't offer
  function alNum(k, cur, min, max, unit){ return '<label class="ppa-num"><span>Custom</span><input type="number" inputmode="numeric" data-ppa-num="' + k + '" min="' + min + '" max="' + max + '" step="1" value="' + (cur == null || cur === '' ? '' : +cur) + '" aria-label="Custom ' + ({ snooze: 'snooze length in minutes', ringFor: 'minutes before it stops by itself' }[k] || 'number of snoozes') + '"><small>' + esc(unit) + '</small></label>'; }
  // choosing one song: the chosen one, and a search through your library
  var songQ = {};
  function songPick(a){
    var nm = songName(a.song), q = songQ[a.id] || '';
    return '<div class="ppp-f ppp-f-in ppa-song"><span>The song</span>' +
      '<div class="ppa-song-now">' + svg('music') + '<b>' + esc(nm || 'No song chosen yet') + '</b></div>' +
      '<input type="text" class="ppa-song-q" data-ppa-q="1" placeholder="Search your songs" value="' + esc(q) + '" aria-label="Search your songs">' +
      '<div class="ppa-song-r">' + songResults(a, q) + '</div></div>';
  }
  function songResults(a, q){
    var A = api(); if (!A) return '';
    q = String(q || '').trim().toLowerCase(); if (!q) return '';
    var t = A.tracks(), out = [];
    for (var i = 0; i < t.length && out.length < 8; i++){
      var x = t[i]; if (x.stem || x.kind === 'video' || x.dbId == null) continue;
      var hay = ((x.title || x.name || '') + ' ' + (x.artist || '') + ' ' + (x.album || '')).toLowerCase();
      if (hay.indexOf(q) >= 0) out.push('<button type="button" data-ppa="song" data-v="' + esc(String(x.dbId)) + '"' + (x.dbId === a.song ? ' class="on"' : '') + '><b>' + esc(x.title || x.name || 'Song') + '</b>' + (x.artist ? '<small>' + esc(x.artist) + '</small>' : '') + '</button>');
    }
    return out.length ? out.join('') : '<p class="ppa-song-e">No songs match.</p>';
  }
  function alPaint(){
    // the tab
    var nx = alSoonest();
    document.querySelectorAll('.ppd .ppa-next-pill').forEach(function(pill){ setText(pill, nx ? 'Next in ' + fmtIn(nx.at - Date.now()) : 'No alarm set'); });
    document.querySelectorAll('.ppd .ppa').forEach(function(box){
      var ring = box.querySelector('.ppa-ring'), ra = RING && alById(RING.id);
      ring.hidden = !ra;
      if (ra && ring._id !== RING.id + RING.at){ ring._id = RING.id + RING.at;
        ring.innerHTML = '<div class="ppa-ring-i">' + svg('alarm') + '</div><b>' + esc(fmtTime(ra.time)) + '</b><span>' + esc(ra.label || 'Alarm') + '</span>' +
          '<div class="ppa-ring-b">' + alSnoozeBtn(ra, 'data-ppa') + '<button type="button" class="on" data-ppa="stop">' + (ra.pomo ? 'Stop and focus' : 'Stop') + '</button></div>'; }
      if (!ra) ring._id = null;
      var list = box.querySelector('.ppa-list'), sig = JSON.stringify([AL, alOpen, Math.floor(Date.now() / 30000), poPlaylists().length]);
      if (list._sig !== sig){
        var keep = document.activeElement && list.contains(document.activeElement) && document.activeElement.matches('input[type=text], input[type=time], input[type=number]');
        if (!keep){ list._sig = sig; list.innerHTML = AL.length ? AL.slice().sort(function(x, y){ return String(x.time).localeCompare(String(y.time)); }).map(alRowHTML).join('') : '<p class="ppa-empty">No alarms yet. Add one, and wake up to your music.</p>'; }
      }
      var N = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.PPNotify;
      setText(box.querySelector('.ppa-note'), !N ? 'In this browser alarms ring while Press Play is open. In the Android app they ring like a clock alarm, even with the app closed.'
        : natExact === false ? 'Android has not allowed exact alarms for Press Play, so an alarm may come a few minutes late. You can allow it in the phone’s settings under Alarms & reminders.'
        : window.PPNative && PPNative.desk ? 'Alarms ring while the PC is on. Closing the window with an alarm set leaves Press Play waiting by the clock, and it comes up by itself.'
        : natScreen() ? 'Alarms ring even with the app closed: the alarm screen opens by itself and your music starts on its own.'
        : 'Alarms ring even with the app closed. Tap the alarm to start your music.');
      var acc = box.querySelector('.ppa-acc'), need = natAcc && AL.length ? (!natAcc.fullScreen ? 'fullscreen' : !natAcc.overlay ? 'overlay' : '') : '';
      if (!need && acc) acc.remove();
      else if (need && (!acc || acc.dataset.ppaAcc !== need)){
        if (acc) acc.remove();
        box.querySelector('.ppa-note').insertAdjacentHTML('afterend', '<button type="button" class="ppa-acc" data-ppa-acc="' + need + '">' +
          (need === 'fullscreen' ? 'Let alarms show full screen on the lock screen' : 'Let alarms open by themselves while you use the phone') + '</button>');
      }
    });
    document.querySelectorAll('[data-pw-live="alarm"]').forEach(function(w){ T.alarm.live(w); });
  }
  document.addEventListener('click', function(e){
    var b = e.target.closest && e.target.closest('[data-ppa-acc]'); if (b){ alAskAccess(b.dataset.ppaAcc); return; }
    b = e.target.closest && e.target.closest('[data-pend]'); if (b){ pendGo(b.dataset.pend); return; }
    b = e.target.closest && e.target.closest('[data-ppa]'); if (!b || editing) return;
    var op = b.dataset.ppa, row = b.closest('[data-al]'), a = row ? alById(row.dataset.al) : null;
    if (op === 'add'){ var n = alNew(); AL.push(n); alOpen = n.id; alSave(); alPaint(); alAccessOnce(); var r = document.querySelector('.ppd [data-al="' + n.id + '"]'); if (r) r.scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }
    if (op === 'stop' || op === 'snooze'){ alStop(op === 'snooze'); return; }
    if (!a) return;
    if (op === 'edit') alOpen = alOpen === a.id ? null : a.id;
    else if (op === 'done') alOpen = null;
    else if (op === 'tog'){ a.on = !a.on; a.snoozeAt = null; a.last = Date.now(); if (a.on){ var t = alNext(a, Date.now()); if (t) toast('Alarm in ' + fmtIn(t - Date.now()) + '.'); } }
    else if (op === 'day'){ var dv = +b.dataset.v, ds = a.days = (a.days || []).slice(), i = ds.indexOf(dv); if (i >= 0) ds.splice(i, 1); else ds.push(dv); a.last = Date.now(); }
    else if (op === 'days'){ a.days = { once: [], all: [0, 1, 2, 3, 4, 5, 6], wk: [1, 2, 3, 4, 5], we: [0, 6] }[b.dataset.v] || []; a.last = Date.now(); }
    else if (op === 'del'){ AL = AL.filter(function(x){ return x !== a; }); alOpen = null; toast('Alarm deleted.'); }
    else if (op === 'dup'){
      // a copy with everything the same, just after it in the list; it opens so you can change the time
      var c = JSON.parse(JSON.stringify(a)); c.id = 'a' + uid(); c.snoozeAt = null; c.snoozed = 0; c.last = Date.now();
      c.label = ((a.label || 'Alarm') + ' (copy)').slice(0, 40);
      AL.splice(AL.indexOf(a) + 1, 0, c); alOpen = c.id; alSave(); alPaint();
      var cr = document.querySelector('.ppd [data-al="' + c.id + '"]'); if (cr) cr.scrollIntoView({ block: 'center', behavior: 'smooth' });
      toast('Alarm duplicated.'); return;
    }
    else if (op === 'song'){
      var A = api(), id = b.dataset.v, hit = A && A.tracks().filter(function(x){ return String(x.dbId) === id; })[0];
      if (hit){ a.song = hit.dbId; songQ[a.id] = ''; if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); toast('🎵 ' + (hit.title || 'Song') + ' chosen.'); }
    }
    else if (op === 'test'){ a.snoozed = 0; alRing(a, Date.now()); return; }
    else if (op === 'hear'){
      var label = function(on){ b.innerHTML = svg(on ? 'pause' : 'play') + (on ? 'Stop' : 'Hear it'); };
      if (toneNow && toneNow.preview){ toneStop(); label(false); return; }
      tonePlay(a.tone || 'classic', { preview: true, louder: false, id: a.id + '_try', label: a.label, speaker: a.out !== 'phones' }); label(true);
      var mine = toneNow; setTimeout(function(){ if (toneNow === mine) toneStop(); if (b.isConnected) label(false); }, 4000);
      return;
    }
    alSave(); alPaint();
  });
  document.addEventListener('click', function(e){
    var b = e.target.closest && e.target.closest('[data-ppa-segs] button'); if (!b) return;
    var a = alById(b.closest('[data-al]').dataset.al); if (!a) return;
    var k = b.parentNode.dataset.ppaSegs; a[k] = k === 'shuf' ? !!b.dataset.v : b.dataset.v; if (a.music === 'none') a.music = ''; alSave(); alPaint();
  });
  document.addEventListener('click', function(e){
    var b = e.target.closest && e.target.closest('[data-ppa-seg] button'); if (!b) return;
    var a = alById(b.closest('[data-al]').dataset.al); if (!a) return;
    a[b.parentNode.dataset.ppaSeg] = b.dataset.v === '' ? null : +b.dataset.v; alSave(); alPaint();
  });
  document.addEventListener('change', function(e){
    var x = e.target; if (!x.dataset || !x.dataset.ppaSet) return;
    var a = alById(x.closest('[data-al]').dataset.al); if (!a) return;
    var k = x.dataset.ppaSet; a[k] = x.type === 'checkbox' ? x.checked : x.value;
    if (k === 'time'){ a.on = true; a.last = Date.now(); a.snoozeAt = null; }
    if (k === 'loud' && a.loud){
      if (songTone(a.tone)){ a.tone = 'classic'; toast('Super loud plays an alarm sound, so it’s set to Classic beeps. Your music can still come after it.'); }
      else toast('Super loud is on. Try it with the phone away from your ear.');
    }
    alSave(); if (k !== 'label') { x.blur(); alPaint(); }
  });
  document.addEventListener('change', function(e){
    var x = e.target; if (!x.dataset || !x.dataset.ppaNum) return;
    var a = alById(x.closest('[data-al]').dataset.al); if (!a) return;
    var k = x.dataset.ppaNum, v = x.value.trim(), n = Math.round(+v);
    if (k === 'snooze') a.snooze = v === '' || isNaN(n) ? 9 : Math.max(1, Math.min(120, n));
    else if (k === 'ringFor') a.ringFor = v === '' || isNaN(n) ? 10 : Math.max(1, Math.min(60, n));
    else a.snoozeMax = v === '' || isNaN(n) ? null : Math.max(0, Math.min(99, n));
    alSave(); x.blur(); alPaint();
  });
  document.addEventListener('input', function(e){
    var x = e.target; if (!x.dataset || !x.dataset.ppaQ) return;
    var row = x.closest('[data-al]'), a = row && alById(row.dataset.al); if (!a) return;
    songQ[a.id] = x.value; var r = x.parentNode.querySelector('.ppa-song-r'); if (r) r.innerHTML = songResults(a, x.value);
  });
  // the time a song starts at: what it was read as, while you type
  document.addEventListener('input', function(e){
    var x = e.target; if (!x.dataset || x.dataset.ppaSet !== 'startAt') return;
    var v = x.parentNode.querySelector('.ppa-startat-v'); if (v){ v.textContent = startAtNote(x.value); v.classList.toggle('bad', isNaN(parseClock(x.value))); }
  });
  document.addEventListener('input', function(e){ var x = e.target; if (x.dataset && x.dataset.ppaSet === 'label'){ var a = alById(x.closest('[data-al]').dataset.al); if (a){ a.label = x.value.slice(0, 40); clearTimeout(x._t); x._t = setTimeout(alSave, 400); } } });

  // ---------- the Alarms widget (it was the Music alarm) ----------
  T.alarm = { name:'Alarms', icon:'alarm', kind:'box', zones:['home','page','player'], w:'full', desc:'Your next alarm and quick on / off switches. Alarms live in the Pendulum tab',
    fields:[['n','Show','seg',[['0','Next alarm only'],['','3 alarms'],['6','6 alarms']]],['card','On a card','toggle',true]],
    render:function(o){ return card(cardOn(o), '<div class="pw-alw" data-pw-live="alarm" data-n="' + (o.n === '0' ? 0 : +o.n || 3) + '"></div>'); },
    live:function(el){
      var nx = alSoonest(), n = +el.dataset.n, ra = RING && alById(RING.id);
      var sig = JSON.stringify([AL, !!ra, Math.floor(Date.now() / 30000)]); if (el._sig === sig) return; el._sig = sig;
      var h = '<div class="pw-alw-h"><div><b class="pw-alw-t">' + (nx ? esc(fmtTime(nx.a.time)) : 'No alarm') + '</b><small>' + (nx ? esc((nx.a.label || 'Alarm') + ' · in ' + fmtIn(nx.at - Date.now())) : 'Set one in the Pendulum tab') + '</small></div>' +
        '<button type="button" class="pw-po-open" data-pw-act="alarms" aria-label="Open the alarms">' + svg('chevr') + '</button></div>';
      if (ra) h += '<div class="pw-sw-b">' + (alSnoozeLeft(ra) ? '<button type="button" data-ppa="snooze">Snooze</button>' : '') + '<button type="button" class="on" data-ppa="stop">Stop</button></div>';
      if (n) h += AL.slice().sort(function(x, y){ return String(x.time).localeCompare(String(y.time)); }).slice(0, n).map(function(a){
        return '<div class="pw-alw-r" data-al="' + esc(a.id) + '"><span><b>' + esc(fmtTime(a.time)) + '</b><small>' + esc((a.label ? a.label + ' · ' : '') + daysText(a.days)) + '</small></span><button type="button" class="pw-al-sw" role="switch" aria-checked="' + !!a.on + '" data-ppa="tog" aria-label="Alarm on or off"><i></i></button></div>'; }).join('');
      el.innerHTML = h;
    } };

  // ---------- moving the old Music alarm widgets' alarms over (once) ----------
  setTimeout(function(){
    try {
      if (localStorage.getItem('ppAlarmsMoved')) return; localStorage.setItem('ppAlarmsMoved', '1');
      var old = kept(ALARM_KEY), found = [];
      var walk = function(arr){ (arr || []).forEach(function(it){ if (it.type === 'alarm') found.push(it); if (it.kids) walk(it.kids); }); };
      Object.keys(L.zones || {}).forEach(function(z){ walk(L.zones[z]); });
      found.forEach(function(it){
        var o = it.o || {}, s = old[it.id] || {};
        if (!s.on && !o.time) return;   // a widget never set up: nothing to move
        AL.push({ id: 'a' + uid(), on: !!s.on, time: o.time || '07:30', days: o.days === 'wk' ? [1, 2, 3, 4, 5] : o.days === 'we' ? [0, 6] : [0, 1, 2, 3, 4, 5, 6],
          label: '', music: o.pl || '', fade: o.fade == null || o.fade === '' ? 1 : +o.fade, snooze: 9, pomo: false, last: Date.now() });
      });
      if (found.length) alSave();
    } catch(e){}
  }, 0);

  // ===================== alarm sounds =====================
  // Made on the spot with Web Audio (nothing to download), each a pattern that repeats until the alarm is stopped:
  // classic alarm-clock beeps, a digital watch, an old mechanical bell, a buzzer, gentle chimes and a soft sunrise sweep.
  // "Gets louder" starts them at a quarter of full volume and rises over half a minute. On Android, "The phone's alarm
  // sound" rings the phone's own alarm ringtone through the Alarms notification channel (NotifyPlugin.show, kind alarm).
  var TONES = [['classic', 'Classic beeps'], ['digital', 'Digital watch'], ['bell', 'Old bell'], ['buzzer', 'Buzzer'], ['chimes', 'Gentle chimes'], ['rise', 'Sunrise (soft)']];
  function toneName(k){ if (k === 'phone') return phoneTone() ? 'The phone’s alarm sound' : 'Classic beeps'; var t = TONES.filter(function(x){ return x[0] === k; })[0]; return t ? t[1] : 'Classic beeps'; }
  function phoneTone(){ var N = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.PPNotify; return !!(N && N.show && N.dismiss); }
  var toneNow = null;
  var TONE_PAT = {
    // [period in s, function(ctx, out, t) that schedules one round from time t]
    classic: [1.4, function(c, out, t){ for (var k = 0; k < 4; k++) beep(c, out, t + k * 0.2, 0.1, 'square', 1000, 0.5); }],
    digital: [1.0, function(c, out, t){ [0, 0.14, 0.42, 0.56].forEach(function(d){ beep(c, out, t + d, 0.07, 'square', 2600, 0.35); }); }],
    buzzer: [1.0, function(c, out, t){ beep(c, out, t, 0.6, 'sawtooth', 220, 0.45); beep(c, out, t, 0.6, 'sawtooth', 233, 0.35); }],
    bell: [3.0, function(c, out, t){
      // a hammer striking a bell eighteen times a second for two seconds
      for (var k = 0; k < 36; k++) [2350, 3720, 5150].forEach(function(f, j){ beep(c, out, t + k / 18, 0.05, 'sine', f * (1 + (k % 2) * 0.004), [0.5, 0.25, 0.12][j], 0.002); });
    }],
    chimes: [2.6, function(c, out, t){ [1046.5, 1318.5, 1568, 2093].forEach(function(f, k){ beep(c, out, t + k * 0.28, 1.3, 'sine', f, 0.4, 0.004, true); beep(c, out, t + k * 0.28, 0.9, 'sine', f * 2.01, 0.06, 0.004, true); }); }],
    rise: [2.6, function(c, out, t){
      var o = c.createOscillator(), g = c.createGain(), lfo = c.createOscillator(), lg = c.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(420, t); o.frequency.exponentialRampToValueAtTime(880, t + 2.1);
      lfo.frequency.value = 6; lg.gain.value = 0.12; lfo.connect(lg); lg.connect(g.gain);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.45, t + 1.8); g.gain.linearRampToValueAtTime(0.0001, t + 2.3);
      o.connect(g); g.connect(out); o.start(t); o.stop(t + 2.4); lfo.start(t); lfo.stop(t + 2.4);
    }]
  };
  function beep(c, out, t, dur, type, f, peak, att, ring){
    var o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + (att || 0.005));
    if (ring) g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    else { g.gain.setValueAtTime(peak, t + dur - 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); }
    o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.02);
  }
  function tonePlay(key, o){
    toneStop(); o = o || {};
    if (key === 'phone' && phoneTone()){
      var N = window.Capacitor.Plugins.PPNotify, id = 'ring_' + (o.id || 'x');
      if (o.loud && nativeSound()){   // super loud: the phone's alarm sound, played by the app on the speaker only
        var NL = toneNow = { native: true, preview: !!o.preview };
        nativeSound().playSound({ phone: true, loop: true, loud: true, maxMs: o.maxMs || 0 }).catch(function(){}); return;
      }
      N.show({ id: id, title: '⏰ ' + (o.label || 'Alarm'), text: 'Tap to open Press Play.', kind: 'alarm' }).catch(function(){});
      toneNow = { phone: id, preview: !!o.preview }; return;
    }
    if (key === 'phone') key = 'classic';   // a preview, or no phone sound here: the classic beeps
    // on Android: the phone plays it, through the speaker or the headphones as chosen (see AlarmSound in JobsPlugin.kt)
    if (nativeSound()){
      var NT = toneNow = { native: true, preview: !!o.preview };
      soundWav((o.loud ? 'loud-' : '') + (TONE_PAT[key] ? key : 'classic')).then(function(w){
        if (toneNow !== NT || !w) return;
        nativeSound().playSound({ wav: w, loop: true, speaker: o.speaker !== false, louder: !o.loud && !!(o.louder || key === 'rise'), loud: !!o.loud, maxMs: o.maxMs || 0 }).catch(function(){});
      });
      return;
    }
    var c = sfxCtx(); if (!c) return;
    var pat = TONE_PAT[key] || TONE_PAT.classic, out = c.createGain(), comp = c.createDynamicsCompressor();
    out.connect(comp); comp.connect(c.destination);
    var full = o.loud ? 2.6 : 0.9, t0 = c.currentTime + 0.05;   // super loud: driven hard into the compressor, as loud as it goes
    if (o.loud){ comp.threshold.value = -30; comp.ratio.value = 20; comp.attack.value = 0.002; out.gain.value = full; }
    else if (o.louder || key === 'rise'){ out.gain.setValueAtTime(full * 0.25, t0); out.gain.linearRampToValueAtTime(full, t0 + 30); } else out.gain.value = full;
    var next = t0, T = toneNow = { out: out, preview: !!o.preview };
    var tick = function(){
      if (toneNow !== T) return;
      while (next < c.currentTime + 0.4){ pat[1](c, out, next); next += pat[0]; }
      T.timer = setTimeout(tick, 150);
    };
    tick();
  }
  function toneStop(){
    var T = toneNow; toneNow = null; if (!T) return;
    if (T.phone){ var N = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.PPNotify; if (N && N.dismiss) N.dismiss({ id: T.phone }).catch(function(){}); return; }
    if (T.native){ var NS = nativeSound(); if (NS) NS.stopSound().catch(function(){}); return; }
    clearTimeout(T.timer);
    try { var c = sfxCtx(); T.out.gain.cancelScheduledValues(c.currentTime); T.out.gain.setValueAtTime(T.out.gain.value, c.currentTime); T.out.gain.linearRampToValueAtTime(0, c.currentTime + 0.05); setTimeout(function(){ try { T.out.disconnect(); } catch(e){} }, 120); } catch(e){}
  }

  // ---------- the sounds as WAV files, for the phone to play ----------
  // Each tone is rendered once (a few rounds of its pattern, so it loops seamlessly) with an OfflineAudioContext.
  function nativeSound(){ var N = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.PPNotify; return N && N.playSound && N.stopSound ? N : null; }
  var wavCache = {};
  function soundWav(key){
    if (wavCache[key]) return wavCache[key];
    var OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext; if (!OAC) return Promise.resolve(null);
    var chime = key.indexOf('chime-') === 0, loud = key.indexOf('loud-') === 0, pat = TONE_PAT[loud ? key.slice(5) : key];
    var sr = 32000, secs = chime ? 2 : pat[0] * Math.max(1, Math.ceil(5 / pat[0]));
    var c = new OAC(1, Math.round(sr * secs), sr), out = c.createGain(), comp = c.createDynamicsCompressor();
    out.gain.value = chime ? 1 : loud ? 2.6 : 0.9; out.connect(comp); comp.connect(c.destination);
    if (loud){ comp.threshold.value = -30; comp.ratio.value = 20; comp.attack.value = 0.002; }
    if (chime) chimeAt(c, out, 0.02, key === 'chime-down' ? 'focus' : 'short');
    else for (var t = 0; t < secs - 0.001; t += pat[0]) pat[1](c, out, t);
    wavCache[key] = c.startRendering().then(function(buf){ return wavBase64(buf.getChannelData(0), sr); }).catch(function(){ delete wavCache[key]; return null; });
    return wavCache[key];
  }
  function wavBase64(x, sr){
    var n = x.length, b = new Uint8Array(44 + n * 2), v = new DataView(b.buffer);
    var w = function(o, s){ for (var i = 0; i < s.length; i++) b[o + i] = s.charCodeAt(i); };
    w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
    for (var i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x[i])) * 32767, true);
    var s = '', CH = 0x8000; for (i = 0; i < b.length; i += CH) s += String.fromCharCode.apply(null, b.subarray(i, i + CH));
    return btoa(s);
  }

  // ===================== the ringing screen =====================
  // A full screen that comes up when an alarm goes off or a Pomodoro phase ends (each can be switched off; both are on
  // to start with). It is a blank slate: a background (a preset, the cover of what is playing, or your own picture) and
  // what it needs (Snooze and Stop, or the next Pomodoro step), plus whatever widgets you put on it. Its widgets are the
  // layout zone 'ring', edited like a page (Edit what's on it); its settings are kept in 'ppRingV1'.
  var RS_KEY = 'ppRingV1', RS_IMG_KEY = 'ppRingImgV1';
  var RS = (function(){ var r = {}; try { r = JSON.parse(localStorage.getItem(RS_KEY)) || {}; } catch(e){} return Object.assign({ alarm: true, pomo: true, bg: 'sunrise', dim: 20 }, r); })();
  function rsSave(){ try { localStorage.setItem(RS_KEY, JSON.stringify(RS)); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); } }
  function rsImg(){ try { return localStorage.getItem(RS_IMG_KEY) || ''; } catch(e){ return ''; } }
  var RS_BGS = [['sunrise', 'Sunrise'], ['night', 'Night sky'], ['aurora', 'Aurora'], ['ocean', 'Ocean'], ['ember', 'Ember'], ['theme', 'Theme color'], ['plain', 'Plain'], ['cover', 'Cover art'], ['custom', 'Your picture']];
  var ringEl = document.createElement('div'); ringEl.id = 'pp-ringscreen'; ringEl.hidden = true; ringEl.setAttribute('role', 'dialog'); ringEl.setAttribute('aria-modal', 'true');
  body.appendChild(ringEl);
  var RSNOW = null;   // { kind: 'alarm' | 'pomo' | 'preview', next }
  function rsOn(){ return !ringEl.hidden; }
  function rsShow(kind, info){
    if (kind !== 'preview' && window.ppPodOn && ppPodOn()){   // PressPod has a ringing screen of its own (pp-pod-play.js), and says the rest
      if (kind === 'pomo') toast((PO.ph === 'focus' ? 'Break over' : 'Focus done') + (PO.run ? '. ' + PO_NAME[PO.ph] + ' started' : ''));
      window.dispatchEvent(new Event('ppring')); return;
    }
    RSNOW = Object.assign({ kind: kind }, info || {});
    ringEl.hidden = false; body.classList.add('pp-ring-open');
    rsRender();
  }
  function rsHide(kind){
    if (kind && (!RSNOW || RSNOW.kind !== kind)) return;
    if (editing === 'ring') return;      // still being edited: Done closes it
    RSNOW = null; ringEl.hidden = true; body.classList.remove('pp-ring-open'); ringEl.innerHTML = '';
  }
  function rsBgHTML(){
    var bg = RS.bg, st = '';
    if (bg === 'custom'){ var im = rsImg(); if (im) st = ' style="background-image:url(&quot;' + esc(im) + '&quot;)"'; else bg = 'sunrise'; }
    if (bg === 'cover'){ var t = liveState(), s = t.has ? thumbOf(t.t) : null; if (s) st = ' style="background-image:url(&quot;' + esc(s) + '&quot;)"'; else bg = 'night'; }
    return '<div class="prs-bg prs-bg-' + bg + '"' + st + '><i></i><i></i><i></i></div><div class="prs-dim" style="opacity:' + (Math.max(0, Math.min(80, +RS.dim || 0)) / 100) + '"></div>';
  }
  function rsRender(){
    if (!RSNOW) return;
    var k = RSNOW.kind, ed = editing === 'ring', a = k === 'alarm' && RING ? alById(RING.id) : null, top = '', act = '';
    if (k === 'alarm' && a){
      top = '<div class="prs-tag">' + svg(alLoud(a) ? 'vol' : 'alarm') + '<b>' + esc(a.label || 'Alarm') + '</b><span>' + esc(fmtTime(a.time)) + '</span></div><div class="prs-left"></div>';
      act = alSnoozeBtn(a, 'data-prs') + '<button type="button" class="on" data-prs="stop">' + (a.pomo ? 'Stop and focus' : 'Stop') + '</button>';
    } else if (k === 'pomo'){
      var nx = PO.ph, word = nx === 'focus' ? 'Break over' : 'Focus done';
      top = '<div class="prs-tag prs-tag-po">' + svg('tomato') + '<b>' + word + '</b><span class="prs-po-t"></span></div>';
      act = PO.run ? '<button type="button" data-prs="skip">' + (nx === 'focus' ? 'Skip focus' : 'Skip the break') + '</button><button type="button" class="on" data-prs="close">Got it</button>'
                   : '<button type="button" data-prs="close">Not now</button><button type="button" class="on" data-prs="go">' + (nx === 'focus' ? 'Start focus' : 'Start the break') + '</button>';
    } else {
      top = '<div class="prs-tag">' + svg('eye') + '<b>Preview</b><span>The ringing screen</span></div>';
      act = ed ? '' : '<button type="button" data-prs="edit">' + svg('grid') + 'Edit what’s on it</button><button type="button" class="on" data-prs="close">Close</button>';
    }
    var items0 = zoneItems('ring', false) || [], empty = !items0.length, zone = '';
    try { zone = renderZone('ring', null); } catch(e){ if (typeof ppCaught === 'function') ppCaught(e); }   // whatever goes wrong with the widgets, Snooze and Stop must show
    ringEl.innerHTML = rsBgHTML() + '<div class="prs-in">' + top +
      '<div class="prs-zone">' + zone + (empty && (k === 'preview' || ed) && !ed ? '<div class="prs-empty">' + svg('grid') + '<b>A blank slate</b><span>Put a clock, the date, pictures, Bloopy or anything else here with Edit what’s on it.</span></div>' : '') + '</div>' +
      '<div class="prs-act">' + act + '</div></div>';
    ringEl.scrollTop = 0;   // it never scrolls as a whole (only its middle does)
    startTick(); liveSoon(); rsTick();
  }
  function rsTick(){
    if (RSNOW && RSNOW.kind === 'alarm' && RING && RING.until){ var lf = ringEl.querySelector('.prs-left'); if (lf) setText(lf, 'Stops by itself in ' + fmtClock(Math.max(0, RING.until - Date.now()))); return; }
    if (!RSNOW || RSNOW.kind !== 'pomo') return;
    var t = ringEl.querySelector('.prs-po-t'); if (t) setText(t, PO_NAME[PO.ph] + ' · ' + fmtClock(poLeft()) + (PO.run ? '' : ' (not started)'));
  }
  setInterval(rsTick, 1000);
  ringEl.addEventListener('click', function(e){
    var b = e.target.closest('[data-prs]'); if (!b || editing) return;
    var op = b.dataset.prs;
    if (op === 'snooze' || op === 'stop'){ alStop(op === 'snooze'); return; }
    if (op === 'close'){ rsHide(); return; }
    if (op === 'skip'){ poDo('skip'); rsHide(); return; }
    if (op === 'go'){ poDo('go'); rsHide(); return; }
    if (op === 'edit'){ startEdit('ring'); return; }
  });
  // the alarm and the Pomodoro bring it up (when it is switched on for them)
  (function(){
    var ring0 = alRing;
    alRing = function(a, at){
      ring0(a, at);
      if (RS.alarm && !document.hidden) rsShow('alarm');
    };
    var stop0 = alStop;
    alStop = function(snooze){ stop0(snooze); rsHide('alarm'); };
    var alert0 = poAlert;
    poAlert = function(next, done){ alert0(next, done); if (RS.pomo && !document.hidden && !(RSNOW && RSNOW.kind === 'alarm')) rsShow('pomo', { next: next }); };
  })();
  // coming back to the app while an alarm rings: the screen is waiting
  document.addEventListener('visibilitychange', function(){ if (!document.hidden && RING && RS.alarm && !rsOn()) rsShow('alarm'); });
  window.addEventListener('pppod', function(){ if (RING && RS.alarm && !document.hidden) rsShow('alarm'); });   // PressPod was left while it rings
  // ---------- what the ringing screen's widgets show, for the alarm page ----------
  // The alarm page (www/alarm.html) does not load your library. So that its widgets still show your songs and
  // playlists, the app draws the ringing screen's widgets off screen now and then (when the app is left, or the
  // alarms change) and keeps just what they showed in 'ppRingSnapV1': every song whose cover or card was drawn, and the
  // songs of each playlist shown (50 at most), in library order (so "Recently added", "Most played" and the rest
  // pick the same ones there), plus the numbers the Stats widget shows. Nothing is kept when no widget shows a song.
  var SNAP_KEY = 'ppRingSnapV1';
  function ringSnapSave(){
    if (ALPAGE) return;
    var A = api(), K = kit(), items = zoneItems('ring', false) || [];
    if (!A || !natScreen() || !items.length || !AL.some(function(a){ return a.on; })){ try { localStorage.removeItem(SNAP_KEY); } catch(e){} return; }
    var t = A.tracks(), seen = {}, plSeen = {};
    var mark = function(x){ if (x && x.dbId != null && !x.stem) seen[x.dbId] = 1; };
    var thumb0 = window.__ppThumbSrc, card0 = K && K.cardHTML, row0 = K && K.listRowHTML, th0 = K && K.thumbHTML;
    var box = document.createElement('div');
    box.style.cssText = 'position:fixed;left:-10000px;top:0;width:420px;visibility:hidden;pointer-events:none;contain:strict';
    try {
      // every song a widget draws asks for its cover (or is drawn as a card): that is how the shown ones are found
      window.__ppThumbSrc = function(x){ mark(x); return thumb0 ? thumb0(x) : null; };
      if (K){ K.cardHTML = function(x){ mark(x); return card0.apply(this, arguments); }; K.listRowHTML = function(x){ mark(x); return row0.apply(this, arguments); };
              K.thumbHTML = function(x){ mark(x); return th0.apply(this, arguments); }; }
      box.innerHTML = renderZone('ring', null);
      body.appendChild(box);
      var st = liveState();
      box.querySelectorAll('[data-pw-live]').forEach(function(el){ var d = T[el.dataset.pwLive]; if (d && d.live) try { d.live(el, st); } catch(e){} });
      box.querySelectorAll('[data-pl], [data-pw-plt]').forEach(function(el){ plSeen[el.dataset.pl || el.dataset.pwPlt] = 1; });
    } catch(e){ if (typeof ppCaught === 'function') ppCaught(e); }
    finally {
      window.__ppThumbSrc = thumb0;
      if (K){ K.cardHTML = card0; K.listRowHTML = row0; K.thumbHTML = th0; }
      box.remove();
    }
    var pls = A.playlists().filter(function(p){ return plSeen[p.id]; });
    pls.forEach(function(pl){
      var q = []; t.forEach(function(x, i){ if ((x.playlistIds || []).indexOf(pl.id) >= 0 && !x.stem) q.push(i); });
      if (A.orderFor){ var o = A.orderFor(q, pl.id); if (Array.isArray(o)) q = o; }
      q.slice(0, 50).forEach(function(i){ mark(t[i]); });
    });
    var ids = Object.keys(seen);
    if (!ids.length && !pls.length){ try { localStorage.removeItem(SNAP_KEY); } catch(e){} return; }
    var keepPl = {}; pls.forEach(function(p){ keepPl[p.id] = 1; });
    var tags = null; try { tags = window.PPVocals && PPVocals.loadTags ? PPVocals.loadTags() : null; } catch(e){}
    var pos = {}; try { pos = (A.w && A.w.positions && A.w.positions()) || {}; } catch(e){}
    var out = [], gn = {}, ps = {}, v = 0, a = 0;
    t.forEach(function(x){
      if (!x.stem){ if (x.kind === 'video') v++; else a++; }
      if (!seen[x.dbId] || out.length >= 300) return;
      var o = { dbId: x.dbId, kind: x.kind, title: x.title, artist: x.artist, album: x.album, duration: x.duration, ext: x.ext,
                width: x.width, height: x.height, playlistIds: (x.playlistIds || []).filter(function(id){ return keepPl[id]; }) };
      var u = x.nativeUri || (x.remoteUrl && /^https?:/i.test(x.remoteUrl) ? x.remoteUrl : '');
      if (u) o.u = String(u).split('#pp-cue=')[0];
      if (x.nativeArt) o.nativeArt = String(x.nativeArt).replace(/^file:\/\//, '');
      if (x.cueStart != null){ o.cueStart = x.cueStart; o.cueEnd = x.cueEnd; }
      if (tags && tags[String(x.dbId)] && tags[String(x.dbId)].gn) gn[x.dbId] = { gn: tags[String(x.dbId)].gn.slice(0, 1) };
      if (pos[x.dbId]) ps[x.dbId] = pos[x.dbId];
      out.push(o);
    });
    var hist = (K ? K.history() : []).filter(function(h){ return seen[h.id]; }).slice(0, 40);
    var snap = { at: Date.now(), tracks: out, hist: hist, tags: gn, pos: ps,
      playlists: pls.map(function(p){ var c = {}; for (var k in p) if (k !== 'thumb' || String(p.thumb).length < 60000) c[k] = p[k]; return c; }),
      counts: { videos: v, songs: a, playlists: A.playlists().filter(function(p){ return !p.libOnly; }).length } };
    try { localStorage.setItem(SNAP_KEY, JSON.stringify(snap)); } catch(e){ try { localStorage.removeItem(SNAP_KEY); } catch(x){} }
  }
  // the alarm page: its one job is this screen, for the alarm that is ringing (whether or not it is switched on for alarms)
  if (ALPAGE) ALPAGE.ring = function(id, at, until){ RING = { id: id, at: at || Date.now(), t0: Date.now(), until: until || 0 }; rsShow('alarm'); return !!alById(id); };

  // ---------- its settings, in both parts of the Pendulum tab ----------
  function rsCardHTML(){
    var im = rsImg();
    return '<section class="ppp-card prs-card"><h2>' + svg('image') + 'Ringing screen</h2>' +
      '<p class="ppp-sub">A full screen when an alarm goes off or a Pomodoro round ends. It starts blank: put a clock, the date or anything else on it.</p>' +
      '<label class="ppp-tog"><span><b>When an alarm goes off</b></span><input type="checkbox" data-prs-set="alarm"' + (RS.alarm ? ' checked' : '') + '></label>' +
      '<label class="ppp-tog"><span><b>When a Pomodoro round ends</b></span><input type="checkbox" data-prs-set="pomo"' + (RS.pomo ? ' checked' : '') + '></label>' +
      '<div class="ppp-f"><span>Background</span><div class="prs-bgs">' + RS_BGS.map(function(x){
        var sty = x[0] === 'custom' && im ? ' style="background-image:url(&quot;' + esc(im) + '&quot;)"' : '';
        return '<button type="button" class="prs-sw prs-bg-' + x[0] + (RS.bg === x[0] ? ' on' : '') + '" data-prs-bg="' + x[0] + '"' + sty + '><span>' + x[1] + '</span></button>'; }).join('') + '</div>' +
        '</div>' +
      (RS.bg === 'custom' ? '<div class="ppp-f"><button type="button" class="ppp-link" data-prs-pick="1">' + (im ? 'Change the picture' : 'Choose a picture') + '</button></div>' : '') +
      '<div class="ppp-f"><span>Darken it</span><div class="pw-range"><input type="range" min="0" max="80" step="5" value="' + (+RS.dim || 0) + '" data-prs-set="dim"><output>' + (+RS.dim || 0) + '%</output></div></div>' +
      '<div class="ppa-ed-b"><button type="button" data-prs-do="preview">' + svg('eye') + 'Preview</button><button type="button" class="on" data-prs-do="edit">' + svg('grid') + 'Edit what’s on it</button></div></section>';
  }
  (function(){
    var a0 = alarmsSection; alarmsSection = function(el){ a0(el); el.insertAdjacentHTML('beforeend', rsCardHTML()); };
    var p0 = pomoSection; pomoSection = function(el){ p0(el); var c = el.querySelector('.ppp'); (c || el).insertAdjacentHTML('beforeend', rsCardHTML()); };
  })();
  function rsCardRefresh(){ var y = pageEl.scrollTop; document.querySelectorAll('.ppd .prs-card').forEach(function(c){ c.outerHTML = rsCardHTML(); }); pageEl.scrollTop = y; }
  document.addEventListener('change', function(e){
    var x = e.target; if (!x.dataset || !x.dataset.prsSet || x.type !== 'checkbox') return;
    RS[x.dataset.prsSet] = x.checked; rsSave();
  });
  document.addEventListener('input', function(e){
    var x = e.target; if (!x.dataset || x.dataset.prsSet !== 'dim') return;
    RS.dim = +x.value; x.nextElementSibling.textContent = x.value + '%'; rsSave();
    if (rsOn()){ var d = ringEl.querySelector('.prs-dim'); if (d) d.style.opacity = RS.dim / 100; }
  });
  document.addEventListener('click', function(e){
    var b = e.target.closest && e.target.closest('[data-prs-bg], [data-prs-do], [data-prs-pick]'); if (!b || editing) return;
    if (b.dataset.prsBg){
      if (b.dataset.prsBg === 'custom' && !rsImg()){ rsFile.click(); return; }   // set once the picture is chosen
      RS.bg = b.dataset.prsBg; rsSave();
      rsCardRefresh(); if (rsOn()) rsRender(); return;
    }
    if (b.dataset.prsPick){ rsFile.click(); return; }
    if (b.dataset.prsDo === 'preview') rsShow('preview');
    else if (b.dataset.prsDo === 'edit'){ rsShow('preview'); startEdit('ring'); }
  });
  // one picker for the picture, kept on the page (the settings card is drawn again while it is open)
  var rsFile = document.createElement('input'); rsFile.type = 'file'; rsFile.accept = 'image/*'; rsFile.multiple = true; rsFile.hidden = true; body.appendChild(rsFile);
  rsFile.addEventListener('change', function(){
    var f = rsFile, fs = [].slice.call(f.files || []); f.value = ''; if (!fs.length) return;
    var pr = Math.min(innerWidth, innerHeight) / Math.max(innerWidth, innerHeight);
    editPicture(fs, { preset:'screen', title:'Ringing screen picture', aspect: pr, out: 1280, quality: 0.84 }, function(url){
      try { localStorage.setItem(RS_IMG_KEY, url); } catch(x){ toast('That picture is too big to keep. Try a smaller one.'); return; }
      RS.bg = 'custom'; rsSave(); rsCardRefresh(); if (rsOn()) rsRender(); toast('Picture set for the ringing screen.');
    });
  });
  // ===================== A small control API for the mini player's info panel (pp-beat-bubble.js) =====================
  // The panel that opens from an alarm or Pomodoro bubble changes them through these, so the alarms list, the ringing
  // schedule on Android and the Pomodoro timer all stay in step with it (no one writes the saved lists behind their back).
  window.ppPend = {
    get off(){ return PEND_OFF; },
    alarms: function(){ return AL.map(function(a){ return { id:a.id, on:!!a.on, time:String(a.time || '07:30'), label:a.label || '', days:daysText(a.days), at:alNext(a, Date.now()) }; }); },
    alarmToggle: function(id){
      var a = alById(id); if (!a) return; a.on = !a.on; a.snoozeAt = null; a.last = Date.now();
      if (a.on){ var t = alNext(a, Date.now()); if (t) toast('Alarm in ' + fmtIn(t - Date.now()) + '.'); }
      alSave(); alPaint();
    },
    alarmTime: function(id, hm){
      var a = alById(id); if (!a || !/^\d{1,2}:\d{2}$/.test(hm)) return;
      a.time = hm; a.on = true; a.last = Date.now(); a.snoozeAt = null; alSave(); alPaint();
      var t = alNext(a, Date.now()); if (t) toast('Alarm in ' + fmtIn(t - Date.now()) + '.');
    },
    alarmShift: function(id, mins){
      var a = alById(id); if (!a) return; var q = String(a.time || '07:30').split(':'), m = (((+q[0] * 60 + +q[1] + mins) % 1440) + 1440) % 1440;
      this.alarmTime(id, (m >= 600 ? '' : '0') + Math.floor(m / 60) + ':' + (m % 60 < 10 ? '0' : '') + (m % 60));
    },
    alarmAdd: function(){ var n = AL.length ? alNew() : alNew(); AL.push(n); alSave(); alPaint(); alAccessOnce(); return n.id; },
    // one alarm as PressPod shows it, and what it may change there
    alarm: function(id){ var a = alById(id); return a ? { id:a.id, on:!!a.on, time:String(a.time || '07:30'), label:a.label || '', days:daysText(a.days), wake:alWake(a), tone:a.tone || 'classic', song:a.song, toneName:toneText(a), snooze:alSnoozeMin(a) } : null; },
    alarmSet: function(id, k, v, song){
      var a = alById(id); if (!a || PEND_OFF) return;
      if (k === 'days'){ a.days = v; a.last = Date.now(); }
      else if (k === 'wake'){ a.wake = v; if (a.music === 'none') a.music = ''; }
      else if (k === 'snooze') a.snooze = Math.max(1, Math.min(120, +v || 9));
      else if (k === 'tone'){ a.tone = v; if (v === 'song') a.song = song; if (songTone(v)) a.loud = false; }
      alSave(); alPaint();
    },
    alarmDel: function(id){ var a = alById(id); if (!a) return; if (RING && RING.id === id) alStop(false); AL = AL.filter(function(x){ return x !== a; }); alSave(); alPaint(); toast('Alarm deleted.'); },
    alarmTry: function(id){ var a = alById(id); if (a && !PEND_OFF){ a.snoozed = 0; alRing(a, Date.now()); window.dispatchEvent(new Event('ppring')); } },
    tones: function(){ return (phoneTone() ? [['phone', 'The phone\u2019s own']] : []).concat(TONES); },
    // the alarm that rings now (null: none); snooze is its minutes, 0 when none are left
    ringing: function(){ var a = RING && alById(RING.id); return a ? { id:a.id, time:a.time, label:a.label || '', sound:wakeText(a), focus:!!a.pomo, snooze:alSnoozeLeft(a) ? alSnoozeMin(a) : 0 } : null; },
    ringStop: function(snooze){ alStop(!!snooze); window.dispatchEvent(new Event('ppring')); },
    pomo: function(){
      var left = poLeft(), len = poLen(PO.ph), t = poToday(), week = 0;
      for (var i = 6; i >= 0; i--){ var d = new Date(); d.setDate(d.getDate() - i); week += (PO.log[dayKey(d)] || { ms: 0 }).ms; }
      return { run:!!PO.run, ph:PO.ph, name:PO_NAME[PO.ph], paused:!PO.run && PO.left != null, round:PO.round, every:+PO.s.every || 4, today:t.n, goal:+PO.s.goal || 0, next:PO_NAME[poNext()],
        left:left, len:len, pct:Math.max(0, Math.min(100, (1 - left / len) * 100)), task:PO.task || '', streak:poStreak(), todayMs:t.ms, weekMs:week,
        s:{ focus:+PO.s.focus, short:+PO.s.short, long:+PO.s.long, every:+PO.s.every, goal:+PO.s.goal, auto:!!PO.s.auto, chime:!!PO.s.chime, fm:PO.s.fm, bm:PO.s.bm },
        days:[6, 5, 4, 3, 2, 1, 0].map(function(n){ var d = new Date(); d.setDate(d.getDate() - n); return { d:d.toLocaleDateString(undefined, { weekday:'narrow' }), n:(PO.log[dayKey(d)] || { n:0 }).n }; }) };
    },
    pomoDo: function(op, v){ if (PEND_OFF) return; poDo(op, v); },
    // change one Pomodoro setting (lengths in minutes, rounds before a long break, daily goal, auto-start)
    pomoSet: function(k, v){
      if (PEND_OFF || !{ focus:1, short:1, long:1, every:1, goal:1, auto:1, chime:1, fm:1, bm:1 }[k]) return;
      if (k === 'auto' || k === 'chime') PO.s[k] = !!v;
      else if (k === 'fm' || k === 'bm') PO.s[k] = String(v);
      else { v = Math.round(+v); if (!isFinite(v)) return; PO.s[k] = k === 'goal' ? Math.max(0, Math.min(40, v)) : k === 'every' ? Math.max(1, Math.min(12, v)) : Math.max(1, Math.min(180, v)); }
      poSave(); poPaint();
    },
    pomoTask: function(txt){ if (PEND_OFF) return; PO.task = String(txt || '').slice(0, 80); poSave(); poPaint(); },
    // open Pendulum's own tab on its alarms or its Pomodoro
    open: function(sec){ if (!PEND_OFF) pendGo(sec === 'pomo' ? 'pomo' : 'alarms'); }
  };
