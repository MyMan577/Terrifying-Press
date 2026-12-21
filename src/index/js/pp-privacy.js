// Privacy & internet: one place that decides what the app may send over the internet.
// Every category has a switch in Settings > Privacy & internet, and "Offline mode" blocks them all at once.
// The app's web requests (fetch) are checked here by host, so a switched-off category is blocked wherever it is used;
// native model downloads, the song lookup and game linking ask ppNet.ok() themselves.
// Your own Wi-Fi servers (shares, local streams) and the app's own files are never blocked.
(function(){
  var get = function(k){ try { return localStorage.getItem(k); } catch(e){ return null; } };
  var set = function(k, v){ try { localStorage.setItem(k, v); } catch(e){} };
  var CATS = {
    songinfo: { key: 'ppNetSongInfo', def: '0', label: 'Song background lookup', hosts: [/(^|\.)wikipedia\.org$/, /^api\.genius\.com$/] },
    lyrics:   { key: 'ppNetLyrics',   def: '1', label: 'Lyrics lookup', hosts: [/^lrclib\.net$/, /^api\.lyrics\.ovh$/, /^api\.textyl\.co$/] },
    update:   { key: 'ppUpdateCheck', def: '1', label: 'Check for updates', hosts: [/^api\.github\.com$/] },
    models:   { key: 'ppNetModels',   def: '1', label: 'AI model and language downloads', hosts: [/(^|\.)huggingface\.co$/, /(^|\.)hf\.co$/, /^essentia\.upf\.edu$/, /^corsproxy\.io$/, /^api\.allorigins\.win$/, /^api\.codetabs\.com$/] },
    songauto: { key: 'ppNetSongAuto', def: '0', label: 'Background song lookup', hosts: [] },
    lyauto:   { key: 'ppvLyAuto',     def: '0', label: 'Background lyrics fetching', hosts: [] },
    play:     { key: 'ppNetPlay',     def: '1', label: 'Playing games together', hosts: [/(^|\.)peerjs\.com$/] },
    // Campaign Table (a game) checks this itself, in its own frame: accounts and shared tables through Firebase, and its Google Docs and Slides sync
    campaign: { key: 'ppNetCampaign', def: '1', label: 'Campaign Table online', hosts: [] }
  };
  var offline = function(){ return get('ppNetOffline') === '1'; };
  var on = function(cat){ var c = CATS[cat]; if (!c) return !offline(); var v = get(c.key); return (v == null ? c.def : v) !== '0'; };
  var ok = function(cat){ return !offline() && (cat === 'net' || on(cat)); };
  var why = function(cat){ return offline() ? 'Offline mode is on (Settings, Privacy & internet).' : (CATS[cat] ? CATS[cat].label : 'This') + ' is switched off in Settings, Privacy & internet.'; };
  // Hosts on your own network, and the app's own origin, are always allowed.
  var local = function(h){ return !h || h === location.hostname || h === 'localhost' || /^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h) || /^169\.254\./.test(h) || /\.local$/.test(h) || /^\[?(::1|f[cd][0-9a-f]{2}:|fe80:)/i.test(h); };
  var catOf = function(h){ for (var k in CATS) if (CATS[k].hosts.some(function(r){ return r.test(h); })) return k; return null; };
  // Throws when the URL is not allowed right now; used by the fetch guard and by anything that bypasses fetch.
  var check = function(url, cat){
    var h = ''; try { var u = new URL(url, location.href); if (!/^(https?|wss?):$/.test(u.protocol)) return; h = u.hostname; } catch(e){ return; }
    if (local(h)) return;
    var c = cat || catOf(h);
    if (offline() || (c && !on(c))) { var e = new Error('Blocked: ' + why(c || 'net')); e.ppBlocked = true; throw e; }
  };
  window.ppNet = { ok: ok, on: on, offline: offline, why: why, check: check, cats: CATS,
    setOn: function(cat, v){ if (cat === 'offline') set('ppNetOffline', v ? '1' : '0'); else if (CATS[cat]) set(CATS[cat].key, v ? '1' : '0');
      try { window.dispatchEvent(new CustomEvent('pp-net-changed', { detail: { cat: cat, on: !!v } })); } catch(e){} } };
  if (window.fetch && !window.fetch.ppGuard) {
    var f0 = window.fetch;
    var g = function(input, init){
      try { check(typeof input === 'string' ? input : (input && input.url) || String(input)); }
      catch(e){ return Promise.reject(Object.assign(new TypeError(e.message), { ppBlocked: true })); }
      return f0.apply(this, arguments);
    };
    g.ppGuard = true; window.fetch = g;
  }
  // ---- Settings > Privacy & internet ----
  var wire = function(){
    var box = document.getElementById('privacy-section'); if (!box) return;
    var rows = box.querySelectorAll('input[data-net]');
    var paint = function(){
      var off = offline();
      rows.forEach(function(x){ var k = x.getAttribute('data-net'); if (k === 'offline') x.checked = off; else { x.checked = on(k); x.disabled = off; } });
      var sub = document.getElementById('privacy-offline-sub'); if (sub) sub.style.opacity = off ? '1' : '';
      var up = document.getElementById('update-check-toggle'); if (up) up.checked = on('update');
    };
    rows.forEach(function(x){ x.addEventListener('change', function(){ window.ppNet.setOn(x.getAttribute('data-net'), x.checked); paint(); }); });
    var up = document.getElementById('update-check-toggle'); if (up) up.addEventListener('change', function(){ setTimeout(paint, 0); });
    var tk = document.getElementById('privacy-genius-token');
    if (tk) { tk.value = get('ppGeniusToken') || ''; tk.addEventListener('change', function(){ set('ppGeniusToken', tk.value.trim()); }); }
    paint(); window.ppNet.paint = paint;
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire); else wire();
})();
