// Rhythm trainer: read a rhythm in notation, hear it, then tap it back.
// Every tap is matched to a note and graded to the millisecond.
import { audio } from '../audio.js';
import { click, drum } from './synth.js';
import { store, toast } from '../utils.js';
import { celebrate } from '../fx.js';

const NS = 'http://www.w3.org/2000/svg';
// A cell fills `beats` beats. Events: [onset, duration, isRest]. `tup` = triplet.
const CELLS = {
  q: { beats: 1, ev: [[0, 1]], lvl: 1 },
  h: { beats: 2, ev: [[0, 2]], lvl: 1 },
  qr: { beats: 1, ev: [[0, 1, 1]], lvl: 1 },
  ee: { beats: 1, ev: [[0, 0.5], [0.5, 0.5]], lvl: 1 },
  e_er: { beats: 1, ev: [[0, 0.5], [0.5, 0.5, 1]], lvl: 2 },
  er_e: { beats: 1, ev: [[0, 0.5, 1], [0.5, 0.5]], lvl: 2 },
  dq_e: { beats: 2, ev: [[0, 1.5], [1.5, 0.5]], lvl: 2 },
  ssss: { beats: 1, ev: [[0, 0.25], [0.25, 0.25], [0.5, 0.25], [0.75, 0.25]], lvl: 3 },
  e_ss: { beats: 1, ev: [[0, 0.5], [0.5, 0.25], [0.75, 0.25]], lvl: 3 },
  ss_e: { beats: 1, ev: [[0, 0.25], [0.25, 0.25], [0.5, 0.5]], lvl: 3 },
  e_q_e: { beats: 2, ev: [[0, 0.5], [0.5, 1], [1.5, 0.5]], lvl: 3 },
  trip: { beats: 1, ev: [[0, 1 / 3], [1 / 3, 1 / 3], [2 / 3, 1 / 3]], tup: true, lvl: 4 },
  de_s: { beats: 1, ev: [[0, 0.75], [0.75, 0.25]], lvl: 4 },
  s_de: { beats: 1, ev: [[0, 0.25], [0.25, 0.75]], lvl: 5 },
  s_e_s: { beats: 1, ev: [[0, 0.25], [0.25, 0.5], [0.75, 0.25]], lvl: 4 },
  sr_sss: { beats: 1, ev: [[0, 0.25, 1], [0.25, 0.25], [0.5, 0.25], [0.75, 0.25]], lvl: 5 },
  er_ss: { beats: 1, ev: [[0, 0.5, 1], [0.5, 0.25], [0.75, 0.25]], lvl: 5 },
};
const LEVELS = ['', 'Quarters & eighths', 'Rests & dotted notes', 'Sixteenths', 'Triplets & dotted eighths', 'Syncopation & off-beats'];

