// The widget maker (Customize > Widget maker): start from a ready one or an empty card, then put parts on it with a finger.
// The widgets are kept and drawn in pp-widgets-mine.js (window.PPMaker); this file is only the pages that make them.
(function(){
  'use strict';
  if (window.__ppAlarmPage || !window.PPCustomize || !window.PPMaker) return;
  var C = window.PPCustomize, X = C.kit, M = window.PPMaker, W = M.width, esc = X.esc, svg = X.svg;
  function toast(m){ if (window.ppToast) window.ppToast(m); }
  function part(k, x, y, w, h, o){ return Object.assign({ k:k, x:x, y:y, w:w, h:h }, o || {}); }
  var READY = [
    { name:'Now playing', h:132, bg:{ t:'plain' }, items:[part('pic', 14, 14, 104, 104, { src:'cover', r:16 }), part('live', 134, 18, 192, 28, { src:'title', b:1 }), part('live', 134, 48, 192, 21, { src:'artist', c:'dim' }), part('viz', 134, 80, 192, 38, { c:'accent', look:'bars' })] },
    { name:'Clock', h:148, bg:{ t:'plain' }, items:[part('live', 20, 12, 220, 74, { src:'time' }), part('live', 22, 88, 200, 24, { src:'day', c:'accent', b:1 }), part('live', 22, 114, 290, 20, { src:'today', text:'played today', c:'dim' })] },
    { name:'Most played', h:150, bg:{ t:'cover', dim:45 }, items:[part('text', 20, 18, 220, 20, { text:'You play this the most', c:'#ffffff', op:80 }), part('live', 20, 66, 300, 36, { src:'most', c:'#ffffff', b:1 }), part('live', 20, 106, 200, 24, { src:'mostn', c:'#ffffff' })] },
    { name:'Small player', h:156, bg:{ t:'plain' }, items:[part('pic', 14, 14, 72, 72, { src:'cover', r:14 }), part('live', 100, 22, 226, 28, { src:'title', b:1 }), part('live', 100, 52, 226, 21, { src:'artist', c:'dim' }), part('bar', 14, 102, 312, 5), part('btn', 92, 112, 40, 40, { act:'prev', c:'text' }), part('btn', 150, 112, 40, 40, { act:'playpause', c:'accent' }), part('btn', 208, 112, 40, 40, { act:'next', c:'text' })] },
    { name:'Your words', h:120, bg:{ t:'grad', c1:'#e8776b', c2:'#7a4ad0' }, items:[part('text', 20, 26, 300, 40, { text:'Good music,', c:'#ffffff', b:1 }), part('text', 20, 64, 300, 28, { text:'good mood', c:'#ffffff' })] }
  ];
  function ready(i){ return M.clean(Object.assign({ id:'myx' }, READY[i])); }

  // ---------- the list, and what to start from ----------
  C.add('maker', { title:'Widget maker', html:function(){
    var l = M.list(); if (!l.length) return start();
    return '<div class="mk-list">' + l.map(function(m){ var n = M.count(m.id); return '<button type="button" class="mk-pick" data-cz="go:widget/' + m.id + '" aria-label="' + esc(m.name) + '">' + M.html(m, true) + '<span><b>' + esc(m.name) + '</b><small>' + (n ? 'On ' + n + (n > 1 ? ' screens' : ' screen') : 'Not on a screen yet') + '</small></span></button>'; }).join('') + '</div><button type="button" class="cz-dash" data-cz="go:makernew">' + svg('plus') + 'Make a widget</button>';
  }, after:M.paint, tap:begin });
  function start(){ return '<div class="mk-list">' + READY.map(function(r, i){ return '<button type="button" class="mk-pick" data-cz="mk-from:' + i + '" aria-label="' + esc(r.name) + '">' + M.html(ready(i), true) + '<span><b>' + esc(r.name) + '</b></span></button>'; }).join('') + '</div><button type="button" class="cz-dash" data-cz="mk-from:-1">' + svg('plus') + 'Start with an empty card</button>'; }
  C.add('makernew', { title:'Start from', html:start, after:M.paint, tap:begin });
  function begin(k, v){ if (k !== 'mk-from') return false; var m = M.add(+v < 0 ? { name:'My widget', h:140, items:[] } : ready(+v)); if (C.page() === 'makernew') C.swap('widget/' + m.id); else C.go('widget/' + m.id); return true; }

  // ---------- making one ----------
  var pick = '', undo = [], forId = '';
  function cur(){ var p = C.page().split('/'); return p[0] === 'widget' ? M.get(p[1]) : null; }
  function item(m){ return m && m.items.find(function(i){ return i.id === pick; }) || null; }
  function keep(m){ undo.push(JSON.stringify(m)); if (undo.length > 40) undo.shift(); }
  function saved(m){ M.save(); C.draw(); }
  function nameOf(i){ return i.k === 'text' ? (i.text || 'Text') : i.k === 'live' ? M.live[i.src || 'title'][0] : i.k === 'pic' ? (i.src === 'own' ? 'Picture' : 'Cover') : i.k === 'btn' ? (M.actions().find(function(a){ return a[0] === i.act; }) || ['', 'Button'])[1] : M.kinds[i.k]; }
  var PIC = { text:'title', live:'clock', pic:'image', shape:'shape', bar:'minus', viz:'wave', btn:'play' };
  function colors(v, on){   // the theme's own first, then the plain ones
    var own = [['text', 'Text', 'var(--text)'], ['dim', 'Gray', 'var(--text-dim)'], ['accent', 'Accent', 'var(--accent)'], ['cover', 'From the cover', 'linear-gradient(135deg, #ff8a5b, #e8557a 55%, #7a4ad0)']], pal = window.PPChoice.colors, any = /^#/.test(v || '') && pal.indexOf(v) < 0;
    return '<div class="pw-dots">' + own.concat(pal.map(function(p){ return [p, 'Color ' + p, p]; })).map(function(c){ return '<button type="button" data-cz="' + on + ':' + c[0] + '" style="--dot:' + c[2] + '" title="' + c[1] + '" aria-label="' + c[1] + '"' + (v === c[0] ? ' class="on"' : '') + '></button>'; }).join('') + '<label aria-label="Any color"' + (any ? ' class="on" style="--dot:' + esc(v) + '"' : '') + '><input type="color" data-czcol="' + on + '" value="' + esc(/^#/.test(v || '') ? v : '#6ee7d0') + '"></label></div>';
  }
  function range(k, l, a, b, v, u){ return '<label class="cz-rg"><span>' + l + '</span><input type="range" data-mkr="' + k + '" min="' + a + '" max="' + b + '" value="' + Math.round(v) + '"><output>' + Math.round(v) + (u || '') + '</output></label>'; }
  function select(k, l, opts, v){ return '<div class="cz-list"><label class="cz-row"><span><b>' + l + '</b></span><select class="cz-pos su-sel" data-mks="' + k + '">' + opts.map(function(g){ return g.g ? '<optgroup label="' + esc(g.g) + '">' + g.l.map(opt).join('') + '</optgroup>' : opt(g); }).join('') + '</select></label></div>'; function opt(o){ return '<option value="' + esc(o[0]) + '"' + (o[0] === v ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; } }
  function fonts(){ var F = window.__ppFonts; return [['', 'Same as the app']].concat(F ? F.groups.map(function(g){ return { g:g[0], l:g[1] }; }) : []); }
  function lives(){ var g = []; Object.keys(M.live).forEach(function(k){ var d = M.live[k], x = g.find(function(y){ return y.g === d[2]; }); if (!x) g.push(x = { g:d[2], l:[] }); x.l.push([k, d[0]]); }); return g; }
  function partHTML(m, i){
    var h = '<div class="mk-top"><b>' + esc(nameOf(i)) + '</b><button type="button" class="su-use" data-cz="mk-done">Done</button></div>', words = i.k === 'text' || i.k === 'live';
    if (i.k === 'text') h += '<textarea class="mk-tx" rows="2" maxlength="300" data-mkt aria-label="Text" placeholder="Write something">' + esc(i.text || '') + '</textarea>';
    if (i.k === 'live') h += select('src', 'Shows', lives(), i.src || 'title') + '<div class="cz-list" style="margin-top:10px"><label class="cz-row"><span><b>Words after it</b></span><input type="text" class="cz-in" maxlength="60" data-mkt value="' + esc(i.text || '') + '"></label></div>';
    if (i.k === 'pic') h += X.seg('mk-set:src', [['cover', 'The song\u2019s cover'], ['own', 'My picture']], i.src || 'cover') + (i.src === 'own' ? '<button type="button" class="cz-dash" data-cz="mk-img">' + svg('plus') + (i.img ? 'Another picture' : 'Choose a picture') + '</button>' : '') + X.h4('Shape') + X.seg('mk-set:form', [['', 'Box'], ['circle', 'Circle']], i.form || '');
    if (i.k === 'shape') h += X.seg('mk-set:form', [['', 'Box'], ['circle', 'Circle'], ['line', 'Line']], i.form || '');
    if (i.k === 'viz') h += X.seg('mk-set:look', [['bars', 'Bars'], ['mirror', 'Mirror'], ['line', 'Line'], ['dots', 'Dots']], i.look || 'bars');
    if (i.k === 'btn') h += select('act', 'Does', M.actions(), i.act || 'playpause') + '<div class="cz-list" style="margin-top:10px"><div class="cz-row"><span><b>Filled</b></span>' + X.sw('mk-solid', !!i.solid, 'Filled') + '</div></div>';
    h += '<div class="mk-rgs">' + range('h', words ? 'Text size' : 'Height', words ? 10 : 2, words ? 140 : Math.max(200, m.h), i.h) + range('w', words ? 'Room for it' : 'Width', 8, 340, i.w) + ((i.k === 'pic' || i.k === 'shape') && !i.form ? range('r', 'Corners', 0, 80, i.r != null ? i.r : 14) : '') + (i.k !== 'viz' ? range('op', 'See-through', 0, 95, 100 - (i.op != null ? i.op : 100), '%') : '') + '</div>';
    if (i.k !== 'pic') h += X.h4('Color') + colors(i.c || (i.k === 'viz' || i.k === 'btn' || i.k === 'bar' ? 'accent' : 'text'), 'mk-col');
    if (words) h += X.h4('Text') + X.seg('mk-set:al', [['', 'Left'], ['center', 'Middle'], ['right', 'Right']], i.al || '') + '<div style="height:10px"></div>' + select('f', 'Font', fonts(), i.f || '') + '<div class="cz-list" style="margin-top:10px"><div class="cz-row"><span><b>Bold</b></span>' + X.sw('mk-b', !!i.b, 'Bold') + '</div></div>';
    return h + '<div class="su-acts">' + [['mk-mid', 'align', 'Center'], ['mk-front', 'layers', 'To the front'], ['mk-copy', 'copy', 'Copy'], ['mk-out', 'trash', 'Delete']].map(function(a){ return '<button type="button" data-cz="' + a[0] + '">' + M.icon(a[1]) + '<b class="cz-reset">' + a[2] + '</b></button>'; }).join('') + '</div>';
  }
  function cardHTML(m){
    var b = m.bg;
    return X.h4('Add') + '<div class="mk-add">' + Object.keys(M.kinds).map(function(k){ return '<button type="button" data-cz="mk-add:' + k + '">' + M.icon(PIC[k]) + '<b>' + M.kinds[k] + '</b></button>'; }).join('') + '</div>' +
      (m.items.length ? X.h4('On it') + '<div class="cz-list">' + m.items.slice().reverse().map(function(i){ return '<button type="button" class="cz-row" data-cz="mk-pick:' + i.id + '"><span class="cz-ti">' + M.icon(PIC[i.k]) + '</span><span><b>' + esc(nameOf(i)) + '</b></span>' + svg('go') + '</button>'; }).join('') + '</div>' : '') +
      X.h4('The card') + X.seg('mk-bg', [['plain', 'Card'], ['none', 'None'], ['cover', 'Cover']], b.t) + '<div style="height:6px"></div>' + X.seg('mk-bg', [['color', 'Color'], ['grad', 'Two colors'], ['image', 'Picture']], b.t) +
      (b.t === 'color' || b.t === 'grad' ? '<div class="mk-dots">' + X.dots('mk-c1', b.c1, 'Coral') + '</div>' : '') + (b.t === 'grad' ? '<div class="mk-dots">' + X.dots('mk-c2', b.c2, 'Purple') + '</div>' : '') + (b.t === 'image' ? '<button type="button" class="cz-dash" data-cz="mk-bgimg">' + svg('plus') + (b.img ? 'Another picture' : 'Choose a picture') + '</button>' : '') +
      '<div class="mk-rgs">' + range('ch', 'Height', 40, 460, m.h) + (b.t === 'cover' || b.t === 'image' ? range('dim', 'Darken it', 0, 90, b.dim, '%') : '') + '</div>' +
      '<div class="cz-list"><label class="cz-row"><span><b>Name</b></span><input type="text" class="cz-in" maxlength="24" data-mkn value="' + esc(m.name) + '"></label>' + X.row('go:widgetat/' + m.id, 'Where is it?', M.count(m.id) ? '' : 'Nowhere yet') + '</div><button type="button" class="cz-del" data-cz="mk-kill">Delete this widget</button>';
  }
  C.add('widget', { title:function(id){ return (M.get(id) || {}).name || 'Widget'; }, right:function(id){ return '<button type="button" class="cz-ib" data-cz="mk-undo" aria-label="Undo"' + (undo.length && forId === id ? '' : ' disabled') + '>' + svg('s-undo') + '</button>'; }, html:function(id){
    if (forId !== id){ forId = id; undo = []; pick = ''; } var m = M.get(id); if (!m) return '<p class="cz-p">That widget no longer exists.</p>'; var i = item(m);
    return '<div class="mk-stagew"><div class="mk-stage">' + M.html(m, true) + '<div class="mk-box" hidden><i></i></div><u hidden></u><u hidden></u></div></div>' + (m.items.length || i ? '' : '<p class="cz-p">An empty card. Add something to it.</p>') + (i ? partHTML(m, i) : cardHTML(m));
  }, after:function(el){ M.paint(el); frame(); }, tap:function(k, v, t){
    var m = cur(), i = item(m), n; if (!m || !/^mk-/.test(k)) return false;
    if (k === 'mk-undo'){ if (undo.length){ var o = M.clean(JSON.parse(undo.pop())); Object.keys(o).forEach(function(q){ m[q] = o[q]; }); if (!item(m)) pick = ''; saved(m); } return true; }
    if (k === 'mk-pick'){ pick = v; C.draw(); return true; } if (k === 'mk-done'){ pick = ''; C.draw(); return true; }
    if (k === 'mk-img' || k === 'mk-bgimg'){ choose(function(src){ keep(m); if (k === 'mk-img') i.img = src; else m.bg.img = src; saved(m); }); return true; }
    if (k === 'mk-kill'){ if (!t._sure){ t._sure = 1; t.textContent = 'Tap again to delete it'; return true; } M.remove(m.id); toast('Deleted.'); C.back(); return true; }
    keep(m);
    if (k === 'mk-add'){ var s = { text:[180, 28], live:[200, 28], pic:[90, 90], shape:[120, 60], bar:[220, 5], viz:[200, 44], btn:[48, 48] }[v]; n = M.clean({ id:'myx', items:[{ k:v, w:s[0], h:s[1], x:(W - s[0]) / 2, y:Math.max(4, (m.h - s[1]) / 2), text:v === 'text' ? 'Your text' : undefined, src:v === 'live' ? 'title' : v === 'pic' ? 'cover' : undefined, act:v === 'btn' ? 'playpause' : undefined, c:v === 'shape' || v === 'btn' || v === 'viz' || v === 'bar' ? 'accent' : 'text' }] }).items[0]; m.items.push(n); pick = n.id; }
    else if (k === 'mk-bg') m.bg.t = v; else if (k === 'mk-c1') m.bg.c1 = v; else if (k === 'mk-c2') m.bg.c2 = v;
    else if (!i) return true;
    else if (k === 'mk-set'){ n = v.split(':'); if (n[1]) i[n[0]] = n[1]; else delete i[n[0]]; if (n[0] === 'form' && n[1] === 'circle') i.w = i.h = Math.min(i.w, i.h); if (n[0] === 'form' && n[1] === 'line') i.h = Math.min(i.h, 6); }
    else if (k === 'mk-col') i.c = v;
    else if (k === 'mk-mid') i.x = (W - i.w) / 2;
    else if (k === 'mk-front'){ m.items.splice(m.items.indexOf(i), 1); m.items.push(i); }
    else if (k === 'mk-copy'){ n = M.clean({ id:'myx', items:[Object.assign({}, i, { id:'', x:i.x + 14, y:i.y + 14 })] }).items[0]; m.items.push(n); pick = n.id; }
    else if (k === 'mk-out'){ m.items.splice(m.items.indexOf(i), 1); pick = ''; }
    saved(m); return true;
  }, change:function(t){
    var m = cur(), i = item(m), a = t.dataset; if (!m) return false;
    if (a.czcol || a.mkr){ M.save(); C.draw(); return true; }
    if (a.mks){ keep(m); if (t.value) i[a.mks] = t.value; else delete i[a.mks]; saved(m); return true; }
    if (a.czs === 'mk-b' || a.czs === 'mk-solid'){ keep(m); n(a.czs === 'mk-b' ? 'b' : 'solid'); saved(m); return true; }
    function n(k){ if (t.checked) i[k] = 1; else delete i[k]; }
    if ('mkt' in a){ M.save(); return true; } return 'mkn' in a;
  }, input:function(t){
    var m = cur(), i = item(m), a = t.dataset; if (!m) return false;
    if (!t._kept && (a.czcol || a.mkr || 'mkt' in a)){ t._kept = 1; keep(m); }
    if (a.czcol){ if (a.czcol === 'mk-col') i.c = t.value; else m.bg[a.czcol.slice(3)] = t.value; again(m); return true; }
    if (a.mkr){ var v = +t.value, u = ''; if (a.mkr === 'ch') m.h = v; else if (a.mkr === 'dim'){ m.bg.dim = v; u = '%'; } else if (a.mkr === 'op'){ i.op = 100 - v; u = '%'; } else { i[a.mkr] = v; if (i.form === 'circle' && a.mkr !== 'r') i.w = i.h = v; } t.nextElementSibling.textContent = v + u; again(m); return true; }
    if ('mkt' in a){ i.text = t.value; again(m); return true; }
    if ('mkn' in a){ m.name = t.value.trim().slice(0, 24) || 'My widget'; M.save(true); document.querySelector('#pp-customize .cz-top h3').textContent = m.name; return true; }
    return !!a.mks;
  } });
  // only the card is drawn again: what is being typed or dragged below it stays under the finger
  function stage(){ return document.querySelector('#pp-customize .mk-stage'); }
  function again(m){ var s = stage(); if (!s) return; s.querySelector('.mk').outerHTML = M.html(m, true); M.paint(s); frame(); }
  function frame(){
    var s = stage(), m = cur(), i = item(m), b = s && s.querySelector('.mk-box'); if (!b) return; b.hidden = !i; if (!i) return;
    var u = 100 / W; b.style.left = i.x * u + '%'; b.style.width = i.w * u + '%'; b.style.top = i.y / m.h * 100 + '%'; b.style.height = i.h / m.h * 100 + '%';
  }
  function choose(done){
    var f = document.createElement('input'); f.type = 'file'; f.accept = 'image/*';
    f.onchange = function(){ var g = f.files[0]; if (!g) return; var im = new Image(), url = URL.createObjectURL(g); im.onload = function(){ var k = Math.min(1, 800 / Math.max(im.naturalWidth, im.naturalHeight)), cv = document.createElement('canvas'); cv.width = Math.round(im.naturalWidth * k); cv.height = Math.round(im.naturalHeight * k); cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height); URL.revokeObjectURL(url); done(cv.toDataURL(/png|webp/.test(g.type) ? 'image/webp' : 'image/jpeg', .85)); }; im.onerror = function(){ URL.revokeObjectURL(url); toast('That picture could not be opened.'); }; im.src = url; }; f.click();
  }

  // ---------- by finger: a tap picks a part, dragging moves it, its corner makes it bigger ----------
  var d = null;
  document.addEventListener('pointerdown', function(e){
    var s = e.target.closest && e.target.closest('#pp-customize .mk-stage'); if (!s) return; var m = cur(); if (!m) return; e.preventDefault();
    var r = s.getBoundingClientRect(), k = r.width / W, x = (e.clientX - r.left) / k, y = (e.clientY - r.top) / k, i = item(m), size = e.target.matches('.mk-box > i');
    // the one that is picked first, then what is on top there; a little room round thin things
    var over = function(q){ var p = Math.max(0, 14 - q.h / 2); return x > q.x - 4 && x < q.x + q.w + 4 && y > q.y - p && y < q.y + q.h + p; };
    var hit = size ? i : i && over(i) ? i : m.items.slice().reverse().find(over);
    d = { id:e.pointerId, s:s, m:m, i:hit, was:pick, size:size, k:k, x:e.clientX, y:e.clientY, x0:hit && hit.x, y0:hit && hit.y, w0:hit && hit.w, h0:hit && hit.h, old:JSON.stringify(m), top:m.items.slice().reverse().filter(over) };
    if (hit){ pick = hit.id; frame(); } try { s.setPointerCapture(e.pointerId); } catch(err){}
  });
  document.addEventListener('pointermove', function(e){
    if (!d || e.pointerId !== d.id || !d.i) return; var dx = (e.clientX - d.x) / d.k, dy = (e.clientY - d.y) / d.k, i = d.i, m = d.m; if (!d.go && Math.hypot(dx, dy) * d.k < 6) return; d.go = true;
    var gx = null, gy = null;
    if (d.size){ i.w = Math.max(8, Math.min(W, d.w0 + dx)); i.h = Math.max(2, d.h0 + dy); if (i.form === 'circle' || i.k === 'btn') i.w = i.h = Math.max(16, Math.min(W, Math.max(d.w0 + dx, d.h0 + dy))); }
    else {
      // it catches on the card's middle and edges, and on the sides and middles of the others
      var xs = [14, W / 2, W - 14], ys = [14, m.h / 2, m.h - 14]; m.items.forEach(function(q){ if (q !== i){ xs.push(q.x, q.x + q.w / 2, q.x + q.w); ys.push(q.y, q.y + q.h / 2, q.y + q.h); } });
      var snap = function(v, len, at){ var best = v, bd = 5, g = null; at.forEach(function(a){ [0, len / 2, len].forEach(function(o){ var z = Math.abs(v + o - a); if (z < bd){ bd = z; best = a - o; g = a; } }); }); return [best, g]; };
      var a = snap(d.x0 + dx, i.w, xs), b = snap(d.y0 + dy, i.h, ys); i.x = Math.max(8 - i.w, Math.min(W - 8, a[0])); i.y = Math.max(8 - i.h, Math.min(m.h - 8, b[0])); gx = a[1]; gy = b[1];
    }
    var u = d.s.querySelectorAll('u'); u[0].hidden = gx == null; u[1].hidden = gy == null; u[0].style.cssText = 'top:0;bottom:0;width:1px;left:' + gx / W * 100 + '%'; u[1].style.cssText = 'left:0;right:0;height:1px;top:' + gy / m.h * 100 + '%';
    var p = d.s.querySelector('[data-mki="' + i.id + '"]'); if (p){ var cq = function(n){ return n / W * 100 + 'cqw'; }; p.style.left = cq(i.x); p.style.top = cq(i.y); p.style.width = cq(i.w); p.style.height = cq(i.h); if (i.k === 'text' || i.k === 'live') p.style.fontSize = cq(i.h / 1.22); } frame();
  });
  ['pointerup', 'pointercancel'].forEach(function(n){ document.addEventListener(n, function(e){
    if (!d || e.pointerId !== d.id) return; var q = d; d = null;
    if (q.go){ undo.push(q.old); M.save(); C.draw(); return; }
    if (n === 'pointercancel') return;
    // a tap on the one already picked: the next thing under the finger; beside everything: back to the card
    if (q.i && q.was === q.i.id && !q.size && q.top.length > 1) pick = q.top[(q.top.indexOf(q.i) + 1) % q.top.length].id; else if (!q.i) pick = '';
    if (pick !== q.was) C.draw();
  }); });

  C.add('widgetat', { title:'Where is it?', html:function(id){
    if (!M.get(id)) return ''; var r = function(k, n){ return '<div class="cz-row"><span><b>' + esc(n) + '</b></span>' + X.sw('mk-at:' + k, M.on(id, k), n) + '</div>'; };
    return '<div class="cz-list">' + r('home', 'Home') + r('player', 'Player') + r('library', 'Library') + r('playlists', 'Playlists') + PPWidgets.pages().map(function(p){ return r('page:' + p.id, p.name); }).join('') + '</div><p class="cz-p">It goes in at the end. Move it by changing that screen.</p>';
  }, change:function(t){ var a = t.dataset.czs || ''; if (a.indexOf('mk-at:')) return false; M.place(C.page().split('/')[1], a.slice(6), t.checked); C.draw(); return true; } });
})();
