// Press Play for Windows. The page is the Android app's own (www/, built from src/); this file gives it a window, serves its
// files, and answers the native calls the Android app answers in Java and Kotlin (native/, engine/).
'use strict';
const { app, BrowserWindow, protocol, ipcMain, shell, session, Menu, Tray, screen, dialog, nativeImage } = require('electron');
const fs = require('fs'), fsp = fs.promises, path = require('path');

app.setName('Press Play');
if (process.env.PP_DATA) app.setPath('userData', process.env.PP_DATA);          // tests
if (process.platform === 'win32') app.setAppUserModelId('com.pressplay.media');
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true, corsEnabled: true } }]);
app.commandLine.appendSwitch('force_high_performance_gpu');    // laptops with two graphics chips: use the fast one
app.commandLine.appendSwitch('ignore-gpu-blocklist');    // draw on the graphics chip even where Chromium would not
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('disable-features', 'AutoupgradeMixedContent');    // radio and servers at home are often plain http
const ORIGIN = 'app://localhost', DEV = !app.isPackaged, RES = DEV ? __dirname : process.resourcesPath, WIN = process.platform === 'win32';
const WWW = process.env.PP_WWW || (DEV ? path.join(__dirname, '..', 'www') : path.join(RES, 'www'));
const FFMPEG = process.env.PP_FFMPEG || (DEV ? 'ffmpeg' : path.join(RES, WIN ? 'ffmpeg.exe' : 'ffmpeg'));
const JAVA = process.env.PP_JAVA || (DEV ? 'java' : path.join(RES, 'jre', 'bin', WIN ? 'java.exe' : 'java'));
const JARS = process.env.PP_JARS || (DEV ? path.join(__dirname, 'engine', 'build', 'stage') : path.join(RES, 'engine'));

if (!app.requestSingleInstanceLock()) { app.quit(); return; }

const U = require('./native/util'), FF = require('./native/ffmpeg'), makeEngine = require('./native/engine');
let win = null, tray = null, quitting = false, lib, misc, engine, store;
const send = (plugin, event, data) => { if (win && !win.isDestroyed()) win.webContents.send('pp', plugin, event, data); };
const filesIn = argv => argv.slice(1).filter(a => !a.startsWith('-') && U.kindOf(a)).map(a => path.resolve(a));

