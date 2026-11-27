// ===========================================================================
// Procedural low-poly meshes: saucer, cow (articulated), barn, fences, beam
// Object space: x right, y up, z forward. Units: metres.
// ===========================================================================
function MeshBuilder(stride = 7) {
  const v = [];
  let extra = 0;
  const api = {
    setExtra(e) { extra = e; },
    tri(a, b, c, m, inside) {
      let n = vnorm(vcross(vsub(b, a), vsub(c, a)));
      if (!Number.isFinite(n[0])) return;
      if (inside) {
        const cen = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];
        if (vdot(n, vsub(cen, inside)) < 0) n = vscl(n, -1);
      }
      for (const p of [a, b, c]) { v.push(p[0], p[1], p[2], n[0], n[1], n[2], m); if (stride > 7) v.push(extra); }
    },
    quad(a, b, c, d, m, inside) { api.tri(a, b, c, m, inside); api.tri(a, c, d, m, inside); },
    fan(center, ring, m, inside) { for (let k = 0; k < ring.length; k++) api.tri(center, ring[k], ring[(k + 1) % ring.length], m, inside); },
    loft(rings, matFn, insideFn) {
      for (let i = 0; i < rings.length - 1; i++) {
        const A = rings[i], B = rings[i + 1], n = A.length, ins = insideFn(i);
        for (let k = 0; k < n; k++) { const k2 = (k + 1) % n; api.quad(A[k], A[k2], B[k2], B[k], matFn(i, k), ins); }
      }
    },
    // axis-aligned box from min/max corners
    box(x0, y0, z0, x1, y1, z1, m) {
      const c = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
      const P = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
      for (const f of [[0, 1, 2, 3], [5, 4, 7, 6], [4, 0, 3, 7], [1, 5, 6, 2], [3, 2, 6, 7], [4, 5, 1, 0]]) api.quad(P[f[0]], P[f[1]], P[f[2]], P[f[3]], m, c);
    },
    // oriented box: centre, half extents along unit axes ax, ay, az
    obox(c, ax, ay, az, hx, hy, hz, m) {
      const P = [];
      for (const [sx, sy, sz] of [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]])
        P.push(vadd(c, vadd(vadd(vscl(ax, sx * hx), vscl(ay, sy * hy)), vscl(az, sz * hz))));
      for (const f of [[0, 1, 2, 3], [5, 4, 7, 6], [4, 0, 3, 7], [1, 5, 6, 2], [3, 2, 6, 7], [4, 5, 1, 0]]) api.quad(P[f[0]], P[f[1]], P[f[2]], P[f[3]], m, c);
    },
    data() { return new Float32Array(v); },
    count() { return v.length / stride; },
  };
  return api;
}

const SAUCER_R = 7.3;
// materials: 0 hull, 1 hull panel ring, 2 dome glass, 4 emitter core, 5 seat, 6 cabin, 7 dark band,
//            8 bright rim edge, 9 porthole, 10 emitter ring, 100+k rim lamp k
function buildSaucer() {
  const mb = MeshBuilder();
  const SEG = 20;
  const P = (r, y, a) => [Math.cos(a) * r, y, Math.sin(a) * r];
  const lathe = (prof, matFn, insideY) => {
    for (let i = 0; i < prof.length - 1; i++) for (let k = 0; k < SEG; k++) {
      const a0 = k / SEG * Math.PI * 2, a1 = (k + 1) / SEG * Math.PI * 2;
      const A = P(prof[i][0], prof[i][1], a0), B = P(prof[i][0], prof[i][1], a1), C = P(prof[i + 1][0], prof[i + 1][1], a1), D = P(prof[i + 1][0], prof[i + 1][1], a0);
      const ins = [0, insideY, 0];
      if (prof[i][0] < 1e-3) mb.tri(A, C, D, matFn(i, k), ins);
      else if (prof[i + 1][0] < 1e-3) mb.tri(A, B, C, matFn(i, k), ins);
      else mb.quad(A, B, C, D, matFn(i, k), ins);
    }
  };
  // upper hull: a lens that steepens towards the rim, with a darker panel ring near the dome
  lathe([[7.2, 0.0], [6.75, 0.3], [5.9, 0.78], [5.78, 0.83], [4.7, 1.18], [3.5, 1.42]], (i) => i === 2 ? 7 : (i === 4 ? 1 : 0), -0.6);
  // rim: bright knife edge, then a dark band carrying the lamps
  lathe([[7.2, 0.0], [7.32, -0.06]], () => 8, 0);
  lathe([[7.32, -0.06], [7.32, -0.3], [7.2, -0.36]], () => 7, 0);
  // lower hull down to the emitter housing
  lathe([[7.2, -0.36], [6.5, -0.72], [5.0, -1.06], [3.1, -1.26], [2.45, -1.32], [2.3, -1.44]], (i) => i === 0 ? 0 : (i <= 2 ? 1 : 7), 0.4);
  // glowing emitter ring + core disc
  lathe([[2.3, -1.44], [1.85, -1.5]], () => 10, 0);
  const ring = []; for (let k = 0; k < SEG; k++) ring.push(P(1.85, -1.5, k / SEG * Math.PI * 2));
  mb.fan([0, -1.56, 0], ring, 4, [0, 0, 0]);
  // collar under the dome
  lathe([[3.5, 1.42], [3.5, 1.56], [3.25, 1.6]], () => 7, 0.6);
  // glass dome (shaded as dithered teal glass so the cabin shows through)
  lathe([[3.25, 1.6], [3.1, 2.2], [2.62, 2.88], [1.8, 3.4], [0.75, 3.7], [0, 3.76]], () => 2, 1.9);
  // cabin: floor, three seats, central console with a glowing top
  const fl = []; for (let k = 0; k < SEG; k++) fl.push(P(3.2, 1.58, k / SEG * Math.PI * 2));
  mb.fan([0, 1.58, 0], fl, 6, [0, 0.8, 0]);
  for (const a of [Math.PI / 2, Math.PI / 2 + 2.2, Math.PI / 2 - 2.2]) {
    const d = [Math.cos(a), 0, Math.sin(a)], s = [-Math.sin(a), 0, Math.cos(a)];
    mb.obox(vadd([0, 1.9, 0], vscl(d, 1.45)), s, [0, 1, 0], d, 0.38, 0.14, 0.36, 5);
    mb.obox(vadd([0, 2.38, 0], vscl(d, 1.85)), s, [0, 1, 0], d, 0.38, 0.46, 0.09, 5);
  }
  mb.box(-0.34, 1.58, -0.34, 0.34, 2.3, 0.34, 6);
  mb.box(-0.22, 2.3, -0.22, 0.22, 2.4, 0.22, 4);
  // rim lamps (material 100 + index, chased in the shader)
  for (let k = 0; k < LAMPS; k++) {
    const a = (k + 0.5) / LAMPS * Math.PI * 2;
    const d = [Math.cos(a), 0, Math.sin(a)], s = [-Math.sin(a), 0, Math.cos(a)];
    mb.obox(vadd([0, -0.18, 0], vscl(d, 7.36)), s, [0, 1, 0], d, 0.22, 0.1, 0.08, 100 + k);
  }
  return mb.data();
}

