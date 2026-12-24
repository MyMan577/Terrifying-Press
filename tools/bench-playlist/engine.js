// Test only: how long the sharpening engine takes to start and per picture, in a few forms, against the old one.
const { chromium } = require('playwright-core'), http = require('http'), fs = require('fs');
const src = fs.readFileSync('src/index/js/main/29-replaygain-url-m3u-bookmarks-chapters-lyrics.js', 'utf8');
const a = src.indexOf('  function artSharpEngine('), b = src.indexOf('  let artWorker = null'), code = src.slice(a, b);
const loopAt = code.indexOf("            + Array.from({ length: parts }, (_, i) => '  for (int t"), loopEnd = code.indexOf("            + outs.map(j => '  o' + j");
if (a < 0 || loopAt < 0) throw new Error('engine text not found');
const flat = "            + Array.from({ length: parts * taps }, (_, q) => { const i = q / taps | 0, t = q % taps, at = q * J; return '  v = F(s' + i + ', p + ivec2(' + (t % k - r) + ', ' + ((t / k | 0) - r) + '));' + outs.map(j => ' a' + j + ' += w[' + (at + j) + '] * v;').join('') + '\\n'; }).join('')\n";
const forms = { loops: code, flat: loopAt > 0 ? code.slice(0, loopAt) + flat + code.slice(loopEnd) : code };
const srv = http.createServer((q, r) => { const u = q.url.split('?')[0]; if (u === '/'){ r.setHeader('content-type', 'text/html'); return r.end('<body></body>'); } let b; try { b = fs.readFileSync(u.startsWith('/c/') ? '/tmp/small/' + u.slice(3) : u.startsWith('/old/') ? 'www-old' + u.slice(4) : 'www' + u); } catch (e){ r.writeHead(404); } r.end(b); });
(async () => {
  await new Promise(r => srv.listen(0, r)); const U = 'http://localhost:' + srv.address().port + '/';
  const br = await chromium.launch({ channel:'chrome', headless:true });
  for (const f of ['old', ...Object.keys(forms)]){
    const pg = await br.newPage(); await pg.goto(f === 'old' ? U + 'old/index.html' : U);
    if (f === 'old') await pg.waitForFunction(() => window.__ppSrSelfTest && window.__ppLoading === false, null, { timeout:40000 }); else { await pg.addScriptTag({ url: U + 'pp-sr-models.js' }); await pg.addScriptTag({ content: forms[f] + '\nwindow.eng = artSharpEngine(PP_SR_MODELS.quicksrnet_medium, (w, h) => new OffscreenCanvas(w, h));' }); }
    const r = await pg.evaluate(async f => { const t = []; for (const n of [0, 0, 3, 6, 9]){ const file = await (await fetch('/c/' + n + '.jpg')).blob(), t0 = performance.now();
      if (f === 'old'){ const bm = await createImageBitmap(file), c = document.createElement('canvas'); c.width = bm.width; c.height = bm.height; const g = c.getContext('2d'); g.drawImage(bm, 0, 0); await window.__ppSrSelfTest('quicksrnet_medium', g.getImageData(0, 0, c.width, c.height).data, c.width, c.height, false); } else await window.eng(file);
      t.push(Math.round(performance.now() - t0)); } return t; }, f);
    console.log('ENGINE', f, 'ms for five pictures (the first one includes starting' + (f === 'old' ? '; this test starts it again each time' : '') + ')', JSON.stringify(r)); await pg.close();
  }
  await br.close(); srv.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });
