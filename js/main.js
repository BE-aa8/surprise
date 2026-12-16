// Wires the tiny universe together.
import { initSky } from './skybg.js';
import { initAchievements, unlock } from './achievements.js';
import { initGift } from './gift.js';
import { initHero } from './hero.js';
import { initConstellation } from './constellation.js';
import { initGarden } from './garden.js';
import { initMochi } from './mochi.js';
import { initFortune } from './fortune.js';
import { initGame } from './game.js';
import { initChaos } from './chaos.js';
import { initFinale } from './finale.js';
import { initAquarium } from './aquarium.js';
import { initKaleido } from './kaleido.js';
import { initTheremin } from './theremin.js';
import { initSnowGlobe } from './snowglobe.js';
import { initPlanet } from './planet.js';
import { initBubbleWrap } from './bubblewrap.js';
import { initPond } from './pond.js';
import { initFireflies } from './fireflies.js';
import { initWords } from './words.js';
import { setMuted, isMuted, chime, audio } from './audio.js';
import { celebrate } from './fx.js';
import { toast, store } from './utils.js';

const safe = (name, fn) => {
  try { return fn(); } catch (err) { console.error(`[tiny universe] ${name} failed`, err); return null; }
};

initSky();
initAchievements();
initHero();
const gift = initGift(() => {
  setTimeout(() => toast('👋', 'Welcome to your tiny universe. Scroll down!', null, 3800), 900);
});
safe('constellation', initConstellation);
const garden = safe('garden', initGarden);
const mochi = safe('mochi', initMochi);
safe('fortune', initFortune);
safe('game', initGame);
const chaos = safe('chaos', initChaos);
safe('aquarium', initAquarium);
safe('kaleido', initKaleido);
safe('theremin', initTheremin);
safe('snowglobe', initSnowGlobe);
safe('planet', initPlanet);
safe('bubblewrap', initBubbleWrap);
safe('pond', initPond);
safe('fireflies', initFireflies);
safe('words', initWords);
safe('finale', initFinale);

// ---------- sound toggle ----------
const muteBtn = document.getElementById('mute-btn');
const applyMute = (m) => { setMuted(m); muteBtn.textContent = m ? '🔇' : '🔊'; store.set('muted', m); };
applyMute(store.get('muted', false));
muteBtn.addEventListener('click', () => { audio(); applyMute(!isMuted()); });

// ---------- section dots + reveal-on-scroll ----------
const dots = document.getElementById('dots');
const sections = [...document.querySelectorAll('main > section')];
sections.forEach((s) => {
  const a = document.createElement('a');
  a.href = `#${s.id}`;
  a.setAttribute('aria-label', s.dataset.name);
  const label = document.createElement('span'); label.textContent = s.dataset.name;
  a.appendChild(label);
  dots.appendChild(a);
});
const dotLinks = [...dots.children];
const spy = new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (e.isIntersecting) {
      const i = sections.indexOf(e.target);
      dotLinks.forEach((d, j) => d.classList.toggle('active', i === j));
    }
  }
}, { threshold: 0.45 });
sections.forEach((s) => spy.observe(s));

const revealEls = document.querySelectorAll('.exhibit-head, .card, .fortune-wrap, .button-stage, .letter, .map-grid');
revealEls.forEach((el) => el.classList.add('reveal'));
const rev = new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) { e.target.classList.add('in'); rev.unobserve(e.target); }
}, { threshold: 0.12 });
revealEls.forEach((el) => rev.observe(el));

// ---------- replay ----------
document.getElementById('replay').addEventListener('click', () => {
  garden?.stop();
  gift.replay();
});

// ---------- secrets ----------
const KONAMI = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a'];
let kIdx = 0, typed = '';
window.addEventListener('keydown', (e) => {
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  kIdx = k === KONAMI[kIdx] ? kIdx + 1 : (k === KONAMI[0] ? 1 : 0);
  if (kIdx === KONAMI.length) {
    kIdx = 0;
    unlock('konami');
    toast('🕹️', '↑↑↓↓←→←→BA — you absolute legend.', 'secret', 4000);
    celebrate();
    chaos?.disco(8000);
  }
  if (e.key.length === 1 && !e.target.closest?.('input, textarea, select')) {
    typed = (typed + k).slice(-12);
    if (typed.endsWith('mochi')) {
      typed = '';
      unlock('mochiname');
      toast('💗', 'Mochi heard you say their name!', 'aww', 3000);
      mochi?.celebrate();
      document.getElementById('mochi').scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    if (typed.endsWith('claude')) {
      typed = '';
      toast('✦', 'Hi! Thanks for letting me make this for you.', 'hello from the builder', 4200);
      chime(79);
    }
  }
});

// A little note for the curious.
console.log('%c✦ hello, curious one ✦', 'font: 700 20px Georgia; color: #ffd36e');
console.log('%cThis whole universe is hand-written vanilla JS: canvas + Web Audio, no libraries.\nSecrets: the Konami code, typing "mochi", typing "claude".', 'color: #b5addb');
