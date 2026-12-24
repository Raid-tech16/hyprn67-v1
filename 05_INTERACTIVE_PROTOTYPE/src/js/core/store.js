// Shared state (M3 CP1). One small observable store, sliced by owner.
// Inputs live here; engine outputs never do: they are recomputed from inputs by the engines
// (no competing source of truth). See INTEGRATION_CONTRACTS.md §3.
//
// Linked slices (changes propagate between modules): product, engineering, finance.
// Independent slices (own timelines, never driven by the others): tmc, cinematic.

export const INITIAL_STATE = Object.freeze({
  ui: { mode: "explore", activeSection: null, reducedMotion: false, webgl: "unknown" },
  product: { selectedComponentId: null, variant: "balanced", ledState: "off" },   // linked: Explorer, Lab, Lifecycle
  // partial engine inputs; validated by the engine, not here. M4 CP2: scenario overrides (environment, system,
  // advanced) and design what-if overrides are kept apart; design overrides apply only while whatIf is on.
  // focus: { id, topic } set by the Product Explorer's "Analyse in Engineering Lab".
  engineering: { overrides: {}, design: {}, whatIf: false, focus: null },
  // partial cp2_inputs (unknown keys rejected by the engine); view: perspective; decision: the user's session-only record (M6)
  finance: { overrides: {}, view: "manufacturer", decision: null },
  // independent simulation timeline (M5 CP1, contracts §20): inputs only. The operational state is reduced from
  // scenario + actions at the clock's time by js/tmc/sim.js and is never stored. timeline: idle|playing|paused|held.
  tmc: { timeline: "idle", scenario: "impact", actions: [], speed: 1, selectedNode: "N-006", selectedIncident: null },
  cinematic: { playback: "stopped" } // independent playback (M7)
});

const shallowEqual = (a, b) => {
  if (a === b) return true;
  const ka = Object.keys(a), kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => Object.is(a[k], b[k]));
};

export function createStore(initial = INITIAL_STATE) {
  let state = structuredClone(initial);
  const subs = new Set();
  return {
    get: () => state,
    /** Merge a patch into one slice. Unknown slices are a programming error. Notifies only on change. */
    set(slice, patch) {
      if (!(slice in state)) throw new Error(`Unknown state slice "${slice}"`);
      const prev = state[slice];
      const next = { ...prev, ...patch };
      if (shallowEqual(prev, next)) return false;
      state = { ...state, [slice]: next };
      for (const fn of subs) fn(state, slice, prev);
      return true;
    },
    /** fn(state, changedSlice, previousSliceValue); returns an unsubscribe function. */
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
    reset(slice) { this.set(slice, structuredClone(initial[slice])); }
  };
}
