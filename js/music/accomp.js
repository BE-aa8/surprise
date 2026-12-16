// Shared accompaniment engine: voice-led chords in several playing styles, a bass
// line, and drum grooves. Used by the Progression Builder and the Song Sketchpad.
import { CHORDS, pc } from './theory.js';
import { piano, bass, drum } from './synth.js';

/** Pick the inversion of a chord nearest to the previous voicing (smooth voice leading). */
export function voice(root, type, prev) {
  const iv = CHORDS[type].iv.map((i) => i % 12);
  const tones = [...new Set(iv)];
  const cands = [];
  for (let base = 50; base <= 62; base++) {
    // build a close voicing starting from the chord tone at/above `base`
    const v = tones.map((t) => { let m = 48 + pc(root + t); while (m < base) m += 12; return m; }).sort((a, b) => a - b);
    if (v[v.length - 1] <= 79) cands.push(v);
  }
  if (!prev) return cands.find((v) => v[0] >= 55) || cands[0];
  const cost = (v) => v.reduce((s, m, i) => s + Math.abs(m - (prev[i] ?? prev[prev.length - 1])), 0) + Math.abs(v[0] - 60) * 0.3;
  return cands.reduce((best, v) => (cost(v) < cost(best) ? v : best));
}

export const STYLES = {
  strum: '🎸 Strum',
  block: '🧱 Block chords',
  arp: '🌊 Arpeggio',
  ballad: '🕯️ Ballad',
  swing: '🎷 Swing comping',
  pulse: '💓 Eighth pulse',
  off: '🔇 No chords',
};

/**
 * Play one eighth-note step of a chord.
 * v: voicing (midi notes), pos: eighth index within the chord, per: eighths the chord lasts,
 * t: start time, dur: one eighth (seconds), vol: 0..1 overall level.
 */
export function chordStep(style, v, pos, per, t, dur, vol = 1) {
  switch (style) {
    case 'off': break;
    case 'block': if (pos === 0) v.forEach((m) => piano(m, t, dur * per * 0.95, 0.65 * vol)); break;
    case 'arp': { const seq = [...v, v[1] + 12, ...[...v].reverse().slice(1)]; piano(seq[pos % seq.length], t, dur * 2.2, 0.6 * vol); break; }
    case 'ballad': {
      const half = Math.max(1, Math.floor(per / 2));
      if (pos % half === 0) { piano(v[0] - 12, t, dur * half, 0.55 * vol); v.forEach((m, k) => piano(m, t + 0.03 + k * 0.03, dur * half, 0.45 * vol)); }
      break;
    }
    case 'swing': if (pos % 4 === 2 || pos === 0) v.forEach((m) => piano(m, t, dur * 0.9, 0.5 * vol)); break;
    case 'pulse': v.forEach((m) => piano(m, t, dur * 0.8, (pos % 2 ? 0.32 : 0.45) * vol, { space: 0.1 })); break;
    default: { // strum: D . D U . U D U
      const pat = [1, 0, 1, 0.6, 0, 0.6, 1, 0.6];
      const vel = pat[pos % 8];
      if (vel) { const down = vel === 1; (down ? v : [...v].reverse()).forEach((m, k) => piano(m, t + k * 0.012, dur * 1.8, 0.55 * vel * vol)); }
    }
  }
}

/** A simple root–fifth bass line. */
export function bassStep(root, pos, per, t, dur, vol = 1) {
  const r = 36 + pc(root);
  if (pos === 0) bass(r, t, dur * Math.min(3, per), 0.9 * vol);
  else if (pos === per - 2 && per >= 6) bass(r + 7 > 47 ? r - 5 : r + 7, t, dur * 1.5, 0.6 * vol);
  else if (pos === per / 2 && per >= 6) bass(r, t, dur * 1.5, 0.7 * vol);
}

// ---------- drum grooves (16 steps = one bar of 4/4) ----------
// '.' off, 'x' on, 'X' accent — one string per instrument
export const GROOVES = {
  'Pop': { kick: 'X.....x.X.......', snare: '....X.......X...', hat: 'x.x.x.x.x.x.x.x.' },
  'Rock': { kick: 'X.....x.X.x.....', snare: '....X.......X...', hat: 'x.x.x.x.x.x.x.x.', openhat: '..............x.' },
  'Four on the floor': { kick: 'X...X...X...X...', clap: '....X.......X...', hat: '..x...x...x...x.', openhat: '..X...X...X...X.' },
  'Hip-hop': { kick: 'X......x..X.....', snare: '....X.......X...', hat: 'x.xxx.x.x.xxx.x.', rim: '.......x........' },
  'Funk': { kick: 'X..x..x...X..x..', snare: '....X..x.x..X...', hat: 'xxXxxxXxxxXxxxXx', openhat: '...............x' },
  'Half-time': { kick: 'X.......x.......', snare: '........X.......', hat: 'x.x.x.x.x.x.x.x.' },
  'Bossa nova': { kick: 'X..xX..xX..xX..x', rim: 'x..x..x...x..x..', hat: 'xxxxxxxxxxxxxxxx' },
  'Reggaeton': { kick: 'X...X...X...X...', snare: '...x..x....x..x.', hat: 'x.x.x.x.x.x.x.x.' },
  'Shuffle': { kick: 'X.....x.X.....x.', snare: '....X.......X...', hat: 'x..xx..xx..xx..x' },
  'Trap': { kick: 'X......x.x....x.', clap: '........X.......', hat: 'xxxxxxxxxXxXxxxx', openhat: '..............x.' },
  'Brushes': { snare: 'x.xxx.xxx.xxx.xx', kick: 'x.......x.......' },
  'Sticks only': { rim: 'X...x...X...x...', hat: '..x...x...x...x.' },
  'Build-up': { kick: 'X...X...X...X...', snare: 'x.x.x.x.xxxxXXXX', hat: 'x.x.x.x.x.x.x.x.' },
  'Fill': { kick: 'X...............', snare: 'X.x.x.xx........', tomHi: '........x.x.....', tomLo: '............x.x.' , openhat: '...............X' },
};
export const parseGroove = (p) => {
  const g = {};
  for (const [k, s] of Object.entries(p)) g[k] = [...s].map((c) => (c === 'X' ? 2 : c === 'x' ? 1 : 0));
  return g;
};
const parsed = {};
/** Play one sixteenth step of a named groove (or a parsed grid). */
export function grooveStep(groove, step16, t, vol = 1) {
  if (!groove || groove === 'None') return;
  const g = typeof groove === 'string' ? (parsed[groove] ||= parseGroove(GROOVES[groove] || GROOVES.Pop)) : groove;
  const s = step16 % 16;
  for (const [id, row] of Object.entries(g)) {
    const v = row[s];
    if (v) drum(id, t, (v === 2 ? 1 : 0.62) * vol);
  }
}
