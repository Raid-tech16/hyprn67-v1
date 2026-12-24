// Financial and decision engine adapter (M3 CP1; extended M6 CP1). Thin by design: no formulas, no copied figures.
// The M2b engine (07_BUSINESS_AND_TMC/cost_engine/src) and its single dataset are authoritative (D1).
//
// Public presentation rules (WEBSITE_ARCHITECTURE.md, Director 15 Dec 2026; M3 decisions D9, D11; M6 D1-D4, D12):
//  - publicSummary() and publicCosting() are WHITELIST projections: aggregate figures only, never component prices,
//    BOM lines, rates, category breakdowns or individual replacement-event costs. UI code renders projections only.
//  - The full dataset is still fetched by the browser so the engines can run client-side. It is
//    therefore readable in developer tools: an accepted limitation of the academic proof of concept,
//    not a confidentiality guarantee (D9).
//  - Five decision dimensions, reported separately with the engine's own wording; no combined verdict.
//  - publicSummary() keeps the BMC discussion figures out (D11). The conditional commercial target (M6 D1) is a
//    separate, versioned configuration file read at run time and projected separately by publicTarget(); it never
//    replaces the current estimate.

import { runCostModel, COST_ENGINE_VERSION, COST_VERIFICATION_STATUS } from "h67/cost/index.js";
import { runDecision, DECISION_VERSION } from "h67/cost/decision.js";
import { manufacturerFinancials, targetCosting } from "h67/cost/manufacturer.js";
import { FinError } from "h67/cost/money.js";
import { getData } from "../render/assets.js";
import { evidence } from "../core/evidence.js";
import { SCENARIO_PUBLIC, SCENARIO_GROUPS, REPLACEMENT_PUBLIC } from "../content/costing.js";

export const ENGINE = Object.freeze({ cost: COST_ENGINE_VERSION, decision: DECISION_VERSION, status: COST_VERIFICATION_STATUS });
export { FinError };

/** The five approved decision dimensions, in display order (amendment A). Keys = runDecision().summary keys. */
export const DECISION_DIMENSIONS = Object.freeze([
  { key: "computational_validity", label: "Computational validity" },
  { key: "technical_feasibility", label: "Technical feasibility" },
  { key: "commercial_manufacturer", label: "Commercial feasibility: manufacturer" },
  { key: "commercial_concessionaire", label: "Commercial feasibility: concessionaire" },
  { key: "physical_deployment_readiness", label: "Physical deployment readiness" }
]);

let ctxPromise = null;
/** Load the authoritative inputs once: dataset, frozen registry, engineering presets, M2b CP3 verification record. */
export function loadContext() {
  ctxPromise ??= Promise.all([getData("financial_dataset"), getData("component_registry"), getData("engineering_presets"), getData("m2b_verification_record")])
    .then(([ds, registry, presets, record]) => ({ ds, registry, presets: presets.presets, record }))
    .catch((e) => { ctxPromise = null; throw e; });
  return ctxPromise;
}
let condPromise = null;
/** The conditional commercial scenario configuration (M6 D1). Separate file; null if it cannot be read. */
export function loadConditional() {
  condPromise ??= getData("conditional_commercial").catch(() => { condPromise = null; return null; });
  return condPromise;
}

/** Full cost model (internal use and tests only; never render it directly). */
export async function runCost(overrides = null) {
  const { ds, registry } = await loadContext();
  return runCostModel(ds, { overrides, registry });
}

/** Full decision run (internal). Throws FinError on unknown override keys or invalid inputs. */
export async function runFinance(overrides = null) {
  const { ds, registry, presets, record } = await loadContext();
  return runDecision(ds, { overrides, registry, engineeringPresets: presets, verificationRecord: record });
}

