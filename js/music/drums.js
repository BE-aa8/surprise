// Drum machine: 16-step sequencer with accents, swing, presets and 4 saved slots.
import { drum } from './synth.js';
import { Clock, register } from './clock.js';
import { store, toast } from '../utils.js';
import { midiFile, downloadMidi, GM_DRUMS } from './midi.js';

const TRACKS = [
  { id: 'kick', name: 'Kick', icon: '🥁' },
  { id: 'snare', name: 'Snare', icon: '🪘' },
  { id: 'clap', name: 'Clap', icon: '👏' },
  { id: 'hat', name: 'Hi-hat', icon: '🎩' },
  { id: 'openhat', name: 'Open hat', icon: '🔔' },
  { id: 'tomLo', name: 'Low tom', icon: '🛢️' },
  { id: 'tomHi', name: 'High tom', icon: '🥫' },
  { id: 'rim', name: 'Rim', icon: '🪵' },
  { id: 'cowbell', name: 'Cowbell', icon: '🐄' },
];
const STEPS = 16;

// '.' off, 'x' on, 'X' accent — one string per track (missing = silent)
const PRESETS = {
  'Rock': { bpm: 110, swing: 0, p: { kick: 'X.....x.X.x.....', snare: '....X.......X...', hat: 'x.x.x.x.x.x.x.x.', openhat: '..............x.' } },
  'Hip-hop': { bpm: 88, swing: 35, p: { kick: 'X......x..X.....', snare: '....X.......X...', hat: 'x.xxx.x.x.xxx.x.', rim: '.......x........' } },
  'House': { bpm: 124, swing: 0, p: { kick: 'X...X...X...X...', clap: '....X.......X...', hat: '..x...x...x...x.', openhat: '..X...X...X...X.' } },
  'Funk': { bpm: 100, swing: 15, p: { kick: 'X..x..x...X..x..', snare: '....X..x.x..X...', hat: 'xxXxxxXxxxXxxxXx', openhat: '...............x' } },
  'Reggaeton': { bpm: 94, swing: 0, p: { kick: 'X...X...X...X...', snare: '...x..x....x..x.', hat: 'x.x.x.x.x.x.x.x.' } },
  'Bossa nova': { bpm: 120, swing: 0, p: { kick: 'X..xX..xX..xX..x', rim: 'x..x..x...x..x..', hat: 'xxxxxxxxxxxxxxxx' } },
  'Disco': { bpm: 118, swing: 0, p: { kick: 'X...X...X...X...', snare: '....X.......X...', openhat: '..X...X...X...X.', hat: 'x...x...x...x...', cowbell: 'x..x..x...x..x..' } },
  'Trap': { bpm: 140, swing: 0, p: { kick: 'X......x.x....x.', clap: '........X.......', hat: 'xxxxxxxxxXxXxxxx', openhat: '..............x.' } },
};

const empty = () => Object.fromEntries(TRACKS.map((t) => [t.id, Array(STEPS).fill(0)]));
const parse = (p) => { const g = empty(); for (const [k, s] of Object.entries(p)) [...s].forEach((c, i) => { g[k][i] = c === 'X' ? 2 : c === 'x' ? 1 : 0; }); return g; };

