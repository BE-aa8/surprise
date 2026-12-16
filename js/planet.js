// Exhibit XI: Planet Workshop — a procedurally generated, spinning world you design.
import { setupCanvas, visibleLoop, rand, pick, TAU, clamp, store } from './utils.js';
import { tone, mtof, chime, whoosh, now } from './audio.js';
import { sparks, confetti } from './fx.js';
import { unlock } from './achievements.js';

// ---------- value noise ----------
function makeNoise(seed) {
  const p = new Uint8Array(512);
  let s = seed >>> 0 || 1;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const perm = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [perm[i], perm[j]] = [perm[j], perm[i]]; }
  for (let i = 0; i < 512; i++) p[i] = perm[i & 255];
  const vals = Float32Array.from({ length: 256 }, () => rnd());
  const fade = (t) => t * t * (3 - 2 * t);
  const v3 = (x, y, z) => vals[p[p[p[x & 255] + (y & 255)] + (z & 255)]];
  const noise3 = (x, y, z) => {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    const xf = fade(x - xi), yf = fade(y - yi), zf = fade(z - zi);
    const l = (a, b, t) => a + (b - a) * t;
    return l(
      l(l(v3(xi, yi, zi), v3(xi + 1, yi, zi), xf), l(v3(xi, yi + 1, zi), v3(xi + 1, yi + 1, zi), xf), yf),
      l(l(v3(xi, yi, zi + 1), v3(xi + 1, yi, zi + 1), xf), l(v3(xi, yi + 1, zi + 1), v3(xi + 1, yi + 1, zi + 1), xf), yf),
      zf,
    );
  };
  return (x, y, z, oct = 5) => {
    let a = 1, f = 1, sum = 0, norm = 0;
    for (let i = 0; i < oct; i++) { sum += noise3(x * f, y * f, z * f) * a; norm += a; a *= 0.5; f *= 2.03; }
    return sum / norm;
  };
}

const BIOMES = {
  earthy: { name: 'Earthy', col(h, lat) {
    if (Math.abs(lat) > 0.82 - h * 0.15) return [240, 246, 255];
    if (h < 0.48) return mix([20, 50, 120], [40, 110, 190], h / 0.48);
    if (h < 0.51) return [225, 205, 150];
    if (h < 0.62) return mix([60, 150, 70], [30, 100, 50], (h - 0.51) / 0.11);
    if (h < 0.7) return [110, 95, 75];
    return [235, 235, 240];
  } },
  lava: { name: 'Lava', col(h) {
    if (h < 0.45) return mix([255, 210, 80], [255, 90, 20], h / 0.45);
    if (h < 0.5) return [120, 30, 10];
    return mix([60, 30, 30], [25, 15, 20], (h - 0.5) * 2);
  } },
  candy: { name: 'Candy', col(h) {
    if (h < 0.47) return mix([255, 170, 210], [255, 120, 190], h / 0.47);
    if (h < 0.55) return [255, 250, 240];
    if (h < 0.65) return [150, 230, 210];
    return mix([200, 170, 255], [255, 230, 120], (h - 0.65) * 3);
  } },
  ice: { name: 'Ice', col(h) {
    if (h < 0.5) return mix([30, 70, 130], [90, 170, 220], h / 0.5);
    return mix([200, 230, 250], [255, 255, 255], (h - 0.5) * 2);
  } },
  gas: { name: 'Gas Giant', gas: true, col(h, lat) {
    const band = Math.sin(lat * 14 + h * 6) * 0.5 + 0.5;
    return mix(mix([200, 140, 90], [240, 220, 180], band), [170, 80, 60], clamp((h - 0.62) * 4, 0, 1));
  } },
  toxic: { name: 'Toxic', col(h) {
    if (h < 0.5) return mix([60, 200, 60], [150, 255, 80], h / 0.5);
    return mix([50, 30, 70], [120, 60, 160], (h - 0.5) * 2);
  } },
};
function mix(a, b, t) { t = clamp(t, 0, 1); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }

const SYL = ['zor', 'qua', 'lum', 'ix', 'bel', 'nov', 'ka', 'ree', 'tho', 'mi', 'xa', 'plo', 'ven', 'dra', 'oo', 'sny', 'gle', 'pu'];
const SUFFIX = ['', '', ' Prime', ' IV', ' b', ' Minor', '-9', ' Major', ' the Sleepy'];
const FACTS = [
  'Population: 3 very polite snails.', 'Average temperature: "cozy".', 'Main export: hugs.',
  'Day length: one (1) nap.', 'Known for its excellent sunsets.', 'Its moons are best friends.',
  'Gravity is slightly bouncier here.', 'It rains lemonade on Fridays.', 'Locals communicate exclusively through interpretive dance.',
  'Official planetary animal: a loaf-shaped cat.', 'Has never once had a Monday.', 'Smells faintly of cinnamon.',
];

