// ===================== Beat Bubble studio (Customize > Beat Bubble) =====================
// How the Beat Bubble looks and moves: the card that opens when you hold the mini-player. Built the way the Layout studio is:
// every choice is a data-bb-* attribute on <body> (sliders also set a --bb-* variable) that pp-beat-bubble.css reads, and a
// choice left at its default sets nothing, so an untouched bubble is exactly as it was. Saved in localStorage 'ppBeatBubbleV1'.
// The bubble (player-layout.js) asks window.ppBB for the few things CSS can't do: speed, easing, fade, morph, haptics.
// Later sections (gestures, selection bubble, undo pop) plug in by adding options to GROUPS and, if needed, readers to ppBB.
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
      SEG('flow', 'Wave flows while playing', [['off','Off'],['on','On']], { bar:'wavy' }),
      SEG('thumb', 'Thumb', [['dot','Dot'],['pill','Pill'],['none','None']]),
      SEG('fill', 'Fill colour', [['accent','Accent'],['text','White'],['cover','From the cover art']])] }
  ];
  GROUPS[3].opts[4].when = { bar:'wavy' };
  // Contents: what shows, and in what order. Ids are the real buttons' ids, so the CSS can find them.
  var TEXTS = [['title','Title'],['artist','Artist'],['upnext','Up next'],['open','Open player button']];
  var BTNS = [['shuffle-btn','Shuffle'],['prev-btn','Previous'],['play-btn','Play / pause'],['next-btn','Next'],['repeat-btn','Repeat']];
  var EXTRAS = [['cover','Cover art'],['speed','Playback speed'],['sleep','Sleep timer'],['queue','Queue']];   // extras are off until turned on
  var OPT = {}; GROUPS.forEach(function(g){ g.opts.forEach(function(o){ OPT[o.k] = o; }); });

  var PRESETS = [
    { id:'default', name:'Default', v:{} },
    { id:'minimal', name:'Minimal', v:{ round:16, pad:'compact', border:'none', shadow:'none', dim:20, ease:'smooth', thumb:'none', thick:3, hide:['artist','upnext','shuffle-btn','repeat-btn','open'] } },
    { id:'glass', name:'Glass', v:{ round:34, bg:'glass', shadow:'soft', dim:30, blur:10, thumb:'dot', thick:3 } },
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
    // a hand-drawn bar is needed once thickness, thumb, fill or the wave's size changes
    attr('data-bb-prog', (get('thick') !== OPT.thick.def || get('thumb') !== 'dot' || get('fill') !== 'accent' || get('flow') === 'on' || wh !== OPT.wh.def || wl !== OPT.wl.def) ? '1' : '');
    var hide = list('hide', TEXTS.concat(BTNS)); attr('data-bb-hide', hide.join(' '));
    var ex = list('ex', EXTRAS); attr('data-bb-ex', ex.join(' '));
    attr('data-bb-exrow', ex.some(function(x){ return x !== 'cover'; }) ? '1' : '');
    var custom = Array.isArray(S.ord) || Array.isArray(S.xord);
    BTNS.forEach(function(b){ sv('--bb-o-' + b[0], custom ? orderOf('ord', BTNS).indexOf(b[0]) : null); });
    EXTRAS.slice(1).forEach(function(b){ sv('--bb-o-' + b[0], Array.isArray(S.xord) ? orderOf('xord', EXTRAS.slice(1)).indexOf(b[0]) : null); });
    sync(document);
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
    if (get('bg') === 'cover' || get('fill') === 'cover'){ var t = tintOf(img); if (t) card.style.setProperty('--bb-tint', t); else card.style.removeProperty('--bb-tint'); body.style.setProperty('--bb-tint', t || 'var(--accent)'); }
    var sp = document.getElementById('speed-label'), sl = document.getElementById('sleep-label');
    var a = card.querySelector('[data-ex="speed"] span'), b = card.querySelector('[data-ex="sleep"] span'), c = card.querySelector('[data-ex="queue"] span');
    if (a) a.textContent = sp ? sp.textContent : '1x';
    if (b) b.textContent = sl ? sl.textContent : 'Sleep';
    if (c) c.textContent = 'Queue';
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
  var API = {
    get: get,
    n: function(k){ return get(k); },
    speed: function(){ var s = get('speed'); return s === 'slow' ? 1.7 : s === 'fast' ? .6 : 1; },
    ease: function(out){ var e = EASE[get('ease')]; return e ? e[out ? 0 : 1] : null; },
    off: function(){ return get('ease') === 'off'; },
    fade: function(){ return get('fade') === 'on'; },
    morph: function(){ return get('morph') === 'on'; },
    haptics: function(){ return get('haptics') === 'on'; },
    sync: sync, extra: extra,
    closed: function(){ if (tryBack){ tryBack = false; setTimeout(openSheet, 60); } }
  };
  window.ppBB = API;

  // ---------- the sheet ----------
  var TABS = [['presets','Presets'],['shape','Shape'],['look','Look'],['motion','Motion'],['bar','Progress bar'],['contents','Contents']], tab = 'shape', tryBack = false;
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
    var on = key === 'ex' ? inList('ex', id) : !inList('hide', id);
    return '<div class="ls-orow' + (on ? '' : ' ls-off') + '"><span>' + esc(name) + '</span>' +
      (mv ? '<button type="button" class="ls-ic" data-mv="' + mv[0] + '|' + id + '|-1" aria-label="Move up"' + (mv[1] ? '' : ' disabled') + '>' + svg('up') + '</button>' +
        '<button type="button" class="ls-ic" data-mv="' + mv[0] + '|' + id + '|1" aria-label="Move down"' + (mv[2] ? '' : ' disabled') + '>' + svg('down') + '</button>' : '') +
      '<button type="button" class="ls-ic' + (on ? ' on' : '') + '" data-show="' + key + '|' + id + '" aria-label="' + (on ? 'Hide ' : 'Show ') + esc(name) + '" aria-pressed="' + on + '">' + svg('eye') + '</button></div>';
  }
  function contentsHTML(){
    var btns = orderOf('ord', BTNS), exs = orderOf('xord', EXTRAS.slice(1)), nm = {};
    EXTRAS.concat(BTNS, TEXTS).forEach(function(x){ nm[x[0]] = x[1]; });
    return '<div class="bbs-sub">Text</div><div class="ls-order">' + TEXTS.map(function(t){ return rowHTML('hide', t[0], t[1]); }).join('') + '</div>' +
      '<div class="bbs-sub">Buttons</div><div class="ls-order">' + btns.map(function(id, i){ return rowHTML('hide', id, nm[id], ['ord', i > 0, i < btns.length - 1]); }).join('') + '</div>' +
      '<div class="bbs-sub">Extras</div><p class="ls-note">Extra things to put on the bubble. Cover art goes at the top; the rest sit in a row under the buttons.</p>' +
      '<div class="ls-order">' + rowHTML('ex', 'cover', nm.cover) + exs.map(function(id, i){ return rowHTML('ex', id, nm[id], ['xord', i > 0, i < exs.length - 1]); }).join('') + '</div>';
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
    bodyEl.innerHTML = tab === 'presets' ? presetsHTML() : tab === 'contents' ? contentsHTML() :
      g.opts.filter(visible).map(function(o){ return o.t === 'range' ? rangeHTML(o) : segHTML(o); }).join('');
    bodyEl.scrollTop = top;
  }
  function openSheet(){
    var cs = getComputedStyle(body); el.style.fontFamily = cs.fontFamily; el.style.color = cs.color;
    var ov = document.getElementById('customize-modal-overlay'); if (ov) ov.classList.remove('open');
    el.hidden = false; buildMock(); render();
  }
  function closeSheet(){ el.hidden = true; save(); }
  function changed(){ save(); apply(); render(); sync(stage.firstChild || document); }
  el.addEventListener('click', function(e){
    var t = e.target, b;
    if ((b = t.closest('[data-bbs]'))){
      var a = b.dataset.bbs;
      if (a === 'x') closeSheet();
      else if (a === 'reset'){ S = { _m:1 }; changed(); }
      else if (a === 'try'){
        if (!document.body.classList.contains('pl-has-track')){ toast('Play something first, then try the bubble.'); return; }
        if (!window.__ppBubble){ toast('The bubble needs the phone layout (Settings > Appearance).'); return; }
        tryBack = true; closeSheet(); window.__ppBubble.show();
      }
      return;
    }
    if (t === el){ closeSheet(); return; }
    if ((b = t.closest('[data-tab]'))){ tab = b.dataset.tab; render(); bodyEl.scrollTop = 0; return; }
    if ((b = t.closest('[data-preset]'))){ var p = PRESETS.find(function(x){ return x.id === b.dataset.preset; }); if (p){ S = JSON.parse(JSON.stringify(p.v)); S._m = 1; changed(); } return; }
    if ((b = t.closest('.ls-seg[data-k] button'))){ set(b.parentNode.dataset.k, b.dataset.v); changed(); return; }
    if ((b = t.closest('[data-rreset]'))){ set(b.dataset.rreset, OPT[b.dataset.rreset].def); changed(); return; }
    if ((b = t.closest('[data-show]'))){
      var sp = b.dataset.show.split('|'); toggleIn(sp[0], sp[1], sp[0] === 'ex' ? EXTRAS : TEXTS.concat(BTNS)); changed(); return; }
    if ((b = t.closest('[data-mv]'))){
      var m = b.dataset.mv.split('|'), items = m[0] === 'ord' ? BTNS : EXTRAS.slice(1), a2 = orderOf(m[0], items), i = a2.indexOf(m[1]), j = i + (+m[2]);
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
  el.addEventListener('change', function(e){ if (e.target.closest && e.target.closest('[data-r]')){ save(); render(); } });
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

  apply();
  function boot(){ entryRow(); gridButton(); setTimeout(function(){ entryRow(); gridButton(); }, 1500); watch(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