const CALC = evidence("calculated", { detail: "M2b engine on provisional inputs" });
const ASSUMED = evidence("assumed", { detail: "Provisional input" });
const m = (value, unit, label, ev = CALC, extra = {}) => ({ value, unit, label, evidence: ev, ...extra });
const status = (o) => (o && typeof o === "object" ? { value: o.value ?? null, status: o.status ?? null, reason: o.reason ?? null } : { value: o ?? null, status: null, reason: null });
const ESTIMATE_STATUS = "Feasibility estimate from provisional inputs; not a verified Malaysian procurement estimate or quotation.";

// ---- parts shared by the quick (cost model) and full (decision) projections; output of publicSummary unchanged ----
function costBasis(R) {
  const mf = R.manufacturing, man = R.manufacturer, con = R.concessionaire, lc = con.lifecycle;
  // name: the approved public label, never the engine's scenario name (which can carry supplier rates; M6 D3)
  return { scenario: { id: R.scenario.id, family: R.scenario.family, name: scenarioPublic(R.scenario.id, R.scenario.family).label }, reference_batch: mf.reference_batch,
    deployment_case: con.deployment_case, nodes: con.capex.nodes.nodes, lifecycle_years: lc.years, manufacturer_horizon_years: man.horizon_years,
    estimate_status: ESTIMATE_STATUS };
}
function costHeadlines(R) {
  const mf = R.manufacturing, man = R.manufacturer, con = R.concessionaire, cap = con.capex, lc = con.lifecycle;
  return {
    manufacturing: { cost_per_unit: m(mf.headline_cost_per_unit, "MYR/unit", mf.headline_label) },
    commercial: {
      selling_price_per_unit: m(man.unit.price, "MYR/unit", "Target selling price per unit: the approved pilot target (not market-validated)", ASSUMED),
      net_revenue_per_unit: m(man.unit.net_revenue_per_unit, "MYR/unit", "Net revenue per unit after distributor margin"),
      unit_contribution: m(man.unit.unit_contribution, "MYR/unit", "Manufacturer contribution per unit"),
      contribution_status: man.contribution_status
    },
    manufacturer: {
      perspective: man.perspective,
      npv: m(man.npv, "MYR", `Manufacturer NPV over ${man.horizon_years}-year sales projection`),
      roi: m(man.roi, "ratio", "ROI (undiscounted): (sum of cash flows - investment) / investment"),
      simple_payback: { ...status(man.simple_payback_years), unit: "years", label: "Simple payback", evidence: CALC },
      discounted_payback: { ...status(man.discounted_payback_years), unit: "years", label: "Discounted payback", evidence: CALC },
      break_even: { ...status(man.break_even_units_per_year_fixed_overhead), unit: "units/year", label: "Break-even volume (fixed overhead)", evidence: CALC }
    },
    concessionaire: {
      perspective: lc.perspective,
      capex_total: m(cap.capex_total, "MYR", "Deployment CAPEX (headline excludes contingency)"),
      capex_per_node: m(cap.capex_per_node, "MYR/node", "Deployment CAPEX per node"),
      opex_annual: m(lc.annual_opex.reduce((s, a) => s + a.amount, 0), "MYR/year", "Annual OPEX (sum of the engine's annual OPEX lines)"),
      lcc_pv: m(lc.lcc_pv, "MYR", `Life-cycle cost, present value, ${lc.years} years`),
      lcc_per_node: m(lc.lcc_per_node, "MYR/node", "Life-cycle cost per node (PV)")
    }
  };
}

