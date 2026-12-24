// Ambient clock (M7 CP1). Drives ambient life only: traffic, heat shimmer, air streaks, vibration ripples.
//
// It never advances the narrative: narrative state is a function of the scroll position (timeline.js), and no
// engineering, financial or operational event depends on this clock (Director technical safeguard §4.4).
// It runs only while it is wanted (story on screen, page visible, motion allowed) and calls one callback per frame;
// stopping it freezes ambient life where it is (the time is kept, so resuming does not jump).

export function createAmbient({ onFrame, maxDt = 100 }) {
  let raf = 0, t = 0, last = 0, wanted = false, frames = 0, frozen = false;
  const intervals = [];
  const tick = (now) => {
    raf = 0;
    if (!wanted || document.hidden) { last = 0; return; }
    if (last) { const dt = now - last; intervals.push(dt); if (intervals.length > 600) intervals.shift(); if (!frozen) t += Math.min(dt, maxDt); }
    last = now; frames++;
    onFrame(t, now);
    raf = requestAnimationFrame(tick);
  };
  const onVis = () => { if (!document.hidden && wanted && !raf) raf = requestAnimationFrame(tick); };
  document.addEventListener("visibilitychange", onVis);
  return {
    /** Ambient time in ms (never related to the narrative position). */
    get t() { return t; },
    get running() { return !!raf; },
    get frames() { return frames; },
    /** M7 CP4 Play/Pause: a frozen clock keeps its time (ambient life holds still; frames keep rendering). */
    get frozen() { return frozen; },
    freeze(on) { frozen = !!on; },
    set(on) { wanted = !!on; if (wanted && !raf && !document.hidden) raf = requestAnimationFrame(tick); if (!wanted) { cancelAnimationFrame(raf); raf = 0; last = 0; } },
    /** Recent frame intervals (ms), for performance evidence. */
    intervals: () => intervals.slice(),
    clearIntervals() { intervals.length = 0; },
    destroy() { wanted = false; cancelAnimationFrame(raf); raf = 0; document.removeEventListener("visibilitychange", onVis); }
  };
}
