// Exhibit VII: The Midnight Aquarium — flocking fish (boids) you can feed.
import { setupCanvas, visibleLoop, localPoint, rand, pick, TAU, clamp, dist } from './utils.js';
import { tone, mtof, noise, pop, pentaNote } from './audio.js';
import { sparks } from './fx.js';
import { unlock, bump } from './achievements.js';

const NAMES = ['Bubbles', 'Captain Fin', 'Sushi (no)', 'Gill Murray', 'Finnegan', 'Nemo\'s cousin', 'Splash', 'Dory-ish', 'Sir Swims-a-lot', 'Glub', 'Wanda', 'Fishy McFishface', 'Coral', 'Pickles', 'Admiral Bloop'];

export function initAquarium() {
  const canvas = document.getElementById('aqua-canvas');
  const countEl = document.getElementById('aqua-count');
  const { ctx, state } = setupCanvas(canvas, () => seedScenery());

  const fish = [];
  const food = [];
  const bubbles = [];
  let weeds = [], rocks = [];
  let time = 0, pointer = null, scare = 0, fed = 0;

  function makeFish(x, y, big = false) {
    const hue = pick([12, 28, 45, 195, 280, 330, 160, 0]);
    const f = {
      x: x ?? rand(60, state.w - 60), y: y ?? rand(40, state.h - 80),
      vx: rand(-40, 40), vy: rand(-20, 20),
      size: big ? rand(16, 20) : rand(7, 13), hue,
      stripe: Math.random() < 0.4, phase: rand(0, TAU), full: 0,
      name: pick(NAMES), born: time,
    };
    fish.push(f);
    countEl.textContent = fish.length;
    return f;
  }

  function seedScenery() {
    weeds = Array.from({ length: Math.round(state.w / 55) }, () => ({
      x: rand(0, state.w), h: rand(50, state.h * 0.45), segs: Math.floor(rand(6, 11)), hue: rand(120, 170), ph: rand(0, TAU), w: rand(3, 7),
    }));
    rocks = Array.from({ length: Math.round(state.w / 90) }, () => ({ x: rand(0, state.w), r: rand(14, 40), shade: rand(18, 30) }));
  }

  for (let i = 0; i < 22; i++) makeFish(rand(60, 700), rand(40, 300));

  canvas.addEventListener('pointermove', (e) => { pointer = localPoint(canvas, e); });
  canvas.addEventListener('pointerleave', () => { pointer = null; });
  canvas.addEventListener('pointerdown', (e) => {
    const p = localPoint(canvas, e);
    for (let i = 0; i < 5; i++) food.push({ x: p.x + rand(-14, 14), y: Math.min(p.y, 30) + rand(-6, 6), vy: rand(10, 25), life: 14 });
    noise({ dur: 0.08, vol: 0.06, freq: 2500, q: 4 });
    tone(mtof(84), { dur: 0.1, vol: 0.03, space: 0.2 });
  });

  document.getElementById('aqua-add').addEventListener('click', () => {
    const f = makeFish(rand(80, state.w - 80), -10, Math.random() < 0.2);
    f.vy = 120;
    tone(pentaNote(fish.length % 10, 62), { dur: 0.4, vol: 0.08, type: 'triangle', slideTo: pentaNote(fish.length % 10, 74) });
    const r = canvas.getBoundingClientRect();
    sparks(r.left + f.x, r.top + 10, 12, { colors: [`hsl(${f.hue},90%,65%)`, '#fff'], speed: 120 });
    if (fish.length > 60) { fish.shift(); countEl.textContent = fish.length; }
  });
  document.getElementById('aqua-tap').addEventListener('click', () => {
    scare = 1.2;
    noise({ dur: 0.12, vol: 0.3, freq: 300, q: 1 });
    tone(110, { dur: 0.3, vol: 0.15, space: 0 });
    canvas.animate([{ transform: 'translateX(-4px)' }, { transform: 'translateX(4px)' }, { transform: 'none' }], { duration: 160 });
  });

  function drawFish(f) {
    const ang = Math.atan2(f.vy, f.vx);
    const sp = Math.hypot(f.vx, f.vy);
    const s = f.size * (1 + f.full * 0.25);
    const wag = Math.sin(time * (6 + sp * 0.06) + f.phase) * 0.45;
    ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(ang);
    // tail
    ctx.fillStyle = `hsl(${f.hue}, 85%, 52%)`;
    ctx.save(); ctx.translate(-s * 0.9, 0); ctx.rotate(wag);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-s * 0.9, -s * 0.6); ctx.quadraticCurveTo(-s * 0.6, 0, -s * 0.9, s * 0.6); ctx.closePath(); ctx.fill();
    ctx.restore();
    // body
    const g = ctx.createLinearGradient(0, -s * 0.6, 0, s * 0.6);
    g.addColorStop(0, `hsl(${f.hue}, 90%, 66%)`); g.addColorStop(1, `hsl(${f.hue}, 80%, 42%)`);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(0, 0, s, s * 0.58, 0, 0, TAU); ctx.fill();
    if (f.stripe) {
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.fillRect(-s * 0.15, -s * 0.55, s * 0.18, s * 1.1);
    }
    // fin
    ctx.fillStyle = `hsla(${f.hue}, 90%, 75%, 0.7)`;
    ctx.beginPath(); ctx.ellipse(-s * 0.1, s * 0.35, s * 0.35, s * 0.14, 0.6 + wag * 0.4, 0, TAU); ctx.fill();
    // eye
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(s * 0.55, -s * 0.12, s * 0.18, 0, TAU); ctx.fill();
    ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(s * 0.6, -s * 0.12, s * 0.09, 0, TAU); ctx.fill();
    ctx.restore();
  }

  visibleLoop(canvas, (dt) => {
    time += dt;
    const { w, h } = state;
    const floor = h - 28;
    scare = Math.max(0, scare - dt);

    // ---- food ----
    for (let i = food.length - 1; i >= 0; i--) {
      const p = food[i];
      p.y = Math.min(floor - 3, p.y + p.vy * dt); p.x += Math.sin(time * 2 + i) * 6 * dt;
      p.life -= dt; if (p.life <= 0) food.splice(i, 1);
    }

    // ---- boids ----
    for (const f of fish) {
      let ax = 0, ay = 0, cx = 0, cy = 0, avx = 0, avy = 0, n = 0;
      for (const o of fish) {
        if (o === f) continue;
        const dx = o.x - f.x, dy = o.y - f.y, d = Math.hypot(dx, dy);
        if (d < 70) {
          n++; cx += o.x; cy += o.y; avx += o.vx; avy += o.vy;
          if (d < f.size * 2.4 + 6) { ax -= (dx / (d || 1)) * 140; ay -= (dy / (d || 1)) * 140; }
        }
      }
      if (n) {
        ax += (cx / n - f.x) * 0.6; ay += (cy / n - f.y) * 0.6;
        ax += (avx / n - f.vx) * 0.9; ay += (avy / n - f.vy) * 0.9;
      }
      // food seeking
      let best = null, bd = 220;
      for (const p of food) { const d = dist(p.x, p.y, f.x, f.y); if (d < bd) { bd = d; best = p; } }
      if (best) {
        ax += (best.x - f.x) * 3; ay += (best.y - f.y) * 3;
        if (bd < f.size + 4) {
          food.splice(food.indexOf(best), 1);
          f.full = Math.min(1, f.full + 0.35);
          pop();
          fed = bump('fishfood');
          if (fed >= 20) unlock('fish');
        }
      }
      // curious about the cursor (unless scared)
      if (pointer) {
        const d = dist(pointer.x, pointer.y, f.x, f.y);
        if (scare > 0 || d < 40) { ax -= (pointer.x - f.x) * 4; ay -= (pointer.y - f.y) * 4; }
        else if (d < 200) { ax += (pointer.x - f.x) * 0.25; ay += (pointer.y - f.y) * 0.25; }
      }
      if (scare > 0) { ax += rand(-600, 600); ay += rand(-600, 600); }
      // walls
      const m = 50;
      if (f.x < m) ax += (m - f.x) * 8; if (f.x > w - m) ax -= (f.x - (w - m)) * 8;
      if (f.y < m) ay += (m - f.y) * 8; if (f.y > floor - m) ay -= (f.y - (floor - m)) * 8;
      // wander
      ax += Math.cos(time * 0.7 + f.phase * 3) * 30; ay += Math.sin(time * 0.9 + f.phase) * 18;

      f.vx += ax * dt; f.vy += ay * dt;
      const sp = Math.hypot(f.vx, f.vy);
      const max = (scare > 0 ? 320 : 110) + f.size * 3, min = 25;
      const k = sp > max ? max / sp : sp < min ? min / (sp || 1) : 1;
      f.vx *= k; f.vy *= k;
      f.x += f.vx * dt; f.y += f.vy * dt;
      f.x = clamp(f.x, 5, w - 5); f.y = clamp(f.y, 5, floor - 5);
      f.full = Math.max(0, f.full - dt * 0.03);
      if (Math.random() < dt * 0.15) bubbles.push({ x: f.x, y: f.y, r: rand(1.5, 3), vy: rand(30, 60) });
    }

    // ---- draw ----
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#0b3a5c'); bg.addColorStop(0.6, '#08233f'); bg.addColorStop(1, '#05142a');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    // light rays
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 5; i++) {
      const x = ((i + 0.5) / 5) * w + Math.sin(time * 0.3 + i) * 40;
      const gr = ctx.createLinearGradient(0, 0, 0, h * 0.9);
      gr.addColorStop(0, 'rgba(140,220,255,0.10)'); gr.addColorStop(1, 'rgba(140,220,255,0)');
      ctx.fillStyle = gr;
      ctx.beginPath(); ctx.moveTo(x - 20, 0); ctx.lineTo(x + 30, 0); ctx.lineTo(x + 110, h); ctx.lineTo(x - 30, h); ctx.fill();
    }
    ctx.restore();
    // sand & rocks
    ctx.fillStyle = '#2a2a3a';
    for (const r of rocks) { ctx.fillStyle = `hsl(230, 15%, ${r.shade}%)`; ctx.beginPath(); ctx.ellipse(r.x, floor + 6, r.r, r.r * 0.7, 0, Math.PI, TAU); ctx.fill(); }
    const sand = ctx.createLinearGradient(0, floor, 0, h);
    sand.addColorStop(0, '#c9a96e'); sand.addColorStop(1, '#8a6d45');
    ctx.fillStyle = sand; ctx.fillRect(0, floor, w, h - floor);
    // seaweed
    for (const wd of weeds) {
      ctx.strokeStyle = `hsl(${wd.hue}, 55%, 35%)`; ctx.lineWidth = wd.w; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(wd.x, floor + 2);
      for (let s = 1; s <= wd.segs; s++) {
        const t = s / wd.segs;
        ctx.lineTo(wd.x + Math.sin(time * 1.3 + wd.ph + s * 0.6) * 14 * t, floor - wd.h * t);
      }
      ctx.stroke();
    }
    // treasure chest
    const tx = w * 0.82, ty = floor - 6;
    ctx.fillStyle = '#6b3e1f'; ctx.fillRect(tx - 24, ty - 18, 48, 22);
    ctx.fillStyle = '#8a5428'; ctx.beginPath(); ctx.ellipse(tx, ty - 18, 24, 10, 0, Math.PI, TAU); ctx.fill();
    ctx.fillStyle = '#ffd36e'; ctx.fillRect(tx - 3, ty - 16, 6, 7);
    if (Math.sin(time * 0.8) > 0.97) bubbles.push({ x: tx, y: ty - 24, r: rand(2, 5), vy: rand(40, 70) });
    // food
    ctx.fillStyle = '#e8b45a';
    for (const p of food) { ctx.beginPath(); ctx.arc(p.x, p.y, 2.2, 0, TAU); ctx.fill(); }
    // fish
    for (const f of fish) drawFish(f);
    // bubbles
    ctx.strokeStyle = 'rgba(200,240,255,0.5)'; ctx.lineWidth = 1;
    for (let i = bubbles.length - 1; i >= 0; i--) {
      const b = bubbles[i];
      b.y -= b.vy * dt; b.x += Math.sin(time * 3 + i) * 10 * dt;
      if (b.y < -5) { bubbles.splice(i, 1); continue; }
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, TAU); ctx.stroke();
    }
    // name tag of the fish nearest the cursor
    if (pointer) {
      let near = null, nd = 50;
      for (const f of fish) { const d = dist(f.x, f.y, pointer.x, pointer.y); if (d < nd) { nd = d; near = f; } }
      if (near) {
        ctx.font = 'italic 14px Fraunces, Georgia, serif'; ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.fillText(near.name, near.x, near.y - near.size - 10);
        ctx.textAlign = 'start';
      }
    }
    // glass reflection
    ctx.fillStyle = 'rgba(255,255,255,0.04)';
    ctx.beginPath(); ctx.moveTo(w * 0.05, 0); ctx.lineTo(w * 0.12, 0); ctx.lineTo(w * 0.04, h); ctx.lineTo(0, h); ctx.lineTo(0, h * 0.7); ctx.fill();
  });
}
