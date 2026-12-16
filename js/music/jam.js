// Jam tracks: endless backing tracks in many styles and any key, showing which scale
// to solo with and lighting up the current chord's tones (the "target notes").
import { CHORDS, SCALES, chordSymbol, noteName, prefersFlats, pc } from './theory.js';
import { voice, chordStep, bassStep, grooveStep } from './accomp.js';
import { Clock, register } from './clock.js';
import { createFretboard, createPiano } from './instruments.js';
import { audio } from '../audio.js';
import { store } from '../utils.js';
import { spellScale } from './scalefinder.js';

// chords: [semitones above the key, chord type, beats]
const STYLES = {
  blues: { name: '🎷 12-bar blues (shuffle)', minor: false, bpm: 92, groove: 'Shuffle', comp: 'swing', scales: ['blues', 'pentMinor', 'mixolydian'],
    chords: [[0, 'dom7', 4], [5, 'dom7', 4], [0, 'dom7', 8], [5, 'dom7', 8], [0, 'dom7', 8], [7, 'dom7', 4], [5, 'dom7', 4], [0, 'dom7', 4], [7, 'dom7', 4]] },
  minorBlues: { name: '🌧️ Minor blues', minor: true, bpm: 76, groove: 'Half-time', comp: 'ballad', scales: ['pentMinor', 'blues', 'dorian'],
    chords: [[0, 'm7', 16], [5, 'm7', 8], [0, 'm7', 8], [8, 'dom7', 4], [7, 'dom7', 4], [0, 'm7', 4], [7, 'dom7', 4]] },
  pop: { name: '🌈 Pop (I–V–vi–IV)', minor: false, bpm: 104, groove: 'Pop', comp: 'strum', scales: ['pentMajor', 'major'],
    chords: [[0, 'maj', 4], [7, 'maj', 4], [9, 'min', 4], [5, 'maj', 4]] },
  rock: { name: '🎸 Classic rock (I–♭VII–IV)', minor: false, bpm: 120, groove: 'Rock', comp: 'pulse', scales: ['pentMinor', 'mixolydian', 'blues'],
    chords: [[0, 'five', 4], [10, 'five', 4], [5, 'five', 4], [0, 'five', 4]] },
  jazz: { name: '🎺 Jazz ii–V–I', minor: false, bpm: 132, groove: 'Brushes', comp: 'swing', scales: ['major', 'dorian', 'mixolydian'],
    chords: [[2, 'm7', 4], [7, 'dom7', 4], [0, 'maj7', 8], [2, 'm7', 4], [7, 'dom7', 4], [0, 'maj7', 4], [9, 'dom7', 4]] },
  funk: { name: '🕺 Funk vamp', minor: false, bpm: 100, groove: 'Funk', comp: 'pulse', scales: ['dorian', 'pentMinor', 'mixolydian'],
    chords: [[0, 'dom9', 8], [0, 'dom9', 4], [5, 'dom9', 4]] },
  bossa: { name: '🌴 Bossa nova', minor: false, bpm: 128, groove: 'Bossa nova', comp: 'swing', scales: ['major', 'pentMajor'],
    chords: [[0, 'maj7', 8], [2, 'm7', 4], [7, 'dom7', 4], [4, 'm7', 4], [9, 'dom7', 4], [2, 'm7', 4], [7, 'dom7', 4]] },
  ballad: { name: '🕯️ Ballad (vi–IV–I–V)', minor: true, bpm: 70, groove: 'Half-time', comp: 'arp', scales: ['pentMinor', 'minor', 'dorian'],
    chords: [[0, 'min', 4], [8, 'maj', 4], [3, 'maj', 4], [10, 'maj', 4]] },
  metal: { name: '🤘 Epic minor (i–♭VI–♭VII)', minor: true, bpm: 140, groove: 'Four on the floor', comp: 'pulse', scales: ['minor', 'harmonic', 'pentMinor'],
    chords: [[0, 'five', 8], [8, 'five', 4], [10, 'five', 4]] },
  reggae: { name: '🇯🇲 Reggae one-drop', minor: false, bpm: 78, groove: 'Half-time', comp: 'swing', scales: ['pentMajor', 'major'],
    chords: [[0, 'maj', 4], [5, 'maj', 4], [0, 'maj', 4], [7, 'maj', 4]] },
  modal: { name: '🌌 Modal (Dorian vamp)', minor: true, bpm: 96, groove: 'Hip-hop', comp: 'ballad', scales: ['dorian', 'pentMinor'],
    chords: [[0, 'm7', 8], [5, 'dom7', 8]] },
  gospel: { name: '⛪ Gospel 6/8 feel', minor: false, bpm: 66, groove: 'Shuffle', comp: 'arp', scales: ['pentMajor', 'major', 'blues'],
    chords: [[0, 'maj', 4], [4, 'dom7', 4], [9, 'min', 4], [5, 'maj', 2], [7, 'dom7', 2]] },
};

