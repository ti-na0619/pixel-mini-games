// ===========================================================================
// Frame rendering
// ===========================================================================
const RND = {};
const FRAME = { vp: null, shift: [0, 0] };
const PINST = new Float32Array(PMAX * 8);
const ENV = { cloudOff: [0, 0], wind: [3.2, 1.1] };

function makeMeshVAO(data) {
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
  const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 28, 12);
  gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 28, 24);
  gl.bindVertexArray(null);
  return { vao, n: data.length / 7 };
}
function makeTreeBuffer(trees) {
  gl.bindVertexArray(RND.tvao);
  const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, trees, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 24, 0); gl.vertexAttribDivisor(1, 1);
  gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 24, 16); gl.vertexAttribDivisor(2, 1);
  gl.bindVertexArray(null);
  RND.treeN = trees.length / 6;
}
function initRender() {
  RND.world = makeProgram(FS_TRI_VS, WORLD_FS);
  RND.comp = makeProgram(FS_TRI_VS, COMP_FS);
  RND.mesh = makeProgram(MESH_VS, MESH_FS, ['aPos', 'aNor', 'aMat']);
  RND.cow = makeProgram(COW_VS, COW_FS, ['aPos', 'aNor', 'aMat', 'aPart', 'aI0', 'aI1', 'aI2']);
  RND.tree = makeProgram(TREE_VS, TREE_FS, ['aCorner', 'aT0', 'aT1']);
  RND.beam = makeProgram(BEAM_VS, BEAM_FS, ['aPos']);
  RND.shadow = makeProgram(SHADOW_VS, SHADOW_FS, ['aPos']);
  RND.line = makeProgram(LINE_VS, LINE_FS, ['aPos', 'aA']);
  RND.part = makeProgram(PART_VS, PART_FS, ['aCorner', 'aP0', 'aP1']);
  RND.saucer = makeMeshVAO(buildSaucer());
  RND.empty = gl.createVertexArray();
  // cows: static articulated mesh (stride 8) + per-instance pose buffer
  {
    const d = buildCow();
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 32, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 32, 24);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 1, gl.FLOAT, false, 32, 28);
    const ib = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, ib); gl.bufferData(gl.ARRAY_BUFFER, COWMAX * 48, gl.DYNAMIC_DRAW);
    for (let k = 0; k < 3; k++) { gl.enableVertexAttribArray(4 + k); gl.vertexAttribPointer(4 + k, 4, gl.FLOAT, false, 48, k * 16); gl.vertexAttribDivisor(4 + k, 1); }
    gl.bindVertexArray(null);
    RND.cowvao = vao; RND.cowN = d.length / 8; RND.cowbuf = ib; RND.cowdata = new Float32Array(COWMAX * 12);
  }
  // trees: corner strip; instance buffer attached after generation
  {
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    const cb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, cb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, 0, 1, 0, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    gl.bindVertexArray(null);
    RND.tvao = vao; RND.treeN = 0;
  }
  {
    const d = buildBeamCyl();
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0);
    gl.bindVertexArray(null);
    RND.beamvao = vao; RND.beamN = d.length / 3;
  }
  {
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    const cb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, cb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    const ib = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, ib);
    gl.bufferData(gl.ARRAY_BUFFER, PINST.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 0); gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, 16); gl.vertexAttribDivisor(2, 1);
    gl.bindVertexArray(null);
    RND.pvao = vao; RND.pbuf = ib;
  }
  {
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, TRAIL.n * 3 * 16, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 16, 12);
    gl.bindVertexArray(null);
    RND.trvao = vao; RND.trbuf = b; RND.trdata = new Float32Array(TRAIL.n * 3 * 4);
  }
  RND.shadowRT = makeTarget(256, 256, false);
  gl.bindTexture(gl.TEXTURE_2D, RND.shadowRT.tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
}
function mtrans(x, y, z) { const m = new Float32Array(16); m[0] = m[5] = m[10] = m[15] = 1; m[12] = x; m[13] = y; m[14] = z; return m; }

