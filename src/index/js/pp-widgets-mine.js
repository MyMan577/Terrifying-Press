  // ===================== things people make: their own buttons and their own widgets =====================
  // Buttons (window.PPMyButtons): one tap does several things. Each is one of the app's actions (ACTIONS), named "my" and
  // letters only, so everything that can run an action can have it: the Button widget, Shortcuts, a tap or a hold on any
  // widget, tabs, the hold wheel. Its steps run in pp-buttons.js, which also has the pages that make them.
  //   ppButtonsV1  { list:[{ id, name, icon, color, bar, steps:[{ k, v, wait, slow }] }] }     wait: seconds before the step
  // Widgets (window.PPMaker): parts put anywhere on a card, drawn here and made in pp-maker.js.
  //   ppMakerV1    { list:[{ id, name, h, bg:{ t, c1, c2, img, dim }, items:[{ id, k, x, y, w, h, ... }] }] }
  // x, y, w and h are in units of a card 340 wide; it is drawn with container units, so it is the same at any width.
  var MB_KEY = 'ppButtonsV1', MK_KEY = 'ppMakerV1';
  function mineRd(k){ try { var d = JSON.parse(localStorage.getItem(k) || 'null'); return d && Array.isArray(d.list) ? d : { list:[] }; } catch(e){ return { list:[] }; } }
  function mineId(){ var s = 'my'; for (var i = 0; i < 7; i++) s += String.fromCharCode(97 + Math.floor(Math.random() * 26)); return s; }
  function mineTxt(v, n){ return typeof v === 'string' ? v.slice(0, n) : ''; }
  function mineNum(v, a, b, d){ v = +v; return isFinite(v) ? Math.max(a, Math.min(b, v)) : d; }
  function mineWr(k, d){ try { localStorage.setItem(k, JSON.stringify(d)); return true; } catch(e){ toast('There is no room left to save that.'); return false; } }

  // ---------- buttons ----------
  function mbClean(b){
    if (!b || !/^my[a-z]{1,12}$/.test(b.id)) return null;
    return { id:b.id, name:mineTxt(b.name, 24) || 'My button', icon:ICON_CHOICES.indexOf(b.icon) >= 0 ? b.icon : 'bolt', color:okCol(b.color), bar:!!b.bar, steps:(Array.isArray(b.steps) ? b.steps : []).slice(0, 30).filter(function(s){ return s && /^[a-z]{1,12}$/.test(s.k); }).map(function(s){
      var o = { k:s.k }; if (typeof s.v === 'number' && isFinite(s.v)) o.v = s.v; else if (typeof s.v === 'string') o.v = s.v.replace(/[<>"]/g, '').slice(0, 80);
      if (+s.wait > 0) o.wait = Math.min(43200, Math.round(+s.wait)); if (+s.slow > 0) o.slow = Math.min(60, Math.round(+s.slow)); return o; }) };
  }
  var MB = mineRd(MB_KEY).list.map(mbClean).filter(Boolean);
  function mbActions(){
    Object.keys(ACTIONS).forEach(function(k){ if (/^my[a-z]+$/.test(k) && ACTIONS[k].mine) delete ACTIONS[k]; });
    MB.forEach(function(b){ ACTIONS[b.id] = { label:b.name, icon:b.icon, mine:b, run:function(){ if (window.PPButtons) window.PPButtons.run(b.id); } }; });
    var l = MB.map(function(b){ return { id:b.id, name:b.name, svg:svg(b.icon), bar:b.bar, run:function(){ runAction(b.id); } }; });
    window.__ppMine = l;   // for the parts of the app that start later
    if (window.__ppGestures) window.__ppGestures.mine(l);
    if (window.__ppQuickBar && window.__ppQuickBar.mine) window.__ppQuickBar.mine(l);
    window.dispatchEvent(new CustomEvent('ppbuttons'));
  }
  mbActions();
  function mbStore(quiet){ var ok = mineWr(MB_KEY, { list:MB }); mbActions(); if (!quiet) refreshAll(); document.dispatchEvent(new Event('ppmaker')); return ok; }
  // Is a button on a screen, and put it there or take it off. The player is My player's design while that is on.
  function mbZones(where){ return where === 'player' ? ['player', 'player-top'] : [where]; }
  function mbOn(id, where){
    if (where === 'bar'){ var Q = window.__ppQuickBar; return !!Q && Q.picked().indexOf(id) >= 0; }
    var is = function(it){ return it.type === 'action' && it.o && it.o.action === id; };
    if (where === 'player' && cvOn2()){ var d = cvCur(); return [d.up, d.side].some(function(a){ return !!a && a.items.some(is); }); }
    if (where === 'tab') return tabList().some(function(t){ return t.type === 'action' && t.action === id; });
    return mbZones(where).some(function(z){ return (L.zones[z] || []).some(function(it){ return is(it) || (it.kids || []).some(is); }); });
  }
  function cvOn2(){ return body.getAttribute('data-lsa-mode') === 'mine'; }
  function mbOff(id, where){
    var not = function(it){ return !(it.type === 'action' && it.o && it.o.action === id); };
    if (where === 'tab'){ if (L.tabs) L.tabs = L.tabs.filter(function(t){ return !(t.type === 'action' && t.action === id); }); return; }
    if (where === 'player' || !where) cvLoad().designs.forEach(function(d){ if (!where || d === cvCur()) [d.up, d.side].forEach(function(a){ if (a) a.items = a.items.filter(not); }); });
    (where ? mbZones(where) : Object.keys(L.zones)).forEach(function(z){ if (!L.zones[z]) return; L.zones[z] = L.zones[z].filter(not); L.zones[z].forEach(function(it){ if (it.kids) it.kids = it.kids.filter(not); }); });
  }
  function mbPlace(id, where, on){
    if (where === 'bar'){
      var b = MB.find(function(x){ return x.id === id; }), Q = window.__ppQuickBar; if (!b || !Q) return; if (on){ b.bar = true; mbStore(true); if (Q.picked().indexOf(id) < 0) Q.toggle(id); } else { if (Q.picked().indexOf(id) >= 0) Q.toggle(id); b.bar = false; mbStore(true); }
      return;
    }
    remember();
    if (!on) mbOff(id, where);
    else if (where === 'tab'){ L.tabs = L.tabs || tabsDefault(); L.tabs.splice(Math.max(0, L.tabs.length - 1), 0, { id:uid(), type:'action', action:id }); }
    else if (where === 'player' && cvOn2()){
      var d = cvCur(); [d.up, d.side].forEach(function(a){ if (!a) return; var w = 58, h = 58, spots = [], x, y;
        for (y = a.rh - h - 20; y > 60; y -= 14) for (x = a.rw - w - 14; x > 10; x -= 14) spots.push([x, y]);
        var free = spots.find(function(p){ return !a.items.some(function(q){ return !q.hide && q.type !== 'p-shape' && q.x < p[0] + w && q.x + q.w > p[0] && q.y < p[1] + h && q.y + q.h > p[1]; }); }) || [a.rw - w - 14, 60];
        a.items.push({ id:uid(), type:'action', o:{ action:id, look:'icon' }, x:free[0], y:free[1], w:w, h:h }); });
    }
    else zoneItems(where, true).push({ id:uid(), type:'action', w:'half', o:{ action:id } });
    save(); cvStore(); refreshAll(); if (cvOn2()) cvRender();
  }
  window.PPMyButtons = {
    list:function(){ return MB; }, get:function(id){ return MB.find(function(b){ return b.id === id; }) || null; }, clean:mbClean, icons:ICON_CHOICES, icon:svg,
    add:function(b){ b = mbClean(Object.assign({}, b, { id:mineId() })); MB.push(b); mbStore(); return b; },
    save:mbStore,
    remove:function(id){ if (window.__ppGestures) window.__ppGestures.drop(id); remember(); mbOff(id, ''); mbOff(id, 'tab'); MB = MB.filter(function(b){ return b.id !== id; }); save(); cvStore(); mbStore(); if (cvOn2()) cvRender(); },
    on:mbOn, place:mbPlace
  };

  // ---------- widgets: what a part can show ----------
  function mkHours(ms){ var m = Math.round(ms / 60000); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + m % 60 + ' min' : ''); }
  function mkXp(){ return window.PPXpApi || null; }
  // name, picture, group, what the empty app shows in the maker, what it shows now
  var MK_LIVE = {
    title:['Song title', 'music', 'The song', 'Song title', function(s){ return s.has ? s.t.title || '' : 'Nothing playing'; }],
    artist:['Artist', 'user', 'The song', 'Artist', function(s){ var a = s.has ? s.t.artist || '' : ''; return a === 'Unknown artist' || a === 'Video' ? '' : a; }],
    album:['Album', 'library', 'The song', 'Album', function(s){ return s.has ? s.t.album || '' : ''; }],
    pos:['Time played', 'clock', 'The song', '1:12', function(s, m){ return s.has ? fmtT(m.t) : ''; }],
    left:['Time left', 'history', 'The song', '-2:31', function(s, m){ return s.has && m.d ? '-' + fmtT(m.d - m.t) : ''; }],
    len:['Length', 'clock', 'The song', '3:43', function(s, m){ return s.has && m.d ? fmtT(m.d) : ''; }],
    next:['What is next', 'queue', 'The song', 'Next song', function(s){ var i = s.has && s.W ? s.W.upNext(1)[0] : null, t = i != null ? s.A.tracks()[i] : null; return t ? t.title : ''; }],
    plays:['Times played', 'chart', 'You', '42', function(s){ var p = s.has && (portfolio().trackPlays || {})[s.t.dbId]; return s.has ? String(p && p.count || 0) : ''; }],
    today:['Listened today', 'headphones', 'You', '1 h 20 min', function(s){ return mkHours(((portfolio().x || {}).dayMs || {})[dayKey(s.now)] || 0); }],
    most:['Most played song', 'star', 'You', 'Song title', function(s){ var p = portfolio().trackPlays || {}, m = byDbId(), b = Object.keys(p).filter(function(k){ return m.has(k); }).sort(function(x, y){ return (p[y].count || 0) - (p[x].count || 0); })[0]; return b ? s.A.tracks()[m.get(b)].title : 'Nothing yet'; }],
    mostn:['Plays of that song', 'chart', 'You', '42 times', function(){ var p = portfolio().trackPlays || {}, m = byDbId(), b = Object.keys(p).filter(function(k){ return m.has(k); }).reduce(function(n, k){ return Math.max(n, p[k].count || 0); }, 0); return b ? plural(b, 'time') : ''; }],
    level:['Level', 'trophy', 'You', 'Level 7', function(){ var X = mkXp(); return X && X.getLevel ? 'Level ' + X.getLevel() : ''; }],
    streak:['Streak', 'fire', 'You', '5 days', function(){ var X = mkXp(), k = X && X.getStreak ? X.getStreak() : null; return k ? plural(k.days || 0, 'day') : ''; }],
    time:['Time', 'clock', 'The phone', '21:40', function(s){ return s.now.toLocaleTimeString([], { hour:'numeric', minute:'2-digit' }).replace(/\s?[AP]M$/i, ''); }],
    day:['Day', 'sun', 'The phone', 'Thursday', function(s){ return s.now.toLocaleDateString([], { weekday:'long' }); }],
    date:['Date', 'page', 'The phone', 'December 24', function(s){ return s.now.toLocaleDateString([], { month:'long', day:'numeric' }); }],
    batt:['Battery', 'bolt', 'The phone', '80%', function(){ var p = window.PPSetups && PPSetups.phone ? PPSetups.phone() : null; return p && p.batt != null ? Math.round(p.batt) + '%' : ''; }],
    buds:['Connected headphones', 'headphones', 'The phone', 'Galaxy Buds', function(){ var p = window.PPSetups && PPSetups.phone ? PPSetups.phone() : null; return p && p.out ? p.out : ''; }]
  };
  var MK_KINDS = { text:'Text', pic:'Picture', shape:'Shape', live:'Live info', bar:'Progress', viz:'Visualizer', btn:'Button' }, MK_W = 340;
  var MK_FONTS = function(f){ var F = window.__ppFonts; return f && F ? F.css(f) : ''; };
  function mkColor(c){ return c === 'accent' ? 'var(--accent)' : c === 'dim' ? 'var(--text-dim)' : c === 'cover' ? 'var(--mk-ink, var(--accent))' : c === 'white' ? '#fff' : okCol(c) || 'var(--text)'; }
  function mkCleanItem(i){
    if (!i || !MK_KINDS[i.k]) return null;
    var o = { id:typeof i.id === 'string' && /^\w{1,20}$/.test(i.id) ? i.id : uid(), k:i.k, x:mineNum(i.x, -300, 340, 20), y:mineNum(i.y, -300, 460, 20), w:mineNum(i.w, 8, 680, 120), h:mineNum(i.h, 2, 900, 30) };
    if (i.src && (MK_LIVE[i.src] || i.src === 'cover' || i.src === 'own')) o.src = i.src;
    if (i.text != null) o.text = mineTxt(i.text, 300); if (okImg(i.img)) o.img = i.img;
    if (/^(accent|dim|cover|white|text)$/.test(i.c) || okCol(i.c)) o.c = i.c;
    if (/^(center|right)$/.test(i.al)) o.al = i.al; if (i.b) o.b = 1; if (typeof i.f === 'string' && /^[\w-]{1,24}$/.test(i.f)) o.f = i.f;
    if (/^(round|circle|line)$/.test(i.form)) o.form = i.form; if (i.r != null) o.r = mineNum(i.r, 0, 200, 14); if (i.op != null) o.op = mineNum(i.op, 5, 100, 100);
    if (/^(bars|mirror|line|dots)$/.test(i.look)) o.look = i.look; if (typeof i.act === 'string' && /^\w{1,24}$/.test(i.act)) o.act = i.act;
    if (ICON_CHOICES.indexOf(i.icon) >= 0) o.icon = i.icon; if (i.solid) o.solid = 1;
    return o;
  }
  function mkClean(m){
    if (!m || !/^my[a-z]{1,12}$/.test(m.id)) return null; var b = m.bg || {};
    return { id:m.id, name:mineTxt(m.name, 24) || 'My widget', h:mineNum(m.h, 40, 460, 130), bg:{ t:/^(plain|cover|color|grad|image|none)$/.test(b.t) ? b.t : 'plain', c1:okCol(b.c1), c2:okCol(b.c2), img:okImg(b.img), dim:mineNum(b.dim, 0, 90, 35) },
      items:(Array.isArray(m.items) ? m.items : []).slice(0, 40).map(mkCleanItem).filter(Boolean) };
  }
  var MK = mineRd(MK_KEY).list.map(mkClean).filter(Boolean);
  function mkU(n){ return (n / MK_W * 100).toFixed(3) + 'cqw'; }
  function mkPart(i, still){
    var st = 'left:' + mkU(i.x) + ';top:' + mkU(i.y) + ';width:' + mkU(i.w) + ';height:' + mkU(i.h) + ';color:' + mkColor(i.c) + (i.op != null && i.op < 100 ? ';opacity:' + i.op / 100 : ''), h = '';
    if (i.k === 'text' || i.k === 'live'){
      var f = MK_FONTS(i.f); st += ';font-size:' + mkU(i.h / 1.22) + (f ? ';font-family:' + f : '') + (i.al ? ';text-align:' + i.al : '') + ';font-weight:' + (i.b ? 700 : i.k === 'live' && i.src === 'time' ? 350 : 500);
      h = i.k === 'text' ? esc(i.text || '') : '<span data-mk="' + esc(i.src || 'title') + '">' + esc((MK_LIVE[i.src] || MK_LIVE.title)[3]) + '</span>' + (i.text ? '<span> ' + esc(i.text) + '</span>' : '');
    } else if (i.k === 'pic'){ st += ';border-radius:' + (i.form === 'circle' ? '50%' : mkU(i.r != null ? i.r : 14)); h = i.src === 'own' ? (i.img ? '<img alt="" src="' + esc(i.img) + '">' : svg('image')) : '<img alt="" data-mk-art hidden>' + svg('music'); }
    else if (i.k === 'shape') st += ';background:currentColor;border-radius:' + (i.form === 'circle' ? '50%' : i.form === 'line' ? '99px' : mkU(i.r != null ? i.r : 14));
    else if (i.k === 'bar') h = '<i data-mk-bar></i>';
    else if (i.k === 'viz') h = '<div class="pw-viz" data-pw-live="viz" style="height:100%;--pw-vc:' + mkColor(i.c || 'accent') + '"><canvas data-look="' + (i.look || 'bars') + '" data-n="16"></canvas></div>';
    else if (i.k === 'btn'){ var a = ACTIONS[i.act] || ACTIONS.playpause, act = ACTIONS[i.act] ? i.act : 'playpause'; st += ';--mk-c:' + mkColor(i.c || 'accent');
      var tag = still ? 'span' : 'button';   // (a picture of it can sit inside a button, where another button may not)
      return '<' + tag + (still ? '' : ' type="button"') + ' class="mk-p mk-btn' + (i.solid ? ' solid' : '') + '" data-mki="' + i.id + '" style="' + esc(st) + '" aria-label="' + esc(a.label) + '"' + (still ? '' : a.games ? ' data-pp-games' : ' data-pw-act="' + esc(act) + '"') + (act === 'playpause' ? ' data-mk-pp' : '') + '>' + svg(i.icon || a.icon) + '</' + tag + '>'; }
    return '<div class="mk-p mk-' + i.k + '" data-mki="' + i.id + '" style="' + esc(st) + '">' + h + '</div>';
  }
  function mkHTML(m, still){
    var b = m.bg, st = 'aspect-ratio:' + MK_W + '/' + m.h, c1 = okCol(b.c1) || '#ff8a5b', c2 = okCol(b.c2) || '#7a4ad0';
    if (b.t === 'color') st += ';background:' + c1; else if (b.t === 'grad') st += ';background:linear-gradient(135deg, ' + c1 + ', ' + c2 + ')';
    return '<div class="mk mk-bg-' + b.t + '" data-pw-live="mine" style="' + st + '">' + (b.t === 'cover' || b.t === 'image' ? '<div class="mk-back">' + (b.t === 'image' ? (b.img ? '<img alt="" src="' + esc(b.img) + '">' : '') : '<img alt="" data-mk-art hidden>') + '<i style="opacity:' + b.dim / 100 + '"></i></div>' : '') + m.items.map(function(i){ return mkPart(i, still); }).join('') + '</div>';
  }
  function mkLive(el, st){
    var tm = media2(), src = null;
    el.querySelectorAll('[data-mk]').forEach(function(x){ var d = MK_LIVE[x.dataset.mk]; if (!d) return; var v = d[4](st, tm); if ((!v || /^Nothing (yet|playing)$/.test(v)) && el.closest('.mk-stage, .mk-pick')) v = d[3]; setText(x, v); });
    el.querySelectorAll('[data-mk-bar]').forEach(function(x){ var p = st.has && tm.d ? tm.t / tm.d : el.closest('.mk-stage, .mk-pick') ? .4 : 0; x.style.transform = 'scaleX(' + Math.max(0, Math.min(1, p)).toFixed(4) + ')'; });
    var arts = el.querySelectorAll('[data-mk-art]'); if (arts.length){ src = st.has ? st.t.artUrl || thumbOf(st.t) : null; arts.forEach(function(x){ if (src && x.getAttribute('src') !== src) x.src = src; x.hidden = !src; }); }
    var pp = el.querySelector('[data-mk-pp]'); if (pp && pp.dataset.st !== (st.playing ? 'pause' : 'play')){ pp.dataset.st = st.playing ? 'pause' : 'play'; pp.innerHTML = svg(pp.dataset.st); }
  }
  T.mine = { name:'Your own widget', icon:'sparkle', kind:'box', zones:['home','page','player','video'], w:'full', desc:'Text, pictures, live info and buttons, put where you like',
    fields:[['m','Which one','minew','']],
    render:function(o){ var m = MK.find(function(x){ return x.id === o.m; }) || (o.m ? null : MK[MK.length - 1]); return m ? mkHTML(m) : '<div class="pw-empty">' + (MK.length ? 'Pick one of your widgets in this box’s settings.' : 'Make a widget in Customize > Widget maker.') + '</div>'; },
    live:mkLive };
  function mkStore(quiet){ var ok = mineWr(MK_KEY, { list:MK }); if (!quiet) refreshAll(); return ok; }
  function mkStrip(id){
    var not = function(it){ return !(it.type === 'mine' && it.o && it.o.m === id); };
    Object.keys(L.zones).forEach(function(z){ L.zones[z] = (L.zones[z] || []).filter(not); L.zones[z].forEach(function(it){ if (it.kids) it.kids = it.kids.filter(not); }); });
    cvLoad().designs.forEach(function(d){ [d.up, d.side].forEach(function(a){ if (a) a.items = a.items.filter(not); }); });
  }
  window.PPMaker = {
    list:function(){ return MK; }, get:function(id){ return MK.find(function(m){ return m.id === id; }) || null; }, clean:mkClean, html:mkHTML, part:mkPart, live:MK_LIVE, kinds:MK_KINDS, width:MK_W, icon:svg, icons:ICON_CHOICES,
    actions:function(){ return Object.keys(ACTIONS).filter(function(a){ return ACTIONS[a].run && a !== 'page' && a !== 'editlayout'; }).map(function(a){ return [a, ACTIONS[a].label]; }); }, actIcon:function(a){ return (ACTIONS[a] || ACTIONS.playpause).icon; },
    paint:function(root){ var st = liveState(); root.querySelectorAll('[data-pw-live="mine"]').forEach(function(el){ mkLive(el, st); }); root.querySelectorAll('[data-pw-live="viz"]').forEach(function(el){ T.viz.live(el, st); }); },
    add:function(m){ m = mkClean(Object.assign({}, m, { id:mineId() })); MK.push(m); mkStore(); return m; }, save:mkStore,
    remove:function(id){ remember(); mkStrip(id); MK = MK.filter(function(m){ return m.id !== id; }); save(); cvStore(); mkStore(); },
    count:function(id){ var n = 0, is = function(it){ if (it.type === 'mine' && it.o && it.o.m === id) n++; (it.kids || []).forEach(is); }; Object.keys(L.zones).forEach(function(z){ (L.zones[z] || []).forEach(is); }); cvLoad().designs.forEach(function(d){ if (d.up) d.up.items.forEach(is); }); return n; },
    on:function(id, where){ var is = function(it){ return it.type === 'mine' && it.o && it.o.m === id || (it.kids || []).some(is); }; if (where === 'player' && cvOn2()){ var d = cvCur(); return !!d.up && d.up.items.some(is); } return mbZones(where).some(function(z){ return (L.zones[z] || []).some(is); }); },
    place:function(id, where, on){
      remember(); var not = function(it){ return !(it.type === 'mine' && it.o && it.o.m === id); }, m = MK.find(function(x){ return x.id === id; });
      if (where === 'player' && cvOn2()){ var d = cvCur(); [d.up, d.side].forEach(function(a){ if (!a) return; if (!on){ a.items = a.items.filter(not); return; } var w = Math.min(a.rw - 32, 340); a.items.push({ id:uid(), type:'mine', o:{ m:id }, x:(a.rw - w) / 2, y:70, w:w, h:w * m.h / MK_W }); }); }
      else if (on) zoneItems(where, true).push({ id:uid(), type:'mine', w:'full', o:{ m:id } });
      else mbZones(where).forEach(function(z){ if (L.zones[z]) L.zones[z] = L.zones[z].filter(not); });
      save(); cvStore(); refreshAll(); if (cvOn2()) cvRender();
    }
  };
