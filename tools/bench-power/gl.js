// Test only: the same picture drawn on a plain canvas and through pp-gl2d.js, compared dot by dot.
const { chromium } = require('playwright-core'), fs = require('fs');
(async () => {
  const br = await chromium.launch({ channel:'chrome', headless:true }), pg = await br.newPage({ viewport:{ width:900, height:900 } }); pg.on('pageerror', e => console.log('FAIL', e)); pg.on('console', m => console.log('page', m.text()));
  await pg.setContent('<body style="background:#0c0d10;margin:0"></body>'); await pg.addScriptTag({ content: fs.readFileSync('src/index/js/pp-gl2d.js', 'utf8') });
  const res = await pg.evaluate(async () => {
    const W = 800, H = 800, out = [];
    const pics = {
      bars: c => { for (let k = 0; k < 64; k++){ const a = k / 64 * Math.PI * 2 + 0.03, v = (k * 7 % 13) / 13, r = 240, l = 5 + v * 120; c.strokeStyle = `rgba(110,231,208,${(0.35 + v * 0.65).toFixed(3)})`; c.lineWidth = 9.3; c.beginPath(); c.moveTo(400 + Math.cos(a) * r, 400 + Math.sin(a) * r); c.lineTo(400 + Math.cos(a) * (r + l), 400 + Math.sin(a) * (r + l)); c.stroke(); } },
      round: c => { c.lineCap = 'round'; for (let k = 0; k < 64; k++){ const a = k / 64 * Math.PI * 2 + 0.03, v = (k * 7 % 13) / 13, r = 240, l = 5 + v * 120; c.strokeStyle = `rgba(110,231,208,${(0.35 + v * 0.65).toFixed(3)})`; c.lineWidth = 7; c.beginPath(); c.moveTo(400 + Math.cos(a) * r, 400 + Math.sin(a) * r); c.lineTo(400 + Math.cos(a) * (r + l), 400 + Math.sin(a) * (r + l)); c.stroke(); } },
      blocks: c => { c.setLineDash([8.2, 3.9]); for (let k = 0; k < 64; k++){ const a = k / 64 * Math.PI * 2 + 0.03, r = 240, l = 12.1 * (1 + k * 7 % 9) - 3.9; c.strokeStyle = 'rgba(110,231,208,.8)'; c.lineWidth = 9.3; c.beginPath(); c.moveTo(400 + Math.cos(a) * r, 400 + Math.sin(a) * r); c.lineTo(400 + Math.cos(a) * (r + l), 400 + Math.sin(a) * (r + l)); c.stroke(); } },
      glow: c => { const st = Math.PI / 32; for (let k = 0; k < 32; k++) for (let s = -1; s <= 1; s += 2){ const o = 300 + (k * 7 % 13) * 8, g = c.createRadialGradient(400, 400, 240, 400, 400, o); g.addColorStop(0, 'rgba(110,231,208,.3)'); g.addColorStop(0.55, 'rgba(110,231,208,.135)'); g.addColorStop(1, 'rgba(110,231,208,0)'); c.fillStyle = g; const m = -Math.PI / 2 + s * (k + 0.5) * st; c.beginPath(); c.arc(400, 400, 240, m - st * 0.95, m + st * 0.95); c.arc(400, 400, o, m + st * 0.95, m - st * 0.95, true); c.closePath(); c.fill(); } },
      rings: c => { [[100, 1], [160, 2.5], [220, 6], [300, 14]].forEach(x => { c.strokeStyle = 'rgba(255,255,255,.6)'; c.lineWidth = x[1]; c.beginPath(); c.arc(400.3, 399.6, x[0], 0, Math.PI * 2); c.stroke(); }); const g = c.createRadialGradient(400, 400, 320, 400, 400, 380); g.addColorStop(0, 'rgba(255,90,90,0)'); g.addColorStop(0.5, 'rgba(255,90,90,.32)'); g.addColorStop(1, 'rgba(255,90,90,0)'); c.fillStyle = g; c.beginPath(); c.arc(400, 400, 380, 0, Math.PI * 2); c.arc(400, 400, 320, 0, Math.PI * 2, true); c.fill(); },
      boxes: c => { c.strokeStyle = 'rgba(110,231,208,.5)'; [[60, 40, 1.2], [30, 24, 5], [120, 0, 3], [200, 90, 8]].forEach(x => { c.lineWidth = x[2]; c.beginPath(); c.roundRect(x[0], x[0], 800 - 2 * x[0], 700 - 2 * x[0], x[1]); c.stroke(); }); },
      shade: c => { const g = c.createLinearGradient(0, 500, 0, 640); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(255,255,255,.42)'); c.fillStyle = g; c.fillRect(50, 500, 600, 150); const h = c.createLinearGradient(0, 100, 0, 200); h.addColorStop(0, 'rgba(110,231,208,0)'); h.addColorStop(1, 'rgba(200,240,230,.8)'); c.fillStyle = h; c.fillRect(100.4, 100, 500, 100); }
    };
    for (const n in pics){
      const px = [];
      for (const gl of [false, true]){
        const cv = document.createElement('canvas'); cv.width = W; cv.height = H; document.body.append(cv); const c = gl ? window.PPGL2D(cv) : cv.getContext('2d'); if (!c) return ['no webgl'];
        c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, W, H); pics[n](c); if (gl) c.flush();
        const t = document.createElement('canvas'); t.width = W; t.height = H; const x = t.getContext('2d'); x.fillStyle = '#0c0d10'; x.fillRect(0, 0, W, H); x.drawImage(cv, 0, 0); px.push(x.getImageData(0, 0, W, H).data);
      }
      let m = 0, s = 0, big = 0; for (let i = 0; i < px[0].length; i++){ const d = Math.abs(px[0][i] - px[1][i]); s += d; if (d > m) m = d; if (d > 24) big++; }
      out.push(n + ' largest ' + m + ' average ' + (s / px[0].length).toFixed(4) + ' over 24: ' + big);
    }
    return out;
  });
  res.forEach(r => console.log('GLCMP', r)); await br.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });
