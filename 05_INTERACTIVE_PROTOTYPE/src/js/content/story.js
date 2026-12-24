// Dark to Signal: story content and track (M7 CP1: Acts I and II; M7 CP2: Acts I to IV; M7 CP3: Acts V to VIII;
// M7 CP4: pacing, continuity and Presentation Mode framing).
//
// Units: fr = one frame (--frame-h). u = scroll position in the story track, in fr, 0 when the story section's top
// reaches the frame top (journey progress p = 1). The track is the story's scroll length; the pinned frame adds one fr.
//
// Beat classes (Director amendment, M7_DIRECTOR_DECISIONS_CP1.md §2; CP4 4.2): a beat is a MAJOR HOLD (the presenter
// stepper stops at its hold plateau) unless it is marked pass: a PASS-THROUGH beat plays inside the sequence that
// crosses it, with its authored duration and a short drift through its plateau (dwell, ms), and is never a stop.
// Everything between holds is a CONTINUOUS TRANSITION; SUB-BEATS (questions, energy layers, callouts, figures,
// scenario rows) flow inside a beat's authored sequence. CP4: 26 presenter stops (Arrival and the card excluded).
//
// CP2 production standard (Director creative direction, 20 Dec 2026): visual first; one dominant message at a time;
// progressive disclosure inside one sequence; text lengths are upper limits, not quotas.
// CP4 rhythm (Director 4.2): establish, event, reveal, transition; a beat's statement enters once its camera has
// settled (the camera arrives before the plateau and drifts through it). Presentation Mode claim framing (CLAUDE.md,
// 21 Dec 2026): evidence status is carried by the claim wording (proposed, target, simulated, concept, vision); the
// consolidated qualifications are in the transcript note and the project documentation.
//
// Figures: never written here. A "fig" item names engine keys; a "viz" panel is built once from StoryData's private
// runs (cinematic/panels.js), formatted exactly as the Lab and the Costing section format them. Between holds a figure
// is never interpolated (Director safeguard §4.3).
//
// CP4 (Acts V to VIII). Act V: the target selling price and the pilot corridor's deployment, on the corridor itself.
// Act VI continues on the deployed corridor: normal operation, a scripted incident (no crash physics), the upstream
// warning, the approaching driver, the TMC's human verification and recovery; then planned maintenance, with the crew
// activating the nodes before and at the work zone through the simulator's own per-node maintenance action (no
// automatic amber propagation). Act VII: the proposed commercial pathway, the DX-01 scheduled service in four stages,
// and the lifecycle aggregates on the corridor. Act VIII: the full circle to the closing frame, which holds.

export const STORY_VERSION = "M7-CP4";

/** Total story height in fr (pinned frame + track). Must equal --story-fr in styles/layout.css (static check S15, T50). */
export const STORY_FR = 49.55;
export const HOLD_FR = 0.25;                     // hold plateau at the end of each beat

export const ACTS = Object.freeze([
  { id: "I", title: "The infrastructure problem", built: true },
  { id: "II", title: "Invisible energy and reveal", built: true },
  { id: "III", title: "Product intelligence", built: true },
  { id: "IV", title: "Engineering under changing conditions", built: true },
  { id: "V", title: "Target price and the pilot corridor", built: true },
  { id: "VI", title: "Operational intelligence", built: true },
  { id: "VII", title: "Commercial pathway and lifecycle", built: true },
  { id: "VIII", title: "Future vision", built: true }
]);

