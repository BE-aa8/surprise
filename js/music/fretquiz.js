// Fretboard trainer: learn every note on the neck. Two drills ("name that note" and
// "find the note") with an accuracy heatmap that remembers where you struggle.
import { TUNINGS } from './instruments.js';
import { noteName, pc, midiName } from './theory.js';
import { piano, pluck } from './synth.js';
import { audio } from '../audio.js';
import { store, toast } from '../utils.js';

const NAMES = ['C', 'C♯/D♭', 'D', 'D♯/E♭', 'E', 'F', 'F♯/G♭', 'G', 'G♯/A♭', 'A', 'A♯/B♭', 'B'];
const NATURALS = [0, 2, 4, 5, 7, 9, 11];
const FT = ['standard', 'dropD', 'dadgad', 'openG', 'bass', 'ukulele'];

export function initFretQuiz() {
  const $ = (id) => document.getElementById(id);
  const svg = $('fq-svg'), prompt = $('fq-prompt'), answers = $('fq-answers'), feedback = $('fq-feedback');
  const modeEl = $('fq-mode'), tuningSel = $('fq-tuning'), fromIn = $('fq-from'), toIn = $('fq-to'), rangeLabel = $('fq-range-label');
  const naturalsIn = $('fq-naturals'), stringsEl = $('fq-strings'), heatIn = $('fq-heat'), scoreEl = $('fq-score'), streakEl = $('fq-streak');

  const st = Object.assign({ mode: 'name', tuning: 'standard', from: 0, to: 12, naturals: true, strings: null, heat: false }, store.get('fretquiz', {}));
  const stats = store.get('fretquizStats', {}); // "tuning:string:fret" → [right, tries]
  const save = () => { store.set('fretquiz', st); store.set('fretquizStats', stats); };

  for (const t of FT) { const o = document.createElement('option'); o.value = t; o.textContent = TUNINGS[t].name; tuningSel.appendChild(o); }
  tuningSel.value = st.tuning; fromIn.value = st.from; toIn.value = st.to; naturalsIn.checked = st.naturals; heatIn.checked = st.heat;
  const tun = () => TUNINGS[st.tuning].notes;
  if (!st.strings || st.strings.length !== tun().length) st.strings = tun().map(() => true);

  let q = null, score = 0, tries = 0, streak = 0, locked = false, found = new Set();

  // ---------- drawing ----------
  const FRETS = 15;
  function geometry() {
    const W = 920, n = tun().length, top = 26, gap = n > 4 ? 30 : 36, H = top + gap * (n - 1) + 40, nut = 54;
    // frets get narrower up the neck, like the real thing
    const xs = [nut]; const scale = (W - nut - 10) / (1 - Math.pow(2, -FRETS / 12));
    for (let f = 1; f <= FRETS; f++) xs.push(nut + scale * (1 - Math.pow(2, -f / 12)));
    return { W, H, top, gap, nut, xs, n };
  }
  const key = (s, f) => `${st.tuning}:${s}:${f}`;
  function draw() {
    const g = geometry();
    const strY = (s) => g.top + (g.n - 1 - s) * g.gap; // string 0 (lowest) at the bottom, like tab
    const fretX = (f) => (f === 0 ? g.nut - 22 : (g.xs[f - 1] + g.xs[f]) / 2);
    let h = `<rect x="${g.nut}" y="${g.top - 12}" width="${g.xs[FRETS] - g.nut}" height="${g.gap * (g.n - 1) + 24}" rx="6" class="fq-wood"/>`;
    // range shading
    if (st.from > 0) h += `<rect x="${g.nut}" y="${g.top - 12}" width="${g.xs[st.from - 1 >= 0 ? st.from - 1 : 0] - g.nut + (st.from > 1 ? 0 : 0)}" height="${g.gap * (g.n - 1) + 24}" class="fq-out"/>`;
    if (st.to < FRETS) h += `<rect x="${g.xs[st.to]}" y="${g.top - 12}" width="${g.xs[FRETS] - g.xs[st.to]}" height="${g.gap * (g.n - 1) + 24}" class="fq-out"/>`;
    // inlays
    for (const f of [3, 5, 7, 9, 15]) h += `<circle cx="${fretX(f)}" cy="${g.top + g.gap * (g.n - 1) / 2}" r="6" class="fq-inlay"/>`;
    h += `<circle cx="${fretX(12)}" cy="${g.top + g.gap * (g.n - 1) / 2 - g.gap}" r="6" class="fq-inlay"/><circle cx="${fretX(12)}" cy="${g.top + g.gap * (g.n - 1) / 2 + g.gap}" r="6" class="fq-inlay"/>`;
    // frets
    h += `<rect x="${g.nut - 4}" y="${g.top - 12}" width="6" height="${g.gap * (g.n - 1) + 24}" class="fq-nut"/>`;
    for (let f = 1; f <= FRETS; f++) {
      h += `<line x1="${g.xs[f]}" x2="${g.xs[f]}" y1="${g.top - 12}" y2="${g.top + g.gap * (g.n - 1) + 12}" class="fq-fret"/>`;
      if ([1, 3, 5, 7, 9, 12, 15].includes(f)) h += `<text x="${fretX(f)}" y="${g.H - 6}" class="fq-num">${f}</text>`;
    }
    // heatmap
    if (st.heat) {
      for (let s = 0; s < g.n; s++) for (let f = 0; f <= FRETS; f++) {
        const r = stats[key(s, f)]; if (!r || !r[1]) continue;
        const acc = r[0] / r[1];
        const col = acc > 0.85 ? '#5ef2a0' : acc > 0.6 ? '#ffd36e' : '#ff6b8b';
        h += `<rect x="${fretX(f) - 15}" y="${strY(s) - 11}" width="30" height="22" rx="6" fill="${col}" opacity="${0.25 + Math.min(1, r[1] / 6) * 0.45}"><title>${Math.round(acc * 100)}% of ${r[1]}</title></rect>`;
      }
    }
    // strings (thicker for lower)
    for (let s = 0; s < g.n; s++) {
      const on = st.strings[s];
      h += `<line x1="${g.nut - 40}" x2="${g.xs[FRETS]}" y1="${strY(s)}" y2="${strY(s)}" class="fq-str${on ? '' : ' off'}" stroke-width="${1 + (g.n - s) * 0.35}"/>`;
      h += `<text x="12" y="${strY(s) + 4}" class="fq-sname${on ? '' : ' off'}">${noteName(tun()[s])}</text>`;
    }
    // hit targets
    for (let s = 0; s < g.n; s++) for (let f = 0; f <= FRETS; f++) {
      h += `<rect x="${fretX(f) - 16}" y="${strY(s) - 13}" width="32" height="26" class="fq-hit" data-s="${s}" data-f="${f}"/>`;
    }
    // question / found markers
    if (q && st.mode === 'name') h += `<circle cx="${fretX(q.f)}" cy="${strY(q.s)}" r="12" class="fq-q"/><text x="${fretX(q.f)}" y="${strY(q.s) + 4}" class="fq-qt">?</text>`;
    for (const k of found) { const [s, f] = k.split(':').map(Number); h += `<circle cx="${fretX(f)}" cy="${strY(s)}" r="12" class="fq-found"/><text x="${fretX(f)}" y="${strY(s) + 4}" class="fq-qt dark">${noteName(q.pc, flat())}</text>`; }
    if (q?.reveal) for (const [s, f] of q.reveal) h += `<circle cx="${fretX(f)}" cy="${strY(s)}" r="12" class="fq-miss"/><text x="${fretX(f)}" y="${strY(s) + 4}" class="fq-qt">${noteName(q.pc, flat())}</text>`;
    if (q?.wrong) h += `<circle cx="${fretX(q.wrong[1])}" cy="${strY(q.wrong[0])}" r="12" class="fq-wrong"/>`;
    svg.setAttribute('viewBox', `0 0 ${g.W} ${g.H}`);
    svg.innerHTML = h;
  }
  let flatPref = false;
  const flat = () => flatPref;

  // ---------- questions ----------
  function positions(p) {
    const out = [];
    tun().forEach((open, s) => { if (!st.strings[s]) return; for (let f = st.from; f <= st.to; f++) if (pc(open + f) === p) out.push([s, f]); });
    return out;
  }
  function weightOf(s, f) { const r = stats[key(s, f)]; if (!r) return 2; return 1 + (1 - r[0] / r[1]) * 4; }
  function next() {
    locked = false; found = new Set(); feedback.textContent = ''; feedback.className = 'fq-feedback';
    flatPref = Math.random() < 0.4;
    if (st.mode === 'name') {
      // pick a position, favouring the ones you get wrong
      const pool = [];
      tun().forEach((open, s) => { if (!st.strings[s]) return; for (let f = st.from; f <= st.to; f++) { if (st.naturals && !NATURALS.includes(pc(open + f))) continue; pool.push([s, f, weightOf(s, f)]); } });
      if (!pool.length) { prompt.textContent = 'Pick at least one string and a fret range.'; q = null; draw(); return; }
      let r = Math.random() * pool.reduce((a, x) => a + x[2], 0); let pickd = pool[0];
      for (const x of pool) { r -= x[2]; if (r <= 0) { pickd = x; break; } }
      if (q && pool.length > 1 && q.s === pickd[0] && q.f === pickd[1]) return next();
      const [s, f] = pickd; q = { s, f, pc: pc(tun()[s] + f), midi: tun()[s] + f };
      prompt.innerHTML = `What note is this? <small>string ${noteName(tun()[s])}, fret ${f}</small>`;
      renderAnswers();
    } else {
      const choices = (st.naturals ? NATURALS : [...Array(12).keys()]).filter((p) => positions(p).length);
      if (!choices.length) { prompt.textContent = 'Pick at least one string and a fret range.'; q = null; draw(); return; }
      let p; do { p = choices[Math.floor(Math.random() * choices.length)]; } while (q && choices.length > 1 && p === q.pc);
      q = { pc: p, targets: positions(p) };
      prompt.innerHTML = `Find every <b>${noteName(p, flat())}</b> <small>${q.targets.length} on the selected strings, frets ${st.from}–${st.to}</small>`;
      answers.innerHTML = '<button class="btn small ghost" id="fq-giveup">Show me</button>';
      $('fq-giveup').addEventListener('click', () => { q.reveal = q.targets.filter(([s, f]) => !found.has(`${s}:${f}`)); q.targets.forEach(([s, f]) => record(s, f, false)); tries++; streak = 0; renderScore(); draw(); setTimeout(next, 1800); });
    }
    draw();
  }
  function renderAnswers() {
    answers.innerHTML = '';
    const list = st.naturals ? NATURALS : [...Array(12).keys()];
    for (const p of list) {
      const b = document.createElement('button'); b.className = 'btn small fq-ans';
      b.textContent = st.naturals ? noteName(p) : NAMES[p]; b.dataset.pc = p;
      b.addEventListener('click', () => answerName(p, b));
      answers.appendChild(b);
    }
  }
  function record(s, f, ok) { const k = key(s, f); const r = stats[k] || [0, 0]; r[1]++; if (ok) r[0]++; stats[k] = r; save(); }
  function answerName(p, btn) {
    if (!q || locked) return;
    audio();
    const ok = p === q.pc;
    record(q.s, q.f, ok); tries++;
    pluck(q.midi + 12 * (st.tuning === 'bass' ? 1 : 0), 0, 0.8, 1.4);
    if (ok) {
      score++; streak++; locked = true;
      feedback.textContent = pickPraise(); feedback.className = 'fq-feedback good';
      btn?.classList.add('good');
      setTimeout(next, 650);
    } else {
      streak = 0; locked = true;
      feedback.textContent = `That was ${noteName(q.pc, flat())} (${midiName(q.midi, flat())}).`; feedback.className = 'fq-feedback bad';
      btn?.classList.add('bad');
      [...answers.children].find((b) => Number(b.dataset.pc) === q.pc)?.classList.add('good');
      setTimeout(next, 1500);
    }
    renderScore();
  }
  function answerFind(s, f) {
    if (!q || locked) return;
    audio();
    const m = tun()[s] + f;
    pluck(m + (st.tuning === 'bass' ? 12 : 0), 0, 0.8, 1.2);
    const k = `${s}:${f}`;
    if (found.has(k)) return;
    if (!st.strings[s] || f < st.from || f > st.to) { feedback.textContent = 'Outside the selected strings or frets.'; feedback.className = 'fq-feedback'; return; }
    if (pc(m) === q.pc) {
      found.add(k); record(s, f, true);
      if (found.size === q.targets.length) {
        tries++; score++; streak++; locked = true;
        feedback.textContent = `All ${found.size} found! ${pickPraise()}`; feedback.className = 'fq-feedback good';
        renderScore(); draw(); setTimeout(next, 900); return;
      }
      feedback.textContent = `${found.size} of ${q.targets.length}`; feedback.className = 'fq-feedback good';
    } else {
      record(s, f, false); streak = 0; q.wrong = [s, f];
      feedback.textContent = `That's ${noteName(m, flat())}. Keep looking for ${noteName(q.pc, flat())}.`; feedback.className = 'fq-feedback bad';
      renderScore(); setTimeout(() => { if (q) { q.wrong = null; draw(); } }, 700);
    }
    draw();
  }
  const pickPraise = () => ['Nice!', 'Yes!', 'Correct!', 'You got it!', 'Spot on!'][Math.floor(Math.random() * 5)];
  function renderScore() {
    scoreEl.textContent = tries ? `${score}/${tries} · ${Math.round((score / tries) * 100)}%` : '–';
    streakEl.textContent = streak >= 3 ? `🔥 ${streak} in a row` : '';
  }

  svg.addEventListener('pointerdown', (e) => {
    const t = e.target.closest('.fq-hit'); if (!t) return;
    const s = Number(t.dataset.s), f = Number(t.dataset.f);
    if (st.mode === 'find') answerFind(s, f);
    else { audio(); pluck(tun()[s] + f + (st.tuning === 'bass' ? 12 : 0), 0, 0.7, 1.2); }
  });

  // ---------- settings ----------
  function renderStrings() {
    stringsEl.innerHTML = '';
    tun().forEach((open, s) => {
      const b = document.createElement('button'); b.className = 'chip' + (st.strings[s] ? ' active' : '');
      b.textContent = `${noteName(open)}${s === 0 ? ' (low)' : s === tun().length - 1 ? ' (high)' : ''}`;
      b.addEventListener('click', () => { st.strings[s] = !st.strings[s]; if (!st.strings.some(Boolean)) st.strings[s] = true; save(); renderStrings(); next(); });
      stringsEl.appendChild(b);
    });
  }
  const paintMode = () => [...modeEl.children].forEach((b) => b.classList.toggle('active', b.dataset.mode === st.mode));
  modeEl.addEventListener('click', (e) => { const b = e.target.closest('[data-mode]'); if (!b) return; st.mode = b.dataset.mode; save(); paintMode(); next(); });
  tuningSel.addEventListener('change', () => { st.tuning = tuningSel.value; st.strings = tun().map(() => true); save(); renderStrings(); next(); });
  const onRange = () => {
    let a = Number(fromIn.value), b = Number(toIn.value);
    if (a > b - 2) { if (document.activeElement === fromIn) a = b - 2; else b = a + 2; fromIn.value = a; toIn.value = b; }
    st.from = a; st.to = b; rangeLabel.textContent = `${a}–${b}`; save();
  };
  fromIn.addEventListener('input', () => { onRange(); draw(); });
  toIn.addEventListener('input', () => { onRange(); draw(); });
  fromIn.addEventListener('change', next); toIn.addEventListener('change', next);
  naturalsIn.addEventListener('change', () => { st.naturals = naturalsIn.checked; save(); next(); });
  heatIn.addEventListener('change', () => { st.heat = heatIn.checked; save(); draw(); });
  $('fq-reset').addEventListener('click', () => { for (const k of Object.keys(stats)) if (k.startsWith(st.tuning + ':')) delete stats[k]; save(); draw(); toast('🧹', 'Heatmap cleared for this tuning', null, 1500); });
  $('fq-skip').addEventListener('click', next);

  paintMode(); renderStrings(); onRange(); renderScore(); next();
  return {
    stop() {},
    toggle() { next(); },
    keys(e) {
      if (st.mode !== 'name' || !q) return false;
      const k = e.key.toUpperCase();
      const idx = ['C', 'D', 'E', 'F', 'G', 'A', 'B'].indexOf(k);
      if (idx < 0 || e.metaKey || e.ctrlKey) return false;
      let p = NATURALS[idx];
      if (!st.naturals && e.shiftKey) p = pc(p + 1);
      answerName(p, [...answers.children].find((b) => Number(b.dataset.pc) === p));
      return true;
    },
  };
}
