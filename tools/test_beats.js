// Plays thousands of Beat Buddies fights (www/games/beats/core.js and run.js) and checks the rules hold: HP stays in range, every fight ends,
// every move works, no type or stat spread runs away with it, and tours are won about as often as they should be.
// Usage: node tools/test_beats.js [fights | bands | tours0 | tours1 | tours2 | shows | perks | faces | moves1 | moves2 | moves3 | moves4]. No part named: everything (about 40 s). The parts can run at the same time.
const B = require('../www/games/beats/core.js'), R = require('../www/games/beats/run.js');
let seed = 7; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const g = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(6.2832 * rnd());
let bad = 0; const ok = (c, t) => { if (!c) { bad++; if (bad < 20) console.log('FAIL', t); } };
const FE = Object.keys(B.WHY);
const clip = type => { const f = {}; FE.forEach(k => f[k] = g() * .9); f.quiet = -f.loud; f.ins = -f.voc; return { f, type: type || B.LOOP[Math.floor(rnd() * 8)], key: rnd(), hits: 2 + Math.floor(rnd() * 4) }; };
const HOWS = Object.keys(B.HOW), tune = l => { l.forEach(q => { if (rnd() < .4) { q.at = Array.from({ length: 1 + Math.floor(rnd() * B.MAXHITS) }, () => rnd() * 3).sort((a, b) => a - b); q.how = HOWS[Math.floor(rnd() * HOWS.length)]; } }); return l; };   // hits the player placed
for (const how of HOWS) for (let n = 1; n <= B.MAXHITS; n++) { const p = B.parts({ at: Array(n).fill(1), how }, B.M.headbang); ok(p.length === n && Math.abs(p.reduce((a, b) => a + b, 0) - 1) < 1e-9 && p.every(x => x > 0), 'parts ' + how + n); }
const PK = Object.keys(B.PERKS), perks = n => Object.fromEntries(Array.from({ length: n }, () => [PK[Math.floor(rnd() * PK.length)], 1])), showOf = c => B.learnable(c, 6, B.SHOWS)[0], other = t => B.LOOP[(B.LOOP.indexOf(t) + 2 + Math.floor(rnd() * 5)) % 8],
  faceOf = type => { const t = other(type); return { show: B.make('turn', clip(t)), face: { type: t, mv: tune(B.moveset([0, 1, 2, 3, 4].map(() => clip(rnd() < .6 ? t : null)), t, B.FACES)) } }; };
