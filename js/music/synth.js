// Instruments for the Practice Room, all synthesised with Web Audio.
import { audio, masterNode, spaceNode } from '../audio.js';
import { mtof } from './theory.js';

let noiseBuf = null;
function noise() {
  const ac = audio();
  if (!noiseBuf) {
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const s = ac.createBufferSource(); s.buffer = noiseBuf; return s;
}
const T = (when) => Math.max(when || 0, audio().currentTime + 0.002);

function out(node, space = 0) {
  node.connect(masterNode());
  if (space > 0) { const g = audio().createGain(); g.gain.value = space; node.connect(g).connect(spaceNode()); }
}

/** Warm electric-piano-ish voice. */
export function piano(midi, when = 0, dur = 1.2, vel = 0.8, { space = 0.25 } = {}) {
  const ac = audio(); if (!ac) return;
  const t = T(when), f = mtof(midi);
  const g = ac.createGain();
  const peak = 0.16 * vel;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + 0.006);
  g.gain.exponentialRampToValueAtTime(peak * 0.35, t + 0.25);
  g.gain.setTargetAtTime(0.0001, t + dur, 0.12);
  const lp = ac.createBiquadFilter(); lp.type = 'lowpass';
  lp.frequency.setValueAtTime(Math.min(12000, f * 10), t);
  lp.frequency.exponentialRampToValueAtTime(Math.max(400, f * 2.5), t + 0.6);
  lp.connect(g); out(g, space);
  const partials = [[1, 'triangle', 1], [2, 'sine', 0.35], [3, 'sine', 0.12], [1.003, 'sine', 0.5]];
  for (const [mul, type, amp] of partials) {
    const o = ac.createOscillator(); o.type = type; o.frequency.value = f * mul;
    const og = ac.createGain(); og.gain.value = amp;
    o.connect(og).connect(lp); o.start(t); o.stop(t + dur + 1);
  }
}

/** Round synth bass. */
export function bass(midi, when = 0, dur = 0.5, vel = 0.9) {
  const ac = audio(); if (!ac) return;
  const t = T(when), f = mtof(midi);
  const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f;
  const o2 = ac.createOscillator(); o2.type = 'sine'; o2.frequency.value = f;
  const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 4;
  lp.frequency.setValueAtTime(900, t); lp.frequency.exponentialRampToValueAtTime(180, t + 0.25);
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.22 * vel, t + 0.01);
  g.gain.setTargetAtTime(0.0001, t + dur * 0.9, 0.05);
  o.connect(lp); o2.connect(lp); lp.connect(g); out(g);
  o.start(t); o2.start(t); o.stop(t + dur + 0.5); o2.stop(t + dur + 0.5);
}

