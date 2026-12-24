  // ---------- Song info (Player Menu > Song info, or its quick bar pill) ----------
  // Everything known about the playing song in one panel: its tags, length and quality, the file, and how often it was
  // played. The pen turns the tags into fields; Save keeps them in the library (the file itself is not rewritten).
  (function(){
    const btn = document.getElementById('song-info-btn');
    if (!btn) return;
    const ov = document.createElement('div');
    ov.id = 'song-info-overlay';
    ov.innerHTML = '<div id="song-info-panel" role="dialog" aria-modal="true" aria-labelledby="song-info-name">' +
      '<div class="si-head"><div class="si-art"></div><div class="si-names"><div id="song-info-name"></div><div class="si-sub"></div></div>' +
      '<button type="button" class="si-icon" id="song-info-edit" title="Edit the tags" aria-label="Edit the tags"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg></button>' +
      '<button type="button" class="si-icon" id="song-info-close" aria-label="Close">&times;</button></div>' +
      '<div class="si-body"></div>' +
      '<div class="si-foot" hidden><button type="button" id="song-info-cancel">Cancel</button><button type="button" id="song-info-save">Save</button></div>' +
      '</div>';
    document.body.appendChild(ov);
    const panel = ov.querySelector('#song-info-panel'), bodyEl = ov.querySelector('.si-body'), foot = ov.querySelector('.si-foot');
    const editBtn = ov.querySelector('#song-info-edit');
    let idx = -1, editing = false, native = null;

    const EDIT = [['title', 'Title'], ['artist', 'Artist'], ['album', 'Album'], ['albumArtist', 'Album artist'], ['composer', 'Composer'], ['genre', 'Genre'], ['year', 'Year'], ['trackNo', 'Track number'], ['disc', 'Disc']];
    const CODEC = { 'audio/flac': 'FLAC', 'audio/mpeg': 'MP3', 'audio/mp4a-latm': 'AAC', 'audio/opus': 'Opus', 'audio/vorbis': 'Vorbis', 'audio/raw': 'PCM',
      'audio/alac': 'ALAC', 'audio/ac3': 'Dolby Digital', 'audio/eac3': 'Dolby Digital Plus', 'audio/vnd.dts': 'DTS', 'audio/true-hd': 'Dolby TrueHD' };
    const khz = r => (r % 1000 === 0 ? r / 1000 : (r / 1000).toFixed(1)) + ' kHz';
    const chans = c => c === 1 ? 'Mono' : c === 2 ? 'Stereo' : c === 6 ? '5.1 surround' : c === 8 ? '7.1 surround' : c + ' channels';
    const long = s => { s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return h ? h + ':' + String(m).padStart(2, '0') + ':' + String(x).padStart(2, '0') : m + ':' + String(x).padStart(2, '0'); };
    const spent = ms => { const m = Math.round(ms / 60000); return m < 1 ? 'under a minute' : m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min'; };
    const when = ms => { try { return new Date(ms).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }); } catch(e){ return ''; } };
    function addedAt(t){
      const m = /^m_(\d{12,})_/.exec(t.dbId || ''), n = /^n_([0-9a-z]+)_/.exec(t.dbId || '');
      const ms = m ? +m[1] : n ? parseInt(n[1], 36) : 0;
      return ms > 1e12 && ms < Date.now() + 864e5 ? ms : 0;
    }
    function plays(t){
      try { const p = (JSON.parse(localStorage.getItem('pppSaveV1')) || {}).trackPlays || {}; return p[t.dbId] || null; } catch(e){ return null; }
    }
    function lengthOf(t){
      let d = t.duration || 0;
      if (idx === currentIndex){ const el = t.kind === 'video' ? videoEl : audioEl; if (el && isFinite(el.duration) && el.duration > 0) d = el.duration; }
      if (t.cueEnd != null && t.cueStart != null) d = t.cueEnd - t.cueStart;
      return d;
    }
    function quality(t){
      if (t.kind !== 'video' || !t.height) return '';
      const h = Math.min(t.width || t.height, t.height), lbl = h >= 2100 ? ' (4K)' : h >= 1400 ? ' (1440p)' : h >= 1060 ? ' (Full HD)' : h >= 700 ? ' (HD)' : '';
      return (t.width ? t.width + ' × ' : '') + t.height + lbl;
    }
    function where(t){
      let p = t.nativeUri || t.remoteUrl || '';
      try { p = decodeURIComponent(p); } catch(e){}
      p = p.replace(/^file:\/\//, '');
      const m = /\/tree\/[^/]+\/document\/[^:]+:(.*)$/.exec(p) || /\/document\/[^:]+:(.*)$/.exec(p);   // a picked file: show its path on the phone
      return m ? m[1] : p;
    }

    function row(k, v, wide){ return v || v === 0 ? '<div class="si-row' + (wide ? ' si-wide' : '') + '"><span>' + escapeHtml(k) + '</span><b>' + escapeHtml(String(v)) + '</b></div>' : ''; }
    function section(name, rows){ rows = rows.filter(Boolean).join(''); return rows ? '<div class="si-sec"><div class="si-sec-n">' + name + '</div>' + rows + '</div>' : ''; }

    function render(){
      const t = tracks[idx];
      if (!t){ bodyEl.innerHTML = '<div class="si-empty">Play something to see its details.</div>'; editBtn.hidden = true; return; }
      editBtn.hidden = false;
      const art = ov.querySelector('.si-art');
      art.innerHTML = t.artUrl ? '<img alt="" src="' + escapeHtml(t.artUrl) + '">' : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>';
      ov.querySelector('#song-info-name').textContent = t.title || 'Untitled';
      ov.querySelector('.si-sub').textContent = [t.artist, t.album].filter(x => x && x !== 'Unknown artist').join(' · ');
      foot.hidden = !editing;
      panel.classList.toggle('editing', editing);
      if (editing){
        bodyEl.innerHTML = '<div class="si-sec"><div class="si-sec-n">Edit</div>' + EDIT.map(([k, l]) =>
          '<label class="si-field"><span>' + l + '</span><input type="' + (k === 'title' || k === 'artist' || k === 'album' || k === 'genre' ? 'text' : 'number') + '" data-k="' + k + '" maxlength="200" inputmode="' + (k === 'title' || k === 'artist' || k === 'album' || k === 'genre' ? 'text' : 'numeric') + '"></label>').join('') +
          '<p class="si-note">Saved in your library. The file itself is not changed.</p></div>';
        bodyEl.querySelectorAll('input').forEach(inp => { const v = t[inp.dataset.k]; inp.value = v == null || (inp.dataset.k === 'artist' && v === 'Unknown artist') ? '' : v; });
        const first = bodyEl.querySelector('input'); if (first) first.focus();
        return;
      }
      const d = lengthOf(t), ext = (t.ext || '').toUpperCase(), n = native && native.mime ? native : null;
      const kbps = n && n.bitrate ? Math.round(n.bitrate / 1000) : (t.size && d > 0 ? Math.round(t.size * 8 / d / 1000) : 0);
      const pl = plays(t), added = addedAt(t);
      const lists = (t.playlistIds || []).map(id => (playlists.find(p => p.id === id) || {}).name).filter(Boolean);
      const libN = tracks.filter(x => !x.stem).length, libPos = tracks.filter((x, i) => !x.stem && i <= idx).length;
      bodyEl.innerHTML =
        section('Song', [row('Title', t.title), row('Artist', t.artist && t.artist !== 'Unknown artist' && t.artist !== 'Video' ? t.artist : ''), row('Album', t.album), row('Album artist', t.albumArtist), row('Composer', t.composer),
          row('Genre', t.genre), row('Year', t.year), row('Track', t.trackNo ? t.trackNo + (t.disc ? ' (disc ' + t.disc + ')' : '') : ''),
          row('Split from', t.stem ? (t.stemSrc || 'a song') : '')]) +
        section('Sound & picture', [row('Type', t.kind === 'video' ? 'Video' : 'Audio'), row('Length', d > 0 ? long(d) : ''),
          row('Format', n ? (CODEC[n.mime] || String(n.mime).replace(/^audio\//, '').toUpperCase()) + (ext ? ' in .' + ext.toLowerCase() : '') : ext),
          row('Resolution', quality(t)), row('Aspect', t.kind === 'video' && t.width && t.height ? (t.width / t.height).toFixed(2) + ' : 1' : ''),
          row('Sample rate', n && n.rate ? khz(n.rate) : ''), row('Bit depth', n && n.bits ? n.bits + '-bit' + (n.bits >= 24 || n.rate > 48000 ? ' (hi-res)' : '') : ''),
          row('Channels', n && n.ch ? chans(n.ch) : ''), row('Bitrate', kbps ? kbps.toLocaleString() + ' kbps' + (n && n.bitrate ? '' : ' (average)') : ''),
          row('Decoder', n && n.decoder ? n.decoder : '')]) +
        section('File', [row('Name', t.fileName), row('Size', t.size ? formatBytes(t.size) : ''), row('Folder', t.folder), row('Where', where(t), true),
          row('Added', added ? when(added) : ''), row('Playlists', lists.join(', ')), row('In library', libN ? libPos + ' of ' + libN : ''),
          '<button type="button" class="si-dl" id="song-info-download">Download track</button>', window.PPLooks ? '<button type="button" class="si-dl" id="song-info-look">A look for this song</button>' : '']) +
        section('Listening', [row('Plays', pl && pl.count ? pl.count.toLocaleString() : 'Not yet'), row('Time listened', pl && pl.totalMs ? spent(pl.totalMs) : ''),
          row('Last played', pl && pl.lastPlayed ? when(pl.lastPlayed) : '')]);
    }

    function open(){
      idx = currentIndex; editing = false; native = null;
      if (typeof closeMenu === 'function') closeMenu();
      ov.classList.add('open');
      render();
      const P = window.PPNative;
      if (idx !== -1 && P && P.enabled && P.audioInfo && P.active && P.active()){
        const at = idx;
        P.audioInfo().then(i => { if (at === idx && ov.classList.contains('open')){ native = i; if (!editing) render(); } }).catch(() => {});
      }
    }
    function close(){ ov.classList.remove('open'); editing = false; }
    function save(){
      const t = tracks[idx];
      if (!t){ close(); return; }
      bodyEl.querySelectorAll('input[data-k]').forEach(inp => {
        const k = inp.dataset.k, v = inp.value.trim();
        if (k === 'title'){ if (v) t.title = v; return; }
        if (k === 'artist'){ t.artist = v || (t.kind === 'video' ? 'Video' : 'Unknown artist'); return; }
        if (k === 'year' || k === 'trackNo' || k === 'disc'){ const x = parseInt(v, 10); t[k] = x > 0 ? x : null; return; }
        t[k] = v;
      });
      saveLibraryMeta();
      renderPlaylist();
      if (idx === currentIndex){
        npTitleTrack.textContent = t.title;
        npArtist.textContent = t.artist;
        document.title = `${t.title} · Player`;
        requestAnimationFrame(() => setupMarquee(npTitle));
        updateMediaSession();
      }
      editing = false; render();
      showToast('Saved');
    }
    btn.addEventListener('click', open);
    ov.querySelector('#song-info-close').addEventListener('click', close);
    ov.querySelector('#song-info-cancel').addEventListener('click', () => { editing = false; render(); });
    ov.querySelector('#song-info-save').addEventListener('click', save);
    bodyEl.addEventListener('click', (e) => { if (e.target.closest('#song-info-download')) window.ppDownloadTrack(tracks[idx]); });
    bodyEl.addEventListener('click', (e) => { if (e.target.closest('#song-info-look')){ const t = tracks[idx]; close(); window.PPLooks.make(t); } });
    editBtn.addEventListener('click', () => { editing = !editing; render(); });
    ov.addEventListener('click', (e) => { if (e.target === ov) close(); });
    bodyEl.addEventListener('keydown', (e) => { if (e.key === 'Enter' && editing) save(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && ov.classList.contains('open')){ if (editing){ editing = false; render(); } else close(); } });
    // a new song while it is open: show that one (unless the tags are being edited)
    [audioEl, videoEl].forEach(el => el.addEventListener('loadedmetadata', () => {
      if (ov.classList.contains('open') && !editing && currentIndex !== -1){ const was = idx; idx = currentIndex; if (was !== idx) native = null; render(); }
    }));
    window.ppSongInfo = open;
  })();
