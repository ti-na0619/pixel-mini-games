
/* ================================ WORLD ================================
   Units: metres. Water surface y=0, pool centred on the origin, the player
   stands at +z (bottom of the screen).                                   */
const POOL = { W: 0.80, L: 1.56, D: 0.20, RW: 0.075, RH: 0.045 };
POOL.x0 = -POOL.W / 2; POOL.x1 = POOL.W / 2; POOL.z0 = -POOL.L / 2; POOL.z1 = POOL.L / 2;
const RIP_NX = 64, RIP_NZ = 125;
const POI_R = 0.082, HOVER_Y = 0.034, LURK_Y = -0.036, DEEP_Y = -0.062, LIFT_Y = 0.12;
const HAND = [0.22, 0.30, 1.02];
const NETS = 3;
const LEAVE_T = 0.4;   // a torn poi being pulled away

// bulb 0 hangs behind/above the player (key light); 1 & 2 dangle over the far end of the pool
const BULBS = [
  { p0: [0.10, 2.45, 1.05], c0: [3.10, 2.35, 1.50], vis: false, sw: 0.0 },
  { p0: [-0.37, 0.45, -0.42], c0: [0.80, 0.55, 0.30], vis: true, sw: 1.3 },
  { p0: [0.38, 0.47, -0.50], c0: [0.80, 0.55, 0.30], vis: true, sw: 2.1 },
];
const CAM_POS = [0, 2.2, 0.75], CAM_TGT = [0, -0.10, -0.02];
for (const b of BULBS) { b.p = b.p0.slice(); b.c = b.c0.slice(); }
/* AR close-up rig: the camera hovers ~0.5 m over the water looking down at 62°, framed so the
   poi always sits at the same screen spot (lower right, handle running off the corner) and the
   world slides underneath it — like looking through a phone held over the pool.             */
const AR = { el: 62 * Math.PI / 180, D: 0.60, w: 0.40, ax: 0.62, ay: 0.68, yaw: Math.atan2(0.55, 0.85), zin: 0.5, zout: 0.5 };

/* air hose: Catmull-Rom through control points (from the pump, over the rim, across the floor) */
const HOSE_R = 0.0085;
const HOSE_CTRL = [
  [-0.60, 0.13, 0.70], [-0.48, 0.075, 0.64], [-0.408, 0.040, 0.615], [-0.392, -0.05, 0.60], [-0.386, -0.160, 0.585],
  [-0.33, -0.186, 0.52], [-0.20, -0.186, 0.49], [-0.06, -0.186, 0.40], [-0.13, -0.186, 0.24], [-0.02, -0.186, 0.10], [0.11, -0.186, 0.02],
];
function catmull(pts, per) {
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    for (let s = 0; s < per; s++) {
      const t = s / per, t2 = t * t, t3 = t2 * t;
      out.push([0, 1, 2].map((k) => 0.5 * ((2 * p1[k]) + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3)));
    }
  }
  out.push(pts[pts.length - 1].slice());
  return out;
}
const HOSE_PTS = catmull(HOSE_CTRL, 7);
const HOSE_OUT = HOSE_PTS[HOSE_PTS.length - 1];
const HOSE_FLOOR = [];   // floor-coordinate polyline for the baked contact shadow
for (const p of HOSE_PTS) if (p[1] < -0.15) HOSE_FLOOR.push(p[0] - POOL.x0, p[2] - POOL.z0);

/* ---------------------------- species ---------------------------- */
const SPECIES = [
  { id: 0, key: 'kingyo', name: 'KINGYO', zh: '小金魚', desc: 'RED GOLDFISH', len: 0.076, cruise: 0.065, max: 0.22, turn: 5.2, skit: 1.0, agility: 1.0, weight: 1.0, pts: 100 },
  { id: 1, key: 'ryukin', name: 'RYUKIN', zh: '琉金', desc: 'RED & WHITE FANTAIL', len: 0.088, cruise: 0.045, max: 0.15, turn: 3.6, skit: 0.85, agility: 0.7, weight: 1.6, pts: 200 },
  { id: 2, key: 'demekin', name: 'DEMEKIN', zh: '黑龍睛', desc: 'BLACK MOOR', len: 0.082, cruise: 0.040, max: 0.13, turn: 3.2, skit: 0.7, agility: 0.6, weight: 1.4, pts: 300 },
  { id: 3, key: 'koi', name: 'GOLD KOI', zh: '黃金錦鯉', desc: 'RARE GOLDEN CARP', len: 0.150, cruise: 0.050, max: 0.17, turn: 2.3, skit: 1.25, agility: 0.8, weight: 5.2, pts: 500, rare: true },
];

/* ------------------------- ripple simulation ------------------------- */
class Ripples {
  constructor(nx, nz) {
    this.nx = nx; this.nz = nz; this.h = new Float32Array(nx * nz); this.v = new Float32Array(nx * nz);
    this.cw = POOL.W / nx; this.cl = POOL.L / nz; this.acc = 0; this.dirty = true;
  }
  step() {
    const { nx, nz, h, v } = this;
    for (let j = 0; j < nz; j++) {
      const r0 = j * nx, ru = (j > 0 ? j - 1 : j) * nx, rd = (j < nz - 1 ? j + 1 : j) * nx;
      for (let i = 0; i < nx; i++) {
        const k = r0 + i;
        const avg = (h[i > 0 ? k - 1 : k] + h[i < nx - 1 ? k + 1 : k] + h[ru + i] + h[rd + i]) * 0.25;
        v[k] = (v[k] + (avg - h[k]) * 1.2) * 0.984;
      }
    }
    for (let k = 0, n = nx * nz; k < n; k++) h[k] = (h[k] + v[k]) * 0.9994;
    this.dirty = true;
  }
  update(dt) {
    this.acc += dt;
    let n = 0;
    while (this.acc >= 1 / 60 && n < 3) { this.step(); this.acc -= 1 / 60; n++; }
    if (n === 3) this.acc = 0;
  }
  disturb(x, z, rad, amt) {
    const { nx, nz, h } = this;
    const fi = (x - POOL.x0) / this.cw - 0.5, fj = (z - POOL.z0) / this.cl - 0.5;
    const ri = rad / this.cw, rj = rad / this.cl;
    const i0 = Math.max(0, Math.floor(fi - ri)), i1 = Math.min(nx - 1, Math.ceil(fi + ri));
    const j0 = Math.max(0, Math.floor(fj - rj)), j1 = Math.min(nz - 1, Math.ceil(fj + rj));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const d = Math.hypot((i - fi) / ri, (j - fj) / rj);
      if (d < 1) h[j * nx + i] += amt * 0.5 * (1 + Math.cos(Math.PI * d));
    }
  }
  ring(x, z, rad, amt) { // a crown: depress the ring, raise the centre
    for (let a = 0; a < 10; a++) this.disturb(x + Math.cos(a / 10 * TAU) * rad, z + Math.sin(a / 10 * TAU) * rad, rad * 0.45, amt);
  }
  sample(x, z) {
    const fi = clamp((x - POOL.x0) / this.cw - 0.5, 0, this.nx - 1.001), fj = clamp((z - POOL.z0) / this.cl - 0.5, 0, this.nz - 1.001);
    const i = fi | 0, j = fj | 0, a = fi - i, b = fj - j, k = j * this.nx + i, h = this.h;
    return (h[k] * (1 - a) + h[k + 1] * a) * (1 - b) + (h[k + this.nx] * (1 - a) + h[k + this.nx + 1] * a) * b;
  }
  energy(x, z) {
    const i = clamp(Math.round((x - POOL.x0) / this.cw - 0.5), 1, this.nx - 2), j = clamp(Math.round((z - POOL.z0) / this.cl - 0.5), 1, this.nz - 2);
    const v = this.v, k = j * this.nx + i;
    return (Math.abs(v[k]) * 2 + Math.abs(v[k - 1]) + Math.abs(v[k + 1]) + Math.abs(v[k - this.nx]) + Math.abs(v[k + this.nx])) / 6;
  }
}

/* ------------------------------- fish ------------------------------- */
let FISH_UID = 1;
class Fish {
  constructor(sp, x, z) {
    this.uid = FISH_UID++; this.sp = sp; this.s = SPECIES[sp];
    this.len = this.s.len * rnd(0.9, 1.12);
    this.x = x; this.z = z; this.y = -0.025 - Math.pow(Math.random(), 1.5) * 0.12;
    this.yaw = rnd(0, TAU); this.wander = this.yaw; this.speed = this.s.cruise; this.vy = 0;
    this.tDepth = this.y; this.depthT = rnd(1, 6); this.phase = rnd(0, TAU); this.seed = Math.random();
    this.fear = 0; this.fx = 0; this.fz = 0; this.bend = 0; this.pitch = 0; this.roll = 0;
    this.state = 'swim'; this.flop = 0; this.inShadow = false; this.idle = 0; this.idleT = rnd(3, 10);
    this.lx = 0; this.lz = 0; this.vx = 0; this.vz = 0; this.rippleT = 0; this.curious = 0;
  }
}

/* ------------------------------- poi -------------------------------- */
// paper geometry shared by the simulation (flake spawning) and the renderer
const PAPER = (() => {
  const rings = [0, 0.25, 0.50, 0.74, 0.97], S = 16, vtx = [];
  let seed = 7;
  const r1 = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let k = 0; k < rings.length; k++) {
    const row = [];
    for (let s = 0; s < (k ? S : 1); s++) {
      const jitA = k > 0 && k < rings.length - 1 ? (r1() - 0.5) * 0.16 : 0;
      const jitR = k > 0 && k < rings.length - 1 ? (r1() - 0.5) * 0.06 : 0;
      const a = (s + (k % 2) * 0.5) / S * TAU + jitA, r = rings[k] + jitR;
      row.push([Math.cos(a) * r, Math.sin(a) * r, r]);
    }
    vtx.push(row);
  }
  const tris = [];
  const addTri = (a, b, c) => {
    const cx = (a[0] + b[0] + c[0]) / 3, cz = (a[1] + b[1] + c[1]) / 3, rc = Math.hypot(cx, cz);
    const thr = 0.04 + 0.86 * Math.pow(rc / 0.97, 1.5) + r1() * 0.2;
    tris.push({ a, b, c, cx, cz, rc, thr });
  };
  for (let s = 0; s < S; s++) addTri(vtx[0][0], vtx[1][s], vtx[1][(s + 1) % S]);
  for (let k = 1; k < rings.length - 1; k++) {
    for (let s = 0; s < S; s++) {
      const a = vtx[k][s], b = vtx[k][(s + 1) % S];
      const odd = k % 2 === 1;
      const c = vtx[k + 1][odd ? (s + 1) % S : s], d = vtx[k + 1][odd ? s : (s + S - 1) % S];
      addTri(a, d, c); addTri(a, c, b);
    }
  }
  const sorted = tris.map((t, i) => i).sort((i, j) => tris[i].thr - tris[j].thr);
  return { tris, sorted };
})();

