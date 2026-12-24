// Lifecycle & Customer Support model (M6 CP3). Pure and deterministic: no DOM, no timers, no randomness, no wall clock.
//
// Reuse, no second implementation (contracts §24.10):
//  - timeline(P): reads the shared public financial projection (study period, replacement years, inspection frequency).
//    It does not recalculate a schedule: replacement years are the engine's own (kI < n; none at or after the final year).
//  - tmcRun(): the M5 TMC simulator itself (tmc/sim.js simulate, scenarios.js), run on a private action list, so the
//    Lifecycle case follows M5 operational semantics without changing the TMC section's state.
//  - energyAdvisory(): the engineering engine through its adapter (runEngineering), with the Lab's inputs and presets.
//  - cases: a small reducer for the eight-step support workflow. Human decisions never happen automatically.

import { simulate, STATUS as TMC_STATUS, MODE_LABEL, KIND as TMC_KIND } from "../tmc/sim.js";
import { SCENARIOS, NODES } from "../tmc/scenarios.js";
import { DX, DX_BY_REPLACEMENT, STEPS, STATUS } from "../content/lifecycle.js";

const DXI = Object.fromEntries(DX.map((d) => [d.id, d]));
export const dxDef = (id) => DXI[id] ?? null;

// ------------------------------------------------------------------ timeline (from the projection only)
/** Operational events for the timeline strip. Returns null without a projection (pending/error handled by the caller). */
export function timeline(P) {
  if (!P?.lifecycle) return null;
  const n = P.lifecycle.years, events = [{ id: "install", kind: "install", year: 0 }];
  const lanes = [];
  for (const r of P.replacements ?? []) {
    const dx = DX_BY_REPLACEMENT[r.id] ?? null;
    lanes.push({ id: r.id, kind: "replacement", label: r.label, dx, interval: r.interval_years, years: [...r.years] });
    for (const y of r.years) events.push({ id: `${r.id}@${y}`, kind: "replacement", year: y, replacement: r.id, dx });
  }
  const visits = P.lifecycle.inspection?.visits_per_node_year ?? null;
  // The engine counts recurring costs at the end of years 1..n; the inspection allowance is one of them.
  const inspYears = visits > 0 ? Array.from({ length: n }, (_, i) => i + 1) : [];
  lanes.push({ id: "inspection", kind: "inspection", label: "Inspection", dx: "DX-08", visits, years: inspYears });
  for (const y of inspYears) events.push({ id: `INSP@${y}`, kind: "inspection", year: y, dx: "DX-08" });
  events.push({ id: "end", kind: "end", year: n });
  return { years: n, lanes, events, signature: JSON.stringify([n, lanes.map((l) => [l.id, l.years])]) };
}

// ------------------------------------------------------------------ M5 TMC simulation (reused, private action list)
const SCN = { offline: "offline", impact: "impact", maintenance: "maintenance" };
const scenarioObj = (id) => Object.freeze({ ...SCENARIOS[id], nodes: NODES });
const STEP_MS = 1000;
/** Earliest time >= from at which `type` is available for the incident (advancing through scheduled events). */
function whenAvailable(sc, actions, type, incident, from, states) {
  let t = from;
  for (let i = 0; i < 40; i++) {
    const s = simulate({ scenario: sc, actions, t, states });
    if (s.available.some((a) => a.type === type && a.incident === incident)) return t;
    if (s.nextEventT == null) return null;
    t = Math.max(t + 1, s.nextEventT);
  }
  return null;
}
/**
 * Run a TMC scenario: trigger at t = 0, wait for the TMC gate, then apply the human decisions in order (each at the first
 * time it is valid). Returns the observation (node, last reported state, incident status) and the decision trail.
 */
