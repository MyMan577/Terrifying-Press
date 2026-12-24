
  // ======================= Pages laid out freely, and the options of a screen's own parts =======================
  // Included just before pp-widgets-layout.js and part of the same script.
  //
  // A page of your own is in rows, or free (p.free): then every widget has a place of its own, it.f = { x, y, w, h }.
  // x and w are shares of the page's width, y and h are pixels down it (a page scrolls). Sideways a free page is shown
  // as wide as it is upright, in the middle, until it gets an arrangement of its own (p.side), kept in it.fs.
  // A widget with no place yet (new, or the page was in rows) is given one below the rest once it can be measured.
  function pageOf(zone){ return zone && zone.indexOf('page:') === 0 ? pageById(zone.slice(5)) : null; }
  function freeOn(zone){ var p = pageOf(zone); return !!(p && p.free); }
  function frWide(){ return window.innerWidth > window.innerHeight && window.innerWidth > 600; }
  function frKey(p){ return p.side && frWide() ? 'fs' : 'f'; }
  function frNum(v, lo, hi){ v = +v; return isFinite(v) ? Math.max(lo, Math.min(hi, v)) : null; }
  function frClean(r){
    if (!r || typeof r !== 'object') return null;
    var o = { x:frNum(r.x, -.5, 1), y:frNum(r.y, 0, 20000), w:frNum(r.w, .04, 1.5), h:frNum(r.h, 16, 4000) };
    return o.x == null || o.y == null || o.w == null || o.h == null ? null : o;
  }
  function frStyle(r){ return 'left:' + (r.x * 100).toFixed(3) + '%;top:' + Math.round(r.y * 10) / 10 + 'px;width:' + (r.w * 100).toFixed(3) + '%;height:' + Math.round(r.h * 10) / 10 + 'px;'; }
  function frBottom(l, k){ return l.reduce(function(m, it){ var r = it[k]; return r && (!it.hide || editing) ? Math.max(m, r.y + r.h) : m; }, 0); }
  function freeZoneHTML(zone, c){
    var p = pageOf(zone), l = zoneItems(zone, false) || [], k = frKey(p), ed = isEd(zone), ctx = { zone:'page' }, wait = false;
    var out = l.map(function(it){
      var r = it[k] = frClean(it[k]) || (k === 'fs' ? frClean(it.f) : null); if (!r){ delete it[k]; wait = true; }
      return boxHTML(it, c, ctx, zone, ' pw-fbox' + (r ? '' : ' pw-fnew'), r ? frStyle(r) : 'width:' + Math.round((T[it.type] && T[it.type].kind !== 'block' ? W_SIZE[it.w || T[it.type].w] || 1 : 1) * 100) + '%;', true);
    }).join('');
    setTimeout(function(){ frPlaceNew(zone); frFit(); }, 0);
    return '<div class="pw-zone pw-free' + (k === 'f' && frWide() ? ' pw-free-mid' : '') + (ed ? ' pw-zone-ed' : '') + (wait ? ' pw-free-wait' : '') + '" data-zone="' + esc(zone) + '" style="height:' + Math.round(frBottom(l, k) + (ed ? 420 : 16)) + 'px">' + out +
      (ed && !l.length ? '<button type="button" class="pw-add-big" data-pw-add="1">' + svg('plus') + 'Add a widget</button>' : '') + '</div>';
  }
  function frZoneEl(){ return pageEl.querySelector('.pw-free'); }
  // Everything without a place: packed in rows below the rest, as high as it wants to be.
  function frPlaceNew(zone){
    var z = frZoneEl(); if (!z || z.dataset.zone !== zone || !z.clientWidth) return;
    var p = pageOf(zone); if (!p) return;
    var k = frKey(p), l = zoneItems(zone, false) || [], W0 = z.clientWidth, got = false, y = frBottom(l, k), x = 16, rowH = 0; y = y ? y + 14 : 0;
    l.forEach(function(it){
      if (it[k]) return; var b = z.querySelector('.pw-fbox[data-wid="' + it.id + '"]'); if (!b) return;
      got = true; var full = T[it.type].kind === 'block', s = full ? 1 : W_SIZE[it.w || T[it.type].w] || 1, room = W0 - 32;
      var w = full ? W0 : s >= .99 ? room : room * s - 12 * (1 - s), h = Math.max(28, Math.min(1400, Math.ceil(b.offsetHeight)));
      if (full || x + w > W0 - 16 + 1){ if (rowH) y += rowH + 14; x = 16; rowH = 0; }
      it[k] = { x:(full ? 0 : x) / W0, y:Math.round(y), w:w / W0, h:h };
      rowH = Math.max(rowH, h); x += w + 12; if (full){ y += h + 14; x = 16; rowH = 0; }
    });
    if (got){ save(); renderPage(); partsSoon(); }
  }
  function frFit(){ var z = frZoneEl(); if (!z) return; var l = zoneItems(z.dataset.zone, false) || []; l.forEach(function(it){ var b = T[it.type] && T[it.type].kind === 'box' && z.querySelector('.pw-fbox[data-wid="' + it.id + '"]'); if (b) cvFit(b, { type:it.type, o:it.o || {}, free:true }); }); }
  window.addEventListener('resize', function(){ if (openPageId && freeOn('page:' + openPageId)) setTimeout(renderPage, 60); });

  // ---- moving and sizing with help: edges, middles and even gaps catch, and lines show what it lines up with ----
  function frRect(it, k, W0){ var r = it[k]; return { x:r.x * W0, y:r.y, w:r.w * W0, h:r.h }; }
  function frStart(id, mode, e){
    var z = frZoneEl(), zone = editing, p = pageOf(zone), l = zoneItems(zone, false), k = frKey(p), W0 = z.clientWidth, it = l.find(function(i){ return i.id === id; }); if (!it || !it[k]) return null;
    var sc = pageEl, ob = l.filter(function(i){ return i !== it && !i.hide && i[k]; }).map(function(i){ return frRect(i, k, W0); }), xs = [0, 16, W0 / 2, W0 - 16, W0], ys = [0];
    ob.forEach(function(b){ xs.push(b.x, b.x + b.w / 2, b.x + b.w); ys.push(b.y, b.y + b.h / 2, b.y + b.h); });
    return { z:z, el:z.querySelector('.pw-fbox[data-wid="' + id + '"]'), it:it, k:k, W0:W0, b0:frRect(it, k, W0), b:frRect(it, k, W0), ob:ob, xs:xs, ys:ys, mode:mode, x0:e.clientX, y0:e.clientY, sc:sc, s0:sc.scrollTop, moved:false, tick:'' };
  }
  function frSnap(pts, lines){ var best = null; pts.forEach(function(p){ lines.forEach(function(v){ var d = v - p; if (Math.abs(d) < 7 && (!best || Math.abs(d) < Math.abs(best.d))) best = { d:d, at:v }; }); }); return best; }
  function frGap(b, ob, a, z){
    var N = cvNext(b, ob, a, z), l = N.lo, h = N.hi, at = [];
    if (l[0] && h[0]) at.push((l[0][a] + l[0][z] + h[0][a] - b[z]) / 2);
    if (l[1]){ var g = l[0][a] - l[1][a] - l[1][z]; if (g > 2) at.push(l[0][a] + l[0][z] + g); }
    if (h[1]){ var g2 = h[1][a] - h[0][a] - h[0][z]; if (g2 > 2) at.push(h[0][a] - g2 - b[z]); }
    if (l[0]) at.push(l[0][a] + l[0][z] + 12); if (h[0]) at.push(h[0][a] - 12 - b[z]);
    return frSnap([b[a]], at);
  }
  function frMove(g, cx, cy){
    var dx = cx - g.x0, dy = cy - g.y0 + g.sc.scrollTop - g.s0, b = { x:g.b0.x, y:g.b0.y, w:g.b0.w, h:g.b0.h }, m = g.mode, gx = null, gy = null;
    if (!g.moved){ if (Math.abs(dx) + Math.abs(dy) < 3) return; g.moved = true; remember(); if (g.mode === 'move'){ var l0 = items(), at0 = l0.indexOf(g.it); if (at0 >= 0) l0.push(l0.splice(at0, 1)[0]); } }   // what you move comes to the front
    if (m === 'move'){
      b.x += dx; b.y += dy;
      gx = frSnap([b.x, b.x + b.w / 2, b.x + b.w], g.xs) || null; if (gx) b.x += gx.d; else { var q = frGap(b, g.ob, 'x', 'w'); if (q) b.x += q.d; }
      gy = frSnap([b.y, b.y + b.h / 2, b.y + b.h], g.ys) || null; if (gy) b.y += gy.d; else { var q2 = frGap(b, g.ob, 'y', 'h'); if (q2) b.y += q2.d; }
      b.x = Math.max(-b.w / 2, Math.min(g.W0 - b.w / 2, b.x)); b.y = Math.max(0, b.y);
    } else {
      var L0 = m.indexOf('w') >= 0, T0 = m.indexOf('n') >= 0, x1 = L0 ? b.x + dx : b.x + b.w + dx, y1 = T0 ? b.y + dy : b.y + b.h + dy;
      gx = frSnap([x1], g.xs); if (gx) x1 = gx.at; gy = frSnap([y1], g.ys); if (gy) y1 = gy.at;
      if (L0){ x1 = Math.min(x1, b.x + b.w - 36); b.w = b.x + b.w - x1; b.x = x1; } else b.w = Math.max(36, x1 - b.x);
      if (T0){ y1 = Math.max(0, Math.min(y1, b.y + b.h - 24)); b.h = b.y + b.h - y1; b.y = y1; } else b.h = Math.max(24, y1 - b.y);
      b.w = Math.min(b.w, g.W0 * 1.5);
    }
    g.b = b; g.it[g.k] = { x:b.x / g.W0, y:Math.round(b.y), w:b.w / g.W0, h:Math.round(b.h) };
    g.el.style.cssText = g.el.style.cssText.replace(/(^|; ?)(left|top|width|height):[^;]*/g, '') + ';' + frStyle(g.it[g.k]);
    if (m !== 'move' && T[g.it.type].kind === 'box'){ g.el._pcFit = ''; cvFit(g.el, { type:g.it.type, o:g.it.o || {}, free:true }); }
    g.z.style.height = Math.round(Math.max(b.y + b.h, frBottom(zoneItems(editing, false), g.k)) + 420) + 'px';
    var t = (gx ? 'x' + Math.round(gx.at) : '') + (gy ? 'y' + Math.round(gy.at) : ''); if (t !== g.tick){ g.tick = t; if (t) try { if (navigator.vibrate) navigator.vibrate(6); } catch(e){} }
    frGuides(g, gx, gy); partsSoon();
    return m === 'move' ? '' : Math.round(b.w) + ' × ' + Math.round(b.h);
  }
  function frGuides(g, gx, gy){
    partLayer.querySelectorAll('.pw-gl').forEach(function(x){ x.remove(); }); if (!g) return;
    var r = g.z.getBoundingClientRect(), add = function(css){ var d = document.createElement('i'); d.className = 'pw-gl'; d.style.cssText = css; partLayer.appendChild(d); };
    if (gx) add('left:' + (r.left + gx.at - .5) + 'px;top:0;bottom:0;width:1px'); if (gy) add('top:' + (r.top + gy.at - .5) + 'px;left:0;right:0;height:1px');
  }
  function frEnd(g){ frGuides(null); if (g.moved){ save(); renderPage(); partsSoon(); } }

  // ---- where one widget is, from its sheet ----
  function frPlaceHTML(){
    var b = function(k, name){ return '<button type="button" data-fr="' + k + '" aria-label="' + name + '" title="' + name + '">' + (CV_AL[k] ? cvPic(k) : svg(k)) + '</button>'; };
    return '<div class="pw-f"><label>Place</label><div class="pw-frp">' + b('l', 'Left') + b('c', 'Middle') + b('r', 'Right') + b('sw', 'Full width') + b('up', 'A little up') + b('down', 'A little down') + '</div></div>' +
      '<div class="pw-sh-actions"><button type="button" class="pw-mini" data-fr="front">' + svg('layers') + 'To the front</button><button type="button" class="pw-mini" data-fr="back">' + svg('layers') + 'To the back</button></div>';
  }
  function frPlace(id, k){
    var z = frZoneEl(), p = pageOf(editing); if (!z || !p) return; var W0 = z.clientWidth, key = frKey(p);
    change(function(){
      var l = items(), i = find(id), it = l[i]; if (!it || !it[key]) return; var r = it[key], m = 16 / W0;
      if (k === 'l') r.x = m; else if (k === 'c') r.x = (1 - r.w) / 2; else if (k === 'r') r.x = 1 - m - r.w; else if (k === 'sw'){ r.x = T[it.type].kind === 'block' ? 0 : m; r.w = 1 - 2 * r.x; }
      else if (k === 'up') r.y = Math.max(0, r.y - 1); else if (k === 'down') r.y += 1;
      else { l.splice(i, 1); if (k === 'front') l.push(it); else l.unshift(it); }
    });
  }
  // Tidy up: things side by side get the same top, height and gaps, everything the same sides and the same space
  // down. What lies on top of something else stays on it, where it was.
  function frTidyOnce(l, k, W0){
    var bs = l.filter(function(i){ return i[k] && !i.hide; }).map(function(i){ var b = frRect(i, k, W0); b.it = i; b.full = T[i.type] && T[i.type].kind === 'block'; return b; }), on = [];
    bs.forEach(function(b){ var host = null; bs.forEach(function(o){ if (o === b || o.w * o.h <= b.w * b.h * 1.2 || o.on === b) return; var ix = Math.min(b.x + b.w, o.x + o.w) - Math.max(b.x, o.x), iy = Math.min(b.y + b.h, o.y + o.h) - Math.max(b.y, o.y); if (ix > 0 && iy > 0 && ix * iy > .9 * b.w * b.h) host = o; }); if (host){ b.on = host; b.dx = (b.x - host.x) / host.w; b.dy = (b.y - host.y) / host.h; on.push(b); } });
    var free = bs.filter(function(b){ return !b.on; }).sort(function(a, b){ return a.y - b.y || a.x - b.x; }), rows = [];
    free.forEach(function(b){ var r = rows[rows.length - 1]; if (r && !b.full && !r[0].full && r.every(function(q){ return Math.min(b.y + b.h, q.y + q.h) - Math.max(b.y, q.y) > .5 * Math.min(b.h, q.h) && Math.min(b.x + b.w, q.x + q.w) - Math.max(b.x, q.x) < .3 * Math.min(b.w, q.w); })) r.push(b); else rows.push([b]); });
    var y = 0, room = W0 - 32;
    rows.forEach(function(r){
      r.sort(function(a, b){ return a.x - b.x; }); var H = Math.max.apply(null, r.map(function(b){ return b.h; })), n = r.length;
      if (n === 1){ var b = r[0]; if (b.full){ if (b.w > W0 * .85){ b.x = 0; b.w = W0; } } else if (b.w > room * .85){ b.x = 16; b.w = room; } else { var mid = b.x + b.w / 2 - W0 / 2; b.x = Math.abs(mid) < W0 * .1 ? (W0 - b.w) / 2 : mid < 0 ? 16 : W0 - 16 - b.w; } b.y = y; }
      else { var sum = r.reduce(function(m, b){ return m + b.w; }, 0), avg = sum / n, same = r.every(function(b){ return Math.abs(b.w - avg) < avg * .2; }), f = (room - 12 * (n - 1)) / sum, x = 16; r.forEach(function(b){ b.w = same ? (room - 12 * (n - 1)) / n : b.w * f; b.x = x; x += b.w + 12; if (b.h > H * .75) b.h = H; b.y = y + (H - b.h) / 2; }); }
      y += H + 14;
    });
    on.forEach(function(b){ b.x = b.on.x + b.dx * b.on.w; b.y = Math.max(0, b.on.y + b.dy * b.on.h); });
    bs.forEach(function(b){ b.it[k] = { x:b.x / W0, y:Math.round(b.y), w:b.w / W0, h:Math.round(b.h) }; });
  }
  function frTidy(){ var z = frZoneEl(), p = pageOf(editing); if (!z || !p) return; change(function(){ var l = items(), k = frKey(p), was; for (var n = 0; n < 6; n++){ was = JSON.stringify(l.map(function(i){ return i[k]; })); frTidyOnce(l, k, z.clientWidth); if (JSON.stringify(l.map(function(i){ return i[k]; })) === was) break; } }); toast('Tidied. Undo puts it back.'); }

  // ---- a page as a whole: in rows or free, its colour, sideways ----
  function pageFreeSet(id, on){
    var p = pageById(id); if (!p || !!p.free === !!on) return; var l = L.zones['page:' + id] || [];
    remember();
    if (on) p.free = true;   // places from an earlier time are used again; what has none is put below
    else { delete p.free; l.sort(function(a, b){ return a.f && b.f ? (Math.abs(a.f.y - b.f.y) < 24 ? a.f.x - b.f.x : a.f.y - b.f.y) : a.f ? -1 : b.f ? 1 : 0; });
      l.forEach(function(it){ if (!it.f || !T[it.type] || T[it.type].kind !== 'box') return; var best = null; ['full', 'twothird', 'half', 'third', 'quarter'].forEach(function(w){ var d = Math.abs(W_SIZE[w] - it.f.w); if (!best || d < best.d) best = { w:w, d:d }; }); it.w = best.w; }); }
    save(); pick(null); if (openPageId === id) renderPage(); partsSoon();
  }
  var FR_PIC = { rows:'<i class="pw-lay"><b style="left:8%;top:10%;width:84%;height:20%"></b><b style="left:8%;top:38%;width:39%;height:24%"></b><b style="left:53%;top:38%;width:39%;height:24%"></b><b style="left:8%;top:70%;width:84%;height:20%"></b></i>',
    free:'<i class="pw-lay"><b style="left:10%;top:9%;width:52%;height:34%"></b><b style="left:68%;top:20%;width:24%;height:15%"></b><b style="left:22%;top:52%;width:30%;height:14%"></b><b style="left:58%;top:46%;width:34%;height:42%"></b><b style="left:8%;top:76%;width:40%;height:12%"></b></i>' };
  function layPick(on){ return '<div class="pw-lays"><button type="button" data-lay="free"' + (on === 'free' ? ' class="on"' : '') + '>' + FR_PIC.free + '<b>Anywhere</b><small>Put things where you like, any size</small></button><button type="button" data-lay="rows"' + (on === 'rows' ? ' class="on"' : '') + '>' + FR_PIC.rows + '<b>In rows</b><small>Things line up by themselves</small></button></div>'; }
  function pageSheet(){
    var p = pageOf(editing); if (!p) return; pick(null);
    openSheet('This page', layPick(p.free ? 'free' : 'rows') +
      (p.free ? '<div class="pw-sh-actions"><button type="button" class="pw-mini" data-pgtidy="1">' + svg('tidy') + 'Tidy up</button></div><label class="pw-f pw-f-tog"><span>Its own arrangement sideways</span><input type="checkbox" data-pgside="1"' + (p.side ? ' checked' : '') + '></label>' : '') +
      fieldHTML(['bg', 'Page colour', 'color', ''], p));
    editSheet('');
    sheetBody.querySelectorAll('[data-lay]').forEach(function(b){ b.addEventListener('click', function(){ pageFreeSet(p.id, b.dataset.lay === 'free'); pageSheet(); }); });
    var q = function(s, ev, fn){ var e = sheetBody.querySelector(s); if (e) e.addEventListener(ev, fn); };
    q('[data-pgtidy]', 'click', frTidy);
    q('[data-pgside]', 'change', function(e){ var on = e.target.checked; change(function(){ var P = pageOf(editing); if (on) P.side = true; else delete P.side; }); if (on) toast('Turn the phone sideways to arrange it there.'); });
    q('[data-k="bg"]', 'input', function(e){ var v = e.target.value; change(function(){ pageOf(editing).bg = v; }); });
    q('[data-clear="bg"]', 'click', function(){ change(function(){ delete pageOf(editing).bg; }); pageSheet(); });
  }
  function pageBg(){ var p = openPageId && pageById(openPageId); pageEl.style.background = p && okCol(p.bg) ? p.bg : ''; }

  // ======================= The options of a part of a screen, a song, a section, or a row of cards =======================
  // Kept with its size in L.sizes (applySizes writes the CSS): z how big, w and h, bg, fg, rad, op, when.
  function szHTML(el, sk, kinds){
    var v = (L.sizes || {})[sk.k] || {}, o = { z:v.z ? Math.round(v.z * 100) : null, w:v.w ? Math.round(v.w * 100) : null, h:v.h || null, bg:v.bg, fg:v.fg, rad:v.rad, op:v.op, when:v.when };
    var re = function(h){ return h.replace(/data-k="/g, 'data-zk="').replace(/data-clear="/g, 'data-zclear="'); };
    return { look:re(fieldHTML(['bg', 'Behind it', 'color', ''], o) + fieldHTML(['rad', 'Corners', 'range', [0, 40, 1, 'px', 0]], o) + fieldHTML(['op', 'Opacity', 'range', [15, 100, 5, '%', 100]], o) + fieldHTML(['fg', 'Text colour', 'color', ''], o)),
      size:re(fieldHTML(['z', 'Size', 'range', [60, 160, 5, '%', 100]], o) + (kinds === 'z' ? '' : fieldHTML(['w', 'Width', 'range', [40, 100, 5, '%', 100]], o) + fieldHTML(['h', 'Height', 'range', [0, 800, 10, 'autopx', 0]], o))) + (sk.k in (L.sizes || {}) ? '<div class="pw-sh-actions"><button type="button" class="pw-mini" data-zreset="1">' + svg('undo') + 'Back to how it was</button></div>' : ''),
      when:re(fieldHTML(['when', 'Show it', 'seg', [['', 'Always'], ['playing', 'Playing'], ['idle', 'Not playing']]], o)) };
  }
  function szSet(el, sk, k, val){
    L.sizes = L.sizes || {}; var v = L.sizes[sk.k] || {}; v.sel = sk.sel;
    if (k === 'z' || k === 'w'){ if (+val === 100) delete v[k]; else v[k] = +val / 100; }
    else if (k === 'h'){ if (!+val){ delete v.h; delete v.h0; } else { if (!v.h0) v.h0 = Math.round(el.getBoundingClientRect().height / (v.z || 1)); v.h = +val; } }
    else if (k === 'op' && +val >= 100 || val === '' || val == null) delete v[k]; else v[k] = k === 'op' || k === 'rad' ? +val : val;
    if (Object.keys(v).some(function(x){ return x !== 'sel' && x !== 'h0'; })) L.sizes[sk.k] = v; else delete L.sizes[sk.k];
    applySizes(); partsSoon();
  }
  function szWire(get, sk, again){
    var last = '', t = 0, put = function(k, v){ var el = get(); if (!el) return; if (last !== k){ remember(); last = k; } szSet(el, sk, k, v); clearTimeout(t); t = setTimeout(save, 200); };
    sheetBody.querySelectorAll('input[data-zk]').forEach(function(i){ i.addEventListener('input', function(){ if (i.type === 'range') i.nextElementSibling.textContent = rangeLabel(i.dataset.unit, i.value); put(i.dataset.zk, i.value); }); });
    sheetBody.querySelectorAll('[data-zk] button').forEach(function(b){ b.addEventListener('click', function(){ b.parentNode.querySelectorAll('button').forEach(function(x){ x.classList.toggle('on', x === b); }); put(b.parentNode.dataset.zk, b.dataset.v); }); });
    sheetBody.querySelectorAll('[data-zclear]').forEach(function(b){ b.addEventListener('click', function(){ put(b.dataset.zclear, ''); save(); again(); }); });
    var r = sheetBody.querySelector('[data-zreset]'); if (r) r.addEventListener('click', function(){ remember(); delete L.sizes[sk.k]; save(); applySizes(); partsSoon(); again(); });
  }
  function tabsHTML(tabs, names){
    var l = names.filter(function(t){ return tabs[t[0]]; }); if (!l.some(function(t){ return t[0] === sheetTab; })) sheetTab = l[0][0];
    return (l.length > 1 ? '<div class="pw-tabsel" role="tablist">' + l.map(function(t){ return '<button type="button" role="tab" data-tab="' + t[0] + '" aria-selected="' + (t[0] === sheetTab) + '"' + (t[0] === sheetTab ? ' class="on"' : '') + '>' + t[1] + '</button>'; }).join('') + '</div>' : '') +
      l.map(function(t){ return '<div class="pw-pane" data-pane="' + t[0] + '"' + (t[0] === sheetTab ? '' : ' hidden') + '>' + tabs[t[0]] + '</div>'; }).join('');
  }
  function tabsWire(){
    sheetBody.querySelectorAll('[data-tab]').forEach(function(b){ b.addEventListener('click', function(){ sheetTab = b.dataset.tab; sheetBody.querySelectorAll('[data-tab]').forEach(function(x){ x.classList.toggle('on', x === b); x.setAttribute('aria-selected', x === b); }); sheetBody.querySelectorAll('[data-pane]').forEach(function(x){ x.hidden = x.dataset.pane !== sheetTab; }); sheetBody.scrollTop = 0; }); });
  }
  // The sheet of what is picked, when it is not a widget.
  function partOptions(){
    var el = selEl(); if (!el) return; var d = subOfEl(el), sk = sizeKey(el); if (!sk) return;
    var zone = partZone(), away = !!partSel.box, it = away ? items()[find(partSel.box)] : d ? null : (L.zones[zone] || []).find(function(x){ return x.id === partSel.part; });
    var key = it && it.o.key, src = away ? it.o.src : zone, ess = d ? !!(d.essential && d.essential(el)) : partEssential(src, key), hid = d ? d.hidden(partSel.id) : false;
    var name = d ? d.name(el) : partLabel(src, key), gear = !d && !away && PART_GEAR[key], z = szHTML(el, sk), all = d && !d.sizeSel, tabs = { look:z.look, size:z.size };
    if (all) tabs.look = '<p class="pw-note">For every ' + d.what + ' here.</p>' + tabs.look, tabs.size = '<p class="pw-note">For every ' + d.what + ' here.</p>' + tabs.size;
    if (gear) tabs.own = '<button type="button" class="pw-mini" data-pgear="1">' + svg('sliders') + 'What it shows and how</button>';
    if (partSel.sub === 'go' && el.dataset.go !== 'layout') tabs.own = '<button type="button" class="pw-mini" data-goin="1">' + svg('chev') + 'Open it, to change what is inside</button>';
    if (!d && !ess) tabs.when = z.when;
    var id = away ? partSel.box : d ? '' : partSel.part, sfor = 'part:' + sk.k;
    openSheet(name, tabsHTML(tabs, [['look', 'Look'], ['size', 'Size'], ['own', 'Contents'], ['when', 'When']]) + (ess ? '<p class="pw-note pw-keepn">' + svg('lock') + (d && d.noMove ? 'Always here. Its place is chosen in Look, at the top.' : 'Always here. Hold and drag it to move it.') + '</p>' : ''));
    sheetFor = sfor; editSheet('p');
    sheetTools.innerHTML = ess ? '' : d ? '<button type="button" data-shide="1" aria-label="' + (hid ? 'Put back' : 'Take off this screen') + '"' + (hid ? ' class="off"' : '') + '>' + svg('eye') + '</button>' : '<button type="button" data-rm="1" aria-label="Remove">' + svg('trash') + '</button>';
    tabsWire(); szWire(selEl, sk, partOptions);
    var on = function(s, fn){ var b = sheetBody.querySelector(s) || sheetTools.querySelector(s); if (b) b.addEventListener('click', fn); };
    on('[data-pgear]', function(){ if (window.PPStudio && window.PPStudio.partSheet){ closeSheet(); window.PPStudio.partSheet(gear[0], gear[1]); } });
    on('[data-goin]', function(){ var g = el.dataset.go; pick(null); closeSheet(); window.__ppSettings.open(g); setTimeout(subsMark, 60); });
    on('[data-rm]', function(){ edZone = away ? edZone : zone; var i = find(id); if (i < 0) return; pick(null); closeSheet(); change(function(){ items().splice(i, 1); }); toast(name + ' removed. Undo or Add brings it back.'); });
    on('[data-shide]', function(){ var keep = { sub:partSel.sub, id:partSel.id }; remember(); d.setHidden(keep.id, !hid); subsMark(); if (hid) el.classList.remove('pw-hid');
      toast(hid ? '“' + name + '” is back.' : '“' + name + '” taken off this screen. It stays faded while you edit.'); setTimeout(function(){ partSel = keep; var x = selEl(); if (x){ pick(x); partOptions(); } else { pick(null); closeSheet(); } }, 80); });
    seePicked();
  }
  // What is picked stays in view: above its sheet, or sideways beside it.
  var seePad = null;
  function seeEnd(){ body.classList.remove('pw-ed-side'); if (seePad){ seePad.style.paddingBottom = ''; seePad = null; } }
  function scrollerOf(el){ var sc = el.parentNode; while (sc && sc !== document.body && !(/auto|scroll/.test(getComputedStyle(sc).overflowY) && sc.clientHeight)) sc = sc.parentNode; return sc && sc.nodeType === 1 && sc !== document.body ? sc : document.scrollingElement; }
  function seePicked(){
    if (!editing || editing === 'canvas' || sheet.hidden) return; var el = selEl(); if (!el) return;
    var r = el.getBoundingClientRect(), side = window.innerWidth > window.innerHeight && window.innerHeight <= 480, P = pageOf(editing), roomy = side && ['home', 'playlists', 'library', 'settings', 'pendulum'].indexOf(editing) >= 0 || side && P && !(P.free && P.side);
    body.classList.toggle('pw-ed-side', !!roomy); if (roomy){ var sc0 = scrollerOf(el), r0 = el.getBoundingClientRect(), t0 = edBar.getBoundingClientRect().bottom + 12; var b0 = Math.min(window.innerHeight, sc0 === document.scrollingElement ? 1e5 : sc0.getBoundingClientRect().bottom) - 12; if (r0.top < t0) sc0.scrollTop += r0.top - t0; else if (r0.bottom > b0) sc0.scrollTop += Math.min(r0.top - t0, r0.bottom - b0); partsSoon(); }
    sheet.classList.toggle('pw-sheet-left', side && !roomy && r.left + r.width / 2 > window.innerWidth / 2 + 4 && r.left > 200);
    if (side) return;
    // the player does not scroll: for something low on it the options are at the top
    if (editing === 'player' || editing === 'video' || editing === 'ring'){ sheet.classList.toggle('pw-sheet-up', r.top + r.height / 2 > window.innerHeight * .5); partsSoon(); return; }
    var card = sheet.querySelector('.pw-sheet-card'), sc = scrollerOf(el), bot = window.innerHeight - card.offsetHeight - 12, top = edBar.getBoundingClientRect().bottom + 12;
    if (seePad !== sc){ seeEnd(); if (sc !== document.scrollingElement){ seePad = sc; sc.style.paddingBottom = card.offsetHeight + 24 + 'px'; } }
    var by = r.bottom > bot ? Math.min(r.bottom - bot, r.top - top) : r.top < top && r.height < bot - top ? r.top - top : 0; if (Math.abs(by) > 2) sc.scrollBy({ top:by, behavior:'smooth' });
  }
