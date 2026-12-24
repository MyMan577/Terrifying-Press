// ===================== Settings > Layout: the music player's layout =====================
// A drawn tile for each layout (Disc, then everything in window.PPLayouts), a drawing of the player as it is now with
// the chosen layout's ready-made looks, and its own options by part, each choice drawn (pp-blueprint.js). It reads
// and writes the same choices as Layout studio (window.PPStudio, saved in 'ppStudioV1'), so the two always agree: a
// change in one shows in the other. The Layout group (pp-settings-groups.js) holds this section
// together with the other layout settings (Retro layout, Thumbnails, Headers).
(function(){
  'use strict';
  var pane = document.getElementById('sidebar-pane-settings'); if (!pane) return;
  var St = function(){ return window.PPStudio || null; };
  function esc(v){ return String(v == null ? '' : v).replace(/[&<>"']/g, function(c){ return { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]; }); }
  var DISC_SK = [[3,3,18,2,1,'t'],[6,12,24,24,12],[3,42,30,2,1,'a'],[8,47,20,4,2,'t'],[3,54,30,2,1]];

  var sec = document.createElement('div'); sec.className = 'settings-section'; sec.id = 'player-layouts-section';
  sec.innerHTML = '<div class="settings-section-label">Music player layout</div>' +
    '<div class="settings-row-sub" style="margin:-4px 0 10px">How the player looks while a song plays. Each layout keeps its own choices.</div>' +
    '<div class="pls-body"></div>';
  pane.appendChild(sec);
  var bodyEl = sec.querySelector('.pls-body'); if (window.PPChoice) window.PPChoice.watch(bodyEl);

  function layouts(){
    var S = St(); if (!S) return [];
    var mode = (S.opts('aud')[0] || { opts:[] }).opts.find(function(o){ return o.k === 'mode'; });
    var L = (window.PPLayouts && window.PPLayouts.list) || [];
    return mode ? mode.c.map(function(c){ var d = L.find(function(x){ return x.id === c[0]; }); return { id:c[0], name:c[1], note:d ? d.note : 'The disc, with the visualizer round it', sk:d && d.sk ? d.sk : DISC_SK }; }) : [];
  }
  function ppLayLog(t){ try { if (window.ppErrorLog) window.ppErrorLog.add('layout settings', String(t).slice(0, 1500)); } catch(x){} }
  window.__ppLayLog = ppLayLog;
  // Each time Settings opens: if the page or the Layout sections come up empty, note what was there (Settings > Error log).
  (function(){
    var last = 0;
    function check(){
      try {
        var p = document.getElementById('sidebar-pane-settings'); if (!p) return;
        var ids = ['player-layouts-section', 'home-layouts-section', 'thumbs-section', 'tab-headers-section'].map(function(id){
          var el = document.getElementById(id); if (!el) return id + ': missing';
          var r = el.getBoundingClientRect(), par = el.parentElement;
          return id + ': in ' + (par ? (par.id || par.className || par.tagName) : 'nothing') + ', ' + Math.round(r.height) + 'px' + (el.offsetParent ? '' : ', not shown') + ', ' + el.textContent.trim().length + ' chars';
        });
        var txt = p.textContent.trim().length, kids = p.children.length;
        var bad = txt < 50 || ids.some(function(x){ return / missing|, 0 chars/.test(x); });
        if (!bad || Date.now() - last < 20000) return;
        last = Date.now();
        ppLayLog('Settings looked empty or incomplete. Page: ' + kids + ' parts, ' + txt + ' chars; view ' + document.body.getAttribute('data-pl-view') +
          '; retro ' + !document.body.classList.contains('player-layout') + '. ' + ids.join('; '));
      } catch(e){ ppLayLog('Settings check failed: ' + e); }
    }
    new MutationObserver(function(){ if (document.body.getAttribute('data-pl-view') === 'settings') setTimeout(check, 1200); })
      .observe(document.body, { attributes:true, attributeFilter:['data-pl-view'] });
    document.addEventListener('click', function(e){ if (e.target.closest('#sidebar-pane-settings')) setTimeout(check, 1200); }, true);
  })();
  function render(){ try { render0(); } catch(e){ console.warn('[layout settings]', e); bodyEl.innerHTML = ''; ppLayLog('Music player layout section failed: ' + ((e && e.stack) || e)); } }
  var partTab = '';
  function render0(){
    var S = St(); if (!S){ bodyEl.innerHTML = ''; return; }
    var B = window.PPBlueprint && window.PPBlueprint.can('aud') && S.all ? window.PPBlueprint : null;
    var cur = S.val('aud', 'mode') || 'classic', all = layouts(), me = all.find(function(l){ return l.id === cur; }) || all[0] || { name:'', note:'' };
    // each layout as a drawing of the player with that layout's own choices
    var tiles = all.map(function(l){
      var pic = B ? B.draw('aud', S.all('aud', { mode:l.id }), null, 'ls-sk') : '';
      return '<button type="button" class="pls-tile' + (l.id === cur ? ' on' : '') + '" data-pls-mode="' + esc(l.id) + '" aria-pressed="' + (l.id === cur) + '" title="' + esc(l.note) + '">' +
        (pic || S.sketch(l.sk)) + '<b>' + esc(l.name) + '</b></button>';
    }).join('');
    // the chosen layout's looks: the presets that set it (Disc: those that set no layout)
    var pre = S.preset('aud'), looks = S.presets('aud').filter(function(p){ return (p.v.mode || 'classic') === cur; });
    var looksHTML = looks.length > 1 ? '<div class="pls-looks-h">Ready-made looks</div><div class="pls-looks">' + looks.map(function(p){
      return '<button type="button" class="ls-pre' + (p.id === pre ? ' on' : '') + '" data-pls-pre="' + esc(p.id) + '" aria-pressed="' + (p.id === pre) + '">' + (S.preDraw ? S.preDraw('aud', p) : S.sketch(p.sk || [])) + '<span>' + esc(p.name) + '</span></button>'; }).join('') + '</div>' : '';
    // the player as it is now, with its name and looks beside it
    var big = B ? B.draw('aud', S.all('aud'), null, 'pls-big') : '';
    var head = '<div class="pls-now">' + (big ? '<div class="pls-big-wrap">' + big + '</div>' : '') +
      '<div class="pls-now-t"><b>' + esc(me.name) + '</b><small>' + esc(me.note) + '</small>' + looksHTML + '</div></div>';
    // the options only this layout has, by part (an option of the layout's own that only counts with another choice
    // counts only then)
    var L = ((window.PPLayouts && window.PPLayouts.list) || []).find(function(x){ return x.id === cur; });
    var own = L ? (L.opts || []).filter(function(o){ return !o.when || Object.keys(o.when).every(function(k){ return S.val('aud', k) === o.when[k]; }); }) : [];
    var parts = [];
    own.forEach(function(o){ var p = parts.find(function(x){ return x.name === (o.part || 'Layout'); }); if (!p){ p = { name:o.part || 'Layout', opts:[] }; parts.push(p); } p.opts.push(o); });
    if (!parts.some(function(p){ return p.name === partTab; })) partTab = parts.length ? parts[0].name : '';
    var tabs = parts.length > 1 ? '<div class="pls-tabs" role="tablist">' + parts.map(function(p){
      return '<button type="button" role="tab" data-pls-tab="' + esc(p.name) + '" aria-selected="' + (p.name === partTab) + '"' + (p.name === partTab ? ' class="on"' : '') + '>' + esc(p.name) + '<i>' + p.opts.length + '</i></button>'; }).join('') + '</div>' : '';
    var shownPart = parts.find(function(p){ return p.name === partTab; });
    var optsHTML = shownPart ? shownPart.opts.map(function(o){
      var v = S.val('aud', o.k), btn = function(c){ return 'data-pls-k="' + esc(o.k) + '" data-pls-v="' + esc(c) + '"'; };
      if (B) return B.seg('aud', o, v, { btn:btn });
      return '<div class="ls-opt"><label>' + esc(o.label) + '</label><div class="ls-seg">' + o.c.map(function(c){
        return '<button type="button" ' + btn(c[0]) + (c[0] === v ? ' class="on"' : '') + '>' + esc(c[1]) + '</button>'; }).join('') + '</div></div>';
    }).join('') : '';
    // My player: its designs, and the way into its editor, instead of ready-made looks and options
    var mine = cur === 'mine' && window.PPCanvas ? window.PPCanvas.panel : null;
    var top = bodyEl.querySelector('.pls-tiles'), sx = top ? top.scrollLeft : 0;
    bodyEl.innerHTML = '<div class="pls-tiles">' + tiles + '</div>' + head + tabs + (optsHTML ? '<div class="pls-opts">' + optsHTML + '</div>' : '') +
      (mine ? '<div class="pls-mine">' + mine.html() + '</div>' : '') +
      (mine ? '' : '<div class="pls-foot"><button type="button" class="settings-toggle-btn" data-pls-studio="1">Every part of the player…</button></div>');
    var nt = bodyEl.querySelector('.pls-tiles'); if (nt && sx) nt.scrollLeft = sx;
  }
  sec.addEventListener('click', function(e){
    var S = St(), b; if (!S) return;
    if (window.PPCanvas && window.PPCanvas.panel.tap(e, bodyEl, render)) return;
    if ((b = e.target.closest('[data-pls-mode]'))){
      var to = b.dataset.plsMode;
      // the first look of a layout, so a layout picked here opens as it was designed; its choices from before are kept
      if (to !== S.val('aud', 'mode')) S.setOpt('aud', 'mode', to);
      return;
    }
    if ((b = e.target.closest('[data-pls-pre]'))){ S.usePreset('aud', b.dataset.plsPre); return; }
    if ((b = e.target.closest('[data-pls-tab]'))){ partTab = b.dataset.plsTab; render(); return; }
    if ((b = e.target.closest('[data-pls-k]'))){ S.setOpt('aud', b.dataset.plsK, b.dataset.plsV); return; }
    if (e.target.closest('[data-pls-studio]')){
      // the studio's sheet for the music player, over the player itself when a song is loaded
      var K = window.__ppHomeKit;
      if (K && K.hasTrack() && !K.playerOpen()) K.openPlayer();
      setTimeout(function(){ if (S.lookSheet) S.lookSheet('aud'); }, 350);
    }
  });
  ['input', 'change'].forEach(function(n){ sec.addEventListener(n, function(e){ if (window.PPCanvas) window.PPCanvas.panel.field(e, render); }); });
  // Drawn when the section is first near the screen, or soon after the app has opened (pp-extras-boot.js): drawn at start,
  // these pictures were a third of the freeze while the app opened, for a page that is not showing.
  var drawn = false;
  function first(){ drawn = true; render(); }
  window.addEventListener('ppcanvas', function(){ if (drawn) render(); });
  window.addEventListener('ppstudio', function(){ if (drawn) render(); });
  var start = function(){ if (window.ppWhenSeen) window.ppWhenSeen(sec, first); else first(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else setTimeout(start, 0);
})();