// start and span in fr; the hold is the last HOLD_FR of the span. pass: a pass-through beat (never a presenter stop;
// dwell: ms through its plateau). explore: the "Explore this" handover (Explore Mode only; section, state); kind
// "view" never changes an input, "lab-preset:*" is an input handover (captured and restorable, D-04).
// dur: the authored duration in ms of the sequence part that arrives at this beat's hold (contract §25.7).
// frame: camera-aware composition at the hold (compose.js): the product's projected box is kept on `side` of the
// text zone `clear`, eased in over [from, to] (u).
export const BEATS = Object.freeze([
  { id: "I.1", act: "I", start: 0, span: 1.2, dur: 3400, label: "Road-level opening" },
  { id: "I.2", act: "I", start: 1.2, span: 0.85, dur: 2600, pass: true, dwell: 1800, label: "Dark zone" },
  { id: "I.3", act: "I", start: 2.05, span: 0.85, dur: 3200, label: "The data gap" },
  { id: "I.4", act: "I", start: 2.9, span: 1.05, dur: 3800, label: "The concessionaire's decision", explore: { section: "commercial", state: "need", label: "Explore the need" } },
  { id: "II.1", act: "II", start: 3.95, span: 0.9, dur: 3200, pass: true, dwell: 1400, label: "The world recedes" },
  { id: "II.2", act: "II", start: 4.85, span: 1.35, dur: 5400, label: "Three invisible conditions" },
  { id: "II.3", act: "II", start: 6.2, span: 1.15, dur: 5200, label: "Convergence and reveal", frame: { side: "above", clear: "centre", from: 6.9, to: 7.1 } },
  { id: "II.4", act: "II", start: 7.35, span: 0.9, dur: 3000, label: "The product, in place", frame: { side: "right", clear: "lower", from: 7.5, to: 8 }, explore: { section: "explorer", state: "xp-overview", label: "Explore the product" } },
  // Act III · Product intelligence (studio void; frozen geometry; registry explode vectors; catalogue subsystems)
  { id: "III.1", act: "III", start: 8.25, span: 1.15, dur: 5200, label: "Lift-off and identity", frame: { side: "right", clear: "lower", from: 8.9, to: 9.15 }, explore: { section: "explorer", state: "xp-front", label: "Explore the enclosure" } },
  { id: "III.2", act: "III", start: 9.4, span: 0.85, dur: 3400, pass: true, dwell: 1800, label: "Optics", frame: { side: "right", clear: "lower", from: 9.8, to: 10 }, explore: { section: "explorer", state: "xp-pod", label: "Explore the optics" } },
  { id: "III.3", act: "III", start: 10.25, span: 0.85, dur: 4200, pass: true, dwell: 1800, label: "Heat interface", frame: { side: "right", clear: "lower", from: 10.7, to: 10.85 }, explore: { section: "lab", state: "lab-tab:thermal", label: "Explore the thermal model" } },
  { id: "III.4", act: "III", start: 11.1, span: 1.45, dur: 6800, label: "Progressive explode", explore: { section: "explorer", state: "xp-exploded", label: "Explore the exploded view" } },
  { id: "III.5", act: "III", start: 12.55, span: 1.2, dur: 5600, label: "Two harvests", frame: { side: "right", clear: "fig", from: 12.8, to: 13.3 }, explore: { section: "lab", state: "lab-tab:energy", label: "Explore the energy balance" } },
  { id: "III.6", act: "III", start: 13.75, span: 1.1, dur: 4800, pass: true, dwell: 2400, label: "Managed and stored", frame: { side: "right", clear: "fig", from: 14.0, to: 14.4 }, explore: { section: "lab", state: "lab-tab:storage", label: "Explore storage" } },
  { id: "III.7", act: "III", start: 14.85, span: 0.9, dur: 4000, label: "Light and signal", frame: { side: "right", clear: "lower", from: 15.1, to: 15.4 }, explore: { section: "lab", state: "lab-tab:optical", label: "Explore the optical model" } },
  { id: "III.8", act: "III", start: 15.75, span: 1.3, dur: 6000, pass: true, dwell: 1400, label: "Back on the rail", frame: { side: "right", clear: "lower", from: 16.5, to: 16.8 }, explore: { section: "explorer", state: "xp-overview", label: "Explore every component" } },
  // Act IV · Engineering under changing conditions (one composition re-lit across the source presets)
  { id: "IV.1", act: "IV", start: 17.05, span: 1.2, dur: 5600, label: "Normal conditions", frame: { side: "left", clear: "readout", from: 17.6, to: 17.95 }, explore: { section: "lab", state: "lab-preset:target_breeze", label: "Open this case in the Lab" } },
  { id: "IV.2", act: "IV", start: 18.25, span: 1, dur: 5100, label: "Monsoon", frame: { side: "left", clear: "readout", from: 18.32, to: 18.6 }, explore: { section: "lab", state: "lab-preset:monsoon", label: "Open this case in the Lab" } },
  { id: "IV.3", act: "IV", start: 19.25, span: 0.9, dur: 4400, pass: true, dwell: 2200, label: "High airflow", frame: { side: "left", clear: "readout", from: 19.3, to: 19.62 }, explore: { section: "lab", state: "lab-preset:slipstream", label: "Open this case in the Lab" } },
  { id: "IV.4", act: "IV", start: 20.15, span: 1.3, dur: 6000, label: "Comparison", frame: { side: "left", clear: "sheet", from: 20.25, to: 20.7 }, explore: { section: "lab", state: "lab-tab:energy", label: "Compare in the Lab" } },
  // Act V · Target price and the pilot corridor (the unit in the graphite ledger, then the corridor it is deployed on)
  { id: "V.1", act: "V", start: 21.45, span: 1.2, dur: 5200, label: "Target selling price", frame: { side: "left", clear: "viz", from: 22.0, to: 22.3 }, explore: { section: "costing", state: "unit", label: "Explore unit economics" } },
  { id: "V.2", act: "V", start: 22.65, span: 1.15, dur: 4200, pass: true, dwell: 900, label: "To the corridor" },
  { id: "V.3", act: "V", start: 23.8, span: 1.3, dur: 5400, label: "Pilot corridor", explore: { section: "costing", state: "corridor", label: "Explore deployment" } },
  // Act VI · Operational intelligence (simulated; the same deployed corridor and node)
  { id: "VI.1", act: "VI", start: 25.1, span: 1.5, dur: 6000, label: "Normal operation", explore: { section: "tmc", state: "tmc-node:N-006", label: "Open the TMC Command Centre" } },
  { id: "VI.2", act: "VI", start: 26.6, span: 1, dur: 4000, pass: true, dwell: 1000, label: "A vehicle approaches" },
  { id: "VI.3", act: "VI", start: 27.6, span: 1.5, dur: 6400, label: "Impact and detection", explore: { section: "tmc", state: "tmc-node:N-006", label: "Open the TMC Command Centre" } },
  { id: "VI.4", act: "VI", start: 29.1, span: 1.2, dur: 4900, pass: true, dwell: 1800, label: "Warning upstream" },
  { id: "VI.5", act: "VI", start: 30.3, span: 1.3, dur: 5200, label: "The approaching driver" },
  { id: "VI.6", act: "VI", start: 31.6, span: 1.1, dur: 4600, pass: true, dwell: 1800, label: "To the TMC" },
  { id: "VI.7", act: "VI", start: 32.7, span: 1.5, dur: 6400, label: "Verification", explore: { section: "tmc", state: "tmc-node:N-006", label: "Open the TMC Command Centre" } },
  { id: "VI.8", act: "VI", start: 34.2, span: 1.6, dur: 7600, label: "Response and recovery" },
  { id: "VI.9", act: "VI", start: 35.8, span: 1.5, dur: 7000, label: "Planned maintenance", explore: { section: "tmc", state: "tmc-node:N-009", label: "Open the work zone in the TMC" } },
  { id: "VI.10", act: "VI", start: 37.3, span: 1, dur: 4600, pass: true, dwell: 1400, label: "The driver's view of the work zone" },
  { id: "VI.11", act: "VI", start: 38.3, span: 1.2, dur: 5600, label: "Work complete" },
  // Act VII · Commercial pathway and lifecycle
  { id: "VII.1", act: "VII", start: 39.5, span: 1.7, dur: 15000, label: "The proposed pathway", explore: { section: "commercial", state: "ecosystem", label: "Explore the business model" } },
  { id: "VII.2", act: "VII", start: 41.2, span: 1.6, dur: 12000, label: "Scheduled service", frame: { side: "left", clear: "viz", from: 41.5, to: 41.7 }, explore: { section: "lifecycle", state: "lc-overview", label: "Explore lifecycle support" } },
  { id: "VII.3", act: "VII", start: 42.8, span: 1.3, dur: 6000, label: "Lifecycle cost on the corridor", explore: { section: "costing", state: "lifecycle", label: "Explore lifecycle cost" } },
  // Act VIII · Future vision (full circle: the operating node, the corridor, the vision, the closing frame)
  { id: "VIII.1", act: "VIII", start: 44.1, span: 1.2, dur: 5200, pass: true, dwell: 1200, label: "The node, operating" },
  { id: "VIII.2", act: "VIII", start: 45.3, span: 1.4, dur: 6000, pass: true, dwell: 1200, label: "A wider view" },
  { id: "VIII.3", act: "VIII", start: 46.7, span: 1.2, dur: 5200, label: "From invisible energy", explore: { section: "explorer", state: "xp-overview", label: "Explore the product" } }
]);
export const TRACK_END = 48.5;                   // Explore Mode only: the closing frame settles, then the page continues

