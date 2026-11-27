// ===========================================================================
// Simulation: saucer flight, tractor beam, cows, particles, ion trails
// ===========================================================================
const G0 = 9.81;
const UFO = {
  pos: [0, 160, 0], hdg: 0, vel: [0, 0, 0], prevVel: [0, 0, 0], speed: 0, vs: 0,
  agl: 120, ground: 0, overWater: false, field: 1, fieldRaw: 1,
  tiltP: 0, tiltR: 0, spin: 0, spinRate: 0, dashT: -1, dashDir: 1, dashV: [0, 0],
  boost: false, boostAmt: 0, lever: 0.3, thrust: 0.3,
  beamOn: false, beamAmt: 0, energy: 1, depleted: false, beamLen: 0, beamR: 0, tooHigh: false,
  holdAgl: 45, pullUp: false, pullT: 0, hoverAmt: 0, dustAcc: 0, ringAcc: 0, sparkAcc: 0,
  R: [1, 0, 0], U: [0, 1, 0], F: [0, 0, 1], rR: [1, 0, 0], rU: [0, 1, 0], rF: [0, 0, 1], turnRate: 0,
  abducted: 0, lockCow: null, flashT: 0, dashCount: 0,
};
const CTRL = { mode: 'auto', stick: [0, 0], topTarget: null, keyTurn: 0, beamKey: false };
const fwdOf = h => [Math.sin(h), 0, -Math.cos(h)];
const rightOf = h => [Math.cos(h), 0, Math.sin(h)];
const wrapD = d => d - TILE * Math.round(d / TILE);

