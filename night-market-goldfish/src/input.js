
/* ================================ INPUT ================================
   Motion, two control styles:
   - SLIDE (default): sliding the phone left/right/forward/back moves the poi.
     DeviceMotion's linear acceleration is projected on the world-horizontal
     plane and integrated to a hand velocity, with zero-velocity resets
     whenever the phone is held still (so bias never makes the poi creep).
   - TILT: DeviceOrientation tilt -> poi velocity.
   Either way, moving the phone down / up ("press" / "lift") dips / scoops.
   Every channel is low-pass filtered (One-Euro), spikes are rejected, and
   tilt is derived from the gravity vector so it is gimbal-safe and works
   in any screen rotation.                                                 */
class OneEuro {
  constructor(minCutoff = 1.0, beta = 0.01, dCutoff = 1.0) { this.minCutoff = minCutoff; this.beta = beta; this.dCutoff = dCutoff; this.reset(); }
  reset() { this.x = null; this.dx = 0; this.t = 0; }
  static a(cutoff, dt) { const tau = 1 / (TAU * cutoff); return 1 / (1 + tau / dt); }
  filter(x, t) {
    if (this.x === null) { this.x = x; this.t = t; return x; }
    const dt = clamp(t - this.t, 1 / 240, 0.25); this.t = t;
    const dx = (x - this.x) / dt;
    this.dx += OneEuro.a(this.dCutoff, dt) * (dx - this.dx);
    const cutoff = this.minCutoff + this.beta * Math.abs(this.dx);
    this.x += OneEuro.a(cutoff, dt) * (x - this.x);
    return this.x;
  }
}

/* Where are we running? Phones only deliver motion data to a top-level HTTPS page:
   sandboxed previews / iframes, http:// and some local-file viewers get nothing. */
const Env = (() => {
  const mm = (q) => { try { return typeof matchMedia === 'function' && matchMedia(q).matches; } catch (e) { return false; } };
  let embedded = false;
  try { embedded = window.self !== window.top; } catch (e) { embedded = true; }
  const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1);
  // Chromium can tell us up front when this frame's permissions policy forbids the motion sensors
  let policyBlocked = false;
  try {
    const pol = document.permissionsPolicy || document.featurePolicy;
    if (pol && typeof pol.allowsFeature === 'function') policyBlocked = !pol.allowsFeature('accelerometer') || !pol.allowsFeature('gyroscope');
  } catch (e) { /* unknown -> find out from the event stream */ }
  return {
    policyBlocked,
    touch: mm('(pointer: coarse)') || (!mm('(hover: hover)') && (navigator.maxTouchPoints || 0) > 0),
    embedded, ios,
    secure: window.isSecureContext !== false,
    needsPermission: (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') ||
      (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function'),
  };
})();

const Sensors = {
  attached: false, oriSeen: false, motSeen: false, oriCount: 0, motCount: 0, lastOri: -9, lastMot: -9, lastRealOri: -9,
  lastRelOri: -9, nullOri: 0,
  pitch: 0, roll: 0, rawPitch: 0, rawRoll: 0, calP: 0, calR: 0, calibrated: false,
  fP: new OneEuro(1.1, 0.010, 1.0), fR: new OneEuro(1.1, 0.010, 1.0),
  accP: null, accR: null, hold: 0, spikes: 0, pitchRate: 0, prevP: null, prevT: 0,
  g: [0, 0, 0], gReady: false, vAcc: 0, vRaw: 0, lastNegT: -9, liftCool: 0, pressCool: 0, liftBlock: 0, pressBlock: 0,
  gSign: 1, gravTilt: false, signBad: 0,
  gestures: [], log: [], logOn: true, maxLog: 1200,
  LIFT_TH: 3.0, PRESS_TH: 2.3, RATE_LIFT: 115, RATE_PRESS: -120,
  // SLIDE state: hand velocity (m/s) on the world-horizontal plane as [right, forward (away from the player)]
  slideOn: true, sv: [0, 0], svPeak: [0, 0], still: 0, quiet: 0, segT: 0, aHs: 0, aUs: 0, aLP: [0, 0], aBias: [0, 0], atRest: false, upOri: null, upOriT: -9, linSrc: '', slideLog: [], aPrev: [0, 0],
  SL_STILL_A: 0.2, SL_STILL_W: 40, SL_STILL_T: 0.13,
  attach() {
    if (this.attached || Env.policyBlocked) return;
    this.attached = true;
    this._o = (e) => this.onOri(e, false); this._oa = (e) => this.onOri(e, true); this._m = (e) => this.onMot(e);
    window.addEventListener('deviceorientation', this._o, true);
    window.addEventListener('deviceorientationabsolute', this._oa, true);   // some Android builds only fire this one
    window.addEventListener('devicemotion', this._m, true);
  },
  reattach() {   // after an iOS permission grant, re-register so WebKit surely starts the sensors
    if (this.attached) {
      window.removeEventListener('deviceorientation', this._o, true);
      window.removeEventListener('deviceorientationabsolute', this._oa, true);
      window.removeEventListener('devicemotion', this._m, true);
      this.attached = false;
    }
    this.attach();
  },
  screenAngle() {
    let a = 0;
    if (screen.orientation && typeof screen.orientation.angle === 'number') a = screen.orientation.angle;
    else if (typeof window.orientation === 'number') a = window.orientation;
    return a * Math.PI / 180;
  },
  // gravity "down" vector in device coords  ->  screen-relative pitch/roll (deg).
  // roll = atan2(x, -z) is the true left/right tilt (== gamma in portrait), so it stays equally
  // sensitive however upright the phone is held; the clamp keeps it continuous near vertical.
  anglesFromDown(gx, gy, gz) {
    const a = this.screenAngle(), ca = Math.cos(a), sa = Math.sin(a);
    const sx = gx * ca - gy * sa, sy = gx * sa + gy * ca;
    return [Math.atan2(-sy, -gz) * 180 / Math.PI, Math.atan2(sx, Math.max(-gz, 0.28)) * 180 / Math.PI];
  },
  onOri(e, abs) {
    if (e.beta == null || e.gamma == null || !isFinite(e.beta) || !isFinite(e.gamma)) { this.nullOri++; return; }
    const t = nowS();
    if (abs) { if (t - this.lastRelOri < 0.5) return; } else this.lastRelOri = t;
    const b = e.beta * Math.PI / 180, gm = e.gamma * Math.PI / 180;
    this.upOri = [-Math.sin(gm) * Math.cos(b), Math.sin(b), Math.cos(gm) * Math.cos(b)]; this.upOriT = t;   // fused "up", device coords
    const [p, r] = this.anglesFromDown(Math.sin(gm) * Math.cos(b), -Math.sin(b), -Math.cos(gm) * Math.cos(b));
    this.gravTilt = false;
    this.lastRealOri = t;
    this.ingest(p, r, t, e);
  },
  ingest(pitch, roll, t, ev) {
    // spike rejection: a single sample jumping > 35deg is held back; accepted if it persists
    if (this.accP !== null) {
      const dp = Math.abs(wrapDeg(pitch - this.accP)), dr = Math.abs(roll - this.accR);
      if ((dp > 35 || dr > 35) && this.hold < 2) { this.hold++; this.spikes++; return; }
      pitch = this.accP + wrapDeg(pitch - this.accP);   // unwrap
    }
    this.hold = 0; this.accP = pitch; this.accR = roll;
    const fp = this.fP.filter(pitch, t), fr = this.fR.filter(roll, t);
    if (this.prevP !== null) {
      const dt = Math.max(0.008, t - this.prevT);
      this.pitchRate += ((fp - this.prevP) / dt - this.pitchRate) * 0.45;
    }
    this.prevP = fp; this.prevT = t;
    this.rawPitch = pitch; this.rawRoll = roll; this.pitch = fp; this.roll = fr;
    this.oriSeen = true; this.oriCount++; this.lastOri = t;
    if (this.logOn) { this.log.push([+t.toFixed(3), +pitch.toFixed(2), +roll.toFixed(2), +fp.toFixed(2), +fr.toFixed(2)]); if (this.log.length > this.maxLog) this.log.shift(); }
    // TILT style only: quick pitch nods as a secondary gesture channel ("rapid pitch-up" = scoop). With SLIDE the
    // phone's angle means nothing, so looking at the screen from another angle can never dip or scoop.
    if (!this.slideOn && this.calibrated && t > this.liftCool && this.pitchRate > this.RATE_LIFT) this.emit('lift', 6 + (this.pitchRate - this.RATE_LIFT) / 30, t, 'pitch');
    if (!this.slideOn && this.calibrated && t > this.pressCool && t > this.pressBlock && this.pitchRate < this.RATE_PRESS) this.emit('press', 4, t, 'pitch');
  },
  onMot(e) {
    const a = e.accelerationIncludingGravity;
    if (!a || a.x == null || !isFinite(a.x) || !isFinite(a.y) || !isFinite(a.z)) return;
    const t = nowS();
    const dt = clamp(this.lastMot > 0 ? t - this.lastMot : 1 / 60, 1 / 240, 0.1);
    this.lastMot = t; this.motSeen = true; this.motCount++;
    const ax = a.x, ay = a.y, az = a.z;
    if (Math.abs(ax) > 60 || Math.abs(ay) > 60 || Math.abs(az) > 60) return; // reject garbage
    if (!this.gReady) {
      this.g = [ax, ay, az]; this.gReady = true;
      // iOS reports accelerationIncludingGravity with inverted sign. A phone held normally (top edge up,
      // or lying face-up) reads +y/+z in W3C convention, so the sign of that reading reveals the convention.
      this.gSign = (ay + az * 0.3) >= 0 ? 1 : -1;
      return;
    }
    // gravity estimate: 0.45Hz low-pass
    const k = 1 - Math.exp(-dt * TAU * 0.45);
    const g = this.g;
    g[0] += (ax - g[0]) * k; g[1] += (ay - g[1]) * k; g[2] += (az - g[2]) * k;
    const gl = Math.hypot(g[0], g[1], g[2]) || 1;
    // keep the sign convention honest against the fused orientation (in case the first sample was taken in an odd pose)
    if (this.upOri && t - this.upOriT < 0.3) {
      const d = this.gSign * (g[0] * this.upOri[0] + g[1] * this.upOri[1] + g[2] * this.upOri[2]) / gl;
      this.signBad = d < -0.6 ? this.signBad + dt : 0;
      if (this.signBad > 0.5) { this.gSign = -this.gSign; this.signBad = 0; this.sv = [0, 0]; }
    }
    // integrate over real elapsed time: when the page is busy the browser drops motion samples, and each
    // remaining one then stands for more than the nominal `interval`
    this.updateSlide(e, ax, ay, az, g, gl, t, dt);
    // vertical linear acceleration (projected on gravity => sign-convention independent: iOS & Android agree)
    const v = ((ax - g[0]) * g[0] + (ay - g[1]) * g[1] + (az - g[2]) * g[2]) / gl;
    this.vRaw = v;
    this.vAcc += (clamp(v, -30, 30) - this.vAcc) * (1 - Math.exp(-dt * TAU * 8));
    if (this.vAcc < -1.6) this.lastNegT = t;
    if (this.calibrated) {
      // with SLIDE, a dip/scoop must be a mostly-vertical move, so a brisk slide that dips a little doesn't count
      const vert = !this.slideOn || Math.abs(this.aUs) > 0.75 * this.aHs;
      if (vert && this.vAcc > this.LIFT_TH && t > this.liftCool && t > this.liftBlock && t - this.lastNegT > 0.16) this.emit('lift', this.vAcc, t, 'accel');
      if (vert && this.vAcc < -this.PRESS_TH && t > this.pressCool && t > this.pressBlock) { this.emit('press', -this.vAcc, t, 'accel'); this.liftBlock = t + 0.38; }
    }
    // fallback tilt source when the device sends motion but no orientation events
    if (t - this.lastRealOri > 0.8) {
      const sg = this.gSign;
      this.gravTilt = true;
      const [p, r] = this.anglesFromDown(-sg * g[0] / gl, -sg * g[1] / gl, -sg * g[2] / gl);
      this.ingest(p, r, t, null);
    }
  },
  /* SLIDE: linear acceleration -> world-horizontal hand velocity (zero-velocity updates when still) */
  updateSlide(e, ax, ay, az, g, gl, t, dt) {
    const sg = this.gSign, acc = e.acceleration;
    let lx, ly, lz, ux, uy, uz;
    if (acc && acc.x != null && isFinite(acc.x) && isFinite(acc.y) && isFinite(acc.z)) {
      // the OS already split gravity off; both fields share one sign convention, so gSign fixes iOS and Android alike
      lx = sg * acc.x; ly = sg * acc.y; lz = sg * acc.z;
      ux = sg * (ax - acc.x); uy = sg * (ay - acc.y); uz = sg * (az - acc.z);
      this.linSrc = 'os';
    } else {
      // no linear acceleration from the OS: remove gravity using the fused orientation (or the low-passed gravity)
      const fresh = this.upOri && t - this.upOriT < 0.3, u = fresh ? this.upOri : [sg * g[0] / gl, sg * g[1] / gl, sg * g[2] / gl];
      ux = u[0]; uy = u[1]; uz = u[2];
      const gm = clamp(gl, 9.3, 10.3);   // |g| from the low-pass, kept sane while it settles
      lx = sg * ax - gm * ux; ly = sg * ay - gm * uy; lz = sg * az - gm * uz;
      this.linSrc = fresh ? 'ori' : 'lp';
    }
    const ul = Math.hypot(ux, uy, uz); if (!(ul > 1e-3)) return;
    ux /= ul; uy /= ul; uz /= ul;
    // world-horizontal frame in device coords: right = the screen's right edge flattened, forward = up x right
    const sa = this.screenAngle(), sx = Math.cos(sa), sy = -Math.sin(sa), kk = sx * ux + sy * uy;
    let rx = sx - kk * ux, ry = sy - kk * uy, rz = -kk * uz;
    const rl = Math.hypot(rx, ry, rz);
    if (rl < 0.35) { this.sv[0] = this.sv[1] = 0; return; }   // phone on its side: no sensible horizontal frame
    rx /= rl; ry /= rl; rz /= rl;
    const fx = uy * rz - uz * ry, fy = uz * rx - ux * rz, fz = ux * ry - uy * rx;
    const aU = lx * ux + ly * uy + lz * uz, rr = e.rotationRate, w = rr ? Math.hypot(rr.alpha || 0, rr.beta || 0, rr.gamma || 0) : 0;
    let aR = lx * rx + ly * ry + lz * rz, aF = lx * fx + ly * fy + lz * fz;
    // sensors leak a little gravity into "linear" acceleration (a constant offset): learn it while the phone is
    // quiet and take it out, so even a sloppy sensor can't make a resting net creep
    // (only learnt when the phone is known to rest, or after a full second without a real push - never mid-slide)
    const ab = this.aBias;
    if ((this.atRest || this.quiet > 1.0) && !(w > this.SL_STILL_W)) {
      const kb = 1 - Math.exp(-dt * TAU * 0.25);
      ab[0] += (aR - ab[0]) * kb; ab[1] += (aF - ab[1]) * kb;
      const bl = Math.hypot(ab[0], ab[1]); if (bl > 0.6) { ab[0] *= 0.6 / bl; ab[1] *= 0.6 / bl; }
    }
    aR -= ab[0]; aF -= ab[1];
    const ah = Math.hypot(aR, aF), sm = 1 - Math.exp(-dt * TAU * 6);
    this.aHs += (ah - this.aHs) * sm; this.aUs += (aU - this.aUs) * sm;
    // still = no *sustained* horizontal acceleration and hardly any rotation for a moment -> velocity is exactly zero.
    // Judged on a 3 Hz low-pass so the 8-12 Hz tremor of a hand-held phone doesn't hide that it is at rest.
    const kl = 1 - Math.exp(-dt * TAU * 3), al = this.aLP;
    al[0] += (aR - al[0]) * kl; al[1] += (aF - al[1]) * kl;
    const alm = Math.hypot(al[0], al[1]);
    if (alm < this.SL_STILL_A && !(w > this.SL_STILL_W)) this.still += dt; else this.still = 0;
    this.quiet = alm < 0.45 ? this.quiet + dt : 0;   // no deliberate push (a slide's push is well above this)
    const vertical = Math.abs(aU) > 1.2 && Math.abs(aU) > 1.3 * ah;   // a dip/scoop jab, not a slide
    const spin = this.linSrc !== 'os' && w > 70;                       // derived linear acc is unreliable mid-rotation
    const pr = this.aPrev; this.aPrev = [aR, aF];
    // A hand gliding at steady speed has ~zero acceleration too, so the faster it was just going, the longer it must
    // stay quiet before we call it stopped (a slow 1 s slide survives its quiet middle; a stop is still caught fast)
    const needStill = clamp(this.SL_STILL_T + 0.8 * Math.hypot(this.sv[0], this.sv[1]), this.SL_STILL_T, 0.4);
    this.atRest = this.still >= needStill;
    if (this.atRest) { this.sv[0] = 0; this.sv[1] = 0; this.svPeak[0] = 0; this.svPeak[1] = 0; this.segT = 0; }
    else if (!vertical && !spin) {
      // trapezoid rule: stays accurate when a busy page only gets every 2nd or 3rd motion sample
      this.sv[0] += (aR + pr[0]) * 0.5 * dt; this.sv[1] += (aF + pr[1]) * 0.5 * dt; this.segT += dt;
      // safety nets: a long stretch with no real push, or an endless "slide", bleeds the velocity away
      if (this.quiet > 0.45 || this.segT > 2.0) { const d = Math.exp(-dt * 4); this.sv[0] *= d; this.sv[1] *= d; }
    }
    const sp = Math.hypot(this.sv[0], this.sv[1]);
    if (sp > 1.6) { this.sv[0] *= 1.6 / sp; this.sv[1] *= 1.6 / sp; }
    if (sp > Math.hypot(this.svPeak[0], this.svPeak[1])) { this.svPeak[0] = this.sv[0]; this.svPeak[1] = this.sv[1]; }
    if (this.logOn) { this.slideLog.push([+t.toFixed(3), +aR.toFixed(3), +aF.toFixed(3), +aU.toFixed(3), +this.sv[0].toFixed(3), +this.sv[1].toFixed(3), this.still >= needStill ? 1 : 0]); if (this.slideLog.length > this.maxLog) this.slideLog.shift(); }
  },
  // hand velocity for the poi (m/s): x = right, z = toward the player (screen-down)
  slideVel() {
    if (!this.calibrated) return { x: 0, z: 0, mag: 0 };
    let r = this.sv[0], f = this.sv[1];
    const pk = this.svPeak, pl = Math.hypot(pk[0], pk[1]);
    // swallow the small backwards overshoot as a move brakes (it would nudge the poi back)
    if (pl > 0.05 && r * pk[0] + f * pk[1] < 0 && Math.hypot(r, f) < 0.4 * pl) { r = 0; f = 0; }
    const s = Math.hypot(r, f), dead = 0.025, k = s > dead ? (s - dead) / s : 0;
    return { x: r * k, z: -f * k, mag: s * k };
  },
  resetSlide() { this.sv = [0, 0]; this.svPeak = [0, 0]; this.still = 0; this.quiet = 0; this.segT = 0; this.aLP = [0, 0]; },   // keeps the learned bias
  emit(type, mag, t, src) {
    if (type === 'lift') { this.liftCool = t + 0.6; this.pressBlock = t + 0.45; } else this.pressCool = t + 0.55;
    this.gestures.push({ type, mag, t, src });
    if (this.gestures.length > 8) this.gestures.shift();
  },
  takeGesture(type) {
    const i = this.gestures.findIndex((g) => g.type === type && nowS() - g.t < 0.5);
    if (i < 0) return null;
    const g = this.gestures[i]; this.gestures.splice(i, 1); return g;
  },
  clearGestures() { this.gestures.length = 0; },
  calibrate() {
    this.calP = this.pitch; this.calR = this.roll; this.calibrated = true;
    this.clearGestures(); this.resetSlide();
    const t = nowS(); this.liftCool = t + 0.5; this.pressCool = t + 0.5;
  },
  live() { return this.oriSeen && nowS() - this.lastOri < 1.5; },
  // shaped, dead-zoned tilt in [-1,1]: x = right, z = toward player (screen-down)
  tilt() {
    if (!this.calibrated) return { x: 0, z: 0, mag: 0 };
    const shape = (d, dead, full) => { const a = Math.abs(d); if (a < dead) return 0; const s = Math.min(1, (a - dead) / (full - dead)); return Math.sign(d) * Math.pow(s, 1.25); };
    const x = shape(this.roll - this.calR, 1.5, 13), z = shape(wrapDeg(this.pitch - this.calP), 1.5, 12);
    return { x, z, mag: Math.hypot(x, z) };
  },
  rawTilt() { return { x: clamp((this.roll - this.calR) / 20, -1, 1), z: clamp(wrapDeg(this.pitch - this.calP) / 20, -1, 1) }; },
};

async function requestMotionPermission() {
  // Must be invoked synchronously from a user gesture (iOS 13+).
  const reqs = [];
  try {
    if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') reqs.push(DeviceOrientationEvent.requestPermission());
    if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') reqs.push(DeviceMotionEvent.requestPermission());
  } catch (e) { return 'denied'; }
  if (!reqs.length) return 'not-required';
  try {
    const res = await Promise.all(reqs.map((p) => p.catch(() => 'denied')));
    return res.every((r) => r === 'granted') ? 'granted' : 'denied';
  } catch (e) { return 'denied'; }
}

// lock: 'up' = ignore this finger until it lifts, 'move' = ignore a parked mouse until it moves (set by AR aim taps)
const Pointer = { sx: -1, sy: -1, down: false, inside: false, world: null, moved: 0, lastT: 0, type: 'mouse', lock: false, lockAt: [0, 0] };
const Keys = {
  down: {}, tx: 0, tz: 0,
  update(dt) {
    const d = this.down;
    const x = (d.ArrowRight || d.KeyD ? 1 : 0) - (d.ArrowLeft || d.KeyA ? 1 : 0);
    const z = (d.ArrowDown || d.KeyS ? 1 : 0) - (d.ArrowUp || d.KeyW ? 1 : 0);
    this.tx = damp(this.tx, x * 0.75, 6, dt); this.tz = damp(this.tz, z * 0.75, 6, dt);
    if (Math.abs(this.tx) < 0.01) this.tx = 0; if (Math.abs(this.tz) < 0.01) this.tz = 0;
  },
  active() { return this.tx !== 0 || this.tz !== 0; },
};
