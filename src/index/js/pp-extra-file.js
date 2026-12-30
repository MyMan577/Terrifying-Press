  // A locked file (www/pp-extra.bin, made by tools/extra.mjs). Holding the version text in Settings > Updates for five seconds asks for
  // its code; the right one puts what is inside on the Games screen of this phone, as the file's own app.json says ({ name, bg, icon }).
  // Holding the text again takes it away. The phone keeps the key it worked out (not the code, and not in a form that can be read
  // back) and that name and picture, in its own database, so none of it is in a backup.
  (function(){
    var FILE = 'pp-extra.bin', ROUNDS = 6000000, DB = 'ppExtraFile', busy = false;
    var el = document.getElementById('update-status'); if (el) el.setAttribute('data-ring', '');   // the keyboard can hold it too
    if (!el || !window.crypto || !crypto.subtle || !window.DecompressionStream || !window.ppOpenPage) return;

    function store(fn, mode){
      return new Promise(function(ok, no){
        var q = indexedDB.open(DB, 1);
        q.onupgradeneeded = function(){ q.result.createObjectStore('k'); };
        q.onerror = function(){ no(q.error); };
        q.onsuccess = function(){
          var d = q.result, t = d.transaction('k', mode), r = fn(t.objectStore('k'));
          t.oncomplete = function(){ d.close(); ok(r && r.result); };
          t.onerror = t.onabort = function(){ d.close(); no(t.error); };
        };
      });
    }
    function saved(){ return store(function(s){ return s.get('key'); }, 'readonly').catch(function(){ return null; }); }
    function keep(k, files){ return store(function(s){ s.put(k, 'key'); s.put(JSON.parse(files['app.json']), 'card'); }, 'readwrite').catch(function(e){ if (window.ppCaught) ppCaught(e); }); }

    async function data(){
      var r = await fetch(FILE, { cache: 'no-store' });
      if (!r.ok) throw new Error('missing');
      return new Uint8Array(await r.arrayBuffer());
    }
    async function keyOf(code, b){
      var raw = await crypto.subtle.importKey('raw', new TextEncoder().encode(code), 'PBKDF2', false, ['deriveKey']);
      return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: b.slice(0, 16), iterations: ROUNDS }, raw, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    }
    // null when the key is not the right one
    async function unlock(key, b){
      var z = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(16, 28) }, key, b.slice(28)).then(function(v){ return v; }, function(){ return null; });
      if (!z) return null;
      return new Response(new Blob([z]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
    }
    function run(files){
      var page = files['index.html']
        .replace(/<link rel="stylesheet" href="([\w.-]+)">/g, function(m, n){ return n in files ? '<style>' + files[n] + '</style>' : m; })
        .replace(/<script src="([\w.-]+)"><\/script>/g, function(m, n){ return n in files ? '<script>' + files[n].replace(/<\/script/gi, '<\\/script') + '</' + 'script>' : m; });
      var url = URL.createObjectURL(new Blob([page], { type: 'text/html' }));
      window.ppOpenPage(url);
      setTimeout(function(){ URL.revokeObjectURL(url); }, 60000);
    }

    // its place on the Games screen
    function card(o){
      var g = window.__ppGames && window.__ppGames.grid.querySelector('.ppg-grid'), old = document.getElementById('ppg-extra'); if (old) old.remove();
      if (!g || !o) return;
      var c = document.createElement('button'), art = document.createElement('div'), im = document.createElement('img'), n = document.createElement('div');
      c.type = 'button'; c.id = 'ppg-extra'; c.className = 'ppg-card'; art.className = 'ppg-art'; art.style.background = o.bg; im.src = o.icon; im.alt = ''; n.className = 'ppg-name'; n.textContent = o.name;
      art.appendChild(im); c.appendChild(art); c.appendChild(n); c.addEventListener('click', open); g.prepend(c);
    }
    function lock(){ card(null); return store(function(s){ s.clear(); }, 'readwrite').catch(function(e){ if (window.ppCaught) ppCaught(e); }); }

    function ask(b, on){
      var box = document.createElement('div');
      box.id = 'pp-extra-ask'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'Code');
      box.innerHTML = '<form><input type="password" autocomplete="off" aria-label="Code" placeholder="Code"><div class="msg" aria-live="polite"></div><div class="row"><button type="button">Cancel</button><button type="submit">Open</button></div></form>';
      if (on) box.innerHTML = '<form><div class="msg">It is on the Games screen.</div><div class="row"><button type="button">Cancel</button><button type="submit">Lock again</button></div></form>';
      var form = box.firstChild, input = form.querySelector('input'), msg = form.querySelector('.msg'), go = form.querySelector('[type=submit]');
      function shut(){ box.remove(); }
      form.querySelector('[type=button]').addEventListener('click', shut);
      // the finger that held the text is still down when this opens: lifting it must not press or close anything here
      var fresh = false;
      box.addEventListener('pointerdown', function(){ fresh = true; }, true);
      box.addEventListener('click', function(e){ if (!fresh && e.detail){ e.preventDefault(); e.stopPropagation(); } }, true);
      box.addEventListener('click', function(e){ if (e.target === box) shut(); });
      box.addEventListener('keydown', function(e){ if (e.key === 'Escape'){ e.stopPropagation(); shut(); } });
      form.addEventListener('submit', async function(e){
        e.preventDefault();
        if (on){ shut(); lock(); return; }
        var code = input.value.trim(); if (!code || go.disabled) return;
        go.disabled = true; msg.textContent = 'Checking…';
        try {
          var key = await keyOf(code, b), files = await unlock(key, b);
          if (!box.isConnected) return;
          if (files){ await keep(key, files); shut(); card(JSON.parse(files['app.json'])); window.__ppGames.show(); setTimeout(function(){ var c = document.getElementById('ppg-extra'); if (c) c.scrollIntoView({ block: 'center' }); }, 60); return; }
          msg.textContent = 'Wrong code'; input.select();
        } catch(err){ msg.textContent = 'Could not open it'; if (window.ppCaught) ppCaught(err); }
        go.disabled = false;
      });
      document.body.appendChild(box); if (input) input.focus();
    }
    async function open(){
      if (busy || document.getElementById('pp-extra-ask')) return; busy = true;
      try {
        var b = await data(), k = await saved(), files = k ? await unlock(k, b) : null;
        if (files) run(files); else ask(b);
      } catch(e){ if (window.ppCaught) ppCaught(e); }
      busy = false;
    }
    async function held(){
      if (busy || document.getElementById('pp-extra-ask')) return; busy = true;
      try { ask(await data(), !!(await saved())); } catch(e){ if (window.ppCaught) ppCaught(e); }
      busy = false;
    }
    store(function(s){ return s.get('card'); }, 'readonly').then(card, function(){});

    // five seconds, with the finger staying where it is. Where the finger is counts, not what was pressed: for a wide
    // fingertip the browser gives the press to the nearest button.
    var timer = 0, x = 0, y = 0;
    function stop(){ clearTimeout(timer); timer = 0; }
    el.parentNode.addEventListener('pointerdown', function(e){
      stop(); if (!e.isPrimary) return;
      var r = el.getBoundingClientRect(); if (e.target !== el && (e.clientY < r.top || e.clientY > r.bottom)) return;
      x = e.clientX; y = e.clientY; timer = setTimeout(function(){ timer = 0; held(); }, 5000);
    });
    document.addEventListener('pointermove', function(e){ if (timer && Math.hypot(e.clientX - x, e.clientY - y) > 24) stop(); }, true);
    ['pointerup', 'pointercancel'].forEach(function(n){ document.addEventListener(n, stop, true); });
    el.addEventListener('contextmenu', function(e){ e.preventDefault(); });
  })();
