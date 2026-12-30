// App updates: once a day, ask GitHub whether a newer build than this one has been released, and offer it.
// Only the public release list is read. Nothing about the phone or the library is sent. Can be switched off in Settings.
(function(){
  var API = 'https://api.github.com/repos/MyMan577/Terrifying-Press/releases/latest';
  var PAGE = 'https://github.com/MyMan577/Terrifying-Press/releases/latest';
  var build = +window.PP_BUILD || 0, found = null, busy = false;
  var $ = function(id){ return document.getElementById(id); };
  var get = function(k){ try { return localStorage.getItem(k); } catch(e){ return null; } };
  var set = function(k, v){ try { localStorage.setItem(k, v); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); } };
  var enabled = function(){ return get('ppUpdateCheck') !== '0'; };
  var VER = String(window.PP_VERSION || '1.0');
  // Version text for a build number; v is that release's own version when known (e.g. "2.4")
  var name = function(n, v){ return n ? (v || VER) + '.' + n : 'a local build'; };

  // What the phone's processor is and which APK is installed (StoragePlugin.phone): { abi, apk }. Empty in a browser or an older app.
  var phone = {}, kind = '', lastMsg = '';
  var phoneReady = (function(){
    var P = window.Capacitor && Capacitor.isNativePlatform && Capacitor.isNativePlatform() && Capacitor.Plugins && Capacitor.Plugins.PPStorage;
    if (!P || !P.phone) return Promise.resolve();
    return Promise.race([P.phone(), new Promise(function(r){ setTimeout(r, 3000); })]).then(function(o){
      phone = o || {};
      kind = phone.apk === 'arm64' ? ' (64-bit)' : phone.apk === 'universal' ? ' (universal)' : '';
      status(lastMsg);
    }).catch(function(){});
  })();
  // Every release has a universal APK (press-play-VERSION.N.apk) and a smaller one for 64-bit ARM phones only
  // (press-play-arm64-VERSION.N.apk). Only a phone that says it is 64-bit ARM gets the small one.
  function pickApk(assets, v){
    var apks = (assets || []).filter(function(a){ return /\.apk$/i.test(a.name || ''); });
    var starts = function(s){ return apks.filter(function(a){ return a.name.indexOf(s) === 0; })[0]; };
    return (phone.abi === 'arm64-v8a' && starts('press-play-arm64-')) || (v && starts('press-play-' + v + '.')) ||
      apks.filter(function(a){ return a.name.indexOf('press-play-arm64-') !== 0; })[0];
  }

  function status(msg){
    var el = $('update-status'); lastMsg = msg;
    if (el) el.textContent = 'This is version ' + name(build) + kind + '.' + (msg ? ' ' + msg : '');
  }
  function show(){
    var b = $('update-get-btn'); if (b) b.hidden = !found;
    if (found) status('Version ' + name(found.n, found.v) + ' is out.');
  }
  function banner(){
    var el = $('update-banner'); if (!el || !found) return;
    if (+get('ppUpdateLater') > Date.now()) return;
    $('update-banner-text').textContent = 'Press Play ' + name(found.n, found.v) + ' is out.';
    el.hidden = false;
  }
  // The Windows app updates itself (desktop/main.js): its newest version comes from the 'windows' release, and Get installs it.
  var DESK = window.Capacitor && Capacitor.ppDesktop && window.ppDesk;
  function desk(m){ return DESK.call('desk', m, {}).then(function(r){ if (r.err != null) throw new Error(r.err); return r.ok || {}; }); }
  if (DESK) DESK.on('desk', 'update', function(d){ status('Downloading the update: ' + d.p + '%'); });
  function download(){
    if (!found) return;
    if (DESK){
      var bn = $('update-banner'); if (bn) bn.hidden = true;
      status('Downloading the update…'); if (window.ppToast) window.ppToast('Downloading the update. Press Play restarts by itself when it is in.');
      desk('update').catch(function(e){ status('The update did not install: ' + e.message); });
      return;
    }
    try { window.open(found.url, '_blank'); } catch(e){ location.href = found.url; }   // Android hands this to the browser
    var el = $('update-banner'); if (el) el.hidden = true;
  }
  // The newest release, as { tag_name, html_url, assets }. GitHub's API lets a network ask only 60 times an hour
  // without signing in, and a phone network puts many phones behind one address, so it often answers 403 (or 429).
  // Then, in the Android app, the release page itself is read through Android (no such limit, and no browser CORS
  // rule): github.com/.../releases/latest forwards to .../releases/tag/build-N.
  function latest(){
    if (DESK) return desk('latest').then(function(o){ var m = /^(.*)\.(\d+)$/.exec(o.version || '') || []; return { tag_name: 'build-' + (m[2] || 0), name: 'Press Play ' + o.version, assets: [] }; });
    return fetch(API, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' })
      .then(function(r){
        if (r.ok) return r.json();
        var e = new Error('GitHub answered ' + r.status); e.limited = r.status === 403 || r.status === 429; throw e;
      })
      .catch(function(e){
        var H = window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.CapacitorHttp;
        if (!H || !(Capacitor.isNativePlatform && Capacitor.isNativePlatform())) throw e;
        return H.request({ url: PAGE, method: 'GET', headers: { Accept: 'text/html' } }).then(function(r){
          var m = /\/releases\/tag\/(build-(\d+))/.exec(String((r && r.url) || '') + ' ' + String((r && r.data) || '').slice(0, 300000));
          if (!m) throw e;
          var n = m[2];
          // The release title ("Press Play 2.4.690") gives its version; the APK is named after it
          var tv = /Press Play (\d+(?:\.\d+)*)\.\d+/.exec(String((r && r.data) || '').slice(0, 300000));
          var v = tv ? tv[1] : '1.0';
          return { tag_name: m[1], name: 'Press Play ' + v + '.' + n, html_url: 'https://github.com/MyMan577/Terrifying-Press/releases/tag/' + m[1],
                   assets: ['press-play-', 'press-play-arm64-'].map(function(p){ var f = p + v + '.' + n + '.apk';
                     return { name: f, browser_download_url: 'https://github.com/MyMan577/Terrifying-Press/releases/download/' + m[1] + '/' + f }; }) };
        }, function(){ throw e; });
      });
  }
  function check(manual){
    if (busy) return;
    if (window.ppNet && !window.ppNet.ok('update')) { if (manual) status(window.ppNet.offline() ? 'Offline mode is on (Settings, Privacy & internet).' : 'Update checks are off.'); return; }
    if (!build && !manual) return;                       // a local build has nothing to compare against
    busy = true;
    if (manual) status('Checking…');
    Promise.all([latest(), phoneReady])
      .then(function(got){
        var j = got[0];
        set('ppUpdateAt', String(Date.now()));
        var m = /(\d+)\s*$/.exec(String(j.tag_name || '')), n = m ? +m[1] : 0;
        var vm = /(\d+(?:\.\d+)*)\.\d+\s*$/.exec(String(j.name || '')), v = vm ? vm[1] : null;
        var apk = pickApk(j.assets, v);
        if (n > build && build){
          found = { n: n, v: v, url: (apk && apk.browser_download_url) || j.html_url || PAGE };
          show(); if (!manual) banner();
        } else {
          found = null; show();
          status(build ? 'You are up to date.' : 'The newest release is ' + name(n, v) + '.');
        }
      })
      .catch(function(e){
        if (!manual) return;
        status(e && e.limited ? 'Could not check: GitHub is limiting checks from this network right now. Try again in an hour.'
                              : 'Could not check: ' + ((e && e.message) || 'no connection') + '.');
      })
      .then(function(){ busy = false; try { window.dispatchEvent(new Event('ppupdate')); } catch(e){} });
  }

  var tg = $('update-check-toggle');
  if (tg){
    tg.checked = enabled();
    tg.addEventListener('change', function(){ set('ppUpdateCheck', tg.checked ? '1' : '0'); if (tg.checked) check(true); });
  }
  var cb = $('update-check-btn'); if (cb) cb.addEventListener('click', function(){ check(true); });
  var gb = $('update-get-btn'); if (gb) gb.addEventListener('click', download);
  var bg = $('update-banner-get'); if (bg) bg.addEventListener('click', download);
  var bl = $('update-banner-later');
  if (bl) bl.addEventListener('click', function(){ set('ppUpdateLater', String(Date.now() + 3 * 24 * 3600 * 1000)); $('update-banner').hidden = true; });
  status('');
  if (enabled() && Date.now() - (+get('ppUpdateAt') || 0) > 24 * 3600 * 1000) setTimeout(function(){ check(false); }, 9000);
  window.__ppCheckUpdate = check;
  // For PressPod's Updates screen: what is known now, and the same two buttons
  window.PPUpdate = { state:function(){ return { now:build ? name(build) : '', found:found ? name(found.n, found.v) : '', busy:busy, msg:lastMsg || '' }; }, check:function(){ check(true); }, get:download };
})();
