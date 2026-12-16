// Guitar chord finder: searches the fretboard for playable shapes of any chord,
// works out fingering (including barres), and draws chord diagrams.
import { CHORDS, noteName, pc, prefersFlats } from './theory.js';
import { strum, pluck } from './synth.js';
import { TUNINGS } from './instruments.js';
import { audio } from '../audio.js';
import { store, toast } from '../utils.js';

export const GUITAR_TUNINGS = ['standard', 'dropD', 'openG', 'dadgad', 'ukulele'];
export const GUITAR_TYPES = ['maj', 'min', 'dom7', 'maj7', 'm7', 'sus2', 'sus4', 'five', 'six', 'm6', 'add9', 'dom9', 'm9', 'maj9', 'dim', 'dim7', 'm7b5', 'aug', 'sus47', 'mMaj7', 'dom11', 'dom13'];

/**
 * Find playable voicings. Returns [{ frets: [-1|0..], fingers: [0..4], barre, base, score }]
 * frets are listed low string → high string, -1 = muted.
 */
export function findVoicings(root, type, tuning = TUNINGS.standard.notes, { max = 8, maxFret = 12 } = {}) {
  const iv = CHORDS[type].iv;
  const tones = [...new Set(iv.map((i) => pc(root + i)))];
  const n = tuning.length;
  // with 4+ note chords on 6 strings (or any 4-string instrument) some tones can go
  const omit = new Set();
  if (tones.length >= 4 || (n <= 4 && tones.length >= 4)) omit.add(pc(root + 7));
  if (tones.length >= 5) iv.filter((i) => i === 14 || i === 2).forEach((i) => omit.add(pc(root + i)));
  if (tones.length >= 6) iv.filter((i) => i === 17 || i === 5).forEach((i) => omit.add(pc(root + i)));
  if (iv.includes(7) && CHORDS[type].iv.some((i) => i === 6 || i === 8)) omit.delete(pc(root + 7));
  const required = tones.filter((t) => !omit.has(t) || t === pc(root));
  const minSounding = n >= 6 ? 4 : 3;
  const SPAN = 4;
  const found = new Map();

  for (let s = 0; s <= maxFret - SPAN + 1; s++) {
    const opts = tuning.map((open) => {
      const o = [-1];
      if (tones.includes(pc(open))) o.push(0);
      for (let f = Math.max(1, s); f < s + SPAN; f++) if (tones.includes(pc(open + f))) o.push(f);
      return o;
    });
    const cur = new Array(n);
    const walk = (i) => {
      if (i === n) { consider(cur.slice()); return; }
      for (const f of opts[i]) { cur[i] = f; walk(i + 1); }
    };
    walk(0);
  }

  function consider(frets) {
    const sounding = frets.map((f, i) => (f >= 0 ? i : -1)).filter((i) => i >= 0);
    if (sounding.length < minSounding) return;
    const first = sounding[0], last = sounding[sounding.length - 1];
    // the lowest note is the root (root position)
    if (pc(tuning[first] + frets[first]) !== pc(root)) return;
    let interiorMutes = 0;
    for (let i = first; i <= last; i++) if (frets[i] < 0) interiorMutes++;
    if (interiorMutes > 1) return;
    if (n - 1 - last > 1) return; // at most one muted string on the treble side
    const have = new Set(sounding.map((i) => pc(tuning[i] + frets[i])));
    if (!required.every((t) => have.has(t))) return;
    const fretted = sounding.filter((i) => frets[i] > 0);
    if (fretted.length) {
      const fs = fretted.map((i) => frets[i]);
      if (Math.max(...fs) - Math.min(...fs) > SPAN - 1) return;
    }
    const fing = fingering(frets);
    if (!fing) return;
    const key = frets.join(',');
    if (found.has(key)) return;
    const fFrets = fretted.map((i) => frets[i]);
    const minF = fretted.length ? Math.min(...fFrets) : 0, maxF = fretted.length ? Math.max(...fFrets) : 0;
    const opens = sounding.filter((i) => frets[i] === 0);
    const openPos = maxF <= 3; // classic "cowboy chord" territory
    // open strings ringing in the middle of a high-fret shape are awkward
    const interiorOpens = opens.filter((i) => fretted.some((j) => j < i) && fretted.some((j) => j > i)).length;
    let score = sounding.length * 2
      + (openPos ? opens.length * 1.2 : -opens.length * 2 - interiorOpens * 1.5)
      - minF * 0.5
      - (maxF - minF) * 0.7
      - fing.count * 0.6
      - (fing.barre ? 1.2 : 0)
      - interiorMutes * 4
      - (n - 1 - last) * 2;
    // a doubled root sounds fuller; a missing 5th in a triad sounds thin
    if (sounding.filter((i) => pc(tuning[i] + frets[i]) === pc(root)).length >= 2) score += 1;
    if (tones.length === 3 && !have.has(tones[2])) score -= 2;
    // full barre shapes (root on the lowest string, every string ringing) are the classic movable chords
    if (fing.barre && sounding.length === n && !opens.length) score += 1.5;
    found.set(key, { frets, ...fing, minF, score });
  }

  // best shapes, but spread around the neck rather than five near-identical ones
  const all = [...found.values()].sort((a, b) => b.score - a.score);
  const picked = [];
  for (const v of all) {
    if (picked.length >= max) break;
    if (picked.some((p) => Math.abs(p.minF - v.minF) <= 1 && sameShapeish(p, v))) continue;
    picked.push(v);
  }
  for (const v of all) { if (picked.length >= max) break; if (!picked.includes(v)) picked.push(v); }
  return picked.map((v) => ({ ...v, base: baseFret(v.frets) }));
}
const sameShapeish = (a, b) => a.frets.filter((f, i) => f === b.frets[i]).length >= a.frets.length - 2;
const baseFret = (frets) => { const f = frets.filter((x) => x > 0); return !f.length || Math.max(...f) <= 4 ? 1 : Math.min(...f); };

