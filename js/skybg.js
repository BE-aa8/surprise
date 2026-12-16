// The fixed night sky behind every page: twinkling stars with scroll parallax,
// occasional shooting stars, and the constellations you've hung up.
import { rand, TAU, setupCanvas, store, reducedMotion } from './utils.js';

const canvas = document.getElementById('sky-bg');
let stars = [];
const shooting = [];
let consts = [];
let warpT = 0;
let party = 0;

const { ctx, state } = setupCanvas(canvas, () => seed());

function seed() {
  const n = Math.round((state.w * state.h) / 4200);
  stars = Array.from({ length: n }, () => ({
    x: rand(0, state.w), y: rand(0, state.h * 3),
    z: rand(0.15, 1), // depth: affects parallax, size
    tw: rand(0, TAU), ts: rand(0.6, 2.4),
    hue: Math.random() < 0.15 ? rand(180, 330) : 50,
  }));
  layoutConsts();
}

function layoutConsts() {
  const saved = store.get('constellations', []);
  consts = saved.map((c, i) => {
    // Place each saved constellation somewhere in the page-long sky deterministically.
    const sx = ((i * 0.37 + 0.13) % 0.8) * state.w + state.w * 0.05;
    const sy = state.h * (0.15 + ((i * 0.61) % 2.4));
    const scale = Math.min(state.w, 900) * 0.28;
    return { ...c, ox: sx, oy: sy, scale };
  });
}

export function refreshConstellations() { layoutConsts(); }

export function warp() { warpT = 1.6; }
export function setParty(on) { party = on ? 1 : 0; }

let last = performance.now();
function frame(t) {
  const dt = Math.min(0.05, (t - last) / 1000); last = t;
  const time = t / 1000;
  const scroll = window.scrollY;
  ctx.clearRect(0, 0, state.w, state.h);

  if (warpT > 0) warpT = Math.max(0, warpT - dt);
  const warpAmt = Math.sin(Math.min(1, warpT / 1.6) * Math.PI);

  // stars
  for (const s of stars) {
    let y = (s.y - scroll * s.z * 0.35) % (state.h * 3);
    if (y < 0) y += state.h * 3;
    if (y > state.h + 4) continue;
    const tw = reducedMotion ? 0.8 : 0.55 + 0.45 * Math.sin(time * s.ts + s.tw);
    const r = s.z * 1.6 + 0.2;
    const hue = party ? (s.hue + time * 120 + s.x) % 360 : s.hue;
    const sat = party ? 90 : (s.hue === 50 ? 30 : 70);
    ctx.fillStyle = `hsla(${hue}, ${sat}%, 88%, ${tw * (0.35 + s.z * 0.65)})`;
    if (warpAmt > 0.01) {
      const cx = state.w / 2, cy = state.h / 2;
      const dx = s.x - cx, dy = y - cy;
      const len = warpAmt * 80 * s.z;
      const d = Math.hypot(dx, dy) || 1;
      ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = r;
      ctx.beginPath(); ctx.moveTo(s.x, y); ctx.lineTo(s.x + (dx / d) * len, y + (dy / d) * len); ctx.stroke();
    } else {
      ctx.beginPath(); ctx.arc(s.x, y, r, 0, TAU); ctx.fill();
    }
  }

  // saved constellations
  for (const c of consts) {
    const oy = c.oy - scroll * 0.25;
    const wrapH = state.h * 3;
    let y0 = ((oy % wrapH) + wrapH) % wrapH - state.h * 0.3;
    if (y0 < -c.scale || y0 > state.h + c.scale * 0.2) continue;
    const pts = c.points.map((p) => ({ x: c.ox + p.x * c.scale, y: y0 + p.y * c.scale, b: p.b }));
    ctx.strokeStyle = 'rgba(255, 211, 110, 0.18)'; ctx.lineWidth = 1;
    ctx.beginPath();
    pts.forEach((p, i) => { if (i === 0 || p.b) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y); });
    ctx.stroke();
    for (const p of pts) {
      const tw = 0.6 + 0.4 * Math.sin(time * 2 + p.x);
      ctx.fillStyle = `rgba(255, 230, 170, ${0.55 * tw})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, 2, 0, TAU); ctx.fill();
    }
    ctx.fillStyle = 'rgba(255, 211, 110, 0.28)';
    ctx.font = 'italic 13px Fraunces, Georgia, serif';
    ctx.fillText(c.name, pts[0].x + 8, pts[0].y - 8);
  }

  // shooting stars
  if (!reducedMotion && Math.random() < dt * (party ? 3 : 0.18)) {
    const a = rand(0.25, 0.6);
    shooting.push({ x: rand(-100, state.w * 0.8), y: rand(-50, state.h * 0.4), vx: Math.cos(a) * 900, vy: Math.sin(a) * 900, life: 1 });
  }
  for (let i = shooting.length - 1; i >= 0; i--) {
    const s = shooting[i];
    s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt * 1.1;
    if (s.life <= 0) { shooting.splice(i, 1); continue; }
    const g = ctx.createLinearGradient(s.x, s.y, s.x - s.vx * 0.12, s.y - s.vy * 0.12);
    g.addColorStop(0, `rgba(255,255,255,${s.life})`); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.strokeStyle = g; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x - s.vx * 0.12, s.y - s.vy * 0.12); ctx.stroke();
  }

  requestAnimationFrame(frame);
}

export function initSky() {
  seed();
  requestAnimationFrame(frame);
}