export function initDrums() {
  const $ = (id) => document.getElementById(id);
  const gridEl = $('dm-grid'), playBtn = $('dm-play'), bpmIn = $('dm-bpm'), bpmLabel = $('dm-bpm-label');
  const swingIn = $('dm-swing'), swingLabel = $('dm-swing-label'), presetSel = $('dm-preset'), slotsEl = $('dm-slots');

  const saved = store.get('drums', null);
  let slot = saved?.slot ?? 0;
  const slots = saved?.slots || [parse(PRESETS['Rock'].p), empty(), empty(), empty()];
  let grid = slots[slot];
  let bpm = saved?.bpm ?? 110, swing = saved?.swing ?? 0;
  const muted = new Set(saved?.muted || []);
  const save = () => store.set('drums', { slot, slots, bpm, swing, muted: [...muted] });
  bpmIn.value = bpm; bpmLabel.textContent = bpm; swingIn.value = swing; swingLabel.textContent = `${swing}%`;

  for (const name of Object.keys(PRESETS)) { const o = document.createElement('option'); o.value = name; o.textContent = name; presetSel.appendChild(o); }

  const cells = {};
  const heads = [];
  function build() {
    gridEl.innerHTML = '';
    // step numbers
    const nums = document.createElement('div'); nums.className = 'dm-row dm-nums';
    nums.appendChild(document.createElement('span'));
    for (let s = 0; s < STEPS; s++) { const n = document.createElement('span'); n.textContent = s % 4 === 0 ? s / 4 + 1 : '·'; nums.appendChild(n); heads.push(n); }
    gridEl.appendChild(nums);
    for (const t of TRACKS) {
      const row = document.createElement('div'); row.className = 'dm-row';
      const lab = document.createElement('button'); lab.className = 'dm-label' + (muted.has(t.id) ? ' muted' : '');
      lab.innerHTML = `<i>${t.icon}</i><span>${t.name}</span>`;
      lab.title = 'Click to hear · Shift-click (or long-press) to mute';
      let pressT = 0;
      lab.addEventListener('pointerdown', () => { pressT = performance.now(); });
      lab.addEventListener('click', (e) => {
        if (e.shiftKey || performance.now() - pressT > 450) {
          muted.has(t.id) ? muted.delete(t.id) : muted.add(t.id);
          lab.classList.toggle('muted', muted.has(t.id)); save();
        } else drum(t.id, 0, 1);
      });
      row.appendChild(lab);
      cells[t.id] = [];
      for (let s = 0; s < STEPS; s++) {
        const c = document.createElement('button');
        c.className = 'dm-cell' + (Math.floor(s / 4) % 2 ? ' alt' : '');
        c.setAttribute('aria-label', `${t.name} step ${s + 1}`);
        c.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          // click cycles off → on → accent → off; right-click / shift clears
          const v = e.shiftKey || e.button === 2 ? 0 : (grid[t.id][s] + 1) % 3;
          grid[t.id][s] = v; paint(t.id, s); save();
          if (v) drum(t.id, 0, v === 2 ? 1 : 0.6);
          paintMode = v;
        });
        c.addEventListener('pointerenter', (e) => {
          if (!(e.buttons & 1) || paintMode === null) return;
          grid[t.id][s] = paintMode; paint(t.id, s); save();
        });
        c.addEventListener('contextmenu', (e) => e.preventDefault());
        row.appendChild(c); cells[t.id].push(c);
      }
      gridEl.appendChild(row);
    }
    paintAll();
  }
  let paintMode = null;
  window.addEventListener('pointerup', () => { paintMode = null; });
  const paint = (id, s) => { const v = grid[id][s]; const c = cells[id][s]; c.classList.toggle('on', v === 1); c.classList.toggle('acc', v === 2); };
  const paintAll = () => { for (const t of TRACKS) for (let s = 0; s < STEPS; s++) paint(t.id, s); };

  function renderSlots() {
    slotsEl.innerHTML = '';
    ['A', 'B', 'C', 'D'].forEach((L, i) => {
      const b = document.createElement('button'); b.className = 'btn small dm-slot' + (i === slot ? ' active' : ''); b.textContent = L;
      b.title = `Pattern slot ${L} (saved automatically)`;
      b.addEventListener('click', () => { slot = i; grid = slots[i]; paintAll(); renderSlots(); save(); });
      slotsEl.appendChild(b);
    });
  }

  const sixteenth = () => 60 / bpm / 4;
  let lastHead = -1;
  const clock = register(new Clock({
    interval: sixteenth,
    swing: (step) => (step % 2 ? sixteenth() * (swing / 100) * 0.66 : 0),
    onSchedule(step, t) {
      const s = step % STEPS;
      for (const tr of TRACKS) {
        const v = grid[tr.id][s];
        if (v && !muted.has(tr.id)) drum(tr.id, t, v === 2 ? 1 : 0.62);
      }
    },
    onVisual(step) {
      const s = step % STEPS;
      if (lastHead >= 0) { heads[lastHead].classList.remove('now'); for (const t of TRACKS) cells[t.id][lastHead].classList.remove('now'); }
      heads[s].classList.add('now'); for (const t of TRACKS) cells[t.id][s].classList.add('now');
      lastHead = s;
    },
  }));
  clock.halt = () => stop();
  function start() { clock.start(); playBtn.textContent = '■ Stop'; playBtn.classList.add('playing'); }
  function stop() {
    clock.stop(); playBtn.textContent = '▶ Play'; playBtn.classList.remove('playing');
    if (lastHead >= 0) { heads[lastHead].classList.remove('now'); for (const t of TRACKS) cells[t.id][lastHead].classList.remove('now'); lastHead = -1; }
  }
  playBtn.addEventListener('click', () => (clock.running ? stop() : start()));

  bpmIn.addEventListener('input', () => { bpm = Number(bpmIn.value); bpmLabel.textContent = bpm; save(); });
  swingIn.addEventListener('input', () => { swing = Number(swingIn.value); swingLabel.textContent = `${swing}%`; save(); });
  presetSel.addEventListener('change', () => {
    const name = presetSel.value; const p = PRESETS[name]; if (!p) return;
    slots[slot] = parse(p.p); grid = slots[slot];
    bpm = p.bpm; swing = p.swing; bpmIn.value = bpm; bpmLabel.textContent = bpm; swingIn.value = swing; swingLabel.textContent = `${swing}%`;
    paintAll(); save(); presetSel.value = '';
    toast('🥁', `Loaded "${name}" into slot ${'ABCD'[slot]}`, null, 1800);
    if (!clock.running) start();
  });
  $('dm-midi').addEventListener('click', () => {
    // four bars of the current slot, with swing baked in (as a small delay on off-beat 16ths)
    const notes = [];
    for (let bar = 0; bar < 4; bar++) for (const t of TRACKS) grid[t.id].forEach((v, s) => {
      if (!v || muted.has(t.id)) return;
      const sw = s % 2 ? (swing / 100) * 0.25 * 0.5 : 0;
      notes.push({ t: bar * 4 + s / 4 + sw, d: 0.2, m: GM_DRUMS[t.id], v: v === 2 ? 1 : 0.65 });
    });
    if (!notes.length) { toast('🥁', 'The pattern is empty!', null, 1500); return; }
    downloadMidi(midiFile({ bpm, tracks: [{ name: `Drums ${'ABCD'[slot]}`, ch: 9, notes }] }), `drums-${bpm}bpm`);
    toast('💾', 'Saved 4 bars as a MIDI file', null, 1800);
  });
  $('dm-clear').addEventListener('click', () => { for (const t of TRACKS) grid[t.id].fill(0); paintAll(); save(); });
  $('dm-random').addEventListener('click', () => {
    const r = Math.random;
    for (const t of TRACKS) grid[t.id].fill(0);
    for (let s = 0; s < STEPS; s++) {
      if (s % 4 === 0 ? r() < 0.75 : r() < 0.12) grid.kick[s] = s % 8 === 0 ? 2 : 1;
      if (s % 8 === 4) grid[r() < 0.5 ? 'snare' : 'clap'][s] = 2;
      if (s % 2 === 0 || r() < 0.3) grid.hat[s] = s % 4 === 0 ? 2 : 1;
      if (r() < 0.06) grid.openhat[s] = 1;
      if (s > 11 && r() < 0.2) grid[r() < 0.5 ? 'tomLo' : 'tomHi'][s] = 1;
      if (r() < 0.07) grid.rim[s] = 1;
    }
    paintAll(); save();
    if (!clock.running) start();
  });

  build(); renderSlots();
  return { stop, toggle: () => (clock.running ? stop() : start()) };
}
