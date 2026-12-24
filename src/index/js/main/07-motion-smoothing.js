  // ---------- Motion smoothing (frame interpolation) ----------
  // Adds in-between frames to low-fps video (24/30 fps on a 60 Hz+ screen).
  // Runs on its own WebGL2 canvas (#memc-canvas) and, while active, takes over
  // from the audio-delay canvas (videoDelayActive() returns false), doing the
  // Bluetooth latency hold itself from the same frame ring it needs anyway.
  //
  //   Simple   - cross-fades the two neighboring frames. One cheap pass.
  //   Advanced - block-matching motion estimation (per source frame) and a
  //              motion-compensated warp (per screen refresh).
  //   Ultra    - finer (4px) fields in both directions.
  //   Advanced and Ultra then choose motion per pixel for each in-between picture (FS_PIX + FS_MC3, see there).
  //
  // Interpolating needs the NEXT real frame, so the picture is shown at least
  // ~1 frame late. That is folded into the latency: effective delay =
  // max(latency slider, ~1 frame). Subtitles follow via memcExtraSec.
  // All state lives in the block near subtitleLatencyMs (TDZ-safe: this file
  // section only declares functions).

  function memcUpdateUI(){
    memcModeBtns.forEach(b => b.classList.toggle('toggled', b.dataset.memcMode === memcMode));
    const ms = document.getElementById('memc-mode-select'); if (ms && ms.value !== memcMode){ ms.value = memcMode; if (ms.__ppPick) ms.__ppPick.sync(); }
    const pl = document.getElementById('memc-pill-label');
    if (pl) pl.textContent = memcMode === 'blend' ? 'Simple' : memcMode === 'motion' ? 'Advanced' : memcMode === 'ultra' ? 'Ultra' : 'Off';
  }

  function memcUpdateStatus(){
    if (!memcStatusEl) return;
    let txt = '', tip = '';
    if (memcMode !== 'off'){
      const nst = (window.PPNative && PPNative.videoActive && PPNative.videoActive()) ? (PPNative.memcStatus || {}) : null;
      if (nst){
        if (nst.failed){ txt = 'Unsupported'; tip = nst.why || ''; }
        else if (nst.bypass){ txt = 'Skipped (fps)'; tip = 'This video is faster than the "Smooth up to" limit (or too slow to interpolate).'; }
        else if (nst.inFps > 0){ txt = Math.round(nst.inFps) + ' fps \u2192 up to ' + (nst.outFps || memcOutFps); tip = 'Native engine' + (nst.ring ? ', processing at ' + nst.ring : '') + (nst.qualityDrop ? ' (quality lowered: out of GPU memory)' : ''); }
        else txt = 'Starting\u2026';
      }
      else if (memcFailed){ txt = 'Unsupported'; tip = memcFailWhy; }
      else if (memcBypass){ txt = 'Skipped (fps)'; tip = 'This video is faster than the "Smooth up to" limit (or too slow to interpolate).'; }
      else if (memcActive){ txt = Math.round(memcEffRate()) + ' fps \u2192 up to ' + memcOutFps; }
      else txt = 'Video only';
    }
    if (memcMode === 'off' && memcActive){ txt = 'Delay via GPU'; tip = 'Smoothing is off; the picture delay is rendered on the GPU.'; }
    if (memcMode === 'off' && window.PPNative && PPNative.videoActive && PPNative.videoActive() && subtitleLatencyMs > 0){ txt = 'Delay (native)'; tip = 'The native renderer holds the picture back to match Bluetooth audio.'; }
    memcStatusEl.textContent = txt;
    memcStatusEl.title = tip;
  }

  // True while frames are actually being interpolated (as opposed to only delayed).
  function memcSmoothing(){ return memcMode !== 'off' && !memcBypass && !perfLightActive(); }

  // The GL engine also carries the picture delay (positive latency) when smoothing is
  // off or skipped: it uploads frames straight from the video on the GPU, which is far
  // lighter than the 2D-canvas capture path, so heavy videos stop dropping frames.
  function memcWanted(){
    if (ppPodOn()) return false;   // PressPod shows the video itself, small: the frames made in between would be seen by nobody
    const glDelay = memcDelayGL && effLatencyMs() > 0 && !(losslessLatency && VIDEO_DELAY_CAN_USE_TRACK);
    return !memcFailed && (memcSmoothing() || glDelay || memcEnhOn())
      && 'requestVideoFrameCallback' in videoEl
      && videoWrap.style.display !== 'none'
      && currentIndex !== -1 && tracks[currentIndex] && tracks[currentIndex].kind === 'video';
  }

  function memcInitGL(){
    if (memcGL) return true;
    if (memcFailed) return false;
    const fail = (why) => { memcFailed = true; memcFailWhy = why; console.warn('[motion smoothing]', why); return false; };
    let gl = null;
    try {
      gl = memcCanvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false });
    } catch (e){ gl = null; }
    if (!gl) return fail('WebGL2 is not available on this phone.');

    const VS = '#version 300 es\n'
      + 'out vec2 vUv;\n'
      + 'void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));'
      + ' vUv = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }\n';
    const HEAD = '#version 300 es\nprecision highp float;\nprecision highp int;\nprecision highp sampler2D;\nin vec2 vUv;\nout vec4 oc;\n';

    const FS_COPY = 'uniform sampler2D uTex;\n'
      + 'void main(){ oc = vec4(texture(uTex, vUv).rgb, 1.0); }\n';

    const FS_LUMA = 'uniform sampler2D uTex; uniform vec2 uOff;\n'
      + 'float lum(vec2 uv){ return dot(texture(uTex, uv).rgb, vec3(0.299, 0.587, 0.114)); }\n'
      + 'void main(){\n'
      + '  float y = 0.25 * (lum(vUv + vec2(uOff.x, uOff.y)) + lum(vUv + vec2(-uOff.x, uOff.y))\n'
      + '                  + lum(vUv + vec2(uOff.x, -uOff.y)) + lum(vUv + vec2(-uOff.x, -uOff.y)));\n'
      + '  oc = vec4(y, y, y, 1.0);\n'
      + '}\n';

    // Motion vectors are in analysis pixels, stored companded in .rg (sqrt curve, +-128 px): fine steps for slow
    // motion, coarse only for very fast motion. Works at 8-bit (RGBA8) as well as half float. .b = trust 0..1;
    // it never shortens a vector.
    const MV = 'const float MVR = 128.0;\n'
      + 'vec2 mvDec(vec2 e){ vec2 s = e * 2.0 - 1.0; return s * abs(s) * MVR; }\n'
      + 'vec4 mvEnc(vec2 v, float conf){ vec2 s = clamp(v / MVR, -1.0, 1.0); return vec4(0.5 + 0.5 * sign(s) * sqrt(abs(s)), conf, 1.0); }\n';
    // Shared by the field passes (ME, REF, MED). Needs uCur, uPrev, uSize, uPrior, uHasPrior. uHasPrior: 0 = no
    // previous field, +1 = it points the same way as this one, -1 = the opposite way (negated when read).
    const MVL = MV
      + 'float lc(ivec2 p){ return texelFetch(uCur, clamp(p, ivec2(0), uSize - 1), 0).r; }\n'
      + 'float lp(ivec2 p){ return texelFetch(uPrev, clamp(p, ivec2(0), uSize - 1), 0).r; }\n'
      + 'vec2 priorAt(ivec2 p){\n'
      + '  ivec2 n = textureSize(uPrior, 0);\n'
      + '  ivec2 q = clamp((p * n) / uSize, ivec2(0), n - 1);\n'
      + '  return mvDec(texelFetch(uPrior, q, 0).rg) * uHasPrior;\n'
      + '}\n'
      + 'float sadW(ivec2 c, ivec2 d, int st){\n'
      + '  float s = 0.0;\n'
      + '  for (int j = -4; j < 4; j++){ for (int i = -4; i < 4; i++){\n'
      + '    ivec2 p = c + ivec2(i, j) * st;\n'
      + '    s += abs(lc(p) - lp(p + d));\n'
      + '  } }\n'
      + '  return s * (1.0 / 64.0);\n'
      + '}\n'
      // x = SAD with no motion, y = texture (mean 1-px luma gradient) of the block.
      + 'vec2 zeroAct(ivec2 c, int st){\n'
      + '  float s = 0.0, g = 0.0;\n'
      + '  for (int j = -4; j < 4; j++){ for (int i = -4; i < 4; i++){\n'
      + '    ivec2 p = c + ivec2(i, j) * st;\n'
      + '    float a = lc(p);\n'
      + '    s += abs(a - lp(p));\n'
      + '    g += abs(a - lc(p + ivec2(1, 0))) + abs(a - lc(p + ivec2(0, 1)));\n'
      + '  } }\n'
      + '  return vec2(s * (1.0 / 64.0), g * (1.0 / 128.0));\n'
      + '}\n'
      // How much better than "no motion" a moving vector must match: a share of the no-motion error, capped by the
      // texture. Busy areas that barely change keep zero motion; anything that really moves clears it easily.
      + 'float zbias(vec2 za){ return 0.3 * min(0.35 * za.x, 0.004 + 0.15 * za.y); }\n'
      // Trust: the match is good for this much texture, or (motion blur, changing shapes) it is clearly better
      // than no motion while still being a plausible match. A block with no real match (just uncovered) stays low.
      + 'float trust(float sb, vec2 za, bool moving){\n'
      + '  float r = sb / (0.006 + 0.5 * za.y);\n'
      + '  float m = 1.0 - smoothstep(1.2, 2.8, r);\n'
      + '  float g = moving ? smoothstep(0.05, 0.4, (za.x - sb) / (za.x + 0.002)) * (1.0 - smoothstep(2.5, 5.0, r)) : 0.0;\n'
      + '  return max(m, g);\n'
      + '}\n'
      + 'float lenPen(vec2 d){ return 0.0006 * min(length(d), 8.0); }\n';

    // Coarse field, one vector per 8px block, pointing from uCur into uPrev. Candidates: no motion, the previous
    // field (followed along its own track, plus 4 neighbors); where those do not already match well, a coarse
    // search on the quarter-size luma (mip 2, 32px window: an 11x11 grid 20px apart, then +-8/4px; reaches
    // +-112px); then +-4/2/1 px refinement around the best and a sub-pixel fit.
    const FS_ME = 'uniform sampler2D uCur; uniform sampler2D uPrev; uniform ivec2 uSize; uniform float uLambda;\n'
      + 'uniform sampler2D uPrior; uniform float uHasPrior;\n'
      + MVL
      + 'void tryV(ivec2 c, ivec2 d, float zb, inout ivec2 best, inout float bestCost, inout float bestSad){\n'
      + '  float s = sadW(c, d, 2);\n'
      + '  float cost = s + (d == ivec2(0) ? 0.0 : zb) + uLambda * min(length(vec2(d)), 8.0);\n'
      + '  if (cost < bestCost){ bestCost = cost; best = d; bestSad = s; }\n'
      + '}\n'
      // SAD of a 32px window on the quarter-size copy of the luma (mip 2), 8x8 taps.
      + 'float sad2(ivec2 c2, ivec2 d2){\n'
      + '  ivec2 n2 = uSize >> 2;\n'
      + '  float s = 0.0;\n'
      + '  for (int j = -4; j < 4; j++){ for (int i = -4; i < 4; i++){\n'
      + '    ivec2 p = c2 + ivec2(i, j);\n'
      + '    s += abs(texelFetch(uCur, clamp(p, ivec2(0), n2 - 1), 2).r - texelFetch(uPrev, clamp(p + d2, ivec2(0), n2 - 1), 2).r);\n'
      + '  } }\n'
      + '  return s * (1.0 / 64.0);\n'
      + '}\n'
      + 'void main(){\n'
      + '  ivec2 c = ivec2(gl_FragCoord.xy) * 8 + 4;\n'
      + '  vec2 za = zeroAct(c, 2);\n'
      + '  float zb = zbias(za);\n'
      + '  ivec2 best = ivec2(0); float bestCost = za.x; float bestSad = za.x;\n'
      + '  if (uHasPrior != 0.0){\n'
      + '    ivec2 v = ivec2(round(priorAt(c)));\n'
      + '    tryV(c, v, zb, best, bestCost, bestSad);\n'
      + '    if (uHasPrior > 0.0) tryV(c, ivec2(round(priorAt(c + v))), zb, best, bestCost, bestSad);\n'
      + '    tryV(c, ivec2(round(priorAt(c + ivec2(16, 0)))), zb, best, bestCost, bestSad);\n'
      + '    tryV(c, ivec2(round(priorAt(c - ivec2(16, 0)))), zb, best, bestCost, bestSad);\n'
      + '    tryV(c, ivec2(round(priorAt(c + ivec2(0, 16)))), zb, best, bestCost, bestSad);\n'
      + '    tryV(c, ivec2(round(priorAt(c - ivec2(0, 16)))), zb, best, bestCost, bestSad);\n'
      + '  }\n'
      // coarse to fine for every block (see NativeVideoView.kt, round 2)
      + '  int stp;\n'
      + '  {\n'
      + '    // coarse to fine, as SVP does: exhaustive search on the 1/8 picture, then +-1 on 1/4, 1/2 and full size\n'
      + '    ivec2 c3 = c >> 3; ivec2 n3 = max(uSize >> 3, ivec2(1));\n'
      + '    ivec2 b3 = ivec2(0); float s3b = 1e9;\n'
      + '    for (int dy = -8; dy <= 8; dy++) for (int dx = -8; dx <= 8; dx++){\n'
      + '      ivec2 d = ivec2(dx, dy); float s = 0.0;\n'
      + '      for (int j = -2; j < 2; j++) for (int i = -2; i < 2; i++){\n'
      + '        ivec2 p = c3 + ivec2(i, j);\n'
      + '        s += abs(texelFetch(uCur, clamp(p, ivec2(0), n3 - 1), 3).r - texelFetch(uPrev, clamp(p + d, ivec2(0), n3 - 1), 3).r);\n'
      + '      }\n'
      + '      s = s * (1.0 / 16.0) + 0.0005 * length(vec2(d));\n'
      + '      if (s < s3b){ s3b = s; b3 = d; }\n'
      + '    }\n'
      + '    ivec2 c2 = c >> 2; ivec2 b2 = b3 * 2; float s2b = sad2(c2, b2);\n'
      + '    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++){\n'
      + '      if (i == 0 && j == 0) continue;\n'
      + '      float s = sad2(c2, b3 * 2 + ivec2(i, j)); if (s < s2b){ s2b = s; b2 = b3 * 2 + ivec2(i, j); }\n'
      + '    }\n'
      + '    ivec2 c1 = c >> 1; ivec2 n1 = uSize >> 1; ivec2 b1 = b2 * 2; float s1b = 1e9;\n'
      + '    for (int jj = -1; jj <= 1; jj++) for (int ii = -1; ii <= 1; ii++){\n'
      + '      ivec2 d = b2 * 2 + ivec2(ii, jj); float s = 0.0;\n'
      + '      for (int j = -4; j < 4; j++) for (int i = -4; i < 4; i++){\n'
      + '        ivec2 p = c1 + ivec2(i, j);\n'
      + '        s += abs(texelFetch(uCur, clamp(p, ivec2(0), n1 - 1), 1).r - texelFetch(uPrev, clamp(p + d, ivec2(0), n1 - 1), 1).r);\n'
      + '      }\n'
      + '      if (s < s1b){ s1b = s; b1 = d; }\n'
      + '    }\n'
      + '    float bc0 = bestCost; ivec2 b0 = best; float bs0 = bestSad;\n'
      + '    tryV(c, b1 * 2, zb, best, bestCost, bestSad);\n'
      + '    if (best != b0 && bestCost > bc0 * 0.85 - 0.003){ best = b0; bestCost = bc0; bestSad = bs0; }\n'
      + '  }\n'
      + '  stp = 4;\n'
      + '  for (int l = 0; l < 3; l++){\n'
      + '    ivec2 ctr = best;\n'
      + '    for (int j = -1; j <= 1; j++){ for (int i = -1; i <= 1; i++){\n'
      + '      if (i == 0 && j == 0) continue;\n'
      + '      tryV(c, ctr + ivec2(i, j) * stp, zb, best, bestCost, bestSad);\n'
      + '    } }\n'
      + '    stp = stp / 2;\n'
      + '  }\n'
      + '  vec2 sub = vec2(0.0);\n'
      + '  bool moving = best != ivec2(0);\n'
      + '  if (moving){\n'
      + '    float xm = sadW(c, best + ivec2(-1, 0), 2); float xp = sadW(c, best + ivec2(1, 0), 2);\n'
      + '    float ym = sadW(c, best + ivec2(0, -1), 2); float yp = sadW(c, best + ivec2(0, 1), 2);\n'
      + '    float dx = xm - 2.0 * bestSad + xp; float dy = ym - 2.0 * bestSad + yp;\n'
      + '    if (dx > 1e-5) sub.x = clamp(0.5 * (xm - xp) / dx, -0.5, 0.5);\n'
      + '    if (dy > 1e-5) sub.y = clamp(0.5 * (ym - yp) / dy, -0.5, 0.5);\n'
      + '  }\n'
      // flat blocks say little about motion: weak say when MED weighs neighbors
      + '  float cf = trust(bestSad, za, moving) * (0.25 + 0.75 * smoothstep(0.004, 0.03, za.y));\n'
      + '  oc = mvEnc(vec2(best) + sub, cf);\n'
      + '}\n';

    // Vector clean-up (replaces a plain 3x3 vote). Each block re-tests its 3x3 neighbors' vectors, no motion and
    // the previous field's vector on ITS OWN pixels, and keeps the cheapest: match error + no-motion bias + a
    // pull toward trusted neighbors and the previous track. A small fast object keeps its vector because only that
    // vector matches its pixels; noisy vectors in busy still areas lose to no motion; flat blocks (no evidence either
    // way) follow their neighbors instead of defaulting to no motion. Then a steady track is eased
    // toward the previous field (less sub-pixel jitter). Block size = uSize / uGrid (8 Advanced, 4 Ultra).
    // Output .b = trust for drawing.
    const FS_MED = 'uniform sampler2D uRaw; uniform ivec2 uGrid;\n'
      + 'uniform sampler2D uCur; uniform sampler2D uPrev; uniform ivec2 uSize; uniform sampler2D uPrior; uniform float uHasPrior;\n'
      + MVL
      + 'void main(){\n'
      + '  ivec2 g = ivec2(gl_FragCoord.xy);\n'
      + '  int bs = uSize.x / uGrid.x; int st = max(bs / 4, 1);\n'
      + '  ivec2 c = g * bs + bs / 2;\n'
      + '  vec2 v[9]; float w[9];\n'
      + '  for (int j = 0; j < 3; j++){ for (int i = 0; i < 3; i++){\n'
      + '    vec4 t = texelFetch(uRaw, clamp(g + ivec2(i - 1, j - 1), ivec2(0), uGrid - 1), 0);\n'
      + '    v[j * 3 + i] = mvDec(t.rg); w[j * 3 + i] = 0.1 + t.b;\n'
      + '  } }\n'
      + '  vec2 za = zeroAct(c, st);\n'
      + '  float zb = zbias(za);\n'
      + '  float lam = 0.003 + 0.2 * za.y;\n'
      + '  float tex = smoothstep(0.004, 0.03, za.y);\n'
      + '  bool hp = uHasPrior != 0.0;\n'
      + '  vec2 pv = hp ? priorAt(uHasPrior > 0.0 ? c + ivec2(round(v[4])) : c) : vec2(0.0);\n'
      + '  vec2 bestV = vec2(0.0); float bestCost = 1e9; float bestSad = za.x;\n'
      + '  for (int k = 0; k < 11; k++){\n'
      + '    if (k == 10 && !hp) continue;\n'
      + '    vec2 cand = k < 9 ? v[k] : (k == 9 ? vec2(0.0) : pv);\n'
      + '    ivec2 d = ivec2(round(cand));\n'
      + '    bool z = d == ivec2(0);\n'
      + '    float s = z ? za.x : sadW(c, d, st);\n'
      + '    float sm = 0.0, ws = 0.0;\n'
      + '    for (int n = 0; n < 9; n++){ if (n == 4) continue; sm += w[n] * min(length(cand - v[n]), 6.0); ws += w[n]; }\n'
      + '    float tp = hp ? 0.25 * min(length(cand - pv), 6.0) : 0.0;\n'
      + '    float cost = s + (z ? 0.0 : zb) + lam * (0.5 * sm / ws + tp) + tex * (lenPen(cand) + (k == 4 ? 0.0 : 0.0005));\n'
      + '    if (cost < bestCost){ bestCost = cost; bestV = cand; bestSad = s; }\n'
      + '  }\n'
      + '  if (hp && length(bestV - pv) < 1.0) bestV = mix(bestV, pv, 0.3);\n'
      + '  oc = mvEnc(bestV, trust(bestSad, za, length(bestV) >= 0.5));\n'
      + '}\n';

    // Compares two frames on an 8x8 grid of cells (16x16 samples each). R = mean diff (x32),
    // G = count of clearly-changed samples, B = coarse mean diff (x2, for hard-cut detection).
    // Fast-object candidates, once per field: for each block, the fastest trusted vector (over 3 px) whose path
    // between the two frames passes this block. Searched every 8 px out to +-128 px. The draw pass tries it as a
    // second track, so a small fast object is found at any point between the frames (following the field from the
    // pixel alone lands on background once the object has moved more than its own size).
    const FS_DIL = 'uniform sampler2D uMv; uniform ivec2 uGrid; uniform ivec2 uSize;\n'
      + MV
      + 'void main(){\n'
      + '  ivec2 g = ivec2(gl_FragCoord.xy);\n'
      + '  int bs = uSize.x / uGrid.x; int st = max(8 / bs, 1);\n'
      + '  vec2 p = (vec2(g) + 0.5) * float(bs);\n'
      + '  float reach = 0.75 * float(bs * st) + float(bs);\n'
      + '  vec2 best = vec2(0.0); float bm = 3.0; float btr = 0.0;\n'
      + '  for (int j = -16; j <= 16; j++){ for (int i = -16; i <= 16; i++){\n'
      + '    ivec2 q = g + ivec2(i, j) * st;\n'
      + '    if (q.x < 0 || q.y < 0 || q.x >= uGrid.x || q.y >= uGrid.y) continue;\n'
      + '    vec4 t = texelFetch(uMv, q, 0);\n'
      + '    vec2 v = mvDec(t.rg); float L = length(v);\n'
      + '    if (L <= bm || t.b < 0.7) continue;\n'
      + '    vec2 o = p - (vec2(q) + 0.5) * float(bs);\n'
      + '    float h = clamp(dot(o, v) / (L * L), 0.0, 1.0);\n'
      + '    if (length(o - v * h) > reach) continue;\n'
      // a lone vector (or a small group) is more likely a stray match than an object: need 3 neighbors moving the same way
      + '    float tl = 0.2 * L + 1.0; int sup = 0;\n'
      + '    for (int n = 0; n < 9; n++){\n'
      + '      if (n == 4) continue;\n'
      + '      ivec2 o2 = ivec2(n % 3 - 1, n / 3 - 1);\n'
      + '      if (length(mvDec(texelFetch(uMv, clamp(q + o2, ivec2(0), uGrid - 1), 0).rg) - v) < tl) sup++;\n'
      + '    }\n'
      + '    if (sup < 3) continue;\n'
      + '    bm = L; best = v; btr = t.b;\n'
      + '  } }\n'
      + '  oc = mvEnc(best, btr);\n'
      + '}\n';

    const FS_DUP = 'uniform sampler2D uA; uniform sampler2D uB;\n'
      + 'void main(){\n'
      + '  vec2 cell = floor(gl_FragCoord.xy);\n'
      + '  float s = 0.0; float n = 0.0;\n'
      + '  for (int j = 0; j < 16; j++){\n'
      + '    for (int i = 0; i < 16; i++){\n'
      + '      vec2 uv = (cell + (vec2(float(i), float(j)) + 0.5) * (1.0 / 16.0)) * 0.125;\n'
      + '      vec3 d = abs(texture(uA, uv).rgb - texture(uB, uv).rgb);\n'
      + '      float m = max(d.r, max(d.g, d.b));\n'
      + '      s += m; if (m > 0.05) n += 1.0;\n'
      + '    }\n'
      + '  }\n'
      + '  s *= (1.0 / 256.0);\n'
      + '  oc = vec4(clamp(s * 32.0, 0.0, 1.0), min(n, 15.0) / 15.0, clamp(s * 2.0, 0.0, 1.0), 1.0);\n'
      + '}\n';

    // Catmull-Rom bicubic (9 taps) - a sharper resampler used when upscaling.
    const SAMP = 'uniform float uUp;\n'
      + 'vec3 samp(sampler2D t, vec2 uv){\n'
      + '  if (uUp < 0.5) return texture(t, uv).rgb;\n'
      + '  vec2 sz = vec2(textureSize(t, 0));\n'
      + '  vec2 pos = uv * sz;\n'
      + '  vec2 c = floor(pos - 0.5) + 0.5;\n'
      + '  vec2 f = pos - c;\n'
      + '  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));\n'
      + '  vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);\n'
      + '  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));\n'
      + '  vec2 w3 = f * f * (-0.5 + 0.5 * f);\n'
      + '  vec2 w12 = w1 + w2;\n'
      + '  vec2 p0 = (c - 1.0) / sz, p3 = (c + 2.0) / sz, p12 = (c + w2 / w12) / sz;\n'
      + '  vec3 r = texture(t, vec2(p0.x, p0.y)).rgb * (w0.x * w0.y)\n'
      + '         + texture(t, vec2(p12.x, p0.y)).rgb * (w12.x * w0.y)\n'
      + '         + texture(t, vec2(p3.x, p0.y)).rgb * (w3.x * w0.y)\n'
      + '         + texture(t, vec2(p0.x, p12.y)).rgb * (w0.x * w12.y)\n'
      + '         + texture(t, vec2(p12.x, p12.y)).rgb * (w12.x * w12.y)\n'
      + '         + texture(t, vec2(p3.x, p12.y)).rgb * (w3.x * w12.y)\n'
      + '         + texture(t, vec2(p0.x, p3.y)).rgb * (w0.x * w3.y)\n'
      + '         + texture(t, vec2(p12.x, p3.y)).rgb * (w12.x * w3.y)\n'
      + '         + texture(t, vec2(p3.x, p3.y)).rgb * (w3.x * w3.y);\n'
      + '  return clamp(r, 0.0, 1.0);\n'
      + '}\n';

    // Picture enhance (see memcEnhPasses). Kept identical to NativeVideoView.kt.
    // PRE, at the processing size: compression clean-up (8x8 block edges + an edge-keeping smooth for ringing),
    // banding smoothing (averages flat areas, then a 1-step grain so the bands stay gone) and anime lines
    // (darker line art).
    const FS_ENH_PRE = 'uniform sampler2D uTex; uniform vec2 uSize; uniform float uDeblock; uniform float uDeband; uniform float uAnime; uniform float uBlock; uniform float uRad; uniform float uSeed; uniform float uFlipY;\n'
      + 'float lum(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }\n'
      + 'vec3 tx(vec2 p){ return texture(uTex, p / uSize).rgb; }\n'
      + 'float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }\n'
      + 'vec3 deblockAxis(vec3 c, vec2 p, float fq, vec2 ax){\n'
      + '  float dl = fq, dr = uBlock - fq;\n'
      + '  float k = floor(min(dl, dr));\n'
      + '  if (k > 1.0) return c;\n'
      + '  vec2 s = dl < dr ? -ax : ax;\n'
      + '  vec3 A = tx(p + s * k), B = tx(p + s * (k + 1.0));\n'
      + '  vec3 A2 = tx(p + s * (k - 1.0)), B2 = tx(p + s * (k + 2.0));\n'
      + '  float step0 = abs(lum(B) - lum(A));\n'
      + '  if (step0 > 0.09 || abs(lum(A2) - lum(A)) > 0.03 || abs(lum(B2) - lum(B)) > 0.03) return c;\n'
      + '  return c + (B - A) * (k < 0.5 ? 0.375 : 0.125);\n'
      + '}\n'
      + 'void main(){\n'
      + '  vec2 p = vUv * uSize;\n'
      + '  vec3 c = tx(p);\n'
      + '  if (uDeblock > 0.5){\n'
      + '    if (uBlock >= 4.0){\n'
      + '      float ty = uFlipY > 0.5 ? uSize.y - p.y : p.y;\n'
      + '      c = deblockAxis(c, p, mod(p.x, uBlock), vec2(1.0, 0.0));\n'
      + '      c = deblockAxis(c, p, mod(ty, uBlock), vec2(0.0, uFlipY > 0.5 ? -1.0 : 1.0));\n'
      + '    }\n'
      + '    vec3 acc = vec3(0.0); float ws = 0.0; float l0 = lum(c);\n'
      + '    for (int j = -1; j <= 1; j++){ for (int i = -1; i <= 1; i++){\n'
      + '      vec3 s = (i == 0 && j == 0) ? c : tx(p + vec2(float(i), float(j)));\n'
      + '      float d = lum(s) - l0;\n'
      + '      float w = exp(-d * d * 900.0) * ((i == 0 || j == 0) ? 1.0 : 0.6);\n'
      + '      acc += s * w; ws += w;\n'
      + '    } }\n'
      + '    c = mix(c, acc / ws, 0.5);\n'
      + '  }\n'
      + '  if (uDeband > 0.5){\n'
      + '    vec3 a = c;\n'
      + '    for (int it = 1; it <= 2; it++){\n'
      + '      float fi = float(it);\n'
      + '      float r = uRad * fi * (0.5 + hash(p + fi * 17.0));\n'
      + '      float an = hash(p * 1.7 + fi * 31.0) * 6.2831853;\n'
      + '      vec2 o = vec2(cos(an), sin(an)) * r;\n'
      + '      vec3 s1 = tx(p + o), s2 = tx(p - o), s3 = tx(p + vec2(-o.y, o.x)), s4 = tx(p + vec2(o.y, -o.x));\n'
      + '      vec3 av = (s1 + s2 + s3 + s4) * 0.25;\n'
      + '      vec3 df = max(max(abs(s1 - a), abs(s2 - a)), max(abs(s3 - a), abs(s4 - a)));\n'
      + '      a = mix(av, a, step(vec3(0.011 / fi), df));\n'
      + '    }\n'
      + '    c = a + (hash(p + uSeed) - hash(p.yx + uSeed + 7.0)) * (1.0 / 255.0);\n'
      + '  }\n'
      + '  if (uAnime > 0.5){\n'
      + '    float t00 = lum(tx(p + vec2(-1.0, -1.0))), t10 = lum(tx(p + vec2(0.0, -1.0))), t20 = lum(tx(p + vec2(1.0, -1.0)));\n'
      + '    float t01 = lum(tx(p + vec2(-1.0, 0.0))), t11 = lum(tx(p)), t21 = lum(tx(p + vec2(1.0, 0.0)));\n'
      + '    float t02 = lum(tx(p + vec2(-1.0, 1.0))), t12 = lum(tx(p + vec2(0.0, 1.0))), t22 = lum(tx(p + vec2(1.0, 1.0)));\n'
      + '    vec2 g = vec2(t20 + 2.0 * t21 + t22 - t00 - 2.0 * t01 - t02, t02 + 2.0 * t12 + t22 - t00 - 2.0 * t10 - t20);\n'
      + '    float m = length(g);\n'
      + '    float e = smoothstep(0.1, 0.45, m);\n'
      + '    float mean = (t00 + t10 + t20 + t01 + t11 + t21 + t02 + t12 + t22) * (1.0 / 9.0);\n'
      + '    c -= vec3(max(0.0, mean - t11) * 1.2 * e);\n'
      + '  }\n'
      + '  oc = vec4(clamp(c, 0.0, 1.0), 1.0);\n'
      + '}\n';

    const FS_ENH_UP = 'uniform sampler2D uTex; uniform vec2 uSrc;\n'
      + 'void main(){\n'
      + '  vec2 pos = vUv * uSrc - 0.5;\n'
      + '  vec2 fp = floor(pos); vec2 f = pos - fp;\n'
      + '  ivec2 ip = ivec2(fp); ivec2 mx = ivec2(uSrc) - 1;\n'
      + '  vec3 c[16]; float l[16];\n'
      + '  for (int j = 0; j < 4; j++){ for (int i = 0; i < 4; i++){\n'
      + '    vec3 s = texelFetch(uTex, clamp(ip + ivec2(i - 1, j - 1), ivec2(0), mx), 0).rgb;\n'
      + '    c[j * 4 + i] = s; l[j * 4 + i] = dot(s, vec3(0.299, 0.587, 0.114));\n'
      + '  } }\n'
      + '  float sxx = 0.0, syy = 0.0, sxy = 0.0;\n'
      + '  for (int j = 1; j <= 2; j++){ for (int i = 1; i <= 2; i++){\n'
      + '    float w = (i == 1 ? 1.0 - f.x : f.x) * (j == 1 ? 1.0 - f.y : f.y);\n'
      + '    float gx = l[j * 4 + i + 1] - l[j * 4 + i - 1];\n'
      + '    float gy = l[(j + 1) * 4 + i] - l[(j - 1) * 4 + i];\n'
      + '    sxx += w * gx * gx; syy += w * gy * gy; sxy += w * gx * gy;\n'
      + '  } }\n'
      + '  float tr = sxx + syy;\n'
      + '  float dd = sqrt((sxx - syy) * (sxx - syy) + 4.0 * sxy * sxy);\n'
      + '  float l1 = 0.5 * (tr + dd), l2 = 0.5 * (tr - dd);\n'
      + '  vec2 v = vec2(l1 - syy, sxy);\n'
      + '  float vl = length(v);\n'
      + '  vec2 dir = vl > 1e-8 ? v / vl : vec2(1.0, 0.0);\n'
      + '  float len = tr > 1e-7 ? (l1 - l2) / (l1 + l2) : 0.0;\n'
      + '  len *= smoothstep(0.0002, 0.003, tr);\n'
      + '  float stretch = 1.0 / max(abs(dir.x), abs(dir.y));\n'
      + '  vec2 len2 = vec2(1.0 + (stretch - 1.0) * len, 1.0 - 0.5 * len);\n'
      + '  float lob = 0.5 + ((0.25 - 0.04) - 0.5) * len;\n'
      + '  float clp = 1.0 / lob;\n'
      + '  vec3 acc = vec3(0.0); float ws = 0.0;\n'
      + '  for (int j = 0; j < 4; j++){ for (int i = 0; i < 4; i++){\n'
      + '    vec2 d = vec2(float(i - 1), float(j - 1)) - f;\n'
      + '    vec2 r = vec2(dot(d, dir), dot(d, vec2(-dir.y, dir.x))) * len2;\n'
      + '    float x2 = min(dot(r, r), clp);\n'
      + '    float wB = 0.4 * x2 - 1.0; float wA = lob * x2 - 1.0;\n'
      + '    float w = (1.5625 * wB * wB - 0.5625) * (wA * wA);\n'
      + '    acc += c[j * 4 + i] * w; ws += w;\n'
      + '  } }\n'
      + '  vec3 o = acc / ws;\n'
      + '  vec3 mn = min(min(c[5], c[6]), min(c[9], c[10]));\n'
      + '  vec3 mxv = max(max(c[5], c[6]), max(c[9], c[10]));\n'
      + '  oc = vec4(clamp(o, mn, mxv), 1.0);\n'
      + '}\n';

    const FS_ENH_FIN = 'uniform sampler2D uTex; uniform sampler2D uBefore; uniform float uCon; uniform float uSplit;\n'
      + 'void main(){\n'
      + '  ivec2 q = ivec2(gl_FragCoord.xy); ivec2 mx = textureSize(uTex, 0) - 1;\n'
      + '  vec3 e = texelFetch(uTex, clamp(q, ivec2(0), mx), 0).rgb;\n'
      + '  vec3 o = e;\n'
      + '  if (uCon > 0.0){\n'
      + '    vec3 b = texelFetch(uTex, clamp(q + ivec2(0, -1), ivec2(0), mx), 0).rgb;\n'
      + '    vec3 d = texelFetch(uTex, clamp(q + ivec2(-1, 0), ivec2(0), mx), 0).rgb;\n'
      + '    vec3 f = texelFetch(uTex, clamp(q + ivec2(1, 0), ivec2(0), mx), 0).rgb;\n'
      + '    vec3 h = texelFetch(uTex, clamp(q + ivec2(0, 1), ivec2(0), mx), 0).rgb;\n'
      + '    vec3 mn4 = min(min(b, d), min(f, h)); vec3 mx4 = max(max(b, d), max(f, h));\n'
      + '    vec3 hitMin = min(mn4, e) / (4.0 * mx4 + 1e-4);\n'
      + '    vec3 hitMax = (1.0 - max(mx4, e)) / (4.0 * min(mn4, e) - 4.0 - 1e-4);\n'
      + '    vec3 lr = max(-hitMin, hitMax);\n'
      + '    float lobe = max(-0.1875, min(max(lr.r, max(lr.g, lr.b)), 0.0)) * uCon;\n'
      + '    vec3 W = vec3(0.299, 0.587, 0.114);\n'
      + '    float bL = dot(b, W), dL = dot(d, W), eL = dot(e, W), fL = dot(f, W), hL = dot(h, W);\n'
      + '    float nz = 0.25 * (bL + dL + fL + hL) - eL;\n'
      + '    float rng = max(max(max(bL, dL), max(eL, fL)), hL) - min(min(min(bL, dL), min(eL, fL)), hL);\n'
      + '    nz = clamp(abs(nz) / max(rng, 1e-4), 0.0, 1.0);\n'
      + '    lobe *= 1.0 - 0.5 * nz;\n'
      + '    o = (lobe * (b + d + f + h) + e) / (4.0 * lobe + 1.0);\n'
      + '  }\n'
      + '  if (uSplit >= 0.0){\n'
      + '    vec2 uv = (vec2(q) + 0.5) / vec2(mx + 1);\n'
      + '    if (uv.x < uSplit) o = texture(uBefore, uv).rgb;\n'
      + '  }\n'
      + '  oc = vec4(clamp(o, 0.0, 1.0), 1.0);\n'
      + '}\n';

    // Ultra: refine the 8px vectors to 4px blocks (8x8 window). Candidates: no motion, the parent's and its
    // neighbors' vectors, the previous field's vector (followed along its track), then a local +-1 search and a
    // parabolic sub-pixel fit. Same no-motion bias and trust as FS_ME.
    const FS_REF = 'uniform sampler2D uCur; uniform sampler2D uPrev; uniform sampler2D uRaw; uniform sampler2D uPrior; uniform float uHasPrior; uniform ivec2 uSize; uniform ivec2 uGrid;\n'
      + MVL
      + 'void tryV(ivec2 c, ivec2 d, float zb, float extra, inout ivec2 best, inout float bestCost, inout float bestSad){\n'
      + '  float s = sadW(c, d, 1);\n'
      + '  float cost = s + (d == ivec2(0) ? 0.0 : zb) + lenPen(vec2(d)) + extra;\n'
      + '  if (cost < bestCost){ bestCost = cost; best = d; bestSad = s; }\n'
      + '}\n'
      + 'void main(){\n'
      + '  ivec2 f = ivec2(gl_FragCoord.xy);\n'
      + '  ivec2 c = f * 4 + 2;\n'
      + '  ivec2 par = f / 2;\n'
      + '  vec2 za = zeroAct(c, 1);\n'
      + '  float zb = zbias(za);\n'
      + '  ivec2 best = ivec2(0); float bestCost = za.x; float bestSad = za.x;\n'
      + '  for (int j = -1; j <= 1; j++){ for (int i = -1; i <= 1; i++){\n'
      + '    vec4 t = texelFetch(uRaw, clamp(par + ivec2(i, j), ivec2(0), uGrid - 1), 0);\n'
      + '    tryV(c, ivec2(round(mvDec(t.rg))), zb, (i != 0 || j != 0) ? 0.002 : 0.0, best, bestCost, bestSad);\n'
      + '  } }\n'
      + '  if (uHasPrior != 0.0){\n'
      + '    ivec2 v = ivec2(round(priorAt(c)));\n'
      + '    tryV(c, v, zb, 0.0, best, bestCost, bestSad);\n'
      + '    if (uHasPrior > 0.0) tryV(c, ivec2(round(priorAt(c + v))), zb, 0.0, best, bestCost, bestSad);\n'
      + '  }\n'
      + '  for (int l = 0; l < 2; l++){\n'
      + '    ivec2 ctr = best;\n'
      + '    for (int j = -1; j <= 1; j++){ for (int i = -1; i <= 1; i++){\n'
      + '      if (i == 0 && j == 0) continue;\n'
      + '      tryV(c, ctr + ivec2(i, j), zb, 0.0, best, bestCost, bestSad);\n'
      + '    } }\n'
      + '  }\n'
      + '  vec2 sub = vec2(0.0);\n'
      + '  bool moving = best != ivec2(0);\n'
      + '  if (moving){\n'
      + '    float xm = sadW(c, best + ivec2(-1, 0), 1); float xp = sadW(c, best + ivec2(1, 0), 1);\n'
      + '    float ym = sadW(c, best + ivec2(0, -1), 1); float yp = sadW(c, best + ivec2(0, 1), 1);\n'
      + '    float dx = xm - 2.0 * bestSad + xp; float dy = ym - 2.0 * bestSad + yp;\n'
      + '    if (dx > 1e-5) sub.x = clamp(0.5 * (xm - xp) / dx, -0.5, 0.5);\n'
      + '    if (dy > 1e-5) sub.y = clamp(0.5 * (ym - yp) / dy, -0.5, 0.5);\n'
      + '  }\n'
      + '  float cf = trust(bestSad, za, moving) * (0.25 + 0.75 * smoothstep(0.004, 0.03, za.y));\n'
      + '  oc = mvEnc(vec2(best) + sub, cf);\n'
      + '}\n';

    const FS_BLEND = SAMP + 'uniform sampler2D uF0; uniform sampler2D uF1; uniform float uA;\n'
      + 'void main(){ oc = vec4(mix(samp(uF0, vUv), samp(uF1, vUv), uA), 1.0); }\n';

    // Draw-side helpers. track(): the vector of the motion passing this pixel at time uA. Follows the field from
    // the pixel (back = how far to step back along it: 1-uA for a field on the later frame, uA for one on the
    // earlier frame), then tries the fast-object candidate (FS_DIL) and takes it where the field confirms it: the
    // point it lands on in that frame moves the same way. A faster confirmed track wins (it passes in front).
    // near(): 1 when two vectors agree (tolerance grows with speed), 0 when they clearly differ.
    const MVT = MV
      + 'vec2 dec(sampler2D t, vec2 uv){ return mvDec(texture(t, clamp(uv, 0.0, 1.0)).rg); }\n'
      + 'float near(vec2 a, vec2 b, float tol){ float t = tol * (1.0 + 0.05 * length(a)); return 1.0 - smoothstep(t, 3.0 * t, length(a - b)); }\n'
      // Safety: 1 where the warped pair agrees at least about as well as the plain frames do, easing to 0 where it
      // agrees clearly worse (a wrong vector). A soft ramp, so no hard per-pixel switching.
      + 'float safeW(float em, float es){ return 1.0 - smoothstep(0.02, 0.08, em - es); }\n'
      // Fallback picture: the two real frames, weighted to the nearer one in time (no snap), and away from a frame
      // where a fast object covers this point (h0, h1: object present in frame 0 / frame 1).
      + 'vec3 fallback(vec3 s0, vec3 s1, float a, float h0, float h1){\n'
      + '  float t = a * a * (3.0 - 2.0 * a);\n'
      + '  float w0 = (1.0 - t) * (1.0 - h0) + 1e-3, w1 = t * (1.0 - h1) + 1e-3;\n'
      + '  return (w0 * s0 + w1 * s1) / (w0 + w1);\n'
      + '}\n'
      + 'vec2 track(sampler2D mv, sampler2D dil, vec2 uv, vec2 inv, float back, int iters){\n'
      + '  vec2 d = dec(mv, uv);\n'
      + '  for (int i = 0; i < iters; i++) d = dec(mv, uv - d * inv * back);\n'
      + '  vec2 c = dec(dil, uv); float L = length(c);\n'
      + '  if (L > length(d) + 2.0){\n'
      + '    vec2 c1 = dec(mv, uv - c * inv * back);\n'
      + '    d = mix(d, c1, 1.0 - smoothstep(0.2 * L + 1.0, 0.4 * L + 2.0, length(c1 - c)));\n'
      + '  }\n'
      + '  return d;\n'
      + '}\n';

    // Advanced: warp both frames along the full vector (trust never shortens it). Near a fast object the
    // background takes its color only from the frame where the object does not cover it. Where the field is not
    // trusted (its block did not match), ease toward a soft cross-fade weighted to the nearer frame. Trust is read
    // from the bilinear field, so the change is spatially smooth: no per-pixel switching. uFall carries Strength.
    const FS_MC = SAMP + MVT + 'uniform sampler2D uF0; uniform sampler2D uF1; uniform sampler2D uMv; uniform sampler2D uMvD;\n'
      + 'uniform float uA; uniform vec2 uInvAna; uniform vec2 uFall;\n'
      + 'void main(){\n'
      + '  vec2 inv = uInvAna; float a = uA, wa = 1.0 - uA;\n'
      + '  float k = clamp((uFall.x - 0.06) / 0.24, 0.0, 1.0);\n'
      + '  vec2 d = track(uMv, uMv, vUv, inv, wa, 2);\n'
      + '  vec2 c = dec(uMvD, vUv); float L = length(c);\n'
      + '  float wfg = 0.0, h0 = 0.0, h1 = 0.0; vec2 cf = c;\n'
      + '  if (L > length(d) + 2.0){\n'
      + '    cf = dec(uMv, vUv - c * inv * wa);\n'
      + '    wfg = near(c, cf, 0.2 * L / (1.0 + 0.05 * L) + 1.0);\n'
      + '    h0 = near(c, dec(uMv, vUv + d * inv * a - c * inv), 1.0);\n'
      + '    h1 = near(c, dec(uMv, vUv - d * inv * wa), 1.0);\n'
      + '  }\n'
      + '  vec2 p1 = clamp(vUv - d * inv * wa, 0.0, 1.0);\n'
      + '  float w0 = wa * (1.0 - h0) + 1e-3, w1 = a * (1.0 - h1) + 1e-3;\n'
      + '  vec3 b0 = samp(uF0, vUv + d * inv * a), b1 = samp(uF1, p1);\n'
      + '  vec3 bg = (w0 * b0 + w1 * b1) / (w0 + w1);\n'
      + '  vec3 g0 = samp(uF0, vUv + cf * inv * a), g1 = samp(uF1, vUv - cf * inv * wa);\n'
      + '  vec3 moved = mix(bg, mix(g0, g1, a), wfg);\n'
      + '  float tr = mix(texture(uMv, p1).b, 1.0, wfg);\n'
      + '  vec3 s0 = samp(uF0, vUv), s1 = samp(uF1, vUv);\n'
      + '  vec3 fb = fallback(s0, s1, a, h0, h1);\n'
      + '  vec3 db = abs(b0 - b1), dg = abs(g0 - g1), ds = abs(s0 - s1);\n'
      + '  float em = mix(max(db.r, max(db.g, db.b)) * (1.0 - max(h0, h1)), max(dg.r, max(dg.g, dg.b)), wfg);\n'
      + '  float ok = smoothstep(mix(0.12, 0.0, k), mix(0.45, 0.25, k), tr) * safeW(em, max(ds.r, max(ds.g, ds.b)));\n'
      + '  oc = vec4(mix(fb, moved, ok), 1.0);\n'
      + '}\n';

    // Ultra: uses BOTH the forward field (at the later frame) and the backward field (at the earlier frame), each
    // giving a track through this pixel. A track holds if its vector matches the field where it starts. The
    // forward/backward check then says whether the track's point is also visible in the other frame: if not (covered
    // or uncovered area) it takes its color from its own frame alone, still moving along its vector. The tracks are
    // weighed softly (holds, visibility, trust, how well their ends match; a one-frame track counts as a small fixed
    // mismatch, so a track that matches in both frames wins over it). Where NEITHER track holds, where the field is not
    // trusted, or where the warped pair agrees clearly worse than the plain frames, it eases toward fallback(): the
    // real frames weighted to the nearer one, and away from the frame where a fast object covers the point. The
    // tolerances grow with uFall (Strength).
    // The tracks follow the fields alone, not the fast-object candidates (FS_DIL): on 4px blocks a flat or wavy area
    // often matches a far-off look-alike, the candidate pass took that as a fast object, and the track then pasted
    // whole blocks from the wrong place (the "glitchy" Ultra artifacts). Tested on synthetic clips with exact
    // in-between frames: the worst blocks got 20-50% better and Ultra now beats Advanced on every clip.
    const FS_MC2 = SAMP + MVT + 'uniform sampler2D uF0; uniform sampler2D uF1; uniform sampler2D uMvF; uniform sampler2D uMvB;\n'
      + 'uniform sampler2D uMvDF; uniform sampler2D uMvDB; uniform float uA; uniform vec2 uInvAna; uniform vec2 uFall;\n'
      + 'float mx(vec3 v){ return max(v.r, max(v.g, v.b)); }\n'
      + 'void main(){\n'
      + '  vec2 inv = uInvAna; float a = uA, wa = 1.0 - uA;\n'
      + '  float k = clamp((uFall.x - 0.06) / 0.24, 0.0, 1.0);\n'
      + '  float tol = mix(0.6, 1.4, k);\n'
      + '  vec2 d = track(uMvF, uMvF, vUv, inv, wa, 3), e = track(uMvB, uMvB, vUv, inv, a, 3);\n'
      + '  vec2 p1 = clamp(vUv - d * inv * wa, 0.0, 1.0);\n'
      + '  vec2 q0 = clamp(vUv - e * inv * a, 0.0, 1.0);\n'
      + '  vec4 tF = texture(uMvF, p1), tB = texture(uMvB, q0);\n'
      + '  float sF = near(d, mvDec(tF.rg), tol), sB = near(e, mvDec(tB.rg), tol);\n'
      + '  float cF = near(d, -dec(uMvB, p1 + d * inv), tol);\n'
      + '  float cB = near(e, -dec(uMvF, q0 + e * inv), tol);\n'
      + '  vec3 fa0 = samp(uF0, vUv + d * inv * a), fa1 = samp(uF1, p1);\n'
      + '  vec3 ba0 = samp(uF0, q0), ba1 = samp(uF1, vUv + e * inv * wa);\n'
      + '  float vF = wa * cF + a, vB = wa + a * cB;\n'
      + '  vec3 colF = (wa * cF * fa0 + a * fa1) / max(vF, 1e-4);\n'
      + '  vec3 colB = (wa * ba0 + a * cB * ba1) / max(vB, 1e-4);\n'
      + '  float ef = mx(abs(fa0 - fa1)) * cF + 0.03 * (1.0 - cF), eb = mx(abs(ba0 - ba1)) * cB + 0.03 * (1.0 - cB);\n'
      + '  float sig = mix(0.06, 0.14, k), em = min(ef, eb);\n'
      + '  float wF = sF * vF * (0.3 + 0.7 * tF.b) * exp(-(ef - em) / sig);\n'
      + '  float wB = sB * vB * (0.3 + 0.7 * tB.b) * exp(-(eb - em) / sig);\n'
      + '  vec2 c = dec(uMvDF, vUv); float h0 = 0.0, h1 = 0.0;\n'
      + '  if (length(c) > 2.0){ h0 = near(c, dec(uMvF, vUv - c * inv), 1.0); h1 = near(c, dec(uMvF, vUv), 1.0); }\n'
      + '  vec3 fb = fallback(samp(uF0, vUv), samp(uF1, vUv), a, h0, h1);\n'
      + '  vec3 moved = (wF * colF + wB * colB + 1e-6 * fb) / (wF + wB + 1e-6);\n'
      + '  vec3 s0 = samp(uF0, vUv), s1 = samp(uF1, vUv);\n'
      + '  float emT = (wF * mx(abs(fa0 - fa1)) * (0.5 + 0.5 * cF) + wB * mx(abs(ba0 - ba1)) * (0.5 + 0.5 * cB)) / (wF + wB + 1e-6);\n'
      + '  float okT = smoothstep(mix(0.12, 0.0, k), mix(0.45, 0.25, k), (wF * tF.b + wB * tB.b) / (wF + wB + 1e-6));\n'
      + '  oc = vec4(mix(fb, moved, max(sF, sB) * okT * safeW(emT, mx(abs(s0 - s1)))), 1.0);\n'
      + '}\n';

    // Per-pixel motion (Advanced and Ultra, when half-float targets work). The block fields give each block one vector, and
    // warping along a smoothed block field is what left halos round moving edges, bent static text over a moving scene
    // and dragged fragments behind fast objects. So each in-between picture now chooses its motion per pixel, the way TV
    // chips and dedicated players do:
    //  - FS_PIX (at the analysis size, per in-between picture): candidates are the tracked forward and backward vectors,
    //    the vectors of the neighboring blocks of both fields, and zero (static logos, captions). Each is scored by how
    //    well the two frames agree along it (5-tap luma match, both ways from this pixel). A candidate the fields do not
    //    confirm at both ends pays a little; where only one end confirms it (an area being covered or uncovered), it may
    //    take its color from that one frame for a fixed cost. Output: vector, weight of the later frame, cost.
    //  - FS_MC3 (output size): the 4 nearest per-pixel choices are each warped and weighed by how well their two frames
    //    agree here, so an edge takes the right side's vector instead of a blend of two vectors. Where one choice rules
    //    (almost everywhere) the frames are read with the sharp bicubic filter, so in-between pictures are as sharp as
    //    the real ones (bilinear made them visibly softer: the picture 'breathed' 4 times out of 5 at 24 to 120 fps).
    //    A high cost eases toward a plain cross-fade; Strength sets how high.
    // Tested on 10 synthetic clips with exact in-between frames (pans, a disc crossing a scene, captions and a ticker over a
    // pan, a fence, zoom, fast and crossing objects, rippling water, film grain, rotation): 8x8 blocks visibly wrong fell
    // from 0.68% to 0.42% (Ultra) and 0.97% to 0.49% (Advanced); average PSNR rose 3.6 dB and 4.3 dB.
    const FS_PIX = ''
      + 'const float MVR = 128.0;\n'
      + 'vec2 mvDec(vec2 e){ vec2 s = e * 2.0 - 1.0; return s * abs(s) * MVR; }\n'
      + 'uniform sampler2D uL0; uniform sampler2D uL1; uniform sampler2D uMvF; uniform sampler2D uMvB; uniform sampler2D uMvF2; uniform sampler2D uMvB2; uniform float uA; uniform vec2 uInvAna;\n'
      + 'vec2 decL(sampler2D t, vec2 uv){ return mvDec(texture(t, clamp(uv, 0.0, 1.0)).rg); }\n'
      + 'vec2 decN(sampler2D t, vec2 uv){ ivec2 n = textureSize(t, 0); return mvDec(texelFetch(t, clamp(ivec2(uv * vec2(n)), ivec2(0), n - 1), 0).rg); }\n'
      + 'float near(vec2 a, vec2 b){ float t = 1.0 + 0.05 * length(a); return 1.0 - smoothstep(t, 3.0 * t, length(a - b)); }\n'
      + 'float bestC; vec2 bestV; float bestT; float bestR; vec2 vAvg; float kCoh;\n'
      + 'void tryV(vec2 x, vec2 v, float extra){\n'
      + '  float a = uA, wa = 1.0 - uA; vec2 ix = vec2(uInvAna.x, 0.0), iy = vec2(0.0, uInvAna.y);\n'
      + '  vec2 p0 = x + v * uInvAna * a, p1 = x - v * uInvAna * wa;\n'
      + '  float A0 = textureLod(uL0, p0, 0.0).r, A1 = textureLod(uL0, p0 + ix, 0.0).r, A2 = textureLod(uL0, p0 - ix, 0.0).r, A3 = textureLod(uL0, p0 + iy, 0.0).r, A4 = textureLod(uL0, p0 - iy, 0.0).r;\n'
      + '  float B0 = textureLod(uL1, p1, 0.0).r, B1 = textureLod(uL1, p1 + ix, 0.0).r, B2 = textureLod(uL1, p1 - ix, 0.0).r, B3 = textureLod(uL1, p1 + iy, 0.0).r, B4 = textureLod(uL1, p1 - iy, 0.0).r;\n'
      + '  float dm = 0.2 * ((A0 + A1 + A2 + A3 + A4) - (B0 + B1 + B2 + B3 + B4));\n'
      + '  float ma = 0.2 * (A0 + A1 + A2 + A3 + A4), mb = 0.2 * (B0 + B1 + B2 + B3 + B4);\n'
      + '  float sa = abs(A0 - ma) + abs(A1 - ma) + abs(A2 - ma) + abs(A3 - ma) + abs(A4 - ma), sb = abs(B0 - mb) + abs(B1 - mb) + abs(B2 - mb) + abs(B3 - mb) + abs(B4 - mb);\n'
      + '  float g = clamp((sa + 0.02) / (sb + 0.02), 0.4, 2.5);\n'
      + '  float e = 0.2 * (abs(A0 - ma - g * (B0 - mb)) + abs(A1 - ma - g * (B1 - mb)) + abs(A2 - ma - g * (B2 - mb)) + abs(A3 - ma - g * (B3 - mb)) + abs(A4 - ma - g * (B4 - mb))) + 0.3 * abs(dm) + 0.02 * abs(log(g));\n'
      + '  float cf = near(v, decN(uMvF2, p1)), cb = near(v, -decN(uMvB2, p0));\n'
      + '  float bid = e + 0.015 * (1.0 - cf * cb);\n'
      + '  float side = max(cf, cb) * (1.0 - min(cf, cb));\n'
      + '  float one = 0.13 + 0.06 * (1.0 - side);\n'
      + '  float ctr = max(max(max(A0, A1), max(A2, A3)), max(max(A4, B0), max(max(B1, B2), max(B3, B4)))) - min(min(min(A0, A1), min(A2, A3)), min(min(A4, B0), min(min(B1, B2), min(B3, B4))));\n'
      + '  float coh = kCoh * (0.5 + 0.5 * (1.0 - smoothstep(0.02, 0.08, ctr))) * min(length(v - vAvg), 20.0);\n'
      + '  one += 1.0 * coh;\n'
      + '  float c = min(bid, one) + extra + coh;\n'
      + '  if (c < bestC){ bestC = c; bestV = v; bestT = bid <= one ? a : (cf > cb ? 1.0 : 0.0); bestR = bid <= one ? bid : 0.02 + 0.1 * (1.0 - side); }\n'
      + '}\n'
      + 'float quadFlat(vec2 x){\n'
      + '  vec2 s = 2.0 * uInvAna; float qm = 1e9;\n'
      + '  for (int q = 0; q < 4; q++){\n'
      + '    vec2 d = vec2(q == 1 || q == 3 ? 1.0 : -1.0, q >= 2 ? 1.0 : -1.0) * s;\n'
      + '    float a0 = textureLod(uL0, x + d * vec2(0.5, 0.5), 0.0).r, a1 = textureLod(uL0, x + d * vec2(1.5, 0.5), 0.0).r;\n'
      + '    float a2 = textureLod(uL0, x + d * vec2(0.5, 1.5), 0.0).r, a3 = textureLod(uL0, x + d * vec2(1.5, 1.5), 0.0).r;\n'
      + '    qm = min(qm, max(max(a0, a1), max(a2, a3)) - min(min(a0, a1), min(a2, a3)));\n'
      + '  }\n'
      + '  return qm;\n'
      + '}\n'
      + 'void main(){\n'
      + '  vec2 x = vUv; float a = uA, wa = 1.0 - uA;\n'
      + '  vec2 d = decL(uMvF, x), e = decL(uMvB, x);\n'
      + '  for (int i = 0; i < 3; i++){ d = decL(uMvF, x - d * uInvAna * wa); e = decL(uMvB, x - e * uInvAna * a); }\n'
      + '  bestC = 1e9; bestV = d; bestT = a; bestR = 1.0;\n'
      + '  vec2 q1 = x - d * uInvAna * wa, q0 = x - e * uInvAna * a;\n'
      + '  vec2 cF = 1.0 / vec2(textureSize(uMvF, 0)), cB = 1.0 / vec2(textureSize(uMvB, 0));\n'
      + '  vec2 n0 = decN(uMvF, q1 + vec2(cF.x, 0.0)), n1 = decN(uMvF, q1 - vec2(cF.x, 0.0)), n2 = decN(uMvF, q1 + vec2(0.0, cF.y)), n3 = decN(uMvF, q1 - vec2(0.0, cF.y));\n'
      + '  vec2 n4 = -decN(uMvB, q0 + vec2(cB.x, 0.0)), n5 = -decN(uMvB, q0 - vec2(cB.x, 0.0)), n6 = -decN(uMvB, q0 + vec2(0.0, cB.y)), n7 = -decN(uMvB, q0 - vec2(0.0, cB.y));\n'
      + '  vec2 cs[10]; cs[0] = d; cs[1] = -e; cs[2] = n0; cs[3] = n1; cs[4] = n2; cs[5] = n3; cs[6] = n4; cs[7] = n5; cs[8] = n6; cs[9] = n7;\n'
      + '  float bm = 1e9; vAvg = d;\n'
      + '  for (int i = 0; i < 10; i++){ float s = 0.0; for (int j = 0; j < 10; j++) s += length(cs[i] - cs[j]); if (s < bm){ bm = s; vAvg = cs[i]; } } kCoh = 0.004;\n'
      + '  tryV(x, d, 0.0);\n'
      + '  tryV(x, -e, 0.0);\n'
      + '  vec2 d2 = decL(uMvF2, x), e2 = decL(uMvB2, x);\n'
      + '  for (int i = 0; i < 3; i++){ d2 = decL(uMvF2, x - d2 * uInvAna * wa); e2 = decL(uMvB2, x - e2 * uInvAna * a); }\n'
      + '  tryV(x, d2, 0.0); tryV(x, -e2, 0.0);\n'
      + '  tryV(x, vec2(0.0), 0.004);\n'
      + '  tryV(x, n0, 0.002); tryV(x, n1, 0.002); tryV(x, n2, 0.002); tryV(x, n3, 0.002);\n'
      + '  tryV(x, n4, 0.002); tryV(x, n5, 0.002); tryV(x, n6, 0.002); tryV(x, n7, 0.002);\n'
      + '  vec2 b0 = bestV; float rk = quadFlat(x) < 0.02 ? 0.0 : 1e9;\n'
      + '  tryV(x, b0 + vec2(2.0, 0.0), 0.004 + rk); tryV(x, b0 - vec2(2.0, 0.0), 0.004 + rk); tryV(x, b0 + vec2(0.0, 2.0), 0.004 + rk); tryV(x, b0 - vec2(0.0, 2.0), 0.004 + rk); b0 = bestV;\n'
      + '  tryV(x, b0 + vec2(1.0, 0.0), 0.003 + rk); tryV(x, b0 - vec2(1.0, 0.0), 0.003 + rk); tryV(x, b0 + vec2(0.0, 1.0), 0.003 + rk); tryV(x, b0 - vec2(0.0, 1.0), 0.003 + rk);\n'
      + '  vec2 b1 = bestV;\n'
      + '  tryV(x, b1 + vec2(0.5, 0.0), 0.002 + rk); tryV(x, b1 - vec2(0.5, 0.0), 0.002 + rk); tryV(x, b1 + vec2(0.0, 0.5), 0.002 + rk); tryV(x, b1 - vec2(0.0, 0.5), 0.002 + rk);\n'
      + '  oc = vec4(bestV, bestT, bestR);\n'
      + '}\n';


    // Round 2 (hard motion: punches, waving arms, crowds, shaky camera, cuts), after SVP's approach:
    //  - FS_ME searches coarse to fine (exhaustive +-8 on the 1/8 picture, then +-1 on 1/4, 1/2 and full size) for every
    //    block, instead of a sparse grid only where the first guesses failed; the pull toward 'not moving' is 0.3x (it
    //    froze slow movers; the per-pixel pass still tries zero for captions). Luma keeps 4 mip levels for this.
    //  - FS_PIX matches with the local mean removed (fades, flicker), and also reports how reliable each pick is.
    //  - FS_VMF: a vector median over 3x3 drops stray picks, so a moving shape keeps one motion instead of shredding.
    //  - FS_MC3 bends the path with the previous frame's motion where that motion is smooth (curves, speeding up), blends
    //    softly toward the real frames only where the pick (or its area, read from the cost mips) is unreliable, and holds
    //    the earlier frame when almost nothing matches anywhere (a cut the frame check missed; the check that runs on the
    //    CPU turns itself off when its readback is slow).
    // Tested on 19 clips (the 10 above plus a punch, a fast ball, a cut, a fade, shaky camera, a crowd, jerky motion, hair,
    // a waving arm): visibly damaged 16x16 blocks fell 5.5% -> 4.8% overall, crowd 10.2 -> 7.9, arm 3.8 -> 2.8,
    // fade 17.6 -> 11.6; easy clips unchanged; across a cut every in-between picture is the earlier frame.
    const FS_VMF = ''
      + 'uniform sampler2D uPix;\n'
      + 'void main(){\n'
      + '  ivec2 n = textureSize(uPix, 0); ivec2 p = ivec2(gl_FragCoord.xy);\n'
      + '  vec4 c[9];\n'
      + '  for (int j = 0; j < 3; j++) for (int i = 0; i < 3; i++) c[j * 3 + i] = texelFetch(uPix, clamp(p + ivec2(i - 1, j - 1), ivec2(0), n - 1), 0);\n'
      + '  float best = 1e9; int bi = 4;\n'
      + '  for (int k = 0; k < 9; k++){\n'
      + '    float s = 0.0;\n'
      + '    for (int m = 0; m < 9; m++) s += length(c[k].xy - c[m].xy) + 4.0 * abs(c[k].z - c[m].z);\n'
      + '    s += (k == 4 ? 0.0 : 2.0);\n'
      + '    if (s < best){ best = s; bi = k; }\n'
      + '  }\n'
      + '  vec4 o = c[bi];\n'
      + '  o.w = max(o.w, c[4].w);\n'
      + '  oc = o;\n'
      + '}\n';

    const FS_MC3 = SAMP + ''
      + 'uniform sampler2D uF0; uniform sampler2D uF1; uniform sampler2D uPix; uniform float uA; uniform vec2 uInvAna; uniform vec2 uFall;\n'
      + 'uniform int uTop; uniform sampler2D uMvP; uniform float uHasP;\n'
      + 'const float MVR = 128.0;\n'
      + 'vec2 mvDec(vec2 e){ vec2 s = e * 2.0 - 1.0; return s * abs(s) * MVR; }\n'
      + 'float mx(vec3 v){ return max(v.r, max(v.g, v.b)); }\n'
      + 'void main(){\n'
      + '  float a = uA, wa = 1.0 - uA; vec2 inv = uInvAna;\n'
      + '  ivec2 n = textureSize(uPix, 0);\n'
      + '  vec2 uv = vUv;\n'
      + '  if (uHasP > 0.5){\n'
      + '    vec2 v0 = texture(uPix, vUv).xy;\n'
      + '    vec2 dp = mvDec(texture(uMvP, clamp(vUv + v0 * inv * a, 0.0, 1.0)).rg);\n'
      + '    vec2 acc = dp - v0;\n'
      + '    float ok = 1.0 - smoothstep(0.5 * length(v0) + 3.0, 2.0 * (0.5 * length(v0) + 3.0), length(acc));\n'
      + '    ok *= smoothstep(0.75, 2.0, length(acc));\n'
      + '    vec2 pq = clamp(vUv + v0 * inv * a, 0.0, 1.0); vec2 o6 = 6.0 * inv;\n'
      + '    float dev = max(max(length(mvDec(texture(uMvP, pq + vec2(o6.x, 0.0)).rg) - dp), length(mvDec(texture(uMvP, pq - vec2(o6.x, 0.0)).rg) - dp)),\n'
      + '                    max(length(mvDec(texture(uMvP, pq + vec2(0.0, o6.y)).rg) - dp), length(mvDec(texture(uMvP, pq - vec2(0.0, o6.y)).rg) - dp)));\n'
      + '    ok *= 1.0 - smoothstep(1.0, 2.5, dev);\n'
      + '    uv = vUv - acc * (a * (a - 1.0) * 0.5) * ok * inv;\n'
      + '  }\n'
      + '  vec2 pp = vUv * vec2(n) - 0.5; vec2 fl = floor(pp); vec2 f = pp - fl; ivec2 b = ivec2(fl);\n'
      + '  vec3 acc = vec3(0.0); float ws = 0.0; vec2 vs = vec2(0.0); float ts = 0.0, cs = 0.0;\n'
      + '  vec4 pk[4]; float wk[4];\n'
      + '  for (int k = 0; k < 4; k++){\n'
      + '    ivec2 o = ivec2(k & 1, k >> 1);\n'
      + '    vec4 P = texelFetch(uPix, clamp(b + o, ivec2(0), n - 1), 0);\n'
      + '    vec2 wb = mix(1.0 - f, f, vec2(o));\n'
      + '    vec3 c0 = texture(uF0, uv + P.xy * inv * a).rgb, c1 = texture(uF1, uv - P.xy * inv * wa).rgb;\n'
      + '    float e = (P.z > 0.01 && P.z < 0.99) ? mx(abs(c0 - c1)) : 0.06;\n'
      + '    float w = wb.x * wb.y * exp(-e / 0.03) + 1e-6;\n'
      + '    acc += w * mix(c0, c1, P.z); ws += w; vs += w * P.xy; ts += w * P.z; cs += w * P.w;\n'
      + '    pk[k] = P; wk[k] = w;\n'
      + '  }\n'
      + '  vec3 col = acc / ws; vec2 v = vs / ws; float t = ts / ws; float cost = cs / ws;\n'
      + '  float spread = 0.0;\n'
      + '  for (int k = 0; k < 4; k++) if (wk[k] > 0.05 * ws) spread = max(spread, length(pk[k].xy - v) + 4.0 * abs(pk[k].z - t));\n'
      + '  float mm = 0.0;\n'
      + '  if (spread < 0.75){\n'
      + '    vec3 c0 = samp(uF0, uv + v * inv * a), c1 = samp(uF1, uv - v * inv * wa);\n'
      + '    col = mix(c0, c1, t);\n'
      + '    if (t > 0.01 && t < 0.99) mm = mx(abs(c0 - c1));\n'
      + '  }\n'
      + '  // how unreliable: this pixel\'s cost, the area\'s cost, and the full-size mismatch of the two warped frames\n'
      + '  float reg = textureLod(uPix, vUv, 2.0).w;\n'
      + '  float u = max(cost, 1.5 * reg);\n'
      + '  float fb = max(smoothstep(uFall.x, uFall.y, u), smoothstep(0.15, 0.35, mm));\n'
      + '  float glob = texelFetch(uPix, ivec2(0), uTop).w;\n'
      + '  float cut = smoothstep(0.04, 0.045, glob);   // nearly nothing matches anywhere: a scene cut the frame check missed\n'
      + '  if (fb > 0.0 || cut > 0.0){\n'
      + '    vec3 s0 = texture(uF0, vUv).rgb, s1 = texture(uF1, vUv).rgb;\n'
      + '    vec3 soft = mix(s0, s1, a * a * (3.0 - 2.0 * a));   // the real frames, weighted to the nearer one\n'
      + '    col = mix(col, soft, 0.5 * fb);\n'
      + '    col = mix(col, s0, cut);\n'
      + '  }\n'
      + '  oc = vec4(col, 1.0);\n'
      + '}\n';


    const compile = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)){
        const log = gl.getShaderInfoLog(s);
        gl.deleteShader(s);
        throw new Error(log || 'shader compile failed');
      }
      return s;
    };
    const mk = (fs, names) => {
      const p = gl.createProgram();
      gl.attachShader(p, compile(gl.VERTEX_SHADER, VS));
      gl.attachShader(p, compile(gl.FRAGMENT_SHADER, HEAD + fs));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'link failed');
      const u = {};
      names.forEach(n => { u[n] = gl.getUniformLocation(p, n); });
      return { p, u };
    };

    try {
      memcProgs = {
        copy:  mk(FS_COPY,  ['uTex']),
        luma:  mk(FS_LUMA,  ['uTex', 'uOff']),
        dup:   mk(FS_DUP,   ['uA', 'uB']),
        me:    mk(FS_ME,    ['uCur', 'uPrev', 'uSize', 'uLambda', 'uPrior', 'uHasPrior']),
        med:   mk(FS_MED,   ['uRaw', 'uGrid', 'uCur', 'uPrev', 'uSize', 'uPrior', 'uHasPrior']),
        blend: mk(FS_BLEND, ['uF0', 'uF1', 'uA', 'uUp']),
        mc:    mk(FS_MC,    ['uF0', 'uF1', 'uMv', 'uMvD', 'uA', 'uInvAna', 'uFall', 'uUp']),
        dil:   mk(FS_DIL,   ['uMv', 'uGrid', 'uSize']),
        ref:   mk(FS_REF,   ['uCur', 'uPrev', 'uRaw', 'uPrior', 'uHasPrior', 'uSize', 'uGrid']),
        mc2:   mk(FS_MC2,   ['uF0', 'uF1', 'uMvF', 'uMvB', 'uMvDF', 'uMvDB', 'uA', 'uInvAna', 'uFall', 'uUp']),
        pix:   mk(FS_PIX,   ['uL0', 'uL1', 'uMvF', 'uMvB', 'uMvF2', 'uMvB2', 'uA', 'uInvAna']),
        vmf:   mk(FS_VMF,   ['uPix']),
        mc3:   mk(FS_MC3,   ['uF0', 'uF1', 'uPix', 'uA', 'uInvAna', 'uFall', 'uUp', 'uTop', 'uMvP', 'uHasP']),
        enhPre: mk(FS_ENH_PRE, ['uTex', 'uSize', 'uDeblock', 'uDeband', 'uAnime', 'uBlock', 'uRad', 'uSeed', 'uFlipY']),
        enhUp:  mk(FS_ENH_UP,  ['uTex', 'uSrc']),
        enhFin: mk(FS_ENH_FIN, ['uTex', 'uBefore', 'uCon', 'uSplit'])
      };
    } catch (e){
      return fail('Shader error: ' + (e && e.message ? e.message : e));
    }

    memcSrcTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, memcSrcTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);

    memcCanvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      memcGL = null; memcRing = []; memcResKey = ''; srLiveCtx = null;
      memcFailed = true; memcFailWhy = 'The graphics context was lost.';
      memcStop();
      document.body.classList.remove('memc-active');
      memcActive = false;
      refreshVideoDelayState();
      memcUpdateStatus();
    }, false);

    memcFloatOk = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    memcGL = gl;
    memcDupTex = memcMakeTex(8, 8, gl.NEAREST);
    memcDupFbo = memcMakeFbo(memcDupTex);
    memcDupBuf = new Uint8Array(8 * 8 * 4);
    return true;
  }

  // levels > 1: a mip chain (sampled with texelFetch at a chosen level; filled by generateMipmap).
  function memcMakeTex(w, h, filter, fmt, levels){
    const gl = memcGL;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, levels || 1, fmt || gl.RGBA8, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, (levels || 1) > 1 ? gl.NEAREST_MIPMAP_NEAREST : filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  function memcMakeFbo(tex){
    const gl = memcGL;
    const f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return f;
  }

  function memcMakeSlot(motion){
    const gl = memcGL;
    const tex = memcMakeTex(memcRingW, memcRingH, gl.LINEAR);
    const slot = { tex, fbo: memcMakeFbo(tex), mvTex: null, mvFbo: null,
                   t: 0, valid: false, disc: false, dup: false, hasMv: false, seq: 0, prevSeq: 0 };
    if (motion && memcAna){
      const fine = !!memcAna.fw;
      const mw = fine ? memcAna.fw : memcAna.gw, mh = fine ? memcAna.fh : memcAna.gh;
      slot.mvTex = memcMakeTex(mw, mh, gl.LINEAR, fine ? memcVecFmt() : undefined);
      slot.mvFbo = memcMakeFbo(slot.mvTex);
      slot.mvTexD = memcMakeTex(mw, mh, gl.NEAREST, fine ? memcVecFmt() : undefined);   // fast-object candidates (FS_DIL)
      slot.mvFboD = memcMakeFbo(slot.mvTexD);
      // Both fields for Ultra, and for Advanced when per-pixel motion can run (it needs the backward field too).
      if (fine || memcFloatOk){
        slot.mvTexB = memcMakeTex(mw, mh, gl.LINEAR, fine ? memcVecFmt() : undefined);
        slot.mvFboB = memcMakeFbo(slot.mvTexB);
        slot.mvTexDB = memcMakeTex(mw, mh, gl.NEAREST, fine ? memcVecFmt() : undefined);
        slot.mvFboDB = memcMakeFbo(slot.mvTexDB);
      }
      if (fine && memcFloatOk){   // Ultra keeps the 8px fields too (same search): steadier on large smooth motion
        slot.mv8Tex = memcMakeTex(memcAna.gw, memcAna.gh, gl.LINEAR, memcVecFmt()); slot.mv8Fbo = memcMakeFbo(slot.mv8Tex);
        slot.mvB8Tex = memcMakeTex(memcAna.gw, memcAna.gh, gl.LINEAR, memcVecFmt()); slot.mvB8Fbo = memcMakeFbo(slot.mvB8Tex);
      }
      if (memcFloatOk){   // this frame's luma at the analysis size, for per-pixel matching
        slot.luTex = memcMakeTex(memcAna.w, memcAna.h, gl.LINEAR);
        slot.luFbo = memcMakeFbo(slot.luTex);
      }
    }
    return slot;
  }

  function memcFreeResources(){
    const gl = memcGL;
    if (gl){
      memcRing.forEach(s => {
        if (s.fbo) gl.deleteFramebuffer(s.fbo);
        if (s.tex) gl.deleteTexture(s.tex);
        if (s.mvFbo) gl.deleteFramebuffer(s.mvFbo);
        if (s.mvTex) gl.deleteTexture(s.mvTex);
        if (s.mvFboB) gl.deleteFramebuffer(s.mvFboB);
        if (s.mvTexB) gl.deleteTexture(s.mvTexB);
        if (s.mvFboD) gl.deleteFramebuffer(s.mvFboD);
        if (s.mvTexD) gl.deleteTexture(s.mvTexD);
        if (s.mvFboDB) gl.deleteFramebuffer(s.mvFboDB);
        if (s.mvTexDB) gl.deleteTexture(s.mvTexDB);
        if (s.mv8Fbo) gl.deleteFramebuffer(s.mv8Fbo);
        if (s.mv8Tex) gl.deleteTexture(s.mv8Tex);
        if (s.mvB8Fbo) gl.deleteFramebuffer(s.mvB8Fbo);
        if (s.mvB8Tex) gl.deleteTexture(s.mvB8Tex);
        if (s.luFbo) gl.deleteFramebuffer(s.luFbo);
        if (s.luTex) gl.deleteTexture(s.luTex);
      });
      memcLuma.forEach(l => { gl.deleteFramebuffer(l.fbo); gl.deleteTexture(l.tex); });
      if (memcMvRaw){ gl.deleteFramebuffer(memcMvRaw.fbo); gl.deleteTexture(memcMvRaw.tex); }
      if (memcMvRef){ gl.deleteFramebuffer(memcMvRef.fbo); gl.deleteTexture(memcMvRef.tex); }
      if (memcPix){ gl.deleteFramebuffer(memcPix.fbo); gl.deleteTexture(memcPix.tex); }
      if (memcPixRaw){ gl.deleteFramebuffer(memcPixRaw.fbo); gl.deleteTexture(memcPixRaw.tex); gl.deleteFramebuffer(memcPixRaw.fbo2); gl.deleteTexture(memcPixRaw.tex2); }
      for (const k in memcEnh){ const t = memcEnh[k]; if (t){ gl.deleteFramebuffer(t.fbo); gl.deleteTexture(t.tex); } }
      srFreeAll(srLiveCtx);
    }
    memcEnh = { mid: null, pre: null, up: null, ai: null };
    memcRing = []; memcLuma = []; memcMvRaw = null; memcMvRef = null; memcPix = null; memcPixRaw = null; memcAna = null;
    memcResKey = ''; memcWrite = 0; memcPrevSeq = 0; memcPrevLumaValid = false; memcLumaIdx = 0;
    memcPrevSlot = null; memcUniqSlot = null;
    memcLastKey = '';
  }

  function memcInvalidate(){
    for (let i = 0; i < memcRing.length; i++){ memcRing[i].valid = false; memcRing[i].hasMv = false; }
    memcPrevSeq = 0; memcPrevLumaValid = false; memcLastKey = '';
    memcPrevSlot = null; memcUniqSlot = null;
  }

  // Forget timing history (seek, pause, rate change, mode change).
  function memcResetStream(){
    memcInvalidate();
    memcLastT = null;
    memcOffValid = false;
    memcLastTT = -Infinity;
    memcLastUniqT = null;
  }
  // Forget everything learned about the current file.
  function memcResetSource(){
    memcResetStream();
    memcPeriod = 1 / 30; memcPeriodN = 0; memcDts = [];
    memcUDts = []; memcDupMs = 0; memcDupN = 0; memcDupOff = false;
    memcBypass = false;
  }

  // A toast (once per video and size) when a video is drawn smaller than it is AND smaller than the screen can show,
  // so detail is really lost. Says why and what raises it.
  let memcFullOom = false, memcResNoted = '';
  function memcResNote(vw, vh, rw, rh, screenPx, smoothing){
    const long = Math.max(rw, rh), want = Math.min(Math.max(vw, vh), screenPx);
    if (long >= want * 0.97) return;
    let id = ''; try { const t = tracks[currentIndex]; id = t ? (t.id || t.name || '') : ''; } catch(e){ if (typeof ppCaught === "function") ppCaught(e); }
    const k = id + '|' + vw + 'x' + vh + '|' + rw + 'x' + rh;
    if (k === memcResNoted) return;
    memcResNoted = k;
    const why = !smoothing ? (memcFullOom ? 'the GPU ran short of memory' : 'the picture delay keeps many frames in memory')
      : memcQuality < MEMC_TIERS.length - 1 ? 'Motion smoothing quality is ' + MEMC_TIERS[memcQuality].name + '. Raise it for full detail'
      : 'smoothing at this size needs more GPU memory';
    showToast('Playing at ' + rw + '\u00d7' + rh + ' (video is ' + vw + '\u00d7' + vh + '): ' + why + '.');
  }

  function memcEnsureResources(vw, vh){
    const gl = memcGL;
    const smoothing = memcSmoothing();
    const motion = memcIsMotion() && !memcBypass;
    const fps = Math.min(120, 1 / Math.max(memcPeriod, 0.004));
    const needFrames = Math.ceil((Math.min(Math.max(effLatencyMs(), 0), 2000) / 1000 + (smoothing ? 0.4 : 0.3)) * fps) + 4;
    const wantN = Math.max(12, Math.ceil(needFrames / 8) * 8);
    const tier = MEMC_TIERS[memcQuality];
    const key = (motion ? (memcMode === 'ultra' ? 'u' : 'm') : smoothing ? 'b' : 'd') + memcQuality + ':' + vw + 'x' + vh;
    if (key === memcResKey && wantN <= memcRing.length) return;
    // Slider pushed the delay past the ring: grow in place instead of wiping.
    // Old frames stay, new empty slots go in at the write head, so the picture
    // keeps playing and the extra history simply fills in as frames arrive.
    if (key === memcResKey && memcRing.length && memcRingW){
      const budget = (smoothing ? tier.mb : Math.max(tier.mb, 160)) * 1048576;
      if (wantN * memcRingW * memcRingH * 4 * 1.05 <= budget * 1.5){
        const fresh = [];
        for (let i = memcRing.length; i < wantN; i++) fresh.push(memcMakeSlot(motion));
        memcRing.splice(memcWrite, 0, ...fresh);
        if (gl.getError() === gl.OUT_OF_MEMORY){
          memcFreeResources();
          if (memcQuality > 0){
            memcQuality--;
            try { localStorage.setItem(MEMC_Q_KEY, String(memcQuality)); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); }
            memcUpdateQualityUI();
          }
        }
        return;
      }
    }

    memcFreeResources();
    const N = wantN;
    // Only holding the picture back (no smoothing): keep the video's own size, up to the screen's real pixels,
    // instead of the smoothing tier's width (Low drew a 1080p video at 720p). The smoothing tiers still apply
    // when it is smoothing, and after the GPU once ran out of memory at full size.
    const full = !smoothing && !memcFullOom;
    const screenPx = Math.round(Math.max(screen.width || 0, screen.height || 0, window.innerWidth, window.innerHeight) * (window.devicePixelRatio || 1));
    const maxW = full ? Math.max(screenPx, 1280) : (motion ? tier.motionW : tier.simpleW);
    let scale = Math.min(1, maxW / (full ? Math.max(vw, vh) : vw));
    scale = Math.min(scale, Math.sqrt(((full ? 400 : smoothing ? tier.mb : Math.max(tier.mb, 160)) * 1048576) / (N * 4 * vw * vh)));
    const rw = Math.max(64, Math.round(vw * scale / 2) * 2);
    const rh = Math.max(36, Math.round(vh * scale / 2) * 2);
    memcRingW = rw; memcRingH = rh;
    memcResNote(vw, vh, rw, rh, screenPx, smoothing);
    // Mipmaps are regenerated for every frame, which is costly at full video size. Delay-only
    // mode skips them unless the downscale is large (over 2x).
    memcSrcMip = rw < vw * (smoothing ? 0.7 : 0.5);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, memcSrcTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, memcSrcMip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);

    if (motion){
      const wa = Math.max(64, Math.round(Math.min(rw, tier.ana) / 8) * 8);
      const ha = Math.max(24, Math.round(wa * rh / rw / 8) * 8);
      memcAna = { w: wa, h: ha, gw: wa / 8, gh: ha / 8 };
      for (let i = 0; i < 2; i++){
        const tex = memcMakeTex(wa, ha, gl.NEAREST, gl.RGBA8, 4);   // mips 1-3: the coarse-to-fine search
        memcLuma.push({ tex, fbo: memcMakeFbo(tex) });
      }
      const rawTex = memcMakeTex(memcAna.gw, memcAna.gh, gl.NEAREST);
      memcMvRaw = { tex: rawTex, fbo: memcMakeFbo(rawTex) };
      if (memcMode === 'ultra'){
        memcAna.fw = memcAna.gw * 2; memcAna.fh = memcAna.gh * 2;
        const refTex = memcMakeTex(memcAna.fw, memcAna.fh, gl.NEAREST, memcVecFmt());
        memcMvRef = { tex: refTex, fbo: memcMakeFbo(refTex) };
      }
      if (memcFloatOk){
        const lv = 32 - Math.clz32(Math.max(wa, ha));
        const pt = memcMakeTex(wa, ha, gl.LINEAR, gl.RGBA16F, lv);   // mips: the cost of an area, and of the whole picture
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_NEAREST);
        memcPix = { tex: pt, fbo: memcMakeFbo(pt), levels: lv };
        const rt = memcMakeTex(wa, ha, gl.NEAREST, gl.RGBA16F), rt2 = memcMakeTex(wa, ha, gl.NEAREST, gl.RGBA16F);
        memcPixRaw = { tex: rt, fbo: memcMakeFbo(rt), tex2: rt2, fbo2: memcMakeFbo(rt2) };   // two, for the repeated vector median
      }
    }
    for (let i = 0; i < N; i++) memcRing.push(memcMakeSlot(motion));
    // Out of GPU memory: drop one tier and rebuild on the next frame.
    if (gl.getError() === gl.OUT_OF_MEMORY && full){
      memcFreeResources(); memcFullOom = true; memcResKey = ''; return;   // fall back to the tier size
    }
    if (!full && gl.getError() === gl.OUT_OF_MEMORY && memcQuality > 0){
      memcFreeResources();
      memcQuality--;
      try { localStorage.setItem(MEMC_Q_KEY, String(memcQuality)); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); }
      memcUpdateQualityUI();
      return;
    }
    memcResKey = key;
    memcOutW = 0; memcOutH = 0;
    memcApplyOutSize();
  }

  // Canvas backing size: the processing size, or larger (up to the chosen cap and the
  // screen's real pixel size) when upscaling is on.
  function memcApplyOutSize(){
    if (!memcRingW) return;
    const dpr = window.devicePixelRatio || 1;
    const bw = memcCanvas.clientWidth * dpr, bh = memcCanvas.clientHeight * dpr;
    const capH = !enhMaster ? 0 : (MEMC_UP_CAPS[memcUpscale] || (enhAI !== 'off' ? 2160 : 0));   // an AI upscaler enlarges up to the screen even with Upscale off
    let scale = 1;
    if (capH && bw > 0 && bh > 0){
      const fit = Math.min(bw / memcRingW, bh / memcRingH);
      scale = Math.max(1, Math.min(fit, capH / memcRingH));
    }
    const w = Math.round(memcRingW * scale / 2) * 2, h = Math.round(memcRingH * scale / 2) * 2;
    if (w === memcOutW && h === memcOutH) return;
    memcOutW = w; memcOutH = h;
    memcCanvas.width = w; memcCanvas.height = h;
    memcLastKey = '';
  }

  function memcBind(unit, tex){
    memcGL.activeTexture(memcGL.TEXTURE0 + unit);
    memcGL.bindTexture(memcGL.TEXTURE_2D, tex);
  }

  function memcCapture(meta){
    const gl = memcGL;
    const vw = videoEl.videoWidth, vh = videoEl.videoHeight;
    if (!gl || !vw || !vh || videoEl.readyState < 2) return false;
    const t = meta.mediaTime;

    let disc = false;
    if (memcLastT != null){
      const dt = t - memcLastT;
      if (dt === 0) return false;
      if (dt < 0){
        memcInvalidate();
        disc = true;
      } else {
        if (dt > 0.004 && dt < 0.25){
          memcDts.push(dt);
          if (memcDts.length > 32) memcDts.shift();
          memcPeriodN = memcDts.length;
          const srt = memcDts.slice().sort((x, y) => x - y);
          memcPeriod = srt[srt.length >> 1];
        }
        if (dt > memcPeriod * 2.6) disc = true;
      }
    }
    memcLastT = meta.synthetic ? null : t;

    const rate = videoEl.playbackRate || 1;
    const off = (meta.expectedDisplayTime || performance.now()) - (t * 1000) / rate;
    if (!memcOffValid || disc || Math.abs(off - memcOffMs) > 40){ memcOffMs = off; memcOffValid = true; }
    else memcOffMs += (off - memcOffMs) * (Math.abs(off - memcOffMs) > 12 ? 0.02 : 0.05);

    memcEnsureResources(vw, vh);
    if (!memcRing.length) return false;   // stepped down after running out of memory; retry next frame

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, memcSrcTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, videoEl);
    if (memcSrcMip) gl.generateMipmap(gl.TEXTURE_2D);

    const slot = memcRing[memcWrite];
    memcWrite = (memcWrite + 1) % memcRing.length;

    gl.bindFramebuffer(gl.FRAMEBUFFER, slot.fbo);
    gl.viewport(0, 0, memcRingW, memcRingH);
    gl.useProgram(memcProgs.copy.p);
    memcBind(0, memcSrcTex);
    gl.uniform1i(memcProgs.copy.u.uTex, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    let dup = false;
    if (memcSmoothing() && !memcDupOff && memcPrevSlot && memcPrevSlot.valid && !disc){
      const r = memcDupCheck(memcPrevSlot, slot);
      dup = r.dup;
      if (r.cut) disc = true;   // hard cut: never blend across it, and skip motion search
    }
    memcPrevSlot = slot;
    slot.t = t; slot.valid = true; slot.disc = disc; slot.dup = dup; slot.hasMv = false;
    slot.seq = ++memcSeq; slot.prevSeq = memcPrevSeq;
    const puSlot = memcUniqSlot;
    if (!dup) memcUniqSlot = slot;
    if (!dup){
      memcPrevSeq = slot.seq;
      if (!disc && memcLastUniqT != null){
        const ug = t - memcLastUniqT;
        if (ug > 0.004 && ug < 0.5){ memcUDts.push(ug); if (memcUDts.length > 24) memcUDts.shift(); }
      }
      memcLastUniqT = t;
    }

    if (memcIsMotion() && memcAna && !memcBypass && !dup){
      const cur = memcLumaIdx, prev = 1 - cur;
      const A = memcAna;
      gl.bindFramebuffer(gl.FRAMEBUFFER, memcLuma[cur].fbo);
      gl.viewport(0, 0, A.w, A.h);
      gl.useProgram(memcProgs.luma.p);
      memcBind(0, slot.tex);
      gl.uniform1i(memcProgs.luma.u.uTex, 0);
      gl.uniform2f(memcProgs.luma.u.uOff, 0.25 / A.w, 0.25 / A.h);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      memcBind(0, memcLuma[cur].tex);
      gl.generateMipmap(gl.TEXTURE_2D);
      if (slot.luFbo){   // keep this frame's luma for per-pixel matching
        gl.bindFramebuffer(gl.FRAMEBUFFER, slot.luFbo);
        gl.useProgram(memcProgs.copy.p);
        gl.uniform1i(memcProgs.copy.u.uTex, 0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }

      if (memcPrevLumaValid && !disc && memcMode !== 'ultra'){
        // The previous unique frame's field seeds the search and steadies the track (not across a cut or gap).
        const prior = (puSlot && puSlot.hasMv && puSlot.mvTex && puSlot.seq === slot.prevSeq) ? puSlot.mvTex : null;
        memcMeVec(memcLuma[cur], memcLuma[prev], slot.mvFbo, A.gw, A.gh, memcMvRaw.tex, prior, 1, slot.mvTex, slot.mvFboD);
        // and the backward field (at the previous frame, pointing into this one) for per-pixel motion
        if (slot.mvFboB) memcMeVec(memcLuma[prev], memcLuma[cur], slot.mvFboB, A.gw, A.gh, memcMvRaw.tex, prior, -1, slot.mvTexB, slot.mvFboDB);
        slot.hasMv = true;
      } else if (memcPrevLumaValid && !disc && memcMvRef){
        memcUltraMv(slot, cur, prev, puSlot);
      }
      memcPrevLumaValid = true;
      memcLumaIdx = prev;
    }
    return true;
  }

  // Returns { dup, cut } comparing frame b against the previous capture a.
  // One tiny synchronous readback per source frame; switches itself off if that is slow.
  function memcDupCheck(a, b){
    const gl = memcGL, P = memcProgs.dup;
    gl.bindFramebuffer(gl.FRAMEBUFFER, memcDupFbo);
    gl.viewport(0, 0, 8, 8);
    gl.useProgram(P.p);
    memcBind(0, a.tex); memcBind(1, b.tex);
    gl.uniform1i(P.u.uA, 0); gl.uniform1i(P.u.uB, 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const t0 = performance.now();
    gl.readPixels(0, 0, 8, 8, gl.RGBA, gl.UNSIGNED_BYTE, memcDupBuf);
    memcDupMs += ((performance.now() - t0) - memcDupMs) * 0.1;
    if (++memcDupN >= 24 && memcDupMs > 10) memcDupOff = true;
    let maxMean = 0, cnt = 0, coarse = 0;
    for (let i = 0; i < 64; i++){
      const m = memcDupBuf[i * 4] / 255 / 32;
      if (m > maxMean) maxMean = m;
      cnt += Math.round(memcDupBuf[i * 4 + 1] / 255 * 15);
      coarse += memcDupBuf[i * 4 + 2] / 255 / 2;
    }
    coarse /= 64;
    return { dup: maxMean < 0.006 && cnt <= 2, cut: coarse > 0.25 };
  }

  function memcVecFmt(){ return memcFloatOk ? memcGL.RGBA16F : memcGL.RGBA8; }
  function memcIsMotion(){ return memcMode === 'motion' || memcMode === 'ultra'; }

  // One motion field: ME (8px blocks, into memcMvRaw) -> [Ultra: REF to 4px blocks, into memcMvRef] -> MED (clean-up,
  // into outFbo, gw x gh or fw x fh). la/lb: luma of the frame the field sits on / the frame it points into.
  // prior: the previous unique frame's forward field (or null); sgn: +1 if this field points the same way, -1 if
  // it points the other way (the backward field), so it is negated when read.
  function memcMeVec(la, lb, outFbo, ow, oh, medIn, prior, sgn, outTex, dilFbo, out8Fbo, prior8){
    const gl = memcGL, A = memcAna, M = memcProgs;
    const hp = prior ? sgn : 0;
    const p8 = prior8 || prior;   // Ultra: the 8px field seeds the 8px search
    gl.bindFramebuffer(gl.FRAMEBUFFER, memcMvRaw.fbo);
    gl.viewport(0, 0, A.gw, A.gh);
    gl.useProgram(M.me.p);
    memcBind(0, la.tex); memcBind(1, lb.tex); memcBind(2, p8 || la.tex);
    gl.uniform1i(M.me.u.uCur, 0); gl.uniform1i(M.me.u.uPrev, 1); gl.uniform1i(M.me.u.uPrior, 2);
    gl.uniform1f(M.me.u.uHasPrior, hp);
    gl.uniform2i(M.me.u.uSize, A.w, A.h);
    gl.uniform1f(M.me.u.uLambda, 0.0006);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    if (memcMvRef && medIn === memcMvRef.tex && out8Fbo){
      // the 8px result, cleaned up on its own (one small pass)
      gl.bindFramebuffer(gl.FRAMEBUFFER, out8Fbo);
      gl.viewport(0, 0, A.gw, A.gh);
      gl.useProgram(M.med.p);
      memcBind(0, memcMvRaw.tex); memcBind(1, la.tex); memcBind(2, lb.tex); memcBind(3, p8 || memcMvRaw.tex);
      gl.uniform1i(M.med.u.uRaw, 0); gl.uniform1i(M.med.u.uCur, 1); gl.uniform1i(M.med.u.uPrev, 2);
      gl.uniform1i(M.med.u.uPrior, 3); gl.uniform1f(M.med.u.uHasPrior, hp);
      gl.uniform2i(M.med.u.uGrid, A.gw, A.gh);
      gl.uniform2i(M.med.u.uSize, A.w, A.h);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    if (memcMvRef && medIn === memcMvRef.tex){
      gl.bindFramebuffer(gl.FRAMEBUFFER, memcMvRef.fbo);
      gl.viewport(0, 0, A.fw, A.fh);
      gl.useProgram(M.ref.p);
      memcBind(0, la.tex); memcBind(1, lb.tex); memcBind(2, memcMvRaw.tex);
      memcBind(3, prior || memcMvRaw.tex);
      gl.uniform1i(M.ref.u.uCur, 0); gl.uniform1i(M.ref.u.uPrev, 1); gl.uniform1i(M.ref.u.uRaw, 2);
      gl.uniform1i(M.ref.u.uPrior, 3); gl.uniform1f(M.ref.u.uHasPrior, hp);
      gl.uniform2i(M.ref.u.uSize, A.w, A.h);
      gl.uniform2i(M.ref.u.uGrid, A.gw, A.gh);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, outFbo);
    gl.viewport(0, 0, ow, oh);
    gl.useProgram(M.med.p);
    memcBind(0, medIn); memcBind(1, la.tex); memcBind(2, lb.tex); memcBind(3, prior || medIn);
    gl.uniform1i(M.med.u.uRaw, 0); gl.uniform1i(M.med.u.uCur, 1); gl.uniform1i(M.med.u.uPrev, 2);
    gl.uniform1i(M.med.u.uPrior, 3); gl.uniform1f(M.med.u.uHasPrior, hp);
    gl.uniform2i(M.med.u.uGrid, ow, oh);
    gl.uniform2i(M.med.u.uSize, A.w, A.h);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    memcBind(1, null); memcBind(2, null); memcBind(3, null);

    gl.bindFramebuffer(gl.FRAMEBUFFER, dilFbo);
    gl.useProgram(M.dil.p);
    memcBind(0, outTex);
    gl.uniform1i(M.dil.u.uMv, 0);
    gl.uniform2i(M.dil.u.uGrid, ow, oh);
    gl.uniform2i(M.dil.u.uSize, A.w, A.h);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  // Ultra motion field: coarse 8px search -> 4px refinement (+temporal prior, sub-pixel) -> clean-up, run both ways.
  // slot.mvTex: at this frame's positions, pointing into the previous unique frame.
  // slot.mvTexB: at the previous frame's positions, pointing into this one.
  // pu: previous unique slot. Its forward field seeds both searches (negated for the backward one: at the previous
  // frame's own positions it is exactly the opposite of the backward field when motion is steady).
  function memcUltraMv(slot, cur, prev, pu){
    const A = memcAna;
    const ok = !!(pu && pu.hasMv && pu.mvTex && pu.seq === slot.prevSeq);
    const prior = ok ? pu.mvTex : null, prior8 = ok ? (pu.mv8Tex || null) : null;
    memcMeVec(memcLuma[cur], memcLuma[prev], slot.mvFbo, A.fw, A.fh, memcMvRef.tex, prior, 1, slot.mvTex, slot.mvFboD, slot.mv8Fbo, prior8);
    memcMeVec(memcLuma[prev], memcLuma[cur], slot.mvFboB, A.fw, A.fh, memcMvRef.tex, prior, -1, slot.mvTexB, slot.mvFboDB, slot.mvB8Fbo, prior8);
    slot.hasMv = true;
  }

  // Typical gap between UNIQUE source frames (longer than the frame period when the content
  // holds each picture for 2-3 frames, e.g. animation on twos). Drives the lookahead.
  function memcUniqGap(){
    let g = memcPeriod;
    if (memcUDts.length >= 6){
      const srt = memcUDts.slice().sort((x, y) => x - y);
      g = Math.max(g, srt[Math.min(srt.length - 1, Math.floor(srt.length * 0.8))]);
    }
    return Math.min(g, memcPeriod * 4);
  }

  const memcDrawStamps = [];
  let memcCountDraws = false;
  function memcDraw(f0, f1, a){
    const gl = memcGL;
    if (memcCountDraws) memcDrawStamps.push(performance.now());
    // With picture enhance on, the frame goes to a texture at the processing size first; memcEnhPasses takes it from there.
    const mid = memcEnhOn() ? memcEnhTex('mid', memcRingW, memcRingH) : null;
    const up = mid ? 0 : (memcOutW > memcRingW ? 1 : 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, mid ? mid.fbo : null);
    gl.viewport(0, 0, mid ? mid.w : memcCanvas.width, mid ? mid.h : memcCanvas.height);
    if (f1 && a > 0 && memcIsMotion() && memcAna && f1.hasMv && f1.prevSeq === f0.seq && memcPix && f1.mvTexB && f0.luTex && f1.luTex){
      // Per-pixel motion: choose each pixel's vector (FS_PIX), drop stray picks (FS_VMF x4, then mips of the cost),
      // then warp with it (FS_MC3, always bicubic).
      const X = memcProgs.pix, V = memcProgs.vmf, M = memcProgs.mc3;
      gl.bindFramebuffer(gl.FRAMEBUFFER, memcPixRaw.fbo);
      gl.viewport(0, 0, memcAna.w, memcAna.h);
      gl.useProgram(X.p);
      // Ultra: work from the 8px fields and offer the 4px ones (uMvF2/uMvB2) as extra picks and for the which-side
      // check; Advanced passes its one pair twice
      const both = !!(f1.mv8Tex && f1.mvB8Tex);
      memcBind(0, f0.luTex); memcBind(1, f1.luTex);
      memcBind(2, both ? f1.mv8Tex : f1.mvTex); memcBind(3, both ? f1.mvB8Tex : f1.mvTexB);
      memcBind(6, f1.mvTex); memcBind(7, f1.mvTexB);
      gl.uniform1i(X.u.uL0, 0); gl.uniform1i(X.u.uL1, 1); gl.uniform1i(X.u.uMvF, 2); gl.uniform1i(X.u.uMvB, 3);
      gl.uniform1i(X.u.uMvF2, 6); gl.uniform1i(X.u.uMvB2, 7);
      gl.uniform1f(X.u.uA, a);
      gl.uniform2f(X.u.uInvAna, 1 / memcAna.w, 1 / memcAna.h);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      // the vector median four times over: each pass drops stray picks a little further from the rest
      gl.useProgram(V.p); gl.uniform1i(V.u.uPix, 0);
      let src = { tex: memcPixRaw.tex, fbo: memcPixRaw.fbo }, tmp = { tex: memcPixRaw.tex2, fbo: memcPixRaw.fbo2 };
      for (let i = 0; i < 3; i++){
        gl.bindFramebuffer(gl.FRAMEBUFFER, tmp.fbo); memcBind(0, src.tex); gl.drawArrays(gl.TRIANGLES, 0, 3);
        const t = src; src = tmp; tmp = t;
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, memcPix.fbo);
      memcBind(0, src.tex);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      memcBind(2, memcPix.tex); gl.generateMipmap(gl.TEXTURE_2D);
      gl.bindFramebuffer(gl.FRAMEBUFFER, mid ? mid.fbo : null);
      gl.viewport(0, 0, mid ? mid.w : memcCanvas.width, mid ? mid.h : memcCanvas.height);
      gl.useProgram(M.p);
      // the previous pair's motion (at the earlier frame) bends the path where motion speeds up or curves
      const hasP = !!(f0.hasMv && f0.mvTex);
      memcBind(6, null); memcBind(7, null);
      memcBind(0, f0.tex); memcBind(1, f1.tex); memcBind(2, memcPix.tex); memcBind(3, hasP ? (f0.mv8Tex || f0.mvTex) : f1.mvTex);
      gl.uniform1i(M.u.uF0, 0); gl.uniform1i(M.u.uF1, 1); gl.uniform1i(M.u.uPix, 2); gl.uniform1i(M.u.uMvP, 3);
      gl.uniform1f(M.u.uHasP, hasP ? 1 : 0); gl.uniform1i(M.u.uTop, memcPix.levels - 1);
      gl.uniform1f(M.u.uA, a);
      gl.uniform2f(M.u.uInvAna, 1 / memcAna.w, 1 / memcAna.h);
      gl.uniform1f(M.u.uUp, 1);
      gl.uniform2f(M.u.uFall, 0.03 + 0.06 * memcStrength, 0.08 + 0.14 * memcStrength);
    } else if (f1 && a > 0 && memcIsMotion() && memcAna && f1.hasMv && f1.prevSeq === f0.seq && (memcMode !== 'ultra' || f1.mvTexB)){
      const ultra = memcMode === 'ultra';
      const P = ultra ? memcProgs.mc2 : memcProgs.mc;
      gl.useProgram(P.p);
      memcBind(0, f0.tex); memcBind(1, f1.tex); memcBind(2, f1.mvTex);
      gl.uniform1i(P.u.uF0, 0); gl.uniform1i(P.u.uF1, 1);
      if (ultra){
        memcBind(3, f1.mvTexB); memcBind(4, f1.mvTexD); memcBind(5, f1.mvTexDB);
        gl.uniform1i(P.u.uMvF, 2); gl.uniform1i(P.u.uMvB, 3); gl.uniform1i(P.u.uMvDF, 4); gl.uniform1i(P.u.uMvDB, 5);
      } else { memcBind(3, f1.mvTexD); gl.uniform1i(P.u.uMv, 2); gl.uniform1i(P.u.uMvD, 3); }
      gl.uniform1f(P.u.uA, a);
      gl.uniform2f(P.u.uInvAna, 1 / memcAna.w, 1 / memcAna.h);
      gl.uniform1f(P.u.uUp, up);
      gl.uniform2f(P.u.uFall, 0.06 + 0.24 * memcStrength, 0.15 + 0.6 * memcStrength);
    } else {
      const P = memcProgs.blend;
      const second = (f1 && a > 0) ? f1 : f0;
      gl.useProgram(P.p);
      memcBind(0, f0.tex); memcBind(1, second.tex);
      gl.uniform1i(P.u.uF0, 0); gl.uniform1i(P.u.uF1, 1);
      gl.uniform1f(P.u.uA, (f1 && a > 0) ? a : 0);
      gl.uniform1f(P.u.uUp, up);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (mid) memcEnhPasses(mid);
  }

  // ---------- AI upscalers (Picture enhance and the enhanced copy) ----------
  // Small neural upscalers (2x) from www/pp-sr-models.js (built by tools/build_sr_models.py), run as shader passes:
  // QuickSRNet small/medium, XLSR, SESR-M5 (trained on photos), Anime4K S/M/L/VL and ArtCNN C4F16/C4F32/C4F32 sharp (anime). Each layer becomes one pass
  // writing up to 8 textures at once (multiple render targets), so every input pixel is read once per tap for all of
  // its outputs. Features are half floats. A context C = {gl, floatOk, flipY, nets} lets the same code run on the
  // player's engine and on the enhanced-copy job's own canvas. flipY: the frames are stored bottom row first (as the
  // live engine and the native player do); the models were trained top row first, so their taps and the sub-pixel
  // order are mirrored to match. The same model description drives NativeVideoView.kt (srSpec below).
  const SR_MAX_PX = 1280 * 736;
  function srEnsureLoaded(){
    if (window.PP_SR_MODELS) return Promise.resolve(true);
    if (srLoading) return srLoading;
    srLoading = new Promise((res) => {
      const s = document.createElement('script');
      s.src = 'pp-sr-models.js';
      s.onload = () => res(!!window.PP_SR_MODELS);
      s.onerror = () => { srLoading = null; res(false); };
      document.head.appendChild(s);
    });
    return srLoading;
  }
  function srHalf(b64){
    const bin = atob(b64), u = new Uint16Array(bin.length >> 1);
    for (let i = 0; i < u.length; i++) u[i] = bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8);
    const f = new Float32Array(u.length);
    for (let i = 0; i < u.length; i++){
      const h = u[i], s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 31, m = h & 1023;
      f[i] = e === 0 ? s * m * Math.pow(2, -24) : e === 31 ? (m ? NaN : s * Infinity) : s * (1 + m / 1024) * Math.pow(2, e - 15);
    }
    return f;
  }
  const srNum = (v) => { let s = String(+v.toPrecision(6)); if (!/[.e]/.test(s)) s += '.0'; return s; };
  // The shader sources for a model: [{src, out, outs (output texture indices), slots: [{t, part}]}], plus the final
  // pass and the maps' channel counts. G = most textures one pass may write.
  function srSpec(id, G, flipY){
    const M = window.PP_SR_MODELS && window.PP_SR_MODELS[id];
    if (!M) return null;
    const chans = { x: 4 };
    M.layers.forEach(L => { chans[L.out] = L.o; });
    const fy = flipY ? -1 : 1;
    const head = '#version 300 es\nprecision highp float;\nprecision highp int;\nprecision highp sampler2D;\n';
    // The layers run in half precision (mediump): the features are stored as half floats anyway, phone GPUs do half
    // precision math about twice as fast, and a NumPy model of it stays within 2.5/255 of full precision (about
    // 0.1/255 on average). The final pass keeps full precision for its texture coordinates.
    const headL = '#version 300 es\nprecision mediump float;\nprecision highp int;\nprecision mediump sampler2D;\n';
    const fetchFn = M.pad === 'clamp'
      ? 'vec4 F(sampler2D t, ivec2 p){ return texelFetch(t, clamp(p, ivec2(0), uSize - 1), 0); }\n'
      : 'vec4 F(sampler2D t, ivec2 p){ return (p.x < 0 || p.y < 0 || p.x >= uSize.x || p.y >= uSize.y) ? vec4(0.0) : texelFetch(t, p, 0); }\n';
    const passes = [];
    M.layers.forEach(L => {
      const w = srHalf(L.w), b = srHalf(L.b), k = L.k, r = k >> 1, ctot = L.ins.reduce((n, i) => n + i.c, 0);
      const nOut = L.o / 4;
      for (let g0 = 0; g0 < nOut; g0 += G){
        const g1 = Math.min(nOut, g0 + G), outs = [], slots = [];
        const slotOf = (t, part) => { const key = t + ':' + part; let i = slots.findIndex(s => s.key === key); if (i < 0){ slots.push({ key, t, part }); i = slots.length - 1; } return i; };
        for (let j = g0; j < g1; j++) outs.push(j);
        const body = [];
        outs.forEach(j => body.push('  vec4 a' + j + ' = vec4(' + [0, 1, 2, 3].map(o => srNum(b[4 * j + o])).join(', ') + ');'));
        let cOff = 0;
        L.ins.forEach(inp => {
          for (let part = 0; part < inp.c / 4; part++){
            const si = slotOf(inp.t, part);
            for (let ky = 0; ky < k; ky++) for (let kx = 0; kx < k; kx++){
              const terms = [];
              outs.forEach(j => {
                const m = []; let any = false;
                for (let i = 0; i < 4; i++) for (let o = 0; o < 4; o++){
                  const v = w[(((4 * j + o) * ctot + cOff + 4 * part + i) * k + ky) * k + kx];
                  if (v !== 0) any = true;
                  m.push(srNum(v));
                }
                if (any) terms.push('  a' + j + ' += mat4(' + m.join(', ') + ') * v;');
              });
              if (!terms.length) continue;
              const raw = 'F(s' + si + ', p + ivec2(' + (kx - r) + ', ' + fy * (ky - r) + '))';
              body.push('  v = ' + (inp.f === 1 ? 'max(' + raw + ', 0.0)' : inp.f === 2 ? 'max(-' + raw + ', 0.0)' : raw) + ';');
              terms.forEach(t => body.push(t));
            }
          }
          cOff += inp.c;
        });
        outs.forEach(j => {
          if (L.act === 'relu') body.push('  a' + j + ' = max(a' + j + ', 0.0);');
          else if (L.act === 'clip') body.push('  a' + j + ' = clamp(a' + j + ', 0.0, 1.0);');
          if (L.add){ const si = slotOf(L.add, j); body.push('  a' + j + ' += texelFetch(s' + si + ', p, 0);'); }
          body.push('  o' + (j - g0) + ' = a' + j + ';');
        });
        const src = headL + 'uniform ivec2 uSize;\n'
          + slots.map((s, i) => 'uniform sampler2D s' + i + ';').join('\n') + '\n'
          + outs.map((j, i) => 'layout(location = ' + i + ') out vec4 o' + i + ';').join('\n') + '\n'
          + fetchFn + 'void main(){\n  ivec2 p = ivec2(gl_FragCoord.xy);\n  vec4 v;\n' + body.join('\n') + '\n}\n';
        passes.push({ src, out: L.out, outs, slots: slots.map(s => ({ t: s.t, part: s.part })) });
      }
    });
    // depth-to-space: sub-pixel (row, column) of 2x2; with flipY the row counted from the bottom is the other one
    const sub = 'int s = (' + (flipY ? '1 - (q.y & 1)' : '(q.y & 1)') + ') * 2 + (q.x & 1);';
    const fin = head + (M.kind === 'rgb'
      ? 'uniform sampler2D s0, s1, s2;\nout vec4 oc;\nvoid main(){ ivec2 q = ivec2(gl_FragCoord.xy), p = q / 2; ' + sub + '\n'
        + '  oc = vec4(clamp(vec3(texelFetch(s0, p, 0)[s], texelFetch(s1, p, 0)[s], texelFetch(s2, p, 0)[s]), 0.0, 1.0), 1.0); }\n'
      : 'uniform sampler2D s0, sx;\nuniform vec2 uHr;\nout vec4 oc;\nvoid main(){ ivec2 q = ivec2(gl_FragCoord.xy), p = q / 2; ' + sub + '\n'
        + '  vec3 base = texture(sx, (vec2(q) + 0.5) / uHr).rgb;\n  oc = vec4(clamp(base + texelFetch(s0, p, 0)[s], 0.0, 1.0), 1.0); }\n');
    return { name: M.name || id, kind: M.kind, final: M.final, chans, passes, fin };
  }
  window.__ppSrSpec = (id, G, flipY) => srSpec(id, G, flipY);   // for the native player (NativeVideoView.kt)
  function srBind(C, unit, tex){ C.gl.activeTexture(C.gl.TEXTURE0 + unit); C.gl.bindTexture(C.gl.TEXTURE_2D, tex); }
  function srBuild(C, id){
    if (C.nets[id]) return C.nets[id];
    const gl = C.gl;
    if (!gl || !C.floatOk || !window.PP_SR_MODELS || !window.PP_SR_MODELS[id]) return null;
    const G = Math.max(1, Math.min(8, gl.getParameter(gl.MAX_DRAW_BUFFERS) || 4));
    const spec = srSpec(id, G, C.flipY);
    const compile = (src) => {
      const sh = (type, s) => { const o = gl.createShader(type); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o) || 'sr compile'); return o; };
      const p = gl.createProgram();
      gl.attachShader(p, sh(gl.VERTEX_SHADER, '#version 300 es\nvoid main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }\n'));
      gl.attachShader(p, sh(gl.FRAGMENT_SHADER, src));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'sr link');
      return p;
    };
    const passes = spec.passes.map(P => {
      const prog = compile(P.src);
      return { prog, out: P.out, outs: P.outs, slots: P.slots, uSize: gl.getUniformLocation(prog, 'uSize'), locs: P.slots.map((s, i) => gl.getUniformLocation(prog, 's' + i)) };
    });
    const finProg = compile(spec.fin);
    const net = { spec, passes, fin: finProg, finLoc: ['s0', 's1', 's2', 'sx', 'uHr'].reduce((o, n) => (o[n] = gl.getUniformLocation(finProg, n), o), {}), tex: {}, w: 0, h: 0, hr: null };
    C.nets[id] = net;
    return net;
  }
  function srFreeNet(C, net){
    const gl = C.gl; if (!gl || !net) return;
    Object.values(net.tex).forEach(t => { t.texs.forEach(x => gl.deleteTexture(x)); t.fbos.forEach(f => gl.deleteFramebuffer(f)); });
    if (net.hr){ gl.deleteTexture(net.hr.tex); gl.deleteFramebuffer(net.hr.fbo); }
    net.tex = {}; net.hr = null; net.w = net.h = 0;
  }
  function srFreeAll(C){ if (C) Object.values(C.nets).forEach(n => srFreeNet(C, n)); }
  // Feature textures for this frame size: one set per map, plus one framebuffer per pass (its output group).
  function srAlloc(C, net, w, h){
    if (net.w === w && net.h === h) return;
    srFreeNet(C, net);
    const gl = C.gl;
    net.w = w; net.h = h;
    const mk = (fmt, filter, W, H) => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texStorage2D(gl.TEXTURE_2D, 1, fmt, W, H);
      [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER].forEach(p => gl.texParameteri(gl.TEXTURE_2D, p, filter));
      [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach(p => gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE));
      return t;
    };
    Object.keys(net.spec.chans).forEach(name => {
      if (name === 'x') return;
      const texs = [];
      for (let i = 0; i < net.spec.chans[name] / 4; i++) texs.push(mk(gl.RGBA16F, gl.NEAREST, w, h));
      net.tex[name] = { texs, fbos: [] };
    });
    net.passes.forEach(P => {
      const f = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      P.outs.forEach((j, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, net.tex[P.out].texs[j], 0));
      gl.drawBuffers(P.outs.map((j, i) => gl.COLOR_ATTACHMENT0 + i));
      P.fbo = f; net.tex[P.out].fbos.push(f);
    });
    const hrTex = mk(gl.RGBA8, gl.LINEAR, w * 2, h * 2), hrFbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, hrFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, hrTex, 0);
    net.hr = { tex: hrTex, fbo: hrFbo, w: w * 2, h: h * 2 };
  }
  // src: {tex, w, h} (RGBA8, linear) -> {tex, fbo, w, h}: the 2x picture, or null (not ready / failed).
  function srRun(C, id, src){
    const gl = C.gl;
    let net = null;
    try { net = srBuild(C, id); } catch (e){ console.warn('[ai upscale]', e); C.status = 'Could not start this model on this phone.'; C.broken = C.broken || {}; C.broken[id] = true; return null; }
    if (!net) return null;
    srAlloc(C, net, src.w, src.h);
    const texOf = (t, part) => t === 'x' ? src.tex : net.tex[t].texs[part];
    gl.viewport(0, 0, src.w, src.h);
    net.passes.forEach(P => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, P.fbo);
      gl.useProgram(P.prog);
      gl.uniform2i(P.uSize, src.w, src.h);
      P.slots.forEach((s, i) => { srBind(C, i, texOf(s.t, s.part)); gl.uniform1i(P.locs[i], i); });
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    });
    const hr = net.hr;
    gl.bindFramebuffer(gl.FRAMEBUFFER, hr.fbo);
    gl.viewport(0, 0, hr.w, hr.h);
    gl.useProgram(net.fin);
    const fin = net.tex[net.spec.final].texs, L = net.finLoc;
    if (net.spec.kind === 'rgb'){ [0, 1, 2].forEach(i => { srBind(C, i, fin[i]); gl.uniform1i(L['s' + i], i); }); }
    else { srBind(C, 0, fin[0]); gl.uniform1i(L.s0, 0); srBind(C, 1, src.tex); gl.uniform1i(L.sx, 1); gl.uniform2f(L.uHr, hr.w, hr.h); }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    C.status = net.spec.name + ': ' + src.w + '×' + src.h + ' → ' + hr.w + '×' + hr.h;
    return hr;
  }
  // The player's own context (its frames are stored bottom row first).
  function srLive(){
    if (!memcGL) return null;
    if (!srLiveCtx || srLiveCtx.gl !== memcGL) srLiveCtx = { gl: memcGL, floatOk: memcFloatOk, flipY: true, nets: {}, status: '', broken: {} };
    return srLiveCtx;
  }
  // Self-test (developer use): runs one model on raw RGBA pixels (top row first) on a context of its own and returns
  // the 2x RGBA pixels (top row first), to compare against the reference implementation in tools/. flipY tests the
  // bottom-row-first path the player uses.
  window.__ppSrSelfTest = async function(id, rgba, w, h, flipY){
    if (!(await srEnsureLoaded())) return null;
    const cv = document.createElement('canvas'), gl = cv.getContext('webgl2');
    if (!gl) return { error: 'no WebGL2' };
    const C = { gl, floatOk: !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float')), flipY: !!flipY, nets: {}, status: '' };
    const data = new Uint8Array(rgba);
    let up = data;
    if (flipY){ up = new Uint8Array(data.length); for (let y = 0; y < h; y++) up.set(data.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4); }
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, up);
    [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER].forEach(p => gl.texParameteri(gl.TEXTURE_2D, p, gl.LINEAR));
    [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach(p => gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE));
    const t0 = performance.now(), hr = srRun(C, id, { tex: t, w, h });
    if (!hr) return { error: C.status || 'not ready' };
    let out = new Uint8Array(hr.w * hr.h * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, hr.fbo);
    gl.readPixels(0, 0, hr.w, hr.h, gl.RGBA, gl.UNSIGNED_BYTE, out);
    if (flipY){ const o = new Uint8Array(out.length), rw = hr.w * 4; for (let y = 0; y < hr.h; y++) o.set(out.subarray((hr.h - 1 - y) * rw, (hr.h - y) * rw), y * rw); out = o; }
    try { gl.getExtension('WEBGL_lose_context').loseContext(); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); }
    return { w: hr.w, h: hr.h, ms: performance.now() - t0, data: Array.from(out) };
  };

  function memcEnhTex(name, w, h){
    const gl = memcGL, t = memcEnh[name];
    if (t && t.w === w && t.h === h) return t;
    if (t){ gl.deleteFramebuffer(t.fbo); gl.deleteTexture(t.tex); }
    const tex = memcMakeTex(w, h, gl.LINEAR);
    return (memcEnh[name] = { tex, fbo: memcMakeFbo(tex), w, h });
  }
  // mid (the plain frame, processing size) -> [clean-up / deband / anime] -> [edge-aware upscale to the output size]
  // -> adaptive sharpening (FSR-style RCAS: strongest on soft detail, held back on noise and where it would overshoot)
  // -> the canvas. With Compare on, the left half shows the plain frame as it would look without any of this.
  function memcEnhPasses(mid){
    const gl = memcGL, P = memcProgs;
    let src = mid;
    if (enhDeblock || enhDeband || enhAnime){
      const pre = memcEnhTex('pre', mid.w, mid.h), u = P.enhPre.u;
      gl.bindFramebuffer(gl.FRAMEBUFFER, pre.fbo); gl.viewport(0, 0, pre.w, pre.h);
      gl.useProgram(P.enhPre.p); memcBind(0, mid.tex);
      gl.uniform1i(u.uTex, 0); gl.uniform2f(u.uSize, mid.w, mid.h);
      gl.uniform1f(u.uDeblock, enhDeblock ? 1 : 0); gl.uniform1f(u.uDeband, enhDeband ? 1 : 0); gl.uniform1f(u.uAnime, enhAnime ? 1 : 0);
      gl.uniform1f(u.uBlock, 8 * mid.w / Math.max(1, videoEl.videoWidth || mid.w));   // the codec's 8x8 grid at this size
      gl.uniform1f(u.uRad, Math.max(2, 8 * mid.h / 1080));
      memcEnhSeed = (memcEnhSeed + 1) % 997; gl.uniform1f(u.uSeed, memcEnhSeed * 1.37);
      gl.uniform1f(u.uFlipY, 1);   // frames are stored bottom row first
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      src = pre;
    }
    // AI upscaler: 2x when the picture has to be enlarged and is small enough to keep up; the standard pass then fits
    // its result to the output size.
    const C = srLive();
    if (enhAI === 'off') srStatus = '';
    else if (C && !(C.broken && C.broken[enhAI])){
      if (!memcFloatOk) srStatus = 'Not available on this phone (no half-float rendering).';
      else if (!window.PP_SR_MODELS) srStatus = 'Loading\u2026';
      else if (memcOutW <= src.w * 1.15 && memcOutH <= src.h * 1.15) srStatus = 'Not needed: the picture is already as sharp as the screen.';
      else if (src.w * src.h > SR_MAX_PX) srStatus = 'Skipped: over 720p is too big to run live (standard upscaler used).';
      else { const hr = srRun(C, enhAI, src); srStatus = C.status; if (hr) src = hr; }
    } else if (C) srStatus = C.status;
    if (memcOutW !== src.w || memcOutH !== src.h){
      const upT = memcEnhTex('up', memcOutW, memcOutH), u = P.enhUp.u;
      gl.bindFramebuffer(gl.FRAMEBUFFER, upT.fbo); gl.viewport(0, 0, upT.w, upT.h);
      gl.useProgram(P.enhUp.p); memcBind(0, src.tex);
      gl.uniform1i(u.uTex, 0); gl.uniform2f(u.uSrc, src.w, src.h);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      src = upT;
    }
    const u = P.enhFin.u;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, memcCanvas.width, memcCanvas.height);
    gl.useProgram(P.enhFin.p); memcBind(0, src.tex); memcBind(1, mid.tex);
    gl.uniform1i(u.uTex, 0); gl.uniform1i(u.uBefore, 1);
    gl.uniform1f(u.uCon, enhSharp / 100); gl.uniform1f(u.uSplit, enhCompare ? enhCompareX : -1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  let memcShownT = null;   // media time of the frame last drawn
  // hold=true: paused/seeking - show the exact frame for (time - latency), no interpolation.
  function memcPresent(mediaNow, hold){
    if (!memcGL || memcRing.length === 0) return;
    const Ltarget = Math.max(effLatencyMs(), 0) / 1000;
    // Ease toward a new latency (picture runs ~0.65x-1.35x speed while it
    // settles) instead of jumping, so dragging the slider doesn't stutter.
    const nowMs = performance.now();
    let L = Ltarget;
    if (hold || memcLEff == null){ memcLEff = Ltarget; }
    else {
      const dt = Math.min(0.1, Math.max(0, (nowMs - memcLEffAt) / 1000));
      const diff = Ltarget - memcLEff;
      if (Math.abs(diff) > 0.8) memcLEff = Ltarget;
      else { const st = 0.35 * dt; memcLEff += Math.abs(diff) <= st ? diff : Math.sign(diff) * st; }
      L = memcLEff;
    }
    memcLEffAt = nowMs;
    const uGap = memcUniqGap();
    const minE = uGap * 1.15 + 0.004;
    const smoothing = memcSmoothing();
    memcExtraSec = (hold || !smoothing) ? 0 : Math.max(0, minE - L);
    let tt = mediaNow - ((hold || !smoothing) ? L : Math.max(L, minE));
    // Media-time step between presented frames. Scaled by playback speed so "Output up to"
    // is measured per real second: at 0.5x a 60 fps video yields 30 unique frames/s, so it
    // can be filled out to the full output rate instead of just 60.
    const outStep = memcRate() / memcOutFps;
    const smoothOn = !hold && smoothing && outStep < memcPeriod * 0.95;
    // Never step backwards by a hair (clock-estimate jitter would flip the
    // picture back a frame); real seeks/big changes still go through.
    if (hold) memcLastTT = -Infinity;
    else {
      if (tt < memcLastTT && memcLastTT - tt < 0.12) tt = memcLastTT;
      memcLastTT = tt;
    }
    if (smoothOn && nowMs - memcLastDrawMs < 800 / memcOutFps) return;

    // While interpolating, repeated (held) frames are not anchors: blend between the
    // neighboring UNIQUE frames so held pictures glide instead of sitting still then snapping.
    let f0 = null, f1 = null, f0a = null, oldest = null, any = false;
    for (let i = 0; i < memcRing.length; i++){
      const s = memcRing[i];
      if (!s.valid) continue;
      any = true;
      if (!oldest || s.t < oldest.t) oldest = s;
      const skip = smoothOn && s.dup;
      if (s.t <= tt){
        if (!f0a || s.t > f0a.t) f0a = s;
        if (!skip && (!f0 || s.t > f0.t)) f0 = s;
      } else if (!skip && (!f1 || s.t < f1.t)) f1 = s;
    }
    if (!any) return;
    if (!f0) f0 = f0a;
    if (!f0){ f0 = oldest; f1 = null; }
    let a = 0;
    if (smoothOn && f1 && !f1.disc){
      const gap = f1.t - f0.t;
      if (gap > 0 && gap <= Math.max(memcPeriod * 2.6, uGap * 1.25)) a = Math.min(1, Math.max(0, (tt - f0.t) / gap));
    } else {
      f1 = null;
    }
    const key = f0.seq + ':' + (f1 ? f1.seq : 0) + ':' + Math.round(a * 64) + ':' + memcMode;
    if (key === memcLastKey) return;
    memcLastKey = key;
    memcLastDrawMs = nowMs;
    memcShownT = a > 0.5 && f1 ? f1.t : f0.t;
    memcDraw(f0, f1, a);
  }
  // The media time of the frame on screen (frame step counts from it). Only while paused, when the picture holds still.
  // A seek while paused (frame step, dragging the seek bar) shows the frame it lands on. The ring would otherwise still hold
  // the older frames and the held picture is (position - latency), so frame step got stuck showing a frame from before.
  videoEl.addEventListener('seeking', () => { if (memcActive && videoEl.paused) try { memcResetStream(); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); } });
  // ...and draws it once the seek is done: the per-frame callback does not always fire for a seek while paused.
  videoEl.addEventListener('seeked', () => { if (memcActive && videoEl.paused) memcCaptureNow(); });
  window.__ppShownFrameT = () => (memcActive && videoEl.paused && memcShownT != null && memcRing.length) ? memcShownT : null;

  function memcFailHard(e){
    console.warn('[motion smoothing]', e);
    memcFailed = true;
    memcFailWhy = (e && e.message) ? e.message : String(e);
    refreshVideoDelayState();
  }

  // Unique source frames per REAL second: source fps x playback speed (0.5x on 60 fps = 30).
  function memcEffRate(){ return memcRate() / Math.max(memcPeriod, 0.004); }

  function memcOnFrame(now, meta){
    memcVfcId = null;
    if (!memcActive) return;
    memcVfcId = videoEl.requestVideoFrameCallback(memcOnFrame);
    try {
      const ok = memcCapture(meta);
      if (ok && memcMode !== 'off' && memcPeriodN >= 30 && !memcBypass && (memcRate() / memcUniqGap() > memcMaxIn + 1.5 || memcPeriod / memcRate() > 0.125)){
        memcBypass = true;
        refreshVideoDelayState();
        return;
      }
      if (ok && (memcPeriodN === 8 || memcPeriodN === 30)) memcUpdateStatus();
      if (ok && videoEl.paused) memcPresent(videoEl.currentTime, true);
    } catch (e){ memcFailHard(e); }
  }

  function memcTick(ts){
    memcRafId = null;
    if (!memcActive) return;
    try {
      if (!videoEl.paused && !videoEl.ended){
        memcRafId = requestAnimationFrame(memcTick);
        if (memcOffValid) memcPresent((ts - memcOffMs) * (videoEl.playbackRate || 1) / 1000, false);
      } else {
        memcPresent(videoEl.currentTime, true);
      }
    } catch (e){ memcFailHard(e); }
  }

  function memcKickRaf(){
    if (memcRafId == null && memcActive && !videoEl.paused) memcRafId = requestAnimationFrame(memcTick);
  }

  function memcCaptureNow(){
    if (videoEl.readyState < 2) return;
    try {
      if (memcCapture({ mediaTime: videoEl.currentTime, expectedDisplayTime: performance.now(), synthetic: true })){
        memcPresent(videoEl.currentTime, true);
      }
    } catch (e){ memcFailHard(e); }
  }

  function memcStart(){
    if (memcVfcId == null) memcVfcId = videoEl.requestVideoFrameCallback(memcOnFrame);
    if (!memcRunning){
      memcRunning = true;
      memcResetStream();
      memcCaptureNow();
    }
    memcKickRaf();
  }

  function memcStop(){
    if (memcVfcId != null && 'cancelVideoFrameCallback' in videoEl) videoEl.cancelVideoFrameCallback(memcVfcId);
    memcVfcId = null;
    if (memcRafId != null) cancelAnimationFrame(memcRafId);
    memcRafId = null;
    if (memcRunning){
      memcRunning = false;
      memcFreeResources();
      memcExtraSec = 0;
      memcLEff = null; memcLastTT = -Infinity;
    }
  }

  // Native video (beta): the same settings drive the native renderer's port of this engine (NativeVideoView.kt).
  // The picture delay there is just the Bluetooth latency: the native player keeps sound and picture in sync itself,
  // so the web decoder's +300 ms compensation doesn't apply.
  // The settings as the native renderer takes them (also sent to the VLC player, which draws through the same renderer).
  function nativeMemcConfig(){
    let strength = 0.5; try { strength = memcStrength; } catch(e){ if (typeof ppCaught === "function") ppCaught(e); }   // declared further down the file
    // PressPod's screen is a small picture at its own frame rate: no frames in between, and no upscaling or sharpening
    // but at Full res. The delay stays, it keeps sound and picture together.
    const pod = ppPodOn(), enh = !!enhMaster && !(pod && !(window.PPPod && PPPod.full()));
    return {
      mode: (memcMode !== 'off' && !perfLightActive() && !pod) ? memcMode : 'off',
      delayMs: Math.max(0, subtitleLatencyMs || 0),
      maxIn: memcMaxIn, outFps: memcOutFps, strength, quality: memcQuality,
      // Picture enhance only when its Apply button is on
      upscale: enh ? memcUpscale : 0, sharp: enh ? enhSharp / 100 : 0, deband: enh && enhDeband, deblock: enh && enhDeblock,
      anime: enh && enhAnime, compare: enh && enhCompare, split: Math.round(enhCompareX * 1000) / 1000, ai: enh ? enhAI : 'off'
    };
  }
  function nativeMemcPush(){
    if (!(window.PPNative && PPNative.videoActive && PPNative.videoActive() && PPNative.setMemc)) return;
    PPNative.setMemc(nativeMemcConfig());
    // The AI upscaler's shader passes, built here once and handed to the native engine (8 outputs per pass, frames
    // stored bottom row first there too).
    // Built once per model: the bridge sends each model only once anyway, and building the shader source is heavy
    // (it ran on every Compare drag move and every 700 ms poll below).
    if (enhMaster && enhAI !== 'off' && PPNative.setSrModel && !nativeSrBuilt[enhAI]){
      if (window.PP_SR_MODELS){ try { const sp = srSpec(enhAI, 8, true); if (sp){ PPNative.setSrModel(enhAI, sp); nativeSrBuilt[enhAI] = true; } } catch (e){ console.warn('[ai upscale]', e); } }
      else srEnsureLoaded();
    }
  }
  var nativeSrBuilt = {};   // var: nativeMemcPush can run before this line is reached
  setInterval(nativeMemcPush, 700);   // sliders change these without calling memcSync; the bridge only sends changes
  if (window.PPNative) PPNative.hooks.memcStatus = (st) => {
    memcExtraSec = Math.max(0, (st && st.extraMs) || 0) / 1000;    // subtitles follow the extra picture lag, as on the web
    memcUpdateStatus();
  };

  // Idempotent, no recursion: refreshVideoDelayState() calls this first.
  function memcSync(){
    nativeMemcPush();
    const want = !(window.PPNative && PPNative.videoActive()) && memcWanted() && memcInitGL();
    memcActive = want;
    document.body.classList.toggle('memc-active', want);
    if (want) memcStart(); else memcStop();
    memcUpdateStatus();
  }

  // Native video (beta) draws outside the page, so the web MEMC has no frames to work with: stop it when native video starts.
  window.addEventListener('pp-native-video', () => refreshVideoDelayState());
  window.addEventListener('pppodcover', () => { const t = tracks[currentIndex]; if (t && t.kind === 'video') refreshVideoDelayState(); });

  function setMemcMode(m){
    if (m !== 'off' && m !== 'blend' && m !== 'motion' && m !== 'ultra') m = 'off';
    memcMode = m;
    try { localStorage.setItem(MEMC_KEY, m); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); }
    memcBypass = false;
    memcResetStream();
    memcUpdateUI();
    refreshVideoDelayState();
  }
  memcModeBtns.forEach(b => b.addEventListener('click', () => setMemcMode(b.dataset.memcMode)));
  // The modes as a list with what each is good at (window.ppPickList, the same list as the AI pickers). A hidden <select>
  // stands in for the four buttons, which stay in the page (hidden) for anything that clicks them.
  (function(){
    const first = document.querySelector('[data-memc-mode]'), row = first && first.parentElement;
    if (!row || !window.ppPickList) return;
    const MEMC_INFO = {
      off:    { n: 'Off', pro: 'the video plays as it was made, with no extra frame of delay', con: '24 and 30 fps video can look juddery on a fast screen', use: 'When you like the original look, or to save battery.' },
      blend:  { n: 'Simple', pro: 'light on the GPU: works on almost any phone', con: 'blends neighboring frames, so fast motion looks soft or doubled rather than smooth', use: 'Older or low-power phones.' },
      motion: { n: 'Advanced', pro: 'tracks motion between frames, so pans and movement look smooth', con: 'needs a stronger GPU; fast or busy motion can warp around edges', use: 'Most recent phones. The strength slider trades smoothness against artifacts.' },
      ultra:  { n: 'Ultra', pro: 'finer motion tracking in both directions, with cleaner edges around moving objects', con: 'the heaviest mode: needs a strong GPU and uses the most battery', use: 'Recent high-end phones.' }
    };
    const sel = document.createElement('select'); sel.id = 'memc-mode-select'; sel.setAttribute('aria-label', 'Motion smoothing mode');
    sel.innerHTML = Object.keys(MEMC_INFO).map(k => '<option value="' + k + '">' + MEMC_INFO[k].n + '</option>').join('');
    sel.value = memcMode;
    row.after(sel); row.style.display = 'none';
    window.ppPickList(sel, { info: MEMC_INFO, max: 'none' });
    sel.addEventListener('change', () => setMemcMode(sel.value));
  })();

  function memcUpdateSliders(){
    memcThreshEl.value = memcMaxIn; memcOutEl.value = memcOutFps;
    memcThreshValEl.textContent = memcMaxIn + ' fps';
    memcOutValEl.textContent = memcOutFps + ' fps';
  }
  memcThreshEl.addEventListener('input', () => {
    memcMaxIn = parseInt(memcThreshEl.value, 10) || 50;
    memcUpdateSliders();
    try { localStorage.setItem(MEMC_IN_KEY, String(memcMaxIn)); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); }
    memcResetSource();
    refreshVideoDelayState();
  });
  memcOutEl.addEventListener('input', () => {
    memcOutFps = parseInt(memcOutEl.value, 10) || 120;
    memcUpdateSliders();
    memcLastKey = '';
    try { localStorage.setItem(MEMC_OUT_KEY, String(memcOutFps)); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); }
    memcUpdateStatus();
  });
  memcUpdateSliders();
  const memcSpeedEl = document.getElementById('memc-speed-toggle');
  if (memcSpeedEl){
    memcSpeedEl.checked = memcSpeedAware;
    memcSpeedEl.addEventListener('change', () => {
      memcSpeedAware = memcSpeedEl.checked;
      try { localStorage.setItem(MEMC_SPEED_KEY, memcSpeedAware ? '1' : '0'); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); }
      memcBypass = false;       // re-judge the skip with the new rule
      memcLastKey = '';
      memcResetStream();
      refreshVideoDelayState();
      memcUpdateStatus();
    });
  }

  const memcStrEl = document.getElementById('memc-str'), memcStrValEl = document.getElementById('memc-str-val');
  const MEMC_STR_KEY = 'playerMemcStrength';
  let memcStrength = 0.5;
  try { const v = parseInt(localStorage.getItem(MEMC_STR_KEY), 10); if (v >= 0 && v <= 100) memcStrength = v / 100; } catch (e){}
  function memcUpdateStrength(){
    memcStrEl.value = Math.round(memcStrength * 100);
    memcStrValEl.textContent = Math.round(memcStrength * 100) + '%';
  }
  memcStrEl.addEventListener('input', () => {
    memcStrength = (parseInt(memcStrEl.value, 10) || 0) / 100;
    memcUpdateStrength();
    memcLastKey = '';
    try { localStorage.setItem(MEMC_STR_KEY, String(Math.round(memcStrength * 100))); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); }
    if (memcActive && videoEl.paused) try { memcPresent(videoEl.currentTime, true); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); }
  });
  memcUpdateStrength();

  const memcDelayTog = document.getElementById('memc-delay-gl-toggle');
  if (memcDelayTog){
    memcDelayTog.checked = memcDelayGL;
    memcDelayTog.addEventListener('change', () => {
      memcDelayGL = memcDelayTog.checked;
      try { localStorage.setItem(MEMC_DELAY_KEY, memcDelayGL ? '1' : '0'); } catch(e){ if (typeof ppCaught === "function") ppCaught(e); }
      refreshVideoDelayState();
    });
  }

