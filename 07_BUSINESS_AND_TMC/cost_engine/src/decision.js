// HYPRN-67 M2b CP3 decision engine (pure; recommends only; a human records the decision).
// Four separate dimensions: computational validity, technical feasibility, commercial feasibility
// (manufacturer and concessionaire reported separately) and physical deployment readiness.
// Precedence (D11): NO-GO if any criterion FAILS; otherwise NEED-MORE-DATA if any criterion is
// MISSING (no evidence or no threshold) or OPEN (unresolved item); otherwise GO. Missing evidence is never a pass.
// A favourable cost or commercial result never overrides a technical or safety gate.

import { FinError } from "./money.js";
import { runCostModel } from "./index.js";
import { runScenario } from "../../../04_ENGINEERING_ENGINE/src/engine.js";

export const DECISION_VERSION = "M2b-CP3-1";
const GATING = new Set(["PASS", "FAIL", "MISSING", "OPEN"]);

const crit = (id, status, value, threshold, note) => ({ id, status, value: value ?? null, threshold: threshold ?? null, note });

export function outcome(criteria) {
  const g = criteria.filter((c) => GATING.has(c.status));
  if (g.some((c) => c.status === "FAIL")) return "NO-GO";
  if (g.some((c) => c.status === "MISSING" || c.status === "OPEN")) return "NEED-MORE-DATA";
  if (g.length === 0) return "NEED-MORE-DATA";
  return "GO";
}

const cmpMin = (v, t, strict) => (t === null || t === undefined ? "MISSING" : (strict ? v > t : v >= t) ? "PASS" : "FAIL");
const cmpMax = (v, t) => (t === null || t === undefined ? "MISSING" : v <= t ? "PASS" : "FAIL");

function setPath(obj, path, value) {
  let o = obj;
  for (let i = 0; i < path.length - 1; i++) o = o[path[i]] ??= {};
  o[path[path.length - 1]] = value;
}
function getPath(obj, path) { return path.reduce((o, k) => (o == null ? undefined : o[k]), obj); }
function mergeOver(base, extra) {
  const out = structuredClone(base ?? {});
  const walk = (dst, src) => { for (const [k, v] of Object.entries(src)) { if (v && typeof v === "object" && !Array.isArray(v)) walk(dst[k] ??= {}, v); else dst[k] = v; } };
  walk(out, extra);
  return out;
}

// ---------- computational validity ----------
function computational(R, verification) {
  const c = [];
  c.push(R.mapping_integrity ? crit("mapping_integrity_56", R.mapping_integrity.pass ? "PASS" : "FAIL", R.mapping_integrity.registry_components, 56, "All 56 frozen registry IDs mapped exactly once")
                             : crit("mapping_integrity_56", "MISSING", null, 56, "Registry not supplied"));
  c.push(crit("legacy_fixtures_7", R.legacy_regression.pass ? "PASS" : "FAIL", R.legacy_regression.rows.filter((r) => r.pass).length, R.legacy_regression.rows.length, "Historical synthetic fixtures reproduce within RM0.005"));
  const eq = R.concessionaire.nominal_equivalence;
  c.push(crit("real_nominal_equivalence", eq.abs_diff <= 1e-9 * Math.max(1, Math.abs(eq.lcc_real)) ? "PASS" : "FAIL", eq.abs_diff, "rel 1e-9", "Real and nominal discounting give the same present value"));
  if (!verification) {
    c.push(crit("test_record", "MISSING", null, null, "No verification record supplied (cost tests, JS-Python agreement, engineering regression, frozen hashes)"));
  } else {
    const v = verification;
    c.push(crit("cost_engine_tests", v.cost_tests && v.cost_tests.fail === 0 && v.cost_tests.pass > 0 ? "PASS" : "FAIL", v.cost_tests ? `${v.cost_tests.pass}/${v.cost_tests.fail}` : null, "0 fail", "Cost-engine browser suite"));
    c.push(crit("js_python_agreement", typeof v.js_python_max_rel === "number" && v.js_python_max_rel <= 1e-9 ? "PASS" : "FAIL", v.js_python_max_rel, 1e-9, "JS against independent Python reference"));
    c.push(crit("engineering_regression", v.engineering && v.engineering.browser_fail === 0 && v.engineering.reference_match === v.engineering.reference_total ? "PASS" : "FAIL", v.engineering ? `${v.engineering.browser_pass}/${v.engineering.browser_fail}; ${v.engineering.reference_match}/${v.engineering.reference_total}` : null, "232/0; 34/34", "M2a regression"));
    c.push(crit("frozen_hashes", v.hashes && v.hashes.match === v.hashes.total && v.hashes.total === 15 ? "PASS" : "FAIL", v.hashes ? `${v.hashes.match}/${v.hashes.total}` : null, "15/15", "Frozen M1a/M1b/M2a assets unchanged"));
  }
  c.push(crit("reference_independence", "INFO", null, null, "Limitation: the Python reference reuses the CP1 manufacturing calculation (cp1_bom_calc.py) for manufacturing cost; it is independent of the JS engine but not a second, separate manufacturing derivation. Deployment, lifecycle, manufacturer, target-costing and decision formulas are re-implemented independently."));
  return { outcome: outcome(c), meaning: "Computational validity only: code reproduces the documented formulas and fixtures. Not physical, scientific or commercial validation.", criteria: c };
}

