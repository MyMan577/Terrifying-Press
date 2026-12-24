// One look for every "pick one of these" in the app's settings sheets (window.PPChoice.watch(element)).
// A group whose choices fit side by side is one strip. One that does not fit is a single line that says what is picked; a tap
// unfolds it. The buttons themselves stay as they are, so whoever made them keeps hearing their taps.
// It also makes the colour dots work: a dot puts its colour in the picker beside it.
(function(){
  'use strict';
  var GROUPS = '.pw-seg, .ls-seg', ctx = document.createElement('canvas').getContext('2d'), fam = '';
  function wide(t){ return ctx.measureText(t).width; }
  function room(g){ for (var e = g.parentElement; e; e = e.parentElement){ var c = getComputedStyle(e), w = e.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight); if (w > 60) return w; } return innerWidth - 48; }
  function name(b){ return (b.textContent || '').trim(); }
  function say(g){ var h = g._head; if (!h) return; var on = [].find.call(g.children, function(b){ return b.classList.contains('on') || b.classList.contains('active') || b.getAttribute('aria-pressed') === 'true'; }), t = on ? name(on) : 'Choose', s = h.lastElementChild.previousElementSibling; if (s.textContent !== t) s.textContent = t; }
  function one(g){
    if (g._pc || g.matches('.ls-bps, .pw-sws, .ppp-seg, .pw-dots') || !g.children.length || ![].every.call(g.children, function(b){ return b.tagName === 'BUTTON'; })) return; g._pc = 1; g.classList.add('pp-ch');
    if (g.matches('[data-presets], [data-gsides]') ){ g.classList.add('pp-ch-free'); return; }   // these are actions, not a choice
    if (!fam){ fam = getComputedStyle(document.body).fontFamily; ctx.font = '600 13px ' + fam; }
    var n = g.children.length, most = Math.max.apply(null, [].map.call(g.children, function(b){ return wide(name(b)); })), w = room(g);
    if ((most + 12) * n + 8 + 3 * (n - 1) <= w) return;
    var box = g.parentElement, lab = g.previousElementSibling, h = document.createElement('button'); if (!lab || lab.tagName !== 'LABEL') lab = null;
    h.type = 'button'; h.className = 'pp-ch-head'; h.setAttribute('aria-expanded', 'false');
    h.innerHTML = '<span></span><b></b><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
    h.firstChild.textContent = lab ? lab.textContent : ''; if (lab) lab.hidden = true; g.classList.add('pp-ch-list'); g._head = h; box.insertBefore(h, g); say(g);
    var open = function(on){ g.classList.toggle('open', on); h.setAttribute('aria-expanded', on); };
    h.addEventListener('click', function(e){ e.stopPropagation(); open(!g.classList.contains('open')); });
    g.addEventListener('click', function(){ setTimeout(function(){ say(g); open(false); }, 0); });
  }
  function tidy(root){ [].forEach.call(root.querySelectorAll(GROUPS), function(g){ one(g); say(g); }); }
  function watch(root){ if (!root || root._pcW) return; root._pcW = 1; root.classList.add('pp-choices'); tidy(root); new MutationObserver(function(){ tidy(root); }).observe(root, { childList:true, subtree:true, attributes:true, attributeFilter:['class'] }); }
  // colour dots
  document.addEventListener('click', function(e){
    var b = e.target.closest && e.target.closest('.pw-dots [data-dot]'); if (!b) return;
    var row = b.closest('.pw-dots'), i = row.querySelector('input[type=color]'); if (!i) return;
    [].forEach.call(row.children, function(x){ x.classList.toggle('on', x === b); }); i.value = b.dataset.dot; i.dispatchEvent(new Event('input', { bubbles:true })); i.dispatchEvent(new Event('change', { bubbles:true }));
  });
  document.addEventListener('input', function(e){ var i = e.target; if (!e.isTrusted || !i.matches || !i.matches('.pw-dots input[type=color]')) return; i.parentNode.style.setProperty('--dot', i.value); [].forEach.call(i.closest('.pw-dots').children, function(x){ x.classList.toggle('on', x === i.parentNode); }); });
  window.PPChoice = { watch:watch, tidy:tidy, colours:['#ffffff', '#e08b5a', '#6a8fd8', '#b57bc7', '#4fa88f'] };
})();
