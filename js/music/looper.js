// Loop station: four tracks that each hold either microphone audio or an instrument
// part (keys, bass, drums), all locked to one tempo-synced loop.
import { audio, masterNode } from '../audio.js';
import { piano, bass, drum, click } from './synth.js';
import { Clock, register } from './clock.js';
import { createPiano } from './instruments.js';
import { store, toast } from '../utils.js';

const COLORS = ['#ff7eb6', '#ffd166', '#7ef2d4', '#a78bfa'];
const INSTS = {
  mic: { icon: '🎤', name: 'Mic' },
  keys: { icon: '🎹', name: 'Keys' },
  bass: { icon: '🎸', name: 'Bass' },
  drums: { icon: '🥁', name: 'Drums' },
};
const PADS = [
  ['kick', 'Kick', '1'], ['snare', 'Snare', '2'], ['clap', 'Clap', '3'], ['hat', 'Hat', '4'],
  ['openhat', 'Open hat', '5'], ['tomLo', 'Low tom', '6'], ['tomHi', 'High tom', '7'], ['rim', 'Rim', '8'],
];

// Captures microphone audio with the exact audio-clock frame each block arrived on,
// so recordings can be placed sample-accurately in the loop.
const WORKLET = `
class Capture extends AudioWorkletProcessor {
  constructor() { super(); this.on = false; this.buf = new Float32Array(2048); this.n = 0; this.f0 = 0; this.peak = 0;
    this.port.onmessage = (e) => { this.on = e.data; this.n = 0; }; }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch) { this.n = 0; return true; }
    let p = 0; for (let i = 0; i < ch.length; i++) { const a = Math.abs(ch[i]); if (a > p) p = a; }
    this.peak = Math.max(p, this.peak * 0.97);
    if (this.on) {
      if (this.n === 0) this.f0 = currentFrame;
      this.buf.set(ch, this.n); this.n += ch.length;
      if (this.n >= this.buf.length) { this.port.postMessage({ f: this.f0, d: this.buf }, [this.buf.buffer]); this.buf = new Float32Array(2048); this.n = 0; }
    }
    if ((currentFrame / 128) % 16 === 0) this.port.postMessage({ lvl: this.peak });
    return true;
  }
}
registerProcessor('tu-capture', Capture);
`;

