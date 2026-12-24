// HYPRN-67 M2b cost engine: manufacturer financial analysis, distributor margin, contribution, break-even,
// ROI / NPV / payback and target costing (pure). Manufacturer perspective only: the concessionaire
// lifecycle is in lifecycle.js and never mixes with these figures.
//
// Definitions
//   net revenue per unit      NR = P (1 - m_d)            (manufacturer revenue after the distributor margin)
//   unit variable cost        VC = selected manufacturing cost per unit (+ warranty allowance if set)
//   unit contribution         c  = NR - VC               (contribution is NOT net profit)
//   annual contribution       C_t = c Q_t
//   operating result          CF_t = c Q_t - F           (after annual fixed overhead F)
//   net result over horizon   sum CF_t - I0              (after initial development investment; pre-tax, no financing)
//   NPV                       -I0 + sum CF_t / (1 + r)^t
//   ROI (undiscounted)        (sum CF_t - I0) / I0
// The horizon is the length of the sales projection (5 years by default); it is never extrapolated.

import { FinError, requireFinite, requireRate, paybackYears } from "./money.js";

const EPS = 1e-9;
const ceilUnits = (x) => Math.ceil(x - EPS);

export function unitEconomics({ price, distributorMargin, variableCost }) {
  requireFinite(price, "selling_price_myr", { min: 0 });
  const m = requireRate(distributorMargin, "distributor_margin");
  requireFinite(variableCost, "unit_variable_cost", { min: 0 });
  const nr = price * (1 - m);
  const c = nr - variableCost;
  return { price, distributor_margin: m, distributor_margin_per_unit: price * m, net_revenue_per_unit: nr,
           unit_variable_cost: variableCost, unit_contribution: c,
           contribution_margin_ratio: nr > 0 ? c / nr : null };
}

export function manufacturerFinancials({ price, distributorMargin, variableCost, sales, fixedOverhead, investment, rate }) {
  const ue = unitEconomics({ price, distributorMargin, variableCost });
  if (!Array.isArray(sales) || sales.length === 0) throw new FinError("NO_SALES", "annual_sales_units must be a non-empty list", "annual_sales_units");
  sales.forEach((q, i) => requireFinite(q, `annual_sales_units[${i}]`, { min: 0, integer: true }));
  const F = requireFinite(fixedOverhead, "annual_fixed_overhead_myr", { min: 0 });
  const I0 = requireFinite(investment, "initial_investment_myr", { min: 0 });
  const r = requireRate(rate, "discount_rate");
  const c = ue.unit_contribution;
  const years = [];
  let npv = -I0, sumCF = 0, sumContribution = 0, sumUnits = 0, sumRevenue = 0, cumCF = -I0, cumDCF = -I0;
  const cfs = [], dcfs = [];
  sales.forEach((Q, idx) => {
    const t = idx + 1;
    const d = 1 / Math.pow(1 + r, t);
    const revenue = ue.net_revenue_per_unit * Q;
    const variable = variableCost * Q;
    const contribution = c * Q;
    const cf = contribution - F;
    npv += cf * d;
    sumCF += cf; sumContribution += contribution; sumUnits += Q; sumRevenue += revenue;
    cumCF += cf; cumDCF += cf * d;
    cfs.push(cf); dcfs.push(cf * d);
    years.push({ year: t, units: Q, gross_sales_at_price: price * Q, distributor_margin: price * ue.distributor_margin * Q,
                 net_revenue: revenue, variable_cost: variable, contribution, fixed_overhead: F, operating_result: cf,
                 discount_factor: d, pv_operating_result: cf * d, cumulative_after_investment: cumCF, cumulative_discounted_after_investment: cumDCF });
  });
  const achievable = c > 0;
  const reason = achievable ? null : (c === 0 ? "Unit contribution is zero at this price and cost" : "Unit contribution is negative at this price and cost");
  const notAch = { value: null, status: "not achievable", reason };
  const fixedBE = achievable ? { value: ceilUnits(F / c), exact: F / c, status: "achievable" } : notAch;
  const invRec = achievable ? { value: ceilUnits(I0 / c), exact: I0 / c, status: "achievable" } : notAch;
  const yr1 = achievable ? { value: ceilUnits((F + I0) / c), exact: (F + I0) / c, status: "achievable" } : notAch;
  const sp = paybackYears(I0, cfs);
  const dp = paybackYears(I0, dcfs);
  return {
    perspective: "Manufacturer (seller to distributor/concessionaire); pre-tax, no financing, no working capital, recurring revenue off (D14)",
    horizon_years: sales.length, horizon_note: "Sales projection horizon; not extrapolated beyond the input years",
    unit: ue, years,
    totals: { units: sumUnits, net_revenue: sumRevenue, contribution: sumContribution, fixed_overhead: F * sales.length,
              operating_result_before_investment: sumCF, initial_investment: I0, net_result_after_investment: sumCF - I0 },
    npv, roi: I0 > 0 ? (sumCF - I0) / I0 : null,
    break_even_units_per_year_fixed_overhead: fixedBE,
    investment_recovery_units: invRec,
    first_year_full_cost_recovery_units: yr1,
    simple_payback_years: sp === null ? { value: null, status: "not reached within horizon" } : { value: sp, status: "reached" },
    discounted_payback_years: dp === null ? { value: null, status: "not reached within horizon" } : { value: dp, status: "reached" },
    contribution_status: achievable ? "positive" : "not achievable: " + reason,
  };
}

