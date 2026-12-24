// Named-state controller contract and story handovers (M7 CP1; contract §25; decision record §4).
//
// Contract (every functional section, through an adapter):
//   states()                 [{ id, kind: "view" | "input" | "guided-case" | "run", label }]
//   enter(id, { by })        apply a named state (view or input kinds only from the story)
//   capture()                keyed state: { "<key>": value } (section-local view keys and the store keys it touches)
//   apply(values)            set keyed values (used only by restoration)
//   current()                the id of the named state on show, or null
//
// Handover manager (story isolation):
//   handover(section, state, { by, signal }) -> { status: ready | stale | cancelled | unavailable | error, checkpoint }
//   restore(checkpoint, { by })              -> { status: restored | stale | error, restored: [keys], kept: [keys] }
//
// Rules (tested in T49):
//   - capture before change; a checkpoint keeps, per key changed by the handover, { before, after };
//   - one open checkpoint per section, owned by the token that opened it; only that token restores it;
//   - a second handover to a section with an open checkpoint merges into it: newly changed keys take their
//     pre-handover value as base; keys the user changed since the first handover take the user's value as base;
//   - a repeated handover to the state already shown changes nothing and opens nothing;
//   - a pending handover (section not mounted yet) that is aborted or superseded applies nothing;
//   - restoration is a per-key three-way merge: a key still equal to what the handover set is restored; a key the
//     user changed since is kept (reported as a conflict); keys the handover did not change are never touched;
//   - the story never enters a decision: kinds "guided-case" and "run" are unavailable to handovers, and no adapter
//     writes finance.decision, a Lifecycle case or a TMC action.

const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
const clone = (v) => (v === undefined ? undefined : structuredClone(v));
const ENTERABLE = new Set(["view", "input"]);

/** Store slice keys as capture entries: "store:<slice>.<key>". */
function storeKeys(store, slice, keys) {
  const s = store.get()[slice];
  return Object.fromEntries(keys.map((k) => [`store:${slice}.${k}`, clone(s[k])]));
}
function applyStore(store, values) {
  const by = {};
  for (const [k, v] of Object.entries(values)) {
    const m = /^store:(\w+)\.(\w+)$/.exec(k); if (!m) continue;
    (by[m[1]] ??= {})[m[2]] = clone(v);
  }
  for (const [slice, patch] of Object.entries(by)) store.set(slice, patch);
}

// ------------------------------------------------------------------ adapters over the existing section APIs
const XP_VIEWS = ["overview", "front", "pod", "rear", "top"];          // the Explorer's camera presets (explorer.js VIEWS)