class Poi {
  constructor(idx, hx, hz) {
    this.idx = idx; this.tint = idx % 2 ? [0.98, 0.44, 0.68] : [0.42, 0.84, 0.36];
    this.D = 1; this.wet = 0; this.tear = 0; this.torn = 0; this.broken = false;
    this.x = HAND[0]; this.y = 0.32; this.z = HAND[2]; this.homeX = hx; this.homeZ = hz;
    this.vx = 0; this.vz = 0; this.speed = 0; this.pitch = 0; this.roll = 0; this.yaw = 0;
    this.state = 'enter'; this.t = 0; this.under = 0; this.caught = []; this.strain = 0; this.steady = 0;
    this.entered = false; this.exited = false; this.via = 'motion'; this.liftMag = 6; this.sag = 0; this.lastLoad = 0; this.lastCap = 1;
    this.wakeT = 0; this.flakes = 0;
  }
  get inWater() { return this.state === 'under' || (this.state === 'dipping' && this.entered) || (this.state === 'lift' && !this.exited); }
}

/* ----------------------------- particles ----------------------------- */
class Particles {
  constructor() { this.a = []; }
  add(p) { if (this.a.length < 700) this.a.push(p); }
  drop(x, y, z, vx, vy, vz, s = 0.0035) { this.add({ k: 0, x, y, z, vx, vy, vz, s, t: 0, life: 3 }); }
  flake(x, y, z, vx, vy, vz) { this.add({ k: 2, x, y, z, vx, vy, vz, s: rnd(0.004, 0.008), t: 0, life: rnd(3, 5.5), fl: false, sink: 0 }); }
  ring(x, z, s, life) { this.add({ k: 4, x, y: 0, z, s, s0: s, t: 0, life }); }
  update(dt, G) {
    const a = this.a;
    for (let i = a.length - 1; i >= 0; i--) {
      const p = a[i]; p.t += dt;
      const inPool = p.x > POOL.x0 && p.x < POOL.x1 && p.z > POOL.z0 && p.z < POOL.z1;
      if (p.k === 0) {
        p.vy -= 9.8 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        const floor = inPool ? G.ripples.sample(p.x, p.z) : POOL.RH;
        if (p.vy < 0 && p.y <= floor) {
          if (inPool) { G.ripples.disturb(p.x, p.z, 0.011, -0.0011 * (p.s / 0.0035)); if (Math.random() < 0.18) this.ring(p.x, p.z, 0.006, 0.22); }
          a.splice(i, 1); continue;
        }
      } else if (p.k === 2) {
        if (!p.fl) {
          p.vy -= 2.6 * dt; p.vx *= 1 - 2.5 * dt; p.vz *= 1 - 2.5 * dt; p.vy = Math.max(p.vy, -0.35);
          p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
          const wh = inPool ? G.ripples.sample(p.x, p.z) : POOL.RH;
          if (p.y <= wh) { p.fl = true; if (inPool) G.ripples.disturb(p.x, p.z, 0.01, -0.0005); }
        } else {
          if (p.t > p.life * 0.55) p.sink += dt * 0.025;
          p.x += Math.sin(G.t * 0.7 + p.s * 900) * 0.004 * dt;
          p.y = (inPool ? G.ripples.sample(p.x, p.z) : POOL.RH) - p.sink;
        }
      }
      if (p.t > p.life) a.splice(i, 1);
    }
  }
}

class Bubbles {
  constructor() { this.b = []; this.foam = []; this.timer = 0.4; }
  update(dt, G) {
    this.timer -= dt;
    if (this.timer <= 0) {
      const big = Math.random() < 0.13;
      const n = big ? rndi(5, 9) : rndi(1, 3);
      for (let i = 0; i < n && this.b.length < 160; i++) {
        this.b.push({ x: HOSE_OUT[0] + 0.012 + rnd(-0.005, 0.005), y: HOSE_OUT[1] + rnd(0, 0.01), z: HOSE_OUT[2] + rnd(-0.005, 0.005),
          vy: rnd(0.06, 0.14), r: rnd(0.0022, 0.0052) * (big ? 1.25 : 1), ph: rnd(0, TAU), w: rnd(4, 9) });
      }
      this.timer = big ? rnd(0.45, 0.85) : rnd(0.05, 0.2);
      if (big) Sfx.gurgle(rndi(3, 6)); else if (Math.random() < 0.25) Sfx.bubble();
    }
    for (let i = this.b.length - 1; i >= 0; i--) {
      const q = this.b[i];
      q.vy = Math.min(q.vy + dt * 0.6, 0.20 + q.r * 22);
      q.y += q.vy * dt;
      q.x += (Math.sin(G.t * q.w + q.ph) * 0.03 + 0.012) * dt;
      q.z += Math.cos(G.t * q.w * 0.8 + q.ph) * 0.03 * dt;
      if (q.y >= G.ripples.sample(q.x, q.z) - 0.002) {
        G.ripples.disturb(q.x, q.z, 0.013, 0.0008 + q.r * 0.12);
        if (Math.random() < 0.75 && this.foam.length < 90) this.foam.push({ x: q.x, z: q.z, r: q.r * rnd(0.9, 1.35), life: rnd(0.4, 2.8), t: 0, vx: rnd(-0.025, 0.035), vz: rnd(-0.03, 0.03) });
        this.b.splice(i, 1);
      }
    }
    for (let i = this.foam.length - 1; i >= 0; i--) {
      const f = this.foam[i]; f.t += dt;
      f.x = clamp(f.x + f.vx * dt, POOL.x0 + 0.01, POOL.x1 - 0.01); f.z = clamp(f.z + f.vz * dt, POOL.z0 + 0.01, POOL.z1 - 0.01);
      f.vx *= 1 - 0.8 * dt; f.vz *= 1 - 0.8 * dt;
      if (f.t > f.life) { G.parts.ring(f.x, f.z, f.r * 1.6, 0.12); if (Math.random() < 0.3) G.ripples.disturb(f.x, f.z, 0.008, 0.0004); this.foam.splice(i, 1); }
    }
  }
}

/* ============================== GAME STATE ============================== */
const TITLES = [
  { min: 0, en: 'PAPER DONOR', zh: '紙網贊助者' },
  { min: 1, en: 'NIGHT MARKET ROOKIE', zh: '夜市新手' },
  { min: 3, en: 'GOLDFISH BUDDY', zh: '金魚好朋友' },
  { min: 6, en: 'SCOOP ARTISAN', zh: '撈魚職人' },
  { min: 10, en: 'KINGYO MASTER', zh: '金魚名人' },
];

const G = {
  state: 'loading', stateT: 0, mode: 'none', t: 0, rt: 0, timeScale: 1, slowT: 0, zoom: 0, shake: 0, fade: 1,
  W: 160, H: 340, fish: [], poi: null, netsUsed: 0, score: 0, caught: [0, 0, 0, 0], total: 0, bestCombo: 0, best: 0,
  ripples: null, parts: null, bubbles: null, toasts: [], floaters: [], flyers: [], bowlFish: [], bowlDrops: [],
  par: [0, 0], vp: null, ivp: null, camPos: [0, 1, 1], fov: 0.9, focal: 300, restockT: 8, permission: '',
  calibT: 0, beeps: 0, resultT: 0, calib: { phase: 'wait', t: 0 }, touchChosen: false, stats: { scoops: 0, empty: 0 }, lastHint: '', motionSwitchT: 0, newBest: false,
  sprites: null, view: 'ar', cu: 0, camX: [0, 0.3], closeFov: 1.2, freezeT: 0, flash: null, catchList: [], tingT: -9,

  init() {
    this.ripples = new Ripples(RIP_NX, RIP_NZ);
    this.parts = new Particles();
    this.bubbles = new Bubbles();
    this.fish = [];
    this.populate();
    try { this.best = +(localStorage.getItem('nmgs_best') || 0) || 0; } catch (e) { this.best = 0; }
    try { this.view = localStorage.getItem('nmgs_view') === 'classic' ? 'classic' : 'ar'; } catch (e) { this.view = 'ar'; }
    this.updateCamera(0.016);
  },
  toggleView() {
    this.view = this.view === 'ar' ? 'classic' : 'ar';
    try { localStorage.setItem('nmgs_view', this.view); } catch (e) { /* private mode */ }
  },
  populate() {
    const mix = [[0, 28], [1, 6], [2, 4], [3, 2]];
    for (const [sp, n] of mix) for (let i = 0; i < n; i++) this.addFish(sp);
    for (let i = 0; i < 240; i++) for (const f of this.fish) this.updateFish(f, 1 / 30); // settle into a natural spread
  },
  addFish(sp, x, z) {
    const m = 0.06;
    const f = new Fish(sp, x ?? rnd(POOL.x0 + m, POOL.x1 - m), z ?? rnd(POOL.z0 + m, POOL.z1 - m));
    this.fish.push(f); return f;
  },
  setState(s) { this.state = s; this.stateT = 0; },
  toast(text, color = K.CREAM, dur = 1.6) { this.toasts.push({ text, color, t: 0, dur }); if (this.toasts.length > 3) this.toasts.shift(); },
  floater(text, x, y, color, big = false, delay = 0) { this.floaters.push({ text, x, y, color, big, t: -delay, dur: 1.3 }); },
  // "stop the important moment" (Sakurai #003): a short freeze plus a flash, and a buzz on phones that support it
  impact(freeze, col, strength, buzz) {
    this.freezeT = Math.max(this.freezeT, freeze);
    this.flash = { t: 0, col, s: strength };
    try { if (buzz && navigator.vibrate) navigator.vibrate(buzz); } catch (e) { /* iOS has no vibration API */ }
  },
  startle(x, z, r, amt) {
    for (const f of this.fish) {
      if (f.state !== 'swim') continue;
      const dx = f.x - x, dz = f.z - z, d = Math.hypot(dx, dz);
      if (d < r) { const k = (1 - d / r) * amt * f.s.skit; f.fear = Math.min(1.5, f.fear + k); f.fx = dx / (d + 1e-3); f.fz = dz / (d + 1e-3); }
    }
  },

  /* ---------------- per-frame ---------------- */
  update(dtReal) {
    this.rt += dtReal; this.stateT += dtReal;
    Keys.update(dtReal);
    // hit-stop freezes the world for a few frames (camera, UI and flash keep going); then the bullet-time envelope
    if (this.freezeT > 0) this.freezeT = Math.max(0, this.freezeT - dtReal);
    else if (this.slowT > 0) this.slowT = Math.max(0, this.slowT - dtReal);
    const sl = this.slowT > 0 ? sstep(0, 0.5, this.slowT) : 0;
    this.timeScale = this.freezeT > 0 ? 0 : 1 - 0.7 * sl;
    if (this.flash && (this.flash.t += dtReal) > 0.22) this.flash = null;
    const dt = dtReal * this.timeScale;
    this.t += dt;
    this.updateBulbs();
    this.ripples.update(dt);
    for (const f of this.fish) this.updateFish(f, dt);
    if (this.poi) this.updatePoi(this.poi, dt);
    this.updateCatchable();
    this.parts.update(dt, this);
    this.bubbles.update(dt, this);
    this.updateFlow(dtReal);
    this.updateCamera(dtReal);
    if (this.poi && this.view === 'ar') this.placeFlyingPoi(this.poi);
    this.updatePointerWorld();
    this.updateUIData(dtReal);
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dtReal);
    Sfx.tick(dtReal);
  },
  /* which fish would come up if the player lifted right now (same test as beginScoop) - the HUD marks them (#030) */
  updateCatchable() {
    const P = this.poi, L = this.catchList, before = L.length;
    L.length = 0;
    if (!P || this.state !== 'play' || P.state !== 'under') return;
    for (const f of this.fish) {
      if (f.state !== 'swim' || f.y >= 0 || f.y <= P.y - 0.015) continue;
      if (Math.hypot(f.x - P.x, f.z - P.z) < POI_R * 0.92) L.push(f);
    }
    if (L.length > before && this.rt - this.tingT > 0.3) { this.tingT = this.rt; Sfx.ting(); }
  },
  updateBulbs() {
    const t = this.rt;
    for (const b of BULBS) {
      b.p[0] = b.p0[0] + (b.vis ? Math.sin(t * 0.9 + b.sw) * 0.010 : 0);
      b.p[2] = b.p0[2] + (b.vis ? Math.sin(t * 0.7 + b.sw * 2) * 0.008 : 0);
      const fl = 1 + 0.035 * Math.sin(t * 13 + b.sw * 5) * Math.sin(t * 3.1 + b.sw) + (Math.random() < 0.004 ? -0.12 : 0);
      for (let k = 0; k < 3; k++) b.c[k] = b.c0[k] * fl;
    }
  },

  /* ---------------- state flow ---------------- */
  updateFlow(dt) {
    if (this.state !== 'loading') this.fade = damp(this.fade, 0, 2.5, dt);   // fade-in completes whatever state we are in
    if (this.state === 'calib') this.updateCalib(dt);
    if (this.state === 'play') {
      // auto-switch input source if real sensor data shows up (or disappears)
      if (this.mode === 'pointer' && Sensors.live() && Sensors.oriCount > 20 && !this.touchChosen) {
        this.mode = 'motion'; Sensors.calibrate(); this.toast(say('GYRO ON! TILT TO MOVE', '陀螺儀開啟！傾斜來移動'), K.LGREEN);
      } else if (this.mode === 'motion' && !Sensors.live()) {
        this.motionSwitchT += dt;
        if (this.motionSwitchT > 2) { this.mode = 'pointer'; this.toast(Env.touch ? say('GYRO LOST · TOUCH MODE', '陀螺儀斷線，改用觸控') : say('NO SENSOR · MOUSE MODE', '沒有感應器，改用滑鼠'), K.AMBER); }
      } else this.motionSwitchT = 0;
      this.restockT -= dt;
      const swimming = this.fish.filter((f) => f.state === 'swim').length;
      if (swimming < 30 && this.restockT <= 0) this.restock();
    }
    if (this.state === 'over' && this.stateT > 0.6) { this.setState('results'); Sfx.fanfare(); }
  },
  restock() {
    this.restockT = 7;
    const side = Math.random() < 0.5 ? -1 : 1;
    const z = rnd(POOL.z0 + 0.2, POOL.z1 - 0.3);
    const n = rndi(3, 5);
    for (let i = 0; i < n; i++) {
      const sp = Math.random() < 0.05 ? 3 : Math.random() < 0.18 ? 1 : Math.random() < 0.12 ? 2 : 0;
      const f = this.addFish(sp, side * (POOL.W / 2 - 0.05), z + rnd(-0.06, 0.06));
      f.y = -0.02; f.fear = 0.9; f.fx = -side; f.fz = rnd(-0.5, 0.5); f.yaw = side > 0 ? Math.PI : 0;
    }
    this.ripples.ring(side * (POOL.W / 2 - 0.05), z, 0.035, -0.004);
    for (let i = 0; i < 14; i++) this.parts.drop(side * (POOL.W / 2 - 0.05) + rnd(-0.02, 0.02), 0.01, z + rnd(-0.03, 0.03), rnd(-0.2, 0.2) - side * 0.2, rnd(0.4, 1.0), rnd(-0.2, 0.2));
    Sfx.splash(0.6);
    this.toast(say('+ FRESH FISH!', '補充新魚！'), K.CYAN, 1.2);
  },
  startGame() {
    // called from the START tap (user gesture): audio + permission must be requested synchronously here
    if (this.state !== 'title' && this.state !== 'results') return;
    Sfx.init(); Sfx.setMuted(false); Sfx.click();
    const fromResults = this.state === 'results';
    this.askMotion();
    if (fromResults) this.resetRound();
    this.calib = { phase: Sensors.live() ? 'count' : (Env.policyBlocked && Env.touch ? 'blocked' : 'wait'), t: 0, quick: fromResults && Sensors.calibrated };
    this.calibT = 0; this.beeps = 0; this.touchChosen = false;
    this.setState('calib');
  },
  askMotion() {
    // iOS shows its "Allow motion & orientation" popup here; Android/desktop resolve at once
    this.permission = Env.needsPermission ? 'pending' : 'not-required';
    requestMotionPermission().then((p) => { this.permission = p; if (p === 'granted') Sensors.reattach(); });
    Sensors.attach();
  },
  updateCalib(dt) {
    const c = this.calib; c.t += dt;
    const live = Sensors.live() && Sensors.oriCount > 3;
    if (c.phase === 'wait') {
      if (live) { c.phase = 'count'; c.t = 0; this.calibT = 0; this.beeps = 0; return; }
      // give people time to answer the iOS popup; elsewhere data arrives within a few frames
      const limit = Env.policyBlocked ? 0.4 : this.permission === 'pending' ? 15 : 2.6;
      if (this.permission === 'denied' || c.t > limit) {
        if (Env.touch) { c.phase = 'blocked'; c.t = 0; Sfx.miss(); }
        else this.useTouchMode();
      }
    } else if (c.phase === 'count') {
      this.calibT += dt;
      if (c.quick) { if (this.calibT > 0.6) this.finishCalibration(); return; }   // replay: just re-level, no 3-2-1 (#116)
      const beepAt = [0.45, 0.95, 1.45];
      if (this.beeps < 3 && this.calibT > beepAt[this.beeps]) { this.beeps++; Sfx.beep(false); }
      if (this.calibT > 1.95) this.finishCalibration();
    } else if (c.phase === 'blocked' && live) { c.phase = 'count'; c.t = 0; this.calibT = 0; this.beeps = 0; }
  },
  retryMotion() {
    this.askMotion();
    this.calib = { phase: 'wait', t: 0 };
    Sfx.click();
  },
  finishCalibration() {
    if (!Sensors.live()) { this.calib = { phase: Env.touch ? 'blocked' : 'wait', t: 0 }; if (!Env.touch) this.useTouchMode(); return; }
    this.mode = 'motion'; Sensors.calibrate(); Sfx.beep(true);
    this.toast(say('LEVEL SET! GO!', '水平設定好了！開始！'), K.LGREEN, 1.3);
    this.startRound();
  },
  useTouchMode() {
    this.mode = 'pointer'; this.touchChosen = Env.touch; Sfx.beep(true);
    this.toast(Env.touch ? say('TOUCH MODE: DRAG TO AIM', '觸控模式：拖曳瞄準') : say('DESKTOP · SIM MOTION MODE', '電腦：模擬體感模式'), K.AMBER, 2.2);
    this.startRound();
  },
  resetRound() {
    this.score = 0; this.caught = [0, 0, 0, 0]; this.total = 0; this.bestCombo = 0; this.netsUsed = 0; this.newBest = false;
    this.bowlFish = []; this.flyers = []; this.floaters = []; this.stats = { scoops: 0, empty: 0 };
    const swimming = this.fish.filter((f) => f.state === 'swim');
    if (swimming.length < 34) for (let i = swimming.length; i < 38; i++) this.addFish(Math.random() < 0.05 ? 3 : Math.random() < 0.2 ? 1 : Math.random() < 0.15 ? 2 : 0);
  },
  startRound() {
    this.poi = new Poi(0, 0.0, 0.42); this.lastSpot = null;
    if (this.view === 'ar') this.poiState(this.poi, 'aim');
    this.setState('play');
    Sfx.swoosh();
  },
  /* AR view: a tap on the overview picks where to scoop; the camera then swoops down to it */
  pickAim(sx, sy) {
    const P = this.poi;
    if (this.state !== 'play' || !P || P.state !== 'aim' || P.t < 0.12) return false;
    const p = this.rayPlane(sx, sy, 0);
    if (!p || p[0] < POOL.x0 - 0.12 || p[0] > POOL.x1 + 0.12 || p[2] < POOL.z0 - 0.12 || p[2] > POOL.z1 + 0.25) return false;
    const m = POI_R * 0.95;
    P.aim = [clamp(p[0], POOL.x0 + m, POOL.x1 - m), clamp(p[2], POOL.z0 + m, POOL.z1 - m)];
    this.poiState(P, 'zoomIn');
    for (let i = 0; i < 3; i++) this.parts.add({ k: 4, x: P.aim[0], y: 0, z: P.aim[1], s: 0.02 + i * 0.012, s0: 0.02 + i * 0.012, grow: 1.6, t: -i * 0.07, life: 0.45 });
    Sfx.swoosh();
    return true;
  },
  /* AR overview: back into the spot the player was last working (the big ZOOM IN button) */
  zoomBackIn() {
    const P = this.poi;
    if (this.view !== 'ar' || this.state !== 'play' || !P || P.state !== 'aim' || P.t < 0.12 || !this.lastSpot) return false;
    const m = POI_R * 0.95;
    P.aim = [clamp(this.lastSpot[0], POOL.x0 + m, POOL.x1 - m), clamp(this.lastSpot[1], POOL.z0 + m, POOL.z1 - m)];
    this.poiState(P, 'zoomIn'); Sfx.swoosh();
    return true;
  },
  zoomOut() {
    const P = this.poi;
    if (this.view !== 'ar' || this.state !== 'play' || !P || P.state !== 'hover') return false;
    this.poiState(P, 'zoomOut'); Sfx.swoosh();
    return true;
  },
  recenter() {
    if (this.mode === 'motion') { Sensors.calibrate(); this.toast(say('RE-CENTERED', '已校正水平'), K.LGREEN, 1.0); Sfx.beep(true); }
    else { this.toast(Env.touch ? say('TOUCH MODE: NO GYRO', '觸控模式：沒有陀螺儀') : say('SIM MODE: NO GYRO', '模擬模式：沒有陀螺儀'), K.AMBER, 1.0); Sfx.click(); }
  },
  nextPoi() {
    this.netsUsed++;
    if (this.netsUsed >= NETS) { this.poi = null; this.endGame(); return; }
    const P = this.poi;
    this.poi = new Poi(this.netsUsed, clamp(P ? P.homeX : 0, -0.25, 0.25), clamp(P ? P.homeZ : 0.4, -0.4, 0.5));
    if (this.view === 'ar') this.poiState(this.poi, 'aim');
    this.toast(say('NEW POI! ' + (NETS - this.netsUsed) + ' LEFT', '換新紙網！還剩 ' + (NETS - this.netsUsed) + ' 支'), K.CREAM, 1.5);
    Sfx.swoosh();
  },
  endGame() {
    this.setState('over');
    this.title = TITLES.filter((t) => this.total >= t.min).pop();
    if (this.caught[3] > 0) this.title = { en: 'LEGENDARY KOI HUNTER', zh: '傳說錦鯉獵人' };
    if (this.score > this.best) { this.best = this.score; this.newBest = this.score > 0; try { localStorage.setItem('nmgs_best', String(this.best)); } catch (e) { /* private mode */ } }
    Sfx.gameOver();
  },

  /* ---------------- fish AI (boids + fear) ---------------- */
  updateFish(f, dt) {
    const s = f.s;
    if (f.state === 'caught') { this.updateCaughtFish(f, dt); return; }
    if (f.state === 'fall') {
      f.vy -= 9.8 * dt; f.x += f.vx * dt; f.y += f.vy * dt; f.z += f.vz * dt; f.phase += dt * 30; f.roll += dt * 9;
      f.x = clamp(f.x, POOL.x0 + 0.03, POOL.x1 - 0.03); f.z = clamp(f.z, POOL.z0 + 0.03, POOL.z1 - 0.03);
      if (f.vy < 0 && f.y < this.ripples.sample(f.x, f.z)) {
        f.state = 'swim'; f.fear = 1.3; f.vy = -0.05; f.roll = 0; f.flop = 0; f.speed = s.max; f.pitch = -0.3;
        this.ripples.disturb(f.x, f.z, 0.025, -0.0035);
        for (let i = 0; i < 6; i++) this.parts.drop(f.x, 0.005, f.z, rnd(-0.25, 0.25), rnd(0.3, 0.8), rnd(-0.25, 0.25));
        Sfx.plop();
      }
      return;
    }
    // --- steering ---
    f.wander += (Math.random() - 0.5) * 2.6 * dt + Math.sin(this.t * 0.31 + f.seed * 40) * 0.25 * dt;
    let tx = Math.cos(f.wander), tz = Math.sin(f.wander);
    let sx = 0, sz = 0, ax = 0, az = 0, cx = 0, cz = 0, n = 0;
    for (const o of this.fish) {
      if (o === f || o.state !== 'swim') continue;
      const ex = o.x - f.x, ez = o.z - f.z, d2 = ex * ex + ez * ez;
      if (d2 > 0.0144) continue;
      const d = Math.sqrt(d2) + 1e-4, minD = (f.len + o.len) * 0.6;
      if (d < minD && Math.abs(o.y - f.y) < 0.04) { const k = (minD - d) / minD * 3.2; sx -= ex / d * k; sz -= ez / d * k; }
      ax += Math.cos(o.yaw); az += Math.sin(o.yaw); cx += ex; cz += ez; n++;
    }
    if (n) { tx += ax / n * 0.35 + cx / n * 1.1; tz += az / n * 0.35 + cz / n * 1.1; }
    tx += sx; tz += sz;
    const m = 0.07 + f.len * 0.4;
    if (f.x < POOL.x0 + m) tx += (POOL.x0 + m - f.x) / m * 4; if (f.x > POOL.x1 - m) tx -= (f.x - POOL.x1 + m) / m * 4;
    if (f.z < POOL.z0 + m) tz += (POOL.z0 + m - f.z) / m * 4; if (f.z > POOL.z1 - m) tz -= (f.z - POOL.z1 + m) / m * 4;
    // keep away from the hose outlet a little (bubble column)
    { const ex = f.x - HOSE_OUT[0], ez = f.z - HOSE_OUT[2], d = Math.hypot(ex, ez); if (d < 0.06) { tx += ex / (d + 1e-3) * 0.8; tz += ez / (d + 1e-3) * 0.8; } }
    // --- fear sources ---
    let threat = 0;
    const P = this.poi;
    if (P && this.state === 'play' && ['hover', 'dipping', 'under', 'lift'].includes(P.state)) {
      const ex = f.x - P.x, ez = f.z - P.z, d = Math.hypot(ex, ez) + 1e-4;
      if (P.y > 0.004) {
        // shadow of the poi on the fish's depth plane (cast by the main overhead bulb)
        const L = BULBS[0].p, k = (f.y - L[1]) / (P.y - L[1]);
        const shx = L[0] + (P.x - L[0]) * k, shz = L[2] + (P.z - L[2]) * k, shR = POI_R * k;
        const sd = Math.hypot(f.x - shx, f.z - shz);
        if (sd < shR * 1.08) {
          threat += (f.inShadow ? 0 : 0.55) + (0.25 + P.speed * 5) * dt * 4;
          f.inShadow = true; f.fx = (f.x - shx) / (sd + 1e-3); f.fz = (f.z - shz) / (sd + 1e-3);
        } else f.inShadow = false;
      } else {
        f.inShadow = false;
        const R = POI_R * 2.3;
        if (d < R && P.speed > 0.085) {
          const toward = Math.max(0, -(P.vx * ex + P.vz * ez) / d) / Math.max(P.speed, 1e-3);
          const front = 0.5 + 0.5 * (-(ex * Math.cos(f.yaw) + ez * Math.sin(f.yaw)) / d);
          threat += (P.speed - 0.085) * 10 * (0.3 + 0.7 * toward) * (0.3 + 0.7 * front) * (1 - d / R) * dt * 8;
          f.fx = ex / d; f.fz = ez / d;
        }
      }
    } else f.inShadow = false;
    // curiosity: goldfish drift over to inspect a poi that lurks still under water (rewards patience)
    if (P && this.state === 'play' && P.state === 'under' && P.speed < 0.05 && f.fear < 0.2) {
      const ex = P.x - f.x, ez = P.z - f.z, d = Math.hypot(ex, ez);
      if (f.curious <= 0 && d < 0.36 && d > 0.03 && P.under > 0.8 && Math.random() < dt * 0.10) f.curious = rnd(1.8, 3.8);
      if (f.curious > 0) {
        f.curious -= dt;
        tx = tx * 0.4 + ex / (d + 1e-3) * 1.6; tz = tz * 0.4 + ez / (d + 1e-3) * 1.6;
        f.tDepth = Math.max(P.y + 0.012, -0.05); f.idle = 0;
        if (d < POI_R * 0.35) f.curious = Math.min(f.curious, 0.6);
      }
    } else if (f.curious > 0) f.curious = 0;
    const e = this.ripples.energy(f.x, f.z);
    if (e > 0.00028 && f.y > -0.12) threat += (e - 0.00028) * 1600 * dt;
    if (threat > 0) f.fear = Math.min(1.5, f.fear + threat * s.skit);
    f.fear = Math.max(0, f.fear - dt * 0.55);
    // --- speed / heading ---
    let tSpeed = s.cruise * (0.75 + 0.35 * Math.sin(this.t * 0.6 + f.seed * 30));
    f.idleT -= dt;
    if (f.idleT < 0) { if (f.idle > 0) { f.idle = 0; f.idleT = rnd(4, 12); } else { f.idle = rnd(1, 3); f.idleT = f.idle; } }
    if (f.idle > 0) tSpeed *= 0.18;
    let turn = s.turn;
    if (f.fear > 0.35) {
      tx = f.fx * 2.2 + tx * 0.35; tz = f.fz * 2.2 + tz * 0.35;
      tSpeed = s.max * (0.75 + 0.45 * Math.min(1, f.fear)); turn *= 2.3; f.idle = 0;
    }
    const want = Math.atan2(tz, tx);
    const da = wrapAng(want - f.yaw), maxTurn = turn * dt;
    const stepA = clamp(da, -maxTurn, maxTurn);
    f.yaw = wrapAng(f.yaw + stepA);
    f.bend = damp(f.bend, clamp(-stepA / Math.max(dt, 1e-4) * 0.09, -0.55, 0.55), 10, dt);
    f.speed = damp(f.speed, tSpeed, f.fear > 0.35 ? 7 : 1.6, dt);
    f.x += Math.cos(f.yaw) * f.speed * dt; f.z += Math.sin(f.yaw) * f.speed * dt;
    const hm = 0.012 + f.len * 0.3;
    f.x = clamp(f.x, POOL.x0 + hm, POOL.x1 - hm); f.z = clamp(f.z, POOL.z0 + hm, POOL.z1 - hm);
    // depth wandering (a few like to cruise right under the surface)
    f.depthT -= dt;
    if (f.depthT < 0) { f.depthT = rnd(2, 7); f.tDepth = -0.02 - Math.pow(Math.random(), 1.35) * 0.13; }
    if (f.fear > 0.6) f.tDepth = Math.min(f.tDepth, -0.06);
    f.vy = damp(f.vy, clamp((f.tDepth - f.y) * 0.9, -0.05, 0.05), 2.2, dt);
    f.y = clamp(f.y + f.vy * dt, -POOL.D + 0.02, -0.011);
    f.pitch = damp(f.pitch, clamp(f.vy * 7, -0.4, 0.4), 4, dt);
    f.roll = damp(f.roll, clamp(f.bend * 0.6, -0.3, 0.3), 5, dt);
    f.phase += dt * (5 + f.speed * 75);
    // surface-skimming fish disturb the water
    if (f.y > -0.024 && f.speed > 0.08) {
      f.rippleT -= dt;
      if (f.rippleT < 0) { f.rippleT = 0.12; this.ripples.disturb(f.x, f.z, 0.012, 0.0005 * f.speed / 0.1); }
    }
  },
  updateCaughtFish(f, dt) {
    const P = this.poi;
    if (!P) { f.state = 'fall'; f.vy = 0; f.vx = 0; f.vz = 0; return; }
    f.flop = 1; f.phase += dt * 36;
    const hop = Math.max(0, Math.sin(this.t * 9 + f.seed * 20)) * 0.25;
    const sag = P.sag;
    const [x, y, z] = poiXf(P, f.lx, 0.14 - sag * (1 - (f.lx * f.lx + f.lz * f.lz)) + hop * 0.4, f.lz);
    f.x = x; f.y = y + f.len * 0.12; f.z = z;
    f.yaw += Math.sin(this.t * 6 + f.seed * 9) * dt * 3;
    f.roll = 1.25 + Math.sin(this.t * 11 + f.seed * 5) * 0.35;
    f.pitch = P.pitch * 0.5;
  },

  /* ---------------- poi control & physics ---------------- */
  control(P) {
    const under = P.state === 'under' || P.state === 'dipping', close = this.cu > 0.5;
    const vmax = under ? TUNE.speedUnder : close ? TUNE.speedAR : TUNE.speedClassic;
    let vx = 0, vz = 0, active = false;
    if (this.mode === 'motion' && Sensors.calibrated) { const t = Sensors.tilt(); vx = t.x * vmax; vz = t.z * vmax; active = t.mag > 0.03; }
    if (Keys.active()) { vx = Keys.tx * vmax; vz = Keys.tz * vmax; active = true; }
    if (this.mode === 'pointer' && Pointer.world && Pointer.inside && !Pointer.lock && !Keys.active()) {
      let ex = Pointer.world[0] - P.x, ez = Pointer.world[2] - P.z;
      if (close) {
        // the camera rides on the net, so the finger works like a joystick: its offset from the
        // net sets the velocity (resting it on the net = stop, which is also how a touch dips)
        const d = Math.hypot(ex, ez), dead = POI_R * 0.55, k = d > dead ? (d - dead) / d : 0;
        vx = ex * k * 4.2; vz = ez * k * 4.2;
      } else { vx = ex * 6.5; vz = ez * 6.5; }
      const l = Math.hypot(vx, vz); if (l > vmax) { vx *= vmax / l; vz *= vmax / l; }
      active = l > 0.03;
    }
    return { vx, vz, active };
  },
  movePoi(P, c, accel, dt) {
    P.vx = damp(P.vx, c.vx, accel, dt); P.vz = damp(P.vz, c.vz, accel, dt);
    P.x += P.vx * dt; P.z += P.vz * dt;
    const m = POI_R * 0.92;
    if (P.x < POOL.x0 + m) { P.x = POOL.x0 + m; P.vx = Math.max(0, P.vx); }
    if (P.x > POOL.x1 - m) { P.x = POOL.x1 - m; P.vx = Math.min(0, P.vx); }
    if (P.z < POOL.z0 + m) { P.z = POOL.z0 + m; P.vz = Math.max(0, P.vz); }
    if (P.z > POOL.z1 - m) { P.z = POOL.z1 - m; P.vz = Math.min(0, P.vz); }
    P.speed = Math.hypot(P.vx, P.vz);
  },
  poiState(P, s) {
    const prev = P.state; P.state = s; P.t = 0;
    if (s === 'dipping') { P.dipFrom = P.y; P.entered = false; P.under = 0; Sensors.clearGestures(); }
    if (s === 'under') { P.under = 0; P.deep = 0; }
    if (s === 'lift') { P.liftFrom = P.y; P.exited = false; }
    if (s === 'transfer') {
      P.tfFrom = [P.x, P.y, P.z]; P.dumped = false; P.tfTo = null;
      if (this.view === 'ar') {
        // close-up: a short tip toward the bowl corner (the full flight would leave the frame)
        const b = this.bowlWorld(0.13);
        let dx = b[0] - P.x, dy = b[1] - P.y, dz = b[2] - P.z; const l = Math.hypot(dx, dy, dz), mx = 0.15;
        if (l > mx) { dx *= mx / l; dy *= mx / l; dz *= mx / l; }
        P.tfTo = [P.x + dx, P.y + dy, P.z + dz];
      }
    }
    if (s === 'return') { P.retFrom = [P.x, P.y, P.z, P.roll, P.pitch]; if (prev === 'lift') { P.homeX = P.x; P.homeZ = P.z; } }
    if (s === 'hover') Sensors.clearGestures();
    if (s === 'aim' || s === 'zoomIn' || s === 'zoomOut') { P.vx = 0; P.vz = 0; P.speed = 0; P.touchHold = 0; Sensors.clearGestures(); }
    if (s === 'zoomIn') P.from = [P.x, P.y, P.z];
    if (s === 'zoomOut') { P.from = [P.x, P.y, P.z, P.roll, P.pitch]; P.cu0 = this.cu; this.lastSpot = prev === 'hover' ? [P.x, P.z] : [P.homeX, P.homeZ]; }
  },
  updatePoi(P, dt) {
    P.t += dt;
    // handle points back toward the player's hand (overview) or off the bottom-right corner (close-up)
    const yh = Math.atan2(HAND[0] - P.x, HAND[2] - P.z);
    P.yaw = this.cu > 0 ? yh + wrapAng(AR.yaw - yh) * this.cu : yh;
    const playing = this.state === 'play';
    switch (P.state) {
      case 'aim': {   // AR overview: the poi waits in the player's hand (off-screen) for a tap
        P.x = HAND[0]; P.y = 0.32; P.z = HAND[2]; P.pitch = -0.6; P.roll = 0;
        P.sag = damp(P.sag, P.wet * 0.06, 5, dt);
        Sensors.takeGesture('lift'); Sensors.takeGesture('press');
        break;
      }
      case 'zoomIn': {   // position is placed in screen space after the camera update (placeFlyingPoi)
        const k = clamp(P.t / AR.zin, 0, 1);
        P.pitch = lerp(-0.35, 0, easeOut(k)); P.roll = 0;
        Sensors.takeGesture('lift'); Sensors.takeGesture('press');
        if (k >= 1) { P.x = P.aim[0]; P.z = P.aim[1]; P.y = HOVER_Y; P.homeX = P.x; P.homeZ = P.z; this.lastSpot = [P.x, P.z]; this.poiState(P, 'hover'); }
        break;
      }
      case 'zoomOut': {
        const k = clamp(P.t / AR.zout, 0, 1), f = P.from;
        P.roll = lerp(f[3], 0, k); P.pitch = lerp(f[4], -0.35, k);
        if (k >= 1) { P.x = HAND[0]; P.y = 0.32; P.z = HAND[2]; this.poiState(P, 'aim'); }
        break;
      }
      case 'enter': {
        const k = easeOut(clamp(P.t / 0.75, 0, 1));
        P.x = lerp(HAND[0], P.homeX, k); P.z = lerp(HAND[2], P.homeZ, k); P.y = lerp(0.32, HOVER_Y, k);
        P.pitch = lerp(-0.6, 0, k); P.roll = 0;
        if (P.t >= 0.75) this.poiState(P, 'hover');
        break;
      }
      case 'hover': {
        const c = this.control(P);
        this.movePoi(P, c, this.mode === 'pointer' ? 10 : 6.5, dt);
        P.y = damp(P.y, HOVER_Y + Math.sin(this.t * 2.1) * 0.004, 8, dt);
        P.pitch = damp(P.pitch, -P.vz * 0.9, 6, dt); P.roll = damp(P.roll, P.vx * 0.9, 6, dt);
        P.strain = damp(P.strain, 0, 4, dt);
        if (!playing) break;
        let dip = false;
        // motion: only a push dips the net (holding still never does - the player decides when it goes in)
        if (this.mode === 'motion' && Sensors.takeGesture('press')) { dip = true; P.via = 'motion'; }
        if (this.mode === 'pointer' && Pointer.down) {
          if (Pointer.type !== 'touch') { dip = true; P.via = 'pointer'; }
          else {
            P.touchHold = P.speed < 0.06 ? (P.touchHold || 0) + dt : 0;
            if (P.touchHold > 0.32) { dip = true; P.via = 'pointer'; }
          }
        } else P.touchHold = 0;
        if (Keys.down.Space) { dip = true; P.via = 'key'; }
        Sensors.takeGesture('lift');
        if (dip && P.t > 0.2) this.poiState(P, 'dipping');
        break;
      }
      case 'dipping': {
        const c = this.control(P); this.movePoi(P, c, 4.5, dt);
        const k = clamp(P.t / 0.34, 0, 1);
        P.y = lerp(P.dipFrom, LURK_Y, easeInOut(k));
        P.pitch = damp(P.pitch, -0.55 * Math.sin(k * Math.PI) - 0.04, 14, dt);   // front edge first: oblique slice in
        P.roll = damp(P.roll, P.vx * 0.6, 6, dt);
        if (!P.entered && P.y < 0.006) { P.entered = true; this.onEnterWater(P); }
        if (k >= 1) this.poiState(P, 'under');
        break;
      }
      case 'under': {
        const c = this.control(P); this.movePoi(P, c, 3.2, dt);
        P.under += dt;
        // deeper on purpose: push down again (motion) or keep holding (touch / mouse / Space). Fish deeper
        // than the net can't be scooped, so this reaches them - at a price: the paper soaks faster down
        // there, and lifting through all that water loads it more (risk for reach, Sakurai #001)
        const press = Sensors.takeGesture('press');
        if (!P.deep && TUNE.deepDip > 0 && playing) {
          const held = (P.via === 'pointer' && Pointer.down) || (P.via === 'key' && Keys.down.Space);
          if ((press && this.mode === 'motion' && P.under > 0.3) || (held && P.under > 1.1)) this.sinkDeeper(P);
        }
        const deepY = -Math.max(TUNE.deepDip, 4) / 100;
        P.y = P.deep ? damp(P.y, deepY, 6, dt) : damp(P.y, lerp(LURK_Y, DEEP_Y, clamp(P.under / 3.5, 0, 1)), 1.6, dt);
        P.pitch = damp(P.pitch, -P.vz * 1.3, 5, dt); P.roll = damp(P.roll, P.vx * 1.3, 5, dt);
        this.soakAndDrag(P, dt);
        if (P.D <= 0) { this.breakPoi(P, 'drag'); break; }
        let scoop = null;
        if (P.under > 0.12) {
          const g = Sensors.takeGesture('lift');
          if (g && this.mode === 'motion') scoop = g.mag;
          if (P.via === 'pointer' && !Pointer.down) scoop = 6;
          if (P.via === 'key' && !Keys.down.Space) scoop = 6;
        }
        if (scoop !== null && playing) this.beginScoop(P, scoop);
        break;
      }
      case 'lift': {
        const k = clamp(P.t / 0.34, 0, 1);
        P.vx = damp(P.vx, 0, 6, dt); P.vz = damp(P.vz, 0, 6, dt);
        P.x += P.vx * dt * 0.5; P.z += P.vz * dt * 0.5;
        P.y = lerp(P.liftFrom, LIFT_Y, easeOut(k));   // fast first frames: the net answers the flick at once (#049)
        P.pitch = damp(P.pitch, 0.5 * Math.sin(k * Math.PI), 14, dt);
        P.roll = damp(P.roll, 0, 8, dt);
        P.sag = damp(P.sag, 0.10 + P.caught.reduce((a, f) => a + f.s.weight, 0) * 0.03 + P.wet * 0.08, 8, dt);
        if (!P.exited && P.y > 0.002) { P.exited = true; this.onExitWater(P); if (P.state !== 'lift') break; }
        if (k >= 1) this.poiState(P, P.caught.length ? 'show' : 'return');
        break;
      }
      case 'show': {
        P.y = damp(P.y, LIFT_Y + 0.01, 6, dt); P.pitch = damp(P.pitch, 0, 6, dt);
        if (P.t > 0.25) this.poiState(P, 'transfer');
        break;
      }
      case 'transfer': {
        const tgt = P.tfTo || this.bowlWorld(0.30);
        const ar = this.view === 'ar', TT = ar ? 0.38 : 0.55;   // AR: a quick tip toward the bowl corner
        const k = easeInOut(clamp(P.t / TT, 0, 1));
        P.x = lerp(P.tfFrom[0], tgt[0], k); P.y = lerp(P.tfFrom[1], tgt[1], k); P.z = lerp(P.tfFrom[2], tgt[2], k);
        P.roll = damp(P.roll, 0.95 * sstep(0.35, 0.8, P.t / TT), 10, dt);
        if (!P.dumped && P.t > TT * 0.8) { P.dumped = true; this.dumpFish(P); if (ar) { this.poiState(P, 'zoomOut'); break; } }   // fish fly to the bowl while the camera pulls back
        // AR: a catch sends the camera back up to the whole pool to pick the next spot
        if (P.t >= 0.72) this.poiState(P, this.view === 'ar' ? 'zoomOut' : 'return');
        break;
      }
      case 'return': {
        const k = easeInOut(clamp(P.t / 0.5, 0, 1)), r = P.retFrom;
        P.x = lerp(r[0], P.homeX, k); P.y = lerp(r[1], HOVER_Y, k); P.z = lerp(r[2], P.homeZ, k);
        P.roll = lerp(r[3], 0, k); P.pitch = lerp(r[4], 0, k); P.sag = damp(P.sag, P.wet * 0.06, 5, dt);
        P.vx = 0; P.vz = 0; P.speed = 0;
        if (k >= 1) this.poiState(P, 'hover');
        break;
      }
      case 'broken': {
        P.y = damp(P.y, Math.max(P.y, HOVER_Y + 0.03), 2.5, dt);
        P.pitch = damp(P.pitch, 0.15, 3, dt); P.roll = damp(P.roll, 0.2, 3, dt);
        P.speed = 0; P.vx = 0; P.vz = 0;
        if (P.t > 1.0) { P.state = 'leave'; P.t = 0; P.leaveFrom = [P.x, P.y, P.z]; P.cu0 = this.cu; if (this.view === 'ar') this.lastSpot = [P.x, P.z]; }
        break;
      }
      case 'leave': {
        const k = clamp(P.t / LEAVE_T, 0, 1), e = k * k;
        if (this.view !== 'ar') { P.x = lerp(P.leaveFrom[0], HAND[0] + 0.1, e); P.y = lerp(P.leaveFrom[1], 0.45, e); P.z = lerp(P.leaveFrom[2], HAND[2] + 0.4, e); }
        if (k >= 1) this.nextPoi();
        break;
      }
    }
    // paper tearing (visible holes appear as durability nears zero; the rip itself when broken)
    const target = P.broken ? 0.84 : Math.max(0, 0.3 - P.D) * 0.75;
    P.tear = P.broken ? Math.min(target, P.tear + dt * 4.5) : Math.max(P.tear, target);
    while (P.torn < PAPER.sorted.length && PAPER.tris[PAPER.sorted[P.torn]].thr < P.tear) {
      const tr = PAPER.tris[PAPER.sorted[P.torn]];
      if (P.torn % 4 === 0 && P.flakes < 22) {
        const [x, y, z] = poiXf(P, tr.cx, 0.02, tr.cz);
        this.parts.flake(x, y, z, rnd(-0.25, 0.25) + P.vx * 0.5, rnd(-0.1, 0.35), rnd(-0.25, 0.25) + P.vz * 0.5);
        P.flakes++;
      }
      P.torn++;
    }
    if (P.state !== 'lift' && P.state !== 'show' && P.state !== 'transfer') P.sag = damp(P.sag, P.wet * 0.06 + (P.inWater ? P.strain * 0.12 : 0), 6, dt);
    // wake: a moving poi pushes water (ripples feed back into fish fear)
    if (P.inWater || (P.y < 0.01 && P.y > -0.012)) {
      P.wakeT -= dt;
      if (P.wakeT <= 0 && P.speed > 0.02) {
        P.wakeT = 0.05;
        const nx = P.vx / P.speed, nz = P.vz / P.speed;
        const depthK = clamp(1 + P.y * 14, 0.2, 1);
        this.ripples.disturb(P.x + nx * POI_R, P.z + nz * POI_R, 0.035, P.speed * 0.010 * depthK);
        this.ripples.disturb(P.x - nx * POI_R, P.z - nz * POI_R, 0.035, -P.speed * 0.010 * depthK);
      }
    }
  },
  soakAndDrag(P, dt) {
    P.wet = Math.min(1, P.wet + dt / 5.5 * (P.deep ? 1.6 : 1));
    const over = Math.max(0, P.speed - 0.075);
    P.strain = damp(P.strain, clamp(over / 0.15, 0, 1.5), 8, dt);
    P.D -= (0.006 * (0.5 + P.wet) + over * over * 5.5 * (1 + 1.2 * P.wet)) * dt;
  },
  onEnterWater(P) {
    const s = P.speed;
    try { if (navigator.vibrate) navigator.vibrate(8); } catch (e) { /* ignore */ }
    P.D -= 0.02 + s * s * 4.0;               // fast, flat entries hurt the paper
    P.wet = Math.min(1, P.wet + 0.05);
    this.ripples.ring(P.x, P.z, POI_R * 0.9, -0.0016 - s * 0.01);
    for (let i = 0; i < 4 + s * 40; i++) { const a = rnd(0, TAU); this.parts.drop(P.x + Math.cos(a) * POI_R, 0.004, P.z + Math.sin(a) * POI_R, Math.cos(a) * rnd(0.05, 0.25), rnd(0.2, 0.6 + s * 2), Math.sin(a) * rnd(0.05, 0.25), 0.003); }
    this.startle(P.x, P.z, 0.14 + s * 0.5, 0.15 + s * 4);
    Sfx.dip(0.6 + s * 3);
  },
  sinkDeeper(P) {
    P.deep = 1;
    P.D -= 0.015;                                   // the plunge itself costs the paper a little
    for (let i = 0; i < 12 && this.bubbles.b.length < 170; i++) {   // air squeezed out of the paper rises
      const a = rnd(0, TAU), r = POI_R * rnd(0.15, 0.95);
      this.bubbles.b.push({ x: P.x + Math.cos(a) * r, y: P.y + rnd(0, 0.01), z: P.z + Math.sin(a) * r, vy: rnd(0.03, 0.09), r: rnd(0.002, 0.0045), ph: rnd(0, TAU), w: rnd(4, 9) });
    }
    this.ripples.ring(P.x, P.z, POI_R * 0.8, -0.0012);
    const s = this.project(P.x, 0, P.z);
    this.floater(say('DEEPER!', '沉到深處！'), s[0] - 24, s[1] - 34, K.CYAN);
    Sfx.dip(0.3); Sfx.gurgle(4);
    try { if (navigator.vibrate) navigator.vibrate(12); } catch (e) { /* ignore */ }
  },
  beginScoop(P, mag) {
    const caught = [];
    const cy = Math.cos(P.yaw), sy = Math.sin(P.yaw);
    for (const f of this.fish) {
      if (f.state !== 'swim') continue;
      const dx = f.x - P.x, dz = f.z - P.z, d = Math.hypot(dx, dz);
      if (d < POI_R * 0.92 && f.y > P.y - 0.015 && f.y < 0) {
        const head = clamp((f.y - P.y - 0.03) / 0.06, 0, 1.2);   // far above a deep net: more time to dart off
        const esc = (f.fear > 0.6 ? 0.35 : 0.05) * f.s.agility * (d / POI_R) * (1 + head);
        if (Math.random() < esc) { f.fear = 1.3; f.fx = dx / (d + 1e-3); f.fz = dz / (d + 1e-3); continue; }
        caught.push(f);
      }
    }
    caught.sort((a, b) => b.s.pts - a.s.pts);
    caught.length = Math.min(caught.length, 6);
    for (const f of caught) {
      f.state = 'caught';
      const dx = clamp((f.x - P.x) / POI_R, -0.7, 0.7), dz = clamp((f.z - P.z) / POI_R, -0.7, 0.7);
      f.lx = dx * cy - dz * sy; f.lz = dx * sy + dz * cy;
      const l = Math.hypot(f.lx, f.lz); if (l > 0.62) { f.lx *= 0.62 / l; f.lz *= 0.62 / l; }
    }
    P.caught = caught; P.liftMag = mag; P.homeX = P.x; P.homeZ = P.z;
    this.stats.scoops++;
    this.poiState(P, 'lift');   // (bullet time now starts when the net breaks the surface, see onExitWater)
  },
  onExitWater(P) {
    const n = 46 + P.caught.length * 16;
    for (let i = 0; i < n; i++) {
      const a = rnd(0, TAU), r = POI_R * rnd(0.4, 1.15), sp = rnd(0.08, 0.6);
      this.parts.drop(P.x + Math.cos(a) * r, rnd(0.0, 0.025), P.z + Math.sin(a) * r, Math.cos(a) * sp + P.vx, rnd(0.55, 1.9), Math.sin(a) * sp + P.vz, rnd(0.0028, 0.0065));
    }
    for (let i = 0; i < 14; i++) { const a = i / 14 * TAU + rnd(-0.2, 0.2), r = POI_R * rnd(0.95, 1.1); this.parts.drop(P.x + Math.cos(a) * r, 0.01, P.z + Math.sin(a) * r, Math.cos(a) * 0.35, rnd(1.1, 1.6), Math.sin(a) * 0.35, rnd(0.008, 0.011)); }
    for (let i = 0; i < 3; i++) this.parts.add({ k: 4, x: P.x, y: 0, z: P.z, s: POI_R * (1.6 + i * 0.5), s0: POI_R * (1.6 + i * 0.5), grow: 0.9, t: -i * 0.05, life: 0.42 });
    for (let i = 0; i < 18; i++) { const a = rnd(0, TAU), r = POI_R * rnd(0.9, 1.3); this.bubbles.foam.push({ x: P.x + Math.cos(a) * r, z: P.z + Math.sin(a) * r, r: rnd(0.003, 0.006), life: rnd(0.4, 1.6), t: 0, vx: Math.cos(a) * 0.05, vz: Math.sin(a) * 0.05 }); }
    this.ripples.ring(P.x, P.z, POI_R * 0.95, -0.0045);
    this.ripples.disturb(P.x, P.z, POI_R * 0.7, 0.004);
    this.startle(P.x, P.z, 0.32, 0.9);
    Sfx.splash(1 + 0.25 * P.caught.length);
    const weight = P.caught.reduce((a, f) => a + f.s.weight, 0);
    const jerk = Math.max(0, P.liftMag - 9) * 0.012;      // a violent yank strains the paper; a brisk, smooth lift is best
    const deepLoad = Math.max(0, LURK_Y - 0.01 - P.liftFrom) * 0.9;   // lifting through more water
    const load = weight * 0.065 + 0.035 + P.wet * 0.045 + jerk + P.speed * 0.25 + deepLoad;
    const cap = Math.max(0, P.D) * (1 - 0.45 * P.wet) * 0.95;
    P.lastLoad = load; P.lastCap = cap;
    if (load > cap) { this.breakPoi(P, P.caught.length ? 'load' : 'soft'); return; }
    P.D = Math.max(0.015, P.D - load * 0.42);
    if (!P.caught.length) { this.stats.empty++; this.toast(pick(I18N.zh ? ['沒撈到！', '空網…', '差一點！'] : ['MISSED!', 'EMPTY...', 'SO CLOSE!']), K.GREY, 0.9); Sfx.miss(); return; }
    // a catch: freeze on the moment the fish clear the water, then let it linger in slow motion
    const rare = P.caught.some((f) => f.s.rare), nc = P.caught.length;
    this.impact(rare ? 0.15 : 0.06 + 0.02 * (nc - 1), rare ? [1.0, 0.86, 0.32] : [1, 1, 1], rare ? 0.6 : 0.42, rare ? [25, 40, 35] : 18);
    this.slowT = 0.7;
  },
  breakPoi(P, why) {
    if (P.broken) return;
    P.broken = true; P.D = 0; P.state = 'broken'; P.t = 0;
    Sfx.tear(); this.shake = 0.42;
    this.impact(0.1, [0.95, 0.22, 0.17], 0.5, [40, 30, 60]);
    for (const f of P.caught) { f.state = 'fall'; f.vy = rnd(0.1, 0.5); f.vx = rnd(-0.15, 0.15); f.vz = rnd(-0.15, 0.15); }
    const heavy = P.caught.some((f) => f.s.rare);
    P.caught = [];
    this.startle(P.x, P.z, 0.25, 0.8);
    if (P.y < 0.03) { this.ripples.ring(P.x, P.z, POI_R * 0.6, -0.0035); for (let i = 0; i < 18; i++) this.parts.drop(P.x + rnd(-0.05, 0.05), 0.01, P.z + rnd(-0.05, 0.05), rnd(-0.3, 0.3), rnd(0.3, 0.9), rnd(-0.3, 0.3)); }
    this.toast(heavy ? say('TOO HEAVY! POI TORE!', '太重了！紙網破了！') : why === 'drag' ? say('TOO FAST! POI TORE!', '太快了！紙網破了！') : say('POI BROKE!', '紙網破了！'), K.RED, 1.5);
  },
  dumpFish(P) {
    const n = P.caught.length;
    P.caught.forEach((f, i) => {
      const s = this.project(f.x, f.y, f.z);
      this.flyers.push({ sp: f.sp, x0: s[0], y0: s[1], t: -i * 0.07, dur: 0.34, combo: n, last: i === n - 1, seed: f.seed });
      const idx = this.fish.indexOf(f); if (idx >= 0) this.fish.splice(idx, 1);
    });
    P.caught = [];
    for (let i = 0; i < 8; i++) { const [x, y, z] = poiXf(P, rnd(-0.6, 0.6), 0.05, rnd(-0.6, 0.6)); this.parts.drop(x, y, z, rnd(-0.3, 0.1), rnd(-0.2, 0.3), rnd(-0.2, 0.2), 0.0025); }
    Sfx.plop();
  },

  /* ---------------- camera & projection ---------------- */
  updateCamera(dt) {
    let px = 0, pz = 0;
    if (this.mode === 'motion' && Sensors.calibrated) { const r = Sensors.rawTilt(); px = r.x; pz = r.z; }
    else if (Keys.active()) { px = Keys.tx; pz = Keys.tz; }
    else if (this.mode === 'pointer' && Pointer.inside) { px = (Pointer.sx / this.W - 0.5) * 1.2; pz = (Pointer.sy / this.H - 0.5) * 0.9; }
    else if (this.state === 'title' || this.state === 'loading') { px = Math.sin(this.rt * 0.23) * 0.7; pz = Math.sin(this.rt * 0.17) * 0.5; }
    this.par[0] = damp(this.par[0], px, 3, dt); this.par[1] = damp(this.par[1], pz, 3, dt);
    const P = this.poi;
    const zt = P && (P.state === 'lift' || P.state === 'show') ? 1 : 0;
    this.zoom = damp(this.zoom, zt, zt ? 6 : 2.6, dt);
    const aspect = this.W / this.H;
    if (this.fitAspect !== aspect) { this.fitAspect = aspect; this.baseFov = fitFov(aspect); this.closeFov = 2 * Math.atan(AR.w / 2 / AR.D / aspect); }
    // ---- AR close-up amount (cu) and the point it keeps pinned to the anchor (camX) ----
    let cuT = 0, cuSet = null;
    if (this.view === 'ar' && P && (this.state === 'play' || this.state === 'over')) {
      switch (P.state) {
        case 'zoomIn': cuSet = easeInOut(clamp(P.t / AR.zin, 0, 1)); this.camX = [P.aim[0], P.aim[1]]; break;
        case 'zoomOut': cuSet = P.cu0 * (1 - easeInOut(clamp(P.t / AR.zout, 0, 1))); break;
        case 'leave': cuSet = P.cu0 * (1 - easeInOut(clamp(P.t / LEAVE_T, 0, 1))); break;
        case 'aim': case 'enter': break;
        case 'show': case 'transfer': cuT = 1; break;            // frame frozen: the net swings off toward the bowl
        default: cuT = 1; this.camX = [P.x, P.z];                // hover/dip/under/lift/return/broken: ride on the net
      }
    }
    this.cu = cuSet !== null ? cuSet : damp(this.cu, cuT, 6, dt);
    if (this.cu < 1e-4) this.cu = 0;
    // ---- overview rig (with tilt parallax + the classic scoop push-in) ----
    const zO = this.zoom * (1 - this.cu);
    let fov = this.baseFov * (1 - 0.10 * zO);
    let pos = [CAM_POS[0] + this.par[0] * 0.11, CAM_POS[1], CAM_POS[2] + this.par[1] * 0.08];
    let tgt = CAM_TGT.slice();
    if (P && zO > 0.001) {
      const fp = [P.x, Math.max(P.y, 0), P.z], z = zO;
      const off = [pos[0] - tgt[0], pos[1] - tgt[1], pos[2] - tgt[2]];
      tgt = [lerp(tgt[0], fp[0], 0.6 * z), lerp(tgt[1], fp[1], 0.6 * z), lerp(tgt[2], fp[2], 0.6 * z)];
      const k = 1 - 0.34 * z;
      pos = [tgt[0] + off[0] * k, tgt[1] + off[1] * k, tgt[2] + off[2] * k];
    }
    if (this.cu > 0) {
      const r = blendRig(pos, tgt, fov, [this.camX[0], HOVER_Y, this.camX[1]], this.cu, aspect, AR.D * (1 - 0.10 * this.zoom), this.closeFov);
      pos = r.pos; tgt = r.tgt; fov = r.fov;
    }
    this.camPos = pos; this.fov = fov;
    const view = M4.lookAt(pos, tgt, [0, 1, 0]);
    const proj = M4.persp(fov, aspect, 0.03, 9);
    this.vp = M4.mul(proj, view); this.ivp = M4.inv(this.vp);
    this.focal = this.H / (2 * Math.tan(fov / 2));
  },
  /* AR swoops: the net slides in from / out to just past the bottom-right screen corner (the
     player's hand) along a straight screen-space path, whatever the camera is doing meanwhile */
  placeFlyingPoi(P) {
    const st = P.state;
    if (st !== 'zoomIn' && st !== 'zoomOut' && st !== 'leave') return;
    const cx = this.W * 1.25, cy = this.H * 1.12;
    let sx, sy, h;
    if (st === 'zoomIn') {
      const ep = easeOut(clamp((P.t / AR.zin - 0.2) / 0.8, 0, 1)), s = this.project(P.aim[0], HOVER_Y, P.aim[1]);
      sx = lerp(cx, s[0], ep); sy = lerp(cy, s[1], ep); h = HOVER_Y + (1 - ep) * 0.07;
    } else {
      const f = st === 'zoomOut' ? P.from : P.leaveFrom, k = clamp(P.t / (st === 'zoomOut' ? AR.zout : LEAVE_T), 0, 1), ep = k * k;
      const s = this.project(f[0], f[1], f[2]);
      sx = lerp(s[0], cx, ep); sy = lerp(s[1], cy, ep); h = f[1] + ep * 0.05;
    }
    const p = this.rayPlane(sx, sy, h);
    if (p) { P.x = p[0]; P.z = p[2]; }
    P.y = h;
  },
  project(x, y, z) {
    const c = M4.xf(this.vp, x, y, z);
    return [(c[0] / c[3] * 0.5 + 0.5) * this.W, (1 - (c[1] / c[3] * 0.5 + 0.5)) * this.H, c[3]];
  },
  rayPlane(sx, sy, h) {
    const nx = sx / this.W * 2 - 1, ny = 1 - sy / this.H * 2;
    const a = M4.xf(this.ivp, nx, ny, -1), b = M4.xf(this.ivp, nx, ny, 1);
    const p0 = [a[0] / a[3], a[1] / a[3], a[2] / a[3]], p1 = [b[0] / b[3], b[1] / b[3], b[2] / b[3]];
    const dy = p1[1] - p0[1]; if (Math.abs(dy) < 1e-6) return null;
    const t = (h - p0[1]) / dy;
    return [p0[0] + (p1[0] - p0[0]) * t, h, p0[2] + (p1[2] - p0[2]) * t];
  },
  bowlWorld(h) {
    const b = UI.bowlCenter();
    return this.rayPlane(b[0], b[1] + 4, h) || [-0.3, h, -0.5];
  },
  updatePointerWorld() {
    if (Pointer.sx < 0) { Pointer.world = null; return; }
    const P = this.poi;
    // under water (and in the close-up, where the finger steers relative to the net) aim on the net's own plane
    const h = P && (P.state === 'under' || (this.cu > 0.5 && (P.state === 'hover' || P.state === 'dipping'))) ? P.y : 0;
    Pointer.world = this.rayPlane(Pointer.sx, Pointer.sy, h);
  },

  /* ---------------- 2D-side data (bowl, flyers, floaters) ---------------- */
  updateUIData(dt) {
    for (let i = this.toasts.length - 1; i >= 0; i--) { const t = this.toasts[i]; t.t += dt; if (t.t > t.dur) this.toasts.splice(i, 1); }
    for (let i = this.floaters.length - 1; i >= 0; i--) { const f = this.floaters[i]; f.t += dt; if (f.t > f.dur) this.floaters.splice(i, 1); }
    const bc = UI.bowlCenter();
    for (let i = this.flyers.length - 1; i >= 0; i--) {
      const f = this.flyers[i]; f.t += dt;
      if (f.t >= f.dur) {
        this.flyers.splice(i, 1);
        const sp = SPECIES[f.sp];
        this.bowlFish.push({ sp: f.sp, x: rnd(-8, 8), y: rnd(-2, 2), a: rnd(0, TAU), v: rnd(4, 8), t: rnd(0, 9), seed: f.seed });
        this.caught[f.sp]++; this.total++; this.score += sp.pts;
        for (let k = 0; k < 10; k++) this.bowlDrops.push({ x: bc[0] + rnd(-5, 5), y: bc[1] - 1, vx: rnd(-28, 28), vy: rnd(-60, -25), t: 0 });
        this.floater(sp.rare ? '+' + sp.pts + say(' RARE!', ' 稀有！') : '+' + sp.pts, 4, bc[1] + 30 + (this.floaters.length % 3) * 10, sp.rare ? K.GOLD : K.LORANGE, !!sp.rare);
        Sfx.success(!!sp.rare);
        if (f.last && f.combo > 1) {
          const bonus = (f.combo - 1) * 100;
          this.score += bonus; this.bestCombo = Math.max(this.bestCombo, f.combo);
          this.floater((f.combo === 2 ? say('DOUBLE!', '雙撈！') : f.combo === 3 ? say('TRIPLE!', '三連撈！') : say(f.combo + 'X COMBO!', f.combo + ' 連撈！')) + ' +' + bonus, 4, bc[1] + 60, K.CYAN, true, 0.25);
        }
      }
    }
    for (let i = this.bowlDrops.length - 1; i >= 0; i--) { const d = this.bowlDrops[i]; d.t += dt; d.vy += 220 * dt; d.x += d.vx * dt; d.y += d.vy * dt; if (d.t > 0.6) this.bowlDrops.splice(i, 1); }
    for (const b of this.bowlFish) {
      b.t += dt; b.a += Math.sin(b.t * 0.9 + b.seed * 20) * dt * 1.6;
      b.x += Math.cos(b.a) * b.v * dt; b.y += Math.sin(b.a) * b.v * dt * 0.45;
      const rx = UI.bowlRX - 5, ry = UI.bowlRY - 2.2, q = (b.x * b.x) / (rx * rx) + (b.y * b.y) / (ry * ry);
      if (q > 1) { b.a = Math.atan2(-b.y, -b.x) + rnd(-0.6, 0.6); const s = 1 / Math.sqrt(q); b.x *= s; b.y *= s; }
    }
  },
};