/**
 * Act VI guided runs (Simulated; synthetic scenario data), applied by StoryData through the TMC simulator's own gate (a
 * step not yet available at its authored time is applied at the first time it is; a field action the simulator refuses
 * is not applied; nothing is forced). base: the TMC scenario the run starts from; baseline: the story's own starting
 * conditions (CP4: normal white guidance everywhere, no node in maintenance). trigger and steps: the incident and the
 * demonstration's authored TMC steps (ms). field: planned maintenance, [node, on, ms]: the simulator's per-node
 * maintenance action, set by the crew at the node (simulated NFC/reed trigger). node: the run's own node. end: last ms.
 */
export const OPS_PLAN = Object.freeze({
  impact: Object.freeze({ base: "impact", baseline: Object.freeze({ maintenance: Object.freeze([]) }), trigger: 1000,
    steps: Object.freeze([["acknowledge", 6000], ["verify", 7500], ["dispatch", 8500], ["clear", 30000]]), end: 36000 }),
  maintenance: Object.freeze({ base: "maintenance", baseline: Object.freeze({ maintenance: Object.freeze([]) }), trigger: null, node: "N-009",
    field: Object.freeze([["N-007", true, 2000], ["N-008", true, 2500], ["N-009", true, 3000], ["N-009", false, 12000], ["N-008", false, 12500], ["N-007", false, 13000]]), end: 15000 })
});
/**
 * VII.2 service sequence (u at which each maintenance visual state of the DX-01 "approve" sequence begins; the states
 * and their order come from the Lifecycle content via StoryData), shown as four stages: identify (identify, access,
 * isolate), remove, replace, restore (reassemble, reseal, normal). Illustrative, on the story's own product clone.
 */
