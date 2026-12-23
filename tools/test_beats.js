// Plays thousands of Beat Buddies fights (www/games/beats/core.js and run.js) and checks the rules hold: HP stays in range, every fight ends,
// every move works, no type or stat spread runs away with it, and tours are won about as often as they should be.
// Usage: node tools/test_beats.js [fights | bands | tours0 | tours1 | tours2 | shows | moves1 | moves2]. No part named: everything (about 40 s). The parts can run at the same time.
const B = require('../www/games/beats/core.js'), R = require('../www/games/beats/run.js');
let seed = 7; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const g = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(6.2832 * rnd());
let bad = 0; const ok = (c, t) => { if (!c) { bad++; if (bad < 20) console.log('FAIL', t); } };
const FE = Object.keys(B.WHY);
const clip = type => { const f = {}; FE.forEach(k => f[k] = g() * .9); f.quiet = -f.loud; f.ins = -f.voc; return { f, type: type || B.LOOP[Math.floor(rnd() * 4)], key: rnd(), hits: 2 + Math.floor(rnd() * 4) }; };
const HOWS = Object.keys(B.HOW), tune = l => { l.forEach(q => { if (rnd() < .4) { q.at = Array.from({ length: 1 + Math.floor(rnd() * B.MAXHITS) }, () => rnd() * 3).sort((a, b) => a - b); q.how = HOWS[Math.floor(rnd() * HOWS.length)]; } }); return l; };   // hits the player placed
for (const how of HOWS) for (let n = 1; n <= B.MAXHITS; n++) { const p = B.parts({ at: Array(n).fill(1), how }, B.M.headbang); ok(p.length === n && Math.abs(p.reduce((a, b) => a + b, 0) - 1) < 1e-9 && p.every(x => x > 0), 'parts ' + how + n); }
const PK = Object.keys(B.PERKS), perks = n => Object.fromEntries(Array.from({ length: n }, () => [PK[Math.floor(rnd() * PK.length)], 1])), showOf = c => B.learnable(c, 6, B.SHOWS)[0];
const rp = () => Object.fromEntries(B.KEYS.map(k => [k, rnd()]));
const mk = (n, o = {}) => { const type = o.type || B.LOOP[Math.floor(rnd() * 4)]; return B.buddy({ name: n, type, st: B.perked(B.stats(o.p || rp()), o.pk), crit: rnd() * 5, pk: o.pk || {}, show: o.show, at: o.at, moves: tune(o.moves || B.moveset([0, 1, 2, 3, 4].map(() => clip(rnd() < .6 ? type : null)), type)) }); };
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
ok(turns[N >> 1] >= 7 && turns[N >> 1] <= 12, 'fights are too short or too long'); console.log('type win rate', Object.entries(type).map(([k, v]) => k + ' ' + (v[1] / v[0]).toFixed(2)).join('  '));
for (const k of B.KEYS) { let w = 0; for (let i = 0; i < 1200; i++) { const p = Object.fromEntries(B.KEYS.map(x => [x, .4])); p[k] = 1; w += fight(mk('A', { p }), mk('B', { p: Object.fromEntries(B.KEYS.map(x => [x, .5])) })).over === 0; } console.log('all into', k, (w / 1200).toFixed(2)); }
}
// every perk and every Showtime at work in fights: nothing breaks, and none is useless or a sure win
if (on('shows')) {
  for (let i = 0; i < 3000; i++) fight(mk('A', { pk: perks(5), show: showOf(clip()), at: rnd() }), mk('B', { pk: perks(3), show: showOf(clip()) }));
  const seen = new Set(); for (let i = 0; i < 1500; i++) B.learnable(clip(), 6, B.SHOWS).forEach(q => seen.add(q.id)); ok(seen.size === B.SHOWS.length, 'some Showtimes are never offered');
  const edge = (f) => { let w = 0; const n = 900; for (let i = 0; i < n; i++) w += fight(mk('A', f()), mk('B'), .6, .6, null, 8).over === 0; return w / n; };
  const sh = B.SHOWS.map(id => [id, edge(() => { const c = clip(); return { show: B.make(id, c) }; })]).sort((a, b) => b[1] - a[1]), pk = PK.filter(k => !B.PERKS[k].show && k !== 'encore' && k !== 'tips').map(k => [k, edge(() => ({ pk: { [k]: 1 } }))]).sort((a, b) => b[1] - a[1]);
  console.log('with a Showtime against without:', sh.map(x => x[0].slice(2) + ' ' + x[1].toFixed(2)).join(', ')); console.log('with one perk:', pk.map(x => x[0] + ' ' + x[1].toFixed(2)).join(', ')); console.log(B.M.s_sad1.d);
  ok(sh[0][1] < .85 && sh[sh.length - 1][1] > .55, 'a Showtime is off'); ok(pk[0][1] < .72 && pk[pk.length - 1][1] > .49, 'a perk is off');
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
const TR = [0, 1, 2].filter(t => on('tours' + t)); if (TR.length) {
  const ids = Array.from({ length: 30 }, (_, i) => 's' + i), lib = {}; ids.forEach(id => { const type = B.LOOP[Math.floor(rnd() * 4)]; lib[id] = { id, type }; });
  const tour = (t, show, me = .35) => { ids.forEach(id => { const l = lib[id]; l.st = B.stats(rp()); l.mv = B.moveset([0, 1, 2, 3, 4].map(() => clip(rnd() < .6 ? l.type : null)), l.type); });
    const lead = lib[ids[Math.floor(rnd() * 30)]], own = Object.fromEntries(ids.map(i => [i, lib[i].mv])), run = R.start({ songs: ids.filter(i => i !== lead.id).map(i => lib[i]), tour: t, lead: { id: lead.id, mv: lead.mv.slice(0, R.START) } }, rnd), sw = show ? showOf(clip()) : null; if (sw) run.show = 1; let turns = 0, fights = 0, c = 0;
    ok(run.map.length === R.ROWS && run.map.every((row, y) => row.every((n, k) => (y === R.ROWS - 1 || n.to.length) && (!n.foe || n.foe.every(f => lib[f]) && new Set(n.foe).size === n.foe.length) && (!y || run.map[y - 1].some(p => p.to.includes(k))))), 'a stop without a way in or out');
    while (run.over == null) { const o = R.open(run), n = R.step(run, o[Math.floor(rnd() * o.length)]);
      if (n.foe) { const P = R.power(run, n), W = R.foes(run, n, ids, rnd); ok(W.ids.every(i => !run.band.some(b => b.id === i)), 'fighting your own song'); ok(W.out[0] <= R.alive(run).length, 'two needed, one there');
        for (;;) { const mine = run.band.map(b => B.buddy({ id: b.id, name: b.id, type: lib[b.id].type, st: B.perked(lib[b.id].st, run.pk), moves: b.mv, show: b.id === lead.id ? sw : null, pk: run.pk, at: b.hp, crit: 2 })), F = fight(mine, W.ids.map(i => B.buddy({ id: i, name: i, type: lib[i].type, st: R.scaled(lib[i].st, P.st), moves: lib[i].mv.slice(0, P.moves), crit: 2, show: P.show ? showOf(clip()) : null })), me, P.skill, { out: W.out, wild: W.wild, grit: P.grit, want: run.band.length < R.BAND ? .8 : .1 }, run.pk.taps ? 16 : 8);
          turns += F.n; fights++; if (F.over === 0) { run.band.forEach((b, i) => b.hp = mine[i].hp / mine[i].max); if (F.caught) { c++; R.join(run, { id: F.caught.id, hp: F.caught.hp / F.caught.max, mv: lib[F.caught.id].mv.slice(0, R.START) }, run.band.length - 1); } break; } if (!R.again(run)) { run.over = 'lost'; break; } }
        if (run.over) break; if (n.t === 'boss') { run.won++; run.over = 'won'; break; } R.win(run, n, rnd); if (n.t === 'rival' && run.band.length < R.BAND) R.join(run, { id: W.ids[0], hp: .6, mv: lib[W.ids[0]].mv.slice(0, R.START) }); const cs = R.cards(run, own, n.t === 'rival', rnd); ok(cs.length === 3, 'not three cards'); ok(R.take(run, cs[Math.floor(rnd() * 3)]), 'card not taken'); }
      else if (n.t === 'rest') R.rest(run); else if (n.t === 'shop') R.shop(run, own, rnd).forEach(x => { if (run.tips >= x.p && rnd() < .7) { run.tips -= x.p; R.take(run, x.c); } }); else { const e = R.MYSTERY[n.ev], q = e.ch.filter(z => R.can(run, z)); R.mystery(run, q[Math.floor(rnd() * q.length)], rnd); }
      ok(run.band.length <= R.BAND && run.band.every(b => b.hp >= 0 && b.hp <= 1 && b.mv.length <= R.MAXMV) && R.alive(run).length && run.tips >= 0 && !JSON.stringify(run).includes('undefined'), 'the run is broken'); }
    return [run.over === 'won', run.won, turns / fights, R.prize(run), c]; };
  const want = [[.6, .88], [.35, .65], [.12, .38]]; TR.forEach(t => { const go = show => { const l = Array.from({ length: 500 }, () => tour(t, show)), m = k => l.reduce((a, x) => a + +x[k], 0) / l.length; return [0, 1, 2, 3, 4].map(m); }, a = go(false), b = go(true); console.log(R.TOURS[t].n.padEnd(9), 'finished: no Showtime', a[0].toFixed(2), '| with', b[0].toFixed(2), '| wins', b[1].toFixed(1), '| turns a fight', b[2].toFixed(1), '| points', b[3].toFixed(0), '| caught', b[4].toFixed(1)); ok(b[0] >= want[t][0] && b[0] <= want[t][1], R.TOURS[t].n + ' is off'); });
}
// each move against the average: the same fight set with that move in the first slot
if (on('moves1') || on('moves2')) {
const rate = B.ALL.filter((id, i) => PART === 'all' || (i % 2 ? 'moves2' : 'moves1') === PART).map(id => { let w = 0; const n = 400; for (let i = 0; i < n; i++) { const a = mk('A'); if (!a.moves.some(q => q.id === id)) { const c = clip(a.type), q = B.make(id, c); q.left = B.M[id].u; const at = a.moves.findIndex(z => (B.M[z.id].c === 'X') === (B.M[id].c === 'X')); a.moves[at < 0 ? 0 : at] = q; } w += fight(a, mk('B'), .9, .6).over === 0; } return [id, w / n]; }).sort((a, b) => b[1] - a[1]);
console.log('strongest', rate.slice(0, 12).map(x => x[0] + ' ' + x[1].toFixed(2)).join(', ')); console.log('weakest', rate.slice(-12).map(x => x[0] + ' ' + x[1].toFixed(2)).join(', '));
ok(rate[0][1] < .75, 'a move is far too strong'); ok(rate[rate.length - 1][1] > .33, 'a move is far too weak');
}
if (on('fights')) {
// how varied the offers are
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
