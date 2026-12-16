// Global effects layer: confetti, sparks, floating emoji. Sits above everything,
// never catches the mouse. Runs only while it has particles.
import { rand, pick, TAU, setupCanvas } from './utils.js';

const canvas = document.getElementById('fx');
const { ctx, state } = setupCanvas(canvas);
const parts = [];
let raf = 0, last = 0;

const CONFETTI_COLORS = ['#ffd36e', '#ff7eb6', '#7ef2d4', '#8ec5ff', '#b18cff', '#ffffff', '#ff9a5a'];

function ensure() {
  if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); }
}

function tick(t) {
  const dt = Math.min(0.05, (t - last) / 1000); last = t;
  ctx.clearRect(0, 0, state.w, state.h);
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i];
    p.life -= dt;
    if (p.life <= 0 || p.y > state.h + 80) { parts.splice(i, 1); continue; }
    p.vx *= p.drag; p.vy = p.vy * p.drag + p.g * dt;
    p.x += p.vx * dt; p.y += p.vy * dt;
    p.rot += p.vr * dt;
    const a = Math.min(1, p.life / p.fade);
    ctx.globalAlpha = a;
    if (p.kind === 'confetti') {
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
      ctx.scale(1, Math.cos(p.rot * 3 + p.wob));
      ctx.fillStyle = p.color; ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      ctx.restore();
    } else if (p.kind === 'spark') {
      ctx.fillStyle = p.color;
      ctx.shadowColor = p.color; ctx.shadowBlur = 12;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size * a, 0, TAU); ctx.fill();
      ctx.shadowBlur = 0;
    } else if (p.kind === 'text') {
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
      ctx.font = `${p.size}px serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(p.text, 0, 0); ctx.restore();
    }
  }
  ctx.globalAlpha = 1;
  raf = parts.length ? requestAnimationFrame(tick) : 0;
  if (!raf) ctx.clearRect(0, 0, state.w, state.h);
}

export function confetti(x, y, count = 80, { spread = TAU, angle = -Math.PI / 2, speed = 700, colors = CONFETTI_COLORS } = {}) {
  for (let i = 0; i < count; i++) {
    const a = angle + rand(-spread / 2, spread / 2);
    const s = rand(speed * 0.3, speed);
    parts.push({
      kind: 'confetti', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s,
      g: 900, drag: 0.985, rot: rand(0, TAU), vr: rand(-10, 10), wob: rand(0, TAU),
      size: rand(7, 13), color: pick(colors), life: rand(2.2, 3.8), fade: 0.8,
    });
  }
  ensure();
}

export function sparks(x, y, count = 24, { colors = ['#ffd36e', '#fff', '#ff7eb6'], speed = 300, g = 200, size = 3, life = 0.9 } = {}) {
  for (let i = 0; i < count; i++) {
    const a = rand(0, TAU), s = rand(speed * 0.2, speed);
    parts.push({
      kind: 'spark', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, g, drag: 0.96,
      rot: 0, vr: 0, size: rand(size * 0.5, size * 1.3), color: pick(colors), life: rand(life * 0.5, life), fade: life * 0.6,
    });
  }
  ensure();
}

export function floatText(x, y, text, { count = 1, size = 28, speed = 120, g = -60, life = 1.6, spread = TAU } = {}) {
  for (let i = 0; i < count; i++) {
    const a = -Math.PI / 2 + rand(-spread / 2, spread / 2), s = rand(speed * 0.4, speed);
    parts.push({
      kind: 'text', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, g, drag: 0.97,
      rot: rand(-0.4, 0.4), vr: rand(-1, 1), size: rand(size * 0.7, size * 1.2),
      text: Array.isArray(text) ? pick(text) : text, life: rand(life * 0.7, life), fade: 0.6,
    });
  }
  ensure();
}

/** Confetti cannons from both bottom corners. */
export function celebrate() {
  confetti(0, state.h, 120, { angle: -Math.PI / 3, spread: 0.7, speed: 1400 });
  confetti(state.w, state.h, 120, { angle: -Math.PI * 2 / 3, spread: 0.7, speed: 1400 });
}

export const fxSize = () => state;