/** Aggregate-only projection of a runDecision() result for the public interface (contract §5, unchanged). */
export function publicSummary(D) {
  const R = D.cost_model, cf = D.commercial_feasibility, tm = D.sensitivity.traffic_management, policy = R.inputs.decision_policy;
  const H = costHeadlines(R);
  return {
    engine: { ...ENGINE },
    basis: costBasis(R),
    manufacturing: H.manufacturing,
    commercial: H.commercial,
    manufacturer: H.manufacturer,
    concessionaire: {
      ...H.concessionaire,
      sustainability_warnings: cf.concessionaire.sustainability_warnings.map((w) => ({ id: w.id, severity: w.severity, text: w.text })),
      traffic_management: { flag: tm.flag, share_of_lcc_pct: tm.share_of_lcc_pct, rank_among_drivers: tm.rank_among_drivers }
    },
    decision: {
      dimensions: DECISION_DIMENSIONS.map((d) => ({ ...d, outcome: D.summary[d.key] })),
      meanings: {
        computational_validity: D.computational_validity.meaning,
        technical_feasibility: D.technical_feasibility.meaning,
        commercial_manufacturer: cf.manufacturer.scope_statement,
        commercial_concessionaire: cf.concessionaire.note,
        physical_deployment_readiness: D.physical_deployment_readiness.readiness
      },
      precedence: D.precedence,
      unset_thresholds: Object.entries(policy.thresholds).filter(([, v]) => v === null).map(([k]) => k),
      conventional_alternatives: "Qualitative only: no comparable cost evidence",
      human_decision: { ...D.human_decision },
      status: D.status
    },
    targets: {   // editable, unset by default; BMC discussion figures are deliberately absent (D11)
      commercial_target_price_myr: D.editable_targets.commercial_target_price_myr,
      target_manufacturing_cost_myr: D.editable_targets.target_manufacturing_cost_myr,
      note: D.editable_targets.note
    }
  };
}

// ================================================================== M6 CP1: extended aggregate projection (contract §5a)

const scenarioPublic = (id, family) => {
  const p = SCENARIO_PUBLIC[id];
  return p ? { id, group: p.group, label: p.label, note: p.note, favourable: !!p.favourable, group_label: SCENARIO_GROUPS[p.group] }
           : { id, group: family, label: "Unlabelled scenario", note: "No public label approved", favourable: false, group_label: family };
};

