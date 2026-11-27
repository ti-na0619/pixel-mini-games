// ===========================================================================
// First-flight training. Pops up once, a moment after the very first start:
//   1 STEER   2 CLIMB & DIVE   3 TRACTOR BEAM (catch a cow)   4 DASH   5 CAMERAS
// Skippable (SKIP / Esc); finishing or skipping is remembered in localStorage.
// ===========================================================================
const TUT_KEY = 'stargrazer.training.v1';

function tutNearestCow() {
  let best = null, bd = 1e9;
  for (const c of COWS) {
    if (c.state > 2) continue;
    const d = Math.hypot(wrapD(c.x - UFO.pos[0]), wrapD(c.z - UFO.pos[2]));
    if (d < bd) { bd = d; best = c; }
  }
  return best;
}

const TUT_STEPS = [
  {
    stage: 'FLIGHT', title: 'STEER',
    text: () => CAM.view === 0
      ? (INPUT.touch ? 'Drag towards where you want to go. The saucer follows your thumb.' : 'Point the mouse where you want to go. The saucer follows the cursor.')
      : (INPUT.touch ? 'Drag left or right to turn the saucer.' : 'Move the mouse left or right of the screen centre to turn.'),
    init(d) { d.acc = 0; d.last = UFO.hdg; },
    tick(d) {
      let dh = UFO.hdg - d.last;
      dh -= Math.round(dh / (Math.PI * 2)) * Math.PI * 2;
      d.last = UFO.hdg;
      if (CTRL.mode === 'player') d.acc += Math.abs(dh);
      d.hint = CTRL.mode === 'auto' ? (INPUT.touch ? 'Touch the screen and drag.' : 'Move the mouse to take the controls.') : 'Keep turning...';
      return d.acc / (180 * DEG);
    },
  },
  {
    stage: 'FLIGHT', title: 'CLIMB & DIVE',
    text: () => CAM.view === 0
      ? (INPUT.touch ? 'Up here the saucer settles to herding height by itself.' : 'Mouse wheel or Q / Z changes height. Get below 60 m.')
      : (INPUT.touch ? 'Drag up to climb, down to dive. Get below 60 m.' : 'Mouse above centre climbs, below centre dives. Get below 60 m.'),
    init(d) { d.a0 = Math.max(UFO.agl, 75); },
    tick(d) {
      d.hint = 'HEIGHT ' + Math.round(UFO.agl) + ' M';
      return UFO.agl < 60 ? 1 : clamp((d.a0 - UFO.agl) / (d.a0 - 60), 0, 0.97);
    },
  },
  {
    stage: 'CATCH A COW', title: 'TRACTOR BEAM',
    text: () => INPUT.touch
      ? 'Fly over a cow and hold BEAM. Keep it in the light until the hatch swallows it.'
      : 'Fly over a cow, then hold RIGHT-CLICK (or F). Keep it in the light until the hatch swallows it.',
    init(d) { d.a0 = UFO.abducted; d.re = 0; },
    tick(d, dt) {
      const u = UFO;
      if (u.abducted > d.a0) { TUT.guide = null; return 1; }
      let ride = null;
      for (const c of COWS) if ((c.state === 3 || c.state === 6) && (!ride || c.y > ride.y)) ride = c;
      if (ride) {
        TUT.guide = null;
        const g = surfAt(ride.x, ride.z), top = u.pos[1] - 1.6;
        d.hint = ride.state === 6 ? 'Into the hatch...' : 'Hold on and stay over it. Fly off and it drops!';
        return 0.5 + 0.48 * clamp((ride.y - g) / Math.max(1, top - g), 0, 1);
      }
      d.re -= dt;
      if (d.re <= 0 || !TUT.guide || TUT.guide.state > 2) { TUT.guide = tutNearestCow(); d.re = 0.6; }
      const c = TUT.guide;
      if (!c) { d.hint = 'Looking for cows...'; return 0; }
      const dist = Math.hypot(wrapD(c.x - u.pos[0]), wrapD(c.z - u.pos[2]));
      const held = INPUT.right || CTRL.beamKey || INPUT.touchBeam;
      if (u.depleted) d.hint = 'Beam recharging. Wait for the energy bar.';
      else if (u.agl > 88) d.hint = 'Too high: the beam only reaches 90 m. Dive!';
      else if (dist > u.beamR * 1.8) d.hint = 'Follow the yellow arrow: ' + Math.round(dist) + ' m to go.';
      else if (!held) d.hint = 'Close enough! Hold ' + (INPUT.touch ? 'BEAM' : 'RIGHT-CLICK or F') + ' and the saucer hovers in.';
      else d.hint = 'Keep the cow inside the circle of light...';
      return 0.45 * clamp(1 - (dist - u.beamR * 1.8) / 280, 0, 1);
    },
  },
  {
    stage: 'MOVES', title: 'DASH',
    text: () => INPUT.touch
      ? 'Tap DASH for a spinning sidestep. Hold BOOST for overdrive.'
      : 'Click for a spinning sidestep. Hold the left button for overdrive.',
    init(d) { d.n0 = UFO.dashCount; d.od = 0; },
    tick(d, dt) {
      if (UFO.boostAmt > 0.6) d.od += dt;
      const dash = UFO.dashCount > d.n0, od = d.od > 0.8;
      d.checks = [['SPIN DASH', dash], ['OVERDRIVE', od]];
      d.hint = !dash ? (INPUT.touch ? 'Tap DASH.' : 'Click once, quickly.') : !od ? (INPUT.touch ? 'Now hold BOOST.' : 'Now press and hold the left button.') : '';
      return (dash ? 0.5 : 0) + Math.min(0.5, d.od / 0.8 * 0.5);
    },
  },
  {
    stage: 'MOVES', title: 'CAMERAS',
    text: () => INPUT.touch ? 'Tap VIEW to cycle the three cameras.' : 'Press SPACE to cycle the three cameras.',
    init(d) { d.seen = new Set([CAM.view]); },
    tick(d) {
      d.seen.add(CAM.view);
      d.checks = [['TOP-DOWN', d.seen.has(0)], ['CHASE', d.seen.has(1)], ['DOME', d.seen.has(2)]];
      d.hint = '';
      return d.seen.size >= 3 && CAM.tr >= 1 ? 1 : (d.seen.size - 1) / 2 * 0.95;
    },
  },
];

