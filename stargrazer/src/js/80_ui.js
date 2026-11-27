// ===========================================================================
// Canvas2D pixel layer: cockpit panel, HUD, cursor. Drawn into a Uint32 buffer
// with integer-only primitives (Bresenham, midpoint circles, bitmap font) so
// nothing is ever anti-aliased, then put onto the UI canvas.
// ===========================================================================
const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v + 0.5) / 16);
const FONT = {
  '0': '111101101101111', '1': '010110010010111', '2': '111001111100111', '3': '111001011001111', '4': '101101111001001',
  '5': '111100111001111', '6': '111100111101111', '7': '111001001010010', '8': '111101111101111', '9': '111101111001111',
  'A': '010101111101101', 'B': '110101110101110', 'C': '011100100100011', 'D': '110101101101110', 'E': '111100110100111',
  'F': '111100110100100', 'G': '011100101101011', 'H': '101101111101101', 'I': '111010010010111', 'J': '001001001101010',
  'K': '101101110101101', 'L': '100100100100111', 'M': '101111111101101', 'N': '110101101101101', 'O': '010101101101010',
  'P': '110101110100100', 'Q': '010101101110011', 'R': '110101110101101', 'S': '011100010001110', 'T': '111010010010010',
  'U': '101101101101111', 'V': '101101101101010', 'W': '101101111111101', 'X': '101101010101101', 'Y': '101101010010010',
  'Z': '111001010100111', '-': '000000111000000', '.': '000000000000010', ':': '000010000010000', '/': '001001010100100',
  '+': '000010111010000', '%': '101001010100101', '<': '001010100010001', '>': '100010001010100', '^': '010101000000000',
  "'": '010010000000000', '=': '000111000111000', '!': '010010010000010', '?': '111001010000010', '(': '010100100100010',
  ')': '010001001001010', ' ': '000000000000000', '_': '000000000000111', '*': '101010101000000', 'v': '000000101101010',
};
const SEG7 = ['1110111', '0010010', '1011101', '1011011', '0111010', '1101011', '1101111', '1010010', '1111111', '1111011'];

class PixBuf {
  constructor(w, h) { this.resize(w, h); }
  resize(w, h) {
    this.w = w; this.h = h;
    this.img = new ImageData(w, h);
    this.d = new Uint32Array(this.img.data.buffer);
    this.noclip(); this.dm = 1; this.ox = 0; this.oy = 0;
  }
  noclip() { this.cx0 = 0; this.cy0 = 0; this.cx1 = this.w; this.cy1 = this.h; }
  clip(x0, y0, x1, y1) { this.cx0 = Math.max(0, x0 | 0); this.cy0 = Math.max(0, y0 | 0); this.cx1 = Math.min(this.w, x1 | 0); this.cy1 = Math.min(this.h, y1 | 0); }
  clear() { this.d.fill(0); }
  px(x, y, c) {
    x = (x + this.ox) | 0; y = (y + this.oy) | 0;
    if (x < this.cx0 || y < this.cy0 || x >= this.cx1 || y >= this.cy1) return;
    if (this.dm < 1 && BAYER4[(y & 3) * 4 + (x & 3)] >= this.dm) return;
    this.d[y * this.w + x] = c;
  }
  rect(x, y, w, h, c) {
    x = Math.round(x); y = Math.round(y);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.px(x + i, y + j, c);
  }
  frame(x, y, w, h, c) {
    for (let i = 0; i < w; i++) { this.px(x + i, y, c); this.px(x + i, y + h - 1, c); }
    for (let j = 1; j < h - 1; j++) { this.px(x, y + j, c); this.px(x + w - 1, y + j, c); }
  }
  bevel(x, y, w, h, hi, lo) {
    for (let i = 0; i < w; i++) { this.px(x + i, y, hi); this.px(x + i, y + h - 1, lo); }
    for (let j = 0; j < h; j++) { this.px(x, y + j, hi); this.px(x + w - 1, y + j, lo); }
  }
  dither(x, y, w, h, c, lvl) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const X = x + i, Y = y + j;
      if (BAYER4[(Y & 3) * 4 + (X & 3)] < lvl) this.px(X, Y, c);
    }
  }
  line(x0, y0, x1, y1, c, dash = 0) {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx + dy, n = 0;
    for (let guard = 0; guard < 4000; guard++) {
      if (!dash || ((n / dash) | 0) % 2 === 0) this.px(x0, y0, c);
      n++;
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  }
  circle(cx, cy, r, c) {
    let x = r, y = 0, err = 1 - r;
    while (x >= y) {
      this.px(cx + x, cy + y, c); this.px(cx + y, cy + x, c); this.px(cx - y, cy + x, c); this.px(cx - x, cy + y, c);
      this.px(cx - x, cy - y, c); this.px(cx - y, cy - x, c); this.px(cx + y, cy - x, c); this.px(cx + x, cy - y, c);
      y++;
      if (err < 0) err += 2 * y + 1; else { x--; err += 2 * (y - x) + 1; }
    }
  }
  disc(cx, cy, r, c) {
    for (let j = -r; j <= r; j++) {
      const w = Math.floor(Math.sqrt(r * r + r * 0.8 - j * j));
      for (let i = -w; i <= w; i++) this.px(cx + i, cy + j, c);
    }
  }
  text(s, x, y, c, align = 0) {
    s = String(s);
    const w = s.length * 4 - 1;
    let X = Math.round(align === 1 ? x - w / 2 : align === 2 ? x - w : x);
    for (const ch of s) {
      const g = FONT[ch] || FONT[ch.toUpperCase()];
      if (g) for (let k = 0; k < 15; k++) if (g[k] === '1') this.px(X + (k % 3), y + ((k / 3) | 0), c);
      X += 4;
    }
  }
  seg(n, x, y, c, dim) {
    const s = SEG7[n] || '0000000';
    const segs = [[1, 0, 3, 0], [0, 1, 0, 3], [4, 1, 4, 3], [1, 4, 3, 4], [0, 5, 0, 7], [4, 5, 4, 7], [1, 8, 3, 8]];
    for (let k = 0; k < 7; k++) {
      const col = s[k] === '1' ? c : dim;
      if (col === undefined) continue;
      const [a, b, e, f] = segs[k];
      for (let yy = b; yy <= f; yy++) for (let xx = a; xx <= e; xx++) this.px(x + xx, y + yy, col);
    }
  }
  // 1 px outline around everything drawn so far
  outline(c) {
    const w = this.w, h = this.h, d = this.d, src = d.slice();
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (src[y * w + x]) continue;
      if ((x > 0 && src[y * w + x - 1]) || (x < w - 1 && src[y * w + x + 1]) || (y > 0 && src[(y - 1) * w + x]) || (y < h - 1 && src[(y + 1) * w + x])) d[y * w + x] = c;
    }
  }
  // 3x5 font blown up by an integer factor
  textBig(s, x, y, c, align = 0, k = 2) {
    s = String(s);
    const w = (s.length * 4 - 1) * k;
    let X = Math.round(align === 1 ? x - w / 2 : align === 2 ? x - w : x);
    for (const ch of s) {
      const g = FONT[ch] || FONT[ch.toUpperCase()];
      if (g) for (let q = 0; q < 15; q++) if (g[q] === '1') this.rect(X + (q % 3) * k, y + ((q / 3) | 0) * k, k, k, c);
      X += 4 * k;
    }
  }
  // polar helpers: angle measured clockwise from 12 o'clock
  pol(cx, cy, ang, r) { return [cx + Math.sin(ang) * r, cy - Math.cos(ang) * r]; }
  tick(cx, cy, ang, r0, r1, c) { const a = this.pol(cx, cy, ang, r0), b = this.pol(cx, cy, ang, r1); this.line(a[0], a[1], b[0], b[1], c); }
}


