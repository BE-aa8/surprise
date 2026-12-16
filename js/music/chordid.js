// Chord detector: listens (to the mic, or to this page's own sound) and names the
// chord being played, using a chromagram matched against chord templates. It also
// keeps a history of chords and guesses the key from everything it has heard.
import { CHORDS, noteName, prefersFlats, pc, chordSymbol, ftom } from './theory.js';
import { piano } from './synth.js';
import { voice } from './accomp.js';
import { audio, masterNode } from '../audio.js';
import { store, toast } from '../utils.js';

const TYPES = ['maj', 'min', 'dom7', 'maj7', 'm7', 'sus2', 'sus4', 'dim', 'aug', 'five', 'm7b5', 'six', 'm6'];
// Krumhansl–Kessler key profiles
const KP_MAJ = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const KP_MIN = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

function corr(a, b) {
  const ma = a.reduce((s, x) => s + x, 0) / a.length, mb = b.reduce((s, x) => s + x, 0) / b.length;
  let n = 0, da = 0, db = 0;
  for (let i = 0; i < a.length; i++) { n += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2; }
  return da && db ? n / Math.sqrt(da * db) : 0;
}
export function guessKey(chroma) {
  let best = null;
  for (let r = 0; r < 12; r++) for (const [mode, prof] of [['major', KP_MAJ], ['minor', KP_MIN]]) {
    const rot = prof.map((_, i) => prof[pc(i - r)]);
    const c = corr(chroma, rot);
    if (!best || c > best.c) best = { root: r, mode, c };
  }
  return best;
}
/** Score every chord template against a 12-bin chroma (cosine-like, penalising extra energy). */
export function matchChord(chroma) {
  const total = chroma.reduce((s, x) => s + x, 0) || 1;
  const out = [];
  for (let r = 0; r < 12; r++) for (const t of TYPES) {
    const tones = [...new Set(CHORDS[t].iv.map((i) => pc(r + i)))];
    let inE = 0, minTone = Infinity;
    for (const p of tones) { inE += chroma[p]; minTone = Math.min(minTone, chroma[p] / total); }
    // reward energy on chord tones, punish missing tones, prefer the root being strong, and
    // slightly prefer simpler chords (a triad explains things almost as well as a 7th)
    const score = inE / total - (tones.length - 3) * 0.045 + Math.min(minTone * 1.5, 0.15) + (chroma[r] / total) * 0.25;
    out.push({ root: r, type: t, score });
  }
  return out.sort((a, b) => b.score - a.score);
}

