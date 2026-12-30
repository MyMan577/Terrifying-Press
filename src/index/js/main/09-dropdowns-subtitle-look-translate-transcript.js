  // ---------- Keep anchored dropdowns on-screen ----------
  // The EQ/speed/sleep/viz-sensitivity/latency/subtitle/filter popovers
  // all anchor to their trigger button and open either above or below
  // it. On short viewports (a phone in landscape) there isn't always
  // room for the dropdown's full height on whichever side it opens, so
  // clamp it to whatever room is actually available and let it scroll
  // internally instead of running off-screen with no way to reach it.
  //
  // That only ever fixed vertical clipping. Horizontally these are all
  // anchored (left:0, right:0, or centered) relative to their own small
  // pill button, with no awareness of the viewport - a pill sitting near
  // the left or right edge of the screen (quick bar pills wrap/scroll on
  // narrow layouts, and the row itself can sit close to either edge) ends
  // up with its dropdown spilling off that edge and getting visually cut
  // off with no way to reach the clipped part. Every clamped dropdown gets
  // a `transform: translateX(var(--clamp-shift-x, 0px))` (additive to any
  // base transform, e.g. eq-dropdown's centering translateX(-50%)) that we
  // set here to nudge it back fully into view.
  // Where a menu really sits, as laid out, not as drawn this frame: the Refined look grows a menu from 0.4 of its size,
  // and a menu measured mid-grow (the page is measured again on every resize and scroll) came out at 0.4 of its width.
  // The copy moved out of the page kept that width: a narrow column that righted itself only when measured again later.
  // Its offsets from the box it is placed in ignore its own scaling; its sideways nudge (--clamp-shift-x) is added back.
  function ppLayoutRect(d){
    const p = d.offsetParent, pr = p ? p.getBoundingClientRect() : { left:0, top:0 };
    const left = pr.left + (p ? p.clientLeft : 0) + d.offsetLeft + (parseFloat(d.style.getPropertyValue('--clamp-shift-x')) || 0);
    const top = pr.top + (p ? p.clientTop : 0) + d.offsetTop, width = d.offsetWidth, height = d.offsetHeight;
    return { left, top, width, height, right:left + width, bottom:top + height };
  }
  // Moving a menu out of the page (or back) just as its grow starts left the grow waiting for good, the menu frozen at
  // 0.4 of its size: start any such waiting animation again once it is in its new place.
  function ppRestartStuck(d){
    if (!d.getAnimations) return;
    d.getAnimations().forEach(a => {
      if (a.currentTime !== null || (window.CSSTransition && a instanceof CSSTransition) || (window.CSSAnimation && a instanceof CSSAnimation)) return;
      try { a.cancel(); a.play(); } catch(e){}
    });
  }
  function clampDropdownToViewport(dropdown){
    if (!dropdown || !dropdown.classList.contains('open')) return;
    dropdown.style.maxHeight = '';
    dropdown.style.overflowY = '';
    dropdown.style.setProperty('--clamp-shift-x', '0px');
    // Dropdowns relocated into the settings menu become static, in-flow
    // content inside that panel's own scroll area, they don't need this.
    if (getComputedStyle(dropdown).position !== 'absolute') return;
    const margin = 10;
    const rect = ppLayoutRect(dropdown);
    const vh = window.innerHeight;
    const vw = window.innerWidth;
    let maxAllowed = null;
    if (rect.top < margin){
      maxAllowed = rect.bottom - margin;
    } else if (rect.bottom > vh - margin){
      maxAllowed = vh - rect.top - margin;
    }
    if (maxAllowed && maxAllowed > 60 && maxAllowed < rect.height){
      dropdown.style.maxHeight = maxAllowed + 'px';
      dropdown.style.overflowY = 'auto';
    }
    let shiftX = 0;
    if (rect.left < margin) shiftX = margin - rect.left;
    else if (rect.right > vw - margin) shiftX = (vw - margin) - rect.right;
    if (shiftX !== 0) dropdown.style.setProperty('--clamp-shift-x', shiftX + 'px');
  }
  const CLAMPED_DROPDOWN_IDS = ['subtitle-dropdown','filter-dropdown','pip-dropdown','viz-sens-dropdown','latency-dropdown','speed-dropdown','sleep-dropdown','ab-dropdown','eq-dropdown','memc-dropdown','upscale-dropdown','boost-dropdown','fx-dropdown'];
  function clampOpenDropdowns(){
    CLAMPED_DROPDOWN_IDS.forEach(id => clampDropdownToViewport(document.getElementById(id)));
  }
  window.addEventListener('resize', clampOpenDropdowns);
  window.addEventListener('orientationchange', () => setTimeout(clampOpenDropdowns, 60));

  // ---- Hoist open dropdowns above everything (incl. media controls) ----
  const PP_HOIST_IDS = CLAMPED_DROPDOWN_IDS.concat(['add-dropdown','sort-dropdown']);
  const ppHoisted = new Map(); // dropdown -> placeholder comment
  const ppPopupHost = () => document.fullscreenElement || document.body;
  function ppHoist(d){
    if (ppHoisted.has(d) || !d.classList.contains('open')) return;
    // A phone's sheet (pp-sheets.js) places itself along the bottom of the screen, but only while nothing round it
    // holds it in: inside the quick bar it was masked by the Turntable strip's faded edges (and a moving or tilted pill
    // boxes it in too), so Speed, Timer and A-B seemed not to open. It moves out of the page like the others, as it is.
    const sheet = d.classList.contains('pp-sheet') && getComputedStyle(d).position === 'fixed';
    if (!sheet && getComputedStyle(d).position !== 'absolute') return; // skip static ones in the settings menu
    const t0 = d.style.transition;
    d.style.transition = 'none';   // Refined look eases popovers in: measure where it ends up, not where the ease starts
    const r = ppLayoutRect(d);
    d.style.transition = t0;
    const ph = document.createComment('dropdown');
    d.parentNode.replaceChild(ph, d);
    ppHoisted.set(d, ph);
    ppPopupHost().appendChild(d);
    requestAnimationFrame(() => ppRestartStuck(d));
    if (sheet){ d.style.pointerEvents = 'auto'; return; }
    Object.assign(d.style, { position:'fixed', left:r.left+'px', top:Math.max(8, Math.min(r.top, window.innerHeight - r.height - 8))+'px',   // never above the screen's top edge
       right:'auto', bottom:'auto', transform:'none', width:r.width+'px', zIndex:'99980', pointerEvents:'auto' });
  }
  function ppUnhoist(d){
    const ph = ppHoisted.get(d); if (!ph) return;
    ppHoisted.delete(d);
    if (ph.parentNode) ph.parentNode.replaceChild(d, ph);
    ['position','left','top','right','bottom','transform','width','zIndex','pointerEvents'].forEach(p => { d.style[p] = ''; });
  }
  function ppRefreshPopups(e){
    if (e && e.target && e.target.closest && e.target.closest('[id$="-dropdown"]') && ppHoisted.has(e.target.closest('[id$="-dropdown"]'))) return;
    Array.from(ppHoisted.keys()).forEach(d => {
      // A scroll only moves a menu's button when it scrolls something round that button: every other scroll in the
      // page (a title gliding along, a list) used to move the menu out and back many times a second, which kept
      // restarting its grow so it stayed shrunken and jumped about.
      if (e && e.type === 'scroll' && e.target && e.target.nodeType === 1 && !e.target.contains(ppHoisted.get(d))) return;
      // its grow, if still running, ends here: the menu is already open, and moving it would only freeze the grow
      if (d.getAnimations) d.getAnimations().forEach(a => { if (!((window.CSSTransition && a instanceof CSSTransition) || (window.CSSAnimation && a instanceof CSSAnimation))) try { a.finish(); } catch(err){} });
      // Typing in one of its boxes (sleep minutes, A-B repeat...): moving it out of the page and back would drop the
      // focus and close the keyboard, which opening the keyboard itself triggers (it resizes the page). Leave it where
      // it is and only slide it up so the box stays above the keyboard. A fullscreen change still moves it (new host).
      const ae = document.activeElement;
      if (ae && ae !== d && d.contains(ae) && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName) && !(e && e.type === 'fullscreenchange')){
        ppKeepFocusVisible(d, ae); return;
      }
      // Moving it out of the page and back counts as a fresh insert, which would play the Refined look's fade-in again
      // (the menu vanished for a moment on every resize, scroll and return to the app). Move it with transitions off
      // and settle its style before turning them back on, so an open menu just stays open.
      const st = d.scrollTop, t0 = d.style.transition;
      d.style.transition = 'none';
      ppUnhoist(d);
      clampDropdownToViewport(d);
      ppHoist(d);
      void d.offsetWidth;
      d.style.transition = t0;
      d.scrollTop = st;
    });
  }
  PP_HOIST_IDS.forEach(id => {
    const d = document.getElementById(id); if (!d) return;
    new MutationObserver(() => {
      if (d.classList.contains('open')){ if (ppHoisted.has(d)) d.style.pointerEvents = 'auto'; else ppHoist(d); return; }
      if (!ppHoisted.has(d)) return;
      // Refined look: leave it in place while it fades out (moving it back in the page would cut the fade short)
      if (!document.body.classList.contains('pp-refined')){ ppUnhoist(d); return; }
      d.style.pointerEvents = 'none';
      setTimeout(() => { if (!d.classList.contains('open')) ppUnhoist(d); }, 320);
    })
      .observe(d, { attributes:true, attributeFilter:['class'] });
  });
  function ppKeepFocusVisible(d, el){
    const vh = window.visualViewport ? window.visualViewport.height : window.innerHeight;
    const r = el.getBoundingClientRect(), dr = d.getBoundingClientRect();
    const over = r.bottom - (vh - 10);
    if (over > 0) d.style.top = Math.max(8, dr.top - over) + 'px';
  }
  // A close button (X) on every pop-up menu that opens from a pill: in the player, taps outside the menu go to the
  // video's own tap and gesture handling instead, so tapping outside did not always close it. The X sends the same
  // "tap elsewhere" every menu already closes on. Hidden where these menus sit open in the Settings menu.
  PP_HOIST_IDS.forEach(id => {
    const d = document.getElementById(id);
    if (!d || d.querySelector(':scope > .pp-dd-x')) return;
    const x = document.createElement('button');
    x.type = 'button'; x.className = 'pp-dd-x'; x.setAttribute('aria-label', 'Close');
    x.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
    x.addEventListener('click', (e) => {
      e.stopPropagation();
      d.classList.remove('open');
      document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }));   // lets each menu reset its own button too
    });
    d.insertBefore(x, d.firstChild);
  });
  window.addEventListener('resize', ppRefreshPopups);
  if (window.visualViewport) window.visualViewport.addEventListener('resize', () => {
    const ae = document.activeElement;
    ppHoisted.forEach((ph, d) => { if (ae && d.contains(ae) && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)) ppKeepFocusVisible(d, ae); });
  });
  window.addEventListener('orientationchange', () => setTimeout(ppRefreshPopups, 80));
  document.addEventListener('fullscreenchange', ppRefreshPopups);
  document.addEventListener('scroll', ppRefreshPopups, true);

  subtitleBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    subtitleDropdown.classList.toggle('open');
    clampDropdownToViewport(subtitleDropdown);
  });
  subtitleDropdown.addEventListener('click', (e) => e.stopPropagation());
  document.addEventListener('click', () => subtitleDropdown.classList.remove('open'));

  subtitleLoadBtn.addEventListener('click', () => subtitleInput.click());
  subtitleInput.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    subtitleInput.value = '';
    if (!file) return;
    const cues = await readSubtitleFile(file);
    if (!cues.length){
      showToast('No subtitle lines found in \u201c' + file.name + '\u201d. Supported: .vtt, .srt, .ass, .ssa', 'error');
      return;                                  // keep whatever was loaded before
    }
    setSubtitleCues(cues, { on:true, offset:0, name:file.name });
    if (currentIndex !== -1){
      const ok = writeSubtitleEntry(tracks[currentIndex].dbId, { cues, on:true, offset:0, name:file.name });
      showToast('Loaded ' + cues.length + ' subtitle lines' + (ok ? '.' : ' (too large to keep after reload).'), ok ? '' : 'error');
    }
    subtitleDropdown.classList.remove('open');
  });
  subtitleOffBtn.addEventListener('click', () => {
    if (!subtitleCues.length) return;
    subtitlesOn = !subtitlesOn;
    subtitleLastText = null;
    updateSubtitleBtnState();
    renderSubtitleFrame();
    kickSubtitleLoop();
    persistSubtitleState(true);
    subtitleDropdown.classList.remove('open');
  });
  subtitleRemoveBtn.addEventListener('click', () => {
    if (currentIndex !== -1){
      const t = tracks[currentIndex];
      writeSubtitleEntry(t.dbId, null);
      // the same words are often saved as synced lyrics too: take them away as well, or they come back on the disc
      if (window.__ppLyrics && window.__ppLyrics.has(t.dbId)) window.__ppLyrics.set(t.dbId, '');
    }
    setSubtitleCues([]);
    subtitleDropdown.classList.remove('open');
  });
  function setSubtitleOffset(v){
    subtitleOffsetSec = Math.max(-600, Math.min(600, Math.round(v * 10) / 10));
    subtitleLastText = null;
    updateSubtitleBtnState();
    renderSubtitleFrame();
    persistSubtitleState(false);
  }
  subtitleOffsetRow.querySelectorAll('button').forEach(btn => {
    btn.addEventListener('click', () => {
      const d = parseFloat(btn.dataset.d);
      setSubtitleOffset(d === 0 ? 0 : subtitleOffsetSec + d);
    });
  });

  // ---- Preset buttons for timing controls ----
  // The same one-tap switch as the latency preset: a number box for your own value and a "Use N" button that jumps to
  // it, and tapping it again goes back to what was set before (or 0). Used for subtitle sync, the visualizer timing
  // and the captions' "Timing for this song" (vocal-separator.js), so a known delay is one tap away everywhere.
  window.ppPresetRow = function(o){
    const row = document.createElement('div');
    row.className = 'pp-preset-row';
    row.innerHTML = '<input type="number" inputmode="decimal"><button type="button"></button>';
    const inp = row.querySelector('input'), btn = row.querySelector('button');
    const round = v => o.unit === 's' ? Math.round(v * 10) / 10 : Math.round(v / o.step) * o.step;
    const clamp = v => Math.max(o.min, Math.min(o.max, round(v)));
    let preset = o.def, prev = null;
    try { const v = parseFloat(localStorage.getItem(o.key)); if (isFinite(v)) preset = clamp(v); } catch (e){}
    const fmt = v => o.unit === 's' ? (v > 0 ? '+' : '') + v.toFixed(1) + ' s' : (v > 0 ? '+' : '') + Math.round(v) + ' ms';
    const same = (a, b) => Math.abs(a - b) < o.step / 2;
    inp.min = o.min; inp.max = o.max; inp.step = o.step; inp.value = preset;
    inp.title = o.title || 'Your preset';
    const paint = () => {
      btn.textContent = 'Use ' + fmt(preset);
      let cur = 0; try { cur = +o.get() || 0; } catch(e){ if (typeof ppCaught === "function") ppCaught(e); }
      btn.classList.toggle('toggled', same(cur, preset));
      btn.disabled = !!(o.enabled && !o.enabled());
    };
    inp.addEventListener('input', () => {
      const v = parseFloat(inp.value); if (!isFinite(v)) return;
      preset = clamp(v);
      try { localStorage.setItem(o.key, String(preset)); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); }
      paint();
    });
    inp.addEventListener('change', () => { inp.value = preset; });
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const cur = +o.get() || 0;
      if (same(cur, preset)) o.set(prev != null && !same(prev, preset) ? prev : 0);
      else { prev = cur; o.set(preset); }
      paint();
    });
    row.addEventListener('click', (e) => e.stopPropagation());
    o.after.parentNode.insertBefore(row, o.after.nextSibling);
    paint(); setInterval(() => { if (!document.hidden && !ppRests() && row.offsetParent) paint(); }, 600);   // the value also changes from the other buttons
    return { paint };
  };
  ppPresetRow({ after: subtitleOffsetRow, key: 'ppPresetSubSync', unit: 's', def: 0.5, min: -60, max: 60, step: 0.1,
    title: 'Subtitle sync preset (seconds)', get: () => subtitleOffsetSec, set: setSubtitleOffset,
    enabled: () => !subtitleOffsetRow.querySelector('button').disabled });
  subtitleSizeRow.querySelectorAll('button').forEach(btn => {
    btn.addEventListener('click', () => {
      subtitleSizeRow.querySelectorAll('button').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      subtitleSize = btn.dataset.size;
      subtitleOverlay.classList.remove('size-s','size-l');
      if (subtitleSize === 's') subtitleOverlay.classList.add('size-s');
      if (subtitleSize === 'l') subtitleOverlay.classList.add('size-l');
      saveSettings(); subtitleOrient.keep();
    });
  });
  subtitlePosRow.querySelectorAll('button').forEach(btn => {
    btn.addEventListener('click', () => {
      subtitlePosRow.querySelectorAll('button').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      subtitlePos = btn.dataset.pos;
      applySubtitlePos();
      saveSettings(); subtitleOrient.keep();
    });
  });

  // Upright and sideways each keep their own subtitle spot and size. Before, there was one of each: a line dragged into
  // place sideways (the spot is kept as a share of the picture) landed somewhere else upright, and turning the phone
  // back never brought either one back. Now each way up remembers what was last set in it, and turning the phone puts
  // that back. A way up that was never set starts from the other one's.
  const subtitleOrient = (function(){
    const KEY = 'ppSubtitleByOrient';
    // the screen's own orientation where there is one: the window alone turns "sideways" when the keyboard opens
    const way = () => { const t = screen.orientation && screen.orientation.type; return t ? (t.indexOf('landscape') === 0 ? 'land' : 'port') : (window.innerWidth > window.innerHeight ? 'land' : 'port'); };
    let mem = {}; try { mem = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch(e){ mem = {}; }
    let cur = mem.last === 'land' || mem.last === 'port' ? mem.last : way();   // the way up the saved settings were last set in
    const save = () => { mem.last = cur; try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); } };
    const keep = () => { mem[cur] = { p: subtitlePos, x: subtitleX, y: subtitleY, z: subtitleSize }; save(); };
    function setSize(z){
      subtitleSize = z;
      subtitleOverlay.classList.remove('size-s','size-l');
      if (z === 's') subtitleOverlay.classList.add('size-s');
      if (z === 'l') subtitleOverlay.classList.add('size-l');
      subtitleSizeRow.querySelectorAll('button').forEach(b => b.classList.toggle('active', b.dataset.size === z));
    }
    function turn(){
      const now = way(); if (now === cur) return;
      if (!mem[cur]) mem[cur] = { p: subtitlePos, x: subtitleX, y: subtitleY, z: subtitleSize };
      cur = now;
      const m = mem[now];
      if (m && (m.p === 'top' || m.p === 'bottom' || m.p === 'custom')){
        subtitlePos = m.p;
        if (isFinite(+m.x) && isFinite(+m.y)){ subtitleX = +m.x; subtitleY = +m.y; }
        if (m.z === 's' || m.z === 'm' || m.z === 'l') setSize(m.z);
      }
      applySubtitlePos(); save(); saveSettings();
    }
    window.addEventListener('resize', () => setTimeout(turn, 60));
    window.addEventListener('orientationchange', () => setTimeout(turn, 160));
    setTimeout(turn, 1500);   // opened the other way up from where the saved settings were set
    return { keep };
  })();

  // Where the picture sits inside the video box (which also holds the black bars), as fractions of that box.
  function subtitlePicRect(){
    const vs = window.__ppViewScale;                                      // a forced aspect ratio: the picture is that shape, centered in the box
    if (vs) return { x:(1 - vs.sx) / 2, y:(1 - vs.sy) / 2, w:vs.sx, h:vs.sy };
    const area = subtitleOverlay.parentElement, W = area.clientWidth, H = area.clientHeight, vw = videoEl.videoWidth, vh = videoEl.videoHeight;
    if (!W || !H || !vw || !vh) return { x:0, y:0, w:1, h:1 };           // audio or not loaded yet: the whole box
    let cover = false; try { cover = getComputedStyle(window.PPNative && PPNative.raw ? PPNative.raw(videoEl) : videoEl).objectFit === 'cover'; } catch(err){ if (typeof ppCaught === "function") ppCaught(err); }   // in native mode videoEl is a Proxy, which getComputedStyle rejects: use the real element
    const sc = cover ? Math.max(W / vw, H / vh) : Math.min(W / vw, H / vh);
    const w = vw * sc / W, h = vh * sc / H;
    return { x:(1 - w) / 2, y:(1 - h) / 2, w, h };
  }
  // The saved spot (relative to the picture) turned into a spot in the box right now, kept inside the box.
  function subtitleBoxPos(){
    const r = subtitlePicRect(), area = subtitleOverlay.parentElement, W = area.clientWidth, H = area.clientHeight;
    let x = r.x + subtitleX * r.w, y = r.y + subtitleY * r.h;
    if (W && H){
      const hw = Math.min(0.5, subtitleText.offsetWidth / 2 / W), hh = Math.min(0.5, subtitleText.offsetHeight / 2 / H);
      x = Math.max(hw, Math.min(1 - hw, x)); y = Math.max(hh, Math.min(1 - hh, y));
    }
    return { x, y };
  }

  function applySubtitlePos(){
    subtitleOverlay.classList.toggle('pos-top', subtitlePos === 'top');
    subtitleOverlay.classList.toggle('pos-custom', subtitlePos === 'custom');
    const bp = subtitleBoxPos();
    subtitleOverlay.style.setProperty('--sub-x', bp.x);
    subtitleOverlay.style.setProperty('--sub-y', bp.y);
    subtitlePosRow.querySelectorAll('button').forEach(b => {
      b.classList.toggle('active', b.dataset.pos === subtitlePos);
    });
  }

  // Drag the subtitle line anywhere on the video. Presets stay as one-tap resets.
  (function(){
    let drag = null;
    subtitleText.addEventListener('click', e => e.stopPropagation());
    subtitleText.addEventListener('pointerdown', e => {
      if (e.button !== undefined && e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      const area = subtitleOverlay.parentElement.getBoundingClientRect();
      const r = subtitleText.getBoundingClientRect();
      if (!area.width || !area.height) return;
      const pr = subtitlePicRect();
      drag = {
        id: e.pointerId, area, pr,
        dx: (e.clientX - (r.left + r.width / 2)) / area.width,
        dy: (e.clientY - (r.top + r.height / 2)) / area.height,
        moved: false
      };
      subtitleX = ((r.left + r.width / 2 - area.left) / area.width - pr.x) / pr.w;   // stored relative to the picture
      subtitleY = ((r.top + r.height / 2 - area.top) / area.height - pr.y) / pr.h;
      subtitlePos = 'custom';
      applySubtitlePos();
      subtitleOverlay.classList.add('dragging');
      try { subtitleText.setPointerCapture(e.pointerId); } catch(err){}
    });
    subtitleText.addEventListener('pointermove', e => {
      if (!drag || e.pointerId !== drag.id) return;
      const { area } = drag;
      const hw = Math.min(0.5, subtitleText.offsetWidth / 2 / area.width);
      const hh = Math.min(0.5, subtitleText.offsetHeight / 2 / area.height);
      const x = (e.clientX - area.left) / area.width - drag.dx;
      const y = (e.clientY - area.top) / area.height - drag.dy;
      const bx = Math.max(hw, Math.min(1 - hw, x)), by = Math.max(hh, Math.min(1 - hh, y));
      subtitleX = (bx - drag.pr.x) / drag.pr.w;
      subtitleY = (by - drag.pr.y) / drag.pr.h;
      drag.moved = true;
      subtitleOverlay.style.setProperty('--sub-x', bx);
      subtitleOverlay.style.setProperty('--sub-y', by);
    });
    const end = e => {
      if (!drag || e.pointerId !== drag.id) return;
      drag = null;
      subtitleOverlay.classList.remove('dragging');
      subtitleX = +subtitleX.toFixed(4);
      subtitleY = +subtitleY.toFixed(4);
      saveSettings(); subtitleOrient.keep();
    };
    subtitleText.addEventListener('pointerup', end);
    subtitleText.addEventListener('pointercancel', end);

    // Rotation, fullscreen, window resize, or a new video all change the box and the picture inside it: put the line back on the same spot of the picture.
    const refit = () => { if (subtitlePos === 'custom' && !drag) applySubtitlePos(); };
    try { new ResizeObserver(refit).observe(subtitleOverlay.parentElement); } catch(err){ if (typeof ppCaught === "function") ppCaught(err); }
    videoEl.addEventListener('loadedmetadata', refit);
    videoEl.addEventListener('resize', refit);
    window.addEventListener('pp-viewscale', refit);
    window.addEventListener('orientationchange', () => setTimeout(refit, 120));

    // Sample line while the menu is open, so there is something to grab even between cues.
    new MutationObserver(() => {
      subtitlePreview = subtitleDropdown.classList.contains('open');
      subtitleLastText = null;
      renderSubtitleFrame();
    }).observe(subtitleDropdown, { attributes:true, attributeFilter:['class'] });
  })();

  // ---------- Subtitle look: presets, sliders, outline/shadow/background ----------
  const SUB_PRESETS = {
    box:     { scale:100, outline:0, shadow:0,  bg:70, lh:140, bold:0 },
    outline: { scale:100, outline:3, shadow:3,  bg:0,  lh:140, bold:1 },
    cinema:  { scale:110, outline:2, shadow:6,  bg:0,  lh:135, bold:0 }
  };
  const SUB_SLIDERS = [
    ['sub-scale', 'scale', v => v + '%'], ['sub-outline', 'outline', v => (v / 2) + 'px'], ['sub-shadow', 'shadow', v => v + 'px'],
    ['sub-bg', 'bg', v => v + '%'], ['sub-lh', 'lh', v => (v / 100).toFixed(1)]
  ];
  function applySubtitleStyle(){
    const st = subtitleStyle, o = st.outline / 2, sh = st.shadow, ts = [];
    if (o > 0) [[1,0],[-1,0],[0,1],[0,-1],[.7,.7],[-.7,.7],[.7,-.7],[-.7,-.7]].forEach(d => ts.push((d[0] * o).toFixed(2) + 'px ' + (d[1] * o).toFixed(2) + 'px 0 #000'));
    if (sh > 0) ts.push('0 ' + (sh / 3).toFixed(1) + 'px ' + sh + 'px rgba(0,0,0,.85)');
    const css = subtitleOverlay.style;
    css.setProperty('--sub-scale', st.scale / 100); css.setProperty('--sub-bg', st.bg / 100); css.setProperty('--sub-lh', st.lh / 100);
    css.setProperty('--sub-weight', st.bold ? 700 : 400); css.setProperty('--sub-ts', ts.join(',') || 'none');
    SUB_SLIDERS.forEach(([id, key, fmt]) => { const el = document.getElementById(id), lb = document.getElementById(id + '-val'); if (el) el.value = st[key]; if (lb) lb.textContent = fmt(st[key]); });
    document.querySelectorAll('#subtitle-toggle-row button').forEach(b => b.classList.toggle('active', !!st[b.dataset.tg]));
    document.querySelectorAll('#subtitle-preset-row button').forEach(b => { const pr = SUB_PRESETS[b.dataset.preset]; b.classList.toggle('active', Object.keys(pr).every(k => pr[k] === st[k])); });
    document.querySelectorAll('#sub-tr-mode-row button').forEach(b => b.classList.toggle('active', b.dataset.m === subtitleTrMode));
    subtitleLastText = null; renderSubtitleFrame();
  }
  SUB_SLIDERS.forEach(([id, key]) => {
    const el = document.getElementById(id);
    el.addEventListener('input', () => { subtitleStyle[key] = +el.value; applySubtitleStyle(); });
    el.addEventListener('change', saveSettings);
  });
  document.querySelectorAll('#subtitle-preset-row button').forEach(b => b.addEventListener('click', () => { Object.assign(subtitleStyle, SUB_PRESETS[b.dataset.preset]); applySubtitleStyle(); saveSettings(); }));
  document.querySelectorAll('#subtitle-toggle-row button').forEach(b => b.addEventListener('click', () => { subtitleStyle[b.dataset.tg] = subtitleStyle[b.dataset.tg] ? 0 : 1; applySubtitleStyle(); saveSettings(); }));

  // ---------- Translate subtitles (device translator, Android app only) ----------
  const subNT = () => window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.PPTranslate;
  const SUB_TR_LANGS = [['en','English'],['es','Spanish'],['fr','French'],['de','German'],['it','Italian'],['pt','Portuguese'],['nl','Dutch'],['tr','Turkish'],['id','Indonesian'],['sv','Swedish'],['pl','Polish'],['ru','Russian'],['uk','Ukrainian'],['ar','Arabic'],['hi','Hindi'],['ja','Japanese'],['ko','Korean'],['zh','Chinese'],['th','Thai'],['he','Hebrew'],['el','Greek']];
  const subTrLang = document.getElementById('sub-tr-lang'), subTrGo = document.getElementById('sub-tr-go'), subTrBlock = document.getElementById('sub-tr-block');
  subTrLang.innerHTML = SUB_TR_LANGS.map(l => '<option value="' + l[0] + '">' + l[1] + '</option>').join('');
  subTrLang.value = 'en';
  // Translator: ML Kit is the quick one (a whole film in seconds); Hy-MT3 and Hy-MT2 read better but take a while on long subtitles.
  const subTrEng = document.getElementById('sub-tr-eng');
  if (window.Capacitor && Capacitor.ppDesktop) subTrEng.querySelector('option[value="mlkit"]').remove();   // ML Kit is for phones only
  try { const v = localStorage.getItem('ppSubTrEng'); if (v && [...subTrEng.options].some(o => o.value === v)) subTrEng.value = v; } catch (e) {}
  subTrEng.addEventListener('change', () => { try { localStorage.setItem('ppSubTrEng', subTrEng.value); } catch (e) {} });
  let subTrBusy = false;
  function subTrUi(has){
    subTrBlock.style.display = subNT() ? '' : 'none';
    const any = subtitleCues.some(c => c.tr);
    subTrGo.disabled = !has || subTrBusy;
    document.querySelectorAll('#sub-tr-mode-row button').forEach(b => { b.disabled = !any; });
  }
  async function translateSubtitles(to){
    const NT = subNT(); if (!NT || !subtitleCues.length || subTrBusy) return;
    subTrBusy = true; subTrUi(true);
    const cues = subtitleCues, texts = cues.map(c => c.text.replace(/\s*\n\s*/g, ' ').trim()), uniq = Array.from(new Set(texts.filter(Boolean))), map = new Map();
    let from = '';
    try {
      const eng = subTrEng.value;
      if (eng !== 'mlkit' && window.ppHyTranslate){
        const name = eng === 'hymt2' ? 'Hy-MT2' : 'Hy-MT3';
        if (window.ppHyReady && !(await window.ppHyReady(eng)) && !confirm(name + ' is a one-time download of about 1.8 GB. Continue?')) throw null;
        const out = await window.ppHyTranslate(uniq, { model: eng, to, status: t => { subtitleStatus.textContent = t; }, alive: () => cues === subtitleCues });
        if (!out || cues !== subtitleCues) throw new Error('The video changed.');
        uniq.forEach((u, i) => map.set(u, String(out[i] || '').trim()));
      } else
      for (let a = 0; a < uniq.length; a += 15){
        subtitleStatus.textContent = 'Translating ' + a + ' of ' + uniq.length + ' lines' + (a ? '' : ' (first use downloads a language pack)') + '…';
        const r = await NT.translate({ lines: uniq.slice(a, a + 15), from, to });
        if (cues !== subtitleCues) throw new Error('The video changed.');
        if (!from && r.from) from = r.from;
        (r.lines || []).forEach((l, k) => map.set(uniq[a + k], String(l || '').trim()));
      }
      let n = 0; cues.forEach((c, i) => { const tr = map.get(texts[i]); c.tr = tr && tr !== texts[i] ? tr : ''; if (c.tr) n++; });
      if (!n) showToast('These subtitles already look like ' + subTrLang.options[subTrLang.selectedIndex].text + '.', 'error');
      else { subtitleTrLang = to; if (subtitleTrMode === 'orig') subtitleTrMode = 'both'; persistSubtitleState(true); saveSettings(); showToast('Translated ' + n + ' lines. Choose Original, Both or Translation under Show.'); }
    } catch (e){ if (e !== null) showToast('Could not translate: ' + String((e && e.message) || e).slice(0, 120), 'error'); }
    subTrBusy = false; subtitleLastText = null; updateSubtitleBtnState(); applySubtitleStyle();
  }
  subTrGo.addEventListener('click', () => translateSubtitles(subTrLang.value));
  document.querySelectorAll('#sub-tr-mode-row button').forEach(b => b.addEventListener('click', () => { subtitleTrMode = b.dataset.m; applySubtitleStyle(); saveSettings(); }));

  // ---------- Transcript: tap a line to jump, search, and a two-mark sync/drift fix ----------
  const subTx = document.getElementById('sub-tx'), subTxList = document.getElementById('sx-list'), subTxQ = document.getElementById('sx-q'), subTxInfo = document.getElementById('sx-info');
  const subTxApply = document.getElementById('sx-apply'), subTxUndoBtn = document.getElementById('sx-undo');
  let txOpen = false, txAnch = [], txUndo = null, txActive = -1, txEls = [];
  const txFmt = x => { x = Math.max(0, x); const h = Math.floor(x / 3600), m = Math.floor(x % 3600 / 60), sc = Math.floor(x % 60); return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(sc).padStart(2, '0'); };
  const txLat = () => Math.max(effLatencyMs(), 0) / 1000 + memcExtraSec;
  function txBuild(){
    subTxList.textContent = ''; txEls = []; txActive = -1;
    const fr = document.createDocumentFragment();
    subtitleCues.forEach((c, i) => {
      const r = document.createElement('div'); r.className = 'sx-row'; r.dataset.i = i;
      const t = document.createElement('span'); t.className = 'sx-t'; t.textContent = txFmt(c.start + subtitleOffsetSec);
      const x = document.createElement('span'); x.className = 'sx-x'; x.textContent = c.text;
      if (c.tr){ const y = document.createElement('span'); y.className = 'sx-tr'; y.textContent = c.tr; x.appendChild(y); }
      const m = document.createElement('button'); m.className = 'sx-m'; m.textContent = 'Mark';
      r.appendChild(t); r.appendChild(x); r.appendChild(m); fr.appendChild(r); txEls.push(r);
    });
    subTxList.appendChild(fr); txFilter(); txMarks();
  }
  function txFilter(){
    const q = subTxQ.value.trim().toLowerCase();
    txEls.forEach((r, i) => { const c = subtitleCues[i]; r.style.display = !q || (c.text + ' ' + (c.tr || '')).toLowerCase().indexOf(q) !== -1 ? '' : 'none'; });
  }
  function txMarks(){
    txEls.forEach((r, i) => { const on = txAnch.some(a => a.i === i); r.classList.toggle('mk', on); r.querySelector('.sx-m').textContent = on ? 'Marked' : 'Mark'; });
    subTxInfo.textContent = txAnch.length === 0 ? 'No marks' : txAnch.length === 1 ? '1 mark: shifts all lines. Add a second far away to fix drift.' : '2 marks: shifts and stretches to fit.';
    subTxApply.disabled = txAnch.length === 0; subTxUndoBtn.disabled = !txUndo;
  }
  function txMark(i){
    if (txAnch.some(a => a.i === i)){ txAnch = txAnch.filter(a => a.i !== i); }
    else { if (txAnch.length >= 2) txAnch.shift(); txAnch.push({ i, s: subtitleCues[i].start + subtitleOffsetSec, p: videoEl.currentTime - txLat() }); }
    txMarks();
  }
  function txApply(){
    if (!txAnch.length) return;
    const an = txAnch.slice().sort((a, b) => a.s - b.s); let a = 1, b = an[0].p - an[0].s;
    if (an.length === 2){
      if (Math.abs(an[1].s - an[0].s) < 60){ showToast('Pick two lines at least a minute apart.', 'error'); return; }
      a = (an[1].p - an[0].p) / (an[1].s - an[0].s);
      if (!(a > 0.8 && a < 1.25)){ showToast('Those marks do not line up (speed ' + a.toFixed(3) + 'x). Check which lines you marked.', 'error'); return; }
      b = an[0].p - a * an[0].s;
    }
    txUndo = { cues: subtitleCues.map(c => Object.assign({}, c)), offset: subtitleOffsetSec };
    const out = subtitleCues.map(c => Object.assign({}, c, { start: Math.max(0, a * (c.start + subtitleOffsetSec) + b), end: Math.max(0.1, a * (c.end + subtitleOffsetSec) + b) }));
    setSubtitleCues(out, { on: subtitlesOn, offset: 0, name: subtitleFileName, trLang: subtitleTrLang });
    persistSubtitleState(true); txAnch = []; txBuild();
    showToast('Sync fixed' + (an.length === 2 ? ' (speed ' + a.toFixed(4) + 'x).' : '.'));
  }
  function txRefresh(){ if (txOpen){ txAnch = []; txBuild(); } }
  function txTick(){
    if (!txOpen || !subtitleCues.length) return;
    const t = videoEl.currentTime - txLat() - subtitleOffsetSec; let lo = 0, hi = subtitleCues.length - 1, idx = -1;
    while (lo <= hi){ const mid = (lo + hi) >> 1; if (subtitleCues[mid].start <= t){ idx = mid; lo = mid + 1; } else hi = mid - 1; }
    if (idx === txActive) return;
    if (txActive >= 0 && txEls[txActive]) txEls[txActive].classList.remove('on');
    txActive = idx; const el = txEls[idx];
    if (el){ el.classList.add('on'); if (!subTxQ.value.trim() && el.style.display !== 'none') el.scrollIntoView({ block: 'center' }); }
  }
  function txSet(on){ txOpen = on; subTx.classList.toggle('open', on); if (on){ txAnch = []; txBuild(); txTick(); } }
  document.getElementById('sub-tx-btn').addEventListener('click', () => { subtitleDropdown.classList.remove('open'); if (subtitleCues.length) txSet(true); });
  document.getElementById('sx-close').addEventListener('click', () => txSet(false));
  document.getElementById('sx-clear').addEventListener('click', () => { txAnch = []; txMarks(); });
  subTxApply.addEventListener('click', txApply);
  subTxUndoBtn.addEventListener('click', () => {
    if (!txUndo) return; const u = txUndo; txUndo = null;
    setSubtitleCues(u.cues, { on: subtitlesOn, offset: u.offset, name: subtitleFileName, trLang: subtitleTrLang }); persistSubtitleState(true); txAnch = []; txBuild(); showToast('Sync change undone.');
  });
  subTxQ.addEventListener('input', txFilter);
  subTxList.addEventListener('click', e => {
    const r = e.target.closest('.sx-row'); if (!r) return; const i = +r.dataset.i;
    if (e.target.classList.contains('sx-m')){ txMark(i); return; }
    videoEl.currentTime = Math.max(0, subtitleCues[i].start + subtitleOffsetSec + txLat() - 0.05);
  });
  videoEl.addEventListener('timeupdate', txTick); videoEl.addEventListener('seeked', txTick);

  function applySubtitleColor(color){
    subtitleColor = color;
    subtitleOverlay.style.setProperty('--subtitle-color', color);
    subtitleColorCustom.value = color;
    subtitleColorRow.querySelectorAll('button[data-color]').forEach(b => {
      b.classList.toggle('active', b.dataset.color.toLowerCase() === color.toLowerCase());
    });
  }
  function applySubtitleFont(font){
    subtitleFont = font;
    subtitleOverlay.style.setProperty('--subtitle-font', SUBTITLE_FONTS[font] || SUBTITLE_FONTS.default);
    subtitleFontRow.querySelectorAll('button').forEach(b => {
      b.classList.toggle('active', b.dataset.font === font);
    });
  }
  subtitleColorRow.querySelectorAll('button[data-color]').forEach(btn => {
    btn.addEventListener('click', () => {
      applySubtitleColor(btn.dataset.color);
      saveSettings();
    });
  });
  subtitleColorCustom.addEventListener('input', () => {
    applySubtitleColor(subtitleColorCustom.value);
    saveSettings();
  });
  subtitleFontRow.querySelectorAll('button').forEach(btn => {
    btn.addEventListener('click', () => {
      applySubtitleFont(btn.dataset.font);
      saveSettings();
    });
  });

