  var BUILTIN_ORDER = ['title','games','tagline','playground','tabs','hero','chips','videos','audio','history'];
  var NEW_ORDER = ['nowplaying','cover','seekbar','upnext','queue','queuecard','queuestrip','lyrics','singalong','stems','viz','volume','speed','trackinfo','stack','action','shufpl','mood','shortcuts','search','eq','sleeper','alarm','bookmarks','practice','level','sotd','onthisday','recap','bloopy','pet','game','guess','taptempo',
                   'clock','world','greeting','countdown','calendar','dayprog','stopwatch','focus','battery','todo','tally','dice','breathe','text','rotate','drawing','image','slides','stats','storage',
                   'recent','most','random','cont','genre','playlist','playlists','pltiles','tagchips','setting','setsec','spacer','divider'];

  function subOf(t){ return t.kind === 'video' ? (t.height ? t.height + 'p' : (t.ext || '').toUpperCase()) : ((t.artist && t.artist !== 'Unknown artist') ? t.artist : (t.ext || '').toUpperCase()); }
  // Home hands its lists over; other zones work them out the same way.
  function data(c){
    if (c && c.vidIdx) return { vid:c.vidIdx, aud:c.audIdx, hist:c.histAll, vidSub:subOf, audSub:subOf };
    var A = api(), K = kit(), t = A ? A.tracks() : [], vid = [], aud = [];
    t.forEach(function(x, i){ if (x.kind === 'video') vid.push(i); else if (!x.stem) aud.push(i); });
    var byId = new Map(t.map(function(x, i){ return [x.dbId, i]; }));
    var hist = (K ? K.history() : []).map(function(h){ return { h:h, i:byId.get(h.id) }; }).filter(function(x){ return x.i != null; });
    return { vid:vid, aud:aud, hist:hist, vidSub:subOf, audSub:subOf };
  }
  function section(title, n, inner, extra, q){
    return '<section class="ph-sec"' + (q ? ' data-pw-q="' + q + '"' : '') + '><div class="ph-sec-head"><h2>' + esc(title) + '</h2><span class="ph-count">' + (n || '') + '</span><span class="ph-spacer"></span>' + (extra || '') + '</div>' + inner + '</section>';
  }
  // A row of tracks in one of three looks. Built-in rows in the plain 'row' look use the Home screen's own markup.
  function trackRow(o, defTitle, idxs, src, subFn, opt, c){
    var K = kit(), A = api(); if (!K || !A) return '';
    var t = A.tracks(), cur = A.currentIndex(), title = o.title || defTitle;
    var style = o.style || (opt.builtin && c && c.ed === 'lite' ? 'list' : 'row');
    var max = o.max != null ? +o.max : (opt.builtin ? 0 : opt.max || 12);
    var shown = max > 0 ? idxs.slice(0, max) : idxs;
    var mk = function(i){ return (style === 'list' ? K.listRowHTML : K.cardHTML)(t[i], i, src, subFn(t[i], i), i === cur); };
    if (opt.builtin && style === 'row' && !o.title && !(max > 0))
      return K.sectionHTML(opt.builtin, title, idxs.map(mk), opt.empty, opt.extra);
    var q = src === 'pw' ? idxs.join(',') : '';
    var more = opt.builtin && idxs.length > shown.length ? '<button type="button" class="ph-link" data-act="sec-open" data-sec="' + opt.builtin + '">See all</button>' : '';
    var inner = !shown.length ? '<div class="ph-empty">' + opt.empty + '</div>'
      : style === 'list' ? '<div class="ph-list">' + shown.map(mk).join('') + '</div>'
      : style === 'grid' ? '<div class="ph-row expanded ph-page-grid">' + shown.map(mk).join('') + '</div>'
      : '<div class="ph-row">' + shown.map(mk).join('') + '</div>';
    return section(title, idxs.length, inner, (opt.extra || '') + more, q);
  }
  // For widgets whose "On a card" setting is on unless switched off.
  function cardOn(o){ return Object.assign({}, o, { card: o.card !== false }); }
  function card(o, inner){
    return '<div class="pw-cardwrap' + (o.card ? ' pw-card' : '') + ' pw-al-' + (o.align || 'left') + '">' + inner + '</div>';
  }

  // ---------- defaults (what each zone looks like before the user changes it) ----------
  function homeDefault(){
    var ed = window.__ppEdition ? window.__ppEdition() : '';
    var order = ['title','games'];
    if (ed) order.push('tagline');
    if (ed === 'playground') order.push('playground');
    order.push('tabs');
    if (ed === 'lite' || ed === 'premium' || ed === 'focus') order.push('hero');
    if (ed === 'plus') order.push('chips');
    order.push('videos','audio');
    if (ed !== 'lite') order.push('history');
    return order.map(function(type){ return { id:uid(), type:type, w:T[type].w, o:{} }; });
  }
  function pageDefault(name){
    return [{ id:uid(), type:'title', w:'full', o:{ text:name } }, { id:uid(), type:'greeting', w:'full', o:{} },
            { id:uid(), type:'clock', w:'half', o:{ card:true } }, { id:uid(), type:'action', w:'half', o:{ action:'shuffleall' } },
            { id:uid(), type:'nowplaying', w:'full', o:{} }, { id:uid(), type:'random', o:{} }];
  }
  function zoneItems(zone, create){
    if (!L.zones[zone] && create) L.zones[zone] = zone === 'home' ? homeDefault() : zone.indexOf('page:') === 0 ? pageDefault('My page') : [];
    // Library, Settings and Pendulum always have their own parts (checked when drawn, never halfway through a change)
    if (SCREEN_PARTS[zone] && (!create || !L.zones[zone])) partsFix(zone);
    var z = L.zones[zone];
    if (!z) return null;
    // Drop any broken entries (an empty slot from an older drag bug) so they can't stop the layout drawing.
    for (var i = z.length - 1; i >= 0; i--){
      var it = z[i];
      if (!it || typeof it !== 'object' || !it.type) z.splice(i, 1);
      else if (it.kids){ if (!Array.isArray(it.kids)) it.kids = []; else it.kids = it.kids.filter(function(k){ return k && typeof k === 'object' && k.type; }); }
    }
    return z;
  }

  // ---------- rendering a zone ----------
  var editing = null;   // what is being edited: a zone, or 'player' (both player areas at once)
  var edZone = null;    // the zone in that session that taps, Add and settings act on
  var EDIT_GROUPS = { player: ['player-top', 'player'], library: ['library', 'lib-mid'], playlists: ['playlists', 'pls-mid'],
    settings: ['set-top', 'set-play', 'set-lib', 'set-look', 'set-data', 'set-fun'], pendulum: ['pend-top'] };
  // Song size (Customize > Layout): scales the rows in the Library and on the Home playlist page.
  function songSize(){ try { return localStorage.getItem('ppSongSize') || 'm'; } catch(e){ return 'm'; } }
  function setSongSize(v){
    try { if (v === 'm') localStorage.removeItem('ppSongSize'); else localStorage.setItem('ppSongSize', v); } catch(e){}
    if (v === 'm') document.body.removeAttribute('data-song-size'); else document.body.setAttribute('data-song-size', v);
  }
  setSongSize(songSize());
  function zonesOf(ed){ return EDIT_GROUPS[ed] || [ed]; }
  function isEd(zone){ return !!editing && zonesOf(editing).indexOf(zone) >= 0; }
  function okCol(v){ return typeof v === 'string' && /^#[0-9a-f]{3,8}$/i.test(v) ? v : ''; }
  function okImg(v){ return typeof v === 'string' && v.indexOf('data:image/') === 0 ? v : ''; }
  var RAD = { '0':0, s:8, m:16, l:24, xl:34 };
  var TZ = { xs:0.8, s:0.9, l:1.15, xl:1.3, xxl:1.5 };   // "Text size" for a whole widget
  // The look every widget can have (Settings > "Every widget"): what is behind it, corners, room inside, text colour,
  // height, and what a tap or a long press does. Used for boxes and for the pages of a stack.
  function styleOf(o){
    var cls = '', st = [], data = '';
    if (o.bx) cls += ' pw-bx-' + o.bx;
    if ((o.bx === 'color' || o.bx === 'gradient') && okCol(o.bxc)) st.push('--pw-bxc:' + o.bxc);
    if (o.bx === 'gradient' && okCol(o.bxc2)) st.push('--pw-bxc2:' + o.bxc2);
    if (o.bx === 'cover') st.push('--pw-bxd:' + ((o.bxd != null ? +o.bxd : 35) / 100), '--pw-bxb:' + (o.bxb === '0' ? 0 : +o.bxb || 14) + 'px');
    if (o.bx === 'image'){ if (okImg(o.bxi)) st.push('--pw-bxi:url("' + o.bxi + '")'); st.push('--pw-bxd:' + ((o.bxd != null ? +o.bxd : 35) / 100)); }
    if (o.rad != null && RAD[o.rad] != null){ cls += ' pw-rad'; st.push('--pw-rad:' + RAD[o.rad] + 'px'); }
    if (o.pad) cls += ' pw-pad-' + o.pad;
    if (okCol(o.fg)){ cls += ' pw-fg'; st.push('--pw-fg:' + o.fg); }
    if (+o.minh > 0) st.push('min-height:' + Math.min(600, +o.minh) + 'px');
    var F = window.__ppFonts, fcss = o.font && F ? F.css(o.font) : '';
    if (fcss){ cls += ' pw-font'; st.push('--pw-font:' + fcss); }
    if (TZ[o.tz]){ cls += ' pw-tz'; st.push('--pw-tz:' + TZ[o.tz]); }
    if (o.bd && ['thin','thick','accent','dashed'].indexOf(o.bd) >= 0){ cls += ' pw-bd-' + o.bd; if (okCol(o.bdc)) st.push('--pw-bdc:' + o.bdc); }
    if (o.sh && ['soft','deep','glow'].indexOf(o.sh) >= 0) cls += ' pw-sh-' + o.sh;
    if (o.op != null && +o.op < 100) st.push('opacity:' + Math.max(0.15, +o.op / 100));
    if (+o.tilt) st.push('rotate:' + Math.max(-12, Math.min(12, +o.tilt)) + 'deg');
    if (o.an && ['fade','pop','float','pulse','wiggle'].indexOf(o.an) >= 0) cls += ' pw-an-' + o.an;
    if (o.caps) cls += ' pw-caps';
    if (o.tsh) cls += ' pw-tsh';
    if (o.va === 'top' || o.va === 'bottom') cls += ' pw-va-' + o.va;
    if (o.tap && ACTIONS[o.tap]){ cls += ' pw-tappable'; data += ' data-pw-tap="' + esc(o.tap) + '"' + (o.tpage ? ' data-pw-tpage="' + esc(o.tpage) + '"' : ''); }
    if (o.hold && ACTIONS[o.hold]) data += ' data-pw-hold="' + esc(o.hold) + '"' + (o.hpage ? ' data-pw-hpage="' + esc(o.hpage) + '"' : '');
    return { cls: cls, style: st.length ? ' style="' + esc(st.join(';')) + '"' : '', data: data };
  }
  function itemHTML(it, c, ctx){
    var def = T[it.type]; if (!def) return '';
    var html = '';
    try { html = def.render(it.o || {}, c, ctx, it) || ''; } catch(e){ html = '<div class="ph-empty">This widget hit a problem: ' + esc(e.message) + '</div>'; }
    return html;
  }
  function renderZone(zone, c){
    setTimeout(liveSoon, 0);   // live widgets fill in (and stacks go back to their page) as soon as the zone is on screen
    var items = zoneItems(zone, false) || [], ctx = { zone: zone.indexOf('page:') === 0 ? 'page' : zone };
    var rows = [], row = null, fill = 0, parts = SCREEN_PARTS[zone];
    items.forEach(function(it){
      var away = it.type === 'part' && it.o && it.o.src && it.o.src !== zone;   // a part brought here from another screen
      if (it.type === 'part' && !away){ var pd = parts && partDef(zone, it.o && it.o.key); if (pd){ rows.push({ part:pd }); row = null; } return; }
      if (away && !partKnown(it.o.src, it.o.key)) return;
      var def = T[it.type]; if (!def) return;
      var html = itemHTML(it, c, ctx);
      if (!html && !editing) return;
      if (!html) html = '<div class="pw-hidden-note">' + esc(def.name) + ' (shows only when there is something to show)</div>';
      var w = def.kind === 'block' ? 'full' : (it.w || def.w || 'full'), size = W_SIZE[w] || 1;
      var o = it.o || {}, sty = def.kind === 'box' ? styleOf(o) : { cls: o.when ? ' pw-when-' + o.when : '', style: '', data: '' };
      if (def.kind === 'box' && o.when) sty.cls += ' pw-when-' + o.when;
      var boxHTML = '<div class="pw-box pw-w-' + w + ' pw-k-' + def.kind + ' pw-t-' + it.type + sty.cls + (editing ? ' pw-ed' : '') + '" data-wid="' + it.id + '"' + sty.style + (editing ? '' : sty.data) + '>' + html +
        (editing ? '<div class="pw-shield" data-pw-edit="' + it.id + '"></div><div class="pw-tools">' +
          '<span class="pw-grip" data-pw-drag="' + it.id + '">' + svg('grip') + '</span><span class="pw-tname">' + esc(away ? partLabel(it.o.src, it.o.key) : def.name) + (it.kids ? ' (' + it.kids.length + ')' : '') + '</span>' +
          '<button type="button" data-pw-rszw="' + it.id + '" aria-label="Resize">' + svg('expand') + '</button>' +
          (away ? '' : '<button type="button" data-pw-edit="' + it.id + '" aria-label="Settings">' + svg('gear') + '</button>') +
          (away && partEssential(it.o.src, it.o.key) ? '<span class="pw-lockic" title="Always kept" aria-label="Always kept">' + svg('lock') + '</span>'
                : '<button type="button" data-pw-del="' + it.id + '" aria-label="Remove">' + svg('x') + '</button>') + '</div>' : '') + '</div>';
      if (def.kind === 'block'){ rows.push({ block:true, html:[boxHTML] }); row = null; return; }
      if (!row || fill + size > 1.001){ row = { block:false, html:[] }; rows.push(row); fill = 0; }
      row.html.push(boxHTML); fill += size;
    });
    // a screen whose parts are in the list: rows and parts are put in order with CSS (see SCREEN_PARTS)
    var n = 0, css = [], placed = {};
    var out = rows.map(function(r){
      n++;
      if (r.part){ placed[r.part[0]] = 1; css.push(r.part[2] + (r.part[4] ? ', ' + r.part[4] : '') + '{order:' + n + '!important}'); return ''; }
      return '<div class="pw-row' + (r.block ? ' pw-row-block' : ' pw-row-box') + '"' + (parts ? ' style="order:' + n + '"' : '') + '>' + r.html.join('') + '</div>'; }).join('');
    if (parts){ parts.forEach(function(d){ if (!placed[d[0]]) css.push(d[2] + (d[4] ? ', ' + d[4] : '') + '{display:none!important}'); }); partStyle(zone, css); }
    var ed = isEd(zone), multi = ed && !parts && (zonesOf(editing).length > 1 || zone === 'video');
    setTimeout(adoptParts, 0);
    if (ed) out += '<button type="button" class="pw-add-big' + (multi ? ' pw-add-slim' : '') + '" data-pw-add="1"' + (parts ? ' style="order:' + (n + 1) + '"' : '') + '>' + svg('plus') + (multi ? 'Add here' : 'Add a widget') + '</button>';
    if (multi) out = '<div class="pw-zone-label">' + esc(zoneName(zone)) + '</div>' + out;
    return '<div class="pw-zone' + (ed ? ' pw-zone-ed' : '') + '" data-zone="' + esc(zone) + '">' + out + '</div>';
  }

  // ---------- live widgets ----------
  // Any element with data-pw-live="<type>" is kept up to date by T[<type>].live(el, state): twice a second, and
  // straight away when the song, play/pause or the lyrics line changes. The timer stops when no live widget is left.
  var tick = null, soonRaf = 0;
  function pad(n){ return (n < 10 ? '0' : '') + n; }
  function liveState(){
    var A = api(), K = kit(), i = A ? A.currentIndex() : -1, t = A && i >= 0 ? A.tracks()[i] : null;
    var pb = document.getElementById('play-btn');
    return { now: new Date(), A: A, K: K, W: A && A.w ? A.w : null, i: i, t: t, has: !!(K && K.hasTrack() && t),
             playing: !!(pb && pb.getAttribute('aria-label') === 'Pause') };
  }
  function liveUpdate(){
    var live = document.querySelectorAll('[data-pw-live]'); if (!live.length) return 0;
    var st = liveState();
    live.forEach(function(el){
      var d = T[el.dataset.pwLive];
      if (d && d.live){ try { d.live(el, st); } catch(e){ console.error(e); } }
    });
    return live.length;
  }
  function liveSoon(){ if (!soonRaf) soonRaf = requestAnimationFrame(function(){ soonRaf = 0; liveUpdate(); }); }
  function startTick(){
    if (tick) return;
    tick = setInterval(function(){
      if (document.visibilityState !== 'visible') return;
      if (!liveUpdate()){ clearInterval(tick); tick = null; }
    }, 500);
  }
  // Changes the widgets should show without waiting for the next tick (works for the native player too: these are
  // the page's own title, play button and lyrics line, which every player path updates).
  (function(){
    if (typeof MutationObserver !== 'function') return;
    var mo = new MutationObserver(liveSoon);
    document.addEventListener('pp-queue', liveSoon);   // the queue changed (added, moved, removed)
    ['np-title', 'np-artist'].forEach(function(id){ var e = document.getElementById(id); if (e) mo.observe(e, { childList:true, characterData:true, subtree:true }); });
    var pb = document.getElementById('play-btn'); if (pb) mo.observe(pb, { attributes:true, attributeFilter:['aria-label'] });
    var ly = document.getElementById('lyrics-overlay'); if (ly) mo.observe(ly, { childList:true, subtree:true, attributes:true, attributeFilter:['class'] });
  })();
  function fmtT(sec){ sec = Math.max(0, Math.round(sec || 0)); var h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), x = sec % 60; return (h ? h + ':' + pad(m) : m) + ':' + pad(x); }
  function setText(el, v){ if (el && el.textContent !== v) el.textContent = v; }
  // Shrinks one line of text until it fits its box (wide fonts, big text sizes). Redone when the box, the text length or its width changes.
  function fitText(el){
    var key = el.clientWidth + ':' + el.textContent.length + ':' + el.scrollWidth; if (!el.clientWidth || el._fit === key) return;
    el.style.fontSize = ''; el._fit = key;
    for (var n = 0, over = el.scrollWidth / el.clientWidth; over > 1.01 && n < 6; n++, over = el.scrollWidth / el.clientWidth)
      el.style.fontSize = (parseFloat(getComputedStyle(el).fontSize) / (el.currentCSSZoom || 1) / over * 0.97).toFixed(1) + 'px';
    el._fit = el.clientWidth + ':' + el.textContent.length + ':' + el.scrollWidth;   // a font that loads later changes the width: fit again
  }
  // A widget that has nothing to show this moment (no lyrics, no bookmarks...) can hide its whole box.
  function liveHide(el, hide){ var b = el.closest('.pw-box, .pw-stk-pg'); if (b) b.classList.toggle('pw-live-hide', !!hide && !editing); }

  // ---------- stacks: several widgets in one place, swiped through ----------
  function stackDots(stk){
    var tr = stk.querySelector('.pw-stk-tr'), dots = stk.querySelectorAll('.pw-stk-dots i'); if (!tr || !dots.length) return;
    var n = Math.round(tr.scrollLeft / Math.max(1, tr.clientWidth));
    dots.forEach(function(d, i){ d.classList.toggle('on', i === n); });
  }
  document.addEventListener('scroll', function(e){
    var tr = e.target; if (!tr.classList || !tr.classList.contains('pw-stk-tr')) return;
    stackDots(tr.parentNode);
    var box = tr.closest('[data-wid]'); if (box && tr.clientWidth) STK_PAGE[box.dataset.wid] = Math.round(tr.scrollLeft / tr.clientWidth);
  }, true);
  ['pointerdown', 'touchstart'].forEach(function(ev){
    document.addEventListener(ev, function(e){ var stk = e.target.closest && e.target.closest('.pw-stk'); if (stk) stk._pwTouched = Date.now(); }, { capture:true, passive:true });
  });
  // a tap on a dot goes to that page; a tap on a fidget page's edge goes one page along
  document.addEventListener('click', function(e){
    var b = e.target.closest && e.target.closest('.pw-stk [data-stk-go], .pw-stk [data-stk-to]'); if (!b || editing) return;
    var stk = b.closest('.pw-stk'), tr = stk.querySelector('.pw-stk-tr'); if (!tr) return;
    var n = tr.children.length, cur = Math.round(tr.scrollLeft / Math.max(1, tr.clientWidth));
    var to = b.dataset.stkTo != null ? +b.dataset.stkTo : cur + (+b.dataset.stkGo);
    to = Math.max(0, Math.min(n - 1, to)); stk._pwTouched = Date.now();
    tr.scrollTo({ left: to * tr.clientWidth, behavior: 'smooth' });
    e.preventDefault(); e.stopPropagation();
  }, true);

  // ---------- zones on screen ----------
  var homeEl = document.getElementById('pl-home');
  function renderHome(c){ lastHomeCtx = c; startTick(); setTimeout(liveUpdate, 0); return renderZone('home', c); }
  var lastHomeCtx = null;

  // Pages the user makes, each opened from a tab or a button.
  var pageEl = document.createElement('div'); pageEl.id = 'pw-page'; pageEl.setAttribute('aria-label', 'Page'); body.appendChild(pageEl);
  var openPageId = null;
  function pageById(id){ return L.pages.find(function(p){ return p.id === id; }); }
  function openPage(id){
    if (id !== POMO_ID && !pageById(id)){ toast('That page no longer exists.'); return; }
    if (id === POMO_ID && PEND_OFF){ pendLite(); return; }
    var K = kit(); if (K && K.on() && K.view() !== 'home'){ K.setView('home'); }
    openPageId = id; body.setAttribute('data-pw-page', id);
    renderPage(); pageEl.scrollTop = 0; syncTabs();
  }
  function closePage(){
    if (!openPageId) return;
    openPageId = null; body.removeAttribute('data-pw-page'); pageEl.innerHTML = ''; syncTabs(); poWake();
  }
  function renderPage(){
    if (!openPageId) return;
    if (openPageId === POMO_ID){ pomoPage(pageEl); poWake(); return; }   // Press Play Pendulum (pp-widgets-pendulum.js)
    var top = pageEl.scrollTop;
    var editingThis = editing === 'page:' + openPageId, empty = !(L.zones['page:' + openPageId] || []).length;
    pageEl.innerHTML = renderZone('page:' + openPageId, null) +
      (empty && !editingThis ? '<div class="pw-page-empty">' + svg('page') + '<b>This page is empty</b><span>Long-press an empty spot here, or use Your pages in Customize, to add a clock, buttons, rows of videos and more.</span></div>' : '');
    pageEl.scrollTop = top;
    if (kit()) kit().observe(pageEl);
    startTick(); liveUpdate();
  }

  // The music player has two areas: one at the top under the title, one just above the controls. Both are
  // empty (and take no room) until something is put in them; the cover shrinks to make room for what is.
  var playerZoneEl = document.createElement('div'); playerZoneEl.id = 'pw-player-zone';
  (function(){ var col = document.getElementById('controls-col'), np = document.getElementById('now-playing'); if (col && np) col.insertBefore(playerZoneEl, np); })();
  var playerTopEl = document.createElement('div'); playerTopEl.id = 'pw-player-top'; body.appendChild(playerTopEl);
  // Over a video: fades in and out with the controls (or stays), at the top or the bottom.
  var videoZoneEl = document.createElement('div'); videoZoneEl.id = 'pw-video-zone'; body.appendChild(videoZoneEl);
  if (typeof ResizeObserver === 'function') new ResizeObserver(function(){
    body.style.setProperty('--pw-top-h', (body.classList.contains('pw-has-player-top') ? Math.ceil(playerTopEl.getBoundingClientRect().height) : 0) + 'px');
  }).observe(playerTopEl);
  function fillZone(el, zone, cls){
    var items = zoneItems(zone, false), has = !!(items && items.length) || isEd(zone);
    body.classList.toggle(cls, has);
    el.innerHTML = has ? renderZone(zone, null) : '';
    if (!has) body.style.setProperty(zone === 'player-top' ? '--pw-top-h' : '--pw-none', '0px');
    return has;
  }
  // The Library tab: an area at the top of the list, above the Add / Sort buttons. Takes no room until used.
  var libZoneEl = document.createElement('div'); libZoneEl.id = 'pw-lib-zone';
  (function(){ var pane = document.getElementById('sidebar-pane-playlist'), ar = document.getElementById('action-row'); if (pane) pane.insertBefore(libZoneEl, ar && ar.parentNode === pane ? ar : pane.firstChild); })();
  function renderLibrary(){ if (fillZone(libZoneEl, 'library', 'pw-has-lib-zone')){ var K = kit(); if (K) K.observe(libZoneEl); startTick(); liveUpdate(); } }
  // ---- areas between rows: partway down the Library list, among the playlists, and between the Settings groups ----
  // The Library list and the Playlists page are redrawn from scratch often, so each area is one element that is put
  // back after the chosen row whenever its list is redrawn (watched with a MutationObserver on the list itself).
  var MID = {
    'lib-mid': { list: function(){ return document.getElementById('playlist'); }, item: '.track', def: 3 },
    'pls-mid': { list: function(){ var h = document.getElementById('pl-home'); if (!h || body.dataset.plView !== 'playlists') return null; var p = h.querySelector('.ph-pl'); return p ? p.parentNode : null; }, item: '.ph-pl', def: 2 }
  };
  var midEls = {};
  function midAfter(z){ var o = (L.zopt && L.zopt[z]) || {}; return o.after != null ? Math.max(0, +o.after) : MID[z].def; }
  function placeMid(z){
    var el = midEls[z], m = MID[z], list = m.list();
    var has = !!((zoneItems(z, false) || []).length) || isEd(z);
    if (!list || !has){ if (el && el.parentNode && (!list || el.parentNode !== list || !has)) el.remove(); return; }
    var rows = list.querySelectorAll(':scope > ' + m.item), n = midAfter(z), ref = n <= 0 ? rows[0] || null : rows[n] || null;
    if (n > 0 && !rows[n - 1]) ref = null;
    // already in place (checking only what comes after it: a list with no rows can still hold other things, like its empty note)
    if (el.parentNode === list && el.nextElementSibling === ref) return;
    list.insertBefore(el, ref);
  }
  function renderMid(z, force){
    var el = midEls[z]; if (!el){ el = midEls[z] = document.createElement('div'); el.className = 'ls-slot ls-mid'; el.dataset.slot = z; }
    var has = !!((zoneItems(z, false) || []).length) || isEd(z);
    if (has && (force || !el.firstChild || el.dataset.sig !== sigN + ':' + (editing || ''))){ el.innerHTML = renderZone(z, null); el.dataset.sig = sigN + ':' + (editing || ''); var K = kit(); if (K) K.observe(el); startTick(); liveUpdate(); }
    if (!has) el.innerHTML = '';
    placeMid(z);
  }
  function renderMids(){ renderMid('lib-mid', true); renderMid('pls-mid', true); }
  (function(){
    if (typeof MutationObserver !== 'function') return;
    var pl = document.getElementById('playlist'), home = document.getElementById('pl-home');
    if (pl) new MutationObserver(function(){ renderMid('lib-mid'); }).observe(pl, { childList:true });
    if (home) new MutationObserver(function(){ renderMid('pls-mid'); }).observe(home, { childList:true });
  })();
  // Settings: one area at the top and one after each group. They sit inside each group (after its card), so the
  // groups keep their order and the Arrange list's place-by-position rules still match.
  var SET_ZONES = ['set-top', 'set-play', 'set-lib', 'set-look', 'set-data', 'set-fun'], setEls = {};
  function renderSettingsZones(){
    var S = window.__ppSettings, root = document.getElementById('pp-sg-root'); if (!S || !root) return;
    SET_ZONES.forEach(function(z){
      var el = setEls[z]; if (!el){ el = setEls[z] = document.createElement('div'); el.className = 'ls-slot ls-set-slot'; el.dataset.slot = z; }
      var host = z === 'set-top' ? null : S.wrap(z.slice(4));
      var has = !!((zoneItems(z, false) || []).length) || isEd(z);
      if (z === 'set-top'){ if (el.nextSibling !== root || el.parentNode !== root.parentNode) root.parentNode.insertBefore(el, root); }
      else if (host && el.parentNode !== host) host.appendChild(el);
      el.hidden = !has;
      el.innerHTML = has ? renderZone(z, null) : '';
      // a group with only widgets still shows, so its widgets do too
      if (host && has && host.hidden) el.classList.add('ls-orphan'); else el.classList.remove('ls-orphan');
    });
    startTick(); liveUpdate();
  }

  function renderPlayer(){
    var a = fillZone(playerZoneEl, 'player', 'pw-has-player-zone'), b = fillZone(playerTopEl, 'player-top', 'pw-has-player-top');
    if (a || b){ startTick(); liveUpdate(); }
    renderVideo();
  }
  function videoOpt(){ var o = (L.zopt && L.zopt.video) || {}; return { pos: o.pos === 'bottom' ? 'bottom' : 'top', show: o.show === 'always' ? 'always' : 'ui' }; }
  function renderVideo(){
    var vo = videoOpt();
    videoZoneEl.className = 'pw-vz-' + vo.pos + ' pw-vz-' + vo.show;
    if (fillZone(videoZoneEl, 'video', 'pw-has-video-zone')){ startTick(); liveUpdate(); }
  }
  // Touching something in the overlay keeps the controls (and so the overlay) up, like touching the controls does.
  videoZoneEl.addEventListener('pointerdown', function(){ if (!editing && window.__ppTap) window.__ppTap(); }, true);
  function videoAreaSheet(){
    var vo = videoOpt(), seg = function(k, label, opts){ return '<div class="pw-f"><label>' + label + '</label><div class="pw-seg" data-vo="' + k + '">' +
      opts.map(function(x){ return '<button type="button" data-v="' + x[0] + '"' + (vo[k] === x[0] ? ' class="on"' : '') + '>' + x[1] + '</button>'; }).join('') + '</div></div>'; };
    openSheet('Over the video', '<p class="pw-note">Where these widgets sit on a playing video.</p>' +
      seg('pos', 'Where', [['top','Top'],['bottom','Above the controls']]) + seg('show', 'Show them', [['ui','With the controls'],['always','All the time']]));
    sheetBody.querySelectorAll('[data-vo] button').forEach(function(b){ b.addEventListener('click', function(){
      remember(); L.zopt = L.zopt || {}; L.zopt.video = L.zopt.video || {}; L.zopt.video[b.parentNode.dataset.vo] = b.dataset.v; save(); renderVideo(); videoAreaSheet(); }); });
  }

  // ---------- arranging the app's own rows of buttons and sections ----------
  // Each group is a row of existing elements. They are never moved in the page: CSS `order` puts them in the
  // chosen order and `display:none` hides them, so every bit of code that finds them keeps working.
  // Item: [key, label, selector, canHide]. Keys are also the ids older versions stored in L.hide.
  var PL = 'body.player-layout[data-pl-player]:not(.pl-video) #controls-col > ';
  var VT = function(id){ return '#video-tools > :is(#' + id + ', :has(#' + id + '))'; };
  var GROUPS = [
    { id:'rows', name:'Player rows', note:'The order of the rows on the music player page.', items:[
      ['now-playing','Title & artist', PL + '#now-playing', true], ['pw-player-zone','Your widgets', PL + '#pw-player-zone', false],
      ['seek-row','Seek bar', PL + '#seek-row', true], ['transport','Main buttons', PL + '#transport', false],
      ['extra-transport','Tools row', PL + '#extra-transport', true], ['controls-footer','Volume row', PL + '#controls-footer', true]] },
    { id:'transport', name:'Main buttons', note:'Play / pause always stays.', items:[
      ['shuffle-btn','Shuffle','#transport > #shuffle-btn', true], ['prev-btn','Previous','#transport > #prev-btn', true],
      ['play-btn','Play / pause','#transport > #play-btn', false], ['next-btn','Next','#transport > #next-btn', true],
      ['repeat-btn','Repeat','#transport > #repeat-btn', true]] },
    { id:'tools', name:'Tools row', note:'Hide tools here. To change their order or move them into the menu, use the player’s own menu (☰ > edit quick bar).', noOrder:true, items:[
      ['speed-btn','Speed','#speed-btn', true], ['extras-btn','Bookmarks & lyrics','#extras-btn', true], ['ab-loop-btn','A-B loop','#ab-loop-btn', true],
      ['cutter-btn','Trim & clip','#cutter-btn', true], ['sleep-btn','Sleep timer','#sleep-btn', true]] },
    { id:'video', name:'Video buttons', note:'The buttons over a playing video.', items:[
      ['subtitle-btn','Subtitles', VT('subtitle-btn'), true], ['filter-btn','Filters', VT('filter-btn'), true], ['pip-btn','Picture-in-picture', VT('pip-btn'), true],
      ['to-audio-btn','Switch to audio', VT('to-audio-btn'), true], ['rotate-btn','Rotate', VT('rotate-btn'), true], ['fullscreen-btn','Fullscreen', VT('fullscreen-btn'), true]] },
    { id:'mini', name:'Mini player', note:'The bar above the tabs while something plays.', items:[
      ['pl-mini-art','Cover','#pl-mini > #pl-mini-art', true], ['pl-mini-text','Title','#pl-mini > #pl-mini-text', false],
      ['pl-mini-prev','Previous','#pl-mini > #pl-mini-prev', true], ['pl-mini-play','Play / pause','#pl-mini > #pl-mini-play', false],
      ['pl-mini-next','Next','#pl-mini > #pl-mini-next', true], ['pl-mini-prog','Progress line','#pl-mini > #pl-mini-prog', true]] },
    { id:'seek', name:'Seek & volume', noOrder:true, items:[
      ['cur-time','Time played','#cur-time', true], ['dur-time','Length','#dur-time', true], ['vol-row','Volume slider','body.player-layout #vol-row', true]] }
  ];
  function groupItems(g){
    var saved = (L.order || {})[g.id] || [], byKey = {};
    g.items.forEach(function(it){ byKey[it[0]] = it; });
    var out = saved.filter(function(k){ return byKey[k]; }).map(function(k){ return byKey[k]; });
    g.items.forEach(function(it){ if (out.indexOf(it) < 0) out.push(it); });
    return out;
  }
  var hideStyle = document.createElement('style'); hideStyle.id = 'pw-hide-css'; document.head.appendChild(hideStyle);
  function applyHide(){
    var css = [], hide = L.hide || [];
    GROUPS.forEach(function(g){
      var items = groupItems(g), ordered = !g.noOrder && L.order && L.order[g.id];
      items.forEach(function(it, i){
        if (ordered) css.push(it[2] + '{order:' + (i + 1) + '!important}');
        if (it[3] && hide.indexOf(it[0]) >= 0) css.push(it[2] + '{display:none!important}');
      });
    });
    hideStyle.textContent = css.join('\n');
    // The text the app modes add to the header: the mode's name next to the title, and its tagline under it.
    body.classList.toggle('pw-no-edname', hide.indexOf('ed-name') >= 0);
    body.classList.toggle('pw-no-edtag', hide.indexOf('ed-tag') >= 0);
  }
  var HEADER_BITS = [['ed-name', 'Mode name by the title', 'Lite, Plus, Premium or Playground after “Press Play Media”'], ['ed-tag', 'Mode tagline', '“Everything unlocked.” and the like, under the title']];
  function toggleHide(k){ remember(); var h = L.hide = (L.hide || []).slice(), i = h.indexOf(k); if (i >= 0) h.splice(i, 1); else h.push(k); save(); applyHide(); }
  function arrangeSheet(gid){
    var g = GROUPS.find(function(x){ return x.id === gid; }), hide = L.hide || [];
    var list = groupItems(g);
    openSheet(g.name, (g.note ? '<p class="pw-note">' + esc(g.note) + '</p>' : '') + '<div class="pw-tabs">' + list.map(function(it, i){
      var shown = hide.indexOf(it[0]) < 0;
      return '<div class="pw-tabrow pw-arr' + (shown ? '' : ' pw-off') + '"><span class="pw-arr-name">' + esc(it[1]) + '</span>' +
        (g.noOrder ? '' : '<button type="button" class="pw-ic pw-v" data-mv="' + i + ':-1" aria-label="Move up">' + svg('up') + '</button><button type="button" class="pw-ic pw-v" data-mv="' + i + ':1" aria-label="Move down">' + svg('down') + '</button>') +
        (it[3] ? '<button type="button" class="pw-ic' + (shown ? ' pw-on' : '') + '" data-tg="' + it[0] + '" aria-label="' + (shown ? 'Hide' : 'Show') + '">' + svg('eye') + '</button>' : '<span class="pw-ic pw-lock">' + svg('eye') + '</span>') +
        '</div>';
    }).join('') + '</div><div class="pw-sh-actions"><button type="button" class="pw-mini" data-arrreset="1">Back to normal</button></div>');
    sheetBody.querySelectorAll('[data-mv]').forEach(function(b){ b.addEventListener('click', function(){
      var a = b.dataset.mv.split(':'), i = +a[0], j = i + (+a[1]); if (j < 0 || j >= list.length) return;
      remember(); L.order = L.order || {}; var keys = list.map(function(x){ return x[0]; }); var t = keys[i]; keys[i] = keys[j]; keys[j] = t;
      L.order[g.id] = keys; save(); applyHide(); arrangeSheet(gid); }); });
    sheetBody.querySelectorAll('[data-tg]').forEach(function(b){ b.addEventListener('click', function(){
      var k = b.dataset.tg; remember(); L.hide = (L.hide || []).filter(function(x){ return x !== k; });
      if (hide.indexOf(k) < 0) L.hide.push(k); save(); applyHide(); arrangeSheet(gid); }); });
    sheetBody.querySelector('[data-arrreset]').addEventListener('click', function(){
      remember(); if (L.order) delete L.order[g.id]; var keys = g.items.map(function(x){ return x[0]; });
      L.hide = (L.hide || []).filter(function(k){ return keys.indexOf(k) < 0; }); save(); applyHide(); arrangeSheet(gid); });
  }

  // ---------- the app's own parts are widgets too ----------
  // On Library, Settings and Pendulum every part of the screen is an item of that screen's widget list ({ type:'part',
  // o:{ key } }), so it moves in among your widgets, can be removed, and comes back from Add. The parts are never
  // moved in the page (all the code and CSS that finds them keeps working): their containers are flattened with
  // display:contents and CSS `order` puts parts and widget rows in the list's order. A part not in the list is hidden.
  // Essential parts (E) can be moved but never removed, and are put back if they are ever missing: the way into
  // Customize, adding files, the list itself, the alarms and the Pomodoro's timer and its controls.
  var E = true, SGS = function(id){ return '#pp-sg-root > .pp-sg[data-sg="' + id + '"]'; }, PG = '#pw-page > .ppd';
  var SCREEN_PARTS = {
    library: [
      ['action-row', 'Add & Sort', '#sidebar-pane-playlist > #action-row', E], ['search-row', 'Search', '#sidebar-pane-playlist > #search-row'],
      ['ppv-libhost', 'AI tagging & smart playlists', '#sidebar-pane-playlist > #ppv-libhost'], ['ppv-savedhost', 'Tagged tracks', '#sidebar-pane-playlist > #ppv-savedhost'],
      ['playlist-view-row', 'Playlist picker', '#sidebar-pane-playlist > #playlist-view-row'], ['browse-row', 'Folders', '#sidebar-pane-playlist > #browse-row'],
      ['playlist', 'Your songs & videos', '#sidebar-pane-playlist > #playlist', E, '#sidebar-pane-playlist > #found-row']],
    'set-top': [
      ['set-level', 'Level', '#sidebar-pane-settings > #ppxp-badge-slot'], ['sg-play', 'Playback', SGS('play')], ['sg-lib', 'Library & playlists', SGS('lib')],
      ['sg-look', 'Appearance & layout', SGS('look'), E], ['sg-data', 'Backup & storage', SGS('data')], ['sg-dl', 'Downloads', SGS('dl')],
      ['sg-fun', 'Rewards & games', SGS('fun')], ['sg-credits', 'Credits', SGS('credits')], ['set-smart', 'Smart playlists', '#sidebar-pane-settings > #ppv-smartset']],
    'pend-top': [
      ['pd-head', 'Header', PG + ' > .ppp-h'], ['pd-sw', 'Alarms / Pomodoro switch', PG + ' > .ppd-sw', E],
      ['pa-list', 'Your alarms', PG + ' .ppd-body > .ppa', E], ['pa-ring', 'Ringing screen (alarms)', PG + ' .ppd-body > .prs-card'],
      ['pp-phases', 'Focus / break buttons', PG + ' .ppp > .ppp-phases'], ['pp-ring', 'Pomodoro timer', PG + ' .ppp > .ppp-ring', E],
      ['pp-task', 'What you are working on', PG + ' .ppp > .ppp-task'], ['pp-ctl', 'Start, reset and skip', PG + ' .ppp > .ppp-ctl', E],
      ['pp-next', 'What comes next', PG + ' .ppp > .ppp-next'], ['pp-music', 'Pomodoro music', PG + ' .ppp > section.ppp-card:nth-of-type(1)'],
      ['pp-timer', 'Pomodoro settings', PG + ' .ppp > section.ppp-card:nth-of-type(2)', E], ['pp-prog', 'Progress', PG + ' .ppp > section.ppp-card:nth-of-type(3)'],
      ['pp-ringscr', 'Ringing screen (Pomodoro)', PG + ' .ppp > .prs-card']]
  };
  var MAIN_ZONE = { library:'library', settings:'set-top', pendulum:'pend-top' };
  // A part on a screen that is not its own: { type:'part', o:{ key, src } }, src being its screen's zone ('library',
  // 'set-top', 'pend-top') or 'sec' for one section of Settings. Library and Settings parts are the real thing, moved
  // into the box (adoptParts); a Pendulum part is drawn again there (pendPartHTML in pp-widgets-pendulum.js).
  T.part = { name:'Part of the screen', icon:'grid', kind:'block', builtin:true, hidden:true, zones:[],
    render:function(o){
      if (!o || !o.src) return '';
      if (o.src === 'pend-top'){ var d = partDef('pend-top', o.key); return d ? pendPartHTML(o.key, d[2]) : ''; }
      return '<div class="pw-host" data-pw-host="' + esc(o.src + '|' + o.key) + '"></div>';
    } };
  function partDef(zone, key){ var l = SCREEN_PARTS[zone]; if (!l) return null; for (var i = 0; i < l.length; i++) if (l[i][0] === key) return l[i]; return null; }
  function partName(zone, key){ var d = partDef(zone, key); return d ? d[1] : key; }
  // ---- moving parts to other screens ----
  var SRC_NAME = { library:'Library', 'set-top':'Settings', 'pend-top':'Pendulum', sec:'Settings' };
  function secEl(key){ var S = window.__ppSettings, all = document.querySelectorAll('.settings-section'), park = parked['sec|' + key]; if (park) return park;
    for (var i = 0; i < all.length; i++) if (S && S.key(all[i]) === key && !(all[i].parentNode && all[i].parentNode.closest && all[i].parentNode.closest('.settings-section'))) return all[i]; return null; }
  function secLabel(el){ var t = el && el.querySelector('.settings-section-label, .settings-row-title'); return t ? t.textContent.replace(/\s+/g, ' ').trim() : 'Settings section'; }
  function partKnown(src, key){ return src === 'sec' ? !!key : !!partDef(src, key); }
  function partLabel(src, key){ return src === 'sec' ? secLabel(secEl(key)) : partName(src, key); }
  function partEssential(src, key){ if (src === 'sec'){ var e = secEl(key); return !!e && e.id === 'pw-customize-section'; } var d = partDef(src, key); return !!(d && d[3]); }
  // where a part is now: the zone holding it (its own screen when nothing else does)
  function partWhere(src, key){ var z = null; Object.keys(L.zones).forEach(function(zn){ (L.zones[zn] || []).forEach(function(x){ if (x && x.type === 'part' && x.o && x.o.key === key && (x.o.src || zn) === src && (x.o.src && x.o.src !== zn)) z = zn; }); }); return z; }
  function zoneLabel(z){ return z === 'home' ? 'Home' : z === 'playlists' ? 'Playlists' : z === 'library' ? 'Library' : z === 'set-top' ? 'Settings' : z === 'pend-top' ? 'Pendulum' : z.indexOf('page:') === 0 ? ((pageById(z.slice(5)) || {}).name || 'Page') : z; }
  function movePart(src, key, to){
    remember();
    Object.keys(L.zones).forEach(function(zn){ var a = L.zones[zn]; if (!Array.isArray(a)) return;
      for (var i = a.length - 1; i >= 0; i--){ var x = a[i]; if (x && x.type === 'part' && x.o && x.o.key === key && (x.o.src || zn) === src) a.splice(i, 1); } });
    var home = src === 'sec' ? 'set-top' : src;
    if (to !== home) zoneItems(to, true).push({ id:uid(), type:'part', o:{ key:key, src:src } });
    else if (src !== 'sec') zoneItems(to, true).push({ id:uid(), type:'part', o:{ key:key } });
    save(); refreshAll(); adoptParts();
  }
  // Puts each moved part into its box on the screen it was moved to, and back in its own place when it returns.
  // A part whose box isn't on the page right now (its page is closed) waits, hidden, in a parking spot, so the
  // code that looks it up by id always finds it.
  var parked = {}, anchors = {}, park = document.createElement('div'); park.id = 'pw-park'; park.hidden = true; body.appendChild(park);
  function nodeFor(src, key){
    var id = src + '|' + key; if (parked[id]) return parked[id];
    var el = src === 'sec' ? secEl(key) : src === 'pend-top' ? null : (function(){ var d = partDef(src, key); return d ? document.querySelector(d[2]) : null; })();
    if (!el) return null;
    if (src !== 'sec'){ var a = document.createElement('template'); a.dataset.pwAnchor = id; el.parentNode.insertBefore(a, el); anchors[id] = a;
    }
    parked[id] = el; return el;
  }
  function adoptParts(){
    var away = {};
    Object.keys(L.zones).forEach(function(zn){ (L.zones[zn] || []).forEach(function(x){ if (x && x.type === 'part' && x.o && x.o.src && x.o.src !== zn && x.o.src !== 'pend-top') away[x.o.src + '|' + x.o.key] = 1; }); });
    Object.keys(away).forEach(function(id){
      var i = id.indexOf('|'), el = nodeFor(id.slice(0, i), id.slice(i + 1)); if (!el) return;
      el.classList.add('pw-away');
      var host = document.querySelector('.pw-host[data-pw-host="' + id.replace(/"/g, '\\"') + '"]');
      var to = host || park; if (el.parentNode !== to) to.appendChild(el);
    });
    Object.keys(parked).forEach(function(id){
      var el = parked[id]; if (!el || away[id]) return;
      el.classList.remove('pw-away');
      if (id.indexOf('sec|') === 0){ var pane = document.getElementById('sidebar-pane-settings'); if (pane && !pane.contains(el)){ pane.appendChild(el); if (window.__ppSettings) window.__ppSettings.run(); } }
      else { var a = anchors[id]; if (a && a.parentNode && a.nextSibling !== el) a.parentNode.insertBefore(el, a.nextSibling); }
      delete parked[id];
    });
  }
  setInterval(adoptParts, 1500);
  function fromOtherHTML(zone){
    // every part of Library, Settings and Pendulum that isn't on this screen, to bring here
    var out = [];
    ['library', 'set-top', 'pend-top'].forEach(function(src){
      if (src === zone || (src === 'pend-top' && PEND_OFF)) return;
      SCREEN_PARTS[src].forEach(function(d){
        var at = partWhere(src, d[0]); if (at === zone) return;
        out.push('<button type="button" class="pw-add-tile" data-part-here="' + esc(src + '|' + d[0]) + '">' + svg(src === 'library' ? 'music' : src === 'set-top' ? 'gear' : 'alarm') + '<span><b>' + esc(d[1]) + '</b><small>' + esc(SRC_NAME[src]) + (at ? ' \u00b7 now on ' + esc(zoneLabel(at)) : '') + '</small></span></button>');
      });
    });
    return out.length ? '<div class="pw-sh-h">Library, Settings and Pendulum</div><div class="pw-add-grid">' + out.join('') + '</div>' : '';
  }
  // Older layouts: widgets that sat at the top keep their place, the parts follow in the order (and with the
  // sections hidden) that the old Arrange sheet had.
  function partsFix(zone){
    var defs = SCREEN_PARTS[zone]; if (!defs) return;
    var fresh = !L.zones[zone], z = L.zones[zone] || (L.zones[zone] = []);
    L.pmig = L.pmig || {};
    if (fresh || !L.pmig[zone]){
      var keys = defs.map(function(d){ return d[0]; });
      if (zone === 'set-top'){
        var old = (L.order || {}).settings || [], grp = keys.filter(function(k){ return k.indexOf('sg-') === 0; });
        grp = old.filter(function(k){ return grp.indexOf(k) >= 0; }).concat(grp.filter(function(k){ return old.indexOf(k) < 0; }));
        grp = grp.filter(function(k){ return (L.hide || []).indexOf(k) < 0 || (partDef(zone, k) || [])[3]; });
        var mk = function(k){ return { id:uid(), type:'part', o:{ key:k } }; };
        L.zones[zone] = z = [mk('set-level')].concat(z, grp.map(mk), [mk('set-smart')]);
      } else keys.forEach(function(k){ z.push({ id:uid(), type:'part', o:{ key:k } }); });
      L.pmig[zone] = 1;
    }
    // one of each part; unknown ones dropped; an essential that went missing comes back where it normally sits
    var seen = {};
    for (var i = 0; i < z.length; i++){ var it = z[i]; if (it.type !== 'part') continue;
      var k = it.o && it.o.key; if (!partDef(zone, k) || seen[k]){ z.splice(i, 1); i--; } else seen[k] = 1; }
    defs.forEach(function(d, di){
      if (!d[3] || seen[d[0]] || partWhere(zone, d[0])) return;   // an essential that is on another screen is not missing
      var at = z.length;
      for (var j = di + 1; j < defs.length; j++){ var f = z.findIndex(function(x){ return x.type === 'part' && x.o.key === defs[j][0]; }); if (f >= 0){ at = f; break; } }
      z.splice(at, 0, { id:uid(), type:'part', o:{ key:d[0] } }); seen[d[0]] = 1;
    });
  }
  var partCss = {};
  function partStyle(zone, css){
    var el = partCss[zone]; if (!el){ el = partCss[zone] = document.createElement('style'); el.id = 'pw-parts-' + zone; document.head.appendChild(el); }
    var txt = css.join('\n'); if (el.textContent !== txt) el.textContent = txt;
  }

  // ---- while editing: nothing is covered in tags. Everything gets a faint outline; tap one thing and only that one
  // shows its tag (move, settings, remove). That goes for the screen's parts and for what is inside them: each song
  // in the Library, each playlist, each section of Settings. A removed song, playlist or section stays on screen,
  // faded, while editing, and its tag then puts it back. ----
  var partLayer = document.createElement('div'); partLayer.id = 'pw-part-layer'; partLayer.hidden = true; document.documentElement.appendChild(partLayer);
  var partRaf = 0, partMarked = [], partSel = null, subTimer = 0, subDrag = null;
  var PART_GEAR = {
    playlist:['lib', 'Rows'], 'action-row':['lib', 'Top of the list'], 'search-row':['lib', 'Top of the list'],
    'sg-play':['set', 'Groups'], 'sg-lib':['set', 'Groups'], 'sg-look':['set', 'Groups'], 'sg-data':['set', 'Groups'], 'sg-dl':['set', 'Groups'], 'sg-fun':['set', 'Groups'], 'sg-credits':['set', 'Groups']
  };
  // The things inside parts. id(el): what it is kept by; hidden(id) / setHidden(id, on); move(el, target, after).
  var SA_KEY = 'ppSettingsArrV1';
  function sArr(){ var a = {}; try { a = JSON.parse(localStorage.getItem(SA_KEY) || '{}') || {}; } catch(e){} a.place = a.place || {}; a.order = a.order || {}; a.hide = a.hide || []; return a; }
  function sArrSave(a){ try { localStorage.setItem(SA_KEY, JSON.stringify(a)); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); } if (window.__ppSettings) window.__ppSettings.run(); }
  var SUBS = {
    trk: { session:'library', sel:'#playlist > .track', what:'song',
      id: function(el){ var A = api(), t = A && A.tracks()[+el.dataset.dragIdx]; return t ? 'trk:' + t.dbId : null; },
      name: function(el){ var A = api(), t = A && A.tracks()[+el.dataset.dragIdx]; return t ? t.title : 'Song'; },
      hidden: function(id){ return (L.hideTrk || []).indexOf(id) >= 0; },
      setHidden: function(id, on){ var h = (L.hideTrk || []).filter(function(x){ return x !== id; }); if (on) h.push(id); L.hideTrk = h; save(); markHidden(); },
      move: function(el, tgt, after){ var A = api(); if (!A || !A.moveTrack || !A.moveTrack(+el.dataset.dragIdx, +tgt.dataset.dragIdx, after)) toast('Songs move while the list is in its own order: no sort, search or folder view.'); } },
    pl: { session:'playlists', sel:'#pl-home .ph-pl', what:'playlist',
      id: function(el){ var h = el.querySelector('.ph-pl-head[data-id]'); return h ? 'pl:' + h.dataset.id : null; },
      name: function(el){ var n = el.querySelector('.ph-pl-name'); return n ? n.textContent : 'Playlist'; },
      hidden: function(id){ return (L.hidePl || []).indexOf(id) >= 0; },
      setHidden: function(id, on){ var h = (L.hidePl || []).filter(function(x){ return x !== id; }); if (on) h.push(id); L.hidePl = h; save(); markHidden(); },
      move: function(el, tgt, after){ var A = api(), a = SUBS.pl.id(el), b = SUBS.pl.id(tgt); if (A && A.movePlaylist && a && b) A.movePlaylist(a.slice(3), b.slice(3), after); } },
    sec: { session:'settings', sel:'#pp-sg-root .pp-sg-card > .settings-section', what:'section',
      id: function(el){ var S = window.__ppSettings, k = S && S.key(el); return k ? 'sec:' + k : null; },
      name: function(el){ var t = el.querySelector('.settings-section-label, .settings-row-title'); return t ? t.textContent.replace(/\s+/g, ' ').trim() : 'Section'; },
      essential: function(el){ return el.id === 'pw-customize-section'; },
      hidden: function(id){ return sArr().hide.indexOf(id.slice(4)) >= 0; },
      setHidden: function(id, on){ var a = sArr(), k = id.slice(4); a.hide = a.hide.filter(function(x){ return x !== k; }); if (on) a.hide.push(k); sArrSave(a); },
      move: function(el, tgt, after){
        var S = window.__ppSettings, a = sArr(), k = S.key(el), card = tgt.parentNode, wrap = card.closest('.pp-sg'), g = wrap && wrap.dataset.sg; if (!g) return;
        var keys = [].filter.call(card.children, function(x){ return x.classList.contains('settings-section') && x !== el; }).map(function(x){ return S.key(x); });
        var at = keys.indexOf(S.key(tgt)); keys.splice(after ? at + 1 : at, 0, k);
        a.place[k] = g; a.order[g] = keys; sArrSave(a); } }
  };
  // The players' own parts: picked to be resized only (they are moved and styled from the Look button).
  var PP_NAMES = { 'viz-wrap':'Cover', 'now-playing':'Title & artist', 'seek-row':'Seek bar', 'transport':'Main buttons', 'extra-transport':'Tools', 'vol-row':'Volume' };
  function ppPart(session){ return { session: session, sel: '#viz-wrap, #now-playing, #seek-row, #transport, #extra-transport, #vol-row', what: 'part', noMove: true,
    id: function(el){ return 'pp:' + el.id; }, name: function(el){ return PP_NAMES[el.id] || 'Part'; },
    essential: function(){ return true; }, hidden: function(){ return false; }, setHidden: function(){},
    sizeSel: function(el){ return '#' + el.id; }, move: function(){} }; }
  SUBS.pp = ppPart('player'); SUBS.pv = ppPart('video');
  function subOfEl(el){ return el && el.dataset && SUBS[el.dataset.pwSub] ? SUBS[el.dataset.pwSub] : null; }
  // songs and playlists taken off their screen: hidden there (never deleted), faded while editing
  function markHidden(){
    var A = api(), ht = L.hideTrk || [], hp = L.hidePl || [], tr = A ? A.tracks() : [];
    document.querySelectorAll('#playlist > .track').forEach(function(r){ var t = tr[+r.dataset.dragIdx]; r.classList.toggle('pw-hid', !!t && ht.indexOf('trk:' + t.dbId) >= 0); });
    document.querySelectorAll('#pl-home .ph-pl').forEach(function(p){ var h = p.querySelector('.ph-pl-head[data-id]'); p.classList.toggle('pw-hid', !!h && hp.indexOf('pl:' + h.dataset.id) >= 0); });
  }
  (function(){
    if (typeof MutationObserver !== 'function') return;
    var pl = document.getElementById('playlist'), home = document.getElementById('pl-home');
    var mo = new MutationObserver(function(){ markHidden(); if (editing) subsMark(); });
    if (pl) mo.observe(pl, { childList:true }); if (home) mo.observe(home, { childList:true });
  })();
  function partZone(){ return editing && MAIN_ZONE[editing] || null; }
  function partEl(sel){ var all = document.querySelectorAll(sel); for (var i = 0; i < all.length; i++) if (all[i].getClientRects().length) return all[i]; return null; }
  function partsBackHTML(){
    var zone = partZone(); if (!zone) return '';
    var have = (L.zones[zone] || []).filter(function(x){ return x.type === 'part'; }).map(function(x){ return x.o.key; });
    var back = SCREEN_PARTS[zone].filter(function(d){ return have.indexOf(d[0]) < 0; }), ess = SCREEN_PARTS[zone].filter(function(d){ return d[3]; });
    if (zone === 'set-top') ess = ess.concat([['', 'Customize (in Appearance & layout)']]);
    return (back.length ? '<div class="pw-sh-h">Put back parts of ' + esc(sessionName(editing)) + '</div><div class="pw-add-grid">' + back.map(function(d){
      var at = partWhere(zone, d[0]);
      return '<button type="button" class="pw-add-tile" data-part-back="' + esc(d[0]) + '">' + svg('plus') + '<span><b>' + esc(d[1]) + '</b><small>' + (at ? 'Now on ' + esc(zoneLabel(at)) : 'Removed from this screen') + '</small></span></button>'; }).join('') + '</div>' : '') +
      '<div class="pw-sh-h">Always on this screen</div><p class="pw-note">These can be moved anywhere on the screen, but never removed: without them ' + esc(sessionName(editing)) + ' would stop working.</p>' +
      '<div class="pw-ess">' + ess.map(function(d){ return '<div class="pw-ess-row">' + svg('check') + '<span>' + esc(d[1]) + '</span>' + svg('lock') + '</div>'; }).join('') + '</div>' +
      (zone === 'library' || zone === 'set-top' ? '<p class="pw-note">To take one ' + (zone === 'library' ? 'song' : 'section') + ' off, tap it, then its ✕. Removed ones stay faded while you edit; tap one to put it back.</p>' : '');
  }
  function subsMark(){
    if (!editing) return;
    Object.keys(SUBS).forEach(function(k){
      var d = SUBS[k]; if (d.session !== editing) return;
      document.querySelectorAll(d.sel).forEach(function(el){ if (el.dataset.pwSub !== k){ el.dataset.pwSub = k; el.classList.add('pw-sub'); } });
    });
    document.querySelectorAll('#pp-sg-root .settings-section.ls-sec-hidden').forEach(function(el){ el.classList.add('pw-hid'); });
  }
  function subsUnmark(){
    document.querySelectorAll('.pw-sub').forEach(function(el){ el.classList.remove('pw-sub', 'pw-picked', 'pw-dragging', 'pw-drop-before', 'pw-drop-after'); delete el.dataset.pwSub; el.style.translate = ''; });
    document.querySelectorAll('.settings-section.pw-hid').forEach(function(el){ el.classList.remove('pw-hid'); });
  }
  function partsStart(){
    partLayer.hidden = false; partSel = null; subsMark(); markHidden();
    clearInterval(subTimer); subTimer = setInterval(function(){ subsMark(); partsSoon(); }, 500);
    partsSoon();
  }
  function partsStop(){
    if (partRaf) cancelAnimationFrame(partRaf); partRaf = 0; clearInterval(subTimer); subTimer = 0; partSel = null; subDrag = null;
    partMarked.forEach(function(el){ el.classList.remove('pw-part-ed', 'pw-picked', 'pw-dragging', 'pw-drop-before', 'pw-drop-after'); el.style.translate = ''; delete el.dataset.wid; delete el.dataset.pwPzone; });
    partMarked = []; subsUnmark(); partLayer.innerHTML = ''; partLayer.hidden = true;
  }
  // what is picked: a part ({ part: item id }) or a thing inside one ({ sub: kind, id }); found again after a redraw
  function selEl(){
    if (!partSel) return null;
    if (partSel.el && partSel.el.isConnected) return partSel.el;
    var el = null;
    if (partSel.box) el = document.querySelector('.pw-box[data-wid="' + partSel.box + '"]');
    else if (partSel.part) el = document.querySelector('.pw-part-ed[data-wid="' + partSel.part + '"]');
    else { var d = SUBS[partSel.sub]; document.querySelectorAll(d.sel).forEach(function(x){ if (!el && d.id(x) === partSel.id) el = x; }); }
    partSel.el = el; return el;
  }
  function pickBox(box){
    pick(null); if (!box) return;
    partSel = { box: box.dataset.wid, el: box }; box.classList.add('pw-picked');
    addHandles(); partsSoon();
  }
  function pick(el){
    document.querySelectorAll('.pw-picked').forEach(function(x){ x.classList.remove('pw-picked'); });
    partLayer.innerHTML = ''; partSel = null;
    if (!el) return;
    var d = subOfEl(el);
    partSel = d ? { sub: el.dataset.pwSub, id: d.id(el), el: el } : { part: el.dataset.wid, el: el };
    el.classList.add('pw-picked');
    var pill = document.createElement('div'); pill.className = 'pw-tools pw-part-pill';
    if (d){
      var hid = d.hidden(partSel.id), ess = d.essential && d.essential(el);
      pill.innerHTML = (hid || d.noMove ? '' : '<span class="pw-grip" data-pw-sdrag="1">' + svg('grip') + '</span>') + '<span class="pw-tname">' + esc(d.name(el)) + '</span>' +
        (hid ? '<button type="button" class="pw-putback" data-pw-sback="1">' + svg('eye') + 'Put back</button>'
          : ess ? '<span class="pw-lockic" title="Always kept" aria-label="Always kept">' + svg('lock') + '</span>'
          : '<button type="button" data-pw-sdel="1" aria-label="Remove this ' + d.what + '">' + svg('x') + '</button>');
    } else {
      var zone = partZone(), it = (L.zones[zone] || []).find(function(x){ return x.id === partSel.part; }), pd = it && partDef(zone, it.o.key); if (!pd) return;
      var gear = PART_GEAR[pd[0]];
      pill.innerHTML = '<span class="pw-grip" data-pw-drag="' + it.id + '">' + svg('grip') + '</span><span class="pw-tname">' + esc(pd[1]) + '</span>' +
        (gear ? '<button type="button" data-pw-pgear="' + esc(pd[0]) + '" aria-label="Settings">' + svg('gear') + '</button>' : '') +
        (pd[3] ? '<span class="pw-lockic" title="Always kept: move it anywhere, it can’t be removed" aria-label="Always kept">' + svg('lock') + '</span>'
               : '<button type="button" data-pw-pdel="' + it.id + '" aria-label="Remove">' + svg('x') + '</button>');
    }
    partLayer.appendChild(pill);
    addHandles();
    partsSoon();
  }
  function addHandles(){
    [['c', 'Drag to resize'], ['w', 'Drag to change the width'], ['h', 'Drag to change the height']].forEach(function(x){
      var rh = document.createElement('div'); rh.className = 'pw-rsz pw-rsz-' + x[0]; rh.dataset.r = x[0]; rh.setAttribute('aria-label', x[1] + ', double-tap to reset');
      rh.innerHTML = '<span></span>'; partLayer.appendChild(rh);
    });
  }
  // ---------- Resize handle: the corner of what is picked scales it (every song at once, for songs) ----------
  function sizeKey(el){
    var d = subOfEl(el);
    if (el.classList.contains('pw-box')) return { k: 'w|' + el.dataset.wid, sel: '.pw-box[data-wid="' + el.dataset.wid + '"]' };
    if (d && d.sizeSel) return { k: 'pp|' + el.id, sel: d.sizeSel(el) };
    if (d) return { k: 'sub|' + el.dataset.pwSub, sel: SUBS[el.dataset.pwSub].sel };
    var zone = partZone(), it = (L.zones[zone] || []).find(function(x){ return x.id === el.dataset.wid; }), pd = it && partDef(zone, it.o.key);
    return pd ? { k: zone + '|' + pd[0], sel: pd[2] } : null;
  }
  function applySizes(){
    var st = document.getElementById('pw-sizes'); if (!st){ st = document.createElement('style'); st.id = 'pw-sizes'; document.head.appendChild(st); }
    var z = L.sizes || {};
    st.textContent = Object.keys(z).map(function(k){
      var v = z[k], r = [];
      if (v.z && v.z !== 1) r.push('zoom:' + v.z);
      if (v.w && v.w !== 1) r.push('width:' + (v.w * 100).toFixed(0) + '% !important; max-width:none !important; margin-left:auto; margin-right:auto; box-sizing:border-box');
      if (v.h) r.push(v.h >= v.h0 ? 'min-height:' + v.h + 'px !important' : 'height:' + v.h + 'px !important; overflow:hidden');
      return r.length ? v.sel + '{ ' + r.join('; ') + '; }' : '';
    }).join('\n');
  }
  applySizes(); window.__ppApplySizes = applySizes;
  var rsz = null, rszTap = 0;
  document.addEventListener('click', function(e){
    var b = e.target.closest && e.target.closest('[data-pw-rszw]'); if (!b || !editing) return;
    e.preventDefault(); e.stopPropagation();
    var box = document.querySelector('.pw-box[data-wid="' + b.dataset.pwRszw + '"]');
    if (partSel && partSel.box === b.dataset.pwRszw) pick(null); else pickBox(box);
  }, true);
  partLayer.addEventListener('pointerdown', function(e){
    var hd = e.target.closest('.pw-rsz'); if (!hd) return;
    var mode = hd.dataset.r;
    var el = selEl(), sk = el && sizeKey(el); if (!sk) return;
    e.preventDefault(); e.stopPropagation();
    var now = Date.now();
    var old = (L.sizes && L.sizes[sk.k]) || {};
    if (now - rszTap < 350){
      remember(); if (L.sizes && L.sizes[sk.k]){ var o = L.sizes[sk.k]; if (mode === 'c') delete o.z; else if (mode === 'w') delete o.w; else { delete o.h; delete o.h0; } if (!o.z && !o.w && !o.h) delete L.sizes[sk.k]; }
      save(); applySizes(); toast('Size reset'); rszTap = 0; partsSoon(); return;
    }
    rszTap = now;
    var r = el.getBoundingClientRect(), cur = old.z || 1, par = el.parentNode && el.parentNode.getBoundingClientRect ? el.parentNode.getBoundingClientRect().width : r.width;
    rsz = { sk: sk, mode: mode, x0: e.clientX, y0: e.clientY, w: r.width / cur, h: r.height / cur, z0: cur, z: cur, pw: Math.max(1, par / cur),
      w0: old.w || Math.min(1, r.width / Math.max(1, par)), h0: old.h0 || Math.round(r.height / cur), hpx: old.h || Math.round(r.height / cur), saved: false };
    try { e.target.setPointerCapture(e.pointerId); } catch(err){}
  }, true);
  partLayer.addEventListener('pointermove', function(e){
    if (!rsz) return;
    var dx = e.clientX - rsz.x0, dy = e.clientY - rsz.y0, txt;
    L.sizes = L.sizes || {}; var o = L.sizes[rsz.sk.k] || { sel: rsz.sk.sel };
    if (rsz.mode === 'c'){
      var z = rsz.z0 * (1 + Math.max(dx / Math.max(rsz.w, 160), dy / Math.max(rsz.h, 160)));
      z = Math.round(Math.max(.6, Math.min(1.6, z)) * 20) / 20;   // steps of 5%
      if (z === o.z || (z === 1 && !o.z)) return; o.z = z; txt = Math.round(z * 100) + '%';
    } else if (rsz.mode === 'w'){
      // the right edge: width as a share of the space it sits in, kept centred
      var w = Math.round(Math.max(.4, Math.min(1, rsz.w0 + 2 * dx / rsz.pw)) * 20) / 20;
      if (w === o.w || (w === 1 && !o.w)) return; o.w = w; txt = 'Width ' + Math.round(w * 100) + '%';
    } else {
      var h = Math.round(Math.max(rsz.h0 * .4, Math.min(rsz.h0 * 3, rsz.hpx + dy / rsz.z0)) / 4) * 4;
      if (h === o.h) return; o.h = h; o.h0 = rsz.h0; txt = 'Height ' + Math.round(h / rsz.h0 * 100) + '%';
    }
    if (!rsz.saved){ remember(); rsz.saved = true; }
    if (o.z === 1) delete o.z; if (o.w === 1) delete o.w;
    if (o.z || o.w || o.h) L.sizes[rsz.sk.k] = o; else delete L.sizes[rsz.sk.k];
    applySizes(); partsSoon();
    var lab = partLayer.querySelector('.pw-rsz-' + rsz.mode + ' span'); if (lab) lab.textContent = txt;
  });
  ['pointerup', 'pointercancel'].forEach(function(ev){ partLayer.addEventListener(ev, function(){
    if (!rsz) return; if (rsz.saved) save(); rsz = null;
    partLayer.querySelectorAll('.pw-rsz span').forEach(function(x){ x.textContent = ''; });
  }); });
  // The marks are re-checked twice a second and after a scroll, not on every frame (measuring every frame made
  // scrolling lag). While the screen scrolls the tag is hidden, then put back in place, so it never trails behind.
  var partScrollT = 0;
  function partsSoon(){ if (!partRaf && editing) partRaf = requestAnimationFrame(partsTick); }
  document.addEventListener('scroll', function(){
    if (!editing || partLayer.hidden) return;
    partLayer.classList.add('pw-scrolling');
    clearTimeout(partScrollT); partScrollT = setTimeout(function(){ partLayer.classList.remove('pw-scrolling'); partsSoon(); }, 140);
  }, { capture:true, passive:true });
  window.addEventListener('resize', function(){ partsSoon(); });
  function partsTick(){
    partRaf = 0;
    if (!editing){ partsStop(); return; }
    var zone = partZone(), seen = [];
    if (zone) (L.zones[zone] || []).forEach(function(it){
      if (it.type !== 'part') return;
      var d = partDef(zone, it.o.key), el = d && partEl(d[2]); if (!el) return;
      seen.push(el); if (partMarked.indexOf(el) < 0) partMarked.push(el);
      el.classList.add('pw-part-ed'); el.dataset.wid = it.id; el.dataset.pwPzone = zone;
    });
    partMarked = partMarked.filter(function(el){ if (seen.indexOf(el) >= 0 && el.isConnected) return true; el.classList.remove('pw-part-ed', 'pw-picked'); delete el.dataset.wid; delete el.dataset.pwPzone; return false; });
    // the one tag follows what is picked: on its top edge at the right, kept in view while it is scrolled through
    var pill = partLayer.firstElementChild, el = selEl();
    if (partSel && !el){ pick(null); pill = null; }
    if (pill && el){
      if (!el.classList.contains('pw-picked')) el.classList.add('pw-picked');
      var vh = window.innerHeight, vw = window.innerWidth, barB = edBar.hidden ? 0 : edBar.getBoundingClientRect().bottom + 4;
      var tb = document.getElementById('pl-tabbar'), bottom = Math.min(vh, tb && tb.getClientRects().length ? tb.getBoundingClientRect().top : vh) - 4;
      var r = el.getBoundingClientRect(), pw = pill.offsetWidth || 120;
      var top = Math.max(r.top - 14, barB), left = Math.max(4, Math.min(vw - pw - 4, r.right - pw - 2));
      var show = r.height > 0 && r.bottom - 16 > barB && top < bottom - 32;
      pill.style.visibility = show ? '' : 'hidden';
      if (show) pill.style.transform = 'translate(' + left.toFixed(0) + 'px,' + Math.min(top, bottom - 32).toFixed(0) + 'px)';
      // the handles: the corner scales, the right edge sets the width, the bottom edge the height
      var vt = Math.max(r.top, barB), vb = Math.min(r.bottom, bottom), midY = (vt + vb) / 2, midX = (r.left + r.right) / 2;
      partLayer.querySelectorAll('.pw-rsz').forEach(function(rh){
        var m = rh.dataset.r, x, y, ok;
        if (m === 'c'){ x = r.right - 14; y = r.bottom - 14; ok = r.bottom > barB + 10 && r.bottom < bottom + 10; }
        else if (m === 'w'){ x = r.right - 9; y = midY - 16; ok = vb - vt > 40; }
        else { x = midX - 16; y = r.bottom - 9; ok = r.bottom > barB + 10 && r.bottom < bottom + 10 && r.width > 90; }
        rh.style.visibility = ok && r.height > 0 ? '' : 'hidden';
        if (ok) rh.style.transform = 'translate(' + Math.max(2, Math.min(vw - 34, x)).toFixed(0) + 'px,' + Math.min(bottom - 30, y).toFixed(0) + 'px)';
      });
    }
  }
  // a tap while editing picks the innermost thing under it (a song before the list it is in); the app doesn't see it
  document.addEventListener('click', function(e){
    if (!editing || !partLayer.parentNode || partLayer.hidden) return;
    var t = e.target; if (!t || !t.closest || t.closest('#pw-edbar, #pw-sheet, #ls-studio, #pw-part-layer, .pw-zone, #pl-tabbar, .modal-overlay.open')) return;
    var el = t.closest('.pw-sub') || t.closest('.pw-part-ed');
    if (!el){ if (partSel) pick(null); return; }
    e.preventDefault(); e.stopPropagation();
    // tapping the picked song (or section, or playlist) again picks the part it sits in; once more lets go
    var cur = partSel && selEl(), outer = el.parentNode && el.parentNode.closest ? el.parentNode.closest('.pw-part-ed') : null;
    if (cur && cur === el) pick(el.classList.contains('pw-sub') && outer ? outer : null);
    else if (cur && cur.classList.contains('pw-part-ed') && cur.contains(el) && el.classList.contains('pw-sub')) pick(null);
    else pick(el);
  }, true);
  partLayer.addEventListener('click', function(e){
    var b = e.target.closest('button'); if (!b || !editing) return;
    e.preventDefault(); e.stopPropagation();
    var zone = partZone(), el = selEl(), d = subOfEl(el);
    if (b.dataset.pwPdel){
      edZone = zone; var i = find(b.dataset.pwPdel); if (i < 0) return;
      var it = items()[i]; if ((partDef(zone, it.o.key) || [])[3]){ toast('This one always stays. Move it anywhere instead.'); return; }
      pick(null); change(function(){ items().splice(i, 1); });
      toast(partName(zone, it.o.key) + ' removed. Undo or Add brings it back.');
    } else if (b.dataset.pwPgear){
      var g = PART_GEAR[b.dataset.pwPgear];
      if (g && window.PPStudio && window.PPStudio.partSheet){ closeSheet(); window.PPStudio.partSheet(g[0], g[1]); }
    } else if (d && (b.dataset.pwSdel || b.dataset.pwSback)){
      var on = !!b.dataset.pwSdel, id = partSel.id, nm = d.name(el);
      if (on && d.essential && d.essential(el)){ toast('This one always stays. Move it anywhere instead.'); return; }
      remember(); d.setHidden(id, on); subsMark();
      if (!on && el) el.classList.remove('pw-hid');
      toast(on ? '“' + nm + '” taken off this screen. It stays faded while you edit; tap it to put it back.' : '“' + nm + '” is back.');
      var keep = { sub: partSel.sub, id: id }; pick(null); setTimeout(function(){ partSel = keep; var x = selEl(); partSel = null; if (x) pick(x); }, 80);
    }
  });
  // moving a song, playlist or section by its tag's grip: it follows the finger; let go before or after another
  partLayer.addEventListener('pointerdown', function(e){
    var h = e.target.closest('[data-pw-sdrag]'), el = selEl(), d = subOfEl(el); if (!h || !d) return;
    e.preventDefault(); e.stopPropagation();
    var sc = el.parentNode; while (sc && sc !== document.body && !(sc.scrollHeight > sc.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(sc).overflowY))) sc = sc.parentNode;
    subDrag = { el:el, d:d, kind: el.dataset.pwSub, y0:e.clientY, lastY:e.clientY, sc: sc && sc !== document.body ? sc : document.scrollingElement, top0:0, target:null, after:false, raf:0 };
    subDrag.top0 = subDrag.sc.scrollTop;
    el.classList.add('pw-dragging'); body.classList.add('pw-drag-on');
    try { h.setPointerCapture(e.pointerId); } catch(err){}
  });
  partLayer.addEventListener('pointermove', function(e){
    var g = subDrag; if (!g) return;
    e.preventDefault(); g.lastY = e.clientY;
    var place = function(){ g.el.style.translate = '0 ' + (g.lastY - g.y0 + g.sc.scrollTop - g.top0) + 'px'; partsSoon(); };
    place();
    var best = null, bestD = 1e9;
    document.querySelectorAll('[data-pw-sub="' + g.kind + '"]').forEach(function(o){
      if (o === g.el || !o.getClientRects().length) return;
      var r = o.getBoundingClientRect(), dist = Math.abs(Math.max(r.top, Math.min(e.clientY, r.bottom)) - e.clientY) + (e.clientX < r.left || e.clientX > r.right ? 40 : 0);
      if (dist < bestD){ bestD = dist; best = { el:o, r:r }; }
    });
    document.querySelectorAll('.pw-sub.pw-drop-before, .pw-sub.pw-drop-after').forEach(function(x){ x.classList.remove('pw-drop-before', 'pw-drop-after'); });
    if (best){ var side = best.r.width < (best.el.parentNode.clientWidth || 1) * 0.9 && e.clientY > best.r.top && e.clientY < best.r.bottom;
      g.after = side ? e.clientX > best.r.left + best.r.width / 2 : e.clientY > best.r.top + best.r.height / 2; g.target = best.el; best.el.classList.add(g.after ? 'pw-drop-after' : 'pw-drop-before'); }
    if (!g.raf) g.raf = requestAnimationFrame(function auto(){
      if (subDrag !== g) return;
      var r = g.sc === document.scrollingElement ? { top:0, bottom:innerHeight } : g.sc.getBoundingClientRect();
      var v = g.lastY < r.top + 110 ? -12 : g.lastY > r.bottom - 110 ? 12 : 0;
      if (v){ g.sc.scrollTop += v; place(); }
      g.raf = v ? requestAnimationFrame(auto) : 0;
    });
  });
  function subDragEnd(){
    var g = subDrag; if (!g) return; subDrag = null;
    g.el.classList.remove('pw-dragging'); g.el.style.translate = ''; body.classList.remove('pw-drag-on');
    document.querySelectorAll('.pw-sub.pw-drop-before, .pw-sub.pw-drop-after').forEach(function(x){ x.classList.remove('pw-drop-before', 'pw-drop-after'); });
    if (g.target && g.target !== g.el){ if (g.kind === 'sec') remember(); g.d.move(g.el, g.target, g.after); setTimeout(subsMark, 60); }
  }
  partLayer.addEventListener('pointerup', subDragEnd);
  partLayer.addEventListener('pointercancel', subDragEnd);
  markHidden();

  // ---------- tab bar ----------
  var bar = document.getElementById('pl-tabbar');
  // ---------- Hold gestures on the main screens: the tab bar, the left half and the right half ----------
  // Each one runs an action of your choice (Settings > Appearance > Hold gestures). Holding the left or right half of an
  // empty spot used to always open the layout editor; that is now just the default for both, and it can be switched off.
  var HOLD_KEY = 'ppHoldMap', HOLD_LAYOUT_KEY = 'ppHoldLayout';
  var HOLD_DEF = { tab: 'bubble', left: 'editlayout', right: 'editlayout' };
  function holdRaw(){ var m = {}; try { m = JSON.parse(localStorage.getItem(HOLD_KEY) || '{}') || {}; } catch(e){} return m; }
  function holdMap(){
    var m = holdRaw();
    return { tab: m.tab || HOLD_DEF.tab, left: m.left || HOLD_DEF.left, right: m.right || HOLD_DEF.right };
  }
  // An area that is set to Nothing can hand its space to its neighbours (on unless switched off for that area).
  function holdFill(){ var f = holdRaw().fill || {}; return { tab: f.tab !== false, left: f.left !== false, right: f.right !== false }; }
  function holdSave(m, f){ try { localStorage.setItem(HOLD_KEY, JSON.stringify({ tab: m.tab, left: m.left, right: m.right, fill: f })); } catch(e){ if (typeof ppCaught === 'function') ppCaught(e); } }
  function holdLayoutOn(){ try { return localStorage.getItem(HOLD_LAYOUT_KEY) !== '0'; } catch(e){ return true; } }
  window.__ppHoldTab = function(){ return holdMap().tab; };
  // Is this area in use? (Nothing, or Edit layout while the layout hold is off, is not.)
  function holdUsed(zone){
    var a = holdMap()[zone];
    if (!a || a === 'none') return false;
    if (a === 'editlayout') return holdLayoutOn();
    return a === 'bubble' || !!(ACTIONS[a] && ACTIONS[a].run);
  }
  // Which area answers a press at x? onTab: the press is on the tab bar. Unused areas lend their space to a neighbour.
  function holdResolve(x, onTab){
    var f = holdFill(), half = x < innerWidth / 2 ? 'left' : 'right', other = half === 'left' ? 'right' : 'left';
    if (onTab){ if (holdUsed('tab')) return 'tab'; if (!f.tab) return null; }
    if (holdUsed(half)) return half;
    if (f[half] && holdUsed(other)) return other;
    return null;
  }
  // Does holding this area do anything of its own right now? ('bubble' on the tab bar is the Beat Bubble's own gesture)
  function holdRuns(zone){
    if (!zone) return false;
    var a = holdMap()[zone];
    if (!a || a === 'none' || a === 'bubble') return false;
    if (a === 'editlayout') return holdLayoutOn();
    return !!(ACTIONS[a] && ACTIONS[a].run);
  }
  function runHold(zone){
    if (!holdRuns(zone)) return;
    var a = holdMap()[zone];
    if (a === 'editlayout') startEdit(currentZoneOnScreen()); else runAction(a);
  }
  if (bar){
    var tbT = 0, tbX = 0, tbY = 0, tbAte = 0;
    bar.addEventListener('pointerdown', function(e){
      clearTimeout(tbT); tbT = 0; tbAte = 0;
      if (editing || !e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
      var tz = holdResolve(e.clientX, true); if (!holdRuns(tz)) return;
      tbX = e.clientX; tbY = e.clientY;
      tbT = setTimeout(function(){
        tbT = 0; if (editing) return;
        tbAte = Date.now(); if (navigator.vibrate) try { navigator.vibrate(15); } catch(err){}
        runHold(tz);
      }, PPTouch.HOLD_MS);
    });
    bar.addEventListener('pointermove', function(e){ if (tbT && PPTouch.moved(tbX, tbY, e.clientX, e.clientY)){ clearTimeout(tbT); tbT = 0; } });
    ['pointerup', 'pointercancel'].forEach(function(ev){ bar.addEventListener(ev, function(){ clearTimeout(tbT); tbT = 0; }); });
    // the release after a hold must not also tap the tab under the finger (this runs before the tab bar's own click handler)
    bar.addEventListener('click', function(e){ if (tbAte && Date.now() - tbAte < 1200){ tbAte = 0; e.stopImmediatePropagation(); e.preventDefault(); } }, true);
    bar.addEventListener('contextmenu', function(e){ if (tbT || Date.now() - tbAte < 700) e.preventDefault(); });
  }
  var BUILTIN_TABS = ['home','playlists','library','settings'];
  function tabsDefault(){ return BUILTIN_TABS.map(function(v){ return { id:v, type:'view', view:v }; }); }
  function tabList(){ return L.tabs || tabsDefault(); }
  function tabInfo(t){
    if (t.type === 'view'){ var b = bar && bar.querySelector('button[data-pl-view="' + t.view + '"]'); return { label: t.label || ACTIONS[t.view].label, icon: t.icon || null }; }
    if (t.type === 'page' && t.page === POMO_ID) return { label: t.label || 'Pendulum', icon: t.icon || 'alarm' };
    if (t.type === 'page'){ var p = pageById(t.page); return { label: t.label || (p ? p.name : 'Page'), icon: t.icon || 'page' }; }
    if (t.type === 'games') return { label: t.label || 'Games', icon: t.icon || 'game' };
    if (t.type === 'player') return { label: t.label || 'Playing', icon: t.icon || 'headphones' };
    var a = ACTIONS[t.action] || ACTIONS.shuffleall; return { label: t.label || a.label, icon: t.icon || a.icon };
  }
  var origLabels = {};
  function applyTabs(){
    if (!bar) return;
    bar.querySelectorAll('.pw-tab').forEach(function(b){ b.remove(); });
    // Lite has no Pendulum: its tab stays in the saved bar (for when Lite is switched off) but is not shown
    var list = tabList().filter(function(t){ return !(PEND_OFF && t.type === 'page' && t.page === POMO_ID); }), ind = document.getElementById('pl-tab-ind');
    BUILTIN_TABS.forEach(function(v){
      var b = bar.querySelector('button[data-pl-view="' + v + '"]'); if (!b) return;
      if (!origLabels[v]) origLabels[v] = { label: b.querySelector('span').textContent, svg: b.querySelector('svg').outerHTML };
      var t = list.find(function(x){ return x.type === 'view' && x.view === v; });
      b.hidden = !t;
      b.querySelector('span').textContent = (t && t.label) || origLabels[v].label;
      var cur = b.querySelector('svg'), want = t && t.icon ? svg(t.icon) : origLabels[v].svg;
      if (cur.outerHTML !== want){ var tmp = document.createElement('div'); tmp.innerHTML = want; b.replaceChild(tmp.firstChild, cur); }
    });
    list.forEach(function(t){
      var el;
      if (t.type === 'view') el = bar.querySelector('button[data-pl-view="' + t.view + '"]');
      else {
        var info = tabInfo(t);
        el = document.createElement('button'); el.type = 'button'; el.className = 'pw-tab'; el.dataset.pwTab = t.id;
        if (t.type === 'games') el.setAttribute('data-pp-games', '');
        el.setAttribute('aria-label', info.label);
        el.innerHTML = svg(info.icon) + '<span>' + esc(info.label) + '</span>';
      }
      if (el) bar.insertBefore(el, ind || null);
    });
    body.style.setProperty('--pw-tabs', list.length);
    body.classList.toggle('pw-tabs-scroll', list.length > 5);
    // the arrows go at the two ends, around the tabs
    bar.insertBefore(tbArrowL, bar.firstChild); bar.appendChild(tbArrowR);
    syncTabs(); tbArrows();
  }
  function syncTabs(){
    if (!bar) return;
    bar.querySelectorAll('.pw-tab').forEach(function(b){
      var t = tabList().find(function(x){ return x.id === b.dataset.pwTab; });
      b.classList.toggle('active', !!(t && t.type === 'page' && t.page === openPageId));
    });
    if (openPageId) bar.querySelectorAll('button[data-pl-view]').forEach(function(b){ b.classList.remove('active'); });
    else {
      var K = kit(), v = K ? K.view() : 'home';
      bar.querySelectorAll('button[data-pl-view]').forEach(function(b){ b.classList.toggle('active', b.dataset.plView === v); });
    }
    showActiveTab();
  }
  // Arrows at the ends of a bar that slides: shown when there are more tabs that way, a tap slides it a screen's worth.
  function tbArrowEl(side){
    var s = document.createElement('span'); s.className = 'pw-tb-arrow pw-tb-' + side;
    s.innerHTML = '<i role="button" aria-label="' + (side === 'l' ? 'Earlier tabs' : 'More tabs') + '">' + svg(side === 'l' ? 'chevl' : 'chevr') + '</i>';
    s.addEventListener('click', function(e){
      e.stopPropagation(); if (!bar) return;
      var w = bar.clientWidth, step = Math.max(1, Math.round(w / 5)) * 4;
      bar.scrollBy({ left: side === 'l' ? -step : step, behavior: 'smooth' });
    });
    return s;
  }
  var tbArrowL = tbArrowEl('l'), tbArrowR = tbArrowEl('r');
  function tbArrows(){
    if (!bar) return;
    var on = body.classList.contains('pw-tabs-scroll');
    if (!on){ bar.classList.remove('pw-more-l', 'pw-more-r'); return; }   // nothing to measure: no layout forced
    var sl = bar.scrollLeft, max = bar.scrollWidth - bar.clientWidth;
    bar.classList.toggle('pw-more-l', on && sl > 4);
    bar.classList.toggle('pw-more-r', on && sl < max - 4);
  }
  if (bar){ bar.addEventListener('scroll', tbArrows, { passive:true }); window.addEventListener('resize', tbArrows); }
  // When the bar slides, keep the tab you are on in view.
  function showActiveTab(){
    if (!bar || !body.classList.contains('pw-tabs-scroll')) return;
    var a = bar.querySelector('button.active'); if (!a || !a.offsetWidth) return;
    var l = a.offsetLeft, r = l + a.offsetWidth, sl = bar.scrollLeft, w = bar.clientWidth;
    if (l < sl) bar.scrollTo({ left: l - 8, behavior: 'smooth' });
    else if (r > sl + w) bar.scrollTo({ left: r - w + 8, behavior: 'smooth' });
  }
  if (bar) bar.addEventListener('click', function(e){
    var b = e.target.closest('button'); if (!b) return;
    if (b.dataset.plView){
      if (openPageId){ var same = kit() && kit().view() === b.dataset.plView; closePage(); if (same){ e.stopImmediatePropagation(); syncTabs(); } }
      return;
    }
    var t = tabList().find(function(x){ return x.id === b.dataset.pwTab; }); if (!t) return;
    if (t.type === 'page') openPage(t.page);
    else if (t.type === 'player') runAction('player');
    else if (t.type === 'action') runAction(t.action, t);
  }, true);
  // Holding a tab no longer edits (it is the Beat Bubble's gesture when nothing is loaded); no browser menu either.
  if (bar) bar.addEventListener('contextmenu', function(e){ if (e.target.closest('.pw-tab, button[data-pl-view]')) e.preventDefault(); });
  // Long-press an empty spot on a screen (Home, Playlists, Library, Settings, Pendulum, pages): edit that screen.
  // Anything with a press of its own is left alone, and so are the player and video, which have their own gestures.
  var SCREEN_HOLD_SKIP = 'button, a, input, select, textarea, label, summary, canvas, video, [contenteditable], [role="button"], [role="slider"], [tabindex], ' +
    '[draggable="true"], [data-act], [data-idx], [data-pw-act], [data-pw-hold], [data-pw-tap], .ph-card, .ph-row, .ph-trk, .pw-box, .settings-section summary, ' +
    // Library rows, group tiles and "New on this phone" bundles start selecting on a hold of their own
    '.track, .lib-group, .lib-group-head, .found-bundle, .found-item, ' +
    '#pl-tabbar, #pl-mini, #select-bar, #ph-select-bar, #bb-open, #pw-sheet, #pw-edbar, #ls-studio, .modal-overlay, .modal-open, [role="dialog"], [aria-modal="true"]';
  var scT = 0, scX = 0, scY = 0, scAte = 0;
  function scCancel(){ clearTimeout(scT); scT = 0; }
  document.addEventListener('pointerdown', function(e){
    scCancel(); scAte = 0;
    if (editing || !e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
    var t = e.target, K = kit(); if (!t || !t.closest || !K || !K.on() || body.hasAttribute('data-pl-player') || body.classList.contains('select-mode') || t.closest(SCREEN_HOLD_SKIP)) return;
    scX = e.clientX; scY = e.clientY;
    var zone = holdResolve(scX, false);
    if (!holdRuns(zone)) return;   // nothing is set for this side (or the layout hold is switched off): leave the press alone
    scT = setTimeout(function(){
      scT = 0; if (editing || body.classList.contains('bb-open') || body.classList.contains('select-mode')) return;
      scAte = Date.now(); if (navigator.vibrate) try { navigator.vibrate(15); } catch(err){}
      runHold(zone);
    }, PPTouch.HOLD_MS);
  }, true);
  document.addEventListener('pointermove', function(e){ if (scT && PPTouch.moved(scX, scY, e.clientX, e.clientY)) scCancel(); }, true);
  ['pointerup', 'pointercancel', 'scroll'].forEach(function(ev){ document.addEventListener(ev, scCancel, true); });
  window.addEventListener('click', function(e){ if (scAte && Date.now() - scAte < 1500){ scAte = 0; e.stopImmediatePropagation(); e.preventDefault(); } }, true);
  // Settings > Appearance > Hold gestures
  (function(){
    var pane = document.getElementById('sidebar-pane-settings'); if (!pane || document.getElementById('hold-zones-section')) return;
    var ZONES = [['tab', 'Hold the tab bar', 'The bar along the bottom.'], ['left', 'Hold the left side', 'An empty spot on the left half of a screen.'], ['right', 'Hold the right side', 'An empty spot on the right half of a screen.']];
    function options(zone, cur){
      var h = '<option value="none"' + (cur === 'none' ? ' selected' : '') + '>Nothing</option>';
      if (zone === 'tab') h += '<option value="bubble"' + (cur === 'bubble' ? ' selected' : '') + '>Beat Bubble (when nothing is loaded)</option>';
      Object.keys(ACTIONS).filter(function(a){ return ACTIONS[a].run && a !== 'page' && !ACTIONS[a].games; }).forEach(function(a){
        h += '<option value="' + a + '"' + (cur === a ? ' selected' : '') + '>' + esc(ACTIONS[a].label) + '</option>';
      });
      return h;
    }
    var sec = document.createElement('div'); sec.className = 'settings-section'; sec.id = 'hold-zones-section';
    var html = '<div class="settings-section-label">Hold gestures</div>' +
      '<div class="settings-row"><div class="settings-row-text"><div class="settings-row-title">Hold to edit the layout</div>' +
      '<div class="settings-row-sub">Off: holding never opens the layout editor, even where it is chosen below. Edit layout in Customize still works.</div></div>' +
      '<label class="settings-switch"><input type="checkbox" id="pp-hold-layout"><span class="settings-switch-track"><span class="settings-switch-thumb"></span></span></label></div>';
    ZONES.forEach(function(z){
      html += '<div class="settings-row" style="margin-top:12px;"><div class="settings-row-text"><div class="settings-row-title">' + z[1] + '</div>' +
        '<div class="settings-row-sub">' + z[2] + '</div></div><select data-hold-zone="' + z[0] + '"></select></div>';
    });
    html += '<div class="settings-row" style="margin-top:12px;"><div class="settings-row-text"><div class="settings-row-title">Show hold areas</div>' +
      '<div class="settings-row-sub">Outlines the three areas on the screen. Tap one there to choose what it does, or to let its neighbours use its space when it is set to Nothing.</div></div>' +
      '<button type="button" id="pp-hold-show" class="settings-btn">Show</button></div>';
    html += '<div class="settings-row" style="margin-top:12px;"><div class="settings-row-text"><div class="settings-row-sub">Holding a song or a bundle still starts selecting. Reset puts all three back to how they were.</div></div>' +
      '<button type="button" id="pp-hold-reset" class="settings-btn">Reset</button></div>';
    sec.innerHTML = html;
    var anchor = document.getElementById('storage-section');
    if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(sec, anchor); else pane.appendChild(sec);
    var sw = sec.querySelector('#pp-hold-layout');
    function paint(){
      var m = holdMap(); sw.checked = holdLayoutOn();
      sec.querySelectorAll('select[data-hold-zone]').forEach(function(s){ s.innerHTML = options(s.dataset.holdZone, m[s.dataset.holdZone]); });
    }
    sw.addEventListener('change', function(){ try { localStorage.setItem(HOLD_LAYOUT_KEY, sw.checked ? '1' : '0'); } catch(e){ if (typeof ppCaught === 'function') ppCaught(e); } });
    sec.addEventListener('change', function(e){
      var s = e.target.closest && e.target.closest('select[data-hold-zone]'); if (!s) return;
      var m = holdMap(); m[s.dataset.holdZone] = s.value; holdSave(m, holdFill());
    });
    sec.querySelector('#pp-hold-reset').addEventListener('click', function(){
      try { localStorage.removeItem(HOLD_KEY); localStorage.removeItem(HOLD_LAYOUT_KEY); } catch(e){}
      paint();
    });
    paint();

    // ----- the outlines: where each hold area is, what it does, and tap one to change it -----
    var ov = null, pick = null;
    var NAMES = { tab: 'Tab bar', left: 'Left side', right: 'Right side' }, COL = { tab: '#b18cff', left: '#3ddc97', right: '#5bb4ff' };
    function actLabel(a){
      if (!a || a === 'none') return 'Nothing';
      if (a === 'bubble') return 'Beat Bubble';
      if (a === 'editlayout') return holdLayoutOn() ? 'Edit this layout' : 'Edit this layout (switched off)';
      return ACTIONS[a] ? ACTIONS[a].label : a;
    }
    function areas(){
      var W = innerWidth, H = innerHeight, r = bar && bar.getBoundingClientRect(), top = r && r.height > 8 ? r.top : H - 58;
      var f = holdFill(), u = { tab: holdUsed('tab'), left: holdUsed('left'), right: holdUsed('right') };
      var tabShared = !u.tab && f.tab && (u.left || u.right), sideH = tabShared ? H : top;
      var nat = { tab: { x: 0, y: top, w: W, h: H - top }, left: { x: 0, y: 0, w: W / 2, h: top }, right: { x: W / 2, y: 0, w: W / 2, h: top } };
      var eff = { tab: u.tab ? nat.tab : null, left: null, right: null };
      var lAll = !u.right && f.right && u.left, rAll = !u.left && f.left && u.right;
      if (u.left) eff.left = { x: 0, y: 0, w: lAll ? W : W / 2, h: sideH };
      if (u.right) eff.right = { x: rAll ? 0 : W / 2, y: 0, w: rAll ? W : W / 2, h: sideH };
      var who = {};   // for an unused area: who has its space now
      if (!u.tab) who.tab = tabShared ? (u.left && u.right ? 'given to both sides' : u.left ? 'given to the left side' : 'given to the right side') : null;
      if (!u.left) who.left = rAll ? 'given to the right side' : null;
      if (!u.right) who.right = lAll ? 'given to the left side' : null;
      return { nat: nat, eff: eff, used: u, who: who, W: W, H: H };
    }
    function box(r, col, dashed, fill){
      return '<div style="position:fixed;left:' + r.x + 'px;top:' + r.y + 'px;width:' + r.w + 'px;height:' + r.h + 'px;box-sizing:border-box;pointer-events:none;border:2px ' +
        (dashed ? 'dashed' : 'solid') + ' ' + col + ';background:' + (fill ? col + '22' : 'transparent') + ';border-radius:10px;"></div>';
    }
    function chip(z, a){
      var r = a.nat[z], used = a.used[z], cur = holdMap()[z], sub = used ? actLabel(cur) : (a.who[z] ? 'Nothing · ' + a.who[z] : 'Nothing · stays empty');
      var wd = Math.min(r.w - 16, 200), small = r.h < 100, ch = small ? 46 : 56;
      return '<button type="button" data-chip="' + z + '" style="position:fixed;left:' + (r.x + r.w / 2 - wd / 2) + 'px;top:' + (r.y + r.h / 2 - ch / 2) + 'px;width:' + wd + 'px;height:' + ch + 'px;padding:' + (small ? '4px 8px' : '8px 10px') + ';overflow:hidden;' +
        'pointer-events:auto;cursor:pointer;border-radius:12px;border:1.5px solid ' + COL[z] + ';background:rgba(14,16,20,.92);color:#fff;font:inherit;text-align:center;line-height:1.25;">' +
        '<b style="display:block;font-size:13px;color:' + COL[z] + ';">' + NAMES[z] + '</b><span style="display:block;font-size:' + (small ? 11 : 12) + 'px;opacity:' + (used ? 1 : .7) + ';">' + esc(sub) + '</span></button>';
    }
    function sheet(z){
      var cur = holdMap()[z], f = holdFill(), nb = z === 'tab' ? 'the sides' : z === 'left' ? 'the right side' : 'the left side';
      return '<div data-sheet style="position:fixed;left:12px;right:12px;bottom:' + (areas().H - areas().nat.tab.y + 12) + 'px;pointer-events:auto;padding:14px;border-radius:16px;background:#14171c;border:1.5px solid ' + COL[z] + ';color:#fff;box-shadow:0 8px 30px rgba(0,0,0,.5);">' +
        '<div style="font-weight:600;margin-bottom:8px;">Hold the ' + NAMES[z].toLowerCase() + '</div>' +
        '<select data-pick style="width:100%;margin-bottom:10px;">' + options(z, cur) + '</select>' +
        (cur === 'none' ? '<label style="display:flex;gap:8px;align-items:center;font-size:13px;margin-bottom:10px;"><input type="checkbox" data-fill ' + (f[z] ? 'checked' : '') + '> Let ' + nb + ' use this space</label>' : '') +
        '<button type="button" data-sheet-done style="width:100%;padding:10px;border-radius:12px;border:1.5px solid #fff;background:transparent;color:#fff;font:inherit;font-weight:600;cursor:pointer;">Done</button></div>';
    }
    function render(){
      if (!ov) return;
      var a = areas(), h = '';
      ['tab', 'left', 'right'].forEach(function(z){
        if (a.eff[z]) h += box(a.eff[z], COL[z], false, true);
        if (!a.eff[z] || a.eff[z] !== a.nat[z]) h += box(a.nat[z], COL[z], true, false);
      });
      h += '<div style="position:fixed;left:0;right:0;top:calc(env(safe-area-inset-top,0px) + 54px);text-align:center;pointer-events:none;font-size:12px;color:#fff;text-shadow:0 1px 3px #000;padding:0 16px;">Tap an area to change what holding it does.<br>Buttons, rows and cards keep their own holds.</div>';
      h += '<button type="button" data-ov-done style="position:fixed;right:10px;top:calc(env(safe-area-inset-top,0px) + 8px);pointer-events:auto;padding:8px 18px;border-radius:999px;border:1.5px solid #fff;background:#14171c;color:#fff;font:inherit;font-weight:600;cursor:pointer;">Done</button>';
      ['tab', 'left', 'right'].forEach(function(z){ h += chip(z, a); });
      if (pick) h += sheet(pick);
      ov.innerHTML = h;
    }
    function closeOv(){ if (ov){ ov.remove(); ov = null; pick = null; window.removeEventListener('resize', render); } }
    function openOv(){
      if (ov) return;
      ov = document.createElement('div'); ov.id = 'pp-hold-ov';
      ov.style.cssText = 'position:fixed;inset:0;z-index:2147483000;background:rgba(0,0,0,.45);font-family:inherit;';
      ov.addEventListener('click', function(e){
        var t = e.target; if (!t.closest) return;
        if (t.closest('[data-ov-done]') || t.closest('[data-sheet-done]')){ if (t.closest('[data-sheet-done]')) { pick = null; render(); } else closeOv(); return; }
        var c = t.closest('[data-chip]'); if (c){ pick = c.dataset.chip; render(); return; }
        if (!t.closest('[data-sheet]')){ pick = null; render(); }
      });
      ov.addEventListener('change', function(e){
        var m = holdMap(), f = holdFill();
        if (e.target.matches('[data-pick]')){ m[pick] = e.target.value; holdSave(m, f); paint(); render(); }
        else if (e.target.matches('[data-fill]')){ f[pick] = e.target.checked; holdSave(m, f); render(); }
      });
      document.body.appendChild(ov); window.addEventListener('resize', render); render();
    }
    window.__ppHoldAreas = openOv;
    sec.querySelector('#pp-hold-show').addEventListener('click', openOv);
  })();
  document.addEventListener('contextmenu', function(e){ if (scT || Date.now() - scAte < 700) e.preventDefault(); }, true);
  // Swiping between tabs (player-layout.js) goes through the tab bar as it is laid out: the built-in tabs and the
  // pages, in the bar's order. Tabs that run an action (the player, games, a button) are stepped over.
  window.__ppPwSwipe = {
    pageEl: pageEl,
    pageOpen: function(){ return openPageId; },
    targets: function(){
      var out = []; if (!bar) return out;
      bar.querySelectorAll('button[data-pl-view], .pw-tab').forEach(function(b){
        if (b.hidden) return;
        if (b.dataset.plView){ out.push({ view: b.dataset.plView }); return; }
        var t = tabList().find(function(x){ return x.id === b.dataset.pwTab; });
        if (t && t.type === 'page' && (pageById(t.page) || t.page === POMO_ID)) out.push({ page: t.page });
      });
      return out;
    },
    openPage: openPage, closePage: closePage
  };
  function goView(v){
    closePage();
    var K = kit(); if (!K) return;
    if (!K.on()){ var s = document.querySelector('.sidebar-tab[data-sidebar-tab="' + (v === 'settings' ? 'settings' : 'playlist') + '"]'); if (s) s.click(); return; }
    K.goTab(v);
  }

  // ---------- clicks on widgets ----------
  document.addEventListener('click', function(e){
    var el = e.target.closest && e.target.closest('[data-pw-act]'); if (!el || editing) return;
    if (!el.closest('.pw-zone')) return;
    var act = el.dataset.pwAct;
    if (act === 'reshuffle'){ randomSeed = Math.random(); refreshAll(); return; }
    if (act === 'openpl'){ closePage(); var K = kit(); if (K) K.goTab('playlists'); setTimeout(function(){ if (window.__ppOpenPlaylist) window.__ppOpenPlaylist(el.dataset.pl); }, 50); return; }
    var w = wapi();
    if (act === 'jump'){ if (w) w.jump(+el.dataset.i); liveSoon(); return; }
    if (act === 'qjump' || act === 'qrm'){ var Qa = window.__ppQueue; if (Qa){ if (act === 'qjump') Qa.jumpAt(+el.dataset.pos); else Qa.removeAt(+el.dataset.pos); } liveSoon(); return; }
    if (act === 'qopen' || act === 'qadd'){ if (window.ppOpenQueue) window.ppOpenQueue({ from: el.closest('.pw-cardwrap') || el, add: act === 'qadd' }); return; }
    if (act === 'seek'){ if (w) w.seek(+el.dataset.s); return; }
    if (act === 'bmadd'){ if (!kit() || !kit().hasTrack()){ toast('Play something first.'); return; } if (click('bm-add')){ toast('Bookmark added.'); setTimeout(liveSoon, 50); } return; }
    if (act === 'eqp'){ var b = document.querySelector('#eq-preset-row button[data-eq-preset="' + el.dataset.p + '"]'); if (b){ b.click(); toast('Sound: ' + eqLabel(el.dataset.p)); } setTimeout(liveSoon, 30); return; }
    if (act === 'sleepset'){ if (!w) return; var m = el.dataset.m;
      if (m === 'off') runAction('sleepoff'); else if (m === 'end') runAction('sleepend'); else { w.sleepFor(+m); toast('Sleep timer: ' + (m === '60' ? '1 hour' : m + ' minutes') + '.'); liveSoon(); }
      return; }
    if (act === 'game'){ if (window.__ppGames) window.__ppGames.open(el.dataset.g); return; }
    if (act === 'mute'){ var vo = document.getElementById('volume'); if (!vo) return; if (+vo.value > 0){ volBefore = +vo.value; inputTo('volume', 0); } else inputTo('volume', volBefore || 80); liveSoon(); return; }
    if (act === 'speed'){ if (inputTo('speed-slider', el.dataset.v)) toast('Speed: ' + el.dataset.v + '×'); liveSoon(); return; }
    if (act === 'sw'){ var all = swAll(), s = all[el.dataset.id] || {};
      if (el.dataset.op === 'reset') s = {};
      else if (s.run){ s.acc = (s.acc || 0) + Date.now() - s.start; s.run = false; }
      else { s.start = Date.now(); s.run = true; }
      all[el.dataset.id] = s; swSave(all); startTick(); liveSoon(); return; }
    runAction(act, { page: el.dataset.pwPage });
  });
  // Sliders in widgets: the progress bar and the volume.
  document.addEventListener('input', function(e){
    var r = e.target; if (!r.dataset || !r.dataset.pwRange || editing) return;
    r._drag = true; r.style.setProperty('--p', (r.dataset.pwRange === 'seek' ? +r.value / 10 : +r.value) + '%');
    if (r.dataset.pwRange === 'vol'){ var v = document.getElementById('volume'); if (v){ v.value = r.value; v.dispatchEvent(new Event('input', { bubbles:true })); } }
    liveSoon();
  });
  document.addEventListener('change', function(e){
    var r = e.target; if (!r.dataset || !r.dataset.pwRange || editing) return;
    if (r.dataset.pwRange === 'seek'){ var w = wapi(), tm = media2(); if (w && tm.d) w.seek(+r.value / 1000 * tm.d); }
    else { var v = document.getElementById('volume'); if (v) v.dispatchEvent(new Event('change', { bubbles:true })); }
    setTimeout(function(){ r._drag = false; liveSoon(); }, 250);
  });
  document.addEventListener('submit', function(e){
    var f = e.target; if (!f.matches || !f.matches('[data-pw-search]')) return;
    e.preventDefault(); if (editing) return;
    var q = f.querySelector('input').value.trim();
    goView('library');
    setTimeout(function(){ var s = document.getElementById('track-search'); if (!s) return; s.value = q; s.dispatchEvent(new Event('input', { bubbles:true })); s.scrollIntoView({ block:'center' }); }, 120);
  });
  // "Ask Bloopy" boxes send what was typed into Bloopy's own chat.
  document.addEventListener('submit', function(e){
    var f = e.target; if (!f.matches || !f.matches('[data-pw-bloopy]')) return;
    e.preventDefault(); if (editing) return;
    var inp = f.querySelector('input'), v = inp.value.trim(); inp.value = ''; inp.blur();
    askBloopy(v);
  });
  // A tap or long press on a widget can run an action of its own (Settings > Every widget). The widget's own
  // buttons, rows and fields keep working: a tap on them is theirs.
  var holdT = 0, holdEl = null, holdX = 0, holdY = 0, ateClick = 0;
  function ownControl(t, box){ var c = t.closest('button, a, input, select, textarea, label, form, [data-pw-act], [data-act], .ph-card, .ph-row, .ph-list, canvas, .pw-ifx-obj, .pw-tdo, .pw-tc, .pw-dice'); return c && box.contains(c) ? c : null; }
  function runTap(box, kind){ var a = box.getAttribute('data-pw-' + kind), pg = box.getAttribute('data-pw-' + (kind === 'tap' ? 'tpage' : 'hpage')); if (a) runAction(a, { page: pg }); }
  document.addEventListener('click', function(e){
    if (Date.now() - ateClick < 700){ ateClick = 0; e.preventDefault(); e.stopPropagation(); return; }
    if (editing || !e.target.closest) return;
    var box = e.target.closest('[data-pw-tap]'); if (!box || ownControl(e.target, box)) return;
    runTap(box, 'tap');
  }, true);
  document.addEventListener('pointerdown', function(e){
    if (editing || !e.target.closest || (e.pointerType === 'mouse' && e.button !== 0)) return;
    var box = e.target.closest('[data-pw-hold]'); if (!box) return;
    holdEl = box; holdX = e.clientX; holdY = e.clientY; clearTimeout(holdT);
    holdT = setTimeout(function(){
      if (!holdEl) return;
      var b = holdEl; holdEl = null; ateClick = Date.now();
      try { if (navigator.vibrate) navigator.vibrate(12); } catch(err){}
      runTap(b, 'hold');
    }, PPTouch.HOLD_MS);
  }, true);
  document.addEventListener('pointermove', function(e){ if (holdEl && PPTouch.moved(holdX, holdY, e.clientX, e.clientY)){ holdEl = null; clearTimeout(holdT); } }, true);
  ['pointerup', 'pointercancel'].forEach(function(ev){ document.addEventListener(ev, function(){ holdEl = null; clearTimeout(holdT); }, true); });
  document.addEventListener('contextmenu', function(e){ if (!editing && e.target.closest && e.target.closest('[data-pw-hold]')) e.preventDefault(); }, true);
  // Rows on a page / in the player play through Home's own handler, which these zones aren't inside.
  pageEl.addEventListener('click', function(e){
    if (editing) return;
    var c = e.target.closest('[data-act="play-video"]'); if (!c) return;
    var q = c.closest('[data-pw-q]'), A = api(), K = kit(); if (!A || !K) return;
    var i = +c.dataset.idx, queue = q ? q.dataset.pwQ.split(',').filter(Boolean).map(Number) : null;
    if (!queue){ var d = data(null); queue = c.dataset.src === 'audio' ? d.aud : c.dataset.src === 'history' ? d.hist.map(function(x){ return x.i; }) : d.vid; }
    K.playFrom(i, queue);
  });

  // ---------- refresh ----------
  function refreshAll(){
    var K = kit(); if (K) K.renderHome(true);
    renderPage(); renderPlayer(); renderLibrary(); renderMids(); renderSettingsZones(); applyTabs(); applyHide(); markHidden();
  }
  var dataTimer = null;
  function onData(){ clearTimeout(dataTimer); dataTimer = setTimeout(function(){ if (openPageId && !editing) renderPage(); if (!editing){ renderPlayer(); renderLibrary(); renderMids(); renderSettingsZones(); } }, 120); }
  // Rows on the Playlists page need re-rendering when the library changes, like Home's.

  // ======================= edit mode =======================
  var edBar = document.createElement('div'); edBar.id = 'pw-edbar'; edBar.hidden = true;
  edBar.innerHTML = '<button type="button" class="pw-ed-done" data-ed="done">Done</button><div class="pw-ed-title"></div>' +
    '<button type="button" data-ed="area" aria-label="Where it shows" hidden>' + svg('sliders') + '</button>' +
    '<button type="button" data-ed="look" aria-label="Look" hidden>' + svg('palette') + '</button>' +
    '<button type="button" data-ed="undo" aria-label="Undo">' + svg('undo') + '</button><button type="button" class="pw-ed-add" data-ed="add">' + svg('plus') + 'Add</button>';
  body.appendChild(edBar);
  var sheet = document.createElement('div'); sheet.id = 'pw-sheet'; sheet.hidden = true;
  sheet.innerHTML = '<div class="pw-sheet-card" role="dialog" aria-modal="true"><div class="pw-sheet-head"><b></b><button type="button" class="pw-sheet-x" aria-label="Close">' + svg('x') + '</button></div><div class="pw-sheet-body"></div></div>';
  body.appendChild(sheet);
  var sheetBody = sheet.querySelector('.pw-sheet-body'), sheetTitle = sheet.querySelector('.pw-sheet-head b');

  /**
   * The tab on top of every editing sheet: drag the sheet down to see the screen behind it (it stops with its title
   * still showing), back up for all of it, or flick it away to close it. A tap on the tab moves it between the two.
   * While it is lowered the screen behind can be used. [wrap] gets 'pw-sheet-low' while lowered.
   * Shared with the layout studio (window.PPSheetDrag).
   */
  function sheetDrag(card, wrap, onClose){
    var grab = document.createElement('div'); grab.className = 'pw-grab'; grab.setAttribute('role', 'button'); grab.setAttribute('aria-label', 'Drag to move this panel'); grab.innerHTML = '<i></i>';
    card.insertBefore(grab, card.firstChild);
    var off = 0, drag = false, moved = false, pid = null, y0 = 0, start = 0, trail = [];
    function maxOff(){ var h = card.querySelector('.pw-sheet-head'); return Math.max(0, card.offsetHeight - grab.offsetHeight - (h ? h.offsetHeight : 40)); }
    function set(v, anim){
      off = Math.max(0, Math.min(maxOff(), v));
      card.style.transition = anim ? 'transform .24s cubic-bezier(.2,.8,.2,1)' : 'none';
      card.style.transform = off > 0.5 ? 'translateY(' + off.toFixed(1) + 'px)' : '';
      wrap.classList.toggle('pw-sheet-low', off > 8);
    }
    function down(e){
      if (e.target.closest && e.target.closest('button:not(.pw-grab), input, select, textarea, a')) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      drag = true; moved = false; pid = e.pointerId; y0 = e.clientY; start = off; trail = [[performance.now(), e.clientY]];
      try { e.currentTarget.setPointerCapture(pid); } catch(x){}
    }
    function move(e){
      if (!drag || e.pointerId !== pid) return;
      var dy = e.clientY - y0; if (Math.abs(dy) > 4) moved = true;
      trail.push([performance.now(), e.clientY]); while (trail.length > 2 && performance.now() - trail[0][0] > 100) trail.shift();
      set(start + dy, false);
    }
    function up(e){
      if (!drag || e.pointerId !== pid) return; drag = false;
      if (!moved) return;
      var a = trail[0], b = trail[trail.length - 1], v = (b[1] - a[1]) / Math.max(16, b[0] - a[0]), m = maxOff();
      if (v > PPTouch.FLICK && start >= m - 2){ set(0, false); onClose(); return; }      // flicked down from the lowest spot: away
      set(v > PPTouch.FLICK ? m : v < -PPTouch.FLICK ? 0 : (off > m / 2 ? m : 0), true);
    }
    [grab, card.querySelector('.pw-sheet-head')].forEach(function(z){
      if (!z) return; z.style.touchAction = 'none';
      z.addEventListener('pointerdown', down); z.addEventListener('pointermove', move);
      z.addEventListener('pointerup', up); z.addEventListener('pointercancel', up);
    });
    grab.addEventListener('click', function(){ if (moved){ moved = false; return; } set(off > 8 ? 0 : maxOff(), true); });
    return { reset: function(){ set(0, false); }, low: function(){ return off > 8; } };
  }
  window.PPSheetDrag = sheetDrag;
  var sheetMove = sheetDrag(sheet.querySelector('.pw-sheet-card'), sheet, function(){ closeSheet(); });
  function openSheet(title, html){ sheetMove.reset(); sheetTitle.textContent = title; sheetBody.innerHTML = html; sheet.hidden = false; sheetBody.scrollTop = 0; }
  function closeSheet(){ sheet.hidden = true; sheetBody.innerHTML = ''; sheetMove.reset(); }
  sheet.addEventListener('click', function(e){ if (e.target === sheet || e.target.closest('.pw-sheet-x')) closeSheet(); });

  var ZNAMES = { home:'Home', player:'Above the controls', 'player-top':'Top of the player', video:'Over the video', playlists:'Top of Playlists', library:'Top of the Library',
    'lib-mid':'In the list', 'pls-mid':'Among your playlists', settings:'Settings', 'set-top':'Top of Settings', 'set-play':'After Playback', 'set-lib':'After Library & playlists',
    'set-look':'After Appearance & layout', 'set-data':'After Backup & storage', 'set-fun':'After Rewards & games', ring:'the ringing screen', 'pend-top':'Pendulum' };
  function zoneName(z){ return ZNAMES[z] || ((pageById(z.slice(5)) || {}).name || 'Page'); }
  function sessionName(ed){ return ed === 'player' ? 'the player' : ed === 'video' ? 'the video overlay' : ed === 'library' ? 'the Library' : ed === 'playlists' ? 'Playlists' : ed === 'settings' ? 'Settings' : ed === 'pendulum' ? 'Pendulum' : zoneName(ed); }
  function currentZoneOnScreen(){ var K = kit(); return rsOn() ? 'ring' : openPageId === POMO_ID ? 'pendulum' : openPageId ? 'page:' + openPageId : body.hasAttribute('data-pl-player') ? (body.classList.contains('pl-video') ? 'video' : 'player') : K && K.view() === 'playlists' ? 'playlists' : K && K.view() === 'library' ? 'library' : K && K.view() === 'settings' ? 'settings' : 'home'; }
  // The look of each screen (what the old layout studio set): presets and every part's choices, from the Look button.
  function lookOf(zone){ return { player:'aud', video:'vid', library:'lib', playlists:'pls', settings:'set' }[zone] || null; }
  function startEdit(zone){
    var K = kit();
    if (!K || !K.on()){ toast('Layout editing works in the media player layout (Settings).'); return; }
    // Work out first whether the spot can be shown; if not, say why and leave everything as it is.
    if (zone.indexOf('page:') === 0 && !pageById(zone.slice(5))){ toast('That page no longer exists.'); return; }
    if (zone === 'pendulum' && PEND_OFF){ pendLite(); return; }
    if (zone === 'player' || zone === 'video'){
      var A0 = api(), t0 = A0 && A0.currentIndex() >= 0 ? A0.tracks()[A0.currentIndex()] : null;
      if (!K.hasTrack() || !t0 || (zone === 'video' && t0.kind !== 'video')){ toast(zone === 'video' ? 'Play a video first, then edit what shows over it.' : 'Play something first, then edit the player.'); return; }
      if (zone === 'player' && t0.kind === 'video'){ toast('Play a song (not a video) to edit the music player.'); return; }
    }
    if (editing && editing !== zone){ editing = null; edZone = null; body.classList.remove('pw-editing'); edBar.hidden = true; closeSheet(); partsStop(); }
    var ov = document.getElementById('customize-modal-overlay'); if (ov) ov.classList.remove('open');
    // Home, Playlists and pages sit under the music/video player: close it so the spot is on screen.
    if (zone.indexOf('page:') === 0 || zone === 'home' || zone === 'playlists' || zone === 'library' || zone === 'settings' || zone === 'pendulum'){ if (K.playerOpen && K.playerOpen() && K.closePlayer) K.closePlayer(); }
    if (zone === 'home' || zone === 'playlists'){ closePage(); K.setView(zone); }
    else if (zone === 'library'){ closePage(); K.setView('library'); }
    else if (zone === 'settings'){ closePage(); K.setView('settings'); }
    else if (zone === 'player' || zone === 'video'){ closePage(); K.openPlayer(); }
    else if (zone === 'ring'){ if (!rsOn()) rsShow('preview'); }   // the ringing screen (pp-widgets-pendulum.js)
    else if (zone === 'pendulum'){ if (openPageId !== POMO_ID) openPage(POMO_ID); }
    else openPage(zone.slice(5));
    zonesOf(zone).forEach(function(z){ zoneItems(z, true); }); save();
    edZone = zone === 'player' ? 'player' : zone === 'settings' ? 'set-top' : zone === 'pendulum' ? 'pend-top' : zone;
    undoStack = [];
    editing = zone; body.classList.add('pw-editing');
    edBar.hidden = false;
    var ttl = edBar.querySelector('.pw-ed-title');
    if (zone.indexOf('page:') === 0){
      ttl.innerHTML = '<input type="text" maxlength="24" aria-label="Page name" value="' + esc(zoneName(zone)) + '">';
      var nm = ttl.firstChild, pid = zone.slice(5), tmr;
      nm.addEventListener('input', function(){ clearTimeout(tmr); tmr = setTimeout(function(){ var p = pageById(pid); if (p){ p.name = nm.value.trim() || 'Page'; save(); applyTabs(); } }, 250); });
    } else ttl.textContent = 'Editing ' + sessionName(zone);
    edBar.querySelector('[data-ed="area"]').hidden = zone !== 'video';
    edBar.querySelector('[data-ed="look"]').hidden = !(lookOf(zone) && window.PPStudio && window.PPStudio.lookSheet);
    refreshZone(); partsStart();
  }
  function stopEdit(){
    if (!editing) return;
    var wasRing = editing === 'ring';
    editing = null; edZone = null; body.classList.remove('pw-editing'); edBar.hidden = true; closeSheet(); partsStop();
    refreshAll(); if (wasRing) rsRender(); toast('Layout saved.');
  }
  function refreshZone(){
    if (editing === 'home' || editing === 'playlists'){ var K = kit(); if (K) K.renderHome(true); if (editing === 'playlists') renderMid('pls-mid', true); }
    else if (editing === 'player') renderPlayer();
    else if (editing === 'library'){ renderLibrary(); renderMid('lib-mid', true); }
    else if (editing === 'settings') renderSettingsZones();
    else if (editing === 'video') renderVideo();
    else if (editing === 'ring') rsRender();
    else if (editing === 'pendulum'){ if (openPageId === POMO_ID) renderPage(); }
    else if (editing) renderPage();
  }
  function items(){ return zoneItems(edZone || editing, true); }
  function find(id){ var a = items(); for (var i = 0; i < a.length; i++) if (a[i] && a[i].id === id) return i; return -1; }
  function change(fn){ remember(); fn(); save(); refreshZone(); }

  edBar.addEventListener('click', function(e){
    var b = e.target.closest('[data-ed]'); if (!b) return;
    var k = b.dataset.ed;
    if (k === 'done') stopEdit(); else if (k === 'undo'){ undo(); refreshZone(); } else if (k === 'add') addSheet(); else if (k === 'area') videoAreaSheet(); else if (k === 'look' && lookOf(editing) && window.PPStudio){ closeSheet(); window.PPStudio.lookSheet(lookOf(editing)); }
  });
  // Taps on boxes while editing: settings / remove / add. Capturing, so the app underneath never sees them.
  document.addEventListener('click', function(e){
    if (!editing) return;
    var t = e.target; if (!t.closest) return;
    var zoneEl = t.closest('.pw-zone-ed'); if (!zoneEl) return;
    e.preventDefault(); e.stopPropagation();
    edZone = zoneEl.dataset.zone;
    var del = t.closest('[data-pw-del]'), ed = t.closest('[data-pw-edit]'), add = t.closest('[data-pw-add]');
    if (del){
      var id = del.dataset.pwDel, i = find(id); if (i < 0) return;
      var dit = items()[i], name = dit.type === 'part' && dit.o.src ? partLabel(dit.o.src, dit.o.key) : T[dit.type].name;
      if (dit.type === 'part' && dit.o.src && partEssential(dit.o.src, dit.o.key)){ toast('This one always stays. Move it anywhere instead.'); return; }
      change(function(){ items().splice(i, 1); });
      toast(name + ' removed. Undo brings it back.');
    } else if (ed && !((items()[find(ed.dataset.pwEdit)] || {}).o || {}).src) settingsSheet(ed.dataset.pwEdit);
    else if (add) addSheet();
  }, true);
  // Long presses on cards would start selecting; nothing under the shields should react while editing.
  ['pointerdown','contextmenu'].forEach(function(ev){
    document.addEventListener(ev, function(e){ if (editing && e.target.closest && e.target.closest('.pw-shield')) e.stopPropagation(); }, true);
  });

  // ---- dragging a box by its handle ----
  var drag = null;
  document.addEventListener('pointerdown', function(e){
    if (!editing || !e.target.closest) return;
    var h = e.target.closest('[data-pw-drag]'); if (!h) return;
    // a widget's grip, or the grip on a part's tag (the part itself is then what moves)
    var box = h.closest('.pw-box') || (partLayer.contains(h) ? document.querySelector('.pw-part-ed[data-wid="' + h.dataset.pwDrag + '"]') : null); if (!box) return;
    e.preventDefault(); e.stopPropagation();
    var zEl = box.closest('.pw-zone'), dz = zEl ? zEl.dataset.zone : box.dataset.pwPzone; edZone = dz;
    var sc = box.parentNode; while (sc && sc !== document.body && !(sc.scrollHeight > sc.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(sc).overflowY))) sc = sc.parentNode;
    drag = { id: h.dataset.pwDrag, box: box, zone: dz, x0: e.clientX, y0: e.clientY, target: null, after: false,
             scroller: sc && sc !== document.body ? sc : document.scrollingElement, raf: 0, lastY: e.clientY };
    box.classList.add('pw-dragging');
    try { h.setPointerCapture(e.pointerId); } catch(err){}
    body.classList.add('pw-drag-on');
  }, true);
  document.addEventListener('pointermove', function(e){
    if (!drag) return;
    e.preventDefault();
    drag.box.style.translate = (e.clientX - drag.x0) + 'px ' + (e.clientY - drag.y0) + 'px';
    drag.lastY = e.clientY;
    var best = null, bestD = 1e9, zq = '[data-zone="' + drag.zone + '"]';
    document.querySelectorAll('.pw-zone' + zq + ' .pw-box, .pw-part-ed[data-pw-pzone="' + drag.zone + '"]').forEach(function(b){
      if (b === drag.box) return;
      var r = b.getBoundingClientRect(), cx = Math.max(r.left, Math.min(e.clientX, r.right)), cy = Math.max(r.top, Math.min(e.clientY, r.bottom));
      var d = Math.hypot(cx - e.clientX, cy - e.clientY);
      if (d < bestD){ bestD = d; best = b; }
    });
    document.querySelectorAll('.pw-drop-before, .pw-drop-after').forEach(function(b){ b.classList.remove('pw-drop-before', 'pw-drop-after'); });
    if (best){
      var r = best.getBoundingClientRect(), sameLine = e.clientY > r.top && e.clientY < r.bottom && r.width < best.parentNode.clientWidth * 0.9;
      var after = sameLine ? e.clientX > r.left + r.width / 2 : e.clientY > r.top + r.height / 2;
      best.classList.add(after ? 'pw-drop-after' : 'pw-drop-before');
      drag.target = best.dataset.wid; drag.after = after;
    }
    if (!drag.raf) drag.raf = requestAnimationFrame(function autoscroll(){
      if (!drag){ return; }
      var sc = drag.scroller, r = sc.getBoundingClientRect ? sc.getBoundingClientRect() : { top:0, bottom: innerHeight };
      var v = drag.lastY < r.top + 70 ? -12 : drag.lastY > r.bottom - 70 ? 12 : 0;
      if (v) sc.scrollTop += v;
      drag.raf = v ? requestAnimationFrame(autoscroll) : 0;
    });
  }, { capture:true, passive:false });
  function endDrag(){
    if (!drag) return;
    var d = drag; drag = null; body.classList.remove('pw-drag-on');
    d.box.classList.remove('pw-dragging'); d.box.style.translate = '';
    if (d.target && d.target !== d.id && find(d.id) >= 0 && find(d.target) >= 0){
      change(function(){
        var a = items(), from = find(d.id); var it = a.splice(from, 1)[0]; if (!it) return;
        var to = find(d.target); if (to < 0) to = a.length - 1;
        a.splice(d.after ? to + 1 : to, 0, it);
      });
    } else refreshZone();
  }
  document.addEventListener('pointerup', endDrag, true);
  document.addEventListener('pointercancel', endDrag, true);

  // ---- add sheet ----
  function zoneKind(z){ return z === 'ring' || z.indexOf('page:') === 0 || z === 'playlists' || z === 'library' || z === 'lib-mid' || z === 'pls-mid' || z === 'pend-top' || z.indexOf('set-') === 0 ? 'page' : z === 'player-top' ? 'player' : z; }
  function addSheet(){
    if (!edZone || !isEd(edZone)) edZone = zonesOf(editing)[zonesOf(editing).length - 1];
    var zk = zoneKind(edZone), present = items().map(function(x){ return x.type; });
    var tile = function(type){ var d = T[type];
      return '<button type="button" class="pw-add-tile" data-type="' + type + '">' + svg(d.icon) + '<span><b>' + esc(d.name) + '</b>' + (d.desc ? '<small>' + esc(d.desc) + '</small>' : '') + '</span></button>'; };
    var fresh = NEW_ORDER.filter(function(t){ return T[t].zones.indexOf(zk) >= 0; }), fidg = FIDGET_ORDER.filter(function(t){ return T[t].zones.indexOf(zk) >= 0; });
    var ed = window.__ppEdition ? window.__ppEdition() : '';
    var back = BUILTIN_ORDER.filter(function(t){ return T[t].zones.indexOf(zk) >= 0 && present.indexOf(t) < 0 &&
      !(t === 'tagline' && !ed) && !(t === 'playground' && ed !== 'playground') && !(t === 'chips' && zk !== 'home'); });
    var grp = zonesOf(editing), where = grp.length > 1 ? '<div class="pw-f"><label>Put it</label><div class="pw-seg" data-where="1">' +
      grp.map(function(z){ return '<button type="button" data-z="' + z + '"' + (z === edZone ? ' class="on"' : '') + '>' + esc(zoneName(z)) + '</button>'; }).join('') + '</div></div>' : '';
    openSheet('Add to ' + (grp.length > 1 ? sessionName(editing) : zoneName(edZone || editing)),
      where + '<div class="pw-add-grid">' + fresh.map(tile).join('') + '</div>' +
      (fidg.length ? '<div class="pw-sh-h">Fidgets</div><p class="pw-note">Things to spin, pop, flick and squish. Each one can also do something in the app, and show the time, the date or a calendar.</p><div class="pw-add-grid">' + fidg.map(tile).join('') + '</div>' : '') +
      (back.length ? '<div class="pw-sh-h">Put back built-in parts</div><div class="pw-add-grid">' + back.map(tile).join('') + '</div>' : '') + partsBackHTML() + (zk === 'page' || zk === 'home' ? fromOtherHTML(edZone) : ''));
    sheetBody.querySelectorAll('[data-part-here]').forEach(function(b){ b.addEventListener('click', function(){
      var v = b.dataset.partHere, i = v.indexOf('|'), src = v.slice(0, i), key = v.slice(i + 1), z = edZone;
      closeSheet(); movePart(src, key, z); toast(partName(src, key) + ' added. Drag it anywhere.'); }); });
    sheetBody.querySelectorAll('[data-part-back]').forEach(function(b){ b.addEventListener('click', function(){
      var k = b.dataset.partBack, zone = partZone(); if (!zone) return; edZone = zone;
      closeSheet(); movePart(zone, k, zone); toast(partName(zone, k) + ' is back, at the bottom. Drag it anywhere.'); }); });
    sheetBody.querySelectorAll('[data-where] button').forEach(function(b){ b.addEventListener('click', function(){ edZone = b.dataset.z; addSheet(); }); });
    sheetBody.querySelectorAll('.pw-add-tile[data-type]').forEach(function(b){
      b.addEventListener('click', function(){
        var type = b.dataset.type, it = { id:uid(), type:type, w: (zk === 'player' || zk === 'video') && type !== 'action' ? 'full' : T[type].w, o: T[type].o0 ? clone(T[type].o0) : {} };
        change(function(){ items().push(it); });
        closeSheet();
        setTimeout(function(){ var el = document.querySelector('.pw-box[data-wid="' + it.id + '"]'); if (el) el.scrollIntoView({ block:'center', behavior:'smooth' }); }, 60);
        if ((T[type].fields || []).length) setTimeout(function(){ settingsSheet(it.id); }, 260);
      });
    });
  }

  // ---- settings sheet for one box ----
  function fieldHTML(f, o){
    var k = f[0], label = f[1], type = f[2], def = f[3], v = o[k] != null ? o[k] : (type === 'range' ? null : def);
    var row = function(inner){ return '<div class="pw-f"><label>' + esc(label) + '</label>' + inner + '</div>'; };
    if (type === 'text') return row('<input type="text" data-k="' + k + '" value="' + esc(v || '') + '" placeholder="' + esc(def || '') + '" maxlength="80">');
    if (type === 'select') return row('<select data-k="' + k + '">' + def.map(function(x, i){ return '<option value="' + esc(x[0]) + '"' + ((o[k] ? o[k] === x[0] : i === 0) ? ' selected' : '') + '>' + esc(x[1]) + '</option>'; }).join('') + '</select>');
    if (type === 'date' || type === 'time') return row('<input type="' + type + '" data-k="' + k + '" value="' + esc(v || '') + '">');
    if (type === 'textarea') return row('<textarea data-k="' + k + '" rows="3" maxlength="600">' + esc(v || '') + '</textarea>');
    if (type === 'toggle') return '<label class="pw-f pw-f-tog"><span>' + esc(label) + '</span><input type="checkbox" data-k="' + k + '"' + (v ? ' checked' : '') + '></label>';
    if (type === 'seg'){ var blank = def.some(function(x){ return x[0] === ''; }), sv = o[k];
      if (sv === true || sv === false) sv = null;   // an older on/off setting that is now a choice
      return row('<div class="pw-seg" data-k="' + k + '">' + def.map(function(x, i){ var on = sv ? sv === x[0] : blank ? x[0] === '' : (i === 0 && k !== 'size'); return '<button type="button" data-v="' + x[0] + '"' + (on ? ' class="on"' : '') + '>' + esc(x[1]) + '</button>'; }).join('') + '</div>'); }
    if (type === 'range'){ var r = def, val = v == null ? (r[4] != null ? r[4] : r[3] === 'all' ? 0 : r[0] === 60 ? 160 : r[0] === 4 ? 24 : 12) : v;
      return row('<div class="pw-range"><input type="range" data-k="' + k + '" data-unit="' + esc(r[3] || '') + '" min="' + (r[3] === 'all' ? 0 : r[0]) + '" max="' + r[1] + '" step="' + r[2] + '" value="' + val + '"><output>' + rangeLabel(r[3], val) + '</output></div>'); }
    if (type === 'color') return row('<div class="pw-colrow"><input type="color" data-k="' + k + '" value="' + esc(v || '#6ee7d0') + '"' + (v ? '' : ' data-unset="1"') + '><button type="button" class="pw-mini" data-clear="' + k + '">' + (v ? 'Use theme colour' : 'Theme colour') + '</button></div>');
    if (type === 'action') return row('<select data-k="' + k + '">' + Object.keys(ACTIONS).map(function(a){ return '<option value="' + a + '"' + ((v || def) === a ? ' selected' : '') + '>' + esc(ACTIONS[a].label) + '</option>'; }).join('') + '</select>');
    if (type === 'action0') return row('<select data-k="' + k + '"><option value="none"' + (!v || v === 'none' ? ' selected' : '') + '>None</option>' + Object.keys(ACTIONS).map(function(a){ return '<option value="' + a + '"' + (v === a ? ' selected' : '') + '>' + esc(ACTIONS[a].label) + '</option>'; }).join('') + '</select>');
    if (type === 'tapact') return row('<select data-k="' + k + '"><option value="">Nothing extra</option>' + Object.keys(ACTIONS).filter(function(a){ return !ACTIONS[a].games; }).map(function(a){ return '<option value="' + a + '"' + (v === a ? ' selected' : '') + '>' + esc(ACTIONS[a].label) + '</option>'; }).join('') + '</select>');
    if (type === 'fidact') return row('<select data-k="' + k + '"><option value="">Nothing</option>' + Object.keys(ACTIONS).filter(function(a){ return ACTIONS[a].run && a !== 'page'; }).map(function(a){ return '<option value="' + a + '"' + (v === a ? ' selected' : '') + '>' + esc(ACTIONS[a].label) + '</option>'; }).join('') + '</select>');
    if (type === 'eqp'){ var eqs = Array.prototype.map.call(document.querySelectorAll('#eq-preset-row button[data-eq-preset]'), function(b){ return [b.dataset.eqPreset, b.textContent.trim()]; });
      return row('<select data-k="' + k + '"><option value=""' + (v === '' ? ' selected' : '') + '>None</option>' + eqs.map(function(x){ return '<option value="' + esc(x[0]) + '"' + (v === x[0] ? ' selected' : '') + '>' + esc(x[1]) + '</option>'; }).join('') + '</select>'); }
    if (type === 'game') return row('<select data-k="' + k + '"><option value="">Choose a game…</option>' + gameList().map(function(g){ return '<option value="' + esc(g.id) + '"' + (v === g.id ? ' selected' : '') + '>' + esc(g.name) + '</option>'; }).join('') + '</select>');
    if (type === 'genre'){ var gm = genreMap(), names = Object.keys(gm).sort(function(a, b){ return gm[b].length - gm[a].length; });
      if (v && !gm[v]) names.unshift(v);
      return row(names.length ? '<select data-k="' + k + '"><option value="">Choose a genre…</option>' + names.map(function(n){ return '<option value="' + esc(n) + '"' + (v === n ? ' selected' : '') + '>' + esc(n) + ' (' + ((gm[n] || []).length) + ')</option>'; }).join('') + '</select>'
        : '<p class="pw-note">No genres yet. Tag your songs with smart tags (Bloopy’s stems menu) and they show up here.</p>'); }
    if (type === 'setting') return stPickHTML(k, v, label);
    if (type === 'setsec') return stSecPickHTML(k, v, label);
    if (type === 'page') return row('<select data-k="' + k + '"><option value="">Choose a page…</option>' + L.pages.map(function(p){ return '<option value="' + p.id + '"' + (v === p.id ? ' selected' : '') + '>' + esc(p.name) + '</option>'; }).join('') + '</select>');
    if (type === 'playlist0'){ var A0 = api(), pls0 = A0 ? A0.playlists().filter(function(p){ return !p.libOnly && !p.stemOf; }) : [];
      return row('<select data-k="' + k + '"><option value="">Everything, shuffled</option><option value="resume"' + (v === 'resume' ? ' selected' : '') + '>What I last played</option>' + pls0.map(function(p){ return '<option value="' + esc(p.id) + '"' + (v === p.id ? ' selected' : '') + '>' + esc(p.name) + '</option>'; }).join('') + '</select>'); }
    if (type === 'playlist'){ var A = api(), pls = A ? A.playlists().filter(function(p){ return !p.libOnly; }) : [];
      return row('<select data-k="' + k + '"><option value="">Choose a playlist…</option>' + pls.map(function(p){ return '<option value="' + esc(p.id) + '"' + (v === p.id ? ' selected' : '') + '>' + esc(p.name) + '</option>'; }).join('') + '</select>'); }
    if (type === 'icon') return row('<div class="pw-icons" data-k="' + k + '"><button type="button" data-v=""' + (!v ? ' class="on"' : '') + '>Auto</button>' + ICON_CHOICES.map(function(n){ return '<button type="button" data-v="' + n + '"' + (v === n ? ' class="on"' : '') + ' aria-label="' + n + '">' + svg(n) + '</button>'; }).join('') + '</div>');
    if (type === 'font'){ var FF = window.__ppFonts;
      return row('<select data-k="' + k + '"><option value="">Same as the app</option>' + (FF ? FF.groups.map(function(g){ return '<optgroup label="' + esc(g[0]) + '">' +
        g[1].map(function(x){ return '<option value="' + x[0] + '"' + (v === x[0] ? ' selected' : '') + ' style="font-family:' + esc(FF.css(x[0])) + '">' + esc(x[1]) + '</option>'; }).join('') + '</optgroup>'; }).join('') : '') + '</select>'); }
    if (type === 'image') return row('<div class="pw-colrow"><button type="button" class="pw-mini" data-pick="' + k + '">' + (v ? 'Change picture…' : 'Choose picture…') + '</button>' + (v ? '<button type="button" class="pw-mini" data-clear="' + k + '">Remove</button>' : '') + '<input type="file" accept="image/*" multiple hidden data-file="' + k + '"></div>');
    return '';
  }
  function rangeLabel(unit, val){ return unit === 'goal' ? (+val ? String(val) : 'None') : unit === 'all' && !+val ? 'All' : unit === 'autopx' ? (+val ? val + 'px' : 'Auto') : val + (unit && unit !== 'all' ? unit : ''); }
  // Where a widget is: in the zone itself, or a page of a stack in the zone.
  function locate(id){
    var a = items();
    for (var i = 0; i < a.length; i++){
      if (a[i].id === id) return { arr: a, i: i, it: a[i], parent: null };
      var k = a[i].kids; if (k) for (var j = 0; j < k.length; j++) if (k[j].id === id) return { arr: k, i: j, it: k[j], parent: a[i] };
    }
    return null;
  }
  function stackable(type){ var d = T[type]; return d && d.kind === 'box' && !d.builtin && !d.hidden && ['stack','spacer','divider'].indexOf(type) < 0; }
  // What every widget (box) can have: shown in each box's settings under "Every widget".
  function commonFields(it, top){
    var o = it.o, f = '<div class="pw-sh-h">Every widget</div>';
    if (top) f += fieldHTML(['when', 'Show it', 'seg', [['','Always'],['playing','While something plays'],['idle','When nothing plays']]], o);
    f += fieldHTML(['bx', 'Behind it', 'seg', [['','Nothing'],['card','Card'],['glass','Glass'],['accent','Accent'],['color','Colour'],['gradient','Gradient'],['image','Picture'],['cover','Cover art']]], o);
    if (o.bx === 'cover'){ f += fieldHTML(['bxb', 'Blur', 'seg', [['0','None'],['','Soft'],['30','Strong']]], o); f += fieldHTML(['bxd', 'Darken it', 'range', [0, 80, 5, '%', 35]], o); }
    if (o.bx === 'color' || o.bx === 'gradient') f += fieldHTML(['bxc', o.bx === 'gradient' ? 'First colour' : 'Background colour', 'color', ''], o);
    if (o.bx === 'gradient') f += fieldHTML(['bxc2', 'Second colour', 'color', ''], o);
    if (o.bx === 'image'){ f += fieldHTML(['bxi', 'Picture', 'image', ''], o); f += fieldHTML(['bxd', 'Darken it', 'range', [0, 80, 5, '%', 35]], o); }
    f += fieldHTML(['rad', 'Corners', 'seg', [['','Theme'],['0','Square'],['s','Slight'],['m','Round'],['l','Rounder'],['xl','Very round']]], o);
    f += fieldHTML(['pad', 'Room inside', 'seg', [['','Normal'],['0','None'],['s','Snug'],['l','Roomy']]], o);
    f += fieldHTML(['minh', 'Height at least', 'range', [0, 400, 10, 'autopx', 0]], o);
    f += fieldHTML(['va', 'Line up', 'seg', [['top','Top'],['','Middle'],['bottom','Bottom']]], o);
    f += fieldHTML(['bd', 'Border', 'seg', [['','None'],['thin','Thin'],['thick','Thick'],['dashed','Dashed'],['accent','Accent']]], o);
    if (o.bd && o.bd !== 'accent') f += fieldHTML(['bdc', 'Border colour', 'color', ''], o);
    f += fieldHTML(['sh', 'Shadow', 'seg', [['','None'],['soft','Soft'],['deep','Deep'],['glow','Glow']]], o);
    f += fieldHTML(['op', 'See-through', 'range', [15, 100, 5, '%', 100]], o);
    f += fieldHTML(['tilt', 'Tilt', 'range', [-12, 12, 1, '°', 0]], o);
    f += fieldHTML(['an', 'Animation', 'seg', [['','None'],['fade','Fade in'],['pop','Pop in'],['float','Float'],['pulse','Pulse'],['wiggle','Wiggle']]], o);
    f += '<div class="pw-sh-h">Text</div>';
    f += fieldHTML(['font', 'Font', 'font', ''], o);
    f += fieldHTML(['tz', 'Text size', 'seg', [['xs','XS'],['s','S'],['','Normal'],['l','L'],['xl','XL'],['xxl','XXL']]], o);
    f += fieldHTML(['fg', 'Text colour', 'color', ''], o);
    f += fieldHTML(['caps', 'All capitals', 'toggle', false], o);
    f += fieldHTML(['tsh', 'Text shadow (easier to read on pictures)', 'toggle', false], o);
    f += '<div class="pw-sh-h">Tap and hold</div><p class="pw-note">Runs on the widget itself. Its own buttons and rows keep doing what they do.</p>';
    f += fieldHTML(['tap', 'Tap it to', 'tapact', ''], o);
    if (o.tap === 'page') f += fieldHTML(['tpage', 'Page to open', 'page', ''], o);
    f += fieldHTML(['hold', 'Long press to', 'tapact', ''], o);
    if (o.hold === 'page') f += fieldHTML(['hpage', 'Page to open', 'page', ''], o);
    return f;
  }
  function stackFields(it){
    var kids = it.kids || [];
    var rows = kids.map(function(k, i){ var d = T[k.type] || { name:k.type, icon:'star' };
      return '<div class="pw-tabrow">' + svg(d.icon) + '<span class="pw-arr-name">' + esc(d.name) + '</span>' +
        '<button type="button" class="pw-ic pw-v" data-kup="' + i + '" aria-label="Earlier">' + svg('up') + '</button>' +
        '<button type="button" class="pw-ic pw-v" data-kdn="' + i + '" aria-label="Later">' + svg('down') + '</button>' +
        '<button type="button" class="pw-ic" data-ked="' + esc(k.id) + '" aria-label="Settings">' + svg('gear') + '</button>' +
        '<button type="button" class="pw-ic pw-danger" data-krm="' + i + '" aria-label="Remove">' + svg('x') + '</button></div>'; }).join('');
    var zk = zoneKind(edZone || editing), add = NEW_ORDER.concat(FIDGET_ORDER).filter(function(t){ return stackable(t) && T[t].zones.indexOf(zk) >= 0; });
    return '<div class="pw-sh-h">In this stack</div>' + (rows ? '<div class="pw-tabs">' + rows + '</div>' : '<p class="pw-note">Nothing yet. Add widgets below; swipe sideways between them.</p>') +
      '<div class="pw-sh-h">Add to the stack</div><div class="pw-add-grid pw-add-small">' + add.map(function(t){ return '<button type="button" class="pw-add-tile" data-kadd="' + t + '">' + svg(T[t].icon) + '<span><b>' + esc(T[t].name) + '</b></span></button>'; }).join('') + '</div>';
  }
  function settingsSheet(id){
    var loc = locate(id); if (!loc) return;
    var it = loc.it, def = T[it.type], top = !loc.parent, isBox = def.kind === 'box'; it.o = it.o || {};
    var widths = isBox && top ? '<div class="pw-f"><label>Width</label><div class="pw-seg pw-wseg">' + W.map(function(w){ return '<button type="button" data-w="' + w + '"' + ((it.w || def.w) === w ? ' class="on"' : '') + '>' + W_LABEL[w] + '</button>'; }).join('') + '</div></div>' : '';
    var fields = (def.fields || []).filter(function(f){ return typeof f[4] === 'function' ? f[4](it.o) : !(f[2] === 'page' && it.o.action !== 'page'); }).map(function(f){ return fieldHTML(f, it.o); }).join('');
    if (it.type === 'stack') fields += stackFields(it);
    if (isBox) fields += commonFields(it, top);
    else if (top) fields += '<div class="pw-sh-h">Every widget</div>' + fieldHTML(['when', 'Show it', 'seg', [['','Always'],['playing','While something plays'],['idle','When nothing plays']]], it.o);
    var nextIt = top ? loc.arr[loc.i + 1] : null, canStack = top && isBox && stackable(it.type) && nextIt && (nextIt.type === 'stack' || stackable(nextIt.type));
    openSheet((loc.parent ? 'Stack · ' : '') + def.name,
      (loc.parent ? '<div class="pw-sh-actions pw-sh-top"><button type="button" class="pw-mini" data-back="1">' + svg('up') + 'Back to the stack</button></div>' : '') +
      widths + fields +
      (def.builtin && !(def.fields || []).length && def.kind === 'block' ? '<p class="pw-note">A built-in part of the app. Move it, or remove it and put something else in its place.</p>' : '') +
      '<div class="pw-sh-actions">' +
        '<button type="button" class="pw-mini" data-mv="-1">' + svg('up') + (loc.parent ? 'Earlier' : 'Move up') + '</button>' +
        '<button type="button" class="pw-mini" data-mv="1">' + svg('down') + (loc.parent ? 'Later' : 'Move down') + '</button>' +
        (def.builtin ? '' : '<button type="button" class="pw-mini" data-dup="1">' + svg('copy') + 'Duplicate</button>') +
        (canStack ? '<button type="button" class="pw-mini" data-stk="1">' + svg('layers') + 'Stack with the next one</button>' : '') +
        (it.type === 'stack' && (it.kids || []).length ? '<button type="button" class="pw-mini" data-unstk="1">' + svg('layers') + 'Unstack</button>' : '') +
        (loc.parent ? '<button type="button" class="pw-mini" data-out="1">' + svg('layers') + 'Take out of the stack</button>' : '') +
        '<button type="button" class="pw-mini pw-danger" data-rm="1">' + svg('x') + 'Remove</button>' +
      '</div>');
    var again = function(){ settingsSheet(id); };
    var keep = function(){ var y = sheetBody.scrollTop; again(); sheetBody.scrollTop = y; };
    var set = function(k, v, rerender){
      remember(); if (v === '' || v == null) delete it.o[k]; else it.o[k] = v; save(); refreshZone();
      if (rerender) keep();
    };
    var RERENDER = ['bx', 'action', 'tap', 'hold', 'bd', 'look', 'style'];
    sheetBody.querySelectorAll('.pw-wseg button').forEach(function(b){ b.addEventListener('click', function(){
      sheetBody.querySelectorAll('.pw-wseg button').forEach(function(x){ x.classList.toggle('on', x === b); });
      remember(); it.w = b.dataset.w; save(); refreshZone(); }); });
    sheetBody.querySelectorAll('input[type=text][data-k], textarea[data-k]').forEach(function(inp){
      var tmr; inp.addEventListener('input', function(){ clearTimeout(tmr); tmr = setTimeout(function(){ set(inp.dataset.k, inp.value); }, 250); }); });
    sheetBody.querySelectorAll('input[type=date][data-k], input[type=time][data-k]').forEach(function(inp){ inp.addEventListener('change', function(){ set(inp.dataset.k, inp.value); }); });
    sheetBody.querySelectorAll('input[type=checkbox][data-k]').forEach(function(inp){ inp.addEventListener('change', function(){ set(inp.dataset.k, inp.checked); }); });
    sheetBody.querySelectorAll('.pw-seg[data-k] button, .pw-icons button').forEach(function(b){ b.addEventListener('click', function(){
      var g = b.parentNode; g.querySelectorAll('button').forEach(function(x){ x.classList.toggle('on', x === b); }); set(g.dataset.k, b.dataset.v, RERENDER.concat(def.rerender || []).indexOf(g.dataset.k) >= 0); }); });
    sheetBody.querySelectorAll('input[type=range][data-k]').forEach(function(inp){
      var out = inp.nextElementSibling, unit = inp.dataset.unit;
      var tmr; inp.addEventListener('input', function(){ out.textContent = rangeLabel(unit, inp.value); clearTimeout(tmr); tmr = setTimeout(function(){ set(inp.dataset.k, +inp.value); }, 120); }); });
    sheetBody.querySelectorAll('input[type=color][data-k]').forEach(function(inp){
      var tmr; inp.addEventListener('input', function(){ clearTimeout(tmr); tmr = setTimeout(function(){ set(inp.dataset.k, inp.value); }, 120); }); });
    sheetBody.querySelectorAll('select[data-k]').forEach(function(s2){ s2.addEventListener('change', function(){ set(s2.dataset.k, s2.value, RERENDER.concat(def.rerender || []).indexOf(s2.dataset.k) >= 0); }); });
    sheetBody.querySelectorAll('[data-clear]').forEach(function(b){ b.addEventListener('click', function(){ set(b.dataset.clear, '', true); }); });
    sheetBody.querySelectorAll('[data-pick]').forEach(function(b){
      var file = sheetBody.querySelector('input[data-file="' + b.dataset.pick + '"]');
      b.addEventListener('click', function(){ file.click(); });
      file.addEventListener('change', function(){ var fs = [].slice.call(file.files || []); file.value = ''; if (fs.length) editPicture(fs, { preset:'free', transparent:true, title:'Picture' }, function(url){ set(b.dataset.pick, url, true); }); });
    });
    var on = function(sel, fn){ var e = sheetBody.querySelector(sel); if (e) e.addEventListener('click', fn); };
    sheetBody.querySelectorAll('[data-mv]').forEach(function(b){ b.addEventListener('click', function(){
      var l = locate(id); if (!l) return; var k = l.i + (+b.dataset.mv); if (k < 0 || k >= l.arr.length) return;
      change(function(){ var x = l.arr[l.i]; l.arr[l.i] = l.arr[k]; l.arr[k] = x; }); }); });
    on('[data-back]', function(){ settingsSheet(loc.parent.id); });
    on('[data-dup]', function(){ var l = locate(id); if (!l) return; var c = clone(it); c.id = uid(); if (c.kids) c.kids.forEach(function(k){ k.id = uid(); });
      change(function(){ l.arr.splice(l.i + 1, 0, c); }); if (l.parent) settingsSheet(l.parent.id); else closeSheet(); });
    on('[data-rm]', function(){ var l = locate(id); if (!l) return; change(function(){ l.arr.splice(l.i, 1); });
      if (l.parent) settingsSheet(l.parent.id); else closeSheet(); toast(def.name + ' removed. Undo brings it back.'); });
    on('[data-stk]', function(){
      var l = locate(id); if (!l) return; var nx = l.arr[l.i + 1]; if (!nx) return;
      var stack;
      change(function(){
        var me = l.arr.splice(l.i, 1)[0], kid = { id: me.id, type: me.type, o: me.o || {} };
        if (nx.type === 'stack'){ nx.kids = nx.kids || []; nx.kids.unshift(kid); stack = nx; }
        else { var n2 = l.arr.splice(l.i, 1, null)[0]; stack = { id: uid(), type: 'stack', w: me.w || 'full', o: {}, kids: [kid, { id: n2.id, type: n2.type, o: n2.o || {} }] }; l.arr[l.i] = stack; }
      });
      settingsSheet(stack.id); toast('Stacked. Swipe sideways on it to move between them.');
    });
    on('[data-unstk]', function(){
      var l = locate(id); if (!l) return;
      change(function(){ var w = it.w; l.arr.splice.apply(l.arr, [l.i, 1].concat((it.kids || []).map(function(k){ return { id: k.id, type: k.type, w: w, o: k.o || {} }; }))); });
      closeSheet();
    });
    on('[data-out]', function(){
      var l = locate(id); if (!l) return; var pi = find(l.parent.id);
      change(function(){ var k = l.arr.splice(l.i, 1)[0]; items().splice(pi + 1, 0, { id: k.id, type: k.type, w: l.parent.w, o: k.o || {} }); });
      closeSheet();
    });
    if (it.type === 'stack'){
      var kidsOf = function(){ var l = locate(id); return l ? (l.it.kids = l.it.kids || []) : []; };
      sheetBody.querySelectorAll('[data-kadd]').forEach(function(b){ b.addEventListener('click', function(){
        var k = { id: uid(), type: b.dataset.kadd, o: T[b.dataset.kadd].o0 ? clone(T[b.dataset.kadd].o0) : {} }; change(function(){ kidsOf().push(k); }); keep();
        toast(T[k.type].name + ' added to the stack.'); }); });
      sheetBody.querySelectorAll('[data-ked]').forEach(function(b){ b.addEventListener('click', function(){ settingsSheet(b.dataset.ked); }); });
      sheetBody.querySelectorAll('[data-krm]').forEach(function(b){ b.addEventListener('click', function(){ change(function(){ kidsOf().splice(+b.dataset.krm, 1); }); keep(); }); });
      [['kup', -1], ['kdn', 1]].forEach(function(p2){ sheetBody.querySelectorAll('[data-' + p2[0] + ']').forEach(function(b){ b.addEventListener('click', function(){
        var a2 = kidsOf(), i2 = +b.dataset[p2[0]], j2 = i2 + p2[1]; if (j2 < 0 || j2 >= a2.length) return;
        change(function(){ var x = a2[i2]; a2[i2] = a2[j2]; a2[j2] = x; }); keep(); }); }); });
    }
  }
  // Pictures go through the picture editor (crop, several pictures in one, previews of each shape), which also keeps them
  // small (longest side 1280 px). Without it they are only scaled down.
  function editPicture(files, opts, cb){
    if (!window.PPImageEdit){ shrinkImage(files[0], cb); return; }
    PPImageEdit.open(files, opts).then(function(blob){ return blob && PPImageEdit.toDataURL(blob); })
      .then(function(url){ if (url) cb(url); }, function(){ toast('That picture could not be opened.'); });
  }
  // Pictures are scaled down (longest side 1280 px, JPEG) so the layout stays small enough to save.
  function shrinkImage(file, cb){
    var r = new FileReader();
    r.onload = function(){
      var img = new Image();
      img.onload = function(){
        var s = Math.min(1, 1280 / Math.max(img.width, img.height)), c = document.createElement('canvas');
        c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        // pictures that can be see-through (PNG, WebP, GIF) stay see-through, so a cut-out spins as a cut-out (picture fidgets)
        var alpha = /png|webp|gif/i.test(file.type || ''), url;
        try { url = alpha ? c.toDataURL('image/webp', 0.9) : c.toDataURL('image/jpeg', 0.84); if (alpha && url.indexOf('data:image/webp') !== 0) url = c.toDataURL('image/png'); cb(url); } catch(e){ cb(r.result); }
      };
      img.onerror = function(){ toast('That picture could not be opened.'); };
      img.src = r.result;
    };
    r.readAsDataURL(file);
  }

  // ======================= tab bar editor =======================
  function tabsSheet(){
    var list = tabList();
    var rows = list.map(function(t, i){
      var info = tabInfo(t), isView = t.type === 'view', icon = t.type === 'view' && !t.icon ? (origLabels[t.view] || {}).svg || svg(ACTIONS[t.view].icon) : svg(info.icon);
      return '<div class="pw-tabrow" data-i="' + i + '">' + icon +
        '<input type="text" value="' + esc(t.label || '') + '" placeholder="' + esc(info.label) + '" maxlength="18" data-label="' + i + '">' +
        '<button type="button" class="pw-ic" data-up="' + i + '" aria-label="Move left">' + svg('up') + '</button>' +
        '<button type="button" class="pw-ic" data-down="' + i + '" aria-label="Move right">' + svg('down') + '</button>' +
        '<button type="button" class="pw-ic" data-icon="' + i + '" aria-label="Icon">' + svg('palette') + '</button>' +
        (t.type === 'view' && t.view === 'settings' ? '<span class="pw-ic pw-lock" title="Settings always stays">' + svg('sliders') + '</span>'
          : '<button type="button" class="pw-ic pw-danger" data-rmt="' + i + '" aria-label="Remove">' + svg('x') + '</button>') +
        '</div><div class="pw-iconpick" data-for="' + i + '" hidden></div>';
    }).join('');
    var missing = BUILTIN_TABS.filter(function(v){ return !list.some(function(t){ return t.type === 'view' && t.view === v; }); });
    openSheet('Tab bar',
      '<p class="pw-note">Top of the list is the left of the bar. Settings always stays so you can get back here.</p>' +
      '<div class="pw-tabs">' + rows + '</div>' +
      '<div class="pw-sh-h">Add a tab</div><div class="pw-add-grid pw-add-small">' +
        missing.map(function(v){ return '<button type="button" class="pw-add-tile" data-addtab="view:' + v + '">' + svg(ACTIONS[v].icon) + '<span><b>' + ACTIONS[v].label + '</b></span></button>'; }).join('') +
        '<button type="button" class="pw-add-tile" data-addtab="games">' + svg('game') + '<span><b>Games</b></span></button>' +
        (list.some(function(t){ return t.type === 'page' && t.page === POMO_ID; }) ? '' : '<button type="button" class="pw-add-tile" data-addtab="page:' + POMO_ID + '">' + svg('alarm') + '<span><b>Press Play Pendulum</b><small>Alarms and the Pomodoro</small></span></button>') +
        '<button type="button" class="pw-add-tile" data-addtab="player">' + svg('headphones') + '<span><b>Now playing</b><small>Opens the player</small></span></button>' +
        L.pages.map(function(p){ return '<button type="button" class="pw-add-tile" data-addtab="page:' + p.id + '">' + svg('page') + '<span><b>' + esc(p.name) + '</b><small>Your page</small></span></button>'; }).join('') +
        '<button type="button" class="pw-add-tile" data-addtab="newpage">' + svg('plus') + '<span><b>New page</b><small>Make one from widgets</small></span></button>' +
        '<button type="button" class="pw-add-tile" data-addtab="action">' + svg('bolt') + '<span><b>An action</b><small>Shuffle, random, sleep…</small></span></button>' +
      '</div>' +
      '<div class="pw-sh-actions"><button type="button" class="pw-mini" data-tabreset="1">Default tab bar</button></div>');
    var commit = function(fn){ remember(); L.tabs = L.tabs || tabsDefault(); fn(L.tabs); save(); applyTabs(); tabsSheet(); };
    sheetBody.querySelectorAll('[data-label]').forEach(function(inp){ var tmr; inp.addEventListener('input', function(){ clearTimeout(tmr); tmr = setTimeout(function(){
      remember(); L.tabs = L.tabs || tabsDefault(); var t = L.tabs[+inp.dataset.label]; if (inp.value.trim()) t.label = inp.value.trim(); else delete t.label; save(); applyTabs(); }, 250); }); });
    sheetBody.querySelectorAll('[data-up]').forEach(function(b){ b.addEventListener('click', function(){ var i = +b.dataset.up; if (i > 0) commit(function(a){ var x = a[i]; a[i] = a[i-1]; a[i-1] = x; }); }); });
    sheetBody.querySelectorAll('[data-down]').forEach(function(b){ b.addEventListener('click', function(){ var i = +b.dataset.down; commit(function(a){ if (i < a.length - 1){ var x = a[i]; a[i] = a[i+1]; a[i+1] = x; } }); }); });
    sheetBody.querySelectorAll('[data-rmt]').forEach(function(b){ b.addEventListener('click', function(){ var i = +b.dataset.rmt;
      commit(function(a){ if (a.length <= 1) return; a.splice(i, 1); }); }); });
    sheetBody.querySelectorAll('[data-icon]').forEach(function(b){ b.addEventListener('click', function(){
      var i = +b.dataset.icon, box = sheetBody.querySelector('.pw-iconpick[data-for="' + i + '"]');
      box.hidden = !box.hidden;
      if (!box.innerHTML) box.innerHTML = '<div class="pw-icons"><button type="button" data-v="">Auto</button>' + ICON_CHOICES.map(function(n){ return '<button type="button" data-v="' + n + '">' + svg(n) + '</button>'; }).join('') + '</div>';
      box.querySelectorAll('button').forEach(function(x){ x.onclick = function(){ commit(function(a){ if (x.dataset.v) a[i].icon = x.dataset.v; else delete a[i].icon; }); }; });
    }); });
    sheetBody.querySelectorAll('[data-addtab]').forEach(function(b){ b.addEventListener('click', function(){
      var k = b.dataset.addtab;
      if (k === 'newpage'){ createAndEditPage(); return; }
      if (k === 'action'){ actionTabSheet(); return; }
      commit(function(a){
        var t = k.indexOf('view:') === 0 ? { id:k.slice(5), type:'view', view:k.slice(5) } : k.indexOf('page:') === 0 ? { id:uid(), type:'page', page:k.slice(5) } : { id:uid(), type:k };
        a.splice(Math.max(0, a.length - 1), 0, t);
      });
    }); });
    sheetBody.querySelector('[data-tabreset]').addEventListener('click', function(){ remember(); L.tabs = null; save(); applyTabs(); tabsSheet(); });
  }
  function actionTabSheet(){
    var acts = Object.keys(ACTIONS).filter(function(a){ return ['page','editlayout','home','playlists','library','settings','games'].indexOf(a) < 0; });
    openSheet('Tab that runs an action', '<div class="pw-add-grid pw-add-small">' + acts.map(function(a){
      return '<button type="button" class="pw-add-tile" data-act="' + a + '">' + svg(ACTIONS[a].icon) + '<span><b>' + esc(ACTIONS[a].label) + '</b></span></button>'; }).join('') + '</div>');
    sheetBody.querySelectorAll('[data-act]').forEach(function(b){ b.addEventListener('click', function(){
      remember(); L.tabs = L.tabs || tabsDefault(); L.tabs.splice(L.tabs.length - 1, 0, { id:uid(), type:'action', action:b.dataset.act }); save(); applyTabs(); tabsSheet(); }); });
  }

  // ======================= pages =======================
  function newPage(name){
    var p = { id:uid(), name: name || 'Page ' + (L.pages.length + 1) };
    L.pages.push(p); L.zones['page:' + p.id] = pageDefault(p.name); save();
    return p;
  }
  function pageOnTabs(id){ return tabList().some(function(t){ return t.type === 'page' && t.page === id; }); }
  function addPageTab(id){ L.tabs = L.tabs || tabsDefault(); L.tabs.splice(Math.max(0, L.tabs.length - 1), 0, { id:uid(), type:'page', page:id }); }
  function createAndEditPage(){
    remember(); var p = newPage(); addPageTab(p.id); save(); applyTabs(); closeSheet(); startEdit('page:' + p.id);
  }
  function pagesSheet(){
    var rows = L.pages.map(function(p){
      var n = (L.zones['page:' + p.id] || []).length, onTabs = pageOnTabs(p.id);
      return '<div class="pw-pg-row" data-pg="' + p.id + '">' +
        '<input type="text" value="' + esc(p.name) + '" maxlength="24" data-pgname="' + p.id + '" aria-label="Page name">' +
        '<div class="pw-pg-meta">' + n + ' widget' + (n === 1 ? '' : 's') + (onTabs ? ' \u00b7 on the tab bar' : ' \u00b7 not on the tab bar') + '</div>' +
        '<div class="pw-pg-btns">' +
          '<button type="button" class="pw-mini pw-pg-main" data-pgact="edit">' + svg('grid') + 'Edit</button>' +
          '<button type="button" class="pw-mini" data-pgact="open">' + svg('eye') + 'Open</button>' +
          '<button type="button" class="pw-mini" data-pgact="tab">' + svg('tabs') + (onTabs ? 'Remove tab' : 'Add tab') + '</button>' +
          '<button type="button" class="pw-mini pw-danger" data-pgact="del">' + svg('x') + 'Delete</button>' +
        '</div></div>';
    }).join('');
    openSheet('Your pages',
      (L.pages.length ? '<p class="pw-note">Pages are your own screens made of widgets. Tip: long-press an empty spot on a page to edit it.</p><div class="pw-pg-list">' + rows + '</div>'
        : '<p class="pw-note">You have no pages yet. A page is your own screen made of widgets, opened from its own tab.</p>') +
      '<div class="pw-sh-actions"><button type="button" class="pw-mini pw-pg-main" data-pgnew="1">' + svg('plus') + 'New page</button></div>');
    sheetBody.querySelector('[data-pgnew]').addEventListener('click', createAndEditPage);
    sheetBody.querySelectorAll('[data-pgname]').forEach(function(inp){ var tmr; inp.addEventListener('input', function(){ clearTimeout(tmr); tmr = setTimeout(function(){
      var p = pageById(inp.dataset.pgname); if (!p) return; p.name = inp.value.trim() || 'Page'; save(); applyTabs(); }, 250); }); });
    sheetBody.querySelectorAll('[data-pgact]').forEach(function(b){ b.addEventListener('click', function(){
      var id = b.closest('[data-pg]').dataset.pg, act = b.dataset.pgact;
      if (act === 'edit'){ closeSheet(); startEdit('page:' + id); }
      else if (act === 'open'){ closeSheet(); openPage(id); }
      else if (act === 'tab'){ remember(); if (pageOnTabs(id)){ L.tabs = tabList().filter(function(t){ return !(t.type === 'page' && t.page === id); }); } else addPageTab(id); save(); applyTabs(); pagesSheet(); }
      else if (act === 'del'){
        if (!b.dataset.armed){ b.dataset.armed = '1'; b.lastChild.textContent = 'Sure?'; setTimeout(function(){ if (b.isConnected){ delete b.dataset.armed; b.lastChild.textContent = 'Delete'; } }, 3000); return; }
        deletePage(id); pagesSheet(); toast('Page deleted.');
      }
    }); });
  }
  function deletePage(id){
    remember();
    L.pages = L.pages.filter(function(p){ return p.id !== id; });
    delete L.zones['page:' + id];
    if (L.tabs) L.tabs = L.tabs.filter(function(t){ return !(t.type === 'page' && t.page === id); });
    if (openPageId === id) closePage();
    save(); applyTabs();
  }

  // ======================= the Layout panel in Customize =======================
  function buildPanel(){
    var panel = document.getElementById('customize-layout-panel'); if (!panel) return;
    function draw(){
      var arrRows = GROUPS.map(function(g){ var n = g.items.filter(function(it){ return (L.hide || []).indexOf(it[0]) >= 0; }).length;
        return '<div class="pw-lp-row"><div><b>' + esc(g.name) + '</b><small>' + (L.order && L.order[g.id] ? 'Your order' : 'Normal order') + (n ? ' \u00b7 ' + n + ' hidden' : '') + '</small></div><button type="button" class="settings-toggle-btn" data-lp="arr:' + g.id + '">Arrange</button></div>'; }).join('');
      panel.innerHTML =
        '<p class="pw-note">Move, resize and swap anything, or add new widgets. Changes save as you go; Undo is in the bar at the top while editing.</p>' +
        '<div class="pw-sh-h">Header</div>' + HEADER_BITS.map(function(x){ var shown = (L.hide || []).indexOf(x[0]) < 0;
          return '<label class="pw-lp-row pw-lp-tog"><div><b>' + esc(x[1]) + '</b><small>' + esc(x[2]) + '</small></div><input type="checkbox" data-lp-hdr="' + x[0] + '"' + (shown ? ' checked' : '') + ' aria-label="Show ' + esc(x[1]) + '"></label>'; }).join('') +
        '<div class="pw-sh-h">Screens</div>' +
        '<div class="pw-lp-row"><div><b>Home screen</b><small>' + (L.zones.home ? 'Your layout' : 'The app’s default') + '</small></div><button type="button" class="settings-toggle-btn" data-lp="edit:home">Edit</button>' + (L.zones.home ? '<button type="button" class="settings-toggle-btn" data-lp="reset:home">Reset</button>' : '') + '</div>' +
        '<div class="pw-lp-row"><div><b>Playlists page</b><small>Widgets above your playlists</small></div><button type="button" class="settings-toggle-btn" data-lp="edit:playlists">Edit</button>' + (L.zones.playlists ? '<button type="button" class="settings-toggle-btn" data-lp="reset:playlists">Reset</button>' : '') + '</div>' +
        '<div class="pw-lp-row"><div><b>Library</b><small>Widgets above your songs and videos</small></div><button type="button" class="settings-toggle-btn" data-lp="edit:library">Edit</button>' + (L.zones.library ? '<button type="button" class="settings-toggle-btn" data-lp="reset:library">Reset</button>' : '') + '</div>' +
        '<div class="pw-lp-row"><div><b>Song size</b><small>How big songs are in the Library and playlists</small></div><select class="pw-songsize" data-lp-size aria-label="Song size">' +
          [['s','Small'],['m','Normal'],['l','Large'],['xl','Extra large']].map(function(o){ return '<option value="' + o[0] + '"' + (songSize() === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></div>' +
        '<div class="pw-lp-row"><div><b>Settings page</b><small>Move, hide and add to the settings sections</small></div><button type="button" class="settings-toggle-btn" data-lp="edit:settings">Edit</button></div>' +
        '<div class="pw-lp-row"><div><b>Pendulum</b><small>The parts of the Pendulum page</small></div><button type="button" class="settings-toggle-btn" data-lp="edit:pendulum">Edit</button></div>' +
        '<div class="pw-lp-row"><div><b>Tab bar</b><small>' + tabList().length + ' tabs</small></div><button type="button" class="settings-toggle-btn" data-lp="tabs">Edit</button></div>' +
        '<div class="pw-lp-row"><div><b>Over the video</b><small>' + (L.zones.video && L.zones.video.length ? L.zones.video.length + ' widget' + (L.zones.video.length === 1 ? '' : 's') + ' · ' : '') + 'Fades in and out with the video controls</small></div><button type="button" class="settings-toggle-btn" data-lp="edit:video">Edit</button></div>' +
        '<div class="pw-lp-row"><div><b>Player widgets</b><small>At the top of the music player and above its controls</small></div><button type="button" class="settings-toggle-btn" data-lp="edit:player">Edit</button></div>' +
        '<div class="pw-sh-h">Your pages</div>' +
        (L.pages.length ? L.pages.map(function(p){ return '<div class="pw-lp-row"><div><input type="text" class="pw-pname" data-pname="' + p.id + '" value="' + esc(p.name) + '" maxlength="24"></div>' +
          '<button type="button" class="settings-toggle-btn" data-lp="edit:page:' + p.id + '">Edit</button><button type="button" class="settings-toggle-btn ppth-danger" data-lp="del:' + p.id + '">Delete</button></div>'; }).join('')
          : '<p class="pw-note">Pages are your own screens built from widgets, opened from a tab or a button.</p>') +
        '<div class="ppth-row"><button type="button" class="settings-toggle-btn" data-lp="newpage">New page</button></div>' +
        '<div class="pw-sh-h">Arrange the app\u2019s own parts</div>' + arrRows +
        '<div class="ppth-row ppth-io"><button type="button" class="settings-toggle-btn" data-lp="export">Export layout…</button><button type="button" class="settings-toggle-btn" data-lp="import">Import…</button>' +
          '<input type="file" accept="application/json,.json" hidden data-lp-file></div>' +
        '<div class="ppth-row"><button type="button" class="settings-toggle-btn ppth-danger" data-lp="resetall">Reset every layout</button></div>';
    }
    draw();
    panel.addEventListener('change', function(e){
      if (e.target.matches && e.target.matches('[data-lp-size]')){ setSongSize(e.target.value); return; }
      var c = e.target.closest && e.target.closest('[data-lp-hdr]'); if (c) toggleHide(c.dataset.lpHdr); });
    panel.addEventListener('click', function(e){
      var b = e.target.closest('[data-lp]'); if (!b) return;
      var k = b.dataset.lp;
      if (k.indexOf('edit:') === 0) startEdit(k.slice(5));
      else if (k.indexOf('arr:') === 0){ var ov2 = document.getElementById('customize-modal-overlay'); if (ov2) ov2.classList.remove('open'); arrangeSheet(k.slice(4)); }
      else if (k === 'reset:playlists'){ remember(); delete L.zones.playlists; save(); refreshAll(); draw(); }
      else if (k === 'reset:library'){ remember(); delete L.zones.library; save(); refreshAll(); draw(); toast('Library widgets removed.'); }
      else if (k === 'reset:home'){ remember(); delete L.zones.home; save(); refreshAll(); draw(); toast('Home is back to the default.'); }
      else if (k === 'tabs'){ var ov = document.getElementById('customize-modal-overlay'); if (ov) ov.classList.remove('open'); tabsSheet(); }
      else if (k === 'newpage'){ var p = newPage(); remember(); L.tabs = L.tabs || tabsDefault(); L.tabs.splice(L.tabs.length - 1, 0, { id:uid(), type:'page', page:p.id }); save(); applyTabs(); startEdit('page:' + p.id); }
      else if (k.indexOf('del:') === 0){
        if (!b.dataset.armed){ b.dataset.armed = '1'; b.textContent = 'Sure?'; setTimeout(function(){ if (b.isConnected){ delete b.dataset.armed; b.textContent = 'Delete'; } }, 3000); return; }
        deletePage(k.slice(4)); draw();
      }
      else if (k === 'export') exportLayout();
      else if (k === 'import') panel.querySelector('[data-lp-file]').click();
      else if (k === 'resetall'){
        if (!b.dataset.armed){ b.dataset.armed = '1'; b.textContent = 'Tap again to reset'; setTimeout(function(){ if (b.isConnected){ delete b.dataset.armed; b.textContent = 'Reset every layout'; } }, 3000); return; }
        remember(); L = blank(); save(); closePage(); refreshAll(); draw(); toast('Layouts are back to the default.');
      }
    });
    panel.addEventListener('change', function(e){
      if (e.target.dataset && e.target.dataset.lpFile != null && e.target.files[0]){ importLayout(e.target.files[0], draw); e.target.value = ''; }
    });
    panel.addEventListener('input', function(e){
      var id = e.target.dataset && e.target.dataset.pname; if (!id) return;
      var p = pageById(id); if (!p) return; p.name = e.target.value.trim() || 'Page'; save(); applyTabs();
    });
    var btn = document.getElementById('customize-btn'); if (btn) btn.addEventListener('click', draw);
  }
  function exportLayout(){
    var blob = new Blob([JSON.stringify({ kind:'press-play-layout', v:1, layout:L }, null, 1)], { type:'application/json' });
    if (window.ppSaveBlob) window.ppSaveBlob(blob, 'press-play-layout.json');
  }
  function importLayout(file, after){
    var r = new FileReader();
    r.onload = function(){
      try {
        var d = JSON.parse(r.result); if (!d || d.kind !== 'press-play-layout' || !d.layout || d.layout.v !== 1) throw new Error('not a layout');
        var x = Object.assign(blank(), d.layout);
        var cleanO = function(o){ o = o && typeof o === 'object' ? o : {}; ['img', 'bxi'].forEach(function(k){ if (o[k] && !okImg(o[k])) delete o[k]; }); return o; };
        Object.keys(x.zones).forEach(function(z){ x.zones[z] = (Array.isArray(x.zones[z]) ? x.zones[z] : []).filter(function(it){ return it && T[it.type] && !T[it.type].hidden; }).map(function(it){
          var out = { id: String(it.id || uid()), type: it.type, w: W.indexOf(it.w) >= 0 ? it.w : undefined, o: cleanO(it.o) };
          if (it.type === 'stack') out.kids = (Array.isArray(it.kids) ? it.kids : []).filter(function(k){ return k && stackable(k.type); }).map(function(k){ return { id: String(k.id || uid()), type: k.type, o: cleanO(k.o) }; });
          return out; }); });
        remember(); L = x; save(); closePage(); refreshAll(); if (after) after(); toast('Layout loaded.');
      } catch(e){ toast('That file is not a Press Play layout.'); }
    };
    r.readAsText(file);
  }

  // ---------- start ----------
  window.PPWidgets = {
    has: function(z){ return !!L.zones[z]; },
    sig: function(){ return sigN + ':' + (editing || ''); },
    renderHome: renderHome,
    renderZone: function(z){ startTick(); setTimeout(liveUpdate, 0); return renderZone(z, null); },
    onData: onData,
    edit: startEdit,
    stopEdit: function(){ if (editing) stopEdit(); },
    editTabs: tabsSheet,
    openPage: openPage,
    closePage: closePage,
    addWidget: function(z, type, o){ if (!T[type]) return null; var it = { id:uid(), type:type, w:T[type].w, o:o || {} }; remember(); zoneItems(z, true).push(it); save(); refreshAll(); return it; },
    zopt: function(z, v){ if (v === undefined) return clone((L.zopt && L.zopt[z]) || {}); L.zopt = L.zopt || {}; L.zopt[z] = Object.assign({}, L.zopt[z] || {}, v); save(); refreshAll(); },
    zoneCount: function(z){ return ((L.zones[z]) || []).length; },
    actions: function(){ return Object.keys(ACTIONS).filter(function(a){ return ACTIONS[a].run && ['page','editlayout'].indexOf(a) < 0; }).map(function(a){ return { id:a, label:ACTIONS[a].label, icon:ACTIONS[a].icon }; }); },
    run: function(a){ runAction(a); },
    icon: function(n){ return svg(n); },
    layout: function(){ return clone(L); },
    // The Layout studio arranges the app's own rows with the same order and hide lists as the Arrange sheets.
    arrange: {
      list: function(gid){ var g = GROUPS.find(function(x){ return x.id === gid; }); if (!g) return null; var hide = L.hide || [];
        return groupItems(g).map(function(it){ return { key: it[0], label: it[1], canHide: !!it[3], shown: hide.indexOf(it[0]) < 0 }; }); },
      canOrder: function(gid){ var g = GROUPS.find(function(x){ return x.id === gid; }); return !!g && !g.noOrder; },
      move: function(gid, i, dir){
        var g = GROUPS.find(function(x){ return x.id === gid; }); if (!g || g.noOrder) return;
        var keys = groupItems(g).map(function(x){ return x[0]; }), j = i + dir; if (j < 0 || j >= keys.length) return;
        remember(); var t = keys[i]; keys[i] = keys[j]; keys[j] = t; L.order = L.order || {}; L.order[gid] = keys; save(); applyHide(); },
      toggle: function(k){ toggleHide(k); },
      reset: function(gid){
        var g = GROUPS.find(function(x){ return x.id === gid; }); if (!g) return;
        remember(); if (L.order) delete L.order[gid]; var keys = g.items.map(function(x){ return x[0]; });
        L.hide = (L.hide || []).filter(function(k){ return keys.indexOf(k) < 0; }); save(); applyHide(); }
    }
  };
  applyHide();
  // The Customize button lives in the player's \u2630 menu, which Home and Settings don't show. This card in
  // Settings > Appearance & layout is the way in from anywhere.
  function settingsEntry(){
    var pane = document.getElementById('sidebar-pane-settings');
    if (!pane || document.getElementById('pw-customize-section')) return;
    var sec = document.createElement('div'); sec.className = 'settings-section'; sec.id = 'pw-customize-section';
    sec.innerHTML = '<div class="settings-row"><div class="settings-row-text"><div class="settings-row-title">Customize</div>' +
      '<div class="settings-row-sub">Colours, fonts and style, where everything goes, widgets, your own pages and backgrounds.</div></div></div>' +
      '<div class="pw-cz-grid">' +
        '<button type="button" class="pw-cz" data-cz="theme">' + svg('palette') + '<span>Theme</span></button>' +
        '<button type="button" class="pw-cz" data-cz="layout">' + svg('grid') + '<span>Layout</span></button>' +
        '<button type="button" class="pw-cz" data-cz="home">' + svg('home') + '<span>Home</span></button>' +
        '<button type="button" class="pw-cz" data-cz="pages">' + svg('page') + '<span>Pages</span></button>' +
        '<button type="button" class="pw-cz" data-cz="tabs">' + svg('tabs') + '<span>Tab bar</span></button>' +
      '</div>';
    pane.appendChild(sec);
    sec.addEventListener('click', function(e){
      var b = e.target.closest('[data-cz]'); if (!b) return;
      var k = b.dataset.cz;
      if (k === 'home') return startEdit('home');
      if (k === 'tabs') return tabsSheet();
      if (k === 'pages') return pagesSheet();
      var btn = document.getElementById('customize-btn'); if (!btn) return;
      btn.click();
      setTimeout(function(){ var t = document.querySelector('.ppth-switch button[data-p="' + k + '"]'); if (t) t.click(); }, 0);
    });
  }
  function boot(){ if (window.__ppAlarmPage) return;   // the alarm page (www/alarm.html) draws only the ringing screen
    settingsEntry(); applyTabs(); renderPlayer(); buildPanel(); renderLibrary(); renderMids(); renderSettingsZones(); setTimeout(renderSettingsZones, 1600); if (L.zones.home && kit()) kit().renderHome(true); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
  // Back button leaves a page or edit mode first.
  window.addEventListener('keydown', function(e){ if (e.key === 'Escape'){ if (!sheet.hidden) closeSheet(); else if (editing) stopEdit(); } });
})();
