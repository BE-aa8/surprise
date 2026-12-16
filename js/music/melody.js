// Melody maker: a piano-roll editor that snaps to a scale, plays over the chords
// from the Progressions tab, and exports everything as a MIDI file.
import { SCALES, keyChords, chordSymbol, noteName, prefersFlats, pc, CHORDS } from './theory.js';
import { piano, pluck, bass, lead } from './synth.js';
import { voice, grooveStep, GROOVES, parseGroove } from './accomp.js';
import { Clock, register } from './clock.js';
import { midiFile, downloadMidi, GM_DRUMS } from './midi.js';
import { audio } from '../audio.js';
import { store, toast } from '../utils.js';

const SCALE_CHOICES = ['major', 'minor', 'pentMajor', 'pentMinor', 'blues', 'dorian', 'mixolydian', 'harmonic', 'chromatic'];
const INSTS = { piano: ['🎹 Piano', 0], pluck: ['🎸 Pluck', 25], lead: ['🎛️ Synth lead', 81], bass: ['🎸 Bass', 33] };
const REGISTERS = { low: [36, '🔈 Low (C2–C4)'], mid: [55, '🔉 Middle (G3–G5)'], high: [67, '🔊 High (G4–G6)'] };
const LENGTHS = [[1, '1/16'], [2, '1/8'], [3, '3/16'], [4, '1/4'], [8, '1/2']];