export const SERVICE_U = Object.freeze({ "mv-identify": 41.62, "mv-access": 41.7, "mv-isolate": 41.78, "mv-remove": 41.86, "mv-replace": 42.06,
  "mv-reassemble": 42.26, "mv-reseal": 42.36, "mv-normal": 42.46 });
export const SERVICE_STAGES = Object.freeze([
  Object.freeze({ id: "identify", label: "Identify", from: "mv-identify" }), Object.freeze({ id: "remove", label: "Remove", from: "mv-remove" }),
  Object.freeze({ id: "replace", label: "Replace", from: "mv-replace" }), Object.freeze({ id: "restore", label: "Restore", from: "mv-reassemble" })
]);
/** Act V deployment order: nodes appear outward from the story's node (N-006), as a pilot would be laid out. */
export const DEPLOY_ORDER = Object.freeze(["N-006", "N-005", "N-007", "N-004", "N-008", "N-003", "N-009", "N-002", "N-010", "N-001", "N-011", "N-012"]);
export const DEPLOY_U = Object.freeze([24.3, 24.8]);
/**
 * Story position (u) to simulation time (ms), piecewise linear and monotonic (the story compresses and slows the
 * illustrative timeline; it is never a latency or response-time claim). Outside a scenario's span it is not shown.
 */
export const OPS_MAP = Object.freeze({
  impact: Object.freeze({ span: [25.1, 35.8], pts: Object.freeze([[25.1, 0], [28.25, 990], [28.32, 1000], [29.1, 1300], [29.45, 1550], [30.0, 3200], [30.3, 3300], [31.6, 3400],
    [32.0, 3500], [32.45, 3800], [32.7, 3900], [33.45, 6000], [33.65, 7500], [33.85, 8500], [34.2, 9000], [34.85, 28500], [35.0, 30000], [35.4, 32000], [35.5, 32500], [35.8, 36000]]) }),
  maintenance: Object.freeze({ span: [35.8, 39.5], pts: Object.freeze([[35.8, 0], [36.2, 1000], [36.5, 1900], [36.85, 3000], [37.3, 4000], [38.3, 8000], [38.6, 11000], [38.95, 13000], [39.5, 15000]]) })
});
/**
 * Presenter sequences outside the beats (ms): Arrival top -> story card (the hero handover), the settle to the nearest
 * hold when Presentation Mode is entered mid-story; reverse: backward sequences play the same authored path at this
 * fraction of the forward duration. (CP4: no exit sequence; the final hold is the end of Presentation Mode.)
 */
export const SEQ = Object.freeze({ arrival: 2400, settle: 700, reverse: 0.6 });

/** Act IV source presets, in story order, with the Director's plain names (storyboard IV: source labels kept, C9). */
export const SCENARIOS = Object.freeze([
  { preset: "target_breeze", plain: "Normal conditions", beat: "IV.1" },
  { preset: "monsoon", plain: "Monsoon", beat: "IV.2" },
  { preset: "slipstream", plain: "High airflow", beat: "IV.3" }
]);
/** IV.4 comparison rows: the three scenes plus the optional dead-still case, shown as data only (no scene built). */
export const COMPARE = Object.freeze(["target_breeze", "monsoon", "slipstream", "dead_still"]);
/** The comparison sheet's 18 degree wipe (u): in, out. Drives --sheet (CSS) in 3D and 2D alike. */
export const SHEET = Object.freeze([20.2, 20.5, 21.45, 21.62]);