// ---------------------------------------------------------------------------
// STARGRAZER dome cockpit: sci-fi pixel panel, every reading live
// ---------------------------------------------------------------------------
const UI = { buf: null, panel: null, layout: null, PH: 0, sweep: 0, blips: new Map(), lights: [], pops: [] };
const PNL = { LEV: 26, BEAM: 30, SPD: 50, GRAV: 62, BIO: 96, HDG: 60, AGL: 58, CLK: 62 };
const COLH = 88;

function uiLayout(W, H) {
  UI.buf = new PixBuf(W, H);
  const width = r => r.reduce((a, k) => a + PNL[k], 0) + 8 + 2 * (r.length - 1);
  let rows;
  if (W >= 480 || H < W * 1.25) {
    let row = ['LEV', 'BEAM', 'SPD', 'GRAV', 'BIO', 'HDG', 'AGL', 'CLK'];
    for (const drop of ['LEV', 'CLK', 'SPD', 'HDG']) if (width(row) > W) row = row.filter(k => k !== drop);
    rows = [row];
  } else rows = [['SPD', 'GRAV', 'HDG', 'AGL'], ['LEV', 'BEAM', 'BIO', 'CLK']];
  const PH = Math.min(H - 40, 10 + rows.length * COLH + (rows.length - 1) * 4 + 5);
  UI.PH = PH;
  const pos = {};
  rows.forEach((row, ri) => {
    const tot = row.reduce((a, k) => a + PNL[k], 0);
    const gap = Math.max(0, Math.min(16, Math.floor((W - 8 - tot) / (row.length - 1))));
    let x = Math.floor((W - (tot + gap * (row.length - 1))) / 2);
    const y = 10 + ri * (COLH + 4);
    for (const k of row) { pos[k] = [x, y]; x += PNL[k] + gap; }
  });
  UI.layout = pos;
  buildPanel(W);
}

// sci-fi bezel: chamfered frame with a teal accent line
function bezelBox(b, x, y, w, h) {
  b.rect(x, y, w, h, UC.DIAL);
  const c = 3;
  for (let i = 0; i < c; i++) { b.px(x + i, y + c - 1 - i, UC.PN0); b.px(x + w - 1 - i, y + c - 1 - i, UC.PN0); b.px(x + i, y + h - c + i, UC.PN0); b.px(x + w - 1 - i, y + h - c + i, UC.PN0); }
  b.line(x + c, y - 1, x + w - 1 - c, y - 1, UC.TEAL2);
  b.line(x - 1, y + c, x - 1, y + h - 1 - c, UC.PN4);
  b.line(x + w, y + c, x + w, y + h - 1 - c, UC.PN1);
  b.line(x + c, y + h, x + w - 1 - c, y + h, UC.PN1);
}
function bezelRound(b, cx, cy, r) {
  b.disc(cx, cy, r + 3, UC.PN0);
  for (let a = 0; a < 72; a++) {
    const ang = a / 72 * Math.PI * 2, p = b.pol(cx, cy, ang, r + 2);
    b.px(Math.round(p[0]), Math.round(p[1]), Math.cos(ang + Math.PI / 4) > 0.3 ? UC.PN4 : UC.PN1);
  }
  for (let a = 0; a < 4; a++) { const p = b.pol(cx, cy, a * Math.PI / 2 + Math.PI / 4, r + 2); b.px(Math.round(p[0]), Math.round(p[1]), UC.TEAL); }
  b.disc(cx, cy, r, UC.DIAL);
  b.circle(cx, cy, r + 1, UC.K0);
}
function glowDot(b, x, y) { b.px(x, y, UC.TEAL); b.px(x + 1, y, UC.TEAL2); b.px(x, y + 1, UC.TEAL2); }