function renderFrame(time) {
  const W = VIEWPORT.W, H = VIEWPORT.H;
  const sx = Math.floor(CAM.pos[0] / TILE) * TILE, sz = Math.floor(CAM.pos[2] / TILE) * TILE;
  const shift = [sx, sz];
  const S = q => [q[0] - sx, q[1], q[2] - sz];
  const cp = S(CAM.pos);
  const aspect = W / H;
  const vp = mmul(mperspective(CAM.fovY, aspect, 0.3, 20000), mview(cp, CAM.r, CAM.u, CAM.b));
  FRAME.vp = vp; FRAME.shift = shift;
  const tanY = Math.tan(CAM.fovY / 2), tanX = tanY * aspect;
  const u = UFO;
  const up = S(u.pos);
  const M = mmodel(up, u.rR, u.rU, u.rF);
  const showUfo = CAM.cockpitVis < 0.6;

  // ---- 1. saucer moon-shadow map ----------------------------------------------
  const sb = SUN, sr = vnorm(vcross([0, 1, 0], sb)), su = vcross(sb, sr);
  const shVP = mmul(mortho(-10, 10, -10, 10, 1, 120), mview(vmad(up, sb, 50), sr, su, sb));
  gl.bindFramebuffer(gl.FRAMEBUFFER, RND.shadowRT.fb);
  gl.viewport(0, 0, 256, 256);
  gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
  gl.disable(gl.DEPTH_TEST);
  gl.useProgram(RND.shadow.p);
  gl.uniformMatrix4fv(RND.shadow.u.uVP, false, shVP);
  gl.uniformMatrix4fv(RND.shadow.u.uM, false, M);
  gl.bindVertexArray(RND.saucer.vao);
  gl.drawArrays(gl.TRIANGLES, 0, RND.saucer.n);

  // ---- 2. world ------------------------------------------------------------------
  gl.bindFramebuffer(gl.FRAMEBUFFER, sceneRT.fb);
  gl.viewport(0, 0, W, H);
  gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
  gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT);
  gl.depthFunc(gl.ALWAYS);
  const P = RND.world;
  gl.useProgram(P.p);
  const tex = WORLD.tex;
  [[tex.height, 'uHeight'], [tex.shade, 'uShade'], [tex.detail, 'uDetail'], [tex.cloud, 'uCloud'], [RND.shadowRT.tex, 'uPShadow']].forEach(([t, n], i) => {
    gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(P.u[n], i);
  });
  gl.uniform3fv(P.u.uCam, cp);
  gl.uniform3fv(P.u.uCamR, CAM.r); gl.uniform3fv(P.u.uCamU, CAM.u); gl.uniform3fv(P.u.uCamF, CAM.f);
  gl.uniform2f(P.u.uTan, tanX, tanY);
  gl.uniform2f(P.u.uRes, W, H);
  gl.uniformMatrix4fv(P.u.uVP, false, vp);
  gl.uniform1f(P.u.uTime, time);
  gl.uniform1f(P.u.uPixAng, 2 * tanY / H);
  gl.uniform1f(P.u.uMaxH, WORLD.maxH + 2);
  gl.uniform3fv(P.u.uSun, SUN);
  const shl = Math.hypot(SUN[0], SUN[2]);
  gl.uniform2f(P.u.uSunH, SUN[0] / shl, SUN[2] / shl);
  gl.uniform2f(P.u.uCloudOff, ENV.cloudOff[0] % TILE, ENV.cloudOff[1] % TILE);
  gl.uniformMatrix4fv(P.u.uShMat, false, shVP);
  gl.uniform3fv(P.u.uUfo, up);
  gl.uniform1f(P.u.uShadowOn, 1);
  gl.uniform4f(P.u.uHover, up[0], up[2], 8 + u.agl * 0.45, u.hoverAmt);
  // the spot only lights once the column has reached the ground
  gl.uniform4f(P.u.uBeam, up[0], up[2], u.beamR, u.tooHigh ? 0 : clamp((u.beamAmt - 0.45) / 0.5, 0, 1));
  gl.uniform1f(P.u.uPool, u.boostAmt * clamp(1 - u.agl / 70, 0, 1));
  gl.bindVertexArray(RND.empty);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.depthFunc(gl.LEQUAL);

  // tile copies around the camera close enough to matter
  const near = [], mid = [];
  for (let ox = -1; ox <= 1; ox++) for (let oz = -1; oz <= 1; oz++) {
    const x0 = ox * TILE, z0 = oz * TILE;
    const dx = Math.max(x0 - cp[0], 0, cp[0] - (x0 + TILE)), dz = Math.max(z0 - cp[2], 0, cp[2] - (z0 + TILE));
    const d = Math.hypot(dx, dz);
    if (d < 3200) mid.push([x0, z0]);       // barns + fences
    if (d < 1100) near.push([x0, z0]);      // tree sprites fade out by ~1 km
  }

  // ---- 3. saucer + barns/fences --------------------------------------------------
  const MP = RND.mesh;
  gl.useProgram(MP.p);
  gl.uniformMatrix4fv(MP.u.uVP, false, vp);
  gl.uniform3fv(MP.u.uSun, SUN);
  gl.uniform3fv(MP.u.uEye, cp);
  gl.uniform1f(MP.u.uTime, time);
  gl.uniform1f(MP.u.uAlpha, 1);
  gl.uniform1f(MP.u.uLamps, u.dashT >= 0 || u.boostAmt > 0.6 ? 1 : 0);
  gl.uniform1f(MP.u.uGlow, 0.15 + 0.3 * u.thrust + 0.55 * Math.max(u.beamAmt, u.boostAmt));
  gl.uniform1f(MP.u.uFlash, u.flashT / 0.32);
  if (showUfo) {
    gl.uniformMatrix4fv(MP.u.uM, false, M);
    gl.bindVertexArray(RND.saucer.vao);
    gl.drawArrays(gl.TRIANGLES, 0, RND.saucer.n);
  }
  if (RND.props) {
    gl.bindVertexArray(RND.props.vao);
    for (const [ox, oz] of mid) { gl.uniformMatrix4fv(MP.u.uM, false, mtrans(ox, 0, oz)); gl.drawArrays(gl.TRIANGLES, 0, RND.props.n); }
  }

  // ---- 4. cows (instanced); the ones riding the beam are drawn after it ----------------
  const drawCows = (lifted) => {
  let nc = 0;
  const cd = RND.cowdata;
  for (const c of COWS) {
    if (c.state === 7) continue;
    if ((c.state === 3 || c.state === 6) !== lifted) continue;
    const wx = u.pos[0] + wrapD(c.x - u.pos[0]) - sx, wz = u.pos[2] + wrapD(c.z - u.pos[2]) - sz;
    const dd = Math.hypot(wx - cp[0], wz - cp[2]);
    if (dd > 2200) continue;
    const o = nc * 12;
    cd[o] = wx; cd[o + 1] = c.y; cd[o + 2] = wz; cd[o + 3] = c.yaw;
    cd[o + 4] = c.phase; cd[o + 5] = c.head; cd[o + 6] = c.flail; cd[o + 7] = c.scale;
    cd[o + 8] = c.roll; cd[o + 9] = c.pitch; cd[o + 10] = c.seed; cd[o + 11] = c.lit;
    nc++;
  }
  if (nc) {
    gl.useProgram(RND.cow.p);
    gl.uniformMatrix4fv(RND.cow.u.uVP, false, vp);
    gl.uniform1f(RND.cow.u.uTime, time);
    gl.uniform3fv(RND.cow.u.uSun, SUN);
    gl.bindVertexArray(RND.cowvao);
    gl.bindBuffer(gl.ARRAY_BUFFER, RND.cowbuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, cd, 0, nc * 12);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, RND.cowN, nc);
  }
  };
  drawCows(false);

  // ---- 5. trees (sprites, per visible tile copy) -------------------------------------
  if (RND.treeN) {
    const T = RND.tree;
    gl.useProgram(T.p);
    gl.uniformMatrix4fv(T.u.uVP, false, vp);
    gl.uniform3fv(T.u.uCamR, CAM.r); gl.uniform3fv(T.u.uCamU, CAM.u); gl.uniform3fv(T.u.uCamF, CAM.f);
    gl.uniform3fv(T.u.uCam, cp);
    gl.uniform1f(T.u.uMoonX, vdot(SUN, CAM.r));
    gl.bindVertexArray(RND.tvao);
    for (const [ox, oz] of near) { gl.uniform3f(T.u.uOff, ox, 0, oz); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, RND.treeN); }
  }

  // ---- 6. ion trails ---------------------------------------------------------------
  if (TRAIL.count > 2 && showUfo) {
    const td = RND.trdata; let n = 0;
    for (let s = 0; s < 3; s++) for (let k = 0; k < TRAIL.count; k++) {
      const idx = (TRAIL.head - 1 - k + TRAIL.n) % TRAIL.n;
      const a = clamp((1 - (time - TRAIL.tm[idx]) / TRAIL.life) * TRAIL.str[idx], 0, 1);
      const pt = TRAIL.pts[s];
      td[n * 4] = pt[idx * 3] - sx; td[n * 4 + 1] = pt[idx * 3 + 1]; td[n * 4 + 2] = pt[idx * 3 + 2] - sz; td[n * 4 + 3] = a * 0.85;
      n++;
    }
    gl.useProgram(RND.line.p);
    gl.uniformMatrix4fv(RND.line.u.uVP, false, vp);
    gl.uniform3fv(RND.line.u.uCol, hex3(PAL.T4)); gl.uniform3fv(RND.line.u.uCol2, hex3(PAL.CYN));
    gl.bindVertexArray(RND.trvao);
    gl.bindBuffer(gl.ARRAY_BUFFER, RND.trbuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, td, 0, n * 4);
    for (let s = 0; s < 3; s++) gl.drawArrays(gl.LINE_STRIP, s * TRAIL.count, TRAIL.count);
  }

  // ---- 7. tractor beam column (translucent, no depth write) ---------------------------
  if (u.beamAmt > 0.02) {
    const B = RND.beam;
    gl.useProgram(B.p);
    gl.depthMask(false);
    gl.uniformMatrix4fv(B.u.uVP, false, vp);
    gl.uniform3f(B.u.uTop, up[0], up[1] - 1.3, up[2]);
    const len = Math.max(1, Math.min(u.beamLen, 95)) * (0.25 + 0.75 * Math.min(1, u.beamAmt * 1.3));
    gl.uniform1f(B.u.uR0, 1.9); gl.uniform1f(B.u.uR1, 1.9 + (u.beamR - 1.9) * len / Math.max(1, u.beamLen));
    gl.uniform1f(B.u.uLen, len);
    gl.uniform3fv(B.u.uCamPos, cp);
    gl.uniform1f(B.u.uTime, time);
    gl.uniform1f(B.u.uInt, u.beamAmt * (u.tooHigh ? 0.45 : 1));
    gl.bindVertexArray(RND.beamvao);
    gl.drawArrays(gl.TRIANGLES, 0, RND.beamN);
    gl.depthMask(true);
  }
  drawCows(true);

  // ---- 8. particles -------------------------------------------------------------------
  if (PN > 0) {
    for (let i = 0; i < PN; i++) {
      const o = i * PSTR, q = i * 8;
      const a = PD[o + 6] / PD[o + 7], e = 1 - (1 - a) * (1 - a);
      PINST[q] = PD[o] - sx; PINST[q + 1] = PD[o + 1]; PINST[q + 2] = PD[o + 2] - sz;
      PINST[q + 3] = PD[o + 8] + (PD[o + 9] - PD[o + 8]) * e;
      PINST[q + 4] = PD[o + 10]; PINST[q + 5] = a; PINST[q + 6] = PD[o + 11]; PINST[q + 7] = PD[o + 14];
    }
    gl.useProgram(RND.part.p);
    const U = RND.part.u;
    gl.uniformMatrix4fv(U.uVP, false, vp);
    gl.uniform3fv(U.uCamR, CAM.r); gl.uniform3fv(U.uCamU, CAM.u);
    gl.uniform3f(U.uSunV, vdot(SUN, CAM.r), vdot(SUN, CAM.u), vdot(SUN, CAM.b));
    gl.bindVertexArray(RND.pvao);
    gl.bindBuffer(gl.ARRAY_BUFFER, RND.pbuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, PINST, 0, PN * 8);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, PN);
  }

  // ---- 9. composite ----------------------------------------------------------------------
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, W, H);
  gl.disable(gl.DEPTH_TEST);
  gl.useProgram(RND.comp.p);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, sceneRT.tex);
  gl.uniform1i(RND.comp.u.uScene, 0);
  gl.uniform3fv(RND.comp.u.uPal, PAL_RGB);
  gl.bindVertexArray(RND.empty);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.bindVertexArray(null);
}
