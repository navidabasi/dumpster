/* eslint-disable */
/* dumpster stage: one clock that moves everything on screen.
   wax and lava are drawn on the graphics chip; page elements only ever get cheap transforms. */
const VS = "attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}";
const FS = `precision highp float;
uniform vec2 uS;uniform float uPad,uK,uShine,uSoft,uBA,uBG,uTime;uniform int uN,uM;uniform vec4 uB[26],uL[8],uF,uT,uR;uniform vec2 uQ[26],uV;
uniform vec3 cTop,cBot,fH,fM,fC,fR,cG,bH,bM,bC,bR;uniform float uFocus,uSm;uniform vec4 uSp;
float st(float a,float b,float x){x=clamp((x-a)/(b-a),0.,1.);return x*x*(3.-2.*x);}
vec3 wax(vec3 hot,vec3 mid,vec3 cool,vec3 rim,float shine,float v,vec3 n){
 float h=st(-.05,1.1,v*.62+n.y*.42+.12);vec3 c=h>.5?mix(mid,hot,(h-.5)*2.):mix(cool,mid,h*2.);
 float s=.62+.38*st(-.55,.35,n.y*.75+n.z*.42-.1);c*=vec3(s,s*s,s*s*.97);
 float q=max(n.x*.62-n.y*.72+n.z*.05,0.);c+=(1.-c)*rim*q*q*sqrt(q)*shine;
 float p=max(-n.x*.5-n.y*.55+n.z*.66,0.);c+=(vec3(1.,.98,.94)-c)*pow(p,26.)*.3;return c;}
float slope(float d,float r){float t=clamp(-d/r,0.,1.);return min(.8*(1.-t)/sqrt(max(2.*t-t*t,.012)),5.);}
void main(){
 vec2 P=vec2(gl_FragCoord.x*uK,uS.y-gl_FragCoord.y*uK-uPad),mv=P-uT.xy;float mr=dot(mv,mv),v=clamp(P.y/(uS.y-2.*uPad),0.,1.);
 vec2 p=P-uV*exp(-mr/12800.)*uT.z;
 vec3 c=mix(cTop,cBot,v*v);float foc=exp(-mr/52000.)*uT.z*uFocus;
 if(uBA>.01){float d=1e4;vec2 g=vec2(0.);float r=190.;
  for(int i=0;i<8;i++){if(i>=uM)break;vec4 b=uL[i];vec2 s=(P-b.xy)/b.zw;float m=min(b.z,b.w),l=max(length(s),1e-4),q=(l-1.)*m;vec2 gl=s/l/b.zw*m;float t=clamp(.5+.5*(q-d)/40.,0.,1.);d=mix(q,d,t)-40.*t*(1.-t);g=mix(gl,g,t);r=mix(min(m,190.),r,t);}
  float x=max(d,0.)/110.,ga=uBG*uBA/(1.+x+.7*x*x+.3*x*x*x);c+=(vec3(.925,.44,.41)-c)*vec3(.62,.5,.5)*ga;
  float e=mix(uSoft,1.6,st(.05,.75,foc));
  if(d<e){vec3 n=normalize(vec3(g*slope(d-e*1.2,r+e*1.2),1.));vec3 w=wax(bH,bM,bC,bR,.62,v,n)*(1.+.16*foc);c=mix(c,w,st(e,-e,d)*uBA);}}
 if(uSm<.98){vec2 q=(P-uSp.xy)/uSp.zw;float m=uSm+(1.-uSm)*(1.-st(.3,1.22,length(q)));c*=vec3(m,m*(.74+.26*m),m*(.68+.32*m));}
 float d=1e4,r=uF.y,k=uF.x;vec2 g=vec2(0.);
 for(int i=0;i<26;i++){if(i>=uN)break;vec4 b=uB[i];vec2 q=uQ[i],s=(p-b.xy)/b.zw,a=abs(s);float m=min(b.z,b.w);if((max(a.x,a.y)-1.)*m>d+k)continue;float l;vec2 gl;
  if(q.x<2.1){l=max(length(s),1e-4);gl=s/l;}else{vec2 ap=pow(max(a,1e-4),vec2(q.x));l=pow(ap.x+ap.y,1./q.x);gl=pow(max(a/l,1e-4),vec2(q.x-1.))*sign(s);}
  float h=(l-1.)*m,rr=q.y>0.?q.y:min(m,uF.y);gl*=m/b.zw;if(q.y<0.)gl*=.12;float t=clamp(.5+.5*(h-d)/k,0.,1.);d=mix(h,d,t)-k*t*(1.-t);r=mix(rr,r,t);g=mix(gl,g,t);}
 d-=uT.z*uT.w*exp(-mr/7200.);
 float x=max(d,0.)/uF.w,ga=uF.z/(1.+x+.48*x*x+.235*x*x*x);c+=(cG-c)*vec3(.62,.5,.5)*ga;
 float w=max(length(g),.35),dd=d/w,aa=max(uK,.9);
 if(dd<aa){vec2 sl=g*slope(d,r);
  sl-=mv*exp(-mr/3400.)*uT.z*uT.w*.0016;
  if(uR.w>.001){vec2 rv=P-uR.xy;float rl=max(length(rv),1.);sl+=rv/rl*sin(rl*.05-uR.z*4.2)*exp(-rl*.0085-uR.z*1.15)*uR.w;}
  vec3 n=normalize(vec3(sl,1.));c=mix(c,wax(fH,fM,fC,fR,uShine,v,n),st(aa,-aa,dd));}
 float z=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);gl_FragColor=vec4(c+(z-.5)*.016,1.);}`;
const U =
  "uS uPad uK uShine uSoft uBA uBG uN uM uB uL uF uT uR uQ uV cTop cBot fH fM fC fR cG bH bM bC bR uFocus uSm uSp".split(
    " ",
  );
