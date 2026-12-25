// Test only: the 3D disc drawn by the old and the new code from the same numbers, compared dot by dot, and timed.
const { chromium } = require('playwright-core'), fs = require('fs'), cp = require('child_process');
const P = 'src/index/js/main/17b-visualizer-beat-stems-modes.js';
const cut = s => { const a = s.indexOf('  const v3 = { gl: null'), b = s.indexOf('  function vizDraw3DBeat'); return s.slice(a, s.indexOf('  let v3TiltOn = true;')) + s.slice(s.indexOf('  function m4persp'), b); };
const wrap = s => `(() => { const vizGl = document.createElement('canvas'), canvas = { width:850, height:850 }, artImg = window.art, VIZ_BANDS = 32, VIZ_BASS = 9, vizLevel = window.lv, vizThump = true, v3TiltOn = false, vizWrap = document.body; let vizIdle = false; const showToast = x => console.log('FAIL', x), v3Tilt = () => {}, vizSyncCanvas = c => { if (c.width !== 850){ c.width = c.height = 850; } }, vizRgba = (c, a) => 'rgba(' + c + ',' + a + ')'; document.body.append(vizGl);\n${s}\n return { v3, draw:vizDraw3D, cv:vizGl }; })()`;
(async () => {
  const br = await chromium.launch({ channel:'chrome', headless:true, args:['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), pg = await br.newPage({ viewport:{ width:900, height:900 } });
  pg.on('pageerror', e => console.log('FAIL', e)); pg.on('console', m => console.log(m.type(), m.text()));
  await pg.setContent('<body style="background:#0c0d10;margin:0"></body>');
  const olds = cut(cp.execSync('git show origin/main:' + P, { maxBuffer:1e8 }).toString()), news = cut(fs.readFileSync(P, 'utf8'));
  const res = await pg.evaluate(async ([o, n]) => {
    const c = document.createElement('canvas'); c.width = c.height = 400; const x = c.getContext('2d'); for (let i = 0; i < 400; i++){ x.fillStyle = `hsl(${i * 37 % 360} 70% 50%)`; x.fillRect((i % 20) * 20, (i / 20 | 0) * 20, 20, 20); }
    window.art = new Image(); art.src = c.toDataURL(); await art.decode(); window.lv = Float32Array.from({ length:32 }, (_, k) => (k * 7 % 13) / 13);
    const A = eval(o), B = eval(n), pal = { acc:[110, 231, 208], bass:[255, 120, 90], voc:[200, 160, 255], drm:[255, 220, 120] }, out = [], shots = [];
    const st = { has:{ bass:1, vocals:1, drums:1 }, bass:0.6, vocals:0.7, drums:0.4 };
    for (const [name, s, w, pulse] of [['quiet', null, [], 0], ['one wave', null, [0.15], 0.6], ['four waves', null, [0.02, 0.2, 0.5, 0.8], 1], ['stems', st, [0.1, 0.4], 0.4]]){
      const px = [];
      for (const Q of [A, B]){ Q.v3.spin = 0.7; Q.v3.sway = 3; Q.v3.lift = 0.03; Q.v3.waves = w.slice(); Q.draw(0, 0.016, pal, pulse, s, true); const t = document.createElement('canvas'); t.width = t.height = 850; const y = t.getContext('2d'); y.fillStyle = '#0c0d10'; y.fillRect(0, 0, 850, 850); y.drawImage(Q.cv, 0, 0); px.push(y.getImageData(0, 0, 850, 850).data); shots.push(t); }
      let m = 0, big = 0, s2 = 0; for (let i = 0; i < px[0].length; i++){ const d = Math.abs(px[0][i] - px[1][i]); if (d > m) m = d; if (d > 6) big++; s2 += d; } out.push('D3CMP ' + name + ' largest ' + m + ' average ' + (s2 / px[0].length).toFixed(4) + ' over 6: ' + big);
    }
    for (const [k, Q] of [['old', A], ['new', B], ['old', A], ['new', B]]){ const g = Q.v3.gl, p = new Uint8Array(4), t = performance.now(); for (let i = 0; i < 40; i++){ Q.v3.waves = [0.1, 0.4]; Q.draw(0, 0.016, pal, 0.5, null, true); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, p); } out.push('D3TIME ' + k + ' ' + ((performance.now() - t) / 40).toFixed(1) + ' ms a picture'); }
    const t = document.createElement('canvas'); t.width = 425 * 8; t.height = 425; const y = t.getContext('2d'); shots.forEach((q, i) => y.drawImage(q, i * 425, 0, 425, 425)); out.push('SHOT disc3d ' + t.toDataURL('image/jpeg', .7).split(',')[1]); return out;
  }, [wrap(olds), wrap(news)]);
  res.forEach(r => console.log(r)); await br.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });
