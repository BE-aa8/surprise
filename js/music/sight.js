// Sight-reading trainer: notes on a drawn staff (treble, bass or grand), answered
// with letter keys, the on-screen piano, or by playing a real instrument into the mic.
import { audio } from '../audio.js';
import { piano } from './synth.js';
import { createPiano } from './instruments.js';
import { listenMidi, midiButton } from './midiin.js';
import { detectPitch } from './tuner.js';
import { ftom, pc } from './theory.js';
import { store, toast } from '../utils.js';
import { celebrate } from '../fx.js';

const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const SEMI = [0, 2, 4, 5, 7, 9, 11];
const S = 14; // staff line spacing (svg units)
const NS = 'http://www.w3.org/2000/svg';

// diatonic number: octave * 7 + letter index (C4 = 28, E4 = 30, G2 = 18)
const dnName = (dn) => `${LETTERS[((dn % 7) + 7) % 7]}${Math.floor(dn / 7)}`;
const midiOf = (dn, acc) => 12 * (Math.floor(dn / 7) + 1) + SEMI[((dn % 7) + 7) % 7] + acc;
const ACC_SYM = { '-1': '♭', '0': '♮', '1': '♯' };

// Key signatures: sharps add F C G D A E B, flats add B E A D G C F
const SHARP_ORDER = [3, 0, 4, 1, 5, 2, 6];
const FLAT_ORDER = [6, 2, 5, 1, 4, 0, 3];
const KEYS = { C: 0, G: 1, D: 2, A: 3, E: 4, F: -1, 'B♭': -2, 'E♭': -3, 'A♭': -4 };
// where each accidental of the signature sits (treble; bass is two octaves lower)
const SHARP_DN = [38, 35, 39, 36, 33, 37, 34];
const FLAT_DN = [34, 37, 33, 36, 32, 35, 31];

const STAFF = {
  treble: { bottom: 30, top: 38, range: [30, 38], ledger: [26, 42] },
  bass: { bottom: 18, top: 26, range: [18, 26], ledger: [14, 30] },
};

const MNEMONIC = {
  treble: '<b>Lines</b> (bottom→top): E G B D F, "<i>Every Good Boy Does Fine</i>".<br><b>Spaces</b>: F A C E, which spells "<i>FACE</i>".<br>Middle C sits on one ledger line below.',
  bass: '<b>Lines</b>: G B D F A, "<i>Good Boys Do Fine Always</i>".<br><b>Spaces</b>: A C E G, "<i>All Cows Eat Grass</i>".<br>Middle C sits on one ledger line above.',
};

export function initSight() {
  const $ = (id) => document.getElementById(id);
  const svg = $('sr-svg'), feedback = $('sr-feedback'), lettersEl = $('sr-letters'), timerEl = $('sr-timer'), scoreEl = $('sr-score');
  const clefSel = $('sr-clef'), keySel = $('sr-key'), ledgerIn = $('sr-ledger'), accIn = $('sr-acc'), octIn = $('sr-octave'), soundIn = $('sr-sound');
  const weakEl = $('sr-weak'), bestEl = $('sr-best'), micBtn = $('sr-mic'), heardEl = $('sr-heard'), mnemEl = $('sr-mnemonic');
  const modeBtns = [...document.querySelectorAll('#sr-mode [data-mode]')];

  const saved = store.get('sight', {});
  const st = { clef: 'treble', key: 'C', ledger: false, acc: false, octave: false, sound: true, mode: 'practice', ...saved.settings };
  const stats = saved.stats || {}; // name → [right, wrong]
  const best = saved.best || {};
  const save = () => store.set('sight', { settings: st, stats, best });

  for (const k of [...Object.keys(KEYS), 'Random']) { const o = document.createElement('option'); o.value = k; o.textContent = k === 'Random' ? '🎲 Random key' : `${k} major`; keySel.appendChild(o); }
  clefSel.value = st.clef; keySel.value = st.key; ledgerIn.checked = st.ledger; accIn.checked = st.acc; octIn.checked = st.octave; soundIn.checked = st.sound;

  let row = [], idx = 0, curKey = 'C', answeredAt = 0;
  let session = { right: 0, wrong: 0, times: [] };
  let challenge = null; // { end, timer }

  // ---------- note generation ----------
  const sigOf = (key) => {
    const n = KEYS[key]; const alter = new Array(7).fill(0);
    if (n > 0) SHARP_ORDER.slice(0, n).forEach((l) => { alter[l] = 1; });
    if (n < 0) FLAT_ORDER.slice(0, -n).forEach((l) => { alter[l] = -1; });
    return alter;
  };
  function makeNote(prevDn) {
    const staves = st.clef === 'grand' ? ['treble', 'bass'] : [st.clef];
    const staff = staves[Math.floor(Math.random() * staves.length)];
    const [lo, hi] = st.ledger ? STAFF[staff].ledger : STAFF[staff].range;
    let dn;
    // avoid immediate repeats and giant leaps, so rows read like music
    for (let tries = 0; tries < 20; tries++) {
      dn = lo + Math.floor(Math.random() * (hi - lo + 1));
      if (dn !== prevDn && (prevDn == null || Math.abs(dn - prevDn) <= 7 || tries > 10)) break;
    }
    const sig = sigOf(curKey)[((dn % 7) + 7) % 7];
    let acc = sig;
    if (st.acc && Math.random() < 0.3) acc = [-1, 0, 1].filter((a) => a !== sig)[Math.floor(Math.random() * 2)];
    return { dn, acc, staff, shown: acc !== sig ? acc : null, state: '' };
  }
  function newRow() {
    curKey = st.key === 'Random' ? Object.keys(KEYS)[Math.floor(Math.random() * Object.keys(KEYS).length)] : st.key;
    row = []; let prev = null;
    const count = innerWidth < 600 ? 5 : 8;
    for (let i = 0; i < count; i++) { const n = makeNote(prev); row.push(n); prev = n.dn; }
    idx = 0; answeredAt = performance.now();
    draw();
  }

  // ---------- drawing ----------
  const el = (tag, attrs, parent = svg) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); parent.appendChild(e); return e; };
  let layout = {};
  function draw() {
    svg.innerHTML = '';
    const grand = st.clef === 'grand';
    const nSig0 = Math.abs(KEYS[curKey]);
    const W = 110 + nSig0 * 13 + row.length * 62 + 24, top = 50;
    const staffTops = grand ? { treble: top, bass: top + 4 * S + 6 * S } : { [st.clef]: top };
    const H = (grand ? top + 14 * S : top + 4 * S) + 64;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const yOf = (staff, dn) => staffTops[staff] + 4 * S - (dn - STAFF[staff].bottom) * (S / 2);
    layout = { yOf };
    const nSig = Math.abs(KEYS[curKey]);
    const x0 = 24, startX = 110 + nSig * 13;
    for (const [staff, y0] of Object.entries(staffTops)) {
      for (let k = 0; k < 5; k++) el('line', { x1: x0, x2: W - 16, y1: y0 + k * S, y2: y0 + k * S, class: 'sr-line' });
      if (staff === 'treble') drawTreble(54, y0 + 3 * S); else drawBass(40, y0 + S);
      // key signature
      const n = KEYS[curKey], shift = staff === 'bass' ? -14 : 0;
      for (let i = 0; i < Math.abs(n); i++) {
        const dn = (n > 0 ? SHARP_DN : FLAT_DN)[i] + shift;
        el('text', { x: 96 + i * 13, y: yOf(staff, dn) + (n > 0 ? 6 : 4), class: 'sr-acc sig' }).textContent = n > 0 ? '♯' : '♭';
      }
      el('line', { x1: W - 16, x2: W - 16, y1: y0, y2: y0 + 4 * S, class: 'sr-line' });
    }
    if (grand) {
      // brace line joining the staves
      el('line', { x1: x0, x2: x0, y1: staffTops.treble, y2: staffTops.bass + 4 * S, class: 'sr-line thick' });
    }
    const step = (W - startX - 24) / row.length;
    row.forEach((n, i) => {
      const x = startX + step * (i + 0.5);
      const y = yOf(n.staff, n.dn);
      const g = el('g', { class: `sr-note ${n.state}${i === idx && !n.state ? ' cur' : ''}` });
      if (i === idx && !n.state) el('rect', { x: x - step / 2 + 4, y: 8, width: step - 8, height: H - 16, rx: 10, class: 'sr-focus' }, g);
      // ledger lines
      const { bottom, top: tp } = STAFF[n.staff];
      for (let d = bottom - 2; d >= n.dn; d -= 2) el('line', { x1: x - 16, x2: x + 16, y1: yOf(n.staff, d), y2: yOf(n.staff, d), class: 'sr-line' }, g);
      for (let d = tp + 2; d <= n.dn; d += 2) el('line', { x1: x - 16, x2: x + 16, y1: yOf(n.staff, d), y2: yOf(n.staff, d), class: 'sr-line' }, g);
      // head + stem
      el('ellipse', { cx: x, cy: y, rx: S * 0.68, ry: S * 0.48, transform: `rotate(-20 ${x} ${y})`, class: 'sr-head' }, g);
      const mid = n.staff === 'treble' ? 34 : 22;
      if (n.dn >= mid) el('line', { x1: x - S * 0.62, x2: x - S * 0.62, y1: y + 2, y2: y + S * 3.4, class: 'sr-stem' }, g);
      else el('line', { x1: x + S * 0.62, x2: x + S * 0.62, y1: y - 2, y2: y - S * 3.4, class: 'sr-stem' }, g);
      if (n.shown !== null) el('text', { x: x - 26, y: y + (n.shown === -1 ? 4 : 6), class: 'sr-acc' }, g).textContent = ACC_SYM[n.shown];
      if (n.state) {
        const label = el('text', { x, y: H - 14, class: `sr-label ${n.state}` }, g);
        label.textContent = noteLabel(n);
      }
    });
    scoreEl.textContent = `✓ ${session.right}  ✗ ${session.wrong}${session.times.length ? `  ·  ${avgTime()} s per note` : ''}`;
  }
  function drawTreble(x, yG) {
    const u = S;
    const p = (a, b) => `${x + a * u},${yG + b * u}`;
    el('path', {
      d: `M${p(0.2, 0.25)} C${p(0.2, -0.6)} ${p(-0.95, -0.55)} ${p(-0.95, 0.35)} C${p(-0.95, 1.35)} ${p(1.15, 1.35)} ${p(1.15, 0.05)} C${p(1.15, -1.1)} ${p(-0.25, -1.6)} ${p(-0.25, -2.5)} C${p(-0.25, -3.5)} ${p(0.75, -4.1)} ${p(0.65, -4.7)} C${p(0.55, -5.3)} ${p(-0.6, -4.5)} ${p(-0.45, -3.4)} L${p(0.35, 2.7)} C${p(0.45, 3.45)} ${p(-0.45, 3.75)} ${p(-0.6, 3.05)}`,
      class: 'sr-clef',
    });
    el('circle', { cx: x - 0.32 * u, cy: yG + 3.0 * u, r: 0.34 * u, class: 'sr-clef-dot' });
  }
  function drawBass(x, yF) {
    const u = S;
    const p = (a, b) => `${x + a * u},${yF + b * u}`;
    el('circle', { cx: x + 0.25 * u, cy: yF, r: 0.36 * u, class: 'sr-clef-dot' });
    el('path', { d: `M${p(0, 0)} C${p(0, -1.2)} ${p(1.7, -1.3)} ${p(1.7, 0.2)} C${p(1.7, 1.6)} ${p(0.5, 2.6)} ${p(-0.5, 3.0)}`, class: 'sr-clef' });
    el('circle', { cx: x + 2.25 * u, cy: yF - 0.5 * u, r: 0.17 * u, class: 'sr-clef-dot' });
    el('circle', { cx: x + 2.25 * u, cy: yF + 0.5 * u, r: 0.17 * u, class: 'sr-clef-dot' });
  }
  const noteLabel = (n) => `${LETTERS[((n.dn % 7) + 7) % 7]}${n.acc === 1 ? '♯' : n.acc === -1 ? '♭' : ''}`;
  const avgTime = () => (session.times.reduce((a, b) => a + b, 0) / session.times.length).toFixed(1);

  // ---------- answering ----------
  function answer({ letter, midi }) {
    const n = row[idx]; if (!n) return;
    if (challenge && performance.now() > challenge.end) return;
    const target = midiOf(n.dn, n.acc);
    let ok;
    if (letter != null) ok = letter === ((n.dn % 7) + 7) % 7;
    else ok = st.octave ? midi === target : pc(midi) === pc(target);
    const name = dnName(n.dn) + (n.acc ? ACC_SYM[n.acc] : '');
    const sKey = name;
    stats[sKey] = stats[sKey] || [0, 0];
    stats[sKey][ok ? 0 : 1]++;
    session.times.push((performance.now() - answeredAt) / 1000);
    if (session.times.length > 40) session.times.shift();
    if (ok) {
      session.right++; n.state = 'right';
      feedback.innerHTML = `<b class="ok">✓ ${noteLabel(n)}</b>${letter != null && n.acc ? ` <span class="muted">(${noteLabel(n)}, because of the ${n.shown !== null ? 'accidental' : 'key signature'})</span>` : ''}`;
      if (st.sound) piano(target, 0, 0.8, 0.7);
    } else {
      session.wrong++; n.state = 'wrong';
      feedback.innerHTML = `<b class="bad">✗ That was ${noteLabel(n)}</b> <span class="muted">(${describe(n)})</span>`;
      if (st.sound) piano(target, 0, 0.8, 0.5);
    }
    idx++;
    answeredAt = performance.now();
    if (idx >= row.length) {
      draw();
      const allRight = row.every((x) => x.state === 'right');
      if (allRight && !challenge) feedback.innerHTML += ' <span class="ok">· a perfect row! 🌟</span>';
      setTimeout(newRow, 650);
    } else draw();
    renderWeak(); save();
  }
  function describe(n) {
    const { bottom } = STAFF[n.staff];
    const off = n.dn - bottom;
    const where = off % 2 === 0
      ? (off < 0 ? `ledger line ${-off / 2} below` : off > 8 ? `ledger line ${(off - 8) / 2} above` : `line ${off / 2 + 1} from the bottom`)
      : (off < 0 ? 'below the staff' : off > 8 ? 'above the staff' : `space ${(off + 1) / 2} from the bottom`);
    return `${where} in ${n.staff} clef`;
  }

  // letter buttons + keys
  LETTERS.forEach((L, i) => {
    const b = document.createElement('button'); b.className = 'sr-letter'; b.innerHTML = `${L}<kbd>${L.toLowerCase()}</kbd>`;
    b.addEventListener('click', () => { audio(); answer({ letter: i }); });
    lettersEl.appendChild(b);
  });
  listenMidi((e) => { if (e.type === 'on' && $('sr-piano').offsetParent) { audio(); pianoUI.flash(e.note, 250); answer({ midi: e.note }); } });
  midiButton($('sr-midi-in'));
  const pianoUI = createPiano($('sr-piano'), { lo: 36, hi: 84, sound: false, onPress: (m) => { audio(); answer({ midi: m }); } });
  // start the (scrollable) piano centred on middle C on small screens
  new ResizeObserver(() => { const w = $('sr-piano').parentElement; if (w.scrollWidth > w.clientWidth && !w.dataset.centred) { w.scrollLeft = (w.scrollWidth - w.clientWidth) / 2; w.dataset.centred = 1; } }).observe($('sr-piano').parentElement);

  // ---------- mic input ----------
  let micOn = false, analyser = null, buf = null, stream = null, lastMidi = null, same = 0, locked = false;
  async function toggleMic() {
    if (micOn) { micOn = false; stream?.getTracks().forEach((t) => t.stop()); stream = null; micBtn.textContent = '🎤 Answer by playing'; micBtn.classList.remove('playing'); heardEl.textContent = ''; return; }
    try {
      const ac = audio();
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      const src = ac.createMediaStreamSource(stream);
      analyser = ac.createAnalyser(); analyser.fftSize = 2048; buf = new Float32Array(analyser.fftSize);
      src.connect(analyser);
      micOn = true; micBtn.textContent = '■ Stop listening'; micBtn.classList.add('playing');
      // don't let our own "correct" notes be heard as answers
      soundIn.checked = st.sound = false; save();
      listen();
    } catch { toast('🎤', 'No microphone access. Use the letters or piano instead.', null, 3000); }
  }
  function listen() {
    if (!micOn) return;
    requestAnimationFrame(listen);
    analyser.getFloatTimeDomainData(buf);
    const { f, clarity } = detectPitch(buf, audio().sampleRate);
    if (f < 0 || clarity < 0.85) { same = 0; lastMidi = null; locked = false; heardEl.textContent = '…listening'; return; }
    const m = Math.round(ftom(f));
    heardEl.textContent = `hearing ${LETTERS[SEMI.indexOf(pc(m))] ?? ['C♯', 'E♭', 'F♯', 'A♭', 'B♭'][[1, 3, 6, 8, 10].indexOf(pc(m))]}${Math.floor(m / 12) - 1}`;
    if (m === lastMidi) same++; else { same = 0; lastMidi = m; locked = false; }
    // a steady pitch for ~6 frames counts as an answer; then wait for a new note
    if (same >= 6 && !locked) { locked = true; pianoUI.flash(m, 300); answer({ midi: m }); }
  }
  micBtn.addEventListener('click', toggleMic);

  // ---------- stats ----------
  function renderWeak() {
    const list = Object.entries(stats).filter(([, [r, w]]) => r + w >= 2)
      .map(([k, [r, w]]) => ({ k, acc: r / (r + w), n: r + w }))
      .sort((a, b) => a.acc - b.acc || b.n - a.n).slice(0, 6);
    weakEl.innerHTML = list.length ? '' : '<p class="muted small">Answer a few notes and your trickiest ones will show up here.</p>';
    for (const s of list) {
      const d = document.createElement('div'); d.className = 'stat-row';
      d.innerHTML = `<span>${s.k}</span><div class="bar"><i style="width:${Math.round(s.acc * 100)}%"></i></div><b>${Math.round(s.acc * 100)}% of ${s.n}</b>`;
      weakEl.appendChild(d);
    }
    const bk = bestKey();
    bestEl.textContent = best[bk] ? `${best[bk]} notes` : '–';
  }
  const bestKey = () => `${st.clef}|${st.key}|${st.ledger}|${st.acc}`;

  // ---------- modes ----------
  function setMode(m) {
    st.mode = m; save();
    modeBtns.forEach((b) => b.classList.toggle('active', b.dataset.mode === m));
    endChallenge(false);
    session = { right: 0, wrong: 0, times: [] };
    if (m === 'challenge') {
      timerEl.innerHTML = '<button class="btn primary" id="sr-go">▶ Start 60 seconds</button>';
      $('sr-go').addEventListener('click', startChallenge);
      feedback.textContent = 'Name as many notes as you can in 60 seconds.';
    } else { timerEl.textContent = ''; feedback.textContent = 'Name the highlighted note.'; }
    newRow();
  }
  function startChallenge() {
    audio();
    session = { right: 0, wrong: 0, times: [] };
    challenge = { end: performance.now() + 60000 };
    newRow();
    feedback.textContent = 'Go!';
    const tick = () => {
      if (!challenge) return;
      const left = Math.max(0, challenge.end - performance.now());
      timerEl.innerHTML = `<span class="sr-time${left < 10000 ? ' low' : ''}">⏱ ${(left / 1000).toFixed(1)}s</span>`;
      if (left <= 0) { endChallenge(true); return; }
      challenge.timer = requestAnimationFrame(tick);
    };
    tick();
  }
  function endChallenge(done) {
    if (!challenge) return;
    cancelAnimationFrame(challenge.timer); challenge = null;
    if (!done) return;
    const score = session.right, total = session.right + session.wrong;
    const bk = bestKey();
    const isBest = score > (best[bk] || 0);
    if (isBest) best[bk] = score;
    save(); renderWeak();
    feedback.innerHTML = `<b>Time! ${score} correct</b> out of ${total}${total ? ` (${Math.round((score / total) * 100)}%)` : ''}${isBest && score ? ' · <span class="ok">new best! 🏆</span>' : ''}`;
    if (isBest && score >= 10) celebrate();
    timerEl.innerHTML = '<button class="btn primary" id="sr-go">↻ Try again</button>';
    $('sr-go').addEventListener('click', startChallenge);
  }
  modeBtns.forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));

  // ---------- settings ----------
  const onSettings = () => {
    st.clef = clefSel.value; st.key = keySel.value; st.ledger = ledgerIn.checked; st.acc = accIn.checked; st.octave = octIn.checked; st.sound = soundIn.checked;
    mnemEl.innerHTML = st.clef === 'grand' ? `${MNEMONIC.treble}<br><br>${MNEMONIC.bass}` : MNEMONIC[st.clef];
    save(); renderWeak(); newRow();
  };
  [clefSel, keySel, ledgerIn, accIn, octIn].forEach((x) => x.addEventListener('change', onSettings));
  soundIn.addEventListener('change', () => { st.sound = soundIn.checked; save(); });
  $('sr-hint').addEventListener('click', () => {
    const n = row[idx]; if (!n) return;
    feedback.innerHTML = `💡 It's on the <b>${describe(n)}</b>.`;
    if (st.sound) piano(midiOf(n.dn, n.acc), 0, 0.8, 0.6);
  });
  $('sr-skip').addEventListener('click', () => newRow());
  $('sr-reset').addEventListener('click', () => { for (const k of Object.keys(stats)) delete stats[k]; for (const k of Object.keys(best)) delete best[k]; save(); renderWeak(); toast('🧹', 'Stats cleared', null, 1500); });

  function keys(e) {
    const i = LETTERS.indexOf(e.key.toUpperCase());
    if (i >= 0 && e.key.length === 1) { audio(); answer({ letter: i }); return true; }
    if (e.key === '?') { $('sr-hint').click(); return true; }
    return false;
  }

  mnemEl.innerHTML = st.clef === 'grand' ? `${MNEMONIC.treble}<br><br>${MNEMONIC.bass}` : MNEMONIC[st.clef];
  modeBtns.forEach((b) => b.classList.toggle('active', b.dataset.mode === st.mode));
  setMode(st.mode);
  renderWeak();
  return {
    stop: () => { endChallenge(false); if (st.mode === 'challenge') setMode('challenge'); if (micOn) toggleMic(); },
    toggle: () => {},
    keys,
  };
}
