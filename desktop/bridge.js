/* Runs first in the page of the Windows app: gives it the Capacitor bridge the Android app has, so the same page works the
   same way. The plugins themselves are in desktop/native; the AI ones are the Android app's own Java (desktop/engine).
   Sound and video play in the page (Chromium), so the phone's player is only a stand-in here. */
(function () {
  'use strict';
  var D = window.ppDesk, Plugins = {}, none = function () { return Promise.resolve({}); };
  if (!D) return;
  function listen(name) { return function (event, f) { var off = D.on(name, event, f), h = { remove: function () { off(); return Promise.resolve(); } }; var p = Promise.resolve(h); p.remove = h.remove; return p; }; }
  Object.keys(D.info.plugins).forEach(function (name) {
    var P = Plugins[name] = { addListener: listen(name), removeAllListeners: none };
    D.info.plugins[name].forEach(function (m) {
      P[m] = function (data) { return D.call(name, m, data || {}).then(function (r) { if (r.err == null) return r.ok || {}; var e = new Error(r.err); if (r.code) e.code = r.code; throw e; }); };
    });
  });

  // ---------- the player: the page's own ----------
  var P = Plugins.PPPlayer = { addListener: listen('PPPlayer'), removeAllListeners: none };
  'loadMedia play pause seek setRate setVolume setLoop setNext setNav updateMeta setFx setViz setVideoRect setVideoFilter setMemc setBackdrop mirror stop getState setResume setCatalog setPlaybackPrefs adopt setNativeVideo setQuiet'
    .split(' ').forEach(function (m) { P[m] = none; });
  // Headphones, speakers and the battery, for Setups > Automatic
  var tell = [], batt = null, was = '';
  function outs() {
    var M = navigator.mediaDevices; if (!M || !M.enumerateDevices) return Promise.resolve([]);
    return M.enumerateDevices().then(function (l) {
      return l.filter(function (d) { return d.kind === 'audiooutput' && d.deviceId === 'default' && d.label; }).map(function (d) {
        var n = d.label.replace(/^Default\s*-\s*/i, ''), k = /bluetooth|airpods|buds|\(.*hands-free/i.test(n) ? 'bt' : /usb/i.test(n) ? 'usb' : /hdmi|display|nvidia|tv\b/i.test(n) ? 'tv' : /headphone|headset|earphone/i.test(n) ? 'wire' : '';
        return k ? { type: k, name: n.replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)$/i, '') } : null;
      }).filter(Boolean);
    }, function () { return []; });
  }
  P.phone = function () { return outs().then(function (o) { var r = { outs: o }; if (batt) { r.batt = Math.round(batt.level * 100); r.charging = batt.charging; } return r; }); };
  function changed() { P.phone().then(function (r) { var s = JSON.stringify(r); if (s === was) return; was = s; tell.forEach(function (f) { f(r); }); }); }
  var add = P.addListener; P.addListener = function (ev, f) { if (ev !== 'phone') return add(ev, f); tell.push(f); return Promise.resolve({ remove: none }); };
  if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) navigator.mediaDevices.addEventListener('devicechange', changed);
  if (navigator.getBattery) navigator.getBattery().then(function (b) { batt = b; ['levelchange', 'chargingchange'].forEach(function (e) { b.addEventListener(e, changed); }); changed(); }, function () {});

  // ---------- Bloopy's voice: Windows' own ----------
  var SS = window.speechSynthesis, now = null;
  function cut() { var n = now; now = null; if (n) n(false); }
  if (SS) Plugins.PPSpeech = {
    available: function () { return new Promise(function (r) { var n = 0; (function look() { if (SS.getVoices().length || n++ > 8) r({ ok: SS.getVoices().length > 0 }); else setTimeout(look, 150); })(); }); },
    speak: function (o) {
      return new Promise(function (ok, no) {
        if (!o || !String(o.text || '').trim()) return no(new Error('text is required'));
        cut(); SS.cancel();
        var u = new SpeechSynthesisUtterance(String(o.text)), lang = o.lang || 'en-US', v = SS.getVoices().filter(function (x) { return x.lang.replace('_', '-').slice(0, 2) === lang.slice(0, 2); });
        u.lang = lang; u.rate = Math.max(0.5, Math.min(2, o.rate || 1)); u.pitch = Math.max(0.5, Math.min(2, o.pitch || 1)); if (v.length) u.voice = v.filter(function (x) { return x.lang.replace('_', '-') === lang; })[0] || v[0];
        var end = now = function (done) { if (now === end) now = null; ok({ done: done }); };
        u.onend = function () { end(true); }; u.onerror = function (e) { if (now === end) now = null; if (e.error === 'canceled' || e.error === 'interrupted') ok({ done: false }); else no(new Error('Windows could not read that (' + e.error + ')')); };
        SS.speak(u);
      });
    },
    stop: function () { cut(); SS.cancel(); return Promise.resolve({}); }
  };
  // The quick translator is Google's ML Kit, which only exists for phones. Hy-MT (the better one) runs here as there.
  Plugins.PPTranslate = { translate: function () { return Promise.reject(new Error('The quick translator is only on phones. Pick Hy-MT3 or Hy-MT2 here.')); }, listPacks: function () { return Promise.resolve({ packs: [] }); }, deletePack: none, addListener: listen('PPTranslate') };

  // A file as something the page can load: file:///C:/a.mp3, /C:/a.mp3 and C:\a.mp3 all become app://localhost/_capacitor_file_/C:/a.mp3
  function src(u) {
    u = String(u == null ? '' : u); if (!u || /^(https?|blob|data|app|content):/i.test(u)) return u;
    var cue = u.indexOf('#pp-cue='), tail = cue >= 0 ? u.slice(cue) : ''; if (cue >= 0) u = u.slice(0, cue);
    var share = /^file:\/\/([^/\\]+)\/(?!\/)/.exec(u); if (share && !/^[A-Za-z]:?$/.test(share[1])) u = '//' + share[1] + '/' + u.slice(share[0].length); else u = u.replace(/^file:\/\//i, '');
    if (/^[A-Za-z]:|^\\\\/.test(u) || u.indexOf('\\') >= 0) u = encodeURI(u.replace(/\\/g, '/'));
    if (u[0] !== '/') u = '/' + u;
    return location.origin + '/_capacitor_file_' + u.replace(/#/g, '%23').replace(/\?/g, '%3F') + tail;
  }
  window.Capacitor = { ppDesktop: true, Plugins: Plugins, isNativePlatform: function () { return true; }, getPlatform: function () { return 'android'; }, isPluginAvailable: function (n) { return !!Plugins[n]; }, convertFileSrc: src };

  // ---------- small things around the page ----------
  D.on('desk', 'toast', function (d) { var h = window.PPNative && PPNative.hooks; if (h && h.toast) h.toast(d.m, d.k); });
  D.on('desk', 'log', function (d) { if (window.ppErrorLog && ppErrorLog.add) ppErrorLog.add('closed', d.why, d.more || ''); });
  try { D.call('desk', 'codecs', { hevc: document.createElement('video').canPlayType('video/mp4; codecs="hvc1.1.6.L120.90"') !== '' && window.MediaSource && MediaSource.isTypeSupported('video/mp4; codecs="hvc1.1.6.L120.90"') }); } catch (e) {}
  // Files dropped on the window join the library where they are, as with + Add (a plain page would have to copy them in)
  window.addEventListener('drop', function (e) {
    var l = e.dataTransfer && e.dataTransfer.files; if (!l || !l.length) return;
    var p = [].map.call(l, D.pathOf).filter(Boolean); if (!p.length || p.some(function (x) { return !D.info.media.test(x); })) return;
    e.preventDefault(); e.stopImmediatePropagation(); D.call('desk', 'dropped', { files: p });
  }, true);
})();
