// ===========================================================================
// Boot, title card, hint bar, main loop
// ===========================================================================
const GAME = { state: 'loading', last: 0, simT: 0, fps: 60, frames: 0, errors: 0, paused: false, lift: 0 };
const $ = id => document.getElementById(id);
const HINT = {
  sig: '', flashT: 0,
  init() {
    if (INPUT.touch) $('hint-keys').innerHTML = '<span><b>DRAG</b> fly</span><span><b>DASH</b> spin</span><span><b>BOOST</b> hold</span><span><b>BEAM</b> hold</span>';
  },
  setView(v) { const e = $('vname'); if (e) e.textContent = VIEW_NAMES[v]; },
  bump() { this.flashT = 0.7; },
  tick(dt) {
    this.flashT = Math.max(0, this.flashT - dt);
    const u = UFO, pct = Math.round(u.energy * 100);
    const st = u.depleted ? 'RECHARGING' : u.beamOn ? (u.tooHigh ? 'TOO HIGH' : 'ACTIVE') : pct >= 100 ? 'READY' : 'CHARGING';
    const sig = u.abducted + '|' + pct + '|' + st + '|' + (this.flashT > 0);
    if (sig === this.sig) return;
    this.sig = sig;
    $('cows').textContent = String(u.abducted).padStart(3, '0');
    $('nrgfill').style.width = pct + '%';
    $('nrgtxt').textContent = st;
    const bar = $('nrg');
    bar.classList.toggle('low', u.energy < 0.25);
    bar.classList.toggle('act', u.beamOn);
    $('hint').classList.toggle('flash', this.flashT > 0);
  },
};

function toggleSound() {
  const on = SFX.toggle();
  const b = $('snd');
  b.textContent = on ? 'SOUND ON' : 'SOUND OFF';
  b.classList.toggle('on', !!on);
}
function startGame() {
  if (GAME.state !== 'ready') return;
  GAME.state = 'play';
  $('title').classList.add('gone');
  $('hint').classList.remove('hidden');
  if (INPUT.touch) $('touch').classList.remove('hidden');
  document.body.classList.add('playing');
  CTRL.mode = 'auto';
  HINT.setView(CAM.view);
  // first flight: a short training pops up once the title has faded away
  if (QS.has('tutorial') || !TUT.wasSeen()) setTimeout(() => { if (GAME.state === 'play' && !TUT.active) TUT.start(); }, 1300);
}
function showError(msg) {
  $('load').innerHTML = '<div class="err">' + msg.replace(/</g, '&lt;').replace(/\n/g, '<br>') + '</div>';
  console.error(msg);
}

function step(dt) {
  GAME.simT += dt;
  updateControls(dt);
  updateUfo(dt, GAME.simT);
  updateTrails(dt, GAME.simT);
  updateCamera(dt);
  updateCows(dt, GAME.simT);
  updateParticles(dt);
  ENV.cloudOff[0] += ENV.wind[0] * dt; ENV.cloudOff[1] += ENV.wind[1] * dt;
  if (ENV.cloudOff[0] > TILE) ENV.cloudOff[0] -= TILE;
  if (ENV.cloudOff[1] > TILE) ENV.cloudOff[1] -= TILE;
  SFX.update(dt, CAM.cockpitVis > 0.5);
  HINT.tick(dt);
  TUT.update(dt);
  if (INPUT.touch) {
    // keep the on-screen buttons clear of the instrument panel
    const lift = Math.round(CAM.cockpitVis * UI.PH * VIEWPORT.base / VIEWPORT.dpr);
    if (lift !== GAME.lift) { GAME.lift = lift; $('touch').style.transform = 'translateY(' + (-lift) + 'px)'; }
  }
}

function loop(ts) {
  requestAnimationFrame(loop);
  const t = ts / 1000;
  const raw = GAME.last ? t - GAME.last : 1 / 60;
  GAME.last = t;
  if (GAME.state === 'loading' || GAME.state === 'error') return;
  const dt = Math.min(raw, 0.05);
  GAME.fps += (1 / Math.max(raw, 1e-3) - GAME.fps) * 0.05;
  try {
    if (!GAME.paused) step(dt);
    renderFrame(GAME.simT);
    drawUI(dt, GAME.simT);
    perfTick(raw);
    GAME.frames++;
  } catch (e) {
    GAME.errors++;
    if (GAME.errors < 4) console.error(e);
  }
}

function placeUfo(x, z, hdg, agl) {
  const u = UFO;
  u.pos = [x, surfAt(x, z) + agl, z]; u.hdg = hdg; u.vel = [0, 0, 0]; u.prevVel = [0, 0, 0];
  u.turnRate = 0; u.holdAgl = clamp(agl, 8, 260);
  CAM.init = false; TRAIL.count = 0;
}

// title-card saucer, drawn pixel by pixel; its rim lamps chase until the game starts
function drawLogo(t) {
  const c = $('logo');
  if (!c) return;
  const W = 48, H = 26, b = new PixBuf(W, H), cx = 23.5;
  // beam glow below
  for (let y = 16; y < H; y++) { const w = 2 + (y - 16) * 0.75; b.dm = 0.62 - (y - 16) * 0.05; b.rect(Math.round(cx - w), y, Math.round(w * 2 + 1), 1, y % 3 === (t | 0) % 3 ? UC.T6 : UC.T4); }
  b.dm = 1;
  // glass dome with two seats inside
  for (let y = 1; y <= 10; y++) for (let x = 12; x <= 36; x++) {
    const dx = (x + 0.5 - cx - 0.5) / 8.6, dy = (y + 0.5 - 10.5) / 9;
    if (dx * dx + dy * dy > 1 || y > 9) continue;
    b.px(x, y, dx < -0.25 && dy < -0.45 ? UC.T6 : dx > 0.45 || dy > -0.1 ? UC.T3 : UC.T4);
  }
  b.rect(19, 7, 2, 3, UC.T1); b.rect(27, 7, 2, 3, UC.T1); b.rect(18, 6, 4, 1, UC.T2); b.rect(26, 6, 4, 1, UC.T2);
  b.px(16, 3, UC.WHT); b.px(15, 4, UC.WHT);
  // hull
  for (let y = 8; y <= 16; y++) for (let x = 0; x < W; x++) {
    const dx = (x + 0.5 - cx - 0.5) / 22.5, dy = (y + 0.5 - 12.2) / 4.4;
    if (dx * dx + dy * dy > 1) continue;
    b.px(x, y, dy < -0.35 ? (dx < -0.3 ? UC.S1 : UC.S2) : dy < 0.3 ? UC.S2 : UC.S3);
  }
  b.rect(4, 12, 40, 1, UC.S4);
  const lamps = [UC.MAG, UC.CYN, UC.AMB], ph = Math.floor(t * 6);
  for (let k = 0; k < 9; k++) { const x = 6 + k * 4.5 | 0; b.rect(x, 13, 2, 1, (k + ph) % 3 === 0 ? UC.WHT : lamps[k % 3]); }
  b.rect(19, 16, 10, 1, UC.T5); b.rect(21, 17, 6, 1, UC.T6);
  b.outline(UC.K0);
  c.getContext('2d').putImageData(b.img, 0, 0);
}

function boot() {
  if (!gl) { GAME.state = 'error'; showError('This toy needs WebGL2.\nTry a current Chrome, Edge, Firefox or Safari.'); return; }
  try {
    VIEWPORT.onResize.push(uiLayout);
    applySize();
    initRender();
  } catch (e) { GAME.state = 'error'; showError(String(e.message || e)); return; }
  addEventListener('resize', applySize);
  cvs.addEventListener('webglcontextlost', e => {
    e.preventDefault(); GAME.state = 'error';
    $('title').classList.remove('gone');
    showError('The graphics context was lost. Reload the page to fly again.');
  });
  cvs.addEventListener('webglcontextrestored', () => location.reload());
  bindTouchButtons();
  HINT.init();
  $('snd').addEventListener('click', e => { e.stopPropagation(); toggleSound(); e.currentTarget.blur(); });
  $('tut-skip').addEventListener('click', e => { e.stopPropagation(); TUT.skip(); e.currentTarget.blur(); });
  $('tut-skip').addEventListener('mousedown', e => { e.stopPropagation(); e.preventDefault(); });
  $('snd').addEventListener('mousedown', e => { e.stopPropagation(); e.preventDefault(); });
  $('snd').addEventListener('keydown', e => { if (e.key === ' ') e.preventDefault(); });
  if (INPUT.touch) {
    document.body.classList.add('touch');
    $('go').textContent = 'TAP TO BEGIN';
  }
  drawLogo(0);
  const logoT = setInterval(() => { if (GAME.state === 'play') { clearInterval(logoT); return; } drawLogo(performance.now() / 1000); }, 120);
  const seed = QS.has('seed') ? (+QS.get('seed') | 0) : (Math.random() * 1e9) | 0;
  WORLD.seed = seed;
  const t0 = performance.now();
  startGeneration(seed, (p, label) => {
    $('fill').style.width = Math.round(p * 100) + '%';
    $('ltxt').textContent = label + ' ' + Math.round(p * 100) + '%';
  }, r => {
    try {
      uploadWorld(r);
      spawnCows();
      const st = findStart();
      placeUfo(st.x, st.z, st.hdg, 150);
      GAME.genMs = performance.now() - t0;
      $('fill').style.width = '100%';
      $('load').classList.add('hidden');
      $('go').classList.remove('hidden');
      GAME.state = 'ready';
      for (let i = 0; i < 30; i++) step(1 / 60);   // settle cameras before the first frame
    } catch (e) { GAME.state = 'error'; showError(String(e.message || e)); }
  }, e => { GAME.state = 'error'; showError('Terrain generation failed: ' + (e.message || e)); });
  requestAnimationFrame(loop);
}

