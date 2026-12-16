// Exhibit I: draw your own constellation, name it, hang it in the sky.
import { setupCanvas, visibleLoop, localPoint, rand, pick, TAU, store, clamp, drawStar } from './utils.js';
import { tone, pentaNote, chime, sparkle } from './audio.js';
import { sparks, confetti } from './fx.js';
import { unlock, bump } from './achievements.js';
import { refreshConstellations } from './skybg.js';

const LATIN_A = ['Ursa', 'Canis', 'Felis', 'Draco', 'Lupus', 'Corvus', 'Piscis', 'Noodlus', 'Toastus', 'Mochius', 'Bufo', 'Lepus', 'Vulpes', 'Otterus', 'Panis', 'Snoozus', 'Capybara', 'Gatto'];
const LATIN_B = ['Minor', 'Major', 'Sleepius', 'Snackus', 'Wobblus', 'Gigantica', 'Tinyus', 'Dramatica', 'Fabulosa', 'Confusa', 'Eternis', 'Borealis', 'Sillius', 'Magnifica', 'Perplexa'];
const ENGLISH = [
  ['The', ['Sleepy', 'Brave', 'Hungry', 'Confused', 'Majestic', 'Tiny', 'Dramatic', 'Sparkly', 'Lost', 'Grumpy', 'Dancing', 'Shy', 'Fancy']],
  [null, ['Otter', 'Toaster', 'Noodle', 'Cat', 'Teacup', 'Frog', 'Dragon', 'Sock', 'Pancake', 'Wizard', 'Dumpling', 'Goose', 'Snail', 'Moth', 'Capybara']],
];
const LORE = [
  'visible on Tuesdays, mostly',
  'sailors used it to find snacks',
  'ancient astronomers were very confused by it',
  'it is said to grant one (1) small wish',
  'best viewed while eating cereal',
  'brightest in the season of naps',
  'it points directly to your fridge',
  'first discovered by you, just now',
  'its stars are rumoured to hum softly',
  'appears only to people who deserve it',
];