/** Adapter for one mounted section instance. Returns null for a section without a controller. */
export function adapterFor(id, inst, { store, el }) {
  if (!inst) return null;
  if (id === "explorer") {
    if (typeof inst.enter !== "function") return null;
    return {
      states: () => XP_VIEWS.map((v) => ({ id: `xp-${v}`, kind: "view", label: v })),
      enter: (sid) => inst.enter(sid),
      current: () => inst.currentState(),
      capture: () => ({ ...inst.captureView(), ...storeKeys(store, "product", ["selectedComponentId", "ledState"]) }),
      apply: (v) => { applyStore(store, v); inst.applyView(v); }
    };
  }
  if (id === "lab") {
    let presets = null;
    return {
      states: () => [
        ...["thermal", "energy", "storage", "optical", "checks"].map((t) => ({ id: `lab-tab:${t}`, kind: "view", label: t })),
        ...["target_breeze", "dead_still", "slipstream", "monsoon"].map((p) => ({ id: `lab-preset:${p}`, kind: "input", label: p }))
      ],
      async enter(sid) {
        const [k, v] = sid.split(":");
        if (k === "lab-tab") { inst.showTab(v); return; }
        presets ??= (await (await import("../integration/engineering.js")).presetFile()).presets;
        const { INPUTS } = await import("../integration/engineering.js");
        const next = { ...store.get().engineering.overrides };
        for (const [key, val] of Object.entries(presets[v]?.inputs ?? {})) { if (Object.is(val, INPUTS[key]?.default)) delete next[key]; else next[key] = val; }
        store.set("engineering", { overrides: next });
      },
      current: () => `lab-tab:${inst.inspect().activeTab}`,
      capture: () => ({ "lab.tab": inst.inspect().activeTab, ...storeKeys(store, "engineering", ["overrides", "design", "whatIf"]) }),
      apply: (v) => { applyStore(store, v); if ("lab.tab" in v) inst.showTab(v["lab.tab"]); }
    };
  }
  if (id === "costing" || id === "commercial") {
    const root = el.querySelector(id === "costing" ? "[data-costing]" : "[data-commercial]");
    const viewOf = () => (id === "costing" ? inst.inspect().perspective : inst.inspect().view);
    const setV = (v) => (id === "costing" ? inst.setPerspective(v) : inst.setView(v));
    return {
      states: () => inst.states().map((s) => ({ id: s.id, kind: "view", label: s.label ?? s.id })),
      enter: (sid) => { inst.showState(sid); },
      current: () => root?.dataset.vizState ?? null,
      capture: () => ({ [`${id}.view`]: viewOf(), [`${id}.state`]: root?.dataset.vizState ?? null, ...(id === "costing" ? storeKeys(store, "finance", ["view"]) : {}) }),
      apply: (v) => {
        applyStore(store, v);
        const st = v[`${id}.state`], vw = v[`${id}.view`];
        if (st) inst.showState(st);
        else if (st === null && `${id}.state` in v && root) {          // no named state was on show: clear its marks
          delete root.dataset.vizState;
          for (const b of root.querySelectorAll("[data-focus]")) b.removeAttribute("data-focus");
          for (const b of root.querySelectorAll('[data-state-id][aria-current="true"]')) b.setAttribute("aria-current", "false");
        }
        if (vw) setV(vw);
      }
    };
  }
  if (id === "lifecycle") {
    // Overview, timeline and support log are views. The dx-* states open a case (presenter-labelled in the support log):
    // classified guided-case, so the story cannot enter them (decision provenance, record §4.2).
    return {
      states: () => inst.states().map((s) => ({ id: s.id, kind: s.id.startsWith("dx-") ? "guided-case" : "view", label: s.label ?? s.id })),
      enter: (sid) => { inst.showState(sid); },
      current: () => null,
      capture: () => ({ "lifecycle.cases": inst.cases().length, "lifecycle.active": inst.inspect().active?.id ?? null }),
      apply: () => {}
    };
  }
  if (id === "tmc") {
    // Scenario changes reset an operator's recorded run: classified "run" (CP3 private runs), not enterable from the story.
    // CP3: tmc-node:<id> is a view state (the node inspector's selection only); it never touches the scenario, the
    // operator's actions or the timeline, and restoration writes back nothing but the selection.
    const nodeIds = () => Object.keys(inst.inspect().snapshot?.nodes ?? {});   // the section's own corridor
    const VIEW_KEYS = new Set(["store:tmc.selectedNode"]);
    const canSelect = typeof inst.selectNode === "function";
    return {
      states: () => [
        ...["impact", "maintenance", "offline"].map((s) => ({ id: `tmc-scenario:${s}`, kind: "run", label: s })),
        ...(canSelect ? nodeIds().map((n) => ({ id: `tmc-node:${n}`, kind: "view", label: n })) : [])
      ],
      enter: (sid) => { const [k, n] = sid.split(":"); if (k === "tmc-node" && canSelect && nodeIds().includes(n)) inst.selectNode(n); },
      current: () => `tmc-node:${store.get().tmc.selectedNode}`,
      capture: () => ({ "tmc.t": inst.inspect().t, ...storeKeys(store, "tmc", ["scenario", "actions", "selectedNode", "selectedIncident", "speed"]) }),
      apply: (v) => { const sel = v["store:tmc.selectedNode"]; if (Object.keys(v).every((k) => VIEW_KEYS.has(k)) && canSelect && sel != null) inst.selectNode(sel); }
    };
  }
  return null;
}

