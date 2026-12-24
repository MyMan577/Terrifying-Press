  // ===================== My player: a music player you build yourself (Layout: My player) =====================
  // Any part of the player, any tool and any widget, anywhere, at any size and angle. It is one more music player layout
  // (id 'mine' in pp-layouts.js); while it is on, this file places everything.
  //
  // - The app's own controls stay where they are in the page. Their rows are switched off as boxes (display:contents,
  //   pp-canvas.css) and each control is placed on its own by the rules made in cvRender, so all code that finds them by
  //   id keeps working. Tools are the quick bar's own buttons: tools() tells the quick bar which ones the design has.
  // - Widgets (and what stands behind a control: a card, a color, a border) are boxes in #pc-layer, drawn by the same
  //   catalogue (T) and settings sheet as everywhere else.
  // - Places are kept in the pixels of the screen the design was made on (rw x rh, inside the safe area). On another
  //   screen the middles spread out with the screen and the sizes grow or shrink with its tighter side, so nothing that
  //   was apart ever overlaps.
  // - Sideways has its own arrangement ('side'); until it is edited it is made from the upright one (cvAutoSide).
  // Saved in localStorage 'ppCanvasV1': { v:1, cur, designs:[{ id, name, bg, up:{rw,rh,items}, side:null|{...} }] }.
  // An item: { id, type, x, y, w, h, r (degrees), lock, group, hide, o (its settings) }. Later items are in front.
  var CV_KEY = 'ppCanvasV1', CV_LAND = window.matchMedia('(max-height:480px) and (orientation:landscape)');
  var CV_KEEP = { 'p-play':1, 'p-menu':1 };   // always there: play / pause, and the menu (the way back to every setting)
  P.pen = '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>';
  P.redo = '<path d="M15 14l5-5-5-5"/><path d="M20 9H9a5 5 0 0 0 0 10h3"/>';
  P.trash = '<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/>';
  P.unlock = '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.8-1.2"/>';
  P.group = '<rect x="3" y="3" width="11" height="11" rx="2"/><rect x="10" y="10" width="11" height="11" rx="2"/>';
  P.shape = '<circle cx="8.5" cy="8.5" r="5.5"/><rect x="11" y="11" width="10" height="10" rx="1.5"/>';
  P.phone = '<rect x="7" y="2" width="10" height="20" rx="2"/><line x1="11" y1="18.5" x2="13" y2="18.5"/>';
  P.file = '<path d="M12 3v12M7 10l5 5 5-5M4 20h16"/>';

  // ---------- the player's own parts ----------
  // sel: the real control. sz: its size when added. txt: it is text (font, line up). ar: corners keep its proportions.
  // fix: it lives outside the player's box (the top buttons). btn: an icon button.
  var CV_ALIGN = [['left','Left'],['','Center'],['right','Right']], CV_ICON = ['isz', 'Icon size', 'range', [30, 100, 5, '%', 60]];
  function cvPart(id, name, icon, sel, sz, x){ T['p-' + id] = Object.assign({ name:name, icon:icon, kind:'box', zones:['canvas'], hidden:true, builtin:true, cv:true, sel:sel, sz:sz, fields:[], render:function(){ return ''; } }, x || {}); }
  cvPart('cover', 'Cover', 'image', '#viz-wrap', [300, 300], { ar:true, fields:[
    ['shape', 'Shape', 'swatch', [['','Rounded','--sr:8px'],['square','Square','--sr:0'],['circle','Circle','--sr:50%'],['squircle','Squircle','--sr:30%'],['leaf','Leaf','--sr:42% 8% 42% 8%'],['arch','Arch','--sr:50% 50% 8% 8% / 38% 38% 8% 8%'],['hexagon','Hexagon','--sc:polygon(25% 2%, 75% 2%, 99% 50%, 75% 98%, 25% 98%, 1% 50%)']], 1],
    ['fit', 'Picture', 'seg', [['','Fills the shape'],['contain','Whole cover']]],
    ['spin', 'Turns while playing', 'toggle', false], ['viz', 'Visualizer round it', 'toggle', false], ['fade', 'Fades out at the bottom', 'toggle', false]] });
  cvPart('title', 'Title', 'title', '#np-title', [320, 36], { txt:true });
  cvPart('artist', 'Artist', 'user', '#np-artist', [320, 24], { txt:true });
  cvPart('format', 'File details', 'tag', '#np-format', [200, 18], { txt:true });
  cvPart('seek', 'Seek bar', 'minus', '#seek-wrap', [330, 30], { fields:[
    ['thick', 'Bar', 'seg', [['','Normal'],['thin','Thin'],['thick','Thick']]], ['wave', 'Bar shape', 'seg', [['','Straight'],['wavy','Wavy']]]] });
  cvPart('cur', 'Time played', 'clock', '#cur-time', [48, 20], { txt:true });
  cvPart('dur', 'Song length', 'clock', '#dur-time', [48, 20], { txt:true });
  cvPart('play', 'Play / pause', 'play', '#play-btn', [68, 68], { ar:true, btn:true, fields:[CV_ICON] });
  cvPart('prev', 'Previous', 'prev', '#prev-btn', [48, 48], { ar:true, btn:true, fields:[CV_ICON] });
  cvPart('next', 'Next', 'next', '#next-btn', [48, 48], { ar:true, btn:true, fields:[CV_ICON] });
  cvPart('shuffle', 'Shuffle', 'shuffle', '#shuffle-btn', [44, 44], { ar:true, btn:true, fields:[CV_ICON] });
  cvPart('repeat', 'Repeat', 'history', '#repeat-btn', [44, 44], { ar:true, btn:true, fields:[CV_ICON] });
  cvPart('vol', 'Volume slider', 'vol', '#vol-row', [200, 30]);
  cvPart('vtools', 'Video buttons', 'film', '#video-tools', [320, 42], { note:'Subtitles, filters, picture-in-picture and the rest. They show only while a video plays.' });
  cvPart('back', 'Close the player', 'chevl', '#pl-back', [42, 42], { ar:true, btn:true, fix:true, fields:[CV_ICON] });
  cvPart('menu', 'Menu', 'library', '#menu-btn', [42, 42], { ar:true, btn:true, fix:true, fields:[CV_ICON] });
  cvPart('full', 'Fullscreen', 'expand', '#immersive-btn', [42, 42], { ar:true, btn:true, fix:true, fields:[CV_ICON] });
  cvPart('cc', 'CC button', 'chat', '#pl-tb-own', [84, 42], { fix:true, note:'The CC button for songs, and Back to video when a video plays as sound only. The captions on a video belong to the video itself: drag them there while it plays.' });
  cvPart('tool', 'Tool', 'sliders', '', [46, 46], { ar:true, btn:true, fields:[CV_ICON, ['lbl', 'Show its name', 'toggle', false]] });
  cvPart('bar', 'Quick bar', 'sliders', '', [340, 42], { fields:[CV_ICON, ['lbl', 'Show their names', 'toggle', false]], note:'The buttons ticked under Quick bar in the player’s menu. A tool you add on its own stands where you put it instead.' });
  cvPart('shape', 'Shape', 'shape', '', [160, 100], { builtin:false, o0:{ bx:'card', rad:'m' } });
  // tools that only make sense one by one here (frame step and fit & zoom are the video page's)
  var CV_TOOLS_NOT = { framestep:1, viewmode:1 };
  function cvToolList(){ var Q = window.__ppQuickBar; return Q ? Q.list().filter(function(x){ return !CV_TOOLS_NOT[x.id]; }) : []; }
  function cvToolInfo(id){ return cvToolList().find(function(x){ return x.id === id; }) || null; }
  function cvName(it){ if (it.type === 'p-tool'){ var t = cvToolInfo(it.o && it.o.t); return t ? t.label : 'Tool'; } return (T[it.type] || {}).name || it.type; }
  function cvIcon(it){ if (it.type === 'p-tool'){ var t = cvToolInfo(it.o && it.o.t); if (t && t.icon) return t.icon; } return svg((T[it.type] || {}).icon); }
  function cvSel(it){ var d = T[it.type]; return it.type === 'p-tool' ? '#extra-transport > [data-item-wrapper="' + String(it.o.t).replace(/[^a-z]/g, '') + '"]' : d.sel || ''; }

  // ---------- keeping ----------
  var CV = null, cvUndoS = [], cvRedoS = [], cvDraft = null;
  function cvLoad(){
    if (CV) return CV;
    try { var x = JSON.parse(localStorage.getItem(CV_KEY)); if (x && x.v === 1 && Array.isArray(x.designs)){ x.designs = x.designs.map(function(d){ var c = cvClean(d); if (c && !d.qb) delete c.qb; return c; }).filter(Boolean); CV = x; } } catch(e){}
    if (!CV) CV = { v:1, cur:null, designs:[] };
    return CV;
  }
  function cvStore(){
    try { localStorage.setItem(CV_KEY, JSON.stringify(cvLoad())); return true; }
    catch(e){ toast('Could not save the player: the phone’s app storage is full (big pictures?).'); return false; }
  }
  function cvNum(v, a, b, d){ v = +v; return isFinite(v) ? Math.max(a, Math.min(b, v)) : d; }
  // A saved or opened design, made safe: known types only, numbers in range, pictures only as pictures.
  // A design from a file is not trusted: its values end up in the page and in style rules. Only what someone can type
  // (text fields, which are escaped where they are shown) may hold any character; every other text is a plain word,
  // number or color, and a picture is picture data and nothing else.
  var CV_FREE = { text:1, textarea:1, playlist:1, genre:1 };
  function cvCleanPic(v){ return typeof v === 'string' && /^data:image\/[\w.+-]+;base64,[A-Za-z0-9+\/=]+$/.test(v) ? v : ''; }
  function cvCleanV(v, free, deep){
    if (typeof v === 'number') return isFinite(v) ? v : undefined;
    if (typeof v === 'boolean') return v;
    if (typeof v === 'string'){ if (v.indexOf('data:') === 0) return cvCleanPic(v) || undefined; return free ? v.slice(0, 2000) : /[<>"'`;{}\\]/.test(v) ? undefined : v.slice(0, 200); }
    if (deep > 3 || !v || typeof v !== 'object') return undefined;
    if (Array.isArray(v)) return v.slice(0, 60).map(function(x){ return cvCleanV(x, false, deep + 1); }).filter(function(x){ return x !== undefined; });
    var out = {}; Object.keys(v).slice(0, 80).forEach(function(k){ if (!/^\w{1,24}$/.test(k) || k === '__proto__') return; var x = cvCleanV(v[k], false, deep + 1); if (x !== undefined) out[k] = x; }); return out;
  }
  function cvCleanO(o, type){
    var out = {}, free = {}; if (!o || typeof o !== 'object') return out;
    ((T[type] || {}).fields || []).forEach(function(f){ if (f && CV_FREE[f[2]]) free[f[0]] = 1; });
    Object.keys(o).slice(0, 80).forEach(function(k){ if (!/^\w{1,24}$/.test(k) || k === '__proto__') return; var v = cvCleanV(o[k], free[k], 0); if (v !== undefined) out[k] = v; });
    return out;
  }
  function cvCleanItem(it){
    if (!it || typeof it !== 'object' || !T[it.type] || (T[it.type].hidden && !T[it.type].cv)) return null;
    var out = { id:String(it.id || uid()).replace(/[^\w-]/g, '').slice(0, 20) || uid(), type:it.type, o:cvCleanO(it.o, it.type) };
    ['x', 'y'].forEach(function(k){ out[k] = cvNum(it[k], -4000, 4000, 0); });
    ['w', 'h'].forEach(function(k){ out[k] = cvNum(it[k], 8, 4000, 60); });
    if (it.r) out.r = cvNum(it.r, -360, 360, 0);
    if (it.type === 'p-bar') out.rows = Math.round(cvNum(it.rows, 1, 8, 1));
    ['lock', 'hide'].forEach(function(k){ if (it[k]) out[k] = true; });
    if (it.group) out.group = String(it.group).replace(/\W/g, '').slice(0, 20);
    // (before 2.12.1228 pulling the corner of these made only their box taller, sometimes taller than the screen)
    if (/^p-(cc|vtools)$/.test(it.type) && out.h > out.w * .6){ var h1 = Math.min(42, out.w / 2); out.y += (out.h - h1) / 2; out.h = h1; }
    if (it.type === 'p-tool' && !/^[a-z]+$/.test(out.o.t || '')) return null;
    if (it.type === 'stack') out.kids = (Array.isArray(it.kids) ? it.kids : []).filter(function(k){ return k && stackable(k.type); }).map(function(k){ return { id:String(k.id || uid()).replace(/[^\w-]/g, '').slice(0, 20) || uid(), type:k.type, o:cvCleanO(k.o, k.type) }; });
    return out;
  }
  function cvCleanArr(a){
    if (!a || !Array.isArray(a.items)) return null;
    var seen = {}, ids = {};
    var out = { rw:cvNum(a.rw, 200, 3000, 384), rh:cvNum(a.rh, 200, 3000, 800), items:a.items.slice(0, 200).map(cvCleanItem).filter(function(it){
      if (!it) return false;
      if (ids[it.id]) it.id = uid(); ids[it.id] = 1;
      var k = cvOnce(it); if (!k) return true; if (seen[k]) return false; return (seen[k] = 1); }) };
    // play / pause and the menu are always there, on the screen and showing
    Object.keys(CV_KEEP).forEach(function(t){
      var i = out.items.find(function(x){ return x.type === t; }), menu = t === 'p-menu';
      if (!i) out.items.push(i = { id:uid(), type:t, o:{}, x:menu ? out.rw - 48 : out.rw / 2 - 34, y:menu ? 4 : out.rh - 120, w:menu ? 42 : 68, h:menu ? 42 : 68 });
      delete i.hide; delete i.o.when; delete i.o.tap; if (i.o.op != null && i.o.op < 25) delete i.o.op;
      i.w = Math.max(24, i.w); i.h = Math.max(24, i.h); i.x = Math.max(0, Math.min(out.rw - i.w, i.x)); i.y = Math.max(0, Math.min(out.rh - i.h, i.y));
    });
    return out;
  }
  function cvClean(d){
    if (!d || typeof d !== 'object') return null;
    var up = cvCleanArr(d.up); if (!up) return null;
    return { id:String(d.id || uid()).replace(/\W/g, '').slice(0, 20) || uid(), name:String(d.name || 'My player').slice(0, 30), qb:1, bg:cvCleanO(d.bg), up:up, side:cvCleanArr(d.side) };
  }
  // the player has one of each of its own controls, and one of each tool
  function cvOnce(it){ return it.type === 'p-tool' ? 'tool:' + it.o.t : T[it.type].cv && it.type !== 'p-shape' ? it.type : ''; }
  function cvCur(){
    var c = cvLoad(), d = c.designs.find(function(x){ return x.id === c.cur; }) || c.designs[0];
    if (!d){ d = cvStarter('classic'); d.name = 'My player'; c.designs.push(d); }
    c.cur = d.id; return d;
  }
  function cvOn(){ return body.getAttribute('data-lsa-mode') === 'mine' && body.classList.contains('player-layout'); }

  // ---------- the screen, and fitting a design to it ----------
  var cvProbe = null;
  function cvArea(){   // the safe area: clear of the camera, the clock and the gesture bar
    if (!cvProbe){ cvProbe = document.createElement('div'); cvProbe.id = 'pc-probe'; body.appendChild(cvProbe); }
    var s = getComputedStyle(cvProbe), f = function(k){ return parseFloat(s[k]) || 0; };
    var l = f('paddingLeft'), t = f('paddingTop'), r = f('paddingRight'), b = f('paddingBottom');
    return { l:l, t:t, w:Math.max(200, innerWidth - l - r), h:Math.max(200, innerHeight - t - b) };
  }
  function cvWide(it, rw){ return it.type === 'p-title' || it.type === 'p-artist' || it.type === 'p-seek' || it.w >= rw * .6; }
  // where an item goes on a screen of sw x sh (inside the safe area)
  function cvBox(it, a, sw, sh){
    var sx = sw / a.rw, sy = sh / a.rh, s = Math.min(sx, sy), w = it.w * (cvWide(it, a.rw) ? sx : s), h = it.h * s;
    if (it.w >= a.rw * .95 && /^p-(cover|shape)$|^image$/.test(it.type)) h = it.h * sy;
    var cx = (it.x + it.w / 2) * sx, cy = (it.y + it.h / 2) * sy;
    return { x:cx - w / 2, y:cy - h / 2, w:w, h:h, r:it.r || 0 };
  }
  function cvRebase(a, sw, sh){   // the same arrangement in this screen's own pixels (before it is edited here)
    if (Math.abs(a.rw - sw) < 1 && Math.abs(a.rh - sh) < 1) return a;
    var items = a.items.map(function(it){ if (it.w == null) return it; var b = cvBox(it, a, sw, sh); return Object.assign({}, it, { x:b.x, y:b.y, w:b.w, h:b.h }); });
    return { rw:sw, rh:sh, items:items };
  }
  // A sideways arrangement made from the upright one: the cover (with whatever lies on it) on the left, everything else
  // on the right in the same order, the top buttons along the top.
  function cvAutoSide(up, sw, sh){
    var top = [], left = [], right = [], cover = null, big = [];
    up.items.forEach(function(it){ if (it.type === 'p-cover' && !it.hide) cover = it; });
    var fills = cover && cover.w > up.rw * .9 && cover.h > up.rh * .8;   // the cover is the backdrop
    var inside = function(it){ var cx = it.x + it.w / 2, cy = it.y + it.h / 2; return cx > cover.x && cx < cover.x + cover.w && cy > cover.y && cy < cover.y + cover.h; };
    up.items.forEach(function(it){
      if (it.y + it.h / 2 < up.rh * .09 && it.h < 64) top.push(it);
      else if (it.w > up.rw * .9 && it.h > up.rh * .8) big.push(it);
      else if (cover && !fills ? it === cover || inside(it) : it.y + it.h / 2 < up.rh * .5) left.push(it);
      else right.push(it);
    });
    var out = {}, tp = top.length ? 50 : 8, m = 14;
    var put = function(list, bx, by, bw, bh, cap){
      if (!list.length) return;
      var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      list.forEach(function(i){ x0 = Math.min(x0, i.x); y0 = Math.min(y0, i.y); x1 = Math.max(x1, i.x + i.w); y1 = Math.max(y1, i.y + i.h); });
      var k = Math.min(bw / (x1 - x0), bh / (y1 - y0), cap), gy = Math.min(bh / (y1 - y0), k * 1.25), ox = bx + (bw - (x1 - x0) * k) / 2, oy = by + (bh - (y1 - y0) * gy) / 2;
      list.forEach(function(i){ var cx = ox + (i.x + i.w / 2 - x0) * k, cy = oy + (i.y + i.h / 2 - y0) * gy; out[i.id] = { w:i.w * k, h:i.h * k, x:cx - i.w * k / 2, y:cy - i.h * k / 2 }; });
    };
    var half = sw / 2, lw = right.length ? (cover && !fills ? Math.min(half, sh - tp + 20) : half) : sw;
    if (!left.length) put(right, m, tp, sw - 2 * m, sh - tp - m, 1.2);
    else { put(left, m, tp, lw - m * 1.5, sh - tp - m, 1.4); put(right, lw + m, tp, sw - lw - 2 * m, sh - tp - m, 1.2); }
    top.forEach(function(i){ var c = i.x + i.w / 2, near = c < up.rw / 2; out[i.id] = { w:i.w, h:i.h, x:near ? i.x : sw - (up.rw - i.x), y:Math.min(i.y, 8) }; });
    big.forEach(function(i){ out[i.id] = { x:i.x / up.rw * sw, y:i.y / up.rh * sh, w:i.w / up.rw * sw, h:i.h / up.rh * sh }; });
    return { rw:sw, rh:sh, items:up.items.map(function(it){ return Object.assign({}, it, out[it.id]); }) };
  }
  function cvSide(){ return CV_LAND.matches; }

  // ---------- the quick bar on a design (p-bar) ----------
  // It holds the quick bar's own buttons, whatever is ticked in the player's menu, less the ones this arrangement has
  // standing on their own. Each is placed like a tool (cvRules), in lines that are all the same height.
  function cvQB(){ var Q = window.__ppQuickBar; return Q && Q.picked ? Q : null; }
  function cvBarList(a){
    var Q = cvQB(), own = {}; if (!Q) return [];
    a.items.forEach(function(i){ if (i.type === 'p-tool' && !i.hide) own[i.o.t] = 1; });
    return Q.picked().filter(function(t){ return !own[t]; });
  }
  function cvBarLines(list, per){   // the buttons in lines of at most per places
    var Q = cvQB(), out = [], n = 1e9; list.forEach(function(t){ var w = Q.weight(t); if (n + w > per){ out.push([]); n = 0; } out[out.length - 1].push(t); n += w; }); return out;
  }
  function cvBarFit(it, a){   // as many lines as its buttons need to stay big enough to tap; the lines keep their height
    var list = cvBarList(a), need = list.length ? Math.max(1, cvBarLines(list, Math.max(3, Math.floor(it.w / 34))).length) : 1, was = it.rows || 1;
    if (need === was) return false;
    var h = it.h / was * need, low = it.y + it.h / 2 > a.rh / 2;   // low on the screen it grows upwards
    if (low) it.y = Math.max(0, it.y + it.h - h);
    it.h = h; it.rows = need; return true;
  }
  function cvBarItems(it, a){   // the bar as single tools
    var list = cvBarList(a), rows = it.rows || 1, Q = cvQB(), per = 3, L; if (!list.length) return [];
    while ((L = cvBarLines(list, per)).length > rows) per++;
    var used = L.map(function(l){ return l.reduce(function(n, t){ return n + Q.weight(t); }, 0); }), cols = Math.max.apply(null, used), cw = it.w / cols, ch = it.h / L.length, out = [], cx = it.x + it.w / 2, cy = it.y + it.h / 2;
    L.forEach(function(l, j){
      var x = it.x + (it.w - used[j] * cw) / 2;
      l.forEach(function(t){
        var w = cw * Q.weight(t), m = cvRot(x + w / 2 - cx, it.y + (j + .5) * ch - cy, it.r || 0), o = { t:t }; x += w;
        ['isz', 'lbl', 'fgm', 'fg', 'op', 'when', 'bl'].forEach(function(k){ if (it.o[k] != null) o[k] = it.o[k]; });
        out.push({ id:it.id, type:'p-tool', o:o, x:cx + m[0] - w / 2, y:cy + m[1] - ch / 2, w:w, h:ch, r:it.r });
      });
    });
    return out;
  }
  // Designs made before there was a quick bar on them had a row of tools of their own instead, and every button ticked
  // later was put wherever there was room (or on top of the last one). Once, that row becomes the quick bar, and what
  // was on it is ticked there.
  function cvBarUpgrade(d){
    var Q = cvQB(); if (!Q || d.qb) return; d.qb = 1;
    [d.up, d.side].forEach(function(a){
      if (!a || a.items.some(function(i){ return i.type === 'p-bar'; })) return;
      var plain = a.items.filter(function(i){ return i.type === 'p-tool' && !i.hide && !i.lock && !i.group && !i.r && Object.keys(i.o).length === 1; }), row = [];
      plain.forEach(function(i){ var l = plain.filter(function(q){ return Math.abs(q.y - i.y) < 3 && Math.abs(q.h - i.h) < 1; }); if (l.length > row.length) row = l; });
      if (row.length < 3) return;
      var x0 = Math.min.apply(null, row.map(function(i){ return i.x; })), x1 = Math.max.apply(null, row.map(function(i){ return i.x + i.w; }));
      var put = plain.filter(function(i){ return row.indexOf(i) >= 0 || (Math.abs(i.w - 44) < .6 && Math.abs(i.h - 44) < .6 && (Math.abs((i.x - 14) / 24 - Math.round((i.x - 14) / 24)) < .03 || Math.abs(i.x - a.rw + 60) < 1)); });
      a.items.splice(a.items.indexOf(row[0]), 0, { id:uid(), type:'p-bar', o:{}, x:x0, y:row[0].y, w:x1 - x0, h:row[0].h, rows:1 });
      a.items = a.items.filter(function(i){ return put.indexOf(i) < 0; });
      Q.pick(put.map(function(i){ return i.o.t; }), true);
    });
    cvStore();
  }
  // the arrangement on screen now
  function cvArr(){
    if (cvDraft) return cvDraft;
    var d = cvCur(), A = cvArea();
    if (!cvSide()) return cvNorm(d.up);
    return cvNorm(d.side || cvAutoSide(cvNorm(d.up), A.w, A.h));
  }
  function cvNorm(a){   // nothing without a place, and the kept parts always there
    ['p-play', 'p-menu'].forEach(function(t){
      if (!a.items.some(function(i){ return i.type === t; })) a.items.push(t === 'p-play' ? { id:uid(), type:t, o:{}, x:a.rw / 2 - 34, y:a.rh - 110, w:68, h:68 } : { id:uid(), type:t, o:{}, x:a.rw - 48, y:4, w:42, h:42 });
    });
    a.items.forEach(function(it){
      if (CV_KEEP[it.type]) delete it.hide;
      it.o = it.o || {};
      if (it.w == null){ var z = cvDefSize(it.type, a); it.w = z[0]; it.h = z[1]; it.x = (a.rw - z[0]) / 2; it.y = (a.rh - z[1]) / 2; }
    });
    return a;
  }
  function cvDefSize(type, a){
    var d = T[type]; if (d && d.sz) return d.sz.slice();
    return [Math.min(a.rw - 32, (d && W_SIZE[d.w] || 1) * (Math.min(a.rw, 420) - 32)), 110];
  }

  // ---------- drawing it ----------
  var cvMain = document.getElementById('main'), cvLayer = null, cvBg = null, cvCSS = null, cvHTMLKey = {}, cvHidden = null;
  var CV_B = 'body.player-layout.player-layout.player-layout[data-pl-player][data-lsa-mode="mine"]:not(.pl-video):not(.immersive)';
  function cvInit(){
    if (cvLayer || !cvMain) return;
    cvBg = document.createElement('div'); cvBg.id = 'pc-bg'; cvBg.innerHTML = '<i class="pc-bg-a"></i><i class="pc-bg-b"></i>';
    cvLayer = document.createElement('div'); cvLayer.id = 'pc-layer'; cvLayer.className = 'pw-zone'; cvLayer.dataset.zone = 'canvas';
    cvMain.insertBefore(cvLayer, cvMain.firstChild); cvMain.insertBefore(cvBg, cvLayer);
    cvCSS = document.createElement('style'); cvCSS.id = 'pc-css'; document.head.appendChild(cvCSS);
  }
  function cvPx(n){ return Math.round(n * 100) / 100 + 'px'; }
  function cvInk(o){ return { accent:'var(--accent)', cover:'var(--art-ink, var(--accent))' }[o.fgm] || (o.fgm === 'own' ? okCol(o.fg) : ''); }
  // everything placed on screen: item -> box on the real screen, with the editor's smaller stage taken into account
  function cvPlace(it, a, A){
    var b = cvBox(it, a, A.w, A.h), k = cvEd ? cvEd.k : 1, d = T[it.type];
    b.x += A.l; b.y += A.t;
    if (d.fix && cvEd){ b.fx = cvEd.ox + (b.x + b.w / 2) * k - b.w / 2; b.fy = cvEd.oy + (b.y + b.h / 2) * k - b.h / 2; b.k = k; }   // made smaller, and turned, round its own middle
    return b;
  }
  var CV_SHAPE = { square:'0', circle:'50%', squircle:'30%', leaf:'42% 8% 42% 8%', arch:'50% 50% 8% 8% / 38% 38% 8% 8%', hexagon:'0' };
  function cvPos(b, fix){ return 'left:' + cvPx(b.fx != null ? b.fx : b.x) + ';top:' + cvPx(b.fy != null ? b.fy : b.y) + ';width:' + cvPx(b.w) + ';height:' + cvPx(b.h) + ';' + (b.k ? 'scale:' + b.k + ';transform-origin:50% 50%;' : ''); }
  function cvWhen(it){
    if (cvEd || CV_KEEP[it.type]) return '';
    return { playing:':not(.tt-on)', paused:'.tt-on', music:'.pl-vlay', video:':not(.pl-vlay)' }[it.o.when] || '';
  }
  // rows of the app's own buttons (CC, the video buttons) grow with their box, as far as there is room across
  function cvRowZoom(key, b){
    var z = b.h / 42, n = key === 'cc' ? 2 : [].filter.call(document.querySelectorAll('#video-tools .video-tool-btn'), function(x){ return x.getClientRects().length; }).length || 8;
    if (z > 1) z = Math.max(1, Math.min(z, b.w / (n * 42)));
    return Math.round(Math.max(.6, z) * 100) / 100;
  }
  function cvRules(it, i, a, A){
    if (it.type === 'p-tool' && window.ppToolOff && ppToolOff(it.o.t)) return [];   // its feature is off
    var d = T[it.type], o = it.o, b = cvPlace(it, a, A), z = i + 2, css = [], imp = function(s){ return s.split(';').filter(Boolean).map(function(x){ return x + '!important'; }).join(';'); };
    var hid = cvWhen(it), box = CV_B + ' #main .pc-w[data-wid="' + it.id + '"]', rot = it.r ? 'rotate:' + (Math.round(it.r * 10) / 10) + 'deg;' : '';
    var fx = (o.op != null && +o.op < 100 ? 'opacity:' + Math.max(.1, o.op / 100) + ';' : '') + (+o.bl ? 'filter:blur(' + Math.min(40, +o.bl) + 'px);' : ''), ink = cvInk(o), size = Math.min(b.w, b.h);
    // the box of a widget, or what is behind a control
    css.push(box + '{' + cvPos(cvEd && d.fix ? { x:b.x, y:b.y, w:b.w, h:b.h } : b) + 'z-index:' + z + ';' + rot + fx + (ink ? '--pw-fg:' + ink + ';' : '') + '}');
    if (hid) css.push(CV_B + hid + ' #main .pc-w[data-wid="' + it.id + '"]{display:none!important}');
    var sel = cvSel(it); if (!sel || it.hide) return css;
    var S = CV_B + (d.fix ? ' ' : ' #main ') + sel;
    if (sel === '#np-format') S += ':not([hidden])';
    var pos = 'position:' + (d.fix ? 'fixed' : 'absolute') + ';right:auto;bottom:auto;' + cvPos(b, d.fix) + 'min-width:0;max-width:none;min-height:0;max-height:none;margin:0;box-sizing:border-box;z-index:' + (d.fix ? 80 : z) + ';', key = it.type.slice(2);
    var fw = o.bold ? 'font-weight:800;' : '', F = window.__ppFonts, fcss = o.font && F ? F.css(o.font) : '', tz = TZ[o.tz] || 1;
    var font = (fcss ? 'font-family:' + fcss + ';' : '') + fw + (ink ? 'color:' + ink + ';' : '') + (o.tsh ? 'text-shadow:0 1px 6px rgba(0,0,0,.75);' : '') + (o.caps ? 'text-transform:uppercase;letter-spacing:.04em;' : '');
    if (key === 'cover'){
      var rad = o.shape ? CV_SHAPE[o.shape] || '0' : cvPx(o.rad != null && RAD[o.rad] != null ? RAD[o.rad] : 18), hex = o.shape === 'hexagon';
      var bd = { thin:'1px solid ', thick:'3px solid ', dashed:'2px dashed ', accent:'2px solid ' }[o.bd], sh = { soft:'0 10px 28px -8px rgba(0,0,0,.55)', deep:'0 24px 54px -14px rgba(0,0,0,.85)', glow:'0 0 34px color-mix(in srgb, var(--art-c1, var(--accent)) 70%, transparent)' }[o.sh];
      css.push(S + '{' + imp('display:block;padding:0;flex:none;aspect-ratio:auto;overflow:visible;border-radius:' + rad + ';' + pos + rot + fx) + '}');
      css.push(S + ' > #art-ring{' + imp('inset:0;width:100%;height:100%;border:' + (bd ? bd + (o.bd === 'accent' ? 'var(--accent)' : okCol(o.bdc) || 'var(--line)') : 'none') + ';border-radius:' + rad + ';clip-path:' + (hex ? 'polygon(25% 2%, 75% 2%, 99% 50%, 75% 98%, 25% 98%, 1% 50%)' : 'none') + ';box-shadow:' + (sh || 'none') + ';' +
        (o.fit === 'contain' ? 'background:transparent;' : '') + (o.fade ? '-webkit-mask:linear-gradient(#000 55%, transparent);mask:linear-gradient(#000 55%, transparent);' : '')) + '}');
      css.push(S + ' #art-img{' + imp('width:100%;height:100%;object-fit:' + (o.fit === 'contain' ? 'contain' : 'cover') + ';' + (o.spin ? 'animation:pc-spin 9s linear infinite;animation-play-state:paused;' : '')) + '}');
      if (o.spin) css.push(S.replace(CV_B, CV_B + '.tt-on') + ' #art-img{animation-play-state:running!important}');
      if (!o.viz) css.push(S + ' > #pl-viz{display:none!important}');
      // a video lies on the cover's place, as high in the pile as the cover
      css.push(CV_B + '.pl-vlay #main #video-wrap{z-index:' + z + '!important}', CV_B + '.pl-vlay #main > #viz-wrap{rotate:none!important;filter:none!important}', CV_B + '.pl-vlay #main > #viz-wrap > #art-ring{box-shadow:none!important;background:none!important}');
    } else if (d.btn){
      // the button itself takes the look; a tool's wrapper also holds its pop-up, so it gets nothing but its place
      var B = it.type === 'p-tool' ? ':is(' + S + ').pill-btn, ' + S + ' > .pill-btn' : S, isz = (o.isz != null ? +o.isz : 60) / 100, ic = size * isz * (o.lbl ? .72 : 1);
      if (it.type === 'p-tool') css.push(S + '{' + imp('display:flex;padding:0;' + pos) + '}');
      css.push(B + '{' + imp((it.type === 'p-tool' ? 'position:relative;flex:1 1 0;width:100%;height:100%;' : '') + 'display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;padding:0;margin:0;min-width:0;min-height:0;max-width:none;background:none;border:none;box-shadow:none;border-radius:' + (o.rad != null && RAD[o.rad] != null ? RAD[o.rad] + 'px' : '50%') + ';' + (it.type === 'p-tool' ? '' : pos) + rot + fx + font) + '}');
      if (it.type === 'p-tool') css.push(':is(' + S + ').pill-btn{' + imp(pos) + '}');
      css.push(B.split(', ').map(function(x){ return x + ' > svg'; }).join(', ') + '{' + imp('width:' + cvPx(ic) + ';height:' + cvPx(ic) + ';flex:none;margin:0;color:inherit;') + '}');
      if (it.type === 'p-tool') css.push(B.split(', ').map(function(x){ return x + ' > span'; }).join(', ') + '{' + (o.lbl || it.o.t === 'speed' ? imp('display:block;font-size:' + cvPx(Math.max(8, size * (o.lbl ? .2 : .36) * tz)) + ';line-height:1.1;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;') : 'display:none!important') + '}');
      if (it.type === 'p-play') css.push(S + ' > svg{fill:currentColor!important;filter:none!important}');
      if (it.type === 'p-play' && !ink) css.push(S + '{color:' + (o.bx === 'accent' || o.bx === 'tint' ? 'var(--on-accent, #08110f)' : 'var(--text)') + '!important}');
      if (!d.fix && it.type !== 'p-play' && ink) css.push(S + ':is(.active, .toggled, .on){color:var(--accent)!important}');
    } else if (d.txt){
      var fs = b.h * (key === 'title' ? .72 : .7) * tz, al = o.al || (key === 'cur' ? 'left' : key === 'dur' ? 'right' : 'center');
      css.push(S + '{' + imp('display:block;padding:0;zoom:1;overflow:hidden;white-space:nowrap;text-align:' + al + ';font-size:' + cvPx(fs) + ';line-height:' + cvPx(b.h) + ';' + pos + rot + fx + font) + '}');
    } else {
      css.push(S + '{' + imp('display:flex;align-items:center;padding:0;' + pos + rot + fx + (key === 'vtools' ? 'justify-content:center;gap:2px;opacity:1;background:none;border:none;' : key === 'cc' ? 'justify-content:flex-end;gap:4px;' : '') + (ink ? '--accent:' + ink + ';color:' + ink + ';' : '')) + '}');
      if (key === 'cc' || key === 'vtools') css.push(S + (key === 'cc' ? ' > *' : ' .video-tool-btn') + '{zoom:' + cvRowZoom(key, b) + '!important}');
      if ((key === 'seek' || key === 'vol') && b.h > 34) css.push(S + ' > :is(input, svg){zoom:' + Math.min(4, Math.round(b.h / .34) / 100) + '!important}');   // a taller slider is a thicker one
    }
    if (hid) css.push(S.replace(CV_B, CV_B + hid) + '{display:none!important}');
    return css;
  }
  var CV_GROW = { clock:1, text:1, action:1, nowplaying:1, trackinfo:1, lyrics:1, shufpl:1, game:1, level:1, countdown:1, greeting:1, glance:1, stats:1 };
  function cvRender(){
    var on = cvOn() && !!cvMain;
    if (!on){ if (cvLayer && cvLayer.firstChild){ cvLayer.innerHTML = ''; cvHTMLKey = {}; } if (cvCSS && cvCSS.textContent) cvCSS.textContent = ''; ['data-lsa-wave', 'data-lsa-seek'].forEach(function(n){ if (body.dataset.pcOwn) body.removeAttribute(n); }); delete body.dataset.pcOwn; return; }
    cvInit(); if (!cvEd) cvBarUpgrade(cvCur());
    var d = cvCur(), a = cvArr(), A = cvArea(), css = [], used = {}, seek = null, kids = [];
    if (!cvG && a.items.filter(function(i){ return i.type === 'p-bar' && !i.hide && cvBarFit(i, a); }).length && !cvDraft) cvStore();
    a.items.forEach(function(it, i){
      if (!T[it.type]) return;
      if (it.type === 'p-bar' && !it.hide) cvBarItems(it, a).forEach(function(q){ css = css.concat(cvRules(q, i, a, A)); });
      if (it.type === 'p-seek' && !it.hide) seek = it;
      css = css.concat(cvRules(it, i, a, A));
      if (it.hide) return;
      var def = T[it.type], o = Object.assign({}, it.o); delete o.tilt; delete o.minh; delete o.op; if (o.fgm !== 'own') delete o.fg;
      var plate = def.cv && it.type !== 'p-shape', cover = it.type === 'p-cover';
      if (plate && (cover || !(o.bx || o.bd || o.sh))) return;
      if (plate && def.btn && o.rad == null) o.rad = 'c';
      var s = styleOf(o), html = def.cv ? '' : itemHTML(it, null, { zone:'player' });
      if (!def.cv && !html) html = cvEd ? '<div class="pw-hidden-note">' + esc(def.name) + ' (shows only when there is something to show)</div>' : '';
      if (!def.cv && !html) return;
      if (cvInk(it.o) && it.o.fgm !== 'own') s.cls += ' pw-fg';
      var cls = 'pw-box pc-w pw-t-' + it.type + (def.cv ? ' pc-plate' + (it.type === 'p-shape' && it.o.tap ? ' pc-tap' : '') : ' pw-k-' + def.kind) + s.cls, k = cls + s.style + (cvEd ? '' : s.data) + html;
      var el = used[it.id] = cvLayer.querySelector('.pc-w[data-wid="' + it.id + '"]') || document.createElement('div');
      if (cvHTMLKey[it.id] !== k || !el.isConnected){
        el.innerHTML = ''; [].slice.call(el.attributes).forEach(function(x){ el.removeAttribute(x.name); });
        var t = document.createElement('template'); t.innerHTML = '<div class="' + cls + '" data-wid="' + it.id + '"' + s.style + (cvEd ? '' : s.data) + '>' + (def.cv ? '' : '<div class="pc-in">' + html + '</div>') + '</div>';
        var n = t.content.firstChild; if (el.isConnected) el.replaceWith(n); el = used[it.id] = n; cvHTMLKey[it.id] = k;
      }
      kids.push(el);
    });
    [].slice.call(cvLayer.children).forEach(function(x){ if (kids.indexOf(x) < 0){ delete cvHTMLKey[x.dataset.wid]; x.remove(); } });
    kids.forEach(function(x, i){ if (cvLayer.children[i] !== x) cvLayer.insertBefore(x, cvLayer.children[i] || null); });
    if (!a.items.some(function(i){ return i.type === 'p-cover' && !i.hide; }))   // no cover: a video still needs a place
      css.push(CV_B + '.pl-vlay #main > #viz-wrap{display:block!important;position:absolute!important;left:0!important;right:0!important;top:18%!important;width:auto!important;height:40%!important;margin:0!important;max-width:none!important;max-height:none!important;z-index:1!important}',
        CV_B + '.pl-vlay #main > #viz-wrap > #art-ring{inset:0!important;border:none!important;border-radius:12px!important}', CV_B + '.pl-vlay #main #video-wrap{z-index:1!important}');
    css.push(cvBgCSS(d.bg || {}));
    if (cvEd) css.push(CV_B + ' #main{scale:' + cvEd.k + '!important;translate:' + cvPx(cvEd.ox) + ' ' + cvPx(cvEd.oy) + '!important;transform-origin:0 0!important;border-radius:' + (22 / cvEd.k) + 'px!important;transition:none!important}');
    css = css.join('\n'); if (cvCSS.textContent !== css) cvCSS.textContent = css;
    // the seek bar's looks are the studio's own (pp-layout-studio.css), switched by the same attributes
    body.dataset.pcOwn = '1';
    [['data-lsa-wave', seek && seek.o.wave], ['data-lsa-seek', seek && seek.o.thick]].forEach(function(p){ if (p[1]){ if (body.getAttribute(p[0]) !== p[1]) body.setAttribute(p[0], p[1]); } else if (body.hasAttribute(p[0])) body.removeAttribute(p[0]); });
    cvTools();
    if (kids.length){ var K = kit(); if (K) K.observe(cvLayer); startTick(); liveUpdate(); cvFitAll(); }
    cvAfter(); cvUI();
  }
  var cvAfterT = 0;
  function cvAfter(){   // what measures the player looks again: the scrolling title, a video's place, the visualizer
    if (cvAfterT) return;
    cvAfterT = setTimeout(function(){
      cvAfterT = 0;
      ['np-title', 'np-artist'].forEach(function(id){ var x = document.getElementById(id); if (x && window.setupMarquee) window.setupMarquee(x); });
      if (window.PPVideoFit && PPVideoFit.place) PPVideoFit.place();
      cvFitAll();
    }, 120);
  }
  function cvBgCSS(g){
    var S = CV_B + ' #main > #pc-bg', c1 = okCol(g.c1) || '#1b1d2a', c2 = okCol(g.c2) || '#08090d', dim = (g.dim != null ? cvNum(g.dim, 0, 90, 40) : 40) / 100, bl = g.bl != null ? cvNum(g.bl, 0, 60, 40) : 40, css = [];
    var a = g.t === 'cover' ? 'background:var(--art-url, none) center/cover no-repeat, #0a0b0e;filter:blur(' + bl + 'px) saturate(1.4);inset:-' + (bl * 2) + 'px;' :
      g.t === 'tint' ? 'background:radial-gradient(110% 70% at 15% 5%, color-mix(in srgb, var(--art-c1, #2a2c34) 85%, transparent), transparent 65%), radial-gradient(120% 80% at 95% 105%, color-mix(in srgb, var(--art-c1, #2a2c34) 45%, var(--art-c2, #16171c)), transparent 75%), var(--art-c2, #16171c);' :
      g.t === 'solid' ? 'background:' + c1 + ';' : g.t === 'grad' ? 'background:linear-gradient(' + (g.ang != null ? cvNum(g.ang, 0, 360, 160) : 160) + 'deg, ' + c1 + ', ' + c2 + ');' :
      g.t === 'image' && okImg(g.img) ? 'background:url("' + g.img + '") center/cover no-repeat;' + (g.bl ? 'filter:blur(' + bl + 'px);inset:-' + (bl * 2) + 'px;' : '') : '';
    css.push(S + '{display:' + (a ? 'block' : 'none') + '}');
    if (a) css.push(S + ' > .pc-bg-a{' + a + '}', S + ' > .pc-bg-b{background:rgba(0,0,0,' + (/^(cover|image|tint)$/.test(g.t) ? dim : 0) + ')}');
    if (g.acc === 'cover') css.push(CV_B + ' :is(#main, #controls-col), ' + CV_B + ' > :is(#pl-back, #menu-btn, #immersive-btn, #pl-tb-own){--accent:var(--art-ink);--on-accent:var(--art-on-ink);--accent-dim:color-mix(in srgb, var(--art-ink) 45%, transparent);--accent-soft:color-mix(in srgb, var(--art-ink) 16%, transparent)}');
    if (g.light) css.push(CV_B + ' :is(#main, #controls-col), ' + CV_B + ' > :is(#pl-back, #menu-btn, #immersive-btn, #pl-tb-own){--text:#14151a;--text-dim:#4b4e58;color:#14151a}');
    return css.join('\n');
  }
  // A widget is drawn at its own size and zoomed until it fills its box without spilling: short ones grow with the box,
  // lists and cards only shrink (and scroll when there is still more).
  function cvFit(box, it){
    var el = box.firstElementChild; if (!el || !box.clientWidth) return;
    var cs = getComputedStyle(box), w = box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), h = box.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    var key = Math.round(w) + 'x' + Math.round(h) + ':' + el.textContent.length + ':' + (it.o.zf || ''); if (box._pcFit === key || w < 4 || h < 4) return; box._pcFit = key;
    var clip = function(){ return [].some.call(el.querySelectorAll('*'), function(x){ return x.scrollWidth > x.clientWidth && x.clientWidth && getComputedStyle(x).textOverflow === 'ellipsis'; }); };   // grown so far that words are cut off
    var ok = function(z){ el.style.zoom = z; if (it.free && z > 1 && clip()) return false; return el.scrollHeight * z <= h + 1 && el.scrollWidth * z <= w + 1.5; };
    var max = it.o.zf === 'off' ? 1 : CV_GROW[it.type] ? 5 : 1, lo = .45, hi = max;
    if (it.o.zf === 'off'){ el.style.zoom = ''; return; }
    if (ok(max)) return;
    for (var n = 0; n < 7; n++){ var mid = (lo + hi) / 2; if (ok(mid)) lo = mid; else hi = mid; }
    el.style.zoom = (it.free && lo > 1 ? Math.max(1, lo * .97) : lo).toFixed(3);
  }
  function cvFitAll(){ if (!cvLayer) return; var a = cvArr(); a.items.forEach(function(it){ if (T[it.type] && !T[it.type].cv){ var b = cvLayer.querySelector('.pc-w[data-wid="' + it.id + '"]'); if (b) cvFit(b, it); } }); }

  // ---------- the quick bar's buttons are this design's tools ----------
  var cvToolsKey = '';
  function cvToolIds(){ var d = cvCur(), out = [], add = function(a){ if (a) a.items.forEach(function(it){ if (it.type === 'p-tool' && !it.hide && out.indexOf(it.o.t) < 0) out.push(it.o.t); }); };
    add(d.up); add(d.side); add(cvDraft);
    if ([d.up, d.side, cvDraft].some(function(a){ return a && a.items.some(function(i){ return i.type === 'p-bar' && !i.hide; }); }) && cvQB()) cvQB().picked().forEach(function(t){ if (out.indexOf(t) < 0) out.push(t); });
    return out; }
  function cvTools(){ var k = cvOn() ? cvToolIds().join() : '-'; if (k === cvToolsKey) return; cvToolsKey = k; var Q = window.__ppQuickBar; if (Q && Q.refresh) Q.refresh(); }

  // ---------- a tap or a hold of your own on a control ----------
  var cvHoldT = 0, cvAte = 0, cvHX = 0, cvHY = 0;
  function cvItemAt(t){
    if (!cvOn() || cvEd || editing || !t.closest || !body.hasAttribute('data-pl-player') || body.classList.contains('immersive') || body.classList.contains('pl-video')) return null;
    if (t.closest('[id$="-dropdown"]')) return null;
    return cvArr().items.find(function(it){ var s = T[it.type] && T[it.type].cv && (it.o.tap || it.o.hold) && cvSel(it); return s && t.closest(s); }) || null;
  }
  window.addEventListener('click', function(e){
    if (Date.now() - cvAte < 900){ cvAte = 0; e.preventDefault(); e.stopImmediatePropagation(); return; }
    var it = cvItemAt(e.target); if (!it || !it.o.tap || CV_KEEP[it.type] || !ACTIONS[it.o.tap] || it.type === 'p-seek' || it.type === 'p-vol') return;
    e.preventDefault(); e.stopImmediatePropagation(); runAction(it.o.tap, { page:it.o.tpage });
  }, true);
  document.addEventListener('pointerdown', function(e){
    clearTimeout(cvHoldT); cvAte = 0; if (!e.isPrimary || (e.pointerType === 'mouse' && e.button)) return;
    var it = cvItemAt(e.target), run = null;
    if (it && it.o.hold && ACTIONS[it.o.hold] && it.type !== 'p-seek' && it.type !== 'p-vol') run = function(){ runAction(it.o.hold, { page:it.o.hpage }); };
    // holding an empty spot of the player opens the editor: a way back in that no design can lose
    else if (cvOn() && !cvEd && !editing && (e.target === cvMain || (e.target.closest && e.target.closest('#pc-bg')))) run = function(){ cvEdit(); };
    if (!run) return;
    cvHX = e.clientX; cvHY = e.clientY;
    cvHoldT = setTimeout(function(){ cvAte = Date.now(); try { if (navigator.vibrate) navigator.vibrate(12); } catch(x){} run(); }, PPTouch.HOLD_MS);
  }, true);
  document.addEventListener('pointermove', function(e){ if (cvHoldT && PPTouch.moved(cvHX, cvHY, e.clientX, e.clientY)) clearTimeout(cvHoldT); }, true);
  ['pointerup', 'pointercancel'].forEach(function(n){ document.addEventListener(n, function(){ clearTimeout(cvHoldT); }, true); });

  // ======================= the editor =======================
  // The player is shown a little smaller, with a bar above (or beside, sideways) for the whole design and one below for
  // what is picked. #pc-ui covers the screen, so nothing under it reacts; what a finger hits is worked out from the places.
  var cvEd = null, cvUIEl = null, cvG = null, cvPts = {}, cvGuides = [];
  var CV_PREF = 'ppCanvasEd', cvPref = (function(){ try { return Object.assign({ snap:true, grid:false, even:false, step:1 }, JSON.parse(localStorage.getItem(CV_PREF))); } catch(e){ return { snap:true, grid:false, even:false, step:1 }; } })();
  function cvPrefSave(){ try { localStorage.setItem(CV_PREF, JSON.stringify(cvPref)); } catch(e){} }
  function cvStage(){
    var W0 = innerWidth, H0 = innerHeight, A = cvArea(), side = cvSide(), o = side ? { l:A.l + 66, r:66 + 8, t:6, b:6 } : { l:10, r:10, t:A.t + 62, b:86 + Math.max(0, H0 - A.h - A.t) };
    if (cvEd && cvEd.room){ if (side) o.r = 348; else o.b = Math.min(H0 * .45, 400) + 8; }
    else if (cvEd && cvEd.pos){ if (side) o.r += 194; else o.b += 118; }   // the Position panel never covers the player
    var k = Math.min((W0 - o.l - o.r) / W0, (H0 - o.t - o.b) / H0);
    return { k:k, ox:o.l + (W0 - o.l - o.r - W0 * k) / 2, oy:o.t + (H0 - o.t - o.b - H0 * k) / 2 };
  }
  function cvEdit(){
    if (cvEd) return;
    var K = kit(); if (!K || !K.hasTrack()){ toast('Play something first, then edit the player.'); return; }
    if (editing) stopEdit();
    closePage(); K.openPlayer();
    if (body.classList.contains('immersive')) click('immersive-btn');
    if (window.PPCustomize) window.PPCustomize.close();
    cvInit(); cvUndoS = []; cvRedoS = [];
    editing = 'canvas'; edZone = 'canvas'; body.classList.add('pw-editing', 'pc-edit'); edBar.hidden = true;
    cvEd = Object.assign({ sel:[], multi:false }, cvStage()); cvOpenDraft();
    if (!cvUIEl) cvBuildUI();
    cvUIEl.hidden = false; cvRender(); window.dispatchEvent(new Event('pcedit')); cvStill();
  }
  // On the phone a video is drawn by Android under the page, and shows through a hole in it. A hole that is moved about
  // is always a moment behind its video: the picture was black, and flashed. So while you edit the page stays solid, and
  // the video in it is a copy of what the phone is showing, taken a few times a second (not while a finger moves things).
  function cvStill(){
    var N = window.PPNative, wrap = document.getElementById('video-wrap'), c = document.getElementById('pc-still');
    if (!cvEd || !wrap || c) return;
    c = document.createElement('canvas'); c.id = 'pc-still'; wrap.insertBefore(c, wrap.firstChild);
    var again = function(ms){ setTimeout(next, ms); };
    var next = function(){
      if (!cvEd){ setTimeout(function(){ if (cvEd) next(); else c.remove(); }, 700); return; }   // it covers the hole until the video is back in its place
      if (!(N && N.videoActive && N.videoActive() && N.snapshot)){ c.width = 0; again(500); return; }
      if (cvG || document.hidden){ again(150); return; }
      N.snapshot({ w:640 }).then(createImageBitmap).then(function(b){ if (c.width !== b.width || c.height !== b.height){ c.width = b.width; c.height = b.height; } c.getContext('2d').drawImage(b, 0, 0); b.close(); again(200); }, function(){ again(600); });
    };
    next();
  }
  // What is edited: this way up, in this screen's own pixels. It goes into the design with the first change.
  function cvOpenDraft(){ cvDraft = null; var A = cvArea(); cvDraft = cvRebase({ rw:cvArr().rw, rh:cvArr().rh, items:clone(cvArr().items) }, A.w, A.h); }
  function cvLeave(){
    if (!cvEd) return; closeSheet(); cvEd = null; cvDraft = null; cvG = null; cvPts = {};
    editing = null; edZone = null; body.classList.remove('pw-editing', 'pc-edit'); if (cvUIEl) cvUIEl.hidden = true;
    cvSeenC = {}; [].forEach.call(cvLayer ? cvLayer.children : [], function(b){ b._pcFit = ''; });
    cvRender(); window.dispatchEvent(new Event('pcedit'));
  }
  function cvStop(){ var n = cvUndoS.length; cvLeave(); if (n) toast('“' + cvCur().name + '” saved.'); window.dispatchEvent(new CustomEvent('ppcanvas')); window.dispatchEvent(new Event('ppeditend')); }
  window.addEventListener('resize', function(){
    if (cvEd){ var A = cvArea(); if (cvDraft && (Math.abs(cvDraft.rw - A.w) > 1 || Math.abs(cvDraft.rh - A.h) > 1)){
      // a keyboard only shortens the screen: wait until it is gone. A turned phone opens the other arrangement.
      if (Math.abs(cvDraft.rw - A.w) < 2 && document.activeElement && /INPUT|TEXTAREA/.test(document.activeElement.tagName)) return;
      closeSheet(); cvEd.sel = []; cvOpenDraft(); }
      Object.assign(cvEd, cvStage()); }
    if (cvOn()) cvRender();
  });

  // undo and redo: whole designs, as text. The hooks in remember(), save() and undo() (pp-widgets.js) lead here.
  function cvSnap(){ var d = cvCur(); return JSON.stringify({ id:d.id, bg:d.bg, up:d.up, side:d.side, draft:cvDraft }); }
  function cvRemember(){ cvUndoS.push(cvSnap()); if (cvUndoS.length > 60) cvUndoS.shift(); cvRedoS = []; }
  function cvCommit(){ var d = cvCur(); if (cvDraft){ d[cvSide() ? 'side' : 'up'] = clone(cvDraft); } cvStore(); }
  function cvBack(from, to){
    if (!from.length){ toast(from === cvUndoS ? 'Nothing to undo.' : 'Nothing to redo.'); return; }
    to.push(cvSnap()); var u = JSON.parse(from.pop()), d = cvCur();
    if (u.id !== d.id) return;
    d.bg = u.bg; d.up = u.up; d.side = u.side; cvDraft = u.draft; cvStore();
    var A = cvArea(); if (!cvDraft || Math.abs(cvDraft.rw - A.w) > 1) cvOpenDraft();
    cvEd.sel = cvEd.sel.filter(function(id){ return cvFind(id); }); cvRender(); if (editSheet._id === 'bg' && !sheet.hidden) cvBgSheet(); else cvFollow(true);
  }
  function cvChange(fn){ cvRemember(); fn(); cvCommit(); cvRender(); }
  function cvFind(id){ return cvDraft && cvDraft.items.find(function(i){ return i.id === id; }) || null; }
  function cvPicked(){ return cvEd.sel.map(cvFind).filter(Boolean); }
  function cvMates(it){ return it.group ? cvDraft.items.filter(function(x){ return x.group === it.group; }) : [it]; }
  function cvPick(it, add){
    var ids = it ? cvMates(it).map(function(x){ return x.id; }) : [];
    if (add){ var have = it && cvEd.sel.indexOf(it.id) >= 0; cvEd.sel = have ? cvEd.sel.filter(function(x){ return ids.indexOf(x) < 0; }) : cvEd.sel.concat(ids); }
    else cvEd.sel = ids;
    cvUI(); cvFollow();
  }
  function cvDel(ids){
    var keep = ids.filter(function(id){ var i = cvFind(id); return i && CV_KEEP[i.type]; }), go = ids.filter(function(id){ return keep.indexOf(id) < 0; });
    if (keep.length) toast((keep.length > 1 ? 'Play / pause and the menu always stay.' : cvName(cvFind(keep[0])) + ' always stays.') + ' Move it anywhere, or make it smaller.');
    if (!go.length) return;
    cvChange(function(){ cvDraft.items = cvDraft.items.filter(function(i){ return go.indexOf(i.id) < 0; }); cvEd.sel = keep; });
    if (go.length > 1) toast(go.length + ' items removed. Undo brings them back.');
  }
  function cvDup(ids){
    var src = ids.map(cvFind).filter(function(i){ return i && !cvOnce(i); });
    if (!src.length){ toast('The player has one of each of its own controls. Widgets, shapes and pictures can be copied.'); return; }
    var g = src.length > 1 && src[0].group ? uid() : null, made = [];
    cvChange(function(){ src.forEach(function(i){ var c = clone(i); c.id = uid(); c.x += 14; c.y += 14; if (g) c.group = g; else delete c.group; if (c.kids) c.kids.forEach(function(k){ k.id = uid(); }); cvDraft.items.push(c); made.push(c.id); }); cvEd.sel = made; });
  }
  function cvLayerMove(ids, dir){   // dir: 1 one forward, -1 one back, 9 / -9 all the way
    cvChange(function(){
      var a = cvDraft.items, me = a.filter(function(i){ return ids.indexOf(i.id) >= 0; }), rest = a.filter(function(i){ return ids.indexOf(i.id) < 0; });
      var at = dir > 0 ? a.indexOf(me[me.length - 1]) - me.length + 1 : a.indexOf(me[0]);
      at = dir === 9 ? rest.length : dir === -9 ? 0 : Math.max(0, Math.min(rest.length, at + dir));
      cvDraft.items = rest.slice(0, at).concat(me, rest.slice(at));
    });
  }
  // ---------- lining up ----------
  // Everything here goes by what you see (cvEven): the icon of a button and not the invisible room round it. A line of text
  // counts with its whole room across, as its words change with every song.
  function cvEven(it){ var b = cvSeen(it); if (cvHug(it) === 't') return { x:it.x, y:b.y, w:it.w, h:b.h, r:b.r }; return b.r ? cvBounds([b]) : b; }
  function cvMid(b){ return { x:b.x + b.w / 2, y:b.y + b.h / 2 }; }
  // with: 'screen', 'each' (each other) or 'first' (the one picked first, which stays where it is)
  function cvAlign(k, w){
    var l = cvPicked().filter(function(i){ return !i.lock; }); if (!l.length) return;
    w = l.length < 2 ? 'screen' : w || 'each';
    var bx = {}; l.forEach(function(i){ bx[i.id] = cvEven(i); });
    var B = w === 'screen' ? { x:0, y:0, w:cvDraft.rw, h:cvDraft.rh } : w === 'first' ? bx[l[0].id] : cvBounds(l.map(function(i){ return bx[i.id]; })), m = w === 'screen' ? 16 : 0;
    // grouped things move as one when lined up with the screen
    var one = w === 'screen' && l.length > 1 && l.every(function(i){ return i.group && i.group === l[0].group; }), U = one && cvBounds(l.map(function(i){ return bx[i.id]; }));
    cvChange(function(){
      if (k === 'dx' || k === 'dy'){ cvSpread(l, bx, k === 'dx', w === 'screen'); return; }
      if (k === 'sw' || k === 'sh'){
        var f = bx[l[0].id]; l.slice(1).forEach(function(i){ var b = bx[i.id], z = k === 'sw' ? f.w / b.w : f.h / b.h, hug = cvHug(i); if (!isFinite(z) || z <= 0) return;
          cvScale(i, k === 'sw' || hug || T[i.type].ar ? z : 1, k === 'sh' || hug || T[i.type].ar ? z : 1); });
        return;
      }
      if (k === 'flip'){ l.forEach(function(i){ i.x = cvDraft.rw - i.x - i.w; if (i.r) cvSetR(i, -i.r); }); return; }
      l.forEach(function(i){
        var b = one ? U : bx[i.id]; if (w === 'first' && i === l[0]) return;
        if (k === 'l') i.x += B.x + m - b.x; if (k === 'c') i.x += B.x + B.w / 2 - b.x - b.w / 2; if (k === 'r') i.x += B.x + B.w - m - b.x - b.w;
        if (k === 't') i.y += B.y + m - b.y; if (k === 'm') i.y += B.y + B.h / 2 - b.y - b.h / 2; if (k === 'b') i.y += B.y + B.h - m - b.y - b.h;
      });
    });
  }
  function cvScale(i, zx, zy){ var w = Math.max(10, i.w * zx), h = Math.max(8, i.h * zy); i.x += (i.w - w) / 2; i.y += (i.h - h) / 2; i.w = w; i.h = h; }
  // the same space between all of them; over the whole screen, the same space at both ends too
  function cvSpread(l, bx, across, screen){
    var P = across ? ['x', 'w'] : ['y', 'h'], a = P[0], z = P[1], full = across ? cvDraft.rw : cvDraft.rh;
    var o = l.slice().sort(function(p, q){ return cvMid(bx[p.id])[a] - cvMid(bx[q.id])[a]; }), sum = o.reduce(function(n, i){ return n + bx[i.id][z]; }, 0), B = cvBounds(o.map(function(i){ return bx[i.id]; }));
    if (!screen && o.length < 3) return;
    var gap = screen ? (full - sum) / (o.length + 1) : (B[z] - sum) / (o.length - 1), at = screen ? gap : B[a];
    o.forEach(function(i){ i[a] += at - bx[i.id][a]; at += bx[i.id][z] + gap; });
  }
  // Tidy up: nothing is rearranged, it only takes out the unevenness. Things that stand side by side get the same middle
  // line, near-equal buttons the same size, near-equal gaps the same gap, and a row that is nearly centered is centered.
  // What lies on something bigger (a title on the cover, buttons on a card) moves along with it.
  function cvTidy(){
    var pick = cvPicked(), src = (pick.length > 1 ? pick : cvDraft.items).filter(function(i){ return !i.lock && !i.hide && !i.r && T[i.type]; }), rw = cvDraft.rw, rh = cvDraft.rh, was = JSON.stringify(cvDraft.items);
    var bx = {}, kids = {}, own = {}; src.forEach(function(i){ bx[i.id] = cvEven(i); });
    src = src.filter(function(i){ var b = bx[i.id]; return !(b.w * b.h > rw * rh * .6); });   // a backdrop stays
    src.forEach(function(p){ var P = bx[p.id]; src.forEach(function(i){ var b = bx[i.id], c = cvMid(b); if (i === p || own[i.id] || own[p.id] || b.w * b.h > P.w * P.h * .7) return;
      if (c.x > P.x && c.x < P.x + P.w && c.y > P.y && c.y < P.y + P.h){ own[i.id] = p.id; (kids[p.id] = kids[p.id] || []).push(i); } }); });
    var top = src.filter(function(i){ return !own[i.id]; }), med = function(a){ a = a.slice().sort(function(x, y){ return x - y; }); return a[a.length >> 1]; };
    var move = function(i, dx, dy){ i.x += dx; i.y += dy; bx[i.id].x += dx; bx[i.id].y += dy; (kids[i.id] || []).forEach(function(q){ move(q, dx, dy); }); };
    var rowsOf = function(l){ var rows = []; l.slice().sort(function(a, b){ return cvMid(bx[a.id]).y - cvMid(bx[b.id]).y; }).forEach(function(i){
      var b = bx[i.id], y = cvMid(b).y, r = rows.find(function(r){ return Math.abs(r.y - y) < .4 * Math.min(b.h, r.h) + 4 && r.l.every(function(q){ var B = bx[q.id]; return b.x + b.w <= B.x + 4 || B.x + B.w <= b.x + 4; }); });
      if (r){ r.l.push(i); r.y = r.l.reduce(function(n, q){ return n + cvMid(bx[q.id]).y; }, 0) / r.l.length; r.h = Math.min(r.h, b.h); } else rows.push({ l:[i], y:y, h:b.h }); }); return rows; };
    var even = function(l, box){   // one lot of things inside a box: the screen, or what they lie on
      var rows = rowsOf(l);
      rows.forEach(function(r){
        r.l.sort(function(a, b){ return bx[a.id].x - bx[b.id].x; });
        // buttons that are almost the same size become the same size (a bigger play button stays bigger)
        var bt = r.l.filter(function(i){ return cvHug(i) === 'b' && i.type !== 'p-cc' && i.type !== 'p-vtools'; });
        if (bt.length > 1){ var m = med(bt.map(function(i){ return i.h; })); bt.forEach(function(i){ var h0 = i.h, x0 = i.x, y0 = i.y; if (Math.abs(i.h / m - 1) < .22 && Math.abs(i.h - m) > .01){ cvScale(i, m / i.h, m / i.h); var o = bx[i.id], z = m / h0; bx[i.id] = { x:i.x + (o.x - x0) * z, y:i.y + (o.y - y0) * z, w:o.w * z, h:o.h * z, r:0 }; } }); }
        r.l.forEach(function(i){ move(i, 0, r.y - cvMid(bx[i.id]).y); });
        var gaps = r.l.slice(1).map(function(i, k){ return bx[i.id].x - bx[r.l[k].id].x - bx[r.l[k].id].w; });
        if (gaps.length > 1 && Math.max.apply(0, gaps) - Math.min.apply(0, gaps) < Math.max(26, med(gaps) * .9)){
          var g = gaps.reduce(function(a, b){ return a + b; }, 0) / gaps.length, at = bx[r.l[0].id].x;
          // a middle button that is centered stays the middle: the two halves mirror each other
          r.l.forEach(function(i){ move(i, at - bx[i.id].x, 0); at += bx[i.id].w + g; });
        }
        var B = cvBounds(r.l.map(function(i){ return bx[i.id]; })); r.ax = cvMid(B).x; r.hw = B.w / 2;
      });
      // one middle line for everything that nearly has the same one: the box's own, or that of the widest row of a column
      var mid = box.x + box.w / 2, lines = []; rows.slice().sort(function(a, b){ return b.hw - a.hw; }).forEach(function(r){
        var tol = Math.max(9, Math.min(20, box.w * .05)), ax = Math.abs(r.ax - mid) < tol ? mid : lines.find(function(v){ return Math.abs(v - r.ax) < tol; });
        if (ax == null){ lines.push(r.ax); ax = r.ax; } if (ax !== r.ax) r.l.forEach(function(i){ move(i, ax - r.ax, 0); }); r.ax = ax; });
      // rows round the same middle line that are almost as wide become as wide
      var by = rows.slice().sort(function(a, b){ return a.ax - b.ax || a.hw - b.hw; });
      for (var a = 0; a < by.length;){ var n = a; while (n < by.length && Math.abs(by[n].ax - by[a].ax) < .01 && by[n].hw - by[a].hw < 12) n++;
        var hw = by.slice(a, n).reduce(function(t, r){ return t + r.hw; }, 0) / (n - a);
        by.slice(a, n).forEach(function(r){ var d = hw - r.hw, F = r.l[0], Z = r.l[r.l.length - 1]; if (Math.abs(d) < .05) return;
          if (r.l.length === 1){ if (!T[F.type].ar && !/^[bv]$/.test(cvHug(F))){ F.x -= d; F.w += 2 * d; bx[F.id].x -= d; bx[F.id].w += 2 * d; } return; }
          var x0 = cvMid(bx[F.id]).x, x1 = cvMid(bx[Z.id]).x; if (x1 - x0 < 1) return;
          r.l.forEach(function(i){ var c = cvMid(bx[i.id]).x; move(i, x0 - d + (c - x0) / (x1 - x0) * (x1 - x0 + 2 * d) - c, 0); }); });
        a = n; }
    };
    cvRemember();
    // one thing put right can bring the next within reach, so it goes on until nothing moves
    for (var turn = 0, last = ''; turn < 8; turn++){
      even(top, { x:0, y:0, w:rw, h:rh }); Object.keys(kids).forEach(function(id){ even(kids[id], bx[id]); });
      var now = JSON.stringify(cvDraft.items.map(cvRnd)); if (now === last) break; last = now;
    }
    var old = {}; JSON.parse(was).forEach(function(i){ old[i.id] = i; });
    if (cvDraft.items.every(function(i){ var o = old[i.id]; return ['x', 'y', 'w', 'h'].every(function(k){ return Math.abs(i[k] - o[k]) < 1.500; }); })){ cvUndoS.pop(); cvDraft.items = JSON.parse(was); toast('It is even already.'); cvRender(); return; }
    cvCommit(); cvRender(); toast('Tidied up. Undo puts it back.');
  }
  function cvRnd(i){ return [i.id, Math.round(i.x), Math.round(i.y), Math.round(i.w), Math.round(i.h)]; }
  function cvRot(x, y, deg){ var a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return [x * c - y * s, x * s + y * c]; }
  function cvBounds(l){   // the upright box round some items, turned ones included
    var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    l.forEach(function(i){ var cx = i.x + i.w / 2, cy = i.y + i.h / 2; [[-1,-1],[1,-1],[1,1],[-1,1]].forEach(function(q){ var p = cvRot(q[0] * i.w / 2, q[1] * i.h / 2, i.r || 0); x0 = Math.min(x0, cx + p[0]); x1 = Math.max(x1, cx + p[0]); y0 = Math.min(y0, cy + p[1]); y1 = Math.max(y1, cy + p[1]); }); });
    return { x:x0, y:y0, w:x1 - x0, h:y1 - y0, r:0 };
  }
  // What you see of an item, which can be smaller than the room it has: a video inside a square cover, the icon of a
  // button, a short title. The outline goes round that. An item with a look of its own (a card, an edge) fills its room.
  function cvRaw(it){ return { x:it.x, y:it.y, w:it.w, h:it.h, r:it.r || 0 }; }
  function cvHug(it){   // 'v' the video, 'b' a button or a row of them, 't' a line of text, '' the whole room
    var d = T[it.type], o = it.o; if (it.type === 'p-cover') return body.classList.contains('pl-vlay') && window.PPVideoFit && PPVideoFit.picAny() ? 'v' : '';
    return o.bx || o.bd || o.sh ? '' : d.btn || /^p-(vtools|cc)$/.test(it.type) ? 'b' : d.txt ? 't' : '';
  }
  var cvSeenC = {};
  function cvSeen(it){
    var h = cvHug(it), R = cvRaw(it); if (!h) return R;
    if (h === 'v'){ var p = PPVideoFit.picAny(), A = cvArea(); return { x:p.x - A.l, y:p.y - A.t, w:p.w, h:p.h, r:0 }; }
    var e = document.querySelector((T[it.type].fix ? '' : '#main ') + cvSel(it) + (it.type === 'p-tool' ? '.pill-btn, #main ' + cvSel(it) + ' > .pill-btn' : '')); if (!e || !e.getClientRects().length) return R;
    var key = [it.w, it.h, JSON.stringify(it.o), e.textContent, cvEd.k].join('|'), c = cvSeenC[it.id];
    if (!c || c.key !== key){
      if (it.r) e.style.setProperty('rotate', 'none', 'important');   // measured straight, turned again at once
      var b = e.getBoundingClientRect(), x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, add = function(q){ if (q.width < 1 || q.height < 1) return; x0 = Math.min(x0, q.left); y0 = Math.min(y0, q.top); x1 = Math.max(x1, q.right); y1 = Math.max(y1, q.bottom); };
      e.querySelectorAll(it.type === 'p-cc' ? 'button' : 'svg').forEach(function(v){ add(v.getBoundingClientRect()); });
      if (it.type !== 'p-vtools'){ var tw = document.createTreeWalker(e, 4), n, rg = document.createRange(); while ((n = tw.nextNode())) if (n.data.trim()){ rg.selectNodeContents(n); [].forEach.call(rg.getClientRects(), add); } }
      if (it.r) e.style.removeProperty('rotate');
      x0 = Math.max(x0, b.left); y0 = Math.max(y0, b.top); x1 = Math.min(x1, b.right); y1 = Math.min(y1, b.bottom);
      c = cvSeenC[it.id] = { key:key, f:x1 > x0 && y1 > y0 ? [(x0 - b.left) / b.width, (y0 - b.top) / b.height, (x1 - x0) / b.width, (y1 - y0) / b.height] : [0, 0, 1, 1] };
    }
    var f = c.f, w = f[2] * it.w, hh = f[3] * it.h, m = cvRot((f[0] + f[2] / 2 - .5) * it.w, (f[1] + f[3] / 2 - .5) * it.h, it.r || 0);
    return { x:it.x + it.w / 2 + m[0] - w / 2, y:it.y + it.h / 2 + m[1] - hh / 2, w:w, h:hh, r:it.r || 0 };
  }
  function cvSelBox(){ var l = cvPicked(); return !l.length ? null : l.length === 1 ? cvSeen(l[0]) : cvBounds(l.map(cvSeen)); }
  function cvTo(e){ var A = cvArea(); return { x:(e.clientX - cvEd.ox) / cvEd.k - A.l, y:(e.clientY - cvEd.oy) / cvEd.k - A.t }; }
  function cvHit(p, all){   // what is under the finger, front first; small things get some room round them
    var out = [], a = cvDraft.items;
    for (var i = a.length - 1; i >= 0; i--){
      var it = a[i]; if (it.lock || it.hide || !T[it.type]) continue;
      var q = cvRot(p.x - it.x - it.w / 2, p.y - it.y - it.h / 2, -(it.r || 0)), ex = Math.max(0, (30 - it.w) / 2), ey = Math.max(0, (30 - it.h) / 2);
      if (Math.abs(q[0]) <= it.w / 2 + ex && Math.abs(q[1]) <= it.h / 2 + ey) out.push(it);
    }
    return all ? out : out[0] || null;
  }

  // ---------- its bars, the frame round what is picked, and the sheets ----------
  function cvBuildUI(){
    cvUIEl = document.createElement('div'); cvUIEl.id = 'pc-ui'; cvUIEl.hidden = true;
    cvUIEl.innerHTML = '<div id="pc-ov" aria-label="Your player. Drag things to move them."></div><div id="pc-marks" aria-hidden="true"></div>' +
      '<div class="pc-bar pc-top"><button type="button" class="pc-done" data-pc="done">Done</button><button type="button" class="pc-name" data-pc="designs"><b></b><small></small></button>' +
      '<button type="button" data-pc="undo" aria-label="Undo">' + svg('undo') + '</button><button type="button" data-pc="redo" aria-label="Redo">' + svg('redo') + '</button>' +
      '<button type="button" data-pc="layers" aria-label="Layers">' + svg('layers') + '</button></div><div class="pc-bar pc-bot"></div><div class="pc-pos" hidden></div>';
    body.appendChild(cvUIEl);
    cvUIEl.addEventListener('click', function(e){ var b = e.target.closest('[data-pc]'); if (b) cvDo(b.dataset.pc); });
    cvPosWire();
    var ov = cvUIEl.querySelector('#pc-ov');
    ov.addEventListener('pointerdown', cvDown); ov.addEventListener('pointermove', cvMove); ov.addEventListener('pointerup', cvUp); ov.addEventListener('pointercancel', cvUp);
    ['touchstart', 'touchmove', 'touchend', 'contextmenu'].forEach(function(n){ cvUIEl.addEventListener(n, function(e){ e.stopPropagation(); if (n === 'contextmenu') e.preventDefault(); }, { passive:n !== 'contextmenu' }); });
  }
  function cvBtn(k, icon, label, cls){ return '<button type="button" data-pc="' + k + '"' + (cls ? ' class="' + cls + '"' : '') + '>' + svg(icon) + '<span>' + label + '</span></button>'; }
  function cvUI(){
    if (!cvEd || !cvUIEl) return;
    var l = cvPicked(), one = l.length === 1 && l[0], bot = cvUIEl.querySelector('.pc-bot'), h, d = cvCur();
    if (!l.length) h = cvBtn('add', 'plus', 'Add', 'pc-main') + cvBtn('tidy', 'tidy', 'Tidy up') + cvBtn('even', 'mirror', 'Both sides alike', cvPref.even ? 'on' : '') + cvBtn('bg', 'image', 'Background') + cvBtn('designs', 'grid', 'Designs') + cvBtn('multi', 'check', 'Pick several', cvEd.multi ? 'on' : '') +
      cvBtn('snap', 'moveto', 'Snap', cvPref.snap ? 'on' : '') + cvBtn('grid', 'tabs', 'Grid', cvPref.grid ? 'on' : '');
    else h = (one ? cvBtn('style', 'palette', 'Style', 'pc-main') : '') + cvBtn('align', 'align', 'Position', (one ? '' : 'pc-main') + (cvEd.pos ? ' on' : '')) + (l.length > 1 ? cvBtn('tidy', 'tidy', 'Tidy up') : '') + cvBtn('multi', 'check', 'Pick several', cvEd.multi ? 'on' : '') + (l.length > 1 ? cvBtn('group', 'group', l.every(function(i){ return i.group && i.group === l[0].group; }) ? 'Ungroup' : 'Group') : '') +
      cvBtn('fwd', 'up', 'Forward') + cvBtn('bck', 'down', 'Back') + (one && !cvOnce(one) ? cvBtn('dup', 'copy', 'Copy') : '') + cvBtn('lock', 'lock', 'Lock') +
      (one && CV_KEEP[one.type] ? '' : cvBtn('del', 'trash', 'Remove', 'pc-danger')) + cvBtn('add', 'plus', 'Add');
    if (bot._h !== h){ var sx = bot.scrollLeft; bot.innerHTML = bot._h = h; bot.scrollLeft = sx; }
    var nm = cvUIEl.querySelector('.pc-name'); nm.firstChild.textContent = l.length ? (one ? cvName(one) : l.length + ' picked') : d.name;
    nm.lastChild.textContent = l.length ? 'in ' + d.name : cvSide() ? 'Sideways' + (d.side ? '' : ', automatic') : 'Upright';
    cvUIEl.querySelector('[data-pc="undo"]').disabled = !cvUndoS.length; cvUIEl.querySelector('[data-pc="redo"]').disabled = !cvRedoS.length;
    cvPosUI(); cvMarks();
  }
  function cvMarks(){
    var m = cvUIEl.querySelector('#pc-marks'), A = cvArea(), k = cvEd.k, h = '', B = cvSelBox(), l = cvPicked();
    var at = function(b, pad){ pad = pad || 0; return 'left:' + (cvEd.ox + (b.x + A.l) * k - pad) + 'px;top:' + (cvEd.oy + (b.y + A.t) * k - pad) + 'px;width:' + (b.w * k + 2 * pad) + 'px;height:' + (b.h * k + 2 * pad) + 'px;' + (b.r ? 'rotate:' + b.r + 'deg;' : ''); };
    if (cvPref.grid) h += '<i class="pc-grid" style="' + at({ x:0, y:0, w:cvDraft.rw, h:cvDraft.rh }) + 'background-size:' + 16 * k + 'px ' + 16 * k + 'px"></i>';
    // controls that are not showing right now (no artist, no file details, video buttons on a song) still get a name to grab
    cvDraft.items.forEach(function(i){ var d = T[i.type]; if (!d || i.hide) return; var s = cvSel(i), e = s && document.querySelector((d.fix ? '' : '#main ') + s);
      var gone = s && (!e || !e.getClientRects().length || (/^p-(title|artist|format)$/.test(i.type) && !e.textContent.replace(/[-\s]/g, '')) || (i.type === 'p-cc' && ![].some.call(e.children, function(c){ return c.getClientRects().length; })));
      if (gone || (i.type === 'p-bar' && !cvBarList(cvDraft).length) || (i.type === 'p-shape' && !i.o.bx && !i.o.bd && !i.o.sh)) h += '<i class="pc-ghost" style="' + at(i) + '"><span>' + esc(cvName(i)) + '</span></i>'; });
    if (l.length > 1) l.forEach(function(i){ h += '<i class="pc-one" style="' + at(cvSeen(i)) + '"></i>'; });
    var hug = l.length === 1 ? cvHug(l[0]) : '';
    // a line of text also shows the room it has (a long title scrolls in it), with the handles that change that room
    if (hug === 't') h += '<div class="pc-room" style="' + at(cvRaw(l[0]), 3) + '">' + (l[0].lock ? '' : '<b class="pc-sx" data-h="1,0"></b><b class="pc-sx" data-h="-1,0"></b>') + '</div>';
    if (B){
      var small = B.w * k < 54 || B.h * k < 54, free = !l.some(function(i){ return i.lock; });
      h += '<div class="pc-sel' + (free ? '' : ' pc-locked') + '" style="' + at(B, 3) + '">' + (free ? '<b class="pc-rot">' + svg('redo') + '</b>' + (small ? '<b data-h="1,1"></b>' : ['-1,-1', '1,-1', '-1,1', '1,1'].map(function(x){ return '<b data-h="' + x + '"></b>'; }).join('')) +
        (l.length === 1 && !hug ? (B.h * k > 26 || small ? '<b class="pc-sx" data-h="1,0"></b>' + (small ? '' : '<b class="pc-sx" data-h="-1,0"></b>') : '<b class="pc-sx" data-h="1,0"></b><b class="pc-sx" data-h="-1,0"></b>') + (small ? '' : '<b class="pc-sy" data-h="0,1"></b><b class="pc-sy" data-h="0,-1"></b>') : '') : '') + '</div>';
    }
    cvGuides.forEach(function(g){ h += g[0] === 'x' ? '<u style="left:' + (cvEd.ox + (g[1] + A.l) * k) + 'px;top:' + cvEd.oy + 'px;height:' + innerHeight * k + 'px;width:1px"></u>' : '<u style="top:' + (cvEd.oy + (g[1] + A.t) * k) + 'px;left:' + cvEd.ox + 'px;width:' + innerWidth * k + 'px;height:1px"></u>'; });
    if (cvG && cvG.pair) h += '<i class="pc-one" style="' + at(cvSeen(cvG.pair.it)) + '"></i>';
    if (cvG && cvG.moved) (cvG.gaps || []).forEach(function(g){ var x = g.a === 'x', p = x ? cvEd.ox + (g.from + A.l) * k : cvEd.ox + (g.o + A.l) * k, y = x ? cvEd.oy + (g.o + A.t) * k : cvEd.oy + (g.from + A.t) * k; h += '<s class="pc-gap' + (x ? '' : ' v') + (g.eq ? ' eq' : '') + '" style="left:' + p + 'px;top:' + y + 'px;' + (x ? 'width:' : 'height:') + g.n * k + 'px">' + (g.n * k > 15 ? '<span>' + Math.round(g.n) + '</span>' : '') + '</s>'; });
    if (cvG && cvG.say) h += '<em style="left:' + (cvEd.ox + innerWidth * k / 2) + 'px;top:' + (cvEd.oy + 8) + 'px">' + cvG.say + '</em>';
    m.innerHTML = h;
  }

  // ---------- fingers: move, resize, turn, pinch ----------
  function cvHandleAt(e){   // a handle near the finger: turning first, then corners, then sides
    var best = null, bd = 22; if (!cvEd.sel.length) return null;
    cvUIEl.querySelectorAll('.pc-sel > b, .pc-room > b').forEach(function(b){ var r = b.getBoundingClientRect(), q = Math.hypot(e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2) + (b.classList.contains('pc-sx') || b.classList.contains('pc-sy') ? 5 : 0); if (q < bd){ bd = q; best = b; } });
    if (!best) return null;
    // a small item is all handles: its middle still moves it
    var s = cvUIEl.querySelector('.pc-sel').getBoundingClientRect(); if (Math.hypot(e.clientX - s.left - s.width / 2, e.clientY - s.top - s.height / 2) < Math.min(14, Math.min(s.width, s.height) / 2.4)) return null;
    return best.classList.contains('pc-rot') ? 'rot' : best.dataset.h;
  }
  function cvStart(mode, e){
    cvG = { mode:mode, x0:e.clientX, y0:e.clientY, was:cvSnap(), box:cvSelBox(), items:cvPicked().filter(function(i){ return !i.lock; }).map(function(i){ return { it:i, x:i.x, y:i.y, w:i.w, h:i.h, r:i.r || 0 }; }), moved:false };
    if (mode === 'pinch') cvG.fing = cvFing();
    cvG.lines = cvLines();
    var one = cvG.items.length === 1 && cvPicked().length === 1 && cvG.items[0].it; cvG.hug = one ? cvHug(one) : '';
    if (mode === 'move' && cvG.items.length === 1) cvG.box = cvEven(cvG.items[0].it);
    var pr = one && cvPref.even && cvPair(one); if (pr) cvG.pair = { it:pr, x:pr.x, y:pr.y, w:pr.w, h:pr.h, r:pr.r || 0 };
  }
  function cvFing(){ var p = Object.keys(cvPts).map(function(k){ return cvPts[k]; }), dx = p[1].x - p[0].x, dy = p[1].y - p[0].y; return { d:Math.hypot(dx, dy) || 1, a:Math.atan2(dy, dx) * 180 / Math.PI, x:(p[0].x + p[1].x) / 2, y:(p[0].y + p[1].y) / 2 }; }
  function cvDown(e){
    e.preventDefault(); if (!sheet.hidden && !editSheet._id) closeSheet();
    cvPts[e.pointerId] = { x:e.clientX, y:e.clientY }; try { e.currentTarget.setPointerCapture(e.pointerId); } catch(x){}
    var n = Object.keys(cvPts).length;
    if (n === 2 && cvEd.sel.length){ if (cvG && cvG.moved) cvEnd(); cvStart('pinch', e); return; }
    if (n > 1) return;
    var h = cvHandleAt(e);
    if (h){ cvStart(h === 'rot' ? 'rot' : 'size', e); cvG.h = h.split(',').map(Number);
      if (cvG.hug && /0/.test(h)){ cvG.hug = ''; cvG.box = cvRaw(cvG.items[0].it); }   // a side handle changes the room, not what is in it
      return; }
    var p = cvTo(e), under = cvHit(p, true), mine = under.find(function(i){ return cvEd.sel.indexOf(i.id) >= 0; });
    // what is picked keeps moving even under something else; a tap (no move) picks the front one, or steps down the pile
    if (mine && !cvEd.multi){ cvStart('move', e); cvG.tap = under.length > 1 ? under[(under.indexOf(mine) + 1) % under.length] : mine; cvG.same = cvG.tap === mine; return; }
    if (cvEd.multi){ if (mine){ cvStart('move', e); cvG.toggle = mine; return; } if (under[0]) cvPick(under[0], true); cvStart('move', e); return; }
    cvPick(under[0] || null); cvStart(under[0] ? 'move' : 'none', e);
  }
  // Where things can snap to: the screen's edges, margins and middle, every other item, and the mirror image of every other
  // item (as far from the middle, on the other side).
  function cvLines(){
    var me = cvEd.sel, rw = cvDraft.rw, rh = cvDraft.rh, xs = [0, 16, rw / 2, rw - 16, rw], ys = [0, 16, rh / 2, rh - 16, rh], mx = [], ob = [];
    cvDraft.items.forEach(function(i){ if (me.indexOf(i.id) >= 0 || i.hide || i.r || !T[i.type]) return; var b = cvEven(i); b.n = cvName(i); ob.push(b); xs.push(b.x, b.x + b.w / 2, b.x + b.w); ys.push(b.y, b.y + b.h / 2, b.y + b.h); if (Math.abs(b.x + b.w / 2 - rw / 2) > 4) mx.push(rw - b.x - b.w / 2); });
    return { x:xs, y:ys, mx:mx, ob:ob };
  }
  function cvSnapTo(pts, lines, why){   // the smallest nudge that puts one of pts on a line
    var best = null; if (!cvPref.snap) return null;
    pts.forEach(function(p){ lines.forEach(function(v){ var d = v - p; if (Math.abs(d) < 6 / cvEd.k && (!best || Math.abs(d) < Math.abs(best.d))) best = { d:d, at:v, why:why }; }); }); return best;
  }
  function cvLess(a, b){ return !a ? b : !b || Math.abs(a.d) <= Math.abs(b.d) + .01 ? a : b; }
  // What stands on either side of a box, nearest first: things it shares a row (or, down, a column) with.
  function cvNext(b, ob, a, z){
    var o = a === 'x' ? 'y' : 'x', oz = z === 'w' ? 'h' : 'w', c = b[a] + b[z] / 2;
    var l = ob.filter(function(q){ return Math.min(b[o] + b[oz], q[o] + q[oz]) - Math.max(b[o], q[o]) > .35 * Math.min(b[oz], q[oz]); });
    return { lo:l.filter(function(q){ return q[a] + q[z] / 2 < c && q[a] + q[z] <= b[a] + 8; }).sort(function(p, q){ return q[a] + q[z] - p[a] - p[z]; }), hi:l.filter(function(q){ return q[a] + q[z] / 2 >= c && q[a] >= b[a] + b[z] - 8; }).sort(function(p, q){ return p[a] - q[a]; }) };
  }
  // Even gaps: halfway between two things, or as far from its neighbor as that one is from the next.
  function cvGapSnap(b, ob, a, z){
    var N = cvNext(b, ob, a, z), l = N.lo, h = N.hi, at = [];
    if (l[0] && h[0]) at.push((l[0][a] + l[0][z] + h[0][a] - b[z]) / 2);
    if (l[1]){ var g = l[0][a] - l[1][a] - l[1][z]; if (g > 2) at.push(l[0][a] + l[0][z] + g); }
    if (h[1]){ var g2 = h[1][a] - h[0][a] - h[0][z]; if (g2 > 2) at.push(h[0][a] - g2 - b[z]); }
    return cvSnapTo([b[a]], at, 'gap');
  }
  // The gaps to the neighbors, drawn with their size while a finger moves something. Equal ones stand out.
  function cvGapMarks(b, ob, a, z){
    var N = cvNext(b, ob, a, z), l = N.lo, h = N.hi, g = [], put = function(p, q){ var v = q[a] - p[a] - p[z]; if (v > 2) g.push({ a:a, from:p[a] + p[z], n:v, o:a === 'x' ? b.y + b.h / 2 : b.x + b.w / 2 }); };
    if (l[0]) put(l[0], b); if (h[0]) put(b, h[0]); if (l[1]) put(l[1], l[0]); if (h[1]) put(h[0], h[1]);
    var near = g.slice(0, (l[0] ? 1 : 0) + (h[0] ? 1 : 0)); g.forEach(function(q){ q.eq = g.some(function(p){ return p !== q && Math.abs(p.n - q.n) < .6; }); });
    return g.filter(function(q){ return near.indexOf(q) >= 0 || (q.eq && near.some(function(p){ return Math.abs(p.n - q.n) < .6; })); });
  }
  function cvTick(key){ if (cvG && cvG.tick !== key){ cvG.tick = key; if (key) try { if (navigator.vibrate) navigator.vibrate(6); } catch(e){} } }
  // Both sides alike: the thing that stands as far from the middle on the other side, at the same height and about as big.
  function cvPair(it){
    if (it.r) return null; var b = cvEven(it), c = cvMid(b), rw = cvDraft.rw, best = null, bd = 1e9; if (Math.abs(c.x - rw / 2) < 6) return null;
    cvDraft.items.forEach(function(q){ if (q === it || q.lock || q.hide || !T[q.type]) return; var e = cvEven(q), m = cvMid(e), d = Math.hypot(m.x - (rw - c.x), m.y - c.y); if ((m.x - rw / 2) * (c.x - rw / 2) < 0 && d < 26 && Math.abs(Math.log(e.h / b.h)) < .5 && Math.abs(Math.log(e.w / b.w)) < .7 && d < bd){ bd = d; best = q; } });
    return best;
  }
  function cvPairUp(g){   // the partner follows, mirrored
    var q = g.pair, i = g.items[0] && g.items[0].it; if (!q || !i) return;
    if (g.mode !== 'move'){ q.it.w = q.w * i.w / g.items[0].w; q.it.h = q.h * i.h / g.items[0].h; }
    q.it.x = cvDraft.rw - i.x - i.w / 2 - q.it.w / 2; q.it.y = i.y + i.h / 2 - q.it.h / 2; cvSetR(q.it, -(i.r || 0));
  }
  function cvGrid(v){ return cvPref.grid ? Math.round(v / 8) * 8 : v; }
  function cvMove(e){
    if (!cvPts[e.pointerId]) return; cvPts[e.pointerId] = { x:e.clientX, y:e.clientY };
    if (!cvG || cvG.mode === 'none') return;
    if (!cvG.moved){ if (cvG.mode !== 'pinch' && Math.hypot(e.clientX - cvG.x0, e.clientY - cvG.y0) < 5) return; cvG.moved = true; }
    if (!cvG.raf) cvG.raf = requestAnimationFrame(function(){ if (cvG){ cvG.raf = 0; cvStep(e); } });
    cvG.e = e;
  }
  function cvStep(){
    var g = cvG, e = g.e, k = cvEd.k, dx = (e.clientX - g.x0) / k, dy = (e.clientY - g.y0) / k, B = g.box, c = B && { x:B.x + B.w / 2, y:B.y + B.h / 2 }; cvGuides = []; g.say = '';
    if (!g.items.length) return;
    var turn = function(sc, deg, mx, my){ g.items.forEach(function(q){ var v = cvRot((q.x + q.w / 2 - c.x) * sc, (q.y + q.h / 2 - c.y) * sc, deg); q.it.w = Math.max(10, q.w * sc); q.it.h = Math.max(8, q.h * sc); q.it.x = c.x + v[0] + mx - q.it.w / 2; q.it.y = c.y + v[1] + my - q.it.h / 2; cvSetR(q.it, q.r + deg); }); };
    if (g.mode === 'move'){
      var at = { x:B.x + dx, y:B.y + dy, w:B.w, h:B.h }, ob = g.lines.ob.filter(function(q){ return !g.pair || Math.abs(cvMid(q).x - g.pair.x - g.pair.w / 2) > 1 || Math.abs(cvMid(q).y - g.pair.y - g.pair.h / 2) > 1; });
      var sx = cvLess(cvSnapTo([at.x, at.x + B.w / 2, at.x + B.w], g.lines.x, ''), cvLess(cvGapSnap(at, ob, 'x', 'w'), g.pair ? null : cvSnapTo([at.x + B.w / 2], g.lines.mx, 'mirror')));
      var sy = cvLess(cvSnapTo([at.y, at.y + B.h / 2, at.y + B.h], g.lines.y, ''), cvGapSnap(at, ob, 'y', 'h'));
      if (sx){ dx += sx.d; if (sx.why !== 'gap') cvGuides.push(['x', sx.at]); if (sx.why === 'mirror') cvGuides.push(['x', cvDraft.rw - sx.at], ['x', cvDraft.rw / 2]); } else dx = cvGrid(B.x + dx) - B.x;
      if (sy){ dy += sy.d; if (sy.why !== 'gap') cvGuides.push(['y', sy.at]); } else dy = cvGrid(B.y + dy) - B.y;
      cvTick((sx ? 'x' + Math.round(sx.at) : '') + (sy ? 'y' + Math.round(sy.at) : ''));
      // some of it always stays on the screen
      dx = Math.max(-B.x - B.w + 20, Math.min(cvDraft.rw - B.x - 20, dx)); dy = Math.max(-B.y - B.h + 8, Math.min(cvDraft.rh - B.y - 20, dy));
      g.items.forEach(function(q){ q.it.x = q.x + dx; q.it.y = q.y + dy; });
      at.x = B.x + dx; at.y = B.y + dy; g.gaps = cvGapMarks(at, ob, 'x', 'w').concat(cvGapMarks(at, ob, 'y', 'h').filter(function(q){ return q.eq; }));
      var le = Math.round(at.x), ri = Math.round(cvDraft.rw - at.x - at.w); g.say = Math.abs(at.x - (cvDraft.rw - at.x - at.w)) < .8 ? 'Centered' : sx && sx.why === 'mirror' ? 'Mirrored' : '\u2190 ' + le + ' \u00a0 ' + ri + ' \u2192';
    } else if (g.mode === 'rot'){
      var A = cvArea(), px = cvEd.ox + (c.x + A.l) * k, py = cvEd.oy + (c.y + A.t) * k;
      var deg = (Math.atan2(e.clientY - py, e.clientX - px) - Math.atan2(g.y0 - py, g.x0 - px)) * 180 / Math.PI, base = B.r + deg, near = Math.round(base / 15) * 15;
      if (cvPref.snap && Math.abs(base - near) < 4) deg = near - B.r;
      turn(1, deg, 0, 0); g.say = Math.round(((B.r + deg) % 360 + 540) % 360 - 180) + '°';
    } else if (g.mode === 'pinch'){
      if (Object.keys(cvPts).length < 2) return;
      var f = cvFing(), a = f.a - g.fing.a; a = ((a % 360) + 540) % 360 - 180; if (Math.abs(a) < 5) a = 0; if (cvPref.snap && Math.abs(B.r + a - Math.round((B.r + a) / 15) * 15) < 4) a = Math.round((B.r + a) / 15) * 15 - B.r;
      turn(Math.max(.15, Math.min(8, f.d / g.fing.d)), a, (f.x - g.fing.x) / k, (f.y - g.fing.y) / k); g.say = Math.round(g.items[0].it.w) + ' × ' + Math.round(g.items[0].it.h);
    } else if (g.mode === 'size'){
      var hx = g.h[0], hy = g.h[1], q0 = g.items[0], many = g.items.length > 1 || !!g.hug, v = cvRot(dx, dy, -B.r), w = B.w + hx * v[0], h = B.h + hy * v[1];
      if (!B.r){   // the edge being pulled snaps too
        var s1 = hx && cvSnapTo([hx > 0 ? B.x + w : B.x + B.w - w], g.lines.x), s2 = hy && cvSnapTo([hy > 0 ? B.y + h : B.y + B.h - h], g.lines.y);
        // or as wide, or as tall, as something else
        var z1 = hx && cvSnapTo([w], g.lines.ob.map(function(q){ return q.w; }), 'w'), z2 = hy && cvSnapTo([h], g.lines.ob.map(function(q){ return q.h; }), 'h'), like = [];
        if (z1 && (!s1 || Math.abs(z1.d) < Math.abs(s1.d))){ s1 = null; w += z1.d; like.push('same width'); } if (z2 && (!s2 || Math.abs(z2.d) < Math.abs(s2.d))){ s2 = null; h += z2.d; like.push('same height'); }
        g.like = like; cvTick((s1 ? 'x' + Math.round(s1.at) : '') + (s2 ? 'y' + Math.round(s2.at) : '') + like.join());
        if (z1 && !s1) z1 = 1; else if (s1){ w += hx * s1.d; cvGuides.push(['x', s1.at]); } else if (hx) w = cvGrid(w); if (z2 && !s2) z2 = 1; else if (s2){ h += hy * s2.d; cvGuides.push(['y', s2.at]); } else if (hy) h = cvGrid(h);
      }
      w = Math.max(16, w); h = Math.max(12, h);
      if (hx && hy && (many || T[q0.it.type].ar)){ var sc = Math.max(w / B.w, h / B.h); if (many) sc = Math.max(sc, .1, g.hug ? 12 / Math.min(q0.w, q0.h) : 0); w = B.w * sc; h = B.h * sc; cvGuides = cvGuides.filter(function(z){ return z[0] === (Math.abs(sc - w / B.w) < 1e-6 ? 'x' : 'y'); }); }
      var sh = cvRot(hx * (w - B.w) / 2, hy * (h - B.h) / 2, B.r), nc = { x:c.x + sh[0], y:c.y + sh[1] };
      // text gets bigger or smaller with its corner; the room it has across stays as it is
      if (g.hug === 't'){ var th = q0.h * w / B.w; q0.it.h = th; q0.it.y = hy > 0 ? q0.y : q0.y + q0.h - th; }
      else if (many){ var s = w / B.w; g.items.forEach(function(q){ q.it.w = q.w * s; q.it.h = q.h * s; q.it.x = nc.x + (q.x + q.w / 2 - c.x) * s - q.it.w / 2; q.it.y = nc.y + (q.y + q.h / 2 - c.y) * s - q.it.h / 2; }); }
      else { q0.it.w = w; q0.it.h = h; q0.it.x = nc.x - w / 2; q0.it.y = nc.y - h / 2; }
      g.say = Math.round(w) + ' × ' + Math.round(h) + (g.like && g.like.length && !(hx && hy && T[q0.it.type].ar) ? ' · ' + g.like.join(', ') : '');
    }
    cvPairUp(g); cvLive(g); if (window.PPVideoFit && PPVideoFit.now && body.classList.contains('pl-vlay')) PPVideoFit.now(); cvMarks();
  }
  function cvSetR(it, r){ r = ((r % 360) + 540) % 360 - 180; if (Math.abs(r) < .05) delete it.r; else it.r = Math.round(r * 10) / 10; }
  // while a finger moves things only they are touched (placed by hand); the rules are written again when it lifts. A
  // changed size also changes text and icons, so that goes through the rules.
  function cvLive(g){
    if (g.mode !== 'move' || g.items.concat(g.pair || []).some(function(q){ return q.it.type === 'p-bar'; })){ cvRender(); return; }
    var A = cvArea();
    g.items.concat(g.pair || []).forEach(function(q){
      if (!q.els){ var s = cvSel(q.it); q.els = [].slice.call(cvLayer.querySelectorAll('.pc-w[data-wid="' + q.it.id + '"]')); if (s){ var r = document.querySelector((T[q.it.type].fix ? '' : '#main ') + s); if (r) q.els.push(r); if (q.it.type === 'p-cover' && body.classList.contains('pl-vlay')) q.vid = true; } }
      var b = cvPlace(q.it, cvDraft, A);
      q.els.forEach(function(el){ var plate = el.classList.contains('pc-w'), x = plate || b.fx == null ? b.x : b.fx, y = plate || b.fy == null ? b.y : b.fy; el.style.setProperty('left', cvPx(x), 'important'); el.style.setProperty('top', cvPx(y), 'important'); });
    });
  }
  function cvEnd(){
    var g = cvG; cvG = null; cvGuides = []; if (!g) return;
    if (g.raf) cancelAnimationFrame(g.raf);
    g.items.concat(g.pair || []).forEach(function(q){ (q.els || []).forEach(function(el){ el.style.removeProperty('left'); el.style.removeProperty('top'); }); });
    if (g.moved){ cvUndoS.push(g.was); if (cvUndoS.length > 60) cvUndoS.shift(); cvRedoS = []; cvCommit(); cvRender(); }
    else cvUI();
  }
  var cvLastTap = 0;
  function cvUp(e){
    if (!cvPts[e.pointerId]) return; delete cvPts[e.pointerId];
    var g = cvG; if (!g){ return; }
    if (g.mode === 'pinch'){ if (Object.keys(cvPts).length < 2) cvEnd(); return; }
    if (g.moved && g.e && g.raf){ cancelAnimationFrame(g.raf); g.raf = 0; cvStep(); }
    cvEnd();
    if (g.moved){ cvFollow(); return; }
    if (g.toggle){ cvPick(g.toggle, true); return; }
    // a second tap on the same thing opens its style
    if (g.mode === 'move' && cvEd.sel.length && Date.now() - cvLastTap < 350){ cvLastTap = 0; var l = cvPicked(); if (l.length === 1) settingsSheet(l[0].id); return; }
    cvLastTap = Date.now();
    if (g.tap && !g.same) cvPick(g.tap);
  }

  function cvDo(k){
    var ids = cvEd.sel.slice(), l = cvPicked();
    if (k === 'done') stopEdit();
    else if (k === 'undo') cvBack(cvUndoS, cvRedoS); else if (k === 'redo') cvBack(cvRedoS, cvUndoS);
    else if (k === 'layers') cvLayersSheet(); else if (k === 'add') cvAddSheet(); else if (k === 'bg') cvBgSheet(); else if (k === 'designs') cvDesignsSheet();
    else if (k === 'style' && l[0]) settingsSheet(l[0].id); else if (k === 'align') cvPosOpen(!cvEd.pos); else if (k === 'tidy') cvTidy();
    else if (k === 'multi'){ cvEd.multi = !cvEd.multi; if (cvEd.multi) toast('Tap things to add them, or to leave them out.'); cvUI(); }
    else if (k === 'snap' || k === 'grid' || k === 'even'){ cvPref[k] = !cvPref[k]; cvPrefSave(); cvUI(); if (k === 'even' && cvPref.even) toast('Move or resize something, and its partner on the other side follows.'); }
    else if (k === 'fwd') cvLayerMove(ids, 1); else if (k === 'bck') cvLayerMove(ids, -1); else if (k === 'dup') cvDup(ids); else if (k === 'del') cvDel(ids);
    else if (k === 'lock'){ cvChange(function(){ l.forEach(function(i){ i.lock = true; }); cvEd.sel = []; }); toast('Locked. Unlock it in Layers.'); }
    else if (k === 'group'){ var un = l.every(function(i){ return i.group && i.group === l[0].group; }), g = uid(); cvChange(function(){ l.forEach(function(i){ if (un) delete i.group; else i.group = g; }); }); cvEd.multi = false; cvUI(); toast(un ? 'Ungrouped.' : 'Grouped: they move, grow and turn together.'); }
  }
  // ---------- Position: lining up, spacing, matching sizes and small steps, without covering the player ----------
  var CV_AL = {   // [x, y, w, h] on 24 x 24; the first is the line they stand against
    l:[[3, 3, 1.6, 18], [6.500, 6, 13, 4.500], [6.500, 13.500, 8, 4.500]], c:[[11.200, 3, 1.600, 18], [5, 6, 14, 4.500], [8, 13.500, 8, 4.500]], r:[[19.400, 3, 1.600, 18], [4.500, 6, 13, 4.500], [9.500, 13.500, 8, 4.500]],
    t:[[3, 3, 18, 1.600], [6, 6.500, 4.500, 13], [13.500, 6.500, 4.500, 8]], m:[[3, 11.200, 18, 1.600], [6, 5, 4.500, 14], [13.500, 8, 4.500, 8]], b:[[3, 19.400, 18, 1.600], [6, 4.500, 4.500, 13], [13.500, 9.500, 4.500, 8]],
    dx:[[3, 7, 4, 10], [10, 7, 4, 10], [17, 7, 4, 10]], dy:[[7, 3, 10, 4], [7, 10, 10, 4], [7, 17, 10, 4]], sw:[[4, 5, 16, 5], [4, 14, 16, 5]], sh:[[5, 4, 5, 16], [14, 4, 5, 16]]
  };
  function cvPic(k){ return '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' + CV_AL[k].map(function(r, i){ return '<rect x="' + r[0] + '" y="' + r[1] + '" width="' + r[2] + '" height="' + r[3] + '" rx="1"' + (/^[lcrtmb]$/.test(k) && i ? ' opacity=".55"' : '') + '/>'; }).join('') + '</svg>'; }
  function cvPosUI(){
    var p = cvUIEl.querySelector('.pc-pos'), l = cvPicked(), n = l.length; if (cvEd.pos && !n){ cvEd.pos = false; Object.assign(cvEd, cvStage()); setTimeout(cvRender, 0); }
    p.hidden = !cvEd.pos || !n; if (p.hidden) return;
    var w = n < 2 ? 'screen' : cvEd.withW || 'each', b = function(k, name, off){ return '<button type="button" data-al="' + k + '" aria-label="' + name + '" title="' + name + '"' + (off ? ' disabled' : '') + '>' + (CV_AL[k] ? cvPic(k) : svg({ nl:'chev', nr:'chev', nu:'up', nd:'down', flip:'mirror' }[k])) + '</button>'; };
    var h = '<div class="pc-pos-h">' + (n < 2 ? '<b>On the screen</b>' : '<span class="pc-with">' + [['each', 'Each other'], ['screen', 'Screen'], ['first', 'First picked']].map(function(x){ return '<button type="button" data-w="' + x[0] + '"' + (w === x[0] ? ' class="on"' : '') + '>' + x[1] + '</button>'; }).join('') + '</span>') +
      '<button type="button" class="pc-step" data-al="step" aria-label="Size of a step">' + cvPref.step + ' px</button><button type="button" class="pc-px" data-al="x" aria-label="Close">' + svg('x') + '</button></div><div class="pc-pos-g">' +
      b('l', 'Left') + b('c', 'Center') + b('r', 'Right') + b('dx', 'Same space across', w === 'screen' ? n < 2 : n < 3 || w === 'first') + b('sw', 'Same width', n < 2) + b('nl', 'A step left') + b('nr', 'A step right') +
      b('t', 'Top') + b('m', 'Middle') + b('b', 'Bottom') + b('dy', 'Same space down', w === 'screen' ? n < 2 : n < 3 || w === 'first') + b('sh', 'Same height', n < 2) + b('nu', 'A step up') + b('nd', 'A step down') + '</div>';
    if (p._h !== h) p.innerHTML = p._h = h;
  }
  function cvPosOpen(on){ cvEd.pos = on; Object.assign(cvEd, cvStage()); cvRender(); }
  function cvPosWire(){
    var p = cvUIEl.querySelector('.pc-pos'), t = 0, run = null;
    var step = function(k, first){ var l = cvPicked().filter(function(i){ return !i.lock; }), d = cvPref.step; if (!l.length) return; if (first) cvRemember();
      l.forEach(function(i){ if (k === 'nl') i.x -= d; if (k === 'nr') i.x += d; if (k === 'nu') i.y -= d; if (k === 'nd') i.y += d; }); cvCommit(); cvRender(); };
    var stop = function(){ clearTimeout(t); t = 0; run = null; };
    p.addEventListener('pointerdown', function(e){ var b = e.target.closest('[data-al]'), k = b && b.dataset.al; if (!/^n[lrud]$/.test(k || '')) return; stop(); run = k; step(k, true); var go = function(){ if (run !== k || !cvEd) return; step(k); t = setTimeout(go, 45); }; t = setTimeout(go, 380); });   // held down it keeps going
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(function(n){ p.addEventListener(n, stop); });
    p.addEventListener('click', function(e){
      var w = e.target.closest('[data-w]'); if (w){ cvEd.withW = w.dataset.w; cvPosUI(); return; }
      var b = e.target.closest('[data-al]'), k = b && b.dataset.al; if (!k) return;
      if (/^n[lrud]$/.test(k)){ if (!e.detail) step(k, true); return; }   // from a keyboard
      if (k === 'x') cvPosOpen(false); else if (k === 'step'){ cvPref.step = { 1:5, 5:10, 10:1 }[cvPref.step] || 1; cvPrefSave(); cvPosUI(); } else cvAlign(k, cvEd.withW || 'each');
    });
  }
  function cvLayersSheet(){
    var rows = cvDraft.items.slice().reverse().map(function(i){ if (!T[i.type]) return '';
      return '<div class="pw-tabrow pc-lrow' + (cvEd.sel.indexOf(i.id) >= 0 ? ' on' : '') + (i.hide ? ' pc-off' : '') + '" data-id="' + i.id + '">' + cvIcon(i) + '<button type="button" class="pw-arr-name" data-l="pick">' + esc(cvName(i)) + (i.group ? ' <small>grouped</small>' : '') + '</button>' +
        '<button type="button" class="pw-ic pw-v" data-l="up" aria-label="Forward">' + svg('up') + '</button><button type="button" class="pw-ic pw-v" data-l="down" aria-label="Back">' + svg('down') + '</button>' +
        (CV_KEEP[i.type] ? '' : '<button type="button" class="pw-ic" data-l="hide" aria-label="' + (i.hide ? 'Show' : 'Hide') + '">' + svg(i.hide ? 'minus' : 'eye') + '</button>') + '<button type="button" class="pw-ic' + (i.lock ? ' on' : '') + '" data-l="lock" aria-label="' + (i.lock ? 'Unlock' : 'Lock') + '">' + svg(i.lock ? 'lock' : 'unlock') + '</button></div>'; }).join('');
    openSheet('Layers', '<p class="pw-note">Top of the list is in front. Hidden things stay in the design.</p><div class="pw-tabs">' + rows + '</div>');
    sheetBody.querySelectorAll('[data-l]').forEach(function(b){ b.addEventListener('click', function(){
      var id = b.closest('[data-id]').dataset.id, i = cvFind(id), k = b.dataset.l, y = sheetBody.scrollTop; if (!i) return;
      if (k === 'pick'){ closeSheet(); cvPick(i); return; }
      if (k === 'up') cvLayerMove([id], 1); else if (k === 'down') cvLayerMove([id], -1);
      else cvChange(function(){ if (i[k]) delete i[k]; else i[k] = true; if (i[k]) cvEd.sel = cvEd.sel.filter(function(x){ return x !== id; }); });
      cvLayersSheet(); sheetBody.scrollTop = y;
    }); });
  }

  // ---------- adding ----------
  var CV_PARTS = ['cover','title','artist','format','seek','cur','dur','play','prev','next','shuffle','repeat','vol','bar','back','full','cc','vtools'];
  function cvAddSheet(){
    var has = {}; cvDraft.items.forEach(function(i){ var k = cvOnce(i); if (k) has[k] = 1; });
    var tile = function(v, ic, name, desc){ return '<button type="button" class="pw-add-tile" data-add="' + v + '">' + ic + '<span><b>' + esc(name) + '</b>' + (desc ? '<small>' + esc(desc) + '</small>' : '') + '</span></button>'; };
    var parts = CV_PARTS.filter(function(p){ return !has['p-' + p]; }).map(function(p){ var d = T['p-' + p]; return tile('p-' + p, svg(d.icon), d.name); }).join('');
    var tools = cvToolList().filter(function(t){ return !has['tool:' + t.id]; }).map(function(t){ return tile('tool:' + t.id, t.icon || svg('sliders'), t.label); }).join('');
    var w = function(list){ return list.filter(function(t){ return T[t] && T[t].zones.indexOf('player') >= 0 && !T[t].hidden && t !== 'spacer'; }).map(function(t){ return tile(t, svg(T[t].icon), T[t].name, T[t].desc); }).join(''); };
    var sec = function(name, h, note){ return h ? '<div class="pc-sec"><div class="pw-sh-h">' + name + '</div>' + (note ? '<p class="pw-note">' + note + '</p>' : '') + '<div class="pw-add-grid">' + h + '</div></div>' : ''; };
    openSheet('Add to your player', '<div class="pw-f"><input type="text" id="pc-find" placeholder="Find something to add" aria-label="Find something to add"></div>' + sec('Player', parts) + sec('Tools', tools, 'The player’s own buttons: each opens or switches the same thing as in the menu.') +
      sec('Shapes', tile('p-shape', svg('shape'), 'Shape', 'A panel, a circle, a line of color or glass')) + sec('Widgets', w(NEW_ORDER)) + sec('Fidgets', w(FIDGET_ORDER)));
    var find = sheetBody.querySelector('#pc-find');
    find.addEventListener('input', function(){ var q = find.value.trim().toLowerCase(); sheetBody.querySelectorAll('.pc-sec').forEach(function(s){ var n = 0; s.querySelectorAll('.pw-add-tile').forEach(function(t){ var on = !q || t.textContent.toLowerCase().indexOf(q) >= 0; t.hidden = !on; if (on) n++; }); s.hidden = !n; }); });
    sheetBody.querySelectorAll('[data-add]').forEach(function(b){ b.addEventListener('click', function(){ closeSheet(); cvAdd(b.dataset.add); }); });
  }
  function cvAdd(v){
    var tool = v.indexOf('tool:') === 0 ? v.slice(5) : '', type = tool ? 'p-tool' : v, d = T[type], z = cvDefSize(type, cvDraft);
    var it = { id:uid(), type:type, o:tool ? { t:tool } : d.o0 ? clone(d.o0) : {} };
    it.w = z[0]; it.h = z[1]; it.x = (cvDraft.rw - z[0]) / 2; it.y = Math.max(50, cvDraft.rh * .42 - z[1] / 2);
    // several added one after another don't land exactly on each other
    for (var n = 0; n < 12 && cvDraft.items.some(function(i){ return Math.abs(i.x - it.x) < 4 && Math.abs(i.y - it.y) < 4; }); n++) it.y += 18;
    cvChange(function(){ cvDraft.items.push(it); });
    if (!d.cv){   // a widget starts as tall as what it shows
      var b = cvLayer.querySelector('.pc-w[data-wid="' + it.id + '"]'), e = b && b.firstElementChild;
      if (e){ e.style.zoom = ''; var hh = e.scrollHeight + b.offsetHeight - b.clientHeight + parseFloat(getComputedStyle(b).paddingTop) * 2; if (hh > 20){ it.h = Math.min(hh, 330, cvDraft.rh * .6); it.y = Math.min(it.y, cvDraft.rh - it.h - 10); b._pcFit = ''; cvCommit(); } }
    }
    cvEd.multi = false; cvEd.sel = [it.id]; cvRender();
    if (!d.cv && (d.fields || []).length && (type === 'action' || type === 'image' || type === 'text')) setTimeout(function(){ if (cvEd && cvFind(it.id)) settingsSheet(it.id); }, 250);
  }

  // ---------- one item's settings (the shared settings sheet asks for these in place of "Every widget") ----------
  function cvFields(it){
    var o = it.o, d = T[it.type], key = it.type.slice(2), part = !!d.cv, shape = it.type === 'p-shape', text = !part || d.txt || key === 'tool', c = { key:key, part:part, shape:shape, btn:d.btn };
    var num = function(k, l){ return '<label>' + l + '<input type="number" inputmode="numeric" data-cvn="' + k + '" value="' + Math.round(it[k] || 0) + '"></label>'; };
    var sl = function(k, l, a, b, v, u){ return '<div class="pw-f"><label>' + l + '</label><div class="pw-range"><input type="range" data-cvz="' + k + '" data-unit="' + u + '" min="' + a + '" max="' + b + '" step="1" value="' + Math.round(v) + '"><output>' + Math.round(v) + u + '</output></div></div>'; };
    var look = '', pal = PPChoice.colours, own = o.fgm === 'own' && okCol(o.fg) ? o.fg.toLowerCase() : '';
    if (!shape && key !== 'cover' && key !== 'cc' && key !== 'vtools'){
      look += '<div class="pw-f"><label>' + (key === 'seek' || key === 'vol' ? 'Bar color' : 'Color') + '</label><div class="pw-dots">' + [['', 'Theme'], ['accent', 'Accent'], ['cover', 'Cover']].map(function(x){ return '<button type="button" class="pw-dot-t' + ((o.fgm || '') === x[0] ? ' on' : '') + '" data-fgm="' + x[0] + '">' + x[1] + '</button>'; }).join('') +
        pal.map(function(p){ return '<button type="button" data-dot="' + p + '" style="--dot:' + p + '" aria-label="Color ' + p + '"' + (own === p ? ' class="on"' : '') + '></button>'; }).join('') + '<label aria-label="Any color"' + (own && pal.indexOf(own) < 0 ? ' class="on" style="--dot:' + own + '"' : '') + '><input type="color" data-k="fg" value="' + (own.length === 7 ? own : '#6ee7d0') + '"></label></div></div>';
    }
    look += lookFields(it, c) + (d.note ? '<p class="pw-note">' + esc(d.note) + '</p>' : '');
    var W = Math.round(Math.max(cvDraft.rw, it.w)), H = Math.round(Math.max(cvDraft.rh, it.h));
    var size = (d.ar ? sl('s', 'Size', 16, Math.max(it.w, Math.min(cvDraft.rw, cvDraft.rh)), it.w, '') : sl('w', 'Width', 10, W, it.w, '') + sl('h', 'Height', 8, H, it.h, '')) +
      (d.fields || []).filter(function(f){ return part && f[0] === 'isz'; }).map(function(f){ return fieldHTML(f, o); }).join('') + sl('r', 'Turn', -180, 180, it.r || 0, '°') +
      (part ? '' : fieldHTML(['zf', 'Contents', 'seg', [['','Fit the box'],['off','Keep their size']]], o) + fieldHTML(['pad', 'Room inside', 'seg', [['0','None'],['s','Snug'],['','Normal'],['l','Roomy']]], o)) +
      moreHTML('Exact numbers', '<div class="pc-nums">' + num('x', 'Left') + num('y', 'Top') + num('w', 'Width') + num('h', 'Height') + num('r', 'Turn') + '</div>');
    var when = CV_KEEP[it.type] ? '' : fieldHTML(['when', 'Show it', 'seg', [['','Always'],['playing','Playing'],['paused','Paused'],['music','Music'],['video','Videos']]], o);
    if (key !== 'seek' && key !== 'vol' && key !== 'vtools' && key !== 'cc' && key !== 'bar'){
      if (!CV_KEEP[it.type]){ when += fieldHTML(['tap', 'Tap it to', 'tapact', ''], o); if (o.tap === 'page') when += fieldHTML(['tpage', 'Page to open', 'page', ''], o); }
      when += fieldHTML(['hold', 'Hold it to', 'tapact', ''], o); if (o.hold === 'page') when += fieldHTML(['hpage', 'Page to open', 'page', ''], o);
      if (!part) when += '<p class="pw-note">Buttons and rows inside it keep doing what they do.</p>';
    }
    return { look:look, size:size, when:when, text:text && !shape ? (d.txt ? fieldHTML(['al', 'Line up', 'seg', key === 'cur' ? [['','Left'],['center','Center'],['right','Right']] : key === 'dur' ? [['left','Left'],['center','Center'],['','Right']] : CV_ALIGN], o) : '') + textFields(o, c) : '' };
  }
  function cvNums(i){
    ['x', 'y', 'w', 'h', 'r'].forEach(function(q){ var e = sheetBody.querySelector('[data-cvn="' + q + '"]'); if (e && document.activeElement !== e) e.value = Math.round(i[q] || 0); });
    sheetBody.querySelectorAll('[data-cvz]').forEach(function(e){ var v = Math.round(e.dataset.cvz === 's' ? i.w : i[e.dataset.cvz] || 0); if (document.activeElement !== e) e.value = v; e.nextElementSibling.textContent = v + e.dataset.unit; });
  }
  function cvWire(id){
    sheetBody.querySelectorAll('[data-cvn]').forEach(function(n){ n.addEventListener('change', function(){
      var i = cvFind(id), k = n.dataset.cvn; if (!i || !isFinite(parseFloat(n.value))) return;
      cvChange(function(){ var v = parseFloat(n.value); if (k === 'r') cvSetR(i, v); else if (k === 'w' || k === 'h'){ v = Math.max(8, Math.min(3000, v)); i[k === 'w' ? 'x' : 'y'] += (i[k] - v) / 2; i[k] = v; } else i[k] = Math.max(-3000, Math.min(3000, v)); });
      cvNums(i);
    }); });
    // the sliders: one step to undo for a whole slide, growing from the middle; turning stops at the quarters
    sheetBody.querySelectorAll('[data-cvz]').forEach(function(n){ var live = false, raf = 0, go = function(){ raf = 0; var i = cvFind(id), k = n.dataset.cvz, v = +n.value; if (!i) return;
        if (!live){ live = true; cvRemember(); }
        if (k === 'r'){ var q = Math.round(v / 45) * 45; cvSetR(i, Math.abs(v - q) < 4 ? q : v); } else if (k === 's') cvScale(i, v / i.w, v / i.w); else { i[k === 'w' ? 'x' : 'y'] += (i[k] - v) / 2; i[k] = v; }
        cvCommit(); cvRender(); cvNums(i); };
      n.addEventListener('input', function(){ if (!raf) raf = requestAnimationFrame(go); }); n.addEventListener('change', function(){ if (raf){ cancelAnimationFrame(raf); go(); } live = false; }); });
  }
  // The open settings sheet goes along with what is picked, and shows it as it is now.
  function cvFollow(fresh){
    var id = editSheet._id; if (!cvEd || !id || sheet.hidden || id === 'bg') return; var l = cvPicked();
    if (l.length !== 1){ closeSheet(); return; }
    if (l[0].id !== id || fresh){ var y = sheetBody.scrollTop; settingsSheet(l[0].id); if (fresh) sheetBody.scrollTop = y; } else cvNums(l[0]);
  }

  // ---------- the background ----------
  function cvBgSheet(){
    var g = cvCur().bg = cvCur().bg || {}, pic = g.t === 'cover' || g.t === 'image';
    openSheet('Background', fieldHTML(['t', 'Behind everything', 'swatch', [['','The app’s','var(--bg)'],['cover','Cover','linear-gradient(135deg, #ffb056, #f0566e 55%, #7a4ad0)'],['tint','Its colors','var(--art-c1, #7d5fd0)'],['solid','Color',okCol(g.c1) || '#1b1d2a'],['grad','Gradient','linear-gradient(135deg, ' + (okCol(g.c1) || '#4a4f86') + ', ' + (okCol(g.c2) || '#08090d') + ')'],['image','Picture','']]], g) +
      (g.t === 'solid' || g.t === 'grad' ? fieldHTML(['c1', g.t === 'grad' ? 'First color' : 'Color', 'color', ''], g) : '') + (g.t === 'grad' ? fieldHTML(['c2', 'Second color', 'color', ''], g) + fieldHTML(['ang', 'Direction', 'range', [0, 360, 15, '°', 160]], g) : '') +
      (g.t === 'image' ? fieldHTML(['img', 'Picture', 'image', ''], g) : '') + (pic ? fieldHTML(['bl', 'Blur', 'range', [0, 60, 2, 'px', g.t === 'image' ? 0 : 40]], g) : '') + (pic || g.t === 'tint' ? fieldHTML(['dim', 'Darken it', 'range', [0, 90, 5, '%', 40]], g) : '') +
      '<div class="pw-sh-h">The whole player</div>' + fieldHTML(['acc', 'Accent color', 'seg', [['','The theme’s'],['cover','From the cover']]], g) + fieldHTML(['light', 'Dark text and icons', 'toggle', false], g)); editSheet('bg');
    var set = function(k, v, again){ cvChange(function(){ var b = cvCur().bg = Object.assign({}, cvCur().bg); if (v === '' || v === false || v == null) delete b[k]; else b[k] = v; if (b.t === 'solid' || b.t === 'grad'){ b.c1 = okCol(b.c1) || '#1b1d2a'; b.c2 = okCol(b.c2) || '#08090d'; } }); if (again){ var y = sheetBody.scrollTop; cvBgSheet(); sheetBody.scrollTop = y; } };
    sheetBody.querySelectorAll('.pw-seg[data-k] button').forEach(function(b){ b.addEventListener('click', function(){ set(b.parentNode.dataset.k, b.dataset.v, true); }); });
    sheetBody.querySelectorAll('input[type=checkbox][data-k]').forEach(function(i){ i.addEventListener('change', function(){ set(i.dataset.k, i.checked); }); });
    sheetBody.querySelectorAll('input[type=range][data-k], input[type=color][data-k]').forEach(function(i){ var t; i.addEventListener('input', function(){ if (i.nextElementSibling && i.type === 'range') i.nextElementSibling.textContent = rangeLabel(i.dataset.unit, i.value); clearTimeout(t); t = setTimeout(function(){ set(i.dataset.k, i.type === 'range' ? +i.value : i.value); }, 120); }); });
    sheetBody.querySelectorAll('[data-clear]').forEach(function(b){ b.addEventListener('click', function(){ set(b.dataset.clear, '', true); }); });
    sheetBody.querySelectorAll('[data-pick]').forEach(function(b){ var f = sheetBody.querySelector('input[data-file="' + b.dataset.pick + '"]'); b.addEventListener('click', function(){ f.click(); });
      f.addEventListener('change', function(){ var fs = [].slice.call(f.files || []); f.value = ''; if (fs.length) editPicture(fs, { preset:'free', title:'Background' }, function(u){ set('img', u, true); }); }); });
  }

  // ---------- ready-made designs ----------
  function cvStarter(kind){
    var A = cvArea(), W1 = cvSide() ? Math.min(innerWidth, innerHeight) : A.w, H1 = cvSide() ? Math.max(innerWidth, innerHeight) - 40 : A.h, m = 22, its = [];
    if (W1 > 600){ W1 = 412; H1 = 860; }   // a tablet or a computer: made for a phone, spread out by cvBox
    var add = function(type, x, y, w, h, o){ var it = { id:uid(), type:type, x:x, y:y, w:w, h:h, o:o || {} }; its.push(it); return it; };
    var top = function(){ add('p-back', 6, 4, 42, 42); add('p-cc', W1 - 186, 4, 88, 42); add('p-full', W1 - 92, 4, 42, 42); add('p-menu', W1 - 48, 4, 42, 42); };
    var row = function(list, y, x0, x1){ var gap = (x1 - x0 - list.reduce(function(n, i){ return n + i[1]; }, 0)) / Math.max(1, list.length - 1), x = x0, hh = Math.max.apply(null, list.map(function(i){ return i[1]; })); list.forEach(function(i){ var t = i[0].indexOf('tool:') === 0; add(t ? 'p-tool' : i[0], x, y + (hh - i[1]) / 2, i[1], i[1], Object.assign(t ? { t:i[0].slice(5) } : {}, i[2])); x += i[1] + gap; }); };
    var main = function(y, x0, x1, big, o){ row([['p-shuffle', 44], ['p-prev', 52], ['p-play', big, o], ['p-next', 52], ['p-repeat', 44]], y, x0, x1); };
    var seek = function(y, x0, x1){ add('p-seek', x0, y, x1 - x0, 28); add('p-cur', x0, y + 28, 60, 18); add('p-dur', x1 - 60, y + 28, 60, 18); };
    var full = { bx:'accent' }, bg = {}, name = 'My player', y, c;
    if (kind === 'classic'){
      name = 'Classic'; c = Math.min(W1 - 96, H1 * .4); y = 58 + (H1 - 330 - c - 58) / 2;
      add('p-cover', (W1 - c) / 2, y, c, c, { shape:'circle', viz:true, sh:'soft' }); add('p-vtools', m, y + c - 20, W1 - 2 * m, 42);
      y = H1 - 316; add('p-title', m, y, W1 - 2 * m, 36, { bold:true }); add('p-artist', m, y + 38, W1 - 2 * m, 22, { fgm:'own', fg:'#9a9ca6' }); seek(y + 74, m, W1 - m); main(y + 134, m, W1 - m, 72, full);
      add('p-bar', m, y + 224, W1 - 2 * m, 42); add('p-vol', m + 30, y + 274, W1 - 2 * m - 60, 28);
    } else if (kind === 'big'){
      name = 'Big art'; bg = { t:'cover', dim:50, acc:'cover' }; c = Math.min(W1, H1 - 300);
      add('p-cover', (W1 - W1) / 2, 0, W1, Math.max(c, H1 * .56), { shape:'square', fade:true }); top(); y = H1 * .56; add('p-vtools', m, y - 52, W1 - 2 * m, 42);
      add('p-title', m, y, W1 - 2 * m, 48, { al:'left', bold:true, tsh:true }); add('p-artist', m, y + 50, W1 - 2 * m, 26, { al:'left', fgm:'cover', tsh:true }); seek(y + 92, m, W1 - m); main(y + 156, m, W1 - m, 78, full);
      add('p-bar', m, H1 - 58, W1 - 2 * m, 42);
    } else if (kind === 'thumb'){
      name = 'One-handed'; c = Math.min(W1 * .62, H1 * .32);
      add('p-cover', (W1 - c) / 2, 62, c, c, { rad:'l', sh:'deep' }); add('p-vtools', m, 66 + c, W1 - 2 * m, 42); y = 62 + c + 22 + (H1 - 62 - c - 22 - 392) / 2; y = Math.max(y, 62 + c + 14);
      add('p-title', m, y, W1 - 2 * m, 34, { bold:true }); add('p-artist', m, y + 35, W1 - 2 * m, 22);
      y = H1 - 318; add('p-shape', 10, y, W1 - 20, 310, { bx:'card', rad:'xl' }); seek(y + 18, m + 8, W1 - m - 8); row([['p-prev', 70, { isz:50, bx:'glass' }], ['p-play', 104, { bx:'accent', isz:50 }], ['p-next', 70, { isz:50, bx:'glass' }]], y + 78, m + 22, W1 - m - 22);
      add('p-bar', m, y + 194, W1 - 2 * m, 46); add('p-shuffle', m, y + 250, 50, 50); add('p-vol', m + 58, y + 261, W1 - 2 * m - 116, 28); add('p-repeat', W1 - m - 50, y + 250, 50, 50);
    } else if (kind === 'dash'){
      name = 'Dashboard'; bg = { t:'tint', dim:45 }; add('p-shape', 10, 54, W1 - 20, 118, { bx:'glass', rad:'l' }); add('p-cover', 20, 64, 98, 98, { rad:'m' }); add('p-vtools', m, 176, W1 - 2 * m, 38, { when:'video' });
      add('p-title', 130, 68, W1 - 154, 30, { al:'left', bold:true }); add('p-artist', 130, 98, W1 - 154, 20, { al:'left', fgm:'cover' }); add('p-format', 130, 122, W1 - 154, 15, { al:'left', op:60 }); add('p-cur', 130, 140, 50, 16, { fgm:'accent' }); add('p-dur', W1 - 80, 140, 56, 16);
      var bot = H1 - 164, mid = bot - 184, a1 = mid * .32; add('viz', 10, 184, W1 - 20, a1, { bx:'glass', rad:'l', look:'mirror', n:32, h:140, zf:'off' }); add('lyrics', 10, 194 + a1, W1 - 20, mid * .27, { bx:'glass', rad:'l', card:false }); add('queue', 10, 204 + a1 + mid * .27, W1 - 20, mid * .41 - 30, { bx:'glass', rad:'l', card:false, zf:'off' });
      add('p-seek', m, bot, W1 - 2 * m, 28); main(bot + 32, m, W1 - m, 66, full); add('p-bar', m, bot + 112, W1 - 2 * m, 40);
    } else if (kind === 'mini'){
      name = 'Minimal'; bg = { t:'tint', dim:25, acc:'cover' }; y = H1 * .3; add('p-title', m, y, W1 - 2 * m, 52, { bold:true }); add('p-artist', m, y + 60, W1 - 2 * m, 26, { op:70 }); add('p-play', (W1 - 128) / 2, y + 150, 128, 128, { bd:'thin', isz:45 });
      add('p-prev', W1 / 2 - 130, y + 188, 52, 52, { op:70 }); add('p-next', W1 / 2 + 78, y + 188, 52, 52, { op:70 }); add('p-seek', m + 20, H1 - 80, W1 - 2 * m - 40, 28, { thick:'thin' });
    } else { name = 'Blank'; add('p-play', W1 / 2 - 38, H1 - 130, 76, 76, full); }
    if (kind !== 'big' && kind !== 'blank') top(); else if (kind === 'blank'){ add('p-back', 6, 4, 42, 42); add('p-menu', W1 - 48, 4, 42, 42); }
    return { id:uid(), name:name, qb:1, bg:bg, up:{ rw:W1, rh:H1, items:its }, side:null };
  }
  var CV_START = [['classic', 'Classic'], ['big', 'Big art'], ['thumb', 'One-handed'], ['dash', 'Dashboard'], ['mini', 'Minimal'], ['blank', 'Blank']];

  // ---------- a drawing of a design (Settings > Layout, the layout tiles, the Designs sheet) ----------
  // On pp-blueprint.js's pad: 60 x 100, the same colors and marks as the other layouts' drawings.
  function cvPaint(d, Pd, Q){
    var g = d.bg || {}, C = Q.c, sx = 60 / d.up.rw, sy = 96 / d.up.rh, k = Math.min(sx, sy);
    Pd.r(0, 0, 60, 100, 0, g.t === 'cover' ? C.cov : g.t === 'tint' ? 'url(#pbp-tint)' : g.t === 'solid' ? okCol(g.c1) || '#1b1d2a' : g.t === 'grad' ? okCol(g.c1) || '#1b1d2a' : g.t === 'image' ? '#3b4254' : C.bg, 'bg'); if (g.t === 'cover') Pd.r(0, 0, 60, 100, 0, '#000', 'bg', .55);
    if (g.t === 'grad') Pd.r(0, 50, 60, 50, 0, okCol(g.c2) || '#08090d', 'bg', .7);
    var ac = g.acc === 'cover' ? C.cc : C.a, ink = g.light ? '#22242c' : C.t;
    d.up.items.forEach(function(it){
      if (it.hide || !T[it.type]) return;
      var o = it.o || {}, w = it.w * sx, h = it.h * sy, x = it.x * sx, y = it.y * sy + 2, cx = x + w / 2, cy = y + h / 2, key = it.type.slice(0, 2) === 'p-' ? it.type.slice(2) : '', col = o.fgm === 'accent' ? ac : o.fgm === 'cover' ? C.cc : o.fgm === 'own' && okCol(o.fg) || ink, m = Math.min(it.w, it.h) * k;
      var bxc = { card:C.l, glass:'#ffffff', accent:ac, tint:C.cc, color:okCol(o.bxc) || C.l, gradient:okCol(o.bxc) || ac, image:'#56607a', cover:C.cov }[o.bx], op = o.op != null ? Math.max(.15, o.op / 100) : 1, turn = it.r ? ' transform="rotate(' + it.r + ' ' + cx.toFixed(1) + ' ' + cy.toFixed(1) + ')"' : '';
      if (key !== 'cover' && bxc){ var rr = (T[it.type].btn && o.rad == null) || o.rad === 'c' ? 99 : ({ '0':0, s:1, m:2, l:3.4, xl:5 }[o.rad] != null ? { '0':0, s:1, m:2, l:3.4, xl:5 }[o.rad] : 2), bw = T[it.type].btn ? m : w, bh = T[it.type].btn ? m : h; Pd.r(cx - bw / 2, cy - bh / 2, bw, bh, Math.min(rr, bw / 2, bh / 2), bxc, 'panel', (o.bx === 'glass' ? .13 : 1) * op, turn); }
      var on = o.bx === 'accent' || o.bx === 'tint' || o.bx === 'color' ? C.bg : col;
      if (key === 'cover'){ var kind = o.shape || (o.rad === '0' ? 'square' : 'round'), sq = !!CV_SHAPE[o.shape] && o.shape !== 'square'; Pd.o.push('<g' + turn + '>'); Q.pic(Pd, sq ? cx - m / 2 : x, sq ? cy - m / 2 : y, sq ? m : w, sq ? m : h, kind, 'cover', null, op); Pd.o.push('</g>'); }
      else if (key === 'title' || key === 'artist' || key === 'format'){ var tw = w * (key === 'title' ? .7 : .45), th = Math.min(4, h * .5), al = o.al || 'center'; Pd.r(al === 'left' ? x : al === 'right' ? x + w - tw : cx - tw / 2, cy - th / 2, tw, th, th / 2, col, 'title', key === 'title' ? op : .6 * op, turn); }
      else if (key === 'cur' || key === 'dur') Pd.r(key === 'cur' ? x : x + w - 5, cy - .6, 5, 1.2, .6, col, 'times', .55 * op, turn);
      else if (key === 'seek' || key === 'vol'){ var t = o.thick === 'thick' ? 1.6 : o.thick === 'thin' ? .5 : .9; Pd.r(x, cy - t / 2, w, t, t / 2, C.d, 'seek', .7 * op, turn); Pd.r(x, cy - t / 2, w * .42, t, t / 2, o.fgm ? col : ac, 'seek', op, turn); Pd.c(x + w * .42, cy, t * .9, o.fgm ? col : ac, 'seek', op); }
      else if (key === 'play') Q.tri(Pd, cx + m * .04, cy, m * .3, on, 'btn', 1);
      else if (key === 'prev' || key === 'next') Q.skip(Pd, cx, cy, m * .24, key === 'next' ? 1 : -1, 'btn', on);
      else if (key === 'shape' || key === 'vtools' || key === 'cc') return;
      else if (key === 'bar') for (var bi = 0; bi < 5; bi++) Pd.c(x + w * (bi + .5) / 5, cy, Math.min(1.7, h * .2), on, 'tools', .75 * op);
      else if (key) Pd.c(cx, cy, m * .2, on, 'tools', .75 * op);
      else {   // a widget: its place, with a hint of what it holds
        if (!bxc) Pd.r(x, y, w, h, 2, ink, 'widget', .1 * op, turn);
        if (it.type === 'viz') for (var i = 0; i < 9; i++){ var bh2 = h * (.25 + ((i * 5) % 7) / 12); Pd.r(x + w * (.08 + i * .1), cy - bh2 / 2, w * .05, bh2, .5, ac, 'widget', .9 * op); }
        else if (it.type === 'image' || it.type === 'cover') Q.pic(Pd, x, y, w, h, 'round', 'widget', null, .9 * op);
        else for (var j = 0; j < Math.max(1, Math.min(4, Math.floor(h / 4))); j++) Pd.r(x + 2, y + h / (Math.max(1, Math.min(4, Math.floor(h / 4))) + 1) * (j + 1) - .6, (w - 4) * (j % 2 ? .5 : .8), 1.2, .6, j % 2 ? ink : col, 'widget', (j % 2 ? .35 : .7) * op);
      }
    });
    return Pd;
  }
  function cvDrawing(d, cls){ var B = window.PPBlueprint; try { return B && B.design ? B.design(function(Pd, Q){ return cvPaint(d, Pd, Q); }, cls) : ''; } catch(e){ console.warn('[my player]', e); return ''; } }

  // ---------- the designs: in the editor, and in Settings > Layout ----------
  function cvDesignsHTML(){
    var c = cvLoad(), cur = cvCur().id;
    return '<div class="pc-designs">' + c.designs.map(function(d){ return '<button type="button" class="pc-design' + (d.id === cur ? ' on' : '') + '" data-cvd="use" data-id="' + d.id + '" aria-pressed="' + (d.id === cur) + '">' + cvDrawing(d) + '<b>' + esc(d.name) + '</b></button>'; }).join('') + '</div>' +
      '<div class="pw-f"><label>Name</label><input type="text" maxlength="30" data-cvname="1" value="' + esc(cvCur().name) + '" aria-label="Name of this design"></div>' +
      '<div class="pw-sh-actions">' + (cvEd ? '' : '<button type="button" class="pw-mini pc-go" data-cvd="edit">' + svg('pen') + 'Edit this design</button>') + '<button type="button" class="pw-mini" data-cvd="copy">' + svg('copy') + 'Copy</button><button type="button" class="pw-mini" data-cvd="export">' + svg('file') + 'Save as a file</button>' +
      '<button type="button" class="pw-mini" data-cvd="import">' + svg('folder') + 'Open a file</button>' + (c.designs.length > 1 ? '<button type="button" class="pw-mini pw-danger" data-cvd="del">' + svg('trash') + 'Delete</button>' : '') + '<input type="file" accept=".json,application/json" hidden data-cvfile="1"></div>' +
      '<div class="pw-sh-h">Sideways</div><p class="pw-note">' + (cvCur().side ? 'This design has its own arrangement for a sideways phone.' : 'Fitted by itself from the upright one. To make your own, turn the phone sideways while editing.') + '</p>' + (cvCur().side ? '<div class="pw-sh-actions"><button type="button" class="pw-mini" data-cvd="autoside">' + svg('undo') + 'Back to automatic</button></div>' : '') +
      '<div class="pw-sh-h">New design from</div><div class="pc-designs">' + CV_START.map(function(s){ return '<button type="button" class="pc-design" data-cvd="new" data-id="' + s[0] + '">' + cvDrawing(cvStarter(s[0])) + '<b>' + s[1] + '</b></button>'; }).join('') + '</div>';
  }
  function cvUse(id){ cvLoad().cur = id; cvStore(); cvSwitched(); }
  function cvSwitched(){ if (cvEd){ cvEd.sel = []; cvUndoS = []; cvRedoS = []; cvOpenDraft(); } if (cvLayer) [].forEach.call(cvLayer.children, function(b){ b._pcFit = ''; }); cvRender(); window.dispatchEvent(new CustomEvent('ppcanvas')); }
  function cvPutIn(d){ var c = cvLoad(), n = d.name, i = 2; while (c.designs.some(function(x){ return x.name === d.name; })) d.name = (n + ' ' + i++).slice(0, 30); c.designs.push(d); c.cur = d.id; if (!cvStore()){ c.designs.pop(); c.cur = (c.designs[0] || {}).id; cvStore(); } cvSwitched(); }
  // taps in either list of designs; again() draws that list anew
  function cvDesignTap(e, root, again){
    var b = e.target.closest('[data-cvd]'); if (!b) return false; var k = b.dataset.cvd, c = cvLoad(), d = cvCur();
    if (k === 'use'){ cvUse(b.dataset.id); again(); }
    else if (k === 'new'){ cvPutIn(cvStarter(b.dataset.id)); again(); toast('“' + cvCur().name + '” added.'); }
    else if (k === 'copy'){ var x = clone(d); x.id = uid(); cvPutIn(x); again(); }
    else if (k === 'edit') cvEdit();
    else if (k === 'autoside'){ if (cvEd) cvRemember(); d.side = null; cvStore(); if (cvEd){ cvOpenDraft(); cvEd.sel = []; } cvRender(); again(); }
    else if (k === 'export'){ if (window.ppSaveBlob) window.ppSaveBlob(new Blob([JSON.stringify({ kind:'press-play-player', v:1, design:d }, null, 1)], { type:'application/json' }), 'press-play-' + (d.name.replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'player') + '.json'); }
    else if (k === 'import') root.querySelector('[data-cvfile]').click();
    else if (k === 'del'){
      if (!b.dataset.armed){ b.dataset.armed = '1'; b.lastChild.textContent = 'Tap again to delete'; setTimeout(function(){ if (b.isConnected){ delete b.dataset.armed; b.lastChild.textContent = 'Delete'; } }, 3000); return true; }
      c.designs = c.designs.filter(function(q){ return q.id !== d.id; }); c.cur = c.designs[0].id; cvStore(); cvSwitched(); again();
    }
    return true;
  }
  function cvDesignField(e, again){
    var t = e.target;
    if (t.dataset && t.dataset.cvname){ cvCur().name = t.value.trim().slice(0, 30) || 'My player'; cvStore(); cvUI(); if (e.type === 'change') setTimeout(function(){ again(); window.dispatchEvent(new CustomEvent('ppcanvas')); }, 300);   // after the tap that left the field: redrawing under the finger would lose it
      return true; }
    if (t.dataset && t.dataset.cvfile && e.type === 'change' && t.files[0]){
      var r = new FileReader(); r.onload = function(){ var d = null; try { var j = JSON.parse(r.result); if (j && j.kind === 'press-play-player') d = cvClean(j.design); } catch(x){}
        if (!d){ toast('That file is not a Press Play player design.'); return; } d.id = uid(); cvPutIn(d); again(); toast('“' + d.name + '” opened.'); };
      r.readAsText(t.files[0]); t.value = ''; return true;
    }
    return false;
  }
  function cvDesignsSheet(){
    var draw = function(){ var y = sheetBody.scrollTop; openSheet('Designs', '<div class="pc-dbox">' + cvDesignsHTML() + '</div><div class="pw-sh-h">Or a ready-made layout</div><div class="pw-sh-actions">' + [{ id:'classic', name:'Disc' }].concat(window.PPLayouts ? PPLayouts.list.filter(function(l){ return l.id !== 'mine'; }) : []).map(function(l){ return '<button type="button" class="pw-mini" data-lay="' + l.id + '">' + esc(l.name) + '</button>'; }).join('') + '</div><p class="pw-note">Your designs stay saved.</p>');
      sheetBody.querySelectorAll('[data-lay]').forEach(function(b){ b.addEventListener('click', function(){ cvLeave(); if (window.PPStudio) PPStudio.setOpt('aud', 'mode', b.dataset.lay); }); }); sheetBody.scrollTop = y;
      var box = sheetBody.firstChild; box.addEventListener('click', function(e){ cvDesignTap(e, box, draw); }); ['input', 'change'].forEach(function(n){ box.addEventListener(n, function(e){ cvDesignField(e, draw); }); }); };
    draw();
  }

  window.PPCanvas = { clean:cvClean,
    on: cvOn, edit: cvEdit, render: cvRender,
    room: function(on){ if (!cvEd || !!cvEd.room === !!on) return; cvEd.room = !!on; Object.assign(cvEd, cvStage()); cvRender(); },   // a sheet stands over the lower part (sideways: the right)
    // the quick bar's buttons while My player is on (null: the quick bar's own list)
    tools: function(){ return cvOn() ? cvToolIds() : null; },
    // a button was ticked or unticked in the player's menu (it is on the quick bar's list already): see that it shows here
    toggleTool: function(id, on){
      if (cvEd) return; var is = function(x){ return x.type === 'p-tool' && x.o.t === id; }, d = cvCur();
      if (!on) [d.up, d.side].forEach(function(a){ if (a) a.items = a.items.filter(function(x){ return !is(x); }); });
      else {
        cvOpenDraft(); var a = cvDraft, own = a.items.find(is), bar = a.items.find(function(x){ return x.type === 'p-bar'; });
        if (own) delete own.hide; else if (bar) delete bar.hide;
        else {   // no quick bar on this design yet: in the first free strip, from the bottom up
          var w = Math.min(a.rw - 32, 380), x = (a.rw - w) / 2, y = a.rh - 54;
          while (y > a.rh * .3 && a.items.some(function(q){ return !q.hide && q.type !== 'p-shape' && q.x < x + w && q.x + q.w > x && q.y < y + 42 && q.y + q.h > y; })) y -= 12;
          a.items.push({ id:uid(), type:'p-bar', o:{}, x:x, y:y > a.rh * .3 ? y : a.rh - 54, w:w, h:42, rows:1 });
        }
        cvCommit(); cvDraft = null;
      }
      cvStore(); cvRender(); window.dispatchEvent(new CustomEvent('ppcanvas'));
    },
    paint: function(Pd, Q){ return cvPaint(cvCur(), Pd, Q); },
    panel: { html:cvDesignsHTML, tap:cvDesignTap, field:cvDesignField }
  };
  new MutationObserver(function(){ if (cvEd && (!cvOn() || !body.hasAttribute('data-pl-player') || body.classList.contains('pl-video'))) cvLeave(); cvRender(); })
    .observe(body, { attributes:true, attributeFilter:['data-lsa-mode', 'data-pl-player'] });
  window.addEventListener('ppstudio', function(){
    if (cvOn()) cvRender();
    // picked in the layout studio with the player open: on to its own editor
    if (cvOn() && !cvEd && body.classList.contains('ls-open') && body.hasAttribute('data-pl-player') && !body.classList.contains('pl-video'))
      setTimeout(function(){ if (cvOn() && !cvEd && window.PPStudio){ window.PPStudio.close(); cvEdit(); } }, 0);
  });
