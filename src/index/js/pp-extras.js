// Settings > Downloads > Add-ons: three switches for the optional extras. State and first-run defaults are in
// pp-extras-boot.js (it puts pp-x-nolevels / pp-x-nogames / pp-x-noclicker on <html>); this file hides what each one
// covers and draws the switches. Hiding never deletes anything.
(function(){
  if (!window.ppExtra) return;
  var H = 'html.pp-x-nolevels ', G = 'html.pp-x-nogames ', C = 'html.pp-x-noclicker ';
  var rules = [
    // Levels: the level badge, rank, EXP shop, quizzes and The Marathon, and the level widget
    [H, ['#ppxp-badge-slot', '#ppxp-expshop-entry-section', '#ppxp-quiz-entry-section', '#ppxp-rank-entry-section', '#pp-marathon-section',
         '.pw-t-level', '.pw-add-tile[data-type="level"]']],
    // Games: the Games button and screen, Points and its quest toasts, the Playground button, game widgets
    [G, ['.pp-games-btn', '[data-pp-games]', '#ppx-toast', '#pgr-fab', '.pw-t-game', '.pw-t-games', '.pw-t-playground',
         '.pw-add-tile[data-type="game"]', '.pw-add-tile[data-type="games"]', '.pw-add-tile[data-type="playground"]']],
    // Disc clicker: its tab on the disc, its settings and the portfolio
    [C, ['#dc-widget', '#ppp-entry-section', '.settings-section:has(#dc-sidebar-toggle)', '.settings-section:has(#dc-background-earn-toggle)']]
  ];
  var css = rules.map(function(r){ return r[1].map(function(s){ return r[0] + s; }).join(','); }).join(',') + '{display:none !important}';
  var st = document.createElement('style'); st.id = 'pp-extras-style'; st.textContent = css; document.head.appendChild(st);

  // a small picture for each add-on (also used by pp-parallax.js through window.ppAddonIcon)
  var IC = {
    levels: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
    games: '<path d="M7.6 7h8.8a4.6 4.6 0 014.5 3.8l.8 4.4a2.4 2.4 0 01-4.2 2l-1.9-2.2H8.4l-1.9 2.2a2.4 2.4 0 01-4.2-2l.8-4.4A4.6 4.6 0 017.6 7z"/><path d="M8 10v3M6.5 11.5h3"/><circle cx="16" cy="11" r=".6"/>',
    clicker: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/><path d="M12 3a9 9 0 016.4 2.6"/>',
    parallax: '<rect x="7" y="3" width="10" height="18" rx="2"/><path d="M3 9l-1.5 3L3 15M21 9l1.5 3L21 15"/>',
    video: '<rect x="3" y="6" width="13" height="12" rx="2"/><path d="M16 10l5-3v10l-5-3z"/>'
  };
  window.ppAddonIcon = function(k){ return '<span class="ppx-ico ppx-ico-' + k + '"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (IC[k] || '') + '</svg></span>'; };
  var ITEMS = [
    ['levels', 'Levels and rewards', 'Your level, streak, rank, EXP shop and the quizzes. With this off, every level reward (EQ presets, backgrounds, accent colour and the rest) is unlocked, and your level keeps counting quietly in case you turn it back on.'],
    ['games', 'Games and Points', 'The Games screen with its ten games, Press Play Points and the Points shop. Your game saves and Points are kept while it is off.'],
    ['clicker', 'Disc clicker', 'The clicker game on the disc and its portfolio. Its progress is kept while it is off.']
  ];
  function build(){
    if (document.getElementById('pp-extras-section')) return;
    var pane = document.getElementById('sidebar-pane-settings'); if (!pane) return;
    var sec = document.createElement('div'); sec.className = 'settings-section'; sec.id = 'pp-extras-section';
    var h = '<div class="settings-section-label">Add-ons</div>' +
      '<div class="settings-row-sub ppx-intro">Optional extras. Switch on the ones you want; switching one off only hides it and never deletes progress.</div>';
    ITEMS.forEach(function(it){
      h += '<div class="settings-row ppx-tile">' + window.ppAddonIcon(it[0]) + '<div class="settings-row-text"><div class="settings-row-title"></div><div class="settings-row-sub"></div></div>' +
        '<label class="settings-switch"><input type="checkbox" data-pp-extra="' + it[0] + '"><span class="settings-switch-track"><span class="settings-switch-thumb"></span></span></label></div>';
    });
    sec.innerHTML = h;
    var rows = sec.querySelectorAll('.settings-row');
    ITEMS.forEach(function(it, i){
      rows[i].querySelector('.settings-row-title').textContent = it[1];
      rows[i].querySelector('.settings-row-sub').textContent = it[2];
      var cb = rows[i].querySelector('input');
      cb.checked = window.ppExtra(it[0]);
      cb.addEventListener('change', function(){
        window.ppExtraSet(it[0], cb.checked);
        try { if (window.PPXpApi && window.PPXpApi.refreshUnlocks) window.PPXpApi.refreshUnlocks(); } catch(e){ if (typeof ppCaught === 'function') ppCaught(e); }
        try { if (window.ppToast) window.ppToast(it[1] + (cb.checked ? ' on' : ' off: hidden, nothing deleted')); } catch(e){}
      });
    });
    pane.appendChild(sec);
  }
  build();
  // Settings groups (pp-settings-groups.js) picks the section up and files it under Appearance & layout.
})();
