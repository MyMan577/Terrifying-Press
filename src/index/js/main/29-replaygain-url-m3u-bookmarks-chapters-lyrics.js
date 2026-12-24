  // =====================================================================
  // Extras: M3U export/import, bookmarks, LRC lyrics, ReplayGain, Open URL,
  // chapters. Everything below is self-contained and hooks into the player
  // through ppOnTrackLoaded / rgFactor / ppApplyCors (called from loadTrack
  // and the audio graph).
  // =====================================================================
  const PP_BM_KEY = 'playerBookmarksV1', PP_LRC_KEY = 'playerLyricsV1', PP_RG_KEY = 'playerReplayGainOn';
  const ppJson = (k) => { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch(e){ return {}; } };
  const ppSave = (k, o) => { try { localStorage.setItem(k, JSON.stringify(o)); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); } };
  const ppEl = (id) => document.getElementById(id);
  const ppToast = (m) => { try { showToast(m); } catch(e){} };
  var rgEnabled = localStorage.getItem(PP_RG_KEY) !== '0';
  var ppLrc = [], ppLrcText = '', ppLrcIdx = -1, ppLrcRaf = 0, ppLrcKey = '';

  // ----- ReplayGain -----
  function rgFactor(){
    const t = (typeof currentIndex === 'number') ? tracks[currentIndex] : null;
    return (rgEnabled && t && t.rgGain) ? t.rgGain : 1;
  }
  async function ppLoadReplayGain(t){
    if (t.rgDone || t.remoteUrl) return;
    t.rgDone = true;
    try {
      const blob = await (await fetch(t.url)).blob();
      const dec = new TextDecoder('latin1');
      const head = dec.decode(await blob.slice(0, 4194304).arrayBuffer());
      const tail = blob.size > 4194304 ? dec.decode(await blob.slice(Math.max(0, blob.size - 262144)).arrayBuffer()) : '';
      const txt = (head + tail).replace(/\0/g, '');
      const num = (k) => { const m = txt.match(new RegExp(k + '[^\\d+-]{0,14}([-+]?\\d+(?:\\.\\d+)?)', 'i')); return m ? parseFloat(m[1]) : null; };
      let gain = num('replaygain_track_gain');
      if (gain == null) gain = num('replaygain_album_gain');
      const peak = num('replaygain_track_peak');
      if (gain != null && isFinite(gain)){
        let lin = Math.pow(10, gain / 20);
        if (peak > 0) lin = Math.min(lin, 1 / peak);   // never push a known peak past full scale
        t.rgGain = lin;
        if (tracks[currentIndex] === t) applyTrackBoostToCurrentGraph();
      }
    } catch(e){ /* unreadable: leave the track untouched */ }
  }
  ppEl('rg-toggle').checked = rgEnabled;
  ppEl('rg-toggle').addEventListener('change', (e) => {
    rgEnabled = e.target.checked;
    try { localStorage.setItem(PP_RG_KEY, rgEnabled ? '1' : '0'); } catch(err){ if (typeof ppCaught === "function") ppCaught(err); }
    const t = tracks[currentIndex];
    if (rgEnabled && t && !t.rgDone) ppLoadReplayGain(t); else if (currentIndex !== -1) applyTrackBoostToCurrentGraph();
  });

  // ----- Open URL -----
  function ppApplyCors(el, t){
    // Streams need CORS for the EQ/FX chain (Web Audio outputs silence for
    // cross-origin media without it), so ask for it up front.
    if (t.remoteUrl) el.crossOrigin = 'anonymous'; else el.removeAttribute('crossorigin');
  }
  // Web links, streams (HLS, DASH, RTSP, RTMP, MMS...) and network-share files (SMB, FTP, SFTP, NFS) all become
  // "remote" tracks. ExoPlayer plays what it can; the VLC engine takes the rest (see 29b).
  const PP_REMOTE_SCHEMES = /^(https?|rtsps?|rtmps?|mms|mmsh|smb|ftps?|sftp|nfs|udp|rtp|srt|upnp):$/i;
  const PP_VIDEO_EXT = /^(mp4|webm|mov|m4v|ogv|mkv|avi|wmv|asf|flv|f4v|mpg|mpeg|m2v|ts|m2ts|mts|vob|3gp|3g2|rm|rmvb|divx|xvid|ogm|mxf|dv|wtv|iso|mpd|ism|m3u8)$/;
  function ppAddRemote(href, title, kindHint){
    let u; try { u = new URL(href); } catch(e){ return -1; }
    if (!PP_REMOTE_SCHEMES.test(u.protocol)) return -1;
    let name = u.hostname;
    try { name = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() || u.hostname); } catch(e){}
    if (/\/manifest$/i.test(u.pathname)) name = u.hostname + ' (Smooth Streaming)';
    const ext = ((name.match(/\.([a-z0-9]+)$/i) || [,''])[1] || '').toLowerCase();
    // Live camera / TV protocols carry video; for a bare HLS/DASH link video is the better guess (it still plays sound).
    const kind = kindHint || (PP_VIDEO_EXT.test(ext) || /^(rtsps?|rtmps?|mms|mmsh|udp|rtp|srt):$/i.test(u.protocol) ? 'video' : 'audio');
    const track = {
      dbId: 'u_' + Date.now() + '_' + Math.random().toString(36).slice(2, 9),
      url: u.href, remoteUrl: u.href, kind, ext: ext || (kind === 'video' ? 'mp4' : 'mp3'),
      title: (title || name.replace(/\.[^/.]+$/, '')), artist: 'Stream', duration: null,
      artUrl: null, artDbId: null, size: null, width: null, height: null, fileName: name,
      playlistIds: userPlaylistViewId() ? [userPlaylistViewId()] : []
    };
    tracks.push(track);
    if (kind === 'audio' && /^https?:$/.test(u.protocol)) probeAudioDuration(track).then(() => { saveLibraryMeta(); renderPlaylist(); }).catch(() => {});
    return tracks.length - 1;
  }
  function ppOpenUrl(){
    const href = (prompt('Paste a link to a file or stream: http(s), HLS (.m3u8), DASH (.mpd), rtsp, rtmp, mms, or a share (smb, ftp, sftp, nfs):') || '').trim();
    if (!href) return;
    const idx = ppAddRemote(href);
    if (idx < 0){ ppToast("That doesn't look like a link Press Play can open."); return; }
    saveLibraryMeta(); renderPlaylist(); renderPlaylistViewSelect(); renderPlaylistsManager();
    loadTrack(idx, true);
  }
  function ppStreamError(e){
    if (ppVlcOnWebError(e)) return;          // the VLC engine is taking it over (29b)
    const t = tracks[currentIndex];
    if (t && t.remoteUrl && e.target === media())
      ppToast("Couldn't play this link. It may not be a direct media file, or the server doesn't allow cross-origin audio (needed for the EQ and effects).");
  }
  audioEl.addEventListener('error', ppStreamError);
  videoEl.addEventListener('error', ppStreamError);

  // ----- M3U export / import -----
  function ppExportM3U(){
    let idxs = tracks.map((_, i) => i).filter(i => !tracks[i].stem), name = 'All tracks';
    if (activePlaylistView === STEMS_VIEW){ idxs = tracks.map((_, i) => i).filter(i => tracks[i].stem); name = 'Split tracks'; }
    else if (detailedPlaylistMode && activePlaylistView !== '__all__'){
      const pl = playlists.find(p => p.id === activePlaylistView);
      if (pl){ idxs = orderIndicesForPlaylist(idxs.filter(i => (tracks[i].playlistIds || []).includes(pl.id)), pl); name = pl.name; }
    }
    if (!idxs.length){ ppToast('Nothing to export yet.'); return; }
    const lines = ['#EXTM3U'];
    idxs.forEach(i => {
      const t = tracks[i], d = Math.round(t.duration || 0);
      const who = (t.artist && !/^(Unknown artist|Video|Stream)$/.test(t.artist)) ? t.artist + ' - ' : '';
      lines.push('#EXTINF:' + (d > 0 ? d : -1) + ',' + who + t.title);
      lines.push(t.remoteUrl || t.fileName || (t.title + '.' + t.ext));
    });
    const blob = new Blob([lines.join('\n') + '\n'], { type: 'audio/x-mpegurl;charset=utf-8' });
    window.ppSaveBlob(blob, name.replace(/[\\/:*?"<>|]+/g, '_') + '.m3u8');
    ppToast('Exported ' + idxs.length + ' track' + (idxs.length === 1 ? '' : 's') + ' to M3U.');
  }
  // ----- Playlist import: M3U / M3U8, PLS, XSPF, and CUE sheets -----
  const ppPlBase = (s) => { s = String(s).replace(/^file:\/\/\/?/i, ''); try { s = decodeURIComponent(s); } catch(e){} return s.split(/[\\/]/).pop().toLowerCase(); };
  const ppPlStripExt = (s) => s.replace(/\.[^.]+$/, '');
  const ppIsLink = (p) => /^[a-z][a-z0-9+.-]*:\/\//i.test(p) && !/^file:/i.test(p);
  /** The library track a playlist line points at (by file name, then by name without extension, then by title). */
  function ppFindByName(p, used){
    const b = ppPlBase(p), nb = ppPlStripExt(b);
    let idx = tracks.findIndex((t, i) => !used.has(i) && !t.cueOf && ((t.fileName || '').toLowerCase() === b || (t.title + '.' + t.ext).toLowerCase() === b));
    if (idx < 0) idx = tracks.findIndex((t, i) => !used.has(i) && !t.cueOf && (ppPlStripExt((t.fileName || '').toLowerCase()) === nb || (t.title || '').toLowerCase() === nb));
    return idx;
  }
  /** [{loc, title}] from the text of an M3U, PLS or XSPF file. */
  function ppParsePlaylist(name, text){
    const out = [];
    if (/\.pls$/i.test(name) || /^\s*\[playlist\]/i.test(text)){
      const files = {}, titles = {};
      text.split(/\r?\n/).forEach(l => {
        let m = /^\s*File(\d+)\s*=\s*(.+?)\s*$/i.exec(l); if (m){ files[m[1]] = m[2]; return; }
        m = /^\s*Title(\d+)\s*=\s*(.+?)\s*$/i.exec(l); if (m) titles[m[1]] = m[2];
      });
      Object.keys(files).sort((a, b) => a - b).forEach(k => out.push({ loc: files[k], title: titles[k] || '' }));
      return out;
    }
    if (/\.xspf$/i.test(name) || /<playlist[^>]+xspf/i.test(text)){
      const doc = new DOMParser().parseFromString(text, 'application/xml');
      doc.querySelectorAll('track').forEach(tr => {
        const loc = tr.querySelector('location'), ti = tr.querySelector('title'), cr = tr.querySelector('creator');
        if (loc && loc.textContent.trim()) out.push({ loc: loc.textContent.trim(), title: ti ? ti.textContent.trim() : '', artist: cr ? cr.textContent.trim() : '' });
      });
      return out;
    }
    let pending = '';
    text.split(/\r?\n/).forEach(raw => {
      const line = raw.trim();
      if (!line) return;
      if (/^#EXTINF:/i.test(line)){ pending = line.replace(/^#EXTINF:[^,]*,?/i, '').trim(); return; }
      if (line[0] === '#') return;
      out.push({ loc: line, title: pending }); pending = '';
    });
    return out;
  }
  async function ppImportPlaylist(file){
    const text = (await file.text()).replace(/^﻿/, '');
    if (/\.cue$/i.test(file.name) || (/^\s*(REM|PERFORMER|TITLE|FILE)\b/im.test(text) && /^\s*TRACK\s+\d+\s+AUDIO/im.test(text))) return ppImportCue(file.name, text);
    const entries = ppParsePlaylist(file.name, text);
    const used = new Set(), matched = [];
    let missing = 0;
    entries.forEach(e => {
      const p = e.loc;
      if (ppIsLink(p)){                     // web radio, streams, network shares
        const ex = tracks.findIndex(t => t.remoteUrl === p);
        const idx = ex >= 0 ? ex : ppAddRemote(p, e.title ? e.title.replace(/^.* - /, '') || e.title : undefined);
        if (idx >= 0 && ex < 0 && e.artist) tracks[idx].artist = e.artist;
        if (idx >= 0 && !used.has(idx)){ used.add(idx); matched.push(idx); } else if (idx < 0) missing++;
        return;
      }
      const idx = ppFindByName(p, used);
      if (idx < 0){ missing++; return; }
      used.add(idx); matched.push(idx);
    });
    if (!matched.length){ ppToast('No tracks in that playlist matched the library. Add the files first, then import again.'); return; }
    ppMakePlaylist(file.name.replace(/\.(m3u8?|pls|xspf|txt)$/i, '') || 'Imported playlist', matched,
      'Imported "%s": ' + matched.length + ' matched' + (missing ? ', ' + missing + ' not found in the library.' : '.'));
  }
  function ppMakePlaylist(name, idxs, msg){
    const tg = ppEl('detailed-mode-toggle');
    if (tg && tg.checked){ tg.checked = false; tg.dispatchEvent(new Event('change', { bubbles: true })); }
    const pl = { id: 'pl_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8), name };
    playlists.push(pl);
    idxs.forEach(i => { const t = tracks[i]; t.playlistIds = t.playlistIds || []; if (!t.playlistIds.includes(pl.id)) t.playlistIds.push(pl.id); });
    pl.order = idxs.map(i => tracks[i].dbId);
    savePlaylists(); saveLibraryMeta();
    renderPlaylistsManager(); renderPlaylistViewSelect();
    const sel = ppEl('playlist-view-select');
    if (sel){ sel.value = pl.id; sel.dispatchEvent(new Event('change', { bubbles: true })); }
    renderPlaylist();
    ppToast(msg.replace('%s', pl.name));
  }

  /**
   * A CUE sheet splits a whole-album file (one big FLAC / APE / WAV) into its songs. Each song becomes its own
   * library track that plays just its stretch of the album file (the native player clips it), with the sheet's titles.
   * The album file must already be in the library.
   */
  async function ppImportCue(name, text){
    const q = (s) => String(s || '').trim().replace(/^"(.*)"$/, '$1');
    const time = (s) => { const m = /(\d+):(\d+):(\d+)/.exec(s || ''); return m ? (+m[1]) * 60 + (+m[2]) + (+m[3]) / 75 : null; };
    const album = { title: '', performer: '', date: '', genre: '' }, files = [];
    let file = null, tr = null;
    text.split(/\r?\n/).forEach(raw => {
      const l = raw.trim(); let m;
      if ((m = /^FILE\s+(.+?)\s+\w+$/i.exec(l)) || (m = /^FILE\s+(.+)$/i.exec(l))){ file = { name: q(m[1]), tracks: [] }; files.push(file); tr = null; return; }
      if ((m = /^TRACK\s+(\d+)\s+(\w+)/i.exec(l))){ tr = file && /AUDIO/i.test(m[2]) ? { no: +m[1], title: '', performer: '', start: null } : null; if (tr) file.tracks.push(tr); return; }
      if ((m = /^TITLE\s+(.+)$/i.exec(l))){ if (tr) tr.title = q(m[1]); else album.title = q(m[1]); return; }
      if ((m = /^PERFORMER\s+(.+)$/i.exec(l))){ if (tr) tr.performer = q(m[1]); else album.performer = q(m[1]); return; }
      if ((m = /^REM\s+DATE\s+(.+)$/i.exec(l))){ album.date = q(m[1]); return; }
      if ((m = /^REM\s+GENRE\s+(.+)$/i.exec(l))){ album.genre = q(m[1]); return; }
      if ((m = /^INDEX\s+01\s+(\S+)/i.exec(l)) && tr) tr.start = time(m[1]);
    });
    const real = files.filter(f => f.tracks.some(t => t.start != null));
    if (!real.length){ ppToast("That CUE sheet has no tracks in it."); return; }
    const used = new Set(), made = [], notFound = [];
    for (const f of real){
      const pi = ppFindByName(f.name, used);
      if (pi < 0){ notFound.push(f.name); continue; }
      const parent = tracks[pi];
      if (!parent.nativeUri && window.PPNative && PPNative.ensureLocal){ try { await PPNative.ensureLocal(parent); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); } }
      if (!parent.nativeUri){ ppToast('CUE sheets need the Android app (the album file has to be on the phone).'); return; }
      const list = f.tracks.filter(t => t.start != null).sort((a, b) => a.start - b.start);
      list.forEach((t, k) => {
        const end = k + 1 < list.length ? list[k + 1].start : (parent.duration > t.start ? parent.duration : null);
        const dbId = 'cue_' + parent.dbId + '_' + t.no;
        let idx = tracks.findIndex(x => x.dbId === dbId);
        const fields = {
          dbId, cueOf: parent.dbId, cueStart: t.start, cueEnd: end,
          nativeUri: parent.nativeUri.split('#pp-cue=')[0] + '#pp-cue=' + t.no, nativeLocal: false, nativeArt: parent.nativeArt || null,
          url: parent.url, artUrl: parent.artUrl || null, artDbId: null, kind: 'audio', ext: parent.ext, fileName: parent.fileName,
          title: t.title || ('Track ' + t.no), artist: t.performer || album.performer || parent.artist,
          album: album.title || parent.album || '', trackNo: t.no, year: album.date || parent.year || null, genre: album.genre || parent.genre || '',
          duration: end != null ? end - t.start : null, size: null, width: null, height: null, folder: parent.folder || ''
        };
        if (idx >= 0) Object.assign(tracks[idx], fields);
        else { tracks.push(Object.assign({ playlistIds: [] }, fields)); idx = tracks.length - 1; }
        made.push(idx);
      });
    }
    if (!made.length){ ppToast('Add "' + notFound[0] + '" to your library first, then import the CUE sheet again.'); return; }
    ppMakePlaylist(album.title || name.replace(/\.cue$/i, '') || 'Album', made,
      'Split "%s" into ' + made.length + ' tracks' + (notFound.length ? '. Not in the library: ' + notFound.join(', ') : '.'));
  }
  ppEl('m3u-export-btn').addEventListener('click', ppExportM3U);
  ppEl('m3u-import-btn').addEventListener('click', () => ppEl('m3u-input').click());
  ppEl('m3u-input').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) ppImportPlaylist(f); });
  const ppCloseAdd = () => { ppEl('add-dropdown').classList.remove('open'); ppEl('add-btn').classList.remove('open'); };
  ppEl('add-url-btn').addEventListener('click', () => { ppCloseAdd(); ppOpenUrl(); });
  ppEl('add-m3u-btn').addEventListener('click', () => { ppCloseAdd(); ppEl('m3u-input').click(); });

  // ----- Panel shell -----
  const ppPanel = ppEl('extras-panel');
  function ppShowTab(name){
    ppPanel.querySelectorAll('.pp-tabs [data-pt]').forEach(b => b.classList.toggle('active', b.dataset.pt === name));
    ppPanel.querySelectorAll('.pp-pane').forEach(p => p.classList.toggle('active', p.dataset.pp === name));
  }
  ppPanel.querySelectorAll('.pp-tabs [data-pt]').forEach(b => b.addEventListener('click', () => ppShowTab(b.dataset.pt)));
  function ppTogglePanel(force){
    const open = force != null ? force : !ppPanel.classList.contains('open');
    ppPanel.classList.toggle('open', open);
    if (open){ ppRenderBookmarks(); ppRenderChapters(); ppRenderLyricsPane(); }
  }
  ppEl('extras-btn').addEventListener('click', (e) => { e.stopPropagation(); ppTogglePanel(); });
  ppEl('pp-close').addEventListener('click', () => ppTogglePanel(false));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && ppPanel.classList.contains('open')) ppTogglePanel(false); });
  document.addEventListener('mousedown', (e) => {
    if (ppPanel.classList.contains('open') && !ppPanel.contains(e.target) && !ppEl('extras-btn').contains(e.target)) ppTogglePanel(false);
  });
  const ppSeek = (s) => { const m = media(); if (m && isFinite(s)) m.currentTime = Math.max(0, s); };

  // ----- Bookmarks -----
  const bmGet = (t) => (ppJson(PP_BM_KEY)[t.dbId] || []);
  function bmPut(t, list){
    const o = ppJson(PP_BM_KEY);
    if (list.length) o[t.dbId] = list; else delete o[t.dbId];
    ppSave(PP_BM_KEY, o);
  }
  function ppRenderBookmarks(){
    const box = ppEl('bm-list'), t = tracks[currentIndex];
    ppEl('bm-add').disabled = !t;
    ppEl('bm-now').textContent = fmtTime(media().currentTime || 0);
    if (!t){ box.innerHTML = '<div class="pp-empty">Play a track to add bookmarks.</div>'; return; }
    const list = bmGet(t);
    if (!list.length){ box.innerHTML = '<div class="pp-empty">No bookmarks for this track yet. Tap the button above to save the current position.</div>'; return; }
    box.innerHTML = '';
    list.forEach((b, i) => {
      const row = document.createElement('div'); row.className = 'pp-item';
      row.innerHTML = '<span class="pp-time"></span><span class="pp-text" title="Tap to jump · double-click to rename"></span><button class="pp-del" aria-label="Delete bookmark">×</button>';
      row.querySelector('.pp-time').textContent = fmtTime(b.t);
      row.querySelector('.pp-text').textContent = b.label;
      row.addEventListener('click', () => ppSeek(b.t));
      row.querySelector('.pp-text').addEventListener('dblclick', (e) => {
        e.stopPropagation();
        const n = prompt('Bookmark name:', b.label);
        if (n != null && n.trim()){ b.label = n.trim().slice(0, 60); bmPut(t, list); ppRenderBookmarks(); }
      });
      row.querySelector('.pp-del').addEventListener('click', (e) => { e.stopPropagation(); list.splice(i, 1); bmPut(t, list); ppRenderBookmarks(); });
      box.appendChild(row);
    });
  }
  ppEl('bm-add').addEventListener('click', () => {
    const t = tracks[currentIndex]; if (!t) return;
    const list = bmGet(t), at = Math.round((media().currentTime || 0) * 10) / 10;
    list.push({ t: at, label: 'Bookmark ' + (list.length + 1) });
    list.sort((a, b) => a.t - b.t);
    bmPut(t, list); ppRenderBookmarks(); ppToast('Bookmarked ' + fmtTime(at));
  });

  // The playing song's bookmarks and chapters, for PressPod. markSet: a new name, or null to take it out.
  Object.assign(window.__ppApi, {
    marks: () => { const t = tracks[currentIndex]; return t ? bmGet(t) : []; },
    markAdd: () => { ppRenderBookmarks(); ppEl('bm-add').click(); },   // (drawn first: the button is off until then)
    markSet: (i, name) => { const t = tracks[currentIndex], l = t ? bmGet(t) : []; if (!l[i]) return; if (name == null) l.splice(i, 1); else l[i].label = String(name).trim().slice(0, 60) || l[i].label; bmPut(t, l); ppRenderBookmarks(); },
    chapters: () => { const t = tracks[currentIndex]; return (t && t.chapters) || []; }
  });

  // ----- Chapters (MP4 chpl atom, ID3v2 CHAP frames) -----
  const ppFourcc = (u, o) => String.fromCharCode(u[o], u[o+1], u[o+2], u[o+3]);
  function ppBoxes(u, s, e){
    const out = [], dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
    let p = s;
    while (p + 8 <= e){
      let size = dv.getUint32(p), hdr = 8;
      if (size === 1){ size = Number(dv.getBigUint64(p + 8)); hdr = 16; } else if (size === 0) size = e - p;
      if (size < hdr || p + size > e) break;
      out.push({ type: ppFourcc(u, p + 4), data: p + hdr, end: p + size });
      p += size;
    }
    return out;
  }
  async function ppMkvChapters(blob){
    const rd = async (p, n) => new Uint8Array(await blob.slice(p, p + n).arrayBuffer());
    const vint = (u, o, keep) => { let b = u[o], l = 1; while (l <= 8 && !(b & (0x80 >> (l - 1)))) l++; let v = keep ? b : b & (0xFF >> l); for (let i = 1; i < l; i++) v = v * 256 + u[o + i]; return [v, l]; };
    const hdr = async p => { const u = await rd(p, 16), [id, il] = vint(u, 0, true), [sz, sl] = vint(u, il, false); return { id, hl: il + sl, sz: sz >= Math.pow(2, 7 * sl) - 1 ? Infinity : sz }; };
    const walk = (u, f) => { let o = 0; while (o < u.length){ const [id, il] = vint(u, o, true), [sz, sl] = vint(u, o + il, false), s = o + il + sl; f(id, u.subarray(s, s + sz)); o = s + sz; } };
    const num = u => { let v = 0; for (const x of u) v = v * 256 + x; return v; };
    const out = [];
    const atom = u => { let t = 0, title = ''; walk(u, (id, d) => { if (id === 0x91) t = num(d) / 1e9; else if (id === 0x80) walk(d, (i2, d2) => { if (i2 === 0x85 && !title) title = new TextDecoder().decode(d2); }); else if (id === 0xB6) atom(d); }); out.push({ t, title: title || 'Chapter' }); };
    const eb = await hdr(0); if (eb.sz === Infinity) return [];
    const seg = await hdr(eb.hl + eb.sz), base = eb.hl + eb.sz + seg.hl;
    let q = base, want = -1;
    for (let n = 0; n < 400 && q < blob.size; n++){
      const c = await hdr(q);
      if (c.id === 0x1043A770){ if (c.sz > 5e6) return []; walk(await rd(q + c.hl, c.sz), (id, d) => { if (id === 0x45B9) walk(d, (i2, d2) => { if (i2 === 0xB6) atom(d2); }); }); break; }
      if (c.id === 0x114D9B74 && c.sz < 1e5){ walk(await rd(q + c.hl, c.sz), (id, d) => { if (id === 0x4DBB){ let sid = 0, pos = -1; walk(d, (i2, d2) => { if (i2 === 0x53AB) sid = num(d2); else if (i2 === 0x53AC) pos = num(d2); }); if (sid === 0x1043A770) want = pos; } }); }
      if (c.id === 0x1F43B675 && want < 0) break;
      if (want >= 0 && q < base + want){ q = base + want; continue; }
      if (c.sz === Infinity) break; q += c.hl + c.sz;
    }
    return out.sort((a, b) => a.t - b.t);
  }
  
