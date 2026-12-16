// Synth keyboard: a playable polyphonic subtractive synth with an ADSR envelope,
// a resonant filter with its own envelope, vibrato, an arpeggiator and a recorder
// that can export what you played as MIDI.
import { createPiano } from './instruments.js';
import { mtof, midiName } from './theory.js';
import { midiFile, downloadMidi } from './midi.js';
import { audio, masterNode, spaceNode } from '../audio.js';
import { store, toast } from '../utils.js';
import { listenMidi, midiButton } from './midiin.js';

const PRESETS = {
  'Warm pad': { wave: 'supersaw', attack: 0.6, decay: 0.8, sustain: 0.8, release: 1.4, cutoff: 1800, res: 2, env: 0.4, vib: 0.15, space: 0.5, glide: 0 },
  'Bright lead': { wave: 'sawtooth', attack: 0.01, decay: 0.2, sustain: 0.7, release: 0.2, cutoff: 4200, res: 6, env: 0.5, vib: 0.35, space: 0.3, glide: 0.06 },
  'Pluck': { wave: 'square', attack: 0.002, decay: 0.25, sustain: 0, release: 0.25, cutoff: 900, res: 8, env: 0.9, vib: 0, space: 0.45, glide: 0 },
  'Organ': { wave: 'organ', attack: 0.01, decay: 0.1, sustain: 1, release: 0.08, cutoff: 6000, res: 0, env: 0, vib: 0.25, space: 0.2, glide: 0 },
  'Sub bass': { wave: 'triangle', attack: 0.005, decay: 0.3, sustain: 0.8, release: 0.15, cutoff: 700, res: 3, env: 0.3, vib: 0, space: 0, glide: 0.04 },
  'Brass': { wave: 'sawtooth', attack: 0.08, decay: 0.3, sustain: 0.6, release: 0.25, cutoff: 1400, res: 2, env: 0.7, vib: 0.2, space: 0.25, glide: 0 },
  'Glass bells': { wave: 'sine', attack: 0.002, decay: 1.4, sustain: 0, release: 1.2, cutoff: 8000, res: 0, env: 0, vib: 0, space: 0.7, glide: 0, fm: true },
  'Chiptune': { wave: 'square', attack: 0.001, decay: 0.05, sustain: 0.6, release: 0.05, cutoff: 9000, res: 0, env: 0, vib: 0, space: 0.1, glide: 0 },
};
const PARAMS = [
  ['attack', 'Attack', 0.001, 2, 0.001, 's'], ['decay', 'Decay', 0.01, 2, 0.01, 's'], ['sustain', 'Sustain', 0, 1, 0.01, ''], ['release', 'Release', 0.01, 3, 0.01, 's'],
  ['cutoff', 'Cutoff', 100, 10000, 1, 'Hz'], ['res', 'Resonance', 0, 20, 0.1, ''], ['env', 'Filter env', 0, 1, 0.01, ''], ['vib', 'Vibrato', 0, 1, 0.01, ''], ['space', 'Echo', 0, 1, 0.01, ''], ['glide', 'Glide', 0, 0.3, 0.005, 's'],
];
const KEYMAP = 'awsedftgyhujkolp;';

