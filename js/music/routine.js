// Practice routine: build a timed plan of practice blocks (or start from a template),
// then run it with a countdown, chimes between blocks and links to the right tool.
// Finished routines are added to the Practice Log.
import { logSession } from './log.js';
import { chime } from '../audio.js';
import { store, toast } from '../utils.js';

const TOOLS = { '': '—', metronome: 'Metronome', tuner: 'Tuner', rhythm: 'Rhythm Trainer', ear: 'Ear Trainer', sight: 'Sight Reading', fretboard: 'Fretboard Trainer', sing: 'Singing Trainer', poly: 'Polyrhythms', drone: 'Drone', explorer: 'Chords & Scales', circle: 'Circle of Fifths', guitar: 'Guitar Chords', scales: 'Scale Finder', quiz: 'Theory Quiz', progression: 'Progressions', jam: 'Jam Tracks', player: 'Practice Player', song: 'Song Sketchpad', melody: 'Melody Maker' };
const TEMPLATES = {
  '🎸 Guitar · 30 min': [['Tune up', 1, 'tuner'], ['Chromatic warm-up with the metronome', 4, 'metronome'], ['Fretboard notes', 5, 'fretboard'], ['Chord changes', 7, 'guitar'], ['Improvise over a jam track', 8, 'jam'], ['Learn a song section, slowed down', 5, 'player']],
  '🎹 Piano · 25 min': [['Scales hands separate, then together', 6, 'metronome'], ['Sight reading', 6, 'sight'], ['Chord inversions', 5, 'explorer'], ['Repertoire', 8, '']],
  '🎤 Singer · 15 min': [['Lip trills & sirens', 2, ''], ['Find your range', 2, 'sing'], ['Scales in tune', 5, 'sing'], ['Long tones against a drone', 3, 'drone'], ['Song practice', 3, 'player']],
  '🧠 Ear & theory · 15 min': [['Intervals', 4, 'ear'], ['Theory quiz', 5, 'quiz'], ['Rhythm reading', 4, 'rhythm'], ['Circle of fifths review', 2, 'circle']],
  '🥁 Rhythm · 20 min': [['Subdivisions with the metronome', 5, 'metronome'], ['Rhythm reading', 6, 'rhythm'], ['Polyrhythms 3:2 and 4:3', 6, 'poly'], ['Groove along', 3, 'jam']],
  '⚡ Quick 10': [['Warm-up', 2, 'metronome'], ['Hardest thing first', 5, ''], ['Play something fun', 3, 'jam']],
};

