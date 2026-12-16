// Exhibit VI: The Button. Each press picks a different bit of chaos.
import { pick, rand, randInt, toast } from './utils.js';
import { tone, mtof, fanfare, boing, pop, whoosh, now, noise } from './audio.js';
import { confetti, celebrate, sparks, floatText, fxSize } from './fx.js';
import { unlock, bump, count } from './achievements.js';
import { setParty } from './skybg.js';

const MESSAGES = [
  'You pressed it.', 'Why would you do that.', 'Okay, that was kind of fun.', 'Again?? Bold.',
  'The button respects you.', 'It tickles.', 'You have no self-control. I love that.',
  'The button is getting attached.', 'Press harder. (Just kidding, please don\'t.)',
  'This is the best thing that\'s happened to the button all week.', 'Wheeee!',
  'You\'re really committed to this.', 'Legend says it never does the same thing twice.',
  'The button would like to thank its family.', 'Plot twist.', '👀',
];
const COMPLIMENTS = [
  'You have excellent taste in buttons.', 'You light up every room. And canvas.',
  'Your curiosity is genuinely delightful.', 'You make the internet a better place.',
  'Honestly? Iconic.', 'You\'re the reason the button gets out of bed.',
  'Ten out of ten. No notes.', 'You deserve a nice snack right now.',
  'You\'re braver than most people. They didn\'t press it.',
];

