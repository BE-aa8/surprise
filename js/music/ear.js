// Ear trainer: intervals and chord qualities, with stats that remember your progress.
import { INTERVAL_LONG, CHORDS } from './theory.js';
import { piano } from './synth.js';
import { audio } from '../audio.js';
import { store } from '../utils.js';

const SETS = {
  intervals: {
    label: 'Intervals',
    items: INTERVAL_LONG.slice(1).map((name, i) => ({ id: String(i + 1), name, hint: ['Jaws', 'Happy Birthday', 'Smoke on the Water', 'Oh When the Saints', 'Here Comes the Bride', 'The Simpsons', 'Star Wars', 'The Entertainer', 'My Bonnie', 'Star Trek', 'Take On Me (chorus)', 'Somewhere Over the Rainbow'][i] })),
    defaults: ['3', '4', '5', '7', '12'],
  },
  chords: {
    label: 'Chord qualities',
    items: ['maj', 'min', 'dim', 'aug', 'sus4', 'dom7', 'maj7', 'm7', 'm7b5', 'dim7'].map((k) => ({ id: k, name: CHORDS[k].name, hint: { maj: 'bright, stable', min: 'sad, dark', dim: 'tense, spooky', aug: 'dreamy, unresolved', sus4: 'open, wants to resolve', dom7: 'bluesy, wants to move', maj7: 'jazzy, warm', m7: 'mellow, smooth', m7b5: 'moody jazz', dim7: 'horror movie' }[k] })),
    defaults: ['maj', 'min'],
  },
};

