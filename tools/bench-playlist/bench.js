// Test only (never shipped): opens the built app with a faked phone bridge and a made-up library, switches to the
// playlist the ways a person can, and reports what held the page.
const { chromium } = require('playwright-core'), http = require('http'), fs = require('fs'), path = require('path');
const [,, WWW, COVERS, OUT] = process.argv, N = +(process.env.N || 103), CPU = +(process.env.CPU || 4), TAG = process.env.TAG || 'run';
const MODES = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.jpg':'image/jpeg', '.png':'image/png', '.svg':'image/svg+xml', '.json':'application/json', '.woff2':'font/woff2', '.wasm':'application/wasm' };
const covers = fs.readdirSync(COVERS).length;
const srv = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]);
  const f = u.startsWith('/_cap/art/') ? path.join(COVERS, (parseInt(u.slice(10)) % covers) + '.jpg') : path.join(WWW, u === '/' ? 'index.html' : u);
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
const EXTRA = JSON.parse(process.env.EXTRA || '{}');
(async () => {
  await new Promise(r => srv.listen(0, r)); const URL0 = 'http://localhost:' + srv.address().port + '/';
  fs.mkdirSync(OUT, { recursive:true });
  const br = await chromium.launch({ channel:'chrome', headless:true });
  async function fresh(){
    const ctx = await br.newContext({ viewport:{ width:412, height:891 }, deviceScaleFactor:3.5, isMobile:true, hasTouch:true });
    const pg = await ctx.newPage(), errs = [];
    pg.on('pageerror', e => errs.push(String(e).slice(0, 200)));
    if (process.env.NOOFF) await pg.addInitScript(() => { delete window.OffscreenCanvas; });
    await pg.addInitScript(bridge); await pg.addInitScript(seed, { N, extra: EXTRA });
    const cdp = await ctx.newCDPSession(pg);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
    await pg.goto(URL0, { waitUntil:'domcontentloaded' });
    await pg.waitForFunction(() => window.__ppLoading === false, null, { timeout:120000 }).catch(() => errs.push('loader never left'));
    await pg.waitForTimeout(5000);
    return { ctx, pg, cdp, errs };
  }
  async function trace(cdp, run){
    const ev = []; const on = d => ev.push(...d.value); cdp.on('Tracing.dataCollected', on);
    await cdp.send('Tracing.start', { transferMode:'ReportEvents', traceConfig:{ includedCategories:['devtools.timeline', 'disabled-by-default-devtools.timeline', 'blink', 'cc', '__metadata'] } });
    const res = await run();
    const done = new Promise(r => cdp.once('Tracing.tracingComplete', r)); await cdp.send('Tracing.end'); await done; cdp.off('Tracing.dataCollected', on);
    const names = {}; ev.filter(e => e.name === 'thread_name').forEach(e => names[e.pid + ':' + e.tid] = e.args.name);
    const sum = {}; ev.forEach(e => { if (e.ph !== 'X' || !e.dur) return; const th = names[e.pid + ':' + e.tid] || '?'; const k = (/CrRendererMain/.test(th) ? 'MAIN ' : /Raster|ThreadPool/.test(th) ? 'worker ' : 'x ') + e.name; if (k[0] === 'x') return; const s = sum[k] = sum[k] || [0, 0, 0]; s[0] += e.dur / 1000; s[1]++; s[2] = Math.max(s[2], e.dur / 1000); });
    return { res, top: Object.entries(sum).filter(x => !/RunTask|ThreadController|TaskGraph|Execute|Receive/.test(x[0])).sort((a, b) => b[1][0] - a[1][0]).slice(0, 22), ev };
  }
  async function step(name, pg, cdp, act, ms){
    const t = await trace(cdp, async () => {
      const t0 = await pg.evaluate(() => performance.now());
      await act();
      await pg.waitForTimeout(ms || 5000);
      return pg.evaluate(t0 => { const lt = window.__lt.filter(x => x[0] >= t0 - 60), fr = window.__fr.filter(x => x >= t0); let g = 0; for (let i = 1; i < fr.length; i++) g = Math.max(g, fr[i] - fr[i - 1]);
        const last = lt.length ? lt[lt.length - 1] : null;
        return { longest: Math.round(Math.max(0, ...lt.map(x => x[1]))), busy: Math.round(lt.reduce((a, x) => a + x[1], 0)), n: lt.length, freeUpAt: last ? Math.round(last[0] + last[1] - t0) : 0, frameGap: Math.round(g), tasks: lt.slice(0, 14).map(x => Math.round(x[0] - t0) + '+' + Math.round(x[1])) }; }, t0);
    });
    console.log('RESULT', TAG, 'N=' + N, 'cpu=' + CPU, name, JSON.stringify(t.res));
    if (process.env.TOP !== '0') t.top.slice(0, +(process.env.TOP || 8)).forEach(x => console.log('   ', x[0].padEnd(52), Math.round(x[1][0]) + ' ms', 'x' + x[1][1], 'max ' + Math.round(x[1][2])));
    await pg.screenshot({ path: path.join(OUT, TAG + '-' + name + '.png'), scale:'css' });
  }
  const wants = (process.env.STEPS || 'library,playlists,picker').split(',');
  for (const w of wants){
    const { ctx, pg, cdp, errs } = await fresh();
    console.log('STATE', w, await pg.evaluate(() => document.body.className + ' | view ' + document.body.dataset.plView + ' | rows ' + document.querySelectorAll('#playlist .track').length + ' | startup busy ' + Math.round(window.__lt.reduce((a, x) => a + x[1], 0)) + ' longest ' + Math.round(Math.max(0, ...window.__lt.map(x => x[1])))));
    await pg.screenshot({ path: path.join(OUT, TAG + '-start-' + w + '.png'), scale:'css' });
    const tap = sel => pg.evaluate(s => { const e = document.querySelector(s); if (!e) throw new Error('no ' + s); e.click(); }, sel);
    try {
      if (w === 'library'){
        await step('open-library', pg, cdp, () => tap('#pl-tabbar [data-pl-view="library"]'));
        await step('scroll-library', pg, cdp, async () => { for (let i = 0; i < 25; i++){ await pg.evaluate(() => { let e = document.getElementById('playlist'); while (e && e.scrollHeight <= e.clientHeight + 4) e = e.parentElement; if (e) e.scrollTop += 500; }); await pg.waitForTimeout(60); } }, 3000);
        await step('back-home', pg, cdp, () => tap('#pl-tabbar [data-pl-view="home"]'), 3000);
        await step('open-library-again', pg, cdp, () => tap('#pl-tabbar [data-pl-view="library"]'), 3000);
      } else if (w === 'playlists'){
        await pg.waitForTimeout(+(process.env.COLD || 0)); await step('open-playlists', pg, cdp, () => tap('#pl-tabbar [data-pl-view="playlists"]'));
        await step('open-one-playlist', pg, cdp, () => tap('#pl-home .ph-pl-head'));
      } else if (w === 'shapes'){   // what every row and playlist cover ends up looking like, to compare two builds
        await tap('#pl-tabbar [data-pl-view="library"]'); await pg.waitForTimeout(1500);
        const out = await pg.evaluate(async () => {
          const res = {}, rows = [...document.querySelectorAll('#playlist .track')];
          for (let i = 0; i < rows.length; i += 6){ rows[i].scrollIntoView(); await new Promise(r => setTimeout(r, 450)); }
          await new Promise(r => setTimeout(r, 2500));
          rows.forEach(r => { const b = r.querySelector('.track-thumb'), im = b.querySelector('img'); res[r.dataset.dragIdx] = [b.className, b.style.cssText, im && im.className, im && im.style.cssText].join('|'); });
          return res;
        });
        fs.writeFileSync(path.join(OUT, TAG + '-shapes.json'), JSON.stringify(out));
        await tap('#pl-tabbar [data-pl-view="playlists"]'); await pg.waitForTimeout(+(process.env.SHARPWAIT || 20000));
        const pics = await pg.evaluate(async () => { const o = {}; for (const im of document.querySelectorAll('#pl-home .ph-pl-head img')){ const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; const g = c.getContext('2d'); g.drawImage(im, 0, 0);
          const d = g.getImageData(0, 0, c.width, c.height).data; let s = ''; for (let i = 0; i < d.length; i += 8192) s += String.fromCharCode.apply(null, d.subarray(i, i + 8192)); o[(im.dataset.sharpOf || im.getAttribute('src')).replace(location.origin, '')] = [c.width, c.height, !!im.dataset.sharpUrl, btoa(s)]; } return o; });
        fs.writeFileSync(path.join(OUT, TAG + '-pics.json'), JSON.stringify(pics));
        await pg.screenshot({ path: path.join(OUT, TAG + '-playlists.png'), scale:'css' });
      } else if (w === 'works'){    // the things a person does with the list still work
        const ck = (n, ok, x) => console.log('CHECK', TAG, ok ? 'ok  ' : 'FAIL', n, x === undefined ? '' : JSON.stringify(x));
        await tap('#pl-tabbar [data-pl-view="library"]'); await pg.waitForTimeout(2000);
        const n = () => pg.evaluate(() => document.querySelectorAll('#playlist .track').length), first = () => pg.evaluate(() => document.querySelector('#playlist .track .marquee-track').textContent);
        ck('all rows', await n() === N, await n());
        await pg.evaluate(() => { const s = document.getElementById('track-search'); s.value = 'ghost'; s.dispatchEvent(new Event('input', { bubbles:true })); }); await pg.waitForTimeout(1200);
        const k = await n(); ck('search narrows', k > 0 && k < N, k);
        await pg.evaluate(() => { const s = document.getElementById('track-search'); s.value = ''; s.dispatchEvent(new Event('input', { bubbles:true })); }); await pg.waitForTimeout(1200);
        ck('search cleared', await n() === N);
        const top = () => pg.evaluate(() => [...document.querySelectorAll('#playlist .track')].slice(0, 6).map(r => window.__ppApi.tracks()[+r.dataset.dragIdx].dbId).join());
        const at = i => pg.evaluate(i => { const h = document.querySelectorAll('#playlist .track')[i].querySelector('.track-drag-handle').getBoundingClientRect(); return [h.x + h.width / 2, h.y + h.height / 2, h.height]; }, i);
        await pg.evaluate(() => document.querySelector('#playlist .track').scrollIntoView({ block:'center' })); await pg.waitForTimeout(600);
        const was = await top(), a = await at(1), b = await at(4);
        await pg.mouse.move(a[0], a[1]); await pg.mouse.down(); for (let k = 1; k <= 12; k++){ await pg.mouse.move(a[0], a[1] + (b[1] + 14 - a[1]) * k / 12); await pg.waitForTimeout(40); } await pg.mouse.up(); await pg.waitForTimeout(1500);
        const now = await top(); ck('drag to reorder', was !== now && now.split(',').sort().join() === was.split(',').sort().join(), [was, now]);
        await pg.evaluate(() => document.querySelector('#sort-dropdown [data-sort="title"]').click()); await pg.waitForTimeout(1500);
        ck('sort by title', await pg.evaluate(() => { const t = [...document.querySelectorAll('#playlist .track .marquee-track')].map(x => x.textContent); return t.length > 100 && t.every((x, i) => !i || t[i - 1].localeCompare(x, undefined, { numeric:true, sensitivity:'base' }) <= 0 || t[i - 1].toLowerCase() <= x.toLowerCase()); }));
        await pg.evaluate(() => document.querySelector('#sort-dropdown [data-sort="default"]').click()); await pg.waitForTimeout(1500);
        ck('back to default order', await top() === now);
        await pg.evaluate(() => document.querySelector('#playlist .track').scrollIntoView({ block:'center' })); await pg.waitForTimeout(600);
        const mid = i => pg.evaluate(i => { const r = document.querySelectorAll('#playlist .track')[i].querySelector('.track-info').getBoundingClientRect(); return [r.x + 40, r.y + r.height / 2]; }, i);
        const p1 = await mid(1), p2 = await mid(3);
        await pg.mouse.move(...p1); await pg.mouse.down(); await pg.waitForTimeout(900); await pg.mouse.up(); await pg.waitForTimeout(500); await pg.mouse.click(...p2); await pg.waitForTimeout(500);
        ck('hold and tap to select two', await pg.evaluate(() => document.querySelectorAll('#playlist .track.selected').length) === 2, await pg.evaluate(() => document.querySelectorAll('#playlist .track.selected').length));
        await pg.evaluate(() => window.__ppApi.sel.exit()); await pg.waitForTimeout(400);
        await pg.evaluate(() => document.querySelectorAll('#playlist .track')[60].scrollIntoView({ block:'center' })); await pg.waitForTimeout(1500);
        ck('covers shown after scrolling', await pg.evaluate(() => { const v = [...document.querySelectorAll('#playlist .track')].filter(r => { const b = r.getBoundingClientRect(); return b.top > 100 && b.bottom < 700; }); return v.length > 3 && v.every(r => { const b = r.querySelector('.track-thumb'), i = b.querySelector('img'); return i && i.complete && i.naturalWidth && b.classList.contains('th-h') && b.style.width; }); }));
        await pg.evaluate(() => { const r = document.querySelector('#playlist .track[data-drag-idx="60"] .track-info'); r.click(); }); await pg.waitForTimeout(1500);
        ck('playing song marked', await pg.evaluate(() => { const a = document.querySelectorAll('#playlist .track.active'); return a.length === 1 && a[0].dataset.dragIdx === '60'; }));
      } else if (w === 'picker'){
        await tap('#pl-tabbar [data-pl-view="library"]'); await pg.waitForTimeout(5000);
        await step('pick-playlist', pg, cdp, () => pg.evaluate(() => { const s = document.getElementById('playlist-view-select'); s.value = 'pl_a'; s.dispatchEvent(new Event('change', { bubbles:true })); }));
      }
    } catch (e){ console.log('FAIL', w, String(e).slice(0, 400)); }
    if (errs.length) console.log('ERRORS', JSON.stringify(errs.slice(0, 6)));
    await ctx.close();
  }
  await br.close(); srv.close();
})().catch(e => { console.error(e); process.exit(1); });
