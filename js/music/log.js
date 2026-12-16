// Practice log: a timer, daily goal, streaks, a year-long calendar heatmap and totals.
// It also quietly counts the minutes you spend in each Practice Room tool.
import { store, toast } from '../utils.js';
import { chime } from '../audio.js';

const CATS = ['🧩 Routine', '🎸 Instrument', '🎤 Voice', '👂 Ear training', '📖 Reading', '🧠 Theory', '✍️ Songwriting', '🥁 Rhythm', '🎛️ Production', '🎵 Repertoire'];
const TOOL_CAT = { metronome: '🥁 Rhythm', tuner: '🎸 Instrument', rhythm: '🥁 Rhythm', ear: '👂 Ear training', sight: '📖 Reading', explorer: '🧠 Theory', circle: '🧠 Theory', guitar: '🎸 Instrument', progression: '✍️ Songwriting', drums: '🎛️ Production', looper: '🎛️ Production', song: '✍️ Songwriting', melody: '✍️ Songwriting', fretboard: '🎸 Instrument', sing: '🎤 Voice', poly: '🥁 Rhythm', drone: '🎸 Instrument', scales: '🧠 Theory', synth: '🎛️ Production', chordid: '👂 Ear training', quiz: '🧠 Theory', jam: '🎵 Repertoire', player: '🎵 Repertoire' };
const day = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const fmt = (min) => (min > 0 && min < 1 ? `${Math.round(min * 60)}s` : min >= 60 ? `${Math.floor(min / 60)}h ${Math.round(min % 60)}m` : `${Math.round(min)}m`);

/** Called by app.js every few seconds while a tool tab is visible. */
export function trackUsage(tool, seconds) {
  if (!TOOL_CAT[tool]) return;
  const u = store.get('usage', {});
  const d = day();
  u[d] ||= {};
  u[d][tool] = (u[d][tool] || 0) + seconds;
  // keep about a year
  const keys = Object.keys(u).sort();
  while (keys.length > 400) delete u[keys.shift()];
  store.set('usage', u);
}

let liveAdd = null;
/** Add a finished session from another tool (e.g. the Practice Routine). */
export function logSession(min, note = '') {
  if (liveAdd) { liveAdd(min, '🧩 Routine', note); return; }
  const st = store.get('log', { sessions: [] }); st.sessions ||= [];
  st.sessions.push({ d: day(), at: Date.now(), min: Math.round(min * 10) / 10, cat: '🧩 Routine', note }); store.set('log', st);
}

