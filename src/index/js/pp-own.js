// What Customize > On every screen can change: the mini player (ppMiniV1), the tab bar (ppTabBarV1) and song rows (ppRowsV1).
// Each is saved under its own key and does nothing at all until it is used. Styles: pp-own.css. The pages: pp-customize.js.
(function(){
  'use strict';
  var body = document.body, $ = function(id){ return document.getElementById(id); };
  function load(k){ try { var o = JSON.parse(localStorage.getItem(k) || 'null'); return o && typeof o === 'object' && !Array.isArray(o) ? o : null; } catch(e){ return null; } }
  function store(k, o){ try { if (o) localStorage.setItem(k, JSON.stringify(o)); else localStorage.removeItem(k); } catch(e){ if (window.ppToast) window.ppToast('Could not save: storage is full.'); } }
  function one(v, list, d){ return list.indexOf(v) >= 0 ? v : d; }
  function num(v, a, b, d){ v = +v; return isFinite(v) ? Math.max(a, Math.min(b, v)) : d; }
  function api(){ return window.__ppApi; }
  function attr(n, v){ if (v) body.setAttribute(n, v); else body.removeAttribute(n); }
  function svg(d, fill){ return '<svg viewBox="0 0 24 24" ' + (fill ? 'fill="currentColor"' : 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"') + ' aria-hidden="true">' + d + '</svg>'; }
  var HEART = '<path d="M12 20s-7.500-4.600-9.200-9.200C1.700 7.600 3.700 5 6.700 5c2.200 0 3.900 1.200 5.300 3.200C13.400 6.200 15.100 5 17.300 5c3 0 5 2.600 3.900 5.800C19.500 15.400 12 20 12 20z"/>';
  var IC = { heart:HEART, queue:'<path d="M4 6h16M4 12h16M4 18h16"/>', sleep:'<path d="M20 14.500A8.500 8.500 0 019.500 4 8.500 8.500 0 1020 14.500z"/>' };

  // ---------- the mini player ----------
  var MK = 'ppMiniV1', SHAPES = ['card', 'line', 'big', 'bubble', 'free'], mini = $('pl-mini'), M = null, freeCss = document.createElement('style');
  // A design of your own: places are a share of the bar (so it fits any phone), sizes are pixels.
  var FREE0 = { h:88, items:{ art:{ x:9, y:46, s:56 }, text:{ x:20, y:38, w:42, s:14 }, prev:{ x:69, y:38, s:36 }, play:{ x:81, y:38, s:44 }, next:{ x:93, y:38, s:36 }, heart:{ x:69, y:76, s:28 }, queue:{ x:81, y:76, s:28 }, sleep:{ x:93, y:76, s:28 }, prog:{ x:3, y:93, w:94, s:4 } } };
  var SIZES = { art:[24, 120], text:[10, 24], prog:[2, 14] };
  function cleanMini(o){
    if (!o) return null;
    var out = { shape:one(o.shape, SHAPES, 'card'), more:(Array.isArray(o.more) ? o.more : []).filter(function(k, i, a){ return IC[k] && a.indexOf(k) === i; }), fx:num(o.fx, 0, 1, 1), fy:num(o.fy, 0, 1, .82) };
    if (o.free && typeof o.free === 'object'){
      var it = o.free.items || {}, items = {};
      Object.keys(FREE0.items).forEach(function(k){ var a = it[k] || {}, d = FREE0.items[k], z = SIZES[k] || [24, 72];
        items[k] = { x:num(a.x, 0, 100, d.x), y:num(a.y, 0, 100, d.y), s:num(a.s, z[0], z[1], d.s) }; if (d.w) items[k].w = num(a.w, 10, 100, d.w); });
      out.free = { h:num(o.free.h, 44, 180, FREE0.h), items:items };
    }
    return out;
  }
  // The rules for a design, for the real bar and for the picture of it in Customize (sel).
  function freeRules(f, sel){
    var c = sel + '{height:' + f.h + 'px!important;padding:0!important;display:block!important}';
    Object.keys(f.items).forEach(function(k){ var i = f.items[k], r = 'position:absolute!important;margin:0!important;top:' + i.y + '%!important;left:' + i.x + '%!important;right:auto!important;bottom:auto!important;';
      if (k === 'text') r += 'width:' + i.w + '%!important;translate:0 -50%!important;font-size:' + i.s + 'px;';
      else if (k === 'prog') r += 'width:' + i.w + '%!important;height:' + i.s + 'px!important;translate:0 -50%!important;border-radius:99px;overflow:hidden;';
      else r += 'width:' + i.s + 'px!important;height:' + i.s + 'px!important;translate:-50% -50%!important;--i:' + Math.round(i.s * .58) + 'px;';
      c += sel + ' [data-m="' + k + '"]{' + r + '}'; });
    return c + sel + ' [data-m="text"] > :first-child{font-size:1em!important}' + sel + ' [data-m="text"] > :last-child{font-size:.84em!important}';
  }
  function applyMini(){
    var sh = M && M.shape !== 'card' ? M.shape : '';
    var was = body.dataset.mini || ''; attr('data-mini', sh); if (was !== sh && window.PPThumbs) window.PPThumbs.forget('#pl-mini-art');
    if (!!window.__ppMiniOwn !== !!sh){ window.__ppMiniOwn = !!sh; if (window.PPTheme) window.PPTheme.restyle(); }   // the theme's Compact and Floating are for the normal shape
    if (sh === 'bubble'){ body.style.setProperty('--mb-x', M.fx); body.style.setProperty('--mb-y', M.fy); }
    freeCss.textContent = sh === 'free' ? 'body[data-mini="free"].pl-has-track:not(.pl-info-face){--pl-mini:' + (M.free.h + 6) + 'px}' + freeRules(M.free, 'body.player-layout[data-mini="free"].pl-has-track:not(.pl-info-face):not([data-pl-player]) #pl-mini') : '';
    if (!mini) return;
    ['heart', 'queue', 'sleep'].forEach(function(k){
      var b = $('pl-mini-' + k), want = !!M && M.more.indexOf(k) >= 0;
      if (!want){ if (b) b.remove(); return; }
      if (b) return;
      b = document.createElement('button'); b.type = 'button'; b.id = 'pl-mini-' + k; b.dataset.m = k; b.innerHTML = svg(IC[k]);
      b.setAttribute('aria-label', { heart:'Like this song', queue:'Up next', sleep:'Sleep timer' }[k]);
      b.addEventListener('click', function(e){ e.stopPropagation();
        if (k === 'queue'){ if (window.ppOpenQueue) window.ppOpenQueue({ from:mini }); }
        else if (k === 'sleep'){ if (window.PPWidgets) window.PPWidgets.run('sleep'); }
        else { var A = api(), i = A ? A.currentIndex() : -1; if (i >= 0) like(i); } });
      mini.insertBefore(b, $('pl-mini-prog'));
    });
    hearts();
  }
  if (mini){
    document.head.appendChild(freeCss);
    mini.addEventListener('dragstart', function(e){ e.preventDefault(); });   // the cover is a picture: without this the browser drags that instead of the bubble
    [['art', 'art'], ['text', 'text'], ['prev', 'prev'], ['play', 'play'], ['next', 'next'], ['prog', 'prog']].forEach(function(x){ var e = $('pl-mini-' + x[0]); if (e) e.dataset.m = x[1]; });
  }
  function setMini(o){ M = cleanMini(o); if (M && M.shape === 'free' && !M.free) M.free = JSON.parse(JSON.stringify(FREE0)); store(MK, M); applyMini(); }
  // The bubble: dragged anywhere, and it stays there. player-layout.js reads the finger and calls these.
  window.__ppMiniBubble = {
    on: function(){ return !!M && M.shape === 'bubble' && body.classList.contains('pl-has-track') && !body.classList.contains('pl-info-face'); },
    drop: function(dx, dy){
      var r = mini.getBoundingClientRect(), cs = getComputedStyle(body), l = parseFloat(getComputedStyle(mini).left), t = parseFloat(getComputedStyle(mini).top);
      // where 0 and 1 are: read from the page itself, so notches and a moved tab bar are counted in
      body.style.setProperty('--mb-x', 0); body.style.setProperty('--mb-y', 0); var a = getComputedStyle(mini), x0 = parseFloat(a.left), y0 = parseFloat(a.top);
      body.style.setProperty('--mb-x', 1); body.style.setProperty('--mb-y', 1); a = getComputedStyle(mini); var x1 = parseFloat(a.left), y1 = parseFloat(a.top);
      M.fx = num((l + dx - x0) / Math.max(1, x1 - x0), 0, 1, 1); M.fy = num((t + dy - y0) / Math.max(1, y1 - y0), 0, 1, 1);
      store(MK, M); applyMini();
    }
  };

  // ---------- the tab bar ----------
  var TK = 'ppTabBarV1', bar = $('pl-tabbar'), B = null, grip = null, peekT = 0;
  function cleanTabs(o){ return o ? { place:one(o.place, ['bottom', 'float', 'side', 'top', 'hidden'], 'bottom'), label:one(o.label, ['both', 'icon', 'name'], 'both') } : null; }
  // Before this page was used, the look comes from the theme's own Tab bar choice (Normal, Icons only, Words only, Floating).
  function tabsNow(){ if (B) return { place:B.place, label:B.label };
    var t = window.PPTheme && window.PPTheme.get ? window.PPTheme.get() : null, s = (t && t.s && t.s.tabbar) || ''; return { place:s === 'float' ? 'float' : 'bottom', label:s === 'icons' ? 'icon' : s === 'labels' ? 'name' : 'both' }; }
  function peek(on){ clearTimeout(peekT); body.classList.toggle('tb-peek', on); if (on) peekT = setTimeout(function(){ peek(false); }, 5000); }
  function applyTabsLook(){
    window.__ppTabBarOwn = !!B;   // pp-theme.js leaves the tab bar alone from here on
    attr('data-tb', B && B.place !== 'bottom' ? B.place : ''); attr('data-tbl', B && B.label !== 'both' ? B.label : '');
    // Hidden: a small grip stays at the bottom edge. A tap or a pull up brings the bar for a moment, so no screen is out of reach.
    if (B && B.place === 'hidden' && !grip){
      grip = document.createElement('button'); grip.type = 'button'; grip.id = 'tb-grip'; grip.setAttribute('aria-label', 'Show the tab bar'); grip.innerHTML = '<i></i>'; body.appendChild(grip);
      grip.addEventListener('click', function(){ peek(!body.classList.contains('tb-peek')); });
      var y0 = null; grip.addEventListener('pointerdown', function(e){ y0 = e.clientY; try { grip.setPointerCapture(e.pointerId); } catch(err){} });
      grip.addEventListener('pointermove', function(e){ if (y0 != null && y0 - e.clientY > 12){ y0 = null; peek(true); } });
    }
    if (!B || B.place !== 'hidden') peek(false);
    if (window.PPTheme) window.PPTheme.restyle();
    requestAnimationFrame(function(){ window.dispatchEvent(new Event('resize')); });
  }
  if (bar) bar.addEventListener('click', function(e){ if (body.classList.contains('tb-peek') && e.target.closest('button')) setTimeout(function(){ peek(false); }, 250); });
  document.addEventListener('pointerdown', function(e){ if (body.classList.contains('tb-peek') && !e.target.closest('#pl-tabbar, #tb-grip')) peek(false); }, true);
  function setTabs(o){ B = cleanTabs(o); store(TK, B); applyTabsLook(); }

  // ---------- song rows ----------
  // The cover, the text under the title, numbers and buttons are the Library's own choices (pp-layout-studio.js). Added here:
  // which side the cover is on, the length, a heart and the mood, in the Library and in an open playlist.
  var RK = 'ppRowsV1', R = null;
  function cleanRows(o){ return o ? { cover:one(o.cover, ['left', 'right'], 'left'), hide:o.hide === true, artist:one(o.artist, ['', 'under', 'off'], ''), len:one(o.len, ['', 'right', 'under', 'off'], ''), heart:one(o.heart, ['off', 'right', 'left'], 'off'), mood:one(o.mood, ['off', 'under'], 'off') } : null; }
  function time(s){ if (!isFinite(s) || !s) return ''; s = Math.round(s); var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), r = ('0' + s % 60).slice(-2); return h ? h + ':' + ('0' + m).slice(-2) + ':' + r : m + ':' + r; }
  function esc(v){ return String(v == null ? '' : v).replace(/[&<>"']/g, function(c){ return { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]; }); }
  function moodOf(t){ try { return window.__ppTagMood ? window.__ppTagMood(t.dbId) : ''; } catch(e){ return ''; } }
  function heartHTML(t, i){ var on = liked(t); return '<span class="rx-heart' + (on ? ' on' : '') + '" role="button" data-rx-like="' + i + '" aria-label="' + (on ? 'Unlike' : 'Like') + '" aria-pressed="' + on + '">' + svg(HEART) + '</span>'; }
  function underText(t, len){ return [len ? time(t.duration) : '', R.mood === 'under' ? moodOf(t) : ''].filter(Boolean).map(esc).join(' \u00b7 '); }
  // A Library row, just built (18-helpers-marquee-drag-reorder.js).
  function dress(row, t, i){
    if (!R) return;
    var info = row.querySelector('.track-info'), u = underText(t, R.len === 'under'); if (!info) return;
    if (u){ var d = document.createElement('div'); d.className = 'rx-under'; d.innerHTML = u; info.appendChild(d); }
    var len = R.len === 'right' && row.classList.contains('detailed') ? '<span class="rx-len">' + time(t.duration) + '</span>' : '', r = len + (R.heart === 'right' ? heartHTML(t, i) : '');
    if (r){ var s = document.createElement('span'); s.className = 'rx-r'; s.innerHTML = r; row.insertBefore(s, row.querySelector('.track-detailed-actions')); }
    if (R.heart === 'left') row.insertAdjacentHTML('afterbegin', heartHTML(t, i));
  }
  // An open playlist's row (player-layout.js): what goes under the title, before the row and before its length.
  function trk(t, i){
    if (!R) return { under:'', left:'', right:'' };
    var u = [R.artist === 'under' && t.artist && t.artist !== 'Unknown artist' ? esc(t.artist) : '', underText(t, R.len === 'under')].filter(Boolean).join(' \u00b7 ');
    return { under:u ? '<small class="rx-sub">' + u + '</small>' : '', left:R.heart === 'left' ? heartHTML(t, i) : '', right:R.heart === 'right' ? heartHTML(t, i) : '' };
  }
  function applyRows(redraw){
    attr('data-rx', R ? '1' : ''); attr('data-rx-cover', R && R.cover === 'right' ? 'right' : ''); attr('data-rx-len', R ? R.len : ''); attr('data-rx-hide', R && R.hide ? '1' : ''); 
    if (redraw && api() && api().redrawList) api().redrawList();
    var K = window.__ppHomeKit; if (redraw && K && K.renderHome) K.renderHome(true);
  }
  function setRows(o){ R = cleanRows(o); store(RK, R); applyRows(true); }

  // ---------- liked songs: a playlist called Liked songs, made with the first heart ----------
  function liked(t){ var A = api(); return !!(t && A && A.liked && A.liked(t)); }
  function hearts(){
    var A = api(), b = $('pl-mini-heart'); if (!A) return;
    var t = A.tracks(), c = t[A.currentIndex()], set = function(e, on){ if (e.classList.contains('on') !== on) e.classList.toggle('on', on); e.setAttribute('aria-pressed', on); };
    if (b) set(b, liked(c));
    if (R && R.heart !== 'off') document.querySelectorAll('.rx-heart').forEach(function(e){ set(e, liked(t[+e.dataset.rxLike])); });
  }
  function like(i){
    var A = api(); if (!A || !A.like) return; var on = A.like(i); hearts();
    if (window.ppToast) window.ppToast(on ? 'Added to Liked songs' : 'Removed from Liked songs');
  }
  document.addEventListener('click', function(e){
    var h = e.target.closest && e.target.closest('[data-rx-like]'); if (!h || body.classList.contains('pw-editing')) return;
    if (body.classList.contains('select-mode') || body.classList.contains('ph-selecting')) return;
    e.stopPropagation(); e.preventDefault(); like(+h.dataset.rxLike);
  }, true);

  window.PPRows = { get:function(){ return R ? Object.assign({}, R) : cleanRows({}); }, set:setRows, used:function(){ return !!R; }, dress:dress, trk:trk, mood:moodOf };
  window.PPMini = { get:function(){ return M ? JSON.parse(JSON.stringify(M)) : cleanMini({}); }, set:setMini, rules:freeRules, start:FREE0, sizes:SIZES, sync:hearts, icon:function(k){ return svg(IC[k]); } };
  window.PPTabBar = { get:tabsNow, set:setTabs };
  M = cleanMini(load(MK)); B = cleanTabs(load(TK)); R = cleanRows(load(RK));
  if (M && M.shape === 'free' && !M.free) M.free = JSON.parse(JSON.stringify(FREE0));
  applyMini(); if (B) applyTabsLook(); if (R) applyRows(true);
})();
