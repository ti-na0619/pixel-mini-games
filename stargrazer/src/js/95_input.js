// ===========================================================================
// Input: mouse (left and right buttons chord freely), keyboard, touch buttons
// ===========================================================================
const INPUT = {
  mx: -1, my: -1, hasMouse: false, left: false, leftT: 0, right: false, keys: {}, touch: IS_TOUCH,
  stick: null, stickId: null, touchBeam: false, touchBoost: false, holdMs: 210, wasBoost: false,
};
function toInternal(clientX, clientY) {
  const r = ucvs.getBoundingClientRect();
  return [(clientX - r.left) / r.width * VIEWPORT.UW, (clientY - r.top) / r.height * VIEWPORT.UH];
}
function takeControl() { if (GAME.state === 'play') CTRL.mode = 'player'; }

function updateControls(dt) {
  const W = VIEWPORT.UW, H = VIEWPORT.UH, k = INPUT.keys, u = UFO;
  const now = performance.now();
  u.boost = (INPUT.left && now - INPUT.leftT > INPUT.holdMs) || !!k.Shift || INPUT.touchBoost;
  if (u.boost && !INPUT.wasBoost) SFX.boost();
  INPUT.wasBoost = u.boost;
  CTRL.beamKey = !!(k.f || k.e);
  const kx = (k.ArrowRight || k.d ? 1 : 0) - (k.ArrowLeft || k.a ? 1 : 0);
  const ky = (k.ArrowDown || k.s ? 1 : 0) - (k.ArrowUp || k.w ? 1 : 0);
  const kv = (k.q || k.PageUp ? 1 : 0) - (k.z || k.c || k.PageDown ? 1 : 0);
  if (kv) u.holdAgl = clamp(u.holdAgl + kv * 30 * dt, 8, 260);
  const shape = v => { const a = Math.abs(v); return a < 0.05 ? 0 : Math.sign(v) * Math.pow(Math.min(1, (a - 0.05) / 0.95), 1.3); };
  let sx = 0, sy = 0, top = null;
  if (INPUT.stick) {
    const R = Math.min(W, H) * 0.18;
    sx = clamp((INPUT.stick.x - INPUT.stick.x0) / R, -1, 1); sy = clamp((INPUT.stick.y - INPUT.stick.y0) / R, -1, 1);
    // top-down touch: the thumb pushes the saucer like a joystick, north up
    if (CAM.view === 0) top = [u.pos[0] + sx * 70, u.pos[2] + sy * 70];
  } else if (INPUT.hasMouse && INPUT.mx >= 0) {
    const R = Math.min(W, H) * 0.42;
    sx = (INPUT.mx - W / 2) / R; sy = (INPUT.my - H / 2) / R;
    // top-down mouse: fly to the patch of ground under the cursor
    if (CAM.view === 0) top = screenToPlane(INPUT.mx, INPUT.my, u.ground);
  }
  if (kx || ky) {
    sx = kx; sy = ky;
    if (CAM.view === 0) top = [u.pos[0] + kx * 60, u.pos[2] + ky * 60];
  }
  CTRL.stick = [shape(clamp(sx, -1, 1)), shape(clamp(sy, -1, 1))];
  CTRL.topTarget = top;
  if (CAM.view !== 0 && kv) CTRL.stick[1] = -kv;
}

// ---- mouse ---------------------------------------------------------------------
const fromTouch = e => e.sourceCapabilities && e.sourceCapabilities.firesTouchEvents;
addEventListener('mousemove', e => {
  if (fromTouch(e)) return;
  const [x, y] = toInternal(e.clientX, e.clientY);
  if (INPUT.hasMouse && Math.hypot(x - INPUT.mx, y - INPUT.my) > 0.5) takeControl();
  INPUT.mx = x; INPUT.my = y; INPUT.hasMouse = true;
  // a button released outside the window never sent its mouseup
  if (!(e.buttons & 1)) INPUT.left = false;
  if (!(e.buttons & 2)) INPUT.right = false;
});
addEventListener('mousedown', e => {
  if (e.target.closest && e.target.closest('button')) return;
  if (fromTouch(e)) return;
  INPUT.hasMouse = true;
  if (GAME.state !== 'play') { if (e.button === 0) startGame(); return; }
  if (e.button === 0) { INPUT.left = true; INPUT.leftT = performance.now(); }
  else if (e.button === 2) { INPUT.right = true; takeControl(); }
  e.preventDefault();
});
addEventListener('mouseup', e => {
  if (e.button === 0 && INPUT.left) {
    if (performance.now() - INPUT.leftT < INPUT.holdMs && GAME.state === 'play') { takeControl(); startDash(); }
    INPUT.left = false;
  } else if (e.button === 2) INPUT.right = false;
});
addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('mouseleave', () => { if (GAME.state === 'play' && !INPUT.touch) { CTRL.mode = 'auto'; INPUT.mx = -1; } });
addEventListener('blur', () => {
  INPUT.left = false; INPUT.right = false; INPUT.keys = {}; INPUT.touchBeam = false; INPUT.touchBoost = false; INPUT.stick = null; INPUT.stickId = null;
  document.querySelectorAll('#touch button.on').forEach(b => b.classList.remove('on'));
});
addEventListener('wheel', e => {
  if (GAME.state === 'play' && CAM.view === 0) UFO.holdAgl = clamp(UFO.holdAgl - Math.sign(e.deltaY) * 8, 8, 260);
}, { passive: true });

// ---- keyboard ------------------------------------------------------------------
addEventListener('keydown', e => {
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (k === ' ' || k.startsWith('Arrow') || k === 'PageUp' || k === 'PageDown') e.preventDefault();
  if (GAME.state !== 'play') { if (GAME.state === 'ready' && (k === ' ' || k === 'Enter')) startGame(); return; }
  if (e.repeat) { INPUT.keys[k] = true; return; }
  INPUT.keys[k] = true;
  if (k === 'Escape') { TUT.skip(); return; }
  if (k === ' ') setView(CAM.view + 1);
  else if (k === 'r') { takeControl(); startDash(); }
  else if (k === 'm') toggleSound();
  else if (k === '1' || k === '2' || k === '3') setView(+k - 1);
  if (k.startsWith('Arrow') || 'wasdqzcfe'.includes(k) || k === 'Shift') CTRL.mode = 'player';
});
addEventListener('keyup', e => { const k = e.key.length === 1 ? e.key.toLowerCase() : e.key; INPUT.keys[k] = false; if (k === 'Shift') INPUT.keys.Shift = false; });

// ---- touch ---------------------------------------------------------------------
// the title card covers the canvas, so touch/pen taps on it start the game here
addEventListener('pointerdown', e => {
  if (e.pointerType === 'mouse' || GAME.state !== 'ready') return;
  if (e.target.closest && e.target.closest('#snd')) return;
  INPUT.touch = true; INPUT.hasMouse = false;
  document.body.classList.add('touch');
  startGame();
});
cvs.addEventListener('pointerdown', e => {
  if (e.pointerType === 'mouse') return;
  INPUT.touch = true; INPUT.hasMouse = false;
  document.body.classList.add('touch');
  if (GAME.state !== 'play') { startGame(); return; }
  if (INPUT.stickId === null) {
    const [x, y] = toInternal(e.clientX, e.clientY);
    INPUT.stickId = e.pointerId; INPUT.stick = { x0: x, y0: y, x, y };
    CTRL.mode = 'player';
    try { cvs.setPointerCapture(e.pointerId); } catch (_) {}
  }
  e.preventDefault();
});
cvs.addEventListener('pointermove', e => {
  if (e.pointerId !== INPUT.stickId || !INPUT.stick) return;
  const [x, y] = toInternal(e.clientX, e.clientY);
  INPUT.stick.x = x; INPUT.stick.y = y;
});
const endStick = e => { if (e.pointerId === INPUT.stickId) { INPUT.stickId = null; INPUT.stick = null; } };
cvs.addEventListener('pointerup', endStick);
cvs.addEventListener('pointercancel', endStick);

function bindTouchButtons() {
  document.querySelectorAll('#touch button').forEach(btn => {
    const act = btn.dataset.k;
    btn.addEventListener('pointerdown', e => {
      e.preventDefault(); e.stopPropagation();
      btn.classList.add('on');
      if (GAME.state !== 'play') startGame();
      CTRL.mode = 'player';
      if (act === 'beam') INPUT.touchBeam = true;
      else if (act === 'boost') INPUT.touchBoost = true;
      else if (act === 'dash') startDash();
      else if (act === 'view') setView(CAM.view + 1);
      try { btn.setPointerCapture(e.pointerId); } catch (_) {}
    });
    const up = () => {
      btn.classList.remove('on');
      if (act === 'beam') INPUT.touchBeam = false;
      if (act === 'boost') INPUT.touchBoost = false;
    };
    btn.addEventListener('pointerup', up); btn.addEventListener('pointercancel', up); btn.addEventListener('lostpointercapture', up);
    btn.addEventListener('contextmenu', e => e.preventDefault());
  });
}