export function initConstellation() {
  const canvas = document.getElementById('const-canvas');
  const nameEl = document.getElementById('const-name');
  const savedEl = document.getElementById('const-saved');
  const { ctx, state } = setupCanvas(canvas, () => seedDust());

  let pts = []; // {x,y (normalized 0..1 of canvas), b: startsNewStroke, t: born time, r}
  let penUp = true;
  let hover = null;
  let name = null;
  let dust = [];
  let time = 0;

  function seedDust() {
    dust = Array.from({ length: Math.round(state.w * state.h / 2500) }, () => ({
      x: Math.random(), y: Math.random(), r: rand(0.3, 1.1), tw: rand(0, TAU),
    }));
  }

  const P = (p) => ({ x: p.x * state.w, y: p.y * state.h });

  canvas.addEventListener('pointermove', (e) => { hover = localPoint(canvas, e); });
  canvas.addEventListener('pointerleave', () => { hover = null; });
  canvas.addEventListener('pointerdown', (e) => {
    const { x, y } = localPoint(canvas, e);
    const p = { x: x / state.w, y: y / state.h, b: penUp || pts.length === 0, t: time, r: rand(2.6, 4.2) };
    pts.push(p);
    penUp = false;
    // pitch by height: higher on screen = higher note
    const idx = Math.round((1 - p.y) * 12);
    tone(pentaNote(idx, 60), { type: 'sine', dur: 1.6, vol: 0.14, harmonics: true });
    const r = canvas.getBoundingClientRect();
    sparks(r.left + x, r.top + y, 14, { colors: ['#fff', '#ffe9a8', '#8ec5ff'], speed: 160 });
    if (name) { name = null; nameEl.classList.remove('show'); }
    const total = bump('stars');
    if (total >= 50) unlock('stars50');
  });

  document.getElementById('const-lift').addEventListener('click', () => {
    penUp = true;
    tone(pentaNote(0, 60), { dur: 0.2, vol: 0.08 });
  });
  document.getElementById('const-undo').addEventListener('click', () => {
    pts.pop();
    if (pts.length === 0) penUp = true;
  });
  document.getElementById('const-clear').addEventListener('click', () => {
    pts = []; penUp = true; name = null; nameEl.classList.remove('show');
  });

  function makeName() {
    const latin = `${pick(LATIN_A)} ${pick(LATIN_B)}`;
    const eng = `The ${pick(ENGLISH[0][1])} ${pick(ENGLISH[1][1])}`;
    return { latin, eng, lore: pick(LORE) };
  }
  function showName() {
    nameEl.innerHTML = '';
    const t = document.createElement('span'); t.textContent = name.latin;
    const s = document.createElement('small'); s.textContent = `“${name.eng}” — ${name.lore}`;
    nameEl.append(t, s);
    nameEl.classList.remove('show'); void nameEl.offsetWidth; nameEl.classList.add('show');
  }

  document.getElementById('const-name-btn').addEventListener('click', () => {
    if (pts.length < 2) { flash('Place at least 2 stars first ✨'); return; }
    name = makeName();
    showName();
    sparkle();
  });

  document.getElementById('const-save').addEventListener('click', () => {
    if (pts.length < 2) { flash('Draw something first — at least 2 stars ✨'); return; }
    if (!name) { name = makeName(); showName(); }
    // normalize into a unit box, keeping aspect
    const xs = pts.map((p) => p.x * state.w), ys = pts.map((p) => p.y * state.h);
    const minX = Math.min(...xs), minY = Math.min(...ys);
    const size = Math.max(Math.max(...xs) - minX, Math.max(...ys) - minY, 1);
    const norm = pts.map((p, i) => ({ x: +((xs[i] - minX) / size).toFixed(3), y: +((ys[i] - minY) / size).toFixed(3), b: p.b }));
    const saved = store.get('constellations', []);
    saved.push({ name: name.latin, points: norm });
    while (saved.length > 12) saved.shift();
    store.set('constellations', saved);
    refreshConstellations();
    renderSaved();
    chime(67);
    const r = canvas.getBoundingClientRect();
    confetti(r.left + r.width / 2, r.top + r.height / 2, 90, { colors: ['#ffd36e', '#fff', '#8ec5ff'] });
    flash(`“${name.latin}” now lives in your sky. Scroll and look for it ↗`);
    unlock('constellation');
    pts = []; penUp = true; name = null;
    setTimeout(() => nameEl.classList.remove('show'), 1800);
  });

  function flash(msg) {
    nameEl.innerHTML = '';
    const s = document.createElement('small'); s.textContent = msg;
    nameEl.append(s);
    nameEl.classList.remove('show'); void nameEl.offsetWidth; nameEl.classList.add('show');
    clearTimeout(flash._t);
    flash._t = setTimeout(() => { if (!name) nameEl.classList.remove('show'); }, 2600);
  }

  function renderSaved() {
    savedEl.innerHTML = '';
    for (const c of store.get('constellations', [])) {
      const chip = document.createElement('span');
      chip.className = 'chip';
      chip.textContent = '✦ ' + c.name;
      savedEl.appendChild(chip);
    }
  }
  renderSaved();

  visibleLoop(canvas, (dt) => {
    time += dt;
    const { w, h } = state;
    const g = ctx.createRadialGradient(w * 0.5, h * 1.2, 10, w * 0.5, h * 0.5, Math.max(w, h));
    g.addColorStop(0, '#24185a'); g.addColorStop(1, '#090619');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);

    for (const d of dust) {
      ctx.fillStyle = `rgba(200,210,255,${0.15 + 0.15 * Math.sin(time * 1.5 + d.tw)})`;
      ctx.beginPath(); ctx.arc(d.x * w, d.y * h, d.r, 0, TAU); ctx.fill();
    }

    if (pts.length === 0) {
      ctx.fillStyle = 'rgba(181,173,219,0.55)';
      ctx.font = '500 16px "Space Grotesk", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('click anywhere to place your first star', w / 2, h / 2);
      ctx.textAlign = 'start';
    }

    // lines (animated draw-in)
    ctx.lineCap = 'round';
    for (let i = 1; i < pts.length; i++) {
      const b = pts[i];
      if (b.b) continue;
      const a = P(pts[i - 1]), c = P(b);
      const k = clamp((time - b.t) / 0.35, 0, 1);
      ctx.strokeStyle = 'rgba(255, 220, 140, 0.55)';
      ctx.lineWidth = 1.6;
      ctx.shadowColor = '#ffd36e'; ctx.shadowBlur = 8;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(a.x + (c.x - a.x) * k, a.y + (c.y - a.y) * k); ctx.stroke();
      ctx.shadowBlur = 0;
    }
    // preview line
    if (hover && pts.length && !penUp) {
      const a = P(pts[pts.length - 1]);
      ctx.setLineDash([4, 6]);
      ctx.strokeStyle = 'rgba(255, 220, 140, 0.25)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(hover.x, hover.y); ctx.stroke();
      ctx.setLineDash([]);
    }
    // stars
    for (const p of pts) {
      const { x, y } = P(p);
      const age = time - p.t;
      const pop = age < 0.4 ? 1 + Math.sin((age / 0.4) * Math.PI) * 0.8 : 1;
      const tw = 0.85 + 0.15 * Math.sin(time * 3 + p.x * 40);
      const r = p.r * pop * tw;
      const halo = ctx.createRadialGradient(x, y, 0, x, y, r * 6);
      halo.addColorStop(0, 'rgba(255,240,200,0.5)'); halo.addColorStop(1, 'rgba(255,240,200,0)');
      ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(x, y, r * 6, 0, TAU); ctx.fill();
      ctx.fillStyle = '#fff8e6';
      drawStar(ctx, x, y, r * 2.2, 4, 0.22, time * 0.3 + p.x * 10); ctx.fill();
      ctx.beginPath(); ctx.arc(x, y, r * 0.8, 0, TAU); ctx.fill();
    }
    if (hover) {
      ctx.strokeStyle = 'rgba(255,255,255,0.3)';
      ctx.beginPath(); ctx.arc(hover.x, hover.y, 8 + Math.sin(time * 4) * 2, 0, TAU); ctx.stroke();
    }
  });
}
