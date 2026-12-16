// Small helpers shared by every exhibit.

export const rand = (a, b) => a + Math.random() * (b - a);
export const randInt = (a, b) => Math.floor(rand(a, b + 1));
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
export const TAU = Math.PI * 2;

export const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Size a canvas to its CSS box at device pixel ratio, and keep it sized.
 * Returns { ctx, state } where state has live w/h (CSS pixels).
 */
export function setupCanvas(canvas, onResize) {
  const ctx = canvas.getContext('2d');
  const state = { w: 1, h: 1, dpr: 1 };
  let first = true;
  const resize = () => {
    const r = canvas.getBoundingClientRect();
    const w = Math.max(1, r.width), h = Math.max(1, r.height);
    state.dpr = Math.min(window.devicePixelRatio || 1, 2);
    state.w = w; state.h = h;
    canvas.width = Math.round(w * state.dpr);
    canvas.height = Math.round(h * state.dpr);
    ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
    if (onResize) {
      // first call is deferred so callers can finish destructuring { ctx, state }
      if (first) queueMicrotask(() => onResize(state)); else onResize(state);
    }
    first = false;
  };
  if ('ResizeObserver' in window) new ResizeObserver(resize).observe(canvas);
  else window.addEventListener('resize', resize);
  resize();
  return { ctx, state };
}

/**
 * Run fn(dt, t) every frame, but only while `el` is on screen.
 * Returns a handle with .running and .force(bool) to keep running offscreen.
 */
export function visibleLoop(el, fn) {
  let visible = false, raf = 0, last = 0, forced = false;
  const tick = (t) => {
    const dt = Math.min(0.05, (t - last) / 1000 || 0.016);
    last = t;
    fn(dt, t / 1000);
    raf = (visible || forced) ? requestAnimationFrame(tick) : 0;
  };
  const start = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); } };
  const io = new IntersectionObserver((entries) => {
    visible = entries[0].isIntersecting;
    if (visible) start();
  }, { rootMargin: '100px' });
  io.observe(el);
  return {
    get visible() { return visible; },
    force(v) { forced = v; if (v) start(); },
  };
}

/** Pointer position relative to an element, in CSS pixels. */
export function localPoint(el, e) {
  const r = el.getBoundingClientRect();
  const p = e.touches ? e.touches[0] : e;
  return { x: p.clientX - r.left, y: p.clientY - r.top };
}

export const store = {
  get(key, fallback) {
    try {
      const v = localStorage.getItem('tiny-universe:' + key);
      return v == null ? fallback : JSON.parse(v);
    } catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem('tiny-universe:' + key, JSON.stringify(value)); } catch { /* private mode */ }
  },
};

export function toast(icon, title, sub, ms = 3400) {
  const wrap = document.getElementById('toasts');
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = `<span class="ic"></span><div>${sub ? '<small></small>' : ''}<span class="t"></span></div>`;
  el.querySelector('.ic').textContent = icon;
  el.querySelector('.t').textContent = title;
  if (sub) el.querySelector('small').textContent = sub;
  wrap.appendChild(el);
  while (wrap.children.length > 3) wrap.firstChild.remove();
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 450); }, ms);
}

/** Smooth closed curve through points (Catmull-Rom → Bézier). */
export function smoothClosedPath(ctx, pts) {
  const n = pts.length;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    ctx.bezierCurveTo(
      p1.x + (p2.x - p0.x) / 6, p1.y + (p2.y - p0.y) / 6,
      p2.x - (p3.x - p1.x) / 6, p2.y - (p3.y - p1.y) / 6,
      p2.x, p2.y,
    );
  }
  ctx.closePath();
}

export function drawStar(ctx, x, y, r, points = 5, inset = 0.45, rot = -Math.PI / 2) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const rr = i % 2 ? r * inset : r;
    const a = rot + (i * Math.PI) / points;
    const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr;
    i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
  }
  ctx.closePath();
}
