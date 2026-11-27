// ===========================================================================
// World data: CPU copy of the heightfield for flight logic, cows and the radar
// ===========================================================================
const WORLD = { H: null, maxH: 80, tex: {}, ready: false, seed: 0, trees: null, barns: null, fences: null, herds: null };

function hAt(x, z) {
  const H = WORLD.H;
  if (!H) return 0;
  const fx = x / TEXEL - 0.5, fz = z / TEXEL - 0.5;
  let ix = Math.floor(fx), iz = Math.floor(fz);
  const tx = fx - ix, tz = fz - iz;
  ix %= TN; if (ix < 0) ix += TN;
  iz %= TN; if (iz < 0) iz += TN;
  const ix1 = ix + 1 === TN ? 0 : ix + 1, iz1 = iz + 1 === TN ? 0 : iz + 1;
  const a = H[iz * TN + ix], b = H[iz * TN + ix1], c = H[iz1 * TN + ix], d = H[iz1 * TN + ix1];
  const top = a + (b - a) * tx, bot = c + (d - c) * tx;
  return top + (bot - top) * tz;
}
const surfAt = (x, z) => { const h = hAt(x, z); return h > 0 ? h : 0; };

// march a ray against terrain/water; returns hit point or null
function rayTerrain(o, d, maxT) {
  let t = 2, lt = 0;
  for (let i = 0; i < 400 && t < maxT; i++) {
    const x = o[0] + d[0] * t, y = o[1] + d[1] * t, z = o[2] + d[2] * t;
    const dh = y - surfAt(x, z);
    if (dh < 0) {
      let a = lt, b = t;
      for (let k = 0; k < 12; k++) {
        const m = (a + b) / 2;
        if (o[1] + d[1] * m - surfAt(o[0] + d[0] * m, o[2] + d[2] * m) < 0) b = m; else a = m;
      }
      return [o[0] + d[0] * b, o[1] + d[1] * b, o[2] + d[2] * b];
    }
    lt = t;
    t += Math.max(dh * 0.5, 4 + t * 0.004);
  }
  return null;
}

function startGeneration(seed, onProgress, onDone, onError) {
  const src = document.getElementById('gen-src').textContent;
  const params = { N: TN, S: TEXEL, NC: NCLOUD, seed, sunAz: SUN_AZ, sunEl: SUN_EL, cloudThr: CLOUD_THR };
  let worker = null, finished = false;
  const fallback = () => {
    if (finished) return;
    onProgress(0, 'GENERATING (MAIN THREAD)');
    setTimeout(() => {
      try {
        const gen = new Function(src + '\nreturn generateWorld;')();
        const r = gen(params, () => {});
        finished = true; onDone(r);
      } catch (e) { onError(e); }
    }, 50);
  };
  try {
    const shim = '\nself.onmessage=function(e){try{var r=generateWorld(e.data,function(p,l){self.postMessage({type:"p",p:p,l:l});});' +
      'self.postMessage({type:"done",r:r},[r.height.buffer,r.shade.buffer,r.detail.buffer,r.cloud.buffer,r.trees.buffer]);}catch(err){self.postMessage({type:"err",m:String(err)});}};';
    const url = URL.createObjectURL(new Blob([src + shim], { type: 'application/javascript' }));
    worker = new Worker(url);
    worker.onmessage = e => {
      const m = e.data;
      if (m.type === 'p') onProgress(m.p, m.l);
      else if (m.type === 'done') { finished = true; worker.terminate(); URL.revokeObjectURL(url); onDone(m.r); }
      else { worker.terminate(); fallback(); }
    };
    worker.onerror = ev => { ev.preventDefault && ev.preventDefault(); worker.terminate(); fallback(); };
    worker.postMessage(params);
  } catch (e) { fallback(); }
}

function uploadWorld(r) {
  WORLD.H = r.height; WORLD.maxH = r.maxH; WORLD.detail = r.detail;
  WORLD.trees = r.trees; WORLD.barns = r.barns; WORLD.fences = r.fences; WORLD.herds = r.herds;
  GLX.floatLinear = !!gl.getExtension('OES_texture_float_linear');
  const hf = GLX.floatLinear ? gl.R32F : gl.R16F;
  WORLD.tex.height = makeTex(TN, TN, hf, gl.RED, gl.FLOAT, r.height, {});
  WORLD.tex.shade = makeTex(TN, TN, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, r.shade, { mips: true });
  WORLD.tex.detail = makeTex(TN, TN, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, r.detail, { mips: true });
  WORLD.tex.cloud = makeTex(NCLOUD, NCLOUD, gl.RG8, gl.RG, gl.UNSIGNED_BYTE, r.cloud, { mips: true });
  // static props in tile space: barns + fences in one buffer
  const mb = MeshBuilder();
  for (let b = 0; b < r.barns.length; b += 5) buildBarn(mb, [r.barns[b], r.barns[b + 1], r.barns[b + 2]], r.barns[b + 3], r.barns[b + 4]);
  buildFences(mb, r.fences);
  RND.props = makeMeshVAO(mb.data());
  makeTreeBuffer(r.trees);
  WORLD.ready = true;
}

// start beside a herd, facing the moon so the first view is the full moon over the prairie
function findStart() {
  const hd = WORLD.herds;
  const i = hd && hd.length ? (Math.floor(Math.random() * (hd.length / 3)) * 3) : -1;
  const hdg = SUN_HDG + (Math.random() - 0.5) * 0.6;
  if (i < 0) return { x: TILE * 0.5, z: TILE * 0.5, hdg };
  return { x: hd[i] - Math.sin(hdg) * 260, z: hd[i + 1] + Math.cos(hdg) * 260, hdg, herd: [hd[i], hd[i + 1]] };
}
