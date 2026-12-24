// Commercial Portal section (M6 CP2).
//
// Presents HYPRN-67 as a proposed integrated roadside solution for highway concessionaires, not as hardware e-commerce:
// who pays, who uses it, who benefits, how value and revenue flow, and the journey from feasibility to long-term support.
// Rules (contracts §24; Director decisions D7, D9, D10, D12, D13, D14):
//  - One calculation path: every figure comes from the shared finance scheduler (integration/financial.js) that also
//    feeds the Costing section. The configurator writes the same store.finance.overrides paths (integration/
//    finance-inputs.js), so a change in either section updates both. No formula is evaluated here.
//  - Aggregate figures only. The Indicative Deployment Estimate is built from the same public projection.
//  - The conditional commercial target is shown beside the current estimate as a separate scenario, never as achieved.
//  - The distribution arrangement, customers, revenue streams other than the asset sale, services and warranty are
//    proposed or qualitative; no rate, fee, commitment or term is invented.
//  - Controller API (M7): setView, showState, state, states, setDeployment, setCase, whenSettled, estimate, inspect.

import { financeFor } from "../integration/financial.js";
import { FIELDS, CASE_PATH, CASE_LABEL, isNum, fieldValue, fieldText, setOverride, markInvalid } from "../integration/finance-inputs.js";
import { h } from "../ui/nav.js";
import { rm, rmTotal, num, ratioPct, years as fmtYears, DASH } from "../core/format.js";
import * as C from "../content/commercial.js";
import { corridorSvg, pathwaySvg } from "../ui/commercial-svg.js";
import { estimateHtml, estimateRef, estimateFilename } from "../ui/estimate-doc.js";

const OUTCOME = { "GO": "Go", "NO-GO": "No-go", "NEED-MORE-DATA": "Need more data" };
const DEP_FIELDS = FIELDS.filter((f) => f.view === "concessionaire");
const VIEW_IDS = C.VIEWS.map(([id]) => id);
const st = (o, f) => (o && o.value !== null && o.value !== undefined ? f(o.value) : o?.status ?? DASH);
const chip = (kind, text) => h("span.evidence__kind", { "data-kind": kind }, text);
const src = (s, ref) => h("span.com-src", {}, `${s === "Proposed" ? C.SRC.Proposed : s}${ref ? ` · ${ref}` : ""}`);

