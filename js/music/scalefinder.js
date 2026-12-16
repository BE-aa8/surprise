// Scale & key finder: pick the notes you're using (from a riff, a solo, a melody) and
// see every scale and key that contains them, plus chords built from them.
import { SCALES, CHORDS, noteName, prefersFlats, pc, chordSymbol, keyChords } from './theory.js';
import { createPiano } from './instruments.js';
import { piano } from './synth.js';
import { audio } from '../audio.js';
import { store } from '../utils.js';

// how common each scale is, so the everyday answers float to the top
const POPULAR = { major: 10, minor: 9, pentMinor: 8, pentMajor: 8, blues: 7, dorian: 6, mixolydian: 6, harmonic: 5, melodic: 4, lydian: 4, phrygian: 4, locrian: 2, wholeTone: 2, dimHW: 2 };
const MODE_OF = { major: 'major', minor: 'minor', pentMajor: 'major', pentMinor: 'minor', blues: 'minor', dorian: 'minor', mixolydian: 'major', harmonic: 'minor', melodic: 'minor', lydian: 'major', phrygian: 'minor', locrian: 'minor' };

// spell a scale with one letter per degree (A B C D E F G, never A A♯)
const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'], NAT = [0, 2, 4, 5, 7, 9, 11];
const OFFS = { pentMajor: [0, 1, 2, 4, 5], pentMinor: [0, 2, 3, 4, 6], blues: [0, 2, 3, 4, 4, 6] };
const ACC = { '-2': '𝄫', '-1': '♭', 0: '', 1: '♯', 2: '𝄪' };
export function spellScale(root, key) {
  const steps = SCALES[key].steps;
  const offs = steps.length === 7 ? [0, 1, 2, 3, 4, 5, 6] : OFFS[key];
  if (!offs) return steps.map((x) => noteName(root + x, prefersFlats(root)));
  const tryLetter = (li) => steps.map((x, i) => {
    const L = (li + offs[i]) % 7; let d = pc(root + x - NAT[L]); if (d > 6) d -= 12;
    return Math.abs(d) > 2 ? null : LETTERS[L] + ACC[d];
  });
  const cands = [];
  for (let li = 0; li < 7; li++) if (Math.abs(((pc(root - NAT[li]) + 6) % 12) - 6) <= 1) { const sp = tryLetter(li); if (sp.every(Boolean)) cands.push(sp); }
  const cost = (sp) => sp.reduce((a, n) => a + (n.length - 1) * (/[𝄫𝄪]/u.test(n) ? 3 : 1), 0);
  cands.sort((a, b) => cost(a) - cost(b));
  return cands[0] || steps.map((x) => noteName(root + x, prefersFlats(root)));
}

