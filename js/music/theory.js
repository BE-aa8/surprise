// Music theory helpers: notes, scales, chords, keys.

export const SHARPS = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
export const FLATS = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];
// Roots that are usually spelled with flats.
const FLAT_KEYS = new Set([5, 10, 3, 8, 1, 6]); // F, Bb, Eb, Ab, Db, Gb

export const pc = (m) => ((m % 12) + 12) % 12;
export const noteName = (p, flats = false) => (flats ? FLATS : SHARPS)[pc(p)];
export const prefersFlats = (root, minor = false) => FLAT_KEYS.has(pc(minor ? root + 3 : root));
export const mtof = (m, a4 = 440) => a4 * Math.pow(2, (m - 69) / 12);
export const ftom = (f, a4 = 440) => 69 + 12 * Math.log2(f / a4);
export const midiName = (m, flats = false) => `${noteName(m, flats)}${Math.floor(m / 12) - 1}`;

export const INTERVAL_NAMES = ['P1', 'm2', 'M2', 'm3', 'M3', 'P4', 'TT', 'P5', 'm6', 'M6', 'm7', 'M7', 'P8'];
export const INTERVAL_LONG = ['Unison', 'Minor 2nd', 'Major 2nd', 'Minor 3rd', 'Major 3rd', 'Perfect 4th', 'Tritone', 'Perfect 5th', 'Minor 6th', 'Major 6th', 'Minor 7th', 'Major 7th', 'Octave'];
export const DEGREE_LABEL = ['1', '♭2', '2', '♭3', '3', '4', '♭5', '5', '♯5', '6', '♭7', '7'];
export function degreeLabel(semi, ctx = '') {
  const s = pc(semi);
  if (ctx === 'aug' && s === 8) return '♯5';
  if (s === 8) return '♭6';
  if (s === 6 && ctx === 'lydian') return '♯4';
  return DEGREE_LABEL[s];
}

export const SCALES = {
  major: { name: 'Major (Ionian)', steps: [0, 2, 4, 5, 7, 9, 11] },
  minor: { name: 'Natural minor (Aeolian)', steps: [0, 2, 3, 5, 7, 8, 10] },
  harmonic: { name: 'Harmonic minor', steps: [0, 2, 3, 5, 7, 8, 11] },
  melodic: { name: 'Melodic minor', steps: [0, 2, 3, 5, 7, 9, 11] },
  dorian: { name: 'Dorian', steps: [0, 2, 3, 5, 7, 9, 10] },
  phrygian: { name: 'Phrygian', steps: [0, 1, 3, 5, 7, 8, 10] },
  lydian: { name: 'Lydian', steps: [0, 2, 4, 6, 7, 9, 11] },
  mixolydian: { name: 'Mixolydian', steps: [0, 2, 4, 5, 7, 9, 10] },
  locrian: { name: 'Locrian', steps: [0, 1, 3, 5, 6, 8, 10] },
  pentMajor: { name: 'Major pentatonic', steps: [0, 2, 4, 7, 9] },
  pentMinor: { name: 'Minor pentatonic', steps: [0, 3, 5, 7, 10] },
  blues: { name: 'Blues', steps: [0, 3, 5, 6, 7, 10] },
  wholeTone: { name: 'Whole tone', steps: [0, 2, 4, 6, 8, 10] },
  dimHW: { name: 'Diminished (half-whole)', steps: [0, 1, 3, 4, 6, 7, 9, 10] },
  chromatic: { name: 'Chromatic', steps: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] },
};

export const CHORDS = {
  maj: { name: 'Major', sym: '', iv: [0, 4, 7] },
  min: { name: 'Minor', sym: 'm', iv: [0, 3, 7] },
  dim: { name: 'Diminished', sym: 'dim', iv: [0, 3, 6] },
  aug: { name: 'Augmented', sym: 'aug', iv: [0, 4, 8] },
  sus2: { name: 'Suspended 2nd', sym: 'sus2', iv: [0, 2, 7] },
  sus4: { name: 'Suspended 4th', sym: 'sus4', iv: [0, 5, 7] },
  five: { name: 'Power chord', sym: '5', iv: [0, 7] },
  six: { name: 'Major 6th', sym: '6', iv: [0, 4, 7, 9] },
  m6: { name: 'Minor 6th', sym: 'm6', iv: [0, 3, 7, 9] },
  dom7: { name: 'Dominant 7th', sym: '7', iv: [0, 4, 7, 10] },
  maj7: { name: 'Major 7th', sym: 'maj7', iv: [0, 4, 7, 11] },
  m7: { name: 'Minor 7th', sym: 'm7', iv: [0, 3, 7, 10] },
  mMaj7: { name: 'Minor-major 7th', sym: 'm(maj7)', iv: [0, 3, 7, 11] },
  m7b5: { name: 'Half-diminished', sym: 'm7♭5', iv: [0, 3, 6, 10] },
  dim7: { name: 'Diminished 7th', sym: 'dim7', iv: [0, 3, 6, 9] },
  sus47: { name: '7 sus4', sym: '7sus4', iv: [0, 5, 7, 10] },
  add9: { name: 'Add 9', sym: 'add9', iv: [0, 4, 7, 14] },
  dom9: { name: 'Dominant 9th', sym: '9', iv: [0, 4, 7, 10, 14] },
  maj9: { name: 'Major 9th', sym: 'maj9', iv: [0, 4, 7, 11, 14] },
  m9: { name: 'Minor 9th', sym: 'm9', iv: [0, 3, 7, 10, 14] },
  dom11: { name: 'Dominant 11th', sym: '11', iv: [0, 4, 7, 10, 14, 17] },
  dom13: { name: 'Dominant 13th', sym: '13', iv: [0, 4, 7, 10, 14, 21] },
};

export const chordSymbol = (root, type, flats) => noteName(root, flats) + CHORDS[type].sym;

/**
 * Identify chords from a set of pitch classes. Returns candidates sorted by quality
 * of match: exact matches first, root-position (lowest note = root) preferred.
 */
export function identifyChord(midis) {
  if (midis.length < 2) return [];
  const pcs = [...new Set(midis.map(pc))];
  const bass = pc(Math.min(...midis));
  const out = [];
  for (let r = 0; r < 12; r++) {
    for (const [key, c] of Object.entries(CHORDS)) {
      const cps = [...new Set(c.iv.map((i) => pc(r + i)))];
      if (cps.length !== pcs.length) continue;
      if (!cps.every((p) => pcs.includes(p))) continue;
      out.push({ root: r, type: key, inversion: bass !== r ? bass : null, score: (bass === r ? 0 : 1) + (c.iv.length > 4 ? 0.5 : 0) });
    }
  }
  return out.sort((a, b) => a.score - b.score);
}

// ---------- keys & diatonic harmony ----------
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];

/** Chord quality from the stacked thirds of a 7-note scale at a degree. */
function diatonicQuality(steps, deg, sevenths) {
  const n = steps.length;
  const at = (k) => steps[(deg + k) % n] + 12 * Math.floor((deg + k) / n) - steps[deg];
  const third = at(2), fifth = at(4), seventh = at(6);
  let type;
  if (third === 4 && fifth === 7) type = 'maj';
  else if (third === 3 && fifth === 7) type = 'min';
  else if (third === 3 && fifth === 6) type = 'dim';
  else if (third === 4 && fifth === 8) type = 'aug';
  else type = 'maj';
  if (sevenths) {
    if (type === 'maj') type = seventh === 11 ? 'maj7' : 'dom7';
    else if (type === 'min') type = seventh === 10 ? 'm7' : 'mMaj7';
    else if (type === 'dim') type = seventh === 10 ? 'm7b5' : 'dim7';
  }
  return type;
}

