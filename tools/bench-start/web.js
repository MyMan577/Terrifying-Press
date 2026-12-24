// Test only: the web version in a plain browser. Opens it, adds three songs with small covers, plays one, looks at the covers.
const { chromium } = require('playwright-core'), http = require('http'), fs = require('fs'), path = require('path');
const [,, WWW] = process.argv, T = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.json':'application/json', '.png':'image/png', '.woff2':'font/woff2' };
const srv = http.createServer((q, r) => { const u = decodeURIComponent(q.url.split('?')[0]); fs.readFile(path.join(WWW, u === '/' ? 'index.html' : u), (e, b) => { r.writeHead(e ? 404 : 200, { 'content-type': T[path.extname(u) || '.html'] || 'application/octet-stream' }); r.end(b); }); });
(async () => {
  await new Promise(r => srv.listen(0, r));
  const br = await chromium.launch({ channel:'chrome', headless:true, args:['--autoplay-policy=no-user-gesture-required'] }), pg = await (await br.newContext({ viewport:{ width:412, height:891 }, deviceScaleFactor:3.5, hasTouch:true, isMobile:true })).newPage(), bad = [];
  pg.on('pageerror', e => bad.push('error ' + e)); pg.on('console', m => { if (m.type() === 'error') bad.push('console ' + m.text().slice(0, 200) + ' ' + (m.location().url || '').slice(-60)); });
  await pg.goto('http://localhost:' + srv.address().port + '/'); await pg.waitForFunction(() => window.__ppLoading === false, null, { timeout:40000 }); await pg.waitForTimeout(1000);
  await pg.setInputFiles('#file-input', fs.readdirSync(__dirname + '/songs').map(f => __dirname + '/songs/' + f)); await pg.waitForTimeout(5000);
  await pg.evaluate(() => { const t = document.querySelector('#pl-tabbar [data-pl-view="library"]'); if (t) t.click(); }); await pg.waitForTimeout(1500);
  console.log('CHECK web rows', await pg.evaluate(() => document.querySelectorAll('#playlist .track').length), 'covers', await pg.evaluate(() => [...document.querySelectorAll('#playlist .track-thumb')].map(b => { const i = b.querySelector('img'); return (i ? i.naturalWidth + 'x' + i.naturalHeight : 'none') + ' box ' + b.style.width; }).join(', ')));
  await pg.evaluate(() => document.querySelector('#playlist .track .track-info').click()); await pg.waitForTimeout(2500);
  console.log('CHECK web playing', await pg.evaluate(() => { const a = document.getElementById('audio'); return JSON.stringify({ paused: a.paused, at: +a.currentTime.toFixed(1) }); }));
  await pg.evaluate(() => { const t = document.querySelector('#pl-tabbar [data-pl-view="home"]'); if (t) t.click(); }); await pg.waitForTimeout(12000);
  console.log('CHECK web sharpened', await pg.evaluate(() => [...document.querySelectorAll('img[data-sharp-url]')].map(i => i.naturalWidth + 'x' + i.naturalHeight).join(', ') || 'none'));
  const n = await pg.evaluate(() => PPCovers.stats()); await pg.reload(); await pg.waitForFunction(() => window.__ppLoading === false, null, { timeout:40000 }); const t = Date.now();
  await pg.waitForFunction(() => document.querySelector('img[data-sharp-url]'), null, { timeout:20000, polling:20 }).catch(() => bad.push('nothing sharp after a reload')); 
  console.log('CHECK web saved', JSON.stringify(n), 'after a reload a sharp cover shows', Date.now() - t, 'ms after the loading screen; saved now', JSON.stringify(await pg.evaluate(() => PPCovers.stats())));
  console.log('CHECK web problems', bad.length, JSON.stringify(bad.slice(0, 8)));
  await br.close(); srv.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });
