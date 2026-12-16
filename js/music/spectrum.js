// Spectrum analyzer: live mic spectrum (log frequency, dB), scrolling spectrogram and an
// oscilloscope, with a peak readout that names the nearest note.
import { ftom, midiName } from './theory.js';
import { audio } from '../audio.js';
import { store, toast } from '../utils.js';

const VIEWS = ['spectrum', 'spectrogram', 'scope'];

export function initSpectrum() {
  const $ = (id) => document.getElementById(id);
  const canvas = $('sp-canvas'), startBtn = $('sp-start'), viewEl = $('sp-view'), freezeBtn = $('sp-freeze');
  const smoothIn = $('sp-smooth'), peaksIn = $('sp-peaks'), peakOut = $('sp-peak'), levelOut = $('sp-level'), listOut = $('sp-list'), toneBtn = $('sp-tone'), toneFreq = $('sp-tone-f'), toneLabel = $('sp-tone-label');
  const ctx = canvas.getContext('2d');
  const st = Object.assign({ view: 'spectrum', smooth: 0.75, peaks: true }, store.get('spectrum', {}));
  const save = () => store.set('spectrum', st);
  smoothIn.value = st.smooth; peaksIn.checked = st.peaks;

  let stream = null, analyser = null, freq = null, time = null, raf = 0, on = false, frozen = false, hold = null;
  let sgram = null; // offscreen canvas for the spectrogram
  const FMIN = 20, FMAX = 20000;

  async function start() {
    try {
      const ac = audio();
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      const src = ac.createMediaStreamSource(stream);
      analyser = ac.createAnalyser(); analyser.fftSize = 8192; analyser.minDecibels = -100; analyser.maxDecibels = -10;
      analyser.smoothingTimeConstant = st.smooth;
      src.connect(analyser);
      freq = new Float32Array(analyser.frequencyBinCount); time = new Float32Array(analyser.fftSize); hold = new Float32Array(analyser.frequencyBinCount).fill(-200);
      on = true; frozen = false; startBtn.textContent = '■ Stop'; startBtn.classList.add('playing'); freezeBtn.disabled = false;
      loop();
    } catch { toast('🎤', 'The analyzer needs microphone access.', null, 3000); }
  }
  function stop() {
    on = false; cancelAnimationFrame(raf);
    stream?.getTracks().forEach((t) => t.stop()); stream = null;
    startBtn.textContent = '🎤 Start analyzer'; startBtn.classList.remove('playing');
    stopTone();
  }
  // test tone: handy for checking speakers, room resonances or the analyzer itself
  let osc = null, og = null;
  function startTone() {
    const ac = audio(); osc = ac.createOscillator(); og = ac.createGain();
    osc.frequency.value = Number(toneFreq.value); og.gain.value = 0; og.gain.linearRampToValueAtTime(0.08, ac.currentTime + 0.05);
    osc.connect(og).connect(ac.destination); osc.start();
    toneBtn.textContent = '■ Stop tone'; toneBtn.classList.add('playing');
  }
  function stopTone() { if (!osc) return; const ac = audio(); og.gain.linearRampToValueAtTime(0, ac.currentTime + 0.05); osc.stop(ac.currentTime + 0.06); osc = null; toneBtn.textContent = '🔊 Test tone'; toneBtn.classList.remove('playing'); }
  const toneHz = () => Math.round(20 * Math.pow(1000, Number(toneFreq.value) / 1000));
  toneFreq.min = 0; toneFreq.max = 1000; toneFreq.value = 434; // ~440 Hz
  const paintTone = () => { const f = toneHz(); toneLabel.textContent = `${f} Hz`; if (osc) osc.frequency.setTargetAtTime(f, audio().currentTime, 0.02); };
  toneFreq.addEventListener('input', paintTone);
  toneBtn.addEventListener('click', () => (osc ? stopTone() : (audio(), startTone(), paintTone())));

  function size() {
    const dpr = Math.min(2, devicePixelRatio || 1);
    const W = canvas.clientWidth || 800, H = canvas.clientHeight || 320;
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); sgram = null; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { W, H, dpr };
  }
  const xOfF = (f, W) => 40 + (Math.log10(f / FMIN) / Math.log10(FMAX / FMIN)) * (W - 50);
  const yOfDb = (db, H) => 10 + ((-10 - db) / 90) * (H - 34);

  function loop() {
    if (!on) return;
    raf = requestAnimationFrame(loop);
    if (frozen) return;
    analyser.getFloatFrequencyData(freq);
    analyser.getFloatTimeDomainData(time);
    for (let i = 0; i < freq.length; i++) hold[i] = Math.max(freq[i], hold[i] - 0.4);
    readouts();
    draw();
  }
  function peakList() {
    const sr = audio().sampleRate, bin = sr / analyser.fftSize;
    const peaks = [];
    for (let i = 3; i < freq.length - 3; i++) {
      const v = freq[i];
      if (v > -75 && v > freq[i - 1] && v >= freq[i + 1] && v > freq[i - 2] && v > freq[i + 2]) {
        // parabolic interpolation
        const a = freq[i - 1], b = v, c = freq[i + 1];
        const p = 0.5 * (a - c) / (a - 2 * b + c) || 0;
        peaks.push({ f: (i + p) * bin, db: b - 0.25 * (a - c) * p });
      }
    }
    peaks.sort((x, y) => y.db - x.db);
    // drop near-duplicates
    const out = [];
    for (const p of peaks) { if (out.every((o) => Math.abs(1200 * Math.log2(p.f / o.f)) > 80)) out.push(p); if (out.length >= 5) break; }
    return out;
  }
  let lastList = 0;
  function readouts() {
    let rms = 0; for (let i = 0; i < time.length; i++) rms += time[i] * time[i];
    rms = Math.sqrt(rms / time.length);
    const db = 20 * Math.log10(rms || 1e-9);
    levelOut.textContent = `${db < -90 ? '–∞' : db.toFixed(1)} dBFS`;
    const pk = peakList();
    if (pk.length) {
      const p = pk[0]; const m = ftom(p.f); const near = Math.round(m); const c = Math.round((m - near) * 100);
      peakOut.innerHTML = `<b>${p.f < 1000 ? p.f.toFixed(1) : (p.f / 1000).toFixed(2) + 'k'} Hz</b> <span>${near >= 0 && near < 128 ? midiName(near) : ''} ${c > 0 ? '+' : ''}${c}¢</span>`;
    } else peakOut.innerHTML = '<b>–</b>';
    if (performance.now() - lastList > 300) {
      lastList = performance.now();
      listOut.innerHTML = pk.map((p) => { const m = Math.round(ftom(p.f)); return `<li><b>${p.f < 1000 ? p.f.toFixed(0) : (p.f / 1000).toFixed(2) + 'k'} Hz</b> ${m >= 0 && m < 128 ? midiName(m) : ''} <i>${p.db.toFixed(0)} dB</i></li>`; }).join('') || '<li class="muted">No strong peaks</li>';
    }
  }

  function grid(W, H) {
    ctx.font = '10px "Space Grotesk", sans-serif'; ctx.textBaseline = 'top'; ctx.textAlign = 'center';
    for (const f of [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000]) {
      const x = xOfF(f, W); ctx.fillStyle = '#ffffff14'; ctx.fillRect(x, 10, 1, H - 34);
      ctx.fillStyle = '#ffffff77'; ctx.fillText(f >= 1000 ? `${f / 1000}k` : f, x, H - 20);
    }
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    for (let db = -20; db >= -100; db -= 20) { const y = yOfDb(db, H); ctx.fillStyle = '#ffffff10'; ctx.fillRect(40, y, W - 50, 1); ctx.fillStyle = '#ffffff66'; ctx.fillText(db, 34, y); }
    ctx.textAlign = 'left';
  }
  function draw() {
    const { W, H } = size();
    if (st.view !== 'spectrogram') ctx.clearRect(0, 0, W, H);
    if (!on || !freq) {
      ctx.clearRect(0, 0, W, H); grid(W, H);
      ctx.fillStyle = '#ffffff88'; ctx.textAlign = 'center'; ctx.font = '15px "Space Grotesk", sans-serif';
      ctx.fillText('Press "Start analyzer" to see your sound', W / 2, H / 2); ctx.textAlign = 'left';
      return;
    }
    const sr = audio().sampleRate, bin = sr / analyser.fftSize;
    if (st.view === 'spectrum') {
      grid(W, H);
      const path = (arr) => {
        ctx.beginPath(); let first = true;
        for (let i = 1; i < arr.length; i++) {
          const f = i * bin; if (f < FMIN || f > FMAX) continue;
          const x = xOfF(f, W), y = Math.min(H - 24, yOfDb(arr[i], H));
          if (first) { ctx.moveTo(x, y); first = false; } else ctx.lineTo(x, y);
        }
      };
      if (st.peaks) { path(hold); ctx.strokeStyle = '#ffd36e66'; ctx.lineWidth = 1; ctx.stroke(); }
      path(freq);
      ctx.lineTo(W - 10, H - 24); ctx.lineTo(40, H - 24); ctx.closePath();
      const g = ctx.createLinearGradient(0, 10, 0, H - 24); g.addColorStop(0, '#ff7eb6cc'); g.addColorStop(0.5, '#a58cff88'); g.addColorStop(1, '#7ef2d411');
      ctx.fillStyle = g; ctx.fill();
      path(freq); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke();
      // mark the main peaks
      for (const p of peakList().slice(0, 3)) { const x = xOfF(p.f, W), y = yOfDb(p.db, H); ctx.fillStyle = '#ffd36e'; ctx.beginPath(); ctx.arc(x, y, 3.5, 0, Math.PI * 2); ctx.fill(); ctx.font = '10px "Space Grotesk"'; ctx.fillText(`${Math.round(p.f)}`, x + 6, y - 6); }
    } else if (st.view === 'spectrogram') {
      const dpr = Math.min(2, devicePixelRatio || 1);
      if (!sgram) { sgram = document.createElement('canvas'); sgram.width = canvas.width; sgram.height = canvas.height; }
      const sc = sgram.getContext('2d');
      // scroll left by 2 device pixels, then paint the newest column on the right
      sc.drawImage(sgram, -2, 0);
      const h = sgram.height, w = sgram.width;
      for (let y = 0; y < h; y++) {
        const frac = 1 - y / h;
        const f = FMIN * Math.pow(FMAX / FMIN, frac);
        const i = Math.min(freq.length - 1, Math.round(f / bin));
        const v = Math.max(0, Math.min(1, (freq[i] + 100) / 85));
        sc.fillStyle = heat(v); sc.fillRect(w - 2, y, 2, 1);
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(sgram, 0, 0); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.font = '10px "Space Grotesk", sans-serif'; ctx.fillStyle = '#ffffffaa'; ctx.textBaseline = 'middle';
      for (const f of [50, 100, 200, 500, 1000, 2000, 5000, 10000]) { const y = H * (1 - Math.log10(f / FMIN) / Math.log10(FMAX / FMIN)); ctx.fillText(f >= 1000 ? `${f / 1000}k` : f, 4, y); }
    } else {
      // oscilloscope with a rising-edge trigger so the wave stands still
      ctx.fillStyle = '#ffffff10'; ctx.fillRect(0, H / 2, W, 1);
      let start = 0;
      for (let i = 1; i < time.length / 2; i++) if (time[i - 1] < 0 && time[i] >= 0) { start = i; break; }
      const n = Math.min(time.length - start, 2048);
      let peak = 0.02; for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(time[start + i]));
      const gain = Math.min(20, 0.9 / peak);
      ctx.beginPath();
      for (let i = 0; i < n; i++) { const x = (i / n) * W, y = H / 2 - time[start + i] * gain * (H / 2 - 10); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
      ctx.strokeStyle = '#7ef2d4'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#ffffff77'; ctx.font = '11px "Space Grotesk"'; ctx.fillText(`${(n / audio().sampleRate * 1000).toFixed(0)} ms window · auto gain ×${gain.toFixed(1)}`, 10, 16);
    }
  }
  function heat(v) {
    // dark → purple → pink → gold → white
    const stops = [[11, 8, 32], [88, 50, 180], [255, 90, 160], [255, 211, 110], [255, 255, 255]];
    const x = v * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(x)), t = x - i;
    const c = stops[i].map((a, k) => Math.round(a + (stops[i + 1][k] - a) * t));
    return `rgb(${c[0]},${c[1]},${c[2]})`;
  }

  const paintView = () => [...viewEl.children].forEach((b) => b.classList.toggle('active', b.dataset.view === st.view));
  viewEl.addEventListener('click', (e) => { const b = e.target.closest('[data-view]'); if (!b) return; st.view = b.dataset.view; save(); paintView(); sgram = null; ctx.clearRect(0, 0, canvas.width, canvas.height); draw(); });
  freezeBtn.addEventListener('click', () => { frozen = !frozen; freezeBtn.textContent = frozen ? '▶ Resume' : '❄️ Freeze'; freezeBtn.classList.toggle('active', frozen); });
  smoothIn.addEventListener('input', () => { st.smooth = Number(smoothIn.value); if (analyser) analyser.smoothingTimeConstant = st.smooth; save(); });
  peaksIn.addEventListener('change', () => { st.peaks = peaksIn.checked; if (hold) hold.fill(-200); save(); });
  startBtn.addEventListener('click', () => (on ? stop() : start()));
  freezeBtn.disabled = true;
  paintView(); paintTone();
  new ResizeObserver(() => { sgram = null; if (!on || frozen) draw(); }).observe(canvas);
  draw();
  return { stop, toggle: () => (on ? stop() : start()), keys(e) { if (e.key === 'f' || e.key === 'F') { if (on) freezeBtn.click(); return true; } return false; } };
}