function updateUfo(dt, t) {
  const u = UFO;
  const hr0 = hAt(u.pos[0], u.pos[2]);
  u.ground = hr0 > 0 ? hr0 : 0; u.overWater = hr0 < 0; u.agl = u.pos[1] - u.ground;
  u.boostAmt += ((u.boost ? 1 : 0) - u.boostAmt) * expK(u.boost ? 3.5 : 2.2, dt);
  u.flashT = Math.max(0, u.flashT - dt);
  const beamSlow = u.beamAmt > 0.3;
  const cruise = beamSlow ? (CAM.view === 0 ? 9 : 5) : 24, vmax = lerp(cruise, beamSlow ? 22 : 82, u.boostAmt);
  let vdes = [0, 0], vsDes = 0, turn = 0, faceMotion = false;
  if (CTRL.mode === 'auto') {
    // lazy circling float
    turn = 0.17;
    const f = fwdOf(u.hdg); vdes = [f[0] * 13, f[2] * 13];
    vsDes = clamp((150 + 14 * Math.sin(t * 0.37) - u.agl) * 0.35, -6, 6);
  } else if (CAM.view === 0) {
    const tg = CTRL.topTarget;
    if (tg) {
      const dx = tg[0] - u.pos[0], dz = tg[1] - u.pos[2], d = Math.hypot(dx, dz);
      const sp = Math.min(d * 0.75, vmax);
      if (d > 0.5) vdes = [dx / d * sp, dz / d * sp];
    }
    // beaming from too high up: sink to a height the column can reach
    if (u.beamOn && u.holdAgl > 70) u.holdAgl = Math.max(70, u.holdAgl - 40 * dt);
    vsDes = clamp((u.holdAgl - u.agl) * 0.9, -14, 14);
    faceMotion = true;
  } else {
    turn = CTRL.stick[0] * 1.45;
    const f = fwdOf(u.hdg);
    if (beamSlow && u.boostAmt < 0.3) {
      // beaming: brake to a hover; a free cow near the rim of the light draws the
      // saucer over it so the spot settles on the cow (overdrive breaks away)
      vdes = [0, 0];
      const c = u.lockCow;
      if (c && !COWS.some(k => k.state === 3 || k.state === 6)) {
        const dx = wrapD(c.x - u.pos[0]), dz = wrapD(c.z - u.pos[2]), d = Math.hypot(dx, dz);
        if (d < u.beamR * 1.8 && d > 0.8) { const sp = Math.min(d * 1.2, 7); vdes = [dx / d * sp, dz / d * sp]; }
      }
    } else vdes = [f[0] * vmax, f[2] * vmax];
    vsDes = -CTRL.stick[1] * 20;
  }
  // ---- terrain look-ahead: hover up before any rise, never touch down ---------
  const playerVs = vsDes;
  let need = -1e9;
  for (const s of [0.2, 0.45, 0.8, 1.25, 1.9]) {
    const x = u.pos[0] + u.vel[0] * s, z = u.pos[2] + u.vel[2] * s;
    const req = surfAt(x, z) + (CTRL.mode === 'auto' ? 40 : 7.5);
    need = Math.max(need, (req - u.pos[1]) / s);
  }
  if (need > vsDes) vsDes = need * 1.1;
  if (u.pos[1] > 900) vsDes = Math.min(vsDes, (900 - u.pos[1]) * 0.5);
  const warn = need > playerVs + 3 && u.agl < 70 && CTRL.mode !== 'auto';
  u.pullT = warn ? 0.6 : Math.max(0, u.pullT - dt);
  u.pullUp = u.pullT > 0;

  // ---- heading ------------------------------------------------------------------
  const hs = Math.hypot(u.vel[0], u.vel[2]);
  if (faceMotion && hs > 3) turn = clamp(wrapPi(Math.atan2(u.vel[0], -u.vel[2]) - u.hdg) * 2.5, -2.2, 2.2);
  u.turnRate += (turn - u.turnRate) * expK(5, dt);
  u.hdg = wrap2Pi(u.hdg + u.turnRate * dt);
  // ---- horizontal + vertical velocity -------------------------------------------
  const acc = lerp(24, 58, u.boostAmt);
  let dvx = vdes[0] - u.vel[0], dvz = vdes[1] - u.vel[2];
  const dl = Math.hypot(dvx, dvz), lim = acc * dt;
  if (dl > lim) { dvx *= lim / dl; dvz *= lim / dl; }
  u.prevVel = u.vel.slice();
  u.vel[0] += dvx; u.vel[2] += dvz;
  u.vel[1] += clamp(vsDes - u.vel[1], -32 * dt, 32 * dt);
  // spin dash: a fast sidestep with the hull whirling
  let dash = [0, 0];
  if (u.dashT >= 0) {
    u.dashT += dt;
    const k = Math.exp(-u.dashT * 5.5) * 46;
    dash = [u.dashV[0] * k, u.dashV[1] * k];
    if (u.dashT > 0.9) u.dashT = -1;
  }
  u.spinRate += ((u.dashT >= 0 ? 26 : 0.9 + u.boostAmt * 4) - u.spinRate) * expK(u.dashT >= 0 ? 12 : 2.5, dt);
  u.spin = (u.spin + u.spinRate * dt) % (Math.PI * 2);
  u.pos = [u.pos[0] + (u.vel[0] + dash[0]) * dt, u.pos[1] + u.vel[1] * dt, u.pos[2] + (u.vel[2] + dash[1]) * dt];
  const gN = surfAt(u.pos[0], u.pos[2]);
  if (u.pos[1] < gN + 4.2) { u.pos[1] = gN + 4.2; if (u.vel[1] < 0) u.vel[1] = 0; }
  u.speed = Math.hypot(u.vel[0] + dash[0], u.vel[2] + dash[1]);
  u.vs = u.vel[1];

  // ---- attitude: lean into acceleration / motion, bob gently ------------------------
  const f = fwdOf(u.hdg), r = rightOf(u.hdg);
  const ax = (u.vel[0] - u.prevVel[0]) / Math.max(dt, 1e-4), az = (u.vel[2] - u.prevVel[2]) / Math.max(dt, 1e-4);
  const fwdV = u.vel[0] * f[0] + u.vel[2] * f[2], sideV = u.vel[0] * r[0] + u.vel[2] * r[2];
  const tP = clamp(-fwdV * 0.006 - (ax * f[0] + az * f[2]) * 0.012 + u.vel[1] * 0.004, -0.42, 0.42);
  const tR = clamp(u.turnRate * Math.min(hs, 30) * 0.02 + sideV * 0.01 + (dash[0] * r[0] + dash[1] * r[2]) * 0.01, -0.5, 0.5);
  u.tiltP += (tP - u.tiltP) * expK(4, dt);
  u.tiltR += (tR - u.tiltR) * expK(4, dt);
  const bob = Math.sin(t * 1.9) * 0.025;
  // body axes (no spin) for cameras + instruments; render axes add the spin
  const U0 = [0, 1, 0];
  let F = vnorm(vadd(f, vscl(U0, u.tiltP + bob)));
  let R = vnorm(vcross(F, U0));
  let U = vcross(R, F);
  const cr = Math.cos(u.tiltR), sr = Math.sin(u.tiltR);
  const R2 = vsub(vscl(R, cr), vscl(U, sr)), U2 = vadd(vscl(U, cr), vscl(R, sr));
  u.F = F; u.R = R2; u.U = U2;
  const cs = Math.cos(u.spin), ss = Math.sin(u.spin);
  u.rR = vadd(vscl(R2, cs), vscl(F, ss)); u.rF = vsub(vscl(F, cs), vscl(R2, ss)); u.rU = U2;
  // anti-grav field stability: drops with tilt, acceleration, dashes and overdrive
  const fr = clamp(1 - Math.abs(u.tiltP) * 0.6 - Math.abs(u.tiltR) * 0.6 - Math.hypot(ax, az) * 0.004 - (u.dashT >= 0 ? 0.35 : 0) - u.boostAmt * 0.12, 0.05, 1);
  u.field += (fr - u.field) * expK(3, dt);

  // ---- thrust lever + beam energy -------------------------------------------------
  const thrust = clamp(0.18 + hs / 24 * 0.42 + u.boostAmt * 0.4, 0, 1);
  u.thrust += (thrust - u.thrust) * expK(4, dt);
  const want = (INPUT.right || CTRL.beamKey || INPUT.touchBeam) && GAME.state === 'play';
  if (u.energy <= 0.001) u.depleted = true;
  if (u.depleted && u.energy > 0.25) u.depleted = false;
  u.beamOn = want && !u.depleted;
  u.beamAmt += ((u.beamOn ? 1 : 0) - u.beamAmt) * expK(u.beamOn ? 9 : 6, dt);
  if (u.beamOn) u.energy = Math.max(0, u.energy - dt * 0.085);
  else u.energy = Math.min(1, u.energy + dt * 0.06);
  u.beamLen = Math.max(0, u.agl - 1.35);
  u.tooHigh = u.beamLen > 90;
  u.beamR = 7 + Math.min(u.beamLen, 90) * 0.12;

  // ---- overdrive: anti-gravity shock rings roll off the rim -------------------------
  if (u.boostAmt > 0.5) {
    u.sparkAcc += dt;
    if (u.sparkAcc > 0.22) {
      u.sparkAcc = 0;
      spawnP(4, [u.pos[0], u.pos[1] - 0.25, u.pos[2]], [u.vel[0] * 0.3, 0, u.vel[2] * 0.3], 0.55, 15, 34, 0, 0, 0.7, 0);
      PD[(PN - 1) * PSTR + 11] = 0.05;
    }
  }
  // ---- hover wash: grass waves, dust, ripples ---------------------------------------
  u.hoverAmt = clamp((1 - u.agl / 36) * (1.2 - hs / 30), 0, 1);
  if (u.hoverAmt > 0.05) {
    const R0 = 8 + u.agl * 0.45;
    u.dustAcc += dt * 16 * u.hoverAmt;
    while (u.dustAcc > 1) {
      u.dustAcc -= 1;
      const a = rand(0, Math.PI * 2), rr = rand(0.5, 1) * R0, x = u.pos[0] + Math.cos(a) * rr, z = u.pos[2] + Math.sin(a) * rr;
      const g = hAt(x, z);
      if (g < 0) spawnP(3, [x, 0.2, z], [Math.cos(a) * 5, rand(2, 6), Math.sin(a) * 5], rand(0.6, 1.1), 0.8, 1.6, 1, G0, 0.9, 1);
      else if (Math.random() < 0.5) spawnP(0, [x, g + 0.4, z], [Math.cos(a) * rand(4, 9), rand(0.5, 2.5), Math.sin(a) * rand(4, 9)], rand(0.9, 1.8), rand(1.2, 2), rand(3, 5.5), 1.4, -0.3, 0.75);
    }
    u.ringAcc += dt;
    if (u.ringAcc > 0.55 && u.beamAmt < 0.3) {
      u.ringAcc = 0;
      spawnP(4, [u.pos[0], Math.max(0, u.ground) + 0.15, u.pos[2]], [0, 0, 0], 1.3, 4, R0 * 2.4, 0, 0, 0.7 * u.hoverAmt, 0);
      PD[(PN - 1) * PSTR + 11] = u.overWater ? 0.2 : 0.8;
    }
  }
}

