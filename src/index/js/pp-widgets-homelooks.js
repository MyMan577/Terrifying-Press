  // ===================== Home layouts =====================
  // A home layout is a starting set of ordinary widgets for Home (change them, or add any widget, as always), a look for
  // the shortcuts, folders, mini player and tab bar (body[data-lsh], pp-widgets-homelooks.css), and the Video and Music
  // tabs: two pages of their own (folders, then a grid or list) that the layouts put on the tab bar. On Standard they are
  // a choice in Settings > Layout. Kept in the widget layout (L.homeLook), so Undo covers it.
  var HL_VID = 'pp-vid', HL_MUS = 'pp-mus';

  // ---------- Phone folders: every folder on the phone with songs or videos in it (Camera, Download, …) ----------
  // Needs the Android app (the native folder list); in a browser it shows the library's own Folders instead.
  // Each folder can be opened (tap a file to play it, the rest queued after it), hidden, or have its files deleted.
  P.dots = '<circle cx="12" cy="5" r="1.3" fill="currentColor"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/><circle cx="12" cy="19" r="1.3" fill="currentColor"/>';
  var PH = { list:null, all:false, busy:false, at:0, open:{}, files:{}, showHid:{}, pop:null };
  function phOk(){ return !!(window.PPNative && PPNative.enabled && PPNative.lib && PPNative.lib.deviceFolders); }
  function phHidden(){ try { return JSON.parse(localStorage.getItem('ppPhoneHideV1')) || []; } catch(e){ return []; } }
  function phSetHidden(l){ try { localStorage.setItem('ppPhoneHideV1', JSON.stringify(l)); } catch(e){} }
  function phLoad(force){
    if (!phOk() || PH.busy || (!force && PH.list && Date.now() - PH.at < 30000)) return;
    PH.busy = true;
    PPNative.lib.deviceFolders().then(function(r){ PH.list = (r && r.folders) || []; PH.all = !!(r && r.all); })
      .catch(function(){ PH.list = PH.list || []; })
      .then(function(){ PH.busy = false; PH.at = Date.now(); PH.files = {}; refreshAll(); });
  }
  function phFiles(path){
    if (PH.files[path]) return;
    PH.files[path] = 'busy';
    PPNative.lib.folderFiles(path).then(function(r){ PH.files[path] = (r && r.files) || []; }).catch(function(){ PH.files[path] = []; }).then(refreshAll);
  }
  function phAsk(){
    if (!phOk() || !PPNative.lib.requestAllFilesAccess) return;
    toast('Allow “All files access” for Press Play, then come back: Home lists every folder on the phone with it.');
    setTimeout(function(){ PPNative.lib.requestAllFilesAccess(); }, 600);
  }
  document.addEventListener('visibilitychange', function(){ if (!document.hidden && PH.list) phLoad(true); });
  function phCount(f, kind){
    var v = kind === 'audio' ? 0 : f.video, a = kind === 'video' ? 0 : f.audio;
    return [v ? v + (v === 1 ? ' video' : ' videos') : '', a ? a + (a === 1 ? ' song' : ' songs') : ''].filter(Boolean).join(' · ');
  }
  function phoneFoldersHTML(o, it){
    var wid = it ? it.id : '', title = o.title == null ? 'Folders' : o.title;
    if (!phOk()) return foldersHTML(Object.assign({}, o, { look:o.look || 'list' }), it, false);
    phLoad(false);
    var head = function(t, n, extra){ return '<div class="ph-sec-head">' + (t ? '<h2>' + esc(t) + '</h2>' : '') + (n ? '<span class="ph-count">' + n + '</span>' : '') + '<span class="ph-spacer"></span>' + (extra || '') + '</div>'; };
    var allow = PH.list && !PH.all ? '<div class="pwf-ph-allow"><b>See every folder on this phone</b><span>With all files access, Press Play lists all your folders and can delete files in them.</span>' +
      '<button type="button" class="pw-mini" data-ph-allow="1">Allow all files access</button></div>' : '';
    var open = PH.open[wid];
    if (open){
      phFiles(open);
      var fl = PH.files[open], name = open.split('/').pop();
      var rows = fl === 'busy' || !fl ? '<p class="pwf-ph-note">Opening…</p>' : !fl.length ? '<p class="pwf-ph-note">No songs or videos here.</p>' :
        '<div class="pwf-ph-files">' + fl.map(function(f, i){ return '<button type="button" class="pwf-ph-file" data-ph-file="' + i + '" data-pwf-w="' + esc(wid) + '">' + svg(f.kind === 'video' ? 'video' : 'music') +
          '<span><b>' + esc(f.name.replace(/\.[^.]+$/, '')) + '</b><small>' + (f.size ? (f.size / 1048576).toFixed(1) + ' MB' : '') + (f.ext ? ' · ' + esc(f.ext.toUpperCase()) : '') + '</small></span></button>'; }).join('') + '</div>';
      return '<section class="ph-sec pwf-ph">' + head('', 0, '') .replace('<span class="ph-spacer"></span>', '<button type="button" class="pwf-back" data-ph-back="1" data-pwf-w="' + esc(wid) + '" aria-label="Back">' + svg('chevl') + '</button><h2>' + esc(name) + '</h2><span class="ph-spacer"></span>') + rows + '</section>';
    }
    if (!PH.list) return '<section class="ph-sec pwf-ph">' + (title ? head(title) : '') + '<p class="pwf-ph-note">Looking at the phone’s folders…</p></section>';
    var hid = phHidden(), show = !!PH.showHid[wid], hN = 0, n = 0;
    var tiles = PH.list.filter(function(f){ return o.kind === 'audio' ? f.audio > 0 : o.kind === 'video' ? f.video > 0 : true; }).map(function(f){
      var isH = hid.indexOf(f.path) >= 0; if (isH){ hN++; if (!show) return ''; } n++;
      var cnt = o.kind === 'audio' ? f.audio : o.kind === 'video' ? f.video : f.audio + f.video;
      return '<div class="pwf-tile pwf-ph-row' + (isH ? ' pwf-hid' : '') + '" role="button" tabindex="0" style="--pwf-c:' + esc(tint(o, f.name)) + '" data-ph-open="' + esc(f.path) + '" data-pwf-w="' + esc(wid) + '">' +
        folderArtHTML(Object.assign({}, o, { pics:false }), [], f.name, 'folder', o.count === false ? null : cnt) +
        '<span class="pwf-tn">' + esc(f.name) + '</span><span class="pwf-ts">' + phCount(f, o.kind) + (isH ? ' · hidden' : '') + '</span>' +
        '<button type="button" class="pwf-ph-more" data-ph-menu="' + esc(f.path) + '" data-pwf-w="' + esc(wid) + '" aria-label="More for ' + esc(f.name) + '">' + svg('dots') + '</button></div>';
    }).join('');
    var extra = hN ? '<button type="button" class="ph-link dim" data-ph-showhid="1" data-pwf-w="' + esc(wid) + '">' + (show ? 'Hide hidden' : 'Show ' + hN + ' hidden') + '</button>' : '';
    return '<section class="ph-sec pwf-ph">' + head(title, n, extra) + allow + (tiles ? '<div class="pwf-tiles pwf-list pwf-sz-' + (o.size || 'm') + '">' + tiles + '</div>' : '<p class="pwf-ph-note">No folders with songs or videos found.</p>') + '</section>';
  }
  function phPopClose(){ if (PH.pop){ PH.pop.remove(); PH.pop = null; } }
  function phMenu(btn, path){
    phPopClose();
    var f = (PH.list || []).find(function(x){ return x.path === path; }) || { name:path, audio:0, video:0 }, isH = phHidden().indexOf(path) >= 0;
    var p = document.createElement('div'); p.className = 'pwf-ph-pop';
    p.innerHTML = '<button type="button" data-pp="open">' + svg('folder') + 'Open</button><button type="button" data-pp="hide">' + svg('eye') + (isH ? 'Show again' : 'Hide') + '</button>' +
      '<button type="button" data-pp="del" class="pw-danger">' + svg('x') + 'Delete its ' + (f.audio + f.video) + ' file' + (f.audio + f.video === 1 ? '' : 's') + '…</button>';
    var r = btn.getBoundingClientRect(); p.style.top = Math.min(r.bottom + 4, innerHeight - 170) + 'px'; p.style.right = Math.max(8, innerWidth - r.right) + 'px';
    document.body.appendChild(p); PH.pop = p;
    p.addEventListener('click', function(e){
      var b = e.target.closest('[data-pp]'); if (!b) return; e.stopPropagation();
      var a = b.dataset.pp, wid = btn.dataset.pwfW;
      if (a === 'open'){ PH.open[wid] = path; phPopClose(); refreshAll(); }
      else if (a === 'hide'){ var l = phHidden().filter(function(x){ return x !== path; }); if (!isH) l.push(path); phSetHidden(l); phPopClose(); refreshAll(); }
      else if (a === 'del'){
        if (!PH.all){ phPopClose(); phAsk(); return; }
        if (!b.classList.contains('sure')){ b.classList.add('sure'); b.lastChild.textContent = 'Tap again to delete them from the phone'; return; }
        phPopClose();
        PPNative.lib.folderFiles(path).then(function(r){
          var uris = ((r && r.files) || []).map(function(x){ return x.uri; });
          return PPNative.lib.deleteMedia(uris).then(function(d){ toast('Deleted ' + ((d && d.deleted) || 0) + ' of ' + uris.length + ' files in ' + f.name + '.'); });
        }).catch(function(){ toast('Could not delete the files in ' + f.name + '.'); }).then(function(){ phLoad(true); });
      }
    });
  }
  document.addEventListener('click', function(e){
    if (PH.pop && !e.target.closest('.pwf-ph-pop')) phPopClose();
    var b;
    if ((b = e.target.closest('[data-ph-menu]'))){ e.stopPropagation(); phMenu(b, b.dataset.phMenu); return; }
    if ((b = e.target.closest('[data-ph-allow]'))){ phAsk(); return; }
    if ((b = e.target.closest('[data-ph-showhid]'))){ PH.showHid[b.dataset.pwfW] = !PH.showHid[b.dataset.pwfW]; refreshAll(); return; }
    if ((b = e.target.closest('[data-ph-back]'))){ delete PH.open[b.dataset.pwfW]; refreshAll(); return; }
    if ((b = e.target.closest('[data-ph-file]'))){
      var fl = PH.files[PH.open[b.dataset.pwfW]], i = +b.dataset.phFile;
      if (Array.isArray(fl) && window.__ppOpenDevice) window.__ppOpenDevice(fl.slice(i).concat(fl.slice(0, i)));
      return;
    }
    if ((b = e.target.closest('[data-ph-open]')) && !editing){ PH.open[b.dataset.pwfW] = b.dataset.phOpen; refreshAll(); }
  }, true);
  T.phonefolders = { name:'Phone folders', icon:'folder', kind:'block', zones:['home','page'], desc:'Every folder on the phone with songs or videos (Camera, Download…): open, hide or delete them',
    fields:[['title','Heading','text','Folders'],['kind','Show','seg',[['all','Everything'],['audio','Music'],['video','Videos']]],['shape','Folder look','seg',SHAPES],
            ['tint','Folder colour','seg',[['accent','Accent'],['auto','Each its own'],['custom','My colour']]],['color','My colour','color',''],['size','Size','seg',[['s','Small'],['m','Medium'],['l','Large']]],
            ['count','Show how many files','toggle',true]],
    render:function(o, c, ctx, it){ return phoneFoldersHTML(o, it); } };

  // ---------- more scrolling rows, like New: Most played, Listened to most, Rediscover ----------
  function hlPlays(){ try { return (JSON.parse(localStorage.getItem('pppSaveV1')) || {}).trackPlays || {}; } catch(e){ return {}; } }
  function hlRowBy(o, title, score, sub, empty){
    var A = api(); if (!A) return '';
    var P = hlPlays(), t = A.tracks(), list = [];
    t.forEach(function(x, i){ if (x.stem) return; if (o.kind === 'audio' && x.kind === 'video') return; if (o.kind === 'video' && x.kind !== 'video') return;
      var p = P[x.dbId]; var s = p ? score(p) : null; if (s != null) list.push([i, s, p]); });
    list.sort(function(a, b){ return b[1] - a[1]; });
    var subs = new Map(list.map(function(x){ return [x[0], sub(x[2])]; }));
    return trackRow(o, title, list.map(function(x){ return x[0]; }), 'pw', function(tr, i){ return subs.get(i) || ''; }, { empty:empty, max:15 });
  }
  var HL_ROWF = [['title','Heading','text',''],['kind','Show','seg',[['all','Everything'],['audio','Music'],['video','Videos']]]].concat(ROW_FIELDS.slice(1));
  T.mostplayed = { name:'Most played', icon:'chart', kind:'block', zones:['home','page'], desc:'A scrolling row of what you play the most', fields:HL_ROWF,
    render:function(o){ return hlRowBy(o, 'Most played', function(p){ return p.count || null; }, function(p){ return p.count + (p.count === 1 ? ' play' : ' plays'); }, 'Songs you play show up here.'); } };
  T.mostheard = { name:'Listened to most', icon:'headphones', kind:'block', zones:['home','page'], desc:'A scrolling row by the time you spent on each', fields:HL_ROWF,
    render:function(o){ return hlRowBy(o, 'Listened to most', function(p){ return p.totalMs || null; }, function(p){ var m = Math.round((p.totalMs || 0) / 60000); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min'; }, 'What you listen to longest shows up here.'); } };
  T.rediscover = { name:'Rediscover', icon:'history', kind:'block', zones:['home','page'], desc:'A scrolling row of things you played before but not lately', fields:HL_ROWF,
    render:function(o){ var cut = Date.now() - 14 * 864e5, K = kit();
      return hlRowBy(o, 'Rediscover', function(p){ return p.lastPlayed && p.lastPlayed < cut ? (p.count || 1) * 1e13 - p.lastPlayed : null; }, function(p){ return K && K.relTime ? K.relTime(p.lastPlayed) : ''; }, 'Songs you have not played in two weeks show up here.'); } };
  function hlW(type, o, w){ return { id:uid(), type:type, w:w || (T[type] && T[type].w), o:o || {} }; }
  // a spot for the person's own widgets: an empty Stack (add to it from its settings); hidden while empty, outside Edit
  function hlSpot(where){ return { id:uid(), type:'stack', w:'full', o:{ spot:where, dots:true }, kids:[] }; }
  var HOME_LOOKS = [
    { id:'std', name:'Standard', note:'Press Play’s own home',
      sk:[[2,3,14,3,1,'t'],[2,9,32,10,3,'c'],[2,22,10,8,2],[13,22,10,8,2],[24,22,10,8,2],[2,34,32,6,2]] },
    { id:'chips', name:'Chips & folders', note:'Shortcut chips, what’s new in a row, then your folders as a list',
      sk:[[2,3,16,3,1,'t'],[2,9,10,4,2],[13,9,10,4,2],[24,9,10,4,2],[2,17,8,6,1],[11,17,8,6,1],[20,17,8,6,1],[2,28,7,5,1,'a'],[11,29,14,2,1,'t'],[2,36,7,5,1,'a'],[11,37,14,2,1,'t'],[0,52,36,5,0,'a']],
      sc:{ a1:'resume', a2:'library', a3:'playlists', a4:'shuffleall', labels:true, look:'soft' },
      home:function(){ return [hlW('title'), hlW('shortcuts', this.sc), hlSpot('under the shortcuts'), hlW('newsongs', { title:'New', style:'row', hide:false }),
        hlW('mostplayed', { style:'row' }), hlW('phonefolders', { title:'Internal', kind:'all', shape:'folder', tint:'accent', count:true }), hlSpot('under the folders')]; } },
    { id:'circles', name:'Shortcut circles', note:'Round shortcuts with names, folders with a count, a floating mini player',
      sk:[[2,3,16,3,1,'t'],[2,9,6,6,3],[10,9,6,6,3],[18,9,6,6,3],[26,9,6,6,3],[2,20,9,6,1],[13,21,14,2,1,'t'],[2,29,9,6,1],[13,30,14,2,1,'t'],[2,52,32,5,3,'c']],
      sc:{ a1:'shuffleaud', a2:'playlists', a3:'library', a4:'resume', a5:'sleep', labels:true, look:'soft', shape:'circle' },
      home:function(){ return [hlW('title'), hlW('shortcuts', this.sc), hlSpot('under the shortcuts'), hlW('newsongs', { title:'New', style:'row', hide:true }), hlW('phonefolders', { title:'', kind:'all', shape:'square', tint:'auto', count:true }), hlSpot('under the folders')]; } },
    { id:'compact', name:'Compact list', note:'Chips, a count of your folders, tight rows with the number beside the name',
      sk:[[2,3,16,3,1,'t'],[2,9,10,4,2],[13,9,10,4,2],[24,9,10,4,2],[2,17,10,1.5,1],[2,21,5,4,1],[9,22,16,2,1,'t'],[2,28,5,4,1],[9,29,16,2,1,'t'],[2,35,5,4,1],[9,36,16,2,1,'t'],[0,50,36,6,0,'d']],
      sc:{ a1:'shufflevid', a2:'shuffleaud', a3:'playlists', a4:'sleep', labels:true, look:'plain' },
      home:function(){ return [hlW('title'), hlW('shortcuts', this.sc), hlSpot('under the chips'), hlW('history', { style:'row' }), hlW('phonefolders', { title:'Folders', kind:'all', shape:'folder', tint:'accent', count:true, size:'s' }), hlSpot('under the folders')]; } },
    { id:'grid', name:'Thumbnail grid', note:'Big thumbnails two across with their length, a round play button',
      sk:[[2,3,16,3,1,'t'],[2,8,10,2,1,'a'],[14,8,10,2,1],[2,13,15,10,2],[19,13,15,10,2],[2,25,10,1.5,1,'t'],[19,25,10,1.5,1,'t'],[2,30,15,10,2],[19,30,15,10,2],[27,44,7,7,3.5,'a']],
      home:function(){ return [hlW('title'), hlW('tabs'), hlSpot('above the grid'), hlW('mostplayed', { style:'row' }), hlW('videos', { style:'grid' }), hlW('audio', { style:'grid' }), hlSpot('at the bottom')]; } }
  ];
  function hlPage(id, name, items){
    if (!L.pages.some(function(p){ return p.id === id; })) L.pages.push({ id:id, name:name });
    if (!L.zones['page:' + id]) L.zones['page:' + id] = items();
  }
  function hlPages(look){
    var grid = look === 'grid';
    hlPage(HL_VID, 'Video', function(){ return [hlW('title', { text:'Video' }), hlSpot('under the title'),
      hlW('phonefolders', { title:'Folders', kind:'video', shape:'folder', tint:'accent', count:true }), hlW('videos', { title:'All videos', style:'grid' })]; });
    hlPage(HL_MUS, 'Music', function(){ return [hlW('title', { text:'Music' }), hlSpot('under the title'),
      hlW('shortcuts', { a1:'shuffleaud', a2:'playlists', a3:'resume', labels:true, look:'soft' }),
      hlW('mostplayed', { kind:'audio', style:'row' }), hlW('phonefolders', { title:'Folders', kind:'audio', shape:'folder', tint:'accent', count:true }), hlW('audio', { title:'All songs', style:'list' })]; });
  }
  function hlHasTab(id){ return tabList().some(function(t){ return t.type === 'page' && t.page === id; }); }
  function hlSetTab(id, on){
    L.tabs = L.tabs || tabsDefault();
    if (!on){ L.tabs = L.tabs.filter(function(t){ return !(t.type === 'page' && t.page === id); }); return; }
    if (hlHasTab(id)) return;
    hlPages(L.homeLook);
    var at = L.tabs.findIndex(function(t){ return t.type === 'view' && t.view === 'home'; }) + 1;
    if (id === HL_MUS && hlHasTab(HL_VID)) at = L.tabs.findIndex(function(t){ return t.type === 'page' && t.page === HL_VID; }) + 1;
    L.tabs.splice(at, 0, { id:'tab-' + id, type:'page', page:id, icon:id === HL_VID ? 'video' : 'music', label:id === HL_VID ? 'Video' : 'Music' });
  }
  function hlApplyAttr(){ var id = L.homeLook || 'std'; if (id === 'std') document.body.removeAttribute('data-lsh'); else document.body.setAttribute('data-lsh', id); }
  function hlUse(id){
    var look = HOME_LOOKS.find(function(x){ return x.id === id; }); if (!look) return;
    remember();
    L.homeLook = id;
    if (look.home) L.zones.home = look.home(); else delete L.zones.home;
    hlSetTab(HL_VID, id !== 'std'); hlSetTab(HL_MUS, id !== 'std');
    save(); hlApplyAttr(); applyTabs(); refreshAll(); hlRender();
    // these layouts list the phone's folders: ask for all files access each time one is picked, if it is off
    if (id !== 'std' && phOk() && PPNative.lib.allFilesAccess) PPNative.lib.allFilesAccess().then(function(r){ if (!r || !r.granted) phAsk(); }).catch(function(){});
  }
  window.PPHomeLooks = { list:HOME_LOOKS, cur:function(){ return L.homeLook || 'std'; }, use:hlUse };

  // Settings > Layout: the home layouts, and the Video and Music tabs
  var hlSec = null;
  function hlRender(){ try { hlRender0(); } catch(e){ console.warn('[home layouts]', e); if (window.__ppLayLog) window.__ppLayLog('Home layout section failed: ' + ((e && e.stack) || e)); } }
  function hlRender0(){
    var pane = document.getElementById('sidebar-pane-settings'); if (!pane) return;
    if (!hlSec){
      hlSec = document.createElement('div'); hlSec.className = 'settings-section'; hlSec.id = 'home-layouts-section';
      hlSec.addEventListener('click', function(e){
        var b = e.target.closest('[data-hl]'); if (b){ if (b.dataset.hl !== (L.homeLook || 'std')) hlUse(b.dataset.hl); return; }
        var t = e.target.closest('[data-hl-tab]'); if (t){ remember(); hlSetTab(t.dataset.hlTab, !hlHasTab(t.dataset.hlTab)); save(); applyTabs(); refreshAll(); hlRender(); }
      });
      var lo = document.getElementById('player-layouts-section');
      if (lo && lo.parentNode) lo.parentNode.insertBefore(hlSec, lo.nextSibling); else pane.appendChild(hlSec);
      if (window.__ppSettings && window.__ppSettings.run) setTimeout(function(){ try { window.__ppSettings.run(); } catch(e){} }, 0);
    }
    var cur = L.homeLook || 'std', S = window.PPStudio;
    var sk = function(a){ return S && S.sketch ? S.sketch(a) : ''; };
    var tog = function(id, name){ var on = hlHasTab(id); return '<button type="button" class="settings-toggle-btn' + (on ? ' active' : '') + '" data-hl-tab="' + id + '" aria-pressed="' + on + '">' + name + ' tab: ' + (on ? 'On' : 'Off') + '</button>'; };
    hlSec.innerHTML = '<div class="settings-section-label">Home layout</div>' +
      '<div class="settings-row-sub" style="margin:-4px 0 10px">Home’s starting widgets and the look of the folders, shortcuts, mini player and tab bar. Change or add widgets afterwards as always; Undo brings back your old Home.</div>' +
      '<div class="pls-tiles">' + HOME_LOOKS.map(function(l){
        return '<button type="button" class="pls-tile' + (l.id === cur ? ' on' : '') + '" data-hl="' + l.id + '" aria-pressed="' + (l.id === cur) + '" title="' + esc(l.note) + '">' + sk(l.sk) + '<b>' + esc(l.name) + '</b><small>' + esc(l.note) + '</small></button>'; }).join('') + '</div>' +
      (function(){ var me = HOME_LOOKS.find(function(l){ return l.id === cur; }); return me ? '<div class="pls-note"><b>' + esc(me.name) + '</b> · ' + esc(me.note) + '</div>' : ''; })() +
      '<div class="pls-foot" style="display:flex;gap:8px;flex-wrap:wrap">' + tog(HL_VID, 'Video') + tog(HL_MUS, 'Music') + '</div>';
  }
  // Thumbnail grid: a round play button over Home (Resume, or shuffle everything when nothing is loaded)
  var hlFab = document.createElement('button'); hlFab.type = 'button'; hlFab.id = 'hl-fab'; hlFab.setAttribute('aria-label', 'Play');
  hlFab.innerHTML = svg('play'); hlFab.addEventListener('click', function(){ runAction(api() && api().tracks().length && kit() && kit().hasTrack() ? 'resume' : 'shuffleall'); });
  document.body.appendChild(hlFab);
  setTimeout(function(){ hlApplyAttr(); hlRender(); }, 0);
  window.addEventListener('ppstudio', function(){ if (hlSec) hlRender(); });