// Text items. zone: where it sits; at: entrance start (u); out: exit start (u). Entrance 0.06 fr, exit 0.04 fr
// (storyboard B.8). role "fig": an engine figure (filled from StoryData; fig = { key, preset, label, note }).
// role "readout" / "row" / "sheet-head": Act IV instrument items, built from StoryData by the story section.
// CP4: no micro-disclaimer lines; claim wording carries the evidence status (CLAUDE.md, Presentation Mode framing).
export const TEXT = Object.freeze([
  { id: "t-I1", beat: "I.1", zone: "lower", role: "statement", at: 0.62, out: 1.22, text: "Every night, this road carries traffic through the dark." },
  { id: "t-I2a", beat: "I.2", zone: "lower", role: "statement", at: 1.46, out: 2.07, text: "Some stretches stay unlit. Some bends carry more risk.", check: "SRC-02" },
  { id: "t-I2b", beat: "I.2", zone: "lower", role: "support", at: 1.56, out: 2.07, text: "At the barrier itself, there is little to see by and little to measure.", check: "SRC-02" },
  // I.3: the three conceptual markers appear first, one at a time, as the schematic sweeps along the corridor; the
  // statement follows once they are placed, and the markers then recede so the headline is the one focal point.
  { id: "t-I3a", beat: "I.3", zone: "lower", role: "statement", at: 2.44, out: 2.92, text: "The gap is not only light. It is information." },
  { id: "t-I3b", beat: "I.3", zone: "lower", role: "support", at: 2.5, out: 2.92, text: "Before installing anything, an operator needs evidence from the site itself.", check: "SRC-02" },
  // I.4: the markers have left (2.92-2.98) before the first question; the schematic recedes behind the questions.
  { id: "t-I4q1", beat: "I.4", zone: "side", role: "question", at: 3.12, out: 3.97, text: "Where would it help?" },
  { id: "t-I4q2", beat: "I.4", zone: "side", role: "question", at: 3.3, out: 3.97, text: "What would it cost over its life?" },
  { id: "t-I4q3", beat: "I.4", zone: "side", role: "question", at: 3.48, out: 3.97, text: "How would it be operated?" },
  { id: "t-I4f", beat: "I.4", zone: "side", role: "support", at: 3.6, out: 3.97, text: "Not every corridor needs this. The question is where it is worth testing." },
  { id: "t-II1", beat: "II.1", zone: "lower", role: "statement", at: 4.4, out: 4.87, text: "Look closer at the barrier." },
  { id: "t-II2h", beat: "II.2", zone: "layer", role: "layer", at: 4.98, out: 6.22, text: "Heat held in the rail.", energy: "thermal" },
  { id: "t-II2a", beat: "II.2", zone: "layer", role: "layer", at: 5.26, out: 6.22, text: "Air moved by traffic.", sub: "It cools the heatsink; it is not harvested.", energy: "air" },
  { id: "t-II2v", beat: "II.2", zone: "layer", role: "layer", at: 5.54, out: 6.22, text: "Vibration in the barrier.", energy: "kinetic" },
  { id: "t-II2s", beat: "II.2", zone: "lower", role: "statement", at: 5.8, out: 6.22, text: "Small, local, still unmeasured." },
  { id: "t-II3", beat: "II.3", zone: "centre", role: "wordmark", at: 6.98, out: 7.37, text: "TK-HEH · HYPRN-67" },
  { id: "t-II4", beat: "II.4", zone: "lower", role: "statement", at: 7.72, out: 8.27, text: "A proposed retrofit node for the guardrail that is already there." },
  // ---- Act III. Lift-off is a visual pause (8.25-8.9); then the identity macro.
  { id: "t-III1", beat: "III.1", zone: "lower", role: "statement", at: 8.94, out: 9.42, text: "A compact enclosure, designed around the rail." },
  { id: "t-III1m", beat: "III.1", zone: "lower", role: "micro", at: 9.0, out: 9.42, fig: { key: "envelope" }, text: "Nominal design envelope" },
  { id: "t-III2", beat: "III.2", zone: "lower", role: "statement", at: 9.84, out: 10.27, text: "Directional light, aimed at the driver." },
  // III.3: one sequence, two points revealed with the camera: the rear (heat in), then the copper fins (heat out)
  { id: "t-III3a", beat: "III.3", zone: "lower", role: "statement", at: 10.46, out: 11.12, text: "Heat in through the back." },
  { id: "t-III3b", beat: "III.3", zone: "lower", role: "support", at: 10.72, out: 11.12, text: "Out through copper.", energy: "thermal" },
  // III.4: no headline; the subsystems separate one at a time, each named by its catalogue label (CALLOUTS)
  // III.5: thermal first, then kinetic, each with its figure in its energy colour
  { id: "t-III5t", beat: "III.5", zone: "fig", role: "fig", at: 12.86, out: 13.77, energy: "thermal", text: "Thermoelectric harvest", fig: { key: "E_TEG_day", preset: "target_breeze", unit: "mWh/day", label: "TEG energy per day", note: "Calculated · default case" } },
  { id: "t-III5k", beat: "III.5", zone: "fig", role: "fig", at: 13.3, out: 13.77, energy: "kinetic", text: "Piezoelectric harvest", fig: { key: "E_piezo_day", preset: "target_breeze", unit: "mWh/day", label: "Piezoelectric energy", note: "Model input: a fixed daily figure" } },
  { id: "t-III6", beat: "III.6", zone: "lower", role: "statement", at: 13.96, out: 14.87, text: "Small harvests, managed carefully." },
  { id: "t-III6a", beat: "III.6", zone: "fig", role: "fig", at: 14.24, out: 14.87, energy: "stored", text: "Usable storage", fig: { key: "E_batt_usable", preset: "target_breeze", unit: "mWh", label: "Usable battery energy", note: "Calculated · theoretical" } },
  { id: "t-III6b", beat: "III.6", zone: "fig", role: "fig", at: 14.4, out: 14.87, energy: "stored", text: "Zero-harvest reserve", fig: { key: "N_monsoon", preset: "target_breeze", unit: "days", label: "Zero-harvest reserve", note: "Calculated · theoretical, normal load" } },
  { id: "t-III7", beat: "III.7", zone: "lower", role: "statement", at: 15.2, out: 15.77, text: "Light for the driver. A signal for the operator." },
  // III.8: reassembly is a visual pause
  // ---- Act IV. One persistent readout zone; each scenario's exact values cross-fade in place (no interpolation)
  { id: "r-IV1", beat: "IV.1", zone: "readout", role: "readout", at: 17.62, out: 18.38, scenario: "target_breeze", text: "Normal conditions" },
  { id: "r-IV2", beat: "IV.2", zone: "readout", role: "readout", at: 18.4, out: 19.36, scenario: "monsoon", text: "Monsoon" },
  { id: "r-IV3", beat: "IV.3", zone: "readout", role: "readout", at: 19.38, out: 20.22, scenario: "slipstream", text: "High airflow" },
  { id: "t-IV4h", beat: "IV.4", zone: "sheet", role: "sheet-head", at: 20.42, out: 21.47, text: "Modelled daily energy balance by source scenario" },
  { id: "t-IV4r1", beat: "IV.4", zone: "sheet", role: "row", at: 20.52, out: 21.47, scenario: "target_breeze", text: "Normal conditions" },
  { id: "t-IV4r2", beat: "IV.4", zone: "sheet", role: "row", at: 20.64, out: 21.47, scenario: "monsoon", text: "Monsoon" },
  { id: "t-IV4r3", beat: "IV.4", zone: "sheet", role: "row", at: 20.76, out: 21.47, scenario: "slipstream", text: "High airflow" },
  { id: "t-IV4r4", beat: "IV.4", zone: "sheet", role: "row", at: 20.88, out: 21.47, scenario: "dead_still", text: "Dead-still traffic" },
  // ---- Act V. "viz": a panel built once from StoryData's private projections (cinematic/panels.js); text = its heading.
  // Statements sit in the note zone (lower left), panels in the viz zone (right): never over each other.
  { id: "v-V1", beat: "V.1", zone: "viz", role: "viz", viz: "price", at: 22.14, out: 22.67, text: "Target selling price" },
  { id: "t-V1", beat: "V.1", zone: "note", role: "statement", at: 22.3, out: 22.67, text: "One node. One target price for the pilot." },
  { id: "v-V3", beat: "V.3", zone: "viz", role: "viz", viz: "deploy", at: 24.5, out: 25.12, text: "Pilot corridor · proposed deployment" },
  { id: "t-V3", beat: "V.3", zone: "note", role: "statement", at: 24.62, out: 25.12, text: "From one node to a pilot corridor." },
  // ---- Act VI. The deployed corridor, simulated: normal operation, one incident, then planned maintenance.
  { id: "t-VI1", beat: "VI.1", zone: "lower", role: "statement", at: 26.1, out: 26.62, text: "Night on the pilot corridor. White guidance, node by node." },
  { id: "t-VI1s", beat: "VI.1", zone: "lower", role: "support", at: 26.18, out: 26.62, text: "What follows is a simulated demonstration with synthetic data." },
  { id: "t-VI3", beat: "VI.3", zone: "lower", role: "statement", at: 28.82, out: 29.12, text: "Impact at N-006. The node detects it and turns red." },
  { id: "t-VI4", beat: "VI.4", zone: "lower", role: "statement", at: 29.9, out: 30.32, text: "The warning travels upstream." },
  { id: "t-VI5", beat: "VI.5", zone: "lower", role: "statement", at: 31.05, out: 31.62, text: "Approaching drivers see red before they reach the scene." },
  { id: "v-VI6", beat: "VI.6", zone: "viz", role: "viz", viz: "tmc-alert", at: 32.2, out: 32.72, text: "TMC · alert" },
  { id: "t-VI6", beat: "VI.6", zone: "note", role: "statement", at: 32.3, out: 32.72, text: "The gateway reports to the Traffic Management Centre." },
  { id: "c-VI7", beat: "VI.7", zone: "cam", role: "viz", viz: "cctv", at: 33.4, out: 34.22, text: "CAM-02 · CCTV" },
  { id: "v-VI7", beat: "VI.7", zone: "viz", role: "viz", viz: "tmc-decide", at: 33.42, out: 34.22, text: "TMC · verification" },
  { id: "t-VI7", beat: "VI.7", zone: "note", role: "statement", at: 33.8, out: 34.22, text: "A person verifies on CCTV. A person decides." },
  { id: "v-VI8", beat: "VI.8", zone: "viz", role: "viz", viz: "tmc-recover", at: 34.8, out: 35.82, text: "TMC · response and recovery" },
  { id: "t-VI8", beat: "VI.8", zone: "note", role: "statement", at: 35.42, out: 35.82, text: "Cleared. The corridor returns to white." },
  { id: "v-VI9", beat: "VI.9", zone: "viz", role: "viz", viz: "tmc-maint", at: 35.92, out: 37.32, text: "TMC · planned maintenance" },
  { id: "t-VI9", beat: "VI.9", zone: "note", role: "statement", at: 36.92, out: 37.32, text: "Planned works: the crew sets amber around the work zone." },
  { id: "t-VI10", beat: "VI.10", zone: "lower", role: "statement", at: 37.95, out: 38.32, text: "Drivers see amber ahead of the work zone." },
  { id: "v-VI11", beat: "VI.11", zone: "viz", role: "viz", viz: "tmc-done", at: 38.9, out: 39.52, text: "TMC · works complete" },
  { id: "t-VI11", beat: "VI.11", zone: "note", role: "statement", at: 39.08, out: 39.52, text: "Work complete. White guidance restored." },
  // ---- Act VII
  { id: "v-VII1", beat: "VII.1", zone: "viz", role: "viz", viz: "eco", at: 39.9, out: 41.22, text: "Proposed commercial pathway" },
  { id: "t-VII1", beat: "VII.1", zone: "note", role: "statement", at: 40.84, out: 41.22, text: "From one technology to safer roads." },
  { id: "v-VII2", beat: "VII.2", zone: "viz", role: "viz", viz: "service", at: 41.55, out: 42.82, text: "DX-01 · scheduled cell replacement" },
  { id: "t-VII2", beat: "VII.2", zone: "note", role: "statement", at: 42.42, out: 42.82, text: "Planned, not a fault: one cell, replaced on schedule." },
  { id: "v-VII3", beat: "VII.3", zone: "viz", role: "viz", viz: "lcc", at: 43.5, out: 44.12, text: "Lifecycle cost per node" },
  { id: "t-VII3", beat: "VII.3", zone: "note", role: "statement", at: 43.72, out: 44.12, text: "Planned service is part of the lifecycle cost." },
  // ---- Act VIII (VIII.1 is a visual moment: the node operating, then the corridor)
  { id: "t-VIII2", beat: "VIII.2", zone: "lower", role: "statement", at: 46.2, out: 46.72, text: "A vision: guardrails that sense, warn and report." },
  { id: "t-VIII3", beat: "VIII.3", zone: "centre", role: "card", at: 47.3, out: 48.15, pre: "HYPRN-67", text: "From Invisible Energy to Intelligent Infrastructure.", sub: "The next step: a pilot corridor." }
]);

