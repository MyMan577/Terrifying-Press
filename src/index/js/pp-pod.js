// PressPod (window.PPPod): the whole app as a small screen and a wheel. It is one layer over the app (#pp-pod) and plays
// through the app's own player, queue, playlists and settings: nothing is copied, so leaving it changes nothing.
//   ppPodV1  { on, body, scr, px, fps, full, fit, speed, clicks, vib, touch, hold, side, subs, told }
// Screens are a stack of { id, arg, name, sel, off }: LISTS makes the rows of a list, VIEWS names what is not a list.
// render() writes the screen as HTML and patch() changes only what is different, so it can run as often as it likes.
// Video: the page's own <video> is drawn small into a canvas (a hidden video goes on). With Android's own video
// player on, that draws small behind this layer and its picture is copied (film(); sendRect in native-bridge.js).
// This is the mode that has to use the least battery: the app under it is not drawn (pp-pod.css), what moves
// there rests (ppPodOn(), event 'pppodcover'), and here the clock moves once a second (pace), a picture is drawn only when
// it is another one, and the graphics chip makes the shades of a video (chip). Nothing here may run every frame.
(function(){
  'use strict';
  if (window.__ppAlarmPage || !window.__ppApi) return;
  var KEY = 'ppPodV1', ROOT = document.documentElement, $ = function(id){ return document.getElementById(id); };
  var A = window.__ppApi, H = window.__ppHomeKit || {};
  var P = { on:false, body:0, scr:'Original', px:220, fps:24, full:false, fit:'Fit', speed:'Normal', clicks:false, vib:true, touch:true, hold:'Options', side:'Right', subs:true };
  try { Object.assign(P, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch(e){}
  // (once there was a choice of three looks, a case and a screen in one: what it showed is kept as those two)
  if ('look' in P){ if (P.body) P.body--; else P.body = { color:1, coral:8 }[P.look] || 0; P.scr = P.scr || { color:'Full color', coral:'Blue' }[P.look] || 'Original'; delete P.look; }
  function save(){ try { localStorage.setItem(KEY, JSON.stringify(P)); } catch(e){} }

  // ---------- colors: three whole designs that cases and screens are taken from ----------
  var SKINS = {
    classic:{ pal:[[66,66,64],[120,119,116],[173,173,169],[227,226,221]], v:{ pb:'#f0f0ec', pz:'#c9cac4', pl:'#e3e2dd', pi:'#424240', ps:'#424240', psink:'inset 0 2px 4px rgba(0,0,0,.35), 0 1px 0 #fff', pwell:'#b4b5af', pwelle:'0 1px 0 rgba(255,255,255,.8)', pw:'linear-gradient(180deg, #d9dad5, #cfd0cb)', pwe:'inset 0 1px 1px rgba(255,255,255,.45), inset 0 -1px 2px rgba(0,0,0,.1)', pc:'linear-gradient(180deg, #e6e6e2, #ddded9)', pce:'inset 0 1px 1px rgba(255,255,255,.45), inset 0 -1px 2px rgba(0,0,0,.1)', pcp:'#cbccc6', pd0:'rgba(50,52,46,.46)', pd1:'rgba(50,52,46,.09)', pm:'#555751', pg:'.34' } },
    color:{ pal:null, dark:1, v:{ pb:'#1d1e21', pz:'#050506', pl:'#f4f6f8', pi:'#15212e', ps:'#1f63c9', psink:'inset 0 2px 4px #000, 0 1px 0 #3a3c40', pwell:'#0a0a0b', pwelle:'0 1px 0 rgba(255,255,255,.07)', pw:'linear-gradient(180deg, #393b40, #303236)', pwe:'inset 0 1px 1px rgba(255,255,255,.09), inset 0 -1px 2px rgba(0,0,0,.3)', pc:'linear-gradient(180deg, #2b2d31, #25272a)', pce:'inset 0 1px 1px rgba(255,255,255,.09), inset 0 -1px 2px rgba(0,0,0,.3)', pcp:'#1c1d20', pd0:'rgba(0,0,0,.78)', pd1:'rgba(0,0,0,.2)', pm:'#e4e5e7', pg:'.3' } },
    coral:{ pal:[[13,47,74],[54,103,137],[108,163,194],[169,220,242]], v:{ pb:'#e8614d', pz:'#8f3022', pl:'#a9dcf2', pi:'#0d2f4a', ps:'#0d2f4a', psink:'inset 0 2px 4px rgba(0,0,0,.45), 0 1px 0 #f58a78', pwell:'#a8402f', pwelle:'0 1px 0 rgba(255,255,255,.2)', pw:'linear-gradient(180deg, #f6ebe3, #ecdfd6)', pwe:'inset 0 1px 1px rgba(255,255,255,.5), inset 0 -1px 2px rgba(120,60,40,.14)', pc:'linear-gradient(180deg, #e8644f, #dd5a46)', pce:'inset 0 1px 1px rgba(255,255,255,.5), inset 0 -1px 2px rgba(120,60,40,.14)', pcp:'#c94c39', pd0:'rgba(110,50,30,.46)', pd1:'rgba(110,50,30,.09)', pm:'#8a2c1d', pg:'.3' } }
  };
  // The screen's colors. Original is the first iPod's screen, a warm gray measured from
  // product photos of it (Apple's for the paper); it, Blue and Green draw everything on the screen in their four shades, covers
  // and video too.
  var GREEN = { pal:[[32,39,31],[88,100,84],[143,156,135],[195,205,185]], v:{ pl:'#c3cdb9', pi:'#20271f', ps:'#20271f' } };
  var SCREENS = { Original:SKINS.classic, 'Full color':SKINS.color, Blue:SKINS.coral, Green:GREEN };
  function screen(){ return SCREENS[P.scr] || SCREENS.Original; }
  function screenName(){ return Object.keys(SCREENS).filter(function(k){ return SCREENS[k] === screen(); })[0]; }
  // The case: one of the designs, or a color its shades, the wheel's marks and the center are made from.
  var CASES = [['White', 'classic'], ['Black', 'color'], ['Silver', '#c3c7cb'], ['Blue', '#5f9fd0'], ['Green', '#8fbf5a'], ['Pink', '#e58bb0'], ['Gold', '#d3b26a'], ['Orange', '#ee8a33'], ['Coral', 'coral'], ['Red', '#c22a35'], ['Purple', '#8765b5']];
  function mix(c, to, k){ return '#' + [1, 3, 5].map(function(i){ return Math.round(parseInt(c.substr(i, 2), 16) * (1 - k) + to * k).toString(16).padStart(2, '0'); }).join(''); }
  function shell(){
    var c = (CASES[P.body] || CASES[0])[1], o = {}, v = SKINS[c] ? SKINS[c].v : null;
    if (v){ Object.keys(v).forEach(function(k){ if (!/^p[lis]$/.test(k)) o[k] = v[k]; }); return o; }   // (the screen's colors are screen()'s)
    var edge = 'inset 0 1px 1px rgba(255,255,255,.5), inset 0 -1px 2px rgba(0,0,0,.12)';
    return { pb:c, pz:mix(c, 0, 0.45), psink:'inset 0 2px 4px rgba(0,0,0,.45), 0 1px 0 ' + mix(c, 255, 0.35), pwell:mix(c, 0, 0.3), pwelle:'0 1px 0 rgba(255,255,255,.25)', pw:'linear-gradient(180deg, #f1f1ef, #e6e6e3)', pwe:edge,
      pc:'linear-gradient(180deg, ' + mix(c, 255, 0.06) + ', ' + mix(c, 0, 0.05) + ')', pce:edge, pcp:mix(c, 0, 0.14), pd0:'rgba(50,50,50,.46)', pd1:'rgba(50,50,50,.09)', pm:mix(c, 0, 0.55), pg:'.3' };
  }

  // ---------- the screen: how fine pictures and video are, and how many frames a second ----------
  // The last of a generation is how many colors a full color screen shows at it; the others keep their four shades.
  // Frames are a setting of their own (0: as many as the video has).
  var GENS = [['Tiny', 80, '512'], ['Mini', 138, '512'], ['First', 160, '512'], ['Nano', 176, '65K'], ['Photo', 220, '65K'], ['Video', 320, '65K'], ['Touch', 480, 'All'], ['Fine', 640, 'All'], ['Retina', 960, 'All']],
    RATES = [6, 8, 10, 12, 15, 20, 24, 25, 30, 40, 50, 60, 0];
  function gen(){ return P.full ? null : GENS.filter(function(g){ return g[1] === P.px; })[0] || null; }
  function setGen(g){ P.px = g[1]; P.full = false; save(); }
  function depth(){ return GENS.reduce(function(a, g){ return g[1] <= P.px ? g : a; })[2]; }
  function screenIs(){ return DIALS.screen.fmt(DIALS.screen.get()); }

  // ---------- small helpers ----------
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"]/g, function(c){ return { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' }[c]; }); }
  function lim(n, a, b){ return Math.max(a, Math.min(b, n)); }
  function clock(s){ s = Math.max(0, Math.floor(s || 0)); var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = String(s % 60).padStart(2, '0'); return h ? h + ':' + String(m).padStart(2, '0') + ':' + x : m + ':' + x; }
  function T(){ return A.tracks(); }
  function cur(){ return A.currentIndex(); }
  function song(){ return T()[cur()] || null; }
  function time(){ return A.w.time(); }
  function playing(){ return A.playing(); }
  function click(id){ var b = $(id); if (b) b.click(); return !!b; }
  function slide(el, v){ if (!el) return; el.value = v; el.dispatchEvent(new Event('input', { bubbles:true })); el.dispatchEvent(new Event('change', { bubbles:true })); }
  function buzz(ms){ if (P.vib) try { if (navigator.vibrate) navigator.vibrate(ms || 8); } catch(e){} }
  var ac = null;
  function clack(){
    if (!P.clicks) return;
    try {
      ac = ac || new AudioContext(); if (ac.state === 'suspended') ac.resume();
      var o = ac.createOscillator(), g = ac.createGain(), n = ac.currentTime;
      o.type = 'square'; o.frequency.value = 1900; g.gain.setValueAtTime(0.05, n); g.gain.exponentialRampToValueAtTime(0.0001, n + 0.015);
      o.connect(g); g.connect(ac.destination); o.start(n); o.stop(n + 0.02);
    } catch(e){}
  }

  // ---------- where we are ----------
  var stack = [{ id:'main', sel:0 }], mode = 'time', osd = true, band = 0, letter = 0, query = '', msg = '', target = -1, wide = false, sleepPick = null;
  var calmT = 0, sayT = 0, ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  var VIEWS = { now:1, video:1, viz:1, mix:1, dial:1, lyrics:1, letters:1, note:1, text:1 };
  // What pp-pod-ai.js and pp-pod-play.js add: views of their own (XV: html, turn, press, skip, tap, size, hold, back, pace, spin, down, up), what typed words are for (ASK), and
  // EXT: rows() on the main menu, more() in a song's options, tag() by the battery, play() and tick() (about once a second).
  var XV = {}, ASK = {}, EXT = {}, asking = false;
  function top(){ return stack[stack.length - 1]; }
  function view(){ var id = top().id; return VIEWS[id] ? id : 'list'; }
  function say(t){ msg = t; clearTimeout(sayT); sayT = setTimeout(function(){ msg = ''; render(); }, Math.max(1400, Math.min(3500, t.length * 60))); render(); }
  function push(id, arg, name){
    if (id === 'dial' && arg === 'sleep') sleepPick = null;
    if (id === 'lyrics' && !lyr().rows.length) { arg = 'nolyrics'; id = 'note'; }
    if (id === 'letters' && (ASK[arg] || asking)) query = ''; asking = !!(id === 'letters' && ASK[arg]);
    stack.push({ id:id, arg:arg, name:name, sel:0 }); mode = 'time'; band = 0; osd = true; clearTimeout(calmT);
    if (id === 'video') calmT = setTimeout(function(){ osd = false; mode = 'time'; render(); }, 3000);
    moved(); render();
  }
  function back(){
    if (stack.length < 2) return false; if (XV[view()] && XV[view()].back && XV[view()].back()) return true;
    var was = top().id; leaveDial(); stack.pop(); mode = 'time'; osd = true; moved(); render();
    if (!P.told && song() && (was === 'now' || was === 'video')){ P.told = true; save(); say('Hold MENU to go back to the song'); }
    return true;
  }
  // The sleep timer starts when its screen is left, not at every step on the way to the number.
  function leaveDial(){ if (top().id === 'dial' && top().arg === 'sleep' && sleepPick !== null){ if (sleepPick) A.w.sleepFor(sleepPick); else A.w.sleepOff(); sleepPick = null; } }
  function calm(){ clearTimeout(calmT); calmT = setTimeout(function(){ mode = 'time'; osd = top().id !== 'video'; render(); }, 1800); }

  // ---------- the library, as lists of places in tracks() ----------
  function sig(){ var t = T(), n = t.length; return n + ':' + (n ? t[0].dbId + ':' + t[n - 1].dbId : '') + ':' + A.playlists().length; }
  var memo = {}, memoSig = '';
  function kept(k, make){ var s = sig(); if (s !== memoSig){ memo = {}; memoSig = s; } return memo[k] || (memo[k] = make()); }
  function forget(){ memo = {}; }
  var order = new Intl.Collator(undefined, { numeric:true, sensitivity:'base' });
  function word(a, b){ return order.compare(String(a), String(b)); }
  function all(kind){ return kept('all' + kind, function(){ var o = []; T().forEach(function(t, i){ if (t.kind === kind && !t.stem) o.push(i); }); var t = T(); return o.sort(function(a, b){ return word(t[a].title, t[b].title); }); }); }
  function added(t){ var m = /^m_(\d{12,})_/.exec(t.dbId || ''), n = /^n_([0-9a-z]+)_/.exec(t.dbId || ''); return m ? +m[1] : n ? parseInt(n[1], 36) || 0 : 0; }
  function plays(){ try { return (JSON.parse(localStorage.getItem('pppSaveV1') || 'null') || {}).trackPlays || {}; } catch(e){ return {}; } }
  function count(p){ return typeof p === 'number' ? p : p && (p.count || p.plays || p.n) || 0; }
  function namesOf(t, by){
    if (by === 'artist') return [(t.artist || '').trim() || 'Unknown artist'];
    if (by === 'album') return [(t.album || '').trim() || 'Unknown album'];
    if (by === 'folder'){ var f = A.trackFolder ? A.trackFolder(t) : ''; return [f || 'Other']; }
    var g = String(t.genre || '').split(';').map(function(x){ return x.trim(); }).filter(Boolean);
    if (!g.length && window.__ppTagGenre){ var ai = window.__ppTagGenre(t.dbId); if (ai) g = [ai]; }
    return g.length ? g : ['Unknown genre'];
  }
  function groups(by){ return kept('by' + by, function(){
    var m = new Map(), t = T();
    t.forEach(function(x, i){ if (x.stem || (by !== 'folder' && x.kind !== 'audio')) return; namesOf(x, by).forEach(function(n){ var k = n.toLowerCase(); if (!m.has(k)) m.set(k, { name:n, list:[] }); m.get(k).list.push(i); }); });
    var o = Array.from(m.values());
    o.forEach(function(g){
      if (by === 'folder') g.name = g.name.split('/').filter(Boolean).pop() || g.name;
      g.list.sort(function(a, b){ var x = t[a], y = t[b]; return (by === 'album' ? ((x.disc || 1) - (y.disc || 1)) || ((x.trackNo || 9999) - (y.trackNo || 9999)) : 0) || word(x.title, y.title); });
    });
    var last = function(g){ return /^Unknown (artist|album|genre)$|^Other$/.test(g.name) ? 1 : 0; };
    return o.sort(function(a, b){ return last(a) - last(b) || word(a.name, b.name); });
  }); }
  function ofList(id){ return kept('pl' + id, function(){ var o = []; T().forEach(function(t, i){ if ((t.playlistIds || []).indexOf(id) >= 0) o.push(i); }); var s = A.orderFor ? A.orderFor(o, id) : o; return Array.isArray(s) ? s : o; }); }
  // The app's Library as it is set now, asked for again only when the app has drawn it again
  var libAt = {}, libV = '';
  function lib(a){ var v = A.libraryVersion() + ':' + sig(), k = a == null ? '' : 'k' + a; if (v !== libV){ libAt = {}; libV = v; } return libAt[k] || (libAt[k] = A.library(a == null ? null : a)); }
  function libTop(){ stack.forEach(function(e){ if (e.id === 'lib'){ e.sel = 1; e.off = 0; } }); }   // sorted or filtered anew: back to the first song
  function likedId(){ try { return localStorage.getItem('ppLikedPl') || ''; } catch(e){ return ''; } }

  function start(i, list, anew){
    var t = T()[i]; if (!t) return;
    target = i;
    // The song that is on already goes on where it is: only what plays after it changes
    if (i === cur() && !anew){ A.playFrom(list.slice()); if (!playing()) click('play-btn'); toSong(); return; }
    A.play(i, list.slice());
    push(t.kind === 'video' ? 'video' : 'now');
  }
  // The screen of the song that is playing, from anywhere: the one still open under the menus, or a new one, as it was left.
  function toSong(){
    var t = song(), id = t && t.kind === 'video' ? 'video' : 'now'; if (!t) return false;
    if (top().id === id) return true;
    var V = XV[view()]; if (V && V.back && V.back()) return true;   // (an alarm that rings stays)
    leaveDial(); if (typer) typer.blur(); asking = false;
    for (var i = stack.length - 1; i > 0; i--) if (stack[i].id === id){ stack.length = i; break; }
    push(id); return true;
  }
  function songs(list, side, queue){ return list.map(function(i){ var t = T()[i] || {}; return { name:t.title || 'Untitled', side:side ? side(t, i) : t.kind === 'video' ? 'Video' : '', song:i, act:function(){ start(i, queue || list); } }; }); }
  function go(name, id, arg, side){ return { name:name, side:side || '>', act:function(){ push(id, arg, name); } }; }
  function choice(name, list, now, set){ var at = list.indexOf(now), s = String(at < 0 ? now : list[at]); return { name:name, side:s.length > 12 ? s.slice(0, 11) + '..' : s, act:function(){ set(list[(at + 1) % list.length]); } }; }
  function onoff(name, on, set){ return choice(name, ['Off', 'On'], on ? 'On' : 'Off', function(v){ set(v === 'On'); }); }
  function mine(name, key){ return onoff(name, !!P[key], function(v){ P[key] = v; save(); }); }
  // The Library opens on its first song, with Sort and filter one step above it.
  function libraryRow(){ return { name:'Library', side:'>', act:function(){ push('lib', null, 'Library'); top().sel = 1; render(); } }; }
  function shown(o){ var m = /^(.*) \((\d+)\)$/.exec(o.textContent.trim()); return { name:m ? m[1] : o.textContent.trim(), n:m ? m[2] : '' }; }   // "Name (12)"
  // A row of the Library's own buttons, one of them active, as a choice
  function buttons(name, list){
    var b = [].slice.call(list); if (!b.length) return null;
    var l = b.map(function(x){ return x.textContent.replace(/ order$| \(.*$/, '').trim(); }), i = b.findIndex(function(x){ return x.classList.contains('active'); });
    return choice(name, l, l[Math.max(0, i)], function(v){ b[l.indexOf(v)].click(); libTop(); });
  }
  // A switch or a list of the app's own settings, used through its own control: null where this phone does not have it.
  function sw(name, id){ var c = $(id); return c ? onoff(name, c.checked, function(){ c.click(); }) : null; }
  function pick(name, id, short){
    var s = $(id); if (!s || !s.options || !s.options.length) return null;
    var o = [].slice.call(s.options), l = o.map(function(x){ return short && short[x.value] || x.textContent.trim(); });
    return choice(name, l, l[Math.max(0, s.selectedIndex)], function(v){ s.value = o[l.indexOf(v)].value; s.dispatchEvent(new Event('change', { bubbles:true })); });
  }
  function dial(name, k){ return { name:name, side:DIALS[k].fmt(DIALS[k].get()), act:function(){ push('dial', k, name); } }; }

  function screenRows(){ return [dial('Resolution', 'screen'), dial('Frame rate', 'fps'), choice('Screen color', Object.keys(SCREENS), screenName(), function(v){ P.scr = v; save(); dress(); }), dial('Case color', 'body')]; }

  // ---------- numbers set with the wheel ----------
  var DIALS = {
    speed:{ lo:0.25, hi:4, step:0.05, fmt:function(v){ return (+v).toFixed(2) + 'x'; }, note:'Prev and next still change songs', get:function(){ return +$('speed-slider').value; }, set:function(v){ slide($('speed-slider'), v); } },
    pitch:{ lo:-12, hi:12, step:1, fmt:function(v){ return (v > 0 ? '+' : '') + v; }, note:'Half steps', get:function(){ return +$('pitch-slider').value; }, set:function(v){ slide($('pitch-slider'), v); } },
    boost:{ lo:100, hi:300, step:10, fmt:function(v){ return v + '%'; }, note:'Louder than the phone', get:function(){ return +$('master-boost-slider').value; }, set:function(v){ slide($('master-boost-slider'), v); } },
    sleep:{ lo:0, hi:120, step:5, fmt:function(v){ return v ? v + 'm' : 'Off'; }, note:'Then the music stops', get:function(){ if (sleepPick !== null) return sleepPick; var s = A.w.sleep(); return s.mode === 'duration' ? Math.ceil(s.ms / 60000) : 0; }, set:function(v){ sleepPick = v; } },
    latency:{ lo:-500, hi:1000, step:10, fmt:function(v){ return v + 'ms'; }, note:'Lines sound up with video', get:function(){ return A.tune.latency(); }, set:function(v){ A.tune.latency(v); } },
    subsize:{ lo:50, hi:250, step:10, fmt:function(v){ return v + '%'; }, note:'Shown on videos', get:function(){ return +$('sub-scale').value; }, set:function(v){ slide($('sub-scale'), v); } },
    body:{ lo:0, hi:CASES.length - 1, step:1, fmt:function(v){ return (CASES[v] || CASES[0])[0]; }, note:'Scroll to try them on', get:function(){ return P.body; }, set:function(v){ if (v !== P.body){ P.body = v; save(); dress(); } } },
    screen:{ lo:0, hi:GENS.length, step:1, get:function(){ var n = GENS.length; if (P.full) return n; for (var i = n - 1; i > 0 && GENS[i][1] > P.px; i--); return i; }, set:function(v){ if (v >= GENS.length){ P.full = true; save(); } else setGen(GENS[v]); },
      fmt:function(v){ return v >= GENS.length ? 'Full res' : GENS[v][0] + ' ' + GENS[v][1]; }, get note(){ return P.full ? 'Video just as it is' : 'For covers and videos'; } },
    fps:{ lo:0, hi:RATES.length - 1, step:1, fmt:function(v){ return RATES[v] ? RATES[v] + ' fps' : 'Full'; }, get note(){ return P.fps ? 'Frames a second' : 'As many as the video has'; }, get:function(){ var i = RATES.indexOf(P.fps); return i < 0 ? 6 : i; }, set:function(v){ P.fps = RATES[v]; save(); } },
    fade:{ lo:1, hi:12, step:1, fmt:function(v){ return v + 's'; }, note:'Songs blend together', get:function(){ return +($('xf-secs') || {}).value || 5; }, set:function(v){ slide($('xf-secs'), v); } }
  };
  function turnDial(d){ var D = DIALS[top().arg], v = D.get(), n = Math.round(v / D.step) + d; if (d > 0 && Math.round(v / D.step) * D.step > v + 1e-6) n--; if (d < 0 && Math.round(v / D.step) * D.step < v - 1e-6) n++; D.set(lim(Math.round(n * D.step * 100) / 100, D.lo, D.hi)); }

  // ---------- bars set with the wheel ----------
  function eqIn(){ return [].slice.call(document.querySelectorAll('#eq-bands input[type=range]')); }
  var MIX = {
    eq:{ lo:-12, hi:12, names:['31', '60', '170', '350', '500', '1K', '3.5K', '6K', '10K', '16K'], full:function(i){ return this.names[i] + ' Hz'; }, fmt:function(v){ return (v > 0 ? '+' : '') + Math.round(v * 10) / 10 + ' dB'; },
      get:function(){ return eqIn().slice(0, 10).map(function(x){ return +x.value; }); }, set:function(i, v){ slide(eqIn()[i], v); } },
    fx:{ lo:0, hi:20, names:['Bass', 'Rev', 'Filt', 'Dist', 'Crush', 'Echo', 'Trem'], keys:['bass', 'reverb', 'filter', 'distortion', 'bitcrush', 'echo', 'tremolo'], full:function(i){ return ['Bass boost', 'Reverb', 'Filter', 'Distortion', 'Bitcrush', 'Echo', 'Tremolo'][i]; }, fmt:function(v){ return v * 5 + '%'; },
      get:function(){ return this.keys.map(function(k){ return Math.round(Math.abs(A.tune.effect(k)) * 20); }); }, set:function(i, v){ A.tune.effect(this.keys[i], v / 20); } }
  };

  // ---------- lyrics ----------
  var lyrKey = '', lyrNow = { rows:[], timed:false };
  function lyr(){
    // (asked at every drawing: get() opens every song's lyrics, so only for another song or after a change)
    var t = song(), L = window.__ppLyrics, k = t && L ? t.dbId + '|' + L.version() : ''; if (k === lyrKey) return lyrNow; lyrKey = k;
    var raw = k ? L.get(t.dbId) : ''; if (raw && typeof raw !== 'string') raw = raw.lrc || raw.text || '';
    var timed = [], plain = [];
    String(raw || '').split(/\r?\n/).forEach(function(l){
      var at = [], m, re = /\[(\d+):(\d+(?:[.:]\d+)?)\]/g; while ((m = re.exec(l))) at.push(+m[1] * 60 + parseFloat(m[2].replace(':', '.')));
      var txt = l.replace(/\[[^\]]*\]/g, '').replace(/<\d+:[^>]*>/g, '').trim();
      if (at.length) at.forEach(function(s){ if (txt) timed.push({ t:s, s:txt }); }); else if (txt) plain.push({ s:txt });
    });
    timed.sort(function(a, b){ return a.t - b.t; });
    return (lyrNow = timed.length ? { rows:timed, timed:true } : { rows:plain, timed:false });
  }
  function long(s){ return String(s || '').replace(/[\u1100-\uffff]/g, 'xx').length; }   // (Japanese, Chinese and Korean letters are twice as wide)
  // Words without times, on Now playing: they move along with the song, or from where a finger left them.
  function wordsAt(){ var e = top(), n = lyr().rows.length, m = time(); if (e.lyOf === lyrKey) return e.ly; return m.d ? lim(Math.floor(m.t / m.d * n - 1.5), 0, Math.max(0, n - 3)) : 0; }
  // The lyrics on Now playing: the line being sung with the ones round it, or a few lines of words without times
  function words(){
    var L = lyr(), r = L.rows, at, cut = function(x){ return '<div class="pod-cut">' + (x ? esc(x.s) : '&nbsp;') + '</div>'; };
    if (!L.timed) return '<div class="pod-ly" data-tap="words"><div>' + r.slice(at = wordsAt(), at + 4).map(function(x){ return '<div>' + esc(x.s) + '</div>'; }).join('') + '</div></div>';
    at = line(); var on = time().t + 0.15 >= r[0].t, n = long(r[at].s), k = wide ? 2 : 1, c = n > r[at].s.length ? (n > 46 * k ? 'j s' : n > 18 * k ? 'j' : '') : n > 78 ? 's' : n > (wide ? 44 : 26) ? 'm' : '';
    return '<div class="pod-ly">' + cut(r[at - 1]) + '<div class="pod-sung' + (on ? ' pod-on' : '') + '"><span class="' + c + '">' + esc(r[at].s) + '</span></div>' + cut(r[at + 1]) + '</div>';
  }
  function line(){ var L = lyr(), s = time().t + 0.15, i = 0; if (!L.timed) return lim(top().sel, 0, L.rows.length - 1); while (i + 1 < L.rows.length && L.rows[i + 1].t <= s) i++; return i; }

  // ---------- search ----------
  function hits(){ var q = query.trim().toLowerCase(); if (!q) return []; return kept('q' + q, function(){ var o = []; T().forEach(function(t, i){ if (!t.stem && (t.title + ' ' + (t.artist || '') + ' ' + (t.album || '')).toLowerCase().indexOf(q) >= 0) o.push(i); }); var starts = function(i){ return T()[i].title.toLowerCase().indexOf(q) === 0 ? 0 : 1; }; return o.sort(function(a, b){ return starts(a) - starts(b); }); }); }
  var typer = null;
  function type(){
    if (!typer){ typer = document.createElement('input'); typer.id = 'pp-pod-type'; typer.setAttribute('aria-label', 'Search'); typer.autocomplete = 'off'; el.appendChild(typer);
      typer.addEventListener('input', function(){ query = typer.value.slice(0, ASK[top().arg] ? 200 : 40); render(); });
      typer.addEventListener('keydown', function(e){ e.stopPropagation(); if (e.key === 'Enter' && !asked()) typer.blur(); });
      typer.addEventListener('blur', function(){ setTimeout(place, 300); }); }
    typer.value = query; typer.focus({ preventScroll:true });
  }

  // ---------- the lists ----------
  var LISTS = {
    main:function(){ return [updateRow(), song() ? { name:'Now playing', side:'>', act:toSong } : null, go('Home', 'home'), libraryRow(), go('Music', 'music'), go('Videos', 'videos'), go('Search', 'letters'), go('Sound', 'sound')].concat(EXT.rows ? EXT.rows() : [], [go('Add music', 'add'), go('Settings', 'settings'),
      { name:'Shuffle songs', side:'', act:function(){ var q = all('audio').slice(); if (!q.length) return say('No songs yet'); for (var i = q.length - 1; i > 0; i--){ var r = Math.floor(Math.random() * (i + 1)), x = q[i]; q[i] = q[r]; q[r] = x; } start(q[0], q, true); } }]); },
    home:function(){ return (song() ? [{ name:'Continue', side:clock(time().t), act:toSong }] : []).concat([go('Recently played', 'recent'), go('Recently added', 'newest'), go('Most played', 'most'), go('Liked songs', 'pl', likedId() || '-')]); },
    recent:function(){ var at = {}; T().forEach(function(t, i){ at[t.dbId] = i; }); return songs((H.history ? H.history() : []).map(function(h){ return at[h.id]; }).filter(function(i){ return i != null; })); },
    newest:function(){ var t = T(); return songs(kept('new', function(){ return t.map(function(x, i){ return i; }).filter(function(i){ return !t[i].stem; }).sort(function(a, b){ return added(t[b]) - added(t[a]) || b - a; }).slice(0, 100); })); },
    most:function(){ var p = plays(), t = T(), l = t.map(function(x, i){ return i; }).filter(function(i){ return count(p[t[i].dbId]) > 0; }).sort(function(a, b){ return count(p[t[b].dbId]) - count(p[t[a].dbId]); }).slice(0, 50); return songs(l, function(x){ return String(count(p[x.dbId])); }); },
    music:function(){ return [go('Playlists', 'playlists'), go('Artists', 'by', 'artist'), go('Albums', 'by', 'album'), go('Songs', 'songs'), go('Genres', 'by', 'genre'), go('Folders', 'by', 'folder')]; },
    songs:function(){ return songs(all('audio')); },
    // The app's own Library: its list, order and filters, or its albums, artists, genres or folders. a: the group that is open
    lib:function(a){
      if (!T().length) return [];
      var L = lib(a), l = L.groups ? L.groups.map(function(g){ return go(g.name, 'lib', g.key); }) : songs(L.list, L.sort === 'duration' ? function(t){ return t.duration ? clock(t.duration) : ''; } : null, L.queue);
      return a != null ? l : [go('Sort and filter', 'libset')].concat(l.length ? l : [{ name:'Nothing here', side:'', act:function(){} }]);
    },
    libset:function(){
      var s = $('playlist-view-select'), row = $('browse-row'), q = $('track-search'), at = s && s.options[s.selectedIndex], l = [];
      if (at && s.options.length > 1) l.push(go('Show', 'libview', null, shown(at).name.slice(0, 14)));
      l.push(buttons('Browse by', row && row.classList.contains('active') ? row.querySelectorAll('[data-browse]') : []), buttons('Sort by', document.querySelectorAll('#sort-dropdown [data-sort]:not([data-sort="manual"])')));
      if (q && q.value.trim()) l.push({ name:'Clear search', side:q.value.trim().slice(0, 14), act:function(){ q.value = ''; q.dispatchEvent(new Event('input', { bubbles:true })); libTop(); } });
      return l;
    },
    libview:function(){ var s = $('playlist-view-select'); return [].map.call(s.options, function(o, i){ var v = shown(o); return { name:v.name, side:i === s.selectedIndex ? 'On' : v.n, act:function(){ s.value = o.value; s.dispatchEvent(new Event('change', { bubbles:true })); libTop(); } }; }); },
    videos:function(){ return songs(all('video'), function(t){ return t.duration ? clock(t.duration) : ''; }); },
    playlists:function(){ return A.playlists().filter(function(p){ return !p.libOnly; }).map(function(p){ return go(p.name, 'pl', p.id); }); },
    pl:function(a){ return songs(ofList(a)); },
    by:function(a){ return groups(a).map(function(g){ return go(g.name, 'group', a + '\n' + g.name); }); },
    group:function(a){ var i = a.indexOf('\n'), g = groups(a.slice(0, i)).find(function(x){ return x.name === a.slice(i + 1); }); return songs(g ? g.list : []); },
    queue:function(){
      var q = window.__ppQueue && window.__ppQueue.state(200), t = T(); if (!q || !song()) return [];
      return [{ name:song().title, side:'Playing', song:cur(), act:toSong }].concat(q.up.map(function(u, k){ var i = u && u.i != null ? u.i : u, x = t[i] || {}; return { name:x.title || '', side:x.duration ? clock(x.duration) : '', song:i, act:function(){ window.__ppQueue.jumpAt(k); top().sel = 0; top().off = 0; } }; }));
    },
    options:function(){
      var x = T()[target]; if (!x) return []; var here = target === cur(), l = [
        { name:'Like', side:A.liked(x) ? 'Liked' : '', act:function(){ A.like(target); forget(); } },
        { name:'Play next', side:'', act:function(){ if (here) return say('It is playing now'); window.__ppQueue.add([target], true); say('Plays next'); } },
        { name:'Add to queue', side:'', act:function(){ window.__ppQueue.add([target], false); say('Added to the queue'); } }];
      if (here) l.push(go('Lyrics', 'lyrics'));
      l.push(go('Queue', 'queue'), go('Add to playlist', 'addto'), go('Song info', 'info'));
      l = l.concat(screenRows());
      if (x.kind === 'video') l.push(choice('Picture shape', ['Fit', 'Fill'], P.fit, function(v){ P.fit = v; save(); }), mine('Subtitles', 'subs'), dial('Latency', 'latency'));
      if (EXT.more) l = l.concat(EXT.more(x, here));
      return l.concat([shuffleRow(), repeatRow(), go('Sound', 'sound')], here ? [go('A-B loop', 'loop'), go('Visualizer', 'viz')] : []);
    },
    addto:function(){ return A.playlists().filter(function(p){ return !p.libOnly && !p.stemOf; }).map(function(p){ var x = T()[target], on = x && (x.playlistIds || []).indexOf(p.id) >= 0; return { name:p.name, side:on ? 'Added' : '', act:function(){ if (!x) return; if (on) A.removeFromPlaylist(x.dbId, p.id); else A.addToPlaylist(x.dbId, p.id); A.commitPlaylists(); forget(); say((on ? 'Taken out of ' : 'Added to ') + p.name); } }; })
      .concat([{ name:'New playlist', side:'+', act:function(){ var x = T()[target], n = 1, has = function(s){ return A.playlists().some(function(p){ return p.name === s; }); }; while (has('Pod list ' + n)) n++; var p = A.createPlaylist('Pod list ' + n); if (x && p) A.addToPlaylist(x.dbId, p.id); A.commitPlaylists(); forget(); say('Added to Pod list ' + n); } }]); },
    info:function(){ var x = T()[target] || {}, p = count(plays()[x.dbId]), r = function(n, v){ return v ? { name:n, side:String(v).slice(0, 22), act:function(){ say(String(v)); } } : null; };
      return [r('Title', x.title), r('Artist', x.artist), r('Album', x.album), r('Length', x.duration ? clock(x.duration) : target === cur() ? clock(time().d) : ''), r('Plays', p), r('Type', (x.ext || String(x.fileName || '').split('.').pop() || '').toUpperCase()), r('Picture', x.height ? x.width + ' x ' + x.height : ''), r('Genre', x.genre), r('Year', x.year), r('Folder', A.trackFolder ? A.trackFolder(x) : '')]; },
    loop:function(){ return [{ name:'Start here', side:text('ab-a-time'), act:function(){ click('ab-set-a'); } }, { name:'End here', side:text('ab-b-time'), act:function(){ click('ab-set-b'); } }, { name:'Clear the loop', side:'', act:function(){ click('ab-clear'); } }]; },
    sound:function(){ var s = [go('Equalizer', 'mix', 'eq'), go('EQ presets', 'presets'), go('DJ effects', 'mix', 'fx'), dial('Volume boost', 'boost'), dial('Speed', 'speed'), dial('Pitch', 'pitch'), go('Visualizer', 'viz')]; return s; },
    presets:function(){ return [].slice.call(document.querySelectorAll('#eq-preset-row [data-eq-preset]')).filter(function(b){ return !/^\ud83d\udd12/.test(b.textContent.trim()); }).map(function(b){ return { name:b.textContent.trim(), side:b.classList.contains('active') ? 'On' : '', act:function(){ b.click(); } }; }); },
    add:function(){ return [{ name:'Files', side:'', act:function(){ click('add-files-btn'); } }, { name:'Folder', side:'', act:function(){ click('add-folder-btn'); } }].concat(window.PPNative && PPNative.enabled ? [{ name:'Scan this phone', side:'', act:function(){ click('add-device-btn'); } }] : [], A.found().length ? [go('New on this phone', 'found', null, String(A.found().length))] : []); },
    found:function(){ var f = A.found(); return (f.length ? [{ name:'Add them all', side:String(f.length), act:function(){ A.takeFound(f.slice()); say('Added'); back(); } }] : []).concat(f.map(function(x){ return { name:x.title || x.name, side:x.kind === 'video' ? 'Video' : 'Add', act:function(){ A.takeFound([x]); say('Added'); } }; })); },
    settings:function(){ return [].concat(screenRows(), go('Wheel, controls', 'wheel'), go('Playback, audio', 'playback'), go('Video, subtitles', 'picture'), go('Library settings', 'library'), go('Privacy', 'privacy'), go('Features', 'features'), go('Updates, about', 'about'), go('Leave PressPod', 'note', 'leave')); },
    wheel:function(){ return [choice('Wheel speed', ['Slow', 'Normal', 'Fast'], P.speed, function(v){ P.speed = v; save(); }), mine('Wheel clicks', 'clicks'), mine('Vibrate', 'vib'), choice('Hold center for', ['Options', 'Seek', 'Screen'], P.hold, function(v){ P.hold = v; save(); }), choice('Wheel side', ['Right', 'Left'], P.side, function(v){ P.side = v; save(); place(); }), mine('Touch screen', 'touch')]; },
    playback:function(){ var x = $('xf-mode'); return [shuffleRow(), repeatRow(), pick('Between songs', 'xf-mode'), x && x.value === 'crossfade' ? dial('Crossfade', 'fade') : null, sw('Keep my place', 'remember-position-toggle'), sw('Even loudness', 'rg-toggle'), sw('Hi-res output', 'hires-toggle'), sw('Upconvert 16-bit', 'up16-toggle'), sw('USB DAC direct', 'bitperfect-toggle'), pick('Audio decoder', 'adec-select')]; },
    picture:function(){ return [choice('Picture shape', ['Fit', 'Fill'], P.fit, function(v){ P.fit = v; save(); }), mine('Subtitles', 'subs'), dial('Latency', 'latency'), sw('Lossless latency', 'lossless-latency-toggle'), pick('Video decoder', 'vdec-select')]; },
    library:function(){ return [{ name:'Songs', side:String(all('audio').length), act:function(){ push('songs', null, 'Songs'); } }, { name:'Videos', side:String(all('video').length), act:function(){ push('videos', null, 'Videos'); } }, sw('Look for files', 'auto-scan-toggle'), sw('Sharper covers', 'art-sharp-toggle'), go('Add music', 'add')]; },
    privacy:function(){ return [sw('Offline mode', 'privacy-offline'), sw('Lyrics lookup', 'privacy-lyrics'), sw('Song lookup', 'privacy-songinfo'), sw('Online games', 'privacy-play'), sw('Update checks', 'privacy-update')]; },
    features:function(){ var M = window.PPModules; return M ? M.list.filter(function(m){ return m.id !== 'pod' && m.id !== 'podai'; }).map(function(m){ return onoff(m.name, M.isOn(m.id), function(v){ M.set(m.id, v); }); }) : []; },
    // The app's own updater: it knows which file is for this phone, and Android's browser downloads it
    updates:function(){
      var U = window.PPUpdate, u = U && U.state(); if (!u) return [];
      return [u.found ? { name:'Download', side:u.found, act:function(){ U.get(); say('Your browser downloads it. Open the file to install'); } } : null,
        { name:u.busy ? 'Checking' : 'Check now', side:u.busy ? '...' : '', act:function(){ if (u.busy) return; asks = true; U.check(); if (!U.state().busy) heard(); } },
        { name:'This version', side:u.now || 'Local', act:function(){ say(u.now ? 'Press Play ' + u.now : 'A local build'); } }, sw('Check by itself', 'update-check-toggle')];
    },
    about:function(){ return [window.PPUpdate ? go('Updates', 'updates', null, PPUpdate.state().found ? 'New' : '>') : null,
      { name:'Credits', side:'>', act:function(){ push('text', [], 'Credits'); var at = top(); fetch('CREDITS.txt').then(function(r){ return r.text(); }).then(function(s){ at.arg = wrap(s); render(); }).catch(function(){ back(); say('Could not open the credits'); }); } }]; }
  };
  function text(id){ var e = $(id); return e ? e.textContent.trim() : ''; }
  var asks = false;
  function updateRow(){ var U = window.PPUpdate, f = U && U.state().found; return f ? { name:'New version', side:f, act:function(){ push('updates', null, 'Updates'); } } : null; }
  function heard(){ if (asks && P.on && window.PPUpdate) say(PPUpdate.state().msg); asks = false; }
  window.addEventListener('ppupdate', function(){ heard(); render(); });
  function shuffleRow(){ var on = !!(window.__ppQueue && window.__ppQueue.state(1).shuffle); return onoff('Shuffle', on, function(){ click('shuffle-btn'); }); }
  function repeatRow(){ var r = window.__ppQueue ? window.__ppQueue.state(1).repeat : 0, s = ['Off', 'All', 'One', 'Play once'][r] || 'Off'; return { name:'Repeat', side:s, act:function(){ click('repeat-btn'); } }; }
  function wrap(s, n){ n = n || 38; var o = []; s.split(/\r?\n/).forEach(function(l){ l = l.replace(/([=#*-])\1{5,}/g, ''); while (l.length > n){ var c = l.lastIndexOf(' ', n); if (c < 12) c = n; o.push(l.slice(0, c)); l = l.slice(c).trim(); } if (l || o[o.length - 1]) o.push(l); }); return o; }
  var EMPTY = { queue:'Nothing is queued', recent:'Nothing played yet', videos:'No videos yet', songs:'No songs yet', playlists:'No playlists yet' };
  var NOTES = {
    leave:['Leave PressPod?', 'Press Play goes back to its normal look. The music keeps going.', 'Leave', function(){ off(); }],
    nolyrics:['No lyrics yet', 'Press Play can look for them online.', 'Look for them', function(){
      if (!song() || !window.ppLyFind) return back();
      var id = song().dbId; back(); say('Looking');
      window.ppLyFind().then(function(r){ if (!P.on || !song() || song().dbId !== id) return; if (r.ok && lyr().rows.length && /^(options|now|video)$/.test(top().id)) push('lyrics'); say(r.msg); }, function(){ say('That did not work'); });
    }]
  };
  var NAMES = { main:'PressPod', now:'Now playing', letters:'Search', mix:'Sound', options:'Song' };

  // Rows are made again at every drawing, so what they show is always the app's own state. Long lists of songs are cheap
  // (one object a song) and only the rows on screen become HTML.
  var rowsAt = null, rowsKey = '';
  function rows(){
    var e = top(), k = e.id === 'lib' ? 'lib\n' + (e.arg == null ? '' : 'k' + e.arg) + '\n' + A.libraryVersion() + sig() : e.id === 'songs' || e.id === 'videos' || e.id === 'group' || e.id === 'by' ? e.id + '\n' + e.arg + sig() : '';
    if (k && k === rowsKey) return rowsAt;
    rowsAt = (LISTS[e.id] ? LISTS[e.id](e.arg) : []).filter(Boolean); rowsKey = k;
    // (New version and Now playing come and go on top of the main menu: what was picked there stays picked)
    if (e.id === 'main'){ var n = rowsAt.findIndex(function(x){ return x.name === 'Home'; }); if (e.first != null) e.sel = Math.max(0, e.sel + n - e.first); e.first = n; }
    return rowsAt;
  }
  function fits(){ return wide ? 8 : 6; }
  function first(len){ var e = top(), n = fits(), o = e.off == null ? e.sel - n + 1 : lim(e.off, e.sel - n + 1, e.sel); return Math.max(0, Math.min(len - n, o)); }
  function put(sel, off){ var e = top(); e.sel = sel; e.off = off; }

  // ---------- what the wheel and the buttons do ----------
  function volume(d){ A.tune.vol(lim(Math.round(A.tune.vol()) + d * 4, 0, 100)); mode = 'vol'; osd = true; calm(); }
  function turn(d){
    var v = view(), e = top(); clack();
    if (XV[v]) XV[v].turn(d, e);
    else if (v === 'now' || v === 'video' || v === 'viz'){
      if (mode === 'seek'){ var m = time(); A.w.seek(lim(m.t + d * Math.max(4, m.d / 100), 0, Math.max(0, m.d - 1))); osd = true; calm(); mode = 'seek'; } else volume(d);
    } else if (v === 'mix'){ var M = MIX[e.arg], l = M.get(); if (l.length) M.set(band, lim(l[band] + d, M.lo, M.hi)); }
    else if (v === 'dial') turnDial(d);
    else if (v === 'text') e.sel = lim(e.sel + d, 0, Math.max(0, e.arg.length - textFits()));
    else if (v === 'lyrics'){ var L = lyr(), n = lim(line() + d, 0, L.rows.length - 1); if (L.timed) A.w.seek(L.rows[n].t + 0.01); else e.sel = n; }
    else if (v === 'letters') letter = (letter + d + ABC.length) % ABC.length;
    else if (v === 'list'){ var len = rows().length; if (len) put(lim(e.sel + d, 0, len - 1), first(len)); }
    render();
  }
  function textFits(){ return wide ? 9 : 7; }
  function press(){
    var v = view(), e = top();
    if (XV[v]) XV[v].press(e);
    else if (v === 'list'){ var it = rows()[e.sel]; if (it) it.act(); }
    else if (v === 'mix') skip(1);
    else if (v === 'dial' || v === 'text' || v === 'lyrics' || v === 'viz') back();
    else if (v === 'letters') query = (query + (query && !/ $/.test(query) ? ABC[letter].toLowerCase() : ABC[letter])).slice(0, ASK[e.arg] ? 200 : 40);
    else if (v === 'note'){ var N = NOTES[e.arg]; if (N) N[3](); }
    else if (v === 'video'){ clearTimeout(calmT); if (osd && mode !== 'seek'){ mode = 'seek'; calm(); } else { osd = !osd; mode = 'time'; } }
    else if (mode !== 'seek'){ mode = 'seek'; calm(); }
    else if (song() && song().kind === 'video') push('video');
    else mode = 'time';
    render();
  }
  function skip(d){
    var v = view();
    if (XV[v] && XV[v].skip) XV[v].skip(d, top());
    else if (v === 'mix'){ var n = MIX[top().arg].names.length; band = (band + d + n) % n; }
    else if (v === 'letters') query = d < 0 ? query.slice(0, -1) : (query + ' ').slice(0, ASK[top().arg] ? 200 : 40);
    else if (song()){
      if (d < 0 && time().t > 3) A.w.seek(0); else click(d < 0 ? 'prev-btn' : 'next-btn');
      setTimeout(moved, 60);
    }
    render();
  }
  function asked(){ var e = top(), q = query.trim(); if (view() !== 'letters' || !ASK[e.arg]) return false; if (!q) say('Write something first'); else { query = ''; if (typer){ typer.value = ''; typer.blur(); } stack.pop(); ASK[e.arg](q); render(); } return true; }
  function play(){
    if (asked() || (EXT.play && EXT.play())) return;
    if (view() === 'letters'){ var h = hits(); if (h.length) start(h[0], h); else say('Nothing found'); return; }
    if (song()) click('play-btn'); else { var a = all('audio'); if (a.length) start(a[0], a); else say('No songs yet'); }
    setTimeout(render, 60);
  }
  function hold(){
    var v = view(); if (XV[v] && XV[v].hold) return XV[v].hold(); var it = v === 'list' ? rows()[top().sel] : null, i = it ? it.song : v === 'now' || v === 'video' || v === 'lyrics' || v === 'viz' ? cur() : -1;
    if (i == null || i < 0 || top().id === 'options') return false;
    if (P.hold === 'Screen' && v !== 'list'){ var i = GENS.indexOf(gen()); setGen(GENS[(i + 1) % GENS.length]); say(screenIs()); return true; }
    if (P.hold === 'Seek' && v !== 'list'){ mode = 'seek'; osd = true; calm(); render(); return true; }
    target = i; push('options', null, T()[i].title); return true;
  }

  // ---------- drawing the screen ----------
  var el = null, scr = null, lcd = null, whl = null, zoom = 1, batt = { level:1, charging:false };
  function bar(p, h){ return '<div class="pod-pb"' + (h ? ' style="height:' + h + 'px"' : '') + '><i style="width:' + lim(p || 0, 0, 100).toFixed(1) + '%"></i></div>'; }
  function on(b){ return b ? ' pod-on' : ''; }
  function html(){
    var v = view(), e = top(), t = song(), m = time(), o = '', picture = v === 'video' || v === 'viz', vol = mode === 'vol', seek = mode === 'seek';
    // the bar and both times step together, once a second (a short song's bar a few times more, so it does not jump)
    var d = m.d || (t && t.duration) || 0, at = seek ? m.t : Math.floor(m.t * steps(d)) / steps(d), left2 = Math.max(0, Math.round(d) - Math.floor(m.t)), pct = vol ? A.tune.vol() : d ? at / d * 100 : 0;
    if (!picture && !(EXT.bare && EXT.bare(wide))){
      var b = Math.ceil(batt.level * 3), title = e.id === 'lyrics' && t ? t.title : e.name || NAMES[e.id] || ''; if (EXT.title) title = EXT.title(title);
      o += '<div class="pod-bar" data-tap="top"><svg width="18" height="18" viewBox="0 0 9 9" fill="currentColor" shape-rendering="crispEdges" aria-hidden="true"><path d="' + (playing() ? 'M1 0h2v1h2v1h2v1h1v3H7v1H5v1H3v1H1z' : 'M1 0h3v9H1zM5 0h3v9H5z') + '"></path></svg><span>' + esc(title) + '</span>' + (EXT.tag ? EXT.tag() : '') +
        '<svg width="28" height="16" viewBox="0 0 14 8" fill="currentColor" role="img" aria-label="Battery ' + Math.round(batt.level * 100) + '%" shape-rendering="crispEdges"><path d="M0 0h12v8H0zM1 1v6h10V1zM12 2h2v4h-2z" fill-rule="evenodd"></path><path d="' + ['', 'M2 2h2v4H2z', 'M2 2h2v4H2zM5 2h2v4H5z', 'M2 2h2v4H2zM5 2h2v4H5zM8 2h2v4H8z'][b] + '"></path></svg></div>';
    }
    if (v === 'list'){
      var l = rows(), n = fits(); e.sel = lim(e.sel, 0, Math.max(0, l.length - 1)); var f = first(l.length);
      o += '<div class="pod-list">' + l.slice(f, f + n).map(function(r, i){ i += f; return '<div class="pod-row' + on(i === e.sel) + '" data-tap="row:' + i + '"' + (l.length > n ? ' style="margin-right:14px"' : '') + '><span class="pod-cut">' + esc(r.name) + '</span><span>' + esc(r.side) + '</span></div>'; }).join('') +
        (l.length ? '' : '<div class="pod-row"><span>' + (EMPTY[e.id] || 'Nothing here yet') + '</span><span></span></div>') +
        (l.length > n ? '<div class="pod-sb"><i style="top:' + (f / l.length * 100).toFixed(2) + '%;height:' + Math.max(6, n / l.length * 100).toFixed(2) + '%"></i></div>' : '') + '</div>';
    } else if (v === 'now'){
      // With lyrics on the upright screen the cover is smaller, the title keeps to one line and the queue line moves between the times.
      var left = t ? waiting() : -1, ly = !!lyr().rows.length, less = ly && !wide, S = less ? 72 : 116, cw = P.full ? S * 3.5 : Math.round(S / 2 * P.px / 160), film = t && t.kind === 'video' ? 'Has video' : '';
      left = left > 0 ? left + ' more in the queue' : left ? '' : 'Last in the queue';
      o += '<div class="pod-col" style="padding:10px 12px 12px">' + (less ? '' : '<div class="pod-2" style="font-size:22px;line-height:1"><span>' + left + '</span><span>' + film + '</span></div>') +
        '<div style="display:flex;gap:14px;align-items:center"><canvas class="pod-cov' + (P.full ? '' : ' pod-px') + '" style="width:' + S + 'px;height:' + S + 'px" data-tap="cover" data-pic="cover" width="' + cw + '" height="' + cw + '" role="img" aria-label="Album cover"></canvas>' +
        '<div style="display:flex;flex-direction:column;gap:' + (less ? '1px;font-size:21px;line-height:1' : '4px;font-size:23px;line-height:1.1') + ';overflow:hidden"><span ' + (less ? 'class="pod-cut" style="font-size:27px"' : 'style="font-size:29px;line-height:1.05;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere"') + '>' + esc(t ? t.title : 'Nothing playing') + '</span><span class="pod-cut">' + esc(t ? t.artist : '') + '</span><span class="pod-cut">' + esc(t ? t.album : '') + '</span></div></div>' + (ly ? words() : '') +
        '<div data-tap="bar">' + bar(pct) + '<div class="pod-2" style="margin-top:4px;font-size:24px;line-height:1"><span>' + (vol ? 'Volume' : clock(m.t)) + '</span><span' + (seek || !less ? '' : ' style="font-size:20px;line-height:24px"') + '>' + (seek ? 'Seek' : less && !vol ? film || left : '') + '</span><span>' + (vol ? A.tune.vol() : '-' + clock(left2)) + '</span></div></div></div>';
    } else if (picture){
      var big = v === 'video' && P.full, W = wide ? 192 : 160, k = big ? pics() : v === 'video' ? P.px / 160 : 1, show = v === 'viz' ? mode !== 'time' : osd, sub = v === 'video' && P.subs ? subs() : '';
      o += '<canvas class="pod-pic' + (big ? '' : ' pod-px') + '" data-tap="picture" data-pic="' + v + '" width="' + Math.round(W * k) + '" height="' + Math.round(128 * k) + '" role="img" aria-label="' + (v === 'viz' ? 'Bars moving to the music' : 'Video') + '"></canvas>' +
        (sub ? '<div class="pod-sub' + (show ? ' up' : '') + (sub.length > 90 ? ' long' : '') + '">' + esc(sub) + '</div>' : '') +
        (show ? '<div class="pod-osd" data-tap="bar"><div class="pod-2"><span class="pod-cut">' + esc(vol ? 'Volume' : seek ? 'Seek' : t ? t.title : '') + '</span><span style="flex:none">' + (vol ? A.tune.vol() : clock(m.t) + ' / ' + clock(d)) + '</span></div>' + bar(pct, 12) + '</div>' : '');
    } else if (v === 'mix'){
      var M = MIX[e.arg], g = M.get(), z = (0 - M.lo) / (M.hi - M.lo) * 100;
      o += '<div class="pod-col" style="padding:10px 8px 8px"><div style="display:flex">' + g.map(function(x, i){ var p = (x - M.lo) / (M.hi - M.lo) * 100; return '<div data-tap="band:' + i + '" style="flex:1 1 0;display:flex;flex-direction:column;align-items:center;gap:5px"><div class="pod-eq"><i style="bottom:' + (Math.min(z, p) - (M.lo && !x ? 1.5 : 0)).toFixed(1) + '%;height:' + Math.max(Math.abs(p - z), M.lo ? 3 : 0).toFixed(1) + '%"></i></div><span class="' + on(i === band).trim() + '" style="padding:2px 3px;font-size:19px;line-height:17px;white-space:nowrap">' + M.names[i] + '</span></div>'; }).join('') + '</div>' +
        '<div class="pod-2" style="padding:0 4px;font-size:25px;line-height:1.1"><span>' + M.full(band) + '</span><span>' + M.fmt(g[band] || 0) + '</span></div><div style="padding:0 4px;font-size:20px;line-height:1.1">Center moves to the next one</div></div>';
    } else if (v === 'dial'){
      var D = DIALS[e.arg], x = D.get();
      o += '<div class="pod-col" style="padding:12px 14px;text-align:center;font-size:25px;line-height:1"><div>' + D.note + '</div><div style="font-size:' + (/^(screen|body|fps)$/.test(e.arg) ? 60 : 92) + 'px;line-height:74px">' + D.fmt(x) + '</div>' + bar((x - D.lo) / (D.hi - D.lo) * 100) + '<div data-tap="go" style="font-size:24px">Center: done</div></div>';
    } else if (v === 'lyrics'){
      var L = lyr(), at = line();
      o += '<div class="pod-col" style="justify-content:center;text-align:center">' + [-2, -1, 0, 1, 2].map(function(i){ return '<div class="pod-line' + on(!i) + '" data-tap="line:' + i + '" style="height:46px;display:flex;align-items:center;justify-content:center;padding:0 8px;font-size:' + (((L.rows[at + i] || {}).s || '').length > 34 ? 20 : 25) + 'px;line-height:1;overflow:hidden">' + esc((L.rows[at + i] || {}).s) + '</div>'; }).join('') + '</div>';
    } else if (v === 'letters'){
      var ask = ASK[e.arg], h = ask ? [] : hits();
      o += '<div class="pod-col" style="justify-content:flex-start"><div data-tap="type" class="pod-2" style="flex:none;margin:8px 10px 6px;height:34px;align-items:center;border:2px solid var(--pi);padding:0 8px;font-size:27px"><span style="white-space:pre;overflow:hidden">' + esc(query.slice(-24)) + '_</span><span style="font-size:22px">' + (query && !ask ? h.length : '') + '</span></div>' +
        '<div style="flex:none;height:44px;display:flex;border-top:2px solid var(--pi);border-bottom:2px solid var(--pi)">' + [-4, -3, -2, -1, 0, 1, 2, 3, 4].map(function(i){ return '<div data-tap="letter:' + i + '" class="' + on(!i).trim() + '" style="flex:1 1 0;display:flex;align-items:center;justify-content:center;font-size:' + (i ? 25 : 38) + 'px">' + ABC[(letter + i + ABC.length) % ABC.length] + '</div>'; }).join('') + '</div>' +
        h.slice(0, wide ? 5 : 3).map(function(i, k){ var x = T()[i]; return '<div data-tap="hit:' + k + '" class="pod-2" style="flex:none;height:32px;padding:0 10px;align-items:center;font-size:25px"><span class="pod-cut">' + esc(x.title) + '</span><span class="pod-cut" style="font-size:20px;max-width:45%;flex:none">' + esc(x.artist) + '</span></div>'; }).join('') +
        '<div style="margin-top:auto;padding:0 10px 7px;font-size:19px;line-height:1.1">' + (ask ? 'Center adds, back deletes, play sends. Tap the box to type' : 'Center adds, back deletes, play opens') + '</div></div>';
    } else if (v === 'note'){
      var N = NOTES[e.arg];
      o += '<div class="pod-col" style="padding:14px;gap:8px"><div style="font-size:30px;line-height:1.05">' + N[0] + '</div><div style="font-size:23px;line-height:1.2">' + N[1] + '</div><div data-tap="go" class="pod-on" style="padding:7px 10px;font-size:25px">' + N[2] + '</div></div>';
    } else if (v === 'text') o += '<div style="flex:1 1 0;padding:8px 12px">' + (e.arg.length ? e.arg : ['Opening']).slice(e.sel, e.sel + textFits()).map(function(x){ return '<div style="height:32px;font-size:20px;line-height:32px;white-space:nowrap">' + (esc(x) || '&nbsp;') + '</div>'; }).join('') + '</div>';
    if (XV[v]) o += XV[v].html(e);
    if (msg) o += '<div class="pod-say" role="status">' + esc(msg) + '</div>';
    return o;
  }
  // how many songs are still to come: counted again only when the queue or the song changes
  var waitN = 0, waitKey = '';
  function waiting(){ var Q = window.__ppQueue; if (!Q) return -1; var k = [Q.version ? Q.version() : Date.now(), cur(), sig()].join('|') + JSON.stringify([Q.state(1).shuffle, Q.state(1).repeat]); if (k !== waitKey){ waitKey = k; waitN = Q.state(99999).up.length; } return waitN; }
  function subs(){ var s = $('subtitle-text'); return s && s.classList.contains('on') ? s.textContent.trim() : ''; }   // (its text stays after a line has ended)
  function pics(){ return Math.max(1, Math.min(8, (wide ? 546 : 352) * zoom * (window.devicePixelRatio || 1) / (wide ? 192 : 160))); }
  function patch(a, b){
    var x = a.firstChild, y = b.firstChild, n;
    while (y){
      n = y.nextSibling;
      if (!x) a.appendChild(y);
      else {
        var nx = x.nextSibling;
        if (x.nodeName !== y.nodeName || (x.dataset && x.dataset.pic !== y.dataset.pic)) a.replaceChild(y, x);
        else if (x.nodeType === 3){ if (x.data !== y.data) x.data = y.data; }
        else {
          var i, at = x.attributes; for (i = at.length - 1; i >= 0; i--) if (!y.hasAttribute(at[i].name)) x.removeAttribute(at[i].name);
          at = y.attributes; for (i = 0; i < at.length; i++) if (x.getAttribute(at[i].name) !== at[i].value) x.setAttribute(at[i].name, at[i].value);
          patch(x, y);
        }
        x = nx;
      }
      y = n;
    }
    while (x){ n = x.nextSibling; a.removeChild(x); x = n; }
  }
  // What the app does by itself (time, the queue, a sleep timer) is looked at once a second, right as the second changes, and
  // more often only where words follow the sound. Play, pause, a seek and a new song say so themselves (build).
  function steps(d){ return d > 0 ? lim(Math.ceil(84 / d), 1, 4) : 1; }
  var paceT = 0, paceAt = 0;
  function pace(){
    if (!P.on || document.hidden){ clearTimeout(paceT); paceT = 0; return; }
    var v = view(), w = 1000, n = performance.now();
    if (playing()){
      if (v === 'video' && P.subs) w = 250;
      else if (v !== 'viz'){ var m = time(), k = v === 'now' || v === 'video' ? steps(m.d) : 1, r = Math.max(0.1, (A.media && A.media().playbackRate) || 1); w = (1 - m.t * k % 1) / k;
        if ((v === 'now' || v === 'lyrics') && lyr().timed){ var x = lyr().rows.find(function(l){ return l.t - 0.15 > m.t; }); if (x) w = Math.min(w, x.t - 0.15 - m.t); }   // (line() is that much early)
        w = lim(w / r * 1000 + 15, 60, 1000); }
    }
    if (XV[v] && XV[v].pace) w = XV[v].pace();
    if (paceT && paceAt <= n + w && paceAt > n) return;
    clearTimeout(paceT); paceAt = n + w; paceT = setTimeout(function(){ paceT = 0; if (EXT.tick) EXT.tick(); moved(); }, w);
  }
  var lastHtml = '', tpl = document.createElement('template');
  function render(){
    if (!P.on || !el || document.hidden) return;
    if (laid !== lay()) return place();   // (a game opened or closed, or its buttons were moved)
    whl.classList.toggle('quiet', laid.length === 1 && !!(XV[view()] && XV[view()].live && XV[view()].live()));
    pace();
    var h = html(); if (h !== lastHtml){ lastHtml = h; tpl.innerHTML = h; patch(lcd, tpl.content); }
    var c = lcd.querySelector('canvas'), k = c ? c.dataset.pic : '';
    if (k === 'cover') cover(c); else if (k) film(k === 'video' && !c._any ? unpark(c) : c);
  }

  // ---------- pictures ----------
  var BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  function dither(c, w, h, col){
    var pal = screen().pal; if (!pal && col === 'All') return;
    var im; try { im = c.getImageData(0, 0, w, h); } catch(e){ return; }   // (a picture from the web that may not be read stays as it is)
    var d = im.data, hi = col === '65K', r = hi ? 31 : 7, q = hi ? 63 : 7;
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++){
      var i = (y * w + x) * 4, b = (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
      if (pal){ var l = (d[i] * 0.35 + d[i + 1] * 0.5 + d[i + 2] * 0.15) / 255 * 3, p = pal[Math.min(3, Math.floor(l + b))]; d[i] = p[0]; d[i + 1] = p[1]; d[i + 2] = p[2]; }
      else { d[i] = Math.min(r, Math.floor(d[i] / 255 * r + b)) * 255 / r; d[i + 1] = Math.min(q, Math.floor(d[i + 1] / 255 * q + b)) * 255 / q; d[i + 2] = Math.min(r, Math.floor(d[i + 2] / 255 * r + b)) * 255 / r; }
    }
    c.putImageData(im, 0, 0);
  }
  var pic = { src:null, img:null };
  function art(){
    var t = song(), s = null; try { s = t && window.__ppThumbSrc ? window.__ppThumbSrc(t) : null; } catch(e){}
    if (!s && t) s = t.artUrl || null;
    if (s !== pic.src){ var im = pic.img = s ? new Image() : null; pic.src = s; if (im){ im.onload = function(){ im._ok = 1; render(); }; im.src = s; } }
    return pic.img && pic.img._ok ? pic.img : null;
  }
  // The part of a picture that is the cover: a square from its middle, without see-through edges and without bars round it
  // (the app cuts those away everywhere else too). Looked at once, small.
  function middle(im){
    if (im._cut) return im._cut;
    var W = im.naturalWidth, H2 = im.naturalHeight, r = { x:0, y:0, w:W, h:H2 };
    try {
      var k = 96 / Math.max(W, H2), w = Math.max(8, Math.round(W * k)), h = Math.max(8, Math.round(H2 * k)), n = document.createElement('canvas'), g = n.getContext('2d', { willReadFrequently:true });
      n.width = w; n.height = h; g.drawImage(im, 0, 0, w, h);
      var d = g.getImageData(0, 0, w, h).data, x0 = w, y0 = h, x1 = -1, y1 = -1, x, y;
      for (y = 0; y < h; y++) for (x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 127){ x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      if (x1 - x0 > 7 && y1 - y0 > 7){
        var bw = x1 - x0 + 1, bh = y1 - y0 + 1, b = window.PPThumbs && PPThumbs.bars(g.getImageData(x0, y0, bw, bh).data, bw, bh) || { x:0, y:0, w:1, h:1 };
        r = { x:(x0 + b.x * bw) / w * W, y:(y0 + b.y * bh) / h * H2, w:b.w * bw / w * W, h:b.h * bh / h * H2 };
      }
    } catch(e){}   // (a picture from the web that may not be read)
    var s = Math.min(r.w, r.h), in1 = r.w < W || r.h < H2 ? s * 0.02 : 0;   // a cut is only as sharp as the small copy: none of the edge comes along
    return (im._cut = { x:r.x + (r.w - s + in1) / 2, y:r.y + (r.h - s + in1) / 2, s:s - in1 });
  }
  function cover(c){
    var im = art(), w = c.width, k = [pic.src, !!im, w, screenName(), P.full || depth()].join('|'); if (c._k === k) return; c._k = k;
    var g = c.getContext('2d', { willReadFrequently:true }); g.imageSmoothingQuality = 'high';
    // the paper first: where a picture is see-through, what was drawn before it (the note) would show
    if (im){ var m = middle(im); g.fillStyle = screen().pal && !P.full ? '#fff' : screen().v.pl; g.fillRect(0, 0, w, w); g.drawImage(im, m.x, m.y, m.s, m.s, 0, 0, w, w); }
    else { var u = w / 58; g.fillStyle = '#d5d8d2'; g.fillRect(0, 0, w, w); g.fillStyle = '#20302f'; [[20, 14, 4, 26], [38, 10, 4, 26], [20, 12, 22, 6], [12, 36, 12, 8], [30, 32, 12, 8]].forEach(function(r){ g.fillRect(r[0] * u, r[1] * u, r[2] * u, r[3] * u); }); }
    if (!P.full) dither(g, w, w, depth());
  }
  // One loop draws whatever moves on the screen, and while the picture stands still it rests (film.rest) until wake().
  var run = 0;
  function film(c){
    var k = c.dataset.pic + c.width;
    if (film.c === c && film.k === k){ if (c.dataset.pic === 'video') again(c); return; }
    if (film.c !== c) park(film.c);
    film.c = c; film.k = k; film.rest = 0; film.until = performance.now() + 1500; film.look = look(c); loop(++run);
  }
  // A video's canvas is kept with its last picture while other screens are open, so coming back shows that at once.
  var kept1 = null, keptOf = null, boxT = 0;
  function park(c){ if (!c || c === kept1) return; if (P.on && c.dataset.pic === 'video' && c._gl && c._any && c._of === song()){ drop(kept1); kept1 = c; keptOf = c._of; } else drop(c); }
  function unpark(c){
    var k = kept1; if (!k || c === k) return c; if (keptOf !== song() || !k._gl || k._gl.isContextLost()){ kept1 = null; drop(k); return c; }
    kept1 = null; k.width = c.width; k.height = c.height; k.className = c.className; c.replaceWith(k); paint(k); return k;
  }
  function live(c, id){ return id === run && P.on && c.isConnected; }
  function wake(ms){ film.until = Math.max(film.until || 0, performance.now() + ms); if (film.rest && film.rest === run && film.c){ film.rest = 0; loop(run); } }
  function native(){ var N = window.PPNative; return !!(N && N.videoActive && N.videoActive()); }
  // How long until the next frame is due (0: draw now), at the chosen frame rate
  var due = 0;
  function wait(){
    if (!P.fps) return 0;
    var n = performance.now(), step = 1000 / P.fps; if (due - n > step) due = n;
    if (n < due - 5) return due - n;
    due = Math.max(due + step, n + step / 2); return 0;
  }
  // Android's own video player draws behind this layer, only as large as the copy made of it needs (sendRect in
  // native-bridge.js asks for this width; 0 while no video is on the screen)
  function copyW(){ return P.full ? 720 : lim(film.c ? film.c.width : P.px, 320, 960); }
  // Closing that box and opening it again is a moment without a picture, so it stays a while after its screen was left.
  function want(){
    if (!P.on || !native()) return (boxT = 0); var n = performance.now(), here = top().id === 'video';
    if (here) boxT = n; else if (!boxT || n - boxT > 120000) return 0;
    return here || !rectWas ? Math.min(1440, copyW() * 2) : rectWas;
  }
  var rectWas = 0;
  function rect(){ var w = want(); if (w !== rectWas){ rectWas = w; if (window.PPNative && PPNative.scheduleRect) PPNative.scheduleRect(); if (w) wake(1500); } }
  function loop(id){
    var c = film.c; if (!live(c, id)){ if (id === run){ park(c); film.c = null; } return; }
    var kind = c.dataset.pic;
    if (document.hidden){ film.rest = id; return; }
    if (kind === 'viz'){ if (viz(c) || playing()) setTimeout(loop, 66, id); else film.rest = id; return; }
    if (!playing() && c._any && performance.now() > film.until){ film.rest = id; return; }   // a paused picture is drawn once
    if (native()){
      rect(); var ms = wait(); if (ms){ setTimeout(loop, ms, id); return; }
      PPNative.snapshot({ w:copyW() }).then(createImageBitmap).then(function(b){ if (live(c, id)) draw(c, b, b.width, b.height, true); b.close(); film.miss = 0; if (playing()) loop(id); else setTimeout(loop, 200, id); }, function(){ film.miss = (film.miss || 0) + 1; if (film.miss > 8 && c._of !== song()) still(c); setTimeout(loop, 300, id); });
      return;
    }
    var v = $('video-el'); if (!v || v.paused || !wait()) frame(c);
    if (!v || v.paused) return void setTimeout(loop, 100, id);
    // At a set number of frames a second the clock is enough. Asking the video for its next frame (rVFC) makes Chrome run
    // the page at the full rate of the screen until it comes, so that is only for as many frames as the video has.
    if (P.fps || !v.requestVideoFrameCallback) return void setTimeout(loop, P.fps ? Math.max(4, due - performance.now()) : 33, id);
    var t = 0, done = false, next = function(){ if (!done){ done = true; clearTimeout(t); loop(id); } };
    v.requestVideoFrameCallback(next); t = setTimeout(next, 250);
  }
  function frame(c){
    if (native()) return;
    var v = $('video-el'), dl = document.body.classList.contains('video-delay-active') ? $('video-delay-canvas') : null, s = dl && dl.width > 1 ? dl : v;
    var w = s === v ? v && v.videoWidth : s.width, h = s === v ? v && v.videoHeight : s.height;
    if (w && h && (s !== v || v.readyState >= 2)) draw(c, s, w, h); else if (!c._any) still(c);
  }
  function still(c){ var im = art(); if (im) draw(c, im, im.naturalWidth, im.naturalHeight); }
  // What a picture is drawn with: when that changes, the one that is there is drawn again
  function look(c){ return [c.width, c.height, P.fit, P.full || depth(), screenName()].join('|'); }
  function again(c){ var k = look(c); if (k === film.look) return; film.look = k; if (c._gl && c._any) paint(c); else wake(300); }
  function draw(c, s, sw, sh, crop){
    var g = chip(c); if (g === false) return;
    // Android's copy is of its whole box: leave out the black round the picture
    var sx = 0, sy = 0, tw = sw, th = sh;
    if (crop){ var a = $('video-el'), r = a && a.videoWidth ? a.videoWidth / a.videoHeight : 0; if (r){ if (sw / sh > r * 1.02){ var nw = sh * r; sx = (sw - nw) / 2; sw = nw; } else if (sw / sh < r / 1.02){ var nh = sw / r; sy = (sh - nh) / 2; sh = nh; } } }
    if (g){
      try { g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, s); } catch(e){ return noChip(c); }   // (a video from the web that may not be read)
      c._src = [sx, sy, sw, sh, tw, th]; c._any = 1; c._of = song(); paint(c); return;
    }
    var W = c.width, H2 = c.height, x = c.getContext('2d', { willReadFrequently:true }), p = fitted(sw, sh, W, H2);
    x.fillStyle = '#000'; x.fillRect(0, 0, W, H2); x.imageSmoothingQuality = 'medium';
    try { x.drawImage(s, sx, sy, sw, sh, p[0], p[1], p[2], p[3]); } catch(e){ return; }
    c._any = 1; if (!P.full) dither(x, W, H2, depth());
  }
  function fitted(sw, sh, W, H2){ var fill = P.fit === 'Fill' && sw > sh, k = (fill ? Math.max : Math.min)(W / sw, H2 / sh), w = Math.round(sw * k), h = Math.round(sh * k); return [Math.round((W - w) / 2), Math.round((H2 - h) / 2), w, h]; }
  // The graphics chip draws the video: it makes it small (the middle of a few spots for each dot) and gives it the same
  // shades, in the same pattern, as dither(). On the processor each frame first had to be fetched back from the chip whole.
  var VSH = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.0,1.0);}';
  var FSH = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n' +
    'uniform sampler2D t;uniform vec4 D;uniform vec4 S;uniform float H;uniform vec2 N;uniform vec4 Q;uniform vec3 P[4];' +
    'float two(vec2 a){return 2.0*a.x+3.0*a.y-4.0*a.x*a.y;}' +                                          // the 4 x 4 pattern of BAYER
    'void main(){vec2 q=vec2(gl_FragCoord.x,H-gl_FragCoord.y),u=(q-D.xy)/D.zw;vec3 c=vec3(0.0);' +
    'if(u.x>0.0&&u.y>0.0&&u.x<1.0&&u.y<1.0){vec2 k=S.zw/D.zw,o=S.xy+u*S.zw-k*0.5;' +
      'for(int y=0;y<8;y++){if(float(y)>=N.y)break;for(int x=0;x<8;x++){if(float(x)>=N.x)break;c+=texture2D(t,o+k*(vec2(float(x),float(y))+0.5)/N).rgb;}}c/=N.x*N.y;}' +
    'vec2 g=floor(q),a=mod(g,2.0),b=floor(mod(g,4.0)/2.0);float e=(4.0*two(a)+two(b)+0.5)/16.0;' +
    'if(Q.x>1.5){float l=floor(dot(c,vec3(0.35,0.5,0.15))*3.0+e);c=l<0.5?P[0]:l<1.5?P[1]:l<2.5?P[2]:P[3];}' +
    'else if(Q.x>0.5){c=min(Q.yzw,floor(c*Q.yzw+e))/Q.yzw;}' +
    'gl_FragColor=vec4(c,1.0);}';
  var chipOff = false, lost = 0;
  function chip(c){   // the canvas's WebGL, null: draw it the plain way, false: not now
    if (c._gl) return c._gl.isContextLost() ? false : c._gl;
    if (chipOff || c._flat) return null;
    var g = null; try { g = c.getContext('webgl', { alpha:false, antialias:false, depth:false, stencil:false, powerPreference:'low-power' }); } catch(e){}
    if (!g){ chipOff = true; return null; }
    try {
      var pr = g.createProgram(), add = function(type, src){ var s = g.createShader(type); g.shaderSource(s, src); g.compileShader(s); if (!g.getShaderParameter(s, g.COMPILE_STATUS)) throw new Error('pod shader: ' + g.getShaderInfoLog(s)); g.attachShader(pr, s); };
      add(g.VERTEX_SHADER, VSH); add(g.FRAGMENT_SHADER, FSH); g.linkProgram(pr); if (!g.getProgramParameter(pr, g.LINK_STATUS)) throw new Error('pod program: ' + g.getProgramInfoLog(pr));
      g.useProgram(pr); c._u = {}; ['D', 'S', 'H', 'N', 'Q', 'P'].forEach(function(n){ c._u[n] = g.getUniformLocation(pr, n); });
      g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW);
      var at = g.getAttribLocation(pr, 'p'); g.enableVertexAttribArray(at); g.vertexAttribPointer(at, 2, g.FLOAT, false, 0, 0);
      g.bindTexture(g.TEXTURE_2D, g.createTexture());
      [[g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE], [g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR]].forEach(function(x){ g.texParameteri(g.TEXTURE_2D, x[0], x[1]); });
    } catch(e){ return noChip(c); }
    // the chip's memory can be taken back while the app is away: a new canvas then, and after a few times the plain way
    c.addEventListener('webglcontextlost', function(){ if (!c.isConnected || film.c !== c) return; if (++lost > 3) chipOff = true; anew(c); });
    return (c._gl = g);
  }
  function noChip(c){ chipOff = true; anew(c); return false; }
  function anew(c){ c.remove(); lastHtml = ''; setTimeout(render, 0); }
  function drop(c){ if (c && c._gl){ var x = c._gl.getExtension('WEBGL_lose_context'), g = c._gl; c._gl = null; c._flat = 1; if (x && !g.isContextLost()) x.loseContext(); } }
  function paint(c){
    var g = c._gl, u = c._u, s = c._src, W = c.width, H2 = c.height, p = fitted(s[2], s[3], W, H2), pal = P.full ? null : screen().pal, d = P.full ? 'All' : depth();
    var n = function(a, b){ return lim(Math.ceil(a / b / 3), 1, 8); }, q = pal ? [2, 0, 0, 0] : d === 'All' ? [0, 1, 1, 1] : d === '65K' ? [1, 31, 63, 31] : [1, 7, 7, 7];
    g.viewport(0, 0, W, H2); g.uniform4f(u.D, p[0], p[1], p[2], p[3]); g.uniform4f(u.S, s[0] / s[4], s[1] / s[5], s[2] / s[4], s[3] / s[5]); g.uniform1f(u.H, H2);
    g.uniform2f(u.N, n(s[2], p[2]), n(s[3], p[3])); g.uniform4f(u.Q, q[0], q[1], q[2], q[3]);
    var f = new Float32Array(12); if (pal) pal.forEach(function(x, i){ for (var k = 0; k < 3; k++) f[i * 3 + k] = x[k] / 255; }); g.uniform3fv(u.P, f);
    g.drawArrays(g.TRIANGLES, 0, 3);
  }
  // The visualizer: all its bars lit, the empty screen and the peaks' color are each made once in the screen's shades, and
  // only a column that changed is copied from them. True while something still moves.
  var peaks = [], vz = null;
  function vizArt(w, h){
    var k = [w, h, screenName()].join('|'); if (vz && vz.k === k) return vz;
    var make = function(paper, bars){ var x = document.createElement('canvas'); x.width = w; x.height = h; var g = x.getContext('2d', { willReadFrequently:true }); g.fillStyle = paper; g.fillRect(0, 0, w, h);
      if (bars) for (var i = 0; i * 8 + 8 <= w; i++) for (var j = 0; h - 6 - j * 5 > 0; j++){ g.fillStyle = j > 15 ? '#d2452d' : j > 9 ? '#e88a2a' : '#1c4a7c'; g.fillRect(i * 8 + 1, h - 6 - j * 5, 6, 4); }
      dither(g, w, h, '512'); return x; };
    return (vz = { k:k, none:make('#fff'), lit:make('#fff', 1), peak:make('#101418') });
  }
  function viz(c){
    var w = c.width, h = c.height, g = c.getContext('2d'), n = Math.floor(w / 8), b = null, on = playing(), A2 = vizArt(w, h), moves = false;
    if (c._art !== A2){ c._art = A2; c._cols = []; g.imageSmoothingEnabled = false; g.drawImage(A2.none, 0, 0); }
    if (on){ window.__ppVizWant = performance.now(); try { b = window.__ppVizLevels().bands; } catch(e){} }
    for (var i = 0; i < n; i++){
      var v = b && b.length ? b[Math.floor(i / n * b.length * 0.85)] || 0 : 0, y = on ? Math.round((h - 12) * lim(v, 0, 1) / 5) : 0;
      peaks[i] = Math.max(y, (peaks[i] || 0) - 0.35); if (peaks[i] > 0) moves = true;
      var p = Math.round(peaks[i]), k = y * 100 + p; if (c._cols[i] === k) continue; c._cols[i] = k;
      var x = i * 8, line = y ? h - 6 - (y - 1) * 5 : h;
      if (line > 0) g.drawImage(A2.none, x, 0, 8, line, x, 0, 8, line);
      if (y) g.drawImage(A2.lit, x, line, 8, h - line, x, line, 8, h - line);
      var t = h - 6 - p * 5; if (t >= 0) g.drawImage(A2.peak, x + 1, t, 6, 2, x + 1, t, 6, 2);
    }
    return moves;
  }
  // The song changed, or the screen did: a song has no video screen, and Android's player is only open behind it.
  function moved(){
    var t = song(); if (kept1 && keptOf !== t){ drop(kept1); kept1 = null; }
    if (top().id === 'video' && t && t.kind !== 'video'){ top().id = 'now'; mode = 'time'; osd = true; }
    rect();
    render();
  }

  // ---------- touching the screen: rows move one by one under the finger, as with the wheel ----------
  var tp = null, tapT = 0, hit = null;   // hit: the finger a game took as it came down
  function touch(e){
    if (!P.touch || tp) return;
    if (XV[view()] && XV[view()].at && XV[view()].at(e)) return;
    if (XV[view()] && XV[view()].down && XV[view()].down()) return void (hit = e.pointerId);
    var n = e.target.closest ? e.target.closest('[data-tap]') : null, t = n ? n.dataset.tap.split(':') : [''];
    tp = { p:e.pointerId, x:e.clientX, y:e.clientY, what:t[0], i:+t[1], bar:t[0] === 'bar' ? n.getBoundingClientRect() : null, done:0, moved:false, at:top(), off:view() === 'list' ? first(rows().length) : 0 };
    try { scr.setPointerCapture(e.pointerId); } catch(x){}
    if (tp.what === 'band'){ band = tp.i; render(); }
    if (tp.bar) jump(e);
  }
  function jump(e){ var d = time().d; if (!d) return; A.w.seek(lim((e.clientX - tp.bar.left) / tp.bar.width, 0, 1) * Math.max(0, d - 1)); mode = 'time'; osd = true; calm(); render(); }
  function drag(e){
    var t = tp; if (!t || t.p !== e.pointerId || t.at !== top()) return;
    var dx = (e.clientX - t.x) / zoom, dy = (e.clientY - t.y) / zoom, v = view();
    if (!t.moved){ if (Math.hypot(dx, dy) < 10) return; t.moved = true; }
    if (t.bar) return jump(e);
    var M = v === 'mix' ? MIX[t.at.arg] : null, size = XV[v] ? XV[v].size || 0 : t.what === 'words' ? 24 : v === 'list' ? 40 : v === 'text' ? 32 : v === 'lyrics' ? 46 : v === 'letters' ? 38 : M ? 138 / (M.hi - M.lo) : v === 'dial' ? (/^(screen|body|fps)$/.test(t.at.arg) ? 40 : 16) : 0;
    if (!size || (M && t.what !== 'band')) return;
    var n = Math.trunc((v === 'letters' ? -dx : -dy) / size), d = n - t.done; if (!d) return; t.done = n;
    if (M){ var g = M.get(); M.set(band, lim(g[band] + d, M.lo, M.hi)); clack(); return render(); }
    if (t.what === 'words'){ var at = lim(wordsAt() + d, 0, Math.max(0, lyr().rows.length - 3)); t.at.ly = at; t.at.lyOf = lyrKey; return render(); }
    if (v !== 'list') return turn(d);
    var len = rows().length, fit = fits(); if (len <= fit) return;
    var was = first(len), off = lim(t.off + n, 0, len - fit); if (off === was) return;
    clack(); put(lim(t.at.sel, off, off + fit - 1), off); render();
  }
  function lift(e){
    if (hit !== null && e.pointerId === hit){ hit = null; if (XV[view()] && XV[view()].up) XV[view()].up(); return; }
    var t = tp; if (!t || t.p !== e.pointerId) return; tp = null;
    if (e.type === 'pointercancel' || t.moved || t.at !== top()) return;
    var then = function(){ clearTimeout(tapT); tapT = setTimeout(function(){ if (P.on && top() === t.at) press(); }, 90); };
    if (t.what === 'row'){ put(t.i, t.off); render(); buzz(6); then(); }
    else if (t.what === 'top'){ if (toSong()) buzz(6); }
    else if (t.what === 'go'){ buzz(6); press(); }
    else if (t.what === 'cover'){ if (song() && song().kind === 'video') push('video'); }
    else if (t.what === 'picture'){ if (view() === 'video'){ clearTimeout(calmT); osd = !osd; mode = 'time'; render(); } else press(); }
    else if (t.what === 'line'){ if (t.i && lyr().rows[line() + t.i]) turn(t.i); }
    else if (t.what === 'letter'){ letter = (letter + t.i + ABC.length) % ABC.length; render(); then(); }
    else if (t.what === 'hit'){ var h = hits(); if (h[t.i] != null) start(h[t.i], h); }
    else if (t.what === 'type') type();
    else if (t.what === 'x' && XV[view()]){ buzz(6); XV[view()].tap(t.i, t.at); render(); }
  }

  // ---------- the wheel ----------
  var W = null, STEP = { Fast:24, Normal:36, Slow:51.4 }, KEYS = 'trbl', sinkT = 0, easeT = 0;
  function angle(e, r){ return Math.atan2(e.clientY - r.top - r.height / 2, e.clientX - r.left - r.width / 2) * 180 / Math.PI; }
  function shade(k, how){   // how the rubber looks: a button pressed, or the thumb going round
    whl.querySelectorAll('.pod-dent[data-d]').forEach(function(n){ n.classList.toggle('on', how === 'on' && n.dataset.d === k); });
    whl.querySelectorAll('.pod-key').forEach(function(n){ n.classList.toggle('on', how === 'on' && n.dataset.k === k); n.classList.toggle('near', how === 'near' && n.dataset.k === k); });
    whl.querySelector('.pod-c').classList.toggle('on', how === 'on' && k === 'c');
    if (how !== 'near') whl.querySelector('.pod-follow').classList.remove('follow');
  }
  // In a game (XV.spin, down, up) every degree counts, and the center works as the finger comes down, also with a second finger.
  // There the thumb may also point (stick: where on the wheel it is), Play can be held (play, Big Blob only), and the center can be a button of its own under the wheel (apart).
  // While a round is on the wheel is only a wheel: of the four buttons MENU alone is one, with a short tap, whatever the thumb did before.
  // A press right after turning is made by a thumb that still moves, or by the other thumb before the first has left. So a finger that came
  // down on the center turns nothing until it leaves it, a short slide on a button that turned nothing is a press, and a new finger always counts.
  var second = null, holding = null, apart = false, laid = '';
  function unhold(){ holding = null; var V = XV[view()]; if (V && V.play) V.play(false); }
  function down(e){
    var r = whl.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5, far = Math.hypot(x, y), deg = Math.atan2(x, -y) * 180 / Math.PI, near = Math.round(deg / 90);
    var V = XV[view()], mid = apart ? !!(e.target.closest && e.target.closest('.pod-c')) : far < 0.17, spot = Math.abs(deg - near * 90) <= 30 ? KEYS[(near + 4) % 4] : '', live = !!(V && V.live && V.live());
    if (far > (laid.length === 1 ? 0.7 : 0.52) && !mid) return;
    try { whl.setPointerCapture(e.pointerId); } catch(x2){}
    if (W && mid){   // the other thumb on the center
      if (second !== null || W.aim === 'c') return; var c = whl.querySelector('.pod-c'); c.classList.add('on');
      if (V && V.down && V.down()) second = e.pointerId; else { if (!live){ clearTimeout(W.t); clearTimeout(sinkT); W.drag = true; W.sum = 0; } buzz(); press(); setTimeout(function(){ if (second === null) c.classList.remove('on'); }, 170); } return;
    }
    var isPlay = live && !mid && far > 0.17 && spot === 'b';
    if (W && !live && !W.hit) clearTimeout(W.t);   // the turn goes on with this finger
    else if (W && !W.hit){ if (isPlay && holding === null && V.play && V.play(true)){ holding = e.pointerId; shade('b', 'on'); } return; }
    if (W && W.hit) second = W.p;
    W = { p:e.pointerId, r:r, last:angle(e, r), sum:0, arc:0, turned:false, live:live, drag:false, held:false, since:Date.now(), aim:mid ? 'c' : far < 0.17 || live && spot !== 't' ? '' : spot };
    clearTimeout(easeT); clearTimeout(sinkT); if (second === null) shade('', '');
    var w = W; sinkT = setTimeout(function(){ if (W === w && !w.drag) shade(w.aim, 'on'); }, 50);
    if (live && !mid && V.stick && V.stick(w.last * Math.PI / 180)) w.stick = V;
    if (isPlay && holding === null && V.play && V.play(true)) holding = e.pointerId;
    if (w.aim === 'c' && V && V.down && V.down()){ w.hit = V; buzz(6); }
    else if ((w.aim === 'c' || w.aim === 't') && !w.stick) w.t = setTimeout(function(){ if (W === w && !w.drag && (w.aim === 't' ? toSong() : hold())){ w.held = true; buzz(14); shade('', ''); } }, 500);
  }
  function move(e){
    var w = W; if (!w || w.p !== e.pointerId || w.held || w.hit) return;
    var a = angle(e, w.r), d = a - w.last; if (d > 180) d -= 360; if (d < -180) d += 360; w.last = a; if (w.stick) w.stick.stick(a * Math.PI / 180);
    var out = Math.hypot(e.clientX - w.r.left - w.r.width / 2, e.clientY - w.r.top - w.r.height / 2) / w.r.width;
    if (w.aim === 'c' && !w.drag && out < 0.24) return;
    w.sum += d * Math.min(1, out / 0.34); w.arc += d;
    if (!w.drag && Math.abs(w.sum) > 9){ w.drag = true; if (holding === w.p) unhold(); clearTimeout(w.t); clearTimeout(sinkT); }
    if (!w.drag) return;
    var at = a + 90, q = Math.round(at / 90), G = XV[view()], on = !!(G && G.live && G.live()); if (second === null) shade(Math.abs(at - q * 90) <= 30 && (!on || q % 4 === 0) ? KEYS[(q + 4) % 4] : '', 'near');
    var f = whl.querySelector('.pod-follow'); f.style.transform = 'rotate(' + Math.round(at) + 'deg)'; f.classList.add('follow');
    var V = XV[view()]; if (V && V.spin && V.spin(w.sum)){ w.sum = 0; return; }
    var s = STEP[P.speed] || 36; while (Math.abs(w.sum) >= s){ var g = Math.sign(w.sum); w.sum -= g * s; w.turned = true; turn(g); }
  }
  function up(e){
    if (e.pointerId === second){ second = null; var V = XV[view()]; if (V && V.up) V.up(); whl.querySelector('.pod-c').classList.remove('on'); return; }
    if (e.pointerId === holding){ unhold(); if (!W || W.p !== e.pointerId) return shade('', ''); }
    var w = W; if (!w || w.p !== e.pointerId) return; W = null; clearTimeout(w.t); clearTimeout(sinkT);
    // a thumb that points is not a press, unless it was a short one
    if (w.stick){ w.stick.stick(null); if (Date.now() - w.since > 260) w.drag = true; }
    if (w.drag && !w.live && !w.turned && w.aim && Math.abs(w.arc) < 16 && Date.now() - w.since < 240) w.drag = false;
    if (w.hit && w.hit.up) w.hit.up();
    if (w.drag || w.held || e.type === 'pointercancel') return second === null && shade('', '');
    shade(w.aim, 'on'); easeT = setTimeout(function(){ shade('', ''); }, Math.max(0, 170 - (Date.now() - w.since)));
    if (w.aim && !w.hit){ buzz(); key(w.aim); }
  }
  function key(k){ var V = XV[view()]; if (k === 't') back(); else if (k !== 'c' && V && V.live && V.live()) return; else if (k === 'l') skip(-1); else if (k === 'r') skip(1); else if (k === 'b') play(); else press(); }

  // ---------- on the phone's screen ----------
  function build(){
    el = document.createElement('div'); el.id = 'pp-pod'; el.hidden = true; el.setAttribute('role', 'application'); el.setAttribute('aria-label', 'PressPod');
    var k = function(id, name, inner){ return '<button type="button" class="pod-key" data-k="' + id + '" aria-label="' + name + '"><span>' + inner + '</span></button>'; }, dent = function(id, deg){ return '<div class="pod-dent" data-d="' + id + '" style="transform:rotate(' + deg + 'deg)"></div>'; };
    el.innerHTML = '<div id="pod-scr"><div id="pod-lcd"></div></div><div id="pod-whl"><div class="pod-well"></div><div class="pod-rub"></div><div class="pod-grain"></div>' + dent('t', 0) + dent('r', 90) + dent('b', 180) + dent('l', 270) + '<div class="pod-dent pod-follow"></div>' +
      k('t', 'Menu, go back', 'MENU') + k('l', 'Previous', '<svg width="28" height="19" viewBox="0 0 28 19" aria-hidden="true"><path d="M3 3v12M15 3v12L6.500 9zM26 3v12L17.500 9z"/></svg>') + k('r', 'Next', '<svg width="28" height="19" viewBox="0 0 28 19" aria-hidden="true"><path d="M25 3v12M13 3v12L21.500 9zM2 3v12L10.500 9z"/></svg>') + k('b', 'Play or pause', '<svg width="30" height="19" viewBox="0 0 30 19" aria-hidden="true"><path d="M3 3v12L13 9zM20 3v12M27 3v12"/></svg>') +
      '<div class="pod-gap"></div><button type="button" class="pod-c" aria-label="Select. Arrow keys turn the wheel."><div class="pod-grain"></div></button></div>';
    document.body.appendChild(el); scr = $('pod-scr'); lcd = $('pod-lcd'); whl = $('pod-whl');
    scr.addEventListener('pointerdown', touch); scr.addEventListener('pointermove', drag); scr.addEventListener('pointerup', lift); scr.addEventListener('pointercancel', lift);
    whl.addEventListener('pointerdown', down); whl.addEventListener('pointermove', move); whl.addEventListener('pointerup', up); whl.addEventListener('pointercancel', up);
    // a screen reader or a keyboard presses the buttons without a finger on them
    whl.addEventListener('click', function(e){ if (e.detail) return; var b = e.target.closest('.pod-key, .pod-c'); if (b) key(b.dataset.k || 'c'); });
    el.addEventListener('wheel', function(e){ e.preventDefault(); turn(e.deltaY > 0 ? 1 : -1); }, { passive:false });
    el.addEventListener('contextmenu', function(e){ e.preventDefault(); });
    el.addEventListener('mousedown', function(e){ e.preventDefault(); });   // a tap's own mouse press would close the keyboard again
    window.addEventListener('resize', function(){ if (P.on && document.activeElement !== typer) place(); });
    document.addEventListener('visibilitychange', function(){ if (document.hidden) return clearTimeout(paceT), paceT = 0; if (P.on){ moved(); wake(600); } });
    // the app's player says when it plays, pauses, moves or takes another song
    var said = 0, hear = function(e){ if (!P.on) return; if (e.type !== 'ratechange' && e.type !== 'ended') wake(e.type === 'pause' ? 300 : 900); if (!said) said = setTimeout(function(){ said = 0; moved(); }, 0); };
    ['audio', 'video-el'].forEach(function(id){ var m = $(id); if (m) ['play', 'playing', 'pause', 'ended', 'seeked', 'loadedmetadata', 'loadeddata', 'ratechange'].forEach(function(n){ m.addEventListener(n, hear); }); });
    // what the app says in its own messages is said on the small screen
    var ts = $('toast-stack'); if (ts) new MutationObserver(function(l){ if (!P.on) return; l.forEach(function(m){ [].forEach.call(m.addedNodes, function(n){ if (n.nodeType === 1 && n.textContent.trim()) say(n.textContent.trim().slice(0, 90)); }); }); }).observe(ts, { childList:true });
    if (navigator.getBattery) navigator.getBattery().then(function(b){ batt = b; b.addEventListener('levelchange', render); }).catch(function(){});
  }
  // How a game wants the buttons (EXT.lay): upright '' or 'below' (the center as a button under the wheel); sideways a bigger screen, and
  // 'L' or 'R' (the wheel under that thumb, the center under the other, the screen between them) or 'in' (the center in the wheel).
  function lay(){ return EXT.lay ? EXT.lay(wide) : ''; }
  function place(){
    if (!el || !P.on) return;
    var cs = getComputedStyle(probe()), t = parseFloat(cs.paddingTop) || 0, r = parseFloat(cs.paddingRight) || 0, b = parseFloat(cs.paddingBottom) || 0, l = parseFloat(cs.paddingLeft) || 0;
    var w = innerWidth - l - r, h = innerHeight - t - b, up = Math.min(w / 412, h / 665), side = Math.min(w / 890, h / 405);
    wide = 558 * side > 364 * up; zoom = wide ? side : up; laid = lay();
    var S = wide ? [558, 372] : [364, 291], K = wide ? 276 : 320, s = scr.style, k = whl.style, x, y, kx, ky;
    if (wide){ var gap = (w - (S[0] + K) * zoom) / 3; gap = Math.min(gap, 60 * zoom); var x0 = (w - (S[0] + K) * zoom - gap) / 2; x = P.side === 'Left' ? x0 + K * zoom + gap : x0; kx = P.side === 'Left' ? x0 : x0 + S[0] * zoom + gap; y = (h - S[1] * zoom) / 2; ky = (h - K * zoom) / 2; }
    else { var free = h - 611 * zoom; x = (w - S[0] * zoom) / 2; kx = (w - K * zoom) / 2; y = Math.min(free * 0.16, 90 * zoom); ky = y + S[1] * zoom + (free - y) * 0.48; }
    if (wide && laid){   // a game, sideways
      S = [572, 400]; K = laid === 'in' ? 276 : 170; var B = laid === 'in' ? 0 : 104, room3 = Math.max(0, w - (S[0] + K + B) * zoom), g3 = Math.min(room3 / (B ? 4 : 3), 60 * zoom), x3 = (w - (S[0] + K + B) * zoom - g3 * (B ? 2 : 1)) / 2, first3 = laid === 'L' || laid === 'in' && P.side === 'Left';
      var lead3 = first3 ? K : B; x = lead3 ? x3 + lead3 * zoom + g3 : x3; kx = first3 ? x3 : x + S[0] * zoom + g3; y = (h - S[1] * zoom) / 2; ky = (h - K * zoom) / 2 + (B ? 10 * zoom : 0);
      if (B){ var bx3 = first3 ? x + S[0] * zoom + g3 : x3; bx3 = (bx3 - kx) / zoom; }
    }
    // the center as a button under the wheel (games, if chosen): the wheel gives up only as much as the button needs
    var q = zoom, cs2 = whl.querySelector('.pod-c').style; apart = !!laid && laid !== 'in'; whl.classList.toggle('apart', apart); whl.classList.toggle('split', wide && apart);
    if (wide && apart){ cs2.width = cs2.height = B + 'px'; cs2.left = bx3 + 'px'; cs2.top = (K - B) / 2 + 'px'; cs2.borderRadius = '50%'; }
    else if (apart){
      var bh = 62 * zoom, bw, gap2 = 10 * zoom, room, dd;
      room = h - S[1] * zoom - bh - 10 * zoom; dd = Math.min(K * zoom, room - 24 * zoom); gap2 = Math.max(8 * zoom, Math.min(26 * zoom, (room - dd) / 3)); q = dd / K; y = Math.min(y, gap2); kx = (w - dd) / 2; ky = y + S[1] * zoom + Math.max(gap2, (h - y - S[1] * zoom - dd - gap2 - bh - 10 * zoom) * 0.6); bw = 330 * zoom;
      cs2.width = bw / q + 'px'; cs2.height = bh / q + 'px'; cs2.left = (K - bw / q) / 2 + 'px'; cs2.top = K + gap2 / q + 'px'; cs2.borderRadius = bh / q / 2 + 'px';
    } else cs2.width = cs2.height = cs2.left = cs2.top = cs2.borderRadius = '';
    s.width = S[0] + 'px'; s.height = S[1] + 'px'; k.width = k.height = K + 'px';
    s.left = l + x + 'px'; s.top = t + y + 'px'; k.left = l + kx + 'px'; k.top = t + ky + 'px'; s.transform = 'scale(' + zoom + ')'; k.transform = 'scale(' + q + ')';
    render();
  }
  function probe(){ var p = $('pod-safe'); if (!p){ p = document.createElement('div'); p.id = 'pod-safe'; p.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)'; el.appendChild(p); } return p; }
  var themeWas = null;
  function dress(){
    var c = screen().v, v = Object.assign(shell(), { pl:c.pl, pi:c.pi, ps:c.ps }); Object.keys(v).forEach(function(k){ el.style.setProperty('--' + k, v[k]); });
    var m = document.querySelector('meta[name="theme-color"]'); if (m){ if (themeWas === null) themeWas = m.content; m.content = v.pb; }
    lastHtml = ''; lcd.querySelectorAll('canvas').forEach(function(c){ c._k = ''; }); render();
  }

  // ---------- going in and out ----------
  function covers(on){ ROOT.classList.toggle('pp-pod', on); try { window.dispatchEvent(new Event('pppodcover')); } catch(e){} }
  function begin(){
    if (!el) build();
    P.on = true; covers(true); el.hidden = false; stack = [{ id:'main', sel:updateRow() || song() ? 0 : 2 }]; mode = 'time'; msg = '';   // (on a new version or the song, else on Music)
    if (song() && playing()) stack.push({ id:song().kind === 'video' ? 'video' : 'now', sel:0 });
    if (window.PPNative && PPNative.scheduleRect) PPNative.scheduleRect();
    dress(); place();
  }
  function enter(){ if (P.on && el && !el.hidden) return; begin(); save(); }
  function off(){
    if (!P.on) return;
    P.on = false; save(); el.hidden = true; stack = [{ id:'main', sel:0 }]; if (EXT.tick) EXT.tick(); run++; rectWas = 0; boxT = 0; drop(film.c); drop(kept1); film.c = kept1 = null; clearTimeout(paceT); paceT = 0; lastHtml = ''; lcd.textContent = '';
    covers(false); window.dispatchEvent(new Event('pppod'));
    var m = document.querySelector('meta[name="theme-color"]'); if (m && themeWas !== null) m.content = themeWas; themeWas = null;
    if (window.PPNative && PPNative.scheduleRect) PPNative.scheduleRect();
  }
  // Something of the app's own is open over the Pod (a question, the file scan): Back and the keys are for that.
  function covered(){ return [[0.5, 0.5], [0.5, 0.15], [0.5, 0.88]].filter(function(q){ var n = document.elementFromPoint(innerWidth * q[0], innerHeight * q[1]); return n && !el.contains(n); }).length > 1; }
  function phoneBack(){ if (!P.on || !el || covered()) return null; if (typer && document.activeElement === typer){ typer.blur(); return true; } return back(); }
  // ---------- the keyboard: up and down turn the wheel, left and right are its skip buttons, Enter is the center (held: its long press),
  // Escape is MENU (held: to the song), Space plays. In a round the arrows turn all the time they are held, or point where the game has a thumb that points.
  var kd = {}, kv = 0, kr = 0, kt = 0, kHeld = '', kAim = false;
  function liveNow(){ var V = XV[view()]; return V && V.live && V.live() ? V : null; }
  function keysTurn(){
    if (kr) return; var t0 = performance.now(), V0 = liveNow(); kv = 90; if (V0 && !aimKeys(V0)) V0.spin(9 * way());
    (function f(){ var V = P.on && liveNow(), t = performance.now(), dt = Math.min(60, t - t0) / 1000, w = way(); t0 = t; if (!V || !Object.keys(kd).length){ kr = 0; if (kAim && V) V.stick(null); kAim = false; return; }
      kv = Math.min(420, kv + dt * 700); if (!aimKeys(V)) V.spin(kv * dt * w); kr = requestAnimationFrame(f); })();
  }
  function way(){ return lim((kd.ArrowRight || 0) + (kd.ArrowDown || 0) - (kd.ArrowLeft || 0) - (kd.ArrowUp || 0), -1, 1); }
  function aimKeys(V){ var x = (kd.ArrowRight || 0) - (kd.ArrowLeft || 0), y = (kd.ArrowDown || 0) - (kd.ArrowUp || 0); if (!V.stick || (!x && !y)) return kAim; kAim = V.stick(Math.atan2(y, x)); return kAim; }
  function keysOff(){ kd = {}; clearTimeout(kt); if (kHeld === 'c'){ var V = XV[view()]; if (V && V.up) V.up(); } kHeld = ''; }
  window.addEventListener('blur', keysOff);
  document.addEventListener('keyup', function(e){
    delete kd[e.key]; if (!kHeld || e.key !== { c:'Enter', f:' ', m:'Enter', t:'Escape', p:' ' }[kHeld]) return;
    var k = kHeld, V = XV[view()]; kHeld = ''; clearTimeout(kt); if (k === 'c' || k === 'f'){ if (V && V.up) V.up(); } else if (k === 'p'){ if (V && V.play) V.play(false); } else if (k === 'm') press(); else back();
  }, true);
  document.addEventListener('keydown', function(e){
    if (!P.on || !el || e.ctrlKey || e.metaKey || e.altKey || e.target === typer || covered()) return;
    var k = e.key, V = liveNow(), v = view(), did = true, arrow = /^Arrow/.test(k), more = !/^(list|lyrics|text|letters)$/.test(v) && !XV[v];
    if (arrow && V){ kd[k] = 1; keysTurn(); }
    else if (k === 'ArrowUp' || k === 'ArrowDown') turn((k === 'ArrowDown') === !more ? 1 : -1);
    else if (k === 'ArrowLeft' || k === 'ArrowRight') key(k === 'ArrowRight' ? 'r' : 'l');
    else if (k === 'PageUp' || k === 'PageDown') for (var n = 0; n < 5; n++) turn(k === 'PageDown' ? 1 : -1);
    else if (k.length === 1 && k !== ' ' && v === 'letters'){ query = (query + k).slice(0, ASK[top().arg] ? 200 : 40); render(); } else if (k === 'Backspace' && v === 'letters') skip(-1);
    else if (k === 'Enter' || (k === ' ' && V)){
      if (e.repeat || kHeld) ; else if (k === ' ' && V.play && V.play(true)) kHeld = 'p';
      else if (V && V.down && V.down()) kHeld = k === ' ' ? 'f' : 'c';
      else if (V) press(); else { kHeld = 'm'; kt = setTimeout(function(){ if (hold()){ kHeld = ''; buzz(14); } }, 500); }
    }
    else if (k === 'Escape' || k === 'Backspace'){ if (k === 'Backspace') back(); else if (!e.repeat && !kHeld){ kHeld = 't'; kt = setTimeout(function(){ if (toSong()) kHeld = ''; }, 500); } }
    else if (k === ' '){ if (!e.repeat) play(); } else if (k === 'o') hold(); else did = k.length === 1;   // the app's own one-letter shortcuts are for the screen underneath
    if (did){ e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);

  window.PPPod = { enter:enter, leave:off, on:function(){ return !!P.on; }, full:function(){ return !!P.full; }, film:want, back:phoneBack, _:{ stack:function(){ return stack; }, rows:rows, turn:turn, press:press, key:key, hold:hold, P:P },
    kit:{ forget:forget, XV:XV, ASK:ASK, EXT:EXT, VIEWS:VIEWS, LISTS:LISTS, DIALS:DIALS, MIX:MIX, NOTES:NOTES, NAMES:NAMES, EMPTY:EMPTY, A:A, $:$, T:T, song:song, playing:playing, go:go, choice:choice, onoff:onoff, sw:sw, pick:pick, buttons:buttons, dial:dial, songs:songs, start:start, click:click, slide:slide, wrap:wrap, esc:esc, lim:lim, say:say, push:push, back:back, top:top, render:render,
      middle:middle, shade:function(g, w, h){ if (!P.full) dither(g, w, h, depth()); },
      // the screen's four shades from dark to paper, and what stands out on it
      ink:function(){ var p = screen().pal; return p ? { p:p.map(function(c){ return '#' + c.map(function(n){ return n.toString(16).padStart(2, '0'); }).join(''); }), mark:'#' + p[1].map(function(n){ return n.toString(16).padStart(2, '0'); }).join('') } : { p:['#15212e', '#1f63c9', '#a9bfd8', '#f4f6f8'], mark:'#e0532f' }; },
      stack:function(){ return stack; }, wide:function(){ return wide; }, bar:bar, on:on, ask:function(k, name, was){ push('letters', k, name); query = was || ''; type(); render(); } } };
  if (P.on) begin();
})();
