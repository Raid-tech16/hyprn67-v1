// TMC operational simulation (M5 CP1). Pure and deterministic: no DOM, no timers, no randomness, no wall clock.
//
//   snapshot = simulate({ scenario, actions, t, states })
//
// The authoritative operational state at simulation time t is reduced from the scenario baseline and the ordered
// list of recorded actions (demonstration triggers, field actions and operator decisions), every time, from t = 0.
// Seeking, replay and playing straight through therefore give the same state and the same event order.
//
// Operating-mode decisions come from the frozen engine (04_ENGINEERING_ENGINE/src/states.js), injected as `states`
// through the website adapter (integration/engineering.js). This module adds no threshold, formula or engine constant.
// Kept apart, per node (Director amendment E):
//   link      online | overdue | offline       (what the TMC can see of the node's connectivity)
//   mode      engine mode or propagated_warning (the node's local simulated state)
//   reported  the last mode the TMC received   (frozen while the node is offline)
//   maintenance, pending                        (maintenance flag; impact awaiting TMC verification)
// Incidents have their own lifecycle; human decisions (acknowledge, verify/confirm, dismiss, dispatch, clear) never
// happen automatically. Simulated field progress (propagation, notification, arrival on scene, withdrawal of warnings)
// follows the illustrative scenario timings.

export const EVIDENCE = "Simulated";
// Internal only, never displayed (Director decision D4, E01 open): the synthetic impact passed to the engine is
// expressed relative to the engine's own threshold so that it is "threshold exceeded" by construction.
const SYNTHETIC_EXCEEDANCE = 1.5;

export const STATUS = Object.freeze({
  detected: "Detected locally (TMC not yet notified)",
  notified: "Awaiting acknowledgement",
  pending_tmc_verification: "Pending TMC verification",
  under_review: "Under review",
  acknowledged: "Acknowledged",
  verified: "Verified by operator",
  dispatched: "Response dispatched (simulated)",
  on_scene: "Unit on scene (simulated)",
  recovering: "Recovering",
  dismissed: "Dismissed by operator",
  closed: "Closed",
  undelivered: "Not received by the TMC"
});
export const KIND = Object.freeze({
  impact: "Guardrail impact: automatic local warning",
  impact_during_maintenance: "Impact during maintenance: local alarm suppressed",
  node_offline: "Node not reporting"
});
export const MODE_LABEL = Object.freeze({
  standby_day: "Standby (day, LEDs off)",
  normal_night: "Normal (night, white)",
  maintenance: "Maintenance (amber)",
  emergency: "Emergency (red)",
  propagated_warning: "Upstream warning (red)"
});
const OPEN = new Set(["detected", "notified", "pending_tmc_verification", "under_review", "acknowledged", "verified", "dispatched", "on_scene", "recovering"]);
const GATE = new Set(["notified", "pending_tmc_verification", "under_review", "acknowledged", "verified", "on_scene"]);
export const ACTION_TYPES = Object.freeze(["trigger", "daylight", "maintenance", "acknowledge", "verify", "dismiss", "dispatch", "clear"]);
export const OPERATOR_DECISIONS = Object.freeze(["acknowledge", "verify", "dismiss", "dispatch", "clear"]);

const isOpen = (inc) => OPEN.has(inc.status);
const pad = (n) => String(n).padStart(3, "0");

/** Initial state for a scenario (deterministic). */
function initial(scenario, states) {
  const nodes = {};
  for (const n of scenario.nodes) {
    const maintenance = scenario.baseline.maintenance.includes(n.id);
    const mode = baseMode(states, scenario.baseline.isDark, maintenance);
    nodes[n.id] = { id: n.id, pos: n.pos, link: "online", silentSince: null, mode, reported: mode, reportedAt: 0,
      maintenance, pending: false, activation: null, warningFrom: null, corridorWarning: null, incident: null };
  }
  return { isDark: scenario.baseline.isDark, nodes, incidents: [], triggered: false, events: [], rejected: [], engineWarnings: [] };
}

function baseMode(states, isDark, maintenanceActive) {
  const r = states.operatingMode({ isDark, maintenanceActive, impactG: 0 });
  if (!r.ok) throw new Error(`engine operatingMode failed: ${r.errors.join("; ")}`);
  return r.mode;
}