/** Assign fingers 1–4 (with a first-finger barre if needed). Returns null if unplayable. */
export function fingering(frets) {
  const fretted = frets.map((f, i) => ({ f, i })).filter((x) => x.f > 0);
  const fingers = frets.map(() => 0);
  if (!fretted.length) return { fingers, count: 0, barre: null };
  const minF = Math.min(...fretted.map((x) => x.f));
  const assign = (list, start) => {
    list.sort((a, b) => a.f - b.f || a.i - b.i);
    let finger = start;
    for (const x of list) { finger = Math.max(finger, Math.min(4, x.f - minF + 1)); fingers[x.i] = finger; finger++; }
    return finger - 1 <= 4;
  };
  if (fretted.length <= 4) {
    if (assign(fretted.slice(), 1)) return { fingers, count: fretted.length, barre: null };
  }
  // barre with the first finger across the lowest fret
  const atMin = fretted.filter((x) => x.f === minF);
  if (atMin.length < 2) return null;
  const from = atMin[0].i, to = atMin[atMin.length - 1].i;
  for (let i = from; i <= to; i++) if (frets[i] < minF) return null; // open/muted string under the barre
  const rest = fretted.filter((x) => x.f > minF);
  fingers.fill(0);
  atMin.forEach((x) => { fingers[x.i] = 1; });
  for (let i = from; i <= to; i++) if (frets[i] === minF) fingers[i] = 1;
  if (rest.length > 3) return null;
  if (!assign(rest, 2)) return null;
  return { fingers, count: 1 + rest.length, barre: { fret: minF, from, to } };
}

/** SVG chord diagram markup. */
export function diagramSVG(v, { tuning = TUNINGS.standard.notes, name = '', lefty = false, flats = false } = {}) {
  const n = tuning.length;
  const W = 32 + (n - 1) * 18 + 22, sx = (i) => 24 + (lefty ? n - 1 - i : i) * 18;
  const top = 40, fh = 24, rows = 5;
  const parts = [];
  if (name) parts.push(`<text x="${W / 2}" y="16" class="gd-name">${name}</text>`);
  // frets & nut
  for (let r = 0; r <= rows; r++) parts.push(`<line x1="${sx(0)}" x2="${sx(n - 1)}" y1="${top + r * fh}" y2="${top + r * fh}" class="${r === 0 && v.base === 1 ? 'gd-nut' : 'gd-fret'}"/>`);
  for (let i = 0; i < n; i++) parts.push(`<line x1="${sx(i)}" x2="${sx(i)}" y1="${top}" y2="${top + rows * fh}" class="gd-string"/>`);
  if (v.base > 1) parts.push(`<text x="${lefty ? sx(0) + 14 : sx(0) - 13}" y="${top + fh * 0.5 + 4}" class="gd-base">${v.base}</text>`);
  if (v.barre) {
    const y = top + (v.barre.fret - v.base + 0.5) * fh;
    const x1 = Math.min(sx(v.barre.from), sx(v.barre.to)), x2 = Math.max(sx(v.barre.from), sx(v.barre.to));
    parts.push(`<rect x="${x1 - 7}" y="${y - 7}" width="${x2 - x1 + 14}" height="14" rx="7" class="gd-barre"/>`);
  }
  v.frets.forEach((f, i) => {
    const x = sx(i);
    if (f < 0) parts.push(`<text x="${x}" y="${top - 8}" class="gd-x">×</text>`);
    else if (f === 0) parts.push(`<circle cx="${x}" cy="${top - 12}" r="4.5" class="gd-open"/>`);
    else {
      const y = top + (f - v.base + 0.5) * fh;
      const inBarre = v.barre && f === v.barre.fret && v.fingers[i] === 1;
      if (!inBarre || i === v.barre.from) parts.push(`<circle cx="${x}" cy="${y}" r="7.5" class="gd-dot${pc(tuning[i] + f) === pc(v.root ?? -1) ? ' root' : ''}"/>`);
      if (v.fingers[i] && (!inBarre || i === v.barre.from)) parts.push(`<text x="${x}" y="${y + 3.5}" class="gd-finger">${v.fingers[i]}</text>`);
    }
    // note names under the diagram
    if (f >= 0) parts.push(`<text x="${x}" y="${top + rows * fh + 16}" class="gd-note">${noteName(tuning[i] + f, flats)}</text>`);
  });
  return `<svg viewBox="0 0 ${W} ${top + rows * fh + 24}" class="gd" role="img" aria-label="${name} chord diagram">${parts.join('')}</svg>`;
}

/** The notes a voicing sounds, low to high. */
export const voicingMidis = (v, tuning) => v.frets.map((f, i) => (f >= 0 ? tuning[i] + f : null)).filter((m) => m !== null);

