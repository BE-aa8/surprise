// Exhibit XII: Infinite Bubble Wrap. Pure satisfaction.
import { rand, pick } from './utils.js';
import { tone, noise, mtof, chime } from './audio.js';
import { sparks, floatText, confetti } from './fx.js';
import { unlock, bump, count } from './achievements.js';

const COLS = 12, ROWS = 6;
const WORDS = ['pop!', 'POP', 'pok', 'snap', 'plip', 'blip', '*pop*'];

export function initBubbleWrap() {
  const sheet = document.getElementById('wrap-sheet');
  const countEl = document.getElementById('wrap-count');
  const newBtn = document.getElementById('wrap-new');
  let total = count('pops');
  let left = 0;
  let dragging = false;
  countEl.textContent = total;

  function popSound(big = false) {
    noise({ dur: 0.05, vol: big ? 0.4 : 0.28, freq: rand(1400, 2600), q: 0.8 });
    noise({ dur: 0.02, vol: 0.2, freq: 6000, type: 'highpass' });
    tone(rand(180, 260), { dur: 0.06, vol: 0.12, slideTo: 90, space: 0 });
  }

  function pop(b, e) {
    if (b.classList.contains('popped')) return;
    b.classList.add('popped');
    b.setAttribute('aria-pressed', 'true');
    const golden = b.classList.contains('golden');
    popSound(golden);
    left--;
    total = bump('pops');
    countEl.textContent = total;
    const r = b.getBoundingClientRect();
    const x = e?.clientX ?? r.left + r.width / 2, y = e?.clientY ?? r.top + r.height / 2;
    if (golden) {
      sparks(x, y, 40, { colors: ['#ffd36e', '#fff'], speed: 320 });
      floatText(x, y, '✨ lucky! ✨', { size: 20 });
      chime(84);
    } else if (Math.random() < 0.12) floatText(x, y, pick(WORDS), { size: 16, speed: 80 });
    if (total >= 100) unlock('wrap');
    if (left === 0) {
      setTimeout(() => {
        const sr = sheet.getBoundingClientRect();
        confetti(sr.left + sr.width / 2, sr.top + sr.height / 2, 120, { speed: 900 });
        for (let i = 0; i < 6; i++) tone(mtof(72 + [0, 4, 7, 12, 16, 19][i]), { dur: 0.6, vol: 0.06, when: 0 });
        fresh();
      }, 500);
    }
  }

  function fresh() {
    sheet.innerHTML = '';
    left = COLS * ROWS;
    sheet.style.setProperty('--cols', COLS);
    for (let i = 0; i < COLS * ROWS; i++) {
      const b = document.createElement('button');
      b.className = 'bubble-cell';
      b.setAttribute('aria-label', 'Pop');
      b.setAttribute('aria-pressed', 'false');
      if (Math.random() < 0.025) b.classList.add('golden');
      b.style.setProperty('--d', `${(i % COLS) * 18 + Math.floor(i / COLS) * 18}ms`);
      sheet.appendChild(b);
    }
  }

  sheet.addEventListener('pointerdown', (e) => {
    dragging = true;
    const b = e.target.closest('.bubble-cell'); if (b) pop(b, e);
  });
  // Drag across to pop many (great on touch screens).
  sheet.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const b = el?.closest?.('.bubble-cell'); if (b && sheet.contains(b)) pop(b, e);
  });
  window.addEventListener('pointerup', () => { dragging = false; });
  sheet.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('bubble-cell')) { e.preventDefault(); pop(e.target); }
  });
  newBtn.addEventListener('click', () => { fresh(); noise({ dur: 0.5, vol: 0.12, freq: 600, sweepTo: 3000 }); });
  fresh();
}