function buildPanel(W) {
  const PH = UI.PH, b = new PixBuf(W, PH);
  b.rect(0, 0, W, PH, UC.PN2);
  for (let y = 0; y < PH; y++) b.dither(0, y, W, 1, UC.PN1, 0.25 + y / PH * 0.6);
  // curved lip of the dome console
  for (let x = 0; x < W; x++) {
    const dx = (x - W / 2) / (W / 2), top = Math.round(5 * dx * dx);
    for (let y = 0; y < top; y++) b.px(x, y, 0);
    for (let y = top; y < 8; y++) b.px(x, y, UC.PN0);
    b.px(x, top, UC.TEAL2); b.px(x, 8, UC.PN1); b.px(x, 9, UC.PN4);
    if ((x & 15) === 0) b.px(x, top + 3, UC.TEAL2);
  }
  b.rect(0, PH - 2, W, 2, UC.PN0);
  const L = UI.layout, lab = (s, x, y) => b.text(s, x, y, UC.PN5, 1);
  for (const k in L) { const [x, y] = L[k], w = PNL[k]; glowDot(b, x - 3, y - 2); glowDot(b, x + w + 1, y - 2); }
  if (L.LEV) { const [x, y] = L.LEV;
    b.text('OVD', x + 13, y + 1, UC.AMBL, 1);
    bezelBox(b, x + 9, y + 9, 6, 68);
    b.rect(x + 11, y + 11, 2, 64, UC.K0);
    for (const [f, s] of [[0.66, 'CRZ'], [0.18, 'HOV']]) { const yy = y + 75 - Math.round(f * 62); b.px(x + 7, yy, UC.PN5); b.px(x + 16, yy, UC.PN5); b.text(s, x + 13, s === 'HOV' ? y + 81 : yy - 7, UC.PN5, 1); }
  }
  if (L.BEAM) { const [x, y] = L.BEAM;
    lab('BEAM', x + 15, y + 1);
    bezelBox(b, x + 8, y + 9, 14, 62);
    lab('NRG', x + 15, y + 81);
  }
  if (L.SPD) { const [x, y] = L.SPD, cx = x + 25, cy = y + 30, r = 22;
    bezelRound(b, cx, cy, r);
    for (let v = 0; v <= 100; v += 5) {
      const a = (-130 + v / 100 * 260) * DEG, major = v % 20 === 0;
      b.tick(cx, cy, a, r - (major ? 4 : 2), r - 1, major ? UC.M4 : UC.PU4);
      if (major && v < 100) { const p = b.pol(cx, cy, a, r - 9); b.text(String(v / 10), Math.round(p[0]) + 1, Math.round(p[1]) - 2, UC.M3, 1); }
    }
    b.text('M/S', cx, cy + 9, UC.PU4, 1);
    lab('GND SPD', cx, y + 56);
    bezelBox(b, cx - 12, y + 66, 25, 9);
  }
  if (L.GRAV) { const [x, y] = L.GRAV, cx = x + 31, cy = y + 30;
    bezelRound(b, cx, cy, 27);
    lab('GRAV FIELD', cx, y + 63);
    bezelBox(b, cx - 15, y + 72, 31, 9);
  }
  if (L.BIO) { const [x, y] = L.BIO, cx = x + 48, cy = y + 41;
    bezelRound(b, cx, cy, 40);
    b.disc(cx, cy, 40, UC.BIO0);
    lab('BIO-SCAN', cx, y + 85);
  }
  if (L.HDG) { const [x, y] = L.HDG, cx = x + 30, cy = y + 30;
    bezelRound(b, cx, cy, 27);
    lab('HDG', x + 12, y + 66); bezelBox(b, x + 23, y + 65, 15, 8);
  }
  if (L.AGL) { const [x, y] = L.AGL;
    bezelBox(b, x + 3, y + 2, 52, 21);
    b.text('AGL', x + 6, y + 4, UC.PN5); b.text('M', x + 52, y + 4, UC.PN5, 2);
    const cx = x + 29, cy = y + 53, r = 20;
    bezelRound(b, cx, cy, r);
    for (let v = -20; v <= 20; v += 5) {
      const a = (-90 + v / 20 * 150) * DEG, major = v % 10 === 0;
      b.tick(cx, cy, a, r - (major ? 4 : 2), r - 1, major ? UC.M4 : UC.PU4);
    }
    b.text('UP', cx + 6, cy - 11, UC.PU4, 1); b.text('DN', cx + 6, cy + 8, UC.PU4, 1);
    lab('VERT RATE', cx, y + 79);
  }
  if (L.CLK) { const [x, y] = L.CLK;
    bezelBox(b, x + 2, y + 2, 58, 22);
    b.text('STAR CLOCK', x + 31, y + 4, UC.PN5, 1);
    UI.lights = [['TERRAIN', 'R', x + 0, y + 30], ['BEAM LO', 'A', x + 31, y + 30], ['OVERDRV', 'A', x + 0, y + 41], ['FIELD', 'R', x + 31, y + 41],
      ['TOO HIGH', 'A', x + 0, y + 52], ['LOCK', 'G', x + 31, y + 52], ['BEAM', 'G', x + 0, y + 63], ['AUTO', 'G', x + 31, y + 63]];
    for (const l of UI.lights) b.bevel(l[2] - 1, l[3] - 1, 31, 11, UC.K0, UC.PN4);
    lab('LOCAL', x + 31, y + 77);
  }
  UI.panel = b;
}

