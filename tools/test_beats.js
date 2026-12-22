// Plays thousands of Beat Buddies fights (www/games/beats/core.js) and checks the rules hold: HP stays in range, every fight ends,
// every move works, no type or stat spread runs away with it. 
// Usage: node tools/test_beats.js [fights | moves1 | moves2]. No part named: everything (about 40 s). The parts can run at the same time.
const B = require('../www/games/beats/core.js');
let seed = 7; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const g = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(6.2832 * rnd());
let bad = 0; const ok = (c, t) => { if (!c) { bad++; if (bad < 20) console.log('FAIL', t); } };
const FE = Object.keys(B.WHY);
const clip = type => { const f = {}; FE.forEach(k => f[k] = g() * .9); f.quiet = -f.loud; f.ins = -f.voc; return { f, type: type || B.LOOP[Math.floor(rnd() * 4)], key: rnd(), hits: 2 + Math.floor(rnd() * 4) }; };
const rp = () => Object.fromEntries(B.KEYS.map(k => [k, rnd()]));
const mk = (n, o = {}) => { const type = o.type || B.LOOP[Math.floor(rnd() * 4)]; return B.buddy({ name: n, type, st: B.stats(o.p || rp()), crit: rnd() * 5, moves: o.moves || B.moveset([0, 1, 2, 3, 4].map(() => clip(rnd() < .6 ? type : null)), type) }); };
function fight(a, b, sa = .6, sb = .6) {
  const F = new B.Battle(a, b, rnd); let ev = 0;
  while (F.over == null) {
    const e = F.turn(F.choose(0, sa), F.choose(1, sb)); ev += e.length;
    let use = null;
    for (const x of e) {
      if (x.t === 'use') { ok(!use, 'use inside use'); use = x; } if (x.t === 'end') { ok(use, 'end without use'); use = null; } if (x.t === 'hit') ok(use, 'hit outside use');
      if (x.hp != null) ok(x.hp >= 0 && x.hp <= F.s[x.w].max && Number.isInteger(x.hp), 'hp ' + JSON.stringify(x)); if (x.d != null) ok(x.d > 0 && Number.isFinite(x.d), 'damage ' + JSON.stringify(x));
      if (x.s) ok(!/undefined|NaN|null/.test(x.s), x.s);
    }
    ok(!use, 'use never ended'); ok(e.length, 'empty turn'); ok(F.n <= 80, 'endless');
  }
  return F;
}
const PART = process.argv[2] || 'all', on = p => PART === 'all' || PART === p;
if (on('fights')) {
const N = 7000, use = {}, win = {}, type = {}; let turns = [], first = 0, capped = 0;
for (let i = 0; i < N; i++) { const a = mk('A'), b = mk('B'), F = fight(a, b); turns.push(F.n); if (F.n >= 80) capped++; if (F.over === 0) first++;
  F.s.forEach((s, w) => { s.moves.forEach(q => { use[q.id] = (use[q.id] || 0) + 1; if (F.over === w) win[q.id] = (win[q.id] || 0) + 1; }); (type[s.own] = type[s.own] || [0, 0])[0]++; if (F.over === w) type[s.own][1]++; }); }
turns.sort((a, b) => a - b); console.log('turns: median', turns[N >> 1], '10%', turns[N / 10], '90%', turns[N * .9], 'capped', capped, '| first side wins', (first / N).toFixed(3));
console.log('type win rate', Object.entries(type).map(([k, v]) => k + ' ' + (v[1] / v[0]).toFixed(2)).join('  '));
for (const k of B.KEYS) { let w = 0; for (let i = 0; i < 1200; i++) { const p = Object.fromEntries(B.KEYS.map(x => [x, .4])); p[k] = 1; w += fight(mk('A', { p }), mk('B', { p: Object.fromEntries(B.KEYS.map(x => [x, .5])) })).over === 0; } console.log('all into', k, (w / 1200).toFixed(2)); }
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
{ const mix = { f: { anger: 1.5, gtr: 1.8, drm: 1.2, loud: 1, quiet: -1, voc: -.5, ins: .5 }, pick: { sad: 2, tender: 1.2, eerie: .5, anger: -.5, joy: -1 }, type: 'ed', key: 'j', hits: 3 }, l = B.learnable(mix, 6); console.log('angry sound, sad feeling ->', l.map(q => B.M[q.id].n + ' (' + q.by + ')').join(', ')); ok(l.some(q => q.by === 'tag') && l.some(q => q.by === 'pick'), 'one judge was drowned out'); ok(new Set(l.map(q => q.id)).size === 6, 'same move twice'); }
// clips anyone could name: the picker has to land near them
const near = (f, want, t) => { const l = B.learnable({ f, type: 'ed', key: t, hits: 3 }, 6).map(q => q.id); console.log(t, '->', l.map(i => B.M[i].n).join(', ')); ok(want.filter(w => l.includes(w)).length >= 2, t); };
near({ anger: 2, loud: 1.5, quiet: -1.5, gtr: 1.8, drm: 1.2, voc: -1, ins: 1, calm: -1.5, tender: -1.5 }, ['headbang', 'facemelt', 'chainsaw', 'moshpit', 'ignite', 'rampage'], 'metal riff');
near({ calm: 1.8, tender: 1.5, quiet: 1.5, loud: -1.5, aco: 1.8, voc: 1, ins: -1, anger: -1.5, drm: -1 }, ['lullaby', 'candles', 'serenade', 'whisper', 'softlanding', 'bittersweet'], 'soft voice and acoustic guitar');
near({ sad: 2, str: 1.8, pno: 1.5, voc: .5, joy: -1.5, drm: -1 }, ['heartdrain', 'teardrop', 'sadsong'], 'sad strings and piano');
near({ dream: 1.8, syn: 1.8, rise: 1.5, bas: 1, voc: -1, ins: 1 }, ['dreamwave', 'hypno', 'fog', 'dropit', 'dizzy'], 'dreamy synths building up');
}
console.log(bad ? bad + ' problems' : 'All good.'); process.exit(bad ? 1 : 0);
