// Test only (never shipped): opens the built app with a faked phone (a native player that plays, reports its position and
// sends the sound's spectrum), puts it in one state after another and measures what each costs per second.
const { chromium } = require('playwright-core'), http = require('http'), fs = require('fs'), path = require('path');
const [,, WWW, COVERS, OUT] = process.argv, N = +(process.env.N || 300), CPU = +(process.env.CPU || 1), TAG = process.env.TAG || 'run', SECS = +(process.env.SECS || 5);
const MODES = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.jpg':'image/jpeg', '.png':'image/png', '.svg':'image/svg+xml', '.json':'application/json', '.woff2':'font/woff2', '.wasm':'application/wasm', '.mp4':'video/mp4' };
const covers = fs.readdirSync(COVERS).length;
const srv = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]);
  if (u.startsWith('/_cap/media/')){                                   // every video is the same test clip
    const b = fs.readFileSync('/tmp/clip.mp4'), m = /bytes=(\d+)-(\d*)/.exec(q.headers.range || ''), a = m ? +m[1] : 0, e = m && m[2] ? +m[2] : b.length - 1;
    r.writeHead(m ? 206 : 200, { 'content-type':'video/mp4', 'accept-ranges':'bytes', 'content-length':e - a + 1, 'content-range':`bytes ${a}-${e}/${b.length}` }); return r.end(b.subarray(a, e + 1));
  }
  const f = u.startsWith('/_cap/art/') ? path.join(COVERS, (parseInt(u.slice(10)) % covers) + '.jpg') : path.join(WWW, u === '/' ? 'index.html' : u);
  fs.readFile(f, (e, b) => { if (e){ r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': MODES[path.extname(f)] || 'application/octet-stream', 'cache-control':'no-cache' }); r.end(b); });
});
function seed({ N, extra }){
  if (localStorage.getItem('__seed')) return; localStorage.setItem('__seed', '1');
  const words = 'Night River Glass Signal Paper Summer Ghost Velvet Echo Harbor Static Bloom Neon Winter Atlas Mirror'.split(' '), meta = [], order = [];
  for (let i = 0; i < N; i++){
    const vid = i % 10 === 4, id = 't' + i; order.push(id);
    meta.push({ dbId:id, artDbId:null, kind: vid ? 'video' : 'audio', ext: vid ? 'mp4' : 'mp3', title: words[i % 16] + ' ' + words[(i * 7 + 3) % 16] + (i % 5 ? '' : ' (Extended Remastered Anniversary Edition, Live at the Harbor)') + ' ' + i,
      artist: vid ? 'Video' : 'The ' + words[(i * 3) % 16] + 's', duration: 150 + i, size: 9e6 + i * 1000, width: vid ? 1920 : null, height: vid ? 1080 : null, playlistIds: ['pl_a'], fileName: 'f' + i + (vid ? '.mp4' : '.mp3'), nativeUri: 'content://media/' + i, nativeArt: '/art/' + i + '.jpg', album: 'Album ' + (i % 20), genre: 'Pop', year: 2020 });
  }
  localStorage.setItem('playerPlaylistMeta', JSON.stringify(meta));
  localStorage.setItem('playerPlaylistsV1', JSON.stringify([{ id:'pl_a', name:'My playlist', order }]));
  localStorage.setItem('playerHistoryV1', JSON.stringify(order.slice(0, 40).map((id, k) => ({ id, at: 1.7e12 - k * 1e6 }))));
  for (const k in extra) localStorage.setItem(k, typeof extra[k] === 'string' ? extra[k] : JSON.stringify(extra[k]));
}
function bridge(){
  const dflt = () => ({ entries:[], items:[], missing:[], folders:[], uris:[], want:false, granted:true, value:null });
  const calls = window.__calls = {};
  const plug = (n, own) => new Proxy({}, { get: (o, k) => k === 'then' || typeof k === 'symbol' ? undefined : own && own[k] ? (...a) => { calls[n + '.' + k] = (calls[n + '.' + k] || 0) + 1; return own[k](...a); }
    : k === 'addListener' ? () => Promise.resolve({ remove(){} }) : () => { calls[n + '.' + k] = (calls[n + '.' + k] || 0) + 1; return new Promise(r => setTimeout(() => r(dflt()), 3)); } });
  // ---- the phone's player ----
  const L = {}, st = { uri:null, playing:false, base:0, at:0, dur:200000, viz:false }, pos = () => st.base + (st.playing ? performance.now() - st.at : 0);
  const fire = (n, d) => (L[n] || []).forEach(f => f(d)), snap = why => ({ uri:st.uri, playWhenReady:st.playing, playing:st.playing, state:st.uri ? 'ready' : 'idle', posMs:pos(), durMs:st.dur, rate:1, why });
  const later = v => new Promise(r => setTimeout(() => r(v), 2)), say = why => setTimeout(() => fire('state', snap(why)), 4);
  const b64 = a => btoa(String.fromCharCode.apply(null, a)), f = new Uint8Array(512), t = new Uint8Array(512);
  const setT = window.setTimeout.bind(window), setI = window.setInterval.bind(window);
  setI(() => { if (st.playing) fire('time', { posMs:pos(), durMs:st.dur }); }, 250);
  setI(() => { if (!st.playing || !st.viz) return; const s = pos() / 1000, k = Math.exp(-((s * 2) % 1) * 5), h = Math.exp(-((s * 4) % 1) * 9);   // 120 a minute: a kick, hats and moving notes
    for (let i = 0; i < 512; i++){ const note = 40 * Math.max(0, Math.sin(i * 0.37 + s * 3)) * Math.max(0, Math.sin(s * 1.7 + i * 0.05)); f[i] = Math.min(255, 205 * Math.exp(-i / 190) * (i < 6 ? 0.45 + 0.8 * k : i > 200 ? 0.5 + 0.8 * h : 0.75) + note); t[i] = 128 + 90 * Math.sin(i * 0.05 + s * 40) * (0.4 + 0.6 * k); }
    window.__waves = (window.__waves || 0) + (st.wave ? 1 : 0); fire('fft', JSON.parse(JSON.stringify(st.wave ? { f:b64(f), t:b64(t), sr:44100 } : { f:b64(f), sr:44100 }))); }, 16);
  const player = { addListener: (n, cb) => { (L[n] = L[n] || []).push(cb); return Promise.resolve({ remove(){} }); },
    loadMedia: m => { st.uri = m.uri; st.base = 0; st.at = performance.now(); st.playing = false; say('load'); return later({}); },
    play: () => { if (!st.playing){ st.at = performance.now(); st.playing = true; } say('play'); return later({}); }, pause: () => { st.base = pos(); st.playing = false; say('pause'); return later({}); },
    stop: () => { st.playing = false; st.uri = null; return later({}); }, seek: o => { st.base = o.ms; st.at = performance.now(); say('seeked'); return later({}); }, getState: () => later(snap('ask')), setViz: o => { st.viz = !!o.on; st.wave = o.wave !== false; return later({}); } };
  const c = {};
  window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', convertFileSrc: u => location.origin + '/_cap' + String(u).replace(/^file:\/\//, '').replace(/^content:\/\//, '/'), isPluginAvailable: () => true,
    Plugins: new Proxy({}, { get: (o, k) => typeof k === 'symbol' || k === 'then' ? undefined : (c[k] = c[k] || plug(k, k === 'PPPlayer' ? player : null)) }) };
  window.__anims = []; const an0 = Element.prototype.animate; Element.prototype.animate = function (){ const a = an0.apply(this, arguments); window.__anims.push(new WeakRef(a)); return a; };
  // ---- who asks for frames and timers, and what writes to the page ----
  const W = window.__who = { on:false, n:{} }, lab = new WeakMap(), nm = (kind, fn) => { let l = lab.get(fn); if (!l){ l = (fn.name || '') + ' ' + String(fn).replace(/\s+/g, ' ').slice(0, 90); lab.set(fn, l); } return kind + ' ' + l; };
  const run = (kind, fn, self, a) => { if (!W.on) return fn.apply(self, a); const k = nm(kind, fn), t0 = performance.now(); try { return fn.apply(self, a); } finally { const e = W.n[k] = W.n[k] || [0, 0]; e[0]++; e[1] += performance.now() - t0; } };
  const raf = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = fn => raf(ts => { if (!window.__hidden) run('raf', fn, window, [ts]); else window.requestAnimationFrame(fn); });
  window.setInterval = (fn, ms, ...a) => setI(typeof fn === 'function' ? () => run('int' + ms, fn, window, a) : fn, ms); window.setTimeout = (fn, ms, ...a) => setT(typeof fn === 'function' ? () => run('to' + (ms | 0), fn, window, a) : fn, ms);
  window.__writes = secs => new Promise(res => { const m = {}, o = new MutationObserver(l => l.forEach(r => { const e = r.target, n = e.nodeType === 1 ? e : e.parentElement; if (!n) return; const k = r.type + ':' + (r.attributeName || '') + ' ' + n.tagName.toLowerCase() + (n.id ? '#' + n.id : '') + (typeof n.className === 'string' && n.className ? '.' + n.className.split(' ')[0] : ''); m[k] = (m[k] || 0) + 1; }));
    o.observe(document, { subtree:true, attributes:true, childList:true, characterData:true }); setT(() => { o.disconnect(); res(m); }, secs * 1000); });
}
const EXTRA = JSON.parse(process.env.EXTRA || '{}');
const studio = m => ({ ppStudioV1: { aud:{ mode:m } } });
(async () => {
  await new Promise(r => srv.listen(0, r)); const URL0 = 'http://localhost:' + srv.address().port + '/';
  fs.mkdirSync(OUT, { recursive:true });
  const br = await chromium.launch({ channel:'chrome', headless:true, args:['--autoplay-policy=no-user-gesture-required', '--mute-audio'].concat(process.env.CHIP ? ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : []) }), bcdp = await br.newBrowserCDPSession();
  async function fresh(extra){
    const ctx = await br.newContext({ viewport:{ width:412, height:891 }, deviceScaleFactor:+(process.env.DSF || 2), isMobile:true, hasTouch:true });
    const pg = await ctx.newPage(), errs = []; pg.on('pageerror', e => errs.push(String(e).slice(0, 200)));
    await pg.addInitScript(bridge); await pg.addInitScript(seed, { N, extra: Object.assign({}, EXTRA, extra) });
    const cdp = await ctx.newCDPSession(pg); await cdp.send('Performance.enable');
    if (process.env.NOGL) await pg.addInitScript(() => Object.defineProperty(window, 'PPGL2D', { get:() => () => null, set(){} }));
    await pg.goto(URL0, { waitUntil:'domcontentloaded' });
    await pg.waitForFunction(() => window.__ppLoading === false, null, { timeout:120000 }).catch(() => errs.push('loader never left'));
    await pg.evaluate(() => { const b = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Got it'); if (b) b.click(); });
    await pg.waitForTimeout(4000);
    return { ctx, pg, cdp, errs };
  }
  const perf = async cdp => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]));
  const procs = async () => { const o = {}; (await bcdp.send('SystemInfo.getProcessInfo')).processInfo.forEach(p => o[p.type + ':' + p.id] = p.cpuTime); return o; };
  // the GPU process by thread: SwiftShader's own workers stand in for the graphics chip, the rest is processor work on a phone too
  const threads = async () => { const o = { chip:0, cpu:0 }, pid = ((await bcdp.send('SystemInfo.getProcessInfo')).processInfo.find(p => p.type === 'GPU') || {}).id; try { for (const t of fs.readdirSync('/proc/' + pid + '/task')){ const x = fs.readFileSync('/proc/' + pid + '/task/' + t + '/stat', 'utf8'), n = x.slice(x.indexOf('(') + 1, x.lastIndexOf(')')), f = x.slice(x.lastIndexOf(')') + 2).split(' '), v = (+f[11] + +f[12]) * 10; o[/^Thread<|marl|SwiftShader/i.test(n) ? 'chip' : 'cpu'] += v; o['t:' + n] = (o['t:' + n] || 0) + v; } } catch(e){ o.err = String(e); } return o; };
  const by = (a, b, t) => Object.keys(b).filter(k => k.startsWith(t)).reduce((s, k) => s + b[k] - (a[k] || 0), 0);
  async function measure(name, pg, cdp){
    if (process.env.ONLY && !new RegExp(process.env.ONLY).test(name)) return;
    if (CPU > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate:CPU });
    const gotIt = () => pg.evaluate(() => { const b = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Got it'); if (b) b.click(); }); await gotIt();
    await pg.waitForTimeout(1500); await gotIt();
    if (process.env.RECTS) console.log('    RECTS', name, JSON.stringify(await pg.evaluate(() => { const o = { glass:document.body.getAttribute('data-glass') }; ['controls-col', 'viz-wrap', 'art-ring', 'album-art', 'viz', 'pl-viz', 'pl-next', 'art-glow', 'video-wrap', 'dc-widget', 'now-playing', 'stage'].forEach(i => { const e = document.getElementById(i); if (!e) return; const r = e.getBoundingClientRect(); o[i] = [r.left, r.top, r.right, r.bottom].map(Math.round).join(',') + (getComputedStyle(e).visibility === 'hidden' ? ' hidden' : ''); }); const cc = document.getElementById('controls-col'); const c = cc && getComputedStyle(cc, '::after'); if (c) o.after = [c.content, c.display, c.backdropFilter, c.inset, c.zIndex].join(' | '); o.bg = [document.documentElement, document.body, document.getElementById('app'), document.getElementById('main')].map(e => e ? getComputedStyle(e).backgroundImage.slice(0, 60) : '-'); o.behind = document.elementsFromPoint(200, 700).map(e => e.id || e.className || e.tagName).slice(0, 12); return o; })));
    // 1: the plain cost
    const h0 = await threads(), m0 = await perf(cdp), p0 = await procs(), c0 = await pg.evaluate(() => Object.assign({}, window.__calls)); await pg.waitForTimeout(SECS * 1000);
    const m1 = await perf(cdp), p1 = await procs(), c1 = await pg.evaluate(() => Object.assign({}, window.__calls)), s = m1.Timestamp - m0.Timestamp, d = k => (m1[k] - m0[k]) / s;
    const h1 = await threads(), H = k => Math.round((h1[k] - (h0[k] || 0)) / s); if (process.env.CHIP) console.log('    THREADS', TAG, name, h1.err || Object.keys(h1).filter(k => /^t:/.test(k) && H(k) > 2).map(k => k.slice(2) + ' ' + H(k)).join(', '));
    // 2: frames, paint and raster from a trace
    const ev = [], on = x => ev.push(...x.value); cdp.on('Tracing.dataCollected', on);
    await cdp.send('Tracing.start', { transferMode:'ReportEvents', traceConfig:{ includedCategories:['devtools.timeline', 'disabled-by-default-devtools.timeline', 'cc', 'viz', 'blink.animations', '__metadata'] } });
    await pg.waitForTimeout(3000); const done = new Promise(r => cdp.once('Tracing.tracingComplete', r)); await cdp.send('Tracing.end'); await done; cdp.off('Tracing.dataCollected', on);
    const T = {}; ev.forEach(e => { if (e.ph !== 'X' && e.ph !== 'I' && e.ph !== 'i') return; const x = T[e.name] = T[e.name] || [0, 0]; x[0]++; x[1] += (e.dur || 0) / 1000; });
    if (process.env.EVENTS){ Object.entries(T).sort((a, b) => b[1][0] - a[1][0]).slice(0, 45).forEach(x => console.log('    EVENT', (x[1][0] / 3).toFixed(1) + '/s', (x[1][1] / 3).toFixed(1) + ' ms/s', x[0]));
      const seen = {}; ev.forEach(e => { if (!/Animation|RequestMain|SetNeeds|ScheduleStyle/.test(e.name) || !e.args) return; const k = e.name + ' ' + JSON.stringify(e.args).slice(0, 330); seen[k] = (seen[k] || 0) + 1; }); Object.entries(seen).sort((a, b) => b[1] - a[1]).slice(0, 25).forEach(x => console.log('    WHY', x[1], x[0])); }
    const per = n => T[n] ? +(T[n][0] / 3).toFixed(1) : 0, ms = n => T[n] ? +(T[n][1] / 3).toFixed(1) : 0;
    const row = { main:+(d('TaskDuration') * 1000).toFixed(1), script:+(d('ScriptDuration') * 1000).toFixed(1), style:+(d('RecalcStyleDuration') * 1000).toFixed(1), layout:+(d('LayoutDuration') * 1000).toFixed(1), styles:+d('RecalcStyleCount').toFixed(1), layouts:+d('LayoutCount').toFixed(1),
      renderer:Math.round(by(p0, p1, 'renderer') / s * 1000), gpu:Math.round(by(p0, p1, 'GPU') / s * 1000), mainFrames:per('Commit') || per('PrePaint'), paint:ms('Paint') , paints:per('Paint'), rasterMs:ms('RasterTask'), rasters:per('RasterTask'), drawn:per('DrawFrame'), prepaint:ms('PrePaint'), layerize:ms('Layerize'), commit:ms('Commit'), chip:H('chip'), gcpu:H('cpu') };
    console.log('ROW', TAG, name.padEnd(26), JSON.stringify(row));
    // 3: who
    if (process.env.WHO !== '0'){
      const who = name === 'blank' ? { w:{}, n:{} } : await pg.evaluate(async secs => { window.__who.n = {}; window.__who.on = true; const w = await window.__writes(secs); window.__who.on = false; return { w, n:window.__who.n }; }, 3);
      Object.entries(who.n).sort((a, b) => b[1][1] - a[1][1]).filter(x => x[1][0] > 2 || x[1][1] > 3).slice(0, +(process.env.TOP || 14)).forEach(x => console.log('    RUN', (x[1][0] / 3).toFixed(1).padStart(6) + '/s', (x[1][1] / 3).toFixed(2).padStart(7) + ' ms/s ', x[0].slice(0, 130)));
      Object.entries(who.w).sort((a, b) => b[1] - a[1]).filter(x => x[1] > 5).slice(0, 12).forEach(x => console.log('    WRITE', (x[1] / 3).toFixed(1).padStart(6) + '/s ', x[0]));
      if (name !== 'blank') console.log('    GONE', await pg.evaluate(() => window.__anims.map(w => w.deref()).filter(a => a && a.playState === 'running').reduce((o, a) => { const t = a.effect && a.effect.target; o[t && t.isConnected ? 'running on the page' : 'running on removed elements']++; return o; }, { 'running on the page':0, 'running on removed elements':0 })));
      const heavy = await pg.evaluate(() => { const out = []; document.querySelectorAll('*').forEach(e => { for (const ps of [null, '::before', '::after']){ const c = getComputedStyle(e, ps); if (ps && (c.content === 'none' || c.content === 'normal')) continue; const why = [['filter', c.filter], ['backdrop', c.backdropFilter], ['mask', c.maskImage], ['blend', c.mixBlendMode], ['clip', c.clipPath]].filter(x => x[1] && x[1] !== 'none' && x[1] !== 'normal').map(x => x[0] + '=' + String(x[1]).slice(0, 40)); if (!why.length) continue;
        if (!e.checkVisibility || !e.checkVisibility({ checkOpacity:true, checkVisibilityCSS:true })) continue; const r = e.getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight || r.width * r.height < 300) continue; out.push([Math.round(r.width) + 'x' + Math.round(r.height), e.tagName.toLowerCase() + (e.id ? '#' + e.id : '.' + String(e.className && e.className.baseVal !== undefined ? '' : e.className).split(' ').slice(0, 2).join('.')) + (ps || ''), why.join(' ')].join('  ')); } }); return [...new Set(out)].slice(0, 30); });
      heavy.forEach(h => console.log('    HEAVY', h));
      const an = await pg.evaluate(() => { const m = {}; document.getAnimations().filter(a => a.playState === 'running').forEach(a => { const t = a.effect && a.effect.target, vis = t && t.checkVisibility && t.checkVisibility({ checkOpacity:true, checkVisibilityCSS:true }), r = t && t.getBoundingClientRect(); const k = (a.animationName || a.transitionProperty || 'script') + ' on ' + (t ? t.tagName.toLowerCase() + (t.id ? '#' + t.id : '') + '.' + String(t.className && t.className.baseVal !== undefined ? t.className.baseVal : t.className).split(' ')[0] + (a.effect.pseudoElement || '') : '?') + ' [' + [...new Set(a.effect.getKeyframes().flatMap(k => Object.keys(k)))].filter(k => !/offset|easing|composite/i.test(k)).join() + '] iter ' + a.effect.getTiming().iterations + (vis ? '' : ' NOT VISIBLE') + (r && (r.bottom < 0 || r.top > innerHeight) ? ' OFF SCREEN' : ''); m[k] = (m[k] || 0) + 1; }); return m; });
      Object.entries(an).slice(0, 14).forEach(x => console.log('    ANIM', 'x' + x[1], x[0]));
      Object.keys(c1).filter(k => c1[k] - (c0[k] || 0) > 2).forEach(k => console.log('    BRIDGE', ((c1[k] - (c0[k] || 0)) / s).toFixed(1) + '/s', k));
      // layers
      await cdp.send('DOM.enable'); const got = new Promise(r => { let last = null; cdp.on('LayerTree.layerTreeDidChange', e => { if (e.layers) last = e.layers; }); setTimeout(() => r(last || []), 700); }); await cdp.send('LayerTree.enable'); const ls = (await got).filter(l => l.drawsContent); await cdp.send('LayerTree.disable').catch(() => {});
      console.log('    LAYERS', ls.length, 'about', Math.round(ls.reduce((a, l) => a + l.width * l.height, 0) / (412 * 891) * 10) / 10, 'screens');
    }
    if (CPU > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate:1 });
    if (process.env.SHOW && new RegExp(process.env.SHOW).test(name)) console.log('SHOT', TAG + '-' + name, (await pg.screenshot({ type:'jpeg', quality:45, scale:'css' })).toString('base64'));
    await pg.screenshot({ path: path.join(OUT, TAG + '-' + name + '.png'), scale:'css' });
  }
  // what each part of a screen costs: the same screen with that part switched off
  async function ablate(name, pg, cdp){
    if (!process.env.ABLATE || !/playing/.test(name)) return; await pg.evaluate(() => { window.__fr = 0; const t = () => { window.__fr++; requestAnimationFrame(t); }; t(); });
    const parts = Object.assign({ nothing:'' }, JSON.parse(fs.readFileSync(__dirname + '/' + (process.env.ABFILE || 'ablate.json'), 'utf8')), { 'nothing again':'' });
    for (const k in parts){
      await pg.evaluate(c => { let s = document.getElementById('__ab'); if (!s){ s = document.createElement('style'); s.id = '__ab'; document.head.appendChild(s); } s.textContent = c; }, parts[k]); await pg.waitForTimeout(700);
      const fr = () => pg.evaluate(() => window.__fr), f0 = await fr(), t0 = await threads(), m0 = await perf(cdp), p0 = await procs(); await pg.waitForTimeout(2500); const m1 = await perf(cdp), p1 = await procs(), t1 = await threads(), f1 = await fr(), s = m1.Timestamp - m0.Timestamp; if (process.env.CHIP) console.log('FRAME', name.padEnd(24), ('without ' + k).padEnd(44), 'frames/s', String(Math.round((f1 - f0) / s)).padStart(3), 'chip ms a frame', ((t1.chip - t0.chip) / (f1 - f0)).toFixed(1).padStart(6), 'graphics cpu', ((t1.cpu - t0.cpu) / (f1 - f0)).toFixed(1).padStart(5));
      console.log('PART', name.padEnd(24), ('without ' + k).padEnd(44), 'page', String(Math.round((m1.TaskDuration - m0.TaskDuration) / s * 1000)).padStart(4), 'process', String(Math.round(by(p0, p1, 'renderer') / s * 1000)).padStart(4), 'drawing', String(Math.round(by(p0, p1, 'GPU') / s * 1000)).padStart(4));
    }
    await pg.evaluate(() => { document.getElementById('__ab').textContent = ''; });
  }
  async function profile(name, pg, cdp){
    if (!process.env.PROF || !new RegExp(process.env.PROF).test(name)) return;
    await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval:200 }); await cdp.send('Profiler.start'); await pg.waitForTimeout(4000); const { profile:p } = await cdp.send('Profiler.stop');
    const self = {}, id = {}; p.nodes.forEach(n => id[n.id] = n); p.nodes.forEach(n => (n.children || []).forEach(c => id[c].up = n)); const nameOf = n => { const f = n.callFrame, own = f.functionName + ' ' + f.url.split('/').pop() + ':' + (f.lineNumber + 1) + ':' + f.columnNumber; return f.url || !n.up || n.up.callFrame.functionName === '(root)' ? own : f.functionName + ' < ' + nameOf(n.up); };
    p.samples.forEach((s, i) => { const k = nameOf(id[s]); self[k] = (self[k] || 0) + (p.timeDeltas[i] || 0) / 1000; });
    Object.entries(self).sort((a, b) => b[1] - a[1]).filter(x => !/^\((idle|program)/.test(x[0])).slice(0, 25).forEach(x => console.log('    PROF', (x[1] / 4).toFixed(2).padStart(7) + ' ms/s ', x[0]));
  }
  const S = { blank: { url:'about:blank', run: async (pg, go) => { await pg.goto(URL0 + 'none.html').catch(() => {}); await pg.waitForTimeout(500); await go('blank'); } }, // each: what to save first, then the steps
    home: { run: async (pg, go) => { await go('home-nothing-loaded'); await tab(pg, 'home'); await play(pg, 1); await tab(pg, 'home'); await go('home-playing'); await pause(pg); await go('home-paused'); } },
    tabs: { run: async (pg, go) => { await play(pg, 1); await tab(pg, 'library'); await go('library-playing'); await tab(pg, 'playlists'); await go('playlists-playing'); await tab(pg, 'settings'); await go('settings-playing'); await pause(pg); await go('settings-paused'); await tab(pg, 'library'); await go('library-paused'); } },
    hidden: { run: async (pg, go) => { await play(pg, 1); await tab(pg, 'home'); await hide(pg, true); await go('hidden-playing'); await pause(pg); await go('hidden-paused'); } },
    video: { run: async (pg, go) => { await play(pg, 4); await pg.waitForTimeout(1500); await open(pg); await go('video-playing'); await pause(pg); await go('video-paused'); } }
  };
  S.works = { run: async (pg, go) => {
    const ck = (n, ok, x) => console.log('CHECK', TAG, ok ? 'ok  ' : 'FAIL', n, x === undefined ? '' : JSON.stringify(x)), ev = f => pg.evaluate(f);
    const line = () => ev(() => { const i = document.querySelector('#pl-mini-prog i'), p = i.parentElement; return i.getBoundingClientRect().width / p.getBoundingClientRect().width; });
    const x = sel => pg.evaluate(s => { const e = document.querySelector(s); return e ? new DOMMatrix(getComputedStyle(e).transform).m41 : null; }, sel);
    await play(pg, 0); await tab(pg, 'home');                                       // song 0 has a very long title, 150 s
    const ex = await ev(() => { const m = window.__ppApi.media ? window.__ppApi.media() : document.getElementById('audio'); return m.currentTime / m.duration; }), a = await line(); ck('progress line is where the song is', Math.abs(a - ex) < 0.01, [a, ex]);
    await pg.waitForTimeout(3000); const b = await line(); ck('progress line moves', b > a && b - a < 0.05, [a, b]);
    await ev(() => { const s = document.getElementById('seek'); s.value = 75; s.dispatchEvent(new Event('input', { bubbles:true })); s.dispatchEvent(new Event('change', { bubbles:true })); }); await pg.waitForTimeout(1500);
    const c = await line(); ck('progress line follows a seek', Math.abs(c - 0.5) < 0.04, c);
    await open(pg); const lab = await ev(() => [document.getElementById('cur-time').textContent, document.getElementById('dur-time').textContent, getComputedStyle(document.getElementById('seek')).getPropertyValue('--seek-pct')]); ck('times right on opening the player', /^1:(1[5-9]|2[0-9])$/.test(lab[0]) && lab[1] === '3:20' && parseFloat(lab[2]) > 20, lab);
    const xs = []; for (let i = 0; i < 24; i++){ xs.push(Math.round(await x('#np-title .marquee-track'))); await pg.waitForTimeout(400); } ck('long title scrolls and comes back', Math.min(...xs) < -20 && xs.filter(v => v === 0).length > 1, xs);
    const viz = async () => { const a = []; for (let i = 0; i < 8; i++){ a.push(await ev(() => window.__ppVizLevels().bands.reduce((s, v) => s + v, 0))); await pg.waitForTimeout(120); } return a.map(v => +v.toFixed(1)); };
    const v1 = await viz(); ck('visualizer moves', Math.max(...v1) > 1 && new Set(v1).size > 4, v1);
    const sc = []; for (let i = 0; i < 20; i++){ sc.push(await ev(() => { const r = document.getElementById('art-ring'); return +(r.getBoundingClientRect().width / r.offsetWidth).toFixed(3); })); await pg.waitForTimeout(60); } ck('cover thumps', Math.max(...sc) > 1.01 && Math.max(...sc) < 1.06, sc);
    await ev(() => history.back()); await pg.waitForTimeout(1500); const cs = await ev(() => window.__calls['PPPlayer.setViz']); await pg.waitForTimeout(2500); ck('spectrum stops with the player closed', (await ev(() => window.__calls['PPPlayer.setViz'])) >= cs, [cs, await ev(() => window.__calls['PPPlayer.setViz'])]);
    ck('player closed', await ev(() => !document.body.hasAttribute('data-pl-player')));
    await tab(pg, 'library'); const rows = async () => ev(() => [...document.querySelectorAll('#playlist .marquee-active .marquee-track')].filter(e => { const r = e.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; }).map(e => Math.round(new DOMMatrix(getComputedStyle(e).transform).m41)));
    const r = []; for (let i = 0; i < 12; i++){ r.push((await rows())[0]); await pg.waitForTimeout(400); } ck('long titles scroll in the Library', new Set(r).size > 3, r);
    await open(pg); const v2 = await viz(); ck('visualizer moves again on reopening', Math.max(...v2) > 1 && new Set(v2).size > 4, v2);
    // A-B loop: 80 to 81 s
    await ev(() => { const m = window.__ppApi.media ? window.__ppApi.media() : document.getElementById('audio'); m.currentTime = 80; }); await pg.waitForTimeout(600); await ev(() => document.getElementById('ab-set-a') && document.getElementById('ab-set-a').click()); await pg.waitForTimeout(1200); await ev(() => document.getElementById('ab-set-b') && document.getElementById('ab-set-b').click());
    const ab = []; for (let i = 0; i < 14; i++){ ab.push(await ev(() => +(window.__ppApi.media ? window.__ppApi.media() : document.getElementById('audio')).currentTime.toFixed(1))); await pg.waitForTimeout(300); } ck('A-B loop holds', Math.max(...ab) < 83, ab);
    // a knob reaches the phone's player quickly
    const f0 = await ev(() => window.__calls['PPPlayer.setFx'] || 0); await ev(() => { const e = document.querySelector('.eq-band input, input.eq-slider, #eq-panel input[type=range], input[data-band]'); window.__knob = !!e; if (e){ e.value = +e.value > 0 ? -3 : 3; e.dispatchEvent(new Event('input', { bubbles:true })); } }); await pg.waitForTimeout(250);
    ck('an EQ move reaches the player within 0.25 s', (await ev(() => window.__calls['PPPlayer.setFx'] || 0)) > f0, [await ev(() => window.__knob), f0]);
    await pause(pg); const p1 = await viz(); ck('visualizer settles when paused', p1[p1.length - 1] < 0.3, p1);
    await play(pg, 4); await open(pg); await pg.waitForTimeout(1500); const t1 = await ev(() => document.getElementById('video-el').currentTime); await pg.waitForTimeout(1500); const t2 = await ev(() => document.getElementById('video-el').currentTime); ck('a video plays after a song', t2 - t1 > 1, [t1, t2]);
    await play(pg, 1); await open(pg); const v3 = await viz(); ck('a song after a video shows the visualizer', Math.max(...v3) > 1, v3);
  } };
  // the panel behind the controls: the same paused picture frosted and with the colour worked out
  const PIC = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="800"><rect width="400" height="800" fill="#245"/><circle cx="90" cy="600" r="120" fill="#e63"/><circle cx="320" cy="700" r="90" fill="#3c8"/><rect x="150" y="560" width="60" height="240" fill="#fd4"/></svg>');
  for (const [m, extra] of [['art', {}], ['next', {}], ['classic', { panel:'glass' }], ['deck', { panel:'glass' }]]) S['glass-' + m] = { save: { ppStudioV1: { aud:Object.assign({ mode:m }, extra) } }, run: async (pg) => {
    await play(pg, 1); await open(pg); await pause(pg); await pg.waitForTimeout(1500); await pg.evaluate(() => { const b = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Got it'); if (b) b.click(); }); await pg.waitForTimeout(1500);
    await pg.addStyleTag({ content:'#viz-wrap *:not(#art-glow-cv){visibility:hidden!important}' });
    const L = [['default', {}], ['noglow', { 'data-lsa-art-glow':'off' }], ['violet', { bg:'#1b1230' }], ['bright', { bg:'#c02040' }], ['black', { bg:'#000' }], ['gradient', { bg:'linear-gradient(160deg,#2a1140,#0b2a3a)' }], ['picture', { bg:'linear-gradient(rgba(0,0,0,.35),rgba(0,0,0,.35)), url(\'' + PIC + '\') center / cover no-repeat' }], ['beatglow', { bg:'#0c0d10', 'data-lsa-art-glow':'beat' }]]; if (m === 'art') L.push(['tint', { 'data-lsa-art-glow':'soft', 'data-lsa-art-bg':'tint' }], ['solid', { 'data-lsa-art-bg':'solid' }], ['blur', { 'data-lsa-art-bg':'blur' }]);
    if (m === 'art') L.splice(1, L.length - 8 > 0 ? 0 : 0, ['blur', { 'data-lsa-art-glow':'soft', 'data-lsa-art-bg':'blur' }], ['blurbeat', { 'data-lsa-art-glow':'beat', 'data-lsa-art-bg':'blur' }], ['tintbeat', { 'data-lsa-art-glow':'beat', 'data-lsa-art-bg':'tint' }], ['screen', { 'data-lsa-art-glow':'soft', 'data-lsa-art-bg':'', 'data-lsa-art-room':'screen' }], ['back', { 'data-lsa-art-room':'', 'data-lsa-art-bg':'' }]);
    await pg.evaluate(() => { window.__ppBassLevel = () => 1; });
    for (const [n, at] of L){ const k = path.join(OUT, 'glass-' + m + '-' + n);
      await pg.evaluate(a => { for (const k in a) if (/^data/.test(k)) document.body.setAttribute(k, a[k]); if (a.bg){ document.body.style.setProperty('background', a.bg, 'important'); } }, at); await pg.waitForTimeout(1700);
      const st = await pg.evaluate(() => { const r = document.getElementById('controls-col').getBoundingClientRect(), a = getComputedStyle(document.getElementById('controls-col'), '::after'); return { box:[r.left, r.top, r.right, r.bottom].map(v => Math.round(v * devicePixelRatio)), glass:document.body.getAttribute('data-glass'), c:document.body.style.getPropertyValue('--glass-c'), after:a.content + ' ' + a.display + ' ' + a.backdropFilter, was:[document.documentElement, document.body, document.getElementById('main')].map(e => getComputedStyle(e).backgroundColor).join(' ') }; });
      console.log('GLASS', m, n, JSON.stringify(st)); fs.writeFileSync(k + '.json', JSON.stringify(st.box));
      await pg.screenshot({ path: k + '-now.png' }); console.log('GLASSGLOW', n, await pg.evaluate(() => { const c = document.querySelector('#art-glass canvas'); if (!c) return 'none'; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let m = 0; for (let i = 3; i < d.length; i += 4) m = Math.max(m, d[i]); return c.width + 'x' + c.height + ' strongest ' + m; })); await pg.evaluate(() => document.body.removeAttribute('data-glass')); await pg.waitForTimeout(120); await pg.screenshot({ path: k + '-frosted.png' }); await pg.waitForTimeout(1500); await pg.evaluate(() => { document.body.style.setProperty('--x', Math.random()); });
    } } };
  // Wave and Scope get the sound's shape, the others don't ask for it
  S.wave = { save:studio('classic'), run: async (pg) => {
    await play(pg, 1); await open(pg); await pg.waitForTimeout(1000);
    for (const v of ['bars', 'wave', 'blocks', 'scope', 'pulse', 'wave']){ await pg.evaluate(v => document.querySelector('#viz-style-seg button[data-v="' + v + '"]').click(), v); await pg.waitForTimeout(3500); const a = await pg.evaluate(() => window.__waves || 0); await pg.waitForTimeout(1500); const n = await pg.evaluate(() => window.__waves || 0) - a, w = v === 'wave' || v === 'scope';
      console.log('CHECK', TAG, (w ? n > 40 : n === 0) ? 'ok  ' : 'FAIL', v + ': pictures of the sound sent in 1.5 s', n); await pg.screenshot({ path: path.join(OUT, TAG + '-wave-' + v + '.png') }); }
  } };
  // every visualizer style in every look, with the levels held still, old and new
  for (const m of ['classic', 'deck', 'art', 'big', 'next', 'mine']) S['styles-' + m] = { save:studio(m), run: async (pg) => {
    await play(pg, 1); await open(pg); await pg.waitForTimeout(1200); await pg.evaluate(() => { const b = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Got it'); if (b) b.click(); });
    await pg.evaluate(() => { const o = window.__ppVizLevels, B = Array.from({ length:32 }, (_, i) => 0.12 + ((i * 11) % 17) / 17 * 0.8); window.__ppVizLevels = () => Object.assign({}, o(), { bands:B, pulse:0, beatAt:0, spin:false }); });
    if (m !== 'classic') await pg.addStyleTag({ content:'#art-ring,#viz-wrap{scale:none!important;transform:none!important;animation:none!important}#controls-col{visibility:hidden!important}#viz-wrap{--art-beat:0!important}.tt-arm{display:none!important}' });
    for (const v of ['bars', 'blocks', 'pulse', 'wave', 'scope', 'off', 'bars']){ await pg.evaluate(v => document.querySelector('#viz-style-seg button[data-v="' + v + '"]').click(), v); await pg.waitForTimeout(2500);
      await pg.screenshot({ path: path.join(OUT, TAG + '-' + m + '-' + v + '.png') }); }
    if (TAG !== 'new') return;
    // the graphics chip goes away: it comes back, or it does not
    const lit = () => pg.evaluate(() => { const c = document.getElementById('viz').offsetParent && document.getElementById('viz').width ? document.getElementById('viz') : document.getElementById('pl-viz'); return new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => { const t = document.createElement('canvas'); t.width = c.width; t.height = c.height; const x = t.getContext('2d'); x.drawImage(c, 0, 0); const d = x.getImageData(0, 0, t.width, t.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 20) n++; r(c.id + ' ' + n); }))); });
    const mix = await pg.evaluate(() => { const c = [...document.querySelectorAll('#viz,#pl-viz,#viz-spare')].map(c => c.getContext('webgl')).filter(Boolean); window.__lose = c.map(g => g.getExtension('WEBGL_lose_context')); return c.length; });
    console.log('LOSS', m, 'chip canvases', mix); await pg.screenshot({ path: path.join(OUT, 'loss-' + m + '-0.png') });
    await pg.evaluate(() => window.__lose.forEach(x => x.loseContext())); await pg.waitForTimeout(1000); await pg.screenshot({ path: path.join(OUT, 'loss-' + m + '-1gone.png') });
    await pg.evaluate(() => window.__lose.forEach(x => x.restoreContext())); await pg.waitForTimeout(1000); await pg.screenshot({ path: path.join(OUT, 'loss-' + m + '-2back.png') });
    await pg.evaluate(() => window.__lose.forEach(x => x.loseContext())); await pg.waitForTimeout(8000); await pg.screenshot({ path: path.join(OUT, 'loss-' + m + '-3never.png') });
    console.log('LOSS', m, 'errors', JSON.stringify(await pg.evaluate(() => (window.PPErrLog && PPErrLog.list ? PPErrLog.list().slice(-3) : 'n/a'))));
  } };
  // ---- night session: what was not covered yet ----
  const aud = o => ({ ppStudioV1: { aud:o } });
  const V2 = { blur:{ mode:'art', 'art-bg':'blur', 'art-accent':'cover', talign:'center', tsize:'l', tpos:'above', spread:'center' }, alive:{ mode:'art', 'art-bg':'tint', 'art-glow':'beat', 'art-motion':'breathe', 'art-accent':'cover', play:'filled' }, circle:{ mode:'art', 'art-bg':'blur', 'art-frame':'circle', 'art-size':'l', talign:'center', play:'ring' }, screen:{ mode:'art', 'art-room':'screen' }, nextblur:{ mode:'next', 'art-bg':'blur' }, deckcover:{ mode:'deck', 'deck-bg':'cover' }, glass:{ mode:'classic', panel:'glass' } };
  for (const k in V2) S['v-' + k] = { save:aud(V2[k]), run: async (pg, go) => { await play(pg, 1); await open(pg); await go('v-' + k + '-playing'); } };
  for (const v of ['wave', 'scope', 'disc3d', 'off']) S['z-' + v] = { save:Object.assign({ ppVizStyle:v }, studio('classic')), run: async (pg, go) => { await play(pg, 1); await open(pg); console.log('CTX', v, await pg.evaluate(() => [...document.querySelectorAll('#viz,#viz-spare,#viz-front,#viz-gl,#pl-viz')].map(c => c.id + ' ' + c.width + 'x' + c.height + ' ' + getComputedStyle(c).display + ' ' + (c.getContext('webgl') ? 'chip' : c.getContext('2d') ? 'plain' : 'other')).join(', '))); await go('z-' + v + '-playing'); } };
  const LRC = Array.from({ length:90 }, (_, i) => '[' + String(Math.floor(i * 2.2 / 60)).padStart(2, '0') + ':' + (i * 2.2 % 60).toFixed(2).padStart(5, '0') + ']The river keeps on running through the glass line ' + i).join('\n');
  for (const m of ['classic', 'art']) S['l-' + m] = { save:studio(m), run: async (pg, go) => { await play(pg, 1); await pg.evaluate(l => window.__ppLyrics.set('t1', l), LRC); await open(pg); console.log('LYRICS', await pg.evaluate(() => { const o = document.getElementById('lyrics-overlay'); return o ? o.className + ' ' + getComputedStyle(o).display + ' ' + o.textContent.slice(0, 80) : 'none'; })); await go('l-' + m + '-playing'); } };
  // the beating glow at rest and at full beat, for old against new
  for (const k of ['alive', 'circleglow']) S['glow-' + k] = { save:Object.assign({ ppVizStyle:'off' }, aud(k === 'alive' ? V2.alive : { mode:'art', 'art-frame':'circle', 'art-size':'m', 'art-glow':'beat' })), run: async pg => {
    await pg.evaluate(() => { const f = window.__ppBassLevel; window.__ppBassLevel = () => window.__lv === undefined ? f() : window.__lv; }); await play(pg, 1); await open(pg);
    await pg.addStyleTag({ content:'#viz-wrap{scale:none!important}#art-ring{visibility:hidden!important}#controls-col{display:none!important}' });
    for (const v of [0, 1]){ await pg.evaluate(v => { window.__lv = v; }, v); await pg.waitForTimeout(3000); console.log('GLOW', TAG, k, v, await pg.evaluate(() => document.getElementById('viz-wrap').style.getPropertyValue('--art-beat') + ' ' + document.body.getAttribute('data-glow'))); fs.writeFileSync(path.join(OUT, TAG + '-glow-' + k + '-' + v + '.json'), JSON.stringify(await pg.evaluate(() => { const r = document.getElementById('viz-wrap').getBoundingClientRect(), q = devicePixelRatio; return [r.left * q, r.top * q, r.right * q, r.bottom * q, /%/.test(getComputedStyle(document.getElementById('viz-wrap')).borderTopLeftRadius)]; }))); await pg.screenshot({ path: path.join(OUT, TAG + '-glow-' + k + '-' + v + '.png') }); } } };
  S.menus = { save:studio('classic'), run: async (pg, go) => { await play(pg, 1); await open(pg); await pg.evaluate(() => document.getElementById('menu-btn').click()); await pg.waitForTimeout(1200); await go('menu-open-playing'); await pg.evaluate(() => history.back()); await pg.waitForTimeout(1200); await pg.evaluate(() => document.getElementById('immersive-btn').click()); await pg.waitForTimeout(1500); await go('fullscreen-playing'); } };
  S.full = { save:studio('classic'), run: async (pg, go) => { await play(pg, 1); await open(pg); await pg.evaluate(() => document.getElementById('immersive-btn').click()); await pg.waitForTimeout(1800); await go('fullscreen-playing'); } };
  S.fullart = { save:studio('art'), run: async (pg, go) => { await play(pg, 1); await open(pg); await pg.evaluate(() => document.getElementById('immersive-btn').click()); await pg.waitForTimeout(1800); await go('fullscreen-art-playing'); } };
  // one widget at a time on Home while a song plays: needs the test hook that run.json puts into the page
  const quick = async (pg, cdp, name, secs) => { const c0 = await threads(), p0 = await perf(cdp), r0 = await procs(), f0 = await pg.evaluate(() => { if (!window.__q){ window.__q = 1; } return 0; }); const ev = []; await pg.waitForTimeout(secs * 1000); const c1 = await threads(), p1 = await perf(cdp), r1 = await procs(), s = p1.Timestamp - p0.Timestamp;
    console.log('QUICK', TAG, name.padEnd(26), 'chip', String(Math.round(((c1.chip || 0) - (c0.chip || 0)) / s)).padStart(5), 'graphics cpu', String(Math.round(((c1.cpu || 0) - (c0.cpu || 0)) / s)).padStart(4), 'page', String(Math.round(by(r0, r1, 'renderer') / s * 1000)).padStart(4), 'script', String(Math.round((p1.ScriptDuration - p0.ScriptDuration) / s * 1000)).padStart(4), 'styles/s', Math.round((p1.RecalcStyleCount - p0.RecalcStyleCount) / s)); };
  S.widgets = { run: async (pg, go, cdp) => { await play(pg, 1); await tab(pg, 'home'); const all = await pg.evaluate(() => { const T = window.__PW.T(); return Object.keys(T).filter(k => !T[k].hidden && (T[k].zones || []).includes('home')); }), [i, n] = (process.env.PART || '0/1').split('/').map(Number);
    const put = k => pg.evaluate(k => { const P = window.__PW, T = P.T(); P.L().zones.home = k ? [{ id:'w1', type:k, w:T[k].w || 'full', o:{} }] : [{ id:'w1', type:'spacer', w:'full', o:{} }]; P.refresh(); }, k);
    await put(''); await pg.waitForTimeout(2500); await quick(pg, cdp, 'empty', 3); for (const k of all.filter((_, j) => j % n === i)){ try { await put(k); await pg.waitForTimeout(1500); await quick(pg, cdp, k, 2); if (process.env.SHOW && new RegExp(process.env.SHOW).test(k)) console.log('SHOT', 'w-' + k, (await pg.screenshot({ type:'jpeg', quality:45, scale:'css' })).toString('base64')); } catch(e){ console.log('QUICK', TAG, k, 'failed', String(e).slice(0, 90)); } }
    await put(''); await pg.waitForTimeout(1500); await quick(pg, cdp, 'empty again', 3); } };
  // screens and states not timed before
  S.states = { save:studio('classic'), run: async (pg, go, cdp) => { const E = f => pg.evaluate(f), w = ms => pg.waitForTimeout(ms), q = n => quick(pg, cdp, n, 3); await play(pg, 1); await tab(pg, 'home'); await q('home');
    await E(() => window.ppOpenQueue && window.ppOpenQueue()); await w(1500); await q('queue open'); await E(() => history.back()); await w(1200);
    await E(() => window.PPCustomize && PPCustomize.open()); await w(1800); await q('customize open'); await E(() => history.back()); await w(1200);
    await E(() => { document.body.style.background = 'linear-gradient(135deg,#0e0a26,#3a1b50)'; document.body.classList.add('ppxp-anim-bg', 'pp-bg-all'); }); await w(1200); await q('moving background, home'); await tab(pg, 'settings'); await w(800); await q('moving background, settings'); await pause(pg); await w(1500); await q('moving background, paused'); await play(pg, 1); await open(pg); await w(1000); await q('moving background, player'); await E(() => { document.body.style.background = ''; document.body.classList.remove('ppxp-anim-bg', 'pp-bg-all'); });
    await w(800); await q('player'); await E(() => window.PPMotion.set('concert')); await w(800); await q('player, motion concert'); await E(() => window.PPMotion.set('lively')); await w(800); await q('player, motion lively'); await E(() => history.back()); await w(1500); await tab(pg, 'home'); await E(() => window.PPMotion.set('concert')); await w(800); await q('home, motion concert'); await E(() => window.PPMotion.set('off'));
    await pg.setViewportSize({ width:891, height:412 }); await w(2000); await q('home sideways'); await open(pg); await w(1000); await q('player sideways'); await pg.setViewportSize({ width:412, height:891 }); await w(1500);
    await E(() => document.getElementById('eq-btn') && document.getElementById('eq-btn').click()); await w(1200); await q('equalizer open'); console.log('SHOT', 'eq', (await pg.screenshot({ type:'jpeg', quality:45, scale:'css' })).toString('base64')); await E(() => document.getElementById('eq-btn') && document.getElementById('eq-btn').click()); await w(800);
    await E(() => window.PPPod.enter()); await w(3000); await q('PressPod'); await E(() => window.PPPod.leave()); await w(2000); await q('after PressPod, player');
  } };
  // the same, each on a page of its own
  const BG = `document.body.style.setProperty('--bg-pan', window.__bgPan ? window.__bgPan('#0e0a26', '#3a1b50') : 'ease'); document.body.style.background = 'linear-gradient(135deg,#0e0a26,#3a1b50)'; document.body.classList.add('ppxp-anim-bg', 'pp-bg-all')`;
  const ST = { homebg: async pg => { await tab(pg, 'home'); await pg.evaluate(BG); }, setbg: async pg => { await tab(pg, 'settings'); await pg.evaluate(BG); }, pausebg: async pg => { await tab(pg, 'home'); await pg.evaluate(BG); await pause(pg); }, playerbg: async pg => { await open(pg); await pg.evaluate(BG); },
    player: async pg => { await open(pg); }, concert: async pg => { await open(pg); await pg.evaluate(() => window.PPMotion.set('concert')); }, lively: async pg => { await open(pg); await pg.evaluate(() => window.PPMotion.set('lively')); }, homeconcert: async pg => { await tab(pg, 'home'); await pg.evaluate(() => window.PPMotion.set('concert')); },
    side: async pg => { await tab(pg, 'home'); await pg.setViewportSize({ width:891, height:412 }); }, sideplayer: async pg => { await pg.setViewportSize({ width:891, height:412 }); await pg.waitForTimeout(1200); await open(pg); }, eq: async pg => { await open(pg); await pg.evaluate(() => document.getElementById('eq-btn').click()); }, pod: async pg => { await pg.evaluate(() => window.PPPod.enter()); await pg.waitForTimeout(2000); },
    podvideo: async pg => { await play(pg, 4); await pg.evaluate(() => window.PPPod.enter()); await pg.waitForTimeout(2000); },
    queue: async pg => { await tab(pg, 'home'); await pg.evaluate(() => window.ppOpenQueue()); }, queueplayer: async pg => { await open(pg); await pg.evaluate(() => window.ppOpenQueue()); }, menu: async pg => { await open(pg); await pg.evaluate(() => document.getElementById('menu-btn').click()); } };
  for (const k in ST) S['st-' + k] = { save:studio('classic'), run: async (pg, go, cdp) => { await play(pg, 1); await ST[k](pg); await pg.waitForTimeout(1500); if (process.env.LONG) await go('st-' + k + '-playing'); else { await quick(pg, cdp, k, 4); console.log('SHOT', 'st-' + k, (await pg.screenshot({ type:'jpeg', quality:45, scale:'css' })).toString('base64')); } } };
  for (const k of ['nowplaying', 'viz', 'turntable', 'drawing', 'pet', 'nebula', 'globe', 'squishy', 'spacer', 'focus']) S['w-' + k] = { run: async (pg, go) => { await play(pg, 1); await tab(pg, 'home'); await pg.evaluate(k => { const P = window.__PW, T = P.T(); P.L().zones.home = [{ id:'w1', type:k, w:T[k].w || 'full', o:{} }]; P.refresh(); }, k); await pg.waitForTimeout(2000); await go('w-' + k + '-playing'); } };
  // the open queue at rest against the same queue with everything under it drawn, and what happens on closing
  for (const [k, place, m] of [['', '', 'classic'], ['half', 'half', 'classic'], ['full', 'full', 'art'], ['card', 'card', 'classic'], ['side', 'side', 'classic']]) S['ql-' + (k || 'sheet')] = { save:studio(m), run: async (pg, go, cdp) => {
    const E = f => pg.evaluate(f), st = () => E(() => [document.documentElement.classList.contains('pp-under'), document.body.classList.contains('pq-over'), document.getElementById('pq-root').className, getComputedStyle(document.querySelector('.pq-scrim')).height, getComputedStyle(document.getElementById('pl-mini')).visibility].join(' '));
    await play(pg, 1); await tab(pg, 'home'); if (place) await pg.evaluate(p => document.body.setAttribute('data-sf-queue-place', p), place);
    for (const where of ['home', 'player']){ if (where === 'player') await open(pg); if (where === 'player') await E(() => { const o = window.__ppVizLevels; window.__drew = 0; });
      await E(() => { window.ppOpenQueue(); }); await pg.waitForTimeout(1500); console.log('QL', k, where, await st());
      await pg.addStyleTag({ content:'.pq-eq i,#art-ring,#viz-wrap{animation:none!important}#viz,#viz-spare,#pl-viz,#art-glow-cv{visibility:hidden!important}#viz-wrap *{scale:none!important}#pl-mini-prog,#seek-wrap,.time,#cur-time{visibility:hidden!important}' });
      await pg.waitForTimeout(400); await pg.screenshot({ path: path.join(OUT, 'ql-' + k + where + '-rest.png') });
      await E(() => { document.getElementById('pq-root').classList.remove('pq-rest'); document.body.classList.remove('pq-over'); document.querySelector('.pq-scrim').style.height = ''; }); await pg.waitForTimeout(400); await pg.screenshot({ path: path.join(OUT, 'ql-' + k + where + '-all.png') });
      await E(() => document.querySelector('.pq-close').click()); await pg.waitForTimeout(900); console.log('QL', k, where, 'closed', await st(), 'hidden', await E(() => document.getElementById('pq-root').hidden)); }
    // drag down a little and let go, then resize
    await E(() => window.ppOpenQueue()); await pg.waitForTimeout(1200); const g = await E(() => { const r = document.querySelector('.pq-grab').getBoundingClientRect(); return [r.left + r.width / 2, r.top + 8]; });
    await pg.mouse.move(g[0], g[1]); await pg.mouse.down(); await pg.mouse.move(g[0], g[1] + 40); await pg.waitForTimeout(300); console.log('QL', k, 'dragging', await st()); await pg.mouse.move(g[0], g[1] + 10); await pg.waitForTimeout(300); await pg.mouse.up(); await pg.waitForTimeout(900); console.log('QL', k, 'let go', await st());
    await pg.setViewportSize({ width:891, height:412 }); await pg.waitForTimeout(900); console.log('QL', k, 'sideways', await st()); await pg.setViewportSize({ width:412, height:891 }); await pg.waitForTimeout(900); console.log('QL', k, 'upright', await st());
  } };
  // the moving background in steps against the plain easing, held at the same moments
  S.bgsame = { run: async pg => { await tab(pg, 'home'); await pg.evaluate(BG); await pg.waitForTimeout(500); await pg.addStyleTag({ content:'#pl-home *{transition:none!important}' });
    for (const [c1, c2] of [['#0e0a26', '#3a1b50'], ['#0c0d10', '#3a5f57'], ['#c02040', '#2050c0']]) for (const t of [900, 2100, 3300, 5200, 9700, 12100]){ const r = [];
      for (const e of ['step', 'ease']){ await pg.evaluate(([c1, c2, e, t]) => { const b = document.body; b.style.background = 'linear-gradient(135deg,' + c1 + ',' + c2 + ',' + c1 + ')'; b.style.setProperty('--bg-pan', e === 'step' ? window.__bgPan(c1, c2) : 'ease'); const a = b.getAnimations().find(a => a.animationName === 'ppxp-bg-pan'); a.pause(); a.currentTime = t; }, [c1, c2, e, t]); await pg.waitForTimeout(150); await pg.screenshot({ path: path.join(OUT, 'bg-' + c1.slice(1) + '-' + t + (e === 'step' ? '-rest' : '-all') + '.png') }); r.push(await pg.evaluate(() => getComputedStyle(document.body).backgroundPositionX + ' ' + getComputedStyle(document.body).animationTimingFunction.slice(0, 12))); }
      console.log('BG', c1, t, r.join(' | ')); } } };
  // lines that go dot by dot: where they are against where the song is, and how often they move
  S.lines = { run: async pg => { await play(pg, 1); await tab(pg, 'home'); const put = o => pg.evaluate(o => { const P = window.__PW; P.L().zones.home = [{ id:'w1', type:'nowplaying', w:'full', o:{} }, { id:'w2', type:'focus', w:'full', o:{} }, { id:'w3', type:'focus', w:'full', o:{ look:'bar' } }]; P.refresh(); }, 0); await put(); await pg.waitForTimeout(1200);
    const at = () => pg.evaluate(() => { const m = window.__ppApi.media ? window.__ppApi.media() : document.getElementById('audio'), b = document.querySelector('.pw-np-bar i'); return [+(new DOMMatrix(getComputedStyle(b).transform).a - m.currentTime / m.duration).toFixed(4), +(new DOMMatrix(getComputedStyle(b).transform).a).toFixed(4), getComputedStyle(document.querySelector('.pw-po .ppp-pr')).strokeDashoffset, document.querySelector('.pw-po-bar .pw-lvl-bar i').style.width]; });
    for (let i = 0; i < 6; i++){ console.log('LINE', JSON.stringify(await at())); await pg.waitForTimeout(300); }
    await pg.evaluate(() => document.querySelector('.pw-po [data-ppp="go"]').click()); await pg.waitForTimeout(2500); for (let i = 0; i < 5; i++){ console.log('LINE focus on', JSON.stringify(await at())); await pg.waitForTimeout(300); }
    await pg.evaluate(() => { const s = document.getElementById('seek'); s.value = 150; s.dispatchEvent(new Event('input', { bubbles:true })); s.dispatchEvent(new Event('change', { bubbles:true })); }); for (let i = 0; i < 7; i++){ console.log('LINE seek', JSON.stringify(await at())); await pg.waitForTimeout(200); }
    console.log('SHOT', 'lines', (await pg.screenshot({ type:'jpeg', quality:60, scale:'css' })).toString('base64')); } };
  // a widget that moves by chance, with the same chance in the old and the new app: 600 steps, then a picture
  S.chance = { run: async pg => { await play(pg, 1); await tab(pg, 'home'); await pg.evaluate(() => { const L = window.__ppVizLevels(); window.__ppVizLevels = () => Object.assign({}, L, { pulse:0.3 }); });
    for (const [k, o] of [['nebula', {}], ['nebula', { look:'' , pal:'ember' }], ['nebula', { pal:'aurora', dens:'low' }]]){ const n = k + (o.pal || '');
      await pg.evaluate(([k, o]) => { const P = window.__PW, T = P.T(); let x = 7; window.__mr = window.__mr || Math.random; window.__ra = window.__ra || window.requestAnimationFrame; Math.random = () => (x = (x * 16807) % 2147483647) / 2147483647; P.L().zones.home = [{ id:'w1', type:k, w:'full', o }]; P.refresh(); }, [k, o]); await pg.waitForTimeout(1500);
      await pg.evaluate(() => { const c = document.querySelector('#pl-home .pw-fd canvas, .pw-fd canvas'), el = c.closest('.pw-fd'); window.__f = el._fd; window.__st = el._fd.step; el._fd.step = () => false; }); await pg.waitForTimeout(400);
      await pg.evaluate(k => { const c = document.querySelector('.pw-fd canvas'), P = window.__PW, F = c.closest('.pw-fd')._fd; if (F !== window.__f){ console.log('made again'); window.__f = F; window.__st = F.step; F.step = () => false; } let x = 7; Math.random = () => (x = (x * 16807) % 2147483647) / 2147483647; const f = window.__f; f.dirty = true; if (k !== 'nebula') return; f.g.clearRect(0, 0, 9999, 9999); for (let i = 0; i < 600; i++) window.__st(1 / 60, 1000 + i * 16.67); }, k); await pg.waitForTimeout(300);
      const r = await pg.evaluate(() => { const b = document.querySelector('.pw-fd').getBoundingClientRect(); return { x:b.left, y:b.top, width:b.width, height:b.height }; }); const b = await pg.screenshot({ clip:r }); console.log('SHOT', TAG + '-ch-' + n, b.toString('base64')); await pg.evaluate(() => { Math.random = window.__mr; }); } } };
  // things that move only while a finger does: the cost while doing them over and over
  const during = async (pg, name, go, f) => { let on = true; const loop = (async () => { while (on) await f(); })(); await go(name); on = false; await loop; };
  const fling = async (pg, dy) => { const c = await pg.context().newCDPSession(pg); await c.send('Input.synthesizeScrollGesture', { x:200, y:500, yDistance:dy, speed:2600, gestureSourceType:'touch', preventFling:true }).catch(e => console.log('SCROLL', String(e).slice(0, 90))); await c.detach(); };
  S['v-picture'] = { save:studio('art'), run: async (pg, go) => { await play(pg, 1); await open(pg); await pg.evaluate(b => document.body.style.setProperty('background', b, 'important'), "linear-gradient(rgba(0,0,0,.35),rgba(0,0,0,.35)), url('" + PIC + "') center / cover no-repeat"); await pg.waitForTimeout(2500); console.log('PICTURE', TAG, await pg.evaluate(() => document.body.getAttribute('data-glass'))); await go('v-picture-playing'); } };
  S.bubble = { save:studio('classic'), run: async (pg, go) => { await play(pg, 1); await tab(pg, 'home'); await go('home-only-playing'); await pg.evaluate(() => window.__ppBubble.show()); await pg.waitForTimeout(1200); console.log('BUBBLE', await pg.evaluate(() => document.body.classList.contains('bb-open') + ' ' + document.querySelector('.bb-card').style.getPropertyValue('--bb-pulse'))); await go('bubble-open-playing'); await pg.evaluate(() => { document.body.setAttribute('data-bb-pulse', 'off'); }); await go('bubble-noglow-playing'); } };
  S.scroll = { run: async (pg, go) => { await play(pg, 1); await tab(pg, 'library'); let d = -1; const f = async () => { await fling(pg, 1800 * d); await fling(pg, 1800 * d); d = -d; }; await during(pg, 'library-scrolling-playing', go, f); await pause(pg); await during(pg, 'library-scrolling-paused', go, f); await tab(pg, 'home'); await during(pg, 'home-scrolling-paused', go, f); } };
  S.switch = { run: async (pg, go) => { await play(pg, 1); let k = 0; await during(pg, 'tabs-switching-playing', go, async () => { await pg.evaluate(v => document.querySelector('#pl-tabbar [data-pl-view="' + v + '"]').click(), ['home', 'library', 'playlists', 'settings'][k++ % 4]); await pg.waitForTimeout(600); });
    await during(pg, 'player-opening-closing', go, async () => { await pg.evaluate(() => { if (document.body.hasAttribute('data-pl-player')) document.getElementById('pl-back').click(); else document.getElementById('pl-mini').click(); }); await pg.waitForTimeout(700); }); } };
  for (const m of ['classic', 'deck', 'art', 'big', 'next', 'mine']) S['p-' + m] = { save: studio(m), run: async (pg, go) => { await play(pg, 1); await open(pg); await go('player-' + m + '-playing'); await pause(pg); await go('player-' + m + '-paused'); } };
  const tab = async (pg, v) => { await pg.evaluate(v => document.querySelector('#pl-tabbar [data-pl-view="' + v + '"]').click(), v); await pg.waitForTimeout(1500); };
  const play = async (pg, i) => { await tab(pg, 'library'); await pg.evaluate(i => document.querySelector('#playlist .track[data-drag-idx="' + i + '"] .track-info').click(), i); await pg.waitForTimeout(1500); const ok = await pg.evaluate(() => document.getElementById('play-btn').getAttribute('aria-label') === 'Pause'); if (!ok){ await pg.evaluate(() => document.getElementById('play-btn').click()); await pg.waitForTimeout(800); } };
  const pause = async pg => { await pg.evaluate(() => { const b = document.getElementById('play-btn'); if (b.getAttribute('aria-label') === 'Pause') b.click(); }); await pg.waitForTimeout(2500); };
  const open = async pg => { await pg.evaluate(() => { if (!document.body.hasAttribute('data-pl-player')) document.getElementById('pl-mini').click(); }); await pg.waitForTimeout(2500); };
  const hide = async (pg, on) => { await pg.evaluate(on => { window.__hidden = on; Object.defineProperty(document, 'hidden', { get:() => on, configurable:true }); Object.defineProperty(document, 'visibilityState', { get:() => on ? 'hidden' : 'visible', configurable:true }); document.dispatchEvent(new Event('visibilitychange')); }, on); await pg.waitForTimeout(1500); };
  for (const w of (process.env.STEPS || Object.keys(S).join()).split(',')){
    if (!S[w]){ console.log('FAIL no step', w); continue; }
    const f = await fresh(S[w].save); 
    try { await S[w].run(f.pg, async n => { await measure(n, f.pg, f.cdp); await profile(n, f.pg, f.cdp); await ablate(n, f.pg, f.cdp); }, f.cdp); } catch (e){ console.log('FAIL', w, String(e).slice(0, 500)); }
    console.log('STATE', w, w === 'blank' ? '' : await f.pg.evaluate(() => document.body.className.slice(0, 200) + ' | mode ' + document.body.getAttribute('data-lsa-mode') + ' | playing ' + document.getElementById('play-btn').getAttribute('aria-label')).catch(e => String(e)));
    if (f.errs.length) console.log('ERRORS', JSON.stringify(f.errs.slice(0, 6)));
    await f.ctx.close();
  }
  await br.close(); srv.close();
})().catch(e => { console.error(e); process.exit(1); });
