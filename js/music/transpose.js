// Chord-chart transposer: paste lyrics with chords (chords-over-lyrics or [ChordPro]),
// shift the key, get capo suggestions and guitar shapes for every chord used.
import { pc, prefersFlats } from './theory.js';
import { strum } from './synth.js';
import { findVoicings, diagramSVG, voicingMidis } from './guitar.js';
import { TUNINGS } from './instruments.js';
import { audio } from '../audio.js';
import { store, toast } from '../utils.js';

const LETTER = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const SHARP_A = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT_A = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const CHORD_RE = /^([A-G])([#b♯♭]?)([^/\s]*)(?:\/([A-G])([#b♯♭]?))?$/;
const SUFFIX_RE = /^(?:maj|min|mi|m|M|dim|aug|sus|add|no|omit|alt|[0-9]|[#b♯♭+°øΔ\-(),^])*$/;
const FILLER = /^(\||\|\||%|-|\/|x\d+|\(?x\d+\)?|N\.?C\.?|\(|\)|:\||\|:|\d+x)$/i;
const EASY = new Set(['C', 'D', 'E', 'G', 'A', 'Am', 'Dm', 'Em', 'E7', 'A7', 'D7', 'G7', 'C7', 'B7', 'Am7', 'Em7', 'Dm7', 'Cmaj7', 'Fmaj7', 'Dsus4', 'Asus4', 'Dsus2', 'Asus2', 'Esus4', 'Gmaj7', 'Amaj7', 'Dmaj7', 'Cadd9', 'G6', 'A6', 'D6', 'E5', 'A5', 'D5']);

const SAMPLE = `Title: Paper Boats (an example: paste your own song here)

[Verse 1]
G              D
Folded up a letter
Em             C
Set it on the stream
G               D          Em    C
Watched it sail the gutter like a dream

[Chorus]
C        G         D/F#      Em
Paper boats, paper boats
C            G          Am7   D
Carry all my wishes down to the sea

Inline ChordPro works too: [G]paper [D]boats on [Em]the [C]sea`;

/** Parse a chord token. Returns null if it isn't a chord. */
export function parseChord(tok) {
  const m = CHORD_RE.exec(tok);
  if (!m) return null;
  const [, L, acc, suffix, bL, bAcc] = m;
  if (suffix.length > 10 || !SUFFIX_RE.test(suffix)) return null;
  const accV = (a) => (a === '#' || a === '♯' ? 1 : a === 'b' || a === '♭' ? -1 : 0);
  return { root: pc(LETTER[L] + accV(acc)), suffix, bass: bL ? pc(LETTER[bL] + accV(bAcc)) : null };
}
const isMinor = (s) => /^(m|mi|min)(?!aj)/.test(s);
function simplify(s) {
  if (/^(m|mi|min)(?!aj)/.test(s)) return s.includes('7♭5') || s.includes('7b5') ? 'm7b5' : /^m(in)?7$/.test(s) ? 'm7' : 'm';
  if (/dim/.test(s) || s === '°') return 'dim';
  if (/aug|\+/.test(s)) return 'aug';
  if (/^(7|9|11|13)/.test(s)) return '7';
  return '';
}
/** Map a suffix to our chord-type ids (for diagrams). */
function typeOf(s) {
  const t = { '': 'maj', m: 'min', mi: 'min', min: 'min', 7: 'dom7', maj7: 'maj7', M7: 'maj7', 'Δ': 'maj7', 'Δ7': 'maj7', m7: 'm7', min7: 'm7', sus2: 'sus2', sus4: 'sus4', sus: 'sus4', dim: 'dim', '°': 'dim', dim7: 'dim7', '°7': 'dim7', aug: 'aug', '+': 'aug', 6: 'six', m6: 'm6', add9: 'add9', 9: 'dom9', m9: 'm9', maj9: 'maj9', 5: 'five', m7b5: 'm7b5', 'm7♭5': 'm7b5', 'ø': 'm7b5', 'ø7': 'm7b5', '7sus4': 'sus47', '7sus': 'sus47', 11: 'dom11', 13: 'dom13', mmaj7: 'mMaj7', mMaj7: 'mMaj7', 'm(maj7)': 'mMaj7' }[s];
  return t || { m: 'min', '7': 'dom7', '': 'maj', dim: 'dim', aug: 'aug', m7b5: 'm7b5' }[simplify(s)] || 'maj';
}

export function initTranspose() {
  const $ = (id) => document.getElementById(id);
  const input = $('tp-in'), output = $('tp-out'), semisEl = $('tp-semis'), keyInfo = $('tp-key'), targetSel = $('tp-target');
  const spellSel = $('tp-spell'), simpIn = $('tp-simple'), symIn = $('tp-symbols'), capoEl = $('tp-capo'), chordsEl = $('tp-chords');
  const saved = store.get('transpose', {});
  const st = { text: saved.text ?? SAMPLE, semis: saved.semis ?? 0, spell: saved.spell || 'auto', simple: !!saved.simple, symbols: !!saved.symbols, capo: saved.capo ?? 0 };
  const save = () => store.set('transpose', st);
  input.value = st.text; spellSel.value = st.spell; simpIn.checked = st.simple; symIn.checked = st.symbols;

  let detected = { root: 0, minor: false };
  let flatsOut = false;

  const name = (p, flats) => {
    const n = (flats ? FLAT_A : SHARP_A)[pc(p)];
    return st.symbols ? n.replace('#', '♯').replace('b', '♭') : n;
  };
  const render = (c, semis, flats) => {
    const suffix = st.simple ? simplify(c.suffix) : c.suffix;
    return name(c.root + semis, flats) + suffix + (c.bass !== null ? `/${name(c.bass + semis, flats)}` : '');
  };

  // ---------- key detection ----------
  function detectKey(chords) {
    if (!chords.length) return { root: 0, minor: false, conf: 0 };
    let best = null;
    for (let k = 0; k < 12; k++) {
      const fit = { [k]: 'M', [pc(k + 2)]: 'm', [pc(k + 4)]: 'm', [pc(k + 5)]: 'M', [pc(k + 7)]: 'M', [pc(k + 9)]: 'm', [pc(k + 11)]: 'd' };
      let s = 0;
      for (const c of chords) {
        const q = /dim|°|m7b5|ø/.test(c.suffix) ? 'd' : isMinor(c.suffix) ? 'm' : 'M';
        if (fit[c.root] === q) s += 1; else if (fit[c.root]) s += 0.3;
      }
      const first = chords[0], last = chords[chords.length - 1];
      if (first.root === k && !isMinor(first.suffix)) s += 2;
      if (last.root === k && !isMinor(last.suffix)) s += 1.5;
      const relMin = pc(k + 9);
      const minorish = (first.root === relMin && isMinor(first.suffix)) || (last.root === relMin && isMinor(last.suffix));
      if (minorish) s += 1.5;
      if (!best || s > best.s) best = { k, s, minorish };
    }
    return best.minorish ? { root: pc(best.k + 9), minor: true } : { root: best.k, minor: false };
  }

  // ---------- transpose ----------
  function process() {
    const lines = st.text.split('\n');
    const found = [];
    // first pass: collect chords to detect the key
    const kinds = lines.map((line) => {
      const toks = line.trim().split(/\s+/).filter(Boolean);
      const chordToks = toks.filter((t) => !FILLER.test(t));
      const isChordLine = chordToks.length > 0 && chordToks.every((t) => parseChord(t.replace(/[(),]$/g, '')));
      if (isChordLine) chordToks.forEach((t) => found.push(parseChord(t.replace(/[(),]$/g, ''))));
      else for (const m of line.matchAll(/\[([^\]\s]+)\]/g)) { const c = parseChord(m[1]); if (c) found.push(c); }
      return isChordLine;
    });
    detected = detectKey(found);
    const tRoot = pc(detected.root + st.semis);
    flatsOut = st.spell === 'flats' || (st.spell === 'auto' && prefersFlats(tRoot, detected.minor));
    // second pass: rebuild, keeping chords above the same lyric columns
    const used = new Map();
    const html = lines.map((line, li) => {
      if (kinds[li]) {
        let out = '', col = 0;
        const parts = [];
        for (const m of line.matchAll(/\S+/g)) {
          const raw = m[0], trail = (raw.match(/[(),]+$/) || [''])[0], core = raw.slice(0, raw.length - trail.length);
          const c = parseChord(core);
          const text = c ? render(c, st.semis, flatsOut) + trail : raw;
          const start = Math.max(m.index, col);
          out += ' '.repeat(start - col) + text;
          col = start + text.length;
          if (c) { const key = render({ ...c, bass: null }, st.semis, flatsOut); used.set(key, { root: pc(c.root + st.semis), suffix: st.simple ? simplify(c.suffix) : c.suffix }); parts.push({ start, len: text.length - trail.length, chord: render(c, st.semis, flatsOut) }); }
        }
        // wrap chords in clickable spans
        let h = '', p = 0;
        for (const pt of parts) { h += esc(out.slice(p, pt.start)) + `<b class="tp-c" data-c="${esc(pt.chord)}">${esc(out.slice(pt.start, pt.start + pt.len))}</b>`; p = pt.start + pt.len; }
        return h + esc(out.slice(p));
      }
      // inline [ChordPro] chords
      let h = '', p = 0;
      for (const m of line.matchAll(/\[([^\]\s]+)\]/g)) {
        const c = parseChord(m[1]);
        h += esc(line.slice(p, m.index));
        if (c) {
          const text = render(c, st.semis, flatsOut);
          used.set(render({ ...c, bass: null }, st.semis, flatsOut), { root: pc(c.root + st.semis), suffix: st.simple ? simplify(c.suffix) : c.suffix });
          h += `[<b class="tp-c" data-c="${esc(text)}">${esc(text)}</b>]`;
        } else h += esc(m[0]);
        p = m.index + m[0].length;
      }
      return h + esc(line.slice(p));
    }).join('\n');
    output.innerHTML = html;
    const origName = `${name(detected.root, prefersFlats(detected.root, detected.minor))} ${detected.minor ? 'minor' : 'major'}`;
    const newName = `${name(tRoot, flatsOut)} ${detected.minor ? 'minor' : 'major'}`;
    keyInfo.innerHTML = found.length ? `Detected key <b>${origName}</b>${st.semis ? ` → now in <b>${newName}</b>` : ''} · ${found.length} chords` : 'No chords found yet. Put chords on their own line above the lyrics, or inline like [G].';
    semisEl.textContent = st.semis > 0 ? `+${st.semis}` : String(st.semis);
    // target-key select mirrors the current result
    targetSel.innerHTML = '';
    for (let k = 0; k < 12; k++) { const o = document.createElement('option'); o.value = k; o.textContent = `${name(pc(detected.root + k), prefersFlats(pc(detected.root + k), detected.minor))}${detected.minor ? 'm' : ''}${k === 0 ? ' (original)' : ''}`; targetSel.appendChild(o); }
    targetSel.value = String(pc(st.semis));
    renderCapo(tRoot, [...used.values()]);
    renderChords(used);
  }
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  // ---------- capo ----------
  function renderCapo(tRoot, chords) {
    capoEl.innerHTML = '';
    for (let capo = 0; capo <= 7; capo++) {
      const shapes = chords.map((c) => `${SHARP_A[pc(c.root - capo)]}${simplifyForEasy(c.suffix)}`);
      const easy = shapes.filter((s) => EASY.has(s)).length;
      const keyShape = `${SHARP_A[pc(tRoot - capo)]}${detected.minor ? 'm' : ''}`;
      const b = document.createElement('button');
      b.className = 'tp-capo' + (capo === st.capo ? ' active' : '') + (chords.length && easy === chords.length ? ' best' : '');
      b.innerHTML = `<b>${capo ? `Capo ${capo}` : 'No capo'}</b><span>play ${keyShape} shapes</span><small>${chords.length ? `${easy}/${chords.length} easy chords` : ''}</small>`;
      b.addEventListener('click', () => { st.capo = capo; save(); process(); });
      capoEl.appendChild(b);
    }
  }
  const simplifyForEasy = (s) => (EASY.has(`C${s}`) ? s : simplify(s));

  // ---------- chord shapes ----------
  function renderChords(used) {
    chordsEl.innerHTML = '';
    const tuning = TUNINGS.standard.notes;
    for (const [label, c] of used) {
      const shapeRoot = pc(c.root - st.capo);
      const type = typeOf(c.suffix);
      const v = findVoicings(shapeRoot, type, tuning, { max: 1 })[0];
      const d = document.createElement('button'); d.className = 'tp-shape';
      const shapeName = `${name(shapeRoot, flatsOut)}${st.simple ? simplify(c.suffix) : c.suffix}`;
      d.innerHTML = (v ? diagramSVG({ ...v, root: shapeRoot }, { tuning, name: label, flats: flatsOut }) : `<div class="tp-noshape"><b>${esc(label)}</b><span>no shape</span></div>`) + (st.capo ? `<small>shape: ${esc(shapeName)}</small>` : '');
      d.title = 'Click to hear it';
      if (v) d.addEventListener('click', () => { audio(); strum(voicingMidis(v, tuning).map((m) => m + st.capo)); });
      chordsEl.appendChild(d);
    }
    if (!used.size) chordsEl.innerHTML = '<p class="muted small">Chords from your chart will show up here with guitar shapes.</p>';
  }

  // click a chord in the output to hear it
  output.addEventListener('click', (e) => {
    const b = e.target.closest('.tp-c'); if (!b) return;
    const c = parseChord(b.dataset.c.replace('♯', '#').replace('♭', 'b')); if (!c) return;
    const v = findVoicings(c.root, typeOf(c.suffix), TUNINGS.standard.notes, { max: 1 })[0];
    if (v) { audio(); strum(voicingMidis(v, TUNINGS.standard.notes)); }
  });

  let deb = 0;
  input.addEventListener('input', () => { clearTimeout(deb); deb = setTimeout(() => { st.text = input.value; save(); process(); }, 150); });
  $('tp-down').addEventListener('click', () => { st.semis = st.semis <= -11 ? 0 : st.semis - 1; save(); process(); });
  $('tp-up').addEventListener('click', () => { st.semis = st.semis >= 11 ? 0 : st.semis + 1; save(); process(); });
  $('tp-reset').addEventListener('click', () => { st.semis = 0; st.capo = 0; save(); process(); });
  targetSel.addEventListener('change', () => { let s = Number(targetSel.value); if (s > 6) s -= 12; st.semis = s; save(); process(); });
  spellSel.addEventListener('change', () => { st.spell = spellSel.value; save(); process(); });
  simpIn.addEventListener('change', () => { st.simple = simpIn.checked; save(); process(); });
  symIn.addEventListener('change', () => { st.symbols = symIn.checked; save(); process(); });
  $('tp-copy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(output.textContent); toast('📋', 'Transposed chart copied', null, 1500); } catch { toast('📋', 'Couldn’t copy, so select the text and copy it yourself.', null, 2500); }
  });
  $('tp-sample').addEventListener('click', () => { input.value = st.text = SAMPLE; st.semis = 0; st.capo = 0; save(); process(); });
  $('tp-clear').addEventListener('click', () => { input.value = st.text = ''; save(); process(); input.focus(); });

  process();
  return { stop() {}, toggle() {} };
}
