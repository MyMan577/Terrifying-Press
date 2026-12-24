// The visualizers' drawing, done by the graphics chip (window.PPGL2D).
// PPGL2D(canvas) gives an object that takes the few drawing calls the bar visualizers make, by the same names as a 2D
// canvas (17-sidebar-resize-visualizer.js and pp-layout-viz.js draw on either), or null where WebGL can't be used, and the
// caller then draws on a plain 2D canvas. A plain canvas works out the shape of every bar and glow on the processor, then
// hands the picture over, 60 times a second; here one small list of boxes goes to the graphics chip in one call.
//
// It knows only this much, which is all they use:
//   lines (moveTo / lineTo, round or flat ends, setLineDash with an even pattern), whole circles (arc), rounded boxes
//   (rect / roundRect), stroked; the band between two arcs round the same middle, filled with a radial gradient from the
//   inner to the outer one (up to three stops, one color); fillRect with one color or an up-and-down gradient; clearRect
//   (always the whole canvas: it starts a new picture); setTransform with one scale.
// And one thing of its own, for the lines Wave and Scope draw (canLines says whether it can be used):
//   lines(list, opt): up to four long lines, the first at the bottom: { p:[x0, y0, x1, y1, ...], n:points, cut:where a new
//   piece starts, w:width, c:color, fade:1 to let it fade out at both sides of the canvas }, in the canvas's own dots.
//   opt.keep: how much of the last picture stays (Scope's afterglow). opt.band: { y, h, c }: a soft band behind the lines.
//   A see-through line must not get darker where it crosses or joins itself, so each line is first drawn on its own in one
//   color channel of a hidden picture (the strongest value wins), and all four are colored in one go from there.
// Colors are 'rgba(...)' texts or [r, g, b, a] (a from 0 to 1), which saves making and reading a text for every bar.
// The picture is handed over by itself when the drawing code has finished.
(function(){
  'use strict';
  var VS = 'attribute vec2 aP;attribute vec2 aL;attribute vec4 aA;attribute vec4 aC;attribute vec4 aQ;uniform vec2 uS;varying vec2 l;varying vec4 a;varying vec4 c;varying vec4 q;' +
    'void main(){l=aL;a=aA;c=aC;q=aQ;gl_Position=vec4(aP.x*uS.x-1.0,1.0-aP.y*uS.y,0.0,1.0);}';
  var FS = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n' +
    'varying vec2 l;varying vec4 a;varying vec4 c;varying vec4 q;' +
    // how much of a dot at x lies between two edges
    'float ov(float x,float e,float f){return clamp(min(x+0.5,f)-max(x-0.5,e),0.0,1.0);}' +
    'void main(){float v=1.0,al=c.a;' +
    'if(q.x<0.5){float y=ov(l.y,-a.y,a.y),d=max(-l.x,l.x-a.x);' +                                   // a line: length, half width, round ends, dash step; dash
      'if(a.z>0.5){v=d>0.0?clamp(a.y-length(vec2(d,l.y))+0.5,0.0,1.0):y;}else{v=y*ov(l.x,0.0,a.x);}' +
      'if(a.w>0.0){float m=mod(l.x,a.w);v*=min(1.0,ov(m,0.0,q.y)+ov(m-a.w,0.0,q.y));}}' +
    'else if(q.x<1.5){v=ov(length(l),a.x-a.y,a.x+a.y);}' +                                           // a circle: radius, half width
    'else if(q.x<2.5){float r=length(l);v=ov(r,a.x,a.y);if(a.z<3.1)v*=clamp(r*sin(clamp(a.z-abs(atan(l.y,l.x)),-1.5,1.5))+0.5,0.0,1.0);' +   // a band: radii, half angle, last alpha; middle alpha, its place
      'float t=clamp((r-a.x)/(a.y-a.x),0.0,1.0);al=t<q.z?mix(c.a,q.y,t/q.z):mix(q.y,a.w,(t-q.z)/max(1.0-q.z,0.0001));}' +
    'else if(q.x<3.5){vec2 k=abs(l)-a.xy+a.z;v=ov(length(max(k,0.0))+min(max(k.x,k.y),0.0)-a.z,-a.w,a.w);}' +   // a rounded box: half sizes, corner, half width
    'else{v=ov(l.x,0.0,a.x)*ov(l.y,0.0,a.y);}' +                                                      // a filled box
    'float o=al*v;gl_FragColor=vec4(c.rgb*o,o);}';
  // the hidden picture: a piece of a line, in the channel its mask says
  var VL = 'attribute vec2 aP;attribute vec4 aL;attribute vec4 aM;uniform vec2 uS;varying vec4 l;varying vec4 m;void main(){l=aL;m=aM;gl_Position=vec4(aP.x*uS.x-1.0,1.0-aP.y*uS.y,0.0,1.0);}';
  var PR = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n';
  var FL = PR + 'varying vec4 l;varying vec4 m;void main(){float d=max(max(-l.x,l.x-l.z),0.0);gl_FragColor=m*clamp(l.w-length(vec2(d,l.y))+0.5,0.0,1.0);}';
  // the coloring: the last picture (faded), the band, then the four lines over each other
  var VC = 'attribute vec2 aP;uniform vec2 uS;varying vec2 u;varying vec2 p;void main(){p=aP;u=vec2(aP.x*uS.x*0.5,1.0-aP.y*uS.y*0.5);gl_Position=vec4(aP.x*uS.x-1.0,1.0-aP.y*uS.y,0.0,1.0);}';
  var FC = PR + 'varying vec2 u;varying vec2 p;uniform sampler2D tL;uniform sampler2D tO;uniform vec4 c0;uniform vec4 c1;uniform vec4 c2;uniform vec4 c3;uniform vec4 uF;uniform float uK;uniform float uW;uniform vec4 bC;uniform vec2 bY;' +
    'vec4 on(vec4 o,vec4 c,float v){float a=c.a*v;return vec4(c.rgb*a,a)+o*(1.0-a);}' +
    'void main(){vec4 v=texture2D(tL,u),o=vec4(0.0);float e=clamp(min(p.x,uW-p.x)/(0.12*uW),0.0,1.0);v*=mix(vec4(1.0),vec4(e),uF);' +
    'if(uK>0.0)o=max(texture2D(tO,u)*uK-0.002,0.0);' +
    'if(bC.a>0.0)o=on(o,bC,clamp(1.0-abs(p.y-bY.x)/bY.y,0.0,1.0));' +
    'o=on(o,c0,v.r);o=on(o,c1,v.g);o=on(o,c2,v.b);o=on(o,c3,v.a);gl_FragColor=o;}';
  var FT = PR + 'varying vec2 u;varying vec2 p;uniform sampler2D tL;void main(){gl_FragColor=texture2D(tL,u);}';
  var F = 18, MAX = 3000, SEG = 48;   // numbers per corner, most boxes in one picture, pieces of a circle
  var cache = new Map();
  function color(s){
    if (typeof s !== 'string') return s;
    var c = cache.get(s); if (c) return c;
    var m = /rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)(?:[ ,\/]+([\d.]+))?/i.exec(s);
    c = m ? [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]] : [255, 255, 255, 1];
    if (cache.size > 400) cache.clear();
    cache.set(s, c); return c;
  }
  function Grad(x0, y0, r0, y1, r1){ this.x = x0; this.y0 = y0; this.r0 = r0; this.y1 = y1; this.r1 = r1; this.s = []; }
  Grad.prototype.addColorStop = function(o, c){ this.s.push([o, color(c)]); };

  function shader(gl, type, src){ var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error('visualizer shader: ' + gl.getShaderInfoLog(s)); return s; }

  function Ctx(cv, gl){
    this.gl = gl; this.canvas = cv; this.n = 0; this.k = 1; this.due = false; this.data = new Float32Array(MAX * 4 * F);
    this.lineWidth = 1; this.lineCap = 'butt'; this.lineJoin = 'miter'; this.strokeStyle = this.fillStyle = [255, 255, 255, 1]; this.dash = null;
    this.G = []; this.beginPath(); this.setup();
    var me = this;
    this.done = function(){ me.due = false; me.flush(); };
    cv.addEventListener('webglcontextlost', function(e){ e.preventDefault(); me.ok = false; setTimeout(function(){ if (!me.ok && !me.trial && !document.hidden){ me.dead = true; able = false; } }, 5000); });   // the chip's memory can be taken away; it normally comes back at once
    cv.addEventListener('webglcontextrestored', function(){ try { me.setup(); } catch(e){ if (typeof ppCaught === 'function') ppCaught(e); } });
  }
  Ctx.prototype = {
    setup: function(){
      var gl = this.gl, p = gl.createProgram();
      gl.attachShader(p, shader(gl, gl.VERTEX_SHADER, VS)); gl.attachShader(p, shader(gl, gl.FRAGMENT_SHADER, FS)); gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error('visualizer program: ' + gl.getProgramInfoLog(p));
      this.p = p; gl.useProgram(p); this.uS = gl.getUniformLocation(p, 'uS');
      var ix = new Uint16Array(MAX * 6); for (var i = 0, v = 0; i < ix.length; i += 6, v += 4){ ix[i] = v; ix[i + 1] = v + 1; ix[i + 2] = v + 2; ix[i + 3] = v + 2; ix[i + 4] = v + 1; ix[i + 5] = v + 3; }
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW);
      this.buf = gl.createBuffer(); this.at = [['aP', 2, 0], ['aL', 2, 2], ['aA', 4, 4], ['aC', 4, 8], ['aQ', 4, 12]].map(function(x){ return [gl.getAttribLocation(p, x[0]), x[1], x[2] * 4]; });
      this.use(p, this.buf, this.at, F * 4);
      this.max = gl.getExtension('EXT_blend_minmax'); this.canLines = !!this.max && (lineOk || able === false); this.X = null;      // the lines' own programs are made when first used
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.clearColor(0, 0, 0, 0);
      this.ok = true;
    },
    soon: function(){ if (!this.due){ this.due = true; Promise.resolve().then(this.done); } },
    use: function(p, buf, at, step){
      var gl = this.gl, i; gl.useProgram(p); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      for (i = 0; i < at.length; i++){ gl.enableVertexAttribArray(at[i][0]); gl.vertexAttribPointer(at[i][0], at[i][1], gl.FLOAT, false, step, at[i][2]); }
      for (; i < 5; i++) gl.disableVertexAttribArray(i);
    },
    flush: function(){
      var gl = this.gl, w = this.canvas.width, h = this.canvas.height, G = this.G, from = 0; if (!this.ok || !w || !h) return;
      gl.viewport(0, 0, w, h); gl.clear(gl.COLOR_BUFFER_BIT);
      if (this.n) gl.bufferData(gl.ARRAY_BUFFER, this.data.subarray(0, this.n * 4 * F), gl.DYNAMIC_DRAW);
      if (this.n) gl.uniform2f(this.uS, 2 / w, 2 / h);
      for (var i = 0; i <= G.length; i++){
        var to = i < G.length ? G[i].at : this.n;
        if (to > from) gl.drawElements(gl.TRIANGLES, (to - from) * 6, gl.UNSIGNED_SHORT, from * 12);
        from = to;
        if (i < G.length){ this.group(G[i], w, h); this.use(this.p, this.buf, this.at, F * 4); }
      }
    },
    lines: function(list, opt){ this.G.push({ at:this.n, list:list, opt:opt || {} }); this.soon(); },
    extra: function(){
      if (this.X) return this.X;
      var gl = this.gl, me = this, X = { data:new Float32Array(0), r:[], t:-1e9 };
      function prog(vs, fs, at){ var p = gl.createProgram(); gl.attachShader(p, shader(gl, gl.VERTEX_SHADER, vs)); gl.attachShader(p, shader(gl, gl.FRAGMENT_SHADER, fs));
        at.forEach(function(n, i){ gl.bindAttribLocation(p, i, n); }); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error('visualizer lines: ' + gl.getProgramInfoLog(p));
        var u = {}; ['uS', 'tL', 'tO', 'c0', 'c1', 'c2', 'c3', 'uF', 'uK', 'uW', 'bC', 'bY'].forEach(function(n){ u[n] = gl.getUniformLocation(p, n); }); return { p:p, u:u }; }
      X.line = prog(VL, FL, ['aP', 'aL', 'aM']); X.col = prog(VC, FC, ['aP']); X.put = prog(VC, FT, ['aP']);
      X.buf = gl.createBuffer(); X.box = gl.createBuffer(); X.pics = [];
      return (this.X = X);
    },
    // a hidden picture as big as the canvas: 0 the lines, 1 and 2 the afterglow (last and next)
    pic: function(i, w, h){
      var gl = this.gl, X = this.X, P = X.pics[i];
      if (P && P.w === w && P.h === h) return P;
      if (P){ gl.deleteTexture(P.t); gl.deleteFramebuffer(P.f); }
      P = X.pics[i] = { w:w, h:h, t:gl.createTexture(), f:gl.createFramebuffer() };
      gl.bindTexture(gl.TEXTURE_2D, P.t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, P.f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, P.t, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      return P;
    },
    group: function(g, w, h){
      var gl = this.gl, X = this.extra(), L = g.list, o = g.opt, i, j, k, tot = 0, x0 = w, y0 = h, x1 = 0, y1 = 0;
      for (i = 0; i < L.length; i++) tot += L[i].n;
      if (X.data.length < tot * 40) X.data = new Float32Array(tot * 40);
      var d = X.data, q = 0;
      for (i = 0; i < L.length; i++){
        var p = L[i].p, hw = L[i].w / 2, m = hw + 1;
        for (k = 1; k < L[i].n; k++){
          if (k === L[i].cut) continue;
          var ax = p[k * 2 - 2], ay = p[k * 2 - 1], dx = p[k * 2] - ax, dy = p[k * 2 + 1] - ay, len = Math.sqrt(dx * dx + dy * dy);
          if (len > 0){ dx /= len; dy /= len; } else dx = 1;
          for (j = 0; j < 4; j++){
            var lx = j < 2 ? -m : len + m, ly = j & 1 ? m : -m, x = ax + dx * lx - dy * ly, y = ay + dy * lx + dx * ly;
            d[q] = x; d[q + 1] = y; d[q + 2] = lx; d[q + 3] = ly; d[q + 4] = len; d[q + 5] = hw; d[q + 6] = i === 0 ? 1 : 0; d[q + 7] = i === 1 ? 1 : 0; d[q + 8] = i === 2 ? 1 : 0; d[q + 9] = i === 3 ? 1 : 0; q += 10;
            if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
          }
        }
      }
      if (o.band){ x0 = 0; x1 = w; y0 = Math.min(y0, o.band.y - o.band.h); y1 = Math.max(y1, o.band.y + o.band.h); }
      var keep = o.keep || 0, t = performance.now();
      if (keep){                                            // the afterglow reaches as far as the last ten pictures did; older ones have faded away
        if (!(t - X.t < 300) || X.w !== w || X.h !== h){ X.r = []; keep = 0; }
        X.t = t; X.w = w; X.h = h; X.r.push([y0, y1]); if (X.r.length > 10) X.r.shift();
        X.r.forEach(function(r){ if (r[0] < y0) y0 = r[0]; if (r[1] > y1) y1 = r[1]; }); x0 = 0; x1 = w;
      }
      x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0)); x1 = Math.min(w, Math.ceil(x1)); y1 = Math.min(h, Math.ceil(y1));
      if (!(x1 > x0 && y1 > y0)) return;
      var hid = this.pic(0, w, h);
      gl.enable(gl.SCISSOR_TEST); gl.scissor(x0, h - y1, x1 - x0, y1 - y0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, hid.f); gl.clear(gl.COLOR_BUFFER_BIT);
      this.use(X.line.p, X.buf, [[0, 2, 0], [1, 4, 8], [2, 4, 24]], 40); gl.uniform2f(X.line.u.uS, 2 / w, 2 / h);
      gl.bufferData(gl.ARRAY_BUFFER, d.subarray(0, q), gl.DYNAMIC_DRAW); gl.blendEquation(this.max.MAX_EXT); gl.drawElements(gl.TRIANGLES, q / 40 * 6, gl.UNSIGNED_SHORT, 0); gl.blendEquation(gl.FUNC_ADD);
      // colored: straight on the canvas, or into the next afterglow picture and that on the canvas
      var next = o.keep ? this.pic(2, w, h) : null, last = o.keep ? this.pic(1, w, h) : null, u = X.col.u;
      gl.bindFramebuffer(gl.FRAMEBUFFER, next ? next.f : null);
      this.use(X.col.p, X.box, [[0, 2, 0]], 8); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([x0, y0, x0, y1, x1, y0, x1, y1]), gl.DYNAMIC_DRAW);
      gl.uniform2f(u.uS, 2 / w, 2 / h); gl.uniform1i(u.tL, 0); gl.uniform1i(u.tO, 1); gl.uniform1f(u.uK, keep); gl.uniform1f(u.uW, w);
      for (i = 0; i < 4; i++){ var c = L[i] ? color(L[i].c) : [0, 0, 0, 0]; gl.uniform4f(u['c' + i], c[0] / 255, c[1] / 255, c[2] / 255, c[3]); }
      gl.uniform4f(u.uF, L[0] && L[0].fade ? 1 : 0, L[1] && L[1].fade ? 1 : 0, L[2] && L[2].fade ? 1 : 0, L[3] && L[3].fade ? 1 : 0);
      var b = o.band ? color(o.band.c) : [0, 0, 0, 0]; gl.uniform4f(u.bC, b[0] / 255, b[1] / 255, b[2] / 255, b[3]); gl.uniform2f(u.bY, o.band ? o.band.y : 0, o.band ? o.band.h : 1);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, last ? last.t : null); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, hid.t);
      if (next) gl.disable(gl.BLEND);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      if (next){
        gl.enable(gl.BLEND); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.useProgram(X.put.p); gl.uniform2f(X.put.u.uS, 2 / w, 2 / h); gl.uniform1i(X.put.u.tL, 0); gl.bindTexture(gl.TEXTURE_2D, next.t);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        X.pics[1] = next; X.pics[2] = last;
      }
      gl.disable(gl.SCISSOR_TEST);
    },
    // one box with its four corners: places, the same places as the shape sees them, and what the shape is
    quad: function(P, L, a0, a1, a2, a3, c, q0, q1, q2, c2){
      if (this.n >= MAX) return;
      var d = this.data, o = this.n++ * 4 * F;
      for (var i = 0; i < 4; i++, o += F){
        var e = c2 && i > 1 ? c2 : c;
        d[o] = P[i * 2]; d[o + 1] = P[i * 2 + 1]; d[o + 2] = L[i * 2]; d[o + 3] = L[i * 2 + 1];
        d[o + 4] = a0; d[o + 5] = a1; d[o + 6] = a2; d[o + 7] = a3;
        d[o + 8] = e[0] / 255; d[o + 9] = e[1] / 255; d[o + 10] = e[2] / 255; d[o + 11] = e[3];
        d[o + 12] = q0; d[o + 13] = q1; d[o + 14] = q2;
      }
      this.soon();
    },
    ring: function(x, y, r, out, a0, a1, a2, a3, c, q0, q1, q2){          // a band round a middle, in pieces, so its empty inside costs nothing
      out = out / Math.cos(Math.PI / SEG); r = Math.max(0, r);
      var px = Math.cos(0), py = Math.sin(0);
      for (var i = 1; i <= SEG; i++){
        var t = i / SEG * Math.PI * 2, nx = Math.cos(t), ny = Math.sin(t);
        T[0] = px * r; T[1] = py * r; T[2] = nx * r; T[3] = ny * r; T[4] = px * out; T[5] = py * out; T[6] = nx * out; T[7] = ny * out;
        for (var j = 0; j < 8; j += 2){ U[j] = T[j] + x; U[j + 1] = T[j + 1] + y; }
        this.quad(U, T, a0, a1, a2, a3, c, q0, q1, q2);
        px = nx; py = ny;
      }
    },
    setTransform: function(a){ this.k = a; },
    setLineDash: function(d){ this.dash = d && d.length === 2 && d[1] > 0 ? d : null; },
    clearRect: function(){ this.n = 0; this.G.length = 0; this.soon(); },
    beginPath: function(){ this.L = []; this.A = []; this.B = null; },
    closePath: function(){},
    moveTo: function(x, y){ this.x = x; this.y = y; },
    lineTo: function(x, y){ this.L.push(this.x, this.y, x, y); this.x = x; this.y = y; },
    arc: function(x, y, r, a, b){ this.A.push(x, y, r, a, b); },
    rect: function(x, y, w, h){ this.B = [x, y, w, h, 0]; },
    roundRect: function(x, y, w, h, r){ this.B = [x, y, w, h, Math.max(0, Math.min(+r || 0, w / 2, h / 2))]; },
    createRadialGradient: function(x, y, r0, x1, y1, r1){ return new Grad(x, y, r0, y1, r1); },
    createLinearGradient: function(x0, y0, x1, y1){ return new Grad(x0, y0, 0, y1, 0); },
    stroke: function(){
      var k = this.k, hw = this.lineWidth * k / 2, c = color(this.strokeStyle), i;
      if (!(c[3] > 0) || !(hw > 0)) return;
      var round = this.lineCap === 'round' ? 1 : 0, ds = this.dash ? (this.dash[0] + this.dash[1]) * k : 0, on = this.dash ? this.dash[0] * k : 0;
      for (i = 0; i < this.L.length; i += 4){
        var x = this.L[i] * k, y = this.L[i + 1] * k, dx = this.L[i + 2] * k - x, dy = this.L[i + 3] * k - y, len = Math.hypot(dx, dy); if (!(len > 0)){ if (!round) continue; dx = 1; dy = 0; }   // no length with round ends is a dot
        else { dx /= len; dy /= len; }
        var m = round ? hw + 1 : 1, a = -m, b = len + m, w = hw + 1;
        T[0] = a; T[1] = -w; T[2] = a; T[3] = w; T[4] = b; T[5] = -w; T[6] = b; T[7] = w;
        for (var j = 0; j < 8; j += 2){ U[j] = x + dx * T[j] - dy * T[j + 1]; U[j + 1] = y + dy * T[j] + dx * T[j + 1]; }
        this.quad(U, T, len, hw, round, ds, c, 0, on, 0);
      }
      for (i = 0; i < this.A.length; i += 5){ var r = this.A[i + 2] * k; this.ring(this.A[i] * k, this.A[i + 1] * k, r - hw - 1, r + hw + 1, r, hw, 0, 0, c, 1, 0, 0); }
      if (this.B){
        var hx = this.B[2] * k / 2, hy = this.B[3] * k / 2, cx = this.B[0] * k + hx, cy = this.B[1] * k + hy, rd = this.B[4] * k, g = hw + 1.5;
        var ex = hx + g, ey = hy + g, iy = Math.max(0, hy - rd - g), ix = Math.max(0, hx - Math.max(g, rd * 0.3 + g));
        this.part(cx, cy, -ex, -ey, ex, -iy, hx, hy, rd, hw, c); this.part(cx, cy, -ex, iy, ex, ey, hx, hy, rd, hw, c);
        if (iy > 0){ this.part(cx, cy, -ex, -iy, -ix, iy, hx, hy, rd, hw, c); this.part(cx, cy, ix, -iy, ex, iy, hx, hy, rd, hw, c); }
      }
    },
    part: function(cx, cy, x0, y0, x1, y1, a0, a1, a2, a3, c){
      T[0] = x0; T[1] = y0; T[2] = x1; T[3] = y0; T[4] = x0; T[5] = y1; T[6] = x1; T[7] = y1;
      for (var j = 0; j < 8; j += 2){ U[j] = T[j] + cx; U[j + 1] = T[j + 1] + cy; }
      this.quad(U, T, a0, a1, a2, a3, c, 3, 0, 0);
    },
    fill: function(){
      var A = this.A, g = this.fillStyle; if (A.length < 10 || !(g instanceof Grad) || !g.s.length) return;
      var k = this.k, x = A[0] * k, y = A[1] * k, r0 = Math.min(A[2], A[7]) * k, r1 = Math.max(A[2], A[7]) * k, s = g.s;
      if (!(r1 > r0)) return;
      var first = s[0][1], last = s[s.length - 1][1], mid = s.length > 2 ? s[1] : [0.5, [0, 0, 0, (first[3] + last[3]) / 2]], c = [first[0], first[1], first[2], first[3]];
      var sweep = Math.abs(A[4] - A[3]);
      if (sweep > 6.28){ this.ring(x, y, r0 - 1, r1 + 1, r0, r1, 4, last[3], c, 2, mid[1][3], mid[0]); return; }
      var ha = sweep / 2, am = (A[3] + A[4]) / 2, ca = Math.cos(am), sa = Math.sin(am), tn = Math.tan(ha), a = Math.max(0, (r0 - 1) * Math.cos(ha) - 1), b = r1 + 1;
      T[0] = a; T[1] = -a * tn - 2; T[2] = a; T[3] = a * tn + 2; T[4] = b; T[5] = -b * tn - 2; T[6] = b; T[7] = b * tn + 2;
      for (var j = 0; j < 8; j += 2){ U[j] = x + ca * T[j] - sa * T[j + 1]; U[j + 1] = y + sa * T[j] + ca * T[j + 1]; }
      this.quad(U, T, r0, r1, ha, last[3], c, 2, mid[1][3], mid[0]);
    },
    fillRect: function(x, y, w, h){
      var k = this.k, g = this.fillStyle; x *= k; y *= k; w *= k; h *= k;
      var grad = g instanceof Grad, s = grad ? g.s : null, a = grad ? s[0][1] : color(g), b = grad ? s[s.length - 1][1] : a;
      if (!(w > 0) || !(h > 0)) return;
      // a gradient runs from its first line to its last; outside them the end colors go on
      var y0 = grad ? g.y0 * k : y, y1 = grad ? g.y1 * k : y + h, me = this;
      function band(t, u, c, d){
        t = Math.max(t, y); u = Math.min(u, y + h); if (u - t < 0.001) return;
        U[0] = x - 1; U[1] = t; U[2] = x + w + 1; U[3] = t; U[4] = x - 1; U[5] = u; U[6] = x + w + 1; U[7] = u;
        for (var j = 0; j < 8; j += 2){ T[j] = U[j] - x; T[j + 1] = U[j + 1] - y; }
        me.quad(U, T, w, h, 0, 0, c, 4, 0, 0, d);
      }
      function at(yy){ var t = Math.max(0, Math.min(1, (yy - y0) / (y1 - y0 || 1))); return [0, 1, 2, 3].map(function(i){ return a[i] + (b[i] - a[i]) * t; }); }
      if (!grad){ band(y - 1, y + h + 1, a, a); return; }
      if (y0 > y) band(y, y0, a, a);
      var t0 = Math.max(y, y0), t1 = Math.min(y + h, y1); if (t1 > t0) band(t0, t1, at(t0), at(t1));
      if (y1 < y + h) band(y1, y + h, b, b);
    }
  };
  var T = new Float32Array(8), U = new Float32Array(8);

  var able, lineOk = false, OPT = { alpha:true, premultipliedAlpha:true, antialias:false, depth:false, stencil:false, preserveDrawingBuffer:false, powerPreference:'low-power' };
  // tried once on a canvas of its own: one that has been asked for WebGL can never be drawn on the plain way again
  function can(){
    if (able !== undefined) return able;
    able = false;
    try {
      var c = document.createElement('canvas'); c.width = c.height = 1;
      var gl = c.getContext('webgl', OPT); if (!gl) return able;
      var t = new Ctx(c, gl); t.trial = true; able = t.ok && !gl.isContextLost();
      if (able && t.canLines) try { t.extra(); lineOk = true; } catch(e){ if (typeof ppCaught === 'function') ppCaught(e); }
      var x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext();
    } catch(e){ if (typeof ppCaught === 'function') ppCaught(e); }
    return able;
  }
  window.PPGL2D = function(cv){
    if (!can()) return null;
    var gl = cv.getContext('webgl', OPT);
    return gl ? new Ctx(cv, gl) : null;
  };
  PPGL2D.lines = function(){ return can() && !!lineOk; };      // whether lines() can be used here
})();