// ---------- technical feasibility (model indication) ----------
function technical(policy, presets) {
  const c = [];
  const th = policy.thresholds;
  let eng = null;
  if (!presets) {
    c.push(crit("base_net_energy", "MISSING", null, th.min_net_energy_mwh_per_day, "Engineering presets not supplied"));
    c.push(crit("pessimistic_reserve", "MISSING", null, th.required_monsoon_reserve_days, "Engineering presets not supplied"));
  } else {
    const base = presets[policy.engineering_presets.base], pes = presets[policy.engineering_presets.pessimistic];
    if (!base || !pes) throw new FinError("UNKNOWN_PRESET", "Engineering preset not found", "decision_policy.engineering_presets");
    const rb = runScenario(base.inputs), rp = runScenario(pes.inputs);
    if (!rb.ok || !rp.ok) throw new FinError("ENGINE_INPUT", "Engineering engine rejected a preset", "engineering");
    eng = { base_preset: policy.engineering_presets.base, base_E_net: rb.outputs.E_net, pessimistic_preset: policy.engineering_presets.pessimistic,
            pessimistic_E_net: rp.outputs.E_net, pessimistic_reserve_days: rp.derived.reserve_scenario_days, zero_harvest_reserve_days: rp.derived.reserve_zero_harvest_days };
    c.push(crit("base_net_energy", cmpMin(rb.outputs.E_net, th.min_net_energy_mwh_per_day, false), rb.outputs.E_net, th.min_net_energy_mwh_per_day, `E_net (mWh/day) at ${eng.base_preset}; Simulated model output`));
    if (rp.outputs.E_net >= 0) c.push(crit("pessimistic_reserve", "PASS", null, th.required_monsoon_reserve_days, "Pessimistic preset is net-positive in the model"));
    else c.push(crit("pessimistic_reserve", cmpMin(rp.derived.reserve_scenario_days, th.required_monsoon_reserve_days, false), rp.derived.reserve_scenario_days, th.required_monsoon_reserve_days,
      th.required_monsoon_reserve_days === null ? "Required reserve days not set by the Director" : `Scenario reserve days at ${eng.pessimistic_preset}; Calculated, not validated`));
  }
  for (const it of policy.technical_open_items) c.push(crit(it.id, it.status === "closed" && it.evidence_ref ? "PASS" : it.status === "closed" ? "MISSING" : "OPEN", it.status, null, it.item));
  return { outcome: outcome(c), meaning: "Technical feasibility as indicated by the computational model, with open engineering items. Not physical validation.", engineering: eng, criteria: c };
}

// ---------- commercial feasibility ----------
function commercial(ds, R, inputs, policy, baseOverrides) {
  const th = policy.thresholds, fin = R.manufacturer, mf = R.manufacturing;
  const price = inputs.commercial.selling_price_myr, sid = R.scenario.id;
  const pesRate = policy.pessimistic_commercial.contingency_rate;
  const cBase = fin.unit.unit_contribution;
  const cPes = cBase - pesRate * mf.contingency.risk_base_per_unit;
  const gapPct = policy.evidence_gap.numerator_buckets.reduce((s, k) => s + (mf.support_share_pct[k] ?? 0), 0);
  const m = [
    crit("unit_contribution_base", cmpMin(cBase, th.min_unit_contribution_myr, true), cBase, th.min_unit_contribution_myr, `Scenario ${sid}, batch ${mf.reference_batch}, price RM${price}`),
    crit("unit_contribution_pessimistic", cmpMin(cPes, th.min_unit_contribution_myr, true), cPes, th.min_unit_contribution_myr, `With ${pesRate * 100}% sensitivity allowance on the risk-cost base`),
    crit("manufacturer_npv", cmpMin(fin.npv, th.min_manufacturer_npv_myr, false), fin.npv, th.min_manufacturer_npv_myr, `${fin.horizon_years}-year sales projection at ${inputs.manufacturer.discount_rate * 100}%`),
    crit("evidence_gap", cmpMax(gapPct, th.max_evidence_gap_pct), gapPct, th.max_evidence_gap_pct,
      `Share of ${policy.evidence_gap.denominator} from ${policy.evidence_gap.numerator_buckets.join(" + ")}${th.max_evidence_gap_pct === null ? "; threshold not set" : ""}`),
  ];
  const mOut = outcome(m);
  const sweep = ds.cp1_refinement_scenarios.scenarios.map((s) => {
    const r = runCostModel(ds, { overrides: mergeOver(baseOverrides, { manufacturing: { scenario_id: s.id } }) });
    return { scenario: s.id, family: s.family, unit_cost: r.manufacturing.headline_cost_per_unit, unit_contribution: r.manufacturer.unit.unit_contribution,
             zero_contribution_price: r.manufacturer.target_costing.min_zero_contribution_price,
             status_note: s.family === "A" ? "current design" : s.family === "B" ? "sourcing/manufacturing sensitivity; not a forecast" : s.family === "C" ? "requires engineering review; not validated or equivalent" : "changes the hybrid concept; separate" };
  });
  const anyPositive = sweep.some((s) => s.unit_contribution > 0);
  const scope = mOut === "NO-GO"
    ? `NO-GO at RM${price} under the current manufacturing assumptions (scenario ${sid}, batch ${mf.reference_batch}). This is not a finding that every future commercial scenario is impossible: a different price (to be set at the BMC review), validated cost reductions or a revised design could change the result. Zero-contribution price at the current cost: RM${fin.target_costing.min_zero_contribution_price.toFixed(2)}.`
    : `${mOut} at RM${price} under scenario ${sid}.`;

  const cap = R.concessionaire.capex;
  const k = [
    crit("pilot_capex_within_budget", cmpMax(cap.capex_total, th.pilot_capex_budget_myr), cap.capex_total, th.pilot_capex_budget_myr, th.pilot_capex_budget_myr === null ? "Pilot budget not set" : "Concessionaire CAPEX for the selected case"),
    crit("conventional_comparison", "MISSING", null, null, "Qualitative only: no comparable cost evidence for conventional alternatives (F02, F07)"),
    crit("provisional_capex_share", "INFO", (100 * cap.provisional_base) / cap.capex_total, null, "Share of CAPEX from provisional (Assumed or snippet) lines"),
  ];
  const warnings = [];
  if (cBase <= 0) warnings.push({ id: "UNSUSTAINABLE_PRICE", severity: "high",
    text: `Concessionaire CAPEX uses a selling price of RM${price}, at which the manufacturer's unit contribution is RM${cBase.toFixed(2)} (scenario ${sid}). The concessionaire figures are not commercially sustainable for the manufacturer at this price.` });
  if (!anyPositive) warnings.push({ id: "NO_SCENARIO_POSITIVE", severity: "high", text: `No manufacturing scenario (A, B, C, CX) gives a positive contribution at RM${price}.` });
  return {
    manufacturer: { outcome: mOut, scope_statement: scope, criteria: m, scenario_sweep: sweep },
    concessionaire: { outcome: outcome(k), criteria: k, sustainability_warnings: warnings,
                      note: "Calculated independently of manufacturer cost: the concessionaire pays the price; the BOM never enters CAPEX." },
    outcome: [mOut, outcome(k)].includes("NO-GO") ? "NO-GO" : [mOut, outcome(k)].includes("NEED-MORE-DATA") ? "NEED-MORE-DATA" : "GO",
    meaning: "Commercial feasibility under the provisional commercial inputs. Illustrative; not willingness to pay or a market finding.",
  };
}

