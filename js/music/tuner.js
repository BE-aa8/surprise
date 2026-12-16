// Chromatic tuner using the microphone and the YIN pitch-detection algorithm.
import { audio } from '../audio.js';
import { ftom, noteName, midiName, mtof } from './theory.js';
import { piano } from './synth.js';
import { store } from '../utils.js';

const INSTRUMENTS = {
  chromatic: { name: 'Chromatic (anything)', strings: [] },
  guitar: { name: 'Guitar (standard)', strings: [40, 45, 50, 55, 59, 64] },
  dropD: { name: 'Guitar (drop D)', strings: [38, 45, 50, 55, 59, 64] },
  dadgad: { name: 'Guitar (DADGAD)', strings: [38, 45, 50, 55, 57, 62] },
  bass: { name: 'Bass (4-string)', strings: [28, 33, 38, 43] },
  ukulele: { name: 'Ukulele (GCEA)', strings: [67, 60, 64, 69] },
  violin: { name: 'Violin', strings: [55, 62, 69, 76] },
  viola: { name: 'Viola', strings: [48, 55, 62, 69] },
  cello: { name: 'Cello', strings: [36, 43, 50, 57] },
  mandolin: { name: 'Mandolin', strings: [55, 62, 69, 76] },
};

/** YIN pitch detection. Returns Hz, or -1 when there's no clear pitch. */
export function detectPitch(buf, sr) {
  let rms = 0;
  for (let i = 0; i < buf.length; i++) rms += buf[i] * buf[i];
  rms = Math.sqrt(rms / buf.length);
  if (rms < 0.008) return { f: -1, rms };
  const tauMax = Math.min(Math.floor(sr / 38), Math.floor(buf.length / 2));
  const tauMin = Math.floor(sr / 1600);
  const W = buf.length - tauMax;
  const d = new Float32Array(tauMax + 1);
  for (let tau = 1; tau <= tauMax; tau++) {
    let s = 0;
    for (let j = 0; j < W; j++) { const x = buf[j] - buf[j + tau]; s += x * x; }
    d[tau] = s;
  }
  // cumulative mean normalised difference
  const cm = new Float32Array(tauMax + 1); cm[0] = 1;
  let run = 0;
  for (let tau = 1; tau <= tauMax; tau++) { run += d[tau]; cm[tau] = run ? (d[tau] * tau) / run : 1; }
  let tau = -1;
  for (let t = Math.max(2, tauMin); t < tauMax; t++) {
    if (cm[t] < 0.12) { while (t + 1 < tauMax && cm[t + 1] < cm[t]) t++; tau = t; break; }
  }
  if (tau < 0) {
    let best = 1, bt = -1;
    for (let t = Math.max(2, tauMin); t < tauMax; t++) if (cm[t] < best) { best = cm[t]; bt = t; }
    if (best > 0.3) return { f: -1, rms };
    tau = bt;
  }
  // parabolic interpolation for sub-sample accuracy
  const a = cm[tau - 1], b = cm[tau], c = cm[tau + 1] ?? b;
  const shift = (a - c) / (2 * (a - 2 * b + c)) || 0;
  return { f: sr / (tau + (Math.abs(shift) < 1 ? shift : 0)), rms, clarity: 1 - b };
}

