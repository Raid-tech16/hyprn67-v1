// TMC Command Centre section (M5 CP1 operational foundation; CP2 lazy 3D corridor panel, tmc-3d.js; CP3 dashboard).
//
// One authoritative operational state: simulate(scenario, actions, t) in js/tmc/sim.js, reduced from the store's
// tmc inputs (scenario, recorded actions) at the single clock's time. The schematic, network status, node list,
// incident card, node inspector, 3D view and event log all render from that one snapshot; none keeps its own state
// or timer. Human decision gates hold the clock (Director amendment C): nothing advances through a decision that
// needs an operator, whether by playing, stepping or seeking. A new decision taken after rewinding discards later
// recorded actions instead of replaying them against a different history.
// CP3: dashboard composition (control bar, corridor band, node list | 3D | incident and inspector, event log),
// next-decision emphasis with reasons for unavailable controls, one polite live region for incident and decision
// changes (never the clock), and in-place DOM updates (only changed panels are rebuilt; the log grows incrementally).
// Simulated demonstration only: synthetic data, no live telemetry, no real CCTV, no real dispatch. No financial data.

import { SCENARIOS, SCENARIO_ORDER, NODES, GATEWAY, CAMERAS, SIM_NOTE, TIMING_NOTE } from "../tmc/scenarios.js";
import { simulate, recordAction, invalidReason, STATUS, KIND, logHash } from "../tmc/sim.js";
import { createClock, SPEEDS } from "../tmc/clock.js";
import { createSchematic, glyph, glyphKind, GLYPH_TEXT, SVG_NS } from "../ui/tmc-schematic.js";
import { states, INPUTS } from "../integration/engineering.js";
import { createTmc3d } from "./tmc-3d.js";
import { h } from "../ui/nav.js";

const LOG_MAX = 200;
const MIN_HORIZON = 60000;

export const fmtT = (ms) => {
  if (ms == null || !Number.isFinite(ms)) return "—";
  const s = Math.max(0, ms) / 1000;
  return `T+${String(Math.floor(s / 60)).padStart(2, "0")}:${(s % 60).toFixed(1).padStart(4, "0")}`;
};

const ACTION_LABEL = {
  acknowledge: () => "Acknowledge",
  verify: (i) => (i.kind === "impact_during_maintenance" ? "Confirm as emergency" : "Verify incident"),
  dismiss: (i) => (i.kind === "impact_during_maintenance" ? "Dismiss (e.g. rail-work false alarm)" : "Dismiss as false alarm"),
  dispatch: (i) => (i.kind === "node_offline" ? "Dispatch inspection (simulated)" : "Dispatch response unit (simulated)"),
  clear: (i) => (i.kind === "node_offline" ? "Confirm node restored" : "Clear and withdraw warnings")
};
const GATE_HELP = {
  notified: "A new alert needs an operator to acknowledge it.",
  pending_tmc_verification: "An impact during maintenance was suppressed locally. An operator must acknowledge it, then confirm or dismiss it.",
  under_review: "Review the alert and the camera covering the node, then verify or dismiss it.",
  acknowledged: "Decide whether to send an inspection to the node.",
  verified: "Decide whether to dispatch a simulated response unit.",
  on_scene: "The simulated unit is on scene. Clear the incident when it is safe to withdraw the warnings."
};
const MAINT_REVIEW = "Review the advisory and the camera covering the node, then confirm it as an emergency or dismiss it.";
const gateHelp = (i, status) => (i.kind === "impact_during_maintenance" && status === "under_review" ? MAINT_REVIEW : GATE_HELP[status]);
const STEPS = {
  impact: [["detected", "Local detection and warning"], ["notified", "TMC alert"], ["under_review", "Review"], ["verified", "Verified"], ["dispatched", "Dispatched"], ["on_scene", "On scene"], ["recovering", "Recovery"], ["closed", "Closed"]],
  impact_during_maintenance: [["detected", "Suppressed locally"], ["pending_tmc_verification", "TMC advisory"], ["under_review", "Review"], ["verified", "Confirmed"], ["dispatched", "Dispatched"], ["on_scene", "On scene"], ["recovering", "Recovery"], ["closed", "Closed"]],
  node_offline: [["notified", "Declared offline"], ["acknowledged", "Acknowledged"], ["dispatched", "Inspection sent"], ["on_scene", "Crew on site"], ["recovering", "Restored"], ["closed", "Closed"]]
};
const WORKFLOW = ["Detection", "Warning propagation", "TMC notification", "Human verification", "Response dispatch", "Clearance", "Recovery"];
const SOURCE_LABEL = { scenario: "Simulation", node: "Node", tmc: "TMC", operator: "Operator", field: "Field", system: "System" };
const LINK_LABEL = { online: "Online", overdue: "Heartbeat overdue", offline: "Offline" };
const LINK_SHORT = { online: "Online", overdue: "Overdue", offline: "Offline" };
// Compact node-list wording; the legend and the inspector carry the full text (GLYPH_TEXT).
const SHORT = { normal_night: "Normal (night)", standby_day: "Standby (day)", maintenance: "Maintenance", maintenance_warned: "Maintenance + corridor warning",
  pending: "Pending verification", emergency: "Emergency", propagated_warning: "Upstream warning", offline: "Offline" };

