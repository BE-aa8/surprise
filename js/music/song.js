// Song sketchpad: write sections (chords, feel, lyrics), arrange them into a song,
// and hear the whole thing back with a live lyric sheet. Songs live in a local library
// and can be shared as a link or exported as a chord chart.
import { keyChords, CHORDS, chordSymbol, noteName, prefersFlats, pc, romanFor } from './theory.js';
import { piano, drum } from './synth.js';
import { voice, chordStep, bassStep, grooveStep, GROOVES, STYLES, parseGroove } from './accomp.js';
import { midiFile, downloadMidi, GM_DRUMS } from './midi.js';
import { Clock, register } from './clock.js';
import { audio } from '../audio.js';
import { store, toast } from '../utils.js';

const SECTION_NAMES = ['Intro', 'Verse', 'Pre-chorus', 'Chorus', 'Post-chorus', 'Bridge', 'Breakdown', 'Solo', 'Outro'];
const SECTION_COLORS = { intro: '#8ec5ff', verse: '#7ef2d4', 'pre-chorus': '#b18cff', chorus: '#ff7eb6', 'post-chorus': '#ff9ecf', bridge: '#ffd166', breakdown: '#9aa5ff', solo: '#ff9a5a', outro: '#8ec5ff' };
const EXTRA_COLORS = ['#7ef2d4', '#ffd166', '#ff7eb6', '#b18cff', '#8ec5ff', '#ff9a5a'];
const BEAT_CYCLE = [4, 8, 2, 1, 3, 6];
const MAJOR_STEPS = [0, 2, 4, 5, 7, 9, 11];

const uid = () => Math.random().toString(36).slice(2, 9);
const colorFor = (name, i = 0) => SECTION_COLORS[name.trim().toLowerCase()] || EXTRA_COLORS[i % EXTRA_COLORS.length];

function demoSong() {
  const s = (name, chords, groove, style, lyrics, reps = 1) => ({ id: uid(), name, chords: chords.map(([o, t, beats = 4]) => ({ o, t, beats })), groove, style, reps, bass: true, lyrics });
  const intro = s('Intro', [[0, 'maj'], [7, 'maj']], 'Sticks only', 'arp', '');
  const verse = s('Verse', [[9, 'min'], [5, 'maj'], [0, 'maj'], [7, 'maj']], 'Half-time', 'pulse', 'Woke up to the sound of a city humming\nCoffee on the windowsill, the kettle running\nEvery little thing is a song if you hum it\nSo I hum it');
  const pre = s('Pre-chorus', [[5, 'maj'], [7, 'maj'], [5, 'maj'], [7, 'maj', 2], [7, 'dom7', 2]], 'Build-up', 'block', 'And it builds, and it builds\nTill the sky can\'t hold it in');
  const chorus = s('Chorus', [[0, 'maj'], [7, 'maj'], [9, 'min'], [5, 'maj']], 'Rock', 'strum', 'Oh, this tiny universe\nSpinning in my headphones\nEvery verse a little brighter than the first\nOh, this tiny universe');
  const bridge = s('Bridge', [[5, 'maj', 8], [9, 'min', 8], [2, 'min', 4], [7, 'sus4', 2], [7, 'maj', 2]], 'Brushes', 'ballad', 'Slow it down, let the drums fall away\nJust the hum, just the hum\nThen everything comes back again');
  const outro = s('Outro', [[0, 'maj', 8]], 'None', 'block', '');
  const sections = [intro, verse, pre, chorus, bridge, outro];
  return { id: uid(), title: 'A Tiny Universe (demo)', key: 0, mode: 'major', bpm: 104, loop: false, sections, order: [intro, verse, pre, chorus, verse, pre, chorus, bridge, chorus, outro].map((x) => x.id) };
}
function blankSong() {
  const v = { id: uid(), name: 'Verse', chords: [{ o: 0, t: 'maj', beats: 4 }, { o: 5, t: 'maj', beats: 4 }], groove: 'Pop', style: 'strum', reps: 1, bass: true, lyrics: '' };
  return { id: uid(), title: 'Untitled song', key: 0, mode: 'major', bpm: 100, loop: false, sections: [v], order: [v.id] };
}