export function initMelody() {
  const $ = (id) => document.getElementById(id);
  const canvas = $('ml-canvas'), wrap = $('ml-wrap'), playBtn = $('ml-play');
  const keySel = $('ml-key'), scaleSel = $('ml-scale'), regSel = $('ml-reg'), instSel = $('ml-inst'), barsSel = $('ml-bars');
  const bpmIn = $('ml-bpm'), bpmLabel = $('ml-bpm-label'), snapIn = $('ml-snap'), chordsIn = $('ml-chords'), grooveSel = $('ml-groove'), lenEl = $('ml-len'), info = $('ml-info');

  const st = Object.assign({ key: 0, scale: 'major', reg: 'mid', inst: 'piano', bars: 2, bpm: 100, snap: true, chords: true, groove: 'Pop', len: 2, notes: [] }, store.get('melody', {}));
  const save = () => store.set('melody', st);

  // ---------- controls ----------
  for (let r = 0; r < 12; r++) { const o = document.createElement('option'); o.value = r; o.textContent = noteName(r, prefersFlats(r)); keySel.appendChild(o); }
  for (const s of SCALE_CHOICES) { const o = document.createElement('option'); o.value = s; o.textContent = SCALES[s].name; scaleSel.appendChild(o); }
  for (const [k, [, n]] of Object.entries(REGISTERS)) { const o = document.createElement('option'); o.value = k; o.textContent = n; regSel.appendChild(o); }
  for (const [k, [n]] of Object.entries(INSTS)) { const o = document.createElement('option'); o.value = k; o.textContent = n; instSel.appendChild(o); }
  for (const g of ['None', ...Object.keys(GROOVES)]) { const o = document.createElement('option'); o.value = g; o.textContent = g === 'None' ? '🔇 No drums' : `🥁 ${g}`; grooveSel.appendChild(o); }
  LENGTHS.forEach(([v, n]) => { const b = document.createElement('button'); b.textContent = n; b.dataset.len = v; b.addEventListener('click', () => { st.len = v; save(); paintLen(); }); lenEl.appendChild(b); });
  const paintLen = () => [...lenEl.children].forEach((b) => b.classList.toggle('active', Number(b.dataset.len) === st.len));
  keySel.value = st.key; scaleSel.value = st.scale; regSel.value = st.reg; instSel.value = st.inst; barsSel.value = st.bars;
  bpmIn.value = st.bpm; bpmLabel.textContent = st.bpm; snapIn.checked = st.snap; chordsIn.checked = st.chords; grooveSel.value = st.groove;
  const onChange = (fn) => () => { fn(); save(); layout(); draw(); };
  keySel.addEventListener('change', onChange(() => { st.key = Number(keySel.value); }));
  scaleSel.addEventListener('change', onChange(() => { st.scale = scaleSel.value; }));
  regSel.addEventListener('change', onChange(() => { st.reg = regSel.value; }));
  instSel.addEventListener('change', onChange(() => { st.inst = instSel.value; if (st.inst === 'bass' && st.reg !== 'low') { st.reg = 'low'; regSel.value = 'low'; } }));
  barsSel.addEventListener('change', onChange(() => { st.bars = Number(barsSel.value); st.notes = st.notes.filter((n) => n.s < steps()); }));
  snapIn.addEventListener('change', onChange(() => { st.snap = snapIn.checked; }));
  chordsIn.addEventListener('change', onChange(() => { st.chords = chordsIn.checked; }));
  grooveSel.addEventListener('change', () => { st.groove = grooveSel.value; save(); });
  bpmIn.addEventListener('input', () => { st.bpm = Number(bpmIn.value); bpmLabel.textContent = st.bpm; save(); });

  const steps = () => st.bars * 16;
  const inScale = (m) => SCALES[st.scale].steps.includes(pc(m - st.key));
  const flats = () => prefersFlats(st.key, ['minor', 'pentMinor', 'blues', 'dorian', 'harmonic'].includes(st.scale));

  // chords from the Progressions tab, laid out over the loop
  function backing() {
    if (!st.chords) return [];
    const p = Object.assign({ key: st.key, mode: 'major', sev: false, beats: 4, items: [{ i: 0 }, { i: 4 }, { i: 5 }, { i: 3 }] }, store.get('prog', {}));
    if (!p.items?.length) return [];
    const kc = keyChords(p.key, p.mode, p.sev);
    const per = (p.beats || 4) * 4; // steps per chord
    const out = []; let prev = null;
    for (let s = 0, i = 0; s < steps(); s += per, i++) {
      const it = p.items[i % p.items.length]; const c = kc[it.i] || kc[0];
      const type = it.type || c.type;
      prev = voice(c.root, type, prev);
      out.push({ s, l: Math.min(per, steps() - s), root: c.root, type, v: prev, name: chordSymbol(c.root, type, c.flat || prefersFlats(p.key, p.mode === 'minor')) });
    }
    return out;
  }

  // ---------- layout ----------
  const KEYW = 48, HEAD = 24, ROWH = 17;
  let rows = [], cellW = 20, W = 0, H = 0, chordsCache = [];
  const ctx = canvas.getContext('2d');
  function layout() {
    const lo = REGISTERS[st.reg][0];
    rows = [];
    for (let m = lo + 24; m >= lo; m--) if (!st.snap || inScale(m)) rows.push(m);
    const avail = wrap.clientWidth || 900;
    cellW = Math.max(16, Math.floor((avail - KEYW) / steps()));
    W = KEYW + cellW * steps(); H = HEAD + rows.length * ROWH;
    const dpr = Math.min(2, devicePixelRatio || 1);
    canvas.width = W * dpr; canvas.height = H * dpr; canvas.style.width = `${W}px`; canvas.style.height = `${H}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    chordsCache = backing();
    // notes whose pitch fell off the visible rows stay, but are drawn on the nearest row edge
  }
  const rowOf = (m) => rows.indexOf(m);
  const xOf = (s) => KEYW + s * cellW;
  const yOf = (r) => HEAD + r * ROWH;

  let playStep = -1;
  function draw() {
    ctx.clearRect(0, 0, W, H);
    // rows
    rows.forEach((m, r) => {
      const y = yOf(r), black = [1, 3, 6, 8, 10].includes(pc(m));
      ctx.fillStyle = pc(m) === st.key ? '#ffd36e14' : black ? '#0000002a' : '#ffffff05';
      ctx.fillRect(KEYW, y, W - KEYW, ROWH);
      if (!inScale(m)) { ctx.fillStyle = '#00000040'; ctx.fillRect(KEYW, y, W - KEYW, ROWH); }
      // key labels
      ctx.fillStyle = black ? '#1c1536' : '#e9e6f5';
      ctx.fillRect(0, y, KEYW - 2, ROWH - 1);
      ctx.fillStyle = black ? '#cfc8ea' : '#2a2440';
      ctx.font = `${pc(m) === st.key ? '700 ' : ''}10px "Space Grotesk", sans-serif`; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
      ctx.fillText(`${noteName(m, flats())}${Math.floor(m / 12) - 1}`, 6, y + ROWH / 2);
    });
    // chord-tone tint: where the backing chord says a note will sound especially good
    for (const c of chordsCache) {
      const tones = new Set(CHORDS[c.type].iv.map((i) => pc(c.root + i)));
      rows.forEach((m, r) => { if (tones.has(pc(m))) { ctx.fillStyle = '#7ef2d426'; ctx.fillRect(xOf(c.s), yOf(r), c.l * cellW, ROWH); } });
    }
    // grid lines
    for (let s = 0; s <= steps(); s++) {
      ctx.fillStyle = s % 16 === 0 ? '#ffffff55' : s % 4 === 0 ? '#ffffff26' : '#ffffff0c';
      ctx.fillRect(xOf(s), HEAD, 1, H - HEAD);
    }
    for (let r = 0; r <= rows.length; r++) { ctx.fillStyle = '#ffffff08'; ctx.fillRect(KEYW, yOf(r), W - KEYW, 1); }
    // header: beats + chord names
    ctx.fillStyle = '#0b0820'; ctx.fillRect(0, 0, W, HEAD);
    ctx.font = '600 11px "Space Grotesk", sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    for (let b = 0; b < steps() / 4; b++) { ctx.fillStyle = b % 4 === 0 ? '#ffffffaa' : '#ffffff44'; ctx.fillText(b % 4 === 0 ? `${b / 4 + 1}` : '·', xOf(b * 4) + 3, HEAD / 2); }
    for (const c of chordsCache) {
      ctx.fillStyle = '#7ef2d4'; ctx.font = '700 12px Fraunces, serif';
      ctx.fillText(c.name, xOf(c.s) + 16, HEAD / 2 + 1);
    }
    // notes
    for (const n of st.notes) {
      let r = rowOf(n.m);
      const off = r < 0; // pitch hidden by scale snap or register
      if (off) r = nearestRow(n.m);
      const x = xOf(n.s) + 1, y = yOf(r) + 2, w = n.l * cellW - 2, h = ROWH - 4;
      const on = playStep >= n.s && playStep < n.s + n.l;
      ctx.fillStyle = off ? '#ff7eb655' : on ? '#ffffff' : '#ff7eb6';
      roundRect(x, y, w, h, 4); ctx.fill();
      ctx.fillStyle = on ? '#ff7eb6' : '#ffffff55'; ctx.fillRect(x + w - 4, y + 3, 2, h - 6); // resize grip
    }
    if (playStep >= 0) { ctx.fillStyle = '#ffd36e'; ctx.fillRect(xOf(playStep), 0, 2, H); }
  }
  const nearestRow = (m) => { let best = 0, bd = 1e9; rows.forEach((x, i) => { const d = Math.abs(x - m); if (d < bd) { bd = d; best = i; } }); return best; };
  function roundRect(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }

  // ---------- editing ----------
  const undoStack = [];
  const snapshot = () => { undoStack.push(JSON.stringify(st.notes)); if (undoStack.length > 60) undoStack.shift(); };
  const undo = () => { if (!undoStack.length) return; st.notes = JSON.parse(undoStack.pop()); save(); draw(); };
  const hitNote = (s, m) => st.notes.find((n) => n.m === m && s >= n.s && s < n.s + n.l);
  const sound = (m, d = 0.35, when = 0, vel = 0.8) => {
    if (st.inst === 'pluck') pluck(m, when, vel, d + 0.3);
    else if (st.inst === 'lead') lead(m, when, d, vel);
    else if (st.inst === 'bass') bass(m, when, d, vel);
    else piano(m, when, d + 0.2, vel);
  };
  let drag = null;
  canvas.addEventListener('pointerdown', (e) => {
    audio();
    const r = canvas.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    const row = Math.floor((y - HEAD) / ROWH);
    if (row < 0 || row >= rows.length) return;
    const m = rows[row];
    if (x < KEYW) { sound(m); return; }
    const s = Math.floor((x - KEYW) / cellW);
    if (s < 0 || s >= steps()) return;
    e.preventDefault(); canvas.setPointerCapture(e.pointerId);
    const n = hitNote(s, m);
    snapshot();
    if (n) {
      const nearEnd = x > xOf(n.s + n.l) - 8;
      drag = { mode: nearEnd ? 'resize' : 'move', n, x0: x, y0: y, s0: n.s, row0: rowOf(n.m) < 0 ? nearestRow(n.m) : rowOf(n.m), moved: false };
    } else {
      // keep notes from overlapping at the same pitch
      const room = st.notes.filter((o) => o.m === m && o.s > s).reduce((a, o) => Math.min(a, o.s), steps());
      const nn = { s, l: Math.max(1, Math.min(st.len, room - s)), m };
      st.notes.push(nn); sound(m, nn.l * sixteenth());
      drag = { mode: 'resize', n: nn, x0: x, y0: y, created: true, moved: false };
    }
    draw();
  });
  canvas.addEventListener('pointermove', (e) => {
    const r = canvas.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    if (!drag) {
      // cursor hint
      const row = Math.floor((y - HEAD) / ROWH), s = Math.floor((x - KEYW) / cellW);
      const n = row >= 0 && x > KEYW ? hitNote(s, rows[row]) : null;
      canvas.style.cursor = n ? (x > xOf(n.s + n.l) - 8 ? 'ew-resize' : 'grab') : x < KEYW ? 'pointer' : 'crosshair';
      return;
    }
    if (Math.abs(x - drag.x0) > 4 || Math.abs(y - drag.y0) > 4) drag.moved = true;
    if (!drag.moved) return;
    const n = drag.n;
    if (drag.mode === 'resize') {
      const end = Math.max(n.s + 1, Math.min(steps(), Math.round((x - KEYW) / cellW)));
      n.l = end - n.s;
    } else {
      const ds = Math.round((x - drag.x0) / cellW), dr = Math.round((y - drag.y0) / ROWH);
      const ns = Math.max(0, Math.min(steps() - n.l, drag.s0 + ds));
      const nr = Math.max(0, Math.min(rows.length - 1, drag.row0 + dr));
      if (rows[nr] !== n.m) sound(rows[nr], 0.2);
      n.s = ns; n.m = rows[nr];
    }
    draw();
  });
  const end = () => {
    if (!drag) return;
    if (drag.mode === 'move' && !drag.moved) st.notes = st.notes.filter((x) => x !== drag.n); // a click deletes
    else if (drag.mode === 'resize' && !drag.created && !drag.moved) st.notes = st.notes.filter((x) => x !== drag.n);
    drag = null; save(); draw(); renderInfo();
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);

  function renderInfo() {
    const n = st.notes.length;
    info.textContent = n ? `${n} note${n > 1 ? 's' : ''} · range ${noteName(Math.min(...st.notes.map((x) => x.m)), flats())}–${noteName(Math.max(...st.notes.map((x) => x.m)), flats())}` : 'Click the grid to add notes.';
  }

  // ---------- idea generator ----------
  $('ml-idea').addEventListener('click', () => {
    snapshot();
    const lo = REGISTERS[st.reg][0];
    const pool = []; for (let m = lo + 5; m <= lo + 19; m++) if (inScale(m)) pool.push(m);
    const chords = backing();
    const tonic = pool.find((m) => pc(m) === st.key) ?? pool[0];
    const RHY = [[[0, 4]], [[0, 2], [2, 2]], [[0, 3], [3, 1]], [[0, 2], [2, 1], [3, 1]], [[0, 1], [1, 1], [2, 2]], [], [[2, 2]], [[0, 6]]];
    const notes = []; let cur = tonic + (Math.random() < 0.5 ? 0 : 0);
    let idx = pool.indexOf(cur);
    for (let beat = 0; beat < steps() / 4; beat++) {
      const r = RHY[Math.floor(Math.random() * RHY.length)];
      for (const [o, l] of r) {
        const s = beat * 4 + o; if (s >= steps()) break;
        const ch = chords.find((c) => s >= c.s && s < c.s + c.l);
        const tones = ch ? new Set(CHORDS[ch.type].iv.map((i) => pc(ch.root + i))) : null;
        // mostly steps, sometimes a leap; on strong beats prefer chord tones
        const move = Math.random() < 0.7 ? (Math.random() < 0.5 ? -1 : 1) : Math.round((Math.random() - 0.5) * 6);
        idx = Math.max(0, Math.min(pool.length - 1, idx + move));
        if (tones && o === 0) {
          let best = idx;
          for (let d = 0; d < 4; d++) { if (tones.has(pc(pool[idx + d] ?? -1))) { best = idx + d; break; } if (tones.has(pc(pool[idx - d] ?? -1))) { best = idx - d; break; } }
          idx = best;
        }
        notes.push({ s, l: Math.min(l, steps() - s), m: pool[idx] });
      }
    }
    // end on the tonic for a sense of home
    if (notes.length) { const last = notes[notes.length - 1]; last.m = pool.reduce((a, m) => (pc(m) === st.key && Math.abs(m - last.m) < Math.abs(a - last.m) ? m : a), tonic); }
    // drop overlapping beats
    st.notes = notes.filter((n, i) => !notes.slice(0, i).some((o) => n.s < o.s + o.l && o.s < n.s + n.l));
    save(); draw(); renderInfo();
    if (!clock.running) start();
  });
  $('ml-clear').addEventListener('click', () => { snapshot(); st.notes = []; save(); draw(); renderInfo(); });
  $('ml-undo').addEventListener('click', undo);
  $('ml-up').addEventListener('click', () => { snapshot(); st.notes.forEach((n) => { n.m += 1; }); save(); draw(); });
  $('ml-down').addEventListener('click', () => { snapshot(); st.notes.forEach((n) => { n.m -= 1; }); save(); draw(); });
  $('ml-oct').addEventListener('click', () => { snapshot(); const hi = Math.max(...st.notes.map((n) => n.m)); const shift = hi + 12 <= REGISTERS[st.reg][0] + 24 ? 12 : -12; st.notes.forEach((n) => { n.m += shift; }); save(); draw(); });

  // ---------- export ----------
  $('ml-midi').addEventListener('click', () => {
    if (!st.notes.length) { toast('🎹', 'Write a few notes first!', null, 1600); return; }
    const tracks = [{ name: 'Melody', ch: 0, program: INSTS[st.inst][1], notes: st.notes.map((n) => ({ t: n.s / 4, d: n.l / 4, m: n.m, v: 0.8 })) }];
    const ch = backing();
    if (ch.length) tracks.push({ name: 'Chords', ch: 1, program: 4, notes: ch.flatMap((c) => c.v.map((m) => ({ t: c.s / 4, d: c.l / 4, m, v: 0.55 }))) });
    if (st.groove !== 'None') {
      const g = parseGroove(GROOVES[st.groove]); const dn = [];
      for (let s = 0; s < steps(); s++) for (const [id, row] of Object.entries(g)) if (row[s % 16]) dn.push({ t: s / 4, d: 0.25, m: GM_DRUMS[id], v: row[s % 16] === 2 ? 0.95 : 0.65 });
      tracks.push({ name: 'Drums', ch: 9, notes: dn });
    }
    downloadMidi(midiFile({ bpm: st.bpm, tracks }), `melody-${st.bpm}bpm`);
    toast('💾', 'MIDI file saved. Drop it into any DAW.', null, 2200);
  });

  // ---------- playback ----------
  const sixteenth = () => 60 / st.bpm / 4;
  const clock = register(new Clock({
    interval: sixteenth,
    onSchedule(step, t) {
      const s = step % steps();
      for (const n of st.notes) if (n.s === s) sound(n.m, n.l * sixteenth() * 0.95, t, 0.8);
      for (const c of chordsCache) if (c.s === s) c.v.forEach((m) => piano(m, t, c.l * sixteenth() * 0.95, 0.28, { space: 0.4 }));
      if (st.groove !== 'None') grooveStep(st.groove, s, t, 0.7);
    },
    onVisual(step) { playStep = step % steps(); draw(); },
  }));
  clock.halt = () => stop();
  function start() { audio(); chordsCache = backing(); clock.start(); playBtn.textContent = '■ Stop'; playBtn.classList.add('playing'); }
  function stop() { clock.stop(); playStep = -1; draw(); playBtn.textContent = '▶ Play'; playBtn.classList.remove('playing'); }
  playBtn.addEventListener('click', () => (clock.running ? stop() : start()));

  new ResizeObserver(() => { layout(); draw(); }).observe(wrap);
  paintLen(); layout(); draw(); renderInfo();
  return {
    stop,
    toggle: () => (clock.running ? stop() : start()),
    keys(e) {
      if ((e.key === 'z' || e.key === 'Z') && (e.metaKey || e.ctrlKey)) { undo(); return true; }
      if (e.key === 'Backspace' || e.key === 'Delete') return false;
      return false;
    },
    refresh() { layout(); draw(); },
  };
}
