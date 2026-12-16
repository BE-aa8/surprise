// Achievement system: tiny rewards for poking at everything.
import { store, toast } from './utils.js';
import { sparkle } from './audio.js';
import { confetti, fxSize } from './fx.js';

export const ACHIEVEMENTS = [
  { id: 'open', icon: '🎁', name: 'Unwrapped', desc: 'Opened the present. (It took a few tries.)' },
  { id: 'letters', icon: '🔤', name: 'Letter Tickler', desc: 'Hovered every letter of "Surprise!"' },
  { id: 'constellation', icon: '🌌', name: 'Astronomer', desc: 'Hung a constellation in the sky.' },
  { id: 'stars50', icon: '✨', name: 'Star Hoarder', desc: 'Placed 50 stars in total.' },
  { id: 'garden', icon: '🌷', name: 'Green Thumb', desc: 'Grew a garden of 16+ flowers and let it sing.' },
  { id: 'boop', icon: '👆', name: 'Professional Booper', desc: 'Booped Mochi 10 times.' },
  { id: 'feed', icon: '🍓', name: 'Snack Provider', desc: 'Fed Mochi 5 strawberries.' },
  { id: 'sleepy', icon: '💤', name: 'Shhh', desc: 'Let Mochi fall asleep.' },
  { id: 'fortune', icon: '🔮', name: 'Seeker of Truth', desc: 'Received 5 fortunes from Madame Zoltra.' },
  { id: 'moon25', icon: '🌙', name: 'Moon Catcher', desc: 'Scored 25+ in Moon Catcher.' },
  { id: 'moon100', icon: '🌈', name: 'Lunar Legend', desc: 'Scored 100+ in Moon Catcher.' },
  { id: 'button', icon: '🔴', name: 'Rule Breaker', desc: 'Pressed the button you were told not to press.' },
  { id: 'button25', icon: '🤯', name: 'Chaos Agent', desc: 'Pressed the button 25 times.' },
  { id: 'fireworks', icon: '🎆', name: 'Pyrotechnician', desc: 'Launched 20 fireworks.' },
  { id: 'fish', icon: '🐠', name: 'Fish Whisperer', desc: 'Fed the aquarium fish 20 times.' },
  { id: 'kaleido', icon: '🔮', name: 'Light Painter', desc: 'Saved a kaleidoscope masterpiece.' },
  { id: 'theremin', icon: '🎻', name: 'Spooky Virtuoso', desc: 'Played the theremin for 30 seconds.' },
  { id: 'snow', icon: '❄️', name: 'Blizzard Maker', desc: 'Shook the snow globe really, really hard.' },
  { id: 'planet', icon: '🪐', name: 'World Builder', desc: 'Named and claimed a planet.' },
  { id: 'wrap', icon: '🫧', name: 'Pop Star', desc: 'Popped 100 bubbles of bubble wrap.' },
  { id: 'pond', icon: '🌊', name: 'Ripple Effect', desc: 'Made 50 splashes in the koi pond.' },
  { id: 'fireflies', icon: '🫙', name: 'Catch & Release', desc: 'Caught fireflies, then set them free.' },
  { id: 'words', icon: '🔠', name: 'Wordsmith', desc: 'Dropped 50 letters into the word fountain.' },
  { id: 'konami', icon: '🕹️', name: 'Old School', desc: 'Entered the ancient code.' },
  { id: 'mochiname', icon: '💗', name: 'Best Friends', desc: 'Typed your new friend\'s name.' },
  { id: 'all', icon: '👑', name: 'Universe Complete', desc: 'Found every other achievement. You are amazing.' },
];

let got = new Set(store.get('ach', []));
const listeners = [];

export function hasAch(id) { return got.has(id); }

export function unlock(id) {
  if (got.has(id)) return false;
  const a = ACHIEVEMENTS.find((x) => x.id === id);
  if (!a) return false;
  got.add(id);
  store.set('ach', [...got]);
  toast(a.icon, a.name, 'achievement unlocked');
  sparkle();
  const { w } = fxSize();
  confetti(w - 70, 40, 40, { angle: Math.PI / 2, spread: 1.6, speed: 500 });
  render();
  const btn = document.getElementById('trophy-btn');
  btn.classList.remove('bump'); void btn.offsetWidth; btn.classList.add('bump');
  listeners.forEach((fn) => fn(id));
  if (id !== 'all' && ACHIEVEMENTS.every((x) => x.id === 'all' || got.has(x.id))) setTimeout(() => unlock('all'), 1200);
  return true;
}

export function onUnlock(fn) { listeners.push(fn); }

function render() {
  document.getElementById('trophy-count').textContent = `${got.size}/${ACHIEVEMENTS.length}`;
  const ul = document.getElementById('ach-list');
  ul.innerHTML = '';
  for (const a of ACHIEVEMENTS) {
    const li = document.createElement('li');
    const have = got.has(a.id);
    li.className = have ? 'got' : '';
    li.innerHTML = '<span class="ic"></span><div><b></b><small></small></div>';
    li.querySelector('.ic').textContent = have ? a.icon : '🔒';
    li.querySelector('b').textContent = have ? a.name : '???';
    li.querySelector('small').textContent = a.desc;
    ul.appendChild(li);
  }
}

export function initAchievements() {
  render();
  const drawer = document.getElementById('drawer');
  const toggle = (open) => {
    drawer.classList.toggle('open', open);
    drawer.setAttribute('aria-hidden', String(!open));
  };
  document.getElementById('trophy-btn').addEventListener('click', () => toggle(!drawer.classList.contains('open')));
  document.getElementById('drawer-close').addEventListener('click', () => toggle(false));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') toggle(false); });
  document.addEventListener('pointerdown', (e) => {
    if (drawer.classList.contains('open') && !drawer.contains(e.target) && !e.target.closest('#trophy-btn')) toggle(false);
  });
}

// Simple counters that persist.
export function bump(key, n = 1) {
  const v = store.get('count:' + key, 0) + n;
  store.set('count:' + key, v);
  return v;
}
export const count = (key) => store.get('count:' + key, 0);
