// Standard MIDI File (format 1) writer, so anything made here can be opened in a DAW.

const PPQ = 480;
// General MIDI drum map for our kit
export const GM_DRUMS = { kick: 36, snare: 38, clap: 39, hat: 42, openhat: 46, tomLo: 45, tomHi: 50, rim: 37, cowbell: 56 };

const vlq = (n) => {
  const bytes = [n & 0x7f];
  while ((n >>= 7)) bytes.unshift((n & 0x7f) | 0x80);
  return bytes;
};
const str = (s) => [...s].map((c) => c.charCodeAt(0) & 0x7f);
const u32 = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];

/**
 * tracks: [{ name, ch (0-15, 9 = drums), program (0-127), notes: [{ t, d, m, v }] }]
 * t and d are in beats; v is 0..1 or 1..127.
 */
export function midiFile({ bpm = 120, tracks = [], timeSig = [4, 4] }) {
  const chunks = [];
  // conductor track: tempo + time signature
  const us = Math.round(60000000 / bpm);
  const tempo = [0, 0xff, 0x51, 3, (us >> 16) & 255, (us >> 8) & 255, us & 255, 0, 0xff, 0x58, 4, timeSig[0], Math.log2(timeSig[1]), 24, 8, 0, 0xff, 0x2f, 0];
  chunks.push(track(tempo));
  for (const tr of tracks) {
    const ev = [];
    for (const n of tr.notes) {
      const on = Math.round(n.t * PPQ), off = Math.max(on + 1, Math.round((n.t + n.d) * PPQ));
      const vel = Math.max(1, Math.min(127, Math.round(n.v <= 1 ? n.v * 127 : n.v)));
      const m = Math.max(0, Math.min(127, Math.round(n.m)));
      ev.push({ tick: on, data: [0x90 | tr.ch, m, vel], order: 1 });
      ev.push({ tick: off, data: [0x80 | tr.ch, m, 0], order: 0 });
    }
    ev.sort((a, b) => a.tick - b.tick || a.order - b.order);
    const bytes = [0, 0xff, 0x03, ...vlq(tr.name.length), ...str(tr.name)];
    if (tr.ch !== 9) bytes.push(0, 0xc0 | tr.ch, tr.program || 0);
    let last = 0;
    for (const e of ev) { bytes.push(...vlq(e.tick - last), ...e.data); last = e.tick; }
    bytes.push(0, 0xff, 0x2f, 0);
    chunks.push(track(bytes));
  }
  const header = [...str('MThd'), ...u32(6), 0, 1, 0, chunks.length, (PPQ >> 8) & 255, PPQ & 255];
  return new Uint8Array([...header, ...chunks.flat()]);
}
const track = (bytes) => [...str('MTrk'), ...u32(bytes.length), ...bytes];

export function downloadMidi(bytes, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([bytes], { type: 'audio/midi' }));
  a.download = `${(name || 'music').replace(/[^\w\- ]+/g, '').trim() || 'music'}.mid`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
