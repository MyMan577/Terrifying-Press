// Locks a folder into www/pp-extra.bin, or opens that file again to change what is in it. The app opens it with src/index/js/pp-extra-file.js.
//
//   node tools/extra.mjs unlock <folder>     writes the files into <folder>, which must be outside this repo
//   node tools/extra.mjs lock <folder>       packs <folder> (its start page is index.html) into www/pp-extra.bin
//
// Both ask for the code. It can also be given as the environment variable EXTRA_CODE.
// Never commit the code or an opened copy: this repo is public, and whatever was once pushed stays in its history.
// Without the code the file can only be replaced or deleted, not read. Old copies in the history keep the code they were locked with.
//
// The file: 16 bytes of salt, 12 of nonce, then AES-256-GCM (its tag at the end) over gzip over JSON { file name: text }.
// The key is PBKDF2-SHA-256 of the code. The salt is kept from one version to the next, so a phone that remembers its key can open the next one.
import { createCipheriv, createDecipheriv, pbkdf2Sync, randomBytes } from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline/promises';

const ROUNDS = 6000000;   // the same number is in pp-extra-file.js
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..'), FILE = join(ROOT, 'www', 'pp-extra.bin');
const [what, folder] = process.argv.slice(2), die = m => { console.error(m); process.exit(1); };
if (!['lock', 'unlock'].includes(what) || !folder) die('usage: node tools/extra.mjs lock|unlock <folder>');
const dir = resolve(folder), rel = relative(ROOT, dir);
if (!rel.startsWith('..')) die('Use a folder outside this repo, so that an opened copy can never be committed.');
let code = process.env.EXTRA_CODE;
if (!code) { const rl = createInterface({ input: process.stdin, output: process.stderr }); code = await rl.question('Code: '); rl.close(); }
const key = salt => pbkdf2Sync(code.trim(), salt, ROUNDS, 32, 'sha256');

function open() {
  const b = readFileSync(FILE), d = createDecipheriv('aes-256-gcm', key(b.subarray(0, 16)), b.subarray(16, 28));
  d.setAuthTag(b.subarray(-16));
  try { return JSON.parse(gunzipSync(Buffer.concat([d.update(b.subarray(28, -16)), d.final()]))); } catch { die('That code does not open the file.'); }
}
if (what === 'unlock') {
  const files = open(); mkdirSync(dir, { recursive: true });
  for (const n in files) { if (!/^[\w.-]+$/.test(n)) die('Odd file name: ' + n); writeFileSync(join(dir, n), files[n]); }
  console.log(`${Object.keys(files).length} files written to ${dir}`);
} else {
  const files = {}; for (const n of readdirSync(dir).sort()) files[n] = readFileSync(join(dir, n), 'utf8');
  if (!files['index.html']) die('There is no index.html in ' + dir);
  const salt = existsSync(FILE) ? readFileSync(FILE).subarray(0, 16) : randomBytes(16), iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key(salt), iv);
  writeFileSync(FILE, Buffer.concat([salt, iv, c.update(gzipSync(JSON.stringify(files), { level: 9 })), c.final(), c.getAuthTag()]));
  console.log(`www/pp-extra.bin written, ${readFileSync(FILE).length} bytes`);
}