function gpu(cv) {
  let gl = null;
  try {
    gl = cv.getContext("webgl", {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: true,
    });
  } catch (e) {}
  if (!gl) return null;
  const G = { gl, ok: false, soft: false, L: {} };
  const init = () => {
    const mk = (t, s) => {
      const o = gl.createShader(t);
      gl.shaderSource(o, s);
      gl.compileShader(o);
      if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(o));
      return o;
    };
    const p = gl.createProgram();
    gl.attachShader(p, mk(gl.VERTEX_SHADER, VS));
    gl.attachShader(p, mk(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      G.ok = false;
      return;
    }
    gl.useProgram(p);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const a = gl.getAttribLocation(p, "a");
    gl.enableVertexAttribArray(a);
    gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    for (const u of U) G.L[u] = gl.getUniformLocation(p, u);
    const x = gl.getExtension("WEBGL_debug_renderer_info");
    G.soft = !!x && /swiftshader|llvmpipe|software/i.test(gl.getParameter(x.UNMASKED_RENDERER_WEBGL) || "");
    G.ok = true;
  };
  init();
  cv.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    G.ok = false;
  });
  cv.addEventListener("webglcontextrestored", init);
  return G;
}
/* the canvas rides inside the page it is drawn for, so shapes and words scroll as one. it is this much taller
   than the window at both ends, for the moment between a finger moving the page and the next drawing. */
const PAD = 240;
const V3 = (c) => [c[0] / 255, c[1] / 255, c[2] / 255],
  B26 = new Float32Array(104),
  Q26 = new Float32Array(52),
  L8 = new Float32Array(32);
function draw(G, cv, W, H, q, L, B, back, T, V, R, S) {
  const gl = G.gl,
    u = G.L,
    tall = H + 2 * PAD,
    w = Math.max(2, Math.round(W * q)),
    h = Math.max(2, Math.round(tall * q));
  if (cv.width !== w || cv.height !== h) {
    cv.width = w;
    cv.height = h;
  }
  gl.viewport(0, 0, w, h);
  const n = Math.min(26, B.length),
    m = L.back.a > 0.01 ? Math.min(8, back.length) : 0;
  for (let i = 0; i < n; i++) {
    const b = B[i];
    B26.set([b[0], b[1], Math.max(b[2], 1), Math.max(b[3], 1)], i * 4);
    Q26[i * 2] = b[4] || 2;
    Q26[i * 2 + 1] = b[5] || 0;
  }
  for (let i = 0; i < m; i++) L8.set(back[i], i * 4);
  const f = L.front,
    b = L.back,
    c = (k, x) => gl.uniform3fv(u[k], V3(x));
  gl.uniform2f(u.uS, W, tall);
  gl.uniform1f(u.uPad, PAD);
  gl.uniform1f(u.uK, W / w);
  gl.uniform1f(u.uShine, f.shine);
  gl.uniform1f(u.uSoft, b.edge);
  gl.uniform1f(u.uBA, m ? b.a : 0);
  gl.uniform1f(u.uBG, b.glow);
  gl.uniform1i(u.uN, n);
  gl.uniform1i(u.uM, m);
  gl.uniform4fv(u.uB, B26);
  gl.uniform2fv(u.uQ, Q26);
  gl.uniform4fv(u.uL, L8);
  gl.uniform4f(u.uF, f.k, f.R, f.glow, f.fall);
  gl.uniform4f(u.uT, T[0], T[1], T[2], L.touch);
  gl.uniform2f(u.uV, V[0], V[1]);
  gl.uniform4f(u.uR, R[0], R[1], R[2], R[3]);
  gl.uniform1f(u.uFocus, L.focus);
  gl.uniform1f(u.uSm, L.spot);
  gl.uniform4f(u.uSp, S[0], S[1], S[2], S[3]);
  c("cTop", L.top);
  c("cBot", L.bot);
  c("fH", f.hot);
  c("fM", f.mid);
  c("fC", f.cool);
  c("fR", f.rim);
  c("cG", f.halo);
  c("bH", b.hot);
  c("bM", b.mid);
  c("bC", b.cool);
  c("bR", b.rim);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}
