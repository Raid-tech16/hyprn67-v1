// Lifecycle & Customer Support content (M6 CP3). Text and workflow definitions only: no figures, no logic.
//
// The eight diagnostic states were reviewed by the Director (CP2 closeout §11, approved in principle; state names
// approved for CP3). Every entry is a simulation for an academic proof of concept:
//  - scheduled events come from the cost model's replacement and inspection schedule (assumed, time-based);
//  - operational observations come from the M5 TMC demonstration simulation (synthetic, illustrative timing);
//  - the lens finding is an illustrative operator inspection finding (no automatic detection);
//  - the energy advisory is a modelled engineering result, not a hardware fault.
// No measured health, detection capability, threshold, response time, warranty or service commitment is stated.

export const SIM_NOTE = "Academic proof of concept. Simulated maintenance and support: no live asset data, real hardware control, service dispatch, customer communication or data transmission.";
export const SERVICE_NOTE = "Illustrative service concept. Parts move along the 3D model's assembly explode directions; this is not a validated removal order, access method or maintenance procedure. It does not imply the enclosure can be opened safely at the roadside or beside live traffic: work location, traffic management and procedure are not defined.";
export const LED_NOTE = "Amber during the demonstration follows the TMC simulation's maintenance mode (illustrative).";
export const SUPPORT_NOTE = "Session-only simulated support log. No personal data, account or submission; nothing leaves this page. Warranty terms are proposed and unset; no response time or service level is stated.";

export const CATEGORY = Object.freeze({
  scheduled: { label: "Scheduled lifecycle event", short: "Scheduled", note: "From the cost model's replacement or inspection schedule. Time-based on assumed intervals; not a measured condition." },
  observation: { label: "Simulated operational observation", short: "Simulated observation", note: "From the TMC demonstration simulation: synthetic scenario data and illustrative timing." },
  finding: { label: "Illustrative inspection finding", short: "Inspection finding", note: "Recorded by a person during an inspection in this simulation. No automatic damage detection is claimed." },
  advisory: { label: "Engineering advisory (modelled)", short: "Engineering advisory", note: "A design-model result for a scenario. Not a hardware fault and not a field measurement." }
});

/** Workflow steps shared by every case (adapted per category: not every case reaches a replacement). */
export const STEPS = Object.freeze([
  ["select", "Observation"], ["review", "Evidence"], ["identify", "Asset"], ["proposal", "Proposed action"],
  ["decision", "Decision"], ["action", "Action"], ["record", "Record"], ["close", "Verify and close"]
]);

/** Maintenance visual states (reusable by M7). Applied to the shared 3D view, or shown as text without WebGL. */
export const MV = Object.freeze({
  "mv-normal": { label: "Normal assembled state", short: "Normal" },
  "mv-identify": { label: "Component identified", short: "Identify" },
  "mv-access": { label: "Access view (enclosure translucent)", short: "Access" },
  "mv-isolate": { label: "Component isolated", short: "Isolate" },
  "mv-remove": { label: "Illustrative removal", short: "Remove" },
  "mv-replace": { label: "Replacement positioning", short: "Replace" },
  "mv-reassemble": { label: "Reassembled", short: "Reassemble" },
  "mv-reseal": { label: "Enclosure reseal (perimeter gasket)", short: "Reseal" }
});
const REPLACE_SEQ = ["mv-identify", "mv-access", "mv-isolate", "mv-remove", "mv-replace", "mv-reassemble", "mv-reseal", "mv-normal"];
const LENS_SEQ = ["mv-identify", "mv-access", "mv-isolate", "mv-remove", "mv-replace", "mv-reassemble", "mv-normal"];
const VISIT_SEQ = ["mv-identify", "mv-access", "mv-normal"];

/** Gateway demonstration states (schematic; no detailed gateway model exists). */
export const GW_STATES = Object.freeze({
  "gw-due": "Affected group identified",
  "gw-swap": "Gateway swapped (simulated)",
  "gw-notify": "TMC notified (simulated message)",
  "gw-restored": "Group reporting through the replacement gateway (simulated)"
});
const GW_SEQ = ["gw-due", "gw-swap", "gw-notify", "gw-restored"];

export const STATUS = Object.freeze({
  open: "Open", review: "Under review", decision: "Awaiting decision", progress: "Approved · in progress (simulated)",
  recorded: "Action recorded", resolved: "Closed · resolved", no_action: "Closed · no further action", deferred: "Deferred",
  dismissed: "Dismissed", referred: "Referred", withdrawn: "Withdrawn · not completed"
});