/** Cost-model part of the extended projection (available from the quick path). */
function costDetail(R) {
  const mf = R.manufacturing, man = R.manufacturer, con = R.concessionaire, lc = con.lifecycle, cap = con.capex;
  const tc = man.target_costing;
  // Three aggregate groups. Replacement campaigns are folded into operation (D2: never a replacement-only figure).
  const cat = { capex: 0, operation_and_replacement: 0, end_of_life: 0 };
  for (const row of lc.table) { cat.capex += row.capex; cat.operation_and_replacement += row.opex + row.replacement; cat.end_of_life += row.disposal + row.residual; }
  const pess = mf.contingency.allowances[mf.contingency.allowances.length - 1];
  return {
    scenario: scenarioPublic(R.scenario.id, R.scenario.family),
    manufacturing: {
      reference_batch: mf.reference_batch,
      cost_per_unit: mf.headline_cost_per_unit,
      label: mf.headline_label,
      batches: mf.batches.map((b) => ({ units: b.batch_units, phase: b.phase, cost_per_unit: b.manufacturing_cost_per_unit })),
      contingency_sensitivity: mf.contingency.allowances.map((a) => ({ allowance: a.rate, cost_per_unit: a.cost_with_allowance_per_unit })),
      contingency_note: mf.contingency.label,
      pessimistic_cost_per_unit: pess ? pess.cost_with_allowance_per_unit : null,
      warranty_set: mf.warranty_allowance_per_unit !== null && mf.warranty_allowance_per_unit !== undefined
    },
    unit: {
      price: man.unit.price, distributor_margin: man.unit.distributor_margin, net_revenue: man.unit.net_revenue_per_unit,
      variable_cost: man.unit.unit_variable_cost, contribution: man.unit.unit_contribution, contribution_margin: man.unit.contribution_margin_ratio
    },
    manufacturer: {
      horizon_years: man.horizon_years, npv: man.npv, roi: man.roi,
      simple_payback: status(man.simple_payback_years), discounted_payback: status(man.discounted_payback_years),
      break_even: status(man.break_even_units_per_year_fixed_overhead),
      first_year_recovery: status(man.first_year_full_cost_recovery_units),
      net_result_after_investment: man.totals.net_result_after_investment,
      years: man.years.map((y) => ({ year: y.year, units: y.units, operating_result: y.operating_result, cumulative: y.cumulative_after_investment })),
      discount_rate: R.inputs.manufacturer.discount_rate,
      perspective: man.perspective
    },
    target_costing: {
      zero_contribution_price: tc.min_zero_contribution_price,
      margins: tc.target_margin_rows.map((r) => ({ margin: r.target_contribution_margin, max_cost: r.max_allowable_variable_cost,
        reduction: r.required_cost_reduction, reduction_pct: r.required_cost_reduction_pct, price_required: r.price_required_for_target_margin })),
      full_cost_price: tc.overhead_and_development_recovery.full_cost_price_undiscounted,
      npv_zero_price: tc.overhead_and_development_recovery.npv_zero_price,
      label: tc.label
    },
    deployment: {
      case_id: con.deployment_case, nodes: cap.nodes.nodes, gateways: cap.gateways.gateways,
      capex_total: cap.capex_total, capex_per_node: cap.capex_per_node,
      capex_with_contingency: cap.contingency_sensitivity.map((c) => ({ allowance: c.rate, total: c.capex_with_allowance })),
      traffic_mgmt_days: cap.traffic_mgmt_days,
      length_km: R.inputs.deployment.cases[con.deployment_case].length_km ?? null,
      spacing_m: R.inputs.deployment.cases[con.deployment_case].spacing_m ?? null,
      sides: R.inputs.deployment.cases[con.deployment_case].sides ?? null,
      cases: Object.keys(R.inputs.deployment.cases),
      // How the engine counted nodes and gateways (M6 CP2 configurator): technical counting rules, no amounts.
      rules: (() => { const c = R.inputs.deployment.cases[con.deployment_case], g = cap.gateways, n = cap.nodes;
        return { node_mode: c.node_mode, node_basis: n.basis ?? "explicit", nodes_per_side: n.nodes_per_side ?? null,
          gateway_mode: c.gateway_mode, gateway_basis: g.basis, gateways_by_coverage: g.by_coverage ?? null, gateways_by_capacity: g.by_capacity ?? null,
          coverage_km: c.coverage_km ?? null, capacity_nodes: c.capacity_nodes ?? null, redundant_gateways: c.redundant_gateways ?? 0, topology: c.topology }; })()
    },
    policy_thresholds: { ...R.inputs.decision_policy.thresholds },   // inputs (editable session policy, D5), not results
    lifecycle: {
      years: lc.years, discount_rate: lc.rate_real, mode: lc.mode, lcc_pv: lc.lcc_pv, lcc_per_node: lc.lcc_per_node, lcc_per_km: lc.lcc_per_km,
      eac: lc.eac, eac_per_node_year: lc.eac_per_node_year, opex_annual: lc.annual_opex.reduce((s, a) => s + a.amount, 0),
      undiscounted_total: lc.undiscounted_total,
      composition_undiscounted: cat,                        // four aggregate categories over the study period (D2)
      cumulative: lc.table.map((r) => ({ year: r.year, cumulative: r.cumulative_cash })),
      perspective: lc.perspective,
      // M6 CP3 Lifecycle: the cost model's assumed inspection frequency (visits per node per year). Frequency only, no amount (D2).
      inspection: { visits_per_node_year: R.inputs.opex?.inspection_visits_per_node_year ?? null }
    },
    // Timing, identity and frequency only; no per-event cost (D2).
    replacements: lc.replacements.map((r) => ({ id: r.id, asset: r.asset, interval_years: r.interval_years, years: [...r.years],
      label: REPLACEMENT_PUBLIC[r.id]?.label ?? r.id, components: REPLACEMENT_PUBLIC[r.id]?.components ?? [] }))
  };
}

