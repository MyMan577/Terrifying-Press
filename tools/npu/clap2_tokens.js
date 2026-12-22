// Checks Sound Search's own tokenizer (src/vocal-separator/21-sound-search.js) against ids from the authors' one.
// Usage: node clap2_tokens.js <r50k_base.tiktoken> <tokens.json from clap2_export.py>
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '../../src/vocal-separator/21-sound-search.js'), 'utf8').split('// TOKENS START')[1].split('// TOKENS END')[0];
const toIds = new Function(src.slice(src.indexOf('\n')) + '\nreturn [readRanks, toIds];')();
const ranks = toIds[0](fs.readFileSync(process.argv[2], 'utf8'));
let bad = 0;
for (const [s, want] of JSON.parse(fs.readFileSync(process.argv[3], 'utf8'))) {
  const got = toIds[1](ranks, s), ok = JSON.stringify(got) === JSON.stringify(want);
  console.log(ok ? 'same ids ' : 'DIFFERENT', JSON.stringify(s), ok ? got.length : [got, want]); if (!ok) bad++;
}
process.exit(bad ? 1 : 0);
