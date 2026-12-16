// Exhibit VIII: Light Kaleidoscope — draw once, see it mirrored N ways.
import { setupCanvas, localPoint, TAU, rand, clamp } from './utils.js';
import { tone, pentaNote, noise, sparkle } from './audio.js';
import { sparks } from './fx.js';
import { unlock } from './achievements.js';

export function initKaleido() {
  const canvas = document.getElementById('kal-canvas');
  const symEl = document.getElementById('kal-sym');
  const symLabel = document.getElementById('kal-sym-label');
  const mirrorEl = document.getElementById('kal-mirror');
  const { ctx, state } = setupCanvas(canvas, () => redraw());

  // Store strokes in normalized coords so resizing redraws cleanly.
  let strokes = [];
  let cur = null;
  let hue = rand(0, 360);
  let lastNote = 0;

  const fill = () => {
    ctx.fillStyle = '#07051a';
    ctx.fillRect(0, 0, state.w, state.h);
  };

  function segment(a, b, s) {
    const { w, h } = state;
    const cx = w / 2, cy = h / 2, R = Math.min(w, h) / 2;
    const n = s.sym;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = `hsla(${a.h}, 95%, 65%, 0.85)`;
    ctx.lineWidth = s.width;
    ctx.shadowColor = `hsl(${a.h}, 100%, 60%)`; ctx.shadowBlur = 14;
    for (let i = 0; i < n; i++) {
      for (const m of s.mirror ? [1, -1] : [1]) {
        ctx.save();
        ctx.translate(cx, cy); ctx.rotate((i / n) * TAU); ctx.scale(1, m);
        ctx.beginPath(); ctx.moveTo(a.x * R, a.y * R); ctx.lineTo(b.x * R, b.y * R); ctx.stroke();
        ctx.restore();
      }
    }
    ctx.shadowBlur = 0;
  }

  function redraw() {
    fill();
    for (const s of strokes) for (let i = 1; i < s.pts.length; i++) segment(s.pts[i - 1], s.pts[i], s);
    if (!strokes.length) hint();
  }
  function hint() {
    ctx.fillStyle = 'rgba(181,173,219,0.5)'; ctx.font = '500 16px "Space Grotesk", sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('click and drag to paint with light', state.w / 2, state.h / 2);
    ctx.textAlign = 'start';
  }

  const toNorm = (p) => {
    const R = Math.min(state.w, state.h) / 2;
    return { x: (p.x - state.w / 2) / R, y: (p.y - state.h / 2) / R };
  };

  canvas.addEventListener('pointerdown', (e) => {
    if (!strokes.length) fill();
    canvas.setPointerCapture?.(e.pointerId);
    const p = toNorm(localPoint(canvas, e));
    cur = { sym: Number(symEl.value), mirror: mirrorEl.checked, width: rand(2, 5), pts: [{ ...p, h: hue }] };
    strokes.push(cur);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!cur) return;
    const p = toNorm(localPoint(canvas, e));
    const last = cur.pts[cur.pts.length - 1];
    const d = Math.hypot(p.x - last.x, p.y - last.y);
    if (d < 0.004) return;
    hue = (hue + d * 160) % 360;
    const np = { ...p, h: hue };
    cur.pts.push(np);
    segment(last, np, cur);
    const t = performance.now();
    if (t - lastNote > 90) {
      lastNote = t;
      const r = clamp(Math.hypot(p.x, p.y), 0, 1);
      tone(pentaNote(Math.round((1 - r) * 10), 64), { dur: 0.7, vol: 0.05, type: 'sine', harmonics: true });
    }
  });
  const end = () => { cur = null; };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);

  symEl.addEventListener('input', () => { symLabel.textContent = symEl.value; });
  document.getElementById('kal-clear').addEventListener('click', () => {
    strokes = []; redraw();
    noise({ dur: 0.4, vol: 0.1, freq: 2000, sweepTo: 200 });
  });
  document.getElementById('kal-undo').addEventListener('click', () => { strokes.pop(); redraw(); });
  document.getElementById('kal-auto').addEventListener('click', () => autoPaint());
  document.getElementById('kal-save').addEventListener('click', () => {
    if (!strokes.length) return;
    const a = document.createElement('a');
    a.download = 'my-kaleidoscope.png';
    a.href = canvas.toDataURL('image/png');
    a.click();
    sparkle();
    const r = canvas.getBoundingClientRect();
    sparks(r.left + r.width / 2, r.top + r.height / 2, 40, { speed: 300 });
    unlock('kaleido');
  });

  // A little robot artist, for when you want to watch.
  let autoRaf = 0;
  function autoPaint() {
    cancelAnimationFrame(autoRaf);
    if (!strokes.length) fill();
    const s = { sym: Number(symEl.value), mirror: mirrorEl.checked, width: rand(1.5, 4), pts: [] };
    strokes.push(s);
    const a1 = rand(1, 5), a2 = rand(1, 5), ph = rand(0, TAU), rad = rand(0.4, 0.9);
    let t = 0;
    const step = () => {
      for (let k = 0; k < 3; k++) {
        t += 0.02;
        hue = (hue + 0.8) % 360;
        const p = { x: Math.sin(t * a1 + ph) * rad * Math.cos(t * 0.3), y: Math.cos(t * a2) * rad * 0.8, h: hue };
        if (s.pts.length) segment(s.pts[s.pts.length - 1], p, s);
        s.pts.push(p);
      }
      if (Math.floor(t * 10) % 4 === 0) tone(pentaNote(Math.floor(rand(0, 10)), 64), { dur: 0.5, vol: 0.03 });
      if (t < 8) autoRaf = requestAnimationFrame(step);
    };
    step();
  }
  queueMicrotask(redraw);
}
