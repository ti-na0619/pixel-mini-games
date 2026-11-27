// ===========================================================================
// STARGRAZER — core constants, math, palette
// ===========================================================================
const DEG = Math.PI / 180;
const TN = 1024, TEXEL = 4, TILE = TN * TEXEL;   // terrain tile: 4096 m, seamless
const NCLOUD = 512;
// a big full moon low in the south-east: silver-blue light, long purple shadows
const SUN_AZ = 140 * DEG, SUN_EL = 11.5 * DEG;
const SUN = [Math.sin(SUN_AZ) * Math.cos(SUN_EL), Math.sin(SUN_EL), -Math.cos(SUN_AZ) * Math.cos(SUN_EL)];
const SUN_HDG = SUN_AZ;                            // heading that points at the moon
const CLOUD_BASE = 112, CLOUD_H = 24;
const MAXD = 7000;
const LAMPS = 24;                                  // saucer rim lamps
const QS = new URLSearchParams(location.search);
// ?det makes every random choice repeatable (tests)
if (QS.has('det')) { let a = (+QS.get('seed') | 0) ^ 0x9e3779b9; Math.random = () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const CLOUD_THR = 0.56, NO_CLOUDS = QS.has('noclouds');
const IS_TOUCH = (matchMedia && matchMedia('(pointer: coarse)').matches) || ('ontouchstart' in window && navigator.maxTouchPoints > 0);

const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const wrapPi = a => { a = (a + Math.PI) % (2 * Math.PI); if (a < 0) a += 2 * Math.PI; return a - Math.PI; };
const wrap2Pi = a => { a %= 2 * Math.PI; return a < 0 ? a + 2 * Math.PI : a; };
const easeIO = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
const expK = (k, dt) => 1 - Math.exp(-k * dt);

// ---- vec3 (plain arrays) ---------------------------------------------------
const vadd = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const vsub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const vscl = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const vmad = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const vdot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const vcross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const vlen = a => Math.hypot(a[0], a[1], a[2]);
const vnorm = a => { const l = vlen(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const vlerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// ---- mat4 (column-major Float32Array) --------------------------------------
function mperspective(fovy, aspect, near, far) {
  const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
  const m = new Float32Array(16);
  m[0] = f / aspect; m[5] = f; m[10] = (far + near) * nf; m[11] = -1; m[14] = 2 * far * near * nf;
  return m;
}
function mortho(l, r, b, t, n, f) {
  const m = new Float32Array(16);
  m[0] = 2 / (r - l); m[5] = 2 / (t - b); m[10] = -2 / (f - n);
  m[12] = -(r + l) / (r - l); m[13] = -(t + b) / (t - b); m[14] = -(f + n) / (f - n); m[15] = 1;
  return m;
}
function mmul(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  }
  return o;
}
// view matrix from camera position and its right/up/back axes
function mview(p, r, u, b) {
  const m = new Float32Array(16);
  m[0] = r[0]; m[4] = r[1]; m[8] = r[2];
  m[1] = u[0]; m[5] = u[1]; m[9] = u[2];
  m[2] = b[0]; m[6] = b[1]; m[10] = b[2];
  m[12] = -vdot(r, p); m[13] = -vdot(u, p); m[14] = -vdot(b, p); m[15] = 1;
  return m;
}
// model matrix from position and right/up/forward axes (object x,y,z)
function mmodel(p, r, u, f, s = 1) {
  const m = new Float32Array(16);
  m[0] = r[0] * s; m[1] = r[1] * s; m[2] = r[2] * s;
  m[4] = u[0] * s; m[5] = u[1] * s; m[6] = u[2] * s;
  m[8] = f[0] * s; m[9] = f[1] * s; m[10] = f[2] * s;
  m[12] = p[0]; m[13] = p[1]; m[14] = p[2]; m[15] = 1;
  return m;
}
function xform(m, p) {
  return [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
          m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
          m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
}

// ---- quaternions [x,y,z,w] for camera blending ------------------------------
function quatFromAxes(r, u, b) {
  const m00 = r[0], m10 = r[1], m20 = r[2], m01 = u[0], m11 = u[1], m21 = u[2], m02 = b[0], m12 = b[1], m22 = b[2];
  const tr = m00 + m11 + m22;
  let x, y, z, w, s;
  if (tr > 0) { s = Math.sqrt(tr + 1) * 2; w = 0.25 * s; x = (m21 - m12) / s; y = (m02 - m20) / s; z = (m10 - m01) / s; }
  else if (m00 > m11 && m00 > m22) { s = Math.sqrt(1 + m00 - m11 - m22) * 2; w = (m21 - m12) / s; x = 0.25 * s; y = (m01 + m10) / s; z = (m02 + m20) / s; }
  else if (m11 > m22) { s = Math.sqrt(1 + m11 - m00 - m22) * 2; w = (m02 - m20) / s; x = (m01 + m10) / s; y = 0.25 * s; z = (m12 + m21) / s; }
  else { s = Math.sqrt(1 + m22 - m00 - m11) * 2; w = (m10 - m01) / s; x = (m02 + m20) / s; y = (m12 + m21) / s; z = 0.25 * s; }
  const l = Math.hypot(x, y, z, w);
  return [x / l, y / l, z / l, w / l];
}
function axesFromQuat(q) {
  const [x, y, z, w] = q;
  return {
    r: [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w)],
    u: [2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w)],
    b: [2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)],
  };
}
function qslerp(a, b, t) {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  let bb = b;
  if (d < 0) { d = -d; bb = [-b[0], -b[1], -b[2], -b[3]]; }
  if (d > 0.9995) {
    const o = [lerp(a[0], bb[0], t), lerp(a[1], bb[1], t), lerp(a[2], bb[2], t), lerp(a[3], bb[3], t)];
    const l = Math.hypot(...o); return o.map(v => v / l);
  }
  const th = Math.acos(d), s = Math.sin(th);
  const wa = Math.sin((1 - t) * th) / s, wb = Math.sin(t * th) / s;
  return [a[0] * wa + bb[0] * wb, a[1] * wa + bb[1] * wb, a[2] * wa + bb[2] * wb, a[3] * wa + bb[3] * wb];
}

