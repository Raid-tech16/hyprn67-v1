// Story track (M7 CP1): pure functions of the scroll position u (fr). No DOM, no clock.
//
// A beat = continuous transition [start, holdStart) + major hold [holdStart, start + span). The presenter stepper moves
// between major holds only; sub-beats live inside the transition and flow with scroll (Director amendment).

export const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);          // cubic in-out
export const easeOut = (t) => 1 - (1 - t) ** 3;
/** 0 before a, 1 after b, linear between. */
export const ramp = (u, a, b) => clamp01((u - a) / (b - a));
/** Rises a->b, holds, falls c->d. */
export const window4 = (u, a, b, c, d) => Math.min(ramp(u, a, b), 1 - ramp(u, c, d));

/** Piecewise-linear map through monotonic points [[x, y], ...], clamped at both ends (CP3: story u <-> simulation ms). */
export function piecewise(pts, x) {
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) { const [a, p] = pts[i - 1], [b, q] = pts[i]; return b === a ? q : p + ((x - a) / (b - a)) * (q - p); }
  return pts[pts.length - 1][1];
}
/** The inverse of piecewise() for strictly increasing y (the earliest x at which y is reached). */
export const inverse = (pts, y) => piecewise(pts.map(([a, b]) => [b, a]), y);

/** Build the track from the beat list. */
export function buildTrack(beats, { hold = 0.25, end } = {}) {
  const list = beats.map((b, i) => Object.freeze({ ...b, index: i, holdStart: b.start + b.span - hold, end: b.start + b.span }));
  for (let i = 1; i < list.length; i++) if (Math.abs(list[i].start - list[i - 1].end) > 1e-9) throw new Error(`Track gap before ${list[i].id}`);
  const total = end ?? list.at(-1).end;
  /** The beat at u (the last beat for u past the end, the first before the start). */
  function beatAt(u) {
    for (const b of list) if (u < b.end) return b;
    return list.at(-1);
  }
  /** Where u is: beat, local progress 0..1 across the beat, phase (lead|transition|hold|outro). */
  function locate(u) {
    if (u < 0) return { beat: list[0], t: 0, phase: "lead", u };
    if (u >= list.at(-1).end) return { beat: list.at(-1), t: 1, phase: "outro", u };
    const b = beatAt(u);
    return { beat: b, t: (u - b.start) / b.span, phase: u >= b.holdStart ? "hold" : "transition", u };
  }
  /** The position the stepper lands on for a beat: just inside its hold plateau. */
  const stop = (b) => b.holdStart + 0.04;
  /** Index of the major hold the presenter is "at" (the last hold whose stop is at or before u + tolerance). -1 before the first. */
  function holdIndex(u, tol = 0.06) {
    let k = -1;
    for (const b of list) if (stop(b) <= u + tol) k = b.index;
    return k;
  }
  /** Next (delta 1) or previous (delta -1) stop from u; null past either end (the caller leaves the story). */
  function step(u, delta) {
    const k = holdIndex(u);
    const atStop = k >= 0 && Math.abs(stop(list[k]) - u) <= 0.06;
    const j = delta > 0 ? k + 1 : atStop ? k - 1 : k;
    return j >= 0 && j < list.length ? list[j] : null;
  }
  return Object.freeze({ beats: list, total, beatAt, locate, stop, holdIndex, step, byId: new Map(list.map((b) => [b.id, b])) });
}