// small hook for automated testing / tinkering from the console
window.__dw = {
  get state() { return GAME.state; }, get fps() { return GAME.fps; }, get errors() { return GAME.errors; },
  UFO, CAM, COWS, VIEWPORT, CTRL, INPUT, GAME, WORLD, PERF,
  start: () => startGame(), view: v => setView(v), dash: () => startDash(), TUT,
  beam: (on = true) => { INPUT.right = on; }, boost: (on = true) => { INPUT.touchBoost = on; },
  pose(o) {
    const u = UFO;
    const x = o.x !== undefined ? o.x : u.pos[0], z = o.z !== undefined ? o.z : u.pos[2];
    placeUfo(x, z, o.hdg !== undefined ? o.hdg * DEG : u.hdg, o.agl !== undefined ? o.agl : u.agl);
  },
  herds: () => Array.from(WORLD.herds),
  findPath(x0, z0) {   // nearest dirt-path texel (debug)
    const D = WORLD.detail; let best = null, bd = 1e9;
    for (let j = 0; j < TN; j += 2) for (let i = 0; i < TN; i += 2) {
      const k = (j * TN + i) * 4;
      if (Math.abs(D[k + 2] - 128) > 6) continue;
      const x = (i + 0.5) * TEXEL, z = (j + 0.5) * TEXEL, d = Math.hypot(wrapD(x - x0), wrapD(z - z0));
      if (d < bd) { bd = d; best = [x, z]; }
    }
    return best;
  },
  cowNear: (x, z) => { let b = null, bd = 1e9; for (const c of COWS) { if (c.state > 2) continue; const d = Math.hypot(wrapD(c.x - x), wrapD(c.z - z)); if (d < bd) { bd = d; b = c; } } return b; },
  step: (n, dt = 1 / 60) => { for (let i = 0; i < n; i++) step(dt); },
  frame: () => { renderFrame(GAME.simT); drawUI(1 / 60, GAME.simT); },
  pause: (on = true) => { GAME.paused = on; },
  hAt, surfAt, particles: () => PN,
  radarD: () => COWS.map(c => { const dx = wrapD(c.x - UFO.pos[0]), dz = wrapD(c.z - UFO.pos[2]); return [Math.hypot(dx, dz) | 0, c.state]; }).filter(v => v[0] < 600),
  radar: () => ({ sweep: +UI.sweep.toFixed(2), t: +GAME.simT.toFixed(2), ages: [...UI.blips.values()].map(v => +(GAME.simT - v).toFixed(2)) }),
  pick(sx, sy) {   // UI-pixel -> terrain hit (debug)
    const W = VIEWPORT.UW, H = VIEWPORT.UH, tanY = Math.tan(CAM.fovY / 2), tanX = tanY * VIEWPORT.W / VIEWPORT.H;
    const nx = (sx + 0.5) / W * 2 - 1, ny = 1 - (sy + 0.5) / H * 2;
    const d = vnorm(vadd(CAM.f, vadd(vscl(CAM.r, nx * tanX), vscl(CAM.u, ny * tanY))));
    const hit = rayTerrain(CAM.pos, d, 6000);
    return hit && { hit: hit.map(v => +v.toFixed(1)), h: +hAt(hit[0], hit[2]).toFixed(3) };
  },
  horizonRow: () => { const d = [Math.sin(UFO.hdg), 0, -Math.cos(UFO.hdg)]; const p = projectDir(d); return p && p[1]; },
  setLevel: l => { VIEWPORT.level = l; applySize(); },
};

boot();
