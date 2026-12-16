// Practice player: load any song file, slow it down without changing pitch, loop a
// section (A–B) with optional gradual speed-up, and auto-detect its tempo and key.
import { audio, masterNode } from '../audio.js';
import { noteName, prefersFlats } from './theory.js';
import { guessKey } from './chordid.js';
import { toast } from '../utils.js';

// ---------- analysis helpers ----------
function fft(re, im) { // in-place radix-2
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const ar = re[i + k], ai = im[i + k], br = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci, bi = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
        re[i + k] = ar + br; im[i + k] = ai + bi; re[i + k + len / 2] = ar - br; im[i + k + len / 2] = ai - bi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}
function mono(buf) {
  const n = buf.length, out = new Float32Array(n);
  for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < n; i++) out[i] += d[i] / buf.numberOfChannels; }
  return out;
}
/** Tempo from an onset-strength envelope (spectral-ish flux on band energies) + autocorrelation. */
export function detectBpm(x, sr) {
  const hop = 512, win = 1024, frames = Math.floor((x.length - win) / hop);
  if (frames < 100) return null;
  const env = new Float32Array(frames);
  let prevLo = 0, prevHi = 0;
  for (let f = 0; f < frames; f++) {
    let lo = 0, hi = 0, last = 0;
    for (let i = 0; i < win; i++) { const v = x[f * hop + i]; lo += v * v; const d = v - last; hi += d * d; last = v; }
    lo = Math.log1p(lo * 10); hi = Math.log1p(hi * 40);
    env[f] = Math.max(0, lo - prevLo) + Math.max(0, hi - prevHi);
    prevLo = lo; prevHi = hi;
  }
  // remove the local mean so sustained loudness doesn't count
  const m = new Float32Array(frames); let acc = 0; const W = 16;
  for (let f = 0; f < frames; f++) { acc += env[f] - (f >= W ? env[f - W] : 0); m[f] = Math.max(0, env[f] - acc / Math.min(W, f + 1)); }
  const fps = sr / hop, best = { bpm: 0, s: -1 };
  const scores = [];
  for (let bpm = 60; bpm <= 200; bpm += 0.5) {
    const lag = (60 / bpm) * fps;
    let s = 0;
    for (const mul of [1, 2, 4]) { // beats, and half/quarter-time lags reinforce
      const L = lag * mul, l0 = Math.floor(L), fr = L - l0;
      let c = 0; for (let f = 0; f + l0 + 1 < frames; f++) c += m[f] * (m[f + l0] * (1 - fr) + m[f + l0 + 1] * fr);
      s += c / mul;
    }
    // gentle preference for 80–160 BPM, where most music is felt
    s *= Math.exp(-((Math.log2(bpm / 115)) ** 2) * 1.2);
    scores.push([bpm, s]);
    if (s > best.s) { best.s = s; best.bpm = bpm; }
  }
  return Math.round(best.bpm);
}
/** Key from an averaged chromagram (FFT frames sampled across the song). */
export function detectKey(x, sr) {
  const N = 8192, chroma = new Array(12).fill(0);
  const count = Math.min(160, Math.floor(x.length / N));
  if (count < 4) return null;
  const re = new Float32Array(N), im = new Float32Array(N);
  for (let k = 0; k < count; k++) {
    const off = Math.floor(((k + 0.5) / count) * (x.length - N));
    for (let i = 0; i < N; i++) { re[i] = x[off + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N)); im[i] = 0; }
    fft(re, im);
    const frame = new Array(12).fill(0);
    for (let b = Math.ceil(60 * N / sr); b < Math.min(N / 2, 2000 * N / sr); b++) {
      const mag = Math.hypot(re[b], im[b]);
      const midi = 69 + 12 * Math.log2((b * sr / N) / 440);
      frame[((Math.round(midi) % 12) + 12) % 12] += Math.sqrt(mag);
    }
    const mx = Math.max(...frame) || 1; frame.forEach((v, i) => { chroma[i] += v / mx; });
  }
  return guessKey(chroma);
}

// ---------- demo track (so the player can be tried without a file) ----------
function demoTrack() {
  const sr = 44100, bpm = 96, beat = 60 / bpm, bars = 8, len = Math.ceil(bars * 4 * beat * sr) + sr;
  const L = new Float32Array(len);
  const chords = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]]; // Am F C G
  const add = (start, dur, fn) => { const s0 = Math.floor(start * sr), n = Math.floor(dur * sr); for (let i = 0; i < n && s0 + i < len; i++) L[s0 + i] += fn(i / sr); };
  for (let b = 0; b < bars * 4; b++) {
    const t = b * beat;
    add(t, 0.35, (s) => Math.sin(2 * Math.PI * (50 + 90 * Math.exp(-s * 25)) * s) * Math.exp(-s * 9) * 0.7); // kick
    if (b % 2 === 1) add(t, 0.2, (s) => (Math.random() * 2 - 1) * Math.exp(-s * 22) * 0.35); // snare
    for (let h = 0; h < 2; h++) add(t + h * beat / 2, 0.05, (s) => (Math.random() * 2 - 1) * Math.exp(-s * 90) * 0.12);
    if (b % 4 === 0) {
      const ch = chords[(b / 4) % 4];
      for (const m of ch) { const f = 440 * 2 ** ((m - 69) / 12); add(t, beat * 4, (s) => (Math.sin(2 * Math.PI * f * s) + 0.3 * Math.sin(4 * Math.PI * f * s)) * 0.06 * Math.min(1, s * 20) * Math.exp(-s * 0.4)); }
      const bf = 440 * 2 ** ((ch[0] - 12 - 69) / 12);
      for (let q = 0; q < 4; q++) add(t + q * beat, beat * 0.9, (s) => Math.sin(2 * Math.PI * bf * s) * 0.18 * Math.exp(-s * 3));
    }
  }
  // 16-bit WAV
  const data = new DataView(new ArrayBuffer(44 + len * 2));
  const w = (o, s) => [...s].forEach((c, i) => data.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); data.setUint32(4, 36 + len * 2, true); w(8, 'WAVEfmt '); data.setUint32(16, 16, true); data.setUint16(20, 1, true); data.setUint16(22, 1, true);
  data.setUint32(24, sr, true); data.setUint32(28, sr * 2, true); data.setUint16(32, 2, true); data.setUint16(34, 16, true); w(36, 'data'); data.setUint32(40, len * 2, true);
  for (let i = 0; i < len; i++) data.setInt16(44 + i * 2, Math.max(-1, Math.min(1, L[i] * 0.8)) * 32767, true);
  return new File([data.buffer], 'Demo groove (A minor, 96 BPM).wav', { type: 'audio/wav' });
}

