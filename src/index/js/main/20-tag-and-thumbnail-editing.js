  // ---------- Track tag editing ----------
  function closeTrackEditPopover(){
    trackEditPopover.classList.remove('open');
    trackEditPopover.innerHTML = '';
  }
  // Below the row it was opened from, or above it when the keyboard leaves no room below; always inside the part of the
  // screen that is not covered (the keyboard shrinks the page or the visual viewport, and both are followed).
  let trackEditAnchor = null;
  function placeTrackEditPopover(){
    if (!trackEditPopover.classList.contains('open') || !trackEditAnchor) return;
    const vv = window.visualViewport, top0 = vv ? vv.offsetTop : 0, H = vv ? Math.min(vv.height, window.innerHeight) : window.innerHeight;
    const rect = trackEditAnchor.getBoundingClientRect(), h = trackEditPopover.offsetHeight || 170;
    let top = rect.bottom + 4;
    if (top + h > top0 + H - 8) top = rect.top - h - 4;
    top = Math.max(top0 + 8, Math.min(top, top0 + H - h - 8));
    trackEditPopover.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - 232)) + 'px';
    trackEditPopover.style.top = top + 'px';
  }
  window.addEventListener('resize', placeTrackEditPopover);
  if (window.visualViewport){ visualViewport.addEventListener('resize', placeTrackEditPopover); visualViewport.addEventListener('scroll', placeTrackEditPopover); }
  function openTrackEditPopover(anchorEl, idx){
    const t = tracks[idx];
    if (!t) return;
    trackEditPopover.innerHTML = `
      <div class="track-edit-field">
        <label>Title</label>
        <input type="text" id="track-edit-title" maxlength="200">
      </div>
      <div class="track-edit-field">
        <label>Artist</label>
        <input type="text" id="track-edit-artist" maxlength="200">
      </div>
      <div class="track-edit-actions">
        <button type="button" id="track-edit-cancel">Cancel</button>
        <button type="button" id="track-edit-save">Save</button>
      </div>
    `;
    const titleInput = trackEditPopover.querySelector('#track-edit-title');
    const artistInput = trackEditPopover.querySelector('#track-edit-artist');
    titleInput.value = t.title;
    artistInput.value = t.artist;

    trackEditAnchor = anchorEl;
    trackEditPopover.classList.add('open');
    placeTrackEditPopover();
    setTimeout(placeTrackEditPopover, 250); setTimeout(placeTrackEditPopover, 600);   // again once the keyboard is up
    titleInput.focus();
    titleInput.select();

    trackEditPopover.querySelector('#track-edit-cancel').addEventListener('click', closeTrackEditPopover);
    trackEditPopover.querySelector('#track-edit-save').addEventListener('click', () => saveTrackEdit(idx));
    [titleInput, artistInput].forEach(inp => {
      inp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') saveTrackEdit(idx);
        if (e.key === 'Escape') closeTrackEditPopover();
      });
    });
  }
  function saveTrackEdit(idx){
    const t = tracks[idx];
    if (!t || !trackEditPopover.classList.contains('open')) return closeTrackEditPopover();
    const titleInput = trackEditPopover.querySelector('#track-edit-title');
    const artistInput = trackEditPopover.querySelector('#track-edit-artist');
    const newTitle = titleInput.value.trim();
    const newArtist = artistInput.value.trim();
    if (newTitle) t.title = newTitle;
    if (newArtist) t.artist = newArtist;
    saveLibraryMeta();
    renderPlaylist();
    if (idx === currentIndex){
      npTitleTrack.textContent = t.title;
      npArtist.textContent = t.artist;
      document.title = `${t.title} · Player`;
      requestAnimationFrame(() => setupMarquee(npTitle));
      updateMediaSession();
    }
    closeTrackEditPopover();
  }
  document.addEventListener('click', (e) => {
    if (!trackEditPopover.contains(e.target) && !e.target.closest('.track-edit-btn')){
      closeTrackEditPopover();
    }
  });

  // ---------- Track thumbnail editing ----------
  const thumbnailModalOverlay = document.getElementById('thumbnail-modal-overlay');
  const thumbnailModalTrackName = document.getElementById('thumbnail-modal-track-name');
  const thumbnailPreviewImg = document.getElementById('thumbnail-preview-img');
  const thumbnailPreviewFallback = document.getElementById('thumbnail-preview-fallback');
  const thumbnailFramePicker = document.getElementById('thumbnail-frame-picker');
  const thumbnailScrubVideo = document.getElementById('thumbnail-scrub-video');
  const thumbnailScrubRange = document.getElementById('thumbnail-scrub-range');
  const thumbnailUseFrameBtn = document.getElementById('thumbnail-use-frame-btn');
  const thumbnailUploadBtn = document.getElementById('thumbnail-upload-btn');
  const thumbnailRemoveBtn = document.getElementById('thumbnail-remove-btn');
  const thumbnailFileInput = document.getElementById('thumbnail-file-input');
  const thumbnailCloseBtn = document.getElementById('thumbnail-close-btn');
  const thumbnailCropBtn = document.getElementById('thumbnail-crop-btn');
  let thumbnailModalIdx = -1;

  // The picture to start from when editing what a song shows now: its own cover, or a video's captured frame.
  function currentThumbSource(t){
    if (!t) return null;
    if (t.artUrl) return t.artUrl;
    try { return window.__ppThumbSrc ? window.__ppThumbSrc(t) : null; } catch(e){ return null; }
  }
  // Every picture for a song goes through the picture editor (crop, several pictures in one, previews of each shape).
  function editSongThumbnail(idx, sources, title){
    const t = tracks[idx];
    if (!t || !window.PPImageEdit) return;
    PPImageEdit.open(sources, { preset:'track', title: title || 'Thumbnail' })
      .then(blob => { if (blob && tracks[idx] === t) applyNewThumbnail(idx, blob); })
      .catch(() => showToast('Could not read that image'));
  }
  // New pictures (or a video frame) first ask: open the editor, or use them as they are. Resolves 'edit', 'use' or null.
  function askEditOrUse(n){
    return new Promise(resolve => {
      const old = document.getElementById('thumb-ask-menu'); if (old) old.remove();
      const o = document.createElement('div'); o.id = 'thumb-ask-menu';
      o.innerHTML = '<div class="bcm-sheet"><div class="bcm-title">' + (n > 1 ? n + ' pictures' : 'New thumbnail') + '</div>' +
        '<button type="button" data-ta="edit">✂️ ' + (n > 1 ? 'Arrange and crop them' : 'Crop it first') + '</button>' +
        '<button type="button" data-ta="use">✓ ' + (n > 1 ? 'Use them as they are (side by side)' : 'Use it as it is') + '</button>' +
        '<button type="button" data-ta="cancel" class="bcm-cancel">Cancel</button></div>';
      const done = (v) => { o.remove(); resolve(v); };
      o.addEventListener('click', (e) => {
        const b = e.target.closest('[data-ta]');
        if (e.target === o || (b && b.dataset.ta === 'cancel')) return done(null);
        if (b) done(b.dataset.ta);
      });
      document.body.appendChild(o);
    });
  }
  // A single picture "as it is" is kept whole; several are tiled into one square without opening the editor.
  async function newSongThumbnail(idx, sources, title){
    const t = tracks[idx];
    if (!t || !sources.length) return;
    const pick = await askEditOrUse(sources.length);
    if (!pick || tracks[idx] !== t) return;
    if (pick === 'edit') return editSongThumbnail(idx, sources, title);
    if (sources.length === 1){
      const s = sources[0];
      const blob = s instanceof HTMLCanvasElement ? await new Promise(r => s.toBlob(r, 'image/jpeg', 0.88)) : s;
      if (blob) applyNewThumbnail(idx, blob);
      return;
    }
    if (!window.PPImageEdit) return applyNewThumbnail(idx, sources[0]);
    PPImageEdit.open(sources, { preset:'track', auto:true })
      .then(blob => { if (blob && tracks[idx] === t) applyNewThumbnail(idx, blob); })
      .catch(() => showToast('Could not read that image'));
  }

  function refreshThumbnailPreview(){
    const t = tracks[thumbnailModalIdx];
    if (t && t.artUrl){
      thumbnailPreviewImg.src = t.artUrl;
      thumbnailPreviewImg.style.display = 'block';
      thumbnailPreviewFallback.style.display = 'none';
    } else {
      thumbnailPreviewImg.style.display = 'none';
      thumbnailPreviewFallback.style.display = 'flex';
    }
    thumbnailRemoveBtn.style.display = (t && t.artUrl) ? '' : 'none';
    thumbnailCropBtn.style.display = currentThumbSource(t) ? '' : 'none';
  }

  function onThumbScrubMetaOnce(){
    const dur = thumbnailScrubVideo.duration;
    thumbnailScrubRange.max = isFinite(dur) && dur > 0 ? dur : 100;
    thumbnailScrubRange.value = 0;
    thumbnailScrubVideo.currentTime = 0;
    thumbnailUseFrameBtn.disabled = false;
  }

  function openThumbnailModal(idx){
    const t = tracks[idx];
    if (!t) return;
    thumbnailModalIdx = idx;
    thumbnailModalTrackName.textContent = t.title;
    refreshThumbnailPreview();

    // A video converted to audio still holds its picture (the same bytes), so its frames can be picked too.
    if (t.kind === 'video' || t.convertedFromVideo){
      thumbnailFramePicker.classList.add('show');
      thumbnailUseFrameBtn.disabled = true;
      thumbnailScrubVideo.addEventListener('loadedmetadata', onThumbScrubMetaOnce, { once:true });
      thumbnailScrubVideo.src = t._origUrl || t.url;
    } else {
      thumbnailFramePicker.classList.remove('show');
      thumbnailScrubVideo.removeAttribute('src');
    }
    thumbnailModalOverlay.classList.add('open');
  }
  function closeThumbnailModal(){
    thumbnailModalOverlay.classList.remove('open');
    thumbnailScrubVideo.pause();
    thumbnailScrubVideo.removeAttribute('src');
    thumbnailScrubVideo.load();
    thumbnailModalIdx = -1;
  }

  function applyNewThumbnail(idx, blob){
    const t = tracks[idx];
    if (!t || !blob) return;
    if (t.artUrl) URL.revokeObjectURL(t.artUrl);
    t.artUrl = URL.createObjectURL(blob);
    t.artDbId = t.dbId + '_art';
    persistTrackBytes(t.artDbId, blob, t.title + ' artwork');
    saveLibraryMeta();
    renderPlaylist();
    if (idx === currentIndex){
      if (t.kind !== 'video'){
        artImg.src = t.artUrl;
        artImg.style.display = 'block';
        artFallback.style.display = 'none';
      }
      updateMediaSession();
    }
    if (idx === thumbnailModalIdx) refreshThumbnailPreview();
  }

  // ---------- Batch covers (select bar > Cover) ----------
  // One picture for every selected song, or their custom covers removed. The picture is kept as it is (full resolution);
  // only a huge photo (over 3000 px) is scaled down to 3000 px, as a JPEG.
  async function shrinkCoverImage(file){
    try {
      const bmp = await createImageBitmap(file);
      if (Math.max(bmp.width, bmp.height) <= 3000 && /^image\/(jpeg|png|webp)$/.test(file.type || '')){ if (bmp.close) bmp.close(); return file; }
      const k = Math.min(1, 3000 / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      if (bmp.close) bmp.close();
      const out = await new Promise(res => c.toBlob(res, 'image/jpeg', 0.92));
      return out || file;
    } catch (e){ return file; }
  }
  function coverChanged(list){
    saveLibraryMeta();
    renderPlaylist();
    const cur = tracks[currentIndex];
    if (cur && list.includes(cur)){
      if (cur.artUrl && cur.kind !== 'video'){ artImg.src = cur.artUrl; artImg.style.display = 'block'; artFallback.style.display = 'none'; }
      else if (!cur.artUrl) showFallbackArt();
      updateMediaSession();
    }
    if (window.__ppRenderHomeNow){ try { window.__ppRenderHomeNow(); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); } }
  }
  function setCoverForTracks(list, blob){
    list.forEach(t => {
      if (t.artUrl) URL.revokeObjectURL(t.artUrl);
      t.artUrl = URL.createObjectURL(blob);
      t.artDbId = t.dbId + '_art';
      persistTrackBytes(t.artDbId, blob, t.title + ' artwork');
    });
    coverChanged(list);
  }
  function clearCoverForTracks(list){
    list.forEach(t => {
      if (t.artUrl) URL.revokeObjectURL(t.artUrl);
      if (t.artDbId) dbDelete(t.artDbId).catch(() => {});
      t.artUrl = null; t.artDbId = null;
    });
    coverChanged(list);
  }
  const batchCoverInput = document.createElement('input');
  batchCoverInput.type = 'file'; batchCoverInput.accept = 'image/*'; batchCoverInput.multiple = true; batchCoverInput.style.display = 'none';
  document.body.appendChild(batchCoverInput);
  let batchCoverList = [];
  batchCoverInput.addEventListener('change', async () => {
    const files = Array.from(batchCoverInput.files || []);
    batchCoverInput.value = '';
    const list = batchCoverList; batchCoverList = [];
    if (!files.length || !list.length) return;
    let blob = null;
    if (window.PPImageEdit){
      try { blob = await PPImageEdit.open(files, { preset:'track', title: 'Cover for ' + list.length + (list.length === 1 ? ' song' : ' songs') }); }
      catch(e){ showToast('Could not read that image'); return; }
      if (!blob) return;   // canceled
    } else blob = await shrinkCoverImage(files[0]);
    const n = list.length;
    setCoverForTracks(list, blob);
    showToast('New cover set for ' + n + (n === 1 ? ' song.' : ' songs.'));
  });
  function closeBatchCoverMenu(){ const m = document.getElementById('batch-cover-menu'); if (m) m.remove(); }
  // The cover a song shows: its own picture, or the frame made for a video. null when it has none.
  const coverSrcOf = t => (window.__ppThumbSrc ? window.__ppThumbSrc(t) : t.artUrl) || null;
  async function coverBlobOf(t){ const src = coverSrcOf(t); if (!src) return null; try { const r = await fetch(src); return r.ok ? await r.blob() : null; } catch (e){ return null; } }
  const coverExt = b => /png/.test(b.type) ? 'png' : /webp/.test(b.type) ? 'webp' : /gif/.test(b.type) ? 'gif' : 'jpg';
  const coverName = t => (String(t.title || 'cover').replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, ' ').trim().slice(0, 80) || 'cover');
  // Saves the covers: one picture as it is, several in one zip (one file per song, named after it)
  async function saveCoversOf(list){
    const have = list.filter(t => coverSrcOf(t));
    if (!have.length){ showToast('None of these have a cover.'); return; }
    try {
      if (have.length === 1){
        const b = await coverBlobOf(have[0]); if (!b){ showToast('Could not read that cover.'); return; }
        await window.ppSaveBlob(b, coverName(have[0]) + '.' + coverExt(b)); showToast('Cover saved.'); return;
      }
      showToast('Packing ' + have.length + ' covers…');
      const zip = createStoreZip(), used = new Set(); let n = 0;
      for (const t of have){
        const b = await coverBlobOf(t); if (!b) continue;
        let base = coverName(t), name = base + '.' + coverExt(b), k = 2;
        while (used.has(name.toLowerCase())) name = base + ' (' + (k++) + ').' + coverExt(b);
        used.add(name.toLowerCase()); await zip.add(name, b); n++;
      }
      if (!n){ showToast('Could not read those covers.'); return; }
      await window.ppSaveBlob(zip.finish(), 'Covers (' + n + ').zip');
      showToast(n + ' covers saved in one zip.');
    } catch (e){ if (!(e && /cancel|abort/i.test(e.message || ''))) showToast('Could not save the covers.'); }
  }
  // Pick one of the selected songs; its cover goes on all of them
  function openCoverFromSongPicker(list){
    closeBatchCoverMenu();
    const have = list.filter(t => coverSrcOf(t));
    const o = document.createElement('div'); o.id = 'batch-cover-menu';
    const sheet = o.appendChild(document.createElement('div')); sheet.className = 'bcm-sheet';
    const h = sheet.appendChild(document.createElement('div')); h.className = 'bcm-title'; h.textContent = 'Use whose cover for all ' + list.length + '?';
    const sub = sheet.appendChild(document.createElement('div')); sub.className = 'bcm-sub'; sub.textContent = 'Tap a cover. It goes on every selected song.';
    const grid = sheet.appendChild(document.createElement('div')); grid.className = 'bcm-grid';
    have.slice(0, 120).forEach(t => {
      const b = grid.appendChild(document.createElement('button')); b.type = 'button'; b.title = t.title || '';
      const img = b.appendChild(document.createElement('img')); img.alt = ''; img.decoding = 'async'; img.loading = 'lazy'; img.src = coverSrcOf(t);
      b.appendChild(document.createElement('span')).textContent = t.title || 'Untitled';
      b.onclick = async () => {
        const blob = await coverBlobOf(t); if (!blob){ showToast('Could not read that cover.'); return; }
        closeBatchCoverMenu();
        const others = list.filter(x => x !== t || !t.artDbId);   // the song it came from keeps its own copy
        setCoverForTracks(others, blob);
        showToast('“' + (t.title || 'That song') + '” cover set on ' + list.length + (list.length === 1 ? ' song.' : ' songs.'));
      };
    });
    const back = sheet.appendChild(document.createElement('button')); back.type = 'button'; back.className = 'bcm-cancel'; back.textContent = 'Back';
    back.onclick = () => openBatchCoverMenu(list);
    o.addEventListener('click', e => { if (e.target === o) closeBatchCoverMenu(); });
    document.body.appendChild(o);
  }
  function openBatchCoverMenu(list){
    closeBatchCoverMenu();
    if (!list.length) return;
    const n = list.length, withCover = list.filter(t => t.artDbId).length, shown = list.filter(t => coverSrcOf(t)).length;
    const o = document.createElement('div'); o.id = 'batch-cover-menu';
    o.innerHTML = '<div class="bcm-sheet"><div class="bcm-title">Cover for ' + n + (n === 1 ? ' song' : ' songs') + '</div>' +
      '<button type="button" data-bc="pick">🖼️ ' + (n === 1 ? 'Choose a picture' : 'Choose one picture for all of them') + '</button>' +
      (n > 1 && shown ? '<button type="button" data-bc="song">🎵 Use one of these songs’ covers for all</button>' : '') +
      (shown ? '<button type="button" data-bc="save">💾 Save ' + (shown === 1 ? 'the cover' : 'their covers (' + shown + ', as one zip)') + '</button>' : '') +
      (withCover ? '<button type="button" data-bc="clear">Remove their custom covers (' + withCover + ')</button>' : '') +
      '<button type="button" data-bc="cancel" class="bcm-cancel">Cancel</button></div>';
    o.addEventListener('click', (e) => {
      const b = e.target.closest('[data-bc]');
      if (e.target === o || (b && b.dataset.bc === 'cancel')){ closeBatchCoverMenu(); return; }
      if (!b) return;
      if (b.dataset.bc === 'song'){ openCoverFromSongPicker(list); return; }
      closeBatchCoverMenu();
      if (b.dataset.bc === 'pick'){ batchCoverList = list.slice(); batchCoverInput.click(); }
      else if (b.dataset.bc === 'save') saveCoversOf(list);
      else if (b.dataset.bc === 'clear'){
        const had = list.filter(t => t.artDbId);
        clearCoverForTracks(had);
        showToast('Custom covers removed from ' + had.length + (had.length === 1 ? ' song.' : ' songs.'));
      }
    });
    document.body.appendChild(o);
  }

  thumbnailScrubRange.addEventListener('input', () => {
    thumbnailScrubVideo.currentTime = parseFloat(thumbnailScrubRange.value) || 0;
  });
  thumbnailScrubVideo.addEventListener('timeupdate', () => {
    thumbnailScrubRange.value = thumbnailScrubVideo.currentTime;
  });

  thumbnailUseFrameBtn.addEventListener('click', () => {
    const v = thumbnailScrubVideo;
    if (!v.videoWidth || !v.videoHeight) return;
    // captured sharp (up to 1280 px wide) so it can still be cropped in close
    const c = document.createElement('canvas');
    c.width = Math.min(1280, v.videoWidth);
    c.height = Math.round(c.width * (v.videoHeight / v.videoWidth));
    try {
      c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
    } catch(e){
      console.warn('thumbnail: could not capture frame', e);
      return;
    }
    newSongThumbnail(thumbnailModalIdx, [c], 'Crop the frame');
  });

  thumbnailUploadBtn.addEventListener('click', () => thumbnailFileInput.click());
  thumbnailFileInput.addEventListener('change', () => {
    const files = Array.from(thumbnailFileInput.files || []);
    thumbnailFileInput.value = '';
    if (files.length) newSongThumbnail(thumbnailModalIdx, files, files.length > 1 ? 'Arrange your pictures' : 'Crop the picture');
  });
  thumbnailCropBtn.addEventListener('click', () => {
    const src = currentThumbSource(tracks[thumbnailModalIdx]);
    if (src) editSongThumbnail(thumbnailModalIdx, [src], 'Edit thumbnail');
  });

  thumbnailRemoveBtn.addEventListener('click', () => {
    const t = tracks[thumbnailModalIdx];
    if (!t) return;
    if (t.artUrl) URL.revokeObjectURL(t.artUrl);
    if (t.artDbId) dbDelete(t.artDbId).catch(()=>{});
    t.artUrl = null;
    t.artDbId = null;
    saveLibraryMeta();
    renderPlaylist();
    if (thumbnailModalIdx === currentIndex){
      showFallbackArt();
      updateMediaSession();
    }
    refreshThumbnailPreview();
  });

  thumbnailCloseBtn.addEventListener('click', closeThumbnailModal);
  thumbnailModalOverlay.addEventListener('click', (e) => {
    if (e.target === thumbnailModalOverlay) closeThumbnailModal();
  });

  function removeTrack(i, skipRefresh){
    const wasCurrent = i === currentIndex;
    const removed = tracks[i];
    if (!removed.cueOf){            // a CUE-sheet track shares its album file's URLs: those stay alive for the album
      URL.revokeObjectURL(removed.url);
      if (removed.artUrl) URL.revokeObjectURL(removed.artUrl);
    }
    dbDelete(removed.dbId).catch(()=>{}).then(refreshStorageEstimate);
    if (removed.nativeLocal && window.PPNative && PPNative.lib) PPNative.lib.deleteLocal(removed.nativeUri).catch(()=>{});
    if (removed.artDbId) dbDelete(removed.artDbId).catch(()=>{});
    if (removed.nativeUri && !removed.nativeLocal) ppIgnoreUris([removed.nativeUri]);   // so a background look does not offer it again
    clearTimeout(subtitleSaveTimer);
    writeSubtitleEntry(removed.dbId, null);
    if (wasCurrent) setSubtitleCues([]);
    tracks.splice(i,1);
    // Drop the removed slot from the queue/shuffle order and shift every
    // index after it down by one, so they keep pointing at the same songs.
    const reindex = (arr) => arr.filter(idx => idx !== i).map(idx => idx > i ? idx - 1 : idx);
    { const sameCtx = queueCtxArr === playQueue;   // same queue, re-pointed: not a new context for the queue board
      playQueue = reindex(playQueue);
      if (sameCtx) queueCtxArr = playQueue; }
    shuffleOrder = reindex(shuffleOrder);
    if (i < currentIndex) currentIndex--;
    else if (wasCurrent){
      audioEl.pause();
      videoEl.pause();
      currentIndex = -1;
      isPlaying = false;
      updatePlayIcon();
      npTitle.classList.remove('marquee-active');
      npTitleTrack.textContent = 'No track selected';
      npArtist.textContent = '-';
      showFallbackArt();
    }
    if (skipRefresh) return; // batch caller saves and re-renders once at the end
    saveLibraryMeta();
    renderPlaylist();
    renderPlaylistsManager();
  }

  function showFallbackArt(){
    artImg.style.display = 'none';
    artFallback.style.display = 'flex';
  }

  function showAudioView(){
    vizWrap.style.display = 'flex';
    try { refreshToVideoBtn(); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); }
    videoWrap.style.display = 'none';
    refreshVideoDelayState();
    // If the window (or sidebar) was resized while a video was showing,
    // vizWrap was display:none at that moment and its bounding rect read
    // as 0x0 - resizeCanvas silently zeroed the canvas then, and nothing
    // since has re-measured it. Re-measure now that it's visible again, or
    // the disc shows but the bars never draw (they're rendering into a
    // 0x0 canvas). requestAnimationFrame so the display:flex above has
    // actually taken effect and the rect is real.
    requestAnimationFrame(resizeCanvas);
  }
  function showVideoView(){
    vizWrap.style.display = 'none';
    videoWrap.style.display = 'block';
    refreshVideoDelayState();
  }

  // Doesn't touch the underlying file bytes - browsers can already decode
  // just the audio track out of an mp4 via the <audio> element (that's how
  // background-audio-takeover already works elsewhere in this file). This
  // just flips the track's kind so the player treats it like any other
  // audio file from here on: <audio> instead of <video>, disc/thumbnail +
  // visualizer instead of the video frame, "mp3" as the displayed kind.
  // Reversible: the original kind/ext/artist/dimensions are stashed on the
  // track so revertToVideo() can put it back exactly as it was.
  async function convertToMp3(i){
    const t = tracks[i];
    if (!t || t.kind !== 'video') return;
    const wasCurrent = i === currentIndex;
    const wasPlaying = wasCurrent && isPlaying;
    t._origExt = t.ext;
    t._origArtist = t.artist;
    t._origWidth = t.width;
    t._origHeight = t.height;
    t._origUrl = t.url;
    // t.url's Blob still reports the original container's MIME type (e.g.
    // video/mp4) even though we're about to hand it to <audio> - and on
    // several mobile browsers, a track the OS still sees as "video" doesn't
    // qualify for the background-audio execution grant, so it (and the
    // visualizer that depends on the same playback staying alive) freezes
    // the moment the app is backgrounded. Re-wrap the same bytes in a Blob
    // explicitly typed as audio so it's indistinguishable from any other
    // audio file from here on, including in the background.
    let rewrapOk = false;
    // A file on the device plays through the native player, which does not care what the file is labeled as:
    // nothing to re-wrap. (This used to read the whole video into memory and save a second copy of it.)
    if (t.nativeUri || t.remoteUrl) rewrapOk = true;
    else try {
      const origBlob = await (await fetch(t.url)).blob();
      const audioBlob = new Blob([origBlob], { type: 'audio/mp4' });
      t.url = URL.createObjectURL(audioBlob);
      // The rewrap above only changes what's in memory for this session -
      // without also overwriting the stored copy, a reload (including the
      // kind mobile browsers force on a page that's been backgrounded a
      // while) pulls the original video-typed bytes back out of IndexedDB
      // and undoes this fix right when backgrounding is what we're trying
      // to survive. Persist the re-typed bytes under the same dbId so the
      // track comes back as real audio next time too.
      rewrapOk = await persistTrackBytes(t.dbId, audioBlob, t.title);
    } catch(e){
      // Re-wrap failed (e.g. the blob URL already expired) - fall back to
      // the original URL. Still plays fine in the foreground, just not
      // guaranteed to survive backgrounding.
    }
    t.convertedFromVideo = true;
    t.kind = 'audio';
    t.ext = 'mp3';
    if (t.artist === 'Video') t.artist = 'Unknown artist';
    t.width = null;
    t.height = null;
    saveLibraryMeta();
    renderPlaylist();
    if (wasCurrent) loadTrack(i, wasPlaying);
    showToast(rewrapOk
      ? `"${t.title}" converted to audio-only`
      : `"${t.title}" converted, but may not play in the background reliably`);
  }

  async function revertToVideo(i){
    const t = tracks[i];
    if (!t || !t.convertedFromVideo) return;
    const wasCurrent = i === currentIndex;
    const wasPlaying = wasCurrent && isPlaying;
    // Drop the re-wrapped audio-typed Blob URL made by convertToMp3 and go
    // back to the original video URL, so the video element gets its native
    // container/type back rather than the audio-relabeled copy.
    if (t._origUrl && t._origUrl !== t.url){
      try {
        // Restore the original (video-typed) bytes in storage too, so the
        // stored copy matches what convertToMp3 overwrote it with - a
        // reload right after reverting should come back as video, not the
        // audio-typed rewrap.
        const origBlob = await (await fetch(t._origUrl)).blob();
        await persistTrackBytes(t.dbId, origBlob, t.title);
      } catch(e){ /* best effort - the in-memory revert below still works */ }
      try { URL.revokeObjectURL(t.url); } catch(e){}
      t.url = t._origUrl;
    }
    t.kind = 'video';
    t.ext = t._origExt || 'mp4';
    t.artist = t._origArtist != null ? t._origArtist : 'Video';
    t.width = t._origWidth != null ? t._origWidth : null;
    t.height = t._origHeight != null ? t._origHeight : null;
    t.convertedFromVideo = false;
    delete t._origExt;
    delete t._origArtist;
    delete t._origWidth;
    delete t._origHeight;
    delete t._origUrl;
    saveLibraryMeta();
    renderPlaylist();
    if (wasCurrent) loadTrack(i, wasPlaying);
    showToast(`"${t.title}" reverted to video`);
  }

  // Small bridge for the media-player layout (Home screen).
  window.__ppApi = {
    tracks: () => tracks,
    // PressPod's tools (pp-pod-tools.js): change one tag, take a song out of the library
    editTrack: (i, key, value) => {
      const t = tracks[i], v = String(value || '').trim(); if (!t || (!v && (key === 'title' || key === 'artist'))) return false;
      t[key] = v; saveLibraryMeta(); renderPlaylist();
      if (i === currentIndex){ npTitleTrack.textContent = t.title; npArtist.textContent = t.artist; document.title = `${t.title} · Player`; updateMediaSession(); }
      return true;
    },
    removeTrack: i => { if (tracks[i]) removeTrack(i); },
    // Home's Folders and New widgets: where each file sits, and what waits in New on this phone
    trackFolder: t => ppTrackFolder(t),
    // The Library as it is set right now, for PressPod. key null: its list, or its groups when it is browsed by album, artist...;
    // a group's key: that group's tracks. queue is what a tap plays on through, as in the Library itself.
    library: key => {
      const l = ppLibraryNow(key);
      if (l.br && l.key == null) return { list: [], queue: [], groups: key == null ? ppShownGroups(ppBuildGroups(l.list, l.br.mode)).map(g => ({ key: g.key, name: g.name })) : [] };
      return { list: l.list, queue: l.context, sort: l.sort, groups: null };
    },
    libraryVersion: () => ppListVer,   // another number: ask again
    found: () => ppFoundList(),
    openFound: () => ppFoundShow(),
    takeFound: entries => ppFoundTake(entries, true),   // add these to the library
    playlists: () => playlists,
    pickPlaylistThumb: id => pickPlaylistThumb(id),
    clearPlaylistThumb: id => clearPlaylistThumb(id),
    editPlaylists: (ids, done) => openBatchPlaylistMenu(ids, done),   // batch playlist editing (Playlists page > Select)
    currentIndex: () => currentIndex,
    media: () => media(),   // the player that has the song (its clock)
    shufflePlaylist: id => shufflePlaylistOrder(id),
    makeShuffledPlaylist: id => makeShuffledPlaylist(id || null),
    playShuffled: id => playShuffledOnce(id || null),
    orderFor: (idxs, plId) => orderIndicesForPlaylist(idxs, playlists.find(p => p.id === plId)),
    gestureActions: () => GESTURE_ACTIONS,
    applyPlaylistStyle: el => applyStyleTo(el, uiCustomization.playlist),
    clearStyle: el => { clearCustomStyle(el); el.classList.remove('custom-bg-active', 'ppxp-anim-bg'); },
    // The song buttons on the Home playlist page
    trackAction: (act, i, anchor, plId) => {
      if (!tracks[i]) return;
      if (act === 'trk-pl') openTrackPlPopover(anchor, i);
      else if (act === 'trk-thumb') openThumbnailModal(i);
      else if (act === 'trk-edit') openTrackEditPopover(anchor, i);
      else if (act === 'trk-conv') convertToMp3(i);
      else if (act === 'trk-rm'){ if (plId) removeTrackFromPlaylist(i, plId); }
    },
    // the song that is on plays on; this list is what follows it (PressPod: the same song picked from another list)
    playFrom: queue => { playQueue = queueCtxArr = queue; shuffleOrder = []; playingQueued = false; queueAnchorId = null; detectQueuePlaylist(); saveUserQueue(); },
    play: (i, queue) => { playQueue = queue; shuffleOrder = []; loadTrack(i, true); },
    pause: () => { if (isPlaying) togglePlay(); },   // the stem checker pauses the song while its clips are played
    // Edit layout (pp-widgets-layout.js): move a song in the Library list, as its drag handle does. False when the
    // list can't be reordered right now (sorted, searching, a browse view or split tracks).
    moveTrack: (from, target, after) => {
      if (from === target || !playlistEl.querySelector('.track-drag-handle') || !dragScopeIndices.includes(from) || !dragScopeIndices.includes(target)) return false;
      if (dragScopePlaylist) reorderWithinPlaylist(from, target, after, dragScopePlaylist); else reorderTrack(from, target, after);
      return true;
    },
    // ... and a playlist on the Playlists page
    movePlaylist: (id, targetId, after) => {
      const from = playlists.findIndex(p => p.id === id); if (from < 0 || id === targetId) return false;
      const [pl] = playlists.splice(from, 1); let to = playlists.findIndex(p => p.id === targetId);
      if (to < 0){ playlists.splice(from, 0, pl); return false; }
      playlists.splice(after ? to + 1 : to, 0, pl);
      savePlaylists(); renderPlaylistViewSelect(); renderPlaylist();
      return true;
    },
    detailedMode: () => !!detailedPlaylistMode,
    redrawList: () => { if (tracks.length) renderPlaylist(); },
    // Hearts (pp-own.js): a playlist called Liked songs, made with the first one. Its id is kept, so it can be renamed.
    liked: t => { let id = ''; try { id = localStorage.getItem('ppLikedPl') || ''; } catch(e){} return !!id && (t.playlistIds || []).includes(id); },
    like: i => {
      const t = tracks[i]; if (!t) return false;
      let id = ''; try { id = localStorage.getItem('ppLikedPl') || ''; } catch(e){}
      if (!playlists.some(p => p.id === id)){ id = createPlaylist('Liked songs').id; try { localStorage.setItem('ppLikedPl', id); } catch(e){} }
      toggleTrackInPlaylist(i, id);
      return t.playlistIds.includes(id);
    },
