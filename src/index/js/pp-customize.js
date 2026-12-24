// Customize: one place to change the whole app (window.PPCustomize). The front page has a picture of every screen; a tap on
// one opens the editor on the real screen (pp-widgets-layout.js), and Done there comes back here. The parts that are on every
// screen have pages of their own (saved by pp-own.js). Settings sections that belong here are borrowed: moved in while their
// page is open and put back after, so Settings, its search and Customize always show the very same controls.
(function(){
  'use strict';
  if (window.__ppAlarmPage) return;
  var body = document.body, el = null, main = null, stack = [], back2 = false, homes = [], q = '';
  var W = function(){ return window.PPWidgets; }, S = function(){ return window.PPStudio; }, K = function(){ return window.__ppHomeKit; }, A = function(){ return window.__ppApi; };
  function esc(v){ return String(v == null ? '' : v).replace(/[&<>"']/g, function(c){ return { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]; }); }
  function toast(m){ if (window.ppToast) window.ppToast(m); }
  var IC = {
    back:'<path d="M15 5l-7 7 7 7"/>', find:'<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>', go:'<path d="M9 6l6 6-6 6"/>', plus:'<path d="M12 5v14M5 12h14"/>', x:'<path d="M6 6l12 12M18 6L6 18"/>', lock:'<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/>',
    style:'<path d="M12 3a9 9 0 100 18c1 0 1.500-.7 1.500-1.500 0-.9-.8-1.200-.8-2 0-.8.6-1.500 1.500-1.500H17a4 4 0 004-4c0-5-4-9-9-9z"/><circle cx="7.500" cy="11" r="1"/><circle cx="10.500" cy="7" r="1"/><circle cx="15.500" cy="8" r="1"/>',
    hand:'<path d="M8 13V5.500a1.500 1.500 0 013 0V12m0-1.500v-6a1.500 1.500 0 013 0V12m0-5.500a1.500 1.500 0 013 0V15a6 6 0 01-6 6h-1a6 6 0 01-5-2.700l-2.600-4a1.500 1.500 0 012.400-1.800L8 15"/>',
    grid:'<rect x="3" y="3" width="7.500" height="7.500" rx="2"/><rect x="13.500" y="3" width="7.500" height="7.500" rx="2"/><rect x="3" y="13.500" width="7.500" height="7.500" rx="2"/><rect x="13.500" y="13.500" width="7.500" height="7.500" rx="2"/>',
    pen:'<path d="M12 20h9M16.500 3.500a2.100 2.100 0 013 3L7 19l-4 1 1-4z"/>', drag:'<path d="M5 8h14M5 12h14M5 16h14"/>', heart:'<path d="M12 20s-7.500-4.600-9.200-9.200C1.700 7.600 3.700 5 6.700 5c2.200 0 3.900 1.200 5.300 3.200C13.400 6.200 15.100 5 17.300 5c3 0 5 2.600 3.900 5.800C19.500 15.400 12 20 12 20z"/>',
    queue:'<path d="M4 6h16M4 12h16M4 18h16"/>', sleep:'<path d="M20 14.500A8.500 8.500 0 019.500 4 8.500 8.500 0 1020 14.500z"/>', music:'<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>'
  };
  var FI = { play:'<path d="M8 5v14l11-7z"/>', prev:'<path d="M6 6h2v12H6zm3.500 6l8.500 6V6z"/>', next:'<path d="M16 6h2v12h-2zM6 6l8.500 6L6 18z"/>' };
  function svg(k){ return FI[k] ? '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' + FI[k] + '</svg>' : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + IC[k] + '</svg>'; }

  // ---------- pictures: [x, y, w, h, round, accent] on a 72 x 68 field ----------
  function pic(b){ return '<svg class="cz-pic" viewBox="0 0 72 68" aria-hidden="true">' + b.map(function(r){ return r[0] === 'ring' ? '<circle class="r" cx="36" cy="34" r="14"/>' : '<rect' + (r[5] ? ' class="a"' : '') + ' x="' + r[0] + '" y="' + r[1] + '" width="' + r[2] + '" height="' + r[3] + '" rx="' + (r[4] || 1.6) + '"/>'; }).join('') + '</svg>'; }
  var list4 = [8, 21, 34, 47].map(function(y){ return [[8, y, 10, 10, 3], [22, y + 3.500, 42, 3.500]]; }).reduce(function(a, b){ return a.concat(b); }, []);
  var P = {
    player:[[23.500, 10, 25, 25, 12.500, 1], [19, 41, 34, 3.500], [14, 49, 44, 3.500], [23, 57, 6, 6, 3], [33, 57, 6, 6, 3, 1], [43, 57, 6, 6, 3]],
    home:[[8, 8, 26, 4], [8, 17, 26, 14, 3], [38, 17, 26, 14, 3], [8, 36, 20, 3.500], [8, 44, 16, 14, 3], [28, 44, 16, 14, 3], [48, 44, 16, 14, 3]],
    library:list4, playlists:[[8, 12, 26, 21, 3], [38, 12, 26, 21, 3], [8, 38, 26, 21, 3], [38, 38, 26, 21, 3]], pendulum:[['ring']],
    video:[[8, 14, 56, 32, 3], [8, 52, 34, 3.500, 1.600, 1], [44, 52, 20, 3.500]], settings:[10, 24, 38, 52].map(function(y, i){ return [[8, y + 1, 34, 3.500], [52, y, 12, 6.500, 3.200, i !== 2]]; }).reduce(function(a, b){ return a.concat(b); }, []),
    loading:[24, 30, 36, 42].map(function(x, i){ var h = [14, 26, 18, 10][i]; return [x, 34 - h / 2, 4, h, 2, 1]; }), page:[[8, 9, 56, 15, 3], [8, 29, 26, 30, 3], [38, 29, 26, 13, 3], [38, 46, 26, 13, 3]],
    mini:[[8, 41, 56, 18, 5], [12, 45, 10, 10, 3, 1], [26, 48.500, 22, 3], [54, 47, 6, 6, 3, 1]], tabs:[[8, 46, 56, 1, 0], [8, 53, 6, 6, 3, 1], [24.500, 53, 6, 6, 3], [41, 53, 6, 6, 3], [58, 53, 6, 6, 3]],
    rows:[[8, 11, 10, 10, 3], [22, 14.500, 42, 3.500], [8, 27, 10, 10, 3, 1], [22, 30.500, 42, 3.500, 1.600, 1], [8, 43, 10, 10, 3], [22, 46.500, 42, 3.500]],
    covers:[[8, 9, 23, 23, 3], [41, 9, 23, 23, 11.500, 1], [8, 38, 23, 23, 8], [41, 38, 23, 23, 0.500]], headers:[[8, 9, 32, 5, 2, 1], [50, 7, 14, 9, 4.500], [8, 24, 56, 9, 3], [8, 37, 56, 9, 3], [8, 50, 56, 9, 3]],
    bubble:[[16, 8, 40, 52, 8], [24, 15, 24, 22, 4, 1], [24, 42, 24, 3], [28, 50, 4, 4, 2], [34, 50, 4, 4, 2], [40, 50, 4, 4, 2]],
    queue:[[8, 8, 56, 13, 4, 1], [8, 27, 8, 8, 2], [21, 29.500, 43, 3], [8, 40, 8, 8, 2], [21, 42.500, 43, 3], [8, 53, 8, 8, 2], [21, 55.500, 43, 3]], menu:[[8, 8, 20, 52, 3], [32, 8, 32, 52, 4, 0], [37, 15, 22, 3, 1.500, 1], [37, 25, 22, 3], [37, 35, 22, 3], [37, 45, 22, 3]],
    pop:[[8, 8, 56, 12, 3], [8, 27, 56, 33, 6, 1]], msg:[[8, 8, 56, 26, 3], [16, 44, 40, 11, 5.500, 1]],
    big:[[8, 9, 20, 20, 4, 1], [33, 17, 31, 3.500], [8, 36, 20, 20, 4, 1], [33, 44, 31, 3.500]], tiles:[[8, 12, 26, 21, 3], [38, 12, 26, 21, 3], [8, 38, 26, 21, 3], [38, 38, 26, 21, 3]]
  };

  // ---------- small building blocks ----------
  function tile(act, p, name, sub){ return '<button type="button" class="cz-tile" data-cz="' + esc(act) + '"><span class="cz-box">' + (p === '+' ? '<span class="cz-plus">' + svg('plus') + '</span>' : pic(P[p])) + '</span><b>' + esc(name) + '</b>' + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</button>'; }
  function row(act, name, sub, right){ return '<button type="button" class="cz-row" data-cz="' + esc(act) + '"><span><b>' + esc(name) + '</b>' + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</span>' + (right || svg('go')) + '</button>'; }
  function sw(act, on, name){ return '<label class="settings-switch"><input type="checkbox" data-czs="' + esc(act) + '"' + (on ? ' checked' : '') + ' aria-label="' + esc(name) + '"><span class="settings-switch-track"><span class="settings-switch-thumb"></span></span></label>'; }
  function seg(act, opts, v){ return '<div class="cz-seg">' + opts.map(function(o){ return '<button type="button" data-cz="' + act + ':' + o[0] + '" aria-pressed="' + (o[0] === v) + '"' + (o[0] === v ? ' class="on"' : '') + '>' + esc(o[1]) + '</button>'; }).join('') + '</div>'; }
  function h4(t){ return '<h4>' + esc(t) + '</h4>'; }
  function lite(){ return body.classList.contains('pp-lite'); }
  function modern(){ return body.classList.contains('player-layout'); }
  function look(){ var s = S(); if (!s) return ''; var m = s.val('aud', 'mode') || 'classic', d = ((window.PPLayouts || {}).list || []).find(function(x){ return x.id === m; }); return d ? d.name : 'Disc'; }

  // ---------- borrowing a Settings section ----------
  function borrow(find, to){
    var s = typeof find === 'string' ? document.getElementById(find) : find; if (!s || !to || el.contains(s)) return;
    homes.push([s, s.parentNode, s.nextSibling]); to.appendChild(s);
  }
  function giveBack(){
    if (!homes.length) return;
    homes.splice(0).reverse().forEach(function(h){ if (!h[1]) return; h[1].insertBefore(h[0], h[2] && h[2].parentNode === h[1] ? h[2] : null); });
    if (window.__ppSettings) window.__ppSettings.run();
  }
  function retro(){ var t = document.getElementById('player-layout-toggle'); return t && t.closest('.settings-section'); }

  // ---------- pages ----------
  var PAGES = {
    home: { title:'Customize', html:function(){
      var w = W(), h = '';
      if (!modern()) h += '<p class="cz-p">Retro layout is on. Turn it off to change screens, the mini player and the tab bar.</p><div data-slot="retro"></div>';
      else {
        h += h4('Screens') + '<div class="cz-grid">' + tile('go:player', 'player', 'Player', look()) + tile('edit:home', 'home', 'Home') + tile('edit:library', 'library', 'Library') + tile('edit:playlists', 'playlists', 'Playlists') +
          (lite() ? '' : tile('edit:pendulum', 'pendulum', 'Pendulum')) + tile('edit:video', 'video', 'Video') + tile('edit:settings', 'settings', 'Settings') + tile('loading', 'loading', 'Loading') +
          (w ? w.pages() : []).map(function(p){ return tile('go:page/' + p.id, 'page', p.name); }).join('') + tile('newpage', '+', 'Add a page') + '</div>' +
          h4('On every screen') + '<div class="cz-grid">' + tile('go:mini', 'mini', 'Mini player') + tile('go:tabs', 'tabs', 'Tab bar') + tile('go:rows', 'rows', 'Song rows') + tile('go:covers', 'covers', 'Covers') + tile('go:headers', 'headers', 'Headers') + tile('bubble', 'bubble', 'Beat Bubble') + tile('go:sf/queue', 'queue', 'Queue') + tile('go:sf/menu', 'menu', 'Player menu') + tile('go:sf/pop', 'pop', 'Pop-ups') + tile('go:sf/msg', 'msg', 'Messages') + '</div>';
      }
      return h + '<div class="cz-quick">' + [['go:style', 'style', 'Style'], ['set:gest', 'hand', 'Gestures'], ['set:feat', 'grid', 'Features']].map(function(x){ return '<button type="button" data-cz="' + x[0] + '">' + svg(x[1]) + '<b>' + x[2] + '</b></button>'; }).join('') + '</div>' +
        (window.PPButtons ? h4('Make your own') + '<div class="cz-list">' + row('go:buttons', 'Your buttons', 'One tap that does several things') + (modern() ? row('go:maker', 'Widget maker', 'Your own words, pictures and live info') : '') + row('go:looks', 'Looks', 'Colors and more for a song, album, artist or playlist') + row('go:motion', 'Motion', 'Things that move with the music') + '</div><div style="height:14px"></div>' : '') +
        '<div class="cz-list">' + (window.PPSetups ? PPSetups.rows() : '') + (window.PPPod ? row('pod', 'PressPod', 'A small screen and a scroll wheel') : '') + row('go:files', 'Files and resets', 'Save your layout, open one, or put things back') + '</div>';
    }, after:function(m){ var r = m.querySelector('[data-slot="retro"]'); if (r) borrow(retro(), r); } },

    player: { title:'Player', html:function(){
      var mine = S() && S().val('aud', 'mode') === 'mine', G = [['rows', 'Rows'], ['transport', 'Main buttons'], ['tools', 'Tools row'], ['seek', 'Times and volume'], ['video', 'Video buttons']];
      return '<div class="cz-duo"><button type="button" class="cz-big" data-cz="edit:player">' + svg('pen') + '<b>Change it on the player</b></button></div><div class="cz-slot" data-slot="a"></div>' +
        h4('Order, and what shows') + '<div class="cz-list">' + (mine ? G.slice(4) : G).map(function(g){ return row('arr:' + g[0], g[1]); }).join('') + '</div><div class="cz-slot" data-slot="b"></div>';
    }, after:function(m){ borrow('player-layouts-section', m.querySelector('[data-slot="a"]')); borrow(retro(), m.querySelector('[data-slot="b"]')); } },

    homelook: { title:'Home', html:function(){ return '<div class="cz-slot" data-slot="a"></div>'; }, after:function(m){ borrow('home-layouts-section', m.querySelector('[data-slot="a"]')); } },
    covers: { title:'Covers', html:function(){ return '<div class="cz-slot" data-slot="a"></div>'; }, after:function(m){ borrow('thumbs-section', m.querySelector('[data-slot="a"]')); } },
    headers: { title:'Headers', html:function(){
      return '<div class="cz-list">' + W().header().map(function(x){ return '<div class="cz-row"><span><b>' + esc(x.name) + '</b><small>' + esc(x.sub) + '</small></span>' + sw('hdr:' + x.key, x.on, x.name) + '</div>'; }).join('') + '</div><div class="cz-slot" data-slot="a"></div>';
    }, after:function(m){ borrow('tab-headers-section', m.querySelector('[data-slot="a"]')); } },

    style: { title:'Style', html:function(){ return '<div class="cz-style"></div>'; }, after:function(m){
      // the theme and background controls live here for good: their window is gone, their elements are the same
      var box = m.querySelector('.cz-style'), b = document.getElementById('customize-modal-body'), r = document.getElementById('customize-reset-btn');
      if (b) borrow(b, box); if (r) borrow(r, box); if (window.__ppBgControls) window.__ppBgControls();
    } },

    page: { title:function(id){ var p = W().pages().find(function(x){ return x.id === id; }); return p ? p.name : 'Page'; }, html:function(id){
      var p = W().pages().find(function(x){ return x.id === id; }); if (!p) return '<p class="cz-p">That page no longer exists.</p>';
      return '<div class="cz-duo"><button type="button" class="cz-big" data-cz="edit:page:' + esc(id) + '">' + svg('pen') + '<b>Change it on the screen</b></button></div>' +
        '<div class="cz-list"><label class="cz-row"><span><b>Name</b></span><input type="text" class="cz-in" maxlength="24" data-czn="' + esc(id) + '" value="' + esc(p.name) + '"></label>' +
        '<div class="cz-row"><span><b>On the tab bar</b></span>' + sw('ptab:' + id, p.tab, 'On the tab bar') + '</div><div class="cz-row"><span><b>Put things anywhere</b><small>Off: they line up in rows</small></span>' + sw('pfree:' + id, p.free, 'Put things anywhere') + '</div>' + row('openpage:' + id, 'Open it') + '</div>' +
        '<button type="button" class="cz-del" data-cz="delpage:' + esc(id) + '">Delete this page</button>';
    } },

    files: { title:'Files and resets', html:function(){
      var own = W().own();
      return '<div class="cz-list">' + row('export', 'Save your layout to a file', 'Screens, pages, tabs and widgets') + row('import', 'Open a layout file', 'Replaces what you have now') + '</div><input type="file" accept="application/json,.json" hidden data-czf>' +
        h4('Put back to normal') + '<div class="cz-list">' + own.map(function(z){ return row('rz:' + z.zone, z.name, '', '<i class="cz-reset">Reset</i>'); }).join('') +
        row('rzmini', 'Mini player', '', '<i class="cz-reset">Reset</i>') + row('rztabs', 'Tab bar', '', '<i class="cz-reset">Reset</i>') + row('rzrows', 'Song rows', '', '<i class="cz-reset">Reset</i>') + row('rzall', 'Every layout', 'All screens, pages and tabs', '<i class="cz-reset">Reset</i>') + '</div>';
    } },

    // ---------- mini player ----------
    mini: { title:'Mini player', html:function(){
      var m = PPMini.get(), c = '<span class="cz-mart">' + art() + '</span>', t = '<span class="cz-mtx"><b>' + esc(now().t) + '</b><small>' + esc(now().a) + '</small></span>';
      var shape = function(id, inner, cls){ return '<button type="button" class="cz-ms ' + cls + (m.shape === id ? ' on' : '') + '" data-cz="ms:' + id + '" aria-pressed="' + (m.shape === id) + '" aria-label="' + { card:'Card', line:'Slim line', big:'Big card', bubble:'Bubble', free:'Your own design' }[id] + '">' + inner + '</button>'; };
      var h = h4('Shape') + '<div class="cz-shapes">' + shape('card', c + t + svg('prev') + svg('play') + svg('next'), 'card') + shape('line', svg('play') + '<span class="cz-mtx"><b>' + esc(now().t) + '</b></span><span class="cz-mbar"><i></i></span>', 'line') +
        shape('big', c + '<span class="cz-mtx"><b>' + esc(now().t) + '</b><small>' + esc(now().a) + '</small><span class="cz-mbar"><i></i></span></span>' + svg('play'), 'big') + shape('bubble', c + '<span class="cz-bt">A bubble you can drag anywhere</span>', 'bub') + '</div>';
      if (m.shape !== 'bubble'){
        var arr = W().arrange.list('mini') || [], on = function(k){ var x = arr.find(function(y){ return y.key === 'pl-mini-' + k; }); return x ? x.shown : true; };
        h += h4('Buttons') + '<div class="cz-btns">' + [['prev', 'Previous'], ['play', 'Play'], ['next', 'Next'], ['heart', 'Like'], ['queue', 'Up next'], ['sleep', 'Sleep timer']].map(function(b){
          var ex = ['heart', 'queue', 'sleep'].indexOf(b[0]) >= 0, v = b[0] === 'play' ? true : ex ? m.more.indexOf(b[0]) >= 0 : on(b[0]);
          return '<button type="button" data-cz="mb:' + b[0] + '" aria-pressed="' + v + '" aria-label="' + b[1] + '"' + (v ? ' class="on"' : '') + '>' + svg(b[0]) + '</button>'; }).join('') + '</div>';
        if (m.shape !== 'free') h += '<div class="cz-list" style="margin-top:14px">' + row('arr:mini', 'Order, cover and progress line') + '</div>';
      }
      if (m.shape === 'free') h += h4('Your design') + '<p class="cz-p">Drag the parts. Tap one to change its size. They catch on each other when they line up.</p><div class="cz-mfree-w"><div class="cz-mfree"></div></div><div class="cz-mctl"></div>';
      else h += '<button type="button" class="cz-dash" data-cz="ms:free">' + svg('pen') + 'Design it freely</button>';
      return h;
    }, after:function(m){ if (m.querySelector('.cz-mfree')) freeDraw(m); } },

    // ---------- tab bar ----------
    tabs: { title:'Tab bar', html:function(){
      var b = PPTabBar.get(), t = W().tabs(), on = t.filter(function(x){ return x.on; }), bx = { bottom:'<i style="left:2px;right:2px;bottom:2px;height:14%"></i>', float:'<i style="left:14%;right:14%;bottom:12%;height:13%;border-radius:99px"></i>', side:'<i style="left:2px;top:2px;bottom:2px;width:22%"></i>', top:'<i style="left:2px;right:2px;top:2px;height:14%"></i>', hidden:'' };
      return '<div class="cz-places">' + [['bottom', 'Bottom'], ['float', 'Floating'], ['side', 'Side'], ['top', 'Top'], ['hidden', 'Hidden']].map(function(p){ return '<button type="button" data-cz="tp:' + p[0] + '" aria-pressed="' + (b.place === p[0]) + '"' + (b.place === p[0] ? ' class="on"' : '') + '><span>' + bx[p[0]] + '</span>' + p[1] + '</button>'; }).join('') + '</div>' +
        '<div class="cz-tpv ' + b.place + ' ' + b.label + '"><div>' + on.slice(0, 5).map(function(x, i){ return '<span' + (i ? '' : ' class="on"') + '>' + x.svg + '<em>' + esc(x.label) + '</em></span>'; }).join('') + '</div></div>' +
        (b.place === 'hidden' ? '<p class="cz-p">Swipe between screens, or tap the small grip at the bottom edge to bring the bar up.</p>' : '') +
        seg('tl', [['both', 'Icon and name'], ['icon', 'Icon only'], ['name', 'Name only']], b.label) +
        h4('Tabs') + '<div class="cz-list cz-tabs">' + t.map(function(x){ return '<div class="cz-row' + (x.on ? '' : ' off') + '" data-tk="' + esc(x.key) + '">' + (x.on ? '<span class="cz-grip" aria-label="Drag to move">' + svg('drag') + '</span>' : '') + '<span class="cz-ti">' + x.svg + '</span><span><b>' + esc(x.label) + '</b></span>' + (x.lock ? '<span class="cz-lock" title="Settings always stays">' + svg('lock') + '</span>' : sw('tab:' + x.key, x.on, x.label)) + '</div>'; }).join('') + '</div>' +
        '<div class="cz-list" style="margin-top:12px">' + row('tabsheet', 'Names, icons and more tabs') + '</div>';
    }, after:tabDrag },

    // ---------- the queue, the player's menu, pop-ups, messages (pp-surfaces.js) ----------
    sf: { title:function(t){ return PPSurfaces.defs[t].name; }, html:function(t){
      var F = PPSurfaces, d = F.defs[t], shows = d.opts.filter(function(o){ return o[2] === 'show'; }), act = 'sf:' + t + '/', B = {
        '':t === 'menu' ? 'right:2px;top:2px;bottom:2px;width:62%' : t === 'queue' ? 'left:2px;right:2px;top:12%;bottom:2px;border-radius:7px 7px 3px 3px' : t === 'msg' ? 'left:22%;right:22%;bottom:12%;height:9%;border-radius:9px' : 'left:2px;right:2px;bottom:2px;height:52%;border-radius:7px 7px 3px 3px',
        half:'left:2px;right:2px;bottom:2px;height:56%;border-radius:7px 7px 3px 3px', card:'inset:13% 10%;border-radius:7px', full:'inset:2px', side:'right:2px;top:2px;bottom:2px;width:66%', left:'left:2px;top:2px;bottom:2px;width:62%', bottom:'left:2px;right:2px;bottom:2px;height:64%;border-radius:7px 7px 3px 3px',
        middle:t === 'msg' ? 'left:22%;right:22%;top:45%;height:9%;border-radius:9px' : 'left:8%;right:8%;top:24%;height:52%;border-radius:7px', top:t === 'msg' ? 'left:22%;right:22%;top:9%;height:9%;border-radius:9px' : 'left:2px;right:2px;top:2px;height:52%;border-radius:3px 3px 7px 7px' };
      var h = d.opts.map(function(o){ var v = F.get(t, o[0]);
        if (o[2] === 'place') return h4(o[1]) + '<div class="cz-places">' + o[3].map(function(p){ return '<button type="button" data-cz="' + act + o[0] + '=' + p[0] + '" aria-pressed="' + (v === p[0]) + '"' + (v === p[0] ? ' class="on"' : '') + '><span><i style="' + B[p[0]] + '"></i></span>' + p[1] + '</button>'; }).join('') + '</div>';
        if (o[2] === 'seg') return h4(o[1]) + '<div class="cz-seg">' + o[3].map(function(p){ return '<button type="button" data-cz="' + act + o[0] + '=' + p[0] + '" aria-pressed="' + (v === p[0]) + '"' + (v === p[0] ? ' class="on"' : '') + '>' + p[1] + '</button>'; }).join('') + '</div>';
        if (o[2] === 'range') return '<label class="cz-rg"><span>' + o[1] + '</span><input type="range" data-czf2="' + t + '/' + o[0] + '" min="' + o[3][0] + '" max="' + o[3][1] + '" value="' + v + '"><output>' + v + o[3][3] + '</output></label>';
        return ''; }).join('');
      if (shows.length) h += h4('What it shows') + '<div class="cz-list">' + shows.map(function(o){ return '<div class="cz-row"><span><b>' + o[1] + '</b></span>' + sw('sf:' + t + '/' + o[0], F.get(t, o[0]) !== 'off', o[1]) + '</div>'; }).join('') + '</div>';
      if (t === 'menu') h += h4('In the menu') + '<div class="cz-list cz-tabs">' + F.items().map(function(x){ return '<div class="cz-row' + (x.shown ? '' : ' off') + '" data-tk="' + x.id + '"><span class="cz-grip" aria-label="Drag to move">' + svg('drag') + '</span><span class="cz-ti">' + x.svg + '</span><span><b>' + esc(x.name) + '</b></span>' + (x.lock ? '<span class="cz-lock" title="Customize always stays">' + svg('lock') + '</span>' : sw('mi:' + x.id, x.shown, x.name)) + '</div>'; }).join('') + '</div>';
      return (t === 'menu' ? '' : '<div class="cz-duo"><button type="button" class="cz-big" data-cz="sftry:' + t + '">' + svg('play') + '<b>See it</b></button></div>') + h + '<button type="button" class="cz-del cz-back" data-cz="sfreset:' + t + '">Back to normal</button>';
    }, after:function(m, t){ if (t === 'menu') tabDrag(m, function(id, to){ PPSurfaces.moveItem(id, to); }); } },

    // ---------- song rows ----------
    rows: { title:'Song rows', html:function(){
      var s = S(), r = PPRows.get(), v = function(k){ return s.val('lib', k); }, T = tracksFor(), view = v('view'), th = v('thumb'), dt = A() && A().detailedMode ? A().detailedMode() : true;
      var cover = dt && th !== 'off', sub = v('sub'), len = r.len || (dt ? 'off' : 'right'), pre = view === 'grid2' || view === 'grid3' ? 'tiles' : view === 'compact' ? 'compact' : th === 'l' ? 'big' : '';
      var cv = function(t, i){ return '<span class="cz-rc ' + th + '">' + (t.art ? '<img src="' + esc(t.art) + '" alt="">' : svg('music')) + '</span>'; }, under = function(t){ return [sub !== 'off' ? t.a : '', len === 'under' ? t.d : '', r.mood === 'under' ? t.m : ''].filter(Boolean).join(' \u00b7 '); }, hrt = '<span class="cz-rh">' + svg('heart') + '</span>';
      var one = function(n, name, isOn, place, off){ return '<div class="cz-row' + (isOn ? '' : ' off') + '"><span><b>' + name + '</b>' + (place || '') + '</span>' + sw('rw:' + n, isOn, name) + '</div>'; };
      var pos = function(n, opts, cur){ return opts.length > 1 ? '<select class="cz-pos" data-czp="' + n + '" aria-label="Where">' + opts.map(function(o){ return '<option value="' + o[0] + '"' + (o[0] === cur ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>' : '<small>' + opts[0][1] + '</small>'; };
      return '<div class="cz-rpv ' + (pre === 'tiles' ? 'tiles' : pre) + (r.cover === 'right' ? ' cr' : '') + '">' + T.map(function(t, i){ return '<div>' + (r.heart === 'left' ? hrt : '') + (cover ? cv(t, i) : '') + '<span class="cz-rt"><b>' + esc(t.t) + '</b>' + (under(t) ? '<small>' + esc(under(t)) + '</small>' : '') + '</span>' + (len === 'right' ? '<em>' + t.d + '</em>' : '') + (r.heart === 'right' ? hrt : '') + '</div>'; }).join('') + '</div>' +
        h4('Start from') + '<div class="cz-grid">' + [['big', 'big', 'Big cover'], ['compact', 'library', 'Compact'], ['tiles', 'tiles', 'Tiles']].map(function(x){ return tile('rp:' + x[0], x[1], x[2]).replace('class="cz-tile"', 'class="cz-tile' + (pre === x[0] ? ' on' : '') + '" aria-pressed="' + (pre === x[0]) + '"'); }).join('') + '</div>' +
        h4('On the row') + '<div class="cz-list">' +
          one('cover', 'Cover', cover, pos('cover', [['left', 'Left'], ['right', 'Right']], r.cover)) + one('artist', 'Artist', sub !== 'off', pos('artist', [['under', 'Under the title']])) +
          one('len', 'Length', len !== 'off', pos('len', [['right', 'Right'], ['under', 'Under the title']], len === 'under' ? 'under' : 'right')) + one('heart', 'Heart', r.heart !== 'off', pos('heart', [['right', 'Right'], ['left', 'Left']], r.heart === 'left' ? 'left' : 'right')) +
          (window.__ppTagMood ? one('mood', 'Mood', r.mood !== 'off', pos('mood', [['under', T.some(function(t){ return t.m; }) ? 'Under the title' : 'Shows on songs that AI tagging has been through']])) : '') +
          one('meta', 'File details', sub === 'all', pos('meta', [['under', 'Size and picture size']])) + one('num', 'Number', v('num') !== 'off', pos('num', [['left', 'Left']])) + one('acts', 'Edit buttons', v('acts') !== 'off', pos('acts', [['show', 'Always'], ['tap', 'After a tap']], v('acts') === 'tap' ? 'tap' : 'show')) + '</div>' +
        h4('Size') + seg('rs', [['s', 'Small'], ['m', 'Normal'], ['l', 'Large'], ['xl', 'Huge']], W().songSize()) + '<div class="cz-list" style="margin-top:14px">' + row('rowlook', 'Lines, colors and more', 'Everything about the list') + '</div>';
    } }
  };

  // what the pictures show: your own songs when there are some
  function trackInfo(t){ var d = t && t.duration ? Math.round(t.duration) : 0; return { t:(t && t.title) || '', a:(t && t.artist) || '', art:(t && t.artUrl) || '', d:d ? Math.floor(d / 60) + ':' + ('0' + d % 60).slice(-2) : '', m:t && window.PPRows ? PPRows.mood(t) : '' }; }
  function now(){ var a = A(), t = a && a.tracks()[a.currentIndex()]; return t ? trackInfo(t) : { t:'Song title', a:'Artist', art:'' }; }
  function tracksFor(){ var a = A(), l = a ? a.tracks().filter(function(t){ return !t.stem; }).slice(0, 3).map(trackInfo) : [], d = [['Song title', '3:24'], ['Another song', '3:31'], ['One more song', '3:38']]; while (l.length < 3) l.push({ t:d[l.length][0], a:'Artist', d:d[l.length][1], art:'', m:'' }); return l; }
  function art(){ var i = document.querySelector('#pl-mini-art.has-art img'); return i && i.src ? '<img src="' + esc(i.src) + '" alt="">' : svg('music'); }

  // ---------- the mini player's own design: a live copy of the bar, its parts dragged with a finger ----------
  var pickM = 'art', freeSt = document.createElement('style');
  function freeDraw(m){
    var M = PPMini.get(), f = M.free, box = m.querySelector('.cz-mfree'), src = document.getElementById('pl-mini'); if (!f || !box) return;
    var arr = W().arrange.list('mini') || [], shown = {}; arr.forEach(function(x){ shown[x.key.replace('pl-mini-', '')] = x.shown; }); M.more.forEach(function(k){ shown[k] = true; });
    box.innerHTML = ['art', 'text', 'prev', 'play', 'next', 'heart', 'queue', 'sleep', 'prog'].filter(function(k){ return shown[k]; }).map(function(k){ var c = k === pickM ? ' class="pick"' : '';
      return k === 'art' ? '<span data-m="art"' + c + '>' + art() + '</span>' : k === 'text' ? '<span data-m="text"' + c + '><b>' + esc(now().t) + '</b><small>' + esc(now().a) + '</small></span>' : k === 'prog' ? '<span data-m="prog"' + c + '><i></i></span>' : '<button type="button" tabindex="-1" data-m="' + k + '"' + c + '>' + svg(k) + '</button>'; }).join('');
    if (!freeSt.parentNode) document.head.appendChild(freeSt); freeSt.textContent = PPMini.rules(f, '.cz-mfree');
    if (!shown[pickM]) pickM = 'art';
    var it = f.items[pickM], z = PPMini.sizes[pickM] || [24, 72], N = { art:'Cover', text:'Title', prev:'Previous', play:'Play', next:'Next', heart:'Heart', queue:'Up next', sleep:'Sleep timer', prog:'Progress' };
    var rg = function(k, l, a, b, v){ return '<label class="cz-rg"><span>' + l + '</span><input type="range" data-czm="' + k + '" min="' + a + '" max="' + b + '" value="' + Math.round(v) + '"><output>' + Math.round(v) + '</output></label>'; };
    m.querySelector('.cz-mctl').innerHTML = '<b>' + N[pickM] + '</b>' + rg('s', pickM === 'prog' ? 'Thickness' : 'Size', z[0], z[1], it.s) + (it.w ? rg('w', 'Width', 10, 100, it.w) : '') + rg('h', 'Height of the bar', 44, 180, f.h) + '<button type="button" class="cz-dash" data-cz="mtidy">Even everything out</button>';
  }
  var md = null;
  function showMsg(){ var t = document.getElementById('toast-stack'); if (t) t.textContent = ''; toast('This is a message.'); }
  function guide(b, x, y){ [['x', x], ['y', y]].forEach(function(g){ var u = b.querySelector('.cz-g' + g[0]); if (g[1] == null){ if (u) u.remove(); return; } if (!u){ u = document.createElement('u'); u.className = 'cz-g' + g[0]; b.appendChild(u); } u.style[g[0] === 'x' ? 'left' : 'top'] = g[1] + '%'; }); }
  // Even out: buttons side by side get the same height and the same distance, and a bigger or smaller one keeps its size
  function freeTidy(){
    var M = PPMini.get(), I = M.free.items, box = main.querySelector('.cz-mfree'), ks = Object.keys(I).filter(function(k){ return k !== 'prog' && k !== 'art' && box.querySelector('[data-m="' + k + '"]'); }), rows = [];
    ks.sort(function(a, b){ return I[a].y - I[b].y; }).forEach(function(k){ var r = rows.find(function(r){ return Math.abs(r.y - I[k].y) < 13; }); if (r) r.l.push(k); else rows.push({ y:I[k].y, l:[k] }); });
    rows.forEach(function(r){ var y = r.l.reduce(function(n, k){ return n + I[k].y; }, 0) / r.l.length; if (Math.abs(y - 50) < 7) y = 50; r.l.forEach(function(k){ I[k].y = y; });
      var b = r.l.filter(function(k){ return !I[k].w && k !== 'art'; }).sort(function(p, q){ return I[p].x - I[q].x; }), n = b.length; if (n < 3) return; var x0 = I[b[0]].x, x1 = I[b[n - 1]].x; b.forEach(function(k, i){ I[k].x = x0 + (x1 - x0) * i / (n - 1); }); });
    // columns: things almost under each other stand under each other
    var done = []; ks.filter(function(k){ return !I[k].w && k !== 'art'; }).forEach(function(k){ var s = done.find(function(q){ return Math.abs(I[q].x - I[k].x) < 4; }); if (s) I[k].x = I[s].x; else done.push(k); });
    PPMini.set(M); freeDraw(main);
  }
  document.addEventListener('pointerdown', function(e){
    var b = e.target.closest && e.target.closest('.cz-mfree'); if (!b) return; e.preventDefault();
    var p = e.target.closest('[data-m]'); if (!p) return;
    pickM = p.dataset.m; var M = PPMini.get(); md = { box:b, M:M, k:pickM, x:e.clientX, y:e.clientY, x0:M.free.items[pickM].x, y0:M.free.items[pickM].y };
    freeDraw(main); try { b.setPointerCapture(e.pointerId); } catch(err){}
  });
  document.addEventListener('pointermove', function(e){
    if (!md) return; var r = md.box.getBoundingClientRect(), it = md.M.free.items[md.k], snap = function(v, a, near){ var best = v, d0 = near; a.forEach(function(t){ var d = Math.abs(v - t); if (d < d0){ d0 = d; best = t; } }); return best; };
    var others = Object.keys(md.M.free.items).filter(function(k){ return k !== md.k && md.box.querySelector('[data-m="' + k + '"]'); }).map(function(k){ return md.M.free.items[k]; }), mid = function(i){ return i.w ? i.x + i.w / 2 : i.x; };
    // it catches on the middle, on the others, on the mirror image of one, and where the gaps to its neighbors are even
    var hw = it.w ? it.w / 2 : 0, x = Math.max(0, Math.min(100, md.x0 + (e.clientX - md.x) / r.width * 100)) + hw, y = Math.max(0, Math.min(100, md.y0 + (e.clientY - md.y) / r.height * 100));
    var gy = snap(y, [50].concat(others.map(function(i){ return i.y; })), 420 / r.height), row = others.filter(function(i){ return Math.abs(i.y - gy) < 12; }).map(mid).sort(function(a, b){ return a - b; }), xs = [50].concat(others.map(mid), others.map(function(i){ return 100 - mid(i); }));
    row.forEach(function(v, i){ if (i) xs.push((v + row[i - 1]) / 2, v + v - row[i - 1], row[i - 1] - v + row[i - 1]); });
    var gx = snap(x, xs, 420 / r.width); it.x = gx - hw; it.y = gy; guide(md.box, gx !== x ? gx : null, gy !== y ? gy : null);
    freeSt.textContent = PPMini.rules(md.M.free, '.cz-mfree');
  });
  ['pointerup', 'pointercancel'].forEach(function(n){ document.addEventListener(n, function(){ if (!md) return; var d = md; md = null; PPMini.set(d.M); freeDraw(main); }); });

  // ---------- dragging a tab to another place ----------
  function tabDrag(m, put){
    m.querySelectorAll('.cz-grip').forEach(function(g){ g.addEventListener('pointerdown', function(e){
      e.preventDefault(); var r = g.closest('.cz-row'), list = r.parentNode, y0 = e.clientY, key = r.dataset.tk; r.classList.add('drag'); g.setPointerCapture(e.pointerId);
      var mv = function(ev){
        var d = ev.clientY - y0, up = r.previousElementSibling, dn = r.nextElementSibling, H = r.offsetHeight; r.style.translate = '0 ' + d + 'px';
        if (d < -H / 2 && up){ list.insertBefore(r, up); y0 -= up.offsetHeight; r.style.translate = '0 ' + (ev.clientY - y0) + 'px'; }
        else if (d > H / 2 && dn && dn.querySelector('.cz-grip')){ list.insertBefore(dn, r); y0 += dn.offsetHeight; r.style.translate = '0 ' + (ev.clientY - y0) + 'px'; }
      }, end = function(){ g.removeEventListener('pointermove', mv); var to = [].indexOf.call(list.children, r); if (typeof put === 'function') put(key, to); else W().tabMove(key, to); draw(true); };
      g.addEventListener('pointermove', mv); g.addEventListener('pointerup', end, { once:true }); g.addEventListener('pointercancel', end, { once:true });
    }); });
  }

  // ---------- search ----------
  function finds(){
    var o = [['Player', 'player layout disc artwork cover my player', 'go:player'], ['Player: change it on the screen', 'edit move buttons title', 'edit:player'], ['Home', 'widgets move', 'edit:home'], ['Home: ready-made layouts', 'folders video music tab', 'go:homelook'], ['Library', 'songs list', 'edit:library'], ['Playlists', '', 'edit:playlists'],
      ['Pendulum', 'alarm pomodoro clock', 'edit:pendulum'], ['Over the video', 'video buttons widgets', 'edit:video'], ['Settings page', 'sections order', 'edit:settings'], ['Loading screen', 'start scene', 'loading'], ['Add a page', 'new own screen', 'newpage'],
      ['Mini player', 'bubble slim line big card buttons heart sleep queue', 'go:mini'], ['Tab bar', 'floating side top hidden tabs icons names', 'go:tabs'], ['Song rows', 'artist length heart mood cover size compact tiles', 'go:rows'], ['Covers', 'thumbnails shape size art', 'go:covers'], ['Headers', 'title games button tagline mode name', 'go:headers'], ['Beat Bubble', 'hold card island info bubbles', 'bubble'],
      ['Queue', 'up next board list covers side card', 'go:sf/queue'], ['Player menu', 'left right bottom hide order items', 'go:sf/menu'], ['Pop-ups', 'sheets middle top dim corners glass', 'go:sf/pop'], ['Messages', 'toast top middle size', 'go:sf/msg'],
      ['Colors and themes', 'theme accent preset dark light', 'go:style'], ['Font', 'text size headings', 'go:style'], ['Corners and shadows', 'round shape', 'go:style'], ['Backgrounds', 'picture gradient oled black image', 'bg'], ['PressPod', 'ipod retro old wheel small screen pixels low res classic', 'pod'], ['Gestures', 'tap hold swipe wheel', 'set:gest'], ['Features', 'turn off modules', 'set:feat'],
      ['Main buttons', 'shuffle repeat previous next order', 'arr:transport'], ['Tools row', 'speed bookmarks sleep', 'arr:tools'], ['Video buttons', 'subtitles rotate fullscreen', 'arr:video'], ['Your buttons', 'own button steps shortcut several bedtime party macro', 'go:buttons'], ['Widget maker', 'own widget text picture live info make', 'go:maker'], ['Looks', 'song album artist playlist cover colors dynamic', 'go:looks'], ['Motion', 'beat bass pulse bounce glow sway calm lively concert', 'go:motion'], ['Setups', 'whole app save switch profile bedtime car share file', 'go:setups'], ['Automatic', 'headphones connect bluetooth earbuds latency time night battery charging car by itself', 'go:auto'], ['Save or open a layout file', 'export import share', 'go:files'], ['Put things back to normal', 'reset default', 'go:files']]
      .concat((W() ? W().pages() : []).map(function(p){ return [p.name, 'page', 'go:page/' + p.id]; }));
    var ws = q.toLowerCase().split(/\s+/).filter(Boolean);
    o = o.filter(function(x){ var t = (x[0] + ' ' + x[1]).toLowerCase(); return ws.every(function(w){ return t.indexOf(w) >= 0; }) && !(lite() && x[2] === 'edit:pendulum'); });
    return o.length ? '<div class="cz-list">' + o.map(function(x){ return row(x[2], x[0]); }).join('') + '</div>' : '<p class="cz-p">Nothing by that name.</p>';
  }

  // ---------- drawing ----------
  function cur(){ return stack[stack.length - 1]; }
  function own(){ return PAGES[el.dataset.page] || {}; }
  function build(){
    el = document.createElement('div'); el.id = 'pp-customize'; el.hidden = true; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Customize');
    el.innerHTML = '<div class="cz-top"><button type="button" class="cz-ib" data-czb="back" aria-label="Back">' + svg('back') + '</button><h3></h3><input type="search" class="cz-q" placeholder="What do you want to change?" aria-label="Search Customize" hidden><span class="cz-hr" hidden></span><button type="button" class="cz-ib" data-czb="find" aria-label="Search">' + svg('find') + '</button></div><div class="cz-main"></div>';
    body.appendChild(el); main = el.querySelector('.cz-main');
    el.addEventListener('click', tap); el.addEventListener('change', changed); el.addEventListener('input', typed);
    var qi = el.querySelector('.cz-q'); qi.addEventListener('input', function(){ q = qi.value.trim(); if (q) main.innerHTML = finds(); else draw(true); });
  }
  function draw(keep){
    var c = cur(), i = c.indexOf('/'), id = i < 0 ? c : c.slice(0, i), arg = i < 0 ? '' : c.slice(i + 1), p = PAGES[id], y = keep ? main.scrollTop : 0;
    giveBack(); el.dataset.page = id; el.querySelector('h3').textContent = typeof p.title === 'function' ? p.title(arg) : p.title;
    var qi = el.querySelector('.cz-q'), f = el.querySelector('[data-czb="find"]'); if (id !== 'home' || !q){ qi.hidden = true; qi.value = ''; q = ''; el.querySelector('h3').hidden = false; } f.hidden = id !== 'home';
    var hr = el.querySelector('.cz-hr'); hr.innerHTML = p.right ? p.right(arg) : ''; hr.hidden = !p.right;
    main.innerHTML = p.html(arg); if (p.after) p.after(main, arg); main.scrollTop = y;
  }
  function go(p){ q = ''; stack.push(p); draw(); }
  function open(page){
    if (!el) build();
    if (window.closeMenu) try { window.closeMenu(); } catch(e){}
    var mc = document.getElementById('menu-close-btn'); if (mc && mc.offsetParent) mc.click();
    var cs = getComputedStyle(body); el.style.fontFamily = cs.fontFamily;
    back2 = false; stack = page && page !== 'home' ? ['home', page] : ['home']; el.hidden = false; body.classList.add('cz-open'); draw();
  }
  function close(){ if (!el || el.hidden) return; giveBack(); el.hidden = true; body.classList.remove('cz-open'); main.innerHTML = ''; stack = []; q = ''; }
  function back(){ if (!el || el.hidden) return false; if (q || !el.querySelector('.cz-q').hidden){ q = ''; draw(); } else if (stack.length > 1){ stack.pop(); draw(); } else { close(); goWas(); } return true; }
  // The editor on a real screen closes this page by itself once it can start; when it is done, this comes back.
  // Leaving Customize after that goes back to the screen (or the player) it was opened from, not to the one that was edited.
  var was = null;
  function whereWas(){ if (was) return; var t = document.querySelector('#pl-tabbar button.active'), k = K(); was = { tab:t && (t.dataset.pwTab ? '[data-pw-tab="' + t.dataset.pwTab + '"]' : t.dataset.plView ? '[data-pl-view="' + t.dataset.plView + '"]' : ''), player:!!(k && k.playerOpen && k.playerOpen()) }; }
  function goWas(){ var w = was, k = K(); was = null; if (!w) return; var t = w.tab && document.querySelector('#pl-tabbar button' + w.tab); if (t && !t.classList.contains('active')) t.click(); if (w.player && k && k.openPlayer && !k.playerOpen()) k.openPlayer(); }
  function edit(z){ var from = stack.slice(); whereWas(); W().edit(z); if (el.hidden) back2 = from; }
  window.addEventListener('ppeditend', function(){ var s = back2; back2 = false; if (!s) return; setTimeout(function(){ if (body.classList.contains('pw-editing')) return; open(); stack = s; draw(); }, 0); });

  function lib(k, v){ S().setOpt('lib', k, v); }
  function detailed(){ var t = document.getElementById('detailed-mode-toggle'); if (t && t.checked) t.click(); }   // the switch is "simple list"
  function rowsSet(o){ PPRows.set(Object.assign(PPRows.get(), o)); }
  var armed = '';
  function sure(b, act){ if (armed === act) { armed = ''; return true; } armed = act; var i = b.querySelector('.cz-reset') || b, t = i.textContent; i.textContent = 'Tap again'; setTimeout(function(){ if (armed === act) armed = ''; if (i.isConnected) i.textContent = t; }, 3000); return false; }

  function tap(e){
    var t = e.target.closest('[data-czb]');
    if (t){ if (t.dataset.czb === 'back') back(); else { var qi = el.querySelector('.cz-q'); qi.hidden = !qi.hidden; el.querySelector('h3').hidden = !qi.hidden; if (!qi.hidden) qi.focus(); else { q = ''; draw(); } } return; }
    if (e.target.closest('[data-pls-studio]')){ close(); return; }   // its sheet opens over the player
    t = e.target.closest('[data-cz]'); if (!t) return;
    var a = t.dataset.cz, i = a.indexOf(':'), k = i < 0 ? a : a.slice(0, i), v = i < 0 ? '' : a.slice(i + 1), M;
    if (own().tap && own().tap(k, v, t)) return;
    if (k === 'go') go(v);
    else if (k === 'edit') edit(v);
    else if (k === 'bg'){ go('style'); var b = main.querySelector('.ppth-switch [data-p="bg"]'); if (b) b.click(); }
    else if (k === 'newpage'){ var from = stack.slice(); whereWas(); W().newPage(function(){ if (el.hidden) back2 = from; }); }
    else if (k === 'pod'){ was = null; close(); window.PPPod.enter(); }
    else if (k === 'loading') window.PPLoaderStudio.open();
    else if (k === 'bubble') window.PPBeatBubble.open();
    else if (k === 'set'){ was = null; close(); if (K() && K().playerOpen && K().playerOpen() && K().closePlayer) K().closePlayer(); W().run('settings'); setTimeout(function(){ if (window.__ppSettings) window.__ppSettings.open(v); }, 60); }
    else if (k === 'arr') W().arrangeSheet(v);
    else if (k === 'openpage'){ was = null; close(); if (K() && K().closePlayer && K().playerOpen()) K().closePlayer(); W().openPage(v); }
    else if (k === 'delpage'){ if (sure(t, a)){ W().deletePage(v); toast('Page deleted.'); back(); } }
    else if (k === 'export') W().exportFile();
    else if (k === 'import') main.querySelector('[data-czf]').click();
    else if (k === 'rz'){ if (sure(t, a)){ W().resetZone(v); draw(true); toast('Back to normal.'); } }
    else if (k === 'rzall'){ if (sure(t, a)){ W().resetAll(); draw(true); } }
    else if (k === 'rzmini'){ if (sure(t, a)){ PPMini.set(null); W().arrange.reset('mini'); toast('Back to normal.'); } }
    else if (k === 'rztabs'){ if (sure(t, a)){ PPTabBar.set(null); W().tabsReset(); toast('Back to normal.'); } }
    else if (k === 'rzrows'){ if (sure(t, a)){ PPRows.set(null); S().usePreset('lib', 'detailed'); W().songSize('m'); toast('Back to normal.'); } }
    else if (k === 'ms'){ M = PPMini.get(); M.shape = v; PPMini.set(M); draw(true); if (v === 'free'){ var fb = main.querySelector('.cz-mfree-w'); if (fb) fb.scrollIntoView({ block:'center' }); } }
    else if (k === 'mtidy'){ freeTidy(); toast('Evened out.'); }
    else if (k === 'mb'){
      if (v === 'play'){ toast('Play always stays.'); return; }
      if (v === 'prev' || v === 'next') W().arrange.toggle('pl-mini-' + v);
      else { M = PPMini.get(); var at = M.more.indexOf(v); if (at >= 0) M.more.splice(at, 1); else { M.more.push(v); if (M.shape === 'free' && M.free.h < 104) M.free.h = 104; } PPMini.set(M); }   // room for a second row
      draw(true);
    }
    else if (k === 'tp'){ M = PPTabBar.get(); M.place = v; PPTabBar.set(M); draw(true); }
    else if (k === 'tl'){ M = PPTabBar.get(); M.label = v; PPTabBar.set(M); draw(true); }
    else if (k === 'sf'){ var sf = v.match(/^(\w+)\/(\w+)=(\w*)$/); if (sf){ PPSurfaces.set(sf[1], sf[2], sf[3]); if (sf[1] === 'msg') showMsg(); draw(true); } }
    else if (k === 'sftry'){ if (v === 'queue'){ if (window.ppOpenQueue) window.ppOpenQueue({ from:t }); } else if (v === 'msg') showMsg(); else W().arrangeSheet('transport'); }
    else if (k === 'sfreset'){ if (sure(t, a)){ PPSurfaces.reset(v); draw(true); toast('Back to normal.'); } }
    else if (k === 'tabsheet') W().editTabs();
    else if (k === 'rp'){ if (v !== 'tiles') detailed(); lib('view', { big:'rows', compact:'compact', tiles:'grid2' }[v]); lib('thumb', { big:'l', compact:'s', tiles:'m' }[v]); lib('acts', v === 'big' ? 'off' : 'show'); draw(true); }   // a big cover leaves no room for the edit buttons (one switch below brings them back)
    else if (k === 'rs'){ W().songSize(v); draw(true); }
    else if (k === 'rowlook') S().lookSheet('lib');
  }
  function changed(e){
    var t = e.target, a = t.dataset.czs, i, v = t.checked;
    if (own().change && own().change(t)) return;
    if (t.dataset.czf != null && t.files && t.files[0]){ W().importFile(t.files[0], function(){ draw(true); }); t.value = ''; return; }
    if (t.dataset.czp){ var o = {}; if (t.dataset.czp === 'acts'){ lib('acts', t.value); } else { o[t.dataset.czp] = t.value; if (t.dataset.czp === 'cover' && main.querySelector('[data-czs="rw:cover"]').checked === false){ detailed(); lib('thumb', 'm'); o.hide = false; } rowsSet(o); } draw(true); return; }
    if (t.dataset.czm){ return; }
    if (!a) return; i = a.indexOf(':'); var k = a.slice(0, i), x = a.slice(i + 1);
    if (k === 'hdr') W().header(x);
    else if (k === 'ptab') W().pageTab(x);
    else if (k === 'pfree'){ var P0 = W().pages().find(function(q){ return q.id === x; }); if (P0) W().pageFree(x, !P0.free); }
    else if (k === 'sf'){ var sf = x.split('/'); PPSurfaces.set(sf[0], sf[1], v ? '' : 'off'); }
    else if (k === 'mi'){ PPSurfaces.toggleItem(x); draw(true); }
    else if (k === 'tab'){ W().tabToggle(x); draw(true); }
    else if (k === 'rw'){
      if (x === 'cover'){ if (v) detailed(); lib('thumb', v ? 'm' : 'off'); rowsSet({ hide:!v }); }
      else if (x === 'artist'){ lib('sub', v ? 'artist' : 'off'); rowsSet({ artist:v ? 'under' : 'off' }); }
      else if (x === 'meta') lib('sub', v ? 'all' : 'artist');
      else if (x === 'num') lib('num', v ? 'show' : 'off');
      else if (x === 'acts') lib('acts', v ? 'show' : 'off');
      else if (x === 'len') rowsSet({ len:v ? 'right' : 'off' });
      else if (x === 'heart') rowsSet({ heart:v ? 'right' : 'off' });
      else if (x === 'mood') rowsSet({ mood:v ? 'under' : 'off' });
      draw(true);
    }
  }
  function typed(e){
    var t = e.target;
    if (own().input && own().input(t)) return;
    if (t.dataset.czn){ W().renamePage(t.dataset.czn, t.value); el.querySelector('h3').textContent = t.value.trim() || 'Page'; return; }
    if (t.dataset.czf2){ var fr = t.dataset.czf2.split('/'), od = PPSurfaces.defs[fr[0]].opts.find(function(o){ return o[0] === fr[1]; }); PPSurfaces.set(fr[0], fr[1], +t.value); t.nextElementSibling.textContent = t.value + od[3][3]; return; }
    if (t.dataset.czm){ var M = PPMini.get(), k = t.dataset.czm; if (k === 'h') M.free.h = +t.value; else M.free.items[pickM][k] = +t.value; PPMini.set(M); t.nextElementSibling.textContent = t.value; freeSt.textContent = PPMini.rules(M.free, '.cz-mfree'); }
  }
  // A sheet opened over this page (tabs, order, looks) changed something: show it.
  new MutationObserver(function(){ var s = document.getElementById('pw-sheet'); if (el && !el.hidden && s && s.hidden && !q && ['mini', 'tabs'].indexOf(el.dataset.page) >= 0) draw(true); }).observe(document.getElementById('pw-sheet') || body, { attributes:true, attributeFilter:['hidden'] });
  document.addEventListener('click', function(e){ if (e.target.closest && e.target.closest('[data-cz-open]')) open(); });
  window.addEventListener('keydown', function(e){ if (e.key === 'Escape' && el && !el.hidden){ var s = document.getElementById('pw-sheet'); if (!s || s.hidden) back(); } });

  // Pages from another file (pp-setups.js): title, html(arg), after(main, arg), right(arg) for the top corner, and its own
  // tap(key, value, element), change(element) and input(element); one that returns true has dealt with it.
  window.PPCustomize = { add:function(id, def){ PAGES[id] = def; }, go:go, draw:function(){ if (el && !el.hidden) draw(true); }, page:function(){ return el && !el.hidden ? cur() : ''; }, swap:function(p){ stack.pop(); go(p); },
    icon:function(k, d){ IC[k] = d; }, kit:{ row:row, sw:sw, seg:seg, h4:h4, svg:svg, esc:esc, sure:sure, drag:tabDrag }, open:open, close:close, back:back, isOpen:function(){ return !!el && !el.hidden; } };
})();
