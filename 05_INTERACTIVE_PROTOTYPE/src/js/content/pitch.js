// Presentation sequence (M7 CP4; replaces the M3 nine-section sequence). Presentation Mode is Arrival plus the
// eight-act cinematic story only (Director, CP4 4.9); the functional sections belong to Explore Mode.
// Allocations are the Director's indicative rehearsal timings in seconds: never automatic advancement deadlines.

export const PITCH_STATUS = "Indicative rehearsal allocations; the presenter controls every step";

/** The only sections Presentation Mode shows, in order. */
export const PRESENT_SECTIONS = Object.freeze(["arrival", "story"]);

/** Arrival and the eight acts with their indicative time (s). */
export const PITCH = Object.freeze([
  { id: "arrival", s: 30 }, { id: "I", s: 45 }, { id: "II", s: 45 }, { id: "III", s: 70 }, { id: "IV", s: 45 },
  { id: "V", s: 40 }, { id: "VI", s: 100 }, { id: "VII", s: 65 }, { id: "VIII", s: 40 }
].map(Object.freeze));

/** The presentation slot: 12:00, per the rubric (Director, M8, 24 Dec 2026). The act timings above are unchanged and total 8:00. */
export const PITCH_TOTAL_S = 720;

/** Time in the slot not given to an act (s), e.g. for a short Explore segment. */
export const PITCH_UNALLOCATED_S = PITCH_TOTAL_S - PITCH.reduce((t, p) => t + p.s, 0);

export const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