// ---- palette ----------------------------------------------------------------
// One limited palette for the world. Every colour the world shader picks is a
// named entry; the composite pass dithers any in-between colour onto the two
// nearest entries with a 4x4 Bayer matrix.
const PAL = {
  K0: '#05040a', K1: '#0c0918', K2: '#120e22',
  N1: '#181536', N2: '#201e48', N3: '#2b2a5a', N4: '#38386e', N5: '#4a4c86',
  PU1: '#1d1230', PU2: '#2c1c47', PU3: '#3f2a60', PU4: '#57407c',
  T1: '#0f3a40', T2: '#145650', T3: '#1f7a68', T4: '#33a283', T5: '#5fd0a6', T6: '#a4f3d2',
  M1: '#6f7fae', M2: '#97a6cf', M3: '#c3cdea', M4: '#e8eefb', WHT: '#ffffff', MCR: '#f4f1dc', MMA: '#c9c4b0', MMB: '#a3a091',
  G0: '#0a1a1c', G1: '#0f2622', G2: '#15362c', G3: '#1d4a36', G4: '#286143', G5: '#3a7d52', G6: '#5c9c6c',
  B1: '#0f2a30', B2: '#15403f', B3: '#1d5653', B4: '#2b706a',
  D1: '#22180f', D2: '#3a2a18', D3: '#5a4224', D4: '#7e6136', D5: '#a3854e',
  WA0: '#0c1630', WA1: '#16244a', WA2: '#253863', WA3: '#3d5380', WA4: '#6178a2', WA5: '#93a6c8',
  W1: '#1a1110', W2: '#2e1e18', W3: '#4a3024', W4: '#6a4632',
  BR1: '#3a1420', BR2: '#5c1f2a', BR3: '#82303a',
  C0: '#06100f', C1: '#0b1c19', C2: '#122a25', C3: '#1b3d33',
  PK1: '#d48a9e', PK2: '#8e4c62',
  S1: '#dfe3ee', S2: '#a3abc2', S3: '#666e88', S4: '#40465c',
  MAG: '#ff4fc0', MAG2: '#8a1f6a', CYN: '#4ff3ff', CYN2: '#1f7f96', AMB: '#ffbf4a', AMB2: '#94601f', YEL: '#ffe58a',
};
const hex3 = h => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
const PAL_NAMES = Object.keys(PAL);
const PAL_RGB = new Float32Array(PAL_NAMES.length * 3);
PAL_NAMES.forEach((n, i) => PAL_RGB.set(hex3(PAL[n]), i * 3));
const GLSL_PAL = PAL_NAMES.map(n => { const c = hex3(PAL[n]); return `const vec3 ${n} = vec3(${c[0].toFixed(4)},${c[1].toFixed(4)},${c[2].toFixed(4)});`; }).join('\n');

// UI colours (cockpit / HUD) packed as little-endian ABGR for Uint32 buffers
const rgba32 = (h, a = 255) => ((a << 24) | (parseInt(h.slice(5, 7), 16) << 16) | (parseInt(h.slice(3, 5), 16) << 8) | parseInt(h.slice(1, 3), 16)) >>> 0;
const UC = {};
for (const n of PAL_NAMES) UC[n] = rgba32(PAL[n]);
Object.assign(UC, {
  HUD: rgba32('#7dffd6'), HUD2: rgba32('#2fae92'), HUDK: rgba32('#06221c'),
  BIO0: rgba32('#03140c'), BIO1: rgba32('#0a3a1e'), BIO2: rgba32('#16702f'), BIO3: rgba32('#3fd25a'), BIO4: rgba32('#b4ffb0'),
  PN0: rgba32('#08060f'), PN1: rgba32('#110d1d'), PN2: rgba32('#1a1530'), PN3: rgba32('#2a2348'), PN4: rgba32('#3f3668'), PN5: rgba32('#5f5694'),
  DIAL: rgba32('#05040a'), DIAL2: rgba32('#0b0916'),
  RED: rgba32('#ff4a6a'), REDD: rgba32('#3a1222'), AMBL: rgba32('#ffbf4a'), AMBD: rgba32('#33240f'), GRN: rgba32('#5fffb0'), GRND: rgba32('#0e3324'),
  TEAL: rgba32('#5fd0a6'), TEAL2: rgba32('#1f7a68'), TEALD: rgba32('#0b2a26'),
  SKY: rgba32('#3b4fa0'), SKY2: rgba32('#2a3878'), GND: rgba32('#1f5a3c'), GND2: rgba32('#143d2a'),
  CLEAR: 0,
});