/* choose the vertical FOV so the pool's near corners just fit the screen width (rims peek in at the sides) */
function fitFov(aspect) {
  const view = M4.lookAt(CAM_POS, CAM_TGT, [0, 1, 0]);
  let lo = 0.3, hi = 2.2;
  for (let i = 0; i < 36; i++) {
    const f = (lo + hi) / 2, vp = M4.mul(M4.persp(f, aspect, 0.03, 9), view);
    let mx = 0;
    for (const sx of [-1, 1]) { const c = M4.xf(vp, sx * 0.43, 0, POOL.z1); mx = Math.max(mx, Math.abs(c[0] / c[3])); }
    if (mx > 0.985) lo = f; else hi = f;
  }
  return Math.max(hi, 0.62);
}

/* Blend the overview rig toward the AR close-up rig. e=0 reproduces the overview exactly, e=1 is the
   close-up. In between, the view width shrinks exponentially (a steady-feeling zoom) and the tracked
   point X glides on screen from wherever the overview shows it to the close-up anchor, so the spot
   the player tapped never jumps around during the swoop.                                           */
function blendRig(posO, tgtO, fovO, X, e, aspect, Dc, fovC) {
  const vO = [posO[0] - tgtO[0], posO[1] - tgtO[1], posO[2] - tgtO[2]], DO = Math.hypot(vO[0], vO[1], vO[2]);
  const el = AR.el;
  let dir = [lerp(vO[0] / DO, 0, e), lerp(vO[1] / DO, Math.sin(el), e), lerp(vO[2] / DO, Math.cos(el), e)];
  const dl = Math.hypot(dir[0], dir[1], dir[2]); dir = [dir[0] / dl, dir[1] / dl, dir[2] / dl];
  const fov = lerp(fovO, fovC, e), tv = Math.tan(fov / 2), th = tv * aspect;
  const wO = 2 * DO * Math.tan(fovO / 2) * aspect, wC = 2 * Dc * Math.tan(fovC / 2) * aspect;
  const D = Math.exp(lerp(Math.log(wO), Math.log(wC), e)) / (2 * th);
  // where the overview puts X on screen (NDC), and where it should be right now
  const c = M4.xf(M4.mul(M4.persp(fovO, aspect, 0.03, 9), M4.lookAt(posO, tgtO, [0, 1, 0])), X[0], X[1], X[2]);
  const nx = lerp(c[0] / c[3], AR.ax * 2 - 1, e), ny = lerp(c[1] / c[3], 1 - AR.ay * 2, e);
  // ray through (nx, ny) for a camera at dir*D looking at the origin (same basis as M4.lookAt)
  const f = [-dir[0], -dir[1], -dir[2]], rl = Math.hypot(f[2], f[0]), r = [-f[2] / rl, 0, f[0] / rl];
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const rd = [f[0] + r[0] * nx * th + u[0] * ny * tv, f[1] + r[1] * nx * th + u[1] * ny * tv, f[2] + r[2] * nx * th + u[2] * ny * tv];
  const ty = lerp(tgtO[1], 0, e), py = dir[1] * D, t = (X[1] - ty - py) / rd[1];
  const ox = dir[0] * D + rd[0] * t, oz = dir[2] * D + rd[2] * t;
  // shift the whole rig so that hit point lands on X
  const tgt = [X[0] - ox, ty, X[2] - oz];
  return { pos: [tgt[0] + dir[0] * D, tgt[1] + dir[1] * D, tgt[2] + dir[2] * D], tgt, fov };
}

