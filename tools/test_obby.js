/* Checks Obby Builder's party without a page: every stage can be finished as it is, the traps do what they say, and
 * whole parties of CPU rivals come out neither always won nor always lost.
 *   node tools/test_obby.js [parties per stage and level, default 1] [easy|normal|hard]
 */
const path = require('path'), D = path.join(__dirname, '../www/games/obby/');
const PPG = require(D + 'gadgets.js'), B = require(D + 'party-bot.js'), R = require(D + 'party-rules.js');
let bad = 0; const fail = m => { bad++; console.log('✗ ' + m); };
let seed = 7; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

for (const k in PPG.defs) { const t = { x: 50, y: 30, type: k, rot: 1 }, env = new Map(); let n = 0; const d = PPG.defs[k]; if (!d.hz) continue; for (let i = 0; i < 600; i++) { const o = []; d.hz(t, i / 60, env, o); for (const s of o) if (Object.values(s).some(v => typeof v === 'number' && !isFinite(v))) fail(k + ': a shape is not a number'); n += o.length ? 1 : 0; } if (!n) fail(k + ' never does anything'); }
for (const it of R.ITEMS) { if (!it.name) fail(it.id + ' has no name'); if (it.k !== 'bomb') for (let r = 0; r < it.turns; r++) if (!it.cells(r).length) fail(it.id + ' has no cells turned ' + r); }

for (const st of R.STAGES) {
  const c = R.open(st), C = R.course(c), t0 = Date.now(), P = B.run(B.plan(C, c.start, { cap: 60000 })), r = B.perform(C, c.start, P);
  console.log(`${st.id}: ${P.ok ? 'finishable' : 'NO WAY'} in ${(r.end.tick / 60).toFixed(1)}s, ${P.count} tries, ${Date.now() - t0}ms`);
  if (!P.ok || !r.end.won) fail(st.id + ' cannot be finished: ' + JSON.stringify(r.end.by));
}
const N = +process.argv[2] || 1;
for (const skill of process.argv[3] ? [process.argv[3]] : ['easy', 'normal', 'hard']) {
  let runs = 0, wins = 0, easy = 0, none = 0, rounds = 0, done = 0, slow = 0, ms = 0, place = 0, slowP = 0, unplaced = 0, turns = 0, thinks = 0, flips = 0, secs = 0, prizes = 0; const by = {};
  for (const st of R.STAGES) for (let g = 0; g < N; g++) {
    const c = R.open(st), n = 4, names = Object.keys(R.CAST).sort(() => rnd() - 0.5), P = [0, 1, 2, 3].map(i => ({ i, name: names[i], cast: names[i], skill, total: 0, mem: R.newMem(), stat: R.newStat() })); let mood = 'open', paths; { const C = R.course(c); paths = [B.perform(C, c.start, B.run(B.plan(C, c.start, { cap: 60000 }))).frames]; }
    for (let rd = 1; rd <= 12; rd++) {
      rounds++; const ids = R.box(n + 2, mood, rnd);
      for (const p of P) { const t0 = Date.now(), id = R.choose(ids, mood, rnd, p); ids.splice(ids.indexOf(id), 1); const it = R.item(id), s = B.run(R.spot(c, it, rd === 1 ? paths : R.aims(p, P, paths), rnd, { me: p.i, care: R.LEVELS[skill].care })); turns++; if (s) R.place(c, it, s.x, s.y, s.r, p.i); else unplaced++; const t = Date.now() - t0; place += t; slowP = Math.max(slowP, t); }
      const C = R.course(c), res = [], pp = [];
      for (const p of P) { const t0 = Date.now(), r = B.run(R.rival(c, C, p, rnd)), t = Date.now() - t0; ms += t; slow = Math.max(slow, t); pp.push(r.frames); thinks += r.thinks; secs += r.frames.length / 60; for (let i = 6; i < r.frames.length; i++) if ((r.frames[i][4] & 2) !== (r.frames[i - 1][4] & 2)) flips++; const o = R.ownerOf(r.end.by); res.push({ won: r.end.won, tick: r.end.tick, by: o, prize: r.end.prize }); if (r.end.won && r.end.prize) prizes++; R.learn(p, c, r); runs++; if (r.end.won) wins++; else { const k = r.end.by && r.end.by.type || r.end.by; by[k] = (by[k] || 0) + 1; } }
      const s = R.score(res, P.map(p => p.total)); s.out.forEach((l, i) => { P[i].total += R.sum(l); }); if (s.why === 'easy') easy++; if (s.why === 'none') none++;
      mood = s.why === 'easy' ? 'easy' : s.why === 'none' ? 'hard' : rd < 2 ? 'open' : 'fair'; paths = pp; if (Math.max(...P.map(p => p.total)) >= 15) { done++; break; }
    }
  }
  const pc = v => Math.round(v * 100) + '%', games = R.STAGES.length * N;
  console.log(`${skill}: ${pc(wins / runs)} of runs finish, rounds: ${pc(easy / rounds)} too easy, ${pc(none / rounds)} nobody. ${(rounds / games).toFixed(1)} rounds a party, ${done} of ${games} reached 15. ${unplaced} of ${turns} not placed, ${prizes} prizes`);
  console.log(`   running: ${Math.round(ms / runs)}ms, most ${slow}ms, thought again ${(thinks / runs - 1).toFixed(1)} times a run, ${(flips / secs).toFixed(2)} turns a second. placing: ${Math.round(place / turns)}ms, most ${slowP}ms`);
  console.log('   ' + Object.entries(by).sort((a, b) => b[1] - a[1]).map(e => e.join(' ')).join(', '));
  if (wins / runs < 0.2 || wins / runs > 0.9) fail(skill + ' rivals are off balance'); if (none / rounds > 0.5) fail(skill + ': too many rounds nobody finishes');
}
console.log(bad ? bad + ' failed' : '✓ all good'); process.exit(bad ? 1 : 0);
