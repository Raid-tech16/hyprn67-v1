// Costing & Decision Simulator presentation content (M6 CP1). Text only: no figures, prices or rates.
// Every number shown in the section comes from the cost and decision engines through the adapter's projection.

/** Public manufacturing scenario labels (Director D3). Engine scenario names carry supplier rates and stay internal. */
export const SCENARIO_GROUPS = Object.freeze({
  A: "Current design",
  B: "Procurement and manufacturing alternatives",
  C: "Future engineering redesign",
  "C-concept": "Concept change (information only)"
});
/** One caveat per category, shown once in the comparison table (each scenario's own note appears when it is selected). */
export const GROUP_NOTES = Object.freeze({
  A: "The design as modelled; the default for every figure in this section.",
  B: "Procurement alternatives and favourable bounding assumptions. Suppliers, materials and cycle times are not confirmed; bounds are not purchase prices or forecasts.",
  C: "Need engineering review and re-verification. Not shown to be equivalent to the current design.",
  "C-concept": "Removes a function of the concept. For information only; not a like-for-like alternative."
});
export const SCENARIO_PUBLIC = Object.freeze({
  "A": { group: "A", label: "Current design: reconstructed cost estimate", note: "The design as modelled. Default for every figure in this section." },
  "B1": { group: "B", label: "Regional outsourced machining", note: "Procurement alternative. Supplier capability and quality not confirmed." },
  "B2": { group: "B", label: "Machining stock closer to finished size", note: "Procurement alternative. Material availability not confirmed." },
  "B3": { group: "B", label: "Assumed lower aluminium material cost", note: "Favourable bounding assumption, not a purchase price.", favourable: true },
  "B4": { group: "B", label: "Assumed copper price at commodity lower bound", note: "Favourable bounding assumption, not a purchase price.", favourable: true },
  "B5": { group: "B", label: "Assumed shorter production machining cycles", note: "Assumed production improvement (fixtures, multi-part set-ups); not demonstrated.", favourable: true },
  "B-base": { group: "B", label: "Combined procurement alternative", note: "Regional machining with stock closer to finished size. Not a forecast." },
  "B-bound": { group: "B", label: "Favourable procurement bound", note: "All favourable procurement and manufacturing assumptions together. A bound, not a forecast.", favourable: true },
  "C1": { group: "C", label: "Catalogue copper heatsink", note: "Redesign. Thermal review required; not shown to be equivalent." },
  "C2": { group: "C", label: "Catalogue aluminium heatsink", note: "Redesign. Thermal review required; not shown to be equivalent." },
  "C3": { group: "C", label: "Extruded catalogue enclosure", note: "Redesign. Envelope and sealing review required; not shown to be equivalent." },
  "C4": { group: "C", label: "Representative piezoelectric harvester", note: "Redesign. Envelope and tuning review required; not shown to be equivalent." },
  "C5": { group: "C", label: "Combined redesign with copper heatsink", note: "Copper heatsink, extruded enclosure and harvester together. Engineering review required." },
  "C6": { group: "C", label: "Combined redesign with aluminium heatsink", note: "Aluminium heatsink, extruded enclosure and harvester together. Engineering review required." },
  "CX": { group: "C-concept", label: "Piezoelectric channel removed", note: "Changes the hybrid harvesting concept. Not functionally equivalent; information only." }
});

/** Replacement campaigns: identity and timing only (Director D2: no per-event cost). */
export const REPLACEMENT_PUBLIC = Object.freeze({
  "RPL-CELL": { label: "Battery cell replacement, with enclosure reseal", components: ["H67-B-CELL-01"] },
  "RPL-SCAP": { label: "Supercapacitor replacement, with enclosure reseal", components: ["H67-B-SCAP-01"] },
  "RPL-GW": { label: "Gateway replacement", components: [] }
});

export const PERSPECTIVES = Object.freeze([
  ["manufacturer", "Manufacturer"],
  ["concessionaire", "Concessionaire"],
  ["decision", "Decision Support"]
]);

/**
 * Named visualisation states for later guided presentation (M7). Each names a view and a focus block only;
 * the values attached at run time come from the current computed projection (controller.state()).
 * Order follows the storyline: unit -> batch -> corridor -> lifecycle -> decision.
 */
export const VIZ_STATES = Object.freeze([
  { id: "unit", view: "manufacturer", focus: "unit", title: "One unit" },
  { id: "batch", view: "manufacturer", focus: "batch", title: "Manufacturing batch" },   // focus: the batch-curve figure
  { id: "optimisation", view: "manufacturer", focus: "optimisation", title: "Cost optimisation" },
  { id: "target", view: "manufacturer", focus: "target", title: "Commercial target" },
  { id: "corridor", view: "concessionaire", focus: "deployment", title: "Corridor deployment" },
  { id: "lifecycle", view: "concessionaire", focus: "lifecycle", title: "Lifecycle cost" },
  { id: "decision", view: "decision", focus: "dimensions", title: "Commercial decision" }
].map(Object.freeze));

export const THRESHOLD_LABELS = Object.freeze({
  min_net_energy_mwh_per_day: ["Minimum net daily energy, base preset", "mWh/day"],
  required_monsoon_reserve_days: ["Required reserve, pessimistic preset", "days"],
  min_unit_contribution_myr: ["Minimum manufacturer unit contribution", "RM/unit"],
  min_manufacturer_npv_myr: ["Minimum manufacturer NPV", "RM"],
  max_evidence_gap_pct: ["Maximum unverified-price share of unit cost", "%"],
  pilot_capex_budget_myr: ["Pilot CAPEX budget", "RM"]
});

export const DECISION_CHOICES = Object.freeze([
  ["proceed", "Proceed to a controlled pilot, subject to the open gates"],
  ["more-data", "Defer: more data needed"],
  ["do-not-proceed", "Do not proceed under the current assumptions"]
]);

/**
 * Qualitative comparison, paraphrased from the group report §7.8 (Table 7.8, "Comparison Between Conventional and
 * Proposed Data Based Decision Making Approaches"). No quantified advantage is claimed (Director D13).
 */
export const PROCESS_COMPARISON = Object.freeze({
  source: "Group report §7.8, Table 7.8 (paraphrased)",
  rows: [
    ["Information", "Operational records, site inspection findings, supplier information and technical documents, held separately.", "Technical parameters, design information and requirements brought together in one interactive platform."],
    ["Technical assessment", "Technical documentation, supplier specifications and individual engineering assessments.", "Integrated preliminary engineering calculations from the shared engineering engine."],
    ["Energy evaluation", "May need separate calculations or studies of generation and consumption.", "Daily energy balance estimated from the thermoelectric model with an assumed piezoelectric contribution."],
    ["System integration", "Components and operating requirements may be reviewed separately.", "Module architecture, communication and operating logic shown together."],
    ["Decision support", "Relies on personnel interpreting separate findings.", "Consolidated calculations, costs and open gates in one view; the decision is still made and recorded by a person."],
    ["Performance validation", "Technical investigation, testing and site assessment establish actual performance.", "Digital verification only. Physical performance still needs laboratory and field testing."]
  ],
  note: "HYPRN-67 is proposed as a complementary roadside solution, not a replacement for conventional highway lighting, CCTV or monitoring. This approach supports, and does not replace, site assessments, specialist engineering evaluation or financial review."
});
