// ===================== Settings > Layout: the music player's layout =====================
// A tile for each layout (Disc, then everything in window.PPLayouts), the chosen layout's ready-made looks, and its
// own options. It reads and writes the same choices as Layout studio (window.PPStudio, saved in 'ppStudioV1'), so the
// two always agree: a change in one shows in the other. The Layout group (pp-settings-groups.js) holds this section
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
  var bodyEl = sec.querySelector('.pls-body');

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
          return id + ': in ' + (par ? (par.id || par.className || par.tagName) : 'nothing') + ', ' + Math.round(r.height) + 'px' + (el.offsetParent ? '' : ', not shown') + ', ' + el.innerText.length + ' chars';
        });
        var txt = p.innerText.trim().length, kids = p.children.length;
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
  function render0(){
    var S = St(); if (!S){ bodyEl.innerHTML = ''; return; }
    var cur = S.val('aud', 'mode') || 'classic';
    var tiles = layouts().map(function(l){
      return '<button type="button" class="pls-tile' + (l.id === cur ? ' on' : '') + '" data-pls-mode="' + esc(l.id) + '" aria-pressed="' + (l.id === cur) + '">' +
        S.sketch(l.sk) + '<b>' + esc(l.name) + '</b><small>' + esc(l.note) + '</small></button>';
    }).join('');
    // the chosen layout's looks: the presets that set it (Disc: those that set no layout)
    var pre = S.preset('aud'), looks = S.presets('aud').filter(function(p){ return (p.v.mode || 'classic') === cur; });
    var looksHTML = looks.length > 1 ? '<div class="ls-opt"><label>Ready-made looks</label><div class="ls-presets">' + looks.map(function(p){
      return '<button type="button" class="ls-pre' + (p.id === pre ? ' on' : '') + '" data-pls-pre="' + esc(p.id) + '">' + S.sketch(p.sk || []) + '<span>' + esc(p.name) + '</span></button>'; }).join('') + '</div></div>' : '';
    // the options only this layout has (the ones it adds, plus the shared title ones it uses)
    var L = ((window.PPLayouts && window.PPLayouts.list) || []).find(function(x){ return x.id === cur; });
    var own = L ? (L.opts || []).map(function(o){ return o.k; }) : [];
    var opts = [];
    S.opts('aud').forEach(function(p){ p.opts.forEach(function(o){ if (own.indexOf(o.k) >= 0) opts.push(o); }); });
    var optsHTML = opts.map(function(o){
      var v = S.val('aud', o.k);
      return '<div class="ls-opt"><label>' + esc(o.label) + '</label><div class="ls-seg">' + o.c.map(function(c){
        return '<button type="button" data-pls-k="' + esc(o.k) + '" data-pls-v="' + esc(c[0]) + '"' + (c[0] === v ? ' class="on"' : '') + '>' + esc(c[1]) + '</button>'; }).join('') + '</div></div>';
    }).join('');
    bodyEl.innerHTML = '<div class="pls-tiles">' + tiles + '</div>' + looksHTML + optsHTML +
      '<div class="pls-foot"><button type="button" class="settings-toggle-btn" data-pls-studio="1">Every part of the player…</button></div>';
  }
  sec.addEventListener('click', function(e){
    var S = St(), b; if (!S) return;
    if ((b = e.target.closest('[data-pls-mode]'))){
      var to = b.dataset.plsMode;
      // the first look of a layout, so a layout picked here opens as it was designed; its choices from before are kept
      if (to !== S.val('aud', 'mode')) S.setOpt('aud', 'mode', to);
      return;
    }
    if ((b = e.target.closest('[data-pls-pre]'))){ S.usePreset('aud', b.dataset.plsPre); return; }
    if ((b = e.target.closest('[data-pls-k]'))){ S.setOpt('aud', b.dataset.plsK, b.dataset.plsV); return; }
    if (e.target.closest('[data-pls-studio]')){
      // the studio's sheet for the music player, over the player itself when a song is loaded
      var K = window.__ppHomeKit;
      if (K && K.hasTrack() && !K.playerOpen()) K.openPlayer();
      setTimeout(function(){ if (S.lookSheet) S.lookSheet('aud'); }, 350);
    }
  });
  window.addEventListener('ppstudio', render);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', render); else setTimeout(render, 0);
})();
