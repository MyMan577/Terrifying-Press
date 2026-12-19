// Settings > Appearance & layout > Add-ons: three switches for the optional extras. State and first-run defaults are in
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
  css += '#pp-extras-section .settings-row+.settings-row{margin-top:12px}';
  var st = document.createElement('style'); st.id = 'pp-extras-style'; st.textContent = css; document.head.appendChild(st);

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
      '<div class="settings-row-sub" style="margin-bottom:10px">Optional extras. Switch on the ones you want; switching one off only hides it and never deletes progress.</div>';
    ITEMS.forEach(function(it){
      h += '<div class="settings-row"><div class="settings-row-text"><div class="settings-row-title"></div><div class="settings-row-sub"></div></div>' +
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
