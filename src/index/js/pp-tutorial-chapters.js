// ===================== Tutorial chapters =====================
// One object per chapter: { id, name, desc, avail (returns why it can't run, or ''), restore (put changed settings back),
// cleanup, steps }. A step: { say, at, face, wait, doit, free, pass, pre, post, skip, boxes, crown, choices }.
// The lines were written with the owner: keep their wording when editing.
window.__ppTutDefine(function(CH, T){
  'use strict';
  var H = T.hooks, A = T.api, find = T.find, vis = T.vis, click = T.click;
  var realCount = function(){ var h = H(); return h ? h.realTracks().length : 0; };
  var rowOf = function(dbId){ var h = H(), i = h ? h.indexOf(dbId) : -1; return i < 0 ? null : document.querySelector('#playlist .track[data-drag-idx="' + i + '"]'); };
  var browseOn = function(k){ var b = find('#browse-row [data-browse="' + k + '"]', true); return !!(b && b.classList.contains('active')); };
  var plIds = function(){ var a = A(); return a ? a.playlists().map(function(p){ return p.id; }) : []; };
  // the visible part of the Library list (its own box can be shorter than what it shows)
  var listArea = function(){ var k = [].filter.call(document.querySelectorAll('#playlist > *'), function(e){ var r = e.getBoundingClientRect(); return r.height > 4 && r.bottom > 0 && r.top < innerHeight - 160; }).slice(0, 8); return k.length ? k : ['#playlist']; };
  var tabOn = function(name){ var b = find('#pl-tabbar [aria-label="' + name + '"]', true); return !!(b && b.classList.contains('active')); };
  // "Tap a song, then …": the song row until a demo song plays, then the mini-player, then the player's own button
  function viaPlayer(btn, inMenu){
    return function(){
      if (!T.playingDemo()) return T.demoRow(0);
      if (!T.playerOpen()) return '#pl-mini';
      if (inMenu && !T.menuOpen()) return '#menu-btn';
      return btn;
    };
  }
  async function doViaPlayer(btn, inMenu){
    if (!T.playingDemo()){ T.playDemo(0); await T.sleep(400); }
    await T.openPlayer();
    if (inMenu){ await T.openMenu(); T.scrollTo(btn); await T.sleep(200); }
    click(btn);
  }
  function autoOpenPlayer(ctx){ if (T.playingDemo() && !T.playerOpen() && !ctx._opening){ ctx._opening = 1; T.openPlayer().then(function(){ ctx._opening = 0; }); } }
  var ADD_INFO = {
    'add-files-btn': ['Files', 'Pick songs and videos one by one'],
    'add-folder-btn': ['Folder', 'Bring in a whole folder at once'],
    'add-device-btn': ['Scan phone', 'Find all the music already on your phone'],
    'add-url-btn': ['Open URL', 'Play something straight from a web link'],
    'add-net-btn': ['Network shares', 'Stream from a computer or drive on your Wi-Fi'],
    'add-m3u-btn': ['Import playlist / CUE', 'Load a playlist file, or split an album with its CUE sheet']
  };

  // ---------- 1. Library ----------
  CH.push({ id: 'library', name: 'Library', desc: 'Bring your music in and find it again',
    cleanup: function(ctx){ if (ctx.unlisten) ctx.unlisten(); },
    steps: [
      { crown: true, face: 'proud', say: 'Welcome to Press Play Media! The best multifunctional media tinkerer out there!',
        choices: function(ctx){ return ctx.first ? ['Take the tour ▸', 'Skip for now'] : null; },
        onChoice: function(i, ctx, T){ if (i === 0) T.next(); else T.exit(); } },
      { say: 'First things first: let\'s get some music in here!', face: 'excited',
        pre: async function(ctx){ await T.tab('Library'); var h = H(); ctx.before = {}; h.realTracks().forEach(function(t){ ctx.before[t.dbId] = 1; }); ctx.hadSongs = h.realTracks().length > 0; } },
      { at: listArea, face: function(ctx){ return ctx.hadSongs ? 'happy' : 'shrug'; },
        say: function(ctx){ return ctx.hadSongs ? 'Here\'s your library! Looks like you\'ve already got a few here. Let\'s go over it again anyway!' : 'Here\'s where you\'ll find your songs. Empty, isn\'t it? Let\'s fix that!'; } },
      { at: '#add-btn', say: 'Tap **+ Add** up here!', wait: function(){ return vis(find('#add-dropdown', true)); } },
      { at: '#add-files-btn', face: 'excited',
        say: 'Here\'s where the magic happens! This is the import menu, and there are a few options here. Press the **Files** button and add the tracks you want! We support __MP3__, __WAV__, __OGG__, __M4A__, __FLAC__, __MP4__, __WebM__ and __MOV__, plus way more. So don\'t worry about format support.' },
      { at: function(){ return vis(find('#add-dropdown', true)) ? '#add-files-btn' : '#add-btn'; }, pass: true, doit: false,
        say: 'Pick out whatever you want!',
        pre: function(ctx){
          var away = function(){ if (ctx.pickedAt) ctx.away = true; }, back = function(){ if (ctx.away && !document.hidden){ ctx.away = false; ctx.backAt = Date.now(); } };
          var picked = function(e){ if (e.target.closest && e.target.closest('#add-files-btn')) { ctx.pickedAt = Date.now(); ctx.backAt = 0; } };
          document.addEventListener('visibilitychange', away); document.addEventListener('visibilitychange', back);
          addEventListener('blur', away); addEventListener('focus', back); document.addEventListener('click', picked, true);
          ctx.unlisten = function(){ document.removeEventListener('visibilitychange', away); document.removeEventListener('visibilitychange', back); removeEventListener('blur', away); removeEventListener('focus', back); document.removeEventListener('click', picked, true); };
        },
        wait: function(ctx){ return H().realTracks().some(function(t){ return !ctx.before[t.dbId]; }); },
        onTick: function(ctx){   // back from the picker with nothing picked
          if (ctx.backAt && Date.now() - ctx.backAt > 1500 && !H().realTracks().some(function(t){ return !ctx.before[t.dbId]; })){
            ctx.backAt = 0; ctx.pickedAt = 0; T.say('Changed your mind? No worries, just tap **Files** again when you\'re ready.');
          }
        },
        post: function(ctx){
          if (ctx.unlisten){ ctx.unlisten(); ctx.unlisten = null; }
          var h = H(), real = h.realTracks();
          ctx.added = real.filter(function(t){ return !ctx.before[t.dbId]; }).map(function(t){ return t.dbId; });
          ctx.target = ctx.added.length ? ctx.added[ctx.added.length - 1] : (real.length ? real[real.length - 1].dbId : null);
        } },
      { at: '#add-btn', face: 'proud',
        say: function(ctx){
          var n = (ctx.added || []).length, tail = 'each button in the import menu has its own job, so pick the one that fits what you\'re doing!';
          return n ? 'Great, you\'ve added your first song' + (n > 1 ? 's' : '') + '! We\'ll cover playing songs in a later tutorial. For now, just know this: ' + tail : 'Each button in the import menu has its own job, so pick the one that fits what you\'re doing!';
        },
        boxes: function(){ var out = []; document.querySelectorAll('#add-dropdown button[id]').forEach(function(b){ var i = ADD_INFO[b.id]; if (i && b.style.display !== 'none') out.push({ t: i[0], d: i[1] }); }); return out; } },
      { skip: function(ctx){ return !(ctx.added || []).length; }, at: function(ctx){ return rowOf(ctx.added[ctx.added.length - 1]); },
        say: 'See? Your song\'s right there in your library now.' },
      { at: listArea, face: 'wave', say: 'Let me tuck that away for a sec. I brought a few of my own to show you!',
        pre: async function(ctx){ await T.demo({ reveal: ctx.target }); } },
      { at: '#browse-row', say: 'Your library can be sorted into shelves! Flip between **Albums**, **Artists**, **Genres** and **Folders** to find things your way.' },
      { at: '#browse-row [data-browse="albums"]', say: 'Tap **Albums**!', wait: function(){ return browseOn('albums'); } },
      { at: listArea, free: true, face: 'excited', say: 'Every album gets its own spot, cover art and all! Tap one to see what\'s inside.' },
      { at: '#browse-row [data-browse="songs"]', say: 'Back to **All**!', wait: function(){ return browseOn('songs'); } },
      { at: '#sort-btn', say: 'Want things in a certain order? Hit **Sort** and line them up by title, artist or length!' },
      { at: '#sort-dropdown [data-sort="manual"] || #sort-btn', say: 'Pick **Manual order** to drag songs exactly where you want them.',
        pre: async function(){ if (!vis(find('#sort-dropdown', true))) click('#sort-btn'); await T.sleep(250); },
        post: function(){ if (vis(find('#sort-dropdown', true))) click('#sort-btn'); } },
      { skip: function(ctx){ return !ctx.target; }, face: 'shrug', say: 'Uh oh, where\'d your song go? Here\'s what we know about it:',
        boxes: function(ctx){ var h = H(), t = A().tracks()[h.indexOf(ctx.target)]; if (!t) return [];
          var art = t.artist === 'Unknown artist' ? '❓ Unknown' : t.artist === 'Video' ? '🎬 It\'s a video' : t.artist;
          return [{ t: 'Title', d: t.title }, { t: 'Artist', d: art }]; } },
      { skip: function(ctx){ return !ctx.target; }, at: '#track-search',
        say: function(ctx){ var t = A().tracks()[H().indexOf(ctx.target)] || {};
          if (t.artist === 'Unknown artist') return 'No artist? That\'s a clue! Search **unknown**.';
          if (t.artist === 'Video') return 'It\'s a video! Search **video**.';
          return 'Search the artist! Type **' + t.artist + '**.'; },
        wait: function(ctx){ return H().searchQuery().length > 0 && !!rowOf(ctx.target); },
        doit: function(ctx){ var t = A().tracks()[H().indexOf(ctx.target)] || {}; H().search(t.artist === 'Unknown artist' ? 'unknown' : t.artist === 'Video' ? 'video' : (t.artist || t.title)); } },
      { skip: function(ctx){ return !ctx.target; }, at: function(ctx){ return rowOf(ctx.target); }, face: 'excited', say: 'There it is!',
        pre: function(){ try { document.activeElement && document.activeElement.blur(); } catch(e){} } },
      { face: 'wave', say: 'I\'ll take my songs back now.', post: function(){ var h = H(); h.search(''); h.hideReal(false); h.removeDemo(); } }
    ] });

  // ---------- 2. Organizing ----------
  CH.push({ id: 'organising', name: 'Organizing', desc: 'Playlists, shuffling and doing lots at once',
    cleanup: function(ctx){ var a = A(); if (a && ctx.plBefore) plIds().forEach(function(id){ if (ctx.plBefore.indexOf(id) < 0) a.deletePlaylistQuiet(id); }); },
    steps: [
      { say: 'Welcome back! Let\'s get your library in shape.', face: 'happy', pre: async function(ctx){ await T.tab('Library'); ctx.plBefore = plIds(); } },
      { at: listArea, face: 'wave', say: 'Let me tuck yours away. We\'ll practice on mine!', pre: async function(){ await T.demo(); } },
      { at: '#playlist-view-select', say: 'This dropdown holds all your playlists! **All tracks** is everything, and every playlist you make shows up right here.' },
      { at: function(){ return T.demoRow(0); }, say: 'Hold a song.', wait: function(){ return H().selectMode(); },
        doit: function(ctx){ H().enterSelect(ctx.demoIds[0]); } },
      { at: function(){ return ['#select-bar'].concat(listArea()); }, free: true, face: 'excited', say: 'Now you\'re in select mode! Tap more songs to grab them, then pick what to do with them all at once.',
        boxes: [{ t: '⏭ Play next', d: 'Plays right after this song' }, { t: '➕ Queue', d: 'Lines them up at the end' }, { t: '🗂️ Playlists', d: 'Add them to a playlist, or make a new one' },
          { t: '📂 Move to…', d: 'Move them to another playlist' }, { t: '✏️ Rename', d: 'Give them better names' }, { t: '🖼️ Cover', d: 'Pick a picture for them' },
          { t: '🎧 To MP3', d: 'Make an MP3 copy' }, { t: '🗑 Delete', d: 'Remove them from the app' }] },
      { at: '#select-bar [data-act="playlist"]', pass: true, say: 'Tap **Playlists** and make a new one!',
        wait: function(ctx){ return plIds().some(function(id){ return ctx.plBefore.indexOf(id) < 0; }); },
        doit: function(ctx){ var a = A(), pl = a.createPlaylist('Bloopy\'s Picks'); ctx.demoIds.forEach(function(id){ a.addToPlaylist(id, pl.id); }); H().exitSelect(); H().render(); } },
      { at: '#playlist-view-select', face: 'proud', say: 'Your very own playlist! Find it any time in the dropdown up top.',
        pre: async function(){ await T.closeLayers(); } },
      { at: '#pl-shuffle-btn', say: 'Now tap the shuffle button.', wait: function(){ var m = find('#pl-shuffle-menu', true); return m && !m.hidden; } },
      { at: '#pl-shuffle-menu', say: 'Three ways to shuffle! Play it shuffled, mix the playlist itself, or make a shuffled copy and keep the original.',
        post: function(){ var m = find('#pl-shuffle-menu', true); if (m && !m.hidden) click('#pl-shuffle-btn'); } },
      { at: '#rename-artists-btn', say: 'Messy artist names? Tap 🏷️ to fix them all in one go!' },
      { skip: function(){ return !T.NATIVE; }, at: '#found-row || #browse-row', say: 'When new music lands on your phone, a **New on this phone** row pops up right here.' },
      { face: 'happy', say: 'All done! Your songs are back, just how you left them.',
        post: function(ctx){ var a = A(); plIds().forEach(function(id){ if (ctx.plBefore.indexOf(id) < 0) a.deletePlaylistQuiet(id); }); ctx.plBefore = plIds(); var h = H(); h.hideReal(false); h.removeDemo(); } }
    ] });

  // ---------- 3. Playing ----------
  CH.push({ id: 'playing', name: 'Playing', desc: 'The player, its buttons and a secret wheel',
    steps: [
      { say: 'Let\'s make some noise! I\'ll lend you my songs again.', face: 'excited', pre: async function(){ await T.tab('Library'); await T.demo(); } },
      { at: function(){ return T.demoRow(0); }, say: 'Tap any song.', wait: function(){ return T.playingDemo(); } },
      { face: 'excited', at: '#viz-wrap', say: 'This is the player! This is where you {{Press Play!}}', pre: async function(){ await T.openPlayer(); } },
      { at: ['#prev-btn', '#play-btn', '#next-btn'], say: 'The big ones in the middle! **Play**, **skip back** and **skip ahead**.' },
      { at: ['#shuffle-btn', '#repeat-btn'], free: true, say: '**Shuffle** on the left, **Repeat** on the right. Keep tapping Repeat: loop everything, loop just this song, or stop when this one ends!' },
      { at: '#seek-row', free: true, say: 'Drag the bar to jump anywhere in the song.' },
      { at: '#vol-row || #volume', free: true, say: 'Volume\'s right below.' },
      { at: '#viz-wrap', face: 'excited', say: 'Now for a secret! **Hold your finger still** anywhere and a wheel of shortcuts pops up around it. Slide to one and let go!' },
      { at: '#viz-wrap', say: 'Your turn. Hold!', doit: false, wait: function(){ return vis(find('#hold-wheel', true)); } },
      { at: '#pl-back', say: 'Now close the player.', wait: function(){ return !T.playerOpen() && !vis(find('#hold-wheel', true)); } },
      { at: '#pl-mini', say: 'Your song keeps playing down here in the mini-player! Tap it to jump back in.' },
      { face: 'wave', say: 'I\'ll take these back now.' }
    ] });

  // ---------- 4. Player tools ----------
  CH.push({ id: 'tools', name: 'Player tools', desc: 'Speed, loops, clips and the sleep timer', restore: true,
    cleanup: function(){ if (find('#ab-clear', true)) click('#ab-clear'); },
    steps: [
      { say: 'Time for the fun stuff! Borrowing my songs again.', face: 'excited', pre: async function(){ await T.tab('Library'); await T.demo(); } },
      { at: viaPlayer('#speed-btn'), say: 'Tap a song, then tap the **speed** button.', onTick: autoOpenPlayer,
        wait: function(){ return vis(find('#speed-dropdown', true)); }, doit: function(){ doViaPlayer('#speed-btn'); } },
      { at: '#speed-dropdown', free: true, face: 'excited', say: 'This is speed! You can speed up or slow down, from **0.10x** to **10x**!' },
      { at: '#speed-preset-seg', free: true, say: 'Try the presets! **Slowed + reverb**, **Nightcore**, and **Normal** to bring it back.' },
      { at: function(){ var c = find('#speed-song-remember', true); return c ? (c.closest('label') || c.parentElement) : null; }, free: true, say: 'Tap **Remember for this song** and it\'ll always play like this.' },
      { at: '#ab-loop-btn', say: 'Love one part? The **A-B loop** plays it on repeat!',
        pre: async function(){ if (vis(find('#speed-dropdown', true))) click('#speed-btn'); await T.sleep(200); } },
      { at: '#ab-set-a', say: 'Tap **Set A** at the start…',
        pre: async function(){ if (!vis(find('#ab-dropdown', true))) click('#ab-loop-btn'); await T.sleep(250); },
        wait: function(){ var t = find('#ab-a-time', true); return t && /\d/.test(t.textContent); } },
      { at: '#ab-set-b', say: '…and **Set B** at the end.', wait: function(){ var t = find('#ab-b-time', true); return t && /\d/.test(t.textContent); },
        doit: function(){ var m = document.querySelector('audio#audio'); try { if (m) m.currentTime = Math.min((m.duration || 24) - 1, m.currentTime + 4); } catch(e){} setTimeout(function(){ click('#ab-set-b'); }, 200); } },
      { at: '#ab-ramp || #ab-dropdown', say: 'Learning a song? Set it to **Practice** and it starts slow, then speeds up a little every loop!' },
      { at: '#cutter-btn', say: 'Want to keep that part? **Trim** it and save it as its own clip!',
        pre: async function(){ if (find('#ab-clear', true)) click('#ab-clear'); if (vis(find('#ab-dropdown', true))) click('#ab-loop-btn'); await T.sleep(200); } },
      { at: '#sleep-btn', say: 'Trying to sleep, but don\'t want a song or podcast playing all night? Set a **sleep timer**!' },
      { at: '#extras-btn', say: 'Your extras live here! **Bookmarks** save your spot, **Chapters** split long tracks, and **Lyrics** sing along with you.' },
      { face: 'wave', say: 'I\'ll take these back now.', post: function(){ T.closePlayer(); } }
    ] });

  // ---------- 5. Sound ----------
  CH.push({ id: 'sound', name: 'Sound', desc: 'Equalizer, boost, DJ effects and more', restore: true,
    steps: [
      { say: 'Let\'s tune things up! My songs again.', face: 'happy', pre: async function(){ await T.tab('Library'); await T.demo(); } },
      { at: viaPlayer('#menu-btn'), say: 'Play a song, then open the **menu**.', onTick: autoOpenPlayer,
        wait: T.menuOpen, doit: function(){ doViaPlayer('#menu-btn'); } },
      { at: '#eq-bands', face: 'excited', say: 'This is the **Equalizer**! Each slider is a slice of sound, from deep bass on the left to sparkly highs on the right.' },
      { at: '#eq-bands', free: true, say: 'Drag one up. Hear it?' },
      { at: '#eq-preset-row', free: true, say: 'Not sure where to start? Pick a **preset**!' },
      { at: function(){ var c = find('#eq-override-toggle', true); return c ? (c.closest('label') || c.parentElement) : null; }, say: 'You can also set the EQ for just this one song.' },
      { at: '#boost-section || #boost-btn', say: 'Too quiet? **Volume boost** pushes past the normal max, for everything or just this song.' },
      { at: '#fx-section || #fx-btn', free: true, face: 'excited', say: 'Now the fun part. **DJ effects!** Bass boost, reverb, echo, distortion and more. Turn the knobs and go wild!' },
      { at: '#fx-reset-btn', free: true, say: '**Reset** brings it all back.' },
      { at: '#spatial-btn', say: 'Wearing headphones? **Headphone space** makes it sound like the music\'s all around you!' },
      { skip: function(){ return !find('#cast-btn', true) || find('#cast-btn', true).offsetParent === null; }, at: '#cast-btn', say: 'Got a TV or speaker? **Cast** sends your music straight to it!' },
      { skip: function(){ return !T.NATIVE; }, at: '#vlc-open-btn', say: 'File acting weird? Open it in **VLC**. It plays just about anything.' },
      { face: 'wave', say: 'I\'ll take these back now.', post: function(){ T.closePlayer(); } }
    ] });

  // ---------- 6. Video ----------
  function gestureLine(){
    var g = {}; try { g = JSON.parse(localStorage.getItem('playerGestureSettings')) || {}; } catch(e){}
    if (g.gesturesEnabled === false || g.gesturePreset === 'minimal') return 'Your hands can do the work here! Gestures are off right now, but you can switch them on in Settings.';
    if (g.gesturePreset === 'oneHanded') return 'Your hands do the work here! **Tap** the sides to skip songs, **double-tap** them to skip 10 seconds, and **swipe** sideways to jump 30.';
    if (g.gesturePreset && g.gesturePreset !== 'standard') return 'Your hands do the work here! **Tap**, **swipe** and **pinch** to control your video, just the way you set it up.';
    return 'Your hands do the work here! **Double-tap** the sides to skip 10 seconds, **swipe up or down** for volume, and **pinch** to zoom.';
  }
  CH.push({ id: 'video', name: 'Video', desc: 'Gestures, subtitles, filters and more', restore: true,
    avail: function(){ return window.MediaRecorder && HTMLCanvasElement.prototype.captureStream ? '' : 'Needs video recording, which this browser doesn\'t have'; },
    steps: [
      { say: 'Lights, camera… I brought a video this time!', face: 'excited',
        pre: async function(ctx){ await T.tab('Library'); ctx.vidP = T.Demo.video(); } },
      { at: function(){ return T.demoRow(0); }, say: 'Tap it.', wait: function(){ return T.playingDemo(); }, onTick: autoOpenPlayer,
        pre: async function(ctx){
          var blob = await ctx.vidP, art = await T.Demo.cover('#1b1440', '#3a1030', 'Bloopy TV'), h = H();
          if (!blob){ ctx.novid = true; return; }
          ctx.demoIds = h.addDemo([{ blob: blob, kind: 'video', title: 'Bloopy TV', artist: 'Bloopy', album: 'Bloopy TV', genre: 'Comedy', width: 640, height: 360, duration: 4.5, art: art }]);
          h.hideReal(true);
        } },
      { at: '#video-tools', say: 'Videos get their own toolbar! Everything you need is right on top.', pre: async function(){ await T.openPlayer(); } },
      { at: '#video-wrap', say: gestureLine },
      { at: '#video-wrap', free: true, say: 'Try a double-tap!' },
      { say: 'You can change every gesture in Settings.' },
      { at: '#subtitle-btn', say: 'Need subtitles? Tap **CC** to load them, then fix their timing, size and color until they\'re just right.' },
      { at: '#filter-btn', say: 'Give your video a new look with **filters**!' },
      { at: '#pip-btn', say: 'Want to keep watching while you do something else? **Picture-in-picture** pops it into a little floating window!' },
      { at: '#to-audio-btn', say: 'Only care about the sound? Switch to **audio** and it keeps your place. Great for music videos and podcasts!' },
      { at: ['#fullscreen-btn', '#rotate-btn'], say: 'Go **fullscreen** and **rotate** whenever you like.' },
      { at: '#upscale-btn', say: 'Video looking rough? The menu has **Picture enhance** to sharpen it up and **Motion smoothing** for buttery playback.',
        pre: async function(){ await T.openMenu(); T.scrollTo('#upscale-btn'); await T.sleep(250); } },
      { face: 'wave', say: 'I\'ll take this back now.', post: function(){ T.closePlayer(); } }
    ] });

  // ---------- 7. Look & layout ----------
  CH.push({ id: 'look', name: 'Look & layout', desc: 'Colors, backgrounds, Layout Studio, visualizers', restore: true,
    cleanup: function(){ try { if (window.PPStudio) PPStudio.close(); } catch(e){} if (window.PPCustomize) PPCustomize.close(); },
    steps: [
      { say: 'Time to make it yours!', face: 'excited', pre: async function(ctx){ var h = document.documentElement; ctx.noHead = h.classList.contains('bl-nohead'); h.classList.remove('bl-nohead'); await T.tab('Library'); await T.demo(); T.playDemo(0); await T.sleep(300); await T.openPlayer(); } },
      { at: function(){ return T.menuOpen() ? '#customize-btn' : '#menu-btn'; }, say: 'Open the menu and tap **Customize**.',
        onTick: function(ctx){ if (T.menuOpen() && !ctx.sc){ ctx.sc = 1; T.scrollTo('#customize-btn'); } },
        wait: function(){ return vis(find('#pp-customize', true)); },
        doit: async function(){ await T.openMenu(); T.scrollTo('#customize-btn'); await T.sleep(200); click('#customize-btn'); } },
      { at: '#pp-customize .cz-grid', say: 'Every screen has its picture here. Tap one to change that screen, right on the screen itself!' },
      { at: '#pp-customize .cz-quick', say: '**Style** has the colors, fonts and backgrounds. Paint every part of the app with a **color**, a **gradient**, or one of your own **pictures**.',
        pre: async function(){ T.scrollTo('#pp-customize .cz-quick'); await T.sleep(250); } },
      { at: '#pp-customize [data-type="oled"]', pre: async function(){ PPCustomize.open('style'); click('#pp-customize [data-p="bg"]'); await T.sleep(250); T.scrollTo('#pp-customize [data-type="oled"]'); await T.sleep(250); }, say: 'Got an OLED screen? **OLED black** makes it deep, true black, and saves battery too!' },
      { at: '#customize-button-color-row', free: true, say: 'Change the **button color** to match.' },
      { at: '#ls-edbar', face: 'excited', say: 'This is **Layout Studio**! Every screen is made of parts, and you choose how each one looks.',
        pre: async function(){ PPCustomize.close(); await T.sleep(250); await T.closeLayers(); try { PPStudio.open(); } catch(e){} await T.sleep(500); } },
      { at: '#ls-edbar [data-lb="presets"] || #ls-edbar', say: 'Pick a **preset** for a whole new look in one tap, then tweak any part you like.' },
      { at: '#viz-style-seg || #viz-sens-btn', free: true, say: 'Watch your music move with a **visualizer**! Pick one!',
        pre: async function(){ try { PPStudio.close(); } catch(e){} await T.sleep(300); await T.openMenu(); if (!vis(find('#viz-style-seg', true))) click('#viz-sens-btn'); await T.sleep(200); T.scrollTo('#viz-style-seg'); await T.sleep(250); } },
      { say: 'Even the little things are yours: **progress bar**, **thumbnails**, **loading screens**, all of it!', pre: async function(){ await T.closeLayers(); } },
      { say: 'Messed up? **Reset** is always right there.' },
      { face: 'wave', say: 'I\'ll put everything back. Come back any time to make it yours!' }
    ] });

  // ---------- 8. Home & widgets ----------
  CH.push({ id: 'home', name: 'Home & widgets', desc: 'Build your own Home screen', restore: true,
    steps: [
      { say: 'Let\'s build your Home!', face: 'excited', pre: async function(){ await T.tab('Library'); } },
      { at: '#pl-tabbar [aria-label="Home"]', say: 'Tap **Home**.', wait: function(){ return tabOn('Home'); } },
      { at: '#pl-home .pw-zone || #pl-home', say: 'This is your Home screen! Everything here is a **widget**, and you can move, resize or swap out every single one.' },
      { at: '#pl-home .pw-zone || #pl-home', free: true, say: '**Hold** an empty spot.', wait: function(){ return document.body.classList.contains('pw-editing'); },
        doit: function(){ if (window.__ppPwEdit) window.__ppPwEdit('home'); } },
      { say: 'You\'re in edit mode! **Tap** a widget to change it, **hold** and drag to move it, and pull its corners to resize.' },
      { at: '.pw-add-big', pass: true, say: 'Tap **+** to add one.', wait: function(){ return vis(find('#pw-sheet', true)); } },
      { top: true, say: 'Over 50 widgets to pick from!', pre: async function(){ T.pass(); },
        boxes: [{ t: '🎵 Music', d: 'Now playing, lyrics, stems, mood dial' }, { t: '🕒 Time', d: 'Clocks, countdowns, calendar, stopwatch' }, { t: '🧰 Tools', d: 'To-do, battery, focus timer' },
          { t: '🌀 Fidgets', d: 'Spinners, bubbles, switches' }, { t: '🎲 Toys', d: 'Beat pad, guess the song, Bloopy pet' }, { t: '🖼️ Your pictures', d: 'Spin them, bounce them, flip them' }] },
      { top: true, say: 'Pick one!', pre: async function(){ T.pass(); }, doit: false, wait: function(){ return !vis(find('#pw-sheet', true)); } },
      { say: 'Want more room? Make a whole new **page** and fill it however you like!' },
      { say: 'The player has a widget strip too. Put your favorites right under your music!' },
      { face: 'wave', say: 'I\'ll put everything back. Come back any time to make it yours!' }
    ] });

  // ---------- 9. AI tools ----------
  var noAI = function(){ return window.PPVocals ? '' : 'The smart features aren\'t in this version'; };
  CH.push({ id: 'ai', name: 'AI tools', desc: 'Stems, tagging, lyrics and smart playlists', avail: noAI,
    cleanup: function(ctx){ if (ctx.noHead) document.documentElement.classList.add('bl-nohead'); if (vis(find('#ppv-panel', true))) click('#ppv-x'); },
    steps: [
      { say: 'Now for the smart stuff! My songs again.', face: 'excited', pre: async function(){ await T.tab('Library'); await T.demo(); } },
      { say: 'Everything here runs right on your phone. Your music never leaves it!' },
      { at: viaPlayer('#ppv-btn', true), say: 'Open the menu and tap **Stems**.', onTick: function(ctx){ autoOpenPlayer(ctx); if (T.menuOpen() && !ctx.sc){ ctx.sc = 1; T.scrollTo('#ppv-btn'); } },
        wait: function(){ return vis(find('#ppv-panel', true)); }, doit: function(){ doViaPlayer('#ppv-btn', true); } },
      { at: '#ppv-panel', face: 'excited', say: '**Stems** splits any song into its parts: vocals, drums, bass and the rest. Turn each one up, down or off!' },
      { at: function(){ return T.byText('#ppv-panel', /^Split current track$/, 'button'); }, say: 'Try it on one of your songs later. Mute the vocals and it\'s instant karaoke!' },
      { at: '#ppv-libhost', say: '**Tagging** listens to your songs and works out their genre, mood, instruments, tempo and key. Then you can search by any of them!',
        pre: async function(){ if (vis(find('#ppv-panel', true))) click('#ppv-x'); await T.sleep(200); await T.tab('Library'); },
        boxes: [{ t: 'Genre', d: 'Pop' }, { t: 'Mood', d: 'Happy · Bouncy' }, { t: 'Instruments', d: 'Synth · Drums · Bass' }, { t: 'Tempo & key', d: '118 BPM · C major' }] },
      { say: 'No lyrics? Let it **listen** and write them out for you, timed to the music! Need them in another language? **Translate** them!' },
      { at: '#ppv-smart || #ppv-libhost', say: '**Smart playlists** build themselves from your tags. Workout, chill, party… and they update as you add songs!' },
      { face: 'wave', say: 'I\'ll take these back now.' }
    ] });

  // ---------- 10. Meet Bloopy ----------
  CH.push({ id: 'bloopy', name: 'Meet Bloopy', endName: 'me', desc: 'Chat, voice, skins, and me!', avail: noAI,
    cleanup: function(ctx){ if (ctx.noHead) document.documentElement.classList.add('bl-nohead'); if (vis(find('#ppv-panel', true))) click('#ppv-x'); },
    steps: [
      { face: 'excited', say: 'Wait… you\'ve been listening to me this whole time and I never properly said hi! I\'m **Bloopy**!',
        pre: async function(ctx){ var h = document.documentElement; ctx.noHead = h.classList.contains('bl-nohead'); h.classList.remove('bl-nohead'); await T.tab('Library'); await T.demo(); T.playDemo(0); await T.sleep(300); await T.openPlayer(); await T.openMenu(); T.scrollTo('#ppv-btn'); click('#ppv-btn'); await T.until(function(){ return vis(find('#ppv-panel', true)); }, 2000); } },
      { at: '#ppv-mrow .ppv-ball || #ppv-mrow', say: 'Tap me any time to chat. Ask me to play something, make a playlist, split a song, or just tell you a joke!' },
      { at: '#ppv-mrow || #ppv-panel', pass: true, say: 'Try asking for a vibe!' },
      { say: 'Rather talk? Switch on my **voice** and just say my name!' },
      { at: '#ppv-mrow .ppv-ball || #ppv-mrow', free: true, face: 'happy', say: 'I\'m fun to play with too! **Hold** me for a pet, or **flick** me and watch me bounce!' },
      { at: '#ppv-mrow .ppv-ball || #ppv-mrow', free: true, face: 'excited', say: 'Go on, flick me!' },
      { face: 'proud', say: 'Like my look? I\'ve got **skins**! Red\'s my favorite, though.' }
    ] });

  // ---------- 11. Pendulum ----------
  var alarmN = function(){ try { return (JSON.parse(localStorage.getItem('ppAlarmsV2')) || []).length; } catch(e){ return 0; } };
  CH.push({ id: 'pendulum', name: 'Pendulum', desc: 'Alarms that wake you with music, and a focus timer', restore: true,
    avail: function(){ return T.LITE ? 'Not in Lite mode' : ''; },
    steps: [
      { at: '#pl-tabbar [aria-label="Pendulum"]', say: 'Tick tock! Tap the **Pendulum** tab.', wait: function(){ return tabOn('Pendulum'); },
        pre: async function(ctx){ await T.tab('Library'); ctx.alarms = alarmN(); } },
      { at: '.ppp-h', face: 'excited', say: 'This is Press Play Pendulum! Set your alarms over here. Here\'s how!', pre: async function(){ click('.ppd-sw [data-pend="alarms"]'); await T.sleep(200); } },
      { at: '[data-ppa="add"]', say: 'Tap **+** for a new alarm.', wait: function(){ return !!find('.ppa-ed'); } },
      { at: '.ppa-ed', say: 'Pick a time, pick the days, then pick what wakes you up: one **song**, or a bunch **shuffled**!' },
      { at: '.ppa-ed', face: 'happy', say: 'With a gentle rise, your song wakes up just like you!' },
      { say: function(){ return T.NATIVE ? 'Your alarm rings even when the app is closed. Snooze or stop it right from the alarm screen.' : 'Your alarm rings while the app is open. Snooze or stop it right from the alarm screen.'; } },
      { at: '.ppd-sw [data-pend="pomo"]', say: 'Now tap **Pomodoro**.', wait: function(){ var b = find('.ppd-sw [data-pend="pomo"]', true); return !!(b && b.classList.contains('on')); },
        pre: async function(){ var d = find('.ppa-ed [data-ppa="done"]'); if (d) click(d); await T.sleep(250); window.scrollTo(0, 0); } },
      { at: '.ppd-sw', face: 'excited', say: 'Need to get stuff done? The **Pomodoro** timer has you focus for 25 minutes, then take a 5 minute break.' },
      { say: 'It can start your music when you focus and fade it out for breaks!' },
      { say: 'Write down what you\'re working on, and see how today and this week went. Keep your **streak** going!' },
      { skip: function(ctx){ return alarmN() <= ctx.alarms; }, say: 'I\'ll clear that test alarm for you.' }
    ] });

  // ---------- 12. Games ----------
  var GAME_TAGS = { obby: 'Build a course, then beat it.', nebula: 'Stir a field of light with your fingers.', toque: 'Hunt, fight and bond with the spirits of the wild.',
    weaponball: 'Pick your balls and watch them fight it out.', anteup: 'Play poker hands to beat ten antes.', lastcard: 'Match colors and numbers. Be first to empty your hand.',
    blob: 'Turn-based blob battles with silly weapons.', bastion: 'Send troops in and knock down the towers.', kitchen: 'Cook every order before the clock runs out.',
    cube: 'Tap to dash through stages of monsters.', rhythm: 'Play the drums, vocals, piano or bass of your own split songs.', beats: 'Turn your songs into fighters. Their best moments are the moves.', campaign: 'Run your tabletop campaign: fights, party, cards and dice.' };
  CH.push({ id: 'games', name: 'Games', desc: 'A whole arcade, built in',
    steps: [
      { at: '[data-pp-games]', say: 'Playtime! Tap the **Games** button up here.', pre: async function(){ await T.tab('Home'); },
        wait: function(){ return vis(find('#pp-games', true)); } },
      { at: '#pp-games', top: true, face: 'excited', say: 'A whole arcade, built right in! Thirteen games and counting.',
        boxes: function(){ var out = []; document.querySelectorAll('#pp-games .ppg-card[data-game]').forEach(function(c){ var id = c.getAttribute('data-game'), img = c.querySelector('img');
          out.push({ t: (c.textContent || '').trim().replace(/\s+/g, ' ').replace(GAME_TAGS[id] || '\u0000', '').trim().slice(0, 24) || id, d: GAME_TAGS[id] || '', img: img ? img.src : '' }); }); return out; } },
      { at: '#pp-games .ppg-card[data-game="rhythm"]', say: '**Stem Jam** plays along with your own music! Each thumb takes a side.' },
      { at: '#pp-games .ppg-card[data-game="beats"]', say: '**Beat Buddies** turns your songs into fighters. Type a lyric and that moment becomes a move. Then go on tour and catch more songs!' },
      { say: 'Your music keeps playing while you play, unless a game has its own soundtrack.' },
      { face: 'happy', say: 'Pick one whenever you\'re ready!' }
    ] });

  // ---------- 13. XP & rewards ----------
  CH.push({ id: 'xp', name: 'XP & rewards', desc: 'Levels, ranks, the shop and streaks',
    steps: [
      { at: '#ppxp-badge-slot', face: 'excited', say: 'Every song you play earns you **XP**!', pre: async function(){ await T.tab('Settings'); var b = find('.pp-sg-on .pp-sg-back'); if (b) click(b); await T.sleep(250); } },
      { at: '#ppxp-badge-slot', say: 'Level up to climb the **ranks** and unlock new looks and perks!' },
      { at: '[data-go="fun"]', say: 'Spend your **grooves** in the **shop** on XP boosts and more!' },
      { face: 'happy', say: 'Come back every day to keep your **streak** going!' }
    ] });

  // ---------- 14. Settings & backups, and the finale ----------
  CH.push({ id: 'settings', name: 'Settings & backups', desc: 'Find any setting, keep your stuff safe',
    steps: [
      { face: 'excited', say: 'Last stop: **Settings**!', pre: async function(){ await T.tab('Settings'); var b = find('.pp-sg-on .pp-sg-back'); if (b) click(b); await T.sleep(250); } },
      { at: '#pp-sg-q', say: 'Can\'t find something? **Search** for it!' },
      { at: '.pp-sg-list', say: 'Everything else is sorted into groups. Tap one to open it!' },
      { at: '[data-go="data"]', say: 'Keep your stuff safe! **Back up** your library and progress right here.' },
      { at: '[data-go="priv"]', say: 'Want to stay offline? **Privacy** has a switch for everything that goes online.' },
      { at: '#ppxp-quiz-open-row', face: 'excited', say: 'Think you know it all? Prove it! Pass the **Playmedia quiz** for a permanent XP boost!',
        pre: async function(){ click('[data-go="fun"]'); await T.sleep(350); T.scrollTo('#ppxp-quiz-open-row'); await T.sleep(250); } },
      { at: '#pp-tut-entry || #tutorial-section', crown: true, face: 'proud', say: 'That\'s the end! Go **here** to find us again.',
        pre: async function(){ var b = find('.pp-sg-on .pp-sg-back'); if (b) click(b); await T.sleep(300); click('[data-go="about"]'); await T.sleep(350); var e = find('#pp-tut-entry', true) || find('#tutorial-section', true); if (e) e.scrollIntoView({ block: 'center' }); } }
    ] });
});
