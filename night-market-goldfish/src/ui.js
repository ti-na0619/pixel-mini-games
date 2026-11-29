
/* ============================ CANVAS 2D UI ============================
   Every glyph is rendered then alpha-thresholded (no anti-aliasing) and
   recoloured to the palette. If Google Fonts are unreachable a built-in
   5x7 bitmap font keeps the pixel look.                                */
const GLYPHS = {
  'A': [14, 17, 17, 17, 31, 17, 17], 'B': [30, 17, 17, 30, 17, 17, 30], 'C': [14, 17, 16, 16, 16, 17, 14], 'D': [28, 18, 17, 17, 17, 18, 28],
  'E': [31, 16, 16, 30, 16, 16, 31], 'F': [31, 16, 16, 30, 16, 16, 16], 'G': [14, 17, 16, 23, 17, 17, 15], 'H': [17, 17, 17, 31, 17, 17, 17],
  'I': [14, 4, 4, 4, 4, 4, 14], 'J': [7, 2, 2, 2, 2, 18, 12], 'K': [17, 18, 20, 24, 20, 18, 17], 'L': [16, 16, 16, 16, 16, 16, 31],
  'M': [17, 27, 21, 21, 17, 17, 17], 'N': [17, 17, 25, 21, 19, 17, 17], 'O': [14, 17, 17, 17, 17, 17, 14], 'P': [30, 17, 17, 30, 16, 16, 16],
  'Q': [14, 17, 17, 17, 21, 18, 13], 'R': [30, 17, 17, 30, 20, 18, 17], 'S': [15, 16, 16, 14, 1, 1, 30], 'T': [31, 4, 4, 4, 4, 4, 4],
  'U': [17, 17, 17, 17, 17, 17, 14], 'V': [17, 17, 17, 17, 17, 10, 4], 'W': [17, 17, 17, 21, 21, 21, 10], 'X': [17, 17, 10, 4, 10, 17, 17],
  'Y': [17, 17, 17, 10, 4, 4, 4], 'Z': [31, 1, 2, 4, 8, 16, 31],
  '0': [14, 17, 19, 21, 25, 17, 14], '1': [4, 12, 4, 4, 4, 4, 14], '2': [14, 17, 1, 2, 4, 8, 31], '3': [31, 2, 4, 2, 1, 17, 14],
  '4': [2, 6, 10, 18, 31, 2, 2], '5': [31, 16, 30, 1, 1, 17, 14], '6': [6, 8, 16, 30, 17, 17, 14], '7': [31, 1, 2, 4, 8, 8, 8],
  '8': [14, 17, 17, 14, 17, 17, 14], '9': [14, 17, 17, 15, 1, 2, 12],
  ' ': [0, 0, 0, 0, 0, 0, 0], '.': [0, 0, 0, 0, 0, 12, 12], ',': [0, 0, 0, 0, 12, 4, 8], ':': [0, 12, 12, 0, 12, 12, 0],
  '!': [4, 4, 4, 4, 4, 0, 4], '?': [14, 17, 1, 2, 4, 0, 4], '-': [0, 0, 0, 31, 0, 0, 0], '+': [0, 4, 4, 31, 4, 4, 0],
  '/': [0, 1, 2, 4, 8, 16, 0], '(': [2, 4, 8, 8, 8, 4, 2], ')': [8, 4, 2, 2, 2, 4, 8], "'": [12, 4, 8, 0, 0, 0, 0],
  '%': [24, 25, 2, 4, 8, 19, 3], '#': [10, 10, 31, 10, 31, 10, 10], '*': [0, 4, 21, 14, 21, 4, 0], '=': [0, 0, 31, 0, 31, 0, 0],
  '<': [2, 4, 8, 16, 8, 4, 2], '>': [8, 4, 2, 1, 2, 4, 8], '&': [12, 18, 20, 8, 21, 18, 13], '•': [0, 0, 14, 14, 14, 0, 0],
  '·': [0, 0, 0, 4, 0, 0, 0], 'x': [0, 0, 17, 10, 4, 10, 17], '★': [4, 4, 31, 14, 14, 27, 17], '_': [0, 0, 0, 0, 0, 0, 31],
  '→': [0, 4, 2, 31, 2, 4, 0], '←': [0, 4, 8, 31, 8, 4, 0], '↑': [4, 14, 21, 4, 4, 4, 0], '↓': [0, 4, 4, 4, 21, 14, 4], '▶': [8, 12, 14, 15, 14, 12, 8],
  '~': [0, 0, 8, 21, 2, 0, 0], '"': [10, 10, 10, 0, 0, 0, 0],
};

const FISH_MAPS = [
  [['aa...aa.', '.aaaaaba', '..aaaaea', '.aaaaaaa', 'aa...aa.'], ['.a...aa.', 'aaaaaaba', '..aaaaea', 'aaaaaaaa', '.a...aa.']],
  [['ww...aw.', '.waawaba', '..awaaea', '.wawaaaa', 'ww...aw.'], ['.w...aw.', 'wwaawaba', '..awaaea', 'wwawaaaa', '.w...aw.']],
  [['aa...ae.', '.aaaaabb', '..aaaaaa', '.aaaaabb', 'aa...ae.'], ['.a...ae.', 'aaaaaabb', '..aaaaaa', 'aaaaaabb', '.a...ae.']],
  [['a......aa.', 'aa.aaaaaba', '.aaacaaaea', 'aa.aaaaaaa', 'a......aa.'], ['.a.....aa.', 'aaaaaaaaba', '..aacaaaea', 'aaaaaaaaaa', '.a.....aa.']],
];
const FISH_COLS = [
  { a: K.ORANGE, b: K.LORANGE, c: K.RED, e: K.INK, w: K.WHITE },
  { a: K.RED, b: K.LPINK, c: K.DRED, e: K.INK, w: K.WHITE },
  { a: K.NIGHT, b: K.MAUVE, c: K.PLUM, e: K.GREY, w: K.WHITE },
  { a: K.GOLD, b: K.CREAM, c: K.LORANGE, e: K.INK, w: K.WHITE },
];

const TIPS = [
  ['SLIDE IN FROM THE SIDE - FISH IGNORE A SLOW POI.', '從旁邊慢慢靠近，魚不怕慢慢移動的網子。'],
  ['YOUR SHADOW SPOOKS THEM. DIP AWAY FROM THE SCHOOL.', '網子的影子會嚇到魚，在魚群旁邊入水。'],
  ['A WET POI IS WEAK. DON\'T TRY THE KOI LAST!', '紙網濕了會變弱，別留到最後才撈錦鯉！'],
  ['BRISK LIFT, NOT A YANK. THE PAPER HATES JERKS.', '往上抬要俐落但別猛扯，紙網怕突然用力。'],
  ['FAST SWEEPS UNDERWATER TEAR THE PAPER.', '在水裡移動太快，紙網會破掉。'],
  ['SCOOP 2+ FISH AT ONCE FOR A COMBO BONUS.', '一次撈起兩條以上，有連撈加分。'],
  ['A DEEP SCOOP REACHES MORE FISH BUT STRAINS THE PAPER.', '沉到深處撈得到更多魚，但紙網比較吃力。'],
];
const TIPS_AR = [
  ['TAP WHERE A SCHOOL IS RESTING, THEN STAY PUT.', '點魚群停留的地方，然後網子別亂動。'],
  ['ZOOM OUT ANY TIME TO PICK A BETTER SPOT.', '隨時可以拉遠，換個更好的位置。'],
  ['THE MINI-MAP SHOWS WHICH PART OF THE POOL YOU SEE.', '小地圖會顯示你正在看魚池的哪一塊。'],
];