function startDash() {
  const u = UFO;
  if (u.dashT >= 0 && u.dashT < 0.45) return;
  let dir = Math.abs(CTRL.stick[0]) > 0.12 ? Math.sign(CTRL.stick[0]) : (u.dashDir > 0 ? -1 : 1);
  u.dashDir = dir;
  u.dashCount++;
  const r = rightOf(u.hdg);
  u.dashV = [r[0] * dir, r[2] * dir];
  u.dashT = 0;
  for (let k = 0; k < 18; k++) {
    const a = k / 18 * Math.PI * 2;
    spawnP(5, [u.pos[0] + Math.cos(a) * 7, u.pos[1] - 0.1, u.pos[2] + Math.sin(a) * 7], [Math.cos(a) * 12 - u.dashV[0] * 20, 0, Math.sin(a) * 12 - u.dashV[1] * 20], 0.45, 0.9, 0.4, 2, 0, 1);
  }
  SFX.dash();
}

// ---------------------------------------------------------------------------
// Particles (AoS pool): 0-2 pos 3-5 vel 6 age 7 life 8 s0 9 s1 10 type 11 seed 12 drag 13 grav 14 opac 15 collide
// ---------------------------------------------------------------------------
const PMAX = 3000, PSTR = 16;
const PD = new Float64Array(PMAX * PSTR);
let PN = 0;
function spawnP(type, pos, vel, life, s0, s1, drag, grav, opac = 1, collide = 0) {
  if (PN >= PMAX) return;
  const o = PN++ * PSTR;
  PD[o] = pos[0]; PD[o + 1] = pos[1]; PD[o + 2] = pos[2];
  PD[o + 3] = vel[0]; PD[o + 4] = vel[1]; PD[o + 5] = vel[2];
  PD[o + 6] = 0; PD[o + 7] = life; PD[o + 8] = s0; PD[o + 9] = s1;
  PD[o + 10] = type; PD[o + 11] = Math.random(); PD[o + 12] = drag; PD[o + 13] = grav; PD[o + 14] = opac; PD[o + 15] = collide;
}
function updateParticles(dt) {
  for (let i = 0; i < PN;) {
    const o = i * PSTR;
    PD[o + 6] += dt;
    let dead = PD[o + 6] >= PD[o + 7];
    if (!dead) {
      const k = Math.exp(-PD[o + 12] * dt);
      PD[o + 3] *= k; PD[o + 4] = PD[o + 4] * k - PD[o + 13] * dt; PD[o + 5] *= k;
      PD[o] += PD[o + 3] * dt; PD[o + 1] += PD[o + 4] * dt; PD[o + 2] += PD[o + 5] * dt;
      if (PD[o + 15] === 1 && PD[o + 1] < 0.05 && PD[o + 4] < 0) dead = true;
    }
    if (dead) { PN--; if (i !== PN) PD.copyWithin(o, PN * PSTR, PN * PSTR + PSTR); continue; }
    i++;
  }
}

