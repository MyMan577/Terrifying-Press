// Opens the real app window and uses it: node test/run.js [the packaged program]. Run on Windows by the workflow, and anywhere with a screen.
'use strict';
const { _electron } = require('playwright'), fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process');
const exe = process.argv[2], home = fs.mkdtempSync(path.join(os.tmpdir(), 'pp test é ')), music = path.join(home, 'My Music #1 100%'); fs.mkdirSync(music);
const FF = process.env.PP_FFMPEG || (exe ? path.join(path.dirname(exe), 'resources', process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg') : 'ffmpeg');
const ff = (...a) => execFileSync(FF, ['-v', 'error', '-y', ...a]);
let bad = 0; const ok = (n, v, more) => { if (!v) bad++; console.log((v ? 'ok   ' : 'FAIL ') + n + (more ? '  ' + more : '')); };
(async () => {
  const tone = ['-f', 'lavfi', '-i', 'sine=440:d=20'], pic = ['-f', 'lavfi', '-i', 'testsrc=s=320x180:r=25:d=6'];
  const F = { mp3: 'Söng & Dance #1.mp3', flac: 'b.flac', alac: 'c alac.m4a', wma: 'd.wma', mp4: 'v.mp4', avi: 'old film.avi', mkv: 'e ac3.mkv' }; for (const k in F) F[k] = path.join(music, F[k]);
  ff(...tone, '-metadata', 'title=Tést Song', '-metadata', 'artist=The Tones', '-metadata', 'album=Waves', '-metadata', 'track=3/9', '-metadata', 'genre=Pop', F.mp3); ff(...tone, F.flac); ff(...tone, '-c:a', 'alac', F.alac); ff(...tone, '-c:a', 'wmav2', F.wma);
  ff(...pic, ...tone, '-shortest', '-pix_fmt', 'yuv420p', F.mp4); ff(...pic, ...tone, '-shortest', '-c:v', 'mpeg4', '-c:a', 'mp2', F.avi); ff(...pic, ...tone, '-shortest', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-c:a', 'ac3', F.mkv);
  fs.writeFileSync(path.join(music, 'b.lrc'), '[00:01.00]Hello');
  const app = await _electron.launch({ executablePath: exe || require('electron'), args: (exe ? [] : [path.join(__dirname, '..')]).concat(process.platform === 'linux' ? ['--no-sandbox'] : [], F.mp3), env: { ...process.env, PP_DATA: path.join(home, 'data') }, timeout: 90000 });
  const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(e.message)); w.on('console', m => { if (m.type() === 'error') errs.push(m.text() + ' ' + (m.location().url || '')); });
  await w.waitForFunction(() => window.__ppApi && window.PPNative, null, { timeout: 60000 });
  ok('bridge', await w.evaluate(() => PPNative.desk && PPNative.enabled && Capacitor.isNativePlatform() && !!Capacitor.Plugins.OnnxSeparator));
  await w.waitForFunction(() => __ppApi.tracks().length === 1, null, { timeout: 20000 }).catch(() => {});
  let t = await w.evaluate(() => (__ppApi.tracks()[0] || {})); ok('Open with', t.title === 'Tést Song' && t.artist === 'The Tones' && t.album === 'Waves' && Math.abs(t.duration - 20) < 1, JSON.stringify([t.title, t.artist, t.trackNo, t.duration, t.url]));
  await app.evaluate(({ dialog }, d) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [d] }); }, music);
  await w.evaluate(() => PPNative.lib.pickFolder()); await w.waitForFunction(() => __ppApi.tracks().length >= 7, null, { timeout: 60000 }).catch(() => {});
  ok('pick a folder', await w.evaluate(() => __ppApi.tracks().length) === 7, 'songs: ' + await w.evaluate(() => __ppApi.tracks().map(x => x.fileName).join(', ')));
  for (const k in F) {
    const r = await w.evaluate(async n => {
      const i = __ppApi.tracks().findIndex(x => x.fileName === n), t = __ppApi.tracks()[i]; if (i < 0) return 'not in the library'; __ppApi.play(i, [i]);
      const el = document.getElementById(t.kind === 'video' ? 'video-el' : 'audio'), t0 = Date.now();
      while (Date.now() - t0 < 25000) { await new Promise(r => setTimeout(r, 200)); if (el.currentTime > 0.5 && !el.paused) return 'plays ' + el.duration.toFixed(1) + (t.kind === 'video' ? ' ' + el.videoWidth + 'x' + el.videoHeight : ''); }
      return 'stuck: ' + el.src + ' ' + (el.error && el.error.message);
    }, path.basename(F[k])); ok('plays ' + k, /^plays/.test(r), r);
  }
  const seek = await w.evaluate(async () => { const i = __ppApi.tracks().findIndex(x => x.ext === 'flac'); __ppApi.play(i, [i]); const a = document.getElementById('audio'); await new Promise(r => setTimeout(r, 1200)); a.currentTime = 15; await new Promise(r => setTimeout(r, 900)); return a.currentTime; }); ok('seeks', seek > 15 && seek < 17.5, seek);
  const call = (p, m, d) => w.evaluate(([p, m, d]) => Capacitor.Plugins[p][m](d).then(r => r, e => ({ error: e.message, code: e.code })), [p, m, d]);
  ok('storage', (await call('PPStorage', 'info')).total > 0); ok('web request', true, JSON.stringify(await call('CapacitorHttp', 'request', { url: 'https://api.github.com/zen' })).slice(0, 120));
  const ex = await call('OnnxSeparator', 'exists', { id: 'nothing' }); ok('AI engine answers', ex.ready === false, JSON.stringify(ex));
  const saved = await call('PPBackup', 'saveFile', { uri: t.nativeUri, name: 'pp-test-copy.mp3', extras: [{ end: '.lrc', what: 'lyrics', data: 'aGk=' }] }); ok('Download track', /Press Play/.test(saved.location || ''), JSON.stringify(saved));
  if (saved.name) { const d = path.join(await app.evaluate(({ app }) => app.getPath('downloads')), 'Press Play'); for (const f of [saved.name, saved.name.replace(/mp3$/, 'lrc')]) fs.rmSync(path.join(d, f), { force: true }); }
  if (process.env.PP_AI) {   // a real split with the smallest models (80 MB of downloads)
    const HF = 'https://huggingface.co/Myman577/Splitter/resolve/main/'; await call('OnnxSeparator', 'download', { id: 'sp_vocals', url: HF + 'spleeter-vocals.onnx' }); await call('OnnxSeparator', 'download', { id: 'sp_accomp', url: HF + 'spleeter-accompaniment.onnx' });
    const c = await call('SpleeterSeparator', 'copyInput', { uri: t.nativeUri, name: 'x.mp3' }), s = await call('SpleeterSeparator', 'separate', { input: c.path, sharp: 1 });
    ok('splits a song', s.vocals, JSON.stringify(s)); if (s.vocals) ok('stem loads', await w.evaluate(async p => (await (await fetch(Capacitor.convertFileSrc(p))).arrayBuffer()).byteLength, s.vocals) > 3e6);
  }
  // keys only: Library, Games, open a game, and out again
  const on = () => w.evaluate(() => { const c = __ppKeys.cur(); return c ? c.textContent.trim().replace(/\s+/g, ' ') : ''; });
  const to = async re => { for (let i = 0; i < 150; i++) { if (re.test(await on())) return true; await w.keyboard.press('Tab'); await w.waitForTimeout(30); } return false; };
  for (let i = 0; i < 3; i++) { await w.keyboard.press('Escape'); await w.waitForTimeout(500); }
  await w.evaluate(() => ppExtraSet('games', true));   // a new install starts with Games off (Settings > Features)
  const seen = []; if (await w.$('#pp-gate-ok')) { await to(/^Got it$/); await w.keyboard.press('Enter'); await w.waitForTimeout(400); }
  seen.push(await to(/^Library$/)); await w.keyboard.press('Enter'); await w.waitForTimeout(600); seen.push(await to(/^Games$/)); await w.keyboard.press('Enter'); await w.waitForTimeout(800); seen.push(await to(/Ante Up/)); await w.keyboard.press('Enter'); await w.waitForTimeout(4000);
  const game = () => w.frames().find(f => /anteup/.test(f.url())); seen.push(!!game() && await game().evaluate(() => document.hasFocus() && !!window.__ppKeys));
  await w.keyboard.press('Escape'); await w.waitForTimeout(900); seen.push(!game()); ok('keyboard only', seen.every(Boolean), seen.join(' '));
  // the page an alarm opens on Android is built from some of the app's scripts: one it lacks left it empty, so nothing on it may fail
  const al = await w.evaluate(async () => { localStorage.removeItem('ppErrorLogAlarm'); const f = document.createElement('iframe'); f.src = 'alarm.html'; f.style.cssText = 'position:fixed;inset:0;width:400px;height:800px'; document.body.appendChild(f);
    await new Promise(r => setTimeout(r, 4000)); const t = f.contentDocument.body.innerText; f.remove(); return { t: t.trim().slice(0, 80), e: localStorage.getItem('ppErrorLogAlarm') }; });
  ok('alarm page', /Stop/.test(al.t) && !al.e, JSON.stringify(al).slice(0, 600));
  if (process.env.PP_SHOT) await w.screenshot({ path: process.env.PP_SHOT });
  ok('no errors in the page', !errs.length, errs.slice(0, 6).join(' | '));
  await app.close(); try { fs.rmSync(home, { recursive: true, force: true }); } catch { /* still closing */ }
  console.log(bad ? bad + ' failed' : 'all good'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
