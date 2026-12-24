// Plays the disc clicker's rules (src/index/js/pp-clicker-core.js) without a screen: node tools/test_clicker.js
// Checks that old saves load unchanged and that nothing breaks, and prints how fast an ordinary player gets on.
const fs = require('fs'), path = require('path');
globalThis.window = globalThis;
eval(fs.readFileSync(path.join(__dirname, '../src/index/js/pp-clicker-core.js'), 'utf8'));
const ok = (c, m) => { if (!c){ console.error('FAILED: ' + m); process.exitCode = 1; } };
const make = () => PPClickCore(() => 1);

// an old save: everything stays, and what was spent counts towards gold records
{
  const old = { grooves: 5e12, generatorCounts: { needle: 60, speaker: 55, tour: 30, galactic: 4 }, upgradesBought: { cu1: true, gl4: true, 'gu-needle-1': true } };
  const g = make(); g.load(JSON.parse(JSON.stringify(old)));
  for (const k in old) ok(JSON.stringify(g.s[k]) === JSON.stringify(old[k]), 'old save: ' + k + ' changed');
  ok(g.goldFor() > 0, 'old save: earns gold'); console.log('old save: gold waiting', g.goldFor(), '| each second', g.formatNum(g.totalPs()));
  const again = JSON.parse(JSON.stringify(g.s)); const h = make(); h.load(again); ok(JSON.stringify(h.s) === JSON.stringify(g.s), 'save and load is not the same');
  for (const bad of [null, 5, 'x', {}, { grooves: 'a', stats: null, goals: [1, null, { id: 'nope' }] }, { grooves: NaN, gig: -4 }]){ const b = make(); b.load(bad); b.tap(0); b.tick(1, true); ok(isFinite(b.s.grooves), 'bad save'); }
}
// an ordinary player: taps 4 times a second for a part of the time, buys what pays back soonest
function play(g, minutes, stopAt){
  let turn = 0; const step = 0.25;
  for (let t = 0; t < minutes * 60; t += step){
    turn += step / 2; const gg = g.now.gig, on = Math.abs(turn - Math.round(turn)) < 0.01; if (gg ? gg.kind !== 'groove' || on : t % 60 < 35) g.tap(turn);
    g.startFever(); if (g.now.note > 0) g.catchNote();
    const e = g.tick(step, true); if (!g.now.gig && t % 90 < step) g.startGig(2);
    g.s.goals.slice().forEach(x => g.claimGoal(x.id)); g.newTrophies();
    if (t % 2 < step){
      const L = []; g.GENERATORS.forEach(x => { const c = g.cost(x); L.push([c / (g.genPs(x) * g.allPs()), () => g.buyGen(x, 1), c]); });
      [g.GEN_UPGRADES, g.GLOBAL_UPGRADES, g.CLICK_UPGRADES].forEach(l => l.forEach(u => { if (!g.s.upgradesBought[u.id] && !g.locked(u)) L.push([u.cost / Math.max(1, g.steadyPs() * 0.5 + 1), () => g.buyUp(u), u.cost]); }));
      L.sort((a, b) => a[0] - b[0]); for (let i = 0; i < 12; i++) L[i] && L[i][1]();
    }
    ok(isFinite(g.s.grooves) && g.s.grooves >= 0, 'grooves broke');
    if (stopAt && stopAt(g)) return t / 60;
  }
  return minutes;
}
{
  const g = make(); let total = 0;
  for (let r = 1; r <= 8; r++){
    const goal = Math.max(5, g.s.goldEver * 0.45), m = play(g, 240, x => x.goldFor() >= goal);
    total += m; const run = g.s.run, n = g.goldFor(), had = g.s.goldEver; g.press();
    let bought = true; while (bought) bought = g.PERKS.some(p => g.buyPerk(p));
    console.log('run ' + r + ': ' + m.toFixed(0) + ' min, earned ' + g.formatNum(run) + ', +' + n + ' gold (had ' + had + '), gig ' + g.s.gig + ', trophies ' + Object.keys(g.s.shelf).length + ', all x' + g.forever().toFixed(1));
    ok(g.s.stats.gigs > 0, 'no gigs won');
  }
  console.log('total ' + (total / 60).toFixed(1) + ' hours');
}
// for comparison: only machines, upgrades and plain taps, as in the old game
{ const g = make(); g.startFever = g.startGig = g.catchNote = () => {}; g.s.goals.length = 0; g.s.shelf = {}; g.newTrophies = () => []; g.tap = () => g.earn(g.clickPower());
  let t = 0; for (const e of [6, 8, 10, 12]) { t += play(g, 600, x => x.s.run >= 10 ** e); console.log('old way to 1e' + e + ': ' + t.toFixed(0) + ' min'); } }
{ const g = make(); let t = 0; for (const e of [6, 8, 10, 12]) { t += play(g, 600, x => x.s.run >= 10 ** e); console.log('new way to 1e' + e + ': ' + t.toFixed(0) + ' min'); } }
