  // ---------- Clip file naming ----------
  const cutterNameStyle = document.getElementById('cutter-name-style');
  const cutterNameInput = document.getElementById('cutter-name-input');
  const cutterNamePreview = document.getElementById('cutter-name-preview');
  const CUTTER_NAME_KEY = 'playerCutterNameStyle';
  try {
    const v = localStorage.getItem(CUTTER_NAME_KEY);
    if (v && [...cutterNameStyle.options].some(o => o.value === v)) cutterNameStyle.value = v;
  } catch (e){}
  function cutterTimeTag(sec){
    sec = Math.max(0, Math.round(sec));
    return Math.floor(sec / 60) + 'm' + String(sec % 60).padStart(2, '0') + 's';
  }
  // The name (without extension) the clip will be saved under.
  function cutterFileBase(track, start, end){
    const title = track.title || 'clip';
    const hasArtist = track.artist && track.artist !== 'Unknown artist' && track.artist !== 'Video';
    let base;
    switch (cutterNameStyle.value){
      case 'artist_title': base = (hasArtist ? track.artist + ' - ' : '') + title + '_cut'; break;
      case 'title_time':   base = title + ' [' + cutterTimeTag(start) + '-' + cutterTimeTag(end) + ']'; break;
      case 'custom': {
        base = cutterNameInput.value.replace(/\.(mp3|wav|mp4|webm|mkv|mov|m4v|ogg)$/i, '').trim();
        if (!base) base = title + '_cut';
        break;
      }
      default: base = title + '_cut';
    }
    return safeFilename(base);
  }
  function cutterFormatExt(){
    if (cutterFormat === 'fast' || cutterFormat === 'encode') return 'mp4';
    if (cutterFormat === 'video') return (CUTTER_VIDEO_REC && CUTTER_VIDEO_REC.ext) || 'webm';
    return cutterFormat === 'mp3' ? 'mp3' : 'wav';
  }
  function updateCutterNamePreview(){
    cutterNameInput.classList.toggle('show', cutterNameStyle.value === 'custom');
    if (!cutterState) return;
    const track = tracks[cutterState.trackIndex];
    if (!track) return;
    cutterNamePreview.textContent = 'Saves as: ' + cutterFileBase(track, cutterState.start, cutterState.end) + '.' + cutterFormatExt();
  }
  cutterNameStyle.addEventListener('change', () => {
    try { localStorage.setItem(CUTTER_NAME_KEY, cutterNameStyle.value); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); }
    if (cutterNameStyle.value === 'custom' && !cutterNameInput.value && cutterState){
      const tr = tracks[cutterState.trackIndex];
      if (tr) cutterNameInput.value = (tr.title || 'clip') + '_cut';
    }
    updateCutterNamePreview();
  });
  cutterNameInput.addEventListener('input', updateCutterNamePreview);
  // The range and format change while the modal is open, so keep the preview current.
  setInterval(() => { if (cutterModalOverlay.classList.contains('open')) updateCutterNamePreview(); }, 400);

  cutterExportBtn.addEventListener('click', async () => {
    if (!cutterState || cutterExporting) return;
    const track = tracks[cutterState.trackIndex];
    if (!track) return;
    stopCutterPreview();
    const wasPlaying = !media().paused;
    media().pause();

    cutterExporting = true;
    cutterExportUiState(true);
    cutterExportBtn.disabled = true;
    cutterExportBtn.textContent = 'Exporting…';
    cutterErrorEl.classList.remove('active');
    setCutterProgress(0, cutterFormat === 'video' ? 'Preparing…' : (cutterFormat === 'fast' ? 'Copying clip…' : 'Encoding…'));
    const stopKeepAlive = startExportKeepAlive();

    try {
      const { start, end } = cutterState;
      const fxSnap = cutterFxSnapshot();
      if (fxSnap && cutterFormat === 'fast') throw new Error('Fast copy cannot apply effects. Choose Real-time or turn effects off.');
      let blob, ext;
      if (cutterFormat === 'fast'){
        setCutterProgress(0.3, 'Copying clip…');
        try {
          const src = await getCutterSource(track);
          const res = await MP4T.trim(src.blob, start, end);
          blob = res.blob;
        } catch (err){
          throw new Error((err && err.message ? err.message : 'Fast copy failed.') + ' Try the Real-time option instead.');
        }
        ext = 'mp4';
      } else if (cutterFormat === 'encode'){
        try {
          try {
            blob = await exportVideoClipFast(track, start, end, (p, label) => setCutterProgress(p, label), fxSnap);
          } catch (e1){
            if (!(e1 && e1.reorder)) throw e1;
            blob = await exportVideoClipFast(track, start, end, (p, label) => setCutterProgress(p, label), fxSnap, { noLowLatency: true });
          }
          ext = 'mp4';
        } catch (err){
          if ((err && err.cancelled) || !CUTTER_VIDEO_REC) throw err;
          console.warn('Fast re-encode failed, recording in real time instead:', err);
          setCutterProgress(0, 'Fast encode unavailable, recording in real time…');
          blob = await exportVideoClip(track, start, end, (p, label) => setCutterProgress(p, label), fxSnap);
          ext = CUTTER_VIDEO_REC.ext;
        }
      } else if (cutterFormat === 'video'){
        blob = await exportVideoClip(track, start, end, (p, label) => setCutterProgress(p, label), fxSnap);
        ext = CUTTER_VIDEO_REC.ext;
      } else if (cutterFormat === 'mp3'){
        const kbps = parseInt(cutterMp3Quality.value, 10) || 192;
        blob = await exportMp3Clip(track, start, end, kbps, (p, label) => setCutterProgress(p, label), fxSnap);
        ext = 'mp3';
      } else if (cutterFormat === 'wav'){
        blob = await exportAudioClip(track, start, end, fxSnap, (p, label) => setCutterProgress(p, label));
        ext = 'wav';
      } else {
        throw new Error('Unknown export format.');
      }
      setCutterProgress(1, 'Done');
      const savedName = `${cutterFileBase(track, start, end)}.${ext}`;
      downloadBlob(blob, savedName);
      showExportBanner('Clip exported', savedName);
    } catch (err){
      const failMsg = err && err.message ? err.message : 'unknown error';
      setCutterError('Export failed: ' + failMsg);
      // A cancel is the person's own doing, so it doesn't get a failure banner.
      if (!(err && (err.cancelled || failMsg === 'Export canceled.'))) showExportBanner('Export failed', failMsg, 'err');
    } finally {
      stopKeepAlive();
      cutterExporting = false;
      cutterExportUiState(false);
      cutterExportBtn.disabled = false;
      cutterExportBtn.textContent = 'Export clip';
      cutterProgressWrap.classList.remove('active');
      if (wasPlaying) media().play().catch(()=>{});
    }
  });

  function restoreSettings(){
    const s = loadSettings();

    if (typeof s.detailedPlaylistMode === 'boolean'){
      detailedPlaylistMode = s.detailedPlaylistMode;
    }
    applyDetailedModeUI();

    if (typeof s.keepMp3Conversions === 'boolean'){
      keepMp3Conversions = s.keepMp3Conversions;
    }
    keepMp3ConversionsToggle.checked = keepMp3Conversions;

    if (typeof s.rememberPlaybackPosition === 'boolean'){
      rememberPlaybackPosition = s.rememberPlaybackPosition;
    }
    rememberPositionToggle.checked = rememberPlaybackPosition;

    if (typeof s.playbackPositionSaveIntervalMs === 'number' && s.playbackPositionSaveIntervalMs > 0){
      playbackPositionSaveIntervalMs = s.playbackPositionSaveIntervalMs;
    }
    playbackPositionIntervalInput.value = Math.round(playbackPositionSaveIntervalMs / 1000);
    updatePlaybackPositionIntervalVisibility();

    // Restore whichever playlist (or "All tracks") was last selected, but
    // only when detailed playlist mode is on - applyDetailedModeUI() above
    // already forces '__all__' otherwise, and that's the correct behavior
    // since the playlist selector is hidden outside detailed mode.
    if (detailedPlaylistMode && typeof s.activePlaylistView === 'string'){
      activePlaylistView = s.activePlaylistView;
    }

    if (typeof s.shuffleOn === 'boolean'){
      shuffleOn = s.shuffleOn;
      shuffleBtn.classList.toggle('toggled', shuffleOn);
      if (shuffleOn) buildShuffleOrder();
    }

    if (typeof s.repeatMode === 'number' && s.repeatMode >= 0 && s.repeatMode <= 3){
      repeatMode = s.repeatMode;
      if (window.__ppPaintRepeat) window.__ppPaintRepeat();
      else { repeatBtn.classList.toggle('toggled', repeatMode !== 0); repeatBtn.classList.toggle('repeat-one', repeatMode === 2); repeatBtn.classList.toggle('repeat-once', repeatMode === 3); }
      syncAudioLoop();
    }

    if (typeof s.playbackSpeed === 'number' && s.playbackSpeed >= SPEED_MIN && s.playbackSpeed <= SPEED_MAX){
      playbackSpeed = s.playbackSpeed;
      applySpeed();
    } else if (typeof s.speedIdx === 'number'){
      // Migrate from the old fixed-preset setting.
      const legacySpeeds = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
      if (s.speedIdx >= 0 && s.speedIdx < legacySpeeds.length){
        playbackSpeed = legacySpeeds[s.speedIdx];
        applySpeed();
      }
    }

    if (s.volume != null){
      const v = Math.min(100, Math.max(0, parseFloat(s.volume)));
      if (!isNaN(v)){
        volume.value = v;
        const vol = v / 100;
        audioEl.volume = vol;
        videoEl.volume = vol;
        updateVolIcon();
      }
    }

    if (s.subtitleSize === 's' || s.subtitleSize === 'm' || s.subtitleSize === 'l'){
      subtitleSize = s.subtitleSize;
      subtitleOverlay.classList.remove('size-s','size-l');
      if (subtitleSize === 's') subtitleOverlay.classList.add('size-s');
      if (subtitleSize === 'l') subtitleOverlay.classList.add('size-l');
      subtitleSizeRow.querySelectorAll('button').forEach(b => {
        b.classList.toggle('active', b.dataset.size === subtitleSize);
      });
    }

    if (s.subtitlePos === 'top' || s.subtitlePos === 'bottom' || s.subtitlePos === 'custom'){
      subtitlePos = s.subtitlePos;
      if (isFinite(+s.subtitleX) && isFinite(+s.subtitleY)){
        subtitleX = Math.max(-1, Math.min(2, +s.subtitleX));
        subtitleY = Math.max(-1, Math.min(2, +s.subtitleY));
      } else if (subtitlePos === 'custom') subtitlePos = 'bottom';
      applySubtitlePos();
    }

    if (typeof s.subtitleColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(s.subtitleColor)){
      applySubtitleColor(s.subtitleColor);
    } else {
      applySubtitleColor(subtitleColor);
    }

    if (typeof s.subtitleFont === 'string' && SUBTITLE_FONTS[s.subtitleFont]){
      applySubtitleFont(s.subtitleFont);
    } else {
      applySubtitleFont(subtitleFont);
    }
    if (s.subtitleStyle && typeof s.subtitleStyle === 'object'){
      const lim = { scale:[50,250], outline:[0,8], shadow:[0,10], bg:[0,100], lh:[100,200], bold:[0,1], sdh:[0,1] };
      Object.keys(lim).forEach(k => { const v = +s.subtitleStyle[k]; if (isFinite(v)) subtitleStyle[k] = Math.max(lim[k][0], Math.min(lim[k][1], v)); });
    }
    if (s.subtitleTrMode === 'orig' || s.subtitleTrMode === 'both' || s.subtitleTrMode === 'tr') subtitleTrMode = s.subtitleTrMode;
    applySubtitleStyle();

    const FILTER_IDS = new Set([...Object.keys(VIDEO_FILTERS), 'posterize', 'duotone']);
    if (typeof s.activeFilter === 'string' && FILTER_IDS.has(s.activeFilter)){
      activeFilter = s.activeFilter;
      filterGrid.querySelectorAll('button').forEach(b => {
        b.classList.toggle('active', b.dataset.filter === activeFilter);
      });
      refreshFilterExtrasUI();
    }
    if (typeof s.duotoneDark === 'string'){
      duotoneDark = s.duotoneDark;
      if (duotoneDarkInput) duotoneDarkInput.value = duotoneDark;
    }
    if (typeof s.duotoneLight === 'string'){
      duotoneLight = s.duotoneLight;
      if (duotoneLightInput) duotoneLightInput.value = duotoneLight;
    }
    if (typeof s.filterStrength === 'number' && s.filterStrength >= 0 && s.filterStrength <= 100){
      filterStrength = s.filterStrength;
      filterIntensity.value = filterStrength;
    }
    if (typeof s.sharpenAmount === 'number' && s.sharpenAmount >= 0 && s.sharpenAmount <= 100){
      sharpenAmount = s.sharpenAmount;
      sharpenIntensity.value = sharpenAmount;
      updateSharpenMatrix();
    }
    if (typeof s.clarityAmount === 'number' && s.clarityAmount >= 0 && s.clarityAmount <= 100){
      clarityAmount = s.clarityAmount;
      clarityIntensity.value = clarityAmount;
      updateClarityBoost();
    }
    filterBtn.classList.toggle('toggled', activeFilter !== 'none' || sharpenAmount > 0 || clarityAmount > 0 || !!s.autoLevelsOn);
    applyVideoFilter();
    if (typeof s.autoLevelsOn === 'boolean'){
      setAutoLevels(s.autoLevelsOn);
    }

    if (typeof s.vizSensitivity === 'number' && s.vizSensitivity >= 0.25 && s.vizSensitivity <= 2.5){
      globalVizSensitivity = s.vizSensitivity;
      vizSensitivity = globalVizSensitivity;
    }
    refreshVizSensUI();

    if (typeof s.subtitleLatencyMs === 'number' && s.subtitleLatencyMs >= -2000 && s.subtitleLatencyMs <= 2000){
      subtitleLatencyMs = s.subtitleLatencyMs;
      latencySlider.value = subtitleLatencyMs;
      updateLatencyDisplay();
      refreshVideoDelayState();
    }
    if (typeof s.latencyPresetMs === 'number' && s.latencyPresetMs >= -2000 && s.latencyPresetMs <= 2000){
      latencyPresetMs = s.latencyPresetMs;
      latencyPresetInput.value = latencyPresetMs;
    }
    refreshLatencyPresetBtn();

    if (Array.isArray(s.eqGains) && (s.eqGains = window.__ppEqNorm(s.eqGains)).length === EQ_BANDS.length && s.eqGains.every(v => typeof v === 'number')){
      globalEqGains = s.eqGains.slice();
      eqGains = globalEqGains.slice();
    }
    refreshEqSlidersUI();
    updateEqPresetHighlight();
    globalEqEnabled = !!s.eqEnabled;
    setEqEnabled(globalEqEnabled);
    refreshEqOverrideUI();

    if (typeof s.masterBoost === 'number' && s.masterBoost >= 1 && s.masterBoost <= 10){
      masterBoost = s.masterBoost;
    }
    applyMasterBoostAll();
    refreshBoostUI();

    if (typeof s.bassBoost === 'number' && s.bassBoost >= 0 && s.bassBoost <= 1){
      bassBoost = s.bassBoost;
    }
    if (typeof s.reverbMix === 'number' && s.reverbMix >= 0 && s.reverbMix <= 1){
      reverbMix = s.reverbMix;
    }
    if (typeof s.filterAmount === 'number' && s.filterAmount >= -1 && s.filterAmount <= 1){
      filterAmount = s.filterAmount;
    }
    if (typeof s.distortionAmount === 'number' && s.distortionAmount >= 0 && s.distortionAmount <= 1){
      distortionAmount = s.distortionAmount;
    }
    if (typeof s.bitcrushAmount === 'number' && s.bitcrushAmount >= 0 && s.bitcrushAmount <= 1){
      bitcrushAmount = s.bitcrushAmount;
    }
    if (typeof s.echoMix === 'number' && s.echoMix >= 0 && s.echoMix <= 1){
      echoMix = s.echoMix;
    }
    if (typeof s.tremoloAmount === 'number' && s.tremoloAmount >= 0 && s.tremoloAmount <= 1){
      tremoloAmount = s.tremoloAmount;
    }
    applyFxAll();
    refreshFxUI();
  }

  updateSeekFill();
  playlists = loadPlaylists();
  restoreSettings();
  const libP = restoreLibrary();
  libP.then(refreshStorageEstimate);
  window.__ppLibReady = libP.then(() => {}, () => {});
  // The page was started again on purpose (another setup, pp-setups.js): back to the song that was on, where it was. On
  // Android the phone's own player kept playing it and N.adopt has already taken it on by now.
  function ppCarryBack(){
    let c = null; try { c = JSON.parse(sessionStorage.getItem('ppCarry') || 'null'); sessionStorage.removeItem('ppCarry'); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); }
    if (!c || currentIndex !== -1) return;
    const i = tracks.findIndex(t => t.dbId === c.id); if (i < 0) return;
    ppQueueBack(i); loadTrack(i, !!c.playing, +c.t || 0);
  }
  if (!(window.PPNative && PPNative.available)) libP.then(ppCarryBack);

  // ================= Android native engine glue =================
  function ppNativePick(kind){
    if (!(window.PPNative && PPNative.enabled && PPNative.lib)) return false;
    const done = (r) => {
      if (!r || r.cancelled) return;
      if (r.entries) ppAddNative(r.entries, 'pick');
      if (r.tree) ppRememberFolder(r.tree);
    };
    (kind === 'folder' ? PPNative.lib.pickFolder() : PPNative.lib.pickFiles())
      .then(done).catch(e => showToast('Could not add: ' + ((e && e.message) || e), 'error'));
    if (kind === 'folder') showToast('Scanning folder…');
    return true;
  }
  // "Scan phone": asks for media access if needed, then looks for every song and video the phone's media library knows
  // about. What is new waits in New on this phone (as the background looks do), so the owner chooses what goes in.
  // Unlike the background looks it also brings back files that were dismissed or removed before.
  var ppManualScan = false, ppScanBusy = false, ppScanStats = { added: 0, skipped: 0 };
  async function ppScanDevice(){
    if (!(window.PPNative && PPNative.enabled && PPNative.lib && PPNative.lib.scanDevice)) return;
    if (ppScanBusy) return;
    // Set before the permission prompt: it sends the app to the background and back, which would otherwise start a
    // background look that sends this scan's finds to New on this phone.
    ppScanBusy = true;
    try {
      let a = await PPNative.lib.mediaAccess();
      if (!a.audio && !a.video) a = await PPNative.lib.requestMediaAccess();
      if (!a.audio && !a.video){
        showToast('Media access is off. Allow it in Android Settings under Apps, Press Play, Permissions, or add files with Files or Folder.', 'error');
        return;
      }
      if (ppAutoScanP) await ppAutoScanP;   // a background look was already running: let it finish
      ppManualScan = true;
      showToast('Scanning this phone…');
      const before = ppFoundList().length;
      await PPNative.lib.scanDevice(tracks.map(t => t.nativeUri).filter(Boolean), true);
      await new Promise(r => setTimeout(r, 400));   // let the last batch of finds arrive
      ppFoundPrune();
      const found = ppFoundList().length - before, total = ppFoundList().length;
      showToast(found > 0 ? (found + ' new file' + (found === 1 ? '' : 's') + ' in New on this phone. Add the ones you want from there.')
        : total ? ('Nothing new. ' + total + ' file' + (total === 1 ? ' is' : 's are') + ' still waiting in New on this phone.') : 'No new music or videos found.');
    } catch(e){ showToast('Could not scan: ' + ((e && e.message) || e), 'error'); }
    finally { ppManualScan = false; ppScanBusy = false; }
  }
  // ---------- duplicate checks for scanned files ----------
  // A duplicate is the same song under another file: the same title and artist with (nearly) the same length, or the
  // same file name and size. A byte-for-byte copy is a file whose bytes match one already in the library, whatever it
  // is called; only files of exactly the same size are read to check.
  const ppHashes = new Map();   // uri or dbId -> sha-256
  const ppNorm = (s) => String(s || '').toLowerCase().replace(/\.[a-z0-9]{2,4}$/, '').replace(/[\s_]+/g, ' ').trim();
  const ppSongKey = (title, artist) => ppNorm(title) + '\u0001' + ppNorm(artist);
  async function ppHashBlob(blob){
    const d = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
    return Array.from(new Uint8Array(d), b => b.toString(16).padStart(2, '0')).join('');
  }
  async function ppHashMany(items){   // items: [{ key, uri } | { key, dbId }]
    const need = items.filter(o => !ppHashes.has(o.key));
    const uris = need.filter(o => o.uri).map(o => o.uri);
    if (uris.length && PPNative.lib.hashFiles){
      try { const r = await PPNative.lib.hashFiles(uris); const h = (r && r.hashes) || {}; for (const u of uris) if (h[u]) ppHashes.set(u, h[u]); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); }
    }
    for (const o of need) if (o.dbId){
      try { const b = await dbGet(o.dbId); if (b) ppHashes.set(o.key, await ppHashBlob(b)); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); }
    }
  }
  async function ppDropDuplicates(entries){
    const byKey = new Map(), byNameSize = new Set(), bySize = new Map();
    const remember = (key, dur, name, size, ref) => {
      if (key !== '\u0001'){ if (!byKey.has(key)) byKey.set(key, []); byKey.get(key).push(+dur || 0); }
      if (size > 0){
        if (name) byNameSize.add(ppNorm(name) + '|' + size);
        if (!bySize.has(size)) bySize.set(size, []);
        bySize.get(size).push(ref);
      }
    };
    for (const t of tracks){
      if (t.remoteUrl) continue;
      remember(ppSongKey(t.title, t.artist), t.duration, t.fileName, t.size, t.nativeUri ? { key: t.nativeUri, uri: t.nativeUri } : { key: t.dbId, dbId: t.dbId });
    }
    const keep = [], skipped = [];
    for (const e of entries){
      const name = e.title || e.name, artist = e.artist || '', size = e.size >= 0 ? e.size : 0, dur = +e.durationSec || 0;
      const key = ppSongKey(name, artist);
      const sameSong = (artist || e.title) && (byKey.get(key) || []).some(d => !d || !dur || Math.abs(d - dur) <= 2);
      const sameFile = size > 0 && e.name && byNameSize.has(ppNorm(e.name) + '|' + size);
      if (sameSong || sameFile){ skipped.push(e.uri); continue; }
      if (size > 0 && bySize.has(size)){
        const refs = bySize.get(size), me = { key: e.uri, uri: e.uri };
        await ppHashMany(refs.concat([me]));
        const h = ppHashes.get(e.uri);
        if (h && refs.some(r => ppHashes.get(r.key) === h)){ skipped.push(e.uri); continue; }
      }
      remember(key, dur, e.name, size, { key: e.uri, uri: e.uri });
      keep.push(e);
    }
    if (skipped.length) ppIgnoreUris(skipped);   // so background looks stop offering them
    return { keep, skipped: skipped.length };
  }
  const PP_FOLDERS_KEY = 'ppNativeFolders';
  function ppRememberFolder(tree){
    try {
      const l = JSON.parse(localStorage.getItem(PP_FOLDERS_KEY) || '[]');
      if (l.indexOf(tree) < 0){ l.push(tree); localStorage.setItem(PP_FOLDERS_KEY, JSON.stringify(l)); }
    } catch(e){ if (typeof ppCaught === "function") ppCaught(e); }
  }
  // Scanned files are checked one batch at a time, so a copy in one batch is caught against the batch before it.
  var ppAddChain = Promise.resolve();
  function ppAddNative(entries, src, tree){
    if (!entries || !entries.length) return ppAddChain;
    if (src === 'open'){ ppOpenExternal(entries); return ppAddChain; }   // "Open with Press Play" from another app: play it now
    // (a folder being added at that very moment is not part of the look: its files go straight in)
    if (src === 'scan' && (ppInboxScans > 0 || ppManualScan) && (!tree || tree === 'device' || ppLookTrees.has(tree))){ ppFoundAdd(entries); return ppAddChain; }   // found by a look at the phone (background or Scan phone): wait in the inbox
    if (src !== 'scan' && src !== 'inbox') return ppAddNativeNow(entries, src);
    const manual = ppManualScan;
    ppAddChain = ppAddChain.then(async () => {
      const known = new Set(tracks.map(t => t.nativeUri).filter(Boolean));
      const { keep, skipped } = await ppDropDuplicates(entries.filter(e => e && e.uri && !known.has(e.uri)));
      if (manual){ ppScanStats.skipped += skipped; ppScanStats.added += keep.length; }
      if (keep.length) await ppAddNativeNow(keep, src);
    }).catch(e => console.warn('[scan add]', e));
    return ppAddChain;
  }
  async function ppAddNativeNow(entries, src){
    if (!entries || !entries.length) return;
    const startIdx = tracks.length;
    const targetPlaylistId = (src === 'inbox' || src === 'open') ? null : userPlaylistViewId();   // an opened file never lands in the playlist on screen
    const known = new Set(tracks.map(t => t.nativeUri).filter(Boolean));
    const fresh = [];
    for (const e of entries){
      if (!e || !e.uri || known.has(e.uri)) continue;
      known.add(e.uri);
      const kind = e.kind === 'video' ? 'video' : 'audio';
      const track = {
        dbId: 'n_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8),
        url: (window.Capacitor && Capacitor.convertFileSrc) ? Capacitor.convertFileSrc(e.uri) : '',
        nativeUri: e.uri, nativeArt: e.artPath || null, kind,
        ext: e.ext || (kind === 'video' ? 'mp4' : 'mp3'),
        title: e.title || (e.name || 'Untitled').replace(/\.[^/.]+$/, ''),
        artist: e.artist || (kind === 'video' ? 'Video' : 'Unknown artist'),
        album: e.album || '', duration: e.durationSec || null,
        genre: e.genre || '', trackNo: e.track || null, disc: e.disc || null, albumArtist: e.albumArtist || '', composer: e.composer || '', year: e.year || null, folder: e.folder || '', mdv: 2,
        artUrl: e.artPath ? PPNative.lib.fileSrc(e.artPath) : null, artDbId: null,
        size: e.size >= 0 ? e.size : null, width: e.width || null, height: e.height || null,
        fileName: e.name || null, playlistIds: targetPlaylistId ? [targetPlaylistId] : []
      };
      tracks.push(track);
      fresh.push({ track, e });
    }
    if (!fresh.length) return;
    saveLibraryMeta(); renderPlaylist(); renderPlaylistViewSelect();
    if (currentIndex === -1 && tracks.length > 0) loadTrack(startIdx, false);
    // lyrics / subtitle sidecars sitting next to the media
    const subFiles = [], videoPairs = [];
    for (const { track, e } of fresh){
      for (const sc of (e.sidecars || [])){
        try {
          const r = await PPNative.lib.readText(sc.uri);
          const f = new File([r.text || ''], sc.name, { type: 'text/plain' });
          if (/\.lrc$/i.test(sc.name)) ppSidecarLrc(track, new File([], e.name || ''), [f]);
          else subFiles.push(f);
        } catch(err){ if (typeof ppCaught === "function") ppCaught(err); }
      }
      if (track.kind === 'video') videoPairs.push({ track, file: new File([], e.name || '') });
    }
    if (subFiles.length) attachSidecarSubtitles(subFiles, videoPairs, fresh.length);
  }
  // ---------- a file opened from another app ("Open with Press Play" in Files and the like) ----------
  // It plays at once, with the player open. A file that was not in the library yet is added for that; once you leave it
  // (close the player, or another track plays) you are asked whether to keep it in the library or remove it again.
  // "Don't ask again" stores the answer, which Settings > Files opened from other apps can change: 'ask', 'keep', 'remove'.
  const PP_OPEN_KEY = 'ppOpenedKeep';
  const ppOpenPref = () => { try { const v = localStorage.getItem(PP_OPEN_KEY); return v === 'keep' || v === 'remove' ? v : 'ask'; } catch(e){ return 'ask'; } };
  let ppOpened = null, ppOpenAsking = false;          // ppOpened: { ids: dbIds added just to play them, seen: the player showed one }
  const ppFindUri = uri => tracks.findIndex(t => t.nativeUri && (t.nativeUri === uri || PPNative.sameUri(t.nativeUri, uri)));
  // Home's Phone folders widget: play files straight from a folder on the phone (added as opened files, kept if wanted)
  window.__ppOpenDevice = entries => ppOpenExternal(entries);
  async function ppOpenExternal(entries){
    entries = (entries || []).filter(e => e && e.uri); if (!entries.length) return;
    await ppAddChain;                                   // a scan adding files right now: let it finish, so nothing is added twice
    const fresh = entries.filter(e => ppFindUri(e.uri) < 0);
    if (fresh.length) await ppAddNativeNow(fresh, 'open');
    const idxs = entries.map(e => ppFindUri(e.uri)).filter(i => i >= 0); if (!idxs.length) return;
    const added = fresh.map(e => ppFindUri(e.uri)).filter(i => i >= 0).map(i => tracks[i].dbId);
    if (added.length) ppOpened = { ids: new Set((ppOpened ? [...ppOpened.ids] : []).concat(added)), seen: false };
    playQueue = idxs; shuffleOrder = []; loadTrack(idxs[0], true);
    // the player page: the layout may still be starting when the app was launched by the file
    let n = 0; const show = () => { const K = window.__ppHomeKit; if (K && K.openPlayer){ if (!K.playerOpen()) K.openPlayer(); } else if (n++ < 20) setTimeout(show, 150); };
    show();
  }
  function ppOpenedRemove(){
    if (!ppOpened) return;
    const ids = ppOpened.ids; ppOpened = null;
    const idx = tracks.map((t, i) => ids.has(t.dbId) ? i : -1).filter(i => i >= 0).sort((a, b) => b - a);
    if (!idx.length) return;
    idx.forEach(i => removeTrack(i, true));
    saveLibraryMeta(); renderPlaylist(); renderPlaylistsManager();
  }
  function ppOpenAsk(){
    const ts = [...ppOpened.ids].map(id => tracks.find(t => t.dbId === id)).filter(Boolean);
    if (!ts.length){ ppOpened = null; return; }
    ppOpenAsking = true;
    const one = ts.length === 1, ov = document.createElement('div');
    ov.id = 'pp-open-ask'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-labelledby', 'pp-oa-t');
    ov.innerHTML = '<div class="pp-oa-card"><h2 id="pp-oa-t">Keep ' + (one ? '“' + escapeHtml(ts[0].title) + '”' : ts.length + ' files') + ' in your library?</h2>' +
      '<p>You opened ' + (one ? 'it' : 'them') + ' from another app. Keep ' + (one ? 'it' : 'them') + ' with the rest of your music and videos, or remove ' + (one ? 'it' : 'them') + ' again (the file itself stays on your phone).</p>' +
      '<label class="pp-oa-never"><input type="checkbox"> Don’t ask again</label>' +
      '<div class="pp-oa-btns"><button type="button" data-a="remove">Remove</button><button type="button" data-a="keep" class="pp-oa-pri">Keep</button></div></div>';
    document.body.appendChild(ov);
    ov.querySelector('[data-a="keep"]').focus();
    ov.addEventListener('click', e => {
      const b = e.target.closest('[data-a]'); if (!b) return;
      const a = b.dataset.a;
      if (ov.querySelector('input').checked){ try { localStorage.setItem(PP_OPEN_KEY, a); } catch(x){ if (typeof ppCaught === "function") ppCaught(x); } ppOpenSettingSync(); }
      if (a === 'remove') ppOpenedRemove(); else ppOpened = null;
      ov.remove(); ppOpenAsking = false;
      showToast(a === 'remove' ? (one ? 'Removed from your library.' : 'Removed them from your library.') : (one ? 'Kept in your library.' : 'Kept them in your library.'));
    });
  }
  // Left it? The player closed, or a track that was not opened this way is playing.
  function ppOpenedCheck(){
    if (!ppOpened || ppOpenAsking) return;
    const cur = currentIndex !== -1 ? tracks[currentIndex] : null, onIt = !!(cur && ppOpened.ids.has(cur.dbId));
    const playerShown = !document.body.classList.contains('player-layout') || document.body.hasAttribute('data-pl-player');
    if (onIt && playerShown){ ppOpened.seen = true; return; }
    if (!ppOpened.seen && onIt) return;                // still opening
    if (![...ppOpened.ids].some(id => tracks.some(t => t.dbId === id))){ ppOpened = null; return; }   // already removed some other way
    const pref = ppOpenPref();
    if (pref === 'keep'){ ppOpened = null; return; }
    if (pref === 'remove'){ if (!onIt) ppOpenedRemove(); return; }   // still playing in the mini player: removed once something else plays
    ppOpenAsk();
  }
  setInterval(ppOpenedCheck, 700);
  new MutationObserver(() => setTimeout(ppOpenedCheck, 50)).observe(document.body, { attributes: true, attributeFilter: ['data-pl-player'] });
  function ppOpenSettingSync(){ const s = document.getElementById('open-keep-select'); if (s) s.value = ppOpenPref(); }
  { const s = document.getElementById('open-keep-select');
    if (s){ ppOpenSettingSync(); s.addEventListener('change', () => { try { localStorage.setItem(PP_OPEN_KEY, s.value); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); } }); } }

  // Ends what is playing (Settings > Leaving the player > Stop the track, pp-leave.js): its place is saved, nothing is loaded.
  window.__ppCloseTrack = function(){
    if (currentIndex === -1) return;
    try { if (rememberPlaybackPosition) savePlaybackPosition(tracks[currentIndex].dbId, media().currentTime); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); }
    try { audioEl.pause(); videoEl.pause(); } catch(e){}
    try { if (PPNative.enabled && PPNative.closeTrack) PPNative.closeTrack(); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); }
    currentIndex = -1; isPlaying = false; updatePlayIcon();
    npTitle.classList.remove('marquee-active'); npTitleTrack.textContent = 'No track selected'; npArtist.textContent = '-'; showFallbackArt();
    try { navigator.mediaSession.metadata = null; navigator.mediaSession.playbackState = 'none'; } catch(e){ if (typeof ppCaught === "function") ppCaught(e); }
  };
  window.__ppUpdateMediaSession = function(){ try { updateMediaSession(); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); } };

  // What should play after the current track? Mirrors onEnded() so native can advance on its own.
  let ppNextSig = '';
  function ppQueueNext(){
    let n = null;
    try {
      if (currentIndex !== -1 && repeatMode !== 2 && !(sleepTimer && sleepTimer.mode === 'track')){
        if (!stopsAfterThis()){
          const ni = nextTrackIndex();
          if (ni >= 0 && ni !== currentIndex) n = tracks[ni];
        }
      }
    } catch(e){ if (typeof ppCaught === "function") ppCaught(e); }
    PPNative.queueNext(n && ppPlayAs(n));   // Clean mode: native queues the clean copy, so it never starts on the original
  }
  // The songs the Next and Previous buttons would pick from here, handed to the native player so the notification,
  // a headset or the car can move through them while the app is hidden (Android holds this page's scripts then).
  // Each list stops at the first song the native player cannot open by itself; past it the page decides.
  const PP_NAV_N = 25;
  // The queue as it is now, kept for the next start: the phone's player may still be playing from it when the app is
  // opened again. ids: the queue's songs ('all': the whole library in order), order: the shuffled order.
  const PP_QNOW = 'ppQueueNow';
  let ppQSaved = [], ppQTimer = 0;
  function ppQueueKeep(){
    if (currentIndex === -1 || (ppQSaved[0] === playQueue && ppQSaved[1] === shuffleOrder && ppQSaved[2] === queueVer && ppQSaved[3] === tracks.length)) return;
    ppQSaved = [playQueue, shuffleOrder, queueVer, tracks.length];
    clearTimeout(ppQTimer);
    ppQTimer = setTimeout(() => {
      const id = i => tracks[i] ? tracks[i].dbId : null;
      const all = !playQueue.length || (queuePlId === '__all__' && !queueCustom);
      try { localStorage.setItem(PP_QNOW, JSON.stringify({ ids: all ? 'all' : playQueue.slice(0, 6000).map(id), order: shuffleOn ? shuffleOrder.slice(0, 6000).map(id) : [], picked: playingQueued ? queueAnchorId : null })); }
      catch(e){ if (typeof ppCaught === "function") ppCaught(e); }
    }, 800);
  }
  function ppQueueBack(cur){
    let q = null; try { q = JSON.parse(localStorage.getItem(PP_QNOW) || 'null'); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); }
    if (!q) return;
    const by = new Map(tracks.map((t, i) => [t.dbId, i]));
    const list = a => Array.isArray(a) ? a.map(x => by.get(x)).filter(i => i != null) : [];
    const ids = list(q.ids), order = list(q.order), anchor = q.picked != null ? by.get(q.picked) : null, ref = anchor != null ? anchor : cur;
    if (q.ids !== 'all' && !ids.includes(ref)) return;      // something else started this song since: not our queue
    if (ids.length) playQueue = ids;
    if (shuffleOn && order.includes(ref)) shuffleOrder = order;
    ppQueueBack.anchor = anchor != null ? q.picked : null;
  }
  function ppQueueNav(){
    const next = [], prev = [];
    try {
      if (currentIndex !== -1 && tracks[currentIndex]){
        const ni = nextTrackIndex();
        let up = upcomingEntries(PP_NAV_N).map(e => e.i);
        if (!up.length || up[0] !== ni) up = ni >= 0 ? [ni] : [];   // end of the queue: Next starts it again
        for (const i of up){ const x = tracks[i] && ppPlayAs(tracks[i]); if (i === currentIndex || !PPNative.canNative(x)) break; next.push(x); }
        let i = prevTrackIndex();
        const q = shuffleOn ? shuffleOrder : activeQueue();
        let p = q.indexOf(i);
        while (prev.length < PP_NAV_N && i >= 0 && i !== currentIndex && tracks[i] && PPNative.canNative(ppPlayAs(tracks[i]))){
          prev.push(ppPlayAs(tracks[i]));
          if (p < 0) break;
          p = (p - 1 + q.length) % q.length; i = q[p];
        }
      }
    } catch(e){ if (typeof ppCaught === "function") ppCaught(e); }
    PPNative.queueNav(next, prev);
  }
  if (window.PPNative && PPNative.available){
    PPNative.hooks.getBlob = (t) => dbGet(t.dbId);
    PPNative.hooks.toast = (m, k) => showToast(m, k);
    PPNative.hooks.onMigrated = (t) => { saveLibraryMeta(); dbDelete(t.dbId).catch(()=>{}).then(refreshStorageEstimate); };
    PPNative.hooks.command = (c, ev) => {
      if (c === 'next') nextBtn.click();
      else if (c === 'prev') prevBtn.click();
      else if (c === 'play'){ if (!isPlaying) togglePlay(); }      // from the video notification (see ppMirrorSync)
      else if (c === 'pause'){ if (isPlaying) togglePlay(); }
      else if (c === 'seek'){ if (ev && ev.posMs != null && currentIndex !== -1){ try { media().currentTime = ev.posMs / 1000; } catch(e){} } }
      if (c === 'play' || c === 'pause' || c === 'seek') setTimeout(() => { try { ppMirrorSync(); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); } }, 700);   // confirm the real state back
    };
    // Play or pause pressed outside the page while the native engine plays (notification, widget, headset, car).
    // Without this the app still believed it was playing after a notification pause: coming back to it started the
    // sound again, and the play button and the real state could end up disagreeing.
    PPNative.hooks.outsidePlayState = (playing) => {
      if (currentIndex === -1 || Date.now() - lastTrackLoadTs < 5000) return;   // a track is still loading: its reports are not a choice
      if (!playing){
        cancelResumeOnReturn();   // paused on purpose: returning to the app must not restart it
        if (isPlaying){
          isPlaying = false; updatePlayIcon(); updateMediaSession();
          try { if (rememberPlaybackPosition) savePlaybackPosition(tracks[currentIndex].dbId, media().currentTime); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); }
        }
      } else if (!isPlaying){ isPlaying = true; updatePlayIcon(); updateMediaSession(); }
    };
    PPNative.hooks.entries = (list, src, tree) => ppAddNative(list, src, tree);
    PPNative.hooks.syncTo = (uri) => {
      const at = t => t && PPNative.sameUri(t.nativeUri || t.remoteUrl, uri);
      let i = tracks.findIndex(t => !t.stem && at(ppPlayAs(t)));   // Clean mode: native moved on to a clean copy, so follow its song
      if (i < 0) i = tracks.findIndex(t => at(t));
      if (i >= 0 && i !== currentIndex){ PPNative.expectAdvance(uri); loadTrack(i, true); }
    };
    PPNative.hooks.phone = d => { window.dispatchEvent(new CustomEvent('ppphone', { detail: d })); };   // headphones, a speaker, the charger (pp-setups.js)
    // The app was opened again (or its page reloaded) while the phone's player still has a song: show it, with its queue,
    // from where it is. Not a new play: nothing is counted and the sound is left alone. See N.adopt (native-bridge.js).
    PPNative.hooks.adopt = (s, take) => {
      if (currentIndex !== -1) return false;
      const at = t => t && PPNative.sameUri(t.nativeUri || t.remoteUrl, s.uri);
      let i = tracks.findIndex(t => !t.stem && at(ppPlayAs(t)));
      if (i < 0) i = tracks.findIndex(t => at(t));
      if (i < 0) return false;
      ppQueueBack(i);
      const web = !PPNative.canNative(ppPlayAs(tracks[i]));   // a video the page itself shows: only its sound was playing
      if (web){ loadTrack(i, !!s.playWhenReady, (s.posMs || 0) / 1000); return true; }
      take();
      loadTrack(i, false);
      if (ppQueueBack.anchor != null){ playingQueued = true; queueAnchorId = ppQueueBack.anchor; }   // a song you had picked: the queue goes on from where it was
      if (s.playWhenReady){ isPlaying = true; updatePlayIcon(); updateMediaSession(); }
      if (s.sleepMs > 1000 && sleepTimer.mode === 'off') startSleep('duration', Date.now() + s.sleepMs);
      return true;
    };
    // Native moved on to an item the app would not have picked (e.g. a queue chosen in a car): follow it.
    PPNative.hooks.matchesNext = (uri) => {
      try { const t = tracks[nextTrackIndex()], p = t && ppPlayAs(t); return !!t && (PPNative.sameUri(t.nativeUri || t.remoteUrl, uri) || PPNative.sameUri(p.nativeUri || p.remoteUrl, uri)); } catch(e){ return true; }
    };
    // "Hey Google, play <name> on Press Play" / MEDIA_PLAY_FROM_SEARCH
    PPNative.hooks.voiceSearch = (q) => {
      q = String(q || '').toLowerCase().trim();
      if (!q){ if (currentIndex === -1 && tracks.length) loadTrack(0, true); else if (!isPlaying) playBtn.click(); return; }
      const toks = q.split(/\s+/); let best = -1, bestScore = 0;
      tracks.forEach((t, i) => {
        const hay = ((t.title || '') + ' ' + (t.artist || '') + ' ' + (t.album || '')).toLowerCase();
        let sc = 0; toks.forEach(k => { if (hay.indexOf(k) >= 0) sc++; });
        if (sc > bestScore){ bestScore = sc; best = i; }
      });
      if (best >= 0) loadTrack(best, true); else showToast('Nothing matching "' + q + '"');
    };
    // A home screen widget button or app shortcut (Shuffle, Resume, Random, Sleep 30, Library): run that action.
    // Right after a cold start the layout code may not be ready yet, so wait for it a little.
    PPNative.hooks.appAction = (name) => {
      let n = 0;
      const go = () => {
        if (window.ppRunAction && window.__ppHomeKit && window.__ppApi) window.ppRunAction(name);
        else if (n++ < 40) setTimeout(go, 250);
      };
      go();
    };
    // Home screen widget buttons pressed while Android held this page: the phone's player already started a queue or set a
    // sleep timer (WidgetActions.kt). Take them as ours; native-bridge.js then follows the song that is playing (syncTo).
    PPNative.hooks.widgetHandoff = (h, uri) => {
      const q = h.queue;
      if (q && Array.isArray(q.ids)){
        const byId = new Map(tracks.map((t, i) => [String(t.dbId), i]));
        const idx = q.ids.map(id => byId.get(String(id))).filter(i => i != null && tracks[i] && !tracks[i].stem);
        const at = uri ? tracks.findIndex(t => PPNative.sameUri(t.nativeUri || t.remoteUrl, uri)) : -1;
        // An old hand-off counts only while its queue is still what plays (a car or the page may have changed it since).
        const fresh = Date.now() - (+q.at || 0) < 60000;
        if (idx.length && (fresh || idx.indexOf(at) >= 0)){ playQueue = idx; shuffleOrder = []; queueVer++; }
      }
      const sl = h.sleep;
      if (sl && sl.mode === 'duration'){ if (+sl.end > Date.now() + 1000) startSleep('duration', +sl.end); }
      else if (sl && sl.mode === 'track'){ if (currentIndex !== -1 || uri) startSleepAtEndOfTrack(); }
      else if (sl && sl.mode === 'off'){ if (sleepTimer.mode !== 'off') clearSleepTimer(); }
    };
    // Mirror the library to Android (Auto, Assistant, Bluetooth car kits browse it without the UI)
    let ppCatSig = '', ppCatTimer = 0;
    const ppPushCatalog = () => PPNative.pushCatalog(
      tracks.filter(t => t.nativeUri || t.remoteUrl).map(t => ({
        id: String(t.dbId), uri: t.nativeUri || t.remoteUrl, kind: t.kind, title: t.title || '', artist: t.artist || '',
        album: t.album || '', durMs: t.duration > 0 ? Math.round(t.duration * 1000) : 0, art: t.nativeArt || '', pl: t.playlistIds || [], track: t.trackNo || 0, stem: !!t.stem
      })),
      playlists.map(p => ({ id: p.id, name: p.name })));
    const ppCatalogCheck = () => {
      const sig = [tracks.length, playlists.length, playlists.map(p => p.name).join('|'),
        tracks.reduce((a, t) => a + (t.title || '').length + (t.artist || '').length + (t.album || '').length + (t.trackNo || 0) + ((t.nativeUri || t.remoteUrl) ? 1 : 0) + (t.playlistIds || []).length, 0)].join('#');
      if (sig === ppCatSig) return;
      ppCatSig = sig; clearTimeout(ppCatTimer); ppCatTimer = setTimeout(ppPushCatalog, 1500);
    };
    window.ppMigrateLibrary = () => PPNative.migrateAll(tracks);   // run once from the console, or hook to a button
    // Split tracks still kept in the app's database: their first play had to copy the whole file to device storage first,
    // which is why a split track opened slowly the first time. Copy them quietly in the background a little after start,
    // one at a time; a song you tap always goes first (the copy waits for it), and each one is only ever copied once.
    if (PPNative.enabled && PPNative.ensureLocal) setTimeout(async () => {
      const todo = tracks.filter(t => t && t.stem && !t.nativeUri && !t.remoteUrl);
      for (const t of todo){
        if (!tracks.includes(t) || t.nativeUri) continue;
        while (document.hidden) await new Promise(r => setTimeout(r, 5000));
        try { await PPNative.ensureLocal(t, true); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); }
        await new Promise(r => setTimeout(r, 400));
      }
    }, 12000);
    PPNative.hooks.tick = () => {
      const sig = [currentIndex, shuffleOn, repeatMode, sleepTimer && sleepTimer.mode, tracks.length, queueVer].join('|');
      if (sig !== ppNextSig){ ppNextSig = sig; syncAudioLoop(); ppQueueNext(); ppQueueNav(); ppQueueKeep(); }
      abSyncNative();   // a new song, its own A-B loop (or none) goes to the player; also runs while the app is hidden
      ppCatalogCheck();
    };
    PPNative.setFxProvider(() => Object.assign({
      eqOn: !!eqLive(),
      eq: Array.from({ length: 10 }, (_, i) => +eqGains[i] || 0),
      gain: (trackBoostOverrideActive ? trackBoost : masterBoost) * ((typeof rgFactor === 'function' && +rgFactor()) || 1),
      bass: bassBoost, reverb: reverbMix, filter: filterAmount, distortion: distortionAmount,
      bitcrush: bitcrushAmount, echo: echoMix, tremolo: tremoloAmount
    }, window.PPPeq ? window.PPPeq.nativeParams() : null));
    PPNative.hooks.mediaChanged = () => ppAutoScanSoon(6000);   // the phone's media library changed (a download, a transfer)
    libP.then(() => PPNative.adopt()).then(() => { ppCarryBack(); PPNative.boot(); return ppAutoScan(); }).then(ppBackfillDetails, ppBackfillDetails).then(ppRefreshArt, ppRefreshArt);
    { const b = document.getElementById('add-device-btn'); if (b && PPNative.enabled) b.style.display = 'block'; }
  }
  loadCustomization();
  renderPlaylistsManager();
  requestPersistentStorage();
  refreshStorageEstimate();

  const storageExportBtn = document.getElementById('storage-export-btn');
  const storageImportBtn = document.getElementById('storage-import-btn');
  const libraryImportInput = document.getElementById('library-import-input');
  if (storageExportBtn) storageExportBtn.addEventListener('click', exportLibraryBackup);
  const backupSpeedSlider = document.getElementById('backup-speed-slider');
  const backupSpeedValue = document.getElementById('backup-speed-value');
  if (backupSpeedSlider){
    const labelFor = v => v >= 10 ? 'Max' : v >= 7 ? 'Fast' : v >= 4 ? 'Medium' : 'Gentle';
    const showSpeed = v => { backupSpeedValue.textContent = labelFor(v) + ' (' + v + '/10)'; };
    backupSpeedSlider.value = getBackupSpeed();
    showSpeed(getBackupSpeed());
    backupSpeedSlider.addEventListener('input', () => {
      const v = parseInt(backupSpeedSlider.value, 10);
      showSpeed(v);
      try { localStorage.setItem(BACKUP_SPEED_KEY, String(v)); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); }
    });
  }
  if (storageImportBtn && libraryImportInput){
    storageImportBtn.addEventListener('click', () => libraryImportInput.click());
    libraryImportInput.addEventListener('change', () => {
      const file = libraryImportInput.files && libraryImportInput.files[0];
      if (file) importLibraryBackup(file);
      libraryImportInput.value = '';
    });
  }

  const progressExportBtn = document.getElementById('progress-export-btn');
  const progressImportBtn = document.getElementById('progress-import-btn');
  const progressImportInput = document.getElementById('progress-import-input');
  if (progressExportBtn) progressExportBtn.addEventListener('click', exportProgressBackup);
  if (progressImportBtn && progressImportInput){
    progressImportBtn.addEventListener('click', () => progressImportInput.click());
    progressImportInput.addEventListener('change', () => {
      const file = progressImportInput.files && progressImportInput.files[0];
      if (file) importProgressBackup(file);
      progressImportInput.value = '';
    });
  }

  // Expose the bits of the customization system that the level-rewards
  // module (a separate IIFE further down the file) needs. That module
  // can't see uiCustomization/applyAllCustomization/etc. otherwise, since
  // they're declared inside this closure - without this, clicking an
  // unlocked background preset throws a silent ReferenceError and nothing
  // visually changes.
  window.PPXpCustomization = {
    uiCustomization,
    applyAllCustomization,
    saveCustomization,
    refreshCustomizeControls,
    getActiveTab: () => customizeActiveTab
  };

