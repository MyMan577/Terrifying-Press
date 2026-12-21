  // ===================== Home layouts =====================
  // A home layout is a starting set of ordinary widgets for Home (change them, or add any widget, as always), a look for
  // the shortcuts, folders, mini player and tab bar (body[data-lsh], pp-widgets-homelooks.css), and the Video and Music
  // tabs: two pages of their own (folders, then a grid or list) that the layouts put on the tab bar. On Standard they are
  // a choice in Settings > Layout. Kept in the widget layout (L.homeLook), so Undo covers it.
  var HL_VID = 'pp-vid', HL_MUS = 'pp-mus';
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
        hlW('folders', { title:'Your folders', kind:'all', look:'list', shape:'folder', tint:'accent', pics:false, count:true }), hlSpot('under the folders')]; } },
    { id:'circles', name:'Shortcut circles', note:'Round shortcuts with names, folders with a count, a floating mini player',
      sk:[[2,3,16,3,1,'t'],[2,9,6,6,3],[10,9,6,6,3],[18,9,6,6,3],[26,9,6,6,3],[2,20,9,6,1],[13,21,14,2,1,'t'],[2,29,9,6,1],[13,30,14,2,1,'t'],[2,52,32,5,3,'c']],
      sc:{ a1:'shuffleaud', a2:'playlists', a3:'library', a4:'resume', a5:'sleep', labels:true, look:'soft', shape:'circle' },
      home:function(){ return [hlW('title'), hlW('shortcuts', this.sc), hlSpot('under the shortcuts'), hlW('folders', { title:'', kind:'all', look:'list', shape:'square', tint:'auto', pics:true, count:true, newin:true }), hlSpot('under the folders')]; } },
    { id:'compact', name:'Compact list', note:'Chips, a count of your folders, tight rows with the number beside the name',
      sk:[[2,3,16,3,1,'t'],[2,9,10,4,2],[13,9,10,4,2],[24,9,10,4,2],[2,17,10,1.5,1],[2,21,5,4,1],[9,22,16,2,1,'t'],[2,28,5,4,1],[9,29,16,2,1,'t'],[2,35,5,4,1],[9,36,16,2,1,'t'],[0,50,36,6,0,'d']],
      sc:{ a1:'shufflevid', a2:'shuffleaud', a3:'playlists', a4:'sleep', labels:true, look:'plain' },
      home:function(){ return [hlW('title'), hlW('shortcuts', this.sc), hlSpot('under the chips'), hlW('folders', { title:'Folders', kind:'all', look:'list', shape:'folder', tint:'accent', pics:false, count:true, size:'s' }), hlSpot('under the folders')]; } },
    { id:'grid', name:'Thumbnail grid', note:'Big thumbnails two across with their length, a round play button',
      sk:[[2,3,16,3,1,'t'],[2,8,10,2,1,'a'],[14,8,10,2,1],[2,13,15,10,2],[19,13,15,10,2],[2,25,10,1.5,1,'t'],[19,25,10,1.5,1,'t'],[2,30,15,10,2],[19,30,15,10,2],[27,44,7,7,3.5,'a']],
      home:function(){ return [hlW('title'), hlW('tabs'), hlSpot('above the grid'), hlW('videos', { style:'grid' }), hlW('audio', { style:'grid' }), hlSpot('at the bottom')]; } }
  ];
  function hlPage(id, name, items){
    if (!L.pages.some(function(p){ return p.id === id; })) L.pages.push({ id:id, name:name });
    if (!L.zones['page:' + id]) L.zones['page:' + id] = items();
  }
  function hlPages(look){
    var grid = look === 'grid';
    hlPage(HL_VID, 'Video', function(){ return [hlW('title', { text:'Video' }), hlSpot('under the title'),
      hlW('folders', { title:'', kind:'video', look:grid ? 'row' : 'list', shape:'folder', tint:'accent', pics:true, count:true }), hlW('videos', { title:'All videos', style:'grid' })]; });
    hlPage(HL_MUS, 'Music', function(){ return [hlW('title', { text:'Music' }), hlSpot('under the title'),
      hlW('shortcuts', { a1:'shuffleaud', a2:'playlists', a3:'resume', labels:true, look:'soft' }),
      hlW('folders', { title:'', kind:'audio', look:grid ? 'row' : 'list', shape:'folder', tint:'accent', pics:true, count:true }), hlW('audio', { title:'All songs', style:'list' })]; });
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
  }
  window.PPHomeLooks = { list:HOME_LOOKS, cur:function(){ return L.homeLook || 'std'; }, use:hlUse };

  // Settings > Layout: the home layouts, and the Video and Music tabs
  var hlSec = null;
  function hlRender(){
    var pane = document.getElementById('sidebar-pane-settings'); if (!pane) return;
    if (!hlSec){
      hlSec = document.createElement('div'); hlSec.className = 'settings-section'; hlSec.id = 'home-layouts-section';
      hlSec.addEventListener('click', function(e){
        var b = e.target.closest('[data-hl]'); if (b){ if (b.dataset.hl !== (L.homeLook || 'std')) hlUse(b.dataset.hl); return; }
        var t = e.target.closest('[data-hl-tab]'); if (t){ remember(); hlSetTab(t.dataset.hlTab, !hlHasTab(t.dataset.hlTab)); save(); applyTabs(); refreshAll(); hlRender(); }
      });
      var lo = document.getElementById('player-layouts-section');
      if (lo && lo.parentNode) lo.parentNode.insertBefore(hlSec, lo.nextSibling); else pane.appendChild(hlSec);
    }
    var cur = L.homeLook || 'std', S = window.PPStudio;
    var sk = function(a){ return S && S.sketch ? S.sketch(a) : ''; };
    var tog = function(id, name){ var on = hlHasTab(id); return '<button type="button" class="settings-toggle-btn' + (on ? ' active' : '') + '" data-hl-tab="' + id + '" aria-pressed="' + on + '">' + name + ' tab: ' + (on ? 'On' : 'Off') + '</button>'; };
    hlSec.innerHTML = '<div class="settings-section-label">Home layout</div>' +
      '<div class="settings-row-sub" style="margin:-4px 0 10px">Home’s starting widgets and the look of the folders, shortcuts, mini player and tab bar. Change or add widgets afterwards as always; Undo brings back your old Home.</div>' +
      '<div class="pls-tiles">' + HOME_LOOKS.map(function(l){
        return '<button type="button" class="pls-tile' + (l.id === cur ? ' on' : '') + '" data-hl="' + l.id + '" aria-pressed="' + (l.id === cur) + '">' + sk(l.sk) + '<b>' + esc(l.name) + '</b><small>' + esc(l.note) + '</small></button>'; }).join('') + '</div>' +
      '<div class="pls-foot" style="display:flex;gap:8px;flex-wrap:wrap">' + tog(HL_VID, 'Video') + tog(HL_MUS, 'Music') + '</div>';
  }
  // Thumbnail grid: a round play button over Home (Resume, or shuffle everything when nothing is loaded)
  var hlFab = document.createElement('button'); hlFab.type = 'button'; hlFab.id = 'hl-fab'; hlFab.setAttribute('aria-label', 'Play');
  hlFab.innerHTML = svg('play'); hlFab.addEventListener('click', function(){ runAction(api() && api().tracks().length && kit() && kit().hasTrack() ? 'resume' : 'shuffleall'); });
  document.body.appendChild(hlFab);
  setTimeout(function(){ hlApplyAttr(); hlRender(); }, 0);
  window.addEventListener('ppstudio', function(){ if (hlSec) hlRender(); });
