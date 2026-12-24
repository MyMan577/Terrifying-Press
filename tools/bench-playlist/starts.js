// Test only (never shipped): opens the built app with a faked phone bridge and a made-up library, switches to the
// playlist the ways a person can, and reports what held the page.
const { chromium } = require('playwright-core'), http = require('http'), fs = require('fs'), path = require('path');
const [,, WWW, COVERS, OUT] = process.argv, N = +(process.env.N || 103), CPU = +(process.env.CPU || 4), TAG = process.env.TAG || 'run';
const MODES = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.jpg':'image/jpeg', '.png':'image/png', '.svg':'image/svg+xml', '.json':'application/json', '.woff2':'font/woff2', '.wasm':'application/wasm' };
let reads = 0, swap = {};
const covers = fs.readdirSync(COVERS).length;
const srv = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]); if (u.startsWith('/_cap/art/')) reads++;
  const f = u.startsWith('/_cap/big/') ? '/tmp/big/' + u.slice(10) : u.startsWith('/_cap/art/') ? path.join(COVERS, (swap[parseInt(u.slice(10))] ?? parseInt(u.slice(10)) % covers) + '.jpg') : path.join(WWW, u === '/' ? 'index.html' : u);
  fs.readFile(f, (e, b) => { if (e){ r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': MODES[path.extname(f)] || 'application/octet-stream', 'cache-control':'no-cache' }); r.end(b); });
});
function seed({ N, extra }){
  if (localStorage.getItem('__seed')) return; localStorage.setItem('__seed', '1');
  const words = 'Night River Glass Signal Paper Summer Ghost Velvet Echo Harbor Static Bloom Neon Winter Atlas Mirror'.split(' ');
  const meta = [], order = [];
  for (let i = 0; i < N; i++){
    const vid = i % 10 === 4 || i % 10 === 5, id = 't' + i; order.push(id);
    meta.push({ dbId:id, artDbId:null, kind: vid ? 'video' : 'audio', ext: vid ? 'mp4' : (i % 3 ? 'mp3' : 'flac'),
      title: words[i % 16] + ' ' + words[(i * 7 + 3) % 16] + (i % 5 ? '' : ' (Extended Remastered Anniversary Edition, Live at the Harbor)') + ' ' + i,
      artist: vid ? 'Video' : 'The ' + words[(i * 3) % 16] + 's', duration: 150 + i, size: 9e6 + i * 1000, width: vid ? 1920 : null, height: vid ? 1080 : null,
      playlistIds: ['pl_a'], fileName: 'f' + i + (vid ? '.mp4' : '.mp3'), nativeUri: 'content://media/' + i, nativeArt: '/art/' + i + '.jpg', album: 'Album ' + (i % 20), genre: 'Pop', year: 2020 });
  }
  localStorage.setItem('playerPlaylistMeta', JSON.stringify(meta));
  localStorage.setItem('playerPlaylistsV1', JSON.stringify([{ id:'pl_a', name:'My playlist', order }].concat([61, 62, 63, 66, 67].map(k => ({ id:'pl_' + k, name:'List ' + k, order: ['t' + k] })))));
  [61, 62, 63, 66, 67].forEach(k => meta[k].playlistIds.push('pl_' + k)); localStorage.setItem('playerPlaylistMeta', JSON.stringify(meta));
  localStorage.setItem('playerHistoryV1', JSON.stringify(order.slice(0, 40).map((id, k) => ({ id, at: 1.7e12 - k * 1e6 }))));
  for (const k in extra) localStorage.setItem(k, extra[k]);
}
function bridge(){
  const dflt = () => ({ entries:[], items:[], missing:[], folders:[], uris:[], want:false, granted:true, value:null });
  const plug = n => new Proxy({}, { get: (o, k) => k === 'then' || typeof k === 'symbol' ? undefined : k === 'addListener' ? () => Promise.resolve({ remove(){} }) : () => new Promise(r => setTimeout(() => r(dflt()), 3)) });
  const c = {};
  window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', convertFileSrc: u => location.origin + '/_cap' + String(u).replace(/^file:\/\//, '').replace(/^content:\/\//, '/'), isPluginAvailable: () => true,
    Plugins: new Proxy({}, { get: (o, k) => typeof k === 'symbol' || k === 'then' ? undefined : (c[k] = c[k] || plug(k)) }) };
  window.__lt = []; new PerformanceObserver(l => l.getEntries().forEach(e => window.__lt.push([e.startTime, e.duration]))).observe({ type:'longtask', buffered:true });
  window.__fr = []; (function f(t){ window.__fr.push(performance.now()); if (window.__fr.length > 20000) window.__fr.splice(0, 10000); requestAnimationFrame(f); })();
}

