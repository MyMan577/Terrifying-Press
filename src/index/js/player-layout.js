(function(){
  const KEY = 'playerLayoutMode';
  const body = document.body;
  const toggle = document.getElementById('player-layout-toggle');
  const tabs = Array.from(document.querySelectorAll('#pl-tabbar button'));
  const mini = document.getElementById('pl-mini');
  const miniTitle = document.getElementById('pl-mini-title');
  const miniArtist = document.getElementById('pl-mini-artist');
  const miniPlay = document.getElementById('pl-mini-play');
  const miniNext = document.getElementById('pl-mini-next');
  const miniPrev = document.getElementById('pl-mini-prev');
  const miniFill = document.querySelector('#pl-mini-prog i');
  // Stop the animations this script started on an element and everything in it. CSS animations and transitions are left
  // alone: canceling one stops it for good (until its name changes), which froze the Beat Bubble's flowing wavy bar.
  const stopScriptAnims = el => el.getAnimations({ subtree:true }).forEach(x => {
    if ((window.CSSAnimation && x instanceof CSSAnimation) || (window.CSSTransition && x instanceof CSSTransition)) return;
    x.cancel();
  });
  const miniArt = document.getElementById('pl-mini-art');
  const miniArtImg = miniArt.querySelector('img');
  const backBtn = document.getElementById('pl-back');
  const npTitle = document.getElementById('np-title');
  const npArtist = document.getElementById('np-artist');
  const artImg = document.getElementById('art-img');
  const videoWrap = document.getElementById('video-wrap');
  const playlistEl = document.getElementById('playlist');
  const playBtn = document.getElementById('play-btn');
  const nextBtn = document.getElementById('next-btn');
  const prevBtn = document.getElementById('prev-btn');
  const seek = document.getElementById('seek');
  const PLAY = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>';
  const PAUSE = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 5h4v14H6zm8 0h4v14h-4z"/></svg>';
  const ACTION_CLASSES = ['track-remove','track-pl-btn','track-edit-btn','track-thumb-btn','track-convert-btn','track-revert-btn','track-drag-handle'];
  let view = 'home', on = false;

  const resize = () => requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));

  // Dismissing the mini-player (Delete key) hides it for the current track; it comes back when another track loads.
  let miniDismissed = null;
  let bbKeep = false;   // nothing loaded, but the mini-player stays after the Beat Bubble (its studio toggle is on)
  const bbToggle = () => !!(window.ppBB && window.ppBB.idleOpen && window.ppBB.idleOpen());
  function bbBringBack(){ if (!bbToggle()) return; bbKeep = true; miniDismissed = null; syncMini(); }
  const miniKey = () => (npTitle.textContent || '').trim() + '\u0001' + (npArtist.textContent || '').trim();
  function syncMini(){
    const title = (npTitle.textContent || '').trim();
    const artist = (npArtist.textContent || '').trim();
    body.classList.toggle('pl-has-track', !!title && title !== 'No track selected' && miniKey() !== miniDismissed);
    if (!document.body.classList.contains('pl-has-track')) document.body.classList.remove('pl-info-face');
    const idle = bbKeep && bbToggle() && (!title || title === 'No track selected');
    document.body.classList.toggle('pl-bb-keep', idle);
    if (window.ppBB && window.ppBB.keepTick) window.ppBB.keepTick();
    miniTitle.textContent = title;
    miniArtist.textContent = artist === '-' ? '' : artist;
    const playing = playBtn.getAttribute('aria-label') === 'Pause';
    miniPlay.innerHTML = playing ? PAUSE : PLAY;
    miniPlay.setAttribute('aria-label', playing ? 'Pause' : 'Play');
    // Thumbnail of the track that's playing: its own art or a captured video frame (as on Home). The big player's
    // art image only changes for audio tracks, so copying it showed the last audio track's art while a video played.
    let src = null;
    try {
      const A = window.__ppApi, i = A ? A.currentIndex() : -1, t = i >= 0 ? A.tracks()[i] : null;
      if (t){
        src = thumbSrc(t);
        if (!src && t.kind === 'video') requestThumb(t);   // syncMini runs again once it's captured
        if (!src && t.kind !== 'video' && artImg.style.display === 'block') src = artImg.getAttribute('src');
      }
    } catch(e){ /* the thumbnail helpers are set up a little later on first load */ }
    if (window.PPMini) window.PPMini.sync();   // the heart
    miniArt.classList.toggle('has-art', !!src);
    if (src && miniArtImg.getAttribute('src') !== src) miniArtImg.src = src;
  }
  // The progress line moves in steps too small to see (under one dot of the screen), and only while the mini player is
  // on screen. It used to glide all the time, which made every screen redraw at full rate for as long as music played.
  let progAt = -1, progT = 0;
  function progNow(){
    const max = parseFloat(seek.max) || 100;
    let v = parseFloat(seek.value) || 0;
    if (!(window.ppSeekDrag && window.ppSeekDrag.on)) try { const A = window.__ppApi, el = A && A.media && A.currentIndex() >= 0 ? A.media() : null, t = el ? el.currentTime : NaN; if (isFinite(t) && Math.abs(t - v) < 1.5) v = t; } catch(e){ if (typeof ppCaught === "function") ppCaught(e); }
    return Math.max(0, Math.min(1, v / max));
  }
  function syncProgress(){
    if ((body.hasAttribute('data-pl-player') || ppPodOn()) && on) return;       // covered by the player page, or by PressPod
    const p = progNow();
    if (Math.abs(p - progAt) < 0.00005) return;
    // scaleX instead of width: no layout of the page
    miniFill.style.transition = progAt >= 0 && Math.abs(p - progAt) > 0.012 ? '' : 'none';   // a seek or a new song still glides there
    progAt = p;
    if (mini.parentNode && body.dataset.mini === 'bubble') mini.style.setProperty('--mp', p.toFixed(3));   // the ring round the bubble
    miniFill.style.transform = 'scaleX(' + p.toFixed(5) + ')';
  }
  // the next step comes when the line has moved by one dot of the screen (at most 10 times a second, at least twice)
  function progLoop(){
    clearTimeout(progT);
    if (!on || ppPodOn()) return;                                // (goes on when PressPod is left)
    syncProgress();
    const moving = !document.hidden && !body.hasAttribute('data-pl-player') && playBtn.getAttribute('aria-label') === 'Pause';
    const dots = (mini.clientWidth || 360) * (window.devicePixelRatio || 1), secs = parseFloat(seek.max) || 100;
    progT = setTimeout(progLoop, moving ? Math.max(100, Math.min(500, secs / dots * 1000)) : 500);
  }

  window.addEventListener('pppodcover', progLoop);

  // ----- Browse screens (Library / Settings) -----
  function setView(v){
    view = v;
    if (v !== 'playlists') openPlId = null;
    openSec = null;
    if (window.__ppApi && window.__ppApi.sel) window.__ppApi.sel.exit();
    body.dataset.plView = v;
    syncHomeBg();
    tabs.forEach(b => b.classList.toggle('active', b.dataset.plView === v));
    if (v === 'home' || v === 'playlists'){ renderHome(true); return; }
    const t = document.querySelector('.sidebar-tab[data-sidebar-tab="' + (v === 'library' ? 'playlist' : 'settings') + '"]');
    if (t) t.click();
  }

  // ----- Player page -----
  function openPlayer(){
    bbBringBack();
    if (!on || body.hasAttribute('data-pl-player')) return;
    body.setAttribute('data-pl-player', '1');
    syncVideoMode();
    try { history.pushState({ ppPlayer: 1 }, ''); } catch(e){}
    resize();
  }
  function hidePlayer(){
    if (!body.hasAttribute('data-pl-player')) return;
    body.removeAttribute('data-pl-player');
    if (on) progLoop();
    body.classList.remove('pl-ui-show');
    clearTimeout(uiTimer);
    resize();
  }
  function closePlayer(){
    if (history.state && history.state.ppPlayer){ history.back(); } // popstate hides it
    else hidePlayer();
  }
  window.addEventListener('popstate', () => { if (!(history.state && history.state.ppPlayer)) hidePlayer(); });   // Back out of immersive stays on the player
  backBtn.addEventListener('click', closePlayer);
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && body.hasAttribute('data-pl-player') && !document.querySelector('.modal-open, [aria-modal="true"]:not([hidden])')) closePlayer();
  });

  // Tapping a video in the list opens the player page; audio keeps playing
  // from the mini-player, which opens the page when tapped.
  // Remember (before the row's own handler runs) whether this tap happened in select mode: tapping the
  // last selected row exits select mode synchronously, so checking later would wrongly say "not selecting".
  let tapWasSelecting = false;
  playlistEl.addEventListener('click', () => { const A = window.__ppApi; tapWasSelecting = !!(A && A.sel && A.sel.active()); }, true);
  playlistEl.addEventListener('click', e => {
    if (!on || tapWasSelecting) return;
    const row = e.target.closest('.track');
    if (!row || ACTION_CLASSES.some(c => e.target.classList.contains(c))) return;
    setTimeout(() => { if (getComputedStyle(videoWrap).display !== 'none') openPlayer(); }, 0);
  });

  function apply(next){
    on = next;
    body.classList.toggle('player-layout', on);
    if (window.__ppSyncTitle) window.__ppSyncTitle();
    try { renderStrip(true); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); }
    toggle.checked = !on;
    if (on){
      syncMini(); syncProgress();
      syncVideoMode();
      setView(view);
      progLoop();
    } else {
      hidePlayer();
      delete body.dataset.plView;
      syncHomeBg();
      clearTimeout(progT);
    }
    resize();
  }

  // ----- Sliding between tabs (tap or swipe) -----
  // The page you are on slides out, the next one slides in from the matching side. Only on the main tab pages:
  // never while the full player page is open, while selecting, or with reduced-motion turned on.
  const TAB_ORDER = ['home', 'playlists', 'library', 'settings'];
  let slideBusy = false, slidePending = null;
  const tabPane = v => (v === 'home' || v === 'playlists') ? document.getElementById('pl-home') : document.getElementById('sidebar');
  const canSlide = () => {
    const A = window.__ppApi;
    return on && !body.hasAttribute('data-pl-player') && !(A && A.sel && A.sel.active()) && !(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  };
  // One slide: the page you leave and the page you go to move together, side by side, like one strip. The browser keeps
  // a picture of the old page (a view transition), so it stays on screen while apply() builds the new one, and both are
  // then moved by the graphics chip. (The old page used to leave first, over an empty screen, and the new one was nearly
  // in place by its third frame: it read as a snap.) The look is in pp-refined.css, "sliding between pages".
  // dir: 1 = going forward (new page comes from the right), -1 = going back.
  let slideVT = null;                                          // the slide on screen: { vt, applied }
  function slideRun(dir, outEl, apply, inElFn){
    window.__ppSliding = performance.now();                    // pp-refined.js: no second entrance on top of the slide
    if (!document.startViewTransition) return slideTurns(dir, outEl, apply, inElFn);
    const root = document.documentElement, me = { vt: null, applied: false }, named = [];
    const name = (el, n) => { el.style.viewTransitionName = n; named.push(el); };
    if (slideVT){ const o = slideVT; o.vt.skipTransition(); o.clean(); }     // a new tap or swipe takes over at once
    slideVT = me; slideBusy = true;
    me.clean = () => { named.forEach(el => { el.style.viewTransitionName = ''; }); named.length = 0; };
    // what sits over the pages (tab bar, mini-player, messages) stays put and on top
    document.querySelectorAll('body > *, #app > *').forEach((el, i) => {
      if (el === outEl || el.id === 'main' || el.id === 'app' || !el.offsetWidth || /^(sidebar|pl-home|pw-page)$/.test(el.id)) return;
      const cs = getComputedStyle(el);
      if (cs.position === 'fixed' && cs.visibility === 'visible' && +cs.zIndex > 30) name(el, 'pp-over-' + i);
    });
    name(outEl, 'pp-page');
    root.classList.add('pp-slide'); root.style.setProperty('--slide', dir);
    me.vt = document.startViewTransition(() => {
      outEl.style.viewTransitionName = '';
      me.applied = true;
      try { apply(); }
      finally {
        const inEl = inElFn(); if (inEl && slideVT === me) name(inEl, 'pp-page');
        if (slidePending){ const f = slidePending; slidePending = null; setTimeout(f, 0); }
      }
    });
    const quiet = () => {};                                    // cut short by the next slide, or the app left the screen
    me.vt.ready.catch(quiet);
    me.vt.updateCallbackDone.catch(e => { if (typeof ppCaught === "function") ppCaught(e); });
    const done = () => {
      if (slideVT !== me) return;
      me.clean(); slideVT = null; slideBusy = false;
      root.classList.remove('pp-slide');
    };
    me.vt.finished.then(done, done);
  }
  // Without view transitions (an old WebView): out, then in.
  function slideTurns(dir, outEl, apply, inElFn){
    slideBusy = true;
    const prevOverflow = body.style.overflowX; body.style.overflowX = 'hidden';
    const done = () => {
      slideBusy = false; body.style.overflowX = prevOverflow;
      if (slidePending){ const f = slidePending; slidePending = null; f(); }
    };
    const out = outEl.animate(
      [{ transform: 'translateX(0)', opacity: 1 }, { transform: 'translateX(' + (-dir * 100) + '%)', opacity: 0 }],
      { duration: 180, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards' });
    out.onfinish = () => {
      apply();
      const inEl = inElFn();
      if (!inEl || !inEl.animate){ out.cancel(); done(); return; }
      const inn = inEl.animate(
        [{ transform: 'translateX(' + (dir * 100) + '%)', opacity: 0 }, { transform: 'translateX(0)', opacity: 1 }],
        { duration: 340, easing: 'cubic-bezier(.25,.5,.2,1)' });
      out.cancel();
      inn.onfinish = inn.oncancel = done;
    };
  }
  function slideTo(v){
    if (v === view){ setView(v); return; }
    const outEl = tabPane(view);
    if (slideBusy && !(slideVT && slideVT.applied)){ slidePending = () => { if (v !== view) slideTo(v); }; return; }
    if (!canSlide() || !outEl || !outEl.animate){ setView(v); return; }
    slideRun(TAB_ORDER.indexOf(v) > TAB_ORDER.indexOf(view) ? 1 : -1, outEl, () => setView(v), () => tabPane(v));
  }
  // Sub pages: inside an open playlist, swiping right goes to the next playlist and left to the previous one; inside an open Home section
  // (Videos / History), it flips to the other section. Returns true when it handled the swipe (even if at the end of the list).
  function slideSub(step){
    const A = window.__ppApi, pane = document.getElementById('pl-home');
    if (!A || !pane || !pane.animate) return false;
    if (view === 'playlists' && openPlId){
      // Reversed on purpose: swipe left = previous playlist (up the list), swipe right = next (down). The slide still follows the finger.
      const pls = A.playlists().filter(p => !p.libOnly), n = pls.findIndex(p => p.id === openPlId) - step;
      if (n >= 0 && n < pls.length) slideRun(step, pane, () => { openPlId = pls[n].id; renderHome(true); }, () => pane);
      return true;
    }
    if (view === 'home' && openSec){
      const tr = A.tracks(), byId = new Map(tr.map((t, i) => [t.dbId, i]));
      const avail = [];
      if (tr.some(t => t.kind === 'video')) avail.push('videos');
      if (tr.some(t => t.kind === 'audio' && !t.stem)) avail.push('audio');
      if (playHistory.some(h => byId.get(h.id) != null)) avail.push('history');
      const n = avail.indexOf(openSec) + step;
      if (n >= 0 && n < avail.length) slideRun(step, pane, () => { openSec = avail[n]; renderHome(true); }, () => pane);
      return true;
    }
    return false;
  }
  const goTab = v => { if (v === 'playlists'){ openPlId = null; plSelIds = null; } slideTo(v); };
  // Bloopy ("open my Chill playlist"): shows that playlist's own page on the Playlists tab, closing the full player first.
  window.__ppOpenPlaylist = id => {
    if (!body.classList.contains('player-layout')) return false;
    if (body.hasAttribute('data-pl-player')) closePlayer();
    openPlId = id;
    if (view === 'playlists') renderHome(true); else slideTo('playlists');
    return true;
  };
  tabs.forEach(b => b.addEventListener('click', () => goTab(b.dataset.plView)));

  // With the tab bar customized (pages of your own, tabs moved or hidden), a swipe follows the bar: onto a page, off
  // it, or past it, sliding the same way as between the built-in tabs. Inside an open playlist or Home section the
  // swipe still flips between those first. True when it handled the swipe (also at the ends, where nothing moves).
  function swipeTabs(step){
    const W = window.__ppPwSwipe; if (!W) return false;
    const list = W.targets(), pg = W.pageOpen();
    if (!pg && slideSub(step)) return true;
    const cur = pg ? list.findIndex(x => x.page === pg) : list.findIndex(x => x.view === view);
    if (cur < 0) return !!pg;                                  // a page that has no tab: stay
    const nx = list[cur + step];
    if (!nx) return true;
    const outEl = pg ? W.pageEl : tabPane(view);
    const anim = canSlide() && (!slideBusy || (slideVT && slideVT.applied)) && outEl && outEl.animate;
    if (nx.view){
      const go = () => { W.closePage(); if (nx.view === 'playlists'){ openPlId = null; plSelIds = null; } setView(nx.view); };
      if (!pg){ goTab(nx.view); return true; }
      if (anim) slideRun(step, outEl, go, () => tabPane(nx.view)); else go();
    } else {
      const go = () => W.openPage(nx.page);
      if (anim) slideRun(step, outEl, go, () => W.pageEl); else go();
    }
    return true;
  }
  // Swipe sideways to move to the neighboring tab (no wrap-around at the ends).
  { let tx = 0, ty = 0, tt = 0, ok = false;
    const blocked = el => {
      if (!el || !el.closest) return true;
      if (el.closest('input, select, textarea, [contenteditable], [type="range"], #pl-mini, #pl-tabbar, #select-bar, #ph-select-bar, .modal-open, [aria-modal="true"], [role="dialog"], [role="slider"], .no-swipe')) return true;
      for (let n = el; n && n !== document.body; n = n.parentElement){        // sideways-scrolling rows keep their own swipe
        if (n.scrollWidth > n.clientWidth + 2){ const ox = getComputedStyle(n).overflowX; if (ox === 'auto' || ox === 'scroll') return true; }
      }
      return false;
    };
    document.addEventListener('touchstart', e => {
      ok = false;
      if (e.ppNoTabSwipe) return;                               // a fidget took this touch (pp-widgets-fidgets.js)
      if (e.touches.length !== 1 || !canSlide() || (slideBusy && !(slideVT && slideVT.applied))) return;
      if (blocked(e.target)) return;
      ok = true; tx = e.touches[0].clientX; ty = e.touches[0].clientY; tt = performance.now();
    }, { passive: true });
    document.addEventListener('touchend', e => {
      if (!ok) return; ok = false;
      const t = e.changedTouches[0]; if (!t) return;
      const dx = t.clientX - tx, dy = t.clientY - ty, ax = Math.abs(dx);
      if (ax < Math.abs(dy) * 1.6 || !PPTouch.isSwipe(ax, performance.now() - tt)) return;   // must be a clear, deliberate sideways swipe
      const step = dx < 0 ? 1 : -1;
      if (swipeTabs(step)) return;
      if (slideSub(step)) return;                               // on a sub page: move between playlists / sections instead of tabs
      const i = TAB_ORDER.indexOf(view), n = i + step;
      if (i < 0 || n < 0 || n >= TAB_ORDER.length) return;
      goTab(TAB_ORDER[n]);
    }, { passive: true });
    document.addEventListener('touchcancel', () => { ok = false; }, { passive: true });
  }
  mini.addEventListener('click', e => { if (!e.target.closest('button')) openPlayer(); });
  mini.addEventListener('keydown', e => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target === mini){ e.preventDefault(); openPlayer(); }
  });
  // Beat Bubble motion: the bubble is one shape. The mini-player grows into it and it shrinks back into the mini-player,
  // so it never just appears. boxOf() is null when there is no mini-player to grow from (a plain pop-in is used then).
  const BB_OUT = 'cubic-bezier(.2,1.4,.4,1)', BB_IN = 'cubic-bezier(.4,0,.2,1)';
  const BB = () => window.ppBB || null;   // the Beat Bubble studio's choices (pp-beat-bubble.js); null leaves everything as it was
  const bbMs = ms => Math.round(ms * (BB() ? BB().speed() : 1));
  const bbEase = out => (BB() && BB().ease(out)) || (out ? BB_OUT : BB_IN);
  const bbCalm = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion:reduce)').matches) || !Element.prototype.animate || !!(BB() && BB().off());
  function bbMiniBox(){
    if (!document.body.matches('.pl-has-track, .pl-info-only') || getComputedStyle(mini).display === 'none') return null;
    const r = mini.getBoundingClientRect(); if (!r.width || !r.height) return null;
    return { l:r.left, r:document.documentElement.clientWidth - r.right, b:document.documentElement.clientHeight - r.bottom, w:r.width, h:r.height, rad:getComputedStyle(mini).borderTopLeftRadius };
  }
  function bbBoxOf(el){
    const r = el.getBoundingClientRect(); if (!r.width || !r.height) return null;
    return { l:r.left, r:document.documentElement.clientWidth - r.right, b:document.documentElement.clientHeight - r.bottom, w:r.width, h:r.height, rad:getComputedStyle(el).borderTopLeftRadius };
  }
  const bbFade = (el, from, to, ms, delay) => (BB() && !BB().fade()) ? 0 : Array.prototype.forEach.call(el.children, c => c.animate([{ opacity:from }, { opacity:to }], { duration:ms, delay:delay || 0, easing:'ease-out', fill:'both' }));
  // Animate el (fixed, with left/right/bottom) between two boxes. cb runs when it ends.
  function bbMorph(el, a, b, ms, ease, cb){
    el.style.overflow = 'hidden';
    const an = el.animate(
      [{ left:a.l + 'px', right:a.r + 'px', bottom:a.b + 'px', height:a.h + 'px', borderRadius:a.rad },
       { left:b.l + 'px', right:b.r + 'px', bottom:b.b + 'px', height:b.h + 'px', borderRadius:b.rad }],
      { duration:ms, easing:ease, fill:'both' });
    let fin = false;
    const end = () => { if (fin) return; fin = true; clearTimeout(t); an.cancel(); el.style.overflow = ''; if (cb) cb(); };
    const t = setTimeout(end, ms + 250);   // never leave it stuck if the animation does not finish
    an.onfinish = end;
    return an;
  }

  // Beat Bubble, expanded: hold the mini-player and it grows into seek, shuffle, previous, play, next, repeat and what
  // comes next. Every control presses the player's own, so they always agree.
  const bubble = (() => {
    const wrap = document.createElement('div');
    wrap.id = 'bb-open'; wrap.hidden = true;
    // The card's contents are shared with the studio's live preview (pp-beat-bubble.js), which draws the same markup.
    const EXI = { speed:'', sleep:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z"/></svg>', queue:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="3" y1="6" x2="15" y2="6"/><line x1="3" y1="12" x2="15" y2="12"/><line x1="3" y1="18" x2="10" y2="18"/><polygon points="15 15 21 18.5 15 22 15 15" fill="currentColor"/></svg>' };
    const INNER = '<div class="bb-cover"><img alt=""></div><div class="bb-title"></div><div class="bb-artist"></div>' +
      '<div class="bb-info"></div><div class="bb-lyrics"><div class="bb-ly-cur"></div><div class="bb-ly-next"></div></div>' +
      '<div class="bb-seekwrap"><input class="bb-seek" type="range" step="0.1" min="0" aria-label="Seek"></div>' +
      '<div class="bb-row">' + ['shuffle-btn', 'prev-btn', 'play-btn', 'next-btn', 'repeat-btn'].map(id => '<button type="button" data-for="' + id + '"></button>').join('') + '</div>' +
      '<div class="bb-ex">' + [['speed', 'Playback speed'], ['sleep', 'Sleep timer'], ['queue', 'Queue']].map(x => '<button type="button" data-ex="' + x[0] + '" aria-label="' + x[1] + '">' + EXI[x[0]] + '<span></span></button>').join('') + '</div>' +
      '<div class="bb-qa"></div><div class="bb-next"></div><div class="bb-chips"></div><button type="button" class="bb-full">Open player</button>';
    window.__ppBBInner = INNER;
    wrap.innerHTML = '<div class="bb-scrim"></div><div class="bb-card" role="dialog" aria-modal="true" aria-label="Beat Bubble">' + INNER + '</div>';
    document.body.appendChild(wrap);
    const q = s => wrap.querySelector(s), range = q('.bb-seek');
    let holding = false;
    const fillPct = () => range.parentNode.style.setProperty('--seek-pct', (range.max > 0 ? range.value / range.max * 100 : 0) + '%');
    function paint(){
      const idle = !document.body.classList.contains('pl-has-track');   // opened with nothing loaded: only the info shows
      card.classList.toggle('bb-idle', idle);
      q('.bb-title').textContent = idle ? 'Nothing playing' : miniTitle.textContent;
      q('.bb-artist').textContent = idle ? '' : miniArtist.textContent;
      range.max = seek.max || 100;
      if (!holding) range.value = seek.value;
      fillPct();
      wrap.querySelectorAll('[data-for]').forEach(b => {
        const o = document.getElementById(b.dataset.for); if (!o) return;
        const play = b.dataset.for === 'play-btn';
        const html = play ? (o.getAttribute('aria-label') === 'Pause' ? PAUSE : PLAY) : o.innerHTML;
        if (b._html !== html){ b._html = html; b.innerHTML = html; b.querySelectorAll('[id]').forEach(x => x.removeAttribute('id')); }
        b.classList.toggle('on', o.classList.contains('active'));
        b.setAttribute('aria-label', o.getAttribute('aria-label') || o.title || '');
      });
      // On the queue side (the mini-player was flipped to Up next when the bubble opened) it lists the next three songs
      const Q = window.__ppQueue, A = window.__ppApi, qside = card.dataset.side === 'queue';
      const ups = Q ? ((Q.state(qside ? 3 : 1) || {}).up || []) : [];
      const names = A ? ups.map(u => A.tracks()[u.i]).filter(Boolean).map(t => t.title || 'Untitled') : [];
      q('.bb-next').textContent = !names.length ? 'Nothing up next' : qside ? 'Up next:\n' + names.map((n, i) => (i + 1) + '. ' + n).join('\n') : 'Up next: ' + names[0];
      paintChips();
      if (BB() && BB().qaPaint) BB().qaPaint(q('.bb-qa'));
      card.classList.toggle('bb-playing', playBtn.getAttribute('aria-label') === 'Pause');
      if (BB()) BB().sync(card);
    }
    // Up next as chips: the next songs, each a button. Tap one to play it, flick it up to take it out of the queue,
    // hold it and slide it sideways to move it. Rebuilt only when the queue itself changes.
    let chipSig = '', chipDrag = null;
    const escH = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    function paintChips(){
      const box = q('.bb-chips'), Q = window.__ppQueue, A = window.__ppApi;
      if (chipDrag) return;
      const ups = Q && A && !(BB() && BB().get && BB().get('upq') === 'line') ? ((Q.state(8) || {}).up || []) : [];
      const all = A ? A.tracks() : [];
      const items = ups.map((u, pos) => ({ pos, t: all[u.i] })).filter(x => x.t);
      const sig = items.map(x => (x.t.dbId != null ? x.t.dbId : x.t.title) + '').join('|');
      if (sig === chipSig) return; chipSig = sig;
      box.innerHTML = items.length ? '<div class="bb-chips-h">Up next</div><div class="bb-chips-row">' + items.map(x =>
        '<button type="button" class="bb-chip-s" data-pos="' + x.pos + '"><b>' + esc(x.t.title || 'Untitled') + '</b><small>' + esc(x.t.artist || '') + '</small></button>').join('') + '</div>' : '';
    }
    {
      const box = q('.bb-chips');
      let d = null;
      box.addEventListener('pointerdown', e => {
        const c = e.target.closest('.bb-chip-s'); if (!c) return;
        e.stopPropagation();   // the card's own gestures must not read a chip press
        d = { c, x: e.clientX, y: e.clientY, t: performance.now(), moved: false, held: false, id: e.pointerId };
        try { c.setPointerCapture(e.pointerId); } catch(err){}
        d.timer = setTimeout(() => {
          if (!d || d.moved) return;
          d.held = true; chipDrag = d; c.classList.add('drag');
          try { c.setPointerCapture(d.id); } catch(err){}
          try { if (navigator.vibrate) navigator.vibrate(10); } catch(err){}
        }, PPTouch.HOLD_MS);
      });
      box.addEventListener('pointermove', e => {
        if (!d) return;
        const dx = e.clientX - d.x, dy = e.clientY - d.y;
        if (d.held){
          d.c.style.transform = 'translateX(' + dx + 'px) scale(1.06)';
          // the chip it would land on
          const row = d.c.parentNode, kids = [...row.children], mid = d.c.getBoundingClientRect();
          const cx = mid.left + mid.width / 2;
          let to = kids.indexOf(d.c);
          kids.forEach((k, i) => { if (k === d.c) return; const r = k.getBoundingClientRect(); if (cx > r.left && cx < r.right) to = i; k.classList.toggle('drop', cx > r.left && cx < r.right); });
          d.to = to;
          // near the edges the row scrolls with the finger
          const rr = row.getBoundingClientRect();
          if (e.clientX < rr.left + 30) row.scrollLeft -= 8; else if (e.clientX > rr.right - 30) row.scrollLeft += 8;
          e.preventDefault(); return;
        }
        if (!d.moved && PPTouch.moved(d.x, d.y, e.clientX, e.clientY)){ d.moved = true; clearTimeout(d.timer); }
        if (d.moved && dy < 0 && Math.abs(dy) > Math.abs(dx)){ d.up = true; d.c.style.transform = 'translateY(' + Math.max(dy, -60) + 'px)'; d.c.style.opacity = String(Math.max(.2, 1 + dy / 80)); }
        else if (d.moved && !d.up){ box.querySelector('.bb-chips-row').scrollLeft -= (e.clientX - (d.lx || d.x)); }
        d.lx = e.clientX;
      });
      const end = e => {
        if (!d) return; clearTimeout(d.timer);
        const s = d; d = null; chipDrag = null;
        const Q = window.__ppQueue, pos = +s.c.dataset.pos;
        box.querySelectorAll('.drop').forEach(k => k.classList.remove('drop'));
        if (s.held){
          s.c.classList.remove('drag'); s.c.style.transform = '';
          const kids = [...s.c.parentNode.children], from = kids.indexOf(s.c);
          if (Q && s.to != null && s.to !== from){ Q.moveAt(+kids[from].dataset.pos, +kids[s.to].dataset.pos, 8); chipSig = null; paintChips(); }
          return;
        }
        if (s.up && e.type === 'pointerup' && e.clientY - s.y < -40){
          s.c.style.transition = 'transform .18s ease-in, opacity .18s'; s.c.style.transform = 'translateY(-90px)'; s.c.style.opacity = '0';
          setTimeout(() => { if (Q) Q.removeAt(pos); chipSig = null; paintChips(); if (window.ppToast) window.ppToast('Taken out of the queue'); }, 180);
          return;
        }
        s.c.style.transform = ''; s.c.style.opacity = '';
        if (!s.moved && e.type === 'pointerup' && Q){ Q.jumpAt(pos); chipSig = null; setTimeout(paint, 60); try { if (navigator.vibrate) navigator.vibrate(8); } catch(err){} }
      };
      box.addEventListener('pointerup', end); box.addEventListener('pointercancel', end);
      box.addEventListener('click', e => { if (e.target.closest('.bb-chip-s')){ e.stopPropagation(); e.preventDefault(); } }, true);
    }
    // The live part while the bubble shows: the seek bar every frame, and the beat. Everything else repaints when the
    // player's own controls change (live() below), with a slow fallback for the queue.
    let raf = 0, pulseV = 0, mo = null, slow = 0;
    function frame(){
      raf = requestAnimationFrame(frame);
      if (!holding && range.value !== seek.value){ range.max = seek.max || 100; range.value = seek.value; fillPct(); }
      const k = BB() && BB().pulse ? BB().pulse() : 0;
      let p = 0;
      if (k && playBtn.getAttribute('aria-label') === 'Pause' && window.__ppVizLevels){
        window.__ppVizWant = performance.now();
        try { p = (window.__ppVizLevels().pulse || 0) * k; } catch(e){}
      }
      pulseV = Math.max(p, pulseV * 0.86);
      const v = pulseV < 0.01 ? '0' : pulseV.toFixed(3);
      if (card._pv !== v){ card._pv = v; card.style.setProperty('--bb-pulse', v); }
    }
    function live(on){
      cancelAnimationFrame(raf); clearInterval(slow); if (mo){ mo.disconnect(); mo = null; }
      if (!on){ card.style.setProperty('--bb-pulse', '0'); card._pv = '0'; pulseV = 0; return; }
      raf = requestAnimationFrame(frame);
      let due = 0; const soon = () => { if (!due) due = requestAnimationFrame(() => { due = 0; paint(); }); };
      mo = new MutationObserver(soon);
      ['play-btn', 'shuffle-btn', 'repeat-btn', 'np-title', 'np-artist', 'speed-label', 'sleep-label'].forEach(id => {
        const o = document.getElementById(id); if (o) mo.observe(o, { attributes: true, childList: true, subtree: true, characterData: true });
      });
      slow = setInterval(paint, 1000);
    }
    const card = q('.bb-card'), scrim = q('.bb-scrim');
    let closing = false, quick = false;
    let guard = 0, closeGuard = 0;   // two timers: the open one must never clear the close one (Back within 0.7 s left the bubble stuck)
    const settle = () => { clearTimeout(guard); stopScriptAnims(wrap); card.style.overflow = ''; };
    const done = () => { clearTimeout(closeGuard); settle(); card.hidden = false; wrap.hidden = true; closing = false; document.body.classList.remove('bb-open'); if (!document.body.classList.contains('pl-has-track')) bbBringBack(); if (BB() && BB().closed) BB().closed(); };
    function hide(){
      if (wrap.hidden || closing) return;
      live(false); holding = false; clearTimeout(guard);
      const mb = (!BB() || BB().morph()) ? bbMiniBox() : null, cb = bbBoxOf(card);
      if (quick || bbCalm() || !mb || !cb){ quick = false; done(); return; }
      // shrink back into the mini-player, then let the mini-player show again
      closing = true;
      bbFade(card, 1, 0, bbMs(110));
      scrim.animate([{ opacity:1 }, { opacity:0 }], { duration:bbMs(240), fill:'both' });
      const an = card.animate(
        [{ height:cb.h + 'px', maxWidth:cb.w + 'px', borderRadius:cb.rad }, { height:mb.h + 'px', maxWidth:mb.w + 'px', borderRadius:mb.rad }],
        { duration:bbMs(260), easing:bbEase(false), fill:'both' });
      card.style.overflow = 'hidden';
      an.onfinish = done;
      closeGuard = setTimeout(() => { if (closing) done(); }, bbMs(450));
    }
    function close(){ if (history.state && history.state.ppBubble) history.back(); else hide(); }
    function show(){
      if (closing) done();
      if (!wrap.hidden && (card.hidden || !document.body.classList.contains('bb-open'))) done();   // stuck half-open: reset it, then open fresh
      if (!wrap.hidden) return;
      try { open(); }
      catch(e){ live(false); done(); if (typeof ppCaught === 'function') ppCaught(e); if (window.ppToast) window.ppToast('Beat Bubble: ' + (e && e.message)); }
    }
    function open(){
      settle();
      card.dataset.side = (window.__ppQueueBoard && window.__ppQueueBoard.flipped()) ? 'queue' : 'play';   // its gestures are chosen by this
      if (BB() && BB().attach) BB().attach(card, ctx);
      wrap.hidden = false; paint(); live(true);
      document.body.classList.add('bb-open');
      if (!bbCalm()) try {
        // grow out of the mini-player: its box to the card's own box, the contents fading in as it opens
        const mb = (!BB() || BB().morph()) ? bbMiniBox() : null, cb = bbBoxOf(card);
        scrim.animate([{ opacity:0 }, { opacity:1 }], { duration:bbMs(240) });
        if (mb && cb){
          card.style.overflow = 'hidden';
          const an = card.animate(
            [{ height:mb.h + 'px', maxWidth:mb.w + 'px', borderRadius:mb.rad }, { height:cb.h + 'px', maxWidth:cb.w + 'px', borderRadius:cb.rad }],
            { duration:bbMs(380), easing:bbEase(true) });
          an.onfinish = () => { card.style.overflow = ''; };
          bbFade(card, 0, 1, bbMs(200), bbMs(110));
        } else if (cb) card.animate([{ opacity:.4, transform:'scale(.94,.5)' }, { opacity:1, transform:'none' }], { duration:bbMs(380), easing:bbEase(true) });
      }
      catch(e){ settle(); }
      guard = setTimeout(settle, bbMs(700));   // the card must end up plain and visible whatever the animation did
      try { history.pushState({ ppBubble: 1 }, ''); } catch(e){}
      try { if (navigator.vibrate && (!BB() || BB().haptics())) navigator.vibrate(12); } catch(e){}
    }
    window.addEventListener('popstate', () => { if (!(history.state && history.state.ppBubble)) hide(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !wrap.hidden) close(); });
    range.addEventListener('input', () => { holding = true; fillPct(); seek.value = range.value; seek.dispatchEvent(new Event('input', { bubbles: true })); });
    range.addEventListener('change', () => { seek.value = range.value; seek.dispatchEvent(new Event('change', { bubbles: true })); holding = false; });
    q('.bb-scrim').addEventListener('click', close);
    wrap.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.for){ document.getElementById(b.dataset.for).click(); setTimeout(paint, 30); }
      else if (b.dataset.ex === 'queue' && window.ppOpenQueue){ quick = true; window.addEventListener('popstate', () => setTimeout(window.ppOpenQueue, 0), { once: true }); close(); }
      else if (b.dataset.ex){ if (BB()) BB().extra(b.dataset.ex); setTimeout(paint, 60); }
      else if (b.dataset.qa){ if (BB() && BB().run) BB().run(b.dataset.qa, ctx); setTimeout(paint, 60); }
      else { quick = true; window.addEventListener('popstate', () => setTimeout(openPlayer, 0), { once: true }); close(); }
    });
    // what a gesture on the bubble can ask for besides the player's own actions
    const goPlayer = () => { quick = true; window.addEventListener('popstate', () => setTimeout(openPlayer, 0), { once: true }); close(); };
    const goQueue = () => { if (!window.ppOpenQueue) return; quick = true; window.addEventListener('popstate', () => setTimeout(window.ppOpenQueue, 0), { once: true }); close(); };
    const ctx = { close, full: goPlayer, queue: goQueue };
    // Drag to grow: swipe up on the mini-player and the bubble comes out of it under the finger. Let go past
    // about 40 % (or flick) and it opens; short of that it shrinks back. Pull on past its full height and it
    // offers the full player instead.
    let g = null;
    function growStart(){
      if (!wrap.hidden || closing) return false;
      const mb = bbMiniBox(); if (!mb) return false;
      settle();
      card.dataset.side = 'play';
      if (BB() && BB().attach) BB().attach(card, ctx);
      wrap.hidden = false; paint();
      document.body.classList.add('bb-open', 'bb-growing');
      const cb = bbBoxOf(card); if (!cb){ done(); document.body.classList.remove('bb-growing'); return false; }
      g = { mb, cb, h: mb.h, over: false };
      card.style.overflow = 'hidden';
      growTo(0);
      return true;
    }
    function growTo(px){
      if (!g) return;
      const span = Math.max(1, g.cb.h - g.mb.h);
      let h = g.mb.h + Math.max(0, px);
      const extra = h - g.cb.h;
      if (extra > 0) h = g.cb.h + extra * 0.35;   // past full height it only gives a little
      const p = Math.min(1, (h - g.mb.h) / span);
      g.h = h; g.p = p; g.over = extra > 160;
      card.style.height = h + 'px';
      card.style.maxWidth = (g.mb.w + (g.cb.w - g.mb.w) * p) + 'px';
      card.style.borderRadius = p < 0.5 ? g.mb.rad : g.cb.rad;
      scrim.style.opacity = String(p);
      Array.prototype.forEach.call(card.children, c => { c.style.opacity = String(Math.max(0, (p - 0.15) / 0.6)); });
      if (card.classList.contains('bb-over') !== g.over){ card.classList.toggle('bb-over', g.over); if (g.over) try { if (navigator.vibrate) navigator.vibrate(10); } catch(e){} }
    }
    function growClean(){
      card.style.height = ''; card.style.maxWidth = ''; card.style.borderRadius = ''; card.style.overflow = '';
      scrim.style.opacity = ''; Array.prototype.forEach.call(card.children, c => { c.style.opacity = ''; });
      card.classList.remove('bb-over'); document.body.classList.remove('bb-growing');
    }
    function growEnd(vy){
      if (!g) return; const s = g; g = null;
      const ms = bbMs(260);
      if (s.over){ growClean(); done(); openPlayer(); return; }
      const open = vy < -PPTouch.FLICK || (s.p > 0.4 && vy < PPTouch.FLICK);
      const to = open ? s.cb : s.mb;
      const an = card.animate([{ height: s.h + 'px' }, { height: to.h + 'px' }], { duration: ms, easing: bbEase(open) });
      scrim.animate([{ opacity: s.p }, { opacity: open ? 1 : 0 }], { duration: ms, fill: 'forwards' });
      Array.prototype.forEach.call(card.children, c => c.animate([{ opacity: c.style.opacity || 0 }, { opacity: open ? 1 : 0 }], { duration: ms, fill: 'forwards' }));
      card.style.height = to.h + 'px'; card.style.maxWidth = to.w + 'px';
      let fin = false;
      const finish = () => {
        if (fin) return; fin = true;
        growClean(); stopScriptAnims(wrap);
        if (!open){ done(); return; }
        live(true);
        try { history.pushState({ ppBubble: 1 }, ''); } catch(e){}
        try { if (navigator.vibrate && (!BB() || BB().haptics())) navigator.vibrate(12); } catch(e){}
      };
      an.onfinish = finish; setTimeout(finish, ms + 200);
    }
    return { show, close, growStart, growTo, growEnd, growing: () => !!g };
  })();
  window.__ppBubble = bubble;
  // With nothing loaded there is no mini-player to hold, so (when the studio says so) hold the tab bar instead.
  { const tb = document.getElementById('pl-tabbar'); let ht = 0, hx = 0, hy = 0, block = 0;
    if (tb){
      tb.addEventListener('pointerdown', e => {
        clearTimeout(ht);
        if (document.body.classList.contains('pl-has-track') || !(BB() && BB().idleOpen && BB().idleOpen())) return;
        if (window.__ppHoldTab && window.__ppHoldTab() !== 'bubble') return;   // Settings > Hold gestures gave the tab bar another job
        if (!PPHoldWheel.allowed('bubble')) return;                          // Settings > Hold gestures > Beat Bubble pop-up off
        hx = e.clientX; hy = e.clientY;
        ht = setTimeout(() => { block = performance.now() + 600; bubble.show(); }, PPTouch.HOLD_MS);
      });
      tb.addEventListener('contextmenu', e => { if (!document.body.classList.contains('pl-has-track')) e.preventDefault(); });   // Android's own long-press must not steal the hold
      tb.style.webkitTouchCallout = 'none';
      tb.addEventListener('pointermove', e => { if (ht && PPTouch.moved(hx, hy, e.clientX, e.clientY)){ clearTimeout(ht); ht = 0; } });
      ['pointerup', 'pointercancel'].forEach(ev => tb.addEventListener(ev, () => { clearTimeout(ht); ht = 0; }));
      tb.addEventListener('click', e => { if (performance.now() < block){ e.stopImmediatePropagation(); e.preventDefault(); } }, true);
    } }   // "Try it" in the Beat Bubble studio opens the real one
  // Swipe the mini-player sideways to skip: left for the next song, right for the previous one. Drag it down and it
  // follows your finger, fading as it goes. Let go far enough (or flick it) and it slides off: playback pauses and the
  // bar stays hidden until something plays again. Short of that it springs back with a small overshoot. Hold it to expand. Dragged up, it flips over to Up next (pp-queue.js). A drag never counts as a tap.
  { let sx = 0, sy = 0, down = false, locked = false, clickBlock = 0, trail = [], holdT = 0, held = false, onInfo = false, infoSwipe = 0, infoCell = null, growing = false, floating = false, floatD = [0, 0], ox = 0, oy = 0, roll = false, res = '';
    // Swipe up grows the Beat Bubble (Customize > Beat Bubble > Island), unless the swipe belongs to something else:
    // a side of the info, the info face, or the flipped Up next side.
    const growOk = () => !!(BB() && BB().grow && BB().grow()) && !infoCell && document.body.classList.contains('pl-has-track') &&
      !document.body.classList.contains('pl-info-face') && !(window.__ppQueueBoard && window.__ppQueueBoard.flipped()) && PPHoldWheel.allowed('bubble');
    // Hold trace: each step of a press on the mini player, for tracing a hold that misbehaves (off unless ppHoldDebug is set, below).
    let t0 = 0, dWhere = '';
    // The error log is for errors: this step-by-step trace goes there only with localStorage ppHoldDebug = '1'. A hold on a
    // showing info bubble that opened nothing is a real failure and is always logged (holdFail).
    const HL = m => { try { if (window.ppErrorLog && localStorage.getItem('ppHoldDebug') === '1') window.ppErrorLog.add('hold', '+' + Math.round(performance.now() - t0) + 'ms ' + m, 'mini'); } catch(err){} };
    const holdFail = m => { try { if (window.ppErrorLog) window.ppErrorLog.add('hold', m, 'mini'); } catch(err){} };
    mini.addEventListener('contextmenu', e => { HL('contextmenu (blocked) on ' + dWhere); e.preventDefault(); });
    mini.style.touchAction = 'none';
    const band = (d, lim) => Math.sign(d) * lim * (1 - 1 / (Math.abs(d) / lim * 0.6 + 1));   // ~lim px at most
    const offset = (dx, dy) => {
      // sideways and down follow the finger; up only gives a little
      const side = Math.abs(dx) > Math.abs(dy);
      return side ? [dx, band(dy, 20)] : dy > 0 ? [band(dx, 30), dy] : [band(dx, 46), band(dy, 30)];
    };
    const show = (ox, oy) => {
      const gone = Math.max(Math.abs(ox) / (mini.offsetWidth * 0.9 || 300), oy > 0 ? oy / 110 : 0);
      mini.style.transform = 'translate(' + ox.toFixed(1) + 'px,' + oy.toFixed(1) + 'px) rotate(' + (ox * 0.03).toFixed(2) + 'deg)';
      mini.style.opacity = String(Math.max(0.15, 1 - gone * 0.85).toFixed(3));
    };
    mini.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      held = false; clearTimeout(holdT);
      t0 = performance.now(); dWhere = (e.target.className && e.target.className.baseVal === undefined ? e.target.className : e.target.tagName) + (e.target.closest('button') ? ' [in button: no hold]' : '');
      if (!e.target.closest('button')) holdT = setTimeout(() => {
        if (down && !locked){
          held = true; const r = !!(onInfo && window.ppBB.infoHold && window.ppBB.infoHold(sx, sy));
          const bb = !r && PPHoldWheel.allowed('bubble');
          HL('HOLD fired at ' + Math.round(sx) + ',' + Math.round(sy) + ' onInfo=' + onInfo + ' cell=' + (infoCell ? infoCell.dataset.a + '/s' + infoCell.dataset.s : 'none') + ' -> ' + (r ? 'info card' : bb ? 'Beat Bubble' : 'nothing (Beat Bubble pop-up is off in Hold gestures)'));
          res = r ? 'info card' : bb ? 'Beat Bubble' : 'nothing';
          if (!r && onInfo && infoCell) holdFail('Hold on the ' + infoCell.dataset.a + ' info bubble opened ' + (bb ? 'the Beat Bubble' : 'nothing') + ' instead of its card');
          if (bb) bubble.show();   // Settings > Hold gestures > Beat Bubble pop-up
        } else HL('HOLD timer fired but skipped: down=' + down + ' locked=' + locked);
      }, PPTouch.HOLD_MS);
      onInfo = !!(e.target.closest('#pl-mini-info') && window.ppBB && window.ppBB.infoOwnsSwipe && window.ppBB.infoOwnsSwipe()); infoSwipe = 0; infoCell = onInfo && window.ppBB.infoCellAt ? window.ppBB.infoCellAt(e.clientX, e.clientY) : null;   // a sideways swipe that starts on the info shows other info; the finger's side is remembered for a swipe up
      down = true; locked = false; sx = ox = e.clientX; sy = oy = e.clientY; roll = false; res = ''; trail = [[performance.now(), e.clientX, e.clientY]];
      if (onInfo) HL('press on info: ' + dWhere + ' type=' + e.pointerType + ' cell=' + (infoCell ? infoCell.dataset.a : 'none (middle)'));
    });
    mini.addEventListener('pointermove', e => {
      if (!down || held) return;
      const dx = e.clientX - sx, dy = e.clientY - sy, now = performance.now();
      trail.push([now, e.clientX, e.clientY]); while (trail.length > 2 && now - trail[0][0] > 100) trail.shift();   // the last 0.1 s, for the flick speed
      // A thumb pressing down on the info rolls 10-25 px as it lands, in the first 70 ms or so (the hold log showed holds lost
      // to it as "drag started"). In the first 150 ms on the info, a move of under 32 px in all only moves the point the finger is
      // measured from, so the hold, a tap and a real swipe still read the same. A quick release after it still counts as a drag (end).
      if (!locked && onInfo && now - t0 < 150 && Math.hypot(dx, dy) < 32 && PPTouch.moved(ox, oy, e.clientX, e.clientY)){
        if (!roll) HL('landing roll ignored dx=' + Math.round(dx) + ' dy=' + Math.round(dy) + ' (still a hold)');
        roll = true; ox = e.clientX; oy = e.clientY; return;
      }
      const mx = e.clientX - ox, my = e.clientY - oy;   // the move since the finger settled
      const MB = window.__ppMiniBubble;   // the mini player as a bubble (pp-own.js): a drag moves it
      if (floating || (!locked && MB && MB.on() && PPTouch.moved(0, 0, mx, my))){
        if (!floating){ floating = true; locked = true; clearTimeout(holdT); holdT = 0; try { mini.setPointerCapture(e.pointerId); } catch(err){} mini.style.transition = 'none'; }
        floatD = [dx, dy]; mini.style.transform = 'translate(' + dx + 'px,' + dy + 'px)'; return;
      }
      if (!locked && onInfo && Math.abs(mx) > Math.abs(my)){
        if (PPTouch.moved(0, 0, mx, my)){ if (holdT) HL('sideways swipe started dx=' + Math.round(dx) + ' dy=' + Math.round(dy) + ': not a hold'); clearTimeout(holdT); holdT = 0; infoSwipe = mx < 0 ? 1 : -1; }
        return;
      }
      if (!locked){
        if (!PPTouch.moved(0, 0, mx, my)) return;   // a tap that wobbles a little is still a tap
        locked = true; if (onInfo) HL('drag started dx=' + Math.round(dx) + ' dy=' + Math.round(dy) + ': not a hold'); clearTimeout(holdT); holdT = 0; try { mini.setPointerCapture(e.pointerId); } catch(err){}
        mini.style.transition = 'none';
        growing = dy < 0 && Math.abs(dy) > Math.abs(dx) && growOk() && bubble.growStart();
        if (growing && onInfo) HL('swipe up -> the Beat Bubble grows out under the finger');
      }
      if (growing){ bubble.growTo(-dy); return; }
      const o = offset(dx, dy); show(o[0], o[1]);
    });
    const springBack = () => {
      mini.style.transition = 'transform .5s cubic-bezier(.3,1.6,.5,1), opacity .3s';
      mini.style.transform = ''; mini.style.opacity = '';
      setTimeout(() => { if (!down) mini.style.transition = ''; }, 520);
    };
    const dismiss = (ox, oy) => {
      const w = window.innerWidth, side = Math.abs(ox) > Math.abs(oy);
      mini.style.transition = 'transform .22s ease-in, opacity .22s ease-in';
      mini.style.transform = side ? 'translate(' + (Math.sign(ox) * w).toFixed(0) + 'px,0) rotate(' + (Math.sign(ox) * 8) + 'deg)' : 'translate(' + ox.toFixed(0) + 'px,' + (oy + 160).toFixed(0) + 'px)';
      mini.style.opacity = '0';
      try { if (navigator.vibrate) navigator.vibrate(12); } catch(err){}
      setTimeout(() => {
        if (playBtn.getAttribute('aria-label') === 'Pause') playBtn.click();
        bbKeep = false; miniDismissed = miniKey(); syncMini();
        mini.style.transition = 'none'; mini.style.transform = ''; mini.style.opacity = '';
        requestAnimationFrame(() => { mini.style.transition = ''; });
        if (window.ppToast) window.ppToast('Paused. Play something to bring the mini player back.');
      }, 230);
    };
    const skip = left => {
      const w = mini.offsetWidth;
      mini.style.transition = 'transform .14s ease-in, opacity .14s ease-in';
      mini.style.transform = 'translateX(' + (left ? -w : w) * 0.6 + 'px)'; mini.style.opacity = '0';
      try { if (navigator.vibrate) navigator.vibrate(12); } catch(err){}
      setTimeout(() => {
        (left ? nextBtn : prevBtn).click();
        mini.style.transition = 'none'; mini.style.transform = 'translateX(' + (left ? w : -w) * 0.4 + 'px)';
        void mini.offsetWidth;
        springBack();
      }, 150);
    };
    const end = e => {
      clearTimeout(holdT);
      const info = onInfo, ms = Math.round(performance.now() - t0);
      // what a press on the info finally did, so the log says what happened and not only what was meant to
      const out = what => { if (info) HL('result after ' + ms + 'ms (' + (e ? e.type : 'none') + '): ' + what); };
      if (!down) return; down = false;
      const cell = infoCell; infoCell = null;
      if (floating){
        floating = false; clickBlock = performance.now() + 350; mini.style.transform = '';
        window.__ppMiniBubble.drop(floatD[0], floatD[1]);   // where it was last seen: a canceled touch has no place of its own
        requestAnimationFrame(() => { mini.style.transition = ''; }); return;
      }
      if (growing){
        growing = false; clickBlock = performance.now() + 350;
        const a = trail[0], z = trail[trail.length - 1], dt = Math.max(16, z[0] - a[0]), fresh = performance.now() - z[0] < 80;
        bubble.growEnd(e && e.type === 'pointerup' && fresh ? (z[2] - a[2]) / dt : (e && e.type === 'pointerup' ? 0 : 99));
        out('Beat Bubble grow let go (it opens past 40 % or on a flick)'); return;
      }
      if (held){ held = false; clickBlock = performance.now() + 350; out('hold: ' + (res || 'nothing')); return; }
      if (infoSwipe && !locked){ const d = infoSwipe; infoSwipe = 0; clickBlock = performance.now() + 350; const ok = !!(e && e.type === 'pointerup' && window.ppBB.infoPage(d, cell)); out(ok ? 'sideways swipe: showed other info' : 'sideways swipe: nothing else to show'); return; }
      if (!locked && roll && e && e.type === 'pointerup' && PPTouch.moved(sx, sy, e.clientX, e.clientY)) locked = true;   // let go during the landing roll: read as the drag it was before
      if (!locked){ out('tap (opens the player)'); return; }
      clickBlock = performance.now() + 350;       // the click that follows a drag must not open the player
      if (!e || e.type !== 'pointerup'){ springBack(); out('canceled by the system, sprang back'); return; }
      const dx = e.clientX - sx, dy = e.clientY - sy, o = offset(dx, dy), side = Math.abs(dx) > Math.abs(dy);
      const a = trail[0], z = trail[trail.length - 1], dt = Math.max(16, z[0] - a[0]), fresh = performance.now() - z[0] < 80;
      const vx = fresh ? (z[1] - a[1]) / dt : 0, vy = fresh ? (z[2] - a[2]) / dt : 0;
      const far = side ? Math.abs(dx) > mini.offsetWidth * 0.33 : dy > 55;
      const flick = side ? Math.abs(vx) > PPTouch.FLICK && Math.sign(vx) === Math.sign(dx) && Math.abs(dx) > 24 : vy > PPTouch.FLICK && dy > 18;
      const QB = window.__ppQueueBoard;
      // Swipe up on one side of the info flips just that side to something else that has something to show. Anywhere else (the middle, the song), and when that side has nothing else to show, it goes to Up next as before.
      if (cell && !side && (dy < -34 || (vy < -PPTouch.FLICK && dy < -16)) && window.ppBB.infoFlip(cell)){
        mini.style.transition = 'none'; mini.style.transform = ''; mini.style.opacity = '';
        requestAnimationFrame(() => { mini.style.transition = ''; });
        out('swipe up: flipped that info'); return;
      }
      if (!side && document.body.classList.contains('pl-info-face') && (dy < -34 || (vy < -PPTouch.FLICK && dy < -16))){
        mini.style.transition = 'none'; mini.style.transform = ''; mini.style.opacity = '';
        requestAnimationFrame(() => { mini.style.transition = ''; });
        document.body.classList.remove('pl-info-face'); out('swipe up: back to the player'); return;
      }
      // Swipe up: flip over to Up next, or back to the player when already flipped. Swipe down on the flipped side flips back too.
      if (QB && !side && (dy < -34 || (vy < -PPTouch.FLICK && dy < -16))){
        mini.style.transition = 'none'; mini.style.transform = ''; mini.style.opacity = '';
        requestAnimationFrame(() => { mini.style.transition = ''; });
        // Swipe up cycles (a song playing): player -> Up next -> the short info bar (what shows with no song) -> player.
        if (QB.flipped()){ QB.flip(false); document.body.classList.add('pl-info-face'); out('swipe up: info face'); return; }
        QB.miniUp(); out('swipe up: Up next');
        return;
      }
      if (QB && !side && QB.flipped() && (far || flick)){ springBack(); QB.flip(false); return; }
      if (!side && (far || flick) && window.ppBB && window.ppBB.infoSwipeDown && window.ppBB.infoSwipeDown()){ springBack(); return; }   // the info bubbles go first
      if (!(far || flick)){ springBack(); out('short drag: sprang back'); } else if (side){ skip(dx < 0); out('swipe: skipped song'); } else { dismiss(o[0], o[1]); out('swipe down: dismissed'); }
    };
    mini.addEventListener('pointerup', end);
    mini.addEventListener('pointercancel', end);
    mini.addEventListener('click', e => { if (performance.now() < clickBlock){ e.stopImmediatePropagation(); e.preventDefault(); } }, true);
    mini.addEventListener('keydown', e => { if ((e.key === 'Delete' || e.key === 'Backspace') && e.target === mini){ e.preventDefault(); bbKeep = false; miniDismissed = miniKey(); syncMini(); } });
  }
  miniPlay.addEventListener('click', () => playBtn.click());
  miniPrev.addEventListener('click', () => prevBtn.click());
  miniNext.addEventListener('click', () => nextBtn.click());

  const obs = new MutationObserver(syncMini);
  obs.observe(npTitle, { childList:true, subtree:true, characterData:true });
  obs.observe(npArtist, { childList:true, subtree:true, characterData:true });
  obs.observe(playBtn, { attributes:true, attributeFilter:['aria-label','title'], childList:true });
  obs.observe(artImg, { attributes:true, attributeFilter:['src','style'] });

  toggle.addEventListener('change', () => {
    try { localStorage.setItem(KEY, toggle.checked ? '0' : '1'); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); }
    apply(!toggle.checked);
  });


  // ================= Home screen: Videos / History / Playlists =================
  const homeEl = document.getElementById('pl-home');
  const HKEY = 'playerHistoryV1';
  let playHistory = [];
  try { playHistory = JSON.parse(localStorage.getItem(HKEY)) || []; } catch(e){}
  var openSec = null;   // 'videos' | 'audio' | 'history': that section's own full page on the Home tab
  var openPlId = null;   // playlist whose own page is open on the Playlists tab
  let plSelIds = null;   // playlists ticked in Select mode on the Playlists tab (null = not selecting)
  let lastSig = '', lastView = '', homeTimer = null;
  // What Home was last filled with. At start Home was drawn three times over with the same cards (the layout, the
  // widgets once they are ready, the loading screen once the library is in), each a few hundred ms on a slow phone:
  // a drawing asked for with keep=true leaves Home as it is when it would come out the same.
  let homeHtml = null, homeFirst = null, homeKept = false, homeKeep = false;
  function setHome(html){
    const keep = homeKeep; homeKeep = false;
    if (keep && html === homeHtml && homeEl.firstChild === homeFirst && homeFirst){ homeKept = true; return; }
    homeEl.innerHTML = html; homeHtml = html; homeFirst = homeEl.firstChild;
  }
  const thumbCache = new Map();   // dbId -> dataURL | null (failed)
  const thumbQueue = [], thumbPending = new Set();
  let thumbRunning = 0;

  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmtDur = sec => {
    if (!isFinite(sec) || sec == null || sec <= 0) return '';
    sec = Math.round(sec);
    const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), r = sec % 60;
    return h ? h + ':' + String(m).padStart(2,'0') + ':' + String(r).padStart(2,'0') : m + ':' + String(r).padStart(2,'0');
  };
  // the same as toLocaleDateString(), with one formatter kept: making one for each card added about 25 ms to every
  // drawing of Home on a slowed test computer
  let dayFmt = null;
  const relTime = ts => {
    const d = (Date.now() - ts) / 1000;
    if (d < 60) return 'Just now';
    if (d < 3600) return Math.floor(d / 60) + ' min ago';
    if (d < 86400) return Math.floor(d / 3600) + ' h ago';
    if (d < 86400 * 30) return Math.floor(d / 86400) + ' d ago';
    try { return (dayFmt = dayFmt || new Intl.DateTimeFormat()).format(new Date(ts)); } catch(e){ return new Date(ts).toLocaleDateString(); }
  };
  const IC_PH = '<svg class="ph-ph" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><polygon points="10 9 16 12 10 15 10 9" fill="currentColor"/></svg>';
  const IC_PH_AUDIO = '<svg class="ph-ph" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>';
  const IC_VID = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><polygon points="10 9 16 12 10 15 10 9" fill="currentColor"/></svg>';
  const IC_AUD = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>';
  const IC_CHEV = '<svg class="ph-pl-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 6 15 12 9 18"/></svg>';
  const IC_SHUF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 3h5v5M4 20L21 3M21 16v5h-5M15 15l6 6M4 4l5 5"/></svg>';
  const IC_PLAYSM = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>';
  const IC_BACK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>';

  // --- thumbnails: custom art if the track has it, otherwise a captured video frame ---
  function thumbSrc(t){ return t.artUrl || thumbCache.get(t.dbId) || null; }
  window.__ppThumbSrc = thumbSrc;   // also used by the in-game now-playing card
  function makeThumb(url){
    return new Promise(resolve => {
      const v = document.createElement('video');
      v.muted = true; v.playsInline = true; v.preload = 'metadata';
      let done = false;
      const fin = d => { if (done) return; done = true; try { v.removeAttribute('src'); v.load(); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); } resolve(d); };
      v.onloadedmetadata = () => { try { v.currentTime = Math.min(1, (v.duration || 2) * 0.1); } catch(e){ fin(null); } };
      v.onseeked = () => {
        try {
          const w = Math.min(1280, v.videoWidth || 1280), h = Math.round(w * (v.videoHeight || 9) / (v.videoWidth || 16));
          const c = document.createElement('canvas'); c.width = w; c.height = h;
          c.getContext('2d').drawImage(v, 0, 0, w, h);
          fin(c.toDataURL('image/jpeg', 0.86));
        } catch(e){ fin(null); }
      };
      v.onerror = () => fin(null);
      setTimeout(() => fin(null), 8000);
      v.src = url;
    });
  }
  // Phones only have a few hardware decoder sessions. Don't spend one on a thumbnail while the real
  // video is playing (it can starve the player into a frozen/silent state), and do one at a time.
  let thumbDeferTimer = null;
  function mainVideoBusy(){
    const V = document.getElementById('video-el');
    return !!(V && V.currentSrc && !V.paused && !V.ended);
  }
  function pumpThumbs(){
    if (thumbQueue.length && mainVideoBusy()){
      if (!thumbDeferTimer) thumbDeferTimer = setTimeout(() => { thumbDeferTimer = null; pumpThumbs(); }, 1500);
      return;
    }
    while (thumbRunning < 1 && thumbQueue.length){
      const t = thumbQueue.shift(); thumbRunning++;
      makeThumb(t.url).then(d => {
        thumbCache.set(t.dbId, d); thumbPending.delete(t.dbId);
        try { syncMini(); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); }
        if (d) homeEl.querySelectorAll('.ph-thumb').forEach(el => {
          if (el.dataset.thumbId !== t.dbId || el.querySelector('img')) return;
          const img = document.createElement('img'); img.alt = ''; img.src = d;
          el.insertBefore(img, el.firstChild); el.classList.add('has-img');
        });
      }).finally(() => { thumbRunning--; pumpThumbs(); });
    }
  }
  function requestThumb(t){
    if (!t || t.kind !== 'video' || t.artUrl || thumbCache.has(t.dbId) || thumbPending.has(t.dbId)) return;
    thumbPending.add(t.dbId); thumbQueue.push(t); pumpThumbs();
  }
  const thumbObserver = ('IntersectionObserver' in window) ? new IntersectionObserver(entries => {
    entries.forEach(e => {
      if (!e.isIntersecting) return;
      thumbObserver.unobserve(e.target);
      const A = window.__ppApi; if (!A) return;
      requestThumb(A.tracks().find(t => t.dbId === e.target.dataset.thumbId));
    });
  }, { rootMargin:'200px' }) : null;

  function thumbHTML(t, showDur){
    // a cover kept in the app's database gets its URL when the card scrolls near the screen (see ppLazyUrl)
    const lazy = !!(t && t._artLazy && !thumbCache.get(t.dbId) && window.ppObserveArt);
    const src = !lazy && t && thumbSrc(t);
    const d = showDur && t ? fmtDur(t.duration) : '';
    return '<div class="ph-thumb' + (src || lazy ? ' has-img' : '') + '" data-thumb-id="' + esc(t ? t.dbId : '') + '">' +
      (src ? '<img src="' + esc(src) + '" alt="" loading="lazy" decoding="async">' : lazy ? '<img data-lazy-art alt="" decoding="async">' : '') +
      (t && t.kind === 'audio' ? IC_PH_AUDIO : IC_PH) +
      (d ? '<span class="ph-dur">' + d + '</span>' : '') + '</div>';
  }
  function cardHTML(t, i, srcKey, sub, cur){
    return '<button type="button" class="ph-card' + (cur ? ' cur' : '') + '" data-act="play-video" data-src="' + srcKey + '" data-idx="' + i + '">' +
      thumbHTML(t, true) +
      '<div class="ph-title">' + esc(t.title) + '</div>' +
      '<div class="ph-sub">' + esc(sub) + '</div></button>';
  }
  // A playlist's own picture, else the first song or video in it with a picture (see plInfo)
  function plThumbHTML(pl, first){
    if (pl && pl.thumb) return '<div class="ph-thumb has-img"><img src="' + esc(pl.thumb) + '" alt="" loading="lazy" decoding="async"></div>';
    return thumbHTML(first, false);
  }
  function sectionHTML(key, title, items, emptyMsg, extraBtn){
    const COLLAPSED = 10;
    const n = items.length;
    const shown = items.slice(0, COLLAPSED);
    return '<section class="ph-sec"><div class="ph-sec-head"><h2>' + title + '</h2><span class="ph-count">' + (n ? n : '') + '</span><span class="ph-spacer"></span>' +
      (extraBtn || '') +
      (n > 3 ? '<button type="button" class="ph-link" data-act="sec-open" data-sec="' + key + '">See all</button>' : '') +
      '</div>' +
      (n ? '<div class="ph-row">' + shown.join('') + '</div>'
         : '<div class="ph-empty">' + emptyMsg + '</div>') + '</section>';
  }



  // ----- Edition strip at the top of the Library list (normal layout) -----
  const edStrip = document.getElementById('ed-strip');
  let stripSig = '';
  function renderStrip(force){
    try {
      const el = document.getElementById('ed-strip'); if (!el) return;
      const A = window.__ppApi; if (!A) return;
      const ed = window.__ppEdition ? window.__ppEdition() : '';
      if (!ed || document.body.classList.contains('player-layout')){ if (el.innerHTML) el.innerHTML = ''; stripSig = ''; el.dataset.ed = ''; return; }
      const tracks = A.tracks(), cur = A.currentIndex();
      const byId = new Map(tracks.map((t, i) => [t.dbId, i]));
      const hist = playHistory.map(h => byId.get(h.id)).filter(i => i != null);
      const heroI = (cur >= 0 && tracks[cur]) ? cur : (hist.length ? hist[0] : -1);
      const sig = JSON.stringify([ed, heroI, heroI >= 0 ? tracks[heroI].title : '', tracks.length, hist.length > 0, heroI >= 0 && thumbCache.has(tracks[heroI].dbId)]);
      if (!force && sig === stripSig) return;
      stripSig = sig; el.dataset.ed = ed;
      if (!tracks.length){ el.innerHTML = ''; return; }
      if (ed === 'plus'){
        el.innerHTML = '<div class="ph-chips eds-chips"><button type="button" class="ph-chip" data-act="shuffle-all">' + IC_SHUF + 'Shuffle all</button>' +
          (hist.length ? '<button type="button" class="ph-chip" data-act="resume">' + IC_PLAYSM + 'Resume</button>' : '') + '</div>';
      } else if (heroI >= 0){
        const label = (cur >= 0 && tracks[cur]) ? 'NOW PLAYING' : 'CONTINUE';
        el.innerHTML = '<button type="button" class="eds-card" data-act="strip-play" data-idx="' + heroI + '">' + thumbHTML(tracks[heroI], false) +
          '<div class="eds-text"><div class="eds-label">' + label + '</div><div class="eds-title">' + esc(tracks[heroI].title) + '</div></div></button>';
        if (thumbObserver) el.querySelectorAll('.ph-thumb:not(.has-img)').forEach(t => thumbObserver.observe(t));
      } else el.innerHTML = '';
    } catch(e){ /* not ready yet */ }
  }
  if (edStrip) edStrip.addEventListener('click', e => {
    const el = e.target.closest('[data-act]'); if (!el) return;
    const A = window.__ppApi; if (!A) return;
    const tracks = A.tracks(), all = tracks.map((t, k) => k).filter(k => !tracks[k].stem), act = el.dataset.act;
    if (A.sel && A.sel.active()){ if (act === 'strip-play'){ const t = tracks[+el.dataset.idx]; if (t) A.sel.toggle(t); } return; }
    if (act === 'strip-play') playFrom(+el.dataset.idx, all);
    else if (act === 'shuffle-all'){
      const q = all.slice();
      for (let k = q.length - 1; k > 0; k--){ const r = Math.floor(Math.random() * (k + 1)); [q[k], q[r]] = [q[r], q[k]]; }
      if (q.length) playFrom(q[0], q);
    } else if (act === 'resume'){
      const byId = new Map(tracks.map((t, k) => [t.dbId, k]));
      const h = playHistory.map(x => byId.get(x.id)).find(k => k != null);
      if (h != null) playFrom(h, all);
    }
  });

  // ----- Edition layouts (Lite / Plus / Premium each get their own Home) -----
  const TAGLINES = { lite: 'Just play.', plus: 'Everything unlocked.', premium: 'The full experience.', playground: 'Everything. Unlocked. Unleashed.', focus: 'Everything you need. Nothing you don\'t.' };
  function listRowHTML(t, i, srcKey, sub, cur){
    return '<button type="button" class="ph-card ph-lrow' + (cur ? ' cur' : '') + '" data-act="play-video" data-src="' + srcKey + '" data-idx="' + i + '">' +
      thumbHTML(t, true) +
      '<div class="ph-lrow-text"><div class="ph-title">' + esc(t.title) + '</div><div class="ph-sub">' + esc(sub) + '</div></div></button>';
  }
  function heroHTML(t, i, label, sub){
    // a song keeps its square cover whole (no crop) and plays on with the other songs
    const aud = t.kind === 'audio';
    return '<div class="ph-hero-wrap"><button type="button" class="ph-card ph-hero' + (aud ? ' ph-hero-aud' : '') + '" data-act="play-video" data-src="' + (aud ? 'audio' : 'videos') + '" data-idx="' + i + '">' +
      thumbHTML(t, true) +
      '<div class="ph-hero-label">' + label + '</div>' +
      '<div class="ph-title">' + esc(t.title) + '</div>' +
      '<div class="ph-sub">' + esc(sub) + '</div></button></div>';
  }

  function renderHome(force, keep){
    if (!on || (view !== 'home' && view !== 'playlists')) return;
    const A = window.__ppApi; if (!A) return;
    const tracks = A.tracks(), pls = A.playlists().filter(p => !p.libOnly), cur = A.currentIndex();
    const byId = new Map(tracks.map((t, i) => [t.dbId, i]));
    const vidIdx = [];
    tracks.forEach((t, i) => { if (t.kind === 'video') vidIdx.push(i); });
    const hist = playHistory.map(h => ({ h, i: byId.get(h.id) })).filter(x => x.i != null && tracks[x.i].kind === 'video');
    const audIdx = [];
    tracks.forEach((t, i) => { if (t.kind === 'audio' && !t.stem) audIdx.push(i); });
    const histAll = playHistory.map(h => ({ h, i: byId.get(h.id) })).filter(x => x.i != null);
    const plData = pls.map(pl => {
      let idxs = []; tracks.forEach((t, i) => { if ((t.playlistIds || []).includes(pl.id)) idxs.push(i); });
      const A0 = window.__ppApi; if (A0 && A0.orderFor) idxs = A0.orderFor(idxs, pl.id);   // the playlist's own (e.g. shuffled) order
      return { pl, idxs };
    });

    const sig = JSON.stringify([
      tracks.map(t => [t.dbId, t.title, t.kind, t.duration, window.ppHasArt ? ppHasArt(t) : !!t.artUrl, thumbCache.has(t.dbId), t.playlistIds]),
      pls, view, histAll.map(x => [x.h.id, x.h.at]), tracks.map(t => t.artist), cur, openSec, openPlId, (window.__ppEdition ? window.__ppEdition() : ''),
      (window.PPWidgets ? window.PPWidgets.sig() : '')
    ]);
    if (!force && sig === lastSig) return;
    lastSig = sig;
    homeKeep = keep === true; homeKept = false;

    // Videos
    const vCards = vidIdx.map(i => cardHTML(tracks[i], i, 'videos', tracks[i].height ? tracks[i].height + 'p' : (tracks[i].ext || '').toUpperCase(), i === cur));
    // History
    const audSub = t => (t.artist && t.artist !== 'Unknown artist') ? t.artist : (t.ext || '').toUpperCase();
    const aCards = audIdx.map(i => cardHTML(tracks[i], i, 'audio', audSub(tracks[i]), i === cur));
    const hCards = histAll.map(x => cardHTML(tracks[x.i], x.i, 'history', relTime(x.h.at), x.i === cur));
    const SEC_TITLE = { videos:'Videos', audio:'Audio', history:'History' };
    const tabsHTML = active => '<div class="ph-chips ph-tabs">' + [['all','All'],['videos','Videos'],['audio','Audio'],['history','History']].map(t =>
      '<button type="button" class="ph-chip' + (active === t[0] ? ' on' : '') + '" data-act="home-tab" data-tab="' + t[0] + '">' + t[1] + '</button>').join('') + '</div>';
    // Playlists
    let plHTML;
    function plInfo(idxs){
      const vc = idxs.filter(i => tracks[i].kind === 'video').length, ac = idxs.length - vc;
      const total = idxs.reduce((a, i) => a + (isFinite(tracks[i].duration) ? tracks[i].duration : 0), 0);
      // the cover: the first track in the playlist with a picture, a song's cover art as much as a video's frame
      const first = idxs.map(i => tracks[i]).find(t => t.kind === 'video' || t.artUrl) || (idxs.length ? tracks[idxs[0]] : null);
      const counts = '<div class="ph-pl-counts"><span title="Videos">' + IC_VID + vc + ' video' + (vc === 1 ? '' : 's') + '</span><span title="Audio tracks">' + IC_AUD + ac + ' audio</span></div>';
      return { total, first, counts };
    }
    if (openPlId && !plData.some(d => d.pl.id === openPlId)) openPlId = null;
    const trkActs = (t, i, plId) => {
      const IC = window.__ppTrkIcons; if (!IC) return '';
      const b = (act, ic, label) => '<span class="ph-trk-act" role="button" data-act="' + act + '" data-idx="' + i + '" data-id="' + esc(plId) + '" title="' + label + '" aria-label="' + label + '">' + ic + '</span>';
      return '<span class="ph-trk-acts">' + (t.kind === 'video' ? b('trk-conv', IC.conv, 'Convert to MP3') : '') + b('trk-pl', IC.pl, 'Playlists') + b('trk-thumb', IC.thumb, 'Change thumbnail') + b('trk-edit', IC.edit, 'Edit title/artist') + b('trk-rm', IC.rm, 'Remove from this playlist') + '</span>';
    };
    if (openPlId){
      // One playlist on its own page
      const d = plData.find(x => x.pl.id === openPlId), pl = d.pl, n = plInfo(d.idxs);
      const rows = d.idxs.map(i => {
        const t = tracks[i], rx = window.PPRows ? window.PPRows.trk(t, i) : { left:'', under:'', right:'' };   // Customize > Song rows
        return '<button type="button" class="ph-trk' + (i === cur ? ' cur' : '') + '" data-act="pl-play" data-id="' + esc(pl.id) + '" data-idx="' + i + '">' +
          rx.left + thumbHTML(t, false) + (t.kind === 'video' ? IC_VID : IC_AUD) +
          '<span class="ph-trk-title">' + esc(t.title) + rx.under + '</span>' + rx.right + '<span class="ph-trk-dur">' + fmtDur(t.duration) + '</span>' + trkActs(t, i, pl.id) + '</button>';
      }).join('');
      plHTML = '<div class="ph-detail">' +
        '<button type="button" class="ph-back" data-act="pl-back">' + IC_BACK + 'Playlists</button>' +
        '<div class="ph-detail-head">' + plThumbHTML(pl, n.first) +
          '<div class="ph-pl-text"><div class="ph-detail-name">' + esc(pl.name) + '</div>' + n.counts +
          '<div class="ph-detail-dur">' + (fmtDur(n.total) || '') + '</div>' +
          '<div class="ph-detail-actions"><button type="button" class="ph-detail-link" data-act="pl-thumb" data-id="' + esc(pl.id) + '">' + (pl.thumb ? 'Change thumbnail' : 'Set thumbnail') + '</button>' +
          (pl.thumb ? '<button type="button" class="ph-detail-link dim" data-act="pl-thumb-reset" data-id="' + esc(pl.id) + '">Reset</button>' : '') + '</div>' +
          (d.idxs.length > 1 ? '<div class="ph-detail-actions"><button type="button" class="ph-detail-link" data-act="pl-shuffle" data-id="' + esc(pl.id) + '">Shuffle order</button>' +
            '<button type="button" class="ph-detail-link" data-act="pl-shufcopy" data-id="' + esc(pl.id) + '">Shuffled copy</button></div>' : '') +
          '</div></div>' +
        '<div class="ph-detail-tracks">' + (d.idxs.length
          ? '<div class="ph-pl-btns"><button type="button" class="ph-pl-playall" data-act="pl-play" data-id="' + esc(pl.id) + '" data-idx="' + d.idxs[0] + '"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>Play all</button>' +
            (d.idxs.length > 1 ? '<button type="button" class="ph-pl-playall alt" data-act="pl-shufplay" data-id="' + esc(pl.id) + '">' + IC_SHUF + 'Shuffle play</button>' : '') + '</div>' + rows
          : '<div class="ph-empty" style="padding:6px 0;">This playlist is empty.</div>') + '</div></div>';
    } else if (!plData.length){
      plHTML = '<div class="ph-empty">No playlists yet. Turn off \u201cSimple playlist mode\u201d in Settings to create them.</div>';
    } else {
      plHTML = plData.map(({ pl, idxs }) => {
        const n = plInfo(idxs);
        const picked = plSelIds && plSelIds.has(pl.id);
        return '<div class="ph-pl' + (plSelIds ? ' ph-pl-selecting' : '') + (picked ? ' ph-pl-picked' : '') + '"><button type="button" class="ph-pl-head" data-act="' + (plSelIds ? 'pl-pick' : 'pl-open') + '" data-id="' + esc(pl.id) + '"' + (plSelIds ? ' aria-pressed="' + !!picked + '"' : '') + '>' +
          (plSelIds ? '<span class="ph-pl-tick" aria-hidden="true">' + (picked ? '\u2713' : '') + '</span>' : '') +
          plThumbHTML(pl, n.first) +
          '<div class="ph-pl-text"><div class="ph-pl-name">' + esc(pl.name) + '</div>' + n.counts + '</div>' +
          '<span class="ph-pl-dur">' + (fmtDur(n.total) || '\u2013') + '</span>' + IC_CHEV +
        '</button></div>';
      }).join('');
    }

    const top = homeEl.scrollTop;
    if (view === 'playlists'){
      setHome(
        (openPlId ? '' : '<div class="ph-pl-titlebar"><h1 class="ph-app-title">Playlists</h1>' +
          (plData.length > 1 && !plSelIds ? '<button type="button" class="ph-link" data-act="pl-sel-start">Select</button>' : '') + '</div>') +
        (!openPlId && window.PPWidgets && window.PPWidgets.has('playlists') ? '<div class="pw-pl-zone">' + window.PPWidgets.renderZone('playlists') + '</div>' : '') +   // Customize > Layout
        '<section class="ph-sec" style="margin-top:' + (openPlId ? 0 : 14) + 'px;">' + plHTML + '</section>' +
        (plSelIds && !openPlId ? '<div class="ph-plsel-bar"><span>' + plSelIds.size + ' selected</span>' +
          '<button type="button" data-act="pl-sel-all">All</button>' +
          '<button type="button" data-act="pl-sel-edit"' + (plSelIds.size ? '' : ' disabled') + '>Edit\u2026</button>' +
          '<button type="button" data-act="pl-sel-done">Done</button></div>' : ''));
    } else if (openSec){
      // One section on its own page: every item in a grid
      const items = openSec === 'videos' ? vCards : (openSec === 'audio' ? aCards : hCards);
      setHome(
        tabsHTML(openSec) +
        '<div class="ph-sec-head ph-page-head"><h1 class="ph-app-title ph-page-title">' + SEC_TITLE[openSec] + '</h1>' +
          '<span class="ph-count">' + (items.length || '') + '</span><span class="ph-spacer"></span>' +
          (openSec === 'history' && items.length ? '<button type="button" class="ph-link dim" data-act="clear-history">Clear</button>' : '') + '</div>' +
        (items.length ? '<div class="ph-row expanded ph-page-grid">' + items.join('') + '</div>'
          : '<div class="ph-empty">' + (openSec === 'videos' ? 'No videos yet. Add files from the Library tab.' : openSec === 'audio' ? 'No audio yet. Add files from the Library tab.' : 'Played tracks show up here.') + '</div>'));
    }
    const ed = window.__ppEdition ? window.__ppEdition() : '';
    homeEl.dataset.ed = ed;
    if (!(view === 'home' && openSec) && view !== 'playlists'){
      const histBtn = hCards.length ? '<button type="button" class="ph-link dim" data-act="clear-history">Clear</button>' : '';
      const vSec = sectionHTML('videos', 'Videos', vCards, 'No videos yet. Add files from the Library tab.');
      const aSec = sectionHTML('audio', 'Audio', aCards, 'No audio yet. Add files from the Library tab.');
      const hSec = sectionHTML('history', 'History', hCards, 'Played tracks show up here.', histBtn);
      const tabs = tabsHTML('all');
      // Featured card: what's playing (song or video), else whichever was played last, else the first video or song
      const curOk = cur >= 0 && tracks[cur] && !tracks[cur].stem;
      const histHero = histAll.find(x => !tracks[x.i].stem);
      const heroI = curOk ? cur : (histHero ? histHero.i : (vidIdx.length ? vidIdx[0] : (audIdx.length ? audIdx[0] : -1)));
      const heroLabel = curOk ? 'NOW PLAYING' : (histHero ? 'CONTINUE' : 'START HERE');
      const heroT = heroI >= 0 ? tracks[heroI] : null;
      const heroSub = !heroT ? '' : heroT.kind === 'audio' ? audSub(heroT) : (heroT.height ? heroT.height + 'p' : (heroT.ext || '').toUpperCase());
      const hero = heroI >= 0 ? heroHTML(tracks[heroI], heroI, heroLabel, heroSub) : '';
      const head = '<div class="ph-title-row"><h1 class="ph-app-title">Press Play Media<span class="ed-slot"></span></h1>' +
        '<button type="button" class="pp-games-btn" data-pp-games aria-label="Games"><span class="pp-gi"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#fff" d="M7.6 6.5h8.8a5.2 5.2 0 0 1 5.1 4.2l.9 4.9a2.7 2.7 0 0 1-4.7 2.3l-2.1-2.4H8.4l-2.1 2.4a2.7 2.7 0 0 1-4.7-2.3l.9-4.9a5.2 5.2 0 0 1 5.1-4.2z"/><path fill="#5a3fc4" d="M6.6 9.3h1.6v1.6h1.6v1.6H8.2v1.6H6.6v-1.6H5v-1.6h1.6z"/><circle cx="16.2" cy="10.2" r="1.15" fill="#5a3fc4"/><circle cx="18" cy="12.3" r="1.15" fill="#5a3fc4"/></svg></span><span>Games</span></button></div>' +
        (ed ? '<div class="ph-tag">' + TAGLINES[ed] + '</div>' : '');
      if (window.PPWidgets && (window.PPWidgets.homeWidgets ? window.PPWidgets.homeWidgets() : window.PPWidgets.has('home'))){
        // Customize > Layout: the user's own arrangement. The built-in parts are handed over ready-made.
        setHome(window.PPWidgets.renderHome({ ed, head, hero, tabs, vidIdx, audIdx, histAll, cur, audSub,
          chips: vidIdx.length ? '<div class="ph-chips"><button type="button" class="ph-chip" data-act="shuffle-all">' + IC_SHUF + 'Shuffle all</button>' +
            (histAll.length ? '<button type="button" class="ph-chip" data-act="resume">' + IC_PLAYSM + 'Resume</button>' : '') + '</div>' : '',
          playground: ed === 'playground' && window.PPPlayground && window.PPPlayground.homeStrip ? window.PPPlayground.homeStrip() : '',
          tagline: ed ? '<div class="ph-tag">' + TAGLINES[ed] + '</div>' : '', histBtn }));
      } else if (ed === 'lite'){
        const rows = vidIdx.map(i => listRowHTML(tracks[i], i, 'videos', tracks[i].height ? tracks[i].height + 'p' : (tracks[i].ext || '').toUpperCase(), i === cur));
        const aRows = audIdx.map(i => listRowHTML(tracks[i], i, 'audio', audSub(tracks[i]), i === cur));
        setHome(head + tabs + hero +
          '<section class="ph-sec"><div class="ph-sec-head"><h2>Videos</h2><span class="ph-count">' + (rows.length || '') + '</span></div>' +
          (rows.length ? '<div class="ph-list">' + rows.join('') + '</div>' : '<div class="ph-empty">No videos yet. Add files from the Library tab.</div>') + '</section>' +
          '<section class="ph-sec"><div class="ph-sec-head"><h2>Audio</h2><span class="ph-count">' + (aRows.length || '') + '</span></div>' +
          (aRows.length ? '<div class="ph-list">' + aRows.join('') + '</div>' : '<div class="ph-empty">No audio yet. Add files from the Library tab.</div>') + '</section>');
      } else if (ed === 'plus'){
        const chips = vidIdx.length
          ? '<div class="ph-chips"><button type="button" class="ph-chip" data-act="shuffle-all">' + IC_SHUF + 'Shuffle all</button>' +
            (histAll.length ? '<button type="button" class="ph-chip" data-act="resume">' + IC_PLAYSM + 'Resume</button>' : '') + '</div>'
          : '';
        setHome(head + tabs + chips + vSec + aSec + hSec);
      } else if (ed === 'premium'){
        setHome(head + tabs + hero + vSec + aSec + hSec);
      } else if (ed === 'playground'){
        setHome(head + (window.PPPlayground && window.PPPlayground.homeStrip ? window.PPPlayground.homeStrip() : '') + tabs + vSec + aSec + hSec);
      } else {
        setHome(head + tabs + vSec + aSec + hSec);
      }
    }
    if (homeKept) return;   // Home is already showing exactly this
    const pageKey = view + ':' + (openPlId || '') + ':' + (openSec || '');
    homeEl.scrollTop = (lastView === pageKey) ? top : 0;
    lastView = pageKey;
    syncSelUI();
    if (window.__ppSyncTitle) window.__ppSyncTitle();
    if (thumbObserver) homeEl.querySelectorAll('.ph-thumb:not(.has-img)').forEach(el => thumbObserver.observe(el));
    const lazyImgs = homeEl.querySelectorAll('img[data-lazy-art]:not([src])');
    if (lazyImgs.length){
      const byId = new Map(tracks.map(t => [t.dbId, t]));
      lazyImgs.forEach(img => { const box = img.closest('[data-thumb-id]'), t = box && byId.get(box.dataset.thumbId); if (t) window.ppObserveArt(img, t); });
    }
  }
  function scheduleHome(){
    if (homeTimer) return;
    homeTimer = setTimeout(() => { homeTimer = null; renderHome(false); renderStrip(false); if (window.PPWidgets) window.PPWidgets.onData(); }, 250);
  }

  function playFrom(i, queue){
    const A = window.__ppApi; if (!A) return;
    A.play(i, queue);
    if (A.tracks()[i] && A.tracks()[i].kind === 'video') openPlayer();
  }
  homeEl.addEventListener('click', e => {
    const el = e.target.closest('[data-act]'); if (!el) return;
    const A = window.__ppApi; if (!A) return;
    const tracks = A.tracks(), act = el.dataset.act;
    if (act === 'shuffle-all'){
      const q = []; tracks.forEach((t, k) => { if (t.kind === 'video') q.push(k); });
      for (let k = q.length - 1; k > 0; k--){ const r = Math.floor(Math.random() * (k + 1)); [q[k], q[r]] = [q[r], q[k]]; }
      if (q.length) playFrom(q[0], q);
    }
    else if (act === 'resume'){
      // the last thing played, song or video, carried on with the others of its kind
      const byId = new Map(tracks.map((t, k) => [t.dbId, k]));
      const h = playHistory.map(x => byId.get(x.id)).find(k => k != null && !tracks[k].stem);
      if (h != null){ const kind = tracks[h].kind, q = []; tracks.forEach((t, k) => { if (t.kind === kind && !t.stem) q.push(k); }); playFrom(h, q); }
    }
    else if (act === 'sec-open'){ openSec = el.dataset.sec; renderHome(true); }
    else if (act === 'sec-back'){ openSec = null; renderHome(true); }
    else if (act === 'home-tab'){ openSec = el.dataset.tab === 'all' ? null : el.dataset.tab; renderHome(true); }
    else if (act === 'clear-history'){
      playHistory = [];
      try { localStorage.setItem(HKEY, '[]'); } catch(err){ if (typeof ppCaught === "function") ppCaught(err); }
      renderHome(true);
    }
    else if (act === 'play-video'){
      const i = +el.dataset.idx;
      let queue;
      const qEl = el.closest('[data-pw-q]');   // a row from Customize > Layout carries its own queue
      if (qEl) queue = qEl.dataset.pwQ.split(',').filter(Boolean).map(Number);
      else if (el.dataset.src === 'history'){
        const byId = new Map(tracks.map((t, k) => [t.dbId, k]));
        queue = playHistory.map(h => byId.get(h.id)).filter(k => k != null);
      } else if (el.dataset.src === 'audio'){
        queue = []; tracks.forEach((t, k) => { if (t.kind === 'audio' && !t.stem) queue.push(k); });
      } else {
        queue = []; tracks.forEach((t, k) => { if (t.kind === 'video') queue.push(k); });
      }
      playFrom(i, queue);
    }
    else if (act === 'pl-open'){ openPlId = el.dataset.id; renderHome(true); }
    // batch editing: Select, tick playlists, then Edit opens the shared action sheet
    else if (act === 'pl-sel-start'){ plSelIds = new Set(); renderHome(true); }
    else if (act === 'pl-sel-done'){ plSelIds = null; renderHome(true); }
    else if (act === 'pl-pick' && plSelIds){ const id = el.dataset.id; if (plSelIds.has(id)) plSelIds.delete(id); else plSelIds.add(id); renderHome(true); }
    else if (act === 'pl-sel-all' && plSelIds){ const all = [...homeEl.querySelectorAll('[data-act="pl-pick"]')].map(b => b.dataset.id); /* only the playlists shown here */ plSelIds = new Set(plSelIds.size === all.length ? [] : all); renderHome(true); }
    else if (act === 'pl-sel-edit' && plSelIds && plSelIds.size && A.editPlaylists){ A.editPlaylists([...plSelIds], () => { plSelIds = null; renderHome(true); }); }
    else if (act === 'pl-back'){ openPlId = null; renderHome(true); }
    else if (act === 'pl-thumb'){ if (A.pickPlaylistThumb) A.pickPlaylistThumb(el.dataset.id); }
    else if (act === 'pl-thumb-reset'){ if (A.clearPlaylistThumb) A.clearPlaylistThumb(el.dataset.id); }
    else if (/^trk-/.test(act)){ if (A.trackAction) A.trackAction(act, +el.dataset.idx, el, el.dataset.id); }
    else if (act === 'pl-play'){
      const id = el.dataset.id;
      let queue = []; tracks.forEach((t, k) => { if ((t.playlistIds || []).includes(id)) queue.push(k); });
      if (A.orderFor) queue = A.orderFor(queue, id);
      playFrom(+el.dataset.idx, queue);
    }
    else if (act === 'pl-shufplay'){ if (A.playShuffled){ A.playShuffled(el.dataset.id); const i = A.currentIndex(); if (A.tracks()[i] && A.tracks()[i].kind === 'video') openPlayer(); } }
    else if (act === 'pl-shuffle'){ if (A.shufflePlaylist) A.shufflePlaylist(el.dataset.id); renderHome(true); }
    else if (act === 'pl-shufcopy' || act === 'pl-shufall'){
      if (!A.makeShuffledPlaylist) return;
      const pl = A.makeShuffledPlaylist(act === 'pl-shufcopy' ? el.dataset.id : null);
      if (pl){ openPlId = pl.id; renderHome(true); }
    }
  });

  // ----- Selecting (long-press), same state and actions as Library multi-select -----
  const SVG = d => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>';
  const selBar = document.createElement('div');
  selBar.id = 'ph-select-bar';
  selBar.setAttribute('role', 'toolbar');
  selBar.setAttribute('aria-label', 'Beat Bubble');
  selBar.innerHTML =
    '<div class="phs-top">' +
      '<button type="button" class="phs-x" data-act="cancel" aria-label="Cancel selection">' + SVG('<path d="M6 6l12 12M18 6L6 18"/>') + '</button>' +
      '<div class="phs-count"><span id="phs-n">0</span> selected</div>' +
      '<button type="button" class="phs-all" data-act="all" id="phs-all">Select all</button>' +
      '<button type="button" class="phs-play" data-bb="play" aria-label="Play"></button>' +
    '</div>' +
    '<div class="phs-actions">' +
      '<button type="button" class="phs-act" data-act="q-next">' + SVG('<path d="M4 6h10M4 12h10M4 18h6"/><path d="M16 15l5 3-5 3z" fill="currentColor"/>') + 'Play next</button>' +
      '<button type="button" class="phs-act" data-act="q-add">' + SVG('<path d="M4 6h10M4 12h10M4 18h8"/><path d="M18 13v8M14 17h8"/>') + 'Queue</button>' +
      '<button type="button" class="phs-act" data-act="playlist">' + SVG('<path d="M4 6h12M4 12h8M4 18h8M17 14v6M14 17h6"/>') + 'Playlists</button>' +
      '<button type="button" class="phs-act" data-bb="more" aria-expanded="false">' + SVG('<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>') + '<span>More</span></button>' +
      '<button type="button" class="phs-act" data-act="move-pl">' + SVG('<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>') + 'Move to</button>' +
      '<button type="button" class="phs-act" data-act="remove-pl">' + SVG('<path d="M5 12h14"/><circle cx="12" cy="12" r="9"/>') + 'Remove</button>' +
      '<button type="button" class="phs-act" data-act="rename">' + SVG('<path d="M12 20h9M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z"/>') + 'Rename</button>' +
      '<button type="button" class="phs-act" data-act="rename-artist">' + SVG('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0116 0"/>') + 'Artist</button>' +
      '<button type="button" class="phs-act" data-act="look">' + SVG('<path d="M12 3a9 9 0 100 18c1 0 1.5-.7 1.5-1.5 0-.9-.8-1.200-.8-2 0-.8.6-1.5 1.5-1.5H17a4 4 0 004-4c0-5-4-9-9-9z"/><circle cx="7.5" cy="11" r="1"/><circle cx="12" cy="7.5" r="1"/>') + 'Look</button>' +
      '<button type="button" class="phs-act" data-act="convert">' + SVG('<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>') + 'To MP3</button>' +
      '<button type="button" class="phs-act" data-act="cover">' + SVG('<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/>') + 'Cover</button>' +
      '<button type="button" class="phs-act" data-act="top">' + SVG('<path d="M5 4h14M12 20V9M7 13l5-5 5 5"/>') + 'Top</button>' +
      '<button type="button" class="phs-act" data-act="up">' + SVG('<path d="M12 19V5M6 11l6-6 6 6"/>') + 'Up</button>' +
      '<button type="button" class="phs-act" data-act="down">' + SVG('<path d="M12 5v14M6 13l6 6 6-6"/>') + 'Down</button>' +
      '<button type="button" class="phs-act" data-act="bottom">' + SVG('<path d="M5 20h14M12 4v11M7 11l5 5 5-5"/>') + 'Bottom</button>' +
      '<button type="button" class="phs-act danger" data-act="delete">' + SVG('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>') + 'Delete</button>' +
    '</div>';
  document.body.appendChild(selBar);

  function homeScopeIdxs(){
    const seen = new Set(), out = [];
    homeEl.querySelectorAll('.ph-card[data-idx], .ph-trk[data-idx]').forEach(el => {
      const i = +el.dataset.idx; if (!seen.has(i)){ seen.add(i); out.push(i); }
    });
    return out;
  }
  function selContextPl(){ return (view === 'playlists' && openPlId) ? openPlId : null; }
  // The Beat Bubble: while songs are selected (Home, Playlists or Library) the mini-player turns into this.
  // In the Library the hidden #select-bar still decides what is available and does the Library-only actions.
  const LIB_ONLY = ['cover', 'top', 'up', 'down', 'bottom'];
  const libBtn = a => document.querySelector('#select-bar [data-act="' + a + '"]');
  function setMore(open){
    const h0 = selBar.offsetHeight;
    selBar.classList.toggle('more', open);
    const h1 = selBar.offsetHeight;
    if (h0 && h1 && h0 !== h1 && !bbCalm()){
      selBar.style.overflow = 'hidden';
      selBar.animate([{ height:h0 + 'px' }, { height:h1 + 'px' }], { duration:260, easing:BB_OUT }).onfinish = () => { selBar.style.overflow = ''; };
    }
    const m = selBar.querySelector('[data-bb="more"]');
    m.setAttribute('aria-expanded', open ? 'true' : 'false');
    m.querySelector('span').textContent = open ? 'Less' : 'More';
  }
  function syncBubblePlay(){
    const b = selBar.querySelector('.phs-play'), playing = playBtn.getAttribute('aria-label') === 'Pause';
    b.hidden = !body.classList.contains('pl-has-track');
    b.innerHTML = playing ? PAUSE : PLAY;
    b.setAttribute('aria-label', playing ? 'Pause' : 'Play');
  }
  new MutationObserver(syncBubblePlay).observe(playBtn, { attributes: true, attributeFilter: ['aria-label'] });
  function syncSelUI(){
    const A = window.__ppApi, lib = view === 'library';
    const act = !!(A && on && A.sel.active() && (view === 'home' || view === 'playlists' || lib));
    const was = body.classList.contains('ph-selecting');
    const mb0 = !was && act && !bbCalm() ? bbMiniBox() : null, sb0 = was && !act && !bbCalm() ? bbBoxOf(selBar) : null;
    body.classList.toggle('ph-selecting', act);
    if (!act){
      setMore(false);
      const mb1 = sb0 ? bbMiniBox() : null;   // the mini-player is back now that selecting ended
      if (sb0 && mb1){
        // shrink back into the mini-player (kept hidden until it is there)
        selBar.style.display = 'block'; body.classList.add('bb-morph');
        bbFade(selBar, 1, 0, 110);
        bbMorph(selBar, sb0, mb1, 260, BB_IN, () => { selBar.style.display = ''; body.classList.remove('bb-morph'); stopScriptAnims(selBar); });
      }
      homeEl.querySelectorAll('.sel').forEach(el => el.classList.remove('sel')); return;
    }
    const tr = A.tracks();
    let all = true, any = false;
    homeEl.querySelectorAll('.ph-card[data-idx], .ph-trk[data-idx]').forEach(el => {
      const t = tr[+el.dataset.idx], on_ = !!t && A.sel.has(t);
      el.classList.toggle('sel', on_);
      any = true; if (!on_) all = false;
    });
    selBar.querySelector('#phs-n').textContent = A.sel.count();
    selBar.querySelector('#phs-all').textContent = lib ? libBtn('all').textContent : (any && all) ? 'Deselect all' : 'Select all';
    const q = a => selBar.querySelector('[data-act="' + a + '"]');
    const inPl = !!selContextPl();
    q('playlist').hidden = lib ? libBtn('playlist').hidden : !A.playlists().some(p => p.id !== selContextPl());
    q('move-pl').hidden = lib ? libBtn('move-pl').hidden : !inPl;
    q('remove-pl').hidden = lib ? libBtn('remove-pl').hidden : !inPl;
    q('look').hidden = A.sel.count() !== 1 || !window.PPLooks;
    q('convert').hidden = !A.sel.hasVideo();
    LIB_ONLY.forEach(a => { q(a).hidden = !lib || libBtn(a).hidden; });
    syncBubblePlay();
    if (!was && !bbCalm()){
      // grow out of the mini-player
      const sb = bbBoxOf(selBar);
      if (sb && mb0){ bbFade(selBar, 0, 1, 200, 110); bbMorph(selBar, mb0, sb, 380, BB_OUT); }
      else if (sb) selBar.animate([{ opacity:.4, transform:'scale(.94,.5)' }, { opacity:1, transform:'none' }], { duration:380, easing:BB_OUT });
    }
  }
  window.__ppOnSelect = syncSelUI;

  selBar.addEventListener('click', e => {
    const btn = e.target.closest('button'); if (!btn) return;
    const A = window.__ppApi; if (!A) return;
    if (btn.dataset.bb === 'more'){ setMore(!selBar.classList.contains('more')); return; }
    if (btn.dataset.bb === 'play'){ playBtn.click(); return; }
    const act = btn.dataset.act;
    if (act === 'look'){ const t = A.tracks().find(x => A.sel.has(x)); A.sel.exit(); if (t) window.PPLooks.make(t); return; }
    if (view === 'library' && (act === 'all' || LIB_ONLY.includes(act))) libBtn(act).click();
    else if (act === 'all') A.sel.all(homeScopeIdxs());
    else A.sel.act(act, btn);
  });

  // Long-press a card / playlist row to start selecting
  // selSwallow: the click from lifting the finger that started selecting. Only that one click is swallowed and any new
  // press clears it (a 400 ms window used to swallow a quick tap on the second song).
  let selTimer = null, selFired = false, selSwallow = false, selX = 0, selY = 0;
  document.addEventListener('pointerdown', () => { selSwallow = false; }, true);
  const selCancel = () => { if (selTimer){ clearTimeout(selTimer); selTimer = null; } };
  homeEl.addEventListener('pointerdown', e => {
    const A = window.__ppApi; if (!A || A.sel.active()) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const el = e.target.closest('.ph-card[data-idx], .ph-trk[data-idx]'); if (!el) return;
    if (!PPHoldWheel.allowed('select')) return;   // Settings > Hold gestures > Mass select
    selCancel(); selFired = false; selX = e.clientX; selY = e.clientY;
    selTimer = setTimeout(() => {
      selTimer = null;
      const t = A.tracks()[+el.dataset.idx]; if (!t) return;
      selFired = true;
      A.sel.enter(t, selContextPl());
    }, PPTouch.HOLD_MS);
  });
  homeEl.addEventListener('pointermove', e => {
    if (selTimer && PPTouch.moved(selX, selY, e.clientX, e.clientY)) selCancel();
  });
  homeEl.addEventListener('pointerup', () => {
    if (selFired){ selSwallow = true; selFired = false; }
    selCancel();
  });
  homeEl.addEventListener('pointercancel', selCancel);
  homeEl.addEventListener('pointerleave', selCancel);
  homeEl.addEventListener('contextmenu', e => {
    const A = window.__ppApi;
    if ((A && A.sel.active()) || selTimer || selSwallow || selFired) e.preventDefault();   // selTimer: Android's own long-press can come first
  });
  // Runs before the normal click handler: swallow the release click of a long-press,
  // and turn taps into toggles while selecting.
  homeEl.addEventListener('click', e => {
    const A = window.__ppApi; if (!A) return;
    if (selSwallow){ selSwallow = false; e.stopImmediatePropagation(); e.preventDefault(); return; }
    if (!A.sel.active()) return;
    const el = e.target.closest('[data-act]'); if (!el) return;
    const act = el.dataset.act;
    if (act === 'play-video' || act === 'pl-play'){
      e.stopImmediatePropagation();
      const t = A.tracks()[+el.dataset.idx];
      if (t) A.sel.toggle(t);
    } else if (act === 'shuffle-all' || act === 'resume' || /^pl-shuf/.test(act)){
      e.stopImmediatePropagation(); e.preventDefault();   // would start playback and open the player page mid-selection
    } else if (act === 'sec-open' || act === 'sec-back' || act === 'home-tab' || act === 'pl-open' || act === 'pl-back'){
      A.sel.exit();   // leaving the page ends the selection, like switching playlists in Library
    }
  }, true);
  // Backgrounds from the Customize panel: Home shows the App background (the
  // page behind it); Playlists uses the Playlist background, same as Library.
  function syncHomeBg(){
    const A = window.__ppApi; if (!A || !A.applyPlaylistStyle) return;
    if (on && view === 'playlists') A.applyPlaylistStyle(homeEl); else A.clearStyle(homeEl);
  }
  window.__ppOnCustomize = syncHomeBg;
  // Pieces of the Home screen that Customize > Layout (pp-widgets.js) builds its widgets from.
  window.__ppHomeKit = {
    cardHTML, listRowHTML, sectionHTML, thumbHTML, esc, relTime, fmtDur,
    history: () => playHistory, playFrom, openPlayer, closePlayer, playerOpen: () => body.hasAttribute('data-pl-player'), goTab: v => goTab(v), setView: v => setView(v),
    view: () => view, on: () => on, renderHome: (f, keep) => renderHome(f, keep),
    observe: el => { if (thumbObserver) el.querySelectorAll('.ph-thumb:not(.has-img)').forEach(t => thumbObserver.observe(t)); },
    hasTrack: () => body.classList.contains('pl-has-track')
  };
  window.__ppRenderHomeNow = keep => { try { renderHome(true, keep === true); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); } renderStrip(true); };
  window.__ppOnChange = scheduleHome;
  window.__ppOnPlay = t => {
    if (miniDismissed){ miniDismissed = null; syncMini(); }   // playing a track again brings the mini-player back
    if (!t || !t.dbId || t._tut) return;   // the tutorial's demo songs are not history
    playHistory = playHistory.filter(h => h.id !== t.dbId);
    playHistory.unshift({ id:t.dbId, at:Date.now(), kind:t.kind });
    playHistory = playHistory.slice(0, 60);
    try { localStorage.setItem(HKEY, JSON.stringify(playHistory)); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); }
    scheduleHome();
  };


  // ================= Video page: tap to show / hide the controls =================
  const videoEl = document.getElementById('video-el');
  const controlsCol = document.getElementById('controls-col');
  let uiTimer = null;
  const isVideoMode = () => body.classList.contains('pl-video') && body.hasAttribute('data-pl-player');
  const uiShown = () => body.classList.contains('pl-ui-show');
  const videoTools = document.getElementById('video-tools');
  const subtitleLine = document.getElementById('subtitle-text');
  let uiBusy = false;   // a control or the subtitle line is being held / dragged
  // Pin button, 3 states: 0 = normal auto-hide, 1 = pinned open, 2 = pinned hidden. Each tap moves to the next.
  const PIN_KEY = 'ppPlayerControlsMode';
  const pinBtn = document.getElementById('pl-pin-btn');
  let uiMode = 0;
  try { uiMode = parseInt(localStorage.getItem(PIN_KEY), 10) || 0; } catch(e){}
  if (uiMode < 0 || uiMode > 2) uiMode = 0;
  const PIN_LABELS = ['Controls: auto-hide (tap to keep open)', 'Controls: kept open (tap to keep hidden)', 'Controls: kept hidden (tap for auto-hide)'];
  function syncPinBtn(){
    body.classList.toggle('pl-ctl-hide', uiMode === 2);
    if (!pinBtn) return;
    pinBtn.classList.toggle('pinned', uiMode === 1);
    pinBtn.classList.toggle('hidden-mode', uiMode === 2);
    pinBtn.title = PIN_LABELS[uiMode];
    pinBtn.setAttribute('aria-label', PIN_LABELS[uiMode]);
  }
  syncPinBtn();
  // Any open menu counts: dropdowns anywhere (bottom bar, video toolbar, sidebar), the settings
  // menu and every modal. All of them show/hide with display, so a visible box means open.
  const OPEN_MENU_SEL = '[id$="-dropdown"], [id$="-modal-overlay"], #menu-overlay, #ppp-overlay';
  const dropdownOpen = () => Array.from(document.querySelectorAll(OPEN_MENU_SEL))
    .some(d => getComputedStyle(d).display !== 'none' && d.getClientRects().length > 0);
  function armHide(){
    clearTimeout(uiTimer);
    uiTimer = setTimeout(() => {
      if (!isVideoMode() || !uiShown()) return;
      if (uiMode === 1) return;                              // pinned open: controls stay up
      if (uiBusy || dropdownOpen()){ armHide(); return; }   // stay up while a menu is open or in use
      hideUi();
    }, 3000);
  }
  function showUi(){ if (uiMode === 2) return; body.classList.add('pl-ui-show'); armHide(); }   // mode 2: stays hidden
  function hideUi(){ body.classList.remove('pl-ui-show'); clearTimeout(uiTimer); }
  if (pinBtn) pinBtn.addEventListener('click', () => {
    uiMode = (uiMode + 1) % 3;
    try { localStorage.setItem(PIN_KEY, String(uiMode)); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); }
    syncPinBtn();
    if (uiMode === 2) hideUi();
    else showUi();   // mode 1 stays up; mode 0 resumes the normal timer
  });
  function kickVideoLayer(){
    if (!body.classList.contains('pl-video')) return;
    body.classList.add('pl-kick');
    requestAnimationFrame(() => requestAnimationFrame(() => body.classList.remove('pl-kick')));
  }
  // A video in a music layout (Layout studio > Video > Layout): with the player open and any layout but Disc, the video
  // takes the cover's place in that layout (pp-video-layouts.js) instead of the full-screen video page. Disc keeps the
  // full-screen page: it is Disc's look for a video. Closed, the player behaves as before.
  const vlayWanted = () => { const m = body.getAttribute('data-lsa-mode'); return !!m && m !== 'classic' && body.getAttribute('data-lsv-vlay') !== 'full' && body.hasAttribute('data-pl-player'); };
  function syncVideoMode(){
    const shown = on && getComputedStyle(videoWrap).display !== 'none', vl = shown && vlayWanted(), v = shown && !vl;
    body.classList.toggle('pl-vlay', vl);
    body.classList.toggle('pl-video', v);
    if (!v){ hideUi(); }
    else if (body.hasAttribute('data-pl-player')){ showUi(); kickVideoLayer(); }
    resize();
  }
  ['loadeddata', 'playing'].forEach(ev => videoEl.addEventListener(ev, kickVideoLayer));
  const menuOv = document.getElementById('menu-overlay');
  if (menuOv) new MutationObserver(kickVideoLayer).observe(menuOv, { attributes:true, attributeFilter:['style', 'class'] });
  new MutationObserver(syncVideoMode).observe(videoWrap, { attributes:true, attributeFilter:['style'] });
  new MutationObserver(syncVideoMode).observe(body, { attributes:true, attributeFilter:['data-lsa-mode', 'data-lsv-vlay', 'data-pl-player'] });
  window.__ppTap = () => {
    if (!isVideoMode()) return false;
    showUi();            // a tap only shows / keeps the controls; it never hides them
    return true;
  };
  // Publish the controls bar height so bottom subtitles can sit above it.
  if ('ResizeObserver' in window){
    new ResizeObserver(() => {
      document.documentElement.style.setProperty('--pl-ctl-h', Math.ceil(controlsCol.getBoundingClientRect().height) + 'px');
    }).observe(controlsCol);
  }
  // Using any control keeps the bar up a little longer.
  [controlsCol, videoTools].forEach(el => {
    ['pointerdown', 'input', 'keydown'].forEach(ev =>
      el.addEventListener(ev, () => { if (uiShown()) armHide(); }, true));
    el.addEventListener('pointerdown', () => { uiBusy = true; }, true);
  });
  subtitleLine.addEventListener('pointerdown', () => { uiBusy = true; if (uiShown()) armHide(); });
  ['pointerup', 'pointercancel'].forEach(ev =>
    window.addEventListener(ev, () => { if (uiBusy){ uiBusy = false; if (uiShown()) armHide(); } }, true));
  videoEl.addEventListener('play', () => { if (isVideoMode() && uiShown()) armHide(); });
  videoEl.addEventListener('pause', () => { if (isVideoMode()) showUi(); });

  // ================= Gesture map for Media player mode (no one-tap gestures) =================
  const PM_GKEY = 'playerGestureMapPlayerMode';
  const PM_SLOTS = [
    { id:'doubleLeft',   zone:'left',   label:'Double-tap left' },
    { id:'doubleCenter', zone:'center', label:'Double-tap center' },
    { id:'doubleRight',  zone:'right',  label:'Double-tap right' },
    { id:'tripleLeft',   zone:'left',   label:'Triple-tap left' },
    { id:'tripleCenter', zone:'center', label:'Triple-tap center' },
    { id:'tripleRight',  zone:'right',  label:'Triple-tap right' },
    { id:'pinchOut',     zone:'any',    label:'Pinch out (spread)' },
    { id:'pinchIn',      zone:'any',    label:'Pinch in' },
    { id:'twoFingerTap', zone:'any',    label:'Two-finger tap' },
    { id:'twoSwipeUp',   zone:'any',    label:'Two-finger swipe up' },
    { id:'twoSwipeDown', zone:'any',    label:'Two-finger swipe down' },
    { id:'twoSwipeLeft', zone:'any',    label:'Two-finger swipe left' },
    { id:'twoSwipeRight',zone:'any',    label:'Two-finger swipe right' },
    { id:'swipeUp',      zone:'any',    label:'Swipe up' },
    { id:'swipeDown',    zone:'any',    label:'Swipe down' },
    { id:'swipeLeft',    zone:'any',    label:'Swipe left' },
    { id:'swipeRight',   zone:'any',    label:'Swipe right' }
  ];
  const PM_DEFAULTS = {
    doubleLeft:'seekBack10', doubleCenter:'playPause', doubleRight:'seekFwd10',
    tripleLeft:'prev', tripleCenter:'mute', tripleRight:'next',
    pinchOut:'zoomIn', pinchIn:'zoomOut', twoFingerTap:'playPause',
    twoSwipeUp:'speedUp', twoSwipeDown:'speedDown', twoSwipeLeft:'seekBack60', twoSwipeRight:'seekFwd60',
    swipeUp:'volUp', swipeDown:'volDown', swipeLeft:'prev', swipeRight:'next'
  };
  let pmMap = Object.assign({}, PM_DEFAULTS);
  try {
    const saved = JSON.parse(localStorage.getItem(PM_GKEY));
    if (saved && typeof saved === 'object') pmMap = Object.assign({}, PM_DEFAULTS, saved);
  } catch(e){}
  const pmList = document.getElementById('gesture-pm-list');
  const gConfig = document.getElementById('gestures-config');
  function savePmMap(){ try { localStorage.setItem(PM_GKEY, JSON.stringify(pmMap)); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); } }
  function renderPmList(){
    const A = window.__ppApi; if (!A || !A.gestureActions) return;
    const actions = A.gestureActions();
    pmList.innerHTML = '';
    PM_SLOTS.forEach(slot => {
      const row = document.createElement('div');
      row.className = 'gesture-map-row';
      row.innerHTML = '<span class="gesture-map-label">' + slot.label + (slot.zone === 'any' ? '' : '<small>' + slot.zone + ' zone</small>') + '</span>' +
        '<select class="gesture-map-select"></select>';
      const sel = row.querySelector('select');
      Object.keys(actions).forEach(k => {
        const o = document.createElement('option'); o.value = k; o.textContent = actions[k].label; sel.appendChild(o);
      });
      sel.value = pmMap[slot.id] || 'none';
      sel.addEventListener('change', () => { pmMap[slot.id] = sel.value; savePmMap(); });
      pmList.appendChild(row);
    });
  }
  document.querySelectorAll('[data-gm-tab]').forEach(b => b.addEventListener('click', () => {
    gConfig.dataset.gm = b.dataset.gmTab;
    document.querySelectorAll('[data-gm-tab]').forEach(x => x.classList.toggle('toggled', x === b));
  }));
  document.getElementById('gesture-pm-reset').addEventListener('click', () => {
    pmMap = Object.assign({}, PM_DEFAULTS); savePmMap(); renderPmList();
  });
  window.__ppGestureMap = () => on ? pmMap : null;
  renderPmList();

  let saved = true;
  try { const v = localStorage.getItem(KEY); if (v !== null) saved = v === '1'; } catch(e){}
  apply(saved);
})();

