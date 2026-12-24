// ===================== Tutorial: Bloopy shows you around =====================
// Chapters of steps. Each step points at a real part of the app: the screen dims, that spot stays bright (and, when the step
// asks for it, tappable), small Bloopy flies over and taps it, and big Bloopy says the line in his box at the bottom (at the
// top when the spot is low on the screen). A step can wait for the user to do the thing; "Do it" makes small Bloopy do it.
// Chapters practice on Bloopy's demo songs (made here, kept in memory only: main part 29c), and chapters that change
// settings put them back at the end (a snapshot of localStorage, restored with a reload that comes back to the end card).
// Progress is kept in localStorage 'ppTutV1'. Offered once on a new install only (ppInstalledAt); always in Settings > Updates & about.
(function(){
  'use strict';
  var KEY = 'ppTutV1', RESUME = 'ppTutResume', LIB_KEY = 'playerPlaylistMeta';
  var body = document.body;
  var S = (function(){ try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch(e){ return {}; } })();
  S.done = S.done || {};
  function save(){ try { localStorage.setItem(KEY, JSON.stringify(S)); } catch(e){} }
  var NATIVE = !!(window.PPNative && window.PPNative.available);
  var LITE = (function(){ try { return localStorage.getItem('ppLiteMode') === '1'; } catch(e){ return false; } })();
  var sleep = function(ms){ return new Promise(function(r){ setTimeout(r, ms); }); };
  function api(){ return window.__ppApi || null; }
  function H(){ return window.__ppTut || null; }
  function vis(el){
    if (!el || !el.isConnected || el.hidden) return false;
    var r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return false;   // shown, even if scrolled out of view
    if (r.right <= 0 || r.left >= innerWidth) return false;
    var cs = getComputedStyle(el); return cs.display !== 'none' && cs.visibility !== 'hidden' && +cs.opacity > 0.05;
  }
  // the first visible match of 'a || b || c'; a selector may also be an element or a function
  function find(sel, any){
    if (!sel) return null;
    if (typeof sel === 'function'){ try { return find(sel(), any); } catch(e){ return null; } }
    if (sel.nodeType) return any || vis(sel) ? sel : null;
    var parts = String(sel).split('||');
    for (var i = 0; i < parts.length; i++){
      var list; try { list = document.querySelectorAll(parts[i].trim()); } catch(e){ continue; }
      for (var j = 0; j < list.length; j++) if (any || vis(list[j])) return list[j];
    }
    return null;
  }
  function until(fn, ms){
    return new Promise(function(res){
      var t0 = Date.now();
      (function tick(){ var ok = false; try { ok = !!fn(); } catch(e){}
        if (ok) return res(true); if (Date.now() - t0 > (ms || 4000)) return res(false); setTimeout(tick, 100); })();
    });
  }
  function click(el){ el = find(el, true); if (el) try { el.click(); } catch(e){} return el; }
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"]/g, function(c){ return { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' }[c]; }); }

  // ---------- Bloopy ----------
  var blN = 0;
  function blSvg(face, cls){
    var g = 'ptug' + (++blN);
    return '<svg class="ptu-bl' + (cls ? ' ' + cls : '') + '" data-face="' + (face || 'smile') + '" viewBox="-8 -14 80 80" aria-hidden="true">' +
      '<defs><radialGradient id="' + g + '" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#fff" stop-opacity=".5"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".35"/></radialGradient></defs>' +
      '<circle class="bd" cx="32" cy="34" r="24"/><circle cx="32" cy="34" r="24" fill="url(#' + g + ')"/>' +
      '<circle cx="15.5" cy="40" r="3.4" fill="#ff9fb0" opacity=".45"/><circle cx="48.5" cy="40" r="3.4" fill="#ff9fb0" opacity=".45"/>' +
      '<g data-f="smile shrug" class="blink"><circle class="eye" cx="24" cy="31" r="5.5"/><circle class="eye" cx="40" cy="31" r="5.5"/><circle class="pu" cx="25" cy="32" r="2.6"/><circle class="pu" cx="41" cy="32" r="2.6"/></g>' +
      '<g data-f="excited"><circle class="eye" cx="24" cy="30" r="7"/><circle class="eye" cx="40" cy="30" r="7"/><circle class="pu" cx="25" cy="31" r="3.2"/><circle class="pu" cx="41" cy="31" r="3.2"/><circle cx="26.4" cy="29" r="1.1" fill="#fff"/><circle cx="42.4" cy="29" r="1.1" fill="#fff"/></g>' +
      '<path class="ink" data-f="happy proud wave" d="M18 33q6-7 12 0M34 33q6-7 12 0"/>' +
      '<path class="ink" data-f="shrug" d="M17 24l9-3M47 24l-9-3"/>' +
      '<path class="ink" data-f="smile wave" d="M25 43q7 6 14 0"/>' +
      '<path data-f="happy proud excited" d="M24 41q8 10 16 0z" fill="#2a0b10"/>' +
      '<path class="ink" data-f="shrug" d="M25 45q3.5-2.5 7 0t7 0"/>' +
      '<g class="crown"><path d="M17 15L19-1l7.5 8L32-6l5.5 13L45-1l2 16z" fill="#ffd34d" stroke="#c9961a" stroke-width="1.2" stroke-linejoin="round"/><path d="M18 12h28" stroke="#c9961a" stroke-width="1.2"/><circle cx="32" cy="-6" r="2.3" fill="#ff4d6d"/><circle cx="19" cy="-1" r="1.8" fill="#4dc3ff"/><circle cx="45" cy="-1" r="1.8" fill="#4dc3ff"/></g>' +
      '</svg>';
  }

  // ---------- the overlay ----------
  var root, blk = {}, hole, ring, mini, dock, boxesEl, boxEl, txt, whereEl, nextBtn, backBtn, exitBtn, big, bigSvg, modal, card;
  function build(){
    if (root) return;
    root = document.createElement('div'); root.id = 'pp-tut'; root.hidden = true;
    root.innerHTML = '<div class="ptu-blk" data-b="t"></div><div class="ptu-blk" data-b="b"></div><div class="ptu-blk" data-b="l"></div><div class="ptu-blk" data-b="r"></div>' +
      '<div class="ptu-hole"></div><div class="ptu-ring" hidden></div><div class="ptu-mini gone">' + blSvg('smile') + '</div>' +
      '<div class="ptu-dock hide"><div class="ptu-col"><div class="ptu-boxes"></div><div class="ptu-box" role="dialog" aria-live="polite"><div class="ptu-txt"></div>' +
      '<div class="ptu-bar"><button type="button" class="ptu-x" aria-label="Exit the tutorial">✕</button><button type="button" class="ptu-back" aria-label="Back">‹ Back</button><span class="ptu-where"></span><button type="button" class="ptu-next">Next ▸</button></div></div></div>' +
      '<div class="ptu-big" aria-label="Bloopy"><div class="ptu-blw">' + blSvg('smile') + '</div></div></div>' +
      '<div class="ptu-modal" hidden><div class="ptu-card"></div></div>';
    body.appendChild(root);
    ['t','b','l','r'].forEach(function(k){ blk[k] = root.querySelector('[data-b="' + k + '"]'); });
    hole = root.querySelector('.ptu-hole'); ring = root.querySelector('.ptu-ring'); mini = root.querySelector('.ptu-mini');
    dock = root.querySelector('.ptu-dock'); boxesEl = root.querySelector('.ptu-boxes'); boxEl = root.querySelector('.ptu-box');
    txt = root.querySelector('.ptu-txt'); whereEl = root.querySelector('.ptu-where'); nextBtn = root.querySelector('.ptu-next');
    backBtn = root.querySelector('.ptu-back'); exitBtn = root.querySelector('.ptu-x'); big = root.querySelector('.ptu-big');
    bigSvg = big.querySelector('.ptu-bl'); modal = root.querySelector('.ptu-modal'); card = root.querySelector('.ptu-card');
    nextBtn.addEventListener('click', onNext);
    backBtn.addEventListener('click', function(){ goBack(); });
    exitBtn.addEventListener('click', function(){ exit(); });
    big.addEventListener('click', function(){ if (!typed) finishTyping(); else onNext(); });
    txt.addEventListener('click', function(){ if (!typed) finishTyping(); else if (R && !cur().wait) onNext(); });
    Object.keys(blk).forEach(function(k){ blk[k].addEventListener('click', function(){ if (!typed) finishTyping(); else nudge(); }); });
    hole.addEventListener('click', function(){ nudge(); });
    // a "pass" step: once the user taps the bright spot, the dim lifts so whatever it opens (a sheet, a picker, a dialog)
    // can be used; Bloopy's box moves to the top and waits there.
    document.addEventListener('click', function(e){
      if (!R || R.passTok !== R.tok || !R.el || root.contains(e.target)) return;
      var els = Array.isArray(R.el) ? R.el : [R.el];
      if (els.some(function(x){ return x.contains(e.target); })){ root.classList.add('ptu-open'); dock.classList.add('top'); }
    }, true);
    addEventListener('resize', function(){ if (R) place(); });
    // taps on the tour's own parts are not taps "outside" the app's open menus: keep them from reaching the page
    ['click','pointerdown','pointerup','mousedown','mouseup','touchstart','touchend'].forEach(function(t){
      root.addEventListener(t, function(e){ if (e.target.closest('.ptu-dock, .ptu-modal, .ptu-blk')) e.stopPropagation(); });
    });
  }
  function nudge(){ nextBtn.classList.remove('blinky'); void nextBtn.offsetWidth; nextBtn.classList.add('blinky'); }
  function setRect(el, x, y, w, h){ el.style.left = x + 'px'; el.style.top = y + 'px'; el.style.width = Math.max(0, w) + 'px'; el.style.height = Math.max(0, h) + 'px'; }
  function rectOf(t){
    var els = Array.isArray(t) ? t : [t], r = null;
    els.forEach(function(e){ if (!e) return; var b = e.getBoundingClientRect(); if (b.width < 1 && b.height < 1) return;
      r = r ? { left: Math.min(r.left, b.left), top: Math.min(r.top, b.top), right: Math.max(r.right, b.right), bottom: Math.max(r.bottom, b.bottom) } : { left: b.left, top: b.top, right: b.right, bottom: b.bottom }; });
    return r;
  }
  var lastKey = '';
  function spotlight(r){
    var W = innerWidth, Hh = innerHeight;
    if (!r){ setRect(blk.t, 0, 0, W, Hh); setRect(blk.b, 0, Hh, W, 0); setRect(blk.l, 0, 0, 0, 0); setRect(blk.r, 0, 0, 0, 0); setRect(hole, 0, 0, 0, 0); ring.hidden = true; return; }
    var p = 6, x = Math.max(0, r.left - p), y = Math.max(0, r.top - p), x2 = Math.min(W, r.right + p), y2 = Math.min(Hh, r.bottom + p);
    setRect(blk.t, 0, 0, W, y); setRect(blk.b, 0, y2, W, Hh - y2); setRect(blk.l, 0, y, x, y2 - y); setRect(blk.r, x2, y, W - x2, y2 - y);
    setRect(hole, x, y, x2 - x, y2 - y); setRect(ring, x, y, x2 - x, y2 - y); ring.hidden = false;
  }
  var miniAt = null;
  function moveMini(x, y){
    x = Math.max(4, Math.min(innerWidth - 48, x)); y = Math.max(4, Math.min(innerHeight - 48, y));
    if (miniAt && (Math.abs(miniAt[0] - x) > 20 || Math.abs(miniAt[1] - y) > 20)) trail(miniAt[0] + 22, miniAt[1] + 22, x + 22, y + 22);
    miniAt = [x, y]; mini.style.transform = 'translate(' + x + 'px,' + y + 'px)'; mini.classList.remove('gone');
  }
  function trail(x1, y1, x2, y2){
    if (body.classList.contains('ptu-calm')) return;
    for (var i = 1; i <= 6; i++) (function(i){ setTimeout(function(){
      var s = document.createElement('div'); s.className = 'ptu-spark'; var k = i / 7;
      s.style.left = (x1 + (x2 - x1) * k + (Math.random() * 10 - 5)) + 'px'; s.style.top = (y1 + (y2 - y1) * k + (Math.random() * 10 - 5)) + 'px';
      root.appendChild(s); setTimeout(function(){ s.remove(); }, 800); }, i * 90); })(i);
  }
  function tapAt(r, then){
    var cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2;
    moveMini(cx - 10, cy - 34);
    setTimeout(function(){
      mini.classList.remove('tap'); void mini.offsetWidth; mini.classList.add('tap');
      setTimeout(function(){ var rp = document.createElement('div'); rp.className = 'ptu-ripple'; rp.style.left = cx + 'px'; rp.style.top = cy + 'px'; root.appendChild(rp); setTimeout(function(){ rp.remove(); }, 700); if (then) then(); }, 180);
    }, 450);
  }
  function setFace(f){ bigSvg.setAttribute('data-face', f || 'smile'); }

  // ---------- text: **bold**, __underline__, {{rainbow}}; typed out a letter at a time ----------
  var typed = true, typeT = null;
  function fmt(s){
    return esc(s).replace(/\{\{(.+?)\}\}/g, function(_, w){ return '<span class="ptu-rb">' + w.split('').map(function(c){ return c === ' ' ? ' ' : '<i>' + c + '</i>'; }).join('') + '</span>'; })
      .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/__(.+?)__/g, '<u>$1</u>');
  }
  function wrapChars(node){
    [].slice.call(node.childNodes).forEach(function(n){
      if (n.nodeType === 3){
        var f = document.createDocumentFragment();
        n.textContent.split('').forEach(function(c){ var s = document.createElement('span'); s.className = 'c'; s.textContent = c; f.appendChild(s); });
        n.parentNode.replaceChild(f, n);
      } else if (n.tagName === 'I'){ n.classList.add('c'); }
      else wrapChars(n);
    });
  }
  function say(s){
    clearTimeout(typeT); txt.classList.remove('done'); txt.innerHTML = fmt(s); wrapChars(txt);
    var cs = txt.querySelectorAll('.c'), i = 0; typed = false; big.classList.add('talk');
    if (body.classList.contains('ptu-calm') || !cs.length){ finishTyping(); return; }
    (function step(){
      if (typed) return;
      for (var k = 0; k < 2 && i < cs.length; k++) cs[i++].classList.add('on');
      if (i >= cs.length){ finishTyping(); return; }
      typeT = setTimeout(step, 28);
    })();
  }
  function finishTyping(){
    clearTimeout(typeT); typed = true; big.classList.remove('talk');
    [].forEach.call(txt.querySelectorAll('.c'), function(c){ c.classList.add('on'); }); txt.classList.add('done');
  }
  function showBoxes(list){
    boxesEl.innerHTML = '';
    (list || []).forEach(function(b, n){
      var d = document.createElement('div'); d.className = 'ptu-ib'; d.style.animationDelay = (n * 60) + 'ms';
      d.innerHTML = (b.img ? '<img alt="" src="' + esc(b.img) + '">' : '') + '<b>' + fmt(b.t) + '</b>' + (b.d ? '<small>' + fmt(b.d) + '</small>' : '');
      boxesEl.appendChild(d);
    });
  }

  // ---------- the runner ----------
  var CH = [];       // filled in by pp-tutorial-chapters (below)
  var R = null;      // { ch, i, tok, ctx, hist, el }
  var tickT = null, waitT = null;
  function cur(){ return R ? R.ch.steps[R.i] : null; }
  function val(v){ return typeof v === 'function' ? v(R.ctx, T) : v; }
  function place(){
    var s = cur(); if (!s) return;
    var el = target(s);
    R.el = el && (!Array.isArray(el) || el.length) ? el : null;
    var r = R.el ? rectOf(R.el) : null;
    var key = r ? [r.left, r.top, r.right, r.bottom].map(Math.round).join(',') : 'none';
    if (key !== lastKey){
      lastKey = key; spotlight(r);
      var low = r && (r.top + r.bottom) / 2 > innerHeight * 0.52 && r.top > innerHeight * 0.38;
      if (!root.classList.contains('ptu-open')) dock.classList.toggle('top', !!(s.top || low) && !s.bottom);
      if (r) moveMini(Math.min(r.right - 14, innerWidth - 52), r.top - 40 < 4 ? r.bottom + 2 : r.top - 40);
      else { var b = boxEl.getBoundingClientRect(); moveMini(b.left + 14, dock.classList.contains('top') ? b.bottom + 6 : b.top - 50); }
    }
  }
  // a step's target: a selector, an element, a function, or a list of them (the spotlight then covers them all)
  function target(s){
    if (!s.at) return null;
    var a; try { a = val(s.at); } catch(e){ return null; }
    return Array.isArray(a) ? a.map(function(x){ return find(x); }).filter(Boolean) : find(a);
  }
  function stopTimers(){ clearInterval(tickT); clearInterval(waitT); tickT = waitT = null; }
  async function show(i, dir){
    var tok = ++R.tok; stopTimers();
    if (body.lastElementChild !== root) body.appendChild(root);   // stay above layers the app adds later (Layout studio, sheets)
    var ch = R.ch, s = ch.steps[i];
    if (!s){ finishChapter(); return; }
    if (s.skip){ var sk = false; try { sk = !!s.skip(R.ctx, T); } catch(e){}
      if (sk){ show(dir < 0 ? i - 1 : i + 1, dir); return; } }
    if (i < 0){ show(0, 1); return; }
    R.i = i; lastKey = ''; R.doing = -1; R.loading = true;
    boxesEl.innerHTML = ''; ring.hidden = true;
    if (s.pre){ dock.classList.add('hide'); try { await s.pre(R.ctx, T); } catch(e){ console.warn('tutorial pre', e); } if (!R || tok !== R.tok) return; await sleep(220); if (!R || tok !== R.tok) return; }
    var el0 = target(s);
    if (el0 && !Array.isArray(el0) && el0.scrollIntoView){ var r0 = el0.getBoundingClientRect(); if (r0.top < 60 || r0.bottom > innerHeight - 220) try { el0.scrollIntoView({ block: 'center', behavior: 'instant' }); } catch(e){ el0.scrollIntoView(); } }
    root.classList.toggle('ptu-touch', !!(s.wait || s.free));
    root.classList.remove('ptu-open');
    if (s.pass) R.passTok = tok;
    bigSvg.classList.toggle('crowned', !!s.crown);
    setFace(val(s.face) || 'smile');
    dock.classList.remove('hide');
    place();
    say(val(s.say) || ''); R.loading = false;
    showBoxes(val(s.boxes));
    var n = ch.steps.length;
    whereEl.textContent = ch.name + (s.where ? ' · ' + val(s.where) : '');
    backBtn.hidden = !R.hist.length;
    var choices = val(s.choices);
    if (choices){ nextBtn.textContent = choices[0]; nextBtn.classList.remove('wait'); }
    else if (s.wait){ nextBtn.textContent = s.doit === false ? 'Skip ▸' : 'Do it ▸'; nextBtn.classList.add('wait'); }
    else { nextBtn.textContent = R.i >= n - 1 ? 'Done ▸' : 'Next ▸'; nextBtn.classList.remove('wait'); }
    exitBtn.textContent = choices && choices[1] ? choices[1] : '✕';
    R.shownAt = Date.now();
    tickT = setInterval(function(){ if (R && tok === R.tok) place(); }, 250);
    if (s.wait){
      var hit = 0;
      waitT = setInterval(function(){
        if (!R || tok !== R.tok){ clearInterval(waitT); return; }
        var ok = false; try { ok = !!s.wait(R.ctx, T); } catch(e){}
        if (s.onTick) try { s.onTick(R.ctx, T); } catch(e){}
        if (ok && ++hit >= 2){ clearInterval(waitT); setTimeout(function(){ if (R && tok === R.tok) advance(); }, s.after != null ? s.after : 450); }
      }, 150);
    }
  }
  function advance(){
    var s = cur(); if (!s) return;
    if (s.post) try { s.post(R.ctx, T); } catch(e){ console.warn('tutorial post', e); }
    R.hist.push(R.i); show(R.i + 1, 1);
  }
  function goBack(){ if (!R || !R.hist.length) return; show(R.hist.pop(), -1); }
  function onNext(){
    if (!R || R.loading) return;
    if (!typed){ finishTyping(); return; }
    var s = cur(); if (!s) return;
    if (Date.now() - (R.shownAt || 0) < 350 || R.doing === R.tok) return;   // a double tap must not skip the next card
    if (s.onChoice && val(s.choices)){ s.onChoice(0, R.ctx, T); return; }
    if (!s.wait){ advance(); return; }
    if (s.doit === false){ R.ctx.skipped = true; advance(); return; }
    var tok = R.tok, el = R.el, r = el ? rectOf(el) : null;
    R.doing = tok;
    var run = function(){
      if (!R || tok !== R.tok) return;
      try { if (s.doit) s.doit(R.ctx, T); else if (el && !Array.isArray(el)) el.click(); } catch(e){ console.warn('tutorial doit', e); }
      setTimeout(function(){ if (R && tok === R.tok) advance(); }, 2600);   // if the wait never comes true, move on anyway
    };
    if (r) tapAt(r, run); else run();
  }

  // ---------- chapters: start, end, restore ----------
  function avail(ch){ if (!ch.avail) return ''; try { return ch.avail(T) || ''; } catch(e){ return ''; } }
  function snapshot(){ var o = {}; for (var i = 0; i < localStorage.length; i++){ var k = localStorage.key(i); o[k] = localStorage.getItem(k); } return o; }
  var VOLATILE = /^(ppTut|playerPlaylistMeta$|ppPlayLog|ppErrLog|ppErrorLog|pp-?errlog|ppHeartbeat|ppLastSeen|ppSession|playerState|ppCtx|ppPos|lastPosition|ppxp|ppvLog)/i;
  function changedKeys(snap){
    var out = [], seen = {};
    for (var i = 0; i < localStorage.length; i++){ var k = localStorage.key(i); seen[k] = 1; if (!VOLATILE.test(k) && snap[k] !== localStorage.getItem(k)) out.push(k); }
    Object.keys(snap).forEach(function(k){ if (!seen[k] && !VOLATILE.test(k)) out.push(k); });
    return out;
  }
  function restore(snap){
    changedKeys(snap).forEach(function(k){ try { if (snap[k] == null) localStorage.removeItem(k); else localStorage.setItem(k, snap[k]); } catch(e){} });
  }
  function start(id, opts){
    build();
    var ch = CH.find(function(c){ return c.id === id; }); if (!ch) return;
    if (R) cleanupRun(true);
    modal.hidden = true; root.hidden = false; body.classList.add('ptu-on');
    body.classList.toggle('ptu-calm', !!S.calm);
    R = { ch: ch, i: 0, tok: 0, hist: [], ctx: Object.assign({ first: false }, opts || {}), el: null };
    if (ch.restore) R.snap = snapshot();
    show(0, 1);
  }
  function cleanupRun(silent){
    if (!R) return;
    stopTimers(); var r = R; R = null;
    try { if (r.ch.cleanup) r.ch.cleanup(r.ctx, T); } catch(e){ console.warn('tutorial cleanup', e); }
    commonCleanup();
    if (r.snap && changedKeys(r.snap).length){ restore(r.snap); return 'reload'; }
    return '';
  }
  function commonCleanup(){
    var h = H(); if (!h) return;
    try { h.exitSelect(); } catch(e){}
    try { if (h.searchQuery()) h.search(''); } catch(e){}
    try { h.hideReal(false); } catch(e){}
    try { if (h.hasDemo()) h.removeDemo(); } catch(e){}
  }
  function reloadTo(chId){ try { sessionStorage.setItem(RESUME, chId); } catch(e){} location.reload(); }
  function finishChapter(){
    var ch = R.ch; S.done[ch.id] = Date.now(); save();
    var res = cleanupRun();
    if (res === 'reload'){ reloadTo(ch.id); return; }
    endCard(ch);
  }
  function exit(force){
    var s = cur();
    if (!force && s && s.onChoice && val(s.choices)){ s.onChoice(1, R.ctx, T); return; }
    var id = R && R.ch.id, res = cleanupRun();
    close();
    if (res === 'reload'){ try { sessionStorage.setItem(RESUME, 'menu:' + id); } catch(e){} location.reload(); }
  }
  function close(){
    stopTimers(); R = null;
    if (root){ root.hidden = true; modal.hidden = true; dock.classList.add('hide'); mini.classList.add('gone'); miniAt = null; }
    body.classList.remove('ptu-on');
  }
  function nextAvail(ch){
    var i = CH.indexOf(ch);
    for (var k = i + 1; k < CH.length; k++) if (!avail(CH[k])) return CH[k];
    return null;
  }
  function confetti(){
    if (body.classList.contains('ptu-calm')) return;
    var cols = ['#ef3b4b','#ffd34d','#4be38a','#3ac4ff','#8c6bff','#ff4dc4'];
    for (var i = 0; i < 70; i++){ var c = document.createElement('div'); c.className = 'ptu-confetti';
      c.style.left = (Math.random() * 100) + 'vw'; c.style.background = cols[i % cols.length]; c.style.animationDuration = (1.6 + Math.random() * 1.8) + 's'; c.style.animationDelay = (Math.random() * .6) + 's';
      root.appendChild(c); setTimeout(function(x){ return function(){ x.remove(); }; }(c), 4200); }
  }
  function cardOpen(html){
    build(); root.hidden = false; body.classList.add('ptu-on');
    dock.classList.add('hide'); mini.classList.add('gone'); miniAt = null; spotlight(null); ring.hidden = true;
    blk.t.style.background = 'transparent';
    if (body.lastElementChild !== root) body.appendChild(root);
    card.innerHTML = html; modal.hidden = false;
  }
  function cardClose(){ modal.hidden = true; blk.t.style.background = ''; }
  function endCard(ch){
    var nx = nextAvail(ch), last = !nx;
    cardOpen((last ? '<div class="ptu-trophy">🏆</div>' : '') + '<div class="ptu-cbl">' + blSvg('proud', last ? 'crowned' : '') + '</div>' +
      '<h3>Congratulations! You now know all there is to know about <b>' + esc(ch.endName || ch.name) + '</b>! What\'s next?</h3>' +
      '<div class="ptu-btns">' + (nx ? '<button type="button" class="main" data-a="next">Next: ' + esc(nx.name) + ' ▸</button>' : '<button type="button" class="main" data-a="exit">Finish 🏆</button>') +
      '<button type="button" data-a="menu">Tutorial menu</button>' + (nx ? '<button type="button" data-a="exit">Exit</button>' : '') + '</div>');
    if (last) confetti();
    card.querySelectorAll('[data-a]').forEach(function(b){ b.addEventListener('click', function(){
      var a = b.dataset.a; cardClose();
      if (a === 'next') start(nx.id); else if (a === 'menu') menu(); else close();
    }); });
  }
  function menu(){
    var doneN = CH.filter(function(c){ return S.done[c.id]; }).length;
    cardOpen('<div class="ptu-cbl">' + blSvg('happy') + '</div><h3>Tutorial</h3><p>Pick a chapter. ' + (doneN ? doneN + ' of ' + CH.length + ' done!' : 'Start anywhere you like.') + '</p>' +
      '<div class="ptu-list">' + CH.map(function(c, n){
        var why = avail(c);
        return '<button type="button" class="ptu-li' + (S.done[c.id] ? ' done' : '') + '" data-ch="' + c.id + '"' + (why ? ' disabled' : '') + '><span class="n">' + (S.done[c.id] ? '✓' : n + 1) + '</span><span><b>' + esc(c.name) + '</b><small>' + esc(why || c.desc || '') + '</small></span></button>';
      }).join('') + '</div><div class="ptu-btns"><button type="button" class="main" data-a="begin">Start from the beginning</button>' +
      '<button type="button" data-a="calm">' + (S.calm ? 'Turn animations back on' : 'Fewer animations') + '</button><button type="button" data-a="close">Close</button></div>');
    card.querySelectorAll('[data-ch]').forEach(function(b){ b.addEventListener('click', function(){ cardClose(); start(b.dataset.ch); }); });
    card.querySelectorAll('[data-a]').forEach(function(b){ b.addEventListener('click', function(){
      var a = b.dataset.a;
      if (a === 'calm'){ S.calm = !S.calm; save(); body.classList.toggle('ptu-calm', !!S.calm); menu(); return; }
      cardClose(); if (a === 'begin') start(CH[0].id); else close();
    }); });
  }

  // ---------- the phone's Back button and Escape close the tour ----------
  var origBack = window.ppBack;
  window.ppBack = function(){
    if (root && !root.hidden){ if (R) exit(); else { cardClose(); close(); } return true; }
    return origBack ? origBack.apply(this, arguments) : false;
  };
  // (No history step of its own: the player, menus and pages the tour opens push and pop theirs, and must not close it.
  // The phone's Back reaches the tour through ppBack above.)
  addEventListener('keydown', function(e){ if (e.key === 'Escape' && root && !root.hidden){ e.stopPropagation(); e.preventDefault(); window.ppBack(); } }, true);

  // ---------- helpers the chapters use ----------
  var T = {
    find: find, vis: vis, click: click, until: until, sleep: sleep, api: api, hooks: H, NATIVE: NATIVE, LITE: LITE, blSvg: blSvg, confetti: confetti,
    playerOpen: function(){ return body.hasAttribute('data-pl-player'); },
    async closeLayers(){
      var h = H(); if (h) try { h.exitSelect(); } catch(e){}
      if (find('#menu-close-btn')) click('#menu-close-btn');
      ['#speed-dropdown','#ab-dropdown','#sleep-dropdown','#add-dropdown','#sort-dropdown','#pl-shuffle-menu'].forEach(function(s){ var d = find(s); if (d){ var w = d.closest('[id$="-wrap"]'); if (w) w.classList.remove('open'); d.classList.remove('open'); if (s === '#pl-shuffle-menu') d.hidden = true; } });
      try { document.body.dispatchEvent(new MouseEvent('click', { bubbles: true })); } catch(e){}
      await sleep(120);
    },
    async closePlayer(){ await T.closeLayers(); if (T.playerOpen()){ click('#pl-back'); await until(function(){ return !T.playerOpen(); }, 1500); } },
    async openPlayer(){ if (!T.playerOpen()){ click('#pl-mini'); await until(T.playerOpen, 1500); await sleep(250); } },
    async tab(name){
      await T.closePlayer();
      if (find('#pp-games')) { try { history.back(); } catch(e){} await sleep(250); }
      click('#pl-tabbar [aria-label="' + name + '"]'); await sleep(350);
    },
    async demo(opts){
      opts = opts || {};
      var h = H(); if (!h) return [];
      if (!h.hasDemo()){ var list = await Demo.songs(); R && (R.ctx.demoIds = h.addDemo(list)); }
      else if (R && !R.ctx.demoIds){ R.ctx.demoIds = api().tracks().filter(function(t){ return t._tut; }).map(function(t){ return t.dbId; }); }
      h.hideReal(true, opts.reveal || null);
      return R ? R.ctx.demoIds : [];
    },
    demoIndex: function(n){ var h = H(), ids = R && R.ctx.demoIds; return h && ids ? h.indexOf(ids[n || 0]) : -1; },
    demoRow: function(n){ var i = T.demoIndex(n); return i < 0 ? null : document.querySelector('#playlist .track[data-drag-idx="' + i + '"]'); },
    playingDemo: function(){ var a = api(); if (!a) return false; var t = a.tracks()[a.currentIndex()]; return !!(t && t._tut); },
    playDemo: function(n){ var a = api(), ids = R && R.ctx.demoIds, h = H(); if (!a || !ids) return;
      var q = ids.map(function(id){ return h.indexOf(id); }).filter(function(i){ return i >= 0; }); var i = T.demoIndex(n || 0); if (i >= 0) a.play(i, q); },
    menuOpen: function(){ return !!find('#menu-close-btn'); },
    async openMenu(){ if (!T.menuOpen()){ click('#menu-btn'); await until(T.menuOpen, 1500); await sleep(300); } },
    say: function(s){ say(s); },
    next: function(){ advance(); },
    pass: function(){ root.classList.add('ptu-open'); dock.classList.add('top'); },
    // the first visible element under root whose own text matches re (for rows that have no id)
    byText: function(rootSel, re, pick){
      var r0 = find(rootSel, true); if (!r0) return null;
      var all = r0.querySelectorAll(pick || 'button, label, .settings-row, div, span');
      for (var i = 0; i < all.length; i++){ var e = all[i]; if (re.test((e.textContent || '').trim()) && vis(e)) { var kid = [].find.call(e.children, function(k){ return re.test((k.textContent || '').trim()); }); if (!kid) return e; } }
      return null;
    },
    scrollTo: function(sel){ var e = find(sel, true); if (e) try { e.scrollIntoView({ block: 'center' }); } catch(x){} return e; },
    start: start, menu: menu, close: close, exit: function(){ exit(true); }, reloadTo: reloadTo, state: S, save: save
  };

  // ---------- Bloopy's demo songs, cover art and video ----------
  var Demo = (function(){
    var cache = null;
    function rng(seed){ return function(){ seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }
    var NOTE = function(m){ return 440 * Math.pow(2, (m - 69) / 12); };
    // a small instrumental: drums, bass, chords and a lead line, in a key and at a tempo of its own
    function song(o){
      var sr = 22050, sec = o.sec || 24, n = sr * sec, out = new Float32Array(n), r = rng(o.seed);
      var beat = 60 / o.bpm, bar = beat * 4, scale = o.minor ? [0,2,3,5,7,8,10] : [0,2,4,5,7,9,11];
      var prog = o.prog, root = o.root;
      function chordAt(t){ return prog[Math.floor(t / bar) % prog.length]; }
      function add(i0, len, fn){ for (var i = 0; i < len && i0 + i < n; i++) out[i0 + i] += fn(i / sr); }
      for (var b = 0; b * beat < sec; b++){
        var t = b * beat, i0 = Math.floor(t * sr);
        if (o.kick.indexOf(b % 4) >= 0) add(i0, sr * .35, function(x){ return Math.sin(2 * Math.PI * (50 + 90 * Math.exp(-x * 28)) * x) * Math.exp(-x * 9) * .9; });
        if (b % 4 === 1 || b % 4 === 3) add(i0, sr * .2, function(x){ return (Math.random() * 2 - 1) * Math.exp(-x * 22) * .35 + Math.sin(2 * Math.PI * 190 * x) * Math.exp(-x * 30) * .25; });
        for (var h = 0; h < 2; h++){ var last = 0; add(Math.floor((t + h * beat / 2) * sr), sr * .05, function(x){ var v = Math.random() * 2 - 1, d = v - last; last = v; return d * Math.exp(-x * 90) * .12; }); }
        var deg = chordAt(t), bassF = NOTE(root - 12 + scale[deg % 7]);
        for (var e = 0; e < 2; e++) add(Math.floor((t + e * beat / 2) * sr), sr * beat / 2, function(x){ var p = 2 * Math.PI * bassF * x; return (Math.sin(p) + .45 * Math.sin(2 * p) + .2 * Math.sin(3 * p)) * Math.exp(-x * 5) * .32; });
        if (b % 4 === 0){ var tri = [0, 2, 4].map(function(k){ var d2 = deg + k; return NOTE(root + scale[d2 % 7] + 12 * Math.floor(d2 / 7)); });
          add(i0, sr * bar, function(x){ var env = Math.min(1, x * 6) * Math.exp(-x * .9); return tri.reduce(function(a, f){ var ph = (f * x) % 1; return a + (4 * Math.abs(ph - .5) - 1); }, 0) * env * .07; }); }
        for (var m = 0; m < 2; m++){
          if (r() < o.rest) continue;
          var md = deg + [0, 2, 4, 5, 7][Math.floor(r() * 5)], mf = NOTE(root + 12 + scale[md % 7] + 12 * Math.floor(md / 7)), ml = beat / 2 * (r() < .3 ? 2 : 1);
          add(Math.floor((t + m * beat / 2) * sr), sr * ml, function(x){ var p = 2 * Math.PI * mf * x; var env = Math.min(1, x * 40) * Math.exp(-x * 3.5); return (Math.sin(p) + .3 * Math.sin(3 * p) + .12 * Math.sin(5 * p)) * env * .16 * (1 + .03 * Math.sin(2 * Math.PI * 5 * x)); });
        }
      }
      var peak = 0; for (var i = 0; i < n; i++){ var v = Math.tanh(out[i] * 1.1); out[i] = v; if (Math.abs(v) > peak) peak = Math.abs(v); }
      var fade = sr * 1.2, g = .85 / (peak || 1);
      var buf = new ArrayBuffer(44 + n * 2), dv = new DataView(buf);
      function str(p, s){ for (var k = 0; k < s.length; k++) dv.setUint8(p + k, s.charCodeAt(k)); }
      str(0, 'RIFF'); dv.setUint32(4, 36 + n * 2, true); str(8, 'WAVE'); str(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
      dv.setUint32(24, sr, true); dv.setUint32(28, sr * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true); str(36, 'data'); dv.setUint32(40, n * 2, true);
      for (var j = 0; j < n; j++){ var fv = out[j] * g * Math.min(1, j / (sr * .05), (n - j) / fade); dv.setInt16(44 + j * 2, Math.max(-1, Math.min(1, fv)) * 32767, true); }
      return new Blob([buf], { type: 'audio/wav' });
    }
    function cover(a, b, title){
      return new Promise(function(res){
        var c = document.createElement('canvas'); c.width = c.height = 256; var x = c.getContext('2d');
        var gr = x.createLinearGradient(0, 0, 256, 256); gr.addColorStop(0, a); gr.addColorStop(1, b); x.fillStyle = gr; x.fillRect(0, 0, 256, 256);
        x.fillStyle = '#ef3b4b'; x.beginPath(); x.arc(128, 116, 62, 0, Math.PI * 2); x.fill();
        x.fillStyle = 'rgba(255,255,255,.25)'; x.beginPath(); x.arc(108, 92, 26, 0, Math.PI * 2); x.fill();
        [[110, 108], [146, 108]].forEach(function(p){ x.fillStyle = '#fff'; x.beginPath(); x.arc(p[0], p[1], 13, 0, Math.PI * 2); x.fill(); x.fillStyle = '#1a1a22'; x.beginPath(); x.arc(p[0] + 2, p[1] + 2, 6, 0, Math.PI * 2); x.fill(); });
        x.strokeStyle = '#2a0b10'; x.lineWidth = 6; x.lineCap = 'round'; x.beginPath(); x.moveTo(112, 140); x.quadraticCurveTo(128, 154, 144, 140); x.stroke();
        x.fillStyle = '#fff'; x.font = 'bold 22px system-ui, sans-serif'; x.textAlign = 'center'; x.fillText(title, 128, 222);
        c.toBlob(function(bl){ res(bl); }, 'image/png');
      });
    }
    var LIST = [
      { title: 'Bounce House', artist: 'Bloopy', album: 'Jelly Jams', genre: 'Pop', year: 2026, bpm: 118, root: 60, prog: [0, 4, 5, 3], kick: [0, 2], rest: .25, seed: 7, cv: ['#ff8a6a', '#7a3fa8'] },
      { title: 'Red Balloon', artist: 'Bloopy', album: 'Jelly Jams', genre: 'Pop', year: 2026, bpm: 104, root: 65, prog: [0, 5, 3, 4], kick: [0, 2], rest: .35, seed: 21, cv: ['#ff8a6a', '#7a3fa8'] },
      { title: 'Night Wobble', artist: 'DJ Boing', album: 'Late Bounce', genre: 'Electronic', year: 2025, bpm: 126, root: 57, minor: true, prog: [0, 5, 2, 6], kick: [0, 1, 2, 3], rest: .3, seed: 33, cv: ['#242b63', '#3ac4ff'] },
      { title: 'Slow Jelly', artist: 'DJ Boing', album: 'Late Bounce', genre: 'Chill', year: 2025, bpm: 84, root: 62, minor: true, prog: [0, 3, 4, 0], kick: [0], rest: .5, seed: 48, cv: ['#242b63', '#3ac4ff'] },
      { title: 'Sunny Squish', artist: 'The Gummies', album: 'Sticky Summer', genre: 'Funk', year: 2024, bpm: 110, root: 67, prog: [0, 3, 0, 4], kick: [0, 2, 3], rest: .2, seed: 59, cv: ['#ffd34d', '#4be38a'] }
    ];
    async function songs(){
      if (cache) return cache;
      var covers = {}, out = [];
      for (var i = 0; i < LIST.length; i++){
        var d = LIST[i];
        if (!covers[d.album]) covers[d.album] = await cover(d.cv[0], d.cv[1], d.album);
        out.push({ blob: song(Object.assign({ sec: 24 }, d)), title: d.title, artist: d.artist, album: d.album, genre: d.genre, year: d.year, duration: 24, art: covers[d.album] });
        await sleep(0);
      }
      cache = out; return out;
    }
    // a few seconds of Bloopy bouncing, recorded from a canvas
    function video(){
      return new Promise(function(res){
        if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream){ res(null); return; }
        var c = document.createElement('canvas'); c.width = 640; c.height = 360; var x = c.getContext('2d');
        var st = c.captureStream(30), type = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find(function(t){ return MediaRecorder.isTypeSupported(t); });
        if (!type){ res(null); return; }
        var rec = new MediaRecorder(st, { mimeType: type, videoBitsPerSecond: 1200000 }), chunks = [], t0 = performance.now(), raf = 0;
        rec.ondataavailable = function(e){ if (e.data && e.data.size) chunks.push(e.data); };
        rec.onstop = function(){ cancelAnimationFrame(raf); res(new Blob(chunks, { type: 'video/webm' })); };
        (function draw(){
          var t = (performance.now() - t0) / 1000;
          var gr = x.createLinearGradient(0, 0, 640, 360); gr.addColorStop(0, '#1b1440'); gr.addColorStop(1, '#3a1030'); x.fillStyle = gr; x.fillRect(0, 0, 640, 360);
          for (var k = 0; k < 14; k++){ x.fillStyle = 'rgba(255,255,255,' + (.15 + .15 * Math.sin(t * 3 + k)) + ')'; x.beginPath(); x.arc((k * 97 + t * 30) % 660 - 10, (k * 53) % 360, 2, 0, 7); x.fill(); }
          var bx = 320 + Math.sin(t * 1.7) * 200, h = Math.abs(Math.sin(t * 3.2)), by = 290 - h * 170, sq = 1 + (1 - h) * .18;
          x.fillStyle = 'rgba(0,0,0,.35)'; x.beginPath(); x.ellipse(bx, 312, 50 * (1.4 - h * .5), 9, 0, 0, 7); x.fill();
          x.save(); x.translate(bx, by); x.scale(sq, 1 / sq);
          x.fillStyle = '#ef3b4b'; x.beginPath(); x.arc(0, 0, 48, 0, 7); x.fill();
          x.fillStyle = 'rgba(255,255,255,.28)'; x.beginPath(); x.arc(-16, -18, 18, 0, 7); x.fill();
          [-15, 15].forEach(function(ex){ x.fillStyle = '#fff'; x.beginPath(); x.arc(ex, -6, 11, 0, 7); x.fill(); x.fillStyle = '#1a1a22'; x.beginPath(); x.arc(ex + 2, -4, 5, 0, 7); x.fill(); });
          x.strokeStyle = '#2a0b10'; x.lineWidth = 5; x.lineCap = 'round'; x.beginPath(); x.moveTo(-14, 18); x.quadraticCurveTo(0, 30, 14, 18); x.stroke(); x.restore();
          x.fillStyle = '#fff'; x.font = 'bold 30px system-ui, sans-serif'; x.textAlign = 'left'; x.fillText('Bloopy TV', 24, 46);
          raf = requestAnimationFrame(draw);
        })();
        rec.start(250); setTimeout(function(){ try { rec.stop(); } catch(e){ res(null); } }, 4500);
      });
    }
    return { songs: songs, video: video, cover: cover };
  })();
  T.Demo = Demo;

  // ---------- Settings > Updates & about > Tutorial, and the offer on a fresh install ----------
  // Settings > Updates & about > Tutorial (hide it with Layout studio > Settings > Sections).
  function entry(){
    var slot = document.getElementById('tut-entry-slot');
    if (!slot || slot.dataset.ready) return;
    slot.dataset.ready = '1';
    var b = document.createElement('button'); b.type = 'button'; b.id = 'pp-tut-entry';
    b.innerHTML = blSvg('happy') + '<span><b>Open the tutorial</b><small>Bloopy shows you around, one chapter at a time</small></span>';
    b.addEventListener('click', function(){ menu(); });
    slot.appendChild(b);
  }
  var entryT = setInterval(function(){ entry(); if (document.getElementById('pp-tut-entry')) clearInterval(entryT); }, 1000); setTimeout(entry, 300);
  window.PPTutorial = { start: start, menu: menu, step: function(){ return R ? { ch: R.ch.id, i: R.i, hist: R.hist.slice() } : null; }, chapters: function(){ return CH.map(function(c){ return { id: c.id, name: c.name, avail: !avail(c), done: !!S.done[c.id] }; }); }, _T: T, _CH: CH };

  function ready(){ return !window.__ppLoading && !document.getElementById('pp-loader') && !!api() && !!H(); }
  until(ready, 30000).then(function(){
    setTimeout(function(){
      var res = null; try { res = sessionStorage.getItem(RESUME); sessionStorage.removeItem(RESUME); } catch(e){}
      if (res){ if (res.indexOf('menu:') === 0) return; var ch = CH.find(function(c){ return c.id === res; }); if (ch){ build(); endCard(ch); } return; }
      if (S.seen) return;
      // Only a new install gets the tour by itself. People who already used the app know their way around
      // (they still find it in Settings > Updates & about).
      var inst = 0; try { inst = +localStorage.getItem('ppInstalledAt') || 0; } catch(e){}
      var meta = null; try { meta = JSON.parse(localStorage.getItem(LIB_KEY) || 'null'); } catch(e){}
      var fresh = inst > 0 && !(meta && meta.length) && api().tracks().length === 0;
      S.seen = Date.now(); save();
      if (fresh && CH.length) start(CH[0].id, { first: true });
    }, 700);
  });

  // The chapters themselves (pp-tutorial-chapters.js) are part of this script: they push into CH and use T.
  window.__ppTutDefine = function(fn){ fn(CH, T); };
  T.CH = CH;
})();
