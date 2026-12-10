    // ---------- Playing with Bloopy ----------
    // His eyes follow your finger, holding him down is a pet (he blushes and hearts float up), a quick flick throws him round
    // the screen and he bounces off the edges, he dances to whatever is playing, and when nothing happens for a while he fidgets.
    const blPlayCss = document.createElement('style');
    blPlayCss.textContent =
      '.ppv-ball .blush{opacity:0;transition:opacity .3s}.ppv-ball.bl-pet .blush,.ppv-ball.bl-love .blush{opacity:.75}' +
      '.ppv-ball.bl-pet .body{animation:blPetSquish .5s ease-in-out infinite alternate!important}.ppv-ball.bl-pet .gear{animation:blPetSquish .5s ease-in-out infinite alternate!important}' +
      '@keyframes blPetSquish{from{transform:scale(1.07,.92)}to{transform:scale(.97,1.03)}}' +
      '.ppv-ball.bl-dance.m-idle:not(.bl-eq):not(.bl-pet) .body,.ppv-ball.bl-dance.m-idle:not(.bl-eq):not(.bl-pet) .gear{animation:blBounce var(--bl-beat,.5s) ease-in-out infinite}' +
      '.ppv-ball.bl-dance.bl-sway.m-idle:not(.bl-eq):not(.bl-pet) .body,.ppv-ball.bl-dance.bl-sway.m-idle:not(.bl-eq):not(.bl-pet) .gear{animation:blSway calc(var(--bl-beat,.6s) * 2) ease-in-out infinite}' +
      '@keyframes blBounce{0%,100%{transform:translateY(0) scale(1.06,.94)}45%{transform:translateY(-4px) scale(.96,1.05)}}' +
      '@keyframes blSway{0%,100%{transform:rotate(-7deg)}50%{transform:rotate(7deg)}}' +
      '.ppv-ball.bl-spin{animation:blSpin .7s cubic-bezier(.3,1.3,.5,1)}@keyframes blSpin{to{transform:rotate(360deg)}}' +
      '.ppv-ball.bl-wall{animation:blWall .22s ease-out}@keyframes blWall{0%{transform:scale(.78,1.2)}100%{transform:none}}' +
      '#ppv-cfab.bl-fly{animation:none!important}' +
      '.bl-fx{position:fixed;z-index:99999;pointer-events:none;font:700 16px/1 system-ui,sans-serif;animation:blFx 1.1s ease-out forwards;text-shadow:0 1px 3px #0008}' +
      '@keyframes blFx{0%{opacity:0;transform:translate(0,0) scale(.5)}15%{opacity:1;transform:translate(calc(var(--dx) * .2),-6px) scale(1.1)}100%{opacity:0;transform:translate(var(--dx),-46px) scale(.8)}}' +
      '@media (prefers-reduced-motion:reduce){.bl-fx{display:none}.ppv-ball.bl-spin,.ppv-ball.bl-wall{animation:none}}';
    document.head.appendChild(blPlayCss);
    const blCalm = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const blSeen = b => b && b.isConnected && b.getClientRects().length > 0;
    const blAll = () => [pb, fb, cball, ...blBalls].filter(Boolean);
    // cheeks he can blush with, added once to each ball
    function blDeco(b) {
      if (!b || b.querySelector('.blush')) return; const eyes = b.querySelector('.eyes'); if (!eyes) return;
      const g = document.createElementNS('http://www.w3.org/2000/svg', 'g'); g.setAttribute('class', 'blush');
      g.innerHTML = '<ellipse cx="17" cy="40" rx="4.2" ry="2.4" fill="#ff7aa8"/><ellipse cx="47" cy="40" rx="4.2" ry="2.4" fill="#ff7aa8"/>';
      eyes.parentNode.insertBefore(g, eyes);
    }
    [pb, fb, cball].forEach(blDeco);
    // little floating things (hearts, notes, stars) from a ball
    function blFx(b, ch, color) {
      if (!blSeen(b) || blCalm()) return; const r = b.getBoundingClientRect(), s = document.createElement('span');
      s.className = 'bl-fx'; s.textContent = ch; s.style.color = color || '#ff7aa8';
      s.style.left = (r.left + r.width * (.3 + Math.random() * .4)) + 'px'; s.style.top = (r.top + r.height * .15) + 'px'; s.style.setProperty('--dx', ((Math.random() - .5) * 36).toFixed(1) + 'px');
      document.body.appendChild(s); setTimeout(() => s.remove(), 1150);
    }
    const blClassPulse = (b, c, ms) => { if (!b) return; b.classList.remove(c); void b.offsetWidth; b.classList.add(c); setTimeout(() => b.classList.remove(c), ms); };
    let blLastTouch = Date.now();

    // ----- eyes that follow your finger -----
    let blEyeX = 0, blEyeY = 0, blEyeRaf = 0, blEyeT = 0;
    function blLook() {
      blEyeRaf = 0;
      blAll().forEach(b => {
        if (!blSeen(b)) return; const r = b.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height * .48, dx = blEyeX - cx, dy = blEyeY - cy, d = Math.hypot(dx, dy);
        const pu = b.querySelectorAll('.pu'); if (pu.length < 2) return;
        if (d < r.width * .3) { pu[0].style.translate = '1.3px .3px'; pu[1].style.translate = '-1.3px .3px'; return; }       // right on his nose: cross-eyed
        const a = Math.min(1, d / 90) * 1.8, x = (dx / d * a).toFixed(2), y = (dy / d * a * .8).toFixed(2);
        pu.forEach(p => { p.style.translate = x + 'px ' + y + 'px'; });
      });
      clearTimeout(blEyeT); blEyeT = setTimeout(() => blAll().forEach(b => b.querySelectorAll('.pu').forEach(p => { p.style.translate = ''; })), 2500);
    }
    const blEyeOn = e => { blEyeX = e.clientX; blEyeY = e.clientY; blLastTouch = Date.now(); if (!blEyeRaf) blEyeRaf = requestAnimationFrame(blLook); };
    window.addEventListener('pointerdown', blEyeOn, { passive: true });
    window.addEventListener('pointermove', blEyeOn, { passive: true });

    // ----- petting: hold him down -----
    const BL_PET = ['Aww, thank you.', 'Mmm, that is nice.', 'Best. Human. Ever.', 'Hehe, I am all warm now.', 'I could stay like this all song.', 'Purr... wait, I am not a cat. Am I?'];
    function blPettable(b, host) {
      let t = 0, hearts = 0, sx = 0, sy = 0, petting = false;
      const stop = () => { clearTimeout(t); clearInterval(hearts); window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', stop); window.removeEventListener('pointercancel', stop);
        if (petting) { petting = false; b.classList.remove('bl-pet'); blSuppress = Date.now() + 350; blFace(b, 'greet'); b.classList.add('bl-love'); setTimeout(() => { b.classList.remove('bl-love'); blFace(b, 'idle'); }, 1600); } };
      const mv = e => { if (!petting && Math.hypot(e.clientX - sx, e.clientY - sy) > 10) stop(); };
      host.addEventListener('pointerdown', e => {
        if (e.button > 0 || blFlying) return; sx = e.clientX; sy = e.clientY; clearTimeout(t);
        window.addEventListener('pointermove', mv, { passive: true }); window.addEventListener('pointerup', stop); window.addEventListener('pointercancel', stop);
        t = setTimeout(() => {
          petting = true; blSuppress = Date.now() + 60000; b.classList.add('bl-pet'); blFace(b, 'greet'); try { navigator.vibrate && navigator.vibrate(12); } catch (e) {}
          blFx(b, '♥'); hearts = setInterval(() => blFx(b, '♥'), 380);
          blSpeak(blFresh(blPool('pet', BL_PET)), 'greet', true);
        }, 450);
      });
      host.addEventListener('contextmenu', e => { if (petting) e.preventDefault(); });
    }
    blPettable(cball, cfab); blPettable(pb, pb);

    // ----- flinging: flick him and he flies, bouncing off the screen edges -----
    let blFlying = 0, blTrail = [];
    const BL_WHEE = ['Wheee!', 'I can fly!', 'Boing, boing, boing!', 'Again! Again!', 'That was fun!'];
    const BL_FLY_DIZZY = ['Whoa... three of you now.', 'The walls keep moving!', 'I think I left my stomach over there.'];
    cfab.addEventListener('pointerdown', e => { blTrail = [[performance.now(), e.clientX, e.clientY]]; if (blFlying) { cancelAnimationFrame(blFlying); blFlying = 0; blLand(false, true); } });
    window.addEventListener('pointermove', e => { if (!blTrail.length) return; blTrail.push([performance.now(), e.clientX, e.clientY]); if (blTrail.length > 8) blTrail.shift(); }, { passive: true });
    window.addEventListener('pointerup', () => {
      const tr = blTrail; blTrail = []; if (tr.length < 3 || blCalm() || cball.classList.contains('bl-pet')) return;
      const now = performance.now(), rec = tr.filter(p => now - p[0] < 90); if (rec.length < 2) return;
      const a = rec[0], z = rec[rec.length - 1], dt = Math.max(8, z[0] - a[0]), vx = (z[1] - a[1]) / dt, vy = (z[2] - a[2]) / dt;
      if (Math.hypot(vx, vy) < 1.1 || Math.hypot(z[1] - tr[0][1], z[2] - tr[0][2]) < 30) return;   // a gentle drop or a tap, not a throw
      setTimeout(() => blFling(Math.max(-3, Math.min(3, vx)), Math.max(-3, Math.min(3, vy))), 0);   // after the drag code has let go
    });
    let blHits = 0, blSpinA = 0;
    function blFling(vx, vy) {
      const r0 = cfab.getBoundingClientRect(); let x = r0.left, y = r0.top, last = performance.now();
      blHits = 0; blSpinA = 0; cfab.classList.add('bl-fly'); blFace(cball, 'excited'); blSuppress = Date.now() + 60000;
      const svg = cball.querySelector('svg');
      const step = now => {
        const dt = Math.min(32, now - last); last = now;
        x += vx * dt; y += vy * dt;
        const w = r0.width, h = r0.height, maxX = innerWidth - w - 4, maxY = innerHeight - h - 4;
        let hit = false;
        if (x < 4) { x = 4; vx = Math.abs(vx) * .62; hit = true; } else if (x > maxX) { x = maxX; vx = -Math.abs(vx) * .62; hit = true; }
        if (y < 4) { y = 4; vy = Math.abs(vy) * .62; hit = true; } else if (y > maxY) { y = maxY; vy = -Math.abs(vy) * .62; hit = true; }
        if (hit) { blHits++; blClassPulse(cball, 'bl-wall', 230); try { navigator.vibrate && navigator.vibrate(8); } catch (e) {} }
        const f = Math.pow(.9965, dt); vx *= f; vy *= f;
        blSpinA += vx * dt * 2.2; if (svg) svg.style.transform = 'rotate(' + blSpinA.toFixed(1) + 'deg)';
        cfab.style.left = x + 'px'; cfab.style.top = y + 'px'; cfab.style.right = 'auto'; cfab.style.bottom = 'auto';
        blAnchor();
        if (Math.hypot(vx, vy) < .05) { blFlying = 0; blLand(true); return; }
        blFlying = requestAnimationFrame(step);
      };
      blFlying = requestAnimationFrame(step);
    }
    function blLand(talk, caught) {
      const svg = cball.querySelector('svg'); cfab.classList.remove('bl-fly');
      if (svg) { svg.style.transition = 'transform .4s cubic-bezier(.3,1.4,.5,1)'; svg.style.transform = 'rotate(' + (Math.round(blSpinA / 360) * 360) + 'deg)'; setTimeout(() => { svg.style.transition = ''; svg.style.transform = ''; }, 420); }
      const r = cfab.getBoundingClientRect(); blPosSet('ppvBloopBall', { x: r.left, y: r.top }); blSuppress = Date.now() + 300;
      if (caught) { blFace(cball, 'tap'); blSpeak('Caught me!', 'tap', true); setTimeout(() => blFace(cball, 'idle'), 1200); return; }
      if (blHits >= 3) { blFace(cball, 'err'); if (talk) blSpeak(blFresh(blPool('dizzy', BL_FLY_DIZZY)), 'err', true); setTimeout(() => blFace(cball, 'idle'), 2000); }
      else { blFace(cball, 'done'); if (talk) { const l = blFresh(blPool('whee', BL_WHEE)); if (bubblesOn()) blSpeak(l, 'done', true); else blFx(cball, l, '#fff'); } setTimeout(() => blFace(cball, 'idle'), 1500); }
    }

    // ----- dancing to the music, and fidgeting when bored -----
    const blPlaying = () => { const b = document.getElementById('play-btn'); return !!(b && b.getAttribute('aria-label') === 'Pause'); };
    let blBeatN = 0;
    setInterval(() => {
      if (document.hidden) return;
      const A = window.__ppApi, play = blPlaying();
      let bpm = 0; if (play && A) { try { const i = A.currentIndex(), t = i >= 0 ? A.tracks()[i] : null, c = t ? loadTags()[t.dbId] : null; bpm = c && +c.bpm || 0; } catch (e) {} }
      let beat = 60 / (bpm || 116); while (beat < .36) beat *= 2; while (beat > .9) beat /= 2;           // keep it a comfortable bounce
      blAll().forEach(b => { b.classList.toggle('bl-dance', play); b.classList.toggle('bl-sway', play && !!bpm && bpm < 95); b.style.setProperty('--bl-beat', beat.toFixed(3) + 's'); });
      if (play && ++blBeatN % 3 === 0 && Math.random() < .5) blFx(blSeen(cball) ? cball : pb, pick(['♪', '♫']), '#c9b8ff');
    }, 1000);
    const BL_FIDGET = [
      b => { const pu = b.querySelectorAll('.pu'); pu.forEach(p => { p.style.translate = '-1.8px -.4px'; }); setTimeout(() => pu.forEach(p => { p.style.translate = '1.8px -.4px'; }), 700); setTimeout(() => pu.forEach(p => { p.style.translate = ''; }), 1500); },   // looks around
      b => { blFace(b, 'think'); setTimeout(() => blFace(b, 'sleep'), 500); setTimeout(() => blFace(b, 'idle'), 1700); },                         // yawns
      b => blClassPulse(b, 'bl-eq', 600),                                                                                                  // a little hop
      b => blClassPulse(b, 'bl-spin', 720),                                                                                                // a spin
      b => { b.classList.add('bl-love'); blFace(b, 'greet'); blFx(b, '★', '#ffd95a'); setTimeout(() => { b.classList.remove('bl-love'); blFace(b, 'idle'); }, 1400); }   // a happy wiggle
    ];
    (function fidget() {
      setTimeout(() => {
        try {
          const b = blSeen(cball) ? cball : blSeen(pb) ? pb : null;
          if (b && !document.hidden && !blFlying && !blPlaying() && Date.now() - blLastTouch > 8000 && b.classList.contains('m-idle') && !b.classList.contains('bl-pet') && !blCalm()) pick(BL_FIDGET)(b);
        } catch (e) { console.error(e); }
        fidget();
      }, 18000 + Math.random() * 24000);
    })();