// ---------- physical deployment readiness ----------
function physical(policy, tech) {
  const c = [];
  c.push(crit("technical_feasibility", tech.outcome === "NO-GO" ? "FAIL" : tech.outcome === "GO" ? "PASS" : "OPEN", tech.outcome, "GO", "Physical readiness cannot exceed technical feasibility"));
  for (const g of policy.physical_gates) {
    const closed = g.status === "closed";
    c.push(crit(g.id, closed && g.evidence_ref ? "PASS" : closed ? "MISSING" : "OPEN", g.status, null,
      `${g.item}${g.pilot_treatment ? ` (pilot treatment proposed: ${g.pilot_treatment}; still requires approval)` : ""}`));
  }
  const out = outcome(c);
  const open = c.filter((x) => x.status !== "PASS" && GATING.has(x.status)).map((x) => x.id);
  return { outcome: out, readiness: out === "GO" ? "Ready subject to human approval" : `Not ready: conditional on ${open.join(", ")}`,
           meaning: "Physical deployment readiness. Requires physical testing, engineering, safety and authority approval; no cost or commercial result overrides these gates.", criteria: c };
}

// ---------- sensitivity (concessionaire LCC; traffic management highlighted) ----------
function sensitivity(ds, R, policy, baseOverrides) {
  const base = R.concessionaire.lifecycle.lcc_pv;
  const rows = policy.sensitivity.drivers.map((d) => {
    const v0 = getPath(R.inputs, d.path);
    const vals = policy.sensitivity.factors.map((f) => {
      const o = mergeOver(baseOverrides, {}); setPath(o, d.path, v0 * f);
      return { factor: f, value: v0 * f, lcc_pv: runCostModel(ds, { overrides: o }).concessionaire.lifecycle.lcc_pv };
    });
    return { id: d.id, label: d.label, base_value: v0, results: vals, swing: Math.abs(vals[vals.length - 1].lcc_pv - vals[0].lcc_pv) };
  });
  rows.sort((a, b) => b.swing - a.swing);
  const z = mergeOver(baseOverrides, {}); setPath(z, ["deployment", "rates", "traffic_mgmt_myr_per_day"], 0);
  const lccNoTm = runCostModel(ds, { overrides: z }).concessionaire.lifecycle.lcc_pv;
  const annual = R.concessionaire.lifecycle.annual_opex;
  const opexTotal = annual.reduce((s, a) => s + a.amount, 0);
  const tmOpex = annual.find((a) => a.id === "inspection_traffic_mgmt").amount;
  const tmRank = rows.findIndex((r) => r.id === "traffic_management") + 1;
  return {
    basis: `Concessionaire LCC PV, one input at a time x ${policy.sensitivity.factors.join(" / ")}`, base_lcc_pv: base, drivers: rows,
    traffic_management: { share_of_annual_opex_pct: opexTotal > 0 ? (100 * tmOpex) / opexTotal : null, attributable_lcc_pv: base - lccNoTm,
      share_of_lcc_pct: (100 * (base - lccNoTm)) / base, rank_among_drivers: tmRank,
      flag: "MAJOR OPEX SENSITIVITY DRIVER: traffic management (RM/day Assumed, no source) applies to installation, every inspection round and every replacement campaign" },
  };
}

export function runDecision(ds, { overrides = null, registry = null, engineeringPresets = null, verificationRecord = null } = {}) {
  const R = runCostModel(ds, { overrides, registry });
  const policy = R.inputs.decision_policy;
  if (!policy) throw new FinError("NO_POLICY", "cp2_inputs.decision_policy is required");
  const comp = computational(R, verificationRecord);
  const tech = technical(policy, engineeringPresets);
  const com = commercial(ds, R, R.inputs, policy, overrides);
  const phys = physical(policy, tech);
  return {
    engine: DECISION_VERSION, cost_engine: R.engine,
    status: "Decision support only. Recommendations are computed from provisional inputs and editable policy; the human decision is recorded separately.",
    precedence: policy.precedence,
    computational_validity: comp, technical_feasibility: tech, commercial_feasibility: com, physical_deployment_readiness: phys,
    summary: { computational_validity: comp.outcome, technical_feasibility: tech.outcome, commercial_manufacturer: com.manufacturer.outcome,
               commercial_concessionaire: com.concessionaire.outcome, physical_deployment_readiness: phys.outcome },
    sensitivity: sensitivity(ds, R, policy, overrides),
    conventional_alternatives: policy.conventional_alternatives,
    editable_targets: { commercial_target_price_myr: R.inputs.commercial.commercial_target_price_myr, target_manufacturing_cost_myr: R.inputs.commercial.target_manufacturing_cost_myr,
                        note: "Editable; not locked. The final selling price is set at the BMC review, not by this engine." },
    human_decision: { required: true, decision: null, recorded_by: null, date: null, note: "To be recorded by the Director; the engine never records a decision." },
    cost_model: R,
  };
}