export function initPlanet() {
  const canvas = document.getElementById('planet-canvas');
  const biomeEl = document.getElementById('planet-biome');
  const ringsEl = document.getElementById('planet-rings');
  const moonsEl = document.getElementById('planet-moons');
  const nameEl = document.getElementById('planet-name');
  const factEl = document.getElementById('planet-fact');
  const { ctx, state } = setupCanvas(canvas);

  const TW = 512, TH = 256;
  let tex = null; // Uint8ClampedArray TW*TH*3
  let seed = Math.floor(rand(1, 1e9));
  let rot = 0, time = 0;
  let sphere = null; // cached mapping for current radius
  let off = document.createElement('canvas');
  let offCtx = off.getContext('2d');
  let img = null;
  let moons = [];
  const stars = Array.from({ length: 140 }, () => ({ x: Math.random(), y: Math.random(), s: rand(0.3, 1.3) }));

  function genTexture() {
    const n = makeNoise(seed);
    const biome = BIOMES[biomeEl.value];
    tex = new Uint8ClampedArray(TW * TH * 3);
    for (let y = 0; y < TH; y++) {
      const lat = (y / (TH - 1)) * 2 - 1;
      const phi = lat * Math.PI / 2;
      for (let x = 0; x < TW; x++) {
        const lon = (x / TW) * TAU;
        // sample noise on the sphere so the texture wraps seamlessly
        const px = Math.cos(phi) * Math.cos(lon), py = Math.sin(phi), pz = Math.cos(phi) * Math.sin(lon);
        const sc = biome.gas ? 1.2 : 2.2;
        const h = n(px * sc + 10, py * sc * (biome.gas ? 4 : 1) + 10, pz * sc + 10);
        const c = biome.col(h, lat);
        const i = (y * TW + x) * 3;
        tex[i] = c[0]; tex[i + 1] = c[1]; tex[i + 2] = c[2];
      }
    }
  }

  function buildSphere(R) {
    const D = Math.max(2, Math.round(R * 2));
    off.width = D; off.height = D;
    img = offCtx.createImageData(D, D);
    const map = new Float32Array(D * D * 3); // u (0..1), v (0..1), light; u<0 = outside
    const L = [-0.55, -0.45, 0.7]; const ll = Math.hypot(...L); L[0] /= ll; L[1] /= ll; L[2] /= ll;
    for (let j = 0; j < D; j++) {
      for (let i = 0; i < D; i++) {
        const k = (j * D + i) * 3;
        const x = (i + 0.5 - D / 2) / (D / 2), y = (j + 0.5 - D / 2) / (D / 2);
        const r2 = x * x + y * y;
        if (r2 > 1) { map[k] = -1; continue; }
        const z = Math.sqrt(1 - r2);
        const lat = Math.asin(y), lon = Math.atan2(x, z);
        map[k] = lon / TAU + 0.5; map[k + 1] = lat / Math.PI + 0.5;
        const diff = clamp(x * L[0] + y * L[1] + z * L[2], 0, 1);
        map[k + 2] = 0.12 + diff * 0.95 + Math.pow(diff, 30) * 0.25;
      }
    }
    sphere = { D, map };
  }

  function renderPlanet() {
    const { D, map } = sphere;
    const data = img.data;
    const shift = rot / TAU;
    for (let p = 0, k = 0, q = 0; p < D * D; p++, k += 3, q += 4) {
      const u = map[k];
      if (u < 0) { data[q + 3] = 0; continue; }
      let uu = u * 0.5 + shift; uu -= Math.floor(uu); // front hemisphere shows half the texture
      // bilinear sample (wraps horizontally)
      const fx = uu * TW - 0.5, fy = Math.min(TH - 1.001, Math.max(0, map[k + 1] * TH - 0.5));
      const x0 = ((fx | 0) + TW) % TW, x1 = (x0 + 1) % TW, y0 = fy | 0, y1 = y0 + 1;
      const ax = fx - Math.floor(fx), ay = fy - y0, l = map[k + 2];
      const i00 = (y0 * TW + x0) * 3, i10 = (y0 * TW + x1) * 3, i01 = (y1 * TW + x0) * 3, i11 = (y1 * TW + x1) * 3;
      for (let c = 0; c < 3; c++) {
        const top = tex[i00 + c] + (tex[i10 + c] - tex[i00 + c]) * ax;
        const bot = tex[i01 + c] + (tex[i11 + c] - tex[i01 + c]) * ax;
        data[q + c] = (top + (bot - top) * ay) * l;
      }
      data[q + 3] = 255;
    }
    offCtx.putImageData(img, 0, 0);
  }

  function makeMoons() {
    const n = Number(moonsEl.value);
    moons = Array.from({ length: n }, (_, i) => ({
      a: rand(0, TAU), dist: 1.45 + i * 0.32 + rand(0, 0.1), speed: rand(0.3, 0.8) / (1 + i * 0.4) * (Math.random() < 0.15 ? -1 : 1),
      r: rand(0.06, 0.13), tilt: rand(-0.35, 0.35), hue: rand(0, 360), sat: rand(5, 30),
    }));
  }

  function regenerate(sound = true) {
    genTexture();
    if (sound) { whoosh(); tone(mtof(60 + Math.floor(rand(0, 12))), { dur: 1.2, vol: 0.08, harmonics: true, type: 'triangle' }); }
  }
  function nameIt() {
    const n = 2 + Math.floor(rand(0, 2));
    let s = ''; for (let i = 0; i < n; i++) s += pick(SYL);
    const name = s[0].toUpperCase() + s.slice(1) + pick(SUFFIX);
    nameEl.textContent = name;
    factEl.textContent = pick(FACTS);
    return name;
  }

  biomeEl.addEventListener('change', () => regenerate());
  moonsEl.addEventListener('input', () => { makeMoons(); tone(mtof(72 + Number(moonsEl.value) * 2), { dur: 0.3, vol: 0.06 }); });
  ringsEl.addEventListener('change', () => tone(mtof(ringsEl.checked ? 79 : 67), { dur: 0.4, vol: 0.06, harmonics: true }));
  document.getElementById('planet-random').addEventListener('click', () => {
    seed = Math.floor(rand(1, 1e9));
    biomeEl.value = pick(Object.keys(BIOMES));
    ringsEl.checked = Math.random() < 0.45;
    moonsEl.value = String(Math.floor(rand(0, 5)));
    makeMoons(); regenerate(); nameIt();
  });
  document.getElementById('planet-name-btn').addEventListener('click', () => {
    const name = nameIt();
    chime(65);
    const r = canvas.getBoundingClientRect();
    confetti(r.left + r.width / 2, r.top + r.height / 2, 80, { speed: 700 });
    const planets = store.get('planets', []); planets.push(name); store.set('planets', planets.slice(-20));
    unlock('planet');
  });
  canvas.addEventListener('pointerdown', (e) => {
    // fling to spin
    spinBoost = 2.5;
    sparks(e.clientX, e.clientY, 10, { speed: 150 });
    tone(mtof(rand(70, 82)), { dur: 0.3, vol: 0.05, space: 0.6 });
  });
  let spinBoost = 0;

  makeMoons(); regenerate(false); nameIt();

  visibleLoop(canvas, (dt) => {
    time += dt;
    const { w, h } = state;
    const R = Math.round(Math.min(w * 0.27, h * 0.25));
    if (!sphere || sphere.D !== Math.max(2, Math.round(R * 2))) buildSphere(R);
    spinBoost = Math.max(0, spinBoost - dt * 1.5);
    rot += dt * (0.18 + spinBoost);
    renderPlanet();

    ctx.fillStyle = '#05031a'; ctx.fillRect(0, 0, w, h);
    for (const s of stars) { ctx.fillStyle = `rgba(255,255,255,${0.3 + 0.3 * Math.sin(time + s.x * 50)})`; ctx.fillRect(s.x * w, s.y * h, s.s, s.s); }
    const cx = w / 2, cy = h * 0.58;

    const drawRing = (front) => {
      if (!ringsEl.checked) return;
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(-0.35);
      for (let k = 0; k < 5; k++) {
        ctx.strokeStyle = `hsla(${35 + k * 8}, 50%, ${70 - k * 6}%, ${0.55 - k * 0.07})`;
        ctx.lineWidth = R * 0.07;
        ctx.beginPath(); ctx.ellipse(0, 0, R * (1.45 + k * 0.1), R * (0.3 + k * 0.02), 0, front ? 0 : Math.PI, front ? Math.PI : TAU); ctx.stroke();
      }
      ctx.restore();
    };
    const drawMoons = (front) => {
      for (const m of moons) {
        m.a += m.speed * dt;
        const z = Math.sin(m.a);
        if ((z > 0) !== front) continue;
        const x = cx + Math.cos(m.a) * R * m.dist, y = cy + Math.cos(m.a) * R * m.dist * m.tilt + z * R * 0.12;
        const mr = R * m.r * (1 + z * 0.15);
        const g = ctx.createRadialGradient(x - mr * 0.4, y - mr * 0.4, mr * 0.1, x, y, mr);
        g.addColorStop(0, `hsl(${m.hue}, ${m.sat}%, 85%)`); g.addColorStop(1, `hsl(${m.hue}, ${m.sat}%, 35%)`);
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, mr, 0, TAU); ctx.fill();
      }
    };

    drawMoons(false);
    drawRing(false);
    // atmosphere glow
    const atm = { earthy: '120,180,255', lava: '255,120,60', candy: '255,170,220', ice: '180,230,255', gas: '255,210,160', toxic: '150,255,120' }[biomeEl.value] || '200,200,255';
    const ag = ctx.createRadialGradient(cx, cy, R * 0.9, cx, cy, R * 1.25);
    ag.addColorStop(0, `rgba(${atm},0.45)`); ag.addColorStop(1, `rgba(${atm},0)`);
    ctx.fillStyle = ag; ctx.beginPath(); ctx.arc(cx, cy, R * 1.25, 0, TAU); ctx.fill();
    ctx.drawImage(off, cx - R, cy - R, R * 2, R * 2);
    // terminator rim light
    ctx.strokeStyle = `rgba(${atm},0.35)`; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(cx, cy, R, Math.PI * 0.85, Math.PI * 1.65); ctx.stroke();
    drawRing(true);
    drawMoons(true);
  });
}
