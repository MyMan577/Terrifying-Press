// PressPod's Pendulum and its games (menus on the small screen; pp-pod.js draws and runs them through PPPod.kit).
// Pendulum: the app's own alarms and focus timer, changed only through window.ppPend, so both stay in step. While PressPod
// is open an alarm rings on its screen (the view 'ring', event 'ppring') and not on the ringing screen.
// Games: made for the wheel. GAMES has the short ones; the bigger ones (MORE) are in www/pp-pod-games.js, which is loaded when the first is opened. Each draws 176 x 122 dots in the screen's own shades. Best scores are
// ppPodGamesV1. A round is the only thing in PressPod that draws all the time: 30 pictures a second from a timer (never
// requestAnimationFrame, which would run the page at the full rate of the screen), and it stops when the round does, when
// another screen is opened, and when the app is hidden.
(function(){
  'use strict';
  if (!window.PPPod || !window.PPPod.kit) return;
  var K = window.PPPod.kit, L = K.LISTS, X = K.XV, D = K.DIALS, go = K.go, push = K.push, say = K.say, top = K.top, esc = K.esc, lim = K.lim;
  function pad(n){ return (n < 10 ? '0' : '') + n; }
  function row(name, side, act){ return { name:name, side:side || '', act:act }; }
  function has(id){ return !window.ppExtra || window.ppExtra(id); }
  function pend(){ var N = window.ppPend; return N && !N.off ? N : null; }

  var rows0 = K.EXT.rows, tag0 = K.EXT.tag, tick0 = K.EXT.tick, play0 = K.EXT.play;
  K.EXT.rows = function(){ return (rows0 ? rows0() : []).concat(pend() ? [go('Pendulum', 'pend')] : [], has('games') ? [row('Games', '>', function(){ push('podgames', undefined, 'Games'); top().sel = 2; K.render(); })] : []); };

  // ===================== Pendulum =====================
  function mmss(ms){ var s = Math.ceil(ms / 1000), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return h ? h + ':' + pad(m) + ':' + pad(s % 60) : m + ':' + pad(s % 60); }
  var half = (function(){ try { return new Intl.DateTimeFormat(undefined, { hour:'numeric' }).resolvedOptions().hour12 !== false; } catch(e){ return true; } })();
  function hm(t){ var p = String(t).split(':'), h = +p[0] || 0; return half ? (h % 12 || 12) + ':' + pad(+p[1] || 0) + (h < 12 ? ' AM' : ' PM') : h + ':' + pad(+p[1] || 0); }
  function next(s, l){ return l[(l.indexOf(s) + 1) % l.length]; }
  L.pend = function(){
    var N = pend(); if (!N) return []; var p = N.pomo(), n = N.alarms().filter(function(a){ return a.on; }).length;
    return [go('Focus', 'focus', null, p.run || p.paused ? mmss(p.left) : '>'), go('Alarms', 'alarms', null, n ? n + ' on' : '>'), row('Working on', p.task ? p.task.slice(0, 14) : '>', function(){ K.ask('task', 'Working on', p.task); }),
      go('Today', 'today', null, p.goal ? p.today + ' of ' + p.goal : String(p.today)), go('Timer settings', 'pendset')];
  };
  K.ASK.task = function(q){ if (pend()) ppPend.pomoTask(q); };
  [['pfocus', 'focus', 5, 90, 5, 'Minutes of focus'], ['pshort', 'short', 1, 30, 1, 'Minutes of short break'], ['plong', 'long', 5, 60, 5, 'Minutes of long break'], ['pevery', 'every', 1, 12, 1, 'Rounds before a long break'], ['pgoal', 'goal', 0, 20, 1, 'Rounds a day']].forEach(function(x){
    D[x[0]] = { lo:x[2], hi:x[3], step:x[4], note:x[5], fmt:function(v){ return x[1] === 'goal' && !v ? 'None' : String(v); }, get:function(){ var N = pend(); return N ? N.pomo().s[x[1]] : x[2]; }, set:function(v){ if (pend()) ppPend.pomoSet(x[1], v); } };
  });
  var MUSIC = { resume:'Plays on', shuffle:'Shuffle', none:'As it is', pause:'Pause', keep:'Keep going' };
  L.pendset = function(){
    var N = pend(); if (!N) return []; var s = N.pomo().s, m = function(name, k, l){ return row(name, MUSIC[s[k]] || 'Playlist', function(){ N.pomoSet(k, next(s[k], l)); }); };
    return [K.dial('Focus', 'pfocus'), K.dial('Short break', 'pshort'), K.dial('Long break', 'plong'), K.dial('Long break after', 'pevery'), K.dial('Daily goal', 'pgoal'),
      K.onoff('Start next by itself', s.auto, function(v){ N.pomoSet('auto', v); }), m('Music in focus', 'fm', ['resume', 'shuffle', 'none']), m('Music in breaks', 'bm', ['pause', 'keep']), K.onoff('Bell', s.chime, function(v){ N.pomoSet('chime', v); })];
  };
  // The pendulum moves one step a second, with the clock under it
  function swing(p){
    var a = (p.run ? (Math.ceil(p.left / 1000) % 2 ? -1 : 1) : 0) * 0.45, bx = 32 + Math.sin(a) * 44, by = 6 + Math.cos(a) * 44, d = '', i;
    for (i = 0; i < 12; i++) d += 'M' + (Math.round((32 + (bx - 32) * i / 11) / 2) * 2 - 1) + ' ' + Math.round((6 + (by - 6) * i / 11) / 2) * 2 + 'h3v5h-3z';
    return '<svg width="70" height="66" viewBox="-3 0 70 66" fill="currentColor" shape-rendering="crispEdges" aria-hidden="true" style="flex:none"><path d="M14 0h36v4H14z' + d + '"></path><path transform="translate(' + (Math.round(bx / 2) * 2 - 9) + ' ' + (Math.round(by / 2) * 2 - 4) + ')" d="M4 0h10v2h2v2h2v10h-2v2h-2v2H4v-2H2v-2H0V4h2V2h2z"></path></svg>';
  }
  X.focus = { size:16,
    pace:function(){ var N = pend(), p = N && N.pomo(); return p && p.run ? p.left % 1000 + 20 : 1000; },
    turn:function(d){ var N = pend(), p = N && N.pomo(); if (!p || p.run || p.paused) return; var k = p.ph, s = k === 'short' ? 1 : 5; N.pomoSet(k, lim(Math.round(p.s[k] / s) * s + d * s, s, 90)); },
    press:function(){ if (pend()) ppPend.pomoDo('go'); }, skip:function(d){ if (pend()) ppPend.pomoDo(d > 0 ? 'skip' : 'reset'); },
    html:function(){
      var N = pend(), p = N && N.pomo(), o = ''; if (!p) return '';
      for (var i = 0, n = Math.min(8, p.every); i < n; i++) o += '<div style="flex:none;width:14px;height:14px;border:2px solid var(--pi)' + (i < p.round % p.every ? ';background:var(--pi)' : '') + '"></div>';
      return '<div class="pod-col" style="padding:12px 14px 10px"><div style="display:flex;gap:12px;align-items:center">' + swing(p) + '<div style="flex:1 1 0;font-size:25px;line-height:1.1"><div>' + esc(p.name) + '</div><div class="pod-cut" style="font-size:21px">' + esc(p.ph === 'focus' ? p.task || p.today + ' today' : 'Next: focus') + '</div></div><div style="flex:none;display:flex;gap:5px">' + o + '</div></div>' +
        '<div data-tap="go" style="font-size:' + (p.left > 3599000 ? 84 : 104) + 'px;line-height:72px;text-align:center">' + mmss(p.left) + '</div>' + K.bar(p.pct) + '<div class="pod-2" style="font-size:21px;line-height:1"><span>Center: ' + (p.run ? 'pause' : 'start') + '</span><span>' + (p.run || p.paused ? '&lt;&lt; reset &nbsp;' : '') + '&gt;&gt; skip</span></div></div>';
    } };
  X.today = { turn:function(){}, press:function(){ K.back(); }, html:function(){
    var N = pend(), p = N && N.pomo(); if (!p) return ''; var most = Math.max.apply(null, p.days.map(function(d){ return d.n; }).concat([4])), t = function(ms){ var m = Math.round(ms / 60000); return Math.floor(m / 60) + 'h ' + pad(m % 60) + 'm'; };
    return '<div class="pod-col" style="padding:12px 14px 10px"><div class="pod-2" style="font-size:25px;line-height:1"><span>' + p.today + (p.goal ? ' of ' + p.goal : '') + ' rounds</span><span>' + t(p.todayMs) + '</span></div>' + (p.goal ? K.bar(p.today / p.goal * 100) : '') +
      '<div style="display:flex;gap:10px;align-items:flex-end;height:116px">' + p.days.map(function(d, i){ return '<div style="flex:1 1 0;text-align:center;font-size:20px;line-height:20px"><div style="height:' + Math.round(d.n / most * 90 + 2) + 'px;' + (i === 6 ? 'background:var(--pi)' : 'border:2px solid var(--pi)') + '"></div>' + esc(d.d) + '</div>'; }).join('') +
      '</div><div class="pod-2" style="font-size:21px;line-height:1"><span>This week: ' + t(p.weekMs) + '</span><span>' + (p.streak ? p.streak + (p.streak === 1 ? ' day' : ' days') + ' in a row' : '') + '</span></div></div>'; } };

  // ---------- alarms ----------
  L.alarms = function(){
    var N = pend(); if (!N) return [];
    return N.alarms().sort(function(a, b){ return a.time.localeCompare(b.time); }).map(function(a){ return go(hm(a.time), 'alarm', a.id, a.on ? a.days : 'Off'); }).concat([row('New alarm', '+', function(){ var id = N.alarmAdd(); push('alarm', id, 'New alarm'); push('time', id, 'Time'); })]);
  };
  var DAYS = [['Once', []], ['Weekdays', [1, 2, 3, 4, 5]], ['Weekends', [0, 6]], ['Every day', [0, 1, 2, 3, 4, 5, 6]]], WAKE = [['sound', 'Alarm sound'], ['both', 'Then music'], ['music', 'Music']];
  L.alarm = function(id){
    var N = pend(), a = N && N.alarm(id); if (!a) return [];
    var w = WAKE.filter(function(x){ return x[0] === a.wake; })[0] || WAKE[0], set = function(k, v){ N.alarmSet(id, k, v); };
    return [row('Alarm', a.on ? 'On' : 'Off', function(){ N.alarmToggle(id); }), go('Time', 'time', id, hm(a.time)), row('Repeat', a.days.slice(0, 14), function(){ var i = DAYS.findIndex(function(d){ return d[0] === a.days; }); set('days', DAYS[(i + 1) % 4][1].slice()); }),
      row('Wake up to', w[1], function(){ set('wake', WAKE[(WAKE.indexOf(w) + 1) % 3][0]); }), a.wake === 'music' ? null : go('Sound', 'tones', id, a.toneName.slice(0, 13)), row('Snooze', a.snooze + ' min', function(){ set('snooze', next(a.snooze, [5, 9, 10, 15, 20])); }),
      row('Try it', '', function(){ N.alarmTry(id); }), row('Delete', '', function(){ K.stack().pop(); N.alarmDel(id); K.render(); })];
  };
  L.tones = function(id){
    var N = pend(), a = N && N.alarm(id); if (!a) return []; var t = K.song(), pick = function(k, song){ return function(){ N.alarmSet(id, 'tone', k, song); K.back(); }; };
    return N.tones().map(function(x){ return row(x[1], a.tone === x[0] ? 'On' : '', pick(x[0])); }).concat([row('Songs, shuffled', a.tone === 'shuffle' ? 'On' : '', pick('shuffle')), t && !t.stem ? row('This song', a.tone === 'song' && a.song === t.dbId ? 'On' : '', pick('song', t.dbId)) : null]);
  };
  // The time is kept once, when the screen is left: setting it at every step would ask the phone for a new alarm each time
  var set = null;
  X.time = { size:16,
    of:function(e){ var a = ppPend.alarm(e.arg); if (!set || set.e !== e){ var p = String(a ? a.time : '7:30').split(':'); set = { e:e, h:+p[0] || 0, m:+p[1] || 0, at:0, new_:false }; } return set; },
    turn:function(d, e){ var s = this.of(e); s.new_ = true; if (s.at) s.m = (s.m + d + 60) % 60; else s.h = (s.h + d + 24) % 24; },
    press:function(e){ var s = this.of(e); if (s.at) K.back(); else s.at = 1; }, skip:function(d, e){ this.of(e).at = d > 0 ? 1 : 0; }, tap:function(i, e){ this.of(e).at = i; },
    back:function(){ var s = set; set = null; if (s && s.e === top() && s.new_ && pend()) ppPend.alarmTime(s.e.arg, pad(s.h) + ':' + pad(s.m)); },
    html:function(e){
      if (!pend()) return ''; var s = this.of(e), n = new Date(), t = (s.h * 60 + s.m - n.getHours() * 60 - n.getMinutes() + 1440) % 1440, f = function(i, v){ return '<span data-tap="x:' + i + '" class="' + K.on(s.at === i).trim() + '" style="padding:0 8px;min-width:88px">' + v + '</span>'; };
      return '<div class="pod-col" style="padding:12px 14px;text-align:center"><div style="font-size:25px;line-height:1">That is ' + (t ? 'in ' + Math.floor(t / 60) + 'h ' + t % 60 + 'm' : 'now') + '</div><div style="display:flex;justify-content:center;align-items:center;font-size:96px;line-height:80px">' + f(0, half ? s.h % 12 || 12 : s.h) + '<span>:</span>' + f(1, pad(s.m)) + (half ? '<span style="font-size:34px;margin-left:6px">' + (s.h < 12 ? 'AM' : 'PM') + '</span>' : '') +
        '</div><div style="font-size:21px;line-height:1.05">' + (s.at ? 'Wheel: minutes. Center: done' : 'Wheel: hour. Center: minutes') + '</div></div>';
    } };
  // Ringing. A press snoozes; only holding the center stops it, so a sleepy tap does not turn the alarm off.
  function ringing(){ var N = window.ppPend; return N && N.ringing ? N.ringing() : null; }
  function ring(){
    var r = ringing(), s = K.stack(), i = s.findIndex(function(e){ return e.id === 'ring'; });
    if (r && i < 0) push('ring', null, 'Alarm'); else if (r && i < s.length - 1){ s.push(s.splice(i, 1)[0]); K.render(); } else if (!r && i >= 0){ s.splice(i, 1); K.render(); }
  }
  X.ring = { turn:function(){}, skip:function(){}, press:function(){ var r = ringing(); if (r && r.snooze) ppPend.ringStop(true); else say('Hold center to stop'); }, hold:function(){ ppPend.ringStop(false); return true; }, back:function(){ if (!ringing()) return false; say('Hold center to stop'); return true; },
    html:function(){ var r = ringing(); if (!r) return ''; return '<div class="pod-col' + K.on(Math.floor(Date.now() / 1000) % 2) + '" data-tap="go" style="padding:14px;text-align:center"><div class="pod-cut" style="font-size:26px;line-height:1">' + esc(r.label || 'Alarm') + '</div><div style="font-size:' + (half ? 88 : 112) + 'px;line-height:78px">' + hm(r.time) + '</div><div class="pod-cut" style="font-size:22px;line-height:1">' + esc(r.sound) + '</div><div style="font-size:25px;line-height:1.1">' + (r.snooze ? '<div>Center: snooze ' + r.snooze + ' min</div>' : '') + '<div>Hold center: ' + (r.focus ? 'stop and focus' : 'stop') + '</div></div></div>'; } };
  window.addEventListener('ppring', function(){ if (window.PPPod.on()) ring(); });
  K.EXT.tick = function(){ if (tick0) tick0(); if (window.PPPod.on()) ring(); };
  K.EXT.play = function(){ return top().id === 'ring' || !!(play0 && play0()); };

  // ===================== games =====================
  var BEST = 'ppPodGamesV1', best = {}; try { best = JSON.parse(localStorage.getItem(BEST) || '{}') || {}; } catch(e){}
  var G = null, C = null, hyp = Math.hypot;
  function rgb(h){ return [1, 3, 5].map(function(i){ return parseInt(h.substr(i, 2), 16); }); }
  function dot(g, c, x, y, w, h){ g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), w, h || w); }
  function art(g, c, a, x, y, z){ x = Math.round(x); y = Math.round(y); for (var j = 0; j < a.length; j++) for (var i = 0; i < a[j].length; i++){ var p = a[j][i]; if (p !== '.') dot(g, p === '*' ? C.mark : c, x + i * z, y + j * z, z); } }
  function turnOf(a, b){ return Math.atan2(Math.sin(a - b), Math.cos(a - b)); }
  var NOTE = ['..###', '..#.#', '..#..', '###..', '###..'], FUZZ = ['.#.##.', '######', '##.###', '#####.', '.##.#.'];

  // The bigger ones: their name, and what a first round starts with
  var MORE = { copter:['Chop Shop', 'Point your thumb to fly, hold the center to shoot. Tap it twice for your special. For upgrades: MENU, then the center.'],
    duck:['Puddle Cup', 'Raise a duck, train it, and win races. The wheel picks a button, the center presses it. In a race, hold the center to sprint.'], worm:['Long Worm', 'Point your thumb on the wheel where to go. Hold the center to sprint. Let the others bump into you.'],
    blob:['Big Blob', 'Point your thumb where to go. Tap the center to split, hold it to spit. When coins show up in the corner, hold Play to cash out.'], land:['Land Grab', 'Point where to walk. Leave your land, draw a loop and come back. Nobody may cross your trail.'], guard:['Crumb Guard', 'The wheel picks a place, the center builds. Keep the ants away from the picnic.'],
    tanks:['Tin Tanks', 'Point your thumb where to drive, lift it to stop. The gun aims itself, the center drops a bomb.'], raft:['Raft Riot', 'The wheel aims. Hold the center for power, let go to throw. On their turn, the wheel tilts your crew\u2019s heads.'], hen:['Far Hen', 'Dive for speed, then pull up to glide. The center fires the rocket.'], march:['Long March', 'The wheel picks, the center sends. Fighters in front, throwers behind.'],
    onbeat:['On beat', 'Turn the cup to catch the marks. They follow the music you play; without any, a tune of its own plays.'], lander:['Lander', 'The wheel tilts the ship, holding the center fires the engine. Land upright and slowly, on a pad.'], safe:['Safe', 'Turn the way the arrow points until you feel a strong click, then turn back. On the third click, press the center.'], rings:['Rings', 'Turn the ring under the falling piece. Center turns the piece, holding it drops it. A full circle clears.'] };
  // set: { below: the center as a button under the wheel, side: where the buttons are sideways ('L', 'R', 'in'), quiet: no game sounds, seen: { id: its first page was read } }
  var SET = 'ppPodGameSet', set = {}; try { set = JSON.parse(localStorage.getItem(SET) || '{}') || {}; } catch(e){} set.seen = set.seen || {};
  function keep(){ try { localStorage.setItem(SET, JSON.stringify(set)); } catch(e){} }
  function buzz(ms){ if (window.PPPod._.P.vib) try { if (navigator.vibrate) navigator.vibrate(ms || 8); } catch(e){} }
  var SIDES = { L:'Now: wheel left, button right', R:'Now: button left, wheel right', 'in':'Now: in the wheel' };
  function side(){ return SIDES[set.side] ? set.side : 'L'; }
  function swap(){ if (K.wide()) set.side = { L:'R', R:'in', 'in':'L' }[side()]; else set.below = !set.below; keep(); buzz(); K.render(); }
  K.EXT.lay = function(wide){ return top().id !== 'podgame' ? '' : wide ? side() : set.below ? 'below' : ''; };
  // sideways a round has the whole screen, unless the top bar has something to say that the picture does not
  K.EXT.bare = function(wide){ return wide && !!G && top().id === 'podgame' && top().arg === G.id && G.st === 'play' && !!MORE[G.id] && !G.def.shop && !!G.def.tag && / coins$/.test(G.def.tag(G)); };
  var big = null, busy = false;   // what pp-pod-games.js gave: ink, icon, sound, hush, wake
  function load(){ if (busy || big) return; busy = true; var s = document.createElement('script'); s.src = './pp-pod-games.js?v=20261226e'; s.onload = function(){ busy = false; K.render(); }; s.onerror = function(){ busy = false; s.remove(); if (top().id === 'podgame'){ K.back(); say('The game could not be loaded'); } }; document.head.appendChild(s); }

  function Game(id){ this.id = id; this.def = GAMES[id]; this.st = 'ready'; this.score = 0; this.lives = 1; this.ms = 33; }
  Game.prototype = {
    begin:function(){ this.score = 0; this.lives = this.def.lives || 1; this.won = false; this.menu = null; this.st = 'new'; if (MORE[this.id] && !set.seen[this.id]){ set.seen[this.id] = 1; keep(); } this.def.init(this); if (this.st === 'new') this.go(); },
    go:function(){ this.st = 'play'; this.was = performance.now(); if (big && MORE[this.id]) big.wake(this.id); var g = this; clearTimeout(g.t0); g.t0 = setTimeout(function(){ g.frame(); }, g.ms); },
    // between rounds: a row of tiles, or a page with one thing to say
    ask:function(m){ m.sel = m.at || 0; m.acc = 0; this.menu = m; this.st = 'menu'; }, close:function(){ this.menu = null; this.go(); },
    note:function(a, b, next, icon){ this.page = { big:a, small:b, next:next, icon:icon }; this.st = 'note'; this.at = Date.now(); },
    mark:function(){ if (this.score <= (best[this.id] || 0)) return false; best[this.id] = this.score; try { localStorage.setItem(BEST, JSON.stringify(best)); } catch(e){} return true; },
    here:function(){ return G === this && window.PPPod.on() && !document.hidden && top().id === 'podgame' && top().arg === this.id; },
    rest:function(){ if (this.st === 'play'){ this.st = 'pause'; this.pm = null; if (this.def.let) this.def.let(this); if (this.def.stick) this.def.stick(this, null); } if (big) big.hush(); },
    look:function(){ return this.score + '/' + this.lives + (this.def.tag ? this.def.tag(this) : ''); },
    frame:function(){
      if (this.st !== 'play') return; if (!this.here()) return this.rest();
      var g = this, n = performance.now(), dt = Math.min(0.05, (n - g.was) / 1000), s = g.look(); g.was = n;
      if (g.ms > 50) dt = g.ms / 1000;
      g.def.step(g, dt); if (g.st !== 'play') return K.render(); if (s !== g.look()) K.render(); this.paint();
      g.t0 = setTimeout(function(){ g.frame(); }, Math.max(4, g.ms - (performance.now() - n)));
    },
    over:function(){ this.st = 'over'; this.at = Date.now(); this.won = this.mark(); },
    paint:function(){ var c = document.getElementById('pod-game'); if (!c || this.st !== 'play') return; C = K.ink(); if (big) big.ink(C); this.def.draw(this, c.getContext('2d', { willReadFrequently:true }), c); }
  };
  document.addEventListener('visibilitychange', function(){ if (document.hidden && G && MORE[G.id]) G.rest(); else if (!document.hidden && G && G.st === 'pause' && window.PPPod.on()) K.render(); });
  // A row of tiles: the picture, then its name, one line about it and what the center does, all centered
  function img(n, on){ var p = K.ink().p; return '<img alt="" src="' + big.icon(n, p[on ? 3 : 0]) + '">'; }
  function tiles(l, sel){
    var n = Math.min(K.wide() ? 7 : 5, l.length), f = lim(sel - (n >> 1), 0, l.length - n), t = l[sel], v = '', i, k;
    for (i = f; i < f + n; i++){ var r = l[i], b = ''; for (k = 0; k < (r.of || 0); k++) b += '<i' + (k < r.has ? ' class="f"' : '') + '></i>'; v += '<div class="pod-tile' + K.on(i === sel) + (r.dim ? ' dim' : '') + '" data-tap="x:' + i + '">' + img(r.icon, i === sel) + '<b>' + b + '</b></div>'; }
    return '<div class="pod-ct"><div class="pod-tr"><s>' + (f > 0 ? '\u25c4' : '') + '</s>' + v + '<s>' + (f + n < l.length ? '\u25ba' : '') + '</s></div><div class="pod-nm">' + esc(t.name) + '</div><div class="pod-nt">' + esc(t.note || '') + '</div><div class="pod-nt sd">' + esc(t.side || '') + '</div><div class="pod-bt pod-on" data-tap="go">' + esc(t.say || 'Center: open') + '</div></div>';
  }
  // The pause page of the bigger games. A game may put tiles of its own on it (def.pause: cash out, land).
  function paused(){
    return [{ name:'Go on', icon:'go', note:'Back into the round', say:'Center: go on', act:function(){ G.go(); } }].concat(G.def.pause ? G.def.pause(G) : [], [
      { name:'Leave', icon:'cross', note:'Back to the list of games', side:'The round waits for you', say:'Center: leave', act:function(){ K.back(); } },
      { name:'Center button', icon:'ball', note:K.wide() ? SIDES[side()] : set.below ? 'Now: below the wheel' : 'Now: in the wheel', say:'Center: change it', act:swap }]);
  }
  // the row of tiles that is on, if there is one
  function strip(){ return !G ? null : G.st === 'menu' ? G.menu : G.st === 'pause' && MORE[G.id] && big ? G.pm = G.pm || { sel:Math.max(0, paused().findIndex(function(t){ return t.first; })), acc:0, items:paused } : null; }
  function press(){
    if (!G || !G.def) return; if (big && MORE[G.id]) big.sound();
    if (G.st === 'note'){ if (Date.now() - G.at > 400) G.page.next(); } else if (strip()) strip().items()[strip().sel].act();
    else if (G.st === 'play'){ if (G.def.press) G.def.press(G); else if (G.def.fire){ G.def.fire(G); if (G.def.let) G.def.let(G); } } else if (G.st === 'pause') G.go(); else if (G.st !== 'over' || Date.now() - G.at > 500) G.begin();
  }
  // (V.live, stick, play, at: what the wheel and the screen in pp-pod.js ask a game)
  X.podgame = {
    turn:function(d){ this.spin(d * (strip() ? 36 : 18)); },
    spin:function(deg){
      if (!G) return true;
      var m = strip(); if (m){ m.acc += deg; while (Math.abs(m.acc) >= 36){ var s = Math.sign(m.acc), n = lim(m.sel + s, 0, m.items().length - 1); m.acc -= s * 36; if (n !== m.sel){ m.sel = n; buzz(3); } } K.render(); }
      else if (G.st === 'pause'){ G.pt = (G.pt || 0) + deg; if (Math.abs(G.pt) >= 50){ G.pt = 0; swap(); } }
      else if (G.st === 'play') G.def.spin(G, deg);
      return true;
    },
    live:function(){ return !!G && G.st === 'play'; },
    down:function(){ if (!G || G.st !== 'play' || !G.def.fire) return false; if (big && MORE[G.id]) big.sound(); G.def.fire(G); return true; },
    up:function(){ if (G && G.st === 'play' && G.def.let) G.def.let(G); },
    stick:function(a){ if (!G || !G.def || !G.def.stick || G.st !== 'play' && a !== null) return false; G.def.stick(G, a); return true; },
    play:function(on){ return !!(G && G.st === 'play' && G.def.play) && G.def.play(G, on); },
    at:function(e){ var c = document.getElementById('pod-game'); if (!c || !G || G.st !== 'play' || !MORE[G.id] || !G.def.tap) return false; var r = c.getBoundingClientRect(); if (!G.def.tap(G, (e.clientX - r.left) / r.width * 176, (e.clientY - r.top) / r.height * 122)) return false; K.render(); return true; },
    back:function(){ if (!G || top().arg !== G.id) return false; if (G.st === 'play' && G.def.back && G.def.back(G) || G.st === 'menu' && G.menu.up && (G.menu.up(), true)){ K.render(); return true; } if (G.st === 'play'){ G.rest(); K.render(); return true; } G.rest(); return false; },
    press:press,
    tap:function(i){ if (!G) return; var m = strip(); if (m){ if (m.sel === i) press(); else if (m.items()[i]) m.sel = i; } else if (!MORE[G.id] && G.def.tap) G.def.tap(G, i); },
    html:function(e){
      if (!GAMES[e.arg]){ load(); return '<div class="pod-row"><span>Opening</span><span></span></div>'; }
      if (!G || G.id !== e.arg){ if (G) G.rest(); G = new Game(e.arg); if (G.def.hub && set.seen[G.id]) G.begin(); }
      if (G.st === 'play' && !G.here()) G.rest();
      if (strip()) return tiles(strip().items(), strip().sel);
      if (G.st === 'note') return '<div class="pod-ct" style="padding-top:20px">' + img(G.page.icon || G.id).replace('<img', '<img class="b"') + '<div class="pod-nm">' + esc(G.page.big) + '</div><div class="pod-nt">' + esc(G.page.small) + '</div><div class="pod-bt pod-on" data-tap="go">Center: go on</div></div>';
      if (G.st === 'play') return G.def.html ? G.def.html(G) : '<div style="flex:1 1 0;display:flex;align-items:center;justify-content:center"><canvas id="pod-game" class="pod-px" width="176" height="122" style="flex:none;width:' + (!K.wide() ? 352 : K.EXT.bare(true) ? 560 : 508) + 'px;height:' + (!K.wide() ? 244 : K.EXT.bare(true) ? 388 : 352) + 'px" role="img" aria-label="' + esc(G.def.name) + '"></canvas></div>';
      var o = G.st === 'over', b = best[G.id] || 0, w = G.st === 'pause', how = MORE[G.id] ? MORE[G.id][1] : G.def.how;
      return '<div class="pod-col" style="padding:12px 14px;gap:6px"><div class="pod-2" style="font-size:34px;line-height:1"><span>' + (o ? G.won ? 'New best!' : 'Round over' : w ? 'Paused' : esc(G.def.name)) + '</span><span>' + ((o || w) && !G.def.hub ? G.score : '') + '</span></div>' +
        '<div style="font-size:22px;line-height:1.12">' + (G.st === 'none' ? 'This one needs at least three songs with different covers.' : o && !G.won ? 'Best: ' + b : o ? 'Your best round so far.' : esc(how) + (b && G.st === 'ready' && !G.def.hub ? ' Best: ' + b : '')) + '</div>' + (w ? '<div style="font-size:20px;line-height:1">Turn the wheel to move the center button</div>' : '') + '<div data-tap="go" class="pod-on" style="padding:7px 10px;font-size:25px">Center: ' + (o ? 'play again' : w ? 'go on' : 'play') + '</div></div>';
    } };
  // The top bar: no name while a round is on, and what the game counts on the right
  K.EXT.title = function(t){ return top().id !== 'podgame' || !G || G.id !== top().arg ? t : G.st === 'play' ? '' : G.st === 'menu' ? G.menu.title : G.st === 'pause' && strip() ? 'Paused' : t; };
  function coins(t){ return esc(t).replace(/^(\d+) coins$/, '<i class="pod-coin"></i>$1'); }
  K.EXT.tag = function(){
    var on = top().id === 'podgame' && G && G.id === top().arg, tg = function(h){ return '<span style="flex:none;margin-left:auto;font-size:24px">' + h + '</span>'; };
    if (on && G.st === 'menu') return tg(coins(G.menu.tag ? G.menu.tag() : '')).replace('margin-left:auto;', '');
    if (!on || G.st !== 'play') return (tag0 ? tag0() : '') + clockTag();
    var n = ''; if (G.def.lives) for (var i = 0; i < G.lives; i++) n += '\u25a0'; return tg(coins(G.def.tag ? G.def.tag(G) : G.score + (n ? ' ' + n : '')));
  };
  // A focus round that runs shows its time by the battery, on every screen but its own
  function clockTag(){ var id = top().id, N = id === 'focus' || id === 'ring' ? null : pend(), p = N && N.pomo(); return p && p.run ? '<span style="flex:none;font-size:20px">' + mmss(p.left) + '</span>' : ''; }
  L.podgames = function(){
    return [row('Center button', K.wide() ? { L:'On the right', R:'On the left', 'in':'In the wheel' }[side()] : set.below ? 'Below the wheel' : 'In the wheel', swap), row('Game sounds', set.quiet ? 'Off' : 'On', function(){ set.quiet = !set.quiet; keep(); })]
      .concat(Object.keys(MORE).map(function(k){ return go(MORE[k][0], 'podgame', k, best[k] ? String(best[k]) : set.seen[k] ? '>' : 'New'); }), SHORT.map(function(k){ return go(GAMES[k].name, 'podgame', k, best[k] ? String(best[k]) : '>'); }));
  };

  var GAMES = {
    // A record to break, and a catcher that goes round it with the thumb
    groove:{ name:'Groove', lives:3, how:'Break the record, ring by ring. Go round the edge with the wheel and don\u2019t let the ball out.',
      init:function(g){ g.lv = 1; g.pad = Math.PI / 2; this.record(g); },
      record:function(g){ g.b = [0, 1, 2].map(function(){ return [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]; }); g.rot = 0; this.serve(g); },
      serve:function(g){ g.hold = 0.8; g.fast = 52 + g.lv * 6; this.stick(g); },
      stick:function(g){ g.x = Math.cos(g.pad) * 48; g.y = Math.sin(g.pad) * 48; },
      spin:function(g, d){ g.pad += d * Math.PI / 180; },
      step:function(g, dt){
        g.rot += dt * (0.25 + g.lv * 0.12);
        if (g.hold > 0){ g.hold -= dt; this.stick(g); if (g.hold <= 0){ var q0 = g.pad + Math.PI + (Math.random() - 0.5) * 0.5; g.vx = Math.cos(q0) * g.fast; g.vy = Math.sin(q0) * g.fast; } return; }
        for (var k = 0; k < 3; k++){
          g.x += g.vx * dt / 3; g.y += g.vy * dt / 3;
          var r = hyp(g.x, g.y) || 1, nx = g.x / r, ny = g.y / r, a = Math.atan2(g.y, g.x), out = g.vx * nx + g.vy * ny, flip = false;
          if (r > 52 && out > 0){
            var o = turnOf(a, g.pad);
            if (r < 57 && Math.abs(o) < 0.42){ var s = Math.min(120, hyp(g.vx, g.vy) * 1.02), q = a + Math.PI - o * 1.5 + (Math.random() - 0.5) * 0.12; g.vx = Math.cos(q) * s; g.vy = Math.sin(q) * s; }
            else if (r > 66){ if (--g.lives <= 0) return g.over(); return this.serve(g); }
          } else if (r < 9 && out < 0) flip = true;
          else if (r >= 11 && r < 33){
            var i = Math.min(2, Math.floor((r - 11) / 7.4)), j = Math.floor((((a - g.rot) / (2 * Math.PI)) % 1 + 1) % 1 * 12) % 12;
            if (g.b[i][j]){ g.b[i][j] = 0; g.score += [30, 20, 10][i]; flip = true; if (!g.b.some(function(l){ return l.some(Boolean); })){ g.lv++; g.score += 100; return this.record(g); } }
          }
          if (flip){ g.vx -= 2 * out * nx; g.vy -= 2 * out * ny; }
        }
      },
      draw:function(g, c){
        dot(c, C.p[3], 0, 0, 176, 122); var im = c.getImageData(20, 0, 136, 122), d = im.data, p = C.p.map(rgb), m = rgb(C.mark), T = 2 * Math.PI;
        for (var y = 0; y < 122; y++) for (var x = 0; x < 136; x++){
          var X0 = x - 67.5, Y = y - 60.5, r = hyp(X0, Y), q = null; if (r >= 59) continue;
          if (r < 4) q = m; else if (r >= 5.5 && r < 8) q = p[0];
          else if (r >= 11 && r < 33.2){ var i = Math.floor((r - 11) / 7.4), u = (((Math.atan2(Y, X0) - g.rot) / T) % 1 + 1) % 1 * 12, j = Math.floor(u) % 12; if (i < 3 && g.b[i][j] && (r - 11) % 7.4 < 6.2 && (u - j) * r * 0.52 > 1.1) q = p[i === 1 ? 1 : 0]; }
          else if (r > 54){ var a = Math.atan2(Y, X0); if (r < 58 && Math.abs(turnOf(a, g.pad)) < 0.4) q = p[0]; else if (r >= 58 && ((a * 36 / Math.PI) % 2 + 2) % 2 < 0.7) q = p[2]; }
          if (q){ var n = (y * 136 + x) * 4; d[n] = q[0]; d[n + 1] = q[1]; d[n + 2] = q[2]; }
        }
        c.putImageData(im, 20, 0); dot(c, C.mark, 86.5 + g.x, 58.5 + g.y, 3, 5); dot(c, C.mark, 85.5 + g.x, 59.5 + g.y, 5, 3);
      } },
    // A speaker that clears the air: static may not land, notes may
    'static':{ name:'Static', lives:3, how:'Turn the speaker, center clears the static. Let the notes land: they are points.',
      init:function(g){ g.a = 0; g.t = 0; g.next = 0.4; g.f = []; g.s = []; g.p = []; g.cool = 0; },
      spin:function(g, d){ g.a = lim(g.a + d * 0.7, -78, 78); },
      fire:function(g){ if (g.cool > 0) return; g.cool = 0.16; var a = g.a * Math.PI / 180; g.s.push({ x:88 + Math.sin(a) * 12, y:108 - Math.cos(a) * 12, vx:Math.sin(a) * 150, vy:-Math.cos(a) * 150, a:a }); },
      step:function(g, dt){
        g.t += dt; g.cool -= dt;
        if ((g.next -= dt) < 0){ g.next = Math.max(0.5, 1.5 - g.t / 70); var n = Math.random() < 0.27; g.f.push({ x:14 + Math.random() * 148, y:-5, n:n, v:(n ? 17 : 13) + g.t / 7 + Math.random() * 6, w:Math.random() * 6 }); }
        g.s.forEach(function(s){ s.x += s.vx * dt; s.y += s.vy * dt; });
        g.f.forEach(function(f){
          f.y += f.v * dt; f.x += Math.sin(g.t * 2 + f.w) * 0.25;
          var h = g.s.find(function(s){ return !s.dead && hyp(s.x - f.x, s.y - f.y) < 9; });
          if (h){ f.dead = h.dead = 1; g.p.push({ x:f.x, y:f.y, t:0.25 }); g.score = Math.max(0, g.score + (f.n ? -10 : 10)); }
          else if (f.y > 113){ f.dead = 1; if (f.n) g.score += 5; else g.lives--; }
        });
        g.p = g.p.filter(function(p){ return (p.t -= dt) > 0; }); g.f = g.f.filter(function(f){ return !f.dead; }); g.s = g.s.filter(function(s){ return !s.dead && s.y > -8 && s.x > -8 && s.x < 184; });
        if (g.lives <= 0){ g.lives = 0; g.over(); }
      },
      draw:function(g, c){
        var p = C.p, a = g.a * Math.PI / 180, i; dot(c, p[3], 0, 0, 176, 122); dot(c, p[0], 0, 118, 176, 2);
        for (i = 6; i < 18; i++) dot(c, p[0], 86 + Math.sin(a) * i, 108 - Math.cos(a) * i, 4); for (i = 22; i < 52; i += 6) dot(c, p[2], 88 + Math.sin(a) * i, 110 - Math.cos(a) * i, 1);
        dot(c, p[0], 78, 108, 20, 10); dot(c, p[3], 82, 110, 12, 6); dot(c, C.mark, 86, 111, 4);
        g.f.forEach(function(f){ if (f.n) art(c, C.mark, NOTE, f.x - 5, f.y - 5, 2); else art(c, p[0], FUZZ, f.x - 6 + Math.floor(g.t * 6 + f.w) % 2, f.y - 5, 2); });
        g.s.forEach(function(s){ for (var k = -3; k <= 3; k++) dot(c, p[0], s.x + Math.cos(s.a) * k - Math.sin(s.a) * Math.abs(k) * 0.5, s.y + Math.sin(s.a) * k + Math.cos(s.a) * Math.abs(k) * 0.5, 1); });
        g.p.forEach(function(q){ var r = (0.25 - q.t) * 36 + 2; for (var k = 0; k < 8; k++) dot(c, p[1], q.x + Math.cos(k * 0.785) * r, q.y + Math.sin(k * 0.785) * r, 1); });
      } },
    // The dino run. The jump starts as the finger comes down, and holding makes it higher.
    dino:{ name:'Dino', how:'Center jumps, and holding it jumps higher. Turn the wheel to duck.',
      init:function(g){ g.y = 0; g.v = 0; g.up = false; g.duck = 0; g.run = 0; g.o = []; g.gap = 120; g.cl = [[40, 20], [110, 32], [160, 14]]; },
      fire:function(g){ g.up = true; if (g.y >= 0){ g.v = -168; g.y = -0.01; g.duck = 0; } }, let:function(g){ g.up = false; },
      spin:function(g, d){ if (Math.abs(d) > 1) g.duck = 0.45; },
      step:function(g, dt){
        var s = Math.min(180, 78 + g.run / 28); g.run += s * dt; g.score = Math.floor(g.run / 8); g.duck -= dt;
        if (g.y < 0){ g.v += (g.duck > 0 ? 1500 : g.up && g.v < 0 ? 330 : 560) * dt; g.y += g.v * dt; if (g.y >= 0){ g.y = 0; g.v = 0; } }
        g.o.forEach(function(o){ o.x -= s * dt * (o.fly ? 1.1 : 1); }); g.o = g.o.filter(function(o){ return o.x > -40; });
        g.cl.forEach(function(q){ q[0] -= s * dt * 0.2; if (q[0] < -20){ q[0] = 180; q[1] = 10 + Math.random() * 30; } });
        if ((g.gap -= s * dt) < 0){
          if (g.score > 120 && Math.random() < 0.28) g.o.push({ x:184, fly:Math.random() < 0.6 ? 14 : 4, w:14, h:8 });
          else { var n = Math.random() < 0.3 ? 2 : Math.random() < 0.15 && s > 100 ? 3 : 1, h = Math.random() < 0.4 ? 20 : 14; g.o.push({ x:180, n:n, w:n * 8, h:h }); }
          g.gap = s * (0.95 + Math.random() * 0.9) + 14;
        }
        var low = g.duck > 0 && g.y >= 0, t = 104 + g.y, up = low ? 11 : 20;
        if (g.o.some(function(o){ var b = o.fly != null ? 104 - o.fly : 104; return o.x + 1 < (low ? 45 : 38) && o.x + o.w - 1 > 24 && b - o.h + 2 < t && b > t - up + 2; })) g.over();
      },
      draw:function(g, c){
        var p = Math.floor(g.score / 300) % 2 ? C.p.slice().reverse() : C.p, i, step = Math.floor(g.run / 9) % 2; dot(c, p[3], 0, 0, 176, 122);
        g.cl.forEach(function(q){ dot(c, p[2], q[0], q[1], 18, 3); dot(c, p[2], q[0] + 4, q[1] - 3, 9, 3); });
        dot(c, p[0], 0, 104, 176, 1); for (i = 0; i < 9; i++) dot(c, p[1], ((i * 23 - g.run) % 200 + 200) % 200 - 12, 108 + i * 5 % 11, 2 + i % 3, 1);
        g.o.forEach(function(o){
          if (o.fly != null) return art(c, p[0], Math.floor(g.run / 16) % 2 ? BIRD : BIRD2, o.x, 104 - o.fly - 8, 1);
          for (var k = 0; k < o.n; k++){ var x = o.x + k * 8, y = 104 - o.h; dot(c, p[0], x + 2, y, 3, o.h); dot(c, p[0], x, y + 4, 1, 5); dot(c, p[0], x, y + 8, 2, 2); dot(c, p[0], x + 6, y + 3, 1, 5); dot(c, p[0], x + 5, y + 7, 2, 2); }
        });
        var low = g.duck > 0 && g.y >= 0, a = low ? LOW : DINO, legs = g.y < 0 ? LEGS[0] : LEGS[1 + step]; art(c, p[0], a, 20, 104 + g.y - a.length - 3, 1); art(c, p[0], legs, 20, 104 + g.y - 3, 1);
      } },
    // A cover of your own library that gets sharper: which song is it?
    cover:{ name:'Cover up', how:'A cover gets sharper bit by bit. Which song is it? Quicker is more points.',
      init:function(g){ g.ms = 100; g.r = 0; g.q = []; g.opt = []; g.told = 0; g.acc = 0; g.wait = true; g.tried = 0; this.find(g); },
      // five songs whose covers can be read, from all over the library
      find:function(g){
        var t = K.T(), l = [], me = this; t.forEach(function(x){ if (!x.stem && x.title) l.push(x); });
        for (var i = l.length - 1; i > 0; i--){ var r = Math.floor(Math.random() * (i + 1)), x = l[i]; l[i] = l[r]; l[r] = x; }
        var seen = {}, look = function(k){
          if (G !== g || !g.wait) return; if (g.q.length >= 5 || k >= l.length || k >= 80) return me.ready(g, l);
          var x = l[k], u = null; try { u = window.__ppThumbSrc ? window.__ppThumbSrc(x) : null; } catch(e){} u = u || x.artUrl; if (!u || seen[u]) return k % 20 ? look(k + 1) : setTimeout(look, 0, k + 1); seen[u] = 1;
          var im = new Image(), done = false, next = function(ok){ if (done) return; done = true; if (ok) try {
              var m = K.middle(im), c = document.createElement('canvas'), h = c.getContext('2d', { willReadFrequently:true }); c.width = c.height = 56; h.imageSmoothingQuality = 'high'; h.fillStyle = '#fff'; h.fillRect(0, 0, 56, 56); h.drawImage(im, m.x, m.y, m.s, m.s, 0, 0, 56, 56);
              var d = h.getImageData(0, 0, 56, 56).data, key = '', j; for (j = 0; j < 49; j++) key += (d[((j / 7 | 0) * 8 + 4) * 224 + (j % 7 * 8 + 4) * 4] >> 4) + ',';   // the same picture from another address
              if (!seen[key]){ seen[key] = 1; g.q.push({ t:x, c:c }); }
            } catch(e){} look(k + 1); };
          im.onload = function(){ next(true); }; im.onerror = function(){ next(false); }; setTimeout(next, 2500, false); im.src = u;
        };
        look(0);
      },
      ready:function(g, l){ g.wait = false; if (g.q.length < 3){ clearTimeout(g.t0); g.st = 'none'; return K.render(); } g.l = l; this.ask(g); K.render(); },
      ask:function(g){
        var a = g.q[g.r].t, n = [a.title], al = function(x){ return (x.album || '').trim().toLowerCase(); }, l = g.l, s = Math.floor(Math.random() * l.length), i, x; g.pick = 0; g.t = 0; g.told = 0; g.k = '';
        for (i = 0; i < l.length && n.length < 3; i++){ x = l[(s + i) % l.length]; if (n.indexOf(x.title) < 0 && (!al(x) || al(x) !== al(a))) n.push(x.title); }
        for (i = 0; i < g.q.length && n.length < 3; i++) if (n.indexOf(g.q[i].t.title) < 0) n.push(g.q[i].t.title);
        g.opt = n.sort(function(){ return Math.random() - 0.5; });
      },
      worth:function(g){ return Math.max(10, 100 - Math.floor(g.t / 12 * 9) * 10); }, tag:function(g){ return g.wait ? '' : g.r + 1 + '/' + g.q.length; },
      spin:function(g, d){ g.acc += d; while (Math.abs(g.acc) >= 36){ var s = Math.sign(g.acc); g.acc -= s * 36; if (!g.told) g.pick = lim(g.pick + s, 0, g.opt.length - 1); } K.render(); },
      step:function(g, dt){
        if (g.wait) return;
        if (g.told){ if ((g.told -= dt) <= 0){ g.told = 0; if (++g.r >= g.q.length) return g.over(); this.ask(g); K.render(); } return; }
        var w = this.worth(g); g.t += dt; if (w !== this.worth(g)) K.render(); if (g.t > 13) this.answer(g, -1);
      },
      press:function(g){ if (!g.wait) this.answer(g, g.pick); }, tap:function(g, i){ if (!g.wait && !g.told){ g.pick = i; this.answer(g, i); } },
      answer:function(g, i){ if (g.told) return; g.ok = g.opt[i] === g.q[g.r].t.title; if (g.ok) g.score += this.worth(g); g.told = 1.8; K.render(); },
      html:function(g){
        if (g.wait) return '<div class="pod-row"><span>Looking for covers</span><span></span></div>'; var a = g.q[g.r].t.title, S = K.wide() ? 176 : 112;
        return '<div class="pod-col"><div style="display:flex;gap:14px;padding:8px 10px 0"><canvas id="pod-game" class="pod-px" width="56" height="56" style="flex:none;width:' + S + 'px;height:' + S + 'px;outline:2px solid var(--pi)" role="img" aria-label="A cover"></canvas><div style="font-size:24px;line-height:1.1"><div style="font-size:52px;line-height:44px">' + (g.told ? g.ok ? 'Yes!' : 'No' : this.worth(g)) + '</div><div style="height:27px">' + (g.told ? '' : 'points, going down') + '</div><div style="font-size:21px">Total ' + g.score + '</div></div></div><div>' +
          g.opt.map(function(o, i){ return '<div class="pod-row' + K.on(i === g.pick) + '" data-tap="x:' + i + '" style="height:38px"><span class="pod-cut">' + esc(o) + '</span><span>' + (g.told && o === a ? '\u25c4' : '') + '</span></div>'; }).join('') + '</div></div>';
      },
      draw:function(g, c, el){
        if (g.wait) return; var n = g.told ? 56 : [3, 4, 5, 6, 8, 10, 14][Math.min(6, Math.floor(g.t / 1.8))], k = [g.r, n, C.p[0]].join('|'); if (el._k === k) return; el._k = k;
        var s = document.createElement('canvas'), h = s.getContext('2d'), src = g.q[g.r].c; s.width = s.height = n; h.imageSmoothingQuality = 'high';
        for (var z = 28; z > n * 2 && z >= 7; z /= 2){ var m = document.createElement('canvas'); m.width = m.height = z; m.getContext('2d').drawImage(src, 0, 0, z, z); src = m; }
        h.drawImage(src, 0, 0, n, n); c.imageSmoothingEnabled = false; c.drawImage(s, 0, 0, 56, 56); K.shade(c, 56, 56);
      } },
    // An earphone cable steered by the thumb
    tangle:{ name:'Tangle', how:'Steer the cable with the wheel and collect notes. Don\u2019t cross yourself.',
      init:function(g){ g.h = 0; g.c = []; for (var i = 0; i < 30; i++) g.c.push([40 + i, 61]); g.len = 30; g.v = 30; g.far = 0; this.place(g); },
      place:function(g){ var n = 0; do { g.n = [14 + Math.random() * 148, 14 + Math.random() * 94]; } while (++n < 60 && g.c.some(function(p){ return hyp(p[0] - g.n[0], p[1] - g.n[1]) < 14; })); },
      spin:function(g, d){ g.h += d * Math.PI / 180; },
      step:function(g, dt){
        for (g.far += g.v * dt; g.far >= 1; g.far--){
          var p = g.c[g.c.length - 1], x = p[0] + Math.cos(g.h), y = p[1] + Math.sin(g.h), n = g.c.length - 9;
          if (x < 4 || y < 4 || x > 172 || y > 118 || g.c.some(function(q, i){ return i < n && hyp(q[0] - x, q[1] - y) < 2.6; })) return g.over();
          g.c.push([x, y]); if (hyp(g.n[0] - x, g.n[1] - y) < 9){ g.score++; g.len += 14; g.v = Math.min(64, g.v + 1.3); this.place(g); }
          while (g.c.length > g.len) g.c.shift();
        }
      },
      draw:function(g, c){
        var p = C.p, e = g.c[g.c.length - 1], x = Math.cos(g.h), y = Math.sin(g.h), i; dot(c, p[0], 0, 0, 176, 122); dot(c, p[3], 2, 2, 172, 118);
        g.c.forEach(function(q){ dot(c, p[1], q[0] - 1, q[1] - 1, 2); }); for (i = -3; i < 4; i++) dot(c, p[0], e[0] - x * i - 2, e[1] - y * i - 2, 4); dot(c, p[0], e[0] + x * 5 - 1, e[1] + y * 5 - 1, 2);
        art(c, C.mark, NOTE, g.n[0] - 5, g.n[1] - 5, 2); dot(c, p[0], g.c[0][0] - 2, g.c[0][1] - 2, 4);
      } }
  };
  var SHORT = Object.keys(GAMES);
  var DINO = ['...........*****....', '..........*######...', '.........*########..', '........**##.#####..', '........**########..', '.........#########..', '.........#####......', '#.......########....', '#......######.......', '##....########......', '###..#######.#......', '############........', '.###########........', '..#########.........', '...#######..........', '....#####...........', '....#####...........'];
  var LOW = ['................****....', '#.......####...*#####...', '##..########..**##.###..', '##############**######..', '.#####################..', '..###########.#######...', '...#########............', '....#######.............'];
  var LEGS = [['....##.##...', '....#..#....', '....##.##...'], ['....##.##...', '....#...##..', '....##......'], ['....##.##...', '.....##.#...', '........##..']];
  var BIRD = ['..#...........', '.##....#......', '###....##.....', '#######.###...', '..##########..', '....#####.....', '.....##.......', '..............'], BIRD2 = ['..............', '.##...........', '###...........', '#############.', '..##########..', '....#######...', '.....###......', '......#.......'];

  K.VIEWS.focus = K.VIEWS.today = K.VIEWS.time = K.VIEWS.ring = K.VIEWS.podgame = 1;
  K.NAMES.pend = 'Pendulum'; K.NAMES.podgames = 'Games';
  window.PPPodPlay = { game:function(){ return G; }, games:GAMES, kit:K, buzz:buzz, sound:function(){ return !set.quiet; }, add:function(l, o){ big = o; Object.keys(l).forEach(function(k){ GAMES[k] = l[k]; }); } };
  if (window.PPPod.on()) K.render();
})();
