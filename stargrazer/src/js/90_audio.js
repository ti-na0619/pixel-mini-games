// ===========================================================================
// Web Audio synthesis — saucer hum, theremin beam, electronic moos, chimes.
// Everything is generated; nothing plays until the player turns sound on.
// ===========================================================================
const SFX = (() => {
  let ctx = null, master = null, on = false, noise = null, L = null, lastMoo = 0;
  const now = () => ctx.currentTime;
  function makeNoise() {
    const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    let b = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b = (b + 0.02 * w) / 1.02; d[i] = w * 0.6 + b * 3.0; }
    return buf;
  }
  function loopNoise() { const s = ctx.createBufferSource(); s.buffer = noise; s.loop = true; s.start(0, Math.random() * 1.5); return s; }
  function osc(type, f) { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.start(); return o; }
  function gain(v) { const g = ctx.createGain(); g.gain.value = v; return g; }
  function filt(type, f, q = 0.7) { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; }
  function lfo(rate, depth, target) { const o = osc('sine', rate), g = gain(depth); o.connect(g); g.connect(target); return { o, g }; }
  function init() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = gain(0);
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18; comp.ratio.value = 4;
    master.connect(comp); comp.connect(ctx.destination);
    noise = makeNoise();
    // ---- saucer hum: a fifth of soft voices with a slow wobble, under a lowpass
    const humF = filt('lowpass', 320, 1.2), humG = gain(0.0), humT = gain(1);
    const h1 = osc('triangle', 55), h2 = osc('sine', 82.4), h3 = osc('sawtooth', 27.6);
    const h3g = gain(0.35);
    h1.connect(humT); h2.connect(humT); h3.connect(h3g); h3g.connect(humT);
    humT.connect(humF); humF.connect(humG); humG.connect(master);
    const wob = lfo(0.7, 0.32, humT.gain);          // tremolo
    const vib = lfo(0.31, 1.6, h1.frequency);       // slow pitch drift
    lfo(0.31, 2.4, h2.frequency);
    // airy field shimmer that grows with speed
    const shN = loopNoise(), shF = filt('bandpass', 2400, 1.6), shG = gain(0);
    shN.connect(shF); shF.connect(shG); shG.connect(master);
    // ---- overdrive: phasing saw pair + rushing noise
    const odF = filt('bandpass', 700, 2.2), odG = gain(0);
    const od1 = osc('sawtooth', 110), od2 = osc('sawtooth', 111.7);
    od1.connect(odF); od2.connect(odF); odF.connect(odG); odG.connect(master);
    const odN = loopNoise(), odNF = filt('lowpass', 900, 0.8), odNG = gain(0);
    odN.connect(odNF); odNF.connect(odNG); odNG.connect(master);
    // ---- tractor beam: theremin voice with vibrato + a wobbling square under a sweeping filter
    const bmG = gain(0), bmT = gain(1);
    const th = osc('sine', 440), thg = gain(0.55);
    const bmVib = lfo(5.6, 9, th.frequency);
    const sq = osc('square', 110), sqF = filt('lowpass', 600, 7), sqg = gain(0.18);
    const sqSweep = lfo(2.3, 420, sqF.frequency);
    th.connect(thg); thg.connect(bmT); sq.connect(sqF); sqF.connect(sqg); sqg.connect(bmT);
    const wub = lfo(7, 0.35, bmT.gain);
    bmT.connect(bmG); bmG.connect(master);
    // ---- warning chirp
    const wo = osc('square', 990), wg = gain(0);
    wo.connect(wg); wg.connect(master);
    L = { humF, humG, h1, h2, h3, wob, vib, shG, shF, odF, odG, od1, od2, odNG, odNF, bmG, th, sq, sqF, sqSweep, bmVib, wub, wg };
    return true;
  }
  function env(g, t0, a, peak, d) {
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + a + d);
  }
  function burst(t0, dur, type, f0, f1, q, peak, delay = 0) {
    const s = ctx.createBufferSource(); s.buffer = noise;
    const f = filt(type, f0, q), g = gain(0);
    const T = t0 + delay;
    f.frequency.setValueAtTime(f0, T); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), T + dur);
    env(g, T, 0.008, peak, dur);
    s.connect(f); f.connect(g); g.connect(master);
    s.start(T, Math.random()); s.stop(T + dur + 0.1);
  }
  function tone(t0, dur, type, f0, f1, peak, delay = 0, att = 0.006) {
    const o = ctx.createOscillator(), g = gain(0); o.type = type;
    const T = t0 + delay;
    o.frequency.setValueAtTime(f0, T); o.frequency.exponentialRampToValueAtTime(Math.max(10, f1), T + dur);
    env(g, T, att, peak, dur);
    o.connect(g); g.connect(master); o.start(T); o.stop(T + dur + 0.05);
  }
  // an electronic "mooo": buzzy voice through a formant that opens on the "oo".
  // kind 0: grazing (distant, lazy), 1: being lifted (pitch climbs in chiptune steps), 2: dropped (sliding down)
  function moo(pitch, kind, vol) {
    const t = now(), dur = kind === 0 ? 1.35 : kind === 1 ? 1.5 : 0.9;
    const base = 108 * pitch;
    const o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = gain(0), f = filt('lowpass', 300, 5), f2 = filt('bandpass', 720, 3), g2 = gain(0.5);
    o.type = 'sawtooth'; o2.type = 'square';
    const fq = o.frequency, fq2 = o2.frequency;
    if (kind === 1) {
      const steps = 22;
      for (let k = 0; k <= steps; k++) {
        const u = k / steps, tt = t + u * dur;
        const v = base * (u < 0.18 ? 1 + u * 0.6 : Math.pow(3.4, (u - 0.18) / 0.82) * 1.1);
        fq.setValueAtTime(v, tt); fq2.setValueAtTime(v * 2.005, tt);
      }
    } else if (kind === 2) {
      fq.setValueAtTime(base * 1.6, t); fq.exponentialRampToValueAtTime(base * 0.55, t + dur);
      fq2.setValueAtTime(base * 3.2, t); fq2.exponentialRampToValueAtTime(base * 1.1, t + dur);
    } else {
      fq.setValueAtTime(base * 0.94, t); fq.linearRampToValueAtTime(base * 1.07, t + 0.35); fq.linearRampToValueAtTime(base * 0.84, t + dur);
      fq2.setValueAtTime(base * 1.88, t); fq2.linearRampToValueAtTime(base * 2.14, t + 0.35); fq2.linearRampToValueAtTime(base * 1.68, t + dur);
    }
    const vb = ctx.createOscillator(), vbg = gain(base * (kind === 1 ? 0.05 : 0.025));
    vb.type = 'sine'; vb.frequency.value = kind === 1 ? 9 : 5.5;
    vb.connect(vbg); vbg.connect(fq);
    f.frequency.setValueAtTime(240, t); f.frequency.linearRampToValueAtTime(kind === 1 ? 1600 : 950, t + 0.3); f.frequency.linearRampToValueAtTime(kind === 1 ? 2400 : 520, t + dur);
    o.connect(f); o2.connect(f2); f2.connect(g2); g2.connect(g); f.connect(g); g.connect(master);
    const pk = (kind === 0 ? 0.13 : 0.22) * vol;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(pk, t + 0.12);
    g.gain.setValueAtTime(pk, t + dur * 0.7);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.start(t); o2.start(t); vb.start(t);
    o.stop(t + dur + 0.05); o2.stop(t + dur + 0.05); vb.stop(t + dur + 0.05);
  }
  const api = {
    get on() { return on; },
    toggle() {
      if (!ctx && !init()) return false;
      on = !on;
      if (ctx.state === 'suspended') ctx.resume();
      master.gain.cancelScheduledValues(now());
      master.gain.setTargetAtTime(on ? 0.75 : 0, now(), 0.08);
      return on;
    },
    update(dt, inCockpit) {
      if (!ctx || !on) return;
      const t = now(), u = UFO, sp = clamp(u.speed / 80, 0, 1.2);
      const muff = inCockpit ? 1 : 0.8;
      L.humG.gain.setTargetAtTime((0.2 + 0.08 * u.thrust) * muff, t, 0.15);
      L.humF.frequency.setTargetAtTime(240 + 520 * u.thrust + 600 * u.boostAmt, t, 0.15);
      const fb = 55 + 7 * sp + 16 * u.boostAmt + (u.dashT >= 0 ? 22 : 0);
      L.h1.frequency.setTargetAtTime(fb, t, 0.12); L.h2.frequency.setTargetAtTime(fb * 1.498, t, 0.12); L.h3.frequency.setTargetAtTime(fb * 0.502, t, 0.12);
      L.wob.o.frequency.setTargetAtTime(0.7 + 5 * u.boostAmt + (u.dashT >= 0 ? 9 : 0), t, 0.1);
      L.shG.gain.setTargetAtTime(0.012 + 0.05 * sp * sp, t, 0.2);
      L.shF.frequency.setTargetAtTime(1800 + 1800 * sp, t, 0.2);
      L.odG.gain.setTargetAtTime(0.16 * u.boostAmt, t, 0.1);
      L.odF.frequency.setTargetAtTime(500 + 2200 * u.boostAmt, t, 0.12);
      L.od1.frequency.setTargetAtTime(90 + 70 * u.boostAmt, t, 0.15); L.od2.frequency.setTargetAtTime(91.6 + 71 * u.boostAmt, t, 0.15);
      L.odNG.gain.setTargetAtTime(0.11 * u.boostAmt * u.boostAmt, t, 0.1);
      L.odNF.frequency.setTargetAtTime(500 + 1500 * u.boostAmt, t, 0.1);
      // beam: louder with power, pitch rises while a cow rides the column
      const riding = COWS.some(c => c.state === 3);
      L.bmG.gain.setTargetAtTime(0.13 * u.beamAmt, t, 0.06);
      L.th.frequency.setTargetAtTime(360 + 140 * u.energy + (riding ? 160 : 0), t, riding ? 0.6 : 0.2);
      L.sq.frequency.setTargetAtTime(riding ? 147 : 110, t, 0.3);
      L.sqF.frequency.setTargetAtTime(700 + 500 * u.beamAmt, t, 0.1);
      L.wub.o.frequency.setTargetAtTime(riding ? 10 : 6.5, t, 0.3);
      const w = (u.pullUp || (u.depleted && (INPUT.right || CTRL.beamKey || INPUT.touchBeam))) && (t * 5) % 2 < 1;
      L.wg.gain.setTargetAtTime(w ? 0.022 : 0, t, 0.01);
    },
    moo(pitch, kind = 0, vol = 1) {
      if (!on) return;
      if (kind === 0 && now() - lastMoo < 2.5) return;
      if (kind === 0) lastMoo = now();
      moo(pitch, kind, vol);
    },
    score(n) {
      if (!on) return;
      const t = now(), lift = Math.min(6, Math.floor(n / 5)) * 0.06 + 1;
      const notes = n % 5 === 0 ? [1046.5, 1318.5, 1568, 2093, 2637] : [1318.5, 1568, 2093];
      notes.forEach((f, i) => { tone(t, 0.16, 'square', f * lift, f * lift, 0.07, i * 0.055); tone(t, 0.22, 'triangle', f * 2 * lift, f * 2 * lift, 0.05, i * 0.055 + 0.01); });
      burst(t, 0.18, 'highpass', 5000, 8000, 0.7, 0.12);
      tone(t, 0.3, 'sine', 180, 60, 0.18);
    },
    dash() {
      if (!on) return;
      const t = now();
      burst(t, 0.55, 'bandpass', 380, 2600, 2.5, 0.32);
      tone(t, 0.42, 'sine', 260, 1300, 0.12);
      tone(t, 0.5, 'triangle', 900, 300, 0.05, 0.12);
    },
    boost() {
      if (!on) return;
      const t = now();
      tone(t, 0.45, 'sawtooth', 120, 520, 0.06);
      burst(t, 0.6, 'bandpass', 300, 2200, 1.2, 0.18);
    },
    grab() { if (!on) return; const t = now(); tone(t, 0.25, 'sine', 600, 1400, 0.06); tone(t, 0.25, 'sine', 900, 2000, 0.04, 0.05); },
    thud(vol = 1) { if (!on) return; const t = now(); burst(t, 0.3, 'lowpass', 700, 70, 0.8, 0.45 * vol); tone(t, 0.28, 'sine', 95, 38, 0.4 * vol); },
    splash(vol = 1) { if (!on) return; const t = now(); burst(t, 0.6, 'highpass', 900, 3000, 0.5, 0.25 * vol); burst(t, 0.4, 'lowpass', 900, 150, 0.7, 0.2 * vol, 0.03); },
    click(v = 1) { if (!on) return; const t = now(); burst(t, 0.05, 'highpass', 3000, 4000, 1, 0.2 * v); tone(t, 0.06, 'square', 900, 600, 0.035 * v); },
    blip() { if (!on) return; const t = now(); tone(t, 0.07, 'sine', 660, 990, 0.1); tone(t, 0.07, 'sine', 990, 1480, 0.06, 0.07); },
  };
  // an audio hiccup must never stop the flight: every call is fenced off
  for (const k of Object.keys(api)) {
    const d = Object.getOwnPropertyDescriptor(api, k);
    if (typeof d.value !== 'function') continue;
    const f = d.value;
    api[k] = function () { try { return f.apply(api, arguments); } catch (e) { if (!api._warned) { api._warned = true; console.warn('audio:', e && e.message); } } };
  }
  return api;
})();