export function initChordId() {
  const $ = (id) => document.getElementById(id);
  const startBtn = $('cd-start'), srcSel = $('cd-src'), nameEl = $('cd-name'), altEl = $('cd-alt'), bassEl = $('cd-bass');
  const chromaEl = $('cd-chroma'), histEl = $('cd-hist'), keyEl = $('cd-key'), demoBtn = $('cd-demo'), clearBtn = $('cd-clear'), copyBtn = $('cd-copy'), sensIn = $('cd-sens');
  const st = Object.assign({ src: 'mic', sens: 0.5 }, store.get('chordid', {}));
  const save = () => store.set('chordid', st);
  srcSel.value = st.src; sensIn.value = st.sens;

  let on = false, stream = null, srcNode = null, analyser = null, spec = null, raf = 0;
  const ema = new Array(12).fill(0), keyAcc = new Array(12).fill(0);
  let history = [], cand = null, candSince = 0, current = null;

  // chroma bars
  chromaEl.innerHTML = Array.from({ length: 12 }, (_, i) => `<div class="cd-bin"><i></i><span>${noteName(i)}</span></div>`).join('');
  const bars = [...chromaEl.querySelectorAll('i')], labels = [...chromaEl.querySelectorAll('.cd-bin')];

  async function start() {
    const ac = audio();
    try {
      analyser = ac.createAnalyser(); analyser.fftSize = 16384; analyser.smoothingTimeConstant = 0.5;
      spec = new Float32Array(analyser.frequencyBinCount);
      if (st.src === 'mic') {
        stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
        srcNode = ac.createMediaStreamSource(stream); srcNode.connect(analyser);
      } else { srcNode = masterNode(); srcNode.connect(analyser); }
      on = true; startBtn.textContent = '■ Stop listening'; startBtn.classList.add('playing');
      loop();
    } catch { toast('🎤', 'No microphone access.', 'Switch the source to "this page" to try it with the demo chords.', 3500); }
  }
  function stop() {
    on = false; cancelAnimationFrame(raf);
    try { srcNode?.disconnect(analyser); } catch { /* already gone */ }
    stream?.getTracks().forEach((t) => t.stop()); stream = null; srcNode = null;
    startBtn.textContent = '🎤 Start listening'; startBtn.classList.remove('playing');
  }

  function loop() {
    if (!on) return;
    raf = requestAnimationFrame(loop);
    analyser.getFloatFrequencyData(spec);
    const sr = audio().sampleRate, bin = sr / analyser.fftSize;
    const chroma = new Array(12).fill(0);
    let bassBest = -Infinity, bassMidi = null, energy = 0;
    const floor = -70 - st.sens * 25; // more sensitive = lower threshold
    for (let i = Math.floor(55 / bin); i < Math.min(spec.length - 1, 2100 / bin); i++) {
      const db = spec[i];
      if (db < floor || db < spec[i - 1] || db < spec[i + 1]) continue; // local peaks only
      const f = i * bin, m = ftom(f);
      const mag = Math.pow(10, (db - floor) / 20) - 1;
      // emphasise the fundamental register a little over high harmonics
      const w = f < 1000 ? 1 : 0.6;
      chroma[pc(Math.round(m))] += mag * w; energy += mag;
      if (f < 270 && db > bassBest) { bassBest = db; bassMidi = Math.round(m); }
    }
    const max = Math.max(...chroma);
    for (let i = 0; i < 12; i++) ema[i] = ema[i] * 0.75 + (max ? chroma[i] / max : 0) * 0.25;
    bars.forEach((b, i) => { b.style.height = `${Math.round(ema[i] * 100)}%`; });
    const now = performance.now();
    if (energy < 0.5) { cand = null; nameEl.classList.add('quiet'); return; }
    nameEl.classList.remove('quiet');
    for (let i = 0; i < 12; i++) keyAcc[i] += ema[i] * 0.02;
    const res = matchChord(ema);
    const top = res[0], conf = Math.max(0, Math.min(1, (top.score - res.find((r) => r.root !== top.root || r.type !== top.type).score) * 8 + 0.35));
    const id = `${top.root}:${top.type}`;
    if (!cand || cand.id !== id) { cand = { id, top }; candSince = now; }
    if (now - candSince > 280 && (!current || current.id !== id)) {
      current = { id, ...top, bass: bassMidi != null && pc(bassMidi) !== top.root && CHORDS[top.type].iv.some((iv) => pc(top.root + iv) === pc(bassMidi)) ? pc(bassMidi) : null };
      show(current, res, conf);
      pushHistory(current);
    }
    labels.forEach((l, i) => l.classList.toggle('on', !!current && CHORDS[current.type].iv.some((iv) => pc(current.root + iv) === i)));
    if (Math.random() < 0.05) renderKey();
  }
  const flats = () => { const k = guessKey(keyAcc); return k && k.c > 0.3 ? prefersFlats(k.root, k.mode === 'minor') : false; };
  const label = (c) => chordSymbol(c.root, c.type, flats()) + (c.bass != null ? `/${noteName(c.bass, flats())}` : '');
  function show(c, res, conf) {
    nameEl.textContent = label(c);
    nameEl.style.setProperty('--conf', conf);
    nameEl.classList.remove('pop'); void nameEl.offsetWidth; nameEl.classList.add('pop');
    altEl.textContent = `or maybe: ${res.slice(1, 4).map((r) => chordSymbol(r.root, r.type, flats())).join(', ')}`;
    bassEl.textContent = `${CHORDS[c.type].name}${c.bass != null ? `, with ${noteName(c.bass, flats())} in the bass` : ''}`;
  }
  function pushHistory(c) {
    const lbl = label(c);
    if (history[history.length - 1] === lbl) return;
    history.push(lbl); if (history.length > 64) history.shift();
    renderHistory();
  }
  function renderHistory() {
    histEl.innerHTML = history.length ? history.map((h) => `<span>${h}</span>`).join('') : '<em class="muted">Chords you play will appear here.</em>';
    histEl.scrollLeft = histEl.scrollWidth;
  }
  function renderKey() {
    const k = guessKey(keyAcc);
    if (!k || keyAcc.reduce((a, b) => a + b, 0) < 2) { keyEl.textContent = 'Listening for the key…'; return; }
    keyEl.innerHTML = `Probable key: <b>${noteName(k.root, prefersFlats(k.root, k.mode === 'minor'))} ${k.mode}</b> <span class="muted">(${Math.round(Math.max(0, k.c) * 100)}% match)</span>`;
  }

  // demo: play random chords through the page so the detector can be tried without an instrument
  let demoT = 0, prevV = null;
  demoBtn.addEventListener('click', () => {
    if (demoT) { clearInterval(demoT); demoT = 0; demoBtn.textContent = '🎹 Play demo chords'; return; }
    if (st.src !== 'page') { st.src = 'page'; srcSel.value = 'page'; save(); if (on) stop(); }
    if (!on) start();
    const prog = [[0, 'maj'], [9, 'min'], [5, 'maj'], [7, 'dom7'], [2, 'm7'], [7, 'maj'], [4, 'min'], [5, 'maj7']];
    let i = 0;
    const play = () => { const [r, t] = prog[i++ % prog.length]; prevV = voice(r, t, prevV); const bassN = 36 + r; [bassN, ...prevV].forEach((m) => piano(m, 0, 1.6, 0.7)); };
    play(); demoT = setInterval(play, 2000);
    demoBtn.textContent = '■ Stop demo';
  });
  startBtn.addEventListener('click', () => (on ? stop() : start()));
  srcSel.addEventListener('change', () => { st.src = srcSel.value; save(); if (on) { stop(); start(); } });
  sensIn.addEventListener('input', () => { st.sens = Number(sensIn.value); save(); });
  clearBtn.addEventListener('click', () => { history = []; keyAcc.fill(0); current = null; renderHistory(); renderKey(); nameEl.textContent = '–'; altEl.textContent = ''; bassEl.textContent = ''; });
  copyBtn.addEventListener('click', async () => {
    if (!history.length) return;
    try { await navigator.clipboard.writeText(history.join(' | ')); toast('📋', 'Chord history copied', null, 1500); } catch { prompt('Copy:', history.join(' | ')); }
  });
  renderHistory(); renderKey();
  const stopAll = () => { stop(); if (demoT) { clearInterval(demoT); demoT = 0; demoBtn.textContent = '🎹 Play demo chords'; } };
  return { stop: stopAll, toggle: () => (on ? stop() : start()) };
}
