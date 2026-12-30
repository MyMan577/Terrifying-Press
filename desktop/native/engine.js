// The AI engine: the Android app's own Java plugins in a Java process of their own (desktop/engine). Started at the first
// call, asked in JSON lines, and started again by itself if it ever goes down.
'use strict';
const { spawn } = require('child_process'), fs = require('fs'), path = require('path'), os = require('os'), readline = require('readline');

module.exports = function ({ java, jars, ffmpeg, data, cache, send, onExit }) {
  let p = null, ready = null, seq = 0, log = ''; const wait = new Map();
  for (const d of [data, cache]) fs.mkdirSync(d, { recursive: true });
  function start() {
    // Half the logical processors is about the number of real cores, which is where these models are fastest
    const threads = Math.max(2, Math.min(12, Math.round(os.cpus().length / 2)));
    const heap = Math.max(1024, Math.min(12288, Math.round(os.totalmem() / 1048576 * 0.5)));
    p = spawn(java, ['-Xmx' + heap + 'm', '-XX:+UseG1GC', '-XX:G1PeriodicGCInterval=30000', '--enable-native-access=ALL-UNNAMED', '-Dfile.encoding=UTF-8', '-Dpp.data=' + data, '-Dpp.cache=' + cache, '-Dpp.ffmpeg=' + ffmpeg, '-Dpp.maxThreads=' + threads,
      '-cp', path.join(jars, '*'), 'com.pressplay.media.Host'], { windowsHide: true, cwd: cache, stdio: ['pipe', 'pipe', 'pipe'] });
    const me = p; log = '';
    try { os.setPriority(p.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* it runs at normal priority then */ }
    p.stderr.setEncoding('utf8').on('data', s => { log = (log + s).slice(-8000); });
    p.stdin.on('error', () => {});
    ready = new Promise((ok, no) => {
      p.on('error', e => { no(e); down(me, e.message); });
      p.on('exit', (c, sig) => { no(new Error('The AI engine closed (' + (sig || c) + ')')); down(me, sig || c); });
      readline.createInterface({ input: p.stdout, crlfDelay: Infinity }).on('line', l => {
        let o; try { o = JSON.parse(l); } catch { return; }
        if (o.ready) return ok();
        if (o.event) return send(o.plugin, o.event, o.data || {});
        const w = wait.get(o.id); if (!w) return; wait.delete(o.id);
        if ('ok' in o) w[0](o.ok); else w[1](Object.assign(new Error(o.error || 'failed'), { code: o.code || undefined }));
      });
    });
    ready.catch(() => {});
    return ready;
  }
  function down(me, why) {
    if (p !== me) return; p = null;
    const tail = log.split('\n').filter(l => !/^\d{4}-\d\d-\d\d .*\[[VIW]:/.test(l)).slice(-12).join('\n').trim(), had = wait.size;
    for (const w of wait.values()) w[1](new Error('The AI engine closed while working' + (/OutOfMemory/.test(log) ? ': this PC ran out of memory for it' : '') + '. Try again.')); wait.clear();
    if (had && onExit) onExit('The AI engine closed (' + why + ')', tail);
  }
  return {
    async call(plugin, method, d) {
      if (!p) start(); await ready;
      return new Promise((ok, no) => { const id = ++seq; wait.set(id, [ok, no]); p.stdin.write(JSON.stringify({ id, plugin, method, data: d || {} }) + '\n'); });
    },
    on: () => !!p,
    stop() { const q = p; p = null; if (q) { try { q.stdin.end(); } catch { /* gone */ } setTimeout(() => { try { q.kill(); } catch { /* gone */ } }, 1500).unref(); } }
  };
};
// What the page may ask of it (it checks which calls exist before the engine runs, so they are named here; test/run.js compares).
module.exports.METHODS = {
  OnnxSeparator: 'blendSong blendStems clearTune deleteFiles download exists keepAlive lastNpuFail listModels llmCancel llmGenerate llmLoad llmUnload lmCancel lmChat lmLoad lmUnload load maskStems parakeetRun parakeetUnload qwenRun qwenUnload remove removeRaw run separate soundHear soundPrepare soundStop thermal trCancel trLoad trRun trUnload unload whisperRun whisperUnload'.split(' '),
  SpleeterSeparator: 'copyInput separate writeInput'.split(' '),
  PPEmbed: 'embed load loadVocab run unload'.split(' ')
};
