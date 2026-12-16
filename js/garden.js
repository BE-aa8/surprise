// Exhibit II: The Singing Garden — a step sequencer where every note is a flower.
import { setupCanvas, visibleLoop, localPoint, rand, TAU, clamp } from './utils.js';
import { audio, tone, mtof, noise, now } from './audio.js';
import { sparks } from './fx.js';
import { unlock } from './achievements.js';

const COLS = 16, ROWS = 8;
const SCALES = {
  penta: [0, 2, 4, 7, 9, 12, 14, 16],
  lydian: [0, 2, 4, 6, 7, 11, 12, 14],
  minor: [0, 3, 5, 7, 10, 12, 15, 17],
  japan: [0, 1, 5, 7, 8, 12, 13, 17],
};
const HUES = [345, 20, 45, 150, 185, 215, 265, 300]; // bottom row → top row

// A gentle default melody so it sings the moment you press play.
const DEFAULT = [
  [0, 0], [0, 4], [2, 2], [4, 4], [4, 0], [6, 3], [7, 5], [8, 0], [8, 4], [10, 6], [11, 5], [12, 0], [12, 3], [13, 4], [14, 2], [15, 1],
];

export function initGarden() {
  const canvas = document.getElementById('garden-canvas');
  const playBtn = document.getElementById('garden-play');
  const tempoEl = document.getElementById('garden-tempo');
  const scaleEl = document.getElementById('garden-scale');
  const { ctx, state } = setupCanvas(canvas);

  // grid[c][r] = null | { born, bloom, petals, spin }
  const grid = Array.from({ length: COLS }, () => Array(ROWS).fill(null));
  const plant = (c, r, t = 0) => { grid[c][r] = { born: t, bloom: 0, petals: 5 + (r % 3), spin: rand(0, TAU), sway: rand(0, TAU) }; };
  DEFAULT.forEach(([c, r]) => plant(c, r, -10));

  let playing = false, step = 0, nextTime = 0, timer = 0;
  let visualStep = -1;
  const queue = []; // {step, time}
  let time = 0, hover = null, dragMode = null, playedSteps = 0;
  const motes = [];

  const geom = () => {
    const padX = 16, padTop = 18, padBot = 34;
    const cw = (state.w - padX * 2) / COLS, ch = (state.h - padTop - padBot) / ROWS;
    return { padX, padTop, cw, ch };
  };
  const cellAt = (x, y) => {
    const { padX, padTop, cw, ch } = geom();
    const c = Math.floor((x - padX) / cw), r = ROWS - 1 - Math.floor((y - padTop) / ch);
    if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return null;
    return { c, r };
  };
  const cellCenter = (c, r) => {
    const { padX, padTop, cw, ch } = geom();
    return { x: padX + cw * (c + 0.5), y: padTop + ch * (ROWS - 1 - r + 0.5), cw, ch };
  };

  function note(r, when, vol = 0.12) {
    const scale = SCALES[scaleEl.value] || SCALES.penta;
    const f = mtof(60 + scale[r]);
    tone(f, { type: 'triangle', dur: 0.9, vol, when, harmonics: true, space: 0.7 });
    tone(f / 2, { type: 'sine', dur: 0.6, vol: vol * 0.4, when, space: 0.2 });
  }

  function toggle(c, r, force) {
    const on = !!grid[c][r];
    const want = force ?? !on;
    if (want === on) return;
    if (want) {
      plant(c, r, time);
      note(r, 0, 0.1);
      const { x, y } = cellCenter(c, r);
      const rect = canvas.getBoundingClientRect();
      sparks(rect.left + x, rect.top + y, 8, { colors: [`hsl(${HUES[r]},90%,70%)`, '#fff'], speed: 120 });
    } else {
      grid[c][r] = null;
      noise({ dur: 0.08, vol: 0.06, freq: 400, q: 2 });
    }
  }

  canvas.addEventListener('pointerdown', (e) => {
    audio();
    const p = localPoint(canvas, e);
    const cell = cellAt(p.x, p.y); if (!cell) return;
    dragMode = !grid[cell.c][cell.r];
    toggle(cell.c, cell.r, dragMode);
    canvas.setPointerCapture?.(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = localPoint(canvas, e);
    hover = cellAt(p.x, p.y);
    if (dragMode !== null && hover) toggle(hover.c, hover.r, dragMode);
  });
  const end = () => { dragMode = null; };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('pointerleave', () => { hover = null; });

  // ---------- scheduler (lookahead on the audio clock) ----------
  const stepDur = () => 60 / Number(tempoEl.value) / 2; // eighth notes
  function schedule() {
    const ac = audio(); if (!ac) return;
    while (nextTime < ac.currentTime + 0.12) {
      for (let r = 0; r < ROWS; r++) if (grid[step][r]) note(r, nextTime, 0.11);
      // soft heartbeat on the downbeats
      if (step % 4 === 0) tone(mtof(36), { type: 'sine', dur: 0.25, vol: 0.08, when: nextTime, space: 0 });
      queue.push({ step, time: nextTime });
      nextTime += stepDur();
      step = (step + 1) % COLS;
    }
  }
  function start() {
    const ac = audio(); if (!ac) return;
    playing = true; step = 0; nextTime = ac.currentTime + 0.06;
    timer = setInterval(schedule, 25); schedule();
    playBtn.textContent = '❚❚ Pause';
  }
  function stop() {
    playing = false; clearInterval(timer); queue.length = 0; visualStep = -1;
    playBtn.textContent = '▶ Play';
  }
  playBtn.addEventListener('click', () => (playing ? stop() : start()));

  document.getElementById('garden-clear').addEventListener('click', () => {
    for (let c = 0; c < COLS; c++) for (let r = 0; r < ROWS; r++) grid[c][r] = null;
    noise({ dur: 0.4, vol: 0.12, freq: 800, sweepTo: 200 });
  });
  document.getElementById('garden-random').addEventListener('click', () => {
    for (let c = 0; c < COLS; c++) for (let r = 0; r < ROWS; r++) grid[c][r] = null;
    // a random walk melody + a few chords — always pleasant in these scales
    let r = Math.floor(rand(1, 5));
    for (let c = 0; c < COLS; c++) {
      if (Math.random() < 0.8) plant(c, r, time + c * 0.03);
      if (c % 4 === 0) plant(c, (r + 2) % ROWS, time + c * 0.03);
      if (Math.random() < 0.18) plant(c, clamp(r + 4, 0, ROWS - 1), time + c * 0.03);
      r = clamp(r + Math.floor(rand(-2, 3)), 0, ROWS - 1);
    }
    for (let i = 0; i < 6; i++) tone(mtof(72 + i * 2), { dur: 0.2, vol: 0.05, when: (audio()?.currentTime || 0) + i * 0.03 });
    if (!playing) start();
  });
  scaleEl.addEventListener('change', () => { for (let r = 0; r < ROWS; r++) note(r, (audio()?.currentTime || 0) + r * 0.05, 0.06); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && playing) stop(); });

  // ---------- drawing ----------
  function drawFlower(x, y, size, hue, petals, spin, bloom, glow) {
    const s = size * bloom;
    if (s < 0.5) return;
    ctx.save(); ctx.translate(x, y); ctx.rotate(spin);
    if (glow > 0) { ctx.shadowColor = `hsl(${hue},100%,70%)`; ctx.shadowBlur = 24 * glow; }
    ctx.fillStyle = `hsl(${hue}, 85%, ${62 + glow * 15}%)`;
    for (let i = 0; i < petals; i++) {
      ctx.rotate(TAU / petals);
      ctx.beginPath();
      ctx.ellipse(0, -s * 0.55, s * 0.32, s * 0.55, 0, 0, TAU);
      ctx.fill();
    }
    ctx.shadowBlur = 0;
    ctx.fillStyle = `hsl(${(hue + 40) % 360}, 95%, 75%)`;
    ctx.beginPath(); ctx.arc(0, 0, s * 0.28, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffffff88';
    ctx.beginPath(); ctx.arc(-s * 0.08, -s * 0.08, s * 0.09, 0, TAU); ctx.fill();
    ctx.restore();
  }

  visibleLoop(canvas, (dt) => {
    time += dt;
    const nowT = playing ? now() : 0;
    while (queue.length && queue[0].time <= nowT) {
      visualStep = queue.shift().step;
      playedSteps++;
      for (let r = 0; r < ROWS; r++) {
        const f = grid[visualStep][r];
        if (f) {
          f.hit = 1;
          const { x, y } = cellCenter(visualStep, r);
          for (let k = 0; k < 3; k++) motes.push({ x, y, vx: rand(-20, 20), vy: rand(-60, -20), life: 1, hue: HUES[r] });
        }
      }
      if (playedSteps > COLS * 2 && countFlowers() >= 16) unlock('garden');
    }

    const { w, h } = state;
    const { padX, padTop, cw, ch } = geom();
    // night garden background
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#0d0a28'); bg.addColorStop(1, '#16203a');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);

    // playhead moonbeam
    if (visualStep >= 0) {
      const x = padX + cw * (visualStep + 0.5);
      const beam = ctx.createLinearGradient(x - cw, 0, x + cw, 0);
      beam.addColorStop(0, 'rgba(180,200,255,0)');
      beam.addColorStop(0.5, 'rgba(200,215,255,0.16)');
      beam.addColorStop(1, 'rgba(180,200,255,0)');
      ctx.fillStyle = beam; ctx.fillRect(x - cw, 0, cw * 2, h);
    }

    // soil rows
    for (let r = 0; r < ROWS; r++) {
      const y = padTop + ch * (ROWS - 1 - r);
      ctx.fillStyle = r % 2 ? 'rgba(255,255,255,0.018)' : 'rgba(255,255,255,0.035)';
      ctx.fillRect(padX, y, cw * COLS, ch);
    }
    // beat separators
    for (let c = 4; c < COLS; c += 4) {
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      ctx.fillRect(padX + cw * c - 0.5, padTop, 1, ch * ROWS);
    }

    const size = Math.min(cw, ch) * 0.42;
    for (let c = 0; c < COLS; c++) {
      for (let r = 0; r < ROWS; r++) {
        const { x, y } = cellCenter(c, r);
        const f = grid[c][r];
        if (!f) {
          const hov = hover && hover.c === c && hover.r === r;
          ctx.fillStyle = hov ? `hsla(${HUES[r]},80%,70%,0.5)` : 'rgba(255,255,255,0.09)';
          ctx.beginPath(); ctx.arc(x, y, hov ? 5 : 2, 0, TAU); ctx.fill();
          continue;
        }
        f.bloom = Math.min(1, f.bloom + dt * 3.5);
        f.hit = Math.max(0, (f.hit || 0) - dt * 2.8);
        const ease = 1 - Math.pow(1 - f.bloom, 3);
        const pulse = 1 + f.hit * 0.45;
        const sway = Math.sin(time * 1.6 + f.sway) * 0.12;
        // stem
        ctx.strokeStyle = 'rgba(126, 242, 212, 0.35)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(x, y + ch * 0.48); ctx.quadraticCurveTo(x + sway * 20, y + ch * 0.2, x, y); ctx.stroke();
        drawFlower(x, y, size * pulse, HUES[r], f.petals, f.spin + sway + time * 0.15, ease, f.hit);
      }
    }

    // pollen motes
    for (let i = motes.length - 1; i >= 0; i--) {
      const m = motes[i];
      m.life -= dt * 0.8; if (m.life <= 0) { motes.splice(i, 1); continue; }
      m.x += m.vx * dt; m.y += m.vy * dt; m.vx += Math.sin(time * 3 + i) * 10 * dt;
      ctx.fillStyle = `hsla(${m.hue}, 100%, 80%, ${m.life})`;
      ctx.beginPath(); ctx.arc(m.x, m.y, 2 * m.life + 0.5, 0, TAU); ctx.fill();
    }

    // row labels
    ctx.fillStyle = 'rgba(181,173,219,0.45)';
    ctx.font = '12px "Space Grotesk", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(playing ? '♪ the moon is singing your garden ♪' : 'click & drag to plant · press play', w / 2, h - 12);
    ctx.textAlign = 'start';
  });

  function countFlowers() { let n = 0; for (const col of grid) for (const f of col) if (f) n++; return n; }

  return { stop };
}