export function initScaleFinder() {
  const $ = (id) => document.getElementById(id);
  const pianoEl = $('sf-piano'), chipsEl = $('sf-notes'), resEl = $('sf-results'), chordsEl = $('sf-chords'), rootSel = $('sf-root'), detail = $('sf-detail');
  const st = Object.assign({ notes: [0, 4, 7], root: -1 }, store.get('scalefinder', {}));
  const save = () => store.set('scalefinder', st);
  let shown = null;

  const pianoUI = createPiano(pianoEl, { lo: 48, hi: 83, sound: true, onPress: (m) => toggle(pc(m)) });
  // letter buttons too (handy on phones)
  for (let p = 0; p < 12; p++) {
    const b = document.createElement('button'); b.className = 'chip'; b.dataset.pc = p; b.textContent = noteName(p, [1, 3, 6, 8, 10].includes(p) && p !== 6 ? true : false);
    b.addEventListener('click', () => { audio(); piano(60 + p, 0, 0.8, 0.7); toggle(p); });
    chipsEl.appendChild(b);
  }
  const o = document.createElement('option'); o.value = -1; o.textContent = 'any root'; rootSel.appendChild(o);
  for (let p = 0; p < 12; p++) { const x = document.createElement('option'); x.value = p; x.textContent = noteName(p, prefersFlats(p)); rootSel.appendChild(x); }
  rootSel.value = st.root;
  rootSel.addEventListener('change', () => { st.root = Number(rootSel.value); save(); render(); });

  function toggle(p) {
    st.notes = st.notes.includes(p) ? st.notes.filter((x) => x !== p) : [...st.notes, p];
    shown = null; save(); render();
  }
  $('sf-clear').addEventListener('click', () => { st.notes = []; shown = null; save(); render(); });

  function matches() {
    const out = [];
    for (let r = 0; r < 12; r++) {
      if (st.root >= 0 && r !== st.root) continue;
      for (const [k, s] of Object.entries(SCALES)) {
        if (k === 'chromatic') continue;
        const set = new Set(s.steps.map((x) => pc(r + x)));
        if (!st.notes.every((p) => set.has(p))) continue;
        // score: popular scales, fewer extra notes, and the first note you chose being the root
        const extra = set.size - st.notes.length;
        const score = (POPULAR[k] || 1) - extra * 1.2 + (st.notes[0] === r ? 3 : 0) + (st.notes.includes(r) ? 1 : -2);
        out.push({ r, k, set, extra, score });
      }
    }
    return out.sort((a, b) => b.score - a.score);
  }
  function chordsFrom() {
    // every chord whose tones are all among the chosen notes
    const out = [];
    for (let r = 0; r < 12; r++) for (const [t, c] of Object.entries(CHORDS)) {
      if (t === 'five' || c.iv.length > 4) continue;
      const tones = c.iv.map((i) => pc(r + i));
      if (tones.every((p) => st.notes.includes(p))) out.push({ r, t });
    }
    return out.sort((a, b) => CHORDS[b.t].iv.length - CHORDS[a.t].iv.length);
  }
  const fl = (r, k) => prefersFlats(r, MODE_OF[k] === 'minor');
  function render() {
    [...chipsEl.children].forEach((b) => b.classList.toggle('active', st.notes.includes(Number(b.dataset.pc))));
    const marks = new Map();
    for (const [m] of pianoUI.keys) {
      if (shown && shown.set.has(pc(m))) { const sp = spellScale(shown.r, shown.k); const i = SCALES[shown.k].steps.findIndex((x) => pc(shown.r + x) === pc(m)); marks.set(m, { cls: st.notes.includes(pc(m)) ? (pc(m) === shown.r ? 'root' : 'sel') : 'ghost hl', label: sp[i] }); }
      else if (st.notes.includes(pc(m))) marks.set(m, { cls: 'sel', label: noteName(m) });
    }
    pianoUI.mark(marks);
    if (!st.notes.length) { resEl.innerHTML = '<p class="muted">Pick some notes: click the piano or the letters above.</p>'; chordsEl.innerHTML = ''; detail.innerHTML = ''; return; }
    const ms = matches();
    resEl.innerHTML = '';
    if (!ms.length) resEl.innerHTML = '<p class="muted">No common scale contains all of those notes. Try removing one: it may be a passing note or a borrowed chord tone.</p>';
    const exact = ms.filter((m) => m.extra === 0);
    if (exact.length) resEl.insertAdjacentHTML('beforeend', `<p class="sf-exact">✨ Exact match: <b>${exact.slice(0, 3).map((m) => `${spellScale(m.r, m.k)[0]} ${SCALES[m.k].name}`).join(' · ')}</b></p>`);
    ms.slice(0, 24).forEach((m) => {
      const b = document.createElement('button'); b.className = 'sf-res' + (shown && shown.r === m.r && shown.k === m.k ? ' active' : '');
      const notes = spellScale(m.r, m.k);
      b.innerHTML = `<b>${notes[0]} ${SCALES[m.k].name}</b><span>${notes.join(' ')}</span><i>${m.extra ? `+${m.extra} note${m.extra > 1 ? 's' : ''}` : 'exact'}</i>`;
      b.addEventListener('click', () => { shown = m; render(); playScale(m); showDetail(m); });
      resEl.appendChild(b);
    });
    const cs = chordsFrom();
    chordsEl.innerHTML = cs.length ? '' : '<span class="muted small">Pick at least three notes to see chords.</span>';
    cs.slice(0, 16).forEach(({ r, t }) => {
      const b = document.createElement('button'); b.className = 'btn small';
      b.textContent = chordSymbol(r, t, prefersFlats(r));
      b.addEventListener('click', () => { audio(); CHORDS[t].iv.forEach((i, k) => piano(60 + pc(r - 0) + i - (r > 6 ? 12 : 0), audio().currentTime + k * 0.02, 1.4, 0.65)); });
      chordsEl.appendChild(b);
    });
    if (shown) showDetail(shown); else detail.innerHTML = '';
  }
  function playScale(m) {
    audio();
    const steps = [...SCALES[m.k].steps, 12];
    const base = 60 + m.r - (m.r > 6 ? 12 : 0);
    steps.forEach((s, i) => piano(base + s, audio().currentTime + i * 0.17, 0.3, 0.7));
  }
  function showDetail(m) {
    const mode = MODE_OF[m.k];
    const sp = spellScale(m.r, m.k);
    let h = `<h3>${sp[0]} ${SCALES[m.k].name}</h3>`;
    const missing = SCALES[m.k].steps.map((x, i) => [pc(m.r + x), sp[i]]).filter(([p]) => !st.notes.includes(p));
    h += `<p class="small">${missing.length ? `Notes you haven't used yet: <b>${missing.map(([, n]) => n).join(', ')}</b>.` : 'You\'ve used every note of this scale.'}</p>`;
    if (mode && SCALES[m.k].steps.length === 7) {
      const kc = keyChords(m.k === 'major' || m.k === 'minor' ? m.r : m.r, m.k === 'minor' ? 'minor' : 'major').filter((c) => c.diatonic);
      // modes: chords come from the parent key's notes
      const parent = (() => { for (let r = 0; r < 12; r++) { const s = new Set(SCALES.major.steps.map((x) => pc(r + x))); if ([...m.set].every((p) => s.has(p))) return r; } return null; })();
      const chords = parent != null ? keyChords(parent, 'major').filter((c) => c.diatonic) : kc;
      h += `<p class="small">Chords that fit: ${chords.map((c) => `<b>${chordSymbol(c.root, c.type, fl(m.r, m.k))}</b>`).join(' · ')}</p>`;
      if (parent != null && m.k !== 'major') h += `<p class="small muted">Same notes as ${noteName(parent, prefersFlats(parent))} major, but centred on ${noteName(m.r, fl(m.r, m.k))}.</p>`;
    }
    h += `<button class="btn small" id="sf-play-again">🔊 Play scale</button>`;
    detail.innerHTML = h;
    $('sf-play-again').addEventListener('click', () => playScale(m));
  }
  render();
  return { stop() {}, toggle() { if (shown) playScale(shown); } };
}
