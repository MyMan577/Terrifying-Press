// Test only (never shipped): Pod mode's Now playing with lyrics and with covers that do not fill their square.
const { chromium } = require('playwright-core'), http = require('http'), fs = require('fs'), path = require('path');
const [,, OLD, NEW, OUT, PART] = process.argv; fs.mkdirSync(OUT, { recursive:true });
const TYPES = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.png':'image/png', '.svg':'image/svg+xml', '.json':'application/json', '.woff2':'font/woff2' };
let bad = 0; const ck = (n, ok, x) => { if (!ok) bad++; console.log('CHECK', ok ? 'ok  ' : 'FAIL', n, x === undefined ? '' : JSON.stringify(x).slice(0, 900)); };
const serve = www => new Promise(r => { const s = http.createServer((q, a) => { let u = decodeURIComponent(q.url.split('?')[0]); if (u === '/') u = '/index.html'; fs.readFile(path.join(www, u), (e, b) => { if (e){ a.writeHead(404); return a.end(); } a.writeHead(200, { 'content-type':TYPES[path.extname(u)] || 'application/octet-stream' }); a.end(b); }); }); s.listen(0, () => r(s)); });
function seed(){
  if (localStorage.getItem('__seed')) return; localStorage.setItem('__seed', '1');
  const names = ['Timed words', 'Plain words', 'No words at all', 'A title that is long enough to need two whole rows of it', 'Japanese words', 'Endless line'], meta = names.map((n, i) => ({ dbId:'t' + i, artDbId:null, kind:'audio', ext:'mp3', title:n, artist:'The Paper Harbors', album:'Lanterns at Noon', duration:200, size:9e6, playlistIds:[], fileName:'f' + i + '.mp3', nativeUri:'content://media/' + i, folder:'Music', year:2020 }));
  meta.push(Object.assign({}, meta[0], { dbId:'t6', kind:'video', ext:'mp4', title:'A video', fileName:'v.mp4', nativeUri:'content://media/6' }));
  const l = ['Paint the harbor blue', 'Fold the morning into paper boats', 'And send them out to you', 'Every lantern on the water is a word I never told you', 'Oh', 'Count the gulls to ten', 'Then let the quiet in again', 'We were only passing through', 'Leave the kettle on', 'Leave the window open too'];
  const time = (a, f) => a.map((x, i) => { const s = f + i * 10; return '[' + String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0') + '.00]' + x; }).join('\n');
  const lots = {}; for (let i = 0; i < 800; i++) lots['x' + i] = 'words and words '.repeat(100);
  localStorage.setItem('playerLyricsV1', JSON.stringify(Object.assign(lots, { t0:time(l, 10), t1:l.join('\n'), t3:time(l, 0), t4:time(['港を青く塗ってください', '朝を紙の船に折りたたんで', '水の上のすべての灯りはあなたに言えなかった言葉です', 'それを送り出す', '港の灯りがひとつずつ消えていく夜に君の名前をもう一度だけ呼んでみた'], 0), t5:time(['Short', 'This one goes on and on without ever stopping for a breath because whoever wrote it had a lot to say about boats, gulls and harbors, and said it', 'Short again'], 0), t6:time(l, 0) })));
  localStorage.setItem('playerPlaylistMeta', JSON.stringify(meta)); localStorage.setItem('playerPlaylistsV1', '[]');
}
function bridge(){
  const dflt = () => ({ entries:[], items:[], missing:[], folders:[], uris:[], want:false, granted:true, value:null });
  const plug = n => new Proxy({}, { get:(o, k) => k === 'then' || typeof k === 'symbol' ? undefined : k === 'addListener' ? () => Promise.resolve({ remove(){} }) : () => new Promise(r => setTimeout(() => r(dflt()), 3)) }), c = {};
  window.Capacitor = { isNativePlatform:() => true, getPlatform:() => 'android', convertFileSrc:u => location.origin + '/_cap' + String(u).replace(/^\w+:\/\//, '/'), isPluginAvailable:() => true, Plugins:new Proxy({}, { get:(o, k) => typeof k === 'symbol' || k === 'then' ? undefined : (c[k] = c[k] || plug(k)) }) };
}
// covers: s square, bars (16:9 with brown sides), hole (that one in a see-through square, as in the owner's picture), wide (a video frame), logo (a round see-through picture)
function covers(){
  const mk = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d')); return c.toDataURL('image/png'); };
  const art = (g, x, y, s) => { const q = g.createLinearGradient(x, y, x + s, y + s); q.addColorStop(0, '#f0d9a0'); q.addColorStop(1, '#7fc9b0'); g.fillStyle = q; g.fillRect(x, y, s, s); g.fillStyle = '#c2305a'; g.fillRect(x + s * .05, y + s * .1, s * .4, s * .12); g.fillStyle = '#3a3d3c'; g.beginPath(); g.arc(x + s * .55, y + s * .4, s * .18, 0, 7); g.fill(); g.fillRect(x + s * .3, y + s * .6, s * .5, s * .4); };
  const bars = (g, y) => { g.fillStyle = '#40382e'; g.fillRect(0, y, 640, 360); art(g, 140, y, 360); };
  window.__cov = { s:mk(600, 600, g => art(g, 0, 0, 600)), bars:mk(640, 360, g => bars(g, 0)), hole:mk(640, 640, g => bars(g, 140)), wide:mk(1280, 720, g => { g.fillStyle = '#4477aa'; g.fillRect(0, 0, 1280, 720); g.fillStyle = '#ddaa44'; for (let i = 0; i < 40; i++) g.fillRect(i * 33, 300 + 200 * Math.sin(i), 20, 300); }), logo:mk(500, 500, g => { g.fillStyle = '#aa3322'; g.beginPath(); g.arc(250, 250, 240, 0, 7); g.fill(); }) };
}
(async () => {
  const br = await chromium.launch({ channel:'chrome', headless:true });
  async function open(www, vp){
    const s = await serve(www), ctx = await br.newContext({ viewport:vp || { width:412, height:891 }, deviceScaleFactor:2, isMobile:true, hasTouch:true }), pg = await ctx.newPage(), errs = [];
    pg.on('console', m => /under the finger/.test(m.text()) && console.log('DRAG', m.text())); pg.on('pageerror', e => errs.push(String(e).slice(0, 200))); await pg.addInitScript(bridge); await pg.addInitScript(seed);
    await pg.goto('http://localhost:' + s.address().port + '/'); await pg.waitForFunction(() => window.__ppLoading === false, null, { timeout:90000 }).catch(() => errs.push('loader never left')); await pg.waitForTimeout(2000);
    await pg.evaluate(covers);
    await pg.evaluate(() => { [...document.querySelectorAll('button')].filter(b => b.textContent.trim() === 'Got it').forEach(b => b.click()); });
    await pg.evaluate(() => { const A = window.__ppApi; window.__t = 0; window.__on = true; A.w.time = () => ({ t:window.__t, d:200 }); A.playing = () => window.__on; PPPod.enter(); });
    const song = async (id, t, cov) => { await pg.evaluate(([id, t, cov]) => { const A = window.__ppApi, T = A.tracks(), i = T.findIndex(x => x.dbId === id); T[i].artUrl = cov ? window.__cov[cov] : null; window.__t = t; const S = PPPod._.stack(); S.length = 1; S[0].sel = 0; A.play(i, T.map((x, k) => k)); S.push({ id:'now', sel:0 }); }, [id, t, cov]); await pg.waitForTimeout(700); };
    const set = async (o, t) => { await pg.evaluate(([o, t]) => { Object.assign(PPPod._.P, o); if (t != null) window.__t = t; PPPod.look(PPPod._.P.look); }, [o || {}, t]); await pg.waitForTimeout(400); };
    const shot = n => pg.locator('#pod-scr').screenshot({ path:path.join(OUT, n + '.png') });
    const ly = () => pg.evaluate(() => { const b = document.querySelector('.pod-ly'); if (!b) return null; const k = [...b.children].map(x => x.textContent.trim()); return { rows:k, on:!!b.querySelector('.pod-on'), h:b.getBoundingClientRect().height }; });
    return { pg, errs, song, set, shot, ly, end:async () => { await ctx.close(); s.close(); } };
  }
  const fits = pg => pg.evaluate(() => { const l = document.querySelector('.pod-col'), c = [...l.children].map(x => x.getBoundingClientRect()), b = document.getElementById('pod-lcd').getBoundingClientRect(), o = []; c.forEach((r, i) => { if (r.bottom > b.bottom + 1 || (i && r.top < c[i - 1].bottom - 1)) o.push(i); }); return { bad:o, over:l.scrollHeight - l.clientHeight, gaps:c.map((r, i) => i ? Math.round(r.top - c[i - 1].bottom) : 0) }; });

  // 1. what stuck out, before and after
  if (PART === 'covers') for (const [n, w] of [['old', OLD], ['new', NEW]]) {
    const o = await open(w);
    for (const c of ['hole', 'bars', 's', 'wide', 'logo']) for (const [k, m] of Object.entries({ full:{ scr:'Full color', full:true }, color:{ scr:'Full color', full:false, px:220 }, original:{ scr:'', look:'classic', full:false, px:220 }, green:{ scr:'Green', full:false, px:160 }, blue:{ scr:'Blue', full:false, px:480 } })){
      await o.set(m); await o.song('t2', 30, null); await o.song('t2', 30, c); await o.shot('1-' + n + '-' + c + '-' + k);
      const p = await o.pg.evaluate(() => { const c = document.querySelector('.pod-cov'), w = c.width, d = c.getContext('2d').getImageData(0, 0, w, w).data, at = (x, y) => { const i = (Math.floor(y * w) * w + Math.floor(x * w)) * 4; return [d[i], d[i + 1], d[i + 2]].join(); }; return { w, note:at(.42, .2), side:at(.03, .5), top:at(.5, .03) }; });
      if (k === 'full') console.log(n, c, JSON.stringify(p));
      if (n === 'new' && k === 'full'){ ck(c + ': no note colors', ![p.note, p.side, p.top].some(x => x === '32,48,47' || x === '213,216,210'), p); if (c === 'hole' || c === 'bars') ck(c + ': no brown sides', p.side !== '64,56,46', p); }
    }
    await o.set({ scr:'', look:'classic', full:false, px:220 }); await o.song('t2', 30, 's'); fs.writeFileSync(path.join(OUT, n + '-none.html'), await o.pg.evaluate(() => document.getElementById('pod-lcd').innerHTML));
    await o.song('t3', 30, 's'); await o.shot('1-' + n + '-long-title'); await o.song('t2', 30, null); await o.shot('1-' + n + '-no-cover');
    ck(n + ': no page errors', !o.errs.length, o.errs); await o.end();
  }
  if (PART === 'covers'){ const same = ['old', 'new'].map(n => fs.readFileSync(path.join(OUT, n + '-none.html'), 'utf8').replace(/width: ?116px; ?height: ?116px;?|width:116px;height:116px/, '').replace(' style=""', '')); ck('a song with no lyrics has the same screen', same[0] === same[1], same[0] === same[1] ? '' : same); }

  // 2. lyrics, upright and sideways
  for (const [d, vp] of [['up', { width:412, height:891 }], ['small', { width:360, height:640 }], ['side', { width:891, height:412 }]].filter(x => x[0] === PART)){
    const o = await open(NEW, vp), { pg } = o;
    await o.set({ scr:'', look:'classic', full:false, px:220 });
    await o.song('t0', 5, 'hole'); let l = await o.ly(); await o.shot('2-' + d + '-before'); ck(d + ': before the first line, nothing is marked', l && !l.on && l.rows[1] === 'Paint the harbor blue', l); ck(d + ': fits', !(await fits(pg)).bad.length && (await fits(pg)).over <= 0, await fits(pg));
    await o.set({}, 25); l = await o.ly(); await o.shot('2-' + d + '-short'); ck(d + ': the line being sung', l.on && l.rows.join('|') === 'Paint the harbor blue|Fold the morning into paper boats|And send them out to you', l);
    await o.set({}, 43); await o.shot('2-' + d + '-long'); await o.set({}, 105); l = await o.ly(); await o.shot('2-' + d + '-last'); ck(d + ': last line', l.rows[1] === 'Leave the window open too' && !l.rows[2], l);
    for (const [k, m] of Object.entries({ color:{ scr:'Full color', full:true }, blue:{ scr:'Blue' }, green:{ scr:'Green' } })){ await o.set(Object.assign({ full:false }, m), 43); await o.shot('2-' + d + '-' + k); }
    await o.set({ scr:'', full:false });
    // the wheel and the center as before
    const v0 = await pg.evaluate(() => window.__ppApi.tune.vol()); await pg.evaluate(() => PPPod._.turn(-1)); await pg.waitForTimeout(100); const v1 = await pg.evaluate(() => window.__ppApi.tune.vol()); await o.shot('2-' + d + '-volume'); ck(d + ': the wheel is the volume', v1 < v0, [v0, v1]);
    await pg.waitForTimeout(2000); const sk = await pg.evaluate(() => { let s = null; window.__ppApi.w.seek = x => { s = x; window.__t = x; }; PPPod._.press(); PPPod._.turn(1); return s; }); await pg.waitForTimeout(100); await o.shot('2-' + d + '-seek'); ck(d + ': center, then the wheel seeks', sk === 47, sk); await pg.waitForTimeout(2000);
    await o.song('t4', 12, 's'); await o.shot('2-' + d + '-ja'); await o.set({}, 25); await o.shot('2-' + d + '-ja-long'); await o.set({}, 45); await o.shot('2-' + d + '-ja-longer'); await o.set({}, 5); await o.shot('2-' + d + '-ja-short'); await o.song('t5', 12, 's'); await o.shot('2-' + d + '-endless'); ck(d + ': fits, endless', (await fits(pg)).over <= 0, await fits(pg));
    await o.song('t3', 43, 's'); await o.shot('2-' + d + '-long-title');
    await o.song('t1', 0, 's'); await o.shot('2-' + d + '-plain'); ck(d + ': plain words, start', /^Paint/.test((await o.ly()).rows[0]) && !(await o.ly()).on, await o.ly());
    await o.set({}, 100); await o.shot('2-' + d + '-plain-mid'); ck(d + ': plain words move along', /^Every/.test((await o.ly()).rows[0]), await o.ly());
    const b = await pg.evaluate(() => { const r = document.querySelector('.pod-ly').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
    const drag = dy => pg.evaluate(([x, y, dy]) => { const n = document.elementFromPoint(x, y), f = (t, y) => n.dispatchEvent(new PointerEvent(t, { bubbles:true, pointerId:7, clientX:x, clientY:y, isPrimary:true })); console.log('under the finger', n.className, document.querySelector('.pod-say') && document.querySelector('.pod-say').textContent); f('pointerdown', y); for (let i = 1; i <= 10; i++) f('pointermove', y + dy * i / 10); f('pointerup', y + dy); }, [b[0], b[1], dy]);
    const vol = await pg.evaluate(() => window.__ppApi.tune.vol()); await drag(400); await pg.waitForTimeout(400); const top = await o.ly(); await drag(-900); await pg.waitForTimeout(400); ck(d + ': a finger moves them', /^Paint/.test(top.rows[0]) && /^We were/.test((await o.ly()).rows[0]) && vol === await pg.evaluate(() => window.__ppApi.tune.vol()), [top, await o.ly()]);
    await o.song('t0', 25, 's'); await o.song('t1', 0, 's'); ck(d + ': back to the start with another song', /^Paint/.test((await o.ly()).rows[0]), await o.ly());
    // lyrics that come or go while it plays
    await o.song('t2', 30, 's'); ck(d + ': none', !(await o.ly())); await pg.evaluate(() => window.__ppLyrics.set('t2', '[00:10.00]Found it\n[00:20.00]Here')); await pg.waitForTimeout(400); ck(d + ': found while playing', (await o.ly() || {}).on, await o.ly()); await pg.evaluate(() => window.__ppLyrics.set('t2', '')); await pg.waitForTimeout(400); ck(d + ': and gone again', !(await o.ly()));
    await o.song('t0', 43, 's'); await pg.screenshot({ path:path.join(OUT, '3-' + d + '-whole.png') }); if (d !== 'small'){ console.log('IMG whole-' + d + ' ' + (await pg.screenshot({ type:'png' })).toString('base64').match(/.{1,30000}/g).join('\nIMG whole-' + d + ' ')); }
    await o.song('t0', 25, 's'); await pg.evaluate(() => { PPPod._.hold(); const r = PPPod._.rows(); PPPod._.turn(r.findIndex(x => x.name === 'Lyrics')); PPPod._.press(); }); await pg.waitForTimeout(300); await o.shot('2-' + d + '-menu-lyrics'); ck(d + ': the full view is still there', await pg.evaluate(() => PPPod._.stack().slice(-1)[0].id === 'lyrics' && document.querySelectorAll('.pod-line').length === 5));
    ck(d + ': no page errors', !o.errs.length, o.errs); await o.end();
  }

  // 3. what it costs: changes on the screen and reads of the saved lyrics in 5 s
  for (const [n, w, id] of [['old, a song with lyrics', OLD, 't0'], ['new, no lyrics', NEW, 't2'], ['new, with lyrics', NEW, 't0']].filter(() => PART === 'cost')){
    const o = await open(w); await o.song(id, 21, 's'); await o.pg.waitForTimeout(500);
    const r = await o.pg.evaluate(async () => { const g = Storage.prototype.getItem; let reads = 0, ch = 0; Storage.prototype.getItem = function(k){ if (k === 'playerLyricsV1') reads++; return g.call(this, k); }; const m = new MutationObserver(l => ch += l.length); m.observe(document.getElementById('pod-lcd'), { subtree:true, childList:true, characterData:true, attributes:true }); const t0 = performance.now(), iv = setInterval(() => { window.__t = 21 + Math.floor((performance.now() - t0) / 1000); }, 50); await new Promise(r => setTimeout(r, 5000)); clearInterval(iv); Storage.prototype.getItem = g; let a = performance.now(); for (let i = 0; i < 200; i++) PPPod._.turn(0); a = (performance.now() - a) / 200; return { changes:ch, reads, msPerDraw:+a.toFixed(3) }; });
    console.log('COST', n, JSON.stringify(r)); if (/with lyrics/.test(n) && w === NEW) ck('saved lyrics are not read again', r.reads === 0, r); await o.end();
  }
  // one sheet of all the pictures, printed into the log
  const list = fs.readdirSync(OUT).filter(f => /png$/.test(f)).sort(), sheets = {}; list.forEach(f => { const k = PART === 'covers' ? f.split('-')[1] : PART; (sheets[k] = sheets[k] || []).push(f); });
  for (const [k, l] of Object.entries(sheets)){ const pg = await br.newPage({ viewport:{ width:PART === 'side' ? 1500 : 1560, height:300 } }); await pg.setContent('<body style="margin:4px;font:13px sans-serif;display:grid;grid-template-columns:repeat(' + (PART === 'side' ? 3 : 5) + ',1fr);gap:6px">' + l.map(f => '<div>' + f + '<br><img style="width:100%" src="data:image/png;base64,' + fs.readFileSync(path.join(OUT, f)).toString('base64') + '"></div>').join('')); const b = await pg.screenshot({ fullPage:true, type:'jpeg', quality:80 }); b.toString('base64').match(/.{1,30000}/g).forEach(x => console.log('IMG ' + k + ' ' + x)); }
  await br.close(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