// ---- share-link encoding (UTF-8 safe base64url) ----
const enc = (obj) => { const bytes = new TextEncoder().encode(JSON.stringify(obj)); let bin = ''; bytes.forEach((b) => { bin += String.fromCharCode(b); }); return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const dec = (str) => { const bin = atob(str.replace(/-/g, '+').replace(/_/g, '/')); return JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)))); };

export function initSong() {
  const $ = (id) => document.getElementById(id);
  const libSel = $('sg-lib'), titleIn = $('sg-title'), keySel = $('sg-key'), modeSel = $('sg-mode'), bpmIn = $('sg-bpm'), bpmLabel = $('sg-bpm-label');
  const arrEl = $('sg-arr'), lenEl = $('sg-len'), addSel = $('sg-add');
  const secName = $('sg-sec-name'), secChords = $('sg-sec-chords'), secPal = $('sg-sec-palette'), secGroove = $('sg-sec-groove'), secStyle = $('sg-sec-style');
  const secReps = $('sg-sec-reps'), secBass = $('sg-sec-bass'), secLyrics = $('sg-sec-lyrics'), secInfo = $('sg-sec-info');
  const customRoot = $('sg-custom-root'), customType = $('sg-custom-type');
  const playBtn = $('sg-play'), loopIn = $('sg-loop'), npSec = $('sg-np-sec'), npChord = $('sg-np-chord'), npNext = $('sg-np-next'), npBar = $('sg-np-bar'), npLyrics = $('sg-np-lyrics'), npProg = $('sg-np-prog');

  const lib = store.get('songs', null) || { list: [demoSong()], cur: null };
  if (!lib.list.length) lib.list.push(blankSong());
  let song = lib.list.find((s) => s.id === lib.cur) || lib.list[0];
  let selSec = song.sections[0]?.id, selOrder = 0;
  const save = () => { lib.cur = song.id; store.set('songs', lib); };

  // a shared song arriving via ?song=…
  const param = new URLSearchParams(location.search).get('song');
  if (param) {
    try {
      const s = dec(param);
      if (!Array.isArray(s.sections) || !Array.isArray(s.order)) throw new Error('bad song');
      s.id = uid(); lib.list.unshift(s); song = s; selSec = s.sections[0]?.id; save();
      toast('🎵', `Imported "${s.title}" into your songs`, null, 3000);
    } catch (err) { console.warn(err); toast('🎵', 'That song link looks broken, sorry.', null, 2500); }
    history.replaceState(null, '', location.pathname + location.hash);
  }

  // ---------- static selects ----------
  for (let r = 0; r < 12; r++) { const o = document.createElement('option'); o.value = r; o.textContent = noteName(r, prefersFlats(r)); keySel.appendChild(o); }
  for (const g of ['None', ...Object.keys(GROOVES)]) { const o = document.createElement('option'); o.value = g; o.textContent = g === 'None' ? '🔇 No drums' : `🥁 ${g}`; secGroove.appendChild(o); }
  for (const [k, v] of Object.entries(STYLES)) { const o = document.createElement('option'); o.value = k; o.textContent = v; secStyle.appendChild(o); }
  for (let r = 0; r < 12; r++) { const o = document.createElement('option'); o.value = r; customRoot.appendChild(o); }
  for (const [k, v] of Object.entries(CHORDS)) { const o = document.createElement('option'); o.value = k; o.textContent = v.name || k; customType.appendChild(o); }
  const dl = document.createElement('datalist'); dl.id = 'sg-names'; SECTION_NAMES.forEach((n) => { const o = document.createElement('option'); o.value = n; dl.appendChild(o); }); document.body.appendChild(dl);
  secName.setAttribute('list', 'sg-names');

  // ---------- chord helpers ----------
  const flats = () => prefersFlats(song.key, song.mode === 'minor');
  const rootOf = (c) => pc(song.key + c.o);
  const sym = (c) => chordSymbol(rootOf(c), c.t, flats() || [1, 3, 8, 10].includes(pc(c.o)));
  const roman = (c) => {
    const kc = keyChords(song.key, song.mode, false).concat(keyChords(song.key, song.mode, true));
    const hit = kc.find((k) => k.root === rootOf(c) && k.type === c.t);
    if (hit) return hit.roman;
    const o = pc(c.o); let deg = MAJOR_STEPS.indexOf(o), acc = '';
    if (deg < 0) { deg = MAJOR_STEPS.indexOf(pc(o + 1)); acc = '♭'; }
    const known = ['maj', 'min', 'dim', 'aug', 'dom7', 'maj7', 'm7', 'dim7', 'm7b5'].includes(c.t);
    return romanFor(deg, c.t, acc) + (known ? '' : CHORDS[c.t].sym.replace(/^m(?!aj)/, ''));
  };
  const secBeats = (s) => s.chords.reduce((a, c) => a + c.beats, 0) * (s.reps || 1);
  const section = (id) => song.sections.find((s) => s.id === id);
  const playChord = (c) => { const v = voice(rootOf(c), c.t); const t = audio().currentTime + 0.02; v.forEach((m, k) => piano(m, t + k * 0.02, 1.2, 0.7)); };

  // ---------- library / song header ----------
  function renderLib() {
    libSel.innerHTML = '';
    for (const s of lib.list) { const o = document.createElement('option'); o.value = s.id; o.textContent = s.title || 'Untitled'; libSel.appendChild(o); }
    libSel.value = song.id;
    titleIn.value = song.title; keySel.value = song.key; modeSel.value = song.mode; bpmIn.value = song.bpm; bpmLabel.textContent = song.bpm; loopIn.checked = !!song.loop;
  }
  function switchSong(s) { stop(); song = s; selSec = s.sections[0]?.id; selOrder = 0; save(); renderAll(); }
  libSel.addEventListener('change', () => switchSong(lib.list.find((s) => s.id === libSel.value)));
  titleIn.addEventListener('input', () => { song.title = titleIn.value; save(); const o = libSel.querySelector(`option[value="${song.id}"]`); if (o) o.textContent = song.title || 'Untitled'; });
  keySel.addEventListener('change', () => { song.key = Number(keySel.value); save(); renderAll(); });
  modeSel.addEventListener('change', () => { song.mode = modeSel.value; save(); renderAll(); });
  bpmIn.addEventListener('input', () => { song.bpm = Number(bpmIn.value); bpmLabel.textContent = song.bpm; save(); renderLength(); });
  loopIn.addEventListener('change', () => { song.loop = loopIn.checked; save(); });
  $('sg-new').addEventListener('click', () => { const s = blankSong(); lib.list.unshift(s); switchSong(s); titleIn.select(); });
  $('sg-dup').addEventListener('click', () => { const s = JSON.parse(JSON.stringify(song)); s.id = uid(); s.title = `${song.title} (copy)`; lib.list.unshift(s); switchSong(s); toast('📄', 'Duplicated', null, 1400); });
  $('sg-del').addEventListener('click', () => {
    if (!confirm(`Delete "${song.title}"? This can't be undone.`)) return;
    lib.list = lib.list.filter((s) => s.id !== song.id);
    if (!lib.list.length) lib.list.push(blankSong());
    switchSong(lib.list[0]);
  });
  $('sg-demo').addEventListener('click', () => { const s = demoSong(); lib.list.unshift(s); switchSong(s); });

  // ---------- arrangement ----------
  let dragFrom = -1;
  function renderArr() {
    arrEl.innerHTML = '';
    const total = song.order.reduce((a, id) => a + (section(id) ? secBeats(section(id)) : 0), 0) || 1;
    song.order.forEach((id, i) => {
      const s = section(id); if (!s) return;
      const b = document.createElement('div');
      b.className = 'sg-block' + (i === selOrder ? ' sel' : '') + (s.id === selSec ? ' same' : '');
      b.style.setProperty('--c', colorFor(s.name, song.sections.indexOf(s)));
      b.style.flexGrow = String(Math.max(1, secBeats(s)));
      b.draggable = true;
      const bars = secBeats(s) / 4;
      b.innerHTML = '<b></b><small></small><span class="sg-bctl"><button data-a="l" title="Move earlier">‹</button><button data-a="x" title="Remove from arrangement">×</button><button data-a="r" title="Move later">›</button></span><i class="sg-bprog"></i>';
      b.querySelector('b').textContent = s.name;
      b.querySelector('small').textContent = `${Number.isInteger(bars) ? bars : bars.toFixed(1)} bars`;
      b.title = `${s.name}: ${s.chords.map(sym).join(' ')}`;
      b.addEventListener('click', (e) => {
        const a = e.target.dataset?.a;
        if (a === 'x') { song.order.splice(i, 1); selOrder = Math.min(selOrder, song.order.length - 1); save(); renderAll(); return; }
        if (a === 'l' && i > 0) { [song.order[i - 1], song.order[i]] = [song.order[i], song.order[i - 1]]; selOrder = i - 1; save(); renderAll(); return; }
        if (a === 'r' && i < song.order.length - 1) { [song.order[i + 1], song.order[i]] = [song.order[i], song.order[i + 1]]; selOrder = i + 1; save(); renderAll(); return; }
        selOrder = i; selSec = id; renderAll();
      });
      b.addEventListener('dblclick', () => { if (!clock.running) startAt(i); });
      b.addEventListener('dragstart', () => { dragFrom = i; b.classList.add('dragging'); });
      b.addEventListener('dragend', () => b.classList.remove('dragging'));
      b.addEventListener('dragover', (e) => e.preventDefault());
      b.addEventListener('drop', (e) => {
        e.preventDefault(); if (dragFrom < 0 || dragFrom === i) return;
        const [m] = song.order.splice(dragFrom, 1); song.order.splice(i, 0, m); selOrder = i; dragFrom = -1; save(); renderAll();
      });
      arrEl.appendChild(b);
    });
    if (!song.order.length) arrEl.innerHTML = '<p class="muted small">The arrangement is empty. Add a section below.</p>';
    void total;
    // "add to arrangement" choices
    addSel.innerHTML = '<option value="">＋ Add a section…</option>';
    for (const s of song.sections) { const o = document.createElement('option'); o.value = s.id; o.textContent = `${s.name}`; addSel.appendChild(o); }
    const o = document.createElement('option'); o.value = '__new'; o.textContent = '✨ New section…'; addSel.appendChild(o);
    renderLength();
  }
  function renderLength() {
    const beats = song.order.reduce((a, id) => a + (section(id) ? secBeats(section(id)) : 0), 0);
    const secs = (beats * 60) / song.bpm;
    lenEl.textContent = `${Math.floor(secs / 60)}:${String(Math.round(secs % 60)).padStart(2, '0')} · ${Math.round(beats / 4)} bars · ${song.order.length} parts`;
  }
  addSel.addEventListener('change', () => {
    const v = addSel.value; addSel.value = '';
    if (!v) return;
    if (v === '__new') { newSection(); return; }
    song.order.splice(selOrder + 1, 0, v); selOrder++; selSec = v; save(); renderAll();
  });
  function newSection(copyOf) {
    const used = new Set(song.sections.map((s) => s.name));
    const name = copyOf ? `${copyOf.name} 2` : SECTION_NAMES.find((n) => !used.has(n)) || `Section ${song.sections.length + 1}`;
    const s = copyOf ? { ...JSON.parse(JSON.stringify(copyOf)), id: uid(), name } : { id: uid(), name, chords: [{ o: 0, t: song.mode === 'minor' ? 'min' : 'maj', beats: 4 }], groove: 'Pop', style: 'strum', reps: 1, bass: true, lyrics: '' };
    song.sections.push(s);
    song.order.splice(selOrder + 1, 0, s.id); selOrder = Math.min(selOrder + 1, song.order.length - 1); selSec = s.id;
    save(); renderAll(); secName.focus(); secName.select();
  }

  // ---------- section editor ----------
  let dragChord = -1;
  function renderSection() {
    const s = section(selSec);
    $('sg-editor').hidden = !s;
    if (!s) return;
    const c = colorFor(s.name, song.sections.indexOf(s));
    $('sg-editor').style.setProperty('--c', c);
    if (document.activeElement !== secName) secName.value = s.name;
    secGroove.value = s.groove; secStyle.value = s.style; secReps.value = s.reps || 1; secBass.checked = s.bass !== false;
    if (document.activeElement !== secLyrics) secLyrics.value = s.lyrics || '';
    const uses = song.order.filter((id) => id === s.id).length;
    secInfo.textContent = `${secBeats(s) / 4} bars · used ${uses}× in the song`;
    // chords
    secChords.innerHTML = '';
    s.chords.forEach((ch, i) => {
      const d = document.createElement('div'); d.className = 'sg-chip'; d.draggable = true;
      d.innerHTML = '<small></small><b></b><button class="sg-beats" title="Click to change length"></button><button class="tl-x" aria-label="Remove">×</button>';
      d.querySelector('small').textContent = roman(ch);
      d.querySelector('b').textContent = sym(ch);
      d.querySelector('.sg-beats').textContent = `${ch.beats} beat${ch.beats > 1 ? 's' : ''}`;
      d.style.flexGrow = String(ch.beats);
      d.querySelector('.sg-beats').addEventListener('click', (e) => { e.stopPropagation(); ch.beats = BEAT_CYCLE[(BEAT_CYCLE.indexOf(ch.beats) + 1) % BEAT_CYCLE.length]; save(); renderSection(); renderArr(); });
      d.querySelector('.tl-x').addEventListener('click', (e) => { e.stopPropagation(); s.chords.splice(i, 1); save(); renderSection(); renderArr(); });
      d.addEventListener('click', () => playChord(ch));
      d.addEventListener('dragstart', () => { dragChord = i; });
      d.addEventListener('dragover', (e) => e.preventDefault());
      d.addEventListener('drop', (e) => { e.preventDefault(); if (dragChord < 0 || dragChord === i) return; const [m] = s.chords.splice(dragChord, 1); s.chords.splice(i, 0, m); dragChord = -1; save(); renderSection(); });
      secChords.appendChild(d);
    });
    if (!s.chords.length) secChords.innerHTML = '<p class="muted small">No chords yet. Click one below.</p>';
    // palette of the key's chords
    secPal.innerHTML = '';
    keyChords(song.key, song.mode, false).forEach((kc) => {
      const ch = { o: pc(kc.root - song.key), t: kc.type, beats: 4 };
      const b = document.createElement('button'); b.className = 'pal-chip' + (kc.diatonic ? '' : ' borrowed');
      b.innerHTML = '<small></small><b></b>';
      b.querySelector('small').textContent = kc.roman;
      b.querySelector('b').textContent = chordSymbol(kc.root, kc.type, kc.flat || flats());
      b.addEventListener('click', () => { playChord(ch); s.chords.push(ch); save(); renderSection(); renderArr(); });
      secPal.appendChild(b);
    });
    // custom chord root names follow the key's spelling
    [...customRoot.options].forEach((o, r) => { o.textContent = noteName(r, flats()); });
  }
  secName.addEventListener('input', () => { const s = section(selSec); s.name = secName.value || 'Untitled'; save(); renderArr(); renderSection(); });
  secGroove.addEventListener('change', () => { section(selSec).groove = secGroove.value; save(); });
  secStyle.addEventListener('change', () => { section(selSec).style = secStyle.value; save(); });
  secReps.addEventListener('change', () => { section(selSec).reps = Number(secReps.value); save(); renderArr(); renderSection(); });
  secBass.addEventListener('change', () => { section(selSec).bass = secBass.checked; save(); });
  secLyrics.addEventListener('input', () => { section(selSec).lyrics = secLyrics.value; save(); });
  $('sg-custom-add').addEventListener('click', () => {
    const s = section(selSec);
    const ch = { o: pc(Number(customRoot.value) - song.key), t: customType.value, beats: 4 };
    playChord(ch); s.chords.push(ch); save(); renderSection(); renderArr();
  });
  $('sg-sec-play').addEventListener('click', () => { if (clock.running && soloSection) { stop(); return; } startSection(selSec); });
  $('sg-sec-dup').addEventListener('click', () => newSection(section(selSec)));
  $('sg-sec-del').addEventListener('click', () => {
    const s = section(selSec); if (!s) return;
    if (song.sections.length === 1) { toast('✋', 'A song needs at least one section.', null, 2000); return; }
    song.sections = song.sections.filter((x) => x.id !== s.id);
    song.order = song.order.filter((id) => id !== s.id);
    selSec = song.sections[0].id; selOrder = Math.max(0, song.order.indexOf(selSec));
    save(); renderAll();
  });
  $('sg-import').addEventListener('click', () => {
    const p = store.get('prog', null);
    if (!p?.items?.length) { toast('🎼', 'Build a progression in the Progressions tab first.', null, 2500); return; }
    const kc = keyChords(p.key, p.mode, p.sev);
    const chords = p.items.map((it) => { const c = kc[it.i] || kc[0]; return { o: pc(c.root - song.key), t: it.type || c.type, beats: p.beats || 4 }; });
    const used = new Set(song.sections.map((s) => s.name));
    const name = SECTION_NAMES.find((n) => !used.has(n)) || 'From builder';
    const s = { id: uid(), name, chords, groove: 'Pop', style: p.style || 'strum', reps: 1, bass: p.bass !== false, lyrics: '' };
    song.sections.push(s); song.order.splice(selOrder + 1, 0, s.id); selOrder++; selSec = s.id; save(); renderAll();
    toast('🎼', `Added your progression as "${name}"`, null, 2200);
  });

  // ---------- export ----------
  function chart() {
    const lines = [`${song.title}`, `Key: ${noteName(song.key, flats())} ${song.mode} · ${song.bpm} bpm`, ''];
    const done = new Set();
    for (const id of song.order) {
      const s = section(id); if (!s) continue;
      lines.push(`[${s.name}]${s.reps > 1 ? ` ×${s.reps}` : ''}`);
      if (!done.has(id)) {
        // group chords into 4/4 bars; a chord held for several bars shows as %
        const bars = []; let cur = [], left = 4;
        for (const c of s.chords) {
          let beats = c.beats, first = true;
          while (beats > 0) {
            const take = Math.min(beats, left);
            cur.push(first ? sym(c) : (take === 4 ? '%' : '')); first = false;
            beats -= take; left -= take;
            if (left === 0) { bars.push(cur.filter(Boolean).join(' ') || '%'); cur = []; left = 4; }
          }
        }
        if (cur.length) bars.push(cur.filter(Boolean).join(' '));
        lines.push(`| ${bars.join(' | ')} |`);
        if (s.lyrics?.trim()) lines.push(s.lyrics.trim());
        done.add(id);
      } else lines.push('(as before)');
      lines.push('');
    }
    lines.push(`Structure: ${song.order.map((id) => section(id)?.name).filter(Boolean).join(' → ')}`);
    return lines.join('\n');
  }
  $('sg-copy').addEventListener('click', async () => {
    const text = chart();
    try { await navigator.clipboard.writeText(text); toast('📋', 'Chord chart copied', null, 1600); } catch { toast('📋', 'Couldn’t copy. Try “Download” instead.', null, 2500); }
  });
  $('sg-download').addEventListener('click', () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([chart()], { type: 'text/plain' }));
    a.download = `${(song.title || 'song').replace(/[^\w\- ]+/g, '').trim() || 'song'}.txt`;
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  });
  $('sg-midi').addEventListener('click', () => {
    buildTimeline();
    if (!timeline.length) { toast('🎼', 'Add some chords first!', null, 1600); return; }
    const chords = [], bassN = [], drums = [];
    const grid = (name) => parseGroove(GROOVES[name] || GROOVES.Pop);
    for (const ev of timeline) {
      const t = ev.start / 4, d = ev.len16 / 4;
      ev.v.forEach((m) => chords.push({ t, d, m, v: 0.6 }));
      if (ev.s.bass !== false) {
        const r = 36 + pc(rootOf(ev.c));
        // root on every beat-pair, fifth to lead into the next chord
        for (let b = 0; b < d; b += 2) bassN.push({ t: t + b, d: Math.min(2, d - b) * 0.9, m: b + 2 >= d && d >= 4 ? r + 7 : r, v: 0.8 });
      }
      if (ev.s.groove && ev.s.groove !== 'None') {
        for (let k = 0; k < ev.len16; k++) {
          const g16 = ev.start + k, inSec = g16 - ev.secStart, toEnd = ev.secEnd - g16;
          const useFill = ev.fillNext && toEnd <= 8;
          const g = useFill ? grid('Fill') : grid(ev.s.groove), step = useFill ? 8 + (8 - toEnd) : inSec % 16;
          for (const [id, row] of Object.entries(g)) if (row[step % 16]) drums.push({ t: g16 / 4, d: 0.25, m: GM_DRUMS[id] ?? 38, v: row[step % 16] === 2 ? 0.95 : 0.65 });
        }
      }
    }
    const tracks = [{ name: 'Chords', ch: 0, program: 0, notes: chords }];
    if (bassN.length) tracks.push({ name: 'Bass', ch: 1, program: 33, notes: bassN });
    if (drums.length) tracks.push({ name: 'Drums', ch: 9, notes: drums });
    downloadMidi(midiFile({ bpm: song.bpm, tracks }), (song.title || 'song').replace(/[^\w\- ]+/g, '').trim() || 'song');
    toast('💾', 'MIDI file saved with chords, bass and drums.', 'Open it in GarageBand, FL Studio, Ableton, MuseScore…', 3000);
  });
  $('sg-share').addEventListener('click', async () => {
    const { id, ...rest } = song; void id;
    const url = `${location.origin}${location.pathname}?song=${enc(rest)}#song`;
    try { await navigator.clipboard.writeText(url); toast('🔗', 'Share link copied! Anyone who opens it gets a copy of this song.', null, 3000); }
    catch { prompt('Copy this link:', url); }
  });

  // ---------- playback ----------
  let timeline = [], total16 = 0, ptr = 0, soloSection = null, startStep = 0;
  function buildTimeline(onlySection) {
    timeline = []; let at = 0, prev = null;
    const order = onlySection ? [onlySection] : song.order;
    order.forEach((id, oi) => {
      const s = section(id); if (!s) return;
      const secStart = at;
      const next = section(order[oi + 1]);
      for (let r = 0; r < (s.reps || 1); r++) {
        s.chords.forEach((c, ci) => {
          const len16 = c.beats * 4;
          prev = voice(rootOf(c), c.t, prev);
          timeline.push({ start: at, len16, c, v: prev, s, oi: onlySection ? song.order.indexOf(id) : oi, ci, secStart, secEnd: 0, fillNext: next && next.id !== s.id });
          at += len16;
        });
      }
      for (const ev of timeline) if (ev.secStart === secStart) ev.secEnd = at;
    });
    total16 = at; ptr = 0;
  }
  const eventAt = (g) => {
    if (!timeline.length) return null;
    if (ptr >= timeline.length || timeline[ptr].start > g) ptr = 0;
    while (ptr < timeline.length - 1 && timeline[ptr].start + timeline[ptr].len16 <= g) ptr++;
    return timeline[ptr];
  };
  const sixteenth = () => 60 / song.bpm / 4;
  const clock = register(new Clock({
    interval: sixteenth,
    onSchedule(step, t) {
      let g = step;
      if (g >= total16) { if (!song.loop && !soloSection) return; g %= total16; }
      const ev = eventAt(g); if (!ev) return;
      const pos16 = g - ev.start;
      const s = ev.s, d8 = sixteenth() * 2;
      if (pos16 % 2 === 0) {
        chordStep(s.style, ev.v, pos16 / 2, ev.len16 / 2, t, d8, 1);
        if (s.bass !== false) bassStep(rootOf(ev.c), pos16 / 2, ev.len16 / 2, t, d8);
      }
      // drums: the section's groove, with a fill in the last half-bar before a new section
      const inSec = g - ev.secStart, toEnd = ev.secEnd - g;
      if (g === ev.secStart && s.groove !== 'None' && inSec === 0) drum('openhat', t, 0.7);
      if (!soloSection && ev.fillNext && toEnd <= 8 && s.groove !== 'None') grooveStep('Fill', 8 + (8 - toEnd), t);
      else grooveStep(s.groove, inSec, t);
    },
    onVisual(step) {
      let g = step;
      if (g >= total16) { if (!song.loop && !soloSection) { stop(); return; } g %= total16; }
      const ev = eventAt(g); if (!ev) return;
      showNow(ev, g);
    },
  }));
  clock.halt = () => stop();

  let lastShown = null;
  function showNow(ev, g) {
    const s = ev.s;
    const barInSec = Math.floor((g - ev.secStart) / 16) + 1, barsInSec = Math.ceil((ev.secEnd - ev.secStart) / 16);
    npBar.textContent = `bar ${barInSec}/${barsInSec}`;
    npProg.style.width = `${(g / Math.max(1, total16)) * 100}%`;
    if (lastShown === ev) return;
    const prevEv = lastShown; lastShown = ev;
    npSec.textContent = s.name; npSec.style.color = colorFor(s.name, song.sections.indexOf(s));
    npChord.textContent = sym(ev.c);
    const nx = timeline[timeline.indexOf(ev) + 1] || (song.loop || soloSection ? timeline[0] : null);
    npNext.textContent = nx ? `next: ${sym(nx.c)}${nx.s !== s ? ` (${nx.s.name})` : ''}` : 'last chord';
    // highlight the playing block / chord
    [...arrEl.children].forEach((b, i) => b.classList.toggle('now', i === ev.oi));
    if (s.id === selSec) [...secChords.children].forEach((c, i) => c.classList.toggle('now', i === ev.ci));
    // lyrics: spread the section's lines evenly over its length
    if (!prevEv || prevEv.s !== s || prevEv.secStart !== ev.secStart) renderLyrics(s);
    const lines = (s.lyrics || '').split('\n').filter((l) => l.trim());
    if (lines.length) {
      const frac = (ev.start - ev.secStart) / Math.max(1, ev.secEnd - ev.secStart);
      const li = Math.min(lines.length - 1, Math.floor(frac * lines.length));
      [...npLyrics.children].forEach((p, i) => { p.classList.toggle('on', i === li); p.classList.toggle('past', i < li); });
    }
  }
  function renderLyrics(s) {
    const lines = (s.lyrics || '').split('\n').filter((l) => l.trim());
    npLyrics.innerHTML = '';
    if (!lines.length) { npLyrics.innerHTML = `<p class="muted">♪ ${s.name}: no lyrics ♪</p>`; return; }
    for (const l of lines) { const p = document.createElement('p'); p.textContent = l; npLyrics.appendChild(p); }
  }

  function startAt(orderIndex = 0) {
    stop(); soloSection = null;
    buildTimeline();
    if (!total16) { toast('🎵', 'Add some chords first!', null, 1800); return; }
    const ev = timeline.find((e) => e.oi === orderIndex) || timeline[0];
    startStep = ev.start;
    audio(); clock.start(startStep);
    playBtn.textContent = '■ Stop'; playBtn.classList.add('playing');
    $('sg-np').classList.add('on');
  }
  function startSection(id) {
    stop(); soloSection = id;
    buildTimeline(id);
    if (!total16) { toast('🎵', 'This section has no chords yet.', null, 1800); return; }
    audio(); clock.start(0);
    $('sg-sec-play').textContent = '■ Stop'; $('sg-np').classList.add('on');
  }
  function stop() {
    clock.stop(); lastShown = null;
    playBtn.textContent = '▶ Play song'; playBtn.classList.remove('playing');
    $('sg-sec-play').textContent = '🔁 Loop this section';
    [...arrEl.children].forEach((b) => b.classList.remove('now'));
    [...secChords.children].forEach((c) => c.classList.remove('now'));
    $('sg-np').classList.remove('on');
    soloSection = null;
  }
  playBtn.addEventListener('click', () => (clock.running ? stop() : startAt(0)));
  $('sg-from').addEventListener('click', () => startAt(selOrder));

  function renderAll() { renderLib(); renderArr(); renderSection(); }
  renderAll();
  renderLyrics(section(song.order[0]) || song.sections[0]);
  return { stop, toggle: () => (clock.running ? stop() : startAt(0)) };
}
