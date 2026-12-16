// Singing trainer: a live pitch trace from the mic, with exercises that ask you to hold
// a target note in tune. Also finds your vocal range.
import { detectPitch } from './tuner.js';
import { ftom, mtof, midiName, pc, noteName } from './theory.js';
import { piano } from './synth.js';
import { audio } from '../audio.js';
import { store, toast } from '../utils.js';

const EXERCISES = {
  free: { name: '🎙️ Free singing (vocal tuner)' },
  match: { name: '🎯 Match the note' },
  scale: { name: '🪜 Major scale up & down' },
  arpeggio: { name: '🔺 Arpeggio (1-3-5-8)' },
  intervals: { name: '↕️ Random intervals' },
  fifths: { name: '🎶 Do-Sol-Do (1-5-1)' },
  range: { name: '📏 Find my range' },
};
const VOICES = { bass: [40, 64, 'Bass (E2–E4)'], baritone: [45, 69, 'Baritone (A2–A4)'], tenor: [48, 72, 'Tenor (C3–C5)'], alto: [53, 77, 'Alto (F3–F5)'], mezzo: [57, 81, 'Mezzo (A3–A5)'], soprano: [60, 84, 'Soprano (C4–C6)'] };

export function initSing() {
  const $ = (id) => document.getElementById(id);
  const canvas = $('sg2-canvas'), startBtn = $('sg2-start'), exSel = $('sg2-ex'), voiceSel = $('sg2-voice'), tolSel = $('sg2-tol');
  const target = $('sg2-target'), heard = $('sg2-heard'), cents = $('sg2-cents'), msg = $('sg2-msg'), scoreEl = $('sg2-score'), rangeEl = $('sg2-range'), playRef = $('sg2-ref'), nextBtn = $('sg2-next');
  const ctx = canvas.getContext('2d');

  const st = Object.assign({ ex: 'match', voice: 'tenor', tol: 25, range: null }, store.get('sing', {}));
  const save = () => store.set('sing', st);
  for (const [k, e] of Object.entries(EXERCISES)) { const o = document.createElement('option'); o.value = k; o.textContent = e.name; exSel.appendChild(o); }
  for (const [k, v] of Object.entries(VOICES)) { const o = document.createElement('option'); o.value = k; o.textContent = v[2]; voiceSel.appendChild(o); }
  exSel.value = st.ex; voiceSel.value = st.voice; tolSel.value = st.tol;

  let stream = null, analyser = null, buf = null, raf = 0, on = false;
  const trace = []; // {t, m (float midi) | null}
  let seq = [], idx = 0, holdStart = 0, done = 0, attempts = 0, lastHeardMidi = null, rangeLo = null, rangeHi = null, stableSince = 0;
  const HOLD = 1.0;

  const lo = () => VOICES[st.voice][0], hi = () => VOICES[st.voice][1];
  const rand = (a, b) => a + Math.floor(Math.random() * (b - a + 1));

  function buildSeq() {
    const mid = Math.round((lo() + hi()) / 2);
    const root = rand(lo() + 2, mid);
    switch (st.ex) {
      case 'match': return [rand(lo() + 3, hi() - 5)];
      case 'scale': { const up = [0, 2, 4, 5, 7, 9, 11, 12]; return [...up, ...up.slice(0, -1).reverse()].map((s) => root + s); }
      case 'arpeggio': return [0, 4, 7, 12, 7, 4, 0].map((s) => root + s);
      case 'fifths': return [0, 7, 0].map((s) => root + s);
      case 'intervals': { const a = rand(lo() + 4, hi() - 9); const iv = [2, 3, 4, 5, 7, 9, 12, -2, -3, -4, -5, -7][rand(0, 11)]; return [a, Math.max(lo(), Math.min(hi(), a + iv))]; }
      default: return [];
    }
  }
  function newRound() {
    seq = buildSeq(); idx = 0; holdStart = 0;
    if (st.ex === 'range') { rangeLo = rangeHi = null; msg.textContent = 'Slide from your lowest comfortable note to your highest. Hold each end for a moment.'; target.textContent = '–'; }
    else if (st.ex === 'free') { msg.textContent = 'Sing anything. The line shows your pitch, and the bar shows how far from the nearest note you are.'; target.textContent = '–'; }
    else { showTarget(); playTarget(); }
    draw();
  }
  function showTarget() {
    const m = seq[idx];
    target.textContent = midiName(m);
    msg.textContent = seq.length > 1 ? `Note ${idx + 1} of ${seq.length}. Hold it in tune for ${HOLD} second.` : `Sing ${midiName(m)} and hold it in tune for ${HOLD} second.`;
  }
  function playTarget(all = false) {
    audio();
    if (all && seq.length > 1) seq.forEach((m, i) => piano(m, audio().currentTime + i * 0.45, 0.6, 0.6));
    else if (seq[idx] != null) piano(seq[idx], 0, 1.4, 0.7);
  }

  async function start() {
    try {
      const ac = audio();
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false } });
      const src = ac.createMediaStreamSource(stream);
      analyser = ac.createAnalyser(); analyser.fftSize = 2048; buf = new Float32Array(analyser.fftSize);
      src.connect(analyser);
      on = true; startBtn.textContent = '■ Stop'; startBtn.classList.add('playing');
      newRound(); loop();
    } catch { toast('🎤', 'The Singing Trainer needs microphone access.', 'Allow the mic in your browser and try again.', 3500); }
  }
  function stop() {
    on = false; cancelAnimationFrame(raf);
    stream?.getTracks().forEach((t) => t.stop()); stream = null;
    startBtn.textContent = '🎤 Start singing'; startBtn.classList.remove('playing');
  }
  let smooth = null;
  function loop() {
    if (!on) return;
    raf = requestAnimationFrame(loop);
    analyser.getFloatTimeDomainData(buf);
    const { f, clarity } = detectPitch(buf, audio().sampleRate);
    const t = performance.now() / 1000;
    let m = null;
    if (f > 0 && clarity > 0.8) { const raw = ftom(f); smooth = smooth == null || Math.abs(raw - smooth) > 1 ? raw : smooth * 0.6 + raw * 0.4; m = smooth; } else smooth = null;
    trace.push({ t, m });
    while (trace.length && trace[0].t < t - 8) trace.shift();
    update(m, t);
    draw();
  }
  function update(m, t) {
    if (m == null) { heard.textContent = '…'; cents.textContent = ''; holdStart = 0; return; }
    const near = Math.round(m), c = Math.round((m - near) * 100);
    heard.textContent = midiName(near);
    cents.textContent = `${c > 0 ? '+' : ''}${c}¢`;
    cents.className = `sg2-cents ${Math.abs(c) <= st.tol ? 'ok' : c > 0 ? 'sharp' : 'flat'}`;
    if (st.ex === 'range') {
      if (near < 33 || near > 96) return;
      if (near === lastHeardMidi) { if (t - stableSince > 0.4) { rangeLo = rangeLo == null ? near : Math.min(rangeLo, near); rangeHi = rangeHi == null ? near : Math.max(rangeHi, near); renderRange(); } } else { lastHeardMidi = near; stableSince = t; }
      return;
    }
    if (st.ex === 'free' || seq[idx] == null) return;
    const err = (m - seq[idx]) * 100;
    if (Math.abs(err) <= st.tol) {
      if (!holdStart) holdStart = t;
      if (t - holdStart >= HOLD) {
        idx++; holdStart = 0;
        if (idx >= seq.length) {
          done++; attempts++; renderScore();
          msg.textContent = ['🎉 Beautiful!', '✨ Nailed it!', '🎶 Perfectly in tune!', '👏 Great pitch!'][rand(0, 3)];
          target.textContent = '✓';
          seq = []; setTimeout(() => { if (on) newRound(); }, 1300);
        } else { showTarget(); playTarget(); }
      }
    } else holdStart = 0;
  }
  function renderScore() { scoreEl.textContent = attempts ? `${done} exercise${done === 1 ? '' : 's'} completed` : ''; }
  function renderRange() {
    if (rangeLo == null) return;
    const span = rangeHi - rangeLo;
    // which classic voice type fits best?
    let best = 'tenor', bd = 1e9;
    for (const [k, [a, b]] of Object.entries(VOICES)) { const d = Math.abs(a - rangeLo) + Math.abs(b - rangeHi); if (d < bd) { bd = d; best = k; } }
    rangeEl.innerHTML = `Your range: <b>${midiName(rangeLo)} – ${midiName(rangeHi)}</b> (${Math.floor(span / 12)} oct ${span % 12} st). Closest voice type: <b>${VOICES[best][2].split(' ')[0]}</b> <button class="btn small ghost" id="sg2-use">Use it</button>`;
    st.range = [rangeLo, rangeHi]; save();
    $('sg2-use').addEventListener('click', () => { st.voice = best; voiceSel.value = best; save(); toast('🎤', `Exercises now fit a ${VOICES[best][2].split(' ')[0].toLowerCase()} voice`, null, 2000); });
  }

  // ---------- drawing ----------
  function draw() {
    const dpr = Math.min(2, devicePixelRatio || 1);
    const W = canvas.clientWidth || 800, H = canvas.clientHeight || 300;
    if (canvas.width !== W * dpr) { canvas.width = W * dpr; canvas.height = H * dpr; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const a = lo() - 2, b = hi() + 2;
    const y = (m) => H - ((m - a) / (b - a)) * H;
    // note lanes
    ctx.font = '10px "Space Grotesk", sans-serif'; ctx.textBaseline = 'middle';
    for (let m = a; m <= b; m++) {
      const black = [1, 3, 6, 8, 10].includes(pc(m));
      ctx.fillStyle = black ? '#00000030' : '#ffffff06';
      ctx.fillRect(0, y(m + 0.5), W, y(m - 0.5) - y(m + 0.5));
      if (pc(m) === 0) { ctx.fillStyle = '#ffffff22'; ctx.fillRect(0, y(m - 0.5), W, 1); }
      if (!black) { ctx.fillStyle = '#ffffff55'; ctx.fillText(midiName(m), 6, y(m)); }
    }
    // target band
    const tm = seq[idx];
    if (tm != null && st.ex !== 'free' && st.ex !== 'range') {
      const band = st.tol / 100;
      ctx.fillStyle = holdStart ? '#5ef2a044' : '#ffd36e33';
      ctx.fillRect(40, y(tm + band), W - 40, y(tm - band) - y(tm + band));
      ctx.fillStyle = holdStart ? '#5ef2a0' : '#ffd36e'; ctx.fillRect(40, y(tm) - 1, W - 40, 2);
      // hold progress
      if (holdStart) { const p = Math.min(1, (performance.now() / 1000 - holdStart) / HOLD); ctx.fillStyle = '#5ef2a0'; ctx.fillRect(40, H - 5, (W - 40) * p, 5); }
      // upcoming notes as ghost lines
      seq.slice(idx + 1, idx + 4).forEach((m, i) => { ctx.fillStyle = `rgba(255,211,110,${0.25 - i * 0.07})`; ctx.fillRect(W * 0.7 + i * 20, y(m) - 1, W * 0.3 - i * 20, 2); });
    }
    if (st.ex === 'range' && rangeLo != null) { ctx.fillStyle = '#7ef2d422'; ctx.fillRect(40, y(rangeHi + 0.5), W - 40, y(rangeLo - 0.5) - y(rangeHi + 0.5)); }
    // pitch trace
    const now = performance.now() / 1000;
    ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    let pen = false, prevM = null;
    ctx.beginPath();
    for (const p of trace) {
      const x = W - (now - p.t) / 8 * (W - 40);
      if (p.m == null || p.m < a - 1 || p.m > b + 1) { pen = false; continue; }
      // don't draw a cliff when the pitch jumps (a new note, or an octave slip)
      if (!pen || Math.abs(p.m - prevM) > 1.5) { ctx.moveTo(x, y(p.m)); pen = true; } else ctx.lineTo(x, y(p.m));
      prevM = p.m;
    }
    const grad = ctx.createLinearGradient(40, 0, W, 0); grad.addColorStop(0, '#ff7eb600'); grad.addColorStop(1, '#ff7eb6');
    ctx.strokeStyle = grad; ctx.stroke();
    const last = trace[trace.length - 1];
    if (last?.m != null) { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(W - 4, y(last.m), 5, 0, Math.PI * 2); ctx.fill(); }
    if (!on) { ctx.fillStyle = '#ffffff88'; ctx.textAlign = 'center'; ctx.font = '15px "Space Grotesk", sans-serif'; ctx.fillText('Press "Start singing" and allow the microphone', W / 2, H / 2); ctx.textAlign = 'left'; }
  }

  startBtn.addEventListener('click', () => (on ? stop() : start()));
  exSel.addEventListener('change', () => { st.ex = exSel.value; save(); newRound(); });
  voiceSel.addEventListener('change', () => { st.voice = voiceSel.value; save(); newRound(); });
  tolSel.addEventListener('change', () => { st.tol = Number(tolSel.value); save(); draw(); });
  playRef.addEventListener('click', () => playTarget(true));
  nextBtn.addEventListener('click', () => { if (seq.length) attempts++; renderScore(); newRound(); });
  if (st.range) rangeEl.innerHTML = `Last measured range: <b>${midiName(st.range[0])} – ${midiName(st.range[1])}</b>`;
  new ResizeObserver(draw).observe(canvas);
  newRound();
  return { stop, toggle: () => (on ? stop() : start()) };
}
