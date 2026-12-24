/* What was worked out about each cover, kept on the device so it is only done once: its sharpened copy ("Sharper artwork
   (AI)") and the bars found round it (pp-thumbs.js). Kept by the picture itself (a fingerprint of its file), not by song
   or address: an edited cover is a new picture and is done again, and one cover on ten songs is done once.
   In a database of its own that no backup carries, because all of it can be made again. A cover not shown for 90 days (a
   removed one never is again) is dropped, and past 100 MB the ones not shown for longest go first.
   Without a database or fingerprints (private windows, very old browsers) it just remembers for as long as the app is open. */
(function(){
  var DAY = 864e5, KEEP = 90 * DAY, MAX_BYTES = 100 * 1048576, MAX_N = 6000;
  var meta = new Map();   // fingerprint -> { k, u: last shown, n: bytes of the sharpened copy, sv: made by, s: 1 has a copy / 0 needs none, bv, b: bars }
  var db = null;
  var ready = new Promise(function(done){
    var r, late = setTimeout(done, 3000);   // a stuck database must not hold up the covers
    try { r = indexedDB.open('ppCoverCache', 1); } catch (e) { done(); return; }
    r.onupgradeneeded = function(){ r.result.createObjectStore('meta', { keyPath: 'k' }); r.result.createObjectStore('pics'); };
    r.onerror = r.onblocked = function(){ done(); };
    r.onsuccess = function(){
      var d = r.result, q;
      try { q = d.transaction('meta').objectStore('meta').getAll(); } catch (e) { done(); return; }
      d.onversionchange = function(){ d.close(); db = null; };
      q.onsuccess = function(){ q.result.forEach(function(m){ if (!meta.has(m.k)) meta.set(m.k, m); }); db = d; clearTimeout(late); done(); setTimeout(tidy, 60000); };
      q.onerror = function(){ done(); };
    };
  });
  function write(m, pic){
    if (!db) return;
    try {
      var tx = db.transaction(['meta', 'pics'], 'readwrite');
      tx.onabort = function(){ if (pic && m.s === 1) delete m.sv; };   // the phone is full: not saved, so not promised either
      if (pic) tx.objectStore('pics').put(pic, m.k);
      tx.objectStore('meta').put(m);
    } catch (e) { db = null; }
  }
  function get(k){ var m = meta.get(k); if (m && Date.now() - m.u > DAY){ m.u = Date.now(); write(m); } return m; }
  function change(k, patch, pic){
    if (!k) return;
    var m = meta.get(k) || { k: k, n: 0 };
    Object.assign(m, patch); m.u = Date.now(); meta.set(k, m); write(m, pic);
  }
  function tidy(){
    if (!db) return;
    var all = Array.from(meta.values()).sort(function(a, b){ return b.u - a.u; }), bytes = 0, now = Date.now(), gone = [];
    all.forEach(function(m, i){ bytes += m.n || 0; if (now - m.u > KEEP || bytes > MAX_BYTES || i >= MAX_N) gone.push(m.k); });
    if (!gone.length) return;
    try {
      var tx = db.transaction(['meta', 'pics'], 'readwrite');
      gone.forEach(function(k){ meta.delete(k); tx.objectStore('meta').delete(k); tx.objectStore('pics').delete(k); });
    } catch (e) { db = null; }
  }
  window.PPCovers = {
    // A picture's address -> { key, file }
    open: async function(src){
      await ready;
      var file = await (await fetch(src)).blob(), key = '';
      if (window.crypto && crypto.subtle){
        var h = new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()));
        for (var i = 0; i < 16; i++) key += (h[i] < 16 ? '0' : '') + h[i].toString(16);
      }
      return { key: key, file: file };
    },
    // bars: undefined = not looked at yet, null = none. ver: how they were found, so a better way looks again.
    bars: function(k, ver){ var m = k && get(k); return m && m.bv === ver ? m.b : undefined; },
    setBars: function(k, ver, b){ change(k, { bv: ver, b: b }); },
    // sharpened copy: undefined = not made yet (or by another model), null = this picture needs none, else its file
    sharp: function(k, ver){
      var m = k && get(k);
      if (!m || m.sv !== ver) return Promise.resolve(undefined);
      if (!m.s) return Promise.resolve(null);
      return new Promise(function(done){
        if (!db) return done(undefined);
        try {
          var q = db.transaction('pics').objectStore('pics').get(k);
          q.onsuccess = function(){ done(q.result || undefined); }; q.onerror = function(){ done(undefined); };
        } catch (e) { done(undefined); }
      });
    },
    setSharp: function(k, ver, file){ change(k, { sv: ver, s: file ? 1 : 0, n: file ? file.size : 0 }, file); },
    stats: function(){ var n = 0, b = 0; meta.forEach(function(m){ if (m.s){ n++; b += m.n; } }); return { pictures: meta.size, copies: n, bytes: b }; },
    tidy: tidy
  };
})();
