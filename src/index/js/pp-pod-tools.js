// PressPod's everyday tools: the sleep timer, bookmarks, chapters, the clip cutter, saving a file, cast, headphone space,
// frame steps, and changing songs and playlists (menus on the small screen; pp-pod.js draws them through PPPod.kit).
// Nothing is copied here: rows press the app's own controls by their ids, or use __ppApi. The app's own windows open
// under PressPod where nobody sees them, so whatever such a window asks or reports needs a list or a line here.
(function(){
  'use strict';
  if (!window.PPPod || !window.PPPod.kit) return;
  var K = window.PPPod.kit, L = K.LISTS, D = K.DIALS, A = K.A, $ = K.$, go = K.go, say = K.say, push = K.push, top = K.top;
  function row(name, side, act){ return { name:name, side:side || '', act:act }; }
  function pad(n){ return (n < 10 ? '0' : '') + n; }
  function clock(s){ s = Math.max(0, Math.floor(s)); var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return h ? h + ':' + pad(m) + ':' + pad(s % 60) : m + ':' + pad(s % 60); }
  function txt(id){ var e = $(id); return e ? e.textContent.trim() : ''; }
  function now(){ return A.w.time().t; }
  function need(f){ return function(){ if (K.song()) f(); else say('Play something first'); }; }
  function sure(title, line, yes, act){ K.NOTES.sure = [title, line, yes, act]; push('note', 'sure', title); }

  var rows0 = K.EXT.rows, more0 = K.EXT.more;
  K.EXT.rows = function(){ return (rows0 ? rows0() : []).concat([go('Sleep timer', 'sleeping', null, left()), go('Tools', 'tools')]); };
  K.EXT.more = function(x, here){
    var i = K.T().indexOf(x), q = here || !window.__ppQueue ? -1 : __ppQueue.state(200).up.findIndex(function(u){ return (u && u.i != null ? u.i : u) === i; });
    return (more0 ? more0(x, here) : []).concat(here ? [go('Sleep timer', 'sleeping', null, left()), go('Tools', 'tools')] : [], q < 0 ? [] : [row('Take out of queue', '', function(){ A.w.unqueue(i); say('Taken out of the queue'); })],
      [go('Edit song', 'edit', x.dbId), row('Remove from library', '', function(){ removing(x); })]);
  };

  // ---------- sleep timer ----------
  var atPick = -1;
  function left(){ var s = A.w.sleep(); return s.mode === 'duration' ? (s.ms >= 60000 ? Math.ceil(s.ms / 60000) + 'm' : 'Soon') : s.mode === 'track' ? 'This song' : s.mode === 'tracks' ? s.left + ' songs' : 'Off'; }
  function hm(q){ var d = new Date(2020, 0, 1, Math.floor(q / 4), q % 4 * 15); try { return d.toLocaleTimeString(undefined, { hour:'numeric', minute:'2-digit' }); } catch(e){ return pad(d.getHours()) + ':' + pad(d.getMinutes()); } }
  function nextQuarter(){ var d = new Date(); return Math.floor((d.getHours() * 60 + d.getMinutes()) / 15 + 1) % 96; }
  D.sleepat = { lo:0, hi:95, step:1, fmt:hm, note:'The music stops then', get:function(){ return atPick < 0 ? nextQuarter() : atPick; },
    set:function(v){ atPick = v; $('sleep-at').value = pad(Math.floor(v / 4)) + ':' + pad(v % 4 * 15); K.click('sleep-at-go'); } };
  D.sleepsongs = { lo:0, hi:50, step:1, fmt:function(v){ return v ? v + (v === 1 ? ' song' : ' songs') : 'Off'; }, note:'This one counts too', get:function(){ var s = A.w.sleep(); return s.mode === 'track' ? 1 : s.mode === 'tracks' ? s.left : 0; },
    set:function(v){ if (!v) return A.w.sleepOff(); $('sleep-tracks').value = v; K.click('sleep-tracks-go'); } };
  D.sleepfade = { lo:0, hi:120, step:5, fmt:function(v){ return v ? v + 's' : 'Off'; }, note:'Quieter bit by bit at the end', get:function(){ return +$('sleep-fade').value || 0; }, set:function(v){ var e = $('sleep-fade'); e.value = v || ''; e.dispatchEvent(new Event('change', { bubbles:true })); } };
  function ext(m){ return row(m + ' more minutes', '', function(){ var b = document.querySelector('#sleep-extend [data-ext="' + m + '"]'); if (b) b.click(); say('Stops in ' + left()); }); }
  L.sleeping = function(){
    var s = A.w.sleep(), is = s.mode !== 'off';
    return [is ? row('Turn it off', left(), function(){ A.w.sleepOff(); atPick = -1; say('Sleep timer off'); }) : null].concat(s.mode === 'duration' ? [ext(5), ext(15)] : [],
      [K.dial('Stop after minutes', 'sleep')], [15, 30, 60].map(function(m){ return row(m + ' minutes', '', function(){ A.w.sleepFor(m); say('Stops in ' + m + ' minutes'); }); }),
      [K.onoff('After this song', s.mode === 'track', function(v){ if (v) A.w.sleepEnd(); else A.w.sleepOff(); }), K.dial('After some songs', 'sleepsongs'), go('Stop at a time', 'dial', 'sleepat'), K.dial('Fade out', 'sleepfade')]);
  };

  // ---------- the list of tools ----------
  L.tools = function(){
    var t = K.song(), v = t && t.kind === 'video', ch = A.chapters(), l = [go('Sleep timer', 'sleeping', null, left()), go('Bookmarks', 'marks', null, t && A.marks().length ? String(A.marks().length) : '>')];
    if (ch.length) l.push(go('Chapters', 'chapters', null, String(ch.length)));
    l.push(go('A-B loop', 'loop'), go('Cut a clip', 'cut', null, cutting() ? percent() : '>'));
    if (v) l.push(row('Frame back', '', function(){ frame('back'); }), row('Frame forward', '', function(){ frame('fwd'); }));
    l.push(row('Save the file', '', need(function(){ K.click('download-btn'); })));
    if (t && !v && window.PPSpatial) l.push(row('Headphone space', '>', function(){ PPSpatial.open(); space = true; push('space', null, 'Headphone space'); }));
    if (window.PPNative && PPNative.enabled) l.push(row('Cast', '', need(cast)));
    return l;
  };
  function frame(d){ if (K.playing()) K.click('play-btn'); K.click('frame-' + d + '-btn'); K.render(); }

  // ---------- bookmarks and chapters ----------
  var mark = 0;
  K.EMPTY.marks = 'Play something first';
  L.marks = function(){ return K.song() ? [row('Add one here', clock(now()), function(){ A.markAdd(); })].concat(A.marks().map(function(b, i){ return row(b.label, clock(b.t), function(){ mark = i; push('mark', null, b.label); }); })) : []; };
  L.mark = function(){ var b = A.marks()[mark]; return b ? [row('Go there', clock(b.t), function(){ A.w.seek(b.t); say('At ' + clock(b.t)); }), row('Rename', '', function(){ K.ask('markname', 'Bookmark name', b.label); }), row('Remove', '', function(){ A.markSet(mark, null); K.back(); say('Bookmark removed'); })] : []; };
  K.ASK.markname = function(q){ A.markSet(mark, q); K.back(); say('Renamed'); };
  L.chapters = function(){ var n = now(); return A.chapters().map(function(c, i, a){ return row(c.title || 'Chapter ' + (i + 1), n >= c.t && (!a[i + 1] || n < a[i + 1].t) ? 'Playing' : clock(c.t), function(){ A.w.seek(c.t); }); }); };

  // ---------- cut a clip ----------
  // Its window is opened only to do the work: open, it moves its playhead at every frame.
  var clip = { id:null, a:0, b:0, f:0 }, FORMATS = { audio:[['MP3', 'mp3'], ['WAV', 'wav']], video:[['Video', ''], ['MP3', 'mp3']] };
  function clipOf(){ var t = K.song(); if (t && clip.id !== t.dbId) clip = { id:t.dbId, a:0, b:Math.floor(A.w.time().d || t.duration || 0), f:0 }; return clip; }
  function cutting(){ var b = $('cutter-export-btn'); return !!b && /^Exporting/.test(b.textContent); }
  function percent(){ return (parseInt($('cutter-progress-fill').style.width, 10) || 0) + '%'; }
  ['a', 'b'].forEach(function(k){
    D['cut' + k] = { lo:0, get hi(){ return Math.floor(A.w.time().d || 0); }, step:1, fmt:clock, get note(){ return 'Clip of ' + clock(clip.b - clip.a); }, get:function(){ return Math.round(clipOf()[k]); },
      set:function(v){ clip[k] = v; if (k === 'a') clip.b = Math.max(clip.b, v + 1); else clip.a = Math.min(clip.a, Math.max(0, v - 1)); } };
  });
  K.EMPTY.cut = 'Play something first';
  L.cut = function(){
    var t = K.song(); if (!t) return []; if (cutting()) return [row('Saving the clip', percent(), function(){}), row('Cancel', '', function(){ K.click('cutter-cancel-btn'); })];
    var c = clipOf(), F = FORMATS[t.kind === 'video' ? 'video' : 'audio'];
    return [row('Start here', clock(now()), function(){ D.cuta.set(now()); }), row('End here', clock(now()), function(){ D.cutb.set(now()); }), K.dial('Start', 'cuta'), K.dial('End', 'cutb'),
      K.choice('Save as', F.map(function(f){ return f[0]; }), F[c.f][0], function(v){ c.f = F.findIndex(function(f){ return f[0] === v; }); }), row('Save clip', clock(c.b - c.a), save)];
  };
  function save(){
    var c = clipOf(), t = K.song(), f = FORMATS[t.kind === 'video' ? 'video' : 'audio'][c.f][1], put = function(id, v){ var e = $(id); e.value = String(v); e.dispatchEvent(new Event('change', { bubbles:true })); };
    K.click('cutter-btn'); if (!$('cutter-modal-overlay').classList.contains('open')) return say('Still loading. Try again');
    put('cutter-end-input', c.b); put('cutter-start-input', c.a);
    // (a video that can be copied without encoding gets that choice a moment later)
    setTimeout(function(){
      var b = f && document.querySelector('#cutter-format-btns [data-format="' + f + '"]'); if (b) b.click();
      K.click('cutter-export-btn'); K.click('cutter-hide-btn'); K.render();
      var iv = setInterval(function(){
        if (cutting()){ if (top().id === 'cut') K.render(); return; }
        clearInterval(iv); var bad = $('cutter-error').classList.contains('active') ? txt('cutter-error') : ''; K.click('cutter-cancel-btn'); if (PPPod.on()) say(bad || 'Clip saved');
      }, 500);
    }, t.kind === 'video' ? 1200 : 50);
  }

  // ---------- cast: the list of devices is a window under PressPod ----------
  function devices(){ var o = $('pp-pick-overlay'); return o && o.style.display !== 'none' ? [].slice.call(o.querySelector('.pp-pick-list').children) : []; }
  function cast(){
    K.click('cast-btn'); var n = 0, iv = setInterval(function(){ if (devices().length){ clearInterval(iv); if (PPPod.on()) push('castto', null, 'Cast to'); } else if (++n > 30) clearInterval(iv); }, 500);
  }
  K.EMPTY.castto = 'No devices';
  L.castto = function(){ return devices().map(function(d){ return row(d.textContent.replace(/^\W+/, '').trim(), '', function(){ K.back(); d.click(); }); }); };

  // ---------- headphone space ----------
  var space = false, SPACE = { mode:'Style', side:'Vocals in', sep:'How far apart', what:'What moves', secs:'One turn', bars:'One turn' };
  L.space = function(){
    var seen = function(e){ for (; e && e.id !== 'pps-close'; e = e.parentElement) if (e.style && e.style.display === 'none') return false; return true; };
    return [].filter.call(document.querySelectorAll('.pps-seg[data-key]'), function(g){ return SPACE[g.dataset.key] && seen(g); }).map(function(g){
      var b = [].slice.call(g.children), l = b.map(function(x){ return x.textContent.trim(); }), i = b.findIndex(function(x){ return x.classList.contains('on') || x.getAttribute('aria-pressed') === 'true'; });
      return K.choice(SPACE[g.dataset.key], l, l[Math.max(0, i)], function(v){ b[l.indexOf(v)].click(); });
    }).concat([row('Listen to 20 s', '', function(){ K.click('pps-prev'); heard(); }), row('Save as a song', '', function(){ K.click('pps-save'); heard(); })]);
  };
  function heard(){ var was = '', n = 0, iv = setInterval(function(){ var s = txt('pps-status'); if (s && s !== was && PPPod.on()){ was = s; n = 0; say(s); } if (++n > 60) clearInterval(iv); }, 1000); }

  // (its window is closed again, and what it plays stopped, once its list is left)
  var tick0 = K.EXT.tick;
  K.EXT.tick = function(){ if (tick0) tick0(); if (space && (!PPPod.on() || !K.stack().some(function(e){ return e.id === 'space'; }))){ space = false; PPSpatial.close(); } };

  // ---------- songs and playlists ----------
  var FIELDS = [['title', 'Title'], ['artist', 'Artist'], ['album', 'Album'], ['genre', 'Genre'], ['year', 'Year']], field = '', who = null, list = null;
  function at(id){ return K.T().findIndex(function(t){ return t.dbId === id; }); }
  L.edit = function(id){ var t = K.T()[at(id)]; return t ? FIELDS.map(function(f){ return row(f[1], String(t[f[0]] || '').slice(0, 16) || 'None', function(){ field = f[0]; who = id; K.ask('field', f[1], String(t[f[0]] || '')); }); }) : []; };
  K.ASK.field = function(q){ var i = at(who); if (i >= 0){ A.editTrack(i, field, q); K.forget(); say('Saved'); } };
  function removing(x){
    sure('Remove this song?', '"' + x.title + '" leaves your library and playlists.' + (x.nativeUri && !x.nativeLocal ? ' The file stays on your phone.' : ''), 'Remove', function(){
      var i = at(x.dbId); while (/^(note|options)$/.test(top().id) && K.back()); if (i >= 0) A.removeTrack(i); K.forget(); say('Removed'); });
  }
  function listOf(id){ return A.playlists().find(function(p){ return p.id === id; }); }
  function named(q){ var p = A.createPlaylist(q); A.commitPlaylists(); K.forget(); return p; }
  K.ASK.newlist = function(q){ named(q); say('Playlist made'); };
  K.ASK.listname = function(q){ var p = listOf(list); if (p){ p.name = q; A.commitPlaylists(); K.forget(); say('Renamed'); } };
  var lists0 = L.playlists, pl0 = L.pl;
  L.playlists = function(){ return lists0().concat([row('New playlist', '+', function(){ K.ask('newlist', 'Playlist name'); })]); };
  L.pl = function(id){ var s = pl0(id), p = listOf(id); return s.concat(p ? [go('Edit playlist', 'pledit', id)] : []); };
  L.pledit = function(id){
    var p = listOf(id); if (!p) return [];
    return [row('Play shuffled', '', function(){ A.playShuffled(id); }), row('Shuffle its order', '', function(){ A.shufflePlaylist(id); K.forget(); }), row('Rename', '', function(){ list = id; K.ask('listname', 'Playlist name', p.name); }),
      row('Delete playlist', '', function(){ sure('Delete this playlist?', '"' + p.name + '" goes. Its songs stay in your library.', 'Delete', function(){ while (/^(note|pledit|pl)$/.test(top().id) && K.back()); A.deletePlaylistQuiet(id); A.commitPlaylists(); K.forget(); say('Deleted'); }); })];
  };

  // ---------- more sound ----------
  var sound0 = L.sound;
  L.sound = function(){
    var b = $('eq-power-btn');
    return [b ? K.onoff('Equalizer on', b.classList.contains('on') || b.textContent.trim() === 'On', function(){ b.click(); }) : null].concat(sound0(), [go('Sleep timer', 'sleeping', null, left()), K.sw('EQ for this song only', 'eq-override-toggle'),
      go('Speed styles', 'styles'), K.sw('Pitch follows speed', 'speed-pitch-follow'), K.sw('Speed for this song', 'speed-song-remember'), row('Reset all sound', '', function(){ ['speed-reset-btn', 'fx-reset-btn', 'boost-reset-btn', 'eq-reset-btn'].forEach(K.click); say('Sound is back to normal'); })]);
  };
  L.styles = function(){ return [].map.call(document.querySelectorAll('#speed-preset-seg button'), function(b){ return row(b.textContent.trim(), '', function(){ b.click(); say(b.textContent.trim()); }); }); };
})();