export function initLog() {
  const $ = (id) => document.getElementById(id);
  const clockEl = $('lg-clock'), startBtn = $('lg-start'), catSel = $('lg-cat'), noteIn = $('lg-note'), saveBtn = $('lg-save');
  const goalIn = $('lg-goal'), ring = $('lg-ring'), todayEl = $('lg-today'), streakEl = $('lg-streak'), cal = $('lg-cal'), totals = $('lg-totals'), list = $('lg-list');
  const manualMin = $('lg-min'), manualAdd = $('lg-add'), autoIn = $('lg-auto'), autoOut = $('lg-auto-out'), csvBtn = $('lg-csv');

  const st = Object.assign({ goal: 20, cat: CATS[1], auto: true, sessions: [], running: null }, store.get('log', {}));
  const save = () => store.set('log', st);
  for (const c of CATS) { const o = document.createElement('option'); o.value = c; o.textContent = c; catSel.appendChild(o); }
  catSel.value = st.cat; goalIn.value = st.goal; autoIn.checked = st.auto;

  // ---------- timer (survives reloads: we store the start time) ----------
  let tick = 0;
  const elapsed = () => (st.running ? (Date.now() - st.running.start) / 1000 + st.running.acc : 0);
  const paused = () => st.running?.paused;
  function paint() {
    const s = st.running ? (paused() ? st.running.acc : elapsed()) : 0;
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = Math.floor(s % 60);
    clockEl.textContent = `${h ? h + ':' : ''}${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
    startBtn.textContent = !st.running ? '▶ Start practising' : paused() ? '▶ Resume' : '⏸ Pause';
    startBtn.classList.toggle('playing', !!st.running && !paused());
    saveBtn.disabled = !st.running || s < 5;
    clockEl.classList.toggle('live', !!st.running && !paused());
    paintRing(s / 60);
  }
  function toggle() {
    if (!st.running) st.running = { start: Date.now(), acc: 0, paused: false };
    else if (paused()) { st.running.start = Date.now(); st.running.paused = false; }
    else { st.running.acc = elapsed(); st.running.paused = true; }
    save(); paint();
  }
  function finish() {
    if (!st.running) return;
    const secs = paused() ? st.running.acc : elapsed();
    st.running = null;
    if (secs >= 5) addSession(secs / 60, catSel.value, noteIn.value.trim());
    noteIn.value = ''; save(); paint();
  }
  function addSession(min, cat, note) {
    const before = minutesOn(day());
    st.sessions.push({ d: day(), at: Date.now(), min: Math.round(min * 10) / 10, cat, note });
    save(); renderAll();
    if (before < st.goal && minutesOn(day()) >= st.goal) { chime(72); toast('🏆', 'Daily goal reached!', `${fmt(minutesOn(day()))} today. ${streak()} day streak.`, 3500); }
    else toast('📝', `Logged ${fmt(min)} of ${cat.slice(3)}`, null, 1800);
  }
  liveAdd = addSession;
  startBtn.addEventListener('click', toggle);
  saveBtn.addEventListener('click', finish);
  manualAdd.addEventListener('click', () => { const m = Number(manualMin.value); if (!(m > 0)) { toast('⏱️', 'Enter how many minutes you practised', null, 1600); return; } addSession(m, catSel.value, noteIn.value.trim()); noteIn.value = ''; manualMin.value = ''; });
  catSel.addEventListener('change', () => { st.cat = catSel.value; save(); });
  goalIn.addEventListener('change', () => { st.goal = Math.max(1, Number(goalIn.value) || 20); goalIn.value = st.goal; save(); renderAll(); });
  autoIn.addEventListener('change', () => { st.auto = autoIn.checked; save(); renderAll(); });

  // ---------- stats ----------
  const usage = () => store.get('usage', {});
  function minutesOn(d) {
    let m = st.sessions.filter((s) => s.d === d).reduce((a, s) => a + s.min, 0);
    if (st.auto) { const u = usage()[d]; if (u) m += Object.values(u).reduce((a, s) => a + s, 0) / 60; }
    return m;
  }
  function streak() {
    let n = 0; const d = new Date();
    if (minutesOn(day(d)) < 1) d.setDate(d.getDate() - 1); // today doesn't break it yet
    while (minutesOn(day(d)) >= 1) { n++; d.setDate(d.getDate() - 1); }
    return n;
  }
  function paintRing(liveMin = 0) {
    const m = minutesOn(day()) + liveMin;
    const p = Math.min(1, m / st.goal), C = 2 * Math.PI * 52;
    ring.querySelector('.lg-ring-fg').setAttribute('stroke-dasharray', `${C * p} ${C}`);
    ring.classList.toggle('done', p >= 1);
    todayEl.innerHTML = `<b>${fmt(m)}</b><span>of ${st.goal}m today</span>`;
  }
  function renderCal() {
    // last 26 weeks, columns = weeks, rows = Mon..Sun
    const weeks = innerWidth < 600 ? 17 : 26;
    const end = new Date(); const start = new Date(end); start.setDate(end.getDate() - (weeks - 1) * 7);
    // align start to a Monday
    while ((start.getDay() + 6) % 7 !== 0) start.setDate(start.getDate() - 1);
    const cell = 13, gap = 3, W = 30 + (weeks + 1) * (cell + gap), H = 20 + 7 * (cell + gap);
    let h = '';
    ['Mon', '', 'Wed', '', 'Fri', '', ''].forEach((l, r) => { if (l) h += `<text x="0" y="${20 + r * (cell + gap) + 10}" class="lg-cal-l">${l}</text>`; });
    const d = new Date(start); let lastMonth = -1;
    for (let w = 0; w < weeks + 1; w++) {
      for (let r = 0; r < 7; r++) {
        if (d > end) break;
        const m = minutesOn(day(d));
        const lvl = m <= 0 ? 0 : m < st.goal * 0.34 ? 1 : m < st.goal * 0.67 ? 2 : m < st.goal ? 3 : 4;
        h += `<rect x="${30 + w * (cell + gap)}" y="${20 + r * (cell + gap)}" width="${cell}" height="${cell}" rx="3" class="lg-c l${lvl}${day(d) === day() ? ' today' : ''}"><title>${d.toDateString()}: ${m ? fmt(m) : 'no practice'}</title></rect>`;
        if (r === 0 && d.getMonth() !== lastMonth) { lastMonth = d.getMonth(); h += `<text x="${30 + w * (cell + gap)}" y="11" class="lg-cal-l">${d.toLocaleString(undefined, { month: 'short' })}</text>`; }
        d.setDate(d.getDate() + 1);
      }
    }
    cal.setAttribute('viewBox', `0 0 ${W} ${H}`); cal.innerHTML = h;
  }
  function renderTotals() {
    const since = new Date(); since.setDate(since.getDate() - 30);
    const sinceD = day(since);
    const by = {};
    for (const s of st.sessions) if (s.d >= sinceD) by[s.cat] = (by[s.cat] || 0) + s.min;
    if (st.auto) for (const [d, tools] of Object.entries(usage())) if (d >= sinceD) for (const [t, secs] of Object.entries(tools)) { const c = TOOL_CAT[t]; if (c) by[c] = (by[c] || 0) + secs / 60; }
    const rows = Object.entries(by).sort((a, b) => b[1] - a[1]);
    const max = rows[0]?.[1] || 1, total = rows.reduce((a, r) => a + r[1], 0);
    totals.innerHTML = rows.length ? `<p class="lg-total">Last 30 days: <b>${fmt(total)}</b></p>` + rows.map(([c, m]) => `<div class="lg-bar"><span>${c}</span><div><i style="width:${(m / max) * 100}%"></i></div><b>${fmt(m)}</b></div>`).join('') : '<p class="muted">Nothing logged in the last 30 days yet.</p>';
    // auto-tracked today
    const u = usage()[day()] || {};
    const today = Object.entries(u).filter(([, s]) => s >= 30).sort((a, b) => b[1] - a[1]);
    autoOut.textContent = today.length ? `Today in the Practice Room: ${today.map(([t, s]) => `${t} ${fmt(s / 60)}`).join(' · ')}` : 'Time spent in the Practice Room tools shows up here automatically.';
  }
  function renderList() {
    const recent = [...st.sessions].sort((a, b) => b.at - a.at).slice(0, 12);
    list.innerHTML = recent.length ? '' : '<li class="muted">No sessions yet. Start the timer, or add minutes by hand.</li>';
    for (const s of recent) {
      const li = document.createElement('li');
      li.innerHTML = `<span class="lg-when"></span><span class="lg-cat"></span><b></b><span class="lg-note"></span><button class="lg-x" title="Delete">✕</button>`;
      li.querySelector('.lg-when').textContent = new Date(s.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
      li.querySelector('.lg-cat').textContent = s.cat;
      li.querySelector('b').textContent = fmt(s.min);
      li.querySelector('.lg-note').textContent = s.note || '';
      li.querySelector('.lg-x').addEventListener('click', () => { st.sessions = st.sessions.filter((x) => x !== s); save(); renderAll(); });
      list.appendChild(li);
    }
  }
  function renderAll() {
    const s = streak();
    streakEl.innerHTML = s ? `🔥 <b>${s}</b> day streak` : 'Start a streak today!';
    paintRing(st.running && !paused() ? elapsed() / 60 : 0); renderCal(); renderTotals(); renderList();
  }
  csvBtn.addEventListener('click', () => {
    const rows = [];
    for (const s of st.sessions) rows.push([s.d, s.min, s.cat.slice(3), s.note || '', 'manual']);
    for (const [d, tools] of Object.entries(usage())) for (const [t, secs] of Object.entries(tools)) rows.push([d, Math.round(secs / 6) / 10, t, '', 'auto']);
    rows.sort((a, b) => (a[0] < b[0] ? -1 : 1));
    rows.unshift(['date', 'minutes', 'category', 'note', 'source']);
    const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = 'practice-log.csv'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  });

  tick = setInterval(() => { if (st.running && !paused()) paint(); }, 500);
  addEventListener('resize', () => renderCal());
  paint(); renderAll();
  return {
    stop() {},
    toggle,
    refresh: renderAll,
  };
}