function count(){
  window.__sh = { asked: 0, done: 0, at: [] }; const W = window.Worker;
  window.Worker = class extends W { constructor(...a){ super(...a); this.addEventListener('message', e => { if (e.data && 'blob' in e.data) window.__sh.done++; if (e.data && e.data.error) (window.__sh.err = window.__sh.err || []).push(e.data.error); }); } postMessage(m, ...r){ if (m && m.file) window.__sh.asked++; return super.postMessage(m, ...r); } };
  const cib = window.createImageBitmap; window.__open = 0; window.createImageBitmap = function(){ window.__open++; return cib.apply(window, arguments); };
  document.addEventListener('DOMContentLoaded', () => new MutationObserver(l => l.forEach(m => { if (m.target.dataset && m.target.dataset.sharpUrl) window.__sh.at.push(performance.now()); })).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['data-sharp-url'] }));
}
(async () => {
  await new Promise(r => srv.listen(0, r)); const URL0 = 'http://localhost:' + srv.address().port + '/';
  const br = await chromium.launch({ channel:'chrome', headless:true }), ctx = await br.newContext({ viewport:{ width:412, height:891 }, deviceScaleFactor:3.5, isMobile:true, hasTouch:true });
  const stats = pg => pg.evaluate(() => window.PPCovers ? PPCovers.stats() : null);
  async function start(name){
    const pg = await ctx.newPage(), errs = []; pg.on('pageerror', e => errs.push(String(e).slice(0, 160)));
    await pg.addInitScript(count); await pg.addInitScript(bridge); await pg.addInitScript(seed, { N, extra: {} });
    const cdp = await ctx.newCDPSession(pg); await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU }); reads = 0;
    await pg.goto(URL0, { waitUntil:'domcontentloaded' }); await pg.waitForFunction(() => window.__ppLoading === false, null, { timeout:90000 });
    const gone = await pg.evaluate(() => performance.now()); await pg.waitForTimeout(3000);
    const settle = () => pg.waitForFunction(() => window.__sh.asked === window.__sh.done, null, { timeout:120000, polling:300 }).catch(() => errs.push('still sharpening'));
    if (name !== 'first') await settle(); 
    const home = await pg.evaluate(() => ({ ...window.__sh, at: window.__sh.at.length, last: Math.round(Math.max(0, ...window.__sh.at)), opened: window.__open, busy: Math.round(window.__lt.reduce((a, x) => a + x[1], 0)), longest: Math.round(Math.max(0, ...window.__lt.map(x => x[1]))) }));
    const t0 = await pg.evaluate(() => { window.__sh.at = []; const t = performance.now(); document.querySelector('#pl-tabbar [data-pl-view="playlists"]').click(); return t; });
    await pg.waitForFunction(() => [...document.querySelectorAll('#pl-home .ph-pl-head img')].filter(i => i.dataset.sharpUrl).length >= 6, null, { timeout:120000, polling:50 }).catch(() => errs.push('playlist covers not all sharp'));
    const sharp = await pg.evaluate(t0 => Math.round(Math.max(0, ...window.__sh.at) - t0), t0); await settle(); await pg.waitForTimeout(500);
    console.log('START', TAG, name, JSON.stringify({ loaderGoneMs: Math.round(gone), home, playlistCoversSharpAfterMs: sharp, sharpenedInAll: await pg.evaluate(() => window.__sh.asked), coverReads: reads, saved: await stats(pg), errs }));
    return pg;
  }
  const ck = (n, ok, x) => console.log('CHECK', ok ? 'ok  ' : 'FAIL', n, x === undefined ? '' : JSON.stringify(x));
  let pg = await start('first'); await pg.close(); pg = await start('second'); 
  if (TAG === 'new'){
    const urls = i => pg.evaluate(i => new Promise(res => { const im = new Image(); im.className = 't' + i; im.style.cssText = 'width:300px;height:300px'; const n0 = window.__sh.asked; new MutationObserver(() => { if (im.dataset.sharpUrl) res([window.__sh.asked - n0, im.src.slice(0, 5)]); }).observe(im, { attributes:true }); im.src = location.origin + '/_cap/art/' + i + '.jpg?t=' + Math.random(); document.getElementById('pl-home').appendChild(im); setTimeout(() => res(['none', window.__sh.asked - n0]), 30000); }), i);
    ck('the same cover at another address is not done again', (await urls(61))[0] === 0);
    swap[61] = 0; swap[62] = 62; let r = await urls(61); ck('another picture at that address: a saved copy of it, or made once', r[1] === 'blob:', r);
    fs.copyFileSync(COVERS + '/63.jpg', COVERS + '/900.jpg'); fs.appendFileSync(COVERS + '/900.jpg', 'edited'); swap[63] = 900; r = await urls(63); ck('an edited cover is done again, once', r[0] === 1, r); r = await urls(63); ck('and then kept', r[0] === 0, r); delete swap[63]; fs.unlinkSync(COVERS + '/900.jpg');
    const inDb = f => pg.evaluate(async f => { const d = await new Promise(r => { const q = indexedDB.open('ppCoverCache', 1); q.onsuccess = () => r(q.result); }); const all = s => new Promise(r => { const q = d.transaction(s).objectStore(s).getAll(); q.onsuccess = () => r(q.result); }); const m = await all('meta'), p = await all('pics'); d.close(); return { meta: m.length, pics: p.length, bytes: p.reduce((a, b) => a + b.size, 0), sum: m.reduce((a, b) => a + (b.n || 0), 0), first: m.filter(x => x.s).map(x => x.k)[0] }; });
    const a = await inDb(); ck('sizes add up', a.pics > 0 && a.bytes === a.sum, a);
    ck('another model asks for a new copy', await pg.evaluate(k => PPCovers.sharp(k, 'other:1').then(x => x === undefined), a.first));
    await pg.evaluate(async k => { const d = await new Promise(r => { const q = indexedDB.open('ppCoverCache', 1); q.onsuccess = () => r(q.result); }); await new Promise(r => { const t = d.transaction('meta', 'readwrite'), s = t.objectStore('meta'), q = s.get(k); q.onsuccess = () => { q.result.u -= 91 * 864e5; s.put(q.result); }; t.oncomplete = r; }); d.close(); }, a.first);
    await pg.close(); pg = await ctx.newPage(); await pg.addInitScript(count); await pg.addInitScript(() => { window.__noHome = 1; }); await pg.goto(URL0 + 'pp-build.js'); await pg.addScriptTag({ content: fs.readFileSync('src/index/js/pp-covers.js', 'utf8') }); await pg.waitForTimeout(500); await pg.evaluate(() => PPCovers.tidy()); await pg.waitForTimeout(500);
    const b = await inDb(); ck('a cover not shown for 91 days is dropped, the rest stay', b.pics === a.pics - 1 && b.meta === a.meta - 1, [a.pics, b.pics]);
    await pg.close(); pg = await start('third');
    // space: covers of the usual small sizes
    const sz = await pg.evaluate(async () => { const o = {}; for (const n of [250, 400, 600]){ const f = await (await fetch('/_cap/big/' + n + '.jpg')).blob(); o[n] = f.size; } return o; }); console.log('SPACE originals', JSON.stringify(sz));
    for (const n of [250, 400, 600]) console.log('SPACE', n, JSON.stringify(await pg.evaluate(async n => { const f = await PPCovers.open('/_cap/big/' + n + '.jpg'); const im = new Image(); im.style.cssText = 'width:400px;height:400px'; im.src = '/_cap/big/' + n + '.jpg'; document.getElementById('pl-home').appendChild(im); for (let i = 0; i < 240; i++){ await new Promise(r => setTimeout(r, 250)); if (im.dataset.sharpUrl) break; } const b = await PPCovers.sharp(f.key, 'quicksrnet_medium:1'); return { size: im.naturalWidth, bytes: b && b.size }; }, n)));
  }
  await br.close(); srv.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });
