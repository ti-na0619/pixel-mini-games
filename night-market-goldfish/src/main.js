
/* ================================ BOOT ================================ */
(function boot() {
  const stage = document.getElementById('stage');
  const glc = document.getElementById('gl'), uic = document.getElementById('ui');
  UI.init(uic);
  let R = null;
  try { R = new Renderer(glc); } catch (e) { UI.err = 'WEBGL2 IS NOT AVAILABLE ON THIS BROWSER. TRY A RECENT CHROME / SAFARI / FIREFOX.'; console.warn(e); }
  G.init();

  /* ---- pixel-perfect layout: integer device-pixel scale, ~340-360 rows tall ---- */
  function layout() {
    const dpr = window.devicePixelRatio || 1;
    const vw = window.innerWidth, vh = window.innerHeight;
    const dw = Math.max(1, Math.round(vw * dpr)), dh = Math.max(1, Math.round(vh * dpr));
    const ps = Math.max(1, Math.round(dh / 352));
    const H = Math.max(200, Math.floor(dh / ps));
    let W = Math.floor(dw / ps);
    W = clamp(W, 120, Math.round(H * 0.62));
    const cssW = W * ps / dpr, cssH = H * ps / dpr;
    const left = Math.round((dw - W * ps) / 2) / dpr, top = Math.round((dh - H * ps) / 2) / dpr;
    stage.style.left = left + 'px'; stage.style.top = top + 'px';
    stage.style.width = cssW + 'px'; stage.style.height = cssH + 'px';
    for (const c of [glc, uic]) { c.style.width = cssW + 'px'; c.style.height = cssH + 'px'; }
    G.W = W; G.H = H; G.pixelScale = ps;
    if (R) R.resize(W, H);
    UI.resize(W, H);
    G.updateCamera(0.016);
  }
  layout();
  window.addEventListener('resize', layout);
  window.addEventListener('orientationchange', () => setTimeout(layout, 120));
  if (window.visualViewport) window.visualViewport.addEventListener('resize', layout);

  /* ---- asset generation (Web Worker) + fonts ---- */
  let assetsDone = false, fontsDone = false;
  const bootT = nowS();
  UI.loadFonts().then(() => { fontsDone = true; });
  startAssetGen({
    seed: 20261128, tw: 128, th: 250, poolW: POOL.W, poolL: POOL.L, hose: HOSE_FLOOR,
    causN: 64, causF: 16, causP: 160, causRef: 0.045, causLo: 0.85, causHi: 1.7,
  }, (p, l) => { UI.loading.p = Math.max(UI.loading.p, p * 0.96); UI.loading.events.push([p * 0.96, l]); })
    .then((a) => { if (R) R.setAssets(a); assetsDone = true; G.assetPath = a.how; UI.loading.events.push([0.97, 'PIXEL FONTS'], [0.995, 'READY!']); });

  /* ---- input wiring ---- */
  const toLocal = (e) => { const r = uic.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * G.W, (e.clientY - r.top) / r.height * G.H]; };
  uic.addEventListener('pointerdown', (e) => {
    const [x, y] = toLocal(e);
    Pointer.sx = x; Pointer.sy = y; Pointer.inside = true; Pointer.type = e.pointerType || 'mouse';
    const b = UI.hit(x, y);
    if (b) { UI.pressed = b.id; return; }
    if (G.state === 'play' && G.poi && G.poi.state === 'aim') {
      // AR overview: this tap picks the spot. The same finger must lift before it can steer the net.
      // A mouse stays parked until it is moved again, so the net doesn't drift toward a resting cursor.
      if ((e.button === 0 || e.pointerType !== 'mouse') && G.pickAim(x, y)) {
        Pointer.lock = e.pointerType === 'mouse' ? 'move' : 'up'; Pointer.lockAt = [x, y];
        if (Pointer.lock === 'up') Pointer.inside = false;
      }
      return;
    }
    if (G.state === 'play' && G.mode === 'pointer' && (e.button === 0 || e.pointerType !== 'mouse')) {
      Pointer.down = true;
      try { uic.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ }
    }
  });
  uic.addEventListener('pointermove', (e) => {
    const [x, y] = toLocal(e); Pointer.sx = x; Pointer.sy = y; Pointer.type = e.pointerType || Pointer.type;
    if (Pointer.lock === 'move' && Math.hypot(x - Pointer.lockAt[0], y - Pointer.lockAt[1]) > 4) Pointer.lock = false;
    if (Pointer.lock !== 'up') Pointer.inside = true;
  });
  const up = (e) => { Pointer.down = false; if (Pointer.lock === 'up') Pointer.lock = false; UI.pressed = null; if (e.pointerType === 'touch') Pointer.inside = false; };
  uic.addEventListener('pointerup', up);
  uic.addEventListener('pointercancel', up);
  uic.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && !Pointer.down) Pointer.inside = false; });
  uic.addEventListener('click', (e) => { const [x, y] = toLocal(e); const b = UI.hit(x, y); if (b) UI.action(b.id); });
  uic.addEventListener('contextmenu', (e) => e.preventDefault());
  window.addEventListener('keydown', (e) => {
    Keys.down[e.code] = true;
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
    if (e.repeat) return;
    if ((e.code === 'Enter' || e.code === 'Space') && (G.state === 'title' || (G.state === 'results' && G.stateT > 0.8))) G.startGame();
    else if ((e.code === 'Enter' || e.code === 'Space') && G.state === 'play' && G.poi && G.poi.state === 'aim') {
      const m = Pointer.inside && Pointer.type === 'mouse' && Pointer.sx >= 0;
      if (G.pickAim(m ? Pointer.sx : G.W * 0.5, m ? Pointer.sy : G.H * 0.45) && m) { Pointer.lock = 'move'; Pointer.lockAt = [Pointer.sx, Pointer.sy]; }
    }
    if (e.code === 'KeyZ' || e.code === 'Escape') G.zoomOut();
    if (e.code === 'KeyV' && G.state === 'title') UI.action('view');
    if (e.code === 'KeyC' && G.state === 'title') UI.action('ctrl');
    if (e.code === 'KeyM') UI.action('mute');
    if (e.code === 'KeyR') G.recenter();
  });
  window.addEventListener('keyup', (e) => { Keys.down[e.code] = false; });
  window.addEventListener('blur', () => { Keys.down = {}; Pointer.down = false; });
  document.addEventListener('visibilitychange', () => {
    if (!Sfx.ctx) return;
    if (document.hidden) Sfx.ctx.suspend().catch(() => {});
    else if (!Sfx.muted) Sfx.ctx.resume().catch(() => {});
  });
  if (R) {
    glc.addEventListener('webglcontextlost', (e) => { e.preventDefault(); UI.err = 'GRAPHICS CONTEXT LOST - TAP TO RELOAD'; uic.addEventListener('click', () => location.reload(), { once: true }); });
  }

  /* ---- main loop ---- */
  let last = performance.now(), fpsAcc = 0, fpsN = 0;
  G.fps = 60;
  function frame(ts) {
    requestAnimationFrame(frame);
    let dt = (ts - last) / 1000; last = ts;
    if (!(dt > 0)) dt = 1 / 60;
    dt = Math.min(dt, 0.05);
    if (window.__GF && __GF.paused) dt = 0;   // test hook: freeze the simulation, keep rendering
    fpsAcc += dt; fpsN++;
    if (fpsAcc > 0.5) { G.fps = Math.round(fpsN / fpsAcc); fpsAcc = 0; fpsN = 0; }
    if (G.state === 'loading') {
      if (assetsDone) UI.loading.p = 1;
      if (assetsDone && (fontsDone || nowS() - bootT > 4) && UI.loading.shown >= 0.999 && nowS() - bootT > 0.9) { G.setState('title'); G.fade = 1; }
    }
    G.update(dt);
    if (window.__GF && __GF.noRender) return;   // test hook: keep the main thread free so sensor events arrive at phone rates
    if (R && R.assets && G.state !== 'loading') R.render();
    UI.draw(dt);
  }
  requestAnimationFrame(frame);

  /* ---- debug / test hooks ---- */
  window.__GF = {
    G, Sensors, Pointer, Keys, UI, Sfx, POOL, SPECIES, AR, renderer: () => R,
    stats() {
      const P = G.poi;
      return { state: G.state, mode: G.mode, view: G.view, ctrl: G.ctrl, cu: +G.cu.toFixed(3), fps: G.fps, W: G.W, H: G.H, fish: G.fish.length, score: G.score, total: G.total, netsUsed: G.netsUsed,
        poi: P ? { state: P.state, D: +P.D.toFixed(3), wet: +P.wet.toFixed(3), x: +P.x.toFixed(3), y: +P.y.toFixed(3), z: +P.z.toFixed(3), speed: +P.speed.toFixed(3), caught: P.caught.length, tear: +P.tear.toFixed(3) } : null,
        sensors: { ori: Sensors.oriCount, mot: Sensors.motCount, cal: Sensors.calibrated, pitch: +Sensors.pitch.toFixed(2), roll: +Sensors.roll.toFixed(2), vAcc: +Sensors.vAcc.toFixed(2), spikes: Sensors.spikes, tilt: Sensors.tilt(),
          slide: { sv: Sensors.sv.map((v) => +v.toFixed(3)), src: Sensors.linSrc, gSign: Sensors.gSign } },
        assets: G.assetPath, fonts: UI.fonts };
    },
  };
})();
</script>
</body>
</html>