// ------------------------------------------------------------------ handover manager
export function createHandovers({ store, sections, adapters = adapterFor, now = () => performance.now() }) {
  const open = new Map();          // section -> checkpoint
  const log = [];                  // provenance: { seq, at, by, kind, section, state, action, keys }
  let seq = 0, tok = 0;
  const latest = new Map();        // section -> newest handover token (latest wins)
  const record = (e) => { log.push(Object.freeze({ seq: ++seq, at: Math.round(now()), ...e })); };

  async function adapter(section) {
    const s = sections.byId?.get(section);
    if (!s) return null;
    const inst = await sections.whenMounted(section);
    return adapters(section, inst, { store, el: s.el });
  }

  async function handover(section, state, { by = "presenter", signal } = {}) {
    const my = ++tok; latest.set(section, my);
    const a = await adapter(section);
    if (signal?.aborted) { record({ by, kind: null, section, state, action: "cancelled", keys: [] }); return { status: "cancelled" }; }
    if (latest.get(section) !== my) { record({ by, kind: null, section, state, action: "stale", keys: [] }); return { status: "stale" }; }
    if (!a) return { status: "unavailable", reason: "section has no controller" };
    const def = a.states().find((s) => s.id === state);
    if (!def) return { status: "unavailable", reason: `unknown state ${state}` };
    if (!ENTERABLE.has(def.kind)) { record({ by, kind: def.kind, section, state, action: "refused", keys: [] }); return { status: "unavailable", reason: `${def.kind} states are not enterable from the story (decision provenance)` }; }
    try {
      const pre = a.capture();
      await a.enter(state, { by });
      if (signal?.aborted || latest.get(section) !== my) {           // cancelled while applying: roll back what changed
        const post = a.capture(), back = {};
        for (const k of Object.keys(post)) if (!same(post[k], pre[k])) back[k] = pre[k];
        if (Object.keys(back).length) a.apply(back);
        record({ by, kind: def.kind, section, state, action: signal?.aborted ? "cancelled" : "stale", keys: Object.keys(back) });
        return { status: signal?.aborted ? "cancelled" : "stale" };
      }
      const post = a.capture();
      const changed = Object.keys(post).filter((k) => !same(post[k], pre[k]));
      let cp = open.get(section);
      if (!cp && !changed.length) { record({ by, kind: def.kind, section, state, action: "unchanged", keys: [] }); return { status: "ready", checkpoint: null }; }
      if (!cp) { cp = { id: `cp-${my}`, owner: my, section, state, keys: {}, opened: now(), merged: 0 }; open.set(section, cp); }
      else { cp.owner = my; cp.state = state; cp.merged++; }
      for (const k of Object.keys(post)) {
        const prior = cp.keys[k];
        if (prior) {
          // the user changed this key since the last handover: their value becomes the base to return to
          if (!same(pre[k], prior.after)) prior.before = clone(pre[k]);
          prior.after = clone(post[k]);
        } else if (changed.includes(k)) cp.keys[k] = { before: clone(pre[k]), after: clone(post[k]) };
      }
      record({ by, kind: def.kind, section, state, action: cp.merged ? "handover (merged)" : "handover", keys: changed });
      return { status: "ready", checkpoint: Object.freeze({ id: cp.id, owner: my, section }) };
    } catch (e) {
      record({ by, kind: def.kind, section, state, action: "error", keys: [] });
      return { status: "error", error: e };
    }
  }

  async function restore(ref, { by = "presenter" } = {}) {
    const cp = ref && open.get(ref.section);
    if (!cp || cp.id !== ref.id || cp.owner !== ref.owner) return { status: "stale", restored: [], kept: [] };
    const a = await adapter(cp.section);
    if (!a) return { status: "error", restored: [], kept: [] };
    const now_ = a.capture(), back = {}, restored = [], kept = [];
    for (const [k, { before, after }] of Object.entries(cp.keys)) {
      if (same(now_[k], after)) { back[k] = before; restored.push(k); } else kept.push(k);
    }
    if (restored.length) a.apply(back);
    open.delete(cp.section);
    record({ by, kind: "restore", section: cp.section, state: cp.state, action: kept.length ? "restored (user changes kept)" : "restored", keys: restored, kept });
    return { status: "restored", restored, kept };
  }

  return {
    handover, restore,
    /** Open checkpoint for a section (read-only view), or null. */
    checkpoint: (section) => { const c = open.get(section); return c ? Object.freeze({ id: c.id, owner: c.owner, section, state: c.state, keys: Object.keys(c.keys) }) : null; },
    /** Drop a checkpoint without restoring (the visitor chose to keep the section as it is). */
    release(ref) { const c = ref && open.get(ref.section); if (c && c.id === ref.id) { open.delete(ref.section); record({ by: "visitor", kind: "release", section: c.section, state: c.state, action: "kept as is", keys: [] }); return true; } return false; },
    log: () => log.slice(),
    adapter
  };
}
