// ===================== A video in the music layouts, and a video page that keeps clear of the controls =====================
// (look: pp-video-layouts.css; the switch is in player-layout.js syncVideoMode, the choice in Layout studio > Video > Layout)
//
// 1. The picture's real shape. A video's frame is often not all picture: films come with black bars cut into the file
//    (a 2.39:1 film in a 16:9 file, a 4:3 show in a 16:9 file). Frames of the playing video are looked at, small, now and
//    then, and every row and column that has shown anything but black so far counts as picture. The box only grows, so a
//    dark scene or a fade never shrinks it, and subtitles burned into a bar keep that bar. Where frames can't be read
//    (the phone's own video renderer, a stream from another site) the frame's own shape is used.
// 2. Every music layout but Disc, with a video (body.pl-vlay): the video takes the cover's place and its shape, so each
//    layout keeps its own look (Artwork's backdrop and panel, Big cover's color, Up next's list, Turntable's record),
//    and the controls sit in the room the picture leaves, never on it. Burned-in bars are cut away (on the page's own
//    video), so the room they took goes to the layout. Turntable gets its own arrangement: the picture and the record
//    side by side or one above the other, whichever leaves both bigger, and sideways a narrow column with the record over
//    the controls.
// 3. The full-screen video page (Disc, or Always full screen): where the empty bands round the picture can hold the top bar
//    and the controls, the picture moves (and, if it must, shrinks a little) so they sit there instead of on it. Where
//    there's no such room (a wide film sideways) they stay over the picture, as an overlay that hides itself.
(function(){
  'use strict';
  var body = document.body, root = document.documentElement, $ = function(id){ return document.getElementById(id); };
  var V = $('video-el'), wrap = $('video-wrap'), viz = $('viz-wrap'), ring = $('art-ring'), img = $('art-img'), fb = $('art-fallback');
  if (!V || !wrap || !viz || !ring) return;
  var LAND = window.matchMedia ? matchMedia('(max-height:480px) and (orientation:landscape)') : { matches:false };

  // ---------------- 1. the picture's real shape ----------------
  var F = { key:'', box:{ x:0, y:0, w:1, h:1 }, rows:null, cols:null, good:0, n:0, dead:false };
  var cv = document.createElement('canvas'), cx = null, sampleT = 0;
  function nativeOn(){ return root.classList.contains('pp-native-video'); }
  function frameAR(){ var w = V.videoWidth, h = V.videoHeight; return w > 0 && h > 0 ? w / h : 16 / 9; }
  function resetFit(k){ F.key = k; F.box = { x:0, y:0, w:1, h:1 }; F.rows = F.cols = null; F.good = 0; F.n = 0; F.dead = false; changed(); }
  // what the picture covers, as parts of the frame (only trusted once a few frames with something in them were seen)
  function box(){ return F.good >= 3 && !nativeOn() ? F.box : { x:0, y:0, w:1, h:1 }; }
  function aspect(){ var b = box(); return frameAR() * b.w / b.h; }
  function sample(){
    if (F.dead || V.readyState < 2 || !V.videoWidth || nativeOn() || document.hidden) return;
    var SW = 96, SH = Math.max(16, Math.min(192, Math.round(SW / frameAR())));
    if (cv.width !== SW || cv.height !== SH){ cv.width = SW; cv.height = SH; cx = null; }
    if (!cx) cx = cv.getContext('2d', { willReadFrequently:true });
    var d;
    try { cx.drawImage(V, 0, 0, SW, SH); d = cx.getImageData(0, 0, SW, SH).data; }
    catch(e){ F.dead = true; return; }   // a stream from another site: its frames can't be read
    F.n++;
    var rows = new Uint16Array(SH), cols = new Uint16Array(SW), sum = 0, i, x, y;
    for (y = 0; y < SH; y++) for (x = 0; x < SW; x++){
      i = (y * SW + x) * 4; var l = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; sum += l;
      if (l > 30){ rows[y]++; cols[x]++; }
    }
    if (sum / (SW * SH) < 12) return;                     // a black or nearly black frame (a fade): says nothing
    if (!F.rows || F.rows.length !== SH){ F.rows = new Uint8Array(SH); F.cols = new Uint8Array(SW); }
    // a row or column counts once a few of its pixels are lit (a speck of noise or a logo corner doesn't)
    for (y = 0; y < SH; y++) if (rows[y] >= Math.max(2, SW * 0.03)) F.rows[y] = 1;
    for (x = 0; x < SW; x++) if (cols[x] >= Math.max(2, SH * 0.03)) F.cols[x] = 1;
    F.good++;
    var t = F.rows.indexOf(1), b = F.rows.lastIndexOf(1), l0 = F.cols.indexOf(1), r = F.cols.lastIndexOf(1);
    if (t < 0 || l0 < 0) return;
    // bars thinner than ~2.5% are left alone (an encoder's stray edge), and so is a crop that would leave a sliver
    var nb = { y: t / SH, h: (b + 1 - t) / SH, x: l0 / SW, w: (r + 1 - l0) / SW };
    if (nb.y < 0.025 && 1 - nb.y - nb.h < 0.025){ nb.y = 0; nb.h = 1; }
    if (nb.x < 0.025 && 1 - nb.x - nb.w < 0.025){ nb.x = 0; nb.w = 1; }
    if (nb.h < 0.35){ nb.y = 0; nb.h = 1; } if (nb.w < 0.35){ nb.x = 0; nb.w = 1; }
    var o = F.box;
    if (F.good === 3 || Math.abs(nb.x - o.x) > 0.004 || Math.abs(nb.y - o.y) > 0.004 || Math.abs(nb.w - o.w) > 0.004 || Math.abs(nb.h - o.h) > 0.004){
      F.box = nb; if (F.good >= 3) changed();
    } else F.box = nb;
  }
  // while it plays, and on a paused video once per new frame (a seek), until the shape is known
  var lastT = -1;
  function wantSample(){
    if (ppRests()) return false;
    if (!(body.classList.contains('pl-vlay') || body.classList.contains('pl-video')) || !body.hasAttribute('data-pl-player')) return false;
    if (!V.paused) return true;
    if (F.good >= 3 || V.currentTime === lastT) return false;
    lastT = V.currentTime; return true;
  }
  function sampleLoop(){
    var k = V.currentSrc || '';
    if (k !== F.key) resetFit(k);
    if (wantSample()){
      var now = Date.now(), gap = F.good < 6 ? 600 : F.n < 60 ? 2500 : 9000;
      if (now - sampleT >= gap || V.paused){ sampleT = now; sample(); }
    }
  }
  setInterval(sampleLoop, 300);
  ['loadedmetadata', 'resize'].forEach(function(ev){ V.addEventListener(ev, function(){ if ((V.currentSrc || '') !== F.key) resetFit(V.currentSrc || ''); else changed(); }); });

  var pending = 0;
  function changed(){
    try { if (window.PPLayoutArt && body.classList.contains('pl-vlay')) PPLayoutArt.sync(); } catch(e){}
    schedule();
  }
  function schedule(){ if (!pending) pending = requestAnimationFrame(function(){ pending = 0; place(); }); }

  // ---------------- helpers ----------------
  // My player's editor shows the whole player smaller (#main is scaled and moved). Everything here works in the player's
  // own pixels, as if it filled the screen: that is also what the places set inside #main are measured in.
  function own(r){
    if (!body.classList.contains('pc-edit')) return r;
    var m = $('main'), q = m.getBoundingClientRect(), k = q.width / m.offsetWidth || 1, x = (r.left - q.left) / k, y = (r.top - q.top) / k, w = r.width / k, h = r.height / k;
    return { left:x, top:y, width:w, height:h, right:x + w, bottom:y + h, x:x, y:y };
  }
  function rect(el){ if (!el) return null; var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 ? own(r) : null; }
  function shown(el){ if (!el) return false; var s = getComputedStyle(el); return s.display !== 'none' && s.visibility !== 'hidden' && el.getClientRects().length > 0; }
  // the biggest box of shape a inside w x h
  function fitIn(w, h, a){ return w / h > a ? { w: h * a, h: h } : { w: w, h: w / a }; }
  var last = '';
  function setVars(v){
    var k = JSON.stringify(v); if (k === last) return; last = k;
    var s = body.style;
    ['--vl-x', '--vl-y', '--vl-w', '--vl-h', '--vl-clip', '--vl-r', '--vl-hole', '--vl-hole-v', '--vl-rx', '--vl-ry', '--vl-rd', '--vl-rd0', '--vl-tab-y', '--vl-ax', '--vl-ay', '--vl-aw', '--vl-ah', '--vl-ahole'].forEach(function(n){ s.removeProperty(n); });
    Object.keys(v).forEach(function(n){ s.setProperty(n, v[n]); });
    try { if (window.PPNative && PPNative.scheduleRect) PPNative.scheduleRect(); } catch(e){}
  }
  var lastPic = null;
  function px(n){ return Math.round(n * 10) / 10 + 'px'; }
  // Puts the picture (its real part) at slot {x,y,w,h}, at its own shape, centered. On the page's own video the frame is
  // made bigger than the slot by its burned-in bars and clipped back to the picture; the phone's renderer can't be
  // clipped, so there the whole frame goes in the slot.
  function pictureAt(slot, r){
    var crop = !nativeOn(), b = crop ? box() : { x:0, y:0, w:1, h:1 }, a = frameAR() * b.w / b.h;
    var p = fitIn(slot.w, slot.h, a); p.x = slot.x + (slot.w - p.w) / 2; p.y = slot.y + (slot.h - p.h) / 2;
    var fw = p.w / b.w, fh = p.h / b.h, fx = p.x - b.x * fw, fy = p.y - b.y * fh;
    var v = { '--vl-x':px(fx), '--vl-y':px(fy), '--vl-w':px(fw), '--vl-h':px(fh), '--vl-r':px(r || 0) };
    var it = p.y - fy, il = p.x - fx, ib = fy + fh - p.y - p.h, ir = fx + fw - p.x - p.w;
    if (it > .5 || il > .5 || ib > .5 || ir > .5 || r) v['--vl-clip'] = 'inset(' + [it, ir, ib, il].map(px).join(' ') + ' round ' + px(r || 0) + ')';
    // with the phone's renderer the page is see-through over the picture: anything painted under it (a backdrop) must
    // leave a hole there, or it would cover the picture
    var X1 = px(p.x), Y1 = px(p.y), X2 = px(p.x + p.w), Y2 = px(p.y + p.h);
    v['--vl-hole'] = 'polygon(evenodd, -50vw -50vh, 150vw -50vh, 150vw 150vh, -50vw 150vh, -50vw -50vh, ' + X1 + ' ' + Y1 + ', ' + X2 + ' ' + Y1 + ', ' + X2 + ' ' + Y2 + ', ' + X1 + ' ' + Y2 + ', ' + X1 + ' ' + Y1 + ')';
    if (body.classList.contains('pc-edit')) v['--vl-hole'] = 'none';   // no hole in the editor: it shows a copy of the picture (cvStill)
    var vr = own(viz.getBoundingClientRect());
    if (vr.width > 0 && body.getAttribute('data-lsa-mode') !== 'deck'){
      var a1 = px(p.x - vr.left), b1 = px(p.y - vr.top), a2 = px(p.x + p.w - vr.left), b2 = px(p.y + p.h - vr.top);
      v['--vl-hole-v'] = 'polygon(evenodd, -200% -200%, 300% -200%, 300% 300%, -200% 300%, -200% -200%, ' + a1 + ' ' + b1 + ', ' + a2 + ' ' + b1 + ', ' + a2 + ' ' + b2 + ', ' + a1 + ' ' + b2 + ', ' + a1 + ' ' + b1 + ')';
    }
    lastPic = p;
    return { v:v, p:p };
  }

  // ---------------- 2. a music layout with a video ----------------
  // the bars' band under the picture, when Visualizer > Show round videos is on (pp-layout-viz.js draws them there)
  var VIZ_BAND = 70;
  function vizRound(){
    if (window.ppLite) return false;
    var L = window.__ppVizLevels && window.__ppVizLevels();
    return !!(L && L.video && L.style !== 'off');
  }
  function layoutRadius(){
    var f = body.getAttribute('data-lsa-art-frame'), m = body.getAttribute('data-lsa-mode');
    if (m === 'next' || f === 'edge') return 0;
    if (f === 'sharp' || f === 'mat') return 2;
    var cs = getComputedStyle(ring), r = parseFloat(cs.borderTopLeftRadius) || 0;
    return Math.min(r, 28);
  }
  function artPlace(){
    // the cover box the layout laid out (its shape follows the picture: pp-layout-art.js reads PPVideoFit.aspect())
    var r = rect(ring); if (!r) return null;
    var room = body.getAttribute('data-lsa-art-room'), m = body.getAttribute('data-lsa-mode');
    var slot = { x:r.left, y:r.top, w:r.width, h:r.height };
    // Visualizer > Show round videos: the bars stand in a row under the picture, so keep a band free for them there
    // (the picture gives up a little height when the page leaves none)
    // (the picture and its band move up into free room above first, and give up a little height only when there is none)
    if (vizRound()){
      var lim = innerHeight - 4, top = 0;
      [$('pl-back'), $('menu-btn'), $('pl-tb-own'), $('vl-tb')].forEach(function(e){ var q = shown(e) && rect(e); if (q && q.top < innerHeight / 3) top = Math.max(top, q.bottom + 6); });
      ['now-playing', 'controls-col', 'pl-next', 'extra-transport', 'pl-lq'].forEach(function(id){
        var e = $(id), q = shown(e) && rect(e);
        if (!q || q.left >= slot.x + slot.w - 2 || q.right <= slot.x + 2) return;
        if (q.top >= slot.y + slot.h * .5) lim = Math.min(lim, q.top);
        else if (q.bottom <= slot.y + slot.h * .5) top = Math.max(top, q.bottom + 6);
      });
      if (slot.y + slot.h > lim - VIZ_BAND){
        var bx = nativeOn() ? { w:1, h:1 } : box(), fit = fitIn(slot.w, slot.h, frameAR() * bx.w / bx.h), room0 = lim - VIZ_BAND - top;
        if (room0 >= fit.h){                                   // it fits: the picture and its band, in the middle of the free room
          var y = top + (lim - top - fit.h - VIZ_BAND) / 2;
          slot = { x:slot.x, y:Math.min(slot.y + (slot.h - fit.h) / 2, y), w:slot.w, h:fit.h };
        } else if (room0 > fit.h * .55) slot = { x:slot.x, y:top, w:slot.w, h:room0 };
      }
    }
    // a card bigger than the picture (Square card, Fill the room, Up next): the picture sits whole in the middle of it,
    // on the blurred copy of itself the card draws
    var res = pictureAt(slot, (room === 'square' || room === 'fill') && m !== 'next' ? 0 : layoutRadius());
    return res.v;
  }
  // Turntable: the picture and the record. Upright, the room between the knob strip and the controls holds them one above
  // the other or side by side, whichever leaves both bigger; sideways, the picture takes the left and the record sits over
  // the controls in the right-hand column, or beside the picture when a tall video leaves room there.
  function deckPlace(){
    var W = innerWidth, H = innerHeight, cc = rect($('controls-col')); if (!cc) return null;
    var g = 14, a = nativeOn() ? frameAR() : aspect(), land = LAND.matches;
    var top = 0;
    [$('pl-back'), $('menu-btn'), $('pl-tb-own')].forEach(function(el){ var r = shown(el) && rect(el); if (r && r.top < H / 3) top = Math.max(top, r.bottom); });
    var strip = $('extra-transport'), sr = !land && shown(strip) && rect(strip);
    if (sr && sr.top < H / 3) top = Math.max(top, sr.bottom);
    top += 8;
    var v = {}, pic, rec, dmin;
    if (!land){
      var R = { x: 12, y: top, w: W - 24, h: Math.max(60, cc.top - 10 - top) };
      dmin = Math.min(R.w * .46, 170);
      // one above the other
      var s1 = fitIn(R.w, Math.max(40, R.h - g - dmin), a), d1 = Math.min(R.w * .86, R.h - s1.h - g);
      // side by side (a tall or square picture)
      var s2 = fitIn(Math.max(40, R.w - g - dmin), R.h, a), d2 = Math.min(R.w - s2.w - g, R.h, R.w * .62);
      var score = function(s, d){ return d < dmin * .8 ? -1 : s.w * s.h + 0.45 * d * d; };
      if (score(s2, d2) > score(s1, d1)){
        var bw = s2.w + g + d2, x0 = R.x + (R.w - bw) / 2;
        pic = { x:x0, y:R.y + (R.h - s2.h) / 2, w:s2.w, h:s2.h };
        rec = { x:x0 + s2.w + g, y:R.y + (R.h - d2) / 2, d:d2 };
      } else {
        var bh = s1.h + g + d1, y0 = R.y + Math.max(0, (R.h - bh) / 2);
        pic = { x:R.x + (R.w - s1.w) / 2, y:y0, w:s1.w, h:s1.h };
        rec = { x:R.x + (R.w - d1) / 2, y:y0 + s1.h + g, d:d1 };
      }
    } else {
      // the column (pp-video-layouts.css narrows it): the record over the controls, as big as fits
      // clear of the disc clicker's pull tab on the left edge, when it is there
      var tb = shown($('dc-tab')) && rect($('dc-tab')), x0 = 12 + (parseFloat(getComputedStyle(body).getPropertyValue('--cv-l')) || 0);
      if (tb && tb.left < 6) x0 = Math.max(x0, tb.right + 8);
      var L = { x: x0, y: top, w: cc.left - 16, h: H - top - 10 };
      L.w = Math.max(80, L.w - L.x);
      // the record's room at the head of the column, beside the title (pp-video-layouts.css makes the title that tall)
      var np = rect($('now-playing')), dc = Math.round(Math.min(132, cc.width * .42));
      var s = fitIn(L.w, L.h, a), side = L.w - s.w - g;
      if (side > Math.max(dc + 30, 150)){
        var d = Math.min(side, L.h, s.h * 1.05), bw2 = s.w + g + d, x1 = L.x + (L.w - bw2) / 2;
        pic = { x:x1, y:L.y + (L.h - s.h) / 2, w:s.w, h:s.h };
        rec = { x:x1 + s.w + g, y:L.y + (L.h - d) / 2, d:d };
      } else {
        pic = { x:L.x + (L.w - s.w) / 2, y:L.y + (L.h - s.h) / 2, w:s.w, h:s.h };
        rec = np ? { x:np.left, y:np.top + (np.height - dc) / 2, d:dc, head:true } : null;
      }
      v['--vl-rd0'] = px(rec && rec.head ? dc : 0);
    }
    var head = v['--vl-rd0'], res = pictureAt(pic, 14);
    v = res.v; if (head) v['--vl-rd0'] = head;
    if (rec && rec.d > 40){ v['--vl-rx'] = px(rec.x); v['--vl-ry'] = px(rec.y); v['--vl-rd'] = px(rec.d); }
    body.classList.toggle('vl-norec', !(rec && rec.d > 40));
    return v;
  }

  // ---------------- 3. the full-screen video page ----------------
  function fullPlace(){
    // a zoom, another fit or a forced ratio is the person's own choice: the picture fills the screen as before
    if (wrap.hasAttribute('data-vfit') || wrap.hasAttribute('data-vzoomed') || body.classList.contains('pl-ctl-hide')) return {};
    var W = innerWidth, H = innerHeight, a = aspect(), b = nativeOn() ? { x:0, y:0, w:1, h:1 } : box();
    var top = 0, bot = H, left = 0;
    [$('pl-back'), $('menu-btn'), $('now-playing')].forEach(function(el){ var r = rect(el); if (r && r.bottom < H / 2 && shown(el)) top = Math.max(top, r.bottom); });
    var cc = $('controls-col');
    [].forEach.call(cc ? cc.children : [], function(el){ var r = rect(el); if (r && r.top > H / 2 && r.height < H / 2 && shown(el)) bot = Math.min(bot, r.top); });
    // where the tools row rests, from its own CSS place on the screen: never from where it is drawn, which moves as the
    // controls fade in (and moved with the picture while the row was placed in the picture's box: the two then chased
    // each other without end, and the video jittered at a few frames a second)
    var vt = $('video-tools'), vb = vt && shown(vt) && vt.offsetHeight ? parseFloat(getComputedStyle(vt).bottom) : NaN;
    if (vb >= 0 && H - vb - vt.offsetHeight > H / 2) bot = Math.min(bot, H - vb - vt.offsetHeight);
    var rail = rect($('extra-transport')); if (rail && rail.height > rail.width * 1.5 && rail.left < W / 3) left = rail.right;
    top += 4; bot -= 6;
    var whole = fitIn(W, H, a);                           // the picture as it is drawn now, centered on the screen
    var cy = (H - whole.h) / 2, cx0 = (W - whole.w) / 2;
    var clearV = cy >= top && cy + whole.h <= bot, clearH = cx0 >= left;
    if (clearV && clearH) return {};                      // nothing on it already
    var room = fitIn(W - left - (left ? 6 : 0), Math.max(1, bot - top), a);
    // no band that can hold the controls without shrinking the picture much: they stay over it, hiding themselves
    if (room.h < whole.h * 0.86 || room.w < whole.w * 0.86) return {};
    var pw = room.w, ph = room.h, x = left + (W - left - pw) / 2, y = top + (bot - top - ph) / 2;
    // the frame round that picture, so its burned-in bars may lie under the controls (they are black anyway)
    var fw = pw / b.w, fh = ph / b.h;
    return { '--vl-x':px(x - b.x * fw), '--vl-y':px(y - b.y * fh), '--vl-w':px(fw), '--vl-h':px(fh) };
  }

  // ---------------- the cover picture and colors, from the video ----------------
  var picKey = '', picT = 0, grab = document.createElement('canvas');
  function frameURL(){
    if (nativeOn() || V.readyState < 2 || !V.videoWidth) return null;
    try {
      var b = box(), w = 240, h = Math.round(w / aspect()); grab.width = w; grab.height = Math.max(8, Math.min(480, h));
      grab.getContext('2d').drawImage(V, b.x * V.videoWidth, b.y * V.videoHeight, b.w * V.videoWidth, b.h * V.videoHeight, 0, 0, grab.width, grab.height);
      return grab.toDataURL('image/jpeg', 0.8);
    } catch(e){ return null; }
  }
  function coverPic(force){
    if (!body.classList.contains('pl-vlay')) return;
    var A = window.__ppApi, i = A ? A.currentIndex() : -1, t = i >= 0 ? A.tracks()[i] : null, k = t ? t.dbId + ':' + (V.currentSrc || '') : '';
    var deck = body.getAttribute('data-lsa-mode') === 'deck', now = Date.now();
    // the record's label keeps one picture; the other layouts follow the video's colors as it plays
    if (!force && k === picKey && (deck || now - picT < 6000 || V.paused)) return;
    var src = frameURL() || (t && window.__ppThumbSrc ? window.__ppThumbSrc(t) : null);
    if (!src){ if (k !== picKey){ img.style.display = 'none'; if (fb) fb.style.display = 'flex'; } return; }
    if (k === picKey && deck && img.getAttribute('src')) return;
    picKey = k; picT = now;
    if (img.getAttribute('src') !== src) img.src = src;
    img.style.display = 'block'; if (fb) fb.style.display = 'none';
  }

  // ---------------- ambient light: the picture's own colors glowing into the room round it (Artwork, Big cover) ----------------
  // A tiny copy of the frame (32 x 18), each new look blended over the last so colors drift rather than jump, drawn
  // big and blurred behind the picture. Where the page can't read the frames (the phone's renderer) the cover picture
  // (a frame taken earlier) is used instead.
  var amb = document.createElement('canvas'); amb.id = 'vl-amb'; amb.width = 32; amb.height = 18; amb.setAttribute('aria-hidden', 'true');
  var ambX = amb.getContext('2d'), ambT = 0, ambSrc = '';
  (function(){ var bd = $('art-backdrop'), main = $('main'); if (main) main.insertBefore(amb, bd && bd.parentNode === main ? bd.nextSibling : main.firstChild); })();
  function ambWanted(){ var m = body.getAttribute('data-lsa-mode'); return body.classList.contains('pl-vlay') && body.hasAttribute('data-pl-player') && (m === 'art' || m === 'big' || m === 'next'); }
  function ambient(force){
    if (!ambWanted()) return;
    var now = Date.now(); if (!force && now - ambT < 450) return; ambT = now;
    try {
      if (!nativeOn() && V.readyState >= 2 && V.videoWidth){
        var b = box();
        ambX.globalAlpha = force ? 1 : 0.3;
        ambX.drawImage(V, b.x * V.videoWidth, b.y * V.videoHeight, b.w * V.videoWidth, b.h * V.videoHeight, 0, 0, 32, 18);
      } else if (img.complete && img.naturalWidth && img.getAttribute('src') !== ambSrc){
        ambSrc = img.getAttribute('src'); ambX.globalAlpha = 1; ambX.drawImage(img, 0, 0, 32, 18);
      }
    } catch(e){}
  }
  function ambPlace(p, v){
    if (!ambWanted() || !p) return;
    // the glow reaches out round the picture by half its size, and fades out (pp-video-layouts.css masks it)
    var gx = Math.max(p.w * 0.5, 120), gy = Math.max(p.h * 0.75, 140), x = p.x - gx, y = p.y - gy, w = p.w + 2 * gx, h = p.h + 2 * gy;
    v['--vl-ax'] = px(x); v['--vl-ay'] = px(y); v['--vl-aw'] = px(w); v['--vl-ah'] = px(h);
    // a hole where the picture is, for the phone's renderer (see --vl-hole)
    var a1 = px(p.x - x), b1 = px(p.y - y), a2 = px(p.x + p.w - x), b2 = px(p.y + p.h - y);
    v['--vl-ahole'] = 'polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ' + a1 + ' ' + b1 + ', ' + a2 + ' ' + b1 + ', ' + a2 + ' ' + b2 + ', ' + a1 + ' ' + b2 + ', ' + a1 + ' ' + b1 + ')';
  }

  // ---------------- the video tools: off the picture, into the controls ----------------
  var vt = $('video-tools'), vtHome = vt && vt.parentNode, vtNext = vt && vt.nextSibling;
  // Upright they get a row under the title. Sideways the column has no height to spare (the quick pills fell off its
  // foot and had to be scrolled to), while the top bar is long and nearly empty: they go there, left of fullscreen.
  var vtBar = document.createElement('div'); vtBar.id = 'vl-tb'; body.appendChild(vtBar);
  function tools(){
    if (!vt) return;
    var want = body.hasAttribute('data-pl-player') && body.classList.contains('pl-vlay'), col = $('controls-col'), np = $('now-playing');
    if (want && LAND.matches){ if (vt.parentNode !== vtBar) vtBar.appendChild(vt); }
    else if (want && col){ if (vt.parentNode !== col) col.insertBefore(vt, np && np.parentNode === col ? np.nextSibling : col.firstChild); }
    else if (vt.parentNode !== vtHome){ vtHome.insertBefore(vt, vtNext && vtNext.parentNode === vtHome ? vtNext : null); }
    // the bar's right end: left of the top bar's own buttons (fullscreen, menu, CC, Back to video)
    if (vt.parentNode === vtBar){
      var rx = innerWidth;
      ['menu-btn', 'immersive-btn', 'pl-tb-own'].forEach(function(id){ var r = shown($(id)) && rect($(id)); if (r && r.top < 90 && r.width) rx = Math.min(rx, r.left); });
      var rr = Math.round(innerWidth - rx + 6) + 'px'; if (vtBar.style.right !== rr) vtBar.style.right = rr;
    }
  }

  // ---------------- the frame counter: a spot of its own, off the picture ----------------
  // It used to sit in the picture's corner (inside the video box), in the way of the video in every layout. Now, while
  // a video is up in the player, it is taken out of the box and put in the first place round the picture where it fits
  // whole without covering the picture, the top bar's buttons or the controls: the top bar between Back and the
  // buttons on the right, then the band above the picture, the band below it, beside it (sideways). The full readout
  // that fits nowhere shows its first line there instead. Only with no room at all does it go back on the picture.
  var fps = $('fps-counter'), fpsHome = fps && fps.parentNode, fpsNext = fps && fps.nextSibling, fpsKey = '', fpsFull = null;
  function hits(a, b){ return a.x < b.right && a.x + a.w > b.left && a.y < b.bottom && a.y + a.h > b.top; }
  function fpsPlace(pic){
    if (!fps) return;
    var open = body.hasAttribute('data-pl-player') && (body.classList.contains('pl-vlay') || body.classList.contains('pl-video'));
    if (!open || !fps.classList.contains('on') || !pic){
      if (fps.parentNode !== fpsHome){ fpsHome.insertBefore(fps, fpsNext && fpsNext.parentNode === fpsHome ? fpsNext : null); }
      fps.classList.remove('vl-fps'); fps.style.removeProperty('left'); fps.style.removeProperty('top'); fpsKey = ''; window.__ppFpsShort = false;
      return;
    }
    if (fps.parentNode !== body) body.appendChild(fps);
    fps.classList.add('vl-fps');
    var W = innerWidth, H = innerHeight, P = { left:pic.x, top:pic.y, right:pic.x + pic.w, bottom:pic.y + pic.h };
    // what it must keep clear of
    var obs = [P];
    ['pl-back', 'menu-btn', 'immersive-btn', 'pl-tb-own', 'pl-next', 'now-playing', 'pl-pin-btn', 'video-tools', 'vl-tb'].forEach(function(id){ var r = shown($(id)) && rect($(id)); if (r) obs.push(r); });
    var cc = $('controls-col');
    [].forEach.call(cc ? cc.children : [], function(el){ var r = shown(el) && rect(el); if (r) obs.push(r); });
    var strip = $('extra-transport'), sr = shown(strip) && rect(strip); if (sr) obs.push(sr);
    if (body.getAttribute('data-lsa-mode') === 'deck' && body.classList.contains('pl-vlay')){ var vr = shown(viz) && rect(viz); if (vr) obs.push(vr); }
    var back = rect($('pl-back')), barY = back ? back.top + back.height / 2 : 30, bx = back ? back.right + 10 : 56, rx = W - 10;
    ['menu-btn', 'immersive-btn', 'pl-tb-own'].forEach(function(id){ var r = shown($(id)) && rect($(id)); if (r && r.top < 90 && r.width) rx = Math.min(rx, r.left - 10); });
    // the full page's top bar lies over the picture by design (it hides with the controls): there the counter may share it
    var barOverPic = !body.classList.contains('pl-vlay');
    function tryAt(w, h){
      var g = 8, list = [
        { x:bx, y:barY - h / 2 }, { x:rx - w, y:barY - h / 2 },                // the top bar, after Back or before the buttons
        { x:P.left, y:P.top - h - g }, { x:P.right - w, y:P.top - h - g },      // above the picture
        { x:P.left, y:P.bottom + g }, { x:P.right - w, y:P.bottom + g },        // below it
        { x:P.left - w - g, y:P.top }, { x:P.right + g, y:P.top },              // beside it
        { x:P.left - w - g, y:P.bottom - h }, { x:P.right + g, y:P.bottom - h }
      ];
      for (var i = 0; i < list.length; i++){
        var c = { x:list[i].x, y:list[i].y, w:w, h:h };
        // above or below the picture, kept on the screen sideways (a picture edge to edge starts at 0)
        if (i >= 2 && i <= 5) c.x = Math.max(8, Math.min(W - w - 8, c.x));
        if (c.x < 4 || c.y < 4 || c.x + w > W - 4 || c.y + h > H - 4) continue;
        if (obs.some(function(o, j){ return !(j === 0 && i < 2 && barOverPic) && hits(c, o); })) continue;
        return c;
      }
      return null;
    }
    // The full readout too big for any free spot: the counter draws its short form ("24 fps · 120 Hz") instead, and
    // goes back to the full one once a spot that size frees up (its size is remembered, since it can't be measured
    // while the short form shows).
    var w = fps.offsetWidth, h = fps.offsetHeight, at;
    if (!fps.classList.contains('compact')){
      fpsFull = [w, h]; at = tryAt(w, h);
      if (!at){ window.__ppFpsShort = true; fps.classList.add('compact'); return; }   // placed next time, in its short form
    } else {
      if (window.__ppFpsShort && fpsFull && tryAt(fpsFull[0], fpsFull[1])){ window.__ppFpsShort = false; return; }
      at = tryAt(w, h);
    }
    if (!at) at = { x:Math.max(8, P.left + 8), y:Math.max(8, P.top + 8) };
    var k = Math.round(at.x) + ',' + Math.round(at.y);
    if (k !== fpsKey){ fpsKey = k; fps.style.setProperty('left', Math.round(at.x) + 'px', 'important'); fps.style.setProperty('top', Math.round(at.y) + 'px', 'important'); }
  }
  // the picture where it is drawn now, on the full-screen page (its real part, burned-in bars left out)
  function fullPic(){
    var r = rect(wrap); if (!r) return null;
    var b = box(), a = frameAR(), f = fitIn(r.width, r.height, a), fx = r.left + (r.width - f.w) / 2, fy = r.top + (r.height - f.h) / 2;
    return { x:fx + b.x * f.w, y:fy + b.y * f.h, w:b.w * f.w, h:b.h * f.h };
  }

  // a video with no artist reads "Video" there: the layouts leave that line out instead
  function artistLine(){
    var a = $('np-artist'), t = a ? (a.textContent || '').trim() : '';
    body.classList.toggle('vl-noartist', body.classList.contains('pl-vlay') && (t === 'Video' || t === '-' || t === ''));
  }

  // ---------------- putting it together ----------------
  function place(){
    var open = body.hasAttribute('data-pl-player'), vl = open && body.classList.contains('pl-vlay'), full = open && body.classList.contains('pl-video');
    var v = {};
    if (vl){
      v = (body.getAttribute('data-lsa-mode') === 'deck' ? deckPlace() : artPlace()) || {};
      ambPlace(lastPic, v);
      // the disc clicker's pull tab on the left edge: moved off the picture, above or below it
      var tab = $('dc-tab'), pic = lastPic;
      if (tab && pic && pic.x < 30){
        var H = innerHeight, mid = H / 2, half = 40;
        if (mid + half > pic.y && mid - half < pic.y + pic.h){
          var below = pic.y + pic.h + half + 8, above = pic.y - half - 8;
          v['--vl-tab-y'] = px(below + half < H - 120 ? below : above > 70 ? above : mid);
        }
      }
    }
    else if (full) v = fullPlace() || {};
    body.classList.toggle('vl-placed', !!v['--vl-w']);
    setVars(v);
    fpsPlace(vl ? lastPic : full ? fullPic() : null);
    artistLine();
  }
  // pic(): where the picture is on screen in a music layout (viewport px), or null
  window.PPVideoFit = { aspect:aspect, box:box, place:schedule, now:place, pic:function(){ return body.classList.contains('pl-vlay') && body.getAttribute('data-lsa-mode') !== 'deck' ? lastPic : null; },
    picAny:function(){ return body.classList.contains('pl-vlay') ? lastPic : null; } };
  // Subtitles grow with the picture: sized for a picture about 250px tall (a 16:9 video across a phone held upright), and
  // up to half as big again on a bigger one (the same video filling the screen sideways).
  var subK = '';
  function subSize(){
    var so = $('subtitle-overlay'); if (!so) return;
    var r = rect(wrap), k = 1;
    if (r && (body.classList.contains('pl-video') || body.classList.contains('pl-vlay'))){
      var a = aspect(), p = fitIn(r.width, r.height, a), eff = Math.min(p.h, p.w * 9 / 16);
      k = Math.max(1, Math.min(1.5, eff / 250));
    }
    var v = k.toFixed(2); if (v !== subK){ subK = v; so.style.setProperty('--sub-k', v); }
  }
  var tick = 0;
  setInterval(function(){
    if (ppPodOn()) return;
    if (!body.hasAttribute('data-pl-player') || !(body.classList.contains('pl-vlay') || body.classList.contains('pl-video'))){ if (last !== '{}') { body.classList.remove('vl-placed'); setVars({}); } if (fpsKey || (fps && fps.parentNode === body)) fpsPlace(null); return; }
    tools(); place(); subSize(); ambient(false); if (++tick % 4 === 0) coverPic(false);
  }, 250);
  window.addEventListener('resize', schedule);
  window.addEventListener('ppstudio', function(){ coverPic(true); schedule(); });
  var seenKey = '';
  new MutationObserver(function(){
    var k = body.classList.contains('pl-vlay') + ':' + body.getAttribute('data-lsa-mode') + ':' + body.hasAttribute('data-pl-player') + ':' + body.classList.contains('pl-video');
    if (k !== seenKey){ seenKey = k; tools(); coverPic(true); ambSrc = ''; ambient(true); }
    schedule();
  }).observe(body, { attributes:true, attributeFilter:['class', 'data-pl-player', 'data-lsa-mode'] });
  ['loadeddata', 'playing'].forEach(function(ev){ V.addEventListener(ev, function(){ setTimeout(function(){ coverPic(true); ambSrc = ''; ambient(true); }, 400); }); });
  if ('ResizeObserver' in window){ var ro = new ResizeObserver(schedule); [viz, ring, $('controls-col')].forEach(function(el){ if (el) ro.observe(el); }); }
})();
