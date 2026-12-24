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
  const fire = (n, d) => (L[n] || []).forEach(f => f(d)), snap = why => ({ uri:st.uri, playWhenReady:st.playing, playing:st.playing, state:st.uri ? 'ready' : 'idle', posMs:pos(), durMs:st.dur, rate:1, why, vw:1920, vh:1080 });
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
    stop: () => { st.playing = false; st.uri = null; return later({}); }, seek: o => { st.base = o.ms; st.at = performance.now(); say('seeked'); return later({}); }, getState: () => later(snap('ask')), setVideoRect: o => { (window.__rects = window.__rects || []).push(o); return later({}); }, setQuiet: o => { window.__quiet = o.on; return later({}); }, setMemc: o => { window.__memc = o; return later({}); },
    snapshot: o => { window.__snaps = (window.__snaps || 0) + 1; window.__snapW = o.w; const r = (window.__rects || []).slice(-1)[0]; if (!r || !r.visible) return Promise.reject(new Error('no video on screen')); const c = document.createElement('canvas'); c.width = o.w; c.height = Math.round(o.w * r.h / r.w); const g = c.getContext('2d'); g.fillStyle = 'hsl(' + (window.__snaps * 20 % 360) + ' 80% 60%)'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#fff'; g.fillRect(20, 20, 60, 40); return later({ type:'image/jpeg', png:c.toDataURL('image/jpeg', 0.8).split(',')[1], w:c.width, h:c.height }); }, setViz: o => { st.viz = !!o.on; st.wave = o.wave !== false; return later({}); } };
  const c = {};
  window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', convertFileSrc: u => location.origin + '/_cap' + String(u).replace(/^file:\/\//, '').replace(/^content:\/\//, '/'), isPluginAvailable: () => true,
    Plugins: new Proxy({}, { get: (o, k) => typeof k === 'symbol' || k === 'then' ? undefined : (c[k] = c[k] || plug(k, k === 'PPPlayer' ? player : null)) }) };
  window.__ios = 0; const IO0 = window.IntersectionObserver; window.IntersectionObserver = class extends IO0 { constructor(f, o){ super(f, o); window.__ios++; if (o && (o.trackVisibility || o.delay)) console.log('IO', o); } };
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
    if (process.env.NOCHIP) await pg.addInitScript(() => { const o = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function(k){ return /webgl/.test(k) ? null : o.apply(this, arguments); }; });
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
    const parts = Object.assign({ nothing:'' }, JSON.parse(fs.readFileSync(__dirname + '/ablate.json', 'utf8')), { 'nothing again':'' });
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
  const S = {}; Object.assign(S, { blank: { url:'about:blank', run: async (pg, go) => { await pg.goto(URL0 + 'none.html').catch(() => {}); await pg.waitForTimeout(500); await go('blank'); } }, // each: what to save first, then the steps
    home: { run: async (pg, go) => { await go('home-nothing-loaded'); await tab(pg, 'home'); await play(pg, 1); await tab(pg, 'home'); await go('home-playing'); await pause(pg); await go('home-paused'); } },
    tabs: { run: async (pg, go) => { await play(pg, 1); await tab(pg, 'library'); await go('library-playing'); await tab(pg, 'playlists'); await go('playlists-playing'); await tab(pg, 'settings'); await go('settings-playing'); await pause(pg); await go('settings-paused'); await tab(pg, 'library'); await go('library-paused'); } },
    hidden: { run: async (pg, go) => { await play(pg, 1); await tab(pg, 'home'); await hide(pg, true); await go('hidden-playing'); await pause(pg); await go('hidden-paused'); } },
    video: { run: async (pg, go) => { await play(pg, 4); await pg.waitForTimeout(1500); await open(pg); await go('video-playing'); await pause(pg); await go('video-paused'); } }
  });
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
  for (const [m, extra] of [['art', {}], ['next', {}], ['classic', { panel:'glass' }], ['deck', { panel:'glass' }]]) S['glass-' + m] = { save: { ppStudioV1: { aud:Object.assign({ mode:m }, extra) } }, run: async (pg) => {
    await play(pg, 1); await open(pg); await pause(pg); await pg.waitForTimeout(1500); await pg.evaluate(() => { const b = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Got it'); if (b) b.click(); }); await pg.waitForTimeout(1500);
    await pg.addStyleTag({ content:'#viz-wrap *{visibility:hidden!important}' });
    const L = [['default', {}], ['noglow', { 'data-lsa-art-glow':'off' }], ['violet', { bg:'#1b1230' }], ['bright', { bg:'#c02040' }], ['black', { bg:'#000' }], ['gradient', { bg:'linear-gradient(160deg,#2a1140,#0b2a3a)' }], ['beatglow', { bg:'#0c0d10', 'data-lsa-art-glow':'beat' }]]; if (m === 'art') L.push(['tint', { 'data-lsa-art-glow':'soft', 'data-lsa-art-bg':'tint' }], ['solid', { 'data-lsa-art-bg':'solid' }], ['blur', { 'data-lsa-art-bg':'blur' }]);
    for (const [n, at] of L){ const k = path.join(OUT, 'glass-' + m + '-' + n);
      await pg.evaluate(a => { for (const k in a) if (/^data/.test(k)) document.body.setAttribute(k, a[k]); if (a.bg){ document.body.style.setProperty('background', a.bg, 'important'); } }, at); await pg.waitForTimeout(1700);
      const st = await pg.evaluate(() => { const r = document.getElementById('controls-col').getBoundingClientRect(), a = getComputedStyle(document.getElementById('controls-col'), '::after'); return { box:[r.left, r.top, r.right, r.bottom].map(v => Math.round(v * devicePixelRatio)), glass:document.body.getAttribute('data-glass'), c:document.body.style.getPropertyValue('--glass-c'), after:a.content + ' ' + a.display + ' ' + a.backdropFilter, was:[document.documentElement, document.body, document.getElementById('main')].map(e => getComputedStyle(e).backgroundColor).join(' ') }; });
      console.log('GLASS', m, n, JSON.stringify(st)); fs.writeFileSync(k + '.json', JSON.stringify(st.box));
      await pg.screenshot({ path: k + '-now.png' }); await pg.evaluate(() => document.body.removeAttribute('data-glass')); await pg.waitForTimeout(120); await pg.screenshot({ path: k + '-frosted.png' }); await pg.waitForTimeout(1500); await pg.evaluate(() => { document.body.style.setProperty('--x', Math.random()); });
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
  for (const m of ['classic', 'deck', 'art', 'big', 'next', 'mine']) S['p-' + m] = { save: studio(m), run: async (pg, go) => { await play(pg, 1); await open(pg); await go('player-' + m + '-playing'); await pause(pg); await go('player-' + m + '-paused'); } };
  // Pod mode (a layer over the app), over Home and over an open player, in the same states as the others
  const pod = async pg => { await pg.evaluate(() => window.PPPod.enter()); await pg.waitForTimeout(1500); }, key = async (pg, k) => { await pg.evaluate(k => window.PPPod._.key(k), k); await pg.waitForTimeout(700); };
  const at = async (pg, want) => { const id = await pg.evaluate(() => window.PPPod._.stack().slice(-1)[0].id); if (id !== want) console.log('FAIL pod is on', id, 'not', want); };
  S['pod-menu'] = { run: async (pg, go) => { await pod(pg); await at(pg, 'main'); await go('pod-menu-idle'); await play(pg, 1); await key(pg, 't'); await at(pg, 'main'); await go('pod-menu-playing'); } };
  S['pod-now'] = { run: async (pg, go) => { await play(pg, 1); await tab(pg, 'home'); await pod(pg); await at(pg, 'now'); await go('pod-now-playing'); await pause(pg); await go('pod-now-paused'); } };
  S['pod-over'] = { save: studio('art'), run: async (pg, go) => { await play(pg, 1); await open(pg); await pod(pg); await at(pg, 'now'); await go('pod-over-artwork-playing'); await pause(pg); await go('pod-over-artwork-paused'); } };
  S['pod-video'] = { run: async (pg, go) => { await play(pg, 4); await pg.waitForTimeout(1500); await tab(pg, 'home'); await pod(pg); if (await pg.evaluate(() => window.PPPod._.stack().slice(-1)[0].id) !== 'video'){ await key(pg, 'c'); await key(pg, 'c'); } await at(pg, 'video'); await pg.waitForTimeout(3500); await go('pod-video-playing'); await pause(pg); await go('pod-video-paused'); } };
  S['pod-hidden'] = { run: async (pg, go) => { await play(pg, 1); await tab(pg, 'home'); await pod(pg); await hide(pg, true); await go('pod-hidden-playing'); await pause(pg); await go('pod-hidden-paused'); } };
  S['pod-viz'] = { run: async (pg, go) => { await play(pg, 1); await tab(pg, 'home'); await pod(pg); await pg.evaluate(() => { const s = window.PPPod._.stack(); s.push({ id:'viz', sel:0 }); }); await pg.waitForTimeout(1200); await at(pg, 'viz'); await go('pod-viz-playing'); } };

  const ck = (n, ok, x) => console.log('CHECK', TAG, ok ? 'ok  ' : 'FAIL', n, x === undefined ? '' : JSON.stringify(x));
  const shot = async (pg, n) => { const b = await pg.screenshot({ type:'png', scale:'css' }); console.log('SHOT', TAG + '-' + n, (await pg.screenshot({ type:'jpeg', quality:50, scale:'css' })).toString('base64')); return b; };
  // everything is as it was after Pod mode, and nothing under it is drawn meanwhile
  S['pod-back'] = { run: async (pg) => {
    const ev = (f, a) => pg.evaluate(f, a);
    console.log('KIDS', JSON.stringify(await ev(() => [...document.body.children].filter(e => !/SCRIPT|STYLE|TEMPLATE/.test(e.tagName)).map(e => { const c = getComputedStyle(e), r = e.getBoundingClientRect(); return [e.tagName.toLowerCase() + '#' + e.id + '.' + String(e.className).split(' ')[0], c.display, c.visibility, c.position, c.zIndex, Math.round(r.width) + 'x' + Math.round(r.height)].join(' '); }))));
    await play(pg, 1); await pause(pg);
    const sc = () => ev(() => [...document.querySelectorAll('#app, #app *, #pl-home, #pl-home *')].filter(e => e.scrollTop > 0).map(e => (e.id || e.className) + ':' + Math.round(e.scrollTop)));
    for (const v of ['library', 'home', 'settings', 'playlists']){
      await tab(pg, v); await ev(() => [...document.querySelectorAll('#app *, #pl-home, #pl-home *')].forEach(e => { const o = getComputedStyle(e).overflowY; if (/auto|scroll/.test(o) && e.scrollHeight > e.clientHeight + 40 && e.checkVisibility()) e.scrollTop = 333; })); await pg.waitForTimeout(1200);
      const s0 = await sc(), a = await shot(pg, 'back-' + v + '-before'); await pod(pg); await pg.waitForTimeout(700); await ev(() => window.PPPod.leave());
      const t = await ev(() => new Promise(r => { const t0 = performance.now(); requestAnimationFrame(() => requestAnimationFrame(() => r(Math.round(performance.now() - t0)))); })); await pg.waitForTimeout(1500);
      const s1 = await sc(), b = await shot(pg, 'back-' + v + '-after'); ck(v + ' scrolled as before', JSON.stringify(s0) === JSON.stringify(s1), [s0, s1, 'back in ms', t]);
      fs.writeFileSync(path.join(OUT, 'b0.png'), a); fs.writeFileSync(path.join(OUT, 'b1.png'), b);
      ck(v + ' looks as before', a.equals(b), a.length + ' ' + b.length);
    }
    console.log('SIDE', await ev(() => { const e = document.getElementById('sidebar'), c = getComputedStyle(e); return [e.scrollTop, e.scrollHeight, e.clientHeight, c.display, c.contentVisibility, c.visibility, c.height].join(' '); }));
    await tab(pg, 'home'); await open(pg); await play(pg, 1); await open(pg); await pod(pg); await pg.waitForTimeout(800); await ev(() => window.PPPod.leave()); await pg.waitForTimeout(1200);
    const lv = []; for (let i = 0; i < 6; i++){ lv.push(await ev(() => +window.__ppVizLevels().bands.reduce((s, v) => s + v, 0).toFixed(1))); await pg.waitForTimeout(150); } ck('the player\'s visualizer moves again', new Set(lv).size > 3 && Math.max(...lv) > 1, lv); await shot(pg, 'back-player');
  } };
  S['pod-works'] = { run: async (pg) => {
    const ev = (f, a) => pg.evaluate(f, a), lcd = () => ev(() => document.getElementById('pod-lcd').innerText.replace(/\n+/g, ' | '));
    await play(pg, 1); await tab(pg, 'home'); await pod(pg); const seen = []; for (let i = 0; i < 24; i++){ seen.push(await lcd()); await pg.waitForTimeout(125); } ck('the clock goes on', new Set(seen).size >= 3 && new Set(seen).size <= 5, [...new Set(seen)]);
    await key(pg, 'b'); const p0 = await ev(() => document.querySelector('.pod-bar svg path').getAttribute('d')); await pg.waitForTimeout(300); await key(pg, 'b'); const p1 = await ev(() => document.querySelector('.pod-bar svg path').getAttribute('d')); ck('play and pause show', p0 !== p1);
    const n0 = await lcd(); await key(pg, 'r'); await pg.waitForTimeout(400); const n1 = await lcd(); ck('next song shows', n0.slice(0, 60) !== n1.slice(0, 60), [n0, n1]);
    await ev(() => { document.getElementById('play-btn').click(); }); await pg.waitForTimeout(80); const w0 = await ev(() => document.querySelector('.pod-bar svg path').getAttribute('d')); ck('a pause from outside shows at once', w0 === p0); await ev(() => { document.getElementById('play-btn').click(); }); await pg.waitForTimeout(300);
    await ev(() => { const a = window.__ppApi; a.media().currentTime = 100; }); await pg.waitForTimeout(300); ck('a seek from outside shows', /1:4[01]/.test(await lcd()), await lcd());
    // the visualizer on Pod's screen
    await ev(() => window.PPPod._.stack().push({ id:'viz', sel:0 })); await pg.waitForTimeout(1500); const px = () => ev(() => { const c = document.querySelector('#pod-lcd canvas'), t = document.createElement('canvas'); t.width = c.width; t.height = c.height; const g = t.getContext('2d'); g.drawImage(c, 0, 0); const d = g.getImageData(0, 0, t.width, t.height).data; let h = 0, k = {}; for (let i = 0; i < d.length; i += 4){ h = (h * 31 + d[i] * 3 + d[i + 1] * 5 + d[i + 2]) | 0; k[d[i] + ',' + d[i + 1] + ',' + d[i + 2]] = 1; } return [h, Object.keys(k).length, Object.keys(k).slice(0, 5).join(' ')]; });
    const v = []; for (let i = 0; i < 8; i++){ v.push(await px()); await pg.waitForTimeout(150); } ck('Pod visualizer moves', new Set(v.map(x => x[0])).size > 5, v.slice(0, 2)); await shot(pg, 'works-viz');
    await key(pg, 'b'); await pg.waitForTimeout(6000); const r0 = await px(); await pg.waitForTimeout(600); ck('Pod visualizer settles', (await px())[0] === r0[0]); await key(pg, 'b'); await pg.waitForTimeout(700); const q0 = await px(); await pg.waitForTimeout(400); ck('and starts again', (await px())[0] !== q0[0]);
    await key(pg, 't'); await pg.waitForTimeout(200);
  } };
  const quick = async (pg, cdp, n, secs = 2.5) => { const ev = [], on = x => ev.push(...x.value); const h0 = await threads(), m0 = await perf(cdp), t0 = Date.now(); cdp.on('Tracing.dataCollected', on); await cdp.send('Tracing.start', { transferMode:'ReportEvents', traceConfig:{ includedCategories:['devtools.timeline', 'cc'] } }); await pg.waitForTimeout(secs * 1000); const h1 = await threads(), m1 = await perf(cdp), s = (Date.now() - t0) / 1000; const done = new Promise(r => cdp.once('Tracing.tracingComplete', r)); await cdp.send('Tracing.end'); await done; cdp.off('Tracing.dataCollected', on);
    const N = k => +(ev.filter(e => e.name === k).length / s).toFixed(1); console.log('QUICK', n.padEnd(34), 'main frames/s', N('ProxyMain::BeginMainFrame'), 'timers/s', N('TimerFire'), 'page', Math.round((m1.TaskDuration - m0.TaskDuration) / s * 1000), 'chip', Math.round((h1.chip - h0.chip) / s), 'gcpu', Math.round((h1.cpu - h0.cpu) / s)); };
  S['pod-why'] = { run: async (pg, go, cdp) => { await play(pg, 1); await tab(pg, 'home'); await pod(pg); await pause(pg); await pg.waitForTimeout(2000);
    const css = t => pg.evaluate(t => { let s = document.getElementById('__w'); if (!s){ s = document.createElement('style'); s.id = '__w'; document.head.appendChild(s); } s.textContent = t; }, t), V = '{content-visibility:visible!important}';
    const Q = n => quick(pg, cdp, n, 1.5), ev = f => pg.evaluate(f); console.log('OBS still seen under Pod mode', await ev(() => JSON.stringify([...document.querySelectorAll('body > :not(#pp-pod):not(script):not(style), body > :not(#pp-pod) *')].filter(e => e.checkVisibility({ checkOpacity:true, checkVisibilityCSS:true }) && e.getBoundingClientRect().width > 4 && e.getBoundingClientRect().height > 4).map(e => e.tagName + '#' + e.id + '.' + String(e.className && e.className.baseVal !== undefined ? '' : e.className).split(' ')[0]).slice(0, 25)))); await Q('paused'); await key(pg, 'b'); await pg.waitForTimeout(1000); await Q('playing'); await key(pg, 'b'); await pg.waitForTimeout(3000); await Q('paused again');
    const off = 'html.pp-pod body > *' + V; await css(off); await pg.waitForTimeout(400); await Q('  app laid out'); await css(''); await pg.waitForTimeout(400); await Q('  covered');
    await css('#pp-pod{display:none!important}'); await Q('  no pod drawn'); await css('#pod-whl{display:none!important}'); await Q('  no wheel'); await css('#pod-scr{display:none!important}'); await Q('  no screen'); await css('*,*::before,*::after{animation:none!important;transition:none!important}'); await Q('  no animations'); await css('html.pp-pod body > *' + V + 'html.pp-pod body > :is(#app,#pl-home,#pl-tabbar,#pl-mini){display:none!important}'); await Q('  app gone'); await css('');
    console.log('ANIMS', await ev(() => JSON.stringify(document.getAnimations().map(a => [a.playState, a.animationName || a.transitionProperty || 'script', a.effect && a.effect.target && (a.effect.target.id || a.effect.target.className), a.pending]).slice(0, 12))));
    await ev(() => { window.PPPod.leave(); }); await pg.waitForTimeout(1500); await Q('left, on Home');
    console.log('OBS', await pg.evaluate(() => window.__ios)); } };
  S['pod-half'] = { run: async (pg, go, cdp) => { await play(pg, 4); await pod(pg); if (await pg.evaluate(() => window.PPPod._.stack().slice(-1)[0].id) !== 'video'){ await key(pg, 'c'); await key(pg, 'c'); } await at(pg, 'video'); await pg.waitForTimeout(4000);
    const ev = f => pg.evaluate(f);
    await ev(() => { window.__podPoll = 1; window.__podHalf = 0; const P = WebGLRenderingContext.prototype; window.__O = { t:P.texImage2D, d:P.drawArrays, u:P.uniform2f }; window.__n = 0; window.__no = {};
      P.texImage2D = function(){ window.__n++; if (!window.__no.copy) return window.__O.t.apply(this, arguments); }; P.drawArrays = function(){ if (!window.__no.draw) return window.__O.d.apply(this, arguments); }; P.uniform2f = function(l, a, b){ return window.__O.u.call(this, l, window.__no.taps ? 1 : a, window.__no.taps ? 1 : b); }; });
    const Q = async (n, o, half = 0) => { await pg.evaluate(([o, h]) => { window.__no = o; window.__podHalf = h; }, [o, half]); await pg.waitForTimeout(4000); const a = await ev(() => window.__n); await quick(pg, cdp, n, 3); console.log('QUICK    pictures a second', (((await ev(() => window.__n)) - a) / 3.3).toFixed(1)); };
    await Q('all', {}); await Q('no copy, no drawing', { copy:1, draw:1 }); await Q('drawing alone', { copy:1 }); await Q('drawing alone, one spot', { copy:1, taps:1 }); await Q('copy alone', { draw:1 }); await Q('copy alone, half first', { draw:1 }, 1); await Q('all, half first', {}, 1);
    await key(pg, 't'); await pg.waitForTimeout(4000); await quick(pg, cdp, 'menu, video goes on', 3); await ev(() => document.getElementById('play-btn').click()); await pg.waitForTimeout(3000); await quick(pg, cdp, 'menu, video paused', 3); } };
  S['pod-lyrics'] = { run: async (pg, go) => { const ev = f => pg.evaluate(f); await play(pg, 1); await ev(() => { let t = ''; for (let i = 0; i < 90; i++){ const s = 1.35 + i * 1.7; t += '[' + String(Math.floor(s / 60)).padStart(2, '0') + ':' + (s % 60).toFixed(2).padStart(5, '0') + ']Line number ' + i + ' of the song\n'; } window.__ppLyrics.set('t1', t); });
    await tab(pg, 'home'); await pod(pg); await at(pg, 'now'); await pg.waitForTimeout(1000);
    const late = await ev(() => new Promise(r => { const o = []; let was = ''; const t0 = performance.now(); (function f(){ const e = document.querySelector('.pod-sung'), x = e ? e.textContent : ''; if (x !== was){ if (was) o.push(+(window.__ppApi.w.time().t - (1.35 + (+x.match(/\d+/)[0]) * 1.7) + 0.15).toFixed(2)); was = x; } if (performance.now() - t0 < 12000) setTimeout(f, 20); else r(o); })(); }));
    ck('each line shows when it is due (seconds late)', late.length > 5 && Math.max(...late) < 0.2 && Math.min(...late) > -0.05, late); await shot(pg, 'lyrics'); await go('pod-lyrics-playing'); await pause(pg); await go('pod-lyrics-paused'); } };
  // the same paused frame, drawn by the chip and the plain way, in every kind of screen
  S['pod-shades'] = { run: async (pg) => {
    const ev = (f, a) => pg.evaluate(f, a); await play(pg, 4); await pod(pg); if (await ev(() => window.PPPod._.stack().slice(-1)[0].id) !== 'video'){ await key(pg, 'c'); await key(pg, 'c'); } await at(pg, 'video'); await pg.waitForTimeout(1500); await pause(pg); await ev(() => { document.getElementById('video-el').currentTime = 7.5; }); await pg.waitForTimeout(4500);
    const kind = await ev(() => { const c = document.querySelector('#pod-lcd canvas'); return !!c._gl; }); ck(TAG + ' draws with the chip', kind === !process.env.NOCHIP, kind);
    const grab = () => pg.locator('#pod-lcd').screenshot({ scale:'device' });
    for (const [n, o] of [['orig-160', { scr:'Original', px:160 }], ['orig-220', { scr:'Original', px:220 }], ['blue-320', { scr:'Blue', px:320 }], ['green-480', { scr:'Green', px:480 }], ['color-160', { scr:'Full color', px:160 }], ['color-220', { scr:'Full color', px:220 }], ['color-480', { scr:'Full color', px:480 }], ['fill-220', { scr:'Original', px:220, fit:'Fill' }], ['full', { scr:'Original', full:true }]]){
      await ev(o => { Object.assign(window.PPPod._.P, { fit:'Fit', full:false }, o); window.PPPod.look(window.PPPod.look()); }, o); await ev(() => window.PPPod.look(window.PPPod._.P.look)); await pg.waitForTimeout(1200); fs.writeFileSync(path.join(OUT, 'shades-' + (process.env.NOCHIP ? 'plain' : 'chip') + '-' + n + '.png'), await grab()); }
    await ev(() => Object.assign(window.PPPod._.P, { full:false, px:220, fit:'Fit', scr:'' })); await ev(() => window.PPPod.look(window.PPPod.look()));
    if (!process.env.NOCHIP){ await pg.waitForTimeout(500); await ev(() => { const c = document.querySelector('#pod-lcd canvas'); c._gl.getExtension('WEBGL_lose_context').loseContext(); }); await pg.waitForTimeout(1500); ck('a lost chip comes back', await ev(() => { const c = document.querySelector('#pod-lcd canvas'); return !!(c && c._gl && c._any); })); }
    await ev(() => document.getElementById('play-btn').click()); await pg.waitForTimeout(1000); const t = []; for (let i = 0; i < 6; i++){ t.push((await grab()).toString('base64').length); await pg.waitForTimeout(200); } ck('and plays on', new Set(t).size > 3, t);
    const pics = await ev(() => new Promise(r => { const c = document.querySelector('#pod-lcd canvas'), g = c._gl, P = g ? WebGLRenderingContext.prototype : CanvasRenderingContext2D.prototype, k = g ? 'drawArrays' : 'putImageData', o = P[k], h = []; P[k] = function(){ const x = o.apply(this, arguments); if (this.canvas === c){ let n = 0; const d = g ? new Uint8Array(c.width * c.height * 4) : c.getContext('2d').getImageData(0, 0, c.width, c.height).data; if (g) g.readPixels(0, 0, c.width, c.height, g.RGBA, g.UNSIGNED_BYTE, d); for (let i = 0; i < d.length; i += 4) n = (n * 31 + d[i]) | 0; h.push(n); } return x; }; setTimeout(() => { P[k] = o; r([h.length / 4, new Set(h).size / 4]); }, 4000); })); ck('pictures a second, and how many of them are new', pics[1] > pics[0] * 0.8, pics);
    await key(pg, 't'); await key(pg, 't'); await pg.waitForTimeout(500); ck('the chip is let go in the menus', await ev(() => !document.querySelector('#pod-lcd canvas')));
  } };
  // Android's own video player, faked: what the page asks of it
  S['pod-native'] = { save: { ppNativeVideo:'on' }, run: async (pg) => {
    const ev = (f, a) => pg.evaluate(f, a); await play(pg, 4); await pg.waitForTimeout(1500); console.log('NATIVE video active', await ev(() => PPNative.videoActive()), 'rects', await ev(() => JSON.stringify((window.__rects || []).slice(-2))));
    await pod(pg); if (await ev(() => window.PPPod._.stack().slice(-1)[0].id) !== 'video'){ await key(pg, 'c'); await key(pg, 'c'); } await at(pg, 'video'); await pg.waitForTimeout(1500);
    const s0 = await ev(() => window.__snaps || 0); await pg.waitForTimeout(3000); const s1 = await ev(() => window.__snaps || 0); console.log('NATIVE snapshots a second', (s1 - s0) / 3, 'w', await ev(() => window.__snapW), 'rect', await ev(() => JSON.stringify((window.__rects || []).slice(-1))), 'memc', await ev(() => JSON.stringify(window.__memc)), 'quiet', await ev(() => window.__quiet), 'solid', await ev(() => document.querySelectorAll('.pp-hole-anc').length)); await shot(pg, 'native-pod');
    await pause(pg); await pg.waitForTimeout(1500); const s2 = await ev(() => window.__snaps || 0); await pg.waitForTimeout(2000); console.log('NATIVE snapshots a second, paused', ((await ev(() => window.__snaps || 0)) - s2) / 2);
    await key(pg, 't'); await key(pg, 't'); await pg.waitForTimeout(800); console.log('NATIVE in the menus', await ev(() => JSON.stringify((window.__rects || []).slice(-1)))); await ev(() => window.PPPod.leave()); await pg.waitForTimeout(800); console.log('NATIVE left', await ev(() => JSON.stringify((window.__rects || []).slice(-1)))); await open(pg); await pg.waitForTimeout(1000); console.log('NATIVE player open', await ev(() => JSON.stringify((window.__rects || []).slice(-1))), 'quiet', await ev(() => window.__quiet));
  } };
  for (const m of ['classic', 'deck', 'art', 'big', 'next', 'mine']) S['v-' + m] = { save: studio(m), run: async (pg, go) => { await play(pg, 4); await pg.waitForTimeout(1500); await open(pg); await pg.waitForTimeout(4000); await go('video-' + m + '-playing'); await pause(pg); await go('video-' + m + '-paused'); } };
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
