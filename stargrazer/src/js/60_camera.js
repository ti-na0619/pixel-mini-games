// ===========================================================================
// Cameras: 0 top-down (north up), 1 chase, 2 dome cockpit; ~1 s blended swaps
// ===========================================================================
const VIEW_NAMES = ['TOP-DOWN', 'CHASE', 'DOME'];
const CAM = {
  view: 1, fromView: 1, tr: 1, from: null,
  pos: [0, 160, 0], r: [1, 0, 0], u: [0, 1, 0], b: [0, 0, 1], f: [0, 0, -1], fovY: 58 * DEG,
  cy: 0, cp: 0, cr: 0, lead: [0, 0], cockpitVis: 0, cv: 0, init: false, topH: 110, beamK: 0,
};
const FOV = [50 * DEG, 58 * DEG, 72 * DEG];
const TOP_TILT = 22 * DEG;
const SHAKE = { amt: 0 };
function fovFor(v) {
  const a = VIEWPORT.UW / Math.max(1, VIEWPORT.UH);
  const base = FOV[v];
  return a >= 1 ? base : 2 * Math.atan(Math.tan(base / 2) / Math.sqrt(a));
}
function rollAxes(r, u, ang) {
  const c = Math.cos(ang), s = Math.sin(ang);
  return { r: vsub(vscl(r, c), vscl(u, s)), u: vadd(vscl(u, c), vscl(r, s)) };
}
function viewPose(v) {
  const p = UFO;
  if (v === 0) {
    const tl = TOP_TILT, b = [0, Math.cos(tl), Math.sin(tl)], u = [0, Math.sin(tl), -Math.cos(tl)];
    const tgt = [p.pos[0] + CAM.lead[0], p.pos[1] - Math.min(p.agl, 60) * 0.35, p.pos[2] + CAM.lead[1]];
    const pos = vmad(tgt, b, CAM.topH);
    return { pos, q: quatFromAxes([1, 0, 0], u, b), fov: fovFor(0) };
  }
  if (v === 1) {
    const f = [Math.sin(CAM.cy) * Math.cos(CAM.cp), Math.sin(CAM.cp), -Math.cos(CAM.cy) * Math.cos(CAM.cp)];
    // while beaming, pull back and look down the column so the cows in it stay in frame
    const kb = CAM.beamK;
    const pos = vadd(vmad(p.pos, f, -28 - 7 * kb), [0, 6 + 6 * kb, 0]);
    const g = surfAt(pos[0], pos[2]);
    if (pos[1] < g + 3) pos[1] = g + 3;
    const look = vlerp(vadd(vmad(p.pos, f, 32), [0, -1, 0]), vadd(vmad(p.pos, f, 5), [0, -Math.min(p.beamLen, 90) * 0.5, 0]), kb);
    const b = vnorm(vsub(pos, look));
    const r = vnorm(vcross([0, 1, 0], b));
    const u = vcross(b, r);
    const ro = rollAxes(r, u, CAM.cr);
    return { pos, q: quatFromAxes(ro.r, ro.u, b), fov: fovFor(1) };
  }
  // dome seat: body axes without the hull spin, gaze tipped slightly down
  const e = EYE;
  const pos = vadd(p.pos, vadd(vadd(vscl(p.R, e[0]), vscl(p.U, e[1])), vscl(p.F, e[2])));
  const dn = -9 * DEG, c = Math.cos(dn), s = Math.sin(dn);
  const F = vadd(vscl(p.F, c), vscl(p.U, s)), U = vsub(vscl(p.U, c), vscl(p.F, s));
  return { pos, q: quatFromAxes(p.R, U, vscl(F, -1)), fov: fovFor(2) };
}
function setView(v) {
  v = ((v % 3) + 3) % 3;
  if (v === CAM.view && CAM.tr >= 1) return;
  CAM.from = { off: vsub(CAM.pos, UFO.pos), q: quatFromAxes(CAM.r, CAM.u, CAM.b), fov: CAM.fovY };
  CAM.fromView = CAM.view;
  CAM.view = v; CAM.tr = 0;
  if (v === 0) UFO.holdAgl = clamp(UFO.agl, 22, 60);
  SFX.blip();
  HINT.setView(v);
}
function updateCamera(dt) {
  const p = UFO;
  const k = expK(2.4, dt);
  if (!CAM.init) { CAM.cy = p.hdg; CAM.cp = -0.07; CAM.cr = 0; CAM.init = true; }
  CAM.cy += wrapPi(p.hdg - CAM.cy) * k;
  CAM.cp += (-0.07 + clamp(p.vs * 0.012, -0.25, 0.25) - CAM.cp) * k;
  CAM.cr += (p.tiltR * 0.45 - CAM.cr) * expK(2.2, dt);
  const leadT = [p.vel[0] * 0.5, p.vel[2] * 0.5];
  CAM.lead[0] += (leadT[0] - CAM.lead[0]) * expK(1.6, dt);
  CAM.lead[1] += (leadT[1] - CAM.lead[1]) * expK(1.6, dt);
  CAM.topH += (92 + clamp(p.agl - 25, 0, 240) * 0.3 - CAM.topH) * expK(2, dt);
  CAM.beamK += ((p.beamAmt > 0.3 && !p.tooHigh ? 1 : 0) - CAM.beamK) * expK(1.6, dt);

  const tgt = viewPose(CAM.view);
  let pos = tgt.pos, q = tgt.q, fov = tgt.fov;
  if (CAM.tr < 1 && CAM.from) {
    CAM.tr = Math.min(1, CAM.tr + dt / 1.0);
    const e = easeIO(CAM.tr);
    pos = vlerp(vadd(p.pos, CAM.from.off), pos, e);
    q = qslerp(CAM.from.q, q, e);
    fov = lerp(CAM.from.fov, fov, e);
  }
  const ax = axesFromQuat(q);
  SHAKE.amt = Math.max(0, SHAKE.amt - dt * 1.8);
  const sh = SHAKE.amt * SHAKE.amt * 0.8 + (CAM.view === 2 ? p.boostAmt * 0.04 : 0);
  if (sh > 0.001) pos = vadd(pos, [rand(-sh, sh), rand(-sh, sh), rand(-sh, sh)]);
  CAM.pos = pos; CAM.r = vnorm(ax.r); CAM.u = vnorm(ax.u); CAM.b = vnorm(ax.b); CAM.f = vscl(CAM.b, -1); CAM.fovY = fov;
  CAM.cv = clamp(CAM.cv + clamp((CAM.view === 2 ? 1 : 0) - CAM.cv, -dt, dt), 0, 1);
  CAM.cockpitVis = easeIO(CAM.cv);
}
// world direction -> UI pixel coordinates (UI canvas covers the same area)
function projectDir(d) {
  const z = vdot(d, CAM.f);
  if (z <= 1e-4) return null;
  const tanY = Math.tan(CAM.fovY / 2), tanX = tanY * VIEWPORT.W / VIEWPORT.H;
  const nx = vdot(d, CAM.r) / z / tanX, ny = vdot(d, CAM.u) / z / tanY;
  return [(nx + 1) * VIEWPORT.UW / 2, (1 - ny) * VIEWPORT.UH / 2];
}
const projectPoint = p => projectDir(vsub(p, CAM.pos));
function screenToPlane(sx, sy, y) {
  const W = VIEWPORT.UW, H = VIEWPORT.UH;
  const tanY = Math.tan(CAM.fovY / 2), tanX = tanY * VIEWPORT.W / VIEWPORT.H;
  const nx = (sx + 0.5) / W * 2 - 1, ny = 1 - (sy + 0.5) / H * 2;
  const d = vnorm(vadd(CAM.f, vadd(vscl(CAM.r, nx * tanX), vscl(CAM.u, ny * tanY))));
  if (d[1] > -1e-3) return null;
  const t = (y - CAM.pos[1]) / d[1];
  if (t < 0) return null;
  return [CAM.pos[0] + d[0] * t, CAM.pos[2] + d[2] * t];
}
