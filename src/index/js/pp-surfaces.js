// What Customize can change about the things that open over the screens (window.PPSurfaces, saved in ppSurfacesV1): the queue,
// the player's menu, pop-ups and messages. Each choice is one attribute on <body> (data-sf-<thing>-<choice>) that
// pp-surfaces.css reads, or a number in a --sf- variable. A choice at its first (normal) value sets nothing.
(function(){
  'use strict';
  if (window.__ppAlarmPage) return;
  var KEY = 'ppSurfacesV1', body = document.body, S = {}, css = document.createElement('style');
  // name, choices: [key, label, kind, options]. seg: the first option is how the app comes. range: [least, most, normal, unit].
  var DEFS = {
    queue: { name:'Queue', opts:[
      ['place', 'Where it opens', 'place', [['', 'Tall sheet'], ['half', 'Half screen'], ['card', 'Card'], ['full', 'Whole screen'], ['side', 'At the side']]],
      ['rows', 'Song rows', 'seg', [['', 'Normal'], ['small', 'Compact'], ['big', 'Big covers']]],
      ['look', 'Background', 'seg', [['', 'Tinted'], ['plain', 'Plain'], ['glass', 'Glass']]],
      ['now', 'The song that is playing', 'show'], ['chips', 'Saved queues and presets', 'show'], ['art', 'Covers', 'show'], ['artist', 'Artists', 'show'], ['x', 'Remove buttons', 'show'], ['hint', 'Tips', 'show']] },
    menu: { name:'Player menu', opts:[
      ['place', 'Where it opens', 'place', [['', 'Right'], ['left', 'Left'], ['bottom', 'Bottom'], ['card', 'Card'], ['full', 'Whole screen']]],
      ['rows', 'Spacing', 'seg', [['', 'Normal'], ['small', 'Compact']]],
      ['look', 'Background', 'seg', [['', 'Plain'], ['glass', 'Glass']]],
      ['qb', 'Quick bar ticks', 'show'], ['labels', 'Group names', 'show']] },
    pop: { name:'Pop-ups', opts:[
      ['place', 'Where they open', 'place', [['', 'Bottom'], ['middle', 'Middle'], ['top', 'Top']]],
      ['look', 'Background', 'seg', [['', 'Plain'], ['glass', 'Glass']]],
      ['h', 'Tallest', 'range', [40, 95, 86, '%']], ['r', 'Corners', 'range', [0, 36, 22, '']], ['dim', 'Darken what is behind', 'range', [0, 85, 55, '%']]] },
    msg: { name:'Messages', opts:[
      ['place', 'Where they show', 'place', [['', 'Bottom'], ['middle', 'Middle'], ['top', 'Top']]],
      ['size', 'Size', 'seg', [['', 'Normal'], ['small', 'Small'], ['big', 'Big']]],
      ['look', 'Look', 'seg', [['', 'Plain'], ['accent', 'Accent'], ['glass', 'Glass']]]] }
  };
  function clean(o){
    var out = {}; if (!o || typeof o !== 'object') return out;
    Object.keys(DEFS).forEach(function(t){ var a = o[t], r = {}; if (!a || typeof a !== 'object') return;
      DEFS[t].opts.forEach(function(d){ var v = a[d[0]];
        if (d[2] === 'show'){ if (v === 'off') r[d[0]] = v; }
        else if (d[2] === 'range'){ v = +v; if (a[d[0]] != null && isFinite(v) && v !== d[3][2]) r[d[0]] = Math.max(d[3][0], Math.min(d[3][1], v)); }
        else if (v && d[3].some(function(x){ return x[0] === v; })) r[d[0]] = v; });
      if (t === 'menu') ['hide', 'order'].forEach(function(k){ if (Array.isArray(a[k])){ var l = a[k].filter(function(x, i){ return typeof x === 'string' && /^[a-z]{1,20}$/.test(x) && a[k].indexOf(x) === i && !(k === 'hide' && x === 'appearance'); }); if (l.length) r[k] = l; } });
      if (Object.keys(r).length) out[t] = r; });
    return out;
  }
  function apply(){
    var rules = '';
    Object.keys(DEFS).forEach(function(t){ var a = S[t] || {}; DEFS[t].opts.forEach(function(d){ var v = a[d[0]], at = 'data-sf-' + t + '-' + d[0];
      if (d[2] === 'range'){ if (v == null) body.removeAttribute(at); else { body.setAttribute(at, ''); rules += '--sf-' + t + '-' + d[0] + ':' + v + ';'; } }
      else if (v) body.setAttribute(at, v); else body.removeAttribute(at); }); });
    var m = S.menu || {}, c = rules ? 'body{' + rules + '}' : '';
    (m.hide || []).forEach(function(k){ c += '#menu-panel-body > .menu-item[data-mi="' + k + '"]{display:none}'; });
    if (m.order){ c += '#menu-panel-body{display:flex;flex-direction:column}#menu-panel-body > *{flex:none;order:-1}#menu-panel-body > .menu-section-label{display:none}';
      items().forEach(function(x, i){ c += '#menu-panel-body > .menu-item[data-mi="' + x.id + '"]{order:' + i + '}'; }); }
    css.textContent = c; if (!css.parentNode) document.head.appendChild(css);
  }
  // the menu's own rows, in the order they show
  function mark(){ document.querySelectorAll('#menu-panel-body > .menu-item').forEach(function(e){ var s = e.querySelector('[data-slot]'); if (s && !e.dataset.mi) e.dataset.mi = s.dataset.slot; }); }
  function items(){
    var m = S.menu || {}, o = m.order || [], h = m.hide || [], l = [].map.call(document.querySelectorAll('#menu-panel-body > .menu-item[data-mi]'), function(e, i){
      var t = e.querySelector('.menu-item-title span'), g = e.querySelector('.menu-item-title svg'), id = e.dataset.mi, at = o.indexOf(id); return { id:id, name:t ? t.textContent : id, svg:g ? g.outerHTML : '', shown:h.indexOf(id) < 0, lock:id === 'appearance', n:at < 0 ? 100 + i : at }; });
    return l.sort(function(a, b){ return a.n - b.n; });
  }
  function save(){ try { if (Object.keys(S).length) localStorage.setItem(KEY, JSON.stringify(S)); else localStorage.removeItem(KEY); } catch(e){} apply(); }
  function set(t, k, v){ var n = JSON.parse(JSON.stringify(S)); n[t] = n[t] || {}; n[t][k] = v; S = clean(n); save(); }

  try { S = clean(JSON.parse(localStorage.getItem(KEY) || '{}')); } catch(e){ S = {}; }
  mark(); apply();
  window.PPSurfaces = { defs:DEFS, items:items, set:set,
    get:function(t, k){ var d = DEFS[t].opts.find(function(x){ return x[0] === k; }), v = (S[t] || {})[k]; return v != null ? v : d[2] === 'range' ? d[3][2] : ''; },
    reset:function(t){ delete S[t]; save(); },
    toggleItem:function(id){ var h = ((S.menu || {}).hide || []).slice(), i = h.indexOf(id); if (i < 0) h.push(id); else h.splice(i, 1); set('menu', 'hide', h); },
    moveItem:function(id, to){ var l = items().map(function(x){ return x.id; }).filter(function(x){ return x !== id; }); l.splice(to, 0, id); set('menu', 'order', l); } };
})();