/** Decision part of the extended projection (full path only). */
function decisionDetail(D, bands) {
  const cf = D.commercial_feasibility, mfc = cf.manufacturer, sens = D.sensitivity, policy = D.cost_model.inputs.decision_policy;
  const pick = (id) => mfc.criteria.find((c) => c.id === id) ?? null;
  return {
    scenarios: mfc.scenario_sweep.map((s) => ({ ...scenarioPublic(s.scenario, s.family), unit_cost: s.unit_cost, unit_contribution: s.unit_contribution,
      zero_contribution_price: s.zero_contribution_price, current: s.scenario === D.cost_model.scenario.id })),
    // Relative influence only (D2, D12): a single driver's absolute LCC range can reveal its rate or unit price (e.g. one
    // gateway's unit price, the labour rate), so absolute per-driver results and base values are withheld. Each driver
    // carries its range as a share of the largest driver's range, the engine's rank order and the factors used.
    sensitivity: {
      basis: sens.basis, base: sens.base_lcc_pv, factors: sens.drivers[0]?.results.map((r) => r.factor) ?? [],
      drivers: (() => { const sw = sens.drivers.map((d) => Math.abs(d.results[d.results.length - 1].lcc_pv - d.results[0].lcc_pv)), mx = Math.max(...sw) || 1;
        return sens.drivers.map((d, i) => ({ id: d.id, label: d.label, rank: i + 1, relative_influence: sw[i] / mx,
          direction: Math.sign(d.results[d.results.length - 1].lcc_pv - d.results[0].lcc_pv) })); })(),
      traffic_management: { flag: sens.traffic_management.flag, share_of_lcc_pct: sens.traffic_management.share_of_lcc_pct,
        share_of_annual_opex_pct: sens.traffic_management.share_of_annual_opex_pct, rank: sens.traffic_management.rank_among_drivers }
    },
    criteria: {
      manufacturer: mfc.criteria.map((c) => ({ id: c.id, status: c.status, note: c.note ?? null })),
      pessimistic_contribution: pick("unit_contribution_pessimistic")?.value ?? null
    },
    dimension_detail: {
      technical_feasibility: (D.technical_feasibility.criteria ?? []).map((c) => ({ id: c.id, status: c.status, note: c.note ?? null })),
      physical_deployment_readiness: (D.physical_deployment_readiness.criteria ?? []).map((c) => ({ id: c.id, status: c.status, note: c.note ?? null })),
      commercial_concessionaire: (cf.concessionaire.criteria ?? []).filter((c) => c.id !== "provisional_capex_share").map((c) => ({ id: c.id, status: c.status, note: c.note ?? null }))
    },
    thresholds: { ...policy.thresholds },
    conventional_alternatives: (D.conventional_alternatives?.items ?? []).map((a) => ({ id: a.id, name: a.name })),
    bands
  };
}

// ---- illustrative bands from existing engine mechanisms only (M6 D4) ----
const setPath = (o, path, v) => { const p = Array.isArray(path) ? path : String(path).split(/[ .]/); let t = o;
  for (let i = 0; i < p.length - 1; i++) t = (t[p[i]] ??= {}); t[p[p.length - 1]] = v; return o; };
