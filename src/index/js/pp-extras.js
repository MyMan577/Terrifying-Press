// Settings > Features: every part of the app that can be switched off, as cards with a small picture and a switch. Tapping
// a card opens that feature's own page. What is on is kept by pp-extras-boot.js (ppExtra / ppExtraSet / ppToolOff); this
// file hides what a switched-off feature covers, puts its effect back to normal, and draws the cards. Nothing saved is
// ever deleted: a feature switched on again finds its settings as they were.
//
// A feature (MODS):
//   id, name, group, line (one short line), more (its page), where (the places it shows up)
//   hide      what disappears while it is off (CSS selectors); tool:1 adds its button in the player menu and quick bar
//   off, on   put its effect back to normal / as it was. off() may return a text: the reason it cannot go off now
//   own       the id of its own switch somewhere else (Tilt, Bloopy)
//   get, set  a mode the app goes into: on is being in it (PressPod)
//   open      [label, function]: the button on its page
(function(){
  if (!window.ppExtra) return;
  var $ = function(id){ return document.getElementById(id); }, root = document.documentElement;
  var MEM = 'ppExtrasMemV1';   // what a feature was set to when it went off
  function mem(id, v){
    var m = {}; try { m = JSON.parse(localStorage.getItem(MEM) || '{}') || {}; } catch(e){}
    if (v === undefined) return m[id];
    if (v === null) delete m[id]; else m[id] = v;
    try { localStorage.setItem(MEM, JSON.stringify(m)); } catch(e){}
  }
  function click(id){ var b = $(id); if (b) b.click(); return !!b; }
  function setRange(el, v){ if (!el) return; el.value = v; el.dispatchEvent(new Event('input', { bubbles:true })); el.dispatchEvent(new Event('change', { bubbles:true })); }
  // sliders of a pop-up: remembered and reset, and put back later
  function keepSliders(id, box, reset){ var o = {}; document.querySelectorAll(box + ' input[type=range][id]').forEach(function(s){ o[s.id] = s.value; }); mem(id, o); click(reset); }
  function putSliders(id){ var o = mem(id); if (o) Object.keys(o).forEach(function(k){ var s = $(k); if (s && s.value !== o[k]) setRange(s, o[k]); }); mem(id, null); }
  function settings(g){ return function(){ if (window.__ppSettings) window.__ppSettings.open(g); }; }
  var api = function(){ return window.__ppApi && window.__ppApi.w; };

  var I = {
    eq:'<path d="M5 21v-7M5 10V3M12 21v-9M12 8V3M19 21v-5M19 12V3M2 14h6M9 8h6M16 16h6"/>', speed:'<path d="M4 17a9 9 0 1116 0"/><path d="M12 14l4-5"/>', cast:'<path d="M3 17a4 4 0 014 4M3 13a8 8 0 018 8M3 8V6a2 2 0 012-2h14a2 2 0 012 2v12a2 2 0 01-2 2h-5"/>',
    mix:'<circle cx="8.500" cy="12" r="5.500"/><circle cx="15.500" cy="12" r="5.500"/>', phones:'<path d="M4 15v-3a8 8 0 0116 0v3"/><rect x="3" y="14" width="4.500" height="7" rx="2"/><rect x="16.500" y="14" width="4.500" height="7" rx="2"/>', loop:'<path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 013-3h15M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 01-3 3H3"/>',
    podai:'<rect x="5" y="2" width="14" height="20" rx="2.500"/><circle cx="12" cy="16.500" r="3"/><path d="M12 4.500l1.100 2.400 2.400 1.100-2.400 1.100L12 11.500l-1.100-2.400L8.500 8l2.400-1.100z"/>',
    pod:'<rect x="5" y="2" width="14" height="20" rx="2.500"/><path d="M8 5h8v5H8z"/><circle cx="12" cy="16" r="3.500"/><circle cx="12" cy="16" r="1"/>', mark:'<path d="M6 3h12v18l-6-4-6 4z"/>', alarm:'<circle cx="12" cy="13" r="7.500"/><path d="M12 9v4l2.500 2M4 5l3-2M20 5l-3-2"/>', film:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M8 5v14M16 5v14M3 12h18"/>', big:'<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>'
  };
  function svg(k, s){ return '<svg viewBox="0 0 24 24" width="' + s + '" height="' + s + '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + I[k] + '</svg>'; }
  function bars(list, cls){ return list.map(function(h, i){ return '<i' + (cls && cls(i) ? ' class="on"' : '') + ' style="height:' + h + '%"></i>'; }).join(''); }
  function line(t, p){ return '<div><small>' + t + '</small><s><i style="width:' + p + '%"></i></s></div>'; }
  var PIC = {
    eq:function(){ return '<div class="fx-eq">' + bars([40,65,90,70,50,60,82,58]) + '</div>'; },
    boost:function(){ return '<b class="fx-n">200%</b>'; },
    fx:function(){ return '<div class="fx-knobs"><i></i><i></i><i></i></div>'; },
    speed:function(){ return '<b class="fx-n">1.25x</b>'; },
    spatial:function(){ return svg('phones', 38); },
    marks:function(){ return '<div class="fx-ly"><p>and the lights go</p><p class="on">down in the city</p><p>one more time</p></div>'; },
    abloop:function(){ return '<div class="fx-ab"><b>A</b><s></s><b>B</b></div>'; },
    cutter:function(){ return '<div class="fx-eq fx-wv">' + bars([30,55,80,45,70,95,60,40,75,50,30,60], function(i){ return i > 2 && i < 9; }) + '</div>'; },
    sleep:function(){ return '<b class="fx-n">24:10</b>'; },
    stems:function(){ return '<div class="fx-st">' + line('Vocals', 85) + line('Drums', 40) + line('Bass', 62) + '</div>'; },
    mashup:function(){ return svg('mix', 40); },
    bloopy:function(){ return '<p class="fx-say">Play something calm</p>'; },
    memc:function(){ return '<div class="fx-mo"><i></i><i></i><i></i><i></i></div>'; },
    upscale:function(){ return svg('big', 34); },
    cast:function(){ return svg('cast', 36); },
    pendulum:function(){ return '<b class="fx-n">07:00</b>'; },
    levels:function(){ var l = 1, p = 0; try { var i = window.PPXpApi.levelInfo ? window.PPXpApi.levelInfo() : null; l = window.PPXpApi.getLevel(); if (i && i.xpForNext) p = Math.round(i.xpIntoLevel / i.xpForNext * 100); } catch(e){} return '<div class="fx-lv"><b>' + l + '</b><div>' + line('Level ' + l, p) + '</div></div>'; },
    games:function(){ var G = window.__ppGames, h = ''; if (!G) return h; try { G.list.slice(0, 3).forEach(function(g){ h += '<span>' + G.art(g) + '</span>'; }); } catch(e){ h = ''; } return h ? '<div class="fx-gm">' + h + '</div>' : ''; },
    clicker:function(){ return '<div class="fx-disc"></div>'; },
    pod:function(){ return svg('pod', 38); },
    podai:function(){ return svg('podai', 38); },
    tilt:function(){ return '<div class="fx-tl"><i></i><i></i></div>'; }
  };

  var MENU = 'The player’s menu', BAR = 'The quick bar', MINE = 'Your own player designs';
  var MODS = [
    { id:'eq', name:'Equalizer', group:'Music', tool:1, line:'Shape the sound, with presets', where:[MENU, BAR, 'The Equalizer widget'], hide:['.pw-t-eq', '.pw-add-tile[data-type="eq"]'], more:'Off, the sound plays as it was recorded. Your bands and presets are kept.' },
    { id:'marks', name:'Lyrics and bookmarks', group:'Music', tool:1, line:'Words in time, bookmarks and chapters', where:[MENU, BAR], hide:['.pw-t-bookmarks', '.pw-add-tile[data-type="bookmarks"]'], more:'Off, the button and the bookmarks widget are gone. Saved lyrics and bookmarks are kept.' },
    { id:'speed', name:'Speed and pitch', group:'Music', tool:1, line:'Slower, faster, higher, lower', where:[MENU, BAR, 'The Speed widget'], hide:['.pw-t-speed', '.pw-add-tile[data-type="speed"]'], off:function(){ keepSliders('speed', '#speed-dropdown', 'speed-reset-btn'); }, on:function(){ putSliders('speed'); }, more:'Off, everything plays at normal speed.' },
    { id:'boost', name:'Volume boost', group:'Music', tool:1, line:'Louder than the phone’s maximum', where:[MENU, BAR], off:function(){ var s = $('master-boost-slider'); if (s){ mem('boost', s.value); setRange(s, 100); } }, on:function(){ var v = mem('boost'); if (v) setRange($('master-boost-slider'), v); mem('boost', null); }, more:'Off, songs play at their own volume.' },
    { id:'fx', name:'DJ effects', group:'Music', tool:1, line:'Bass, reverb, echo and more', where:[MENU, BAR], off:function(){ keepSliders('fx', '#fx-dropdown', 'fx-reset-btn'); }, on:function(){ putSliders('fx'); }, more:'Off, all effects are off too. Their settings come back when you switch it on.' },
    { id:'spatial', name:'Headphone space', group:'Music', tool:1, line:'Sound around you on headphones', where:[MENU, BAR], off:function(){ if (window.PPSpatial) window.PPSpatial.close(); }, more:'Makes a version of a song with the instruments placed round you.' },
    { id:'sleep', name:'Sleep timer', group:'Music', tool:1, line:'Stops the music later', where:[MENU, BAR, 'The Sleep timer widget'], hide:['.pw-t-sleeper', '.pw-add-tile[data-type="sleeper"]'], off:function(){ if (api() && api().sleepOff) api().sleepOff(); }, more:'Off, a timer that is running stops too.' },
    { id:'abloop', name:'A-B loop', group:'Music', tool:1, line:'Repeat one part of a song', where:[MENU, BAR], off:function(){ click('ab-clear'); }, more:'Set a start and an end, and that part plays over and over.' },
    { id:'cutter', name:'Clip cutter', group:'Music', tool:1, line:'Save a part of a song or video', where:[MENU, BAR], more:'Cut a clip and keep it as its own file.' },
    { id:'stems', name:'Stems', group:'Smart', tool:1, line:'Vocals, drums and bass apart', where:[MENU, BAR, 'The Stems widget'], hide:['.pw-t-stems', '.pw-add-tile[data-type="stems"]'], more:'Songs that are already split are kept.' },
    { id:'mashup', name:'Mashup', group:'Smart', tool:1, line:'Two songs at once', where:[MENU, BAR], off:function(){ if (window.PPMashup) window.PPMashup.close(); }, more:'The vocals of one song over the music of another.' },
    { id:'bloopy', name:'Bloopy', group:'Smart', line:'Ask for music in words', where:['A button over the app', 'The Bloopy widget'], own:'ppv-chat-on', open:['Bloopy’s settings', settings('ai')], more:'A small helper you can talk to. What he learned is kept while he is off.' },
    { id:'memc', name:'Motion smoothing', group:'Video', tool:1, line:'Smoother movement in videos', where:[MENU, BAR], off:function(){ var m = 'off'; try { m = localStorage.getItem('playerMemcMode') || 'off'; } catch(e){} mem('memc', m); var b = document.querySelector('[data-memc-mode="off"]'); if (b) b.click(); }, on:function(){ var v = mem('memc'), b = v && document.querySelector('[data-memc-mode="' + v + '"]'); if (b) b.click(); mem('memc', null); }, more:'Off, videos play with the frames they have.' },
    { id:'upscale', name:'Picture enhance', group:'Video', tool:1, line:'Sharper, cleaner videos', where:[MENU, BAR], off:function(){ var c = $('enh-apply'), on = !!c && c.classList.contains('on'); mem('upscale', on ? '1' : '0'); if (on) c.click(); }, on:function(){ var c = $('enh-apply'); if (c && mem('upscale') === '1' && !c.classList.contains('on')) c.click(); mem('upscale', null); }, more:'Off, videos show as they are. Your settings are kept.' },
    { id:'cast', name:'Casting', group:'Video', tool:1, line:'Play on a TV or speaker', where:[MENU, BAR], more:'Send what is playing to a Chromecast, or open it in VLC.' },
    { id:'pendulum', name:'Pendulum', group:'Pages', line:'Alarms and a focus timer', where:['Its own tab', 'The Alarm and Focus widgets'], hide:['.pw-t-alarm', '.pw-t-focus', '.pw-t-pendpart', '.pw-add-tile[data-type="alarm"]', '.pw-add-tile[data-type="focus"]', '#pw-lp [data-lp="edit:pendulum"]', '[data-addtab="page:__clock"]'],
      off:function(){ var a = []; try { a = JSON.parse(localStorage.getItem('ppAlarmsV2') || '[]') || []; } catch(e){} if (!Array.isArray(a)) a = a.list || []; if (a.some(function(x){ return x && x.on; })) return 'An alarm is on. Turn it off in Pendulum first, so you don’t miss it.'; }, open:['Open Pendulum', function(){ if (window.PPWidgets) window.PPWidgets.openPage('__clock'); }], more:'Wake up with your music, or work in focused rounds. Your alarms are kept while it is off.' },
    { id:'levels', name:'Progress', group:'Fun', line:'Level, streak and rewards', where:['The level badge', 'Settings, Progress & games', 'The Level widget'], open:['Open Progress', settings('fun')],
      hide:['#ppxp-badge-slot', '#ppxp-expshop-entry-section', '#ppxp-quiz-entry-section', '#ppxp-rank-entry-section', '#pp-marathon-section', '#pp-progress-section', '.pw-t-level', '.pw-add-tile[data-type="level"]'], more:'Off, every level reward is unlocked, and your level keeps counting quietly in case you switch it back on.' },
    { id:'games', name:'Games', group:'Fun', line:'Games, quests and Points', where:['The Games button', 'The Games widgets'], open:['Open Games', function(){ var b = document.querySelector('.pp-games-btn'); if (b) b.click(); }],
      hide:['.pp-games-btn', '[data-pp-games]', '#ppx-toast', '#pgr-fab', '.pw-t-game', '.pw-t-games', '.pw-t-playground', '.pw-add-tile[data-type="game"]', '.pw-add-tile[data-type="games"]', '.pw-add-tile[data-type="playground"]'], more:'Your game saves and Points are kept while it is off.' },
    { id:'clicker', name:'Disc clicker', group:'Fun', tool:1, line:'Tap the disc, build an empire', where:[MENU, BAR, 'A button widget', 'A tab at the side, if you want it (Progress & games)'], open:['Play', function(){ if (window.PPClicker) window.PPClicker.show(); }],
      hide:['#dc-widget', '#dc-sheet', '.settings-section:has(#dc-sidebar-toggle)', '.settings-section:has(#dc-background-earn-toggle)'], more:'Your grooves and everything you own are kept while it is off.' },
    { id:'pod', name:'PressPod', group:'Fun', line:'The app as a small screen and a scroll wheel', where:['Customize'], get:function(){ return !!window.PPPod && window.PPPod.on(); }, set:function(v){ if (window.PPPod) window.PPPod[v ? 'enter' : 'leave'](); }, more:'Switch it on and the app becomes a tiny screen with music and video, and a wheel you turn and press. To come back: Settings, then Leave PressPod.' },
    { id:'podai', name:'AI in PressPod', group:'Fun', line:'Stems, Bloopy and the rest on the small screen', where:['PressPod’s main menu', 'A song’s options in PressPod'], more:'Adds an AI tools menu to PressPod: split songs, mix the parts, write and translate lyrics, tag songs, talk to Bloopy. Switched off, PressPod stays just music and video. The AI in the rest of the app is not changed.' },
    { id:'tilt', name:'Tilt', group:'Fun', line:'Depth when you move the phone', where:['The background and the cover', 'Videos, with their own switch'], own:'pp-plx-toggle', more:'' }
  ];
  var BY = {}; MODS.forEach(function(m){ BY[m.id] = m; });

  // ---------- hiding what is off ----------
  var css = MODS.map(function(m){
    var l = (m.hide || []).slice();
    if (m.tool) l.push('.menu-item:has(> .menu-item-slot[data-slot="' + m.id + '"])', '.menu-item:has([data-slot="' + m.id + '"])', '[data-item-wrapper="' + m.id + '"]');
    return l.length ? l.map(function(s){ return 'html.pp-off-' + m.id + ' ' + s; }).join(',') + '{display:none !important}' : '';
  }).join('\n');
  var st = document.createElement('style'); st.id = 'pp-extras-style'; st.textContent = css; document.head.appendChild(st);

  function own(m){ return m.own ? $(m.own) : null; }
  function isOn(m){ return m.get ? m.get() : m.own ? !!(own(m) && own(m).checked) : window.ppExtra(m.id); }
  function set(m, v){
    if (isOn(m) === v) return true;
    if (m.get){ m.set(v); return true; }
    if (m.own){ var c = own(m); if (!c) return false; c.checked = v; c.dispatchEvent(new Event('change', { bubbles:true })); return true; }
    try {
      if (!v && m.off){ var why = m.off(); if (typeof why === 'string'){ if (window.ppToast) window.ppToast(why); return false; } }
      window.ppExtraSet(m.id, v);
      if (v && m.on) m.on();
    } catch(e){ window.ppExtraSet(m.id, v); }
    if (m.id === 'levels') try { window.PPXpApi.refreshUnlocks(); } catch(e){}
    if (m.tool && window.__ppQuickBar) window.__ppQuickBar.refresh();
    return true;
  }
  // An action, widget or gesture for something that is off says so (pp-widgets.js, runAction)
  window.ppModOff = function(id){ var m = BY[id]; return m && !m.own && !window.ppExtra(id) ? m.name + ' is off. Switch it on in Settings, Features.' : ''; };
  window.PPModules = { list:MODS, isOn:function(id){ return !!BY[id] && isOn(BY[id]); }, set:function(id, v){ return !!BY[id] && set(BY[id], v); }, back:function(){ return up(); }, open:function(id){ if (window.__ppSettings) window.__ppSettings.open('feat'); detail(id); } };

  // ---------- the page ----------
  var sec = null, grid = null, box = null, cur = '', last = 0, filter = 'All', GROUPS = ['Music', 'Video', 'Smart', 'Pages', 'Fun'];
  function sw(m){ return '<label class="settings-switch"><input type="checkbox" data-pp-extra="' + m.id + '" aria-label="' + m.name + '"' + (isOn(m) ? ' checked' : '') + '><span class="settings-switch-track"><span class="settings-switch-thumb"></span></span></label>'; }
  function draw(){
    if (!grid) return;
    var n = MODS.filter(isOn).length;
    var h = '<div class="fx-chips" role="group" aria-label="Show">' + ['All'].concat(GROUPS).map(function(g){ return '<button type="button" data-fx-g="' + g + '"' + (g === filter ? ' class="on" aria-pressed="true"' : '') + '>' + g + '</button>'; }).join('') + '</div><p class="fx-cnt">' + n + ' of ' + MODS.length + ' on. Switching one off never deletes anything.</p>';
    GROUPS.forEach(function(g){
      if (filter !== 'All' && filter !== g) return;
      h += '<h4>' + g + '</h4><div class="fx-grid">' + MODS.filter(function(m){ return m.group === g && (!m.own || own(m)); }).map(function(m){
        return '<div class="fx-card' + (isOn(m) ? '' : ' off') + '" data-fx="' + m.id + '"><button type="button" class="fx-pic" data-fx-open="' + m.id + '" aria-label="About ' + m.name + '">' + PIC[m.id]() + '</button><div class="fx-row"><b data-fx-open="' + m.id + '">' + m.name + '</b>' + sw(m) + '</div></div>'; }).join('') + '</div>';
    });
    grid.innerHTML = h;
  }
  function plxHome(){ ['pp-plx-row', 'pp-plx-video-row'].forEach(function(id){ var r = $(id); if (r && r.parentNode !== sec) sec.appendChild(r); }); }
  function detail(id){
    var m = BY[id]; if (!box) return; plxHome(); cur = m ? id : '';
    var ti = document.querySelector('.pp-sg[data-sg="feat"] > .pp-sg-title span'); if (ti) ti.textContent = m ? m.name : 'Features';
    box.hidden = !m; grid.hidden = !!m; if (!m){ box.innerHTML = ''; draw(); return; }
    box.innerHTML = (id === 'tilt' ? '' : '<div class="fx-hero' + (isOn(m) ? '' : ' off') + '">' + PIC[id]() + '</div><div class="fx-ttl"><div><b>' + m.line + '</b></div>' + sw(m) + '</div><p class="fx-more">' + m.more + '</p>') +
      '<div class="fx-tilt"></div><h4>Where it shows up</h4><ul class="fx-where">' + m.where.map(function(w){ return '<li>' + w + '</li>'; }).join('') + '</ul>' +
      (m.open && isOn(m) ? '<button type="button" class="fx-go" data-fx-go="' + id + '">' + m.open[0] + '</button>' : '');
    if (id === 'tilt') ['pp-plx-row', 'pp-plx-video-row'].forEach(function(r){ if ($(r)) box.querySelector('.fx-tilt').appendChild($(r)); });
    var sb = $('sidebar'); if (sb) sb.scrollTop = 0;
  }
  function build(){
    var pane = $('sidebar-pane-settings'); if ($('pp-extras-section') || !pane) return;
    sec = document.createElement('div'); sec.className = 'settings-section'; sec.id = 'pp-extras-section';
    grid = document.createElement('div'); grid.className = 'fx-page'; box = document.createElement('div'); box.className = 'fx-page'; box.hidden = true;
    sec.appendChild(grid); sec.appendChild(box); draw();
    sec.addEventListener('click', function(e){
      var t = e.target.closest('[data-fx-g],[data-fx-open],[data-fx-go]'); if (!t) return;
      if (t.dataset.fxG){ filter = t.dataset.fxG; draw(); }
      else if (t.dataset.fxOpen){ last = ($('sidebar') || {}).scrollTop || 0; detail(t.dataset.fxOpen); }
      else BY[t.dataset.fxGo].open[1]();
    });
    sec.addEventListener('change', function(e){
      var c = e.target.closest('[data-pp-extra]'); if (!c) return; var m = BY[c.dataset.ppExtra], v = c.checked;
      if (!set(m, v)){ c.checked = isOn(m); return; }
      if (window.ppToast && !m.get) window.ppToast(m.name + (v ? ' on' : ' off'));
      if (cur) detail(cur); else { c.closest('.fx-card').classList.toggle('off', !v); grid.querySelector('.fx-cnt').textContent = MODS.filter(isOn).length + ' of ' + MODS.length + ' on. Switching one off never deletes anything.'; }
    });
    pane.appendChild(sec);
  }
  build();
  // The arrow at the top, and the phone's Back button (pp-back.js), leave a feature's page for the cards first.
  function up(){ if (!cur || !sec || !sec.getClientRects().length) return false; var y = last; detail(''); var sb = $('sidebar'); if (sb) sb.scrollTop = y; return true; }
  document.addEventListener('click', function(e){ if (e.target.closest && e.target.closest('.pp-sg[data-sg="feat"] .pp-sg-back') && up()){ e.preventDefault(); e.stopPropagation(); } }, true);
  // Settings groups (pp-settings-groups.js) picks the section up. Opening it again starts at the cards.
  window.addEventListener('ppsetgroup', function(e){ if (e.detail === 'feat') detail(''); });
  window.addEventListener('pppod', function(){ if (cur) detail(cur); else draw(); });   // PressPod was left: its switch is off again
  root.classList.add('pp-features');
})();
