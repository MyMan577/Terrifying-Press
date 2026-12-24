  /* =====================================================================
     Disc clicker: its sheet over the player (the rules are pp-clicker-core.js). Opened by its button in the player's menu,
     the quick bar, a button widget or Settings > Features; the old tab at the side of the screen is a choice in Settings.
     Rows are made once and then only changed, so a long game stays light. Nothing runs while it is closed, unless
     "Keep earning grooves in background" is on; what the machines made meanwhile is added when it opens.
  ===================================================================== */
  (function(){
    const SAVE_KEY = 'discClickerSaveV1', BG_KEY = 'discClickerBackgroundEarnV1', TAB_KEY = 'ppClickerTabV1', TURN = 2000;
    const mult = k => { try { return window.PPPlayground && window.PPPlayground.mult ? window.PPPlayground.mult(k) : 1; } catch(e){ return 1; } };
    const C = window.PPClickCore(mult), now = C.now, fmt = C.formatNum;
    // messages show just above the sheet while it is open (the app's own would be behind it)
    function say(t){
      const m = document.getElementById('dc-msg'); if (!m || !isOpen()){ if (window.ppToast) window.ppToast(t); return; }
      const p = document.createElement('p'); p.textContent = t; m.appendChild(p); while (m.children.length > 2) m.firstChild.remove(); setTimeout(() => p.remove(), 3200);
    }
    const buzz = n => { try { if (navigator.vibrate) navigator.vibrate(n); } catch(e){} };
    const read = k => { try { return localStorage.getItem(k); } catch(e){ return null; } }, write = (k, v) => { try { localStorage.setItem(k, v); } catch(e){} };
    const feature = () => !window.ppExtra || window.ppExtra('clicker');
    try { C.load(JSON.parse(read(SAVE_KEY) || 'null')); } catch(e){ C.load(null); }
    let dirty = false;
    function save(){ dirty = false; C.s.last = Date.now(); write(SAVE_KEY, JSON.stringify(C.s)); }

    const P = {
      needle:'<path d="M12 3v12M9.500 15h5L12 21z"/>', speaker:'<rect x="6" y="3" width="12" height="18" rx="2.500"/><circle cx="12" cy="14.500" r="3.200"/><path d="M12 7h.01"/>', booth:'<circle cx="8" cy="13" r="4.500"/><path d="M16 5v14M20 5v14M14.500 10h3M18.500 14h3"/>',
      radio:'<path d="M12 12v9M8.500 21h7"/><circle cx="12" cy="10" r="1.500"/><path d="M8 14a6 6 0 010-8M16 6a6 6 0 010 8M5 16.500a10 10 0 010-13M19 3.500a10 10 0 010 13"/>', tag:'<path d="M3 12V4a1 1 0 011-1h8l9 9-9 9z"/><path d="M7.500 7.500h.01"/>', phones:'<path d="M4 15v-3a8 8 0 0116 0v3"/><rect x="3" y="14" width="4.500" height="7" rx="2"/><rect x="16.500" y="14" width="4.500" height="7" rx="2"/>',
      tent:'<path d="M12 4L3 20h18zM12 11l-4 9M12 11l4 9M12 4V2"/>', chart:'<path d="M4 20V11M10 20V5M16 20v-6M22 20H2M16 8l4-4M17 4h3v3"/>', globe:'<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c5 5.500 5 12.500 0 18M12 3c-5 5.500-5 12.500 0 18"/>', crown:'<path d="M3 18h18M4 15L3 6l5 4 4-6 4 6 5-4-1 9z"/>',
      glasses:'<path d="M3 9h18v5a3 3 0 01-3 3h-2.500L12 14l-3.500 3H6a3 3 0 01-3-3z"/>', sat:'<path d="M9 9l6 6M7 3l4 4-4 4-4-4zM17 13l4 4-4 4-4-4z"/><path d="M4 16a4 4 0 004 4"/>', galaxy:'<ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(-25 12 12)"/><circle cx="12" cy="12" r="2.500"/>', burst:'<path d="M12 3v5M12 16v5M3 12h5M16 12h5M6 6l3 3M15 15l3 3M18 6l-3 3M9 15l-3 3"/>',
      swirl:'<path d="M12 12a2 2 0 11-2 2 5 5 0 115 5 8 8 0 01-8-8 9 9 0 019-8"/>', planet:'<circle cx="12" cy="12" r="5"/><path d="M7.500 14.500C3 17 2 19 3 19.500c2 1 8-2 12-5.500s6.500-8 5.500-9.500c-.6-.8-3 0-5.500 2"/>', hour:'<path d="M6 3h12M6 21h12M7 3c0 5 5 6 5 9s-5 4-5 9M17 3c0 5-5 6-5 9s5 4 5 9"/>', wave:'<path d="M2 12c2-8 4-8 6 0s4 8 6 0 4-8 8 0"/>',
      orb:'<circle cx="12" cy="10" r="7"/><path d="M7 20h10M9 6.500A4 4 0 0112 5"/>', inf:'<path d="M12 12c-2-3-4-4.500-6-4.500a4.500 4.500 0 000 9c2 0 4-1.500 6-4.500s4-4.500 6-4.500a4.500 4.500 0 010 9c-2 0-4-1.500-6-4.500z"/>',
      hand:'<path d="M9 11V5a1.500 1.500 0 013 0v5M12 10V8.500a1.500 1.500 0 013 0V11M15 11v-1a1.500 1.500 0 013 0v5a6 6 0 01-6 6h-.5a6 6 0 01-4.800-2.500L4 14a1.500 1.500 0 012.500-1.500L9 15v-4"/>', gear:'<circle cx="12" cy="12" r="3.200"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.600 5.600l2.200 2.200M16.200 16.200l2.200 2.200M18.400 5.600l-2.200 2.200M7.800 16.200l-2.200 2.200"/>', all:'<path d="M12 3l9 5-9 5-9-5zM3 12.500l9 5 9-5M3 17l9 5 9-5"/>',
      flag:'<path d="M5 21V4h12l-2.500 4L17 12H5"/>', flame:'<path d="M12 21a6.500 6.500 0 006.500-6.500c0-5-5-6-4.500-11.500-4 2-5 5-4.500 8-1.500 0-2-1.500-2-2.500-1.500 2-2 4-2 6A6.500 6.500 0 0012 21z"/>', note:'<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>', moon:'<path d="M20 14A8.500 8.500 0 0110 4a8.500 8.500 0 1010 10z"/>',
      disc:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/>', check:'<path d="M4 12l5 5L20 6"/>', cup:'<path d="M7 4h10v6a5 5 0 01-10 0zM7 6H4c0 3 1 5 3 5M17 6h3c0 3-1 5-3 5M12 15v4M8 20h8"/>', x:'<path d="M6 6l12 12M18 6L6 18"/>'
    };
    const svg = (k, s) => `<svg viewBox="0 0 24 24" width="${s || 22}" height="${s || 22}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[k] || P.disc}</svg>`;

    // ---------- the sheet ----------
    const tabWrap = document.createElement('div'); tabWrap.id = 'dc-widget';
    tabWrap.innerHTML = `<button id="dc-tab" type="button" aria-label="Open the disc clicker">${svg('disc', 16)}</button>`;
    const sheet = document.createElement('div'); sheet.id = 'dc-sheet'; sheet.hidden = true;
    sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-label', 'Disc clicker');
    const TABS = [['make', 'Machines'], ['up', 'Upgrades'], ['gig', 'Gigs'], ['rec', 'Records']];
    sheet.innerHTML = `
      <div id="dc-msg" role="status"></div>
      <div class="dc-grab" aria-hidden="true"><i></i></div>
      <button type="button" class="dc-x" aria-label="Close">${svg('x', 20)}</button>
      <div class="dc-top">
        <button type="button" id="dc-disc" aria-label="Tap the disc"><span class="dc-rec"><i></i></span><b class="dc-pin"></b></button>
        <div class="dc-sum">
          <div class="dc-n" id="dc-groove-count"></div>
          <div class="dc-ps"></div>
          <div class="dc-heat"><i></i></div>
          <div class="dc-tp"></div>
        </div>
        <button type="button" class="dc-note" hidden aria-label="Catch the golden note">${svg('note', 24)}</button>
      </div>
      <button type="button" class="dc-fev"><i></i><span></span></button>
      <div class="dc-gig" hidden><div><b></b><span></span></div><s><i></i></s></div>
      <div class="dc-tabs" role="tablist">${TABS.map(t => `<button type="button" role="tab" data-dc-tab="${t[0]}">${t[1]}<em hidden></em></button>`).join('')}</div>
      <div class="dc-body"></div>`;
    document.body.appendChild(tabWrap); document.body.appendChild(sheet);
    const q = s => sheet.querySelector(s), disc = q('#dc-disc'), rec = q('.dc-rec'), bodyEl = q('.dc-body');
    const el = { n:q('.dc-n'), ps:q('.dc-ps'), heat:q('.dc-heat i'), tp:q('.dc-tp'), note:q('.dc-note'), fev:q('.dc-fev'), fevI:q('.dc-fev i'), fevT:q('.dc-fev span'), gig:q('.dc-gig'), gigB:q('.dc-gig b'), gigT:q('.dc-gig span'), gigI:q('.dc-gig s i') };
    const text = (e, t) => { if (e && e.textContent !== t) e.textContent = t; };

    // The disc turns once every four beats of the song that plays (when its tempo is known), otherwise in two seconds.
    let turnMs = TURN, spin = null, t0 = 0;
    function songTurn(){
      try { const a = window.__ppApi, t = a && a.tracks()[a.currentIndex()], g = t && window.PPVocals && window.PPVocals.loadTags && window.PPVocals.loadTags()[String(t.dbId)], b = g && +g.bpm;
        if (b > 30 && b < 400 && document.getElementById('play-btn').classList.contains('is-playing')){ let m = 240000 / b; while (m < 1400) m *= 2; while (m > 2800) m /= 2; return m; } } catch(e){ /* no tags */ }
      return TURN;
    }
    function startSpin(){
      if (spin) spin.cancel(); turnMs = songTurn(); t0 = performance.now();
      spin = rec.animate([{ transform:'rotate(0deg)' }, { transform:'rotate(360deg)' }], { duration:turnMs, iterations:Infinity });
    }
    const turnNow = () => (spin && spin.currentTime != null ? spin.currentTime : performance.now() - t0) / turnMs + 1;

    // ---------- lists ----------
    let tab = 'make', amount = 1, rows = [], sure = false;
    const cardRow = (attr, icon) => `<button type="button" class="dc-row" ${attr}><span class="dc-ic">${svg(icon)}</span><span class="dc-t"><b></b><small></small></span><span class="dc-c"></span></button>`;
    function row(b, title, sub, cost, can, cls){
      text(b.querySelector('.dc-t b'), title); text(b.querySelector('.dc-t small'), sub); text(b.querySelector('.dc-c'), cost);
      b.classList.toggle('can', can); b.setAttribute('aria-disabled', can ? 'false' : 'true'); if (cls !== undefined) b.classList.toggle('done', cls);
    }
    const UPS = C.CLICK_UPGRADES.concat(C.GEN_UPGRADES, C.GLOBAL_UPGRADES).sort((a, b) => a.cost - b.cost);
    const genOf = id => C.GENERATORS.find(g => g.id === id);
    const upText = u => u.gen ? genOf(u.gen).name + ' ×' + u.mult : u.kind ? (u.kind === 'click' ? 'Taps ×' : 'All machines ×') + u.mult : '+' + fmt(u.add) + ' for every tap';
    const upShown = () => UPS.filter(u => !C.s.upgradesBought[u.id] && (!u.gen || C.owned(u.gen) > 0)).slice(0, 14);
    const genShown = () => { let top = -1; C.GENERATORS.forEach((g, i) => { if (C.owned(g.id) || C.s.run >= g.baseCost * 0.6) top = i; }); return C.GENERATORS.slice(0, Math.max(3, top + 2)).reverse(); };
    let shape = '';
    function shapeNow(){   // the list is made again only when what is in it changes
      const s = C.s;
      return tab + ':' + (tab === 'make' ? genShown().length + '/' + amount : tab === 'up' ? upShown().map(u => u.id).join() : tab === 'gig' ? s.gig + (now.gig ? 'on' : '') + s.goals.map(g => g.id + g.n).join() : Object.keys(s.shelf).length + '/' + s.pressings + sure);
    }
    function build(){
      const s = C.s; shape = shapeNow(); let h = '';
      if (tab === 'make') h = `<div class="dc-amt" role="group" aria-label="How many to buy">${[1, 10, 0].map(n => `<button type="button" data-dc-amt="${n}" class="${n === amount ? 'on' : ''}">${n ? '×' + n : 'Max'}</button>`).join('')}</div><div class="dc-list">${genShown().map(g => cardRow(`data-dc-gen="${g.id}"`, g.icon)).join('')}</div>`;
      if (tab === 'up'){
        const l = upShown(), have = UPS.filter(u => s.upgradesBought[u.id]).length;
        h = (l.length ? `<div class="dc-list">${l.map(u => cardRow(`data-dc-up="${u.id}"`, u.gen ? genOf(u.gen).icon : u.kind === 'ps' ? 'all' : 'hand')).join('')}</div>` : '<p class="dc-p">You own every upgrade there is to have right now.</p>') + `<p class="dc-p">${have} of ${UPS.length} bought</p>`;
      }
      if (tab === 'gig'){
        const g = C.gigInfo(turnMs / 1000);
        h = `<div class="dc-card"><small>Gig ${g.level}</small><b class="dc-big">${g.venue}</b><p>${g.text}</p><p class="dc-pay"></p><button type="button" class="dc-go" data-dc-gig="1">${now.gig ? 'Give up' : 'Play the gig'}</button></div>
          <h5>Goals</h5><div class="dc-list">${s.goals.map(x => `<button type="button" class="dc-row dc-goal" data-dc-goal="${x.id}"><span class="dc-t"><b></b><s><i></i></s></span><span class="dc-c"></span></button>`).join('')}</div>`;
      }
      if (tab === 'rec'){
        h = `<div class="dc-card"><small>Gold records</small><b class="dc-big" data-dc="gold"></b><p data-dc="goldp"></p>` +
          (sure ? `<p><b>This starts you over.</b> Your grooves, machines and upgrades go. Gold records, extras, trophies, gigs and goals stay.</p><div class="dc-two"><button type="button" data-dc-press="0">Not now</button><button type="button" class="dc-go" data-dc-press="2">Yes, press them</button></div>` : '<button type="button" class="dc-go" data-dc-press="1"></button>') +
          `</div><h5>Extras, for good</h5><div class="dc-list">${C.PERKS.map(p => cardRow(`data-dc-perk="${p.id}"`, p.icon)).join('')}</div>
          <h5>Trophies, ${Object.keys(s.shelf).length} of ${C.SHELF.length}</h5><p class="dc-p">Each one makes everything 2% stronger.</p><div class="dc-list">${C.SHELF.map(t => `<div class="dc-row dc-tro${s.shelf[t[0]] ? ' done' : ''}"><span class="dc-ic">${svg(s.shelf[t[0]] ? 'cup' : 'disc')}</span><span class="dc-t"><b>${t[0]}</b><small>${t[1]}</small></span></div>`).join('')}</div>`;
      }
      const top = bodyEl.scrollTop, same = bodyEl.dataset.tab === tab; bodyEl.innerHTML = h; bodyEl.dataset.tab = tab; bodyEl.scrollTop = same ? top : 0;
      rows = [].slice.call(bodyEl.querySelectorAll('.dc-row')); fill();
    }
    function buyN(g){ return amount || Math.max(1, C.canBuy(g)); }
    function fill(){
      const s = C.s;
      rows.forEach(b => {
        const d = b.dataset;
        if (d.dcGen){
          const g = genOf(d.dcGen), n = buyN(g), c = C.cost(g, n), o = C.owned(g.id), nm = C.nextMile(o), each = C.genPs(g) * C.allPs() * C.forever();
          row(b, g.name + (n > 1 ? ' ×' + n : ''), (o ? o + ' owned, ' : '') + '+' + fmt(each) + ' each' + (o && nm ? '. Stronger at ' + nm : ''), fmt(c), s.grooves >= c); b.classList.toggle('new', !o);
        } else if (d.dcUp){
          const u = UPS.find(x => x.id === d.dcUp), lock = C.locked(u);
          row(b, u.name, lock ? 'Needs ' + u.requires + ' × ' + genOf(u.gen).name + ' (you have ' + C.owned(u.gen) + ')' : upText(u), fmt(u.cost), !lock && s.grooves >= u.cost);
        } else if (d.dcPerk){
          const p = C.PERKS.find(x => x.id === d.dcPerk), n = C.perk(p.id), full = n >= p.max;
          row(b, p.name + (n ? ' ' + n : ''), p.text(full ? n : n + 1), full ? 'Full' : p.cost(n) + ' gold', !full && s.gold >= p.cost(n), full);
        } else if (d.dcGoal){
          const g = s.goals.find(x => x.id === d.dcGoal); if (!g) return; const ok = g.have >= g.n;
          text(b.querySelector('b'), C.goalText(g)); text(b.querySelector('.dc-c'), ok ? 'Collect' : g.have + '/' + g.n); b.querySelector('i').style.width = Math.round(g.have / g.n * 100) + '%'; b.classList.toggle('can', ok);
        }
      });
      if (tab === 'gig' && !now.gig){ const g = C.gigInfo(turnMs / 1000); text(bodyEl.querySelector('.dc-pay'), 'Pays ' + fmt(g.pay) + ' grooves' + (g.gold ? ' and 1 gold record' : '')); }
      if (tab === 'rec'){
        const n = C.goldFor(), b = bodyEl.querySelector('[data-dc-press="1"]');
        text(bodyEl.querySelector('[data-dc=gold]'), s.gold + (s.goldEver !== s.gold ? ' to spend' : ''));
        text(bodyEl.querySelector('[data-dc=goldp]'), 'Every gold record you ever pressed makes everything 4% stronger, for good. Now: ×' + C.forever().toFixed(2) + '. ' + (n ? 'The next one comes at ' : 'The first one comes at ') + fmt(C.nextGoldAt()) + ' earned in this run; you have ' + fmt(s.run) + '.');
        if (b){ text(b, n ? 'Press ' + n + (n > 1 ? ' gold records' : ' gold record') + ' and start over' : 'Not enough earned yet'); b.classList.toggle('no', !n); }
      }
    }
    function dots(){
      const s = C.s, on = { make:false, up: upShown().some(u => !C.locked(u) && s.grooves >= u.cost), gig: s.goals.some(g => g.have >= g.n), rec: C.PERKS.some(p => C.perk(p.id) < p.max && s.gold >= p.cost(C.perk(p.id))) };
      sheet.querySelectorAll('[data-dc-tab]').forEach(b => { const e = b.querySelector('em'); if (e.hidden === on[b.dataset.dcTab]) e.hidden = !on[b.dataset.dcTab]; });
    }
    function stats(){
      const s = C.s, hot = now.fever > 0, boosts = [];
      if (now.rush > 0) boosts.push('Machines ×3, ' + Math.ceil(now.rush) + ' s'); if (now.hands > 0) boosts.push('Taps ×5, ' + Math.ceil(now.hands) + ' s');
      text(el.n, fmt(s.grooves)); text(el.ps, 'grooves, ' + fmt(C.totalPs()) + ' each second'); text(el.tp, boosts.length ? boosts.join('. ') : '+' + fmt(C.clickPower() * C.tapMult()) + ' a tap');
      el.heat.style.transform = 'scaleX(' + (now.heat / 100).toFixed(3) + ')';
      const full = now.charge >= 100; sheet.classList.toggle('dc-hot', hot); el.fev.classList.toggle('full', full && !hot);
      el.fevI.style.transform = 'scaleX(' + (hot ? now.fever / (10 + C.perk('fever') * 2) : now.charge / 100).toFixed(3) + ')';
      text(el.fevT, hot ? 'Fever! Taps ×3' : full ? 'Start the fever' : 'Fever');
      if (el.note.hidden !== !(now.note > 0)){ el.note.hidden = !(now.note > 0); if (!el.note.hidden){ el.note.style.top = 6 + Math.random() * 50 + 'px'; el.note.style.right = 44 + Math.random() * 60 + 'px'; } }
      const g = now.gig; if (el.gig.hidden !== !g) el.gig.hidden = !g;
      if (g){ text(el.gigB, g.kind === 'crowd' ? 'Keep the crowd going' : g.kind === 'groove' ? 'Hit the mark: ' + Math.floor(g.have) + ' of ' + g.need : 'Tap: ' + g.have + ' of ' + g.need); text(el.gigT, Math.ceil(g.left) + ' s'); el.gigI.style.transform = 'scaleX(' + Math.min(1, g.kind === 'crowd' ? g.have / 100 : g.have / g.need).toFixed(3) + ')'; }
    }
    function draw(){ if (sheet.hidden) return; stats(); if (shape !== shapeNow()) build(); else fill(); dots(); sheet.querySelectorAll('[data-dc-tab]').forEach(b => { const on = b.dataset.dcTab === tab; if (b.classList.contains('on') !== on){ b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); } }); }

    // ---------- playing ----------
    function floatUp(t, cls, x, y){ const f = document.createElement('span'); f.className = 'dc-fl ' + (cls || ''); f.textContent = t; f.style.left = x + 'px'; f.style.top = y + 'px'; q('.dc-top').appendChild(f); setTimeout(() => f.remove(), 750); }
    function hit(e){
      const r = C.tap(turnNow()), top = q('.dc-top').getBoundingClientRect(), d = disc.getBoundingClientRect();
      try { if (window.PPPlayground) window.PPPlayground.stat('clicks', 1); } catch(x){}
      if (sheet.querySelectorAll('.dc-fl').length < 14) floatUp('+' + fmt(r.got), r.hit ? 'hit' : '', (e && e.clientX ? e.clientX : d.left + d.width / 2) - top.left + (Math.random() * 30 - 15), (e && e.clientY ? e.clientY : d.top + 20) - top.top - 18);
      if (r.hit){ buzz(8); disc.classList.remove('ok'); void disc.offsetWidth; disc.classList.add('ok'); }
      dirty = true; stats();
    }
    // pointerdown, not click: a tap counts the moment the finger lands, and several fingers can play
    disc.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && e.button) return; e.preventDefault(); hit(e); });
    disc.addEventListener('keydown', e => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat){ e.preventDefault(); hit(null); } });
    disc.addEventListener('contextmenu', e => e.preventDefault());
    el.fev.addEventListener('click', () => { if (C.startFever()){ buzz(25); save(); draw(); } else if (!(now.fever > 0)) say('Tap the disc to fill the fever bar. Hitting the mark at the top fills it faster.'); });
    el.note.addEventListener('pointerdown', e => { e.preventDefault(); const t = C.catchNote(); if (t){ buzz(15); say(t); save(); draw(); } });
    el.note.addEventListener('keydown', e => { if (e.key === ' ' || e.key === 'Enter'){ const t = C.catchNote(); if (t){ say(t); draw(); } } });
    function gigDone(g){ if (!g) return; buzz(g.won ? [20, 40, 20] : 60); say(g.won ? 'Gig done! +' + fmt(g.pay) + ' grooves' + (g.gold ? ' and a gold record' : '') : 'The crowd went home. Try that gig again whenever you like.'); save(); }

    sheet.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return; const d = b.dataset, s = C.s; let ok = true;
      if (b.classList.contains('dc-x')) return close();
      if (d.dcTab){ tab = d.dcTab; sure = false; draw(); return; }
      if (d.dcAmt){ amount = +d.dcAmt; build(); return; }
      if (d.dcGen){ const g = genOf(d.dcGen); ok = C.buyGen(g, buyN(g)); }
      else if (d.dcUp) ok = C.buyUp(UPS.find(u => u.id === d.dcUp));
      else if (d.dcPerk) ok = C.buyPerk(C.PERKS.find(p => p.id === d.dcPerk));
      else if (d.dcGoal){ const p = C.claimGoal(d.dcGoal); ok = !!p; if (p) say('Goal done! +' + fmt(p) + ' grooves'); }
      else if (d.dcGig){ if (now.gig) gigDone(C.endGig(false)); else { startSpin(); C.startGig(turnMs / 1000); bodyEl.scrollTop = 0; } }
      else if (d.dcPress){
        if (d.dcPress === '1'){ if (!C.goldFor()) return; sure = true; } else { if (d.dcPress === '2'){ const n = C.press(); if (n){ buzz([30, 60, 30]); say('Pressed ' + n + (n > 1 ? ' gold records!' : ' gold record!') + ' Everything is ×' + C.forever().toFixed(2) + ' now.'); tab = 'make'; } } sure = false; }
      } else return;
      if (ok){ save(); trophies(); } draw();
    });
    function trophies(){ C.newTrophies().forEach(t => say('Trophy: ' + t + '. Everything is 2% stronger.')); }

    // ---------- opening and closing ----------
    const isOpen = () => !sheet.hidden;
    function open(){
      if (!feature()){ say('The disc clicker is off. Switch it on in Settings, Features.'); return; }
      if (window.ppSaver){ say('The disc clicker rests in this app mode.'); return; }
      const m = document.getElementById('menu-overlay'); if (m) m.classList.remove('open');
      if (isOpen()) return;
      const got = bgOn() || !C.s.last ? 0 : C.away((Date.now() - C.s.last) / 1000);
      sheet.hidden = false; sheet.style.transform = ''; last = performance.now(); startSpin(); save(); shape = ''; draw(); run();
      if (got >= 1) say('While you were away your machines made ' + fmt(got) + ' grooves.');
    }
    function close(){ if (!isOpen()) return; if (now.gig) C.endGig(false); sheet.hidden = true; if (spin){ spin.cancel(); spin = null; } save(); run(); }
    // pulled down by its top edge: away
    (function(){
      const g = q('.dc-grab'); let y = 0, on = false, dy = 0;
      g.addEventListener('pointerdown', e => { on = true; y = e.clientY; dy = 0; try { g.setPointerCapture(e.pointerId); } catch(x){} });
      g.addEventListener('pointermove', e => { if (!on) return; dy = Math.max(0, e.clientY - y); sheet.style.transform = 'translateY(' + dy + 'px)'; });
      const up = () => { if (!on) return; on = false; sheet.style.transform = ''; if (dy > 70) close(); };
      g.addEventListener('pointerup', up); g.addEventListener('pointercancel', up);
    })();

    // ---------- time ----------
    function bgOn(){ return feature() && !window.ppSaver && read(BG_KEY) === '1'; }
    let last = performance.now(), timer = 0, beat = 0;
    function step(){
      const t = performance.now(), dt = Math.min(3600, Math.max(0, (t - last) / 1000)), playing = isOpen() && !document.hidden; last = t;
      if (window.ppSaver && isOpen()){ close(); return; }
      if (isOpen() && document.hidden && !bgOn()){ C.s.last = C.s.last || Date.now(); return; }
      const e = C.tick(dt, playing); dirty = true; if (e.gig) gigDone(e.gig);
      if (playing){ draw(); if (++beat % 10 === 0) trophies(); if (beat % 50 === 0){ save(); if (!now.gig && Math.abs(songTurn() - turnMs) > 20) startSpin(); } }
      else if (++beat % 10 === 0) save();
    }
    function run(){ clearInterval(timer); timer = 0; if (isOpen() || bgOn()){ last = performance.now(); timer = setInterval(step, isOpen() ? 100 : 2000); } }
    // Left with the sheet open: what the machines make until the app is back counts as "away".
    document.addEventListener('visibilitychange', () => {
      if (!isOpen()) return;
      if (document.hidden){ if (now.gig) C.endGig(false); save(); }
      else if (!bgOn()){ const got = C.away((Date.now() - C.s.last) / 1000); last = performance.now(); save(); if (got >= 1) say('While you were away your machines made ' + fmt(got) + ' grooves.'); }
    });
    // A restored backup writes the save itself and reloads the page: __ppSkipUnloadSave keeps this from writing over it.
    window.addEventListener('beforeunload', () => { if (dirty && !window.__ppSkipUnloadSave) save(); });
    window.addEventListener('ppextras', e => { if (!e.detail || e.detail.name !== 'clicker') return; if (!e.detail.on) close(); else save(); run(); });

    // ---------- Settings: the side tab and earning in the background ----------
    const tabBtn = document.getElementById('dc-sidebar-toggle'), bgBox = document.getElementById('dc-background-earn-toggle');
    function sideTab(on){ tabWrap.hidden = !on; if (tabBtn) tabBtn.checked = on; }
    sideTab(read(TAB_KEY) === '1');
    if (tabBtn) tabBtn.addEventListener('change', () => { write(TAB_KEY, tabBtn.checked ? '1' : '0'); sideTab(tabBtn.checked); });
    if (bgBox){ bgBox.checked = read(BG_KEY) === '1'; bgBox.addEventListener('change', () => { C.s.last = Date.now(); write(BG_KEY, bgBox.checked ? '1' : '0'); run(); }); }
    tabWrap.querySelector('#dc-tab').addEventListener('click', () => isOpen() ? close() : open());
    const btn = document.getElementById('clicker-btn'); if (btn) btn.addEventListener('click', open);
    // Earning in the background was on while the app was closed: that time counts as away.
    if (bgOn() && C.s.last) C.away((Date.now() - C.s.last) / 1000);
    run();

    // ---------- for the rest of the app: the EXP shop, Playground, Bloopy and the portfolio read and spend grooves ----------
    const change = f => { const r = f(); save(); draw(); return r; };
    const pays = n => typeof n === 'number' && n > 0;
    const spend = n => pays(n) && C.s.grooves >= n && change(() => { C.s.grooves -= n; return true; });
    const add = n => pays(n) && change(() => { C.earn(n); return true; });
    window.PPClicker = { grooves: () => C.s.grooves, ps: () => C.steadyPs(), clickPower: () => C.clickPower(), fmt, add, spend, isHidden: () => !feature(), show: open, close, state: () => C };
    window.PPXpGrooves = { getGrooves: () => C.s.grooves, spendGrooves: spend, addGrooves: add, formatNum: fmt,
      // takes what is there, down to nothing, and says how much that was (the sprint's drain)
      forceDeductGrooves: n => { if (!pays(n)) return 0; const t = Math.min(n, C.s.grooves); return change(() => { C.s.grooves -= t; return t; }); } };
  })();
