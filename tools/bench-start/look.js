// Test only (never shipped): opens old and new the same way and keeps what the screens show, to compare them.
const { chromium } = require('playwright-core'), http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const [,, DIRS, COVERS, OUT] = process.argv, N = +(process.env.N || 103);
const MODES = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.jpg':'image/jpeg', '.png':'image/png', '.svg':'image/svg+xml', '.json':'application/json', '.woff2':'font/woff2', '.wasm':'application/wasm' };
const covers = fs.readdirSync(COVERS).length; let WWW = '';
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
    (function poll(){ const im = [...document.querySelectorAll('#pl-home img')]; if (im.length && im.every(i => i.complete)) mk('homeImgs'); else setTimeout(poll, 20); })();
    (function poll2(){ if (window.PPThumbs && PPThumbs.settled) PPThumbs.settled().then(() => mk('thumbs')); else setTimeout(poll2, 20); })();
  });
  window.addEventListener('pp-loader-done', () => mk('loaderDone'));
}

const still = () => { const s = document.createElement('style'); s.textContent = '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important} .marquee-track{transform:none!important}'; document.head.appendChild(s); };
const h = s => crypto.createHash('sha1').update(s).digest('hex').slice(0, 10);
(async () => {
  await new Promise(r => srv.listen(0, r)); const URL0 = 'http://localhost:' + srv.address().port + '/'; fs.mkdirSync(OUT, { recursive: true });
  for (const [lab, dir] of DIRS.split(',').map(x => x.split('='))){
    WWW = dir; const ud = fs.mkdtempSync('/tmp/lk-'), opts = { channel:'chrome', headless:true, viewport:{ width:412, height:891 }, deviceScaleFactor:2, isMobile:true, hasTouch:true };
    let ctx = await chromium.launchPersistentContext(ud, opts), pg = await ctx.newPage(); await pg.addInitScript(bridge); await pg.addInitScript(seed, { N });
    await pg.goto(URL0); await pg.waitForFunction(() => window.__ppLoading === false, null, { timeout:120000 }); await pg.waitForTimeout(2000); await ctx.close();
    ctx = await chromium.launchPersistentContext(ud, opts); pg = await ctx.newPage(); const errs = [];
    pg.on('pageerror', e => errs.push(String(e).slice(0, 200))); pg.on('console', m => { if (m.type() === 'error') errs.push('console ' + m.text().slice(0, 160)); });
    await pg.addInitScript(bridge); await pg.addInitScript(seed, { N });
    await pg.goto(URL0); await pg.waitForFunction(() => window.__ppLoading === false, null, { timeout:120000 }); await pg.waitForTimeout(6000);
    await pg.evaluate(still); await pg.waitForTimeout(300);
    const dom = sel => pg.evaluate(sel => { const e = document.querySelector(sel); return e ? e.innerHTML.replace(/blob:[^"')\s]+/g, 'blob:').replace(/\?t=[\d.]+/g, '') : 'none'; }, sel);
    const rep = {};
    const hd = await dom('#pl-home'); fs.writeFileSync(OUT + '/' + lab + '-home.html', hd); rep.home = h(hd); await pg.screenshot({ path: OUT + '/' + lab + '-home.png' });
    await pg.evaluate(() => document.querySelector('#pl-tabbar [data-pl-view="playlists"]').click()); await pg.waitForTimeout(1500);
    rep.playlists = h(await dom('#pl-home')); await pg.screenshot({ path: OUT + '/' + lab + '-playlists.png' });
    await pg.evaluate(() => document.querySelector('#pl-tabbar [data-pl-view="library"]').click()); await pg.waitForTimeout(1500);
    rep.library = h(await dom('#playlist'));
    const flip = () => pg.evaluate(() => { const c = document.getElementById('detailed-mode-toggle'); c.checked = !c.checked; c.dispatchEvent(new Event('change', { bubbles: true })); });
    await flip(); await pg.waitForTimeout(1500); const l2 = await dom('#playlist'); rep.libraryPlain = h(l2); rep.plainRows = (l2.match(/class="track /g) || []).length; fs.writeFileSync(OUT + '/' + lab + '-lib2.html', l2);
    await flip(); await pg.waitForTimeout(1500); const l1 = await dom('#playlist'); rep.libraryAgain = h(l1); fs.writeFileSync(OUT + '/' + lab + '-lib1.html', l1); await pg.screenshot({ path: OUT + '/' + lab + '-library.png' });
    await pg.evaluate(() => document.querySelector('#pl-tabbar [data-pl-view="settings"]').click()); await pg.waitForTimeout(1500);
    await pg.screenshot({ path: OUT + '/' + lab + '-settings.png' });
    // the Layout group's card opens the player's layouts
    rep.layoutSection = h(await dom('#player-layouts-section')); rep.layoutLen = (await dom('#player-layouts-section')).length;
    rep.barsSection = h(await dom('#ppb-section'));
    await pg.evaluate(() => { const s = document.getElementById('player-layouts-section'); if (s) s.scrollIntoView({ block:'start' }); }); await pg.waitForTimeout(1200);
    const box = await pg.evaluate(() => { const s = document.getElementById('player-layouts-section'); if (!s) return null; const r = s.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, vis: s.checkVisibility() }; });
    rep.layoutBox = box; await pg.screenshot({ path: OUT + '/' + lab + '-layout.png' });
    rep.layoutLen2 = (await dom('#player-layouts-section')).length; rep.layoutSection2 = h(await dom('#player-layouts-section'));
    rep.errs = errs;
    console.log('LOOK', lab, JSON.stringify(rep));
    await ctx.close();
  }
  srv.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });
