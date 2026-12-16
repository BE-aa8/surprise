// Interactive circle of fifths: spin to any key, see its signature, chords,
// relatives and neighbours, and hear cadences.
import { keyChords, chordSymbol, noteName, pc, SCALES } from './theory.js';
import { piano, bass } from './synth.js';
import { voice } from './accomp.js';
import { audio } from '../audio.js';
import { store } from '../utils.js';

const NS = 'http://www.w3.org/2000/svg';
// position i on the circle → major key pitch class (C, G, D, …, F)
const MAJ = [...Array(12)].map((_, i) => pc(i * 7));
const MAJ_NAMES = ['C', 'G', 'D', 'A', 'E', 'B', 'F♯/G♭', 'D♭', 'A♭', 'E♭', 'B♭', 'F'];
const MIN_NAMES = ['Am', 'Em', 'Bm', 'F♯m', 'C♯m', 'G♯m', 'D♯m/E♭m', 'B♭m', 'Fm', 'Cm', 'Gm', 'Dm'];
const SHARP_SEQ = ['F♯', 'C♯', 'G♯', 'D♯', 'A♯', 'E♯', 'B♯'];
const FLAT_SEQ = ['B♭', 'E♭', 'A♭', 'D♭', 'G♭', 'C♭', 'F♭'];
const usesFlats = (i) => i >= 7 || i === 6; // F♯/G♭ shown with flats in the chord list

const CADENCES = {
  'I – IV – V – I': [0, 3, 4, 0],
  'ii – V – I': [1, 4, 0],
  'I – vi – IV – V': [0, 5, 3, 4],
  'vi – IV – I – V': [5, 3, 0, 4],
  'Circle walk: vi – ii – V – I': [5, 1, 4, 0],
};

