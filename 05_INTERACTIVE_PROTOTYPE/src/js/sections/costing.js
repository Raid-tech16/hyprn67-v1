// Costing & Decision Simulator section (M6 CP1).
//
// Decision support over the approved M2b cost and decision engines, in three perspectives that are never merged:
// manufacturer, concessionaire and decision support. Rules (contracts §5, §5a, §24; Director decisions D1-D6, D12-D13):
//  - One calculation path: every figure is read from the shared finance scheduler (integration/financial.js), which runs
//    the engines on store.finance.overrides. No formula is evaluated here; numbers are only formatted and drawn.
//  - Aggregate figures only: no component prices, BOM lines, rates or replacement-event costs reach this module.
//  - Decision results are shown only for the current inputs. While the full evaluation is pending they read
//    "Updating"; an invalid input clears every figure and shows the engine's message.
//  - The conditional commercial target is a separate, labelled scenario; it never replaces the current estimate.
//  - The human decision record is the user's own, kept for this page session only, and is never a computed result.
//  - Controller API (M7): setPerspective, showState, state, states, setScenario, setBatch, setDeployment, whenSettled.

import { financeFor, POLICY_KEYS, DECISION_DIMENSIONS } from "../integration/financial.js";
import { FIELDS, CASE_LABEL, markInvalid } from "../integration/finance-inputs.js";
import { h } from "../ui/nav.js";
import { rm, rmTotal, num, pct, ratioPct, years as fmtYears, DASH } from "../core/format.js";
import { SCENARIO_PUBLIC, SCENARIO_GROUPS, GROUP_NOTES, PERSPECTIVES, VIZ_STATES, THRESHOLD_LABELS, DECISION_CHOICES, PROCESS_COMPARISON } from "../content/costing.js";
import { batchSvg, cumulativeSvg, influenceSvg } from "../ui/cost-svg.js";
import { vizValues, OUTCOME } from "../integration/story-values.js";

const CRIT = { PASS: "Pass", FAIL: "Fail", MISSING: "Missing", OPEN: "Open", INFO: "Info" };
const fin = (v) => typeof v === "number" && Number.isFinite(v);
const st = (o, f) => (o && o.value !== null && o.value !== undefined ? f(o.value) : o?.status ?? DASH);
const chip = (kind, text) => h("span.evidence__kind", { "data-kind": kind }, text);
const BATCH_PATH = ["manufacturing", "reference_batch"];

// Inputs: shared with the Commercial Portal (integration/finance-inputs.js, M6 CP2), so both sections write the same
// override paths and read the same effective values back.