/** Is `a` valid now? Returns null when valid, else the reason. Shared by the reducer and the controls. */
export function invalidReason(S, a, scenario) {
  const inc = a.incident ? S.incidents.find((i) => i.id === a.incident) : null;
  const node = a.node ? S.nodes[a.node] : null;
  switch (a.type) {
    case "trigger": return S.triggered ? "the scenario event has already been triggered in this run" : null;
    case "daylight": return typeof a.dark === "boolean" ? null : "dark must be true or false";
    case "maintenance": {
      if (!node) return "unknown node";
      if (typeof a.on !== "boolean") return "on must be true or false";
      if (node.maintenance === a.on) return a.on ? "node is already in maintenance" : "node is not in maintenance";
      if (node.link !== "online") return "node is not reporting; maintenance cannot be set remotely in this simulation";
      if (node.incident || node.pending || node.corridorWarning || node.mode === "emergency" || node.mode === "propagated_warning") return "node has an active event or corridor warning";
      return null;
    }
  }
  if (!inc) return "unknown incident";
  const s = inc.status;
  switch (a.type) {
    case "acknowledge": return s === "notified" || s === "pending_tmc_verification" ? null : `cannot acknowledge in status "${s}"`;
    case "verify": return inc.kind !== "node_offline" && s === "under_review" ? null : `cannot verify in status "${s}"`;
    case "dismiss": return inc.kind !== "node_offline" && s === "under_review" ? null : `cannot dismiss in status "${s}"`;
    case "dispatch": return (inc.kind === "node_offline" ? s === "acknowledged" : s === "verified") ? null : `cannot dispatch in status "${s}"`;
    case "clear": return s === "on_scene" ? null : `cannot clear in status "${s}"`;
  }
  return `unknown action "${a.type}"`;
}

/**
 * Reduce the scenario to time t.
 * @param {{scenario:object, actions:object[], t:number, states:object}} p  scenario must carry nodes (scenarios.js NODES)
 * @returns snapshot (plain data, safe to read; do not mutate)
 */
