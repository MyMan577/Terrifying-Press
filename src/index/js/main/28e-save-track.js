  // ---------- Download track (Player Menu > Download track, its quick bar pill, or Song info) ----------
  // Saves the whole song or video as it came in: the same bytes under the same file name, never re-encoded, so its sound,
  // tags, cover and anything else inside stay as they were. What only the library knows (a cover you picked, lyrics or
  // subtitles, tags you edited) goes next to it in files of the same name, because putting it inside would change the file.
  // A song that is one part of a whole-album file (CUE sheet) is taken out of it on its own, still without loss
  // (SongCutter.java): the file is a new one, so the song's tags and cover go inside it.
  (function(){
    const btn = document.getElementById('download-btn');
    let busy = false;
    const stemOf = n => n.replace(/\.[^.]+$/, '');
    const b64Of = b => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = () => rej(r.error); r.readAsDataURL(b); });
    const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.platform || '') && navigator.maxTouchPoints > 1);

    function fallbackName(t){
      const ext = (t.convertedFromVideo ? t._origExt : t.ext) || (t.kind === 'video' ? 'mp4' : 'mp3');
      return (String(t.title || 'track').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_').trim().slice(0, 150) || 'track') + '.' + ext;
    }
    function nameOf(t){ return String(t.fileName || '').split(/[\\/]/).pop().trim(); }

    const uriOf = t => String(t.nativeUri || '').split('#pp-cue=')[0];
    // One part of an album file? Not when the sheet gives every song a file of its own: then it is a file like any other.
    function isPart(t){
      if (t.cueStart == null) return false;
      const album = tracks.find(x => x.dbId === t.cueOf), len = album && album.duration;
      return !(t.cueStart < 0.01 && (t.cueEnd == null ? !tracks.some(x => x !== t && x.cueOf === t.cueOf) : len > 0 && Math.abs(len - t.cueEnd) < 0.5));
    }
    async function cueOf(t){
      const album = tracks.find(x => x.dbId === t.cueOf) || {}, art = t.artDbId ? await dbGet(t.artDbId) : album.artDbId ? await dbGet(album.artDbId) : null;
      const s = v => v == null ? '' : String(v);
      return { start: t.cueStart, end: t.cueEnd > t.cueStart ? t.cueEnd : 0, title: s(t.title), artist: t.artist === 'Unknown artist' ? '' : s(t.artist), album: s(t.album), albumArtist: s(t.albumArtist || album.albumArtist),
        composer: s(t.composer), genre: s(t.genre), year: s(t.year), track: s(t.trackNo), disc: s(t.disc), cover: art && art.size ? await b64Of(art) : '', art: s(t.nativeArt) };
    }

    // The tags inside the file, in the library's own names. {} when it has none or they cannot be read.
    async function tagsInFile(t, blob){
      try {
        if (t.nativeUri){
          const r = await PPNative.lib.mediaDetails([uriOf(t)]), o = (r && r.items && r.items[0]) || {};
          return { title: o.title, artist: o.artist, album: o.album, albumArtist: o.albumArtist, composer: o.composer, genre: o.genre, year: o.year, trackNo: o.track, disc: o.disc };
        }
        if (!blob) return {};
        const J = await jsmediatagsReady; if (!J) return {};
        const tags = await new Promise(res => { setTimeout(() => res(null), 4000); J.read(blob, { onSuccess: x => res(x.tags), onError: () => res(null) }); });
        if (!tags) return {};
        const one = k => { const v = tags[k], d = v && typeof v === 'object' && 'data' in v ? v.data : v; return d == null ? '' : String(typeof d === 'object' ? (d.track || d.disk || '') : d).trim(); };
        const first = (...ks) => { for (const k of ks){ const v = one(k); if (v) return v; } return ''; };
        return { title: tags.title, artist: tags.artist, album: tags.album, genre: tags.genre, year: tags.year, trackNo: tags.track,
          disc: first('TPOS', 'disk', 'DISCNUMBER', 'discnumber'), albumArtist: first('TPE2', 'aART', 'ALBUMARTIST', 'albumartist', 'ALBUM ARTIST'), composer: first('TCOM', '\u00a9wrt', 'COMPOSER', 'composer'),
          picture: tags.picture ? new Uint8Array(tags.picture.data) : null, lyrics: typeof tags.lyrics === 'string' ? tags.lyrics : (tags.lyrics && tags.lyrics.lyrics) || '' };
      } catch(e){ return {}; }
    }
    // Tags changed in the library that the file does not have
    function editedTags(t, inFile, name){
      const NUM = { year: 1, trackNo: 1, disc: 1 };
      const LABEL = { title: 'Title', artist: 'Artist', album: 'Album', albumArtist: 'Album artist', composer: 'Composer', genre: 'Genre', year: 'Year', trackNo: 'Track number', disc: 'Disc' };
      const norm = (k, v) => v == null ? '' : NUM[k] ? String(parseInt(String(v).split('/')[0], 10) || '') : String(v).trim();
      const lines = [];
      Object.keys(LABEL).forEach(k => {
        const mine = norm(k, t[k]), theirs = norm(k, inFile[k]);
        if (!mine || mine === theirs) return;
        if (k === 'title' && !theirs && mine === stemOf(name)) return;               // no title tag: the library shows the file name
        if (k === 'artist' && (mine === 'Unknown artist' || mine === 'Video')) return;   // what the library shows for "none"
        lines.push(LABEL[k] + ': ' + mine);
      });
      return lines;
    }
    async function sameBytes(blob, bytes){
      if (!bytes || blob.size !== bytes.length) return false;
      const a = new Uint8Array(await blob.arrayBuffer());
      for (let i = 0; i < a.length; i++) if (a[i] !== bytes[i]) return false;
      return true;
    }
    // A video added in the browser gets a frame of itself as its picture: that is not something to keep apart
    async function isOwnFrame(t, blob){
      const w = t.width || t._origWidth, h = t.height || t._origHeight;
      if ((t.nativeUri && !t.nativeLocal) || !w || !h || !/jpeg/.test(blob.type) || !(t.kind === 'video' || t.convertedFromVideo)) return false;
      try {
        const b = await createImageBitmap(blob), fw = Math.min(1920, w), same = b.width === fw && Math.abs(b.height - fw * h / w) <= 1;
        if (b.close) b.close();
        return same;
      } catch(e){ return false; }
    }
    function toSrt(cues, off, text){
      const at = s => { const ms = Math.max(0, Math.round((s + off) * 1000)), p = (n, w) => String(n).padStart(w, '0');
        return p(Math.floor(ms / 3600000), 2) + ':' + p(Math.floor(ms / 60000) % 60, 2) + ':' + p(Math.floor(ms / 1000) % 60, 2) + ',' + p(ms % 1000, 3); };
      return cues.filter(text).map((c, i) => (i + 1) + '\n' + at(c.start) + ' --> ' + at(c.end) + '\n' + text(c) + '\n').join('\n');
    }

    // [{ end: what follows the song's name, blob, what, cover }]
    async function extrasOf(t, blob, name){
      const out = [], part = isPart(t), inFile = part ? {} : await tagsInFile(t, blob);
      const add = (end, what, text) => out.push({ end, what, blob: new Blob([text], { type: 'text/plain' }) });
      const art = t.artDbId && !part ? await dbGet(t.artDbId) : null;
      if (art && art.size && !(await sameBytes(art, inFile.picture)) && !(await isOwnFrame(t, art))) out.push({ end: '.' + coverExt(art), what: 'cover', blob: art, cover: true });
      const lrc = ppJson(PP_LRC_KEY)[t.dbId] || '', subs = getSavedSubtitleEntry(t.dbId);
      if (lrc.trim() && lrc.trim() !== (inFile.lyrics || '').trim()) add('.lrc', 'lyrics', lrc);
      if (subs){
        // a song's words are often saved both ways: once is enough
        if (t.kind === 'video' || !lrc.trim()) add('.srt', t.kind === 'video' ? 'subtitles' : 'lyrics', toSrt(subs.cues, subs.offset, c => c.text));
        if (subs.cues.some(c => c.tr)) add('.' + ((subs.trLang || '').replace(/[^\w-]/g, '') || 'translated') + '.srt', 'translation', toSrt(subs.cues, subs.offset, c => c.tr));
      }
      const edits = part ? [] : editedTags(t, inFile, name);
      if (edits.length) add('.details.txt', 'edited details', edits.join('\n') + '\n');
      return out;
    }
    const listOf = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];

    function browserSave(blob, name){
      const url = URL.createObjectURL(blob), a = document.createElement('a');
      a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 120000);
    }

    async function download(t){
      if (!t){ showToast('Play something first.'); return; }
      if (t.remoteUrl && !t.nativeUri){ showToast('This plays from the internet or another device, so there is no file here to save.'); return; }
      if (busy){ showToast('Still saving the last one…'); return; }
      busy = true; if (btn) btn.disabled = true;
      try {
        const P = window.Capacitor && Capacitor.Plugins, app = !!(P && P.PPBackup && P.PPBackup.saveFile);
        const blob = t.nativeUri ? null : (await dbGet(t.dbId)) || (t.url ? await fetch(t._origUrl || t.url).then(r => r.blob()) : null);
        if (!t.nativeUri && !(blob && blob.size)) throw new Error('its file could not be found');
        let name = nameOf(t) || (t.nativeUri && !t.nativeLocal ? '' : fallbackName(t)), kept = [], place = '';
        const part = isPart(t);
        if (part || (t.size || 0) > 60 * 1024 * 1024) showToast('Saving ' + (t.title || 'the file') + '…');
        const extras = await extrasOf(t, blob, name || fallbackName(t));

        if (t.nativeUri && app){
          const list = [];
          for (const x of extras) list.push({ end: x.end, what: x.what, cover: !!x.cover, data: await b64Of(x.blob) });
          const r = await P.PPBackup.saveFile({ uri: uriOf(t), cue: part ? await cueOf(t) : undefined, name, fallback: fallbackName(t), extras: list });
          name = r.name || name; place = r.location || ''; kept = (r.kept || '').split('|').filter(Boolean);
          if (r.failed) showToast('Could not save its ' + listOf(r.failed.split('|').filter(Boolean)) + '.', 'warn');
        } else if (part){
          throw new Error('one song of a CUE sheet can only be saved in the Android app');
        } else if (t.nativeUri){
          throw new Error('this needs Android 10 or newer');
        } else {
          if (!name) name = fallbackName(t);
          const base = stemOf(name), files = [{ blob, name }].concat(extras.map(x => ({ blob: x.blob, name: base + x.end })));
          kept = extras.map(x => x.what);
          if (P && P.PPBackup){
            // Kept inside the app's own storage: a plain type, so Android leaves the file name as it is
            for (const f of files) await window.ppSaveBlob(new Blob([f.blob], { type: 'application/octet-stream' }), f.name);
            place = 'Download/Press Play';
          } else {
            let shared = false;
            if (isIOS() && navigator.canShare){   // iPhone and iPad: one share sheet with every file in it ("Save to Files")
              const F = files.map(f => new File([f.blob], f.name, { type: t.convertedFromVideo && f.blob === blob ? 'video/mp4' : f.blob.type || 'application/octet-stream' }));
              if (navigator.canShare({ files: F })){
                try { await navigator.share({ files: F }); shared = true; }
                catch(e){ if (e && e.name === 'AbortError') return; }
              }
            }
            if (!shared) for (let i = 0; i < files.length; i++){
              if (i) await new Promise(r => setTimeout(r, 400));   // browsers drop downloads started in the same moment
              browserSave(files[i].blob, files[i].name);
            }
          }
        }
        kept = kept.filter((x, i) => kept.indexOf(x) === i);
        showToast((place ? 'Saved ' : 'Downloaded ') + name + (kept.length ? ' with its ' + listOf(kept) : '') + (place ? ' to ' + place : '') + '.');
      } catch(e){
        showToast('Could not save this track: ' + ((e && e.message) || 'unknown error'), 'error');
      } finally { busy = false; if (btn) btn.disabled = false; }
    }
    window.ppDownloadTrack = download;
    if (btn) btn.addEventListener('click', () => download(tracks[currentIndex]));
  })();
