// Motion: things that move with the music. For the whole app (Customize > Motion: Calm, Lively, Concert, Off), for one thing
// of it (the cover, the title...), and for one widget or part (its own settings, "Moves with the music": data-mo).
//   ppMotionV1  { set:'off'|'calm'|'lively'|'concert', no:{ player|mini|widgets }, own:{ cover|title|play|mini:{ m, s, f } } }
// Nothing is written per frame: the levels are read while a song plays, and on each beat (or a jump in the bass or the voice)
// the things on screen get one short Web Animation, added on top of whatever else moves them.
(function(){
  'use strict';
  if (window.__ppAlarmPage) return;
  var KEY = 'ppMotionV1', body = document.body, S = load(), calmQ = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : { matches:false };
  var MOVES = ['pulse', 'bounce', 'glow', 'sway', 'flash'], FROM = ['beat', 'bass', 'voice'];
  var THINGS = { cover:{ name:'Cover', at:'#art-ring', in:'player' }, title:{ name:'Title', at:'#np-title', in:'player' }, play:{ name:'Play button', at:'#play-btn', in:'player' }, mini:{ name:'Mini player\u2019s cover', at:'#pl-mini-art', in:'mini' } };
  var SETS = {
    calm:{ cover:[['pulse', 1, 'bass']], mini:[['pulse', 1, 'bass']] },
    lively:{ cover:[['pulse', 2, 'beat']], play:[['bounce', 1, 'beat']], mini:[['bounce', 1, 'beat']], widgets:[['pulse', 1, 'beat']] },
    concert:{ cover:[['pulse', 3, 'beat'], ['glow', 3, 'bass']], title:[['sway', 2, 'beat']], play:[['bounce', 3, 'beat']], mini:[['bounce', 2, 'beat'], ['sway', 3, 'beat']], widgets:[['bounce', 2, 'beat']] }
  };
  function load(){
    var o = null, r = { set:'off', no:{}, own:{} }; try { o = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch(e){}
    if (!o || typeof o !== 'object') return r; if (/^(calm|lively|concert)$/.test(o.set)) r.set = o.set;
    ['player', 'mini', 'widgets'].forEach(function(k){ if (o.no && o.no[k]) r.no[k] = 1; });
    ['cover', 'title', 'play', 'mini'].forEach(function(k){ var x = o.own && o.own[k]; if (x && (x.m === 'none' || /^(pulse|bounce|glow|sway|flash)$/.test(x.m))) r.own[k] = { m:x.m, s:Math.max(1, Math.min(3, +x.s || 2)), f:/^(bass|voice)$/.test(x.f) ? x.f : 'beat' }; }); return r;
  }
  function save(){ try { if (S.set === 'off' && !Object.keys(S.no).length && !Object.keys(S.own).length) localStorage.removeItem(KEY); else localStorage.setItem(KEY, JSON.stringify(S)); } catch(e){} wake(); }

  // ---------- one move ----------
  function move(el, m, s, side){
    var a = [0, .45, 1, 2][s] || 1, k, ms, add = 'add';
    if (m === 'pulse'){ k = [{ scale:'1' }, { scale:String(1 + .034 * a), offset:.22 }, { scale:'1' }]; ms = 380; }
    else if (m === 'bounce'){ k = [{ translate:'0 0' }, { translate:'0 ' + (-5 * a) + 'px', offset:.3 }, { translate:'0 0' }]; ms = 340; }
    else if (m === 'sway'){ k = [{ rotate:'0deg' }, { rotate:(side ? 1 : -1) * 1.4 * a + 'deg', offset:.4 }, { rotate:'0deg' }]; ms = 520; }
    else if (m === 'glow'){ k = [{}, { boxShadow:'0 0 ' + Math.round(16 + 16 * a) + 'px ' + Math.round(2 + 3 * a) + 'px var(--accent)', offset:.2 }, {}]; ms = 460; add = 'replace'; }
    else if (m === 'flash'){ k = [{}, { opacity:String(Math.max(.25, 1 - .26 * a)), offset:.15 }, {}]; ms = 300; add = 'replace'; }
    else return;
    try { el.animate(k, { duration:ms, easing:'ease-out', composite:add }); } catch(e){}
  }

  // ---------- hearing the music ----------
  var on = false, raf = 0, timer = 0, lastBeat = 0, env = { bass:[0, 0], voice:[0, 0] }, side = false, last = 0;
  function playing(){ var A = window.__ppApi; return !!(A && A.playing && A.playing()); }
  function own(k){ return S.own[k]; }
  function wants(){ return (S.set !== 'off' || Object.keys(S.own).some(function(k){ return S.own[k].m !== 'none'; }) || !!document.querySelector('[data-mo]')); }
  function still(){ return document.hidden || ppUnder() || calmQ.matches || body.classList.contains('pw-editing') || body.classList.contains('cz-open') || body.classList.contains('pp-lite'); }
  function seen(e){ var r = e.getBoundingClientRect(); return r.width > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth; }
  function hit(src){
    side = src === 'beat' ? !side : side; var open = body.hasAttribute('data-pl-player'), set = SETS[S.set] || {}, n = 0;
    Object.keys(THINGS).forEach(function(k){
      var t = THINGS[k], o = own(k), l = o ? (o.m === 'none' ? [] : [[o.m, o.s, o.f]]) : S.no[t.in] ? [] : set[k] || []; if (!l.length || (t.in === 'player') !== open || (k === 'cover' && body.classList.contains('pl-video'))) return;
      l = l.filter(function(m){ return m[2] === src; }); if (!l.length) return; var e = document.querySelector(t.at); if (!e || !seen(e)) return; l.forEach(function(m){ move(e, m[0], m[1], side); });
    });
    var w = S.no.widgets ? [] : (set.widgets || []).filter(function(m){ return m[2] === src; });
    if (w.length) document.querySelectorAll('.pw-zone .pw-box, #pc-layer > .pc-w').forEach(function(e){ if (n > 11 || e.querySelector('[data-mo]') || e.hasAttribute('data-mo') || !!e.closest('#pc-layer') !== open || !seen(e)) return; n++; w.forEach(function(m){ move(e, m[0], m[1], n % 2 ? side : !side); }); });
    document.querySelectorAll('[data-mo]').forEach(function(e){ var m = e.dataset.mo.split('|'); if (m[2] === src && n < 24 && seen(e)){ n++; move(e, m[0], +m[1], side); } });
  }
  function rise(k, v, now, gap){ var e = env[k], up = v > e[0] * 1.22 + .05 && now - e[1] > gap; e[0] += (v - e[0]) * (v > e[0] ? .3 : .05); if (up) e[1] = now; return up; }
  function tick(now){
    raf = 0; if (!on) return; if (still() || !playing() || !wants()){ on = false; return; }
    if (now - last >= 15){ last = now; window.__ppVizWant = performance.now();
      var L = window.__ppVizLevels && window.__ppVizLevels(), b = L && L.bands;
      if (b){ var sum = function(x, y){ var s = 0; for (var i = x; i < y; i++) s += b[i] || 0; return s / (y - x); };
        if (L.beatAt && L.beatAt !== lastBeat){ lastBeat = L.beatAt; hit('beat'); } if (rise('bass', sum(0, 4), now, 230)) hit('bass'); if (rise('voice', sum(10, 20), now, 190)) hit('voice'); } }
    raf = requestAnimationFrame(tick);
  }
  function wake(){ if (!on && !still() && playing() && wants()){ on = true; raf = raf || requestAnimationFrame(tick); } }
  timer = setInterval(wake, 700); document.addEventListener('visibilitychange', wake); window.addEventListener('pppodcover', wake);
  window.PPMotion = { get:function(){ return JSON.parse(JSON.stringify(S)); }, set:function(v){ if (SETS[v] || v === 'off'){ S.set = v; save(); } }, hit:hit, on:function(){ return on; } };

  // ---------- its pages ----------
  if (!window.PPCustomize) return;
  var C = window.PPCustomize, X = C.kit, esc = X.esc, N = [['none', 'None'], ['pulse', 'Pulse'], ['bounce', 'Bounce'], ['glow', 'Glow'], ['sway', 'Sway'], ['flash', 'Flash']];
  function demo(){ return '<div class="mo-demo" aria-hidden="true"><span class="mo-c">' + X.svg('music') + '</span><span class="mo-t"><i></i><i></i></span><span class="mo-p">' + X.svg('play') + '</span></div>'; }
  var beatT = 0;
  // the picture on the page moves as the app would, at a steady beat
  function show(el, list){ clearInterval(beatT); if (calmQ.matches) return; var sd = false, f = function(){ var d = document.querySelector('#pp-customize .mo-demo'); if (!d || !C.isOpen()){ clearInterval(beatT); return; } sd = !sd; list.forEach(function(x){ var e = d.querySelector(x[0]); if (e) move(e, x[1], x[2], sd); }); }; f(); beatT = setInterval(f, 560); }
  C.add('motion', { title:'Motion', html:function(){
    return demo() + X.seg('mo-set', [['off', 'Off'], ['calm', 'Calm'], ['lively', 'Lively'], ['concert', 'Concert']], S.set) +
      (S.set !== 'off' ? X.h4('What may move') + '<div class="cz-list">' + [['player', 'Player'], ['mini', 'Mini player'], ['widgets', 'Widgets']].map(function(p){ var none = p[0] === 'widgets' && S.set === 'calm'; return '<div class="cz-row' + (none ? ' off' : '') + '"><span><b>' + p[1] + '</b>' + (none ? '<small>Calm keeps them still</small>' : '') + '</span>' + (none ? '' : X.sw('mo-in:' + p[0], !S.no[p[0]], p[1])) + '</div>'; }).join('') + '</div>' : '') +
      X.h4('One thing by itself') + '<div class="cz-list">' + Object.keys(THINGS).map(function(k){ var o = own(k); return X.row('go:motionof/' + k, THINGS[k].name, o ? (o.m === 'none' ? 'Never moves' : N.find(function(n){ return n[0] === o.m; })[1] + ', with the ' + o.f) : S.set === 'off' ? '' : 'Like the rest'); }).join('') + '</div>' +
      '<p class="cz-p">Any widget can have its own too: tap it while you change a screen, then Look, Moves with the music.' + (calmQ.matches ? ' Your phone is set to show less motion, so nothing moves now.' : '') + '</p>';
  }, after:function(m){ var set = SETS[S.set] || {}, l = []; [['cover', '.mo-c'], ['title', '.mo-t'], ['play', '.mo-p']].forEach(function(p){ (set[p[0]] || []).forEach(function(x){ l.push([p[1], x[0], x[1]]); }); }); show(m, l); },
  tap:function(k, v){ if (k !== 'mo-set') return false; S.set = v; save(); C.draw(); return true; }, change:function(t){ var a = t.dataset.czs || ''; if (a.indexOf('mo-in:')) return false; if (t.checked) delete S.no[a.slice(6)]; else S.no[a.slice(6)] = 1; save(); return true; } });
  C.add('motionof', { title:function(k){ return THINGS[k].name; }, html:function(k){
    var o = own(k);
    return demo() + '<div class="cz-list"><div class="cz-row"><span><b>Like the rest</b><small>' + (S.set === 'off' ? 'Motion is off' : 'As ' + S.set.charAt(0).toUpperCase() + S.set.slice(1) + ' has it') + '</small></span>' + X.sw('mo-like:' + k, !o, 'Like the rest') + '</div></div>' +
      (o ? X.h4('How') + '<div class="mo-how">' + N.map(function(n){ return '<button type="button" data-cz="mo-m:' + n[0] + '" aria-pressed="' + (o.m === n[0]) + '"' + (o.m === n[0] ? ' class="on"' : '') + '>' + n[1] + '</button>'; }).join('') + '</div>' + (o.m !== 'none' ? X.h4('Strength') + X.seg('mo-s', [['1', 'Little'], ['2', 'Normal'], ['3', 'Strong']], String(o.s)) + X.h4('Follows') + X.seg('mo-f', [['beat', 'The beat'], ['bass', 'The bass'], ['voice', 'The voice']], o.f) : '') : '');
  }, after:function(m, k){ var o = own(k), at = k === 'title' ? '.mo-t' : k === 'play' ? '.mo-p' : '.mo-c'; show(m, o ? (o.m === 'none' ? [] : [[at, o.m, o.s]]) : ((SETS[S.set] || {})[k] || []).map(function(x){ return [at, x[0], x[1]]; })); },
  tap:function(k, v){ var o = own(C.page().split('/')[1]); if (!o) return false; if (k === 'mo-m') o.m = v; else if (k === 'mo-s') o.s = +v; else if (k === 'mo-f') o.f = v; else return false; save(); C.draw(); return true; },
  change:function(t){ var a = t.dataset.czs || ''; if (a.indexOf('mo-like:')) return false; a = a.slice(8); if (t.checked) delete S.own[a]; else S.own[a] = { m:'pulse', s:2, f:'beat' }; save(); C.draw(); return true; } });
})();