// ---------- the page's files ----------
function body(file, from, to) {            // a piece of a file, read as it is asked for
  let fd = null, at = from;
  return new ReadableStream({
    async pull(c) {
      try {
        if (!fd) fd = await fsp.open(file, 'r');
        const n = Math.min(1 << 18, to - at + 1); if (n <= 0) { await fd.close(); fd = null; return c.close(); }
        const b = Buffer.allocUnsafe(n), r = await fd.read(b, 0, n, at); if (!r.bytesRead) { await fd.close(); fd = null; return c.close(); }
        at += r.bytesRead; c.enqueue(new Uint8Array(b.buffer, b.byteOffset, r.bytesRead));
      } catch (e) { if (fd) fd.close().catch(() => {}); fd = null; c.error(e); }
    },
    async cancel() { if (fd) await fd.close().catch(() => {}); fd = null; }
  }, { highWaterMark: 1 });
}
async function file(req, f, cache) {
  const st = await fsp.stat(f); if (!st.isFile()) return new Response('', { status: 404 });
  const h = { 'Content-Type': U.mimeOf(f) + (/\.(html|js|css|json|txt|md|svg)$/i.test(f) ? '; charset=utf-8' : ''), 'Accept-Ranges': 'bytes', 'Cache-Control': cache || 'no-cache', 'Last-Modified': st.mtime.toUTCString() };
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') || '');
  if (m && (m[1] || m[2]) && st.size) {
    let a = m[1] ? +m[1] : Math.max(0, st.size - +m[2]), b = m[1] && m[2] ? Math.min(+m[2], st.size - 1) : st.size - 1;
    if (a > b || a >= st.size) return new Response('', { status: 416, headers: { 'Content-Range': 'bytes */' + st.size } });
    return new Response(req.method === 'HEAD' ? null : body(f, a, b), { status: 206, headers: { ...h, 'Content-Range': 'bytes ' + a + '-' + b + '/' + st.size, 'Content-Length': String(b - a + 1) } });
  }
  return new Response(req.method === 'HEAD' || !st.size ? null : body(f, 0, st.size - 1), { status: 200, headers: { ...h, 'Content-Length': String(st.size) } });
}
let page = null;
async function index() {
  const f = path.join(WWW, 'index.html'), t = (await fsp.stat(f)).mtimeMs;
  if (!page || page.t !== t) {
    const s = (await fsp.readFile(f, 'utf8')).replace('<head>', '<head>\n<script src="/_desk/bridge.js"></script>')
      .replace(/\b([Tt])his phone\b/g, '$1his PC').replace(/Scan phone/g, 'Scan this PC').replace(/\bon your phone\b/g, 'on your PC');
    page = { t, s };
  }
  return new Response(page.s, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' } });
}
async function serve(req) {
  try {
    const u = new URL(req.url); if (u.hostname !== 'localhost') return new Response('', { status: 404 });
    if (u.pathname === '/' || u.pathname === '/index.html') return await index();
    if (u.pathname === '/_desk/bridge.js') return await file(req, path.join(__dirname, 'bridge.js'));
    if (u.pathname.startsWith('/_capacitor_file_/')) {
      const raw = u.pathname.slice('/_capacitor_file_'.length); let p = null;
      try { p = U.toPath(decodeURIComponent(raw)); } catch { /* a bare % in the name */ }
      if (!p || !fs.existsSync(p)) p = U.toPath(raw);
      if (!p || !fs.existsSync(p)) return new Response('', { status: 404 });
      return await file(req, U.kindOf(p) ? await FF.playable(p) : p, 'no-cache');
    }
    const f = path.normalize(path.join(WWW, decodeURIComponent(u.pathname))); if (!f.startsWith(path.normalize(WWW) + path.sep)) return new Response('', { status: 403 });
    return await file(req, fs.existsSync(f) && fs.statSync(f).isDirectory() ? path.join(f, 'index.html') : f);
  } catch (e) { if (e.code !== 'ENOENT') console.warn('serve', req.url, e.message); return new Response('', { status: e.code === 'ENOENT' ? 404 : 500 }); }
}

// ---------- the window ----------
function show(front) {
  if (!win || win.isDestroyed()) return makeWindow();
  if (win.isMinimized()) win.restore(); win.show(); if (front === true) { win.setAlwaysOnTop(true); win.setAlwaysOnTop(false); } win.focus();
}
function makeWindow() {
  const b = store.get('window', {}), w = { width: Math.max(400, b.width || 1280), height: Math.max(500, b.height || 820) };
  if (b.x != null && screen.getAllDisplays().some(d => b.x < d.bounds.x + d.bounds.width - 80 && b.x + w.width > d.bounds.x + 80 && b.y >= d.bounds.y - 10 && b.y < d.bounds.y + d.bounds.height - 60)) { w.x = b.x; w.y = b.y; }
  win = new BrowserWindow({ ...w, minWidth: 360, minHeight: 480, show: false, title: 'Press Play', backgroundColor: '#0c0d10', autoHideMenuBar: true, icon: path.join(__dirname, 'build', WIN ? 'icon.ico' : 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false, allowRunningInsecureContent: true, spellcheck: false } });
  if (b.max) win.maximize();
  win.once('ready-to-show', () => win.show()); setTimeout(() => { if (win && !win.isVisible() && !quitting) win.show(); }, 8000);
  const keep = () => { if (win.isDestroyed() || win.isMinimized() || win.isFullScreen()) return; store.set('window', { ...win.getNormalBounds(), max: win.isMaximized() }); };
  let kt = 0; for (const ev of ['resize', 'move']) win.on(ev, () => { clearTimeout(kt); kt = setTimeout(keep, 600); });
  win.on('focus', () => win.flashFrame(false));
  win.on('close', e => {
    clearTimeout(kt); keep(); if (quitting) return;
    if (misc.hasAlarms()) { e.preventDefault(); win.hide(); makeTray(); if (!store.get('trayTold')) { store.set('trayTold', true); tray.displayBalloon && tray.displayBalloon({ title: 'Press Play is still here', content: 'You have an alarm set, so it waits by the clock. Right-click it there to quit.', iconType: 'info' }); } }
  });
  win.on('closed', () => { win = null; });
  const wc = win.webContents;
  wc.setWindowOpenHandler(({ url }) => { if (/^(https?|mailto):/i.test(url)) shell.openExternal(url); return { action: /^blob:app:/.test(url) ? 'allow' : 'deny' }; });
  wc.on('will-navigate', (e, url) => { if (!url.startsWith(ORIGIN + '/')) { e.preventDefault(); if (/^https?:/i.test(url)) shell.openExternal(url); } });
  wc.on('will-prevent-unload', e => e.preventDefault());        // a page asking to stay open does not keep the window from closing
  wc.on('did-start-navigation', e => { if (e.isMainFrame && !e.isSameDocument) lib.reload(); });
  wc.on('render-process-gone', (e, d) => { if (d.reason === 'clean-exit' || quitting) return; misc.closed('The page went down (' + d.reason + ')', 'exit code ' + d.exitCode); setTimeout(() => win && win.reload(), 500); });
  wc.on('before-input-event', (e, k) => {
    if (k.type !== 'keyDown') return; const c = k.control || k.meta, key = k.key.toLowerCase(); let did = true;
    if (key === 'f11') win.setFullScreen(!win.isFullScreen());
    else if (c && !k.shift && !k.alt && key === 'r') wc.reload();
    else if (c && k.shift && key === 'i') wc.toggleDevTools();
    else if (c && !k.alt && (key === '=' || key === '+')) zoom(1); else if (c && !k.alt && key === '-') zoom(-1); else if (c && !k.alt && key === '0') zoom(0);
    else did = false; if (did) e.preventDefault();
  });
  const zoom = d => { const z = d ? Math.max(-3, Math.min(5, wc.getZoomLevel() + d * 0.5)) : 0; wc.setZoomLevel(z); store.set('zoom', z); };
  wc.on('did-finish-load', () => { if (store.get('zoom')) wc.setZoomLevel(store.get('zoom')); });
  win.loadURL(ORIGIN + '/');
}
function makeTray() {
  if (tray) return; tray = new Tray(path.join(__dirname, 'build', WIN ? 'icon.ico' : 'tray.png')); tray.setToolTip('Press Play');
  tray.on('click', show); tray.setContextMenu(Menu.buildFromTemplate([{ label: 'Open Press Play', click: show }, { label: 'Quit (alarms will not ring)', click: () => { quitting = true; app.quit(); } }]));
}

// ---------- updates ----------
let up = null;
const updater = () => { if (!up) { up = require('electron-updater').autoUpdater; up.autoDownload = false; up.autoInstallOnAppQuit = true; up.logger = null; up.on('download-progress', p => { send('desk', 'update', { p: Math.round(p.percent) }); if (win) win.setProgressBar(p.percent / 100); }); up.on('update-downloaded', () => { if (win) win.setProgressBar(-1); }); } return up; };
const desk = {
  codecs(d) { FF.setHevc(d.hevc); return {}; },
  async dropped(d) { const l = await Promise.all((d.files || []).map(String).map(f => lib.describe(f).catch(() => null))); send('PPLibrary', 'openUris', { entries: l.filter(Boolean) }); return {}; },
  async latest() { if (DEV) throw new Error('This copy was not installed, so it does not update.'); const r = await updater().checkForUpdates(); return { version: r && r.updateInfo ? r.updateInfo.version : app.getVersion() }; },
  async update() { await updater().downloadUpdate(); quitting = true; setImmediate(() => updater().quitAndInstall(true, true)); return {}; }
};

app.on('second-instance', (e, argv, cwd) => { show(true); lib.open(filesIn(argv.map((a, i) => i && !a.startsWith('-') ? path.resolve(cwd, a) : a))); });
app.on('before-quit', () => { quitting = true; });
app.on('will-quit', () => { if (engine) engine.stop(); FF.stopAll(); });
app.on('window-all-closed', () => app.quit());

app.whenReady().then(() => {
  const root = app.getPath('userData'), data = path.join(root, 'files'), cache = path.join(root, 'temp');
  fs.mkdirSync(data, { recursive: true }); fs.rmSync(cache, { recursive: true, force: true }); fs.mkdirSync(cache, { recursive: true });
  store = new U.Store(path.join(root, 'desktop.json'));
  FF.setup({ bin: FFMPEG, dir: path.join(root, 'converted'), notify: d => {
    if (win) win.setProgressBar(d.done ? -1 : d.f);
    if (d.done ? d.bad : d.slow || d.f < 0.6) send('desk', 'toast', { m: d.done ? '"' + d.name + '" could not be converted.' : 'Converting "' + d.name + '" so it can play: ' + Math.round(d.f * 100) + '%', k: d.bad ? 'error' : undefined });
  } });
  engine = makeEngine({ java: JAVA, jars: JARS, ffmpeg: FFMPEG, data: path.join(data, 'ai'), cache: path.join(cache, 'ai'), send, onExit: (why, more) => { misc.closed(why, more); send('desk', 'log', { why, more }); } });
  lib = require('./native/library')({ win: () => win, send, store, data });
  misc = require('./native/misc')({ win: () => win, show, send, store, data, cache, engine });
  const plugins = { ...misc.plugins, PPLibrary: lib.plugin }, names = Object.fromEntries(Object.entries(plugins).map(([k, p]) => [k, Object.keys(p)]).concat(Object.entries(makeEngine.METHODS)));
  const ours = e => e.senderFrame && e.senderFrame.url.startsWith(ORIGIN + '/');
  ipcMain.on('pp-info', e => { e.returnValue = { plugins: ours(e) || !e.senderFrame || /^(about:blank)?$/.test(e.senderFrame.url) ? names : {}, version: app.getVersion(), media: new RegExp('\\.(' + [...U.AUDIO, ...U.VIDEO].join('|') + ')$', 'i') }; });
  ipcMain.handle('pp', async (e, plugin, method, d) => {
    if (!ours(e)) return { err: 'not allowed' };
    try {
      if (makeEngine.METHODS[plugin]) { if (!makeEngine.METHODS[plugin].includes(method)) return { err: 'not implemented', code: 'UNIMPLEMENTED' }; return { ok: await engine.call(plugin, method, d) }; }
      const p = plugin === 'desk' ? desk : plugins[plugin]; if (!p || !Object.hasOwn(p, method)) return { err: 'not implemented', code: 'UNIMPLEMENTED' };
      return { ok: await p[method](d || {}) };
    } catch (x) { return { err: (x && x.message) || String(x), code: x && typeof x.code === 'string' ? x.code : undefined }; }
  });

  const ses = session.defaultSession;
  protocol.handle('app', serve);
  const own = u => String(u || '').replace(/^blob:/, '').startsWith(ORIGIN);    // a game opened from a blob is the app's own page too
  ses.setPermissionRequestHandler((wc, perm, ok, d) => ok(own(d.requestingUrl) && perm !== 'openExternal'));
  ses.setPermissionCheckHandler((wc, perm, origin) => own(origin));
  // To the outside the page is https://localhost, as in the Android app, so servers answer it the same way
  const net = { urls: ['http://*/*', 'https://*/*'] };
  ses.webRequest.onBeforeSendHeaders(net, (d, ok) => { const h = d.requestHeaders; for (const k in h) if (/^origin$/i.test(k) && own(h[k])) h[k] = 'https://localhost'; ok({ requestHeaders: h }); });
  ses.webRequest.onHeadersReceived(net, (d, ok) => { const h = d.responseHeaders || {}; for (const k in h) if (/^access-control-allow-origin$/i.test(k) && /^https:\/\/localhost\/?$/.test(h[k][0])) h[k] = [ORIGIN]; ok({ responseHeaders: h }); });
  ses.on('will-download', (e, it) => {
    const dir = path.join(app.getPath('downloads'), 'Press Play'); fs.mkdirSync(dir, { recursive: true }); it.setSavePath(U.freeName(dir, it.getFilename()));
    it.once('done', (x, s) => send('desk', 'toast', { m: s === 'completed' ? 'Saved to Downloads/Press Play' : 'The download did not finish.', k: s === 'completed' ? undefined : 'error' }));
  });
  require('electron').powerMonitor.on('resume', () => misc.replan());
  Menu.setApplicationMenu(null);
  lib.open(filesIn(process.argv));
  makeWindow();
});
