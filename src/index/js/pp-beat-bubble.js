// ===================== Beat Bubble studio (Customize > Beat Bubble) =====================
// How the Beat Bubble looks and moves: the card that opens when you hold the mini-player. Built the way the Layout studio is:
// every choice is a data-bb-* attribute on <body> (sliders also set a --bb-* variable) that pp-beat-bubble.css reads, and a
// choice left at its default sets nothing, so an untouched bubble is exactly as it was. Saved in localStorage 'ppBeatBubbleV1'.
// The bubble (player-layout.js) asks window.ppBB for the few things CSS can't do: speed, easing, fade, morph, haptics.
// Info chips (clock, date, next alarm, sleep timer, battery, time left), lyrics, and gestures (one set for the player side,
// one for the queue side) live here too. Later sections (selection bubble, undo pop) plug in by adding options to GROUPS and, if needed, readers to ppBB.
(function(){
  'use strict';
  var KEY = 'ppBeatBubbleV1', body = document.body;
  function toast(m){ try { if (window.ppToast) window.ppToast(m); } catch(e){} }
  function esc(v){ return String(v == null ? '' : v).replace(/[&<>"']/g, function(c){ return { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]; }); }
  function load(k){ try { var x = JSON.parse(localStorage.getItem(k) || 'null'); return x && typeof x === 'object' ? x : null; } catch(e){ return null; } }
  var S = load(KEY) || {};
  function save(){ try { localStorage.setItem(KEY, JSON.stringify(S)); } catch(e){ if (typeof ppCaught === 'function') ppCaught(e); } }
  // The wavy bar used to be a Layout studio choice (Seek bar > Beat Bubble bar). It lives here now: carry the choice over once.
  if (!S._m){ S._m = 1; var old = load('ppStudioV1'); if (old && old.aud && old.aud.bbar === 'wavy' && !S.bar) S.bar = 'wavy'; save(); }

  var IC = {
    bubble:'<circle cx="12" cy="12" r="9"/><path d="M8 13c1.2 1.4 2.6 2 4 2s2.8-.6 4-2"/><circle cx="9" cy="9.5" r="1" fill="currentColor"/><circle cx="15" cy="9.5" r="1" fill="currentColor"/>',
    up:'<polyline points="6 15 12 9 18 15"/>', down:'<polyline points="6 9 12 15 18 9"/>', x:'<line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/>',
    eye:'<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>'
  };
  function svg(k){ return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (IC[k] || '') + '</svg>'; }

  // ---------- the options ----------
  // seg: choices [value, label], the first is the normal look. range: [min, max, step, default, unit]. A default is never stored.
  var SEG = function(k, label, c){ return { k:k, t:'seg', label:label, c:c }; };
  var RNG = function(k, label, min, max, step, def, unit, when){ return { k:k, t:'range', label:label, min:min, max:max, step:step, def:def, unit:unit || '', when:when }; };
  var BASICSEG = [['auto','Automatic'],['clock','Clock'],['date','Date'],['battery','Battery'],['speed','Speed'],['vol','Volume']];
  var GROUPS = [
    { id:'shape', name:'Shape', opts:[
      RNG('round', 'Corner roundness', 0, 44, 1, 28, 'px'),
      SEG('width', 'Width', [['normal','Normal'],['narrow','Narrow'],['wide','Wide']]),
      SEG('pad', 'Padding', [['normal','Normal'],['compact','Compact'],['roomy','Roomy']]),
      SEG('btn', 'Button size', [['normal','Medium'],['small','Small'],['large','Large']])] },
    { id:'look', name:'Look', opts:[
      SEG('bg', 'Background', [['solid','Solid'],['glass','Frosted glass'],['accent','Accent tint'],['cover','From the cover art']]),
      SEG('border', 'Border', [['thin','Thin line'],['none','None'],['accent','Accent']]),
      SEG('shadow', 'Shadow', [['soft','Soft'],['none','None'],['strong','Strong'],['glow','Glow']]),
      RNG('dim', 'Dim behind it', 0, 85, 1, 45, '%'),
      RNG('blur', 'Blur behind it', 0, 24, 1, 0, 'px')] },
    { id:'motion', name:'Motion', opts:[
      SEG('speed', 'Speed', [['normal','Normal'],['slow','Slow'],['fast','Fast']]),
      SEG('ease', 'Easing', [['springy','Springy'],['smooth','Smooth'],['snappy','Snappy'],['off','Off']]),
      SEG('fade', 'Contents fade in', [['on','On'],['off','Off']]),
      SEG('morph', 'Grows out of the mini player', [['on','On'],['off','Off']]),
      SEG('haptics', 'Buzz when it opens', [['on','On'],['off','Off']])] },
    { id:'bar', name:'Progress bar', opts:[
      SEG('bar', 'Shape', [['straight','Straight'],['wavy','Wavy']]),
      RNG('thick', 'Thickness', 2, 14, 1, 4, 'px'),
      RNG('wh', 'Wave height', 2, 12, 1, 6, 'px', { bar:'wavy' }),
      RNG('wl', 'Wave length', 8, 44, 1, 16, 'px', { bar:'wavy' }),
      SEG('flow', 'Wave flows while playing', [['on','On'],['off','Off']], { bar:'wavy' }),
      SEG('thumb', 'Thumb', [['dot','Dot'],['pill','Pill'],['none','None']]),
      SEG('fill', 'Fill colour', [['accent','Accent'],['text','White'],['cover','From the cover art']])] },
    { id:'info', name:'Info', opts:[
      SEG('clock24', 'Clock format', [['auto','Phone setting'],['12','12-hour'],['24','24-hour']]),
      SEG('secs', 'Clock seconds', [['off','Off'],['on','On']]),
      SEG('lyr', 'Lyric lines', [['two','Current and next'],['one','Current line only']]),
      SEG('lysz', 'Lyric size', [['normal','Normal'],['small','Small'],['large','Large'],['xl','Extra large']]),
      SEG('lyw', 'Lyric weight', [['normal','Medium'],['light','Light'],['bold','Bold']]),
      SEG('lyo', 'Lyrics on the player', [['on','Shown'],['off','Hidden']])] },
    { id:'isl', name:'Info bubbles', opts:[
      SEG('island', 'Live info in the mini player', [['off','Off'],['on','On']]),
      SEG('iall', 'Show without a song', [['off','Only with a song'],['on','All the time']]),
      SEG('split', 'Sides', [['split','Two sides, divided by a line'],['one','One piece of info']]),
      SEG('ilead', 'Top line', [['icon','Icon and name'],['label','Name only'],['none','Nothing']]),
      SEG('itrail', 'Value', [['value','Show it'],['none','Hide it']]),
      SEG('bleft', 'Basic info, left side', BASICSEG),
      SEG('bright', 'Basic info, right side', BASICSEG),
      SEG('ivis', 'When to show', [['active','Only when something is active'],['always','Always (clock when idle)']])] },
    { id:'island', name:'Island', opts:[
      SEG('grow', 'Swipe up on the mini player', [['grow','Grows the Beat Bubble'],['flip','Flips to Up next']]),
      SEG('pulse', 'Beats with the music', [['soft','Softly'],['strong','Strongly'],['off','Off']]),
      SEG('upq', 'Up next', [['chips','Song chips (tap, flick up, hold and slide)'],['line','One line']])] },
    { id:'gest', name:'Gestures', opts:[
      SEG('idle', 'Hold the tab bar to open the bubble when nothing is loaded', [['off','Off'],['on','On']])] }
  ];
  GROUPS[3].opts[4].when = { bar:'wavy' };
  // Contents: what shows, and in what order. Ids are the real buttons' ids, so the CSS can find them.
  var TEXTS = [['title','Title'],['artist','Artist'],['upnext','Up next'],['open','Open player button']];
  var BTNS = [['shuffle-btn','Shuffle'],['prev-btn','Previous'],['play-btn','Play / pause'],['next-btn','Next'],['repeat-btn','Repeat']];
  var EXTRAS = [['cover','Cover art'],['speed','Playback speed'],['sleep','Sleep timer'],['queue','Queue']];   // extras are off until turned on
  // Info: things the bubble can show besides the song. All off until turned on; they show with no song playing too.
  var INFO = [['clock','Clock'],['date','Date'],['alarm','Next alarm'],['sleep','Sleep timer'],['battery','Battery'],['left','Time left in the song'],['lyrics','Lyrics']];
  // Gestures. Zones: the cover art (when shown), and the rest of the card (not its buttons or sliders).
  // Island activities, in the default priority order (the studio can reorder them). All off until turned on.
  var ACTS = [['alarm','Next alarm'],['pomo','Pomodoro'],['job','Background jobs'],['sleep','Sleep timer'],['music','Music'],
    ['lyric','Lyric line'],['upnext','Up next'],['timeleft','Time left in the song'],['pos','Position in the song'],['qpos','Place in the queue'],
    ['clock','Clock'],['date','Date'],['battery','Battery'],['speed','Playback speed'],['vol','Volume']];
  // Three tiers. Things that are really happening come first, then things about the song, then the basics that are always there.
  var T_EVENT = ['alarm','pomo','job','sleep'], T_SONG = ['lyric','upnext','timeleft','pos','qpos'], T_BASIC = ['clock','date','battery','speed','vol'];
  var ZONES = [['cover','On the cover art'],['card','On the card']];
  var SLOTS = [['tap','Tap'],['doubleTap','Double-tap'],['hold','Hold'],['swipeLeft','Swipe left'],['swipeRight','Swipe right'],['swipeUp','Swipe up'],['swipeDown','Swipe down']];
  var SIDES = [['play','Player side'],['queue','Queue side']];   // the side the mini player was showing when the bubble opened
  var ACT_ORDER = ['none','close','infoToggle','infoNext','infoPrev','openPlayer','openQueue','playPause','next','prev','seekFwd10','seekBack10','seekFwd30','seekBack30','volUp','volDown','mute','shuffle','repeat','speedUp','speedDown','speedCycle','sleepCycle','nextEqPreset'];
  var ACT_OWN = { infoToggle:'Show / hide mini player info', infoNext:'Next mini player info', infoPrev:'Previous mini player info', none:'Nothing', close:'Close the bubble', openPlayer:'Open the full player', openQueue:'Open the queue', speedCycle:'Cycle playback speed', sleepCycle:'Cycle sleep timer' };
  var GDEF = {
    play:  { 'cover.tap':'playPause', 'cover.doubleTap':'openPlayer', 'cover.hold':'mute', 'cover.swipeLeft':'next', 'cover.swipeRight':'prev', 'cover.swipeUp':'volUp', 'cover.swipeDown':'volDown', 'card.swipeDown':'close' },
    queue: { 'cover.tap':'openQueue', 'cover.doubleTap':'shuffle', 'cover.hold':'openPlayer', 'cover.swipeLeft':'next', 'cover.swipeRight':'prev', 'cover.swipeUp':'speedUp', 'cover.swipeDown':'speedDown', 'card.swipeDown':'close' }
  };
  var OPT = {}; GROUPS.forEach(function(g){ g.opts.forEach(function(o){ OPT[o.k] = o; }); });

  var PRESETS = [
    { id:'default', name:'Default', v:{} },
    { id:'minimal', name:'Minimal', v:{ round:16, pad:'compact', border:'none', shadow:'none', dim:20, ease:'smooth', thumb:'none', thick:3, hide:['artist','upnext','shuffle-btn','repeat-btn','open'] } },
    { id:'glass', name:'Glass', v:{ round:34, bg:'glass', shadow:'soft', dim:30, blur:10, thumb:'dot', thick:3 } },
    { id:'island', name:'Island', v:{ round:34, bg:'cover', border:'none', shadow:'glow', pulse:'strong', bar:'wavy', flow:'on', thumb:'pill', fill:'cover', ex:['cover'], qa:['shuffle','repeat','sleepCycle','openQueue'] } },
    { id:'bold', name:'Bold', v:{ round:20, btn:'large', pad:'roomy', bg:'accent', border:'accent', shadow:'glow', bar:'wavy', thick:5, wh:8, flow:'on', thumb:'pill', ex:['cover'] } }
  ];

  // ---------- reading choices ----------
  function get(k){
    var o = OPT[k], v = S[k];
    if (!o) return v;
    if (o.t === 'range'){ v = +v; return isFinite(v) && S[k] != null ? Math.min(o.max, Math.max(o.min, v)) : o.def; }
    return o.c.some(function(c){ return c[0] === v; }) ? v : o.c[0][0];
  }
  function list(k, ids){ var a = Array.isArray(S[k]) ? S[k] : []; var all = ids.map(function(x){ return x[0]; }); return a.filter(function(x){ return all.indexOf(x) >= 0; }); }
  function orderOf(k, items){   // the saved order, with anything missing put back in its normal place
    var a = Array.isArray(S[k]) ? S[k] : [], ids = items.map(function(x){ return x[0]; });
    var out = a.filter(function(x, i){ return ids.indexOf(x) >= 0 && a.indexOf(x) === i; });
    ids.forEach(function(x){ if (out.indexOf(x) < 0) out.push(x); });
    return out;
  }
  function set(k, v){
    var o = OPT[k]; if (!o) return;
    if (o.t === 'range'){ v = +v; if (!isFinite(v) || v === o.def) delete S[k]; else S[k] = Math.min(o.max, Math.max(o.min, v)); }
    else if (v === o.c[0][0] || !o.c.some(function(c){ return c[0] === v; })) delete S[k]; else S[k] = v;
  }
  function inList(k, id){ return Array.isArray(S[k]) && S[k].indexOf(id) >= 0; }
  function toggleIn(k, id, ids){
    var a = list(k, ids), i = a.indexOf(id); if (i >= 0) a.splice(i, 1); else a.push(id);
    if (a.length) S[k] = a; else delete S[k];
  }
  function same(a, b){ return JSON.stringify(a) === JSON.stringify(b); }
  function visible(o){ if (!o.when) return true; return Object.keys(o.when).every(function(k){ return get(k) === o.when[k]; }); }

  // ---------- applying ----------
  function attr(name, v){ if (v == null || v === ''){ if (body.hasAttribute(name)) body.removeAttribute(name); } else if (body.getAttribute(name) !== v) body.setAttribute(name, v); }
  var vars = [];
  function sv(n, v){ if (v == null) body.style.removeProperty(n); else body.style.setProperty(n, v); }
  // the wave: a sine tile, drawn to the chosen length, height and thickness (the same idea as --pp-wave, with sizes)
  function waveTile(wl, wh, th){
    var H = wh + th + 2, mid = H / 2;
    var d = 'M0 ' + mid + 'Q' + wl / 4 + ' ' + (mid - wh) + ' ' + wl / 2 + ' ' + mid + 'T' + wl + ' ' + mid;
    return { H:H, url:'url("data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="' + wl + '" height="' + H + '" viewBox="0 0 ' + wl + ' ' + H + '"><path d="' + d + '" fill="none" stroke="#000" stroke-width="' + th + '" stroke-linecap="round"/></svg>') + '")' };
  }
  function apply(){
    GROUPS.forEach(function(g){ g.opts.forEach(function(o){
      var v = get(o.k), isDef = o.t === 'range' ? v === o.def : v === o.c[0][0];
      if (o.t === 'range'){ attr('data-bb-' + o.k, isDef ? '' : 'custom'); sv('--bb-' + o.k, isDef ? null : v); }
      else attr('data-bb-' + o.k, isDef ? '' : v);
    }); });
    // sliders whose attribute name stands for a value the CSS reads straight
    sv('--bb-th', get('thick') === OPT.thick.def ? null : get('thick') + 'px');
    attr('data-bb-thick', ''); attr('data-bb-wh', ''); attr('data-bb-wl', '');
    var wavy = get('bar') === 'wavy', wh = get('wh'), wl = get('wl'), th = Math.max(2, get('thick') - 1);
    if (wavy){ var t = waveTile(wl, wh, th); sv('--bb-wave', t.url); sv('--bb-wl', wl + 'px'); sv('--bb-wht', t.H + 'px'); }
    else { sv('--bb-wave', null); sv('--bb-wl', null); sv('--bb-wht', null); }
    // a hand-drawn bar is needed once thickness, thumb, fill or the wave's size changes, and for a flowing wave (its thumb then sits on top of the wave)
    attr('data-bb-prog', (get('thick') !== OPT.thick.def || get('thumb') !== 'dot' || get('fill') !== 'accent' || (wavy && get('flow') === 'on') || wh !== OPT.wh.def || wl !== OPT.wl.def) ? '1' : '');
    var hide = list('hide', TEXTS.concat(BTNS)); attr('data-bb-hide', hide.join(' '));
    var ex = list('ex', EXTRAS); attr('data-bb-ex', ex.join(' '));
    attr('data-bb-inf', list('inf', INFO).join(' '));
    attr('data-bb-exrow', ex.some(function(x){ return x !== 'cover'; }) ? '1' : '');
    var custom = Array.isArray(S.ord) || Array.isArray(S.xord);
    BTNS.forEach(function(b){ sv('--bb-o-' + b[0], custom ? orderOf('ord', BTNS).indexOf(b[0]) : null); });
    EXTRAS.slice(1).forEach(function(b){ sv('--bb-o-' + b[0], Array.isArray(S.xord) ? orderOf('xord', EXTRAS.slice(1)).indexOf(b[0]) : null); });
    sync(document); islTick();
  }

  // ---------- what the bubble asks for ----------
  var EASE = { smooth:['cubic-bezier(.4,0,.2,1)', 'cubic-bezier(.4,0,.2,1)'], snappy:['cubic-bezier(.16,1,.3,1)', 'cubic-bezier(.7,0,.84,0)'] };
  var tintCache = {};
  // The cover's main colour: its pixels averaged on a tiny canvas. A cover the page may not read just leaves the accent.
  function tintOf(img){
    var src = img && img.getAttribute('src'); if (!src) return '';
    if (tintCache[src] != null) return tintCache[src];
    if (!img.complete || !img.naturalWidth) return '';
    var c = '';
    try {
      var cv = document.createElement('canvas'); cv.width = cv.height = 8; var x = cv.getContext('2d'); x.drawImage(img, 0, 0, 8, 8);
      var d = x.getImageData(0, 0, 8, 8).data, r = 0, g = 0, b = 0, n = 0;
      for (var i = 0; i < d.length; i += 4){ if (d[i + 3] < 200) continue; r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
      if (n) c = 'rgb(' + Math.round(r / n) + ',' + Math.round(g / n) + ',' + Math.round(b / n) + ')';
    } catch(e){ c = ''; }
    tintCache[src] = c; return c;
  }
  var miniImg = function(){ return document.querySelector('#pl-mini-art img'); };
  // Keeps the cover art, the colour taken from it and the extras' labels current on a card (the real bubble and the preview).
  function sync(root){
    var card = root === document ? document.querySelector('#bb-open .bb-card') : root; if (!card) return;
    var img = miniImg(), src = img && img.getAttribute('src'), ci = card.querySelector('.bb-cover img');
    if (ci && ci.getAttribute('src') !== (src || null)){ if (src) ci.setAttribute('src', src); else ci.removeAttribute('src'); }
    if (get('bg') === 'cover' || get('fill') === 'cover' || get('pulse') !== 'off'){ var t = tintOf(img); if (t) card.style.setProperty('--bb-tint', t); else card.style.removeProperty('--bb-tint'); body.style.setProperty('--bb-tint', t || 'var(--accent)'); }
    var sp = document.getElementById('speed-label'), sl = document.getElementById('sleep-label');
    var a = card.querySelector('[data-ex="speed"] span'), b = card.querySelector('[data-ex="sleep"] span'), c = card.querySelector('[data-ex="queue"] span');
    if (a) a.textContent = sp ? sp.textContent : '1x';
    if (b) b.textContent = sl ? sl.textContent : 'Sleep';
    if (c) c.textContent = 'Queue';
    info(card);
  }
  // ---------- info chips and lyrics ----------
  var CI = {
    clock:'<circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 14"/>', date:'<rect x="3" y="5" width="18" height="16" rx="2"/><line x1="3" y1="10" x2="21" y2="10"/><line x1="8" y1="3" x2="8" y2="7"/><line x1="16" y1="3" x2="16" y2="7"/>',
    alarm:'<path d="M18 16V11a6 6 0 1 0-12 0v5l-2 2h16z"/><path d="M10 21h4"/>', sleep:'<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z"/>',
    note:'<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>', next:'<polygon points="5 4 15 12 5 20 5 4"/><line x1="19" y1="5" x2="19" y2="19"/>',
    speed:'<path d="M12 14l4-5"/><path d="M3 18a9 9 0 1 1 18 0"/>', vol:'<path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/>', queue:'<line x1="4" y1="6" x2="20" y2="6"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="18" x2="13" y2="18"/>',
    battery:'<rect x="2" y="8" width="17" height="9" rx="2"/><line x1="22" y1="11" x2="22" y2="14"/>', left:'<path d="M6 3h12M6 21h12M7 3c0 5 5 6 5 9s-5 4-5 9M17 3c0 5-5 6-5 9s5 4 5 9"/>'
  };
  function chipIcon(k){ return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (CI[k] || '') + '</svg>'; }
  function two(n){ return (n < 10 ? '0' : '') + n; }
  function clockText(){
    var d = new Date(), f = get('clock24'), o = { hour:'numeric', minute:'2-digit' };
    if (get('secs') === 'on') o.second = '2-digit';
    if (f === '24') o.hour12 = false; else if (f === '12') o.hour12 = true;
    try { return d.toLocaleTimeString([], o); } catch(e){ return two(d.getHours()) + ':' + two(d.getMinutes()); }
  }
  function dateText(){ try { return new Date().toLocaleDateString([], { weekday:'short', day:'numeric', month:'short' }); } catch(e){ return ''; } }
  // the next alarm that is on, read from the alarms' own saved list (pp-widgets-pendulum.js, 'ppAlarmsV2')
  function alarmText(){
    var al = []; try { al = JSON.parse(localStorage.getItem('ppAlarmsV2')) || []; } catch(e){}
    if (!Array.isArray(al)) return 'No alarm';
    var now = new Date(), best = null;
    al.forEach(function(a){
      if (!a || a.on === false || !/^\d{1,2}:\d{2}$/.test(a.time || '')) return;
      var hm = a.time.split(':'), days = Array.isArray(a.days) ? a.days : [];
      for (var off = 0; off < 8; off++){
        var d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + off, +hm[0], +hm[1], 0, 0);
        if (d <= now || (days.length && days.indexOf(d.getDay()) < 0)) continue;
        if (!best || d < best) best = d; break;
      }
    });
    if (!best) return 'No alarm';
    var m = Math.round((best - now) / 60000), h = Math.floor(m / 60);
    return two(best.getHours()) + ':' + two(best.getMinutes()) + ' · in ' + (h >= 24 ? Math.floor(h / 24) + 'd ' + (h % 24) + 'h' : h ? h + 'h ' + (m % 60) + 'm' : m + 'm');
  }
  function sleepText(){ var s = document.getElementById('sleep-label'), t = s ? s.textContent.trim() : ''; return !t || /^sleep( timer)?$/i.test(t) ? 'Sleep off' : t; }
  var batt = null; try { if (navigator.getBattery) navigator.getBattery().then(function(b){ batt = b; battWatch(b); }, function(){}); } catch(e){}
  // Battery time left / until full, worked out from how fast this phone's level really moves. The WebView's own chargingTime
  // and dischargingTime come from one instant current reading (on Samsung often in the wrong unit, or Infinity), so they were
  // off by hours. Every level the app sees is kept for two days as [first seen, level %, charging 0/1, last seen]; a step's
  // moment is taken as halfway between the last sighting of the old level and the first sighting of the new one, so time
  // the app spent closed still counts. The rate is the change over about the last hour in the same state (plugged or not),
  // and rates learned from earlier steps (fading over time) fill in while the current stretch is still short. Charging is
  // learned in two bands, below and from 80%, because phones charge the last 20% much more slowly.
  var BLOG = 'ppBattLog', BRATE = 'ppBattRate', BH = 3600000;
  function bGet(k, d){ try { var v = JSON.parse(localStorage.getItem(k) || 'null'); return v == null ? d : v; } catch(e){ return d; } }
  function bPut(k, v){ try { localStorage.setItem(k, JSON.stringify(v)); } catch(e){} }
  function bWhen(log, i){ return i > 0 ? (log[i - 1][3] + log[i][0]) / 2 : log[i][0]; }   // when the level became log[i]
  // learned rates: per kind ('d' on battery, 'c' charging below 80%, 'c2' charging from 80%) total % and total hours, fading
  function bLearn(kind, dl, dh){
    if (!(dl > 0) || !(dh > 0) || dh > 6) return;                 // a step that took over 6 h says nothing reliable
    var r = bGet(BRATE, {}), o = r[kind] || { l: 0, h: 0 };
    o.l = o.l * 0.97 + dl; o.h = o.h * 0.97 + dh; r[kind] = o; bPut(BRATE, r);
  }
  function bNote(){
    if (!batt) return;
    var now = Date.now(), lv = Math.round(batt.level * 1000) / 10, ch = batt.charging ? 1 : 0, log = bGet(BLOG, []), n = log.length, last = log[n - 1];
    if (last && last[1] === lv && last[2] === ch) { if (now - last[3] < 60000) return; last[3] = now; }
    else {
      log.push([now, lv, ch, now]); n++;
      // a real step (same state on both sides, moving the right way, and the step before it known too): learn its pace
      var a = log[n - 3], b = log[n - 2];
      if (a && b && a[2] === ch && b[2] === ch && (ch ? lv > b[1] && b[1] > a[1] : lv < b[1] && b[1] < a[1])) {
        var dh = (bWhen(log, n - 1) - bWhen(log, n - 2)) / BH;
        bLearn(ch ? (b[1] >= 80 ? 'c2' : 'c') : 'd', Math.abs(lv - b[1]), dh);
      }
    }
    while (log.length && (log.length > 400 || now - log[0][3] > 48 * BH)) log.shift();
    bPut(BLOG, log);
  }
  function battWatch(b){
    ['levelchange', 'chargingchange'].forEach(function(ev){ b.addEventListener(ev, bNote); });
    document.addEventListener('visibilitychange', function(){ if (!document.hidden) bNote(); });
    setInterval(bNote, 5 * 60000); bNote();
  }
  function bLearned(kind){ var o = bGet(BRATE, {})[kind]; return o && o.h >= 0.25 && o.l >= 2 ? o.l / o.h : 0; }
  // { rate: % an hour (0 = not known yet), ms: time left or until full, src: 'now' | 'learned' | 'mix' }
  function battEstimate(){
    if (!batt) return null;
    bNote();
    var now = Date.now(), ch = batt.charging ? 1 : 0, lv = Math.round(batt.level * 1000) / 10, log = bGet(BLOG, []), n = log.length;
    if (ch && lv >= 100) return { rate: 0, ms: 0, src: 'now' };
    // the stretch in the current state, moving one way only (a jump the other way means it was charged or drained unseen)
    var s = n - 1;
    while (s > 0 && log[s - 1][2] === ch && (ch ? log[s - 1][1] <= log[s][1] : log[s - 1][1] >= log[s][1]) && log[s][0] - log[s - 1][3] < 24 * BH) s--;
    var meas = 0, dl = 0;
    if (n - 1 - s >= 2) {                                         // at least two steps after the stretch began (its first step's moment is unknown)
      var b = n - 1, t1 = bWhen(log, b), a = s + 1;
      while (a < b - 1 && t1 - bWhen(log, a + 1) >= BH) a++;       // the last hour, so a change in use shows within minutes...
      while (a > s + 1 && Math.abs(log[b][1] - log[a][1]) < 4) a--; // ...but at least a 4% change when the stretch has it
      var t0 = bWhen(log, a), step = (t1 - t0) / Math.max(1, b - a);
      dl = Math.abs(log[b][1] - log[a][1]);
      // the time already spent on the current level counts once it is longer than a usual step (the phone went quiet)
      var span = Math.max(t1 - t0, now - t0 - step);
      if (dl >= 2 && span >= 5 * 60000) meas = dl / (span / BH);
    }
    var kind = ch ? (lv >= 80 ? 'c2' : 'c') : 'd', learned = bLearned(kind), src = 'now', r = meas;
    if (meas && learned) { var w = Math.min(1, dl / 6); r = meas * w + learned * (1 - w); src = w < 1 ? 'mix' : 'now'; }
    else if (!meas) { r = learned; src = 'learned'; }
    if (!r && ch && kind === 'c2' && bLearned('c')) { r = bLearned('c') * 0.45; src = 'learned'; }
    if (!r) return { rate: 0, ms: 0, src: '' };
    var hours;
    if (!ch) hours = lv / r;
    else if (lv >= 80) hours = (100 - lv) / r;
    else {                                                        // to 80% at the measured pace, then the slower last stretch
      var r2 = bLearned('c2') || r * 0.45;
      hours = (80 - lv) / r + 20 / r2;
    }
    // never a wild number: past 4 days on battery (or a day charging) it only says it is that long or more
    var cap = ch ? 24 : 96;
    return { rate: r, ms: Math.min(hours, cap) * BH, src: src, over: hours > cap };
  }
  function bFmt(ms){ var m = Math.round(ms / 60000); return m >= 2880 ? Math.round(m / 1440) + ' days' : m >= 60 ? Math.floor(m / 60) + 'h ' + (m % 60) + 'm' : m + 'm'; }
  function battText(){ return batt ? Math.round(batt.level * 100) + '%' + (batt.charging ? ' charging' : '') : ''; }
  function leftText(card, pv){
    if (pv) return '2:14 left';
    var r = card.querySelector('.bb-seek'), mx = r ? +r.max : 0, v = r ? +r.value : 0;
    if (!mx || !isFinite(mx) || card.classList.contains('bb-idle')) return '';
    var s = Math.max(0, Math.round(mx - v)); return Math.floor(s / 60) + ':' + two(s % 60) + ' left';
  }
  function infoText(id, card, pv){
    return id === 'clock' ? clockText() : id === 'date' ? dateText() : id === 'alarm' ? alarmText() : id === 'sleep' ? sleepText() : id === 'battery' ? battText() : id === 'left' ? leftText(card, pv) : '';
  }
  function info(card){
    var pv = !!(card.closest && card.closest('.bbs-stage')), box = card.querySelector('.bb-info');
    if (box){
      var items = orderOf('iord', INFO).filter(function(id){ return id !== 'lyrics' && inList('inf', id); })
        .map(function(id){ return [id, infoText(id, card, pv)]; }).filter(function(x){ return x[1]; });
      // Rebuild only when the set of chips changes; a ticking value (clock seconds, time left) is just a text update.
      var ids = items.map(function(x){ return x[0]; }).join(',');
      if (card._iids !== ids){
        card._iids = ids;
        box.innerHTML = items.map(function(x){ return '<span class="bb-chip" data-i="' + x[0] + '">' + chipIcon(x[0]) + '<span>' + esc(x[1]) + '</span></span>'; }).join('');
      } else {
        items.forEach(function(x){
          var t = box.querySelector('.bb-chip[data-i="' + x[0] + '"] > span');
          if (t && t.textContent !== x[1]) t.textContent = x[1];
        });
      }
    }
    var cur = card.querySelector('.bb-ly-cur'), nxt = card.querySelector('.bb-ly-next');
    if (cur && nxt && inList('inf', 'lyrics')){
      var L = pv ? { cur:'The line being sung shows here', next:'and the next one under it' } : (window.__ppLyrics && window.__ppLyrics.now ? window.__ppLyrics.now() : null) || {};
      var c = (L.cur || '').trim() || '♪', n = (L.next || '').trim();
      if (cur.textContent !== c) cur.textContent = c;
      if (nxt.textContent !== n) nxt.textContent = n;
    }
  }

  // ---------- gestures ----------
  function actionLabels(){
    var GA = window.__ppApi && window.__ppApi.gestureActions ? window.__ppApi.gestureActions() : {}, out = {};
    ACT_ORDER.forEach(function(id){ var l = ACT_OWN[id] || (GA[id] && GA[id].label); if (l) out[id] = l; });
    return out;
  }
  function gkey(side){ return side === 'queue' ? 'gq' : 'gp'; }
  function gget(side, key){ var m = S[gkey(side)]; return (m && m[key]) || (GDEF[side] && GDEF[side][key]) || 'none'; }
  function gset(side, key, v){
    var k = gkey(side), m = S[k] && typeof S[k] === 'object' ? S[k] : {}, d = (GDEF[side] && GDEF[side][key]) || 'none';
    if (v === d) delete m[key]; else m[key] = v;
    if (Object.keys(m).length) S[k] = m; else delete S[k];
  }
  function runAct(id, ctx){
    if (id === 'infoToggle') API.infoToggle(); else if (id === 'infoNext') API.infoPage(1); else if (id === 'infoPrev') API.infoPage(-1);
    else if (id === 'close') ctx.close(); else if (id === 'openPlayer') ctx.full(); else if (id === 'openQueue') ctx.queue();
    else if (id === 'speedCycle' || id === 'sleepCycle') extra(id === 'speedCycle' ? 'speed' : 'sleep');
    else { var GA = window.__ppApi && window.__ppApi.gestureActions ? window.__ppApi.gestureActions() : null; if (GA && GA[id] && GA[id].run) GA[id].run(); }
  }
  function coverShown(card){ var c = card.querySelector('.bb-cover'); return !!(c && c.offsetParent !== null); }
  function fire(card, zone, slot){
    var id = gget(card.dataset.side === 'queue' ? 'queue' : 'play', zone + '.' + slot);
    if (id === 'none' || !card._bbG) return;
    var label = actionLabels()[id] || id;
    try { if (navigator.vibrate && get('haptics') === 'on') navigator.vibrate(8); } catch(e){}
    try { runAct(id, card._bbG.ctx); } catch(e){ if (typeof ppCaught === 'function') ppCaught(e); }
    if (id === 'close' || id === 'openPlayer' || id === 'openQueue') return;
    try {
      if (getComputedStyle(card).position === 'static') card.style.position = 'relative';
      var old = card.querySelector('.bb-flash'); if (old) old.remove();
      var f = document.createElement('div'); f.className = 'bb-flash'; f.textContent = label; card.appendChild(f);
      setTimeout(function(){ if (f.parentNode) f.remove(); }, 950);
    } catch(e){}
  }
  // Called each time the bubble opens (and once for the preview); wires the card once, then only refreshes what it can ask for.
  function attach(card, ctx){
    if (card._bbG){ card._bbG.ctx = ctx; return; }
    var st = card._bbG = { ctx: ctx }, d = null, held = false, holdT = 0, tapN = 0, tapT = 0;
    function zoneOf(t){ return t.closest('.bb-cover') && coverShown(card) ? 'cover' : 'card'; }
    card.addEventListener('pointerdown', function(e){
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      clearTimeout(holdT); held = false;
      if (e.target.closest('button, input, select, a')){ d = null; return; }
      d = { x:e.clientX, y:e.clientY, t:performance.now(), zone:zoneOf(e.target), moved:false };
      holdT = setTimeout(function(){ if (d && !d.moved){ held = true; fire(card, d.zone, 'hold'); } }, PPTouch.HOLD_MS);
    });
    card.addEventListener('pointermove', function(e){
      if (d && !d.moved && PPTouch.moved(d.x, d.y, e.clientX, e.clientY)){ d.moved = true; clearTimeout(holdT); }
    });
    card.addEventListener('pointerup', function(e){
      clearTimeout(holdT); if (!d) return;
      var s = d; d = null; if (held){ held = false; return; }
      var dx = e.clientX - s.x, dy = e.clientY - s.y, ax = Math.abs(dx), ay = Math.abs(dy), now = performance.now();
      if (s.moved){
        if (PPTouch.isSwipe(Math.max(ax, ay), now - s.t)) fire(card, s.zone, ax > ay ? (dx < 0 ? 'swipeLeft' : 'swipeRight') : (dy < 0 ? 'swipeUp' : 'swipeDown'));
        return;
      }
      var side = card.dataset.side === 'queue' ? 'queue' : 'play';
      if (tapN === 1 && now - tapT < PPTouch.MULTI_GAP_MS && st.tapZone === s.zone){ tapN = 0; clearTimeout(st.tapTimer); fire(card, s.zone, 'doubleTap'); return; }
      tapN = 1; tapT = now; st.tapZone = s.zone; clearTimeout(st.tapTimer);
      // wait for a possible second tap only when a double-tap does something here
      st.tapTimer = setTimeout(function(){ tapN = 0; fire(card, s.zone, 'tap'); }, gget(side, s.zone + '.doubleTap') !== 'none' ? PPTouch.MULTI_GAP_MS : 0);
    });
    card.addEventListener('pointercancel', function(){ clearTimeout(holdT); d = null; });
  }

  var SPEEDS = [1, 1.25, 1.5, 2, 0.75], SLEEPS = ['15', '30', '60', 'off'], sleepAt = 0;
  // The extras press the player's own controls, so they always agree with it.
  function extra(which){
    if (which === 'speed'){
      var sl = document.getElementById('speed-slider'); if (!sl) return;
      var cur = +sl.value || 1, i = SPEEDS.findIndex(function(x){ return Math.abs(x - cur) < 0.01; });
      sl.value = SPEEDS[(i + 1) % SPEEDS.length]; sl.dispatchEvent(new Event('input', { bubbles:true })); sl.dispatchEvent(new Event('change', { bubbles:true }));
    } else if (which === 'sleep'){
      var b = document.querySelector('#sleep-dropdown [data-sleep="' + SLEEPS[sleepAt % SLEEPS.length] + '"]'); sleepAt++; if (b) b.click();
    }
  }
  // ---------- quick actions: a row of up to four buttons, each one any action from the gesture list ----------
  var QA_N = 4;
  var QA_IC = {
    shuffle:'<polyline points="16 3 21 3 21 8"/><line x1="4" y1="20" x2="21" y2="3"/><polyline points="21 16 21 21 16 21"/><line x1="15" y1="15" x2="21" y2="21"/><line x1="4" y1="4" x2="9" y2="9"/>',
    repeat:'<polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/>',
    sleepCycle:'<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z"/>', speedCycle:'<circle cx="12" cy="13" r="8"/><path d="M12 13l4-3"/>',
    openQueue:'<line x1="3" y1="6" x2="15" y2="6"/><line x1="3" y1="12" x2="15" y2="12"/><line x1="3" y1="18" x2="10" y2="18"/>',
    openPlayer:'<rect x="4" y="4" width="16" height="16" rx="3"/><polygon points="10 8 16 12 10 16"/>',
    mute:'<polygon points="11 5 6 9 2 9 2 15 6 15 11 19"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/>',
    volUp:'<polygon points="11 5 6 9 2 9 2 15 6 15 11 19"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a10 10 0 0 1 0 14"/>',
    volDown:'<polygon points="11 5 6 9 2 9 2 15 6 15 11 19"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/>',
    nextEqPreset:'<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/>'
  };
  var QA_SHORT = { shuffle:'Shuffle', repeat:'Repeat', sleepCycle:'Sleep', speedCycle:'Speed', openQueue:'Queue', openPlayer:'Player', mute:'Mute', volUp:'Vol +', volDown:'Vol \u2212',
    nextEqPreset:'EQ', playPause:'Play', next:'Next', prev:'Previous', seekFwd10:'+10 s', seekBack10:'\u221210 s', seekFwd30:'+30 s', seekBack30:'\u221230 s', speedUp:'Faster', speedDown:'Slower',
    infoToggle:'Info', infoNext:'Info \u203a', infoPrev:'\u2039 Info' };
  function qaList(){ var a = Array.isArray(S.qa) ? S.qa : []; var ok = actionLabels(); return a.slice(0, QA_N).filter(function(x){ return x && x !== 'none' && x !== 'close' && ok[x]; }); }
  function qaPaint(box){
    if (!box) return;
    var ids = qaList(), lb = actionLabels(), sig = ids.join(',');
    if (box._sig === sig) return; box._sig = sig;
    box.innerHTML = ids.map(function(id){
      var ic = QA_IC[id] || '<circle cx="12" cy="12" r="3"/>';
      return '<button type="button" data-qa="' + id + '" aria-label="' + esc(lb[id]) + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ic + '</svg><span>' + esc(QA_SHORT[id] || lb[id]) + '</span></button>';
    }).join('');
  }
  function qaState(box){   // shuffle and repeat light up like the player's own buttons
    if (!box) return;
    [['shuffle','shuffle-btn'],['repeat','repeat-btn']].forEach(function(p){
      var b = box.querySelector('[data-qa="' + p[0] + '"]'), o = document.getElementById(p[1]); if (b && o) b.classList.toggle('on', o.classList.contains('active'));
    });
  }
  var API = {
    get: get,
    n: function(k){ return get(k); },
    speed: function(){ var s = get('speed'); return s === 'slow' ? 1.7 : s === 'fast' ? .6 : 1; },
    ease: function(out){ var e = EASE[get('ease')]; return e ? e[out ? 0 : 1] : null; },
    off: function(){ return get('ease') === 'off'; },
    fade: function(){ return get('fade') === 'on'; },
    morph: function(){ return get('morph') === 'on'; },
    haptics: function(){ return get('haptics') === 'on'; },
    grow: function(){ return get('grow') === 'grow'; },
    pulse: function(){ var p = get('pulse'); return p === 'off' ? 0 : p === 'strong' ? 1.6 : .8; },
    run: function(id, ctx){ try { runAct(id, ctx); } catch(e){ if (typeof ppCaught === 'function') ppCaught(e); } },
    qaPaint: function(box){ qaPaint(box); qaState(box); },
    infoToggle: function(){ return infoToggle(); }, openPanel: function(id){ openPanel(id); }, infoPage: function(d, c){ return infoPage(d, c); }, infoFlip: function(c){ return flipSide(c ? +c.dataset.s || 0 : 0, 1); }, infoCellAt: function(x, y){ return cellAt(x, y); },
    // Hold on the info opens the card of the pill under the finger (the nearer one in the middle); holding the song part of the mini player opens the Beat Bubble.
    infoHold: function(x, y){
      var slot = slotEl(); if (!slot || !shown.length) return false;
      // The pill under the finger, stacked or side by side. A hold always opens a pill's card: the middle of the filled bar
      // (which cellAt leaves to the swipe up to Up next) and the gap between pills go to the nearer pill.
      var pills = slot.querySelectorAll('.bbi-pill'), p = pills.length === 1 ? pills[0] : null;
      if (!p){ var hit = document.elementFromPoint(x, y); p = hit && hit.closest ? hit.closest('.bbi-pill') : null; if (p && !slot.contains(p)) p = null; }
      if (!p) p = cellAt(x, y);
      if (!p && pills.length){
        var best = 1e9; pills.forEach(function(q){ var b = q.getBoundingClientRect(), dd = Math.hypot(x - (b.left + b.right) / 2, y - (b.top + b.bottom) / 2); if (dd < best){ best = dd; p = q; } });
      }
      if (!p || !PTITLE[p.dataset.a]) return false;
      buzz(); openPanel(p.dataset.a, p.dataset.s); return true;
    }, infoOwnsSwipe: function(){ return islOn() && (!infoHidden || kept()) && body.classList.contains('bb-info-on'); }, infoSwipeDown: function(){ return infoSwipeDown(); },
    keepTick: function(){ if (kept() !== keptWas){ keptWas = kept(); islTick(); } }, sync: sync, extra: extra, attach: attach, idleOpen: function(){ return get('idle') === 'on'; },
    closed: function(){ if (tryBack){ tryBack = false; setTimeout(openSheet, 60); } }
  };
  window.ppBB = API;

  // ---------- the sheet ----------
  var TABS = [['presets','Presets'],['island','Island'],['shape','Shape'],['look','Look'],['motion','Motion'],['bar','Progress bar'],['contents','Contents'],['isl','Info bubbles'],['gest','Gestures']], tab = 'shape', tryBack = false, gside = 'play';
  var el = document.createElement('div'); el.id = 'bbs'; el.hidden = true;
  el.innerHTML = '<div class="pw-sheet-card" role="dialog" aria-label="Beat Bubble"><div class="pw-sheet-head"><b>Beat Bubble</b><button type="button" class="pw-sheet-x" data-bbs="x" aria-label="Close">' + svg('x') + '</button></div>' +
    '<div class="bbs-mockwrap"><button type="button" class="bbs-try" data-bbs="try">Try it</button><div class="bbs-stage"></div></div>' +
    '<div class="bbs-tabs"></div><div class="ls-body"></div></div>';
  body.appendChild(el);   // inside <body>, so the bubble's body[data-bb-*] rules reach the preview too
  var stage = el.querySelector('.bbs-stage'), tabsEl = el.querySelector('.bbs-tabs'), bodyEl = el.querySelector('.ls-body');

  // The live preview: the bubble's own markup, so every rule that styles the bubble styles this too.
  function buildMock(){
    var inner = window.__ppBBInner; if (!inner){ stage.innerHTML = '<p class="ls-note">The preview needs the phone layout.</p>'; return; }
    stage.innerHTML = '<div class="bb-card bb-playing">' + inner + '</div>';
    var card = stage.firstChild, T = document.getElementById('np-title'), A = document.getElementById('np-artist');
    var title = T && T.textContent.trim() && T.textContent.trim() !== 'No track selected' ? T.textContent.trim() : 'Midnight Drive';
    var artist = A && A.textContent.trim() && A.textContent.trim() !== '-' ? A.textContent.trim() : 'The Neon Hours';
    card.querySelector('.bb-title').textContent = title; card.querySelector('.bb-artist').textContent = artist;
    card.querySelector('.bb-next').textContent = 'Up next: Afterglow';
    card.querySelector('.bb-chips').innerHTML = get('upq') === 'line' ? '' : '<div class="bb-chips-h">Up next</div><div class="bb-chips-row">' +
      [['Afterglow','The Neon Hours'],['Low Tide','Marlow'],['Static Bloom','Juno Vale']].map(function(x){ return '<button type="button" class="bb-chip-s"><b>' + x[0] + '</b><small>' + x[1] + '</small></button>'; }).join('') + '</div>';
    qaPaint(card.querySelector('.bb-qa'));
    var rng = card.querySelector('.bb-seek'); rng.max = 100; rng.value = 38; card.querySelector('.bb-seekwrap').style.setProperty('--seek-pct', '38%');
    rng.addEventListener('input', function(){ card.querySelector('.bb-seekwrap').style.setProperty('--seek-pct', rng.value + '%'); });
    card.querySelectorAll('[data-for]').forEach(function(b){
      var o = document.getElementById(b.dataset.for); b.innerHTML = o ? o.innerHTML : '';
      if (b.dataset.for === 'play-btn') b.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 5h4v14H6zm8 0h4v14h-4z"/></svg>';
      b.querySelectorAll('[id]').forEach(function(x){ x.removeAttribute('id'); });
    });
    sync(card);
  }
  function rangeHTML(o){
    var v = get(o.k);
    return '<div class="ls-opt"><label>' + esc(o.label) + '</label><div class="bbs-rng"><input type="range" data-r="' + o.k + '" min="' + o.min + '" max="' + o.max + '" step="' + o.step + '" value="' + v + '"><output>' + v + o.unit + '</output>' +
      '<button type="button" data-rreset="' + o.k + '"' + (v === o.def ? ' disabled' : '') + '>Reset</button></div></div>';
  }
  function segHTML(o){
    var v = get(o.k);
    return '<div class="ls-opt"><label>' + esc(o.label) + '</label><div class="ls-seg" data-k="' + o.k + '">' + o.c.map(function(c){
      return '<button type="button" data-v="' + c[0] + '"' + (c[0] === v ? ' class="on" aria-pressed="true"' : ' aria-pressed="false"') + '>' + esc(c[1]) + '</button>'; }).join('') + '</div></div>';
  }
  function rowHTML(key, id, name, mv){   // one thing in Contents: its name, show / hide, and up / down when it can move
    var on = key === 'ex' || key === 'inf' || key === 'iact' ? inList(key, id) : !inList('hide', id);
    return '<div class="ls-orow' + (on ? '' : ' ls-off') + '"><span>' + esc(name) + '</span>' +
      (mv ? '<button type="button" class="ls-ic" data-mv="' + mv[0] + '|' + id + '|-1" aria-label="Move up"' + (mv[1] ? '' : ' disabled') + '>' + svg('up') + '</button>' +
        '<button type="button" class="ls-ic" data-mv="' + mv[0] + '|' + id + '|1" aria-label="Move down"' + (mv[2] ? '' : ' disabled') + '>' + svg('down') + '</button>' : '') +
      '<button type="button" class="ls-ic' + (on ? ' on' : '') + '" data-show="' + key + '|' + id + '" aria-label="' + (on ? 'Hide ' : 'Show ') + esc(name) + '" aria-pressed="' + on + '">' + svg('eye') + '</button></div>';
  }
  function contentsHTML(){
    var btns = orderOf('ord', BTNS), exs = orderOf('xord', EXTRAS.slice(1)), inf = orderOf('iord', INFO), nm = {};
    EXTRAS.concat(BTNS, TEXTS, INFO, ACTS).forEach(function(x){ nm[x[0]] = x[1]; });
    return '<div class="bbs-sub">Text</div><div class="ls-order">' + TEXTS.map(function(t){ return rowHTML('hide', t[0], t[1]); }).join('') + '</div>' +
      '<div class="bbs-sub">Buttons</div><div class="ls-order">' + btns.map(function(id, i){ return rowHTML('hide', id, nm[id], ['ord', i > 0, i < btns.length - 1]); }).join('') + '</div>' +
      '<div class="bbs-sub">Extras</div><p class="ls-note">Extra things to put on the bubble. Cover art goes at the top; the rest sit in a row under the buttons.</p>' +
      '<div class="ls-order">' + rowHTML('ex', 'cover', nm.cover) + exs.map(function(id, i){ return rowHTML('ex', id, nm[id], ['xord', i > 0, i < exs.length - 1]); }).join('') + '</div>' +
      '<div class="bbs-sub">Info</div><p class="ls-note">Things to show on the bubble besides the song. They also show when nothing is playing (with the gesture setting on the Gestures tab, you can open the bubble then too).</p>' +
      '<div class="ls-order">' + inf.map(function(id, i){ return rowHTML('inf', id, nm[id], ['iord', i > 0, i < inf.length - 1]); }).join('') + '</div>' +
      GROUPS.filter(function(g){ return g.id === 'info'; })[0].opts.map(segHTML).join('');
  }
  function tierGroup(id){ return T_EVENT.indexOf(id) >= 0 ? 0 : T_SONG.indexOf(id) >= 0 ? 1 : 2; }
  function islHTML(){
    var pr = orderOf('iprio', ACTS), nm = {}; ACTS.forEach(function(a){ nm[a[0]] = a[1]; });
    var G = [['Happening now', 0, 'Shown first, and only while they are really going on: an alarm in the next 12 hours, a running timer, a job.'],
             ['About the song', 1, 'Next in line while a song is loaded.'],
             ['Basic', 2, 'Always there, so they fill in last. Pick which two show by default with Basic info above.']];
    return GROUPS.filter(function(g){ return g.id === 'isl'; })[0].opts.map(segHTML).join('') +
      '<p class="ls-note">Nothing is ever shown empty. Swipe up on a side to flip it to the next thing; swipe up in the middle for the queue.</p>' +
      G.map(function(g){
        var ids = pr.filter(function(id){ return id !== 'music' && tierGroup(id) === g[1]; });
        return '<div class="bbs-sub">' + g[0] + '</div><p class="ls-note">' + g[2] + '</p><div class="ls-order">' +
          ids.map(function(id, i){ return rowHTML('iact', id, nm[id], ['iprio', i > 0, i < ids.length - 1]); }).join('') + '</div>';
      }).join('');
  }
  function gestHTML(){
    var labels = actionLabels(), side = gside, h = '<div class="ls-seg" data-gsides="1">' + SIDES.map(function(s){ return '<button type="button" data-gside="' + s[0] + '"' + (s[0] === side ? ' class="on" aria-pressed="true"' : ' aria-pressed="false"') + '>' + s[1] + '</button>'; }).join('') + '</div>' +
      '<p class="ls-note">' + (side === 'play' ? 'These work when you hold the mini player normally.' : 'These work when you flip the mini player over to Up next first, then hold it.') + ' Gestures on the cover art need Cover art turned on (Contents tab).</p>';
    ZONES.forEach(function(z){
      h += '<div class="bbs-sub">' + z[1] + '</div>' + SLOTS.map(function(sl){
        var key = z[0] + '.' + sl[0], cur = gget(side, key);
        return '<div class="ls-opt"><label>' + sl[1] + '</label><select class="gesture-map-select" data-gs="' + side + '|' + key + '">' +
          ACT_ORDER.filter(function(id){ return labels[id]; }).map(function(id){ return '<option value="' + id + '"' + (id === cur ? ' selected' : '') + '>' + esc(labels[id]) + '</option>'; }).join('') + '</select></div>';
      }).join('');
    });
    h += '<div class="ls-foot"><button type="button" data-gsreset="' + side + '"' + (S[gkey(side)] ? '' : ' disabled') + '>Reset ' + (side === 'play' ? 'player side' : 'queue side') + '</button></div>';
    return h + GROUPS.filter(function(g){ return g.id === 'gest'; })[0].opts.map(segHTML).join('');
  }
  function islandHTML(){
    var labels = actionLabels(), cur = Array.isArray(S.qa) ? S.qa : [], h = GROUPS.filter(function(g){ return g.id === 'island'; })[0].opts.map(segHTML).join('');
    h += '<div class="bbs-sub">Quick actions</div><p class="ls-note">Up to four buttons in a row on the bubble, under the play controls. Pick any action for each.</p>';
    for (var i = 0; i < QA_N; i++){
      var v = cur[i] || 'none';
      h += '<div class="ls-opt"><label>Button ' + (i + 1) + '</label><select class="gesture-map-select" data-qa-slot="' + i + '">' +
        ACT_ORDER.filter(function(id){ return labels[id] && id !== 'close'; }).map(function(id){ return '<option value="' + id + '"' + (id === v ? ' selected' : '') + '>' + esc(id === 'none' ? 'Empty' : labels[id]) + '</option>'; }).join('') + '</select></div>';
    }
    return h + '<p class="ls-note">With "Grows the Beat Bubble", swipe up on the mini player and the bubble comes out under your finger. Let go part way and it opens; pull on past the top and the full player opens.</p>';
  }
  function presetsHTML(){
    var cur = PRESETS.find(function(p){ var a = Object.assign({}, S); delete a._m; return same(a, p.v); });
    return '<div class="bbs-sub">Presets</div><div class="ls-seg" data-presets="1">' + PRESETS.map(function(p){
      return '<button type="button" data-preset="' + p.id + '"' + (cur && cur.id === p.id ? ' class="on"' : '') + '>' + esc(p.name) + '</button>'; }).join('') + '</div>' +
      '<p class="ls-note">A preset sets every choice at once; change any of them afterwards.</p>' +
      '<div class="ls-foot"><button type="button" data-bbs="reset"' + (Object.keys(S).filter(function(k){ return k !== '_m'; }).length ? '' : ' disabled') + '>Reset everything</button></div>';
  }
  function render(){
    tabsEl.innerHTML = TABS.map(function(t){ return '<button type="button" data-tab="' + t[0] + '"' + (t[0] === tab ? ' class="on"' : '') + '>' + t[1] + '</button>'; }).join('');
    var top = bodyEl.scrollTop, g = GROUPS.find(function(x){ return x.id === tab; });
    bodyEl.innerHTML = tab === 'presets' ? presetsHTML() : tab === 'island' ? islandHTML() : tab === 'contents' ? contentsHTML() : tab === 'isl' ? islHTML() : tab === 'gest' ? gestHTML() :
      g.opts.filter(visible).map(function(o){ return o.t === 'range' ? rangeHTML(o) : segHTML(o); }).join('');
    bodyEl.scrollTop = top;
  }
  function openSheet(){
    var cs = getComputedStyle(body); el.style.fontFamily = cs.fontFamily; el.style.color = cs.color;
    var ov = document.getElementById('customize-modal-overlay'); if (ov) ov.classList.remove('open');
    el.hidden = false; buildMock(); render();
  }
  function closeSheet(){ el.hidden = true; save(); }
  function changed(){ save(); apply(); render(); if (!el.hidden) buildMock(); else sync(stage.firstChild || document); }
  el.addEventListener('click', function(e){
    var t = e.target, b;
    if ((b = t.closest('[data-bbs]'))){
      var a = b.dataset.bbs;
      if (a === 'x') closeSheet();
      else if (a === 'reset'){ S = { _m:1 }; changed(); }
      else if (a === 'try'){
        if (!document.body.classList.contains('pl-has-track') && get('idle') !== 'on' && !list('inf', INFO).length){ toast('Play something first, or turn on an Info item, then try the bubble.'); return; }
        if (!window.__ppBubble){ toast('The bubble needs the phone layout (Settings > Layout: turn Retro layout off).'); return; }
        tryBack = true; closeSheet(); window.__ppBubble.show();
      }
      return;
    }
    if (t === el){ closeSheet(); return; }
    if ((b = t.closest('[data-tab]'))){ tab = b.dataset.tab; render(); bodyEl.scrollTop = 0; return; }
    if ((b = t.closest('[data-gside]'))){ gside = b.dataset.gside; render(); return; }
    if ((b = t.closest('[data-gsreset]'))){ delete S[gkey(b.dataset.gsreset)]; changed(); return; }
    if ((b = t.closest('[data-preset]'))){ var p = PRESETS.find(function(x){ return x.id === b.dataset.preset; }); if (p){ S = JSON.parse(JSON.stringify(p.v)); S._m = 1; changed(); } return; }
    if ((b = t.closest('.ls-seg[data-k] button'))){ set(b.parentNode.dataset.k, b.dataset.v); changed(); return; }
    if ((b = t.closest('[data-rreset]'))){ set(b.dataset.rreset, OPT[b.dataset.rreset].def); changed(); return; }
    if ((b = t.closest('[data-show]'))){
      var sp = b.dataset.show.split('|'); toggleIn(sp[0], sp[1], sp[0] === 'ex' ? EXTRAS : sp[0] === 'inf' ? INFO : sp[0] === 'iact' ? ACTS : TEXTS.concat(BTNS)); changed(); return; }
    if ((b = t.closest('[data-mv]'))){
      var m = b.dataset.mv.split('|'), items = m[0] === 'ord' ? BTNS : m[0] === 'iord' ? INFO : m[0] === 'iprio' ? ACTS : EXTRAS.slice(1), a2 = orderOf(m[0], items), i = a2.indexOf(m[1]), j = i + (+m[2]);
      if (m[0] === 'iprio'){ var tg = tierGroup(m[1]); j = i; do { j += +m[2]; } while (j >= 0 && j < a2.length && tierGroup(a2[j]) !== tg); }   // moves stay inside the tier
      if (j >= 0 && j < a2.length){ var x = a2[i]; a2[i] = a2[j]; a2[j] = x; S[m[0]] = a2; changed(); }
    }
  });
  // sliders move the preview as the finger moves, without redrawing the sheet under it
  el.addEventListener('input', function(e){
    var r = e.target.closest && e.target.closest('[data-r]'); if (!r) return;
    var o = OPT[r.dataset.r]; set(o.k, r.value); apply();
    var out = r.parentNode.querySelector('output'); if (out) out.textContent = get(o.k) + o.unit;
    var rb = r.parentNode.querySelector('[data-rreset]'); if (rb) rb.disabled = get(o.k) === o.def;
  });
  el.addEventListener('change', function(e){
    var qs = e.target.closest && e.target.closest('[data-qa-slot]');
    if (qs){ var a = Array.isArray(S.qa) ? S.qa.slice(0, QA_N) : []; while (a.length < QA_N) a.push('none'); a[+qs.dataset.qaSlot] = qs.value;
      while (a.length && a[a.length - 1] === 'none') a.pop(); if (a.length) S.qa = a; else delete S.qa; changed(); var st = stage.querySelector('.bb-qa'); if (st){ st._sig = null; qaPaint(st); } return; }
    var g = e.target.closest && e.target.closest('[data-gs]');
    if (g){ var p = g.dataset.gs.split('|'); gset(p[0], p[1], g.value); changed(); return; }
    if (e.target.closest && e.target.closest('[data-r]')){ save(); render(); }
  });
  window.addEventListener('keydown', function(e){ if (e.key === 'Escape' && !el.hidden) closeSheet(); });

  // ---------- ways in: a button in Customize (Settings) and a row in its Layout panel ----------
  function entryRow(){
    var panel = document.getElementById('customize-layout-panel'); if (!panel || panel.querySelector('.bbs-entry')) return;
    var row = document.createElement('div'); row.className = 'ls-entry bbs-entry';
    row.innerHTML = '<div class="ls-entry-ic">' + svg('bubble') + '</div><div><b>Beat Bubble</b><small>The card that opens when you hold the mini player: its shape, look, motion, progress bar and contents.</small></div>' +
      '<button type="button" class="settings-toggle-btn" data-bb-open="1">Open</button>';
    var ls = panel.querySelector('.ls-entry'); if (ls && ls.nextSibling) panel.insertBefore(row, ls.nextSibling); else panel.insertBefore(row, panel.firstChild);
  }
  function gridButton(){
    var grid = document.querySelector('#pw-customize-section .pw-cz-grid'); if (!grid || grid.querySelector('[data-bb-open]')) return;
    var b = document.createElement('button'); b.type = 'button'; b.className = 'pw-cz'; b.dataset.bbOpen = '1';
    b.innerHTML = svg('bubble') + '<span>Bubble</span>'; grid.appendChild(b);
  }
  document.addEventListener('click', function(e){ if (e.target.closest && e.target.closest('[data-bb-open]')) openSheet(); });
  function watch(){
    var panel = document.getElementById('customize-layout-panel');
    if (panel && typeof MutationObserver === 'function') new MutationObserver(function(){ if (!panel.querySelector('.bbs-entry')) entryRow(); }).observe(panel, { childList:true });
    var pane = document.getElementById('sidebar-pane-settings');
    if (pane && typeof MutationObserver === 'function'){ var t = 0; new MutationObserver(function(){ clearTimeout(t); t = setTimeout(gridButton, 80); }).observe(pane, { childList:true }); }
  }
  window.PPBeatBubble = { open: openSheet, close: closeSheet, get: function(){ return JSON.parse(JSON.stringify(S)); } };

  // ---------- the live island (Customize > Beat Bubble > Island) ----------
  // A pill at the top of the screen that shows what is going on: the next alarm, the Pomodoro, a background job, the sleep
  // timer, the music. Two at once split into two bubbles. Other code can add a job: ppBBActivity.set('id', { label, pct, text }).
  var JOBS = {}, islPrev = '', islTimer = 0, infoHidden = !!S.ihide;
  var manual = [null, null], shown = [], curPool = [], flipDir = [0, 0];   // what each side was flipped to, what shows, what could show
  // Nothing loaded and the mini player kept after the Beat Bubble: it is the two-sided info, whatever the info settings say.
  var keptWas = false;
  function kept(){ return body.classList.contains('pl-bb-keep') || body.classList.contains('pl-info-face'); }   // pl-info-face: swipe-up cycle with a song playing (player-layout.js)
  function islOn(){ return kept() || get('island') === 'on'; }
  function setInfoHidden(v){ infoHidden = !!v; if (v) S.ihide = 1; else delete S.ihide; save(); islTick(); }
  function infoToggle(){
    if (get('island') !== 'on'){ toast('Turn on Info bubbles first (Customize > Beat Bubble > Info bubbles).'); return false; }
    setInfoHidden(!infoHidden); toast(infoHidden ? 'Mini player info hidden' : 'Mini player info shown'); return true;
  }
  // The plain swipe down on the mini player: hides the info while it is showing; with nothing to hide it is left alone (it pauses and dismisses, as before).
  function infoSwipeDown(){
    if (kept() || get('island') !== 'on' || infoHidden || !body.classList.contains('bb-info-on')) return false;
    setInfoHidden(true); toast('Info hidden. Bring it back with a gesture, or when something new starts.'); return true;
  }
  window.ppBBActivity = {
    set: function(id, o){ JOBS[id] = { label:String(o && o.label || 'Working'), pct:o && o.pct != null ? Math.max(0, Math.min(100, +o.pct)) : null, text:o && o.text || '', at:Date.now() }; islTick(); },
    clear: function(id){ delete JOBS[id]; islTick(); }
  };
  // Stem splitting, tagging and lyric transcription already draw a progress bar (.ppv-pbar > i): read those, once a second.
  function scanJobs(){
    var seen = {};
    document.querySelectorAll('.ppv-pbar > i').forEach(function(i){
      var p = parseFloat(i.style.width); if (!(p > 0 && p < 100)) return;
      var c = i.parentNode.className, k = /bar-wh/.test(c) ? 'Transcribing lyrics' : /bar-tag/.test(c) ? 'Tagging songs' : 'Splitting stems';
      seen['scan:' + k] = 1; JOBS['scan:' + k] = { label:k, pct:p, text:'', at:Date.now() };
    });
    Object.keys(JOBS).forEach(function(k){ if (k.indexOf('scan:') === 0 && !seen[k]) delete JOBS[k]; });
  }
  function alarmMins(){
    var al = []; try { al = JSON.parse(localStorage.getItem('ppAlarmsV2')) || []; } catch(e){}
    var now = new Date(), best = null; if (!Array.isArray(al)) return null;
    al.forEach(function(a){
      if (!a || a.on === false || !/^\d{1,2}:\d{2}$/.test(a.time || '')) return;
      var hm = a.time.split(':'), days = Array.isArray(a.days) ? a.days : [];
      for (var off = 0; off < 2; off++){
        var d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + off, +hm[0], +hm[1], 0, 0);
        if (d <= now || (days.length && days.indexOf(d.getDay()) < 0)) continue;
        if (!best || d < best) best = d; break;
      }
    });
    return best ? Math.ceil((best - now) / 60000) : null;
  }
  function mmss(ms){ var s = Math.max(0, Math.round(ms / 1000)); return Math.floor(s / 60) + ':' + two(s % 60); }
  function seekPos(){ var r = document.getElementById('seek'), mx = r ? +r.max : 0, v = r ? +r.value : 0; return mx > 0 && isFinite(mx) ? { v:v, mx:mx } : null; }
  function mss(sec){ sec = Math.max(0, Math.round(sec)); return Math.floor(sec / 60) + ':' + two(sec % 60); }
  function hasTrack(){ return body.classList.contains('pl-has-track'); }
  function actNow(id){   // what an activity shows right now, or null when it has nothing
    if (id === 'clock') return { ic:'clock', lab:'Clock', val:clockText(), det:dateText() };
    if (id === 'date'){ var dt = dateText(); return dt ? { ic:'date', lab:'Date', val:dt, det:dt } : null; }
    if (id === 'battery'){ var bt = battText(); return bt ? { ic:'battery', lab:'Battery', val:bt, det:'Battery ' + bt } : null; }
    if (id === 'timeleft'){ var sp = seekPos(); if (!hasTrack() || !sp) return null; var l = mss(sp.mx - sp.v); return { ic:'left', lab:'Left', val:'-' + l, det:l + ' left' }; }
    if (id === 'pos'){ var sq = seekPos(); if (!hasTrack() || !sq) return null; return { ic:'left', lab:'Time', val:mss(sq.v) + ' / ' + mss(sq.mx), det:'Position', pct:sq.v / sq.mx * 100 }; }
    if (id === 'upnext'){
      var Q = window.__ppQueue, A = window.__ppApi; if (!hasTrack() || !Q || !A) return null;
      var up = ((Q.state(1) || {}).up || [])[0], tk = up ? A.tracks()[up.i] : null; if (!tk) return null;
      var nm = tk.title || 'Untitled'; return { ic:'next', lab:'Next', val:nm, det:'Up next: ' + nm };
    }
    if (id === 'lyric'){
      var Ly = window.__ppLyrics && window.__ppLyrics.now ? window.__ppLyrics.now() : null, ln = Ly && (Ly.cur || '').trim(); if (!hasTrack() || !ln) return null;
      return { ic:'note', lab:'Lyric', val:ln, det:ln };
    }
    if (id === 'speed'){ var spl = document.getElementById('speed-label'), sv2 = spl ? spl.textContent.trim() : ''; return sv2 ? { ic:'speed', lab:'Speed', val:sv2, det:'Playback speed ' + sv2 } : null; }
    if (id === 'vol'){ var vr = document.getElementById('volume'); if (!vr) return null; var vv = Math.round(+vr.value || 0); return { ic:'vol', lab:'Volume', val:vv + '%', det:'Volume ' + vv + '%', pct:vv }; }
    if (id === 'qpos'){ var A2 = window.__ppApi; if (!hasTrack() || !A2) return null; var n = A2.tracks().length, ci = A2.currentIndex(); return ci >= 0 && n ? { ic:'queue', lab:'Queue', val:(ci + 1) + ' / ' + n, det:'Song ' + (ci + 1) + ' of ' + n } : null; }
    if (id === 'alarm'){ var at = alarmText(); if (at === 'No alarm') return null; return { ic:'alarm', lab:'Alarm', val:at.split(' · ')[0], det:at }; }
    if (id === 'pomo'){
      var p = null; try { p = JSON.parse(localStorage.getItem('ppPomoV1')); } catch(e){}
      var f = !p || p.ph === 'focus';
      if (p && p.run && p.end > Date.now()){ var t = mmss(p.end - Date.now()); return { ic:'clock', lab:f ? 'Focus' : 'Break', val:t, det:(f ? 'Focus' : 'Break') + ' · ' + t + ' left' }; }
      if (p && p.left != null) return { ic:'clock', lab:f ? 'Focus' : 'Break', val:'Paused', det:(f ? 'Focus' : 'Break') + ' paused · ' + mmss(p.left) + ' left' };
      return null;   // idle: nothing to show
    }
    if (id === 'job'){
      var k = Object.keys(JOBS).sort(function(a, b){ return JOBS[b].at - JOBS[a].at; })[0]; if (!k) return null; var j = JOBS[k];
      var v = j.pct != null ? Math.round(j.pct) + '%' : (j.text || '…'); return { ic:'left', lab:j.label, val:v, det:j.label + (j.pct != null ? ' · ' + Math.round(j.pct) + '%' : '') + (j.text ? ' · ' + j.text : ''), pct:j.pct };
    }
    if (id === 'sleep'){ var s = sleepText(); if (s === 'Sleep off') return null; return { ic:'sleep', lab:'Sleep', val:s, det:'Sleep timer · ' + s }; }
    if (id === 'music'){
      var pb = document.getElementById('play-btn'); if (!pb || pb.getAttribute('aria-label') !== 'Pause' || !document.body.classList.contains('pl-has-track')) return null;
      var T = document.getElementById('np-title'), img = miniImg();
      return { ic:'music', lab:'Playing', val:'', det:(T && T.textContent.trim()) || 'Playing', art:img && img.getAttribute('src') };
    }
    return null;
  }
  // The info lives inside the mini player (#pl-mini-info) and shares its row with the song. One activity = one pill; two
  // split the slot into two stacked pills. Pills are built once and then only their text changes, so nothing replays its
  // pop-in animation on each tick (this used to rebuild the whole island every second).
  function slotEl(){ return document.getElementById('pl-mini-info'); }
  function makePill(a){
    var p = document.createElement('div'); p.className = 'bbi-pill'; p.dataset.a = a.id;
    p.innerHTML = '<span class="bbi-lead"></span><span class="bbi-trail"></span><i class="bbi-bar"><i></i></i><span class="bbi-dots"></span>';
    return p;
  }
  function fillPill(p, a){
    var lead = get('ilead'), trail = get('itrail');
    var ld = lead === 'none' ? 'n' : lead + ':' + a.ic + ':' + a.lab, tr = trail === 'value' ? a.val : '';
    var L = p.firstChild, T = p.children[1], B = p.children[2], D = p.children[3];
    if (p._ld !== ld){ p._ld = ld; p.dataset.lead = lead; L.innerHTML = lead === 'none' ? '' : (lead === 'icon' ? chipIcon(a.ic) : '') + '<em>' + esc(a.lab) + '</em>'; }
    if (p._tr !== tr){ p._tr = tr; T.textContent = tr; p.dataset.long = tr.length > 14 ? '1' : ''; }
    var title = a.det || ''; if (p.title !== title) p.title = title;
    var w = a.pct != null ? a.pct + '%' : ''; if (p._w !== w){ p._w = w; B.style.display = w ? '' : 'none'; B.firstChild.style.width = w || '0'; }
    // little dots: how many other things this side can flip to, and which one it is on
    var dk = a.n > 1 ? a.n + ':' + a.i : '';
    if (p._dk !== dk){
      p._dk = dk; p.classList.toggle('alt', !!dk);
      var k = Math.min(a.n, 4), act = a.n <= 4 ? a.i : Math.round(a.i * (k - 1) / (a.n - 1)), h = '';
      if (dk) for (var q = 0; q < k; q++) h += '<b' + (q === act ? ' class="on"' : '') + '></b>';
      D.innerHTML = h;
    }
  }
  // ---- what shows, and on which side ----
  function buzz(){ try { if (navigator.vibrate && get('haptics') === 'on') navigator.vibrate(6); } catch(e){} }
  // The saved order, but the two basics picked in the studio go first among the basics.
  function prioOrder(){
    var base = orderOf('iprio', ACTS).map(function(x){ return x; }), pin = [], bl = get('bleft'), br = get('bright');
    if (bl !== 'auto') pin.push(bl); if (br !== 'auto' && pin.indexOf(br) < 0) pin.push(br);
    return pin.concat(base.filter(function(x){ return pin.indexOf(x) < 0; }));
  }
  function enabledAct(id){ return inList('iact', id) || id === get('bleft') || id === get('bright'); }
  function tierOf(id){
    if (id === 'alarm'){ var m = alarmMins(); return m != null && m <= 720 ? 0 : 2; }   // an alarm is only urgent when it is near
    return T_EVENT.indexOf(id) >= 0 ? 0 : T_SONG.indexOf(id) >= 0 ? 1 : 2;
  }
  function pickSides(pool, n){
    var ids = pool.map(function(a){ return a.id; }), out = [null, null], s, i;
    for (s = 0; s < n; s++){ var m = manual[s]; if (m && ids.indexOf(m) >= 0 && m !== out[1 - s]) out[s] = m; }
    for (s = 0; s < n; s++){ if (out[s]) continue; for (i = 0; i < ids.length; i++){ if (out.indexOf(ids[i]) < 0){ out[s] = ids[i]; break; } } }
    return out.slice(0, n).filter(Boolean).map(function(id){ return pool[ids.indexOf(id)]; });
  }
  // what a side can flip to: everything that has something to show, except what the other side is showing
  function altIds(s){
    var other = shown.length > 1 ? shown[1 - s] : null;
    return curPool.filter(function(a){ return a.id !== other; }).map(function(a){ return a.id; });
  }
  function flipSide(s, dir){
    if (!islOn() || (infoHidden && !kept()) || !curPool.length) return false;
    var alts = altIds(s), i = alts.indexOf(shown[s]); if (alts.length < 2 || i < 0) return false;   // nothing else to show: not a flip
    if (shown.length > 1) manual[1 - s] = shown[1 - s];   // the other side stays exactly as it is
    manual[s] = alts[(i + (dir < 0 ? -1 : 1) + alts.length) % alts.length]; flipDir[s] = dir < 0 ? -1 : 1;
    buzz(); islTick(); return true;
  }
  function pin(s, id){ var o = 1 - s; if (shown.length > 1 && shown[o] === id) manual[o] = shown[s]; manual[s] = id; }
  // Which info a finger is on: the bubble that is showing under it. Only a press on no bubble at all (outside them, or in the
  // gap between two) is "none", and a swipe up from there goes to Up next. (The middle third of the filled bar used to count as
  // none even with a bubble showing under the finger, so a hold or swipe there did the mini player's own thing.)
  function cellAt(x, y){
    var slot = slotEl(); if (!slot || !shown.length) return null;
    var el = document.elementFromPoint(x, y), p = el && el.closest ? el.closest('.bbi-pill') : null;
    return p && slot.contains(p) ? p : null;
  }
  function islTick(){
    var slot = slotEl();
    if (!islOn() || !slot){
      if (slot && slot.firstChild){ slot.textContent = ''; slot.className = ''; slot.removeAttribute('data-n'); }
      ['bb-info-on', 'pl-info-only'].forEach(function(c){ if (body.classList.contains(c)) body.classList.remove(c); });   // removing a class that isn't there still wakes the body observer, which calls this again: an endless loop
      clearInterval(islTimer); islTimer = 0; closePanel(); return;
    }
    if (!islTimer) islTimer = setInterval(islTick, 1000);
    if (inList('iact', 'job')) scanJobs();
    var acts = [];
    prioOrder().forEach(function(id){ if (id === 'music' || !enabledAct(id)) return; var a = actNow(id); if (a){ a.id = id; acts.push(a); } });   // only what has something to say
    if (acts.some(function(a){ return a.id === 'pos'; })) acts = acts.filter(function(a){ return a.id !== 'timeleft'; });   // the position already says how much is left
    acts.forEach(function(a, i){ a.t = tierOf(a.id); a.o = i; });
    acts.sort(function(x, y){ return x.t - y.t || x.o - y.o; });
    if (!acts.length && get('ivis') === 'always') acts.push({ id:'clock', ic:'clock', lab:'Now', val:clockText(), det:dateText() + ' · ' + clockText(), t:2, o:0 });
    // something new started (an alarm, the timer, a job): bring hidden info back, and forget what the sides were flipped to. Steady things never do.
    var EV = { alarm:1, pomo:1, job:1, sleep:1 }, evs = acts.filter(function(a){ return EV[a.id] && a.t === 0; }).map(function(a){ return a.id; }).join(',');
    if (evs !== islPrev){
      var was = islPrev ? islPrev.split(',') : [];
      if (evs && evs.split(',').some(function(x){ return was.indexOf(x) < 0; })){ manual = [null, null]; if (infoHidden){ infoHidden = false; delete S.ihide; save(); } }
      islPrev = evs;
    }
    if (kept()) ['clock','date','battery'].forEach(function(id){
      if (acts.length >= 2 && id !== 'clock') return; if (acts.some(function(a){ return a.id === id; })) return;
      var a = actNow(id); if (a){ a.id = id; acts.push(a); }
    });
    if (infoHidden && !kept()) acts = [];
    var pick = pickSides(acts, kept() || get('split') === 'split' ? 2 : 1);
    curPool = acts; shown = pick.map(function(a){ return a.id; });
    var keep = {};
    pick.forEach(function(a, s){
      keep[a.id] = 1;
      var alts = altIds(s); a.n = alts.length; a.i = Math.max(0, alts.indexOf(a.id));
      var p = slot.querySelector('.bbi-pill[data-a="' + a.id + '"]');
      if (!p){
        p = makePill(a); p.classList.add('new'); if (flipDir[s]) p.classList.add(flipDir[s] > 0 ? 'up' : 'down');
        slot.appendChild(p); setTimeout(function(){ p.classList.remove('new', 'up', 'down'); }, 600);
      }
      flipDir[s] = 0; p.dataset.s = s; fillPill(p, a);
      if (slot.children[s] !== p) slot.insertBefore(p, slot.children[s] || null);
    });
    Array.prototype.slice.call(slot.children).forEach(function(p){ if (!keep[p.dataset.a]) p.remove(); });
    slot.classList.toggle('two', pick.length > 1);
    panelTick();
    slot.dataset.n = pick.length;
    body.classList.toggle('bb-info-on', acts.length > 0);
    body.classList.toggle('pl-info-only', acts.length > 0 && (kept() || get('iall') === 'on'));
  }

  // ---------- the panel that opens from an info bubble: more detail, and things to change ----------
  var panelRoot = null, panelId = '', panelCtl = '', panelSide = 0, panelAt = 0, lastDown = 0;
  window.addEventListener('pointerdown', function(){ lastDown = Date.now(); }, true);
  window.addEventListener('touchstart', function(){ lastDown = Date.now(); }, true);
  var PTITLE = { alarm:'Alarms', pomo:'Pomodoro', sleep:'Sleep timer', job:'Background jobs', clock:'Clock', date:'Date', battery:'Battery', timeleft:'Time left', pos:'Position in the song', upnext:'Up next', lyric:'Lyrics', speed:'Playback speed', vol:'Volume', qpos:'Queue' };
  function pad2(n){ return (n < 10 ? '0' : '') + n; }
  function pb(label, op, on, cls){ return '<button type="button" class="bbx-b' + (on ? ' on' : '') + (cls ? ' ' + cls : '') + '" data-bbx="' + op + '">' + label + '</button>'; }
  function pseg(label, key){   // a choice from this studio's own options, shown as buttons
    var o = OPT[key], v = get(key);
    return '<div class="bbx-row"><span>' + esc(label) + '</span><div class="bbx-seg">' + o.c.map(function(c){ return pb(esc(c[1]), 'set|' + key + '|' + c[0], c[0] === v); }).join('') + '</div></div>';
  }
  function transport(){
    var sh = document.getElementById('shuffle-btn'), rp = document.getElementById('repeat-btn');
    return '<div class="bbx-row bbx-tr">' + pb('Previous', 'btn|prev-btn') + pb('Next', 'btn|next-btn') + pb('Shuffle', 'btn|shuffle-btn', sh && sh.classList.contains('active')) + pb('Repeat', 'btn|repeat-btn', rp && rp.classList.contains('active')) + '</div>';
  }
  var calOff = 0;
  function fmin(ms){ var m = Math.round(ms / 60000); return m >= 60 ? Math.floor(m / 60) + 'h ' + (m % 60) + 'm' : m + 'm'; }
  function stat(label, v){ return '<div class="bbx-stat"><b>' + esc(v) + '</b><span>' + esc(label) + '</span></div>'; }
  function step(label, op, val, big){ return '<div class="bbx-row"><span>' + esc(label) + '</span><div class="bbx-seg">' + pb(big ? '-' + big : '-1', op + '|-' + (big || 1)) + '<b class="bbx-n">' + esc(val) + '</b>' + pb(big ? '+' + big : '+1', op + '|' + (big || 1)) + '</div></div>'; }
  function qlist(){
    var Q = window.__ppQueue, A = window.__ppApi, ups = Q ? ((Q.state(8) || {}).up || []) : [];
    return A ? ups.map(function(u, pos){ var t = A.tracks()[u.i]; return t ? { pos:pos, name:t.title || 'Untitled', by:t.artist || '', pick:u.k != null } : null; }).filter(Boolean) : [];
  }
  function calHTML(){
    var n = new Date(), d = new Date(n.getFullYear(), n.getMonth() + calOff, 1), mo = d.getMonth(), yr = d.getFullYear(), first = d.getDay(), days = new Date(yr, mo + 1, 0).getDate(), h = '';
    var names = ['S','M','T','W','T','F','S'].map(function(x){ return '<i class="h">' + x + '</i>'; }).join('');
    for (var i = 0; i < first; i++) names += '<i></i>';
    for (var k = 1; k <= days; k++) names += '<i' + (calOff === 0 && k === n.getDate() ? ' class="t"' : '') + '>' + k + '</i>';
    var title = ''; try { title = d.toLocaleDateString([], { month:'long', year:'numeric' }); } catch(e){}
    var doy = Math.floor((new Date(n.getFullYear(), n.getMonth(), n.getDate()) - new Date(n.getFullYear(), 0, 0)) / 864e5), left = (new Date(n.getFullYear(), 11, 31).getTime() - new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime()) / 864e5;
    return '<div class="bbx-row bbx-calh">' + pb('Prev', 'cal|-1') + '<b>' + esc(title) + '</b>' + pb('Next', 'cal|1') + '</div><div class="bbx-cal">' + names + '</div>' +
      '<div class="bbx-stats">' + stat('day of the year', String(doy)) + stat('days left this year', String(Math.round(left))) + '</div>' + (calOff ? '<div class="bbx-row">' + pb('Back to this month', 'cal|0') + '</div>' : '');
  }
  function quick(){ return '<div class="bbx-row bbx-q">' + pb('Focus now', 'qk|focus') + pb('Sleep 30m', 'qk|sleep') + pb('New alarm', 'al|add') + '</div>'; }
  function ctlHTML(id){
    var P = window.ppPend, h = '';
    if (id === 'alarm'){
      if (!P || P.off) return '<p class="bbx-note">Alarms are switched off in Lite mode.</p>';
      var als = P.alarms();
      if (!als.length) h += '<p class="bbx-note">No alarms yet.</p>';
      als.slice(0, 6).forEach(function(a){
        var q = a.time.split(':'), t = pad2(+q[0] || 0) + ':' + pad2(+q[1] || 0), rin = a.on && a.at ? 'rings in ' + fmin(a.at - Date.now()) : 'off';
        h += '<div class="bbx-al' + (a.on ? '' : ' off') + '"><input type="time" value="' + t + '" data-bbx-time="' + a.id + '" aria-label="Alarm time"><span class="bbx-aln">' + esc((a.label || a.days) + ' · ' + rin) + '</span>' +
          pb('-1h', 'al|shift|' + a.id + '|-60') + pb('-5', 'al|shift|' + a.id + '|-5') + pb('+5', 'al|shift|' + a.id + '|5') + pb('+1h', 'al|shift|' + a.id + '|60') + pb(a.on ? 'On' : 'Off', 'al|tog|' + a.id, a.on) + '</div>';
      });
      if (als.length > 6) h += '<p class="bbx-note">+ ' + (als.length - 6) + ' more in the Pendulum tab.</p>';
      return h + '<div class="bbx-row">' + pb('+ New alarm', 'al|add') + pb('Open alarms', 'op|alarms') + pb('Start focus', 'qk|focus') + '</div>';
    }
    if (id === 'pomo'){
      if (!P || P.off) return '<p class="bbx-note">The Pomodoro is switched off in Lite mode.</p>';
      var q2 = P.pomo(), s = q2.s, dots = '';
      for (var r = 0; r < q2.every; r++) dots += '<i' + (r < q2.round % q2.every + (q2.ph === 'focus' ? 0 : 0) ? ' class="on"' : '') + '></i>';
      return '<div class="bbx-big" data-lv="pomoT"></div><div class="bbx-prog"><i data-lv="pomoP"></i></div>' +
        '<div class="bbx-dots" aria-label="Round">' + dots + '<span>' + esc(q2.name) + ', round ' + (q2.round % q2.every + 1) + ' of ' + q2.every + ', then ' + esc(q2.next.toLowerCase()) + '</span></div>' +
        '<div class="bbx-row">' + [['focus', 'Focus'], ['short', 'Short break'], ['long', 'Long break']].map(function(x){ return pb(x[1], 'po|phase|' + x[0], q2.ph === x[0], q2.run ? 'dis' : ''); }).join('') + '</div>' +
        '<div class="bbx-row">' + pb(q2.run ? 'Pause' : q2.paused ? 'Carry on' : 'Start', 'po|go', true) + pb('Skip', 'po|skip') + pb('Reset', 'po|reset') + pb('Restart cycle', 'po|cycle') + '</div>' +
        '<div class="bbx-row"><span>Working on</span><input type="text" maxlength="80" value="' + esc(q2.task) + '" placeholder="What are you focusing on?" data-bbx-task="1" aria-label="Task"></div>' +
        '<div class="bbx-stats">' + stat('today', q2.today + (q2.goal ? ' / ' + q2.goal : '')) + stat('focused today', fmin(q2.todayMs)) + stat('this week', fmin(q2.weekMs)) + stat('day streak', String(q2.streak)) + '</div>' +
        step('Focus (min)', 'ps|focus', s.focus, 5) + step('Short break (min)', 'ps|short', s.short) + step('Long break (min)', 'ps|long', s.long, 5) + step('Long break after', 'ps|every', s.every + ' rounds') + step('Daily goal', 'ps|goal', s.goal || 'none') +
        '<div class="bbx-row"><span>Start next round by itself</span><div class="bbx-seg">' + pb('On', 'pa|1', s.auto) + pb('Off', 'pa|0', !s.auto) + '</div></div>' +
        '<div class="bbx-row">' + pb('Open Pomodoro tab', 'op|pomo') + '</div>';
    }
    if (id === 'sleep'){
      var on = sleepText() !== 'Sleep off';
      h = '<div class="bbx-grid">' + [5, 10, 15, 20, 30, 45, 60, 90].map(function(m){ return pb(m + 'm', 'sl|' + m); }).join('') + '</div>' +
        '<div class="bbx-row">' + pb('End of this song', 'sl|track') + (on ? pb('+5 min', 'sl|ext|5') + pb('+15 min', 'sl|ext|15') + pb('Stop timer', 'sl|off', false, 'warn') : '') + '</div>' +
        '<div class="bbx-row"><span>Custom</span><input type="number" min="1" max="720" value="25" inputmode="numeric" data-bbx-custom="1" aria-label="Minutes"><span>min</span>' + pb('Start', 'sl|custom', true) + '</div>' +
        '<div class="bbx-row"><span>Stop at</span><input type="time" data-bbx-at="1" aria-label="Stop at this time">' + pb('Set', 'sl|at', true) + '</div>';
      return h;
    }
    if (id === 'clock') return '<div class="bbx-big">' + esc(clockText()) + '</div>' + pseg('Format', 'clock24') + pseg('Seconds', 'secs') + '<div class="bbx-stats">' + stat('next alarm', alarmText()) + stat('sleep timer', sleepText()) + '</div>' + quick();
    if (id === 'date') return calHTML() + quick();
    if (id === 'timeleft' || id === 'pos'){
      var sp = seekPos(), rp = document.getElementById('repeat-btn');
      return '<input type="range" class="bbx-rng" data-live="seek" min="0" max="100" step="1" aria-label="Position in the song"><div class="bbx-row">' + pb('-30s', 'sk|-30') + pb('-10s', 'sk|-10') + pb('Restart', 'sk|start') + pb('+10s', 'sk|10') + pb('+30s', 'sk|30') + '</div>' +
        '<div class="bbx-row">' + [0, 25, 50, 75].map(function(x){ return pb(x + '%', 'sk|pct|' + x); }).join('') + '</div>' +
        (sp ? '<div class="bbx-stats">' + stat('elapsed', mss(sp.v)) + stat('left', mss(sp.mx - sp.v)) + stat('length', mss(sp.mx)) + '</div>' : '') +
        '<div class="bbx-row">' + pb('Previous', 'btn|prev-btn') + pb('Next', 'btn|next-btn') + pb('Repeat', 'btn|repeat-btn', rp && rp.classList.contains('active')) + '</div>';
    }
    if (id === 'upnext' || id === 'qpos'){
      var L = qlist(), A2 = window.__ppApi, n = A2 ? A2.tracks().length : 0, ci = A2 ? A2.currentIndex() : -1;
      return (ci >= 0 ? '<p class="bbx-note">Song ' + (ci + 1) + ' of ' + n + '. Tap a song to jump to it.</p>' : '') +
        (L.length ? '<div class="bbx-qs">' + L.slice(0, 8).map(function(x){ return '<button type="button" class="bbx-qi" data-bbx="qj|' + x.pos + '"><b>' + (x.pos + 1) + '</b><span>' + esc(x.name) + (x.by ? '<small>' + esc(x.by) + '</small>' : '') + '</span>' + (x.pick ? '<em>Added by you</em>' : '') + '</button>'; }).join('') + '</div>' : '<p class="bbx-note">Nothing up next.</p>') +
        transport() + '<div class="bbx-row">' + pb('Open the queue', 'qk|queue') + '</div>';
    }
    if (id === 'lyric') return '<div class="bbx-ly"><b data-lv="lyc"></b><span data-lv="lyn"></span></div>' + pseg('Size', 'lysz') + pseg('Weight', 'lyw') + pseg('Lines', 'lyr') + pseg('On the player', 'lyo');
    if (id === 'speed'){
      var sl = document.getElementById('speed-slider'), cur = sl ? +sl.value : 1;
      return '<div class="bbx-big">' + (Math.round(cur * 100) / 100) + 'x</div><div class="bbx-grid">' + [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 3].map(function(v){ return pb(v + 'x', 'sp|' + v, Math.abs(cur - v) < 0.01); }).join('') + '</div>' +
        '<div class="bbx-row">' + pb('-0.05', 'sp|d|-0.05') + pb('-0.25', 'sp|d|-0.25') + pb('Reset 1x', 'sp|1') + pb('+0.25', 'sp|d|0.25') + pb('+0.05', 'sp|d|0.05') + '</div>';
    }
    if (id === 'vol') return '<input type="range" class="bbx-rng" data-live="vol" min="0" max="100" step="1" aria-label="Volume"><div class="bbx-row">' + [0, 25, 50, 75, 100].map(function(x){ return pb(x + '%', 'vo|set|' + x); }).join('') + '</div><div class="bbx-row">' + pb('-10', 'vo|-10') + pb('Mute', 'vo|mute') + pb('+10', 'vo|10') + '</div>';
    if (id === 'battery'){
      if (!batt) return '<p class="bbx-note">The phone does not share its battery here.</p>';
      var lv = Math.round(batt.level * 100), est = battEstimate(), full = batt.charging && lv >= 100;
      var when = full ? 'Charged' : est && est.rate ? (est.over ? 'over ' : est.src === 'learned' ? 'about ' : '') + bFmt(est.ms) : 'Estimating\u2026';
      return '<div class="bbx-big">' + lv + '%</div><div class="bbx-prog"><i style="width:' + lv + '%"></i></div><div class="bbx-stats">' + stat('state', batt.charging ? 'Charging' : 'On battery') + stat(batt.charging ? 'until full' : 'time left', when) +
        (est && est.rate && !full ? stat(batt.charging ? 'charging pace' : 'use right now', (est.rate < 10 ? Math.round(est.rate * 10) / 10 : Math.round(est.rate)) + '% an hour') : '') + '</div>' +
        '<p class="bbx-note">' + (full ? 'It keeps updating while this is open.' : !est || !est.rate ? 'Measured from how fast your battery really ' + (batt.charging ? 'fills' : 'drops') + '. It shows a time once the level has moved 2%.'
          : est.src === 'learned' ? 'From how fast your battery ' + (batt.charging ? 'charged' : 'drained') + ' before; it switches to the current pace once the level has moved 2%.'
          : 'From how fast your battery has really ' + (batt.charging ? 'charged' : 'drained') + ' lately. It keeps updating while this is open.') + '</p>';
    }
    if (id === 'job'){
      var ks = Object.keys(JOBS);
      return ks.length ? ks.map(function(k){ var j = JOBS[k], pc = j.pct != null ? Math.round(j.pct) : null; return '<div class="bbx-job"><div><b>' + esc(j.label) + '</b><span>' + (pc != null ? pc + '%' : esc(j.text || 'Working')) + '</span></div>' + (pc != null ? '<div class="bbx-prog"><i style="width:' + pc + '%"></i></div>' : '') + (j.text && pc != null ? '<small>' + esc(j.text) + '</small>' : '') + '</div>'; }).join('') + '<p class="bbx-note">These run in the background. Leave this open or close it; they keep going.</p>' : '<p class="bbx-note">Nothing running.</p>';
    }
    return '';
  }
  function panelRootEl(){
    if (panelRoot) return panelRoot;
    panelRoot = document.createElement('div'); panelRoot.id = 'bbx'; panelRoot.hidden = true;
    panelRoot.innerHTML = '<div class="bbx-scrim" data-bbx="close"></div><div class="bbx-card" role="dialog" aria-label="Details"><div class="bbx-head"><span class="bbx-ic"></span><b class="bbx-title"></b><span class="bbx-val"></span>' +
      '<button type="button" class="bbx-x" data-bbx="close" aria-label="Close">' + svg('x') + '</button></div><div class="bbx-det"></div><div class="bbx-jump"></div><div class="bbx-ctl"></div></div>';
    body.appendChild(panelRoot);
    panelRoot.addEventListener('click', function(e){
      var b = e.target.closest('[data-bbx]'); if (!b) return; var a = b.dataset.bbx.split('|'), P = window.ppPend, g = function(id){ return document.getElementById(id); };
      try {
        if (a[0] === 'close'){ var okc = panelAt < lastDown && Date.now() - panelAt > 600; plog('close tapped on ' + (e.target.className || e.target.tagName) + ' after ' + (Date.now() - panelAt) + 'ms: ' + (okc ? 'closing' : 'IGNORED (same press)')); if (okc) closePanel(); }   // the click that ends the press that opened the card lands on the scrim: ignore it, however long the hold was
        else if (a[0] === 'al' && P){ if (a[1] === 'tog') P.alarmToggle(a[2]); else if (a[1] === 'shift') P.alarmShift(a[2], +a[3]); else if (a[1] === 'add'){ P.alarmAdd(); toast('New alarm added at 07:30. Set its time here.'); } }
        else if (a[0] === 'po' && P){ if (a[1] === 'phase' && P.pomo().run) toast('Pause first to change the phase.'); else P.pomoDo(a[1], a[2]); }
        else if (a[0] === 'ps' && P){ var pm = P.pomo(); P.pomoSet(a[1], (pm.s[a[1]] || 0) + (+a[2])); }
        else if (a[0] === 'pa' && P) P.pomoSet('auto', a[1] === '1');
        else if (a[0] === 'op' && P){ closePanel(); P.open(a[1]); }
        else if (a[0] === 'cal') calOff = a[1] === '0' ? 0 : calOff + (+a[1]);
        else if (a[0] === 'qj'){ var QQ = window.__ppQueue; if (QQ && QQ.jumpAt) QQ.jumpAt(+a[1]); }
        else if (a[0] === 'qk'){
          if (a[1] === 'focus' && P){ var pq = P.pomo(); if (pq.ph !== 'focus' && !pq.run) P.pomoDo('phase', 'focus'); if (!pq.run) P.pomoDo('go'); toast('Focus started.'); }
          else if (a[1] === 'sleep'){ var d3 = document.getElementById('sleep-dropdown'), b3 = d3 && d3.querySelector('[data-sleep="30"]'); if (b3) b3.click(); }
          else if (a[1] === 'queue'){ var GQ = window.__ppApi && window.__ppApi.gestureActions ? window.__ppApi.gestureActions() : null; closePanel(); if (GQ && GQ.openQueue) GQ.openQueue.run(); }
        }
        else if (a[0] === 'sl'){
          var dd = document.getElementById('sleep-dropdown'), btn = null;
          if (a[1] === 'ext') btn = dd && dd.querySelector('[data-ext="' + a[2] + '"]');
          else if (a[1] === 'custom'){ var n = panelRoot.querySelector('[data-bbx-custom]'), c = g('sleep-custom'); if (n && c){ c.value = n.value; btn = g('sleep-custom-go'); } }
          else if (a[1] === 'at'){ var t = panelRoot.querySelector('[data-bbx-at]'), at = g('sleep-at'); if (t && at && t.value){ at.value = t.value; btn = g('sleep-at-go'); } else toast('Pick a time first.'); }
          else btn = dd && dd.querySelector('[data-sleep="' + a[1] + '"]');
          if (btn) btn.click();
        }
        else if (a[0] === 'sk'){ var r = g('seek'); if (r){ var mx = +r.max || 0; r.value = a[1] === 'start' ? 0 : a[1] === 'pct' ? mx * (+a[2]) / 100 : Math.max(0, Math.min(mx, (+r.value || 0) + (+a[1]))); r.dispatchEvent(new Event('input', { bubbles:true })); r.dispatchEvent(new Event('change', { bubbles:true })); } }
        else if (a[0] === 'sp'){ var sl = g('speed-slider'); if (sl){ sl.value = a[1] === 'd' ? Math.max(+sl.min || 0.1, Math.min(+sl.max || 10, (+sl.value || 1) + (+a[2]))).toFixed(2) : a[1]; sl.dispatchEvent(new Event('input', { bubbles:true })); sl.dispatchEvent(new Event('change', { bubbles:true })); } }
        else if (a[0] === 'vo'){ var vr = g('volume'); if (vr){ if (a[1] === 'set'){ vr.value = a[2]; vr.dispatchEvent(new Event('input', { bubbles:true })); } else if (a[1] === 'mute'){ var GA = window.__ppApi && window.__ppApi.gestureActions ? window.__ppApi.gestureActions() : null; if (GA && GA.mute) GA.mute.run(); } else { vr.value = Math.max(0, Math.min(100, (+vr.value || 0) + (+a[1]))); vr.dispatchEvent(new Event('input', { bubbles:true })); } } }
        else if (a[0] === 'go'){ pin(panelSide, a[1]); openPanel(a[1], panelSide); islTick(); }   // jump straight to another piece of info
        else if (a[0] === 'btn'){ var rb = g(a[1]); if (rb) rb.click(); }
        else if (a[0] === 'set'){ set(a[1], a[2]); save(); apply(); }
      } catch(err){ if (typeof ppCaught === 'function') ppCaught(err); }
      setTimeout(function(){ islTick(); panelTick(true); }, 60);
    });
    panelRoot.addEventListener('change', function(e){
      var t = e.target, P = window.ppPend; if (t.dataset && t.dataset.bbxTask && P){ P.pomoTask(t.value); return; } if (t.dataset && t.dataset.bbxTime && P){ P.alarmTime(t.dataset.bbxTime, t.value); setTimeout(function(){ islTick(); panelTick(true); }, 60); }
    });
    panelRoot.addEventListener('input', function(e){
      var t = e.target, live = t.dataset && t.dataset.live; if (!live) return;
      var src = document.getElementById(live === 'seek' ? 'seek' : 'volume'); if (!src) return;
      src.value = live === 'seek' ? t.value : t.value; src.dispatchEvent(new Event('input', { bubbles:true }));
    });
    panelRoot.addEventListener('pointerdown', function(e){ if (e.target.dataset && e.target.dataset.live) e.target._d = 1; });
    panelRoot.addEventListener('pointerup', function(e){ if (e.target.dataset && e.target.dataset.live){ e.target._d = 0; var live = e.target.dataset.live; if (live === 'seek'){ var r = document.getElementById('seek'); if (r) r.dispatchEvent(new Event('change', { bubbles:true })); } } });
    window.addEventListener('keydown', function(e){ if (e.key === 'Escape' && panelRoot && !panelRoot.hidden) closePanel(); });
    return panelRoot;
  }
  function openPanel(id, s){
    panelSide = +s || 0;
    if (!PTITLE[id]) return; panelAt = Date.now(); var el = panelRootEl(); panelId = id; panelCtl = '\u0000'; el.hidden = false;
    el.querySelector('.bbx-title').textContent = PTITLE[id]; panelTick(true);
    // log what is really on screen, a frame later: asked to open is not the same as showing
    requestAnimationFrame(function(){ requestAnimationFrame(function(){
      var c = el.querySelector('.bbx-card'), b = c && c.getBoundingClientRect(), vis = !el.hidden && panelId === id && b && b.height > 0 && b.bottom > 0 && b.top < innerHeight;
      plog(vis ? 'panel ' + id + ' showing' : 'Info card for ' + (PTITLE[id] || id) + ' did not show (' + (el.hidden || panelId !== id ? 'it closed again at once' : 'off screen or no height') + ')', !vis);
    }); });
    // Opened by a hold: the finger is still down, so the scrim is under it. Keep the scrim from seeing that press (or its release / click)
    // until the finger is up and a moment has passed, so the same press can never close the card it just opened.
    var scrim = el.querySelector('.bbx-scrim'), t0 = panelAt;
    if (scrim){
      scrim.style.pointerEvents = 'none';
      var back = function(){ ['pointerup','pointercancel','touchend','touchcancel'].forEach(function(n){ window.removeEventListener(n, onUp, true); }); setTimeout(function(){ scrim.style.pointerEvents = ''; }, 400); };
      var onUp = function(){ back(); };
      ['pointerup','pointercancel','touchend','touchcancel'].forEach(function(n){ window.addEventListener(n, onUp, true); });
      setTimeout(function(){ if (panelAt === t0 && scrim.style.pointerEvents === 'none' && Date.now() - lastDown > 700) back(); }, 1500);   // safety: never leave it dead
    }
  }
  // The error log is for errors: the step-by-step trace of a hold goes there only with localStorage ppHoldDebug = '1'.
  function plog(m, fail){ try { if (window.ppErrorLog && (fail || localStorage.getItem('ppHoldDebug') === '1')) window.ppErrorLog.add('hold', m, 'panel'); } catch(e){} }
  function closePanel(){
    if (panelRoot && !panelRoot.hidden){ var st = ''; try { st = String(new Error().stack || '').split('\n').slice(2, 5).map(function(x){ return x.trim().replace(/^at\s+/, ''); }).join(' < '); } catch(e){} plog('panel CLOSED after ' + (Date.now() - panelAt) + 'ms by: ' + st); }
    if (panelRoot) panelRoot.hidden = true; panelId = ''; panelCtl = '';
  }
  // Runs every second with the ticker: the heading and the sliders follow the player; the controls are redrawn only when they changed.
  function panelTick(force){
    if (!panelRoot || panelRoot.hidden || !panelId) return;
    // Same rule as the info itself (islTick, flipSide): hidden info still shows while the bar is "kept" (the info face, or nothing playing),
    // so a hidden flag alone must not close a panel opened from a pill that is on screen.
    var why = !islOn() ? 'info bubbles are off' : (infoHidden && !kept()) ? 'info is hidden' : body.hasAttribute('data-pl-player') ? 'full player is open' : body.classList.contains('bb-open') ? 'the Beat Bubble is open' : '';
    if (why){ plog('panelTick closing because ' + why); closePanel(); return; }
    var a = actNow(panelId), el = panelRoot, ic = el.querySelector('.bbx-ic'), val = el.querySelector('.bbx-val'), det = el.querySelector('.bbx-det');
    var icon = a ? chipIcon(a.ic) : '', v = a ? a.val : '', d = a ? a.det : '';
    if (panelId === 'sleep'){ var ss = document.getElementById('sleep-status'); if (ss && ss.textContent.trim()) d = ss.textContent.trim(); }
    if (ic._h !== icon){ ic._h = icon; ic.innerHTML = icon; }
    if (val.textContent !== v) val.textContent = v; if (det.textContent !== d) det.textContent = d;
    // a row to jump straight to anything else that has something to show; rebuilt only when the set changes, so a tap is never lost to a redraw
    var jm = el.querySelector('.bbx-jump'), pool = curPool.filter(function(x){ return PTITLE[x.id]; }), jk = pool.map(function(x){ return x.id; }).join(',') + '|' + panelId;
    function jt(x){ return x.lab; }   // names, not numbers: easier to tell apart
    if (jm._k !== jk){
      jm._k = jk;
      jm.innerHTML = pool.length > 1 ? pool.map(function(x){ return '<button type="button" class="bbx-jc' + (x.id === panelId ? ' on' : '') + '" data-bbx="go|' + x.id + '">' + chipIcon(x.ic) + '<span>' + esc(jt(x)) + '</span></button>'; }).join('') : '';
    } else {
      jm.querySelectorAll('.bbx-jc').forEach(function(b, i){ var x = pool[i], t = b.lastChild; if (x && t && t.textContent !== jt(x)) t.textContent = jt(x); });
    }
    var ctl = el.querySelector('.bbx-ctl'), focus = document.activeElement && ctl.contains(document.activeElement) && /^(INPUT|SELECT)$/.test(document.activeElement.tagName) && document.activeElement.type !== 'range';
    var html = ctlHTML(panelId);
    if ((html !== panelCtl || force === true && !focus) && !focus){ if (html !== panelCtl){ panelCtl = html; ctl.innerHTML = html; } }
    ctl.querySelectorAll('[data-lv]').forEach(function(x){
      var k = x.dataset.lv, v = '', Pp = window.ppPend;
      if (k === 'pomoT' || k === 'pomoP'){ var pm = Pp && !Pp.off ? Pp.pomo() : null; if (!pm) return; if (k === 'pomoT') v = mmss(pm.left); else { if (x.style.width !== pm.pct.toFixed(1) + '%') x.style.width = pm.pct.toFixed(1) + '%'; return; } }
      else if (k === 'lyc' || k === 'lyn'){ var Ly = window.__ppLyrics && window.__ppLyrics.now ? window.__ppLyrics.now() : null; v = (Ly && (k === 'lyc' ? Ly.cur : Ly.next)) || (k === 'lyc' ? 'No lyric right now' : ''); }
      if (x.textContent !== v) x.textContent = v;
    });
    ctl.querySelectorAll('[data-live]').forEach(function(r){
      if (r._d) return;
      if (r.dataset.live === 'seek'){ var sp = seekPos(); if (sp){ r.max = sp.mx; r.value = sp.v; } }
      else { var vr = document.getElementById('volume'); if (vr) r.value = vr.value; }
    });
  }

  // Paging: step a side (or both) to the next / previous thing that has something to show. A swipe up on a side, a swipe sideways
  // on the info, or the 'Show next / previous mini player info' gesture actions. Returns false when there is nothing else to show.
  function infoPage(dir, cell){
    var sides = cell ? [+cell.dataset.s || 0] : shown.map(function(x, i){ return i; }), ok = false;
    sides.forEach(function(s){ if (flipSide(s, dir)) ok = true; });
    return ok;
  }
  // Tapping an info bubble opens its panel; swiping sideways on it pages through the others; holding the mini player (as always) opens the bubble.
  (function wire(){
    function go(){ var s = slotEl(); if (!s){ setTimeout(go, 400); return; }
      s.addEventListener('click', function(e){ e.stopPropagation(); var p = e.target.closest('.bbi-pill'); if (p) openPanel(p.dataset.a, p.dataset.s); });
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();
  })();
  new MutationObserver(function(){ islTick(); }).observe(body, { attributes:true, attributeFilter:['class'] });

  apply();
  islTick();
  function boot(){ entryRow(); gridButton(); setTimeout(function(){ entryRow(); gridButton(); }, 1500); watch(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
