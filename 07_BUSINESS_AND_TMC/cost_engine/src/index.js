// HYPRN-67 M2b cost engine: CP2 orchestrator (pure). One dataset (D1), editable inputs (cp2_inputs),
// manufacturer and concessionaire perspectives reported separately. No UI, no I/O: callers pass the
// parsed dataset and (optionally) the frozen engineering registry.

import { FinError, deepMerge } from "./money.js";
import { ManufacturingModel, applyScenario, contingency, productionPlan, mappingIntegrity } from "./manufacturing.js";
import { deploymentCapex, legacyCapex } from "./deployment.js";
import { concessionaireLifecycle, legacyLcc } from "./lifecycle.js";
import { manufacturerFinancials, targetCosting } from "./manufacturer.js";

export const COST_ENGINE_VERSION = "M2b-CP2-1";
export const COST_VERIFICATION_STATUS =
  "Computational verification only (JS against an independent Python reference). Costs are modelled from catalogue " +
  "references, calculated estimates and provisional assumptions; this is not a verified Malaysian procurement estimate, " +
  "not a quotation and not a market finding.";

export function legacyNpv(f) {
  return manufacturerFinancials({ price: f.price, distributorMargin: f.margin, variableCost: f.unit_cost, sales: f.sales,
                                  fixedOverhead: f.fixed, investment: f.investment, rate: f.rate }).npv;
}

export function legacyChecks(ds) {
  const fx = ds.legacy_fixtures, tol = fx.tolerance_myr;
  const rows = [];
  for (const f of fx.lcc) rows.push({ id: f.id, kind: "lcc", value: legacyLcc(f), expected: f.expected });
  for (const f of fx.capex) rows.push({ id: f.id, kind: "capex", value: legacyCapex(f), expected: f.expected });
  for (const f of fx.npv) rows.push({ id: f.id, kind: "npv", value: legacyNpv(f), expected: f.expected });
  for (const r of rows) r.pass = Math.abs(r.value - r.expected) <= tol;
  return { note: fx.note, tolerance_myr: tol, rows, pass: rows.every((r) => r.pass) };
}

