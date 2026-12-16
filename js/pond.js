// Exhibit XIII: The Koi Pond — a real 2D wave-equation water surface.
import { setupCanvas, visibleLoop, localPoint, rand, TAU, clamp } from './utils.js';
import { tone, pentaNote, noise } from './audio.js';
import { unlock, bump } from './achievements.js';

export function initPond() {
  const canvas = document.getElementById('pond-canvas');
  const { ctx, state } = setupCanvas(canvas, () => resize());

  const CELL = 4; // simulation cell size in CSS px
  let gw = 0, gh = 0, cur = null, prev = null, img = null;
  const off = document.createElement('canvas');
  const octx = off.getContext('2d');
  let time = 0, lastDrop = 0, rain = false, rainT = 0;
  const koi = Array.from({ length: 5 }, (_, i) => ({ a: rand(0, TAU), r: rand(0.18, 0.36), sp: rand(0.15, 0.35) * (i % 2 ? 1 : -1), hue: [18, 0, 35, 48, 8][i], white: i % 2 === 0, ph: rand(0, TAU) }));
  const pads = Array.from({ length: 7 }, () => ({ x: rand(0.08, 0.92), y: rand(0.1, 0.9), r: rand(18, 34), rot: rand(0, TAU), flower: Math.random() < 0.4 }));

  function resize() {
    gw = Math.max(8, Math.floor(state.w / CELL)); gh = Math.max(8, Math.floor(state.h / CELL));
    cur = new Float32Array(gw * gh); prev = new Float32Array(gw * gh);
    off.width = gw; off.height = gh;
    img = octx.createImageData(gw, gh);
  }

  function drop(x, y, strength = 140, radius = 3) {
    const cx = Math.floor(x / CELL), cy = Math.floor(y / CELL);
    for (let j = -radius; j <= radius; j++) for (let i = -radius; i <= radius; i++) {
      const xx = cx + i, yy = cy + j;
      if (xx < 1 || yy < 1 || xx >= gw - 1 || yy >= gh - 1) continue;
      const d = Math.hypot(i, j); if (d > radius) continue;
      cur[yy * gw + xx] += strength * Math.cos((d / radius) * Math.PI / 2);
    }
  }

  function plink(x, y, vol = 0.07) {
    const idx = Math.round((1 - y / state.h) * 9);
    tone(pentaNote(idx, 67), { type: 'sine', dur: 1.2, vol, harmonics: true, space: 0.9 });
  }

  canvas.addEventListener('pointerdown', (e) => {
    const p = localPoint(canvas, e);
    drop(p.x, p.y, 220, 4); plink(p.x, p.y);
    if (bump('ripples') >= 50) unlock('pond');
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = localPoint(canvas, e);
    const t = performance.now();
    if (e.buttons || t - lastDrop > 40) { drop(p.x, p.y, e.buttons ? 60 : 14, 2); lastDrop = t; }
  });
  document.getElementById('pond-rain').addEventListener('click', (e) => {
    rain = !rain;
    e.currentTarget.textContent = rain ? '☀️ Stop the rain' : '🌧️ Make it rain';
    if (rain) noise({ dur: 1.5, vol: 0.08, freq: 3000, q: 0.3 });
  });

  visibleLoop(canvas, (dt) => {
    time += dt;
    if (!cur) return;
    const { w, h } = state;
    if (rain) {
      rainT -= dt;
      if (rainT <= 0) {
        rainT = rand(0.03, 0.12);
        const x = rand(0, w), y = rand(0, h);
        drop(x, y, rand(40, 110), 2);
        if (Math.random() < 0.25) plink(x, y, 0.025);
        if (Math.random() < 0.4) noise({ dur: 0.03, vol: 0.03, freq: rand(3000, 7000), q: 2 });
      }
    }
    // koi push the water as they swim
    for (const k of koi) {
      k.a += k.sp * dt;
      const kx = w / 2 + Math.cos(k.a) * w * k.r * 1.4, ky = h / 2 + Math.sin(k.a * 1.3 + k.ph) * h * k.r;
      k.x = kx; k.y = ky;
      if (Math.random() < 0.3) drop(kx, ky, 6, 1);
    }
    // two simulation steps per frame for smoother waves
    for (let s = 0; s < 2; s++) {
      for (let y = 1; y < gh - 1; y++) {
        for (let x = 1; x < gw - 1; x++) {
          const i = y * gw + x;
          const v = (cur[i - 1] + cur[i + 1] + cur[i - gw] + cur[i + gw]) / 2 - prev[i];
          prev[i] = v * 0.985;
        }
      }
      const t = cur; cur = prev; prev = t;
    }
    // render: refract a procedural pond bed by the water's slope, plus specular highlights
    const d = img.data;
    for (let y = 1; y < gh - 1; y++) {
      for (let x = 1; x < gw - 1; x++) {
        const i = y * gw + x;
        const sx = cur[i - 1] - cur[i + 1], sy = cur[i - gw] - cur[i + gw];
        const bx = x + sx * 0.15, by = y + sy * 0.15;
        const bed = 0.5 + 0.5 * Math.sin(bx * 0.09 + Math.sin(by * 0.07) * 2) * Math.cos(by * 0.08 - bx * 0.02);
        const light = clamp(sx * 0.6 + sy * 0.6, -60, 90);
        const q = i * 4;
        d[q] = 14 + bed * 22 + light;
        d[q + 1] = 52 + bed * 48 + light;
        d[q + 2] = 74 + bed * 40 + light * 1.1;
        d[q + 3] = 255;
      }
    }
    octx.putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(off, 0, 0, w, h);

    // koi under the surface
    for (const k of koi) {
      const ang = Math.atan2(Math.cos(k.a * 1.3 + k.ph) * 1.3 * h * k.r, -Math.sin(k.a) * w * k.r * 1.4) + (k.sp < 0 ? Math.PI : 0);
      ctx.save(); ctx.translate(k.x, k.y); ctx.rotate(ang); ctx.globalAlpha = 0.85;
      const wag = Math.sin(time * 6 + k.ph) * 0.35;
      ctx.fillStyle = `hsl(${k.hue}, 90%, 55%)`;
      ctx.beginPath(); ctx.ellipse(0, 0, 22, 8, 0, 0, TAU); ctx.fill();
      ctx.save(); ctx.translate(-20, 0); ctx.rotate(wag);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-14, -9); ctx.lineTo(-10, 0); ctx.lineTo(-14, 9); ctx.fill(); ctx.restore();
      if (k.white) { ctx.fillStyle = '#fff6ee'; ctx.beginPath(); ctx.ellipse(4, -1, 8, 5, 0.3, 0, TAU); ctx.ellipse(-10, 2, 5, 4, 0, 0, TAU); ctx.fill(); }
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    // lily pads float on top and bob with the water
    for (const p of pads) {
      const px = p.x * w, py = p.y * h;
      const gi = clamp(Math.floor(py / CELL), 1, gh - 2) * gw + clamp(Math.floor(px / CELL), 1, gw - 2);
      const bob = clamp(cur[gi] * 0.02, -3, 3);
      ctx.save(); ctx.translate(px + bob, py + bob); ctx.rotate(p.rot + time * 0.03);
      ctx.fillStyle = 'rgba(0,0,0,0.2)'; ctx.beginPath(); ctx.arc(3, 4, p.r, 0.25, TAU - 0.05); ctx.lineTo(3, 4); ctx.fill();
      ctx.fillStyle = '#3f8f4a'; ctx.beginPath(); ctx.arc(0, 0, p.r, 0.25, TAU - 0.05); ctx.lineTo(0, 0); ctx.fill();
      ctx.strokeStyle = '#2f6f3a'; ctx.lineWidth = 1;
      for (let v = 0; v < 6; v++) { ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(v + 0.6) * p.r * 0.9, Math.sin(v + 0.6) * p.r * 0.9); ctx.stroke(); }
      if (p.flower) {
        for (let f = 0; f < 8; f++) { ctx.fillStyle = f % 2 ? '#ffd1e6' : '#ff9ac4'; ctx.save(); ctx.rotate((f / 8) * TAU); ctx.beginPath(); ctx.ellipse(0, -7, 4, 8, 0, 0, TAU); ctx.fill(); ctx.restore(); }
        ctx.fillStyle = '#ffd36e'; ctx.beginPath(); ctx.arc(0, 0, 3.5, 0, TAU); ctx.fill();
      }
      ctx.restore();
    }
    // moon reflection
    const mg = ctx.createRadialGradient(w * 0.78, h * 0.22, 0, w * 0.78, h * 0.22, 60);
    mg.addColorStop(0, 'rgba(255,245,210,0.35)'); mg.addColorStop(1, 'rgba(255,245,210,0)');
    ctx.fillStyle = mg; ctx.beginPath(); ctx.arc(w * 0.78, h * 0.22, 60, 0, TAU); ctx.fill();
  });
}
