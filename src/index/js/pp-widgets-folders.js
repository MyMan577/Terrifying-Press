  // ===================== Folders, New and At a glance =====================
  // Folders: every song sorted into the folders it sits in on the phone (sub-folders kept), opened in place.
  //   Folders can be hidden (kept in 'ppHiddenFoldersV1', for every Folders widget) and pinned to Home as their own widget.
  // New: what was added lately, and what waits in New on this phone (Android). Also offered as a tile inside Folders.
  // At a glance: the time, the date and the library in one line, for the top of Home.
  var FOLD_HIDE_KEY = 'ppHiddenFoldersV1', NEW_KEY = '\u0001new';
  var foldAt = {}, foldShowHidden = {}, foldAll = {};   // per widget: open folder, hidden folders shown, every song shown
  function foldHidden(){ try { var a = JSON.parse(localStorage.getItem(FOLD_HIDE_KEY)); return Array.isArray(a) ? a : []; } catch(e){ return []; } }
  function foldSetHidden(path, on){
    var a = foldHidden().filter(function(p){ return p !== path; }); if (on) a.push(path);
    try { localStorage.setItem(FOLD_HIDE_KEY, JSON.stringify(a)); } catch(e){}
  }
  function isHiddenPath(path, hid){ var l = path.toLowerCase(); return hid.some(function(h){ h = h.toLowerCase(); return l === h || l.indexOf(h + '/') === 0; }); }
  // When a file came into the library: the time in its id (m_<ms>_ from the page, n_<base36 ms>_ from the phone's scan)
  function addedAt(t){
    var id = t.dbId || '', m = /^m_(\d{12,})_/.exec(id), n = /^n_([0-9a-z]+)_/.exec(id);
    var ms = m ? +m[1] : n ? parseInt(n[1], 36) : 0;
    return ms > 1e12 && ms < Date.now() + 864e5 ? ms : 0;
  }
  function agoText(ms){
    var d = Math.floor((Date.now() - ms) / 864e5);
    return d <= 0 ? 'Today' : d === 1 ? 'Yesterday' : d < 7 ? d + ' days ago' : d < 14 ? 'Last week' : Math.round(d / 7) + ' weeks ago';
  }
  function kindOk(t, kind){ return !t.stem && (kind === 'all' || (kind === 'video' ? t.kind === 'video' : t.kind !== 'video')); }
  function newIdx(o){
    var A = api(); if (!A) return [];
    var t = A.tracks(), since = Date.now() - (+o.days || 30) * 864e5, kind = o.kind || 'all', hid = foldHidden(), q = [];
    t.forEach(function(x, i){ var at = addedAt(x); if (at >= since && kindOk(x, kind) && !(hid.length && isHiddenPath(folderOf(x), hid))) q.push([at, i]); });
    return q.sort(function(a, b){ return b[0] - a[0]; }).map(function(x){ return x[1]; });
  }
  function waitingN(){ var A = api(); try { return A && A.found ? A.found().length : 0; } catch(e){ return 0; } }
  function folderOf(t){ var A = api(), f = A && A.trackFolder ? A.trackFolder(t) : (t.folder || ''); return String(f || '').replace(/^\/+|\/+$/g, ''); }

  // ---------- the folder tree ----------
  function foldTree(kind){
    var A = api(), t = A ? A.tracks() : [], root = { name:'', path:'', kids:{}, songs:[], n:0, arts:[] };
    t.forEach(function(x, i){
      if (!kindOk(x, kind)) return;
      var f = folderOf(x), parts = f ? f.split('/').filter(Boolean) : ['Other'], node = root;
      node.n++; if (x.artUrl && node.arts.length < 4) node.arts.push(x.artUrl);
      parts.forEach(function(p){
        var k = p.toLowerCase();
        if (!node.kids[k]) node.kids[k] = { name:p, path:(node.path ? node.path + '/' : '') + p, kids:{}, songs:[], n:0, arts:[] };
        node = node.kids[k]; node.n++; if (x.artUrl && node.arts.length < 4 && node.arts.indexOf(x.artUrl) < 0) node.arts.push(x.artUrl);
      });
      node.songs.push(i);
    });
    // A wrapper every song sits in ("Music", or the folder picked in a browser) is skipped
    var base = root;
    while (!base.songs.length && Object.keys(base.kids).length === 1) base = base.kids[Object.keys(base.kids)[0]];
    return { root: root, base: base };
  }
  function nodeAt(tree, path){
    if (!path) return tree.base;
    var node = tree.root, ok = true;
    path.split('/').forEach(function(p){ if (!ok) return; node = node.kids[p.toLowerCase()]; if (!node) ok = false; });
    return ok ? node : null;
  }
  function allSongs(node){ var q = node.songs.slice(); Object.keys(node.kids).forEach(function(k){ q = q.concat(allSongs(node.kids[k])); }); return q; }
  function kidsOf(node){
    return Object.keys(node.kids).map(function(k){ return node.kids[k]; })
      .sort(function(a, b){ return a.name.localeCompare(b.name, undefined, { numeric:true, sensitivity:'base' }); });
  }
  // ---------- how a folder looks (the widget's "Folder look", "Folder colour", "Size" settings) ----------
  // folder: a real folder, covers peeking out of it. open: the same, opened up with the covers fanned out.
  // stack: the covers piled up like records. square / circle: the covers as a grid.
  var SHAPES = [['folder','Folder'],['open','Open folder'],['stack','Stack'],['square','Square'],['circle','Circle']];
  function hue(s){ var h = 0; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h % 360; }
  function tint(o, name){
    if (o.tint === 'accent') return 'var(--accent)';
    if (o.tint === 'custom' && okCol(o.color)) return o.color;
    return 'hsl(' + hue(name.toLowerCase()) + ' 58% 54%)';   // each folder its own colour, the same every time
  }
  function folderArtHTML(o, arts, name, icon, n){
    var shape = SHAPES.some(function(x){ return x[0] === o.shape; }) ? o.shape : 'folder', pics = o.pics === false ? [] : arts;
    var count = o.count === false || n == null ? '' : '<span class="pwf-cnt">' + svg(icon === 'sparkle' ? 'sparkle' : 'music') + n + '</span>';
    if (shape === 'folder' || shape === 'open'){
      var paper = pics.length ? pics.slice(0, 3).map(function(a, i){ return '<img class="pwf-p pwf-p' + i + '" alt="" loading="lazy" decoding="async" src="' + esc(a) + '">'; }).join('')
        : '<i class="pwf-p pwf-p0"></i><i class="pwf-p pwf-p1"></i>';
      return '<div class="pwf-art pwf-fd pwf-' + shape + (pics.length ? '' : ' pwf-nopics') + '"><div class="pwf-fd-back"></div><div class="pwf-fd-pap">' + paper + '</div>' +
        '<div class="pwf-fd-front">' + (icon === 'sparkle' ? svg('sparkle') : '') + count + '</div></div>';
    }
    if (shape === 'stack'){
      var st = (pics.length ? pics.slice(0, 3) : [null, null, null]).map(function(a, i){ return a ? '<img class="pwf-s pwf-s' + i + '" alt="" loading="lazy" decoding="async" src="' + esc(a) + '">' : '<i class="pwf-s pwf-s' + i + '">' + (i === 0 ? svg(icon || 'music') : '') + '</i>'; }).reverse().join('');
      return '<div class="pwf-art pwf-stack">' + st + count + '</div>';
    }
    var inner = !pics.length ? svg(icon || 'folder') : pics.length < 4 ? '<img alt="" loading="lazy" decoding="async" src="' + esc(pics[0]) + '">'
      : pics.map(function(a){ return '<img alt="" loading="lazy" decoding="async" src="' + esc(a) + '">'; }).join('');
    return '<div class="pwf-art pwf-mo pwf-mo-' + (!pics.length ? 0 : pics.length < 4 ? 1 : 4) + (shape === 'circle' ? ' pwf-round' : '') + '">' + inner + count + '</div>';
  }
  function tileHTML(o, wid, node, hidden){
    return '<button type="button" class="pwf-tile' + (hidden ? ' pwf-hid' : '') + '" style="--pwf-c:' + esc(tint(o, node.name)) + '" data-pwf-open="' + esc(node.path) + '" data-pwf-w="' + esc(wid) + '">' + folderArtHTML(o, node.arts, node.name, 'folder', node.n) +
      '<span class="pwf-tn">' + esc(node.name) + '</span><span class="pwf-ts">' + node.n + (node.n === 1 ? ' file' : ' files') + (hidden ? ' · hidden' : '') + '</span></button>';
  }
  function newTileHTML(o, wid, n, w, arts){
    return '<button type="button" class="pwf-tile pwf-new" style="--pwf-c:var(--accent)" data-pwf-open="' + NEW_KEY + '" data-pwf-w="' + esc(wid) + '">' + folderArtHTML(o, arts, 'New', 'sparkle', n) +
      '<span class="pwf-tn">New</span><span class="pwf-ts">' + (n ? n + ' added lately' : 'Nothing lately') + (w ? ' · ' + w + ' waiting' : '') + '</span></button>';
  }
  function waitingHTML(w){
    return w ? '<button type="button" class="pwf-wait" data-pwf-inbox="1">' + svg('sparkle') + '<span><b>' + w + ' new file' + (w === 1 ? '' : 's') + ' on this phone</b><small>Waiting to be added. Tap to look through them.</small></span>' + svg('chevr') + '</button>' : '';
  }
  function songsHTML(wid, idxs, sub){
    var K = kit(), A = api(), t = A.tracks(), cur = A.currentIndex(), max = foldAll[wid] ? idxs.length : 40;
    if (!idxs.length) return '';
    return '<div class="ph-list pwf-songs" data-pw-q="' + idxs.join(',') + '">' + idxs.slice(0, max).map(function(i){
        return K.listRowHTML(t[i], i, 'pw', sub ? sub(t[i]) : subOf(t[i], i), i === cur); }).join('') + '</div>' +
      (idxs.length > max ? '<button type="button" class="pwf-more" data-pwf-all="' + esc(wid) + '">Show all ' + idxs.length + '</button>' : '');
  }
  // One Folders widget (or a single pinned folder: o.path) as it is now: the folder list, or one folder opened in place
  function foldersHTML(o, it, pinned){
    var K = kit(), A = api(); if (!K || !A) return '';
    var wid = it ? it.id : 'x', kind = o.kind || 'audio', tree = foldTree(kind), hid = foldHidden();
    var home = pinned ? nodeAt(tree, o.path) : tree.base;
    if (!home) return section(o.title || (o.path || '').split('/').pop() || 'Folder', '', '<div class="ph-empty">' + (o.path ? 'This folder has no ' + (kind === 'video' ? 'videos' : kind === 'all' ? 'files' : 'songs') + ' in your library now.' : 'Open a folder in the Folders widget and tap Pin to Home.') + '</div>');
    var at = foldAt[wid], title = o.title || (pinned ? home.name : 'Folders');
    if (at === NEW_KEY && !pinned){
      var q = newIdx({ days: o.days, kind: kind });
      return '<section class="ph-sec pwf"><div class="pwf-crumbs"><button type="button" class="pwf-back" data-pwf-open="" data-pwf-w="' + esc(wid) + '" aria-label="Back">' + svg('chevl') + '</button>' +
        '<button type="button" class="pwf-cr" data-pwf-open="" data-pwf-w="' + esc(wid) + '">' + esc(title) + '</button><span>›</span><b>New</b></div>' +
        waitingHTML(waitingN()) + (q.length ? songsHTML(wid, q, function(t){ return agoText(addedAt(t)); }) : '<div class="ph-empty">Nothing added in the last ' + (+o.days || 30) + ' days.</div>') + '</section>';
    }
    var node = at ? nodeAt(tree, at) : null;
    if (at && (!node || (home.path && at.toLowerCase().indexOf(home.path.toLowerCase()) !== 0))){ node = null; delete foldAt[wid]; }
    if (!node) node = home;
    var showHid = !!foldShowHidden[wid], kids = kidsOf(node), hidN = 0;
    var tiles = kids.map(function(k){ var h = isHiddenPath(k.path, hid); if (h){ hidN++; if (!showHid) return ''; } return tileHTML(o, wid, k, h); }).join('');
    var isHome = node === home, songs = isHome && !pinned && !home.path ? [] : node.songs, look = o.look || 'grid';
    if (isHome && !pinned && home.songs.length) songs = home.songs;
    var head;
    if (isHome){
      var newN = !pinned && o.newin ? newIdx({ days: o.days, kind: kind }).length : 0, w = !pinned && o.newin ? waitingN() : 0;
      if (!pinned && o.newin){ var nq = newIdx({ days: o.days, kind: kind }), ta = A.tracks(), na = [];
        nq.forEach(function(i){ if (ta[i].artUrl && na.length < 4) na.push(ta[i].artUrl); });
        tiles = newTileHTML(o, wid, newN, w, na) + tiles; }
      head = '<div class="ph-sec-head"><h2>' + esc(title) + '</h2><span class="ph-count">' + (kids.length - (showHid ? 0 : hidN) || '') + '</span><span class="ph-spacer"></span>' +
        (hidN ? '<button type="button" class="ph-link dim" data-pwf-showhid="' + esc(wid) + '">' + (showHid ? 'Done' : 'Hidden (' + hidN + ')') + '</button>' : '') +
        (pinned ? folderBtns(wid, node, isHiddenPath(node.path, hid), true) : '') + '</div>';
    } else {
      var crumbs = [], p = node;
      var parts = node.path.split('/'), from = home.path ? home.path.split('/').length : 0;
      for (var k = from; k < parts.length - 1; k++) crumbs.push('<span>›</span><button type="button" class="pwf-cr" data-pwf-open="' + esc(parts.slice(0, k + 1).join('/')) + '" data-pwf-w="' + esc(wid) + '">' + esc(parts[k]) + '</button>');
      var up = parts.length - 1 > from ? parts.slice(0, -1).join('/') : '';
      head = '<div class="pwf-crumbs"><button type="button" class="pwf-back" data-pwf-open="' + esc(up) + '" data-pwf-w="' + esc(wid) + '" aria-label="Back">' + svg('chevl') + '</button>' +
        '<button type="button" class="pwf-cr" data-pwf-open="" data-pwf-w="' + esc(wid) + '">' + esc(title) + '</button>' + crumbs.join('') + '<span>›</span><b>' + esc(node.name) + '</b></div>' +
        '<div class="pwf-bar"><span class="pwf-n">' + node.n + (node.n === 1 ? ' file' : ' files') + (kids.length ? ' · ' + kids.length + ' folder' + (kids.length === 1 ? '' : 's') : '') + '</span>' + folderBtns(wid, node, isHiddenPath(node.path, hid), false) + '</div>';
    }
    var body = (tiles ? '<div class="pwf-tiles pwf-' + look + ' pwf-sz-' + (o.size || 'm') + '">' + tiles + '</div>' : '') + songsHTML(wid, songs);
    if (!tiles && !songs.length) body = '<div class="ph-empty">' + (A.tracks().length ? 'No ' + (kind === 'video' ? 'videos' : kind === 'all' ? 'files' : 'songs') + ' here.' : 'Add files from the Library tab and they are sorted into their folders here.') + '</div>';
    return '<section class="ph-sec pwf">' + head + body + '</section>';
  }
  function folderBtns(wid, node, hidden, pinned){
    var d = ' data-pwf-path="' + esc(node.path) + '" data-pwf-w="' + esc(wid) + '"';
    return '<span class="pwf-acts"><button type="button" data-pwf-play="1"' + d + ' aria-label="Play all">' + svg('play') + '</button>' +
      '<button type="button" data-pwf-shuffle="1"' + d + ' aria-label="Shuffle">' + svg('shuffle') + '</button>' +
      (pinned ? '' : '<button type="button" data-pwf-pin="1"' + d + ' aria-label="Pin to Home" title="Pin to Home">' + svg('bookmark') + '</button>') +
      '<button type="button" data-pwf-hide="' + (hidden ? 0 : 1) + '"' + d + ' aria-label="' + (hidden ? 'Show this folder again' : 'Hide this folder') + '" title="' + (hidden ? 'Show this folder again' : 'Hide this folder') + '">' + svg(hidden ? 'eye' : 'eyeoff') + '</button></span>';
  }
  P.eyeoff = '<path d="M17.9 17.9A10 10 0 0 1 12 20C5 20 1 12 1 12a18 18 0 0 1 5.1-5.9M9.9 4.2A9 9 0 0 1 12 4c7 0 11 8 11 8a18 18 0 0 1-2.2 3.2"/><path d="M14.1 14.1a3 3 0 1 1-4.2-4.2"/><line x1="1" y1="1" x2="23" y2="23"/>';

  var KINDS = [['audio','Music'],['video','Videos'],['all','Everything']];
  var DAYS = [['7','A week'],['30','A month'],['90','3 months']];
  T.folders = { name:'Folders', icon:'folder', kind:'block', zones:['home','page'], desc:'All your songs in the folders they came from. Open them right here, hide the ones you don’t want',
    fields:[['title','Heading','text',''],['kind','Show','seg',KINDS],['look','Layout','seg',[['grid','Grid'],['row','Scrolling row'],['list','List']]],
            ['shape','Folder look','seg',SHAPES],['tint','Folder colour','seg',[['auto','Each its own'],['accent','Accent'],['custom','My colour']]],['color','My colour','color',''],
            ['size','Size','seg',[['s','Small'],['m','Medium'],['l','Large']]],['pics','Covers on the folders','toggle',true],['count','Show how many files','toggle',true],
            ['newin','“New” as the first folder','toggle',false],['days','New means added within','seg',DAYS]],
    render:function(o, c, ctx, it){ return foldersHTML(o, it, false); } };
  T.folder = { name:'A folder', icon:'folder', kind:'block', zones:['home','page'], desc:'One folder (pin it from the Folders widget)',
    fields:[['path','Folder','text',''],['title','Heading','text',''],['kind','Show','seg',KINDS],['look','Layout','seg',[['grid','Grid'],['row','Scrolling row'],['list','List']]],
            ['shape','Folder look','seg',SHAPES],['tint','Folder colour','seg',[['auto','Each its own'],['accent','Accent'],['custom','My colour']]],['color','My colour','color',''],
            ['size','Size','seg',[['s','Small'],['m','Medium'],['l','Large']]],['pics','Covers on the folders','toggle',true],['count','Show how many files','toggle',true]],
    render:function(o, c, ctx, it){ return foldersHTML(o, it, true); } };
  T.newsongs = { name:'New', icon:'sparkle', kind:'block', zones:['home','page'], desc:'What you added lately, and new files waiting on this phone',
    fields:[['title','Heading','text',''],['days','Added within','seg',DAYS],['kind','Show','seg',[['all','Everything'],['audio','Music'],['video','Videos']]],['style','Look','seg',ROW_STYLES],
            ['wait','Show files waiting on this phone','toggle',true],['hide','Hide when there is nothing new','toggle',false]],
    render:function(o, c){
      var K = kit(), A = api(); if (!K || !A) return '';
      var q = newIdx(o), w = o.wait === false ? 0 : waitingN(), t = A.tracks(), cur = A.currentIndex(), style = o.style || 'row';
      if (!q.length && !w && o.hide) return '';
      var mk = function(i){ return (style === 'list' ? K.listRowHTML : K.cardHTML)(t[i], i, 'pw', agoText(addedAt(t[i])), i === cur); };
      var shown = q.slice(0, 30);
      var inner = waitingHTML(w) + (!q.length ? '<div class="ph-empty">Nothing added in the last ' + (+o.days || 30) + ' days.</div>'
        : style === 'list' ? '<div class="ph-list">' + shown.map(mk).join('') + '</div>'
        : style === 'grid' ? '<div class="ph-row expanded ph-page-grid">' + shown.map(mk).join('') + '</div>'
        : '<div class="ph-row">' + shown.map(mk).join('') + '</div>');
      return section(o.title || 'New', q.length, inner, '', q.join(','));
    } };
  T.glance = { name:'At a glance', icon:'clock', kind:'box', zones:['home','page','player'], w:'full', desc:'The time, the date and your library in one place',
    fields:[['h12','12-hour clock','toggle',false],['secs','Show seconds','toggle',false],['date','Show the date','toggle',true],['lib','Show your library','toggle',true],['card','On a card','toggle',true]],
    render:function(o){
      return card(cardOn(o), '<div class="pwg" data-pw-live="glance" data-h12="' + (o.h12 ? 1 : 0) + '" data-secs="' + (o.secs ? 1 : 0) + '" data-date="' + (o.date === false ? 0 : 1) + '" data-lib="' + (o.lib === false ? 0 : 1) + '">' +
        '<div class="pwg-top"><div class="pwg-time"></div><div class="pwg-date"></div></div><div class="pwg-facts"></div></div>');
    },
    live:function(el, st){
      var d = st.now, h = d.getHours(), m = d.getMinutes(), h12 = el.dataset.h12 === '1';
      var tm = (h12 ? (h % 12 || 12) : pad(h)) + ':' + pad(m) + (el.dataset.secs === '1' ? '<i>:' + pad(d.getSeconds()) + '</i>' : '') + (h12 ? '<small>' + (h < 12 ? 'AM' : 'PM') + '</small>' : '');
      var day = d.toDateString();
      var sig = tm + '|' + day + '|' + (st.A ? st.A.tracks().length : 0) + '|' + waitingN();
      if (el._sig === sig) return; el._sig = sig;
      el.querySelector('.pwg-time').innerHTML = tm;
      var de = el.querySelector('.pwg-date');
      if (el.dataset.date === '1'){
        var wd = d.toLocaleDateString(undefined, { weekday:'long' }), md = d.toLocaleDateString(undefined, { day:'numeric', month:'long' });
        de.innerHTML = '<b>' + esc(wd) + '</b><span>' + esc(md) + '</span>';
      } else de.innerHTML = '';
      var f = el.querySelector('.pwg-facts');
      if (el.dataset.lib !== '1' || !st.A){ f.innerHTML = ''; return; }
      var t = st.A.tracks(), a = 0, v = 0, folders = {};
      t.forEach(function(x){ if (x.stem) return; if (x.kind === 'video') v++; else { a++; var fo = folderOf(x); if (fo) folders[fo.toLowerCase()] = 1; } });
      var newN = newIdx({ days: 7 }).length, w = waitingN(), fn = Object.keys(folders).length;
      var cell = function(n, l, act){ return '<span' + (act ? ' class="pwg-hot" role="button" tabindex="0" data-pwf-inbox="1"' : '') + '><b>' + n.toLocaleString() + '</b> ' + l + '</span>'; };
      f.innerHTML = cell(a, a === 1 ? 'song' : 'songs') + (v ? cell(v, v === 1 ? 'video' : 'videos') : '') + (fn ? cell(fn, fn === 1 ? 'folder' : 'folders') : '') +
        (newN ? cell(newN, 'new this week') : '') + (w ? cell(w, 'waiting', true) : '');
    } };

  // ---------- taps inside Folders and New ----------
  function foldRedraw(){ refreshAll(); }
  function foldSongsAt(wid, path){
    var it = findItem(wid), o = it ? it.o || {} : {}, tree = foldTree(o.kind || (it && it.type === 'newsongs' ? 'all' : 'audio'));
    var node = nodeAt(tree, path); return node ? allSongs(node) : [];
  }
  function findItem(wid){
    var hit = null;
    Object.keys(L.zones).forEach(function(z){ (L.zones[z] || []).forEach(function(x){ if (x && x.id === wid) hit = x; (x && x.kids || []).forEach(function(y){ if (y && y.id === wid) hit = y; }); }); });
    if (!hit && homeDef) homeDef.forEach(function(x){ if (x.id === wid) hit = x; });
    return hit;
  }
  function pinFolder(path, kind){
    var z = zoneItems('home', true); if (!z) return;
    if (z.some(function(x){ return x.type === 'folder' && x.o && x.o.path === path; })){ toast('That folder is already on Home.'); return; }
    var at = z.findIndex(function(x){ return x.type === 'folders'; });
    var item = { id:uid(), type:'folder', w:'full', o:{ path:path, kind:kind || 'audio' } };
    if (at >= 0) z.splice(at + 1, 0, item); else z.push(item);
    remember(); save(); toast('“' + path.split('/').pop() + '” is on Home now. Remove it in Edit layout.');
  }
  document.addEventListener('click', function(e){
    var b = e.target.closest && e.target.closest('[data-pwf-open], [data-pwf-play], [data-pwf-shuffle], [data-pwf-pin], [data-pwf-hide], [data-pwf-showhid], [data-pwf-all], [data-pwf-inbox]');
    if (!b || editing) return;
    e.preventDefault(); e.stopPropagation();
    var d = b.dataset, wid = d.pwfW, A = api();
    if (d.pwfInbox){ if (A && A.openFound) A.openFound(); return; }
    if (d.pwfShowhid){ foldShowHidden[d.pwfShowhid] = !foldShowHidden[d.pwfShowhid]; foldRedraw(); return; }
    if (d.pwfAll){ foldAll[d.pwfAll] = true; foldRedraw(); return; }
    if (d.pwfOpen != null){
      if (d.pwfOpen) foldAt[wid] = d.pwfOpen; else delete foldAt[wid];
      foldAll[wid] = false; foldRedraw();
      var box = document.querySelector('.pw-box[data-wid="' + wid + '"]');
      if (box){ var r = box.getBoundingClientRect(); if (r.top < 60) box.scrollIntoView({ block:'start', behavior:'smooth' }); }
      return;
    }
    var path = d.pwfPath || '';
    if (d.pwfPlay || d.pwfShuffle){ var q = foldSongsAt(wid, path); playQ(d.pwfShuffle ? shuffled(q) : q); return; }
    if (d.pwfPin){ var it = findItem(wid); pinFolder(path, it && it.o ? it.o.kind : 'audio'); foldRedraw(); return; }
    if (d.pwfHide != null){
      var on = d.pwfHide === '1'; foldSetHidden(path, on);
      if (on){ var fit = findItem(wid); if (!(fit && fit.type === 'folder')) delete foldAt[wid]; toast('“' + path.split('/').pop() + '” is hidden. Hidden (n) at the top of Folders shows it again.'); }
      foldRedraw();
    }
  }, true);
  document.addEventListener('keydown', function(e){ if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('.pwg-hot')){ e.preventDefault(); e.target.click(); } });

  // Once: a Home that was already arranged by hand gets At a glance (under the title), New and Folders (above the
  // Videos row). They can be removed again in Edit layout like any widget.
  (function(){
    try { if (localStorage.getItem('ppHomeV2')) return; localStorage.setItem('ppHomeV2', '1'); } catch(e){ return; }
    var z = L.zones.home; if (!Array.isArray(z)) return;
    var has = function(t){ return z.some(function(x){ return x && x.type === t; }); };
    var mk = function(t, o){ return { id:uid(), type:t, w:T[t].w, o:o || {} }; };
    if (!has('glance')){ var g = -1; z.forEach(function(x, i){ if (x && (x.type === 'title' || x.type === 'games' || x.type === 'tagline')) g = i; }); z.splice(g + 1, 0, mk('glance')); }
    var add = []; if (!has('newsongs')) add.push(mk('newsongs', { hide:true })); if (!has('folders')) add.push(mk('folders'));
    if (add.length){ var v = z.findIndex(function(x){ return x && (x.type === 'videos' || x.type === 'audio'); }); if (v < 0) v = z.length; z.splice.apply(z, [v, 0].concat(add)); }
    save(true);
  })();