/**
 * Annotations (contract §25.8): a ring on a stem above a projected 3D point and a label, placed clear of every text
 * zone by compose.js. anchor: the stage point it follows (site, barrier, ops: I.3 conceptual markers; sub:<id>: a
 * catalogue subsystem's current centre in III.4). Callout labels are the catalogue's subsystem labels, filled from
 * StoryData (never written here). at/out: entrance and exit (u); recede: [from, to, floor] after the statement.
 * CP5B (Director §5): the Act VII pathway steps (path: a commercial PATHWAY step id; ring: its number), labelled with the
 * step's party from content/commercial.js, on the scene each shot shows (the node; the corridor, its gateway and the
 * N-009 work-zone node; the road). Labels only: no arrangement is implied by a position.
 * p2d: the 2D fallback position (fraction of the frame). No measurement is implied by any marker.
 */
export const MARKERS = Object.freeze([
  { id: "m-site", text: "Site conditions?", at: 2.2, out: 2.92, anchor: "site", recede: [2.44, 2.5, 0.55], p2d: [0.36, 0.6] },
  { id: "m-energy", text: "Energy available?", at: 2.27, out: 2.92, anchor: "barrier", recede: [2.44, 2.5, 0.55], p2d: [0.55, 0.56] },
  { id: "m-ops", text: "Operational status?", at: 2.33, out: 2.92, anchor: "ops", recede: [2.44, 2.5, 0.55], p2d: [0.72, 0.5] },
  { id: "c-optical", text: null, sub: "optical", at: 11.6, out: 12.57, anchor: "sub:optical", p2d: [0.7, 0.34] },
  { id: "c-electronics", text: null, sub: "electronics_comms", at: 11.74, out: 12.57, anchor: "sub:electronics_comms", p2d: [0.62, 0.62] },
  { id: "c-storage", text: null, sub: "storage_power", at: 11.88, out: 12.57, anchor: "sub:storage_power", p2d: [0.5, 0.3] },
  { id: "c-vibration", text: null, sub: "vibration", at: 12.02, out: 12.57, anchor: "sub:vibration", p2d: [0.38, 0.66] },
  { id: "c-thermal", text: null, sub: "thermal", at: 12.16, out: 12.57, anchor: "sub:thermal", p2d: [0.3, 0.38] },
  { id: "p-tkheh", text: null, path: "tkheh", ring: "1", at: 39.92, out: 40.12, anchor: "path:node", recede: [40, 40.04, 0.6], p2d: [0.32, 0.4] },
  { id: "p-gentari", text: null, path: "gentari", ring: "2", at: 40, out: 40.12, anchor: "path:rail", p2d: [0.42, 0.56] },
  { id: "p-concessionaire", text: null, path: "concessionaire", ring: "3", at: 40.36, out: 40.57, anchor: "path:corridor", recede: [40.42, 40.46, 0.6], p2d: [0.3, 0.55] },
  { id: "p-tmc", text: null, path: "tmc", ring: "4", at: 40.42, out: 40.57, anchor: "path:gateway", recede: [40.48, 40.52, 0.6], p2d: [0.4, 0.4] },
  { id: "p-support", text: null, path: "support", ring: "5", at: 40.48, out: 40.57, anchor: "path:n9", p2d: [0.5, 0.5] },
  { id: "p-roadusers", text: null, path: "roadusers", ring: "6", at: 40.73, out: 41.22, anchor: "path:road", p2d: [0.36, 0.55] }
]);
export const MARKER_IN = 0.06, MARKER_OUT = 0.06;

/** Static composition text (narrow screens, reduced motion, no script): the same lines in reading order. */
export const STATIC_ORDER = Object.freeze(BEATS.map((b) => b.id));

/** The transcript's consolidated note (CP4: once, instead of per-beat micro lines). */
export const STORY_NOTE = "About this story: the corridor, traffic, weather and energy visuals are illustrative, not a real route or modelled output; the product is the HYPRN-67 visual model of a proposed node, with a mounting concept that is assumed, not approved. Engineering figures are the model's calculated outputs for its source presets, not field measurements. The target selling price and the pilot corridor are proposed figures from the cost model's default case, not market findings. The incident and the planned maintenance are simulated TMC demonstrations with synthetic data and compressed, illustrative timing; vehicle motion is scripted (no crash physics) and nothing implies validated detection performance. MySiRENS integration, Gentari's role as sole distributor and every commercial arrangement are proposed only. The future corridor is a vision.";