const TUT = {
  active: false, i: 0, d: null, okT: 0, endT: 0, guide: null, sig: '',
  wasSeen() { try { return localStorage.getItem(TUT_KEY) === 'done'; } catch (e) { return false; } },
  remember() { try { localStorage.setItem(TUT_KEY, 'done'); } catch (e) { /* private mode: show again next time */ } },
  start() {
    if (GAME.state !== 'play') return;
    this.active = true; this.i = 0; this.endT = 0;
    const el = $('tut');
    el.classList.remove('hidden', 'ok', 'end', 'pop');
    void el.offsetWidth;                 // restart the pop-in animation
    el.classList.add('pop');
    this.begin();
  },
  begin() {
    this.d = { hint: '', checks: null };
    this.okT = 0; this.sig = ''; this.guide = null;
    TUT_STEPS[this.i].init(this.d);
    if (this.i > 0) { const el = $('tut'); el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }
  },
  skip() {
    if (!this.active) return;
    this.active = false; this.guide = null; this.remember();
    $('tut').classList.add('hidden');
    SFX.click();
  },
  complete() {
    this.active = false; this.guide = null; this.remember(); this.endT = 4.5;
    SFX.score(5);
    const el = $('tut');
    el.classList.remove('ok'); el.classList.add('end');
    $('tut-step').textContent = 'TRAINING COMPLETE';
    $('tut-title').textContent = 'ALL CLEAR!';
    $('tut-text').textContent = "You're cleared for the night shift. Happy grazing!";
    $('tut-fill').style.width = '100%';
    $('tut-sub').textContent = '';
    $('tut-checks').innerHTML = '';
  },
  update(dt) {
    if (this.endT > 0) { this.endT -= dt; if (this.endT <= 0) $('tut').classList.add('hidden'); return; }
    if (!this.active) return;
    const s = TUT_STEPS[this.i], d = this.d;
    if (this.okT > 0) {
      this.okT -= dt;
      if (this.okT <= 0) {
        if (++this.i >= TUT_STEPS.length) { this.complete(); return; }
        this.begin();
        this.render(0, false);
        return;
      }
      this.render(1, true);
      return;
    }
    const p = Math.min(1, s.tick(d, dt));
    if (p >= 1) { this.okT = 1.1; this.guide = null; SFX.blip(); }
    this.render(p, p >= 1);
  },
  render(p, ok) {
    const s = TUT_STEPS[this.i], d = this.d;
    const text = s.text();
    const sig = [this.i, ok, Math.round(p * 60), d.hint, text, d.checks ? d.checks.map(c => +c[1]).join('') : ''].join('|');
    if (sig === this.sig) return;
    this.sig = sig;
    $('tut-step').textContent = 'TRAINING ' + (this.i + 1) + '/' + TUT_STEPS.length + ' · ' + s.stage;
    $('tut-title').textContent = ok ? 'NICE!' : s.title;
    $('tut-text').textContent = text;
    $('tut-fill').style.width = Math.round(p * 100) + '%';
    $('tut-sub').textContent = ok ? '' : (d.hint || '');
    $('tut-checks').innerHTML = d.checks ? d.checks.map(([n, on]) => '<span class="ck' + (on ? ' on' : '') + '"><i></i>' + n + '</span>').join('') : '';
    $('tut').classList.toggle('ok', ok);
  },
};

// yellow guide arrow to the cow the training points at: bobbing over it when it's
// on screen, pinned to the screen edge and pointing the way when it isn't
function drawTutGuide(b, t) {
  const c = TUT.guide;
  if (!c || c.state > 2) return;
  const W = VIEWPORT.UW, H = VIEWPORT.UH;
  const top = 26, bottom = H - (CAM.cockpitVis > 0.5 ? UI.PH : 0) - 12;
  const wp = cowWorld(c);
  const dist = Math.round(Math.hypot(wp[0] - UFO.pos[0], wp[2] - UFO.pos[2]));
  const col = (t * 3 | 0) % 2 ? UC.YEL : UC.AMBL;
  const label = (x, y, s) => { for (const [dx, dy] of [[1, 1], [-1, 0], [1, 0], [0, -1], [0, 1]]) b.text(s, x + dx, y + dy, UC.K0, 1); b.text(s, x, y, col, 1); };
  b.dm = 1;
  const p = projectPoint([wp[0], wp[1] + 3.4 * COW_SCALE, wp[2]]);
  if (p && p[0] > 10 && p[0] < W - 10 && p[1] > top + 16 && p[1] < bottom) {
    const x = Math.round(p[0]), y = Math.round(p[1]) - 3 + Math.round(Math.sin(t * 7) * 2);
    for (const [ox, oy, cc] of [[1, 1, UC.K0], [-1, 0, UC.K0], [1, 0, UC.K0], [0, -1, UC.K0], [0, 0, col]]) {
      b.rect(x - 1 + ox, y - 10 + oy, 3, 6, cc);
      for (let k = 0; k < 4; k++) b.rect(x - 3 + k + ox, y - 4 + k + oy, 7 - 2 * k, 1, cc);
    }
    label(x + 1, y - 18, dist + 'M');
    return;
  }
  // off screen: direction in camera space, clamped to a box inside the view
  const v = vsub(wp, CAM.pos);
  const sx = vdot(v, CAM.r), sy = -vdot(v, CAM.u);
  const a = Math.atan2(Math.abs(sx) + Math.abs(sy) < 1e-6 ? 1 : sy, sx);
  const cx = W / 2, cy = (top + bottom) / 2, rx = W / 2 - 16, ry = (bottom - top) / 2 - 12;
  const ca = Math.cos(a), sa = Math.sin(a);
  const k = Math.min(Math.abs(ca) > 1e-4 ? rx / Math.abs(ca) : 1e9, Math.abs(sa) > 1e-4 ? ry / Math.abs(sa) : 1e9);
  const x = cx + ca * k, y = cy + sa * k;
  // a slim arrowhead plus a stubby shaft, so the direction reads at a glance
  const tip = [x + ca * 8, y + sa * 8], l = [x - ca * 4 - sa * 4.5, y - sa * 4 + ca * 4.5], r = [x - ca * 4 + sa * 4.5, y - sa * 4 - ca * 4.5];
  const s0 = [x - ca * 3 - sa * 1.6, y - sa * 3 + ca * 1.6], s1 = [x - ca * 3 + sa * 1.6, y - sa * 3 - ca * 1.6];
  const s2 = [x - ca * 11 + sa * 1.6, y - sa * 11 - ca * 1.6], s3 = [x - ca * 11 - sa * 1.6, y - sa * 11 + ca * 1.6];
  const tri = (P0, P1, P2, cc) => {
    const x0 = Math.floor(Math.min(P0[0], P1[0], P2[0])), x1 = Math.ceil(Math.max(P0[0], P1[0], P2[0]));
    const y0 = Math.floor(Math.min(P0[1], P1[1], P2[1])), y1 = Math.ceil(Math.max(P0[1], P1[1], P2[1]));
    const e = (A, B, X, Y) => (B[0] - A[0]) * (Y - A[1]) - (B[1] - A[1]) * (X - A[0]);
    for (let yy = y0; yy <= y1; yy++) for (let xx = x0; xx <= x1; xx++) {
      const X = xx + 0.5, Y = yy + 0.5, e0 = e(P0, P1, X, Y), e1 = e(P1, P2, X, Y), e2 = e(P2, P0, X, Y);
      if ((e0 >= 0 && e1 >= 0 && e2 >= 0) || (e0 <= 0 && e1 <= 0 && e2 <= 0)) b.px(xx, yy, cc);
    }
  };
  const grow = (P, s) => [P[0] + (P[0] - x) * s, P[1] + (P[1] - y) * s];
  const out = P => [P[0] + Math.sign(P[0] - x) * 1, P[1] + Math.sign(P[1] - y) * 1];
  tri(grow(tip, 0.3), grow(l, 0.3), grow(r, 0.3), UC.K0);
  tri(out(s0), out(s1), out(s2), UC.K0); tri(out(s0), out(s2), out(s3), UC.K0);
  tri(s0, s1, s2, col); tri(s0, s2, s3, col);
  tri(tip, l, r, col);
  label(Math.round(x - ca * 20) + 1, Math.round(y - sa * 20) - 2, dist + 'M');
}