const melt = (c, t, k) => {
  if (typeof t === "number") return typeof c === "number" ? c + (t - c) * k : t;
  if (t && typeof t === "object") {
    const r = Array.isArray(t) ? [] : {};
    for (const q in t) r[q] = melt(c ? c[q] : undefined, t[q], k);
    return r;
  }
  return t;
};
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
function mount(root, look) {
  const cv = document.createElement("canvas");
  cv.className = "stageCanvas";
  const rm = matchMedia("(prefers-reduced-motion: reduce)");
  let W = 0,
    H = 0,
    dirty = true,
    seen = true,
    raf = 0,
    last = 0,
    G = null,
    noGpu = false,
    cur = null,
    q = 0.6,
    ema = 16,
    cnt = 0,
    kick = 0,
    typed = 9,
    drop = null,
    rolled = -1,
    rip = [0, 0, 9, 0],
    lastDraw = 0,
    T0 = performance.now();
  const P = { x: 0, y: 0, on: 0, a: 0, vx: 0, vy: 0, sx: 0, sy: 0, px: 0, py: 0 },
    M = { x: 0, y: 0, a: 0, vx: 0, vy: 0 },
    body = new Map(),
    free = [],
    lamp = { x: 0, y: 0, vx: 0, vy: 0, z: 1, set: false },
    pen = { x: 0, y: 0, r: 52, set: false },
    edges = new Map(),
    jell = new Map(),
    gulls = new Map();
  let casts = [],
    secs = [],
    cals = [],
    secOn = -1,
    spotSet = "",
    els = {},
    down0 = 0,
    sp = null,
    tl = null,
    born = false;
  const stat = { frames: 0, cost: 0 };
  const off = (e) => {
    let x = 0,
      y = 0,
      n = e;
    while (n && n !== root) {
      x += n.offsetLeft;
      y += n.offsetTop;
      n = n.offsetParent;
    }
    return [x + e.offsetWidth / 2, y + e.offsetHeight / 2, e.offsetWidth / 2, e.offsetHeight / 2];
  };
  const one = (s) => root.querySelector(s),
    all = (s) => [...root.querySelectorAll(s)];
  function measure() {
    dirty = false;
    W = root.offsetWidth;
    H = root.offsetHeight;
    const scr = one("[data-scroll]"),
      wall = one("[data-wall]");
    if (wall && cv.parentNode !== wall) wall.append(cv);
    const live = new Set();
    all("[data-body]").forEach((e, i) => {
      const id = e.dataset.key || "b" + i,
        b = off(e);
      if (!b[2]) return;
      live.add(id);
      let m = body.get(id);
      const lift = e.closest("[data-lift]"),
        own = e.closest("[data-secn]"),
        base = own ? off(own)[1] - own.offsetHeight / 2 : 0,
        // a taller shape gets squarer shoulders, so its first and last lines stay inside
        p0 = +e.dataset.body || 2;
      let p = p0;
      if (p0 > 2.6) while (Math.pow(Math.max(0, 1 - 56 / b[3]), p) + Math.pow(0.84, p) > 1) p += 0.25;
      if (!m) {
        const z = born ? 0.42 : 0.97;
        m = {
          c: [b[0], b[1] + (born ? b[3] * 0.5 : 0), b[2] * z, b[3] * z],
          v: [0, 0, 0, 0],
          o: [0, 0],
          w: [0, 0],
          ph: (i * 1.7) % 6.28,
          base,
          p,
        };
        body.set(id, m);
      }
      m.gone = 0;
      // the page above it grew or shrank: go along at once, without a wobble
      m.c[1] += base - m.base;
      if (m.lift && m.lift !== lift) m.lift.style.transform = "";
      Object.assign(m, {
        e,
        lift,
        own,
        b,
        base,
        sq: p,
        fix: !scr || !scr.contains(e),
        R: +e.dataset.flat || 0,
        main: e.dataset.main != null,
        amp: e.dataset.amp ? +e.dataset.amp : 1,
        id,
      });
    });
    for (const [id, m] of body)
      if (!live.has(id) && !m.gone) {
        if (m.lift) m.lift.style.transform = "";
        m.gone = performance.now();
        m.e = null;
        m.b = [m.c[0], m.c[1] + m.c[3] * 0.5, 1, 1];
      }
    born = true;
    casts = all("[data-cast]").map((e) => ({ b: off(e), s: e.querySelector(".shade"), k: +e.dataset.cast || 1 }));
    els = {
      scr,
      light: one("[data-light]"),
      pen: one("[data-pen]"),
      pens: one("[data-penshade]"),
      caret: one("[data-caret]"),
      anchor: one('[data-anchor="2"]') || one('[data-anchor="1"]'),
      tilt: one('[data-tilt="1"]'),
      sun: one("[data-sun]"),
    };
    els.mask = one("[data-mask]");
    els.rail = one("[data-rail]");
    els.thread = one("[data-thread]");
    els.rx = els.rail ? off(els.rail)[0] : 0;
    const pad = els.scr && getComputedStyle(els.scr);
    els.rest = pad ? parseFloat(pad.scrollPaddingTop) || 0 : 0;
    els.floor = pad ? parseFloat(pad.scrollPaddingBottom) || 0 : 0;
    els.cal = one("[data-cal]");
    secs = els.scr
      ? all("[data-card]").map((e) => {
          const s = e.closest("[data-secn]"),
            o = off(s);
          return { e, s, b: off(e), top: o[1] - o[3], tall: o[3] * 2 };
        })
      : [];
    cals = els.cal ? all("[data-calcard]").map((e) => ({ e, b: off(e) })) : [];
    const c = els.caret;
    els.cx = c ? off(c) : null;
    els.ax = els.anchor ? off(els.anchor) : null;
    els.tb = els.tilt ? off(els.tilt) : null;
    if (els.tilt) {
      const h = els.tilt.closest(".vstage");
      els.tb = [
        h.offsetLeft + h.offsetWidth / 2,
        h.offsetTop + h.offsetHeight / 2,
        els.tilt.offsetWidth / 2,
        els.tilt.offsetHeight / 2,
      ];
    }
    const E = new Set(all("[data-edge]"));
    for (const e of edges.keys()) if (!E.has(e)) edges.delete(e);
    for (const e of E) {
      const s = e.closest("section"),
        y = s ? off(s) : [0, 0, 0, 0];
      let m = edges.get(e);
      if (!m) {
        m = { h: new Float32Array(61), v: new Float32Array(61), live: 1 };
        edges.set(e, m);
      }
      m.y = y[1] - y[3];
      m.seed = +e.dataset.edge || 0;
      m.live = 1;
    }
    const J = new Set(all("[data-jelly]"));
    for (const e of jell.keys()) if (!J.has(e)) jell.delete(e);
    for (const e of J) if (!jell.has(e)) jell.set(e, { h: new Float32Array(56), v: new Float32Array(56) });
    const K = new Set(all("[data-gull]"));
    for (const e of gulls.keys()) if (!K.has(e)) gulls.delete(e);
    for (const e of K)
      if (!gulls.has(e)) gulls.set(e, { x: 0, y: 0, vx: 0, vy: 0, h: e.dataset.gull.split(",").map(Number), f: 0 });
  }
  function touchBodies(dt, t, still, roll) {
    for (const [id, m] of body) {
      const Q = { x: M.x, y: M.y + (m.fix ? 0 : roll), a: M.a };
      if (m.gone && (still || performance.now() - m.gone > 620)) {
        body.delete(id);
        continue;
      }
      // a card swells into its place, and the neck it hangs from gets thinner the further it is
      const far = still || m.main || !m.own ? 0 : Math.abs(m.own._d || 0),
        thin = m.R < 0 ? 0.4 : 0.1,
        b = far ? [m.b[0], m.b[1], m.b[2] * (1 - thin * far), m.b[3] * (m.R < 0 ? 1 : 1 - 0.05 * far)] : m.b;
      if (m.sq) m.p += (m.sq - m.p) * (still ? 1 : Math.min(1, dt * 6));
      if (still) {
        m.c = b.slice();
        m.o = [0, 0];
      } else
        for (let j = 0; j < 4; j++) {
          const s = j < 2 ? 58 : 64;
          m.v[j] += ((b[j] - m.c[j]) * s - m.v[j] * (j < 2 ? 14.5 : 14)) * dt;
          m.c[j] += m.v[j] * dt;
        }
      if (!still) {
        const cx = m.c[0] + m.o[0],
          cy = m.c[1] + m.o[1],
          sx = (Q.x - cx) / m.c[2],
          sy = (Q.y - cy) / m.c[3],
          l = Math.pow(Math.pow(Math.abs(sx), m.p) + Math.pow(Math.abs(sy), m.p), 1 / m.p),
          mn = Math.min(m.c[2], m.c[3]),
          gap = (l - 1) * mn,
          near = Q.a * (gap > 0 ? clamp(1 - gap / 70, 0, 1) : 1),
          dl = Math.hypot(cx - Q.x, cy - Q.y) || 1,
          big = mn > 70,
          f = near * (big ? 22 : 58) * (typed < 1 ? 0 : 1);
        m.w[0] += (((cx - Q.x) / dl) * f - m.o[0] * 9 - m.w[0] * 5.4) * dt;
        m.w[1] += (((cy - Q.y) / dl) * f - m.o[1] * 9 - m.w[1] * 5.4) * dt;
        const lim = big ? 4 : 6;
        for (let j = 0; j < 2; j++) {
          m.o[j] = clamp(m.o[j] + m.w[j] * dt, -lim, lim);
        }
      }
      const fl = still
        ? 0
        : Math.sin(t * 0.52 + m.ph) *
          (m.lift && Math.min(b[2], b[3]) <= 70 ? 3.5 : 6.5) *
          m.amp *
          (typed < 2 ? 0.25 : 1);
      m.fl = m.fl == null ? fl : m.fl + (fl - m.fl) * Math.min(1, dt * 5);
      m.x = m.c[0] + m.o[0];
      m.y = m.c[1] + m.o[1] + m.fl;
    }
  }
  function floaters(L, dt, still) {
    const S = clamp(W / 1300, 0.42, 1.1);
    while (free.length < L.free.length) {
      const f = L.free[free.length];
      free.push({ x: f[0] * W, y: f[3] * H, vx: 0, vy: 0, T: f[4] });
    }
    L.free.forEach((f, i) => {
      const b = free[i],
        r = f[1] * S;
      if (b.x > W * 1.2 || b.y > H * 1.3) {
        b.x = f[0] * W;
        b.y = f[3] * H;
      }
      if (!still) {
        const Y = b.y / H;
        b.T = clamp(b.T + (Y > 0.8 ? 0.34 : Y < 0.2 ? -0.34 : 0) * dt, 0, 1);
        let ax = (f[0] * W - b.x) * 0.55,
          ay = -(b.T - 0.5) * (118 + i * 9);
        if (Y < 0.11) ay += (0.11 - Y) * 2400;
        const dx = b.x - M.x,
          dy = b.y - M.y,
          D = Math.hypot(dx, dy) || 1,
          n = M.a * clamp(1 - D / (r + 70), 0, 1);
        ax += (dx / D) * n * 190;
        ay += (dy / D) * n * 190;
        b.vx = (b.vx + ax * dt) * Math.exp(-1.25 * dt);
        b.vy = (b.vy + ay * dt) * Math.exp(-1.25 * dt);
        b.x += b.vx * dt;
        b.y += b.vy * dt;
      }
      const sp = Math.abs(b.vy) * 0.0012,
        sq = Math.abs(b.vx) * 0.001;
      b.r = [r * (1 - sp + sq) * L.fs, r * f[2] * (1 + sp * 1.4 - sq) * L.fs];
    });
    return L.fs > 0.03
      ? free.slice(0, L.free.length).map((b) => [b.x, b.y, Math.max(b.r[0], 1), Math.max(b.r[1], 1), 2, 0])
      : [];
  }
  function lampLight(L, dt, t, still) {
    const a = els.ax || [W / 2, H / 2, 0, 0],
      k = P.a * (typed < 1.6 ? 0.12 : L.follow),
      sw = still ? 0 : Math.sin(t * 0.7) * 7,
      tx = a[0] + (P.x - a[0]) * k + sw,
      ty = a[1] + (P.y - a[1]) * k + Math.cos(t * 0.53) * (still ? 0 : 5);
    if (!lamp.set || still) {
      lamp.x = tx;
      lamp.y = ty;
      lamp.z = L.zoom;
      lamp.set = true;
    } else {
      lamp.vx += ((tx - lamp.x) * 46 - lamp.vx * 10.5) * dt;
      lamp.vy += ((ty - lamp.y) * 46 - lamp.vy * 10.5) * dt;
      lamp.x += lamp.vx * dt;
      lamp.y += lamp.vy * dt;
      lamp.z += (L.zoom - lamp.z) * Math.min(1, dt * 4);
    }
    if (els.light)
      els.light.style.transform = `translate3d(${lamp.x.toFixed(1)}px,${lamp.y.toFixed(1)}px,0) scale(${lamp.z.toFixed(3)})`;
    for (const c of casts) {
      if (!c.s) continue;
      let x = (c.b[0] - lamp.x) * 0.05 * c.k,
        y = (c.b[1] - lamp.y) * 0.05 * c.k + 7 * c.k;
      const l = Math.hypot(x, y),
        m = 30 * c.k;
      if (l > m) {
        x *= m / l;
        y *= m / l;
      }
      c.s.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`;
    }
    if (els.pen) {
      const m0 = els.ax,
        reach =
          P.a > 0.4 && typed > 1.1 && m0 && Math.abs(P.x - m0[0]) < m0[2] + 30 && Math.abs(P.y - m0[1]) < m0[3] + 30;
      down0 = reach ? Math.min(1, down0 + dt * 4) : P.a < 0.2 || typed < 1 ? 0 : down0;
      const c = down0 > 0.5 ? null : els.cx,
        r = els.cx ? L.put : L.pen,
        X = c ? c[0] + c[2] + 3 : r[0] * W,
        Y = c ? c[1] + c[3] * 0.42 : r[1] * H,
        A = c ? L.lean : r[2],
        e = still ? 1 : Math.min(1, dt * (typed < 0.4 ? 17 : 7));
      if (!pen.set || still) {
        pen.x = X;
        pen.y = Y;
        pen.r = A;
        pen.set = true;
      }
      pen.x += (X - pen.x) * e;
      pen.y += (Y - pen.y) * e;
      pen.r += (A - pen.r) * e;
      const w = still ? 0 : kick,
        jx = Math.sin(t * 43) * 2.6 * w,
        jy = Math.cos(t * 37) * 4.2 * w,
        jr = Math.sin(t * 29) * 2.4 * w,
        s = L.penSize,
        tr = (x, y) =>
          `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) rotate(${(pen.r + jr).toFixed(2)}deg) scale(${s})`;
      els.pen.style.transform = tr(pen.x + jx, pen.y + jy);
      if (els.pens) {
        let x = (pen.x + 90 - lamp.x) * 0.045,
          y = (pen.y + 130 - lamp.y) * 0.045 + 9;
        els.pens.style.transform = tr(pen.x + jx + clamp(x, -18, 18), pen.y + jy + clamp(y, 3, 24));
      }
    }
  }
  function spotAt(L, dt, still, c, roll) {
    const a = els.ax || (c ? [c.b[0], c.b[1] - roll, c.b[2], c.b[3]] : [W / 2, H * 0.5, W * 0.3, H * 0.25]),
      k = P.a * (typed < 1.6 ? 0.08 : L.follow || 0),
      A = [
        a[0] + (P.x - a[0]) * k,
        a[1] + (P.y - a[1]) * k,
        Math.max(a[2] * 1.36 + 150, W < 600 ? 230 : 320),
        a[3] * 1.5 + 190,
      ];
    if (!sp || still) sp = A.concat([0, 0]);
    else {
      for (let j = 0; j < 2; j++) {
        sp[4 + j] += ((A[j] - sp[j]) * 52 - sp[4 + j] * 12) * dt;
        sp[j] += sp[4 + j] * dt;
      }
      for (let j = 2; j < 4; j++) sp[j] += (A[j] - sp[j]) * Math.min(1, dt * 5);
    }
    return sp;
  }
  // how far every dump is from its place: 0 there, 1 a whole dump below, -1 above. a tall one is there until its end
  function travel(y0) {
    const room = H - els.rest - els.floor;
    for (const s of secs) {
      const to = Math.max(0, s.top - els.rest) - y0,
        past = -to - Math.max(0, s.tall - room),
        d = Math.round(clamp((to > 0 ? to : past > 0 ? -past : 0) / Math.min(s.tall, room), -1, 1) * 100) / 100;
      if (s.s._d === d) continue;
      s.s._d = d;
      s.s.style.setProperty("--d", d);
    }
  }
  // which card of the page is the one being read
  function lit(L, y0) {
    if (!secs.length) return;
    let best = 0;
    // the next one takes over halfway through the one before; by its top, so its own height doesn't matter
    secs.forEach((s, i) => {
      if (i && y0 >= s.top - els.rest - Math.min(secs[i - 1].tall / 2, H * 0.35)) best = i;
    });
    const c = secs[best];
    if (best !== secOn || c.s.dataset.on !== "1") {
      for (const s of secs) if (s.s !== c.s && s.s.dataset.on) delete s.s.dataset.on;
      c.s.dataset.on = "1";
      root.dataset.sec = best;
      if (best !== secOn) {
        secOn = best;
        L.sec(best);
      }
    }
    const top = best === 0 && y0 < 64 ? "1" : "0";
    if (root.dataset.top !== top) root.dataset.top = top;
    return c;
  }
  // the theatre: a light that sits on the card you are reading, travels with the page and leans to the cursor
  function theatre(dt, still, c, y0) {
    if (!els.mask) return;
    if (els.thread && secs.length) {
      const f = secs[0].b,
        z = secs[secs.length - 1].b,
        a = Math.max(46, f[1] - f[3] - y0 - 34),
        b = Math.min(H + 60, z[1] + z[3] - y0 + 150),
        k = Math.round(els.rx) + "," + Math.round(a) + "," + Math.round(b);
      if (els.thread._k !== k) {
        els.thread._k = k;
        const q = els.thread.style;
        q.left = (els.rx - 1).toFixed(1) + "px";
        q.top = a.toFixed(1) + "px";
        q.height = Math.max(0, b - a).toFixed(1) + "px";
      }
    }
    const v = one('[data-anchor="2"]') && els.ax,
      a = v || (c ? [c.b[0], c.b[1] - y0, c.b[2], c.b[3]] : [W / 2, H / 2, W * 0.26, H * 0.2]),
      k = P.a * (typed < 1.4 ? 0.15 : 1),
      dx = clamp((P.x - a[0]) * 0.13, -90, 90) * k,
      dy = clamp((P.y - a[1]) * 0.13, -60, 60) * k,
      A = [
        a[0] + dx,
        a[1] + dy,
        clamp(a[2] * 1.12 + 200, 330, W * 0.44 + 50),
        clamp(a[3] * 1.4 + 100, 260, H * 0.44 + 50),
      ];
    if (!sp || still || sp.kind !== "t") {
      sp = A.concat([0, 0]);
      sp.kind = "t";
    } else {
      for (let j = 0; j < 2; j++) {
        sp[4 + j] += ((A[j] - sp[j]) * 70 - sp[4 + j] * 15) * dt;
        sp[j] += sp[4 + j] * dt;
      }
      for (let j = 2; j < 4; j++) sp[j] += (A[j] - sp[j]) * Math.min(1, dt * 6);
    }
    const q = sp.slice(0, 4).map((n) => Math.round(n * 2) / 2 + "px"),
      key = q.join();
    if (key !== spotSet || els.mask._k !== key) {
      spotSet = key;
      els.mask._k = key;
      ["x", "y", "rx", "ry"].forEach((n, j) => els.mask.style.setProperty("--spot-" + n, q[j]));
    }
    if (c && !v) {
      const l = c.b[0] - c.b[2],
        t = c.b[1] - y0 - c.b[3],
        in_ = P.x > l - 20 && P.x < l + c.b[2] * 2 + 20 && P.y > t - 20 && P.y < t + c.b[3] * 2 + 20 ? P.a : 0;
      sp.h = (sp.h || 0) + (in_ - (sp.h || 0)) * Math.min(1, dt * 6);
      const gx = (sp[0] + (P.sx - sp[0]) * 0.8 * sp.h - l).toFixed(0) + "px",
        gy = (sp[1] + (P.sy - sp[1]) * 0.8 * sp.h - t).toFixed(0) + "px";
      if (c.e._g !== gx + gy) {
        c.e._g = gx + gy;
        const jg = c.e.querySelector("[data-jglow]");
        if (jg) {
          jg.setAttribute("cx", parseFloat(gx));
          jg.setAttribute("cy", parseFloat(gy));
        }
        c.e.style.setProperty("--spot-local-x", gx);
        c.e.style.setProperty("--spot-local-y", gy);
      }
    }
    if (els.cal && P.a > 0.02) {
      const s = els.cal.querySelector(".calScroll"),
        y = s ? s.scrollTop : 0;
      els.cal.style.setProperty("--cal-mx", P.sx.toFixed(0) + "px");
      els.cal.style.setProperty("--cal-my", P.sy.toFixed(0) + "px");
      for (const g of cals) {
        const l = g.b[0] - g.b[2],
          t = g.b[1] - g.b[3] - y;
        if (P.x > l - 60 && P.x < l + g.b[2] * 2 + 60 && P.y > t - 60 && P.y < t + g.b[3] * 2 + 60) {
          g.e.style.setProperty("--cal-lx", (P.x - l).toFixed(0) + "px");
          g.e.style.setProperty("--cal-ly", (P.y - t).toFixed(0) + "px");
        }
      }
    }
  }
  // the photo in the viewer keeps still: only the white edge nearest the pointer swells and warms. zoomed in, viewer.tsx says where it goes
  function lean(dt, still) {
    const e = els.tilt;
    if (!e) {
      tl = null;
      return;
    }
    if (!tl || tl.e !== e) tl = { e, x: 0, y: 0, a: 0, z: 1, px: 0, py: 0 };
    const b = els.tb,
      zoom = e.dataset.zoom === "1",
      nx = (P.x - b[0]) / b[2],
      ny = (P.y - b[1]) / b[3],
      k = still ? 1 : Math.min(1, dt * 6),
      on = P.a,
      mx0 = b[2] - Math.abs(P.x - b[0]),
      my0 = b[3] - Math.abs(P.y - b[1]),
      near = (m) => clamp(1 - Math.abs(m) / 90, 0, 1),
      inx = Math.abs(ny) < 1.15 ? near(mx0) : 0,
      iny = Math.abs(nx) < 1.15 ? near(my0) : 0,
      l = zoom || still ? 0 : on;
    tl.x += (Math.sign(nx) * inx * l - tl.x) * k;
    tl.y += (Math.sign(ny) * iny * l - tl.y) * k;
    tl.a += (Math.max(inx, iny) * l - tl.a) * k;
    const f = (zoom && e.aim) || { z: 1, x: 0, y: 0 },
      q = still || f.held ? 1 : 1 - Math.exp(-dt * 8),
      left = Math.abs(f.z - tl.z) + (Math.abs(f.x - tl.px) + Math.abs(f.y - tl.py)) / 200;
    tl.z += (f.z - tl.z) * q;
    tl.px += (f.x - tl.px) * q;
    tl.py += (f.y - tl.py) * q;
    e.now = tl;
    // drawn again at this size once it rests: until then it is a stretched picture of the small one
    e.style.willChange = tl.z > 1.05 && left < 0.01 && !f.held ? "auto" : "";
    const tr =
      Math.abs(tl.z - 1) > 0.002
        ? `translate3d(${tl.px.toFixed(1)}px,${tl.py.toFixed(1)}px,0) scale(${tl.z.toFixed(3)})`
        : "";
    if (tl.t !== tr) {
      tl.t = tr;
      e.style.transform = tr;
    }
    const st = e.style;
    st.setProperty("--ex", tl.x.toFixed(2));
    st.setProperty("--ey", tl.y.toFixed(2));
    st.setProperty("--ea", tl.a.toFixed(2));
    st.setProperty("--sx", (50 + nx * 50).toFixed(0) + "%");
    st.setProperty("--sy", (50 + ny * 50).toFixed(0) + "%");
  }
  function ground(dt, still, roll) {
    for (const [e, m] of edges) {
      if (!m.live && !P.a) continue;
      const N = 60,
        dy = P.y + roll - (m.y - 10),
        reach = Math.exp((-dy * dy) / 15000) * P.a;
      let act = 0;
      if (!still)
        for (let s = 0; s < 2; s++) {
          const h = m.h,
            v = m.v,
            D = dt / 2;
          for (let i = 0; i <= N; i++) {
            const x = (i / N) * W,
              dx = x - P.x,
              aim = -48 * reach * Math.exp((-dx * dx) / 15000);
            v[i] += ((aim - h[i]) * 62 + (h[i ? i - 1 : 0] + h[i < N ? i + 1 : N] - 2 * h[i]) * 420 - v[i] * 5.2) * D;
          }
          for (let i = 0; i <= N; i++) {
            h[i] += v[i] * D;
            const a = Math.abs(h[i]) + Math.abs(v[i]) * 0.1;
            if (a > act) act = a;
          }
        }
      const s = m.seed,
        y = (i) => {
          const x = (i / N) * W;
          return (
            27 +
            7 * Math.sin(x * 0.0074 + s * 2.1) +
            4.5 * Math.sin(x * 0.0171 + s * 4.7) +
            2 * Math.sin(x * 0.041 + s) +
            m.h[i]
          );
        };
      let d = `M0 80V${y(0).toFixed(1)}`;
      for (let i = 0; i < N; i++) {
        const x = ((i + 0.5) / N) * W,
          a = y(i),
          b = y(i + 1);
        d += `Q${((i / N) * W).toFixed(1)} ${a.toFixed(1)} ${x.toFixed(1)} ${((a + b) / 2).toFixed(1)}`;
      }
      d += `L${W} ${y(N).toFixed(1)}V80Z`;
      e.setAttribute("d", d);
      const sv = e.ownerSVGElement;
      if (sv._w !== W) {
        sv._w = W;
        sv.setAttribute("viewBox", `0 0 ${W} 80`);
      }
      m.live = act > 0.05 || (P.a > 0.01 && reach > 0.02);
    }
  }
  function jelly(dt, still, roll) {
    for (const [e, m] of jell) {
      const host = e.closest("[data-body]"),
        b = [...body.values()].find((b) => b.e === host);
      if (!b) continue;
      const pw0 = Math.max(3.4, b.p);
      m.p = m.p ? m.p + (pw0 - m.p) * Math.min(1, dt * 8) : pw0;
      const pw = m.p,
        wob = e.dataset.wob ? +e.dataset.wob : 4,
        N = 56,
        rx = b.c[2],
        ry = b.c[3],
        h = m.h,
        v = m.v,
        X = P.x - b.x,
        Y = P.y + (b.fix ? 0 : roll) - b.y;
      let d = "";
      const pt = [];
      for (let i = 0; i < N; i++) {
        const a = (i / N) * 6.28318,
          c = Math.cos(a),
          s = Math.sin(a),
          l = Math.pow(Math.pow(Math.abs(c), pw) + Math.pow(Math.abs(s), pw), -1 / pw),
          x = c * l * rx,
          y = s * l * ry,
          nx = (Math.sign(c) * Math.pow(Math.abs(c * l), 2.4)) / rx,
          ny = (Math.sign(s) * Math.pow(Math.abs(s * l), 2.4)) / ry,
          nl = Math.hypot(nx, ny) || 1;
        pt.push([x, y, nx / nl, ny / nl]);
      }
      if (!still)
        for (let k = 0; k < 2; k++) {
          const D = dt / 2;
          for (let i = 0; i < N; i++) {
            const p = pt[i],
              dx = p[0] - X,
              dy = p[1] - Y,
              r = dx * dx + dy * dy,
              sg = dx * p[2] + dy * p[3] >= 0 ? 1 : -1,
              aim =
                sg * 26 * Math.exp(-r / 8200) * P.a +
                (wob + kick * 5) * Math.sin((i / N) * 12.566 + performance.now() / (1500 - kick * 500));
            v[i] += ((aim - h[i]) * 70 + (h[(i + N - 1) % N] + h[(i + 1) % N] - 2 * h[i]) * 300 - v[i] * 5.5) * D;
          }
          for (let i = 0; i < N; i++) h[i] += v[i] * D;
        }
      const ox = b.x - b.b[0] + b.b[2],
        oy = b.y - b.b[1] + b.b[3],
        q = pt.map((p, i) => [ox + p[0] + p[2] * h[i], oy + p[1] + p[3] * h[i]]);
      for (let i = 0; i < N; i++) {
        const a = q[i],
          c = q[(i + 1) % N],
          mx = (a[0] + c[0]) / 2,
          my = (a[1] + c[1]) / 2;
        if (!i) {
          const z = q[N - 1];
          d = `M${((z[0] + a[0]) / 2).toFixed(1)} ${((z[1] + a[1]) / 2).toFixed(1)}`;
        }
        d += `Q${a[0].toFixed(1)} ${a[1].toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)}`;
      }
      e.setAttribute("d", d + "Z");
      let sib = e;
      while ((sib = sib.nextElementSibling)) if (sib.dataset.jcopy) sib.setAttribute("d", d + "Z");
    }
  }
  function birds(dt, t, still) {
    for (const [e, g] of gulls) {
      const hx = g.h[0] * W,
        hy = g.h[1],
        wx = Math.sin(t * 0.21 + g.h[2] * 2) * 40,
        wy = Math.sin(t * 0.33 + g.h[2]) * 10,
        cx = hx + g.x,
        cy = hy + g.y,
        dx = cx - P.x,
        dy = cy - P.y,
        D = Math.hypot(dx, dy) || 1,
        n = still ? 0 : P.a * clamp(1 - D / 190, 0, 1);
      g.f += (n - g.f) * Math.min(1, dt * (n > g.f ? 9 : 0.9));
      g.vx = (g.vx + ((dx / D) * n * 2600 + (wx - g.x) * 0.9) * dt) * Math.exp(-1.7 * dt);
      g.vy = (g.vy + ((dy / D) * n * 2200 - n * 500 + (wy - g.y) * 0.9) * dt) * Math.exp(-1.7 * dt);
      if (!still) {
        g.x += g.vx * dt;
        g.y += g.vy * dt;
      }
      const s = g.h[3] * (W < 600 ? 0.62 : 1),
        fl = still
          ? 1
          : 0.78 + 0.3 * Math.sin(t * (2.4 + g.h[2]) + g.f * Math.sin(t * 19) * 1.2) + g.f * 0.45 * Math.sin(t * 24);
      e.style.transform = `translate3d(${(hx + g.x).toFixed(1)}px,${(hy + g.y).toFixed(1)}px,0) scale(${s},${(s * fl).toFixed(3)}) rotate(${clamp(g.vx * 0.05, -16, 16).toFixed(1)}deg)`;
    }
    if (els.sun)
      els.sun.style.transform = `translate3d(${((P.sx - W / 2) * 0.035).toFixed(1)}px,${((P.sy - H / 2) * 0.035).toFixed(1)}px,0)`;
  }
  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (!seen || document.hidden) {
      last = 0;
      return;
    }
    const raw = last ? now - last : 16;
    last = now;
    if (raw < 250) ema += (raw - ema) * 0.06;
    const dt = Math.min(raw, 34) / 1000,
      t = (now - T0) / 1000,
      still = rm.matches;
    const c0 = performance.now();
    if (dirty || root.offsetWidth !== W || root.offsetHeight !== H) measure();
    const aim = look(W, H);
    if (!aim || !W) return;
    const roll = els.scr ? els.scr.scrollTop : 0;
    if (still && !dirty && cur && cur.id === aim.id && roll === rolled && now - lastDraw < 400) return;
    lastDraw = now;
    rolled = roll;
    P.a += (P.on - P.a) * Math.min(1, dt * (P.on ? 9 : 4));
    P.vx += ((P.x - P.px) / Math.max(dt, 0.008) - P.vx) * Math.min(1, dt * 13);
    P.vy += ((P.y - P.py) / Math.max(dt, 0.008) - P.vy) * Math.min(1, dt * 13);
    P.px = P.x;
    P.py = P.y;
    P.sx += (P.x - P.sx) * Math.min(1, dt * 3);
    P.sy += (P.y - P.sy) * Math.min(1, dt * 3);
    kick *= Math.exp(-dt * 6);
    typed += dt;
    rip[2] += dt;
    {
      const e = Math.min(1, dt * 2.6);
      if (P.on && M.a < 0.03) {
        M.x = P.x;
        M.y = P.y;
      }
      M.x += (P.x - M.x) * e;
      M.y += (P.y - M.y) * e;
      M.a += (P.on - M.a) * Math.min(1, dt * (P.on ? 1.8 : 1.3));
    }
    travel(roll);
    if (body.size) touchBodies(dt, t, still, roll);
    const c = lit(aim, roll);
    if (els.tilt || tl) lean(dt, still);
    if (aim.kind === "wax") {
      cur = cur && cur.kind === "wax" && !still ? melt(cur, aim, 1 - Math.exp(-dt * 3.4)) : melt(null, aim, 1);
      cur.kind = "wax";
      cur.id = aim.id;
      const L = cur;
      if (!G && !noGpu) {
        G = gpu(cv);
        if (!G) noGpu = true;
        else if (G.soft) q = 0.32;
      }
      const B = [];
      let main = null;
      for (const m of body.values()) {
        const w = still ? 0 : Math.sin(t * 1.15 + m.ph) * 0.008 + kick * Math.sin(t * 7) * 0.01,
          y = m.y - (m.fix ? 0 : roll),
          b = [m.x, y, Math.max(3, m.c[2] * (1 + w)), Math.max(3, m.c[3] * (1 - w * 1.5)), m.p, m.R];
        if (m.main) main = b;
        if (y + b[3] > -PAD - 80 && y - b[3] < H + PAD + 80) B.push(b);
      }
      if (drop && main) {
        const e = (now - drop.t) / 1000,
          r = drop.r,
          y0 = main[1] + main[3];
        if (e < 0.6) {
          const k = Math.max(0, e / 0.6);
          B.push([main[0], y0 - 14 + k * k * r * 0.9, Math.max(2, r * k), Math.max(2, r * k * 1.1), 2, 0]);
        } else if (e < 1.15) {
          const k = (e - 0.6) / 0.55;
          B.push([main[0], y0 - 14 + r * 0.9 + k * k * (H - y0 + 20), r * (1 - k * 0.12), r * (1.1 + k * 0.35), 2, 0]);
        } else {
          drop = null;
          rip = [W / 2, H - 60, 0, 0.3];
        }
      } else if (drop && now - drop.t > 1500) drop = null;
      const F = floaters(L, dt, still),
        back = L.lava.map((f, i) => {
          const S = clamp(W / 1300, 0.42, 1.1),
            px = still ? 0 : (M.x - W / 2) * 0.012 * (i % 2 ? 1 : -1) * M.a;
          return [
            f[0] * W + (still ? 0 : Math.sin(t * f[4] + i) * 34 * S) + px,
            f[1] * H + (still ? 0 : Math.sin(t * f[4] * 1.35 + i * 2.2) * H * 0.075),
            f[2] * S,
            f[3] * S,
          ];
        });
      if (G && G.ok && !(ema > 30 && P.a < 0.05 && !L.lead && stat.frames++ & 1)) {
        if (++cnt > 50) {
          cnt = 0;
          const cap = G.soft ? 0.32 : P.a > 0.05 || L.lead ? Math.min(1.25, window.devicePixelRatio || 1) : 0.6,
            lo = G.soft ? 0.2 : 0.4;
          if (ema > 23) q = Math.max(lo, q * 0.82);
          else if (ema < 18.5 && q < cap) q = Math.min(cap, q * 1.18);
          else if (q > cap) q = cap;
        }
        draw(
          G,
          cv,
          W,
          H,
          q,
          L,
          B.concat(F),
          back,
          [M.x, M.y, M.a * (typed < 1 ? 0.3 : 1)],
          [clamp((P.x - M.x) * 0.05, -9, 9) * L.smear * M.a, clamp((P.y - M.y) * 0.05, -9, 9) * L.smear * M.a],
          rip,
          spotAt(L, dt, still, c, roll),
        );
        const at = `translateY(${roll - PAD}px)`;
        if (cv._at !== at) cv.style.transform = cv._at = at;
        const tall = `${H + 2 * PAD}px`;
        if (cv._tall !== tall) cv.style.height = cv._tall = tall;
      }
    } else {
      cur = aim;
      if (aim.kind === "theatre") theatre(dt, still, c, roll);
      if (aim.kind === "desk") lampLight(aim, dt, t, still);
      if (aim.kind === "land") {
        ground(dt, still, roll);
        jelly(dt, still, roll);
        birds(dt, t, still);
      }
    }
    root.__stage = stat;
    stat.frames++;
    stat.cost += (performance.now() - c0 - stat.cost) * 0.05;
    stat.ema = ema;
    stat.q = q;
    stat.soft = G && G.soft;
  }
  const at = (e) => {
    const r = root.getBoundingClientRect(),
      z = r.width / root.offsetWidth || 1;
    P.x = (e.clientX - r.left) / z;
    P.y = (e.clientY - r.top) / z;
    if (!P.on && P.a < 0.05) {
      P.px = P.sx = P.x;
      P.py = P.sy = P.y;
      P.vx = P.vy = 0;
    }
    P.on = 1;
  };
  const out = () => {
      P.on = 0;
    },
    down = (e) => {
      at(e);
      rip = [P.x, P.y, 0, rm.matches ? 0 : 0.2];
    },
    up = (e) => {
      if (e.pointerType !== "mouse") P.on = 0;
    };
  root.addEventListener("pointermove", at, { passive: true });
  root.addEventListener("pointerdown", down, { passive: true });
  root.addEventListener("pointerleave", out);
  root.addEventListener("pointerup", up);
  root.addEventListener("pointercancel", out);
  const ro = new ResizeObserver(() => {
    dirty = true;
  });
  ro.observe(root);
  const watch = () => {
    all("[data-body],[data-anchor],[data-card]").forEach((e) => ro.observe(e));
  };
  watch();
  const io = new IntersectionObserver((e) => {
    seen = e[e.length - 1].isIntersecting;
  });
  io.observe(root);
  if (document.fonts && document.fonts.ready)
    document.fonts.ready.then(() => {
      dirty = true;
    });
  raf = requestAnimationFrame(frame);
  return {
    stat,
    touch() {
      dirty = true;
      watch();
    },
    tap() {
      kick = Math.min(1, kick + 0.5);
      typed = 0;
      dirty = true;
    },
    drop(r) {
      if (!rm.matches) drop = { t: performance.now() + 120, r };
    },
    thud() {
      if (rm.matches) return;
      for (const m of edges.values()) {
        m.live = 1;
        for (let i = 0; i <= 60; i++) m.v[i] += 220 * Math.exp(-Math.pow((i - 30) / 13, 2)) * (i % 2 ? 1 : 0.8);
      }
    },
    stop() {
      cancelAnimationFrame(raf);
      cv.remove();
      ro.disconnect();
      io.disconnect();
      root.removeEventListener("pointermove", at);
      root.removeEventListener("pointerdown", down);
      root.removeEventListener("pointerleave", out);
      root.removeEventListener("pointerup", up);
      root.removeEventListener("pointercancel", out);
      if (G) {
        const x = G.gl.getExtension("WEBGL_lose_context");
        if (x) x.loseContext();
      }
    },
  };
}
export { mount };