export function initEar() {
  const $ = (id) => document.getElementById(id);
  const setBtns = [...document.querySelectorAll('[data-earset]')];
  const pickEl = $('ear-pick'), answersEl = $('ear-answers'), dirSel = $('ear-dir');
  const fb = $('ear-feedback'), scoreEl = $('ear-score'), streakEl = $('ear-streak'), statsEl = $('ear-stats');

  const st = Object.assign({ set: 'intervals', on: { intervals: SETS.intervals.defaults, chords: SETS.chords.defaults }, dir: 'up', stats: {}, best: 0 }, store.get('ear', {}));
  const save = () => store.set('ear', st);
  dirSel.value = st.dir;
  let q = null, answered = false, correct = 0, total = 0, streak = 0;

  function notesFor(item, root, dir) {
    if (st.set === 'intervals') return { root, notes: [root, root + Number(item.id) * (dir === 'down' ? -1 : 1)] };
    return { root, notes: CHORDS[item.id].iv.map((i) => root + i) };
  }
  function play(spec, dir) {
    const ac = audio(); if (!ac) return;
    const t = ac.currentTime + 0.05;
    const harmonic = dir === 'harmonic' || st.set === 'chords';
    spec.notes.forEach((m, k) => piano(m, harmonic ? t + k * 0.01 : t + k * 0.6, harmonic ? 1.8 : 0.9, 0.75));
    if (st.set === 'chords' && dir !== 'harmonic') spec.notes.forEach((m, k) => piano(m, t + 2 + k * 0.25, 0.7, 0.55));
  }

  function renderPick() {
    pickEl.innerHTML = '';
    SETS[st.set].items.forEach((it) => {
      const lab = document.createElement('label'); lab.className = 'pick-chip' + (st.on[st.set].includes(it.id) ? ' on' : '');
      const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = st.on[st.set].includes(it.id);
      cb.addEventListener('change', () => {
        const on = new Set(st.on[st.set]);
        cb.checked ? on.add(it.id) : on.delete(it.id);
        if (on.size < 2) { cb.checked = true; on.add(it.id); fb.textContent = 'Pick at least two things to tell apart.'; }
        st.on[st.set] = [...on]; lab.classList.toggle('on', cb.checked); save(); renderAnswers();
      });
      lab.append(cb, document.createTextNode(it.name));
      pickEl.appendChild(lab);
    });
  }
  function renderAnswers() {
    answersEl.innerHTML = '';
    SETS[st.set].items.filter((it) => st.on[st.set].includes(it.id)).forEach((it) => {
      const b = document.createElement('button'); b.className = 'ans-btn'; b.dataset.id = it.id;
      b.innerHTML = '<b></b><small></small>'; b.querySelector('b').textContent = it.name; b.querySelector('small').textContent = it.hint || '';
      b.addEventListener('click', () => answer(it, b));
      answersEl.appendChild(b);
    });
  }
  function renderStats() {
    statsEl.innerHTML = '';
    for (const it of SETS[st.set].items) {
      const s = st.stats[`${st.set}:${it.id}`]; if (!s) continue;
      const pct = Math.round((s.ok / s.n) * 100);
      const row = document.createElement('div'); row.className = 'stat-row';
      row.innerHTML = '<span></span><div class="bar"><i></i></div><b></b>';
      row.querySelector('span').textContent = it.name;
      row.querySelector('i').style.width = `${pct}%`;
      row.querySelector('i').style.background = pct >= 80 ? 'var(--mint)' : pct >= 50 ? 'var(--gold)' : 'var(--pink)';
      row.querySelector('b').textContent = `${pct}% (${s.ok}/${s.n})`;
      statsEl.appendChild(row);
    }
    if (!statsEl.children.length) statsEl.innerHTML = '<p class="muted">Your accuracy for each one will show up here.</p>';
    scoreEl.textContent = total ? `${correct}/${total} (${Math.round((correct / total) * 100)}%)` : '0/0';
    streakEl.textContent = `${streak} · best ${st.best}`;
  }

  function newQuestion() {
    const pool = SETS[st.set].items.filter((it) => st.on[st.set].includes(it.id));
    const item = pool[Math.floor(Math.random() * pool.length)];
    let dir = st.dir === 'random' ? ['up', 'down', 'harmonic'][Math.floor(Math.random() * 3)] : st.dir;
    const root = 55 + Math.floor(Math.random() * 12);
    q = { item, dir, spec: notesFor(item, dir === 'down' ? root + 12 : root, dir) };
    answered = false;
    [...answersEl.children].forEach((b) => b.classList.remove('right', 'wrong'));
    fb.textContent = 'Listen… what do you hear?';
    play(q.spec, q.dir);
  }
  function answer(it, btn) {
    if (!q) { newQuestion(); return; }
    if (answered) { play(notesFor(it, q.spec.root, q.dir), q.dir); return; } // compare mode
    answered = true; total++;
    const ok = it.id === q.item.id;
    const key = `${st.set}:${q.item.id}`;
    st.stats[key] = st.stats[key] || { ok: 0, n: 0 }; st.stats[key].n++;
    if (ok) {
      correct++; streak++; st.stats[key].ok++; st.best = Math.max(st.best, streak);
      btn.classList.add('right');
      fb.textContent = ['Yes! 🎉', 'Nailed it ✨', 'Correct!', 'Great ear 👂', 'Spot on!'][Math.floor(Math.random() * 5)];
      setTimeout(newQuestion, 1100);
    } else {
      streak = 0;
      btn.classList.add('wrong');
      answersEl.querySelector(`[data-id="${q.item.id}"]`)?.classList.add('right');
      fb.textContent = `It was ${q.item.name}. Click any answer to hear it and compare, or press Next.`;
    }
    save(); renderStats();
  }

  setBtns.forEach((b) => b.addEventListener('click', () => {
    st.set = b.dataset.earset; save(); q = null;
    setBtns.forEach((x) => x.classList.toggle('active', x === b));
    dirSel.parentElement.hidden = st.set === 'chords';
    fb.textContent = 'Press "New question" to start.';
    renderPick(); renderAnswers(); renderStats();
  }));
  dirSel.addEventListener('change', () => { st.dir = dirSel.value; save(); });
  $('ear-new').addEventListener('click', newQuestion);
  $('ear-replay').addEventListener('click', () => (q ? play(q.spec, q.dir) : newQuestion()));
  $('ear-reset').addEventListener('click', () => { st.stats = {}; st.best = 0; correct = total = streak = 0; save(); renderStats(); });

  setBtns.forEach((x) => x.classList.toggle('active', x.dataset.earset === st.set));
  dirSel.parentElement.hidden = st.set === 'chords';
  renderPick(); renderAnswers(); renderStats();
  return { stop() {}, toggle: () => (q ? play(q.spec, q.dir) : newQuestion()) };
}
