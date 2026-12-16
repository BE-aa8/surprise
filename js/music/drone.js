// Drone generator: a sustained reference tone (with optional fifth, octave and third)
// for practising intonation and improvising, plus a mic meter that shows how close
// each note you play is to the pure, just-intonation interval above the drone.
import { mtof, ftom, noteName, prefersFlats, pc, midiName } from './theory.js';
import { detectPitch } from './tuner.js';
import { audio, masterNode, spaceNode } from '../audio.js';
import { store, toast } from '../utils.js';

const SOUNDS = { pure: '〰️ Pure', warm: '🎻 Warm strings', organ: '⛪ Organ', tanpura: '🪕 Tanpura', pad: '🌌 Synth pad' };
// just ratios for each semitone above the root
const JUST = [[1, 1, 'unison'], [16, 15, 'minor 2nd'], [9, 8, 'major 2nd'], [6, 5, 'minor 3rd'], [5, 4, 'major 3rd'], [4, 3, 'perfect 4th'], [45, 32, 'tritone'], [3, 2, 'perfect 5th'], [8, 5, 'minor 6th'], [5, 3, 'major 6th'], [9, 5, 'minor 7th'], [15, 8, 'major 7th']];

export function initDrone() {
  const $ = (id) => document.getElementById(id);
  const rootsEl = $('dr-roots'), playBtn = $('dr-play'), soundSel = $('dr-sound'), octSel = $('dr-oct'), volIn = $('dr-vol'), a4In = $('dr-a4');
  const fifthIn = $('dr-fifth'), octIn = $('dr-octave'), thirdSel = $('dr-third'), micBtn = $('dr-mic'), meter = $('dr-meter'), readout = $('dr-readout'), ring = $('dr-ring');
  const st = Object.assign({ root: 2, oct: 3, sound: 'warm', vol: 0.6, a4: 440, fifth: true, octave: false, third: 'none' }, store.get('drone', {}));
  const save = () => store.set('drone', st);

  for (const [k, n] of Object.entries(SOUNDS)) { const o = document.createElement('option'); o.value = k; o.textContent = n; soundSel.appendChild(o); }
  soundSel.value = st.sound; octSel.value = st.oct; volIn.value = st.vol; a4In.value = st.a4; fifthIn.checked = st.fifth; octIn.checked = st.octave; thirdSel.value = st.third;
  for (let p = 0; p < 12; p++) {
    const b = document.createElement('button'); b.textContent = noteName(p, prefersFlats(p)); b.dataset.pc = p;
    b.addEventListener('click', () => { st.root = p; save(); paintRoots(); if (on) rebuild(); });
    rootsEl.appendChild(b);
  }
  const paintRoots = () => [...rootsEl.children].forEach((b) => b.classList.toggle('active', Number(b.dataset.pc) === st.root));
  const rootMidi = () => 12 * (st.oct + 1) + st.root;
  const freq = (m) => mtof(m, st.a4);

  let on = false, bus = null, layers = [], tanT = 0;
  function makeBus() {
    const ac = audio();
    bus = ac.createGain(); bus.gain.value = 0;
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 5000;
    bus.connect(lp).connect(masterNode());
    const s = ac.createGain(); s.gain.value = 0.35; lp.connect(s).connect(spaceNode());
    return ac;
  }
  function voice(f, amp) {
    const ac = audio(), g = ac.createGain(); g.gain.value = amp; g.connect(bus);
    const nodes = [];
    const osc = (type, ff, det = 0, a = 1) => { const o = ac.createOscillator(); o.type = type; o.frequency.value = ff; o.detune.value = det; const og = ac.createGain(); og.gain.value = a; o.connect(og).connect(g); o.start(); nodes.push(o); return o; };
    if (st.sound === 'pure') osc('sine', f);
    else if (st.sound === 'organ') [[1, 0.6], [2, 0.4], [3, 0.18], [4, 0.14], [6, 0.06]].forEach(([m, a]) => osc('sine', f * m, 0, a));
    else if (st.sound === 'pad') { [-10, 0, 10].forEach((d) => osc('sawtooth', f, d, 0.12)); }
    else if (st.sound === 'warm') {
      const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = f * 5; lp.Q.value = 0.7;
      g.disconnect(); lp.connect(g); g.connect(bus);
      [-6, 0, 7].forEach((d) => { const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = d; const og = ac.createGain(); og.gain.value = 0.16; o.connect(og).connect(lp); o.start(); nodes.push(o); });
      // slow bow-like swell
      const lfo = ac.createOscillator(); lfo.frequency.value = 0.18; const lg = ac.createGain(); lg.gain.value = amp * 0.25; lfo.connect(lg).connect(g.gain); lfo.start(); nodes.push(lfo);
    }
    layers.push({ g, nodes });
  }
  // tanpura: repeating plucked pattern Pa–Sa–Sa–Sa (fifth, octave, octave, root)
  function tanpuraPluck(f, t) {
    const ac = audio();
    const g = ac.createGain(); g.connect(bus);
    const lp = ac.createBiquadFilter(); lp.type = 'bandpass'; lp.frequency.value = f * 6; lp.Q.value = 0.6;
    // a buzzing "jawari" tone: rich saw with a slowly closing filter
    const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f;
    const o2 = ac.createOscillator(); o2.type = 'sawtooth'; o2.frequency.value = f * 1.002;
    lp.frequency.setValueAtTime(f * 8, t); lp.frequency.exponentialRampToValueAtTime(f * 2, t + 3);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.22, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 4);
    o.connect(lp); o2.connect(lp); lp.connect(g); o.start(t); o2.start(t); o.stop(t + 4.1); o2.stop(t + 4.1);
  }
  function rebuild() {
    const ac = audio();
    for (const l of layers) { l.g.gain.setTargetAtTime(0, ac.currentTime, 0.15); l.nodes.forEach((n) => n.stop(ac.currentTime + 0.8)); }
    layers = []; clearInterval(tanT); tanT = 0;
    const r = rootMidi();
    if (st.sound === 'tanpura') {
      const pattern = [st.fifth ? freq(r - 5) : freq(r + 12), freq(r + 12), freq(r + 12), freq(r)];
      let i = 0, next = ac.currentTime + 0.05;
      const tick = () => { while (next < audio().currentTime + 0.2) { tanpuraPluck(pattern[i % 4], next); next += i % 4 === 3 ? 1.1 : 0.55; i++; } };
      tick(); tanT = setInterval(tick, 60);
      return;
    }
    voice(freq(r), 0.5);
    if (st.fifth) voice(freq(r) * 1.5, 0.3); // pure fifth, not the tempered one: no beating
    if (st.octave) voice(freq(r) * 2, 0.22);
    if (st.third === 'major') voice(freq(r) * 1.25, 0.18);
    if (st.third === 'minor') voice(freq(r) * 1.2, 0.18);
  }
  function start() {
    const ac = bus ? audio() : makeBus();
    on = true; rebuild();
    bus.gain.cancelScheduledValues(ac.currentTime);
    bus.gain.setTargetAtTime(st.vol * 0.7, ac.currentTime, 0.6);
    playBtn.textContent = '■ Stop drone'; playBtn.classList.add('playing'); ring.classList.add('on');
  }
  function stop() {
    if (!on) return; on = false;
    const ac = audio(); bus.gain.setTargetAtTime(0, ac.currentTime, 0.3);
    setTimeout(() => { if (!on) { for (const l of layers) l.nodes.forEach((n) => { try { n.stop(); } catch { /* done */ } }); layers = []; clearInterval(tanT); tanT = 0; } }, 1600);
    playBtn.textContent = '▶ Start drone'; playBtn.classList.remove('playing'); ring.classList.remove('on');
  }
  playBtn.addEventListener('click', () => (on ? stop() : start()));
  const change = (fn) => () => { fn(); save(); if (on) rebuild(); paintRing(); };
  soundSel.addEventListener('change', change(() => { st.sound = soundSel.value; }));
  octSel.addEventListener('change', change(() => { st.oct = Number(octSel.value); }));
  fifthIn.addEventListener('change', change(() => { st.fifth = fifthIn.checked; }));
  octIn.addEventListener('change', change(() => { st.octave = octIn.checked; }));
  thirdSel.addEventListener('change', change(() => { st.third = thirdSel.value; }));
  a4In.addEventListener('change', change(() => { st.a4 = Math.max(400, Math.min(480, Number(a4In.value) || 440)); a4In.value = st.a4; }));
  volIn.addEventListener('input', () => { st.vol = Number(volIn.value); save(); if (on) bus.gain.setTargetAtTime(st.vol * 0.7, audio().currentTime, 0.1); });

  // ---------- intonation meter ----------
  let micOn = false, stream = null, analyser = null, buf = null, raf = 0, smooth = null;
  async function toggleMic() {
    if (micOn) { micOn = false; cancelAnimationFrame(raf); stream?.getTracks().forEach((t) => t.stop()); micBtn.textContent = '🎤 Check my intonation'; micBtn.classList.remove('playing'); readout.innerHTML = ''; meter.style.setProperty('--c', 0); return; }
    try {
      const ac = audio();
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false } });
      const src = ac.createMediaStreamSource(stream); analyser = ac.createAnalyser(); analyser.fftSize = 2048; buf = new Float32Array(2048); src.connect(analyser);
      micOn = true; micBtn.textContent = '■ Stop listening'; micBtn.classList.add('playing'); listen();
    } catch { toast('🎤', 'No microphone access', null, 2000); }
  }
  function listen() {
    if (!micOn) return;
    raf = requestAnimationFrame(listen);
    analyser.getFloatTimeDomainData(buf);
    const { f, clarity } = detectPitch(buf, audio().sampleRate);
    if (f < 0 || clarity < 0.85) { smooth = null; return; }
    smooth = smooth == null ? f : smooth * 0.8 + f * 0.2;
    const rootF = freq(rootMidi());
    const cents = 1200 * Math.log2(smooth / rootF);
    const semis = Math.round(cents / 100), deg = pc(semis), oct = Math.floor(semis / 12);
    const [n, d, name] = JUST[deg];
    const justCents = 1200 * Math.log2(n / d) + oct * 1200;
    const vsJust = Math.round(cents - justCents), vsET = Math.round(cents - semis * 100);
    meter.style.setProperty('--c', Math.max(-50, Math.min(50, vsJust)) / 50);
    meter.classList.toggle('good', Math.abs(vsJust) <= 8);
    const m = Math.round(ftom(smooth, st.a4));
    readout.innerHTML = `<b>${midiName(m, prefersFlats(st.root) || [1, 3, 8, 10].includes(deg))}</b>: a ${name} above ${noteName(st.root, prefersFlats(st.root))}<br><span class="${Math.abs(vsJust) <= 8 ? 'ok' : ''}">${vsJust > 0 ? '+' : ''}${vsJust}¢ from pure (${n}:${d})</span> · <span class="muted">${vsET > 0 ? '+' : ''}${vsET}¢ from equal temperament</span>`;
  }
  micBtn.addEventListener('click', toggleMic);

  function paintRing() {
    const r = noteName(st.root, prefersFlats(st.root));
    ring.querySelector('b').textContent = r;
    const parts = [`${r}${st.oct}`]; if (st.fifth) parts.push('5th'); if (st.octave) parts.push('8ve'); if (st.third !== 'none') parts.push(`${st.third} 3rd`);
    ring.querySelector('span').textContent = st.sound === 'tanpura' ? `${r}${st.oct} tanpura` : parts.join(' + ');
  }
  paintRoots(); paintRing();
  return {
    stop() { stop(); if (micOn) toggleMic(); },
    toggle: () => (on ? stop() : start()),
    keys(e) {
      const i = ['c', 'd', 'e', 'f', 'g', 'a', 'b'].indexOf(e.key.toLowerCase());
      if (i < 0) return false;
      st.root = pc([0, 2, 4, 5, 7, 9, 11][i] + (e.shiftKey ? 1 : 0)); save(); paintRoots(); paintRing(); if (on) rebuild();
      return true;
    },
  };
}
