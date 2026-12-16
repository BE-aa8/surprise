// Finale: fireworks over the letter.
import { setupCanvas, visibleLoop, localPoint, rand, pick, TAU } from './utils.js';
import { noise, tone, now } from './audio.js';
import { unlock, bump } from './achievements.js';

const PALETTES = [
  ['#ffd36e', '#fff1c1'], ['#ff7eb6', '#ffd1e6'], ['#7ef2d4', '#d4fff4'],
  ['#8ec5ff', '#e0f0ff'], ['#b18cff', '#e8dcff'], ['#ff9a5a', '#ffe0c8'],
];

export function initFinale() {
  const section = document.getElementById('finale');
  const canvas = document.getElementById('fireworks');
  const { ctx, state } = setupCanvas(canvas);
  const rockets = [], parts = [];
  let auto = 0, seenFinale = false;

  function launch(tx, ty, user = false) {
    rockets.push({ x: tx + rand(-30, 30), y: state.h + 10, tx, ty, vy: -rand(700, 900), pal: pick(PALETTES), trail: [] });
    noise({ dur: 0.6, vol: 0.05, freq: 1500, sweepTo: 4000, q: 2 });
    if (user && bump('fireworks') >= 20) unlock('fireworks');
  }
  function explode(r) {
    const shape = pick(['ring', 'burst', 'burst', 'heart', 'willow']);
    const n = shape === 'ring' ? 60 : 90;
    for (let i = 0; i < n; i++) {
      let a = (i / n) * TAU, s;
      let vx, vy;
      if (shape === 'heart') {
        const t = a;
        vx = 16 * Math.pow(Math.sin(t), 3); vy = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
        vx *= 14; vy *= 14;
      } else {
        s = shape === 'ring' ? 260 : rand(60, 340);
        if (shape === 'burst') a = rand(0, TAU);
        vx = Math.cos(a) * s; vy = Math.sin(a) * s;
      }
      parts.push({ x: r.x, y: r.y, vx, vy, life: rand(1.2, 2), max: 2, c: pick(r.pal), g: shape === 'willow' ? 60 : 140, drag: shape === 'willow' ? 0.975 : 0.985, sz: rand(1.5, 2.8) });
    }
    noise({ dur: 1.1, vol: 0.28, freq: 1000, sweepTo: 60, type: 'lowpass' });
    tone(60, { dur: 0.5, vol: 0.2, slideTo: 30, space: 0 });
    // crackle
    for (let i = 0; i < 8; i++) noise({ dur: 0.03, vol: 0.05, freq: 5000, q: 3, when: now() + 0.4 + Math.random() * 0.6 });
  }

  canvas.addEventListener('pointerdown', (e) => {
    const p = localPoint(canvas, e);
    launch(p.x, p.y, true);
  });

  visibleLoop(section, (dt) => {
    const { w, h } = state;
    if (!seenFinale) { seenFinale = true; }
    auto -= dt;
    if (auto <= 0) { launch(rand(w * 0.1, w * 0.9), rand(h * 0.1, h * 0.45)); auto = rand(1.2, 2.8); }

    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'lighter';

    for (let i = rockets.length - 1; i >= 0; i--) {
      const r = rockets[i];
      r.y += r.vy * dt;
      r.x += (r.tx - r.x) * Math.min(1, dt * 2);
      ctx.fillStyle = '#fff6d0';
      ctx.beginPath(); ctx.arc(r.x, r.y, 2, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(255,200,120,0.5)';
      ctx.beginPath(); ctx.arc(r.x + rand(-1, 1), r.y + 8, 1.5, 0, TAU); ctx.fill();
      if (r.y <= r.ty) { rockets.splice(i, 1); explode(r); }
    }
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.life -= dt; if (p.life <= 0) { parts.splice(i, 1); continue; }
      p.vx *= p.drag; p.vy = p.vy * p.drag + p.g * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      const a = Math.min(1, p.life);
      ctx.fillStyle = p.c;
      ctx.globalAlpha = a * (0.7 + Math.random() * 0.3);
      ctx.beginPath(); ctx.arc(p.x, p.y, p.sz, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  });

  return { launch };
}
