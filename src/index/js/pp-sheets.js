// Sheets: the player menus and the AI panels, in the Settings look (styles: pp-sheets.css).
// - Marks the floating menus and panels as sheets (on a phone they slide up full width), adds a grab handle and a
//   dimmed backdrop; tapping the backdrop, swiping the handle down or pressing Back/Escape closes the open sheet.
// - Turns labels that hold a checkbox into settings rows (text left, switch right).
// - Replaces stacked fold-outs (<details>) inside the Stems and captions panels and the Library AI sections with tabs,
//   so each part gets the whole sheet instead of a cramped fold-out. The original elements, ids and handlers stay.
(function(){
  'use strict';
  var SHEETS = {   // sheet id -> how to close it (a button inside, or the button that opened it)
    'speed-dropdown': '#speed-btn', 'sleep-dropdown': '#sleep-btn', 'ab-dropdown': '#ab-loop-btn', 'eq-dropdown': '#eq-btn',
    'subtitle-dropdown': '#subtitle-btn', 'extras-panel': '#pp-close', 'ppv-panel': '#ppv-x', 'ppv-apanel': '#ppv-apx'
  };
  var HOSTS = ['ppv-libhost', 'ppv-whhost', 'ppv-savedhost', 'ppv-smartset'];   // AI sections in place (not sheets)
  var TAB_MAIN = { 'ppv-panel': 'Split', 'ppv-apanel': 'Captions', 'ppv-libhost': 'Tagging', 'ppv-whhost': 'Lyrics' };
  var phone = function(){ return window.innerWidth <= 760; };
  var ls = function(k, v){ try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch(e){ return null; } };

  // ---------- backdrop ----------
  var scrim = document.createElement('div'); scrim.id = 'pp-sheet-scrim'; document.body.appendChild(scrim);
  var shown = function(el){ if (!el || !el.isConnected) return false; var c = getComputedStyle(el); return c.display !== 'none' && c.visibility !== 'hidden' && el.getClientRects().length > 0; };
  // A menu that is not on the quick bar lives inside the player's Menu panel and opens in place there, not as a sheet
  // on top of the panel (that hid its lower part and blocked the panel under it).
  var inMenu = function(el){ return !!el.closest('#menu-panel'); };
  var openSheet = function(){ for (var id in SHEETS){ var el = document.getElementById(id); if (el && !inMenu(el) && shown(el)) return el; } return null; };
  var closeSheet = function(el){
    if (!el) return;
    var how = SHEETS[el.id], b = how && (el.querySelector(how) || document.querySelector(how));
    if (b && b.offsetParent !== null) b.click();
    if (shown(el)) {                                                     // still open: close it directly
      el.classList.remove('open'); if (el.style.display && el.style.display !== 'none') el.style.display = 'none';
      if (shown(el)) document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }));   // menus that close on an outside tap
    }
  };
  // The backdrop sits right under the open sheet, in the same parent, so it is never drawn over a sheet that lives in a
  // layer of its own (the player's menus are inside the player's layer).
  // A sheet's own z-index only counts inside its layer: the player's menus sit in the player's layer (z-index 70), under the
  // playback bar's, which then covered their lower part. While a sheet is open, every layer around it is lifted to the top
  // (and put back when it closes).
  var lifted = [], liftedFor = null;
  var lift = function(el){
    if (el === liftedFor) return;                       // writing z-index wakes the watcher below: only when the open sheet changes
    lifted.forEach(function(x){ x[0].style.zIndex = x[1]; }); lifted = []; liftedFor = el;
    for (var a = el && el.parentElement; a && a !== document.body; a = a.parentElement) {
      var c = getComputedStyle(a);
      // a positioned layer with a z-index, or a fixed / sticky one (always a layer of its own, even with no z-index)
      if (c.position !== 'static' && (c.zIndex !== 'auto' || c.position === 'fixed' || c.position === 'sticky')) { lifted.push([a, a.style.zIndex]); a.style.zIndex = '99994'; }
    }
  };
  var syncScrim = function(){ var el = phone() && openSheet(), on = !!el;
    if (el && el.parentNode && scrim.nextSibling !== el) el.parentNode.insertBefore(scrim, el);
    lift(on ? el : null);
    scrim.classList.toggle('on', on); document.documentElement.classList.toggle('pp-sheet-open', on);
    // A menu can finish hiding after the last change the watcher saw (it closes on its own, or fades): while one is open,
    // look again a few times a second so the backdrop and the lifted layers never stay behind.
    clearTimeout(recheck); if (on) recheck = setTimeout(syncScrim, 250); };
  var recheck = 0;
  scrim.addEventListener('click', function(e){ e.stopPropagation(); closeSheet(openSheet()); setTimeout(syncScrim, 50); });
  document.addEventListener('keydown', function(e){ if (e.key === 'Escape' && scrim.classList.contains('on')) { closeSheet(openSheet()); setTimeout(syncScrim, 50); } });

  // swipe the handle (or the top of the sheet) down to close
  var drag = null;
  document.addEventListener('touchstart', function(e){
    var t = e.target && (e.target.nodeType === 1 ? e.target : e.target.parentElement);
    var g = t && t.closest('.pp-sheet'); if (!g || !phone()) return;
    var r = g.getBoundingClientRect(), y = e.touches[0].clientY;
    if (y - r.top > 44 && !t.closest('.pp-sheet-grip')) return;   // only from the top strip, so lists still scroll
    drag = { el: g, y0: y, dy: 0 };
  }, { passive: true });
  document.addEventListener('touchmove', function(e){
    if (!drag) return; drag.dy = Math.max(0, e.touches[0].clientY - drag.y0);
    drag.el.style.setProperty('transform', 'translateY(' + drag.dy + 'px)', 'important'); drag.el.style.transition = 'none';
  }, { passive: true });
  document.addEventListener('touchend', function(){
    if (!drag) return; var d = drag; drag = null;
    d.el.style.transition = 'transform .2s ease'; d.el.style.removeProperty('transform');
    if (d.dy > 90) { closeSheet(d.el); setTimeout(syncScrim, 60); }
    setTimeout(function(){ d.el.style.transition = ''; }, 220);
  });

  // ---------- rows: a label holding a checkbox ----------
  var rowify = function(root){
    root.querySelectorAll('label').forEach(function(l){
      if (l.classList.contains('pp-row') || l.closest('#ppv-stems, .ppv-grid, .settings-switch')) return;
      var cb = l.querySelector('input[type=checkbox]'); if (!cb) return;
      if (l.querySelector('select, input[type=range], input[type=text], input[type=number], textarea')) return;
      l.classList.add('pp-row');
      // the words go in one block on the left, so they wrap beside the switch instead of under it
      var bits = Array.prototype.filter.call(l.childNodes, function(n){ return n !== cb && !(n.nodeType === 3 && !n.textContent.trim()); });
      if (bits.length && !l.querySelector(':scope > .pp-row-t')) { var t = document.createElement('span'); t.className = 'pp-row-t'; bits.forEach(function(n){ t.appendChild(n); }); l.appendChild(t); }
    });
  };

  // ---------- tabs instead of stacked fold-outs ----------
  var tabLabel = function(s){
    var t = String(s || '').replace(/\s*\(.*$/, '').replace(/\s+/g, ' ').trim();
    if (t.length > 22) t = t.split(/ & | and |, /)[0];                         // "Background tagging & surprises" -> "Background tagging"
    if (t.length > 22) t = t.slice(0, 22).replace(/\s+\S*$/, '') + '…';
    return t || 'More';
  };
  var tabify = function(host){
    var root = host;
    if (HOSTS.indexOf(host.id) >= 0) { root = host.querySelector(':scope > details'); if (!root) return; }
    var kids = Array.prototype.slice.call(root.children);
    var panes = kids.filter(function(k){ return k.tagName === 'DETAILS'; });
    if (!panes.length) return;
    if (root.getAttribute('data-pp-tabbed') !== '1') root.setAttribute('data-pp-tabbed', '1');
    var bar = root.querySelector(':scope > .pp-tabs');
    if (!bar) { bar = document.createElement('div'); bar.className = 'pp-tabs'; bar.setAttribute('role', 'tablist'); }
    // where the bar goes: after the title row (sheet) or the card's summary (section)
    var head = root.tagName === 'DETAILS' ? root.querySelector(':scope > summary') : kids.filter(function(k){ return k.querySelector && k.querySelector('.ppv-x, #ppv-apx'); })[0];
    if (bar.parentNode !== root) { if (head) head.after(bar); else root.prepend(bar); }
    var always = function(k){ return k === bar || k === head || k.tagName === 'SUMMARY' || k.classList.contains('pp-sheet-grip') || k.tagName === 'STYLE'; };
    kids.forEach(function(k){ if (always(k)) { k.removeAttribute('data-pp-pane'); return; } if (k.tagName !== 'DETAILS') k.setAttribute('data-pp-pane', '0'); });
    var names = [TAB_MAIN[host.id] || 'Main'];
    panes.forEach(function(d, i){
      d.setAttribute('data-pp-pane', String(i + 1)); if (!d.open) d.open = true;   // only when shut: even an unchanged write wakes the watcher below, which ran this again every frame
      var s = d.querySelector(':scope > summary'); names.push(tabLabel(s && s.textContent));
      if (!d.ppTabHooked) { d.ppTabHooked = true; d.addEventListener('toggle', function(){ if (!d.open && d.hasAttribute('data-pp-pane')) d.open = true; }); }
    });
    var key = 'ppTab:' + host.id, cur = Math.min(+(ls(key) || 0), names.length - 1);
    var show = function(n){
      if (ls(key) !== String(n)) ls(key, String(n)); cur = n;
      Array.prototype.forEach.call(root.children, function(k){ if (k.hasAttribute('data-pp-pane')) k.classList.toggle('pp-pane-on', +k.getAttribute('data-pp-pane') === n); });
      Array.prototype.forEach.call(bar.children, function(b, i){ b.classList.toggle('on', i === n); if (b.getAttribute('aria-selected') !== (i === n ? 'true' : 'false')) b.setAttribute('aria-selected', i === n ? 'true' : 'false'); });
    };
    if (bar.ppNames !== names.join('|')) {
      bar.ppNames = names.join('|'); bar.innerHTML = '';
      names.forEach(function(n, i){ var b = document.createElement('button'); b.type = 'button'; b.className = 'pp-tab'; b.setAttribute('role', 'tab'); b.textContent = n; b.addEventListener('click', function(e){ e.stopPropagation(); show(i); }); bar.appendChild(b); });
    }
    show(cur);
  };

  // ---------- apply, and keep applying as the panels are built and refilled ----------
  var busy = false;
  var apply = function(){
    if (busy) return; busy = true;
    try {
      Object.keys(SHEETS).forEach(function(id){
        var el = document.getElementById(id); if (!el) return;
        var grip = el.querySelector(':scope > .pp-sheet-grip');
        if (inMenu(el)) { el.classList.remove('pp-sheet'); if (grip) grip.remove(); return; }
        if (!el.classList.contains('pp-sheet')) el.classList.add('pp-sheet');
        if (!grip) { var g = document.createElement('div'); g.className = 'pp-sheet-grip'; g.setAttribute('aria-hidden', 'true'); el.prepend(g); }
        rowify(el); if (id === 'ppv-panel' || id === 'ppv-apanel') tabify(el);
      });
      HOSTS.forEach(function(id){ var el = document.getElementById(id); if (!el) return; rowify(el); if (id === 'ppv-libhost' || id === 'ppv-whhost') tabify(el); });
    } catch (e) { console.warn('sheets', e); }
    busy = false;
    syncScrim();
  };
  var queued = 0;
  var later = function(){ if (queued) return; queued = requestAnimationFrame(function(){ queued = 0; apply(); }); };
  // Only changes in or to the panels matter (the player's clock and the like are ignored), plus panels being added.
  var SEL = Object.keys(SHEETS).concat(HOSTS).map(function(id){ return '#' + id; }).join(',');
  new MutationObserver(function(ms){
    for (var i = 0; i < ms.length; i++) {
      var m = ms[i], t = m.target.nodeType === 1 ? m.target : m.target.parentElement; if (!t || t === scrim || t.closest('.pp-tabs')) continue;
      if (t.closest(SEL)) { later(); return; }
      if (m.type === 'childList') for (var j = 0; j < m.addedNodes.length; j++) { var n = m.addedNodes[j]; if (n.nodeType === 1 && (n.matches(SEL) || n.querySelector(SEL))) { later(); return; } }
    }
  }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'open'] });
  window.addEventListener('resize', syncScrim);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', apply); else apply();
  window.ppSheets = { apply: apply, close: function(){ closeSheet(openSheet()); syncScrim(); } };
})();