const getPath = (o, path) => (Array.isArray(path) ? path : String(path).split(/[ .]/)).reduce((t, k) => t?.[k], o);
function computeBands(ds, D, overrides) {
  const R = D.cost_model, policy = R.inputs.decision_policy, factors = policy.sensitivity.factors;
  const lo = factors[0], hi = factors[factors.length - 1];
  const joint = (f) => { const o = structuredClone(overrides ?? {}); for (const d of policy.sensitivity.drivers) setPath(o, d.path, getPath(R.inputs, d.path) * f);
    const r = runCostModel(ds, { overrides: o }).concessionaire; return { capex_total: r.capex.capex_total, lcc_pv: r.lifecycle.lcc_pv, opex_annual: r.lifecycle.annual_opex.reduce((s, a) => s + a.amount, 0) }; };
  const sweep = D.commercial_feasibility.manufacturer.scenario_sweep, fav = sweep.find((s) => s.scenario === "B-bound");
  const pessC = D.commercial_feasibility.manufacturer.criteria.find((c) => c.id === "unit_contribution_pessimistic");
  const pessCost = R.manufacturing.contingency.allowances.find((a) => a.rate === policy.pessimistic_commercial.contingency_rate);
  return {
    note: "Illustrative bands from existing engine mechanisms; not forecasts. Manufacturer, concessionaire and engineering bands are kept separate and never combined.",
    manufacturer: [
      { id: "optimistic", label: SCENARIO_PUBLIC["B-bound"]?.label ?? "Favourable procurement bound", basis: "Engine scenario B-bound: favourable sourcing and manufacturing bound (not a forecast)",
        cost_per_unit: fav?.unit_cost ?? null, contribution: fav?.unit_contribution ?? null },
      { id: "base", label: scenarioPublic(R.scenario.id, R.scenario.family).label, basis: "Selected scenario at the reference batch",
        cost_per_unit: R.manufacturing.headline_cost_per_unit, contribution: R.manufacturer.unit.unit_contribution },
      { id: "pessimistic", label: "Selected scenario with contingency sensitivity", basis: "Selected scenario plus the Director-approved contingency sensitivity allowance on the risk-cost base (not a standard)",
        contingency_allowance: policy.pessimistic_commercial.contingency_rate,
        cost_per_unit: pessCost?.cost_with_allowance_per_unit ?? null, contribution: pessC?.value ?? null }
    ],
    concessionaire: { factors: [lo, 1, hi], basis: `All ${policy.sensitivity.drivers.length} policy sensitivity drivers applied jointly at ×${lo} (optimistic) and ×${hi} (pessimistic)`,
      drivers: policy.sensitivity.drivers.map((d) => d.label),
      rows: [{ id: "optimistic", factor: lo, ...joint(lo) }, { id: "base", factor: 1, capex_total: R.concessionaire.capex.capex_total, lcc_pv: R.concessionaire.lifecycle.lcc_pv,
        opex_annual: R.concessionaire.lifecycle.annual_opex.reduce((s, a) => s + a.amount, 0) }, { id: "pessimistic", factor: hi, ...joint(hi) }] },
    engineering: { presets: { ...policy.engineering_presets }, note: "Technical feasibility evaluates the base and pessimistic engineering presets inside its own dimension." }
  };
}

