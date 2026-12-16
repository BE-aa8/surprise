// Web MIDI input: plug in a USB/Bluetooth MIDI keyboard and play the Practice Room with it.
// Any tool can subscribe; a single "connect" request covers the whole page.
import { toast } from '../utils.js';

const subs = new Set();
let access = null;
const statusEls = new Set();

export function listenMidi(fn) { subs.add(fn); return () => subs.delete(fn); }
export const midiConnected = () => !!access && [...access.inputs.values()].length > 0;

function names() { return access ? [...access.inputs.values()].map((i) => i.name) : []; }
function paint() {
  const n = names();
  for (const el of statusEls) {
    el.textContent = n.length ? `🎹 ${n[0]}${n.length > 1 ? ` +${n.length - 1}` : ''}` : access ? '🎹 No MIDI device found' : '🎹 Connect MIDI keyboard';
    el.classList.toggle('on', n.length > 0);
  }
}
function wire() {
  for (const input of access.inputs.values()) {
    input.onmidimessage = (e) => {
      const [st, a, b] = e.data; const cmd = st & 0xf0;
      if (cmd === 0x90 && b > 0) subs.forEach((f) => f({ type: 'on', note: a, vel: b / 127 }));
      else if (cmd === 0x80 || (cmd === 0x90 && b === 0)) subs.forEach((f) => f({ type: 'off', note: a }));
      else if (cmd === 0xb0 && a === 64) subs.forEach((f) => f({ type: 'sustain', on: b >= 64 }));
    };
  }
  paint();
}
export async function connectMidi() {
  if (!navigator.requestMIDIAccess) { toast('🎹', 'This browser has no Web MIDI.', 'Try Chrome, Edge or Opera on a computer.', 3500); return false; }
  try {
    access ||= await navigator.requestMIDIAccess();
    access.onstatechange = wire; wire();
    const n = names();
    toast('🎹', n.length ? `Connected: ${n.join(', ')}` : 'No MIDI keyboard found', n.length ? 'Play away!' : 'Plug one in; it will connect automatically.', 2600);
    return true;
  } catch { toast('🎹', 'MIDI access was blocked', null, 2400); return false; }
}
/** Turn any button into a connect button that shows the device status. */
export function midiButton(el) {
  statusEls.add(el); paint();
  el.addEventListener('click', connectMidi);
}
