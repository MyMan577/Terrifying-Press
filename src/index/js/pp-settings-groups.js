// Settings, sorted into groups (styles: pp-settings-groups.css).
// Every .settings-section is moved into the card of its group. Then, by default, Settings opens on a short menu: a search
// box and one row per group. Tapping a group shows just that group, with a back arrow (Back on the phone works too).
// Searching shows the matching settings from every group at once. Layout studio > Settings > Layout can switch back to
// the old single long list. Sections keep their ids and handlers; nothing is rebuilt.
(function(){
  var pane=document.getElementById('sidebar-pane-settings'); if(!pane)return;
  // [key, title, icon, what it holds]
  var GROUPS=[
    ['feat','Features','grid','Turn parts of the app on or off'],
    ['play','Playback & audio','play','Crossfade, sound quality, decoders, where you left off'],
    ['video','Video & subtitles','film','Video player, frame drops, subtitle styling'],
    ['gest','Gestures & controls','hand','Taps, holds and swipes on the player'],
    ['lib','Library & playlists','list','New files, playlists, loudness'],
    ['look','Appearance','brush','Refined look, tab bar, artwork, modes'],
    ['layout','Customize','layers','Every screen, mini player, tab bar, song rows, style'],
    ['ai','Smart features','spark','AI tagging, lyrics, summaries, Bloopy'],
    ['priv','Privacy & internet','shield','Offline mode and everything that goes online'],
    ['notif','Notifications','bell','Reminders, rewards and streaks'],
    ['data','Backup & storage','box','Storage, backups, your progress'],
    ['dl','Downloads','down','AI models and language packs'],
    ['fun','Progress & games','star','Level, streak, rewards and the disc clicker'],
    ['about','Updates & about','info','App updates, error log, credits']];
  var ICON={
    grid:'<rect x="3" y="3" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="2"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="2"/><path d="M17.25 14v6.500M14 17.250h6.500"/>',
    play:'<path d="M7 5l12 7-12 7z"/>',
    film:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 9h18M3 15h18M8 5v4M16 5v4M8 15v4M16 15v4"/>',
    hand:'<path d="M8 13V5.5a1.5 1.5 0 013 0V12m0-1.5v-6a1.5 1.5 0 013 0V12m0-5.5a1.5 1.5 0 013 0V15a6 6 0 01-6 6h-1a6 6 0 01-5-2.7l-2.6-4a1.5 1.5 0 012.4-1.8L8 15"/>',
    list:'<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
    brush:'<path d="M12 3a9 9 0 100 18c1 0 1.5-.7 1.5-1.5 0-.9-.8-1.2-.8-2 0-.8.6-1.5 1.5-1.5H17a4 4 0 004-4c0-5-4-9-9-9z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10.5" cy="7" r="1"/><circle cx="15.5" cy="8" r="1"/>',
    spark:'<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',
    shield:'<path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z"/>',
    bell:'<path d="M6 16V11a6 6 0 0112 0v5l2 2H4z"/><path d="M10 20a2 2 0 004 0"/>',
    box:'<path d="M3 7l9-4 9 4-9 4z"/><path d="M3 7v10l9 4 9-4V7M12 11v10"/>',
    down:'<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
    star:'<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
    info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5h.01"/>',
    layers:'<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/><path d="M3 17.5l9 5 9-5" opacity=".55"/>'};
  var svg=function(n){ return '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(ICON[n]||'')+'</svg>'; };
  var root=null,home=null,list=null,search=null,empty=null,cards={},wraps={};

  function build(){
    if(root&&root.parentNode===pane)return;
    root=document.createElement('div'); root.id='pp-sg-root';
    // the menu
    home=document.createElement('div'); home.id='pp-sg-home';
    home.innerHTML='<label class="pp-sg-search"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>'+
      '<input type="search" id="pp-sg-q" placeholder="Search settings" autocomplete="off" aria-label="Search settings"><button type="button" class="pp-sg-clear" aria-label="Clear search">✕</button></label>'+
      '<div class="pp-sg-list" role="list"></div><div class="pp-sg-empty" hidden>No settings match that.</div>';
    list=home.querySelector('.pp-sg-list'); search=home.querySelector('#pp-sg-q'); empty=home.querySelector('.pp-sg-empty');
    root.appendChild(home);
    GROUPS.forEach(function(g){
      var w=document.createElement('div'); w.className='pp-sg'; w.hidden=true; w.dataset.sg=g[0];
      var t=document.createElement('div'); t.className='pp-sg-title';
      t.innerHTML='<button type="button" class="pp-sg-back" aria-label="Back to all settings"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg></button><span></span>';
      t.querySelector('span').textContent=g[1];
      var c=document.createElement('div'); c.className='pp-sg-card';
      w.appendChild(t); w.appendChild(c); root.appendChild(w);
      cards[g[0]]=c; wraps[g[0]]=w;
      var r=document.createElement('button'); r.type='button'; r.className='pp-sg-row'; r.dataset.go=g[0]; r.setAttribute('role','listitem');
      r.innerHTML='<span class="pp-sg-ic">'+svg(g[2])+'</span><span class="pp-sg-txt"><b></b><small></small></span><span class="pp-sg-chev" aria-hidden="true"></span>';
      r.querySelector('b').textContent=g[1]; r.querySelector('small').textContent=g[3];
      list.appendChild(r);
    });
    pane.appendChild(root);
    wire();
  }

  // A section's name that lasts between versions: its id, or else its first setting's title.
  function key(sec){
    if(sec.id)return sec.id;
    var t=sec.querySelector('.settings-row-title')||sec.querySelector('.settings-section-label');
    return t?'t:'+(t.textContent||'').replace(/\s+/g,' ').trim().slice(0,48):'';
  }
  // The user's own arrangement (Layout studio > Settings > Sections): { place:{key:group}, order:{group:[keys]}, hide:[keys] }
  function arr(){ try{ var a=JSON.parse(localStorage.getItem('ppSettingsArrV1')||'null'); return a&&typeof a==='object'?a:{}; }catch(e){ return {}; } }
  var OLD={credits:'about',adv:'video'};   // groups that were renamed or folded into others
  var A0={};
  function pick(sec){
    var id=sec.id||'';
    if(id==='ppxp-badge-slot')return null;
    if(id==='pp-extras-section')return 'feat';   // Features is a page of its own
    var k=key(sec),pl=A0.place&&A0.place[k]; pl=OLD[pl]||pl;
    if(pl&&cards[pl])return pl;
    var ft=((sec.querySelector('.settings-row-title')||{}).textContent||'').trim();
    var lab=((sec.querySelector('.settings-section-label')||{}).textContent||'').trim();
    if(id==='tutorial-section'||id==='credits-section'||id==='update-section'||id==='errlog-section')return 'about';
    if(id==='privacy-section')return 'priv';
    if(id==='notify-section')return 'notif';
    if(id==='decoding-section'||sec.querySelector('#pp-ass-toggle'))return 'video';
    if(id==='gestures-section'||id==='hold-zones-section'||id==='scrolling-section')return 'gest';
    if(id==='playback-position-section'||id==='audio-quality-section'||id==='leave-section'||sec.querySelector('#xf-mode'))return 'play';
    if(id==='extras-settings-section'||id==='playlists-manager-section'||id==='auto-scan-section'||sec.querySelector('#detailed-mode-toggle')||/^Keep MP3 conversions/.test(ft))return 'lib';
    if(id==='downloads-section')return 'dl';
    if(id==='peq-section'||id==='geq31-section')return 'play';
    if(id==='storage-section'||id==='progress-section')return 'data';
    if(id==='player-layouts-section'||id==='home-layouts-section'||id==='thumbs-section'||id==='tab-headers-section'||/^Retro layout/.test(ft))return 'layout';
    if(id==='ppb-section'||id==='pw-customize-section'||/^Retro layout/.test(ft)||id==='pp-refined-section'||id==='ppxp-accent-section'||id==='pp-modes-section'||/^Tab bar/.test(lab)||/^Sharper artwork/.test(ft))return 'look';
    return 'fun';
  }

  function organize(){
    build(); A0=arr();
    var all=pane.querySelectorAll('.settings-section');
    for(var i=0;i<all.length;i++){
      var s=all[i];
      if(s.parentNode&&s.parentNode.closest&&s.parentNode.closest('.settings-section'))continue;
      var g=pick(s); if(!g)continue;
      if(s.parentNode!==cards[g])cards[g].appendChild(s);
    }
    // Smart features (built by the AI script) is its own group: always open inside it
    var sm=document.getElementById('ppv-smartset');
    if(sm&&sm.parentNode!==cards.ai){ cards.ai.appendChild(sm); }
    if(sm){ var d=sm.querySelector(':scope > details'); if(d&&!d.open)d.open=true; }
    // Backup speed tucked into its own fold
    var bs=document.getElementById('backup-speed-row');
    if(bs&&!bs.closest('.pp-adv-inline')){
      var d2=document.createElement('details'); d2.className='pp-adv pp-adv-inline';
      var sm2=document.createElement('summary'); sm2.textContent='Backup speed'; d2.appendChild(sm2);
      bs.parentNode.insertBefore(d2,bs); d2.appendChild(bs);
    }
    var lo=document.getElementById('player-layouts-section');   // the player's layout leads the Layout card
    if(lo&&lo.parentNode===cards.layout&&cards.layout.firstElementChild!==lo&&!((A0.order||{}).layout||[]).length)cards.layout.insertBefore(lo,cards.layout.firstElementChild);
    var pg=document.getElementById('pp-progress-section');   // Progress leads its card
    if(pg&&pg.parentNode===cards.fun&&cards.fun.firstElementChild!==pg&&!((A0.order||{}).fun||[]).length)cards.fun.insertBefore(pg,cards.fun.firstElementChild);
    var cz=document.getElementById('pw-customize-section');   // Customize leads the Appearance card
    if(cz&&cz.parentNode===cards.look&&cards.look.firstElementChild!==cz&&!((A0.order||{}).look||[]).length)cards.look.insertBefore(cz,cards.look.firstElementChild);
    // the user's order inside each group: only moved when it differs, so this never sets off another pass
    GROUPS.forEach(function(g){
      var want=(A0.order||{})[g[0]]; if(!Array.isArray(want)||!want.length)return;
      var card=cards[g[0]], secs=[].filter.call(card.children,function(x){return x.classList.contains('settings-section');});
      if(!secs.length)return;
      var rank=function(x){ var i=want.indexOf(key(x)); return i<0?1e6+secs.indexOf(x):i; };
      var sorted=secs.slice().sort(function(a,b){return rank(a)-rank(b);});
      if(sorted.every(function(x,i){return x===secs[i];}))return;
      var anchor=secs[secs.length-1].nextSibling;
      sorted.forEach(function(x){ card.insertBefore(x,anchor); });
    });
    var hid=A0.hide||[], every=pane.querySelectorAll('.settings-section');
    // Credits can never be hidden (the licences require them to stay available), even if an older version saved it as hidden.
    for(var j=0;j<every.length;j++){ var on=hid.indexOf(key(every[j]))>=0&&every[j].id!=='credits-section'&&every[j].id!=='pp-extras-section'; if(every[j].classList.contains('ls-sec-hidden')!==on)every[j].classList.toggle('ls-sec-hidden',on); }
    var cr=document.getElementById('credits-section');   // the group holding Credits never folds it away (pp-layout-studio.css)
    GROUPS.forEach(function(g){
      var hc=!!cr&&cards[g[0]].contains(cr); if(wraps[g[0]].classList.contains('pp-sg-credits')!==hc)wraps[g[0]].classList.toggle('pp-sg-credits',hc);
      var has=!!cards[g[0]].querySelector('.settings-section, #ppv-smartset');
      wraps[g[0]].hidden=!has;
      var r=list.querySelector('[data-go="'+g[0]+'"]'); if(r&&r.hidden===has)r.hidden=!has;
    });
    if(q)filter();
  }

  function clamp(){
    var subs=pane.querySelectorAll('.settings-row-text > .settings-row-sub');
    for(var i=0;i<subs.length;i++){
      (function(s){
        if(s.dataset.ppc)return;
        var row=s.closest('.settings-row');
        if(!row||!row.querySelector('.settings-switch,.settings-toggle-btn,select,input'))return;
        if((s.textContent||'').length<90)return;
        s.dataset.ppc='1'; s.classList.add('pp-clamp');
        var b=document.createElement('button'); b.type='button'; b.className='pp-more'; b.textContent='More';
        b.addEventListener('click',function(e){e.stopPropagation();var o=s.classList.toggle('pp-open');b.textContent=o?'Less':'More';});
        s.parentNode.insertBefore(b,s.nextSibling);
      })(subs[i]);
    }
  }

  // ---------- the menu: one group at a time ----------
  var menuOn=function(){ return document.body.getAttribute('data-lss-nav')!=='list'; };
  var cur='', q='';
  function show(g, push){
    cur=g||'';
    if(cur)pane.setAttribute('data-sg-open',cur); else pane.removeAttribute('data-sg-open');
    GROUPS.forEach(function(x){ wraps[x[0]].classList.toggle('pp-sg-on',x[0]===cur); });
    if(push&&cur){ try{ history.pushState({ppSet:cur},''); }catch(e){} }
    var sc=document.getElementById('sidebar'); if(sc)sc.scrollTop=0; pane.scrollTop=0;
    try{ window.dispatchEvent(new CustomEvent('ppsetgroup',{detail:cur})); }catch(e){}
  }
  function back(){ if(history.state&&history.state.ppSet){ history.back(); } else show(''); }
  // which group holds an element (for links that jump to a setting, and for search hits)
  function groupOf(el){ var w=el&&el.closest&&el.closest('#pp-sg-root > .pp-sg'); return w?w.dataset.sg:''; }

  // search: every row whose words match stays; sections and groups with none are hidden
  function norm(s){ return String(s||'').toLowerCase().replace(/\s+/g,' '); }
  function filter(){
    var words=norm(q).trim().split(' ').filter(Boolean), any=false;
    pane.toggleAttribute('data-sg-search',!!words.length);
    var hits=pane.querySelectorAll('.pp-sg-hit, .pp-sg-miss'); for(var i=0;i<hits.length;i++)hits[i].classList.remove('pp-sg-hit','pp-sg-miss');
    if(!words.length){ empty.hidden=true; return; }
    var match=function(t){ t=norm(t); return words.every(function(w){ return t.indexOf(w)>=0; }); };
    GROUPS.forEach(function(g){
      var card=cards[g[0]], gAny=false, gName=match(g[1]);
      [].forEach.call(card.children,function(sec){
        var lab=sec.querySelector('.settings-section-label'), whole=gName||(lab&&match(lab.textContent));
        var rows=sec.querySelectorAll('.settings-row, label.pp-row, .ppv-scope details details');
        var sAny=false;
        if(whole||!rows.length){ sAny=whole||match(sec.textContent); }
        else [].forEach.call(rows,function(r){ var m=match(r.textContent); r.classList.add(m?'pp-sg-hit':'pp-sg-miss'); if(m)sAny=true; });
        sec.classList.add(sAny?'pp-sg-hit':'pp-sg-miss'); if(sAny)gAny=true;
      });
      wraps[g[0]].classList.toggle('pp-sg-miss',!gAny); if(gAny)any=true;
    });
    empty.hidden=any;
  }

  function wire(){
    list.addEventListener('click',function(e){ var r=e.target.closest('[data-go]'); if(!r)return; if(r.dataset.go==='layout'&&window.PPCustomize&&!document.body.classList.contains('pp-lite')){ window.PPCustomize.open(); return; } show(r.dataset.go,true); });   // Customize has the layout sections; they stay in this group too, for search and links
    root.addEventListener('click',function(e){ if(e.target.closest('.pp-sg-back')){ e.stopPropagation(); back(); } });
    var qt=0;
    search.addEventListener('input',function(){ clearTimeout(qt); qt=setTimeout(function(){ q=search.value; filter(); },120); });
    home.querySelector('.pp-sg-clear').addEventListener('click',function(){ search.value=''; q=''; filter(); search.focus(); });
    window.addEventListener('popstate',function(){ if(!(history.state&&history.state.ppSet)&&cur)show(''); });
    // tapping the Settings tab again goes back to the menu
    document.addEventListener('click',function(e){
      var t=e.target.closest&&e.target.closest('[data-sidebar-tab="settings"]'); if(!t||!cur||!pane.getClientRects().length)return;
      setTimeout(back,0);
    },true);
    // anything that moves the focus into a group (a link to a setting, the keyboard) opens that group
    pane.addEventListener('focusin',function(e){ if(!menuOn()||pane.hasAttribute('data-sg-search'))return; var g=groupOf(e.target); if(g&&g!==cur)show(g,true); });
  }

  var busy=false,queued=false;
  function run(){ if(busy)return; busy=true; try{organize();clamp();}catch(e){ if (typeof ppCaught === "function") ppCaught(e); } busy=false; }
  function sched(){ if(queued)return; queued=true; setTimeout(function(){queued=false;run();},30); }
  run(); setTimeout(run,1000); setTimeout(run,3000);
  // Widgets placed in Settings update themselves often; their changes are not new settings, so they don't set off a pass.
  if(window.MutationObserver)new MutationObserver(function(ms){
    if(busy)return;
    for(var i=0;i<ms.length;i++){ var t=ms[i].target; t=t&&t.nodeType===1?t:t&&t.parentElement; if(!t||!t.closest||(!t.closest('.ls-slot')&&!t.closest('#pp-sg-home'))){ sched(); return; } }
  }).observe(pane,{childList:true,subtree:true});
  window.__ppSettings={ up:function(){ if(!cur||!menuOn()||!pane.getClientRects().length)return false; back(); return true; }, key:key, groups:GROUPS, card:function(g){ build(); return cards[OLD[g]||g]; }, wrap:function(g){ build(); return wraps[OLD[g]||g]; }, adv:function(){ return null; }, run:function(){ run(); },
    open:function(target){ build(); var g=typeof target==='string'&&cards[target]?target:groupOf(typeof target==='string'?document.getElementById(target):target); if(g)show(g,true); return !!g; }, home:function(){ show(''); } };
})();