export function initPlayer() {
  const $ = (id) => document.getElementById(id);
  const drop = $('pl-drop'), fileIn = $('pl-file'), nameEl = $('pl-name'), canvas = $('pl-wave'), playBtn = $('pl-play'), timeEl = $('pl-time');
  const speedIn = $('pl-speed'), speedOut = $('pl-speed-out'), keepIn = $('pl-keep'), volIn = $('pl-vol'), loopIn = $('pl-loop'), rampIn = $('pl-ramp');
  const bpmOut = $('pl-bpm'), keyOut = $('pl-key'), markers = $('pl-markers'), panel = $('pl-panel');
  const ctx = canvas.getContext('2d');
  const el = new Audio(); el.preservesPitch = true; el.mozPreservesPitch = true; el.webkitPreservesPitch = true;
  let wired = false, peaks = null, dur = 0, A = null, B = null, url = null, detectedBpm = null, marks = [], raf = 0;

  function wire() { if (wired) return; const ac = audio(); const src = ac.createMediaElementSource(el); src.connect(masterNode()); wired = true; }
  async function load(file) {
    if (!file) return;
    stop(); if (url) URL.revokeObjectURL(url);
    url = URL.createObjectURL(file); el.src = url; nameEl.textContent = file.name; panel.hidden = false;
    A = B = null; marks = []; renderMarks(); bpmOut.textContent = '…'; keyOut.textContent = '…';
    try {
      const ac = audio();
      const buf = await ac.decodeAudioData(await file.arrayBuffer());
      dur = buf.duration;
      const x = mono(buf);
      // waveform peaks
      const cols = 1200; peaks = new Float32Array(cols);
      const per = Math.floor(x.length / cols);
      for (let c = 0; c < cols; c++) { let m = 0; for (let i = c * per; i < (c + 1) * per; i += 8) m = Math.max(m, Math.abs(x[i])); peaks[c] = m; }
      draw();
      // analysis in a moment so the UI paints first
      setTimeout(() => {
        // use at most ~60 s from the middle for speed
        const sr = buf.sampleRate, maxN = sr * 60, s0 = Math.max(0, Math.floor(x.length / 2 - maxN / 2));
        const part = x.subarray(s0, Math.min(x.length, s0 + maxN));
        detectedBpm = detectBpm(part, sr);
        bpmOut.innerHTML = detectedBpm ? `<b>${detectedBpm}</b> BPM <span class="muted">(or ${Math.round(detectedBpm / 2)} / ${detectedBpm * 2})</span>` : '?';
        const k = detectKey(x, sr);
        keyOut.innerHTML = k ? `<b>${noteName(k.root, prefersFlats(k.root, k.mode === 'minor'))} ${k.mode}</b> <span class="muted">(${Math.round(k.c * 100)}% match)</span>` : '?';
        speedLabel();
      }, 30);
    } catch { toast('🎵', "Couldn't read that file", 'Try an MP3, WAV, M4A or OGG file.', 3000); }
  }
  fileIn.addEventListener('change', () => load(fileIn.files[0]));
  $('pl-demo').addEventListener('click', () => load(demoTrack()));
  ['dragenter', 'dragover'].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
  drop.addEventListener('drop', (e) => load(e.dataTransfer.files[0]));

  // ---------- transport ----------
  const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  function play() { if (!el.src) return; wire(); audio(); if (loopIn.checked && A != null && B != null && (el.currentTime < A || el.currentTime > B)) el.currentTime = A; el.play(); playBtn.textContent = '⏸ Pause'; playBtn.classList.add('playing'); tick(); }
  function stop() { el.pause(); playBtn.textContent = '▶ Play'; playBtn.classList.remove('playing'); cancelAnimationFrame(raf); }
  playBtn.addEventListener('click', () => (el.paused ? play() : stop()));
  el.addEventListener('ended', stop);
  function tick() {
    raf = requestAnimationFrame(tick);
    if (loopIn.checked && A != null && B != null && el.currentTime >= B) {
      el.currentTime = A;
      if (rampIn.checked && Number(speedIn.value) < 100) { speedIn.value = Math.min(100, Number(speedIn.value) + 5); applySpeed(); toast('⏩', `Speed up: ${speedIn.value}%`, null, 1000); }
    }
    draw();
  }
  function applySpeed() { el.playbackRate = Number(speedIn.value) / 100; el.preservesPitch = el.mozPreservesPitch = el.webkitPreservesPitch = keepIn.checked; speedLabel(); }
  function speedLabel() {
    const r = Number(speedIn.value) / 100;
    speedOut.textContent = `${speedIn.value}%${detectedBpm ? ` · ${Math.round(detectedBpm * r)} BPM` : ''}${!keepIn.checked && r !== 1 ? ` · ${(12 * Math.log2(r)).toFixed(1)} st` : ''}`;
  }
  speedIn.addEventListener('input', applySpeed); keepIn.addEventListener('change', applySpeed);
  volIn.addEventListener('input', () => { el.volume = Number(volIn.value); });
  document.querySelectorAll('#tool-player [data-speed]').forEach((b) => b.addEventListener('click', () => { speedIn.value = b.dataset.speed; applySpeed(); }));
  $('pl-back').addEventListener('click', () => { el.currentTime = Math.max(0, el.currentTime - 5); draw(); });
  $('pl-fwd').addEventListener('click', () => { el.currentTime = Math.min(dur, el.currentTime + 5); draw(); });
  $('pl-a').addEventListener('click', () => { A = el.currentTime; if (B != null && B <= A) B = null; loopIn.checked = B != null; draw(); });
  $('pl-b').addEventListener('click', () => { B = el.currentTime; if (A == null || A >= B) A = Math.max(0, B - 4); loopIn.checked = true; draw(); });
  $('pl-clear').addEventListener('click', () => { A = B = null; loopIn.checked = false; draw(); });
  $('pl-mark').addEventListener('click', () => { marks.push(el.currentTime); marks.sort((a, b) => a - b); renderMarks(); draw(); });
  function renderMarks() {
    markers.innerHTML = marks.length ? '' : '<span class="muted small">Add markers at the start of each section to jump around quickly.</span>';
    marks.forEach((t, i) => {
      const b = document.createElement('button'); b.className = 'btn small'; b.textContent = `${String.fromCharCode(65 + (i % 26))} · ${fmt(t)}`;
      b.addEventListener('click', (e) => {
        if (e.shiftKey) { marks.splice(i, 1); renderMarks(); draw(); return; }
        // clicking a marker loops from it to the next marker
        el.currentTime = t; A = t; B = marks[i + 1] ?? null; loopIn.checked = B != null; if (el.paused) play(); draw();
      });
      markers.appendChild(b);
    });
  }

  // ---------- waveform: click to seek, drag to select a loop ----------
  function draw() {
    const dpr = Math.min(2, devicePixelRatio || 1), W = canvas.clientWidth || 800, H = canvas.clientHeight || 120;
    if (canvas.width !== Math.round(W * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    if (!peaks) return;
    const x = (t) => (t / dur) * W;
    if (A != null && B != null) { ctx.fillStyle = '#ffd36e22'; ctx.fillRect(x(A), 0, x(B) - x(A), H); }
    const pos = el.currentTime || 0;
    for (let i = 0; i < W; i++) {
      const p = peaks[Math.floor((i / W) * peaks.length)] || 0, h = Math.max(1, p * H * 0.9);
      ctx.fillStyle = i < x(pos) ? '#ff7eb6' : '#ffffff40';
      ctx.fillRect(i, H / 2 - h / 2, 1, h);
    }
    for (const [t, c] of [[A, '#ffd36e'], [B, '#ffd36e']]) if (t != null) { ctx.fillStyle = c; ctx.fillRect(x(t) - 1, 0, 2, H); }
    marks.forEach((t, i) => { ctx.fillStyle = '#7ef2d4'; ctx.fillRect(x(t), 0, 1, H); ctx.font = '10px "Space Grotesk"'; ctx.fillText(String.fromCharCode(65 + (i % 26)), x(t) + 3, 11); });
    ctx.fillStyle = '#fff'; ctx.fillRect(x(pos) - 1, 0, 2, H);
    timeEl.textContent = `${fmt(pos)} / ${fmt(dur)}${A != null && B != null ? `  ·  loop ${fmt(A)}–${fmt(B)}` : ''}`;
  }
  let dragX = null;
  canvas.addEventListener('pointerdown', (e) => { if (!peaks) return; canvas.setPointerCapture(e.pointerId); dragX = e.offsetX; });
  canvas.addEventListener('pointermove', (e) => {
    if (dragX == null || Math.abs(e.offsetX - dragX) < 6) return;
    const W = canvas.clientWidth; const a = Math.min(dragX, e.offsetX) / W * dur, b = Math.max(dragX, e.offsetX) / W * dur;
    A = Math.max(0, a); B = Math.min(dur, b); loopIn.checked = true; draw();
  });
  canvas.addEventListener('pointerup', (e) => {
    if (dragX != null && Math.abs(e.offsetX - dragX) < 6) { el.currentTime = (e.offsetX / canvas.clientWidth) * dur; draw(); }
    else if (A != null && el.currentTime < A) el.currentTime = A;
    dragX = null;
  });
  new ResizeObserver(draw).observe(canvas);
  return {
    stop,
    toggle: () => (el.paused ? play() : stop()),
    keys(e) {
      if (!peaks) return false;
      if (e.key === 'ArrowLeft') { el.currentTime = Math.max(0, el.currentTime - 5); draw(); return true; }
      if (e.key === 'ArrowRight') { el.currentTime = Math.min(dur, el.currentTime + 5); draw(); return true; }
      if (e.key === '[') { $('pl-a').click(); return true; }
      if (e.key === ']') { $('pl-b').click(); return true; }
      if (e.key === 'm' || e.key === 'M') { $('pl-mark').click(); return true; }
      if (e.key === '-' || e.key === '=') { speedIn.value = Number(speedIn.value) + (e.key === '-' ? -5 : 5); applySpeed(); return true; }
      return false;
    },
  };
}
