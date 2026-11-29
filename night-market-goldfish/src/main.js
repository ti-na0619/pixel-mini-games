
/* ================================ BOOT ================================ */
(function boot() {
  const stage = document.getElementById('stage');
  const glc = document.getElementById('gl'), uic = document.getElementById('ui');
  UI.init(uic);
  let R = null;
  try { R = new Renderer(glc); } catch (e) { UI.err = say('WEBGL2 IS NOT AVAILABLE ON THIS BROWSER. TRY A RECENT CHROME / SAFARI / FIREFOX.', '這個瀏覽器不支援 WebGL2，請改用新版的 Chrome、Safari 或 Firefox。'); console.warn(e); }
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
    if (e.code === 'KeyZ' || e.code === 'Escape') { if (!G.zoomOut() && e.code === 'KeyZ') G.zoomBackIn(); }
    if (e.code === 'KeyV' && G.state === 'title') UI.action('view');
    if (e.code === 'KeyL' && G.state === 'title') UI.action('lang');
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
    glc.addEventListener('webglcontextlost', (e) => { e.preventDefault(); UI.err = say('GRAPHICS CONTEXT LOST - TAP TO RELOAD', '畫面出錯了，點一下重新載入'); uic.addEventListener('click', () => location.reload(), { once: true }); });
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

  /* ---- ?tune: live feel-tuning panel for real phones (Sakurai #046 / #193) ---- */
  if (/[?&]tune(=|&|$)/.test(location.search)) setupTunePanel();

  /* ---- debug / test hooks ---- */
  window.__GF = {
    G, Sensors, Pointer, Keys, UI, Sfx, POOL, SPECIES, AR, renderer: () => R,
    stats() {
      const P = G.poi;
      return { state: G.state, mode: G.mode, view: G.view, cu: +G.cu.toFixed(3), fps: G.fps, W: G.W, H: G.H, fish: G.fish.length, score: G.score, total: G.total, netsUsed: G.netsUsed,
        poi: P ? { state: P.state, D: +P.D.toFixed(3), wet: +P.wet.toFixed(3), x: +P.x.toFixed(3), y: +P.y.toFixed(3), z: +P.z.toFixed(3), speed: +P.speed.toFixed(3), caught: P.caught.length, tear: +P.tear.toFixed(3) } : null,
        sensors: { ori: Sensors.oriCount, mot: Sensors.motCount, cal: Sensors.calibrated, pitch: +Sensors.pitch.toFixed(2), roll: +Sensors.roll.toFixed(2), vAcc: +Sensors.vAcc.toFixed(2), spikes: Sensors.spikes, tilt: Sensors.tilt() },
        assets: G.assetPath, fonts: UI.fonts };
    },
  };
})();

function setupTunePanel() {
  const SPEC = [
    ['tiltDead', '傾斜死區（度）', 0, 6, 0.1],
    ['tiltFullX', '左右傾斜到全速（度）', 4, 30, 0.5],
    ['tiltFullZ', '前後傾斜到全速（度）', 4, 30, 0.5],
    ['tiltCurve', '傾斜曲線（1 = 線性，越大越細膩）', 0.6, 2.5, 0.05],
    ['speedAR', '網速・AR 近景（m/s）', 0.1, 0.8, 0.01],
    ['speedClassic', '網速・CLASSIC（m/s）', 0.1, 0.8, 0.01],
    ['speedUnder', '網速・水中（m/s）', 0.05, 0.5, 0.01],
    ['dipPush', '下壓入水門檻（m/s²，越小越靈敏）', 0.8, 6, 0.1],
    ['scoopLift', '上抬撈起門檻（m/s²，越小越靈敏）', 1, 8, 0.1],
    ['deepDip', '再壓一次沉到幾公分深（0 = 關閉）', 0, 17, 0.5],
  ];
  const css = document.createElement('style');
  css.textContent = `
    #tune-pill{position:fixed;top:6px;left:50%;transform:translateX(-50%);z-index:20;font:600 13px system-ui,sans-serif;
      color:#fff5c8;background:rgba(26,22,38,.85);border:1px solid #f0a74c;border-radius:14px;padding:5px 12px}
    #tune{position:fixed;left:0;right:0;top:0;z-index:19;max-height:68vh;overflow-y:auto;background:rgba(11,10,18,.92);
      color:#dcd7de;font:13px/1.35 system-ui,sans-serif;padding:40px 12px 12px;display:none;-webkit-user-select:none;user-select:none}
    #tune.open{display:block}
    #tune canvas{width:100%;height:110px;display:block;background:#1a1626;border:1px solid #453450;margin:4px 0 8px}
    #tune .row{display:grid;grid-template-columns:1fr 54px;gap:2px 8px;align-items:center;margin:6px 0}
    #tune .row input{grid-column:1/3;width:100%}
    #tune .val{text-align:right;color:#fff5c8;font-variant-numeric:tabular-nums}
    #tune .btns{display:flex;gap:8px;margin:8px 0}
    #tune button{flex:1;font:600 13px system-ui,sans-serif;color:#fff5c8;background:#1b5eab;border:0;border-radius:6px;padding:8px}
    #tune button.alt{background:#453450}
    #tune .note{color:#a99fb0;font-size:12px}
    #tune textarea{width:100%;height:90px;font:12px ui-monospace,monospace;background:#1a1626;color:#fff5c8;border:1px solid #453450}`;
  document.head.appendChild(css);
  const pill = document.createElement('button'); pill.id = 'tune-pill'; pill.textContent = '⚙ 調整';
  const box = document.createElement('div'); box.id = 'tune';
  box.innerHTML = `<div class="note">上：左右／前後傾斜（點）。下：上下加速度，橘線＝入水門檻，綠線＝撈起門檻，觸發時畫標記。</div>
    <canvas id="tune-graph"></canvas><div id="tune-rows"></div>
    <div class="btns"><button id="tune-copy">複製數值</button><button id="tune-reset" class="alt">恢復預設</button></div>
    <div class="note">數值存在這支手機上，之後用一般網址玩也會套用。調好後按「複製數值」貼給我，我再設成預設值。</div>
    <textarea id="tune-out" readonly style="display:none"></textarea>`;
  document.body.appendChild(box); document.body.appendChild(pill);
  const rows = box.querySelector('#tune-rows'), inputs = {};
  const fmt = (v, st) => (st < 0.1 ? v.toFixed(2) : st < 1 ? v.toFixed(1) : String(v));
  const save = () => { try { localStorage.setItem('nmgs_tune', JSON.stringify(TUNE)); } catch (e) { /* private mode */ } };
  for (const [k, label, mn, mx, st] of SPEC) {
    const row = document.createElement('div'); row.className = 'row';
    row.innerHTML = `<span>${label}</span><span class="val"></span><input type="range" min="${mn}" max="${mx}" step="${st}">`;
    const inp = row.querySelector('input'), val = row.querySelector('.val');
    inp.value = TUNE[k]; val.textContent = fmt(TUNE[k], st);
    inp.addEventListener('input', () => { TUNE[k] = +inp.value; val.textContent = fmt(TUNE[k], st); save(); });
    inputs[k] = { inp, val, st }; rows.appendChild(row);
  }
  pill.addEventListener('click', () => { const o = box.classList.toggle('open'); pill.textContent = o ? '✕ 收起' : '⚙ 調整'; });
  box.querySelector('#tune-reset').addEventListener('click', () => {
    Object.assign(TUNE, TUNE_DEFAULTS); try { localStorage.removeItem('nmgs_tune'); } catch (e) { /* ignore */ }
    for (const k in inputs) { inputs[k].inp.value = TUNE[k]; inputs[k].val.textContent = fmt(TUNE[k], inputs[k].st); }
  });
  box.querySelector('#tune-copy').addEventListener('click', () => {
    const txt = JSON.stringify(TUNE), out = box.querySelector('#tune-out');
    out.style.display = 'block'; out.value = txt; out.select();
    try { navigator.clipboard.writeText(txt).then(() => { box.querySelector('#tune-copy').textContent = '已複製！'; }, () => {}); } catch (e) { /* select() fallback above */ }
  });
  // live graph: tilt dot + vertical acceleration trace with both thresholds and gesture marks
  const cv = box.querySelector('#tune-graph'), g = cv.getContext('2d'), hist = [], marks = [];
  const emit0 = Sensors.emit.bind(Sensors);
  Sensors.emit = (type, mag, t, src) => { marks.push({ type, t }); if (marks.length > 20) marks.shift(); emit0(type, mag, t, src); };
  (function draw() {
    requestAnimationFrame(draw);
    const now = nowS();
    hist.push([now, Sensors.vAcc]); while (hist.length && now - hist[0][0] > 4) hist.shift();
    if (!box.classList.contains('open')) return;
    const w = cv.width = cv.clientWidth * (window.devicePixelRatio || 1), h = cv.height = cv.clientHeight * (window.devicePixelRatio || 1);
    g.clearRect(0, 0, w, h);
    const tw = h, t = Sensors.tilt(), raw = Sensors.rawTilt();
    g.strokeStyle = '#453450'; g.strokeRect(4, 4, tw - 8, tw - 8);
    g.fillStyle = '#a99fb0'; g.beginPath(); g.arc(tw / 2 + raw.x * (tw / 2 - 8), tw / 2 + raw.z * (tw / 2 - 8), 4, 0, TAU); g.fill();
    g.fillStyle = t.mag > 0.03 ? '#6cd25a' : '#f4c83c'; g.beginPath(); g.arc(tw / 2 + t.x * (tw / 2 - 8), tw / 2 + t.z * (tw / 2 - 8), 7, 0, TAU); g.fill();
    const x0 = tw + 8, gw = w - x0 - 4, ys = h / 2 / 8, ymid = h / 2;
    const line = (v, c) => { g.strokeStyle = c; g.setLineDash([6, 4]); g.beginPath(); g.moveTo(x0, ymid - v * ys); g.lineTo(x0 + gw, ymid - v * ys); g.stroke(); g.setLineDash([]); };
    line(0, '#453450'); line(TUNE.scoopLift, '#6cd25a'); line(-TUNE.dipPush, '#f0a74c');
    g.strokeStyle = '#c2eefd'; g.lineWidth = 2; g.beginPath();
    hist.forEach(([tt, v], i) => { const x = x0 + gw * (1 - (now - tt) / 4), y = ymid - clamp(v, -8, 8) * ys; if (i) g.lineTo(x, y); else g.moveTo(x, y); });
    g.stroke(); g.lineWidth = 1;
    for (const m of marks) {
      if (now - m.t > 4) continue;
      const x = x0 + gw * (1 - (now - m.t) / 4);
      g.fillStyle = m.type === 'lift' ? '#6cd25a' : '#f0a74c'; g.fillRect(x - 2, m.type === 'lift' ? 2 : h - 10, 4, 8);
    }
    g.fillStyle = '#dcd7de'; g.font = `${Math.round(11 * (window.devicePixelRatio || 1))}px system-ui`;
    g.fillText(`傾斜 ${(Sensors.roll - Sensors.calR).toFixed(1)}° / ${wrapDeg(Sensors.pitch - Sensors.calP).toFixed(1)}°   上下 ${Sensors.vAcc.toFixed(1)}`, x0 + 4, h - 14);
  })();
}
</script>
</body>
</html>
