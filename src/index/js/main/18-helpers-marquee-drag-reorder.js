  // ---------- Helpers ----------
  function fmtTime(s){
    if (!isFinite(s) || s < 0) s = 0;
    const m = Math.floor(s/60);
    const sec = Math.floor(s%60).toString().padStart(2,'0');
    return `${m}:${sec}`;
  }

  function updateSeekFill(){
    const pct = seek.max > 0 ? (seek.value/seek.max)*100 : 0;
    seek.style.setProperty('--seek-pct', pct + '%');
    if (seek.parentNode) seek.parentNode.style.setProperty('--seek-pct', pct + '%');
  }

  // Line icons for the song buttons (Library rows and the Home playlist page)
  const ppSvgI = d => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
  const TRK_IC = {
    conv: ppSvgI('<path d="M4 15v-3a8 8 0 0116 0v3"/><rect x="3" y="14" width="4" height="6" rx="1.5"/><rect x="17" y="14" width="4" height="6" rx="1.5"/>'),
    rev: ppSvgI('<rect x="3" y="6" width="13" height="12" rx="2"/><path d="M16 10l5-3v10l-5-3"/>'),
    pl: ppSvgI('<path d="M4 6h12M4 12h12M4 18h8M18 15v6M15 18h6"/>'),
    thumb: ppSvgI('<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/>'),
    edit: ppSvgI('<path d="M12 20h9M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z"/>'),
    rm: ppSvgI('<path d="M6 6l12 12M18 6L6 18"/>')
  };
  window.__ppTrkIcons = TRK_IC;
  // "Hidden until tapped": the first tap on a row's button area only shows its buttons; tapping elsewhere hides them again.
  document.addEventListener('click', e => {
    if (document.body.getAttribute('data-lsl-acts') !== 'tap') return;
    const box = e.target.closest && e.target.closest('#playlist .track-detailed-actions, .ph-trk-acts');
    document.querySelectorAll('.acts-open').forEach(b => { if (b !== box) b.classList.remove('acts-open'); });
    if (box && !box.classList.contains('acts-open')){ box.classList.add('acts-open'); e.stopPropagation(); e.preventDefault(); }
  }, true);
    // Rebuilding the list empties it for a moment, which can throw the page back to the top. When the same list is
  // redrawn (a song opened, moved, added to a playlist, edited), put every scroller around it back where it was.
  let ppListShown = null;
  function renderPlaylist(){
    const spots = [];
    for (let el = playlistEl; el; el = el.parentElement) if (el.scrollTop > 0) spots.push([el, el.scrollTop]);
    buildPlaylist();
    const br = ppBrowseActive(effectiveView() === STEMS_VIEW);
    const shown = JSON.stringify([effectiveView(), br && br.mode, br && br.key, trackSearchQuery]);
    if (shown === ppListShown) for (const [el, y] of spots) if (el.scrollTop !== y) el.scrollTop = y;
    ppListShown = shown;
  }
  // What the Library shows, worked out in one place for the list itself (buildPlaylist) and for PressPod's Library, so the
  // two are always the same: the view (all, split tracks, a playlist), the opened group, the sort and the search box.
  // key: the group to look in; left out, it is the one opened in the Library, and null is the list of groups itself.
  //   list     the tracks shown. With br set and key null they are what the groups are made of (ppShownGroups)
  //   context  what a tapped track plays on through: the same, before the search box narrowed it down
  var ppListVer = 0;   // goes up whenever the Library is drawn again; var: the list can be drawn before this line is reached
  function ppLibraryNow(key){
    const view = effectiveView(), stems = view === STEMS_VIEW;
    const pl = view !== '__all__' && !stems ? playlists.find(p => p.id === view) : null;
    let list = tracks.map((_, i) => i).filter(i => ppTutKeep(tracks[i]));   // the tutorial can hide the user's own tracks (29c)
    if (stems) list = list.filter(i => tracks[i].stem);
    else if (view !== '__all__') list = orderIndicesForPlaylist(list.filter(i => (tracks[i].playlistIds||[]).includes(view)), pl);
    else list = list.filter(i => !tracks[i].stem);
    // Albums / Artists / Genres / Folders: either the list of groups, or the tracks of the one that was opened.
    const br = ppBrowseActive(stems), own = key === undefined;
    if (own) key = br ? br.key : null;
    if (br && key != null){
      const inGroup = list.filter(i => ppInGroup(tracks[i], br.mode, key));
      if (inGroup.length) list = inGroup; else key = null;
    }
    if (br && key == null) return { stems, pl, br, key, list, context: list, sort: null, searching: false };
    // Title/artist/duration sorts are a view over the saved order, never a
    // rewrite of it, so "Default order" always brings the original back.
    const sort = activeSortMode();
    if (sort){
      const cmp = sortCompareFor(sort);
      list = list.slice().sort((a, b) => cmp(tracks[a], tracks[b]));
    } else if (br && br.mode === 'albums'){
      list = list.map((i, n) => [i, n]).sort((a, b) => ppAlbumOrder(tracks[a[0]], tracks[b[0]]) || (a[1] - b[1])).map(x => x[0]);
    }
    // Snapshot the ordered list before the search box narrows things down
    // further - this is the actual queue a click should start playing
    // through, so a track started mid-search still plays out the whole
    // playlist afterward rather than just the search results.
    const context = list.slice(), searching = trackSearchQuery.length > 0 && (own || key == null);
    if (searching){
      const words = trackSearchQuery.split(/\s+/);
      list = list.filter(i => {
        const t = tracks[i];
        const hay = (t.title + ' ' + t.artist + ' ' + (window.__ppTagText ? window.__ppTagText(t.dbId) : '')).toLowerCase();
        return words.every(w => hay.includes(w));
      });
    }
    if (stems && stemSections){          // keep each song's stems together, groups in order of first appearance
      const order = new Map(); list.forEach(i => { const k = stemKey(tracks[i]); if (!order.has(k)) order.set(k, order.size); });
      list = list.map((i, n) => [i, n]).sort((a, b) => (order.get(stemKey(tracks[a[0]])) - order.get(stemKey(tracks[b[0]]))) || (a[1] - b[1])).map(x => x[0]);
    }
    return { stems, pl, br, key, list, context, sort, searching };
  }
  function buildPlaylist(){
    ppListVer = (ppListVer || 0) + 1;
    if (window.__ppOnChange) window.__ppOnChange();
    if (selectMode){
      for (const st of [...selectedTracks]) if (!tracks.includes(st)) selectedTracks.delete(st);
      if (selectedTracks.size === 0) exitSelectMode();
    }
    playlistEl.innerHTML = '';
    const libCount = tracks.filter(t => !t.stem).length;
    const curView = effectiveView(), stemsView = curView === STEMS_VIEW;
    ppSyncBrowseRow(stemsView);
    if (tracks.length === 0 || (libCount === 0 && curView === '__all__')){
      playlistEl.appendChild(emptyState);
      trackCount.textContent = tracks.length === 0 ? 'No tracks loaded' : 'No tracks loaded · ' + (tracks.length) + ' split';
      return;
    }

    const lib = ppLibraryNow(), br = lib.br, activePl = lib.pl, sortMode = lib.sort, searching = lib.searching;
    const filteringByPlaylist = curView !== '__all__', indices = lib.list, contextIndices = lib.context;
    if (br) br.key = lib.key;   // (null when the opened group is gone: its last track was removed)
    if (br && br.key == null){ selectContextIndices = []; dragScopeIndices = []; markActiveSort(); ppRenderGroups(indices, br.mode); return; }
    markActiveSort();
    selectContextIndices = contextIndices;
    if (br) playlistEl.appendChild(ppGroupHeader(br, contextIndices));

    trackCount.textContent = stemsView
      ? `${indices.length}${searching ? ' of ' + tracks.filter(t => t.stem).length : ''} split track${indices.length!==1?'s':''}`
      : (filteringByPlaylist || searching)
        ? `${indices.length} of ${libCount} track${libCount>1?'s':''}`
        : `${libCount} track${libCount>1?'s':''}`;
    if (br && !searching) trackCount.textContent = `${indices.length} track${indices.length!==1?'s':''}`;
    if (sortMode) trackCount.textContent += ` · sorted by ${sortMode}`;

    if (indices.length === 0){
      const empty = document.createElement('div');
      empty.className = 'playlist-filter-empty';
      empty.textContent = searching
        ? `No tracks match “${trackSearchInput.value.trim()}”.`
        : 'No tracks in this playlist yet. Use the 🗂️ icon on a track to add one.';
      playlistEl.appendChild(empty);
      return;
    }

    // Reordering by drag needs a stable, unambiguous list of positions -
    // that holds for the full library or a single playlist, just not
    // while a text search is narrowing things down.
    let lastStemKey = null, stemSecHidden = false;
    const dragEnabled = !searching && !sortMode && !stemsView && !br;
    dragScopeIndices = indices;
    dragScopePlaylist = filteringByPlaylist ? activePl : null;

    // Each kind of row is written out once per drawing of the list and copied for every track, with its own words put
    // in: parsing the same row (its six icons) again for each track was most of the time a big Library took to build.
    // The copies are exactly what the row's HTML gave before (rowHTML with the track's words filled in).
    const rowTpls = new Map();
    const rowHTML = (t, i, pos, v) => {
      const typeIcon = t.kind === 'video'
        ? '<svg class="track-type-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="15" height="14" rx="2"/><path d="M17 10l5-3v10l-5-3"/></svg>'
        : '<svg class="track-type-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>';
      const dragHandle = dragEnabled ? `<span class="track-drag-handle" title="Drag to reorder">⠿</span>` : '';

      if (detailedPlaylistMode){
        const thumbInner = t._artLazy ? '<img data-lazy-art alt="" decoding="async">'   // cover made when it scrolls near
          : t.artUrl ? `<img src="${v.src}" alt="" loading="lazy" decoding="async">` : typeIcon;
        const removeTitle = filteringByPlaylist && !stemsView ? 'Remove from this playlist' : 'Remove';
        const hasPl = (t.playlistIds||[]).length > 0;
        return `
          ${dragHandle}
          <span class="track-num">${v.num}</span>
          <div class="track-thumb">${thumbInner}</div>
          <div class="track-info">
            <div class="track-title marquee"><span class="marquee-track">${v.title}</span></div>
            <div class="track-artist">${v.artist}</div>
            ${v.meta ? `<div class="track-meta">${v.meta}</div>` : ''}
          </div>
          <div class="track-detailed-actions">
            ${t.kind === 'video' ? `<span class="track-convert-btn" data-idx="${i}" title="Convert to MP3 (audio only)">${TRK_IC.conv}</span>` : ''}
            ${t.convertedFromVideo ? `<span class="track-revert-btn" data-idx="${i}" title="Revert to video">${TRK_IC.rev}</span>` : ''}
            <span class="track-pl-btn${hasPl ? ' has-playlists' : ''}" data-idx="${i}" title="Add to playlist">${TRK_IC.pl}</span>
            <span class="track-thumb-btn" data-idx="${i}" title="Change thumbnail">${TRK_IC.thumb}</span>
            <span class="track-edit-btn" data-idx="${i}" title="Edit title/artist">${TRK_IC.edit}</span>
            <span class="track-remove" data-idx="${i}" title="${removeTitle}">${TRK_IC.rm}</span>
          </div>
        `;
      }
      return `
          ${dragHandle}
          <span class="track-num">${v.num}</span>
          ${typeIcon}
          <div class="track-info">
            <div class="track-title marquee"><span class="marquee-track">${v.title}</span></div>
            <div class="track-artist">${v.artist}</div>
          </div>
          <span class="track-dur">${v.dur}</span>
          <div class="track-detailed-actions">
          ${t.kind === 'video' ? `<span class="track-convert-btn" data-idx="${i}" title="Convert to MP3 (audio only)">${TRK_IC.conv}</span>` : ''}
          ${t.convertedFromVideo ? `<span class="track-revert-btn" data-idx="${i}" title="Revert to video">${TRK_IC.rev}</span>` : ''}
          <span class="track-pl-btn${(t.playlistIds||[]).length ? ' has-playlists' : ''}" data-idx="${i}" title="Add to playlist">${TRK_IC.pl}</span>
          <span class="track-thumb-btn" data-idx="${i}" title="Change thumbnail">${TRK_IC.thumb}</span>
          <span class="track-edit-btn" data-idx="${i}" title="Edit title/artist">${TRK_IC.edit}</span>
          <span class="track-remove" data-idx="${i}" title="Remove">${TRK_IC.rm}</span>
          </div>
        `;
    };
    const buildRow = (i, pos) => {
      const t = tracks[i];
      const metaLine = detailedPlaylistMode ? buildTrackMetaLine(t) : '';
      // what makes rows differ in shape; everything else is the track's own words, put in below
      const key = t.kind + '|' + (t._artLazy ? 'l' : t.artUrl ? 'a' : 'n') + '|' + !!metaLine + '|' + !!t.convertedFromVideo + '|' + ((t.playlistIds||[]).length > 0);
      let tpl = rowTpls.get(key);
      if (!tpl){
        tpl = document.createElement('div');
        tpl.innerHTML = rowHTML(t, 0, 0, { num: '0', title: 'x', artist: 'x', meta: metaLine ? 'x' : '', dur: 'x', src: '' });
        tpl.ppFill = { num: tpl.querySelector('.track-num'), title: tpl.querySelector('.marquee-track'), artist: tpl.querySelector('.track-artist'),
          meta: tpl.querySelector('.track-meta'), dur: tpl.querySelector('.track-dur'), img: tpl.querySelector('.track-thumb img[src]'), idx: [...tpl.querySelectorAll('[data-idx]')] };
        // where each of those sits in the row, so the copy's own can be found without searching
        const path = el => { const p = []; for (let n = el; n && n !== tpl; n = n.parentNode) p.unshift([...n.parentNode.childNodes].indexOf(n)); return p; };
        tpl.ppPaths = {}; for (const k in tpl.ppFill){ const v = tpl.ppFill[k]; tpl.ppPaths[k] = Array.isArray(v) ? v.map(path) : v ? path(v) : null; }
        rowTpls.set(key, tpl);
      }
      const row = tpl.cloneNode(true);
      const at = p => { let n = row; for (const k of p) n = n.childNodes[k]; return n; }, P = tpl.ppPaths;
      row.className = 'track' + (i === currentIndex ? ' active' : '') + (detailedPlaylistMode ? ' detailed' : '');
      row.dataset.dragIdx = i;
      if (selectedTracks.has(t)) row.classList.add('selected');
      at(P.num).textContent = String(pos + 1);
      at(P.title).textContent = t.title;
      at(P.artist).textContent = t.artist;
      if (P.meta) at(P.meta).textContent = metaLine;
      if (P.dur) at(P.dur).textContent = t.duration ? fmtTime(t.duration) : '';
      if (P.img) at(P.img).setAttribute('src', t.artUrl);
      P.idx.forEach(p => at(p).setAttribute('data-idx', i));
      if (detailedPlaylistMode && t._artLazy) ppObserveArt(row.querySelector('img[data-lazy-art]'), t);

      if (window.PPRows) window.PPRows.dress(row, t, i);   // Customize > Song rows
      const selCheck = document.createElement('span');
      selCheck.className = 'track-sel-check';
      row.insertBefore(selCheck, row.firstChild);

      row.addEventListener('click', (e) => {
        if (selectTakeReleaseClick()) return;
        if (selectMode){ toggleSelected(t, row); return; }
        if (e.target.classList.contains('track-remove')
          || e.target.classList.contains('track-pl-btn')
          || e.target.classList.contains('track-edit-btn')
          || e.target.classList.contains('track-thumb-btn')
          || e.target.classList.contains('track-convert-btn')
          || e.target.classList.contains('track-revert-btn')
          || e.target.classList.contains('track-drag-handle')) return;
        playQueue = contextIndices;
        shuffleOrder = []; // rebuilt lazily against the new queue on next shuffle-advance
        loadTrack(i, true);
      });
      const convertBtn = row.querySelector('.track-convert-btn');
      if (convertBtn){
        convertBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          convertToMp3(i);
        });
      }
      const revertBtn = row.querySelector('.track-revert-btn');
      if (revertBtn){
        revertBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          revertToVideo(i);
        });
      }
      row.querySelector('.track-remove').addEventListener('click', (e) => {
        e.stopPropagation();
        if (filteringByPlaylist && !stemsView) removeTrackFromPlaylist(i, activePlaylistView);   // the Split tracks view is not a playlist: X deletes the track
        else removeTrack(i);
      });
      const plBtn = row.querySelector('.track-pl-btn');
      if (plBtn){
        plBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          openTrackPlPopover(plBtn, i);
        });
      }
      const editBtn = row.querySelector('.track-edit-btn');
      if (editBtn){
        editBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          openTrackEditPopover(editBtn, i);
        });
      }
      const thumbBtn = row.querySelector('.track-thumb-btn');
      if (thumbBtn){
        thumbBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          openThumbnailModal(i);
        });
      }
      attachDragHandlers(row, i);
      attachSelectHandlers(row, t);
      if (stemsView && stemSections){
        const k = stemKey(t);
        if (k !== lastStemKey){
          lastStemKey = k;
          const n = indices.filter(j => stemKey(tracks[j]) === k).length;
          stemSecHidden = stemCollapsed.has(k);
          const head = document.createElement('div');
          head.className = 'stem-section-head';
          head.innerHTML = `<span class="stem-section-caret">${stemSecHidden ? '\u25b8' : '\u25be'}</span><span class="stem-section-name">${escapeHtml(t.stemSrc || 'Other splits')}</span><span class="stem-section-count">${n}</span>`;
          head.addEventListener('click', () => { if (stemCollapsed.has(k)) stemCollapsed.delete(k); else stemCollapsed.add(k); renderPlaylist(); });
          playlistEl.appendChild(head);
        }
        if (stemSecHidden) return;
      }
      playlistEl.appendChild(row);
    };
    ppBuildRows(indices, buildRow);
    updateSelectBar();
    // Measure after layout so scrollWidth is accurate.
    // One pass at most is ever waiting. Frames do not run while the app is in the background, and the list is rebuilt
    // on every track change there, so these passes used to pile up (one per rebuild) and all ran at once on coming
    // back: the app looked frozen for a while after music had played with the screen off.
    if (!marqueePassQueued){
      marqueePassQueued = true;
      requestAnimationFrame(() => { marqueePassQueued = false; setupMarquees(playlistEl.querySelectorAll('.marquee')); });
    }
  }
  var marqueePassQueued = false;   // var: the list can be drawn before this line is reached
  // Building the Library's rows. While the Library is on screen they are all built at once, as always (building them in
  // steps there would make the list jump under the finger). While it is hidden (Home, the player, a page) they are built
  // in small steps with a pause between, so taps and the screen that IS showing are not held up: building 3000 rows in
  // one go blocked the app for a long while at every start and at every track change. Opening the Library while steps
  // are still waiting builds the rest straight away. A newer drawing of the list stops an older one's steps.
  var ppRowsGen = 0, ppRowsRest = null;   // var: the list can be drawn before this line is reached
  function ppBuildRows(list, build){
    const gen = ppRowsGen = (ppRowsGen || 0) + 1, STEP = 150;   // || 0: may run before the var line above has
    ppRowsRest = null;
    // While the loading screen is up (window.__ppLoading, from loader-finish.js; not yet set while the page itself is
    // still loading) and the Library is not the page it opens on, only the first rows are built: the rest wait until
    // the loading screen has gone, then come in steps. Building them all under it (3000 rows and more) held the
    // loading screen for 7 seconds and more, and every other start-up job was slowed by the huge list while it did.
    const shown = document.readyState !== 'loading' && (!playlistEl.checkVisibility || playlistEl.checkVisibility({ visibilityProperty: true }));
    if (shown || list.length <= STEP){ list.forEach(build); return; }
    let at = 0;
    const step = (all) => {
      if (gen !== ppRowsGen) return;
      const end = all ? list.length : Math.min(list.length, at + STEP);
      for (; at < end; at++) build(list[at], at);
      if (at < list.length){
        ppRowsRest = () => step(true);
        if (window.__ppLoading !== false) ppAfterLoader(() => step(false));
        else setTimeout(step, 0);
      }
      else {
        ppRowsRest = null;
        if (!marqueePassQueued){ marqueePassQueued = true; requestAnimationFrame(() => { marqueePassQueued = false; setupMarquees(playlistEl.querySelectorAll('.marquee')); }); }
      }
    };
    step(false);
    ppWatchRowsShown();
  }
  // Runs fn once the loading screen has gone (loader-finish.js sends pp-loader-done).
  function ppAfterLoader(fn){
    if (window.__ppLoading === false) return setTimeout(fn, 0);
    window.addEventListener('pp-loader-done', () => setTimeout(fn, 0), { once: true });
  }
  var ppRowsWatch = null;
  function ppWatchRowsShown(){
    if (ppRowsWatch) return;
    // The Library comes into view through the view / page / player attributes on <body>.
    ppRowsWatch = new MutationObserver(() => {
      if (!ppRowsRest) return;
      if (!playlistEl.checkVisibility || playlistEl.checkVisibility({ visibilityProperty: true })) ppRowsRest();
    });
    ppRowsWatch.observe(document.body, { attributes: true, attributeFilter: ['class', 'data-pl-view', 'data-pw-page', 'data-pl-player'] });
    // The app opened straight onto the Library: finish it as soon as the page is ready.
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => {
      if (ppRowsRest && (!playlistEl.checkVisibility || playlistEl.checkVisibility({ visibilityProperty: true }))) ppRowsRest();
    }, { once: true });
  }
  // Only rows that are (nearly) on screen are measured, when they get there: measuring a whole big library at once
  // laid out every row of it, which took seconds on a phone at every start. Within a batch every row is measured
  // first and only then changed: measuring and changing row by row made the page lay itself out again for each row.
  var marqueeObserver = null, marqueeWaiting = new Set();
  function setupMarquees(list){
    if (!('IntersectionObserver' in window)){ measureMarquees(Array.from(list)); return; }
    if (!marqueeObserver) marqueeObserver = new IntersectionObserver(entries => {
      const seen = entries.filter(e => e.isIntersecting).map(e => e.target);
      seen.forEach(c => { marqueeObserver.unobserve(c); marqueeWaiting.delete(c); });
      if (seen.length) measureMarquees(seen);
    }, { rootMargin: '300px 0px' });
    // Rows of an earlier drawing of the list that never came on screen: stop watching them.
    marqueeWaiting.forEach(c => { if (!c.isConnected){ marqueeObserver.unobserve(c); marqueeWaiting.delete(c); } });
    list.forEach(c => { marqueeWaiting.add(c); marqueeObserver.observe(c); });
  }
  function measureMarquees(list){
    const jobs = [];
    list.forEach(c => { const tr = c.querySelector('.marquee-track'); if (tr) jobs.push([c, tr.scrollWidth - c.clientWidth]); });
    jobs.forEach(j => applyMarquee(j[0], j[1]));
  }

  // ---------- Shared marquee helper ----------
  // Applies a slow back-and-forth scroll to any .marquee > .marquee-track
  // whose content overflows its container. No-ops (and cleans up) otherwise.
  function setupMarquee(container){
    const track = container.querySelector('.marquee-track');
    if (!track) return;
    applyMarquee(container, track.scrollWidth - container.clientWidth);
  }
  // Rests on the start (1.2 s), slides to the end at an even ~70 px/s, rests there (1 s), fades out, comes back at
  // the start and fades in. (It was 26 px/s with 2 s and 1.5 s rests: a long title took far too long to read.)
  // A tap on the player's title or artist shows both in full at once (below).
  // Each part of that is its own short animation, with a plain timer for the rests, and only for titles that can be
  // seen: one endless animation kept the whole app drawing 60 to 120 frames a second, during the rests, behind the
  // player, and even for rows that had long left the page.
  const marqueeCalm = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  const MQ_FADE = 260;
  var mqAll = new Set(), mqSeen = null;                   // var: the list can be drawn before this line is reached
  function mqShown(m){                                    // on screen, and not behind the player page or in a hidden box
    if (!m.near || document.hidden || ppPodOn() || !m.box.isConnected) return false;
    if (document.body.hasAttribute('data-pl-player') && document.body.classList.contains('player-layout') && m.box.closest('#sidebar, #pl-home, #pl-mini')) return false;
    return m.box.checkVisibility ? m.box.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) : true;
  }
  function mqAnim(m, kf, ms, next){
    const old = m.an, a = m.an = m.tr.animate(kf, { duration: ms, fill: 'both' });
    if (old) old.cancel();
    a.onfinish = () => { if (m.an === a) mqPart(m, next); };
  }
  function mqWait(m, ms, next){ clearTimeout(m.t); m.t = setTimeout(() => { m.t = 0; mqPart(m, next); }, ms); }
  function mqPart(m, part){
    m.part = part;
    if (!m.go) return;
    const at0 = 'translateX(0)', end = 'translateX(-' + m.dist + 'px)';
    try {
      if (part === 0){ if (m.an){ m.an.cancel(); m.an = null; } mqWait(m, 1200, 1); }
      else if (part === 1) mqAnim(m, [{ transform: at0, easing: 'cubic-bezier(.45,0,.55,1)' }, { transform: end }], Math.max(900, m.dist / 70 * 1000), 2);
      else if (part === 2) mqWait(m, 1000, 3);
      else if (part === 3) mqAnim(m, [{ transform: end, opacity: 1 }, { transform: end, opacity: 0 }], MQ_FADE, 4);
      else mqAnim(m, [{ transform: at0, opacity: 0 }, { transform: at0, opacity: 1 }], MQ_FADE, 0);
    } catch(e){ mqStop(m); }
  }
  function mqSync(m){
    if (!m.box.isConnected && m.wasIn){ mqStop(m); return; }   // its row left the page
    if (m.box.isConnected) m.wasIn = true;
    const go = mqShown(m);
    if (go === m.go) return;
    m.go = go;
    if (!go){ clearTimeout(m.t); m.t = 0; if (m.an && m.an.playState === 'running') m.an.pause(); }
    else if (m.an && m.an.playState === 'paused') m.an.play();
    else mqPart(m, m.part);
  }
  function mqStop(m){
    clearTimeout(m.t); m.go = false; mqAll.delete(m); if (mqSeen) mqSeen.unobserve(m.box);
    if (m.an){ m.an.cancel(); m.an = null; }
    if (m.tr.__mq === m) m.tr.__mq = null;
  }
  let mqDue = 0;
  function mqSyncAll(){ if (!mqDue) mqDue = setTimeout(() => { mqDue = 0; mqAll.forEach(mqSync); }, 60); }
  function mqStart(box, tr, dist, key){
    if (!mqSeen && 'IntersectionObserver' in window){
      mqSeen = new IntersectionObserver(es => es.forEach(e => { const m = e.target.__mqOf; if (m){ m.near = e.isIntersecting; mqSync(m); } }));
      document.addEventListener('visibilitychange', mqSyncAll); window.addEventListener('pppodcover', mqSyncAll);
      new MutationObserver(mqSyncAll).observe(document.body, { attributes: true, attributeFilter: ['class', 'data-pl-player', 'data-pl-view'] });
      setInterval(() => { if (!document.hidden && mqAll.size) mqAll.forEach(mqSync); }, 2000);   // boxes shown or hidden in other ways
    }
    const m = { box, tr, dist, key, part: 0, go: false, near: !mqSeen, an: null, t: 0, wasIn: false };
    tr.__mq = box.__mqOf = m; mqAll.add(m);
    if (mqSeen) mqSeen.observe(box); else mqSync(m);
  }
  function applyMarquee(container, overflow){
    const track = container.querySelector('.marquee-track');
    if (overflow > 2 && track && !(marqueeCalm && marqueeCalm.matches)){
      const distance = Math.round(overflow + 4), key = distance + '|' + track.textContent;
      container.classList.add('marquee-active');
      if (track.__mq && track.__mq.key === key) return;   // same title: keep its place
      if (container.__mqOf) mqStop(container.__mqOf);
      mqStart(container, track, distance, key);
    } else {
      container.classList.remove('marquee-active');
      if (container.__mqOf) mqStop(container.__mqOf);
      container.__mqOf = null;
    }
  }

  window.setupMarquee = setupMarquee;   // Layout studio re-measures after a text size change

  // The player's artist line scrolls like the title when it is too long for its place. Everything that sets the
  // artist writes plain text into it, so the text is put back into a scrolling track each time it changes.
  (function(){
    const a = document.getElementById('np-artist'); if (!a) return;
    a.classList.add('marquee');
    let due = 0;
    const wrap = () => {
      const tr = a.firstChild;
      if (!(a.childNodes.length === 1 && tr.nodeType === 1 && tr.classList.contains('marquee-track'))){
        const txt = a.textContent; a.innerHTML = '<span class="marquee-track">' + escapeHtml(txt) + '</span>';
      }
      cancelAnimationFrame(due); due = requestAnimationFrame(() => setupMarquee(a));
    };
    new MutationObserver(wrap).observe(a, { childList: true, characterData: true, subtree: true });
    wrap();
    // the player opening, turning sideways or changing layout changes the room the title and artist have
    let rs = 0;
    const again = () => { clearTimeout(rs); rs = setTimeout(() => { ['np-title', 'np-artist'].forEach(id => { const x = document.getElementById(id); if (x) setupMarquee(x); }); }, 150); };
    window.addEventListener('resize', again);
    new MutationObserver(again).observe(document.body, { attributes: true, attributeFilter: ['data-pl-player', 'data-lsa-mode', 'data-lsa-title', 'class'] });
  })();

  // A tap on the player's title or artist (the words themselves, in every layout, music or video): the whole title and
  // artist in a card under them, without waiting for the scroll. A very long title wraps; past about half the screen
  // the card scrolls on its own. A tap outside it, Back, or a few seconds closes it; touching the card keeps it open.
  // Not while a layout is being edited (taps pick parts there).
  (function(){
    const card = document.createElement('div'); card.id = 'np-full'; card.hidden = true; card.setAttribute('role', 'status');
    document.body.appendChild(card);
    let timer = 0;
    const hide = () => { clearTimeout(timer); card.hidden = true; card.classList.remove('on'); };
    card.addEventListener('pointerdown', () => clearTimeout(timer));   // reading or scrolling it: it stays until a tap outside
    document.addEventListener('click', e => {
      const t = e.target;
      if (!card.hidden && card.contains(t)){ e.stopPropagation(); return; }
      if (!card.hidden && !(t.closest && t.closest('#np-title, #np-artist'))){ hide(); return; }
      const hit = t.closest && t.closest('#np-title, #np-artist'); if (!hit) return;
      const b = document.body;
      if (b.classList.contains('ls-open') || b.classList.contains('pw-editing') || !b.hasAttribute('data-pl-player')) return;
      if (!card.hidden){ hide(); return; }
      const title = (document.getElementById('np-title').textContent || '').trim(), artist = (document.getElementById('np-artist').textContent || '').trim();
      if (!title || title === 'No track selected') return;
      card.innerHTML = '<b>' + escapeHtml(title) + '</b>' + (artist && artist !== '-' ? '<span>' + escapeHtml(artist) + '</span>' : '');
      card.hidden = false; card.scrollTop = 0;
      const r = document.getElementById('np-title').getBoundingClientRect(), ra = document.getElementById('np-artist').getBoundingClientRect();
      const bottom = Math.max(r.bottom, ra.height ? ra.bottom : 0), top = r.top, vh = window.innerHeight;
      const h = card.offsetHeight;
      const y = Math.min(bottom + 8 + h < vh - 8 ? bottom + 8 : Math.max(8, top - 8 - h), Math.max(8, vh - h - 8));
      card.style.top = Math.round(y) + 'px';
      requestAnimationFrame(() => card.classList.add('on'));
      clearTimeout(timer); timer = setTimeout(hide, Math.min(15000, 3500 + (title.length + artist.length) * 45));
    }, true);
    window.addEventListener('resize', hide);
    // the phone's Back arrives as Escape: it closes the card first, before the player
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !card.hidden){ hide(); e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  })();

  function escapeHtml(s){
    const d = document.createElement('div');
    d.textContent = s;
    return d.innerHTML;
  }

  // ---------- Drag-to-reorder ----------
  // Pointer Events (not native HTML5 drag-and-drop) so this works with
  // touch as well as mouse - plain HTML5 DnD largely doesn't fire from
  // touch input on mobile browsers, and this player is used on mobile.
  let dragFromIndex = null;
  let dragActive = false;
  let dragoverRow = null;
  let dragInsertAfter = false;
  let dragScopeIndices = [];   // absolute track indices, in the order currently displayed
  let dragScopePlaylist = null; // the playlist object being viewed, or null for "All tracks"

  // Auto-scroll while dragging near the top/bottom edge of the list.
  // Speed ramps up the longer the finger/pointer is held over the edge,
  // reaching full speed after AUTOSCROLL_RAMP_MS.
  const dragScrollContainer = document.getElementById('sidebar-pane-playlist');
  const AUTOSCROLL_EDGE = 10;
  const AUTOSCROLL_MIN_SPEED = 1.5;
  const AUTOSCROLL_MAX_SPEED = 9;
  const AUTOSCROLL_RAMP_MS = 3000;
  let dragClientX = 0;
  let dragClientY = 0;
  let autoScrollDirection = 0;
  let autoScrollHeldSince = null;
  let autoScrollRAF = null;

  // In the normal layout the playlist pane scrolls. In the media player layout the
  // pane is overflow:visible and the whole #sidebar scrolls instead, with a docked
  // tab bar / mini-player covering its bottom, so that is the container (and the
  // visible area) the edge check has to use.
  const sidebarScrollEl = document.getElementById('sidebar');
  function getDragScroller(){
    return document.body.classList.contains('player-layout') ? sidebarScrollEl : dragScrollContainer;
  }
  function getAutoScrollZone(){
    const scroller = getDragScroller();
    const rect = scroller.getBoundingClientRect();
    if (!document.body.classList.contains('player-layout')){
      return { scroller, top: rect.top + AUTOSCROLL_EDGE, bottom: rect.bottom - AUTOSCROLL_EDGE };
    }
    const EDGE = 64; // wider zone: a thumb covers the 10px strip used on desktop
    let bottomLimit = rect.bottom;
    const mini = document.getElementById('pl-mini');
    if (mini && mini.getClientRects().length){
      bottomLimit = Math.min(bottomLimit, mini.getBoundingClientRect().top);
    }
    return { scroller, top: rect.top + EDGE, bottom: bottomLimit - EDGE };
  }

  function clearDragIndicators(){
    playlistEl.querySelectorAll('.drag-target-before, .drag-target-after').forEach(el => {
      el.classList.remove('drag-target-before', 'drag-target-after');
    });
  }

  function updateDragTarget(clientX, clientY, draggedRow){
    if (dragSlide){ moveSlide(draggedRow, clientY); return; }
    const target = document.elementFromPoint(clientX, clientY);
    const targetRow = target ? target.closest('.track') : null;
    clearDragIndicators();
    if (targetRow && targetRow !== draggedRow && playlistEl.contains(targetRow)){
      const rect = targetRow.getBoundingClientRect();
      const before = clientY < rect.top + rect.height / 2;
      targetRow.classList.add(before ? 'drag-target-before' : 'drag-target-after');
      dragoverRow = targetRow;
      dragInsertAfter = !before;
    } else {
      dragoverRow = null;
    }
  }

  function autoScrollStep(draggedRow){
    if (!dragActive){ autoScrollRAF = null; autoScrollHeldSince = null; autoScrollDirection = 0; return; }
    const zone = getAutoScrollZone();
    const scroller = zone.scroller;
    if (dragClientY < zone.top) autoScrollDirection = -1;
    else if (dragClientY > zone.bottom) autoScrollDirection = 1;
    else autoScrollDirection = 0;

    if (autoScrollDirection !== 0){
      if (autoScrollHeldSince == null) autoScrollHeldSince = performance.now();
      const heldMs = performance.now() - autoScrollHeldSince;
      const ramp = Math.pow(Math.min(1, heldMs / AUTOSCROLL_RAMP_MS), 2);
      const speed = AUTOSCROLL_MIN_SPEED + (AUTOSCROLL_MAX_SPEED - AUTOSCROLL_MIN_SPEED) * ramp;
      const before = scroller.scrollTop;
      scroller.scrollTop += speed * autoScrollDirection;
      // Content shifted under a possibly-stationary pointer, so recheck the drop target.
      if (scroller.scrollTop !== before){
        updateDragTarget(dragClientX, dragClientY, draggedRow);
      }
    } else {
      autoScrollHeldSince = null;
    }
    autoScrollRAF = requestAnimationFrame(() => autoScrollStep(draggedRow));
  }

  // Smooth reordering for one-column lists: the held row rides under the finger and the others slide out of its way.
  // Grids keep the plain drop markers.
  let dragSlide = null, dragSettling = false;
  function startSlide(row, y){
    const rows = [...playlistEl.querySelectorAll('.track')];
    const boxes = rows.map(r => r.getBoundingClientRect());
    const from = rows.indexOf(row);
    if (from < 0 || boxes.some(b => Math.abs(b.left - boxes[0].left) > 4)) return null;
    const step = rows.length < 2 ? 0 : from < rows.length - 1 ? boxes[from + 1].top - boxes[from].top : boxes[from].top - boxes[from - 1].top;
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    rows.forEach(r => { if (r !== row) r.style.transition = calm ? 'none' : 'transform .18s cubic-bezier(.2,.8,.2,1)'; });
    row.style.transition = 'none';
    const scroller = getDragScroller();
    return { rows, boxes, from, to: from, step, y, scroller, top: scroller.scrollTop, calm };
  }
  function moveSlide(row, clientY){
    const g = dragSlide, dy = clientY - g.y + g.scroller.scrollTop - g.top;
    row.style.transform = 'translateY(' + dy + 'px) scale(1.02)';
    const own = g.boxes[g.from], mid = own.top + own.height / 2 + dy;
    let to = 0;
    g.boxes.forEach((b, k) => { if (k !== g.from && b.top + b.height / 2 < mid) to++; });
    g.to = to;
    g.rows.forEach((r, k) => {
      if (r === row) return;
      const shift = (k > g.from && k <= to) ? -g.step : (k < g.from && k >= to) ? g.step : 0;
      r.style.transform = shift ? 'translateY(' + shift + 'px)' : '';
    });
    dragoverRow = to === g.from ? null : g.rows[to];
    dragInsertAfter = to > g.from;
  }
  function endSlide(row, done){
    const g = dragSlide; dragSlide = null;
    const rest = g.to === g.from ? 0 : g.boxes[g.to].top - g.boxes[g.from].top + (g.to > g.from ? g.boxes[g.to].height - g.boxes[g.from].height : 0);
    dragSettling = true;
    row.style.transition = g.calm ? 'none' : 'transform .16s ease-out';
    row.style.transform = 'translateY(' + rest + 'px)';
    setTimeout(() => {
      g.rows.forEach(r => { r.style.transition = ''; r.style.transform = ''; });
      row.classList.remove('dragging-row');
      dragSettling = false;
      done();
    }, g.calm ? 0 : 170);
  }

  function attachDragHandlers(row, i){
    const handle = row.querySelector('.track-drag-handle');
    if (!handle) return; // dragging disabled for this render (filtered/searching)

    handle.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (dragSettling) return;
      dragSlide = startSlide(row, e.clientY);
      dragFromIndex = i;
      dragActive = true;
      dragoverRow = null;
      dragClientX = e.clientX;
      dragClientY = e.clientY;
      autoScrollDirection = 0;
      autoScrollHeldSince = null;
      row.classList.add('dragging-row');
      document.body.classList.add('track-drag-active');
      try { handle.setPointerCapture(e.pointerId); } catch(err){ /* ignore */ }
      if (autoScrollRAF == null) autoScrollRAF = requestAnimationFrame(() => autoScrollStep(row));
    });

    handle.addEventListener('pointermove', (e) => {
      if (!dragActive) return;
      dragClientX = e.clientX;
      dragClientY = e.clientY;
      updateDragTarget(e.clientX, e.clientY, row);
    });

    function finishDrag(e){
      if (!dragActive) return;
      dragActive = false;
      if (autoScrollRAF != null){ cancelAnimationFrame(autoScrollRAF); autoScrollRAF = null; }
      autoScrollDirection = 0;
      autoScrollHeldSince = null;
      if (!dragSlide) row.classList.remove('dragging-row');
      document.body.classList.remove('track-drag-active');
      clearDragIndicators();
      try { handle.releasePointerCapture(e.pointerId); } catch(err){ /* ignore */ }
      const from = dragFromIndex, over = dragoverRow, after = dragInsertAfter, pl = dragScopePlaylist;
      const drop = () => {
        if (!over) return;
        const targetIdx = parseInt(over.dataset.dragIdx, 10);
        if (pl) reorderWithinPlaylist(from, targetIdx, after, pl);
        else reorderTrack(from, targetIdx, after);
      };
      if (dragSlide) endSlide(row, drop); else drop();
      dragFromIndex = null;
      dragoverRow = null;
    }
    handle.addEventListener('pointerup', finishDrag);
    handle.addEventListener('pointercancel', finishDrag);
  }

  function reorderTrack(fromIdx, targetIdx, after){
    if (fromIdx === targetIdx) return;
    const currentTrack = currentIndex !== -1 ? tracks[currentIndex] : null;
    const queuedTracks = playQueue.map(i => tracks[i]);
    const shuffledTracks = shuffleOrder.map(i => tracks[i]);
    const [moved] = tracks.splice(fromIdx, 1);
    let insertAt = targetIdx;
    if (fromIdx < targetIdx) insertAt -= 1; // account for the removed slot shifting later indices down
    if (after) insertAt += 1;
    insertAt = Math.max(0, Math.min(tracks.length, insertAt));
    tracks.splice(insertAt, 0, moved);
    if (currentTrack) currentIndex = tracks.indexOf(currentTrack);
    { const sameCtx = queueCtxArr === playQueue;   // same queue, re-pointed: not a new context for the queue board
      playQueue = queuedTracks.map(t => tracks.indexOf(t)).filter(i => i !== -1);
      if (sameCtx) queueCtxArr = playQueue; }
    shuffleOrder = shuffledTracks.map(t => tracks.indexOf(t)).filter(i => i !== -1);
    saveLibraryMeta();
    renderPlaylist();
  }

  // Reordering inside a single custom playlist doesn't touch the global
  // library order - it just records a per-playlist manual order (by
  // track dbId, since library order can change independently).
  function reorderWithinPlaylist(fromAbsIdx, targetAbsIdx, after, pl){
    if (fromAbsIdx === targetAbsIdx) return;
    const orderIds = dragScopeIndices.map(i => tracks[i].dbId);
    const fromDbId = tracks[fromAbsIdx].dbId;
    const targetDbId = tracks[targetAbsIdx].dbId;
    const fromPos = orderIds.indexOf(fromDbId);
    if (fromPos === -1) return;
    orderIds.splice(fromPos, 1);
    let targetPos = orderIds.indexOf(targetDbId);
    if (targetPos === -1) return;
    if (after) targetPos += 1;
    orderIds.splice(targetPos, 0, fromDbId);
    pl.order = orderIds;
    savePlaylists();
    renderPlaylist();
  }

