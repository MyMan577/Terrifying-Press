// ===================== Customize > Loading screen =====================
// Picks the scene the loading screen plays (pp-loader-scenes.js draws it at start-up, before the app's own code runs).
// Each choice is shown as a small live screen; "Preview" plays the real one full screen. Saved in localStorage 'ppLoaderAnim'.
(function(){
  'use strict';
  if (window.__ppAlarmPage) return;
  var KEY = 'ppLoaderAnim', LIST = window.__ppLdScenes || [['classic','Classic bars']];
  function cur(){ try { return localStorage.getItem(KEY) || 'classic'; } catch(e){ return 'classic'; } }
  function setCur(v){ try { if (v === 'classic') localStorage.removeItem(KEY); else localStorage.setItem(KEY, v); } catch(e){ if (typeof ppCaught === 'function') ppCaught(e); } }
  function esc(v){ return String(v == null ? '' : v).replace(/[&<>"']/g, function(c){ return { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]; }); }
  var X = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>';
  var ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="2" width="14" height="20" rx="3"/><path d="M9 15l2-3 2 2 2-4"/></svg>';

  var el = document.createElement('div'); el.id = 'ldp'; el.hidden = true;
  el.innerHTML = '<div class="pw-sheet-card" role="dialog" aria-label="Loading screen"><div class="pw-sheet-head"><b>Loading screen</b><button type="button" class="pw-sheet-x" data-ldp="x" aria-label="Close">' + X + '</button></div>' +
    '<div class="ldp-body"><div class="ldp-grid"></div>' +
    '<div class="ldp-foot"><button type="button" class="settings-toggle-btn" data-ldp="preview">Preview full screen</button></div>' +
    '<p class="ls-note">The scene plays over your app background when Customize &gt; App background has Everywhere on. It shows the next time the app starts.</p></div></div>';
  document.body.appendChild(el);
  var grid = el.querySelector('.ldp-grid');

  // The app background, as the loading screen paints it (pp-loader-scenes.js)
  function paintBg(node){
    try { var cu = JSON.parse(localStorage.getItem('playerUICustomization') || 'null'); if (window.__ppBootBg) window.__ppBootBg(node, cu && cu.app); } catch(e){}
  }
  function render(){
    var c = cur();
    grid.innerHTML = LIST.map(function(s){
      var inner = s[0] === 'classic' ? '<div class="ldp-classic"><i></i><i></i><i></i><i></i></div>' :
        s[0] === 'random' ? '<div class="ldp-rand">?</div>' : '<div class="pp-ldx">' + (window.__ppLdScene ? window.__ppLdScene(s[0]) : '') + '</div>';
      return '<button type="button" class="ldp-t' + (s[0] === c ? ' on' : '') + '" data-v="' + s[0] + '" aria-pressed="' + (s[0] === c) + '"><div class="ldp-scr">' + inner +
        (s[0] === 'random' ? '' : '<div class="ldp-name">Press Play</div>') + '</div><span>' + esc(s[1]) + '</span></button>';
    }).join('');
    grid.querySelectorAll('.ldp-scr').forEach(paintBg);
  }
  function open(){
    var cs = getComputedStyle(document.body); el.style.fontFamily = cs.fontFamily; el.style.color = cs.color;
    var ov = document.getElementById('customize-modal-overlay'); if (ov) ov.classList.remove('open');
    el.hidden = false; render();
  }
  function close(){ el.hidden = true; grid.innerHTML = ''; }   // the live previews stop with the sheet
  // The real loading screen, played full screen for a few seconds (tap to end it sooner)
  function preview(){
    var pick = window.__ppLdPick ? window.__ppLdPick() : 'classic';
    var old = document.getElementById('pp-loader'); if (old) old.remove();
    var l = document.createElement('div'); l.id = 'pp-loader';
    l.innerHTML = '<div class="pp-ldx" aria-hidden="true">' + (pick !== 'classic' && window.__ppLdScene ? window.__ppLdScene(pick) : '') + '</div>' +
      '<div class="pp-ld-bars"><i></i><i></i><i></i><i></i><i></i></div><div class="pp-ld-title">Press Play Media</div><div class="pp-ld-sub">Preview: tap to close</div>';
    if (pick !== 'classic') l.setAttribute('data-ldx', pick);
    paintBg(l);
    document.body.appendChild(l);
    var gone = false, end = function(){ if (gone) return; gone = true; l.classList.add('done'); setTimeout(function(){ if (l.parentNode) l.remove(); }, 450); };
    l.addEventListener('click', end); setTimeout(end, 4500);
  }
  el.addEventListener('click', function(e){
    var b;
    if (e.target === el){ close(); return; }
    if ((b = e.target.closest('[data-ldp]'))){ if (b.dataset.ldp === 'x') close(); else preview(); return; }
    if ((b = e.target.closest('.ldp-t'))){ setCur(b.dataset.v); grid.querySelectorAll('.ldp-t').forEach(function(t){ var on = t === b; t.classList.toggle('on', on); t.setAttribute('aria-pressed', on); }); }
  });
  window.addEventListener('keydown', function(e){ if (e.key === 'Escape' && !el.hidden) close(); });

  // The way in: a button in Settings > Customize, next to Theme, Layout and the rest
  function gridButton(){
    var g = document.querySelector('#pw-customize-section .pw-cz-grid'); if (!g || g.querySelector('[data-ldp-open]')) return;
    var b = document.createElement('button'); b.type = 'button'; b.className = 'pw-cz'; b.dataset.ldpOpen = '1';
    b.innerHTML = ICON + '<span>Loading</span>'; g.appendChild(b);
  }
  document.addEventListener('click', function(e){ if (e.target.closest && e.target.closest('[data-ldp-open]')) open(); });
  function watch(){
    gridButton();
    var pane = document.getElementById('sidebar-pane-settings');
    if (pane && typeof MutationObserver === 'function'){ var t = 0; new MutationObserver(function(){ clearTimeout(t); t = setTimeout(gridButton, 80); }).observe(pane, { childList:true }); }
    setTimeout(gridButton, 1800);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watch); else watch();
  window.PPLoaderStudio = { open: open, close: close, preview: preview };
})();