export function tmcRun(scenarioId, decisions, states) {
  const sc = scenarioObj(SCN[scenarioId]), node = sc.trigger.node;
  let actions = [{ type: "trigger", t: 0 }];
  // first moment the incident reaches the TMC gate
  let t = 0, snap = null, inc = null;
  for (let i = 0; i < 40; i++) {
    snap = simulate({ scenario: sc, actions, t, states });
    inc = snap.incidents.find((x) => x.node === node) ?? null;
    if (inc && snap.gate?.incident === inc.id) break;
    if (snap.nextEventT == null) break;
    t = snap.nextEventT;
  }
  const observed = snap, observedInc = inc;
  const trail = [];
  for (const type of decisions) {
    const at = inc ? whenAvailable(sc, actions, type, inc.id, t + STEP_MS, states) : null;
    if (at == null) { trail.push({ type, ok: false, reason: `not available after ${trail.at(-1)?.type ?? "the alert"}` }); break; }
    actions = [...actions, Object.freeze({ type, incident: inc.id, t: at })];
    t = at;
    snap = simulate({ scenario: sc, actions, t, states });
    inc = snap.incidents.find((x) => x.id === inc.id);
    trail.push({ type, ok: !snap.rejected.length, t: at, status: inc.status, label: TMC_STATUS[inc.status] });
  }
  const n = observed.nodes[node];
  return {
    scenario: sc.id, title: sc.title, node,
    observation: { t: observed.t, link: n.link, reported: n.reported, reportedLabel: MODE_LABEL[n.reported] ?? n.reported, reportedAt: n.reportedAt,
      maintenance: n.maintenance, incident: observedInc?.id ?? null, kind: observedInc?.kind ?? null, kindLabel: TMC_KIND[observedInc?.kind] ?? null,
      status: observedInc?.status ?? null, statusLabel: TMC_STATUS[observedInc?.status] ?? null },
    trail, final: { status: inc?.status ?? null, label: TMC_STATUS[inc?.status] ?? null, t }
  };
}

// ------------------------------------------------------------------ engineering advisory (engine via adapter)
const ENV = ["T_rail", "T_air", "h", "t_sun"];             // the Lab's preset keys (sections/lab.js)
/**
 * Modelled energy balance for the Lab's current inputs and each Lab preset, exactly as the Lab assembles them.
 * advisory: the current scenario if it is in deficit, else the first preset in deficit (marked as an example).
 */
export function energyAdvisory({ eng, file, run, INPUTS, presets, names }) {
  const base = { ...eng.overrides, ...(eng.whatIf ? eng.design : {}) };
  const cur = run(base);
  const rows = presets.map((p) => {
    const ov = { ...base }; for (const k of ENV) ov[k] = file.presets[p].inputs[k] ?? INPUTS[k].default;
    const r = run(ov);
    return { id: p, label: names[p] ?? p, ok: r.ok, E_in: r.ok ? r.outputs.E_in : null, E_out: r.ok ? r.inputs?.E_out ?? null : null, E_net: r.ok ? r.outputs.E_net : null };
  });
  const current = { id: "current", label: "Current Lab scenario", ok: cur.ok, E_in: cur.ok ? cur.outputs.E_in : null, E_out: cur.ok ? cur.inputs?.E_out ?? null : null, E_net: cur.ok ? cur.outputs.E_net : null };
  const deficit = (r) => r.ok && r.E_net < 0;
  // M6 CP4 (defect D1): an invalid current Lab result gives no advisory at all. Offering a preset as an "example"
  // would state that the current scenario is not in deficit, which an invalid result cannot show.
  const pick = !current.ok ? null : deficit(current) ? current : rows.find(deficit) ?? null;
  return { current, rows, advisory: pick, currentInDeficit: deficit(current), example: !!pick && pick !== current, invalid: !current.ok, units: "mWh/day" };
}

// ------------------------------------------------------------------ support cases (reducer)
export const STEP_IDS = STEPS.map(([id]) => id);
const FINAL = new Set(["resolved", "no_action", "deferred", "dismissed", "referred", "withdrawn"]);
export const isFinal = (c) => FINAL.has(c?.status);

