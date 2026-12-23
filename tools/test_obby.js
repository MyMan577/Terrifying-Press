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
  let runs = 0, wins = 0, easy = 0, none = 0, rounds = 0, kills = 0, done = 0, slow = 0, ms = 0, unplaced = 0, turns = 0; const by = {};
  for (const st of R.STAGES) for (let g = 0; g < N; g++) {
    const c = R.open(st), n = 4, total = [0, 0, 0, 0]; let mood = 'open', paths = []; { const C = R.course(c); paths = [B.perform(C, c.start, B.run(B.plan(C, c.start, { cap: 60000 }))).frames]; }
    for (let rd = 1; rd <= 12; rd++) {
      rounds++; const ids = R.box(n + 2, mood, rnd);
      for (let i = 0; i < n; i++) { const id = R.choose(ids, mood, rnd); ids.splice(ids.indexOf(id), 1); const it = R.item(id), s = R.spot(c, it, paths, rnd); turns++; if (s) R.place(c, it, s.x, s.y, s.r, i); else unplaced++; }
      const C = R.course(c), res = [], pp = [];
      for (let i = 0; i < n; i++) { const t0 = Date.now(), r = B.run(R.rival(c, C, skill, i, rnd)), t = Date.now() - t0; ms += t; slow = Math.max(slow, t); pp.push(r.frames); const o = R.ownerOf(r.end.by); res.push({ won: r.end.won, tick: r.end.tick, by: o, prize: r.end.prize }); runs++; if (r.end.won) wins++; else { const k = r.end.by && r.end.by.type || r.end.by; by[k] = (by[k] || 0) + 1; if (o != null && o !== i) kills++; } }
      const s = R.score(res, total); s.out.forEach((l, i) => { total[i] += R.sum(l); }); if (s.why === 'easy') easy++; if (s.why === 'none') none++;
      mood = s.why === 'easy' ? 'easy' : s.why === 'none' ? 'hard' : rd < 2 ? 'open' : 'fair'; paths = pp; if (Math.max(...total) >= 15) { done++; break; }
    }
  }
  const pc = v => Math.round(v * 100) + '%';
  console.log(`${skill}: ${pc(wins / runs)} of runs finish, rounds: ${pc(easy / rounds)} too easy, ${pc(none / rounds)} nobody. ${(rounds / R.STAGES.length / N).toFixed(1)} rounds a party, ${done} of ${R.STAGES.length * N} reached 15. ${unplaced} of ${turns} not placed. Thinking ${Math.round(ms / runs)}ms, most ${slow}ms`);
  console.log('   ' + Object.entries(by).sort((a, b) => b[1] - a[1]).map(e => e.join(' ')).join(', '));
  if (wins / runs < 0.2 || wins / runs > 0.9) fail(skill + ' rivals are off balance'); if (none / rounds > 0.5) fail(skill + ': too many rounds nobody finishes');
}
console.log(bad ? bad + ' failed' : '✓ all good'); process.exit(bad ? 1 : 0);
