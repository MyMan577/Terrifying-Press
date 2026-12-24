// A look for a song, an album, an artist or a playlist: its own colors, player layout, visualizer and equalizer while it
// plays, and everything back as it was afterwards. Or every song in the colors of its cover. (Customize > Looks, Song info,
// and "Look" when one song is picked.)
//   ppLooksV1      { list:[{ id, t:'song'|'album'|'artist'|'pl', v, name, colors:'cover'|<theme id>|'', c, layout, viz, eq }], cover:{ on, btn, bg, viz, all } }
//   ppLooksLiveV1  { base:{ layout, viz, eq }, set:{ ... } }   what was there before the look that is on now, and what it set
// Colors are CSS variables in a style element of their own; the theme itself is never changed.
(function(){
  'use strict';
  if (window.__ppAlarmPage || !window.PPCustomize || !window.PPTheme || !window.PPSetups) return;
  var KEY = 'ppLooksV1', LIVE = 'ppLooksLiveV1', C = window.PPCustomize, X = C.kit, D = PPSetups.things, esc = X.esc, svg = X.svg, A = function(){ return window.__ppApi; };
  function js(k, d){ try { var o = JSON.parse(localStorage.getItem(k) || 'null'); return o && typeof o === 'object' ? o : d; } catch(e){ return d; } }
  function toast(m){ if (window.ppToast) window.ppToast(m); }
  function okHex(h){ return typeof h === 'string' && /^#[0-9a-f]{6}$/i.test(h); }
  var S = (function(){
    var o = js(KEY, {}), c = o.cover || {};
    return { list:(Array.isArray(o.list) ? o.list : []).filter(function(l){ return l && /^(song|album|artist|pl)$/.test(l.t) && l.v != null; }), cover:{ on:!!c.on, btn:c.btn !== false, bg:!!c.bg, viz:c.viz !== false, all:!!c.all } };
  })(), L = js(LIVE, {}); L.base = L.base || {}; L.set = L.set || {};
  function save(){ try { localStorage.setItem(KEY, JSON.stringify(S)); } catch(e){ toast('There is no room left to save that.'); } now(); }
  function keep(){ try { if (Object.keys(L.base).length) localStorage.setItem(LIVE, JSON.stringify(L)); else localStorage.removeItem(LIVE); } catch(e){} }

  // ---------- which look a song has: its own first, then its playlist's, its album's, its artist's ----------
  function norm(v){ return String(v == null ? '' : v).trim().toLowerCase(); }
  function fits(l, t, pl){ return l.t === 'song' ? String(l.v) === String(t.dbId) : l.t === 'pl' ? l.v === pl : l.t === 'album' ? !!t.album && norm(l.v) === norm(t.album) : norm(l.v) === norm(t.artist); }
  function lookOf(t){ var pl = A().queuePl(), r = null; ['song', 'pl', 'album', 'artist'].some(function(k){ r = S.list.find(function(l){ return l.t === k && fits(l, t, pl); }); return !!r; }); return r; }

  // ---------- colors from a cover ----------
  var seen = {};
  function read(img){
    try {
      var cv = document.createElement('canvas'), x = cv.getContext('2d', { willReadFrequently:true }), best = null, bs = -1, sum = [0, 0, 0], n = 0; cv.width = cv.height = 24; x.drawImage(img, 0, 0, 24, 24);
      var d = x.getImageData(0, 0, 24, 24).data; for (var i = 0; i < d.length; i += 4){ var p = [d[i], d[i + 1], d[i + 2]], mx = Math.max.apply(null, p), mn = Math.min.apply(null, p), s = (mx ? (mx - mn) / mx : 0) * (mx / 255) * (mx > 40 && mn < 235 ? 1 : .2); sum[0] += p[0]; sum[1] += p[1]; sum[2] += p[2]; n++; if (s > bs){ bs = s; best = p; } }
      var c = bs > .12 ? best : sum.map(function(v){ return v / n; }), lum = function(q){ return (.2126 * q[0] + .7152 * q[1] + .0722 * q[2]) / 255; }; for (i = 0; i < 12 && lum(c) < .42; i++) c = c.map(function(v){ return v + (255 - v) * .18; });
      var hex = '#' + c.map(function(v){ return Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0'); }).join('');
      if (bs > .12) return PPTheme.from(hex); var m = PPTheme.presets().find(function(q){ return q.id === 'mono'; }); return m.c;   // a gray cover: gray, not the red that no color works out as
    } catch(e){ return null; }
  }
  // done(colors or null). A picture that is not loaded yet is loaded for it.
  function colorsOf(t, done){
    var k = String(t.dbId) + (t.artUrl ? 1 : 0); if (seen[k]) return done(seen[k]);
    var a = A(), img = document.getElementById('art-img'), is = a.tracks()[a.currentIndex()] === t, got = function(c){ if (c) seen[k] = c; done(c); };
    if (is && img && img.style.display !== 'none' && img.complete && img.naturalWidth && (!t.artUrl || img.src === t.artUrl)) return got(read(img));
    if (!t.artUrl) return done(null); var i = new Image(); i.onload = function(){ got(read(i)); }; i.onerror = function(){ done(null); }; i.src = t.artUrl;
  }

  // ---------- putting it on ----------
  var css = document.createElement('style'); css.id = 'pp-look-live'; document.head.appendChild(css);
  function wear(c, p){   // p: which parts, and where. c null: as usual
    var out = ''; if (c){
      var v = PPTheme.vars(c).split(';'), acc = v.filter(function(x){ return /^--(accent|on-accent)/.test(x); }), rest = v.filter(function(x){ return !/^--(accent|on-accent)/.test(x); }), on = (p.btn ? acc : []).concat(p.bg ? rest : []), who = 'html:root:root:root body' + (p.all ? '' : '[data-pl-player]');
      if (on.length) out += who + ',' + who + '.pp-refined{' + on.join(';') + '}' + (p.all && p.bg ? 'html:root:root:root{' + rest.join(';') + ';background:' + c.bg + '}' : '');
      if (p.viz !== p.btn) out += who + ' :is(#viz-wrap,#viz){--accent:' + (p.viz ? c.accent : PPTheme.colors().accent) + '}';
    }
    if (css.textContent !== out) css.textContent = out;
  }
  var GET = { layout:function(){ return D.layout.get(); }, viz:function(){ return window.__ppVizStyle ? window.__ppVizStyle() : ''; }, eq:function(){ return D.eq.get(); } }, PUT = { layout:function(v){ D.layout.put(v); }, viz:function(v){ if (window.__ppVizStyle) window.__ppVizStyle(v); }, eq:function(v){ D.eq.put(v); } };
  var shown = '';
  function settings(l){
    ['layout', 'viz', 'eq'].forEach(function(k){
      try {
        var w = l && l[k]; if (w){ if (!(k in L.base)) L.base[k] = GET[k](); if (!L.set[k] || L.set[k].w !== w){ PUT[k](w); L.set[k] = { w:w, is:GET[k]() }; } }
        // yours again, unless you changed it by hand meanwhile: then that is what you want
        else if (k in L.base){ if (L.set[k] && JSON.stringify(GET[k]()) === JSON.stringify(L.set[k].is)) PUT[k](L.base[k]); delete L.base[k]; delete L.set[k]; }
      } catch(e){}
    }); keep();
  }
  function busy(){ var b = document.body.classList; return b.contains('pw-editing') || b.contains('pc-edit') || b.contains('ls-open'); }
  var paint = 0;
  // the parts of people's own widgets that take the cover's color
  function ink(t){ var M = window.PPMaker, want = !!M && M.list().some(function(m){ return m.items.some(function(i){ return i.c === 'cover'; }); }), st = document.documentElement.style; if (!want || !t){ st.removeProperty('--mk-ink'); return; } colorsOf(t, function(c){ if (c) st.setProperty('--mk-ink', c.accent); else st.removeProperty('--mk-ink'); }); }
  document.addEventListener('ppmaker', function(){ var a = A(); if (a) ink(a.tracks()[a.currentIndex()]); });
  function now(){
    var a = A(); if (!a || !D.layout || busy()) return; var t = a.tracks()[a.currentIndex()] || null, l = draft && t && fits(draft, t, a.queuePl()) ? draft : t ? lookOf(t) : null, me = ++paint; shown = key(t); ink(t);
    settings(l); var own = l && l.colors, p = own ? { btn:true, bg:true, viz:true, all:true } : S.cover; if (!t || (!own && !S.cover.on)) return wear(null);
    if (own && l.colors !== 'cover') return wear(theme(l), p);
    colorsOf(t, function(c){ if (me === paint) wear(c, p); });
  }
  function theme(l){ var p = PPTheme.presets().find(function(x){ return x.id === l.colors; }); return l.c && okHex(l.c.accent) ? l.c : p ? p.c : null; }
  function key(t){ var a = A(); return t ? t.dbId + '|' + (a.queuePl() || '') + '|' + (t.artUrl ? 1 : 0) : ''; }
  function check(){ var a = A(); if (!a || !a.queuePl || (!S.list.length && !S.cover.on && !Object.keys(L.base).length && !css.textContent && !draft && !(window.PPMaker && PPMaker.list().length)) || busy()) return; if (key(a.tracks()[a.currentIndex()]) !== shown) now(); }
  (window.__ppLibReady || Promise.resolve()).then(function(){ setTimeout(function(){ now(); setInterval(check, 1000); ['audio', 'video-el'].forEach(function(id){ var m = document.getElementById(id); if (m) m.addEventListener('loadedmetadata', function(){ setTimeout(check, 30); }); }); var i = document.getElementById('art-img'); if (i) i.addEventListener('load', function(){ setTimeout(now, 30); }); }, 500); });

  // ---------- the pages ----------
  var draft = null, KIND = { song:'Song', album:'Album', artist:'Artist', pl:'Playlist' };
  function named(l){ if (l.t === 'pl'){ var p = A().playlists().find(function(x){ return x.id === l.v; }); return p ? p.name : 'A deleted playlist'; } if (l.t === 'song'){ var t = A().tracks().find(function(x){ return String(x.dbId) === String(l.v); }); return t ? t.title : l.name || 'A deleted song'; } return String(l.v); }
  function trackOf(l){ var T = A().tracks(); return T.find(function(t){ return l.t === 'pl' ? (t.playlistIds || []).indexOf(l.v) >= 0 : fits(l, t, null); }) || null; }
  function art(l){ var t = trackOf(l); return '<span class="cz-mart">' + (t && t.artUrl ? '<img src="' + esc(t.artUrl) + '" alt="">' : svg('music')) + '</span>'; }
  function pc(c){ return { bg:c.bg, 'bg-elev':c.surface, line:c.line, text:c.text, 'text-dim':c.dim, accent:c.accent }; }
  function nameOf(id){ if (!id) return 'As usual'; if (id === 'cover') return 'From the cover'; var p = PPTheme.presets().find(function(x){ return x.id === id; }); return p ? p.name : 'Own colors'; }
  function viz(){ return window.__ppVizStyles ? window.__ppVizStyles() : []; }
  function find(l, v){ var x = l.find(function(o){ return o[0] === v; }); return x ? x[1] : ''; }
  function what(l){ return [KIND[l.t], l.colors ? nameOf(l.colors) : '', l.layout ? find(D.layout.opts(), l.layout) + ' player' : '', l.viz ? find(viz(), l.viz) : '', l.eq ? 'Equalizer ' + find(D.eq.opts(), l.eq) : ''].filter(Boolean).join(' \u00b7 '); }
  C.add('looks', { title:'Looks', right:function(){ return '<button type="button" class="cz-ib" data-cz="go:lookadd" aria-label="Add a look">' + svg('plus') + '</button>'; }, html:function(){
    var c = S.cover, parts = [['btn', 'Buttons and lines'], ['bg', 'Background'], ['viz', 'Visualizer'], ['all', 'The other screens too']];
    return '<div class="cz-list lk-list">' + S.list.map(function(l, i){ return '<button type="button" class="cz-row" data-cz="go:look/' + l.id + '">' + art(l) + '<span><b>' + esc(named(l)) + '</b><small>' + esc(what(l)) + '</small></span>' + svg('go') + '</button>'; }).join('') +
      '<div class="cz-row"><span class="cz-mart">' + svg('style') + '</span><span><b>' + (S.list.length ? 'Everything else' : 'Every song') + '</b><small>' + (c.on ? 'In the colors of its cover' : 'Your own colors') + '</small></span></div></div>' + (S.list.length ? '' : '<button type="button" class="cz-dash" data-cz="go:lookadd">' + svg('plus') + 'Give a song its own look</button>') +
      X.h4('Colors from the cover') + '<div class="cz-list"><div class="cz-row"><span><b>Every song in its cover\u2019s colors</b></span>' + X.sw('lk-c:on', c.on, 'Every song in its cover\u2019s colors') + '</div>' + (c.on ? parts.map(function(p){ return '<div class="cz-row lk-sub"><span><b>' + p[1] + '</b></span>' + X.sw('lk-c:' + p[0], c[p[0]], p[1]) + '</div>'; }).join('') : '') + '</div>';
  }, change:function(t){ var a = t.dataset.czs || ''; if (a.indexOf('lk-c:')) return false; S.cover[a.slice(5)] = t.checked; save(); C.draw(); return true; } });
  C.add('lookadd', { title:'A look for\u2026', html:function(){
    var a = A(), t = a.tracks()[a.currentIndex()], P = a.playlists().filter(function(p){ return !p.libOnly; }), r = function(k, v, name){ var l = { t:k, v:v }; return '<button type="button" class="cz-row" data-cz="lk-for:' + k + '/' + esc(encodeURIComponent(v)) + '">' + art(l) + '<span><b>' + esc(name) + '</b><small>' + KIND[k] + '</small></span>' + svg('go') + '</button>'; };
    return (t ? X.h4('Playing now') + '<div class="cz-list lk-list">' + r('song', t.dbId, t.title) + (t.album ? r('album', t.album, t.album) : '') + (real(t.artist) ? r('artist', t.artist, t.artist) : '') + '</div>' : '') + (P.length ? X.h4('Playlists') + '<div class="cz-list lk-list">' + P.map(function(p){ return r('pl', p.id, p.name); }).join('') + '</div>' : '') +
      '<p class="cz-p">For another song, hold it in Home or the Library, then More, Look.</p>';
  }, tap:function(k, v){ if (k !== 'lk-for') return false; var i = v.indexOf('/'), t = v.slice(0, i), x = decodeURIComponent(v.slice(i + 1)); begin(t, x, true); return true; } });
  function real(a){ return !!a && a !== 'Unknown artist' && a !== 'Video'; }
  function begin(t, v, swap){
    var l = S.list.find(function(x){ return x.t === t && (t === 'song' || t === 'pl' ? String(x.v) === String(v) : norm(x.v) === norm(v)); }), go = swap ? C.swap : C.open;
    if (l) return go('look/' + l.id); draft = { id:'new', t:t, v:v, colors:'cover' }; draft.name = named(draft); go('look/new'); now();
  }
  function make(t){ if (t) begin('song', t.dbId); }
  function lk(id){ return id === 'new' ? draft : S.list.find(function(l){ return l.id === id; }) || null; }
  function changed(l){ if (l === draft) now(); else save(); C.draw(); }
  function choice(l, k, name, opts){ return '<label class="cz-row"><span><b>' + name + '</b></span><select class="cz-pos su-sel" data-lks="' + k + '"><option value="">As usual</option>' + opts.map(function(o){ return '<option value="' + esc(o[0]) + '"' + (l[k] === o[0] ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select></label>'; }
  function forWhat(l){   // the same song's album and artist are one tap away
    var t = l.src != null ? A().tracks().find(function(x){ return String(x.dbId) === String(l.src); }) : l.t === 'song' ? trackOf(l) : null; if (!t) return '';
    var o = [['song', 'Song']]; if (t.album) o.push(['album', 'Album']); if (real(t.artist)) o.push(['artist', 'Artist']); if ((t.playlistIds || []).length) o.push(['pl', 'Playlist']); return o.length > 1 ? X.seg('lk-t', o, l.t) : '';
  }
  C.add('look', { title:function(id){ var l = lk(id); return l ? 'Look for ' + named(l) : 'Look'; }, html:function(id){
    var l = lk(id); if (!l) return '<p class="cz-p">That look no longer exists.</p>'; var mode = l.layout || D.layout.get(), t = trackOf(l), cc = t && seen[String(t.dbId) + (t.artUrl ? 1 : 0)];
    var cards = [['', 'As usual', PPTheme.colors()], ['cover', 'From the cover', cc || PPTheme.colors()]].concat(PPTheme.presets().filter(function(p){ return p.id !== 'default'; }).map(function(p){ return [p.id, p.name, p.c]; }));
    if (t && !cc) colorsOf(t, function(c){ if (c && C.page() === 'look/' + id) C.draw(); });
    return forWhat(l) + '<div class="su-swipe lk-swipe" tabindex="0" aria-label="Colors">' + cards.map(function(c){ var on = (l.colors || '') === c[0]; return '<button type="button" class="su-card' + (on ? ' on' : '') + '" data-cz="lk-col:' + c[0] + '" aria-pressed="' + on + '" aria-label="' + esc(c[1]) + '">' + PPSetups.picture({ pic:{ c:pc(c[2]), mode:mode } }, 'big') + '<b>' + esc(c[1]) + '</b></button>'; }).join('') + '</div>' +
      '<div class="cz-list">' + choice(l, 'layout', 'Player layout', D.layout.opts()) + choice(l, 'viz', 'Visualizer', viz()) + choice(l, 'eq', 'Equalizer', D.eq.opts()) + '</div>' +
      (id === 'new' ? '<button type="button" class="cz-big su-bigu" data-cz="lk-save"><b>Save this look</b></button>' : '<button type="button" class="cz-del" data-cz="lk-kill">Delete this look</button>');
  }, after:function(m){ var s = m.querySelector('.lk-swipe'), c = s && s.querySelector('.on'); if (c) s.scrollLeft += c.getBoundingClientRect().left + c.offsetWidth / 2 - s.getBoundingClientRect().left - s.clientWidth / 2; },
  tap:function(k, v, t){
    var id = C.page().split('/')[1], l = lk(id); if (!l) return false;
    if (k === 'lk-col'){ l.colors = v; var p = PPTheme.presets().find(function(x){ return x.id === v; }); if (p) l.c = p.c; else delete l.c; changed(l); }   // (its own copy: a theme of yours may be deleted later)
    else if (k === 'lk-t'){ var s = l.src != null ? A().tracks().find(function(x){ return String(x.dbId) === String(l.src); }) : trackOf(l), pl = A().queuePl(); if (!s) return true; var nv = v === 'song' ? s.dbId : v === 'album' ? s.album : v === 'artist' ? s.artist : (s.playlistIds || []).indexOf(pl) >= 0 ? pl : s.playlistIds[0];
      if (S.list.some(function(x){ return x !== l && x.t === v && norm(x.v) === norm(nv); })){ toast('That ' + KIND[v].toLowerCase() + ' has a look already.'); return true; } l.src = s.dbId; l.t = v; l.v = nv; l.name = named(l); changed(l); }
    else if (k === 'lk-save'){ if (!l.colors && !l.layout && !l.viz && !l.eq){ toast('Pick something that is different first.'); return true; } l.id = 'l' + Date.now().toString(36); S.list.unshift(l); draft = null; save(); toast('Saved.'); C.swap('looks'); }
    else if (k === 'lk-kill'){ if (!t._sure){ t._sure = 1; t.textContent = 'Tap again to delete it'; return true; } S.list = S.list.filter(function(x){ return x !== l; }); save(); toast('Deleted.'); C.back(); }
    else return false; return true;
  }, change:function(t){ if (!t.dataset.lks) return false; var l = lk(C.page().split('/')[1]); if (t.value) l[t.dataset.lks] = t.value; else delete l[t.dataset.lks]; changed(l); return true; } });
  // a look that was tried and not saved goes when its page does
  setInterval(function(){ if (draft && C.page() !== 'look/new'){ draft = null; now(); } }, 400);
  window.PPLooks = { make:make, now:now, list:function(){ return S.list; }, live:function(){ return L; } };
})();
