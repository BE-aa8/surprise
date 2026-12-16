// Theory quiz: flash-card drills on key signatures, intervals, chord spelling, scale
// degrees, relative keys and chord functions. Missed questions come back soon after.
import { CHORDS, pc, keyChords, chordSymbol } from './theory.js';
import { spellScale } from './scalefinder.js';
import { createPiano } from './instruments.js';
import { piano } from './synth.js';
import { listenMidi, midiButton } from './midiin.js';
import { audio } from '../audio.js';
import { store, toast } from '../utils.js';

const LET = ['C', 'D', 'E', 'F', 'G', 'A', 'B'], NAT = [0, 2, 4, 5, 7, 9, 11];
const ACC = { '-2': '𝄫', '-1': '♭', 0: '', 1: '♯', 2: '𝄪' };
const name = (l, a) => LET[l] + ACC[a];
const pcOf = (l, a) => pc(NAT[l] + a);
const SHARP_KEYS = [['C', 'A'], ['G', 'E'], ['D', 'B'], ['A', 'F♯'], ['E', 'C♯'], ['B', 'G♯'], ['F♯', 'D♯'], ['C♯', 'A♯']];
const FLAT_KEYS = [['C', 'A'], ['F', 'D'], ['B♭', 'G'], ['E♭', 'C'], ['A♭', 'F'], ['D♭', 'B♭'], ['G♭', 'E♭'], ['C♭', 'A♭']];
const INTERVALS = [['minor 2nd', 1, 1], ['major 2nd', 1, 2], ['minor 3rd', 2, 3], ['major 3rd', 2, 4], ['perfect 4th', 3, 5], ['augmented 4th', 3, 6], ['diminished 5th', 4, 6], ['perfect 5th', 4, 7], ['minor 6th', 5, 8], ['major 6th', 5, 9], ['minor 7th', 6, 10], ['major 7th', 6, 11], ['octave', 7, 12]];
const QCHORDS = ['maj', 'min', 'dim', 'aug', 'dom7', 'maj7', 'm7', 'm7b5', 'dim7', 'sus4', 'sus2', 'six'];
// common key roots as [letter, accidental]
const ROOTS = [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0], [5, 0], [6, 0], [6, -1], [2, -1], [5, -1], [1, -1], [3, 1], [0, 1], [4, -1]];
const CATS = { keysig: '🎼 Key signatures', interval: '↔️ Intervals', chord: '🧱 Chord spelling', degree: '🔢 Scale degrees', relative: '👯 Relative keys', func: '🎛️ Chord functions' };
const rnd = (a) => a[Math.floor(Math.random() * a.length)];
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

/** Spell a chord on root [l, a]: one letter per stacked third. */
function spellChord(l, a, type) {
  const iv = CHORDS[type].iv;
  const letterSteps = { 0: 0, 1: 1, 2: 1, 3: 2, 4: 2, 5: 3, 6: 4, 7: 4, 8: 4, 9: type === 'dim7' ? 6 : 5, 10: 6, 11: 6, 14: 1, 17: 3, 21: 5 };
  const fix = { aug: { 8: 4 }, dim: { 6: 4 }, m7b5: { 6: 4 }, dim7: { 6: 4 }, sus2: { 2: 1 }, sus4: { 5: 3 } }[type] || {};
  return iv.map((s) => {
    const ls = fix[s] ?? letterSteps[s]; const L = (l + ls) % 7;
    let d = pc(NAT[l] + a + s - NAT[L]); if (d > 6) d -= 12;
    return name(L, d);
  });
}

