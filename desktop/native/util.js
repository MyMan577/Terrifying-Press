// Small helpers the native side shares: paths as the page writes them, unique names, the settings file.
'use strict';
const fs = require('fs'), path = require('path'), url = require('url');

const AUDIO = new Set('mp3 m4a m4b aac flac wav ogg oga opus wma aiff aif aifc ape wv tta tak mka ac3 eac3 dts dsf dff amr awb 3ga mid midi mpc caf au spx weba'.split(' '));
const VIDEO = new Set('mp4 m4v mkv webm mov avi wmv asf flv f4v rm rmvb vob mpg mpeg m2v ts m2ts mts tp trp divx xvid ogm ogv dv mxf 3gp 3g2'.split(' '));
const SIDECAR = new Set(['vtt', 'srt', 'ass', 'ssa', 'lrc']);
const MIME = { mp3: 'audio/mpeg', m4a: 'audio/mp4', m4b: 'audio/mp4', aac: 'audio/aac', flac: 'audio/flac', wav: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', weba: 'audio/webm',
  mka: 'audio/x-matroska', wma: 'audio/x-ms-wma', aiff: 'audio/aiff', aif: 'audio/aiff', mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', mkv: 'video/x-matroska', ogv: 'video/ogg',
  avi: 'video/x-msvideo', wmv: 'video/x-ms-wmv', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml', html: 'text/html', js: 'text/javascript', mjs: 'text/javascript',
  css: 'text/css', json: 'application/json', txt: 'text/plain', wasm: 'application/wasm', woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf', otf: 'font/otf', bin: 'application/octet-stream', glb: 'model/gltf-binary', md: 'text/plain' };

const ext = n => { const i = String(n).lastIndexOf('.'); return i < 0 ? '' : String(n).slice(i + 1).toLowerCase(); };
const kindOf = n => { const e = ext(n); return AUDIO.has(e) ? 'audio' : VIDEO.has(e) ? 'video' : null; };
const mimeOf = n => MIME[ext(n)] || (kindOf(n) ? kindOf(n) + '/' + ext(n) : 'application/octet-stream');

/** The file behind what the page calls it: file:///C:/a%20b.mp3, /C:/a b.mp3, C:\a b.mp3 (and \\server\share). Null when it is not a file. */
function toPath(u) {
  u = String(u == null ? '' : u).split('#pp-cue=')[0];
  if (!u || /^(https?|blob|data|content|app):/i.test(u)) return null;
  if (/^file:/i.test(u)) {
    if (/^file:\/\/\/?[A-Za-z]:\\/.test(u)) return u.replace(/^file:\/\/\/?/i, '');
    try { const p = url.fileURLToPath(u.replace(/#/g, '%23').replace(/\?/g, '%3F')); if (fs.existsSync(p)) return p; } catch { /* a raw path behind file:// */ }
    u = u.replace(/^file:\/\//i, '');
  }
  if (process.platform === 'win32') u = u.replace(/^\/+([A-Za-z]:)/, '$1').replace(/\//g, '\\');
  return path.normalize(u);
}
const toUri = p => url.pathToFileURL(p).href;
/** A path the page can put behind file:// (it asks for covers that way): forward slashes, and one in front. */
const pagePath = p => { p = p.replace(/\\/g, '/'); return p[0] === '/' ? p : '/' + p; };

const cleanName = n => String(n || 'file').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/[. ]+$/, '').slice(0, 200) || 'file';
/** "Song.flac", or "Song (1).flac" when that is taken. */
function freeName(dir, name) {
  name = cleanName(name); const e = path.extname(name), b = e ? name.slice(0, -e.length) : name;
  for (let i = 0; ; i++) { const p = path.join(dir, i ? b + ' (' + i + ')' + e : name); if (!fs.existsSync(p)) return p; }
}

/** At most n of these run at a time. */
function pool(n) {
  let on = 0; const wait = [];
  const next = () => { while (on < n && wait.length) { on++; const [fn, ok, no] = wait.shift(); fn().then(ok, no).finally(() => { on--; next(); }); } };
  return fn => new Promise((ok, no) => { wait.push([fn, ok, no]); next(); });
}

class Store {
  constructor(file) { this.file = file; try { this.d = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { this.d = {}; } }
  get(k, d) { return this.d[k] === undefined ? d : this.d[k]; }
  set(k, v) { this.d[k] = v; try { fs.writeFileSync(this.file + '.tmp', JSON.stringify(this.d)); fs.renameSync(this.file + '.tmp', this.file); } catch (e) { console.warn('settings not saved', e); } }
}
module.exports = { AUDIO, VIDEO, SIDECAR, ext, kindOf, mimeOf, toPath, toUri, pagePath, cleanName, freeName, pool, Store };