export function simulate({ scenario, actions = [], t, states }) {
  const cfg = scenario.config;
  const S = initial(scenario, states);
  const queue = [];
  let seq = 0;
  const schedule = (at, kind, data = {}) => queue.push({ t: at, prio: 0, seq: seq++, kind, ...data });
  actions.forEach((a, i) => queue.push({ t: a.t, prio: 1, seq: 1e6 + i, kind: "action", action: a }));
  const log = (at, source, text, extra = {}) => S.events.push({ t: at, n: S.events.length, source, text, tmc: source !== "scenario" && !extra.hidden, ...extra });
  const order = (a, b) => a.t - b.t || a.prio - b.prio || a.seq - b.seq;
  const upstream = (from) => {
    const o = S.nodes[from].pos, out = [];
    for (let k = 1; k <= cfg.propagationExtent; k++) {
      const p = o - k * cfg.trafficDirection;
      const n = scenario.nodes.find((x) => x.pos === p);
      if (n) out.push(n.id);
    }
    return out;
  };
  const report = (n, at) => { if (n.link !== "offline") { n.reported = n.mode; n.reportedAt = at; } };
  const setStatus = (inc, status, at) => { inc.status = status; inc.history.push({ t: at, status }); };

  while (queue.length) {
    queue.sort(order);
    if (queue[0].t > t) break;
    const e = queue.shift();
    const at = e.t;
    if (e.kind === "action") { applyAction(e.action, at); continue; }
    const inc = e.incident ? S.incidents.find((i) => i.id === e.incident) : null;
    const node = e.node ? S.nodes[e.node] : null;
    switch (e.kind) {
      case "propagate": {
        if (!inc || !isOpen(inc) || inc.status === "recovering") break;
        if (node.link === "offline") { log(at, "scenario", `${node.id} did not receive the propagated warning (node offline in this simulation)`, { node: node.id }); break; }
        // The incoming corridor warning is recorded on every receiving node, separately from its operating mode.
        // Maintenance policy (Director, CP1 closeout, Assumed simulation policy, not validated hardware behaviour):
        // a maintenance node keeps its local amber indication; the warning stays represented here and propagation
        // to the other eligible nodes is scheduled independently, so maintenance never interrupts it.
        node.corridorWarning = { from: inc.node, incident: inc.id, since: at };
        if (node.maintenance && cfg.cascadeIntoMaintenance === "hold_amber") {
          inc.propagated.push(node.id);
          log(at, "node", `${node.id} is in maintenance: corridor warning from ${inc.node} received and recorded; local indication stays amber (Assumed policy; LED priority unresolved)`, { node: node.id, incident: inc.id });
          break;
        }
        if (node.mode !== "emergency") { node.mode = "propagated_warning"; node.warningFrom = inc.node; report(node, at); }
        inc.propagated.push(node.id);
        log(at, "node", `${node.id} shows the upstream warning (red), propagated from ${inc.node}`, { node: node.id, incident: inc.id });
        break;
      }
      case "notify": {
        const origin = S.nodes[inc.node];
        if (origin.link === "offline") { setStatus(inc, "undelivered", at); log(at, "scenario", `Alert from ${inc.node} not received: node offline`, { incident: inc.id }); break; }
        inc.notifiedAt = at;
        if (inc.kind === "impact") {
          setStatus(inc, "notified", at);
          log(at, "tmc", `ALERT ${inc.id}: threshold-exceeded impact event at ${inc.node}; automatic local warning active`, { incident: inc.id, node: inc.node, alert: true });
        } else {
          setStatus(inc, "pending_tmc_verification", at);
          log(at, "tmc", `ADVISORY ${inc.id}: impact event at ${inc.node} during maintenance; local alarm suppressed, verification required`, { incident: inc.id, node: inc.node, alert: true });
        }
        break;
      }
      case "on_scene": {
        if (inc.status !== "dispatched") break;
        setStatus(inc, "on_scene", at);
        log(at, "field", inc.kind === "node_offline" ? `Inspection crew on site at ${inc.node} (simulated)` : `Response unit on scene at ${inc.node} (simulated)`, { incident: inc.id });
        break;
      }
      case "restore": {
        const n = node;
        const hadCorridor = n.corridorWarning?.incident === e.incident;
        if (hadCorridor) n.corridorWarning = null;
        if (hadCorridor && n.maintenance && n.mode === "maintenance") log(at, "node", `${n.id} corridor warning withdrawn; maintenance amber continues`, { node: n.id, incident: e.incident });
        if (n.mode === "emergency" || n.mode === "propagated_warning") {
          n.mode = baseMode(states, S.isDark, n.maintenance); n.activation = null; n.warningFrom = null; report(n, at);
          log(at, "node", `${n.id} warning withdrawn; returns to ${MODE_LABEL[n.mode].toLowerCase()}`, { node: n.id, incident: e.incident });
        }
        if (n.incident === e.incident) n.incident = null;
        break;
      }
      case "close": {
        inc.outcome = inc.status === "dismissed" ? "dismissed" : "resolved";
        setStatus(inc, "closed", at);
        log(at, "tmc", `${inc.id} closed (${inc.outcome})`, { incident: inc.id });
        break;
      }
      case "hb_overdue": {
        if (node.silentSince == null || node.link !== "online") break;
        node.link = "overdue";
        log(at, "tmc", `${node.id} heartbeat overdue`, { node: node.id });
        break;
      }
      case "declare_offline": {
        if (node.silentSince == null) break;
        node.link = "offline";
        const i = newIncident("node_offline", node.id, at);
        i.notifiedAt = at; setStatus(i, "notified", at);
        log(at, "tmc", `ALERT ${i.id}: ${node.id} offline after ${cfg.heartbeatTimeoutMissed} missed heartbeats; last report ${MODE_LABEL[node.reported].toLowerCase()}`, { incident: i.id, node: node.id, alert: true });
        break;
      }
    }
  }

  function newIncident(kind, nodeId, at) {
    const inc = { id: `INC-${pad(S.incidents.length + 1)}`, kind, node: nodeId, status: "detected", detectedAt: at, notifiedAt: null,
      activation: null, engineEvent: null, outcome: null, propagated: [], history: [{ t: at, status: "detected" }] };
    S.incidents.push(inc);
    S.nodes[nodeId].incident = inc.id;
    return inc;
  }

  function startPropagation(inc, at) {
    upstream(inc.node).forEach((id, k) => schedule(at + (k + 1) * cfg.propagationStepMs, "propagate", { node: id, incident: inc.id }));
  }

  function withdraw(inc, at) {
    const ids = [inc.node, ...inc.propagated];
    ids.forEach((id, k) => schedule(at + (k + 1) * cfg.restoreStepMs, "restore", { node: id, incident: inc.id }));
    schedule(at + (ids.length + 1) * cfg.restoreStepMs, "close", { incident: inc.id });
  }

  function applyAction(a, at) {
    const why = invalidReason(S, a, scenario);
    if (why) {
      S.rejected.push({ ...a, reason: why });
      log(at, "system", `Action rejected: ${a.type}${a.incident ? " " + a.incident : ""}${a.node ? " " + a.node : ""} (${why})`, { rejected: true });
      return;
    }
    const inc = a.incident ? S.incidents.find((i) => i.id === a.incident) : null;
    switch (a.type) {
      case "trigger": {
        S.triggered = true;
        const tr = scenario.trigger;
        const node = S.nodes[tr.node];
        if (tr.kind === "impact") {
          log(at, "scenario", `Simulated vehicle impact on the guardrail at ${node.id} (controlled demonstration event, not crash physics)`, { node: node.id });
          const g = states.STATE_DEFAULTS.impact_threshold_g * SYNTHETIC_EXCEEDANCE;
          const r = states.operatingMode({ isDark: S.isDark, maintenanceActive: node.maintenance, impactG: g });
          if (!r.ok) throw new Error(`engine operatingMode failed: ${r.errors.join("; ")}`);
          S.engineWarnings = r.warnings ?? [];
          if (r.mode === "emergency") {
            const i = newIncident("impact", node.id, at);
            i.activation = "automatic";
            node.mode = "emergency"; node.activation = "automatic"; report(node, at);
            log(at, "node", `${node.id} detects a threshold-exceeded event and switches to emergency red (automatic, local)`, { node: node.id, incident: i.id });
            startPropagation(i, at);
            schedule(at + cfg.notifyDelayMs, "notify", { incident: i.id });
          } else {
            const i = newIncident("impact_during_maintenance", node.id, at);
            i.engineEvent = r.events.find((x) => x.status === "pending_tmc_verification") ?? null;
            node.pending = true;
            log(at, "node", `${node.id} is in maintenance: local alarm suppressed, amber kept, no propagation; event recorded for TMC verification`, { node: node.id, incident: i.id });
            schedule(at + cfg.notifyDelayMs, "notify", { incident: i.id });
          }
        } else if (tr.kind === "heartbeat_loss") {
          const P = cfg.heartbeatPeriodMs;
          const last = Math.floor(at / P) * P;
          node.silentSince = at;
          log(at, "scenario", `${node.id} stops transmitting (simulated fault; cause not modelled)`, { node: node.id });
          schedule(Math.max(at, last + P), "hb_overdue", { node: node.id });
          schedule(Math.max(at, last + cfg.heartbeatTimeoutMissed * P), "declare_offline", { node: node.id });
        }
        break;
      }
      case "daylight": {
        S.isDark = a.dark;
        for (const n of Object.values(S.nodes)) {
          if (n.mode === "emergency" || n.mode === "propagated_warning") continue;
          n.mode = baseMode(states, S.isDark, n.maintenance); report(n, at);
        }
        log(at, "scenario", a.dark ? "Night conditions (simulated)" : "Daylight conditions (simulated)");
        break;
      }
      case "maintenance": {
        const n = S.nodes[a.node];
        n.maintenance = a.on; n.mode = baseMode(states, S.isDark, n.maintenance); report(n, at);
        log(at, "field", `${n.id} maintenance ${a.on ? "started" : "ended"} by field crew (simulated NFC/reed trigger)`, { node: n.id });
        break;
      }
      case "acknowledge":
        setStatus(inc, inc.kind === "node_offline" ? "acknowledged" : "under_review", at);
        log(at, "operator", `Operator acknowledged ${inc.id}${inc.kind === "node_offline" ? "" : "; review started"}`, { incident: inc.id });
        break;
      case "verify":
        if (inc.kind === "impact_during_maintenance") {
          const r = states.resolveMaintenanceImpact(inc.engineEvent, "confirm_emergency");
          if (!r.ok) throw new Error(`engine resolveMaintenanceImpact failed: ${r.errors.join("; ")}`);
          const n = S.nodes[inc.node];
          inc.engineEvent = r.event; inc.activation = r.event.activation;
          n.mode = r.mode; n.activation = r.event.activation; n.pending = false; report(n, at);
          setStatus(inc, "verified", at);
          log(at, "operator", `Operator confirmed ${inc.id} as an emergency; ${n.id} switches to red (TMC-confirmed, not automatic)`, { incident: inc.id, node: n.id });
          startPropagation(inc, at);
        } else {
          setStatus(inc, "verified", at);
          log(at, "operator", `Operator verified ${inc.id} using the available evidence`, { incident: inc.id });
        }
        break;
      case "dismiss":
        if (inc.kind === "impact_during_maintenance") {
          const r = states.resolveMaintenanceImpact(inc.engineEvent, "dismiss");
          if (!r.ok) throw new Error(`engine resolveMaintenanceImpact failed: ${r.errors.join("; ")}`);
          inc.engineEvent = r.event;
          const n = S.nodes[inc.node];
          n.pending = false; n.incident = null;
          setStatus(inc, "dismissed", at);
          log(at, "operator", `Operator dismissed ${inc.id} (for example a rail-work false alarm); ${n.id} stays in maintenance`, { incident: inc.id });
          schedule(at, "close", { incident: inc.id });
        } else {
          setStatus(inc, "dismissed", at);
          log(at, "operator", `Operator dismissed ${inc.id}; simulated command to withdraw the warnings`, { incident: inc.id });
          withdraw(inc, at);
        }
        break;
      case "dispatch":
        setStatus(inc, "dispatched", at);
        log(at, "operator", inc.kind === "node_offline" ? `Operator dispatched an inspection to ${inc.node} (simulated)` : `Operator dispatched a response unit to ${inc.node} (simulated)`, { incident: inc.id });
        schedule(at + cfg.onSceneMs, "on_scene", { incident: inc.id });
        break;
      case "clear":
        setStatus(inc, "recovering", at);
        if (inc.kind === "node_offline") {
          const n = S.nodes[inc.node];
          n.link = "online"; n.silentSince = null; report(n, at); n.incident = null;
          log(at, "operator", `Operator confirmed ${n.id} restored; heartbeats resume (simulated)`, { incident: inc.id, node: n.id });
          schedule(at, "close", { incident: inc.id });
        } else {
          log(at, "operator", `Operator cleared ${inc.id}; simulated command to withdraw the warnings`, { incident: inc.id });
          withdraw(inc, at);
        }
        break;
    }
  }

  // ---- derived views
  const pendingActions = actions.filter((a) => a.t > t);
  const open = S.incidents.filter(isOpen);
  const gateInc = open.find((i) => GATE.has(i.status)) ?? null;
  const gate = gateInc ? { incident: gateInc.id, status: gateInc.status, since: gateInc.history.at(-1).t, options: availableActions(S, scenario).filter((x) => x.incident === gateInc.id).map((x) => x.type) } : null;
  return Object.freeze({
    t, isDark: S.isDark, triggered: S.triggered, engineWarnings: S.engineWarnings, nodes: S.nodes, incidents: S.incidents, events: S.events, rejected: S.rejected,
    gate, pendingActions, nextEventT: queue.length ? Math.min(...queue.map((q) => q.t)) : null,
    available: availableActions(S, scenario)
  });
}