/** Conditional commercial target (M6 D1): existing engine functions, target inputs from the separate configuration. */
export function publicTarget(cfg, R) {
  const sc = cfg?.scenarios?.[0];
  if (!sc) return null;
  const t = sc.inputs, rate = R.inputs.manufacturer.discount_rate;
  const fin = manufacturerFinancials({ price: t.target_selling_price_myr, distributorMargin: t.distributor_margin, variableCost: t.target_manufacturing_cost_myr,
    sales: t.annual_sales_units, fixedOverhead: t.annual_fixed_operating_cost_myr, investment: t.initial_investment_myr, rate });
  const gap = targetCosting({ price: R.inputs.commercial.selling_price_myr, distributorMargin: R.inputs.commercial.distributor_margin,
    selectedCost: R.manufacturing.unit_variable_cost_used, targetMargins: [], sales: t.annual_sales_units, fixedOverhead: t.annual_fixed_operating_cost_myr,
    investment: t.initial_investment_myr, rate, targetManufacturingCost: t.target_manufacturing_cost_myr }).target_manufacturing_cost;
  return {
    id: sc.id, label: sc.label, kind: sc.kind, version: cfg.version, status: cfg.status,
    provenance: { source: sc.provenance.source, evidence: sc.provenance.evidence, approval: sc.provenance.approval },   // record-keeping notes stay in the file
    evidence: evidence("assumed", { detail: "Director-supplied BMC discussion assumption; subject to final commercial approval" }),
    inputs: { price: t.target_selling_price_myr, distributor_margin: t.distributor_margin, target_cost_per_unit: t.target_manufacturing_cost_myr,
      initial_investment: t.initial_investment_myr, annual_fixed_cost: t.annual_fixed_operating_cost_myr, annual_sales_units: [...t.annual_sales_units], discount_rate: rate },
    outputs: {
      net_revenue_per_unit: fin.unit.net_revenue_per_unit, unit_contribution: fin.unit.unit_contribution, contribution_margin: fin.unit.contribution_margin_ratio,
      break_even: status(fin.break_even_units_per_year_fixed_overhead), first_year_recovery: status(fin.first_year_full_cost_recovery_units),
      net_result_after_investment: fin.totals.net_result_after_investment, roi: fin.roi, npv: fin.npv,
      simple_payback: status(fin.simple_payback_years), discounted_payback: status(fin.discounted_payback_years),
      years: fin.years.map((y) => ({ year: y.year, units: y.units, operating_result: y.operating_result, cumulative: y.cumulative_after_investment }))
    },
    current: { cost_per_unit: R.manufacturing.unit_variable_cost_used, gap_to_target: gap.gap_to_selected, scenario: scenarioPublic(R.scenario.id, R.scenario.family).label },
    exclusions: [...sc.exclusions], illustrative: [...(sc.illustrative ?? [])], proposed_terms: [...(sc.proposed_terms ?? [])], not_achieved: sc.not_achieved
  };
}

/** The extended public projection (contract §5a). `D` may be null on the quick path (decision parts then absent). */
export function publicCosting({ R, D = null, bands = null, cfg = null }) {
  return {
    engine: { ...ENGINE },
    basis: costBasis(R),
    ...costDetail(R),
    summary: D ? publicSummary(D) : null,
    decision: D ? decisionDetail(D, bands) : null,
    target: publicTarget(cfg, R)
  };
}

// ================================================================== shared compute scheduler (M6 CP1)
// One instance for the site. Sections read the same store input (finance.overrides) and share every result:
//  - quick path: one runCostModel() at once for the cost figures (no decision run);
//  - full path: runDecision() and the bands, deferred until input settles; latest input wins;
//  - results are keyed by the canonical override JSON and cached (bounded LRU); nothing is stored in the store.

// Canonical cache key: sorted object keys; non-finite numbers kept distinct from null (JSON would merge them).
const canonical = (o) => JSON.stringify(o ?? {}, (k, v) => (typeof v === "number" && !Number.isFinite(v) ? `#${v}`
  : v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((x) => [x, v[x]])) : v));
export { canonical as financeKey };
const THRESHOLD_KEYS = ["min_net_energy_mwh_per_day", "required_monsoon_reserve_days", "min_unit_contribution_myr", "min_manufacturer_npv_myr", "max_evidence_gap_pct", "pilot_capex_budget_myr"];
function checkPolicy(o) {
  const th = o?.decision_policy?.thresholds;
  if (!th) return;
  for (const [k, v] of Object.entries(th)) if (v !== null && (typeof v !== "number" || !Number.isFinite(v))) throw new FinError("NOT_FINITE", `Decision policy threshold ${k} must be a number or unset`, `decision_policy.thresholds.${k}`);
}
export const POLICY_KEYS = Object.freeze(THRESHOLD_KEYS);