const rp = () => Object.fromEntries(B.KEYS.map(k => [k, rnd()]));
const mk = (n, o = {}) => { const type = o.type || B.LOOP[Math.floor(rnd() * 8)], style = o.style || B.STYLES[Math.floor(rnd() * 8)], st = B.stats(o.p || rp(), style); return B.buddy({ name: n, type, style, st: B.perked(st, o.pk), crit: rnd() * 5, pk: o.pk || {}, show: o.show, face: o.face, at: o.at, moves: tune(o.moves || B.moveset([0, 1, 2, 3, 4].map(() => ({ ...clip(rnd() < .6 ? type : null), st, style })), type)) }); };
// one song each, or two whole bands (o as in Battle); acts: how the first side chooses
function fight(a, b, sa = .6, sb = .6, o, tap = 0) {
  const F = new B.Battle([].concat(a), [].concat(b), rnd, o), all = F.team[0].concat(F.team[1]), enc = new Map();
  while (F.over == null) {
    const acts = {}; [0, 1, 2, 3].forEach(w => { if (!F.s[w]) return; acts[w] = F.choose(w, w % 2 ? sb : sa, true); if (o && o.wild && w % 2 === 0 && F.catchable(1) && F.odds(1) > .55 && rnd() < (o.want ?? .5)) acts[w] = { cat: 1 }; });
    const was = all.map(s => s.v.lost === F.n), e = F.turn(acts); if (tap && F.over == null) F.cheer(0, tap);
    F.hype.forEach(h => ok(h >= 0 && h <= 100, 'hype ' + h)); all.forEach((s, i) => { ok(!(was[i] && s.v.lost === F.n && s.cond !== 'sleep' && !s.v.awake), 'two lost turns in a row'); const n = s.v.encore ? (enc.get(s) || 0) + 1 : 0; enc.set(s, n); ok(n <= 3, 'stuck in repeat ' + n); });
    let use = null;
    for (const x of e) {
      if (x.t === 'use') { ok(!use, 'use inside use'); use = x; } if (x.t === 'end') { ok(use, 'end without use'); use = null; } if (x.t === 'hit') ok(use, 'hit outside use');
      if (x.hp != null) ok(x.hp >= 0 && Number.isInteger(x.hp), 'hp ' + x.t + x.hp); if (x.d != null) ok(x.d > 0 && Number.isFinite(x.d), 'damage ' + x.t + x.d);
      if (x.w != null) ok(x.w >= 0 && x.w < 4, 'place'); if (x.s) ok(!/undefined|NaN|null/.test(x.s), x.s);
    }
    ok(!use, 'use never ended'); ok(e.length, 'empty turn'); ok(F.n <= 100, 'endless'); all.forEach(s => ok(s.hp >= 0 && s.hp <= s.max, 'hp range'));
    if (F.over == null) { F.open(0).forEach(w => { const f = F.next(w); ok(f, 'nobody to send'); F.send(w, f); }); ok(F.live(0).length && F.live(1).length, 'empty stage'); [0, 1].forEach(d => ok(F.live(d).length === Math.min(F.out[d], F.live(d).length + F.bench(d).length), 'a place left empty')); }
  }
  return F;
}
const PART = process.argv[2] || 'all', on = p => PART === 'all' || PART === p;
if (on('fights')) {
const N = 7000, use = {}, win = {}, type = {}; let turns = [], first = 0, capped = 0;
for (let i = 0; i < N; i++) { const a = mk('A'), b = mk('B'), F = fight(a, b); turns.push(F.n); if (F.n >= 100) capped++; if (F.over === 0) first++;
  F.team.map(t => t[0]).forEach((s, w) => { s.moves.forEach(q => { use[q.id] = (use[q.id] || 0) + 1; if (F.over === w) win[q.id] = (win[q.id] || 0) + 1; }); (type[s.own] = type[s.own] || [0, 0])[0]++; if (F.over === w) type[s.own][1]++; }); }
turns.sort((a, b) => a - b); console.log('turns: median', turns[N >> 1], '10%', turns[N / 10], '90%', turns[N * .9], 'capped', capped, '| first side wins', (first / N).toFixed(3));
ok(turns[N >> 1] >= 4 && turns[N >> 1] <= 6 && turns[N * .9] <= 8, 'fights are too short or too long'); console.log('type win rate', Object.entries(type).map(([k, v]) => k + ' ' + (v[1] / v[0]).toFixed(2)).join('  '));
// the playstyles against each other: none runs away with it, and which one meets which matters
{ const N2 = 160, T = B.STYLES.map(a => B.STYLES.map(b => { let w = 0; for (let i = 0; i < N2; i++) w += fight(mk('A', { style: a }), mk('B', { style: b }), .8, .8).over === 0; return w / N2; })), avg = T.map(l => l.reduce((x, y) => x + y) / 8); B.STYLES.forEach((k, i) => { console.log(k.padEnd(10), avg[i].toFixed(2), '|', T[i].map(x => x.toFixed(2)).join(' ')); ok(avg[i] > .42 && avg[i] < .58, 'the ' + k + ' is off'); });
  const lib = Array.from({ length: 200 }, () => ({ st: B.stats(rp()), m: Object.fromEntries(B.MOODS.map(k => [k, g()])) })), c = {}; B.styles(lib).forEach(k => c[k] = (c[k] || 0) + 1); console.log('styles in a library', JSON.stringify(c)); ok(B.STYLES.every(k => c[k] >= 8), 'a style nobody has'); }
for (const k of B.KEYS) { let w = 0; for (let i = 0; i < 1200; i++) { const p = Object.fromEntries(B.KEYS.map(x => [x, .4])); p[k] = 1; w += fight(mk('A', { p }), mk('B', { p: Object.fromEntries(B.KEYS.map(x => [x, .5])) })).over === 0; } console.log('all into', k, (w / 1200).toFixed(2)); ok(w / 1200 > .42 && w / 1200 < .6, 'the stat ' + k + ' is worth too much or too little'); }
}
// every perk and every Showtime at work in fights: nothing breaks, and none is useless or a sure win
if (on('shows') || on('perks')) {
  for (let i = 0; i < 3000; i++) fight(mk('A', { pk: perks(5), show: showOf(clip()), at: rnd() }), mk('B', { pk: perks(3), show: showOf(clip()) }));
  const seen = new Set(); for (let i = 0; i < 1500; i++) B.learnable(clip(), 6, B.SHOWS).forEach(q => seen.add(q.id)); ok(seen.size === B.SHOWS.length, 'some Showtimes are never offered');
  const edge = (f) => { let w = 0; const n = 900; for (let i = 0; i < n; i++) w += fight(mk('A', f()), mk('B'), .6, .6, null, 8).over === 0; return w / n; };
  const sh = !on('shows') ? [] : B.SHOWS.map(id => [id, edge(() => { const c = clip(); return { show: B.make(id, c) }; })]).sort((a, b) => b[1] - a[1]), pk = !on('perks') ? [] : PK.filter(k => !B.PERKS[k].show && k !== 'encore' && k !== 'tips').map(k => [k, edge(() => ({ pk: { [k]: 1 } }))]).sort((a, b) => b[1] - a[1]);
  console.log('with a Showtime against without:', sh.map(x => x[0].slice(2) + ' ' + x[1].toFixed(2)).join(', ')); console.log('with one perk:', pk.map(x => x[0] + ' ' + x[1].toFixed(2)).join(', ')); console.log(B.M.s_sad1.d);
  if (sh.length) ok(sh[0][1] < .85 && sh[sh.length - 1][1] > .55, 'a Showtime is off'); if (pk.length) ok(pk[0][1] < .72 && pk[pk.length - 1][1] > .49, 'a perk is off');
}
// Two-Faced: every move of its pool at work, how much the switch is worth, and which songs have two sides
if (on('faces')) {
  const seen = new Set(), used = new Set(), T = () => { const type = B.LOOP[Math.floor(rnd() * 8)]; return { type, ...faceOf(type) }; };
  for (let i = 0; i < 1500; i++) B.learnable(clip(), 6, B.FACES).forEach(q => { ok(B.FACES.includes(q.id), 'not a Two-Faced move'); seen.add(q.id); }); ok(seen.size === B.FACES.length && B.FACES.length === 50, 'some Two-Faced moves are never offered');
  ok(!B.ALL.some(i => B.M[i].tf), 'a Two-Faced move in the regular pool'); let turned = 0, late = 0; const N = 3000;
  for (let i = 0; i < N; i++) { const F = fight(Array.from({ length: 1 + i % 3 }, () => mk('A', { ...T(), pk: perks(2) })), Array.from({ length: 1 + i % 2 }, () => mk('B', T())), .6, .6, { out: [1 + i % 2, 1 + i % 2] }, 8); F.team.flat().forEach(s => { if (!s.turned) return ok(s.moves.every(q => !B.M[q.id].tf), 'has the moves without the switch'); turned++; ok(s.moves.length === 5 && s.moves.every(q => B.M[q.id].tf) && s.own === s.face.type && s.shows === 0, 'switched wrong'); s.moves.forEach(q => q.left < B.M[q.id].u && used.add(q.id)); }); }
  ok(B.FACES.every(i => used.has(i) || /^counter/.test(B.M[i].x || '')), 'never used: ' + B.FACES.filter(i => !used.has(i)));   // a counter is only ever the player's own pick
  const edge = (f, g) => { let w = 0; const n = 2500; for (let i = 0; i < n; i++) { const F = fight(mk('A', f()), mk('B', g()), .6, .6, null, 8); w += F.over === 0; } return w / n; }, a = edge(T, () => ({})), b = edge(T, () => ({ show: showOf(clip()) }));
  console.log('switched', (turned / N).toFixed(2), 'a fight | Two-Faced against no Showtime', a.toFixed(2), '| against a Showtime', b.toFixed(2)); ok(a > .66 && a < .86, 'the switch is off'); ok(b > .5 && b < .68, 'the switch against a Showtime is off');
  // each move, among songs that have already switched
  const on2 = id => { const type = B.LOOP[Math.floor(rnd() * 8)], l = tune(B.moveset([0, 1, 2, 3, 4].map(() => clip(rnd() < .6 ? type : null)), type, B.FACES)); if (id && !l.some(q => q.id === id)) { const at = l.findIndex(z => (B.M[z.id].c === 'X') === (B.M[id].c === 'X')); l[at < 0 ? 0 : at] = B.make(id, clip(type)); } return mk('F', { type, moves: l }); };
  const rate = B.FACES.map(id => { let w = 0; const n = 500; for (let i = 0; i < n; i++) w += fight(on2(id), on2(), .9, .6).over === 0; return [id.slice(2), w / n]; }).sort((x, y) => y[1] - x[1]); console.log(rate.map(x => x[0] + ' ' + x[1].toFixed(2)).join(', '));
  ok(rate[0][1] < .72, 'a Two-Faced move is far too strong'); ok(rate[49][1] > .36, 'a Two-Faced move is far too weak');
  const sec = (a, b, voc, en, ins, gen, md) => [a, b, 'x', voc, en, ins, gen, md, ''];
  const beat = B.split([sec(0, 60, 80, 30, 'vocals+piano', 'Ballad', 'sad'), sec(60, 120, 80, 45, 'vocals+piano+strings', 'Ballad', 'sad'), sec(120, 200, 70, 90, 'vocals+drums+bass', 'Trap', 'aggressive')]), pop = B.split([sec(0, 12, 5, 30, 'synthesizer', 'Pop', ''), sec(12, 45, 85, 40, 'vocals+drums+bass', 'Pop', 'party'), sec(45, 75, 95, 80, 'vocals+drums+bass+synthesizer', 'Pop', 'party'), sec(75, 105, 85, 45, 'vocals+drums+bass', 'Pop', 'party'), sec(105, 140, 95, 85, 'vocals+drums+bass+synthesizer', 'Pop', 'party')]), short = B.split([sec(0, 170, 80, 30, 'piano', 'Ballad', 'sad'), sec(170, 185, 70, 90, 'drums', 'Trap', 'aggressive')]);
  ok(beat.ok && beat.two.at[0][0] === 120, 'a song that changes halfway'); ok(!pop.ok, 'verse and chorus is not two songs'); ok(!short.ok, 'a short outburst is not a half'); ok(B.split([]) === null && B.split(null) === null, 'no sections');
}
// bands, two at once, swapping and catching; and moves that go first or last do so
if (on('bands')) {
  const team = n => Array.from({ length: n }, () => mk('S' + Math.floor(rnd() * 99), { pk: perks(2), show: rnd() < .4 ? showOf(clip()) : null, at: rnd() < .2 ? rnd() : 1 })); let T = 0, N = 6000, wins = 0, sw = 0, c = 0, tries = 0; const p = [];
  for (let i = 0; i < N; i++) { const a = 1 + Math.floor(rnd() * 4), b = 1 + Math.floor(rnd() * 4), wild = b < 3 && rnd() < .5, F = fight(team(a), team(b), .6, .6, { out: [rnd() < .5 ? 2 : 1, rnd() < .5 ? 2 : 1], wild }); T += F.n; wins += F.over === 0; if (wild) { tries++; if (F.caught) { c++; ok(F.over === 0 && F.caught.hp > 0, 'caught wrong'); } } }
  console.log('bands: turns', (T / N).toFixed(1), '| first side wins', (wins / N).toFixed(2), '| caught', (c / tries).toFixed(2));
  const st = B.stats({}); for (const id of B.ALL.filter(i => B.M[i].r < 0)) for (const foe of B.ALL.filter(i => B.M[i].r >= 0 && B.M[i].x !== 'fly')) for (const spd of [[60, 160], [160, 60]]) { const one = (n, i, v) => B.buddy({ name: n, type: 'ed', st: { ...st, spd: v }, moves: [B.make(i, clip())] }), F = new B.Battle([one('A', id, spd[0])], [one('B', foe, spd[1])], rnd), u = F.turn({ 0: { m: 0, t: 1 }, 1: { m: 0, t: 0 } }).filter(e => /^(use|charge)$/.test(e.t)); ok(!u.length || u[0].w === 1 || u.length === 1 && F.over == null && false, id + ' went before ' + foe); }
  for (const [x, y] of [['grudge', 'payback'], ['grudge', 'grudge'], ['mirrorball', 'grudge']]) { const one = (n, i, v) => B.buddy({ name: n, type: 'ed', st: { ...st, spd: v }, moves: [B.make(i, clip())] }), F = new B.Battle([one('A', x, 160)], [one('B', y, 60)], rnd), u = F.turn({ 0: { m: 0, t: 1 }, 1: { m: 0, t: 0 } }).filter(e => e.t === 'use'); ok(u[0].w === 1, 'the faster of two last moves goes last'); }
}
// whole tours, by someone who picks casually, gets some taps in time, catches what is worn down and takes cards at random
const TR = [0, 1, 2].filter(t => on('tours' + t)); if (TR.length) { const seen = new Set(), PL = require('../www/games/beats/places.js'); let subs = 0, ambush = 0;
  const ids = Array.from({ length: 30 }, (_, i) => 's' + i), lib = {}; ids.forEach(id => { const type = B.LOOP[Math.floor(rnd() * 8)]; lib[id] = { id, type }; });
  const tour = (t, show, me = .35, two) => { ids.forEach(id => { const l = lib[id]; l.style = B.STYLES[Math.floor(rnd() * 8)]; l.st = B.stats(rp(), l.style); l.mv = B.moveset([0, 1, 2, 3, 4].map(() => ({ ...clip(rnd() < .6 ? l.type : null), st: l.st, style: l.style })), l.type); });
    const lead = lib[ids[Math.floor(rnd() * 30)]], own = Object.fromEntries(ids.map(i => [i, lib[i].mv])), run = R.start({ songs: ids.filter(i => i !== lead.id).map(i => lib[i]), tour: t, lead: { id: lead.id, mv: lead.mv.slice(0, R.START) } }, rnd), tf = two && faceOf(lead.type), sw = tf ? tf.show : show ? showOf(clip()) : null; if (sw) run.show = 1; let turns = 0, fights = 0, c = 0;
    ok(run.map.length === R.ROWS && run.map.every((row, y) => row.every((n, k) => (y === R.ROWS - 1 || n.to.length) && (!n.foe || n.foe.every(f => lib[f]) && new Set(n.foe).size === n.foe.length) && (!y || run.map[y - 1].some(p => p.to.includes(k))))), 'a stop without a way in or out');
    // touches things at random until something jumps out (true) or there is nothing more to do here
    const stroll = run => { let k = 0; while (run.at && run.over == null) { ok(k++ < 40, 'stuck in ' + run.at.p); if (k > 40) return false; const L = R.look(run).it, i = Math.floor(rnd() * L.length); seen.add(run.at.p + '/' + run.at.s); if (run.at.used.includes(i)) { if (run.at.used.length === L.length) run.at = null; continue; } const g = R.touch(run, i, ids, rnd); if (g.sub) subs++; if (g.none) { if (L.length < 2) run.at = null; continue; } if (g.foe) { ambush++; return true; } R.on(run); } return false; };
    while (run.over == null) { const o = R.open(run), s0 = R.step(run, o[Math.floor(rnd() * o.length)]); do { const n = run.mob || s0;
      if (n.foe) { const P = R.power(run, n), W = R.foes(run, n, ids, rnd); ok(W.ids.every(i => !run.band.some(b => b.id === i)), 'fighting your own song'); ok(W.out[0] <= R.alive(run).length, 'two needed, one there');
        for (;;) { const mine = run.band.map(b => B.buddy({ id: b.id, name: b.id, type: lib[b.id].type, st: B.perked(lib[b.id].st, run.pk), moves: b.mv, show: b.id === lead.id ? sw : null, face: b.id === lead.id && tf ? tf.face : null, pk: run.pk, at: b.hp, crit: 2 })), F = fight(mine, W.ids.map(i => B.buddy({ id: i, name: i, type: lib[i].type, st: R.scaled(lib[i].st, P.st), moves: lib[i].mv.slice(0, P.moves), crit: 2, show: P.show ? showOf(clip()) : null })), me, P.skill, { out: W.out, wild: W.wild, grit: P.grit, want: run.band.length < R.BAND ? .8 : .1 }, run.pk.taps ? 16 : 8);
          turns += F.n; fights++; if (F.over === 0) { run.band.forEach((b, i) => b.hp = mine[i].hp / mine[i].max); if (F.caught) { c++; R.join(run, { id: F.caught.id, hp: F.caught.hp / F.caught.max, mv: lib[F.caught.id].mv.slice(0, R.START) }, run.band.length - 1); } break; } if (!R.again(run)) { run.over = 'lost'; break; } }
        if (run.over) break; if (n.t === 'boss') { run.won++; run.over = 'won'; break; } R.win(run, n, rnd); if (n.t === 'rival' && run.band.length < R.BAND) R.join(run, { id: W.ids[0], hp: .6, mv: lib[W.ids[0]].mv.slice(0, R.START) }); const cs = R.cards(run, own, n.t === 'rival', rnd); ok(cs.length === 3, 'not three cards'); ok(R.take(run, cs[Math.floor(rnd() * 3)]), 'card not taken'); R.on(run); }
      else if (n.t === 'rest') R.rest(run); else if (n.t === 'shop') R.shop(run, own, rnd).forEach(x => { if (run.tips >= x.p && rnd() < .7) { run.tips -= x.p; R.take(run, x.c); } }); else R.arrive(run, R.place(n));
      } while (stroll(run)); if (run.over == null) R.back(run);
      ok(run.band.length <= R.BAND && run.band.every(b => b.hp >= 0 && b.hp <= 1 && b.mv.length <= R.MAXMV) && R.alive(run).length && run.tips >= 0 && !JSON.stringify(run).includes('undefined'), 'the run is broken'); }
    return [run.over === 'won', run.won, turns / fights, R.prize(run), c]; };
  const want = [[.6, .88], [.35, .65], [.12, .38]]; TR.forEach(t => { const go = (show, two) => { const l = Array.from({ length: 500 }, () => tour(t, show, .35, two)), m = k => l.reduce((a, x) => a + +x[k], 0) / l.length; return [0, 1, 2, 3, 4].map(m); }, a = go(false), b = go(true), d = go(true, true); console.log(R.TOURS[t].n.padEnd(9), 'finished: no Showtime', a[0].toFixed(2), '| with', b[0].toFixed(2), '| Two-Faced', d[0].toFixed(2), '| wins', b[1].toFixed(1), '| turns a fight', b[2].toFixed(1), '| points', b[3].toFixed(0), '| caught', b[4].toFixed(1)); ok(b[0] >= want[t][0] && b[0] <= want[t][1], R.TOURS[t].n + ' is off'); ok(d[0] >= a[0] && d[0] <= Math.min(.94, b[0] + .2), 'Two-Faced makes tours too easy or too hard'); });
  const every = Object.entries(PL.ALL).flatMap(([k, v]) => Object.keys(v).map(s => k + '/' + s)); ok(every.every(k => seen.has(k)), 'never seen: ' + every.filter(k => !seen.has(k))); console.log('places', every.length, '| areas a tour', (subs / 1500 / TR.length).toFixed(2), '| ambushes', (ambush / 1500 / TR.length).toFixed(2));
}
// each move against the average: the same fight set with that move in the first slot
const MV = [1, 2, 3, 4].filter(i => on('moves' + i)); if (MV.length) {
const rate = B.ALL.filter((id, i) => MV.includes(i % 4 + 1)).map(id => { const fits = B.STYLES.filter(k => B.inKit(id, k)), who = () => ({ style: fits[Math.floor(rnd() * fits.length)] }); let w = 0; const n = 400; for (let i = 0; i < n; i++) { let a = mk('A', who()); for (let k = 0; k < 6 && B.suits(B.M[id], a.st) <= 0; k++) a = mk('A', who()); if (!a.moves.some(q => q.id === id)) { const c = clip(a.type), q = B.make(id, c); q.left = B.M[id].u; const at = a.moves.findLastIndex(z => (B.M[z.id].c === 'X') === (B.M[id].c === 'X')); a.moves[at < 0 ? 0 : at] = q; } w += fight(a, mk('B'), .9, .6).over === 0; } return [id, w / n]; }).sort((a, b) => b[1] - a[1]);
console.log(rate.map(x => x[0] + ' ' + x[1].toFixed(2)).join(', '));
ok(rate[0][1] < .68, 'a move is far too strong'); ok(rate[rate.length - 1][1] > .38, 'a move is far too weak');
}
if (on('fights')) {
// how varied the offers are
// no move does the same as another, and none is simply worse than another of its kind
{ const list = [B.ALL, B.FACES, B.SHOWS], sig = q => q.fx.map(e => JSON.stringify(Object.fromEntries(Object.entries(e).filter(([k]) => k !== 'ch')))), ac = q => q.a || 101;
  list.forEach((l, n) => { const text = {}; l.forEach(id => { const q = B.M[id], k = q.c + q.d; if (n < 2) ok(!text[k] || /^counter/.test(q.x || ''), id + ' reads the same as ' + text[k]); text[k] = id;
    l.forEach(o => { const z = B.M[o]; if (o === id || z.c !== q.c || (q.x || '') !== (z.x || '') || q.use !== z.use || n === 2 && q.t !== z.t) return; const mine = sig(q), his = sig(z), bad = z.fx.some(e => e.rc || e.sdn) && !q.fx.some(e => e.rc || e.sdn), more = mine.every(e => { const i = his.indexOf(e); return i >= 0 && (z.fx[i].ch || 100) >= (q.fx[mine.indexOf(e)].ch || 100); }); ok(!(more && !bad && z.p >= q.p && ac(z) >= ac(q) && z.u >= q.u && z.r >= q.r && !!z.cr >= !!q.cr && !!z.all >= !!q.all), id + ' is never better than ' + o); }); }); }); }
// what an attack hits for and what it does besides add up to about the same for all: no more damage for the same extras, no more extras for the same damage
{ const ST = { burn: 32, haunt: 32, sleep: 40, skip: 30, daze: 30 }, K = { pow: 18, sol: 18, grd: 18, spi: 18, spd: 14, acc: 18 }, price = q => q.fx.reduce((t, e) => { const c = (e.ch || 100) / 100; return t + (e.st ? ST[e.st] * c : e.up || e.dn ? K[e.up || e.dn] * e.n * c * (e.n > 1 ? .7 : 1) : e.sdn ? -K[e.sdn] : e.fl ? e.fl * .4 : e.dr ? q.p * e.dr * .7 : e.rc ? -q.p * e.rc * .7 : e.hl ? e.hl * 90 : e.sg ? 12 : e.wl ? 12 : e.rs || e.cl ? 10 : e.lc ? 20 : e.cu ? 24 * e.cu : e.en ? 22 * e.en : e.sb ? 22 : 0); }, 0);
  [[B.ALL, 78, 98], [B.FACES, 95, 126]].forEach(([l, lo, hi]) => { const v = l.filter(id => B.M[id].p && !B.M[id].x && B.M[id].c !== 'X').map(id => { const q = B.M[id]; return [id, Math.round((q.p + price(q)) * (q.a || 104) / 100 + (q.r > 0 ? 18 + 8 * (q.r - 1) : 0) + (q.cr ? q.p * .1 : 0))]; }).sort((a, b) => b[1] - a[1]); console.log('worth:', v.map(x => x.join(' ')).join(', ')); v.forEach(x => ok(x[1] >= lo && x[1] <= hi, x[0] + ' is worth ' + x[1] + ', not between ' + lo + ' and ' + hi)); }); }
const top = {}; for (let i = 0; i < 3000; i++) B.learnable(clip(), 6).forEach(q => top[q.id] = (top[q.id] || 0) + 1);
const t = Object.entries(top).sort((a, b) => b[1] - a[1]); console.log('moves', B.ALL.length, '| offered', t.length, '| most', t.slice(0, 5).map(x => x[0] + ' ' + (x[1] / 30).toFixed(0) + '%').join(', '), '| least', t.slice(-5).map(x => x[0] + ' ' + (x[1] / 30).toFixed(0) + '%').join(', '));
ok(t.length === B.ALL.length, 'some moves are never offered');
// two judges who disagree: both must be heard
{ const mix = { f: { anger: 1.5, gtr: 1.8, drm: 1.2, loud: 1, quiet: -1, voc: -.5, ins: .5 }, pick: { sad: 2, tender: 1.2, eerie: .5, anger: -.5, joy: -1 }, type: 'ed', key: 'j', hits: 3 }, l = B.learnable(mix, 6); console.log('angry sound, sad feeling ->', l.map(q => q.id + ' (' + q.by + ')').join(', ')); ok(l.some(q => q.by === 'tag') && l.some(q => q.by === 'pick'), 'one judge was drowned out'); ok(new Set(l.map(q => q.id)).size === 6, 'same move twice'); }
// clips anyone could name: the picker has to land near them
const near = (f, want, t) => { const l = B.learnable({ f, type: 'ed', key: t, hits: 3 }, 6).map(q => q.id); console.log(t, '->', l.join(', ')); ok(want.filter(w => l.includes(w)).length >= 2, t); };
near({ anger: 2, loud: 1.5, quiet: -1.5, gtr: 1.8, drm: 1.2, voc: -1, ins: 1, calm: -1.5, tender: -1.5 }, ['headbang', 'facemelt', 'chainsaw', 'moshpit', 'ignite', 'rampage'], 'metal riff');
near({ calm: 1.8, tender: 1.5, quiet: 1.5, loud: -1.5, aco: 1.8, voc: 1, ins: -1, anger: -1.5, drm: -1 }, ['lullaby', 'candles', 'serenade', 'whisper', 'softlanding', 'bittersweet'], 'soft voice and acoustic guitar');
near({ sad: 2, str: 1.8, pno: 1.5, voc: .5, joy: -1.5, drm: -1 }, ['heartdrain', 'teardrop', 'sadsong'], 'sad strings and piano');
near({ dream: 1.8, syn: 1.8, rise: 1.5, bas: 1, voc: -1, ins: 1 }, ['dreamwave', 'hypno', 'fog', 'dropit', 'dizzy'], 'dreamy synths building up');
}
console.log(bad ? bad + ' problems' : 'All good.'); process.exit(bad ? 1 : 0);