/** Every action valid in state S, with the target it applies to. */
function availableActions(S, scenario) {
  const out = [];
  const tryA = (a) => { if (!invalidReason(S, a, scenario)) out.push(a); };
  tryA({ type: "trigger" });
  for (const inc of S.incidents) for (const type of OPERATOR_DECISIONS) tryA({ type, incident: inc.id });
  for (const n of Object.values(S.nodes)) tryA({ type: "maintenance", node: n.id, on: !n.maintenance });
  return out;
}

/**
 * Record a new action at playback position (t, applied) (Director amendment C, timeline branching). The first
 * `applied` recorded actions stay; every later one belongs to a decision history that no longer exists and is
 * discarded, never silently replayed. `applied` defaults to the actions at or before t (seeking by time); a smaller
 * value points between decisions taken at the same time (one hold). Pure: returns new arrays.
 */
export function recordAction(actions, action, t, applied = actions.filter((a) => a.t <= t).length) {
  const keep = actions.slice(0, applied);
  const discarded = actions.slice(applied);
  if (keep.length && keep.at(-1).t > t) throw new Error("recordAction: applied actions must not be later than t");
  return { actions: [...keep, Object.freeze({ ...action, t })], discarded };
}

/** A deterministic fingerprint of an event log (for determinism tests and reports). */
export function logHash(events) {
  let h = 2166136261;
  for (const e of events) for (const c of `${e.t}|${e.source}|${e.text}\n`) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; }
  return h.toString(16).padStart(8, "0");
}