// Run the full CP2 model. overrides: partial cp2_inputs (unknown keys are an error).
export function runCostModel(dsIn, { overrides = null, registry = null } = {}) {
  if (!dsIn || !dsIn.cp2_inputs) throw new FinError("NO_DATASET", "Financial dataset with cp2_inputs is required");
  const inputs = deepMerge(dsIn.cp2_inputs, overrides);
  delete inputs.evidence;
  const { ds, scenario } = applyScenario(dsIn, inputs.manufacturing.scenario_id);
  const model = new ManufacturingModel(ds);
  const refB = inputs.manufacturing.reference_batch;

  // ---- manufacturing: all approved batch sizes, reference batch, contingency sensitivity ----
  const batches = ds.batch_basis.batch_sizes.map((b) => {
    const r = model.batch(b.units);
    return { batch_units: b.units, phase: b.phase, manufacturing_cost_per_unit: r.manufacturing_cost_per_unit,
             procurement_burden_per_unit: r.procurement_burden_per_unit, procurement_outflow_batch: r.procurement_outflow_batch,
             excess_inventory_value_batch: r.excess_inventory_value_batch, support_share_pct: r.support_share_pct };
  });
  const ref = model.batch(refB);
  const cont = contingency(ref, inputs.contingency.risk_base_buckets, inputs.contingency.sensitivity_rates);
  const warranty = inputs.manufacturing.warranty_allowance_myr_per_unit;
  const vc = ref.manufacturing_cost_per_unit + (warranty ?? 0);

  // ---- manufacturer perspective ----
  const com = inputs.commercial, mf = inputs.manufacturer;
  const fin = manufacturerFinancials({ price: com.selling_price_myr, distributorMargin: com.distributor_margin, variableCost: vc,
    sales: mf.annual_sales_units, fixedOverhead: mf.annual_fixed_overhead_myr, investment: mf.initial_investment_myr, rate: mf.discount_rate });
  const procurement = mf.annual_sales_units.map((q, i) => ({ year: i + 1, ...productionPlan(model, q, refB) }));
  const target = targetCosting({ price: com.selling_price_myr, distributorMargin: com.distributor_margin, selectedCost: vc,
    targetMargins: com.target_contribution_margins, sales: mf.annual_sales_units, fixedOverhead: mf.annual_fixed_overhead_myr,
    investment: mf.initial_investment_myr, rate: mf.discount_rate,
    targetManufacturingCost: com.target_manufacturing_cost_myr, commercialTargetPrice: com.commercial_target_price_myr });

  // ---- concessionaire perspective ----
  const dep = inputs.deployment;
  const kase = dep.cases[dep.case_id];
  if (!kase) throw new FinError("UNKNOWN_CASE", `Unknown deployment case ${dep.case_id}`, "deployment.case_id");
  const capex = deploymentCapex(kase, dep.rates, com.selling_price_myr, inputs.contingency.sensitivity_rates);
  const lcc = concessionaireLifecycle({ capexResult: capex, inputs, model, refBatch: refB });
  const lccNominal = concessionaireLifecycle({ capexResult: capex, inputs, model, refBatch: refB, overrideMode: "nominal" });

  const flags = [];
  if (warranty === null || warranty === undefined) flags.push("Warranty allowance not set (D13): excluded from unit variable cost");
  if (fin.unit.unit_contribution <= 0) flags.push("Unit contribution is not positive at the provisional selling price: recorded as is, not forced");
  if (scenario.family !== "A") flags.push(`Manufacturing scenario ${scenario.id} (family ${scenario.family}) is not the default; ${scenario.family.startsWith("C") ? "requires engineering review" : "sourcing/manufacturing sensitivity, not a forecast"}`);

  return {
    engine: COST_ENGINE_VERSION, status: COST_VERIFICATION_STATUS,
    inputs, scenario,
    mapping_integrity: registry ? mappingIntegrity(ds, registry) : null,
    manufacturing: {
      reference_batch: refB,
      headline_cost_per_unit: ref.manufacturing_cost_per_unit,
      headline_label: "Manufacturing cost per unit at the reference batch, EXCLUDING contingency and warranty",
      by_category_per_unit: ref.by_category_per_unit, support_share_pct: ref.support_share_pct,
      procurement_outflow_batch: ref.procurement_outflow_batch, excess_inventory_value_batch: ref.excess_inventory_value_batch,
      batches, contingency: cont, warranty_allowance_per_unit: warranty, unit_variable_cost_used: vc,
    },
    manufacturer: { ...fin, procurement_by_year: procurement, target_costing: target },
    concessionaire: {
      perspective: "Concessionaire (asset owner); 10-year lifecycle study (D6) distinct from the manufacturer's sales projection",
      deployment_case: dep.case_id, capex, lifecycle: lcc,
      nominal_equivalence: { lcc_real: lcc.lcc_pv, lcc_nominal: lccNominal.lcc_pv, abs_diff: Math.abs(lcc.lcc_pv - lccNominal.lcc_pv) },
    },
    bmc_support: {
      note: "Data hooks for the BMC review; no commercial target price is fixed here",
      cost_structure: { variable_cost_per_unit: vc, variable_cost_by_category_per_unit: ref.by_category_per_unit,
                        annual_fixed_overhead: mf.annual_fixed_overhead_myr, initial_development_investment: mf.initial_investment_myr,
                        contingency_sensitivity_per_unit: cont.allowances, evidence_support_share_pct: ref.support_share_pct },
      revenue_streams: { stream: "one-off node sale via distributor", provisional_price: com.selling_price_myr,
                         distributor_margin: com.distributor_margin, net_revenue_per_unit: fin.unit.net_revenue_per_unit,
                         net_revenue_by_year: fin.years.map((y) => ({ year: y.year, units: y.units, net_revenue: y.net_revenue })),
                         recurring_revenue: "off by default (D14)", commercial_target_price: target.commercial_target_price },
    },
    legacy_regression: legacyChecks(ds),
    flags: [...flags, ...[...model.flags].sort()],
  };
}