export function romanFor(deg, type, accidental = '') {
  let r = ROMAN[deg];
  const minorish = ['min', 'm7', 'dim', 'm7b5', 'dim7', 'mMaj7', 'm6', 'm9'].includes(type);
  if (minorish) r = r.toLowerCase();
  let suffix = '';
  if (type === 'dim') suffix = '°';
  else if (type === 'dim7') suffix = '°7';
  else if (type === 'm7b5') suffix = 'ø7';
  else if (type === 'aug') suffix = '+';
  else if (type === 'dom7') suffix = '7';
  else if (type === 'maj7') suffix = 'maj7';
  else if (type === 'm7') suffix = '7';
  return accidental + r + suffix;
}

/** The seven diatonic chords of a key (+ a few popular borrowed chords). */
export function keyChords(root, mode = 'major', sevenths = false) {
  const steps = mode === 'major' ? SCALES.major.steps : SCALES.minor.steps;
  const chords = steps.map((s, deg) => {
    const type = diatonicQuality(steps, deg, sevenths);
    return { root: pc(root + s), type, roman: romanFor(deg, type), deg, diatonic: true };
  });
  if (mode === 'minor') {
    // the harmonic-minor V (major or dominant 7) is used constantly
    chords.push({ root: pc(root + 7), type: sevenths ? 'dom7' : 'maj', roman: sevenths ? 'V7' : 'V', deg: 4, diatonic: false });
  }
  const borrowed = mode === 'major'
    ? [['♭VII', 10, 'maj'], ['iv', 5, 'min'], ['♭VI', 8, 'maj'], ['♭III', 3, 'maj'], ['II', 2, sevenths ? 'dom7' : 'maj']]
    : [['♭II', 1, 'maj'], ['IV', 5, 'maj']];
  for (const [roman, s, type] of borrowed) chords.push({ root: pc(root + s), type, roman: roman + (type === 'dom7' ? '7' : ''), deg: -1, diatonic: false, flat: roman.startsWith('♭') });
  return chords;
}

// Common "what usually comes next" moves, by scale degree (0 = I).
export const NEXT_MOVES = {
  major: { 0: [3, 4, 5, 1], 1: [4, 6, 3], 2: [5, 3], 3: [4, 0, 1], 4: [0, 5, 3], 5: [3, 1, 4], 6: [0, 2] },
  minor: { 0: [3, 5, 6, 4], 1: [4, 6], 2: [5, 6], 3: [4, 0, 6], 4: [0, 5], 5: [2, 6, 3], 6: [2, 0] },
};

export const PRESETS = [
  { name: 'Pop anthem', mode: 'major', degs: [0, 4, 5, 3], note: 'I–V–vi–IV. Hundreds of hits.' },
  { name: 'Sad pop', mode: 'major', degs: [5, 3, 0, 4], note: 'vi–IV–I–V. The same chords, starting somewhere sadder.' },
  { name: '50s doo-wop', mode: 'major', degs: [0, 5, 3, 4], note: 'I–vi–IV–V' },
  { name: 'Jazz ii–V–I', mode: 'major', degs: [1, 4, 0, 0], sevenths: true, note: 'The backbone of jazz.' },
  { name: 'Pachelbel', mode: 'major', degs: [0, 4, 5, 2, 3, 0, 3, 4], note: 'Canon in D.' },
  { name: '12-bar blues', mode: 'major', degs: [0, 0, 0, 0, 3, 3, 0, 0, 4, 3, 0, 4], sevenths: 'dom', note: 'All dominant 7ths for that blues sound.' },
  { name: 'Andalusian', mode: 'minor', degs: [0, 6, 5, 7], note: 'i–♭VII–♭VI–V. Flamenco drama.' },
  { name: 'Epic minor', mode: 'minor', degs: [0, 5, 2, 6], note: 'i–♭VI–♭III–♭VII. Movie trailer energy.' },
  { name: 'Royal road', mode: 'major', degs: [3, 4, 2, 5], sevenths: true, note: 'IVmaj7–V7–iii7–vi. Loved in J-pop.' },
];
