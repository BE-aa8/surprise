// Producer's toolbox: delay/reverb times from tempo, note ↔ frequency, tempo ↔ pitch
// when resampling, and song length from bars.
import { audio, masterNode } from '../audio.js';
import { mtof, ftom, midiName, pc } from './theory.js';
import { click } from './synth.js';
import { store, toast } from '../utils.js';

const VALUES = [['1/1', 4], ['1/2', 2], ['1/4', 1], ['1/8', 0.5], ['1/16', 0.25], ['1/32', 0.125], ['1/64', 0.0625]];
const LETTERS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

export function initToolbox() {
  const $ = (id) => document.getElementById(id);
  const st = Object.assign({ bpm: 120, a4: 440, note: 'A4', from: 120, to: 128, semis: 2, lenBpm: 120, bars: 64, beats: 4, mins: 3, secs: 30 }, store.get('toolbox', {}));
  const save = () => store.set('toolbox', st);
  const fmt = (ms) => (ms >= 1000 ? `${(ms / 1000).toFixed(3)} s` : `${ms.toFixed(ms < 10 ? 2 : 1)} ms`);
  const copy = async (text) => { try { await navigator.clipboard.writeText(text); toast('📋', `Copied ${text}`, null, 1200); } catch { /* ignore */ } };

  // ---------- 1. note lengths ----------
  const bpmIn = $('tb-bpm'), table = $('tb-table'), fx = $('tb-fx');
  bpmIn.value = st.bpm;
  function renderTable() {
    const q = 60000 / st.bpm;
    table.innerHTML = '<tr><th>Note</th><th>Straight</th><th>Dotted</th><th>Triplet</th><th>Rate</th></tr>' + VALUES.map(([n, beats]) => {
      const ms = q * beats;
      const cell = (v) => `<td><button data-copy="${v.toFixed(2)}">${fmt(v)}</button></td>`;
      return `<tr><th>${n}</th>${cell(ms)}${cell(ms * 1.5)}${cell((ms * 2) / 3)}<td><button data-copy="${(1000 / ms).toFixed(3)}">${(1000 / ms).toFixed(2)} Hz</button></td></tr>`;
    }).join('');
    const bar = q * 4;
    fx.innerHTML = `
      <li><b>Reverb pre-delay:</b> ${fmt(q / 16)} (1/64) to ${fmt(q / 8)} (1/32), which keeps vocals clear</li>
      <li><b>Reverb decay:</b> ${fmt(bar / 2)} (half bar) for tight, ${fmt(bar)} (one bar) for lush</li>
      <li><b>Compressor release:</b> ${fmt(q / 2)} (1/8) to ${fmt(q)} (1/4), which breathes with the groove</li>
      <li><b>Sidechain pump:</b> duck for about ${fmt(q * 0.75)} on each beat</li>`;
  }
  table.addEventListener('click', (e) => { const b = e.target.closest('[data-copy]'); if (b) copy(b.dataset.copy); });
  bpmIn.addEventListener('input', () => { const v = Number(bpmIn.value); if (v >= 20 && v <= 400) { st.bpm = v; save(); renderTable(); } });
  // tap tempo
  let taps = [];
  $('tb-tap').addEventListener('click', () => {
    const now = performance.now();
    taps = taps.filter((t) => now - t < 2500); taps.push(now);
    click(0, 1, 'wood', 0.6);
    if (taps.length >= 2) {
      const gaps = taps.slice(1).map((t, i) => t - taps[i]);
      st.bpm = Math.round(60000 / (gaps.reduce((a, b) => a + b, 0) / gaps.length));
      bpmIn.value = st.bpm; save(); renderTable();
    }
  });

  // ---------- 2. note ↔ frequency ----------
  const noteIn = $('tb-note'), a4In = $('tb-a4'), noteOut = $('tb-note-out');
  noteIn.value = st.note; a4In.value = st.a4;
  function parseNote(s) {
    s = s.trim().replace(/hz$/i, '').trim();
    const num = Number(s);
    if (s && !Number.isNaN(num) && num > 0) return { f: num };
    const m = /^([A-Ga-g])\s*([#b♯♭]?)\s*(-?\d)$/.exec(s);
    if (!m) return null;
    const midi = 12 * (Number(m[3]) + 1) + LETTERS[m[1].toUpperCase()] + (m[2] === '#' || m[2] === '♯' ? 1 : m[2] === 'b' || m[2] === '♭' ? -1 : 0);
    return { midi };
  }
  let lastF = 440;
  function renderNote() {
    const p = parseNote(noteIn.value);
    if (!p) { noteOut.innerHTML = '<p class="muted">Type a note like <b>C#3</b> or a frequency like <b>261.6</b>.</p>'; return; }
    const a4 = st.a4;
    let f, midi, cents = 0;
    if (p.f) { f = p.f; const exact = ftom(f, a4); midi = Math.round(exact); cents = Math.round((exact - midi) * 100); } else { midi = p.midi; f = mtof(midi, a4); }
    lastF = f;
    const wavelength = 343 / f; // metres, in air at 20 °C
    noteOut.innerHTML = `
      <div class="tb-big"><b>${midiName(midi)}</b><span>${f.toFixed(f < 100 ? 3 : 2)} Hz</span></div>
      <dl class="tb-facts">
        ${p.f ? `<dt>Tuning</dt><dd>${cents === 0 ? 'exactly in tune' : `${cents > 0 ? '+' : ''}${cents} cents ${cents > 0 ? 'sharp' : 'flat'}`}</dd>` : ''}
        <dt>MIDI note</dt><dd>${midi}</dd>
        <dt>Period</dt><dd>${(1000 / f).toFixed(3)} ms</dd>
        <dt>Wavelength</dt><dd>${wavelength >= 1 ? `${wavelength.toFixed(2)} m` : `${(wavelength * 100).toFixed(1)} cm`}</dd>
        <dt>Octave up / down</dt><dd>${(f * 2).toFixed(2)} Hz · ${(f / 2).toFixed(2)} Hz</dd>
        <dt>Fifth above</dt><dd>${mtof(midi + 7, a4).toFixed(2)} Hz (${midiName(midi + 7)})</dd>
      </dl>`;
  }
  noteIn.addEventListener('input', () => { st.note = noteIn.value; save(); renderNote(); });
  a4In.addEventListener('input', () => { const v = Number(a4In.value); if (v >= 400 && v <= 480) { st.a4 = v; save(); renderNote(); } });
  $('tb-play').addEventListener('click', () => {
    const ac = audio(); if (!ac) return;
    const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = lastF; o.type = 'sine';
    const t = ac.currentTime; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.25, t + 0.03); g.gain.setTargetAtTime(0, t + 1.2, 0.1);
    o.connect(g).connect(masterNode()); o.start(t); o.stop(t + 1.8);
  });

  // ---------- 3. tempo ↔ pitch (resampling / DJ pitch) ----------
  const fromIn = $('tb-from'), toIn = $('tb-to'), semIn = $('tb-semis'), pitchOut = $('tb-pitch-out'), semOut = $('tb-semis-out');
  fromIn.value = st.from; toIn.value = st.to; semIn.value = st.semis;
  function renderPitch() {
    const r = st.to / st.from;
    if (!(r > 0) || !Number.isFinite(r)) { pitchOut.textContent = ''; return; }
    const semis = 12 * Math.log2(r);
    pitchOut.innerHTML = `Speed <b>${r >= 1 ? '+' : ''}${((r - 1) * 100).toFixed(2)}%</b> · pitch moves <b>${semis >= 0 ? '+' : ''}${semis.toFixed(2)} semitones</b>${Math.abs(semis - Math.round(semis)) < 0.05 && Math.round(semis) ? ` (that's exactly ${Math.round(semis)} semitone${Math.abs(Math.round(semis)) > 1 ? 's' : ''}, a key change)` : ''}. Use time-stretch to change tempo without changing key.`;
    const sr = Math.pow(2, st.semis / 12);
    semOut.innerHTML = `${st.semis >= 0 ? '+' : ''}${st.semis} semitones = playback rate <b>×${sr.toFixed(4)}</b> (${((sr - 1) * 100).toFixed(2)}%) · ${st.from} BPM becomes <b>${(st.from * sr).toFixed(2)} BPM</b>`;
  }
  for (const [elx, k] of [[fromIn, 'from'], [toIn, 'to'], [semIn, 'semis']]) elx.addEventListener('input', () => { st[k] = Number(elx.value); save(); renderPitch(); });

  // ---------- 4. song length ----------
  const lenBpm = $('tb-len-bpm'), barsIn = $('tb-bars'), beatsIn = $('tb-beats'), lenOut = $('tb-len-out'), minIn = $('tb-mins'), secIn = $('tb-secs'), barsOut = $('tb-bars-out');
  lenBpm.value = st.lenBpm; barsIn.value = st.bars; beatsIn.value = st.beats; minIn.value = st.mins; secIn.value = st.secs;
  function renderLen() {
    const sec = (st.bars * st.beats * 60) / st.lenBpm;
    lenOut.innerHTML = `<b>${Math.floor(sec / 60)}:${(sec % 60).toFixed(1).padStart(4, '0')}</b> (${sec.toFixed(1)} s)`;
    const total = st.mins * 60 + st.secs;
    const bars = (total * st.lenBpm) / 60 / st.beats;
    barsOut.innerHTML = `<b>${bars.toFixed(1)} bars</b> at ${st.lenBpm} BPM${Math.abs(bars - Math.round(bars / 8) * 8) < 0.6 ? '' : ` · the nearest 8-bar phrase is ${Math.round(bars / 8) * 8} bars`}`;
  }
  for (const [elx, k] of [[lenBpm, 'lenBpm'], [barsIn, 'bars'], [beatsIn, 'beats'], [minIn, 'mins'], [secIn, 'secs']]) elx.addEventListener('input', () => { const v = Number(elx.value); if (v >= 0) { st[k] = v; save(); renderLen(); } });

  // ---------- 5. frequency chart ----------
  const chart = $('tb-chart');
  $('tb-chart-wrap').addEventListener('toggle', () => {
    if (chart.childElementCount) return;
    let h = '<tr><th>Note</th>' + [0, 1, 2, 3, 4, 5, 6, 7, 8].map((o) => `<th>${o}</th>`).join('') + '</tr>';
    for (let n = 0; n < 12; n++) {
      h += `<tr><th>${midiName(n + 12).replace(/-?\d+$/, '')}</th>`;
      for (let o = 0; o <= 8; o++) { const m = 12 * (o + 1) + n; h += `<td class="${m >= 21 && m <= 108 ? '' : 'out'}${pc(m) === 9 && o === 4 ? ' a4' : ''}">${mtof(m, st.a4).toFixed(m < 48 ? 2 : 1)}</td>`; }
      h += '</tr>';
    }
    chart.innerHTML = h;
  });

  renderTable(); renderNote(); renderPitch(); renderLen();
  return { stop() {}, toggle() {} };
}