const finScheduled = "Included in the modelled life-cycle cost as a scheduled replacement event (aggregate figures only; no per-event cost is shown).";
const finNone = "No separately modelled cost. This observation is not added to the financial model, and no cost is estimated for it.";

/**
 * Diagnostic catalogue DX-01 … DX-08. evidence: vocabulary kind (core/evidence.js). components: registered IDs to identify
 * (none means no component is implicated). seq: maintenance or gateway demonstration sequence for an approving decision.
 */
export const DX = Object.freeze([
  {
    id: "DX-01", state: "dx-cell-due", category: "scheduled", evidence: "assumed", replacement: "RPL-CELL",
    title: "Scheduled cell replacement", asset: "Energy cell and enclosure seals (all nodes in the deployment)", components: ["H67-B-CELL-01", "H67-I-GASK-01"],
    trigger: "A cell replacement year in the cost model's schedule for the current study period.",
    symptom: "Scheduled replacement due.",
    limitation: "The interval is an assumed, time-based planning value. It is not a measured battery-health or state-of-charge result; no cell monitoring is modelled. The schedule includes an enclosure reseal; no ingress-protection rating is claimed for it.",
    proposed: "Review and approve a replacement campaign for the deployment, with the enclosure reseal the schedule includes.",
    finance: finScheduled,
    decisions: [
      { id: "approve", label: "Approve replacement campaign", seq: REPLACE_SEQ,
        outcomes: [{ id: "done", label: "Campaign completed (simulated): close", status: "resolved", resolution: "Cell replacement campaign completed in the simulation; nodes returned to the normal assembled state." }] },
      { id: "defer", label: "Defer to the next planning review", seq: null,
        outcomes: [{ id: "deferred", label: "Record deferral", status: "deferred", resolution: "Deferred by the reviewer; the scheduled event stays in the plan." }] }
    ]
  },
  {
    id: "DX-02", state: "dx-supercap-due", category: "scheduled", evidence: "assumed", replacement: "RPL-SCAP",
    title: "Supercapacitor replacement and reseal", asset: "Supercapacitor pack and enclosure seals (all nodes)", components: ["H67-B-SCAP-01", "H67-I-GASK-01"],
    trigger: "A supercapacitor replacement year in the cost model's schedule for the current study period.",
    symptom: "Scheduled replacement due, with enclosure reseal.",
    limitation: "Time-based on an assumed interval; no capacitance or seal-integrity measurement. Resealing is part of the planned work; this simulation does not claim that it restores or certifies an ingress-protection rating. The O-rings have no 3D geometry; the perimeter gasket stands for the reseal.",
    proposed: "Review and approve replacement with reseal for the deployment.",
    finance: finScheduled,
    decisions: [
      { id: "approve", label: "Approve replacement with reseal", seq: REPLACE_SEQ,
        outcomes: [{ id: "done", label: "Replacement and reseal completed (simulated): close", status: "resolved", resolution: "Supercapacitor replaced and enclosure resealed in the simulation; no ingress-protection rating is claimed." }] },
      { id: "defer", label: "Defer to the next planning review", seq: null,
        outcomes: [{ id: "deferred", label: "Record deferral", status: "deferred", resolution: "Deferred by the reviewer; the scheduled event stays in the plan." }] }
    ]
  },
  {
    id: "DX-03", state: "dx-gateway-due", category: "scheduled", evidence: "assumed", replacement: "RPL-GW",
    title: "Gateway replacement", asset: "Gateway and the node group it serves", components: [],
    trigger: "A gateway replacement year in the cost model's schedule for the current study period.",
    symptom: "Gateway replacement due; the node group it serves is affected while it is swapped.",
    limitation: "Time-based on an assumed interval; no gateway telemetry or health data is modelled. The node-to-gateway grouping is an illustrative even split of the engine's node and gateway counts, not a network design. No detailed gateway model exists, so a schematic is shown.",
    proposed: "Plan a gateway swap and notify the TMC operator of the affected group.",
    finance: finScheduled,
    decisions: [
      { id: "approve", label: "Approve gateway swap", seq: GW_SEQ, gateway: true,
        outcomes: [{ id: "done", label: "Swap completed (simulated): close", status: "resolved", resolution: "Gateway swapped in the simulation; the TMC was sent a simulated notice. No M5 operational state was changed." }] },
      { id: "defer", label: "Defer to the next planning review", seq: null,
        outcomes: [{ id: "deferred", label: "Record deferral", status: "deferred", resolution: "Deferred by the reviewer; the scheduled event stays in the plan." }] }
    ]
  },
  {
    id: "DX-04", state: "dx-node-silent", category: "observation", evidence: "simulated", tmc: "offline",
    title: "Node not reporting", asset: "One node (TMC demonstration corridor)", components: [],
    trigger: "TMC simulation scenario “Node N-011 stops reporting”: missed heartbeats until the TMC marks the node offline.",
    symptom: "Node not reporting. The last state the TMC received is shown; the node's current local state is not visible to the TMC.",
    limitation: "Loss of reporting is a communication observation, not a confirmed hardware failure. The simulation cannot tell the cause apart.",
    causes: ["Radio link to the gateway", "Gateway or backhaul", "Power or energy supply at the node", "Node hardware"],
    proposed: "Review remotely, then send an inspection if the node stays silent. A replacement is decided only after inspection.",
    finance: finNone,
    decisions: [
      { id: "inspect", label: "Acknowledge and dispatch an inspection", sim: ["acknowledge", "dispatch"], seq: VISIT_SEQ, visit: true,
        outcomes: [
          { id: "restored", label: "Reporting restored on site: confirm restoration", sim: ["clear"], status: "resolved", resolution: "Inspection visit (simulated); restoration confirmed by the operator. No component replaced." },
          { id: "refer", label: "Hardware issue found: refer for a replacement decision", status: "referred", resolution: "Inspection finding recorded (simulated). Referred for a separate, human replacement decision; no component was identified in this simulation." }] },
      { id: "observe", label: "Acknowledge and keep under remote observation", sim: ["acknowledge"], seq: null,
        outcomes: [{ id: "observe", label: "Record remote observation", status: "deferred", resolution: "Acknowledged; kept under remote observation. No site visit yet." }] }
    ]
  },
  {
    id: "DX-05", state: "dx-lens-reported", category: "finding", evidence: "simulated",
    title: "Lens damage reported", asset: "Impact lens and optical pod", components: ["H67-O-LENS-01"],
    trigger: "An operator records a lens-damage finding during an inspection in this simulation.",
    symptom: "Lens damage reported (inspection finding).",
    limitation: "Illustrative finding entered by a person. The product has no automatic damage detection in this model. The cost model carries an expected-damage allowance; that is a planning assumption, not a measured damage rate.",
    proposed: "Review the finding and approve a replacement request, schedule a further inspection, or dismiss it.",
    finance: "The modelled annual OPEX already carries an expected lens-damage allowance. This finding is not added again (no double counting) and no individual replacement cost is shown.",
    decisions: [
      { id: "approve", label: "Approve replacement request", seq: LENS_SEQ,
        outcomes: [{ id: "done", label: "Lens replaced (simulated): close", status: "resolved", resolution: "Lens replacement completed in the simulation after human approval." }] },
      { id: "inspect", label: "Schedule a further inspection", seq: null,
        outcomes: [{ id: "later", label: "Record inspection request", status: "deferred", resolution: "Further inspection requested; no replacement yet." }] },
      { id: "dismiss", label: "Dismiss the finding", seq: null,
        outcomes: [{ id: "dismissed", label: "Record dismissal", status: "dismissed", resolution: "Finding dismissed by the reviewer; no action." }] }
    ]
  },
  {
    id: "DX-06", state: "dx-energy-deficit", category: "advisory", evidence: "calculated",
    title: "Energy balance advisory", asset: "Node energy system (design model)", components: [],
    trigger: "For a Lab scenario, the engineering model's harvested energy per day is below the modelled consumption.",
    symptom: "Modelled supply below modelled demand for this scenario.",
    limitation: "A design-model result for assumed site conditions, not a field measurement and not a fault threshold. A modelled deficit does not mean the battery, thermoelectric generator or any other component has failed.",
    proposed: "Review the scenario in the Engineering Lab and the site's suitability. No replacement is proposed.",
    finance: "A design-stage advisory: no cost is modelled for it.",
    decisions: [
      { id: "refer", label: "Refer to the Engineering Lab review", seq: null, lab: true,
        outcomes: [{ id: "referred", label: "Record referral", status: "referred", resolution: "Referred for an engineering review of the scenario and site suitability. No hardware action." }] },
      { id: "ack", label: "Acknowledge the advisory", seq: null,
        outcomes: [{ id: "ack", label: "Record acknowledgement", status: "no_action", resolution: "Advisory acknowledged; no hardware action." }] }
    ]
  },
  {
    id: "DX-07", state: "dx-impact", category: "observation", evidence: "simulated", tmc: "impact",
    title: "Impact event under review", asset: "One node and its mounting (TMC demonstration corridor)", components: [],
    trigger: "TMC simulation scenario: a simulated impact at a node, in normal operation or during maintenance.",
    symptom: "Impact event received; awaiting operator review.",
    limitation: "A simulated event. No acceleration threshold, detection accuracy or physical damage assessment is stated. Emergency response stays with the TMC; this case covers the asset follow-up.",
    proposed: "The operator verifies or dismisses the event; if verified, schedule a post-impact inspection. Any replacement is a separate human decision.",
    finance: finNone,
    decisions: [
      { id: "verify", label: "Verify the event and schedule an inspection", sim: ["acknowledge", "verify"], seq: VISIT_SEQ, visit: true,
        outcomes: [
          { id: "clear", label: "No damage recorded at inspection: close", status: "resolved", resolution: "Post-impact inspection (simulated): no damage recorded." },
          { id: "lens", label: "Damage recorded: open a lens finding (DX-05)", status: "referred", opens: "DX-05", resolution: "Post-impact inspection (simulated): damage recorded and passed to a separate lens-finding case." }] },
      { id: "dismiss", label: "Dismiss as a false alarm", sim: ["acknowledge", "dismiss"], seq: null,
        outcomes: [{ id: "dismissed", label: "Record dismissal", status: "dismissed", resolution: "Dismissed by the operator (simulated); no inspection." }] }
    ]
  },
  {
    id: "DX-08", state: "dx-inspection-due", category: "scheduled", evidence: "assumed", inspection: true,
    title: "Scheduled inspection", asset: "All nodes in the deployment", components: [],
    trigger: "An inspection point from the cost model's assumed inspection frequency.",
    symptom: "Inspection due.",
    limitation: "A planning assumption for cost purposes, not a validated maintenance interval. No condition data is used.",
    limitationNoFreq: "No inspection frequency is established in the model: this is an illustrative, unscheduled inspection request.",
    proposed: "Schedule an inspection visit. No replacement is proposed by the schedule.",
    finance: "Included in the modelled annual OPEX as the inspection allowance (aggregate only).",
    decisions: [
      { id: "visit", label: "Schedule the inspection visit", seq: VISIT_SEQ, visit: true,
        outcomes: [
          { id: "clear", label: "No finding: close", status: "resolved", resolution: "Inspection completed (simulated); no finding recorded." },
          { id: "lens", label: "Finding: open a lens finding (DX-05)", status: "referred", opens: "DX-05", resolution: "Inspection completed (simulated); a finding was passed to a separate lens-finding case." }] },
      { id: "defer", label: "Defer the visit", seq: null,
        outcomes: [{ id: "deferred", label: "Record deferral", status: "deferred", resolution: "Inspection deferred by the reviewer." }] }
    ]
  }
]);