export function initGuitar() {
  const $ = (id) => document.getElementById(id);
  const rootsEl = $('gt-roots'), typeSel = $('gt-type'), tuningSel = $('gt-tuning'), leftyIn = $('gt-lefty'), grid = $('gt-grid'), title = $('gt-title'), favEl = $('gt-favs');
  const st = Object.assign({ root: 0, type: 'maj', tuning: 'standard', lefty: false }, store.get('guitar', {}));
  const favs = store.get('guitarFavs', []);
  const save = () => { store.set('guitar', st); store.set('guitarFavs', favs); };

  for (let r = 0; r < 12; r++) {
    const b = document.createElement('button'); b.className = 'root-btn'; b.textContent = r === 1 || r === 3 || r === 6 || r === 8 || r === 10 ? `${noteName(r)}/${noteName(r, true)}` : noteName(r);
    b.addEventListener('click', () => { st.root = r; save(); render(true); });
    rootsEl.appendChild(b);
  }
  for (const t of GUITAR_TYPES) { const o = document.createElement('option'); o.value = t; o.textContent = `${CHORDS[t].name}${CHORDS[t].sym ? ` (${CHORDS[t].sym})` : ''}`; typeSel.appendChild(o); }
  for (const t of GUITAR_TUNINGS) { const o = document.createElement('option'); o.value = t; o.textContent = TUNINGS[t].name; tuningSel.appendChild(o); }
  typeSel.value = st.type; tuningSel.value = st.tuning; leftyIn.checked = st.lefty;
  typeSel.addEventListener('change', () => { st.type = typeSel.value; save(); render(true); });
  tuningSel.addEventListener('change', () => { st.tuning = tuningSel.value; save(); render(); renderFavs(); });
  leftyIn.addEventListener('change', () => { st.lefty = leftyIn.checked; save(); render(); renderFavs(); });

  const tun = () => TUNINGS[st.tuning].notes;
  const play = (v, tuning, arp) => {
    audio();
    const ms = voicingMidis(v, tuning);
    if (arp) ms.forEach((m, i) => pluck(m, audio().currentTime + 0.02 + i * 0.16, 0.8));
    else strum(ms, 0);
  };
  const flats = () => prefersFlats(st.root);
  const label = (root, type) => `${noteName(root, prefersFlats(root))}${CHORDS[type].sym}`;

  function card(v, name, tuning, { fav, onStar } = {}) {
    const c = document.createElement('div'); c.className = 'gt-card';
    c.innerHTML = `<button class="gt-diag" title="Click to strum · Shift-click to pick each string">${diagramSVG(v, { tuning, name, lefty: st.lefty, flats: flats() })}</button>
      <div class="gt-meta"><span>${v.base === 1 ? (v.frets.includes(0) ? 'open position' : '1st position') : `${ordinal(v.base)} fret`}${v.barre ? ' · barre' : ''}</span><button class="gt-star${fav ? ' on' : ''}" title="${fav ? 'Remove from' : 'Add to'} my chord sheet">★</button></div>`;
    c.querySelector('.gt-diag').addEventListener('click', (e) => play(v, tuning, e.shiftKey));
    c.querySelector('.gt-star').addEventListener('click', onStar);
    return c;
  }

  function render(sound = false) {
    [...rootsEl.children].forEach((b, i) => b.classList.toggle('active', i === st.root));
    const tuning = tun();
    const vs = findVoicings(st.root, st.type, tuning, { max: 8 }).map((v) => ({ ...v, root: st.root }));
    const name = label(st.root, st.type);
    title.textContent = `${name} · ${CHORDS[st.type].name}`;
    grid.innerHTML = '';
    if (!vs.length) { grid.innerHTML = '<p class="muted">No comfortable shape found for this chord in this tuning. Try another tuning.</p>'; return; }
    vs.forEach((v, i) => {
      const isFav = favs.some((f) => f.frets.join() === v.frets.join() && f.tuning === st.tuning);
      const c = card(v, i === 0 ? name : '', tuning, {
        fav: isFav,
        onStar: () => {
          const k = favs.findIndex((f) => f.frets.join() === v.frets.join() && f.tuning === st.tuning);
          if (k >= 0) favs.splice(k, 1); else { favs.push({ ...v, name, tuning: st.tuning }); toast('★', `${name} added to your chord sheet`, null, 1400); }
          save(); render(); renderFavs();
        },
      });
      if (i === 0) c.classList.add('best');
      grid.appendChild(c);
    });
    if (sound) play(vs[0], tuning);
  }
  function renderFavs() {
    favEl.innerHTML = favs.length ? '' : '<p class="muted small">Star (★) any shape to collect it here: handy for learning a song’s chords.</p>';
    favs.forEach((f, i) => {
      const tuning = TUNINGS[f.tuning]?.notes || TUNINGS.standard.notes;
      favEl.appendChild(card(f, f.name, tuning, { fav: true, onStar: () => { favs.splice(i, 1); save(); render(); renderFavs(); } }));
    });
  }
  $('gt-print').addEventListener('click', () => {
    if (!favs.length) { toast('★', 'Star some chords first!', null, 1600); return; }
    const w = window.open('', '_blank');
    if (!w) return;
    w.document.write(`<title>My chord sheet</title><style>body{font-family:system-ui;margin:24px}h1{font-size:22px}.g{display:grid;grid-template-columns:repeat(auto-fill,140px);gap:16px}svg{width:140px}${GD_CSS_PRINT}</style><h1>My chord sheet</h1><div class="g">${favs.map((f) => diagramSVG(f, { tuning: TUNINGS[f.tuning]?.notes || TUNINGS.standard.notes, name: f.name, lefty: st.lefty })).join('')}</div><script>print()<\/script>`);
    w.document.close();
  });

  render(); renderFavs();
  return { stop() {}, toggle() {} };
}
const ordinal = (n) => `${n}${[, 'st', 'nd', 'rd'][n % 100 >> 3 ^ 1 && n % 10] || 'th'}`;
const GD_CSS_PRINT = '.gd-name{font:700 15px system-ui;text-anchor:middle}.gd-fret,.gd-string{stroke:#333;stroke-width:1}.gd-nut{stroke:#000;stroke-width:4}.gd-dot{fill:#222}.gd-dot.root{fill:#c2185b}.gd-finger{fill:#fff;font:700 9px system-ui;text-anchor:middle}.gd-open{fill:none;stroke:#222;stroke-width:1.5}.gd-x{font:14px system-ui;text-anchor:middle;fill:#222}.gd-base{font:11px system-ui;text-anchor:middle;fill:#444}.gd-barre{fill:#222}.gd-note{font:9px system-ui;text-anchor:middle;fill:#666}';
