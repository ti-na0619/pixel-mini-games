// ---------------------------------------------------------------------------
// STARGRAZER world generator — runs in a Web Worker (main-thread fallback).
// A seamlessly tiling night prairie: rolling hills, streams in valleys,
// puddles, dirt paths, copses; plus placements for trees, barns, fences and
// cow herds. Everything is periodic on the tile.
// ---------------------------------------------------------------------------
function generateWorld(o, progress) {
  'use strict';
  const N = o.N, S = o.S, NC = o.NC, L = N * S;
  const NN = N * N;
  const SEED = Math.imul((o.seed >>> 0) ^ 0x5bd1e995, 0x27d4eb2d) | 0;

  const GX = new Float32Array(256), GY = new Float32Array(256);
  for (let i = 0; i < 256; i++) { const a = (i + 0.37) * (Math.PI * 2 / 256); GX[i] = Math.cos(a); GY[i] = Math.sin(a); }
  function hash(x, y, s) {
    let h = Math.imul(x, 0x8da6b343) ^ Math.imul(y, 0xd8163841) ^ Math.imul(s + SEED, 0xcb1ab31f);
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
    h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
    return (h ^ (h >>> 15)) & 255;
  }
  const fh = (x, y, s) => (hash(x, y, s) + hash(x, y, s + 7) / 256) / 256;
  function pnoise(x, y, P, s) {
    let xi = Math.floor(x), yi = Math.floor(y);
    const fx = x - xi, fy = y - yi;
    xi %= P; if (xi < 0) xi += P;
    yi %= P; if (yi < 0) yi += P;
    const xj = xi + 1 === P ? 0 : xi + 1, yj = yi + 1 === P ? 0 : yi + 1;
    const a = hash(xi, yi, s), b = hash(xj, yi, s), c = hash(xi, yj, s), d = hash(xj, yj, s);
    const n00 = GX[a] * fx + GY[a] * fy, n10 = GX[b] * (fx - 1) + GY[b] * fy;
    const n01 = GX[c] * fx + GY[c] * (fy - 1), n11 = GX[d] * (fx - 1) + GY[d] * (fy - 1);
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const nx0 = n00 + (n10 - n00) * u, nx1 = n01 + (n11 - n01) * u;
    return (nx0 + (nx1 - nx0) * v) * 1.4142;
  }
  function fbm(u, v, P, oct, gain, s) {
    let sum = 0, amp = 1, norm = 0;
    for (let i = 0; i < oct; i++) { sum += amp * pnoise(u * P, v * P, P, s + i * 977); norm += amp; amp *= gain; P *= 2; }
    return sum / norm;
  }
  const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

  // ---- 1. heights: streams wind along valleys, hills roll away from them ----
  const H = new Float32Array(NN), RIV = new Float32Array(NN), PATH = new Float32Array(NN);
  for (let j = 0; j < N; j++) {
    const v = j / N;
    for (let i = 0; i < N; i++) {
      const u = i / N, k = j * N + i;
      const wu = u + 0.06 * fbm(u, v, 3, 4, 0.5, 11), wv = v + 0.06 * fbm(u, v, 3, 4, 0.5, 29);
      const riv = Math.abs(fbm(wu, wv, 3, 5, 0.5, 501));
      const hills = fbm(wu, wv, 4, 6, 0.5, 101), broad = fbm(u, v, 2, 3, 0.5, 202);
      const valley = sstep(0.012, 0.2, riv);
      let h = 5 + Math.max(1, 40 + 55 * hills + 30 * broad) * valley;
      const chn = 1 - sstep(0.0045, 0.015, riv);
      h = h * (1 - chn) - 2.6 * chn;
      const pn = fbm(u, v, 28, 3, 0.5, 303);
      if (pn > 0.4) h -= (pn - 0.4) * 60 * (1 - sstep(9, 26, h));
      H[k] = h; RIV[k] = riv;
      // dirt paths: another winding isoline, kept off the water
      const pq = fbm(u + 0.04 * fbm(u, v, 6, 3, 0.5, 71), v + 0.04 * fbm(u, v, 6, 3, 0.5, 73), 3, 3, 0.5, 909);   // signed
      PATH[k] = pq;
    }
    if ((j & 15) === 15) progress(0.5 * (j + 1) / N, 'ROLLING OUT THE PRAIRIE');
  }
  // paths: convert the signed noise to a signed distance (metres) to its zero isoline -> constant width
  {
    const D = new Float32Array(NN);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const k = j * N + i;
      const gx = (PATH[j * N + (i + 1) % N] - PATH[j * N + (i - 1 + N) % N]) * 0.5;
      const gz = (PATH[((j + 1) % N) * N + i] - PATH[((j - 1 + N) % N) * N + i]) * 0.5;
      D[k] = PATH[k] / Math.max(Math.hypot(gx, gz), 1e-6) * S;
    }
    PATH.set(D);
  }
  let maxH = -1e9, minH = 1e9;
  for (let k = 0; k < NN; k++) { if (H[k] > maxH) maxH = H[k]; if (H[k] < minH) minH = H[k]; }

  // ---- 2. normals + AO ----------------------------------------------------------
  const HS = new Float32Array(NN);
  for (let k = 0; k < NN; k++) HS[k] = H[k] > 0 ? H[k] : 0;
  const shade = new Uint8Array(NN * 4);
  const inv2S = 1 / (2 * S);
  for (let j = 0; j < N; j++) {
    const jm = ((j - 1 + N) % N) * N, jp = ((j + 1) % N) * N, jc = j * N;
    for (let i = 0; i < N; i++) {
      const im = (i - 1 + N) % N, ip = (i + 1) % N;
      const dx = (HS[jc + ip] - HS[jc + im]) * inv2S, dz = (HS[jp + i] - HS[jm + i]) * inv2S;
      const il = 1 / Math.sqrt(dx * dx + 1 + dz * dz), k4 = (jc + i) * 4;
      shade[k4] = Math.round((-dx * il * 0.5 + 0.5) * 255);
      shade[k4 + 1] = Math.round((-dz * il * 0.5 + 0.5) * 255);
    }
  }
  {
    const A = new Float32Array(HS), B = new Float32Array(NN);
    const R = 7, inv = 1 / (2 * R + 1);
    for (let pass = 0; pass < 2; pass++) {
      for (let j = 0; j < N; j++) {
        const jc = j * N; let s = 0;
        for (let d = -R; d <= R; d++) s += A[jc + ((d + N) % N)];
        for (let i = 0; i < N; i++) { B[jc + i] = s * inv; s += A[jc + ((i + R + 1) % N)] - A[jc + ((i - R + N) % N)]; }
      }
      for (let i = 0; i < N; i++) {
        let s = 0;
        for (let d = -R; d <= R; d++) s += B[((d + N) % N) * N + i];
        for (let j = 0; j < N; j++) { A[j * N + i] = s * inv; s += B[((j + R + 1) % N) * N + i] - B[((j - R + N) % N) * N + i]; }
      }
    }
    for (let k = 0; k < NN; k++) shade[k * 4 + 3] = Math.round(Math.min(1, Math.max(0.2, 0.72 + (HS[k] - A[k]) * 0.05)) * 255);
  }
  progress(0.58, 'CASTING MOON SHADOWS');

  // ---- 3. long moon shadows (horizon propagation, wraps) -------------------------
  {
    const dx = Math.sin(o.sunAz), dz = -Math.cos(o.sunAz), tanE = Math.tan(o.sunEl);
    const M = new Float32Array(NN).fill(-1e9), HZ = new Float32Array(NN);
    if (Math.abs(dx) >= Math.abs(dz)) {
      const sx = dx > 0 ? 1 : -1, f = dz / Math.abs(dx), drop = Math.hypot(1, f) * S * tanE;
      for (let lap = 0; lap < 2 * N; lap++) {
        const ii = sx < 0 ? (lap % N) : (N - 1 - (lap % N)), iu = (ii + sx + N) % N;
        for (let j = 0; j < N; j++) {
          const jf = j + f, j0 = Math.floor(jf), t = jf - j0, ja = ((j0 % N) + N) % N, jb = (ja + 1) % N;
          const up = M[ja * N + iu] * (1 - t) + M[jb * N + iu] * t - drop, k = j * N + ii;
          HZ[k] = up; M[k] = HS[k] > up ? HS[k] : up;
        }
      }
    } else {
      const sz = dz > 0 ? 1 : -1, f = dx / Math.abs(dz), drop = Math.hypot(1, f) * S * tanE;
      for (let lap = 0; lap < 2 * N; lap++) {
        const jj = sz < 0 ? (lap % N) : (N - 1 - (lap % N)), ju = (jj + sz + N) % N;
        for (let i = 0; i < N; i++) {
          const fi = i + f, i0 = Math.floor(fi), t = fi - i0, ia = ((i0 % N) + N) % N, ib = (ia + 1) % N;
          const up = M[ju * N + ia] * (1 - t) + M[ju * N + ib] * t - drop, k = jj * N + i;
          HZ[k] = up; M[k] = HS[k] > up ? HS[k] : up;
        }
      }
    }
    for (let k = 0; k < NN; k++) { const d = HZ[k] - HS[k]; shade[k * 4 + 2] = Math.round((d <= 0 ? 1 : Math.max(0, 1 - d / 1.5)) * 255); }
  }
  progress(0.66, 'SEEDING GRASS');

  // ---- 4. detail: copse density, grass hue, path mask, misc -----------------------
  const detail = new Uint8Array(NN * 4);
  for (let j = 0; j < N; j++) {
    const v = j / N;
    for (let i = 0; i < N; i++) {
      const u = i / N, k = j * N + i, k4 = k * 4;
      const h = H[k];
      let td = (fbm(u, v, 10, 4, 0.55, 41) * 0.7 + 0.5 - 0.6) * 3.2;
      td += (1 - sstep(0.02, 0.06, RIV[k])) * 0.55;          // shrubs line the streams
      if (h < 0.6 || Math.abs(PATH[k]) < 5) td = 0;
      const gh = fbm(u, v, 8, 3, 0.5, 53) * 0.7 + 0.5;
      const misc = fbm(u, v, 64, 3, 0.55, 79) * 0.8 + 0.5;
      detail[k4] = Math.max(0, Math.min(255, Math.round(td * 255)));
      detail[k4 + 1] = Math.max(0, Math.min(255, Math.round(gh * 255)));
      // signed metres to the path centre line, 128 = on it, +-127 = 12 m: interpolates cleanly across the line
      detail[k4 + 2] = h > 0.5 ? Math.max(0, Math.min(255, Math.round(128 + PATH[k] / 12 * 127))) : 255;
      detail[k4 + 3] = Math.max(0, Math.min(255, Math.round(misc * 255)));
    }
    if ((j & 31) === 31) progress(0.66 + 0.16 * (j + 1) / N, 'SEEDING GRASS');
  }

  // ---- 5. thin night clouds: sparse flat heaps ---------------------------------------
  const cloud = new Uint8Array(NC * NC * 2);
  {
    const THR = o.cloudThr, CS = 32, NCELL = NC / CS, RMAX = 18;
    const cells = [];
    for (let cy = 0; cy < NCELL; cy++) for (let cx = 0; cx < NCELL; cx++) {
      const list = [];
      const cl = fbm((cx + 0.5) / NCELL, (cy + 0.5) / NCELL, 2, 3, 0.5, 141) * 0.9 + 0.5;
      if (fh(cx, cy, 501) < 0.03 + 0.42 * cl * cl) {
        const bx = (cx + 0.2 + 0.6 * fh(cx, cy, 502)) * CS, by = (cy + 0.2 + 0.6 * fh(cx, cy, 503)) * CS;
        const r = 7 + 8 * fh(cx, cy, 504);
        list.push([bx, by, r]);
        const ns = 3 + Math.floor(fh(cx, cy, 505) * 5);
        for (let q = 0; q < ns; q++) {
          const a = fh(cx, cy, 510 + q) * Math.PI * 2, d = (0.5 + 0.6 * fh(cx, cy, 520 + q)) * r;
          list.push([bx + Math.cos(a) * d * 1.3, by + Math.sin(a) * d * 0.6, r * (0.4 + 0.35 * fh(cx, cy, 530 + q))]);
        }
      }
      cells.push(list);
    }
    for (let j = 0; j < NC; j++) {
      const v = j / NC, cyc = Math.floor(j / CS);
      for (let i = 0; i < NC; i++) {
        const u = i / NC, cxc = Math.floor(i / CS);
        let f = -1;
        for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
          const list = cells[((cyc + oy + NCELL) % NCELL) * NCELL + ((cxc + ox + NCELL) % NCELL)];
          for (const b of list) {
            let dx = i - b[0], dy = j - b[1];
            dx -= NC * Math.round(dx / NC); dy -= NC * Math.round(dy / NC);
            const s2 = (b[2] / RMAX) ** 2, val = s2 * (1 - (dx * dx + dy * dy) / (b[2] * b[2]));
            if (val > f) f = val;
          }
        }
        const det = fbm(u, v, 32, 3, 0.5, 91);
        const c = THR + (1 - THR) * Math.max(-1, Math.min(1, f + det * 0.12));
        const kk = (j * NC + i) * 2;
        cloud[kk] = Math.max(0, Math.min(255, Math.round(c * 255)));
        cloud[kk + 1] = Math.max(0, Math.min(255, Math.round((fbm(u, v, 48, 3, 0.55, 97) * 0.8 + 0.5) * 255)));
      }
      if ((j & 31) === 31) progress(0.82 + 0.1 * (j + 1) / NC, 'DRAWING THIN CLOUDS');
    }
  }

  // ---- 6. placements: trees (sprites), barns + fences, herds -------------------------
  const hAt = (x, z) => {
    const fx = x / S - 0.5, fz = z / S - 0.5;
    let ix = Math.floor(fx), iz = Math.floor(fz);
    const tx = fx - ix, tz = fz - iz;
    ix = ((ix % N) + N) % N; iz = ((iz % N) + N) % N;
    const ix1 = (ix + 1) % N, iz1 = (iz + 1) % N;
    const a = H[iz * N + ix], b = H[iz * N + ix1], c = H[iz1 * N + ix], d = H[iz1 * N + ix1];
    const t0 = a + (b - a) * tx, t1 = c + (d - c) * tx;
    return t0 + (t1 - t0) * tz;
  };
  const texAt = (x, z, ch) => { const i = ((Math.floor(x / S) % N) + N) % N, j = ((Math.floor(z / S) % N) + N) % N; return detail[(j * N + i) * 4 + ch] / 255; };
  const pathAt = (x, z) => Math.abs(texAt(x, z, 2) * 255 - 128) / 127 * 12;   // metres to the nearest path (12 = far / water)
  const slopeAt = (x, z) => Math.hypot(hAt(x + 4, z) - hAt(x - 4, z), hAt(x, z + 4) - hAt(x, z - 4)) / 8;
  // trees: jittered 10 m grid thinned by the copse mask
  const trees = [];
  const TC = 10, NT = Math.floor(L / TC);
  for (let cy = 0; cy < NT; cy++) for (let cx = 0; cx < NT; cx++) {
    const x = (cx + 0.15 + 0.7 * fh(cx, cy, 901)) * TC, z = (cy + 0.15 + 0.7 * fh(cx, cy, 902)) * TC;
    const d = texAt(x, z, 0);
    const lone = fh(cx, cy, 905) < 0.004;                                    // lone trees on the open prairie
    if (!(fh(cx, cy, 903) < d * 0.45 || lone)) continue;
    const h = hAt(x, z);
    if (h < 0.8 || pathAt(x, z) < 4.5) continue;
    const conifer = fh(cx, cy, 904) < 0.45 || lone;
    const size = conifer ? 7 + 7 * fh(cx, cy, 906) : 3 + 3 * fh(cx, cy, 906);
    trees.push(x, h - 0.3, z, size, conifer ? 1 : 0, fh(cx, cy, 907));
  }
  progress(0.95, 'RAISING BARNS');
  // barns on flat dry ground, each with a fenced pasture; herds nearby and scattered
  const barns = [], fences = [], herds = [];
  let tries = 0;
  while (barns.length < 7 * 5 && tries++ < 4000) {
    const x = fh(tries, 1, 1201) * L, z = fh(tries, 2, 1202) * L, h = hAt(x, z);
    if (h < 3 || h > 70 || slopeAt(x, z) > 0.08 || pathAt(x, z) < 7) continue;
    if (barns.some((b, i) => i % 5 === 0 && Math.hypot(((b - x + L * 1.5) % L) - L / 2, ((barns[i + 2] - z + L * 1.5) % L) - L / 2) < 500)) continue;
    let ok = true;
    for (let a = 0; a < 6.28; a += 0.8) if (hAt(x + Math.cos(a) * 14, z + Math.sin(a) * 14) < 1) ok = false;
    if (!ok) continue;
    const rot = fh(tries, 3, 1203) * Math.PI * 2;
    barns.push(x, h, z, rot, 0.9 + 0.3 * fh(tries, 4, 1204));
    // pasture fence: a rectangle beside the barn
    const ca = Math.cos(rot), sa = Math.sin(rot);
    const w = 50 + 40 * fh(tries, 5, 1205), d2 = 40 + 40 * fh(tries, 6, 1206), ox = 16, oz = -d2 / 2;
    const P = (lx, lz) => [x + lx * ca - lz * sa, z + lx * sa + lz * ca];
    const c = [P(ox, oz), P(ox + w, oz), P(ox + w, oz + d2), P(ox, oz + d2)];
    for (let e = 0; e < 4; e++) { const a = c[e], b = c[(e + 1) % 4]; if (e === 3) { const m = [(a[0] * 0.65 + b[0] * 0.35), (a[1] * 0.65 + b[1] * 0.35)]; fences.push(a[0], a[1], m[0], m[1]); } else fences.push(a[0], a[1], b[0], b[1]); }
    const hc = P(ox + w / 2, oz + d2 / 2);
    herds.push(hc[0], hc[1], 5 + Math.floor(fh(tries, 7, 1207) * 4));
  }
  tries = 0;
  while (herds.length < 3 * 16 && tries++ < 4000) {
    const x = fh(tries, 11, 1301) * L, z = fh(tries, 12, 1302) * L, h = hAt(x, z);
    if (h < 2 || slopeAt(x, z) > 0.18 || texAt(x, z, 0) > 0.3) continue;
    let dry = true;
    for (let a = 0; a < 6.28; a += 0.7) if (hAt(x + Math.cos(a) * 30, z + Math.sin(a) * 30) < 0.6) dry = false;
    if (!dry) continue;
    herds.push(x, z, 4 + Math.floor(fh(tries, 13, 1303) * 6));
  }
  // a few stray fence runs across the open prairie
  for (let q = 0; q < 10; q++) {
    const x = fh(q, 21, 1401) * L, z = fh(q, 22, 1402) * L, a = fh(q, 23, 1403) * Math.PI, len = 60 + 120 * fh(q, 24, 1404);
    if (hAt(x, z) < 1 || hAt(x + Math.cos(a) * len, z + Math.sin(a) * len) < 1) continue;
    fences.push(x, z, x + Math.cos(a) * len, z + Math.sin(a) * len);
  }
  progress(1, 'READY');

  let water = 0;
  for (let k = 0; k < NN; k++) if (H[k] < 0) water++;
  return { height: H, shade, detail, cloud, maxH, minH, water: water / NN,
    trees: new Float32Array(trees), barns: new Float32Array(barns), fences: new Float32Array(fences), herds: new Float32Array(herds) };
}
