// TMC synthetic scenario definitions (M5 CP1). Data only: no logic, no DOM, no timers.
//
// Everything in this file is SYNTHETIC demonstration data. Node positions, the gateway, the cameras, the traffic
// direction, the warning-propagation extent and every timing are scenario assumptions chosen for legibility
// (Director decisions D2, D3, M5 plan approval 17 Dec 2026). None of them is a measured, surveyed or validated value:
//   - three upstream nodes is NOT an engineering-validated warning distance;
//   - timings are slowed to seconds for demonstration and are NOT latency, detection or response-time claims;
//   - schematic spacing is not to scale and is not a real route.
// The impact threshold and operating-mode logic come from the frozen engine (states.js via the adapter), not from here.

export const SIM_NOTE = "Simulated demonstration with synthetic scenario data. Not a deployed system, live telemetry, real CCTV or emergency dispatch.";
export const TIMING_NOTE = "Illustrative timing, slowed for demonstration. Not a latency, detection or response-time claim.";

/** Twelve nodes on a synthetic corridor. pos is a schematic slot (0..11), not a chainage. */
export const NODES = Object.freeze(Array.from({ length: 12 }, (_, i) => Object.freeze({
  id: `N-${String(i + 1).padStart(3, "0")}`, pos: i
})));

/** One simulated gateway; every node reaches it directly in this simplified model (Assumed). */
export const GATEWAY = Object.freeze({ id: "GW-01", pos: 5.5, label: "Gateway (simulated)" });

/** Virtual CCTV positions for the schematic and, from CP2, the 3D view. covers: nodes in its synthetic field of view. */
export const CAMERAS = Object.freeze([
  Object.freeze({ id: "CAM-01", pos: 1.5, covers: ["N-001", "N-002", "N-003", "N-004"] }),
  Object.freeze({ id: "CAM-02", pos: 5, covers: ["N-005", "N-006", "N-007"] }),
  Object.freeze({ id: "CAM-03", pos: 8.5, covers: ["N-008", "N-009", "N-010", "N-011", "N-012"] })
]);

/** Shared scenario configuration. All values Assumed / illustrative, written in seconds (s) of simulation time. */
const s = 1000;
const BASE_CONFIG = Object.freeze({
  trafficDirection: 1,          // +1: traffic flows N-001 -> N-012, so "upstream" is towards N-001 (D3)
  propagationExtent: 3,         // nodes upstream that receive the warning (D3; not a validated distance)
  propagationStepMs: 0.7 * s,       // stagger between successive upstream nodes
  notifyDelayMs: 2.5 * s,          // node -> gateway -> TMC notification in the demonstration (after the local propagation)
  onSceneMs: 20 * s,             // simulated response unit arrival after dispatch
  restoreStepMs: 0.5 * s,           // stagger when warnings are withdrawn
  heartbeatPeriodMs: 5 * s,      // illustrative heartbeat period
  heartbeatTimeoutMissed: 3,    // missed heartbeats before the TMC declares a node offline
  cascadeIntoMaintenance: "hold_amber" // a maintenance node that receives a propagated warning keeps amber (open question; Assumed)
});

/**
 * Scenarios. baseline: initial conditions. trigger: the demonstration event the user starts (recorded as an action,
 * so runs are reproducible). All are synthetic.
 */
export const SCENARIOS = Object.freeze({
  impact: Object.freeze({
    id: "impact",
    title: "Night impact at N-006",
    summary: "A vehicle strikes the guardrail at N-006 during normal night operation. The node warns locally and the warning propagates upstream; the TMC reviews, verifies and responds.",
    baseline: Object.freeze({ isDark: true, maintenance: Object.freeze(["N-009"]) }),
    trigger: Object.freeze({ kind: "impact", node: "N-006", label: "Trigger simulated impact at N-006" }),
    config: BASE_CONFIG
  }),
  maintenance: Object.freeze({
    id: "maintenance",
    title: "Impact during maintenance at N-009",
    summary: "N-009 is in maintenance (amber). An impact there is suppressed locally and sent as an advisory; a TMC operator confirms it as an emergency or dismisses it.",
    baseline: Object.freeze({ isDark: true, maintenance: Object.freeze(["N-009"]) }),
    trigger: Object.freeze({ kind: "impact", node: "N-009", label: "Trigger simulated impact at N-009" }),
    config: BASE_CONFIG
  }),
  offline: Object.freeze({
    id: "offline",
    title: "Node N-011 stops reporting",
    summary: "N-011 stops sending heartbeats. After the missed-heartbeat limit the TMC marks it offline, then acknowledges, dispatches an inspection and confirms restoration.",
    baseline: Object.freeze({ isDark: true, maintenance: Object.freeze(["N-009"]) }),
    trigger: Object.freeze({ kind: "heartbeat_loss", node: "N-011", label: "Simulate heartbeat loss at N-011" }),
    config: BASE_CONFIG
  })
});

export const SCENARIO_ORDER = Object.freeze(["impact", "maintenance", "offline"]);
