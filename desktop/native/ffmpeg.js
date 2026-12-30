// FFmpeg: what is in a file, a picture of a video, and playable copies of the formats Chromium cannot play
// (what ExoPlayer and VLC do on the phone).
'use strict';
const { spawn } = require('child_process'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const { ext, pool } = require('./util');

let BIN = 'ffmpeg', DIR = '', canHevc = false, notify = () => {};
const running = new Set();
function setup(o) { BIN = o.bin; DIR = o.dir; notify = o.notify || notify; fs.mkdirSync(DIR, { recursive: true }); setTimeout(trim, 60000).unref(); }
const setHevc = v => { canHevc = !!v; };

function run(args, onLine) {
  return new Promise((ok, no) => {
    const p = spawn(BIN, ['-hide_banner', '-nostdin'].concat(args), { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
    running.add(p); let err = '';
    p.stderr.setEncoding('utf8');
    p.stderr.on('data', s => { err = (err + s).slice(-20000); if (onLine) onLine(s); });
    p.on('error', e => { running.delete(p); no(e); });
    p.on('close', code => { running.delete(p); ok({ code, err }); });
  });
}
const stopAll = () => running.forEach(p => { try { p.kill(); } catch { /* gone */ } });

/** { dur, v: { codec, pix, w, h }, a: { codec, profile } } from what ffmpeg says about a file. */
const probes = new Map();
async function probe(file) {
  const st = await fs.promises.stat(file), key = file + '|' + st.size + '|' + st.mtimeMs;
  if (probes.has(key)) return probes.get(key);
  const { err } = await run(['-i', file]), o = { dur: 0, v: null, a: null };
  const d = /Duration: (\d+):(\d+):([\d.]+)/.exec(err); if (d) o.dur = +d[1] * 3600 + +d[2] * 60 + +d[3];
  for (const l of err.split('\n')) {
    const v = /Stream #.*Video: (\w+)(.*)/.exec(l), a = /Stream #.*Audio: (\w+)(.*)/.exec(l);
    if (v && !o.v && !/attached pic/.test(l)) { const s = /, (\d{2,5})x(\d{2,5})/.exec(v[2]) || []; o.v = { codec: v[1], pix: (/(yuv\w+|gbr\w+|nv12|p010\w*)/.exec(v[2]) || [''])[0], w: +s[1] || 0, h: +s[2] || 0 }; }
    if (a && !o.a) o.a = { codec: a[1] };
  }
  const r = /rotation of (-?\d+)/.exec(err); if (o.v && r && Math.abs(+r[1]) % 180 === 90) [o.v.w, o.v.h] = [o.v.h, o.v.w];
  if (probes.size > 500) probes.clear();
  probes.set(key, o); return o;
}
async function frame(file, dur, out) {
  const r = await run(['-y', '-ss', String(Math.min((dur || 0) * 0.1, 10)), '-i', file, '-frames:v', '1', '-vf', "scale='if(gt(iw,ih),min(1920,iw),-2)':'if(gt(iw,ih),-2,min(1920,ih))'", '-q:v', '3', '-f', 'image2', out]);
  return r.code === 0 && fs.existsSync(out);
}

// ---------- playable copies ----------
const PLAIN = /^(mp3|flac|wav|ogg|oga|opus|weba|aac|jpg|jpeg|png|webp|lrc|srt|vtt|txt)$/;
const A_OK = /^(aac|mp3|opus|vorbis|flac|pcm_(s16le|s24le|u8|f32le|s32le|mulaw|alaw))$/, V_OK = /^(h264|vp8|vp9|av1)$/, BOX = /^(mp4|m4v|mov|m4a|m4b|webm|mkv|mka|3gp)$/;
/** null: plays as it is. Otherwise the ffmpeg arguments and the kind of file they make. */
async function plan(file) {
  const e = ext(file); if (PLAIN.test(e)) return null;
  const p = await probe(file); if (!p.v && !p.a) return null;
  const aOk = !p.a || A_OK.test(p.a.codec);
  if (!p.v) return aOk && BOX.test(e) ? null : { args: ['-map', '0:a:0', '-map_metadata', '-1', '-c:a', 'flac', '-compression_level', '3'].concat(/^(dsd|dst)/.test(p.a.codec) ? ['-ar', '88200', '-sample_fmt', 's32'] : []), ext: 'flac', dur: p.dur };
  const vOk = (V_OK.test(p.v.codec) && !(p.v.codec === 'h264' && /10|422|444/.test(p.v.pix))) || (p.v.codec === 'hevc' && canHevc);
  if (vOk && aOk && BOX.test(e)) return null;
  const a = !p.a ? ['-an'] : aOk && !/^pcm|^vorbis/.test(p.a.codec) ? ['-c:a', 'copy'] : ['-c:a', 'aac', '-b:a', '256k', '-ac', '2'];
  const v = vOk && !/^vp8$/.test(p.v.codec) ? ['-c:v', 'copy'].concat(p.v.codec === 'hevc' ? ['-tag:v', 'hvc1'] : [])
    : ['-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '19', '-pix_fmt', 'yuv420p'];
  return { args: ['-map', '0:v:0', '-map', '0:a:0?', '-sn', '-dn'].concat(v, a, ['-movflags', '+faststart']), ext: 'mp4', dur: p.dur, slow: v.includes('libx264') };
}
const jobs = new Map(), one = pool(2);
/** The file to really play: the file itself, or a copy made (once) in a format Chromium knows. */
async function playable(file) {
  if (PLAIN.test(ext(file))) return file;
  const st = await fs.promises.stat(file), id = crypto.createHash('sha1').update(file + '|' + st.size + '|' + st.mtimeMs).digest('hex');
  if (jobs.has(id)) return jobs.get(id);
  const job = (async () => {
    const pl = await plan(file); if (!pl) return file;
    const out = path.join(DIR, id + '.' + pl.ext), tmp = path.join(DIR, id + '.part.' + pl.ext);
    if (fs.existsSync(out)) { const t = new Date(); fs.promises.utimes(out, t, t).catch(() => {}); return out; }
    const name = path.basename(file); let told = 0;
    return one(async () => {
      const r = await run(['-y', '-i', file].concat(pl.args, [tmp]), s => {
        const m = /time=(\d+):(\d+):([\d.]+)/.exec(s); if (!m || !pl.dur) return;
        const f = Math.min(1, (+m[1] * 3600 + +m[2] * 60 + +m[3]) / pl.dur);
        if (Date.now() - told > 700) { told = Date.now(); notify({ name, f, slow: pl.slow }); }
      });
      notify({ name, f: 1, done: true, bad: r.code !== 0 });
      if (r.code !== 0) { fs.promises.rm(tmp, { force: true }); throw new Error('FFmpeg could not read it: ' + r.err.trim().split('\n').slice(-2).join(' ')); }
      await fs.promises.rename(tmp, out); return out;
    });
  })();
  jobs.set(id, job); job.catch(() => jobs.delete(id)); return job;
}
/** The copies are kept up to 12 GB; the ones played longest ago go first. */
async function trim() {
  try {
    const l = []; for (const n of await fs.promises.readdir(DIR)) { const p = path.join(DIR, n), s = await fs.promises.stat(p); if (/\.part\./.test(n)) { if (Date.now() - s.mtimeMs > 864e5) await fs.promises.rm(p, { force: true }); } else l.push({ p, n: s.size, t: s.mtimeMs }); }
    let sum = l.reduce((a, x) => a + x.n, 0);
    for (const x of l.sort((a, b) => a.t - b.t)) { if (sum < 12e9) break; await fs.promises.rm(x.p, { force: true }); sum -= x.n; }
  } catch (e) { console.warn('trim', e); }
}
module.exports = { setup, setHevc, run, stopAll, probe, frame, plan, playable };