// articulated cow: parts 0 body, 1 head, 2..5 legs, 6 tail (stride 8: + part id)
// materials: 0 hide, 1 pink, 2 hoof/dark, 3 horn
function buildCow() {
  const mb = MeshBuilder(8);
  mb.setExtra(0);
  const S = [[-1.08, 0.33, 1.32, 0.8], [-0.84, 0.44, 1.44, 0.66], [0.52, 0.44, 1.42, 0.68], [0.86, 0.34, 1.32, 0.86]];
  const ring = ([z, w, t, b]) => [[0, t, z], [w, t - 0.12, z], [w, b + 0.1, z], [0, b, z], [-w, b + 0.1, z], [-w, t - 0.12, z]];
  const R = S.map(ring);
  mb.loft(R, () => 0, i => [0, 1.05, (S[i][0] + S[i + 1][0]) / 2]);
  mb.fan([0, 1.06, -1.12], R[0], 0, [0, 1.05, -0.8]);
  mb.fan([0, 1.08, 0.9], R[3], 0, [0, 1.05, 0.6]);
  mb.box(-0.16, 0.54, -0.66, 0.16, 0.7, -0.34, 1);
  mb.setExtra(1);
  mb.box(-0.2, 1.0, 0.78, 0.2, 1.42, 1.36, 0);
  mb.box(-0.17, 0.98, 1.36, 0.17, 1.2, 1.54, 1);
  mb.box(-0.4, 1.3, 0.86, -0.2, 1.38, 0.98, 0);
  mb.box(0.2, 1.3, 0.86, 0.4, 1.38, 0.98, 0);
  mb.box(-0.15, 1.42, 0.92, -0.08, 1.56, 0.98, 3);
  mb.box(0.08, 1.42, 0.92, 0.15, 1.56, 0.98, 3);
  const legs = [[0.28, 0.62], [-0.28, 0.62], [0.28, -0.76], [-0.28, -0.76]];
  legs.forEach(([x, z], i) => {
    mb.setExtra(2 + i);
    mb.box(x - 0.09, 0.1, z - 0.09, x + 0.09, 0.74, z + 0.09, 0);
    mb.box(x - 0.1, 0.0, z - 0.1, x + 0.1, 0.1, z + 0.1, 2);
  });
  mb.setExtra(6);
  mb.box(-0.03, 0.86, -1.13, 0.03, 1.38, -1.07, 0);
  mb.box(-0.06, 0.7, -1.16, 0.06, 0.88, -1.08, 2);
  return mb.data();
}

