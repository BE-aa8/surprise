// The present on the first screen. It's a little stuck. On purpose.
import { tone, mtof, chime, boing, whoosh, noise, now } from './audio.js';
import { confetti, sparks } from './fx.js';
import { warp } from './skybg.js';
import { unlock } from './achievements.js';
import { pick } from './utils.js';

const STUCK_LINES = [
  ['hmm. it seems a little stuck…', 'give it another go'],
  ['it wiggled! keep going!', 'one more good shake'],
];

export function initGift(onOpen) {
  const screen = document.getElementById('gift-screen');
  const gift = document.getElementById('gift');
  const hint = document.getElementById('gift-hint');
  let clicks = 0, opened = false;

  const shake = (cls) => {
    gift.classList.remove('shake', 'shake-hard');
    void gift.offsetWidth;
    gift.classList.add(cls);
  };

  gift.addEventListener('click', () => {
    if (opened) return;
    clicks++;
    const r = gift.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    if (clicks < 3) {
      shake(clicks === 1 ? 'shake' : 'shake-hard');
      hint.textContent = pick(STUCK_LINES[clicks - 1]);
      // rattling sounds
      for (let i = 0; i < 6; i++) noise({ dur: 0.05, vol: 0.12, freq: 600 + i * 200, when: now() + i * 0.07, q: 4 });
      tone(mtof(60 + clicks * 5), { type: 'triangle', dur: 0.3, vol: 0.1 });
      sparks(cx, cy, 10 * clicks, { speed: 220 });
      return;
    }
    opened = true;
    hint.textContent = '✨';
    gift.classList.remove('shake', 'shake-hard');
    gift.classList.add('open');
    screen.classList.add('opening');
    boing();
    setTimeout(whoosh, 120);
    setTimeout(() => chime(72), 250);
    setTimeout(() => {
      confetti(cx, cy - 40, 220, { speed: 1100 });
      sparks(cx, cy - 40, 80, { speed: 600, size: 4, life: 1.4 });
    }, 200);
    setTimeout(() => {
      warp();
      screen.classList.add('gone');
      document.body.classList.remove('locked');
      document.body.classList.add('revealed');
      unlock('open');
      onOpen && onOpen();
    }, 1500);
  });

  return {
    replay() {
      window.scrollTo({ top: 0, behavior: 'instant' });
      clicks = 0; opened = false;
      hint.textContent = 'click the box to open it';
      gift.classList.remove('open', 'shake', 'shake-hard');
      screen.classList.remove('gone', 'opening');
      document.body.classList.add('locked');
      document.body.classList.remove('revealed');
      tone(mtof(79), { dur: 0.6, vol: 0.1, type: 'triangle' });
    },
  };
}
