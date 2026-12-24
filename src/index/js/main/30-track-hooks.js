  // ----- Per-track hook + live updates -----
  function ppOnTrackLoaded(t){
    if (!t) return;
    ppLoadLyricsFor(t);
    if (!t.rgDone) ppLoadReplayGain(t);
    ppLoadChapters(t).then(() => { if (tracks[currentIndex] === t && ppPanel.classList.contains('open')) ppRenderChapters(); });
    if (ppPanel.classList.contains('open')){ ppRenderBookmarks(); ppRenderChapters(); }
  }
  let ppLastChap = -2;
  function ppTick(e){
    if (!ppPanel.classList.contains('open') || e.target !== media()) return;
    ppEl('bm-now').textContent = fmtTime(media().currentTime || 0);
    const t = tracks[currentIndex], a = ppActiveChapter(t);
    if (a !== ppLastChap){ ppLastChap = a; ppEl('ch-list').querySelectorAll('.pp-item').forEach((r, i) => r.classList.toggle('active', i === a)); }
  }
  audioEl.addEventListener('timeupdate', ppTick);
  videoEl.addEventListener('timeupdate', ppTick);
  // where the playing song is, in seconds (games that follow its beat read it; -1 when unknown)
  window.__ppSongPos = () => { try { const m = media(); return m && isFinite(m.currentTime) ? m.currentTime : -1; } catch(e){ return -1; } };
  window.__ppLyrics = {
    has: (dbId) => !!ppJson(PP_LRC_KEY)[dbId],
    now: () => ppLrcNow,
    version: () => ppLrcVersion,
    get: (dbId) => ppJson(PP_LRC_KEY)[dbId] || '',
    set: (dbId, lrc) => { ppStoreLyrics(dbId, lrc); const t = tracks[currentIndex]; if (t && t.dbId === dbId) ppLoadLyricsFor(t); }
  };

})();

