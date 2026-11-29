
/* ============================== LANGUAGE ==============================
   English / 繁體中文. say(en, zh) picks the string for the current language.
   Chinese text is drawn from the baked pixel glyphs in font_zh.js, so any
   new Chinese string needs `python3 tools/make_font_zh.py <Cubic_11.ttf>`. */
const I18N = {
  lang: (() => {
    try { const s = localStorage.getItem('nmgs_lang'); if (s === 'zh' || s === 'en') return s; } catch (e) { /* private mode */ }
    const n = (navigator.languages && navigator.languages[0]) || navigator.language || '';
    return /^zh/i.test(n) ? 'zh' : 'en';
  })(),
  set(l) {
    this.lang = l === 'zh' ? 'zh' : 'en';
    try { localStorage.setItem('nmgs_lang', this.lang); } catch (e) { /* private mode */ }
    document.documentElement.lang = this.lang === 'zh' ? 'zh-Hant' : 'en';
  },
  get zh() { return this.lang === 'zh'; },
};
const say = (en, zh) => (I18N.lang === 'zh' && zh ? zh : en);
// CJK ideographs, kana, CJK punctuation and full-width forms: drawn with the Chinese pixel font
const CJK_RE = new RegExp('[' + [[0x2026, 0x2026], [0x2e80, 0x2fff], [0x3000, 0x303f], [0x3040, 0x30ff], [0x3400, 0x4dbf], [0x4e00, 0x9fff], [0xf900, 0xfaff], [0xff00, 0xffef]]
  .map(([a, b]) => String.fromCharCode(a) + '-' + String.fromCharCode(b)).join('') + ']');
// loading-bar stage labels come from the asset worker in English
const LOAD_ZH = { 'BOOTING': '啟動中', 'SPREADING TARP': '鋪塑膠布', 'FOLDING CREASES': '摺出皺褶', 'BAKING SHADOWS': '烘焙陰影', 'CAUSTICS': '水波光影', 'PIXEL FONTS': '像素字型', 'READY!': '準備好了！' };
// glyph lookup for the baked Chinese font (ZH_FONT lives in font_zh.js)
const ZhFont = {
  index: null, bytes: null,
  init() {
    if (this.index) return;
    this.index = new Map();
    [...ZH_FONT.chars].forEach((c, i) => this.index.set(c, i));
    const b = atob(ZH_FONT.bits);
    this.bytes = new Uint8Array(b.length);
    for (let i = 0; i < b.length; i++) this.bytes[i] = b.charCodeAt(i);
  },
  has(ch) { this.init(); return this.index.has(ch); },
  px(i, x, y) { const k = y * ZH_FONT.w + x; return (this.bytes[i * ZH_FONT.stride + (k >> 3)] >> (7 - (k & 7))) & 1; },
};
document.documentElement.lang = I18N.lang === 'zh' ? 'zh-Hant' : 'en';
