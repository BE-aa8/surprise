// Chord progression builder: pick a key, click chords, loop them with bass & drums.
import { keyChords, CHORDS, PRESETS, NEXT_MOVES, chordSymbol, noteName, prefersFlats, pc } from './theory.js';
import { piano, bass, drum } from './synth.js';
import { Clock, register } from './clock.js';
import { audio } from '../audio.js';
import { store, toast } from '../utils.js';

const MAX = 16;

/** Pick the inversion of a chord nearest to the previous voicing (smooth voice leading). */
function voice(root, type, prev) {
  const iv = CHORDS[type].iv.map((i) => i % 12);
  const tones = [...new Set(iv)];
  const cands = [];
  for (let base = 50; base <= 62; base++) {
    // build a close voicing starting from the chord tone at/above `base`
    const v = tones.map((t) => { let m = 48 + pc(root + t); while (m < base) m += 12; return m; }).sort((a, b) => a - b);
    if (v[v.length - 1] <= 79) cands.push(v);
  }
  if (!prev) return cands.find((v) => v[0] >= 55) || cands[0];
  const cost = (v) => v.reduce((s, m, i) => s + Math.abs(m - (prev[i] ?? prev[prev.length - 1])), 0) + Math.abs(v[0] - 60) * 0.3;
  return cands.reduce((best, v) => (cost(v) < cost(best) ? v : best));
}

