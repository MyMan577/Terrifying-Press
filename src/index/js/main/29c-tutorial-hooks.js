  // ---------- Tutorial hooks (pp-tutorial.js) ----------
  // The tour practises on Bloopy's demo songs: tracks marked _tut live only in memory (never saved: saveLibraryMeta skips
  // them, and no bytes go to the database), so a reload or a crash mid-tour leaves the library exactly as it was.
  // While a chapter runs, the user's own tracks can be hidden from the Library list (renderPlaylist asks ppTutKeep);
  // one of them can be "revealed" by searching for it (Chapter 1's find-your-song step).
  let ppTutHide = false, ppTutReveal = null;
  function ppTutKeep(t){
    if (!ppTutHide || t._tut) return true;
    return !!(ppTutReveal && t.dbId === ppTutReveal && trackSearchQuery.length > 0);
  }
  window.__ppTut = {
    // list: [{ blob, title, artist, album, genre, year, duration, art (Blob|null), kind }]
    addDemo(list){
      const added = [];
      list.forEach((d, n) => {
        const kind = d.kind || 'audio';
        const t = {
          dbId: 'tut_' + n + '_' + Date.now().toString(36), url: d.url || (d.url = URL.createObjectURL(d.blob)), kind,
          ext: kind === 'video' ? 'webm' : 'wav', title: d.title, artist: d.artist, album: d.album || '', genre: d.genre || '',
          year: d.year || null, duration: d.duration || null, artUrl: d.art ? (d.artUrl || (d.artUrl = URL.createObjectURL(d.art))) : null, artDbId: null,
          size: d.blob.size, width: d.width || null, height: d.height || null, fileName: d.title + (kind === 'video' ? '.webm' : '.wav'),
          folder: 'Bloopy', playlistIds: [], _tut: true
        };
        tracks.push(t); added.push(t);
      });
      renderPlaylist(); renderPlaylistsManager();
      return added.map(t => t.dbId);
    },
    removeDemo(){
      // The demo songs' blob URLs are made once and reused by every chapter (the player or a cover may still point at
      // one), so removeTrack must not revoke them: it gets blanks to revoke instead.
      for (let i = tracks.length - 1; i >= 0; i--) if (tracks[i]._tut){ tracks[i].url = ''; tracks[i].artUrl = null; removeTrack(i, true); }
      saveLibraryMeta(); renderPlaylist(); renderPlaylistsManager();
    },
    hideReal(on, revealDbId){
      ppTutHide = !!on; ppTutReveal = on ? (revealDbId || null) : null;
      renderPlaylist();
    },
    hasDemo: () => tracks.some(t => t._tut),
    realTracks: () => tracks.filter(t => !t._tut && !t.stem),
    indexOf: dbId => tracks.findIndex(t => t.dbId === dbId),
    search(q){ trackSearchInput.value = q || ''; trackSearchInput.dispatchEvent(new Event('input', { bubbles: true })); },
    searchQuery: () => trackSearchQuery,
    selectMode: () => selectMode,
    exitSelect(){ if (selectMode) exitSelectMode(); },
    enterSelect(dbId){   // "Do it" on Hold a song: select mode on that song, as a long-press would
      const i = tracks.findIndex(t => t.dbId === dbId); if (i < 0 || selectMode) return;
      const row = playlistEl.querySelector('.track[data-drag-idx="' + i + '"]'); if (row) enterSelectMode(tracks[i], row);
    },
    render: () => renderPlaylist()
  };
