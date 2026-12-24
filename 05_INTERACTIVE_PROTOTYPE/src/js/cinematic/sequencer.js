// Presenter narrative control (M7 CP1 refinement; INTEGRATION_CONTRACTS.md §25.7). Pure logic: no DOM, no clock.
//
// "Continuous cinematic experience for the audience, controlled narrative progression for the presenter."
//
// - Gesture detector: one intentional wheel or touch gesture gives one intent (+1 or -1), whatever its speed or
//   length. A gesture ends after a quiet gap; its momentum tail belongs to it and never fires again. A change of
//   direction is a new gesture (a deliberate reversal). Slow drags, fast flicks, long touchpad momentum and a run of
//   mouse-wheel notches each give exactly one intent.
// - Sequence: plays the authored path between two presenter stops over an authored duration (ms), independent of the
//   gesture. It only yields u(t); the director applies u (scroll position stays the page's single source of truth).
//   During a sequence, input in the same direction is ignored (never queued); opposite input reverses to the origin.
//
// Interaction references: controlled section transitions (fullPage.js; the GSAP Observer "animated continuous sections"
// demonstration). Behaviour only: no code, design or library from either is used.

/** Detector constants (CSS px of normalised wheel delta, ms). To be calibrated from a recorded real-touchpad trace. */
export const GESTURE = Object.freeze({ gap: 180, threshold: 30 });
const LINE_PX = 16;

/** Wheel delta in CSS px (deltaMode: 0 pixels, 1 lines, 2 pages). */
export function wheelDelta(e, pageH = 800) {
  const k = e.deltaMode === 1 ? LINE_PX : e.deltaMode === 2 ? pageH : 1;
  return { dy: e.deltaY * k, dx: e.deltaX * k };
}

export function createGestureDetector({ gap = GESTURE.gap, threshold = GESTURE.threshold } = {}) {
  let last = -Infinity, acc = 0, fired = false, dir = 0, samples = 0;
  return {
    /** Feed one sample (dy px, t ms). Returns +1 / -1 when this sample completes a new gesture's intent, else 0. */
    feed(dy, t) {
      const fresh = t - last >= gap;
      last = t; samples++;
      if (!dy) return 0;
      const s = dy > 0 ? 1 : -1;
      if (fresh || s !== dir) { acc = 0; fired = false; dir = s; }
      if (fired) return 0;
      acc += Math.abs(dy);
      if (acc < threshold) return 0;
      fired = true;
      return s;
    },
    /** A gesture that already fired is still arriving (its tail must be swallowed, never passed to the page). */
    live(t) { return fired && t - last < gap; },
    reset() { last = -Infinity; acc = 0; fired = false; dir = 0; },
    get state() { return { acc, fired, dir, last, samples }; }
  };
}

/** Sequence easing (sine in-out): a soft start and a settled arrival, whatever the camera does inside the path. */
export const easeSeq = (t) => 0.5 - Math.cos(Math.PI * Math.min(1, Math.max(0, t))) / 2;

/**
 * Position at time fraction k on a knotted path (M7 CP4 pass-through beats): knots [[k, u, eased], ...] from k 0 to
 * k 1. Each piece keeps its own authored share of the duration; an eased piece is a camera move (soft start, settled
 * arrival), a linear piece is a pass-through hold's slow drift.
 */
export function knotU(knots, k) {
  for (let i = 1; i < knots.length; i++) {
    const [k1, u1, e] = knots[i], [k0, u0] = knots[i - 1];
    if (k <= k1 || i === knots.length - 1) {
      const f = k1 > k0 ? Math.min(1, Math.max(0, (k - k0) / (k1 - k0))) : 1;
      return u0 + (u1 - u0) * (e ? easeSeq(f) : f);
    }
  }
  return knots.at(-1)[1];
}

/**
 * One sequence at a time. start(from, to, dur, now, back, knots): play from -> to in dur ms; `back` is the stop a
 * reversal returns to (the origin); knots (optional): the path through pass-through beats (knotU). at(now) ->
 * { u, k, done }. pause(now) / resume(now): Play/Pause (CP4) freezes the sequence where it is; resuming continues
 * from the same point with the remaining time.
 */
export function createSequence() {
  let run = null;
  return {
    get running() { return !!run; },
    get paused() { return !!run && run.pausedAt != null; },
    get dir() { return run ? Math.sign(run.to - run.from) : 0; },
    get run() { return run ? { ...run } : null; },
    start(from, to, dur, now, back = from, knots = null) { run = { from, to, back, dur: Math.max(0, dur), t0: now, knots, pausedAt: null }; return run; },
    pause(now) { if (run && run.pausedAt == null) run.pausedAt = now; },
    resume(now) { if (run && run.pausedAt != null) { run.t0 += now - run.pausedAt; run.pausedAt = null; } },
    at(now) {
      if (!run) return null;
      const t = run.pausedAt ?? now;
      const k = run.dur > 0 ? Math.min(1, Math.max(0, (t - run.t0) / run.dur)) : 1;
      if (k >= 1) return { u: run.to, k, done: true };
      return { u: run.knots ? knotU(run.knots, k) : run.from + (run.to - run.from) * easeSeq(k), k, done: false };
    },
    end() { const r = run; run = null; return r; }
  };
}

/**
 * Next presenter stop from q in direction d over a sorted stop list (tolerance tol): its index, or -1 past either end.
 * From inside a path, forward goes to the next stop and backward to the previous one (never a double step).
 */
export function nextStop(stops, q, d, tol = 0.03) {
  if (d > 0) { for (let i = 0; i < stops.length; i++) if (stops[i] > q + tol) return i; return -1; }
  for (let i = stops.length - 1; i >= 0; i--) if (stops[i] < q - tol) return i;
  return -1;
}