function needle(b, cx, cy, ang, r, c, tail = 3) {
  const p = b.pol(cx, cy, ang, r), q = b.pol(cx, cy, ang + Math.PI, tail);
  b.line(q[0], q[1], p[0], p[1], c);
}
function drawInstruments(b, dt, t) {
  const L = UI.layout, u = UFO;
  if (L.LEV) { const [x, y] = L.LEV;
    const yy = y + 75 - Math.round(clamp(u.thrust, 0, 1) * 62);
    const g = u.thrust > 0.85 ? UC.WHT : u.thrust > 0.6 ? UC.CYN : u.thrust > 0.35 ? UC.TEAL : UC.TEAL2;
    for (let k = 0; k < 3; k++) b.rect(x + 11, y + 75 - Math.round(clamp(u.thrust, 0, 1) * 62 * (k + 1) / 3), 2, 1, UC.TEAL2);
    b.rect(x + 4, yy - 3, 16, 7, UC.PN4); b.bevel(x + 4, yy - 3, 16, 7, UC.PN5, UC.K1);
    b.rect(x + 6, yy - 1, 12, 3, g);
    if (u.thrust > 0.6) { b.px(x + 3, yy, g); b.px(x + 20, yy, g); }
  }
  if (L.BEAM) { const [x, y] = L.BEAM;
    const segs = 10, lit = Math.ceil(u.energy * segs - 0.01), low = u.energy < 0.25;
    const blink = (t * 4) % 2 < 1;
    for (let s = 0; s < segs; s++) {
      const yy = y + 66 - s * 6;
      const on = s < lit;
      const c = !on ? UC.TEALD : (low ? (blink ? UC.RED : UC.REDD) : (u.beamOn ? UC.T6 : UC.TEAL));
      b.rect(x + 10, yy, 10, 4, on && u.beamOn && s === lit - 1 && blink ? UC.WHT : c);
    }
    b.text(String(Math.round(u.energy * 100)).padStart(3, ' '), x + 15, y + 74, low ? UC.RED : UC.GRN, 1);
  }
  if (L.SPD) { const [x, y] = L.SPD, cx = x + 25, cy = y + 30;
    needle(b, cx, cy, (-130 + clamp(u.speed, 0, 104) / 100 * 260) * DEG, 18, UC.CYN);
    b.rect(cx - 1, cy - 1, 2, 2, UC.PN5);
    b.text(u.speed.toFixed(1).padStart(5, ' '), cx + 1, y + 68, UC.GRN, 1);
  }
  if (L.GRAV) { const [x, y] = L.GRAV, cx = x + 31, cy = y + 30, r = 26;
    // artificial horizon of the anti-grav field: real pitch + roll of the hull
    const pitch = Math.asin(clamp(u.F[1], -1, 1));
    const roll = Math.atan2(-u.R[1], u.U[1]);
    const sb = Math.sin(roll), cb = Math.cos(roll), kp = 0.8 / DEG;
    for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
      if (i * i + j * j > r * r + r * 0.6) continue;
      const s = -i * sb - j * cb + pitch * kp, a = i * cb - j * sb;
      let c = s > 0 ? (s > 16 ? UC.SKY2 : UC.SKY) : (s < -16 ? UC.GND2 : UC.GND);
      if (Math.abs(s) < 0.6) c = UC.T6;
      else for (let m = -4; m <= 4; m++) { if (m && Math.abs(s - m * 10 * kp * DEG) < 0.5 && Math.abs(a) < (m % 2 ? 4 : 8)) c = UC.M3; }
      b.px(cx + i, cy + j, c);
    }
    // field ring pulses: stability shown as ring segments
    const segs = Math.round(u.field * 24);
    for (let k = 0; k < 24; k++) { const p = b.pol(cx, cy, k / 24 * Math.PI * 2, r - 1); if (k < segs) b.px(Math.round(p[0]), Math.round(p[1]), u.field < 0.45 ? UC.RED : UC.CYN); }
    // fixed saucer symbol
    b.rect(cx - 9, cy, 6, 1, UC.MAG); b.rect(cx + 4, cy, 6, 1, UC.MAG); b.rect(cx - 2, cy - 1, 5, 3, UC.MAG); b.px(cx, cy - 2, UC.WHT);
    b.text(Math.round(u.field * 100) + '%', cx + 1, y + 74, u.field < 0.45 ? UC.RED : UC.GRN, 1);
  }
  if (L.BIO) drawBio(b, dt, t);
  if (L.HDG) { const [x, y] = L.HDG, cx = x + 30, cy = y + 30, r = 26;
    for (let d = 0; d < 360; d += 5) {
      const a = d * DEG - u.hdg;
      b.tick(cx, cy, a, d % 30 === 0 ? r - 4 : d % 10 === 0 ? r - 2 : r - 1, r - 1, d % 10 === 0 ? UC.M3 : UC.PU3);
      if (d % 30 === 0) {
        const lbl = d === 0 ? 'N' : d === 90 ? 'E' : d === 180 ? 'S' : d === 270 ? 'W' : String(d / 10);
        const q = b.pol(cx, cy, a, r - 9);
        b.text(lbl, Math.round(q[0]) + 1, Math.round(q[1]) - 2, d % 90 === 0 ? UC.CYN : UC.M3, 1);
      }
    }
    // moon bearing marker
    const ma = SUN_HDG - u.hdg, mq = b.pol(cx, cy, ma, r - 15);
    b.rect(Math.round(mq[0]) - 1, Math.round(mq[1]) - 1, 3, 3, UC.MCR);
    b.rect(cx, cy - r - 2, 1, 4, UC.MAG);
    b.rect(cx - 3, cy, 7, 1, UC.MAG); b.rect(cx, cy - 3, 1, 7, UC.MAG);
    b.text(String(Math.round(u.hdg / DEG) % 360).padStart(3, '0'), x + 31, y + 67, UC.GRN, 1);
  }
  if (L.AGL) { const [x, y] = L.AGL;
    const m = Math.round(clamp(u.agl, 0, 9999));
    const s = String(m).padStart(4, '0');
    for (let k = 0; k < 4; k++) b.seg(+s[k], x + 10 + k * 9, y + 12, u.agl < 12 ? UC.AMBL : UC.GRN, UC.GRND);
    const cx = x + 29, cy = y + 53;
    needle(b, cx, cy, (-90 + clamp(u.vs, -20, 20) / 20 * 150) * DEG, 17, UC.CYN);
    b.rect(cx - 1, cy - 1, 2, 2, UC.PN5);
  }
  if (L.CLK) { const [x, y] = L.CLK;
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0'), mm = String(now.getMinutes()).padStart(2, '0'), ss = now.getSeconds();
    const str = hh + mm;
    for (let k = 0; k < 4; k++) b.seg(+str[k], x + 7 + k * 9 + (k > 1 ? 5 : 0), y + 11, UC.CYN, UC.TEALD);
    if (now.getMilliseconds() < 500) { b.px(x + 26, y + 14, UC.CYN); b.px(x + 26, y + 17, UC.CYN); }
    for (let k = 0; k < 12; k++) b.px(x + 6 + k * 4, y + 22, k <= ss / 5 ? UC.MAG : UC.PN3);
    const blink = (t * 4) % 2 < 1;
    const on = {
      'TERRAIN': u.pullUp && blink, 'BEAM LO': u.energy < 0.25, 'OVERDRV': u.boostAmt > 0.5, 'FIELD': u.field < 0.45,
      'TOO HIGH': u.tooHigh && (INPUT.right || CTRL.beamKey || INPUT.touchBeam), 'LOCK': COWS.some(c => c.state === 3 || c.state === 6),
      'BEAM': u.beamOn, 'AUTO': CTRL.mode === 'auto',
    };
    for (const [name, col, lx, ly] of UI.lights) {
      const lit = on[name];
      const bg = col === 'R' ? (lit ? UC.RED : UC.REDD) : col === 'A' ? (lit ? UC.AMBL : UC.AMBD) : (lit ? UC.GRN : UC.GRND);
      b.rect(lx, ly, 29, 9, bg);
      b.text(name, lx + 15, ly + 2, lit ? UC.K0 : (col === 'R' ? UC.PU2 : col === 'A' ? UC.W3 : UC.TEALD), 1);
    }
  }
}