export async function create(el, ctx) {
  const { store } = ctx;
  await loadStyles();
  const sched = financeFor(store);
  const root = el.querySelector("[data-costing]");
  el.dataset.module = "costing";
  root.replaceChildren();
  root.dataset.state = "ready";
  const S = {};                                 // value slots
  const slot = (k, tag = "span.cost-v") => (S[k] = h(tag, {}, DASH));
  const blocks = {};
  const block = (id, title, ...kids) => (blocks[id] = h("section.cost-block", { "data-block": id, "aria-labelledby": `cost-h-${id}` }, h("h3.cost-block__h", { id: `cost-h-${id}` }, title), ...kids));
  const kpi = (k, label, sub = "") => h("div.cost-kpi", { "data-kpi": k }, h("p.cost-kpi__l", {}, label), slot(k, "p.cost-kpi__v"), sub ? h("p.cost-kpi__s", {}, sub) : null);
  const dl = (rows) => h("dl.cost-dl", {}, ...rows.map(([k, label]) => h("div.cost-dl__r", {}, h("dt", {}, label), slot(k, "dd"))));
  const field = (f) => {
    const input = h("input.cost-f__in", { type: "text", inputmode: "decimal", id: `cost-f-${f.id}`, "data-field": f.id, autocomplete: "off", spellcheck: "false" });
    return h("div.cost-f", { "data-field-wrap": f.id, "data-case": f.kase ?? null },
      h("label", { for: `cost-f-${f.id}` }, f.label, h("span.cost-f__u", {}, f.unit)), input, f.note ? h("span.cost-f__n", {}, f.note) : null);
  };
  let perspective = store.get().finance.view ?? "manufacturer";
  let state = sched.state, lastDomMs = 0, renders = 0, lastEdited = null;
  const domMs = [];

  // ------------------------------------------------------------------ chrome: perspectives, status, storyline
  const tabs = h("div.cost-tabs", { role: "tablist", "aria-label": "Perspective" },
    ...PERSPECTIVES.map(([id, label]) => h("button.cost-tab", { type: "button", role: "tab", id: `cost-tab-${id}`, "aria-controls": `cost-p-${id}`, "data-tab": id }, label)));
  const status = h("p.cost-status", { role: "status", "aria-live": "polite" });
  const resetBtn = h("button.btn.btn--sm.btn--ghost", { type: "button", "data-act": "reset" }, "Reset inputs");
  const bar = h("div.cost-bar", {}, tabs, status, resetBtn);
  const pathSteps = VIZ_STATES.filter((v) => v.id !== "optimisation" && v.id !== "target");
  const path = h("ol.cost-path", { "aria-label": "From one unit to a decision" },
    ...pathSteps.map((v) => h("li", {}, h("button.cost-path__b", { type: "button", "data-state-id": v.id },
      h("span.cost-path__t", {}, v.title), slot(`path-${v.id}`, "span.cost-path__v")))));
  const invalid = h("div.cost-invalid", { role: "alert", hidden: true });

  // ------------------------------------------------------------------ manufacturer
  const scenarioSel = h("select.cost-f__in", { id: "cost-f-scenario", "data-field": "scenario" },
    ...Object.entries(SCENARIO_GROUPS).map(([g, gl]) => h("optgroup", { label: gl },
      ...Object.entries(SCENARIO_PUBLIC).filter(([, p]) => p.group === g).map(([id, p]) => h("option", { value: id }, p.label)))));
  const batchSel = h("select.cost-f__in", { id: "cost-f-batch", "data-field": "batch" });
  const mfgInputs = h("div.cost-ctl", {},
    h("div.cost-f.cost-f--wide", {}, h("label", { for: "cost-f-scenario" }, "Manufacturing scenario"), scenarioSel, slot("scenario-note", "span.cost-f__n")),
    h("div.cost-f", {}, h("label", { for: "cost-f-batch" }, "Reference batch", h("span.cost-f__u", {}, "units")), batchSel),
    ...FIELDS.filter((f) => f.view === "manufacturer").map(field));
  const batchChart = h("div.cost-chart", { "data-chart": "batch" });
  const unitBlock = block("unit", "Manufacturing Cost Model",
    h("div.cost-kpis", {}, kpi("unit-cost", "Manufacturing cost per unit", "At the reference batch; excludes contingency and warranty"),
      kpi("unit-pess", "With contingency sensitivity", "Director-approved sensitivity allowance on the risk-cost base, not a standard"),
      kpi("unit-ref", "Reference batch")),
    h("figure.cost-fig", { "data-block": "batch" }, batchChart, h("figcaption", {}, "Unit cost falls with batch size as set-up, tooling and minimum-order effects spread over more units. Calculated from provisional inputs.")));
  const scenTable = h("table.cost-table.cost-table--scen", {}, h("caption", {}, "Unit cost and manufacturer contribution at the target selling price, by scenario. Alternatives are not validated or approved."),
    h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Scenario"), h("th", { scope: "col" }, "Unit cost"), h("th", { scope: "col" }, "Contribution"), h("th", { scope: "col", "aria-hidden": "true" }, ""))));
  const scenBody = h("tbody");
  for (const [g, gl] of Object.entries(SCENARIO_GROUPS)) {
    scenBody.append(h("tr.cost-table__g", {}, h("th", { colspan: "4", scope: "colgroup" }, gl, h("span.cost-scen__n", {}, GROUP_NOTES[g]))));
    for (const [id, p] of Object.entries(SCENARIO_PUBLIC)) if (p.group === g)
      scenBody.append(h("tr", { "data-scen": id }, h("th", { scope: "row" }, h("span.cost-scen__l", {}, p.label, p.favourable ? h("span.cost-scen__f", { title: "Favourable assumption" }, " · favourable assumption") : null)),
        slot(`sc-cost-${id}`, "td.cost-num"), slot(`sc-con-${id}`, "td.cost-num"), h("td.cost-barcell", { "aria-hidden": "true" }, h("span.cost-bar__fill", { "data-bar": id }))));
  }
  scenTable.append(scenBody);
  const optBlock = block("optimisation", "Cost Optimization",
    h("p.cost-note", {}, "Procurement alternatives and favourable bounds are sensitivities, not forecasts. Redesign options need engineering review and are not shown to be equivalent to the current design."),
    h("div.cost-scroll", {}, scenTable));
  const perfBlock = block("performance", "Projected Financial Performance",
    h("p.cost-sub", {}, "Engineering cost estimate at the target selling price. ", chip("calculated", "Calculated")),
    // M7 CP4 (Director 4.5): the target scenario and the engineering estimate are different labelled scenarios; the gap
    // and the resulting No-go are stated, not hidden
    h("p.cost-note.cost-gapnote", {}, "Two different scenarios: the target selling price is the approved planning target for the pilot; the unit cost is the engine's reconstructed engineering estimate. At today's estimate the cost is above the target price, so the contribution per unit is negative and the manufacturer dimension reads No-go. The gap is open: closing it is a design, procurement and pilot question, not a result shown here."),
    h("div.cost-kpis", {}, kpi("u-price", "Target selling price", "Approved pilot target"), kpi("u-nr", "Net revenue per unit", "After distributor margin"),
      kpi("u-con", "Contribution per unit"), kpi("u-npv", "Manufacturer NPV"), kpi("u-roi", "ROI (undiscounted)")),
    dl([["u-cm", "Contribution margin"], ["u-pb", "Simple payback"], ["u-dpb", "Discounted payback"], ["u-be", "Annual break-even volume"], ["u-fy", "First-year full recovery volume"], ["u-net", "Net result after investment"]]),
    slot("u-scope", "p.cost-scope"),
    h("details.cost-more", {}, h("summary", {}, "Price required at the current cost estimate"),
      h("p.cost-note", {}, "Cost-based reference prices from the engine's target costing. Not willingness to pay and not a commercial target price."),
      dl([["tc-zero", "Zero-contribution price"], ["tc-full", "Full-cost price (recovers overhead and development)"], ["tc-npv", "NPV break-even price"]]),
      slot("tc-margins", "div")),
    h("div.cost-band", {}, h("h4.cost-band__h", {}, "Illustrative band: manufacturer"), slot("band-m", "div"), slot("band-m-note", "p.cost-note")));
  const targetBlock = block("target", "Conditional Commercial Scenario",
    h("p.cost-target__tag", {}, chip("assumed", "Assumed"), h("strong", {}, "Conditional target. "), slot("t-status", "span")),
    h("div.cost-target__cmp", {},
      h("div.cost-target__col", {}, h("p.cost-kpi__l", {}, "Current estimate (selected scenario)"), slot("t-cur", "p.cost-kpi__v"), slot("t-cur-n", "p.cost-kpi__s")),
      h("div.cost-target__col", {}, h("p.cost-kpi__l", {}, "Target manufacturing cost"), slot("t-cost", "p.cost-kpi__v"), h("p.cost-kpi__s", {}, "Commercial target; not achieved")),
      h("div.cost-target__col", {}, h("p.cost-kpi__l", {}, "Cost reduction still required"), slot("t-gap", "p.cost-kpi__v"), h("p.cost-kpi__s", {}, "Not achieved or validated"))),
    h("p.cost-sub", {}, "A separate discussion scenario from the business model, not the approved target selling price. If its price and target cost were both reached:"),
    h("div.cost-kpis", {}, kpi("t-price", "Conditional scenario price"), kpi("t-nr", "Net revenue per unit"), kpi("t-con", "Contribution per unit"), kpi("t-cm", "Contribution margin")),
    dl([["t-be", "Annual break-even volume"], ["t-fy", "First-year full recovery volume"], ["t-net", "Cumulative net cash flow after investment"], ["t-roi", "ROI (undiscounted)"], ["t-pb", "Simple payback"], ["t-npv", "NPV"]]),
    h("details.cost-more", {}, h("summary", {}, "Assumptions, exclusions and yearly projection"), slot("t-assume", "div"), slot("t-years", "div")));

  // ------------------------------------------------------------------ concessionaire
  const caseSeg = h("fieldset.seg.cost-case", {}, h("legend.visually-hidden", {}, "Deployment case"),
    ...Object.entries(CASE_LABEL).map(([id, l]) => h("label.seg__opt", {}, h("input", { type: "radio", name: "cost-case", value: id, "data-field": "case" }), h("span", {}, l))));
  const depInputs = h("div.cost-ctl", {}, h("div.cost-f.cost-f--wide", {}, h("span.cost-f__lbl", {}, "Deployment case"), caseSeg), ...FIELDS.filter((f) => f.view === "concessionaire").map(field));
  const depBlock = block("deployment", "Deployment Cost Estimate",
    h("p.cost-sub", {}, "The concessionaire pays the purchase price; manufacturing cost does not enter its CAPEX. ", chip("calculated", "Calculated")),
    h("div.cost-kpis", {}, kpi("d-nodes", "Nodes"), kpi("d-gws", "Gateways"), kpi("d-capex", "Deployment CAPEX", "Excludes contingency"), kpi("d-pn", "CAPEX per node")),
    slot("d-cont", "p.cost-note"), slot("d-warn", "div.cost-warns"));
  const lcChart = h("div.cost-chart", { "data-chart": "cumulative" });
  const lcBlock = block("lifecycle", "Lifecycle Cost Analysis",
    h("div.cost-kpis", {}, kpi("l-opex", "Annual OPEX"), kpi("l-pv", "Life-cycle cost (present value)"), kpi("l-pn", "Per node (PV)"), kpi("l-eac", "Equivalent annual cost per node")),
    slot("l-comp", "div.cost-comp"),
    h("figure.cost-fig", {}, lcChart, h("figcaption", {}, slot("l-cap"))),
    h("table.cost-table", {}, h("caption", {}, "Replacement schedule: component, interval and timing. Costs are included only in the aggregate figures above."),
      h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Replacement"), h("th", { scope: "col" }, "Interval"), h("th", { scope: "col" }, "Within the study period"))), slot("l-repl", "tbody")),
    h("p.cost-note", {}, "Replacement intervals are assumed (no verified cycle-life or failure data). Residual value applies only where a service life is defined."));
  const sensChart = h("div.cost-chart", { "data-chart": "tornado" });
  const sensBlock = block("sensitivity", "Sensitivity",
    h("p.cost-sub", {}, slot("s-basis")),
    h("figure.cost-fig", {}, sensChart, h("figcaption", {}, slot("s-cap"))),
    slot("s-tm", "p.cost-flag"),
    h("div.cost-band", {}, h("h4.cost-band__h", {}, "Illustrative band: concessionaire"), slot("band-c", "div"), slot("band-c-note", "p.cost-note")));

  // ------------------------------------------------------------------ decision
  const dimCards = DECISION_DIMENSIONS.map((d) => h("article.cost-dim", { "data-dim": d.key },
    h("h4.cost-dim__h", {}, d.label), slot(`dim-${d.key}`, "p.cost-dim__o"), slot(`dim-m-${d.key}`, "p.cost-dim__m"),
    h("details.cost-more", {}, h("summary", {}, "Criteria"), slot(`dim-c-${d.key}`, "ul.cost-crit"))));
  const dimBlock = block("dimensions", "Decision Support",
    h("p.cost-sub", {}, "Five separate dimensions. They are never combined into one verdict, and a favourable cost result never overrides a technical or safety gate."),
    h("div.cost-dims", {}, ...dimCards), slot("dec-prec", "p.cost-note"), slot("dec-unset", "p.cost-note"));
  const policyFields = POLICY_KEYS.map((k) => h("div.cost-f", {}, h("label", { for: `cost-th-${k}` }, THRESHOLD_LABELS[k][0], h("span.cost-f__u", {}, THRESHOLD_LABELS[k][1])),
    h("input.cost-f__in", { type: "text", inputmode: "decimal", id: `cost-th-${k}`, "data-threshold": k, placeholder: "Not set", autocomplete: "off" })));
  const policyBlock = block("policy", "Decision policy",
    h("p.cost-sub", {}, chip("assumed", "User-defined policy"), " Thresholds for this session only. They are choices, not evidence. Leave a field empty to keep it unset; an unset threshold reports “need more data”."),
    slot("pol-mode", "p.cost-note"), h("div.cost-ctl", {}, ...policyFields),
    h("button.btn.btn--sm.btn--ghost", { type: "button", "data-act": "reset-policy" }, "Restore dataset policy"));
  const procBlock = block("process", "Conventional and proposed processes",
    h("table.cost-table", {}, h("caption", {}, `Qualitative comparison. Source: ${PROCESS_COMPARISON.source}.`),
      h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Aspect"), h("th", { scope: "col" }, "Conventional approach"), h("th", { scope: "col" }, "Proposed data-based approach"))),
      h("tbody", {}, ...PROCESS_COMPARISON.rows.map(([a, c, p]) => h("tr", {}, h("th", { scope: "row" }, a), h("td", {}, c), h("td", {}, p))))),
    h("p.cost-note", {}, PROCESS_COMPARISON.note));
  const recForm = h("form.cost-rec", { "data-form": "decision" },
    h("fieldset", {}, h("legend", {}, "Decision"), ...DECISION_CHOICES.map(([v, l]) => h("label.cost-rec__opt", {}, h("input", { type: "radio", name: "cost-choice", value: v, required: true }), h("span", {}, l)))),
    h("div.cost-f", {}, h("label", { for: "cost-rec-by" }, "Recorded by"), h("input.cost-f__in", { id: "cost-rec-by", name: "by", type: "text", autocomplete: "off", maxlength: "80" })),
    h("div.cost-f", {}, h("label", { for: "cost-rec-note" }, "Reason"), h("textarea.cost-f__in", { id: "cost-rec-note", name: "note", rows: "2", maxlength: "400" })),
    h("button.btn.btn--sm", { type: "submit" }, "Record decision"));
  const recordBlock = block("record", "Human decision record",
    h("p.cost-sub", {}, chip("assumed", "User decision"), " Made and recorded by a person. It is not a computational result, is kept only for this page session and is not sent anywhere."),
    recForm, slot("rec-out", "div.cost-rec__out"));

  const panel = (id, ...kids) => h("div.cost-panel", { id: `cost-p-${id}`, role: "tabpanel", "aria-labelledby": `cost-tab-${id}`, "data-panel": id, tabindex: "-1" }, ...kids);
  const panels = {
    manufacturer: panel("manufacturer", mfgInputs, unitBlock, optBlock, perfBlock, targetBlock),
    concessionaire: panel("concessionaire", depInputs, depBlock, lcBlock, sensBlock),
    decision: panel("decision", dimBlock, policyBlock, procBlock, recordBlock)
  };
  root.append(bar, path, invalid, ...Object.values(panels),
    h("p.cost-foot", {}, "Figures are calculated by the project's cost and decision engines from provisional inputs. They are feasibility estimates, not quotations, verified supplier prices or market findings. No component prices are shown."));

  // ------------------------------------------------------------------ rendering
  // M6 CP4: public per-unit figures are shown only in tagged locations (the CP2 public presentation boundary, as in the
  // Commercial Portal), so a restricted amount that equals one of them is never exempt elsewhere.
  for (const [k, field] of [["u-price", "unit.price"], ["t-price", "target.price"], ["unit-cost", "manufacturing.cost"]]) S[k].dataset.public = field;
  const put = (k, text, attrs) => { const e = S[k]; if (!e) return; if (e.textContent !== text) e.textContent = text; if (attrs) for (const [a, v] of Object.entries(attrs)) v === null ? e.removeAttribute(a) : e.setAttribute(a, v); };
  const sign = (v) => (fin(v) ? (v > 0 ? "pos" : v < 0 ? "neg" : null) : null);
  const kv = (k, text, v) => { put(k, text); const w = S[k]?.closest(".cost-kpi"); if (w) { const s = sign(v); s ? (w.dataset.sign = s) : delete w.dataset.sign; } };
  const upd = (label) => (PENDING === DASH ? "" : `${label}: updating…`);
  let PENDING = "Updating…";          // shown where decision results await the full run; a dash on input error

  function renderCost(P) {
    const M = P.manufacturing, U = P.unit, MF = P.manufacturer, DP = P.deployment, L = P.lifecycle;
    put("scenario-note", `${P.scenario.group_label}. ${P.scenario.note}`);
    kv("unit-cost", rm(M.cost_per_unit), M.cost_per_unit > 0 ? 0 : M.cost_per_unit);
    put("unit-pess", rm(M.pessimistic_cost_per_unit));
    put("unit-ref", `${num(M.reference_batch, 0)} units`);
    batchChart.innerHTML = batchSvg({ pts: M.batches.map((b) => ({ label: num(b.units, 0), v: b.cost_per_unit })), ref: M.batches.findIndex((b) => b.units === M.reference_batch),
      fmt: (v) => rm(v, 0), title: `Manufacturing cost per unit by batch size; ${rm(M.cost_per_unit)} at the reference batch of ${num(M.reference_batch, 0)}` });
    kv("u-price", rm(U.price)); kv("u-nr", rm(U.net_revenue)); kv("u-con", rm(U.contribution), U.contribution);
    kv("u-npv", rmTotal(MF.npv), MF.npv); kv("u-roi", ratioPct(MF.roi), MF.roi);
    put("u-cm", ratioPct(U.contribution_margin)); put("u-pb", st(MF.simple_payback, (v) => fmtYears(v, 2))); put("u-dpb", st(MF.discounted_payback, (v) => fmtYears(v, 2)));
    put("u-be", st(MF.break_even, (v) => `${num(v, 0)} units/year`)); put("u-fy", st(MF.first_year_recovery, (v) => `${num(v, 0)} units`)); put("u-net", rmTotal(MF.net_result_after_investment));
    const TC = P.target_costing;
    put("tc-zero", rm(TC.zero_contribution_price)); put("tc-full", rm(TC.full_cost_price)); put("tc-npv", rm(TC.npv_zero_price));
    S["tc-margins"].replaceChildren(h("table.cost-table", {}, h("caption", {}, "Price needed for a target contribution margin at the current cost"),
      h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Target margin"), h("th", { scope: "col" }, "Required price"), h("th", { scope: "col" }, "Required cost reduction at the current price"))),
      h("tbody", {}, ...TC.margins.map((r) => h("tr", {}, h("th", { scope: "row" }, ratioPct(r.margin, 0)), h("td.cost-num", {}, rm(r.price_required)), h("td.cost-num", {}, `${rm(r.reduction)} (${pct(r.reduction_pct, 0)})`))))));
    renderTarget(P.target);
    // concessionaire
    put("d-nodes", num(DP.nodes, 0)); put("d-gws", num(DP.gateways, 0)); put("d-capex", rmTotal(DP.capex_total)); put("d-pn", rm(DP.capex_per_node, 0));
    put("d-cont", `With contingency sensitivity on the provisional cost lines: ${DP.capex_with_contingency.map((c) => `${ratioPct(c.allowance, 0)} → ${rmTotal(c.total)}`).join("; ")}. Sensitivity only, not a standard allowance.`);
    put("l-opex", rmTotal(L.opex_annual)); put("l-pv", rmTotal(L.lcc_pv)); put("l-pn", rm(L.lcc_per_node, 0)); put("l-eac", rm(L.eac_per_node_year, 0));
    const C = L.composition_undiscounted, tot = C.capex + C.operation_and_replacement + C.end_of_life;
    const segs = [["capex", "CAPEX", C.capex], ["opex", "Operation, maintenance and replacement", C.operation_and_replacement], ["eol", "End of life (net of residual value)", C.end_of_life]];
    S["l-comp"].replaceChildren(h("p.cost-comp__h", {}, `Undiscounted total over ${L.years} years: ${rmTotal(L.undiscounted_total)} (real terms)`),
      h("div.cost-comp__bar", { role: "img", "aria-label": segs.map(([, l, v]) => `${l} ${rmTotal(v)}`).join(", ") },
        ...segs.filter(([, , v]) => tot > 0 && v > 0).map(([k, , v]) => h("span", { "data-seg": k, style: `flex-basis:${(100 * v) / tot}%` }))),
      h("ul.cost-comp__key", {}, ...segs.map(([k, l, v]) => h("li", { "data-seg": k }, h("span", {}, l), h("span.cost-num", {}, rmTotal(v))))));
    const marks = P.replacements.flatMap((r) => r.years.map((y) => ({ year: y, label: r.label.split(" ")[0] })));
    lcChart.innerHTML = cumulativeSvg({ pts: L.cumulative.map((c) => ({ year: c.year, v: c.cumulative })), markers: marks, fmt: (v) => rmTotal(v),
      title: `Cumulative undiscounted cost over ${L.years} years, reaching ${rmTotal(L.undiscounted_total)}; replacement years marked` });
    put("l-cap", `Cumulative cost, undiscounted, real terms; vertical lines mark replacement years. Present value at ${ratioPct(L.discount_rate, 1)}: ${rmTotal(L.lcc_pv)}.`);
    S["l-repl"].replaceChildren(...P.replacements.map((r) => h("tr", {}, h("th", { scope: "row" }, r.label), h("td", {}, fmtYears(r.interval_years, 0)),
      h("td", {}, r.years.length ? `Year ${r.years.join(", ")}` : "None within the study period"))));
    // inputs (only fields not being edited)
    syncInputs(P);
  }

  function renderTarget(T) {
    targetBlock.hidden = !T;
    if (!T) return;
    const O = T.outputs;
    put("t-status", T.status);
    put("t-cur", rm(T.current.cost_per_unit)); put("t-cur-n", T.current.scenario);
    put("t-cost", rm(T.inputs.target_cost_per_unit)); put("t-gap", rm(T.current.gap_to_target));
    put("t-price", rm(T.inputs.price)); put("t-nr", rm(O.net_revenue_per_unit)); kv("t-con", rm(O.unit_contribution), O.unit_contribution); put("t-cm", ratioPct(O.contribution_margin));
    put("t-be", st(O.break_even, (v) => `${num(v, 0)} units/year`)); put("t-fy", st(O.first_year_recovery, (v) => `${num(v, 0)} units`));
    put("t-net", rmTotal(O.net_result_after_investment)); put("t-roi", ratioPct(O.roi)); put("t-pb", st(O.simple_payback, (v) => fmtYears(v, 2))); put("t-npv", rmTotal(O.npv));
    S["t-assume"].replaceChildren(
      h("ul.cost-list", {},
        h("li", {}, `Distributor margin ${ratioPct(T.inputs.distributor_margin, 0)} (proposed distributor term, not agreed)`),
        h("li", {}, `Initial investment ${rmTotal(T.inputs.initial_investment)}; annual fixed operating cost ${rmTotal(T.inputs.annual_fixed_cost)}`),
        h("li", {}, `Illustrative sales: ${T.inputs.annual_sales_units.map((q) => num(q, 0)).join(", ")} units in years one to ${T.inputs.annual_sales_units.length}`),
        h("li", {}, `NPV and discounted payback use the manufacturer discount rate of ${ratioPct(T.inputs.discount_rate, 1)}`),
        ...T.exclusions.map((x) => h("li", {}, x))),
      h("p.cost-note", {}, `${T.not_achieved} Source: ${T.provenance.source}. Configuration ${T.version}.`));
    S["t-years"].replaceChildren(h("table.cost-table", {}, h("caption", {}, "Target scenario by year (if both targets were reached)"),
      h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Year"), h("th", { scope: "col" }, "Units"), h("th", { scope: "col" }, "Operating result"), h("th", { scope: "col" }, "Cumulative after investment"))),
      h("tbody", {}, ...O.years.map((y) => h("tr", {}, h("th", { scope: "row" }, String(y.year)), h("td.cost-num", {}, num(y.units, 0)), h("td.cost-num", {}, rmTotal(y.operating_result)), h("td.cost-num", {}, rmTotal(y.cumulative)))))));
  }

  function renderDecision(F) {          // F = full projection, or null while pending / on error
    const pend = !F;
    for (const id of Object.keys(SCENARIO_PUBLIC)) {
      const r = F?.decision.scenarios.find((s) => s.id === id);
      put(`sc-cost-${id}`, pend ? PENDING : rm(r?.unit_cost)); put(`sc-con-${id}`, pend ? PENDING : rm(r?.unit_contribution));
      const row = scenBody.querySelector(`[data-scen="${id}"]`);
      row.toggleAttribute("data-current", !!r?.current);
      if (r && r.unit_contribution < 0) row.dataset.sign = "neg"; else delete row.dataset.sign;
    }
    const max = F ? Math.max(...F.decision.scenarios.map((s) => s.unit_cost).filter(fin)) : 0;
    for (const b of scenBody.querySelectorAll("[data-bar]")) { const r = F?.decision.scenarios.find((s) => s.id === b.dataset.bar); b.style.width = r && max > 0 ? `${(100 * r.unit_cost) / max}%` : "0"; }
    put("u-scope", pend ? upd("Commercial assessment") : F.summary.decision.meanings.commercial_manufacturer);
    // manufacturer band
    const BM = F?.decision.bands?.manufacturer;
    S["band-m"].replaceChildren(...(BM ? [h("table.cost-table", {}, h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Case"), h("th", { scope: "col" }, "Unit cost"), h("th", { scope: "col" }, "Contribution"))),
      h("tbody", {}, ...BM.map((b) => h("tr", { "data-sign": b.contribution < 0 ? "neg" : null }, h("th", { scope: "row" }, h("span.cost-band__id", {}, b.id), " ", b.label), h("td.cost-num", {}, rm(b.cost_per_unit)), h("td.cost-num", {}, rm(b.contribution))))))] : [h("p.cost-note", {}, PENDING)]));
    put("band-m-note", BM ? `${BM.map((b) => `${b.id}: ${b.basis}`).join(". ")}. ${F.decision.bands.note}` : "");
    // concessionaire warnings and sensitivity
    const SC = F?.summary.concessionaire;
    S["d-warn"].replaceChildren(...(SC ? [...SC.sustainability_warnings.map((w) => h("p.cost-warn", { "data-sev": w.severity }, h("strong", {}, "Sustainability warning. "), w.text)),
      h("p.cost-flag", {}, h("strong", {}, "Traffic management. "), `${SC.traffic_management.flag}. Share of life-cycle cost: ${pct(SC.traffic_management.share_of_lcc_pct, 1)}.`)] : [h("p.cost-note", {}, upd("Warnings"))]));
    const SN = F?.decision.sensitivity;
    put("s-basis", SN ? `${SN.basis}. Base: ${rmTotal(SN.base)} present value.` : upd("Sensitivity"));
    sensChart.innerHTML = SN ? influenceSvg({ title: `Relative influence index on life-cycle cost, ${SN.drivers.length} inputs ranked; largest input = 100 (${SN.drivers[0]?.label}); not a percentage change in life-cycle cost`,
      heading: `Relative influence index (largest input = 100), one input at ×${SN.factors[0]} and ×${SN.factors.at(-1)}`,
      rows: SN.drivers.map((d) => ({ label: d.label, share: d.relative_influence, rank: d.rank, flag: d.id === "traffic_management" })) }) : "";
    put("s-cap", SN ? `Index: each input's life-cycle cost range (low to high factor) divided by the largest input's range, × 100. It ranks influence only. It is not a percentage change in life-cycle cost and not a share of it. Single-input cost ranges are not shown, because one input's range can reveal an individual rate or unit price; the joint band below is aggregate.` : "");
    put("s-tm", SN ? `Traffic management ranks ${num(SN.traffic_management.rank, 0)} of ${num(SN.drivers.length, 0)} drivers and is ${pct(SN.traffic_management.share_of_annual_opex_pct, 1)} of annual OPEX (rate Assumed, no source).` : "");
    const BC = F?.decision.bands?.concessionaire;
    S["band-c"].replaceChildren(...(BC ? [h("table.cost-table", {}, h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Case"), h("th", { scope: "col" }, "CAPEX"), h("th", { scope: "col" }, "Annual OPEX"), h("th", { scope: "col" }, "Life-cycle cost (PV)"))),
      h("tbody", {}, ...BC.rows.map((r) => h("tr", {}, h("th", { scope: "row" }, `${r.id} (×${r.factor})`), h("td.cost-num", {}, rmTotal(r.capex_total)), h("td.cost-num", {}, rmTotal(r.opex_annual)), h("td.cost-num", {}, rmTotal(r.lcc_pv))))))] : [h("p.cost-note", {}, PENDING)]));
    put("band-c-note", BC ? `${BC.basis}: ${BC.drivers.join("; ")}. Illustrative, not a forecast.` : "");
    // five dimensions
    const crit = { computational_validity: null, technical_feasibility: F?.decision.dimension_detail.technical_feasibility, commercial_manufacturer: F?.decision.criteria.manufacturer,
      commercial_concessionaire: F?.decision.dimension_detail.commercial_concessionaire, physical_deployment_readiness: F?.decision.dimension_detail.physical_deployment_readiness };
    for (const d of DECISION_DIMENSIONS) {
      const o = F?.summary.decision.dimensions.find((x) => x.key === d.key)?.outcome ?? null;
      put(`dim-${d.key}`, pend ? PENDING : OUTCOME[o] ?? o ?? DASH, { "data-outcome": pend ? "pending" : o });
      put(`dim-m-${d.key}`, pend ? "" : F.summary.decision.meanings[d.key] ?? "");
      const list = crit[d.key];
      S[`dim-c-${d.key}`].replaceChildren(...(pend ? [h("li", {}, PENDING)] : list ? list.map((c) => h("li", { "data-st": c.status }, h("span.cost-crit__s", {}, CRIT[c.status] ?? c.status), " ", c.note ?? c.id))
        : [h("li", {}, "Code reproduces the documented formulas and reference fixtures (computational verification record).")]));
    }
    put("dec-prec", pend ? "" : `Precedence: ${F.summary.decision.precedence}.`);
    put("dec-unset", pend ? "" : F.summary.decision.unset_thresholds.length ? `Unset policy thresholds (reported as need more data): ${F.summary.decision.unset_thresholds.map((k) => THRESHOLD_LABELS[k]?.[0] ?? k).join("; ")}.` : "All policy thresholds are set for this session.");
  }

  function renderPath(P, F) {
    put("path-unit", P ? `${rm(P.manufacturing.cost_per_unit, 0)} per unit` : DASH);
    put("path-batch", P ? `Batch of ${num(P.manufacturing.reference_batch, 0)}` : DASH);
    put("path-corridor", P ? `${num(P.deployment.nodes, 0)} nodes · ${rmTotal(P.deployment.capex_total)}` : DASH);
    put("path-lifecycle", P ? `${rmTotal(P.lifecycle.lcc_pv)} PV` : DASH);
    const rec = store.get().finance.decision;
    put("path-decision", !P ? DASH : !F ? PENDING : rec ? "Decision recorded" : "Five outcomes · not recorded");
  }

  function renderRecord() {
    const rec = store.get().finance.decision;
    if (!rec) { S["rec-out"].replaceChildren(h("p.cost-note", {}, "No decision recorded in this session.")); return; }
    const label = DECISION_CHOICES.find(([v]) => v === rec.choice)?.[1] ?? rec.choice;
    const stale = rec.key !== state.key;
    S["rec-out"].replaceChildren(
      h("p.cost-rec__d", {}, h("strong", {}, label)),
      h("p.cost-note", {}, `Recorded by ${rec.by || "an unnamed reviewer"}, ${new Date(rec.at).toLocaleString("en-MY")}. User decision, session only; not a computational result.`),
      rec.note ? h("p", {}, rec.note) : null,
      h("p.cost-note", {}, `Engine outcomes at the time: ${rec.outcomes.map((o) => `${o.label}: ${OUTCOME[o.outcome] ?? o.outcome}`).join("; ")}.`),
      stale ? h("p.cost-warn", { "data-sev": "info" }, "The inputs have changed since this decision was recorded.") : null,
      h("button.btn.btn--sm.btn--ghost", { type: "button", "data-act": "clear-record" }, "Clear record"));
  }

  function render(s) {
    const t0 = performance.now();
    state = s;
    const P = s.status === "ready" ? s.full : s.status === "pending" ? s.quick : null;
    const F = s.status === "ready" ? s.full : null;
    root.dataset.calc = s.status;
    PENDING = s.status === "error" ? DASH : "Updating…";
    status.textContent = s.status === "ready" ? "Results current" : s.status === "pending" ? "Cost figures current · decision updating…" : s.status === "error" ? "Input error: no results shown" : "Loading financial model…";
    status.dataset.st = s.status;
    invalid.hidden = s.status !== "error";
    if (s.status === "error") invalid.replaceChildren(h("strong", {}, "This input cannot be evaluated. "), h("span", {}, s.error?.message ?? "Invalid input"), h("span", {}, " Correct the input or reset; no figures are shown until then."));
    // engine-rejected values (e.g. a negative count) are marked on the field edited last (shared with Commercial, M6 CP2)
    markInvalid(root.querySelectorAll("input[data-field]:not([type=radio]), input[data-threshold]"), s.status, lastEdited);
    if (P) renderCost(P); else clearAll();
    renderDecision(F);
    renderPath(P, F);
    renderRecord();
    recForm.querySelector("[type=submit]").disabled = !F;
    lastDomMs = performance.now() - t0; renders++;
    domMs.push(lastDomMs); if (domMs.length > 60) domMs.shift();
  }

  function clearAll() {
    for (const [k, e] of Object.entries(S)) if (!k.startsWith("dim") && !k.startsWith("rec") && !k.startsWith("path") && e.children.length === 0) e.textContent = DASH;
    for (const k of ["tc-margins", "t-assume", "t-years", "l-comp", "l-repl", "band-m", "band-c", "d-warn"]) S[k].replaceChildren();
    batchChart.innerHTML = ""; lcChart.innerHTML = ""; sensChart.innerHTML = "";
    for (const w of root.querySelectorAll("[data-sign]")) delete w.dataset.sign;
  }

  // ------------------------------------------------------------------ inputs <-> store
  const fo = () => store.get().finance;
  const pctIn = (v) => (fin(v) ? String(Math.round(v * 100 * 1e6) / 1e6) : "");
  function syncInputs(P) {
    for (const f of FIELDS) {
      const inp = root.querySelector(`[data-field="${f.id}"]`);
      if (!inp || inp === document.activeElement || inp.dataset.bad !== undefined) continue;
      const v = f.get(P);
      inp.value = f.pct ? pctIn(v) : fin(v) ? String(v) : "";
    }
    if (scenarioSel !== document.activeElement) scenarioSel.value = P.scenario.id;
    if (batchSel.options.length !== P.manufacturing.batches.length) batchSel.replaceChildren(...P.manufacturing.batches.map((b) => h("option", { value: String(b.units) }, `${num(b.units, 0)} (${b.phase})`)));
    if (batchSel !== document.activeElement) batchSel.value = String(P.manufacturing.reference_batch);
    for (const r of caseSeg.querySelectorAll("input")) r.checked = r.value === P.deployment.case_id;
    for (const w of depInputs.querySelectorAll("[data-case]")) w.hidden = w.dataset.case !== P.deployment.case_id;
    for (const k of POLICY_KEYS) { const inp = root.querySelector(`[data-threshold="${k}"]`); if (inp !== document.activeElement && inp.dataset.bad === undefined) inp.value = fin(P.policy_thresholds[k]) ? String(P.policy_thresholds[k]) : ""; }
  }
  function setOverride(pathArr, value) {
    const o = structuredClone(fo().overrides);
    let t = o; for (let i = 0; i < pathArr.length - 1; i++) t = (t[pathArr[i]] ??= {});
    t[pathArr[pathArr.length - 1]] = value;
    store.set("finance", { overrides: o });
  }
  const parse = (raw) => (raw.trim() === "" ? NaN : Number(raw.trim().replace(/,/g, "")));
  const onInput = (e) => {
    const t = e.target;
    if (t.dataset.field || t.dataset.threshold) lastEdited = t;
    if (t.dataset.threshold) {
      const raw = t.value.trim(), v = raw === "" ? null : parse(raw);
      raw === "" || fin(v) ? delete t.dataset.bad : (t.dataset.bad = "");
      t.setAttribute("aria-invalid", String(t.dataset.bad !== undefined));
      setOverride(["decision_policy", "thresholds", t.dataset.threshold], v);   // NaN reaches the adapter, which reports it
      return;
    }
    const f = FIELDS.find((x) => x.id === t.dataset.field); if (!f) return;
    let v = parse(t.value);
    if (f.pct && fin(v)) v = v / 100;
    fin(v) ? delete t.dataset.bad : (t.dataset.bad = "");
    t.setAttribute("aria-invalid", String(!fin(v)));
    setOverride(f.path, v);              // invalid values go to the engine, which rejects them (no stale result)
  };
  const onChange = (e) => {
    const t = e.target, f = t.dataset.field;
    if (f === "scenario") setOverride(["manufacturing", "scenario_id"], t.value);
    else if (f === "batch") setOverride(BATCH_PATH, Number(t.value));
    else if (f === "case" && t.checked) setOverride(["deployment", "case_id"], t.value);
  };
  const onClick = (e) => {
    const tab = e.target.closest("[role=tab]");
    if (tab) return setPerspective(tab.dataset.tab);
    const sb = e.target.closest("[data-state-id]");
    if (sb) return showState(sb.dataset.stateId);
    const a = e.target.closest("[data-act]")?.dataset.act;
    if (a === "reset") { for (const i of root.querySelectorAll("[data-bad]")) { delete i.dataset.bad; i.removeAttribute("aria-invalid"); } store.set("finance", { overrides: {} }); }
    else if (a === "reset-policy") { const o = structuredClone(fo().overrides); delete o.decision_policy; for (const i of policyBlock.querySelectorAll("[data-bad]")) delete i.dataset.bad; store.set("finance", { overrides: o }); }
    else if (a === "clear-record") store.set("finance", { decision: null });
  };
  const onSubmit = (e) => {
    e.preventDefault();
    if (state.status !== "ready") return;
    const fd = new FormData(recForm);
    if (!fd.get("choice") && !recForm.querySelector("[name=cost-choice]:checked")) return;
    const choice = recForm.querySelector("[name=cost-choice]:checked")?.value;
    store.set("finance", { decision: { choice, by: String(fd.get("by") ?? "").trim(), note: String(fd.get("note") ?? "").trim(), at: new Date().toISOString(), key: state.key,
      outcomes: state.full.summary.decision.dimensions.map((d) => ({ key: d.key, label: d.label, outcome: d.outcome })) } });
  };
  const onKey = (e) => {
    const t = e.target.closest("[role=tab]"); if (!t || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
    const ids = PERSPECTIVES.map((p) => p[0]), i = ids.indexOf(t.dataset.tab);
    const n = e.key === "Home" ? 0 : e.key === "End" ? ids.length - 1 : (i + (e.key === "ArrowRight" ? 1 : -1) + ids.length) % ids.length;
    e.preventDefault(); setPerspective(ids[n], true);
  };
  root.addEventListener("input", onInput); root.addEventListener("change", onChange); root.addEventListener("click", onClick);
  root.addEventListener("keydown", onKey); recForm.addEventListener("submit", onSubmit);

  function applyMode() {
    const present = store.get().ui.mode === "present";
    for (const i of policyBlock.querySelectorAll("input")) i.disabled = present;
    put("pol-mode", present ? "Policy editing is available in Explore mode." : "");
  }

  // ------------------------------------------------------------------ perspectives and named states (M7)
  function setPerspective(id, focusTab = false) {
    if (!panels[id]) return false;
    perspective = id;
    for (const b of tabs.querySelectorAll("[role=tab]")) { const on = b.dataset.tab === id; b.setAttribute("aria-selected", String(on)); b.tabIndex = on ? 0 : -1; if (on && focusTab) b.focus(); }
    for (const [pid, p] of Object.entries(panels)) p.hidden = pid !== id;
    if (fo().view !== id) store.set("finance", { view: id });
    return true;
  }
  function stateOf(id) {
    const def = VIZ_STATES.find((v) => v.id === id); if (!def) return null;
    const s = state, P = s.status === "ready" ? s.full : s.status === "pending" ? s.quick : null, F = s.status === "ready" ? s.full : null;
    // M7 CP3: the value map is shared with the story's private projection (integration/story-values.js)
    let val = vizValues(id, P, F);
    if (id === "decision" && val) val = { ...val, recorded: fo().decision ? fo().decision.choice : null };
    return { ...def, status: s.status, key: s.key, values: val };
  }
  function showState(id) {
    const def = VIZ_STATES.find((v) => v.id === id); if (!def) return null;
    setPerspective(def.view);
    for (const b of root.querySelectorAll("[data-block]")) b.toggleAttribute("data-focus", b.dataset.block === def.focus);
    for (const b of path.querySelectorAll("[data-state-id]")) b.setAttribute("aria-current", String(b.dataset.stateId === id));
    root.dataset.vizState = id;
    return stateOf(id);
  }

  const unsubSched = sched.subscribe(render);
  const unsubStore = store.subscribe((s, slice, prev) => {
    if (slice === "finance" && s.finance.decision !== prev.decision) { renderRecord(); renderPath(state.status === "error" ? null : state.full ?? state.quick, state.status === "ready" ? state.full : null); }
    if (slice === "ui" && s.ui.mode !== prev.mode) applyMode();
    if (slice === "finance" && s.finance.view !== prev.view && s.finance.view !== perspective && panels[s.finance.view]) setPerspective(s.finance.view);   // another section (Commercial, M6 CP2) asked for a perspective
  });
  setPerspective(perspective);
  applyMode();
  render(sched.state);

  return {
    activate() {}, deactivate() {},
    dispose() { delete el.dataset.module; unsubSched(); unsubStore(); root.removeEventListener("input", onInput); root.removeEventListener("change", onChange); root.removeEventListener("click", onClick); root.removeEventListener("keydown", onKey); recForm.removeEventListener("submit", onSubmit); },
    // Controller API (M7 orchestration and tests). Values always come from the current computed projection.
    setPerspective, showState,
    state: stateOf,
    states: () => VIZ_STATES.map((v) => stateOf(v.id)),
    setScenario: (id) => setOverride(["manufacturing", "scenario_id"], id),
    setBatch: (n) => setOverride(BATCH_PATH, n),
    setDeployment: (patch) => { const o = structuredClone(fo().overrides); o.deployment = { ...(o.deployment ?? {}), ...structuredClone(patch) }; store.set("finance", { overrides: o }); },
    whenSettled: () => sched.whenSettled(),
    inspect: () => ({ status: state.status, key: state.key, perspective, renders, lastDomMs, domMs: [...domMs], sched: sched.stats() })
  };
}

// Costing styles load with the module, keeping the initial shell within its byte budget (S7).
function loadStyles() {
  const href = new URL("../../styles/costing.css", import.meta.url).href;
  if ([...document.styleSheets].some((s) => s.href === href)) return Promise.resolve();
  // M8 WP2: Commercial or Lifecycle may already have requested this file. A second copy would land after commercial.css and
  // override it, so wait for the pending one instead (at most 3 s, in case it failed to load).
  const pending = document.querySelector(`link[href="${href}"]`);
  if (pending) return new Promise((resolve) => { for (const ev of ["load", "error"]) pending.addEventListener(ev, resolve, { once: true }); setTimeout(resolve, 3000); });
  return new Promise((resolve) => {
    const l = document.createElement("link");
    l.rel = "stylesheet"; l.href = href; l.onload = l.onerror = () => resolve();
    document.head.append(l);
  });
}