export async function create(el, ctx) {
  const { store } = ctx;
  await loadStyles();
  const root = el.querySelector("[data-tmc]");
  root.replaceChildren();
  root.dataset.state = "ready";
  el.dataset.module = "tmc";

  const tmc = () => store.get().tmc;
  let scenarioObj = null, scenarioId = null;
  const scenario = () => {
    if (scenarioId !== tmc().scenario) { scenarioId = tmc().scenario; scenarioObj = Object.freeze({ ...SCENARIOS[scenarioId], nodes: NODES }); }
    return scenarioObj;
  };
  // Playback position = (time t, number k of recorded actions applied). Decisions taken during one hold share the
  // hold's time, so time alone cannot point between them; k can ("Back one decision"). Seeking by time applies every
  // recorded action at or before that time. The actions after k are "ahead": a replay applies them as time reaches them.
  let k = 0;
  const appliedAt = (t) => tmc().actions.filter((a) => a.t <= t).length;
  const compute = (t, kk = appliedAt(t)) => {
    const all = tmc().actions;
    const s = simulate({ scenario: scenario(), actions: all.slice(0, kk), t, states });
    return Object.freeze({ ...s, pendingActions: all.slice(kk), applied: kk });
  };
  let snap = null;
  let wasHeld = false;
  const branchNotes = [];
  let computeMs = 0, computes = 0, domMs = 0, domN = 0;

  // ------------------------------------------------------------------ clock and gate holds
  const clock = createClock({ onFrame: (t) => goto(t, { fromClock: true }) });
  /** Is the open gate resolved by a recorded action still ahead (a replay)? Then it does not hold. */
  const replayResolves = (s) => s.gate && s.pendingActions.some((a) => a.incident === s.gate.incident);
  function holdAt(s, t) { return s.gate && !replayResolves(s) && s.gate.since <= t; }
  /** Move to time t (and, optionally, an explicit action count) without passing an open decision gate. */
  function goto(t, { fromClock = false, applied = null } = {}) {
    const t0 = performance.now();
    k = applied ?? appliedAt(t);
    let s = compute(t, k);
    if (holdAt(s, t)) {
      if (s.gate.since < t) { k = appliedAt(s.gate.since); s = compute(s.gate.since, k); }
      clock.seek(s.gate.since);
      if (clock.playing) { clock.pause(); wasHeld = true; }
      setTimeline("held");
    } else if (!fromClock) {
      clock.seek(t);
    }
    computeMs += performance.now() - t0; computes++;
    render(s);
    return s;
  }
  const setTimeline = (v) => store.set("tmc", { timeline: v });

  function play() {
    if (snap && holdAt(snap, clock.t)) { render(snap); return false; }
    wasHeld = false; clock.play(); setTimeline("playing"); render(snap);
    return true;
  }
  function pause() { clock.pause(); wasHeld = false; setTimeline("paused"); render(snap); }
  function step() {
    const s = compute(clock.t, k);
    if (holdAt(s, clock.t) || s.nextEventT == null) return goto(clock.t, { applied: k });
    return goto(s.nextEventT);
  }
  function seek(t) { return goto(Math.max(0, t)); }
  /** Back one decision: the position just before the last applied recorded action (nothing is discarded yet). */
  function back() {
    if (k === 0) return snap;
    clock.pause(); wasHeld = false; setTimeline("paused");
    const a = tmc().actions[k - 1];
    return goto(a.t, { applied: k - 1 });
  }
  /** Record an action at the current position; recorded actions after it are discarded (branching, amendment C). */
  function act(a) {
    const t = clock.t;
    const { actions, discarded } = recordAction(tmc().actions, a, t, k);
    if (discarded.length) branchNotes.push({ t, count: discarded.length, types: discarded.map((d) => d.type) });
    store.set("tmc", { actions });
    const s = goto(t, { applied: k + 1 });
    if (wasHeld && !holdAt(s, t)) { wasHeld = false; clock.play(); setTimeline("playing"); render(s); }
    return { snapshot: s, discarded };
  }
  /** Replay: the same recorded actions from T+0. */
  function replay() { clock.pause(); branchNotes.length = 0; goto(0, { applied: 0 }); play(); }
  /** Reset: clear the recorded run (a new operator-controlled run starts from T+0). */
  function reset() { clock.pause(); wasHeld = false; branchNotes.length = 0; store.set("tmc", { actions: [], timeline: "idle", selectedIncident: null }); goto(0); }
  function setScenario(id) {
    if (!(id in SCENARIOS)) return;
    clock.pause(); wasHeld = false; branchNotes.length = 0;
    store.set("tmc", { scenario: id, actions: [], timeline: "idle", selectedIncident: null, selectedNode: SCENARIOS[id].trigger.node });
    goto(0);
  }
  const select = (patch) => { store.set("tmc", patch); render(snap); };

  // ------------------------------------------------------------------ DOM: control bar
  const scenarioSel = h("select.tmc-select", { "aria-label": "Scenario", "data-act": "scenario" },
    ...SCENARIO_ORDER.map((id) => h("option", { value: id }, SCENARIOS[id].title)));
  scenarioSel.addEventListener("change", () => setScenario(scenarioSel.value));
  const btn = (act, label, extra = {}) => h("button.btn.btn--sm", { type: "button", "data-act": act, ...extra }, label);
  // Visible labels stay short; accessible names begin with the visible text (label in name).
  const triggerBtn = btn("trigger", "", { class: "btn btn--sm tmc-trigger" });
  const playBtn = btn("play", "Play", { "aria-describedby": "tmc-why" });
  const stepBtn = btn("step", "Step", { "aria-label": "Step to next simulated event", "aria-describedby": "tmc-why" });
  const backBtn = btn("back", "Back one decision", { class: "btn btn--sm btn--ghost", "aria-describedby": "tmc-back-d" });
  const replayBtn = btn("replay", "Replay", { class: "btn btn--sm btn--ghost", "aria-label": "Replay recorded run from T+0" });
  const resetBtn = btn("reset", "Reset", { class: "btn btn--sm btn--ghost", "aria-label": "Reset: clear recorded actions and start a new run" });
  const speedSeg = h("div.seg.tmc-seg.tmc-speed", { role: "group", "aria-label": "Playback speed" },
    ...SPEEDS.map((v) => h("button.seg__opt", { type: "button", "data-speed": String(v), "aria-pressed": "false" }, `${v}×`)));
  const lightSeg = h("div.seg.tmc-seg.tmc-light", { role: "group", "aria-label": "Lighting condition (simulated)" },
    h("button.seg__opt", { type: "button", "data-act": "daylight", "data-light": "day", "aria-pressed": "false" }, "Day"),
    h("button.seg__opt", { type: "button", "data-act": "daylight", "data-light": "night", "aria-pressed": "true" }, "Night"));
  const clockOut = h("span.tmc-clock", { "aria-live": "off" }, fmtT(0));
  const seekIn = h("input.tmc-seek", { type: "range", min: "0", max: String(MIN_HORIZON), step: "100", value: "0", "aria-label": "Simulation timeline (seek)" });
  const timelineOut = h("span.tmc-run", { id: "tmc-run" });
  const whyOut = h("span.tmc-why", { id: "tmc-why" });
  const backDesc = h("span.visually-hidden", { id: "tmc-back-d" });
  triggerBtn.addEventListener("click", () => act({ type: "trigger" }));
  playBtn.addEventListener("click", () => (clock.playing ? pause() : play()));
  stepBtn.addEventListener("click", () => step());
  backBtn.addEventListener("click", () => back());
  replayBtn.addEventListener("click", () => replay());
  resetBtn.addEventListener("click", () => reset());
  lightSeg.addEventListener("click", (e) => {
    const b = e.target.closest("[data-light]");
    if (b && snap && (b.dataset.light === "night") !== snap.isDark) act({ type: "daylight", dark: b.dataset.light === "night" });
  });
  speedSeg.addEventListener("click", (e) => { const b = e.target.closest("[data-speed]"); if (b) { clock.setSpeed(Number(b.dataset.speed)); store.set("tmc", { speed: Number(b.dataset.speed) }); render(snap); } });
  seekIn.addEventListener("input", () => seek(Number(seekIn.value)));

  const bar = h("div.tmc-bar", { role: "group", "aria-label": "Simulation controls", "data-captures-keys": "" },
    h("div.tmc-bar__row", {},
      h("div.tmc-bar__grp", {}, h("span.tmc-badge", {}, "Simulation"), scenarioSel, triggerBtn),
      h("div.tmc-bar__grp", {}, playBtn, stepBtn, backBtn),
      h("div.tmc-bar__grp", {}, speedSeg, lightSeg)),
    h("div.tmc-bar__row.tmc-bar__time", {},
      h("span.tmc-clockwrap", {}, h("span.visually-hidden", {}, "Simulation time "), clockOut),
      seekIn, timelineOut, whyOut, backDesc,
      h("div.tmc-bar__grp.tmc-bar__end", {}, replayBtn, resetBtn)));
  const gotoBtn = h("button.btn.btn--sm", { type: "button", "data-act": "goto-decision" }, "Go to decision");
  const holdText = h("span.tmc-hold__x");
  const hold = h("div.tmc-hold", { hidden: true }, holdText, gotoBtn);
  const branch = h("p.tmc-branch", { hidden: true });
  const live = h("p.visually-hidden.tmc-live", { "aria-live": "polite", "aria-atomic": "true" });

  // ------------------------------------------------------------------ DOM: panels
  const statEl = (label) => { const dd = h("dd"), note = h("span.tmc-stat__n"); return { el: h("div.tmc-stat", {}, h("dt", {}, label), dd), dd, note,
    set(v, n) { if (dd.firstChild?.nodeValue !== String(v)) dd.replaceChildren(String(v), note); note.textContent = n ?? ""; note.hidden = !n; } }; };
  const st = { conn: statEl("Connected"), off: statEl("Offline"), gw: statEl("Gateway"), norm: statEl("Normal"), maint: statEl("Maintenance"), red: statEl("Warning (red)") };
  const openNote = h("p.tmc-note");
  const netBody = h("div.tmc-net__body", {},
    h("dl.tmc-stats", { "aria-label": "Connectivity" }, st.conn.el, st.off.el, st.gw.el),
    h("dl.tmc-stats", { "aria-label": "Operating modes (last report)" }, st.norm.el, st.maint.el, st.red.el), openNote);
  const nodeList = h("tbody");
  const rows = new Map(NODES.map((n) => {
    const b = h("button.tmc-nodes__btn", { type: "button", "data-act": "node", "data-target": n.id, "aria-pressed": "false" }, n.id);
    b.addEventListener("click", () => select({ selectedNode: n.id }));
    const g = document.createElementNS(SVG_NS, "svg");
    g.setAttribute("viewBox", "-16 -16 32 32"); g.setAttribute("aria-hidden", "true"); g.setAttribute("class", "tmc-legend__g");
    const txt = h("span"), link = h("td");
    const tr = h("tr", { "data-node": n.id }, h("td", {}, b), h("td", {}, h("span.tmc-state", {}, g, txt)), link);
    nodeList.append(tr);
    return [n.id, { tr, b, g, txt, link, kind: null, sig: null }];
  }));
  const net = h("section.tmc-panel.tmc-net", { "aria-labelledby": "tmc-net-h" },
    h("h3.tmc-panel__h", { id: "tmc-net-h" }, "Network"), netBody,
    h("table.tmc-nodes", {}, h("caption.visually-hidden", {}, "Nodes: operating state as last reported, and link"),
      h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Node"), h("th", { scope: "col" }, "State (last report)"), h("th", { scope: "col" }, "Link"))), nodeList));
  const schematic = createSchematic({ nodes: NODES, gateway: GATEWAY, cameras: CAMERAS, direction: SCENARIOS.impact.config.trafficDirection,
    onSelect: (id) => select({ selectedNode: id }) });
  const legend = h("ul.tmc-legend", { "aria-label": "Legend" },
    ...["normal_night", "standby_day", "maintenance", "maintenance_warned", "pending", "emergency", "propagated_warning", "offline"].map((k) => {
      const svg = document.createElementNS(SVG_NS, "svg");
      svg.setAttribute("viewBox", "-16 -16 32 32"); svg.setAttribute("aria-hidden", "true"); svg.setAttribute("class", "tmc-legend__g");
      svg.append(glyph(k));
      return h("li", {}, svg, GLYPH_TEXT[k]);
    }));
  const map = h("section.tmc-panel.tmc-map", { "aria-labelledby": "tmc-map-h" },
    h("h3.tmc-panel__h", { id: "tmc-map-h" }, "Corridor schematic"),
    schematic.el, legend,
    h("p.tmc-note", {}, "Synthetic corridor, not to scale and not a real route; node, gateway and camera positions are scenario assumptions. ",
      "The 3D view and virtual CCTV show this same simulation state; the workflow is complete without them."));
  const v3d = createTmc3d({ ctx, onSceneMs: SCENARIOS.impact.config.onSceneMs, getSelected: () => tmc().selectedNode,
    reducedMotion: () => store.get().ui.reducedMotion,
    corridor: { nodes: NODES, gateway: GATEWAY, cameras: CAMERAS, direction: SCENARIOS.impact.config.trafficDirection, laneOffsetM: INPUTS.lane_offset_m.default } });
  const incBody = h("div.tmc-inc__body");
  const incList = h("ul.tmc-inc__list", { "aria-label": "Incidents" });
  const incPanel = h("section.tmc-panel.tmc-inc", { "aria-labelledby": "tmc-inc-h" }, h("h3.tmc-panel__h", { id: "tmc-inc-h" }, "Incident"), incList, incBody);
  const insBody = h("div.tmc-ins__body");
  const ins = h("section.tmc-panel.tmc-ins", { "aria-labelledby": "tmc-ins-h" }, h("h3.tmc-panel__h", { id: "tmc-ins-h" }, "Node inspector"), insBody);
  const tmcOnly = h("input", { type: "checkbox", "data-act": "tmc-only" });
  tmcOnly.addEventListener("change", () => { logKeys = null; lastKey = null; render(snap); });
  const logList = h("ol.tmc-log__list", { reversed: true, id: "tmc-log-list" });
  const logCount = h("span.tmc-log__n");
  const logMore = h("button.btn.btn--sm.btn--ghost", { type: "button", "data-act": "log-expand", "aria-expanded": "false", "aria-controls": "tmc-log-list" }, "Expand log");
  const log = h("section.tmc-panel.tmc-log", { "aria-labelledby": "tmc-log-h" },
    h("div.tmc-log__head", {}, h("h3.tmc-panel__h", { id: "tmc-log-h" }, "Event log ", logCount),
      h("label.tmc-log__filter", {}, tmcOnly, " TMC view only (hide simulation ground truth)"), logMore),
    logList);
  logMore.addEventListener("click", () => {
    const open = log.classList.toggle("is-open");
    logMore.setAttribute("aria-expanded", String(open)); logMore.textContent = open ? "Compact log" : "Expand log";
  });
  gotoBtn.addEventListener("click", () => (incBody.querySelector(".tmc-next button:not([disabled])") ?? incPanel).focus());
  const foot = h("p.tmc-evidence", {}, h("span.evidence__kind", { "data-kind": "simulated" }, "Simulated"), ` ${SIM_NOTE} ${TIMING_NOTE}`);

  // DOM (and focus) order follows operational priority: corridor, incident decisions, inspector, node list, 3D, log.
  // On wide screens the grid places the node list left, the 3D view centre and the incident column right.
  root.append(bar, hold, branch, live,
    h("div.tmc-grid", {}, map, h("div.tmc-side", {}, incPanel, ins), net, v3d.el, log), foot);

  // ------------------------------------------------------------------ rendering (from the snapshot only)
  let lastKey = null, incKey = null, insKey = null, sayKey = null, logKeys = null, saidOnce = false;
  const focusKeep = (box, fn) => {
    const a = document.activeElement;
    const key = box.contains(a) ? a?.dataset?.act + "|" + (a?.dataset?.target ?? "") : null;
    fn();
    if (key) box.querySelector(`[data-act="${key.split("|")[0]}"]${key.split("|")[1] ? `[data-target="${key.split("|")[1]}"]` : ""}`)?.focus();
    if (key && !box.contains(document.activeElement)) box.querySelector("button:not([disabled])")?.focus();
  };
  const focusIncident = (s) => {
    const sel = tmc().selectedIncident;
    return s.incidents.find((i) => i.id === sel) ?? (s.gate ? s.incidents.find((i) => i.id === s.gate.incident) : null)
      ?? s.incidents.filter((i) => i.status !== "closed").at(-1) ?? s.incidents.at(-1) ?? null;
  };
  const statusText = (i) => (i.status === "closed" ? `Closed (${i.outcome})` : STATUS[i.status]);

  function render(s) {
    if (!s) return;
    snap = s;
    const T = tmc();
    // fast path (every frame): clock, seek, run state
    clockOut.textContent = fmtT(s.t);
    const horizon = Math.max(MIN_HORIZON, s.t + 10000, ...(s.events.length ? [s.events.at(-1).t + 15000] : []), ...T.actions.map((a) => a.t + 10000));
    seekIn.max = String(Math.ceil(horizon / 1000) * 1000);
    seekIn.value = String(Math.round(s.t));
    seekIn.setAttribute("aria-valuetext", fmtT(s.t));
    const held = holdAt(s, s.t);
    const pl = clock.playing ? "Pause" : "Play";
    if (playBtn.textContent !== pl) playBtn.textContent = pl;
    playBtn.disabled = !clock.playing && held;
    stepBtn.disabled = held || s.nextEventT == null;
    backBtn.disabled = s.applied === 0;
    for (const b of speedSeg.children) b.setAttribute("aria-pressed", String(Number(b.dataset.speed) === clock.speed));
    const replaying = s.pendingActions.length > 0;
    const run = held ? "held" : clock.playing ? "running" : "paused";
    const runT = held ? "Held for operator decision" : clock.playing ? (replaying ? "Replaying recorded actions" : "Running") : (replaying ? "Paused (recorded actions ahead)" : "Paused");
    if (timelineOut.textContent !== runT) { timelineOut.textContent = runT; timelineOut.dataset.run = run; }
    const why = held ? "Play and Step resume after the decision is recorded." : !clock.playing && s.nextEventT == null
      ? (s.triggered ? "No further scheduled events." : "No scheduled events until the scenario event is triggered.") : "";
    if (whyOut.textContent !== why) whyOut.textContent = why;

    const inc = focusIncident(s);
    const key = [s.events.length, s.applied, s.isDark, T.selectedNode, inc?.id, inc?.status, s.gate?.incident, s.gate?.status, held, T.scenario, s.pendingActions.length,
      ...Object.values(s.nodes).map((n) => n.link + (n.corridorWarning ? "w" : ""))].join("|");
    v3d.update(s, T.selectedNode);                     // 3D view: every frame (traffic), from the same snapshot
    if (key === lastKey) return;
    lastKey = key;
    const t0 = performance.now();

    scenarioSel.value = T.scenario;
    triggerBtn.textContent = s.triggered ? "Scenario event triggered" : SCENARIOS[T.scenario].trigger.label;
    triggerBtn.disabled = !s.available.some((a) => a.type === "trigger");
    for (const b of lightSeg.children) b.setAttribute("aria-pressed", String((b.dataset.light === "night") === s.isDark));
    backDesc.textContent = s.applied === 0 ? "Unavailable: no decision has been recorded in this run."
      : "Returns to just before the last recorded decision. Nothing is discarded until a new decision is taken.";

    // hold banner
    hold.hidden = !held;
    if (held) {
      const gi = s.incidents.find((i) => i.id === s.gate.incident);
      holdText.replaceChildren(h("strong", {}, `Held for operator decision at ${fmtT(s.gate.since)}. `),
        `${gi.id} at ${gi.node}: ${gateHelp(gi, s.gate.status)} The simulation does not advance until a decision is recorded.`);
    }
    const bn = branchNotes.at(-1);
    branch.hidden = !bn;
    if (bn) branch.textContent = `Decision history changed at ${fmtT(bn.t)}: ${bn.count} later recorded action${bn.count > 1 ? "s were" : " was"} discarded (${bn.types.join(", ")}) and will not replay.`;

    // network status: connectivity and operating mode counted separately (amendment E)
    const ns = Object.values(s.nodes);
    const c = (f) => ns.filter(f).length;
    const overdue = c((n) => n.link === "overdue"), mw = c((n) => n.maintenance && n.corridorWarning);
    st.conn.set(`${c((n) => n.link !== "offline")} / ${ns.length}`, overdue ? `${overdue} overdue` : null);
    st.off.set(c((n) => n.link === "offline"));
    st.gw.set("Online", "simulated");
    st.norm.set(c((n) => n.link !== "offline" && (n.reported === "normal_night" || n.reported === "standby_day") && !n.pending));
    st.maint.set(c((n) => n.link !== "offline" && n.reported === "maintenance"), mw ? `${mw} with corridor warning` : null);
    st.red.set(c((n) => n.link !== "offline" && (n.reported === "emergency" || n.reported === "propagated_warning")));
    openNote.textContent = `Open incidents: ${s.incidents.filter((i) => i.status !== "closed").length}. Maintenance nodes stay connected and are not counted as offline.`;
    for (const n of ns) {                              // node list: rows persist; only changed cells are touched
      const r = rows.get(n.id), kind = glyphKind(n), sel = n.id === T.selectedNode;
      const sig = `${kind}|${n.reported}|${n.link}|${sel}`;
      if (sig === r.sig) continue;
      r.sig = sig;
      if (kind !== r.kind) { r.kind = kind; r.g.replaceChildren(glyph(kind)); }
      r.txt.textContent = kind === "offline" ? `Offline · last: ${SHORT[n.reported] ?? n.reported}` : SHORT[kind];
      r.link.className = `tmc-link tmc-link--${n.link}`; r.link.textContent = LINK_SHORT[n.link];
      r.tr.className = sel ? "is-selected" : ""; r.b.setAttribute("aria-pressed", String(sel));
    }

    // schematic
    const cams = inc && inc.status !== "closed" ? CAMERAS.filter((cm) => cm.covers.includes(inc.node)).map((cm) => cm.id) : [];
    schematic.update(s, { selectedNode: T.selectedNode, incidentNode: inc && inc.status !== "closed" ? inc.node : null, incidentCams: cams });

    // incident card and inspector: rebuilt only when what they show changes
    const decisions = inc ? s.available.filter((a) => a.incident === inc.id) : [];
    const ik = [inc?.id, inc?.status, inc?.history.length, inc?.propagated?.length, inc?.notifiedAt, inc?.activation, decisions.map((a) => a.type).join(), cams.join(),
      held, s.gate?.status, s.triggered, s.incidents.map((x) => x.id + x.status).join()].join("|");
    if (ik !== incKey) { incKey = ik; focusKeep(incPanel, () => renderIncident(s, inc, cams, decisions, held)); }
    const n = s.nodes[T.selectedNode];
    const P = SCENARIOS[T.scenario].config.heartbeatPeriodMs;
    const lastHb = !n ? null : n.link === "online" ? Math.floor(s.t / P) * P : n.silentSince != null ? Math.floor(n.silentSince / P) * P : null;
    const nodeInc = n ? s.incidents.filter((i) => i.node === n.id).at(-1) : null;
    const sk = n ? [n.id, n.link, n.reported, n.reportedAt, n.mode, n.maintenance, n.pending, n.activation, n.warningFrom, n.corridorWarning?.since, n.incident, lastHb,
      nodeInc?.id, nodeInc?.kind, s.engineWarnings.length, invalidReason(s, { type: "maintenance", node: n.id, on: !n.maintenance })].join("|") : "none";
    if (sk !== insKey) { insKey = sk; focusKeep(insBody, () => renderInspector(s, n, lastHb, nodeInc)); }
    renderLog(s);
    announce(s, inc, decisions, held, bn);
    domMs += performance.now() - t0; domN++;
  }

  /** One polite announcement per meaningful incident or decision change (never the clock). */
  function announce(s, i, decisions, held, bn) {
    const k2 = [tmc().scenario, i?.id, i?.status, held, s.gate?.status, bn?.t, bn?.count].join("|");
    if (k2 === sayKey) return;
    const first = sayKey === null;
    sayKey = k2;
    if (first) return;                                 // nothing is announced when the dashboard first appears
    const parts = [];
    if (bn && bn === branchNotes.at(-1) && branch.textContent) parts.push(branch.textContent);
    if (i) parts.push(`${i.id} at ${i.node}: ${statusText(i)}.`);
    else parts.push(`${SCENARIOS[tmc().scenario].title}: normal operation, no active incidents.`);
    if (held && i) parts.push(`Simulation held. Decision required: ${decisions.map((a) => ACTION_LABEL[a.type](i)).join(" or ")}.`);
    live.textContent = parts.join(" ");
    saidOnce = true;
  }

  function renderIncident(s, i, cams, decisions, held) {
    incList.hidden = s.incidents.length < 2;
    incList.replaceChildren(...s.incidents.map((x) => {
      const b = h("button.tmc-inc__pick", { type: "button", "data-act": "incident", "data-target": x.id, "aria-pressed": String(x.id === i?.id) },
        `${x.id} · ${x.node} · ${statusText(x)}`);
      b.addEventListener("click", () => select({ selectedIncident: x.id, selectedNode: x.node }));
      return h("li", {}, b);
    }));
    if (!i) {
      incBody.replaceChildren(h("p.tmc-empty", {}, s.triggered ? "No incident has reached the TMC yet." : "Normal operation. No active incidents. Use the scenario trigger to start the simulated event."),
        h("ol.tmc-flow", { "aria-label": "Operational workflow" }, ...WORKFLOW.map((w) => h("li", {}, w))));
      return;
    }
    const done = new Set(i.history.map((x) => x.status));
    const steps = STEPS[i.kind];
    const curIdx = steps.findIndex(([st]) => st === i.status);
    const stepper = h("ol.tmc-steps", { "aria-label": "Incident lifecycle" }, ...steps.map(([st, label], k) => {
      const cur = k === curIdx, ok = done.has(st) && !cur;
      return h("li", { class: `tmc-steps__s${ok ? " is-done" : ""}${cur ? " is-current" : ""}`, "aria-current": cur ? "step" : null },
        h("span.tmc-steps__m", { "aria-hidden": "true" }, cur ? "▸" : ok ? "✓" : "○"), label,
        h("span.visually-hidden", {}, cur ? " (current)" : ok ? " (completed)" : " (not reached)"));
    }));
    if (done.has("dismissed")) stepper.append(h("li.tmc-steps__s.is-done.is-dismissed", {}, h("span.tmc-steps__m", { "aria-hidden": "true" }, "✕"), "Dismissed"));
    const open = i.status !== "closed";
    let next;
    if (decisions.length) {
      const acts = h("div.tmc-acts", { role: "group", "aria-labelledby": "tmc-next-h" },
        ...decisions.map((a, n) => {
          const b = h(`button.btn.btn--sm${a.type === "dismiss" ? ".btn--ghost" : n === 0 ? ".btn--primary" : ""}`, { type: "button", "data-act": `op-${a.type}`, "data-target": i.id }, ACTION_LABEL[a.type](i));
          b.addEventListener("click", () => act({ type: a.type, incident: i.id }));
          return b;
        }));
      next = h("div.tmc-next", { "data-held": String(held) },
        h("p.tmc-next__h", { id: "tmc-next-h" }, held ? "Decision required now" : "Operator decision available"),
        h("p.tmc-next__x", {}, gateHelp(i, i.status) ?? ""), acts);
    } else {
      next = h("p.tmc-next.tmc-next--none", {}, !open ? "Incident closed. No further decisions." : i.status === "detected" ? "No decision yet: the TMC has not been notified."
        : i.status === "dispatched" ? "No decision yet: the simulated unit is travelling to the scene." : i.status === "recovering" ? "No decision yet: warnings are being withdrawn (recovery)."
        : "No operator decision is required at this stage.");
    }
    const row = (k, v) => h("div", {}, h("dt", {}, k), h("dd", {}, v));
    const activation = i.activation === "automatic" ? "Automatic, local (node logic)" : i.activation === "tmc_confirmed" ? "TMC-confirmed (human escalation)" : i.kind === "impact_during_maintenance" ? "None: local alarm suppressed in maintenance" : "—";
    const camCell = cams.length ? h("span.tmc-cams", {}, `${cams.join(", ")} (virtual CCTV, simulated; shown in the 3D corridor view) `,
      ...(v3d.available() ? cams.map((id) => { const b = h("button.btn.btn--sm.btn--ghost", { type: "button", "data-act": "view-cam", "data-target": id }, `View ${id}`); b.addEventListener("click", () => v3d.showCamera(id)); return b; }) : [])) : "—";
    incBody.replaceChildren(
      h("p.tmc-inc__title", {}, h("strong", {}, i.id), ` · ${KIND[i.kind]} · `, h("span.tmc-chip", { "data-open": String(open) }, statusText(i))),
      next, stepper,
      h("dl.tmc-dl", {},
        row("Node", i.node), row("Detected locally", fmtT(i.detectedAt)), row("TMC notified", i.notifiedAt == null ? "Not yet" : fmtT(i.notifiedAt)),
        i.kind === "node_offline" ? null : row("Warning activation", activation),
        i.kind === "node_offline" ? null : row("Propagated to", i.propagated.length ? i.propagated.join(", ") : "None"),
        row("Camera coverage", camCell)),
      h("p.tmc-note", {}, i.kind === "node_offline"
        ? "The TMC sees only missing heartbeats. The node's local behaviour while offline is not visible and is not modelled beyond its last report."
        : "Classification is by event type only. No severity scale, detection threshold, latency or response time is claimed."));
  }

  function renderInspector(s, n, lastHb, nodeInc) {
    if (!n) { insBody.replaceChildren(h("p.tmc-empty", {}, "Select a node in the schematic or the list.")); return; }
    const k = glyphKind(n);
    const row = (a, b) => h("div", {}, h("dt", {}, a), h("dd", {}, b));
    const thr = states.STATE_DEFAULTS.impact_threshold_g;
    const why = invalidReason(s, { type: "maintenance", node: n.id, on: !n.maintenance });
    const mBtn = h("button.btn.btn--sm.btn--ghost", { type: "button", "data-act": "maintenance", "data-target": n.id, disabled: !!why, "aria-describedby": why ? "tmc-maint-why" : null },
      n.maintenance ? "End maintenance (field crew, simulated)" : "Start maintenance (field crew, simulated)");
    mBtn.addEventListener("click", () => act({ type: "maintenance", node: n.id, on: !n.maintenance }));
    insBody.replaceChildren(
      h("p.tmc-ins__id", {}, h("strong", {}, n.id), ` · schematic slot ${n.pos + 1} of ${NODES.length}`),
      h("dl.tmc-dl", {},
        row("Link", `${LINK_LABEL[n.link]}${lastHb != null ? ` · last heartbeat ${fmtT(lastHb)}` : ""}`),
        row(n.link === "offline" ? "Last reported state" : "Operating mode", `${GLYPH_TEXT[k === "offline" ? n.reported : k]}${n.link === "offline" ? ` (at ${fmtT(n.reportedAt)}; current local state not visible to the TMC)` : ""}`),
        row("Maintenance", n.maintenance ? "Active (amber; automatic emergency alarm suppressed)" : "Off"),
        row("Warning source", n.mode === "propagated_warning" ? `Propagated from ${n.warningFrom}` : n.activation === "automatic" ? "Local detection (automatic)" : n.activation === "tmc_confirmed" ? "TMC-confirmed escalation" : "—"),
        row("Corridor warning", n.corridorWarning ? `Received from ${n.corridorWarning.from} (${n.corridorWarning.incident}) at ${fmtT(n.corridorWarning.since)}${n.maintenance ? "; local indication stays amber (Assumed policy; maintenance/emergency LED priority unresolved)" : ""}` : "None"),
        row("Impact event", nodeInc && nodeInc.kind !== "node_offline" ? "Threshold exceeded (synthetic event). No acceleration value is shown: the sensor range is Pending validation (E01)." : "None"),
        row("Engine impact threshold", `${thr} g (source parameter, Pending validation E01)`)),
      ...(s.engineWarnings.length && nodeInc ? [h("p.tmc-note.tmc-note--warn", {}, `Engine warning: ${s.engineWarnings[0]}`)] : []),
      h("div.tmc-acts", {}, mBtn),
      ...(why ? [h("p.tmc-note", { id: "tmc-maint-why" }, `Unavailable: ${why}.`)] : []),
      h("p.tmc-note", {}, `Operating modes come from the engineering engine's conceptual state logic (${states.evidence}).`));
  }

  // The event list grows by prepending new entries while the recorded history only extends; any other change
  // (seek back, branch, scenario, filter) rebuilds it once.
  const logItem = (e) => h("li", { class: `tmc-log__e tmc-log__e--${e.source}${e.alert ? " is-alert" : ""}${e.rejected ? " is-rejected" : ""}` },
    h("time.tmc-log__t", {}, fmtT(e.t)), h("span.tmc-log__src", {}, SOURCE_LABEL[e.source]), h("span.tmc-log__x", {}, e.text));
  const evKey = (e) => `${e.t}|${e.source}|${e.text}`;
  function renderLog(s) {
    const only = tmcOnly.checked;
    const ev = only ? s.events.filter((e) => e.tmc) : s.events;
    const n = logKeys?.length ?? -1;
    if (n >= 0 && ev.length >= n && (n === 0 || evKey(ev[n - 1]) === logKeys[n - 1])) {
      if (ev.length === n) return;
      const add = ev.slice(n);
      logList.prepend(...add.map(logItem).reverse());
      logKeys.push(...add.map(evKey));
      while (logList.childElementCount > LOG_MAX) logList.lastElementChild.remove();
    } else {
      logKeys = ev.map(evKey);
      logList.replaceChildren(...ev.slice(-LOG_MAX).reverse().map(logItem));
    }
    logCount.textContent = `(${ev.length})`;
  }

  // ------------------------------------------------------------------ lifecycle
  clock.setSpeed(tmc().speed);
  goto(0);
  const unsub = store.subscribe((st2, slice, prev) => {
    if (slice !== "tmc") return;
    if (st2.tmc.actions !== prev.actions || st2.tmc.scenario !== prev.scenario) { lastKey = null; }
  });
  return {
    activate() { clock.setActive(true); v3d.activate(); },
    deactivate() { clock.setActive(false); v3d.deactivate(); },
    dispose() { clock.dispose(); v3d.dispose(); unsub(); root.replaceChildren(); delete el.dataset.module; },
    // Read-only inspection and control for tests and diagnostics (not public interface).
    inspect: () => ({ t: clock.t, applied: k, playing: clock.playing, speed: clock.speed, running: clock.running, held: snap ? holdAt(snap, snap.t) : false,
      snapshot: snap, hash: snap ? logHash(snap.events) : null, actions: tmc().actions, branchNotes: [...branchNotes],
      computeMs: computes ? computeMs / computes : 0, computes, domMs: domN ? domMs / domN : 0, domN, announced: live.textContent, said: saidOnce, v3d: v3d.inspect() }),
    play, pause, step, seek, back, act, replay, reset, setScenario, compute, load3d: () => v3d.load(),
    // M7 CP3 (story handover, view only): select a node for inspection. Never an action, the scenario or the timeline.
    selectNode: (id) => select({ selectedNode: id })
  };
}

// TMC styles load with the module, keeping the initial shell within its byte budget (S7).
function loadStyles() {
  const href = new URL("../../styles/tmc.css", import.meta.url).href;
  if ([...document.styleSheets].some((s) => s.href === href)) return Promise.resolve();
  return new Promise((resolve) => {
    const l = document.createElement("link");
    l.rel = "stylesheet"; l.href = href; l.onload = l.onerror = () => resolve();
    document.head.append(l);
  });
}