export function initProgression() {
  const $ = (id) => document.getElementById(id);
  const keySel = $('pr-key'), modeSel = $('pr-mode'), sevIn = $('pr-sev'), palette = $('pr-palette'), timeline = $('pr-timeline');
  const playBtn = $('pr-play'), bpmIn = $('pr-bpm'), bpmLabel = $('pr-bpm-label'), styleSel = $('pr-style'), beatsSel = $('pr-beats');
  const bassIn = $('pr-bass'), drumsIn = $('pr-drums'), presetsEl = $('pr-presets'), summary = $('pr-summary');

  const st = Object.assign({ key: 0, mode: 'major', sev: false, items: [{ i: 0 }, { i: 4 }, { i: 5 }, { i: 3 }], bpm: 96, style: 'strum', beats: 4, bass: true, drums: true }, store.get('prog', {}));
  const save = () => store.set('prog', st);
  for (let r = 0; r < 12; r++) { const o = document.createElement('option'); o.value = r; o.textContent = noteName(r, prefersFlats(r)); keySel.appendChild(o); }
  keySel.value = st.key; modeSel.value = st.mode; sevIn.checked = st.sev; bpmIn.value = st.bpm; bpmLabel.textContent = st.bpm;
  styleSel.value = st.style; beatsSel.value = st.beats; bassIn.checked = st.bass; drumsIn.checked = st.drums;

  const list = () => keyChords(st.key, st.mode, st.sev);
  const flats = () => prefersFlats(st.key, st.mode === 'minor');
  const chordOf = (item) => { const c = list()[item.i] || list()[0]; return { ...c, type: item.type || c.type, roman: item.type === 'dom7' && !c.roman.endsWith('7') ? c.roman.replace(/maj7$/, '') + '7' : c.roman }; };

  let current = -1, voicings = [];
  function computeVoicings() {
    voicings = [];
    let prev = null;
    for (const it of st.items) { const c = chordOf(it); prev = voice(c.root, c.type, prev); voicings.push(prev); }
  }

  function renderPalette() {
    palette.innerHTML = '';
    const chords = list();
    const last = st.items.length ? chordOf(st.items[st.items.length - 1]) : null;
    const suggest = new Set(last && last.deg >= 0 ? NEXT_MOVES[st.mode][last.deg] || [] : []);
    chords.forEach((c, i) => {
      const b = document.createElement('button');
      b.className = 'pal-chip' + (c.diatonic ? '' : ' borrowed') + (suggest.has(c.deg) && c.diatonic ? ' suggest' : '');
      b.innerHTML = '<small></small><b></b>';
      b.querySelector('small').textContent = c.roman;
      b.querySelector('b').textContent = chordSymbol(c.root, c.type, c.flat || flats());
      b.title = c.diatonic ? 'Click to add' : 'Borrowed chord: from outside the key, for extra colour';
      b.addEventListener('click', () => {
        const v = voice(c.root, c.type, voicings[voicings.length - 1]);
        const t = audio().currentTime + 0.02; v.forEach((m, k) => piano(m, t + k * 0.02, 1.2, 0.7));
        if (st.items.length >= MAX) { toast('✋', `Max ${MAX} chords. Remove one first.`, null, 2000); return; }
        st.items.push({ i }); save(); renderAll();
      });
      palette.appendChild(b);
    });
  }

  let dragFrom = -1;
  function renderTimeline() {
    timeline.innerHTML = '';
    if (!st.items.length) { timeline.innerHTML = '<p class="muted">Click chords above to build a progression, or start from a famous one below.</p>'; return; }
    st.items.forEach((it, idx) => {
      const c = chordOf(it);
      const d = document.createElement('div');
      d.className = 'tl-chip' + (idx === current ? ' now' : '');
      d.draggable = true;
      d.innerHTML = '<small></small><b></b><button class="tl-x" aria-label="Remove">×</button>';
      d.querySelector('small').textContent = c.roman;
      d.querySelector('b').textContent = chordSymbol(c.root, c.type, c.flat || flats());
      d.querySelector('.tl-x').addEventListener('click', (e) => { e.stopPropagation(); st.items.splice(idx, 1); save(); renderAll(); });
      d.addEventListener('click', () => { const t = audio().currentTime + 0.02; voicings[idx].forEach((m, k) => piano(m, t + k * 0.02, 1.2, 0.7)); });
      d.addEventListener('dragstart', () => { dragFrom = idx; d.classList.add('dragging'); });
      d.addEventListener('dragend', () => d.classList.remove('dragging'));
      d.addEventListener('dragover', (e) => e.preventDefault());
      d.addEventListener('drop', (e) => {
        e.preventDefault();
        if (dragFrom < 0 || dragFrom === idx) return;
        const [moved] = st.items.splice(dragFrom, 1); st.items.splice(idx, 0, moved); dragFrom = -1; save(); renderAll();
      });
      timeline.appendChild(d);
    });
  }

  function renderSummary() {
    if (!st.items.length) { summary.textContent = ''; return; }
    const cs = st.items.map(chordOf);
    summary.textContent = `${noteName(st.key, flats())} ${st.mode}: ${cs.map((c) => chordSymbol(c.root, c.type, c.flat || flats())).join(' – ')}   (${cs.map((c) => c.roman).join('–')})`;
  }
  function renderAll() { computeVoicings(); renderPalette(); renderTimeline(); renderSummary(); }

  // presets
  PRESETS.forEach((p) => {
    const b = document.createElement('button'); b.className = 'btn small'; b.textContent = p.name; b.title = p.note;
    b.addEventListener('click', () => {
      st.mode = p.mode; modeSel.value = p.mode;
      st.sev = !!p.sevenths; sevIn.checked = st.sev;
      st.items = p.degs.map((i) => (p.sevenths === 'dom' ? { i, type: 'dom7' } : { i }));
      save(); renderAll();
      toast('🎼', `${p.name}: ${p.note}`, null, 2800);
      if (!clock.running) start();
    });
    presetsEl.appendChild(b);
  });

  keySel.addEventListener('change', () => { st.key = Number(keySel.value); save(); renderAll(); });
  modeSel.addEventListener('change', () => { st.mode = modeSel.value; st.items = st.items.filter((it) => it.i < list().length); save(); renderAll(); });
  sevIn.addEventListener('change', () => { st.sev = sevIn.checked; st.items.forEach((it) => delete it.type); save(); renderAll(); });
  bpmIn.addEventListener('input', () => { st.bpm = Number(bpmIn.value); bpmLabel.textContent = st.bpm; save(); });
  styleSel.addEventListener('change', () => { st.style = styleSel.value; save(); });
  beatsSel.addEventListener('change', () => { st.beats = Number(beatsSel.value); save(); });
  bassIn.addEventListener('change', () => { st.bass = bassIn.checked; save(); });
  drumsIn.addEventListener('change', () => { st.drums = drumsIn.checked; save(); });
  $('pr-clear').addEventListener('click', () => { st.items = []; save(); renderAll(); stop(); });
  $('pr-random').addEventListener('click', () => {
    // a random walk through common moves, starting on the tonic
    const n = 4;
    let deg = 0; const degs = [0];
    for (let k = 1; k < n; k++) { const opts = NEXT_MOVES[st.mode][deg]; deg = opts[Math.floor(Math.random() * opts.length)]; degs.push(deg); }
    st.items = degs.map((i) => ({ i })); save(); renderAll();
    if (!clock.running) start();
  });
  $('pr-copy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(summary.textContent.trim()); toast('📋', 'Copied to clipboard', null, 1600); }
    catch { toast('📋', summary.textContent.trim(), 'copy this', 5000); }
  });

  // ---------- playback ----------
  const eighth = () => 60 / st.bpm / 2;
  const clock = register(new Clock({
    interval: eighth,
    swing: (step) => (st.style === 'swing' && step % 2 ? eighth() * 0.33 : 0),
    onSchedule(step, t) {
      if (!st.items.length) return;
      const per = st.beats * 2;
      const idx = Math.floor(step / per) % st.items.length;
      const pos = step % per;
      const v = voicings[idx]; const c = chordOf(st.items[idx]);
      const dur = eighth();
      switch (st.style) {
        case 'block': if (pos === 0) v.forEach((m) => piano(m, t, dur * per * 0.95, 0.65)); break;
        case 'arp': { const seq = [...v, v[1] + 12, ...[...v].reverse().slice(1)]; piano(seq[pos % seq.length], t, dur * 2.2, 0.6); break; }
        case 'ballad': if (pos === 0 || pos === per / 2) { piano(v[0] - 12, t, dur * per / 2, 0.55); v.forEach((m, k) => piano(m, t + 0.03 + k * 0.03, dur * per / 2, 0.45)); } break;
        case 'swing': if (pos % 4 === 2 || pos === 0) v.forEach((m) => piano(m, t, dur * 0.9, 0.5)); break;
        default: { // strum: D . D U . U D U
          const pat = [1, 0, 1, 0.6, 0, 0.6, 1, 0.6];
          const vel = pat[pos % 8];
          if (vel) { const down = vel === 1; (down ? v : [...v].reverse()).forEach((m, k) => piano(m, t + k * 0.012, dur * 1.8, 0.55 * vel)); }
        }
      }
      if (st.bass) {
        const r = 36 + pc(c.root);
        if (pos === 0) bass(r, t, dur * 3, 0.9);
        else if (pos === per - 2 && per >= 6) bass(r + 7 > 47 ? r - 5 : r + 7, t, dur * 1.5, 0.6);
        else if (pos === per / 2 && per >= 6) bass(r, t, dur * 1.5, 0.7);
      }
      if (st.drums) {
        const b = step % 8;
        if (b === 0 || b === 4 || (b === 5 && Math.floor(step / 8) % 2)) drum('kick', t, 0.9);
        if (b === 2 || b === 6) drum('snare', t, 0.7);
        drum('hat', t, b % 2 ? 0.35 : 0.6);
      }
    },
    onVisual(step) {
      if (!st.items.length) return;
      const idx = Math.floor(step / (st.beats * 2)) % st.items.length;
      if (idx !== current) { current = idx; [...timeline.children].forEach((ch, i) => ch.classList.toggle('now', i === idx)); }
    },
  }));
  clock.halt = () => stop();
  function start() { if (!st.items.length) return; computeVoicings(); clock.start(); playBtn.textContent = '■ Stop'; playBtn.classList.add('playing'); }
  function stop() { clock.stop(); current = -1; playBtn.textContent = '▶ Play loop'; playBtn.classList.remove('playing'); [...timeline.children].forEach((ch) => ch.classList.remove('now')); }
  playBtn.addEventListener('click', () => (clock.running ? stop() : start()));

  renderAll();
  return { stop, toggle: () => (clock.running ? stop() : start()) };
}
