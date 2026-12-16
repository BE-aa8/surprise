// "Surprise!" — every letter is a little instrument.
import { tone, pentaNote } from './audio.js';
import { sparks } from './fx.js';
import { unlock } from './achievements.js';
import { pick, rand } from './utils.js';

const GLOWS = ['#ffd36e', '#ff7eb6', '#7ef2d4', '#8ec5ff', '#b18cff', '#ff9a5a'];

export function initHero() {
  const h = document.getElementById('hero-title');
  const text = h.textContent;
  h.textContent = '';
  const touched = new Set();
  [...text].forEach((c, i) => {
    const s = document.createElement('span');
    s.className = 'ch';
    s.textContent = c;
    s.setAttribute('aria-hidden', 'true');
    s.style.animationDelay = `${0.25 + i * 0.07}s`;
    h.appendChild(s);
    const hit = () => {
      const glow = pick(GLOWS);
      s.style.setProperty('--glow', glow);
      s.style.transform = `translateY(${rand(-40, -18)}px) rotate(${rand(-18, 18)}deg) scale(1.12)`;
      s.classList.add('hit');
      tone(pentaNote(i + 3, 60), { type: 'triangle', dur: 0.9, vol: 0.12, harmonics: true });
      const r = s.getBoundingClientRect();
      sparks(r.left + r.width / 2, r.top + r.height * 0.3, 12, { colors: [glow, '#fff'], speed: 200 });
      clearTimeout(s._t);
      s._t = setTimeout(() => { s.style.transform = ''; s.classList.remove('hit'); }, 420);
      touched.add(i);
      if (touched.size === text.length) unlock('letters');
    };
    s.addEventListener('pointerenter', hit);
    s.addEventListener('pointerdown', hit);
  });
}