/** Metronome clicks. accent: 2 = bar start, 1 = beat, 0 = subdivision. */
export function click(when, accent = 1, sound = 'click', vol = 1) {
  const ac = audio(); if (!ac) return;
  const t = T(when);
  const g = ac.createGain();
  const amp = (accent === 2 ? 0.5 : accent === 1 ? 0.32 : 0.16) * vol;
  g.connect(masterNode());
  if (sound === 'beep') {
    const o = ac.createOscillator(); o.type = 'sine';
    o.frequency.value = accent === 2 ? 1760 : accent === 1 ? 1320 : 990;
    g.gain.setValueAtTime(amp, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
    o.connect(g); o.start(t); o.stop(t + 0.08);
  } else if (sound === 'wood') {
    const o = ac.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(accent === 2 ? 1250 : accent === 1 ? 900 : 700, t);
    o.frequency.exponentialRampToValueAtTime(accent === 2 ? 900 : 600, t + 0.05);
    const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1000; bp.Q.value = 2;
    g.gain.setValueAtTime(amp * 1.6, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    o.connect(bp).connect(g); o.start(t); o.stop(t + 0.1);
  } else if (sound === 'cowbell') {
    const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 800 * (accent === 2 ? 1.25 : 1); bp.Q.value = 1.5;
    for (const f of [540, 800]) { const o = ac.createOscillator(); o.type = 'square'; o.frequency.value = f * (accent === 2 ? 1.25 : 1); o.connect(bp); o.start(t); o.stop(t + 0.3); }
    g.gain.setValueAtTime(amp * 0.6, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
    bp.connect(g);
  } else {
    const n = noise();
    const hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = accent === 2 ? 3000 : 2000;
    g.gain.setValueAtTime(amp * 2, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
    n.connect(hp).connect(g); n.start(t); n.stop(t + 0.04);
    const o = ac.createOscillator(); o.frequency.value = accent === 2 ? 2400 : 1600;
    const og = ac.createGain(); og.gain.setValueAtTime(amp, t); og.gain.exponentialRampToValueAtTime(0.0001, t + 0.02);
    o.connect(og).connect(masterNode()); o.start(t); o.stop(t + 0.03);
  }
}

// ---------- drum kit ----------
export const DRUMS = {
  kick(t, v) {
    const ac = audio();
    const o = ac.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    const g = ac.createGain(); g.gain.setValueAtTime(0.9 * v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
    o.connect(g); out(g); o.start(t); o.stop(t + 0.5);
    const c = noise(); const cg = ac.createGain(); cg.gain.setValueAtTime(0.15 * v, t); cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.01);
    c.connect(cg); out(cg); c.start(t); c.stop(t + 0.02);
  },
  snare(t, v) {
    const ac = audio();
    const n = noise(); const hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1200;
    const g = ac.createGain(); g.gain.setValueAtTime(0.45 * v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    n.connect(hp).connect(g); out(g, 0.08); n.start(t); n.stop(t + 0.25);
    const o = ac.createOscillator(); o.type = 'triangle'; o.frequency.setValueAtTime(220, t); o.frequency.exponentialRampToValueAtTime(160, t + 0.08);
    const og = ac.createGain(); og.gain.setValueAtTime(0.4 * v, t); og.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
    o.connect(og); out(og); o.start(t); o.stop(t + 0.12);
  },
  clap(t, v) {
    const ac = audio();
    const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1500; bp.Q.value = 0.8;
    const g = ac.createGain(); out(g, 0.15); bp.connect(g);
    for (let i = 0; i < 4; i++) {
      const s = t + i * 0.011;
      g.gain.setValueAtTime(0.5 * v, s); g.gain.exponentialRampToValueAtTime(0.05, s + 0.01);
    }
    g.gain.setValueAtTime(0.4 * v, t + 0.045); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
    const n = noise(); n.connect(bp); n.start(t); n.stop(t + 0.3);
  },
  hat(t, v) {
    const ac = audio();
    const n = noise(); const hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 7000;
    const g = ac.createGain(); g.gain.setValueAtTime(0.22 * v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    n.connect(hp).connect(g); out(g); n.start(t); n.stop(t + 0.06);
  },
  openhat(t, v) {
    const ac = audio();
    const n = noise(); const hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 6500;
    const g = ac.createGain(); g.gain.setValueAtTime(0.2 * v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
    n.connect(hp).connect(g); out(g, 0.1); n.start(t); n.stop(t + 0.4);
  },
  tomLo(t, v) { tom(t, v, 110); },
  tomHi(t, v) { tom(t, v, 180); },
  rim(t, v) {
    const ac = audio();
    const o = ac.createOscillator(); o.type = 'square'; o.frequency.value = 1700;
    const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1700; bp.Q.value = 3;
    const g = ac.createGain(); g.gain.setValueAtTime(0.35 * v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
    o.connect(bp).connect(g); out(g); o.start(t); o.stop(t + 0.04);
  },
  cowbell(t, v) { click(t, 1, 'cowbell', v * 1.4); },
};
function tom(t, v, f) {
  const ac = audio();
  const o = ac.createOscillator(); o.type = 'sine';
  o.frequency.setValueAtTime(f * 1.6, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.08);
  const g = ac.createGain(); g.gain.setValueAtTime(0.55 * v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
  o.connect(g); out(g, 0.1); o.start(t); o.stop(t + 0.4);
}
export function drum(name, when = 0, vel = 1) {
  const ac = audio(); if (!ac) return;
  DRUMS[name](T(when), vel);
}

// ---------- plucked string (Karplus–Strong), for guitar chords ----------
const pluckCache = new Map();
function pluckBuffer(midi) {
  const ac = audio();
  const key = `${midi}|${ac.sampleRate}`;
  if (pluckCache.has(key)) return pluckCache.get(key);
  const sr = ac.sampleRate, f = mtof(midi);
  const N = Math.max(2, Math.round(sr / f));
  const len = Math.floor(sr * 2.4);
  const out = new Float32Array(len);
  const ring = new Float32Array(N);
  // a slightly low-passed noise burst sounds like a pick rather than a hiss
  let prev = 0;
  for (let i = 0; i < N; i++) { const n = Math.random() * 2 - 1; prev = prev * 0.45 + n * 0.55; ring[i] = prev; }
  // brighter, longer-ringing for low strings; faster decay up high
  const damp = 0.996 - Math.min(0.012, (midi - 40) * 0.00018);
  let idx = 0;
  for (let i = 0; i < len; i++) {
    const next = (idx + 1) % N;
    const v = ring[idx];
    out[i] = v;
    ring[idx] = damp * 0.5 * (v + ring[next]);
    idx = next;
  }
  // gentle fade at the very end
  for (let i = len - 2000; i < len; i++) out[i] *= (len - i) / 2000;
  const buf = ac.createBuffer(1, len, sr);
  buf.copyToChannel(out, 0);
  pluckCache.set(key, buf);
  return buf;
}
export function pluck(midi, when = 0, vel = 0.8, dur = 2.2) {
  const ac = audio(); if (!ac) return;
  const t = T(when);
  const src = ac.createBufferSource(); src.buffer = pluckBuffer(midi);
  const g = ac.createGain();
  g.gain.setValueAtTime(0.5 * vel, t);
  g.gain.setTargetAtTime(0.0001, t + dur, 0.08);
  const body = ac.createBiquadFilter(); body.type = 'peaking'; body.frequency.value = 220; body.gain.value = 4; body.Q.value = 0.8;
  src.connect(body).connect(g); out(g, 0.12);
  src.start(t); src.stop(t + dur + 0.6);
}
/** Strum several notes, low to high (down) or high to low (up). */
export function strum(midis, when = 0, { up = false, spread = 0.028, vel = 0.8 } = {}) {
  const t = T(when);
  const order = up ? [...midis].reverse() : midis;
  order.forEach((m, i) => pluck(m, t + i * spread, vel * (0.85 + Math.random() * 0.15)));
}

/** Bright synth lead: two detuned saws through a plucky filter, with a touch of vibrato. */
export function lead(midi, when = 0, dur = 0.4, vel = 0.8) {
  const ac = audio(); if (!ac) return;
  const t = T(when), f = mtof(midi);
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.11 * vel, t + 0.012);
  g.gain.setTargetAtTime(0.07 * vel, t + 0.05, 0.1);
  g.gain.setTargetAtTime(0.0001, t + dur, 0.06);
  const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 6;
  lp.frequency.setValueAtTime(f * 8, t); lp.frequency.exponentialRampToValueAtTime(Math.max(600, f * 3), t + 0.25);
  const vib = ac.createOscillator(); vib.frequency.value = 5.5;
  const vg = ac.createGain(); vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(f * 0.006, t + 0.35);
  vib.connect(vg);
  for (const det of [-7, 7]) {
    const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = det;
    vg.connect(o.frequency);
    o.connect(lp); o.start(t); o.stop(t + dur + 0.5);
  }
  vib.start(t); vib.stop(t + dur + 0.5);
  lp.connect(g); out(g, 0.25);
}