export function initCircle() {
  const $ = (id) => document.getElementById(id);
  const svg = $('cf-svg'), info = $('cf-info'), chordsEl = $('cf-chords'), cadSel = $('cf-cadence');
  const st = Object.assign({ pos: 0, minor: false, spin: true }, store.get('circle', {}));
  const save = () => store.set('circle', st);
  let rotation = 0;

  for (const k of Object.keys(CADENCES)) { const o = document.createElement('option'); o.value = k; o.textContent = k; cadSel.appendChild(o); }

  // ---------- build the wheel ----------
  const C = 210, R1 = 200, R2 = 142, R3 = 92, R4 = 56;
  const el = (tag, a, parent) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); (parent || svg).appendChild(e); return e; };
  svg.setAttribute('viewBox', '0 0 420 420');
  const wheel = el('g', { class: 'cf-wheel' });
  const arc = (r0, r1, a0, a1) => {
    const p = (r, a) => `${C + r * Math.sin(a)},${C - r * Math.cos(a)}`;
    return `M${p(r1, a0)} A${r1},${r1} 0 0 1 ${p(r1, a1)} L${p(r0, a1)} A${r0},${r0} 0 0 0 ${p(r0, a0)} Z`;
  };
  const segs = [];
  for (let i = 0; i < 12; i++) {
    const a0 = ((i - 0.5) / 12) * Math.PI * 2, a1 = ((i + 0.5) / 12) * Math.PI * 2, am = (i / 12) * Math.PI * 2;
    const outer = el('path', { d: arc(R2, R1, a0, a1), class: 'cf-seg maj', 'data-i': i }, wheel);
    const inner = el('path', { d: arc(R3, R2, a0, a1), class: 'cf-seg min', 'data-i': i }, wheel);
    const lab = (r, text, cls) => {
      const x = C + r * Math.sin(am), y = C - r * Math.cos(am);
      const t = el('text', { x, y, class: cls }, wheel);
      t.textContent = text; t.style.transformOrigin = `${x}px ${y}px`;
      return t;
    };
    const lm = lab((R1 + R2) / 2, MAJ_NAMES[i], `cf-lab maj${MAJ_NAMES[i].length > 3 ? ' long' : ''}`);
    const ln = lab((R2 + R3) / 2, i === 6 ? 'E♭m' : MIN_NAMES[i], 'cf-lab min');
    const sig = i === 0 ? '—' : i <= 6 ? `${i}♯` : `${12 - i}♭`;
    const ls = lab((R3 + R4) / 2 + 4, i === 6 ? '6♯/6♭' : sig, 'cf-lab sig');
    outer.addEventListener('click', () => select(i, false));
    inner.addEventListener('click', () => select(i, true));
    segs.push({ outer, inner, labels: [lm, ln, ls] });
  }
  el('circle', { cx: C, cy: C, r: R4, class: 'cf-hub' });
  const hubKey = el('text', { x: C, y: C - 2, class: 'cf-hub-key' });
  const hubSub = el('text', { x: C, y: C + 18, class: 'cf-hub-sub' });

  // ---------- selection ----------
  function select(i, minor, quiet = false) {
    st.pos = i; st.minor = minor; save();
    // spin so the chosen key sits at the top
    if (st.spin) {
      let target = -i * 30;
      // shortest way round
      while (target - rotation > 180) target -= 360;
      while (target - rotation < -180) target += 360;
      rotation = target;
    } else rotation = 0;
    wheel.style.transform = `rotate(${rotation}deg)`;
    segs.forEach((s) => s.labels.forEach((t) => { t.style.transform = `rotate(${-rotation}deg)`; }));
    // highlight: the key's diatonic family is the selected slice and its two neighbours
    const fam = new Set([i, (i + 1) % 12, (i + 11) % 12]);
    segs.forEach((s, k) => {
      s.outer.classList.toggle('fam', fam.has(k)); s.inner.classList.toggle('fam', fam.has(k));
      s.outer.classList.toggle('sel', k === i && !minor); s.inner.classList.toggle('sel', k === i && minor);
      s.labels[0].classList.toggle('on', k === i && !minor); s.labels[1].classList.toggle('on', k === i && minor);
    });
    // the diminished chord lives one more step clockwise
    renderInfo(i, minor);
    if (!quiet) playTonic(i, minor);
  }

  function renderInfo(i, minor) {
    const root = minor ? pc(MAJ[i] + 9) : MAJ[i];
    const flats = usesFlats(i);
    const name = i === 6 ? (minor ? 'E♭ minor (or D♯ minor)' : 'G♭ major (or F♯ major)') : minor ? MIN_NAMES[i].replace('m', ' minor') : `${MAJ_NAMES[i]} major`;
    hubKey.textContent = i === 6 ? (minor ? 'E♭m' : 'G♭') : minor ? MIN_NAMES[i] : MAJ_NAMES[i];
    hubSub.textContent = minor ? 'minor' : 'major';
    const nSig = i <= 6 ? i : i - 12;
    const sigText = i === 6 ? `6 flats: ${FLAT_SEQ.slice(0, 6).join(' ')} (spelled with sharps, it has 6: ${SHARP_SEQ.slice(0, 6).join(' ')})` : nSig === 0 ? 'No sharps or flats' : nSig > 0 ? `${nSig} sharp${nSig > 1 ? 's' : ''}: ${SHARP_SEQ.slice(0, nSig).join(' ')}` : `${-nSig} flat${nSig < -1 ? 's' : ''}: ${FLAT_SEQ.slice(0, -nSig).join(' ')}`;
    const steps = (minor ? SCALES.minor : SCALES.major).steps;
    const scale = steps.map((s) => noteName(root + s, flats)).join(' ');
    const rel = minor ? `${MAJ_NAMES[i]} major` : `${MIN_NAMES[i]}`.replace('m', ' minor');
    const par = minor ? `${noteName(root, flats)} major` : `${noteName(root, flats)} minor`;
    const dom = minor ? MIN_NAMES[(i + 1) % 12] : MAJ_NAMES[(i + 1) % 12];
    const sub = minor ? MIN_NAMES[(i + 11) % 12] : MAJ_NAMES[(i + 11) % 12];
    info.innerHTML = `
      <h3>${name}</h3>
      <p class="cf-sig">${sigText}</p>
      <dl class="cf-facts">
        <dt>Scale</dt><dd>${scale}</dd>
        <dt>Relative ${minor ? 'major' : 'minor'}</dt><dd><button class="linkish" data-go="${i}|${minor ? 0 : 1}">${rel}</button> <small>(same notes)</small></dd>
        <dt>Parallel ${minor ? 'major' : 'minor'}</dt><dd><button class="linkish" data-par="1">${par}</button> <small>(same root)</small></dd>
        <dt>Neighbours</dt><dd><button class="linkish" data-go="${(i + 1) % 12}|${minor ? 1 : 0}">${dom}</button> <small>(dominant, one ♯ more)</small> · <button class="linkish" data-go="${(i + 11) % 12}|${minor ? 1 : 0}">${sub}</button> <small>(subdominant, one ♭ more)</small></dd>
      </dl>`;
    info.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => { const [k, m] = b.dataset.go.split('|').map(Number); select(k, !!m); }));
    info.querySelector('[data-par]').addEventListener('click', () => {
      // parallel key: same tonic, other mode
      const target = minor ? MAJ.indexOf(root) : MAJ.indexOf(pc(root + 3));
      select(target, !minor);
    });
    // chords of the key
    chordsEl.innerHTML = '';
    keyChords(root, minor ? 'minor' : 'major').slice(0, 7).forEach((c) => {
      const b = document.createElement('button'); b.className = 'pal-chip';
      b.innerHTML = `<small>${c.roman}</small><b>${chordSymbol(c.root, c.type, flats)}</b>`;
      b.addEventListener('click', () => playChord(c, 0, 1.4));
      chordsEl.appendChild(b);
    });
  }

  function playChord(c, when = 0, dur = 1.2, prev) {
    const v = voice(c.root, c.type, prev);
    const t = (when || audio().currentTime) + 0.03;
    v.forEach((m, k) => piano(m, t + k * 0.015, dur, 0.6));
    bass(36 + pc(c.root), t, dur * 0.9, 0.7);
    return v;
  }
  function playTonic(i, minor) {
    const root = minor ? pc(MAJ[i] + 9) : MAJ[i];
    playChord({ root, type: minor ? 'min' : 'maj' }, 0, 1);
  }
  $('cf-play-cad').addEventListener('click', () => {
    const ac = audio();
    const minor = st.minor, root = minor ? pc(MAJ[st.pos] + 9) : MAJ[st.pos];
    const kc = keyChords(root, minor ? 'minor' : 'major');
    let t = ac.currentTime + 0.05, prev = null;
    for (const d of CADENCES[cadSel.value]) {
      const c = minor && d === 4 ? kc[7] : kc[d]; // minor keys use the harmonic V
      prev = playChord(c, t, 0.9, prev); t += 0.75;
    }
  });
  $('cf-scale').addEventListener('click', () => {
    const ac = audio();
    const root = st.minor ? pc(MAJ[st.pos] + 9) : MAJ[st.pos];
    const steps = (st.minor ? SCALES.minor : SCALES.major).steps;
    const base = 60 + root - (root > 6 ? 12 : 0);
    [...steps, 12].forEach((s, k) => piano(base + s, ac.currentTime + 0.05 + k * 0.22, 0.4, 0.7));
  });
  $('cf-walk').addEventListener('click', () => {
    // tour the whole circle, one chord per key — the classic "circle progression"
    const ac = audio(); let t = ac.currentTime + 0.05, prev = null;
    for (let k = 0; k <= 12; k++) {
      const i = (st.pos + k) % 12;
      prev = playChord({ root: MAJ[i], type: 'maj' }, t, 0.5, prev);
      setTimeout(() => select(i, false, true), (t - ac.currentTime) * 1000);
      t += 0.5;
    }
  });
  $('cf-spin').checked = st.spin;
  $('cf-spin').addEventListener('change', () => { st.spin = $('cf-spin').checked; save(); select(st.pos, st.minor, true); });

  select(st.pos, st.minor, true);
  return { stop() {}, toggle() {} };
}
