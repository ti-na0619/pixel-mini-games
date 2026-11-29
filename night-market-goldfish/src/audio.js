
/* ============================ WEB AUDIO SYNTH ============================
   Everything is synthesised live: water hiss, pump hum, bubble "gurgles",
   crowd murmur, wind chimes, splashes, paper tear, chiptune jingles.
   Starts muted; START (or the speaker icon) unlocks + unmutes.           */
const Sfx = {
  ctx: null, master: null, sfx: null, amb: null, noiseBuf: null, brownBuf: null,
  muted: true, crowd: [], chimeT: 4, crowdT: 0, gurgleT: 1.2,
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); return true; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try { this.ctx = new AC(); } catch (e) { this.ctx = null; return false; }
    const c = this.ctx;
    this.master = c.createGain(); this.master.gain.value = 0; this.master.connect(c.destination);
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -16; comp.knee.value = 8; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.2;
    comp.connect(this.master);
    this.sfx = c.createGain(); this.sfx.gain.value = 0.9; this.sfx.connect(comp);
    this.amb = c.createGain(); this.amb.gain.value = 0.75; this.amb.connect(comp);
    const len = c.sampleRate * 2;
    this.noiseBuf = c.createBuffer(1, len, c.sampleRate);
    this.brownBuf = c.createBuffer(1, len, c.sampleRate);
    const d = this.noiseBuf.getChannelData(0), b = this.brownBuf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      d[i] = Math.random() * 2 - 1;
      last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; b[i] = last * 3.5;
    }
    this.startAmbience();
    if (c.state === 'suspended') c.resume().catch(() => {});
    return true;
  },
  setMuted(m) {
    this.muted = m;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setTargetAtTime(m ? 0 : 0.85, t, 0.06);
    if (!m && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  },
  get live() { return this.ctx && !this.muted && this.ctx.state === 'running'; },
  src(buf, loop = true) { const s = this.ctx.createBufferSource(); s.buffer = buf; s.loop = loop; s.loopStart = 0; s.loopEnd = buf.duration; return s; },
  startAmbience() {
    const c = this.ctx, t = c.currentTime;
    // flowing water: band-passed white noise with slow wobble
    const wn = this.src(this.noiseBuf); const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 0.55;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600;
    const wg = c.createGain(); wg.gain.value = 0.040;
    wn.connect(bp); bp.connect(lp); lp.connect(wg); wg.connect(this.amb);
    const lfo = c.createOscillator(); lfo.frequency.value = 0.13; const lfoG = c.createGain(); lfoG.gain.value = 320;
    lfo.connect(lfoG); lfoG.connect(bp.frequency);
    const lfo2 = c.createOscillator(); lfo2.frequency.value = 0.21; const lfo2G = c.createGain(); lfo2G.gain.value = 0.014;
    lfo2.connect(lfo2G); lfo2G.connect(wg.gain);
    // slosh: brown noise
    const bn = this.src(this.brownBuf); const blp = c.createBiquadFilter(); blp.type = 'lowpass'; blp.frequency.value = 380;
    const bg = c.createGain(); bg.gain.value = 0.05; bn.connect(blp); blp.connect(bg); bg.connect(this.amb);
    // air-pump hum (60Hz mains buzz)
    const hum = c.createOscillator(); hum.type = 'sawtooth'; hum.frequency.value = 60;
    const hlp = c.createBiquadFilter(); hlp.type = 'lowpass'; hlp.frequency.value = 240;
    const hg = c.createGain(); hg.gain.value = 0.010;
    hum.connect(hlp); hlp.connect(hg); hg.connect(this.amb);
    const hum2 = c.createOscillator(); hum2.type = 'sine'; hum2.frequency.value = 120;
    const hg2 = c.createGain(); hg2.gain.value = 0.006; hum2.connect(hg2); hg2.connect(this.amb);
    // crowd murmur: 4 formant voices with random gain/pitch drift
    for (let i = 0; i < 4; i++) {
      const n = this.src(this.noiseBuf); const f = c.createBiquadFilter(); f.type = 'bandpass';
      f.frequency.value = 350 + i * 260; f.Q.value = 4.5;
      const g = c.createGain(); g.gain.value = 0.0;
      n.connect(f); f.connect(g); g.connect(this.amb);
      try { n.start(t, Math.random() * 1.9); } catch (e) { n.start(t); }
      this.crowd.push({ f, g, base: 350 + i * 260 });
    }
    for (const s of [wn, bn]) { try { s.start(t, Math.random() * 1.5); } catch (e) { s.start(t); } }
    lfo.start(t); lfo2.start(t); hum.start(t); hum2.start(t);
  },
  tick(dt) {
    if (!this.live) return;
    const t = this.ctx.currentTime;
    this.crowdT -= dt;
    if (this.crowdT <= 0) {
      this.crowdT = 0.12 + Math.random() * 0.22;
      for (const v of this.crowd) {
        v.g.gain.setTargetAtTime(Math.random() < 0.35 ? 0.0 : 0.010 + Math.random() * 0.022, t, 0.07);
        v.f.frequency.setTargetAtTime(v.base * (0.75 + Math.random() * 0.6), t, 0.09);
      }
    }
    this.chimeT -= dt;
    if (this.chimeT <= 0) { this.chimeT = 5 + Math.random() * 9; this.chime(); }
  },
  env(g, t, a, peak, d) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  },
  tone(f0, f1, dur, type = 'sine', vol = 0.1, delay = 0, attack = 0.004) {
    if (!this.live) return;
    const c = this.ctx, t = c.currentTime + delay;
    const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = c.createGain(); this.env(g, t, attack, vol, dur);
    o.connect(g); g.connect(this.sfx); o.start(t); o.stop(t + attack + dur + 0.05);
  },
  burst(dur, type, f0, f1, q, vol, delay = 0, attack = 0.003) {
    if (!this.live) return;
    const c = this.ctx, t = c.currentTime + delay;
    const s = this.src(this.noiseBuf, true);
    const f = c.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    const g = c.createGain(); this.env(g, t, attack, vol, dur);
    s.connect(f); f.connect(g); g.connect(this.sfx);
    s.start(t, Math.random() * 1.5); s.stop(t + attack + dur + 0.05);
  },
  midi(n) { return 440 * Math.pow(2, (n - 69) / 12); },
  // --- game sounds ---
  click() { this.tone(1320, 1320, 0.035, 'square', 0.035); },
  ting() { this.tone(2093, 2637, 0.07, 'triangle', 0.03); this.tone(3136, 3136, 0.05, 'sine', 0.012, 0.05); },   // "a fish is over the net"
  beep(hi) { this.tone(hi ? 1760 : 880, hi ? 1760 : 880, 0.09, 'square', 0.045); },
  bubble() { const f = 340 + Math.random() * 520; this.tone(f, f * (1.7 + Math.random() * 0.7), 0.035 + Math.random() * 0.03, 'sine', 0.018 + Math.random() * 0.02); },
  gurgle(n = 4) { for (let i = 0; i < n; i++) { const f = 300 + Math.random() * 500; this.tone(f, f * (1.6 + Math.random()), 0.04 + Math.random() * 0.03, 'sine', 0.02 + Math.random() * 0.02, i * (0.035 + Math.random() * 0.04)); } },
  dip(s = 1) { this.tone(560, 240, 0.10, 'sine', 0.07 * s); this.burst(0.09, 'lowpass', 1600, 500, 0.7, 0.05 * s); },
  splash(s = 1) {
    this.burst(0.32 + 0.1 * s, 'lowpass', 4200, 420, 0.8, 0.20 * Math.min(1.4, s));
    this.burst(0.14, 'bandpass', 2400, 900, 1.2, 0.07 * s, 0.02);
    const n = 3 + Math.round(3 * s);
    for (let i = 0; i < n; i++) { const f = 900 + Math.random() * 1100; this.tone(f, f * 1.9, 0.045, 'sine', 0.03, 0.05 + Math.random() * 0.25); }
  },
  drip() { const f = 1100 + Math.random() * 900; this.tone(f, f * 1.8, 0.04, 'sine', 0.025); },
  tear() {
    // "puzz" — crackly paper rip
    for (let i = 0; i < 16; i++) this.burst(0.012 + Math.random() * 0.012, 'bandpass', 1500 + Math.random() * 2600, 900, 2.2, 0.22, i * 0.016 + Math.random() * 0.008);
    this.burst(0.22, 'lowpass', 900, 160, 0.9, 0.28);
    this.tone(180, 70, 0.18, 'triangle', 0.08);
  },
  success(rare) {
    const notes = rare ? [72, 76, 79, 84, 88, 91, 96] : [76, 79, 84, 88];
    notes.forEach((n, i) => this.tone(this.midi(n), this.midi(n), 0.07, 'square', 0.045, i * 0.055));
    this.tone(this.midi(rare ? 60 : 64), this.midi(rare ? 60 : 64), 0.22, 'triangle', 0.06, 0.0);
    if (rare) for (let i = 0; i < 6; i++) this.tone(this.midi(100 + (i % 3) * 3), this.midi(100 + (i % 3) * 3), 0.05, 'triangle', 0.025, 0.45 + i * 0.06);
  },
  plop() { this.tone(420, 900, 0.06, 'sine', 0.06); this.burst(0.08, 'bandpass', 2000, 700, 1, 0.05); },
  miss() { this.tone(330, 220, 0.16, 'square', 0.03); },
  swoosh() { this.burst(0.28, 'bandpass', 380, 2400, 1.4, 0.07); },
  gameOver() { [67, 64, 60, 55].forEach((n, i) => this.tone(this.midi(n), this.midi(n), 0.16, 'square', 0.04, i * 0.16)); },
  fanfare() { [60, 64, 67, 72, 67, 72, 76].forEach((n, i) => this.tone(this.midi(n), this.midi(n), 0.11, 'square', 0.04, i * 0.1)); },
  chime() {
    // furin (summer wind chime) — glassy partials, long tail
    if (!this.live) return;
    const base = 1900 + Math.random() * 500;
    [1, 2.76, 5.4].forEach((m, i) => this.tone(base * m, base * m, 1.6 - i * 0.4, 'sine', 0.014 / (i + 1), 0, 0.002));
    if (Math.random() < 0.5) [1, 2.76].forEach((m, i) => this.tone(base * 1.12 * m, base * 1.12 * m, 1.1, 'sine', 0.009 / (i + 1), 0.18, 0.002));
  },
};
