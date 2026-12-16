// The Practice Room: tab routing and shared keyboard shortcuts.
import { initSky } from '../skybg.js';
import { audio, setMuted } from '../audio.js';
import { initMetronome } from './metronome.js';
import { initTuner } from './tuner.js';
import { initExplorer } from './explorer.js';
import { initProgression } from './progression.js';
import { initDrums } from './drums.js';
import { initEar } from './ear.js';
import { initLooper } from './looper.js';
import { initSight } from './sight.js';
import { initSong } from './song.js';
import { initRhythm } from './rhythm.js';
import { initCircle } from './circle.js';
import { initGuitar } from './guitar.js';
import { initTranspose } from './transpose.js';
import { initToolbox } from './toolbox.js';
import { initMelody } from './melody.js';
import { initFretQuiz } from './fretquiz.js';
import { initSing } from './sing.js';
import { initSpectrum } from './spectrum.js';
import { initLog, trackUsage } from './log.js';
import { initChordId } from './chordid.js';
import { initScaleFinder } from './scalefinder.js';
import { initPoly } from './poly.js';
import { initDrone } from './drone.js';
import { initSynthKb } from './synthkb.js';
import { initPlayer } from './player.js';
import { initJam } from './jam.js';
import { initQuiz } from './quiz.js';
import { initRoutine } from './routine.js';

initSky();
setMuted(false); // the main site's mute toggle shouldn't silence the instruments here

const tools = {};
const safe = (name, fn) => { try { tools[name] = fn(); } catch (err) { console.error(`[practice room] ${name} failed`, err); } };
safe('metronome', initMetronome);
safe('tuner', initTuner);
safe('explorer', initExplorer);
safe('progression', initProgression);
safe('drums', initDrums);
safe('ear', initEar);
safe('looper', initLooper);
safe('sight', initSight);
safe('song', initSong);
safe('rhythm', initRhythm);
safe('circle', initCircle);
safe('guitar', initGuitar);
safe('transpose', initTranspose);
safe('toolbox', initToolbox);
safe('melody', initMelody);
safe('fretboard', initFretQuiz);
safe('sing', initSing);
safe('spectrum', initSpectrum);
safe('log', initLog);
safe('chordid', initChordId);
safe('scales', initScaleFinder);
safe('poly', initPoly);
safe('drone', initDrone);
safe('synth', initSynthKb);
safe('player', initPlayer);
safe('jam', initJam);
safe('quiz', initQuiz);
safe('routine', initRoutine);

const tabs = [...document.querySelectorAll('.mp-tabs a')];
const panels = [...document.querySelectorAll('.tool')];
let active = null;

function show(name) {
  if (!tools[name] && !document.getElementById(`tool-${name}`)) name = 'metronome';
  if (active && active !== name) {
    // Stop whatever was playing in the tool we're leaving — except the metronome,
    // which is handy to keep running while you use the other tools.
    if (active !== 'metronome' && active !== 'drone') tools[active]?.stop?.();
  }
  active = name;
  panels.forEach((p) => { p.hidden = p.dataset.tool !== name; });
  tabs.forEach((t) => {
    const on = t.dataset.tab === name;
    t.classList.toggle('active', on);
    t.setAttribute('aria-selected', String(on));
  });
  // keep the active tab visible in the scrolling tab strip on phones
  tabs.find((t) => t.dataset.tab === name)?.scrollIntoView({ block: 'nearest', inline: 'center' });
  tools[name]?.refresh?.();
  document.title = `${tabs.find((t) => t.dataset.tab === name)?.textContent.trim().replace(/^\S+\s*/, '') || 'Music'} · The Practice Room`;
}
window.addEventListener('hashchange', () => show(location.hash.slice(1)));
show(location.hash.slice(1) || 'metronome');

// Browsers only allow sound after a user gesture: wake the audio engine on the first one.
window.addEventListener('pointerdown', () => audio(), { once: true });

window.addEventListener('keydown', (e) => {
  if (e.target.closest('input[type=number], input[type=text], select, textarea')) return;
  if ((e.metaKey || e.ctrlKey) && (e.key === 'z' || e.key === 'Z')) { if (tools[active]?.keys?.(e)) e.preventDefault(); return; }
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === ' ' && !e.target.closest('button')) {
    e.preventDefault();
    audio();
    tools[active]?.toggle?.();
    return;
  }
  if (tools[active]?.keys?.(e)) e.preventDefault();
});

// Hidden tabs throttle timers, which would make the clocks drift; stop cleanly instead.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) for (const [name, t] of Object.entries(tools)) if (!['tuner', 'player', 'drone'].includes(name)) t?.stop?.();
});

// Count minutes spent in each tool for the Practice Log (only while the page is visible).
// (a running Practice Routine logs its own time, so don't count it twice)
setInterval(() => { if (!document.hidden && active && !tools.routine?.running?.()) trackUsage(active, 5); }, 5000);

// While a routine runs, show its countdown in a corner pill on every other tab.
const pill = document.getElementById('rt-pill');
setInterval(() => {
  const on = tools.routine?.running?.() && active !== 'routine';
  pill.hidden = !on;
  if (on) pill.textContent = `⏱ ${tools.routine.summary()}`;
}, 500);