export function initChaos({ onDisco } = {}) {
  const btn = document.getElementById('big-button');
  const base = btn.parentElement;
  const msg = document.getElementById('button-msg');
  const countEl = document.getElementById('button-count');
  const disco = document.createElement('div'); disco.className = 'disco-ball'; document.body.appendChild(disco);
  let presses = count('button');
  let lastIdx = -1;
  let busy = false;
  countEl.textContent = `pressed ${presses} time${presses === 1 ? '' : 's'}`;

  const temp = (cls, ms) => { document.body.classList.add(cls); setTimeout(() => document.body.classList.remove(cls), ms); };
  const center = () => { const r = btn.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };

  const EFFECTS = [
    { name: 'Confetti storm!', run() { celebrate(); fanfare(); } },
    { name: 'Barrel roll!', run() { temp('fx-barrel', 1500); whoosh(); } },
    { name: 'Taste the rainbow.', run() { temp('fx-rainbow', 4000); for (let i = 0; i < 8; i++) tone(mtof(72 + i * 2), { dur: 0.25, vol: 0.06, when: now() + i * 0.08, type: 'triangle' }); } },
    { name: 'Australia mode.', run() { document.body.classList.add('fx-flip'); boing(); setTimeout(() => document.body.classList.remove('fx-flip'), 2600); } },
    { name: 'Honey, I shrunk the website.', run() { document.body.classList.add('fx-tiny'); tone(880, { dur: 0.5, slideTo: 1760, vol: 0.1 }); setTimeout(() => { document.body.classList.remove('fx-tiny'); tone(1760, { dur: 0.5, slideTo: 440, vol: 0.1 }); }, 2200); } },
    { name: 'EARTHQUAKE', run() { temp('fx-quake', 1600); noise({ dur: 1.6, vol: 0.3, freq: 80, type: 'lowpass' }); } },
    { name: 'Disco time! 🪩', run() { discoParty(6000); } },
    { name: 'It\'s raining emoji.', run() { emojiRain(pick([['🐸'], ['🍕', '🌮', '🍩', '🍓'], ['🐱', '😺', '😸'], ['🦆'], ['⭐', '🌟', '✨'], ['🎉', '🎊', '🥳']])); } },
    { name: 'A compliment, just for you:', run() { toast('💌', pick(COMPLIMENTS), 'the button says', 4200); tone(mtof(76), { dur: 0.8, vol: 0.1, harmonics: true }); } },
    { name: 'Bubbles! Pop them!', run() { bubbles(); } },
    { name: 'Sparkle fingers activated.', run() { sparkleTrail(9000); } },
    { name: 'Gravity is optional.', run() { gravity(); } },
    { name: 'Catch me if you can!', run() { runaway(); } },
    { name: 'The sky is having a party.', run() { setParty(true); tone(mtof(84), { dur: 1, vol: 0.08, harmonics: true }); setTimeout(() => setParty(false), 7000); } },
    { name: 'Fireworks? Already?', run() { const { w, h } = fxSize(); for (let i = 0; i < 6; i++) setTimeout(() => { sparks(rand(w * 0.15, w * 0.85), rand(h * 0.15, h * 0.5), 70, { speed: 420, size: 3.5, life: 1.4, colors: [pick(['#ff7eb6', '#ffd36e', '#7ef2d4', '#8ec5ff', '#b18cff']), '#fff'] }); noise({ dur: 0.6, vol: 0.2, freq: 600, sweepTo: 100, type: 'lowpass' }); }, i * 280); } },
  ];

  btn.addEventListener('click', () => {
    if (busy) return;
    busy = true; setTimeout(() => (busy = false), 450);
    presses = bump('button');
    countEl.textContent = `pressed ${presses} time${presses === 1 ? '' : 's'}`;
    let idx;
    do { idx = randInt(0, EFFECTS.length - 1); } while (idx === lastIdx);
    lastIdx = idx;
    const e = EFFECTS[idx];
    msg.textContent = presses === 1 ? 'You pressed it. Of course you did.' : `${pick(MESSAGES)} ${e.name}`;
    const c = center();
    sparks(c.x, c.y, 20, { colors: ['#ff4d6d', '#fff', '#ffd36e'], speed: 260 });
    pop();
    e.run();
    unlock('button');
    if (presses >= 25) unlock('button25');
    if (presses === 100) toast('💯', 'One hundred presses. The button is speechless.', 'milestone', 5000);
  });

  function discoParty(ms) {
    document.body.classList.add('fx-disco');
    setParty(true);
    const beat = 60 / 124;
    const t0 = now();
    for (let i = 0; i < Math.floor(ms / 1000 / beat); i++) {
      tone(55, { dur: 0.2, vol: 0.25, slideTo: 40, when: t0 + i * beat, space: 0 });
      noise({ dur: 0.05, vol: 0.06, freq: 8000, type: 'highpass', when: t0 + i * beat + beat / 2 });
      if (i % 2) tone(mtof([69, 72, 76, 74][i % 4]), { dur: 0.15, vol: 0.05, type: 'square', when: t0 + i * beat + beat * 0.25 });
    }
    onDisco && onDisco();
    setTimeout(() => { document.body.classList.remove('fx-disco'); setParty(false); }, ms);
  }

  function emojiRain(set) {
    for (let i = 0; i < 70; i++) {
      const el = document.createElement('div');
      el.className = 'emoji-drop';
      el.textContent = pick(set);
      el.style.left = `${rand(0, 100)}vw`;
      el.style.fontSize = `${rand(22, 48)}px`;
      el.style.animationDuration = `${rand(2.2, 4.5)}s`;
      el.style.animationDelay = `${rand(0, 1.8)}s`;
      el.style.setProperty('--rot', `${rand(-540, 540)}deg`);
      document.body.appendChild(el);
      setTimeout(() => el.remove(), 7000);
    }
    for (let i = 0; i < 6; i++) pop();
  }

  function bubbles() {
    let popped = 0;
    for (let i = 0; i < 26; i++) {
      const b = document.createElement('button');
      b.className = 'bubble';
      b.setAttribute('aria-label', 'Pop bubble');
      const s = rand(36, 90);
      Object.assign(b.style, { width: `${s}px`, height: `${s}px`, left: `${rand(0, 95)}vw`, top: `${rand(100, 130)}vh`, animationDuration: `${rand(6, 11)}s`, animationDelay: `${rand(0, 3)}s` });
      b.style.setProperty('--drift', `${rand(-120, 120)}px`);
      b.addEventListener('pointerdown', (ev) => {
        ev.stopPropagation();
        b.classList.add('pop'); pop(); popped++;
        sparks(ev.clientX, ev.clientY, 8, { colors: ['#fff', '#8ec5ff'], speed: 150 });
        if (popped === 10) toast('🫧', 'Ten bubbles popped. Very satisfying.', 'nice', 2500);
        setTimeout(() => b.remove(), 260);
      });
      document.body.appendChild(b);
      setTimeout(() => b.remove(), 15000);
    }
  }

  function sparkleTrail(ms) {
    let last = 0;
    const move = (e) => {
      const t = performance.now(); if (t - last < 16) return; last = t;
      sparks(e.clientX, e.clientY, 3, { colors: ['#ffd36e', '#ff7eb6', '#7ef2d4', '#fff'], speed: 80, g: 120, size: 2.5, life: 0.7 });
    };
    window.addEventListener('pointermove', move);
    setTimeout(() => window.removeEventListener('pointermove', move), ms);
  }

  function gravity() {
    const els = [...document.querySelectorAll('.exhibit-head, .card, .hero > *, .fortune-wrap, .letter')]
      .filter((el) => { const r = el.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; });
    els.forEach((el, i) => {
      el.classList.add('fall-away');
      setTimeout(() => { el.style.transform = `translateY(${innerHeight * 1.2}px) rotate(${rand(-40, 40)}deg)`; }, i * 90);
    });
    tone(600, { dur: 1.2, slideTo: 80, vol: 0.12, type: 'triangle' });
    setTimeout(() => {
      els.forEach((el) => { el.style.transition = 'transform .9s cubic-bezier(.3,1.5,.5,1)'; el.style.transform = ''; });
      boing();
      setTimeout(() => els.forEach((el) => { el.classList.remove('fall-away'); el.style.transition = ''; }), 1000);
    }, 2200);
  }

  function runaway() {
    let n = 0;
    const flee = (e) => {
      const r = btn.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      if (Math.hypot(e.clientX - cx, e.clientY - cy) < r.width * 0.75) {
        n++;
        const dx = rand(-260, 260), dy = rand(-60, 60);
        base.style.transform = `translate(${Math.max(-innerWidth / 2 + 150, Math.min(innerWidth / 2 - 150, dx))}px, ${dy}px)`;
        tone(rand(600, 1200), { dur: 0.08, vol: 0.06, space: 0 });
      }
    };
    window.addEventListener('pointermove', flee);
    setTimeout(() => {
      window.removeEventListener('pointermove', flee);
      base.style.transform = '';
      if (n > 2) toast('😅', `The button dodged you ${n} times. It's tired now.`, 'runaway', 3000);
    }, 5000);
  }

  return { disco: discoParty };
}
