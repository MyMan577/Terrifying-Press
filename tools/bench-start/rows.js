// Test only: how long the Library takes to draw all its rows (switching the row style twice, the list on screen).
const { chromium } = require('playwright-core'), http = require('http'), fs = require('fs'), path = require('path');
const [,, DIRS, COVERS] = process.argv, N = +(process.env.N || 2000);
const MODES = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.jpg':'image/jpeg', '.png':'image/png', '.svg':'image/svg+xml', '.json':'application/json', '.woff2':'font/woff2', '.wasm':'application/wasm' };
const covers = fs.readdirSync(COVERS).length; let WWW = '';
const srv = http.createServer((q, r) => { const u = decodeURIComponent(q.url.split('?')[0]); const f = u.startsWith('/_cap/art/') ? path.join(COVERS, (parseInt(u.slice(10)) % covers) + '.jpg') : path.join(WWW, u === '/' ? 'index.html' : u);
  fs.readFile(f, (e, b) => { if (e){ r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': MODES[path.extname(f)] || 'application/octet-stream', 'cache-control':'no-store' }); r.end(b); }); });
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
    (function poll(){ const im = [...document.querySelectorAll('#pl-home img')]; if (im.length && im.every(i => i.complete)) mk('homeImgs'); else setTimeout(poll, 20); })();
    (function poll2(){ if (window.PPThumbs && PPThumbs.settled) PPThumbs.settled().then(() => mk('thumbs')); else setTimeout(poll2, 20); })();
  });
  window.addEventListener('pp-loader-done', () => mk('loaderDone'));
}


(async () => {
  await new Promise(r => srv.listen(0, r)); const URL0 = 'http://localhost:' + srv.address().port + '/';
  const sets = DIRS.split(',').map(x => x.split('=')), res = {};
  for (let run = 0; run < 3; run++) for (const [lab, dir] of sets){
    WWW = dir; const ud = fs.mkdtempSync('/tmp/rw-'), opts = { channel:'chrome', headless:true, viewport:{ width:412, height:891 }, deviceScaleFactor:2, isMobile:true, hasTouch:true };
    let ctx = await chromium.launchPersistentContext(ud, opts), pg = await ctx.newPage(); await pg.addInitScript(bridge); await pg.addInitScript(seed, { N });
    await pg.goto(URL0); await pg.waitForFunction(() => window.__ppLoading === false, null, { timeout:120000 }); await pg.waitForTimeout(3000);
    await pg.evaluate(() => document.querySelector('#pl-tabbar [data-pl-view="library"]').click()); await pg.waitForTimeout(3000);
    const cdp = await ctx.newCDPSession(pg); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const t = [];
    for (let k = 0; k < 4; k++){ t.push(await pg.evaluate(() => { const c = document.getElementById('detailed-mode-toggle'), t0 = performance.now(); c.checked = !c.checked; c.dispatchEvent(new Event('change', { bubbles: true })); return Math.round(performance.now() - t0); })); await pg.waitForTimeout(1500); }
    const rows = await pg.evaluate(() => document.querySelectorAll('#playlist .track').length);
    console.log('ROWS', lab, run, 'rows', rows, 'ms', JSON.stringify(t)); (res[lab] = res[lab] || []).push(...t);
    await ctx.close();
  }
  for (const k in res){ const s = res[k].slice().sort((a, b) => a - b); console.log('ROWS-MEDIAN', k, s[s.length >> 1], JSON.stringify(res[k])); }
  srv.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });
