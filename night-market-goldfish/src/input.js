
/* ================================ INPUT ================================
   Motion: DeviceOrientation (tilt -> poi velocity) + DeviceMotion
   (accelerationIncludingGravity -> vertical "lift"/"press" gestures).
   Tilting only ever moves the poi; dipping and scooping are vertical moves
   of the whole phone, so the two can't be mixed up.
   Every channel is low-pass filtered (One-Euro), spikes are rejected, and
   tilt is derived from the gravity vector so it is gimbal-safe and works
   in any screen rotation.                                                 */

/* Feel parameters live here, not in the code (Sakurai #046). Open the game with ?tune to change them live on a
   phone; the panel saves them in localStorage (they then apply to normal play too) and can copy them as JSON. */
const TUNE_DEFAULTS = {
  tiltDead: 1.5,      // deg of tilt ignored around level
  tiltFullX: 13,      // deg of left/right tilt for full speed
  tiltFullZ: 12,      // deg of forward/back tilt for full speed
  tiltCurve: 1.25,    // response curve (1 = linear, higher = finer control near level)
  speedAR: 0.34,      // m/s above water in the AR close-up
  speedClassic: 0.42, // m/s above water in the classic overhead view
  speedUnder: 0.24,   // m/s under water
  dipPush: 2.3,       // m/s^2 downward push that dips the poi
  scoopLift: 3.0,     // m/s^2 upward lift that scoops
  deepDip: 12,        // cm: pushing down again under water sinks the net this deep (0 = off)
};
const TUNE = Object.assign({}, TUNE_DEFAULTS);
try {
  const saved = JSON.parse(localStorage.getItem('nmgs_tune') || 'null');
  if (saved) for (const k in TUNE_DEFAULTS) if (typeof saved[k] === 'number' && isFinite(saved[k])) TUNE[k] = saved[k];
} catch (e) { /* private mode */ }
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
  g: [0, 0, 0], gReady: false, vAcc: 0, vRaw: 0, lastNegT: -9, lastPosT: -9, liftCool: 0, pressCool: 0, liftBlock: 0, pressBlock: 0,
  gSign: 1, gravTilt: false,
  gestures: [], log: [], logOn: true, maxLog: 1200,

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
    // (no gestures from tilting: a quick tilt to steer used to read as a dip or a scoop)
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
    // vertical linear acceleration (projected on gravity => sign-convention independent: iOS & Android agree)
    const v = ((ax - g[0]) * g[0] + (ay - g[1]) * g[1] + (az - g[2]) * g[2]) / gl;
    this.vRaw = v;
    this.vAcc += (clamp(v, -30, 30) - this.vAcc) * (1 - Math.exp(-dt * TAU * 8));
    if (this.vAcc < -1.6) this.lastNegT = t;
    if (this.vAcc > 1.6) this.lastPosT = t;
    if (this.calibrated) {
      if (this.vAcc > TUNE.scoopLift && t > this.liftCool && t > this.liftBlock && t - this.lastNegT > 0.16) this.emit('lift', this.vAcc, t, 'accel');
      // a push = a downward jolt that isn't the braking of an upward move (a soft lift that missed the scoop
      // threshold must not turn into a deeper dip)
      if (this.vAcc < -TUNE.dipPush && t > this.pressCool && t > this.pressBlock && t - this.lastPosT > 0.16) { this.emit('press', -this.vAcc, t, 'accel'); this.liftBlock = t + 0.38; }
    }
    // fallback tilt source when the device sends motion but no orientation events
    if (t - this.lastRealOri > 0.8) {
      const sg = this.gSign;
      this.gravTilt = true;
      const [p, r] = this.anglesFromDown(-sg * g[0] / gl, -sg * g[1] / gl, -sg * g[2] / gl);
      this.ingest(p, r, t, null);
    }
  },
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
    this.clearGestures();
    const t = nowS(); this.liftCool = t + 0.5; this.pressCool = t + 0.5;
  },
  live() { return this.oriSeen && nowS() - this.lastOri < 1.5; },
  // shaped, dead-zoned tilt in [-1,1]: x = right, z = toward player (screen-down)
  tilt() {
    if (!this.calibrated) return { x: 0, z: 0, mag: 0 };
    const shape = (d, dead, full) => { const a = Math.abs(d); if (a < dead) return 0; const s = Math.min(1, (a - dead) / Math.max(0.5, full - dead)); return Math.sign(d) * Math.pow(s, TUNE.tiltCurve); };
    const x = shape(this.roll - this.calR, TUNE.tiltDead, TUNE.tiltFullX), z = shape(wrapDeg(this.pitch - this.calP), TUNE.tiltDead, TUNE.tiltFullZ);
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