export const DX_BY_REPLACEMENT = Object.freeze({ "RPL-CELL": "DX-01", "RPL-SCAP": "DX-02", "RPL-GW": "DX-03" });
export const LANE_SHORT = Object.freeze({ "RPL-CELL": "Cell", "RPL-SCAP": "Supercapacitor", "RPL-GW": "Gateway" });

/** Named section states for M7 (overview, timeline and the eight diagnostic states). */
export const LC_STATES = Object.freeze([
  { id: "lc-overview", title: "Lifecycle overview" },
  { id: "lc-timeline", title: "Lifecycle timeline" },
  ...DX.map((d) => ({ id: d.state, title: d.title, dx: d.id })),
  { id: "lc-support", title: "Support log" }
]);

export const STUDY_END = "Study-end review. The cost model closes the study at this year: residual value or disposal is counted here, and a replacement falling at or after the final year is not scheduled.";
export const INSTALL = "Installation and commissioning (year 0). Deployment CAPEX is counted here in the cost model.";

export const FINANCE_NOTE = "Scheduled replacements and the inspection allowance are already part of the modelled life-cycle cost. Simulated observations, findings and advisories in this section are not added to the model, so nothing is counted twice.";

export const JOURNEY_LINK = "The proposed long-term support pathway and service packages are in the Commercial Portal.";
