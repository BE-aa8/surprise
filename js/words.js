// Exhibit XV: Word Fountain — type anything; the letters fall and pile up with physics.
import { setupCanvas, visibleLoop, localPoint, rand, pick, TAU, clamp } from './utils.js';
import { tone, pentaNote, noise, mtof } from './audio.js';
import { unlock, bump } from './achievements.js';

const COLORS = ['#ffd36e', '#ff7eb6', '#7ef2d4', '#8ec5ff', '#b18cff', '#ff9a5a', '#ffffff'];
const SUGGEST = ['you are wonderful', 'hello universe', 'surprise!', 'snacks', 'mochi', 'good vibes only', 'wow', 'yay'];

export function initWords() {
  const canvas = document.getElementById('words-canvas');
  const input = document.getElementById('words-input');
  const form = document.getElementById('words-form');
  const { ctx, state } = setupCanvas(canvas);
  const letters = [];
  let drag = null, time = 0, typedTotal = 0;

  // Simple circle-body physics: gravity, wall/floor bounces, circle collisions.
  function addLetter(ch, x, y, i = 0) {
    const size = rand(30, 46);
    letters.push({
      ch, x, y, vx: rand(-60, 60), vy: rand(-80, 20), r: size * 0.42, size,
      rot: rand(-0.5, 0.5), vr: rand(-3, 3), color: pick(COLORS),
      font: Math.random() < 0.5 ? 'Fraunces, Georgia, serif' : '"Space Grotesk", sans-serif',
      born: time + i * 0.05,
    });
    if (letters.length > 260) letters.splice(0, letters.length - 260);
  }

  function shout(text, silent = false) {
    const chars = [...text].filter((c) => c.trim());
    if (!chars.length) return;
    const startX = state.w / 2 - (chars.length * 22) / 2;
    chars.forEach((c, i) => setTimeout(() => {
      addLetter(c, clamp(startX + i * 22, 30, state.w - 30), -20, i);
      if (!silent) tone(pentaNote(i % 10, 64), { dur: 0.25, vol: 0.05, type: 'triangle' });
    }, i * 45));
    if (silent) return;
    typedTotal = bump('letters', chars.length);
    if (typedTotal >= 50) unlock('words');
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    shout(input.value.slice(0, 60));
    input.value = '';
  });
  document.getElementById('words-suggest').addEventListener('click', () => shout(pick(SUGGEST)));
  document.getElementById('words-quake').addEventListener('click', () => {
    for (const l of letters) { l.vy -= rand(300, 700); l.vx += rand(-250, 250); l.vr += rand(-10, 10); }
    noise({ dur: 0.4, vol: 0.2, freq: 120, type: 'lowpass' });
  });
  document.getElementById('words-clear').addEventListener('click', () => {
    for (const l of letters) { l.dying = true; l.vy = -rand(100, 300); }
    tone(mtof(72), { dur: 0.5, vol: 0.06, slideTo: mtof(96) });
  });

  canvas.addEventListener('pointerdown', (e) => {
    const p = localPoint(canvas, e);
    let best = null, bd = 40;
    for (const l of letters) { const d = Math.hypot(l.x - p.x, l.y - p.y); if (d < bd) { bd = d; best = l; } }
    if (best) { drag = { l: best, lx: p.x, ly: p.y }; canvas.setPointerCapture?.(e.pointerId); tone(mtof(76), { dur: 0.1, vol: 0.05 }); }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const p = localPoint(canvas, e);
    drag.l.vx = (p.x - drag.lx) / 0.016; drag.l.vy = (p.y - drag.ly) / 0.016;
    drag.l.x = p.x; drag.l.y = p.y; drag.lx = p.x; drag.ly = p.y;
  });
  const release = () => { if (drag) { drag.l.vx = clamp(drag.l.vx, -1500, 1500); drag.l.vy = clamp(drag.l.vy, -1500, 1500); drag = null; } };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);

  // Start with a greeting.
  setTimeout(() => shout('hello you', true), 400);

  visibleLoop(canvas, (dt) => {
    time += dt;
    const { w, h } = state;
    const sub = 3, sdt = dt / sub;
    for (let s = 0; s < sub; s++) {
      for (const l of letters) {
        if (drag && drag.l === l) continue;
        l.vy += (l.dying ? -900 : 1400) * sdt;
        l.x += l.vx * sdt; l.y += l.vy * sdt; l.rot += l.vr * sdt;
        if (l.dying) continue;
        if (l.y > h - l.r) { l.y = h - l.r; if (l.vy > 200 && Math.random() < 0.05) noise({ dur: 0.03, vol: 0.04, freq: 800 }); l.vy *= -0.3; l.vx *= 0.92; l.vr *= 0.8; }
        if (l.x < l.r) { l.x = l.r; l.vx *= -0.5; }
        if (l.x > w - l.r) { l.x = w - l.r; l.vx *= -0.5; }
      }
      // pairwise collisions (n is small)
      for (let i = 0; i < letters.length; i++) {
        const a = letters[i]; if (a.dying) continue;
        for (let k = i + 1; k < letters.length; k++) {
          const b = letters[k]; if (b.dying) continue;
          const dx = b.x - a.x, dy = b.y - a.y, min = a.r + b.r;
          const d2 = dx * dx + dy * dy;
          if (d2 >= min * min || d2 === 0) continue;
          const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, push = (min - d) / 2;
          a.x -= nx * push; a.y -= ny * push; b.x += nx * push; b.y += ny * push;
          const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
          if (rv < 0) { const imp = -rv * 0.6; a.vx -= nx * imp; a.vy -= ny * imp; b.vx += nx * imp; b.vy += ny * imp; a.vr += (Math.random() - 0.5) * 0.5; }
        }
      }
    }
    for (let i = letters.length - 1; i >= 0; i--) if (letters[i].dying && letters[i].y < -60) letters.splice(i, 1);

    // draw
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#120c30'); bg.addColorStop(1, '#1e1446');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const l of letters) {
      ctx.save(); ctx.translate(l.x, l.y); ctx.rotate(l.rot);
      ctx.font = `800 ${l.size}px ${l.font}`;
      ctx.shadowColor = l.color; ctx.shadowBlur = drag && drag.l === l ? 24 : 8;
      ctx.fillStyle = l.color; ctx.fillText(l.ch, 0, 2);
      ctx.restore();
    }
    ctx.shadowBlur = 0; ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic';
  });
}
