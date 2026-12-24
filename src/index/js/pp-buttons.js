// Your own buttons: one tap does several things, one after the other, with waits between them where you want them.
// The buttons themselves, and where they are, live in pp-widgets-mine.js (window.PPMyButtons). Here are what a step can be
// (K; what Automatic can do too comes from PPSetups.things), running them (window.PPButtons.run) and their pages in Customize.
(function(){
  'use strict';
  if (window.__ppAlarmPage || !window.PPCustomize || !window.PPMyButtons || !window.PPSetups) return;
  var C = window.PPCustomize, X = C.kit, B = window.PPMyButtons, D = PPSetups.things, esc = X.esc, svg = X.svg;
  var W = function(){ return window.PPWidgets; }, A = function(){ return window.__ppApi; };
  function toast(m){ if (window.ppToast) window.ppToast(m); }
  function act(a){ if (window.ppRunAction) window.ppRunAction(a); }
  function nameIn(l, v){ var x = l.find(function(y){ return y[0] === v; }); return x ? x[1] : ''; }
  C.icon('b-play', '<path d="M7 5l12 7-12 7z"/>'); C.icon('b-pause', '<path d="M8 5v14M16 5v14"/>'); C.icon('b-shuffle', '<path d="M16 3h5v5M4 20L21 3M21 16v5h-5M15 15l6 6M4 4l5 5"/>'); C.icon('b-moon', '<path d="M21 12.800A9 9 0 1111.200 3a7 7 0 009.800 9.800z"/>');
  C.icon('b-speed', '<path d="M4 18a9 9 0 1116 0"/><path d="M12 14l4-5"/>'); C.icon('b-page', '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6"/>'); C.icon('b-more', '<circle cx="5" cy="12" r="1.500"/><circle cx="12" cy="12" r="1.500"/><circle cx="19" cy="12" r="1.500"/>');
  C.icon('b-wait', '<circle cx="12" cy="12" r="8.500"/><path d="M12 7.500V12l3 2"/>'); C.icon('b-hand', '<path d="M8 13V5.500a1.500 1.500 0 013 0V12m0-1.500v-6a1.500 1.500 0 013 0V12m0-5.500a1.500 1.500 0 013 0V15a6 6 0 01-6 6h-1a6 6 0 01-5-2.700l-2.600-4a1.500 1.500 0 012.400-1.800L8 15"/>');

  // ---------- what a step can be: name, picture, what to pick (opts) or how much (range), what it says, doing it ----------
  function themes(){ return window.PPTheme ? PPTheme.presets().map(function(p){ return [p.id, p.name]; }) : []; }
  function pages(){ return [['player', 'The player'], ['home', 'Home'], ['library', 'Library'], ['playlists', 'Playlists']].concat((W() ? W().pages() : []).map(function(p){ return ['page:' + p.id, p.name]; })); }
  function others(){ return (W() ? W().actions() : []).filter(function(a){ return !/^my[a-z]+$/.test(a.id); }).map(function(a){ return [a.id, a.label]; }); }
  function lists(){ return [['shuffleall', 'Everything'], ['shuffleaud', 'Music'], ['shufflevid', 'Videos']].concat(A() ? A().playlists().filter(function(p){ return !p.libOnly; }).map(function(p){ return ['pl:' + p.id, p.name]; }) : []); }
  var K = {
    shuffle:{ name:'Shuffle', icon:'b-shuffle', def:'shuffleall', opts:lists, say:function(v){ return 'Shuffle ' + (nameIn(lists(), v) || 'a deleted playlist').replace(/^[EMV](?=verything$|usic$|ideos$)/, function(c){ return c.toLowerCase(); }); }, run:act },
    play:{ name:'Keep playing', icon:'b-play', say:function(){ return 'Keep playing'; }, run:function(){ D.play.run(); } },
    pause:{ name:'Pause', icon:'b-pause', say:function(){ return 'Pause'; }, run:function(){ D.pause.run(); } },
    vol:{ from:'vol', slow:1 }, eq:{ from:'eq' }, bass:{ from:'bass' }, reverb:{ from:'reverb' }, latency:{ from:'latency' },
    speed:{ name:'Speed', icon:'b-speed', range:[50, 200, 5], unit:'%', def:100, say:function(v){ return 'Speed ' + v / 100 + '\u00d7'; }, run:function(v){ var s = document.getElementById('speed-slider'); if (s){ s.value = v / 100; s.dispatchEvent(new Event('input', { bubbles:true })); s.dispatchEvent(new Event('change', { bubbles:true })); } } },
    sleep:{ name:'Sleep timer', icon:'b-moon', def:'30', opts:function(){ return [['10', '10 minutes'], ['15', '15 minutes'], ['20', '20 minutes'], ['30', '30 minutes'], ['45', '45 minutes'], ['60', '1 hour'], ['90', '1 hour 30'], ['end', 'After this track'], ['off', 'Off']]; }, say:function(v){ return v === 'end' ? 'Stop after this track' : v === 'off' ? 'Sleep timer off' : 'Stop in ' + nameIn(K.sleep.opts(), v); }, run:function(v){ act(v === 'end' ? 'sleepend' : v === 'off' ? 'sleepoff' : 'sleep:' + v); } },
    layout:{ from:'layout' },
    theme:{ name:'Colors', icon:'style', def:'midnight', opts:themes, say:function(v){ return (nameIn(themes(), v) || 'Other') + ' colors'; }, run:function(v){ PPTheme.use(v); } },
    open:{ name:'Open a screen', icon:'b-page', def:'player', opts:pages, say:function(v){ return 'Open ' + (v === 'player' ? 'the player' : nameIn(pages(), v) || 'a deleted page'); }, run:function(v){ if (v.indexOf('page:') === 0) W().openPage(v.slice(5)); else act(v); } },
    off:{ from:'off' }, on:{ name:'Switch a feature on', icon:'s-star', def:function(){ return D.off.def(); }, opts:function(){ return D.off.opts(); }, say:function(v){ return nameIn(D.off.opts(), v) + ' on'; }, run:function(v){ window.PPModules.set(v, true); } },
    setup:{ from:'setup' },
    act:{ name:'Something else', icon:'b-more', def:'next', opts:others, say:function(v){ return nameIn(others(), v) || 'Something'; }, run:act }
  };
  Object.keys(K).forEach(function(k){
    var x = K[k], d = x.from && D[x.from]; if (!d) return;
    ['name', 'icon', 'def', 'opts', 'range', 'unit', 'say', 'can'].forEach(function(p){ if (d[p] != null) x[p] = d[p]; });
    x.get = d.get; x.run = function(v){ if (k === 'setup') PPSetups.use(v); else if (k === 'off') window.PPModules.set(v, false); else d.put(v); };
  });
  function defOf(x){ return typeof x.def === 'function' ? x.def() : x.def; }

  // ---------- doing it ----------
  var WAITS = [0, 10, 30, 60, 300, 600, 900, 1800, 3600, 7200], SLOW = [0, 10, 30, 60], going = {}, CARRY = 'ppButtonCarry';
  function time(s){ return s < 60 ? s + ' seconds' : s < 3600 ? s / 60 + (s === 60 ? ' minute' : ' minutes') : s / 3600 + (s === 3600 ? ' hour' : ' hours'); }
  function slowly(v, secs, me){
    var from = K.vol.get(), t0 = Date.now(), iv = setInterval(function(){
      var p = Math.min(1, (Date.now() - t0) / secs / 1000); if (me.stop){ clearInterval(iv); return; } K.vol.run(Math.round(from + (v - from) * p)); if (p >= 1) clearInterval(iv); }, 250);
    me.fades.push(iv);
  }
  function step(id, steps, i, me){
    if (me.stop) return; var s = steps[i]; if (!s){ if (going[id] === me) delete going[id]; return; }
    var x = K[s.k];
    if (x){
      // another setup starts the page again: what is left is done by the page that starts then
      if (s.k === 'setup'){ try { sessionStorage.setItem(CARRY, JSON.stringify({ id:id, steps:steps.slice(i + 1), at:Date.now() + ((steps[i + 1] || {}).wait || 0) * 1000 })); } catch(e){} }
      try { if (s.k === 'vol' && s.slow) slowly(s.v, s.slow, me); else x.run(s.v); } catch(e){}
      if (s.k === 'setup'){ setTimeout(function(){ try { sessionStorage.removeItem(CARRY); } catch(e){} next(id, steps, i, me); }, 1500); return; }   // (it was on already: nothing started again)
    }
    next(id, steps, i, me);
  }
  function next(id, steps, i, me, ms){ var n = steps[i + 1]; if (!n){ step(id, steps, i + 1, me); return; } me.t = setTimeout(function(){ step(id, steps, i + 1, me); }, ms != null ? ms : (n.wait || 0) * 1000 || 120); }
  function stop(id){ var m = going[id]; if (!m) return false; m.stop = true; clearTimeout(m.t); delete going[id]; return true; }
  function run(id){
    var b = B.get(id); if (!b) return; if (stop(id)){ toast(b.name + ' stopped.'); return; }
    if (!b.steps.length){ toast(b.name + ' does nothing yet. Add a step in Customize > Your buttons.'); return; }
    var me = going[id] = { fades:[] }, wait = b.steps.reduce(function(n, s, i){ return n + (i && s.wait || 0); }, 0);
    PPSetups.say({ icon:'s-auto', t:b.name, s:wait ? b.steps.length + ' steps. Tap it again to stop.' : b.steps.map(say).join(', ') });
    step(id, b.steps.map(function(s){ return Object.assign({}, s); }), 0, me);
  }
  function say(s){ var x = K[s.k]; return x ? x.say(s.v) : ''; }
  (window.__ppLibReady || Promise.resolve()).then(function(){
    var c = null; try { c = JSON.parse(sessionStorage.getItem(CARRY) || 'null'); sessionStorage.removeItem(CARRY); } catch(e){}
    if (c && Array.isArray(c.steps) && c.steps.length) setTimeout(function(){ var me = going[c.id] = { fades:[] }; next(c.id, c.steps, -1, me, Math.max(0, c.at - Date.now())); }, 1500);
  });

  // ---------- the pages ----------
  var READY = [
    { name:'Bedtime', icon:'moon', color:'#6d7bd6', steps:[{ k:'shuffle', v:'shuffleaud' }, { k:'vol', v:35, slow:30 }, { k:'sleep', v:'30' }] },
    { name:'Party', icon:'fire', color:'#e0663f', steps:[{ k:'shuffle', v:'shuffleaud' }, { k:'eq', v:'bass' }, { k:'vol', v:100, slow:10 }] },
    { name:'Focus', icon:'headphones', color:'#3f9d86', steps:[{ k:'shuffle', v:'shuffleaud' }, { k:'vol', v:45 }, { k:'pause', wait:1800 }] }
  ];
  function badge(b, big){ var c = b.color || 'var(--accent)'; return '<span class="mb-ic' + (big ? ' big' : '') + '" style="background:' + esc(c) + '">' + B.icon(b.icon) + '</span>'; }
  function rowOf(b, go, sub){ return '<button type="button" class="cz-row" data-cz="' + go + '">' + badge(b) + '<span><b>' + esc(b.name) + '</b><small>' + esc(sub) + '</small></span>' + svg('go') + '</button>'; }
  C.add('buttons', { title:'Your buttons', html:function(){
    var l = B.list(), left = READY.filter(function(r){ return !l.some(function(b){ return b.name === r.name; }); });
    return (l.length ? '<div class="cz-list">' + l.map(function(b){ return rowOf(b, 'go:button/' + b.id, b.steps.length ? b.steps.map(say).join(', ') : 'Nothing yet'); }).join('') + '</div>' :
      '<p class="cz-p">One tap that does several things: shuffle a playlist, turn the volume down slowly, start the sleep timer. Put it on any screen, on the quick bar or on a gesture.</p>') +
      '<button type="button" class="cz-dash" data-cz="mb-new">' + svg('plus') + 'Make a button</button>' +
      (left.length ? X.h4('Or start from one of these') + '<div class="cz-list">' + left.map(function(r){ return rowOf(r, 'mb-ready:' + READY.indexOf(r), r.steps.map(say).join(', ')); }).join('') + '</div>' : '');
  }, tap:function(k, v){
    if (k === 'mb-new') C.go('button/' + B.add({ name:'My button', icon:'bolt', steps:[] }).id); else if (k === 'mb-ready') C.go('button/' + B.add(READY[+v]).id); else return false; return true;
  } });
  function stepRow(b, s, i){
    var x = K[s.k], a = b.id + '/' + i; if (!x) return '';
    var pick = x.opts ? '<select class="cz-pos mb-sel" data-mbs="' + a + '" aria-label="' + esc(x.name) + '">' + (nameIn(x.opts(), s.v) ? '' : '<option value="">Pick one</option>') + x.opts().map(function(o){ return '<option value="' + esc(o[0]) + '"' + (o[0] === s.v ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select>' : '';
    return '<div class="cz-row mb-step" data-tk="' + i + '">' + (i ? '<button type="button" class="mb-wait' + (s.wait ? ' on' : '') + '" data-cz="go:btnwait/' + a + '">' + (s.wait ? svg('b-wait') + 'After ' + time(s.wait) : 'Right after') + '</button>' : '') +
      '<div class="mb-line"><span class="cz-grip mb-n" aria-label="Step ' + (i + 1) + ', drag to move">' + (i + 1) + '</span><span class="mb-t"><b>' + esc(x.name) + '</b>' + pick + '</span>' + (x.range ? '<output>' + Math.round(s.v) + x.unit + '</output>' : '') + '<button type="button" class="cz-ib su-x" data-cz="mb-del:' + a + '" aria-label="Take out ' + esc(x.name) + '">' + svg('x') + '</button></div>' +
      (x.range ? '<div class="su-do mb-rg"><input type="range" aria-label="' + esc(x.name) + '" data-mbr="' + a + '" min="' + x.range[0] + '" max="' + x.range[1] + '" step="' + x.range[2] + '" value="' + s.v + '" style="--p:' + PPSetups.part(x, s.v) + '"></div>' : '') +
      (x.slow ? '<div class="mb-slow">' + X.seg('mb-slow:' + a, SLOW.map(function(n){ return [String(n), n ? 'In ' + (n < 60 ? n + ' s' : '1 min') : 'At once']; }), String(s.slow || 0)) + '</div>' : '') + '</div>';
  }
  function wheres(id){
    var on = [['home', 'Home'], ['player', 'Player']].concat(W().pages().map(function(p){ return ['page:' + p.id, p.name]; }), [['bar', 'Quick bar'], ['tab', 'Tab bar']]).filter(function(w){ return B.on(id, w[0]); }).map(function(w){ return w[1]; });
    var G = window.__ppGestures; if (G){ if (G.get('hold') === id) on.push('Holding the cover'); if (G.get('twoFingerTap') === id) on.push('Two-finger tap'); } return on.concat(PPSetups.by(id).map(function(r){ return r.name; }));
  }
  C.add('button', { title:function(id){ return (B.get(id) || {}).name || 'Button'; }, right:function(id){ return B.get(id) ? '<button type="button" class="su-pill" data-cz="mb-try:' + id + '">' + svg('play') + 'Try it</button>' : ''; }, html:function(id){
    var b = B.get(id); if (!b) return '<p class="cz-p">That button no longer exists.</p>'; var w = wheres(id);
    return '<div class="cz-list"><button type="button" class="cz-row" data-cz="go:btnlook/' + id + '">' + badge(b) + '<span><b>' + esc(b.name) + '</b><small>Name, picture and color</small></span>' + svg('go') + '</button>' +
      '<button type="button" class="cz-row" data-cz="go:btnwhere/' + id + '"><span class="cz-ti">' + svg('b-hand') + '</span><span><b>Where is it?</b><small>' + esc(w.length ? w.join(', ') : 'Nowhere yet') + '</small></span>' + svg('go') + '</button></div>' +
      X.h4('What it does') + (b.steps.length ? '<div class="cz-list mb-steps">' + b.steps.map(function(s, i){ return stepRow(b, s, i); }).join('') + '</div>' : '') + '<button type="button" class="cz-dash" data-cz="go:btnadd/' + id + '">' + svg('plus') + (b.steps.length ? 'Add a step' : 'Add the first step') + '</button>' +
      '<button type="button" class="cz-del" data-cz="mb-kill:' + id + '">Delete this button</button>';
  }, after:function(m, id){ X.drag(m, function(from, to){ var b = B.get(id), s = b.steps.splice(+from, 1)[0]; b.steps.splice(to, 0, s); B.save(); }); },
  tap:function(k, v, t){
    var p = v.split('/'), b = B.get(p[0]); if (!b) return false;
    if (k === 'mb-try') run(p[0]);
    else if (k === 'mb-del'){ b.steps.splice(+p[1], 1); B.save(); C.draw(); }
    else if (k === 'mb-slow'){ var q = p[1].split(':'); b.steps[+q[0]].slow = +q[1]; B.save(); C.draw(); }
    else if (k === 'mb-kill'){ if (!t._sure){ t._sure = 1; t.textContent = 'Tap again to delete it'; return true; } stop(p[0]); PPSetups.drop(p[0]); B.remove(p[0]); toast('Deleted.'); C.back(); }
    else return false; return true;
  }, change:function(t){
    if (t.dataset.mbs){ var p = t.dataset.mbs.split('/'); B.get(p[0]).steps[+p[1]].v = t.value; B.save(); return true; } if (t.dataset.mbr){ B.save(); return true; } return false;
  }, input:function(t){ if (!t.dataset.mbr) return !!t.dataset.mbs; var p = t.dataset.mbr.split('/'), s = B.get(p[0]).steps[+p[1]]; s.v = +t.value; t.style.setProperty('--p', PPSetups.part(K[s.k], s.v)); t.closest('.mb-step').querySelector('output').textContent = s.v + K[s.k].unit; return true; } });
  C.add('btnadd', { title:'Add a step', html:function(id){
    return '<div class="cz-list">' + Object.keys(K).filter(function(k){ var x = K[k]; return x.name && (!x.can || x.can()) && !(k === 'latency' && !D.latency); }).map(function(k){ return '<button type="button" class="cz-row" data-cz="mb-add:' + id + '/' + k + '"><span class="cz-ti">' + svg(K[k].icon) + '</span><span><b>' + esc(K[k].name) + '</b></span>' + svg('plus') + '</button>'; }).join('') + '</div>';
  }, tap:function(k, v){ if (k !== 'mb-add') return false; var p = v.split('/'), b = B.get(p[0]), x = K[p[1]], s = { k:p[1] }; if (x.def != null) s.v = defOf(x); b.steps.push(s); B.save(); C.back(); return true; } });
  C.add('btnwait', { title:'When?', html:function(a){
    var p = a.split('/'), b = B.get(p[0]), s = b && b.steps[+p[1]]; if (!s) return '';
    return '<p class="cz-p">' + esc(say(s)) + ', after \u201c' + esc(say(b.steps[+p[1] - 1])) + '\u201d.</p><div class="cz-list">' + WAITS.map(function(n){ var on = (s.wait || 0) === n; return '<button type="button" class="cz-row" data-cz="mb-w:' + a + '/' + n + '" aria-pressed="' + on + '"><span><b>' + (n ? 'After ' + time(n) : 'Right after') + '</b></span>' + (on ? '<span class="su-ck">' + svg('s-check') + '</span>' : ' ') + '</button>'; }).join('') + '</div>';
  }, tap:function(k, v){ if (k !== 'mb-w') return false; var p = v.split('/'), s = B.get(p[0]).steps[+p[1]]; if (+p[2]) s.wait = +p[2]; else delete s.wait; B.save(); C.back(); return true; } });
  function dots(act, v, extra){ var pal = window.PPChoice.colors; return '<div class="pw-dots"><button type="button" class="pw-dot-t' + (v ? '' : ' on') + '" data-cz="' + act + ':">' + (extra || 'Theme') + '</button>' + pal.map(function(p){ return '<button type="button" data-cz="' + act + ':' + p + '" style="--dot:' + p + '" aria-label="Color ' + p + '"' + (v === p ? ' class="on"' : '') + '></button>'; }).join('') + '<label aria-label="Any color"' + (v && pal.indexOf(v) < 0 ? ' class="on" style="--dot:' + esc(v) + '"' : '') + '><input type="color" data-czcol="' + act + '" value="' + esc(v || '#6ee7d0') + '"></label></div>'; }
  X.dots = dots;
  C.add('btnlook', { title:'Picture and color', html:function(id){
    var b = B.get(id); if (!b) return '';
    return '<div class="mb-prev">' + badge(b, 1) + '</div><div class="cz-list"><label class="cz-row"><span><b>Name</b></span><input type="text" class="cz-in" maxlength="24" data-mbn="' + id + '" value="' + esc(b.name) + '"></label></div>' +
      X.h4('Color') + dots('mb-col', b.color) + X.h4('Picture') + '<div class="mb-icons">' + B.icons.map(function(n){ return '<button type="button" data-cz="mb-icon:' + n + '" aria-label="' + n + '" aria-pressed="' + (n === b.icon) + '"' + (n === b.icon ? ' class="on"' : '') + '>' + B.icon(n) + '</button>'; }).join('') + '</div>';
  }, tap:function(k, v){ var b = B.get(C.page().split('/')[1]); if (!b) return false; if (k === 'mb-col') b.color = v; else if (k === 'mb-icon') b.icon = v; else return false; B.save(); C.draw(); return true; },
  change:function(t){ if (t.dataset.czcol){ B.save(); C.draw(); return true; } return !!t.dataset.mbn; },
  input:function(t){ var b = B.get(C.page().split('/')[1]); if (t.dataset.czcol){ b.color = t.value; document.querySelector('.mb-prev .mb-ic').style.background = t.value; return true; } if (!t.dataset.mbn) return false; b.name = t.value.trim().slice(0, 24) || 'My button'; B.save(); return true; } });
  function whereRow(id, key, name, sub, on){ return '<div class="cz-row"><span><b>' + esc(name) + '</b>' + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</span>' + X.sw('mb-at:' + key, on, name) + '</div>'; }
  C.add('btnwhere', { title:'Where is it?', html:function(id){
    if (!B.get(id)) return ''; var G = window.__ppGestures, by = PPSetups.by(id);
    return X.h4('On the screen') + '<div class="cz-list">' + whereRow(id, 'home', 'Home', '', B.on(id, 'home')) + whereRow(id, 'player', 'Player', '', B.on(id, 'player')) + whereRow(id, 'bar', 'Quick bar', 'And in the player\u2019s menu', B.on(id, 'bar')) + whereRow(id, 'tab', 'Tab bar', '', B.on(id, 'tab')) + W().pages().map(function(p){ return whereRow(id, 'page:' + p.id, p.name, 'Your page', B.on(id, 'page:' + p.id)); }).join('') + '</div>' +
      '<p class="cz-p">It goes in at the end. Move it by changing that screen.</p>' + (G ? X.h4('With a finger, in the player') + '<div class="cz-list">' + whereRow(id, 'g:hold', 'Hold the cover', 'Instead of the wheel', G.get('hold') === id) + whereRow(id, 'g:twoFingerTap', 'Two-finger tap', '', G.get('twoFingerTap') === id) + '</div>' : '') +
      X.h4('By itself') + '<div class="cz-list">' + by.map(function(r){ return '<button type="button" class="cz-row" data-cz="go:rule/' + r.id + '"><span class="cz-ti">' + svg(r.icon) + '</span><span><b>' + esc(r.name) + '</b></span>' + svg('go') + '</button>'; }).join('') + '<button type="button" class="cz-row" data-cz="mb-by:' + id + '"><span class="cz-ti">' + svg('plus') + '</span><span><b>Pick a moment</b></span>' + svg('go') + '</button></div>';
  }, tap:function(k, v){ if (k !== 'mb-by') return false; PPSetups.addFor(v); return true; },
  change:function(t){ var a = t.dataset.czs || '', id = C.page().split('/')[1]; if (a.indexOf('mb-at:')) return false; a = a.slice(6); if (a.indexOf('g:') === 0) window.__ppGestures.set(a.slice(2), t.checked ? id : ''); else B.place(id, a, t.checked); C.draw(); return true; } });

  window.PPButtons = { run:run, stop:stop, running:function(id){ return !!going[id]; }, kinds:K, say:say };
})();
