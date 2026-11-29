'use strict';
/* =====================================================================
   NIGHT MARKET GOLDFISH SCOOPING  ·  夜市撈金魚
   Single-file WebGL2 + Canvas2D pixel game. No external code/assets.
   ===================================================================== */

/* ---------------------------- math utils ---------------------------- */
const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const rnd = (a = 0, b = 1) => a + (b - a) * Math.random();
const rndi = (a, b) => Math.floor(a + (b - a + 1) * Math.random());
const pick = (a) => a[(Math.random() * a.length) | 0];
const wrapAng = (a) => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
const wrapDeg = (a) => { a = (a + 180) % 360; if (a < 0) a += 360; return a - 180; };
const easeOut = (t) => 1 - (1 - t) * (1 - t);
const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const nowS = () => performance.now() / 1000;

const M4 = {
  persp(fovy, asp, n, f) {
    const t = 1 / Math.tan(fovy / 2), nf = 1 / (n - f);
    return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) * nf, -1, 0, 0, 2 * f * n * nf, 0]);
  },
  lookAt(e, c, up) {
    let zx = e[0] - c[0], zy = e[1] - c[1], zz = e[2] - c[2];
    let l = Math.hypot(zx, zy, zz); zx /= l; zy /= l; zz /= l;
    let xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx;
    l = Math.hypot(xx, xy, xz); xx /= l; xy /= l; xz /= l;
    const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
    return new Float32Array([
      xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0,
      -(xx * e[0] + xy * e[1] + xz * e[2]), -(yx * e[0] + yy * e[1] + yz * e[2]), -(zx * e[0] + zy * e[1] + zz * e[2]), 1]);
  },
  mul(a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
    return o;
  },
  inv(a) {
    const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3], a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7];
    const a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11], a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];
    const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10;
    const b03 = a01 * a12 - a02 * a11, b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12;
    const b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30, b08 = a20 * a33 - a23 * a30;
    const b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
    let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
    if (!det) return new Float32Array(16);
    det = 1 / det;
    return new Float32Array([
      (a11 * b11 - a12 * b10 + a13 * b09) * det, (a02 * b10 - a01 * b11 - a03 * b09) * det,
      (a31 * b05 - a32 * b04 + a33 * b03) * det, (a22 * b04 - a21 * b05 - a23 * b03) * det,
      (a12 * b08 - a10 * b11 - a13 * b07) * det, (a00 * b11 - a02 * b08 + a03 * b07) * det,
      (a32 * b02 - a30 * b05 - a33 * b01) * det, (a20 * b05 - a22 * b02 + a23 * b01) * det,
      (a10 * b10 - a11 * b08 + a13 * b06) * det, (a01 * b08 - a00 * b10 - a03 * b06) * det,
      (a30 * b04 - a31 * b02 + a33 * b00) * det, (a21 * b02 - a20 * b04 - a23 * b00) * det,
      (a11 * b07 - a10 * b09 - a12 * b06) * det, (a00 * b09 - a01 * b07 + a02 * b06) * det,
      (a31 * b01 - a30 * b03 - a32 * b00) * det, (a20 * b03 - a21 * b01 + a22 * b00) * det]);
  },
  xf(m, x, y, z) {
    return [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13],
      m[2] * x + m[6] * y + m[10] * z + m[14], m[3] * x + m[7] * y + m[11] * z + m[15]];
  },
};

/* -------------------------- retro palette --------------------------
   32 colours. Every final pixel (3D + 2D) is snapped to this set.      */
const PAL_HEX = [
  '#0b0a12', '#1a1626', '#2b2238', '#453450', '#6e5f78', '#a99fb0', '#dcd7de', '#ffffff',
  '#0c1d3c', '#133b70', '#1b5eab', '#2585d8', '#3caaf2', '#78d0f6', '#c2eefd', '#2c1a1a',
  '#55301e', '#8c4f28', '#c47c3c', '#f0a74c', '#ffd87c', '#fff5c8', '#7c1a26', '#cc322c',
  '#f25c26', '#ff913c', '#f4c83c', '#2f7a3c', '#6cd25a', '#bdf28e', '#e2569a', '#ffa2cf',
];
const PAL = PAL_HEX.map((h) => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255]);
const K = {
  INK: PAL_HEX[0], NIGHT: PAL_HEX[1], DUSK: PAL_HEX[2], PLUM: PAL_HEX[3], MAUVE: PAL_HEX[4], GREY: PAL_HEX[5],
  LGREY: PAL_HEX[6], WHITE: PAL_HEX[7], NAVY: PAL_HEX[8], DBLUE: PAL_HEX[9], BLUE: PAL_HEX[10], TARP: PAL_HEX[11],
  BBLUE: PAL_HEX[12], CYAN: PAL_HEX[13], PCYAN: PAL_HEX[14], DBROWN: PAL_HEX[15], BROWN: PAL_HEX[16], WOOD: PAL_HEX[17],
  LWOOD: PAL_HEX[18], AMBER: PAL_HEX[19], YELLOW: PAL_HEX[20], CREAM: PAL_HEX[21], DRED: PAL_HEX[22], RED: PAL_HEX[23],
  ORANGE: PAL_HEX[24], LORANGE: PAL_HEX[25], GOLD: PAL_HEX[26], DGREEN: PAL_HEX[27], GREEN: PAL_HEX[28],
  LGREEN: PAL_HEX[29], PINK: PAL_HEX[30], LPINK: PAL_HEX[31],
};
// 4x4 ordered Bayer matrix (values 0..15)
const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const bayerAt = (x, y) => (BAYER4[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