export function initSynthKb() {
  const $ = (id) => document.getElementById(id);
  const pianoEl = $('sk-piano'), waveSel = $('sk-wave'), presetSel = $('sk-preset'), knobs = $('sk-knobs'), octOut = $('sk-oct'), scope = $('sk-scope');
  const arpSel = $('sk-arp'), arpRate = $('sk-arp-rate'), arpOct = $('sk-arp-oct'), latchIn = $('sk-latch'), bpmIn = $('sk-bpm'), recBtn = $('sk-rec'), playBtn = $('sk-playrec'), recInfo = $('sk-rec-info'), held = $('sk-held');
  const st = Object.assign({ preset: 'Warm pad', ...PRESETS['Warm pad'], oct: 0, arp: 'off', rate: 4, arpOct: 1, latch: false, bpm: 110 }, store.get('synthkb', {}));
  const save = () => store.set('synthkb', st);

  for (const n of Object.keys(PRESETS)) { const o = document.createElement('option'); o.value = n; o.textContent = n; presetSel.appendChild(o); }
  presetSel.value = st.preset; waveSel.value = st.wave;
  arpSel.value = st.arp; arpRate.value = st.rate; arpOct.value = st.arpOct; latchIn.checked = st.latch; bpmIn.value = st.bpm;

  const inputs = {};
  for (const [k, label, min, max, stepv, unit] of PARAMS) {
    const w = document.createElement('label'); w.className = 'sk-knob';
    w.innerHTML = `<span>${label}</span><input type="range" min="${min}" max="${max}" step="${stepv}"><b></b>`;
    const inp = w.querySelector('input'), out = w.querySelector('b');
    const fmt = () => { const v = st[k]; out.textContent = unit === 's' ? (v < 1 ? `${Math.round(v * 1000)}ms` : `${v.toFixed(2)}s`) : unit === 'Hz' ? (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : Math.round(v)) : Math.round(v * (max <= 1 ? 100 : 1)) + (max <= 1 ? '%' : ''); };
    // cutoff on a log scale feels much nicer
    if (k === 'cutoff') { inp.min = 0; inp.max = 1000; inp.step = 1; inp.value = Math.round(Math.log(st.cutoff / 100) / Math.log(100) * 1000); }
    else inp.value = st[k];
    inp.addEventListener('input', () => { st[k] = k === 'cutoff' ? 100 * Math.pow(100, Number(inp.value) / 1000) : Number(inp.value); st.preset = ''; presetSel.value = ''; fmt(); save(); liveUpdate(); });
    fmt(); inputs[k] = { inp, fmt };
    knobs.appendChild(w);
  }
  function applyPreset(name) {
    Object.assign(st, { fm: false }, PRESETS[name]); st.preset = name; waveSel.value = st.wave;
    for (const [k, { inp, fmt }] of Object.entries(inputs)) { inp.value = k === 'cutoff' ? Math.round(Math.log(st.cutoff / 100) / Math.log(100) * 1000) : st[k]; fmt(); }
    save();
  }
  presetSel.addEventListener('change', () => { if (presetSel.value) applyPreset(presetSel.value); demo(); });
  waveSel.addEventListener('change', () => { st.wave = waveSel.value; st.preset = ''; presetSel.value = ''; save(); });

  // ---------- audio graph ----------
  let bus = null, analyser = null, lastFreq = null;
  function ensureBus() {
    const ac = audio(); if (bus) return ac;
    bus = ac.createGain(); bus.gain.value = 0.7;
    analyser = ac.createAnalyser(); analyser.fftSize = 2048;
    bus.connect(analyser); bus.connect(masterNode());
    return ac;
  }
  const voices = new Map(); // midi → voice
  function noteOn(m, when = 0, vel = 0.85) {
    const ac = ensureBus(); const t = Math.max(when, ac.currentTime);
    if (voices.has(m)) noteOff(m, t);
    const f = mtof(m);
    const g = ac.createGain(); g.gain.value = 0;
    const filt = ac.createBiquadFilter(); filt.type = 'lowpass'; filt.Q.value = st.res;
    const oscs = [];
    const mk = (type, mul = 1, det = 0, amp = 1) => {
      const o = ac.createOscillator(); o.type = type; o.detune.value = det;
      if (st.glide > 0 && lastFreq) { o.frequency.setValueAtTime(lastFreq * mul, t); o.frequency.exponentialRampToValueAtTime(f * mul, t + st.glide); } else o.frequency.setValueAtTime(f * mul, t);
      const og = ac.createGain(); og.gain.value = amp; o.connect(og).connect(filt); o.start(t); oscs.push(o); return o;
    };
    if (st.wave === 'supersaw') [-14, -6, 0, 6, 14].forEach((d) => mk('sawtooth', 1, d, 0.28));
    else if (st.wave === 'organ') [[1, 0.6], [2, 0.35], [3, 0.2], [4, 0.15], [0.5, 0.3]].forEach(([mul, a]) => mk('sine', mul, 0, a));
    else mk(st.wave, 1, 0, st.wave === 'square' || st.wave === 'sawtooth' ? 0.55 : 0.9);
    if (st.fm) { // bell: a sine modulating the carrier's frequency
      const mod = ac.createOscillator(); mod.frequency.value = f * 3.5; const mg = ac.createGain();
      mg.gain.setValueAtTime(f * 2.5, t); mg.gain.exponentialRampToValueAtTime(f * 0.05, t + 1.5);
      mod.connect(mg); oscs.forEach((o) => mg.connect(o.frequency)); mod.start(t); oscs.push(mod);
    }
    if (st.vib > 0) {
      const lfo = ac.createOscillator(); lfo.frequency.value = 5.5; const lg = ac.createGain();
      lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(st.vib * 25, t + 0.4);
      lfo.connect(lg); oscs.forEach((o) => { if (o.type !== 'sine' || st.wave !== 'organ' || true) lg.connect(o.detune); }); lfo.start(t); oscs.push(lfo);
    }
    // filter envelope
    const base = st.cutoff, peak = Math.min(18000, base * (1 + st.env * 8));
    filt.frequency.setValueAtTime(peak, t);
    filt.frequency.setTargetAtTime(base, t + st.attack, Math.max(0.02, st.decay / 3));
    // amp envelope
    const amp = 0.32 * vel;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(amp, t + st.attack);
    g.gain.setTargetAtTime(amp * st.sustain, t + st.attack, Math.max(0.01, st.decay / 3));
    filt.connect(g); g.connect(bus);
    let send = null;
    if (st.space > 0) { send = ac.createGain(); send.gain.value = st.space * 0.7; g.connect(send).connect(spaceNode()); }
    const v = { g, filt, oscs, t0: t, send, amp };
    voices.set(m, v); lastFreq = f;
    // a sustain of 0 means a one-shot (plucks, bells): free it after the decay
    if (st.sustain === 0) setTimeout(() => { if (voices.get(m) === v) release(m, v, audio().currentTime); }, (t - ac.currentTime + st.attack + st.decay * 2) * 1000);
    return v;
  }
  function release(m, v, t) {
    v.g.gain.cancelScheduledValues(t);
    v.g.gain.setValueAtTime(v.g.gain.value, t);
    v.g.gain.setTargetAtTime(0, t, Math.max(0.01, st.release / 4));
    v.oscs.forEach((o) => { try { o.stop(t + st.release * 1.5 + 0.1); } catch { /* not started */ } });
    if (voices.get(m) === v) voices.delete(m);
  }
  function noteOff(m, when = 0) { const v = voices.get(m); if (!v) return; release(m, v, Math.max(when, audio().currentTime)); }
  function liveUpdate() { for (const v of voices.values()) { v.filt.Q.value = st.res; v.filt.frequency.setTargetAtTime(st.cutoff, audio().currentTime, 0.03); } }
  function allOff() { for (const m of [...voices.keys()]) noteOff(m); }

  // ---------- keyboard ----------
  const pianoUI = createPiano(pianoEl, { lo: 48, hi: 84, sound: false, onPress: () => {} });
  const down = new Set(); // keys physically held
  const latched = new Set();
  function press(m) {
    audio();
    if (st.arp !== 'off') {
      if (st.latch && down.size === 0) latched.clear();
      down.add(m); if (st.latch) latched.add(m);
      if (!arpTimer) startArp();
    } else { down.add(m); noteOn(m); }
    pianoUI.keys.get(m)?.classList.add('down');
    rec('on', m); paintHeld();
  }
  function lift(m) {
    if (!down.has(m)) return;
    down.delete(m);
    if (st.arp === 'off') noteOff(m);
    pianoUI.keys.get(m)?.classList.remove('down');
    rec('off', m); paintHeld();
    if (st.arp !== 'off' && !st.latch && down.size === 0) stopArp();
  }
  for (const [m, k] of pianoUI.keys) {
    k.addEventListener('pointerdown', (e) => { k.setPointerCapture?.(e.pointerId); press(m); });
    k.addEventListener('pointerup', () => lift(m));
    k.addEventListener('pointercancel', () => lift(m));
    k.addEventListener('pointerleave', (e) => { if (e.buttons) lift(m); });
  }
  const keyHeld = new Map();
  window.addEventListener('keydown', (e) => {
    if (!pianoEl.offsetParent || e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.target.closest('input:not([type=checkbox]):not([type=range]), select, textarea')) return;
    const k = e.key.toLowerCase();
    if (k === 'z') { st.oct = Math.max(-2, st.oct - 1); octOut.textContent = st.oct; save(); return; }
    if (k === 'x') { st.oct = Math.min(2, st.oct + 1); octOut.textContent = st.oct; save(); return; }
    const i = KEYMAP.indexOf(k); if (i < 0) return;
    const m = 60 + i + st.oct * 12; keyHeld.set(k, m); press(m);
  });
  window.addEventListener('keyup', (e) => { const k = e.key.toLowerCase(); const m = keyHeld.get(k); if (m != null) { keyHeld.delete(k); lift(m); } });
  window.addEventListener('blur', () => { for (const m of [...down]) lift(m); });
  octOut.textContent = st.oct;
  // MIDI keyboard: velocity-sensitive, with the sustain pedal
  let pedal = false; const pedalHeld = new Set();
  listenMidi((e) => {
    if (!pianoEl.offsetParent) return;
    if (e.type === 'on') { pedalHeld.delete(e.note); if (st.arp !== 'off') press(e.note); else { audio(); down.add(e.note); noteOn(e.note, 0, 0.3 + e.vel * 0.7); pianoUI.keys.get(e.note)?.classList.add('down'); rec('on', e.note); paintHeld(); } }
    else if (e.type === 'off') { if (pedal && st.arp === 'off') { pedalHeld.add(e.note); down.delete(e.note); pianoUI.keys.get(e.note)?.classList.remove('down'); rec('off', e.note); paintHeld(); } else lift(e.note); }
    else if (e.type === 'sustain') { pedal = e.on; if (!pedal) { for (const m of pedalHeld) noteOff(m); pedalHeld.clear(); } }
  });
  midiButton($('sk-midi-in'));
  $('sk-oct-down').addEventListener('click', () => { st.oct = Math.max(-2, st.oct - 1); octOut.textContent = st.oct; save(); });
  $('sk-oct-up').addEventListener('click', () => { st.oct = Math.min(2, st.oct + 1); octOut.textContent = st.oct; save(); });
  function paintHeld() { const notes = [...(st.arp !== 'off' && st.latch ? latched : down)].sort((a, b) => a - b); held.textContent = notes.length ? notes.map((m) => midiName(m)).join(' ') : ''; }

  // ---------- arpeggiator ----------
  let arpTimer = 0, arpIdx = 0, arpNext = 0, arpLast = null, arpDir = 1;
  function arpNotes() {
    const base = [...(st.latch ? latched : down)].sort((a, b) => a - b);
    const out = []; for (let o = 0; o < st.arpOct; o++) base.forEach((m) => out.push(m + o * 12));
    return out;
  }
  function startArp() {
    const ac = ensureBus(); arpNext = ac.currentTime + 0.02; arpIdx = 0; arpDir = 1;
    arpTimer = setInterval(() => {
      const per = 60 / st.bpm / st.rate;
      while (arpNext < audio().currentTime + 0.1) {
        const ns = arpNotes();
        if (!ns.length) { arpNext += per; continue; }
        let m;
        if (st.arp === 'up') m = ns[arpIdx % ns.length];
        else if (st.arp === 'down') m = ns[ns.length - 1 - (arpIdx % ns.length)];
        else if (st.arp === 'random') m = ns[Math.floor(Math.random() * ns.length)];
        else { // up-down without repeating the ends
          const cyc = ns.length > 1 ? ns.length * 2 - 2 : 1; const i = arpIdx % cyc; m = ns[i < ns.length ? i : cyc - i];
        }
        arpIdx++;
        const t = arpNext;
        noteOn(m, t, 0.75);
        const offAt = t + per * 0.8;
        setTimeout(() => noteOff(m, offAt), Math.max(0, (offAt - audio().currentTime) * 1000 - 5));
        recAt(m, t, per * 0.8);
        arpLast = m; arpNext += per;
      }
    }, 25);
  }
  function stopArp() { clearInterval(arpTimer); arpTimer = 0; allOff(); }
  arpSel.addEventListener('change', () => { st.arp = arpSel.value; save(); stopArp(); latched.clear(); paintHeld(); });
  arpRate.addEventListener('change', () => { st.rate = Number(arpRate.value); save(); });
  arpOct.addEventListener('change', () => { st.arpOct = Number(arpOct.value); save(); });
  latchIn.addEventListener('change', () => { st.latch = latchIn.checked; save(); if (!st.latch) { latched.clear(); if (!down.size) stopArp(); } paintHeld(); });
  bpmIn.addEventListener('change', () => { st.bpm = Math.max(40, Math.min(240, Number(bpmIn.value) || 110)); bpmIn.value = st.bpm; save(); });

  // ---------- recorder ----------
  let recording = false, recStart = 0, take = store.get('synthTake', []), openNotes = new Map(), playTimers = [];
  function rec(kind, m) {
    if (!recording || st.arp !== 'off') return;
    const t = audio().currentTime - recStart;
    if (kind === 'on') openNotes.set(m, t);
    else if (openNotes.has(m)) { take.push({ m, t: openNotes.get(m), d: Math.max(0.05, t - openNotes.get(m)) }); openNotes.delete(m); }
  }
  function recAt(m, t, d) { if (recording) take.push({ m, t: t - recStart, d }); }
  function paintRec() {
    recBtn.textContent = recording ? '■ Stop recording' : '⏺ Record';
    recBtn.classList.toggle('rec', recording);
    const dur = take.length ? Math.max(...take.map((n) => n.t + n.d)) : 0;
    recInfo.textContent = recording ? 'Recording… play something!' : take.length ? `${take.length} notes · ${dur.toFixed(1)} s` : 'Nothing recorded yet.';
    playBtn.disabled = !take.length || recording; $('sk-midi').disabled = !take.length || recording;
  }
  recBtn.addEventListener('click', () => {
    audio();
    if (!recording) { take = []; openNotes.clear(); recording = true; recStart = audio().currentTime; }
    else {
      const t = audio().currentTime - recStart;
      for (const [m, t0] of openNotes) take.push({ m, t: t0, d: t - t0 });
      openNotes.clear(); recording = false;
      // trim leading silence
      const first = take.length ? Math.min(...take.map((n) => n.t)) : 0; take.forEach((n) => { n.t -= first; });
      store.set('synthTake', take);
    }
    paintRec();
  });
  playBtn.addEventListener('click', () => {
    if (playTimers.length) { playTimers.forEach(clearTimeout); playTimers = []; allOff(); playBtn.textContent = '▶ Play back'; return; }
    const ac = ensureBus(), t0 = ac.currentTime + 0.1;
    for (const n of take) { noteOn(n.m, t0 + n.t, 0.85); playTimers.push(setTimeout(() => noteOff(n.m, t0 + n.t + n.d), (n.t + n.d) * 1000 + 100)); }
    const end = Math.max(...take.map((n) => n.t + n.d));
    playTimers.push(setTimeout(() => { playTimers = []; playBtn.textContent = '▶ Play back'; }, end * 1000 + 300));
    playBtn.textContent = '■ Stop';
  });
  $('sk-midi').addEventListener('click', () => {
    const spb = 60 / st.bpm;
    downloadMidi(midiFile({ bpm: st.bpm, tracks: [{ name: st.preset || 'Synth', ch: 0, program: 81, notes: take.map((n) => ({ t: n.t / spb, d: n.d / spb, m: n.m, v: 0.8 })) }] }), 'synth-take');
    toast('💾', 'Saved your take as MIDI', null, 1600);
  });

  // ---------- scope ----------
  const sctx = scope.getContext('2d'); let buf = null;
  function drawScope() {
    requestAnimationFrame(drawScope);
    if (!scope.offsetParent) return;
    const dpr = Math.min(2, devicePixelRatio || 1), W = scope.clientWidth, H = scope.clientHeight;
    if (scope.width !== Math.round(W * dpr)) { scope.width = Math.round(W * dpr); scope.height = Math.round(H * dpr); }
    sctx.setTransform(dpr, 0, 0, dpr, 0, 0); sctx.clearRect(0, 0, W, H);
    sctx.fillStyle = '#ffffff10'; sctx.fillRect(0, H / 2, W, 1);
    if (!analyser) return;
    buf ||= new Float32Array(analyser.fftSize); analyser.getFloatTimeDomainData(buf);
    let s0 = 0; for (let i = 1; i < buf.length / 2; i++) if (buf[i - 1] < 0 && buf[i] >= 0) { s0 = i; break; }
    sctx.beginPath(); const n = 1024;
    for (let i = 0; i < n; i++) { const x = (i / n) * W, y = H / 2 - buf[s0 + i] * H * 1.2; i ? sctx.lineTo(x, y) : sctx.moveTo(x, y); }
    sctx.strokeStyle = '#ff7eb6'; sctx.lineWidth = 2; sctx.stroke();
  }
  requestAnimationFrame(drawScope);

  function demo() { audio(); const ac = ensureBus(); [60, 64, 67, 72].forEach((m, i) => { noteOn(m, ac.currentTime + i * 0.12, 0.8); setTimeout(() => noteOff(m), 700 + i * 120); }); }
  paintRec();
  return {
    stop() { stopArp(); allOff(); latched.clear(); for (const m of [...down]) lift(m); if (recording) recBtn.click(); },
    toggle() { recBtn.click(); },
  };
}