// green bio-scan: 360° sweep, cows as blips with persistence, heading-up
function drawBio(b, dt, t) {
  const [x, y] = UI.layout.BIO, cx = x + 48, cy = y + 41, R = 39, u = UFO, range = 420;
  const rad = d => Math.sqrt(Math.min(d, range) / range) * R;          // sqrt scale: the herd under you spreads out
  const prev = UI.sweep;
  UI.sweep = (UI.sweep + dt * 4.2) % (Math.PI * 2);
  for (const rr of [rad(50), rad(200)]) for (let a = 0; a < 64; a++) { if (a % 2) continue; const p = b.pol(cx, cy, a / 64 * Math.PI * 2, rr); b.px(Math.round(p[0]), Math.round(p[1]), UC.BIO1); }
  for (let k = 0; k < 4; k++) for (let rr = 3; rr < R; rr += 3) { const p = b.pol(cx, cy, k * Math.PI / 2, rr); b.px(Math.round(p[0]), Math.round(p[1]), UC.BIO1); }
  // sweep wedge (trailing glow)
  for (let k = 0; k < 10; k++) {
    const a = UI.sweep - k * 0.05, c = k < 2 ? UC.BIO3 : (k < 5 ? UC.BIO2 : UC.BIO1);
    const p = b.pol(cx, cy, a, R - 1); b.line(cx, cy, p[0], p[1], c);
  }
  const sh = Math.sin(u.hdg), ch = Math.cos(u.hdg);
  const passed = (a) => { let d = (UI.sweep - a) % (Math.PI * 2); if (d < 0) d += Math.PI * 2; return d < (UI.sweep - prev + Math.PI * 2) % (Math.PI * 2) + 1e-3; };
  for (const c of COWS) {
    if (c.state === 7) continue;
    const dx = wrapD(c.x - u.pos[0]), dz = wrapD(c.z - u.pos[2]);
    const fwd = dx * sh - dz * ch, rt = dx * ch + dz * sh;
    const d = Math.hypot(fwd, rt);
    if (d > range) continue;
    const a = Math.atan2(rt, fwd);
    let bl = UI.blips.get(c);
    if (passed(((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) || c.state === 3 || c.state === 6) { bl = t; UI.blips.set(c, t); }
    if (bl === undefined) continue;
    const age = t - bl;
    if (age > 1.6) continue;
    const k = rad(d) / Math.max(d, 1e-3);
    const px = Math.round(cx + rt * k), py = Math.round(cy - fwd * k);
    const col = c.state === 3 || c.state === 6 ? ((t * 8) % 2 < 1 ? UC.WHT : UC.BIO4) : (age < 0.4 ? UC.BIO4 : age < 0.9 ? UC.BIO3 : UC.BIO2);
    b.px(px, py, col); if (age < 0.5) { b.px(px + 1, py, col); b.px(px, py + 1, col); }
  }
  // own saucer + beam footprint
  b.rect(cx - 2, cy, 5, 1, UC.CYN); b.px(cx, cy - 1, UC.CYN);
  if (u.beamAmt > 0.3) b.circle(cx, cy, Math.max(1, Math.round(rad(u.beamR))), UC.T6);
  b.text(String(UFO.abducted).padStart(3, '0'), cx, y + 4, UC.BIO3, 1);
}

// ---- HUD (dome view) ---------------------------------------------------------------
function cowIcon(b, x, y, c) { b.rect(x, y + 1, 6, 3, c); b.px(x + 6, y, c); b.px(x + 7, y + 1, c); b.px(x, y + 4, c); b.px(x + 5, y + 4, c); b.px(x - 1, y + 1, c); }
function drawHUD(b, vis, t) {
  const W = VIEWPORT.UW, H = VIEWPORT.UH, u = UFO;
  const panelTop = H - UI.PH, cx = Math.floor(W / 2), hw = Math.min(124, Math.floor(W * 0.31));
  const top = Math.max(14, Math.ceil(40 * VIEWPORT.dpr / VIEWPORT.base)), bot = panelTop - 6;
  b.dm = vis;
  // cow reticles first (single colour, own shadow)
  const cows = [];
  for (const c of COWS) {
    if (c.state === 7) continue;
    const wp = cowWorld(c);
    const d = Math.hypot(wp[0] - u.pos[0], wp[2] - u.pos[2]);
    if (d > 260) continue;
    const p = projectPoint([wp[0], wp[1] + 1.2, wp[2]]);
    if (!p || p[1] > bot + 2 || p[1] < top + 16) continue;
    cows.push([c, p, d]);
  }
  const pass = (ox, oy, c, c2) => {
    b.ox = ox; b.oy = oy;
    // the ladder stays clear of the side read-outs; reticles may use the whole glass
    b.clip(cx - hw + 30, top + 16, cx + hw - 29, bot - 12);
    const fh = fwdOf(u.hdg), rh = rightOf(u.hdg);
    for (let a = -90; a <= 90; a += 10) {
      const ar = a * DEG, d = [fh[0] * Math.cos(ar), Math.sin(ar), fh[2] * Math.cos(ar)];
      const c0 = projectDir(d), c1 = projectDir(vnorm(vadd(d, vscl(rh, 0.05))));
      if (!c0 || !c1) continue;
      let ux = c1[0] - c0[0], uy = c1[1] - c0[1];
      const ul = Math.hypot(ux, uy) || 1; ux /= ul; uy /= ul;
      const nx = -uy, ny = ux;
      if (a === 0) { for (const s of [-1, 1]) b.line(c0[0] + ux * 12 * s, c0[1] + uy * 12 * s, c0[0] + ux * 100 * s, c0[1] + uy * 100 * s, c); continue; }
      for (const s of [-1, 1]) {
        const x0 = c0[0] + ux * 14 * s, y0 = c0[1] + uy * 14 * s, x1 = c0[0] + ux * 32 * s, y1 = c0[1] + uy * 32 * s;
        b.line(x0, y0, x1, y1, c, a < 0 ? 2 : 0);
        b.line(x1, y1, x1 + nx * (a > 0 ? 3 : -3), y1 + ny * (a > 0 ? 3 : -3), c);
        b.text(String(Math.abs(a)), x1 + ux * 8 * s, y1 + uy * 8 * s - 2, c, 1);
      }
    }
    // beam lock reticles on nearby cows
    b.clip(0, top + 16, W, bot + 4);
    for (const [cw, p, d] of cows) {
      const X = Math.round(p[0]), Y = Math.round(p[1]), s = clamp(Math.round(120 / Math.max(d, 20)), 2, 6);
      const isLock = cw === u.lockCow;
      const caught = cw.state === 3 || cw.state === 6;
      const k = isLock ? s + 3 + Math.round(Math.sin(t * 8)) : s;
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { b.line(X + sx * k, Y + sy * k, X + sx * (k - 2), Y + sy * k, caught ? c : c2); b.line(X + sx * k, Y + sy * k, X + sx * k, Y + sy * (k - 2), caught ? c : c2); }
      if (isLock && !caught) b.text(Math.round(d) + 'M', X + k + 3, Y - 2, c);
      if (caught) b.text('LOCK', X + 1, Y - k - 8, c, 1);
    }
    b.noclip();
    // boresight + velocity vector
    const bs = projectDir(u.F);
    if (bs) { const X = Math.round(bs[0]), Y = Math.round(bs[1]); b.line(X - 8, Y, X - 3, Y, c); b.line(X + 3, Y, X + 8, Y, c); b.line(X, Y - 3, X, Y - 1, c); b.px(X, Y + 2, c); }
    if (u.speed > 2) { const vv = projectDir(vnorm(u.vel)); if (vv) { const X = Math.round(vv[0]), Y = Math.round(vv[1]); b.circle(X, Y, 3, c); b.line(X - 6, Y, X - 4, Y, c); b.line(X + 4, Y, X + 6, Y, c); } }
    // heading tape
    const hd = u.hdg / DEG;
    b.clip(cx - hw + 20, top - 2, cx + hw - 19, top + 14);
    for (let d = Math.floor(hd - 40); d <= hd + 40; d++) {
      if (d % 5) continue;
      const X = Math.round(cx + (d - hd) * 2.4), big = d % 10 === 0;
      b.line(X, top + 8, X, top + (big ? 4 : 6), c);
      if (big) b.text(String(((d % 360) + 360) % 360 / 10 | 0).padStart(2, '0'), X + 1, top - 1, c, 1);
    }
    b.noclip();
    b.text('v', cx + 1, top + 9, c, 1);
    b.frame(cx - 9, top + 15, 19, 9, c);
    b.text(String(Math.round(hd) % 360).padStart(3, '0'), cx + 1, top + 17, c, 1);
    // speed / altitude / clearance
    const my = Math.round((top + bot) / 2) - 8, lx = cx - hw + 2, rx = cx + hw - 2;
    b.text('SPD', lx + 1, my - 8, c2); b.frame(lx, my - 2, 23, 9, c); b.text(u.speed.toFixed(0), lx + 12, my, c, 1);
    b.text('VS ' + (u.vs >= 0 ? '+' : '') + u.vs.toFixed(0), lx + 1, my + 11, c);
    b.text('FLD ' + Math.round(u.field * 100), lx + 1, my + 19, c2);
    b.text('ALT', rx - 1, my - 8, c2, 2); b.frame(rx - 25, my - 2, 26, 9, c); b.text(String(Math.round(u.pos[1])), rx - 12, my, c, 1);
    b.text('AGL ' + Math.round(u.agl), rx - 1, my + 11, c, 2);
    b.text('NRG ' + Math.round(u.energy * 100), rx - 1, my + 19, u.energy < 0.25 ? c : c2, 2);
    // abducted counter
    cowIcon(b, lx + 2, bot - 10, c); b.text('X ' + u.abducted, lx + 12, bot - 9, c);
    // narrow screens drop the clock column from the panel: keep local time on the glass
    if (!UI.layout.CLK) { const now = new Date(); b.text('LCL ' + String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0'), rx - 1, bot - 9, c2, 2); }
    // beam scope: the footprint seen from above with the cows inside it
    const sr = 13, scx = cx, scy = bot - 16;
    b.circle(scx, scy, sr, c2);
    if (u.beamAmt > 0.2) b.circle(scx, scy, Math.max(2, Math.round(sr * (0.55 + 0.45 * u.beamAmt))), c);
    const sh = Math.sin(u.hdg), ch = Math.cos(u.hdg), scale = sr / Math.max(u.beamR * 1.6, 6);
    for (const cw of COWS) {
      if (cw.state === 7) continue;
      const dx = wrapD(cw.x - u.pos[0]), dz = wrapD(cw.z - u.pos[2]);
      const f = dx * sh - dz * ch, r = dx * ch + dz * sh;
      if (Math.hypot(f, r) * scale > sr - 1) continue;
      b.rect(Math.round(scx + r * scale), Math.round(scy - f * scale), 2, 2, c);
    }
    b.px(scx, scy, c);
    // warnings
    const blink = (t * 4) % 2 < 1.2;
    const wy = my + 26;
    if (u.pullUp && blink) { b.frame(cx - 19, wy - 3, 39, 11, c); b.text('TERRAIN', cx + 1, wy, c, 1); }
    else if (u.depleted && blink) b.text('BEAM EMPTY', cx + 1, wy, c, 1);
    else if (u.energy < 0.25 && u.beamOn && blink) b.text('BEAM LOW', cx + 1, wy, c, 1);
    else if (u.tooHigh && (INPUT.right || CTRL.beamKey || INPUT.touchBeam) && blink) b.text('TOO HIGH', cx + 1, wy, c, 1);
  };
  pass(1, 1, UC.HUDK, UC.HUDK);
  pass(0, 0, UC.HUD, UC.HUD2);
  b.ox = 0; b.oy = 0; b.dm = 1;
}

// glass dome around the seat: curved struts + a faint teal sheen at the rim
function drawDome(b, vis) {
  const W = VIEWPORT.UW, H = VIEWPORT.UH;
  const pt = H - UI.PH + Math.round((1 - vis) * (UI.PH + 4));
  b.dm = Math.min(1, vis * 1.3);
  const cx = W / 2, rx = W * 0.62, ry = H * 0.92, cy = pt + 10;
  // dome edge ellipse + two side struts
  for (let a = -Math.PI; a <= 0; a += 0.004) {
    const x = Math.round(cx + Math.cos(a) * rx), y = Math.round(cy + Math.sin(a) * ry);
    if (y < 0 || y > pt) continue;
    b.px(x, y, UC.PN0); b.px(x + (x < cx ? -1 : 1), y, UC.PN0); b.px(x + (x < cx ? 1 : -1), y, UC.TEAL2);
  }
  for (const s of [-1, 1]) {
    for (let y = 0; y <= pt; y++) {
      const f = y / pt, x = Math.round(cx + s * (W * 0.47 + Math.pow(1 - f, 2) * W * 0.2));
      b.px(x, y, UC.PN0); b.px(x + s, y, UC.PN0); b.px(x - s, y, UC.PN3);
    }
  }
  b.dm = vis * 0.55;
  for (let k = 0; k < 9; k++) b.px(Math.round(cx - W * 0.33 + k * 2), Math.round(H * 0.16 - k), UC.T6);
  for (let k = 0; k < 4; k++) b.px(Math.round(cx - W * 0.33 + 22 + k * 2), Math.round(H * 0.16 - 11 - k), UC.T6);
  b.dm = 1;
}

function drawCursor(b) {
  const W = VIEWPORT.UW, H = VIEWPORT.UH;
  if (INPUT.touch && INPUT.stick) {
    const s = INPUT.stick, R = Math.round(Math.min(W, H) * 0.18);
    b.dm = 0.5; b.circle(Math.round(s.x0), Math.round(s.y0), R, UC.CYN); b.dm = 1;
    b.circle(Math.round(s.x), Math.round(s.y), 4, UC.WHT); b.circle(Math.round(s.x), Math.round(s.y), 5, UC.K0);
    return;
  }
  if (!INPUT.hasMouse || INPUT.mx < 0) return;
  const x = Math.round(INPUT.mx), y = Math.round(INPUT.my), c = UC.WHT, k = UC.K0;
  if (CAM.view === 0) {
    for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { b.line(x + dx * 6, y + dy * 6, x + dx * 3, y + dy * 6, c); b.line(x + dx * 6, y + dy * 6, x + dx * 6, y + dy * 3, c); }
    b.px(x, y, UC.CYN);
  } else {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (let r = 2; r <= 5; r++) { b.px(x + dx * r + dy, y + dy * r + dx, k); b.px(x + dx * r - dy, y + dy * r - dx, k); }
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (let r = 2; r <= 5; r++) b.px(x + dx * r, y + dy * r, c);
    if (CTRL.mode === 'player') { const cx = Math.floor(W / 2), cy = Math.floor(H / 2); b.dm = 0.5; b.px(cx, cy, c); b.px(cx - 1, cy, k); b.px(cx + 1, cy, k); b.dm = 1; }
  }
}

// "+1" tallies floating up from the saucer after each abduction
function drawPops(b, dt) {
  const u = UFO;
  for (let i = UI.pops.length - 1; i >= 0; i--) {
    const pp = UI.pops[i];
    pp.t += dt;
    if (pp.t > 1.3) { UI.pops.splice(i, 1); continue; }
    let x, y;
    if (CAM.cockpitVis > 0.5) { x = VIEWPORT.UW / 2; y = VIEWPORT.UH - UI.PH - 40 - pp.t * 26; }
    else {
      const p = projectPoint([u.pos[0], u.pos[1] + 7 + pp.t * 7, u.pos[2]]);
      if (!p) continue;
      x = p[0]; y = p[1] - 6;
    }
    b.dm = pp.t < 0.9 ? 1 : 1 - (pp.t - 0.9) / 0.4;
    const s = '+1', s2 = 'COW ' + pp.n;
    for (const [dx, dy] of [[1, 1], [-1, 0], [1, 0], [0, -1], [0, 1]]) b.textBig(s, x + dx, y + dy, UC.K0, 1, 2);
    b.textBig(s, x, y, (pp.t * 10 | 0) % 2 ? UC.WHT : UC.T6, 1, 2);
    b.text(s2, x + 1, y + 13, UC.K0, 1); b.text(s2, x, y + 12, UC.CYN, 1);
    b.dm = 1;
  }
}

function drawUI(dt, t) {
  const b = UI.buf;
  if (!b) return;
  b.clear();
  const vis = CAM.cockpitVis;
  if (vis > 0.01) {
    const W = VIEWPORT.UW, H = VIEWPORT.UH;
    const y0 = H - UI.PH + Math.round((1 - vis) * (UI.PH + 4));
    drawDome(b, vis);
    if (y0 < H && UI.panel.w === W) {
      const skip = Math.max(0, -y0), rows = Math.min(UI.PH, H - y0) - skip;
      if (rows > 0) b.d.set(UI.panel.d.subarray(skip * W, (skip + rows) * W), (y0 + skip) * W);
      b.clip(0, y0, W, H); b.oy = y0;
      drawInstruments(b, dt, t);
      b.oy = 0; b.noclip();
    }
    if (vis > 0.6) drawHUD(b, (vis - 0.6) / 0.4, t);
  }
  drawPops(b, dt);
  if (TUT.guide && GAME.state === 'play') drawTutGuide(b, t);
  if (GAME.state === 'play') drawCursor(b);
  uctx.putImageData(b.img, 0, 0);
}
