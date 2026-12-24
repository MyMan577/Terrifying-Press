// Test only (never shipped): opens the built app cold, with a faked phone bridge and a made-up library, on a slowed
// processor, and reports where start-up time goes.  usage: node start.js WWW COVERS LABEL
const { chromium } = require('playwright-core'), http = require('http'), fs = require('fs'), path = require('path');
const [,, DIRS, COVERS] = process.argv;   // DIRS: label=folder,label=folder (taken in turn, run by run)
const SETS = DIRS.split(',').map(x => x.split('='));
let WWW = SETS[0][1], LABEL = SETS[0][0];
const N = +(process.env.N || 103), CPU = +(process.env.CPU || 4), RUNS = +(process.env.RUNS || 3), PROF = process.env.PROF !== '0';
const MODES = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.jpg':'image/jpeg', '.png':'image/png', '.svg':'image/svg+xml', '.json':'application/json', '.woff2':'font/woff2', '.wasm':'application/wasm' };
const covers = fs.readdirSync(COVERS).length;
const srv = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]);
  const f = u.startsWith('/_cap/art/') ? path.join(COVERS, (parseInt(u.slice(10)) % covers) + '.jpg') : path.join(WWW, u === '/' ? 'index.html' : u);
  fs.readFile(f, (e, b) => { if (e){ r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': MODES[path.extname(f)] || 'application/octet-stream', 'cache-control':'no-store' }); r.end(b); });
});
function seed({ N }){
  if (localStorage.getItem('__seed')) return; localStorage.setItem('__seed', '1');
  const words = 'Night River Glass Signal Paper Summer Ghost Velvet Echo Harbor Static Bloom Neon Winter Atlas Mirror'.split(' ');
  const meta = [], order = [];
  for (let i = 0; i < N; i++){
    const vid = i % 10 === 4 || i % 10 === 5, id = 't' + i; order.push(id);
    meta.push({ dbId:id, artDbId:null, kind: vid ? 'video' : 'audio', ext: vid ? 'mp4' : (i % 3 ? 'mp3' : 'flac'),
      title: words[i % 16] + ' ' + words[(i * 7 + 3) % 16] + (i % 5 ? '' : ' (Extended Remastered Anniversary Edition, Live at the Harbor)') + ' ' + i,
      artist: vid ? 'Video' : 'The ' + words[(i * 3) % 16] + 's', duration: 150 + i, size: 9e6 + i * 1000, width: vid ? 1920 : null, height: vid ? 1080 : null,
      playlistIds: ['pl_a'], fileName: 'f' + i + (vid ? '.mp4' : '.mp3'), nativeUri: 'content://media/' + i, nativeArt: '/art/' + i + '.jpg', album: 'Album ' + (i % 40), genre: 'Pop', year: 2020 });
  }
  const pls = [{ id:'pl_a', name:'My playlist', order: order.slice(0, Math.min(N, 103)) }].concat([1, 2, 3, 4, 5].map(k => ({ id:'pl_' + k, name:'List ' + k, order: order.filter((x, i) => i % (k + 2) === 0) })));
  pls.forEach(p => p.order.forEach(id => { const m = meta[+id.slice(1)]; if (!m.playlistIds.includes(p.id)) m.playlistIds.push(p.id); }));
  localStorage.setItem('playerPlaylistMeta', JSON.stringify(meta));
  localStorage.setItem('playerPlaylistsV1', JSON.stringify(pls));
  localStorage.setItem('playerHistoryV1', JSON.stringify(order.slice(0, 40).map((id, k) => ({ id, at: 1.7e12 - k * 1e6 }))));
}
function bridge(){
  const dflt = () => ({ entries:[], items:[], missing:[], folders:[], uris:[], want:false, granted:true, value:null });
  const plug = n => new Proxy({}, { get: (o, k) => k === 'then' || typeof k === 'symbol' ? undefined : k === 'addListener' ? () => Promise.resolve({ remove(){} }) : () => new Promise(r => setTimeout(() => r(dflt()), 3)) });
  const c = {};
  window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', convertFileSrc: u => location.origin + '/_cap' + String(u).replace(/^file:\/\//, '').replace(/^content:\/\//, '/'), isPluginAvailable: () => true,
    Plugins: new Proxy({}, { get: (o, k) => typeof k === 'symbol' || k === 'then' ? undefined : (c[k] = c[k] || plug(k)) }) };
  window.__lt = []; new PerformanceObserver(l => l.getEntries().forEach(e => window.__lt.push([e.startTime, e.duration]))).observe({ type:'longtask', buffered:true });
  window.__hr = 0; document.addEventListener('readystatechange', () => { const h = document.getElementById('pl-home'); if (h && !h.__w){ h.__w = 1; new MutationObserver(l => { if (l.some(m => m.target === h && m.removedNodes.length && m.addedNodes.length)) window.__hr++; }).observe(h, { childList: true }); } });
  window.__mk = {}; const mk = k => { if (!(k in window.__mk)) window.__mk[k] = Math.round(performance.now()); };
  document.addEventListener('DOMContentLoaded', () => { window.__dcl = performance.now();
    (window.__ppLibReady || Promise.resolve()).then(() => mk('library'));
    document.fonts && document.fonts.ready.then(() => mk('fonts'));
    (function poll(){ const vh = innerHeight, im = [...document.querySelectorAll('#pl-home img')].filter(i => { const r = i.getBoundingClientRect(); return r.width > 0 && r.bottom > 0 && r.top < vh; }); if (im.length && im.every(i => i.complete)) mk('shownImgs:' + im.length); else setTimeout(poll, 30); })();
    (function poll2(){ if (window.PPThumbs && PPThumbs.settled){ const o = PPThumbs.settled; PPThumbs.settled = function(a){ mk('settleAsked'); return o.apply(this, arguments).then(v => { mk('settled'); return v; }); }; } else setTimeout(poll2, 20); })();
  });
  window.addEventListener('pp-loader-done', () => mk('loaderDone'));
  window.__opens = []; (function w(){ if (window.PPCovers && PPCovers.open && !PPCovers.__w){ const o = PPCovers.open; PPCovers.__w = 1; PPCovers.open = async function(src){ const t = performance.now(); try { return await o.apply(this, arguments); } finally { window.__opens.push([Math.round(t), Math.round(performance.now() - t)]); } }; } else setTimeout(w, 5); })();
}
const med = a => { const s = a.slice().sort((x, y) => x - y); return s[s.length >> 1]; };
(async () => {
  await new Promise(r => srv.listen(0, r)); const URL0 = 'http://localhost:' + srv.address().port + '/';
  const allRuns = {};
  for (let run = 0; run < RUNS; run++) for (const [lab, folder] of SETS){
    LABEL = lab; WWW = folder; const runs = allRuns[lab] = allRuns[lab] || [];
    // a fresh browser each time: nothing compiled is kept from the last start, as on a phone after the app was closed.
    // The first visit only fills the saved library; the measured start is the second, as a phone opening an app in use.
    const dir = fs.mkdtempSync('/tmp/ud-'), opts = { channel:'chrome', headless:true, viewport:{ width:412, height:891 }, deviceScaleFactor:3.5, isMobile:true, hasTouch:true };
    let ctx = await chromium.launchPersistentContext(dir, opts);
    let pg = await ctx.newPage(); await pg.addInitScript(bridge); await pg.addInitScript(seed, { N });
    await pg.goto(URL0, { waitUntil:'domcontentloaded' }); await pg.waitForFunction(() => window.__ppLoading === false, null, { timeout:120000 }); await pg.waitForTimeout(3000);
    await ctx.close();
    const ctx2 = await chromium.launchPersistentContext(dir, opts);
    pg = await ctx2.newPage(); const errs = []; pg.on('pageerror', e => errs.push(String(e).slice(0, 200)));
    await pg.addInitScript(bridge); await pg.addInitScript(seed, { N });
    const cdp = await ctx2.newCDPSession(pg); await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
    const prof = PROF && run === 1;
    if (prof){ await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 }); await cdp.send('Profiler.start'); }
    let trace = []; const traceDone = new Promise(r => { cdp.on('Tracing.dataCollected', d => trace.push(...d.value)); cdp.on('Tracing.tracingComplete', r); });
    if (prof) await cdp.send('Tracing.start', { categories: 'devtools.timeline,v8,v8.execute,blink,disabled-by-default-devtools.timeline' + (process.env.SELSTATS ? ',disabled-by-default-blink.debug' : ''), transferMode: 'ReportEvents' });
    await pg.goto(URL0, { waitUntil:'domcontentloaded', timeout:120000 });
    await pg.waitForFunction(() => window.__ppLoading === false, null, { timeout:120000, polling:50 });
    const gone = await pg.evaluate(() => performance.now()); await pg.waitForTimeout(4000);
    const r = await pg.evaluate(() => ({ dcl: Math.round(window.__dcl), busy: Math.round(window.__lt.reduce((a, x) => a + x[1], 0)), longest: Math.round(Math.max(0, ...window.__lt.map(x => x[1]))),
      lt: window.__lt.filter(x => x[1] > 200).map(x => x.map(Math.round)), rows: document.querySelectorAll('#playlist .track').length, homeImgs: document.querySelectorAll('#pl-home img').length,
      nodes: document.getElementsByTagName('*').length, homeRenders: window.__hr, marks: window.__mk, opens: window.__opens.length, opensFirst: window.__opens.slice(0, 3), opensLast: window.__opens.slice(-3), opensSum: window.__opens.reduce((a, x) => a + x[1], 0) }));
    r.gone = Math.round(gone); r.errs = errs; runs.push(r);
    if (run === 0) console.log('WHERE', LABEL, 'N=' + N, await pg.evaluate(() => {
      const all = document.getElementsByTagName('*'), live = [...all].filter(e => e.checkVisibility ? e.checkVisibility() : true).length;
      const cnt = new Map(); const walk = e => { let n = 1; for (const c of e.children) n += walk(c); cnt.set(e, n); return n; }; walk(document.documentElement);
      const name = e => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/).slice(0, 2).join('.') : '');
      const out = []; const go = (e, d) => { const n = cnt.get(e); if (n < 250 || d > 9) return; const cs = getComputedStyle(e);
        const big = [...e.children].some(c => cnt.get(c) > n * 0.7);
        if (!big || d < 2) out.push('  '.repeat(d) + n + ' ' + name(e) + ' [' + cs.display + (cs.contentVisibility !== 'visible' ? ' cv:' + cs.contentVisibility : '') + (cs.visibility !== 'visible' ? ' ' + cs.visibility : '') + (e.checkVisibility && !e.checkVisibility() ? ' skipped' : '') + ']');
        for (const c of e.children) go(c, big ? d : d + 1); };
      go(document.documentElement, 0);
      return 'elements ' + all.length + ', drawn (not hidden or skipped) ' + live + '\n' + out.slice(0, 70).join('\n');
    }));
    console.log('RUN', LABEL, 'N=' + N, run, JSON.stringify(r));
    if (prof){
      const { profile } = await cdp.send('Profiler.stop'); await cdp.send('Tracing.end'); await traceDone;
      fs.writeFileSync('/tmp/prof-' + LABEL + '-' + N + '.cpuprofile', JSON.stringify(profile));
      summarizeProfile(profile, LABEL + ' N=' + N); summarizeTrace(trace, LABEL + ' N=' + N);
    }
    await ctx2.close();
  }
  for (const lab in allRuns){ const runs = allRuns[lab];
  console.log('SUMMARY', lab, 'N=' + N, JSON.stringify({ loaderGone: med(runs.map(r => r.gone)), dcl: med(runs.map(r => r.dcl)), busy: med(runs.map(r => r.busy)), longest: med(runs.map(r => r.longest)), all: runs.map(r => [r.gone, r.busy, r.longest]) })); }
  srv.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });

function summarizeProfile(p, tag){
  const byId = new Map(p.nodes.map(n => [n.id, n])), self = new Map(), dt = p.timeDeltas; let i = 0;
  const parent = new Map(); p.nodes.forEach(n => (n.children || []).forEach(c => parent.set(c, n.id)));
  const hits = new Map(); p.samples.forEach((s, k) => hits.set(s, (hits.get(s) || 0) + (dt[k + 1] || 0)));
  const fn = {}, file = {}, total = {};
  for (const [id, us] of hits){
    const n = byId.get(id), cf = n.callFrame, key = (cf.functionName || '(anon)') + ' ' + cf.url.split('/').pop().split('?')[0] + ':' + (cf.lineNumber + 1);
    fn[key] = (fn[key] || 0) + us; const f = cf.url ? cf.url.split('/').pop().split('?')[0] + (cf.url.endsWith('/') || cf.url.includes('index.html') || cf.url.split('/').pop() === '' ? '@' + (cf.lineNumber + 1) : '') : cf.functionName; file[f] = (file[f] || 0) + us;
    // inclusive: walk up once per distinct key
    const seen = new Set(); let c = id;
    while (c !== undefined){ const m = byId.get(c).callFrame, k = (m.functionName || '(anon)') + ' ' + m.url.split('/').pop().split('?')[0] + ':' + (m.lineNumber + 1); if (!seen.has(k)){ seen.add(k); total[k] = (total[k] || 0) + us; } c = parent.get(c); }
  }
  const kids = new Map(); p.nodes.forEach(n => kids.set(n.id, n.children || []));
  const tot = new Map(); const sum = id => { if (tot.has(id)) return tot.get(id); let v = hits.get(id) || 0; for (const c of kids.get(id)) v += sum(c); tot.set(id, v); return v; };
  const lines = []; const walk = (id, d) => { const n = byId.get(id), v = sum(id); if (v < 25000 || d > 18) return; const cf = n.callFrame;
    lines.push('  '.repeat(d) + Math.round(v / 1000) + 'ms (' + Math.round((hits.get(id) || 0) / 1000) + ') ' + (cf.functionName || '(anon)') + ' ' + cf.url.split('/').pop().split('?')[0] + ':' + (cf.lineNumber + 1));
    kids.get(id).slice().sort((a, b) => sum(b) - sum(a)).forEach(c => walk(c, d + 1)); };
  walk(p.nodes[0].id, 0); console.log('PROFILE-TREE', tag, '\n' + lines.join('\n'));
  const top = (o, n) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => Math.round(v / 1000) + 'ms ' + k);
  console.log('PROFILE-SELF', tag, '\n  ' + top(fn, 60).join('\n  '));
  console.log('PROFILE-TOTAL', tag, '\n  ' + top(total, 80).join('\n  '));
}
function summarizeTrace(ev, tag){
  const main = ev.find(e => e.name === 'thread_name' && e.args && e.args.name === 'CrRendererMain' && ev.some(x => x.pid === e.pid && x.tid === e.tid && x.name === 'ParseHTML'));
  if (!main) return console.log('TRACE', tag, 'no main thread');
  const mine = ev.filter(e => e.pid === main.pid && e.tid === main.tid && e.ph === 'X' && e.dur);
  const by = {}; mine.forEach(e => { by[e.name] = (by[e.name] || 0) + e.dur; });
  const tasks = mine.filter(e => e.name === 'RunTask' || e.name === 'ThreadControllerImpl::RunTask').sort((a, b) => b.dur - a.dur).slice(0, 12);
  const t0 = Math.min(...mine.map(e => e.ts));
  console.log('TRACE-NAMES', tag, '\n  ' + Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 40).map(([k, v]) => Math.round(v / 1000) + 'ms ' + k).join('\n  '));
  const stk = e => { const d = (e.args && (e.args.beginData || e.args.data)) || {}, st = d.stackTrace || (e.args && e.args.data && e.args.data.stackTrace); return st ? st.slice(0, 3).map(f => (f.functionName || '(anon)') + '@' + (f.lineNumber + 1)).join(' < ') : ''; };
  for (const nm of ['UpdateLayoutTree', 'Layout']){
    const ev2 = mine.filter(e => e.name === nm).sort((a, b) => b.dur - a.dur);
    console.log('TRACE-' + nm, tag, 'count', ev2.length, 'total', Math.round(ev2.reduce((a, e) => a + e.dur, 0) / 1000) + 'ms', '\n  ' + ev2.slice(0, 25).map(e => '@' + Math.round((e.ts - t0) / 1000) + ' ' + Math.round(e.dur / 1000) + 'ms ' + JSON.stringify((e.args && e.args.elementCount) || (e.args && e.args.beginData && e.args.beginData.dirtyObjects) || '') + ' ' + stk(e)).join('\n  '));
  }
  const ss = {}; let nss = 0;
  ev.filter(e => e.name === 'SelectorStats').forEach(e => { nss++; const st = e.args && e.args.selector_stats; const list = (st && st.selector_timings) || []; list.forEach(x => { const k = x.selector + (x.style_sheet_id ? '' : ''); const o = ss[k] || (ss[k] = [0, 0, 0, 0]); o[0] += x['elapsed (us)'] || 0; o[1] += x.match_attempts || 0; o[2] += x.match_count || 0; o[3] += x.fast_reject_count || 0; }); });
  if (nss){ const all = Object.entries(ss), T = all.reduce((a, x) => a + x[1][0], 0);
    const big = all.filter(x => x[1][1] > 5000), bt = big.reduce((a, x) => a + x[1][0], 0);
    console.log('SELSTATS-SPLIT', tag, 'tried on most elements:', big.length, Math.round(bt / 1000) + 'ms; the rest', all.length - big.length, Math.round((T - bt) / 1000) + 'ms');
    console.log('SELSTATS', tag, 'events', nss, 'selectors', all.length, 'total', Math.round(T / 1000) + 'ms', '\n  ' + all.sort((a, b) => b[1][0] - a[1][0]).slice(0, 120).map(([k, v]) => Math.round(v[0] / 1000) + 'ms tries ' + v[1] + ' match ' + v[2] + ' rej ' + v[3] + '  ' + k.slice(0, 200)).join('\n  '));
    const keys = ev.filter(e => e.name === 'SelectorStats').slice(0, 1).map(e => JSON.stringify(e.args).slice(0, 600)); console.log('SELSTATS-SAMPLE', keys.join(' ')); }
  tasks.slice(0, 3).forEach(t => {
    const calls = mine.filter(e => (e.name === 'FunctionCall' || e.name === 'EventDispatch' || e.name === 'TimerFire' || e.name === 'FireAnimationFrame' || e.name === 'UpdateLayoutTree' || e.name === 'Layout' || e.name === 'EvaluateScript') && e.ts >= t.ts && e.ts + e.dur <= t.ts + t.dur && e.dur > 8000)
      .map(e => { const d = (e.args && e.args.data) || (e.args && e.args.beginData) || {}; return Math.round(e.dur / 1000) + ' ' + e.name + ' ' + (d.functionName || d.type || '') + '@' + (d.lineNumber != null ? d.lineNumber + 1 : '') + ' ' + String(d.url || '').split('/').pop().slice(0, 24); });
    console.log('TASK-CALLS', tag, '@' + Math.round((t.ts - t0) / 1000), Math.round(t.dur / 1000) + 'ms\n  ' + calls.join('\n  '));
  });
  console.log('TRACE-LONG', tag, '\n  ' + tasks.map(t => {
    const inner = mine.filter(e => e.ts >= t.ts && e.ts + e.dur <= t.ts + t.dur && e !== t && e.dur > 20000).sort((a, b) => b.dur - a.dur).slice(0, 6)
      .map(e => Math.round(e.dur / 1000) + ' ' + e.name + (e.args && e.args.data ? ' ' + (e.args.data.url || '').split('/').pop().slice(0, 30) + (e.args.data.lineNumber ? '@' + e.args.data.lineNumber : '') + (e.args.data.functionName ? ' ' + e.args.data.functionName : '') + (e.args.data.type ? ' ' + e.args.data.type : '') : ''));
    return '@' + Math.round((t.ts - t0) / 1000) + ' ' + Math.round(t.dur / 1000) + 'ms: ' + inner.join(' | ');
  }).join('\n  '));
}