export function initJam() {
  const $ = (id) => document.getElementById(id);
  const styleSel = $('jm-style'), keySel = $('jm-key'), bpmIn = $('jm-bpm'), bpmLabel = $('jm-bpm-label'), playBtn = $('jm-play'), scaleSel = $('jm-scale');
  const nowEl = $('jm-now'), nextEl = $('jm-next'), barsEl = $('jm-bars'), tipEl = $('jm-tip'), viewEl = $('jm-view'), drumsIn = $('jm-drums'), compIn = $('jm-comp'), bassIn = $('jm-bass');
  const st = Object.assign({ style: 'blues', key: 9, bpm: null, scale: null, view: 'guitar', drums: true, comp: true, bass: true }, store.get('jam', {}));
  const save = () => store.set('jam', st);
  for (const [k, s] of Object.entries(STYLES)) { const o = document.createElement('option'); o.value = k; o.textContent = s.name; styleSel.appendChild(o); }
  for (let p = 0; p < 12; p++) { const o = document.createElement('option'); o.value = p; o.textContent = noteName(p, prefersFlats(p)); keySel.appendChild(o); }
  styleSel.value = st.style; keySel.value = st.key; drumsIn.checked = st.drums; compIn.checked = st.comp; bassIn.checked = st.bass;
  const S = () => STYLES[st.style];
  const flats = () => prefersFlats(st.key, S().minor);

  const fb = createFretboard($('jm-fret'), { frets: 15 });
  const pn = createPiano($('jm-piano'), { lo: 48, hi: 83 });

  let timeline = [], total16 = 0, cur = -1;
  function build() {
    timeline = []; let at = 0, prev = null;
    for (const [o, t, beats] of S().chords) { prev = voice(pc(st.key + o), t, prev); timeline.push({ start: at, len: beats * 4, root: pc(st.key + o), type: t, v: prev }); at += beats * 4; }
    total16 = at;
    // chord chart, 4 beats per cell
    barsEl.innerHTML = '';
    timeline.forEach((c, i) => {
      for (let b = 0; b < c.len / 16 || b === 0; b++) {
        const d = document.createElement('div'); d.className = 'jm-bar'; d.dataset.i = i;
        if (c.len < 16) d.style.flex = String(c.len / 16);
        d.textContent = b === 0 ? chordSymbol(c.root, c.type, flats()) : '%';
        barsEl.appendChild(d);
      }
    });
  }
  function scaleOptions() {
    scaleSel.innerHTML = '';
    for (const k of S().scales) { const o = document.createElement('option'); o.value = k; o.textContent = `${noteName(st.key, flats())} ${SCALES[k].name}`; scaleSel.appendChild(o); }
    if (!S().scales.includes(st.scale)) st.scale = S().scales[0];
    scaleSel.value = st.scale;
  }
  function paintScale() {
    const scale = new Set(SCALES[st.scale].steps.map((x) => pc(st.key + x)));
    const c = timeline[cur] || timeline[0];
    const tones = c ? new Map(CHORDS[c.type].iv.map((i, k) => [pc(c.root + i), k === 0 ? 'R' : ['', '3', '5', '7', '9', '11', '13'][Math.min(6, k)] || ''])) : new Map();
    const sp = spellScale(st.key, st.scale), nm = new Map(SCALES[st.scale].steps.map((x, i) => [pc(st.key + x), sp[i]]));
    const marks = new Map();
    for (const p of scale) marks.set(p, { label: tones.has(p) ? (pc(p - c.root) === 0 ? 'R' : chordToneName(pc(p - c.root))) : nm.get(p), root: tones.has(p) });
    fb.mark(marks);
    const pm = new Map();
    for (const [m] of pn.keys) if (scale.has(pc(m))) pm.set(m, { cls: tones.has(pc(m)) ? 'root' : 'hl', label: nm.get(pc(m)) });
    pn.mark(pm);
    nowEl.textContent = c ? chordSymbol(c.root, c.type, flats()) : '–';
    const n = timeline[(cur + 1) % timeline.length];
    nextEl.textContent = n && cur >= 0 ? `next: ${chordSymbol(n.root, n.type, flats())}` : '';
    barsEl.querySelectorAll('.jm-bar').forEach((b) => b.classList.toggle('now', Number(b.dataset.i) === cur));
    tipEl.innerHTML = tip();
  }
  const chordToneName = (iv) => ({ 0: 'R', 3: '♭3', 4: '3', 7: '5', 6: '♭5', 8: '♯5', 10: '♭7', 11: '7', 2: '9', 5: '11', 9: '6' }[iv] || '');
  function tip() {
    const k = noteName(st.key, flats()), sc = SCALES[st.scale].name;
    const T = {
      blues: `Use the <b>${k} blues scale</b> over everything. For a sweeter sound, land on each chord's 3rd (the gold dots) as it arrives.`,
      minorBlues: `<b>${k} minor pentatonic</b> works throughout; on the ♭VI and V chords, aim for their chord tones to sound like you're following the changes.`,
      pop: `Start with <b>${k} major pentatonic</b>: it's hard to hit a bad note. End your phrases on gold chord tones.`,
      rock: `<b>${k} minor pentatonic</b> over major chords gives the classic rock "bite". Bend the ♭3 up a little towards the 3.`,
      jazz: `Follow the changes: target the 3rd and 7th of each chord (gold). Over the V7, try a note a half-step below a chord tone and resolve it.`,
      funk: `Short, rhythmic phrases! <b>${k} Dorian</b> or minor pentatonic. Leave space; let the groove breathe.`,
      bossa: `Keep it lyrical and soft. <b>${k} major</b> with chord tones on the downbeats.`,
      ballad: `Long notes and space. <b>${k} minor pentatonic</b> with slow bends; resolve to the root at the end of the cycle.`,
      metal: `<b>${k} natural minor</b>, or harmonic minor for an exotic edge. Try fast runs that end on the 5th.`,
      reggae: `Lay back behind the beat. <b>${k} major pentatonic</b> melodies, repeated with small changes.`,
      modal: `One scale, lots of mood: <b>${k} Dorian</b>. The 6th degree is what makes it Dorian, so lean on it.`,
      gospel: `<b>${k} major pentatonic</b> plus the ♭3 as a blue note sliding up to the 3.`,
    };
    return `${T[st.style] || ''} <span class="muted">Showing ${sc}. Gold = notes of the chord playing now.</span>`;
  }

  // ---------- playback ----------
  const sixteenth = () => 60 / (st.bpm || S().bpm) / 4;
  const swingAmt = () => (['blues', 'jazz', 'gospel'].includes(st.style) ? 0.33 : st.style === 'reggae' || st.style === 'bossa' ? 0.12 : 0);
  const at = (g) => { const s = ((g % total16) + total16) % total16; let i = timeline.findIndex((c) => s >= c.start && s < c.start + c.len); return [i, s]; };
  const clock = register(new Clock({
    interval: sixteenth,
    swing: (step) => (step % 2 === 1 ? swingAmt() * sixteenth() : 0),
    onSchedule(step, t) {
      const [i, s] = at(step); const c = timeline[i]; const pos16 = s - c.start;
      if (pos16 % 2 === 0) {
        const d8 = sixteenth() * 2;
        if (st.comp) chordStep(S().comp, c.v, pos16 / 2, c.len / 2, t, d8, 0.85);
        if (st.bass) bassStep(c.root, pos16 / 2, c.len / 2, t, d8, 0.9);
      }
      if (st.drums) {
        const toEnd = total16 - s;
        if (toEnd <= 4 && Math.floor(step / total16) % 2 === 1) grooveStep('Fill', 12 + (4 - toEnd), t, 0.8);
        else grooveStep(S().groove, s, t, 0.75);
      }
    },
    onVisual(step) { const [i] = at(step); if (i !== cur) { cur = i; paintScale(); } },
  }));
  clock.halt = () => stop();
  function start() { audio(); build(); clock.start(); playBtn.textContent = '■ Stop'; playBtn.classList.add('playing'); }
  function stop() { clock.stop(); cur = -1; paintScale(); playBtn.textContent = '▶ Play'; playBtn.classList.remove('playing'); }
  playBtn.addEventListener('click', () => (clock.running ? stop() : start()));

  const bpmShow = () => { bpmIn.value = st.bpm || S().bpm; bpmLabel.textContent = bpmIn.value; };
  styleSel.addEventListener('change', () => { st.style = styleSel.value; st.bpm = null; save(); bpmShow(); scaleOptions(); build(); cur = -1; paintScale(); if (clock.running) start(); });
  keySel.addEventListener('change', () => { st.key = Number(keySel.value); save(); scaleOptions(); build(); paintScale(); });
  scaleSel.addEventListener('change', () => { st.scale = scaleSel.value; save(); paintScale(); });
  bpmIn.addEventListener('input', () => { st.bpm = Number(bpmIn.value); bpmLabel.textContent = st.bpm; save(); });
  drumsIn.addEventListener('change', () => { st.drums = drumsIn.checked; save(); });
  compIn.addEventListener('change', () => { st.comp = compIn.checked; save(); });
  bassIn.addEventListener('change', () => { st.bass = bassIn.checked; save(); });
  const paintView = () => { [...viewEl.children].forEach((b) => b.classList.toggle('active', b.dataset.view === st.view)); $('jm-fret').hidden = st.view !== 'guitar'; $('jm-piano').parentElement.hidden = st.view !== 'piano'; };
  viewEl.addEventListener('click', (e) => { const b = e.target.closest('[data-view]'); if (!b) return; st.view = b.dataset.view; save(); paintView(); });
  bpmShow(); scaleOptions(); build(); paintView(); paintScale();
  return { stop, toggle: () => (clock.running ? stop() : start()) };
}
