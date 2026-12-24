const fs = require('fs'), D = process.argv[2], rd = f => JSON.parse(fs.readFileSync(D + '/' + f));
let a = rd('old-shapes.json'), b = rd('new-shapes.json'), same = 0, cut = 0; const diff = [];
for (const k in a){ if (/view-box/.test(a[k])) cut++; if (a[k] === b[k]) same++; else diff.push(k); }
console.log('COMPARE row shapes: same', same, 'of', Object.keys(a).length, '(' + cut + ' with bars cut away)'); diff.slice(0, 5).forEach(k => console.log('COMPARE  ', k, '\nold', a[k], '\nnew', b[k]));
a = rd('old-pics.json'); b = rd('new-pics.json');
for (const k in a){ const x = Buffer.from(a[k][3], 'base64'), y = b[k] && Buffer.from(b[k][3], 'base64'); if (!y || x.length !== y.length){ console.log('COMPARE picture', k.slice(-12), 'size', a[k].slice(0, 3), b[k] && b[k].slice(0, 3)); continue; }
  let m = 0, s = 0; for (let i = 0; i < x.length; i++){ const d = Math.abs(x[i] - y[i]); s += d; if (d > m) m = d; } console.log('COMPARE picture', k.slice(-12), a[k][0] + 'x' + a[k][1], 'sharpened', a[k][2], b[k][2], 'largest difference', m, 'of 255, average', (s / x.length).toFixed(4)); }
