// HYPRN-67 M2b cost engine: component-linked OPEX, replacements, end of life and lifecycle cost (pure).
// Conventions (D5-D7): CAPEX at t = 0; recurring costs at the end of years 1..n; a replacement with interval I
// occurs at t = kI only when kI < n; straight-line residual only for assets with a defined life; each asset class
// receives residual OR disposal, never both. Real terms by default; nominal mode escalates at i and discounts at
// (1+r)(1+i)-1, which must give the same present value.

import { FinError, requireFinite, requireRate, crf } from "./money.js";

const EPS = 1e-9;

export function replacementYears(interval, n) {
  if (interval === null || interval === undefined) return [];
  requireFinite(interval, "interval_years", { min: 1, integer: true });
  const out = [];
  for (let k = 1; k * interval < n; k++) out.push(k * interval);
  return out;
}

// Generic discounted lifecycle over explicit flows: [{category, year, amount}] (amount > 0 = cost).
export function lifecycleCost({ capex, flows, years, rate, mode = "real", inflation = 0 }) {
  const n = requireFinite(years, "study_years", { min: 1, max: 100, integer: true });
  const r = requireRate(rate, "discount_rate");
  if (mode !== "real" && mode !== "nominal") throw new FinError("UNKNOWN_MODE", `mode ${mode}`, "mode");
  const i = mode === "nominal" ? requireRate(inflation, "inflation") : 0;
  const rUsed = mode === "nominal" ? (1 + r) * (1 + i) - 1 : r;
  requireFinite(capex, "capex", { min: 0 });
  const cats = ["capex", "opex", "replacement", "disposal", "residual"];
  const table = [];
  for (let t = 0; t <= n; t++) table.push({ year: t, ...Object.fromEntries(cats.map((c) => [c, 0])) });
  table[0].capex = capex;
  for (const f of flows) {
    requireFinite(f.amount, `flow.${f.category}`);
    if (!Number.isInteger(f.year) || f.year < 1 || f.year > n) throw new FinError("BAD_YEAR", `flow year ${f.year}`, f.category);
    if (!cats.includes(f.category)) throw new FinError("BAD_CATEGORY", `category ${f.category}`, f.category);
    table[f.year][f.category] += f.amount;
  }
  let pv = 0, cum = 0;
  for (const row of table) {
    const real = row.capex + row.opex + row.replacement + row.disposal + row.residual;
    const esc = Math.pow(1 + i, row.year);
    row.real_total = real;
    row.cash_total = real * esc;
    row.discount_factor = 1 / Math.pow(1 + rUsed, row.year);
    row.pv = row.cash_total * row.discount_factor;
    pv += row.pv;
    cum += row.cash_total;
    row.cumulative_cash = cum;
  }
  return { table, lcc_pv: pv, undiscounted_total: cum, mode, rate_real: r, rate_used: rUsed, inflation: i, years: n,
           eac: pv * crf(r, n), crf: crf(r, n) };
}

// Historical regression fixture: capex, constant opex, replacements at kI < n, disposal at n.
export function legacyLcc(f) {
  const flows = [];
  for (let t = 1; t <= f.years; t++) flows.push({ category: "opex", year: t, amount: f.annual_opex });
  for (const y of replacementYears(f.replacement_interval, f.years)) flows.push({ category: "replacement", year: y, amount: f.replacement_cost });
  flows.push({ category: "disposal", year: f.years, amount: f.disposal });
  return lifecycleCost({ capex: f.capex, flows, years: f.years, rate: f.rate }).lcc_pv;
}

// Concessionaire lifecycle from deployment CAPEX and component-linked OPEX.
export function concessionaireLifecycle({ capexResult, inputs, model, refBatch, overrideMode }) {
  const lc = inputs.lifecycle, op = inputs.opex, rates = inputs.deployment.rates;
  const n = requireFinite(lc.study_years, "lifecycle.study_years", { min: 1, max: 100, integer: true });
  const N = capexResult.nodes.nodes, G = capexResult.gateways.gateways;
  const lr = rates.labour_rate_myr_per_h;
  const sf = requireFinite(op.spares_cost_factor, "opex.spares_cost_factor", { min: 0 });
  const npd = rates.nodes_per_day;
  const tmDays = N > 0 ? Math.ceil(N / npd - EPS) : 0;
  const lensParts = model.partsCostPerUnit(op.lens_bom_ids, refBatch);
  const resealParts = model.partsCostPerUnit(op.reseal_bom_ids, refBatch);
  const annual = [
    { id: "inspection_labour", amount: N * op.inspection_visits_per_node_year * op.inspection_h_per_visit * op.inspection_crew * lr },
    { id: "inspection_traffic_mgmt", amount: tmDays * op.inspection_visits_per_node_year * rates.traffic_mgmt_myr_per_day },
    { id: "gateway_backhaul", amount: G * op.gateway_backhaul_myr_per_gateway_year },
    { id: "lens_damage_expected", amount: N * op.lens_damage_rate_per_node_year * (lensParts * sf + op.lens_labour_h * op.lens_crew * lr) },
  ];
  for (const a of annual) requireFinite(a.amount, `opex.${a.id}`, { min: 0 });
  const flows = [];
  for (let t = 1; t <= n; t++) for (const a of annual) flows.push({ category: "opex", year: t, amount: a.amount, id: a.id });
  const repl = [];
  let gwLast = 0;
  const gwRepl = inputs.replacements.find((x) => x.asset === "gateway");
  for (const rp of inputs.replacements) {
    const yrs = replacementYears(rp.interval_years, n);
    let perEvent;
    if (rp.asset === "node") {
      const parts = model.partsCostPerUnit(rp.bom_ids, refBatch) * sf + (rp.with_reseal ? resealParts * sf : 0);
      perEvent = N * (parts + rp.labour_h * rp.crew * lr) + (rp.campaign_traffic_mgmt ? tmDays * rates.traffic_mgmt_myr_per_day : 0);
    } else if (rp.asset === "gateway") {
      perEvent = G * (rates.gateway_unit_myr + rates.gateway_install_myr);
      if (yrs.length) gwLast = yrs[yrs.length - 1];
    } else throw new FinError("UNKNOWN_ASSET", `asset ${rp.asset}`, rp.id);
    requireFinite(perEvent, `replacement.${rp.id}`, { min: 0 });
    for (const y of yrs) flows.push({ category: "replacement", year: y, amount: perEvent, id: rp.id });
    repl.push({ id: rp.id, asset: rp.asset, interval_years: rp.interval_years, years: yrs, cost_per_event: perEvent });
  }
  const eol = [];
  const nodeE = inputs.end_of_life.node, gwE = inputs.end_of_life.gateway;
  if (nodeE.treatment === "disposal") eol.push({ id: "node_disposal", category: "disposal", amount: N * nodeE.disposal_myr });
  else if (nodeE.treatment !== "none") throw new FinError("NODE_RESIDUAL_UNDEFINED", "Node residual needs a defined node service life (not set)", "end_of_life.node");
  if (gwE.treatment === "residual") {
    if (!gwRepl || !gwRepl.interval_years) throw new FinError("RESIDUAL_NO_LIFE", "Gateway residual needs a replacement interval", "end_of_life.gateway");
    const I = gwRepl.interval_years;
    const remaining = Math.min(1, Math.max(0, (gwLast + I - n) / I));
    eol.push({ id: "gateway_residual", category: "residual", amount: -G * rates.gateway_unit_myr * remaining, remaining_fraction: remaining });
  } else if (gwE.treatment === "disposal") eol.push({ id: "gateway_disposal", category: "disposal", amount: G * gwE.disposal_myr });
  for (const e of eol) flows.push({ category: e.category, year: n, amount: e.amount, id: e.id });
  const res = lifecycleCost({ capex: capexResult.capex_total, flows, years: n, rate: lc.real_discount_rate,
                              mode: overrideMode ?? lc.mode, inflation: lc.inflation });
  const L = inputs.deployment.cases[inputs.deployment.case_id].length_km;
  return {
    ...res, annual_opex: annual, replacements: repl, end_of_life: eol,
    lcc_per_node: N > 0 ? res.lcc_pv / N : null,
    lcc_per_km: L ? res.lcc_pv / L : null,
    eac_per_node_year: N > 0 ? res.eac / N : null,
    perspective: "Concessionaire (asset owner): pays the acquisition price; BOM cost does not enter",
  };
}
