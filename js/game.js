// Exhibit V: Moon Catcher — catch falling stars with a crescent moon.
import { setupCanvas, visibleLoop, localPoint, rand, TAU, clamp, store, drawStar } from './utils.js';
import { tone, mtof, pentaNote, noise, boom, fanfare, sadTrombone, audio } from './audio.js';
import { sparks, confetti } from './fx.js';
import { unlock } from './achievements.js';

export function initGame() {
  const canvas = document.getElementById('game-canvas');
  const overlay = document.getElementById('game-overlay');
  const titleEl = document.getElementById('game-title');
  const msgEl = document.getElementById('game-msg');
  const startBtn = document.getElementById('game-start');
  const bestEl = document.getElementById('game-best');
  const { ctx, state } = setupCanvas(canvas);

  let best = store.get('moon-best', 0);
  bestEl.textContent = best;

  const g = {
    running: false, score: 0, lives: 3, combo: 0, t: 0, spawn: 0,
    px: 0.5, targetX: 0.5, items: [], pops: [], shake: 0, inv: 0, keys: { l: false, r: false },
  };
  let time = 0;
  const bgStars = Array.from({ length: 80 }, () => ({ x: Math.random(), y: Math.random(), s: rand(0.3, 1.4), v: rand(0.01, 0.04) }));

  function start() {
    audio();
    Object.assign(g, { running: true, score: 0, lives: 3, combo: 0, t: 0, spawn: 0, items: [], pops: [], inv: 0 });
    overlay.classList.add('hidden');
    tone(mtof(72), { dur: 0.15, vol: 0.1, type: 'square', space: 0.2 });
    tone(mtof(79), { dur: 0.3, vol: 0.1, type: 'square', when: (audio()?.currentTime || 0) + 0.12, space: 0.2 });
  }
  function gameOver() {
    g.running = false;
    const newBest = g.score > best;
    if (newBest) { best = g.score; store.set('moon-best', best); bestEl.textContent = best; }
    titleEl.textContent = newBest && g.score > 0 ? 'New best! 🌟' : 'Game over';
    const quips = g.score >= 100 ? 'Absolutely celestial.' : g.score >= 50 ? 'The stars are impressed.' : g.score >= 25 ? 'A respectable lunar performance.' : g.score >= 10 ? 'Not bad, little moon.' : 'The rocks win this round.';
    msgEl.textContent = `You caught ${g.score} points of starlight. ${quips}`;
    startBtn.textContent = 'Play again';
    overlay.classList.remove('hidden');
    if (newBest && g.score > 0) { fanfare(); const r = canvas.getBoundingClientRect(); confetti(r.left + r.width / 2, r.top + r.height / 2, 120); }
    else sadTrombone();
  }
  startBtn.addEventListener('click', start);

  canvas.addEventListener('pointermove', (e) => { g.targetX = clamp(localPoint(canvas, e).x / state.w, 0, 1); });
  canvas.addEventListener('pointerdown', (e) => { g.targetX = clamp(localPoint(canvas, e).x / state.w, 0, 1); });
  window.addEventListener('keydown', (e) => {
    if (!g.running) return;
    if (e.key === 'ArrowLeft' || e.key === 'a') { g.keys.l = true; e.preventDefault(); }
    if (e.key === 'ArrowRight' || e.key === 'd') { g.keys.r = true; e.preventDefault(); }
  });
  window.addEventListener('keyup', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'a') g.keys.l = false;
    if (e.key === 'ArrowRight' || e.key === 'd') g.keys.r = false;
  });

  function spawn() {
    const diff = Math.min(1, g.t / 90);
    const r = Math.random();
    let kind = 'star';
    if (r < 0.2 + diff * 0.18) kind = 'rock';
    else if (r > 0.965) kind = 'rainbow';
    else if (r > 0.93 && g.lives < 3) kind = 'heart';
    g.items.push({
      kind, x: rand(0.05, 0.95), y: -30,
      vy: rand(130, 190) * (1 + diff * 1.3) * (kind === 'rock' ? 1.15 : 1),
      vx: kind === 'rock' ? rand(-30, 30) : 0,
      rot: rand(0, TAU), vr: rand(-3, 3), size: kind === 'rock' ? rand(14, 24) : kind === 'rainbow' ? 16 : 13,
    });
  }

  function drawMoon(x, y, r) {
    ctx.save();
    ctx.shadowColor = '#ffe9a8'; ctx.shadowBlur = 30;
    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath();
    // crescent bowl: outer half-circle minus inner ellipse
    ctx.arc(x, y - r * 0.2, r, 0.05 * Math.PI, 0.95 * Math.PI, false);
    ctx.ellipse(x, y - r * 0.2, r * 0.95, r * 0.45, 0, Math.PI * 0.95, Math.PI * 0.05, true);
    ctx.fill();
    ctx.shadowBlur = 0;
    // face
    ctx.fillStyle = '#7a5a2a';
    ctx.beginPath(); ctx.arc(x - r * 0.3, y + r * 0.42, 2.5, 0, TAU); ctx.arc(x + r * 0.3, y + r * 0.42, 2.5, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#7a5a2a'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x, y + r * 0.5, 6, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
    ctx.restore();
  }

  visibleLoop(canvas, (dt) => {
    time += dt;
    const { w, h } = state;
    const moonY = h - 50, moonR = 40;

    if (g.running) {
      g.t += dt;
      if (g.keys.l) g.targetX = clamp(g.targetX - dt * 1.4, 0, 1);
      if (g.keys.r) g.targetX = clamp(g.targetX + dt * 1.4, 0, 1);
      g.px += (g.targetX - g.px) * Math.min(1, dt * 14);
      g.spawn -= dt;
      if (g.spawn <= 0) { spawn(); g.spawn = Math.max(0.28, 0.85 - g.t * 0.006); }
      g.inv = Math.max(0, g.inv - dt);

      const mx = g.px * w;
      for (let i = g.items.length - 1; i >= 0; i--) {
        const it = g.items[i];
        it.y += it.vy * dt; it.x += (it.vx * dt) / w; it.rot += it.vr * dt;
        const ix = it.x * w;
        const caught = it.y > moonY - moonR * 0.5 && it.y < moonY + moonR * 0.4 && Math.abs(ix - mx) < moonR + it.size * 0.5;
        if (caught) {
          g.items.splice(i, 1);
          const rect = canvas.getBoundingClientRect();
          if (it.kind === 'rock') {
            if (g.inv > 0) continue;
            g.lives--; g.combo = 0; g.shake = 0.4; g.inv = 1.2;
            boom();
            sparks(rect.left + ix, rect.top + it.y, 30, { colors: ['#999', '#c88', '#fff'], speed: 300 });
            if (g.lives <= 0) { gameOver(); break; }
          } else if (it.kind === 'heart') {
            g.lives = Math.min(3, g.lives + 1);
            tone(mtof(72), { dur: 0.4, vol: 0.12, slideTo: mtof(84), type: 'triangle' });
            g.pops.push({ x: ix, y: it.y, text: '+1 ♥', life: 1, c: '#ff7eb6' });
          } else {
            g.combo++;
            const pts = it.kind === 'rainbow' ? 5 : 1;
            const mult = 1 + Math.floor(g.combo / 10);
            g.score += pts * mult;
            tone(pentaNote(Math.min(g.combo, 14), 67), { dur: 0.35, vol: 0.12, type: 'triangle', harmonics: true });
            if (it.kind === 'rainbow') { tone(pentaNote(10, 67), { dur: 0.6, vol: 0.1, type: 'sine', harmonics: true }); }
            sparks(rect.left + ix, rect.top + it.y, it.kind === 'rainbow' ? 40 : 14, { colors: it.kind === 'rainbow' ? ['#ff7eb6', '#ffd36e', '#7ef2d4', '#8ec5ff', '#b18cff'] : ['#ffd36e', '#fff'], speed: 220 });
            g.pops.push({ x: ix, y: it.y - 10, text: `+${pts * mult}${mult > 1 ? ` (x${mult})` : ''}`, life: 1, c: it.kind === 'rainbow' ? '#7ef2d4' : '#ffd36e' });
            if (g.score >= 25) unlock('moon25');
            if (g.score >= 100) unlock('moon100');
          }
        } else if (it.y > h + 40) {
          g.items.splice(i, 1);
          if (it.kind === 'star' || it.kind === 'rainbow') { g.combo = 0; noise({ dur: 0.1, vol: 0.04, freq: 300 }); }
        }
      }
    } else {
      g.px += (g.targetX - g.px) * Math.min(1, dt * 6);
    }
    g.shake = Math.max(0, g.shake - dt);

    // ---- draw ----
    ctx.save();
    if (g.shake > 0) ctx.translate(rand(-8, 8) * g.shake, rand(-8, 8) * g.shake);
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#050318'); bg.addColorStop(1, '#1c1248');
    ctx.fillStyle = bg; ctx.fillRect(-10, -10, w + 20, h + 20);
    for (const s of bgStars) {
      s.y += s.v * dt * (g.running ? 3 : 1); if (s.y > 1) s.y -= 1;
      ctx.fillStyle = `rgba(255,255,255,${0.2 + s.s * 0.3})`;
      ctx.fillRect(s.x * w, s.y * h, s.s, s.s);
    }
    // ground haze
    const haze = ctx.createLinearGradient(0, h - 80, 0, h);
    haze.addColorStop(0, 'rgba(177,140,255,0)'); haze.addColorStop(1, 'rgba(177,140,255,0.15)');
    ctx.fillStyle = haze; ctx.fillRect(0, h - 80, w, 80);

    for (const it of g.items) {
      const x = it.x * w, y = it.y;
      ctx.save(); ctx.translate(x, y); ctx.rotate(it.rot);
      if (it.kind === 'rock') {
        ctx.fillStyle = '#6b5f7a';
        ctx.beginPath();
        for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU, rr = it.size * (0.75 + ((k * 37) % 10) / 30); k ? ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); }
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#4a4058'; ctx.beginPath(); ctx.arc(-it.size * 0.25, -it.size * 0.1, it.size * 0.2, 0, TAU); ctx.arc(it.size * 0.3, it.size * 0.25, it.size * 0.13, 0, TAU); ctx.fill();
        ctx.restore();
        // fire trail
        ctx.fillStyle = 'rgba(255,120,80,0.25)';
        ctx.beginPath(); ctx.moveTo(x - it.size * 0.6, y - it.size * 0.3); ctx.lineTo(x, y - it.size * 3); ctx.lineTo(x + it.size * 0.6, y - it.size * 0.3); ctx.fill();
        continue;
      }
      if (it.kind === 'heart') {
        ctx.rotate(-it.rot);
        ctx.font = '26px serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('💖', 0, 0);
        ctx.restore(); continue;
      }
      ctx.shadowBlur = 18;
      if (it.kind === 'rainbow') {
        ctx.shadowColor = `hsl(${(time * 300) % 360},100%,70%)`;
        ctx.fillStyle = `hsl(${(time * 300) % 360},100%,72%)`;
      } else { ctx.shadowColor = '#ffd36e'; ctx.fillStyle = '#ffe08a'; }
      drawStar(ctx, 0, 0, it.size, 5, 0.48); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.restore();
    }

    const mx = g.px * w;
    if (!(g.inv > 0 && Math.floor(time * 12) % 2)) drawMoon(mx, moonY, moonR);

    for (let i = g.pops.length - 1; i >= 0; i--) {
      const p = g.pops[i]; p.life -= dt; p.y -= 40 * dt;
      if (p.life <= 0) { g.pops.splice(i, 1); continue; }
      ctx.globalAlpha = p.life; ctx.fillStyle = p.c;
      ctx.font = '700 16px "Space Grotesk", sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(p.text, p.x, p.y); ctx.textAlign = 'start'; ctx.globalAlpha = 1;
    }

    if (g.running) {
      ctx.fillStyle = '#fff'; ctx.font = '700 22px "Space Grotesk", sans-serif';
      ctx.fillText(`★ ${g.score}`, 18, 34);
      ctx.font = '20px serif';
      ctx.fillText('💖'.repeat(g.lives) + '🖤'.repeat(Math.max(0, 3 - g.lives)), w - 100, 34);
      if (g.combo >= 5) {
        ctx.fillStyle = '#7ef2d4'; ctx.font = '600 14px "Space Grotesk", sans-serif';
        ctx.fillText(`combo ${g.combo}${g.combo >= 10 ? ` · x${1 + Math.floor(g.combo / 10)}` : ''}`, 18, 56);
      }
    }
    ctx.restore();
  });
}
