
/* ======================= PROCEDURAL ASSET GENERATION =======================
   Runs inside a Web Worker (built from this very function's source text).
   Produces:  1) wrinkled blue-tarp heightmap  (RGBA8: height, normal.xz, baked light)
              2) 16-frame looping, tileable caustics atlas (R8, 4x4 frames)
   The function is a generator so it can also run sliced on the main thread
   if Workers are unavailable (e.g. strict CSP).                               */
function* genAssets(o) {
  let s = (o.seed >>> 0) || 1;
  const rand = () => {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const TAU = Math.PI * 2;
  const P = new Uint8Array(512);
  for (let i = 0; i < 256; i++) P[i] = i;
  for (let i = 255; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); const t = P[i]; P[i] = P[j]; P[j] = t; }
  for (let i = 0; i < 256; i++) P[i + 256] = P[i];
  const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  const grad = (h, x, y) => {
    switch (h & 7) {
      case 0: return x + y; case 1: return -x + y; case 2: return x - y; case 3: return -x - y;
      case 4: return x; case 5: return -x; case 6: return y; default: return -y;
    }
  };
  const mix = (a, b, t) => a + (b - a) * t;
  const perlin = (x, y) => {
    const fx = Math.floor(x), fy = Math.floor(y);
    const X = fx & 255, Y = fy & 255; x -= fx; y -= fy;
    const u = fade(x), v = fade(y);
    const a = P[X] + Y, b = P[X + 1] + Y;
    return mix(mix(grad(P[a], x, y), grad(P[b], x - 1, y), u), mix(grad(P[a + 1], x, y - 1), grad(P[b + 1], x - 1, y - 1), u), v);
  };

  /* ---------------- 1. tarp heightmap ---------------- */
  const TW = o.tw, TH = o.th, W = o.poolW, L = o.poolL, N = TW * TH;
  const hgt = new Float32Array(N);
  for (let j = 0; j < TH; j++) {
    const z = (j + 0.5) / TH * L;
    for (let i = 0; i < TW; i++) {
      const x = (i + 0.5) / TW * W;
      let h = perlin(x * 2.6 + 1.7, z * 2.6 + 3.1) * 0.0045 + perlin(x * 6.5 + 11.3, z * 6.5 + 2.2) * 0.0018;
      // fine crinkles: ridged noise on rotated axes (avoids grid-aligned artefacts)
      const u1 = x * 0.866 + z * 0.5, v1 = -x * 0.5 + z * 0.866, u2 = x * 0.643 - z * 0.766, v2 = x * 0.766 + z * 0.643;
      const r1 = 1 - Math.abs(perlin(u1 * 13 + 3.3, v1 * 7 + 7.7)); h += r1 * r1 * r1 * r1 * 0.0007;
      const r2 = 1 - Math.abs(perlin(u2 * 7 + 31.1, v2 * 15 + 5.5)); h += r2 * r2 * r2 * r2 * 0.0005;
      const dw = Math.min(x, W - x, z, L - z);
      const fil = Math.max(0, 1 - dw / 0.045); h += fil * fil * 0.010;   // tarp curls up into the wall
      hgt[j * TW + i] = h;
    }
    if ((j & 31) === 31) yield { p: 0.02 + 0.18 * j / TH, label: 'SPREADING TARP' };
  }
  // folds: corner bunches, edge tucks, long interior creases
  const folds = [];
  const corners = [[0, 0], [W, 0], [0, L], [W, L]];
  for (const [cx, cz] of corners) {
    const base = Math.atan2(L / 2 - cz, W / 2 - cx);
    const n = 2 + Math.floor(rand() * 2);
    for (let k = 0; k < n; k++) {
      const a = base + (rand() - 0.5) * 1.2, len = 0.10 + rand() * 0.22;
      folds.push({ x0: cx, z0: cz, x1: cx + Math.cos(a) * len, z1: cz + Math.sin(a) * len, w: 0.007 + rand() * 0.008, a: 0.004 + rand() * 0.006, taper: 1 });
    }
  }
  for (let k = 0; k < 11; k++) {
    const side = Math.floor(rand() * 4); let x, z, a;
    if (side === 0) { x = rand() * W; z = 0; a = Math.PI / 2; } else if (side === 1) { x = rand() * W; z = L; a = -Math.PI / 2; }
    else if (side === 2) { x = 0; z = rand() * L; a = 0; } else { x = W; z = rand() * L; a = Math.PI; }
    a += (rand() - 0.5) * 0.9; const len = 0.05 + rand() * 0.16;
    folds.push({ x0: x, z0: z, x1: x + Math.cos(a) * len, z1: z + Math.sin(a) * len, w: 0.006 + rand() * 0.007, a: 0.003 + rand() * 0.005, taper: 1 });
  }
  for (let k = 0; k < 8; k++) {
    const x = 0.08 + rand() * (W - 0.16), z = 0.1 + rand() * (L - 0.2), a = rand() * Math.PI, len = 0.18 + rand() * 0.45;
    folds.push({ x0: x - Math.cos(a) * len / 2, z0: z - Math.sin(a) * len / 2, x1: x + Math.cos(a) * len / 2, z1: z + Math.sin(a) * len / 2,
      w: 0.010 + rand() * 0.016, a: (rand() < 0.5 ? -1 : 1) * (0.0015 + rand() * 0.0025), taper: 0 });
  }
  const dx = W / TW, dz = L / TH;
  for (const F of folds) {
    const ex = F.x1 - F.x0, ez = F.z1 - F.z0, el2 = ex * ex + ez * ez + 1e-9, pad = F.w * 3;
    const i0 = Math.max(0, Math.floor((Math.min(F.x0, F.x1) - pad) / dx)), i1 = Math.min(TW - 1, Math.ceil((Math.max(F.x0, F.x1) + pad) / dx));
    const j0 = Math.max(0, Math.floor((Math.min(F.z0, F.z1) - pad) / dz)), j1 = Math.min(TH - 1, Math.ceil((Math.max(F.z0, F.z1) + pad) / dz));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = (i + 0.5) * dx, z = (j + 0.5) * dz;
      let t = ((x - F.x0) * ex + (z - F.z0) * ez) / el2; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const qx = F.x0 + ex * t - x, qz = F.z0 + ez * t - z;
      const tp = F.taper ? (1 - t) * (1 - t) * (0.4 + 0.6 * (1 - t)) : Math.sin(t * Math.PI);
      hgt[j * TW + i] += F.a * Math.exp(-(qx * qx + qz * qz) / (F.w * F.w)) * tp;
    }
  }
  yield { p: 0.24, label: 'FOLDING CREASES' };

  // pack: R = height, G/B = normal xz, A = baked light (crease AO, wall AO, hose contact shadow)
  const hose = o.hose;
  const tarp = new Uint8Array(N * 4);
  const H = (i, j) => hgt[(j < 0 ? 0 : j >= TH ? TH - 1 : j) * TW + (i < 0 ? 0 : i >= TW ? TW - 1 : i)];
  const NS = 1.8;
  for (let j = 0; j < TH; j++) {
    const z = (j + 0.5) * dz;
    for (let i = 0; i < TW; i++) {
      const x = (i + 0.5) * dx, h = H(i, j);
      const gx = (H(i + 1, j) - H(i - 1, j)) / (2 * dx), gz = (H(i, j + 1) - H(i, j - 1)) / (2 * dz);
      let nx = -gx * NS, nz = -gz * NS; const nl = Math.hypot(nx, 1, nz); nx /= nl; nz /= nl;
      const lap = (H(i + 1, j) + H(i - 1, j) + H(i, j + 1) + H(i, j - 1) - 4 * h) / (dx * dx);
      let ao = 1 - Math.max(-0.18, Math.min(0.30, lap * 0.03));
      const dw = Math.min(x, W - x, z, L - z); ao *= 0.62 + 0.38 * Math.min(1, dw / 0.09);
      let hd = 1e9;
      for (let k = 0; k + 3 < hose.length; k += 2) {
        const ax = hose[k], az = hose[k + 1], ex = hose[k + 2] - ax, ez = hose[k + 3] - az;
        let t = ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez + 1e-9); t = t < 0 ? 0 : t > 1 ? 1 : t;
        const qx = ax + ex * t - x, qz = az + ez * t - z, d = qx * qx + qz * qz;
        if (d < hd) hd = d;
      }
      hd = Math.sqrt(hd);
      ao *= 0.5 + 0.5 * Math.min(1, Math.max(0, (hd - 0.008) / 0.022));
      const q = (j * TW + i) * 4;
      tarp[q] = Math.max(0, Math.min(255, Math.round(128 + h / 0.02 * 127)));
      tarp[q + 1] = Math.round((nx * 0.5 + 0.5) * 255);
      tarp[q + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      tarp[q + 3] = Math.round(Math.max(0, Math.min(1, ao * 0.8)) * 255);
    }
    if ((j & 31) === 31) yield { p: 0.24 + 0.16 * j / TH, label: 'BAKING SHADOWS' };
  }

  /* ---------------- 2. caustics: photon-splat through a periodic surface ---------------- */
  const CN = o.causN, CF = o.causF, PN = o.causP, REF = o.causRef;
  const caus = new Uint8Array(CN * CN * CF);   // layer-major: uploads straight into a TEXTURE_2D_ARRAY
  const ks = [[1, 2], [2, -1], [-2, -3], [3, 1], [1, -4], [4, 3], [-3, 2], [5, -2], [-1, 5]];
  const waves = ks.map(([kx, ky], i) => ({ kx, ky, a: 1 / Math.pow(Math.hypot(kx, ky), 1.6), m: 1 + (i % 3), ph: rand() * TAU }));
  const acc = new Float32Array(CN * CN);
  const add = (x, y, w) => { x = ((x % CN) + CN) % CN; y = ((y % CN) + CN) % CN; acc[y * CN + x] += w; };
  for (let f = 0; f < CF; f++) {
    acc.fill(0);
    const tp = f / CF * TAU;
    for (let j = 0; j < PN; j++) for (let i = 0; i < PN; i++) {
      const u = (i + 0.5) / PN, v = (j + 0.5) / PN;
      let sx = 0, sy = 0;
      for (let w = 0; w < waves.length; w++) {
        const q = waves[w];
        const c = Math.cos(TAU * (q.kx * u + q.ky * v) + q.m * tp + q.ph) * q.a;
        sx += c * q.kx; sy += c * q.ky;
      }
      const X = (u + sx * REF) * CN - 0.5, Y = (v + sy * REF) * CN - 0.5;
      const x0 = Math.floor(X), y0 = Math.floor(Y), fx = X - x0, fy = Y - y0;
      add(x0, y0, (1 - fx) * (1 - fy)); add(x0 + 1, y0, fx * (1 - fy)); add(x0, y0 + 1, (1 - fx) * fy); add(x0 + 1, y0 + 1, fx * fy);
    }
    const mean = PN * PN / (CN * CN), base = f * CN * CN;
    for (let k = 0; k < CN * CN; k++) {
      let c = (acc[k] / mean - o.causLo) / o.causHi; c = c < 0 ? 0 : c > 1 ? 1 : c;
      caus[base + k] = Math.round(Math.pow(c, 0.85) * 255);
    }
    yield { p: 0.40 + 0.58 * (f + 1) / CF, label: 'CAUSTICS ' + String(f + 1).padStart(2, '0') + '/' + CF };
  }
  return { tarp, caus, tw: TW, th: TH, causN: CN, causF: CF };
}

/* Launch generation in a Worker (Blob URL); fall back to sliced main-thread run. */
function startAssetGen(opts, onProgress) {
  return new Promise((resolve) => {
    let settled = false, fellBack = false;
    const finish = (v, how) => { if (settled) return; settled = true; v.how = how; resolve(v); };
    const fallback = () => {
      if (fellBack || settled) return; fellBack = true;
      const it = genAssets(opts);
      const step = () => {
        const t0 = performance.now();
        while (performance.now() - t0 < 12) {
          const r = it.next();
          if (r.done) { finish(r.value, 'main-thread'); return; }
          onProgress(r.value.p, r.value.label);
        }
        setTimeout(step, 0);
      };
      step();
    };
    try {
      const src = "'use strict';\nconst genAssets = " + genAssets.toString() + ";\n" +
        "onmessage = function (e) { const it = genAssets(e.data); let r;" +
        " while (!(r = it.next()).done) postMessage({ t: 'p', p: r.value.p, l: r.value.label });" +
        " const v = r.value; postMessage({ t: 'd', v: v }, [v.tarp.buffer, v.caus.buffer]); };";
      const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
      const w = new Worker(url);
      let heard = false;
      const watchdog = setTimeout(() => { if (!heard) { try { w.terminate(); } catch (e) { /* ignore */ } fallback(); } }, 5000);
      w.onmessage = (e) => {
        heard = true;
        if (e.data.t === 'p') onProgress(e.data.p, e.data.l);
        else { clearTimeout(watchdog); w.terminate(); URL.revokeObjectURL(url); finish(e.data.v, 'worker'); }
      };
      w.onerror = (e) => { if (e && e.preventDefault) e.preventDefault(); clearTimeout(watchdog); try { w.terminate(); } catch (er) { /* ignore */ } fallback(); };
      w.postMessage(opts);
    } catch (e) {
      fallback();
    }
  });
}
