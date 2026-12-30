// The smaller plugins: saving and backups, notifications and alarms, background jobs, storage, web requests, clipboard.
'use strict';
const { app, net, clipboard, shell, Notification, powerSaveBlocker } = require('electron');
const fs = require('fs'), fsp = fs.promises, path = require('path'), zlib = require('zlib'), os = require('os');
const U = require('./util');

module.exports = function ({ win, show, send, store, data, cache, engine }) {
  const DL = () => path.join(app.getPath('downloads'), 'Press Play'), REL = 'Downloads/Press Play';
  const b64 = s => Buffer.from(s || '', 'base64');

  // ---------- PPBackup ----------
  let out = null;   // { fd, tmp, to, n }
  const write = async b => { await out.fd.write(b); out.n += b.length; };
  const abort = async () => { const o = out; out = null; if (o) { await o.fd.close().catch(() => {}); await fsp.rm(o.tmp, { force: true }); } };
  let mm = null; const coverIn = async p => { try { mm = mm || await import('music-metadata'); const c = (await mm.parseFile(p)).common.picture; return c && c[0] ? Buffer.from(c[0].data) : null; } catch { return null; } };
  const PPBackup = {
    async begin(d) { await abort(); await fsp.mkdir(DL(), { recursive: true }); const to = U.freeName(DL(), d.name || 'export'), tmp = to + '.part'; out = { fd: await fsp.open(tmp, 'w'), tmp, to, n: 0 }; return {}; },
    async write(d) { if (!out) throw new Error('No export in progress'); try { await write(b64(d.data)); return {}; } catch (e) { await abort(); throw e; } },
    async copyUri(d) {
      if (!out) throw new Error('No export in progress');
      const p = U.toPath(d.uri); if (!p || !fs.existsSync(p)) throw Object.assign(new Error('Could not open ' + d.uri), { code: 'missing' });
      try { if (d.head) await write(b64(d.head)); let crc = 0, size = 0; for await (const b of fs.createReadStream(p, { highWaterMark: 1 << 20 })) { await write(b); crc = zlib.crc32(b, crc); size += b.length; } return { crc, size }; }
      catch (e) { await abort(); throw Object.assign(e, { code: 'write' }); }
    },
    async end() { if (!out) throw new Error('No export in progress'); const o = out; await o.fd.close(); await fsp.rename(o.tmp, o.to); out = null; return { uri: U.toUri(o.to), location: REL, bytes: o.n }; },
    async abort() { await abort(); return {}; },
    async saveFile(d) {
      const p = U.toPath(d.uri); if (!p) throw new Error('its file could not be opened');
      await fsp.mkdir(DL(), { recursive: true });
      const stem = n => n.replace(/\.[^.]*$/, ''); let name = d.name || path.basename(p) || d.fallback || 'track', to;
      if (d.cue) {
        const cue = Object.assign({}, d.cue); if (cue.cover) cue.ownCover = true;
        else { let c = await coverIn(p); if (!c && cue.art) c = await fsp.readFile(U.toPath(cue.art)).catch(() => null); if (c) cue.cover = c.toString('base64'); }
        const part = path.join(cache, 'cut' + Date.now() + '.part'); await fsp.mkdir(cache, { recursive: true });
        try { const r = await engine.call('DeskCut', 'cut', { path: p, to: part, cue }); to = U.freeName(DL(), stem(d.fallback || 'track') + '.' + r.ext); await fsp.copyFile(part, to); } finally { await fsp.rm(part, { force: true }); }
      } else { to = U.freeName(DL(), name); await fsp.copyFile(p, to); }
      name = path.basename(to); const kept = [], failed = [], own = await coverIn(p);
      for (const x of d.extras || []) try { const b = b64(x.data); if (x.cover && own && b.equals(own)) continue; await fsp.writeFile(U.freeName(DL(), stem(name) + (x.end || '')), b); kept.push(x.what); } catch { failed.push(x.what); }
      return { name, location: REL, bytes: (await fsp.stat(to)).size, kept: kept.map(x => x + '|').join(''), failed: failed.map(x => x + '|').join('') };
    }
  };

  // ---------- PPNotify: reminders, and alarms while the app is open or in the tray ----------
  const live = new Map(); let timers = [], alarmT = [];
  function toast(id, title, text, kind) {
    if (!title || !Notification.isSupported()) return;
    if (live.has(id)) live.get(id).close();
    const n = new Notification({ title, body: text || '', silent: kind === 'quiet', timeoutType: kind === 'alarm' ? 'never' : 'default', urgency: kind === 'alarm' ? 'critical' : 'normal' });
    n.on('click', show); n.on('close', () => { if (live.get(id) === n) live.delete(id); }); live.set(id, n); n.show();
  }
  // setTimeout counts at most 24 days, and does not count while the PC sleeps: looked at again every half hour at least
  function at(list, when, fn) { const go = () => { const left = when - Date.now(); if (left <= 0) fn(); else list.push(setTimeout(go, Math.min(left, 18e5))); }; go(); }
  function plan() {
    timers.forEach(clearTimeout); timers = []; const now = Date.now();
    for (const x of store.get('tips', [])) if (x.at > now) at(timers, x.at, () => { if (Date.now() - x.at < 36e5 && !(win() && win().isFocused())) toast(x.id, x.title, x.text, x.kind); });
  }
  let awake = -1;
  function alarmPlan() {
    alarmT.forEach(clearTimeout); alarmT = []; const now = Date.now(), l = store.get('alarms', []).filter(x => x.at > now);
    // The page rings it (its ringing screen and songs); this brings the window up for it.
    for (const x of l) at(alarmT, x.at, () => { if (Date.now() - x.at > (x.timeout || 6e5)) return; show(true); toast(x.id, x.title, 'Snooze or stop it in Press Play.', 'quiet'); alarmPlan(); });
    const soon = l.some(x => x.at - now < 12 * 36e5);   // an alarm in the next 12 hours: the PC does not fall asleep by itself before it
    if (soon && awake < 0) awake = powerSaveBlocker.start('prevent-app-suspension'); if (!soon && awake >= 0) { powerSaveBlocker.stop(awake); awake = -1; }
    if (l.length) at(alarmT, Math.max(now + 6e4, Math.min(...l.map(x => x.at)) - 12 * 36e5), () => { if (awake < 0) alarmPlan(); });
  }
  const lite = l => (l || []).filter(x => x && x.id && +x.at).map(x => ({ id: String(x.id), at: +x.at, title: x.title || '', text: x.text || '', kind: x.kind || 'tip', timeout: +x.timeout || 0 }));
  const PPNotify = {
    replace(d) { const l = lite(d.items); store.set('tips', l); plan(); return { scheduled: l.length }; },
    show(d) { toast(d.id || 'now', d.title, d.text, d.kind || 'tip'); return {}; },
    alarms(d) { store.set('alarms', lite(d.items)); alarmPlan(); return { exact: true }; },
    dismiss(d) { const n = live.get(d.id); if (n) n.close(); return {}; },
    status: () => ({ enabled: Notification.isSupported() })
  };
  const hasAlarms = () => store.get('alarms', []).some(x => x.at > Date.now());
  plan(); alarmPlan();

  // ---------- PPJobs: progress on the taskbar button, and a note when it is done out of sight ----------
  const jobs = new Map();
  const bar = () => { const w = win(); if (!w || w.isDestroyed()) return; const l = [...jobs.values()]; w.setProgressBar(l.length ? (l[l.length - 1] < 0 ? 2 : l[l.length - 1] / 100) : -1); };
  const PPJobs = {
    start(d) { jobs.set(d.id, d.progress == null ? -1 : d.progress); bar(); return {}; }, update(d) { jobs.set(d.id, d.progress == null ? -1 : d.progress); bar(); return {}; },
    finish(d) { jobs.delete(d.id); bar(); const w = win(); if (w && !w.isFocused()) { toast(d.id, d.title || 'Press Play', d.ok === false ? 'Something went wrong' : 'Done', 'tip'); w.flashFrame(true); } return {}; }
  };

  // ---------- PPStorage ----------
  const closed = (why, more) => { const l = store.get('exits', []); l.unshift({ t: Date.now(), why, more: String(more || '').slice(0, 3000) }); store.set('exits', l.slice(0, 20)); };
  async function size(dir) { let n = 0; for (const d of await fsp.readdir(dir, { withFileTypes: true }).catch(() => [])) { const p = path.join(dir, d.name); n += d.isDirectory() ? await size(p) : (await fsp.stat(p).catch(() => ({ size: 0 }))).size; } return n; }
  const PPStorage = {
    exits: d => ({ list: store.get('exits', []).filter(x => x.t > (d.since || 0)) }),
    phone: () => ({ abi: os.arch(), apk: '' }),
    async info() { const s = await fsp.statfs(data); return { total: s.blocks * s.bsize, free: s.bavail * s.bsize, used: await size(data) }; }
  };

  // ---------- PPGameMode, CapacitorHttp, Filesystem, Share ----------
  const PPGameMode = { enter: () => ({}), exit: () => ({}), cap: () => ({}), clipRead: () => ({ text: clipboard.readText() }), clipWrite(d) { clipboard.writeText(String(d.text || '')); return {}; } };
  async function request(d) {
    if (!/^https?:/i.test(d.url || '')) throw new Error('not a web address');
    const c = new AbortController(), t = setTimeout(() => c.abort(), (d.readTimeout || 30000) + (d.connectTimeout || 0));
    try {
      const h = Object.assign({}, d.headers); let body = d.data; if (body != null && typeof body !== 'string') { body = JSON.stringify(body); if (!Object.keys(h).some(k => /^content-type$/i.test(k))) h['Content-Type'] = 'application/json'; }
      const r = await net.fetch(d.url, { method: d.method || 'GET', headers: h, body: /^(GET|HEAD)$/i.test(d.method || 'GET') ? undefined : body, signal: c.signal, credentials: 'omit' });
      const txt = await r.text(); let val = txt; if (d.responseType === 'json' || /\bjson\b/.test(r.headers.get('content-type') || '')) try { val = JSON.parse(txt); } catch { /* as text */ }
      return { status: r.status, url: r.url || d.url, headers: Object.fromEntries(r.headers), data: val };
    } finally { clearTimeout(t); }
  }
  const CapacitorHttp = { request, get: d => request(Object.assign({}, d, { method: 'GET' })), post: d => request(Object.assign({}, d, { method: 'POST' })) };
  const inCache = p => { const f = path.resolve(cache, String(p || '')); if (!f.startsWith(path.resolve(cache) + path.sep)) throw new Error('not a cache file'); return f; };
  const put = how => async d => { const f = inCache(d.path); await fsp.mkdir(path.dirname(f), { recursive: true }); await fsp[how](f, d.encoding ? String(d.data) : b64(d.data)); return { uri: U.toUri(f) }; };
  const Filesystem = { writeFile: put('writeFile'), appendFile: put('appendFile'), getUri: d => ({ uri: U.toUri(inCache(d.path)) }) };
  // Windows has no share sheet for a plain program: text is copied, a file is shown in its folder
  const Share = { share(d) { const p = U.toPath(d.url); if (p && fs.existsSync(p)) { shell.showItemInFolder(p); return {}; } clipboard.writeText([d.text, d.url].filter(Boolean).join('\n')); send('desk', 'toast', { m: 'Copied. Paste it wherever you like.' }); return {}; } };
  return { plugins: { PPBackup, PPNotify, PPJobs, PPStorage, PPGameMode, CapacitorHttp, Filesystem, Share }, hasAlarms, closed, replan: () => { plan(); alarmPlan(); } };
};
