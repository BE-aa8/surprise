// Exhibit XIV: Firefly Meadow — catch fireflies in a jar, then let them go.
import { setupCanvas, visibleLoop, localPoint, rand, TAU, clamp, dist } from './utils.js';
import { tone, pentaNote, sparkle, chime, now } from './audio.js';
import { sparks, floatText } from './fx.js';
import { unlock, bump } from './achievements.js';

export function initFireflies() {
  const canvas = document.getElementById('ff-canvas');
  const jarEl = document.getElementById('ff-jar-count');
  const { ctx, state } = setupCanvas(canvas, () => seedGrass());

  const flies = [];
  const jarred = [];
  let grass = [], time = 0, pointer = null, caughtTotal = 0;
  const jar = () => ({ x: state.w - 90, y: state.h - 150, w: 80, h: 110 });

  function spawn(x, y) {
    flies.push({
      x: x ?? rand(30, state.w - 160), y: y ?? rand(40, state.h - 90),
      vx: rand(-20, 20), vy: rand(-20, 20), ph: rand(0, TAU), rate: rand(0.6, 1.4),
      hue: rand(55, 95), wander: rand(0, TAU),
    });
  }
  for (let i = 0; i < 34; i++) spawn();

  function seedGrass() {
    grass = Array.from({ length: Math.round(state.w / 6) }, (_, i) => ({ x: (i / Math.round(state.w / 6)) * state.w + rand(-3, 3), h: rand(20, 70), ph: rand(0, TAU), shade: rand(20, 34) }));
  }

  canvas.addEventListener('pointermove', (e) => { pointer = localPoint(canvas, e); });
  canvas.addEventListener('pointerleave', () => { pointer = null; });
  canvas.addEventListener('pointerdown', (e) => {
    const p = localPoint(canvas, e);
    const j = jar();
    // clicking the jar releases everyone
    if (p.x > j.x - j.w / 2 && p.x < j.x + j.w / 2 && p.y > j.y - j.h / 2 - 20 && p.y < j.y + j.h / 2) {
      if (!jarred.length) return;
      for (const f of jarred.splice(0)) { f.x = j.x + rand(-20, 20); f.y = j.y - j.h / 2; f.vy = -rand(60, 140); f.vx = rand(-80, 80); flies.push(f); }
      jarEl.textContent = 0;
      chime(79);
      const r = canvas.getBoundingClientRect();
      sparks(r.left + j.x, r.top + j.y - j.h / 2, 30, { colors: ['#e8ff8a', '#fff'], speed: 200 });
      floatText(r.left + j.x, r.top + j.y - j.h / 2 - 10, 'be free! ✨', { size: 18 });
      unlock('fireflies');
      return;
    }
    // catch the nearest lit firefly within reach
    let best = -1, bd = 46;
    flies.forEach((f, i) => { const d = dist(f.x, f.y, p.x, p.y); if (d < bd) { bd = d; best = i; } });
    if (best >= 0) {
      const [f] = flies.splice(best, 1);
      f.target = true;
      jarred.push(f);
      jarEl.textContent = jarred.length;
      caughtTotal = bump('fireflies');
      tone(pentaNote(jarred.length % 10, 69), { dur: 0.6, vol: 0.07, harmonics: true });
      const r = canvas.getBoundingClientRect();
      sparks(r.left + f.x, r.top + f.y, 10, { colors: ['#e8ff8a', '#fff'], speed: 90 });
      if (flies.length < 10) for (let i = 0; i < 6; i++) setTimeout(() => spawn(rand(30, state.w - 160), state.h - 60), i * 500);
    } else {
      tone(pentaNote(0, 57), { dur: 0.15, vol: 0.03 });
    }
  });
  document.getElementById('ff-lights').addEventListener('click', () => {
    // a synchronised flash, like real fireflies sometimes do
    for (const f of flies) f.ph = 0;
    for (const f of jarred) f.ph = 0;
    sparkle();
    for (let i = 0; i < 4; i++) tone(pentaNote(5 + i * 2, 60), { dur: 1.4, vol: 0.05, when: now() + i * 0.12, harmonics: true });
  });

  visibleLoop(canvas, (dt) => {
    time += dt;
    const { w, h } = state;
    const j = jar();
    // sky
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#0a0b2a'); sky.addColorStop(0.7, '#14244a'); sky.addColorStop(1, '#1d3a3a');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);
    // distant hills
    ctx.fillStyle = '#0f2030';
    ctx.beginPath(); ctx.moveTo(0, h);
    for (let x = 0; x <= w; x += 20) ctx.lineTo(x, h - 110 - Math.sin(x * 0.006) * 30 - Math.sin(x * 0.017) * 12);
    ctx.lineTo(w, h); ctx.fill();
    ctx.fillStyle = '#132a2a';
    ctx.beginPath(); ctx.moveTo(0, h);
    for (let x = 0; x <= w; x += 20) ctx.lineTo(x, h - 60 - Math.sin(x * 0.01 + 1) * 18);
    ctx.lineTo(w, h); ctx.fill();

    // fireflies
    for (const f of flies) {
      f.wander += rand(-2, 2) * dt;
      f.vx += Math.cos(f.wander) * 40 * dt; f.vy += Math.sin(f.wander) * 40 * dt;
      if (pointer) { const d = dist(pointer.x, pointer.y, f.x, f.y); if (d < 70) { f.vx += (f.x - pointer.x) / d * 120 * dt; f.vy += (f.y - pointer.y) / d * 120 * dt; } }
      f.vx *= Math.pow(0.4, dt); f.vy *= Math.pow(0.4, dt);
      f.x = clamp(f.x + f.vx * dt, 10, w - 10); f.y = clamp(f.y + f.vy * dt, 10, h - 30);
    }
    const drawFly = (f, x, y, scale = 1) => {
      f.ph += dt * f.rate;
      const glow = Math.max(0, Math.sin(f.ph * 2.2)) ** 3;
      const r = 14 * scale * (0.4 + glow);
      if (glow > 0.02) {
        const g = ctx.createRadialGradient(x, y, 0, x, y, r * 2.5);
        g.addColorStop(0, `hsla(${f.hue}, 100%, 75%, ${0.9 * glow})`); g.addColorStop(1, `hsla(${f.hue}, 100%, 60%, 0)`);
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r * 2.5, 0, TAU); ctx.fill();
      }
      ctx.fillStyle = `hsla(${f.hue}, 100%, ${50 + glow * 40}%, ${0.4 + glow * 0.6})`;
      ctx.beginPath(); ctx.arc(x, y, 1.8 * scale, 0, TAU); ctx.fill();
    };
    ctx.globalCompositeOperation = 'lighter';
    for (const f of flies) drawFly(f, f.x, f.y);
    ctx.globalCompositeOperation = 'source-over';

    // grass in front
    for (const g of grass) {
      ctx.strokeStyle = `hsl(150, 35%, ${g.shade}%)`; ctx.lineWidth = 2;
      const sway = Math.sin(time * 1.2 + g.ph + g.x * 0.01) * 6;
      ctx.beginPath(); ctx.moveTo(g.x, h); ctx.quadraticCurveTo(g.x + sway * 0.4, h - g.h * 0.5, g.x + sway, h - g.h); ctx.stroke();
    }

    // the jar
    ctx.save();
    ctx.translate(j.x, j.y);
    ctx.fillStyle = 'rgba(200,230,255,0.08)';
    ctx.strokeStyle = 'rgba(200,230,255,0.5)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(-j.w / 2, -j.h / 2, j.w, j.h, 14); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#8a6d45'; ctx.fillRect(-j.w / 2 + 4, -j.h / 2 - 14, j.w - 8, 14);
    ctx.globalCompositeOperation = 'lighter';
    jarred.forEach((f, i) => {
      const fx = Math.sin(time * f.rate + i) * (j.w * 0.32), fy = Math.cos(time * f.rate * 1.3 + i * 2) * (j.h * 0.34);
      drawFly(f, fx, fy, 0.9);
    });
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fillRect(-j.w / 2 + 8, -j.h / 2 + 10, 6, j.h - 30);
    ctx.restore();
    ctx.fillStyle = 'rgba(181,173,219,0.7)'; ctx.font = '12px "Space Grotesk", sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(jarred.length ? 'click the jar to set them free' : 'your jar', j.x, j.y + j.h / 2 + 18);
    if (!caughtTotal) ctx.fillText('click a firefly to catch it (they\'re a bit shy)', w / 2 - 60, 26);
    ctx.textAlign = 'start';
  });
}