// Compact player: the upright video tools row sits just above the controls. The controls' height depends on how many
// buttons the user shows (the button row can wrap onto a second line), so it is measured, not assumed.
(function(){
  const col = document.getElementById('controls-col');
  if (!col || typeof ResizeObserver === 'undefined') return;
  // The size comes with the ResizeObserver's report (which also arrives once right after observe()): reading it from the
  // element instead made the browser lay the page out again, many times while the app started.
  let last = -1;
  new ResizeObserver(es => {
    const e = es[es.length - 1], b = e.borderBoxSize && e.borderBoxSize[0];
    const h = Math.ceil(b ? b.blockSize : e.contentRect.height);
    if (h !== last){ last = h; document.body.style.setProperty('--cv-ctl-h', h + 'px'); }
    // sideways the controls are a column beside the cover in most layouts: widgets then go in it, not above it
    const w = b ? b.inlineSize : e.contentRect.width;
    document.body.classList.toggle('cv-ctl-side', w > 0 && innerWidth > innerHeight && w < innerWidth * .7);
  }).observe(col);
})();

// pp-quickbar-fit: the upright player's tools row shares a line with the volume while it fits. When it does not, it takes
// its own line and its buttons spread edge to edge (CSS: #extra-transport.qb-full). Whether it fits is worked out from the
// buttons' natural width, not from where the row ended up, so spreading it never feeds back into the decision.
(function(){
  const row = document.getElementById('extra-transport'), col = document.getElementById('controls-col');
  if (!row || !col) return;
  const FOOTER_MIN = 120 + 8;   // #controls-footer: flex-basis / min-width 120px, 8px left margin
  let raf = 0;
  function fit(){
    raf = 0;
    const btns = [...row.querySelectorAll('.pill-btn, .view-sel')].filter(b => b.getClientRects().length && getComputedStyle(b).display !== 'none');
    const rowCs = getComputedStyle(row), gap = parseFloat(rowCs.columnGap) || 0;
    const kind = rowCs.getPropertyValue('--qb-kind').trim();   // set by the layouts that place their buttons themselves (13-settings-menu-quick-bar...: qbMeasure)
    const plain = !kind && rowCs.position !== 'fixed' && rowCs.flexDirection !== 'column';
    if (!btns.length || !plain) lines(0);
    // remove() rewrites the class attribute even when qb-full isn't there, which the watcher below sees as a change and
    // runs fit() again on the next frame: on Turntable's fixed strip that looped every frame, and with it every other
    // watcher of the row (the pills' slide-into-place animation measured and moved them sixty times a second)
    if (!btns.length || rowCs.position === 'fixed' || rowCs.flexDirection === 'column'){ if (row.classList.contains('qb-full')) row.classList.remove('qb-full'); return; }   // landscape rail, or nothing to place
    // Each button's full size is its slot (--qb-slot, CSS), not its width right now: on a crowded row the slots shrink,
    // and counting the shrunk widths would make the row look like it fits again and flip back and forth.
    const slot = parseFloat(rowCs.getPropertyValue('--qb-slot')) || 0;
    const need = btns.reduce((w, b) => w + (slot || b.offsetWidth), 0) + gap * (btns.length - 1);
    const colCs = getComputedStyle(col);
    const room = col.clientWidth - (parseFloat(colCs.paddingLeft) || 0) - (parseFloat(colCs.paddingRight) || 0);
    row.classList.toggle('qb-full', need + FOOTER_MIN > room);
    if (!plain) return;
    // More plain icons than one line holds go on to more lines, the same number on each. Sideways the row shares its line
    // with the volume (90px at least, and its margin) while its icons keep a size a thumb can hit.
    const Q = window.__ppQuickBar, n = btns.length, side = LAND.matches; if (!Q || !Q.lines) return;
    if (side && n * 32 + 100 <= room){ lines(0); return; }
    const l = Q.lines(n, side ? room : room - 12, side ? 0 : 2);
    lines(side || l.lines > 1 ? l.per : 0, l.lines);
  }
  const LAND = window.matchMedia('(max-height:480px) and (orientation:landscape)');
  let linesNow = '';
  function lines(per, n){
    const k = per ? per + '/' + n : ''; if (k === linesNow) return; linesNow = k;
    row.classList.toggle('qb-lines', !!per); document.body.classList.toggle('qb-tall', !!per && n > 1);
    if (per) row.style.setProperty('--qb-per', per); else row.style.removeProperty('--qb-per');
  }
  const soon = () => { if (!raf) raf = requestAnimationFrame(fit); };
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(soon).observe(col);
  new MutationObserver(soon).observe(row, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'hidden'] });
  new MutationObserver(soon).observe(document.body, { attributes: true, attributeFilter: ['class', 'data-pl-player'] });
  window.addEventListener('orientationchange', soon);
  soon();
})();
