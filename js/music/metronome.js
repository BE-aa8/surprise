// Metronome: tap tempo, subdivisions, per-beat accents, speed trainer.
import { Clock, register } from './clock.js';
import { click } from './synth.js';
import { store, toast } from '../utils.js';

const TEMPO_NAMES = [
  [40, 'Grave'], [55, 'Largo'], [66, 'Adagio'], [76, 'Andante'], [92, 'Andante moderato'],
  [108, 'Moderato'], [120, 'Allegretto'], [156, 'Allegro'], [176, 'Vivace'], [200, 'Presto'], [999, 'Prestissimo'],
];

export function initMetronome() {
  const $ = (id) => document.getElementById(id);
  const bpmIn = $('met-bpm'), slider = $('met-slider'), playBtn = $('met-play');
  const beatsSel = $('met-beats'), subSel = $('met-sub'), soundSel = $('met-sound'), volIn = $('met-vol');
  const dots = $('met-dots'), arm = $('met-arm'), nameEl = $('met-name'), barEl = $('met-bar');
  const trOn = $('met-tr-on'), trInc = $('met-tr-inc'), trBars = $('met-tr-bars'), trTarget = $('met-tr-target');

  const saved = store.get('met', {});
  let bpm = saved.bpm || 100;
  let accents = saved.accents || null;
  beatsSel.value = saved.beats || 4;
  subSel.value = saved.sub || 1;
  soundSel.value = saved.sound || 'click';
  let bars = 0, side = 1;

  const beats = () => Number(beatsSel.value);
  const sub = () => Number(subSel.value);
  const save = () => store.set('met', { bpm, beats: beats(), sub: sub(), sound: soundSel.value, accents });

  function setBpm(v, quiet = false) {
    bpm = Math.max(20, Math.min(300, Math.round(v)));
    bpmIn.value = bpm; slider.value = bpm;
    nameEl.textContent = TEMPO_NAMES.find(([max]) => bpm < max)[1];
    if (!quiet) save();
  }

  function buildDots() {
    const n = beats();
    if (!accents || accents.length !== n) accents = Array.from({ length: n }, (_, i) => (i === 0 ? 2 : 1));
    dots.innerHTML = '';
    accents.forEach((a, i) => {
      const d = document.createElement('button');
      d.className = `beat-dot a${a}`;
      d.title = 'Click to change: accent → normal → silent';
      d.setAttribute('aria-label', `Beat ${i + 1}: ${['silent', 'normal', 'accent'][a]}`);
      d.textContent = i + 1;
      d.addEventListener('click', () => {
        accents[i] = (accents[i] + 2) % 3; // 2 → 1 → 0 → 2
        d.className = `beat-dot a${accents[i]}`;
        d.setAttribute('aria-label', `Beat ${i + 1}: ${['silent', 'normal', 'accent'][accents[i]]}`);
        save();
      });
      dots.appendChild(d);
    });
  }

  const clock = register(new Clock({
    interval: () => 60 / bpm / sub(),
    onSchedule(step, time) {
      const s = sub(), n = beats();
      const isBeat = step % s === 0;
      const beat = Math.floor(step / s) % n;
      // speed trainer: bump the tempo at bar lines
      if (isBeat && beat === 0 && step > 0 && trOn.checked) {
        const barNo = Math.floor(step / (s * n));
        if (barNo % Math.max(1, Number(trBars.value)) === 0) {
          const target = Number(trTarget.value) || 300;
          const inc = Number(trInc.value) || 0;
          if ((inc > 0 && bpm < target) || (inc < 0 && bpm > target)) {
            setBpm(inc > 0 ? Math.min(target, bpm + inc) : Math.max(target, bpm + inc), true);
          }
        }
      }
      const vol = Number(volIn.value);
      if (isBeat) { const a = accents[beat]; if (a > 0) click(time, a, soundSel.value, vol); }
      else click(time, 0, soundSel.value, vol);
    },
    onVisual(step) {
      const s = sub(), n = beats();
      if (step % s !== 0) return;
      const beat = Math.floor(step / s) % n;
      [...dots.children].forEach((d, i) => d.classList.toggle('on', i === beat));
      if (beat === 0) { bars = Math.floor(step / (s * n)) + 1; barEl.textContent = `bar ${bars}`; }
      side = -side;
      arm.style.transitionDuration = `${60 / bpm}s`;
      arm.style.transform = `rotate(${side * 28}deg)`;
    },
  }));
  clock.halt = () => stop();

  function start() { clock.start(); playBtn.textContent = '■ Stop'; playBtn.classList.add('playing'); bars = 0; }
  function stop() {
    clock.stop(); playBtn.textContent = '▶ Start'; playBtn.classList.remove('playing');
    [...dots.children].forEach((d) => d.classList.remove('on'));
    arm.style.transitionDuration = '0.4s'; arm.style.transform = 'rotate(0deg)';
  }
  playBtn.addEventListener('click', () => (clock.running ? stop() : start()));

  slider.addEventListener('input', () => setBpm(Number(slider.value)));
  bpmIn.addEventListener('change', () => setBpm(Number(bpmIn.value) || bpm));
  $('met-minus').addEventListener('click', () => setBpm(bpm - 1));
  $('met-plus').addEventListener('click', () => setBpm(bpm + 1));
  $('met-minus5').addEventListener('click', () => setBpm(bpm - 5));
  $('met-plus5').addEventListener('click', () => setBpm(bpm + 5));
  $('met-half').addEventListener('click', () => setBpm(bpm / 2));
  $('met-double').addEventListener('click', () => setBpm(bpm * 2));
  beatsSel.addEventListener('change', () => { accents = null; buildDots(); save(); });
  subSel.addEventListener('change', save);
  soundSel.addEventListener('change', () => { save(); click(0, 2, soundSel.value, Number(volIn.value)); });

  // Tap tempo: average of the last few taps; resets after a 2 s pause.
  let taps = [];
  $('met-tap').addEventListener('click', () => {
    const t = performance.now();
    if (taps.length && t - taps[taps.length - 1] > 2000) taps = [];
    taps.push(t); taps = taps.slice(-6);
    click(0, 1, soundSel.value, Number(volIn.value));
    if (taps.length >= 2) {
      const gaps = taps.slice(1).map((x, i) => x - taps[i]);
      setBpm(60000 / (gaps.reduce((a, b) => a + b, 0) / gaps.length));
    }
  });

  trOn.addEventListener('change', () => {
    if (trOn.checked) toast('📈', `Speed trainer: +${trInc.value} BPM every ${trBars.value} bars until ${trTarget.value}`, 'metronome', 3200);
  });

  setBpm(bpm, true);
  buildDots();

  return {
    stop,
    toggle: () => (clock.running ? stop() : start()),
    keys(e) {
      if (e.key === 'ArrowUp') { setBpm(bpm + (e.shiftKey ? 5 : 1)); return true; }
      if (e.key === 'ArrowDown') { setBpm(bpm - (e.shiftKey ? 5 : 1)); return true; }
      if (e.key.toLowerCase() === 't') { $('met-tap').click(); return true; }
      return false;
    },
  };
}
