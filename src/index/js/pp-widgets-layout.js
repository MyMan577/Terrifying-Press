  var BUILTIN_ORDER = ['title','games','tagline','playground','tabs','hero','chips','videos','audio','history'];
  var NEW_ORDER = ['glance','mine','newsongs','folders','phonefolders','folder','mostplayed','mostheard','rediscover','nowplaying','cover','seekbar','upnext','queue','queuecard','queuestrip','lyrics','singalong','stems','viz','volume','speed','trackinfo','stack','action','shufpl','mood','shortcuts','search','eq','sleeper','alarm','bookmarks','practice','level','sotd','onthisday','recap','bloopy','pet','game','guess','taptempo',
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
    if (ed !== 'lite') order.push('glance');
    order.push('tabs');
    if (ed === 'lite' || ed === 'premium' || ed === 'focus') order.push('hero');
    if (ed === 'plus') order.push('chips');
    if (ed !== 'lite') order.push('newsongs', 'folders');
    order.push('videos','audio');
    if (ed !== 'lite') order.push('history');
    return order.map(function(type){ return { id:uid(), type:type, w:T[type].w, o: type === 'newsongs' ? { hide:true } : {} }; });
  }
  // Home before the user changes it: the default list, kept (same ids) while the edition stays, so a folder opened in
  // the Folders widget stays open when Home redraws. Lite keeps its own plain screen.
  var homeDef = null, homeDefEd = null;
  function homeDefCached(){
    var ed = window.__ppEdition ? window.__ppEdition() : '';
    if (!homeDef || homeDefEd !== ed){ homeDef = homeDefault(); homeDefEd = ed; }
    return homeDef;
  }
  function newHome(){ var ed = window.__ppEdition ? window.__ppEdition() : ''; return ed !== 'lite'; }
  function pageDefault(name){
    return [{ id:uid(), type:'title', w:'full', o:{ text:name } }, { id:uid(), type:'greeting', w:'full', o:{} },
            { id:uid(), type:'clock', w:'half', o:{ card:true } }, { id:uid(), type:'action', w:'half', o:{ action:'shuffleall' } },
            { id:uid(), type:'nowplaying', w:'full', o:{} }, { id:uid(), type:'random', o:{} }];
  }
  function zoneItems(zone, create){
    if (zone === 'canvas') return cvDraft ? cvDraft.items : null;   // My player's design (pp-widgets-canvas.js)
    if (zone === 'home' && !L.zones.home && !create) return newHome() ? homeDefCached() : null;
    if (!L.zones[zone] && create){ L.zones[zone] = zone === 'home' ? homeDefCached() : zone.indexOf('page:') === 0 ? pageDefault('My page') : []; if (zone === 'home') homeDef = null; }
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
  var RAD = { '0':0, s:8, m:16, l:24, xl:34, c:999 };
  var TZ = { xs:0.8, s:0.9, l:1.15, xl:1.3, xxl:1.5 };   // "Text size" for a whole widget
  // The look every widget can have (Settings > "Every widget"): what is behind it, corners, room inside, text color,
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
    if (o.mo && /^(pulse|bounce|glow|sway|flash)$/.test(o.mo)) data += ' data-mo="' + o.mo + '|' + (+o.mos || 2) + '|' + (/^(bass|voice)$/.test(o.mob) ? o.mob : 'beat') + '"';   // moves with the music (pp-motion.js)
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
  // One widget in its box. While a screen is edited a shield over it takes the taps; free: it has a place of its own.
  function boxHTML(it, c, ctx, zone, cls, css, free){
    var away = it.type === 'part' && it.o && it.o.src && it.o.src !== zone, def = T[it.type], ed = isEd(zone); if (!def || (away && !partKnown(it.o.src, it.o.key)) || (it.hide && !ed)) return '';
    var html = itemHTML(it, c, ctx); if (!html && !ed) return '';
    if (!html) html = '<div class="pw-hidden-note">' + esc(def.name) + ' (shows only when there is something to show)</div>';
    var o = it.o || {}, sty = def.kind === 'box' ? styleOf(o) : { cls:'', style:'', data:'' }, w = def.kind === 'block' ? 'full' : (it.w || def.w || 'full');
    if (o.when) sty.cls += ' pw-when-' + o.when;
    if (css) sty.style = sty.style ? sty.style.replace(' style="', ' style="' + css) : ' style="' + css + '"';
    return '<div class="pw-box pw-w-' + w + ' pw-k-' + def.kind + ' pw-t-' + it.type + sty.cls + (cls || '') + (ed ? ' pw-ed' : '') + (it.hide ? ' pw-wh' : '') + '" data-wid="' + it.id + '"' + sty.style + (ed ? '' : sty.data) + '>' + (free && def.kind === 'box' ? '<div class="pw-fin">' + html + '</div>' : html) +
      (ed ? '<div class="pw-shield" data-pw-edit="' + it.id + '"></div>' : '') + '</div>';
  }
  function renderZone(zone, c){
    if (freeOn(zone)){ setTimeout(liveSoon, 0); return freeZoneHTML(zone, c); }
    setTimeout(liveSoon, 0);   // live widgets fill in (and stacks go back to their page) as soon as the zone is on screen
    var items = zoneItems(zone, false) || [], ctx = { zone: zone.indexOf('page:') === 0 ? 'page' : zone };
    var rows = [], row = null, fill = 0, parts = SCREEN_PARTS[zone];
    items.forEach(function(it){
      var away = it.type === 'part' && it.o && it.o.src && it.o.src !== zone;   // a part brought here from another screen
      if (it.type === 'part' && !away){ var pd = parts && partDef(zone, it.o && it.o.key); if (pd){ rows.push({ part:pd }); row = null; } return; }
      var def = T[it.type], bx = def && boxHTML(it, c, ctx, zone); if (!bx) return;
      var size = def.kind === 'block' ? 1 : W_SIZE[it.w || def.w || 'full'] || 1;
      if (def.kind === 'block'){ rows.push({ block:true, html:[bx] }); row = null; return; }
      if (!row || fill + size > 1.001){ row = { block:false, html:[] }; rows.push(row); fill = 0; }
      row.html.push(bx); fill += size;
    });
    // a screen whose parts are in the list: rows and parts are put in order with CSS (see SCREEN_PARTS)
    var n = 0, css = [], placed = {};
    var out = rows.map(function(r){
      n++;
      if (r.part){ placed[r.part[0]] = 1; css.push(r.part[2] + (r.part[4] ? ', ' + r.part[4] : '') + '{order:' + n + '!important}'); return ''; }
      return '<div class="pw-row' + (r.block ? ' pw-row-block' : ' pw-row-box') + '"' + (parts ? ' style="order:' + n + '"' : '') + '>' + r.html.join('') + '</div>'; }).join('');
    if (parts){ parts.forEach(function(d){ if (!placed[d[0]]) css.push((zone === 'set-top' && d[0] !== 'set-level' ? 'body[data-lss-nav="list"] ' : '') + d[2] + (d[4] ? ', ' + d[4] : '') + '{display:none!important}'); }); partStyle(zone, css); }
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
    if (window.ppPodOn && ppPodOn() && !document.querySelector('#pp-ringscreen:not([hidden])')) return 1;   // under PressPod: as it was until that is left
    var live = document.querySelectorAll('[data-pw-live]'); if (!live.length) return 0;
    var st = liveState();
    live.forEach(function(el){
      var d = T[el.dataset.pwLive];
      if (d && d.live){ try { d.live(el, st); } catch(e){ console.error(e); } }
    });
    if (openPageId && freeOn('page:' + openPageId)) frFit();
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
    window.addEventListener('pppodcover', liveSoon);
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
  // With the tab bar hidden, an arrow at the top leads out (CSS shows it only then)
  pageEl.addEventListener('click', function(e){ if (e.target.closest('.pw-page-out') && window.ppBack) window.ppBack(); });
  function closePage(){
    if (!openPageId) return;
    openPageId = null; body.removeAttribute('data-pw-page'); pageEl.innerHTML = ''; pageEl.style.background = ''; syncTabs(); poWake();
  }
  function renderPage(){
    if (!openPageId) return;
    if (openPageId === POMO_ID){ pageBg(); pomoPage(pageEl); poWake(); return; }   // Press Play Pendulum (pp-widgets-pendulum.js)
    var top = pageEl.scrollTop;
    var editingThis = editing === 'page:' + openPageId, empty = !(L.zones['page:' + openPageId] || []).length;
    pageEl.innerHTML = (editingThis ? '' : '<button type="button" class="pw-page-out" aria-label="Back"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button>') + renderZone('page:' + openPageId, null) +
      (empty && !editingThis ? '<div class="pw-page-empty">' + svg('page') + '<b>This page is empty</b><span>Long-press an empty spot here, or use Your pages in Customize, to add a clock, buttons, rows of videos and more.</span></div>' : '');
    pageEl.scrollTop = top; pageBg();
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
    if (typeof cvOn === 'function' && cvOn()) cvRender();   // (the alarm page is built without it)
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
      ['pl-mini-next','Next','#pl-mini > #pl-mini-next', true], ['pl-mini-heart','Heart','#pl-mini > #pl-mini-heart', false, 1], ['pl-mini-queue','Up next','#pl-mini > #pl-mini-queue', false, 1], ['pl-mini-sleep','Sleep timer','#pl-mini > #pl-mini-sleep', false, 1],
      ['pl-mini-prog','Progress line','#pl-mini > #pl-mini-prog', true]] },
    { id:'seek', name:'Seek & volume', noOrder:true, items:[
      ['cur-time','Time played','#cur-time', true], ['dur-time','Length','#dur-time', true], ['vol-row','Volume slider','body.player-layout #vol-row', true]] }
  ];
  function groupItems(g){
    var saved = (L.order || {})[g.id] || [], byKey = {};
    g.items.forEach(function(it){ byKey[it[0]] = it; });
    var out = saved.filter(function(k){ return byKey[k]; }).map(function(k){ return byKey[k]; });
    g.items.forEach(function(it){ if (out.indexOf(it) < 0) out.push(it); });
    return out.filter(function(it){ return !it[4] || document.getElementById(it[0]); });   // a mini player button that was not picked isn't there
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
      ['set-level', 'Level', '#sidebar-pane-settings > #ppxp-badge-slot'], ['sg-feat', 'Features', SGS('feat')], ['sg-play', 'Playback & audio', SGS('play')], ['sg-video', 'Video & subtitles', SGS('video')], ['sg-gest', 'Gestures & controls', SGS('gest')],
      ['sg-lib', 'Library & playlists', SGS('lib')], ['sg-look', 'Appearance', SGS('look'), E], ['sg-layout', 'Customize', SGS('layout')], ['sg-ai', 'Smart features', SGS('ai')],
      ['sg-priv', 'Privacy & internet', SGS('priv')], ['sg-notif', 'Notifications', SGS('notif')], ['sg-data', 'Backup & storage', SGS('data')], ['sg-dl', 'Downloads', SGS('dl')],
      ['sg-fun', 'Progress & games', SGS('fun')], ['sg-about', 'Updates & about', SGS('about'), E]],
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
  // Customize and Credits (the licenses require the credits to stay available) can be moved but never removed.
  function partEssential(src, key){ if (src === 'sec'){ var e = secEl(key); return !!e && (e.id === 'pw-customize-section' || e.id === 'credits-section'); } var d = partDef(src, key); return !!(d && d[3]); }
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
    var keys = defs.map(function(d){ return d[0]; }), made = false;
    if (fresh || !L.pmig[zone]){
      made = true;
      if (zone === 'set-top'){
        var old = (L.order || {}).settings || [], grp = keys.filter(function(k){ return k.indexOf('sg-') === 0; });
        grp = old.filter(function(k){ return grp.indexOf(k) >= 0; }).concat(grp.filter(function(k){ return old.indexOf(k) < 0; }));
        grp = grp.filter(function(k){ return (L.hide || []).indexOf(k) < 0 || (partDef(zone, k) || [])[3]; });
        var mk = function(k){ return { id:uid(), type:'part', o:{ key:k } }; };
        L.zones[zone] = z = [mk('set-level')].concat(z, grp.map(mk));
      } else keys.forEach(function(k){ z.push({ id:uid(), type:'part', o:{ key:k } }); });
      L.pmig[zone] = 1;
    }
    // one of each part; unknown ones dropped; an essential that went missing comes back where it normally sits, and so
    // does a part added to the app after this list was made (it was never removed, the list just predates it: the
    // Layout group of Settings, added later, stayed hidden on phones whose list was older)
    var seen = {};
    for (var i = 0; i < z.length; i++){ var it = z[i]; if (it.type !== 'part') continue;
      var k = it.o && it.o.key; if (!partDef(zone, k) || seen[k]){ z.splice(i, 1); i--; } else seen[k] = 1; }
    L.pknown = L.pknown || {};
    var known = made ? keys : (L.pknown[zone] || keysBefore(zone));
    defs.forEach(function(d, di){
      if (seen[d[0]] || partWhere(zone, d[0])) return;   // a part that is on another screen is not missing
      if (!d[3] && known.indexOf(d[0]) >= 0) return;    // one the user took off stays off
      var at = z.length;
      for (var j = di + 1; j < defs.length; j++){ var f = z.findIndex(function(x){ return x.type === 'part' && x.o.key === defs[j][0]; }); if (f >= 0){ at = f; break; } }
      z.splice(at, 0, { id:uid(), type:'part', o:{ key:d[0] } }); seen[d[0]] = 1;
    });
    L.pknown[zone] = keys;
  }
  // The parts each screen had before the app kept a note of them (L.pknown): a part not in here is newer than any
  // list made before then, so an older list without it never had the chance to show it.
  function keysBefore(zone){
    var later = { 'set-top': ['sg-layout', 'sg-feat', 'sg-video', 'sg-gest', 'sg-ai', 'sg-priv', 'sg-notif', 'sg-about'] }[zone] || [];
    return (SCREEN_PARTS[zone] || []).map(function(d){ return d[0]; }).filter(function(k){ return later.indexOf(k) < 0; });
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
    playlist:['lib', 'Rows'], 'action-row':['lib', 'Top of the list'], 'search-row':['lib', 'Top of the list']
  };
  SCREEN_PARTS['set-top'].forEach(function(d){ if (d[0].indexOf('sg-') === 0) PART_GEAR[d[0]] = ['set', 'Groups']; });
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
    // the rows of Settings' menu: one opens a group, whose sections can then be changed the same way
    go: { session:'settings', sel:'#pp-sg-root .pp-sg-list > .pp-sg-row', what:'row',
      id: function(el){ return 'go:' + el.dataset.go; }, name: function(el){ return el.querySelector('b').textContent; },
      essential: function(el){ return el.dataset.go === 'layout' || el.dataset.go === 'about'; },
      hidden: function(id){ return (L.goHide || []).indexOf(id.slice(3)) >= 0; },
      setHidden: function(id, on){ var h = (L.goHide || []).filter(function(x){ return x !== id.slice(3); }); if (on) h.push(id.slice(3)); L.goHide = h; save(); markHidden(); },
      move: function(el, tgt, after){ var ks = [].map.call(document.querySelectorAll(SUBS.go.sel), function(x){ return x.dataset.go; }).filter(function(k){ return k !== el.dataset.go; }); ks.splice(ks.indexOf(tgt.dataset.go) + (after ? 1 : 0), 0, el.dataset.go); remember(); L.goOrder = ks; save(); goRows(); } },
    sec: { session:'settings', sel:'#pp-sg-root .pp-sg-card > .settings-section', what:'section',
      id: function(el){ var S = window.__ppSettings, k = S && S.key(el); return k ? 'sec:' + k : null; },
      name: function(el){ var t = el.querySelector('.settings-section-label, .settings-row-title'); return t ? t.textContent.replace(/\s+/g, ' ').trim() : 'Section'; },
      essential: function(el){ return el.id === 'pw-customize-section' || el.id === 'credits-section'; },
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
  function goRows(){
    var list = document.querySelector('#pp-sg-root .pp-sg-list'); if (!list) return; var S = window.__ppSettings, def = S ? S.groups.map(function(g){ return g[0]; }) : [], own = L.goOrder || [], hid = L.goHide || [];
    var rows = [].slice.call(list.children), at = function(k){ var i = own.indexOf(k); if (i >= 0) return i; for (var j = def.indexOf(k) - 1; j >= 0; j--){ i = own.indexOf(def[j]); if (i >= 0) return i + (def.indexOf(k) - j) / 100; } return -1 + def.indexOf(k) / 100; };   // a group newer than the list stays after its neighbor
    var want = rows.slice().sort(function(a, b){ return at(a.dataset.go) - at(b.dataset.go); }); if (want.some(function(x, i){ return x !== rows[i]; })) want.forEach(function(x){ list.appendChild(x); });
    rows.forEach(function(x){ x.classList.toggle('pw-hid', hid.indexOf(x.dataset.go) >= 0 && x.dataset.go !== 'layout' && x.dataset.go !== 'about'); });
  }
  function markHidden(){
    goRows();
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
    if (zone === 'set-top') ess = ess.concat([['', 'Customize (in Appearance)']]);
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
    partLayer.hidden = false; partLayer.style.setProperty('--accent', getComputedStyle(body).getPropertyValue('--accent')); partSel = null; subsMark(); markHidden();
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
    if (partSel && box && partSel.box === box.dataset.wid && partSel.el === box) return;
    pick(null); if (!box) return;
    partSel = { box: box.dataset.wid, el: box }; box.classList.add('pw-picked');
    addHandles(); partsSoon();
  }
  function pick(el){
    document.querySelectorAll('.pw-picked').forEach(function(x){ x.classList.remove('pw-picked'); });
    partLayer.innerHTML = ''; partSel = null; body.classList.remove('pw-grab-now');
    if (!el) return;
    if (el.classList.contains('pw-box')){ pickBox(el); return; }
    var d = subOfEl(el);
    partSel = d ? { sub: el.dataset.pwSub, id: d.id(el), el: el } : { part: el.dataset.wid, el: el };
    el.classList.add('pw-picked'); addHandles(); partsSoon();
  }
  // The options of what is picked slide up: a widget's own sheet, or a part's (pp-widgets-free.js).
  function pickedSheet(){
    if (!partSel) return; var it = partSel.box && items()[find(partSel.box)];
    if (it && !(it.type === 'part' && it.o.src)) settingsSheet(it.id); else partOptions();
  }
  function addHandles(){
    ['nw', 'ne', 'sw', 'se'].forEach(function(k){
      var rh = document.createElement('div'); rh.className = 'pw-rsz pw-rsz-' + k; rh.dataset.r = k; rh.setAttribute('aria-label', 'Drag to resize, double-tap to reset');
      rh.innerHTML = '<span></span>'; partLayer.appendChild(rh);
    });
  }
  // ---------- The corners of what is picked. On a free page they set its size as it is. A widget in a row gets one of
  // the widths and a height; anything else (a part, a row of cards, songs: all at once) gets bigger or smaller. ----------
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
      if (okCol(v.bg)) r.push('background:' + v.bg + ' !important');
      if (okCol(v.fg)) r.push('--text:' + v.fg + '; color:' + v.fg);
      if (+v.rad > 0) r.push('border-radius:' + Math.min(60, +v.rad) + 'px !important');
      if (v.op != null && +v.op < 100) r.push('opacity:' + Math.max(.15, +v.op / 100));
      var sel = String(v.sel).replace(/[{}<]/g, '');
      return (r.length ? sel + '{ ' + r.join('; ') + '; }' : '') + (v.when === 'playing' || v.when === 'idle' ? 'body' + (v.when === 'playing' ? ':not(.pl-has-track)' : '.pl-has-track') + ':not(.pw-editing) :is(' + sel + '){ display:none !important; }' : '');
    }).join('\n');
  }
  applySizes(); window.__ppApplySizes = applySizes;
  var rsz = null, rszTap = 0;
  function rowBox(el){ var it = el.classList.contains('pw-box') && !el.classList.contains('pw-fbox') && items()[find(el.dataset.wid)]; return it && T[it.type] && T[it.type].kind === 'box' ? it : null; }
  partLayer.addEventListener('pointerdown', function(e){
    var hd = e.target.closest('.pw-rsz'); if (!hd || rsz) return;
    var mode = hd.dataset.r, el = selEl(), sk = el && sizeKey(el); if (!sk) return;
    e.preventDefault(); e.stopPropagation();
    var now = Date.now(), free = el.classList.contains('pw-fbox'), rb = rowBox(el), old = (L.sizes && L.sizes[sk.k]) || {};
    if (now - rszTap < 350 && !free){
      remember(); if (rb){ delete rb.w; delete rb.o.minh; } if (L.sizes && L.sizes[sk.k]){ var o = L.sizes[sk.k]; delete o.z; delete o.w; delete o.h; delete o.h0; if (Object.keys(o).length < 2) delete L.sizes[sk.k]; }
      save(); applySizes(); refreshZone(); toast('Size reset'); rszTap = 0; partsSoon(); return;
    }
    rszTap = now;
    var r = el.getBoundingClientRect(), row = el.parentNode.getBoundingClientRect ? el.parentNode : null, cs = row && getComputedStyle(row);
    rsz = { hd: hd, id: e.pointerId, sk: sk, el: el, mode: mode, x0: e.clientX, y0: e.clientY, w: r.width, h: r.height, z0: old.z || 1, sx: mode.indexOf('w') >= 0 ? -1 : 1, sy: mode.indexOf('n') >= 0 ? -1 : 1, saved: false, rb: rb,
      fr: free ? frStart(el.dataset.wid, mode, e) : null, pw: rb ? row.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) : 1 };
    try { hd.setPointerCapture(e.pointerId); } catch(err){}
  }, true);
  partLayer.addEventListener('pointermove', function(e){
    if (!rsz || e.pointerId !== rsz.id) return;
    var g = rsz, dx = (e.clientX - g.x0) * g.sx, dy = (e.clientY - g.y0) * g.sy, txt = '', keep = function(){ if (!g.saved){ remember(); g.saved = true; } };
    if (g.fr) txt = frMove(g.fr, e.clientX, e.clientY);
    else if (g.rb){
      var it = items()[find(g.rb.id)]; if (!it) return; it.o = it.o || {}; var w0 = it.w || T[it.type].w || 'full', h0 = it.o.minh || 0;
      if (Math.abs(dx) > 10 || g.dx){ g.dx = 1; var want = (g.w + dx) / g.pw, w = null; ['full', 'twothird', 'half', 'third', 'quarter'].forEach(function(k){ if (!w || Math.abs(W_SIZE[k] - want) < Math.abs(W_SIZE[w] - want)) w = k; }); if (w !== w0){ keep(); it.w = w; refreshZone(); } }
      if (Math.abs(dy) > 10 || g.dy){ g.dy = 1; var h = Math.round(Math.max(40, Math.min(400, g.h + dy)) / 10) * 10; if (h !== h0){ keep(); it.o.minh = h; var b = selEl(); if (b) b.style.minHeight = h + 'px'; } }
      txt = g.dx || g.dy ? [g.dx ? { full:'Full width', twothird:'⅔', half:'½', third:'⅓', quarter:'¼' }[it.w || w0] : '', g.dy ? it.o.minh + ' px high' : ''].filter(Boolean).join(' · ') : '';
    } else {
      var z = Math.round(Math.max(.6, Math.min(1.6, g.z0 * (1 + Math.max(dx / Math.max(g.w, 160), dy / Math.max(g.h, 160))))) * 20) / 20, o = (L.sizes || {})[g.sk.k] || {}; txt = Math.round(z * 100) + '%';
      if (Math.abs(dx) + Math.abs(dy) > 4 && z !== (o.z || 1)){ keep(); szSet(g.el, g.sk, 'z', z * 100); }
    }
    partsSoon(); var lab = g.hd.firstChild; if (lab.textContent !== txt) lab.textContent = txt;
  });
  ['pointerup', 'pointercancel'].forEach(function(ev){ partLayer.addEventListener(ev, function(){
    var g = rsz; if (!g) return; rsz = null; g.hd.firstChild.textContent = '';
    if (g.fr) frEnd(g.fr); else if (g.saved){ save(); if (g.rb) refreshZone(); }
    if ((g.saved || (g.fr && g.fr.moved)) && !sheet.hidden){ var y = sheetBody.scrollTop; pickedSheet(); sheetBody.scrollTop = y; }
  }); });
  // The marks are re-checked twice a second and after a scroll, not on every frame (measuring every frame made
  // scrolling lag). While the screen scrolls the tag is hidden, then put back in place, so it never trails behind.
  var partScrollT = 0;
  function partsSoon(){ if (!partRaf && editing) partRaf = requestAnimationFrame(partsTick); }
  document.addEventListener('scroll', function(){
    if (!editing || partLayer.hidden) return;
    partLayer.classList.add('pw-scrolling');
    if (rsz) partsSoon(); clearTimeout(partScrollT); partScrollT = setTimeout(function(){ partLayer.classList.remove('pw-scrolling'); partsSoon(); }, 140);
  }, { capture:true, passive:true });
  window.addEventListener('resize', function(){ partsSoon(); });
  function partsTick(){
    partRaf = 0;
    if (!editing){ partsStop(); return; }
    var zone = partZone(), seen = [];
    if (zone) (L.zones[zone] || []).forEach(function(it){
      if (it.type !== 'part' || (zone === 'set-top' && it.o.key !== 'set-level' && body.getAttribute('data-lss-nav') !== 'list')) return;   // Settings as a menu: its rows (SUBS.go)
      var d = partDef(zone, it.o.key), el = d && partEl(d[2]); if (!el) return;
      seen.push(el); if (partMarked.indexOf(el) < 0) partMarked.push(el);
      el.classList.add('pw-part-ed'); el.dataset.wid = it.id; el.dataset.pwPzone = zone;
    });
    partMarked = partMarked.filter(function(el){ if (seen.indexOf(el) >= 0 && el.isConnected) return true; el.classList.remove('pw-part-ed', 'pw-picked'); delete el.dataset.wid; delete el.dataset.pwPzone; return false; });
    if (partLayer.firstElementChild && partSel && !selEl()){ pick(null); if (!sheet.hidden && sheet.classList.contains('pw-sheet-edit') && editSheet._id) closeSheet(); }
    var el = selEl(), un = edBar.querySelector('[data-ed="undo"]'); if (un.disabled !== !undoStack.length) un.disabled = !undoStack.length;
    if (!el) return;
    if (!el.classList.contains('pw-picked')) el.classList.add('pw-picked');
    // the four corners of the outline, while they are on screen and not under the bar on top
    var r = el.getBoundingClientRect(), top = edBar.getBoundingClientRect().bottom, vw = window.innerWidth, vh = window.innerHeight, sc = scrollerOf(el), low = sc === document.scrollingElement ? vh : Math.min(vh, sc.getBoundingClientRect().bottom), card = sheet.hidden ? null : sheet.querySelector('.pw-sheet-card').getBoundingClientRect(), out = el.classList.contains('pw-sub') || (el.classList.contains('pw-k-block') && !el.classList.contains('pw-fbox')) ? -2 : el.classList.contains('pw-fbox') ? 1 : 4;
    body.classList.toggle('pw-grab-now', r.height < (vh - top) * .55);
    partLayer.querySelectorAll('.pw-rsz').forEach(function(rh){
      var m = rh.dataset.r, x = m.indexOf('w') >= 0 ? r.left - out : r.right + out, y = m.indexOf('n') >= 0 ? r.top - out : r.bottom + out;
      var ok = r.height > 0 && y > top - 4 && y < low + 4 && !(card && x > card.left && y > card.top + 6 && y < card.bottom && x < card.right);
      rh.style.visibility = ok ? '' : 'hidden'; rh.style.transform = 'translate(' + Math.max(9, Math.min(vw - 9, x)).toFixed(1) + 'px,' + y.toFixed(1) + 'px)';
    });
  }
  // a tap while editing picks the innermost thing under it (a song before the list it is in); the app doesn't see it
  document.addEventListener('click', function(e){
    if (!editing || !partLayer.parentNode || partLayer.hidden) return;
    var t = e.target; if (!t || !t.closest || t.closest('#pw-edbar, #pw-sheet, #ls-studio, #pw-part-layer, .pw-zone, #pl-tabbar, .pp-sg-back, .modal-overlay.open')) return;
    if (Date.now() - holdAte < 220){ e.preventDefault(); e.stopPropagation(); return; }
    var el = t.closest('.pw-sub') || t.closest('.pw-part-ed');
    if (!el){ if (partSel){ pick(null); closeSheet(); } return; }
    e.preventDefault(); e.stopPropagation();
    // tapping the picked song (or section, or playlist) again picks the part it sits in; once more lets go
    var cur = partSel && selEl(), outer = el.parentNode && el.parentNode.closest ? el.parentNode.closest('.pw-part-ed') : null;
    if (cur && cur === el){ if (sheet.hidden || !el.classList.contains('pw-sub') || !outer){ pickedSheet(); return; } pick(outer); }
    else pick(el);
    pickedSheet();
  }, true);
  // moving a song, playlist or section: it follows the finger; let go before or after another
  function subDragStart(el, e){
    var sc = scrollerOf(el);
    subDrag = { el:el, d:subOfEl(el), kind: el.dataset.pwSub, y0:e.clientY, lastY:e.clientY, sc: sc, top0:sc.scrollTop, target:null, after:false, raf:0 };
    el.classList.add('pw-dragging'); body.classList.add('pw-drag-on');
  }
  document.addEventListener('pointermove', function(e){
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
    var g = subDrag; if (!g) return; subDrag = null; holdAte = Date.now();
    g.el.classList.remove('pw-dragging'); g.el.style.translate = ''; body.classList.remove('pw-drag-on');
    document.querySelectorAll('.pw-sub.pw-drop-before, .pw-sub.pw-drop-after').forEach(function(x){ x.classList.remove('pw-drop-before', 'pw-drop-after'); });
    if (g.target && g.target !== g.el){ if (g.kind === 'sec') remember(); g.d.move(g.el, g.target, g.after); setTimeout(subsMark, 60); }
  }
  document.addEventListener('pointerup', subDragEnd, true);
  document.addEventListener('pointercancel', subDragEnd, true);
  markHidden();

  // ---------- tab bar ----------
  var bar = document.getElementById('pl-tabbar');
  // ---------- Holding a screen or the tab bar ----------
  // Hold an empty spot on a screen (Home, Playlists, Library, Settings, Pendulum, pages) or the tab bar and the hold
  // wheel opens under the finger (pp-hold-wheel.js): six commands of your choice. Slide to one and lift, or lift in
  // place and tap one. On the tab bar, with nothing loaded, the hold opens the Beat Bubble instead (player-layout.js).
  // Settings > Hold gestures. (This replaced the left half / right half / tab bar areas that ran one command each.)
  var SH_KEY = 'ppScreenHoldV1';
  var SH_WHEEL_DEF = { n: 'editlayout', ne: 'player', se: 'shuffleall', s: 'sleep', sw: 'eq', nw: 'customize' };
  var SH_SHORT = { playpause: 'Play / pause', next: 'Next', prev: 'Previous', shuffleall: 'Shuffle all', shufflevid: 'Videos', shuffleaud: 'Music',
    random: 'Random', resume: 'Resume', player: 'Player', games: 'Games', home: 'Home', playlists: 'Playlists', library: 'Library',
    settings: 'Settings', sleep: 'Sleep', sleep30: 'Sleep 30 m', sleepend: 'Sleep after', sleepoff: 'Sleep off', bloopy: 'Bloopy', eq: 'EQ',
    customize: 'Customize', editlayout: 'Edit layout', shufpl: 'Shuffle list', mute: 'Mute', volup: 'Louder', voldown: 'Quieter',
    fwd10: '+10 s', back10: '−10 s' };
  function shLoad(){
    var c = { screen: 'wheel', wheel: {}, tab: 'bubble' }, s = null;
    Object.keys(SH_WHEEL_DEF).forEach(function(k){ c.wheel[k] = SH_WHEEL_DEF[k]; });
    try { s = JSON.parse(localStorage.getItem(SH_KEY)); } catch(e){}
    if (s && typeof s === 'object'){
      if (s.screen === 'wheel' || s.screen === 'off') c.screen = s.screen;
      if (s.wheel) Object.keys(c.wheel).forEach(function(k){ if (typeof s.wheel[k] === 'string') c.wheel[k] = s.wheel[k]; });
      if (typeof s.tab === 'string') c.tab = s.tab;
      return c;
    }
    // From the old areas: the tab bar keeps its choice; a side's own command goes on the wheel; "Hold to edit the
    // layout" switched off takes Edit layout off it; both sides on Nothing means the screens' hold stays off.
    var o = null, lay = true;
    try { o = JSON.parse(localStorage.getItem('ppHoldMap') || 'null'); lay = localStorage.getItem('ppHoldLayout') !== '0'; } catch(e){}
    if (!lay) c.wheel.n = 'none';
    if (o){
      if (typeof o.tab === 'string') c.tab = o.tab;
      if (o.left && o.left !== 'editlayout' && o.left !== 'none') c.wheel.nw = o.left;
      if (o.right && o.right !== 'editlayout' && o.right !== 'none') c.wheel.ne = o.right;
      if (o.left === 'none' && o.right === 'none') c.screen = 'off';
    }
    return c;
  }
  var SH = shLoad();
  function shSave(){ try { localStorage.setItem(SH_KEY, JSON.stringify(SH)); } catch(e){ if (typeof ppCaught === 'function') ppCaught(e); } }
  window.__ppHoldTab = function(){ return SH.tab; };   // player-layout.js: only 'bubble' lets the Beat Bubble take the hold
  // Can be put on the wheel / the tab bar (shChoosable), and can run right now (shUsable: Edit layout follows its switch).
  function shChoosable(a){ return a === 'editlayout' || !!(ACTIONS[a] && ACTIONS[a].run && a !== 'page' && !ACTIONS[a].games); }
  function shUsable(a){ return shChoosable(a) && (a !== 'editlayout' || window.PPHoldWheel.allowed('layout')); }
  function shRun(a){ if (a === 'editlayout') startEdit(currentZoneOnScreen()); else runAction(a); }
  // The Beat Bubble answers a tab bar hold itself when nothing is loaded (player-layout.js).
  function bubbleTakesTab(){ return SH.tab === 'bubble' && window.PPHoldWheel.allowed('bubble') && !body.classList.contains('pl-has-track') && !!(window.ppBB && window.ppBB.idleOpen && window.ppBB.idleOpen()); }
  // What a hold on the tab bar (onTab) or on a screen does right now: 'wheel', an action, or null for nothing.
  function shWhat(onTab){
    if (onTab){
      if (SH.tab === 'none' || bubbleTakesTab()) return null;
      if (SH.tab === 'wheel' || SH.tab === 'bubble') return 'wheel';
      return shUsable(SH.tab) ? SH.tab : null;
    }
    return SH.screen === 'wheel' ? 'wheel' : null;
  }
  function shWheel(x, y){
    var keys = window.PPHoldWheel.DIRS.map(function(d){ return SH.wheel[d.id] || 'none'; });
    var items = keys.map(function(k){
      if (k === 'none' || !shUsable(k)) return null;
      return { label: ACTIONS[k].label, short: SH_SHORT[k] || ACTIONS[k].label, icon: svg(ACTIONS[k].icon) };
    });
    return window.PPHoldWheel.open({ x: x, y: y, items: items, onPick: function(i){ shRun(keys[i]); } });
  }
  if (bar) bar.addEventListener('contextmenu', function(e){ if (shWhat(true)) e.preventDefault(); });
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
  // Hold an empty spot on a screen, or the tab bar: the hold wheel (see "Holding a screen or the tab bar" above).
  // Anything with a press of its own is left alone, and so are the player and video, which have their own hold.
  var SCREEN_HOLD_SKIP = 'button, a, input, select, textarea, label, summary, canvas, video, [contenteditable], [role="button"], [role="slider"], [tabindex], ' +
    '[draggable="true"], [data-act], [data-idx], [data-pw-act], [data-pw-hold], [data-pw-tap], .ph-card, .ph-row, .ph-trk, .pw-box, .settings-section summary, ' +
    // Library rows, group tiles and "New on this phone" bundles start selecting on a hold of their own
    '.track, .lib-group, .lib-group-head, .found-bundle, .found-item, ' +
    '#update-status, #pl-mini, #select-bar, #ph-select-bar, #bb-open, #pw-sheet, #pw-edbar, #ls-studio, #hold-wheel, .modal-overlay, .modal-open, [role="dialog"], [aria-modal="true"]';
  var scT = 0, scX = 0, scY = 0, scAte = 0, scWheel = null, scId = -1;
  function scCancel(){ clearTimeout(scT); scT = 0; }
  document.addEventListener('pointerdown', function(e){
    scCancel(); scAte = 0;
    if (editing || !e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
    var t = e.target, K = kit(); if (!t || !t.closest || !K || !K.on() || body.hasAttribute('data-pl-player') || body.classList.contains('select-mode')) return;
    var onTab = !!(bar && bar.contains(t));
    if (!onTab && t.closest(SCREEN_HOLD_SKIP)) return;
    var what = shWhat(onTab); if (!what) return;   // nothing set here (or the Beat Bubble takes it): leave the press alone
    scX = e.clientX; scY = e.clientY; scId = e.pointerId;
    scT = setTimeout(function(){
      scT = 0; if (editing || body.classList.contains('bb-open') || body.classList.contains('select-mode')) return;
      scAte = Date.now();
      if (what === 'wheel') scWheel = shWheel(scX, scY);
      else { window.PPHoldWheel.buzz(15); shRun(what); }
    }, PPTouch.HOLD_MS);
  }, true);
  document.addEventListener('pointermove', function(e){
    if (scWheel && scWheel.active() && e.pointerId === scId){ scWheel.move(e.clientX, e.clientY); return; }
    if (scT && PPTouch.moved(scX, scY, e.clientX, e.clientY)) scCancel();
  }, true);
  document.addEventListener('pointerup', function(e){
    scCancel();
    if (scWheel && e.pointerId === scId){ var w = scWheel; scWheel = null; if (w.active()){ scAte = Date.now(); w.end(e.clientX, e.clientY); } }
  }, true);
  document.addEventListener('pointercancel', function(e){
    scCancel();
    if (scWheel && e.pointerId === scId){ var w = scWheel; scWheel = null; if (w.active()) w.cancel(); }
  }, true);
  document.addEventListener('scroll', scCancel, true);
  // the release after a hold must not also tap what is under the finger (a tab, a card)
  window.addEventListener('click', function(e){
    if (e.target.closest && e.target.closest('#hold-wheel')) return;
    if (scAte && Date.now() - scAte < 1500){ scAte = 0; e.stopImmediatePropagation(); e.preventDefault(); }
  }, true);
  // Settings > Hold gestures
  (function(){
    var pane = document.getElementById('sidebar-pane-settings'); if (!pane || document.getElementById('hold-zones-section')) return;
    function options(cur, extra){
      var h = extra || '';
      h += '<option value="none">Nothing</option>';
      Object.keys(ACTIONS).filter(shChoosable).forEach(function(a){ h += '<option value="' + a + '">' + esc(ACTIONS[a].label) + '</option>'; });
      return h;
    }
    var sec = document.createElement('div'); sec.className = 'settings-section'; sec.id = 'hold-zones-section';
    var SWITCHES = [['layout', 'Edit layout', 'Edit this layout can open from a hold (the wheel). Off: only from Customize.'],
      ['select', 'Mass select', 'Holding a song, card or row starts selecting.'],
      ['bubble', 'Beat Bubble pop-up', 'Holding the mini player (or the tab bar with nothing loaded) opens the Beat Bubble.']];
    var html = '<div class="settings-section-label">Hold gestures</div>' +
      SWITCHES.map(function(w){
        return '<div class="settings-row" style="margin-top:10px;"><div class="settings-row-text"><div class="settings-row-title">' + w[1] + '</div><div class="settings-row-sub">' + w[2] + '</div></div>' +
          '<label class="settings-switch"><input type="checkbox" data-hold-switch="' + w[0] + '"><span class="settings-switch-track"><span class="settings-switch-thumb"></span></span></label></div>';
      }).join('') +
      '<div class="settings-section-label" style="margin-top:14px;">Hold an empty spot</div>' +
      '<div class="settings-row-sub" style="margin:2px 0 10px;">Hold an empty spot on any screen and a ring of six commands opens under your finger. Slide toward one and lift, or lift in place and tap one. Songs, cards and buttons keep their own holds. The player and videos have their own (Tap &amp; gesture controls).</div>' +
      '<div class="memc-mode-row" id="sh-mode-row"><button type="button" class="memc-mode-btn" data-sh-mode="wheel">Command wheel</button><button type="button" class="memc-mode-btn" data-sh-mode="off">Off</button></div>' +
      '<div id="sh-wheel-list"></div>' +
      '<div class="settings-section-label" style="margin-top:14px;">Tab bar</div>' +
      '<div class="gesture-map-row"><span class="gesture-map-label">Holding the tab bar<small>Beat Bubble / wheel: the Beat Bubble when nothing is loaded, the wheel above otherwise</small></span><select class="gesture-map-select" id="sh-tab"></select></div>' +
      '<button type="button" class="full-row" id="pp-hold-reset" style="margin-top:10px;">Reset hold gestures</button>';
    sec.innerHTML = html;
    var anchor = document.getElementById('storage-section');
    if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(sec, anchor); else pane.appendChild(sec);
    var list = sec.querySelector('#sh-wheel-list'), tabSel = sec.querySelector('#sh-tab');
    function paint(){
      sec.querySelectorAll('[data-sh-mode]').forEach(function(b){ b.classList.toggle('toggled', b.dataset.shMode === SH.screen); });
      list.hidden = SH.screen !== 'wheel';
      list.innerHTML = window.PPHoldWheel.DIRS.map(function(d){
        return '<div class="gesture-map-row"><span class="gesture-map-label"><i class="hold-dir" style="--deg:' + (d.deg + 90) + 'deg"></i>' + d.label + '</span>' +
          '<select class="gesture-map-select" data-sh-dir="' + d.id + '">' + options() + '</select></div>';
      }).join('');
      list.querySelectorAll('select[data-sh-dir]').forEach(function(s){ var v = SH.wheel[s.dataset.shDir]; s.value = shChoosable(v) ? v : 'none'; });
      sec.querySelectorAll('[data-hold-switch]').forEach(function(c){ c.checked = window.PPHoldWheel.allowed(c.dataset.holdSwitch); });
      tabSel.innerHTML = options(null, '<option value="bubble">Beat Bubble / wheel</option><option value="wheel">Command wheel</option>');
      tabSel.value = SH.tab === 'bubble' || SH.tab === 'wheel' || SH.tab === 'none' || shChoosable(SH.tab) ? SH.tab : 'bubble';
    }
    sec.addEventListener('click', function(e){
      var b = e.target.closest && e.target.closest('[data-sh-mode]'); if (!b) return;
      SH.screen = b.dataset.shMode; shSave(); paint();
    });
    sec.addEventListener('change', function(e){
      var s = e.target;
      if (s.dataset && s.dataset.holdSwitch){ window.PPHoldWheel.setAllowed(s.dataset.holdSwitch, s.checked); return; }
      if (s.dataset && s.dataset.shDir){ SH.wheel[s.dataset.shDir] = s.value; shSave(); }
      else if (s === tabSel){ SH.tab = s.value; shSave(); }
    });
    sec.querySelector('#pp-hold-reset').addEventListener('click', function(){
      try { localStorage.removeItem(SH_KEY); localStorage.removeItem('ppHoldMap'); localStorage.removeItem('ppHoldLayout'); } catch(e){}
      window.PPHoldWheel.resetAllowed();
      SH = shLoad(); shSave(); paint();
    });
    paint();
  })();
  document.addEventListener('contextmenu', function(e){ if (scT || scWheel || Date.now() - scAte < 700) e.preventDefault(); }, true);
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
  edBar.innerHTML = '<button type="button" data-ed="x" aria-label="Leave without the changes">' + svg('x') + '</button><div class="pw-ed-title"></div>' +
    '<button type="button" data-ed="area" aria-label="Where it shows" hidden>' + svg('sliders') + '</button>' +
    '<button type="button" data-ed="look" aria-label="Look" hidden>' + svg('palette') + '</button>' +
    '<button type="button" data-ed="undo" aria-label="Undo">' + svg('undo') + '</button><button type="button" class="pw-ed-add" data-ed="add" aria-label="Add">' + svg('plus') + '</button><button type="button" class="pw-ed-done" data-ed="done">Done</button>';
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
  var sheetTools = document.createElement('span'); sheetTools.className = 'pw-sh-tools'; sheet.querySelector('.pw-sheet-head').insertBefore(sheetTools, sheet.querySelector('.pw-sheet-x')); PPChoice.watch(sheetBody);
  function openSheet(title, html){ if (sheet.hidden || !editing) sheetMove.reset(); sheetTools.innerHTML = ''; sheet.classList.remove('pw-sheet-edit'); editSheet._id = ''; sheetTitle.textContent = title; sheetBody.innerHTML = html; sheet.hidden = false; sheetBody.scrollTop = 0; }
  function closeSheet(){ sheet.hidden = true; sheetBody.innerHTML = ''; sheetTools.innerHTML = ''; editSheet._id = ''; sheetFor = sheetTab = ''; seeEnd(); sheet.classList.remove('pw-sheet-left', 'pw-sheet-up'); sheetMove.reset(); if (window.PPCanvas && PPCanvas.room) PPCanvas.room(0); }
  // A sheet that leaves the screen it changes in view. In My player's editor the player makes room for it.
  function editSheet(id){ sheet.classList.add('pw-sheet-edit'); editSheet._id = id; if (window.PPCanvas && PPCanvas.room) PPCanvas.room(1); }
  sheet.addEventListener('click', function(e){ if (e.target === sheet || e.target.closest('.pw-sheet-x')) closeSheet(); });

  var ZNAMES = { home:'Home', player:'Above the controls', 'player-top':'Top of the player', video:'Over the video', playlists:'Top of Playlists', library:'Top of the Library',
    'lib-mid':'In the list', 'pls-mid':'Among your playlists', settings:'Settings', 'set-top':'Top of Settings', 'set-play':'After Playback', 'set-lib':'After Library & playlists',
    'set-look':'After Appearance', 'set-data':'After Backup & storage', 'set-fun':'After Progress & games', ring:'the ringing screen', 'pend-top':'Pendulum' };
  function zoneName(z){ return ZNAMES[z] || ((pageById(z.slice(5)) || {}).name || 'Page'); }
  function sessionName(ed){ return ed === 'player' ? 'the player' : ed === 'video' ? 'the video overlay' : ed === 'library' ? 'the Library' : ed === 'playlists' ? 'Playlists' : ed === 'settings' ? 'Settings' : ed === 'pendulum' ? 'Pendulum' : zoneName(ed); }
  function currentZoneOnScreen(){ var K = kit(); return rsOn() ? 'ring' : openPageId === POMO_ID ? 'pendulum' : openPageId ? 'page:' + openPageId : body.hasAttribute('data-pl-player') ? (body.classList.contains('pl-video') ? 'video' : 'player') : K && K.view() === 'playlists' ? 'playlists' : K && K.view() === 'library' ? 'library' : K && K.view() === 'settings' ? 'settings' : 'home'; }
  // The look of each screen (what the old layout studio set): presets and every part's choices, from the Look button.
  function lookOf(zone){ return { player:'aud', video:'vid', library:'lib', playlists:'pls', settings:'set' }[zone] || null; }
  window.__ppPwEdit = function(zone){ startEdit(zone || currentZoneOnScreen()); };   // the tutorial's "do it for me" on Hold an empty spot
  function startEdit(zone){
    var K = kit();
    if (editing === 'canvas') cvLeave();
    if (zone === 'player' && K && K.on() && typeof cvOn === 'function' && cvOn()){ cvEdit(); return; }   // My player has an editor of its own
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
    if (window.PPCustomize) window.PPCustomize.close();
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
    undoStack = []; edStart = JSON.stringify({ L: L, secs: secsNow() }); edArm = 0;
    editing = zone; body.classList.add('pw-editing');
    edBar.hidden = false;
    var ttl = edBar.querySelector('.pw-ed-title');
    if (zone.indexOf('page:') === 0){
      ttl.innerHTML = '<input type="text" maxlength="24" aria-label="Page name" value="' + esc(zoneName(zone)) + '">';
      var nm = ttl.firstChild, pid = zone.slice(5), tmr;
      nm.addEventListener('input', function(){ clearTimeout(tmr); tmr = setTimeout(function(){ var p = pageById(pid); if (p){ p.name = nm.value.trim() || 'Page'; save(); applyTabs(); } }, 250); });
    } else ttl.textContent = { home:'Home', library:'Library', playlists:'Playlists', settings:'Settings', player:'Player', video:'Video', ring:'Ringing screen', pendulum:'Pendulum' }[zone] || sessionName(zone);
    var ar = edBar.querySelector('[data-ed="area"]'); ar.hidden = zone !== 'video' && !pageOf(zone); ar.setAttribute('aria-label', zone === 'video' ? 'Where it shows' : 'This page');
    edBar.querySelector('[data-ed="look"]').hidden = zone !== 'home' && !(lookOf(zone) && window.PPStudio && window.PPStudio.lookSheet);
    refreshZone(); partsStart();
  }
  var edStart = '', edArm = 0;
  // ✕: leave the screen as it was before this visit to the editor. A second tap, when there is something to lose.
  function leaveEdit(){
    if (JSON.stringify({ L: L, secs: secsNow() }) === edStart){ stopEdit(true); return; }
    if (Date.now() - edArm > 4000){ edArm = Date.now(); toast('Tap ✕ again to leave without your changes.'); return; }
    undoStack = [edStart]; undo(); stopEdit(true); toast('Left as it was.');
  }
  function stopEdit(quiet){
    if (!editing) return;
    if (editing === 'canvas'){ cvStop(); return; }
    var wasRing = editing === 'ring';
    editing = null; edZone = null; body.classList.remove('pw-editing'); edBar.hidden = true; closeSheet(); partsStop();
    refreshAll(); if (wasRing) rsRender(); if (quiet !== true && JSON.stringify({ L: L, secs: secsNow() }) !== edStart) toast('Saved.');
    window.dispatchEvent(new Event('ppeditend'));   // Customize comes back, if it was opened from there
  }
  function refreshZone(){
    if (editing === 'canvas'){ cvRender(); return; }
    partsSoon();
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
    if (k === 'done') stopEdit(); else if (k === 'x') leaveEdit(); else if (k === 'area' && pageOf(editing)) pageSheet(); else if (k === 'undo'){ undo(); refreshZone(); } else if (k === 'add') addSheet(); else if (k === 'area') videoAreaSheet(); else if (k === 'look' && editing === 'home'){ stopEdit(); setTimeout(function(){ if (window.PPCustomize) window.PPCustomize.open('homelook'); }, 30); }
    else if (k === 'look' && lookOf(editing) && window.PPStudio){ closeSheet(); window.PPStudio.lookSheet(lookOf(editing)); }
  });
  // Taps on boxes while editing: pick it, and its options slide up. Capturing, so the app underneath never sees them.
  document.addEventListener('click', function(e){
    if (!editing) return;
    var t = e.target; if (!t.closest) return;
    var zoneEl = t.closest('.pw-zone-ed'); if (!zoneEl) return;
    e.preventDefault(); e.stopPropagation();
    edZone = zoneEl.dataset.zone;
    if (Date.now() - holdAte < 220) return;
    var ed = t.closest('[data-pw-edit]'), add = t.closest('[data-pw-add]');
    if (add){ pick(null); addSheet(); }
    else if (ed){ pickBox(ed.closest('.pw-box')); if (sheet.hidden || editSheet._id !== ed.dataset.pwEdit) pickedSheet(); }
    else { pick(null); closeSheet(); }
  }, true);
  // Long presses on cards would start selecting; nothing under the shields should react while editing.
  ['pointerdown','contextmenu'].forEach(function(ev){
    document.addEventListener(ev, function(e){ if (editing && e.target.closest && e.target.closest('.pw-shield, .pw-sub, .pw-part-ed')){ if (ev === 'contextmenu') e.preventDefault(); if (e.target.closest('.pw-shield')) e.stopPropagation(); } }, true);
  });

  // ---- moving things: hold anything a moment, then drag; what is picked (and not very tall) moves at once ----
  var drag = null, frDrag = null, mvT = 0, holdAt = null, holdAte = 0;
  function mvFind(t){
    if (!t.closest || t.closest('#pw-edbar, #pw-sheet, #ls-studio, #pw-part-layer, #pl-tabbar, .pp-sg-back, .modal-overlay.open, [data-pw-add]')) return null;
    var cur = selEl(); if (cur && cur.contains(t) && !cur.classList.contains('pw-sub')) return cur;
    var b = t.closest('.pw-box.pw-ed'); if (b) return b;
    return t.closest('.pw-zone') ? null : t.closest('.pw-sub') || t.closest('.pw-part-ed');
  }
  function mvOff(){ clearTimeout(mvT); mvT = 0; holdAt = null; }
  function moveStart(el, e){
    var d = subOfEl(el); if (d && (d.noMove || d.hidden(d.id(el)))) return;
    pick(el); holdAte = Date.now();
    if (el.classList.contains('pw-fbox')){ edZone = editing; frDrag = frStart(el.dataset.wid, 'move', e); if (frDrag) frDrag.raf = 0; }
    else if (d) subDragStart(el, e);
    else {
      var zEl = el.closest('.pw-zone'), part = el.classList.contains('pw-part-ed'), dz = part ? el.dataset.pwPzone : zEl.dataset.zone, sc = scrollerOf(el); edZone = dz;
      drag = { id: el.dataset.wid, box: el, zone: dz, x0: e.clientX, y0: e.clientY, target: null, after: false, scroller: sc, s0: sc.scrollTop, raf: 0, lastY: e.clientY, lastX: e.clientX };
      el.classList.add('pw-dragging');
    }
    if (drag || frDrag || subDrag) body.classList.add('pw-drag-on');
  }
  document.addEventListener('pointerdown', function(e){
    if (!editing || editing === 'canvas' || !e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
    var el = mvFind(e.target); if (!el) return; mvOff();
    var now = selEl() === el && body.classList.contains('pw-grab-now');
    holdAt = { el: el, x: e.clientX, y: e.clientY, id: e.pointerId, now: now, ev: { clientX: e.clientX, clientY: e.clientY } };
    if (!now) mvT = setTimeout(function(){ var h = holdAt; mvOff(); if (!h || !editing || !h.el.isConnected) return; try { if (navigator.vibrate) navigator.vibrate(12); } catch(err){} moveStart(h.el, h.ev); }, 330);
  }, true);
  document.addEventListener('pointermove', function(e){
    var h = holdAt; if (!h || e.pointerId !== h.id || Math.hypot(e.clientX - h.x, e.clientY - h.y) < 8) return;
    mvOff(); if (h.now) moveStart(h.el, h.ev);
  }, true);
  document.addEventListener('scroll', function(){ if (holdAt && !holdAt.now) mvOff(); }, true);
  // once something moves, the page must not scroll under the finger as well
  document.addEventListener('touchmove', function(e){ if ((drag || frDrag || subDrag || rsz) && e.cancelable) e.preventDefault(); }, { capture:true, passive:false });
  function frAuto(){ var g = frDrag; if (!g) return; var r = g.sc.getBoundingClientRect(), v = g.cy < r.top + 100 ? -10 : g.cy > r.bottom - 60 ? 10 : 0; g.raf = 0; if (!v) return; g.sc.scrollTop += v; frMove(g, g.cx, g.cy); g.raf = requestAnimationFrame(frAuto); }
  document.addEventListener('pointermove', function(e){ var g = frDrag; if (!g) return; g.cx = e.clientX; g.cy = e.clientY; frMove(g, g.cx, g.cy); if (!g.raf) g.raf = requestAnimationFrame(frAuto); }, true);
  function frDrop(){ mvOff(); var g = frDrag; if (!g) return; frDrag = null; holdAte = Date.now(); body.classList.remove('pw-drag-on'); frEnd(g); moveDone(); }
  document.addEventListener('pointerup', frDrop, true); document.addEventListener('pointercancel', frDrop, true);
  // the sheet that was open is for what was moved
  function moveDone(){ if (!sheet.hidden && sheet.classList.contains('pw-sheet-edit') && partSel) setTimeout(function(){ if (editing && partSel) pickedSheet(); }, 90); }
  document.addEventListener('pointermove', function(e){
    if (!drag) return;
    e.preventDefault();
    drag.lastY = e.clientY; drag.lastX = e.clientX;
    var put = function(){ drag.box.style.translate = (drag.lastX - drag.x0) + 'px ' + (drag.lastY - drag.y0 + drag.scroller.scrollTop - drag.s0) + 'px'; }; put();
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
      var v = drag.lastY < r.top + 110 ? -12 : drag.lastY > r.bottom - 70 ? 12 : 0;
      if (v){ sc.scrollTop += v; put(); }
      drag.raf = v ? requestAnimationFrame(autoscroll) : 0;
    });
  }, { capture:true, passive:false });
  function endDrag(){
    if (!drag) return;
    var d = drag; drag = null; holdAte = Date.now(); body.classList.remove('pw-drag-on');
    document.querySelectorAll('.pw-drop-before, .pw-drop-after').forEach(function(b){ b.classList.remove('pw-drop-before', 'pw-drop-after'); });
    d.box.classList.remove('pw-dragging'); d.box.style.translate = '';
    if (d.target && d.target !== d.id && find(d.id) >= 0 && find(d.target) >= 0){
      change(function(){
        var a = items(), from = find(d.id); var it = a.splice(from, 1)[0]; if (!it) return;
        var to = find(d.target); if (to < 0) to = a.length - 1;
        a.splice(d.after ? to + 1 : to, 0, it);
      });
    } else refreshZone();
    moveDone();
  }
  document.addEventListener('pointerup', endDrag, true);
  document.addEventListener('pointercancel', endDrag, true);

  // ---- add sheet ----
  function zoneKind(z){ return z === 'canvas' ? 'player' : z === 'ring' || z.indexOf('page:') === 0 || z === 'playlists' || z === 'library' || z === 'lib-mid' || z === 'pls-mid' || z === 'pend-top' || z.indexOf('set-') === 0 ? 'page' : z === 'player-top' ? 'player' : z; }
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
        setTimeout(function(){ var el = document.querySelector('.pw-box[data-wid="' + it.id + '"]'); if (el){ el.scrollIntoView({ block:'center' }); if ((T[type].fields || []).length) settingsSheet(it.id); else pickBox(el); } }, 120);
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
    if (type === 'color'){ var pal = window.PPChoice.colors, mine = v && pal.indexOf(v.toLowerCase()) < 0;
      return row('<div class="pw-dots"><button type="button" class="pw-dot-t' + (v ? '' : ' on') + '" data-clear="' + k + '">Theme</button>' + pal.map(function(p){ return '<button type="button" data-dot="' + p + '" style="--dot:' + p + '" aria-label="Color ' + p + '"' + (v && v.toLowerCase() === p ? ' class="on"' : '') + '></button>'; }).join('') +
        '<label aria-label="Any color"' + (mine ? ' class="on" style="--dot:' + esc(v) + '"' : '') + '><input type="color" data-k="' + k + '" value="' + esc(v || '#6ee7d0') + '"></label></div>'); }
    if (type === 'swatch'){ var P0 = { image:svg('image') }; return row('<div class="pw-seg pw-sws' + (f[4] ? ' pw-shapes' : '') + '" data-k="' + k + '">' + def.map(function(x){ var on = (o[k] || '') === x[0]; return '<button type="button" data-v="' + x[0] + '"' + (on ? ' class="on"' : '') + '><i style="' + (f[4] ? x[2] : 'background:' + (x[2] || 'none')) + '">' + (f[4] ? '' : P0[x[0]] || '') + '</i>' + esc(x[1]) + '</button>'; }).join('') + '</div>'); }
    if (type === 'steps'){ var at = Math.max(0, def.findIndex(function(x){ return x[0] === (o[k] == null ? '' : o[k]); })); return row('<div class="pw-range"><input type="range" data-ks="' + k + '" data-steps="' + esc(JSON.stringify(def)) + '" min="0" max="' + (def.length - 1) + '" step="1" value="' + at + '"><output>' + esc(def[at][1]) + '</output></div>'); }
    if (type === 'action') return row('<select data-k="' + k + '">' + Object.keys(ACTIONS).map(function(a){ return '<option value="' + a + '"' + ((v || def) === a ? ' selected' : '') + '>' + esc(ACTIONS[a].label) + '</option>'; }).join('') + '</select>');
    if (type === 'action0') return row('<select data-k="' + k + '"><option value="none"' + (!v || v === 'none' ? ' selected' : '') + '>None</option>' + Object.keys(ACTIONS).map(function(a){ return '<option value="' + a + '"' + (v === a ? ' selected' : '') + '>' + esc(ACTIONS[a].label) + '</option>'; }).join('') + '</select>');
    if (type === 'tapact') return row('<select data-k="' + k + '"><option value="">Nothing extra</option>' + Object.keys(ACTIONS).filter(function(a){ return !ACTIONS[a].games; }).map(function(a){ return '<option value="' + a + '"' + (v === a ? ' selected' : '') + '>' + esc(ACTIONS[a].label) + '</option>'; }).join('') + '</select>');
    if (type === 'minew') return MK.length ? row('<select data-k="' + k + '">' + MK.map(function(m, i){ return '<option value="' + m.id + '"' + ((v ? v === m.id : i === MK.length - 1) ? ' selected' : '') + '>' + esc(m.name) + '</option>'; }).join('') + '</select>') + '<p class="pw-note">Change how it looks in Customize > Widget maker.</p>' : row('<p class="pw-note">Make one first in Customize > Widget maker.</p>');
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
  var BX = [['card','Card','var(--bg-elev)'],['glass','Glass','linear-gradient(135deg, rgba(255,255,255,.34), rgba(255,255,255,.08))'],['accent','Accent','var(--accent)'],['tint','Cover tint','var(--art-c1, #7d5fd0)'],['color','Color',''],['gradient','Gradient',''],['image','Picture',''],['cover','Cover art','linear-gradient(135deg, #ffb056, #f0566e 55%, #7a4ad0)']];
  function moreHTML(name, h){ return h ? '<details class="pw-more"' + (sheetMore[name] ? ' open' : '') + ' data-more="' + name + '"><summary>' + name + '</summary>' + h + '</details>' : ''; }
  // What is behind a widget, its corners, outline, shadow and opacity: the same on every screen.
  function lookFields(it, c){
    var o = it.o, f = '', key = c && c.key, plate = !c || key !== 'cover';
    if (plate){
      f += fieldHTML(['bx', c && c.shape ? 'Made of' : 'Behind it', 'swatch', (c && c.shape ? [] : [['', 'Nothing', 'linear-gradient(to top right, transparent 48%, var(--text-dim) 49%, var(--text-dim) 51%, transparent 52%)']]).concat(BX.filter(function(x){ return c || x[0] !== 'tint'; }).map(function(x){
        return x[0] === 'color' ? [x[0], x[1], okCol(o.bxc) || '#6a8fd8'] : x[0] === 'gradient' ? [x[0], x[1], 'linear-gradient(135deg, ' + (okCol(o.bxc) || 'var(--accent)') + ', ' + (okCol(o.bxc2) || '#b58cff') + ')'] : x; }))], o);
      if (o.bx === 'color' || o.bx === 'gradient') f += fieldHTML(['bxc', o.bx === 'gradient' ? 'First color' : 'Its color', 'color', ''], o);
      if (o.bx === 'gradient') f += fieldHTML(['bxc2', 'Second color', 'color', ''], o);
      if (o.bx === 'image') f += fieldHTML(['bxi', 'Picture', 'image', ''], o);
      if (o.bx === 'cover') f += fieldHTML(['bxb', 'Blur', 'seg', [['0','None'],['','Soft'],['30','Strong']]], o);
      if (o.bx === 'cover' || o.bx === 'image') f += fieldHTML(['bxd', 'Darken it', 'range', [0, 80, 5, '%', 35]], o);
    }
    // corners only show on something with an edge
    if (c ? key === 'cover' ? !o.shape : o.bx || o.bd || o.sh : o.bx || o.bd || o.sh || o.rad != null) f += fieldHTML(['rad', 'Corners', 'steps', [['0','Square'],['s','Slight'],['m','Round']].concat(c && c.btn ? [['l','Rounder'],['xl','Very round'],['','Circle']] : [['','Normal'],['l','Rounder'],['xl','Very round']], c && !c.btn ? [['c','Pill']] : [])], o);
    f += fieldHTML(['op', 'Opacity', 'range', [c ? 10 : 15, 100, 5, '%', 100]], o);
    return f + moreHTML('Outline, shadow and effects', fieldHTML(['bd', 'Outline', 'seg', [['','None'],['thin','Thin'],['thick','Thick'],['dashed','Dashed'],['accent','Accent']]], o) + (o.bd && o.bd !== 'accent' ? fieldHTML(['bdc', 'Outline color', 'color', ''], o) : '') +
      fieldHTML(['sh', 'Shadow', 'seg', [['','None'],['soft','Soft'],['deep','Deep'],['glow','Glow']]], o) + (c ? fieldHTML(['bl', 'Blur', 'range', [0, 40, 1, 'px', 0]], o) : '') +
      (!c || !c.part || c.shape ? fieldHTML(['an', 'Animation', 'seg', [['','None'],['fade','Fade in'],['pop','Pop in'],['float','Float'],['pulse','Pulse'],['wiggle','Wiggle']]], o) : '')) + (!c || !c.part || c.shape || key === 'cover' ? moreHTML('Moves with the music', fieldHTML(['mo', 'How', 'seg', [['','No'],['pulse','Pulse'],['bounce','Bounce'],['glow','Glow'],['sway','Sway'],['flash','Flash']]], o) + (o.mo ? fieldHTML(['mos', 'Strength', 'steps', [['1','Little'],['','Normal'],['3','Strong']]], o) + fieldHTML(['mob', 'Follows', 'seg', [['','The beat'],['bass','The bass'],['voice','The voice']]], o) : '')) : '');
  }
  function textFields(o, c){
    return fieldHTML(['font', 'Font', 'font', ''], o) + fieldHTML(['tz', 'Text size', 'steps', [['xs','XS'],['s','S'],['','Normal'],['l','L'],['xl','XL'],['xxl','XXL']]], o) + (c ? '' : fieldHTML(['fg', 'Text color', 'color', ''], o)) +
      (c && c.part ? fieldHTML(['bold', 'Bold', 'toggle', false], o) : '') + fieldHTML(['caps', 'All capitals', 'toggle', false], o) + fieldHTML(['tsh', 'Text shadow', 'toggle', false], o);
  }
  // What every widget (box) can have, as tabs of its settings sheet: { look, size, text, when }.
  function commonFields(it, top){
    if (top && editing === 'canvas') return cvFields(it);
    var o = it.o;
    return { look:lookFields(it), size:(top && freeOn(editing) ? '' : fieldHTML(['minh', 'Height at least', 'range', [0, 400, 10, 'autopx', 0]], o)) + fieldHTML(['pad', 'Room inside', 'seg', [['0','None'],['s','Snug'],['','Normal'],['l','Roomy']]], o) +
        fieldHTML(['va', 'Line up', 'seg', [['top','Top'],['','Middle'],['bottom','Bottom']]], o) + fieldHTML(['tilt', 'Tilt', 'range', [-12, 12, 1, '°', 0]], o),
      text:textFields(o), when:(top ? fieldHTML(['when', 'Show it', 'seg', [['','Always'],['playing','Playing'],['idle','Not playing']]], o) : '') +
        fieldHTML(['tap', 'Tap it to', 'tapact', ''], o) + (o.tap === 'page' ? fieldHTML(['tpage', 'Page to open', 'page', ''], o) : '') + fieldHTML(['hold', 'Hold it to', 'tapact', ''], o) + (o.hold === 'page' ? fieldHTML(['hpage', 'Page to open', 'page', ''], o) : '') +
        '<p class="pw-note">Buttons and rows inside it keep doing what they do.</p>' };
  }
  var sheetTab = '', sheetFor = '', sheetMore = {};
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
    var canvas = editing === 'canvas';
    var widths = isBox && top && !canvas ? '<div class="pw-f"><label>Width</label><div class="pw-seg pw-wseg">' + W.map(function(w){ return '<button type="button" data-w="' + w + '"' + ((it.w || def.w) === w ? ' class="on"' : '') + '>' + W_LABEL[w] + '</button>'; }).join('') + '</div></div>' : '';
    var part = canvas && top && !!def.cv, tabs = isBox || canvas ? commonFields(it, top) : top ? { when:fieldHTML(['when', 'Show it', 'seg', [['','Always'],['playing','Playing'],['idle','Not playing']]], it.o) } : {};
    var own = (def.fields || []).filter(function(f){ return (part ? f[0] !== 'isz' : true) && (typeof f[4] === 'function' ? f[4](it.o) : !(f[2] === 'page' && it.o.action !== 'page')); }).map(function(f){ return fieldHTML(f, it.o); }).join('');
    if (it.type === 'stack') own += stackFields(it);
    if (def.builtin && !(def.fields || []).length && def.kind === 'block') own += '<p class="pw-note">A built-in part of the app. Move it, or remove it and put something else in its place.</p>';
    if (part) tabs.look = own + (tabs.look || ''); else tabs.own = own;
    var free = !canvas && top && freeOn(editing), boxEl = function(){ return document.querySelector('.pw-box[data-wid="' + id + '"]'); }, sk = !canvas && top ? { k:'w|' + id, sel:'.pw-box[data-wid="' + id + '"]' } : null;
    if (sk && !free){ var zh = szHTML(null, sk, isBox ? 'z' : ''); if (!isBox) tabs.look = zh.look; tabs.size = (tabs.size || '') + zh.size; }
    if (sk && free && !isBox) tabs.look = szHTML(null, sk).look;
    tabs.size = (free ? frPlaceHTML() : widths) + (tabs.size || '');
    var nextIt = top ? loc.arr[loc.i + 1] : null, canStack = top && isBox && !canvas && stackable(it.type) && nextIt && (nextIt.type === 'stack' || stackable(nextIt.type));
    if (!(canvas && top) && !free) tabs.size += '<div class="pw-sh-actions">' + '<button type="button" class="pw-mini" data-mv="-1">' + svg('up') + (loc.parent ? 'Earlier' : 'Move up') + '</button><button type="button" class="pw-mini" data-mv="1">' + svg('down') + (loc.parent ? 'Later' : 'Move down') + '</button>' +
        (canStack ? '<button type="button" class="pw-mini" data-stk="1">' + svg('layers') + 'Stack with the next one</button>' : '') +
        (it.type === 'stack' && !canvas && (it.kids || []).length ? '<button type="button" class="pw-mini" data-unstk="1">' + svg('layers') + 'Unstack</button>' : '') +
        (loc.parent && !canvas ? '<button type="button" class="pw-mini" data-out="1">' + svg('layers') + 'Take out of the stack</button>' : '') + '</div>';
    var TABS = [['own', 'Contents'], ['look', 'Look'], ['size', free ? 'Place' : 'Size'], ['text', 'Text'], ['when', 'When']].filter(function(t){ return tabs[t[0]]; });
    if (sheetFor !== id){ sheetFor = id; if (!canvas || !TABS.some(function(t){ return t[0] === sheetTab; })) sheetTab = TABS[0][0]; }
    if (!TABS.some(function(t){ return t[0] === sheetTab; })) sheetTab = TABS[0][0];
    openSheet((loc.parent ? 'Stack · ' : '') + (canvas && top ? cvName(it) : def.name),
      (loc.parent ? '<div class="pw-sh-actions pw-sh-top"><button type="button" class="pw-mini" data-back="1">' + svg('up') + 'Back to the stack</button></div>' : '') +
      tabsHTML(tabs, TABS));
    sheetFor = id;
    sheetTools.innerHTML = (def.builtin ? '' : '<button type="button" data-dup="1" aria-label="Duplicate">' + svg('copy') + '</button>') + (top && !(canvas && CV_KEEP[it.type]) ? '<button type="button" data-hide="1" aria-label="' + (it.hide ? 'Show' : 'Hide') + '"' + (it.hide ? ' class="off"' : '') + '>' + svg('eye') + '</button>' : '') +
      (canvas && top && CV_KEEP[it.type] ? '' : '<button type="button" data-rm="1" aria-label="Remove">' + svg('trash') + '</button>');
    editSheet(id);
    tabsWire();
    if (!canvas){ if (sk) szWire(boxEl, sk, function(){ keep(); }); var bx0 = document.querySelector('.pw-box[data-wid="' + (loc.parent ? loc.parent.id : id) + '"]'); if (bx0){ pickBox(bx0); seePicked(); } }
    if (free) sheetBody.querySelectorAll('[data-fr]').forEach(function(b){ b.addEventListener('click', function(){ frPlace(id, b.dataset.fr); }); });
    sheetBody.querySelectorAll('[data-more]').forEach(function(d){ d.addEventListener('toggle', function(){ sheetMore[d.dataset.more] = d.open; }); });
    if (canvas && top) cvWire(id);
    var again = function(){ settingsSheet(id); };
    var keep = function(){ var y = sheetBody.scrollTop; again(); sheetBody.scrollTop = y; };
    var set = function(k, v, rerender){
      remember(); if (v === '' || v == null) delete it.o[k]; else it.o[k] = v; if (part && k === 'fg'){ if (v) it.o.fgm = 'own'; else delete it.o.fgm; } if (k === 'fgm' && v !== 'own') delete it.o.fg; save(); refreshZone();
      if (rerender) keep();
    };
    var RERENDER = ['bx', 'action', 'tap', 'hold', 'bd', 'look', 'style'].concat(canvas ? ['fgm', 'shape', 'sh'] : ['sh']);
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
    sheetBody.querySelectorAll('[data-ks]').forEach(function(inp){ var st = JSON.parse(inp.dataset.steps), last = inp.value; inp.addEventListener('input', function(){ if (inp.value === last) return; last = inp.value; inp.nextElementSibling.textContent = st[last][1]; set(inp.dataset.ks, st[last][0]); }); });
    sheetBody.querySelectorAll('[data-fgm]').forEach(function(b){ b.addEventListener('click', function(){ set('fgm', b.dataset.fgm, true); }); });
    sheetBody.querySelectorAll('input[type=color][data-k]').forEach(function(inp){
      var tmr; inp.addEventListener('input', function(){ clearTimeout(tmr); tmr = setTimeout(function(){ set(inp.dataset.k, inp.value); }, 120); }); });
    sheetBody.querySelectorAll('select[data-k]').forEach(function(s2){ s2.addEventListener('change', function(){ set(s2.dataset.k, s2.value, RERENDER.concat(def.rerender || []).indexOf(s2.dataset.k) >= 0); }); });
    sheetBody.querySelectorAll('[data-clear]').forEach(function(b){ b.addEventListener('click', function(){ set(b.dataset.clear, '', true); }); });
    sheetBody.querySelectorAll('[data-pick]').forEach(function(b){
      var file = sheetBody.querySelector('input[data-file="' + b.dataset.pick + '"]');
      b.addEventListener('click', function(){ file.click(); });
      file.addEventListener('change', function(){ var fs = [].slice.call(file.files || []); file.value = ''; if (fs.length) editPicture(fs, { preset:'free', transparent:true, title:'Picture' }, function(url){ set(b.dataset.pick, url, true); }); });
    });
    var on = function(sel, fn){ var e = sheetBody.querySelector(sel) || sheetTools.querySelector(sel); if (e) e.addEventListener('click', fn); };
    sheetBody.querySelectorAll('[data-mv]').forEach(function(b){ b.addEventListener('click', function(){
      var l = locate(id); if (!l) return; var k = l.i + (+b.dataset.mv); if (k < 0 || k >= l.arr.length) return;
      change(function(){ var x = l.arr[l.i]; l.arr[l.i] = l.arr[k]; l.arr[k] = x; }); }); });
    on('[data-back]', function(){ settingsSheet(loc.parent.id); });
    on('[data-dup]', function(){ var l = locate(id); if (!l) return; if (canvas && !l.parent){ closeSheet(); cvDup([id]); return; } var c = clone(it); c.id = uid(); var zs = L.sizes && L.sizes['w|' + id]; if (zs) L.sizes['w|' + c.id] = Object.assign({}, zs, { sel:'.pw-box[data-wid="' + c.id + '"]' }); ['f', 'fs'].forEach(function(q){ if (c[q]) c[q].y += c[q].h + 14; }); if (c.kids) c.kids.forEach(function(k){ k.id = uid(); });
      change(function(){ l.arr.splice(l.i + 1, 0, c); }); applySizes(); settingsSheet(l.parent ? l.parent.id : c.id); });
    on('[data-hide]', function(){ if (!canvas){ change(function(){ if (it.hide) delete it.hide; else it.hide = true; }); keep(); return; } cvChange(function(){ var i = cvFind(id); if (i.hide) delete i.hide; else i.hide = true; }); keep(); });
    on('[data-rm]', function(){ var l = locate(id); if (!l) return; if (canvas && !l.parent){ closeSheet(); cvDel([id]); return; } change(function(){ l.arr.splice(l.i, 1); });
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
  function createAndEditPage(then){
    openSheet('New page', layPick(''));
    sheetBody.querySelectorAll('[data-lay]').forEach(function(b){ b.addEventListener('click', function(){
      remember(); var p = newPage(); if (b.dataset.lay === 'free') p.free = true; addPageTab(p.id); save(); applyTabs(); closeSheet(); startEdit('page:' + p.id); if (typeof then === 'function') then(); }); });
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
    sheetBody.querySelector('[data-pgnew]').addEventListener('click', function(){ createAndEditPage(); });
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

  // ======================= layouts as files =======================
  function exportLayout(){
    var blob = new Blob([JSON.stringify({ kind:'press-play-layout', v:1, layout:L }, null, 1)], { type:'application/json' });
    if (window.ppSaveBlob) window.ppSaveBlob(blob, 'press-play-layout.json');
  }
  // A layout from a file: only known widgets, their known parts and safe pictures
  function cleanLayout(d){
      var x = Object.assign(blank(), d);
      var cleanO = function(o){ o = o && typeof o === 'object' ? o : {}; ['img', 'bxi'].forEach(function(k){ if (o[k] && !okImg(o[k])) delete o[k]; }); return o; };
      Object.keys(x.zones).forEach(function(z){ x.zones[z] = (Array.isArray(x.zones[z]) ? x.zones[z] : []).filter(function(it){ return it && T[it.type] && !T[it.type].hidden; }).map(function(it){
        var out = { id: String(it.id || uid()), type: it.type, w: W.indexOf(it.w) >= 0 ? it.w : undefined, o: cleanO(it.o) };
        ['f', 'fs'].forEach(function(q){ var fr = frClean(it[q]); if (fr) out[q] = fr; }); if (it.hide) out.hide = true;
        if (it.type === 'stack') out.kids = (Array.isArray(it.kids) ? it.kids : []).filter(function(k){ return k && stackable(k.type); }).map(function(k){ return { id: String(k.id || uid()), type: k.type, o: cleanO(k.o) }; });
        return out; }); });
      return x;
  }
  function importLayout(file, after){
    var r = new FileReader();
    r.onload = function(){
      try {
        var d = JSON.parse(r.result); if (!d || d.kind !== 'press-play-layout' || !d.layout || d.layout.v !== 1) throw new Error('not a layout');
        var x = cleanLayout(d.layout);
        remember(); L = x; save(); closePage(); refreshAll(); if (after) after(); toast('Layout loaded.');
      } catch(e){ toast('That file is not a Press Play layout.'); }
    };
    r.readAsText(file);
  }

  // ---------- start ----------
  window.PPWidgets = {
    has: function(z){ return !!L.zones[z]; },
    homeWidgets: function(){ return !!L.zones.home || newHome(); },   // Home is drawn from widgets (saved or the default)
    sig: function(){ return sigN + ':' + (editing || ''); },
    renderHome: renderHome,
    renderZone: function(z){ startTick(); setTimeout(liveUpdate, 0); return renderZone(z, null); },
    onData: onData,
    edit: startEdit,
    stopEdit: function(){ if (editing) stopEdit(); },
    editTabs: tabsSheet,
    tabsReset: function(){ remember(); L.tabs = null; delete L.tabsOff; save(); applyTabs(); },
    // ---- for Customize (pp-customize.js) ----
    newPage: createAndEditPage,
    pages: function(){ return L.pages.map(function(p){ return { id:p.id, name:p.name, tab:pageOnTabs(p.id), free:!!p.free, n:(L.zones['page:' + p.id] || []).length }; }); },
    renamePage: function(id, v){ var p = pageById(id); if (p){ p.name = String(v).trim().slice(0, 24) || 'Page'; save(); applyTabs(); } },
    pageTab: function(id){ remember(); if (pageOnTabs(id)) L.tabs = tabList().filter(function(t){ return !(t.type === 'page' && t.page === id); }); else addPageTab(id); save(); applyTabs(); },
    pageFree: function(id, on){ pageFreeSet(id, on); },
    deletePage: deletePage,
    arrangeSheet: function(g){ arrangeSheet(g); },
    songSize: function(v){ if (v) setSongSize(v); return songSize(); },
    header: function(k){ if (k) toggleHide(k); return HEADER_BITS.map(function(x){ return { key:x[0], name:x[1], sub:x[2], on:(L.hide || []).indexOf(x[0]) < 0 }; }); },
    own: function(){ return [['player', 'Widgets on the player'], ['video', 'Widgets on the video'], ['home', 'Home'], ['library', 'Library'], ['playlists', 'Playlists'], ['pendulum', 'Pendulum'], ['settings', 'Settings']].map(function(z){ return { zone:z[0], name:z[1] }; }); },
    resetZone: function(z){ if (z === 'home'){ window.PPHomeLooks.use('std'); return; } remember(); zonesOf(z).concat(z).forEach(function(k){ delete L.zones[k]; }); save(); refreshAll(); },
    resetAll: function(){ remember(); L = blank(); save(); closePage(); applyTabs(); refreshAll(); toast('Layouts are back to the default.'); },
    exportFile: exportLayout, importFile: importLayout, cleanLayout: cleanLayout,
    // The tabs for Customize > Tab bar: those on the bar in their order, then what can be added. Settings always stays.
    tabs: function(){
      var on = tabList().filter(function(t){ return !(PEND_OFF && t.type === 'page' && t.page === POMO_ID); }), has = function(f){ return on.some(f); };
      var row = function(t, key, isOn){ var i = tabInfo(t); return { key:key, on:isOn, lock:t.type === 'view' && t.view === 'settings', label:i.label, svg:t.type === 'view' && !t.icon ? (origLabels[t.view] || {}).svg || svg(ACTIONS[t.view].icon) : svg(i.icon) }; };
      var off = BUILTIN_TABS.map(function(v){ return { id:v, type:'view', view:v }; }).concat(PEND_OFF ? [] : [{ type:'page', page:POMO_ID }], [{ type:'games' }], L.pages.map(function(p){ return { type:'page', page:p.id }; }))
        .filter(function(t){ return !has(function(x){ return x.type === t.type && x.view === t.view && x.page === t.page; }); });
      return on.map(function(t){ return row(t, 'on:' + t.id, true); }).concat(off.map(function(t){ var k = t.type + ':' + (t.view || t.page || ''), was = (L.tabsOff || {})[k]; return row(was || t, k, false); }));
    },
    tabToggle: function(key){
      remember(); L.tabs = L.tabs || tabsDefault(); L.tabsOff = L.tabsOff || {};
      var k = function(t){ return t.type + ':' + (t.view || t.page || ''); };
      if (key.indexOf('on:') === 0){
        var i = L.tabs.findIndex(function(t){ return t.id === key.slice(3); }); if (i < 0 || (L.tabs[i].type === 'view' && L.tabs[i].view === 'settings')) return;
        var t = L.tabs.splice(i, 1)[0]; if (t.type !== 'action' && t.type !== 'player') L.tabsOff[k(t)] = t;   // its own name and icon come back with it
      } else {
        var p = key.split(':'), n = L.tabsOff[key] || (p[0] === 'view' ? { id:p[1], type:'view', view:p[1] } : p[0] === 'page' ? { id:uid(), type:'page', page:key.slice(5) } : { id:uid(), type:p[0] });
        delete L.tabsOff[key]; L.tabs.splice(Math.max(0, L.tabs.length - 1), 0, n);
      }
      save(); applyTabs();
    },
    tabMove: function(key, to){
      remember(); L.tabs = L.tabs || tabsDefault(); var i = L.tabs.findIndex(function(t){ return 'on:' + t.id === key; }); if (i < 0) return;
      var t = L.tabs.splice(i, 1)[0]; L.tabs.splice(Math.max(0, Math.min(L.tabs.length, to)), 0, t); save(); applyTabs();
    },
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
  // The Customize button lives in the player's \u2630 menu, which Home and Settings don't show. This row in
  // Settings > Appearance is a way in from anywhere (Settings has one of its own in its list too).
  function settingsEntry(){
    var pane = document.getElementById('sidebar-pane-settings');
    if (!pane || document.getElementById('pw-customize-section')) return;
    var sec = document.createElement('div'); sec.className = 'settings-section'; sec.id = 'pw-customize-section';
    sec.innerHTML = '<div class="settings-row"><div class="settings-row-text"><div class="settings-row-title">Customize</div>' +
      '<div class="settings-row-sub">Every screen, the mini player, tab bar, song rows, colors, fonts and backgrounds.</div></div>' +
      '<button type="button" class="settings-toggle-btn" data-cz-open="1">Open</button></div>';
    pane.appendChild(sec);
  }
  function boot(){ if (window.__ppAlarmPage) return;   // the alarm page (www/alarm.html) draws only the ringing screen
    settingsEntry(); applyTabs(); renderPlayer(); renderLibrary(); renderMids(); renderSettingsZones(); setTimeout(renderSettingsZones, 1600); if (kit()) kit().renderHome(true, true); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
  // Back button leaves a page or edit mode first.
  window.addEventListener('keydown', function(e){ if (e.key === 'Escape'){ if (!sheet.hidden) closeSheet(); else if (editing) stopEdit(); } });
})();
