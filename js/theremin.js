// Exhibit IX: The Cosmic Theremin — left/right is pitch, up/down is brightness.
import { setupCanvas, visibleLoop, localPoint, TAU, clamp, rand } from './utils.js';
import { audio, masterNode, spaceNode, mtof } from './audio.js';
import { unlock, bump, count } from './achievements.js';

const SCALES = { penta: [0, 2, 4, 7, 9], major: [0, 2, 4, 5, 7, 9, 11], blues: [0, 3, 5, 6, 7, 10], free: null };

export function initTheremin() {
  const canvas = document.getElementById('ther-canvas');
  const scaleEl = document.getElementById('ther-scale');
  const waveEl = document.getElementById('ther-wave');
  const noteEl = document.getElementById('ther-note');
  const { ctx, state } = setupCanvas(canvas);

  let voice = null, analyser = null, buf = null;
  let pos = null, down = false, time = 0, played = count('theremin-secs');
  const trail = [];

  function midiAt(x) {
    const span = 36; // three octaves
    const raw = 48 + (x / state.w) * span;
    const sc = SCALES[scaleEl.value];
    if (!sc) return raw;
    // snap to scale (with a little glide handled by setTargetAtTime)
    const base = Math.floor(raw / 12) * 12;
    let best = raw, bd = 99;
    for (let o = -12; o <= 12; o += 12) for (const s of sc) { const m = base + o + s; const d = Math.abs(m - raw); if (d < bd) { bd = d; best = m; } }
    return best;
  }
  const NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];

  function start(p) {
    const ac = audio(); if (!ac) return;
    if (!analyser) {
      analyser = ac.createAnalyser(); analyser.fftSize = 1024;
      buf = new Float32Array(analyser.fftSize);
    }
    const t = ac.currentTime;
    const osc = ac.createOscillator(); osc.type = waveEl.value;
    const osc2 = ac.createOscillator(); osc2.type = 'sine';
    const lfo = ac.createOscillator(); lfo.frequency.value = 5.5;
    const lfoGain = ac.createGain(); lfoGain.gain.value = 6;
    const filter = ac.createBiquadFilter(); filter.type = 'lowpass'; filter.Q.value = 6;
    const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.22, t + 0.08);
    const g2 = ac.createGain(); g2.gain.value = 0.3;
    lfo.connect(lfoGain); lfoGain.connect(osc.detune); lfoGain.connect(osc2.detune);
    osc.connect(filter); osc2.connect(g2).connect(filter);
    filter.connect(g); g.connect(masterNode()); g.connect(analyser);
    const send = ac.createGain(); send.gain.value = 0.5; g.connect(send).connect(spaceNode());
    osc.start(); osc2.start(); lfo.start();
    voice = { osc, osc2, lfo, filter, g };
    move(p, true);
  }
  function move(p, instant = false) {
    pos = p;
    if (!voice) return;
    const ac = audio();
    const m = midiAt(p.x);
    const f = mtof(m);
    const yN = clamp(1 - p.y / state.h, 0, 1);
    const tc = instant ? 0.001 : 0.04;
    voice.osc.frequency.setTargetAtTime(f, ac.currentTime, tc);
    voice.osc2.frequency.setTargetAtTime(f * 2.005, ac.currentTime, tc);
    voice.filter.frequency.setTargetAtTime(300 + yN * yN * 6000, ac.currentTime, 0.05);
    voice.lfo.frequency.setTargetAtTime(3 + yN * 5, ac.currentTime, 0.1);
    const rm = Math.round(m);
    noteEl.textContent = `${NAMES[((rm % 12) + 12) % 12]}${Math.floor(rm / 12) - 1}`;
  }
  function stop() {
    if (!voice) return;
    const ac = audio(), t = ac.currentTime;
    const v = voice; voice = null;
    v.g.gain.cancelScheduledValues(t);
    v.g.gain.setTargetAtTime(0.0001, t, 0.08);
    setTimeout(() => { try { v.osc.stop(); v.osc2.stop(); v.lfo.stop(); } catch { /* already stopped */ } }, 600);
    noteEl.textContent = '—';
  }

  canvas.addEventListener('pointerdown', (e) => { down = true; canvas.setPointerCapture?.(e.pointerId); start(localPoint(canvas, e)); });
  canvas.addEventListener('pointermove', (e) => { const p = localPoint(canvas, e); if (down) move(p); else pos = p; });
  const up = () => { down = false; stop(); };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('pointerleave', () => { if (!down) pos = null; });
  waveEl.addEventListener('change', () => { if (voice) voice.osc.type = waveEl.value; });
  document.addEventListener('visibilitychange', () => { if (document.hidden) up(); });

  visibleLoop(canvas, (dt) => {
    time += dt;
    const { w, h } = state;
    if (voice) {
      played += dt;
      if (Math.floor(played) % 5 === 0 && Math.floor(played) !== Math.floor(played - dt)) bump('theremin-secs', 5);
      if (played >= 30) unlock('theremin');
    }
    ctx.fillStyle = 'rgba(8, 5, 26, 0.28)';
    ctx.fillRect(0, 0, w, h);

    // note guides
    const sc = SCALES[scaleEl.value];
    for (let m = 48; m <= 84; m++) {
      const inScale = !sc || sc.includes(m % 12);
      if (!inScale) continue;
      const x = ((m - 48) / 36) * w;
      ctx.fillStyle = m % 12 === 0 ? 'rgba(255,211,110,0.22)' : 'rgba(255,255,255,0.05)';
      ctx.fillRect(x, 0, 1, h);
      if (m % 12 === 0) { ctx.font = '11px "Space Grotesk", sans-serif'; ctx.fillStyle = 'rgba(255,211,110,0.5)'; ctx.fillText(`C${m / 12 - 1}`, x + 4, h - 8); }
    }

    // waveform
    if (analyser && voice) {
      analyser.getFloatTimeDomainData(buf);
      ctx.strokeStyle = `hsla(${(pos ? pos.x / w : 0.5) * 300}, 90%, 70%, 0.9)`;
      ctx.lineWidth = 2; ctx.shadowColor = ctx.strokeStyle; ctx.shadowBlur = 12;
      ctx.beginPath();
      for (let i = 0; i < buf.length; i++) {
        const x = (i / buf.length) * w, y = h / 2 + buf[i] * h * 0.9;
        i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      }
      ctx.stroke(); ctx.shadowBlur = 0;
    }

    // ribbon trail
    if (pos) trail.push({ x: pos.x, y: pos.y, life: 1, on: !!voice });
    for (let i = trail.length - 1; i >= 0; i--) { trail[i].life -= dt * 1.6; if (trail[i].life <= 0) trail.splice(i, 1); }
    for (let i = 1; i < trail.length; i++) {
      const a = trail[i - 1], b = trail[i];
      ctx.strokeStyle = `hsla(${(b.x / w) * 300}, 95%, 65%, ${b.life * (b.on ? 1 : 0.3)})`;
      ctx.lineWidth = (b.on ? 8 : 3) * b.life;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    if (pos) {
      const r = voice ? 14 + Math.sin(time * 20) * 3 : 8;
      const g = ctx.createRadialGradient(pos.x, pos.y, 0, pos.x, pos.y, r * 3);
      g.addColorStop(0, `hsla(${(pos.x / w) * 300}, 100%, 80%, 0.9)`); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(pos.x, pos.y, r * 3, 0, TAU); ctx.fill();
    }
    if (!voice && !pos) {
      ctx.fillStyle = 'rgba(181,173,219,0.5)'; ctx.font = '500 16px "Space Grotesk", sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('press and hold, then move around ← pitch →   ↑ brightness ↓', w / 2, h / 2 + rand(0, 0));
      ctx.textAlign = 'start';
    }
  });
}