export function initRhythm() {
  const $ = (id) => document.getElementById(id);
  const svg = $('rh-svg'), levelSel = $('rh-level'), barsSel = $('rh-bars'), bpmIn = $('rh-bpm'), bpmLabel = $('rh-bpm-label');
  const listenBtn = $('rh-listen'), tapBtn = $('rh-tap'), newBtn = $('rh-new'), pad = $('rh-pad'), result = $('rh-result'), statsEl = $('rh-stats');
  const saved = store.get('rhythm', {});
  const st = { level: saved.level ?? 1, bars: saved.bars ?? 1, bpm: saved.bpm ?? 80 };
  const best = saved.best || {};
  const save = () => store.set('rhythm', { ...st, best });

  LEVELS.forEach((n, i) => { if (!i) return; const o = document.createElement('option'); o.value = i; o.textContent = `Level ${i}: ${n}`; levelSel.appendChild(o); });
  levelSel.value = st.level; barsSel.value = st.bars; bpmIn.value = st.bpm; bpmLabel.textContent = st.bpm;
  levelSel.addEventListener('change', () => { st.level = Number(levelSel.value); save(); generate(); });
  barsSel.addEventListener('change', () => { st.bars = Number(barsSel.value); save(); generate(); });
  bpmIn.addEventListener('input', () => { st.bpm = Number(bpmIn.value); bpmLabel.textContent = st.bpm; save(); });

  let rhythm = []; // [{ cell, beat }]
  let notes = []; // [{ t (beats), x, y }]
  let mode = null; // 'listen' | 'tap'
  let T0 = 0, taps = [], endTimer = 0, raf = 0;

  // ---------- generate ----------
  function generate() {
    stopAll();
    const pool = Object.entries(CELLS).filter(([, c]) => c.lvl <= st.level);
    // weight the newest material for this level a bit higher so it actually shows up
    const weighted = pool.flatMap(([k, c]) => Array(c.lvl === st.level ? 3 : c.lvl >= st.level - 1 ? 2 : 1).fill(k));
    let tries = 0;
    do {
      rhythm = [];
      for (let bar = 0; bar < st.bars; bar++) {
        let beat = 0;
        while (beat < 4) {
          const k = weighted[Math.floor(Math.random() * weighted.length)];
          const c = CELLS[k];
          if (beat + c.beats > 4) continue;
          if (c.beats === 2 && beat % 2) continue; // keep 2-beat figures on beats 1 or 3, easier to read
          rhythm.push({ cell: k, beat: bar * 4 + beat });
          beat += c.beats;
        }
      }
      tries++;
      // avoid rhythms that are mostly rests, or that start silent at level 1
    } while (tries < 30 && (countNotes() < st.bars * 2 || (st.level === 1 && rhythm[0].cell === 'qr')));
    draw();
    result.innerHTML = '<p class="muted">Press <b>Listen</b> to hear it, or <b>Tap it</b> to try. Tap with <kbd>Space</kbd>, any key, or the pad.</p>';
  }
  const countNotes = () => rhythm.reduce((a, r) => a + CELLS[r.cell].ev.filter((e) => !e[2]).length, 0);
  const onsets = () => rhythm.flatMap((r) => CELLS[r.cell].ev.filter((e) => !e[2]).map((e) => r.beat + e[0]));

  // ---------- notation ----------
  const el = (tag, a, parent = svg) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); parent.appendChild(e); return e; };
  const Y = 70, STEM = 34;
  function draw(marks = null) {
    svg.innerHTML = '';
    const BW = st.bars === 1 ? 130 : 78; // width per beat
    const X0 = 60;
    const W = X0 + st.bars * 4 * BW + 26, H = 150;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    el('line', { x1: 10, x2: W - 10, y1: Y, y2: Y, class: 'rh-line' });
    // time signature
    el('text', { x: 30, y: Y - 6, class: 'rh-ts' }).textContent = '4';
    el('text', { x: 30, y: Y + 22, class: 'rh-ts' }).textContent = '4';
    for (let b = 1; b <= st.bars; b++) { const x = X0 + b * 4 * BW - 6; el('line', { x1: x, x2: x, y1: Y - 22, y2: Y + 22, class: 'rh-bar' }); }
    el('line', { x1: W - 12, x2: W - 12, y1: Y - 22, y2: Y + 22, class: 'rh-bar thick' });
    // beat guide numbers
    for (let b = 0; b < st.bars * 4; b++) el('text', { x: X0 + b * BW + 8, y: H - 10, class: 'rh-count' }).textContent = String((b % 4) + 1);
    notes = [];
    const xOf = (t) => X0 + t * BW + 8;
    const g = el('g', { class: 'rh-notes' });
    for (const r of rhythm) {
      const c = CELLS[r.cell];
      const ev = c.ev.map(([on, d, rest]) => ({ t: r.beat + on, d, rest: !!rest, x: xOf(r.beat + on) }));
      const sounding = ev.filter((e) => !e.rest);
      const beamed = c.beats === 1 && sounding.length >= 2 && ev.every((e) => e.d < 1);
      for (const e of ev) {
        if (e.rest) { drawRest(g, e.x, e.d); continue; }
        const hollow = e.d >= 2;
        el('ellipse', { cx: e.x, cy: Y, rx: 7.2, ry: 5.2, transform: `rotate(-20 ${e.x} ${Y})`, class: `rh-head${hollow ? ' hollow' : ''}` }, g);
        el('line', { x1: e.x + 6.4, x2: e.x + 6.4, y1: Y - 2, y2: Y - STEM, class: 'rh-stem' }, g);
        if ([1.5, 0.75].includes(e.d)) el('circle', { cx: e.x + 13, cy: Y - 2, r: 2.2, class: 'rh-dot' }, g);
        if (!beamed && e.d < 1) {
          // flags: one for an eighth, two for a sixteenth
          const nFlags = e.d <= 0.25 ? 2 : 1;
          for (let k = 0; k < nFlags; k++) el('path', { d: `M${e.x + 6.4},${Y - STEM + k * 7} q 10,6 8,16`, class: 'rh-flag' }, g);
        }
        notes.push({ t: e.t, x: e.x });
      }
      if (beamed) {
        const sx = sounding.map((e) => e.x + 6.4);
        el('line', { x1: sx[0], x2: sx[sx.length - 1], y1: Y - STEM, y2: Y - STEM, class: 'rh-beam' }, g);
        // second beam for sixteenths: joined between neighbours, else a stub
        sounding.forEach((e, k) => {
          if (e.d > 0.25 || c.tup) return;
          const nxt = sounding[k + 1], prv = sounding[k - 1];
          if (nxt && nxt.d <= 0.25) el('line', { x1: sx[k], x2: sx[k + 1], y1: Y - STEM + 7, y2: Y - STEM + 7, class: 'rh-beam' }, g);
          else if (!(prv && prv.d <= 0.25)) {
            const dir = nxt ? 1 : -1;
            el('line', { x1: sx[k], x2: sx[k] + dir * 10, y1: Y - STEM + 7, y2: Y - STEM + 7, class: 'rh-beam' }, g);
          }
        });
        if (c.tup) el('text', { x: (sx[0] + sx[sx.length - 1]) / 2, y: Y - STEM - 7, class: 'rh-tup' }, g).textContent = '3';
      }
    }
    // playhead + tap marks layer
    el('line', { x1: 0, x2: 0, y1: 18, y2: H - 26, class: 'rh-head-line', id: 'rh-ph' });
    if (marks) drawMarks(marks, xOf);
    layout = { xOf, W };
  }
  let layout = { xOf: (t) => t, W: 100 };
  function drawRest(g, x, d) {
    if (d >= 1) { // quarter rest: a little lightning bolt
      el('path', { d: `M${x - 3},${Y - 16} l7,8 l-6,7 l7,8 q-9,-3 -5,8`, class: 'rh-rest' }, g);
    } else { // eighth / sixteenth rest
      const n = d <= 0.25 ? 2 : 1;
      for (let k = 0; k < n; k++) {
        el('circle', { cx: x - 2 + k * -2, cy: Y - 8 + k * 8, r: 2.6, class: 'rh-dot' }, g);
        el('path', { d: `M${x - 2 + k * -2},${Y - 7 + k * 8} q5,2 8,-2`, class: 'rh-rest thin' }, g);
      }
      el('line', { x1: x + 6, x2: x - 1 - (n - 1) * 3, y1: Y - 10, y2: Y + 8 + (n - 1) * 6, class: 'rh-rest thin' }, g);
    }
  }

  // ---------- audio ----------
  const beatDur = () => 60 / st.bpm;
  const outLat = () => { const ac = audio(); return (ac.outputLatency || 0) + (ac.baseLatency || 0); };
  function stopAll() {
    mode = null; clearTimeout(endTimer); cancelAnimationFrame(raf);
    listenBtn.classList.remove('playing'); tapBtn.classList.remove('playing');
    tapBtn.textContent = '👆 Tap it'; listenBtn.textContent = '👂 Listen';
    pad.classList.remove('live');
  }
  function schedule(withRhythm) {
    const ac = audio();
    const b = beatDur();
    T0 = ac.currentTime + 0.15 + 4 * b; // one bar of count-in
    for (let k = 0; k < 4; k++) click(T0 - (4 - k) * b, k === 0 ? 2 : 1, 'wood', 0.9);
    const total = st.bars * 4;
    for (let k = 0; k < total; k++) click(T0 + k * b, k % 4 === 0 ? 2 : 1, 'click', 0.45);
    if (withRhythm) for (const t of onsets()) drum('rim', T0 + t * b, 0.9), click(T0 + t * b, 1, 'wood', 0.9);
    return T0 + total * b;
  }
  function animate() {
    const ph = svg.querySelector('#rh-ph'); if (!ph) return;
    const ac = audio();
    const t = (ac.currentTime - outLat() - T0) / beatDur();
    const show = t >= -0.05 && t <= st.bars * 4;
    ph.style.display = show ? 'block' : 'none';
    if (show) { const x = layout.xOf(t) - 8; ph.setAttribute('x1', x); ph.setAttribute('x2', x); }
    if (t < 0) result.innerHTML = `<p class="rh-countin">${Math.ceil(-t)}</p>`;
    else if (mode === 'tap' && result.querySelector('.rh-countin')) result.innerHTML = '<p class="rh-go">Tap!</p>';
    else if (mode === 'listen' && result.querySelector('.rh-countin')) result.innerHTML = '<p class="muted">Listen…</p>';
    if (mode) raf = requestAnimationFrame(animate);
  }
  listenBtn.addEventListener('click', () => {
    if (mode === 'listen') { stopAll(); return; }
    stopAll(); draw(); mode = 'listen';
    listenBtn.classList.add('playing'); listenBtn.textContent = '■ Stop';
    const end = schedule(true);
    animate();
    endTimer = setTimeout(() => { stopAll(); result.innerHTML = '<p class="muted">Now press <b>Tap it</b> and play it back.</p>'; }, (end - audio().currentTime + 0.3) * 1000);
  });
  tapBtn.addEventListener('click', startTap);
  function startTap() {
    if (mode === 'tap') { stopAll(); return; }
    stopAll(); draw(); mode = 'tap'; taps = [];
    document.activeElement?.blur?.(); // so Space taps instead of pressing a button
    tapBtn.classList.add('playing'); tapBtn.textContent = '■ Stop';
    pad.classList.add('live');
    const end = schedule(false);
    animate();
    endTimer = setTimeout(grade, (end - audio().currentTime + beatDur() * 0.6) * 1000);
  }
  function tap() {
    if (mode !== 'tap') return;
    const ac = audio();
    const t = ac.currentTime - outLat();
    taps.push(t);
    drum('rim', 0, 0.7);
    pad.classList.add('hit'); clearTimeout(pad._t); pad._t = setTimeout(() => pad.classList.remove('hit'), 90);
    // live feedback: drop a tick where you tapped
    const beat = (t - T0) / beatDur();
    if (beat > -0.6 && beat < st.bars * 4 + 0.6) el('line', { x1: layout.xOf(beat), x2: layout.xOf(beat), y1: Y + 14, y2: Y + 30, class: 'rh-tick live' });
  }
  pad.addEventListener('pointerdown', (e) => { e.preventDefault(); audio(); if (mode === 'tap') tap(); else startTap(); });

  // ---------- grading ----------
  function grade() {
    const b = beatDur();
    const expected = onsets().map((t) => T0 + t * b);
    const used = new Set();
    const res = expected.map((te, k) => {
      // window: half way to the neighbouring notes, at most a quarter of a beat
      const gapPrev = k ? te - expected[k - 1] : b, gapNext = k < expected.length - 1 ? expected[k + 1] - te : b;
      const win = Math.min(b * 0.25, gapPrev / 2, gapNext / 2) + 0.03;
      let best = -1, bestErr = Infinity;
      taps.forEach((tt, j) => { if (used.has(j)) return; const e = tt - te; if (Math.abs(e) < win && Math.abs(e) < Math.abs(bestErr)) { best = j; bestErr = e; } });
      if (best < 0) return { miss: true };
      used.add(best);
      return { err: bestErr };
    });
    const extra = taps.length - used.size;
    const perfectWin = Math.min(0.05, b * 0.12), goodWin = Math.min(0.11, b * 0.25);
    let pts = 0, perfect = 0, good = 0, miss = 0;
    const errs = [];
    res.forEach((r) => {
      if (r.miss) { miss++; return; }
      errs.push(r.err);
      const a = Math.abs(r.err);
      if (a <= perfectWin) { perfect++; pts += 1; r.grade = 'perfect'; } else if (a <= goodWin) { good++; pts += 0.6; r.grade = 'good'; } else { pts += 0.25; r.grade = 'off'; }
    });
    const score = Math.max(0, Math.round(((pts - extra * 0.3) / expected.length) * 100));
    const avg = errs.length ? errs.reduce((a, x) => a + x, 0) / errs.length : 0;
    stopAll();
    draw({ res, taps });
    const key = `${st.level}|${st.bars}`;
    const isBest = score > (best[key]?.score ?? -1);
    const hist = best[key] || { score: 0, tries: 0, sum: 0 };
    hist.tries++; hist.sum += score; if (isBest) hist.score = score;
    best[key] = hist; save();
    const tendency = errs.length < 2 || Math.abs(avg) < 0.012 ? 'Your timing is nicely centred.' : avg < 0 ? `You're rushing a little, about <b>${Math.round(-avg * 1000)} ms early</b> on average.` : `You're dragging a little, about <b>${Math.round(avg * 1000)} ms late</b> on average.`;
    result.innerHTML = `
      <p class="rh-score ${score >= 90 ? 'great' : score >= 70 ? 'ok' : 'low'}">${score}%</p>
      <p>${perfect} perfect · ${good} good · ${res.length - perfect - good - miss} off · ${miss} missed${extra ? ` · ${extra} extra tap${extra > 1 ? 's' : ''}` : ''}</p>
      <p class="muted">${tendency}${isBest && hist.tries > 1 ? ' <b class="ok">New best for this level!</b>' : ''}</p>
      <p>${score >= 90 ? '<button class="btn small" id="rh-next">Next rhythm ⟶</button>' : '<button class="btn small" id="rh-again">↻ Try again</button> <button class="btn small" id="rh-next">New rhythm</button>'}</p>`;
    $('rh-next')?.addEventListener('click', generate);
    $('rh-again')?.addEventListener('click', startTap);
    if (score === 100) celebrate();
    renderStats();
  }
  function drawMarks({ res, taps: tp }, xOf) {
    const b = beatDur();
    const heads = svg.querySelectorAll('.rh-head');
    res.forEach((r, k) => heads[k]?.classList.add(r.miss ? 'miss' : r.grade));
    for (const t of tp) {
      const beat = (t - T0) / b;
      if (beat < -0.6 || beat > st.bars * 4 + 0.6) continue;
      el('line', { x1: xOf(beat), x2: xOf(beat), y1: Y + 14, y2: Y + 30, class: 'rh-tick' });
    }
    // early/late lines from each note to its tap
    res.forEach((r, k) => {
      if (r.miss) return;
      const n = notes[k];
      const dx = (r.err / b) * (xOf(1) - xOf(0));
      el('line', { x1: n.x, x2: n.x + dx, y1: Y + 22, y2: Y + 22, class: `rh-err ${r.grade}` });
    });
  }
  function renderStats() {
    statsEl.innerHTML = '';
    for (let l = 1; l <= 5; l++) for (const bars of [1, 2]) {
      const h = best[`${l}|${bars}`]; if (!h) continue;
      const d = document.createElement('div'); d.className = 'stat-row';
      d.innerHTML = `<span>Level ${l}, ${bars} bar${bars > 1 ? 's' : ''}</span><div class="bar"><i style="width:${h.score}%"></i></div><b>best ${h.score}% · ${h.tries} tries</b>`;
      statsEl.appendChild(d);
    }
    if (!statsEl.children.length) statsEl.innerHTML = '<p class="muted small">Your best scores will appear here.</p>';
  }
  newBtn.addEventListener('click', generate);

  generate(); renderStats();
  return {
    stop: stopAll,
    toggle: () => { audio(); mode === 'tap' ? tap() : startTap(); },
    keys(e) {
      if (mode !== 'tap' || e.repeat || e.metaKey || e.ctrlKey) return false;
      if (e.key === 'Tab' || e.key === 'Escape') return false;
      tap(); return true;
    },
  };
}