async function ppMp4Chapters(blob){
    let pos = 0;
    while (pos + 8 <= blob.size){
      const d = new DataView(await blob.slice(pos, pos + 16).arrayBuffer());
      let size = d.getUint32(0), hdr = 8;
      const type = String.fromCharCode(d.getUint8(4), d.getUint8(5), d.getUint8(6), d.getUint8(7));
      if (size === 1){ size = Number(d.getBigUint64(8)); hdr = 16; } else if (size === 0) size = blob.size - pos;
      if (size < hdr) break;
      if (type === 'moov'){
        if (size > 5e7) return [];
        const u = new Uint8Array(await blob.slice(pos + hdr, pos + size).arrayBuffer());
        const udta = ppBoxes(u, 0, u.length).find(b => b.type === 'udta');
        const chpl = udta && ppBoxes(u, udta.data, udta.end).find(b => b.type === 'chpl');
        if (!chpl) return [];
        const dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
        let o = chpl.data + 4;                       // version + flags
        if (u[chpl.data] === 1) o += 4;              // reserved (version 1)
        const n = u[o++], out = [], td = new TextDecoder('utf-8');
        for (let i = 0; i < n && o + 9 <= chpl.end; i++){
          const t100ns = Number(dv.getBigUint64(o)); o += 8;
          const len = u[o++];
          out.push({ t: t100ns / 1e7, title: td.decode(u.subarray(o, o + len)).trim() }); o += len;
        }
        return out;
      }
      pos += size;
    }
    return [];
  }
  function ppId3Text(b){
    const e = b[0], d = b.subarray(1); let label = 'utf-8';
    if (e === 0) label = 'windows-1252';
    else if (e === 1) label = (d[0] === 0xFE && d[1] === 0xFF) ? 'utf-16be' : 'utf-16le';
    else if (e === 2) label = 'utf-16be';
    return new TextDecoder(label).decode(d).replace(/\0+$/, '').replace(/^\uFEFF/, '').trim();
  }
  async function ppId3Chapters(blob, h){
    const syn = (a, o) => (a[o] << 21) | (a[o+1] << 14) | (a[o+2] << 7) | a[o+3];
    const total = syn(h, 6), ver = h[3];
    const u = new Uint8Array(await blob.slice(10, 10 + total).arrayBuffer());
    const dv = new DataView(u.buffer, u.byteOffset, u.byteLength), out = [];
    let p = 0;
    if (h[5] & 0x40){ const sz = ver === 4 ? syn(u, 0) : dv.getUint32(0) + 4; p = sz; }
    while (p + 10 <= u.length && u[p] !== 0){
      const id = ppFourcc(u, p), sz = ver === 4 ? syn(u, p + 4) : dv.getUint32(p + 4);
      const s = p + 10, e = s + sz; if (e > u.length) break;
      if (id === 'CHAP'){
        let o = s; while (o < e && u[o] !== 0) o++; o++;
        const start = dv.getUint32(o) / 1000; o += 16;
        let title = '';
        while (o + 10 <= e){
          const sid = ppFourcc(u, o), ssz = ver === 4 ? syn(u, o + 4) : dv.getUint32(o + 4);
          if (sid === 'TIT2' && ssz > 0) title = ppId3Text(u.subarray(o + 10, o + 10 + ssz));
          o += 10 + ssz;
        }
        out.push({ t: start, title: title || 'Chapter ' + (out.length + 1) });
      }
      p = e;
    }
    return out.sort((a, b) => a.t - b.t);
  }
  async function ppLoadChapters(t){
    if (t.chapters) return t.chapters;
    t.chapters = [];
    if (t.remoteUrl) return t.chapters;
    try {
      const blob = await (await fetch(t.url)).blob();
      const h = new Uint8Array(await blob.slice(0, 10).arrayBuffer());
      t.chapters = (h[0] === 0x49 && h[1] === 0x44 && h[2] === 0x33) ? await ppId3Chapters(blob, h) : (h[0] === 0x1A && h[1] === 0x45 && h[2] === 0xDF && h[3] === 0xA3) ? await ppMkvChapters(blob) : await ppMp4Chapters(blob);
    } catch(e){ /* unsupported container: no chapters */ }
    return t.chapters;
  }
  function ppActiveChapter(t){
    const ch = t && t.chapters; if (!ch || !ch.length) return -1;
    const now = media().currentTime || 0; let a = -1;
    for (let i = 0; i < ch.length; i++){ if (ch[i].t <= now + 0.05) a = i; else break; }
    return a;
  }
  function ppRenderChapters(){
    const box = ppEl('ch-list'), t = tracks[currentIndex];
    if (!t){ box.innerHTML = '<div class="pp-empty">Play a track to see its chapters.</div>'; return; }
    if (!t.chapters || !t.chapters.length){
      box.innerHTML = '<div class="pp-empty">' + (t.chapters ? 'No chapters found in this file. Chapters are read from MP4/M4B/M4A and MKV/WebM files and MP3s with ID3 chapter frames.' : 'Looking for chapters…') + '</div>'; return;
    }
    const act = ppActiveChapter(t); box.innerHTML = '';
    t.chapters.forEach((c, i) => {
      const row = document.createElement('div'); row.className = 'pp-item' + (i === act ? ' active' : '');
      row.innerHTML = '<span class="pp-time"></span><span class="pp-text"></span>';
      row.querySelector('.pp-time').textContent = fmtTime(c.t);
      row.querySelector('.pp-text').textContent = c.title;
      row.addEventListener('click', () => ppSeek(c.t));
      box.appendChild(row);
    });
  }

  // ----- Lyrics (LRC) -----
  const ppLrcSec = m => parseInt(m[1], 10) * 60 + parseInt(m[2], 10) + (m[3] ? parseInt(m[3].padEnd(3, '0').slice(0, 3), 10) / 1000 : 0);
  // Word timings from an "enhanced" LRC line: [00:12.00]<00:12.00>Some <00:12.40>words <00:12.90>here <00:13.50>
  // Returns { at: start of each word, end: when the last word ends (or null) }, or null if the line has none.
  function ppLrcWords(body, t0, offset){
    const wre = /<(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?>/g, marks = []; let clean = '', pos = 0, m;
    while ((m = wre.exec(body))){ clean += body.slice(pos, m.index); marks.push({ p: clean.length, t: Math.max(0, ppLrcSec(m) - offset) }); pos = wre.lastIndex; }
    clean += body.slice(pos);
    const ws = [], re = /\S+/g; while ((m = re.exec(clean))) ws.push({ a: m.index, b: m.index + m[0].length });
    if (!ws.length || !marks.length) return null;
    const at = ws.map((w, i) => { const lo = i ? ws[i - 1].b : 0; let t = null; for (const k of marks) if (k.p >= lo && k.p <= w.a) t = k.t; return t; });   // tags inside a word (syllables) are skipped
    if (at[0] == null) at[0] = Math.max(0, t0 - offset);
    let end = null; for (const k of marks) if (k.p >= ws[ws.length - 1].b){ end = k.t; break; }
    for (let i = 1; i < at.length; i++) if (at[i] == null){      // words without a tag of their own: spread them out between their neighbors
      let j = i; while (j < at.length && at[j] == null) j++;
      const b = j < at.length ? at[j] : end;
      for (let k = i; k < j; k++) at[k] = b != null ? at[i - 1] + (b - at[i - 1]) * (k - i + 1) / (j - i + 1) : at[k - 1] + 0.35;
      i = j;
    }
    // A word may start before the one written ahead of it (a backing part sung over the lead), so the times are kept as written.
    return { at, end: end != null && end > at[at.length - 1] ? end : null };
  }
  function ppParseLrc(text){
    const lines = [], re = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;
    let offset = 0;
    text.split(/\r?\n/).forEach(raw => {
      const om = raw.match(/^\s*\[offset:\s*([-+]?\d+)\s*\]/i);
      if (om){ offset = parseInt(om[1], 10) / 1000; return; }
      const stamps = []; let m, last = 0; re.lastIndex = 0;
      while ((m = re.exec(raw))){ stamps.push(ppLrcSec(m)); last = re.lastIndex; }
      if (!stamps.length) return;
      const body = raw.slice(last), line = body.replace(/<\d+:\d+(?:[.:]\d+)?>/g, '').trim();
      const w = stamps.length === 1 && /<\d+:\d+/.test(body) ? ppLrcWords(body, stamps[0], offset) : null;   // word tags are absolute times, so only for a line sung once
      stamps.forEach(s => lines.push({ t: Math.max(0, s - offset), text: line, w }));
    });
    return lines.sort((a, b) => a.t - b.t);
  }
  let ppLrcVersion = 0;   // goes up when any song's lyrics change, so what shows them need not read them all again
  function ppStoreLyrics(dbId, text){
    ppLrcVersion++;
    const o = ppJson(PP_LRC_KEY);
    if (text) o[dbId] = text; else delete o[dbId];
    ppSave(PP_LRC_KEY, o);
  }
  function ppLoadLyricsFor(t){
    ppLrcText = (t && ppJson(PP_LRC_KEY)[t.dbId]) || '';
    ppLrc = ppParseLrc(ppLrcText); ppLrcIdx = -2; ppLrcKey = '';
    ppEl('lyrics-overlay').classList.toggle('show', ppLrc.length > 0);
    if (ppLrc.length) ppLrcKick(); else ppLrcDraw(-1);
    if (ppPanel.classList.contains('open')) ppRenderLyricsPane();
  }
  let ppLrcPace = 0, ppLrcPaceFor = null;   // how fast this song is sung, for the sing-along highlight
  let ppLrcNow = { cur:'', next:'' };   // the line being sung and the one after it (the Beat Bubble shows them)
  // Earlier lines whose words are still being sung at 'now' (a backing line sung over the lead, or the lead going on under a
  // backing line). Only lines with word times count, since only they say when their singing ends.
  function ppLrcStill(a, now){
    const out = [];
    for (let j = a - 1; j >= 0 && j >= a - 3; j--){
      const w = ppLrc[j].w; if (!w || !ppLrc[j].text) continue;
      const last = Math.max.apply(null, w.at), end = Math.max(w.end != null ? w.end : 0, last + 0.4), t0 = ppLrc[a].t;
      // it must really go on under the newer line (a word that starts after it, or singing that lasts well past its start),
      // not just end a moment after it, as most lines do
      if (end > now && (last > t0 - 0.05 || end > t0 + 0.4)) out.unshift(j);
    }
    return out;
  }
  function ppLrcDraw(i, also){
    const ov = ppEl('lyrics-overlay');
    const text = i >= 0 ? ppLrc[i].text : '';
    let n = ''; for (let j = i + 1; j < ppLrc.length; j++){ if (ppLrc[j].text){ n = ppLrc[j].text; break; } }
    ppLrcNow = { cur:text, next:n };
    const H = window.__ppSongText;       // vocal-separator.js draws the words (fitted to the screen, with the chosen look and effects)
    if (H && H.line){
      const s = i >= 0 ? ppLrc[i].t : -1, e = i >= 0 ? (i + 1 < ppLrc.length ? ppLrc[i + 1].t : s + 5) : -1;
      if (H.pace && ppLrcPaceFor !== ppLrc){ ppLrcPaceFor = ppLrc; ppLrcPace = H.pace(ppLrc.map((l, j) => ({ s: l.t, e: j + 1 < ppLrc.length ? ppLrc[j + 1].t : l.t + 5, text: l.text }))); }
      if (i >= 0 && also && also.length){                       // lines sung at the same time show together, each word at its own time
        const ids = also.concat([i]), at = []; let end = null;
        for (const j of ids){
          const l = ppLrc[j], ws = l.text.split(/\s+/).filter(Boolean);
          if (l.w && l.w.at.length === ws.length){ l.w.at.forEach(v => at.push(v)); if (l.w.end != null) end = Math.max(end || 0, l.w.end); }
          else { let acc = l.t; ws.forEach(x => { at.push(acc); acc += (x.length + 1.5) * (ppLrcPace || 0.07); }); }
        }
        H.line(ov.querySelector('.ly-cur'), ids.map(j => ppLrc[j].text).join('\n'), ppLrc[ids[0]].t, e, ppLrcPace, { at, end });
        H.line(ov.querySelector('.ly-next'), n, -1, -1);
        return;
      }
      H.line(ov.querySelector('.ly-cur'), text, s, e, ppLrcPace, i >= 0 ? ppLrc[i].w : null); H.line(ov.querySelector('.ly-next'), n, -1, -1);
      return;
    }
    ov.querySelector('.ly-cur').textContent = text;
    ov.querySelector('.ly-next').textContent = n;
  }
  function ppLrcStep(){
    ppLrcRaf = 0;
    if (!ppLrc.length) return;
    const now = (media().currentTime || 0) - ((window.__ppSongSync && +window.__ppSongSync()) || 0); let a = -1;   // "Timing for this song" in the captions menu
    for (let i = 0; i < ppLrc.length; i++){ if (ppLrc[i].t <= now) a = i; else break; }
    const also = a > 0 ? ppLrcStill(a, now) : [], key = a + ':' + also.join(',');
    if (key !== ppLrcKey){
      const moved = a !== ppLrcIdx; ppLrcKey = key; ppLrcIdx = a; ppLrcDraw(a, also);
      if (moved && ppPanel.classList.contains('open')) ppHighlightLyric();
    }
    if (media().paused || ppPodOn()) return;   // nothing moves while paused; play/seek/timeupdate restart it below
    ppLrcRaf = setTimeout(() => { ppLrcRaf = requestAnimationFrame(ppLrcStep); }, 70);
  }
  function ppLrcKick(){ if (!ppLrcRaf && !ppPodOn()) ppLrcRaf = requestAnimationFrame(ppLrcStep); }   // (PressPod shows the words by itself)
  window.addEventListener('pppodcover', () => { if (ppLrc.length) ppLrcKick(); });
  ['audio', 'video-el'].forEach(id => { const e = document.getElementById(id); if (e) ['play', 'playing', 'seeked', 'timeupdate'].forEach(ev => e.addEventListener(ev, () => { if (ppLrc.length) ppLrcKick(); })); });
  function ppHighlightLyric(){
    const rows = ppEl('ly-list').querySelectorAll('.pp-item');
    rows.forEach((r, i) => r.classList.toggle('active', i === ppLrcIdx));
    const r = rows[ppLrcIdx]; if (r && r.scrollIntoView) r.scrollIntoView({ block: 'nearest' });
  }
  function ppRenderLyricsPane(){
    const box = ppEl('ly-list'), t = tracks[currentIndex];
    ppEl('ly-load').disabled = !t; ppEl('ly-clear').style.display = ppLrcText ? '' : 'none';
    if (!t){ box.innerHTML = '<div class="pp-empty">Play a track to load lyrics for it.</div>'; return; }
    if (!ppLrcText){ box.innerHTML = '<div class="pp-empty">No lyrics for this track. Load an .lrc file, or pick one together with the audio files (same name) when adding them.</div>'; return; }
    box.innerHTML = '';
    if (!ppLrc.length){ const pre = document.createElement('div'); pre.id = 'ly-plain'; pre.textContent = ppLrcText; box.appendChild(pre); return; }
    ppLrc.forEach(l => {
      const row = document.createElement('div'); row.className = 'pp-item';
      row.innerHTML = '<span class="pp-time"></span><span class="pp-text" style="white-space:normal"></span>';
      row.querySelector('.pp-time').textContent = fmtTime(l.t); row.querySelector('.pp-text').textContent = l.text || '♪';
      row.addEventListener('click', () => ppSeek(l.t));
      box.appendChild(row);
    });
    ppHighlightLyric();
  }
  ppEl('ly-load').addEventListener('click', () => ppEl('lrc-input').click());
  ppEl('ly-find').addEventListener('click', async () => {
    const b = ppEl('ly-find'); if (!window.ppLyFind){ ppToast('Still starting. Try again in a moment.'); return; }
    b.disabled = true; b.textContent = 'Looking…'; let r = null;
    try { r = await window.ppLyFind(); } catch(e){}
    b.disabled = false; b.textContent = 'Find online'; ppToast(r ? r.msg : 'That did not work. Try again later.');
  });
  ppEl('ly-look').addEventListener('click', () => { const v = tracks[currentIndex]; if (v && v.kind === 'video'){ ppTogglePanel(false); ppEl('subtitle-btn').click(); return; }   // a video's words are its subtitles
    const b = document.getElementById('ppv-acc'); if (!b || b.style.display === 'none'){ ppToast('Play a song first.'); return; } ppTogglePanel(false); b.click(); });
  ppEl('lrc-input').addEventListener('change', async (e) => {
    const f = e.target.files[0]; e.target.value = ''; const t = tracks[currentIndex];
    if (!f || !t) return;
    ppStoreLyrics(t.dbId, (await f.text()).replace(/^\uFEFF/, '')); ppLoadLyricsFor(t);
    ppToast(ppLrc.length ? 'Loaded ' + ppLrc.length + ' synced lines.' : 'Loaded lyrics (no timestamps, shown as plain text).');
  });
  // the same words are often saved twice (synced lyrics and subtitles): Remove takes both away
  ppEl('ly-clear').addEventListener('click', () => { const t = tracks[currentIndex]; if (!t) return; ppStoreLyrics(t.dbId, ''); ppLoadLyricsFor(t);
    writeSubtitleEntry(t.dbId, null); if (t.kind === 'video') setSubtitleCues([]); try { const a = window.__ppApi; if (a && a.setSubtitles) a.setSubtitles(t.dbId, [], ''); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); } });
  function ppSidecarLrc(track, file, fileList){
    const key = file.name.replace(/\.[^/.]+$/, '').toLowerCase();
    const lrc = fileList.find(f => /\.lrc$/i.test(f.name) && f.name.replace(/\.[^/.]+$/, '').toLowerCase() === key);
    if (lrc) lrc.text().then(txt => { ppStoreLyrics(track.dbId, txt.replace(/^\uFEFF/, '')); if (tracks[currentIndex] === track) ppLoadLyricsFor(track); });
  }
  function ppOnEmbeddedLyrics(track, l){
    const text = typeof l === 'string' ? l : (l && l.lyrics) || '';
    if (!text.trim() || ppJson(PP_LRC_KEY)[track.dbId]) return;
    ppStoreLyrics(track.dbId, text);
    if (tracks[currentIndex] === track) ppLoadLyricsFor(track);
  }

  // ---------- Override for this song (filters, visualizer, motion smoothing, picture enhance, FX, subtitle look, video fit) ----------
  // One shared layer for every menu that can keep its own settings per song. (EQ, volume boost and visualizer
  // sensitivity have their own older switches; speed, pitch and reverb have "Remember for this song".)
  // Each group knows how to read its current settings (get) and put a saved copy back (set). Ticking "Override for this
  // song" saves the current settings as the song's own; while that song plays, any change goes to the song (captured
  // when it changes and when the song is left). Other songs get the "all songs" settings, which are kept aside
  // (and in localStorage, in case the app closes mid-song) while a song's own are showing.
  // The "all songs" settings kept aside are the ones the song started with (songOvEntry), not the ones showing when the
  // switch is ticked: people pick a look first and then tick the switch, and that look is meant for this song only.
  const SONG_OV_KEY = 'ppSongOv', SONG_OV_BASE_KEY = 'ppSongOvBase';
  const songOvGroups = {
    filters: {
      host: 'filter-dropdown', where: 'start',
      get: () => ({ f: activeFilter, s: filterStrength, dd: duotoneDark, dl: duotoneLight, sh: sharpenAmount, cl: clarityAmount, al: !!autoLevelsOn }),
      set: (v) => {
        activeFilter = v.f; filterStrength = v.s; duotoneDark = v.dd; duotoneLight = v.dl; sharpenAmount = v.sh; clarityAmount = v.cl;
        filterGrid.querySelectorAll('button').forEach(b => b.classList.toggle('active', b.dataset.filter === activeFilter));
        refreshFilterExtrasUI();
        if (duotoneDarkInput) duotoneDarkInput.value = duotoneDark;
        if (duotoneLightInput) duotoneLightInput.value = duotoneLight;
        filterIntensity.value = filterStrength; sharpenIntensity.value = sharpenAmount; clarityIntensity.value = clarityAmount;
        updateSharpenMatrix(); updateClarityBoost();
        applyVideoFilter();
        setAutoLevels(!!v.al);
        filterBtn.classList.toggle('toggled', activeFilter !== 'none' || sharpenAmount > 0 || clarityAmount > 0 || !!v.al);
      }
    },
    viz: {
      host: 'viz-sens-dropdown', where: 'end', label: 'Override style for this song',
      get: () => ({ st: vizStyle, stems: !!vizStemsOn }),
      set: (v) => {
        const b = document.querySelector('#viz-style-seg button[data-v="' + v.st + '"]'); if (b) b.click();
        const t = document.getElementById('viz-stem-toggle');
        if (t && t.checked !== !!v.stems){ t.checked = !!v.stems; t.dispatchEvent(new Event('change')); }
      }
    },
    memc: {
      host: 'memc-dropdown', where: 'start',
      get: () => ({ m: memcMode, i: memcMaxIn, o: memcOutFps, s: memcStrength, q: memcQuality }),
      set: (v) => {
        memcMaxIn = v.i; memcOutFps = v.o; memcStrength = v.s;
        if (memcQuality !== v.q){ memcQuality = v.q; memcResKey = ''; memcInvalidate(); }
        try { localStorage.setItem(MEMC_IN_KEY, String(memcMaxIn)); localStorage.setItem(MEMC_OUT_KEY, String(memcOutFps)); localStorage.setItem(MEMC_Q_KEY, String(memcQuality)); localStorage.setItem(MEMC_STR_KEY, String(Math.round(memcStrength * 100))); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); }
        memcUpdateSliders(); memcUpdateStrength(); memcUpdateQualityUI();
        setMemcMode(v.m);
      }
    },
    enhance: {
      host: 'upscale-dropdown', where: 'start',
      get: () => ({ u: memcUpscale, sh: enhSharp, db: enhDeband, dk: enhDeblock, an: enhAnime, ai: enhAI, on: !!enhMaster }),
      set: (v) => {
        memcUpscale = v.u; enhSharp = v.sh; enhSharpSet = true; enhDeband = !!v.db; enhDeblock = !!v.dk; enhAnime = !!v.an;
        enhAI = ENH_AI_IDS.includes(v.ai) ? v.ai : 'off'; if (enhAI !== 'off') srEnsureLoaded().then(() => memcRepaint());
        enhMaster = v.on !== false;
        try { localStorage.setItem(MEMC_UP_KEY, String(memcUpscale)); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); }
        enhChanged(false);   // the song's own on/off, as saved
      }
    },
    fx: {   // reverb belongs to "Remember for this song" in the speed menu, so it is left out here
      host: 'fx-section', where: 'start',
      get: () => ({ b: bassBoost, f: filterAmount, d: distortionAmount, c: bitcrushAmount, e: echoMix, t: tremoloAmount }),
      set: (v) => {
        bassBoost = v.b; filterAmount = v.f; distortionAmount = v.d; bitcrushAmount = v.c; echoMix = v.e; tremoloAmount = v.t;
        refreshFxUI(); applyFxAll();
      }
    },
    subs: {   // subtitle size, spot, color, font and style (the timing offset is already kept per video)
      host: 'subtitle-dropdown', where: 'start', label: 'Override subtitle look for this video', videoOnly: true,
      get: () => ({ z: subtitleSize, p: subtitlePos, x: subtitleX, y: subtitleY, c: subtitleColor, f: subtitleFont, st: Object.assign({}, subtitleStyle) }),
      set: (v) => {
        subtitleSize = v.z;
        subtitleOverlay.classList.remove('size-s', 'size-l');
        if (subtitleSize === 's' || subtitleSize === 'l') subtitleOverlay.classList.add('size-' + subtitleSize);
        subtitleSizeRow.querySelectorAll('button').forEach(b => b.classList.toggle('active', b.dataset.size === subtitleSize));
        subtitlePos = v.p; subtitleX = v.x; subtitleY = v.y; applySubtitlePos();
        applySubtitleColor(v.c); applySubtitleFont(v.f);
        Object.assign(subtitleStyle, v.st || {}); applySubtitleStyle();
      }
    },
    view: {
      host: 'view-autoreset', where: 'after-label', label: 'Override fit & zoom for this video', videoOnly: true,
      get: () => ({ f: viewFitIdx, z: viewZoomIdx }),
      set: (v) => { viewFitIdx = v.f; viewZoomIdx = v.z; viewPanX = 0; viewPanY = 0; applyViewMode(); }
    }
  };
  let songOv = {}, songOvBase = {}, songOvEntry = {}, songOvTrack = null, songOvBooted = false;
  try { songOv = JSON.parse(localStorage.getItem(SONG_OV_KEY) || '{}') || {}; } catch (e){ songOv = {}; }
  try { songOvBase = JSON.parse(localStorage.getItem(SONG_OV_BASE_KEY) || '{}') || {}; } catch (e){ songOvBase = {}; }
  const songOvSave = () => { try { localStorage.setItem(SONG_OV_KEY, JSON.stringify(songOv)); localStorage.setItem(SONG_OV_BASE_KEY, JSON.stringify(songOvBase)); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); } };
  // The saved "all songs" filters and FX stay the parked ones while a song shows its own (the settings save used to write the
  // song's values as everyone's, so after a restart every song had them).
  (window.__ppSettingsPatch = window.__ppSettingsPatch || []).push(st => {
    const f = songOvBase.filters, x = songOvBase.fx;
    if (f){ st.activeFilter = f.f; st.filterStrength = f.s; st.duotoneDark = f.dd; st.duotoneLight = f.dl; st.sharpenAmount = f.sh; st.clarityAmount = f.cl; st.autoLevelsOn = !!f.al; }
    const u = songOvBase.subs;
    if (u){ st.subtitleSize = u.z; st.subtitlePos = u.p; st.subtitleX = u.x; st.subtitleY = u.y; st.subtitleColor = u.c; st.subtitleFont = u.f; st.subtitleStyle = u.st; }
    if (x){ st.bassBoost = x.b; st.filterAmount = x.f; st.distortionAmount = x.d; st.bitcrushAmount = x.c; st.echoMix = x.e; st.tremoloAmount = x.t; }
  });
  const songOvSafeSet = (g, v) => { try { songOvGroups[g].set(v); } catch (e){ console.warn('[song override]', g, e); } };
  function songOvActive(g){ const t = songOvTrack; return !!(t && songOv[t.dbId] && songOv[t.dbId][g]); }
  // Keep what was changed while this song played.
  function songOvCapture(t){
    const o = t && songOv[t.dbId]; if (!o) return;
    let changed = false;
    Object.keys(o).forEach(g => {
      if (!songOvGroups[g]) return;
      const v = songOvGroups[g].get();
      if (JSON.stringify(v) !== JSON.stringify(o[g])){ o[g] = v; changed = true; }
    });
    if (changed) songOvSave();
  }
  // Called by loadTrack (with the song being left and the new one).
  function songOvSwitch(prev, next){
    if (!songOvBooted){
      songOvBooted = true;
      Object.keys(songOvBase).forEach(g => { if (songOvGroups[g]) songOvSafeSet(g, songOvBase[g]); });   // the app closed mid-song
      songOvBase = {};
    } else if (prev && prev !== next) songOvCapture(prev);
    songOvTrack = next || null;
    const o = next ? songOv[next.dbId] : null;
    Object.keys(songOvGroups).forEach(g => {
      if (o && o[g]){
        if (!(g in songOvBase)) songOvBase[g] = songOvGroups[g].get();
        songOvSafeSet(g, o[g]);
      } else if (g in songOvBase){
        const b = songOvBase[g]; delete songOvBase[g]; songOvSafeSet(g, b);
      }
    });
    songOvEntry = {};
    Object.keys(songOvGroups).forEach(g => { if (!(o && o[g])) try { songOvEntry[g] = songOvGroups[g].get(); } catch (e){} });   // this song started with these
    songOvSave();
    songOvPaint();
  }
  function songOvToggle(g, on){
    const t = songOvTrack; if (!t) return;
    if (on){
      // Other songs keep what this song started with: a change made just before ticking is this song's, not everyone's.
      if (!(g in songOvBase)) songOvBase[g] = (g in songOvEntry) ? songOvEntry[g] : songOvGroups[g].get();
      delete songOvEntry[g];
      (songOv[t.dbId] = songOv[t.dbId] || {})[g] = songOvGroups[g].get();
      showToast('This song keeps its own ' + songOvName(g) + ' from now on');
    } else {
      if (songOv[t.dbId]){ delete songOv[t.dbId][g]; if (!Object.keys(songOv[t.dbId]).length) delete songOv[t.dbId]; }
      if (g in songOvBase){ const b = songOvBase[g]; delete songOvBase[g]; songOvSafeSet(g, b); }
      try { songOvEntry[g] = songOvGroups[g].get(); } catch (e){}
      showToast('This song uses the ' + songOvName(g) + ' for all songs again');
    }
    songOvSave();
    try { saveSettings(); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); }   // the saved "all songs" filters, FX and subtitle look are the parked ones
    songOvPaint();
  }
  function songOvName(g){ return { filters: 'filters', viz: 'visualizer style', memc: 'motion smoothing', enhance: 'picture enhance', fx: 'FX', subs: 'subtitle look', view: 'fit & zoom' }[g] || 'settings'; }
  const songOvBoxes = {};
  function songOvPaint(){
    const t = songOvTrack;
    Object.keys(songOvBoxes).forEach(g => {
      const box = songOvBoxes[g];
      box.input.checked = songOvActive(g);
      box.input.disabled = !t || (songOvGroups[g].videoOnly && t.kind !== 'video');
      box.label.classList.toggle('is-on', box.input.checked);
    });
  }
  // The switch in each menu.
  Object.keys(songOvGroups).forEach(g => {
    const G = songOvGroups[g], host = document.getElementById(G.host); if (!host) return;
    const label = document.createElement('label');
    label.className = 'override-toggle song-ov-toggle';
    label.innerHTML = '<input type="checkbox"><span></span>';
    label.querySelector('span').textContent = G.label || 'Override for this song';
    const input = label.querySelector('input');
    input.addEventListener('change', () => songOvToggle(g, input.checked));
    label.addEventListener('click', (e) => e.stopPropagation());
    if (G.where === 'start'){ const x = host.querySelector(':scope > .pp-dd-x'); host.insertBefore(label, x ? x.nextSibling : host.firstChild); }   // after the menu's X, which stays top-right
    else if (G.where === 'after-label'){ const l = host.closest('label') || host; l.parentNode.insertBefore(label, l.nextSibling); }
    else host.appendChild(label);
    songOvBoxes[g] = { label, input };
  });
  songOvPaint();
  // Changes come from many places (menus, gestures, keys, the quick bar), so they are picked up by looking, not by listening.
  // Only while that song is still the one loaded: after "Stop the track" or deleting it, changes are not the song's.
  const songOvNow = () => { if (songOvTrack && currentIndex !== -1 && tracks[currentIndex] === songOvTrack) songOvCapture(songOvTrack); };
  setInterval(songOvNow, 1500);
  window.addEventListener('pagehide', songOvNow);
  document.addEventListener('visibilitychange', () => { if (document.hidden) songOvNow(); });

  // ---------- Sharper artwork (AI) ----------
  // Covers and video thumbnails are often far smaller than they are shown (a 300 px cover on the player, a 160 px video
  // frame on a home card). When one is shown at least 25% bigger than it is, it is redrawn once at 2x with QuickSRNet
  // medium (see "AI upscalers") on a small WebGL context of its own, and the sharper copy replaces it. Copies are saved
  // on the device (pp-covers.js), so a cover is sharpened once and not at every start; the context is let go when idle. Settings > Sharper artwork (AI) turns it off.
  // All of it (reading the picture, starting the model, running it, making the copy) happens in a background worker:
  // on the page it held the whole app for over 7 seconds on a Galaxy S24 Ultra, each time Playlists showed a small cover.
  const ART_SHARP_KEY = 'ppArtSharp', ART_SHARP_MODEL = 'quicksrnet_medium';
  let artSharpOn = true;
  try { if (localStorage.getItem(ART_SHARP_KEY) === '0') artSharpOn = false; } catch (e){}
  const ART_SHARP_VER = ART_SHARP_MODEL + ':1';   // raise the number when the engine's result changes: saved copies are then made again
  const artSharpCache = new Map(), artSharpPending = new Map();   // by address, for this session
  // The model's engine. Self-contained (it is sent to the worker as text): nothing from outside it may be used here.
  // The weights are data in a uniform buffer. The player's version (srSpec) writes them into the shaders as thousands
  // of numbers, which is quickest per frame of video but takes the phone's graphics driver seconds to compile; here the
  // shaders are a few lines, shared by all layers of one shape. Same math, same picture.
  // Only for models that are one plain chain of layers, as QuickSRNet is.
  function artSharpEngine(M, mkCanvas){
    let S = null, idle = 0;
    const half = (b64) => {
      const bin = atob(b64), f = new Float32Array(bin.length >> 1);
      for (let i = 0; i < f.length; i++){
        const h = bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8), s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 31, m = h & 1023;
        f[i] = e === 0 ? s * m * Math.pow(2, -24) : s * (1 + m / 1024) * Math.pow(2, e - 15);
      }
      return f;
    };
    const wait = (ms) => new Promise(r => setTimeout(r, ms));
    async function start(){
      const gl = mkCanvas(1, 1).getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false });
      if (!gl || !(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))) throw new Error('no WebGL2 for sharper artwork');
      const par = gl.getExtension('KHR_parallel_shader_compile'), progs = new Map(), passes = [];
      const maxOut = Math.max(1, Math.min(8, gl.getParameter(gl.MAX_DRAW_BUFFERS) || 4)), maxBlock = gl.getParameter(gl.MAX_UNIFORM_BLOCK_SIZE) || 16384;
      const prog = (src) => {
        if (progs.has(src)) return progs.get(src);
        const p = gl.createProgram();
        [[gl.VERTEX_SHADER, '#version 300 es\nvoid main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }\n'],
         [gl.FRAGMENT_SHADER, src]].forEach(x => { const o = gl.createShader(x[0]); gl.shaderSource(o, x[1]); gl.compileShader(o); gl.attachShader(p, o); });
        gl.linkProgram(p);
        const P = { p, u: {} }; progs.set(src, P); return P;
      };
      let prev = 'x';
      M.layers.forEach(L => {
        if (L.ins.length !== 1 || L.ins[0].f || L.add || L.ins[0].t !== prev || M.kind !== 'rgb') throw new Error('not a plain chain of layers');
        prev = L.out;
        const parts = L.ins[0].c / 4, k = L.k, r = k >> 1, taps = k * k, w = half(L.w), b = half(L.b), ctot = L.ins[0].c, nOut = L.o / 4;
        const per = Math.max(1, Math.min(maxOut, Math.floor(maxBlock / (64 * parts * taps + 16))));
        for (let g0 = 0; g0 < nOut; g0 += per){
          const J = Math.min(per, nOut - g0), outs = Array.from({ length: J }, (_, j) => j), N = parts * taps * J, buf = new Float32Array(N * 16 + J * 4);
          for (let part = 0; part < parts; part++) for (let t = 0; t < taps; t++) for (let j = 0; j < J; j++)
            for (let i = 0; i < 4; i++) for (let o = 0; o < 4; o++) buf[((part * taps + t) * J + j) * 16 + i * 4 + o] = w[((4 * (g0 + j) + o) * ctot + 4 * part + i) * taps + t];
          for (let j = 0; j < J * 4; j++) buf[N * 16 + j] = b[4 * g0 + j];
          const src = '#version 300 es\nprecision mediump float;\nprecision highp int;\nprecision mediump sampler2D;\nuniform ivec2 uSize;\n'
            + Array.from({ length: parts }, (_, i) => 'uniform sampler2D s' + i + ';\n').join('')
            + 'layout(std140) uniform W { mat4 w[' + N + ']; vec4 b[' + J + ']; };\n'
            + outs.map(j => 'layout(location = ' + j + ') out vec4 o' + j + ';\n').join('')
            + (M.pad === 'clamp' ? 'vec4 F(sampler2D t, ivec2 p){ return texelFetch(t, clamp(p, ivec2(0), uSize - 1), 0); }\n'
              : 'vec4 F(sampler2D t, ivec2 p){ return (p.x < 0 || p.y < 0 || p.x >= uSize.x || p.y >= uSize.y) ? vec4(0.0) : texelFetch(t, p, 0); }\n')
            + 'void main(){\n  ivec2 p = ivec2(gl_FragCoord.xy);\n  vec4 v;\n' + outs.map(j => '  vec4 a' + j + ' = b[' + j + '];\n').join('')
            + Array.from({ length: parts }, (_, i) => '  for (int t = 0; t < ' + taps + '; t++){ v = F(s' + i + ', p + ivec2(t % ' + k + ' - ' + r + ', t / ' + k + ' - ' + r + ')); int i = (' + i * taps + ' + t) * ' + J + ';'
              + outs.map(j => ' a' + j + ' += w[i + ' + j + '] * v;').join('') + ' }\n').join('')
            + outs.map(j => '  o' + j + ' = ' + (L.act === 'relu' ? 'max(a' + j + ', 0.0)' : L.act === 'clip' ? 'clamp(a' + j + ', 0.0, 1.0)' : 'a' + j) + ';\n').join('') + '}\n';
          const ubo = gl.createBuffer(); gl.bindBuffer(gl.UNIFORM_BUFFER, ubo); gl.bufferData(gl.UNIFORM_BUFFER, buf, gl.STATIC_DRAW);
          passes.push({ P: prog(src), ubo, out: L.out, g0, J, parts, first: g0 === 0, n: nOut });
        }
      });
      const fin = prog('#version 300 es\nprecision highp float;\nprecision highp int;\nprecision highp sampler2D;\nuniform sampler2D s0, s1, s2;\nout vec4 oc;\n'
        + 'void main(){ ivec2 q = ivec2(gl_FragCoord.xy), p = q / 2; int s = (q.y & 1) * 2 + (q.x & 1);\n'
        + '  oc = vec4(clamp(vec3(texelFetch(s0, p, 0)[s], texelFetch(s1, p, 0)[s], texelFetch(s2, p, 0)[s]), 0.0, 1.0), 1.0); }\n');
      // asking whether a shader is ready waits for it, so where the phone compiles them aside, ask only once it is
      for (const P of progs.values()){
        while (par && !gl.isContextLost() && !gl.getProgramParameter(P.p, par.COMPLETION_STATUS_KHR)) await wait(10);
        if (!gl.getProgramParameter(P.p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(P.p) || 'sharper artwork: shader');
        gl.useProgram(P.p);
        P.size = gl.getUniformLocation(P.p, 'uSize');
        for (let i = 0; i < 8; i++){ const l = gl.getUniformLocation(P.p, 's' + i); if (l) gl.uniform1i(l, i); }
        const bi = gl.getUniformBlockIndex(P.p, 'W'); if (bi !== gl.INVALID_INDEX) gl.uniformBlockBinding(P.p, bi, 0);
      }
      return { gl, passes, fin };
    }
    function drop(){ if (S){ const x = S.gl.getExtension('WEBGL_lose_context'); S = null; if (x) x.loseContext(); } }
    // A picture's file in, a 2x JPEG out (null when it is too big to need it, or too small).
    return async function(file){
      const bmp = await createImageBitmap(file), w = bmp.width, h = bmp.height;
      if (w < 24 || h < 24 || w * h > 1100 * 1100){ bmp.close(); return null; }
      clearTimeout(idle);
      try {
        if (!S || S.gl.isContextLost()) S = await start();
        const gl = S.gl, made = [];
        const tex = (fmt, W, H) => {
          const t = gl.createTexture(); made.push(t); gl.bindTexture(gl.TEXTURE_2D, t);
          if (fmt) gl.texStorage2D(gl.TEXTURE_2D, 1, fmt, W, H);
          [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER].forEach(q => gl.texParameteri(gl.TEXTURE_2D, q, gl.NEAREST));
          [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach(q => gl.texParameteri(gl.TEXTURE_2D, q, gl.CLAMP_TO_EDGE));
          return t;
        };
        gl.activeTexture(gl.TEXTURE0);
        const t0 = tex(0); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
        bmp.close();
        const fbo = gl.createFramebuffer(), A = 8, sets = [[], []];   // each layer reads only the one before it: two sets of maps take turns
        let src = [t0], turn = 0, dst = null;
        const target = (list) => {
          gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
          for (let i = 0; i < A; i++) if (i < list.length || i < (target.n || 0)) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, list[i] || null, 0);
          target.n = list.length; gl.drawBuffers(list.map((x, i) => gl.COLOR_ATTACHMENT0 + i));
        };
        const bind = (list) => { for (let i = 0; i < A; i++){ gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, list[i] || null); } gl.activeTexture(gl.TEXTURE0); };
        const rows = Math.max(16, Math.floor(65536 / w));
        gl.viewport(0, 0, w, h); gl.enable(gl.SCISSOR_TEST);
        for (const P of S.passes){
          if (P.first){ if (dst) src = dst; dst = sets[turn]; turn ^= 1; while (dst.length < P.n) dst.push(tex(gl.RGBA16F, w, h)); }
          bind(src.slice(0, P.parts)); target(dst.slice(P.g0, P.g0 + P.J));
          gl.useProgram(P.P.p); gl.uniform2i(P.P.size, w, h); gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, P.ubo);
          // in strips, so the phone can draw the app's own frames in between
          for (let y = 0; y < h; y += rows){ gl.scissor(0, y, w, Math.min(rows, h - y)); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.flush(); }
        }
        gl.disable(gl.SCISSOR_TEST);
        const W = w * 2, H = h * 2, out = tex(gl.RGBA8, W, H);
        bind(dst.slice(0, 3)); target([out]); gl.viewport(0, 0, W, H); gl.useProgram(S.fin.p); gl.drawArrays(gl.TRIANGLES, 0, 3);
        // copied out once the graphics chip says it is done: reading at once would hold up everything else it draws
        const pbo = gl.createBuffer(); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo); gl.bufferData(gl.PIXEL_PACK_BUFFER, W * H * 4, gl.STREAM_READ);
        gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, 0);   // top row first, as uploaded
        const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush();
        for (;;){ await wait(4); const q = gl.isContextLost() ? gl.WAIT_FAILED : gl.clientWaitSync(fence, 0, 0); if (q === gl.WAIT_FAILED) throw new Error('sharper artwork: the graphics context was lost'); if (q !== gl.TIMEOUT_EXPIRED) break; }
        const px = new Uint8ClampedArray(W * H * 4); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, px); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
        gl.deleteSync(fence); gl.deleteBuffer(pbo); gl.deleteFramebuffer(fbo); made.forEach(t => gl.deleteTexture(t));
        const c2 = mkCanvas(W, H); c2.getContext('2d').putImageData(new ImageData(px, W, H), 0, 0);
        return await (c2.convertToBlob ? c2.convertToBlob({ type: 'image/jpeg', quality: 0.9 }) : new Promise(r => c2.toBlob(r, 'image/jpeg', 0.9)));
      } catch (e){ drop(); throw e; }
      finally { clearTimeout(idle); idle = setTimeout(drop, 20000); }
    };
  }
  let artWorker = null, artLocal = null, artJobs = new Map(), artJobId = 0;
  function artStartWorker(){
    if (artWorker !== null) return artWorker;
    artWorker = false;
    if (typeof OffscreenCanvas !== 'function' || typeof Worker !== 'function') return false;
    try {
      const code = 'self.window = self; importScripts(' + JSON.stringify(new URL('pp-sr-models.js', document.baseURI).href) + ');\n' +
        'var run = (' + artSharpEngine + ')(PP_SR_MODELS[' + JSON.stringify(ART_SHARP_MODEL) + '], function(w, h){ return new OffscreenCanvas(w, h); }), line = Promise.resolve();\n' +
        'onmessage = function(e){ var d = e.data; line = line.then(function(){ return run(d.file); }).then(function(b){ postMessage({ id: d.id, blob: b }); }, function(x){ postMessage({ id: d.id, error: String(x && x.message || x) }); }); };';
      const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' })), W = new Worker(url);
      W.onmessage = (e) => { const j = artJobs.get(e.data.id); if (!j) return; artJobs.delete(e.data.id); if (e.data.error) j.no(new Error(e.data.error)); else j.ok(e.data.blob); };
      W.onerror = (e) => { if (e.preventDefault) e.preventDefault(); artWorker = false; W.terminate(); const all = [...artJobs.values()]; artJobs.clear(); all.forEach(j => j.no(new Error('sharper artwork: the worker stopped'))); };
      artWorker = W;
    } catch (e){ artWorker = false; }
    return artWorker;
  }
  async function artRun(file){
    if (artStartWorker()){
      try { return await new Promise((ok, no) => { const id = ++artJobId; artJobs.set(id, { ok, no }); artWorker.postMessage({ id, file }); }); }
      catch (e){ if (/no WebGL2/.test(e.message)) artWorker = false; if (artWorker) throw e; }
    }
    // the worker can't draw here (an old browser): the same engine on the page, which still waits its turn between steps
    if (!(await srEnsureLoaded())) return null;
    if (!artLocal){
      const run = artSharpEngine(window.PP_SR_MODELS[ART_SHARP_MODEL], (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; });
      let line = Promise.resolve();
      artLocal = (f) => { const p = line.then(() => run(f)); line = p.catch(() => {}); return p; };
    }
    return artLocal(file);
  }
  // One at a time, in the order they were asked for, but only for pictures still on the page: after a quick change of
  // page the covers now showing come first. The left ones are let go, and asked for again if they are shown again.
  const artLine = [];
  let artBusy = false;
  async function artNext(){
    if (artBusy) return;
    artBusy = true;
    while (artLine.length){
      const j = artLine.shift();
      let u = null;
      if (artSharpOn && j.imgs.some(i => i.isConnected && i.getAttribute('src') === j.src)){
        u = '';
        try {
          let blob = await PPCovers.sharp(j.key, ART_SHARP_VER);   // the same cover on another song may just have been done
          if (blob === undefined){ blob = await artRun(j.file); PPCovers.setSharp(j.key, ART_SHARP_VER, blob); }
          if (blob) u = URL.createObjectURL(blob);
        } catch (e){ u = ''; }   // not saved: tried again at the next start
        artSharpCache.set(j.src, u);
      }
      artSharpPending.delete(j.src);
      j.ok(u);
    }
    artBusy = false;
  }
  // A saved copy is used at once; only covers without one join the line.
  async function artFind(j){
    try {
      const c = await PPCovers.open(j.src), had = await PPCovers.sharp(c.key, ART_SHARP_VER);
      if (had !== undefined){
        const u = had ? URL.createObjectURL(had) : '';
        artSharpCache.set(j.src, u); artSharpPending.delete(j.src); j.ok(u);
        return;
      }
      j.key = c.key; j.file = c.file; artLine.push(j); artNext();
    } catch (e){ artSharpCache.set(j.src, ''); artSharpPending.delete(j.src); j.ok(''); }   // e.g. a picture from another site that may not be read
  }
  function artSharpen(src, img){
    if (artSharpCache.has(src)) return Promise.resolve(artSharpCache.get(src));
    let j = artSharpPending.get(src);
    if (j) j.imgs.push(img);
    else {
      j = { src, imgs: [img] }; j.done = new Promise(ok => { j.ok = ok; });
      artSharpPending.set(src, j); artFind(j);
    }
    return j.done;
  }
  // One <img>: once it has loaded, if it is shown much bigger than it is, swap in the sharpened copy.
  function artSharpImg(img){
    if (!artSharpOn || !img || !img.isConnected) return;
    const src = img.getAttribute('src');
    if (!src || src === img.dataset.sharpUrl) return;
    const go = () => {
      if (img.getAttribute('src') !== src) return;
      const need = Math.max(img.clientWidth, img.clientHeight) * (window.devicePixelRatio || 1);
      if (!img.naturalWidth || Math.max(img.naturalWidth, img.naturalHeight) * 1.25 >= need) return;
      artSharpen(src, img).then(u => {
        if (!u || !artSharpOn || img.getAttribute('src') !== src) return;
        img.dataset.sharpUrl = u; img.dataset.sharpOf = src;
        img.src = u;
      });
    };
    if (img.complete && img.naturalWidth) requestAnimationFrame(go); else img.addEventListener('load', go, { once: true });
  }
  // Where artwork is shown big: the player's cover, the home cards and the mini-player.
  (function(){
    const scan = (root) => { if (root) root.querySelectorAll('.ph-thumb img, #pl-mini-art img').forEach(artSharpImg); };
    const art = document.getElementById('art-img');
    if (art) new MutationObserver(() => artSharpImg(art)).observe(art, { attributes: true, attributeFilter: ['src', 'style'] });
    const home = document.getElementById('pl-home');
    if (home) new MutationObserver((muts) => {
      muts.forEach(m => {
        if (m.type === 'attributes' && m.target.tagName === 'IMG') artSharpImg(m.target);
        m.addedNodes && m.addedNodes.forEach(n => { if (n.nodeType !== 1) return; if (n.tagName === 'IMG') artSharpImg(n); else scan(n); });
      });
    }).observe(home, { childList: true, subtree: true, attributes: true, attributeFilter: ['src'] });
    const mini = document.querySelector('#pl-mini-art img');
    if (mini) new MutationObserver(() => artSharpImg(mini)).observe(mini, { attributes: true, attributeFilter: ['src'] });
    const tog = document.getElementById('art-sharp-toggle');
    if (tog){
      tog.checked = artSharpOn;
      tog.addEventListener('change', () => {
        artSharpOn = tog.checked;
        try { localStorage.setItem(ART_SHARP_KEY, artSharpOn ? '1' : '0'); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); }
        // switched off: put the original pictures back
        if (!artSharpOn) document.querySelectorAll('img[data-sharp-of]').forEach(i => { if (i.getAttribute('src') === i.dataset.sharpUrl){ i.src = i.dataset.sharpOf; } delete i.dataset.sharpOf; delete i.dataset.sharpUrl; });
        else { if (art) artSharpImg(art); scan(home); scan(document); }
      });
    }
    if (art) artSharpImg(art);
    scan(home);
  })();

