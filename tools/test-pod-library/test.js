// Test only (never shipped): the Library list of two builds is the same in every view, and Pod mode's Library is that list.
const { chromium } = require('playwright-core'), http = require('http'), fs = require('fs'), path = require('path');
const [,, OLD, NEW, OUT] = process.argv; fs.mkdirSync(OUT, { recursive:true });
const TYPES = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.png':'image/png', '.svg':'image/svg+xml', '.json':'application/json', '.woff2':'font/woff2', '.wasm':'application/wasm' };
let bad = 0; const ck = (n, ok, x) => { if (!ok) bad++; console.log('CHECK', ok ? 'ok  ' : 'FAIL', n, x === undefined ? '' : JSON.stringify(x).slice(0, 700)); };
function serve(www){ return new Promise(r => { const s = http.createServer((q, a) => { const u = decodeURIComponent(q.url.split('?')[0]); fs.readFile(path.join(www, u === '/' ? 'index.html' : u), (e, b) => { if (e){ a.writeHead(404); return a.end(); } a.writeHead(200, { 'content-type':TYPES[path.extname(u === '/' ? 'x.html' : u)] || 'application/octet-stream' }); a.end(b); }); }); s.listen(0, () => r(s)); }); }
function seed({ N, stems }){
  if (localStorage.getItem('__seed')) return; localStorage.setItem('__seed', '1');
  const w = 'Night River glass Signal Paper Summer ghost Velvet Echo Harbor Static Bloom Neon Winter Atlas Mirror'.split(' '), meta = [], order = [];
  for (let i = 0; i < N; i++){
    const vid = i % 10 === 4, id = 't' + i;
    const m = { dbId:id, artDbId:null, kind:vid ? 'video' : 'audio', ext:vid ? 'mp4' : 'mp3', title:w[(i * 5) % 16] + ' ' + w[(i * 7 + 3) % 16] + ' ' + (i * 37 % N), artist:vid ? 'Video' : 'The ' + w[(i * 3) % 16] + 's', duration:100 + (i * 53) % 300, size:9e6,
      playlistIds:i % 3 ? [] : ['pl_a'], fileName:'f' + i + '.mp3', nativeUri:'content://media/' + i, album:vid ? '' : 'Album ' + (i % 7), trackNo:(i * 11) % 13, genre:i % 6 ? 'Pop; Rock' : '', folder:'Music/' + w[i % 7], year:2020 };
    meta.push(m); if (!(i % 3)) order.unshift(id);
  }
  for (let i = 0; i < stems; i++) meta.splice(5 + i * 3, 0, Object.assign({}, meta[0], { dbId:'s' + i, title:'Stem ' + i, stem:true, stemOf:'t' + (i % 3), stemSrc:'Song ' + (i % 3), playlistIds:[] }));
  localStorage.setItem('playerPlaylistMeta', JSON.stringify(meta));
  localStorage.setItem('playerPlaylistsV1', JSON.stringify([{ id:'pl_a', name:'My playlist', order }, { id:'pl_e', name:'Empty one', order:[] }]));
}
function bridge(){
  const dflt = () => ({ entries:[], items:[], missing:[], folders:[], uris:[], want:false, granted:true, value:null });
  const plug = n => new Proxy({}, { get:(o, k) => k === 'then' || typeof k === 'symbol' ? undefined : k === 'addListener' ? () => Promise.resolve({ remove(){} }) : () => new Promise(r => setTimeout(() => r(dflt()), 3)) }), c = {};
  window.Capacitor = { isNativePlatform:() => true, getPlatform:() => 'android', convertFileSrc:u => location.origin + '/_cap' + String(u).replace(/^\w+:\/\//, '/'), isPluginAvailable:() => true, Plugins:new Proxy({}, { get:(o, k) => typeof k === 'symbol' || k === 'then' ? undefined : (c[k] = c[k] || plug(k)) }) };
}
// what the Library shows in every view: rows, count line, and what a tap queues
async function combos(){
  const wait = () => new Promise(r => setTimeout(r, 30)), $ = id => document.getElementById(id), out = {}, A = window.__ppApi;
  const set = (el, v, ev) => { el.value = v; el.dispatchEvent(new Event(ev, { bubbles:true })); };
  const ids = l => l.map(i => A.tracks()[i].dbId).join();
  const read = () => { const g = [...document.querySelectorAll('#playlist .lib-group')].map(b => b.querySelector('.lib-group-name').textContent); return { rows:ids([...document.querySelectorAll('#playlist .track')].map(r => +r.dataset.dragIdx)), groups:g.join('|'), count:$('track-count').textContent, drag:!!document.querySelector('#playlist .track-drag-handle'), empty:($('playlist').querySelector('.playlist-filter-empty') || {}).textContent, heads:[...document.querySelectorAll('.stem-section-head')].map(x => x.textContent).join() }; };
  const pod = key => { if (!A.library) return null; const L = A.library(key); return { list:ids(L.list), queue:ids(L.queue), groups:L.groups && L.groups.map(g => g.name).join('|') }; };
  document.querySelector('#pl-tabbar [data-pl-view="library"]').click(); await wait();
  for (const simple of [false, true]){
    const m = $('detailed-mode-toggle'); if (m && m.checked !== simple) m.click(); await wait();
    for (const view of ['__all__', 'pl_a', 'pl_e', '__stems__']){
      const s = $('playlist-view-select'); if (![...s.options].some(o => o.value === view)) continue; set(s, view, 'change');
      for (const mode of ['songs', 'albums', 'artists', 'genres', 'folders']){
        document.querySelector('[data-browse="' + mode + '"]').click();
        for (const sort of ['default', 'title', 'artist', 'duration']){
          document.querySelector('#sort-dropdown [data-sort="' + sort + '"]').click();
          for (const q of ['', 'ghost', 'album 2', 'zzz']){
            set($('track-search'), q, 'input'); const k = [simple, view, mode, sort, q].join('/');
            out[k] = { app:read(), pod:pod(null) };
          }
          set($('track-search'), '', 'input');
          const g = document.querySelectorAll('#playlist .lib-group')[1];
          if (g){ g.click(); await wait(); const L = A.library ? A.library(null) : null; out[[simple, view, mode, sort, 'group'].join('/')] = { app:read(), pod:L && pod(L.groups[1].key), inside:true }; document.querySelector('.lib-back').click(); await new Promise(r => setTimeout(r, 60)); }
        }
      }
    }
  }
  if ($('detailed-mode-toggle').checked) $('detailed-mode-toggle').click();
  set($('playlist-view-select'), '__all__', 'change'); document.querySelector('[data-browse="songs"]').click(); document.querySelector('#sort-dropdown [data-sort="default"]').click();
  return out;
}
(async () => {
  const br = await chromium.launch({ channel:'chrome', headless:true });
  async function open(www, o){
    const s = await serve(www), ctx = await br.newContext({ viewport:o.vp || { width:412, height:891 }, deviceScaleFactor:1.5, isMobile:true, hasTouch:true }), pg = await ctx.newPage(), errs = [];
    pg.on('pageerror', e => errs.push(String(e).slice(0, 200)));
    if (!o.web) await pg.addInitScript(bridge);
    await pg.addInitScript(seed, { N:o.N || 0, stems:o.stems || 0 });
    await pg.goto('http://localhost:' + s.address().port + '/'); await pg.waitForFunction(() => window.__ppLoading === false, null, { timeout:90000 }).catch(() => errs.push('loader never left')); await pg.waitForTimeout(2500);
    return { pg, errs, end:async () => { await ctx.close(); s.close(); } };
  }
  // 1. the app's own Library: old build against new
  const got = [];
  for (const w of [OLD, NEW]){ const o = await open(w, { N:60, stems:9 }); got.push(await o.pg.evaluate(combos)); ck('no page errors ' + (w === OLD ? 'old' : 'new'), !o.errs.length, o.errs); await o.end(); }
  const keys = Object.keys(got[0]), diff = keys.filter(k => JSON.stringify(got[0][k].app) !== JSON.stringify((got[1][k] || {}).app));
  ck('Library list, old build = new build in ' + keys.length + ' states', !diff.length && keys.length > 300 && Object.keys(got[1]).length === keys.length, diff.slice(0, 3).map(k => [k, got[0][k].app, got[1][k] && got[1][k].app]));
  ck('states differ from each other', new Set(keys.map(k => JSON.stringify(got[0][k].app))).size > 40, new Set(keys.map(k => JSON.stringify(got[0][k].app))).size);
  const off = keys.filter(k => { const x = got[1][k], p = x.pod; return p.groups != null && !x.inside ? p.groups !== x.app.groups : p.list !== x.app.rows; });
  ck('Pod Library = the app\'s rows in every state', !off.length, off.slice(0, 3).map(k => [k, got[1][k]]));

  // 2. Pod mode itself
  const o = await open(NEW, { N:60, stems:9 }), pg = o.pg, shot = n => pg.screenshot({ path:path.join(OUT, n + '.png') });
  const st = () => pg.evaluate(() => ({ top:PPPod._.stack().slice(-1)[0], title:document.querySelector('.pod-bar span') && document.querySelector('.pod-bar span').textContent, on:(document.querySelector('.pod-row.pod-on') || {}).textContent, rows:[...document.querySelectorAll('.pod-row')].map(r => r.textContent), names:PPPod._.rows().map(r => r.name + '~' + r.side) }));
  const key = async k => { await pg.evaluate(k => PPPod._.key(k), k); await pg.waitForTimeout(120); }, turn = async n => { await pg.evaluate(n => { for (let i = 0; i < Math.abs(n); i++) PPPod._.turn(Math.sign(n)); }, n); await pg.waitForTimeout(60); };
  const to = async name => { const i = await pg.evaluate(n => { const r = PPPod._.rows(), e = PPPod._.stack().slice(-1)[0]; return r.findIndex(x => x.name === n) - e.sel; }, name); await turn(i); await key('c'); };
  await pg.evaluate(() => PPPod.enter()); await pg.waitForTimeout(400); await shot('1-main');
  let s = await st(); ck('main menu', s.names.slice(0, 3).map(x => x.split('~')[0]).join() === 'Home,Library,Music', s); ck('opens on Music, as before', /^Music/.test(s.on), s.on);
  await to('Library'); await shot('2-library'); s = await st();
  ck('Library opens on its first song', s.title === 'Library' && s.top.sel === 1 && /^Sort and filter/.test(s.rows[0]), s);
  ck('61 rows, app order, videos in it, no split tracks', s.names.length === 61 && s.names.some(x => /~Video$/.test(x)) && !s.names.some(x => /^Stem/.test(x)), s.names.length);
  const first = s.names[1].split('~')[0], third = s.names[3].split('~')[0];
  await turn(2); await key('c'); await pg.waitForTimeout(700); await shot('3-playing');
  let q = await pg.evaluate(() => { const T = window.__ppApi.tracks(), Q = window.__ppQueue.state(9999); return { now:T[window.__ppApi.currentIndex()].title, up:Q.up.map(u => T[u && u.i != null ? u.i : u].title), top:PPPod._.stack().slice(-1)[0].id }; });
  ck('plays the third song and queues the rest in Library order', q.now === third && q.top === 'now' && q.up.slice(0, 57).join() === s.names.slice(4).map(x => x.split('~')[0]).slice(0, 57).join(), q);
  await key('t'); s = await st(); ck('Menu goes back to the same place', s.top.id === 'lib' && s.top.sel === 3, s.top);
  await turn(-3); s = await st(); ck('Sort and filter is above', /^Sort and filter/.test(s.on), s.on); await key('c'); await shot('4-sort'); s = await st(); ck('its rows', s.names.join() === 'Show~All tracks,Browse by~All,Sort by~Default', s.names);
  await turn(2); await key('c'); s = await st(); ck('sorted by title', s.names[2] === 'Sort by~Title', s.names);
  await key('t'); s = await st(); const app = await pg.evaluate(() => [...document.querySelectorAll('#playlist .track .marquee-track')].map(x => x.textContent)); ck('list is sorted, and the app\'s own Library with it', s.names.slice(1).map(x => x.split('~')[0]).join() === app.join() && app.length === 60 && app[0].toLowerCase() <= app[1].toLowerCase() && s.top.sel === 1, [s.top, s.names.slice(0, 4), app.slice(0, 3)]);
  await turn(-1); await key('c'); await to('Sort by'); await key('c'); s = await st(); ck('sorted by duration', s.names[2] === 'Sort by~Duration', s.names); await key('t'); s = await st(); ck('lengths shown', /~\d:\d\d$/.test(s.names[1]), s.names.slice(0, 3)); await shot('5-duration');
  await turn(-1); await key('c'); await to('Sort by'); await to('Browse by'); s = await st(); ck('Browse by albums', s.names[1] === 'Browse by~Albums' && s.names[2] === 'Sort by~Default', s.names);
  await key('t'); await shot('6-albums'); s = await st(); ck('albums listed', s.names.slice(1, 4).join() === 'Album 0~>,Album 1~>,Album 2~>', s.names);
  await turn(2); await key('c'); await shot('7-album'); s = await st(); ck('an album opens', s.title === 'Album 2' && s.names.length > 3 && !/^Sort/.test(s.names[0]), s);
  const tn = await pg.evaluate(() => PPPod._.rows().map(r => window.__ppApi.tracks()[r.song].trackNo || 99)); ck('in track order', tn.every((x, i) => !i || tn[i - 1] <= x), tn);
  await key('c'); await pg.waitForTimeout(400); q = await pg.evaluate(() => window.__ppQueue.state(9999).up.length); ck('the album is the queue', q === s.names.length - 1, [q, s.names.length]); await key('t'); await key('t');
  await turn(-9); await key('c'); for (let i = 0; i < 4; i++) await to('Browse by'); s = await st(); ck('back to All', s.names[1] === 'Browse by~All', s.names);
  await to('Show'); await shot('8-show'); s = await st(); ck('Show lists the views', s.names.join() === 'All tracks~On,Split tracks~9,My playlist~20,Empty one~0', s.names);
  await to('My playlist'); await key('t'); await key('t'); s = await st(); ck('a playlist in its own order', s.names.length === 21 && s.top.sel === 1, s.names.slice(0, 4));
  await turn(-1); await key('c'); await to('Show'); await to('Empty one'); await key('t'); await key('t'); s = await st(); await shot('9-empty'); ck('an empty one says so', s.names.join() === 'Sort and filter~>,Nothing here~', s.names); await turn(1); await key('c');
  await turn(-5); await key('c'); await to('Show'); await to('All tracks'); await key('t'); await key('t');
  await pg.evaluate(() => { const i = document.getElementById('track-search'); i.value = 'ghost'; i.dispatchEvent(new Event('input', { bubbles:true })); }); await pg.waitForTimeout(400); s = await st(); ck('the search left in the Library holds here', s.names.length < 30 && s.names.length > 3 , s.names.length);
  await turn(-9); await key('c'); await shot('10-search'); await to('Clear search'); await key('t'); s = await st(); ck('and can be cleared', s.names.length === 61, s.names.length);
  // a file removed while the list is open
  await pg.evaluate(() => { const T = window.__ppApi.tracks(); T.splice(3, 1); window.__ppApi.redrawList(); }); await pg.waitForTimeout(400); s = await st(); ck('a removed song leaves the list', s.names.length === 60, s.names.length);
  while ((await st()).top.id !== 'main') await key('t');
  await to('Settings'); s = await st(); ck('Library settings', s.names.some(x => /^Library settings~/.test(x)) && !s.names.some(x => /^Library~/.test(x)), s.names); await to('Library settings'); await shot('11-settings'); s = await st(); ck('its page', s.title === 'Library settings' && s.names[0] === 'Songs~' + (await pg.evaluate(() => window.__ppApi.tracks().filter(t => t.kind === 'audio' && !t.stem).length)), s);
  await key('t'); await key('t'); await to('Music'); await to('Songs'); s = await st(); ck('Music > Songs as before', s.title === 'Songs' && !/^Sort/.test(s.names[0]) && !s.names.some(x => /Video/.test(x)), s.names.slice(0, 3));
  // by finger
  await key('t'); await key('t'); await turn(-9); const r = await pg.evaluate(() => { const b = document.querySelectorAll('.pod-row')[1].getBoundingClientRect(); return [b.x + 60, b.y + b.height / 2]; }); await pg.touchscreen.tap(...r); await pg.waitForTimeout(500); s = await st(); ck('a tap opens it', s.top.id === 'lib' && s.top.sel === 1, s.top);
  ck('no page errors', !o.errs.length, o.errs); await o.end();

  // 3. nothing in the library, and sideways, in a plain browser
  const e = await open(NEW, { N:0, web:true, vp:{ width:891, height:412 } }); await e.pg.evaluate(() => { PPPod.enter(); PPPod._.turn(-1); PPPod._.press(); }); await e.pg.waitForTimeout(300); await e.pg.screenshot({ path:path.join(OUT, '12-none-wide.png') });
  ck('empty library', /Nothing here yet/.test(await e.pg.evaluate(() => document.querySelector('.pod-list').textContent)), await e.pg.evaluate(() => document.querySelector('#pod-lcd').textContent)); ck('no page errors', !e.errs.length, e.errs); await e.end();

  // a file added in a plain browser plays from the Library
  const w = await open(NEW, { N:0, web:true }); const n = 8000 * 20, wav = Buffer.alloc(44 + n * 2); wav.write('RIFF', 0); wav.writeUInt32LE(36 + n * 2, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(16000, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(n * 2, 40); for (let i = 0; i < n; i++) wav.writeInt16LE(3000 * Math.sin(i / 5), 44 + i * 2);
  await w.pg.setInputFiles('#file-input', [{ name:'Beta tone.wav', mimeType:'audio/wav', buffer:wav }, { name:'Alpha tone.wav', mimeType:'audio/wav', buffer:wav }]); await w.pg.waitForFunction(() => window.__ppApi.tracks().length === 2, null, { timeout:20000 });
  await w.pg.evaluate(() => { PPPod.enter(); PPPod._.turn(-1); PPPod._.press(); }); await w.pg.waitForTimeout(500); const names = await w.pg.evaluate(() => PPPod._.rows().map(r => r.name)); await w.pg.evaluate(() => PPPod._.press()); await w.pg.waitForTimeout(2500);
  const pl = await w.pg.evaluate(() => ({ on:window.__ppApi.playing(), t:window.__ppApi.w.time().t, now:window.__ppApi.tracks()[window.__ppApi.currentIndex()].title })); ck('added files: Library plays one', names.join() === 'Sort and filter,Beta tone,Alpha tone' && pl.on && pl.t > 0.5 && pl.now === 'Beta tone', [names, pl, w.errs]); ck('no page errors', !w.errs.length, w.errs); await w.end();

  // 4. a long library on a slow phone
  const b = await open(NEW, { N:5000 }), cdp = await b.pg.context().newCDPSession(b.pg); await b.pg.evaluate(() => PPPod.enter()); await b.pg.waitForTimeout(3000); await cdp.send('Emulation.setCPUThrottlingRate', { rate:4 });
  const T = await b.pg.evaluate(async () => { const P = PPPod._, o = {}, t = async (n, f, k) => { const l = []; for (let i = 0; i < (k || 1); i++){ const a = performance.now(); f(i); l.push(performance.now() - a); await new Promise(r => setTimeout(r, 20)); } l.sort((x, y) => x - y); o[n] = +l[l.length >> 1].toFixed(1); };
    await t('Songs, first opening', () => { P.stack().push({ id:'songs', name:'Songs', sel:0 }); P.turn(1); }); await t('Songs, a step', () => P.turn(1), 60); P.stack().pop();
    P.turn(-1); await t('Library, first opening', () => P.press()); await t('Library, a step', () => P.turn(1), 60); await t('back out and in again', () => { P.key('t'); P.press(); });
    for (const m of ['title', 'artist', 'duration']){ P.stack().pop(); document.querySelector('#sort-dropdown [data-sort="' + m + '"]').click(); await new Promise(r => setTimeout(r, 1500)); await t('Library by ' + m + ', opening', () => P.press()); }
    o.rows = P.rows().length; return o; });
  console.log('TIMES (5000 songs, processor slowed 4 times, ms)', JSON.stringify(T)); await b.end();
  await br.close(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
