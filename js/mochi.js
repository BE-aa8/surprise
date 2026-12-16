// Exhibit III: Mochi, a soft-body jelly friend who hops after your cursor.
import { setupCanvas, visibleLoop, localPoint, rand, TAU, clamp, lerp, smoothClosedPath, dist } from './utils.js';
import { squeak, tone, mtof, noise, boing, now } from './audio.js';
import { floatText, sparks } from './fx.js';
import { unlock, bump, count } from './achievements.js';

const N = 30;

export function initMochi() {
  const canvas = document.getElementById('mochi-canvas');
  const happyEl = document.getElementById('mochi-happy');
  const boopsEl = document.getElementById('mochi-boops');
  const snacksEl = document.getElementById('mochi-snacks');
  const moodEl = document.getElementById('mochi-mood');
  const { ctx, state } = setupCanvas(canvas);

  const m = {
    x: 200, y: 100, vx: 0, vy: 0, R: 52, grounded: false,
    happy: 60, look: { x: 0, y: 0 }, blink: 0, nextBlink: 2,
    face: 'curious', faceT: 0, idle: 0, asleep: false, eat: 0, spin: 0,
  };
  const pts = Array.from({ length: N }, (_, i) => {
    const a = (i / N) * TAU;
    return { a, x: m.x + Math.cos(a) * m.R, y: m.y + Math.sin(a) * m.R, vx: 0, vy: 0 };
  });
  let pointer = null;
  const berries = [];
  let boops = count('boops'), snacks = count('snacks');
  boopsEl.textContent = boops; snacksEl.textContent = snacks;
  let time = 0, hopCooldown = 0;
  const floorY = () => state.h - 46;

  function wake() {
    m.idle = 0;
    if (m.asleep) { m.asleep = false; setFace('surprised', 1); tone(mtof(76), { dur: 0.2, vol: 0.08, slideTo: mtof(84) }); }
  }
  function setFace(f, dur = 1.2) { m.face = f; m.faceT = dur; }

  function impulse(x, y, strength) {
    for (const p of pts) {
      const d = dist(p.x, p.y, x, y);
      const k = Math.max(0, 1 - d / (m.R * 1.6));
      const dx = p.x - m.x, dy = p.y - m.y, len = Math.hypot(dx, dy) || 1;
      p.vx -= (dx / len) * strength * k;
      p.vy -= (dy / len) * strength * k;
    }
  }

  canvas.addEventListener('pointermove', (e) => { pointer = localPoint(canvas, e); wake(); });
  canvas.addEventListener('pointerleave', () => { pointer = null; });
  canvas.addEventListener('pointerdown', (e) => {
    const p = localPoint(canvas, e);
    pointer = p; wake();
    const rect = canvas.getBoundingClientRect();
    if (dist(p.x, p.y, m.x, m.y) < m.R * 1.15) {
      // BOOP
      impulse(p.x, p.y, 520);
      m.vy -= 120;
      squeak();
      setFace('boop', 0.9);
      m.happy = clamp(m.happy + 6, 0, 100);
      boops = bump('boops'); boopsEl.textContent = boops;
      floatText(rect.left + p.x, rect.top + p.y, ['💗', '💖', '💕', '✨'], { count: 3, size: 24 });
      if (boops >= 10) unlock('boop');
      if (boops % 25 === 0) { spin(); }
    } else {
      // drop a strawberry
      berries.push({ x: p.x, y: Math.min(p.y, floorY() - 10), vy: 0, landed: false, t: 0 });
      tone(mtof(84), { dur: 0.15, vol: 0.06, type: 'sine', slideTo: mtof(72) });
      if (berries.length > 6) berries.shift();
    }
  });

  function spin() { m.spin = 1; boing(); setFace('joy', 2); }

  function updateUI() {
    happyEl.style.width = `${m.happy}%`;
    let mood = m.asleep ? 'asleep 💤'
      : m.face === 'eat' ? 'munching'
      : m.face === 'boop' ? 'booped!'
      : m.face === 'joy' ? 'ecstatic'
      : m.happy > 80 ? 'overjoyed'
      : m.happy > 55 ? 'happy'
      : m.happy > 30 ? 'curious'
      : m.happy > 12 ? 'lonely' : 'very sad';
    if (moodEl.textContent !== mood) moodEl.textContent = mood;
  }

  visibleLoop(canvas, (dt) => {
    time += dt;
    const { w, h } = state;
    const fy = floorY();

    // --- brain ---
    m.happy = clamp(m.happy - dt * 0.7, 0, 100);
    m.idle += dt;
    if (!m.asleep && m.idle > 14) { m.asleep = true; unlock('sleepy'); }
    m.faceT -= dt;
    if (m.faceT <= 0 && m.face !== 'curious') m.face = 'curious';

    // target: nearest berry, else pointer, else wander
    let tx = m.x;
    const landed = berries.filter((b) => b.landed);
    if (!m.asleep) {
      if (landed.length) {
        landed.sort((a, b) => Math.abs(a.x - m.x) - Math.abs(b.x - m.x));
        tx = landed[0].x;
      } else if (pointer) tx = pointer.x;
      else tx = w / 2 + Math.sin(time * 0.3) * w * 0.3;
    }
    tx = clamp(tx, m.R + 10, w - m.R - 10);

    // --- center physics ---
    m.vy += 1300 * dt;
    m.x += m.vx * dt; m.y += m.vy * dt;
    const ground = fy - m.R * 0.92;
    m.grounded = m.y >= ground;
    if (m.grounded) {
      m.y = ground;
      if (m.vy > 260) { impulse(m.x, m.y + m.R, m.vy * 0.25); noise({ dur: 0.06, vol: 0.05, freq: 300, q: 1 }); }
      m.vy = 0;
      m.vx *= Math.pow(0.0005, dt);
      hopCooldown -= dt;
      const dx = tx - m.x;
      if (!m.asleep && Math.abs(dx) > 26 && hopCooldown <= 0) {
        const eager = landed.length ? 1.25 : 1;
        m.vy = -rand(330, 420) * eager;
        m.vx = clamp(dx * 2.2, -380, 380) * eager;
        hopCooldown = rand(0.08, 0.25);
        impulse(m.x, m.y + m.R, -160); // stretch upward
        if (Math.random() < 0.3) tone(mtof(rand(74, 86)), { dur: 0.12, vol: 0.035, type: 'sine', slideTo: mtof(90), space: 0.1 });
      }
    }
    if (m.x < m.R) { m.x = m.R; m.vx = Math.abs(m.vx); }
    if (m.x > w - m.R) { m.x = w - m.R; m.vx = -Math.abs(m.vx); }

    // --- berries ---
    for (let i = berries.length - 1; i >= 0; i--) {
      const b = berries[i];
      b.t += dt;
      if (!b.landed) {
        b.vy += 1400 * dt; b.y += b.vy * dt;
        if (b.y >= fy - 10) { b.y = fy - 10; b.landed = b.vy < 150; b.vy = -b.vy * 0.35; }
      }
      if (dist(b.x, b.y, m.x, m.y) < m.R * 1.05 && !m.asleep) {
        berries.splice(i, 1);
        m.eat = 0.6; setFace('eat', 0.8);
        m.happy = clamp(m.happy + 14, 0, 100);
        m.R = Math.min(70, m.R + 1.2);
        snacks = bump('snacks'); snacksEl.textContent = snacks;
        const rect = canvas.getBoundingClientRect();
        for (let k = 0; k < 3; k++) noise({ dur: 0.05, vol: 0.12, freq: 900, q: 3, when: now() + k * 0.09 });
        tone(mtof(79), { dur: 0.3, vol: 0.08, when: now() + 0.3, slideTo: mtof(91) });
        sparks(rect.left + b.x, rect.top + b.y, 14, { colors: ['#ff4d6d', '#7ef2d4', '#fff'], speed: 160 });
        if (snacks >= 5) unlock('feed');
        if (m.happy > 95) spin();
      }
    }

    // --- soft body ---
    m.spin = Math.max(0, m.spin - dt * 0.7);
    const spinA = (1 - m.spin) * TAU * (m.spin > 0 ? 1 : 0);
    const breathe = 1 + Math.sin(time * (m.asleep ? 1.4 : 2.4)) * (m.asleep ? 0.035 : 0.02);
    const stretch = clamp(-m.vy / 1400, -0.25, 0.3);
    for (const p of pts) {
      const a = p.a + spinA;
      const rx = m.R * breathe * (1 - stretch * 0.6), ry = m.R * breathe * (1 + stretch);
      const txp = m.x + Math.cos(a) * rx, typ = Math.min(m.y + Math.sin(a) * ry, fy - 1);
      p.vx += (txp - p.x) * 170 * dt; p.vy += (typ - p.y) * 170 * dt;
      p.vx *= Math.pow(0.012, dt); p.vy *= Math.pow(0.012, dt);
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.y > fy) { p.y = fy; p.vy = Math.min(0, p.vy); }
    }

    // --- eyes & blinking ---
    const lt = pointer || (landed[0] ? { x: landed[0].x, y: landed[0].y } : { x: m.x + Math.sin(time) * 50, y: m.y - 20 });
    const ldx = lt.x - m.x, ldy = lt.y - m.y, ll = Math.hypot(ldx, ldy) || 1;
    const lk = Math.min(1, ll / 120);
    m.look.x = lerp(m.look.x, (ldx / ll) * lk, 0.15);
    m.look.y = lerp(m.look.y, (ldy / ll) * lk, 0.15);
    m.nextBlink -= dt;
    if (m.nextBlink <= 0) { m.blink = 0.16; m.nextBlink = rand(2, 5); }
    m.blink = Math.max(0, m.blink - dt);

    // --- draw scene ---
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#1b1442'); bg.addColorStop(1, '#2a1d52');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    // window with moon
    const wx = w - 150, wy = 34;
    ctx.fillStyle = '#0c0a24'; ctx.fillRect(wx, wy, 104, 84);
    ctx.fillStyle = '#ffe9a8'; ctx.beginPath(); ctx.arc(wx + 70, wy + 30, 14, 0, TAU); ctx.fill();
    ctx.fillStyle = '#0c0a24'; ctx.beginPath(); ctx.arc(wx + 64, wy + 26, 12, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#5a4890'; ctx.lineWidth = 5; ctx.strokeRect(wx, wy, 104, 84);
    ctx.beginPath(); ctx.moveTo(wx + 52, wy); ctx.lineTo(wx + 52, wy + 84); ctx.moveTo(wx, wy + 42); ctx.lineTo(wx + 104, wy + 42); ctx.stroke();
    // floor
    ctx.fillStyle = '#3a2a6a'; ctx.fillRect(0, fy, w, h - fy);
    ctx.fillStyle = '#4a3880'; ctx.fillRect(0, fy, w, 4);
    // rug
    ctx.fillStyle = '#ff7eb622';
    ctx.beginPath(); ctx.ellipse(w / 2, fy + 18, w * 0.3, 12, 0, 0, TAU); ctx.fill();

    // berries
    for (const b of berries) {
      ctx.save(); ctx.translate(b.x, b.y + Math.sin(b.t * 6) * (b.landed ? 1 : 0));
      ctx.fillStyle = '#ff4d6d';
      ctx.beginPath(); ctx.moveTo(0, 10); ctx.bezierCurveTo(-12, 2, -10, -8, 0, -7); ctx.bezierCurveTo(10, -8, 12, 2, 0, 10); ctx.fill();
      ctx.fillStyle = '#ffe39b';
      for (const [sx, sy] of [[-4, -2], [3, -3], [0, 3], [-2, 6], [4, 2]]) { ctx.fillRect(sx, sy, 1.5, 1.5); }
      ctx.fillStyle = '#4fd18b';
      ctx.beginPath(); ctx.ellipse(-3, -8, 4, 2, -0.5, 0, TAU); ctx.ellipse(3, -8, 4, 2, 0.5, 0, TAU); ctx.fill();
      ctx.restore();
    }

    // shadow
    const air = clamp((ground - m.y) / 120, 0, 1);
    ctx.fillStyle = `rgba(0,0,0,${0.3 - air * 0.18})`;
    ctx.beginPath(); ctx.ellipse(m.x, fy + 3, m.R * (1 - air * 0.4), 7, 0, 0, TAU); ctx.fill();

    // body
    const hue = 330 - (100 - m.happy) * 0.6; // greyer-pink when sad
    const sat = 40 + m.happy * 0.5;
    const grad = ctx.createRadialGradient(m.x - m.R * 0.35, m.y - m.R * 0.45, m.R * 0.1, m.x, m.y, m.R * 1.3);
    grad.addColorStop(0, `hsl(${hue}, ${sat}%, 94%)`);
    grad.addColorStop(0.6, `hsl(${hue}, ${sat}%, 80%)`);
    grad.addColorStop(1, `hsl(${hue - 10}, ${sat}%, 66%)`);
    smoothClosedPath(ctx, pts);
    ctx.fillStyle = grad; ctx.fill();
    ctx.strokeStyle = `hsla(${hue - 20}, 50%, 45%, 0.35)`; ctx.lineWidth = 2; ctx.stroke();
    // shine
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath(); ctx.ellipse(m.x - m.R * 0.42, m.y - m.R * 0.5, m.R * 0.16, m.R * 0.09, -0.6, 0, TAU); ctx.fill();

    // face (follows the body's real centroid for jiggle)
    let cx = 0, cy = 0; for (const p of pts) { cx += p.x; cy += p.y; } cx /= N; cy /= N;
    const fx = cx + m.look.x * m.R * 0.22, fyy = cy + m.look.y * m.R * 0.15 - m.R * 0.08;
    const eyeDX = m.R * 0.33, eyeR = m.R * 0.13;
    const closed = m.asleep || m.blink > 0 || m.face === 'joy';
    ctx.fillStyle = '#2b1730'; ctx.strokeStyle = '#2b1730'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    for (const s of [-1, 1]) {
      const ex = fx + s * eyeDX;
      if (closed) {
        ctx.beginPath();
        if (m.face === 'joy') ctx.arc(ex, fyy + 3, eyeR, Math.PI * 1.15, Math.PI * 1.85);
        else ctx.arc(ex, fyy - 2, eyeR, Math.PI * 0.15, Math.PI * 0.85);
        ctx.stroke();
      } else if (m.face === 'boop') {
        if (s < 0) {
          ctx.beginPath(); ctx.moveTo(ex - eyeR, fyy - eyeR * 0.7); ctx.lineTo(ex + eyeR * 0.6, fyy); ctx.lineTo(ex - eyeR, fyy + eyeR * 0.7);
          ctx.stroke();
        }
      } else {
        const big = m.face === 'surprised' ? 1.35 : 1;
        ctx.beginPath(); ctx.ellipse(ex, fyy, eyeR * big, eyeR * 1.2 * big, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.arc(ex - eyeR * 0.35 + m.look.x * 2, fyy - eyeR * 0.45 + m.look.y * 2, eyeR * 0.38, 0, TAU); ctx.fill();
        ctx.fillStyle = '#2b1730';
      }
    }
    // mirror the left boop chevron for the right eye
    if (m.face === 'boop' && !closed) {
      const ex = fx + eyeDX;
      ctx.beginPath(); ctx.moveTo(ex + eyeR, fyy - eyeR * 0.7); ctx.lineTo(ex - eyeR * 0.6, fyy); ctx.lineTo(ex + eyeR, fyy + eyeR * 0.7); ctx.stroke();
    }
    // blush
    ctx.fillStyle = `rgba(255, 110, 150, ${0.25 + m.happy / 300})`;
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(fx + s * eyeDX * 1.45, fyy + m.R * 0.2, m.R * 0.13, m.R * 0.07, 0, 0, TAU); ctx.fill(); }
    // mouth
    const my = fyy + m.R * 0.24;
    ctx.beginPath();
    if (m.face === 'eat' || m.eat > 0) {
      m.eat = Math.max(0, m.eat - dt);
      const o = Math.abs(Math.sin(time * 22)) * m.R * 0.1 + 2;
      ctx.ellipse(fx, my + 2, m.R * 0.09, o, 0, 0, TAU); ctx.fill();
    } else if (m.asleep) {
      ctx.ellipse(fx, my + 2, 3, 2 + Math.sin(time * 1.4) * 1, 0, 0, TAU); ctx.fill();
    } else if (m.face === 'surprised' || m.face === 'boop') {
      ctx.ellipse(fx, my + 3, m.R * 0.07, m.R * 0.09, 0, 0, TAU); ctx.fill();
    } else if (m.happy > 30) {
      const smile = 0.4 + m.happy / 200;
      ctx.moveTo(fx - m.R * 0.12, my);
      ctx.quadraticCurveTo(fx - m.R * 0.06, my + m.R * 0.12 * smile, fx, my);
      ctx.quadraticCurveTo(fx + m.R * 0.06, my + m.R * 0.12 * smile, fx + m.R * 0.12, my);
      ctx.stroke();
    } else {
      ctx.moveTo(fx - m.R * 0.1, my + 6); ctx.quadraticCurveTo(fx, my - 2, fx + m.R * 0.1, my + 6); ctx.stroke();
    }
    // zzz
    if (m.asleep) {
      ctx.fillStyle = 'rgba(200,190,255,0.8)';
      for (let k = 0; k < 3; k++) {
        const ph = (time * 0.5 + k / 3) % 1;
        ctx.globalAlpha = 1 - ph;
        ctx.font = `${12 + k * 5}px "Space Grotesk", sans-serif`;
        ctx.fillText('z', m.x + m.R * 0.7 + ph * 30, m.y - m.R * 0.8 - ph * 50);
      }
      ctx.globalAlpha = 1;
    }
    // sad rain cloud when very sad
    if (m.happy < 12 && !m.asleep) {
      ctx.fillStyle = 'rgba(160,160,200,0.6)';
      ctx.beginPath(); ctx.arc(m.x - 14, m.y - m.R - 34, 14, 0, TAU); ctx.arc(m.x + 6, m.y - m.R - 40, 18, 0, TAU); ctx.arc(m.x + 24, m.y - m.R - 32, 12, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(142,197,255,0.8)';
      for (let k = 0; k < 4; k++) { const ry = ((time * 80 + k * 13) % 30); ctx.fillRect(m.x - 18 + k * 12, m.y - m.R - 22 + ry, 1.5, 5); }
    }

    // hint
    if (count('boops') === 0) {
      ctx.fillStyle = 'rgba(181,173,219,0.55)';
      ctx.font = '13px "Space Grotesk", sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('↓ boop the mochi · click the floor to drop a strawberry', w / 2, 26);
      ctx.textAlign = 'start';
    }
    updateUI();
  });

  return {
    celebrate() {
      wake(); spin();
      m.happy = 100;
      const r = canvas.getBoundingClientRect();
      floatText(r.left + m.x, r.top + m.y, ['💗', '💖', '💕', '🍓', '✨'], { count: 18, size: 30, speed: 260 });
    },
  };
}
