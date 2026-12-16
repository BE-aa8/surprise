// A tiny synth: every sound on the page is generated here, no audio files.

let ctx = null, master = null, sendDelay = null, noiseBuf = null;
let muted = false;

export function audio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.55;

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 4;
    master.connect(comp).connect(ctx.destination);

    // Dreamy feedback delay used as a shared "space" send.
    sendDelay = ctx.createGain(); sendDelay.gain.value = 0.32;
    const d = ctx.createDelay(1.5); d.delayTime.value = 0.33;
    const fb = ctx.createGain(); fb.gain.value = 0.38;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600;
    sendDelay.connect(d); d.connect(lp); lp.connect(fb); fb.connect(d); lp.connect(master);

    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

export const now = () => (ctx ? ctx.currentTime : 0);
export const isMuted = () => muted;
export function setMuted(m) {
  muted = m;
  if (master) master.gain.setTargetAtTime(m ? 0 : 0.55, ctx.currentTime, 0.05);
}

export const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

/** Play a single enveloped note. */
export function tone(freq, opts = {}) {
  const ac = audio(); if (!ac || muted) return;
  const {
    type = 'sine', dur = 0.5, vol = 0.18, when = 0, attack = 0.008,
    slideTo = null, space = 0.6, detune = 0, harmonics = false,
  } = opts;
  const t = (when || ac.currentTime) + 0.005;
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  g.connect(master);
  if (space > 0) {
    const s = ac.createGain(); s.gain.value = space; g.connect(s); s.connect(sendDelay);
  }
  const mk = (f, tp, v) => {
    const o = ac.createOscillator();
    o.type = tp; o.frequency.setValueAtTime(f, t); o.detune.value = detune;
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo * (f / freq), t + dur * 0.9);
    if (v !== 1) { const og = ac.createGain(); og.gain.value = v; o.connect(og).connect(g); } else o.connect(g);
    o.start(t); o.stop(t + dur + 0.05);
  };
  mk(freq, type, 1);
  if (harmonics) { mk(freq * 2, 'sine', 0.25); mk(freq * 3, 'sine', 0.08); }
}

/** A short filtered noise burst — clicks, whooshes, pops. */
export function noise(opts = {}) {
  const ac = audio(); if (!ac || muted) return;
  const { dur = 0.15, vol = 0.2, freq = 1200, q = 1, type = 'bandpass', when = 0, sweepTo = null } = opts;
  const t = (when || ac.currentTime) + 0.005;
  const src = ac.createBufferSource(); src.buffer = noiseBuf;
  const f = ac.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
  if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
  const g = ac.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(master);
  src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.05);
}

// ---------- little sound vocabulary ----------
const PENTA = [0, 2, 4, 7, 9];
export function pentaNote(i, base = 72) {
  const oct = Math.floor(i / 5);
  return mtof(base + oct * 12 + PENTA[((i % 5) + 5) % 5]);
}

export function chime(base = 72) {
  [0, 4, 7, 12, 16].forEach((s, i) => tone(mtof(base + s), { dur: 1.4, vol: 0.12, when: now() + i * 0.07, type: 'triangle', harmonics: true }));
}
export function fanfare() {
  const seq = [[67, 0], [72, 0.12], [76, 0.24], [79, 0.36], [76, 0.52], [79, 0.62], [84, 0.74]];
  seq.forEach(([m, d]) => tone(mtof(m), { type: 'square', dur: 0.22, vol: 0.06, when: now() + d, space: 0.3 }));
  tone(mtof(48), { type: 'triangle', dur: 1.2, vol: 0.12, when: now() + 0.74 });
}
export function sadTrombone() {
  [[62, 0], [61, 0.35], [60, 0.7], [59, 1.05]].forEach(([m, d], i) =>
    tone(mtof(m - 12), { type: 'sawtooth', dur: i === 3 ? 1.1 : 0.34, vol: 0.06, when: now() + d, slideTo: i === 3 ? mtof(m - 13) : null, space: 0.2 }));
}
export function pop() { tone(rand(500, 900), { type: 'sine', dur: 0.09, vol: 0.18, slideTo: 1600, space: 0.1 }); }
export function squeak() { tone(rand(700, 900), { type: 'triangle', dur: 0.18, vol: 0.14, slideTo: 1500, space: 0.25 }); }
export function boing() { tone(140, { type: 'sine', dur: 0.4, vol: 0.25, slideTo: 420, space: 0.2 }); }
export function sparkle() {
  for (let i = 0; i < 5; i++) tone(mtof(84 + PENTA[i] + (i > 3 ? 12 : 0)), { dur: 0.5, vol: 0.05, when: now() + i * 0.04, type: 'sine' });
}
export function whoosh() { noise({ dur: 0.5, vol: 0.18, freq: 300, sweepTo: 4000, q: 0.8 }); }
export function boom() {
  noise({ dur: 0.9, vol: 0.35, freq: 900, sweepTo: 80, type: 'lowpass', q: 0.5 });
  tone(70, { type: 'sine', dur: 0.6, vol: 0.25, slideTo: 35, space: 0 });
}

function rand(a, b) { return a + Math.random() * (b - a); }

/** The master bus (respects mute), for instruments that manage their own voices. */
export function masterNode() { audio(); return master; }
export function spaceNode() { audio(); return sendDelay; }