// ---------------------------------------------------------------------------
// Ion trails from three points on the rim (they spiral with the hull spin)
// ---------------------------------------------------------------------------
const TRAIL = { n: 120, life: 1.4, head: 0, count: 0, acc: 0, k: 3,
  pts: [0, 1, 2].map(() => new Float64Array(120 * 3)), tm: new Float64Array(120), str: new Float32Array(120) };
function updateTrails(dt, t) {
  TRAIL.acc += dt;
  if (TRAIL.acc < 1 / 70) return;
  TRAIL.acc = 0;
  const u = UFO, h = TRAIL.head;
  for (let s = 0; s < 3; s++) {
    const w = RIM_PTS[s];
    const wp = vadd(u.pos, vadd(vadd(vscl(u.rR, w[0]), vscl(u.rU, w[1])), vscl(u.rF, w[2])));
    TRAIL.pts[s][h * 3] = wp[0]; TRAIL.pts[s][h * 3 + 1] = wp[1]; TRAIL.pts[s][h * 3 + 2] = wp[2];
  }
  TRAIL.tm[h] = t;
  TRAIL.str[h] = clamp(0.32 + u.speed / 90 + (u.dashT >= 0 ? 0.5 : 0) + u.boostAmt * 0.3, 0.32, 1);
  TRAIL.head = (h + 1) % TRAIL.n;
  TRAIL.count = Math.min(TRAIL.n, TRAIL.count + 1);
}

