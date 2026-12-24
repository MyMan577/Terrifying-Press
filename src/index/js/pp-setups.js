// Setups and Automatic (Customize > Setups, Customize > Automatic). window.PPSetups.
//
// A setup is the whole app's look and arrangement under a name: a copy of the saved settings listed in PARTS and nothing
// else (never songs, history, progress, logins or keys). Using one writes them back and starts the page again; the song
// carries on (Android's player never stops, N.adopt / ppCarryBack). What was there before is kept for Undo.
//   ppSetupsV1  { list:[{ id, name, at, off:{part:1}, keys:{key:value|null}, pic }], cur, undo:{ keys, cur, name } }
//               a long value is kept once in ppSetupBlobsV1 and pointed to ('\u0001' + its fingerprint)
//
// Automatic is a list of moments (headphones connect, a time of day, ...) with what to change while they last and what to do
// after. While a moment lasts its changes lie on top of your own settings; when it ends, yours come back. Several can be on
// at once: the one that began last wins, and what is under it is remembered in `base`.
//   ppAutoV1      { rules:[{ id, on, when:{ t, ... }, run:[{ k, v }], back:true, els:[{ k, v }] }], seen:[{ type, name }] }
//   ppAutoLiveV1  { order:[{ id, un }], base:{ key:value } }   what is on right now (this phone only)
(function(){
  'use strict';
  if (window.__ppAlarmPage || !window.PPCustomize) return;
  var C = window.PPCustomize, X = C.kit, esc = X.esc, svg = X.svg, A = function(){ return window.__ppApi; };
  var KEY = 'ppSetupsV1', BLOBS = 'ppSetupBlobsV1', AKEY = 'ppAutoV1', LIVE = 'ppAutoLiveV1', native = !!(window.PPNative && PPNative.available);
  function rd(k){ try { return localStorage.getItem(k); } catch(e){ return null; } }
  function js(k, d){ try { return JSON.parse(rd(k) || 'null') || d; } catch(e){ return d; } }
  function uid(){ return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function toast(m){ if (window.ppToast) window.ppToast(m); }

  var I = { save:'<path d="M12 5v14M5 12h14"/>', clock:'<circle cx="12" cy="12" r="8.500"/><path d="M12 7.500V12l3 2"/>', phones:'<path d="M4 15v-3a8 8 0 0116 0v3"/><rect x="3" y="14" width="4.500" height="6.500" rx="1.800"/><rect x="16.500" y="14" width="4.500" height="6.500" rx="1.800"/>',
    car:'<path d="M4 16v-3.500L6 7.500A2.500 2.500 0 018.300 6h7.400A2.500 2.500 0 0118 7.500l2 5V16zM4 16v2.500M20 16v2.500M4.500 12h15M7.500 14.200h.01M16.500 14.200h.01"/>', speaker:'<rect x="6" y="3" width="12" height="18" rx="2.500"/><circle cx="12" cy="14" r="3.200"/><path d="M12 7h.01"/>', film:'<rect x="3.500" y="5" width="17" height="14" rx="2"/><path d="M8 5v14M16 5v14M3.500 12h17"/>',
    list:'<path d="M4 7h16M4 12h16M4 17h10"/>', batt:'<rect x="3" y="8" width="16" height="8.500" rx="2"/><path d="M21.500 11v2.500M6 11v2.500"/>', plug:'<path d="M9 3v5M15 3v5M6.500 8h11v3a5.500 5.500 0 01-11 0zM12 16.500V21"/>', share:'<path d="M12 15V4M8 7.500L12 3.500l4 4M5 12v7h14v-7"/>', undo:'<path d="M5 5v5h5M5.500 10A7.500 7.500 0 1112 19.500"/>',
    file:'<path d="M12 4v11M8 11l4 4 4-4M5 19h14"/>', disc:'<circle cx="12" cy="12" r="8.500"/><circle cx="12" cy="12" r="2.500"/>', home:'<path d="M4 11l8-7 8 7v8.500h-5.500V14h-5v5.500H4z"/>', bars:'<path d="M4 6h16M4 12h16M4 18h16"/>', eq:'<path d="M6 4v7M6 15v5M12 4v3M12 11v9M18 4v9M18 17v3M4 13h4M10 9h4M16 15h4"/>', star:'<path d="M12 4l2.400 5 5.600.7-4.100 3.800 1.100 5.500L12 16.300 7 19l1.100-5.500L4 9.700 9.600 9z"/>',
    wave:'<path d="M4 10v4M8 7v10M12 4v16M16 8v8M20 10.500v3"/>', vol:'<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM15.500 9a4 4 0 010 6M18 6.500a8 8 0 010 11"/>', check:'<path d="M5 12.500l4.500 4.500L19 7.500"/>', go2:'<path d="M8 5.500l10 6.500-10 6.500z"/>', auto:'<path d="M13 3L5 13.500h6L10 21l8-10.500h-6z"/>' };
  Object.keys(I).forEach(function(k){ C.icon('s-' + k, I[k]); });
  function ic(k){ return svg('s-' + k); }

  // ---------- what a setup holds ----------
  var SND = ['eqGains', 'eqEnabled', 'masterBoost', 'bassBoost', 'reverbMix', 'filterAmount', 'distortionAmount', 'bitcrushAmount', 'echoMix', 'tremoloAmount'].map(function(k){ return 'playerSettings:' + k; });
  var PARTS = [
    { id:'look', name:'Colors, fonts and theme', icon:'style', keys:['ppThemeV1', 'ppThemeBarV1', 'ppThemeCssV1', 'ppxpAccentColorV1', 'playerUICustomization', 'ppLoaderAnim', 'ppRefinedLook'] },
    { id:'player', name:'Player', icon:'s-disc', keys:['ppStudioV1', 'ppCanvasV1', 'playerLayoutMode', 'playerQuickBar', 'playerQuickBarOrder', 'ppPlayerControlsMode', 'playerVideoUiLite', 'ppRingV1', 'ppRingImgV1', 'ppRingSnapV1', 'ppVizStyle', 'ppVizSpin', 'ppVizThump', 'ppVizPres', 'ppVizVideo', 'ppVizStems', 'ppViz3dTilt', 'ppBeatBubbleV1', 'ppMotionV1', 'ppParallaxV1', 'ppParallaxStrV1', 'ppParallaxVideoV1', 'ppPodV1'] },
    { id:'screens', name:'Screens and pages', icon:'s-home', keys:['ppLayoutV1', 'ppHomeV2', 'ppTabHeadV1', 'ppSettingsArrV1', 'ppThumbShape', 'ppThumbSize', 'ppSongSize', 'ppBrowseMode', 'ppMakerV1', 'ppButtonsV1'] },
    { id:'bars', name:'Tab bar and mini player', icon:'s-bars', keys:['ppMiniV1', 'ppTabBarV1', 'ppRowsV1', 'ppSurfacesV1'] },
    { id:'sound', name:'Sound and equalizer', icon:'s-eq', keys:SND.concat(['ppPeqV1', 'ppGeq31V1', 'ppEqPageV1', 'ppTransition', 'playerReplayGainOn', 'ppxpEqCustomV1']) },
    { id:'features', name:'Which features are on', icon:'s-star', keys:['ppExtrasV1'], off:1 },
    { id:'gestures', name:'Gestures', icon:'hand', keys:['playerGestureSettings', 'playerGestureMapPlayerMode', 'ppHoldV1', 'ppHoldMap', 'ppHoldLayout', 'ppHoldToggles', 'ppHapticBass', 'ppCoastOn', 'ppCoastStr'], off:1 }
  ];
  function getKey(k){ var i = k.indexOf(':'); if (i < 0) return rd(k); var v = js(k.slice(0, i), {})[k.slice(i + 1)]; return v === undefined ? null : JSON.stringify(v); }
  function putKey(k, v){
    var i = k.indexOf(':');
    if (i < 0){ if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); return; }
    var o = js(k.slice(0, i), {}); if (v == null) delete o[k.slice(i + 1)]; else o[k.slice(i + 1)] = JSON.parse(v);
    localStorage.setItem(k.slice(0, i), JSON.stringify(o));
  }

  // ---------- keeping them ----------
  var D = null;
  function hash(s){ var a = 5381, b = 52711; for (var i = 0; i < s.length; i++){ var c = s.charCodeAt(i); a = (a * 33 ^ c) >>> 0; b = (b * 31 + c) >>> 0; } return a.toString(36) + b.toString(36) + s.length.toString(36); }
  function data(){ if (!D){ D = js(KEY, {}); if (!Array.isArray(D.list)) D.list = []; } return D; }
  // false when the phone has no room left for it (then nothing is changed)
  function store(){
    var had = js(BLOBS, {}), use = {}, pack = function(keys){ var o = {}; Object.keys(keys || {}).forEach(function(k){ var v = keys[k]; if (typeof v === 'string' && v.charAt(0) === '\u0001') { use[v.slice(1)] = had[v.slice(1)]; o[k] = v; } else if (typeof v === 'string' && v.length > 3000){ var h = hash(v); use[h] = v; o[k] = '\u0001' + h; } else o[k] = v; }); return o; };
    var d = data(); d.list.forEach(function(s){ s.keys = pack(s.keys); }); if (d.undo) d.undo.keys = pack(d.undo.keys);
    if (d.auto) d.auto.keys = pack(d.auto.keys);
    var old = rd(BLOBS);
    try { localStorage.setItem(BLOBS, JSON.stringify(use)); localStorage.setItem(KEY, JSON.stringify(d)); return true; }
    catch(e){ try { if (old != null) localStorage.setItem(BLOBS, old); else localStorage.removeItem(BLOBS); } catch(x){} D = null; return false; }
  }
  function full(keys){ var b = null, o = {}; Object.keys(keys || {}).forEach(function(k){ var v = keys[k]; if (typeof v === 'string' && v.charAt(0) === '\u0001'){ b = b || js(BLOBS, {}); v = b[v.slice(1)]; if (v === undefined) return; } o[k] = v; }); return o; }
  function find(id){ return data().list.find(function(s){ return s.id === id; }); }
  function snap(){ var o = {}; PARTS.forEach(function(p){ p.keys.forEach(function(k){ o[k] = getKey(k); }); }); return o; }

  // ---------- the picture: the player as it looks with that setup, in its colors ----------
  var probe = null;
  function hue(v){ if (!probe){ probe = document.createElement('i'); probe.hidden = true; document.body.appendChild(probe); } probe.style.color = ''; probe.style.color = v; return getComputedStyle(probe).color; }
  function photo(){
    var c = {}; [['bg', 'var(--bg)'], ['text', 'var(--text)'], ['text-dim', 'var(--text-dim)'], ['accent', 'var(--accent)'], ['line', 'var(--line)'], ['bg-elev', 'var(--bg-elev)']].forEach(function(x){ c[x[0]] = hue(x[1]); });
    var S = window.PPStudio; return { c:c, mode:(S && S.val('aud', 'mode')) || 'classic', svg:art((S && S.val('aud', 'mode')) || 'classic', true) };
  }
  function art(mode, mine){ var B = window.PPBlueprint, S = window.PPStudio; try { return B && B.can('aud') && S && S.all ? B.draw('aud', mine ? S.all('aud') : S.all('aud', { mode:mode === 'mine' ? 'classic' : mode }), null, 'su-svg') : ''; } catch(e){ return ''; } }
  function phone(s, cls){
    var p = s.pic || {}, c = p.c || {}, st = Object.keys(c).filter(function(k){ return /^(bg|text|text-dim|accent|line|bg-elev)$/.test(k) && /^[\w(),.%\/ -]{1,80}$/.test(c[k]); }).map(function(k){ return '--' + k + ':' + c[k]; }).join(';');
    return '<span class="su-ph ' + (cls || '') + '" style="' + esc(st) + '">' + (p.svg || art(p.mode)) + '</span>';
  }

  // ---------- save, use, undo ----------
  function add(name){ var s = { id:uid(), name:String(name || 'My setup').trim().slice(0, 30) || 'My setup', at:Date.now(), off:{}, keys:snap(), pic:photo() }; PARTS.forEach(function(p){ if (p.off) s.off[p.id] = 1; }); data().list.push(s); data().cur = s.id; if (!store()){ toast('There is no room left to save it. Delete a setup first.'); return null; } return s; }
  function goAgain(o){
    // the song that is on, and the screen: put back by the page that starts now
    var a = A(), t = a && a.tracks()[a.currentIndex()], K = window.__ppHomeKit;
    try {
      if (t){ var m = a.media(); sessionStorage.setItem('ppCarry', JSON.stringify({ id:t.dbId, t:(m && m.currentTime) || 0, playing:a.playing() })); }
      sessionStorage.setItem('ppSetupBack', JSON.stringify({ page:C.page(), player:!!(K && K.playerOpen && K.playerOpen()), msg:o || null }));
    } catch(e){}
    window.__ppSkipUnloadSave = true; location.reload();
  }
  // Your own buttons and widgets (pp-widgets-mine.js): a setup brings the ones that are missing here, and never takes one away
  var ADDS = { ppButtonsV1:1, ppMakerV1:1 };
  function both(a, b){
    var x = null, y = null; try { x = JSON.parse(a || 'null'); } catch(e){} try { y = JSON.parse(b || 'null'); } catch(e){} if (!x || !Array.isArray(x.list)) return b; if (!y || !Array.isArray(y.list)) return a;
    var more = x.list.filter(function(i){ return i && !y.list.some(function(j){ return j.id === i.id; }); }); return more.length ? JSON.stringify({ list:y.list.concat(more) }) : b;
  }
  // Writes these settings and starts the page again. Nothing changes when they do not fit.
  function put(keys, msg){
    keys = full(keys); Object.keys(ADDS).forEach(function(k){ if (k in keys) keys[k] = both(keys[k], getKey(k)); }); var was = {}, ks = Object.keys(keys).filter(function(k){ return keys[k] !== getKey(k); });
    if (!ks.length){ if (msg) say(msg); return true; }
    ks.forEach(function(k){ was[k] = getKey(k); });
    window.__ppSkipUnloadSave = true;
    try { ks.forEach(function(k){ putKey(k, keys[k]); }); }
    catch(e){ ks.forEach(function(k){ try { putKey(k, was[k]); } catch(x){} }); window.__ppSkipUnloadSave = false; toast('There is no room left on this phone for that.'); return false; }
    goAgain(msg); return true;
  }
  function keysOf(s){ var o = {}; PARTS.forEach(function(p){ if (s.off && s.off[p.id]) return; p.keys.forEach(function(k){ if (k in s.keys) o[k] = s.keys[k]; }); }); return o; }
  function use(id){
    var s = find(id), d = data(); if (!s) return;
    d.undo = { keys:snap(), cur:d.cur || '', name:(find(d.cur) || {}).name || '' }; d.cur = id; delete d.auto; if (!store()){ toast('There is no room left to remember how it was.'); return; }
    put(keysOf(find(id)), { icon:'s-check', t:s.name + ' is on', s:'', undo:'setup' });
  }
  function undo(){ var d = data(), u = d.undo; if (!u){ toast('Nothing to go back to.'); return; } var k = full(u.keys); d.undo = { keys:snap(), cur:d.cur || '', name:'' }; d.cur = u.cur; store(); put(k, { icon:'s-undo', t:'Back to how it was', s:'' }); }

  // ---------- the message at the top ----------
  var msgEl = null, msgT = 0;
  function say(o){
    if (o.undo && o.undo !== 'setup' && /^(auto|rule)/.test(C.page())) { hide(); return; }   // its page shows it already
    if (!msgEl){ msgEl = document.createElement('div'); msgEl.id = 'su-msg'; msgEl.setAttribute('role', 'status'); document.body.appendChild(msgEl); msgEl.addEventListener('click', function(e){ if (!e.target.closest('button')) { hide(); return; } var u = msgEl._u; hide(); if (u === 'setup') undo(); else if (u) unRule(u); }); }
    msgEl._u = o.undo || ''; msgEl.innerHTML = svg(o.icon || 's-auto') + '<span><b>' + esc(o.t) + '</b>' + (o.s ? '<small>' + esc(o.s) + '</small>' : '') + '</span>' + (o.undo ? '<button type="button">Undo</button>' : '');
    void msgEl.offsetWidth; msgEl.classList.add('on'); clearTimeout(msgT); msgT = setTimeout(hide, 6000);
  }
  function hide(){ clearTimeout(msgT); if (msgEl) msgEl.classList.remove('on'); }

  // ---------- as a file ----------
  function share(id){
    var s = find(id); if (!s) return; var p = s.pic || {};
    var f = { kind:'press-play-setup', v:1, name:s.name, pic:{ c:p.c, mode:p.mode }, keys:full(keysOf(s)) }; delete f.keys.ppThemeCssV1; delete f.keys.ppThemeBarV1;
    if (window.ppSaveBlob) window.ppSaveBlob(new Blob([JSON.stringify(f)], { type:'application/json' }), 'press-play-setup-' + (s.name.replace(/[^\w-]+/g, '-').toLowerCase() || 'mine') + '.json');
  }
  // A file can come from anyone: only the settings above, only plain values, no code, no addresses, only real pictures.
  function cleanText(v){
    if (/^data:/i.test(v)) return /^data:image\/(png|jpe?g|webp|gif|avif);base64,[A-Za-z0-9+\/=]+$/.test(v) ? v : '';
    return v.replace(/[<>`{}\\]/g, '').replace(/"/g, '\u201d').replace(/'/g, '\u2019').replace(/url\s*\(|image-set|image\s*\(|expression\s*\(|javascript:|@import|https?:/gi, '').slice(0, 2000);
  }
  function cleanDeep(v, n){
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    if (typeof v === 'boolean' || v === null) return v;
    if (typeof v === 'string') return cleanText(v);
    if (n > 9 || typeof v !== 'object') return null;
    if (Array.isArray(v)) return v.slice(0, 600).map(function(x){ return cleanDeep(x, n + 1); });
    var o = {}; Object.keys(v).slice(0, 600).forEach(function(k){ if (/^[\w:.\- ]{1,80}$/.test(k) && k !== '__proto__' && k !== 'constructor') o[k] = cleanDeep(v[k], n + 1); }); return o;
  }
  function cleanFile(d){
    if (!d || d.kind !== 'press-play-setup' || !d.keys || typeof d.keys !== 'object') throw new Error('not a setup');
    var out = {}, size = 0;
    PARTS.forEach(function(p){ p.keys.forEach(function(k){
      if (k === 'ppThemeCssV1' || k === 'ppThemeBarV1' || !Object.prototype.hasOwnProperty.call(d.keys, k)) return;   // (the theme writes these two again by itself)
      var v = d.keys[k]; if (v === null){ out[k] = null; return; } if (typeof v !== 'string' || (size += v.length) > 4e6) return;
      var j; try { j = JSON.parse(v); } catch(e){ j = undefined; }
      if (j === undefined || typeof j === 'string'){ if (/^[\w .,#%()\-]{0,200}$/.test(v)) out[k] = v; return; }
      j = cleanDeep(j, 0);
      if (k === 'ppCanvasV1'){ if (!j || !Array.isArray(j.designs) || !window.PPCanvas || !PPCanvas.clean) return; j = { v:1, cur:String(j.cur || ''), designs:j.designs.slice(0, 30).map(PPCanvas.clean).filter(Boolean) }; if (!j.designs.length) return; }
      if (k === 'ppLayoutV1'){ if (!j || j.v !== 1 || !window.PPWidgets || !PPWidgets.cleanLayout) return; j = PPWidgets.cleanLayout(j); }
      out[k] = JSON.stringify(j);
    }); });
    if (!Object.keys(out).length) throw new Error('empty');
    if ('ppThemeV1' in out){ out.ppThemeCssV1 = null; out.ppThemeBarV1 = null; }
    var s = { id:uid(), name:cleanText(String(d.name || 'Setup')).slice(0, 30) || 'Setup', at:Date.now(), off:{}, keys:out, pic:{ c:d.pic && typeof d.pic.c === 'object' ? cleanDeep(d.pic.c, 0) : {}, mode:d.pic && /^\w{1,20}$/.test(d.pic.mode) ? d.pic.mode : 'classic' } };
    PARTS.forEach(function(p){ if (!p.keys.some(function(k){ return k in out; })) s.off[p.id] = 2; });
    return s;
  }
  var fromFile = null;
  function openFile(){
    var i = document.createElement('input'); i.type = 'file'; i.accept = 'application/json,.json';
    i.onchange = function(){ if (i.files[0]) i.files[0].text().then(function(t){ fromFile = cleanFile(JSON.parse(t)); C.go('setupin'); }).catch(function(){ toast('That file is not a Press Play setup.'); }); }; i.click();
  }

  // ---------- Setups: the page ----------
  var at = -1;   // the one in the middle
  function whenOf(id){ var r = auto().rules.filter(function(r){ return r.on && r.run.some(function(d){ return d.k === 'setup' && d.v === id; }); })[0]; return r ? { icon:'s-' + ruleIcon(r), t:title(r) } : null; }
  function useBtn(s){ var on = data().cur === s.id; return '<button type="button" class="su-use' + (on ? ' on' : '') + '" data-cz="su-use:' + s.id + '"' + (on ? ' aria-pressed="true"' : '') + '>' + (on ? 'On now' : 'Use') + '</button>'; }
  C.add('setups', { title:'Setups', right:function(){ return '<button type="button" class="su-pill" data-cz="su-new">' + ic('save') + 'Save this one</button>'; }, html:function(){
    var l = data().list, more = '<div class="cz-list su-more">' + listRow('su-open', 's-file', 'Open a setup from a file') + (data().undo ? listRow('su-undo', 's-undo', 'Go back to how it was') : '') + '</div>';
    if (!l.length) return '<div class="su-none">' + phone({ pic:photo() }, 'big') + '<b>Save the whole app under a name</b><p>Colors, player, screens, bars and sound. Then switch between them in one tap.</p><button type="button" class="cz-big" data-cz="su-new"><b>Save how the app is now</b></button></div>' + more;
    return '<div class="su-swipe" tabindex="0" aria-label="Your setups">' + l.map(function(s, i){ return '<button type="button" class="su-card" data-cz="su-look:' + i + '" aria-label="' + esc(s.name) + '">' + phone(s, 'big') + '</button>'; }).join('') + '</div><div class="su-under"></div>' +
      '<div class="su-list">' + l.map(function(s){ var w = whenOf(s.id); return '<div class="su-row"><button type="button" class="su-go" data-cz="go:setup/' + s.id + '">' + phone(s, 'small') + '<span><b>' + esc(s.name) + '</b><small>' + (w ? svg(w.icon) + esc(w.t) : 'By hand') + '</small></span></button>' + useBtn(s) + '</div>'; }).join('') + '</div>' + more;
  }, after:function(m){
    var sw = m.querySelector('.su-swipe'); if (!sw) return; var l = data().list, last = -1; if (at < 0) at = Math.max(0, l.findIndex(function(s){ return s.id === data().cur; })); at = Math.min(at, l.length - 1);
    var kids = [].slice.call(sw.children), show = function(i){ if (i === last) return; last = at = i; kids.forEach(function(k, j){ k.classList.toggle('on', j === i); }); under(m, i); };
    var where = function(){ var R0 = sw.getBoundingClientRect(), mid = R0.left + R0.width / 2, b = 0, bd = 1e9; kids.forEach(function(k, j){ var d = Math.abs(k.getBoundingClientRect().left + k.getBoundingClientRect().width / 2 - mid); if (d < bd){ bd = d; b = j; } }); show(b); };
    var to = kids[at]; sw.scrollLeft += to.getBoundingClientRect().left + to.getBoundingClientRect().width / 2 - sw.getBoundingClientRect().left - sw.clientWidth / 2; show(at); sw.addEventListener('scroll', where, { passive:true });
  }, tap:tapSetup });
  function under(m, i){
    var s = data().list[i], n = data().list.length, on = data().cur === s.id, w = whenOf(s.id);
    m.querySelector('.su-under').innerHTML = '<b class="su-name">' + esc(s.name) + '</b><small>' + (on ? 'On now' : w ? esc(w.t) : 'By hand') + '</small>' + (n > 1 && n < 13 ? '<div class="su-dots">' + data().list.map(function(x, j){ return '<i' + (j === i ? ' class="on"' : '') + '></i>'; }).join('') + '</div>' : '') +
      (on ? '' : '<button type="button" class="cz-big su-bigu" data-cz="su-use:' + s.id + '"><b>Use ' + esc(s.name) + '</b></button>') +
      '<div class="su-acts">' + [['su-auto:', 's-auto', 'Automatic'], ['go:setup/', 'style', 'Change'], ['su-share:', 's-share', 'Share'], ['su-over:', 's-file', 'Update']].map(function(x){ return '<button type="button" data-cz="' + x[0] + s.id + '">' + svg(x[1]) + '<b class="cz-reset">' + x[2] + '</b></button>'; }).join('') + '</div>';
  }
  function listRow(act, icon, name, right){ return '<button type="button" class="cz-row" data-cz="' + esc(act) + '"><span class="cz-ti">' + svg(icon) + '</span><span><b>' + esc(name) + '</b></span>' + (right || svg('go')) + '</button>'; }
  function ago(t){ var d = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 864e5); return d <= 0 ? 'Saved today' : d === 1 ? 'Saved yesterday' : 'Saved ' + new Date(t).toLocaleDateString([], { month:'short', day:'numeric' }); }
  function partRows(s, act){ return '<div class="cz-list">' + PARTS.filter(function(p){ return s.off[p.id] !== 2; }).map(function(p){ return '<div class="cz-row"><span class="cz-ti">' + svg(p.icon) + '</span><span><b>' + p.name + '</b></span>' + X.sw(act + p.id, !s.off[p.id], p.name) + '</div>'; }).join('') + '</div>'; }
  C.add('setup', { title:function(id){ return (find(id) || {}).name || 'Setup'; }, right:function(id){ return find(id) ? useBtn(find(id)) : ''; }, html:function(id){
    var s = find(id); if (!s) return '<p class="cz-p">That setup no longer exists.</p>'; var rs = auto().rules.filter(function(r){ return r.run.some(function(d){ return d.k === 'setup' && d.v === id; }); });
    return '<div class="su-head">' + phone(s, 'mid') + '<div><small>' + ago(s.at) + '</small><p>What is switched on here changes with this setup. The rest stays as you have it.</p></div></div>' +
      '<div class="cz-list"><label class="cz-row"><span><b>Name</b></span><input type="text" class="cz-in" maxlength="30" data-sun="' + id + '" value="' + esc(s.name) + '"></label></div>' +
      X.h4('Changes') + partRows(s, 'su-part:' + id + '/') +
      X.h4('Comes on by itself') + '<div class="cz-list">' + rs.map(function(r){ return listRow('go:rule/' + r.id, 's-' + ruleIcon(r), title(r)); }).join('') + listRow('su-auto:' + id, 'plus', rs.length ? 'Add another moment' : 'Pick a moment') + '</div>' +
      '<div class="cz-list su-more">' + listRow('su-over:' + id, 's-file', 'Save the app as it is now into it', '<i class="cz-reset">Update</i>') + listRow('su-share:' + id, 's-share', 'Share it as a file') + '</div><button type="button" class="cz-del" data-cz="su-del:' + id + '">Delete this setup</button>';
  }, tap:tapSetup, change:function(t){ var a = t.dataset.czs; if (!a || a.indexOf('su-part:') !== 0) return !!t.dataset.sun; a = a.slice(8).split('/'); var s = find(a[0]); if (t.checked) delete s.off[a[1]]; else s.off[a[1]] = 1; store(); return true; },
    input:function(t){ if (!t.dataset.sun) return false; var s = find(t.dataset.sun); s.name = t.value.trim().slice(0, 30) || 'Setup'; store(); document.querySelector('#pp-customize .cz-top h3').textContent = s.name; return true; } });
  C.add('setupin', { title:function(){ return fromFile ? fromFile.name : 'Setup'; }, html:function(){
    var s = fromFile; if (!s) return '<p class="cz-p">Open the file again.</p>';
    return '<div class="su-head">' + phone(s, 'mid') + '<div><p>This is what the file changes. Switch off what you do not want.</p></div></div>' + partRows(s, 'su-in:') + '<button type="button" class="cz-big su-bigu" data-cz="su-take:1"><b>Add it and use it</b></button><button type="button" class="cz-dash" data-cz="su-take:0">Only add it</button>';
  }, tap:function(k, v){
    if (k !== 'su-take' || !fromFile) return false; var s = fromFile; fromFile = null; s.pic.svg = art(s.pic.mode); data().list.push(s); if (!store()){ toast('There is no room left to save it. Delete a setup first.'); return true; }
    at = data().list.length - 1; if (v === '1'){ C.swap('setups'); use(s.id); } else { C.swap('setups'); toast('Added.'); } return true;
  }, change:function(t){ var a = t.dataset.czs || ''; if (a.indexOf('su-in:') || !fromFile) return false; if (t.checked) delete fromFile.off[a.slice(6)]; else fromFile.off[a.slice(6)] = 1; return true; } });
  C.add('setupname', { title:'Save this setup', html:function(){
    var used = data().list.map(function(s){ return s.name; }), sug = ['Everyday', 'Bedtime', 'Car', 'Party', 'Work'].filter(function(n){ return used.indexOf(n) < 0; });
    return '<div class="su-none">' + phone({ pic:photo() }, 'big') + '</div><div class="cz-list"><label class="cz-row"><span><b>Name</b></span><input type="text" class="cz-in" id="su-newname" maxlength="30" value="' + esc(sug[0] || 'My setup') + '"></label></div><div class="su-sug">' + sug.map(function(n){ return '<button type="button" data-cz="su-sug:' + n + '">' + n + '</button>'; }).join('') + '</div><button type="button" class="cz-big su-bigu" data-cz="su-save"><b>Save it</b></button>';
  }, tap:function(k, v){ var i = document.getElementById('su-newname'); if (k === 'su-sug'){ i.value = v; return true; } if (k !== 'su-save') return false; if (add(i.value)){ at = data().list.length - 1; toast('Saved.'); C.back(); } return true; } });
  function tapSetup(k, v, t){
    if (k === 'su-new') C.go('setupname');
    else if (k === 'su-open') openFile();
    else if (k === 'su-undo') undo();
    else if (k === 'su-use'){ if (data().cur === v && !drift(v)) toast('It is on already.'); else use(v); }
    else if (k === 'su-look'){ var c = document.querySelectorAll('.su-card')[+v]; if (+v === at) C.go('setup/' + data().list[+v].id); else if (c) c.scrollIntoView({ behavior:'smooth', inline:'center', block:'nearest' }); }
    else if (k === 'su-share') share(v);
    else if (k === 'su-auto'){ pendingSetup = v; C.go('ruleadd'); }
    else if (k === 'su-over'){ if (X.sure(t, 'su-over:' + v)){ var s = find(v); s.keys = snap(); s.pic = photo(); s.at = Date.now(); data().cur = v; if (store()){ toast(s.name + ' is up to date.'); C.draw(); } else toast('There is no room left to save it.'); } }
    else if (k === 'su-del'){ if (t._sure){ var d = data(); d.list = d.list.filter(function(s){ return s.id !== v; }); if (d.cur === v) d.cur = ''; store(); auto().rules.forEach(function(r){ ['run', 'els'].forEach(function(h){ r[h] = (r[h] || []).filter(function(x){ return !(x.k === 'setup' && x.v === v); }); }); }); saveAuto(); toast('Deleted.'); C.back(); } else { t._sure = 1; t.textContent = 'Tap again to delete it'; } }
    else return false; return true;
  }
  function drift(id){ var k = full(keysOf(find(id))); return Object.keys(k).some(function(x){ return x !== 'ppThemeCssV1' && x !== 'ppThemeBarV1' && !ADDS[x] && k[x] !== getKey(x); }); }

  // ================================ Automatic ================================
  var R = null, now = { outs:[], batt:null, charging:null }, pendingSetup = '', pendingAct = '';
  function auto(){ if (!R){ R = js(AKEY, {}); if (!Array.isArray(R.rules)) R.rules = []; if (!Array.isArray(R.seen)) R.seen = []; } return R; }
  function saveAuto(){ try { localStorage.setItem(AKEY, JSON.stringify(auto())); } catch(e){ toast('There is no room left to save that.'); } }
  function rule(id){ return auto().rules.find(function(r){ return r.id === id; }); }
  function kindOf(d){ var n = d.name || ''; if (d.type === 'tv') return 'speaker'; if (/\b(car|auto|audi|bmw|ford|toyota|honda|tesla|mazda|hyundai|kia|volvo|sync|uconnect|vw|jeep|nissan|subaru)\b|carplay|my.?link/i.test(n)) return 'car'; if (/speaker|soundbar|jbl|sonos|boombox|echo|home|\btv\b|flip|charge|boom|soundlink|marshall|stanmore/i.test(n)) return 'speaker'; return 'phones'; }
  function devName(d){ return d.type === 'wire' ? 'Wired headphones' : d.type === 'usb' ? 'USB headphones' : d.name || (d.type === 'tv' ? 'TV' : 'Bluetooth'); }
  function hour(s){ var p = String(s || '0:00').split(':'), h = +p[0], m = +p[1]; var d = new Date(2020, 0, 1, h, m); return d.toLocaleTimeString([], m ? { hour:'numeric', minute:'2-digit' } : { hour:'numeric' }); }
  function plName(id){ var p = A() && A().playlists().find(function(x){ return x.id === id; }); return p ? p.name : 'a deleted playlist'; }
  function many(n){ return /s$/i.test(n); }
  function title(r){ var w = r.when; return w.t === 'dev' ? 'When ' + w.name + (many(w.name) ? ' connect' : ' connects') : w.t === 'time' ? 'From ' + hour(w.from) + ' to ' + hour(w.to) : w.t === 'video' ? 'When a video plays' : w.t === 'pl' ? 'When ' + plName(w.v) + ' plays' : w.t === 'batt' ? 'When the battery is under ' + w.v + '%' : 'While it charges'; }
  function short(r){ var w = r.when; return w.t === 'dev' ? w.name : w.t === 'time' ? hour(w.from) + ' to ' + hour(w.to) : w.t === 'video' ? 'A video plays' : w.t === 'pl' ? plName(w.v) : w.t === 'batt' ? 'Battery under ' + w.v + '%' : 'Charging'; }
  function halves(r){ var w = r.when; return { dev:['Connected', 'Gone'], time:['From ' + hour(w.from), 'From ' + hour(w.to)], video:['Playing', 'After'], pl:['Playing', 'After'], batt:['Low', 'Charged'], charge:['Plugged in', 'Unplugged'] }[w.t]; }
  function heads(r){ var w = r.when, m = w.t === 'dev' && many(w.name); return { dev:m ? ['When they connect', 'When they\u2019re gone'] : ['When it connects', 'When it\u2019s gone'], time:['What happens then', 'When it ends'], video:['While it plays', 'After it'], pl:['While it plays', 'After it'], batt:['When it is low', 'When it is charged again'], charge:['While it charges', 'When it is unplugged'] }[w.t]; }
  function ruleIcon(r){ var w = r.when; return w.t === 'dev' ? w.kind || 'phones' : { time:'clock', video:'film', pl:'list', batt:'batt', charge:'plug' }[w.t]; }

  // ---------- the things that can be done. key: what it changes (it can be put back); no key: it is done once ----------
  var tune = function(){ return A() && A().tune; }, ACTS = ['shuffleall', 'shuffleaud', 'shufflevid', 'sleep30', 'sleepend', 'playpause', 'next', 'player', 'home', 'library', 'playlists'];
  function eqs(){ return [].map.call(document.querySelectorAll('#eq-preset-row button[data-eq-preset]'), function(b){ return [b.dataset.eqPreset, b.textContent.trim()]; }); }
  function mods(){ return (window.PPModules ? PPModules.list : []).filter(function(m){ return !m.own; }).map(function(m){ return [m.id, m.name]; }); }
  function modes(){ return [['classic', 'Disc']].concat(((window.PPLayouts || {}).list || []).map(function(l){ return [l.id, l.name]; })); }
  function nameIn(l, v){ var x = l.find(function(y){ return y[0] === v; }); return x ? x[1] : ''; }
  function pls(){ return A() ? A().playlists().map(function(p){ return ['pl:' + p.id, 'Shuffle ' + p.name]; }) : []; }
  function own(){ return window.PPMyButtons ? PPMyButtons.list().map(function(b){ return [b.id, b.name]; }) : []; }
  function acts(){ var L = window.PPWidgets && PPWidgets.actions ? PPWidgets.actions() : []; return own().concat(ACTS.map(function(k){ var a = L.find(function(x){ return x.id === k; }); return a && [k, a.label]; }).filter(Boolean), pls()); }
  var DO = {
    setup:{ name:'Setup', icon:'style', key:'setup', def:function(){ return (data().list[0] || {}).id; }, can:function(){ return data().list.length; }, opts:function(){ return data().list.map(function(s){ return [s.id, s.name]; }); }, say:function(v){ return 'Setup ' + ((find(v) || {}).name || 'that was deleted'); } },
    latency:{ name:'Latency', icon:'s-wave', key:'latency', range:[-500, 1000, 10], unit:' ms', def:function(){ return js('playerSettings', {}).latencyPresetMs || 150; }, say:function(v){ return v ? 'Latency ' + v + ' ms' : 'Latency off'; }, sub:'Keeps videos in time with the sound', get:function(){ return tune().latency(); }, put:function(v){ tune().latency(v); } },
    eq:{ name:'Equalizer', icon:'s-eq', key:'eq', def:function(){ return 'bass'; }, opts:eqs, say:function(v){ return typeof v === 'string' ? 'Equalizer ' + nameIn(eqs(), v) : 'Equalizer'; }, get:function(){ return tune().eq(); }, put:function(v){ tune().eq(v); } },
    vol:{ name:'Volume in the app', icon:'s-vol', key:'vol', range:[0, 100, 1], unit:'%', def:function(){ return 60; }, say:function(v){ return 'Volume ' + v + '%'; }, get:function(){ return tune().vol(); }, put:function(v){ tune().vol(v); } },
    bass:{ name:'Bass boost', icon:'s-speaker', key:'bass', range:[0, 100, 5], unit:'%', def:function(){ return 40; }, say:function(v){ return v ? 'Bass boost ' + Math.round(v) + '%' : 'Bass boost off'; }, get:function(){ return tune().fx('bass') * 100; }, put:function(v){ tune().fx('bass', v / 100); } },
    reverb:{ name:'Room sound', icon:'s-home', key:'reverb', range:[0, 100, 5], unit:'%', def:function(){ return 20; }, say:function(v){ return v ? 'Room sound ' + Math.round(v) + '%' : 'Room sound off'; }, get:function(){ return tune().fx('reverb') * 100; }, put:function(v){ tune().fx('reverb', v / 100); } },
    layout:{ name:'Player layout', icon:'s-disc', key:'layout', def:function(){ return 'art'; }, opts:modes, say:function(v){ return nameIn(modes(), v) + ' player'; }, get:function(){ return PPStudio.val('aud', 'mode') || 'classic'; }, put:function(v){ PPStudio.setOpt('aud', 'mode', v); } },
    off:{ name:'Switch a feature off', icon:'s-star', key:'feat', def:function(){ return (mods()[0] || [])[0]; }, opts:mods, say:function(v){ return nameIn(mods(), v) + ' off'; }, get:function(v){ return PPModules.isOn(v); }, put:function(on, v){ PPModules.set(v, on); }, many:1 },
    play:{ name:'Keep playing where I was', icon:'s-go2', say:function(){ return 'Keep playing'; }, run:function(){ var a = A(); if (a.playing()) return; if (a.currentIndex() >= 0) document.getElementById('play-btn').click(); else if (window.ppRunAction) window.ppRunAction('resume'); } },
    pause:{ name:'Pause', icon:'s-film', say:function(){ return 'Pause'; }, run:function(){ var a = A(); if (a.playing()) a.pause(); } },
    act:{ name:'Do something once', icon:'s-auto', def:function(){ return 'shuffleall'; }, opts:acts, say:function(v){ return nameIn(acts(), v) || (/^my/.test(v) ? 'A deleted button' : 'Shuffle a deleted playlist'); }, run:function(v){ if (window.ppRunAction) window.ppRunAction(v); }, many:1 }
  };
  function keyOf(d){ var x = DO[d.k]; return !x || !x.key ? '' : d.k === 'off' ? 'feat:' + d.v : x.key; }
  function saysOf(l){ return (l || []).filter(function(d){ return DO[d.k]; }).map(function(d){ return DO[d.k].say(d.v); }); }
  function getNow(k){ if (k.indexOf('feat:') === 0) return DO.off.get(k.slice(5)); return DO[k].get(); }
  function setNow(k, v){ try { if (k.indexOf('feat:') === 0) DO.off.put(v, k.slice(5)); else DO[k].put(v); } catch(e){ if (typeof ppCaught === 'function') ppCaught(e); } }

  // ---------- is it that moment? ----------
  function sameDev(w, d){ return w.type === d.type && (d.type === 'wire' || d.type === 'usb' || w.name === (d.name || devName(d))); }
  function active(r, was){
    var w = r.when, a = A(), t = a && a.tracks()[a.currentIndex()];
    if (w.t === 'dev') return now.outs.some(function(d){ return sameDev(w, d); });
    if (w.t === 'time'){ var n = new Date(), m = n.getHours() * 60 + n.getMinutes(), q = function(s){ var p = String(s).split(':'); return +p[0] * 60 + +p[1]; }, f = q(w.from), e = q(w.to); return f === e ? false : f < e ? m >= f && m < e : m >= f || m < e; }
    if (w.t === 'video') return !!t && t.kind === 'video' && (was || a.playing());      // a pause does not end it
    if (w.t === 'pl') return !!t && a.queuePl() === w.v && (was || a.playing());
    if (w.t === 'batt') return now.batt != null && !now.charging && now.batt <= w.v + (was ? 2 : 0);
    return !!now.charging;
  }
  // Another setup starts the page again: not in the middle of a video, a game, or while something is being changed
  function busy(){
    var b = document.body, a = A(), t = a && a.tracks()[a.currentIndex()];
    return document.hidden || b.classList.contains('pw-editing') || b.classList.contains('pc-edit') || b.classList.contains('cz-open') || !!document.fullscreenElement || (t && t.kind === 'video' && a.playing()) ||
      [].some.call(document.querySelectorAll('iframe'), function(f){ return f.offsetWidth > 100 && f.offsetHeight > 100; }) || /^(INPUT|TEXTAREA)$/.test((document.activeElement || {}).tagName || '');
  }
  var L = null, ready = false, wait = false;
  function live(){ if (!L){ L = js(LIVE, {}); if (!Array.isArray(L.order)) L.order = []; if (!L.base || typeof L.base !== 'object') L.base = {}; } return L; }
  function keep(){ try { localStorage.setItem(LIVE, JSON.stringify(live())); } catch(e){} }
  function onTop(k){ var l = live().order, i, r, d; for (i = l.length - 1; i >= 0; i--){ if (l[i].un) continue; r = rule(l[i].id); d = r && r.run.filter(function(x){ return keyOf(x) === k; }).pop(); if (d) return d; } return null; }
  // Makes these the way they should be: the top moment's, or yours when no moment changes them any more
  function settle(keys, msg){
    var l = live(), set = null;
    keys.forEach(function(k){
      var d = onTop(k);
      if (k === 'setup'){ set = { d:d }; return; }
      if (d) setNow(k, d.k === 'off' ? false : d.v); else if (k in l.base){ setNow(k, l.base[k]); delete l.base[k]; }
    });
    keep();
    if (set){ l.todo = set.d ? set.d.v : ''; l.msg = msg || null; keep(); setupNow(); }
    else if (msg) say(msg);
  }
  function setupNow(){
    var l = live(); if (l.todo == null) return; if (busy()){ wait = true; return; } wait = false;
    var d = data(), id = l.todo, m = l.msg, s = id && find(id), plain = l.plain; delete l.todo; delete l.plain; delete l.msg; l.again = 1; keep();
    if (s){ if (!d.auto && !plain){ d.auto = { keys:snap(), cur:d.cur || '' }; } d.cur = id; if (store()) put(keysOf(find(id)), m); }
    else if (d.auto){ var k = full(d.auto.keys), c = d.auto.cur; delete d.auto; d.cur = c; store(); put(k, m); }
    else if (m) say(m);
  }
  function check(){
    if (!ready) return; if (wait) setupNow();
    var l = live(), touch = {}, msg = null, once = [];
    var end = function(r, id, gone){
      l.order = l.order.filter(function(x){ return x.id !== id; }); if (!r) return;
      var back = r.back !== false || gone, els = back ? [] : r.els || [];
      r.run.forEach(function(d){ var k = keyOf(d); if (!k) return; if (!back && !onTop(k)){ if (k === 'setup'){ if (data().auto){ delete data().auto; store(); } } else delete l.base[k]; } else touch[k] = 1; });
      els.forEach(function(d){ var k = keyOf(d); if (!k) once.push(d); else if (k === 'setup'){ var s = find(d.v); if (s) l.els = d.v; } else { var v = d.k === 'off' ? false : d.v; if (onTop(k)) l.base[k] = v; else { delete l.base[k]; delete touch[k]; setNow(k, v); } } });
      if (!gone && r.run.length) msg = { icon:'s-' + ruleIcon(r), t:short(r) + ({ dev:many(short(r)) ? ' are gone' : ' is gone', time:' is over' }[r.when.t] || ': back to normal'), s:back ? 'Everything is back' : saysOf(els).join(', ') };
    };
    l.order.slice().forEach(function(x){ var r = rule(x.id); if (!r || !r.on) end(r || x.r, x.id, true); else if (!active(r, true)) end(r, x.id, false); });
    auto().rules.forEach(function(r){
      if (!r.on || l.order.some(function(x){ return x.id === r.id; }) || !active(r, false)) return;
      r.run.forEach(function(d){ var k = keyOf(d); if (!k){ once.push(d); return; } if (k !== 'setup' && !(k in l.base)) l.base[k] = getNow(k); touch[k] = 1; });
      l.order.push({ id:r.id }); if (r.run.length) msg = { icon:'s-' + ruleIcon(r), t:short(r), s:saysOf(r.run).join(', '), undo:r.id };
    });
    var ks = Object.keys(touch), after = l.els; delete l.els;
    if (ks.length || msg || once.length) settle(ks, msg);
    if (after && !onTop('setup')){ l.todo = after; l.plain = 1; l.msg = msg; if (data().auto){ delete data().auto; store(); } keep(); setupNow(); }
    once.forEach(function(d){ try { DO[d.k].run(d.v); } catch(e){ if (typeof ppCaught === 'function') ppCaught(e); } });
  }
  // Undo in the message: this time only. It comes on again the next time.
  function unRule(id){ var x = live().order.find(function(o){ return o.id === id; }), r = rule(id); if (!x || !r) return; x.un = 1; settle(r.run.map(keyOf).filter(Boolean), null); toast('Put back. It comes on again next time.'); }
  // a rule that is on right now was changed: its new values show at once
  function touched(r, was){ var x = live().order.find(function(o){ return o.id === r.id; }); if (!x || x.un) return; var ks = {}; (was || []).concat(r.run.map(keyOf)).forEach(function(k){ if (k && k !== 'setup') ks[k] = 1; }); Object.keys(ks).forEach(function(k){ if (!(k in live().base) && onTop(k)) live().base[k] = getNow(k); }); settle(Object.keys(ks), null); }
  function gone(r){ var x = live().order.find(function(o){ return o.id === r.id; }); if (x) x.r = JSON.parse(JSON.stringify(r)); }

  // ---------- Automatic: the pages ----------
  C.add('auto', { title:'Automatic', right:function(){ return '<button type="button" class="cz-ib" data-cz="go:ruleadd" aria-label="Add a moment">' + svg('plus') + '</button>'; }, html:function(){
    var l = auto().rules; pendingSetup = pendingAct = '';
    if (!l.length) return '<div class="su-none"><span class="su-bigic">' + ic(native ? 'phones' : 'clock') + '</span><b>Things that happen by themselves</b><p>' + (native ? 'Latency on when your headphones connect and off when they\u2019re gone. Another look at night. Louder in the car.' : 'Another look at night. Quieter while a video plays. Everything goes back afterwards.') + '</p><button type="button" class="cz-big" data-cz="go:ruleadd"><b>Add the first one</b></button></div>';
    return l.map(function(r){ var h = halves(r), on = live().order.some(function(x){ return x.id === r.id && !x.un; }), a = saysOf(r.run), b = r.back !== false ? ['Put back as it was'] : saysOf(r.els);
      return '<div class="su-rule' + (r.on ? '' : ' off') + '"><div class="su-rt"><button type="button" data-cz="go:rule/' + r.id + '">' + ic(ruleIcon(r)) + '<b>' + esc(title(r)) + '</b></button>' + X.sw('au-on:' + r.id, r.on, title(r)) + '</div><button type="button" class="su-two" data-cz="go:rule/' + r.id + '">' +
        [[h[0], a, on], [h[1], b, 0]].map(function(q, i){ return '<span class="' + (i ? 'g' : '') + (q[2] ? ' on' : '') + '"><small>' + esc(q[0]) + (q[2] ? ' \u00b7 now' : '') + '</small>' + (q[1].length ? q[1] : ['Nothing yet']).map(function(x){ return '<b>' + esc(x) + '</b>'; }).join('') + '</span>'; }).join('') + '</button></div>'; }).join('') + '<p class="cz-p">This works while Press Play is open or playing. If it was closed, it catches up when you open it.</p>';
  }, change:onoff });
  function onoff(t){ var a = t.dataset.czs || ''; if (a.indexOf('au-on:')) return false; var r = rule(a.slice(6)); r.on = t.checked; saveAuto(); check(); C.draw(); return true; }
  C.add('ruleadd', { title:'When?', html:function(){
    var seen = {}, devs = now.outs.map(function(d){ return { type:d.type, name:devName(d), on:1 }; }).concat(auto().seen).filter(function(d){ var k = d.type + d.name; if (seen[k]) return false; return (seen[k] = 1); });
    var P = A() ? A().playlists() : [];
    return (native ? X.h4('Something connects') + (devs.length ? '<div class="cz-list">' + devs.map(function(d){ return '<button type="button" class="cz-row" data-cz="au-dev:' + esc(d.type + '|' + d.name) + '"><span class="cz-ti">' + ic(kindOf(d)) + '</span><span><b>' + esc(d.name) + '</b>' + (d.on ? '<small>Connected now</small>' : '') + '</span>' + svg('go') + '</button>'; }).join('') + '</div>' : '') + '<p class="cz-p">' + (devs.length ? 'Not in the list? Connect it once, and it shows up here.' : 'Connect your headphones, speaker or car now, and they show up here.') + '</p>' : '') +
      X.h4('Something else') + '<div class="cz-list">' + listRow('au-new:time', 's-clock', 'A time of day') + (pendingSetup ? '' : listRow('au-new:video', 's-film', 'A video plays')) + (P.length ? listRow('go:rulepl', 's-list', 'A playlist plays') : '') + (now.batt != null ? listRow('au-new:batt', 's-batt', 'The battery is low') + listRow('au-new:charge', 's-plug', 'It is charging') : '') + '</div>';
  }, tap:tapNew });
  C.add('rulepl', { title:'Which playlist?', html:function(){ return '<div class="cz-list">' + A().playlists().map(function(p){ return listRow('au-pl:' + p.id, 's-list', p.name); }).join('') + '</div>'; }, tap:tapNew });
  function tapNew(k, v){
    var w; if (k === 'au-dev'){ var i = v.indexOf('|'), n = v.slice(i + 1); w = { t:'dev', type:v.slice(0, i), name:n }; w.kind = kindOf(w); }
    else if (k === 'au-pl') w = { t:'pl', v:v }; else if (k === 'au-new') w = v === 'time' ? { t:'time', from:'22:00', to:'06:00' } : v === 'batt' ? { t:'batt', v:20 } : { t:v }; else return false;
    var r = { id:uid(), on:true, when:w, run:[], back:true, els:[] }, was = w.t === 'dev' && auto().rules.find(function(x){ return x.when.t === 'dev' && x.when.type === w.type && x.when.name === w.name; });
    if (was) r = was; else auto().rules.push(r);
    if (pendingSetup) { r.run = r.run.filter(function(d){ return d.k !== 'setup'; }); r.run.unshift({ k:'setup', v:pendingSetup }); pendingSetup = ''; }
    else if (pendingAct){ r.run.push({ k:'act', v:pendingAct }); pendingAct = ''; }
    else if (!was && w.t === 'dev' && w.kind === 'phones' && w.type === 'bt') r.run.push({ k:'latency', v:DO.latency.def() });
    saveAuto(); if (k === 'au-pl') C.back(); C.swap('rule/' + r.id); check(); return true;
  }
  function part(x, v){ var a = Math.min(x.range[0], v), b = Math.max(x.range[1], v); return Math.round((v - a) / (b - a) * 1000) / 10 + '%'; }
  function doRow(r, half, d, i){
    var x = DO[d.k], a = r.id + '/' + half + '/' + i, del = '<button type="button" class="cz-ib su-x" data-cz="au-del:' + a + '" aria-label="Take out ' + esc(x.name) + '">' + svg('x') + '</button>';
    if (x.range) return '<div class="su-do"><div class="cz-row"><span class="cz-ti">' + svg(x.icon) + '</span><span><b>' + x.name + '</b></span><output>' + Math.round(d.v) + x.unit + '</output>' + del + '</div><input type="range" aria-label="' + x.name + '" data-aur="' + a + '" min="' + Math.min(x.range[0], d.v) + '" max="' + Math.max(x.range[1], d.v) + '" step="' + x.range[2] + '" value="' + d.v + '" style="--p:' + part(x, d.v) + '">' + (x.sub ? '<div class="su-sub"><small>' + x.sub + '</small><button type="button" class="su-use" data-cz="au-measure:' + a + '">Measure</button></div>' : '') + '</div>';
    return '<div class="cz-row"><span class="cz-ti">' + svg(x.icon) + '</span><span><b>' + x.name + '</b></span>' + (x.opts ? '<select class="cz-pos su-sel" data-aus="' + a + '" aria-label="' + x.name + '">' + (nameIn(x.opts(), d.v) ? '' : '<option value="">Pick one</option>') + x.opts().map(function(o){ return '<option value="' + esc(o[0]) + '"' + (o[0] === d.v ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select>' : '') + del + '</div>';
  }
  function half(r, h){ return '<div class="cz-list">' + r[h].filter(function(d){ return DO[d.k]; }).map(function(d, i){ return doRow(r, h, d, i); }).join('') + '<button type="button" class="su-add" data-cz="go:ruledo/' + r.id + '/' + h + '">' + svg('plus') + 'Add something</button></div>'; }
  C.add('rule', { title:function(id){ var r = rule(id); return r ? short(r) : 'Automatic'; }, right:function(id){ var r = rule(id); return r ? X.sw('au-on:' + id, r.on, 'On') : ''; }, html:function(id){
    var r = rule(id); if (!r) return '<p class="cz-p">That one no longer exists.</p>'; var w = r.when, h = heads(r);
    return (w.t === 'time' ? '<div class="cz-list su-time"><label class="cz-row"><span><b>From</b></span><input type="time" class="cz-in" data-auw="' + id + '/from" value="' + esc(w.from) + '"></label><label class="cz-row"><span><b>To</b></span><input type="time" class="cz-in" data-auw="' + id + '/to" value="' + esc(w.to) + '"></label></div>' : '') +
      (w.t === 'batt' ? X.h4('Under') + X.seg('au-batt', [[10, '10%'], [15, '15%'], [20, '20%'], [30, '30%'], [50, '50%']].map(function(o){ return [String(o[0]), o[1]]; }), String(w.v)) : '') +
      X.h4(h[0]) + half(r, 'run') +
      X.h4(h[1]) + '<div class="cz-list">' + listRow('au-back:1', 's-undo', 'Put everything back', r.back !== false ? '<span class="su-ck">' + ic('check') + '</span>' : ' ') + listRow('au-back:0', 's-list', 'Do something else', r.back === false ? '<span class="su-ck">' + ic('check') + '</span>' : ' ') + '</div>' + (r.back === false ? '<div style="height:12px"></div>' + half(r, 'els') : '') +
      (w.t === 'dev' ? X.h4('What is it?') + X.seg('au-kind', [['phones', 'Headphones'], ['car', 'Car'], ['speaker', 'Speaker or TV']], w.kind) : '') + '<button type="button" class="cz-del" data-cz="au-kill:' + id + '">Delete</button>';
  }, tap:function(k, v, t){
    var id = C.page().slice(5), r = rule(id), p = v.split('/'), was = r && r.run.map(keyOf); if (!r) return false;
    if (k === 'au-back'){ r.back = v === '1'; saveAuto(); C.draw(); }
    else if (k === 'au-kind'){ r.when.kind = v; saveAuto(); C.draw(); }
    else if (k === 'au-batt'){ r.when.v = +v; saveAuto(); check(); C.draw(); }
    else if (k === 'au-del'){ gone(r); r[p[1]].splice(+p[2], 1); saveAuto(); touched(r, was); C.draw(); }
    else if (k === 'au-measure') measure(r, p[1], +p[2]);
    else if (k === 'au-kill'){ if (!t._sure){ t._sure = 1; t.textContent = 'Tap again to delete it'; return true; } gone(r); auto().rules = auto().rules.filter(function(x){ return x !== r; }); saveAuto(); check(); C.back(); }
    else return false; return true;
  }, change:function(t){
    if (onoff(t)) return true; var p, r;
    if (t.dataset.aus){ p = t.dataset.aus.split('/'); r = rule(p[0]); var was = r.run.map(keyOf); r[p[1]][+p[2]].v = t.value; saveAuto(); if (p[1] === 'run') touched(r, was); return true; }
    if (t.dataset.auw){ p = t.dataset.auw.split('/'); if (/^\d\d:\d\d/.test(t.value)){ r = rule(p[0]); r.when[p[1]] = t.value.slice(0, 5); saveAuto(); check(); document.querySelector('#pp-customize .cz-top h3').textContent = short(r); } return true; }
    if (t.dataset.aur){ p = t.dataset.aur.split('/'); saveAuto(); if (p[1] === 'run') touched(rule(p[0])); return true; }
    return false;
  }, input:function(t){ if (!t.dataset.aur) return !!(t.dataset.aus || t.dataset.auw); var p = t.dataset.aur.split('/'), d = rule(p[0])[p[1]][+p[2]]; d.v = +t.value; t.style.setProperty('--p', part(DO[d.k], d.v)); t.closest('.su-do').querySelector('output').textContent = Math.round(d.v) + DO[d.k].unit; return true; } });
  C.add('ruledo', { title:'Add something', html:function(a){
    var p = a.split('/'), r = rule(p[0]); if (!r) return ''; var have = r[p[1]].map(function(d){ return d.k; });
    return '<div class="cz-list">' + Object.keys(DO).filter(function(k){ var x = DO[k]; return (x.many || have.indexOf(k) < 0) && (!x.can || x.can()) && !(k === 'setup' && r.when.t === 'video'); }).map(function(k){ return listRow('au-add:' + a + '/' + k, DO[k].icon, DO[k].name, svg('plus')); }).join('') + '</div>';
  }, tap:function(k, v){ if (k !== 'au-add') return false; var p = v.split('/'), r = rule(p[0]), x = DO[p[2]], d = { k:p[2] }, was = r.run.map(keyOf); if (x.def) d.v = x.def(); r[p[1]].push(d); saveAuto(); if (p[1] === 'run'){ var on = live().order.find(function(o){ return o.id === r.id; }); touched(r, was); if (on && !on.un && d.k === 'setup') settle(['setup'], null); } C.back(); return true; } });
  // The latency ruler (the one in the player's menu) opens on top; what it is set to when it closes belongs to these headphones
  function measure(r, h, i){
    var d = r[h][i], T = tune(), was = T.latency(); T.latency(d.v); document.body.classList.add('su-meas'); T.measure();
    var iv = setInterval(function(){ var c = document.getElementById('lt-close'); if (c && c.offsetParent) return; clearInterval(iv); document.body.classList.remove('su-meas'); d.v = T.latency(); saveAuto(); var on = live().order.some(function(x){ return x.id === r.id && !x.un; }); if (!on) T.latency(was); else touched(r); C.draw(); }, 400);
  }

  // ---------- start ----------
  function phoneIs(d){
    if (!d) return; now.outs = d.outs || []; if (d.batt != null){ now.batt = d.batt; now.charging = !!d.charging; }
    var a = auto(), n = 0; now.outs.forEach(function(x){ var y = { type:x.type, name:devName(x) }; if (!a.seen.some(function(z){ return z.type === y.type && z.name === y.name; })){ a.seen.unshift(y); n++; } }); if (n){ a.seen = a.seen.slice(0, 20); saveAuto(); }
    check(); if (C.page() === 'ruleadd' || C.page() === 'auto') C.draw();
  }
  function start(){
    if (!A() || !A().tune){ setTimeout(start, 200); return; }
    var b = null; try { b = JSON.parse(sessionStorage.getItem('ppSetupBack') || 'null'); sessionStorage.removeItem('ppSetupBack'); } catch(e){}
    if (b){ var K = window.__ppHomeKit; if (b.player && K && K.hasTrack && K.hasTrack()) K.openPlayer(); if (b.page) C.open(/^(setup|setups|auto)/.test(b.page) ? b.page.replace(/^setup(in|name).*/, 'setups') : 'home'); if (b.msg) setTimeout(function(){ say(b.msg); }, 700); }
    var l = live(); if (l.again){ delete l.again; keep(); Object.keys(l.base).forEach(function(k){ var d = onTop(k); if (d) setNow(k, d.k === 'off' ? false : d.v); }); }
    var go = function(){ ready = true; check(); setInterval(check, 5000); document.addEventListener('visibilitychange', function(){ if (!document.hidden) check(); }); ['play', 'pause', 'loadedmetadata'].forEach(function(e){ ['audio', 'video-el'].forEach(function(id){ var m = document.getElementById(id); if (m) m.addEventListener(e, function(){ setTimeout(check, 300); }); }); }); };
    window.addEventListener('ppphone', function(e){ phoneIs(e.detail); });
    if (native && PPNative.phone) PPNative.phone().then(function(d){ if (d) phoneIs(d); go(); }, go);
    else { if (navigator.getBattery) navigator.getBattery().then(function(b){ var f = function(){ phoneIs({ outs:[], batt:Math.round(b.level * 100), charging:b.charging }); }; f(); b.addEventListener('levelchange', f); b.addEventListener('chargingchange', f); }).catch(function(){}); go(); }
  }
  (window.__ppLibReady || Promise.resolve()).then(function(){ setTimeout(start, 400); });

  window.PPSetups = { rows:function(){ var d = data(), c = find(d.cur), n = auto().rules.filter(function(r){ return r.on; }).length; return X.row('go:setups', 'Setups', c ? c.name + ' is on' : 'Save the whole app under a name, and switch in one tap') + X.row('go:auto', 'Automatic', n ? n + (n > 1 ? ' things happen by themselves' : ' thing happens by itself') : (native ? 'When headphones connect, at night, on low battery' : 'At night, when a video plays, on low battery')); }, use:use, add:add, undo:undo, check:check, clean:cleanFile, say:say, picture:phone, things:DO, part:part,
    phone:function(){ var d = now.outs[now.outs.length - 1]; return { batt:now.batt, charging:now.charging, out:d ? devName(d) : '' }; },
    // one of your own buttons, by itself (pp-buttons.js)
    by:function(id){ return auto().rules.filter(function(r){ return r.run.concat(r.els || []).some(function(d){ return d.k === 'act' && d.v === id; }); }).map(function(r){ return { id:r.id, name:title(r), icon:'s-' + ruleIcon(r) }; }); },
    addFor:function(id){ pendingAct = id; C.go('ruleadd'); },
    drop:function(id){ auto().rules.forEach(function(r){ ['run', 'els'].forEach(function(h){ r[h] = (r[h] || []).filter(function(d){ return !(d.k === 'act' && d.v === id); }); }); }); saveAuto(); }, list:function(){ return data().list; } };
})();