export function initQuiz() {
  const $ = (id) => document.getElementById(id);
  const catsEl = $('qz-cats'), qEl = $('qz-q'), sub = $('qz-sub'), opts = $('qz-opts'), fb = $('qz-fb'), svg = $('qz-svg'), scoreEl = $('qz-score'), statsEl = $('qz-stats'), pianoWrap = $('qz-piano-wrap');
  const st = Object.assign({ cats: Object.keys(CATS), stats: {} }, store.get('quiz', {}));
  const save = () => store.set('quiz', st);
  let q = null, locked = false, session = { right: 0, n: 0, streak: 0 }, retry = [], since = 0, played = new Set();

  for (const [k, n] of Object.entries(CATS)) {
    const b = document.createElement('button'); b.className = 'chip'; b.dataset.k = k; b.textContent = n;
    b.addEventListener('click', () => { st.cats = st.cats.includes(k) ? st.cats.filter((x) => x !== k) : [...st.cats, k]; if (!st.cats.length) st.cats = [k]; save(); paintCats(); next(); });
    catsEl.appendChild(b);
  }
  const paintCats = () => [...catsEl.children].forEach((b) => b.classList.toggle('active', st.cats.includes(b.dataset.k)));

  // ---------- question makers ----------
  function mkKeysig() {
    const sharp = Math.random() < 0.5, n = 1 + Math.floor(Math.random() * 7), minor = Math.random() < 0.3;
    const keys = sharp ? SHARP_KEYS : FLAT_KEYS;
    const answer = `${keys[n][minor ? 1 : 0]} ${minor ? 'minor' : 'major'}`;
    const pool = [...SHARP_KEYS, ...FLAT_KEYS].map((k) => `${k[minor ? 1 : 0]} ${minor ? 'minor' : 'major'}`).filter((x, i, a) => a.indexOf(x) === i && x !== answer);
    // tempting wrong answers: neighbours by count, and the other accidental type with the same count
    const near = [keys[n - 1], keys[Math.min(7, n + 1)], (sharp ? FLAT_KEYS : SHARP_KEYS)[n]].map((k) => `${k[minor ? 1 : 0]} ${minor ? 'minor' : 'major'}`).filter((x) => x !== answer);
    return { cat: 'keysig', id: `ks${sharp ? '#' : 'b'}${n}${minor ? 'm' : ''}`, prompt: `Which ${minor ? 'minor' : 'major'} key has this signature?`, sub: `${n} ${sharp ? 'sharp' : 'flat'}${n > 1 ? 's' : ''}`, staff: { sharp, n }, answer, options: choices(answer, [...new Set(near)], pool) };
  }
  function mkInterval() {
    for (;;) {
      const [l, a] = rnd(ROOTS), [iname, ls, semis] = rnd(INTERVALS);
      const L = (l + ls) % 7; let d = pc(NAT[l] + a + semis - NAT[L]); if (d > 6) d -= 12;
      if (Math.abs(d) > 1) continue;
      const lo = name(l, a), hi = name(L, d);
      return { cat: 'interval', id: `iv${lo}${iname}`, prompt: `What interval is <b>${lo}</b> up to <b>${hi}</b>?`, sub: 'Count the letter names first, then the half steps.', answer: iname, options: choices(iname, INTERVALS.filter((x) => Math.abs(x[2] - semis) <= 2 && x[0] !== iname).map((x) => x[0]), INTERVALS.map((x) => x[0])), play: [60 + pcOf(l, a), 60 + pcOf(l, a) + semis] };
    }
  }
  function mkChord() {
    const [l, a] = rnd(ROOTS), type = rnd(QCHORDS);
    const notes = spellChord(l, a, type);
    if (notes.some((n) => /[𝄫𝄪]/u.test(n))) return mkChord();
    const sym = name(l, a) + CHORDS[type].sym;
    const answer = notes.join(' – ');
    const near = QCHORDS.filter((t) => t !== type && CHORDS[t].iv.length === CHORDS[type].iv.length).map((t) => spellChord(l, a, t)).filter((n) => !n.some((x) => /[𝄫𝄪]/u.test(x))).map((n) => n.join(' – '));
    return { cat: 'chord', id: `ch${sym}`, prompt: `Spell <b>${sym}</b>`, sub: 'Pick the notes, or play them on the piano below (any octave).', answer, options: choices(answer, near, near), pcs: new Set(notes.map((n) => pcOf(LET.indexOf(n[0]), { '♭': -1, '♯': 1 }[n[1]] || 0))), play: CHORDS[type].iv.map((s) => 60 + pcOf(l, a) + s) };
  }
  function mkDegree() {
    const [l, a] = rnd(ROOTS), minor = Math.random() < 0.35, deg = 1 + Math.floor(Math.random() * 6);
    const sp = spellScale(pcOf(l, a), minor ? 'minor' : 'major');
    if (sp[0] !== name(l, a)) return mkDegree();
    const answer = sp[deg];
    const ord = ['', '2nd', '3rd', '4th', '5th', '6th', '7th'][deg];
    const pool = LET.flatMap((x) => [x, x + '♭', x + '♯']).filter((x) => x !== answer);
    const near = [sp[deg - 1], sp[(deg + 1) % 7], answer.length > 1 ? answer[0] : answer + (answer === 'B' || answer === 'E' ? '♭' : '♯')].filter((x) => x && x !== answer);
    return { cat: 'degree', id: `dg${sp[0]}${minor}${deg}`, prompt: `What is the <b>${ord}</b> note of <b>${sp[0]} ${minor ? 'minor' : 'major'}</b>?`, sub: minor ? 'Natural minor: W H W W H W W' : 'Major: W W H W W W H', answer, options: choices(answer, near, pool) };
  }
  function mkRelative() {
    const toMinor = Math.random() < 0.5, idx = Math.floor(Math.random() * 8), sharp = Math.random() < 0.5;
    const k = (sharp ? SHARP_KEYS : FLAT_KEYS)[idx];
    const from = toMinor ? `${k[0]} major` : `${k[1]} minor`, answer = toMinor ? `${k[1]} minor` : `${k[0]} major`;
    const all = [...SHARP_KEYS, ...FLAT_KEYS].map((x) => (toMinor ? `${x[1]} minor` : `${x[0]} major`));
    return { cat: 'relative', id: `rl${from}`, prompt: `What is the relative ${toMinor ? 'minor' : 'major'} of <b>${from}</b>?`, sub: toMinor ? 'Same key signature, starting on the 6th degree.' : 'Same key signature, starting on the 3rd degree.', answer, options: choices(answer, [], all) };
  }
  function mkFunc() {
    const [l, a] = rnd(ROOTS), root = pcOf(l, a), minor = Math.random() < 0.3;
    const kc = keyChords(root, minor ? 'minor' : 'major').filter((c) => c.diatonic);
    const sp = spellScale(root, minor ? 'minor' : 'major');
    if (sp[0] !== name(l, a)) return mkFunc();
    const c = rnd(kc);
    const sym = (x) => sp[x.deg] + CHORDS[x.type].sym;
    const answer = sym(c);
    return { cat: 'func', id: `fn${sp[0]}${minor}${c.roman}`, prompt: `In <b>${sp[0]} ${minor ? 'minor' : 'major'}</b>, which chord is <b>${c.roman}</b>?`, sub: 'Upper-case numerals are major, lower-case minor, ° diminished.', answer, options: choices(answer, kc.filter((x) => x !== c).map(sym), kc.map(sym)), play: CHORDS[c.type].iv.map((s) => 60 + pc(c.root) + s) };
  }
  function choices(answer, near, pool) {
    const out = new Set([answer]);
    for (const x of shuffle([...near])) { if (out.size >= 3) break; if (x !== answer) out.add(x); }
    for (const x of shuffle([...pool])) { if (out.size >= 4) break; if (x !== answer) out.add(x); }
    return shuffle([...out]);
  }
  const MAKERS = { keysig: mkKeysig, interval: mkInterval, chord: mkChord, degree: mkDegree, relative: mkRelative, func: mkFunc };

  // ---------- staff ----------
  function drawStaff(s) {
    if (!s) { svg.hidden = true; return; }
    svg.hidden = false;
    const S = 14, top = 30, x0 = 20, W = 120 + s.n * 16 + 40;
    let h = '';
    for (let i = 0; i < 5; i++) h += `<line x1="${x0}" x2="${W - 10}" y1="${top + i * S}" y2="${top + i * S}" class="qz-line"/>`;
    // treble clef (same drawing as Sight Reading)
    const u = S, X = x0 + 22, yG = top + 3 * S, p = (a, b) => `${X + a * u},${yG + b * u}`;
    h += `<path class="qz-clef" d="M${p(0.2, 0.25)} C${p(0.2, -0.6)} ${p(-0.95, -0.55)} ${p(-0.95, 0.35)} C${p(-0.95, 1.35)} ${p(1.15, 1.35)} ${p(1.15, 0.05)} C${p(1.15, -1.1)} ${p(-0.25, -1.6)} ${p(-0.25, -2.5)} C${p(-0.25, -3.5)} ${p(0.75, -4.1)} ${p(0.65, -4.7)} C${p(0.55, -5.3)} ${p(-0.6, -4.5)} ${p(-0.45, -3.4)} L${p(0.35, 2.7)} C${p(0.45, 3.45)} ${p(-0.45, 3.75)} ${p(-0.6, 3.05)}"/><circle cx="${X - 0.32 * u}" cy="${yG + 3 * u}" r="${0.34 * u}" class="qz-dot"/>`;
    const DN = s.sharp ? [38, 35, 39, 36, 33, 37, 34] : [34, 37, 33, 36, 32, 35, 31];
    for (let i = 0; i < s.n; i++) {
      const y = top + ((38 - DN[i]) * S) / 2;
      h += `<text x="${x0 + 60 + i * 16}" y="${y + (s.sharp ? 6 : 4)}" class="qz-acc">${s.sharp ? '♯' : '♭'}</text>`;
    }
    svg.setAttribute('viewBox', `0 0 ${W} ${top * 2 + 4 * S}`);
    svg.style.maxWidth = `${W * 2}px`;
    svg.innerHTML = h;
  }

  // ---------- flow ----------
  function next() {
    locked = false; fb.textContent = ''; fb.className = 'qz-fb'; played.clear(); pianoUI.mark(new Map());
    since++;
    const due = retry.findIndex((r) => since - r.at >= 3 && st.cats.includes(r.q.cat));
    if (due >= 0) { q = retry.splice(due, 1)[0].q; q.again = true; q.options = shuffle([...q.options]); }
    else {
      // favour the categories with the lowest accuracy
      const w = st.cats.map((c) => { const s = st.stats[c]; return [c, s ? 1.4 - s.r / Math.max(1, s.n) : 1.2]; });
      let r = Math.random() * w.reduce((a, x) => a + x[1], 0), cat = w[0][0];
      for (const [c, x] of w) { r -= x; if (r <= 0) { cat = c; break; } }
      q = MAKERS[cat]();
    }
    qEl.innerHTML = (q.again ? '<span class="qz-again">🔁 again</span> ' : '') + q.prompt;
    sub.textContent = q.sub || '';
    drawStaff(q.staff);
    pianoWrap.hidden = q.cat !== 'chord';
    opts.innerHTML = '';
    q.options.forEach((o, i) => {
      const b = document.createElement('button'); b.className = 'btn qz-opt'; b.innerHTML = `<kbd>${i + 1}</kbd> ${o}`;
      b.addEventListener('click', () => answer(o, b));
      opts.appendChild(b);
    });
  }
  function answer(o, btn) {
    if (locked) return;
    locked = true;
    const ok = o === q.answer;
    const s = st.stats[q.cat] ||= { r: 0, n: 0 }; s.n++; if (ok) s.r++; save();
    session.n++; if (ok) { session.right++; session.streak++; } else session.streak = 0;
    if (!ok) retry.push({ q, at: since });
    [...opts.children].forEach((b) => { const t = b.textContent.replace(/^\d\s/, ''); if (t === q.answer) b.classList.add('good'); else if (b === btn) b.classList.add('bad'); });
    fb.innerHTML = ok ? rnd(['✓ Correct!', '✓ Yes!', '✓ Nice!', '✓ Exactly.']) + (session.streak >= 5 ? ` 🔥 ${session.streak} in a row` : '') : `✗ It's <b>${q.answer}</b>. It'll come back in a moment.`;
    fb.className = `qz-fb ${ok ? 'good' : 'bad'}`;
    if (q.play) { audio(); q.play.forEach((m, i) => piano(m, audio().currentTime + (q.cat === 'interval' ? i * 0.45 : i * 0.03), 1.2, 0.7)); }
    renderScore();
    setTimeout(next, ok ? 1100 : 2600);
  }
  function renderScore() {
    scoreEl.textContent = session.n ? `${session.right}/${session.n} this session` : '';
    statsEl.innerHTML = Object.entries(CATS).map(([k, n]) => { const s = st.stats[k]; const p = s?.n ? Math.round((s.r / s.n) * 100) : null; return `<div class="lg-bar"><span>${n}</span><div><i style="width:${p ?? 0}%"></i></div><b>${p == null ? '–' : p + '%'}</b></div>`; }).join('');
  }

  // chord questions can be answered on the piano or a MIDI keyboard
  function pressPc(m) {
    if (!q || q.cat !== 'chord' || locked) return;
    played.add(pc(m));
    const marks = new Map(); for (const [k] of pianoUI.keys) if (played.has(pc(k))) marks.set(k, { cls: q.pcs.has(pc(k)) ? 'sel' : 'hl' });
    pianoUI.mark(marks);
    if ([...played].some((p) => !q.pcs.has(p))) { answer('__wrong__', null); return; }
    if (played.size === q.pcs.size) answer(q.answer, [...opts.children].find((b) => b.textContent.includes(q.answer)));
  }
  const pianoUI = createPiano($('qz-piano'), { lo: 48, hi: 83, onPress: pressPc });
  listenMidi((e) => { if (e.type === 'on' && pianoWrap.offsetParent) { piano(e.note, 0, 1, e.vel); pressPc(e.note); } });
  midiButton($('qz-midi'));
  $('qz-skip').addEventListener('click', next);
  $('qz-reset').addEventListener('click', () => { st.stats = {}; save(); renderScore(); toast('🧹', 'Quiz stats cleared', null, 1400); });
  paintCats(); renderScore(); next();
  return {
    stop() {},
    toggle() { next(); },
    keys(e) { const i = Number(e.key) - 1; if (i >= 0 && i < 4 && opts.children[i]) { opts.children[i].click(); return true; } return false; },
  };
}
