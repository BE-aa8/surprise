// Chords & Scales explorer: piano + fretboard, plus "what chord is this?".
import { CHORDS, SCALES, pc, noteName, prefersFlats, chordSymbol, identifyChord, degreeLabel, INTERVAL_LONG, keyChords } from './theory.js';
import { createPiano, createFretboard, TUNINGS } from './instruments.js';
import { piano } from './synth.js';
import { audio } from '../audio.js';
import { store } from '../utils.js';

export function initExplorer() {
  const $ = (id) => document.getElementById(id);
  const rootsEl = $('ex-roots'), typeSel = $('ex-type'), labelSel = $('ex-labels'), tuningSel = $('ex-tuning');
  const titleEl = $('ex-title'), notesEl = $('ex-notes'), formulaEl = $('ex-formula'), extraEl = $('ex-extra');
  const modeBtns = [...document.querySelectorAll('[data-exmode]')];
  const idPanel = $('ex-id'), idResult = $('ex-id-result');

  const st = Object.assign({ mode: 'chord', root: 0, chord: 'maj', scale: 'major', labels: 'notes', tuning: 'standard' }, store.get('explorer', {}));
  const save = () => store.set('explorer', st);
  let selected = new Set(); // identify mode

  const pianoApi = createPiano($('ex-piano'), {
    lo: 48, hi: 83, keyboard: true,
    onPress(m) {
      if (st.mode !== 'identify') return;
      selected.has(m) ? selected.delete(m) : selected.add(m);
      render();
    },
  });
  const fretApi = createFretboard($('ex-fret'), { tuning: st.tuning });

  for (const [k, v] of Object.entries(TUNINGS)) { const o = document.createElement('option'); o.value = k; o.textContent = v.name; tuningSel.appendChild(o); }
  tuningSel.value = st.tuning;
  tuningSel.addEventListener('change', () => { st.tuning = tuningSel.value; fretApi.setTuning(st.tuning); save(); });
  labelSel.value = st.labels;
  labelSel.addEventListener('change', () => { st.labels = labelSel.value; save(); render(); });

  for (let r = 0; r < 12; r++) {
    const b = document.createElement('button');
    b.className = 'root-btn'; b.dataset.root = r;
    b.textContent = r === 1 || r === 3 || r === 6 || r === 8 || r === 10 ? `${noteName(r)}/${noteName(r, true)}` : noteName(r);
    b.addEventListener('click', () => { st.root = r; save(); render(); play(); });
    rootsEl.appendChild(b);
  }

  function fillTypes() {
    typeSel.innerHTML = '';
    const src = st.mode === 'scale' ? SCALES : CHORDS;
    for (const [k, v] of Object.entries(src)) {
      const o = document.createElement('option'); o.value = k;
      o.textContent = st.mode === 'scale' ? v.name : `${v.name}${v.sym ? ` (${v.sym})` : ''}`;
      typeSel.appendChild(o);
    }
    typeSel.value = st.mode === 'scale' ? st.scale : st.chord;
  }
  typeSel.addEventListener('change', () => { if (st.mode === 'scale') st.scale = typeSel.value; else st.chord = typeSel.value; save(); render(); play(); });

  modeBtns.forEach((b) => b.addEventListener('click', () => {
    st.mode = b.dataset.exmode; save();
    selected = new Set();
    fillTypes(); render();
  }));

  function intervals() { return st.mode === 'scale' ? SCALES[st.scale].steps : CHORDS[st.chord].iv; }
  function chordBase() {
    const iv = CHORDS[st.chord].iv;
    const base = 60 + st.root;
    return base + Math.max(...iv) <= 83 ? base : 48 + st.root;
  }

  function play() {
    if (!audio()) return;
    const t = audio().currentTime + 0.03;
    if (st.mode === 'chord') {
      const base = chordBase();
      CHORDS[st.chord].iv.forEach((i, k) => {
        piano(base + i, t + k * 0.04, 1.8, 0.7);
        setTimeout(() => pianoApi.flash(base + i, 600), k * 40);
      });
    } else if (st.mode === 'scale') {
      const steps = SCALES[st.scale].steps;
      const seq = [...steps, 12, ...[...steps].reverse()];
      seq.forEach((s, k) => {
        piano(60 + st.root + s, t + k * 0.16, 0.5, 0.7);
        setTimeout(() => pianoApi.flash(60 + st.root + s, 150), k * 160);
      });
    } else if (selected.size) {
      [...selected].sort((a, b) => a - b).forEach((m, k) => piano(m, t + k * 0.03, 1.8, 0.7));
    }
  }
  $('ex-play').addEventListener('click', play);
  $('ex-clear').addEventListener('click', () => { selected = new Set(); render(); });

  function render() {
    modeBtns.forEach((b) => b.classList.toggle('active', b.dataset.exmode === st.mode));
    [...rootsEl.children].forEach((b) => b.classList.toggle('active', Number(b.dataset.root) === st.root));
    const isId = st.mode === 'identify';
    idPanel.hidden = !isId;
    rootsEl.hidden = isId; typeSel.hidden = isId;
    $('ex-clear').hidden = !isId;

    if (isId) return renderIdentify();

    const flats = prefersFlats(st.root, st.mode === 'scale' && ['minor', 'dorian', 'phrygian', 'locrian', 'pentMinor', 'blues', 'harmonic', 'melodic'].includes(st.scale));
    const iv = intervals();
    const ctxName = st.mode === 'chord' && st.chord === 'aug' ? 'aug' : st.scale === 'lydian' && st.mode === 'scale' ? 'lydian' : '';
    const lab = (semi) => (st.labels === 'notes' ? noteName(st.root + semi, flats) : degreeLabel(semi, ctxName));

    if (st.mode === 'chord') {
      titleEl.textContent = `${chordSymbol(st.root, st.chord, flats)} · ${noteName(st.root, flats)} ${CHORDS[st.chord].name.toLowerCase()}`;
      const base = chordBase();
      const marks = new Map();
      // ghost: every other occurrence of the chord tones; solid: the actual voicing
      for (let m = 48; m <= 83; m++) {
        const semi = iv.find((i) => pc(st.root + i) === pc(m));
        if (semi !== undefined) marks.set(m, { label: '', cls: 'ghost' });
      }
      iv.forEach((i) => marks.set(base + i, { label: lab(i), cls: i === 0 ? 'hl root' : 'hl' }));
      pianoApi.mark(marks);
    } else {
      titleEl.textContent = `${noteName(st.root, flats)} ${SCALES[st.scale].name}`;
      const marks = new Map();
      for (let m = 48; m <= 83; m++) {
        const semi = pc(m - st.root);
        if (iv.includes(semi)) marks.set(m, { label: lab(semi), cls: semi === 0 ? 'hl root' : 'hl' });
      }
      pianoApi.mark(marks);
    }
    const fm = new Map();
    iv.forEach((i) => fm.set(pc(st.root + i), { label: lab(i), root: pc(i) === 0 }));
    fretApi.mark(fm);

    notesEl.innerHTML = '';
    iv.forEach((i) => {
      const s = document.createElement('span'); s.className = 'note-chip' + (i === 0 ? ' root' : '');
      s.innerHTML = `<b>${noteName(st.root + i, flats)}</b><small>${degreeLabel(i, ctxName)}</small>`;
      s.title = INTERVAL_LONG[i % 12] || '';
      notesEl.appendChild(s);
    });
    formulaEl.textContent = st.mode === 'scale'
      ? `Steps: ${iv.map((s, k) => { const n = (iv[k + 1] ?? 12) - s; return n === 1 ? 'H' : n === 2 ? 'W' : n === 3 ? 'W+H' : `${n}`; }).join(' – ')}`
      : `Formula: ${iv.map((i) => degreeLabel(i, ctxName)).join(' – ')}`;

    extraEl.innerHTML = '';
    if (st.mode === 'scale' && (st.scale === 'major' || st.scale === 'minor')) {
      const h = document.createElement('p'); h.className = 'mini-head'; h.textContent = 'Chords in this key (click to hear):';
      extraEl.appendChild(h);
      const wrap = document.createElement('div'); wrap.className = 'chip-row';
      keyChords(st.root, st.scale, false).filter((c) => c.diatonic).forEach((c) => {
        const b = document.createElement('button'); b.className = 'chord-chip';
        b.innerHTML = `<small>${c.roman}</small><b>${chordSymbol(c.root, c.type, flats)}</b>`;
        b.addEventListener('click', () => {
          const t = audio().currentTime + 0.02;
          const base = 60 + c.root > 71 ? 48 + c.root : 60 + c.root;
          CHORDS[c.type].iv.forEach((i, k) => piano(base + i, t + k * 0.03, 1.5, 0.7));
        });
        wrap.appendChild(b);
      });
      extraEl.appendChild(wrap);
    } else if (st.mode === 'chord') {
      // which major/minor keys contain this chord?
      const pcs = iv.map((i) => pc(st.root + i));
      const keys = [];
      for (let r = 0; r < 12; r++) {
        for (const mode of ['major', 'minor']) {
          const sc = SCALES[mode].steps.map((s) => pc(r + s));
          if (pcs.every((p) => sc.includes(p))) keys.push(`${noteName(r, prefersFlats(r, mode === 'minor'))} ${mode}`);
        }
      }
      const p = document.createElement('p'); p.className = 'mini-head';
      p.textContent = keys.length ? `Found naturally in: ${keys.join(', ')}` : 'Not found in any major or natural-minor key (it\'s a spicy one).';
      extraEl.appendChild(p);
    }
  }

  function renderIdentify() {
    titleEl.textContent = 'What chord is this?';
    const marks = new Map();
    selected.forEach((m) => marks.set(m, { label: noteName(m), cls: 'sel' }));
    pianoApi.mark(marks);
    const fm = new Map();
    selected.forEach((m) => fm.set(pc(m), { label: noteName(m), root: false }));
    fretApi.mark(fm);
    notesEl.innerHTML = ''; formulaEl.textContent = ''; extraEl.innerHTML = '';
    const sorted = [...selected].sort((a, b) => a - b);
    if (sorted.length < 2) {
      idResult.innerHTML = '<p class="muted">Click 2 or more keys on the piano (or play them on your computer keyboard: A W S E D F T G Y H U J). I\'ll name the chord.</p>';
      return;
    }
    const res = identifyChord(sorted);
    if (!res.length) {
      const iv = sorted.slice(1).map((m) => INTERVAL_LONG[(m - sorted[0]) % 12] || 'Octave');
      idResult.innerHTML = '';
      const p = document.createElement('p'); p.className = 'muted';
      p.textContent = sorted.length === 2 ? `That's an interval: ${iv[0]}.` : `No common chord name for ${sorted.map((m) => noteName(m)).join(' ')}. It might be a cluster, or a voicing I don't know.`;
      idResult.appendChild(p);
      return;
    }
    idResult.innerHTML = '';
    res.slice(0, 4).forEach((r, i) => {
      const flats = prefersFlats(r.root);
      const d = document.createElement('div'); d.className = 'id-hit' + (i === 0 ? ' best' : '');
      const name = chordSymbol(r.root, r.type, flats) + (r.inversion != null ? `/${noteName(r.inversion, flats)}` : '');
      d.innerHTML = `<b></b><span></span>`;
      d.querySelector('b').textContent = name;
      d.querySelector('span').textContent = `${noteName(r.root, flats)} ${CHORDS[r.type].name.toLowerCase()}${r.inversion != null ? ` over ${noteName(r.inversion, flats)} (inversion)` : ''}`;
      idResult.appendChild(d);
    });
  }

  fillTypes();
  render();
  return { stop() {} };
}
