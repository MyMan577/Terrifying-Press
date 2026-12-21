// Music player layouts Big cover, Up next and Turntable: the parts CSS cannot draw (list in pp-layouts.js, look in pp-layouts-more.css).
(function(){
  var body = document.body, $ = function(id){ return document.getElementById(id); };
  var NAMES = { 'speed-btn':'Speed', 'extras-btn':'Marks', 'ab-loop-btn':'A-B', 'cutter-btn':'Cut', 'sleep-btn':'Timer', 'eq-btn':'EQ', 'boost-btn':'Boost',
    'fx-btn':'Effects', 'cast-btn':'Cast', 'song-info-btn':'Info', 'ppv-btn':'Stems', 'mashup-btn':'Mashup', 'spatial-btn':'Space', 'customize-btn':'Look', 'viz-sens-btn':'Sens.' };
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"]/g, function(c){ return { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' }[c]; }); }
  // short names for the pills (Big cover and Up next show them)
  function names(){
    var row = $('extra-transport'); if (!row) return;
    [].forEach.call(row.querySelectorAll('.pill-btn'), function(b){
      if (b.dataset.lbl) return;
      var n = NAMES[b.id] || ((b.getAttribute('aria-label') || b.title || '').split(/[\s(:,]/)[0]);
      if (n) b.dataset.lbl = n;
    });
  }
  // Up next: the next songs above the cover
  var list, sig = '';
  function upNext(){
    if (body.getAttribute('data-lsa-mode') !== 'next' || !body.hasAttribute('data-pl-player')){ if (list) list.hidden = true; return; }
    if (!list){
      list = document.createElement('div'); list.id = 'pl-next';
      list.addEventListener('click', function(e){
        var r = e.target.closest('[data-i]'); if (!r) return;
        var W = (window.__ppApi && window.__ppApi.w) || (window.__ppQueue && window.__ppQueue.w), i = +r.getAttribute('data-i');
        if (W && W.jump) W.jump(i);
      });
      ($('main') || body).appendChild(list);
    }
    list.hidden = false;
    var A = window.__ppApi, W = (A && A.w) || (window.__ppQueue && window.__ppQueue.w), n = +(body.getAttribute('data-lsa-next-n') || 2);
    var ids = W && W.upNext ? W.upNext(n) : [], tr = A && A.tracks ? A.tracks() : [];
    var s = n + ':' + ids.join(',') + ':' + ids.map(function(i){ return tr[i] && tr[i].title; }).join('|');
    if (s === sig) return; sig = s;
    list.innerHTML = '<div class="pn-h">Up next</div>' + (ids.length ? ids.map(function(i){
      var t = tr[i] || {}, art = t.nativeArt || t.art || '';
      return '<button type="button" class="pn-row" data-i="' + i + '">' + (art ? '<img alt="" loading="lazy" src="' + esc(art) + '">' : '<i></i>') +
        '<span><b>' + esc(t.title || 'Untitled') + '</b><small>' + esc(t.artist || '') + '</small></span></button>';
    }).join('') : '<div class="pn-none">Nothing after this song</div>');
    body.style.setProperty('--pl-next-h', list.offsetHeight + 'px');
  }
  // Turntable: the record and its tonearm inside the cover box
  function deck(){
    var vw = $('viz-wrap'); if (!vw || vw.querySelector('.tt-deck')) return;
    var d = document.createElement('div'); d.className = 'tt-deck'; d.setAttribute('aria-hidden', 'true');
    d.innerHTML = '<div class="tt-plat"></div><div class="tt-rec"></div>';
    var pin = document.createElement('div'); pin.className = 'tt-pin'; pin.setAttribute('aria-hidden', 'true');
    var arm = document.createElement('div'); arm.className = 'tt-arm'; arm.setAttribute('aria-hidden', 'true');
    // one drawing on a 100x100 grid over the record: pivot at 92,9, needle on the outer grooves at 79,79
    arm.innerHTML = '<svg viewBox="0 0 100 100" fill="none"><defs>' +
      '<linearGradient id="tt-m" x1="0" x2="1"><stop offset="0" stop-color="#8e9197"/><stop offset=".45" stop-color="#f1f2f4"/><stop offset="1" stop-color="#7a7d83"/></linearGradient>' +
      '<radialGradient id="tt-b" cx=".35" cy=".3"><stop offset="0" stop-color="#5a5c61"/><stop offset="1" stop-color="#1c1d20"/></radialGradient></defs>' +
      '<circle cx="92" cy="9" r="8" fill="url(#tt-b)" stroke="#6d7075" stroke-width=".6"/>' +
      '<rect x="93.2" y="-3.5" width="7" height="7.5" rx="1.6" transform="rotate(-30 96.7 .25)" fill="url(#tt-m)" stroke="#55575c" stroke-width=".4"/>' +
      '<path d="M92 9 L89.5 64 Q89 70 85 73.5" stroke="#4a4c51" stroke-width="2.6" stroke-linecap="round" fill="none"/>' +
      '<path d="M92 9 L89.5 64 Q89 70 85 73.5" stroke="url(#tt-m)" stroke-width="1.8" stroke-linecap="round" fill="none"/>' +
      '<g transform="rotate(42 82 76.5)"><rect x="78" y="73" width="8" height="7" rx="1" fill="#26272b" stroke="#8d9096" stroke-width=".5"/><rect x="79.5" y="80" width="5" height="1.6" fill="#c9ccd1"/></g>' +
      '<circle cx="92" cy="9" r="3" fill="url(#tt-m)" stroke="#3a3b3f" stroke-width=".5"/></svg>';
    vw.insertBefore(d, vw.firstChild); vw.appendChild(pin); vw.appendChild(arm);
  }
  // lyrics and queue as two buttons along the bottom (any layout, when chosen)
  function lq(){
    var col = $('controls-col'); if (!col || $('pl-lq')) return;
    var r = document.createElement('div'); r.id = 'pl-lq';
    r.innerHTML = '<button type="button" data-a="ly"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h16M4 12h10M4 18h13"/></svg>LYRICS</button>' +
      '<button type="button" data-a="q">QUEUE<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 6h13M3 12h13M3 18h9"/><path d="M17 15v6l4-3z" fill="currentColor"/></svg></button>';
    r.addEventListener('click', function(e){
      var b = e.target.closest('[data-a]'); if (!b) return;
      if (b.dataset.a === 'q'){ if (window.ppOpenQueue) window.ppOpenQueue(); return; }
      var x = $('extras-btn'); if (x) x.click();
      setTimeout(function(){ var t = document.querySelector('[data-pt="ly"]'); if (t) t.click(); }, 120);
    });
    col.appendChild(r);
  }
  // the record turns and the arm swings on while the song plays
  function playState(){ var b = $('play-btn'); body.classList.toggle('tt-on', !!(b && b.classList.contains('is-playing'))); }
  (function(){ var b = $('play-btn'); if (b && window.MutationObserver) new MutationObserver(playState).observe(b, { attributes:true, attributeFilter:['class'] }); playState(); })();
  var qv = -1;
  function tick(){
    names(); deck(); lq();
    var v = window.__ppQueue && window.__ppQueue.version ? window.__ppQueue.version() : 0;
    if (v !== qv || body.getAttribute('data-lsa-mode') === 'next'){ qv = v; upNext(); }
  }
  window.addEventListener('ppstudio', function(){ sig = ''; tick(); });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', tick); else tick();
  setInterval(function(){ if (body.hasAttribute('data-pl-player')) tick(); }, 1000);
})();
