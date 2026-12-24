// Settings > Progress & games: one screen for level, rank, XP, streak and the next reward, with the ways to earn more under
// it. The EXP shop, quiz, ranks and The Marathon still build their own entries (they open their windows); those entries are
// kept out of sight and pressed from here. Read only: levels, streak and prices live in main/32 to 36.
(function(){
  var pane = document.getElementById('sidebar-pane-settings'); if (!pane || !window.PPXpApi || !window.PPXpApi.page) return;
  var $ = function(id){ return document.getElementById(id); };
  var IC = {
    bolt:'<path d="M13 3L5 14h6l-1 7 8-11h-6z"/>', ask:'<circle cx="12" cy="12" r="9"/><path d="M9.500 9.500a2.500 2.500 0 115 .3c0 1.700-2.500 2-2.500 3.700M12 16.800h.01"/>', flag:'<path d="M5 21V4h12l-2.500 4L17 12H5"/>',
    star:'<path d="M12 4l2.500 5.200 5.500.8-4 4 1 5.600-5-2.700-5 2.700 1-5.600-4-4 5.500-.8z"/>', flame:'<path d="M12 21a6.500 6.500 0 006.500-6.500c0-5-5-6-4.500-11.500-4 2-5 5-4.500 8-1.500 0-2-1.500-2-2.500-1.500 2-2 4-2 6A6.500 6.500 0 0012 21z"/>', tick:'<path d="M6 12.500l4 4 8-9"/>'
  };
  function svg(k, s){ return '<svg viewBox="0 0 24 24" width="' + s + '" height="' + s + '" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + IC[k] + '</svg>'; }
  function num(n){ return Math.round(n).toLocaleString('en-US'); }
  function ls(k){ try { return localStorage.getItem(k); } catch(e){ return null; } }
  // tile: [name, icon, its entry in Settings, the line under the name]
  var TILES = [
    ['XP boosts', 'bolt', 'ppxp-expshop-open-row', function(p){ return p.boost > 1 ? '×' + +p.boost.toFixed(2) + ' XP right now' : p.afford ? p.afford + ' you can afford' : 'Bought with grooves'; }],
    ['Quiz', 'ask', 'ppxp-quiz-open-row', function(){ var b = ls('ppxpQuizBestV2'); return b ? 'Best: ' + b + '%' : 'Over 70% earns more XP'; }],
    ['The Marathon', 'flag', 'pp-marathon-row', function(){ var b = parseInt(ls('ppMarathonBestV1') || '0', 10); return b ? 'Best: ' + b + '%' : '30 quick questions'; }],
    ['Rewards', 'star', 'ppxp-view-rank-row', function(p){ return p.rewards.filter(function(r){ return r.level <= p.level; }).length + ' of ' + p.rewards.length + ' unlocked'; }]
  ];
  var sec = document.createElement('div'); sec.className = 'settings-section'; sec.id = 'pp-progress-section'; pane.appendChild(sec);
  var sig = '';
  function draw(){
    var p = window.PPXpApi.page(), pct = Math.min(100, p.into / p.need * 100);
    var next = p.rewards.filter(function(r){ return r.level > p.level; })[0], prev = p.rewards.filter(function(r){ return r.level <= p.level; }).pop();
    // this week, Monday first; the day numbers are the streak's own (local days)
    var dow = (new Date().getDay() + 6) % 7, names = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'], week = '', from = p.lastDay - p.streak + 1, alive = p.today - p.lastDay <= 2;
    for (var i = 0; i < 7; i++){ var d = p.today - dow + i, on = p.streak > 0 && alive && d >= from && d <= p.lastDay; week += '<li class="' + (on ? 'on' : '') + (i === dow ? ' now' : '') + '" aria-label="' + names[i] + (on ? ', listened' : '') + '"><i>' + (on ? svg('tick', 15) : '') + '</i>' + names[i][0] + '</li>'; }
    var h = '<div class="pg-hero"><div class="pg-ring" style="--p:' + pct.toFixed(1) + '"><b>' + p.level + '</b><small>level</small></div><div><b class="pg-rank">' + p.rank + '</b><small>' + num(p.into) + ' of ' + num(p.need) + ' XP</small>' +
      '<span class="pg-fire' + (p.streak && alive ? '' : ' no') + '">' + svg('flame', 18) + (p.streak && alive ? p.streak + ' day streak' : 'No streak yet') + '</span></div></div><ul class="pg-week">' + week + '</ul>' +
      (p.streak && alive ? '<p class="pg-p">' + (p.lastDay === p.today ? 'Today counts already. ' : 'Listen today to keep it going. ') + 'Your streak gives ' + Math.round((p.streakMult - 1) * 100) + '% more XP. Best: ' + p.best + (p.best === 1 ? ' day.' : ' days.') + '</p>' : '<p class="pg-p">Listen on two days in a row to start one. It gives you more XP every day.</p>');
    if (next){
      var a = prev ? prev.level : 1, w = Math.max(3, Math.min(100, (p.level + pct / 100 - a) / (next.level - a) * 100));
      h += '<h4>Next reward</h4><button type="button" class="pg-next" data-pg="ppxp-view-rank-row"><span class="pg-sw" style="background:' + (next.c1 ? 'linear-gradient(135deg,' + next.c1 + ',' + next.c2 + ')' : 'conic-gradient(#ff7d7d,#f5b35c,#8ee07a,#6ee7d0,#6aa8ff,#c28bff,#ff7d7d)') + '"></span><span class="pg-nt"><b>' + next.desc + '</b><small>At level ' + next.level + '</small><s><i style="width:' + w.toFixed(1) + '%"></i></s></span></button>';
    }
    h += '<div class="pg-tiles">' + TILES.filter(function(t){ return $(t[2]); }).map(function(t){ return '<button type="button" data-pg="' + t[2] + '">' + svg(t[1], 24) + '<b>' + t[0] + '</b><small>' + t[3](p) + '</small></button>'; }).join('') + '</div>';
    if (h !== sig){ sig = h; sec.innerHTML = h; }
  }
  sec.addEventListener('click', function(e){ var b = e.target.closest('[data-pg]'), r = b && $(b.dataset.pg); if (r) r.click(); });
  function soon(){ setTimeout(draw, 0); }
  window.addEventListener('ppsetgroup', function(e){ if (e.detail === 'fun') draw(); });
  document.addEventListener('click', function(e){ if (sec.getClientRects().length && e.target.closest && e.target.closest('[id^="ppxp-"], #pp-mar-overlay')) soon(); });   // a window opened from here was closed or used
  draw();
  // The level badge at the top of Settings opens this screen.
  var slot = $('ppxp-badge-slot'); if (slot) slot.addEventListener('click', function(){ if (window.__ppSettings) window.__ppSettings.open('fun'); });
})();
