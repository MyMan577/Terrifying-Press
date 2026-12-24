  /* =====================================================================
     Disc clicker: the rules of the game, with no page code, so tools/test_clicker.js can play it (the screen is
     pp-clicker.js). Tapping and machines make grooves. On top of that:
       in the groove   a tap while the mark on the turning disc passes the needle counts three times
       heat            tapping on keeps multiplying taps, up to twice; it cools down when you stop
       fever           a bar that fills by tapping; when full, a short time of far stronger taps and more production
       golden notes    turn up now and then for a few seconds
       gigs            short challenges that get harder, for as long as you like
       goals           three at a time; a done one is replaced by the next
       gold records    start over with everything stronger for good. Never happens by itself.
     The save is the old one (grooves, generatorCounts, upgradesBought) with more fields, so old progress carries on.
  ===================================================================== */
  window.PPClickCore = function(outside){
  const GENERATORS = [
    { id:'needle', icon:'needle', name:'Spare Needle',  baseCost:15,    ps:0.1  },
    { id:'speaker', icon:'speaker', name:'Speaker',       baseCost:100,   ps:1    },
    { id:'booth', icon:'booth', name:'DJ Booth',      baseCost:600,   ps:6    },
    { id:'radio', icon:'radio', name:'Radio Station', baseCost:4000,  ps:35   },
    { id:'label', icon:'tag', name:'Record Label',  baseCost:25000, ps:180  },
    { id:'streaming', icon:'phones', name:'Streaming Platform',      baseCost:150000,    ps:1000    },
    { id:'festival', icon:'tent', name:'Music Festival',          baseCost:900000,    ps:6000    },
    { id:'chart', icon:'chart', name:'Global Chart Domination', baseCost:5500000,   ps:35000   },
    { id:'tour', icon:'globe', name:'World Tour Empire',       baseCost:33000000,  ps:200000  },
    { id:'monopoly', icon:'crown', name:'Music Industry Monopoly', baseCost:200000000, ps:1200000 },
    { id:'metaverse', icon:'glasses', name:'Music Metaverse',          baseCost:1300000000,        ps:7500000        },
    { id:'interstellar', icon:'sat', name:'Interstellar Broadcast',   baseCost:8500000000,        ps:48000000       },
    { id:'galactic', icon:'galaxy', name:'Galactic Fanbase',         baseCost:55000000000,       ps:300000000      },
    { id:'universal', icon:'burst', name:'Universal Anthem',         baseCost:350000000000,      ps:2000000000     },
    { id:'multiverse', icon:'swirl', name:'Multiverse Tour',          baseCost:2200000000000,     ps:13000000000    },
    { id:'cosmic', icon:'planet', name:'Cosmic Record Label',      baseCost:14000000000000,    ps:85000000000    },
    { id:'timetravel', icon:'hour', name:'Time-Traveling DJ',        baseCost:90000000000000,    ps:550000000000   },
    { id:'dimensional', icon:'wave', name:'Dimensional Soundwave',    baseCost:580000000000000,   ps:3500000000000  },
    { id:'reality', icon:'orb', name:'Reality Remix Engine',     baseCost:3700000000000000,  ps:22000000000000 },
    { id:'singularity', icon:'inf', name:'Infinite Groove Singularity', baseCost:24000000000000000, ps:145000000000000 },
  ];
  const CLICK_UPGRADES = [
    { id:'cu1',  name:'Better Needle',    cost:50,          add:1     },
    { id:'cu2',  name:'Vinyl Polish',     cost:300,         add:2     },
    { id:'cu3',  name:'Amp Boost',        cost:1500,        add:5     },
    { id:'cu4',  name:'Gold Cartridge',   cost:8000,        add:12    },
    { id:'cu5',  name:'Turntable Tune-up',icon:'🎛️', cost:40000,       add:30    },
    { id:'cu6',  name:'Diamond Stylus',   cost:200000,      add:75    },
    { id:'cu7',  name:'Studio Monitor',   cost:1000000,     add:180   },
    { id:'cu8',  name:'Mixing Console',   cost:5000000,     add:420   },
    { id:'cu9',  name:'Mastering Suite',  cost:25000000,    add:1000  },
    { id:'cu10', name:'Signature Series', cost:125000000,   add:2400  },
    { id:'cu11', name:'Platinum Pressing',icon:'🥇', cost:600000000,   add:5500  },
    { id:'cu12', name:'Legendary Groove', cost:3000000000,  add:13000 },
  ];

  // Per-generator multiplier upgrades: unlock once you own enough of that
  // generator, then multiply that generator's individual output. Stacks
  // multiplicatively with other tiers on the same generator.
  const GEN_UPGRADES = [
    { id:'gu-needle-1',  name:'Needle Calibration',  cost:500,      gen:'needle',  requires:10, mult:2 },
    { id:'gu-needle-2',  name:'Needle Assembly Line',icon:'🏭', cost:5000,     gen:'needle',  requires:25, mult:2 },
    { id:'gu-needle-3',  name:'Needle Automation',   cost:50000,    gen:'needle',  requires:50, mult:2 },
    { id:'gu-speaker-1', name:'Speaker Tuning',      cost:3000,     gen:'speaker', requires:10, mult:2 },
    { id:'gu-speaker-2', name:'Stadium Speakers',    cost:30000,    gen:'speaker', requires:25, mult:2 },
    { id:'gu-speaker-3', name:'Arena Speakers',      cost:300000,   gen:'speaker', requires:50, mult:2 },
    { id:'gu-booth-1',   name:'Booth Soundproofing', cost:18000,    gen:'booth',   requires:10, mult:2 },
    { id:'gu-booth-2',   name:'Booth Network',       cost:180000,   gen:'booth',   requires:25, mult:2 },
    { id:'gu-radio-1',   name:'Radio Syndication',   cost:120000,   gen:'radio',   requires:10, mult:2 },
    { id:'gu-radio-2',   name:'Satellite Uplink',    cost:1200000,  gen:'radio',   requires:25, mult:2 },
    { id:'gu-label-1',   name:'Label Marketing',     cost:750000,   gen:'label',   requires:10, mult:2 },
    { id:'gu-label-2',   name:'Global Distribution', cost:7500000,  gen:'label',   requires:25, mult:2 },
    { id:'gu-needle-4',  name:'Needle Precision Array',   cost:500000,     gen:'needle',  requires:100, mult:2 },
    { id:'gu-needle-5',  name:'Needle AI Tracking',       cost:5000000,    gen:'needle',  requires:200, mult:2 },
    { id:'gu-speaker-4', name:'Concert Hall Speakers',    cost:3000000,    gen:'speaker', requires:100, mult:2 },
    { id:'gu-speaker-5', name:'Festival Sound System',    cost:30000000,   gen:'speaker', requires:200, mult:2 },
    { id:'gu-booth-3',   name:'Booth Holographic Deck',   cost:1800000,    gen:'booth',   requires:50,  mult:2 },
    { id:'gu-booth-4',   name:'Booth AI DJ',              cost:18000000,   gen:'booth',   requires:100, mult:2 },
    { id:'gu-radio-3',   name:'Global Broadcast Network', cost:12000000,   gen:'radio',   requires:50,  mult:2 },
    { id:'gu-radio-4',   name:'Interstellar Signal',      cost:120000000,  gen:'radio',   requires:100, mult:2 },
    { id:'gu-label-3',   name:'Label Franchise',          cost:75000000,   gen:'label',   requires:50,  mult:2 },
    { id:'gu-label-4',   name:'Label Empire',             cost:750000000,  gen:'label',   requires:100, mult:2 },
  ];

  // Global multipliers: apply on top of everything else, to either click
  // power or total generator output.
  const GLOBAL_UPGRADES = [
    { id:'gl1', name:'Fan Mail',        cost:10000,       kind:'click', mult:1.5  },
    { id:'gl2', name:'Radio Airplay',   cost:60000,       kind:'ps',    mult:1.25 },
    { id:'gl3', name:'World Tour',      cost:300000,      kind:'click', mult:1.5  },
    { id:'gl4', name:'Chart Topper',    cost:1500000,     kind:'ps',    mult:1.25 },
    { id:'gl5', name:'Award Season',    cost:8000000,     kind:'click', mult:2    },
    { id:'gl6', name:'Streaming Deal',  cost:40000000,    kind:'ps',    mult:1.5  },
    { id:'gl7', name:'Hall of Fame',    cost:200000000,   kind:'click', mult:2    },
    { id:'gl8', name:'Legacy Label',    cost:1000000000,  kind:'ps',    mult:2    },
    { id:'gl9', name:'Greatest Hits',   cost:5000000000,  kind:'click', mult:2.5  },
    { id:'gl10',name:'Music Icon',      cost:20000000000, kind:'ps',    mult:2.5  },
  ];

    const MILES = [25, 50, 100, 150, 200, 250, 300, 400, 500];   // each one owned makes that machine a quarter stronger
    const GOLD0 = 1e8;   // earned in one run before the first gold record
    const PERKS = [
      { id:'start',  icon:'flag',  name:'Head start',   max:5, cost:n => 3 + n * 5,  text:n => 'New runs begin with ' + formatNum(startGrooves(n)) + ' grooves' },
      { id:'steady', icon:'needle',name:'Steady hand',  max:4, cost:n => 3 + n * 6,  text:n => 'The mark is ' + n * 20 + '% wider' },
      { id:'fever',  icon:'flame', name:'Long fever',   max:5, cost:n => 4 + n * 6,  text:n => 'Fever lasts ' + n * 2 + ' seconds longer' },
      { id:'luck',   icon:'note',  name:'Golden ear',   max:5, cost:n => 4 + n * 7,  text:n => 'Golden notes come ' + n * 12 + '% sooner' },
      { id:'night',  icon:'moon',  name:'Night shift',  max:5, cost:n => 5 + n * 8,  text:n => 'Machines earn ' + (10 + n * 10) + '% while you are away' },
      { id:'auto',   icon:'hand',  name:'Auto-DJ',      max:5, cost:n => 8 + n * 12, text:n => n + (n === 1 ? ' tap' : ' taps') + ' a second by itself, while open' }
    ];
    const VENUES = ['Garage', 'School hall', 'Café', 'Small club', 'Rooftop', 'Beach bar', 'Big club', 'Theater', 'Arena', 'Stadium', 'Festival', 'Main stage'];
    const GOALS = [
      { id:'taps',   unit:n => 'Tap the disc ' + n + ' times',             n:l => Math.min(600, 80 + l * 20) },
      { id:'groove', unit:n => 'Hit the mark ' + n + ' times',             n:l => Math.min(80, 10 + l * 3) },
      { id:'gigs',   unit:n => 'Win ' + n + (n > 1 ? ' gigs' : ' gig'),     n:l => Math.min(5, 1 + Math.floor(l / 4)) },
      { id:'fevers', unit:n => 'Start ' + n + (n > 1 ? ' fevers' : ' fever'), n:l => Math.min(6, 1 + Math.floor(l / 3)) },
      { id:'buys',   unit:n => 'Buy ' + n + ' machines',                   n:l => Math.min(60, 8 + l * 3) },
      { id:'notes',  unit:n => 'Catch ' + n + (n > 1 ? ' golden notes' : ' golden note'), n:l => Math.min(5, 1 + Math.floor(l / 4)) }
    ];
    const SHELF = [
      ['First hundred', 'Tap 100 times', s => s.stats.taps, 100], ['Sore finger', 'Tap 5,000 times', s => s.stats.taps, 5000], ['Tireless', 'Tap 50,000 times', s => s.stats.taps, 50000],
      ['Good timing', 'Hit the mark 100 times', s => s.stats.groove, 100], ['Human metronome', 'Hit the mark 2,000 times', s => s.stats.groove, 2000],
      ['Opening act', 'Win 3 gigs', s => s.stats.gigs, 3], ['Headliner', 'Win 25 gigs', s => s.stats.gigs, 25], ['Residency', 'Win 100 gigs', s => s.stats.gigs, 100],
      ['It’s catching', 'Start 10 fevers', s => s.stats.fevers, 10], ['Fever dream', 'Start 100 fevers', s => s.stats.fevers, 100],
      ['Golden touch', 'Catch 10 golden notes', s => s.stats.notes, 10], ['Collector', 'Own 100 machines', s => machines(s), 100], ['Warehouse', 'Own 1,000 machines', s => machines(s), 1000],
      ['Gone gold', 'Press your first gold records', s => s.pressings, 1], ['Discography', 'Press gold records 10 times', s => s.pressings, 10], ['To do: done', 'Finish 30 goals', s => s.goalsDone, 30]
    ];

    function fresh(){
      return { grooves:0, generatorCounts:{}, upgradesBought:{}, v:2, run:0, gold:0, goldEver:0, pressings:0, perks:{}, gig:1, goals:[], goalsDone:0, last:0,
        stats:{ taps:0, groove:0, gigs:0, fevers:0, notes:0, buys:0 }, shelf:{} };
    }
    let s = fresh();
    // what is only true right now, and not saved
    const now = { t:0, heat:0, charge:0, fever:0, rush:0, hands:0, note:0, nextNote:30, lastTap:-9, lastTurn:-1, gig:null, autoT:0 };

    const num = (v, d) => typeof v === 'number' && isFinite(v) && v >= 0 ? v : d;
    function load(o){
      s = fresh(); if (!o || typeof o !== 'object') return;
      s.grooves = num(o.grooves, 0);
      ['generatorCounts', 'upgradesBought', 'perks', 'shelf'].forEach(k => { if (o[k] && typeof o[k] === 'object') s[k] = o[k]; });
      ['gold', 'goldEver', 'pressings', 'goalsDone', 'last'].forEach(k => { s[k] = num(o[k], 0); });
      s.gig = Math.max(1, num(o.gig, 1));
      if (o.stats) Object.keys(s.stats).forEach(k => { s.stats[k] = num(o.stats[k], 0); });
      if (Array.isArray(o.goals)) s.goals = o.goals.filter(g => g && GOALS.some(d => d.id === g.id) && g.n > 0).slice(0, 3);
      // A save from the old game has no count of what was earned: everything in hand and everything spent counts.
      s.run = typeof o.run === 'number' ? num(o.run, 0) : worth();
      fillGoals();
    }
    function worth(){
      let w = s.grooves;
      GENERATORS.forEach(g => { const n = num(s.generatorCounts[g.id], 0); if (n) w += g.baseCost * (Math.pow(1.15, n) - 1) / 0.15; });
      [CLICK_UPGRADES, GEN_UPGRADES, GLOBAL_UPGRADES].forEach(l => l.forEach(u => { if (s.upgradesBought[u.id]) w += u.cost; }));
      return w;
    }
    function machines(st){ return Object.keys(st.generatorCounts).reduce((a, k) => a + num(st.generatorCounts[k], 0), 0); }
    const owned = id => num(s.generatorCounts[id], 0), perk = id => num(s.perks[id], 0);
    const startGrooves = n => n ? 100 * Math.pow(12, n) : 0;

    function earn(n){ if (!(n > 0) || !isFinite(n)) return; s.grooves += n; s.run += n; }
    // Every gold record ever pressed: 4% on everything. Every trophy: 2%.
    function forever(){ return (1 + s.goldEver * 0.04) * (1 + Object.keys(s.shelf).length * 0.02); }

    // The price of n more of a machine, and how many the grooves in hand can buy.
    function cost(gen, n){ const o = owned(gen.id); n = n || 1; let c = 0; for (let i = 0; i < n; i++) c += Math.round(gen.baseCost * Math.pow(1.15, o + i)); return c; }
    function canBuy(gen){ let n = 0, left = s.grooves, o = owned(gen.id); for (; n < 500; n++){ const c = Math.round(gen.baseCost * Math.pow(1.15, o + n)); if (c > left) break; left -= c; } return n; }
    function miles(n){ let m = 1; for (let i = 0; i < MILES.length && n >= MILES[i]; i++) m *= 1.25; return m; }
    function nextMile(n){ return MILES.find(x => x > n) || 0; }

    // Tap strength and production are worked out from what is owned, so the order things were bought in never matters.
    function clickPower(){
      let p = 1 + CLICK_UPGRADES.reduce((a, u) => a + (s.upgradesBought[u.id] ? u.add : 0), 0);
      GLOBAL_UPGRADES.forEach(u => { if (u.kind === 'click' && s.upgradesBought[u.id]) p *= u.mult; });
      return (p + basePs() * 0.003) * forever() * outside('click');   // and a little of a second's production, so taps never stop mattering
    }
    function genPs(gen){ let m = 1; GEN_UPGRADES.forEach(u => { if (u.gen === gen.id && s.upgradesBought[u.id]) m *= u.mult; }); return gen.ps * m * miles(owned(gen.id)); }
    function allPs(){ let m = 1; GLOBAL_UPGRADES.forEach(u => { if (u.kind === 'ps' && s.upgradesBought[u.id]) m *= u.mult; }); return m; }
    function basePs(){ return GENERATORS.reduce((a, g) => a + owned(g.id) * genPs(g), 0) * allPs(); }
    function steadyPs(){ return basePs() * forever() * outside('ps'); }
    function totalPs(){ return steadyPs() * (now.fever > 0 ? 1.5 : 1) * (now.rush > 0 ? 3 : 1); }
    const heatMult = () => 1 + now.heat / 100;   // 1 to 2
    const tapMult = () => heatMult() * (now.fever > 0 ? 3 : 1) * (now.hands > 0 ? 5 : 1);

    // ---------- tapping ----------
    // turn: how far the disc has turned (whole turns count up). The mark passes the needle at every whole turn.
    const markWidth = () => 0.085 * (1 + perk('steady') * 0.2);
    function onMark(turn){ const f = turn - Math.floor(turn); return f < markWidth() || f > 1 - markWidth(); }
    function tap(turn){
      const which = Math.round(turn), hit = onMark(turn) && which !== now.lastTurn;
      if (hit) now.lastTurn = which;
      const got = clickPower() * tapMult() * (hit ? 3 : 1);
      earn(got); now.lastTap = now.t;
      now.heat = Math.min(100, now.heat + (hit ? 7 : 2.5));
      if (now.fever <= 0) now.charge = Math.min(100, now.charge + (hit ? 2 : 0.35));
      count('taps', 1); if (hit) count('groove', 1);
      const g = now.gig;
      if (g){ if (g.kind === 'taps') g.have++; else if (g.kind === 'groove') g.have = Math.max(0, g.have + (hit ? 1 : -0.5)); else g.have = Math.min(100, g.have + (hit ? 9 : 2.2)); }
      return { got, hit };
    }
    function startFever(){ if (now.charge < 100 || now.fever > 0) return false; now.charge = 0; now.fever = 10 + perk('fever') * 2; count('fevers', 1); return true; }

    // ---------- golden notes ----------
    const noteGap = () => (45 + Math.random() * 50) / (1 + perk('luck') * 0.12);
    function catchNote(r){
      if (now.note <= 0) return ''; now.note = 0; now.nextNote = noteGap(); count('notes', 1);
      r = r === undefined ? Math.random() : r;
      if (r < 0.45){ const g = Math.max(clickPower() * 40, steadyPs() * 40); earn(g); return '+' + formatNum(g) + ' grooves'; }
      if (r < 0.75){ now.rush = 20; return 'Machines ×3 for 20 seconds'; }
      if (r < 0.95){ now.hands = 12; return 'Taps ×5 for 12 seconds'; }
      if (now.fever <= 0) now.charge = 100; return 'The fever bar is full';
    }

    // ---------- gigs ----------
    const KINDS = ['crowd', 'groove', 'taps'];
    // round: how long one turn of the disc takes, in seconds
    function gigInfo(round){
      const l = s.gig, kind = KINDS[(l - 1) % 3], time = 20, turns = time / (round || 2);
      const need = kind === 'taps' ? Math.min(150, 50 + l * 3) : kind === 'groove' ? Math.max(3, Math.floor(turns * Math.min(0.8, 0.45 + l * 0.012))) : 0;
      return { level:l, kind, time, need, drain: 9 + Math.min(9, l * 0.35), venue: VENUES[Math.min(VENUES.length - 1, Math.floor((l - 1) / 3))],
        text: kind === 'taps' ? 'Tap ' + need + ' times in ' + time + ' seconds' : kind === 'groove' ? 'Hit the mark ' + need + ' times. Misses cost half a hit' : 'Keep the crowd going for ' + time + ' seconds',
        pay: Math.max(clickPower() * 40, steadyPs() * 25) * Math.min(3, 1 + l * 0.05), gold: l % 10 === 0 ? 1 : 0 };
    }
    function startGig(round){ if (now.gig) return; const g = gigInfo(round); now.gig = Object.assign(g, { left:g.time, have: g.kind === 'crowd' ? 50 : 0 }); }
    function endGig(won){
      const g = now.gig; now.gig = null; if (!won) return { won:false };
      earn(g.pay); if (g.gold){ s.gold += g.gold; s.goldEver += g.gold; }
      s.gig++; count('gigs', 1); return { won:true, pay:g.pay, gold:g.gold };
    }

    // ---------- goals and trophies ----------
    function fillGoals(){
      while (s.goals.length < 3){
        const free = GOALS.filter(d => !s.goals.some(g => g.id === d.id)), d = free[Math.floor(Math.random() * free.length)];
        s.goals.push({ id:d.id, n:d.n(Math.floor(s.goalsDone / 2)), have:0 });
      }
    }
    function count(id, n){ s.stats[id] += n; s.goals.forEach(g => { if (g.id === id) g.have = Math.min(g.n, g.have + n); }); }
    const goalText = g => GOALS.find(d => d.id === g.id).unit(g.n), goalPay = () => Math.max(clickPower() * 40, steadyPs() * 40);
    function claimGoal(id){
      const i = s.goals.findIndex(g => g.id === id); if (i < 0 || s.goals[i].have < s.goals[i].n) return 0;
      const p = goalPay(); earn(p); s.goals.splice(i, 1); s.goalsDone++; fillGoals(); return p;
    }
    function newTrophies(){ const out = []; SHELF.forEach(t => { if (!s.shelf[t[0]] && t[2](s) >= t[3]){ s.shelf[t[0]] = 1; out.push(t[0]); } }); return out; }

    // ---------- buying ----------
    function buyGen(gen, n){ const c = cost(gen, n); if (!(n > 0) || s.grooves < c) return false; s.grooves -= c; s.generatorCounts[gen.id] = owned(gen.id) + n; count('buys', n); return true; }
    function buyUp(u){ if (s.upgradesBought[u.id] || s.grooves < u.cost || locked(u)) return false; s.grooves -= u.cost; s.upgradesBought[u.id] = true; return true; }
    const locked = u => !!u.gen && owned(u.gen) < u.requires;
    function buyPerk(p){ const n = perk(p.id), c = p.cost(n); if (n >= p.max || s.gold < c) return false; s.gold -= c; s.perks[p.id] = n + 1; return true; }

    // ---------- gold records: starting over, stronger ----------
    const goldFor = () => s.run < GOLD0 ? 0 : Math.floor(Math.pow(s.run / GOLD0, 0.2) * 3);
    const nextGoldAt = () => Math.max(GOLD0, Math.pow((goldFor() + 1) / 3, 5) * GOLD0);
    function press(){
      const n = goldFor(); if (n < 1) return 0;
      s.gold += n; s.goldEver += n; s.pressings++; s.grooves = startGrooves(perk('start')); s.run = 0; s.generatorCounts = {}; s.upgradesBought = {};
      Object.assign(now, { heat:0, charge:0, fever:0, rush:0, hands:0, gig:null });
      return n;
    }

    // ---------- time ----------
    // dt in seconds; open: the game is on screen. Returns what happened, for the screen to show.
    function tick(dt, open){
      const ev = {}; now.t += dt; earn(totalPs() * dt);
      if (!open) return ev;
      ['fever', 'rush', 'hands'].forEach(k => { if (now[k] > 0) now[k] = Math.max(0, now[k] - dt); });
      if (now.t - now.lastTap > 1.2) now.heat = Math.max(0, now.heat - 14 * dt);
      if (now.note > 0){ now.note -= dt; if (now.note <= 0) now.nextNote = noteGap(); }
      else if ((now.nextNote -= dt) <= 0) now.note = 9;
      if (perk('auto')) earn(clickPower() * perk('auto') * dt);
      const g = now.gig;
      if (g){
        g.left -= dt; if (g.kind === 'crowd') g.have -= g.drain * dt;
        if (g.kind === 'crowd' ? g.have <= 0 : false) ev.gig = endGig(false);
        else if (g.kind !== 'crowd' && g.have >= g.need) ev.gig = endGig(true);
        else if (g.left <= 0) ev.gig = endGig(g.kind === 'crowd');
      }
      return ev;
    }
    // What the machines made while nobody was looking (seconds away): a tenth of normal, at most 8 hours, more with Night shift.
    function away(sec){ if (!(sec > 60)) return 0; const n = steadyPs() * Math.min(sec, 8 * 3600) * (0.1 + perk('night') * 0.1); earn(n); return n; }

    function formatNum(n){
      if (n < 1000) return (Math.round(n * 10) / 10).toString();
      const u = ['K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc']; let i = -1; while (n >= 1000 && i < u.length - 1){ n /= 1000; i++; }
      return n >= 1e6 ? n.toExponential(2) : n.toFixed(n < 10 || i > 0 ? 2 : 1) + u[i];
    }
    fillGoals();
    return { GENERATORS, CLICK_UPGRADES, GEN_UPGRADES, GLOBAL_UPGRADES, PERKS, SHELF, get s(){ return s; }, now, load, earn, owned, perk, cost, canBuy, nextMile, genPs, allPs, clickPower, steadyPs, totalPs, forever, heatMult, tapMult,
      markWidth, tap, startFever, catchNote, gigInfo, startGig, endGig, goalText, goalPay, claimGoal, newTrophies, buyGen, buyUp, locked, buyPerk, goldFor, nextGoldAt, startGrooves, press, tick, away, formatNum };
  };