const UI = {
  cv: null, ctx: null, W: 160, H: 340, buttons: [], cache: new Map(), pressed: null,
  fonts: { title: false, data: false, checked: false }, dataPx: 16, dataPxL: 24, dataCap: 7, dataCapL: 10,
  sprites: {}, bowl: { x: 2, y: 3, w: 44, h: 31 }, bowlRX: 18, bowlRY: 6,
  loading: { p: 0, shown: 0, label: 'BOOTING', done: false, events: [] }, blink: 0, err: null,

  init(cv) { this.cv = cv; this.ctx = cv.getContext('2d', { alpha: true }); this.ctx.imageSmoothingEnabled = false; this.buildSprites(); },
  resize(W, H) {
    this.W = W; this.H = H; this.cv.width = W; this.cv.height = H; this.ctx.imageSmoothingEnabled = false;
  },
  bowlCenter() { return [this.bowl.x + 22, this.bowl.y + 10]; },

  /* ------------------------------ fonts ------------------------------ */
  async loadFonts() {
    try {
      if (!document.fonts || !document.fonts.load) throw new Error('no FontFaceSet');
      const timeout = new Promise((r) => setTimeout(() => r(null), 3500));
      const res = await Promise.race([Promise.all([
        document.fonts.load('8px "Press Start 2P"', 'GOLDFISH').catch(() => []),
        document.fonts.load('16px "VT323"', 'GOLDFISH').catch(() => []),
      ]), timeout]);
      if (res) { this.fonts.title = res[0].length > 0; this.fonts.data = res[1].length > 0; }
    } catch (e) { /* fall back to bitmap font */ }
    if (this.fonts.data) {
      const c = document.createElement('canvas').getContext('2d');
      c.font = '100px "VT323"';
      const m = c.measureText('H');
      const r = (m.actualBoundingBoxAscent || 60) / 100;
      this.dataPx = Math.max(8, Math.round(7 / r)); this.dataPxL = Math.max(12, Math.round(10 / r));
    }
    this.fonts.checked = true;
    this.cache.clear();
  },
  // style: 'T1' title 8px, 'T2' title 16px, 'D' data, 'DL' data large
  textImg(str, st, color, outline) {
    const key = st + '|' + color + '|' + (outline || '') + '|' + str;
    let c = this.cache.get(key);
    if (c) return c;
    const { mask, mw, mh, adv, cap } = CJK_RE.test(str) ? this.cjkMask(str, st) : this.latinMask(str, st);
    const pad = outline ? 1 : 0, ow = mw + pad * 2, oh = mh + pad * 2;
    const out = document.createElement('canvas'); out.width = ow; out.height = oh;
    const og = out.getContext('2d', { willReadFrequently: true }), img = og.createImageData(ow, oh), D = img.data;
    const rgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
    const fc = rgb(color), oc = outline ? rgb(outline) : null;
    for (let y = 0; y < oh; y++) for (let x = 0; x < ow; x++) {
      const mx = x - pad, my = y - pad;
      const on = mx >= 0 && my >= 0 && mx < mw && my < mh && mask[my * mw + mx];
      const o = (y * ow + x) * 4;
      if (on) { D[o] = fc[0]; D[o + 1] = fc[1]; D[o + 2] = fc[2]; D[o + 3] = 255; continue; }
      if (oc) {
        let near = false;
        for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1; dx++) {
          const ax = mx + dx, ay = my + dy;
          if (ax >= 0 && ay >= 0 && ax < mw && ay < mh && mask[ay * mw + ax]) { near = true; break; }
        }
        if (near) { D[o] = oc[0]; D[o + 1] = oc[1]; D[o + 2] = oc[2]; D[o + 3] = 255; }
      }
    }
    og.putImageData(img, 0, 0);
    c = { cv: out, w: adv, cap, pad };
    if (this.cache.size > 500) this.cache.clear();
    this.cache.set(key, c);
    return c;
  },
  latinMask(str, st) {
    const title = st[0] === 'T', web = title ? this.fonts.title : this.fonts.data;
    let mask, mw, mh, adv, cap;
    if (web) {
      const px = st === 'T1' ? 8 : st === 'T2' ? 16 : st === 'D' ? this.dataPx : this.dataPxL;
      const fam = title ? '"Press Start 2P"' : '"VT323"';
      const t = document.createElement('canvas'), g = t.getContext('2d', { willReadFrequently: true });
      g.font = px + 'px ' + fam;
      const mH = g.measureText('H'), m = g.measureText(str);
      cap = Math.round(mH.actualBoundingBoxAscent || px * 0.8);
      const desc = Math.ceil(px * 0.3);
      mw = Math.max(1, Math.ceil(m.width) + 2); mh = cap + desc + 2; adv = Math.round(m.width);
      t.width = mw; t.height = mh;
      g.font = px + 'px ' + fam; g.textBaseline = 'alphabetic'; g.fillStyle = '#fff';
      g.fillText(str, 0, cap);
      const d = g.getImageData(0, 0, mw, mh).data;
      mask = new Uint8Array(mw * mh);
      for (let i = 0; i < mw * mh; i++) mask[i] = d[i * 4 + 3] >= 120 ? 1 : 0;
    } else {
      const s = st === 'T2' ? 2 : 1, step = title ? 8 : st === 'DL' ? 7 : 6, bold = st === 'DL';
      const chars = [...str.toUpperCase().replace(/[^\x20-\x7e•·★→←↑↓▶]/g, '?')];
      const raw = [...str];
      adv = chars.length * step * s; mw = adv + 1; cap = 7 * s; mh = cap + 1;
      mask = new Uint8Array(mw * mh);
      chars.forEach((ch, i) => {
        const g = GLYPHS[raw[i] === 'x' ? 'x' : ch] || GLYPHS['?'];
        for (let r = 0; r < 7; r++) for (let b = 0; b < 5; b++) if (g[r] & (16 >> b)) {
          for (let yy = 0; yy < s; yy++) for (let xx = 0; xx < s + (bold ? 1 : 0); xx++) mask[(r * s + yy) * mw + i * step * s + b * s + xx] = 1;
        }
      });
    }
    return { mask, mw, mh, adv, cap };
  },
  /* Chinese: 11x11 pixel glyphs on a 12px advance, sitting on the same baseline as the Latin runs
     around them (digits, "x2", "HTTPS"...). T2 doubles every pixel. */
  cjkMask(str, st) {
    const s = st === 'T2' ? 2 : 1, F = ZH_FONT, A = F.adv * s, runs = [];
    for (const ch of str) {
      const k = CJK_RE.test(ch) && ZhFont.has(ch), last = runs[runs.length - 1];
      if (last && last.k === k) last.s += ch; else runs.push({ k, s: ch });
    }
    let B = (F.base + 1) * s, below = (F.h - F.base - 1) * s, adv = 0;   // B: first row under the letters
    for (const r of runs) if (!r.k) { r.m = this.latinMask(r.s, st); B = Math.max(B, r.m.cap); below = Math.max(below, r.m.mh - r.m.cap); }
    for (const r of runs) { r.x = adv; adv += r.k ? [...r.s].length * A : r.m.adv; }
    const mw = adv + 2, mh = B + below, mask = new Uint8Array(mw * mh), top = B - (F.base + 1) * s;
    for (const r of runs) {
      if (r.k) {
        let x0 = r.x;
        for (const ch of r.s) {
          const gi = ZhFont.index.get(ch);
          for (let y = 0; y < F.h; y++) for (let x = 0; x < F.w; x++) if (ZhFont.px(gi, x, y)) {
            for (let yy = 0; yy < s; yy++) for (let xx = 0; xx < s; xx++) mask[(top + y * s + yy) * mw + x0 + x * s + xx] = 1;
          }
          x0 += A;
        }
      } else {
        const m = r.m, oy = B - m.cap;
        for (let y = 0; y < m.mh; y++) for (let x = 0; x < m.mw; x++) {
          if (m.mask[y * m.mw + x] && x + r.x < mw && y + oy >= 0 && y + oy < mh) mask[(y + oy) * mw + x + r.x] = 1;
        }
      }
    }
    return { mask, mw, mh, adv, cap: B };
  },
  text(str, x, y, st = 'D', color = K.CREAM, align = 'l', outline = K.INK) {
    const t = this.textImg(String(str), st, color, outline);
    const dx = align === 'c' ? Math.round(x - t.w / 2) : align === 'r' ? Math.round(x - t.w) : Math.round(x);
    this.ctx.drawImage(t.cv, dx - t.pad, Math.round(y) - t.pad);
    return t.w;
  },
  tw(str, st = 'D') { return this.textImg(String(str), st, K.WHITE, null).w; },
  capH(st) { return this.textImg(I18N.zh ? '中' : 'H', st, K.WHITE, null).cap; },
  // wrap text to width (word wrap on spaces / bullets)
  wrap(str, st, maxW) {
    if (this.tw(str, st) <= maxW) return [str];
    const parts = str.split(' • ');
    if (parts.length > 1 && parts.every((p) => this.tw(p, st) <= maxW)) return parts;
    // break between words, and between Chinese characters (punctuation stays with its neighbour)
    const toks = []; let sp = false;
    for (const ch of str) {
      if (ch === ' ') { sp = true; continue; }
      const cjk = CJK_RE.test(ch), last = toks[toks.length - 1];
      const glue = last && !sp && (/[「『（]$/.test(last.s) || (cjk ? /[，。！？：；、）」』…～]/.test(ch) : !last.cjk));
      if (glue) { last.s += ch; last.cjk = cjk; } else toks.push({ s: ch, sp: sp && toks.length > 0, cjk });
      sp = false;
    }
    const lines = []; let cur = '';
    for (const t of toks) {
      const cand = cur ? cur + (t.sp ? ' ' : '') + t.s : t.s;
      if (cur && this.tw(cand, st) > maxW) {
        // Chinese reads better broken after a comma / colon than mid-phrase, if that still fills half the line
        const cut = Math.max(...['，', '、', '：', '；'].map((c) => cur.lastIndexOf(c)));
        if (cut > 0 && cut < cur.length - 1 && this.tw(cur.slice(0, cut + 1), st) >= maxW * 0.5) {
          lines.push(cur.slice(0, cut + 1)); cur = cur.slice(cut + 1) + (t.sp ? ' ' : '') + t.s;
          if (this.tw(cur, st) > maxW) { lines.push(cur.slice(0, -t.s.length).trimEnd()); cur = t.s; }
        } else { lines.push(cur); cur = t.s; }
      } else cur = cand;
    }
    if (cur) lines.push(cur);
    return lines;
  },

  /* --------------------------- pixel primitives --------------------------- */
  rect(x, y, w, h, c) { this.ctx.fillStyle = c; this.ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); },
  frame(x, y, w, h, c) { this.rect(x, y, w, 1, c); this.rect(x, y + h - 1, w, 1, c); this.rect(x, y, 1, h, c); this.rect(x + w - 1, y, 1, h, c); },
  dither(x, y, w, h, c, level) {   // level 0..16 ordered-dither coverage
    const g = this.ctx; g.fillStyle = c; x = Math.round(x); y = Math.round(y);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (BAYER4[((y + j) & 3) * 4 + ((x + i) & 3)] < level) g.fillRect(x + i, y + j, 1, 1);
  },
  ditherPattern(c, level) {
    const key = c + level;
    if (!this._pats) this._pats = {};
    if (this._pats[key]) return this._pats[key];
    const t = document.createElement('canvas'); t.width = 4; t.height = 4; const g = t.getContext('2d'); g.fillStyle = c;
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) if (BAYER4[j * 4 + i] < level) g.fillRect(i, j, 1, 1);
    return (this._pats[key] = this.ctx.createPattern(t, 'repeat'));
  },
  ditherFill(x, y, w, h, c, level) { const g = this.ctx; g.save(); g.fillStyle = this.ditherPattern(c, level); g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); g.restore(); },
  ellipse(g, cx, cy, rx, ry, c) {
    g.fillStyle = c;
    for (let y = Math.ceil(cy - ry); y <= Math.floor(cy + ry); y++) {
      const t = (y + 0.5 - cy) / ry; if (Math.abs(t) > 1) continue;
      const hw = rx * Math.sqrt(1 - t * t);
      const x0 = Math.round(cx - hw), x1 = Math.round(cx + hw);
      if (x1 > x0) g.fillRect(x0, y, x1 - x0, 1);
    }
  },
  mapSprite(rows, cols, scale = 1, outline = null) {
    const w = rows[0].length, h = rows.length, p = outline ? 1 : 0;
    const t = document.createElement('canvas'); t.width = w * scale + p * 2; t.height = h * scale + p * 2;
    const g = t.getContext('2d');
    if (outline) {
      g.fillStyle = outline;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (rows[y][x] !== '.') for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) g.fillRect(x * scale + p + dx, y * scale + p + dy, scale, scale);
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const ch = rows[y][x]; if (ch === '.') continue; g.fillStyle = cols[ch] || K.WHITE; g.fillRect(x * scale + p, y * scale + p, scale, scale); }
    return t;
  },

  /* ------------------------------ sprites ------------------------------ */
  buildSprites() {
    const S = this.sprites;
    S.fish = FISH_MAPS.map((fr, sp) => fr.map((rows) => this.mapSprite(rows, FISH_COLS[sp])));
    S.fishL = FISH_MAPS.map((fr, sp) => fr.map((rows) => this.mapSprite(rows.map((r) => [...r].reverse().join('')), FISH_COLS[sp])));
    S.icon = FISH_MAPS.map((fr, sp) => this.mapSprite(fr[0], FISH_COLS[sp], 2, K.INK));
    S.iconDim = FISH_MAPS.map((fr) => this.mapSprite(fr[0], { a: K.DUSK, b: K.DUSK, c: K.DUSK, e: K.NIGHT, w: K.DUSK }, 2, K.INK));
    S.bowl = this.makeBowl();
    S.spkOn = this.mapSprite(['...k....', '..kk.w..', 'kkwk..w.', 'kwwk.w.w', 'kwwk.w.w', 'kkwk..w.', '..kk.w..', '...k....'], { k: K.INK, w: K.CREAM });
    S.spkOff = this.mapSprite(['...k....', '..kk....', 'kkwkr..r', 'kwwk.rr.', 'kwwk.rr.', 'kkwkr..r', '..kk....', '...k....'], { k: K.INK, w: K.GREY, r: K.RED });
    S.phone = this.mapSprite([
      '.kkkkkkkkk.', 'kwwwwwwwwwk', 'kwbbbbbbbwk', 'kwbccccbbwk', 'kwbcbbbcbwk', 'kwbcbbbcbwk', 'kwbcbbbcbwk', 'kwbbcccbbwk',
      'kwbbbgbbbwk', 'kwbbbgbbbwk', 'kwbbbbbbbwk', 'kwbbbbbbbwk', 'kwbbbbbbbwk', 'kwwwwwwwwwk', 'kwwwkkkwwwk', 'kwwwwwwwwwk', '.kkkkkkkkk.'],
    { k: K.INK, w: K.LGREY, b: K.DBLUE, c: K.GREEN, g: K.LGREEN });
  },
  makeBowl() {
    const w = 44, h = 31, t = document.createElement('canvas'); t.width = w; t.height = h;
    const g = t.getContext('2d'), cx = 22, cy = 10;
    const m = new Uint8Array(w * h);   // 1 body, 2 rim, 3 water, 4 inner wall
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const ex = (x + 0.5 - cx) / 21, ey = (y + 0.5 - cy) / 8;
      const inRim = ex * ex + ey * ey <= 1;
      const ty = (y + 0.5 - cy) / 17, bodyHW = 21 * (1 - 0.62 * ty * ty);
      const inBody = y + 0.5 >= cy && ty <= 1 && Math.abs(x + 0.5 - cx) <= bodyHW;
      const foot = y >= 26 && y <= 28 && Math.abs(x + 0.5 - cx) <= 7;
      if (inRim || inBody || foot) m[y * w + x] = 1;
      if (inRim) {
        m[y * w + x] = 2;
        const ix = (x + 0.5 - cx) / 18.2, iy = (y + 0.5 - cy) / 6.4;
        if (ix * ix + iy * iy <= 1) m[y * w + x] = 4;
        const wx = (x + 0.5 - cx) / 18, wy = (y + 0.5 - cy - 0.6) / 5.8;
        if (wx * wx + wy * wy <= 1 && m[y * w + x] === 4) m[y * w + x] = 3;
      }
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = m[y * w + x]; if (!k) continue;
      let c;
      const b = bayerAt(x, y);
      if (k === 1) { const s = (x - cx) / 21 * 0.55 + (y - cy) / 18 * 0.55; c = s + b * 0.5 < 0.35 ? K.WHITE : s + b * 0.5 < 0.68 ? K.LGREY : K.GREY; }
      else if (k === 2) c = (x - cx) > 12 && b > 0.5 ? K.LGREY : K.WHITE;
      else if (k === 4) c = K.LGREY;
      else { const d = Math.hypot((x - cx) / 18, (y - cy) / 6); c = d + (b - 0.5) * 0.35 < 0.55 ? K.BBLUE : K.CYAN; }
      g.fillStyle = c; g.fillRect(x, y, 1, 1);
    }
    // 1px ink outline around the silhouette
    g.fillStyle = K.INK;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (m[y * w + x]) continue;
      if ((x > 0 && m[y * w + x - 1]) || (x < w - 1 && m[y * w + x + 1]) || (y > 0 && m[(y - 1) * w + x]) || (y < h - 1 && m[(y + 1) * w + x])) g.fillRect(x, y, 1, 1);
    }
    return t;
  },
  poiIcon(stage, tint, blinkOn) {
    const key = 'poi' + stage + tint + (blinkOn ? 1 : 0);
    if (this.sprites[key]) return this.sprites[key];
    const t = document.createElement('canvas'); t.width = 13; t.height = 19; const g = t.getContext('2d');
    const ring = tint === 'pink' ? [K.LPINK, K.PINK] : [K.LGREEN, K.GREEN];
    const cx = 6.5, cy = 6.5;
    for (let y = 0; y < 19; y++) for (let x = 0; x < 13; x++) {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      let c = null;
      if (d <= 4.4) {
        if (stage === 0) c = (bayerAt(x, y) > 0.8 && d > 2.5) ? K.LGREY : K.WHITE;
        else if (stage === 1) c = d < 2.2 ? K.GREY : d < 3.4 ? (bayerAt(x, y) > 0.5 ? K.GREY : K.LGREY) : K.LGREY;
        else if (stage === 2) c = d < 2.6 ? K.MAUVE : K.GREY;
        else c = d > 3.3 && bayerAt(x, y) > 0.45 ? K.LGREY : null;
      } else if (d <= 5.9) c = (x + y) % 5 === 0 ? ring[0] : ring[1];
      else if (d <= 6.9) c = stage >= 2 && blinkOn ? K.RED : K.INK;
      if (y >= 12 && x >= 5 && x <= 7) c = x === 5 || x === 7 ? K.INK : ring[1];
      if (y === 18 && x >= 5 && x <= 7) c = K.INK;
      if (c) { g.fillStyle = c; g.fillRect(x, y, 1, 1); }
    }
    if (stage === 2) { g.fillStyle = K.INK; [[5, 4], [6, 5], [6, 6], [7, 7], [5, 8]].forEach(([x, y]) => g.fillRect(x, y, 1, 1)); }
    return (this.sprites[key] = t);
  },
  miniPoi(ok, tint) {
    const key = 'mini' + ok + tint; if (this.sprites[key]) return this.sprites[key];
    const ring = !ok ? K.MAUVE : tint === 'pink' ? K.PINK : K.GREEN;
    const rows = ['.kkk.', 'krrrk', 'krprk', 'krrrk', '.kkk.', '..k..', '..r..', '..k..'];
    const s = this.mapSprite(rows, { k: K.INK, r: ring, p: ok ? K.WHITE : K.INK }, 1);
    return (this.sprites[key] = s);
  },

  /* ------------------------------ buttons ------------------------------ */
  button(id, x, y, w, h, label, st = 'T1', base = K.ORANGE, fg = K.CREAM) {
    x = Math.round(x); y = Math.round(y);
    const down = this.pressed === id;
    this.rect(x, y + 1, w, h, K.INK);
    const oy = down ? 1 : 0;
    this.rect(x + 1, y + oy, w - 2, h, K.INK);
    this.rect(x, y + 1 + oy, w, h - 2, K.INK);
    this.rect(x + 1, y + 1 + oy, w - 2, h - 2, base);
    this.rect(x + 2, y + 1 + oy, w - 4, 1, K.YELLOW);
    this.ditherFill(x + 1, y + h - 4 + oy, w - 2, 2, K.DRED, 8);
    const ch = this.capH(st);
    this.text(label, x + w / 2, y + oy + Math.floor((h - ch) / 2), st, fg, 'c', K.INK);
    this.buttons.push({ id, x, y, w, h });
  },
  hit(x, y) {
    for (let i = this.buttons.length - 1; i >= 0; i--) { const b = this.buttons[i]; if (x >= b.x - 3 && x < b.x + b.w + 3 && y >= b.y - 3 && y < b.y + b.h + 3) return b; }
    return null;
  },
  action(id) {
    if (id === 'start' || id === 'again') { this.tip = null; G.startGame(); }
    else if (id === 'retry') G.retryMotion();
    else if (id === 'touch') G.useTouchMode();
    else if (id === 'mute') { if (!Sfx.ctx) Sfx.init(); Sfx.setMuted(!Sfx.muted); if (!Sfx.muted) Sfx.click(); }
    else if (id === 'recenter') G.recenter();
    else if (id === 'view') { G.toggleView(); if (!Sfx.ctx) Sfx.init(); Sfx.click(); }
    else if (id === 'zoomout') G.zoomOut();
    else if (id === 'zoomin') G.zoomBackIn();
    else if (id === 'lang') { I18N.set(I18N.zh ? 'en' : 'zh'); this.cache.clear(); this.tip = null; if (!Sfx.ctx) Sfx.init(); Sfx.click(); }
  },

  /* ------------------------------ drawing ------------------------------ */
  draw(dt) {
    const g = this.ctx;
    this.blink += dt;
    g.clearRect(0, 0, this.W, this.H);
    this.buttons = [];
    const st = G.state;
    if (this.err) { this.drawError(); return; }
    if (st === 'loading') { this.drawLoading(dt); return; }
    if (st === 'title') this.drawTitle();
    else if (st === 'calib') this.drawCalib();
    else if (st === 'play' || st === 'over') this.drawHUD();
    else if (st === 'results') this.drawResults();
    this.drawToasts();
    this.muteButton();
  },
  muteButton() {
    const x = this.W - 12, y = 3;
    this.ctx.drawImage(Sfx.muted || !Sfx.ctx ? this.sprites.spkOff : this.sprites.spkOn, x, y);
    this.buttons.push({ id: 'mute', x: x - 1, y: y - 1, w: 11, h: 10 });
  },
  drawLoading(dt) {
    const W = this.W, H = this.H, L = this.loading;
    this.rect(0, 0, W, H, K.INK);
    this.ditherFill(0, 0, W, H, K.NIGHT, 6);
    L.shown = Math.min(L.p, L.shown + dt * 1.4);
    for (const [p, l] of L.events) if (p <= L.shown + 0.02) L.label = l;   // stage label tracks the visible bar
    const lbl = I18N.zh ? L.label.replace(/^[A-Z !]+/, (m) => LOAD_ZH[m.trim()] ? LOAD_ZH[m.trim()] + ' ' : m).trim() : L.label;
    const bw = Math.min(110, W - 30), bh = 9, bx = Math.round((W - bw) / 2), by = Math.round(H / 2);
    this.text(say('NIGHT MARKET', '夏日夜市'), W / 2, by - 40, 'T1', K.YELLOW, 'c');
    this.text(say('GOLDFISH', '撈金魚'), W / 2, by - 28 + (I18N.zh ? 2 : 0), 'T1', K.ORANGE, 'c');
    this.frame(bx - 2, by - 2, bw + 4, bh + 4, K.CREAM);
    this.rect(bx - 1, by - 1, bw + 2, bh + 2, K.INK);
    const fw = Math.round(bw * L.shown);
    for (let i = 0; i < fw; i += 4) this.rect(bx + i, by, Math.min(3, fw - i), bh, i + 4 >= fw ? K.YELLOW : K.ORANGE);
    this.rect(bx, by, fw, 1, K.LORANGE);
    // little fish leading the bar
    const fr = Math.floor(this.blink * 6) % 2;
    this.ctx.drawImage(this.sprites.fish[0][fr], bx + fw - 4, by - 9);
    this.text(String(Math.floor(L.shown * 100)).padStart(3, ' ') + '%', W / 2, by + bh + 6, 'D', K.CREAM, 'c');
    this.text(lbl, W / 2, by + bh + 7 + this.capH('D') + 4, 'D', K.MAUVE, 'c');
    this.text(G.assetPath === 'main-thread' ? 'MAIN THREAD' : 'WEB WORKER', W / 2, H - 16, 'D', K.PLUM, 'c', null);
  },
  drawTitle() {
    const W = this.W, H = this.H, t = this.blink, zh = I18N.zh;
    const ly = Math.round(H * 0.13), cd = this.capH('D');
    this.ditherFill(0, ly - 10, W, 63 + cd, K.INK, 13);
    this.rect(0, ly - 11, W, 1, K.AMBER); this.rect(0, ly + 53 + cd, W, 1, K.AMBER);
    const bob = Math.round(Math.sin(t * 2.2) * 1.5);
    if (zh) {   // 夏日夜市 / big 撈金魚 / a little English sign underneath
      this.text('夏日夜市', W / 2, ly - 5, 'T1', K.YELLOW, 'c');
      this.text('撈金魚', W / 2 + 1, ly + 12 + bob + 1, 'T2', K.DRED, 'c', K.INK);
      this.text('撈金魚', W / 2, ly + 12 + bob, 'T2', K.ORANGE, 'c', K.INK);
      this.text('~ GOLDFISH SCOOPING ~', W / 2, ly + 47, 'D', K.AMBER, 'c');
    } else {
      this.text('NIGHT MARKET', W / 2, ly - 4, 'T1', K.YELLOW, 'c');
      this.text('GOLDFISH', W / 2 + 1, ly + 9 + bob + 1, 'T2', K.DRED, 'c', K.INK);
      this.text('GOLDFISH', W / 2, ly + 9 + bob, 'T2', K.ORANGE, 'c', K.INK);
      this.text('SCOOPING', W / 2, ly + 29, 'T2', K.CREAM, 'c', K.INK);
      this.text('~ SUMMER NIGHT FAIR ~', W / 2, ly + 50, 'D', K.AMBER, 'c');
    }
    // how-to lines for the chosen view, then the view toggle; laid out to fit any screen height
    const lines = [
      ...(G.view === 'ar' ? [say('TAP THE POOL = ZOOM IN', '點魚池：拉近鏡頭')] : []),
      say('TILT PHONE = MOVE POI', '傾斜手機：移動網子'), say('PUSH DOWN = DIP', '往下壓：網子入水'),
      ...(TUNE.deepDip > 0 ? [say('PUSH AGAIN = SINK DEEPER', '再往下壓：沉得更深')] : []),
      say('LIFT UP FAST = SCOOP', '快速往上抬：撈起'),
    ];
    const ch = this.capH('D'), lh = ch + 4, tgh = ch + 7, bw = 72, bh = zh ? 21 : 19;
    const wrapped = lines.flatMap((l) => this.wrap(l, 'D', W - 12));
    const warnB = Env.touch && (Env.embedded || Env.policyBlocked || !Env.secure);
    const warnL = warnB ? this.wrap(Env.embedded ? say('PREVIEW BLOCKS THE GYRO: OPEN VIA HTTPS', '預覽視窗不能用陀螺儀，請開啟 HTTPS 網址') : say('GYRO NEEDS AN HTTPS PAGE', '陀螺儀需要 HTTPS 網頁'), 'D', W - 8) : [];
    const bestY = warnB ? H - 8 - (warnL.length + 1) * lh : H - 6 - 2 * lh;
    const need = bh + 8 + wrapped.length * lh + 4 + 5 + tgh;
    const by = Math.max(ly + 60 + cd, Math.round(Math.min(H * 0.60, bestY - 8 - need)));
    this.button('start', W / 2 - bw / 2, by, bw, bh, say('START', '開始'), 'T1', K.ORANGE, K.CREAM);
    if (Math.floor(t * 2) % 2 === 0) { this.text('▶', W / 2 - bw / 2 - 9, by + Math.round(bh / 2) - 3, 'T1', K.YELLOW, 'l'); }
    let y = by + bh + 8;
    this.ditherFill(4, y - 3, W - 8, wrapped.length * lh + 4, K.INK, 12);
    for (const s of wrapped) { this.text(s, W / 2, y, 'D', K.LGREY, 'c'); y += lh; }
    // camera style: AR close-up (default) or the classic fixed overhead view
    const vl = G.view === 'ar' ? say('VIEW: AR CLOSE-UP', '視角：AR 近景') : say('VIEW: CLASSIC', '視角：經典全景'), vw = Math.min(W - 16, this.tw(vl, 'D') + 12);
    this.button('view', W / 2 - vw / 2, y + 5, vw, tgh, vl, 'D', G.view === 'ar' ? K.BLUE : K.PLUM, K.CREAM);
    const best = say('BEST ', '最高分 ') + String(G.best).padStart(6, '0');
    if (warnB) {
      warnL.forEach((l, i) => this.text(l, W / 2, H - 4 - (warnL.length - i) * lh, 'D', Math.floor(t * 2) % 2 ? K.AMBER : K.YELLOW, 'c'));
      this.text(best, W / 2, bestY, 'D', K.YELLOW, 'c');
    } else {
      const ng = Env.touch ? say('NO GYRO? TOUCH WORKS TOO', '沒有陀螺儀？也可以用觸控') : (this.W > 190 ? say('NO GYRO? MOUSE / TOUCH WORKS', '沒有陀螺儀？可用滑鼠或觸控') : say('NO GYRO? MOUSE WORKS', '沒有陀螺儀？可以用滑鼠'));
      this.text(ng, W / 2, H - 4 - lh, 'D', K.MAUVE, 'c');
      this.text(best, W / 2, bestY, 'D', K.YELLOW, 'c');
    }
    // language: 中文 / EN
    const ll = zh ? 'EN' : '中文', lw = this.tw(ll, 'D') + 8;
    this.button('lang', 3, 3, lw, ch + 6, ll, 'D', K.PLUM, K.CREAM);
  },
  drawCalib() {
    const W = this.W, H = this.H, c = G.calib, ch = this.capH('D');
    this.ditherFill(0, 0, W, H, K.INK, 11);
    if (c.phase === 'blocked') { this.drawBlocked(); return; }
    const py = Math.round(H * 0.28);
    const wob = c.phase === 'count' ? Math.round(Math.sin(this.blink * 3) * 1.5) : Math.round(Math.sin(this.blink * 5) * 2);
    this.ctx.drawImage(this.sprites.phone, Math.round(W / 2 - 5 + wob), py);
    let y = py + 30;
    if (c.phase === 'count') {
      if (c.quick) {   // replay: a short re-level instead of the 3-2-1
        this.text(say('READY?', '準備好了嗎？'), W / 2, py - 22, 'T1', K.YELLOW, 'c');
        for (const s of this.wrap(say('HOLD THE PHONE LEVEL', '把手機拿平'), 'D', W - 10)) { this.text(s, W / 2, y, 'D', K.LGREY, 'c'); y += ch + 4; }
        return;
      }
      this.text(say('HOLD STEADY', '拿穩手機'), W / 2, py - 22, 'T1', K.YELLOW, 'c');
      this.text('←', W / 2 - 18, py + 6, 'D', K.MAUVE, 'c'); this.text('→', W / 2 + 18, py + 6, 'D', K.MAUVE, 'c');
      const n = 3 - Math.min(3, Math.floor(G.calibT / 0.5));
      this.text(n > 0 ? String(n) : say('GO!', '開始！'), W / 2, y, 'T2', n > 0 ? K.CREAM : K.LGREEN, 'c'); y += 26;
      for (const s of this.wrap(say('THIS ANGLE BECOMES THE WATER LEVEL', '現在的角度會成為水平基準'), 'D', W - 10)) { this.text(s, W / 2, y, 'D', K.LGREY, 'c'); y += ch + 4; }
      y += 6;
      for (const s of this.wrap(say('THEN TILT TO MOVE THE NET', '接著傾斜手機來移動網子'), 'D', W - 10)) { this.text(s, W / 2, y, 'D', K.MAUVE, 'c'); y += ch + 4; }
      return;
    }
    // waiting for data / for the iOS popup
    const pending = G.permission === 'pending';
    this.text(pending ? say('ALLOW MOTION', '允許動作感應') : say('GYRO CHECK', '檢查陀螺儀'), W / 2, py - 22, 'T1', K.YELLOW, 'c');
    const dots = '.'.repeat(1 + Math.floor(this.blink * 3) % 3);
    const msg = pending ? say('TAP "ALLOW" IN THE POPUP TO USE TILT CONTROLS', '請在跳出的視窗按「允許」，才能用傾斜操作') : say('WAITING FOR MOTION SENSOR', '等待動作感應器') + dots;
    for (const s of this.wrap(msg, 'D', W - 12)) { this.text(s, W / 2, y, 'D', K.LGREY, 'c'); y += ch + 4; }
  },
  sensorReason() {
    const browser = say('OPEN THE GAME FROM AN HTTPS LINK IN SAFARI OR CHROME.', '請用 Safari 或 Chrome 開啟遊戲的 HTTPS 網址。');
    if (G.permission === 'denied') return [say('MOTION ACCESS WAS DENIED.', '動作感應權限被拒絕了。'), say('RELOAD THE PAGE, TAP START AND CHOOSE "ALLOW".', '請重新整理頁面，按開始後選「允許」。')];
    if (Env.embedded || Env.policyBlocked) return [say('THIS PREVIEW WINDOW BLOCKS THE GYRO.', '這個預覽視窗擋住了陀螺儀。'), browser];
    if (!Env.secure) return [say('PHONES ONLY SHARE TILT DATA WITH HTTPS PAGES.', '手機只會把傾斜資料給 HTTPS 網頁。'), say('OPEN THE GAME FROM AN HTTPS LINK.', '請用 HTTPS 網址開啟遊戲。')];
    return [say('NO DATA FROM THE MOTION SENSOR.', '動作感應器沒有傳來資料。'), browser];
  },
  drawBlocked() {
    const W = this.W, H = this.H, ch = this.capH('D');
    const px = 5, pw = W - 10;
    let y = Math.round(H * 0.16);
    this.text(say('NO GYRO DATA', '沒有陀螺儀資料'), W / 2, y, 'T1', K.RED, 'c'); y += I18N.zh ? 18 : 16;
    const [why, fix] = this.sensorReason();
    for (const s of this.wrap(why, 'D', pw - 4)) { this.text(s, W / 2, y, 'D', K.CREAM, 'c'); y += ch + 4; }
    y += 6;
    this.rect(px + 8, y - 4, pw - 16, 1, K.BROWN);
    for (const s of this.wrap(fix, 'D', pw - 4)) { this.text(s, W / 2, y, 'D', K.YELLOW, 'c'); y += ch + 4; }
    y += 8;
    const yn = (b) => (b ? say('YES', '是') : say('NO', '否'));
    const diag = ['HTTPS ' + yn(Env.secure), say('IN PREVIEW ', '預覽視窗 ') + yn(Env.embedded || Env.policyBlocked), say('PERMISSION ', '權限 ') + String(G.permission || '-').toUpperCase().replace('NOT-REQUIRED', 'N/A'), say('SENSOR EVENTS ', '感應器事件 ') + (Sensors.oriCount + Sensors.motCount)];
    const dh = diag.length * (ch + 4) + 6;
    this.rect(px + 10, y - 4, pw - 20, dh, K.INK); this.frame(px + 10, y - 4, pw - 20, dh, K.PLUM);
    for (const d of diag) { this.text(d, W / 2, y, 'D', K.GREY, 'c'); y += ch + 4; }
    y += 2;
    const bw = Math.min(W - 24, 104), bh = 18;
    let by = Math.max(y + 10, Math.round(H * 0.62));
    this.button('retry', W / 2 - bw / 2, by, bw, bh, say('RETRY', '再試一次'), 'T1', K.BLUE, K.CREAM); by += bh + 10;
    this.button('touch', W / 2 - bw / 2, by, bw, bh, say('TOUCH MODE', '觸控模式'), 'T1', K.ORANGE, K.CREAM); by += bh + 8;
    for (const s of this.wrap(say('TOUCH MODE: DRAG TO AIM, HOLD STILL TO DIP, LET GO TO SCOOP', '觸控模式：拖曳瞄準，按住不動入水，放開撈起'), 'D', W - 12)) { this.text(s, W / 2, by, 'D', K.LGREY, 'c'); by += ch + 4; }
  },
  drawHUD() {
    const W = this.W, H = this.H, g = this.ctx, P = G.poi, ch = this.capH('D');
    // ---- bowl (top-left) ----
    const bx = this.bowl.x, by = this.bowl.y;
    this.ditherFill(bx + 4, by + 29, 36, 3, K.INK, 8);
    g.drawImage(this.sprites.bowl, bx, by);
    const [cx, cy] = this.bowlCenter();
    const sh = Math.floor(this.blink * 1.3) % 3;
    this.rect(cx - 9 + sh * 4, cy - 3, 3, 1, K.PCYAN);
    for (const f of G.bowlFish.slice(-14)) {
      const fr = Math.floor(f.t * 5 + f.seed * 3) % 2, left = Math.cos(f.a) < 0;
      const s = (left ? this.sprites.fishL : this.sprites.fish)[f.sp][fr];
      g.drawImage(s, Math.round(cx + f.x - s.width / 2), Math.round(cy + f.y - s.height / 2));
    }
    for (const d of G.bowlDrops) this.rect(d.x, d.y, 1, 1, d.t < 0.3 ? K.WHITE : K.CYAN);
    for (const f of G.flyers) {
      if (f.t < 0) continue;
      const k = clamp(f.t / f.dur, 0, 1), s = this.sprites.fish[f.sp][Math.floor(f.t * 12) % 2];
      const x = lerp(f.x0, cx, k), y = lerp(f.y0, cy, k) - Math.sin(k * Math.PI) * 26;
      g.drawImage(s, Math.round(x - s.width / 2), Math.round(y - s.height / 2));
    }
    // ---- score block ----
    const sx = bx + 47, room = W - 60 - sx;
    const scoreStr = String(G.score).padStart(5, '0'), sst = this.tw(scoreStr, 'DL') <= room ? 'DL' : 'D';
    this.text(say('SCORE', '分數'), sx, by + 1, 'D', K.MAUVE);
    this.text(scoreStr, sx, by + ch + 3, sst, K.CREAM);
    const sh2 = this.capH(sst);
    g.drawImage(this.sprites.fish[0][Math.floor(this.blink * 4) % 2], sx, by + ch + sh2 + 7);
    this.text('x' + G.total, sx + 10, by + ch + sh2 + 6, 'D', K.LORANGE);
    // ---- poi status (top-right) ----
    const rx = W - 58;
    if (P) {
      const crit = P.D < 0.3 || P.broken;
      const stage = P.broken ? 3 : crit ? 2 : P.wet > 0.25 ? 1 : 0;
      const blinkOn = Math.floor(this.blink * 6) % 2 === 0;
      g.drawImage(this.poiIcon(stage, P.idx % 2 ? 'pink' : 'green', blinkOn), rx, by);
      const bw = 30, bxx = rx + 15, byy = by + 2;
      this.rect(bxx - 1, byy - 1, bw + 2, 7, K.INK);
      const segs = 10, fill = Math.ceil(clamp(P.D, 0, 1) * segs);
      const col = P.D > 0.6 ? K.GREEN : P.D > 0.3 ? K.AMBER : K.RED;
      for (let i = 0; i < segs; i++) this.rect(bxx + i * 3, byy, 2, 5, i < fill ? (crit && !blinkOn ? K.DRED : col) : K.DUSK);
      const label = P.broken ? say('TORN!', '破了！') : crit ? say('SOFT!', '快破！') : P.wet > 0.6 ? say('SOGGY', '濕軟') : P.wet > 0.25 ? say('WET', '濕了') : say('DRY', '乾燥');
      this.text(label, bxx, byy + 8, 'D', crit ? K.RED : P.wet > 0.25 ? K.CYAN : K.LGREEN);
    }
    const left = NETS - G.netsUsed - (P && P.broken ? 1 : 0);
    for (let i = 0; i < NETS; i++) {
      const ok = i < left;
      g.drawImage(this.miniPoi(ok, (G.netsUsed + i) % 2 ? 'pink' : 'green'), rx + 15 + i * 7, by + 10 + ch + 2);
    }
    // RE-CENTER (re-zero the tilt) button
    const rl = say('RE-CENTER', '校正水平'), rw = Math.max(this.tw(rl, 'D') + 8, 40), rbx = W - rw - 2, rby = by + 22 + ch;
    this.button('recenter', rbx, rby, rw, ch + 6, rl, 'D', G.mode === 'motion' ? K.BLUE : K.DUSK, K.CREAM);
    if (G.mode === 'motion') {
      const s = ch + 6, lx = rbx - s - 3, t = Sensors.tilt();
      this.rect(lx, rby, s, s, K.INK); this.frame(lx, rby, s, s, K.CYAN);
      const c = Math.floor(s / 2), r = c - 2;
      this.rect(lx + c, rby + 2, 1, s - 4, K.DBLUE); this.rect(lx + 2, rby + c, s - 4, 1, K.DBLUE);
      this.rect(lx + c - 1 + Math.round(t.x * r), rby + c - 1 + Math.round(t.z * r), 3, 3, t.mag > 0.03 ? K.LGREEN : K.GREY);
    }
    // ---- AR close-up: mini-map under the bowl (tap = zoom out); the big zoom button sits bottom-left ----
    if (G.view === 'ar' && P && G.cu > 0.5 && ['hover', 'dipping', 'under', 'lift', 'return'].includes(P.state)) this.drawMiniMap(bx + 1, by + 34, P.state === 'hover');
    this.drawZoomButton();
    this.drawTapPrompt();
    // ---- AR overview: crosshair under the mouse while picking a spot ----
    if (P && P.state === 'aim' && Pointer.inside && Pointer.type === 'mouse' && Pointer.sx >= 0) {
      const p = G.rayPlane(Pointer.sx, Pointer.sy, 0);
      if (p && p[0] > POOL.x0 && p[0] < POOL.x1 && p[2] > POOL.z0 && p[2] < POOL.z1) {
        const x = Math.round(Pointer.sx), y = Math.round(Pointer.sy), c = Math.floor(this.blink * 4) % 2 ? K.YELLOW : K.CREAM;
        for (const [dx, dy, w, h] of [[-6, 0, 4, 1], [3, 0, 4, 1], [0, -6, 1, 4], [0, 3, 1, 4]]) { this.rect(x + dx, y + dy + 1, w, h, K.INK); this.rect(x + dx, y + dy, w, h, c); }
      }
    }
    // ---- which fish are catchable / spooked ----
    this.drawFishMarks();
    // ---- floaters ----
    for (const f of G.floaters) {
      if (f.t < 0) continue;
      const k = f.t / f.dur, y = f.y - easeOut(Math.min(1, k * 1.5)) * 10;
      if (k > 0.75 && Math.floor(f.t * 16) % 2) continue;
      this.text(f.text, clamp(f.x, 2, W - this.tw(f.text, 'T1') - 2), y, 'T1', f.color, 'l');
    }
    // ---- strain warning ----
    if (P && P.inWater && P.strain > 0.55 && Math.floor(this.blink * 8) % 2 === 0) this.text(say('SLOW DOWN!', '慢一點！'), W / 2, Math.round(H * (G.cu > 0.5 ? 0.44 : 0.74)), 'T1', K.RED, 'c');
    // ---- bottom hint ----
    this.drawHint();
  },
  /* bottom of the free screen area above the hint bar (and the TOUCH MODE tag) */
  hintTop() {
    const ch = this.capH('D'), n = this.wrap(this.hintText(), 'D', this.W - 8).filter(Boolean).length;
    return this.H - (n ? n * (ch + 3) + 6 : 0) - (G.mode === 'pointer' ? ch + 10 : 0);
  },
  /* AR: one big thumb-sized button, bottom-left: ZOOM OUT in the close-up, ZOOM IN (back to the last
     spot) on the overview. A magnifier with -/+ reads at a glance without the label. */
  drawZoomButton() {
    const P = G.poi;
    if (G.view !== 'ar' || G.state !== 'play' || !P) return;
    const close = G.cu > 0.5 && ['hover', 'dipping', 'under', 'lift', 'return', 'show', 'transfer'].includes(P.state);
    const over = P.state === 'aim' && G.cu < 0.2 && G.lastSpot;
    if (!close && !over) return;
    const on = close ? P.state === 'hover' : P.t >= 0.12, id = close ? 'zoomout' : 'zoomin';
    const label = close ? say('ZOOM OUT', '拉遠') : say('ZOOM IN', '拉近'), ch = this.capH('D');
    const s = 28, x = 4, y = this.hintTop() - s - ch - 7, down = this.pressed === id && on, oy = down ? 1 : 0;
    const base = on ? K.YELLOW : K.DUSK, dark = on ? K.AMBER : K.NIGHT, ink = on ? K.INK : K.PLUM;
    this.rect(x, y + 1, s, s, K.INK); this.rect(x + 1, y + oy, s - 2, s, K.INK); this.rect(x, y + 1 + oy, s, s - 2, K.INK);
    this.rect(x + 1, y + 1 + oy, s - 2, s - 2, base);
    this.ditherFill(x + 1, y + s - 6 + oy, s - 2, 4, dark, 8);
    if (on) this.rect(x + 3, y + 2 + oy, s - 6, 1, K.CREAM);
    // magnifier: lens + handle, with - (out) or + (in)
    const cx = x + 12, cy = y + 12 + oy;
    for (let a = 0; a < 48; a++) { const t = a / 48 * TAU; this.rect(Math.round(cx + Math.cos(t) * 7) - 1, Math.round(cy + Math.sin(t) * 7) - 1, 2, 2, ink); }
    this.ellipse(this.ctx, cx + 0.5, cy + 0.5, 5.6, 5.6, on ? K.CREAM : K.MAUVE);
    for (let i = 0; i < 7; i++) this.rect(cx + 5 + i, cy + 5 + i, 3, 3, ink);
    this.rect(cx - 3, cy, 7, 2, ink);
    if (!close) this.rect(cx, cy - 3, 2, 7, ink);
    this.text(label, Math.max(x + s / 2, 2 + this.tw(label, 'D') / 2), y + s + 3, 'D', on ? K.CREAM : K.GREY, 'c', K.INK);   // keep a wide label on screen
    if (on) this.buttons.push({ id, x, y, w: s, h: s + ch + 4 });
  },
  /* AR overview at the start (or after a few idle seconds): a white glove taps the water, rings spread */
  drawTapPrompt() {
    const P = G.poi;
    if (G.view !== 'ar' || G.state !== 'play' || !P || P.state !== 'aim' || G.cu > 0.05 || (G.lastSpot && P.t < 2.5)) return;
    const wx = (POOL.x0 + POOL.x1) / 2, wz = (POOL.z0 + POOL.z1) / 2 + 0.12, c = G.project(wx, 0, wz);
    if (!c) return;
    const x = Math.round(c[0]), y = Math.round(c[1]), T = 1.3, ph = (this.blink % T) / T;
    if (this._tapPh !== undefined && this._tapPh < 0.32 && ph >= 0.32) G.ripples.ring(wx, wz, 0.02, -0.0009);   // a real ripple too
    this._tapPh = ph;
    // rings spread from the touch point (flattened: they lie on the water)
    for (const [d, col] of [[0, K.YELLOW], [0.22, K.CREAM]]) {
      const k = (ph - 0.32 - d) / 0.6;
      if (k < 0 || k > 1) continue;
      const rx = 5 + k * 26, ry = rx * 0.42, n = Math.round(rx * 3.2);
      for (let i = 0; i < n; i++) {
        if (k > 0.6 && i % 2) continue;
        const a = i / n * TAU, px = Math.round(x + Math.cos(a) * rx), py = Math.round(y + Math.sin(a) * ry);
        this.rect(px, py + 1, 2, 1, K.INK); this.rect(px, py, 2, 1, col);
      }
    }
    // the hand: dips onto the point, then lifts
    const press = ph < 0.32 ? easeInOut(ph / 0.32) : 1 - easeOut(clamp((ph - 0.32) / 0.5, 0, 1));
    const hy = y + 1 + Math.round((1 - press) * 7);
    this.ctx.drawImage(this.handSprite(), x - 4, hy);
    const lbl = say('TAP THE WATER!', '點一下水面！');
    this.text(lbl, x, hy + 22, 'D', Math.floor(this.blink * 3) % 2 ? K.YELLOW : K.CREAM, 'c', K.INK);
  },
  handSprite() {   // white glove, index finger up; fingertip at (5, 0)
    if (this.sprites.hand) return this.sprites.hand;
    return (this.sprites.hand = this.mapSprite([
      '....kk..........', '...kwwk.........', '...kwwk.........', '...kwwk.........', '...kwwk.........',
      '...kwwkkk.......', '...kwwkwwkkk....', '.kkkwwkwwkwwkk..', 'kwwkwwwwwkwwkwk.', 'kwwkwwwwwwwwwgk.',
      'kwwwwwwwwwwwwgk.', '.kwwwwwwwwwwwgk.', '.kwwwwwwwwwwwgk.', '..kwwwwwwwwwgk..', '..kwwwwwwwwwgk..',
      '...kwwwwwwwgk...', '...kbbbbbbbbk...', '...kbbbbbbbbk...', '...kkkkkkkkkk...'], { k: K.INK, w: K.WHITE, g: K.LGREY, b: K.PINK }));
  },
  /* mini-map of the pool: the part the AR camera sees is lit, the dot is the net (tap = zoom out) */
  drawMiniMap(x0, y0, tappable) {
    const mw = 17, iw = mw - 2, ih = Math.round(iw * POOL.L / POOL.W), mh = ih + 2, vp = G.vp, P = G.poi;
    this.rect(x0 - 1, y0 - 1, mw + 2, mh + 2, K.INK);
    this.frame(x0, y0, mw, mh, K.MAUVE);
    for (let j = 0; j < ih; j++) {
      const z = POOL.z0 + (j + 0.5) / ih * POOL.L;
      let a = -1, b = -1;
      for (let i = 0; i < iw; i++) {
        const c = M4.xf(vp, POOL.x0 + (i + 0.5) / iw * POOL.W, 0, z);
        if (c[3] > 0 && Math.abs(c[0]) < c[3] && Math.abs(c[1]) < c[3]) { if (a < 0) a = i; b = i; }
      }
      this.rect(x0 + 1, y0 + 1 + j, iw, 1, K.NAVY);
      if (a >= 0) this.rect(x0 + 1 + a, y0 + 1 + j, b - a + 1, 1, K.TARP);
    }
    if (P) {
      const px = x0 + 1 + Math.floor(clamp((P.x - POOL.x0) / POOL.W, 0, 0.999) * iw), py = y0 + 1 + Math.floor(clamp((P.z - POOL.z0) / POOL.L, 0, 0.999) * ih);
      this.rect(px - 1, py - 1, 3, 3, K.INK);
      this.rect(px, py, 1, 1, Math.floor(this.blink * 4) % 2 ? K.YELLOW : K.WHITE);
    }
    if (tappable) this.buttons.push({ id: 'zoomout', x: x0, y: y0, w: mw, h: mh });
  },
  // fish seen through water look shallower than they are: ~3/4 of the depth is a fair guess for the marks
  fishScreen(f) { return G.project(f.x, f.y * 0.75, f.z); },
  drawFishMarks() {
    const P = G.poi;
    if (!P || G.state !== 'play' || !['hover', 'dipping', 'under', 'lift'].includes(P.state)) return;
    // sparkles: these come up if you lift now
    G.catchList.slice(0, 6).forEach((f, i) => {
      const s = this.fishScreen(f), x = Math.round(s[0]), y = Math.round(s[1]), arm = (Math.floor(this.blink * 8) + i) % 2 ? 3 : 2;
      this.rect(x - arm - 1, y - 1, arm * 2 + 3, 3, K.INK); this.rect(x - 1, y - arm - 1, 3, arm * 2 + 3, K.INK);
      this.rect(x - arm, y, arm * 2 + 1, 1, K.WHITE); this.rect(x, y - arm, 1, arm * 2 + 1, K.WHITE); this.rect(x, y, 1, 1, K.YELLOW);
    });
    if (G.catchList.length >= 2) {   // a double (or better) is on: worth a bonus
      const c = G.project(P.x, Math.max(P.y, 0), P.z), e = G.project(P.x + POI_R, Math.max(P.y, 0), P.z);
      this.text('x' + G.catchList.length, Math.round(c[0] + Math.abs(e[0] - c[0]) * 0.75), Math.round(c[1] - Math.abs(e[0] - c[0]) * 0.9), 'T1', K.CYAN, 'l');
    }
    // "!": spooked fish near the net - they are the ones that dart off (and can slip out of a lift)
    let k = 0;
    for (const f of G.fish) {
      if (k >= 6) break;
      if (f.state !== 'swim' || f.fear < 0.6 || Math.hypot(f.x - P.x, f.z - P.z) > 0.32) continue;
      k++;
      if (Math.floor(this.blink * 5 + f.seed * 3) % 3 === 0) continue;   // blink
      const s = this.fishScreen(f), x = Math.round(s[0]), y = Math.round(s[1]) - 14;
      this.rect(x - 2, y - 1, 5, 12, K.INK); this.rect(x - 1, y, 3, 6, K.RED); this.rect(x - 1, y + 7, 3, 3, K.RED); this.rect(x - 1, y, 1, 2, K.LPINK);
    }
  },
  hintText() {
    const P = G.poi;
    if (G.state !== 'play' || !P) return '';
    const touch = Env.touch || Pointer.type === 'touch', ready = P.state === 'under' && G.catchList.length > 0;
    const canDeep = P.state === 'under' && TUNE.deepDip > 0 && !P.deep;
    if (P.state === 'aim' || P.state === 'zoomOut') return touch ? say('TAP WHERE YOU WANT TO SCOOP', '點一下想撈魚的地方') : say('CLICK WHERE YOU WANT TO SCOOP', '點一下想撈魚的地方');
    if (G.mode === 'motion') {
      if (ready) return say('LIFT UP NOW!', '快往上抬！');
      if (canDeep) return say('PUSH AGAIN = DEEPER • LIFT UP = SCOOP', '再往下壓：沉得更深 • 往上抬：撈起');
      if (P.state === 'under') return say('WAIT FOR A FISH OVER THE NET • THEN LIFT UP', '等魚游到網子上方 • 再往上抬');
      return say('TILT TO MOVE • PUSH DOWN TO DIP', '傾斜：移動網子 • 往下壓：入水');
    }
    if (ready) return touch ? say('LET GO NOW!', '快放開！') : say('RELEASE NOW!', '快放開！');
    if (canDeep) return touch ? say('KEEP HOLDING = DEEPER • LET GO = SCOOP', '一直按住：沉得更深 • 放開：撈起') : say('KEEP HOLDING = DEEPER • RELEASE = SCOOP', '一直按住：沉得更深 • 放開：撈起');
    if (P.state === 'under' || P.state === 'dipping') return touch ? say('LET GO TO SCOOP', '放開就撈起') : say('RELEASE TO SCOOP', '放開就撈起');
    if (G.view === 'ar') return touch ? say('DRAG TO STEER • HOLD ON NET TO DIP', '拖曳：移動網子 • 按住網子：入水') : say('POINT TO STEER • HOLD CLICK TO DIP', '游標：移動網子 • 按住左鍵：入水');
    return touch ? say('DRAG TO AIM • HOLD STILL TO DIP', '拖曳：瞄準 • 按住不動：入水') : say('MOVE MOUSE • HOLD CLICK TO DIP', '移動滑鼠 • 按住左鍵：入水');
  },
  drawHint() {
    const W = this.W, H = this.H, ch = this.capH('D');
    const lines = this.wrap(this.hintText(), 'D', W - 8);
    if (!lines[0]) return;
    const h = lines.length * (ch + 3) + 4, y0 = H - h - 1;
    this.ditherFill(0, y0 - 1, W, h + 2, K.INK, 10);
    const P = G.poi, call = P && (P.state === 'aim' || P.state === 'zoomOut' || (P.state === 'under' && G.catchList.length > 0)) && Math.floor(this.blink * 4) % 2 === 0;   // pulse calls to action
    lines.forEach((l, i) => this.text(l, W / 2, y0 + 2 + i * (ch + 3), 'D', call ? K.YELLOW : K.CREAM, 'c'));
    if (G.mode === 'pointer') {
      const lbl = Env.touch ? say('TOUCH MODE', '觸控模式') : say('SIM MOTION TEST', '模擬體感測試'), tw = this.tw(lbl, 'D');
      this.rect(2, y0 - ch - 8, tw + 6, ch + 5, K.INK); this.frame(2, y0 - ch - 8, tw + 6, ch + 5, K.AMBER);
      this.text(lbl, 5, y0 - ch - 6, 'D', K.AMBER, 'l', null);
    }
  },
  drawToasts() {
    const t = G.toasts[G.toasts.length - 1]; if (!t) return;
    const W = this.W, y = Math.round(this.H * 0.30);
    const k = t.t / t.dur, slide = t.t < 0.12 ? Math.round((0.12 - t.t) * 120) : 0;
    if (k > 0.85 && Math.floor(t.t * 20) % 2) return;
    const lines = this.wrap(t.text, 'T1', W - 14), ch = this.capH('T1');
    const bw = Math.min(W - 4, Math.max(...lines.map((l) => this.tw(l, 'T1'))) + 12), h = lines.length * (ch + 4) + 6;
    const bx = Math.round((W - bw) / 2);
    this.rect(bx, y - 4, bw, h, K.INK); this.frame(bx, y - 4, bw, h, t.color);
    lines.forEach((l, i) => this.text(l, W / 2 + slide, y + i * (ch + 4), 'T1', t.color, 'c'));
  },
  drawResults() {
    const W = this.W, H = this.H, g = this.ctx, ch = this.capH('D');
    this.ditherFill(0, 0, W, H, K.INK, 11);
    const px = 5, pw = W - 10, py = 22, ph = H - 44;
    this.rect(px, py, pw, ph, K.NIGHT); this.frame(px, py, pw, ph, K.AMBER); this.frame(px + 2, py + 2, pw - 4, ph - 4, K.BROWN);
    let y = py + 8;
    this.text(say('RESULT', '成績'), W / 2, y, 'T1', K.YELLOW, 'c'); y += I18N.zh ? 15 : 14;
    this.text(String(G.score).padStart(6, '0'), W / 2, y, 'T2', K.CREAM, 'c'); y += 20;
    if (G.newBest && Math.floor(this.blink * 3) % 2 === 0) this.text(say('NEW BEST!', '新紀錄！'), W / 2, y - 2, 'D', K.LGREEN, 'c');
    y += ch + 4;
    const title = G.title || TITLES[0];
    this.rect(px + 6, y - 3, pw - 12, 1, K.BROWN);
    const tn = say(title.en, title.zh), tl = this.tw('★ ' + tn + ' ★', 'D') <= pw - 10 ? '★ ' + tn + ' ★' : tn;
    for (const s of this.wrap(tl, 'D', pw - 10)) { this.text(s, W / 2, y + 2, 'D', K.GOLD, 'c'); y += ch + 4; }
    y += 6;
    this.text(say('CATCH LOG', '漁獲紀錄'), px + 7, y, 'D', K.MAUVE); y += ch + 5;
    for (let i = 0; i < 4; i++) {
      const sp = SPECIES[i], n = G.caught[i];
      const ic = n ? this.sprites.icon[i] : this.sprites.iconDim[i];
      g.drawImage(ic, px + 6, y - 2);
      this.text(n ? say(sp.name, sp.zh) : '???', px + 6 + ic.width + 4, y, 'D', n ? (sp.rare ? K.GOLD : K.CREAM) : K.PLUM);
      this.text(n ? 'x' + n : '-', W - px - 8, y, 'D', n ? K.LORANGE : K.PLUM, 'r');
      y += Math.max(ic.height, ch) + 4;
    }
    y += 2;
    this.rect(px + 6, y, pw - 12, 1, K.BROWN); y += 5;
    this.text(say('BEST COMBO', '最多連撈'), px + 7, y, 'D', K.MAUVE); this.text(G.bestCombo > 1 ? 'x' + G.bestCombo : '-', W - px - 8, y, 'D', K.CREAM, 'r'); y += ch + 4;
    this.text(say('SCOOPS', '撈網次數'), px + 7, y, 'D', K.MAUVE); this.text(String(G.stats.scoops), W - px - 8, y, 'D', K.CREAM, 'r'); y += ch + 4;
    this.text(say('HI-SCORE', '最高分'), px + 7, y, 'D', K.MAUVE); this.text(String(G.best).padStart(6, '0'), W - px - 8, y, 'D', K.YELLOW, 'r');
    const bw = 92, bh = 18, byB = py + ph - bh - 8;
    if (!this.tip) this.tip = pick(G.view === 'ar' ? TIPS.concat(TIPS_AR) : TIPS);
    const tipLines = this.wrap(say(this.tip[0], this.tip[1]), 'D', pw - 14);
    let ty = byB - 8 - (tipLines.length + 1) * (ch + 4);
    if (ty > y + ch + 4) {
      this.text(say('TIP', '小訣竅'), px + 7, ty, 'D', K.AMBER); ty += ch + 4;
      for (const s of tipLines) { this.text(s, px + 7, ty, 'D', K.LGREY); ty += ch + 4; }
    }
    this.button('again', W / 2 - bw / 2, byB, bw, bh, say('PLAY AGAIN', '再玩一次'), 'T1', K.ORANGE, K.CREAM);
  },
  drawError() {
    const W = this.W, H = this.H;
    this.rect(0, 0, W, H, K.INK);
    let y = H / 2 - 30;
    for (const s of this.wrap(this.err, 'D', W - 10)) { this.text(s, W / 2, y, 'D', K.LPINK, 'c'); y += 12; }
  },
};
