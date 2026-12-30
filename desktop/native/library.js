// PPLibrary on the computer: picking, scanning and describing files (LibraryPlugin.kt does this on the phone; same answers).
'use strict';
const { app, dialog, shell, nativeImage } = require('electron');
const fs = require('fs'), fsp = fs.promises, path = require('path'), crypto = require('crypto');
const U = require('./util'), FF = require('./ffmpeg');

module.exports = function ({ win, send, store, data }) {
  const ART = path.join(data, 'art'), MEDIA = path.join(data, 'media'), run = U.pool(4);
  fs.mkdirSync(ART, { recursive: true }); fs.mkdirSync(MEDIA, { recursive: true });
  let mm = null; const tags = async f => { mm = mm || await import('music-metadata'); return mm.parseFile(f, { duration: false }); };
  const roots = () => { const l = []; for (const k of ['music', 'videos', 'downloads']) try { l.push(app.getPath(k)); } catch { /* not set up on this PC */ } return [...new Set(l)].filter(p => fs.existsSync(p)); };
  const folderName = dir => { const h = app.getPath('home'); const r = path.relative(h, dir); return (r && !r.startsWith('..') && !path.isAbsolute(r) ? r : dir).replace(/\\/g, '/').replace(/\/$/, ''); };

  // ---------- covers ----------
  const artFile = uri => path.join(ART, crypto.createHash('sha1').update(uri).digest('hex') + '.jpg');
  const stale = f => { try { return fs.statSync(f).size === 0; } catch { return true; } };
  async function artFor(uri, file, kind, pic, dur, force) {
    const f = artFile(uri);
    if (force || stale(f)) {
      if (kind === 'video') { const t = f + '.tmp.jpg'; if (await FF.frame(file, dur, t).catch(() => false)) await fsp.rename(t, f); }
      else if (pic && pic.data && pic.data.length) {
        let b = Buffer.from(pic.data); const im = nativeImage.createFromBuffer(b), s = im.getSize(), big = Math.max(s.width, s.height);
        if (big > 3000) b = im.resize(s.width >= s.height ? { width: 3000 } : { height: 3000 }).toJPEG(95);
        await fsp.writeFile(f + '.tmp', b); await fsp.rename(f + '.tmp', f);
      }
    }
    return stale(f) ? null : U.pagePath(f);
  }

  // ---------- what a file is ----------
  const num = v => { v = v && typeof v === 'object' ? v.no : v; return Number.isFinite(+v) && v != null ? +v : null; };
  function common(o, c) {
    const s = (k, v) => { v = Array.isArray(v) ? v.join(', ') : v; if (v != null && String(v).trim()) o[k] = String(v).trim(); };
    s('title', c.title); s('artist', c.artist || c.albumartist); s('album', c.album); s('genre', c.genre); s('albumArtist', c.albumartist); s('composer', c.composer);
    for (const [k, v] of [['track', num(c.track)], ['disc', num(c.disk)], ['year', num(c.year)]]) if (v != null) o[k] = v;
  }
  async function describe(file, sidecars) {
    const name = path.basename(file), kind = U.kindOf(name); if (!kind) return null;
    let st; try { st = await fsp.stat(file); } catch { return null; } if (!st.isFile() || !st.size) return null;
    const uri = U.toUri(file), o = { uri, name, mime: U.mimeOf(name), kind, ext: U.ext(name), size: st.size, modified: Math.round(st.mtimeMs), sidecars: (sidecars || []).map(p => ({ uri: U.toUri(p), name: path.basename(p) })), folder: folderName(path.dirname(file)) };
    let pic = null, dur = 0;
    try { const t = await tags(file); common(o, t.common); pic = (t.common.picture || [])[0]; dur = t.format.duration || 0; } catch { /* unreadable tags: it still plays, under its file name */ }
    if (kind === 'video' || !dur) try { const p = await FF.probe(file); if (p.dur) dur = p.dur; if (p.v && kind === 'video') { o.width = p.v.w; o.height = p.v.h; } } catch { /* FFmpeg does not know it either */ }
    if (dur > 0) o.durationSec = dur;
    try { const a = await artFor(uri, file, kind, pic, dur); if (a) o.artPath = a; } catch (e) { console.warn('cover', name, e.message); }
    return o;
  }
  const describeAll = async files => (await Promise.all(files.map(f => run(() => describe(f, sideOf(f)))))).filter(Boolean);
  const sideOf = f => { try { const b = path.basename(f, path.extname(f)).toLowerCase(), d = path.dirname(f); return fs.readdirSync(d).filter(n => U.SIDECAR.has(U.ext(n)) && n.toLowerCase().startsWith(b)).map(n => path.join(d, n)); } catch { return []; } };

  // ---------- scanning ----------
  async function walk(dir, depth, out, known) {
    if (depth > 12 || dir === data) return;
    let l; try { l = await fsp.readdir(dir, { withFileTypes: true }); } catch { return; }
    const side = l.filter(d => d.isFile() && U.SIDECAR.has(U.ext(d.name)));
    for (const d of l.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))) {
      const p = path.join(dir, d.name);
      if (d.isDirectory()) { if (!/^(\$|\.|node_modules$|System Volume)/.test(d.name)) await walk(p, depth + 1, out, known); continue; }
      if (!d.isFile() || !U.kindOf(d.name) || known.has(U.toUri(p))) continue;
      const b = d.name.replace(/\.[^.]*$/, '').toLowerCase();
      out.push({ p, side: side.filter(s => s.name.toLowerCase().startsWith(b)).map(s => path.join(dir, s.name)) });
    }
  }
  async function stream(found, tree) {
    const total = found.length, jobs = found.map(f => run(() => describe(f.p, f.side))); let batch = [], done = 0;
    for (const j of jobs) {
      const o = await j.catch(() => null); done++; if (o) batch.push(o);
      if (batch.length >= 25 || done === total) { if (batch.length) send('PPLibrary', 'scanBatch', { tree, entries: batch }); batch = []; send('PPLibrary', 'scanProgress', { done, total }); }
    }
    return { tree, total };
  }
  const known = d => new Set((d && d.known) || []);
  const scanTree = async (dir, k) => { const f = []; await walk(dir, 0, f, k); return stream(f, U.toUri(dir)); };

  // ---------- opened from outside ("Open with", files dropped on the icon) ----------
  let pending = [], ready = false;
  async function open(files) {
    files = files.filter(f => U.kindOf(f) && fs.existsSync(f)); if (!files.length) return;
    if (ready) send('PPLibrary', 'openUris', { entries: await describeAll(files) }); else pending.push(...files);
  }
  // ---------- new files in the media folders ----------
  let changeT = 0; const watch = () => roots().concat(store.get('folders', [])).forEach(r => { try { fs.watch(r, { recursive: true, persistent: false }, (e, n) => { if (!n || !U.kindOf(n)) return; clearTimeout(changeT); changeT = setTimeout(() => send('PPLibrary', 'mediaChanged', {}), 4000); }).on('error', () => {}); } catch { /* a drive that is not there now */ } });
  setTimeout(watch, 15000).unref();

  const save = async (dir, name) => { await fsp.mkdir(dir, { recursive: true }); return U.freeName(dir, name); };
  const inMedia = p => p && path.resolve(p).toLowerCase().startsWith(path.resolve(MEDIA).toLowerCase() + path.sep);
  const list = d => ((d && d.uris) || []);

  return { open, describe, reload: () => { ready = false; }, plugin: {
    async pickFiles() {
      const r = await dialog.showOpenDialog(win(), { title: 'Add songs and videos', properties: ['openFile', 'multiSelections'], filters: [{ name: 'Music, video and lyrics', extensions: [...U.AUDIO, ...U.VIDEO] }, { name: 'All files', extensions: ['*'] }] });
      return r.canceled ? { entries: [], cancelled: true } : { entries: await describeAll(r.filePaths) };
    },
    async pickFolder() {
      const r = await dialog.showOpenDialog(win(), { title: 'Add a folder', properties: ['openDirectory'] });
      if (r.canceled || !r.filePaths[0]) return { cancelled: true };
      store.set('folders', [...new Set(store.get('folders', []).concat(r.filePaths[0]))]);
      return scanTree(r.filePaths[0], new Set());
    },
    rescan: d => { const p = U.toPath(d.tree); if (!p) throw new Error('tree required'); return scanTree(p, known(d)); },
    listFolders: () => ({ folders: store.get('folders', []).filter(p => fs.existsSync(p)).map(U.toUri) }),
    mediaAccess: () => ({ audio: true, video: true }), requestMediaAccess: () => ({ audio: true, video: true }),
    async scanDevice(d) { const f = []; for (const r of roots()) await walk(r, 0, f, known(d)); return stream(d.video === false ? f.filter(x => U.kindOf(x.p) === 'audio') : f, 'device'); },
    async mediaDetails(d) {
      const items = await Promise.all(list(d).map(u => run(async () => { const p = U.toPath(u); if (!p) return null; const o = { uri: u, folder: folderName(path.dirname(p)) }; try { common(o, (await tags(p)).common); } catch { /* no tags */ } return o; })));
      return { items: items.filter(Boolean) };
    },
    // A drive that is not plugged in is not a deleted file: only a file missing from a folder that is there counts.
    missing: d => ({ missing: list(d).filter(u => { const p = U.toPath(u); return p && !fs.existsSync(p) && fs.existsSync(path.parse(p).root); }) }),
    async refreshArt(d) {
      const items = await Promise.all(((d && d.items) || []).map(x => run(async () => {
        const p = U.toPath(x.uri), f = artFile(x.uri); if (!p) return null; if (!stale(f)) return { uri: x.uri, artPath: U.pagePath(f), changed: false };
        let pic = null, dur = 0; try { if (x.kind === 'video') dur = (await FF.probe(p)).dur; else pic = ((await tags(p)).common.picture || [])[0]; } catch { return null; }
        const a = await artFor(x.uri, p, x.kind || 'audio', pic, dur, true); return { uri: x.uri, artPath: a, changed: !!a };
      }).catch(() => null)));
      return { items: items.filter(Boolean) };
    },
    async getPendingOpen() { ready = true; const f = pending; pending = []; return { entries: await describeAll(f), query: null, action: null }; },
    setWidgetData: () => ({ want: false }), takeWidgetHandoff: () => ({ json: '{}' }),
    async readText(d) { const p = U.toPath(d.uri); if (!p) throw new Error('uri required'); return { text: (await fsp.readFile(p)).subarray(0, d.maxBytes || 4e6).toString('utf8') }; },
    async hashFiles(d) {
      const hashes = {};
      for (const u of list(d)) try { const h = crypto.createHash('sha256'); for await (const b of fs.createReadStream(U.toPath(u), { highWaterMark: 1 << 20 })) h.update(b); hashes[u] = h.digest('hex'); } catch { /* gone, or in use */ }
      return { hashes };
    },
    async saveToDevice(d) {
      const src = U.toPath(d.path); if (!src) throw new Error('path required');
      const [k, label] = d.kind === 'audio' ? ['music', 'Music'] : d.kind === 'video' ? ['videos', 'Videos'] : ['downloads', 'Downloads'];
      const to = await save(path.join(app.getPath(k), 'Press Play'), d.name || 'export');
      await fsp.copyFile(src, to); await fsp.rm(src, { force: true }).catch(() => {});
      return { uri: U.toUri(to), location: label + '/Press Play' };
    },
    async writeChunk(d) {
      const f = path.join(MEDIA, String(d.name || '').replace(/[^\w.-]/g, '_')); if (!d.name) throw new Error('name required');
      await (d.first ? fsp.writeFile : fsp.appendFile)(f, Buffer.from(d.base64 || '', 'base64'));
      return { uri: U.toUri(f), size: (await fsp.stat(f)).size };
    },
    async deleteLocal(d) { const p = U.toPath(d.uri); if (inMedia(p)) await fsp.rm(p, { force: true }); return {}; },
    allFilesAccess: () => ({ granted: true }), requestAllFilesAccess: () => ({ granted: true }),
    async deviceFolders() {
      const f = [], m = new Map(); for (const r of [...new Set(roots().concat(store.get('folders', [])))]) await walk(r, 0, f, new Set());
      for (const x of new Map(f.map(x => [x.p, x])).values()) {
        const dir = path.dirname(x.p), o = m.get(dir) || { path: folderName(dir), name: path.basename(dir), audio: 0, video: 0, added: 0 }; m.set(dir, o);
        o[U.kindOf(x.p)]++; try { o.added = Math.max(o.added, Math.round((await fsp.stat(x.p)).ctimeMs / 1000)); } catch { /* just gone */ }
      }
      return { folders: [...m.values()].sort((a, b) => b.added - a.added), all: true };
    },
    async folderFiles(d) {
      const want = String(d.path || ''), dir = path.resolve(app.getPath('home'), want), files = [];
      for (const n of await fsp.readdir(dir)) { const kind = U.kindOf(n); if (!kind) continue; const p = path.join(dir, n), s = await fsp.stat(p).catch(() => null); if (s && s.isFile()) files.push({ uri: U.toUri(p), name: n, kind, ext: U.ext(n), mime: U.mimeOf(n), size: s.size, added: Math.round(s.ctimeMs / 1000), folder: want }); }
      return { files: files.sort((a, b) => b.added - a.added) };
    },
    // To the Recycle Bin, so a wrong tap can be taken back
    async deleteMedia(d) { let n = 0; for (const u of list(d)) { const p = U.toPath(u); if (p && U.kindOf(p)) try { await shell.trashItem(p); n++; } catch (e) { console.warn('delete', e.message); } } return { deleted: n }; }
  } };
};
