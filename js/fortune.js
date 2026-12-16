// Exhibit IV: Madame Zoltra, the extremely accurate fortune machine.
import { pick, randInt, rand, store } from './utils.js';
import { tone, mtof, noise, now, sparkle } from './audio.js';
import { sparks, floatText } from './fx.js';
import { unlock, bump, count } from './achievements.js';

const FORTUNES = [
  'A small, unexpected joy is already on its way to you. It may be shaped like a snack.',
  'You will soon find something you forgot you lost. Probably in a coat pocket.',
  'Someone is thinking about you right now and smiling.',
  'Today, a door will hold itself open for you. Metaphorically. Possibly literally.',
  'Your next good idea will arrive in the shower. Keep a crayon nearby.',
  'The stars have reviewed your vibe and rated it ★★★★★.',
  'You are exactly the right amount of weird.',
  'A cat will judge you this week. You will pass.',
  'Great things are coming. They\'re just stuck in traffic.',
  'You will say something clever at precisely the right moment. Savour it.',
  'The answer is yes. The question is up to you.',
  'Drink some water. Madame Zoltra insists.',
  'Your future contains at least one excellent sandwich.',
  'An old song will find you again and it will hit different.',
  'You will laugh so hard you make no sound. It will be worth it.',
  'Somewhere, a dog is very excited to meet you.',
  'You are the main character, but in a cozy indie film, not an action movie.',
  'Something you planted long ago is about to bloom.',
  'Beware of Tuesdays. Actually, Tuesdays are fine. Beware of nothing.',
  'You will take a nap and wake up knowing what to do.',
  'The universe owes you one. It\'s working on it.',
  'A stranger\'s kindness will restore your faith in strangers.',
  'You will finally find the end of the tape roll on the first try.',
  'Today\'s lucky colour is whatever you\'re wearing.',
  'You have survived 100% of your worst days. Impressive track record.',
  'A brilliant opportunity disguised as a chore approaches.',
  'Someone you admire secretly admires you back.',
  'You will make someone\'s day without even knowing it.',
  'The best part of your week hasn\'t happened yet.',
  'Your houseplants are proud of you. Even the dead one.',
  'You will soon be surprised. (Hey, look at that. It worked.)',
  'Every green light on your next drive. Probably. Madame Zoltra is not a traffic engineer.',
  'Something that felt like an ending was secretly a plot twist.',
  'You will be brave about one small thing. It will count.',
  'Fortune favours the bold, but it also really likes the kind.',
  'A perfectly ripe avocado is in your future. Act fast.',
  'You will remember a dream you had, and it will make you smile.',
  'Madame Zoltra sees… a phone notification… it is good news!',
  'Your hair will look great on a day when it matters.',
  'Rest is productive. Madame Zoltra has spoken.',
  'You are allowed to be a work in progress and a masterpiece at the same time.',
  'A happy accident will become your favourite story to tell.',
  'Madame Zoltra is tired. Madame Zoltra predicts you\'ll press the button again anyway.',
  'The thing you\'re worried about will turn out to be fine. Mostly fine. Fine enough.',
  'Look up tonight. One of those stars is showing off for you.',
  'Your laugh is contagious. Spread it irresponsibly.',
  'Error 418: Madame Zoltra is a teapot. Please try again.',
  'Soon you will learn a fact so delightful you\'ll tell three people.',
];
const EMOJI = ['🍀', '🌙', '🦋', '🍓', '🐢', '🌈', '🔑', '🎈', '🪐', '🧁', '🐙', '🌻', '🦊', '💎', '🫖'];

export function initFortune() {
  const btn = document.getElementById('fortune-btn');
  const machine = document.getElementById('machine');
  const ticket = document.getElementById('ticket');
  const text = document.getElementById('ticket-text');
  const foot = document.getElementById('ticket-foot');
  const countEl = document.getElementById('fortune-count');
  const eyes = machine.querySelectorAll('.machine-eyes i');
  let busy = false;
  let seen = store.get('fortunes-seen', []);

  const updateCount = () => {
    const n = count('fortunes');
    countEl.textContent = n ? `fortunes received: ${n} · unique wisdoms seen: ${new Set(seen).size}/${FORTUNES.length}` : '';
  };
  updateCount();

  // Her eyes follow you.
  document.addEventListener('pointermove', (e) => {
    const r = machine.getBoundingClientRect();
    if (r.bottom < 0 || r.top > innerHeight) return;
    eyes.forEach((eye) => {
      const er = eye.getBoundingClientRect();
      const dx = e.clientX - (er.left + er.width / 2), dy = e.clientY - (er.top + er.height / 2);
      const d = Math.hypot(dx, dy) || 1, k = Math.min(1, d / 200) * 6;
      eye.style.setProperty('--ex', `${(dx / d) * k}px`);
      eye.style.setProperty('--ey', `${(dy / d) * k}px`);
    });
  });

  btn.addEventListener('click', () => {
    if (busy) return;
    busy = true;
    btn.classList.add('down');
    machine.classList.add('thinking');
    text.textContent = '…';
    foot.textContent = 'Madame Zoltra is consulting the cosmos';
    // mystical warble + gears
    for (let i = 0; i < 10; i++) {
      tone(mtof(60 + (i % 5) * 3 + (i > 4 ? 12 : 0)), { type: 'sine', dur: 0.25, vol: 0.05, when: now() + i * 0.11, space: 0.8 });
      noise({ dur: 0.04, vol: 0.08, freq: 2000, q: 6, when: now() + i * 0.11 });
    }
    setTimeout(() => btn.classList.remove('down'), 160);
    setTimeout(() => {
      machine.classList.remove('thinking');
      machine.classList.remove('shake'); void machine.offsetWidth; machine.classList.add('shake');
      // printer
      for (let i = 0; i < 14; i++) noise({ dur: 0.03, vol: 0.06, freq: 3000, q: 8, when: now() + i * 0.035 });
      // prefer unseen fortunes
      const unseen = FORTUNES.filter((f) => !seen.includes(f));
      const f = pick(unseen.length ? unseen : FORTUNES);
      seen.push(f); store.set('fortunes-seen', [...new Set(seen)]);
      ticket.classList.remove('print'); void ticket.offsetWidth; ticket.classList.add('print');
      typeOut(f, () => { busy = false; });
      const nums = Array.from({ length: 5 }, () => randInt(1, 99)).sort((a, b) => a - b).join(' · ');
      foot.textContent = `lucky numbers: ${nums}   ·   lucky thing: ${pick(EMOJI)}   ·   certainty: ${randInt(62, 100)}%`;
      const r = machine.querySelector('.orb').getBoundingClientRect();
      sparks(r.left + r.width / 2, r.top + r.height / 2, 30, { colors: ['#b18cff', '#ff7eb6', '#7ef2d4', '#fff'], speed: 260 });
      sparkle();
      const n = bump('fortunes');
      updateCount();
      if (n >= 5) unlock('fortune');
      if (f.startsWith('You will soon be surprised')) floatText(r.left + r.width / 2, r.top, '😲', { count: 6 });
    }, 1300);
  });

  function typeOut(s, done) {
    text.textContent = '';
    let i = 0;
    const step = () => {
      text.textContent = s.slice(0, ++i);
      if (i % 3 === 0) tone(rand(1200, 1600), { dur: 0.02, vol: 0.015, space: 0 });
      if (i < s.length) setTimeout(step, 18); else done();
    };
    step();
  }
}