export function createFinanceScheduler({ debounceMs = 220, cacheSize = 6, idle = true } = {}) {
  const cache = new Map();            // key -> { quick, full }
  const subs = new Set();
  const stats = { quickRuns: 0, fullRuns: 0, cacheHits: 0, quickMs: [], fullMs: [] };
  let seq = 0, timer = 0, idleH = 0, ctx = null, cfg = null;
  let state = { seq: 0, key: null, status: "idle", quick: null, full: null, error: null };
  const emit = () => { for (const f of subs) f(state); };
  const set = (patch) => { state = { ...state, ...patch }; emit(); };
  const remember = (key, rec) => { cache.delete(key); cache.set(key, rec); while (cache.size > cacheSize) cache.delete(cache.keys().next().value); };
  const keep = (arr, v) => { arr.push(v); if (arr.length > 50) arr.shift(); };
  let waiters = [];
  const settle = () => { if (state.status === "ready" || state.status === "error") { const w = waiters; waiters = []; w.forEach((r) => r(state)); } };
  subs.add(settle);

  function cancelPending() { clearTimeout(timer); timer = 0; if (idleH && "cancelIdleCallback" in window) cancelIdleCallback(idleH); idleH = 0; }

  async function update(overrides) {
    const my = ++seq, key = canonical(overrides);
    cancelPending();
    if (!ctx) {
      set({ seq: my, key, status: "loading", quick: null, full: null, error: null });
      try { [ctx, cfg] = await Promise.all([loadContext(), loadConditional()]); }
      catch (e) { if (my === seq) set({ status: "error", error: { code: "LOAD", message: "Financial data could not be loaded" } }); return; }
      if (my !== seq) return;
    }
    const hit = cache.get(key);
    if (hit?.full) { stats.cacheHits++; remember(key, hit); set({ seq: my, key, status: "ready", quick: hit.quick, full: hit.full, error: null }); return; }
    let quick = hit?.quick ?? null;
    if (!quick) {
      try {
        checkPolicy(overrides);
        const t0 = performance.now();
        const R = runCostModel(ctx.ds, { overrides, registry: ctx.registry });
        quick = publicCosting({ R, cfg });
        stats.quickRuns++; keep(stats.quickMs, performance.now() - t0);
        remember(key, { quick, full: null });
      } catch (e) {
        set({ seq: my, key, status: "error", quick: null, full: null, error: { code: e.code ?? "ERROR", message: e.message, path: e.path ?? null } });
        return;
      }
    }
    set({ seq: my, key, status: "pending", quick, full: null, error: null });
    const run = () => {
      timer = 0; idleH = 0;
      if (my !== seq) return;
      try {
        const t0 = performance.now();
        const D = runDecision(ctx.ds, { overrides, registry: ctx.registry, engineeringPresets: ctx.presets, verificationRecord: ctx.record });
        const bands = computeBands(ctx.ds, D, overrides);
        const full = publicCosting({ R: D.cost_model, D, bands, cfg });
        stats.fullRuns++; keep(stats.fullMs, performance.now() - t0);
        remember(key, { quick, full });
        if (my === seq) set({ status: "ready", full });
      } catch (e) {
        if (my === seq) set({ status: "error", quick: null, full: null, error: { code: e.code ?? "ERROR", message: e.message, path: e.path ?? null } });
      }
    };
    timer = setTimeout(() => { timer = 0; if (idle && "requestIdleCallback" in window) idleH = requestIdleCallback(run, { timeout: 400 }); else run(); }, debounceMs);
  }

  return {
    update,
    get state() { return state; },
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
    /** Resolves with the next settled state (ready or error) for the latest input. */
    whenSettled() { return state.status === "ready" || state.status === "error" ? Promise.resolve(state) : new Promise((r) => waiters.push(r)); },
    stats: () => ({ ...stats, quickMs: [...stats.quickMs], fullMs: [...stats.fullMs], cacheSize: cache.size, seq }),
    clear() { cache.clear(); }
  };
}

let shared = null, attached = null;
/** The site's one scheduler, driven by store.finance.overrides (attached once). */
export function financeFor(store) {
  shared ??= createFinanceScheduler();
  if (store && attached !== store) {
    attached = store;
    let last = store.get().finance.overrides;
    shared.update(last);
    store.subscribe((s, slice) => { if (slice === "finance" && s.finance.overrides !== last) { last = s.finance.overrides; shared.update(last); } });
  }
  return shared;
}
