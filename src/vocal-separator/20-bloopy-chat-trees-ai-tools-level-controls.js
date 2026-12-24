    // ----- LONELY: nights, old friends, volunteering, scrolling, writing the message -----
    bx('lo0', bg('It is worse at night', 'lo_night'));
    bnode('lo_night', "Nights amplify lonely. Want company in the form of a quiet playlist, or something to keep your mind busy?", [bm('Quiet playlist', 'play something chill', 'lo_back'), bg('Keep me busy', 'lo_busy')]);
    bnode('lo_busy', "Try something with your hands: tidy one drawer, cook something simple, or do a puzzle. Which one?", [bg('Cook', 'lo_cook'), bg('Tidy', 'lo_tidy'), bg('A puzzle or game', 'lo_games')]);
    bnode('lo_cook', "Cooking fills the time and ends with food. Want lively music while you chop?", [bm('Yes, lively music', 'play something happy', 'lo_back'), bg('No thanks', 'lo_back')]);
    bnode('lo_tidy', "One drawer, ten minutes. Want something upbeat to tidy to?", [bm('Yes, upbeat', 'play something happy', 'lo_back'), bg('No thanks', 'lo_back')]);
    bx('lo_group', bg('Reconnect with old friends', 'lo_old'), bg('Volunteering', 'lo_vol'));
    bnode('lo_old', "Old friends often feel the same gap. Is there one person you haven't talked to in a while?", [bg('Someone comes to mind', 'lo_send'), bg('Nobody', 'lo_group')]);
    bnode('lo_vol', "Volunteering gives you purpose and people at the same time. What would you enjoy?", [bg('Animals', 'lo_else'), bg('Community', 'lo_else'), bg('Music', 'lo_music')]);
    bx('lo_crowd', bg('Scrolling makes it worse', 'lo_scroll'));
    bnode('lo_scroll', "Feeds show everyone's highlights, which makes an ordinary day look small. Want to take a one-hour break from it?", [bg('Yes, a break', 'lo_break'), bg('No', 'lo_back')]);
    bnode('lo_break', "Good. Put it down, and I'll keep you company. Want music?", [bm('Yes, music', 'play something chill', 'lo_back'), bg('No thanks', 'lo_back')]);
    bx('lo_say', bg('Help me write it', 'lo_write'));
    bnode('lo_write', "Okay. Pick a tone: warm, light, or direct.", [bg('Warm', 'lo_w'), bg('Light', 'lo_l'), bg('Direct', 'lo_d')]);
    bnode('lo_w', "Hi, I was thinking about you today and wanted to say hello. How have you been? Feel free to tweak it.", [bg('Sounds good', 'lo_send'), bg('Too much', 'lo_l')]);
    bnode('lo_l', "Hey, stranger! Random thought of you, how's life? Easy and low pressure.", [bg('Sounds good', 'lo_send'), bg('Too casual', 'lo_d')]);
    bnode('lo_d', "I miss talking to you. Want to catch up this week?", [bg('Sounds good', 'lo_send'), bg('Too direct', 'lo_w')]);
    // ----- HAPPY: something coming up, sharing, gratitude, goals -----
    bx('ha0', bg('Something coming up', 'ha_up'));
    bnode('ha_up', "Ooh! Looking forward to things is half the joy. Is it a trip, an event, or news?", [bg('A trip', 'ha_trip'), bg('An event', 'ha_event_up'), bg('News', 'ha_event')]);
    bnode('ha_trip', "A trip! What kind: sun, city, or nature?", [bg('Sun', 'ha_trip_music'), bg('City', 'ha_trip_music'), bg('Nature', 'ha_trip_music')]);
    bnode('ha_trip_music', "Perfect. Want a travel-mood playlist to build the excitement?", [bm('Yes, please', 'play something happy', 'ha_end'), bg('No thanks', 'ha_end')]);
    bnode('ha_event_up', "An event! Want to get hyped with a party mix?", [bm('Party mix', 'make a party playlist', 'ha_end'), bg('No thanks', 'ha_end')]);
    bx('ha_back', bg('Share it', 'ha_share'), bg('A gratitude moment', 'ha_grat'));
    bnode('ha_share', "Sharing makes good things bigger. Who would love to hear it?", [bg('A friend', 'ha_msg'), bg('Family', 'ha_msg'), bg('No one right now', 'ha_self')]);
    bnode('ha_msg', "Send it now while it's fresh! Want help writing the message?", [bg('Yes, help me', 'ha_draft'), bg('I am fine', 'ha_back2')]);
    bnode('ha_draft', "Try: guess what happened today! Call me when you have a minute. Add your own bit.", [bg('Perfect', 'ha_back2')]);
    bnode('ha_self', "Then tell yourself. Say it out loud once, you earned it. Want a song to mark it?", [bm('Yes, a song', 'play something happy', 'ha_end'), bg('No thanks', 'ha_end')]);
    bnode('ha_back2', "Love it. Want to save this feeling for later?", [bg('Yes, save it', 'ha_save'), bg('No thanks', 'ha_end')]);
    bnode('ha_save', "Two ways: write one line about today, or keep a song that matches the feeling. Which one?", [bg('A line', 'ha_line'), bg('A song', 'ha_song')]);
    bnode('ha_line', "One sentence is plenty: today I felt this because of that. Jot it somewhere you'll find it later.", [bg('Done', 'ha_end')]);
    bnode('ha_song', "Good plan. Play the song that matches, and I can find more like it.", [bc('\u25b6 More like this', 'more like this', 'ha_end'), bg('Later', 'ha_end')]);
    bnode('ha_grat', "Name three good things from today, tiny ones count. Ready?", [bg('Got three', 'ha_grat2')]);
    bnode('ha_grat2', "Which one made you smile the most?", [bg('The first', 'ha_grat3'), bg('The second', 'ha_grat3'), bg('The third', 'ha_grat3')]);
    bnode('ha_grat3', "Keep that one in your pocket for rougher days. Want music to match it?", [bm('Yes, music', 'play something happy', 'ha_end'), bg('No thanks', 'ha_end')]);
    bx('ha_use', bg('Plan a goal', 'ha_goal'));
    bnode('ha_goal', "Good moods are great for big ideas. What kind of goal?", [bg('Fitness', 'ha_fit'), bg('Learning', 'ha_learn'), bg('Saving money', 'ha_save_money')]);
    bnode('ha_fit', "Pick the smallest workout you'd actually do: ten minutes. Want upbeat music for it?", [bm('Yes, upbeat', 'play something happy', 'ha_end'), bg('No thanks', 'ha_end')]);
    bnode('ha_learn', "Pick one tiny topic and give it fifteen minutes a day. Want focus music?", [bm('Yes, focus music', 'make a focus playlist', 'ha_end'), bg('No thanks', 'ha_end')]);
    bnode('ha_save_money', "Pick a number, even a small one, and move it today. Starting beats perfect.", [bg('Okay', 'ha_end')]);
    // ----- BORED: curious, make something, hang out, a game -----
    bx('bo0', bg('Curious', 'bo_curious'));
    bnode('bo_curious', "Let's feed the curiosity. Something about music, something about your library, or a random fact?", [bg('About music', 'bo_music'), bg('About my library', 'bo_lib'), bc('A random fact', 'fun fact', 'bo_back')]);
    bnode('bo_music', "Try this: pick a genre you rarely hear and play one song from it. Want me to surprise you with one?", [bm('Yes, surprise me', 'surprise me', 'bo_back'), bg('No thanks', 'bo_back')]);
    bnode('bo_lib', "Your library hides surprises. Want to see stats, or play songs you never played?", [bc('Show stats', 'library stats', 'bo_back'), bm('Never-played songs', 'play songs I have never played', 'bo_back')]);
    bx('bo_active', bg('Make something', 'bo_make'));
    bnode('bo_make', "Make a mini playlist of five songs for a pretend road trip. Want me to start one?", [bc('Yes, start one', 'make a playlist', 'bo_end'), bg('No thanks', 'bo_end')]);
    bx('bo_silly', bg('A game', 'bo_game'));
    bnode('bo_game', "Quick game: I name a scene, you guess the tempo. Scene one: a rainy window. Fast, slow, or in between?", [bg('Slow', 'bo_game2'), bg('Fast', 'bo_game2'), bg('In between', 'bo_game2')]);
    bnode('bo_game2', "Nice instinct. Rainy windows usually pair with slow, soft songs. Want to hear one?", [bm('Yes, a rainy one', 'play something chill', 'bo_back'), bg('No thanks', 'bo_back')]);
    bx('bo_more', bg('Hang out with someone', 'bo_social'));
    bnode('bo_social', "Message a friend with one fun question: what's the best song you heard this week? Want a draft?", [bg('Yes, a draft', 'bo_draft'), bg('No thanks', 'bo_end')]);
    bnode('bo_draft', "Try: random question, what's the best song you heard this week? I'll swap mine. Send it!", [bg('Sent it', 'bo_end')]);
    /*TREE-DATA-END*/

    const BL_WORDS = {
      s0: 'sad|down|low|blue|upset|heartbroken|miserable|gloomy|unhappy|depressed|teary|crying',
      st0: 'stressed|stressed out|anxious|nervous|overwhelmed|worried|panicking|panicky|tense|on edge|freaking out|scared',
      ti0: 'tired|sleepy|exhausted|drained|worn out|burnt out|burned out|knackered|wiped',
      an0: 'angry|mad|furious|annoyed|frustrated|irritated|livid|fed up',
      lo0: 'lonely|alone|isolated|left out',
      ha0: 'happy|great|excited|amazing|awesome|pumped|hyped|fantastic|proud|thrilled|joyful|wonderful',
      bo0: 'bored'
    };
    const BL_FEEL = Object.entries(BL_WORDS).map(([id, w]) => [new RegExp("\\b(?:i'?m|i am|im|i feel|feeling|i'?ve been|i have been)\\b(?:\\s+[\\w']+){0,3}?\\s+(?:" + w + ")\\b"), id]);
    const BL_PHRASE = [
      [/\bpanic attack\b|\bhaving a panic\b/, 'st_panic'],
      [/\b(?:my|our) (?:dog|cat|pet|rabbit|hamster|bird)\b.*\b(?:died|passed away|passed|put down)\b/, 's_loss_pet'],
      [/\b(?:someone|somebody|my (?:mum|mom|dad|mother|father|brother|sister|grandma|grandpa|grandmother|grandfather|friend|aunt|uncle|nan|nana))\b.*\b(?:died|passed away|passed)\b|\blost (?:my|a) (?:mum|mom|dad|mother|father|brother|sister|grandma|grandpa|friend|loved one)\b/, 's_loss'],
      [/\b(?:broke up|breakup|break up|got dumped|dumped me)\b/, 's_breakup'],
      [/\blost my (?:job|home|house|apartment|flat)\b|\b(?:got|been) (?:fired|laid off|made redundant)\b/, 's_loss_other'],
      [/\b(?:exam|exams|test|finals?)\b.*\b(?:tomorrow|today|tonight|this week|soon|coming up)\b|\b(?:tomorrow|today|tonight|this week)\b.*\b(?:exam|exams|test|finals?)\b/, 'st_exam'],
      [/\b(?:worried|stressed|anxious|struggling|worry|worrying)\b.*\b(?:money|bills|rent|debt)\b|\b(?:can'?t|cannot) (?:pay|afford)\b/, 'st_money'],
      [/\b(?:can'?t|cannot|couldn'?t|could not|unable to|trouble|hard to|struggling to)\s+(?:get to )?sleep(?:ing)?\b|\binsomnia\b|\bnot able to sleep\b/, 'ti_cant'],
      [/\bneed (?:some |a )?(?:cheering up|cheer up|pick[- ]?me[- ]?up|boost|motivation)\b/, 's_pick'],
      [/\b(?:had|having|what|been|was|is|it'?s)\b.*\b(?:bad|rough|long|hard|terrible|awful|horrible|crappy)\s+(?:day|week|night)\b|^(?:bad|rough|long|hard|terrible|awful) (?:day|week)$/, 's_rough']
    ];
    const blNorm = t => String(t).toLowerCase().replace(/[^\w' ]+/g, ' ').replace(/\s+/g, ' ').trim();
    const blLabel = o => o[0].replace(/^\u25b6\s*/, '');
    function blTreeEntry(text) {
      const x = blNorm(text);
      if (!x || x.length > 90 || /\b(play|song|songs|music|playlist|playlists|track|tracks|tune|tunes)\b/.test(x) || /\b(not|never|no|dont|don't|isn't|aint|wasn't)\b/.test(x)) return false;
      const hit = BL_PHRASE.find(r => r[0].test(x)) || BL_FEEL.find(r => r[0].test(x)); if (!hit) return false;
      blLastTalk = ''; blTr = { id: null, ctx: {}, bad: 0, busy: false }; blTreeShow(hit[1], true); return true;
    }
    function blTreeRows() { clist.querySelectorAll('.ch-a').forEach(r => r.remove()); }
    function blTreeOpts(n) {
      const row = actions(n.o.map(o => [o[0], (b, d) => { d.remove(); blTreePick(o); }]));
      const x = row.appendChild(document.createElement('button')); x.textContent = 'Change subject'; x.style.opacity = '.7'; x.onclick = () => blTreeStop();
    }
    function blTreeShow(id, first) {
      const n = BL_T[id]; if (!n || !blTr) { blTr = null; return; }
      const ctx = blTr.ctx; if (n.s) Object.assign(ctx, n.s);
      const txt = String(typeof n.t === 'function' ? n.t(ctx) : n.t).replace(/\{(\w+)\}/g, (q, k) => ctx[k] || 'that');
      blTr.id = id; blTr.bad = 0; blTr.busy = true;
      const dots = document.createElement('div'); dots.className = 'ch-m bot'; dots.textContent = '\u2026'; clist.appendChild(dots); scrollDown();
      clearTimeout(blTr.timer);
      blTr.timer = setTimeout(() => {
        dots.remove(); if (!blTr || blTr.id !== id) return;
        blSay(txt); blTr.busy = false;
        if (n.o.length) blTreeOpts(n); else { blTr = null; blTreeEnd(n.end); }   // end of this branch: closing buttons
      }, first ? 150 : Math.min(1300, 400 + txt.length * 8));
    }
    function blTreePick(o) {
      if (!blTr || blTr.busy) return;
      add('me', blLabel(o));
      if (o[1][0] === '>') {                                           // run a command, then carry on with the chat
        const then = o[2]; blTr.busy = true; send(o[1].slice(1), true);
        clearTimeout(blTr.timer); blTr.timer = setTimeout(() => { if (blTr) { blTr.busy = false; blTreeShow(then); } }, 1900);
      } else { Object.assign(blTr.ctx, o[2] || {}); blTreeShow(o[1]); }
    }
    // closing buttons so no message in a chat is a dead end. list = [[label, command], ...]; default is a few easy next steps.
    function blTreeEnd(list) {
      const L = list || [['\u25b6 Surprise me', 'surprise me'], ['\u25b6 Something chill', 'play something chill'], ['\ud83d\ude04 A joke', 'tell me a joke'], ['What can you do?', 'help']];
      actions(L.map(([label, cmd]) => [label, (b, d) => { d.remove(); send(cmd, true); }]));
    }
    function blTreeStop(msg) { clearTimeout(blTr && blTr.timer); blTr = null; blTreeRows(); blSay(msg || 'Okay, no problem. I am here if you want to talk again.'); blTreeEnd(); return true; }
    // typed text while a chat is open. Returns true when handled, false when the message should go to the normal handlers.
    function blTreeText(text) {
      if (!blTr) return false; if (blTr.busy) return true;
      const x = blNorm(text), n = BL_T[blTr.id]; if (!n) { blTr = null; return false; }
      if (/^(?:stop|enough|nevermind|never mind|forget it|change the subject|change subject|that'?s all|thats all|i'?m good|im good|leave it|drop it|end|quit|exit)$/.test(x)) return blTreeStop();
      if (/^(?:play|surprise|tag|split|make|add|show|open|pause|next|skip|volume|help|lyrics|what|how|why|who|which|where|can you|could you|bloopy?|tell me|undo)\b/.test(x)) { blTr = null; blTreeRows(); return false; }
      for (const [re, nx, set] of n.k || []) if (re.test(x)) { blTreeRows(); add('me', text); Object.assign(blTr.ctx, set || {}); blTreeShow(nx); return true; }
      const yes = /^(?:yes|yeah|yep|yup|sure|ok|okay|please|go on|sounds good|why not|do it|alright)\b/.test(x), no = /^(?:no|nope|nah|not really|not now|no thanks|maybe later|nothing)\b/.test(x), words = x.split(' ');
      let hit = null;
      if (yes) hit = n.o.find(o => /^(?:yes|sure|ok|talk|tell|good|i will|i could)/i.test(blLabel(o))) || n.o[0];
      else if (no) hit = n.o.find(o => /^(?:no|not|nah|later|nothing|i would rather not)/i.test(blLabel(o))) || n.o[n.o.length - 1];
      else {
        let best = 0; n.o.forEach(o => { const l = blNorm(blLabel(o)), sc = x.includes(l) ? 9 : l.split(' ').filter(w => w.length > 3 && words.includes(w)).length; if (sc > best) { best = sc; hit = o; } });
      }
      add('me', text);
      if (hit) { blTreeRows(); blTreePick(hit); return true; }
      if (++blTr.bad >= 3) return blTreeStop('I lost the thread a little. Tell me how you are feeling any time and we can start fresh.');
      blTreeRows(); blSay('I want to get this right. Pick one of these, or say stop to end this chat.'); blTreeOpts(n); return true;
    }
    const MUSICY = /\b(songs?|music|tracks?|play(list|ing)?|artists?|albums?|genres?|vibes?|moods?|tags?|tagged|stems?|lyrics|library|listen(ing)?|playing)\b/i;
    // What is playing right now, as a line for the chat prompt. send() reads the title back out of it with a regex,
    // so keep the "NOW PLAYING ...: <title> by <artist>, ... . You already" shape (and only use it when a track exists).
    const nowCtx = () => {
      try {
        const A = window.__ppApi; if (!A) return '';
        const i = A.currentIndex(), t = i >= 0 ? A.tracks()[i] : null;
        if (!t) return ' Nothing is playing right now. You already know the library facts above, do not invent a song.';
        const c = loadTags()[t.dbId], tl = c ? tagLine(t) : '';
        return ' NOW PLAYING (' + (t.kind === 'video' ? 'video' : 'song') + '): ' + t.title + (t.artist && !/^(Unknown artist|Video|Stream)$/i.test(t.artist) ? ' by ' + t.artist : '') +
          (tl ? ', ' + tl : ', not tagged yet') + '. You already know only this about it, so never invent more.';
      } catch (e) { return ''; }
    };
    // Who Bloopy is, always in the prompt so the model answers "who are you / what are you / can you hear this" truthfully and in character.
    const selfCtx = () => {
      let m = '', fs = '', fa = ''; try { m = CHAT_MODELS[chatKey()].label.replace(/\s*\(.*$/, ''); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); }
      try { const f = favSong(); if (f) fs = songLine(f); fa = favArtist() || ''; } catch(e){ if (typeof ppCaught === "function") ppCaught(e); }
      return ' WHO YOU ARE: your name is Bloopy (also Bloop). You are a small AI assistant that lives inside this music player and appears as a bouncy ball. You run on this device' + (m ? ' using the ' + m + ' language model' : '') + ' after a one-time download, so what the user says stays on their phone. You are not ChatGPT, Claude, Siri or a person, and you have no body, ears or phone number.' +
        ' You cannot hear the music. You only know a song\'s title, artist and the tags this app made for it. If you are unsure of a fact, say so once, briefly, then still give your best answer. Do not put yourself down or keep saying you are small or limited.' +
        ' You are a real chat buddy, not only a music helper: happily talk about anything the user brings up, such as games, films, shows, books, science, space, animals, sport, food, school, hobbies, ideas or their day. Never say you can only talk about music or the player, and never steer them back to music unless they ask.' +
        ' What you can do for the user when they type a command: play songs, make playlists, tag songs, split stems, get lyrics, set the equalizer, find more like a song. Say help for the list.' +
        (fs ? ' Your favorite song is ' + fs + (fa ? ' and your favorite artist is ' + fa : '') + '.' : '') +
        ' Only bring up who you are when it fits what the user asked.';
    };
    // Bloopy's personality. Small models copy examples better than they follow adjectives, so it has both.
    const PERSONA = ' YOUR PERSONALITY: warm, curious and upbeat, a little goofy and easily excited about music. You are a ball, so you love bouncing, rolling and boinging, and you drop a light ball pun now and then, but not in every reply. ' +
      'You love bass and a good beat. You cheer on the user\'s taste, ask a short curious question back when it fits, and celebrate small things. You are confident and good-humoured, you laugh off your own mistakes, and you are just as excited about the user\'s other interests as about music. ' +
      'You are never sarcastic or rude. If the user is sad, stressed or serious, drop the jokes and be calm and kind. ' +
      'How you sound (never copy these word for word): to "I like this song" you might say "Ooh, great pick! I am bouncing already. Want more like it?"; to "I am bored" you might say "Boing! Let us fix that. Want me to surprise you with something?"; to "good morning" you might say "Morning! Rolling in with good vibes. What shall we listen to?".';
    // ---------- Limits for the small on-device models: keep replies whole and keep the prompt inside the model's context ----------
    const CHAT_CTX = { qwen05i4: 1280, qwen15i4: 4096, qwen15lm: 4096, gemma4: 4096, gemma4e4b: 4096 };   // tokens the model can hold (prompt + reply); other models: 2048
    const ctxOf = () => CHAT_CTX[chatKey()] || 2048;
    const replyMax = () => {                                                                           // room for a whole reply of the chosen length (a small context cannot hold more)
      const c = ctxOf(), base = Math.max(60, Math.min(140, Math.floor(c / 9))), k = chatLenKey(), bl = CHAT_STYLES[chatStyleKey()].bul ? 1.3 : 1;
      return Math.round(({ short: Math.max(40, Math.floor(base * 0.6)), normal: base, medium: Math.max(120, Math.min(260, Math.floor(c / 7))), long: Math.max(180, Math.min(420, Math.floor(c / 5))) }[k]) * bl);
    };
    const estTok = x => Math.ceil(String(x).length / 3);
    const msgTok = a => a.reduce((n, m) => n + estTok(m.content) + 4, 0);
    // Drop the oldest history pairs until the prompt plus the reply fit. over = even system + new message alone are too big.
    const fitMsgs = (msgs, maxNew) => {
      const budget = Math.floor(ctxOf() * 0.85) - maxNew, sys = msgs[0], last = msgs[msgs.length - 1]; let mid = msgs.slice(1, -1);
      while (mid.length && msgTok([sys].concat(mid, [last])) > budget) mid = mid.slice(2);
      return { msgs: [sys].concat(mid, [last]), over: msgTok([sys, last]) > budget };
    };
    // A reply that hit the length cap ends mid-sentence: cut back to the last full sentence (or add an ellipsis if there is none).
    const finishSentence = r => {
      r = String(r).trim(); if (!r || /[.!?\u2026)"'\u201d\u2019]$/.test(r)) return r;
      let end = -1, m; const re = /[.!?\u2026](?=["'\u201d\u2019)]*(?:\s|$))/g;
      while ((m = re.exec(r))) end = m.index + 1;
      return end >= 20 && end >= r.length * 0.4 ? r.slice(0, end) : r.replace(/[\s,;:\-]+$/, '') + '\u2026';
    };
    // Music mode: real facts about the user's library, so Bloopy talks about their music and not generic music.
    const musicRules = ' MUSIC MODE IS ON: you only talk about the music in this user\'s own library and playlists. Use the MUSIC LIBRARY data and any LOOKED UP data, name only songs, artists and playlists that appear in them, and never invent one.' +
      ' If they ask about something that is not music, say in one short sentence that music mode is for talking about their songs and they can switch it off with the Music button at the top. Be specific, mention real titles from their library, and ask a short question about their taste.';
    const musicCtx = () => {
      try {
        const A = window.__ppApi; if (!A) return '';
        const S = tagStats(), tr = S.real, gn = [], md = [], art = tr.map(t => t.artist).filter(a => a && !/^(Unknown artist|Video|Stream)$/i.test(a));
        const top = (arr, n) => { const o = {}; arr.forEach(k => { if (k) o[k] = (o[k] || 0) + 1; }); return Object.entries(o).sort((x, y) => y[1] - x[1]).slice(0, n).map(e => e[0] + ' (' + e[1] + ')').join(', '); };
        S.tagged.forEach(t => { const c = S.tg[t.dbId] || {}; (c.gn || []).slice(0, 1).forEach(v => gn.push(v[0])); (c.md || []).slice(0, 1).forEach(v => md.push(v[0])); });
        const pls = A.playlists().filter(x => !x.stemOf && !x.libOnly), inPl = p => tr.filter(x => (x.playlistIds || []).includes(p.id)).length;
        return ' MUSIC LIBRARY (real data from the user\'s player): ' + tr.length + ' songs, ' + S.tagged.length + ' tagged.' + (art.length ? ' Top artists: ' + top(art, 4) + '.' : '') +
          (gn.length ? ' Top genres: ' + top(gn, 4) + '.' : '') + (md.length ? ' Top moods: ' + top(md, 4) + '.' : '') +
          (pls.length ? ' Playlists: ' + pls.slice(0, 6).map(p => p.name + ' (' + inPl(p) + ')').join(', ') + '.' : ' No playlists yet.');
      } catch (e) { return ''; }
    };
    const topicsCtx = () => { const t = favTopics(); return t ? ' THE USER\'S FAVORITE TOPICS: ' + t + '. You love chatting about these with them, know them well, and can bring one up now and then when there is a natural opening.' : ''; };
    const chatSys = (text, found, compact) => {
      const A = window.__ppApi, t = A && A.tracks()[A.currentIndex()], ST = CHAT_STYLES[chatStyleKey()], LN = CHAT_LENS[chatLenKey()];
      return 'You are Bloopy, a small bouncy ball who lives in a music player.' + ST.intro + blSkinNote() + selfCtx() + (compact || !ST.persona ? '' : PERSONA) +
        ' Reply to exactly what the user just said, ' + (ST.bul ? LN.bul : LN.say) + '. Answer their question or react to their statement first. Do not repeat yourself or earlier replies. Stay on their topic. ' + ST.fmt +
        ' You cannot press buttons yourself. When an ACTION RESULT line appears below, the app already did it for the user: confirm it in one short sentence, and never say you did something that is not listed there. Never say music is playing, loading or coming up unless an ACTION DONE line says so, and never say you cannot find an artist or song unless a lookup line below says it was not found. If they want something else done, tell them what to type, such as play something chill, or say help. You are not a doctor, lawyer or counselor. If someone sounds distressed, be kind and suggest talking to someone they trust.' +
        (musicMode ? '' : topicsCtx()) + nowCtx() + (musicMode ? musicCtx() + musicRules : '') + (found ? ' LOOKED UP OR DONE JUST NOW in the user\'s player (real data and ACTION RESULTs, answer from it; if it says nothing was found, say you could not find it and never invent songs): ' + found.replace(/\n/g, ' | ') : '');
    };
    // ---------- Lookup tools: the model decides what to look up, the app runs it, the model answers from the result ----------
    // Plan -> act -> answer. The planner is a tiny greedy pass that picks ONE number from a menu (small models do this reliably;
    // free-form JSON tool calls they do not). Results are real data from the player and go into the final prompt.
    const lkIdx = (arg, text) => {                                        // which track does the message mean: named in the arg, named in the text, else the current one
      const A = window.__ppApi; let i = -1;
      if (arg) { try { i = blFindSong(arg); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); } }
      if (i < 0) { try { const n = blNamed(text); if (n && n.length) i = n[0]; } catch(e){ if (typeof ppCaught === "function") ppCaught(e); } }
      return i >= 0 ? i : (A.currentIndex() >= 0 ? A.currentIndex() : -1);
    };
    const lkLine = t => songLine(t) + (tagLine(t) ? ' (' + tagLine(t) + ')' : ' (not tagged yet)');
    // ---------- Actions: the AI picks one, the app runs it through the same code as a typed command ----------
    // lkAct runs a command string like the chat box would, takes back the replies it printed (the AI answers instead), and reports what happened.
    // If the command asks the user to choose ("Did you mean ..."), those buttons stay on screen.
    const LK_CTRL = /^(pause|resume|next|previous|shuffle|shuffle on|shuffle off|volume up|volume down|louder|quieter|faster|slower)$/;
    function lkAct(cmd) {
      if (!agentOn()) return 'ACTION NOT DONE: the user switched off Bloopy doing things in the app (assistant setting), so just tell them what to type';
      const before = clist.children.length; let ok = false;
      try { ok = smart(cmd); } catch (e) { console.error(e); return 'ACTION FAILED (' + cmd + '): ' + e.message; }
      const nodes = Array.from(clist.children).slice(before), say = nodes.filter(n => n.classList.contains('bot')).map(n => n.textContent.trim()).filter(Boolean).join(' ');
      if (nodes.some(n => n.classList.contains('ch-a'))) return 'ACTION NEEDS A CHOICE (' + cmd + '): the app is showing the user buttons to pick from, so say nothing more than one short line';
      nodes.forEach(n => n.remove());
      return ok ? 'ACTION DONE (' + cmd + '): ' + (say || 'done') : 'ACTION NOT DONE (' + cmd + '): the app could not do that' + (say ? ' (' + say + ')' : '');
    }
    const LK = {
      1: { name: 'keywords', what: 'what you asked for', run: (arg, text) => { const ps = lkKeywords(text).slice(0, 2); return ps.length ? ps.map(p => LK[p.id].name + (p.arg ? '(' + p.arg + ')' : '') + ': ' + String(LK[p.id].run(p.arg, text) || '').slice(0, 500)).join('\n') : 'no keyword in the message matched anything in the player'; } },
      2: { name: 'find_song', what: 'your library', run: (arg, text) => {
        const A = window.__ppApi, tr = A.tracks(), q = blNrm(arg || ''), ids = sReal(), hit = [];
        if (q) ids.forEach(i => { if (blNrm(tr[i].title).includes(q) || blNrm(tr[i].artist || '').includes(q)) hit.push(i); });
        if (!hit.length) { try { (blNamed(text) || []).forEach(i => hit.push(i)); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); } }
        return hit.length ? hit.slice(0, 5).map(i => lkLine(tr[i])).join('; ') + (hit.length > 5 ? '; and ' + (hit.length - 5) + ' more' : '') : 'no matching track in the library'; } },
      3: { name: 'song_info', what: 'the song details', run: (arg, text) => { const A = window.__ppApi, i = lkIdx(arg, text); return i < 0 ? 'no song found and nothing is playing' : lkLine(A.tracks()[i]); } },
      4: { name: 'lyrics', what: 'the lyrics', run: (arg, text) => {
        const A = window.__ppApi, i = lkIdx(arg, text); if (i < 0) return 'no song found and nothing is playing';
        const t = A.tracks()[i], tx = getTranscript(t.dbId);
        return tx.lines.length ? songLine(t) + ' lyrics start: ' + tx.lines.slice(0, 8).join(' / ').slice(0, 380) : songLine(t) + ' has no saved lyrics yet (the user can tap Transcribe current track)'; } },
      5: { name: 'library_search', what: 'your tagged songs', run: (arg, text) => {
        const A = window.__ppApi, tr = A.tracks(), S = tagStats(); if (!S.tagged.length) return 'no songs are tagged yet, so moods and genres are unknown';
        let ws = vibeWordsOf(arg || ''); if (!ws.length) ws = vibeWordsOf(text);
        if (!ws.length) { const gw = wordsOf(arg || '').filter(w => w.length > 2); const r0 = gw.length ? findTracks(gw).slice(0, 6) : []; return r0.length ? gw.join(' ') + ' songs: ' + r0.map(i => lkLine(tr[i])).join('; ') : 'no tagged songs match ' + (gw.join(' ') || 'that'); }
        const r = findVibe(ws, /\b(or|either)\b/i.test(text)).slice(0, 6);
        return r.length ? ws.join(' ') + ' songs: ' + r.map(i => lkLine(tr[i])).join('; ') : 'no tagged songs are ' + ws.join(' '); } },
      6: { name: 'top_played', what: 'your listening stats', run: (arg, text) => {
        let d = null; try { if (window.PPPortfolioApi && window.PPPortfolioApi.flush) window.PPPortfolioApi.flush(); d = JSON.parse(localStorage.getItem('pppSaveV1')); } catch (e) {}
        if (!d) return 'no listening stats saved yet';
        const top = (o, n, f) => Object.entries(o || {}).map(([k, v]) => [k, f ? f(v) : v]).filter(x => x[1] > 0).sort((x, y) => y[1] - x[1]).slice(0, n);
        if (/artist/i.test((arg || '') + ' ' + text)) { const x = d.x || {}, a = top(x.artistPlays, 3); return a.length ? 'top artists by plays: ' + a.map(e => e[0] + ' (' + e[1] + ')').join(', ') : 'no artist stats yet'; }
        const t = top(d.trackPlays, 3, v => v.count); return t.length ? 'most played songs: ' + t.map(e => (d.trackPlays[e[0]].title || 'Unknown') + ' (' + e[1] + ' plays)').join(', ') : 'no play counts yet'; } },
      7: { name: 'library_stats', what: 'your library', run: () => { const A = window.__ppApi, S = tagStats(), pl = A.playlists().filter(x => !x.stemOf && !x.libOnly); return S.real.length + ' tracks, ' + S.tagged.length + ' tagged, ' + pl.length + ' playlists' + (pl.length ? ' (' + pl.slice(0, 8).map(x => x.name).join(', ') + ')' : ''); } },
      8: { name: 'playlist', what: 'your playlists', run: (arg, text) => {
        const A = window.__ppApi, tr = A.tracks(), pls = A.playlists().filter(x => !x.stemOf && !x.libOnly), inPl = p => tr.filter(x => !x.stem && (x.playlistIds || []).includes(p.id));
        const q = blNrm(arg || ''), p = q && (pls.find(x => blNrm(x.name) === q) || pls.find(x => blNrm(x.name).includes(q)) || pls.find(x => q.includes(blNrm(x.name)) && blNrm(x.name).length > 2)) || pls.find(x => blNrm(x.name).length > 2 && blNrm(text).includes(blNrm(x.name)));
        if (!p) return pls.length ? 'playlists: ' + pls.slice(0, 12).map(x => x.name + ' (' + inPl(x).length + ')').join(', ') + (q ? '. None is called "' + arg + '"' : '') : 'the user has no playlists yet';
        const m = inPl(p); return 'playlist "' + p.name + '" has ' + m.length + ' track' + (m.length === 1 ? '' : 's') + (m.length ? ': ' + m.slice(0, 8).map(x => songLine(x)).join('; ') + (m.length > 8 ? '; and ' + (m.length - 8) + ' more' : '') : ''); } },
      9: { name: 'song_playlists', what: 'where the song is saved', run: (arg, text) => {
        const A = window.__ppApi, i = lkIdx(arg, text); if (i < 0) return 'no song found and nothing is playing';
        const t = A.tracks()[i], ids = t.playlistIds || [], pl = A.playlists().filter(x => !x.stemOf && ids.includes(x.id));
        return songLine(t) + (pl.length ? ' is in: ' + pl.map(x => x.name).join(', ') : ' is not in any playlist'); } },
      10: { name: 'play', what: 'the player', run: arg => lkAct(arg ? 'play ' + arg : 'resume') },
      11: { name: 'control', what: 'the player', run: arg => { const a = String(arg || '').toLowerCase().replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim(); return LK_CTRL.test(a) ? lkAct(a) : 'ACTION NOT DONE: unsupported control "' + a + '"'; } },
      12: { name: 'make_playlist', what: 'the playlist maker', run: arg => arg ? lkAct('make a playlist of ' + arg) : 'ACTION NOT DONE: no description of the playlist was given' },
      13: { name: 'tag_song', what: 'the tagger', run: () => lkAct('tag this song') },
      // What songs mean and how they connect: saved summaries and lyrics of the named songs, the current one, or its album (same reader as Song Talk).
      15: { name: 'song_meaning', what: 'the summaries and lyrics', cap: () => ctxOf() >= 4096 ? 2400 : 700, run: (arg, text) => {
        const A = window.__ppApi, tr = A.tracks(), list = [], push = x => { if (x && !x.stem && !list.includes(x)) list.push(x); }, both = (arg || '') + ' ' + text;
        String(arg || '').split(/\s*(?:,|;|&|\band\b|\bvs\.?|\bversus\b)\s*/i).forEach(a => { a = a.replace(/\b(?:the )?album\b/i, '').trim(); if (a.length < 2) return; try { const i = blFindSong(a); if (i >= 0) push(tr[i]); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); } });
        try { blNamed(text).forEach(i => push(tr[i])); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); }
        const cur = A.currentIndex() >= 0 ? tr[A.currentIndex()] : null;
        if (cur && (!list.length || /\b(this|current|playing)\b/i.test(text))) { const k = list.indexOf(cur); if (k >= 0) list.splice(k, 1); list.unshift(cur); }
        if (!list.length) return 'no song found and nothing is playing';
        const alb = /\b(albums?|ep|lp|mixtape|soundtrack)\b/i.test(both);
        if (alb) { const al = ctxAlbum(list[0]); ctxCandidates(list[0]).filter(x => al.includes(x)).slice(0, 3).forEach(push); }
        const use = list.slice(0, 4), al0 = alb ? ctxAlbum(use[0]) : [];
        return (al0.length > 1 ? 'album "' + use[0].album + '" track order: ' + al0.slice(0, 14).map(x => x.title).join(', ') + '\n' : '') + ctxBriefs(use.slice().reverse(), null, Math.floor(LK[15].cap() / 3) - (al0.length > 1 ? 70 : 0)).replace(/\n\n/g, '\n'); } },
      16: { name: 'queue', what: 'your queue', run: arg => arg ? lkAct(arg) : 'ACTION NOT DONE: nothing to queue' },
      14: { name: 'undo', what: 'the undo history', run: arg => { const a = String(arg || 'undo').toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim(); return /^undo( all| everything| \d{1,2})?$/.test(a) ? lkAct(a) : lkAct('undo'); } }
    };
    // Which lookup does a message need? Plain keyword rules, no AI call: nothing to wait for, nothing for a small model to get wrong.
    // Each rule is [tool number from LK, test]; a test may return a search text for the tool. At most two lookups per message.
    const lkKeywords = text => {
      const t = String(text), low = t.toLowerCase(), plans = [], add = (id, arg) => { if (!plans.some(p => p.id === id)) plans.push({ id, arg: String(arg || '').trim().slice(0, 60) }); };
      const after = re => { const m = t.match(re); return m ? m[1].replace(/^["'“‘]+|["'”’.!?]+$/g, '').trim() : ''; };
      // Queue requests ("add jazz to my queue", "make a queue of X by Y", "play Hello next") -> the queue command, as typed
      if (/^(?:(?:make|create|build|start|give me|set up)(?: me)? (?:a |my |the )?(?:new )?queue (?:of|with|from|for|full of)|(?:replace|fill) (?:my |the )?queue with) |^(?:add|put|throw|stick|queue) .+ (?:to|in|into|on|onto|at the end of) (?:my |the )?(?:queue|up next)|^queue (?!up\b)|^(?:play|queue|add|put) .+ (?:next|after this(?: one| song)?)$/.test(low.replace(/^(?:(?:hey|ok(?:ay)?|bloopy|please|can you|could you|would you|will you)[ ,]+)+/, '').replace(/[.!?]+$/, ''))) { plans.push({ id: 16, arg: t.replace(/^(?:(?:hey|ok(?:ay)?|bloopy|please|can you|could you|would you|will you)[ ,]+)+/i, '').replace(/[.!?]+$/, '').slice(0, 160) }); return plans; }
      // Asking for music ("play ...", "get me some upbeat swing from X", "I want to hear ...") -> really play it, so the AI never pretends.
      { let pq = ''; try { const ip = interpret(t); if (ip && !ip.q && /^play /.test(ip.cmd)) pq = ip.cmd.slice(5); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); }
        if (!pq) { const pm = low.replace(/[.!?]+$/, '').match(/^(?:(?:hey|ok(?:ay)?|bloopy|please|can you|could you|would you|will you)[ ,]+)*(?:play|put on|queue(?: up)?|start playing)\s+(.+)$/); if (pm) pq = pm[1]; }
        const nx = pq.match(/^(?:the )?(next|previous|last)(?: one| song| track)?$/); if (nx) { plans.push({ id: 11, arg: nx[1] === 'next' ? 'next' : 'previous' }); return plans; }
        if (/^(?:it|this|that)(?: one| song| track)?(?: again)?$/.test(pq)) pq = '';
        if (pq) { plans.push({ id: 10, arg: pq.trim().slice(0, 80) }); return plans; } }
      // Meaning and links between songs: the saved summary plus lyrics, for the songs named, the current one, or its album.
      { let nm = 0; try { nm = (blNamed(t) || []).length; } catch(e){ if (typeof ppCaught === "function") ppCaught(e); }
        const here = /\b(this|that|it|current|playing) ?(song|track|one|album)?\b/.test(low), mean = /\b(about|mean(s|t|ing)?|story|theme|message|summar\w+|interpret\w*|explain)\b/.test(low), link = /\b(relate[sd]?|related|connect\w*|compar\w+|sequel|prequel|differen\w+|in common|versus|vs|fit(s)? (in|into)|same story)\b/.test(low), alb = /\b(albums?|ep|lp|mixtape|soundtrack)\b/.test(low);
        if (/\bwhat('?s| is| was) (this|it|the) (song|track|one) about\b/.test(low) || (mean && nm >= 1 && !/\blyrics?\b/.test(low)) || (link && (nm >= 2 || (nm >= 1 && here))) || (alb && (mean || link) && (here || nm >= 1))) add(15, alb ? 'album' : ''); }
      if (/\b(lyrics?|words to|what (are|were) they (saying|singing))\b/.test(low)) add(4, after(/\blyrics (?:of |for )(.+)$/i));
      if (/\b(which|what) playlists?\b.*\b(this|that|it)\b|\b(is|in) (this|that) (song|track|one)\b.*\bplaylist|\bplaylists? (is|has) (this|that)\b/.test(low)) add(9, '');
      if (/\bplaylists?\b/.test(low) && !plans.some(p => p.id === 9)) add(8, after(/\b(?:in|on|from|of|called|named) (?:my |the )?(.{2,40}?) playlist\b/i) || after(/\bplaylist (?:called|named) (.+)$/i));
      if (/\b(most played|listen(ed)? (to )?(the )?most|top (songs?|tracks?|artists?)|favou?rite (songs?|tracks?|artists?)|play counts?|how (often|many times)|play history|my stats)\b/.test(low)) add(6, /artist/.test(low) ? 'artist' : 'song');
      if (/\bhow many (songs?|tracks?|videos?|playlists?|are tagged|have been tagged)\b|\b(library|collection) (size|stats)\b|\bhow big is (my|the) (library|collection)\b/.test(low)) add(7, '');
      try { const ws = vibeWordsOf(t); if (ws.length && /\b(songs?|tracks?|music|tunes|anything|something|some|any|got|have|find|show|which|playlist|want|need|hear|listen)\b/.test(low)) add(5, ws.join(' ')); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); }
      if (/\b(do i have|have i got|got any|is there|are there|find|search( for)?|look(ing)? for)\b/.test(low) && !plans.some(p => p.id === 7)) add(2, after(/\b(?:by|from|called|named) (.+)$/i) || after(/\b(?:do i have|have i got|got any|find|search for|look for) (?:any |some |a |the |songs? |tracks? )*(?:by |called |named )?(.+)$/i));
      if (/\b(tempo|bpm|key|genre|mood|how fast|who (sings|sang|is the artist|made)|tell me about|info(rmation)? (on|about))\b/.test(low) && (/\b(this|that|it|current|playing)\b/.test(low) || (() => { try { return (blNamed(t) || []).length > 0; } catch (e) { return false; } })())) add(3, '');
      return plans;
    };
    const LK_MENU = 'You decide whether a music player assistant must look something up or do something in the player before replying. Reply with ONLY a number, or a number, a colon and a short search text. Menu:\n' +
      '0 = no lookup needed (small talk, general chat)\n1 = the user asks you to find something and names what: keywords like lyrics, playlist, most played, how many songs, a mood, a title (the app scans the message for them)\n2: <title or artist> = search the library\n3: <title> = details of a song: mood, genre, tempo, key (current song if no title)\n4: <title> = the lyrics of a song (current song if no title)\n5: <mood, genre, instrument or tempo> = songs that match\n6: <song or artist> = what the user plays most\n7 = library size, tagged count\n8: <playlist name> = what is in a playlist, or list all playlists if no name\n9: <title> = which playlists a song is in (current song if no title)\n10: <what to play> = PLAY a song, artist, playlist or mood now\n11: <pause, resume, next, previous, shuffle on, shuffle off, volume up, volume down> = control playback\n12: <description> = MAKE a new playlist, such as sad songs or songs like Hello\n13 = TAG (analyze) the current song\n14 = UNDO what was just done (undo, undo all, or undo 3)\n15: <title> = what a song is ABOUT or how songs CONNECT: its saved summary and lyrics (current song if no title; several titles separated by commas; add the word album for the rest of its album)\n' +
      'Examples:\nfind the lyrics for me -> 1\nI love this song -> 0\ndo I have anything by Drake -> 2: Drake\nwhat is this song about -> 15\nwhat are the words to this -> 4\nhow does Hello connect to Skyfall -> 15: Hello, Skyfall\nhow does this fit in the album -> 15: album\nany sad songs? -> 5: sad\nwhat do I listen to most -> 6: song\nhow many songs do I have -> 7\nwhat is in my gym playlist -> 8: gym\nwhat playlists do I have -> 8\nis this song in a playlist -> 9\nplay Hello by Adele -> 10: Hello by Adele\nplay something chill -> 10: something chill\npause the music -> 11: pause\nturn it up -> 11: volume up\nmake me a playlist of sad songs -> 12: sad songs\ntag this song -> 13\nundo that -> 14: undo\nundo everything -> 14: undo all\nhow are you -> 0';
    const lkParse = r => { const m = String(r || '').match(/(\d{1,2})\s*(?:[:\-\u2013]\s*)?([^\n]*)/); if (!m) return null; return { id: +m[1], arg: m[2].replace(/->.*$/, '').replace(/^["'\u201c\u2018]+|["'\u201d\u2019.!?]+$/g, '').trim().slice(0, 60) }; };
    // Library / player words: only messages with one of these can need a lookup. Small talk skips the planner entirely.
    const LK_TOPIC = /\b(songs?|tracks?|music|tunes|jams|bangers|beats|hear|put on|queue|get me|give me|playlists?|albums?|artists?|bands?|singers?|lyrics?|library|collection|listen\w*|play\w*|tagged|tags?|genre|mood|tempo|bpm|key|favou?rite|most|top|recent\w*|have i|do i have|got any|find|search|this one|it about)\b/i;
    async function lookup(g, text, status) {
      const done = [], seen = new Set();
      // 1) Plain keyword rules: no AI call, nothing to wait for.
      let kw = []; try { kw = lkKeywords(text) || []; } catch (e) { console.warn('keyword lookup failed', e); }
      for (const p of kw.slice(0, 2)) {
        const tool = LK[p.id]; if (!tool) continue;
        const key = p.id + '|' + String(p.arg || '').toLowerCase(); if (seen.has(key)) continue; seen.add(key);
        status('Looking up ' + tool.what + '\u2026');
        let out = ''; try { out = String(tool.run(p.arg, text) || ''); } catch (e) { console.warn('lookup tool failed', e); out = 'the lookup failed'; }
        done.push({ tool: tool.name + (p.arg ? '(' + p.arg + ')' : ''), out: out.slice(0, tool.cap ? tool.cap() : 600) });
      }
      if (done.length || !LK_TOPIC.test(text)) return done.map(d => d.tool + ': ' + d.out).join('\n');
      // 2) A library question the rules didn't catch: one short AI planning pass (it used to run on every message, up to twice).
      for (let round = 0; round < 1; round++) {
        let plan = null;
        try {
          const ask = text + (done.length ? '\n[Already looked up: ' + done.map(d => d.tool + ' -> ' + d.out).join(' | ').slice(0, 300) + '. Reply 0 unless something else is still needed.]' : '');
          const o = await g([{ role: 'system', content: LK_MENU }, { role: 'user', content: ask }], { max_new_tokens: 24, do_sample: false, temperature: 0, top_k: 1, repetition_penalty: 1 });
          let r = o && o[0] && o[0].generated_text; r = Array.isArray(r) ? (r[r.length - 1] || {}).content : r; plan = lkParse(r);
        } catch (e) { console.warn('lookup plan failed', e); }
        if (!plan || !plan.id || !LK[plan.id]) break;
        const key = plan.id + '|' + plan.arg.toLowerCase(); if (seen.has(key)) break; seen.add(key);
        const tool = LK[plan.id]; status('Looking up ' + tool.what + '\u2026');
        let out = ''; try { out = String(tool.run(plan.arg, text) || ''); } catch (e) { console.warn('lookup tool failed', e); out = 'the lookup failed'; }
        done.push({ tool: tool.name + (plan.arg ? '(' + plan.arg + ')' : ''), out: out.slice(0, tool.cap ? tool.cap() : 600) });
      }
      return done.map(d => d.tool + ': ' + d.out).join('\n');
    }
    async function send(raw, noEcho) {
      const text = String(raw || '').trim().slice(0, 400); if (!text || chatBusy) return;
      blLastSent = text.toLowerCase();
      const direct = aiOnly && brainOn();                              // AI only: no keyword rules, commands or scripted replies
      if (!noEcho) add('me', text);
      if (!direct) { try { blEquip(blPropFor(text)); } catch (e) { console.error(e); } }
      if (CRISIS.test(text)) { clearTimeout(blTr && blTr.timer); blTr = null; add('bot', CRISIS_MSG); return; }
      if (lyFix) {
        if (/^(?:done|end|exit|quit|finish(?:ed)?|that'?s all|that is all|save|save it|stop)[.!]*$/i.test(text)) { endLyFix(); return; }
        if (agentOn() && text.split(/\s+/).length <= 5 && /^(?:pause|play|resume|next|skip|previous|prev|louder|quieter|volume|mute|unmute|rewind|forward|go back|repeat|faster|slower)\b/i.test(text)) { let hit = false; try { hit = smart(text); } catch (e) { console.error(e); } if (hit) return; }
        await lfChat(text); return;
      }
      if (songTalk) {
        if (/^(?:done|end|exit|quit|stop talking|end (?:the )?(?:chat|talk)|that'?s all|that is all|bye|thanks,? that'?s all)[.!]*$/i.test(text)) { endSongTalk(); return; }
        // short player commands still run ("pause", "next", "louder", "rewind 10 seconds"); everything else is about the song
        if (agentOn() && text.split(/\s+/).length <= 5 && /^(?:pause|play|resume|stop|next|skip|previous|prev|louder|quieter|volume|mute|unmute|rewind|forward|go back|repeat|shuffle|faster|slower)\b/i.test(text)) { let hit = false; try { hit = smart(text); } catch (e) { console.error(e); } if (hit) return; }
        if (!brainOn() || (!gen && lsGet('ppvChatDl') !== '1')) { add('bot', 'Song Talk needs my AI brain. Turn it on in the assistant settings and download it first.'); return; }
        await songTalkReply(text); return;
      }
      if (!noEcho && blTr) { try { if (blTreeText(text)) return; } catch (e) { console.error(e); blTr = null; } }
      if (!blTr && !direct) { try { if (blTreeEntry(text)) return; } catch (e) { console.error(e); blTr = null; } }
      if (!direct) try { if (roleplay(text)) return; } catch (e) { console.error(e); }
      if (!direct) try { if (blNamedTalk(text)) return; } catch (e) { console.error(e); }
      { const tm = !direct && text.match(/^(?:my )?fav(?:ou?rite)? (?:topics?|subjects?|things? to talk about) (?:is|are)\s+(.{2,180}?)[.!]*$/i);
        if (tm) { const old = favTopics(), add1 = tm[1].trim(); setFavTopics(old && !old.toLowerCase().includes(add1.toLowerCase()) ? old + ', ' + add1 : old || add1); add('bot', 'Ooh, noted! I love talking about ' + add1 + '. Ask me anything!'); return; } }
      if (agentOn() && !direct) { let hit = false; try { hit = smart(text); } catch (e) { console.error(e); hit = true; add('bot', 'Oops, that did not work: ' + e.message); } if (hit) return; }
      if (!direct) try { if (tagTalk(text)) return; } catch (e) { console.error(e); }
      if (!direct) try { if (blTalk(text)) return; } catch (e) { console.error(e); }
      const f = !direct && FAQ.find(x => x[0].test(text)); if (f) { const r = f[1]; add('bot', typeof r === 'function' ? r() : Array.isArray(r) ? pick(r) : r); return; }
      if (agentOn() && !direct) { try { if (routeIntent(text)) return; } catch (e) { console.error(e); } }
      if (agentOn() && !direct) { try { if (await semRoute(text)) return; } catch (e) { console.error(e); } }
      if (!brainOn()) { fallbackReply(text); return; }
      if (heavyBusy()) { add('bot', "I'm busy with a heavy job (split, lyrics or tagging), so I'm staying out of memory until it's done. Commands still work, and I can chat after."); return; }
      if (!gen && !dlOk && lsGet('ppvChatDl') !== '1') {
        add('bot', "To chat about anything else I need to download my brain first: about " + CHAT_MODELS[chatKey()].mb + " MB, one time. Wi-Fi is best.");
        actions([['Download and chat', (b, d) => { d.remove(); dlOk = true; send(text, true); }], ['Not now', (b, d) => d.remove()]]);
        return;
      }
      chatBusy = true; cm('work');
      const el = add('bot', '\u2026');
      try {
        const g = await ensureModel(s => { el.textContent = s; });
        const found = await lookup(g, text, st => { el.textContent = st; }), np = nowCtx().match(/NOW PLAYING[^:]*: ([^.]*?)(?:, [^.]*)?\. You already/);
        const mx = replyMax(), uMsg = { role: 'user', content: text + (np ? '\n[Currently playing: ' + np[1] + ']' : '') }, mem = memN() ? hist.slice(-2 * memN()) : [];
        let fit = fitMsgs([{ role: 'system', content: chatSys(text, found) }].concat(mem, [uMsg]), mx);
        if (fit.over) fit = fitMsgs([{ role: 'system', content: chatSys(text, found, true) }].concat(mem, [uMsg]), mx);   // still too big: drop the personality text
        const msgs = fit.msgs;
        let acc = '', opts = { max_new_tokens: mx, do_sample: true, temperature: 0.75, top_p: 0.92, top_k: 50, repetition_penalty: 1.18 };
        const onPiece = t => { acc += t; el.textContent = acc; scrollDown(); };
        if (g.lm) opts.streamer = { callback_function: onPiece };                       // LiteRT-LM streams text itself, no TextStreamer or tokenizer needed
        else if (tfMod.TextStreamer) opts.streamer = new tfMod.TextStreamer(g.tokenizer, { skip_prompt: true, skip_special_tokens: true, callback_function: onPiece });
        const out = await g(msgs, opts);
        let r = out && out[0] && out[0].generated_text; r = Array.isArray(r) ? (r[r.length - 1] || {}).content : (r || acc);
        r = String(r || acc).trim().replace(/\s+\n/g, '\n') || "Hmm, I lost my words. Try again?";
        const prevBot = (hist.filter(m => m.role === 'assistant').pop() || {}).content, nz = z => String(z || '').toLowerCase().replace(/[^a-z0-9 ]/g, '').trim();
        if (prevBot && looksOk(r) && nz(r) === nz(prevBot)) {
          try { const o2 = await g(msgs, Object.assign({}, opts, { streamer: undefined, temperature: 1.0, repetition_penalty: 1.3 })); let r2 = o2 && o2[0] && o2[0].generated_text; r2 = Array.isArray(r2) ? (r2[r2.length - 1] || {}).content : r2; if (r2 && looksOk(String(r2)) && nz(r2) !== nz(prevBot)) r = String(r2).trim(); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); }
        }
        if (!looksOk(r)) { el.textContent = "Sorry, that came out as gibberish. Try again, or tap Clear."; return void (chatBusy = false); }   // never feed garbage back into the history
        r = finishSentence(r);
        try { const A = window.__ppApi, tg = loadTags(), cu = A && A.currentIndex() >= 0 ? A.tracks()[A.currentIndex()] : null; r = fixNums(r, cu && tg[cu.dbId] && tg[cu.dbId].bpm ? [tg[cu.dbId].bpm] : Object.values(tg).map(x => x && x.bpm).filter(Boolean)); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); }
        el.textContent = r; try { vSpeak(r); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); } hist.push({ role: 'user', content: text }, { role: 'assistant', content: r }); hist = memN() ? hist.slice(-2 * memN()) : [];
        if (!direct) moodChip(text);
      } catch (e) { console.error(e); dlOk = false; el.textContent = "Oops, my brain would not load: " + e.message; }
      chatBusy = false; scrollDown(); cm('greet'); setTimeout(() => cm('idle'), 1300);
      idleUnload();   // hand the RAM back when idle (later on big-RAM phones, so the next message doesn't wait for a reload)
    }
    return {
      react,
      voice: ppVoiceApi,
      songTalk: i => startSongTalk(i),
      lyricFix: i => startLyFix(i),
      chat: { ctx: ctxOf, ready: () => !!gen || lsGet('ppvChatDl') === '1', mb: () => CHAT_MODELS[chatKey()].mb, ask: async (msgs, opts, say) => { if (chatBusy) throw new Error('Bloopy is busy chatting. Try again in a moment.'); clearTimeout(idleT); const g = await ensureModel(say || (() => {})); try { opts = Object.assign({}, opts || {}); if (opts.onText) { if (g.lm) opts.streamer = { callback_function: opts.onText }; delete opts.onText; } const o = await g(msgs, opts); const gt = o[0].generated_text; return String(Array.isArray(gt) ? gt[gt.length - 1].content : gt).trim(); } finally { idleUnload(); } }, isOn: () => chatOn, setOn: setChatOn, free: freeChat, setModel: setChatModel, onDevice: chatOnDevice, syncDl: syncChatDl, models: CHAT_MODELS, key: chatKey, brainOn, setBrain, memory: { get: memN, set: setMem, max: MEM_MAX } },
      start() { key = ''; set('start', blLine('start', L.start), 900); },
      opened() {
        if (greeted || !on) return; greeted = true;
        const h = new Date().getHours(), hi = h < 5 ? 'Up late?' : h < 12 ? 'Good morning!' : h < 18 ? 'Hey there!' : 'Good evening!';
        let met = lsGet('ppvMascotMet'); lsSet('ppvMascotMet', '1');
        set('greet', met ? hi + ' ' + blLine('ready', ['Ready when you are.', 'What are we working on?', 'Got a song for me?'])
                         : blOpenLine() + " I split songs, tag them and write lyrics. Pick a track and tap a button!", 5000);
      },
      tap() { if (mood === 'work') bub.textContent = fbub.textContent = blLine('busy', L.busy); else set('start', blLine('tap', L.tap), 2500); },
      isOn: () => on,
      setOn(v) { on = !!v; lsSet('ppvMascot', on ? '1' : '0'); row.style.display = on ? 'flex' : 'none'; if (!on) fl.style.display = 'none'; else set('greet', 'Hi again!', 3000); },
      ball: pb
    };
  }

  function ui() {
    const css = document.createElement('style');
    css.textContent = '#ppv-panel{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(90px + env(safe-area-inset-bottom,0px));z-index:99998;width:min(320px,calc(100vw - 24px));max-height:70vh;overflow:auto;padding:12px;border-radius:12px;background:#1b1c20;color:#eee;font:13px system-ui,sans-serif;display:none;box-shadow:0 6px 24px #0008}#ppv-panel button{width:100%;margin-top:8px;padding:9px;border-radius:8px;border:0;background:#7c3aed;color:#fff;font:600 13px system-ui}#ppv-panel button:disabled{opacity:.5}#ppv-panel button.ppv-x{width:auto;margin:0;padding:0 8px;background:transparent;font-size:22px;line-height:1}#ppv-panel button.ppv-sec{background:transparent;border:1px solid #555;font-weight:500;font-size:12px;padding:6px}#ppv-panel select{width:100%;margin-top:6px;padding:7px;border-radius:8px;background:#2a2b31;color:#eee;border:1px solid #444}#ppv-panel label.ppv-c{display:inline-block;margin:6px 10px 0 0}#ppv-panel details.ppv-more{margin:2px 0 0;border:0;padding:0}#ppv-panel details.ppv-more>summary{font-weight:400;font-size:11px;opacity:.6;padding:0}#ppv-panel details.ppv-sec-d>summary{font-size:13px}#ppv-bar{height:6px;background:#333;border-radius:3px;margin-top:8px}#ppv-bar i{display:block;height:100%;width:0;background:#7c3aed;border-radius:3px}';
    document.head.appendChild(css);
    // The Stems pill lives in index.html as a normal quick-bar item (data-item-wrapper="stems"), so the
    // menu / quick bar system owns where it sits. Only build one ourselves if the page doesn't have it.
    let b = document.getElementById('ppv-btn');
    if (!b) {
      b = document.createElement('button'); b.id = 'ppv-btn'; b.type = 'button'; b.className = 'pill-btn'; b.title = 'Split into stems'; b.setAttribute('aria-label', 'Stem separator'); b.setAttribute('data-item-wrapper', 'stems');
      b.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0"/><line x1="12" y1="18" x2="12" y2="22"/></svg><span>Stems</span>';
    }
    const p = document.createElement('div'); p.id = 'ppv-panel';
    p.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:center"><b>Stem separator</b><button id="ppv-x" class="ppv-x" type="button" aria-label="Close">&times;</button></div><select id="ppv-model">' + Object.entries(MODELS).filter(([, m]) => (NATIVE || !m.nativeOnly) && !m.blendOnly).map(([k, m]) => '<option value="' + k + '">' + m.label + '</option>').join('') + '</select>' +
      '<details class="ppv-sec-d"><summary>Speed</summary>' +
      '<div style="margin-top:6px">Optimization</div><select id="ppv-lvl"><option value="0">Off</option><option value="1">Light</option><option value="2">Medium</option><option value="3">Max</option><option value="4">Custom</option></select><div id="ppv-lvi" style="opacity:.6;font-size:11px;margin-top:4px"></div>' +
      '<div id="ppv-cust" style="display:none;margin-top:6px;padding:8px;border:1px solid rgba(128,128,128,.35);border-radius:8px">' +
      '<div>CPU threads</div><select id="ppv-c-th"><option value="0">Auto (fast cores)</option><option value="1">1</option><option value="2">2</option><option value="3">3</option><option value="4">4</option><option value="6">6</option><option value="8">8</option></select><div id="ppv-c-thn" style="opacity:.6;font-size:11px;margin-top:2px"></div>' +
      '<div style="margin-top:8px">Rest between chunks: <span id="ppv-c-rv">0</span>%</div><input id="ppv-c-rest" type="range" min="0" max="100" step="5" value="0" style="width:100%"><div style="opacity:.6;font-size:11px">Higher = cooler, slower.</div>' +
      '<label class="ppv-c" style="display:block;margin-top:6px"><input type="checkbox" id="ppv-c-lean"> Lean memory (less RAM, slower)</label>' +
      '<label class="ppv-c" style="display:block;margin-top:6px"><input type="checkbox" id="ppv-c-skip"> Skip unticked stems</label>' +
      '<label class="ppv-c" style="display:block;margin-top:6px"><input type="checkbox" id="ppv-c-smooth"> Keep the app responsive</label>' +
      '<label class="ppv-c" style="display:block;margin-top:6px"><input type="checkbox" id="ppv-c-wake"> Keep the screen awake</label>' +
      '<label class="ppv-c" style="display:block;margin-top:6px"><input type="checkbox" id="ppv-c-blob"> Low-RAM model download</label>' +
      '<label id="ppv-c-spinl" class="ppv-c" style="display:none;margin-top:6px"><input type="checkbox" id="ppv-c-spin"> Keep threads busy (faster, hotter)</label>' +
      '<label class="ppv-c" style="display:block;margin-top:6px"><input type="checkbox" id="ppv-small"> Smaller files (Opus, about half of MP3)</label>' +
      '<div id="ppv-c-npu" style="display:none"><div style="margin-top:10px;opacity:.8">Speed-ups</div>' +
      '<label class="ppv-c" style="display:block;margin-top:6px"><input type="checkbox" id="ppv-c-less"> Less overlap (up to ~1.8x faster)</label><details class="ppv-more"><summary>More</summary><div class="ppv-note">BS-RoFormer ~1.8x, SCNet ~1.5x, Demucs ~1.15x. A faint seam is possible on long held notes.</div></details>' +
      '<label class="ppv-c" style="display:block;margin-top:6px"><input type="checkbox" id="ppv-c-burst"> NPU burst (fastest, hotter)</label><details class="ppv-more"><summary>More</summary><div class="ppv-note">Can slow down on long songs once the phone heats up.</div></details>' +
      '<label class="ppv-c" style="display:block;margin-top:6px"><input type="checkbox" id="ppv-c-pipe"> Prepare the next piece early</label><details class="ppv-more"><summary>More</summary><div class="ppv-note">RoFormer and MDX models. A little faster, same result.</div></details>' +
      '<div id="ppv-w8" style="display:none"><label class="ppv-c" style="display:block;margin-top:6px"><input type="checkbox" id="ppv-w8c"> 8-bit NPU models (test)</label><details class="ppv-more"><summary>More</summary><div class="ppv-note">Off uses the original 16-bit files. Covers MDX23C, Demucs 4, 6 and FT, and BS-RoFormer ViperX: smaller files, maybe faster, maybe a faint hiss in quiet parts. Switching downloads the other file once.</div></details></div>' +
      '<div style="margin-top:10px;opacity:.8">Speedworks (test)</div>' +
      '<label class="ppv-c" style="display:block;margin-top:6px">2x faster vocals <select id="ppv-sw-coarse"><option value="1">Off</option><option value="2">On</option></select></label><details class="ppv-more"><summary>More</summary><div class="ppv-note">Vocals with BS-RoFormer ViperX or Mel-Band RoFormer Kim: about twice as fast, using a version of the model tuned for longer time steps. The vocals come out a little less clean than a normal split, maybe with more of the instruments in them. Its sound was tested on a computer, not yet on the phone NPU. A one-time download for each model: about 800 MB for ViperX, about 1 GB for Kim (468 MB, plus 572 MB for the NPU version). Other models split normally. Off is the normal split.</div></details>' +
      '<label class="ppv-c" style="display:block;margin-top:6px">Quicker 6 stems (SW) <select id="ppv-sw-rs"><option value="0">Off</option><option value="1">On</option></select></label><details class="ppv-more"><summary>More</summary><div class="ppv-note">BS-RoFormer SW with one step of its math written with fewer sums: about 17% fewer, the same stems (they differ only by rounding). Slightly quicker on a computer; how much quicker on the phone NPU is not known yet. A one-time download of about 830 MB (355 MB, plus 475 MB for the NPU version). Other models split normally. Off is the normal split.</div></details></div></div>' +
      '<div id="ppv-nn" style="display:none"><label class="ppv-c" style="display:block;margin-top:6px"><input type="checkbox" id="ppv-nnc"> Phone GPU/NPU (experimental)</label><details class="ppv-more"><summary>More</summary><div class="ppv-note">Demucs uses the Snapdragon NPU only; other phones use the CPU.</div></details></div>' +
      '<label id="ppv-tn" class="ppv-c" style="display:none;margin-top:4px;margin-left:22px"><input type="checkbox" id="ppv-tnc"> Speed-test NPU vs CPU once</label>' +
      '<label id="ppv-rt" class="ppv-c" style="display:none;margin-top:4px;margin-left:22px"><input type="checkbox" id="ppv-rtc"> Always retry the NPU</label>' +
      '</details>' +
      '<div id="ppv-mega" style="display:none"></div>' +
      '<div id="ppv-blend" style="display:none"></div>' +
      '<div id="ppv-stems"></div>' +
      '<div id="ppv-custbox" style="display:none"></div>' +
      '<div id="ppv-voc"><details class="ppv-sec-d"><summary>Vocal clean-up</summary><div style="margin-top:6px">Mute vocal gaps</div><select id="ppv-gate"><option value="0">Off</option><option value="1">Gentle</option><option value="2">Normal</option><option value="3">Strong</option></select><details class="ppv-more"><summary>More</summary><div class="ppv-note">Silences leftover noise between sung lines, soft piano or drums in a solo too. That sound goes to the instrumental.</div></details>' +
      '<div id="ppv-2ndb" style="display:none"><label class="ppv-c" style="margin-top:8px"><input type="checkbox" id="ppv-2nd"> Second pass (cleaner vocals)</label><details class="ppv-more"><summary>More</summary><div class="ppv-note">A second model listens to the song too, and the two are compared. Sound that only one of them took for a voice is mostly an instrument that slipped in, so most of it goes back to Instrumental and Other. <span id="ppv-2ndn"></span></div></details></div>' +
      '<label class="ppv-c" style="margin-top:8px"><input type="checkbox" id="ppv-agree"> Keep only real vocals (AI check)</label><details class="ppv-more"><summary>More</summary><div class="ppv-note">After the split, AIs listen to the Vocals stem 2 seconds at a time and judge voice or instrument, helped by how loud each stem is and the synced lyrics. Parts with no voice move to Instrumental / Other, and you are told what moved. Parts they are unsure of are listed for you to keep or cut.</div></details></details></div>' +
      '<div id="ppv-spl" style="margin-top:8px"><details class="ppv-sec-d"><summary>Model tuning</summary>Strength: <span id="ppv-sv">1</span><input id="ppv-sl" type="range" min="1" max="4" step="0.5" value="1" style="width:100%"><div style="opacity:.6;font-size:11px">Higher = less bleed, more watery</div><div style="margin-top:8px">Quality</div><select id="ppv-q"><option value="0">Standard</option><option value="1">Better (~1.3x time)</option><option value="2">Best (2 passes, ~2.7x time)</option></select></details></div>' +
      '<details class="ppv-sec-d"><summary>Saving</summary>' +
      '<label id="ppv-vidl" class="ppv-c" style="display:block;margin-top:6px"><input type="checkbox" id="ppv-vid"> Keep the video (for videos)</label><details class="ppv-more"><summary>More</summary><div class="ppv-note">Each stem is saved as the video with that stem as its sound. The picture is copied, a second or two per stem. If that fails it is re-recorded in real time (keep the screen on); if that fails too, the stem is saved as audio only. The video tool loads from the internet, so this may need a connection.</div></details>' +
      '<label class="ppv-c" style="display:block;margin-top:6px"><input type="checkbox" id="ppv-skipsil"> Skip silent stems</label><details class="ppv-more"><summary>More</summary><div class="ppv-note">For instruments the song doesn\u2019t have. If every stem is silent, they are all kept.</div></details>' +
      '<label class="ppv-c" style="display:block;margin-top:6px"><input type="checkbox" id="ppv-midi"> Also save the notes as MIDI</label><details class="ppv-more"><summary>More</summary><div class="ppv-note">Basic Pitch writes the notes of each pitched stem (not drums or effects) into one MIDI file, a track per stem. Adds a few seconds per stem.</div></details>' +
      '<details><summary>Where split tracks go</summary><div class="ppv-note">Split tracks stay together under \u201cSplit tracks\u201d in the library, apart from your songs.</div>' +
      '<label class="ppv-c" style="display:block"><input type="checkbox" id="ppv-mkpl"> Make a playlist per split song</label>' +
      '<label id="ppv-tabl" class="ppv-c" style="display:block"><input type="checkbox" id="ppv-pltab"> Show them in the Playlists tab</label>' +
      '<label class="ppv-c" style="display:block"><input type="checkbox" id="ppv-sect"> A section per split song</label>' +
      '<label class="ppv-c" style="display:block"><input type="checkbox" id="ppv-splpl"> Split tracks as a playlist (Playlists tab)</label>' +
      '<label class="ppv-c" style="display:block"><input type="checkbox" id="ppv-surpst"> Mix some into surprises</label>' +
      '<div class="ppv-note">Which ones: <label class="ppv-c"><input type="checkbox" class="ppv-sk" value="instrumental"> Instrumental</label><label class="ppv-c"><input type="checkbox" class="ppv-sk" value="vocals"> Vocals</label><label class="ppv-c"><input type="checkbox" class="ppv-sk" value="drums"> Drums</label><label class="ppv-c"><input type="checkbox" class="ppv-sk" value="bass"> Bass</label><label class="ppv-c"><input type="checkbox" class="ppv-sk" value="other"> Other</label><label class="ppv-c"><input type="checkbox" class="ppv-sk" value="piano"> Piano</label><label class="ppv-c"><input type="checkbox" class="ppv-sk" value="guitar"> Guitar</label></div>' +
      '</details></details>' +      '<div id="ppv-sst" style="margin-top:8px;opacity:.8">Ready</div><div id="ppv-bar"><i></i></div><button id="ppv-go">Split current track</button><button id="ppv-del" class="ppv-sec">Delete this model</button>';
    document.body.appendChild(p);
    const mas = mascot(p);
    mas.ball.onclick = () => mas.tap();
    document.addEventListener('click', e => { const bt = e.target.closest && e.target.closest('button'); if (bt && !bt.disabled && ['ppv-go', 'ppv-tag', 'ppv-all', 'ppv-wgo', 'ppv-clgo', 'ppv-simgo', 'ppv-mk', 'ppv-mkq', 'ppv-eqall'].includes(bt.id)) mas.start(); }, true);
    p.insertAdjacentHTML('beforeend', '<div class="ppv-bl-set"><label class="ppv-c" style="margin-top:10px"><input type="checkbox" id="ppv-mas"> Show Bloopy, the mascot</label></div>');   // .ppv-bl-set: hidden in Focus mode
    const mc = p.querySelector('#ppv-mas'); mc.checked = mas.isOn(); mc.onchange = () => mas.setOn(mc.checked);
    p.insertAdjacentHTML('beforeend', '<div class="ppv-bl-set"><label class="ppv-c" style="margin-top:6px"><input type="checkbox" id="ppv-bub"> Bloopy speech bubbles over the app</label></div>');
    p.insertAdjacentHTML('beforeend', '<div class="ppv-bl-set"><label class="ppv-c" style="margin-top:6px"><input type="checkbox" id="ppv-hdr"> Bloopy headers at the top of AI sections</label></div>');
    {
      const hs = document.createElement('style'); hs.textContent = 'html.bl-nohead .bl-top,html.bl-nohead #ppv-mrow{display:none!important}'; document.head.appendChild(hs);
      const hc = p.querySelector('#ppv-hdr'), apply = () => document.documentElement.classList.toggle('bl-nohead', !hc.checked);
      try { hc.checked = localStorage.getItem('ppvBlHeaders') === '1'; } catch (e) {}
      apply(); hc.onchange = () => { try { localStorage.setItem('ppvBlHeaders', hc.checked ? '1' : '0'); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); } apply(); };
    }
    const bc = p.querySelector('#ppv-bub'); try { bc.checked = localStorage.getItem('ppvBlBubbles') === '1'; } catch (e) {}
    bc.onchange = () => { try { localStorage.setItem('ppvBlBubbles', bc.checked ? '1' : '0'); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); } if (!bc.checked) { const f = document.getElementById('ppv-mfloat'), r = document.getElementById('bl-react'); f && (f.style.display = 'none'); r && r.classList.remove('show'); } };
    p.insertAdjacentHTML('beforeend', '<div class="ppv-bl-set"><label class="ppv-c" style="display:block;margin-top:8px"><input type="checkbox" id="ppv-chat-on"> Bloopy assistant (does things in the app, no AI download)</label>' +
      '<div class="ppv-note">Adds a Bloopy button. He can play music by mood, make mood and smart playlists, tag, split, get lyrics and control the player (volume, seek, speed, EQ, repeat\u2026). That all runs from the tagger and fixed rules, so it needs no chat AI.</div>' +
      '<label class="ppv-c" style="display:block"><input type="checkbox" id="ppv-brain-on"> Chat brain: talk about anything with a tiny AI (optional, one-time download)</label>' +
      '<div class="ppv-note">Off: Bloopy only does tasks and answers app questions. On: he can also chat. It is taken out of memory whenever he does a task. It is a tiny model: it can be wrong, and it is not a counselor.</div>' +
      '<label class="ppv-c" style="display:block">Bloopy\'s memory: <b id="ppv-mem-val"></b><input type="range" id="ppv-mem" min="0" max="8" step="1" style="width:100%;display:block"></label>' +
      '<div class="ppv-note">How many recent messages and replies are remembered while chatting. 0 forgets each message right away. Higher keeps more context but is slower. Tasks and commands never need memory.</div>' +
      '<label class="ppv-c" style="display:block">Your favorite topics: <input type="text" id="ppv-topics" maxlength="200" placeholder="e.g. space, Minecraft, cooking, football"></label>' +
      '<div class="ppv-note">Bloopy will happily chat about these (with the chat brain on). You can also tell him in chat: my favorite topics are ...</div>' +
      '<div style="margin-top:10px"><b>How Bloopy replies</b></div>' +
      '<label class="ppv-c" style="display:block">Chat reply length: <select id="ppv-clen" data-sync="ppvChatLen" style="width:100%;display:block">' + menuOpts(CHAT_LENS) + '</select></label>' +
      '<label class="ppv-c" style="display:block">Chat reply style: <select id="ppv-csty" data-sync="ppvChatStyle" style="width:100%;display:block">' + menuOpts(CHAT_STYLES) + '</select></label>' +
      '<label class="ppv-c" style="display:block">Summary length: <select id="ppv-slen2" data-sync="ppvSumLen" style="width:100%;display:block">' + menuOpts(SUM_LENS) + '</select></label>' +
      '<label class="ppv-c" style="display:block">Summary style: <select id="ppv-ssty2" data-sync="ppvSumStyle" style="width:100%;display:block">' + menuOpts(SUM_STYLES) + '</select></label>' +
      '<label class="ppv-c" style="display:block">Close reading: <select id="ppv-close2" data-sync="ppvClose" style="width:100%;display:block">' + menuOpts(CLOSE_MODES) + '</select></label>' +
      '<div class="ppv-note">The chat menus apply to normal chat and Song Talk. The summary menus apply to AI summaries, here and under Lyrics &amp; subtitles. Close reading has the AI read the lyrics carefully first (who is really speaking, double meanings, allusions) before a summary or Song Talk; the notes are kept per song, so it only takes the extra time once. A tiny model may not follow every instruction exactly, and long replies take longer. Summary lengths are hard limits: anything past the length is cut at the last full sentence. Lyric Fix keeps its own short format.</div>' +
      '<label class="ppv-c" style="display:block"><input type="checkbox" id="ppv-agent-on"> Allow Bloopy to run commands (play, playlists, tagging, volume\u2026)</label>' +
      '<label id="ppv-chatgpul" class="ppv-c" style="display:none"><input type="checkbox" id="ppv-chatgpu"> Use GPU (experimental, ~270 MB download)</label>' +
      '<label id="ppv-lmgpul" class="ppv-c" style="display:none"><input type="checkbox" id="ppv-lmgpu"> Run the app-only (LiteRT-LM) models on the phone GPU: much faster. Falls back to the CPU by itself. Applies the next time the model loads.</label>'+
      '<label id="ppv-llmreusel" class="ppv-c" style="display:none"><input type="checkbox" id="ppv-llmreuse"> Speedworks (test): keep the chat\'s memory between messages. Bloopy starts answering sooner from the second message on; a reply can come out worded a little differently than without it. No download.</label>' +
      '<button id="ppv-chatfree" class="ppv-sec" type="button">Free up chat download</button></div>');
    { const co = p.querySelector('#ppv-chat-on'), cg = p.querySelector('#ppv-chatgpu'), cl = p.querySelector('#ppv-chatgpul');
      co.checked = mas.chat.isOn(); co.onchange = () => mas.chat.setOn(co.checked);
      const cbr = p.querySelector('#ppv-brain-on'); cbr.checked = mas.chat.brainOn(); cbr.onchange = () => mas.chat.setBrain(cbr.checked);
      cbr.closest('label').insertAdjacentHTML('afterend', '<label class="ppv-c" style="display:block">Chat model: <select id="ppv-chat-model" style="width:100%;display:block"></select></label>');
      const cmod = p.querySelector('#ppv-chat-model');
      cmod.innerHTML = Object.keys(mas.chat.models).filter(k => NATIVE || !mas.chat.models[k].lm).map(k => '<option value="' + k + '">' + mas.chat.models[k].label + '</option>').join('');
      cmod.value = mas.chat.key();
      // The model list (window.ppPickList, as for the stem models), with what each brain is good at. g: download size group.
      const CHAT_INFO = {
        qwen05:    { g: 0, n: 'Qwen2.5 0.5B', sz: '~520 MB', rec: 'default', pro: 'small and dependable; the one that also runs in the browser', con: 'gets facts and longer instructions wrong more often than bigger models', use: 'A safe start on any phone.' },
        smol135:   { g: 0, n: 'SmolLM2 135M', sz: '~150 MB', pro: 'tiny and quick', con: 'often loses the thread; the weakest here', use: 'Only if storage is very tight.' },
        qwen05i4:  { g: 0, n: 'Qwen2.5 0.5B 4-bit', sz: '~265 MB', pro: 'half the download of Qwen2.5 0.5B', con: 'short memory, so long chats lose early messages; community build', use: 'When storage is tight.' },
        qwen3_06:  { g: 0, n: 'Qwen3 0.6B 4-bit', sz: '~345 MB', pro: 'tiny and quick', con: 'makes more mistakes than the 1B and bigger models', use: 'Older phones that need quick replies.' },
        qwen35_08: { g: 0, n: 'Qwen3.5 0.8B', sz: '~490 MB', pro: 'the newest small Qwen; quick', con: 'still a small model: facts can be off', use: 'Quick chats on most phones.' },
        gemma3_1b: { g: 0, n: 'Gemma 3 1B', sz: '~560 MB', pro: 'quick and small', con: 'less capable than the 1.5B to 4B models', use: 'Quick chats on most phones.' },
        lfm25_12:  { g: 0, n: 'LFM2.5 1.2B', sz: '~740 MB', rec: 'quick and smart', pro: 'quick on a phone and smart for its size; its makers rate it above Qwen3 1.7B and Gemma 3 1B at following instructions', con: 'still a small model: facts can be off', use: 'A strong everyday pick for most phones.' },
        qwen15i4:  { g: 0, n: 'Qwen2.5 1.5B 4-bit', sz: '~790 MB', pro: 'Qwen2.5 1.5B at half the download', con: 'community build; a little less precise than the full 1.5B file', use: 'Better answers than the 0.5B models without a big download.' },
        qwen3_17:  { g: 0, n: 'Qwen3 1.7B 4-bit', sz: '~980 MB', pro: 'quick and good', con: 'slower than the sub-1B models', use: 'A good balance on mid-range phones.' },
        llama1b:   { g: 1, n: 'Llama 3.2 1B', sz: '~1.3 GB', pro: 'more capable than Qwen2.5 0.5B; also runs in the browser', con: 'a big download for its size; slow on weak phones', use: 'Better answers in the browser.' },
        qwen15lm:  { g: 1, n: 'Qwen2.5 1.5B', sz: '~1.6 GB', pro: 'a solid all-rounder (the full 8-bit file)', con: 'twice the download of its 4-bit version', use: 'When the 4-bit version gets answers wrong.' },
        ministral3:{ g: 2, n: 'Ministral 3 3B', sz: '~2.3 GB', pro: 'strong answers; built to run on the phone GPU', con: 'needs a strong phone with plenty of free memory', use: 'Recent high-end phones.' },
        gemma4:    { g: 2, n: 'Gemma 4 E2B', sz: '~2.4 GB', pro: 'strong answers for its speed', con: 'needs a strong phone with plenty of free memory', use: 'Recent high-end phones.' },
        qwen3_4b:  { g: 2, n: 'Qwen3 4B Instruct', sz: '~2.7 GB', pro: 'one of the smartest here', con: 'slow; needs a strong phone', use: 'When answer quality matters more than speed.' },
        qwen35_4b: { g: 2, n: 'Qwen3.5 4B', sz: '~2.8 GB', pro: 'the newest Qwen; one of the smartest here', con: 'slow; needs a strong phone', use: 'When answer quality matters more than speed.' },
        gemma4e4b: { g: 2, n: 'Gemma 4 E4B', sz: '~3.7 GB', pro: 'the strongest Gemma here', con: 'slow; needs a flagship phone', use: 'Flagship phones.' },
        phi4mini:  { g: 2, n: 'Phi-4-mini 3.8B', sz: '~3.7 GB', pro: 'the best here at reasoning and following instructions', con: 'slow; needs a flagship phone', use: 'Flagship phones, for the hardest questions.' }
      };
      const chatHave = new Set();
      if (window.ppPickList) window.ppPickList(cmod, { info: CHAT_INFO, groups: ['Under 1 GB', '1 to 2 GB', '2 GB and up (strong phones)'], max: '40vh', mark: k => chatHave.has(k) ? '\u2713 downloaded' : '' });
      // A tick marks the models already on this phone: switching to one of those is instant, the others download when first needed.
      cmod.insertAdjacentHTML('afterend', '<div class="ppv-note" id="ppv-chat-model-note" style="display:none">\u2713 = already downloaded, ready to use.</div>');
      const markOn = async () => {
        let any = false;
        for (const o of Array.from(cmod.options)) { const on = await mas.chat.onDevice(o.value); any = any || on; o.textContent = (on ? '\u2713 ' : '') + mas.chat.models[o.value].label; if (on) chatHave.add(o.value); else chatHave.delete(o.value); }
        if (cmod.__ppPick) cmod.__ppPick.refresh();
        const n = p.querySelector('#ppv-chat-model-note'); if (n) n.style.display = any ? 'block' : 'none';
      };
      markOn(); mas.chat.syncDl();
      cmod.onchange = async () => {
        const k = cmod.value, m = mas.chat.models[k];
        await mas.chat.setModel(k);
        const on = await mas.chat.onDevice(k), name = m.label.replace(/\s*\([^)]*\)\s*$/, '');
        status(on ? name + ' is ready: it is already downloaded.' : name + ' downloads (about ' + (m.mb >= 1000 ? Math.round(m.mb / 100) / 10 + ' GB' : m.mb + ' MB') + ') the next time Bloopy needs it.');
        markOn();
      };
      [['#ppv-clen', chatLenKey], ['#ppv-csty', chatStyleKey], ['#ppv-slen2', sumLenKey], ['#ppv-ssty2', sumStyleKey], ['#ppv-close2', closeKey]].forEach(([q, f]) => { const x = p.querySelector(q); if (x) x.value = f(); });
      { const tp = p.querySelector('#ppv-topics'); tp.value = favTopics(); tp.onchange = () => setFavTopics(tp.value); }
      const ms = p.querySelector('#ppv-mem'), mv = p.querySelector('#ppv-mem-val'), memTxt = n => n === 0 ? 'none' : n + (n === 1 ? ' exchange' : ' exchanges');
      ms.value = mas.chat.memory.get(); mv.textContent = memTxt(+ms.value);
      ms.oninput = () => { const n = mas.chat.memory.set(ms.value); mv.textContent = memTxt(n); };
      const ag = p.querySelector('#ppv-agent-on'); try { ag.checked = localStorage.getItem('ppvAgent') !== '0'; } catch (e) { ag.checked = true; }
      ag.onchange = () => { try { localStorage.setItem('ppvAgent', ag.checked ? '1' : '0'); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); } };
      if (navigator.gpu) cl.style.display = 'block'; try { cg.checked = localStorage.getItem('ppvChatGpu') === '1'; } catch (e) {}
      { const lg = p.querySelector('#ppv-lmgpu'), ll = p.querySelector('#ppv-lmgpul');
        if (NATIVE && lg && ll) { ll.style.display = 'block'; try { lg.checked = localStorage.getItem('ppvLmGpu') !== '0'; } catch (e) { lg.checked = true; }
          lg.onchange = () => { try { localStorage.setItem('ppvLmGpu', lg.checked ? '1' : '0'); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); } }; }
        const rg = p.querySelector('#ppv-llmreuse'), rl = p.querySelector('#ppv-llmreusel');
        if (NATIVE && rg && rl) { rl.style.display = 'block'; try { rg.checked = localStorage.getItem('ppvLlmReuse') === '1'; } catch (e) { rg.checked = false; }
          rg.onchange = () => { try { localStorage.setItem('ppvLlmReuse', rg.checked ? '1' : '0'); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); } }; } }
      cg.onchange = () => { try { localStorage.setItem('ppvChatGpu', cg.checked ? '1' : '0'); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); } };
      p.querySelector('#ppv-chatfree').onclick = async () => { try { await mas.chat.free(); status('Chat download removed.'); markOn(); } catch (e) { status('Error: ' + errText(e)); } }; }
    p.insertAdjacentHTML('beforeend', '<div class="ppv-bl-set"><div style="margin-top:10px"><b>Bloopy voice and listening</b></div>' +
      '<label class="ppv-c" style="display:block"><input type="checkbox" id="ppv-mini-on"> Smarter understanding (MiniLM, ~25 MB download)</label>' +
      '<div class="ppv-note">Loose wording finds the right command, and songs can be requested by meaning, like something for a rainy drive. Needs the assistant on.</div>' +
      '<label class="ppv-c" style="display:block"><input type="checkbox" id="ppv-voice-on"> Bloopy speaks (Kokoro voice, ~90 MB download)</label>' +
      '<select id="ppv-voice-who"></select><select id="ppv-voice-when"><option value="talk">Only when spoken to</option><option value="all">Every reply</option></select>' +
      '<label class="ppv-c" id="ppv-voice-natl" style="display:none"><input type="checkbox" id="ppv-voice-nat"> Native voice: use the phone\'s own voice (no download, starts right away)</label>' +
      '<div class="ppv-note">A warm, calm voice. Music dips while he talks. With Native voice on, the phone picks the voice and the list above is not used.</div>' +
      '<label class="ppv-c" style="display:block"><input type="checkbox" id="ppv-mic-on"> Talk to Bloopy (Moonshine, ~50 MB download)</label>' +
      '<label class="ppv-c" id="ppv-mic-natl" style="display:none"><input type="checkbox" id="ppv-mic-nat"> Native listening: hear with the app\'s own Whisper engine (the one that makes subtitles)</label>' +
      '<div class="ppv-note">Adds a mic button to his chat. Tap it, speak, and it sends after a pause. Native listening is English only and uses English Base if you already have it, otherwise English Tiny (~40 MB).</div>' +
      '<label class="ppv-c" style="display:block"><input type="checkbox" id="ppv-wake-on"> Wake word (listens while this page is open)</label>' +
      '<div class="ppv-note">Say the wake phrase and he listens. It uses the mic continuously, which costs some battery, and loud music can hide the voice or cause false wakes. The phrase is Hey Jarvis.</div>' +
      '<button id="ppv-voicefree" class="ppv-sec" type="button">Free up voice downloads</button></div>');
    { const V = mas.voice, g = id => p.querySelector('#' + id) || document.getElementById(id);   // these rows move to Smart features in Settings
      const boxes = [['ppv-mini-on', 'ppvMini'], ['ppv-voice-on', 'ppvVoice'], ['ppv-mic-on', 'ppvMic'], ['ppv-wake-on', 'ppvWake'], ['ppv-voice-nat', 'ppvVoiceNat'], ['ppv-mic-nat', 'ppvEarsNat']];
      if (NATIVE) { g('ppv-mic-natl').style.display = 'block'; if (window.Capacitor.Plugins.PPSpeech) g('ppv-voice-natl').style.display = 'block'; }
      const sync = () => boxes.forEach(([id, k]) => { g(id).checked = V.get(k); });
      boxes.forEach(([id, k]) => { g(id).onchange = () => {
        const on = g(id).checked;
        if (k === 'ppvWake' && on && !V.get('ppvMic')) V.set('ppvMic', true, status);             // the wake word needs the listening model
        V.set(k, on, status);
        if (k === 'ppvMic' && !on) V.set('ppvWake', false, status);
        sync();
      }; });
      const who = g('ppv-voice-who'), when = g('ppv-voice-when');
      who.innerHTML = V.list.map(([k, n]) => '<option value="' + k + '">' + n + '</option>').join(''); who.value = V.who(); when.value = V.when();
      who.onchange = () => V.setWho(who.value); when.onchange = () => V.setWhen(when.value);
      g('ppv-voicefree').onclick = async () => { try { await V.free(); sync(); status('Voice downloads removed.'); } catch (e) { status('Error: ' + errText(e)); } };
      sync(); }
    // Smaller split tracks stays in Custom, above Speed-ups, where the owner asked for it (Dec 19).
    // Keep the pill attached: if it's ever detached (or was never in the page), put it back in the quick bar
    // when the user has it enabled there, otherwise in its menu slot. Never moves it while it's attached.
    const place = () => {
      if (b.isConnected) return true;
      const cb = document.querySelector('.qb-checkbox[data-qb="stems"]');
      const host = (cb && cb.checked && document.getElementById('extra-transport')) || document.querySelector('.menu-item-slot[data-slot="stems"]') || document.getElementById('extra-transport');
      if (!host) return false;
      host.appendChild(b); return true;
    };
    if (!place()) { let n = 0; const iv = setInterval(() => { if (place() || ++n > 40) clearInterval(iv); }, 250); }
    setInterval(() => { if (!document.hidden) place(); }, 2000);
    const $ = s => p.querySelector(s), st = $('#ppv-sst'), bar = $('#ppv-bar i'), go = $('#ppv-go'), sel = $('#ppv-model'), sl = $('#ppv-sl'), sv = $('#ppv-sv'), lsel = $('#ppv-lvl'), lvi = $('#ppv-lvi'), qsel = $('#ppv-q'), gsel = $('#ppv-gate'), agree = $('#ppv-agree'), second = $('#ppv-2nd');
    const LV = () => +lsel.value === 4 ? customLevel() : LEVELS[+lsel.value] || null, showLv = () => { const l = LV(); lvi.textContent = !l ? 'No limits. Fastest, but can crash weak phones.' : l.custom ? 'Custom: ' + (l.threads ? l.threads + ' thread' + (l.threads > 1 ? 's' : '') : 'auto threads') + ', ' + Math.round(l.duty * 100) + '% rest.' : l.info; };
    let holdUntil = 0;                                                // keep "Done"/"Error" visible instead of being wiped by "Ready" a split second later
    // "Separating on the NPU/CPU… 23%" with an underlined "Why?" when the split is not on the NPU; tapping it opens the reason
    // under the line with a Copy button. It stays open while the split runs; progress updates only change the line's own text,
    // so a long-press selection in the reason is not wiped every few seconds.
    let whyOpen = false;
    const copyText = async (txt, btn) => {
      let ok = false;
      try { await navigator.clipboard.writeText(txt); ok = true; } catch (e) {
        try { const ta = document.createElement('textarea'); ta.value = txt; ta.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(ta); ta.select(); ok = document.execCommand('copy'); ta.remove(); } catch (e2) { }
      }
      btn.textContent = ok ? 'Copied' : 'Press and hold the text to copy it';
      setTimeout(() => { btn.textContent = 'Copy'; }, 1800);
    };
    const paint = (el, t) => {
      const why = /^Separating on the /.test(t) ? sepWhy() : '';
      let line = el.querySelector(':scope > .ppv-stt');
      if (!why) { if (line) el.textContent = ''; el.textContent = t; return; }
      if (!line) {
        el.textContent = '';
        line = document.createElement('span'); line.className = 'ppv-stt';
        const a = document.createElement('button');
        a.type = 'button'; a.className = 'ppv-why';
        a.onclick = ev => { ev.stopPropagation(); whyOpen = !whyOpen; status(el.__ppT || t); };
        const d = document.createElement('div'); d.className = 'ppv-whyt';
        const dt = document.createElement('span'); dt.className = 'ppv-whyx';
        const cp = document.createElement('button'); cp.type = 'button'; cp.className = 'ppv-why ppv-whyc'; cp.textContent = 'Copy';
        cp.onclick = ev => { ev.stopPropagation(); copyText(dt.textContent + (el.__ppT ? '\n(' + el.__ppT + ')' : ''), cp); };
        d.append(dt, document.createElement('br'), cp);
        el.append(line, ' ', a, d);
      }
      el.__ppT = t;
      line.textContent = t;
      el.querySelector(':scope > .ppv-why').textContent = whyOpen ? 'Hide' : 'Why?';
      const d = el.querySelector(':scope > .ppv-whyt'), dt = d.querySelector('.ppv-whyx');
      d.style.display = whyOpen ? '' : 'none';
      if (dt.textContent !== why) dt.textContent = why;   // only when it changes: keeps a selection alive
    };
    const status = t => { paint(st, t); document.querySelectorAll('.ppv-stx').forEach(e => paint(e, t)); if (/^(Done|Error)/.test(t)) holdUntil = Date.now() + 5000; mas.react(t); }, ls = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); } };
    const nnc = $('#ppv-nnc'); if (NATIVE) { $('#ppv-nn').style.display = 'block'; nnc.checked = ls('ppvNnapi') !== '0'; nnc.onchange = () => { ls('ppvNnapi', nnc.checked ? '1' : '0'); syncTn(); }; }
    const tnc = $('#ppv-tnc'), rtc = $('#ppv-rtc'), w8c = $('#ppv-w8c'), syncTn = () => { $('#ppv-tn').style.opacity = nnc.checked ? 1 : .4; tnc.disabled = !nnc.checked; $('#ppv-rt').style.opacity = nnc.checked ? 1 : .4; rtc.disabled = !nnc.checked; $('#ppv-w8').style.opacity = nnc.checked ? 1 : .4; w8c.disabled = !nnc.checked; };
    if (NATIVE) { $('#ppv-tn').style.display = 'block'; tnc.checked = ls('ppvTune') === '1'; tnc.onchange = () => ls('ppvTune', tnc.checked ? '1' : '0'); syncTn(); }
    if (NATIVE) {   // turning it on also forgets what was remembered so far (native verdicts and the page's own CPU marks)
      $('#ppv-rt').style.display = 'block'; rtc.checked = ls('ppvRetry') === '1';
      $('#ppv-w8').style.display = 'block'; w8c.checked = ls('ppvW8') === '1'; w8c.onchange = () => ls('ppvW8', w8c.checked ? '1' : '0');   // off by default: the original 16-bit file
      { const cs = $('#ppv-sw-coarse'); cs.value = ls('ppvCoarse') || '1'; if (!cs.value) cs.value = '1'; cs.onchange = () => ls('ppvCoarse', cs.value); }   // Speedworks test, off by default
      { const rs = $('#ppv-sw-rs'); rs.value = ls('ppvRsplit') || '0'; if (!rs.value) rs.value = '0'; rs.onchange = () => ls('ppvRsplit', rs.value); }   // Speedworks test, off by default
      rtc.onchange = () => { ls('ppvRetry', rtc.checked ? '1' : '0'); if (rtc.checked) { try { NP.clearTune(); Object.keys(localStorage).filter(k => /^ppvAccel2?_/.test(k) || k === 'ppvCpuOnly').forEach(k => localStorage.removeItem(k)); cpuOnly.clear(); } catch (e) { if (typeof ppCaught === 'function') ppCaught(e); } } };
      syncTn();
    }
    if (NATIVE && NP && NP.lastNpuFail) {   // the last NPU error, saved when it happened: still readable and copyable after a crash
      NP.lastNpuFail({}).then(r => {
        if (!r || !r.text) return;
        const d = document.createElement('div'); d.className = 'ppv-whyt';
        const h = document.createElement('b'); h.textContent = 'Last NPU error (saved, also after a crash):';
        const tx = document.createElement('span'); tx.className = 'ppv-whyx'; tx.textContent = r.text;
        const cp = document.createElement('button'); cp.type = 'button'; cp.className = 'ppv-why ppv-whyc'; cp.textContent = 'Copy';
        cp.onclick = ev => { ev.stopPropagation(); copyText(r.text, cp); };
        const cl = document.createElement('button'); cl.type = 'button'; cl.className = 'ppv-why ppv-whyc'; cl.textContent = 'Dismiss';
        cl.onclick = ev => { ev.stopPropagation(); NP.lastNpuFail({ clear: true }).catch(() => {}); d.remove(); };
        d.append(h, document.createElement('br'), tx, document.createElement('br'), cp, ' ', cl);
        st.parentNode.insertBefore(d, st.nextSibling);
      }).catch(e => { if (typeof ppCaught === 'function') ppCaught(e); });
    }
    {   // The three ready-made two-model blends are gone (Custom blend makes them): whoever had one picked gets the model in it that split the band, with the same stems ticked
      const was = ls('ppvModel'), now = { hyb4: 'demucs4', hyb6: 'demucs6', hyb4_fast: 'mdx4_b' }[was];
      if (now) { ls('ppvModel', now); ['ppvStems_', 'ppvCustomStems_'].forEach(k => { if (ls(k + was) && !ls(k + now)) ls(k + now, ls(k + was)); }); }
    }
    const savedModel = ls('ppvModel'); if (savedModel && MODELS[savedModel] && (NATIVE || !MODELS[savedModel].nativeOnly)) sel.value = savedModel;
    if (ls('ppvStrength')) { sl.value = ls('ppvStrength'); sv.textContent = sl.value; }
    lsel.value = ls('ppvLevel') || (NATIVE || ls('ppvLow') === '0' ? '0' : '2'); showLv();   // app: Off by default (the phone eases off itself when it gets hot)
    sl.oninput = () => { sv.textContent = sl.value; ls('ppvStrength', sl.value); };
    { const sp = $('#ppv-splpl'); sp.checked = localStorage.getItem('ppSplitPl') === '1';
      sp.onchange = () => { localStorage.setItem('ppSplitPl', sp.checked ? '1' : '0'); window.__ppApi.syncSplitPlaylist(); };
      const st = $('#ppv-surpst'); st.checked = ls('ppvSurpStems') === '1'; st.onchange = () => ls('ppvSurpStems', st.checked ? '1' : '0');
      const kb = [...document.querySelectorAll('.ppv-sk')], cur = (ls('ppvSurpKinds') || 'instrumental,vocals').split(',');
      kb.forEach(c => { c.checked = cur.includes(c.value); c.onchange = () => ls('ppvSurpKinds', kb.filter(x => x.checked).map(x => x.value).join(',') || '-'); });
      setTimeout(() => { try { window.__ppApi.syncSplitPlaylist(); } catch (e) {} }, 4000); }
    const mkpl = $('#ppv-mkpl'), pltab = $('#ppv-pltab');
    const syncPl = () => { pltab.disabled = !mkpl.checked; $('#ppv-tabl').style.opacity = mkpl.checked ? 1 : .5; };
    mkpl.checked = ls('ppvMkPl') === '1'; pltab.checked = ls('ppvPlTab') === '1'; syncPl();
    mkpl.onchange = () => { ls('ppvMkPl', mkpl.checked ? '1' : '0'); syncPl(); };
    pltab.onchange = () => ls('ppvPlTab', pltab.checked ? '1' : '0');
    const vid = $('#ppv-vid'); vid.checked = ls('ppvVid') === '1'; vid.onchange = () => ls('ppvVid', vid.checked ? '1' : '0');
    const small = $('#ppv-small'); small.checked = ls('ppvSmall') === '1'; small.onchange = () => ls('ppvSmall', small.checked ? '1' : '0');
    const skipSil = $('#ppv-skipsil'); skipSil.checked = ls('ppvSkipSil') !== '0'; skipSil.onchange = () => ls('ppvSkipSil', skipSil.checked ? '1' : '0');
    const midiSw = $('#ppv-midi'); midiSw.checked = ls('ppvMidi') === '1'; midiSw.onchange = () => ls('ppvMidi', midiSw.checked ? '1' : '0');
    const sect = $('#ppv-sect'); sect.checked = ls('ppvSect') === '1';
    sect.onchange = () => { ls('ppvSect', sect.checked ? '1' : '0'); const A = window.__ppApi; A && A.setStemSections && A.setStemSections(sect.checked); };
    { const A = window.__ppApi; A && A.setStemSections && A.setStemSections(sect.checked); }
    gsel.value = ls('ppvGate') || '0'; gsel.onchange = () => ls('ppvGate', gsel.value);
    second.checked = ls(SECOND_ON) === '1'; second.onchange = () => ls(SECOND_ON, second.checked ? '1' : '0');
    agree.checked = ls('ppvAgree') === '1'; agree.onchange = () => ls('ppvAgree', agree.checked ? '1' : '0');
    qsel.value = ls('ppvQuality') || '1'; qsel.onchange = () => ls('ppvQuality', qsel.value);
    lsel.onchange = () => { ls('ppvLevel', lsel.value); syncCust(); showLv(); refresh(); };
    // ---- Custom level controls (stored as JSON under ppvCustom) ----
    const cEl = { th: $('#ppv-c-th'), rest: $('#ppv-c-rest'), rv: $('#ppv-c-rv'), lean: $('#ppv-c-lean'), skip: $('#ppv-c-skip'), smooth: $('#ppv-c-smooth'), wake: $('#ppv-c-wake'), blob: $('#ppv-c-blob'), spin: $('#ppv-c-spin'), less: $('#ppv-c-less'), burst: $('#ppv-c-burst'), pipe: $('#ppv-c-pipe') };
    const cRead = () => ({ threads: +cEl.th.value, rest: +cEl.rest.value, lean: cEl.lean.checked, skip: cEl.skip.checked, smooth: cEl.smooth.checked, wake: cEl.wake.checked, blob: cEl.blob.checked, spin: cEl.spin.checked, less: cEl.less.checked, burst: cEl.burst.checked, pipe: cEl.pipe.checked });
    const cSave = () => { cEl.rv.textContent = cEl.rest.value; ls('ppvCustom', JSON.stringify(cRead())); showLv(); };
    function syncCust() { $('#ppv-cust').style.display = +lsel.value === 4 ? 'block' : 'none'; }
    { const c = customLoad(); cEl.th.value = String(c.threads); cEl.rest.value = c.rest; cEl.rv.textContent = c.rest; cEl.lean.checked = !!c.lean; cEl.skip.checked = !!c.skip; cEl.smooth.checked = !!c.smooth; cEl.wake.checked = !!c.wake; cEl.blob.checked = !!c.blob; cEl.spin.checked = !!c.spin; cEl.less.checked = !!c.less; cEl.burst.checked = !!c.burst; cEl.pipe.checked = !!c.pipe;
      if (NATIVE) { $('#ppv-c-spinl').style.display = 'block'; $('#ppv-c-npu').style.display = 'block'; }
      $('#ppv-c-thn').textContent = (navigator.hardwareConcurrency || '?') + ' cores. Auto uses up to 4 fast ones.';
      Object.values(cEl).forEach(e => { e.onchange = cSave; }); cEl.rest.oninput = cSave; syncCust(); showLv(); }
    const picked = () => [...p.querySelectorAll('#ppv-stems input:checked')].map(i => i.value);
    // ---- Custom stems: tracks the person builds by picking which separated stems go into them (several per split). Each is mixed
    // from those stems and saved as an extra track, besides the stems ticked above. Saved per model (the stems differ between models).
    const custLoad = id => { try { const a = JSON.parse(ls('ppvCustomStems_' + id) || '[]'); return Array.isArray(a) ? a.filter(c => c && c.name && Array.isArray(c.parts)) : []; } catch (e) { return []; } };
    const custSave = (id, a) => ls('ppvCustomStems_' + id, JSON.stringify(a));
    const custActive = id => { const names = stemNames(id); return custLoad(id).filter(c => c.on !== false).map(c => ({ name: c.name, parts: c.parts.filter(n => names.includes(n)) })).filter(c => c.parts.length); };
    const cs = { name: '', parts: [] };
    const custBtn = document.createElement('label'); custBtn.className = 'ppv-c'; custBtn.style.cursor = 'pointer';   // a pill like the stem ticks, always the last one in their row
    let custOpen = false;
    function custMenu() {
      const box = $('#ppv-custbox'), btn = custBtn, id = sel.value, list = custLoad(id), names = stemNames(id);
      btn.textContent = '+Custom' + (list.some(c => c.on !== false) ? ' (' + list.filter(c => c.on !== false).length + ')' : '');
      box.style.display = custOpen ? 'block' : 'none'; if (!custOpen) return;
      cs.parts = cs.parts.filter(n => names.includes(n));
      box.textContent = '';
      const mk = (tag, txt, css) => { const e = document.createElement(tag); if (txt) e.textContent = txt; if (css) e.style.cssText = css; return e; };
      box.appendChild(mk('div', 'Pick what goes into a track and it is mixed from those stems, saved as an extra track besides the ones you tick. Make as many as you like.', 'font-size:12px;opacity:.7;margin:8px 0'));
      list.forEach((c, i) => {
        const row = mk('div', '', 'display:flex;align-items:center;gap:8px;margin:6px 0'), lab = mk('label', '', 'flex:1'), cb = mk('input');
        lab.className = 'ppv-c'; cb.type = 'checkbox'; cb.checked = c.on !== false;
        cb.onchange = () => { const a = custLoad(id); if (a[i]) { a[i].on = cb.checked; custSave(id, a); } custMenu(); };
        lab.appendChild(cb); lab.appendChild(document.createTextNode(' ' + c.name + ': ' + c.parts.join(' + ')));
        const del = mk('button', 'Delete', 'width:auto;margin:0;padding:4px 12px'); del.className = 'ppv-sec';
        del.onclick = () => { const a = custLoad(id); a.splice(i, 1); custSave(id, a); custMenu(); };
        row.appendChild(lab); row.appendChild(del); box.appendChild(row);
      });
      box.appendChild(mk('div', 'New custom stem', 'margin-top:10px;font-weight:600'));
      const nm = mk('input', '', 'width:100%;box-sizing:border-box;margin-top:6px'); nm.type = 'text'; nm.placeholder = 'Name (optional)'; nm.value = cs.name; nm.oninput = () => { cs.name = nm.value; };
      box.appendChild(nm);
      box.appendChild(mk('div', 'Put these in the track:', 'margin-top:8px'));
      if (!names.length) box.appendChild(mk('div', 'This model gives no stems to pick from.', 'font-size:12px;opacity:.7'));
      names.forEach(n => {
        const lab = mk('label', '', 'display:block'), cb = mk('input'); lab.className = 'ppv-c'; cb.type = 'checkbox'; cb.checked = cs.parts.includes(n);
        cb.onchange = () => { cs.parts = cb.checked ? cs.parts.concat(n) : cs.parts.filter(x => x !== n); };
        lab.appendChild(cb); lab.appendChild(document.createTextNode(' ' + n)); box.appendChild(lab);
      });
      const add = mk('button', 'Add custom stem', 'margin-top:8px'); add.className = 'ppv-sec';
      add.onclick = () => {
        if (!cs.parts.length) { status('Tick at least one stem to put in the custom stem.'); return; }
        const a = custLoad(id), taken = n => names.includes(n) || a.some(c => c.name === n);
        let name = (cs.name || '').replace(/[\\/:*?"<>|]+/g, '_').trim() || ('Custom ' + (a.length + 1));
        if (taken(name)) { let k = 2; while (taken(name + ' ' + k)) k++; name += ' ' + k; }
        a.push({ name, parts: cs.parts.slice(), on: true }); custSave(id, a); cs.name = ''; cs.parts = []; custMenu();
      };
      box.appendChild(add);
    }
    custBtn.onclick = () => { custOpen = !custOpen; custMenu(); };
    // Mixes one custom stem from the stems the split produced (res), padding the shorter ones with silence. Returns an encoded stem.
    async function custMix(c, res) {
      let L = null, R = null;
      for (const nm of c.parts) {
        const e = res[nm]; if (!e) continue;
        const u = URL.createObjectURL(e.blob || encode(e).blob); let d;
        try { d = await decode(u); } finally { URL.revokeObjectURL(u); }
        if (!L || d[0].length > L.length) { const L2 = new Float32Array(d[0].length), R2 = new Float32Array(d[0].length); if (L) { L2.set(L); R2.set(R); } L = L2; R = R2; }
        for (let i = 0; i < d[0].length; i++) { L[i] += d[0][i]; R[i] += d[1][i]; }
      }
      if (!L) throw new Error('none of its stems came out');
      return encode([L, R]);
    }
    async function refresh() {
      const lo = !!LV();
      if (window.__ppvSyncModelList) window.__ppvSyncModelList();   // the list follows the (hidden) select
      // a choice saved before a model had its own output names (Vocals, Instrumental) is read with the new names; none left: tick them all
      const id = sel.value, names = stemNames(id);
      let saved = (ls('ppvStems_' + id) || 'Vocals,Instrumental').split(',').map(n => outName(id, n));
      if (!saved.some(n => names.includes(n))) saved = names.slice();
      $('#ppv-voc').style.display = (names.includes('Vocals') || (MODELS[id].kind === 'mega' && names.includes('All vocals'))) ? '' : 'none';   // mute vocal gaps and the vocal check only work on a Vocals stem
      { const by = NATIVE ? secondModel(id) : null, bi = by && MODEL_INFO[by];   // the second pass: which model does it here
        $('#ppv-2ndb').style.display = by ? '' : 'none';
        if (bi) $('#ppv-2ndn').textContent = 'Here that is ' + bi.n + ' (' + bi.sz + ', one-time download), and it adds about the time a split with that model takes. It helps most when you can hear instruments in the vocals; vocals that are already clean change little.'; }
      $('#ppv-stems').innerHTML = names.map(n => '<label class="ppv-c"><input type="checkbox" value="' + n + '"' + (saved.includes(n) ? ' checked' : '') + '> ' + n + '</label>').join('');
      $('#ppv-stems').querySelectorAll('input').forEach(i => i.onchange = () => ls('ppvStems_' + id, picked().join(',')));
      $('#ppv-stems').appendChild(custBtn);   // after the stem ticks, so it is always the last pill
      $('#ppv-spl').style.display = MODELS[id].kind === 'spleeter' ? 'block' : 'none';
      megaMenu(); custMenu();
      { const on = id === 'blend', edit = on && blendBox().editing();
        $('#ppv-blend').style.display = on ? '' : 'none';
        if (on && !edit) blendBox().draw();
        $('#ppv-stems').style.display = edit ? 'none' : '';
        [sel, $('#ppv-ml')].forEach(e => { if (!e) return; if (edit) e.style.setProperty('display', 'none', 'important'); else if (e !== sel || !sel.__ppPick) e.style.display = ''; else { e.style.removeProperty('display'); e.style.display = 'none'; } });   // only the builder while a blend is being made
        if (on) { custBtn.remove(); $('#ppv-custbox').style.display = 'none'; }   // a blend's stems are already the person's own mixes
        go.style.display = edit || splitting ? 'none' : ''; }
      const have = await haveModel(id); $('#ppv-del').style.display = have && id !== 'blend' ? 'block' : 'none';
      if (!go.disabled && Date.now() > holdUntil) status(id === 'blend' ? (!blendCur() ? 'Make a blend to start.' : have ? 'Ready' : 'Some of its models are not downloaded yet (one time).') : have ? 'Ready' : 'Model not downloaded yet (one time).');
    }
    let blendB = null, splitting = false;
    const blendBox = () => blendB || (blendB = blendUI($('#ppv-blend'), { status, info: MODEL_INFO, groups: MODEL_GROUPS, order: MODEL_ORDER, refresh: () => refresh(), busy: () => { const b = splitting || heavyJob; if (b) status('Wait for the split to finish first.'); return b; } }));
    // Mega: every instrument listed by name, each downloaded (or deleted) on its own. The part they share comes with the first one.
    // The list is built once and then only its count and buttons change, so a download (or any refresh) keeps where it was scrolled to.
    let megaBusy = false;
    function megaMenu() {
      const box = $('#ppv-mega'), on = sel.value === 'mega';
      box.style.display = on ? 'block' : 'none'; if (!on) return;
      if (!box.dataset.built) {
        box.dataset.built = '1';
        box.innerHTML = '<div id="ppv-mega-n" style="margin-top:8px"></div>' +
          '<div class="ppv-note">Download only the ones you want, one at a time: about 25 MB each, plus a 66 MB part they all share that comes with the first. The ones you have show up as tracks to tick below. “All” tracks overlap the others (All guitars holds both guitars). With All vocals downloaded you also get an Instrumental track: the song without its vocals.</div>' +
          '<div style="max-height:40vh;overflow:auto;margin-top:6px">' + MEGA_INST.map(k => '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin:4px 0"><span>' + megaName(k) + '</span>' +
            '<button class="ppv-sec" data-k="' + k + '" style="width:auto;margin:0;padding:4px 12px"></button></div>').join('') + '</div>';
        box.querySelectorAll('button[data-k]').forEach(b => b.onclick = async () => {
          const k = b.dataset.k, list = megaPicked();
          if (megaBusy) return;
          if (go.disabled || heavyJob) { status('Wait for the split to finish first.'); return; }   // (splitting is declared further down)
          megaBusy = true; box.querySelectorAll('button[data-k]').forEach(x => { x.disabled = true; });
          if (!list.includes(k)) b.textContent = 'Downloading…';
          try {
            if (list.includes(k)) {
              if (NATIVE) await NP.remove({ id: 'mega_' + k }).catch(() => {});
              ls('ppvMegaInst', list.filter(x => x !== k).join(','));
              status(megaName(k) + ' deleted.');
            } else {
              if (!NATIVE) throw new Error('Mega runs in the Android app only.');
              if (!(await NP.exists({ id: 'mega' })).ready) { status('Downloading the part the instruments share…'); await nativeFetch('mega', MODELS.mega.file, status); }
              if (!(await NP.exists({ id: 'mega_' + k })).ready) { status('Downloading ' + megaName(k) + '…'); await nativeFetch('mega_' + k, MG + 'mega_' + k + '.onnx', status); }
              ls('ppvMegaInst', megaPicked().concat(k).join(','));
              status(megaName(k) + ' downloaded. Tick it below to split it out.'); holdUntil = Date.now() + 4000;
            }
          } catch (e) { status('Error: ' + errText(e)); holdUntil = Date.now() + 8000; }
          megaBusy = false;
          refresh();
        });
      }
      const have = megaPicked();
      $('#ppv-mega-n').textContent = 'Mega instruments (' + have.length + ' of ' + MEGA_INST.length + ' downloaded)';
      box.querySelectorAll('button[data-k]').forEach(b => {
        if (megaBusy) return;   // a refresh during a download leaves the buttons as they are until it ends
        b.disabled = false; b.textContent = have.includes(b.dataset.k) ? 'Delete' : 'Download';
      });
    }
    $('#ppv-x').onclick = () => { p.style.display = 'none'; };
    sel.onchange = () => { ls('ppvModel', sel.value); refresh(); };

    // ---- Model list: a compact list in place of the plain drop-down, with a one-line verdict for each model (window.ppPickList, shared
    // with the other AI pickers). The <select> stays (hidden) as the one source of truth, so everything that reads sel.value keeps working.
    // Written for any phone: "NPU" means a ready-made NPU version exists for Snapdragon 8 Gen 3 (SM8650, Accel.java's PREBUILT list);
    // other phones run those models on the CPU. Quality claims come from the models' own cards (MUSDB18 SDR); speeds are rough guidance.
    const NPU = 'slow on the CPU; quick on Snapdragon 8 Gen 3 phones, which run it on the NPU';
    const MODEL_INFO = {
      spleeter2:  { g: 0, n: 'Spleeter 2 stems', sz: '80 MB', pro: 'the fastest here; runs on any phone and in the browser', con: 'the vocals bleed into the music and sound muddy', use: 'Only when speed is all that matters. In the app, Inst HQ 5 is smaller and far cleaner.' },
      mdx_insthq5:{ g: 0, n: 'Inst HQ 5', sz: '59 MB', rec: 'instrumentals', pro: 'small, quick on most phones, clean instrumental and vocals; the newest Inst HQ', con: 'two stems only', use: 'The first pick for karaoke tracks and acapellas.' },
      mdx_insthq4:{ g: 0, n: 'Inst HQ 4', sz: '59 MB', pro: 'clean instrumental, small', con: 'an older version of Inst HQ 5 at the same size', use: 'Inst HQ 5 does the same job a little better.' },
      mdx_insthq: { g: 0, n: 'Inst HQ 3', sz: '64 MB', pro: 'clean instrumental', con: 'the oldest and biggest Inst HQ', use: 'Inst HQ 5 is smaller and newer.' },
      mdx_kiminst:{ g: 0, n: 'Kim Inst', sz: '67 MB', pro: 'clean instrumental with a different character from Inst HQ 5', con: 'a little bigger than Inst HQ 5', use: 'A second try when Inst HQ 5 leaves artifacts on a song.' },
      rofo_kim:   { g: 0, n: 'Mel-Band RoFormer Kim', sz: '470 MB', pro: 'the cleanest vocals and instrumental here (a RoFormer, a newer kind of model than MDX-Net)', con: 'big download; ' + NPU, use: 'When quality matters more than time. Kim Vocal 2 and Inst HQ 5 are much quicker.' },
      mdx23c:     { g: 0, n: 'MDX23C InstVoc HQ', sz: '225 MB', pro: 'nearly as clean as the RoFormers and about 3x quicker than them on the CPU', con: 'still a minute or more per song on the CPU; Snapdragon 8 Gen 3 phones run it on the NPU', use: 'The middle ground: cleaner than Kim Vocal 2, quicker than Mel-Band RoFormer Kim.' },
      rofo_viperx:{ g: 0, n: 'BS-RoFormer ViperX 1297', sz: '350 MB', pro: 'very clean vocals; trained differently from Kim, so it makes different mistakes', con: NPU + ' (its NPU version is another ~450 MB)', use: 'A second opinion when Mel-Band RoFormer Kim leaves music in the vocals or cuts part of the voice.' },
      mdx_kim2:   { g: 0, n: 'Kim Vocal 2', sz: '64 MB', rec: 'vocals', pro: 'the clearest vocals of the small models, quick on most phones', con: 'its instrumental is less clean than Inst HQ 5', use: 'A quick acapella. For the instrumental, use Inst HQ 5.' },
      mdx_voc:    { g: 0, n: 'Voc FT', sz: '67 MB', pro: 'clean vocals; also runs in the browser', con: 'older and a little less clear than Kim Vocal 2', use: 'The cleanest vocals in the browser. In the app, Kim Vocal 2 is clearer.' },
      mdx_lite:   { g: 0, n: 'MDX Lite', sz: '30 MB', pro: 'the smallest decent model, quick', con: 'softer and older than the others', use: 'When storage is tight. Inst HQ 5 is cleaner for twice the size.' },
      mdx_kara:   { g: 0, n: 'Karaoke 1 (lead only)', sz: '30 MB', pro: 'removes the lead singer and keeps the backing vocals; small', con: 'older and less clean than Karaoke 2', use: 'Karaoke 2 is cleaner for a slightly bigger download.' },
      rofo_kara:  { g: 0, n: 'Karaoke RoFormer (lead only)', sz: '116 MB', pro: 'the cleanest karaoke split here: removes the lead singer, keeps the backing vocals', con: NPU, use: 'The best karaoke track when you can wait. Karaoke 2 is the quick one.' },
      mdx_kara2:  { g: 0, n: 'Karaoke 2 (lead only)', sz: '53 MB', pro: 'removes the lead singer and keeps the backing vocals; quick, cleaner than Karaoke 1', con: 'made for karaoke only', use: 'Quick karaoke tracks. Its Vocals stem is the lead singer alone.' },
      rofo_derev: { g: 4, n: 'Dereverb RoFormer', sz: '470 MB', pro: 'removes reverb better than Reverb HQ, including reverb that is the same in both speakers', con: 'made for vocals; big; ' + NPU, use: 'Best on a Vocals stem. Gives No reverb (the voice without it) and Reverb (what was removed).' },
      mdx_reverb: { g: 4, n: 'Reverb HQ', sz: '67 MB', pro: 'takes reverb out of a whole song or a vocal stem; small and quick', con: 'misses reverb that is the same in both speakers (mono)', use: 'Gives No reverb (the song without it) and Reverb (what was removed).' },
      rofo_crowd: { g: 4, n: 'Crowd RoFormer', sz: '470 MB', pro: 'removes applause and cheering better than Crowd HQ 1', con: 'big; ' + NPU, use: 'Live recordings when you can wait. Gives No crowd (the recording) and Crowd (what was removed).' },
      rofo_denoise:{ g: 4, n: 'Denoise RoFormer', sz: '470 MB', pro: 'removes hiss, hum and background noise', con: 'made for vocals; big; ' + NPU, use: 'Best on a Vocals stem or a voice recording. Gives No noise (the cleaned sound) and Noise (what was removed).' },
      rofo_mf:    { g: 5, n: 'Male / female voices', sz: '270 MB', pro: 'splits a duet or choir into the male and the female voices', con: 'vocals only; splits voices singing together, not ones taking turns; trained on Chinese pop; ' + NPU, use: 'Split a song first (Kim Vocal 2 or a RoFormer), then run this on its Vocals.' },
      bandit:     { g: 6, n: 'BandIt v2 (films and videos)', sz: '75 MB', pro: 'splits a film\u2019s or video\u2019s sound into speech, music and effects; made by Netflix researchers and trained on films in many languages', con: 'made for films and TV, not songs (for a song\u2019s vocals use a vocal model); ' + NPU + ' (NPU version +240 MB); its weights are CC BY-SA 4.0', use: 'Turn down a film\u2019s music or effects to hear the dialogue, take the music out of a clip, or keep only the music.' },
      vr_deecho:  { g: 4, n: 'De-Echo Normal', sz: '127 MB', pro: 'takes out echo (repeats of the voice) and keeps the voice natural', con: 'made for vocals; nothing above 17.5 kHz is cleaned', use: 'On a Vocals stem with echo. Gives No echo (the voice without it) and Echo (what was removed).' },
      vr_deecho_a:{ g: 4, n: 'De-Echo Aggressive', sz: '127 MB', pro: 'removes more echo than Normal', con: 'can thin the voice a little', use: 'When Normal leaves echo in.' },
      vr_dereverb:{ g: 4, n: 'DeEcho-DeReverb', sz: '223 MB', pro: 'removes echo and reverb in one go', con: 'made for vocals; slower than De-Echo', use: 'On a Vocals stem with a big room sound. For reverb alone, Dereverb RoFormer is cleaner.' },
      vr_bve:     { g: 5, n: 'Lead / backing vocals (BVE)', sz: '223 MB', pro: 'splits the lead singer from the backing vocals and harmonies', con: 'vocals only: run it on a Vocals stem', use: 'Split a song first, then run this on its Vocals: Lead is the main singer, Backing the harmonies.' },
      mdx_crowd:  { g: 4, n: 'Crowd HQ 1', sz: '59 MB', pro: 'removes audience noise from live recordings; small and quick', con: 'for live recordings only; less clean than Crowd RoFormer', use: 'Gives No crowd (the recording) and Crowd (what was removed).' },
      scnet:      { g: 1, n: 'SCNet', sz: '13 MB', pro: 'the smallest 4-stem download here', con: 'less clean than Demucs and usually no faster', use: 'Only if storage is very tight. Demucs 4 stems, small is the better 4-stem pick.' },
      demucs4s:   { g: 1, n: 'Demucs 4 stems, small', sz: '166 MB', rec: '4 stems', pro: 'clean 4 stems with strong bass; the same result as the 316 MB file; also runs in the browser', con: 'slower on phones without its NPU version (Snapdragon 8 Gen 3 has one)', use: 'The usual 4-stem pick.' },
      demucs4:    { g: 1, n: 'Demucs 4 stems', sz: '316 MB', pro: 'the original Demucs file', con: 'twice the download of the small file, for the same stems', use: 'Pick Demucs 4 stems, small instead.' },
      rofo_conf:  { g: 1, n: 'BS Conformer', sz: '160 MB', pro: 'about as clean as Demucs FT at a quarter of its download; same family as SW and Mega', con: 'no piano or guitar; ' + NPU + ' (NPU version +250 MB)', use: 'A clean 4-stem split when Demucs FT is too big or too slow.' },
      dft4:       { g: 1, n: 'Demucs FT', sz: '660 MB', pro: 'the fine-tuned Demucs: cleaner vocals and slightly cleaner drums, bass and other', con: 'four networks, so four times the work of Demucs; the biggest download', use: 'When quality matters more than time. Its Instrumental is the song minus its vocals.' },
      spleeter4:  { g: 1, n: 'Spleeter 4 stems', sz: '79 MB', pro: 'quick; runs in the browser', con: 'watery sound, lots of bleed', use: 'Older. Demucs is much cleaner.' },
      mdx4_b:     { g: 1, n: 'MDX-Net B, 4 stems', sz: '110 MB', pro: 'quick: four small models, one per stem', con: '2021 quality, more bleed than Demucs', use: 'Older. Demucs is cleaner.' },
      mdx4_a:     { g: 1, n: 'MDX-Net A, 4 stems', sz: '119 MB', pro: 'hears longer stretches than B, so a bit smoother', con: '2021 quality, slower than B', use: 'Older. Demucs is cleaner.' },
      spleeter5:  { g: 2, n: 'Spleeter 5 stems', sz: '~100 MB', rec: 'quick piano', pro: 'a piano stem, much quicker than Demucs 6 or SW', con: 'more bleed; no guitar stem', use: 'A quick piano stem. BS-RoFormer SW gives a much cleaner one.' },
      mega:       { g: 2, n: 'Mega (53 instruments)', sz: '66 MB + 25 MB each', pro: 'instruments no other model here separates (strings, brass, woodwinds, sax, synth, organ, harmonica and 40 more), each downloaded on its own', con: 'each instrument a bit weaker than a model made for it (its guitar scores 8.25 against SW\u2019s 9.01 on MVSep); the \u201cAll\u201d tracks overlap the others; ' + NPU, use: 'For instruments the other models lump into Other.' },
      rofo6:      { g: 2, n: 'BS-RoFormer SW', sz: '360 MB', pro: 'the cleanest 6 stems here, with far better piano and guitar than Demucs 6', con: 'big download; ' + NPU + ' (NPU version +640 MB)', use: 'The first pick for piano, guitar or a clean full split.' },
      drumkit5:   { g: 2, n: 'Drum kit, 5 parts (DrumSep 5 parts)', sz: '~380 MB', rec: 'drum parts', pro: 'the cleanest kick, snare, toms and cymbals here, plus the usual 4 stems; on test drum grooves the kick came out 9 dB cleaner than Drum kit, 6 parts, snare 3 dB, toms 2 dB, and ride and crash 4 dB', con: 'ride and crash come out together as Cymbals; the hi-hat is no cleaner than in the 6-part kit; as slow as Drum kit, 6 parts (NPU version on Snapdragon 8 Gen 3, +230 MB); the copy it comes from (Intel\u2019s) is for non-commercial use', use: 'For drummers and remixes. Pick Drum kit, 6 parts when you need ride and crash apart.' },
      drumkit6:   { g: 2, n: 'Drum kit, 6 parts (DrumSep MDX23C)', sz: '~380 MB', pro: 'splits the drums into kick, snare, toms, hi-hat, ride and crash, plus the usual 4 stems; on MVSep\u2019s drum test 4 to 8 dB cleaner than the older Drum kit (toms 13.3 against 5.7)', con: 'the drum split takes longer than the older Drum kit (NPU version on Snapdragon 8 Gen 3, +230 MB); its makers state no license, so it is for non-commercial use', use: 'When you need ride and crash apart; Drum kit, 5 parts is cleaner on everything else. Shares its Demucs download with Demucs 4 stems, small.' },
      drumkit:    { g: 2, n: 'Drum kit, older (DrumSep v2)', sz: '~330 MB', pro: 'splits the drums into kick, snare, cymbals and toms, plus the usual 4 stems', con: 'toms are the weakest part; the drum split adds time, less on Snapdragon 8 Gen 3 phones (NPU)', use: 'For drummers and remixes. Shares its Demucs download with Demucs 4 stems, small.' },
      demucs6:    { g: 2, n: 'Demucs 6 stems', sz: '316 MB', pro: 'piano and guitar stems, cleaner than Spleeter; also runs in the browser', con: 'its piano and guitar are weaker than its other stems; big download', use: 'In the app, BS-RoFormer SW is much cleaner. This one also works in the browser.' },
      drumsep5:   { g: 2, n: 'DrumSep 5 parts', sz: '~220 MB', pro: 'splits a drum track into kick, snare, toms, hi-hat and cymbals, cleaner than DrumSep MDX23C; the same download as Drum kit, 5 parts', con: 'it needs a Drums stem to work on; ride and crash stay together', use: 'After a model that gives Drums.' },
      drumsep6:   { g: 2, n: 'DrumSep MDX23C', sz: '~220 MB', pro: 'splits a drum track into kick, snare, toms, hi-hat, ride and crash; the same download as Drum kit, 6 parts', con: 'it needs a Drums stem to work on; slower than DrumSep v2', use: 'After a model that gives Drums.' },
      drumsep:    { g: 2, n: 'DrumSep v2, older', sz: '170 MB', pro: 'splits a drum track into kick, snare, cymbals and toms; the same download as Drum kit', con: 'toms are the weakest part; it needs a Drums stem to work on', use: 'After a model that gives Drums.' },
      blend:      { g: 3, n: 'Custom blend', sz: 'your pick', pro: 'choose which models split the song, what one hands to the next, and which stems you get', con: 'the models run one after another, so it takes as long as all of them together', use: 'Average two vocal models, or give a stem model the song without its vocals.' }
    };
    const MODEL_GROUPS = ['Vocals and instrumental (2 stems)', '4 stems (drums, bass, other, vocals)', 'Piano and more stems', 'Mix models yourself', 'Clean up a recording (noise, reverb, echo, crowd)', 'Split a vocal (lead and backing, male and female)', 'Films and videos (speech, music, effects)'];
    const MODEL_ORDER = [3, 0, 1, 2, 4, 5, 6];   // Custom blend's group comes first
    if (window.ppPickList) window.ppPickList(sel, { info: MODEL_INFO, groups: MODEL_GROUPS, order: MODEL_ORDER, id: 'ppv-ml' });   // without it (an older page) the drop-down stays
    window.__ppvSyncModelList = () => { if (sel.__ppPick) sel.__ppPick.sync(); };
    b.onclick = () => { p.style.display = p.style.display === 'block' ? 'none' : 'block'; if (p.style.display === 'block') { mas.opened(); document.getElementById('ppv-mfloat').style.display = 'none'; } refresh(); };
    $('#ppv-del').onclick = async () => { const mega = sel.value === 'mega'; await deleteModel(sel.value); if (mega) ls('ppvMegaInst', ''); status('Deleted.'); refresh(); };   // Mega: the shared part and every instrument
    async function splitTrack(t) {
      if (splitting || heavyJob) { status('Already splitting or transcribing. Wait for it to finish.'); return; }   // two runs at once is a sure way to run out of memory
      splitting = true; heavyJob = true; go.disabled = true; go.style.display = 'none'; bar.style.width = '0'; let wl = null;
      if (NATIVE) NP.keepAlive({ on: true }).catch(() => {});
      try {
        if (LV() && LV().wake && navigator.wakeLock) { try { wl = await navigator.wakeLock.request('screen'); } catch (e) {} }
        const id = sel.value, want = picked(), cust = custActive(id), engWant = [...new Set(want.concat(...cust.map(c => c.parts)))];
        if (!t) throw new Error('Play or select a track first.');
        if (!engWant.length) throw new Error(id === 'mega' && !megaPicked().length ? 'Download at least one instrument in the Mega list first.' : id === 'blend' && !blendCur() ? 'Make a blend first: tap New blend.' : 'Tick at least one stem.');
        await downloadModel(id, status, !!(LV() && LV().blob));
        const by2 = NATIVE && second.checked ? secondModel(id) : null;    // the second pass's model
        if (by2) await downloadModel(by2, status, !!(LV() && LV().blob));
        let maskNote = '', judgedNative = false;
        const fmt = s0 => Math.floor(s0 / 60) + ':' + String(Math.floor(s0 % 60)).padStart(2, '0');
        // Skeptic: the taggers say "this is sung", but singing needs words. A transcriber listens to the Vocals stem, and any stretch of
        // 3 s or more the taggers kept that has no clear words (at least two real words in a line) is taken out of "keep" and handed to
        // you, set to Cut: humming, held notes, a soft instrument that fooled the taggers. If the transcriber cannot run, nothing changes.
        const skeptic = async j => {
          let cues = null, label = 'Whisper Base';
          try {
            let pk = false; try { pk = NATIVE && (await NP.exists({ id: PK_FILES[0][0] })).ready && (await NP.exists({ id: PK_FILES[1][0] })).ready; } catch (e) {}
            if (pk) label = 'Parakeet';
            status('Listening for clear words (' + label + ')…');
            cues = await transcribeRun(t, { size: pk ? 'parakeet' : 'base_en', lang: '', task: 'transcribe', clean: true, acc: 0, strength: +sl.value, lv: LV(), x: j.x16 }, status);
          } catch (e) { console.warn('word check failed', e); j.note = ((j.note || '') + ' The word check could not run (' + errText(e) + ').').trim(); }
          finally { if (asr) { try { await asr.dispose(); } catch (e) {} asr = null; asrId = ''; } }
          if (!cues) return;
          const JUNK = /^(thank you|thanks for watching|thanks|you|bye|okay|oh|ah|mm+|hmm+|la+|ooh+|woo+)\W*$/i, spans = [];
          for (const c of cues) {
            const txt = String(c.text || '').trim(); if (!txt || JUNK.test(txt)) continue;
            if ((txt.match(/\p{L}{2,}/gu) || []).length < 2) continue;      // not two real words
            const e = c.end > c.start ? c.end : c.start + sungSecs(txt);
            spans.push([c.start - 0.5, e + 0.5]);
          }
          if (j.lyr) for (const q of j.lyr) spans.push(q);               // a stretch the synced lyrics sing is not wordless, whatever the transcriber heard
          const words = (a, b) => spans.some(w => w[0] < b && w[1] > a);
          const keep = [], moved = []; let secs = 0;
          for (const [a, b] of j.keep) {
            const segs = []; let cur = null;                                   // 1 s steps, joined into runs with words / without
            for (let q = a; q < b; q += 1) { const e = Math.min(b, q + 1), w = words(q, e); if (cur && cur.w === w) cur.e = e; else { cur = { s: q, e, w }; segs.push(cur); } }
            for (const g of segs) {
              if (g.w || g.e - g.s < 3) keep.push([g.s, g.e]);                 // words, or a short gap between lines (a breath, a held note)
              else { moved.push({ a: g.s, b: g.e, v: j.nJ, d: [false], why: 'sounds sung, but no clear words' }); secs += g.e - g.s; }
            }
          }
          j.keep = mergeSpans(keep); j.unsure = j.unsure.concat(moved).sort((p, q) => p.a - q.a);
          if (secs) j.note = ((j.note || '') + ' ' + Math.round(secs) + ' second' + (Math.round(secs) === 1 ? '' : 's') + ' sounded sung but had no clear words, so ' + (moved.length > 1 ? 'they were' : 'it was') + ' listed for you, set to Cut.').trim();
        };
        // After the split: taggers judge the Vocals stem; unsure parts go to you. Returns padded keep spans.
        // url: the Vocals stem. rest: the other stems (the level judge sums them). The synced lyrics, when there are complete ones, vote too.
        const judge = async (url, rest) => {
          status('Checking the Vocals stem…');
          const x32 = await decodeMono(url, 32000);
          let inst = null;
          try { for (const u of rest || []) { const y = await decodeMono(u, 32000); if (!inst) inst = y; else for (let i = 0, n = Math.min(inst.length, y.length); i < n; i++) inst[i] += y[i]; } }
          catch (e) { console.warn('level judge: could not read the other stems', e); inst = null; }
          let lyr = null; try { let tg = null; try { tg = loadTags()[t.dbId]; } catch (e) {} const ls1 = subtitleSpans(t.dbId, 3, x32.length / 32000, tg); if (ls1 && ls1.spans) lyr = ls1.spans; } catch (e) {}
          const j = await judgeStem(x32, status, LV(), { inst, lyr });
          await skeptic(j);
          const ref = { cut: [], left: j.unsure, note: j.note ? ' ' + j.note : '' }; let kept = [];   // unsure parts go straight to you (transcriber referees were too slow)
          const msgs = [];
          if (j.cut.length) msgs.push('The judges heard no voice in ' + j.cut.length + ' part' + (j.cut.length > 1 ? 's' : '') + ' of the Vocals stem, so ' + (j.cut.length > 1 ? 'they were' : 'it was') + ' moved out: ' + j.cut.map(c => fmt(c.a) + '–' + fmt(c.b) + ' (' + c.what + ')').join(', ') + '.');
          const cutMsg = msgs.join(' ');
          if (ref.left.length) { status((cutMsg ? cutMsg + ' ' : '') + ref.left.length + ' part' + (ref.left.length > 1 ? 's' : '') + ' still unclear: listen and choose below.'); kept = await reviewClips(ref.left, j.x16, j.nJ, cutMsg); }
          else if (cutMsg) status(cutMsg);
          const sp = mergeSpans(j.keep.concat(kept));
          maskNote = ' Vocal check: ' + (j.cut.length + ref.cut.length ? cutMsg : 'every noisy part of the Vocals stem sounded like a voice.') + (ref.left.length ? ' You judged ' + ref.left.length + ' unclear part' + (ref.left.length > 1 ? 's' : '') + '.' : '') + ref.note;
          const pd = sharpEdges(sp, j.x16);
          return pd.length ? pd : [[-10, -9]];
        };
        status('Decoding audio…');
        let pcm = NATIVE && ['spleeter', 'sp4', 'mdx', 'demucs', 'multi', 'scnet', 'rofo', 'vr', 'mega', 'blend'].includes((MODELS[id] || {}).kind) ? null : await decode(t.url);
        const chk = agree.checked && (stemNames(id).includes('Vocals') || (MODELS[id].kind === 'mega' && stemNames(id).includes('All vocals')));    // no vocal check for models that give no Vocals (clean-up, lead/backing...)
        const mask = null, nmask = null, wantJ = chk && !engWant.includes('Vocals') ? engWant.concat('Vocals') : engWant;
        const res = await run(id, pcm, pcm ? wantJ : engWant, { streamMp3: NATIVE && !pcm && !small.checked && !cust.length && ls('ppvTapMp3') !== '0', judge: chk && !pcm ? ((u, r) => { judgedNative = true; return judge(u, r); }) : null, strength: +sl.value, gpu: false, lv: LV(), quality: +qsel.value, gate: +gsel.value, mask, nmask, second: by2, track: t, nnapi: NATIVE ? nnc.checked : false, tune: NATIVE && nnc.checked && tnc.checked, retry: NATIVE && nnc.checked && rtc.checked, w8: NATIVE && nnc.checked && w8c.checked, coarse: NATIVE ? +(ls('ppvCoarse') || 1) || 1 : 1, rsplit: NATIVE ? +(ls('ppvRsplit') || 0) || 0 : 0 }, status, f => { bar.style.width = (f * 100) + '%'; status('Separating… ' + Math.round(f * 100) + '%'); });
        pcm = null;
        if (chk && !judgedNative && res.Vocals) {               // in-page engines: judge the finished Vocals, then move the cut parts
          const toUrl = e => URL.createObjectURL(e.blob || encode(e).blob);
          const vu = toUrl(res.Vocals); let spans = null;
          const ru = (res.Instrumental ? ['Instrumental'] : Object.keys(res).filter(n => n !== 'Vocals')).map(n => toUrl(res[n]));
          try { spans = await judge(vu, ru); } catch (e) { console.warn('vocal check failed', e); maskNote = ' Vocal check failed (' + errText(e) + '), so the stems were left as they came out.'; }
          ru.forEach(u => URL.revokeObjectURL(u));
          const m = spans ? makeMask(spans, 3) : null;
          const V = await decode(vu); URL.revokeObjectURL(vu);
          const ex = []; for (const n of ['Instrumental', 'Other']) if (res[n]) { const u = toUrl(res[n]); ex.push([n, await decode(u)]); URL.revokeObjectURL(u); }
          if (m) { status('Moving the cut parts out of Vocals…'); m.process(V[0], V[1], ex.map(q => q[1])); }
          res.Vocals = encode(V); for (const [n, c] of ex) res[n] = encode(c);
          if (!want.includes('Vocals')) delete res.Vocals;
        }
        const custDone = [];
        if (cust.length) {
          status('Making custom stems…'); await tick();
          for (const c of cust) { try { res[c.name] = await custMix(c, res); custDone.push(c.name); } catch (e) { console.warn('custom stem failed', e); maskNote += ' Custom stem ' + c.name + ' failed (' + errText(e) + ').'; } }
          for (const n of engWant) if (!want.includes(n)) delete res[n];   // only needed for the custom stems
        }
        const outW = want.concat(custDone);
        const files = []; let vidFail = 0;
        // The Android engines' WAV is about 7x smaller as MP3. All stems start encoding at once, in background threads.
        const encd = {}, frac = {}; let lastPct = -1, muxing = false;
        const encStatus = () => { const k = Object.keys(frac); if (!k.length || muxing) return; const p = Math.round(k.reduce((a, q) => a + frac[q], 0) / k.length * 100); if (p !== lastPct) { lastPct = p; status('Encoding ' + (k.length > 1 ? k.length + ' stems' : k[0]) + '… ' + p + '%'); } };
        status('Encoding…'); await tick();
        // Stems that came out silent (an instrument the song doesn't have) are not saved, unless every stem is silent.
        const enc0 = {}, silent = [];
        for (const n of outW) { if (res[n]) { enc0[n] = res[n].blob ? res[n] : encode(res[n]); delete res[n]; } }
        let keepN = outW.filter(n => enc0[n]);
        if (skipSil.checked && keepN.length > 1) {
          for (const n of keepN) { try { if (enc0[n].silent != null ? enc0[n].silent : await stemSilent(enc0[n].blob)) silent.push(n); } catch (e) { console.warn('silence check failed', e); } }   // stems saved as MP3 during the split carry their own verdict
          if (silent.length < keepN.length) { keepN = keepN.filter(n => !silent.includes(n)); silent.forEach(n => delete enc0[n]); }
          else silent.length = 0;
        }
        // WAV from the Android engines: 192 kbps MP3 (the default), or Opus when Smaller split tracks is on (about half the size; MP3 if it fails).
        const toMp3 = (n, e) => wavToMp3(e.blob, f => { frac[n] = f; encStatus(); }).then(mp => mp ? { blob: mp, ext: 'mp3' } : e, err => { console.warn('WAV to MP3 failed, keeping the WAV:', err); return e; });
        for (const n of keepN) {
          const e = enc0[n]; delete enc0[n];
          if (e.ext !== 'wav') { encd[n] = Promise.resolve(e); continue; }
          frac[n] = 0;
          encd[n] = !small.checked ? toMp3(n, e)
            : wavToOpus(e.blob, f => { frac[n] = f; encStatus(); }).catch(err => { console.warn('WAV to Opus failed, using MP3:', err); return null; })
              .then(op => op ? { blob: op, ext: 'ogg' } : toMp3(n, e));
        }
        for (const n of keepN) {
          const e = await encd[n]; delete encd[n];
          let blob = e.blob, ext = e.ext;
          if (vid.checked && (t.kind === 'video' || t.convertedFromVideo)) {   // a song turned into audio with To MP3 still holds its video
            muxing = true;
            try { blob = await muxVideo(t.url, e.blob, f => status('Adding video to ' + n + '… ' + Math.round(f * 100) + '%')); ext = blob.type.includes('mp4') ? 'mp4' : 'webm'; }
            catch (err) { console.error(err); vidFail++; blob = e.blob; ext = e.ext; }
          }
          files.push(new File([blob], t.title + ' (' + n + ').' + ext, { type: blob.type }));
        }
        videoBlobCache = null; videoBlobFor = null;
        // Notes as MIDI: Basic Pitch on each pitched stem, one file with a track per stem (a failure never stops the split)
        let midiNote = '';
        if (midiSw.checked) {
          const unp = /\b(drums?|drum kit|kick|snare|toms?|hi-?hat|cymbals?|ride|crash|percussion|claps?|crowd|noise|reverb|echo|breath|room|applause|effects?|sfx)\b/i;
          const parts = [];
          for (let k = 0; k < keepN.length; k++) {
            if (unp.test(keepN[k])) continue;
            const u = URL.createObjectURL(files[k]);
            try { const r = await basicPitch(u, status, 'Finding the notes in ' + keepN[k]); if (r.notes.length) parts.push({ name: keepN[k], notes: r.notes }); }
            catch (e) { console.warn('Basic Pitch failed on', keepN[k], e); }
            finally { URL.revokeObjectURL(u); }
          }
          if (parts.length) {
            const nm = t.title.replace(/[\\/:*?"<>|]+/g, '_') + ' (notes).mid', mb = midiFile(parts);
            try { if (window.ppSaveBlob) await window.ppSaveBlob(mb, nm); else { const a = document.createElement('a'); a.href = URL.createObjectURL(mb); a.download = nm; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
              midiNote = ' Notes saved as ' + nm + '.'; }
            catch (e) { console.warn('saving the MIDI failed', e); midiNote = ' Saving the MIDI failed (' + errText(e) + ').'; }
          } else midiNote = ' No notes found for MIDI.';
        }
        addSplit(files, { srcId: t.dbId, srcTitle: t.title, makePlaylist: mkpl.checked, showInTab: mkpl.checked && pltab.checked });
        status('Done. Added ' + files.length + ' split track' + (files.length > 1 ? 's' : '') + ' to Split tracks' + (mkpl.checked ? ' + a playlist.' : '.') + (window.__ppLastSep || '') + maskNote + midiNote + (silent.length ? ' Not saved, silent: ' + silent.join(', ') + '.' : '') + (vidFail ? ' ' + vidFail + ' stem' + (vidFail > 1 ? 's' : '') + ' saved as audio only (video failed).' : ''));
      } catch (e) { console.error(e); status('Error: ' + errText(e)); if (window.ppToast) window.ppToast('Splitting failed: ' + errText(e)); }
      if (NATIVE) NP.keepAlive({ on: false }).catch(() => {});
      wl && wl.release().catch(() => {});
      splitting = false; heavyJob = false; go.disabled = false; go.style.display = ''; refresh();
    }
    // The person judges the parts the AIs disagree on. Each row plays the Vocals stem for that part, with Keep or Cut.
    // A part that is partly singing and partly noise can be fine-tuned: it opens as a strip of short blocks (1 s, or 0.5 s
    // in a short part) that you tap to keep or cut, with a playhead moving along the strip while it plays.
    // Resolves with the kept [a, b] spans.
    const RV_CSS = '.ppv-rv{margin:10px 0 6px;padding:12px;border:1px solid var(--line,#2b2d35);border-radius:16px;background:var(--bg,#0c0d10);font:13px/1.4 Inter,system-ui,sans-serif;color:var(--text,#e8e8ea)}' +
      '.ppv-rv .rv-msg{font-size:12px;color:var(--text-dim,#8b8c93);margin:0 0 8px;overflow-wrap:anywhere}.ppv-rv .rv-head{font-weight:650;margin:0 0 10px}' +
      '.ppv-rv .rv-list{max-height:52vh;overflow:auto;margin:0 -4px;padding:0 4px}' +
      '.ppv-rv .rv-row{padding:10px 0;border-top:1px solid var(--line,#2b2d35)}.ppv-rv .rv-row:first-child{border-top:0}' +
      '.ppv-rv .rv-top{display:flex;align-items:center;gap:10px}' +
      '.ppv-rv button{width:auto!important;min-height:0!important;margin:0!important;font:600 13px Inter,system-ui,sans-serif!important;border-radius:10px!important;cursor:pointer}' +
      '.ppv-rv .rv-play{flex:none;width:38px!important;height:38px;border-radius:50%!important;border:0!important;padding:0!important;background:color-mix(in srgb,var(--accent,#6ee7d0) 16%,transparent)!important;color:var(--accent,#6ee7d0)!important;font-size:14px!important}' +
      '.ppv-rv .rv-play.on{background:var(--accent,#6ee7d0)!important;color:#06231d!important}' +
      '.ppv-rv .rv-t{flex:1;min-width:0}.ppv-rv .rv-t b{display:block;font-size:14px;font-variant-numeric:tabular-nums}.ppv-rv .rv-t small{color:var(--text-dim,#8b8c93);font-size:11.5px}' +
      '.ppv-rv .rv-seg{flex:none;display:flex;padding:3px;border-radius:12px;background:var(--line,#2b2d35)}' +
      '.ppv-rv .rv-seg button{height:32px;padding:0 12px!important;border:0!important;background:transparent!important;color:var(--text-dim,#8b8c93)!important}' +
      '.ppv-rv .rv-seg button.on[data-k]{background:var(--accent,#6ee7d0)!important;color:#06231d!important}.ppv-rv .rv-seg button.on[data-c]{background:#e5484d!important;color:#fff!important}' +
      '.ppv-rv .rv-seg button.mix{background:var(--bg-elev,#16171b)!important;color:var(--text,#e8e8ea)!important}' +
      '.ppv-rv .rv-fine{display:block;margin:8px 0 0 48px!important;padding:0!important;border:0!important;background:none!important;color:var(--accent,#6ee7d0)!important;font-size:12px!important}' +
      '.ppv-rv .rv-strip{display:flex;flex-wrap:wrap;gap:3px;margin:8px 0 0 48px}' +
      '.ppv-rv .rv-strip button{flex:0 0 auto;width:30px!important;height:30px;padding:0!important;border:0!important;border-radius:6px!important;font-size:9.5px!important;font-weight:600!important;background:var(--accent-dim,#3a5f57)!important;color:var(--text,#e8e8ea)!important;position:relative}' +
      '.ppv-rv .rv-strip button.cut{background:repeating-linear-gradient(-45deg,#5a2326 0 4px,#3a1a1c 4px 8px)!important;color:#f3a6a8!important}' +
      '.ppv-rv .rv-strip button.now{outline:2px solid var(--text,#fff);outline-offset:1px}' +
      '.ppv-rv .rv-hint{margin:6px 0 0 48px;font-size:11.5px;color:var(--text-dim,#8b8c93)}' +
      '.ppv-rv .rv-foot{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}.ppv-rv .rv-foot button{height:40px;padding:0 14px!important;border:1px solid var(--line,#2b2d35)!important;background:transparent!important;color:var(--text,#e8e8ea)!important}' +
      '.ppv-rv .rv-foot .rv-done{margin-left:auto!important;border:0!important;background:var(--accent,#6ee7d0)!important;color:#06231d!important;padding:0 22px!important}';
    function reviewClips(clips, x, nJ, cutMsg) {
      return new Promise(done => {
        const pauseSong = () => { try { const A = window.__ppApi; A && A.pause && A.pause(); } catch (e) {} };
        pauseSong();   // the song would play over the clips
        if (!document.getElementById('ppv-rv-css')) { const c = document.createElement('style'); c.id = 'ppv-rv-css'; c.textContent = RV_CSS; document.head.appendChild(c); }
        const fmt = s0 => Math.floor(s0 / 60) + ':' + String(Math.floor(s0 % 60)).padStart(2, '0');
        const fmt1 = s0 => { const m = Math.floor(s0 / 60), r = s0 - m * 60; return m + ':' + (r < 10 ? '0' : '') + r.toFixed(r % 1 ? 1 : 0); };
        // each part is a row of blocks, each kept or cut; Keep / Cut set them all
        const C = clips.map(c => { const len = c.b - c.a, B = len <= 6 ? 0.5 : 1, n = Math.max(1, Math.round(len / B)); return { c, B: len / n, n, keep: Array.from({ length: n }, (_, i) => c.d && c.d.length ? !!c.d[Math.min(c.d.length - 1, Math.floor((i + 0.5) * c.d.length / n))] : c.v * 2 > nJ), open: false }; });   // c.d: starting Keep/Cut per second
        const state = k => k.keep.every(Boolean) ? 'keep' : k.keep.some(Boolean) ? 'mix' : 'cut';
        const box = document.createElement('div'); box.className = 'ppv-rv';
        let ctx = null, src = null, playing = -1, t0 = 0, off = 0, raf = 0;
        const PAD = 0.3;
        const stop = () => { try { src && src.stop(); } catch (e) {} src = null; playing = -1; cancelAnimationFrame(raf); draw(); };
        const tickHead = () => {
          if (playing < 0 || !ctx) return;
          const k = C[playing], at = ctx.currentTime - t0 + off - PAD, i = Math.floor(at / k.B);
          box.querySelectorAll('.rv-strip button.now').forEach(b => b.classList.remove('now'));
          const cur = box.querySelector('.rv-row[data-i="' + playing + '"] .rv-strip button[data-b="' + i + '"]'); if (cur) cur.classList.add('now');
          raf = requestAnimationFrame(tickHead);
        };
        const play = i => {
          if (playing === i) return stop(); stop(); pauseSong();
          ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
          const c = clips[i], a = Math.max(0, Math.floor((c.a - PAD) * 16000)), b = Math.min(x.length, Math.ceil((c.b + PAD) * 16000));
          if (b <= a) return; const buf = ctx.createBuffer(1, b - a, 16000), ch = buf.getChannelData(0); ch.set(x.subarray(a, b));
          // quiet parts (soft piano, a faint voice) were too quiet to judge: bring each clip's peak up to 0.8 (at most 40x, so near-silence is not blasted)
          let pk = 0; for (let q = 0; q < ch.length; q++) { const v = Math.abs(ch[q]); if (v > pk) pk = v; }
          if (pk > 1e-5) { const g = Math.min(40, 0.8 / pk); if (g > 1.05) for (let q = 0; q < ch.length; q++) ch[q] *= g; }
          off = a / 16000 - (c.a - PAD);   // the lead-in is shorter at the very start of the song
          src = ctx.createBufferSource(); src.buffer = buf; src.connect(ctx.destination); src.onended = () => { if (playing === i) { src = null; playing = -1; cancelAnimationFrame(raf); draw(); } };
          ctx.resume && ctx.resume(); t0 = ctx.currentTime; src.start(); playing = i; draw(); tickHead();
        };
        const finish = () => {
          stop(); try { ctx && ctx.close(); } catch (e) {} box.remove();
          const out = [];
          C.forEach(k => { for (let i = 0; i < k.n;) { if (!k.keep[i]) { i++; continue; } let j = i; while (j < k.n && k.keep[j]) j++; out.push([k.c.a + i * k.B, k.c.a + j * k.B]); i = j; } });
          done(out);
        };
        const scrollParent = el => { for (let e = el.parentElement; e; e = e.parentElement) { const o = getComputedStyle(e).overflowY; if ((o === 'auto' || o === 'scroll') && e.scrollHeight > e.clientHeight) return e; } return null; };
        function draw() {
          const l0 = box.querySelector('.rv-list'), sc0 = l0 ? l0.scrollTop : 0, par = box.isConnected ? scrollParent(box) : null, ps = par ? par.scrollTop : 0;
          const nMix = C.filter(k => state(k) === 'mix').length;
          box.innerHTML = (cutMsg ? '<div class="rv-msg">' + cutMsg + '</div>' : '') +
            '<div class="rv-head">' + clips.length + ' part' + (clips.length > 1 ? 's' : '') + ' to check: the taggers were not sure, or the part sounds like one they cut (or like the singing). Each starts on the AIs\' best guess. Play each one and keep what is singing. Nothing is cut until you press Done.</div>' +
            '<div class="rv-list">' + C.map((k, i) => {
              const c = k.c, st = state(k), kept = k.keep.filter(Boolean).length * k.B;
              return '<div class="rv-row" data-i="' + i + '"><div class="rv-top">' +
                '<button type="button" class="rv-play' + (playing === i ? ' on' : '') + '" data-p="' + i + '" aria-label="' + (playing === i ? 'Stop' : 'Play this part') + '">' + (playing === i ? '■' : '▶') + '</button>' +
                '<div class="rv-t"><b>' + fmt(c.a) + '–' + fmt(c.b) + '</b><small>' + (st === 'mix' ? 'Mixed: ' + kept.toFixed(kept % 1 ? 1 : 0) + ' of ' + (c.b - c.a).toFixed(0) + ' s kept' : c.v + ' of ' + nJ + ' heard a voice') + (c.why ? ' · ' + c.why : '') + '</small></div>' +
                '<div class="rv-seg"><button type="button" data-k="' + i + '" class="' + (st === 'keep' ? 'on' : st === 'mix' ? 'mix' : '') + '">Keep</button><button type="button" data-c="' + i + '" class="' + (st === 'cut' ? 'on' : st === 'mix' ? 'mix' : '') + '">Cut</button></div></div>' +
                (k.n > 1 ? (k.open
                  ? '<div class="rv-strip">' + k.keep.map((v, b) => '<button type="button" data-i="' + i + '" data-b="' + b + '" class="' + (v ? '' : 'cut') + '" aria-label="' + fmt1(c.a + b * k.B) + (v ? ' kept' : ' cut') + '">' + (b % (k.B < 1 ? 2 : 1) ? '' : Math.round(c.a + b * k.B) % 60) + '</button>').join('') + '</div>' +
                    '<div class="rv-hint">Tap a block to keep or cut it (' + (k.B < 1 ? 'half a second' : 'about a second') + ' each). The outline follows the music while it plays.</div>' +
                    '<button type="button" class="rv-fine" data-f="' + i + '">Done fine-tuning</button>'
                  : '<button type="button" class="rv-fine" data-f="' + i + '">Partly singing? Fine-tune this part</button>') : '') +
                '</div>';
            }).join('') + '</div>' +
            '<div class="rv-foot"><button type="button" data-all="1">Keep all</button><button type="button" data-all="0">Cut all</button><button type="button" class="rv-done" data-done="1">Done</button></div>';
          const l1 = box.querySelector('.rv-list'); if (l1) l1.scrollTop = sc0; if (par) par.scrollTop = ps;   // a click must not throw you back to the top
          if (playing >= 0) { const cur = box.querySelector('.rv-row[data-i="' + playing + '"]'); cur && cur.scrollIntoView({ block: 'nearest' }); }
        }
        box.addEventListener('click', e => {
          const b = e.target.closest('button'); if (!b) return; const d = b.dataset; e.stopPropagation();
          if (d.b != null) { const k = C[+d.i]; k.keep[+d.b] = !k.keep[+d.b]; const sc = box.querySelector('.rv-list').scrollTop; draw(); box.querySelector('.rv-list').scrollTop = sc; if (playing >= 0) tickHead(); return; }
          if (d.p != null) play(+d.p);
          else if (d.k != null) { C[+d.k].keep.fill(true); draw(); }
          else if (d.c != null) { C[+d.c].keep.fill(false); draw(); }
          else if (d.f != null) { const k = C[+d.f]; k.open = !k.open; const sc = box.querySelector('.rv-list').scrollTop; draw(); box.querySelector('.rv-list').scrollTop = sc; }
          else if (d.all != null) { C.forEach(k => k.keep.fill(d.all === '1')); draw(); }   // sets every part; you can still play and change any of them
          else if (d.done) finish();
        });
        draw(); st.insertAdjacentElement('afterend', box); box.scrollIntoView({ block: 'nearest' });
      });
    }
    go.onclick = () => { const A = window.__ppApi; return splitTrack(A && A.tracks()[A.currentIndex()]); };
    window.__ppSplitTrack = t => splitTrack(t);
    try { smartUI(p, { mas, status, LV, sel, sl, prog: f => { document.querySelectorAll('.ppv-bar-tag i').forEach(e => { e.style.width = (f * 100) + '%'; }); } }); } catch (e) { console.error(e); }
    refresh();
  }
  // ================= Settings, Downloads: everything the app has downloaded, in one place =================
  // Lists what is really on the phone, wherever it lives (the app's models folder, this page's model store, the
  // transformers.js cache, the translator's language packs), grouped by feature with its size, each with Remove.
  // Below that, the add-ons that are not installed yet, each with Install (the same download each feature does itself).
  (function downloadsManager(){
    const box = document.getElementById('downloads-section'); if (!box) return;
    const listEl = box.querySelector('#dl-installed'), availEl = box.querySelector('#dl-available'), sumEl = box.querySelector('#dl-summary');
    const TC = 'transformers-cache';
    const TR = () => window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.PPTranslate;
    const LANG = (() => { try { return new Intl.DisplayNames(['en'], { type: 'language' }); } catch (e) { return null; } })();
    const mb = b => b >= 1073741824 ? (b / 1073741824).toFixed(2) + ' GB' : b >= 1048576 ? Math.round(b / 1048576) + ' MB' : b > 0 ? Math.max(1, Math.round(b / 1024)) + ' KB' : '';
    const short = s => String(s || '').replace(/\s*\([^)]*\)\s*$/, '');
    const chat = () => window.__ppvChatModels || {};
    let busy = false;

    // which feature a stored file belongs to
    function groupOf(id) {
      for (const [mid, m] of Object.entries(MODELS)) {
        if (m.blendOnly || m.kind === 'blend') continue;   // their files belong to the models themselves
        if (parts(mid).some(([k]) => k === id) || (m.kind === 'sp4' && id.startsWith('sp4f_')) || (mid === 'spleeter2' && (id === 'vocals' || id === 'accomp')))
          return { key: 'stem:' + mid, name: 'Stem splitter: ' + short(m.label), kind: 'AI' };
      }
      for (const [s, pre] of Object.entries(WHN)) if (id === pre + '_enc' || id === pre + '_dec' || id === pre + '_encf')
        return { key: 'wh:' + s, name: 'Lyrics and subtitles: Whisper ' + short(WH[s] ? WH[s][1] : s), kind: 'AI' };
      if (/^pk_/.test(id)) return { key: 'pk', name: 'Lyrics and subtitles: Parakeet', kind: 'AI' };
      if (/^tg(h)?_/.test(id)) return { key: 'tag', name: 'Auto-tagging (genre, mood, instruments)', kind: 'AI' };
      { const tm = Object.values(HYMT).find(m => m.lid === id); if (tm) return { key: 'hymt:' + id, name: 'Translator: ' + tm.n, kind: 'AI' }; }
      if (/^(llm|lm)_/.test(id)) { const m = Object.values(chat()).find(c => c.lid === id); return { key: 'chat:' + id, name: 'Bloopy chat: ' + (m ? short(m.label) : id), kind: 'AI' }; }
      if (/^ww_/.test(id)) return { key: 'ww', name: 'Bloopy wake word', kind: 'AI' };
      // one small record per song that auto-tagging made (its sound, for Similar songs and smart playlists): song data, not a download
      if (/^emb_/.test(id)) return { key: 'emb', name: 'Sound fingerprints for Similar songs', kind: 'Song data', data: true };
      if (/^ss_/.test(id)) return { key: 'ss', name: 'Sound Search (CLAP2)', kind: 'AI' };
      if (/^snd_/.test(id)) return { key: 'snd', name: 'What Sound Search heard', kind: 'Song data', data: true };
      return { key: 'other:' + id, name: id, kind: 'File' };
    }

    // ---------- what is installed ----------
    async function scan() {
      const groups = new Map(), add = (g, item) => { let x = groups.get(g.key); if (!x) groups.set(g.key, x = Object.assign({ bytes: 0, items: [] }, g)); x.items.push(item); x.bytes += item.bytes || 0; };
      let free = null;
      if (NATIVE && NP.listModels) {
        try {
          const r = await NP.listModels(); free = r.free;
          for (const f of r.files || []) {
            const n = f.name, part = /\.part$/.test(n), qnn = /\.qnn\.onnx$/.test(n);
            const id = n.replace(/\.qnn\.onnx$/, '').replace(/\.(onnx|litertlm|part)$/, '');
            const g = groupOf(id);
            add(part ? { key: 'part', name: 'Unfinished downloads', kind: 'File' } : g, { where: part || qnn ? 'raw' : 'native', id, name: n, bytes: f.bytes });
          }
        } catch (e) { console.warn('listModels failed', e); }
      }
      try {                                                            // this page's own model store (every model in a browser; small extras in the app)
        const db = await idb();
        await new Promise(res => {
          const q = db.transaction('models').objectStore('models').openCursor();
          q.onsuccess = () => { const c = q.result; if (!c) return res(); const v = c.value, k = String(c.key);
            const bytes = v ? (v.size || v.byteLength || v.length || 0) : 0;
            add(k === 'tg_manifest' ? groupOf('tg_') : groupOf(k), { where: 'idb', id: k, bytes }); c.continue(); };
          q.onerror = () => res();
        });
      } catch (e) { console.warn('model store scan failed', e); }
      try {                                                            // transformers.js downloads (chat in a browser, voice, embeddings, web Whisper)
        if (window.caches && (await caches.has(TC))) {
          const c = await caches.open(TC);
          for (const req of await c.keys()) {
            const m = /huggingface\.co\/([^/]+\/[^/]+)\/resolve\//.exec(req.url), repo = m ? m[1] : 'other';
            const res = await c.match(req), bytes = +(res && res.headers.get('content-length')) || 0;
            const wh = Object.entries(WH).find(([, v]) => v[0] === repo), ch = Object.values(chat()).find(v => v.id === repo);
            const name = wh ? 'Lyrics and subtitles: Whisper ' + short(wh[1][1]) + ' (web)' : ch ? 'Bloopy chat: ' + short(ch.label) + ' (web)' :
              /Kokoro/i.test(repo) ? 'Bloopy voice (Kokoro)' : /MiniLM/i.test(repo) ? 'Smart search (MiniLM)' : /moonshine/i.test(repo) ? 'Voice commands (Moonshine)' : repo;
            add({ key: 'tc:' + repo, name, kind: 'AI' }, { where: 'cache', url: req.url, bytes });
          }
        }
      } catch (e) { console.warn('cache scan failed', e); }
      if (NATIVE && TR() && TR().listPacks) {
        try { for (const l of (await TR().listPacks()).packs || []) add({ key: 'tr:' + l, name: 'Translation: ' + ((LANG && LANG.of(l)) || l), kind: 'Language pack' }, { where: 'lang', id: l, bytes: 0 }); }
        catch (e) { console.warn('listPacks failed', e); }
      }
      if (free == null) { try { const est = navigator.storage && await navigator.storage.estimate(); if (est) free = est.quota - est.usage; } catch (e) {} }
      return { groups: [...groups.values()].sort((a, b) => b.bytes - a.bytes), free };
    }

    async function removeGroup(g) {
      for (const it of g.items) {
        try {
          if (it.where === 'native') await NP.remove({ id: it.id });
          else if (it.where === 'raw') await NP.removeRaw({ name: it.name });
          else if (it.where === 'idb') await idbDel(it.id);
          else if (it.where === 'cache') await (await caches.open(TC)).delete(it.url);
          else if (it.where === 'lang') await TR().deletePack({ lang: it.id });
        } catch (e) { console.warn('remove failed', it, e); }
      }
      if (g.key === 'tag') { try { await resetHeads(); } catch (e) {} }
      if (g.key === 'snd' && window.PPSound) window.PPSound.forget();
    }

    // ---------- what can be installed ----------
    function catalog(have) {
      const out = [], has = k => have.has(k);
      for (const [mid, m] of Object.entries(MODELS)) {
        if ((m.nativeOnly && !NATIVE) || m.blendOnly || m.kind === 'blend') continue;
        out.push({ key: 'stem:' + mid, name: 'Stem splitter: ' + short(m.label), size: (/\(([^)]*)\)/.exec(m.label) || [])[1] || '',
          installed: has('stem:' + mid), install: s => downloadModel(mid, s, true) });
      }
      if (NATIVE) {
        for (const s of Object.keys(WH)) {
          if (WH[s][2] && WH[s][2].pk) out.push({ key: 'pk', name: 'Lyrics and subtitles: Parakeet', size: '~650 MB', installed: has('pk'), install: async st => { await pkFiles(st); try { await pkVocab(); } catch (e) {} } });
          else out.push({ key: 'wh:' + s, name: 'Lyrics and subtitles: Whisper ' + short(WH[s][1]), size: (/\(~?([^,)]*)/.exec(WH[s][1]) || [])[1] || '',
            installed: has('wh:' + s), install: st => whNativeFiles(s, st, false) });
        }
        for (const m of Object.values(chat())) {
          if (!m.lid) continue;
          const url = m.url || ('https://huggingface.co/' + m.id + '/resolve/main/' + m.file);
          out.push({ key: 'chat:' + m.lid, name: 'Bloopy chat: ' + short(m.label), size: m.mb ? mb(m.mb * 1048576) : '', installed: has('chat:' + m.lid), install: st => nativeFetch(m.lid, url, st) });
        }
      }
      out.push({ key: 'tag', name: 'Auto-tagging (genre, mood, instruments)', size: '~60 MB', installed: has('tag'), install: async st => {
        for (const k of Object.keys(TAG_FILES)) { try { await ensureTagFile(k, st, true); } catch (e) { if (k !== 'tg_hgenre' && k !== 'tg_effstyle') throw e; } }
        await loadHeads(st, true);
      } });
      if (NATIVE && window.PPSound) out.push({ key: 'ss', name: 'Sound Search (CLAP2)', size: '~330 MB', installed: has('ss'), install: st => window.PPSound.install(t => st(t)) });
      return out;
    }

    // ---------- drawing ----------
    const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
    const btn = (k, t, cls) => '<button type="button" class="lt-btn dl-btn' + (cls ? ' ' + cls : '') + '" data-dl="' + esc(k) + '">' + t + '</button>';
    const ICO = {
      stem: '<path d="M4 10v4M8 6v12M12 9v6M16 4v16M20 10v4"/>',
      words: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 13h4M13 13h4M7 16h7"/>',
      tag: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.3"/>',
      chat: '<path d="M4 5h16v11H9l-5 4z"/>',
      lang: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18"/>',
      print: '<path d="M12 4a7 7 0 00-7 7v2M12 8a3 3 0 00-3 3v3c0 2-1 4-2 5M12 8a3 3 0 013 3v2c0 3 1 5 2 6M19 11a7 7 0 00-3.5-6M12 12v3c0 2 1 4 2 5"/>',
      file: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/>'
    };
    const icoOf = k => /^stem:/.test(k) ? 'stem' : /^(wh:|pk)/.test(k) ? 'words' : k === 'tag' || k === 'ss' ? 'tag' : /^(chat:|ww|tc:)/.test(k) ? 'chat' : /^tr:/.test(k) ? 'lang' : k === 'emb' || k === 'snd' ? 'print' : 'file';
    const ico = k => '<span class="dl-ico dl-ico-' + icoOf(k) + '"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICO[icoOf(k)] + '</svg></span>';
    // "Stem splitter: Demucs" shows as a small "Stem splitter" over a big "Demucs"
    const nm = n => { const m = /^([^:]+):\s*(.+)$/.exec(n); return m ? '<small>' + esc(m[1]) + '</small><b>' + esc(m[2]) + '</b>' : '<b>' + esc(n) + '</b>'; };
    const card = (k, name, sub, action) => '<div class="settings-row dl-row dl-card">' + ico(k) + '<div class="settings-row-text dl-t">' + nm(name) +
      '<div class="settings-row-sub">' + sub + '</div><div class="settings-row-sub dl-msg" hidden></div></div>' + action + '</div>';
    let last = null;
    async function render() {
      if (busy) return;
      sumEl.textContent = 'Checking what is on this device…';
      const r = await scan(); last = r;
      const dl = r.groups.filter(g => !g.data), data = r.groups.filter(g => g.data);
      const total = dl.reduce((a, g) => a + g.bytes, 0);
      sumEl.textContent = (dl.length ? dl.length + ' installed, ' + (mb(total) || '0 MB') : 'Nothing downloaded yet') + (r.free != null ? ' · ' + mb(r.free) + ' free' : '') + '.';
      const bar = r.free != null && total ? '<div class="dl-bar" aria-hidden="true"><i style="width:' + Math.max(2, Math.min(100, 100 * total / (total + r.free))).toFixed(1) + '%"></i></div>' : '';
      listEl.innerHTML = bar + '<div class="dl-h">On this phone</div>' + (dl.length
        ? dl.map(g => card(g.key, g.name, esc(g.kind) + (g.bytes ? ' · <span class="dl-size">' + mb(g.bytes) + '</span>' : ''), btn('rm:' + g.key, 'Remove', 'danger'))).join('') +
          (dl.length > 1 ? '<div class="dl-all">' + btn('rm:*', 'Remove all downloads', 'danger') + '</div>' : '')
        : '<div class="settings-row-sub dl-none">Nothing downloaded yet. AI features download their models the first time you use them, or install them below.</div>') +
        data.map(g => '<div class="dl-h">Song data</div>' + card(g.key, g.name, g.items.length + ' song' + (g.items.length === 1 ? '' : 's') + (g.bytes ? ' · <span class="dl-size">' + mb(g.bytes) + '</span>' : '') +
          (g.key === 'snd' ? '<br>Made by Sound Search. Removing it means your songs have to be heard again.' : '<br>Made by auto-tagging. Removing them switches Similar songs off until your songs are tagged again.'), btn('rm:' + g.key, 'Remove', 'danger quiet'))).join('');
      const have = new Set(r.groups.map(g => g.key));
      const cat = catalog(have).filter(c => !c.installed);
      availEl.innerHTML = '<div class="dl-h">Available to install</div>' + (cat.length ? cat.map(c => card(c.key, c.name, esc(c.size ? 'About ' + c.size.replace(/^~/, '') : 'AI model'), btn('in:' + c.key, 'Install', 'go'))).join('') : '<div class="settings-row-sub dl-none">Everything is installed.</div>') +
        (NATIVE ? '<div class="settings-row-sub dl-foot">Translation language packs download by themselves the first time you translate into a language.</div>'
                : '<div class="settings-row-sub dl-foot">In a browser, Whisper, Bloopy’s chat and voice download the first time you use them.</div>');
      availEl._cat = cat;
    }
    box.addEventListener('click', async e => {
      const b = e.target.closest('[data-dl]'); if (!b || busy || !last) return;
      const [op, key] = [b.dataset.dl.slice(0, 2), b.dataset.dl.slice(3)];
      const row = b.closest('.dl-row'), msg = row && row.querySelector('.dl-msg');
      const say = t => { if (msg) { msg.hidden = !t; msg.textContent = t || ''; } else sumEl.textContent = t; };
      if (op === 'rm') {
        const gs = key === '*' ? last.groups.filter(g => !g.data) : last.groups.filter(g => g.key === key);   // song data is never part of "all downloads"
        if (!gs.length) return;
        const what = key === '*' ? 'all downloads (' + mb(gs.reduce((a, g) => a + g.bytes, 0)) + ')' : '“' + gs[0].name + '”';
        if (!confirm(gs[0].key === 'snd' ? 'Remove what Sound Search heard in ' + gs[0].items.length + ' songs? It has to listen to them again before you can search. Your songs stay.' : gs[0].data ? 'Remove the sound fingerprints of ' + gs[0].items.length + ' songs? Similar songs stops working until your songs are tagged again. Your songs and their tags stay.'
          : 'Remove ' + what + '? It downloads again the next time it is needed.')) return;
        busy = true; box.querySelectorAll('[data-dl]').forEach(x => x.disabled = true); say('Removing…');
        for (const g of gs) await removeGroup(g);
        busy = false; render();
      } else {
        if (heavyJob) { say('Wait until the split or transcription that is running has finished.'); return; }
        const c = (availEl._cat || []).find(x => x.key === key); if (!c) return;
        busy = true; box.querySelectorAll('[data-dl]').forEach(x => x.disabled = true); say('Starting…');
        try { await c.install(t => say(String(t))); say('Installed.'); }
        catch (err) { say('Install failed: ' + errText(err)); busy = false; box.querySelectorAll('[data-dl]').forEach(x => x.disabled = false); return; }
        busy = false; render();
      }
    });
    // drawn when Settings is opened (scanning big caches costs a moment), and again after each change
    let seen = false;
    const io = window.IntersectionObserver ? new IntersectionObserver(es => { if (es.some(x => x.isIntersecting) && !seen) { seen = true; render(); } }) : null;
    if (io) io.observe(box); else render();
    box.querySelector('#dl-refresh') && box.querySelector('#dl-refresh').addEventListener('click', () => render());
    window.__ppDownloads = { render, scan };
  })();

  // ---------- Stem Jam (Games): the notes to play, heard by AI ----------
  // ADTOF (2 MB) hears every drum hit in the whole song (it did better there than on the Drums stem), SwiftF0 (135 KB)
  // follows the singer's pitch in the Vocals stem, Beat This! gives the beat lines. Each model reads the song in 30 s
  // pieces with a little audio either side, so memory stays flat and the phone's engine gets modest tensors.
  // The game (www/games/rhythm) turns these into notes; this part only listens.
  const rgRun = async (key, x, sr, hop, ch, side, status, label) => {
    await ensureTagFile(key, status, false);
    if (!NATIVE) await loadOrt();
    const s = await makeSession(key, false, null), W = 30 * sr, L = Math.round(side * sr);
    const nOut = Math.ceil(x.length / hop), out = new Float32Array(nOut * ch);
    try {
      for (let s0 = 0; s0 < x.length; s0 += W) {
        status(label + ' ' + Math.round(100 * s0 / x.length) + '%');
        const a0 = Math.max(0, s0 - L), seg = x.slice(a0, Math.min(x.length, s0 + W + L));
        const feed = { [s.inputNames[0]]: window.ort ? new ort.Tensor('float32', seg, [1, seg.length]) : { data: seg, dims: [1, seg.length] } };
        const o = await s.run(feed), r = o[Object.keys(o)[0]], d = r.data;
        const skip = Math.round((s0 - a0) / hop), f0 = s0 / hop, n = Math.min(W / hop, nOut - f0, d.length / ch - skip);
        for (let i = 0; i < n * ch; i++) out[f0 * ch + i] = d[skip * ch + i];
        await tick();
      }
    } finally { s.release && s.release(); }
    return out;
  };
  // Notes of a pitched stem (piano, bass), from plain signal math: attacks (spectral flux), a pitch for each
  // attack (bass: harmonic sum; piano: the strongest new partial), and how long it rings (loudness).
  // x: mono Float32Array at 22050 Hz. Returns [{ t, end, p }] with p in MIDI numbers.
  function fft2(N){                                                     // in-place radix-2 FFT, tables made once
    const c = new Float64Array(N / 2), sn = new Float64Array(N / 2), rv = new Uint32Array(N), b = Math.log2(N);
    for (let i = 0; i < N / 2; i++) { c[i] = Math.cos(2 * Math.PI * i / N); sn[i] = -Math.sin(2 * Math.PI * i / N); }
    for (let i = 0; i < N; i++) { let r = 0; for (let j = 0; j < b; j++) r |= ((i >> j) & 1) << (b - 1 - j); rv[i] = r; }
    return (re, im) => {
      for (let i = 0; i < N; i++) { const j = rv[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
      for (let size = 2; size <= N; size <<= 1) {
        const half = size >> 1, step = N / size;
        for (let s = 0; s < N; s += size) for (let k = 0, w = 0; k < half; k++, w += step) {
          const a = s + k, bb = a + half, wr = c[w], wi = sn[w], tr = re[bb] * wr - im[bb] * wi, ti = re[bb] * wi + im[bb] * wr;
          re[bb] = re[a] - tr; im[bb] = im[a] - ti; re[a] += tr; im[a] += ti;
        }
      }
    };
  }
  async function pitchedNotes(x, kind){
    const SR = 22050, N = 2048, HOP = 220, n = Math.floor(x.length / HOP), K = N / 2 + 1;
    const b0 = kind === 'bass' ? Math.floor(30 * N / SR) : 0, b1 = Math.floor(11000 * N / SR), B = b1 - b0;
    const F = fft2(N), re = new Float64Array(N), im = new Float64Array(N), hw = new Float64Array(N);
    for (let j = 0; j < N; j++) hw[j] = 0.5 - 0.5 * Math.cos(2 * Math.PI * j / (N - 1));
    const frame = i => { const s0 = i * HOP - N / 2; for (let j = 0; j < N; j++) { const k = s0 + j; re[j] = k >= 0 && k < x.length ? x[k] * hw[j] : 0; im[j] = 0; } F(re, im); };
    // 1. loudness scale: the 99.9th percentile of the band's magnitudes, from every 32nd frame
    const smp = [];
    for (let i = 0; i < n; i += 32) { frame(i); for (let k = b0; k < b1; k++) smp.push(Math.sqrt(re[k] * re[k] + im[k] * im[k])); if ((i & 1023) === 992) await tick(); }
    smp.sort((a, b) => a - b); const ref = smp[Math.floor(smp.length * 0.999)] || 1e-9; smp.length = 0;
    // 2. flux (rise in log magnitude over the neighboring bins of the last frame) and loudness, per frame
    const d = new Float32Array(n), e = new Float32Array(n); let prev = new Float32Array(B), cur = new Float32Array(B);
    for (let i = 0; i < n; i++) {
      frame(i); let pw = 0;
      for (let k = 0; k < B; k++) { const r0 = re[b0 + k], i0 = im[b0 + k], m = Math.sqrt(r0 * r0 + i0 * i0); pw += m * m; cur[k] = Math.log1p(1000 * m / ref); }
      e[i] = 10 * Math.log10(pw + 1e-12);
      if (i > 0) { let s = 0; for (let k = 0; k < B; k++) { const pm = Math.max(prev[k], k > 0 ? prev[k - 1] : 0, k < B - 1 ? prev[k + 1] : 0), v = cur[k] - pm; if (v > 0) s += v; } d[i] = s; }
      const t = prev; prev = cur; cur = t;
      if ((i & 1023) === 1023) await tick();
    }
    const ds = Array.from(d).sort((a, b) => a - b), d99 = ds[Math.floor(ds.length * 0.99)] || 1; for (let i = 0; i < n; i++) d[i] /= d99;
    // 3. peaks: the top of 7 frames and 0.1 above the 11-frame average, at least 50 ms apart
    const on = [];
    for (let i = 0; i < n; i++) {
      let mx = 0, av = 0, c = 0;
      for (let j = Math.max(0, i - 3); j <= Math.min(n - 1, i + 3); j++) if (d[j] > mx) mx = d[j];
      for (let j = Math.max(0, i - 5); j <= Math.min(n - 1, i + 5); j++) { av += d[j]; c++; }
      if (d[i] === mx && d[i] >= av / c + 0.1 && d[i] > 0 && (!on.length || i - on[on.length - 1] >= 5)) on.push(i);
    }
    // 4. pitch of each attack, from an 8192-point spectrum 40 ms after it
    const NP = 8192, FP = fft2(NP), pr = new Float64Array(NP), pi = new Float64Array(NP), qr = new Float64Array(NP), qi = new Float64Array(NP), pw8 = new Float64Array(NP);
    for (let j = 0; j < NP; j++) pw8[j] = 0.5 - 0.5 * Math.cos(2 * Math.PI * j / (NP - 1));
    const spec = (c, R, I) => { const s0 = c - NP / 2; for (let j = 0; j < NP; j++) { const k = s0 + j; R[j] = k >= 0 && k < x.length ? x[k] * pw8[j] : 0; I[j] = 0; } FP(R, I); };
    const S = new Float64Array(NP / 2 + 1), notes = [];
    for (let q = 0; q < on.length; q++) {
      const i = on[q], t = i * HOP / SR;
      spec(Math.round((t + 0.04) * SR), pr, pi);
      let p;
      if (kind === 'bass') {
        let mx = 0; for (let k = 0; k <= NP / 2; k++) { S[k] = Math.sqrt(pr[k] * pr[k] + pi[k] * pi[k]); if (S[k] > mx) mx = S[k]; }
        for (let k = 0; k <= NP / 2; k++) S[k] = Math.log1p(S[k] / (mx + 1e-9) * 1000);
        let best = -1;
        for (let m = 28; m <= 67; m++) {
          const f = 440 * Math.pow(2, (m - 69) / 12); let s = 0;
          for (let h = 1, w = 1; h <= 5; h++, w *= 0.8) { const k = Math.round(f * h * NP / SR); if (k >= NP / 2 - 1) break; s += w * Math.max(S[k - 1], S[k], S[k + 1]); }
          if (s > best) { best = s; p = m; }
        }
      } else {
        spec(Math.round((t - 0.06) * SR), qr, qi);
        const k0 = Math.ceil(80 * NP / SR), k1 = Math.floor(4000 * NP / SR); let best = -1, bk = k0;
        for (let k = k0; k <= k1; k++) { const v = Math.sqrt(pr[k] * pr[k] + pi[k] * pi[k]) - Math.sqrt(qr[k] * qr[k] + qi[k] * qi[k]); if (v > best) { best = v; bk = k; } }
        p = 69 + 12 * Math.log2(bk * SR / NP / 440);
      }
      // 5. how long it rings: until the loudness falls 12 dB under its peak, or the next attack
      const nx = q + 1 < on.length ? on[q + 1] : n; let pk = -1e9;
      for (let j = i; j < Math.min(nx, i + 6); j++) if (e[j] > pk) pk = e[j];
      let j = i + 1; while (j < nx && e[j] > pk - 12) j++;
      notes.push({ t, end: j * HOP / SR, p });
      if ((q & 255) === 255) await tick();
    }
    return notes;
  }
  // ---------- Basic Pitch (Spotify, Apache 2.0, 230 KB): the notes of any pitched stem, chords included ----------
  // The model hears 2 s windows of mono 22050 Hz sound and gives, every 256 samples, an onset and a note score for each of the
  // 88 piano keys. bpNotes turns those into notes exactly as basic-pitch's own note maker does with its defaults
  // (onsets 0.5, frames 0.3, notes at least 11 frames, extra onsets from jumps in the frames, and the "melodia" pass).
  // x: mono Float32Array at 22050 Hz. Returns [{ t, end, p, v }]: seconds, MIDI number, velocity 1..127.
  const BP_N = 43844, BP_HOP = 256, BP_OL = 30, BP_F = 172, BP_B = 8;
  async function bpRun(x, status, label) {
    await ensureTagFile('tg_bpitch', status, false);
    const olap = BP_OL * BP_HOP, hop = BP_N - olap, pad = olap / 2, keep = BP_F - BP_OL, h = BP_OL / 2;
    const nWin = Math.ceil((x.length + pad) / hop), nT = Math.min(nWin * keep, Math.floor(x.length / hop * keep));
    const note = new Float32Array(nWin * keep * 88), onset = new Float32Array(nWin * keep * 88);
    let run, done;
    if (NATIVE) {
      await NP.load({ id: 'tg_bpitch', nnapi: false, tune: false });
      run = async (buf, b) => { const r = await NP.run({ id: 'tg_bpitch', data: await toB64(buf), dims: [b, BP_N, 1], all: true });
        return [await fromB64(r.data), await fromB64(r.more[0].data)]; };            // the graph's outputs: onsets, notes, contours
      done = () => NP.unload({ id: 'tg_bpitch' }).catch(() => {});
    } else {
      await loadOrt();
      const s = await makeSession('tg_bpitch', false, null);
      run = async (buf, b) => { const o = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', buf, [b, BP_N, 1]) });
        return [o['StatefulPartitionedCall:2'].data, o['StatefulPartitionedCall:1'].data]; };
      done = () => { s.release && s.release(); };
    }
    try {
      for (let w0 = 0; w0 < nWin; w0 += BP_B) {
        const b = Math.min(BP_B, nWin - w0), buf = new Float32Array(b * BP_N);
        for (let k = 0; k < b; k++) {                                   // window w starts at w * hop in the signal padded with 'pad' zeros in front
          const a = (w0 + k) * hop - pad;
          for (let j = 0; j < BP_N; j++) { const i = a + j; if (i >= 0 && i < x.length) buf[k * BP_N + j] = x[i]; }
        }
        if (status) status(label + ' ' + Math.round(100 * w0 / nWin) + '%');
        const [on, nt] = await run(buf, b);
        for (let k = 0; k < b; k++) {                                   // drop half the overlap at each end of each window
          const src = (k * BP_F + h) * 88, dst = (w0 + k) * keep * 88;
          note.set(nt.subarray(src, src + keep * 88), dst); onset.set(on.subarray(src, src + keep * 88), dst);
        }
        await tick();
      }
    } finally { done(); }
    return { note, onset, n: nT };
  }
  function bpNotes(o, minP, maxP) {
    const n = o.n, F = 88, fr = o.note.slice(0, n * F), on0 = o.onset.slice(0, n * F), TH_ON = 0.5, TH_FR = 0.3, MINL = 11, TOL = 11;
    const lo = minP != null ? Math.max(0, minP - 21) : 0, hi = maxP != null ? Math.min(F, maxP - 21) : F;
    for (let t = 0; t < n; t++) for (let f = 0; f < F; f++) if (f < lo || f >= hi) { fr[t * F + f] = 0; on0[t * F + f] = 0; }
    // extra onsets where the frame score jumps (the smaller of the 1- and 2-frame rises), scaled to the onsets' peak
    let mOn = 0, mD = 0; const dif = new Float32Array(n * F);
    for (let i = 0; i < n * F; i++) if (on0[i] > mOn) mOn = on0[i];
    for (let t = 2; t < n; t++) for (let f = 0; f < F; f++) {
      const i = t * F + f, d = Math.max(0, Math.min(fr[i] - fr[i - F], fr[i] - fr[i - 2 * F]));
      dif[i] = d; if (d > mD) mD = d;
    }
    const ons = new Float32Array(n * F);
    for (let i = 0; i < n * F; i++) ons[i] = Math.max(on0[i], mD > 0 ? dif[i] * mOn / mD : 0);
    const rem = fr.slice(), out = [], zero = (t, f) => { rem[t * F + f] = 0; if (f < F - 1) rem[t * F + f + 1] = 0; if (f > 0) rem[t * F + f - 1] = 0; };
    const amp = (a, b, f) => { let s = 0; for (let t = a; t < b; t++) s += fr[t * F + f]; return b > a ? s / (b - a) : 0; };
    // onset peaks (higher than the frame before and after), latest first
    for (let t = n - 2; t >= 1; t--) for (let f = F - 1; f >= 0; f--) {
      const v = ons[t * F + f]; if (v < TH_ON || !(v > ons[(t - 1) * F + f] && v > ons[(t + 1) * F + f])) continue;
      let i = t + 1, k = 0;
      while (i < n - 1 && k < TOL) { k = rem[i * F + f] < TH_FR ? k + 1 : 0; i++; }
      i -= k;
      if (i - t <= MINL) continue;
      for (let j = t; j < i; j++) zero(j, f);
      out.push([t, i, f, amp(t, i, f)]);
    }
    // melodia: notes with no onset, grown from the strongest frame left (highest first)
    const cand = [];
    for (let i = 0; i < n * F; i++) if (rem[i] > TH_FR) cand.push(i);
    cand.sort((a, b) => rem[b] - rem[a]);
    for (const c of cand) {
      if (rem[c] <= TH_FR) continue;                                    // cleared by an earlier note
      const tm = (c / F) | 0, f = c % F; rem[c] = 0;
      let i = tm + 1, k = 0;
      while (i < n - 1 && k < TOL) { k = rem[i * F + f] < TH_FR ? k + 1 : 0; zero(i, f); i++; }
      const e = i - 1 - k;
      i = tm - 1; k = 0;
      while (i > 0 && k < TOL) { k = rem[i * F + f] < TH_FR ? k + 1 : 0; zero(i, f); i--; }
      const s = i + 1 + k;
      if (e - s <= MINL) continue;
      out.push([s, e, f, amp(s, e, f)]);
    }
    // frame -> seconds as basic-pitch does (each 2 s window shifts a little)
    const woff = (BP_HOP / 22050) * (BP_F - BP_N / BP_HOP) + 0.0018, sec = q => q * BP_HOP / 22050 - woff * Math.floor(q / BP_F);
    return out.map(([a, b, f, m]) => ({ t: Math.max(0, sec(a)), end: sec(b), p: f + 21, v: Math.max(1, Math.min(127, Math.round(127 * m))) }))
      .sort((p, q) => p.t - q.t || p.p - q.p);
  }
  // Notes of a stem or a song: { notes, dur }. minP/maxP: MIDI range to keep (null: all 88 keys).
  async function basicPitch(url, status, label, minP, maxP) {
    let x = await decodeMono(url, 22050); const dur = x.length / 22050;
    const o = await bpRun(x, status, label || 'Finding the notes'); x = null;
    return { notes: bpNotes(o, minP, maxP), dur };
  }
  // A Standard MIDI File (type 1, 120 BPM, 480 ticks a beat) with one track per part: [{ name, notes }].
  function midiFile(parts) {
    const bytes = [], u32 = v => [v >>> 24 & 255, v >>> 16 & 255, v >>> 8 & 255, v & 255];
    const vlq = v => { const o = [v & 127]; while ((v >>>= 7)) o.unshift((v & 127) | 128); return o; };
    const prog = nm => /bass/i.test(nm) ? 33 : /guitar/i.test(nm) ? 25 : /string|violin|viola|cello|bowed/i.test(nm) ? 48 : /vocal|voice|choir|sing/i.test(nm) ? 52
      : /flute|wind|clarinet|oboe|sax|bassoon/i.test(nm) ? 73 : /brass|trumpet|trombone|horn|tuba/i.test(nm) ? 61 : /organ/i.test(nm) ? 19 : /synth/i.test(nm) ? 80 : 0;
    const trk = ev => { const b = [0x4D, 0x54, 0x72, 0x6B]; const body = ev.concat([0, 0xFF, 0x2F, 0]); return b.concat(u32(body.length), body); };
    const tempo = trk([0, 0xFF, 0x51, 3, 0x07, 0xA1, 0x20]);           // 500000 us a beat
    const tracks = [tempo];
    parts.forEach((pt, k) => {
      const ch = k >= 9 ? (k + 1) % 16 : k % 16, nm = Array.from(new TextEncoder().encode(pt.name || 'Notes')).slice(0, 120);
      const ev = [], list = [];
      for (const q of pt.notes) { const a = Math.round(q.t * 960), b = Math.max(a + 1, Math.round(q.end * 960)); list.push([a, 1, q.p, q.v], [b, 0, q.p, 0]); }
      list.sort((p, q) => p[0] - q[0] || p[1] - q[1]);                // note-offs before note-ons at the same tick
      ev.push(0, 0xFF, 0x03, ...vlq(nm.length), ...nm, 0, 0xC0 | ch, prog(pt.name || ''));
      let last = 0;
      for (const [tk, isOn, p, v] of list) { ev.push(...vlq(tk - last), (isOn ? 0x90 : 0x80) | ch, p & 127, isOn ? v : 0); last = tk; }
      tracks.push(trk(ev));
    });
    bytes.push(0x4D, 0x54, 0x68, 0x64, ...u32(6), 0, 1, (tracks.length >> 8) & 255, tracks.length & 255, 0x01, 0xE0);
    for (const t of tracks) for (let i = 0; i < t.length; i++) bytes.push(t[i]);
    return new Blob([new Uint8Array(bytes)], { type: 'audio/midi' });
  }
  window.__ppRhythmAI = {
    // drum hits: [{ t: seconds, k: 0 kick, 1 snare, 2 toms, 3 hi-hat, 4 cymbals }]
    drums: async (url, status) => {
      status = status || (() => {});
      status('Reading the song…'); let x = await decodeMono(url, 44100);
      const dur = x.length / 44100, a = await rgRun('tg_adtof', x, 44100, 441, 5, 3, status, 'Hearing the drums'); x = null;
      const T = a.length / 5, TH = [0.22, 0.24, 0.32, 0.22, 0.30], hits = [];
      // madmom's note peak picking, as the ADTOF authors use it: above the class threshold, above the mean of the last 0.1 s,
      // the highest within 20 ms before and 10 ms after; hits of one class closer than 20 ms are one hit
      for (let k = 0; k < 5; k++) {
        const v = i => a[i * 5 + k]; let last = -1;
        for (let i = 0; i < T; i++) {
          const y = v(i); if (y < TH[k]) continue;
          let m = 0, c = 0; for (let j = Math.max(0, i - 10); j <= Math.min(T - 1, i + 1); j++) { m += v(j); c++; }
          if (y < m / c) continue;
          let top = true; for (let j = Math.max(0, i - 2); j <= Math.min(T - 1, i + 1); j++) if (v(j) > y) { top = false; break; }
          if (!top || (last >= 0 && i - last <= 2)) continue;
          hits.push({ t: i / 100, k, v: y }); last = i;
        }
      }
      return { hits: hits.sort((p, q) => p.t - q.t), dur };
    },
    // the singer's pitch: one frame every 16 ms, f0 in Hz (0 = not singing)
    vocals: async (url, status) => {
      status = status || (() => {});
      status('Reading the vocals…'); let x = await decodeMono(url, 16000);
      const dur = x.length / 16000, pc = await rgRun('tg_swift', x, 16000, 256, 2, 0.5, status, 'Following the singer');
      const n = Math.floor(x.length / 256), f0 = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        let pk = 0; for (let j = i * 256, e = j + 256; j < e; j++) { const q = Math.abs(x[j]); if (q > pk) pk = q; }
        f0[i] = pc[i * 2 + 1] >= 0.5 && pk >= 1e-3 ? pc[i * 2] : 0;        // SwiftF0's own rule: digital silence is never voiced
      }
      // Where syllables start, for the same frames: words sung on one pitch, or run together, show no pitch change.
      // e: loudness of the voice band (150 Hz - 5 kHz) in dB, which dips between syllables.
      // nov: how much the sound's color (24 mel bands, loudness removed) differs between the 80 ms before and after,
      // which jumps when the vowel changes.
      status('Finding the syllables…');
      const M = 1024, F = makeFFT(M), re = new Float64Array(M), im = new Float64Array(M), hw = new Float64Array(M);
      for (let j = 0; j < M; j++) hw[j] = 0.5 - 0.5 * Math.cos(2 * Math.PI * j / M);
      const NB = 24, mel = f => 2595 * Math.log10(1 + f / 700), imel = m => 700 * (Math.pow(10, m / 2595) - 1), edge = [];
      for (let b = 0; b < NB + 2; b++) edge.push(Math.floor((M + 1) * imel(mel(150) + (mel(5000) - mel(150)) * b / (NB + 1)) / 16000));
      const e = new Float32Array(n), L = new Float32Array(n * NB), band = new Float64Array(NB);
      for (let i = 0; i < n; i++) {
        const s0 = i * 256 - M / 2;
        for (let j = 0; j < M; j++) { const k = s0 + j; re[j] = k >= 0 && k < x.length ? x[k] * hw[j] : 0; im[j] = 0; }
        F(re, im);
        let pw = 0; band.fill(0);
        for (let k = 10; k < 320; k++) pw += re[k] * re[k] + im[k] * im[k];
        for (let b = 0; b < NB; b++) {
          const a = edge[b], c = edge[b + 1], d = edge[b + 2];
          for (let k = a; k < c; k++) band[b] += (re[k] * re[k] + im[k] * im[k]) * (k - a) / Math.max(1, c - a);
          for (let k = c; k < d; k++) band[b] += (re[k] * re[k] + im[k] * im[k]) * (d - k) / Math.max(1, d - c);
        }
        e[i] = 10 * Math.log10(pw + 1e-10);
        let mu = 0; for (let b = 0; b < NB; b++) { band[b] = Math.log(band[b] + 1e-8); mu += band[b]; }
        mu /= NB; for (let b = 0; b < NB; b++) L[i * NB + b] = band[b] - mu;
        if ((i & 2047) === 2047) await tick();
      }
      const nov = new Float32Array(n), W = 5;
      for (let i = W; i < n - W; i++) {
        let s = 0;
        for (let b = 0; b < NB; b++) {
          let p = 0, q = 0;
          for (let j = 1; j <= W; j++) { p += L[(i - j) * NB + b]; q += L[(i + j - 1) * NB + b]; }
          const dd = (p - q) / W; s += dd * dd;
        }
        nov[i] = Math.sqrt(s / NB);
      }
      x = null;
      return { f0, e, nov, hop: 0.016, dur };
    },
    // piano or bass notes [{ t, end, p (MIDI) }], from the stem's attacks: plain signal math, a few seconds a song
    notes: async (url, kind, status) => {
      status = status || (() => {});
      status('Reading the ' + kind + '…'); let x = await decodeMono(url, 22050);
      const dur = x.length / 22050;
      status('Finding the ' + kind + ' notes…');
      try {                                                             // Basic Pitch first (bass: E1 to G4); the signal math if it fails
        const o = await bpRun(x, status, 'Finding the ' + kind + ' notes'), notes = bpNotes(o, kind === 'bass' ? 28 : null, kind === 'bass' ? 68 : null);
        if (notes.length) { x = null; return { notes, dur }; }
      } catch (e) { console.warn('Basic Pitch failed, using the signal math', e); }
      const notes = await pitchedNotes(x, kind);
      x = null;
      return { notes, dur };
    },
    // beats and downbeats in seconds
    beats: async (url, status) => {
      status = status || (() => {});
      await ensureTagFile('tg_beat', status, false);
      await loadOrt();                                                  // beatsOf builds ort.Tensors, in the app too
      status('Finding the beat…');
      let x = await decodeMono(url, 22050); const mel = beatMel(x); x = null;
      const s = await makeSession('tg_beat', false, null);
      try { return await beatsOf(s, mel, 0); } finally { s.release && s.release(); }
    }
  };

  // What Sound Search (21-sound-search.js, a script of its own) shares with this file
  const _kit = { NATIVE, NP, nativeFetch, fetchPart, toB64, fromB64, decodeMono, mediaDur, idb, idbGet, idbPut, tick, ease, errText, heavy: () => heavyJob };
  window.PPVocals = { _kit, tagParts: true, basicPitch, midiFile, muxVideo, wavToMp3, subtitleSpans, makeMask, alignLines, separate, separateDemucs, fft, _N: N, tagTrack, transcribe, similarTo, loadTags, vibes, tagLine: id => { const c = loadTags()[id]; return c ? tagWords(c) : ''; }, summary: id => (sumLoad()[id] || {}).t || '' };
  const boot = () => { try { ui(); } catch (e) { console.error(e); } };
  if (typeof document !== 'undefined' && document.body) boot();
  else if (typeof document !== 'undefined') document.addEventListener('DOMContentLoaded', boot);
})();
