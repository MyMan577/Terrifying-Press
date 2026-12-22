/* Pick list: the stem separator's model list, made usable by every AI picker (stems, upscalers, Whisper, Bloopy's brain).
   A <select> stays in the page, hidden, as the one source of truth: code that reads or sets sel.value keeps working, and
   setting sel.value from code moves the highlight too. Each option becomes a card with its name, size, an optional
   badge (★ the usual pick), a "+ pros  − cons" line and a line on when to use it. A tap sets the select and fires its
   change event, exactly as picking it from the drop-down did.

   window.ppPickList(sel, {
     info:   { value: { n: name, sz: size, rec: badge, pro: '…', con: '…', use: '…', g: group index } },
     groups: ['Group heading', …]   (optional; without it the select's own <optgroup> labels are the headings)
     order:  the groups' indexes in the order to show them (optional; without it, as listed)
     id:     element id for the list (optional), max: list height (CSS, default 44vh),
     mark:   value => short text shown beside the name, e.g. '✓ downloaded' (optional; call .refresh() when it changes)
   }) -> { el, refresh(), sync() }   (also kept as sel.__ppPick) */
(function () {
  'use strict';
  function css() {
    if (document.getElementById('pp-pl-css')) return;
    const c = document.createElement('style'); c.id = 'pp-pl-css';
    c.textContent = '.pp-pl{overflow:auto;margin:8px -2px 0;padding:0 2px;-webkit-overflow-scrolling:touch;overscroll-behavior:contain}' +
      '.pp-pl .ml-h{margin:10px 0 4px;font:700 10.5px Inter,system-ui,sans-serif;letter-spacing:.06em;text-transform:uppercase;color:var(--text-dim,#8b8c93)}.pp-pl .ml-h:first-child{margin-top:0}' +
      '.pp-pl .ml-i{display:block;margin:0 0 5px;padding:8px 10px;border:1px solid var(--line,#2b2d35);border-radius:12px;background:transparent;color:var(--text,#e8e8ea);cursor:pointer;text-align:left;font:12px/1.35 Inter,system-ui,sans-serif;white-space:normal}' +
      '.pp-pl .ml-i.on{border-color:var(--accent,#6ee7d0);background:color-mix(in srgb,var(--accent,#6ee7d0) 10%,transparent)}' +
      '.pp-pl .ml-t{display:flex;align-items:center;gap:6px}.pp-pl .ml-t b{font-size:13px;font-weight:650;flex:1;min-width:0}' +
      '.pp-pl .ml-sz{font-size:11px;color:var(--text-dim,#8b8c93);font-variant-numeric:tabular-nums;white-space:nowrap}' +
      '.pp-pl .ml-mk{font-size:10.5px;color:var(--accent,#6ee7d0);white-space:nowrap}' +
      '.pp-pl .ml-rec{font-size:10px;font-weight:700;padding:1px 6px;border-radius:999px;background:var(--accent,#6ee7d0);color:#06231d;white-space:nowrap}' +
      '.pp-pl .ml-p{margin-top:2px}.pp-pl .ml-p span{color:var(--accent,#6ee7d0)}.pp-pl .ml-p em{font-style:normal;color:#f08a8d}' +
      '.pp-pl .ml-u{margin-top:2px;color:var(--text-dim,#8b8c93);font-size:11.5px}';
    document.head.appendChild(c);
  }
  const esc = t => String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const VALUE = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');

  window.ppPickList = function (sel, o) {
    if (!sel) return null;
    if (sel.__ppPick) { sel.__ppPick.refresh(); return sel.__ppPick; }
    o = o || {}; css();
    const info = o.info || {};
    const box = document.createElement('div'); box.className = 'pp-pl'; box.setAttribute('role', 'radiogroup');
    if (o.id) box.id = o.id;
    box.style.maxHeight = o.max || '44vh';
    if (sel.getAttribute('aria-label')) box.setAttribute('aria-label', sel.getAttribute('aria-label'));
    const card = (v, text) => {
      const m = info[v] || { n: String(text || v).replace(/^\u2713\s*/, '') };
      const mk = o.mark ? o.mark(v) : '';
      return '<div class="ml-i" role="radio" tabindex="0" data-m="' + esc(v) + '"><div class="ml-t"><b>' + esc(m.n) + '</b>' +
        (mk ? '<span class="ml-mk">' + esc(mk) + '</span>' : '') +
        (m.rec ? '<span class="ml-rec">\u2605 ' + esc(m.rec) + '</span>' : '') + (m.sz ? '<span class="ml-sz">' + esc(m.sz) + '</span>' : '') + '</div>' +
        (m.pro || m.con ? '<div class="ml-p">' + (m.pro ? '<span>+ ' + esc(m.pro) + '</span>' : '') + (m.pro && m.con ? ' &nbsp;' : '') + (m.con ? '<em>\u2212 ' + esc(m.con) + '</em>' : '') + '</div>' : '') +
        (m.use ? '<div class="ml-u">' + esc(m.use) + '</div>' : '') + '</div>';
    };
    function build() {
      const opts = [...sel.options];
      let html = '';
      if (o.groups) {
        (o.order || o.groups.map((_, g) => g)).forEach(g => {
          const gn = o.groups[g];
          const rows = opts.filter(op => ((info[op.value] && info[op.value].g) || 0) === g);
          if (rows.length) html += (gn ? '<div class="ml-h">' + esc(gn) + '</div>' : '') + rows.map(op => card(op.value, op.textContent)).join('');
        });
      } else {
        let last = null;
        opts.forEach(op => {
          const gp = op.parentElement && op.parentElement.tagName === 'OPTGROUP' ? op.parentElement.label : '';
          if (gp !== last) { if (gp) html += '<div class="ml-h">' + esc(gp) + '</div>'; last = gp; }
          html += card(op.value, op.textContent);
        });
      }
      box.innerHTML = html;
      sync();
    }
    function sync() {
      const v = VALUE.get.call(sel);
      box.querySelectorAll('.ml-i').forEach(r => { const on = r.dataset.m === v; r.classList.toggle('on', on); r.setAttribute('aria-checked', on ? 'true' : 'false'); });
    }
    // sel.value = x from anywhere (saved settings, other menus) moves the highlight as well
    try { Object.defineProperty(sel, 'value', { configurable: true, get() { return VALUE.get.call(this); }, set(x) { VALUE.set.call(this, x); sync(); } }); } catch (e) {}
    sel.addEventListener('change', sync);
    // and in case a page sets it in a way that skips the setter above: check again whenever the list comes into view
    try { if ('IntersectionObserver' in window) new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) sync(); }).observe(box); } catch (e) {}
    const pick = v => {
      if (VALUE.get.call(sel) === v) return;
      VALUE.set.call(sel, v); sync();
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    };
    box.addEventListener('click', e => { const r = e.target.closest('.ml-i'); if (r) { e.preventDefault(); pick(r.dataset.m); } });
    box.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.classList && e.target.classList.contains('ml-i')) { e.preventDefault(); pick(e.target.dataset.m); } });
    sel.style.display = 'none';
    // a select inside a <label> ("Chat model: <select>"): the list goes after the label, so a tap on it is not passed to the select
    const lab = sel.parentElement && sel.parentElement.tagName === 'LABEL' ? sel.parentElement : null;
    (lab || sel).insertAdjacentElement('afterend', box);
    build();
    const cur = box.querySelector('.ml-i.on'); if (cur) setTimeout(() => { try { if (box.offsetParent) cur.scrollIntoView({ block: 'nearest' }); } catch (e) {} }, 0);
    const api = { el: box, refresh: build, sync };
    sel.__ppPick = api;
    return api;
  };
})();