export function initTuner() {
  const $ = (id) => document.getElementById(id);
  const startBtn = $('tun-start'), status = $('tun-status');
  const noteEl = $('tun-note'), octEl = $('tun-oct'), centsEl = $('tun-cents'), freqEl = $('tun-freq');
  const needle = $('tun-needle'), gauge = $('tun-gauge'), a4In = $('tun-a4'), instSel = $('tun-inst'), stringsEl = $('tun-strings');
  const hist = $('tun-hist'), hctx = hist.getContext('2d');

  for (const [k, v] of Object.entries(INSTRUMENTS)) {
    const o = document.createElement('option'); o.value = k; o.textContent = v.name; instSel.appendChild(o);
  }
  instSel.value = store.get('tuner-inst', 'guitar');
  a4In.value = store.get('tuner-a4', 440);

  let stream = null, analyser = null, buf = null, raf = 0, running = false;
  const recent = [];
  const history = [];
  let frame = 0;

  function buildStrings() {
    const inst = INSTRUMENTS[instSel.value];
    stringsEl.innerHTML = '';
    inst.strings.forEach((m) => {
      const b = document.createElement('button');
      b.className = 'string-btn';
      b.dataset.midi = m;
      b.innerHTML = `<b>${noteName(m)}</b><small>${Math.floor(m / 12) - 1}</small>`;
      b.title = `Play a reference ${midiName(m)} (${mtof(m, Number(a4In.value)).toFixed(1)} Hz)`;
      b.addEventListener('click', () => {
        // the reference uses the calibrated A4
        const shift = 12 * Math.log2(Number(a4In.value) / 440);
        piano(m + shift, 0, 2.2, 0.9, { space: 0.1 });
      });
      stringsEl.appendChild(b);
    });
    stringsEl.hidden = !inst.strings.length;
  }
  instSel.addEventListener('change', () => { store.set('tuner-inst', instSel.value); buildStrings(); });
  a4In.addEventListener('change', () => {
    a4In.value = Math.max(415, Math.min(466, Number(a4In.value) || 440));
    store.set('tuner-a4', Number(a4In.value)); buildStrings();
  });
  buildStrings();

  async function start() {
    if (!navigator.mediaDevices?.getUserMedia) {
      status.textContent = 'This browser can\'t use the microphone here. Try a recent Chrome, Firefox or Safari.';
      return;
    }
    status.textContent = 'Asking for microphone access…';
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    } catch (err) {
      status.textContent = err.name === 'NotAllowedError'
        ? 'Microphone access was blocked. Allow it in your browser\'s address bar, then press Start again.'
        : `Couldn't open the microphone (${err.name}).`;
      return;
    }
    const ac = audio();
    const src = ac.createMediaStreamSource(stream);
    analyser = ac.createAnalyser(); analyser.fftSize = 4096;
    buf = new Float32Array(analyser.fftSize);
    src.connect(analyser); // not connected to speakers: no feedback
    running = true;
    startBtn.textContent = '■ Stop listening'; startBtn.classList.add('playing');
    status.textContent = 'Listening… play a single note.';
    loop();
  }
  function stop() {
    running = false; cancelAnimationFrame(raf);
    stream?.getTracks().forEach((t) => t.stop()); stream = null;
    startBtn.textContent = '🎤 Start tuner'; startBtn.classList.remove('playing');
    status.textContent = 'Tuner is off.';
    gauge.classList.remove('in-tune');
  }
  startBtn.addEventListener('click', () => (running ? stop() : start()));

  function loop() {
    if (!running) return;
    raf = requestAnimationFrame(loop);
    if (frame++ % 2) return; // pitch detection every other frame is plenty
    analyser.getFloatTimeDomainData(buf);
    const { f } = detectPitch(buf, audio().sampleRate);
    const a4 = Number(a4In.value);
    if (f > 0 && f < 2000) {
      recent.push(f); if (recent.length > 5) recent.shift();
      const med = [...recent].sort((x, y) => x - y)[Math.floor(recent.length / 2)];
      const m = ftom(med, a4);
      const nearest = Math.round(m);
      const cents = Math.round((m - nearest) * 100);
      noteEl.textContent = noteName(nearest);
      octEl.textContent = Math.floor(nearest / 12) - 1;
      centsEl.textContent = `${cents > 0 ? '+' : ''}${cents}¢`;
      freqEl.textContent = `${med.toFixed(1)} Hz`;
      needle.style.transform = `rotate(${Math.max(-50, Math.min(50, cents)) * 0.9}deg)`;
      const good = Math.abs(cents) <= 5;
      gauge.classList.toggle('in-tune', good);
      gauge.classList.toggle('flat', cents < -5);
      gauge.classList.toggle('sharp', cents > 5);
      status.textContent = good ? 'In tune ✓' : cents < 0 ? 'Flat: tune up ↑' : 'Sharp: tune down ↓';
      // highlight the nearest instrument string
      let best = null, bd = 99;
      for (const b of stringsEl.children) { const dd = Math.abs(Number(b.dataset.midi) - m); if (dd < bd) { bd = dd; best = b; } }
      for (const b of stringsEl.children) { b.classList.toggle('near', b === best && bd < 1.5); b.classList.toggle('tuned', b === best && bd < 0.06); }
      history.push(cents);
    } else {
      history.push(null);
      if (recent.length) recent.shift();
    }
    if (history.length > 120) history.shift();
    drawHistory();
  }

  function drawHistory() {
    const w = hist.clientWidth, h = hist.clientHeight, dpr = Math.min(2, devicePixelRatio || 1);
    if (hist.width !== Math.round(w * dpr)) { hist.width = Math.round(w * dpr); hist.height = Math.round(h * dpr); }
    hctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    hctx.clearRect(0, 0, w, h);
    hctx.fillStyle = 'rgba(126,242,212,0.12)'; hctx.fillRect(0, h / 2 - (5 / 50) * (h / 2), w, (10 / 50) * (h / 2));
    hctx.strokeStyle = 'rgba(255,255,255,0.15)'; hctx.beginPath(); hctx.moveTo(0, h / 2); hctx.lineTo(w, h / 2); hctx.stroke();
    hctx.strokeStyle = '#ffd36e'; hctx.lineWidth = 2; hctx.beginPath();
    let pen = false;
    history.forEach((c, i) => {
      const x = (i / 119) * w;
      if (c == null) { pen = false; return; }
      const y = h / 2 - (Math.max(-50, Math.min(50, c)) / 50) * (h / 2 - 2);
      pen ? hctx.lineTo(x, y) : hctx.moveTo(x, y); pen = true;
    });
    hctx.stroke();
  }
  drawHistory();

  return { stop: () => { if (running) stop(); }, toggle: () => startBtn.click() };
}