// ---------------------------------------------------------------------------
// Cows: tile-space herds; the nearest periodic copy is the one that exists
// states: 0 graze, 1 walk, 2 startled trot, 3 lifted, 4 falling, 5 dazed, 6 absorbing, 7 gone
// ---------------------------------------------------------------------------
const COWS = [];
const COWMAX = 170;
const COW_SCALE = 1.45;
function spawnCows() {
  COWS.length = 0;
  const hd = WORLD.herds;
  for (let h = 0; h < hd.length; h += 3) {
    const n = hd[h + 2];
    for (let i = 0; i < n && COWS.length < COWMAX; i++) COWS.push(newCow(hd[h], hd[h + 1], h / 3));
  }
}
function newCow(cx, cz, herd) {
  const a = rand(0, Math.PI * 2), r = rand(2, 22);
  const x = ((cx + Math.cos(a) * r) % TILE + TILE) % TILE, z = ((cz + Math.sin(a) * r) % TILE + TILE) % TILE;
  return { x, z, y: surfAt(x, z), yaw: rand(0, Math.PI * 2), state: Math.random() < 0.6 ? 0 : 1, t: rand(0, 6), dur: rand(3, 10),
    phase: rand(0, 6), head: 1, flail: 0, roll: 0, pitch: 0, vx: 0, vy: 0, vz: 0, seed: Math.random(), herd, cx, cz,
    tx: x, tz: z, lr: 0, la: 0, lit: 0, bounced: false, scale: COW_SCALE, moo: rand(4, 30) };
}
// world position of the cow copy nearest to the saucer
function cowWorld(c) { return [UFO.pos[0] + wrapD(c.x - UFO.pos[0]), c.y, UFO.pos[2] + wrapD(c.z - UFO.pos[2])]; }
function updateCows(dt, t) {
  const u = UFO;
  const beam = u.beamAmt > 0.55 && !u.tooHigh;
  const emitterY = u.pos[1] - 1.6;
  let lock = null, lockD = 1e9;
  for (const c of COWS) {
    if (c.state === 7) { c.t -= dt; if (c.t <= 0) respawnCow(c); continue; }
    const dx = wrapD(c.x - u.pos[0]), dz = wrapD(c.z - u.pos[2]), d = Math.hypot(dx, dz);
    c.lit = 0;
    if (d < 260 && c.state < 3 && d < lockD) { lockD = d; lock = c; }
    // grab: the spot covers the cow and the beam reaches the ground
    if (beam && c.state <= 2 || beam && c.state === 5) {
      if (d < u.beamR * 0.95 && c.y < emitterY) {
        c.state = 3; c.lr = d; c.la = Math.atan2(dz, dx); c.vy = 0; c.t = 0; c.bounced = false;
        spawnP(7, [u.pos[0] + dx, c.y + 3.4, u.pos[2] + dz], [0, 1.5, 0], 1.2, 2.2, 2.2, 0, 0, 1);
        SFX.moo(0.95 + Math.random() * 0.25, 1); SFX.grab();
      }
    }
    const g = surfAt(c.x, c.z);
    switch (c.state) {
      case 0: // graze
        c.head += (1 - c.head) * expK(2, dt);
        c.t += dt;
        if (c.t > c.dur) { c.state = 1; c.t = 0; c.dur = rand(4, 12); const a = rand(0, 6.283), r = rand(0, 26); c.tx = c.cx + Math.cos(a) * r; c.tz = c.cz + Math.sin(a) * r; }
        break;
      case 1: case 2: { // walk / startled trot
        c.head += (0 - c.head) * expK(3, dt);
        const sp = c.state === 2 ? 2.6 : 0.85;
        const tx = wrapD(c.tx - c.x), tz = wrapD(c.tz - c.z), td = Math.hypot(tx, tz);
        const want = Math.atan2(tx, tz);
        c.yaw += clamp(wrapPi(want - c.yaw), -2 * dt, 2 * dt);
        c.x += Math.sin(c.yaw) * sp * dt; c.z += Math.cos(c.yaw) * sp * dt;
        c.phase += dt * sp * 5.2;
        c.t += dt;
        if (td < 1.5 || c.t > c.dur) { c.state = 0; c.t = 0; c.dur = rand(4, 12); }
        c.y = g;
        break;
      }
      case 3: { // lifted: spiral up the beam, legs to the sky
        if (!beam || d > u.beamR * 1.25) { c.state = 4; c.vx = (u.vel[0]) * 0.4; c.vz = (u.vel[2]) * 0.4; c.vy = Math.min(c.vy, 2); SFX.moo(0.9 + Math.random() * 0.2, 2); break; }
        c.lit = 1;
        c.t += dt;
        c.lr += (0.25 - c.lr) * expK(0.75, dt);
        c.la += dt * (1.4 + 2.6 * clamp(c.t / 4, 0, 1));
        c.vy += (clamp(u.beamLen / 3, 3, 15) - c.vy) * expK(0.8, dt);
        c.y += c.vy * dt;
        // the beam can only drag a cow sideways so fast: outrun it and the cow drops
        let mx = Math.cos(c.la) * c.lr - dx, mz = Math.sin(c.la) * c.lr - dz;
        const ml = Math.hypot(mx, mz), step = 8.5 * dt;
        if (ml > step) { mx *= step / ml; mz *= step / ml; }
        c.x = ((c.x + mx) % TILE + TILE) % TILE; c.z = ((c.z + mz) % TILE + TILE) % TILE;
        c.yaw += dt * 1.8;
        c.roll += (Math.PI - c.roll) * expK(1.6, dt) + Math.sin(t * 7 + c.seed * 9) * 0.04;
        c.pitch = Math.sin(t * 3.1 + c.seed * 5) * 0.35;
        c.flail = 1;
        if (Math.random() < dt * 14) spawnP(1, [u.pos[0] + dx + rand(-1, 1), c.y + rand(0, 2), u.pos[2] + dz + rand(-1, 1)], [0, rand(3, 7), 0], rand(0.5, 1.0), 0.7, 0.4, 0.5, 0, 1);
        if (c.y > emitterY - 1.9) { c.state = 6; c.t = 0; }
        break;
      }
      case 6: { // swallowed by the hatch
        c.t += dt; c.lit = 1;
        c.x = ((u.pos[0] % TILE) + TILE) % TILE; c.z = ((u.pos[2] % TILE) + TILE) % TILE;
        c.y = emitterY - 1.6 + c.t * 3;
        c.scale = COW_SCALE * Math.max(0, 1 - c.t / 0.28);
        if (c.t > 0.28) abducted(c);
        break;
      }
      case 4: { // falling, one bounce, then back to grazing
        c.vy -= G0 * dt;
        c.vx *= Math.exp(-0.6 * dt); c.vz *= Math.exp(-0.6 * dt);
        c.x = ((c.x + c.vx * dt) % TILE + TILE) % TILE; c.z = ((c.z + c.vz * dt) % TILE + TILE) % TILE; c.y += c.vy * dt;
        c.roll += c.bounced ? (0 - c.roll) * expK(7, dt) : dt * 2.5;
        c.flail = c.bounced ? Math.max(0, c.flail - dt * 2) : 1;
        const gg = surfAt(c.x, c.z);
        if (c.y <= gg) {
          c.y = gg;
          const wet = hAt(c.x, c.z) < 0, vol = clamp(1 - d / 160, 0.1, 1);
          if (wet) for (let k = 0; k < 14; k++) spawnP(3, [u.pos[0] + wrapD(c.x - u.pos[0]), 0.3, u.pos[2] + wrapD(c.z - u.pos[2])], [rand(-3, 3), rand(3, 8), rand(-3, 3)], rand(0.6, 1.2), 1, 2.2, 0.4, G0, 1, 1);
          else for (let k = 0; k < 8; k++) spawnP(0, [u.pos[0] + wrapD(c.x - u.pos[0]), gg + 0.3, u.pos[2] + wrapD(c.z - u.pos[2])], [rand(-3, 3), rand(0.5, 2), rand(-3, 3)], rand(0.8, 1.4), 1, 3, 1.5, -0.2, 0.8);
          if (!c.bounced && c.vy < -2.5) { c.vy = -c.vy * 0.36; c.bounced = true; c.roll = Math.PI * 0.4 * Math.sign(Math.sin(c.seed * 50)); if (wet) SFX.splash(vol); else SFX.thud(vol); }
          else { c.state = 5; c.t = 0; c.vy = 0; c.roll = 0; c.pitch = 0; c.flail = 0; }
        }
        break;
      }
      case 5: // dazed: wobble, then graze again
        c.t += dt; c.y = g;
        c.pitch = Math.sin(t * 12) * 0.08 * Math.max(0, 1 - c.t);
        c.roll = Math.sin(t * 9) * 0.06 * Math.max(0, 1 - c.t);
        if (c.t > 1.1) { c.state = 0; c.t = 0; c.dur = rand(4, 10); c.pitch = 0; c.roll = 0; }
        break;
    }
    if (c.state <= 2 || c.state === 5) {
      c.roll += (0 - c.roll) * expK(6, dt); c.flail = Math.max(0, c.flail - dt * 2);
      // startle when the saucer swoops low overhead
      if (c.state < 2 && d < 30 && u.agl < 45 && !beam && Math.random() < dt * 2) {
        c.state = 2; c.t = 0; c.dur = rand(1.5, 2.8);
        c.tx = c.x + (dx / (d || 1)) * 22; c.tz = c.z + (dz / (d || 1)) * 22;
        spawnP(7, [u.pos[0] + dx, c.y + 3.4, u.pos[2] + dz], [0, 1.2, 0], 1.0, 2.2, 2.2, 0, 0, 1);
      }
      c.moo -= dt;
      if (c.moo < 0) { c.moo = rand(8, 40); if (d < 140) SFX.moo(0.85 + Math.random() * 0.25, 0, clamp(1.2 - d / 140, 0.15, 1)); }
    }
  }
  UFO.lockCow = lock;
}
function abducted(c) {
  const u = UFO;
  u.abducted++;
  c.state = 7; c.t = rand(25, 45); c.scale = COW_SCALE; c.roll = 0; c.flail = 0;
  const p = [u.pos[0], u.pos[1] - 1.8, u.pos[2]];
  spawnP(6, p, [0, 0, 0], 0.35, 6, 20, 0, 0, 1);
  // a burst of stars off the dome where every camera can see it
  const top = vadd(u.pos, vscl(u.U, 4.2));
  spawnP(6, top, [0, 2, 0], 0.3, 3, 9, 0, 0, 1);
  for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2; spawnP(2, top, [Math.cos(a) * 10, rand(4, 11), Math.sin(a) * 10], 0.8, 1.8, 0.6, 1.6, 6, 1); }
  for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2; spawnP(2, p, [Math.cos(a) * 9, rand(-2, 2), Math.sin(a) * 9], 0.6, 1.4, 0.5, 1.5, 0, 1); }
  u.flashT = 0.32;
  UI.pops.push({ t: 0, n: u.abducted });
  SFX.score(u.abducted);
  HINT.bump();
}
function respawnCow(c) {
  const hd = WORLD.herds;
  for (let tries = 0; tries < 20; tries++) {
    const h = Math.floor(Math.random() * (hd.length / 3)) * 3;
    const d = Math.hypot(wrapD(hd[h] - UFO.pos[0]), wrapD(hd[h + 1] - UFO.pos[2]));
    if (d > 280 || tries === 19) { Object.assign(c, newCow(hd[h], hd[h + 1], h / 3)); return; }
  }
}
