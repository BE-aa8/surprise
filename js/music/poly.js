// Polyrhythm trainer: hear and see two pulses against each other (3 against 2,
// 4 against 3...), then tap both hands along and get graded.
import { Clock, register } from './clock.js';
import { click, drum } from './synth.js';
import { audio } from '../audio.js';
import { store, toast } from '../utils.js';

const PRESETS = [[3, 2, 'nice cup of tea'], [4, 3, 'pass the golden butter'], [5, 4, ''], [5, 3, ''], [2, 3, 'nice cup of tea'], [3, 4, 'pass the golden butter'], [7, 4, ''], [5, 2, ''], [7, 3, ''], [6, 5, '']];
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
const lcm = (a, b) => (a * b) / gcd(a, b);

export function initPoly() {
  const $ = (id) => document.getElementById(id);
  const canvas = $('pr2-canvas'), playBtn = $('pr2-play'), aIn = $('pr2-a'), bIn = $('pr2-b'), bpmIn = $('pr2-bpm'), bpmLabel = $('pr2-bpm-label');
  const presetsEl = $('pr2-presets'), gridEl = $('pr2-grid'), sayEl = $('pr2-say'), tapBtn = $('pr2-tap'), resEl = $('pr2-res'), muteA = $('pr2-mute-a'), muteB = $('pr2-mute-b'), padA = $('pr2-pad-a'), padB = $('pr2-pad-b');
  const ctx = canvas.getContext('2d');
  const st = Object.assign({ a: 3, b: 2, bpm: 60, muteA: false, muteB: false }, store.get('poly', {}));
  const save = () => store.set('poly', st);
  aIn.value = st.a; bIn.value = st.b; bpmIn.value = st.bpm; bpmLabel.textContent = st.bpm; muteA.checked = st.muteA; muteB.checked = st.muteB;

  // a "cycle" is one bar; bpm counts the B pulse (usually your foot)
  const cycleSec = () => (60 / st.bpm) * st.b;
  const N = () => lcm(st.a, st.b);
  let step = -1, cycleStart = 0, tapping = null;

  for (const [a, b, say] of PRESETS) {
    const btn = document.createElement('button'); btn.className = 'btn small'; btn.textContent = `${a} : ${b}`; btn.title = say;
    btn.addEventListener('click', () => { st.a = a; st.b = b; aIn.value = a; bIn.value = b; save(); renderGrid(); if (!clock.running) start(); });
    presetsEl.appendChild(btn);
  }

  function renderGrid() {
    const n = N();
    let h = '<div class="pr2-row a"><b>A</b>';
    for (let i = 0; i < n; i++) h += `<span class="${i % (n / st.a) === 0 ? 'on' : ''}" data-i="${i}"></span>`;
    h += '</div><div class="pr2-row b"><b>B</b>';
    for (let i = 0; i < n; i++) h += `<span class="${i % (n / st.b) === 0 ? 'on' : ''}" data-i="${i}"></span>`;
    h += '</div>';
    gridEl.innerHTML = h; gridEl.style.setProperty('--n', n);
    const p = PRESETS.find(([a, b]) => a === st.a && b === st.b);
    sayEl.textContent = p?.[2] ? `Say it: "${p[2]}" (one syllable per grid square that has a note)` : `Count the grid: ${n} even pulses per bar, A on every ${n / st.a}${n / st.a === 1 ? '' : ''}, B on every ${n / st.b}.`;
  }

  const clock = register(new Clock({
    interval: () => cycleSec() / N(),
    onSchedule(s, t) {
      const n = N(), i = ((s % n) + n) % n;
      if (s < 0) { click(t, i % (n / st.b) === 0 ? 1 : 0, 'wood', 0.8); return; }
      if (i === 0) cycleStart = t;
      const isA = i % (n / st.a) === 0, isB = i % (n / st.b) === 0;
      if (isA && !st.muteA) click(t, i === 0 ? 2 : 1, 'beep', 0.9);
      if (isB && !st.muteB) drum(i === 0 ? 'kick' : 'rim', t, 0.9);
      if (tapping && s >= 0 && s < n * tapping.cycles) {
        if (isA) tapping.expA.push(t);
        if (isB) tapping.expB.push(t);
        if (s === n * tapping.cycles - 1) setTimeout(grade, (t - audio().currentTime + cycleSec() / n + 0.4) * 1000);
      }
    },
    onVisual(s) {
      step = s;
      const n = N(), i = ((s % n) + n) % n;
      gridEl.querySelectorAll('span.now').forEach((x) => x.classList.remove('now'));
      if (s >= 0) gridEl.querySelectorAll(`span[data-i="${i}"]`).forEach((x) => x.classList.add('now'));
    },
  }));
  clock.halt = () => stop();
  function start(countIn = false) {
    audio(); renderGrid();
    clock.start(countIn ? -N() : 0);
    playBtn.textContent = '■ Stop'; playBtn.classList.add('playing');
    raf = requestAnimationFrame(draw);
  }
  function stop() { clock.stop(); step = -1; tapping = null; playBtn.textContent = '▶ Play'; playBtn.classList.remove('playing'); tapBtn.disabled = false; draw(); }

  // ---------- tap test: F / left pad = A, J / right pad = B ----------
  function startTap() {
    tapping = { cycles: 4, expA: [], expB: [], tapA: [], tapB: [] };
    tapBtn.disabled = true; resEl.innerHTML = '<p>One bar of count-in, then tap A with <kbd>F</kbd> (left pad) and B with <kbd>J</kbd> (right pad) for 4 bars.</p>';
    const keep = { muteA: st.muteA, muteB: st.muteB };
    tapping.keep = keep;
    start(true);
  }
  function tap(which) {
    const pad = which === 'A' ? padA : padB;
    pad.classList.add('hit'); setTimeout(() => pad.classList.remove('hit'), 90);
    const t = audio().currentTime;
    if (which === 'A') click(0, 1, 'beep', 0.5); else drum('rim', 0, 0.6);
    if (tapping) (which === 'A' ? tapping.tapA : tapping.tapB).push(t);
  }
  function grade() {
    if (!tapping) return;
    const res = {};
    for (const k of ['A', 'B']) {
      const exp = tapping['exp' + k], taps = [...tapping['tap' + k]];
      let hits = 0, err = 0, errs = [];
      for (const e of exp) {
        let bi = -1, bd = 1e9;
        taps.forEach((t, i) => { const d = Math.abs(t - e); if (d < bd) { bd = d; bi = i; } });
        if (bi >= 0 && bd < 0.12) { hits++; errs.push(taps[bi] - e); err += bd; taps.splice(bi, 1); }
      }
      const mean = errs.length ? errs.reduce((a, b) => a + b, 0) / errs.length : 0;
      res[k] = { hits, of: exp.length, extra: taps.length, ms: hits ? Math.round((err / hits) * 1000) : null, bias: Math.round(mean * 1000) };
    }
    const total = (res.A.hits + res.B.hits) / (res.A.of + res.B.of);
    const pct = Math.round(Math.max(0, total - (res.A.extra + res.B.extra) * 0.03) * 100);
    const line = (k, r) => `<li><b>${k === 'A' ? `A (${st.a})` : `B (${st.b})`}</b>: ${r.hits}/${r.of} hit${r.ms != null ? `, ±${r.ms} ms` : ''}${r.extra ? `, ${r.extra} extra tap${r.extra > 1 ? 's' : ''}` : ''}${r.hits && Math.abs(r.bias) > 15 ? `, tending ${r.bias < 0 ? 'early' : 'late'}` : ''}</li>`;
    resEl.innerHTML = `<p class="pr2-score">${pct}%</p><ul>${line('A', res.A)}${line('B', res.B)}</ul><p class="muted small">${pct >= 90 ? 'Rock solid! Try it faster, or a harder ratio.' : pct >= 65 ? 'Nearly there. Try muting one side and playing it yourself.' : 'Slow it down and say the phrase out loud while you tap.'}</p>`;
    const best = store.get('polyBest', {}); const key = `${st.a}:${st.b}`;
    if (pct > (best[key]?.pct || 0)) { best[key] = { pct, bpm: st.bpm }; store.set('polyBest', best); if (pct >= 60) toast('🏅', `New best for ${key}: ${pct}%`, null, 2000); }
    renderBest();
    stop();
  }
  function renderBest() {
    const best = store.get('polyBest', {});
    $('pr2-best').innerHTML = Object.keys(best).length ? Object.entries(best).map(([k, v]) => `<span class="pr2-b">${k.replace(':', ' : ')} <b>${v.pct}%</b> <i>@${v.bpm}</i></span>`).join('') : '<span class="muted small">No tap tests yet.</span>';
  }
  tapBtn.addEventListener('click', startTap);
  padA.addEventListener('pointerdown', (e) => { e.preventDefault(); tap('A'); });
  padB.addEventListener('pointerdown', (e) => { e.preventDefault(); tap('B'); });

  // ---------- circles ----------
  let raf = 0;
  function draw() {
    const dpr = Math.min(2, devicePixelRatio || 1);
    const W = canvas.clientWidth || 600, H = canvas.clientHeight || 300;
    if (canvas.width !== Math.round(W * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    const ac = audio();
    const phase = clock.running && step >= 0 && ac ? ((ac.currentTime - cycleStart) / cycleSec()) % 1 : 0;
    const R = Math.min(H * 0.38, W * 0.2);
    const circle = (cx, n, col, label) => {
      ctx.strokeStyle = '#ffffff22'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(cx, H / 2, R, 0, Math.PI * 2); ctx.stroke();
      // polygon
      ctx.strokeStyle = col + '66'; ctx.lineWidth = 2; ctx.beginPath();
      for (let i = 0; i <= n; i++) { const a = -Math.PI / 2 + (i / n) * Math.PI * 2; const x = cx + Math.cos(a) * R, y = H / 2 + Math.sin(a) * R; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
      if (n > 1) ctx.stroke();
      for (let i = 0; i < n; i++) {
        const a = -Math.PI / 2 + (i / n) * Math.PI * 2;
        const lit = clock.running && step >= 0 && Math.abs(((phase - i / n + 1) % 1)) < 0.06;
        ctx.fillStyle = lit ? '#fff' : col; ctx.beginPath(); ctx.arc(cx + Math.cos(a) * R, H / 2 + Math.sin(a) * R, lit ? 13 : 9, 0, Math.PI * 2); ctx.fill();
      }
      // hand
      const a = -Math.PI / 2 + phase * Math.PI * 2;
      ctx.strokeStyle = '#ffffffaa'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(cx, H / 2); ctx.lineTo(cx + Math.cos(a) * R, H / 2 + Math.sin(a) * R); ctx.stroke();
      ctx.fillStyle = col; ctx.font = '700 28px Fraunces, serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(n, cx, H / 2);
      ctx.font = '12px "Space Grotesk", sans-serif'; ctx.fillStyle = '#ffffff88'; ctx.fillText(label, cx, H / 2 + R + 20);
    };
    circle(W * 0.28, st.a, '#ffd36e', 'A · beep');
    circle(W * 0.72, st.b, '#7ef2d4', 'B · drum');
    if (clock.running) raf = requestAnimationFrame(draw);
  }

  const setNum = (inp, k) => inp.addEventListener('change', () => { st[k] = Math.max(1, Math.min(9, Number(inp.value) || 1)); inp.value = st[k]; save(); renderGrid(); draw(); });
  setNum(aIn, 'a'); setNum(bIn, 'b');
  bpmIn.addEventListener('input', () => { st.bpm = Number(bpmIn.value); bpmLabel.textContent = st.bpm; save(); });
  muteA.addEventListener('change', () => { st.muteA = muteA.checked; save(); });
  muteB.addEventListener('change', () => { st.muteB = muteB.checked; save(); });
  $('pr2-swap').addEventListener('click', () => { [st.a, st.b] = [st.b, st.a]; aIn.value = st.a; bIn.value = st.b; save(); renderGrid(); draw(); });
  playBtn.addEventListener('click', () => (clock.running ? stop() : start()));
  new ResizeObserver(draw).observe(canvas);
  renderGrid(); renderBest(); draw();
  return {
    stop,
    toggle: () => (clock.running ? stop() : start()),
    keys(e) {
      if (e.repeat) return false;
      if (e.key === 'f' || e.key === 'F') { tap('A'); return true; }
      if (e.key === 'j' || e.key === 'J') { tap('B'); return true; }
      return false;
    },
  };
}
