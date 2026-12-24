// Named-state value maps over the public finance projections (M7 CP3; architecture D.1, the read-only consumer rule).
//
// One mapping, two readers: the Costing section's controller (state(id), the M7 handover contract) and the cinematic
// story's private projection (cinematic/data.js). Both pass a projection built by integration/financial.js
// (publicCosting), so the story never maps, recomputes or formats a financial figure in a way the Costing section
// does not. Inputs are public projections only: restricted component prices and individual OPEX lines never reach
// this module, and nothing here calculates.
//
//   vizValues(id, P, F)  P: the projection on show (full or quick); F: the full projection, or null while pending.
//                        Returns the state's values, or null when the projection needed is not available.

/** Decision outcome display (the Costing section's labels). */
export const OUTCOME = Object.freeze({ "GO": "Go", "NO-GO": "No-go", "NEED-MORE-DATA": "Need more data" });

const MAP = {
  unit: (P) => ({ cost_per_unit: P.manufacturing.cost_per_unit, selling_price: P.unit.price, unit_contribution: P.unit.contribution, scenario: P.scenario.label }),
  batch: (P) => ({ reference_batch: P.manufacturing.reference_batch, batches: P.manufacturing.batches.map((b) => ({ units: b.units, cost_per_unit: b.cost_per_unit })) }),
  optimisation: (P, F) => (F ? { scenarios: F.decision.scenarios.map((x) => ({ id: x.id, group: x.group, label: x.label, unit_cost: x.unit_cost, unit_contribution: x.unit_contribution })) } : null),
  target: (P) => (P.target ? { conditional: true, target_price: P.target.inputs.price, target_cost: P.target.inputs.target_cost_per_unit, current_cost: P.target.current.cost_per_unit,
    gap_to_target: P.target.current.gap_to_target, unit_contribution: P.target.outputs.unit_contribution } : null),
  corridor: (P) => ({ case_id: P.deployment.case_id, nodes: P.deployment.nodes, gateways: P.deployment.gateways, length_km: P.deployment.length_km, capex_total: P.deployment.capex_total }),
  lifecycle: (P) => ({ years: P.lifecycle.years, lcc_pv: P.lifecycle.lcc_pv, opex_annual: P.lifecycle.opex_annual, replacements: P.replacements.map((r) => ({ id: r.id, label: r.label, years: [...r.years] })) }),
  decision: (P, F) => (F ? { dimensions: F.summary.decision.dimensions.map((d) => ({ key: d.key, label: d.label, outcome: d.outcome })) } : null)
};

/** The values of a named finance state (Costing VIZ_STATES ids), or null. */
export function vizValues(id, P, F = null) {
  const f = MAP[id];
  return f && P ? f(P, F) : null;
}

/**
 * Further public display fields the story shows beside a named state (each one is on show in the Costing section):
 * the unit split, deployment per-node CAPEX and spacing, lifecycle per-node figures and the undiscounted cumulative
 * cost, the scenario favourable flags and the conditional target's own status wording. Not part of the Costing
 * controller's state output (whose keys are boundary-tested); read from the same full projection only.
 */
export function storyExtras(F) {
  if (!F) return null;
  return {
    unit: { net_revenue: F.unit.net_revenue, distributor_margin: F.unit.distributor_margin },
    deployment: { capex_per_node: F.deployment.capex_per_node, spacing_m: F.deployment.spacing_m },
    lifecycle: { lcc_per_node: F.lifecycle.lcc_per_node, eac_per_node_year: F.lifecycle.eac_per_node_year, discount_rate: F.lifecycle.discount_rate,
      cumulative: F.lifecycle.cumulative.map((c) => ({ year: c.year, cumulative: c.cumulative })) },
    favourable: Object.fromEntries(F.decision.scenarios.map((x) => [x.id, !!x.favourable])),
    target: F.target ? { status: F.target.status, not_achieved: F.target.not_achieved, evidence: F.target.evidence?.label ?? null } : null
  };
}
