// Exhibit X: The Snow Globe — grab it and shake it.
import { setupCanvas, visibleLoop, localPoint, rand, TAU, clamp, dist } from './utils.js';
import { tone, mtof, noise, now, chime } from './audio.js';
import { unlock } from './achievements.js';

export function initSnowGlobe() {
  const canvas = document.getElementById('globe-canvas');
  const { ctx, state } = setupCanvas(canvas);
  const flakes = Array.from({ length: 420 }, () => ({ x: rand(-1, 1), y: rand(0.55, 0.62), vx: 0, vy: 0, r: rand(0.8, 2.4), settled: true }));
  const globe = { ox: 0, oy: 0, vx: 0, vy: 0 }; // offset of the globe from rest
  let grab = null, time = 0, energy = 0, jingleT = 0;
  const lights = Array.from({ length: 9 }, (_, i) => ({ i, hue: [0, 45, 120, 200, 300][i % 5] }));

  const geom = () => {
    const R = Math.min(state.w * 0.32, state.h * 0.36);
    return { cx: state.w / 2 + globe.ox, cy: state.h * 0.44 + globe.oy, R };
  };

  canvas.addEventListener('pointerdown', (e) => {
    const p = localPoint(canvas, e), { cx, cy, R } = geom();
    if (dist(p.x, p.y, cx, cy) < R * 1.3) { grab = { px: p.x, py: p.y, lastX: p.x, lastY: p.y }; canvas.setPointerCapture?.(e.pointerId); canvas.style.cursor = 'grabbing'; }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!grab) return;
    const p = localPoint(canvas, e);
    const dx = p.x - grab.lastX, dy = p.y - grab.lastY;
    grab.lastX = p.x; grab.lastY = p.y;
    globe.ox = clamp(p.x - grab.px, -120, 120); globe.oy = clamp(p.y - grab.py, -80, 80);
    const jolt = Math.hypot(dx, dy);
    if (jolt > 4) {
      energy = Math.min(10, energy + jolt * 0.02);
      for (const f of flakes) {
        f.settled = false;
        f.vx -= dx * rand(0.0015, 0.004); f.vy -= dy * rand(0.0015, 0.004) + rand(0, 0.004) * jolt * 0.1;
      }
      if (jolt > 25) noise({ dur: 0.06, vol: Math.min(0.12, jolt / 600), freq: 5000, q: 1, type: 'highpass' });
    }
  });
  const release = () => { if (grab) { grab = null; canvas.style.cursor = ''; } };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);

  visibleLoop(canvas, (dt) => {
    time += dt;
    const { w, h } = state;
    // spring the globe back home when released
    if (!grab) {
      globe.vx += -globe.ox * 120 * dt; globe.vy += -globe.oy * 120 * dt;
      globe.vx *= Math.pow(0.02, dt); globe.vy *= Math.pow(0.02, dt);
      globe.ox += globe.vx * dt; globe.oy += globe.vy * dt;
    }
    energy = Math.max(0, energy - dt * 0.8);
    if (energy > 8) unlock('snow');
    jingleT -= dt;
    if (energy > 3 && jingleT <= 0) {
      jingleT = 0.18;
      tone(mtof([84, 88, 91, 96][Math.floor(rand(0, 4))]), { dur: 0.4, vol: 0.03, type: 'sine', harmonics: true });
    }

    const { cx, cy, R } = geom();
    // flakes live in globe-space: x,y in [-1,1]
    let airborne = 0;
    for (const f of flakes) {
      if (f.settled) continue;
      airborne++;
      f.vy += 0.06 * dt; // gentle gravity
      f.vx += Math.sin(time * 1.3 + f.r * 9) * 0.02 * dt;
      f.vx *= Math.pow(0.35, dt); f.vy *= Math.pow(0.35, dt);
      f.x += f.vx; f.y += f.vy;
      const d = Math.hypot(f.x, f.y);
      if (d > 0.94) { f.x *= 0.94 / d; f.y *= 0.94 / d; f.vx *= -0.3; f.vy *= -0.3; }
      const ground = 0.56 + Math.abs(f.x) * 0.06;
      if (f.y > ground && Math.abs(f.vy) < 0.004) { f.y = ground + rand(0, 0.05); f.settled = true; }
    }

    // ---- draw ----
    ctx.clearRect(0, 0, w, h);
    const bg = ctx.createRadialGradient(w / 2, h * 0.45, 10, w / 2, h / 2, Math.max(w, h) * 0.7);
    bg.addColorStop(0, '#22184d'); bg.addColorStop(1, '#0a0720');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);

    // base (stays still, globe moves on it)
    const bx = w / 2, by = h * 0.44 + R * 0.86;
    ctx.fillStyle = '#5a2f1a';
    ctx.beginPath(); ctx.moveTo(bx - R * 0.95, by); ctx.lineTo(bx + R * 0.95, by); ctx.lineTo(bx + R * 1.1, by + R * 0.42); ctx.lineTo(bx - R * 1.1, by + R * 0.42); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#7a4325'; ctx.fillRect(bx - R * 1.1, by + R * 0.36, R * 2.2, R * 0.1);
    ctx.fillStyle = '#ffd36e'; ctx.font = `italic ${Math.round(R * 0.11)}px Fraunces, Georgia, serif`; ctx.textAlign = 'center';
    ctx.fillText('a tiny winter, for you', bx, by + R * 0.27); ctx.textAlign = 'start';

    // inside the globe
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.clip();
    const inner = ctx.createLinearGradient(0, cy - R, 0, cy + R);
    inner.addColorStop(0, '#1a2b5e'); inner.addColorStop(1, '#3b4d8a');
    ctx.fillStyle = inner; ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
    // aurora
    for (let k = 0; k < 3; k++) {
      ctx.strokeStyle = `hsla(${150 + k * 30}, 90%, 60%, 0.18)`; ctx.lineWidth = R * 0.08;
      ctx.beginPath();
      for (let x = -1; x <= 1; x += 0.05) {
        const y = -0.45 + Math.sin(x * 3 + time * 0.6 + k) * 0.08 + k * 0.07;
        x === -1 ? ctx.moveTo(cx + x * R, cy + y * R) : ctx.lineTo(cx + x * R, cy + y * R);
      }
      ctx.stroke();
    }
    // snowy ground
    ctx.fillStyle = '#eef3ff';
    ctx.beginPath(); ctx.ellipse(cx, cy + R * 0.72, R * 1.1, R * 0.32, 0, 0, TAU); ctx.fill();
    // trees
    for (const [tx, ts] of [[-0.6, 0.9], [-0.42, 0.65], [0.55, 0.8], [0.72, 0.6]]) {
      const x = cx + tx * R, y = cy + R * 0.5, s = R * 0.3 * ts;
      ctx.fillStyle = '#1f5e4a';
      for (let l = 0; l < 3; l++) { ctx.beginPath(); ctx.moveTo(x, y - s * (1.2 - l * 0.35) - s * 0.3); ctx.lineTo(x - s * (0.35 + l * 0.12), y - s * (0.45 - l * 0.35) - s * 0.05); ctx.lineTo(x + s * (0.35 + l * 0.12), y - s * (0.45 - l * 0.35) - s * 0.05); ctx.fill(); }
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y - s * 1.5, s * 0.08, 0, TAU); ctx.fill();
    }
    // cottage
    const hx = cx - R * 0.05, hy = cy + R * 0.52, hs = R * 0.32;
    ctx.fillStyle = '#8a4b2a'; ctx.fillRect(hx - hs * 0.6, hy - hs * 0.7, hs * 1.2, hs * 0.7);
    ctx.fillStyle = '#f4f7ff'; ctx.beginPath(); ctx.moveTo(hx - hs * 0.78, hy - hs * 0.66); ctx.lineTo(hx, hy - hs * 1.25); ctx.lineTo(hx + hs * 0.78, hy - hs * 0.66); ctx.fill();
    const glow = 0.75 + Math.sin(time * 3) * 0.08;
    ctx.fillStyle = `rgba(255, 211, 110, ${glow})`; ctx.shadowColor = '#ffd36e'; ctx.shadowBlur = 16;
    ctx.fillRect(hx - hs * 0.4, hy - hs * 0.5, hs * 0.26, hs * 0.22); ctx.fillRect(hx + hs * 0.14, hy - hs * 0.5, hs * 0.26, hs * 0.22);
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#4a2410'; ctx.fillRect(hx - hs * 0.08, hy - hs * 0.32, hs * 0.18, hs * 0.32);
    // string lights on the roof
    for (const L of lights) {
      const t = L.i / (lights.length - 1);
      const lx = hx - hs * 0.78 + t * hs * 1.56, ly = hy - hs * 0.66 - (1 - Math.abs(t - 0.5) * 2) * hs * 0.59 + 2;
      const on = Math.sin(time * 4 + L.i * 1.3) > -0.3;
      ctx.fillStyle = on ? `hsl(${L.hue}, 100%, 65%)` : `hsl(${L.hue}, 40%, 30%)`;
      ctx.beginPath(); ctx.arc(lx, ly, R * 0.018, 0, TAU); ctx.fill();
    }
    // chimney smoke
    for (let k = 0; k < 4; k++) {
      const ph = (time * 0.3 + k / 4) % 1;
      ctx.fillStyle = `rgba(220,225,255,${0.3 * (1 - ph)})`;
      ctx.beginPath(); ctx.arc(hx + hs * 0.4 + Math.sin(ph * 6) * 6, hy - hs * 1.1 - ph * R * 0.5, R * 0.03 + ph * R * 0.05, 0, TAU); ctx.fill();
    }
    // tiny snow-mochi
    const mx = cx + R * 0.32, my = cy + R * 0.6;
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(mx, my, R * 0.08, R * 0.065, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#2b1730'; ctx.beginPath(); ctx.arc(mx - R * 0.025, my - R * 0.01, R * 0.008, 0, TAU); ctx.arc(mx + R * 0.025, my - R * 0.01, R * 0.008, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ff9ab8'; ctx.beginPath(); ctx.arc(mx - R * 0.045, my + R * 0.012, R * 0.01, 0, TAU); ctx.arc(mx + R * 0.045, my + R * 0.012, R * 0.01, 0, TAU); ctx.fill();
    // snow
    ctx.fillStyle = '#fff';
    for (const f of flakes) {
      ctx.globalAlpha = f.settled ? 0.9 : 0.85;
      ctx.beginPath(); ctx.arc(cx + f.x * R, cy + f.y * R, f.r * (R / 160), 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.restore();

    // glass
    const glass = ctx.createRadialGradient(cx - R * 0.35, cy - R * 0.4, R * 0.05, cx, cy, R);
    glass.addColorStop(0, 'rgba(255,255,255,0.35)'); glass.addColorStop(0.3, 'rgba(255,255,255,0.05)'); glass.addColorStop(0.92, 'rgba(255,255,255,0.03)'); glass.addColorStop(1, 'rgba(200,220,255,0.35)');
    ctx.fillStyle = glass; ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(220,235,255,0.5)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath(); ctx.ellipse(cx - R * 0.5, cy - R * 0.45, R * 0.12, R * 0.05, -0.8, 0, TAU); ctx.fill();

    if (!airborne && !grab) {
      ctx.fillStyle = 'rgba(181,173,219,0.6)'; ctx.font = '500 15px "Space Grotesk", sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('grab the globe and shake it!', w / 2, 30); ctx.textAlign = 'start';
    }
  });

  return { chime: () => chime(84), now };
}