// gambrel-roof barn, origin at the ground centre, door facing +z
function buildBarn(mb, pos, rot, sc) {
  const ca = Math.cos(rot), sa = Math.sin(rot);
  const T = p => [pos[0] + (p[0] * ca - p[2] * sa) * sc, pos[1] + p[1] * sc, pos[2] + (p[0] * sa + p[2] * ca) * sc];
  const Q = (a, b, c, d, m, ins) => mb.quad(T(a), T(b), T(c), T(d), m, T(ins));
  const W = 5, D = 7, Hh = 6;
  const ins = [0, 3, 0];
  Q([-W, -1, -D], [W, -1, -D], [W, Hh, -D], [-W, Hh, -D], 20, ins);
  Q([W, -1, D], [-W, -1, D], [-W, Hh, D], [W, Hh, D], 20, ins);
  Q([-W, -1, D], [-W, -1, -D], [-W, Hh, -D], [-W, Hh, D], 20, ins);
  Q([W, -1, -D], [W, -1, D], [W, Hh, D], [W, Hh, -D], 20, ins);
  const prof = [[-W - 0.4, Hh - 0.2], [-3.3, 8.2], [0, 9.7], [3.3, 8.2], [W + 0.4, Hh - 0.2]];
  for (let i = 0; i < 4; i++) Q([prof[i][0], prof[i][1], -D - 0.4], [prof[i + 1][0], prof[i + 1][1], -D - 0.4], [prof[i + 1][0], prof[i + 1][1], D + 0.4], [prof[i][0], prof[i][1], D + 0.4], 21, [0, 6, 0]);
  for (const z of [-D, D]) {
    const g = [[-W, Hh], [-3.3, 8.2], [0, 9.7], [3.3, 8.2], [W, Hh]];
    for (let i = 0; i < 4; i++) mb.tri(T([g[i][0], g[i][1], z]), T([g[i + 1][0], g[i + 1][1], z]), T([0, Hh, z]), 20, T([0, 7, 0]));
  }
  // white trim: door frame + X brace, hayloft window glowing warm
  const zf = D + 0.04, t = 0.18;
  const bar = (x0, y0, x1, y1) => {
    const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy), nx = -dy / l * t, ny = dx / l * t;
    Q([x0 - nx, y0 - ny, zf], [x1 - nx, y1 - ny, zf], [x1 + nx, y1 + ny, zf], [x0 + nx, y0 + ny, zf], 22, [0, 3, 0]);
  };
  bar(-2.2, 0, -2.2, 4.4); bar(2.2, 0, 2.2, 4.4); bar(-2.2, 4.4, 2.2, 4.4); bar(-2.2, 0.2, 2.2, 4.2); bar(-2.2, 4.2, 2.2, 0.2);
  Q([-0.8, 6.8, zf], [0.8, 6.8, zf], [0.8, 8.1, zf], [-0.8, 8.1, zf], 23, [0, 7, 0]);
  Q([W + 0.04, 2.2, 1.5], [W + 0.04, 2.2, 3.0], [W + 0.04, 3.3, 3.0], [W + 0.04, 3.3, 1.5], 23, [0, 3, 0]);
}
function buildFences(mb, segs) {
  for (let s = 0; s < segs.length; s += 4) {
    const x0 = segs[s], z0 = segs[s + 1], x1 = segs[s + 2], z1 = segs[s + 3];
    const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(len / 3));
    const ax = [(x1 - x0) / len, 0, (z1 - z0) / len], az = [-ax[2], 0, ax[0]];
    let prev = null;
    for (let i = 0; i <= n; i++) {
      const x = x0 + (x1 - x0) * i / n, z = z0 + (z1 - z0) * i / n, g = Math.max(0.2, hAt(x, z));
      mb.obox([x, g + 0.6, z], ax, [0, 1, 0], az, 0.08, 0.68, 0.08, 24);
      if (prev) for (const yy of [0.55, 1.05]) {
        const a = [prev[0], prev[1] + yy, prev[2]], b = [x, g + yy, z];
        const c = vlerp(a, b, 0.5), dir = vnorm(vsub(b, a)), side = vnorm(vcross(dir, [0, 1, 0])), up = vcross(side, dir);
        mb.obox(c, dir, up, side, vlen(vsub(b, a)) / 2, 0.05, 0.04, 24);
      }
      prev = [x, g, z];
    }
  }
}
// unit open cylinder for the beam: (cos a, t, sin a)
function buildBeamCyl() {
  const v = [], SEG = 20, RINGS = [0, 0.2, 0.45, 0.7, 1];
  for (let r = 0; r < RINGS.length - 1; r++) for (let k = 0; k < SEG; k++) {
    const a0 = k / SEG * Math.PI * 2, a1 = (k + 1) / SEG * Math.PI * 2, t0 = RINGS[r], t1 = RINGS[r + 1];
    const A = [Math.cos(a0), t0, Math.sin(a0)], B = [Math.cos(a1), t0, Math.sin(a1)], C = [Math.cos(a1), t1, Math.sin(a1)], D = [Math.cos(a0), t1, Math.sin(a0)];
    v.push(...A, ...B, ...C, ...A, ...C, ...D);
  }
  return new Float32Array(v);
}
const EYE = [0, 2.62, 0.25];
const RIM_PTS = [[7.3, -0.18, 0], [-3.65, -0.18, 6.32], [-3.65, -0.18, -6.32]];