export function initLooper() {
  const $ = (id) => document.getElementById(id);
  const root = $('tool-looper');
  const playBtn = $('lp-play'), bpmIn = $('lp-bpm'), bpmLabel = $('lp-bpm-label'), barsSel = $('lp-bars');
  const clickIn = $('lp-click'), countIn = $('lp-countin'), quantSel = $('lp-quant'), tracksEl = $('lp-tracks');
  const ring = $('lp-ring'), instsEl = $('lp-insts'), pianoEl = $('lp-piano'), padsEl = $('lp-pads'), micEl = $('lp-mic');
  const latIn = $('lp-lat'), latLabel = $('lp-lat-label'), levelEl = $('lp-level'), micBtn = $('lp-mic-on'), lockNote = $('lp-lock');

  const saved = store.get('looper', {});
  const st = { bpm: saved.bpm ?? 96, bars: saved.bars ?? 2, click: saved.click ?? true, countIn: saved.countIn ?? true, quant: saved.quant ?? 4, lat: saved.lat ?? 0 };
  const tracks = COLORS.map((color, i) => {
    const s = saved.tracks?.[i];
    return { color, name: `Track ${i + 1}`, kind: s?.kind || null, events: s?.events || [], audio: null, vol: s?.vol ?? 0.85, muted: !!s?.muted, prev: null, src: null, gain: null, peaks: null };
  });
  let sel = 0, surfaceInst = saved.surface || 'keys';
  const save = () => store.set('looper', {
    ...st, surface: surfaceInst,
    tracks: tracks.map((t) => ({ kind: t.kind === 'mic' ? null : t.kind, events: t.kind === 'mic' ? [] : t.events, vol: t.vol, muted: t.muted })),
  });

  // ---------- timing ----------
  const beat = () => 60 / st.bpm;
  const loopBeats = () => st.bars * 4;
  const loopLen = () => loopBeats() * beat();
  const sixteenth = () => beat() / 4;
  let T0 = 0; // audio time of loop position 0 (iteration 0)
  const outLat = () => { const ac = audio(); return (ac.outputLatency || 0) + (ac.baseLatency || 0); };
  const recLat = () => outLat() + 0.012 + st.lat / 1000; // round trip: speakers → ears → mic → us
  const loopPos = (t) => { const L = loopLen(); return ((((t - T0) % L) + L) % L); };

  // ---------- controls ----------
  bpmIn.value = st.bpm; bpmLabel.textContent = st.bpm; barsSel.value = st.bars; clickIn.checked = st.click; countIn.checked = st.countIn;
  quantSel.value = st.quant; latIn.value = st.lat; latLabel.textContent = `${st.lat > 0 ? '+' : ''}${st.lat} ms`;
  const hasAudio = () => tracks.some((t) => t.kind === 'mic' && t.audio);
  function lockControls() {
    const lock = clock.running || hasAudio();
    bpmIn.disabled = lock; barsSel.disabled = lock;
    lockNote.textContent = clock.running ? 'Stop to change tempo or loop length.' : hasAudio() ? 'Tempo and length are locked while a mic track has audio. Clear it to change them.' : '';
  }
  bpmIn.addEventListener('input', () => { st.bpm = Number(bpmIn.value); bpmLabel.textContent = st.bpm; save(); drawAllLanes(); });
  barsSel.addEventListener('change', () => {
    st.bars = Number(barsSel.value);
    for (const t of tracks) if (t.kind !== 'mic') t.events = t.events.filter((e) => e.b < loopBeats());
    save(); drawAllLanes();
  });
  clickIn.addEventListener('change', () => { st.click = clickIn.checked; save(); });
  countIn.addEventListener('change', () => { st.countIn = countIn.checked; save(); });
  quantSel.addEventListener('change', () => { st.quant = Number(quantSel.value); save(); });
  latIn.addEventListener('input', () => { st.lat = Number(latIn.value); latLabel.textContent = `${st.lat > 0 ? '+' : ''}${st.lat} ms`; save(); });

  // ---------- tracks UI ----------
  const rows = [];
  function buildTracks() {
    tracksEl.innerHTML = '';
    tracks.forEach((t, i) => {
      const row = document.createElement('div');
      row.className = 'lp-track';
      row.style.setProperty('--c', t.color);
      row.innerHTML = `
        <button class="lp-name" title="Select this track"><i></i><span>${t.name}</span><small></small></button>
        <div class="lp-lane"><canvas></canvas><em class="lp-empty"></em></div>
        <div class="lp-ctrls">
          <button class="lp-rec" title="Record / overdub (R)">●</button>
          <button class="lp-mute" title="Mute">M</button>
          <input type="range" min="0" max="1" step="0.01" class="lp-vol" aria-label="${t.name} volume" />
          <button class="lp-undo" title="Undo the last take">↶</button>
          <button class="lp-clear" title="Clear track">✕</button>
        </div>`;
      const q = (s) => row.querySelector(s);
      const r = { row, name: q('.lp-name'), icon: q('.lp-name i'), kind: q('.lp-name small'), canvas: q('canvas'), empty: q('.lp-empty'), rec: q('.lp-rec'), mute: q('.lp-mute'), vol: q('.lp-vol'), undo: q('.lp-undo') };
      r.vol.value = t.vol;
      row.addEventListener('pointerdown', () => select(i));
      r.rec.addEventListener('click', (e) => { e.stopPropagation(); select(i); toggleRec(i); });
      r.mute.addEventListener('click', () => { t.muted = !t.muted; applyGain(t); paintRow(i); save(); });
      r.vol.addEventListener('input', () => { t.vol = Number(r.vol.value); applyGain(t); save(); });
      r.undo.addEventListener('click', () => undo(i));
      q('.lp-clear').addEventListener('click', () => clearTrack(i));
      r.lane = setupLane(r.canvas, i);
      rows.push(r);
      tracksEl.appendChild(row);
    });
    tracks.forEach((_, i) => paintRow(i));
  }
  function paintRow(i) {
    const t = tracks[i], r = rows[i];
    r.row.classList.toggle('sel', i === sel);
    r.row.classList.toggle('rec', recording?.track === i);
    r.row.classList.toggle('muted', t.muted);
    r.mute.classList.toggle('on', t.muted);
    r.undo.disabled = !t.prev;
    const k = t.kind;
    r.icon.textContent = k ? INSTS[k].icon : '○';
    r.kind.textContent = k ? INSTS[k].name : 'empty';
    const empty = k === 'mic' ? !t.audio : !t.events.length;
    r.empty.textContent = empty ? (i === sel ? `press ● to record ${INSTS[k || surfaceInst].name.toLowerCase()}` : '') : '';
  }
  function select(i) {
    if (sel === i) return;
    sel = i;
    if (tracks[i].kind) surfaceInst = tracks[i].kind;
    tracks.forEach((_, k) => paintRow(k));
    renderSurface();
  }

  // lanes: waveform for audio, note blocks for instruments
  function setupLane(canvas, i) {
    const ctx = canvas.getContext('2d');
    const lane = { ctx, w: 1, h: 1 };
    const resize = () => {
      const r = canvas.getBoundingClientRect(); const dpr = Math.min(2, devicePixelRatio || 1);
      lane.w = Math.max(1, r.width); lane.h = Math.max(1, r.height);
      canvas.width = Math.round(lane.w * dpr); canvas.height = Math.round(lane.h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); drawLane(i);
    };
    new ResizeObserver(resize).observe(canvas);
    return lane;
  }
  function drawLane(i) {
    const r = rows[i]; if (!r?.lane) return;
    const { ctx, w, h } = r.lane, t = tracks[i];
    ctx.clearRect(0, 0, w, h);
    // beat grid
    const B = loopBeats();
    for (let b = 0; b < B; b++) {
      ctx.fillStyle = b % 4 === 0 ? '#ffffff22' : '#ffffff0d';
      ctx.fillRect(Math.round((b / B) * w), 0, 1, h);
    }
    ctx.fillStyle = t.color;
    if (t.kind === 'mic' && t.audio) {
      const d = t.audio, n = Math.floor(w);
      const per = Math.max(1, Math.floor(d.length / n));
      ctx.globalAlpha = 0.85;
      for (let x = 0; x < n; x++) {
        let pk = 0; const s0 = x * per;
        for (let k = 0; k < per; k += 4) { const a = Math.abs(d[s0 + k] || 0); if (a > pk) pk = a; }
        const hh = Math.max(1, Math.min(1, pk * 1.6) * (h - 6));
        ctx.fillRect(x, (h - hh) / 2, 1, hh);
      }
      ctx.globalAlpha = 1;
    } else if (t.events.length) {
      if (t.kind === 'drums') {
        for (const e of t.events) {
          const row = PADS.findIndex((p) => p[0] === e.m);
          const y = 4 + (row / PADS.length) * (h - 8);
          ctx.globalAlpha = e.v > 0.8 ? 1 : 0.6;
          ctx.fillRect((e.b / B) * w - 1.5, y, 3, (h - 8) / PADS.length);
        }
      } else {
        const ms = t.events.map((e) => e.m);
        const lo = Math.min(...ms) - 2, hi = Math.max(...ms) + 2;
        for (const e of t.events) {
          const y = h - 4 - ((e.m - lo) / Math.max(1, hi - lo)) * (h - 10);
          ctx.globalAlpha = 0.9;
          ctx.fillRect((e.b / B) * w, y - 2, Math.max(3, (e.d / B) * w), 4);
        }
      }
      ctx.globalAlpha = 1;
    }
  }
  const drawAllLanes = () => tracks.forEach((_, i) => drawLane(i));

  // ---------- per-track audio output ----------
  function ensureGain(t) {
    if (!t.gain) { t.gain = audio().createGain(); t.gain.connect(masterNode()); }
    applyGain(t); return t.gain;
  }
  function applyGain(t) { if (t.gain) t.gain.gain.setTargetAtTime(t.muted ? 0 : t.vol, audio().currentTime, 0.015); }
  function startSource(t, at) {
    const ac = audio();
    if (!t.audio || !clock.running) return;
    const len = Math.round(loopLen() * ac.sampleRate);
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    buf.copyToChannel(t.audio.subarray(0, len), 0);
    const src = ac.createBufferSource(); src.buffer = buf; src.loop = true;
    const fade = ac.createGain(); src.connect(fade).connect(ensureGain(t));
    const when = Math.max(at ?? ac.currentTime + 0.04, ac.currentTime + 0.01);
    fade.gain.setValueAtTime(0, when); fade.gain.linearRampToValueAtTime(1, when + 0.012);
    src.start(when, loopPos(when) % buf.duration);
    // crossfade out the old one, so refreshing a playing loop is seamless
    const old = t.src;
    if (old) { old.fade.gain.setValueAtTime(1, when); old.fade.gain.linearRampToValueAtTime(0, when + 0.012); old.src.stop(when + 0.03); }
    t.src = { src, fade };
  }
  function stopSource(t) { if (t.src) { try { t.src.src.stop(); } catch { /* already stopped */ } t.src = null; } }

  // ---------- transport ----------
  let iterVisual = 0;
  const clock = register(new Clock({
    interval: sixteenth,
    onSchedule(step, t) {
      if (step < 0) { if (step % 4 === 0) click(t, step % 16 === 0 ? 2 : 1, 'wood', 0.9); return; }
      const L = loopBeats() * 4, ls = step % L, iter = Math.floor(step / L);
      if (st.click && ls % 4 === 0) click(t, ls % 16 === 0 ? 2 : 1, 'wood', 0.55);
      for (const tr of tracks) {
        if (tr.muted || tr.kind === 'mic' || !tr.kind) continue;
        for (const e of tr.events) {
          const es = e.b * 4;
          if (es >= ls && es < ls + 1 && e.fresh !== iter) playEvent(tr.kind, e, t + (es - ls) * sixteenth(), tr.vol);
        }
      }
    },
    onVisual(step) { if (step >= 0) iterVisual = Math.floor(step / (loopBeats() * 4)); },
  }));
  clock.halt = () => stop();

  function playEvent(kind, e, t, vol = 1) {
    if (kind === 'drums') drum(e.m, t, e.v * vol);
    else if (kind === 'bass') bass(e.m, t, e.d * beat(), e.v * vol);
    else piano(e.m, t, e.d * beat(), e.v * vol);
  }

  function start(withCountIn = false) {
    const ac = audio(); if (!ac) return;
    const lead = withCountIn ? 16 : 0; // one bar of count-in
    const at = ac.currentTime + 0.1;
    T0 = at + lead * sixteenth();
    clock.start(-lead, at);
    for (const t of tracks) { if (t.kind === 'mic' && t.audio) startSource(t, T0); else if (t.kind) ensureGain(t); }
    playBtn.textContent = '■ Stop'; playBtn.classList.add('playing');
    lockControls();
  }
  function stop() {
    if (recording) finishRec();
    clock.stop();
    for (const t of tracks) stopSource(t);
    playBtn.textContent = '▶ Play'; playBtn.classList.remove('playing');
    lockControls();
  }
  playBtn.addEventListener('click', () => { audio(); clock.running ? stop() : start(false); });

  // ---------- recording ----------
  let recording = null; // { track, kind, from (audio time), first: bool, written }
  async function toggleRec(i) {
    audio();
    if (recording) { const same = recording.track === i; finishRec(); if (same) return; }
    const t = tracks[i];
    const kind = t.kind || surfaceInst;
    if (kind === 'mic' && !(await ensureMic())) return;
    t.kind = kind;
    t.prev = kind === 'mic' ? (t.audio ? t.audio.slice() : null) : t.events.map((e) => ({ ...e }));
    if (kind !== 'mic' && !t.events.length) t.prev = null;
    if (!clock.running) start(st.countIn);
    const from = Math.max(audio().currentTime, T0);
    recording = { track: i, kind, from, first: kind === 'mic' && !t.audio, written: 0 };
    if (kind === 'mic') {
      const len = Math.round(loopLen() * audio().sampleRate);
      if (!t.audio) t.audio = new Float32Array(len);
      capture.port.postMessage(true);
    }
    tracks.forEach((_, k) => paintRow(k));
    renderSurface();
    lockControls();
  }
  function finishRec() {
    const r = recording; if (!r) return;
    recording = null;
    const t = tracks[r.track];
    if (r.kind === 'mic') {
      capture?.port.postMessage(false);
      if (r.written === 0 && r.first) { t.audio = null; t.kind = t.prev ? 'mic' : null; }
      else startSource(t);
    } else if (!t.events.length && !t.prev) t.kind = null;
    for (const e of t.events) delete e.fresh;
    paintRow(r.track); drawLane(r.track); save(); lockControls();
  }

  // instrument notes: sound now, and write into the loop when recording
  function perform(kind, m, v = 0.8, d = 0.5) {
    const tr = tracks[sel];
    const target = recording && recording.kind === kind && recording.track === sel ? tr : null;
    const vol = target ? target.vol : 1;
    playEvent(kind, { m, v, d }, 0, vol);
    if (!target || !clock.running) return;
    const ac = audio();
    const now = ac.currentTime - outLat();
    if (now < T0) return; // still counting in
    const B = loopBeats();
    let b = loopPos(now) / beat();
    let iter = Math.floor((now - T0) / loopLen());
    if (st.quant) b = Math.round(b * st.quant) / st.quant;
    if (b >= B - 1e-6) { b -= B; iter++; }
    // replace an identical hit at the same spot rather than doubling it
    target.events = target.events.filter((e) => !(e.m === m && Math.abs(e.b - b) < 0.02));
    target.events.push({ b: Math.max(0, b), m, v, d, fresh: iter });
    drawLane(sel); paintRow(sel);
  }

  // ---------- microphone ----------
  let mic = null, capture = null, micSrc = null;
  async function ensureMic() {
    if (capture) return true;
    const ac = audio();
    if (!ac.audioWorklet || !navigator.mediaDevices?.getUserMedia) { toast('🎤', 'Recording audio needs a newer browser (or https).', null, 3500); return false; }
    try {
      mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      const url = URL.createObjectURL(new Blob([WORKLET], { type: 'application/javascript' }));
      await ac.audioWorklet.addModule(url);
      capture = new AudioWorkletNode(ac, 'tu-capture');
      micSrc = ac.createMediaStreamSource(mic);
      const sink = ac.createGain(); sink.gain.value = 0;
      micSrc.connect(capture).connect(sink).connect(ac.destination);
      capture.port.onmessage = onChunk;
      micBtn.textContent = '🎤 Mic is on'; micBtn.disabled = true;
      toast('🎧', 'Tip: wear headphones so the loop doesn’t leak back into the mic.', null, 3500);
      return true;
    } catch (err) {
      console.warn(err);
      toast('🎤', 'No microphone access, so mic tracks are off. Instrument tracks still work.', null, 3500);
      return false;
    }
  }
  micBtn.addEventListener('click', () => ensureMic().then(renderSurface));

  let lvl = 0;
  function onChunk(e) {
    if (e.data.lvl !== undefined) { lvl = e.data.lvl; return; }
    const r = recording; if (!r || r.kind !== 'mic') return;
    const ac = audio(), sr = ac.sampleRate, t = tracks[r.track];
    const d = e.data.d, L = t.audio.length;
    const shift = recLat();
    const overdub = !r.first;
    for (let i = 0; i < d.length; i++) {
      const at = (e.data.f + i) / sr - shift; // when this sound was actually made
      if (at < r.from) continue;
      if (r.first && r.written >= L) break;
      const pos = Math.floor(loopPos(at) * sr) % L;
      if (overdub) t.audio[pos] = Math.max(-1, Math.min(1, t.audio[pos] + d[i])); else t.audio[pos] = d[i];
      r.written++;
    }
    // the first take is exactly one loop long, then it starts playing
    if (r.first && r.written >= L) { finishRec(); toast('🔁', 'Loop recorded! Press ● again to overdub.', null, 2200); return; }
    // while overdubbing, refresh what you hear once per loop
    if (overdub && r.written - (r.lastRefresh || 0) >= L) { r.lastRefresh = r.written; startSource(t); drawLane(r.track); }
    if (r.written % (sr / 4 | 0) < d.length) drawLane(r.track);
  }

  // ---------- undo / clear ----------
  function undo(i) {
    const t = tracks[i]; if (!t.prev) return;
    if (recording?.track === i) finishRec();
    if (t.kind === 'mic') { t.audio = t.prev; if (clock.running) startSource(t); }
    else t.events = t.prev;
    t.prev = null; paintRow(i); drawLane(i); save(); lockControls();
  }
  function clearTrack(i) {
    const t = tracks[i];
    if (recording?.track === i) finishRec();
    t.prev = t.kind === 'mic' ? t.audio : t.events.length ? t.events : null;
    stopSource(t); t.audio = null; t.events = []; t.kind = null;
    paintRow(i); drawLane(i); save(); lockControls(); renderSurface();
  }
  $('lp-clearall').addEventListener('click', () => { stop(); tracks.forEach((_, i) => clearTrack(i)); });

  // ---------- play surface ----------
  const keysPiano = createPiano(pianoEl, { lo: 48, hi: 76, sound: false, keyboard: true, onPress: (m) => perform(surfaceInst === 'bass' ? 'bass' : 'keys', surfaceInst === 'bass' ? m - 24 : m, 0.8, surfaceInst === 'bass' ? 0.5 : 0.75) });
  for (const [id, name, key] of PADS) {
    const b = document.createElement('button'); b.className = 'lp-pad'; b.dataset.pad = id;
    b.innerHTML = `<b>${name}</b><kbd>${key}</kbd>`;
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); hitPad(id, 0.9); });
    padsEl.appendChild(b);
  }
  function hitPad(id, v) {
    perform('drums', id, v);
    const b = padsEl.querySelector(`[data-pad="${id}"]`); b.classList.add('hit'); clearTimeout(b._t); b._t = setTimeout(() => b.classList.remove('hit'), 120);
  }
  for (const [k, v] of Object.entries(INSTS)) {
    const b = document.createElement('button'); b.dataset.inst = k; b.innerHTML = `${v.icon} ${v.name}`;
    b.addEventListener('click', () => {
      const t = tracks[sel];
      if (t.kind && t.kind !== k) {
        // the selected track already holds another instrument: jump to the first free track
        const free = tracks.findIndex((x) => !x.kind);
        if (free < 0) { toast('🎛️', 'All tracks are in use. Clear one to add a new instrument.', null, 2600); return; }
        surfaceInst = k; sel = -1; select(free);
      } else surfaceInst = k;
      save(); renderSurface(); tracks.forEach((_, i) => paintRow(i));
      if (k === 'mic') ensureMic().then(renderSurface);
    });
    instsEl.appendChild(b);
  }
  function renderSurface() {
    const k = tracks[sel]?.kind || surfaceInst;
    [...instsEl.children].forEach((b) => b.classList.toggle('active', b.dataset.inst === k));
    pianoEl.hidden = !(k === 'keys' || k === 'bass');
    padsEl.hidden = k !== 'drums';
    micEl.hidden = k !== 'mic';
  }

  // ---------- keyboard ----------
  function keys(e) {
    if (e.repeat) return false;
    const k = e.key.toLowerCase();
    if (k === 'r') { toggleRec(sel); return true; }
    const kind = tracks[sel]?.kind || surfaceInst;
    if (kind === 'drums') { const p = PADS.find((x) => x[2] === k); if (p) { hitPad(p[0], e.shiftKey ? 1 : 0.8); return true; } }
    if (/^[1-4]$/.test(k) && kind !== 'drums') { select(Number(k) - 1); return true; }
    return false;
  }

  // ---------- export: record the master output for two loops ----------
  $('lp-export').addEventListener('click', async () => {
    const ac = audio();
    if (!window.MediaRecorder || !ac.createMediaStreamDestination) { toast('⬇', 'Your browser can’t record audio files.', null, 2500); return; }
    if (!tracks.some((t) => (t.kind === 'mic' && t.audio) || (t.kind && t.kind !== 'mic' && t.events.length))) { toast('🎛️', 'Record something first!', null, 2000); return; }
    const dest = ac.createMediaStreamDestination();
    masterNode().connect(dest);
    const type = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'].find((m) => MediaRecorder.isTypeSupported?.(m)) || '';
    const rec = new MediaRecorder(dest.stream, type ? { mimeType: type } : undefined);
    const chunks = []; rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.onstop = () => {
      masterNode().disconnect(dest);
      const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
      a.download = `loop-${st.bpm}bpm.${(rec.mimeType || '').includes('mp4') ? 'm4a' : (rec.mimeType || '').includes('ogg') ? 'ogg' : 'webm'}`;
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      toast('💾', 'Saved your loop!', null, 2000);
      $('lp-export').disabled = false;
    };
    if (recording) finishRec();
    if (!clock.running) start(false);
    // begin at the next loop start, then capture two full passes
    const L = loopLen(); const now = ac.currentTime;
    const next = T0 + Math.ceil((now - T0 + 0.05) / L) * L;
    $('lp-export').disabled = true;
    toast('⏺', `Recording 2 loops (${(L * 2).toFixed(1)} s)…`, null, 2200);
    setTimeout(() => {
      rec.start();
      setTimeout(() => rec.stop(), L * 2 * 1000 + 300);
    }, Math.max(0, (next - now) * 1000));
  });

  // ---------- the loop ring ----------
  const rctx = ring.getContext('2d');
  function sizeRing() {
    const r = ring.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
    ring.width = Math.round(r.width * dpr); ring.height = Math.round(r.height * dpr);
    rctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  new ResizeObserver(sizeRing).observe(ring);
  const playheads = [];
  function frame() {
    requestAnimationFrame(frame);
    if (root.hidden) return;
    const ac = audio();
    const w = ring.clientWidth, h = ring.clientHeight; if (!w) return;
    const cx = w / 2, cy = h / 2, R = Math.min(w, h) / 2 - 12;
    rctx.clearRect(0, 0, w, h);
    const B = loopBeats();
    let frac = -1, counting = false;
    if (clock.running && ac) {
      const now = ac.currentTime - outLat();
      if (now < T0) counting = true; else frac = loopPos(now) / loopLen();
    }
    // track rings
    tracks.forEach((t, i) => {
      const rr = R - 10 - i * 9;
      rctx.beginPath(); rctx.arc(cx, cy, rr, 0, Math.PI * 2);
      const full = t.kind === 'mic' ? !!t.audio : t.events.length > 0;
      rctx.strokeStyle = full ? t.color + (t.muted ? '33' : 'aa') : '#ffffff10'; rctx.lineWidth = 5; rctx.stroke();
    });
    // beat ticks
    for (let b = 0; b < B; b++) {
      const a = (b / B) * Math.PI * 2 - Math.PI / 2;
      const r0 = R - (b % 4 === 0 ? 4 : 0), r1 = R + 6;
      rctx.beginPath(); rctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); rctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      rctx.strokeStyle = b % 4 === 0 ? '#ffffffaa' : '#ffffff44'; rctx.lineWidth = b % 4 === 0 ? 3 : 2; rctx.stroke();
    }
    // progress
    const recCol = '#ff4d6d';
    if (frac >= 0) {
      rctx.beginPath(); rctx.arc(cx, cy, R + 2, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
      rctx.strokeStyle = recording ? recCol : '#ffd166'; rctx.lineWidth = 4; rctx.stroke();
      const a = frac * Math.PI * 2 - Math.PI / 2;
      rctx.beginPath(); rctx.moveTo(cx, cy); rctx.lineTo(cx + Math.cos(a) * (R + 6), cy + Math.sin(a) * (R + 6));
      rctx.strokeStyle = '#ffffff55'; rctx.lineWidth = 1.5; rctx.stroke();
    }
    // centre text
    rctx.textAlign = 'center'; rctx.textBaseline = 'middle';
    let big = '—', smallTxt = `${st.bars} bar${st.bars > 1 ? 's' : ''} · ${st.bpm} bpm`;
    if (counting) { const left = Math.ceil((T0 - (ac.currentTime - outLat())) / beat()); big = String(Math.max(1, left)); smallTxt = 'count-in'; }
    else if (frac >= 0) { const bt = Math.floor(frac * B); big = `${Math.floor(bt / 4) + 1}.${(bt % 4) + 1}`; smallTxt = recording ? '● recording' : `loop ${iterVisual + 1}`; }
    rctx.fillStyle = recording ? recCol : '#fff';
    rctx.font = `700 ${Math.round(R * 0.38)}px Fraunces, serif`; rctx.fillText(big, cx, cy - 6);
    rctx.fillStyle = '#ffffffaa'; rctx.font = '500 13px "Space Grotesk", sans-serif'; rctx.fillText(smallTxt, cx, cy + R * 0.28);
    // lane playheads
    rows.forEach((r, i) => {
      let ph = playheads[i];
      if (!ph) { ph = playheads[i] = document.createElement('b'); ph.className = 'lp-head'; r.canvas.parentElement.appendChild(ph); }
      ph.style.display = frac >= 0 ? 'block' : 'none';
      ph.style.left = `${frac * 100}%`;
    });
    // mic level
    if (!micEl.hidden) levelEl.style.width = `${Math.min(100, lvl * 140)}%`;
  }

  buildTracks();
  renderSurface();
  lockControls();
  requestAnimationFrame(frame);
  return { stop, toggle: () => { audio(); clock.running ? stop() : start(false); }, keys };
}