/** New case for a diagnostic. ctx: { seq, event?, time, by } (by: "user" | "presenter"). */
export function openCase(dxId, { seq, event = null, time = "", by = "user", observation = "" } = {}) {
  const d = dxDef(dxId); if (!d) throw new Error(`unknown diagnostic ${dxId}`);
  return Object.freeze({
    ref: `SC-${String(seq).padStart(4, "0")}`, dx: d.id, state: d.state, category: d.category, evidence: d.evidence, asset: d.asset,
    event, time, observation: observation || d.symptom, proposed: d.proposed, step: "select", status: "open",
    decision: null, seq: null, demo: 0, outcome: null, resolution: "", log: [{ step: "select", by, text: `Case opened for ${d.id} ${d.title}` }]
  });
}
const put = (c, patch, logEntry) => Object.freeze({ ...c, ...patch, log: logEntry ? [...c.log, logEntry] : c.log });

/** Actions available now (what the interface offers). Each: { type, id?, label } */
export function available(c) {
  if (!c || isFinal(c)) return [];
  const d = dxDef(c.dx);
  switch (c.step) {
    case "select": return [{ type: "continue", label: "Review evidence" }];
    case "review": return [{ type: "continue", label: "Evidence reviewed: identify the asset" }];
    case "identify": return [{ type: "continue", label: "Asset confirmed: review the proposed action" }];
    case "proposal": return [{ type: "continue", label: "Proceed to the decision" }];
    case "decision": return d.decisions.map((x) => ({ type: "decide", id: x.id, label: x.label }));
    case "action": return c.seq && c.demo < c.seq.length ? [{ type: "demo", id: c.seq[c.demo], label: "Next step" }] : [{ type: "record", label: "Record the action taken" }];
    case "record": return [{ type: "record", label: "Record the action taken" }];
    case "close": return d.decisions.find((x) => x.id === c.decision).outcomes.map((o) => ({ type: "close", id: o.id, label: o.label }));
  }
  return [];
}

/** Apply one action. Returns { case, ok, reason }. Invalid actions leave the case unchanged. */
export function apply(c, a, by = "user") {
  const ok = available(c).some((x) => x.type === a.type && (x.id === undefined || x.id === a.id || (x.type === "demo" && a.id === undefined)));   // "demo" without an id: the next step
  if (!ok) return { case: c, ok: false, reason: `${a.type}${a.id ? " " + a.id : ""} is not available at step "${c?.step}" (status ${c?.status})` };
  const d = dxDef(c.dx), i = STEP_IDS.indexOf(c.step);
  switch (a.type) {
    case "continue": {
      const next = STEP_IDS[i + 1];
      return { ok: true, case: put(c, { step: next, status: next === "decision" ? "decision" : "review" }, { step: c.step, by, text: `${STEPS[i][1]} reviewed` }) };
    }
    case "decide": {
      const x = d.decisions.find((y) => y.id === a.id);
      return { ok: true, case: put(c, { step: "action", decision: x.id, seq: x.seq ? [...x.seq] : null, demo: 0, status: x.seq ? "progress" : "decision" },
        { step: "decision", by, text: `Decision: ${x.label}` }) };
    }
    case "demo": return { ok: true, case: put(c, { demo: c.demo + 1 }, { step: "action", by, text: `Demonstration: ${a.id}` }) };
    case "record": return { ok: true, case: put(c, { step: "close", status: "recorded" }, { step: "record", by, text: c.seq ? "Action recorded (simulated)" : "Decision recorded; no maintenance action applies" }) };
    case "close": {
      const o = d.decisions.find((y) => y.id === c.decision).outcomes.find((y) => y.id === a.id);
      return { ok: true, case: put(c, { step: "close", status: o.status, outcome: o.id, resolution: o.resolution, opens: o.opens ?? null }, { step: "close", by, text: `Closed: ${STATUS[o.status]}` }) };
    }
  }
  return { case: c, ok: false, reason: "unknown action" };
}

/** Withdraw an unfinished case (selection changed, schedule changed or reset): recorded truthfully, never as resolved. */
export function withdraw(c, why, by = "user") {
  if (!c || isFinal(c)) return c;
  return put(c, { status: "withdrawn", resolution: `Not completed: ${why}` }, { step: c.step, by, text: `Withdrawn: ${why}` });
}
