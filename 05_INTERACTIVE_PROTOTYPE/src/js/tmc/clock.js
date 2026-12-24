// TMC simulation clock (M5 CP1). The only timer in the TMC: one requestAnimationFrame loop, running only while
// playing, while the section is active and while the tab is visible. Every view reads the same time through the
// controller; no view keeps its own timer. Simulation time is in milliseconds from the start of the run.

export const SPEEDS = Object.freeze([0.5, 1, 2, 4]);
const MAX_STEP_MS = 0.25 * 1000;         // a long frame (or a tab returning) never jumps the simulation by more than this

export function createClock({ onFrame, raf = (f) => requestAnimationFrame(f), caf = (i) => cancelAnimationFrame(i) }) {
  let t = 0, playing = false, speed = 1, active = false, visible = typeof document === "undefined" || !document.hidden;
  let id = 0, last = null;
  const running = () => playing && active && visible;
  const loop = (ts) => {
    id = 0;
    if (!running()) { last = null; return; }
    const dt = last == null ? 0 : Math.min(MAX_STEP_MS, Math.max(0, ts - last));
    last = ts;
    t += dt * speed;
    onFrame(t);                     // the controller may seek (gate hold) or pause from inside
    if (running() && !id) id = raf(loop);
  };
  const kick = () => { if (running() && !id) { last = null; id = raf(loop); } };
  const halt = () => { if (id) caf(id); id = 0; last = null; };
  const onVis = () => { visible = !document.hidden; visible ? kick() : halt(); };
  if (typeof document !== "undefined") document.addEventListener("visibilitychange", onVis);
  return {
    get t() { return t; },
    get playing() { return playing; },
    get speed() { return speed; },
    get running() { return running(); },
    play() { playing = true; kick(); },
    pause() { playing = false; halt(); },
    seek(ms) { t = Math.max(0, ms); last = null; },
    setSpeed(s) { if (SPEEDS.includes(s)) speed = s; },
    setActive(on) { active = !!on; active ? kick() : halt(); },
    dispose() { halt(); if (typeof document !== "undefined") document.removeEventListener("visibilitychange", onVis); }
  };
}
