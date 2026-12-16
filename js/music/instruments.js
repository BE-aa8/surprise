// Reusable on-screen piano keyboard and guitar fretboard.
import { pc, noteName } from './theory.js';
import { piano as playPiano } from './synth.js';

const BLACK = new Set([1, 3, 6, 8, 10]);

/**
 * Piano keyboard in `el`, spanning MIDI [lo, hi].
 * onPress(midi) fires when a key is clicked/played; returns an API to highlight keys.
 */
export function createPiano(el, { lo = 48, hi = 83, onPress, sound = true, keyboard = false } = {}) {
  el.classList.add('piano');
  el.innerHTML = '';
  const keys = new Map();
  const whites = [];
  for (let m = lo; m <= hi; m++) if (!BLACK.has(pc(m))) whites.push(m);
  const ww = 100 / whites.length;
  let wi = 0;
  for (let m = lo; m <= hi; m++) {
    const k = document.createElement('button');
    const black = BLACK.has(pc(m));
    k.className = `key ${black ? 'black' : 'white'}`;
    k.dataset.midi = m;
    k.setAttribute('aria-label', `${noteName(m)}${Math.floor(m / 12) - 1}`);
    if (black) { k.style.left = `${wi * ww - ww * 0.3}%`; k.style.width = `${ww * 0.6}%`; }
    else { k.style.left = `${wi * ww}%`; k.style.width = `${ww}%`; wi++; }
    const lab = document.createElement('span'); lab.className = 'klabel'; k.appendChild(lab);
    if (!black && pc(m) === 0) { const c = document.createElement('i'); c.className = 'cmark'; c.textContent = `C${Math.floor(m / 12) - 1}`; k.appendChild(c); }
    k.addEventListener('pointerdown', (e) => { e.preventDefault(); press(m); });
    keys.set(m, k);
    el.appendChild(k);
  }
  function press(m) {
    if (sound) playPiano(m, 0, 1.2, 0.8);
    flash(m);
    onPress && onPress(m);
  }
  function flash(m, ms = 220) {
    const k = keys.get(m); if (!k) return;
    k.classList.add('down'); clearTimeout(k._t); k._t = setTimeout(() => k.classList.remove('down'), ms);
  }

  // Computer keyboard: A W S E D F T G Y H U J K O L P ; → one and a bit octaves from C4.
  if (keyboard) {
    const MAP = 'awsedftgyhujkolp;';
    let octaveShift = 0;
    const held = new Set();
    window.addEventListener('keydown', (e) => {
      if (!el.offsetParent || e.repeat || e.metaKey || e.ctrlKey || e.target.closest('input, select, textarea')) return;
      if (e.key === 'z') { octaveShift = Math.max(-2, octaveShift - 1); return; }
      if (e.key === 'x') { octaveShift = Math.min(2, octaveShift + 1); return; }
      const i = MAP.indexOf(e.key.toLowerCase()); if (i < 0) return;
      const m = 60 + i + octaveShift * 12;
      if (held.has(m)) return; held.add(m);
      press(m);
    });
    window.addEventListener('keyup', (e) => {
      const i = MAP.indexOf(e.key.toLowerCase()); if (i >= 0) held.delete(60 + i + octaveShift * 12);
    });
  }

  return {
    keys,
    flash,
    /** marks: Map(midi → { label, cls }) */
    mark(marks) {
      for (const [m, k] of keys) {
        const mk = marks.get(m);
        k.classList.remove('hl', 'root', 'sel', 'ghost');
        k.querySelector('.klabel').textContent = '';
        if (mk) {
          k.classList.add(...(mk.cls || 'hl').split(' '));
          k.querySelector('.klabel').textContent = mk.label || '';
        }
      }
    },
  };
}

export const TUNINGS = {
  standard: { name: 'Standard (EADGBE)', notes: [40, 45, 50, 55, 59, 64] },
  dropD: { name: 'Drop D', notes: [38, 45, 50, 55, 59, 64] },
  openG: { name: 'Open G', notes: [38, 43, 50, 55, 59, 62] },
  dadgad: { name: 'DADGAD', notes: [38, 45, 50, 55, 57, 62] },
  bass: { name: 'Bass (EADG)', notes: [28, 33, 38, 43] },
  ukulele: { name: 'Ukulele (GCEA)', notes: [67, 60, 64, 69] },
};

/** Guitar-style fretboard. marks(pcMap) highlights every position of given pitch classes. */
export function createFretboard(el, { frets = 15, tuning = 'standard', onPress } = {}) {
  el.classList.add('fretboard');
  let cells = [];
  let tun = TUNINGS[tuning].notes;
  let lastMarks = new Map();

  function render() {
    el.innerHTML = '';
    cells = [];
    el.style.setProperty('--strings', tun.length);
    el.style.setProperty('--frets', frets + 1);
    // highest string at the top, like tab
    const strings = [...tun].reverse();
    // fret numbers
    const nums = document.createElement('div'); nums.className = 'fret-nums';
    for (let f = 0; f <= frets; f++) { const s = document.createElement('span'); s.textContent = [3, 5, 7, 9, 12, 15, 17, 19, 21].includes(f) ? f : ''; nums.appendChild(s); }
    strings.forEach((open, si) => {
      const row = document.createElement('div'); row.className = 'gstring';
      for (let f = 0; f <= frets; f++) {
        const c = document.createElement('button');
        c.className = 'fret' + (f === 0 ? ' open' : '');
        const m = open + f;
        c.dataset.midi = m;
        c.setAttribute('aria-label', `${noteName(m)} (string ${si + 1}, fret ${f})`);
        if (si === Math.floor(strings.length / 2) && [3, 5, 7, 9, 15, 17].includes(f)) c.classList.add('inlay');
        if ([1, strings.length - 2].includes(si) && f === 12) c.classList.add('inlay');
        const dot = document.createElement('span'); dot.className = 'fdot'; c.appendChild(dot);
        c.addEventListener('pointerdown', (e) => { e.preventDefault(); playPiano(m, 0, 1.4, 0.8); c.classList.add('down'); setTimeout(() => c.classList.remove('down'), 200); onPress && onPress(m); });
        row.appendChild(c);
        cells.push(c);
      }
      el.appendChild(row);
    });
    el.appendChild(nums);
    apply(lastMarks);
  }
  function apply(marks) {
    lastMarks = marks;
    for (const c of cells) {
      const mk = marks.get(pc(Number(c.dataset.midi)));
      c.classList.toggle('on', !!mk);
      c.classList.toggle('root', !!mk && mk.root);
      c.querySelector('.fdot').textContent = mk ? mk.label : '';
    }
  }
  render();
  return {
    setTuning(t) { tun = TUNINGS[t].notes; render(); },
    /** marks: Map(pitchClass → { label, root }) */
    mark: apply,
  };
}
