// The visualizers' drawing, done by the graphics chip (window.PPGL2D).
// PPGL2D(canvas) gives an object that takes the few drawing calls the bar visualizers make, by the same names as a 2D
// canvas (17-sidebar-resize-visualizer.js and pp-layout-viz.js draw on either), or null where WebGL can't be used, and the
// caller then draws on a plain 2D canvas. A plain canvas works out the shape of every bar and glow on the processor, then
// hands the picture over, 60 times a second; here one small list of boxes goes to the graphics chip in one call.
//
// It knows only this much, which is all they use:
//   lines (moveTo / lineTo, round or flat ends, setLineDash with an even pattern), whole circles (arc), rounded boxes
//   (rect / roundRect), stroked; the band between two arcs round the same middle, filled with a radial gradient from the
//   inner to the outer one (up to three stops, one colour); fillRect with one colour or an up-and-down gradient; clearRect
//   (always the whole canvas: it starts a new picture); setTransform with one scale.
// Colours are 'rgba(...)' texts or [r, g, b, a] (a from 0 to 1), which saves making and reading a text for every bar.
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
  var F = 18, MAX = 3000, SEG = 48;   // numbers per corner, most boxes in one picture, pieces of a circle
  var cache = new Map();
  function colour(s){
    if (typeof s !== 'string') return s;
    var c = cache.get(s); if (c) return c;
    var m = /rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)(?:[ ,\/]+([\d.]+))?/i.exec(s);
    c = m ? [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]] : [255, 255, 255, 1];
    if (cache.size > 400) cache.clear();
    cache.set(s, c); return c;
  }
  function Grad(x0, y0, r0, y1, r1){ this.x = x0; this.y0 = y0; this.r0 = r0; this.y1 = y1; this.r1 = r1; this.s = []; }
  Grad.prototype.addColorStop = function(o, c){ this.s.push([o, colour(c)]); };

  function shader(gl, type, src){ var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error('visualizer shader: ' + gl.getShaderInfoLog(s)); return s; }

  function Ctx(cv, gl){
    this.gl = gl; this.canvas = cv; this.n = 0; this.k = 1; this.due = false; this.data = new Float32Array(MAX * 4 * F);
    this.lineWidth = 1; this.lineCap = 'butt'; this.lineJoin = 'miter'; this.strokeStyle = this.fillStyle = [255, 255, 255, 1]; this.dash = null;
    this.beginPath(); this.setup();
    var me = this;
    this.done = function(){ me.due = false; me.flush(); };
    cv.addEventListener('webglcontextlost', function(e){ e.preventDefault(); me.ok = false; setTimeout(function(){ if (!me.ok && !document.hidden){ me.dead = true; able = false; } }, 5000); });   // the chip's memory can be taken away; it normally comes back at once
    cv.addEventListener('webglcontextrestored', function(){ try { me.setup(); } catch(e){ if (typeof ppCaught === 'function') ppCaught(e); } });
  }
  Ctx.prototype = {
    setup: function(){
      var gl = this.gl, p = gl.createProgram();
      gl.attachShader(p, shader(gl, gl.VERTEX_SHADER, VS)); gl.attachShader(p, shader(gl, gl.FRAGMENT_SHADER, FS)); gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error('visualizer program: ' + gl.getProgramInfoLog(p));
      gl.useProgram(p); this.uS = gl.getUniformLocation(p, 'uS');
      var ix = new Uint16Array(MAX * 6); for (var i = 0, v = 0; i < ix.length; i += 6, v += 4){ ix[i] = v; ix[i + 1] = v + 1; ix[i + 2] = v + 2; ix[i + 3] = v + 2; ix[i + 4] = v + 1; ix[i + 5] = v + 3; }
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      [['aP', 2, 0], ['aL', 2, 2], ['aA', 4, 4], ['aC', 4, 8], ['aQ', 4, 12]].forEach(function(x){ var at = gl.getAttribLocation(p, x[0]); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, x[1], gl.FLOAT, false, F * 4, x[2] * 4); });
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.clearColor(0, 0, 0, 0);
      this.ok = true;
    },
    soon: function(){ if (!this.due){ this.due = true; Promise.resolve().then(this.done); } },
    flush: function(){
      var gl = this.gl, w = this.canvas.width, h = this.canvas.height; if (!this.ok || !w || !h) return;
      gl.viewport(0, 0, w, h); gl.clear(gl.COLOR_BUFFER_BIT);
      if (!this.n) return;
      gl.uniform2f(this.uS, 2 / w, 2 / h);
      gl.bufferData(gl.ARRAY_BUFFER, this.data.subarray(0, this.n * 4 * F), gl.DYNAMIC_DRAW);
      gl.drawElements(gl.TRIANGLES, this.n * 6, gl.UNSIGNED_SHORT, 0);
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
    clearRect: function(){ this.n = 0; this.soon(); },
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
      var k = this.k, hw = this.lineWidth * k / 2, c = colour(this.strokeStyle), i;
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
      var grad = g instanceof Grad, s = grad ? g.s : null, a = grad ? s[0][1] : colour(g), b = grad ? s[s.length - 1][1] : a;
      if (!(w > 0) || !(h > 0)) return;
      // a gradient runs from its first line to its last; outside them the end colours go on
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

  var able, OPT = { alpha:true, premultipliedAlpha:true, antialias:false, depth:false, stencil:false, preserveDrawingBuffer:false, powerPreference:'low-power' };
  // tried once on a canvas of its own: one that has been asked for WebGL can never be drawn on the plain way again
  function can(){
    if (able !== undefined) return able;
    able = false;
    try {
      var c = document.createElement('canvas'); c.width = c.height = 1;
      var gl = c.getContext('webgl', OPT); if (!gl) return able;
      able = new Ctx(c, gl).ok && !gl.isContextLost();
      var x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext();
    } catch(e){ if (typeof ppCaught === 'function') ppCaught(e); }
    return able;
  }
  window.PPGL2D = function(cv){
    if (!can()) return null;
    var gl = cv.getContext('webgl', OPT);
    return gl ? new Ctx(cv, gl) : null;
  };
})();
