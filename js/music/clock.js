// Sample-accurate step clock: schedules audio slightly ahead on the AudioContext
// clock, and fires visual callbacks in sync with what you hear.
import { audio } from '../audio.js';

export class Clock {
  /**
   * @param {object} o
   * @param {() => number} o.interval seconds per step (read every step, so tempo can change live)
   * @param {(step:number, time:number) => void} o.onSchedule play sounds for a step at `time`
   * @param {(step:number) => void} [o.onVisual] update the UI when that step is heard
   * @param {(step:number) => number} [o.swing] extra delay (s) for a step, for swing feel
   */
  constructor(o) {
    Object.assign(this, o);
    this.running = false;
    this.step = 0;
    this.queue = [];
    this._timer = 0;
    this._raf = 0;
  }
  /** Start counting at `fromStep`; that step sounds at audio time `at` (default: right away). */
  start(fromStep = 0, at) {
    const ac = audio(); if (!ac) return;
    this.stop();
    this.running = true;
    this.step = fromStep;
    this.next = at ?? ac.currentTime + 0.08;
    const tick = () => {
      while (this.next < ac.currentTime + 0.12) {
        const sw = this.swing ? this.swing(this.step) : 0;
        this.onSchedule(this.step, this.next + sw);
        this.queue.push({ step: this.step, time: this.next + sw });
        this.next += this.interval(this.step);
        this.step++;
      }
    };
    tick();
    this._timer = setInterval(tick, 25);
    const vis = () => {
      const now = ac.currentTime;
      while (this.queue.length && this.queue[0].time <= now) {
        const q = this.queue.shift();
        this.onVisual && this.onVisual(q.step);
      }
      if (this.running) this._raf = requestAnimationFrame(vis);
    };
    this._raf = requestAnimationFrame(vis);
  }
  stop() {
    this.running = false;
    clearInterval(this._timer);
    cancelAnimationFrame(this._raf);
    this.queue.length = 0;
  }
}

// Stop clocks when the tab is hidden: background timers get throttled and drift.
const all = new Set();
export function register(c) { all.add(c); return c; }
export function stopAll(except) { for (const c of all) if (c !== except && c.running) c.halt ? c.halt() : c.stop(); }
