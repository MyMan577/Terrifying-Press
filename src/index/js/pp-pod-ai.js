// PressPod's AI tools: stems, lyrics, tags, summaries, clean copies, Mashup, Sound Search and Bloopy on the small screen.
// The switch is Settings > Features > AI in PressPod (ppExtra('podai')); while it is off nothing here is on the menus.
// Everything presses the app's own controls (the stems panel, Tags, Whisper, #ppm, Bloopy's chat) and reads their status
// line, so models, choices and results are the same in both. What this phone or this copy of the app does not have has no row.
// One thing runs at a time: JOB says what, the view 'job' shows it, and tick() (about once a second) sees when it is done.
(function(){
  'use strict';
  if (!window.PPPod || !window.PPPod.kit) return;
  var K = window.PPPod.kit, $ = K.$, L = K.LISTS, D = K.DIALS, go = K.go, sw = K.sw, say = K.say, push = K.push, top = K.top, esc = K.esc, song = K.song, T = K.T;
  function on(){ return !window.ppExtra || window.ppExtra('podai'); }
  function has(id){ return !window.ppExtra || window.ppExtra(id); }        // a feature that is off in the whole app is off here too
  function txt(id){ var e = $(id); return e ? e.textContent.trim() : ''; }
  function set(id, v){ var e = $(id); if (e && e.value !== v){ e.value = v; e.dispatchEvent(new Event('change', { bubbles:true })); } }
  function row(name, act, side){ return { name:name, side:side || '', act:act }; }
  function playing(){ var t = song(); if (!t) say('Play a song first'); return t; }
  function info(s, name){ push('text', K.wrap(s), name); }

  // ---------- what is running ----------
  var JOB = null;
  function heavy(){ var k = window.PPVocals && PPVocals._kit; return !!(k && k.heavy()); }
  function working(){ return !!(($('ppv-go') || {}).disabled || ($('ppv-tag') || {}).disabled || heavy()); }
  function busy(){ return JOB ? JOB.busy() : working(); }
  function status(){ if (JOB && JOB.text) return JOB.text(); var s = $('ppv-sst'), l = s && s.querySelector('.ppv-stt'); return ((l || s || {}).textContent || '').trim(); }
  function percent(){ var m = /(\d+)\s*%/.exec(status()), b = JOB && JOB.all && document.querySelector('.ppv-bar-tag i'); return b ? Math.round(parseFloat(b.style.width) || 0) : m ? Math.min(100, +m[1]) : -1; }
  function check(){ return document.querySelector('.rv-done'); }           // a split asks about parts it was not sure of
  // name: what the screen calls it. o.go starts it, o.then(ok) shows what came out, o.busy / o.text where it is not the stems panel's.
  function run(name, o){
    if (busy()){ say('One thing at a time'); return push('job', null, 'Running now'); }
    var j = JOB = { name:name, then:o.then, all:o.all, busy:o.busy || working, text:o.text, fail:o.fail };
    push('job', null, name);
    try { o.go(); } catch(e){ JOB = null; K.back(); say('That did not work'); return; }
    K.render(); setTimeout(function(){ if (JOB === j) tick(); }, 50);
  }
  function done(){
    var j = JOB, s = status(), bad = j.fail ? j.fail() : /^(Error|Stalled)/.test(s), here = top().id === 'job'; JOB = null;
    if (here) K.stack().pop();
    if (bad){ s = s.replace(/^Error:\s*/, ''); if (here) info(s, j.name); else say(j.name + ': ' + s.slice(0, 70)); }
    else if (here && j.then) j.then();
    else say(j.name + ' is done');
    if (!K.stack().length) push('main');
    K.render();
  }
  function tick(){
    if (JOB && !JOB.busy()) done();
    var M = window.PPStemMix, t = song(); if (M && M.on() && (!t || M.forId() !== t.dbId)) M.stop(false, true);   // another song: its parts are not these
    if (mash && (!window.PPPod.on() || !K.stack().some(function(e){ return e.id === 'mashup'; }))){ mash = false; window.PPMashup.close(); }
    if (face && (!window.PPPod.on() || !K.stack().some(function(e){ return e.id === 'face'; }))){ face = false; var x = document.querySelector('#ppv-chat [data-a="x"]'); if (x) x.click(); }
  }
  K.XV.job = { turn:function(){}, press:function(){ var c = check(); if (c){ c.click(); say('Using the best guess'); } else K.back(); }, html:function(){
    var b = !!JOB || busy(), p = b ? percent() : -1, c = check();
    return '<div class="pod-col" style="padding:12px 14px;text-align:center;font-size:24px;line-height:1.05"><div>' + (c ? 'It was not sure about some parts' : esc(JOB ? JOB.name : b ? 'Working' : 'Nothing is running')) + '</div><div style="font-size:84px;line-height:66px">' + (c ? '?' : !b ? '--' : p < 0 ? '...' : p + '%') + '</div>' + K.bar(b ? Math.max(0, p) : 0) +
      '<div style="font-size:20px;height:42px;overflow:hidden;overflow-wrap:anywhere">' + esc(c ? 'You can check them one by one in the normal app' : b ? status().slice(0, 110) : '') + '</div><div data-tap="go">' + (c ? 'Center: use the best guess' : 'Center: go on listening') + '</div></div>'; } };
  K.EXT.tick = tick;
  K.EXT.tag = function(){ if (!on() || top().id === 'job' || !busy()) return ''; var p = percent(); return '<span style="flex:none;margin-left:auto;font-size:20px">' + (check() ? 'AI ?' : 'AI ' + (p < 0 ? '...' : p + '%')) + '</span>'; };

  // ---------- the menu ----------
  // A list of the app's own (a select) as a screen of its own: what is on is marked
  function choose(name, id){ var s = $(id), o = s && s.options[s.selectedIndex]; return o ? go(name, 'aipick', id, clean(o.textContent).slice(0, 15)) : null; }
  function clean(s){ s = s.replace(/^(Accuracy|Tag):\s*/, ''); return s.replace(/^\u2713\s*/, '').replace(/\s*[(:~].*$/, '').trim() || s.trim(); }
  L.aipick = function(id){ var s = $(id); return s ? [].filter.call(s.options, function(o){ return !o.disabled && !o.hidden; }).map(function(o){ var m = /~?\s?[\d.]+\s?[MG]B/.exec(o.textContent); return row(clean(o.textContent), function(){ set(id, o.value); K.back(); }, o.selected ? 'On' : m ? m[0].trim() : ''); }) : []; };
  K.EXT.rows = function(){ return on() ? [go('AI tools', 'ai')] : []; };
  K.EXT.more = function(x, here){ return !on() ? [] : here ? [go('AI tools', 'ai')] : x.stem || !has('stems') || !window.__ppSplitTrack ? [] : [go('Split into parts', 'split', x.dbId)]; };
  function parts(t){ return window.PPStemMix && t ? PPStemMix.has(t) : []; }
  L.ai = function(){
    var t = song(), n = parts(t).length, l = [];
    if (busy()) l.push(go('Running now', 'job', null, percent() < 0 ? '...' : percent() + '%'));
    if (document.querySelector('#ppv-chat .ch-i')) l.push(row('Bloopy', bloopy, '>'));
    if (has('stems') && window.__ppSplitTrack) l.push(go('Split into parts', 'split'), row('Stem mixer', function(){ if (!playing()) return; if (n) push('stems', null, 'Stem mixer'); else { push('split', null, 'Split into parts'); say('Split this song first'); } }, n ? n + ' parts' : '>'));
    if ($('ppv-wgo')) l.push(go('Write lyrics', 'write'));
    if (window.ppLyTr && ppLyTr.engines().length) l.push(row('Translate lyrics', function(){ if (playing()) push('translate', null, 'Translate'); }, '>'));
    if ($('ppv-tag')) l.push(go('Tag songs', 'tags'));
    if ($('ppv-sumgo')) l.push(go('Song summary', 'summary'));
    if ($('ppv-clgo')) l.push(go('Clean copy', 'clean'));
    if (has('mashup') && window.PPMashup) l.push(row('Mashup', function(){ if (song() && K.playing()) K.click('play-btn'); PPMashup.open(); mash = true; push('mashup', null, 'Mashup'); }, '>'));
    if ($('ppv-mk')) l.push(go('Smart playlists', 'smartpl'));
    if ($('ppv-simgo')) l.push(go('More like this', 'similar'));
    if (window.PPSound) l.push(row('Describe a sound', sound, '>'));
    return l;
  };
  K.EMPTY.ai = 'Still starting. Try again soon';

  // ---------- stems ----------
  function byId(id){ return T().find(function(x){ return x.dbId === id; }); }
  L.split = function(id){
    var t = id ? byId(id) : song(), b = [].slice.call(document.querySelectorAll('#ppv-stems input'));
    return [row(t ? t.title : 'Play a song first', function(){ if (t) say(t.title); }, ''), choose('Model', 'ppv-model'), b.length ? go('Parts', 'splitparts', null, b.filter(function(x){ return x.checked; }).length + ' of ' + b.length) : null,
      row('Start', function(){ if (!t) return say('Play a song first'); if (!b.some(function(x){ return x.checked; }) && b.length) return say('Pick a part first');
        run('Splitting', { go:function(){ window.__ppSplitTrack(t); }, then:function(){ if (t === song() && parts(t).length) push('stems', null, 'Stem mixer'); else say('Split. The parts are in the Library'); } }); }, '>')];
  };
  L.splitparts = function(){ return [].map.call(document.querySelectorAll('#ppv-stems input'), function(c){ return K.onoff(c.value, c.checked, function(){ c.click(); }); }); };
  L.stems = function(){
    var M = window.PPStemMix, p = parts(song()); if (!M || !p.length) return [];
    return [go('Levels', 'mix', 'stems')].concat(M.presets.map(function(x){ var is = M.on() && p.every(function(k){ return Math.abs(M.level(k) - x[2][k]) < 0.01; }); return row(x[1], function(){ if (M.on()) Object.keys(x[2]).forEach(function(k){ M.set(k, x[2][k]); }); else M.start(x[2]); }, is ? 'On' : ''); }),
      M.on() ? [row('Back to the song', function(){ M.stop(true); })] : []);
  };
  K.EMPTY.stems = 'This song is not split yet';
  K.MIX.stems = { lo:0, hi:20, title:'Stem mixer', get keys(){ return parts(song()); }, get names(){ return this.keys.map(this.full, this); }, full:function(i){ var k = typeof i === 'string' ? i : this.keys[i], r = window.PPStemMix.roles.find(function(x){ return x[0] === k; }); return r ? r[1] : ''; },
    fmt:function(v){ return v ? v * 5 + '%' : 'Muted'; }, get:function(){ return this.keys.map(function(k){ return Math.round(PPStemMix.level(k) * 20); }); }, set:function(i, v){ var k = this.keys[i]; if (!k) return; PPStemMix.set(k, v / 20); if (!PPStemMix.on()) PPStemMix.start(); } };
  K.EXT.play = function(){
    if (mash && K.stack().some(function(e){ return e.id === 'mashup'; })){ K.click('ppm-play'); K.render(); return true; }
    var M = window.PPStemMix; if (!M) return false;
    if (M.on()){ M.stop(true); K.render(); return true; }
    if (top().id === 'stems' || (top().id === 'mix' && top().arg === 'stems')){ M.start(); K.render(); return true; }
    return false;
  };

  // ---------- lyrics ----------
  L.write = function(){ return [choose('Model', 'ppv-wsize'), choose('Language', 'ppv-wlang'), choose('Accuracy', 'ppv-wacc'), sw('Voice only', 'ppv-wclean'),
    row('Start', function(){ if (playing()) run('Writing lyrics', { go:function(){ set('ppv-wtask', 'transcribe'); K.click('ppv-wgo'); }, then:words }); }, '>'),
    $('ppv-wtime') ? row('Time each word', function(){ if (playing()) run('Timing the words', { go:function(){ K.click('ppv-wtime'); }, then:words }); }, '>') : null]; };
  function words(){ var t = song(); if (t && t.kind === 'video') say('Subtitles added'); else push('lyrics'); }
  var trTo = '', trBy = ''; try { trTo = localStorage.getItem('ppvTrLang') || ''; trBy = localStorage.getItem('ppPodTr') || ''; } catch(e){}
  L.translate = function(){
    var t = song(), R = window.ppLyTr; if (!t) return [];
    if (t.kind === 'video') return [choose('Into', 'sub-tr-lang'), choose('Translator', 'sub-tr-eng'), K.buttons('Show', document.querySelectorAll('#sub-tr-mode-row button')),
      row('Start', function(){ var b = $('sub-tr-go'); if (!b || b.disabled) return say('This video has no subtitles'); run('Translating', { go:function(){ b.click(); }, busy:function(){ return b.disabled; }, text:function(){ return txt('subtitle-status'); }, fail:function(){ return false; }, then:function(){} }); }, '>')];
    var E = R.engines(); if (!E.length) return [];
    var e = E.find(function(x){ return x[0] === trBy; }) || E[0], l = R.langs.find(function(x){ return x[0] === trTo; }) || R.langs[0];
    return [go('Into', 'trlang', null, l[1]), K.choice('Translator', E.map(function(x){ return x[1]; }), e[1], function(v){ trBy = E.find(function(x){ return x[1] === v; })[0]; try { localStorage.setItem('ppPodTr', trBy); } catch(x){} }),
      row('Start', function(){
        if (!window.__ppLyrics.has(t.dbId)) return say('This song has no lyrics yet');
        var s = 'Starting', live = true, err = '';
        run('Translating', { busy:function(){ return live; }, text:function(){ return err || s; }, fail:function(){ return !!err; }, then:function(){ if (song() === t) push('lyrics'); },
          go:function(){ R.run(t.dbId, { to:l[0], eng:e[0], status:function(x){ s = x; } }).then(function(n){ if (n === 0) err = 'It was not started.'; }, function(x){ err = String(x && x.message || x); }).then(function(){ live = false; tick(); }); } });
      }, '>'),
      R.changed(t.dbId) ? row('Original words', function(){ if (R.back(t.dbId)) say('The original is back'); }, 'Put back') : null];
  };
  L.trlang = function(){ return window.ppLyTr.langs.map(function(x){ return row(x[1], function(){ trTo = x[0]; try { localStorage.setItem('ppvTrLang', trTo); } catch(e){} K.back(); }, x[0] === (trTo || 'en') ? 'On' : ''); }); };

  // ---------- tags, summary, clean copy ----------
  function tagsOf(t){ return window.PPVocals && PPVocals.tagLine ? PPVocals.tagLine(t.dbId) : ''; }
  L.tags = function(){
    var t = song(), stop = $('ppv-stop'), all = JOB && JOB.all;
    return [all && stop ? row('Stop', function(){ stop.click(); say('Stops after this song'); }) : null,
      row('This song', function(){ if (playing()) run('Tagging', { go:function(){ set('ppv-scope', 'cur'); K.click('ppv-tag'); }, then:function(){ info(txt('ppv-tags') || 'Tagged', 'Tags'); } }); }, t && tagsOf(t) ? 'Tagged' : '>'),
      row('All songs', function(){ run('Tagging all songs', { all:true, go:function(){ set('ppv-scope', 'all'); K.click('ppv-tag'); }, then:function(){ info(status(), 'Tags'); } }); }, '>'),
      t && tagsOf(t) ? row('Show its tags', function(){ info(tagsOf(t).split(/\s+/).filter(function(w, i, a){ return a.indexOf(w) === i; }).join(', '), 'Tags'); }, '>') : null,
      sw('Whole song', 'ppv-deep'), sw('Moods', 'ppv-moods'), sw('Tag while idle', 'ppv-bg')];
  };
  L.summary = function(){
    var t = song(), s = t && window.PPVocals && PPVocals.summary ? PPVocals.summary(t.dbId) : '';
    return [s ? row('Read it', function(){ info(s, t.title); }, '>') : null, row(s ? 'Make a new one' : 'Make one', function(){ if (playing()) run('Song summary', { go:function(){ K.click('ppv-sumgo'); }, then:function(){ info(txt('ppv-sumout') || 'Done', t.title); } }); }, '>'), choose('Length', 'ppv-sumlen'), choose('Style', 'ppv-sumstyle')];
  };
  L.clean = function(){ return [sw('Play clean copies', 'ppv-clon'), choose('Bad words', 'ppv-clstyle'), sw('Mild words too', 'ppv-clmild'),
    row('Make a copy', function(){ if (playing()) run('Clean copy', { go:function(){ K.click('ppv-clgo'); }, then:function(){ info(txt('ppv-clout') || 'Done', 'Clean copy'); } }); }, '>')]; };

  // ---------- playlists and songs that sound alike ----------
  L.smartpl = function(){
    return [row('Make the ones that are on', function(){ if (![].some.call(document.querySelectorAll('#ppv-smart input'), function(c){ return c.checked; })) return say('Switch one on first'); if (busy()) return say('Wait until the AI is done'); K.click('ppv-mk'); info((txt('ppv-lib') || 'Done') + '\n\nThey are in Music, Playlists.', 'Smart playlists'); }, '>')]
      .concat([].map.call(document.querySelectorAll('#ppv-smart input'), function(c){ return K.onoff((c.parentNode.textContent || c.value).trim(), c.checked, function(){ c.click(); }); }), [sw('Keep them up to date', 'ppv-live'), sw('Mixes for you', 'ppv-lmix')]);
  };
  L.similar = function(){ return [choose('Alike in', 'ppv-sim'), row('Play', function(){ if (playing()) run('More like this', { go:function(){ K.click('ppv-simgo'); }, then:function(){ push('now'); } }); }, '>')]; };
  function sound(){
    var S = window.PPSound; S.ready().then(function(ok){ if (ok) push('hearing', null, 'Describe a sound'); else push('note', 'soundget'); }, function(){ say('That did not work'); });
  }
  K.NOTES.soundget = ['Find by sound', 'An AI on your phone listens to your songs. It is a one-time download of about 330 MB.', 'Download', function(){
    var s = 'Starting', live = true, err = '', p = 0; K.stack().pop();
    run('Sound Search', { busy:function(){ return live; }, text:function(){ return err || s + ' ' + Math.round(p * 100) + '%'; }, fail:function(){ return !!err; }, then:function(){ push('hearing', null, 'Describe a sound'); },
      go:function(){ PPSound.install(function(m, f){ s = String(m).replace(/\s*\d+\s*%/, ''); p = f || 0; }).then(function(){ PPSound.hearAll(true); }, function(e){ err = String(e && e.message || e); }).then(function(){ live = false; tick(); }); } });
  }];
  var found = [], asked = '';
  L.hearing = function(){ if (!window.PPSound) return [];
    var s = PPSound.state();
    return [row('Say what you want', function(){ K.ask('sound', 'Describe a sound'); }, '>'), s.left || s.on ? row(s.on ? 'Listening to songs' : 'Listen to my songs', function(){ PPSound.hearAll(!s.on); }, s.on ? s.left + ' left' : s.left + ' new') : null].concat(found.length ? K.songs(found) : []);
  };
  K.ASK.sound = function(q){ asked = q; found = []; say('Looking'); PPSound.look(q).then(function(l){ if (asked !== q) return; found = l; if (l.length){ if (top().id === 'hearing') top().sel = PPSound.state().left || PPSound.state().on ? 2 : 1; K.render(); } else say('It has not heard your songs yet'); }, function(){ say('That did not work'); }); };

  // ---------- Mashup: the app's own (#ppm), out of sight ----------
  var mash = false;
  [['mashv', 'ppm-vvol', 'The singing'], ['mashb', 'ppm-bvol', 'The music']].forEach(function(x){ D[x[0]] = { lo:0, hi:1, step:0.05, fmt:function(v){ return Math.round(v * 100) + '%'; }, note:x[2], get:function(){ return +($(x[1]) || {}).value || 0; }, set:function(v){ K.slide($(x[1]), v); } }; });
  D.mashr = { lo:0.5, hi:2, step:0.01, fmt:function(v){ return (+v).toFixed(2) + 'x'; }, note:'How fast it is sung', get:function(){ return +($('ppm-rate') || {}).value || 1; }, set:function(v){ K.slide($('ppm-rate'), v); } };
  D.mashn = { lo:-8, hi:30, step:0.05, fmt:function(v){ return (+v).toFixed(2) + 's'; }, note:'When the singing starts', get:function(){ return +($('ppm-nudge') || {}).value || 0; }, set:function(v){ K.slide($('ppm-nudge'), v); } };
  L.mashup = function(){
    var m = $('ppm-main'); if (!m) return [];
    if (m.style.display === 'none') return [row('Split a song first', function(){ push('split', null, 'Split into parts'); }, '>')];
    return [choose('Voice of', 'ppm-voc'), choose('Music of', 'ppm-back'), row(txt('ppm-play') || 'Play', function(){ K.click('ppm-play'); }), K.dial('Voice volume', 'mashv'), K.dial('Music volume', 'mashb'), K.dial('Voice starts', 'mashn'), K.dial('Voice speed', 'mashr'),
      row('Line up the beats', function(){ K.click('ppm-align'); say('Finding the beat'); }), row(txt('ppm-save') || 'Save as a song', function(){ K.click('ppm-save'); })];
  };

  // ---------- Bloopy: his own chat, out of sight; its newest answer and its buttons are shown here ----------
  var face = false, pickAt = 0, lastSaid = '', BALL = 'M5 0h6v1h2v1h1v1h1v2h1v6h-1v2h-1v1h-1v1h-2v1H5v-1H3v-1H2v-1H1v-2H0V5h1V3h1V2h1V1h2z', LOOK = 'M4 5h2v4H4zM10 5h2v4h-2zM4 11h1v1h6v-1h1v2h-1v1H5v-1H4z';
  function bloopy(){ var M = window.PPModules; if (M && !M.isOn('bloopy')) return push('note', 'bloopyoff'); face = true; pickAt = 0; push('face', null, 'Bloopy'); }
  K.NOTES.bloopyoff = ['Bloopy is off', 'Switch him on to ask for music in words. He then also has his button in the normal app.', 'Switch on', function(){ window.PPModules.set('bloopy', true); K.stack().pop(); bloopy(); }];
  function said(){
    var m = document.querySelectorAll('#ppv-chat .ch-l > .ch-m'), l = [], i;
    for (i = m.length - 1; i >= 0 && !(m[i].classList.contains('me') && l.length) && l.length < 4; i--) if (m[i].classList.contains('bot')) l.unshift(m[i].textContent.trim());
    return l.join('\n') || 'Hi! What do you want to hear?';
  }
  function choices(){ var a = document.querySelectorAll('#ppv-chat .ch-l > .ch-a'), b = a.length ? a[a.length - 1].querySelectorAll('button') : []; return [{ name:'Say something', act:function(){ K.ask('bloopy', 'Bloopy'); } }].concat([].filter.call(b, function(x){ return !x.disabled && x.textContent.trim(); }).map(function(x){ return { name:x.textContent.trim(), act:function(){ x.click(); } }; })); }
  K.ASK.bloopy = function(q){ var i = document.querySelector('#ppv-chat .ch-i input'), s = document.querySelector('#ppv-chat [data-a="send"]'); if (!i || !s) return say('That did not work'); pickAt = 0; i.value = q; s.click(); };
  function lines(){ return K.wrap(said(), K.wide() ? 44 : 25); }
  function lineFit(){ return K.wide() ? 7 : 6; }
  K.XV.face = { size:26,
    turn:function(d, e){ e.sel = K.lim(e.sel + d, 0, Math.max(0, lines().length - lineFit())); },
    skip:function(d){ var n = choices().length; pickAt = (pickAt + d + n) % n; },
    press:function(){ var c = choices(); (c[pickAt] || c[0]).act(); pickAt = 0; },
    tap:function(i){ pickAt = i; this.press(); },
    html:function(e){
      var s = said(); if (s !== lastSaid){ if (s.indexOf(lastSaid) !== 0) e.sel = 0; lastSaid = s; }                       // (an answer that is still being written stays where it is)
      var l = lines(), n = lineFit(), c = choices(); pickAt = Math.min(pickAt, c.length - 1); e.sel = K.lim(e.sel, 0, Math.max(0, l.length - n));
      return '<div style="flex:1 1 0;min-height:0;display:flex;flex-direction:column"><div style="flex:1 1 0;min-height:0;padding:10px 10px 4px;display:flex;gap:10px"><svg width="64" height="64" viewBox="0 0 16 16" role="img" aria-label="Bloopy" shape-rendering="crispEdges" style="flex:none"><path fill="var(--pi)" d="' + BALL + '"></path><path fill="var(--pl)" d="' + LOOK + '"></path></svg>' +
        '<div style="flex:1 1 0;min-width:0;font-size:22px;line-height:27px;overflow:hidden">' + l.slice(e.sel, e.sel + n).map(function(x){ return '<div style="height:27px;white-space:nowrap">' + (esc(x) || '&nbsp;') + '</div>'; }).join('') + '</div></div>' +
        (l.length > n ? '<div style="padding:0 10px;font-size:18px;line-height:18px;text-align:right">' + (e.sel + n < l.length ? 'Scroll for more' : 'The end') + '</div>' : '') +
        '<div data-tap="x:' + pickAt + '" class="pod-2 pod-on" style="flex:none;height:40px;padding:0 10px;align-items:center;font-size:25px"><span class="pod-cut">' + esc(c[pickAt].name) + '</span><span style="flex:none;font-size:20px">' + (c.length > 1 ? (pickAt + 1) + '/' + c.length + ' >>' : '') + '</span></div></div>';
    } };
  K.VIEWS.job = K.VIEWS.face = 1;
  K.NAMES.ai = 'AI tools'; K.NAMES.job = 'Running now';
  window.PPPodAI = { on:on, busy:busy, tick:tick };
  if (window.PPPod.on()) K.render();
})();