export async function create(el, ctx) {
  const { store } = ctx;
  await loadStyles();
  const sched = financeFor(store);
  const root = el.querySelector("[data-commercial]");
  el.dataset.module = "commercial";
  root.replaceChildren();
  root.dataset.state = "ready";
  const S = {};
  const slot = (k, tag = "span") => (S[k] = h(tag, { "data-slot": k }, DASH));
  const blocks = {};
  const block = (id, title, ...kids) => (blocks[id] = h("section.com-block", { "data-block": id, "aria-labelledby": `com-h-${id}` }, h("h3.com-block__h", { id: `com-h-${id}` }, title), ...kids));
  const kpi = (k, label, sub = "") => h("div.cost-kpi", { "data-kpi": k }, h("p.cost-kpi__l", {}, label), slot(k, "p.cost-kpi__v"), sub ? h("p.cost-kpi__s", {}, sub) : null);
  // Links: another section (the router scrolls; Costing opens on the requested perspective) or a view of this section.
  const go = ([target, text], view = "concessionaire") => VIEW_IDS.includes(target)
    ? h("button.com-link", { type: "button", "data-go": target }, text, " →")
    : h("a.com-link", { href: `#${target}`, "data-go-view": target === "costing" ? view : null }, text, " →");
  let view = VIEW_IDS[0], state = sched.state, lastDomMs = 0, renders = 0, current = null, lastEdited = null;
  const domMs = [];

  // ------------------------------------------------------------------ bar and storyline
  const tabs = h("div.cost-tabs.com-tabs", { role: "tablist", "aria-label": "Commercial Portal view" },
    ...C.VIEWS.map(([id, label]) => h("button.cost-tab", { type: "button", role: "tab", id: `com-tab-${id}`, "aria-controls": `com-p-${id}`, "data-tab": id }, label)));
  const status = h("p.cost-status", { role: "status", "aria-live": "polite" });
  const bar = h("div.cost-bar.com-bar", {}, tabs, status);
  const rail = h("ol.com-rail", { "aria-label": "From customer need to long-term relationship" },
    ...C.COM_STATES.map((s) => h("li", {}, h("button.com-rail__b", { type: "button", "data-state-id": s.id }, s.title))));
  const invalid = h("div.cost-invalid", { role: "alert", hidden: true });

  // ------------------------------------------------------------------ ecosystem view
  const needBlock = block("need", "Customer and infrastructure need",
    h("p.com-lead", {}, C.NEED.lead),
    h("dl.com-trio", {}, ...C.NEED.points.map((p) => h("div", {}, h("dt", {}, p.k), h("dd", {}, p.v)))),
    h("p.com-note", {}, C.NEED.context.text, " ", src(C.NEED.context.src, C.NEED.context.ref)),
    h("p.com-pos", {}, C.NEED.position.text, " ", src(C.NEED.position.src, C.NEED.position.ref)));
  const actorEl = (a) => h("li.com-actor", { "data-actor": a.id },
    h("p.com-actor__r", {}, a.role), h("p.com-actor__n", {}, a.name), h("p.com-actor__d", {}, a.does),
    h("p.com-actor__s", { "data-status": a.status.startsWith("Proposed") ? "proposed" : null }, a.status));
  const chain = h("ol.com-chain", { "aria-label": "Proposed commercial ecosystem, from provider to beneficiaries" });
  C.ACTORS.forEach((a, i) => { chain.append(actorEl(a)); const f = C.FLOWS[i]; if (f) chain.append(h("li.com-flow", { "aria-hidden": "true" }, h("span", {}, f.text))); });
  const flowBlock = block("flow", "Proposed commercial ecosystem",
    h("p.cost-flag.com-proposed", {}, h("strong", {}, "Proposed business arrangement. "), C.PROPOSED_NOTE),
    chain,
    h("div.com-money", { "aria-label": "Per-unit revenue split from the shared cost model" },
      h("div.cost-kpis", {}, kpi("e-price", "Target selling price per unit", "Approved pilot target"),
        kpi("e-margin", "Distributor margin", "Retained by the distributor (proposed term)"),
        kpi("e-net", "Net revenue to TK-HEH per unit", "Manufacturer revenue")),
      h("p.com-note", {}, C.MONEY_NOTE, " ", chip("calculated", "Calculated")),
      h("p.com-note", {}, C.EQUITY_NOTE)));
  const valueBlock = block("value", "Value delivery",
    h("ul.com-values", {}, ...C.VALUES.map((v) => h("li.com-value", { "data-value": v.id },
      h("h4.com-value__t", {}, v.title), h("p", {}, v.what), h("p.com-value__w", {}, v.who),
      h("p.com-value__c", {}, v.caveat), h("p.com-value__f", {}, src(v.src, v.ref), " ", go(v.link))))));

  // ------------------------------------------------------------------ deployment view (configurator + estimate)
  const caseSeg = h("fieldset.seg.cost-case", {}, h("legend.visually-hidden", {}, "Deployment case"),
    ...Object.entries(CASE_LABEL).map(([id, l]) => h("label.seg__opt", {}, h("input", { type: "radio", name: "com-case", value: id, "data-field": "case" }), h("span", {}, l))));
  const field = (f) => h("div.cost-f", { "data-field-wrap": f.id, "data-case": f.kase ?? null },
    h("label", { for: `com-f-${f.id}` }, f.label, h("span.cost-f__u", {}, f.unit)),
    h("input.cost-f__in", { type: "text", inputmode: "decimal", id: `com-f-${f.id}`, "data-field": f.id, autocomplete: "off", spellcheck: "false" }));
  const ctl = h("div.cost-ctl", {}, h("div.cost-f.cost-f--wide", {}, h("span.cost-f__lbl", {}, "Deployment scale"), caseSeg), ...DEP_FIELDS.map(field));
  const corridor = h("figure.cost-fig.com-corridor", {}, slot("corridor-svg", "div"), h("figcaption", {}, slot("corridor-cap")));
  const estBtn = h("button.btn.btn--sm", { type: "button", "data-act": "estimate", disabled: true }, "Download Indicative Deployment Estimate");
  const configBlock = block("configure", "Deployment configuration",
    h("p.cost-sub", {}, "The same engine inputs as the Costing section: a change here updates Costing, and a change there updates this view. ", chip("calculated", "Calculated")),
    ctl, corridor,
    h("div.cost-kpis", {}, kpi("d-nodes", "Nodes"), kpi("d-gws", "Gateways"), kpi("d-capex", "Deployment CAPEX", "Excludes contingency"), kpi("d-pn", "CAPEX per node")),
    h("div.cost-kpis", {}, kpi("l-opex", "Annual OPEX"), kpi("l-pv", "Life-cycle cost (PV)"), kpi("l-pn", "Life-cycle cost per node (PV)"), kpi("l-eac", "Equivalent annual cost per node")),
    slot("d-cont", "p.cost-note"),
    h("div.cost-band", {}, h("h4.cost-band__h", {}, "Illustrative band"), slot("band", "div"), slot("band-note", "p.cost-note")),
    h("div.com-estimate", {},
      h("div", {}, h("p.com-estimate__t", {}, C.ESTIMATE.title), h("p.cost-note", {}, C.ESTIMATE.notice), slot("est-ref", "p.cost-note")),
      estBtn),
    h("p.com-note", {}, go(["costing", "Life-cycle detail and sensitivity in Costing"])));

  // ------------------------------------------------------------------ business model view
  const revTable = h("table.cost-table.com-rev", {}, h("caption", {}, "Revenue streams (SRC-04 p.6; Director D7). Only the asset sale is modelled."),
    h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Stream"), h("th", { scope: "col" }, "Status"), h("th", { scope: "col" }, "Payer"), h("th", { scope: "col" }, "Offer"), h("th", { scope: "col" }, "Pricing basis"))),
    h("tbody", {}, ...C.REVENUE.map((r) => h("tr", { "data-stream": r.id }, h("th", { scope: "row" }, r.title),
      h("td", {}, h("span.com-tag", { "data-tag": r.status }, C.REVENUE_STATUS[r.status])), h("td", {}, r.payer), h("td", {}, r.offer),
      h("td", {}, r.id === "asset" ? slot("r-asset", "span") : r.pricing)))));
  const revBlock = block("revenue", "Commercial model",
    h("div.cost-scroll", {}, revTable),
    h("ul.cost-list", {}, ...C.REVENUE_RULES.map((t) => h("li", {}, t))));
  const col = (id, head) => h("div.cost-target__col", { "data-col": id }, h("p.cost-kpi__l", {}, head),
    h("dl.cost-dl.com-cmp", {}, ...[["cost", "Manufacturing cost per unit"], ["price", "Selling price"], ["con", "Contribution per unit"], ["cm", "Contribution margin"], ["be", "Annual break-even volume"], ["npv", "Manufacturer NPV"]]
      .map(([k, l]) => h("div.cost-dl__r", {}, h("dt", {}, l), slot(`${id}-${k}`, "dd")))), slot(`${id}-foot`, "p.cost-kpi__s"));
  const feasBlock = block("feasibility", "Current estimate and conditional target",
    h("p.cost-sub", {}, "Two separate scenarios. The current estimate is calculated from the selected inputs; the target is a conditional discussion scenario that has not been achieved."),
    h("figure.cost-fig", {}, slot("path-svg", "div.cost-chart"), h("figcaption", {}, slot("path-cap"))),
    h("div.cost-target__cmp.com-cmp2", {}, col("cur", "Current estimate"), h("div.cost-target__col.com-cmp2__t", { "data-col": "tgt" },
      h("p.cost-kpi__l", {}, chip("assumed", "Assumed"), " Conditional target · not achieved"),
      h("dl.cost-dl.com-cmp", {}, ...[["cost", "Target manufacturing cost"], ["price", "Target selling price"], ["con", "Contribution per unit"], ["cm", "Contribution margin"], ["be", "Annual break-even volume"], ["npv", "Manufacturer NPV"]]
        .map(([k, l]) => h("div.cost-dl__r", {}, h("dt", {}, l), slot(`tgt-${k}`, "dd")))), slot("tgt-foot", "p.cost-kpi__s"))),
    slot("gap", "p.cost-flag"),
    h("p.com-note", {}, go(["costing", "Cost optimisation and the full target scenario in Costing"], "manufacturer")));
  const bmcBlock = block("bmc", "Business model relationships",
    h("p.cost-sub", {}, "How each customer value is delivered, supported and paid for. ", src(C.BMC_ROWS_SRC.src, C.BMC_ROWS_SRC.ref)),
    h("div.cost-scroll", {}, h("table.cost-table.com-bmc", {}, h("caption", {}, "Value → channel → relationship → revenue"),
      h("thead", {}, h("tr", {}, ...["Customer value", "Channel", "Relationship", "Revenue stream"].map((t) => h("th", { scope: "col" }, t)))),
      h("tbody", {}, ...C.BMC_ROWS.map((r) => h("tr", {}, h("th", { scope: "row" }, r.value), h("td", {}, r.channel), h("td", {}, r.relationship), h("td", {}, r.revenue)))))),
    h("details.cost-more.com-nine", {}, h("summary", {}, "All nine business model elements, with their source basis"),
      h("ul.com-blocks", {}, ...C.BMC_BLOCKS.map((b) => h("li", { "data-bmc": b.id, "data-basis": b.basis },
        h("p.com-blocks__t", {}, b.title, " ", h("span.com-tag", { "data-tag": b.basis }, C.BASIS_LABEL[b.basis])),
        h("p", {}, b.text), h("p.com-blocks__s", {}, src(b.src, b.ref), b.link ? [" ", go(b.link, "manufacturer")] : null)))),
      h("p.cost-note", {}, "SRC-04 (Workshop 1) develops five blocks and the distributor arrangement. Key partnerships beyond the distributor, key activities, key resources and the cost structure are proposed additions from the report's section 5 guidance; they are not validated BMC content.")));

  // ------------------------------------------------------------------ pilot & support view
  const journey = h("ol.com-journey", {}, ...C.JOURNEY.map((j) => h("li.com-step", { "data-step": j.id },
    h("h4.com-step__t", {}, j.title), h("p.com-step__l", {}, j.lead), h("p", {}, j.what),
    h("p.com-step__o", {}, h("span.cost-kpi__l", {}, "Output "), j.output),
    h("p.com-blocks__s", {}, src(j.src, j.ref), j.link ? [" ", go(j.link)] : null))));
  const journeyBlock = block("journey", "Pilot-to-adoption pathway", journey, h("p.cost-flag", {}, h("strong", {}, "Decision point. "), C.GATE.text, " ", src(C.GATE.src, C.GATE.ref)));
  const pilotBlock = block("pilot", "Pilot programme",
    h("p.com-lead", {}, C.PILOT.lead),
    h("div.com-two", {}, h("div", {}, h("h4.cost-band__h", {}, "Data to collect"), h("ul.cost-list.com-cols", {}, ...C.PILOT.collect.map((t) => h("li", {}, t)))),
      h("div", {}, h("h4.cost-band__h", {}, "Before a pilot"), h("ul.cost-list", {}, ...C.PILOT.prerequisites.map((t) => h("li", {}, t))))),
    h("p.com-note", {}, C.PILOT.notSet, " ", src(C.PILOT.src, C.PILOT.ref)));
  const svcBlock = block("services", "Proposed service packages",
    h("ul.com-svc", {}, ...C.SERVICES.map((s) => h("li", { "data-svc": s.id }, h("p.com-svc__t", {}, s.title), h("p", {}, s.what), h("p.com-svc__r", {}, s.revenue)))),
    h("p.com-note", {}, C.SERVICES_NOTE), h("p.cost-flag", {}, h("strong", {}, "Warranty. "), C.WARRANTY_NOTE));
  const relBlock = block("relationship", "Long-term customer relationship",
    h("ol.com-wkg", {}, ...C.RELATIONSHIP.stages.map(([k, v]) => h("li", {}, h("strong", {}, k), " ", v))),
    h("dl.cost-dl.com-rel", {}, ...C.RELATIONSHIP.types.map(([k, v]) => h("div.cost-dl__r", {}, h("dt", {}, k), h("dd", {}, v)))),
    h("p.com-blocks__s", {}, src(C.RELATIONSHIP.src, C.RELATIONSHIP.ref), " ", go(["tmc", "Operational monitoring in the TMC Command Centre"]), " ", go(["lifecycle", "Lifecycle & Customer Support"])));
  const faqBlock = block("faq", "Questions",
    h("div.com-faq", {}, ...C.FAQ.map(([q, a]) => h("details.cost-more", {}, h("summary", {}, q), h("p", {}, a)))));

  const panels = {
    ecosystem: h("div.com-panel", { role: "tabpanel", id: "com-p-ecosystem", "aria-labelledby": "com-tab-ecosystem", "data-view": "ecosystem" }, needBlock, flowBlock, valueBlock),
    deploy: h("div.com-panel", { role: "tabpanel", id: "com-p-deploy", "aria-labelledby": "com-tab-deploy", "data-view": "deploy", hidden: true }, configBlock),
    model: h("div.com-panel", { role: "tabpanel", id: "com-p-model", "aria-labelledby": "com-tab-model", "data-view": "model", hidden: true }, revBlock, feasBlock, bmcBlock),
    pathway: h("div.com-panel", { role: "tabpanel", id: "com-p-pathway", "aria-labelledby": "com-tab-pathway", "data-view": "pathway", hidden: true }, journeyBlock, pilotBlock, svcBlock, relBlock, faqBlock)
  };
  root.append(bar, rail, invalid, ...Object.values(panels));
  // Authorised presentation locations of public per-unit figures (M6 CP2 closeout). Leakage tests check these by field
  // identity and treat any other appearance of a restricted amount as a leak, even if its value equals a public figure.
  for (const [k, field] of [["e-price", "unit.price"], ["cur-price", "unit.price"], ["cur-cost", "manufacturing.cost"], ["tgt-price", "target.price"], ["tgt-cost", "target.cost"]]) S[k].dataset.public = field;

  // ------------------------------------------------------------------ rendering (from the shared projection only)
  const put = (k, text, attrs) => { const e = S[k]; if (!e) return; e.textContent = text; if (attrs) for (const [a, v] of Object.entries(attrs)) v == null ? e.removeAttribute(a) : e.setAttribute(a, v); };
  const kv = (k, text, sign) => { put(k, text); const w = S[k]?.closest("[data-kpi]"); if (w) isNum(sign) && sign < 0 ? (w.dataset.sign = "neg") : delete w.dataset.sign; };
  let PENDING = "Updating…";

  function renderCost(P) {
    const U = P.unit, D = P.deployment, L = P.lifecycle, M = P.manufacturing, MF = P.manufacturer, T = P.target;
    kv("e-price", rm(U.price)); put("e-margin", ratioPct(U.distributor_margin, 0)); kv("e-net", rm(U.net_revenue));
    S["r-asset"].replaceChildren("Modelled at the provisional ", h("span", { "data-public": "unit.price" }, rm(U.price)), ` per unit; ${ratioPct(U.distributor_margin, 0)} retained by the distributor; ${rm(U.net_revenue)} net to TK-HEH`);
    // configurator
    put("d-nodes", num(D.nodes, 0)); put("d-gws", num(D.gateways, 0)); put("d-capex", rmTotal(D.capex_total)); put("d-pn", rm(D.capex_per_node, 0));
    put("l-opex", rmTotal(L.opex_annual)); put("l-pv", rmTotal(L.lcc_pv)); put("l-pn", rmTotal(L.lcc_per_node)); put("l-eac", rmTotal(L.eac_per_node_year));
    put("d-cont", `With contingency sensitivity on the provisional cost lines: ${D.capex_with_contingency.map((c) => `${ratioPct(c.allowance, 0)} → ${rmTotal(c.total)}`).join("; ")}. Life-cycle cost over ${num(L.years, 0)} years at ${ratioPct(L.discount_rate, 1)} real.`);
    const sides = D.sides ?? 1, perSide = Math.ceil(D.nodes / Math.max(1, sides)), per = Math.ceil(perSide / 60);
    S["corridor-svg"].innerHTML = corridorSvg({ nodes: D.nodes, gateways: Math.min(D.gateways, 60), sides,
      title: `Deployment layout: ${num(D.nodes, 0)} nodes and ${num(D.gateways, 0)} gateways${D.case_id === "corridor_example" ? ` over ${num(D.length_km, 2)} km` : ""}`,
      scaleNote: per > 1 ? `each tick ≈ ${num(per, 0)} nodes` : "" });
    const R = D.rules ?? {};
    put("corridor-cap", D.case_id === "corridor_example"
      ? `${CASE_LABEL[D.case_id]}: ${num(D.length_km, 2)} km at ${num(D.spacing_m, 0)} m spacing, ${num(sides, 0)} side(s), nodes counted as ${R.node_basis ?? DASH}. Gateways: ${R.gateway_basis ?? DASH}${isNum(R.gateways_by_coverage) ? ` (${num(R.gateways_by_coverage, 0)} by coverage of ${num(R.coverage_km, 1)} km, ${num(R.gateways_by_capacity, 0)} by capacity of ${num(R.capacity_nodes, 0)} nodes${R.redundant_gateways ? `, plus ${num(R.redundant_gateways, 0)} redundant` : ""})` : ""}. Schematic, not to scale.`
      : `${CASE_LABEL[D.case_id] ?? D.case_id}: node and gateway counts are set directly. Schematic, not to scale.`);
    // feasibility: current vs conditional target
    put("cur-cost", rm(M.cost_per_unit)); put("cur-price", rm(U.price)); put("cur-con", rm(U.contribution), { "data-sign": U.contribution < 0 ? "neg" : null });
    put("cur-cm", ratioPct(U.contribution_margin)); put("cur-be", st(MF.break_even, (v) => `${num(v, 0)} units/year`)); put("cur-npv", rmTotal(MF.npv), { "data-sign": MF.npv < 0 ? "neg" : null });
    put("cur-foot", `${P.scenario.label}. Calculated from provisional inputs.`);
    feasBlock.querySelector("[data-col=tgt]").hidden = !T;
    if (T) {
      const O = T.outputs;
      put("tgt-cost", rm(T.inputs.target_cost_per_unit)); put("tgt-price", rm(T.inputs.price)); put("tgt-con", rm(O.unit_contribution), { "data-sign": O.unit_contribution < 0 ? "neg" : null });
      put("tgt-cm", ratioPct(O.contribution_margin)); put("tgt-be", st(O.break_even, (v) => `${num(v, 0)} units/year`)); put("tgt-npv", rmTotal(O.npv), { "data-sign": O.npv < 0 ? "neg" : null });
      put("tgt-foot", T.not_achieved);
      put("gap", `Cost reduction still required to reach the target: ${rm(T.current.gap_to_target)} per unit from the current estimate. The target is not reflected in the deployment estimate.`);
    } else put("gap", "No conditional target configuration is loaded.");
    syncInputs(P);
  }

  function renderFull(F, P) {
    const BC = F?.decision.bands?.concessionaire;
    S.band.replaceChildren(BC ? h("table.cost-table", {}, h("thead", {}, h("tr", {}, ...["Case", "CAPEX", "Annual OPEX", "Life-cycle cost (PV)"].map((t) => h("th", { scope: "col" }, t)))),
      h("tbody", {}, ...BC.rows.map((r) => h("tr", {}, h("th", { scope: "row" }, `${r.id} (×${r.factor})`), h("td.cost-num", {}, rmTotal(r.capex_total)), h("td.cost-num", {}, rmTotal(r.opex_annual)), h("td.cost-num", {}, rmTotal(r.lcc_pv))))))
      : h("p.cost-note", {}, PENDING));
    put("band-note", BC ? `${BC.basis}. Illustrative, not a forecast.` : "");
    const BM = F?.decision.bands?.manufacturer, fav = BM?.find((b) => b.id === "optimistic");
    const T = P?.target;
    const marks = P ? [{ id: "target", field: "target.cost", label: "Conditional target cost", v: T?.inputs.target_cost_per_unit }, { id: "price", field: "unit.price", label: "Current selling price", v: P.unit.price },
      { id: "bound", field: "bound", label: fav ? "Favourable bound" : "", v: fav?.cost_per_unit }, { id: "current", field: "manufacturing.cost", label: "Current estimate", v: P.manufacturing.cost_per_unit }].sort((a, b) => (a.v ?? 0) - (b.v ?? 0)) : [];
    S["path-svg"].innerHTML = P ? pathwaySvg({ marks, fmt: (v) => rm(v, 0), title: `Manufacturing cost per unit on one scale: current estimate ${rm(P.manufacturing.cost_per_unit, 0)}${fav ? `, favourable bound ${rm(fav.cost_per_unit, 0)}` : ""}${T ? `, conditional target ${rm(T.inputs.target_cost_per_unit, 0)}` : ""}; current selling price ${rm(P.unit.price, 0)}` }) : "";
    put("path-cap", !P ? "" : `Per unit, one scale. ${fav ? "The favourable bound is the engine's most favourable sourcing and manufacturing scenario: a sensitivity, not a forecast." : "Favourable bound: updating…"} The target is conditional and not achieved.`);
    const o = F?.summary.decision.dimensions.find((d) => d.key === "commercial_manufacturer")?.outcome;
    const foot = S["cur-foot"];
    if (P) foot.textContent = `${P.scenario.label}. Manufacturer commercial outcome: ${F ? OUTCOME[o] ?? o : PENDING}.`;
    estBtn.disabled = !F;
    put("est-ref", F ? `Reference ${estimateRef(state.key)} · aggregate figures for the configuration above` : state.status === "error" ? "Correct the input to prepare an estimate." : "Preparing the estimate…");
  }

  function render(s) {
    const t0 = performance.now();
    state = s;
    const P = s.status === "ready" ? s.full : s.status === "pending" ? s.quick : null;
    const F = s.status === "ready" ? s.full : null;
    current = P;
    root.dataset.calc = s.status;
    PENDING = s.status === "error" ? DASH : "Updating…";
    status.textContent = s.status === "ready" ? "Figures current" : s.status === "pending" ? "Cost figures current · bands updating…" : s.status === "error" ? "Input error: no figures shown" : "Loading financial model…";
    status.dataset.st = s.status;
    invalid.hidden = s.status !== "error";
    if (s.status === "error") invalid.replaceChildren(h("strong", {}, "This input cannot be evaluated. "), h("span", {}, s.error?.message ?? "Invalid input"), h("span", {}, " Correct the input or reset; no figures are shown until then."));
    // The engine also rejects numbers the field accepts (e.g. a negative count): mark the field last edited here.
    markInvalid(ctl.querySelectorAll("[data-field]:not([type=radio])"), s.status, lastEdited);
    if (P) renderCost(P); else clearAll();
    renderFull(F, P);
    lastDomMs = performance.now() - t0; renders++;
    domMs.push(lastDomMs); if (domMs.length > 60) domMs.shift();
  }
  function clearAll() {
    for (const [k, e] of Object.entries(S)) if (e.children.length === 0 && !k.startsWith("est")) { e.textContent = DASH; e.removeAttribute("data-sign"); }
    S["corridor-svg"].replaceChildren(); S["path-svg"].replaceChildren(); S.band.replaceChildren();
    for (const w of root.querySelectorAll("[data-kpi][data-sign]")) delete w.dataset.sign;
  }

  // ------------------------------------------------------------------ inputs <-> shared store
  function syncInputs(P) {
    for (const f of DEP_FIELDS) {
      const inp = root.querySelector(`[data-field="${f.id}"]`);
      if (!inp || inp === document.activeElement || inp.dataset.bad !== undefined) continue;
      inp.value = fieldText(f, P);
    }
    for (const r of caseSeg.querySelectorAll("input")) r.checked = r.value === P.deployment.case_id;
    for (const w of ctl.querySelectorAll("[data-case]")) w.hidden = w.dataset.case !== P.deployment.case_id;
  }
  const onInput = (e) => {
    const t = e.target, f = DEP_FIELDS.find((x) => x.id === t.dataset.field); if (!f) return;
    const v = fieldValue(f, t.value);
    isNum(v) ? delete t.dataset.bad : (t.dataset.bad = "");
    t.setAttribute("aria-invalid", String(!isNum(v)));
    lastEdited = t;
    setOverride(store, f.path, v);          // invalid values reach the engine, which rejects them (no stale result)
  };
  const onChange = (e) => { const t = e.target; if (t.dataset.field === "case" && t.checked) setOverride(store, CASE_PATH, t.value); };
  const onClick = (e) => {
    const tab = e.target.closest("[role=tab]"); if (tab) return setView(tab.dataset.tab);
    const sb = e.target.closest("[data-state-id]"); if (sb) return showState(sb.dataset.stateId);
    const g = e.target.closest("[data-go]"); if (g) { setView(g.dataset.go, true); return; }
    const a = e.target.closest("a[data-go-view]"); if (a && store.get().finance.view !== a.dataset.goView) store.set("finance", { view: a.dataset.goView });   // the router then scrolls
    if (e.target.closest("[data-act=estimate]")) download();
  };
  const onKey = (e) => {
    const t = e.target.closest("[role=tab]"); if (!t || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
    const i = VIEW_IDS.indexOf(t.dataset.tab);
    const n = e.key === "Home" ? 0 : e.key === "End" ? VIEW_IDS.length - 1 : (i + (e.key === "ArrowRight" ? 1 : -1) + VIEW_IDS.length) % VIEW_IDS.length;
    e.preventDefault(); setView(VIEW_IDS[n], true);
  };
  root.addEventListener("input", onInput); root.addEventListener("change", onChange); root.addEventListener("click", onClick); root.addEventListener("keydown", onKey);

  // ------------------------------------------------------------------ estimate (D10)
  function estimate() {
    if (state.status !== "ready" || !state.full) return null;
    const ref = estimateRef(state.key);
    return { ref, filename: estimateFilename(ref), html: estimateHtml(state.full, { key: state.key }) };
  }
  function download() {
    const est = estimate(); if (!est) return null;
    const url = URL.createObjectURL(new Blob([est.html], { type: "text/html" }));
    const a = h("a", { href: url, download: est.filename, hidden: true });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return est.filename;
  }

  // ------------------------------------------------------------------ views and named states (M7)
  function setView(id, focusTab = false) {
    if (!panels[id]) return false;
    view = id;
    for (const b of tabs.querySelectorAll("[role=tab]")) { const on = b.dataset.tab === id; b.setAttribute("aria-selected", String(on)); b.tabIndex = on ? 0 : -1; if (on && focusTab) b.focus(); }
    for (const [pid, p] of Object.entries(panels)) p.hidden = pid !== id;
    root.dataset.view = id;
    return true;
  }
  function stateOf(id) {
    const def = C.COM_STATES.find((s) => s.id === id); if (!def) return null;
    const s = state, P = s.status === "ready" ? s.full : s.status === "pending" ? s.quick : null, F = s.status === "ready" ? s.full : null;
    const unit = P ? { price: P.unit.price, distributor_margin: P.unit.distributor_margin, net_revenue: P.unit.net_revenue } : null;
    const val = {
      need: () => ({ points: C.NEED.points.map((p) => ({ k: p.k, v: p.v })), complementary: true }),
      ecosystem: () => ({ proposed: true, actors: C.ACTORS.map((a) => ({ id: a.id, role: a.role, status: a.status })), unit }),
      value: () => ({ values: C.VALUES.map((v) => ({ id: v.id, title: v.title, link: v.link[0] })) }),
      configure: () => (P ? { case_id: P.deployment.case_id, nodes: P.deployment.nodes, gateways: P.deployment.gateways, capex_total: P.deployment.capex_total, capex_per_node: P.deployment.capex_per_node,
        opex_annual: P.lifecycle.opex_annual, lcc_pv: P.lifecycle.lcc_pv, eac_per_node_year: P.lifecycle.eac_per_node_year, estimate_ready: !!F } : null),
      model: () => ({ streams: C.REVENUE.map((r) => ({ id: r.id, status: r.status })), unit }),
      feasibility: () => (P ? { current: { cost_per_unit: P.manufacturing.cost_per_unit, unit_contribution: P.unit.contribution },
        favourable_bound: F?.decision.bands?.manufacturer?.find((b) => b.id === "optimistic")?.cost_per_unit ?? null,
        target: P.target ? { conditional: true, achieved: false, cost_per_unit: P.target.inputs.target_cost_per_unit, price: P.target.inputs.price, unit_contribution: P.target.outputs.unit_contribution, gap_to_target: P.target.current.gap_to_target } : null } : null),
      pathway: () => ({ steps: C.JOURNEY.map((j) => j.id) }),
      relationship: () => ({ stages: C.RELATIONSHIP.stages.map(([k]) => k) })
    }[id]();
    return { ...def, status: s.status, key: s.key, values: val };
  }
  function showState(id) {
    const def = C.COM_STATES.find((s) => s.id === id); if (!def) return null;
    setView(def.view);
    for (const b of root.querySelectorAll("[data-block]")) b.toggleAttribute("data-focus", b.dataset.block === def.focus);
    for (const b of rail.querySelectorAll("[data-state-id]")) b.setAttribute("aria-current", String(b.dataset.stateId === id));
    root.dataset.vizState = id;
    return stateOf(id);
  }

  const unsub = sched.subscribe(render);
  setView(view);
  render(sched.state);

  return {
    activate() {}, deactivate() {},
    dispose() { delete el.dataset.module; unsub(); root.removeEventListener("input", onInput); root.removeEventListener("change", onChange); root.removeEventListener("click", onClick); root.removeEventListener("keydown", onKey); },
    // Controller API (M7 orchestration and tests). Values come from the current shared projection.
    setView, showState,
    state: stateOf,
    states: () => C.COM_STATES.map((s) => stateOf(s.id)),
    setCase: (id) => setOverride(store, CASE_PATH, id),
    setDeployment: (patch) => { const o = structuredClone(store.get().finance.overrides); o.deployment = { ...(o.deployment ?? {}), ...structuredClone(patch) }; store.set("finance", { overrides: o }); },
    whenSettled: () => sched.whenSettled(),
    estimate, download,
    inspect: () => ({ status: state.status, key: state.key, view, renders, lastDomMs, domMs: [...domMs], sched: sched.stats(), shown: current ? { nodes: current.deployment.nodes, capex_total: current.deployment.capex_total } : null })
  };
}

// Commercial styles (and the shared Costing figure styles it reuses) load with the module (S7 shell budget).
function loadStyles() {
  const one = (name) => {
    const href = new URL(`../../styles/${name}.css`, import.meta.url).href;
    if ([...document.styleSheets].some((s) => s.href === href) || document.querySelector(`link[href="${href}"]`)) return Promise.resolve();
    return new Promise((resolve) => { const l = document.createElement("link"); l.rel = "stylesheet"; l.href = href; l.onload = l.onerror = () => resolve(); document.head.append(l); });
  };
  return Promise.all([one("costing"), one("commercial")]);
}
