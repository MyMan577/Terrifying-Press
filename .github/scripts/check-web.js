// Safety check run before every APK build: makes sure the app's JavaScript has no syntax errors,
// so a broken change can never be published as a release.
// Checks www/*.js and every inline <script> block in www/index.html and www/alarm.html.
// Usage: python3 tools/assemble.py && node .github/scripts/check-web.js   (assemble.py builds index.html and vocal-separator.js from src/)
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const WWW = path.join(__dirname, '..', '..', 'www');
let failed = 0, checked = 0;

function check(code, file, lineOffset) {
  checked++;
  try {
    new vm.Script(code, { filename: file, lineOffset });
  } catch (e) {
    failed++;
    // e.stack starts with "file:line" for syntax errors, which points straight at the problem
    const where = path.relative(path.join(WWW, '..'), String(e.stack || '').split('\n')[0]);
    console.log(`::error file=www/${path.basename(file)}::Syntax error at ${where}: ${e.message}`);
  }
}

for (const f of fs.readdirSync(WWW).filter(f => f.endsWith('.js'))) {
  check(fs.readFileSync(path.join(WWW, f), 'utf8'), path.join(WWW, f), 0);
}

// index.html (the app) and alarm.html (the page an alarm opens on Android)
for (const page of ['index.html', 'alarm.html']) {
  const html = fs.readFileSync(path.join(WWW, page), 'utf8');
  const re = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html))) {
    const attrs = m[1], code = m[2];
    if (/\bsrc\s*=/i.test(attrs) || !code.trim()) continue;                           // external file
    const type = (/\btype\s*=\s*["']?([^"'\s>]+)/i.exec(attrs) || [])[1];
    if (type && !/^(text|application)\/javascript$/i.test(type)) continue;            // JSON, templates, modules
    const line = html.slice(0, m.index + m[0].indexOf('>') + 1).split('\n').length - 1;
    check(code, path.join(WWW, page), line);
  }
}

// Code stuck at the end of a // comment (a lost line break) still passes the syntax check but never runs,
// which broke background tagging and the live smart mixes for weeks. Flag it as a warning (it does not stop the build).
for (const f of ['vocal-separator.js', 'index.html', 'alarm.html']) {
  const p = path.join(WWW, f);
  if (!fs.existsSync(p)) continue;
  fs.readFileSync(p, 'utf8').split('\n').forEach((ln, i) => {
    if (/;\s*\/\/[^'"`\n]*\b(const|let|var) [A-Za-z_$][\w$]* = [^;]*;\s*$/.test(ln))
      console.log(`::warning file=www/${f},line=${i + 1}::Code after a // comment never runs (missing line break?): ${ln.trim().slice(0, 160)}`);
  });
}

if (failed) {
  console.log(`${failed} of ${checked} scripts have syntax errors. Not building.`);
  process.exit(1);
}
console.log(`All ${checked} scripts are OK.`);