export function initRoutine() {
  const $ = (id) => document.getElementById(id);
  const listEl = $('rt-list'), tplEl = $('rt-templates'), totalEl = $('rt-total'), startBtn = $('rt-start'), clockEl = $('rt-clock'), nowEl = $('rt-now'), nextEl = $('rt-next'), bar = $('rt-bar'), goBtn = $('rt-go'), runEl = $('rt-run');
  const st = Object.assign({ blocks: TEMPLATES['⚡ Quick 10'].map(([n, m, t]) => ({ n, m, t })), name: '⚡ Quick 10' }, store.get('routine', {}));
  const save = () => store.set('routine', st);
  let run = null, timer = 0;

  for (const name of Object.keys(TEMPLATES)) {
    const b = document.createElement('button'); b.className = 'btn small'; b.textContent = name;
    b.addEventListener('click', () => { if (run) return; st.blocks = TEMPLATES[name].map(([n, m, t]) => ({ n, m, t })); st.name = name; save(); render(); });
    tplEl.appendChild(b);
  }
  function render() {
    listEl.innerHTML = '';
    st.blocks.forEach((b, i) => {
      const row = document.createElement('div'); row.className = 'rt-row' + (run && run.i === i ? ' now' : run && i < run.i ? ' done' : '');
      row.innerHTML = `<span class="rt-num">${i + 1}</span><input type="text" class="lg-input" maxlength="60"><input type="number" class="lg-num" min="1" max="120"><span class="muted small">min</span><select class="btn"></select><button class="lg-x" title="Move up">↑</button><button class="lg-x" title="Remove">✕</button>`;
      const [nameIn, minIn] = row.querySelectorAll('input'), sel = row.querySelector('select'), [up, del] = row.querySelectorAll('button');
      nameIn.value = b.n; minIn.value = b.m;
      for (const [k, n] of Object.entries(TOOLS)) { const o = document.createElement('option'); o.value = k; o.textContent = n; sel.appendChild(o); }
      sel.value = b.t || '';
      nameIn.addEventListener('change', () => { b.n = nameIn.value.trim() || 'Practice'; save(); });
      minIn.addEventListener('change', () => { b.m = Math.max(1, Math.min(120, Number(minIn.value) || 1)); minIn.value = b.m; save(); renderTotal(); });
      sel.addEventListener('change', () => { b.t = sel.value; save(); });
      up.addEventListener('click', () => { if (i && !run) { [st.blocks[i - 1], st.blocks[i]] = [st.blocks[i], st.blocks[i - 1]]; save(); render(); } });
      del.addEventListener('click', () => { if (!run && st.blocks.length > 1) { st.blocks.splice(i, 1); save(); render(); } });
      [nameIn, minIn, sel].forEach((x) => { x.disabled = !!run; });
      listEl.appendChild(row);
    });
    renderTotal();
  }
  const renderTotal = () => { totalEl.textContent = `${st.blocks.reduce((a, b) => a + b.m, 0)} minutes · ${st.blocks.length} blocks`; };
  $('rt-add').addEventListener('click', () => { if (run) return; st.blocks.push({ n: 'New block', m: 5, t: '' }); save(); render(); });

  // ---------- running ----------
  function start() {
    run = { i: 0, left: st.blocks[0].m * 60, paused: false, done: 0, last: Date.now() };
    runEl.hidden = false; chime(72); paint(); render();
    timer = setInterval(tick, 250);
  }
  function tick() {
    const now = Date.now(), dt = (now - run.last) / 1000; run.last = now;
    if (run.paused) return;
    run.left -= dt; run.done += dt;
    if (run.left <= 0) {
      run.i++;
      if (run.i >= st.blocks.length) { finish(true); return; }
      run.left = st.blocks[run.i].m * 60; chime(76);
      toast('⏭️', `Next: ${st.blocks[run.i].n}`, `${st.blocks[run.i].m} min`, 2500);
      render();
    }
    paint();
  }
  function paint() {
    if (!run) { startBtn.textContent = '▶ Start routine'; startBtn.classList.remove('playing'); runEl.hidden = true; return; }
    const b = st.blocks[run.i], s = Math.max(0, Math.ceil(run.left));
    clockEl.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    nowEl.textContent = `${run.i + 1}/${st.blocks.length} · ${b.n}`;
    const nx = st.blocks[run.i + 1]; nextEl.textContent = nx ? `Then: ${nx.n} (${nx.m} min)` : 'Last block!';
    const total = st.blocks.reduce((a, x) => a + x.m * 60, 0);
    bar.style.width = `${Math.min(100, (run.done / total) * 100)}%`;
    goBtn.hidden = !b.t; goBtn.textContent = `Open ${TOOLS[b.t] || ''} →`;
    startBtn.textContent = run.paused ? '▶ Resume' : '⏸ Pause'; startBtn.classList.toggle('playing', !run.paused);
    clockEl.classList.toggle('live', !run.paused);
  }
  function finish(complete) {
    clearInterval(timer);
    const mins = run.done / 60;
    if (mins >= 0.5) logSession(mins, (st.name || 'Custom routine').replace(/^\S+\s/, ''));
    if (complete) { chime(79); toast('🏆', 'Routine complete!', `${Math.round(mins)} minutes logged in your Practice Log`, 4000); }
    run = null; paint(); render();
  }
  startBtn.addEventListener('click', () => { if (!run) start(); else { run.paused = !run.paused; run.last = Date.now(); paint(); } });
  $('rt-skip').addEventListener('click', () => { if (run) { run.left = 0; tick(); } });
  $('rt-end').addEventListener('click', () => { if (run) finish(false); });
  goBtn.addEventListener('click', () => { const t = run && st.blocks[run.i].t; if (t) location.hash = t; });
  render(); paint();
  return {
    stop() {}, // keeps running while you use the other tools
    toggle: () => startBtn.click(),
    running: () => !!run,
    summary: () => (run ? `${clockEl.textContent} · ${st.blocks[run.i].n}` : ''),
  };
}