/* poi local (R units) -> world. M = T * Ry(yaw) * Rx(pitch) * Rz(roll) * S(R) */
function poiDir(P, lx, ly, lz) {
  const cr = Math.cos(P.roll), sr = Math.sin(P.roll);
  let x = lx * cr - ly * sr, y = lx * sr + ly * cr, z = lz;
  const cp = Math.cos(P.pitch), sp = Math.sin(P.pitch);
  const y2 = y * cp - z * sp, z2 = y * sp + z * cp; y = y2; z = z2;
  const cy = Math.cos(P.yaw), sy = Math.sin(P.yaw);
  return [x * cy + z * sy, y, -x * sy + z * cy];
}
function poiXf(P, lx, ly, lz) { const d = poiDir(P, lx, ly, lz); return [P.x + d[0] * POI_R, P.y + d[1] * POI_R, P.z + d[2] * POI_R]; }
function poiMatrix(P) {
  const ex = poiDir(P, 1, 0, 0), ey = poiDir(P, 0, 1, 0), ez = poiDir(P, 0, 0, 1), R = POI_R;
  return new Float32Array([ex[0] * R, ex[1] * R, ex[2] * R, 0, ey[0] * R, ey[1] * R, ey[2] * R, 0, ez[0] * R, ez[1] * R, ez[2] * R, 0, P.x, P.y, P.z, 1]);
}
