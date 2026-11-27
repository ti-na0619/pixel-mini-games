// ===========================================================================
// WebGL2 setup, programs, render targets, adaptive internal resolution
// ===========================================================================
const cvs = document.getElementById('gl');
const ucvs = document.getElementById('ui');
const uctx = ucvs.getContext('2d', { alpha: true });
let gl = null;
try {
  gl = cvs.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false,
    premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
} catch (e) { gl = null; }

const GLX = { floatLinear: false };
function glErrorText(src, log) {
  const lines = src.split('\n');
  const m = /ERROR: \d+:(\d+)/.exec(log || '');
  if (!m) return log;
  const n = +m[1];
  return log + '\n' + lines.slice(Math.max(0, n - 3), n + 2).map((l, i) => (n - 2 + i) + ': ' + l).join('\n');
}
function compileShader(type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(s);
    throw new Error('Shader compile failed:\n' + glErrorText(src, log));
  }
  return s;
}
function makeProgram(vsSrc, fsSrc, attribs) {
  const p = gl.createProgram();
  gl.attachShader(p, compileShader(gl.VERTEX_SHADER, vsSrc));
  gl.attachShader(p, compileShader(gl.FRAGMENT_SHADER, fsSrc));
  (attribs || []).forEach((a, i) => gl.bindAttribLocation(p, i, a));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('Program link failed: ' + gl.getProgramInfoLog(p));
  const u = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) {
    const info = gl.getActiveUniform(p, i);
    const name = info.name.replace(/\[0\]$/, '');
    u[name] = gl.getUniformLocation(p, info.name);
  }
  return { p, u };
}
function makeTex(w, h, ifmt, fmt, type, data, opt = {}) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, ifmt, w, h, 0, fmt, type, data);
  const wrap = opt.wrap || gl.REPEAT;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  const mag = opt.mag || gl.LINEAR;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, mag);
  if (opt.mips) {
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  } else gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, opt.min || mag);
  return t;
}
function makeTarget(w, h, withDepth) {
  const tex = makeTex(w, h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, null, { wrap: gl.CLAMP_TO_EDGE, mag: gl.NEAREST });
  const fb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  let rb = null;
  if (withDepth) {
    rb = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { fb, tex, rb, w, h };
}
function freeTarget(t) {
  if (!t) return;
  gl.deleteFramebuffer(t.fb); gl.deleteTexture(t.tex); if (t.rb) gl.deleteRenderbuffer(t.rb);
}

// ---- internal resolution ---------------------------------------------------
// The short side of the screen is rendered at ~340 px and blown up by an
// integer factor with nearest-neighbour sampling (CSS image-rendering).
const VIEWPORT = { W: 0, H: 0, UW: 0, UH: 0, scale: 1, base: 1, level: 0, dpr: 1, onResize: [] };
let sceneRT = null;
// The world canvas drops resolution under load (level > 0); the pixel-art UI
// canvas always stays at the base scale so the cockpit never reflows.
function applySize() {
  const dpr = window.devicePixelRatio || 1;
  const cw = Math.max(1, window.innerWidth), ch = Math.max(1, window.innerHeight);
  const dw = Math.round(cw * dpr), dh = Math.round(ch * dpr);
  let base = Math.max(1, Math.round(Math.min(dw, dh) / 340));
  while ((dw / base) * (dh / base) > 340000) base++;
  VIEWPORT.base = base; VIEWPORT.dpr = dpr;
  const scale = base + VIEWPORT.level;
  VIEWPORT.scale = scale;
  const W = Math.max(48, Math.ceil(dw / scale)), H = Math.max(48, Math.ceil(dh / scale));
  const UW = Math.max(48, Math.ceil(dw / base)), UH = Math.max(48, Math.ceil(dh / base));
  const glChanged = W !== VIEWPORT.W || H !== VIEWPORT.H;
  const uiChanged = UW !== VIEWPORT.UW || UH !== VIEWPORT.UH;
  VIEWPORT.W = W; VIEWPORT.H = H; VIEWPORT.UW = UW; VIEWPORT.UH = UH;
  const size = (c, w, h, s) => {
    if (c.width !== w) c.width = w;
    if (c.height !== h) c.height = h;
    c.style.width = (w * s / dpr) + 'px'; c.style.height = (h * s / dpr) + 'px';
  };
  size(cvs, W, H, scale);
  size(ucvs, UW, UH, base);
  if (gl && glChanged) {
    freeTarget(sceneRT);
    sceneRT = makeTarget(W, H, true);
  }
  if (uiChanged) VIEWPORT.onResize.forEach(f => f(UW, UH));
}

const PERF = { acc: 0, n: 0, good: 0, ups: 0, warm: 0, frozen: QS.has('fixedres') };
// Watches real frame times. Sustained < ~42 fps drops one resolution step;
// a long run at a vsync-limited 57+ fps tries one step back up (at most twice).
function perfTick(dt) {
  if (PERF.frozen || document.hidden || dt > 0.25) return;
  if (PERF.warm < 2.5) { PERF.warm += dt; return; }      // ignore shader warm-up / uploads
  PERF.acc += dt; PERF.n++;
  if (PERF.acc < 1.6) return;
  const avg = PERF.acc / PERF.n;
  // never let the world fall below ~170 px tall: chunkier than that stops reading as the scene
  const short = Math.round(Math.max(1, Math.min(window.innerWidth, window.innerHeight)) * VIEWPORT.dpr);
  const maxLevel = Math.max(0, Math.floor(short / 170) - VIEWPORT.base);
  if (avg > 0.0235 && VIEWPORT.level < maxLevel) {
    VIEWPORT.level++; PERF.good = 0; PERF.warm = 1.5; applySize();
  } else if (avg < 0.0175 && VIEWPORT.level > 0 && PERF.ups < 2) {
    PERF.good += PERF.acc;
    if (PERF.good > 10) { VIEWPORT.level--; PERF.ups++; PERF.good = 0; PERF.warm = 1.5; applySize(); }
  } else PERF.good = 0;
  PERF.acc = 0; PERF.n = 0;
}