// Target costing (Director section 4). Illustrative outputs only: not willingness to pay, not a commercial target price.
export function targetCosting({ price, distributorMargin, selectedCost, targetMargins, sales, fixedOverhead, investment, rate,
                                targetManufacturingCost = null, commercialTargetPrice = null }) {
  const m = requireRate(distributorMargin, "distributor_margin");
  requireFinite(selectedCost, "selected_variable_cost", { min: 0 });
  const nr = price * (1 - m);
  const zeroContributionPrice = selectedCost / (1 - m);
  const rows = targetMargins.map((tm) => {
    requireFinite(tm, "target_contribution_margin", { min: 0, max: 0.999999999 });
    const maxVC = nr * (1 - tm);
    const reduction = selectedCost - maxVC;
    return {
      target_contribution_margin: tm,
      max_allowable_variable_cost: maxVC,
      required_cost_reduction: reduction > 0 ? reduction : 0,
      required_cost_reduction_pct: reduction > 0 ? (100 * reduction) / selectedCost : 0,
      reduction_status: reduction > 0 ? "reduction required" : "no reduction required",
      price_required_for_target_margin: selectedCost / ((1 - tm) * (1 - m)),
    };
  });
  // Fixed overhead and development recovery, assessed separately from contribution.
  const r = requireRate(rate, "discount_rate");
  let sumQ = 0, sumQd = 0, sumFd = 0, sumVQd = 0;
  sales.forEach((Q, i) => { const d = 1 / Math.pow(1 + r, i + 1); sumQ += Q; sumQd += Q * d; sumFd += fixedOverhead * d; sumVQd += selectedCost * Q * d; });
  const fixedPerUnit = sumQ > 0 ? (fixedOverhead * sales.length) / sumQ : null;
  const devPerUnit = sumQ > 0 ? investment / sumQ : null;
  const recovery = {
    horizon_years: sales.length, horizon_units: sumQ,
    fixed_overhead_per_unit_undiscounted: fixedPerUnit,
    development_recovery_per_unit_undiscounted: devPerUnit,
    full_cost_price_undiscounted: sumQ > 0 ? (selectedCost + fixedPerUnit + devPerUnit) / (1 - m) : null,
    npv_zero_price: sumQd > 0 ? (investment + sumFd + sumVQd) / ((1 - m) * sumQd) : null,
    note: "Prices that recover fixed overhead and initial development over the sales projection; contribution alone does not",
  };
  const out = {
    label: "Illustrative cost-based outputs. Not customer willingness to pay and not the commercial target price (to be set at the BMC review)",
    selling_price: price, net_revenue_per_unit: nr, selected_variable_cost: selectedCost,
    current_unit_contribution: nr - selectedCost,
    min_zero_contribution_price: zeroContributionPrice,
    target_margin_rows: rows, overhead_and_development_recovery: recovery,
  };
  if (targetManufacturingCost !== null && targetManufacturingCost !== undefined) {
    requireFinite(targetManufacturingCost, "target_manufacturing_cost_myr", { min: 0 });
    out.target_manufacturing_cost = { value: targetManufacturingCost, gap_to_selected: selectedCost - targetManufacturingCost,
      unit_contribution_at_target_cost: nr - targetManufacturingCost, contribution_margin_ratio: nr > 0 ? (nr - targetManufacturingCost) / nr : null };
  } else out.target_manufacturing_cost = { value: null, status: "not set" };
  if (commercialTargetPrice !== null && commercialTargetPrice !== undefined) {
    requireFinite(commercialTargetPrice, "commercial_target_price_myr", { min: 0 });
    const nrT = commercialTargetPrice * (1 - m);
    out.commercial_target_price = { value: commercialTargetPrice, net_revenue: nrT, unit_contribution: nrT - selectedCost,
      status: "user-entered commercial target; not validated willingness to pay" };
  } else out.commercial_target_price = { value: null, status: "not set: to be determined at the BMC review" };
  return out;
}
