// Engineering Lab section (M4 CP2).
//
// An engineering decision-support view over the approved engineering engine, not a certified assessment.
//   - One source of truth: every figure comes from runEngineering() (integration/engineering.js), which calls
//     the frozen engine. No formula is evaluated here; rounding happens only when a value is displayed.
//   - Inputs live in the store (engineering.overrides for scenario inputs, engineering.design for design
//     what-if values, applied only while engineering.whatIf is on). Outputs are never stored.
//   - Invalid input never leaves stale results: the results are replaced by the engine's field errors.
//   - Product Explorer links both ways through shared state: engineering.focus (Explorer -> Lab) and
//     product.selectedComponentId (Lab -> Explorer). No 3D view and no second renderer here (D13).
//   - No financial data is imported or shown (static check S9).

import { runEngineering, INPUTS, LAB_PRESETS, presetFile, frozenSpatial, states, ENGINE } from "../integration/engineering.js";
import { loadCatalogue } from "../integration/product.js";
import { num, DASH } from "../core/format.js";
import { h } from "../ui/nav.js";
import { thermalSvg, balanceSvg, scenarioSvg, opticalSvg, signGlyph } from "../ui/lab-svg.js";

// ------------------------------------------------------------------ presentation tables (no engineering values)
const ENV = ["T_rail", "T_air", "h", "t_sun"];
const GROUPS = [
  { id: "env", title: "Environment", note: "Site conditions. Presets set these four values.", keys: ENV },
  { id: "sys", title: "System and use", note: "Electrical, storage and road-geometry assumptions of the design model.",
    keys: ["eta_PMIC", "E_piezo_day", "E_out", "P_maint_avg", "P_emerg_avg", "V_nom", "C_mAh", "DoD", "driver_dist_m", "lane_offset_m"] },
  { id: "adv", title: "Advanced: material and device constants", advanced: true,
    note: "Values from the design source. Changing them explores sensitivity, not a validated alternative device or material.",
    keys: ["dT_target", "R_TEG", "A_TEG", "alpha", "R_int", "R_contact", "R_TIM2", "k_pad", "k_Al", "k_TIM1", "k_Cu", "k_PTFE"] },
  { id: "design", title: "Design values (locked)", design: true,
    note: "The approved design. Editable only in Design what-if; the frozen 3D model never changes.",
    keys: ["N_f", "t_f", "H_f", "s_f", "L_HS", "t_HS_base", "t_PTFE", "P_outer", "w_lip", "t_pad", "t_base", "t_TIM1", "t_TEG", "t_TIM2",
      "Z_max", "Z_wbeam_wave", "toe_out_deg", "tir_fwhm_deg", "ramp_deg", "pocket_recess"] }
];
const DESIGN_KEYS = new Set(GROUPS.find((g) => g.design).keys);
const LABEL = {
  T_rail: "Guardrail temperature", T_air: "Ambient air temperature", h: "Convection coefficient (airflow)", t_sun: "Effective sun hours",
  eta_PMIC: "Power-management efficiency", E_piezo_day: "Piezoelectric energy (fixed daily figure)", E_out: "Daily consumption, normal white mode",
  P_maint_avg: "Average power, maintenance (amber)", P_emerg_avg: "Average power, emergency (red)", V_nom: "Battery nominal voltage",
  C_mAh: "Battery capacity", DoD: "Usable depth of discharge", driver_dist_m: "Driver viewing distance", lane_offset_m: "Lane offset from guardrail",
  dT_target: "Target ΔT across the TEG", R_TEG: "TEG thermal resistance", A_TEG: "TEG area", alpha: "TEG Seebeck coefficient (module)",
  R_int: "TEG internal resistance", R_contact: "Hot-side contact resistance", R_TIM2: "Cold-side interface resistance", k_pad: "Thermal pad conductivity",
  k_Al: "Aluminium conductivity", k_TIM1: "TIM1 conductivity", k_Cu: "Copper conductivity", k_PTFE: "PTFE conductivity",
  N_f: "Fin count", t_f: "Fin thickness", H_f: "Fin height", s_f: "Fin spacing", L_HS: "Heatsink length", t_HS_base: "Heatsink base thickness",
  t_PTFE: "PTFE gasket thickness", P_outer: "Gasket perimeter", w_lip: "Gasket lip width", t_pad: "Thermal pad thickness", t_base: "Base plate thickness",
  t_TIM1: "TIM1 thickness", t_TEG: "TEG thickness", t_TIM2: "TIM2 thickness", Z_max: "Envelope depth limit", Z_wbeam_wave: "W-beam wave depth",
  toe_out_deg: "Pod toe-out angle", tir_fwhm_deg: "TIR lens beam width (FWHM)", ramp_deg: "Impact ramp angle", pocket_recess: "Optical pocket recess"
};
const PRESET_NAME = { target_breeze: "Default", dead_still: "Dead-Still", slipstream: "Slipstream", monsoon: "Monsoon" };
const TABS = [["thermal", "Thermal"], ["energy", "Energy"], ["storage", "Storage and reserve"], ["optical", "Optical"], ["checks", "Engineering checks"]];
// Content-file Lab topics (component_content.json) -> Lab panel.
const TOPIC_TAB = { thermal: "thermal", harvest: "energy", power: "energy", storage: "storage", modes: "storage", optical: "optical", spatial: "checks" };
// Engine inputs that describe a component (from the engine's own input comments: TEG module, heatsink
// geometry, PTFE thermal break, LiFePO4 battery, optical pod). Used only to mark related inputs.
const COMPONENT_INPUTS = {
  "H67-A-TEG-01": ["t_TEG", "R_TEG", "A_TEG", "alpha", "R_int", "dT_target"],
  "H67-A-HS-01": ["N_f", "t_f", "H_f", "s_f", "L_HS", "t_HS_base", "k_Cu", "h"],
  "H67-A-TIM1-01": ["t_TIM1", "k_TIM1", "R_contact"], "H67-A-TIM2-01": ["t_TIM2", "R_TIM2"],
  "H67-I-PAD-01": ["t_pad", "k_pad"], "H67-S-BASE-01": ["t_base", "k_Al"], "H67-S-BASE-02": ["t_base", "k_Al"],
  "H67-I-GASK-01": ["t_PTFE", "k_PTFE", "P_outer", "w_lip"],
  "H67-A-PZT-01": ["E_piezo_day"], "H67-A-PZMASS-01": ["E_piezo_day"], "H67-A-PZCLP-01": ["E_piezo_day"], "H67-A-PZANC-01": ["E_piezo_day"],
  "H67-C-PMIC-01": ["eta_PMIC"], "H67-C-PMIC-02": ["eta_PMIC"],
  "H67-B-CELL-01": ["V_nom", "C_mAh", "DoD", "E_out", "P_maint_avg", "P_emerg_avg"],
  "H67-O-LED-01": ["E_out", "P_maint_avg", "P_emerg_avg"], "H67-O-LED-02": ["E_out", "P_maint_avg", "P_emerg_avg"], "H67-O-LED-03": ["E_out", "P_maint_avg", "P_emerg_avg"],
  "H67-O-TIR-01": ["tir_fwhm_deg"], "H67-O-TIR-02": ["tir_fwhm_deg"], "H67-O-TIR-03": ["tir_fwhm_deg"],
  "H67-O-POD-01": ["toe_out_deg", "ramp_deg", "pocket_recess"], "H67-S-SHELL-01": ["Z_max"]
};
const LED_MODE = { off: "standby_day", normal_white: "normal_night", maintenance_amber: "maintenance", emergency_red: "emergency" };
// Rules as written in the engine's checks block (display text only; the pass/fail comes from the engine).
const CHECKS = [
  ["widthPass", "Heatsink width fits the bay", "Fin array width ≤ 55 mm", "W_HS", "mm"],
  ["depthPass", "Front clearance", "Clearance to the envelope depth ≥ 2 mm", "Z_clearance", "mm"],
  ["thermalPass", "Thermal target", "ΔT across the TEG ≥ the target ΔT", "dT_TEG", "°C"],
  ["gasketPass", "PTFE thermal break", "Gasket resistance ≥ 5 K/W", "R_PTFE", "K/W"],
  ["energyPass", "Daily energy balance", "Net daily balance > 0", "E_net", "mWh/day"],
  ["opticalPass", "Optical capture", "Relative intensity at the eye ≥ 80 %", "eye_candela_pct", "%"],
  ["impactShadowPass", "Impact shadow", "Shadow behind the W-beam ≥ 35 mm and ramp ≤ 20°", "Z_shadow", "mm"]
];
const PHYSICAL = [
  ["Heat transfer on a real guardrail", "The thermal model is a resistance network with an assumed convection coefficient. It is not CFD and nothing has been measured."],
  ["TEG output and thickness", "Device output, thickness variant and contact resistances need the supplier datasheet and bench measurement."],
  ["Battery reserve", "Ageing, temperature, self-discharge and battery-management draw are not modelled; reserve days are theoretical."],
  ["Optical performance", "Relative intensity is a geometric model output. Photometric output, glare and road visibility are not measured."],
  ["Sealing", "IP67 is a design target, not tested or certified."],
  ["Impact and structure", "Impact detection threshold, crash behaviour of the pod ramp and mounting strength are not analysed or tested."]
];
const UNIT = (u) => (u === "deg" ? "°" : u === "ratio" || u === "count" ? "" : u ?? "");

// ------------------------------------------------------------------ display precision (D12)
// Source-printed decimals for the default case come from engineering_presets.json; other outputs use the table
// below. Values smaller than 1 keep three significant figures. Inputs show the precision they were entered with.
const DP_UI = { R_hot: 3, A_HS_cm2: 1, eta_f_pct: 1, R_HS: 2, R_HS_max: 2, dT_total: 1, V_oc: 3, sightline_deg: 2, reserve_scenario_days: 1, R: 2 };
const fin = (v) => typeof v === "number" && Number.isFinite(v);
const decimalsOf = (v) => { const s = String(v); const i = s.indexOf("."); return i < 0 || /e/i.test(s) ? 0 : Math.min(6, s.length - i - 1); };

export async function create(el, ctx) {
  const { store, router } = ctx;
  await loadStyles();
  const [file, cat] = await Promise.all([presetFile(), loadCatalogue().catch(() => null)]);
  const PRESETS = file.presets;
  const DP = {};
  for (const r of file.source_stated_values) if (r.case === "target_breeze") DP[r.key.replace(/^derived\./, "")] = r.decimals;
  const dpFor = (key, v) => {
    if (key in INPUTS) return decimalsOf(v);
    const base = DP[key] ?? DP_UI[key] ?? 2;
    return !fin(v) || v === 0 || Math.abs(v) >= 1 ? base : Math.max(base, Math.ceil(-Math.log10(Math.abs(v))) + 2);
  };
  const unitStr = (u) => (!u ? "" : u === "°" ? "°" : ` ${u}`);
  const fmt = (key, v, unit = "") => (fin(v) ? `${num(v, dpFor(key, v))}${unitStr(unit)}` : DASH);

  // ------------------------------------------------------------------ DOM
  const root = el.querySelector("[data-lab]");
  root.replaceChildren();
  root.dataset.state = "ready";

  const presetSeg = h("fieldset.seg.lab-presets", {}, h("legend.visually-hidden", {}, "Environment scenario"),
    ...LAB_PRESETS.map((k) => h("label.seg__opt", { title: PRESETS[k].label }, h("input", { type: "radio", name: "lab-preset", value: k }), h("span", {}, PRESET_NAME[k]))),
    h("label.seg__opt.lab-presets__custom", { title: "Inputs that match no preset" }, h("input", { type: "radio", name: "lab-preset", value: "custom", disabled: true }), h("span", {}, "Custom")));
  const scenarioNote = h("p.lab-bar__note", { "aria-live": "polite" });
  const whatIfBtn = h("button.btn.btn--sm.lab-whatif-btn", { type: "button", "aria-pressed": "false", "data-act": "whatif" }, "Design what-if");
  const resetBtn = h("button.btn.btn--sm.btn--ghost", { type: "button", "data-act": "reset" }, "Reset to baseline");
  const bar = h("div.lab-bar", {}, h("div.lab-bar__scen", {}, h("span.lab-bar__lbl", {}, "Scenario"), presetSeg), scenarioNote, h("div.lab-bar__acts", {}, whatIfBtn, resetBtn));

  const banner = h("div.lab-whatif", { role: "status", hidden: true },
    h("strong", {}, "Design what-if: hypothetical design values."),
    h("span", {}, " Results use the design values you enter. The approved design and the frozen 3D model are unchanged; nothing here has been built or tested."),
    h("button.btn.btn--sm", { type: "button", "data-act": "approved" }, "Return to approved design"));
  const context = h("div.lab-ctx", { hidden: true });

  // summary
  const kpi = {};
  const tile = (k, label) => (kpi[k] = h("div.lab-kpi", { "data-kpi": k }, h("p.lab-kpi__l", {}, label), h("p.lab-kpi__v", {}, DASH), h("p.lab-kpi__s", {}, "")));
  const summary = h("section.lab-sum", { "aria-label": "Performance summary" },
    tile("E_in", "Harvested per day"), tile("E_out", "Consumption per day"), tile("E_net", "Net energy balance"), tile("margin_pct", "Energy margin"),
    tile("dT_TEG", "ΔT across the TEG"), tile("zero", "Zero-harvest reserve"), tile("scen", "Scenario deficit reserve"));
  const sumNote = h("p.lab-sum__note", {}, "Calculated by the design model for this scenario. A positive balance is a modelled result, not proof that the device works physically.");
  const invalid = h("div.lab-invalid", { role: "alert", hidden: true });

  // inputs
  const fields = new Map();
  const inputsAside = h("aside.lab-in", { "aria-label": "Inputs" });
  for (const g of GROUPS) {
    const body = h("div.lab-in__body", {}, h("p.lab-in__note", {}, g.note), ...g.keys.map((k) => field(k, g)));
    const tools = h("div.lab-in__tools", {},
      g.design ? h("button.btn.btn--sm.btn--ghost", { type: "button", "data-act": "ptfe-short", title: "Source demonstration of a design fault: no PTFE gasket (Al-to-Al short)" }, "Short-circuit demo (no gasket)") : null,
      h("button.btn.btn--sm.btn--ghost", { type: "button", "data-act": "reset-group", "data-group": g.id }, g.design ? "Restore approved values" : "Reset group"));
    const sec = g.advanced || g.design
      ? h("details.lab-in__g", { "data-group": g.id }, h("summary.lab-in__h", {}, g.title), body, tools)
      : h("section.lab-in__g", { "data-group": g.id }, h("h3.lab-in__h", {}, g.title), body, tools);
    if (g.design) sec.dataset.locked = "";
    inputsAside.append(sec);
  }
  function field(k, g) {
    const meta = INPUTS[k], unit = UNIT(meta.unit), id = `lab-in-${k}`;
    const numIn = h("input.lab-f__num", { type: "number", id, step: k === "N_f" ? "1" : "any", inputmode: "decimal", "data-key": k, "aria-describedby": `${id}-msg` });
    const range = meta.range ? h("input.lab-f__range", { type: "range", min: meta.range[0], max: meta.range[1], step: k === "N_f" ? "1" : String((meta.range[1] - meta.range[0]) / 200),
      "data-key": k, "aria-label": `${LABEL[k]} slider`, tabindex: "-1" }) : null;
    const msg = h("p.lab-f__msg", { id: `${id}-msg` });
    const f = h("div.lab-f", { "data-key": k },
      h("label.lab-f__label", { for: id }, h("span", {}, LABEL[k] ?? k), unit ? h("span.lab-f__unit", {}, unit) : null),
      h("div.lab-f__ctl", {}, range, numIn),
      h("p.lab-f__hint", {}, meta.range ? `Source range ${num(meta.range[0], decimalsOf(meta.range[0]))}–${num(meta.range[1], decimalsOf(meta.range[1]))}${unit ? " " + unit : ""} · approved ${fmt(k, meta.default)}` : `Approved ${fmt(k, meta.default)}${unit ? " " + unit : ""} · numeric entry (no source range)`),
      msg);
    fields.set(k, { el: f, numIn, range, msg, design: !!g.design });
    return f;
  }

  // analysis tabs
  const tablist = h("div.lab-tabs", { role: "tablist", "aria-label": "Analysis" },
    ...TABS.map(([id, label], i) => h("button.lab-tab", { type: "button", role: "tab", id: `lab-tab-${id}`, "aria-controls": `lab-p-${id}`, "aria-selected": String(i === 0), tabindex: i === 0 ? "0" : "-1", "data-tab": id }, label)));
  const panels = Object.fromEntries(TABS.map(([id], i) => [id, h("div.lab-panel", { role: "tabpanel", id: `lab-p-${id}`, "aria-labelledby": `lab-tab-${id}`, hidden: i !== 0, tabindex: "0" })]));
  const analysis = h("div.lab-an", {}, tablist, ...Object.values(panels));

  const evidence = h("details.lab-ev", {}, h("summary", {}, "Evidence, sources and model limitations"), h("div.lab-ev__body", {}, ...evidenceBody()));
  root.append(bar, banner, context, summary, sumNote, invalid, h("div.lab-grid", {}, inputsAside, analysis), evidence);
  el.querySelector("[data-placeholder]")?.remove();

  // ------------------------------------------------------------------ state helpers
  const eng = () => store.get().engineering;
  const effective = (s = eng()) => ({ ...s.overrides, ...(s.whatIf ? s.design : {}) });
  const valueOf = (k, s = eng()) => (DESIGN_KEYS.has(k) ? (s.whatIf && k in s.design ? s.design[k] : INPUTS[k].default) : (k in s.overrides ? s.overrides[k] : INPUTS[k].default));
  function presetOf(s = eng()) {
    for (const p of LAB_PRESETS) if (ENV.every((k) => valueOf(k, s) === (PRESETS[p].inputs[k] ?? INPUTS[k].default))) return p;
    return "custom";
  }
  function setInput(k, v) {
    const s = eng(), slice = DESIGN_KEYS.has(k) ? "design" : "overrides";
    if (slice === "design" && !s.whatIf) return;
    const next = { ...s[slice] };
    if (Object.is(v, INPUTS[k].default)) delete next[k]; else next[k] = v;
    store.set("engineering", { [slice]: next });
  }
  function applyPreset(p) {
    const next = { ...eng().overrides };
    for (const k of ENV) { const v = PRESETS[p].inputs[k] ?? INPUTS[k].default; if (v === INPUTS[k].default) delete next[k]; else next[k] = v; }
    store.set("engineering", { overrides: next });
  }

  // ------------------------------------------------------------------ compute and render
  let result = null, activeTab = "thermal", dirty = new Set(TABS.map((t) => t[0])), lastMs = 0, runs = 0, spatial = null;
  frozenSpatial().then((sp) => { spatial = sp; dirty.add("checks"); if (activeTab === "checks") renderPanel("checks"); }).catch((e) => ctx.reportError?.("Frozen spatial figures unavailable", e));

  function recompute() {
    const t0 = performance.now();
    const s = eng();
    result = runEngineering(effective(s)); runs++;
    syncControls(s);
    renderSummary();
    for (const [id] of TABS) dirty.add(id);
    // invalid: clear every panel now, hidden ones included, so no earlier figure survives anywhere in the DOM
    if (!result.ok) for (const [id] of TABS) renderPanel(id); else renderPanel(activeTab);
    root.dataset.valid = String(result.ok);
    lastMs = performance.now() - t0;
  }

  function syncControls(s) {
    const p = presetOf(s);
    for (const r of presetSeg.querySelectorAll("input")) r.checked = r.value === p;
    const sysMod = Object.keys(s.overrides).filter((k) => !ENV.includes(k));
    scenarioNote.textContent = (p === "custom" ? "Custom environment" : PRESETS[p].label) +
      (sysMod.length ? ` · ${sysMod.length} system or advanced input${sysMod.length > 1 ? "s" : ""} changed` : "") +
      (s.whatIf ? " · design what-if" : "");
    whatIfBtn.setAttribute("aria-pressed", String(s.whatIf));
    whatIfBtn.textContent = s.whatIf ? "Design what-if: on" : "Design what-if";
    banner.hidden = !s.whatIf;
    root.toggleAttribute("data-whatif", s.whatIf);
    const dSum = inputsAside.querySelector('[data-group="design"] > summary');
    if (dSum) dSum.textContent = s.whatIf ? "Design values (what-if: editable)" : "Design values (locked)";
    const errs = new Map(), warns = new Map();
    for (const e of result.errors ?? []) for (const k of e.key.split("/")) errs.set(k, e.message);
    for (const w of result.warnings ?? []) warns.set(w.key, w.message);
    for (const [k, f] of fields) {
      const v = valueOf(k, s);
      if (document.activeElement !== f.numIn && !(Number(f.numIn.value) === v && f.numIn.value !== "")) f.numIn.value = fin(v) ? String(v) : f.numIn.value;
      if (f.range && fin(v)) f.range.value = String(v);
      const locked = f.design && !s.whatIf;
      f.numIn.disabled = locked; if (f.range) f.range.disabled = locked;
      const modified = f.design ? s.whatIf && k in s.design : k in s.overrides;
      f.el.toggleAttribute("data-modified", modified);
      const err = errs.get(k), warn = warns.get(k);
      f.el.dataset.status = err ? "error" : warn ? "warn" : "";
      f.numIn.setAttribute("aria-invalid", String(!!err));
      f.msg.textContent = err ? readable(err) : warn ? readable(warn) : "";
    }
    inputsAside.querySelector('[data-act="ptfe-short"]').disabled = !s.whatIf;
    for (const b of inputsAside.querySelectorAll('[data-group="design"] [data-act="reset-group"]')) b.disabled = !s.whatIf;
  }
  // Engine messages name variables; show the reader's label instead.
  // ("h" is replaced only at the start, so the unit "h/day" is left alone.)
  const readable = (m) => String(m)
    .replace(/\b[A-Za-z]+_[A-Za-z0-9_]+\b|\bDoD\b|\balpha\b/g, (w) => (LABEL[w] ? `"${LABEL[w]}"` : w))
    .replace(/^h\b/, `"${LABEL.h}"`)
    .replace(/SRC-03 slider range/g, "source range");

  function renderSummary() {
    const ok = result.ok, o = ok ? result.outputs : {}, d = ok ? result.derived : {}, i = result.inputs;
    invalid.hidden = ok;
    if (!ok) {
      invalid.replaceChildren(h("strong", {}, "Invalid scenario: no results are shown."),
        h("ul", {}, ...result.errors.map((e) => h("li", {}, `${LABEL[e.key] ?? e.key}: ${readable(e.message)}`))),
        h("p", {}, "Correct the marked inputs or reset to the baseline. Earlier results are not kept, so nothing on screen is stale."));
    }
    const set = (k, v, s = "", state = "") => { const t = kpi[k]; t.children[1].textContent = v; t.children[2].textContent = s; t.dataset.state = state; };
    if (!ok) { for (const k of Object.keys(kpi)) set(k, DASH, "Invalid inputs", "invalid"); return; }
    const sign = (v) => (v > 0 ? "pos" : v < 0 ? "neg" : "zero");
    set("E_in", fmt("E_in", o.E_in, "mWh/day"), `TEG ${fmt("E_TEG_day", o.E_TEG_day)} · piezo ${fmt("E_piezo_day", i.E_piezo_day)}`);
    set("E_out", fmt("E_out", i.E_out, "mWh/day"), "Normal white mode (design model)");
    set("E_net", `${signGlyph(o.E_net)} ${fmt("E_net", o.E_net, "mWh/day")}`, o.E_net > 0 ? "Surplus (modelled)" : o.E_net < 0 ? "Deficit: the battery drains" : "Break-even", sign(o.E_net));
    set("margin_pct", fmt("margin_pct", o.margin_pct, "%"), "Net balance relative to consumption", sign(o.margin_pct));
    set("dT_TEG", fmt("dT_TEG", o.dT_TEG, "°C"), `Target ${fmt("dT_target", i.dT_target, "°C")} · ${o.checks.thermalPass ? "met" : "not met"}`, o.checks.thermalPass ? "pos" : "neg");
    set("zero", fmt("N_monsoon", o.N_monsoon, "days"), "No harvesting at all, normal load");
    set("scen", d.reserve_scenario_days === null ? "No depletion" : fmt("reserve_scenario_days", d.reserve_scenario_days, "days"),
      d.reserve_scenario_days === null ? "Net-positive scenario under this model" : "Battery drains only by this scenario's deficit", d.reserve_scenario_days === null ? "pos" : "neg");
  }

  function renderPanel(id) {
    if (!dirty.has(id)) return;
    dirty.delete(id);
    const p = panels[id];
    if (!result.ok) { p.replaceChildren(h("p.lab-panel__invalid", {}, "No analysis: the scenario has invalid inputs.")); return; }
    const o = result.outputs, i = result.inputs, d = result.derived;
    const R = (label, value, cls = "") => h("tr", { class: cls || null }, h("th", { scope: "row" }, label), h("td.num", {}, value));
    const table = (caption, ...rows) => h("table.spec.lab-t", {}, h("caption", {}, caption), h("tbody", {}, ...rows));
    const fig = (markup) => { const f = h("figure.lab-fig", {}); f.innerHTML = markup; return f; };
    const note = (t) => h("p.lab-note", {}, t);
    const kids = [];
    if (id === "thermal") {
      kids.push(h("h3.lab-panel__h", {}, "Thermal pathway: rail to air through the TEG"), fig(thermalSvg(i, o, fmt)),
        h("div.lab-cols", {},
          table("Temperatures", R("Guardrail", fmt("T_rail", i.T_rail, "°C")), R("Ambient air", fmt("T_air", i.T_air, "°C")),
            R("Rail to air ΔT", fmt("dT_total", o.dT_total, "°C")), R("ΔT across the TEG", fmt("dT_TEG", o.dT_TEG, "°C"), "lab-t__key"), R("Target ΔT across the TEG", fmt("dT_target", i.dT_target, "°C"))),
          table("Thermal resistances", R("Hot-side stack", fmt("R_hot", o.R_hot, "K/W")), R("TEG", fmt("R_TEG", i.R_TEG, "K/W")), R("Cold-side interface", fmt("R_TIM2", i.R_TIM2, "K/W")),
            R("Heatsink (convection)", fmt("R_HS", o.R_HS, "K/W")), R("Heatsink maximum for the ΔT target", fmt("R_HS_max", o.R_HS_max, "K/W")), R("PTFE gasket (thermal break)", fmt("R_PTFE", o.R_PTFE, "K/W"))),
          table("Heatsink", R("Convection coefficient", fmt("h", i.h, "W/(m²·K)")), R("Fin efficiency", fmt("eta_f_pct", o.eta_f_pct, "%")), R("Wetted area", fmt("A_HS_cm2", o.A_HS_cm2, "cm²")),
            R("Fins", `${fmt("N_f", i.N_f)} × ${fmt("t_f", i.t_f, "mm")}, ${fmt("H_f", i.H_f, "mm")} high`))),
        o.R_HS_max < 0 ? note("The heatsink maximum is negative: at this rail-to-air difference the other resistances alone exceed what the ΔT target allows, so no heatsink could meet the target in this model.") : null,
        checkList(["thermalPass", "gasketPass"]),
        note("Steady-state thermal-resistance model from the design source. It is not CFD and not a measured or experimentally validated heat-transfer result. The gasket's parallel leak is applied by the model only in the no-gasket demonstration."));
    } else if (id === "energy") {
      const rows = comparisonRows();
      kids.push(h("h3.lab-panel__h", {}, "Daily energy: harvested against consumed"), fig(balanceSvg(i, o, fmt)),
        h("div.lab-cols", {},
          table("Thermoelectric harvest", R("Open-circuit voltage", fmt("V_oc", o.V_oc, "V")), R("Matched-load power", fmt("P_TEG", o.P_TEG, "mW")),
            R("Harvesting time", fmt("t_sun", i.t_sun, "h/day")), R("Power-management efficiency", fmt("eta_PMIC", i.eta_PMIC)), R("TEG energy per day", fmt("E_TEG_day", o.E_TEG_day, "mWh/day"))),
          table("Daily balance", R("Piezoelectric energy", fmt("E_piezo_day", i.E_piezo_day, "mWh/day")), R("Total harvested", fmt("E_in", o.E_in, "mWh/day")),
            R("Consumption", fmt("E_out", i.E_out, "mWh/day")), R("Net balance", `${signGlyph(o.E_net)} ${fmt("E_net", o.E_net, "mWh/day")}`, o.E_net < 0 ? "lab-t__neg" : "lab-t__pos"),
            R("Margin", fmt("margin_pct", o.margin_pct, "%")))),
        h("h3.lab-panel__h", {}, "Scenario comparison"),
        note("Each environment preset with your current system and advanced inputs" + (eng().whatIf ? " and design what-if values." : ".")),
        fig(scenarioSvg(rows, fmt)),
        table("Scenario comparison (data table)", h("tr", {}, h("th", { scope: "col" }, "Scenario"), h("th.num", { scope: "col" }, "Harvested"), h("th.num", { scope: "col" }, "Net balance")),
          ...rows.map((r) => h("tr", { class: r.current ? "lab-t__key" : null }, h("th", { scope: "row" }, r.label + (r.current ? " (current)" : "")), h("td.num", {}, fmt("E_in", r.E_in, "mWh/day")), h("td.num", {}, `${signGlyph(r.E_net)} ${fmt("E_net", r.E_net, "mWh/day")}`)))),
        checkList(["energyPass"]),
        note("The TEG harvests only during the effective sun hours, after a fixed power-management efficiency. The piezoelectric figure is a fixed daily value: the model has no traffic-dependent vibration and no solar-irradiance model."));
    } else if (id === "storage") {
      const led = store.get().product.ledState, mode = states.MODES[LED_MODE[led] ?? "standby_day"];
      const cur = (k) => (mode?.autonomy_key === k ? "lab-t__key" : "");
      const scen = d.reserve_scenario_days;
      kids.push(h("h3.lab-panel__h", {}, "Battery and theoretical reserve"),
        h("div.lab-cols", {},
          table("Storage", R("Nominal voltage", fmt("V_nom", i.V_nom, "V")), R("Capacity", fmt("C_mAh", i.C_mAh, "mAh")), R("Usable depth of discharge", fmt("DoD", i.DoD)),
            R("Usable energy (voltage × capacity × depth)", fmt("E_batt_usable", o.E_batt_usable, "mWh"))),
          table("Reserve and autonomy (theoretical)",
            R("Zero-harvest reserve, normal load", fmt("N_monsoon", o.N_monsoon, "days"), cur("N_monsoon")),
            R("Scenario deficit reserve", scen === null ? "No depletion (net-positive)" : fmt("reserve_scenario_days", scen, "days")),
            R("Maintenance (amber), zero harvest", `${fmt("t_maint_hr", o.t_maint_hr, "h")} · ${fmt("t_maint_days", d.t_maint_days, "days")}`, cur("t_maint_hr")),
            R("Emergency (red), zero harvest", `${fmt("t_emerg_hr", o.t_emerg_hr, "h")} · ${fmt("t_emerg_days", d.t_emerg_days, "days")}`, cur("t_emerg_hr")))),
        h("dl.lab-defs", {},
          h("dt", {}, "Zero-harvest reserve"), h("dd", {}, d.reserve_zero_harvest_label),
          h("dt", {}, "Scenario deficit reserve"), h("dd", {}, d.reserve_scenario_label),
          h("dt", {}, "Not the same figure"), h("dd", {}, "The zero-harvest reserve assumes no harvesting at all. The scenario reserve uses this scenario's own deficit, so a scenario that still harvests a little lasts longer. They answer different questions and are not interchangeable.")),
        note(`Product Explorer LED state: ${mode?.label ?? "standby"}. ${mode?.autonomy_key ? "Its autonomy row is marked." : "No LED load in standby; no autonomy row applies."}`),
        scen !== null && scen > 365 ? note("This scenario's deficit is small, so the theoretical reserve is very long. Over such periods self-discharge and ageing, which the model does not include, would dominate.") : null,
        h("p.lab-warn", {}, "Theoretical autonomy, not battery service life. Ageing, temperature, self-discharge and battery-management draw are not modelled, and no state-of-charge time series is simulated."));
    } else if (id === "optical") {
      kids.push(h("h3.lab-panel__h", {}, "Driver sightline and pod beam"), fig(opticalSvg(i, o, fmt)),
        h("div.lab-cols", {},
          table("Geometry", R("Viewing distance", fmt("driver_dist_m", i.driver_dist_m, "m")), R("Lane offset", fmt("lane_offset_m", i.lane_offset_m, "m")),
            R("Sightline angle", fmt("sightline_deg", o.sightline_deg, "°")), R("Pod toe-out", fmt("toe_out_deg", i.toe_out_deg, "°")), R("Optical pocket recess", fmt("pocket_recess", i.pocket_recess, "mm"))),
          table("TIR lens and ramp (relative model outputs)", R("Beam width (FWHM)", fmt("tir_fwhm_deg", i.tir_fwhm_deg, "°")), R("Relative peak intensity at the eye", fmt("eye_candela_pct", o.eye_candela_pct, "%"), "lab-t__key"),
            R("Axial gain over a Lambertian emitter", fmt("tir_axial_gain", o.tir_axial_gain, "×")), R("Impact ramp angle", fmt("ramp_deg", i.ramp_deg, "°")),
            R("Ramp normal-force reduction", fmt("normal_force_reduction_pct", o.normal_force_reduction_pct, "%")))),
        checkList(["opticalPass"]),
        note("Calculated relative intensity from beam geometry, not measured photometric output, glare or demonstrated road visibility. The ramp figure is a geometric ratio, not crash protection."));
    } else if (id === "checks") {
      kids.push(h("h3.lab-panel__h", {}, "Computational checks: this scenario"),
        note("Each check compares an engine result with a rule written in the engine. Satisfying them is a computational result; there is no combined verdict and no certification."),
        checkList(CHECKS.map((c) => c[0]), true),
        h("h3.lab-panel__h", {}, "Frozen 3D model: spatial validation"),
        note("Computed from the frozen component registry, the geometry of the 3D model. Lab inputs and design what-if do not change these."),
        spatialList(),
        note("TEG thickness is pending the supplier datasheet. The project's validation register records that a thicker variant which still meets the 2 mm clearance rule would interfere with the shell at the heatsink fin tips in the frozen geometry, so passing this rule alone does not make it fit."),
        h("h3.lab-panel__h", {}, "Requires physical testing"),
        note("Not established by any calculation in this Lab."),
        h("ul.lab-phys", {}, ...PHYSICAL.map(([t, x]) => h("li", {}, h("strong", {}, t), " ", x))));
    }
    kids.push(relatedComponents(id));
    p.replaceChildren(...kids.filter(Boolean));

    function checkList(keys, full = false) {
      return h("ul.lab-checks", {}, ...CHECKS.filter((c) => keys.includes(c[0])).map(([k, name, rule, vk, unit]) => {
        const pass = o.checks[k], v = vk in o ? o[vk] : i[vk];
        return h("li.lab-check", { "data-pass": String(pass) },
          h("span.lab-check__g", { "aria-hidden": "true" }, pass ? "✓" : "✕"),
          h("span.lab-check__n", {}, name), h("span.lab-check__r", {}, rule),
          h("span.lab-check__v", {}, `${full ? "Value " : ""}${fmt(vk, v, unit)}`),
          h("span.lab-check__s", {}, pass ? "Satisfied (calculated)" : "Not satisfied (calculated)"));
      }));
    }
    function spatialList() {
      if (!spatial) return h("p.lab-note", {}, "Loading the frozen-model figures…");
      const sp = spatial.spatial, min = spatial.config.z_clearance_min_mm;
      const item = (pass, name, rule, value, status) => h("li.lab-check", { "data-pass": String(pass) },
        h("span.lab-check__g", { "aria-hidden": "true" }, pass === "assumed" ? "◇" : pass === "info" ? "·" : pass ? "✓" : "✕"),
        h("span.lab-check__n", {}, name), h("span.lab-check__r", {}, rule), h("span.lab-check__v", {}, value), h("span.lab-check__s", {}, status));
      return h("ul.lab-checks", {},
        item(sp.W_HS_fits_upper_sub_bay, "Fin array fits the upper sub-bay", "Width within the zone", fmt("W_HS", sp.W_HS, "mm"), sp.W_HS_fits_upper_sub_bay ? "Fits (frozen model)" : "Does not fit"),
        ...sp.tegVariants.map((t) => item(t.rule_ge_2mm, `Front clearance with a ${fmt("t_TEG", t.t_TEG, "mm")} TEG`, `Clearance ≥ ${fmt("Z_clearance", min, "mm")}`, fmt("Z_clearance", t.Z_clearance, "mm"),
          t.rule_ge_2mm ? "Satisfied (frozen model)" : "Not satisfied: thickness pending the supplier datasheet")),
        item(sp.flange.fits, "Heatsink flange fits Zone A", "Within the zone bounds", `${fmt("Z_clearance", sp.flange.margin_x_low, "mm")} / ${fmt("Z_clearance", sp.flange.margin_x_high, "mm")} margins`, sp.flange.fits ? "Fits (frozen model)" : "Does not fit"),
        item("assumed", "Storage bay, side by side", "Holder beside the supercapacitor pack", `${fmt("Z_clearance", sp.zoneB.side_by_side_margin, "mm")} margin`,
          sp.zoneB.side_by_side_margin < 0 ? "Does not fit side by side; modelled stacked (assumed pack dimensions)" : "Fits (assumed pack dimensions)"),
        item("info", "Impact shadow behind the W-beam", "Recess of the envelope behind the W-beam crests", fmt("Z_shadow", sp.impact_shadow, "mm"), "Frozen model (rule checked above)"));
    }
  }

  function comparisonRows() {
    const base = { ...effective() };
    const cur = presetOf();
    const rows = LAB_PRESETS.map((p) => {
      const ov = { ...base };
      for (const k of ENV) ov[k] = PRESETS[p].inputs[k] ?? INPUTS[k].default;
      const r = runEngineering(ov);
      return { id: p, label: PRESET_NAME[p], E_net: r.ok ? r.outputs.E_net : NaN, E_in: r.ok ? r.outputs.E_in : NaN, current: cur === p };
    });
    if (cur === "custom") rows.push({ id: "custom", label: "Custom", E_net: result.outputs.E_net, E_in: result.outputs.E_in, current: true });
    return rows;
  }

  function relatedComponents(tab) {
    if (!cat) return null;
    const ids = cat.components.filter((c) => c.lab.some((t) => TOPIC_TAB[t] === tab));
    if (!ids.length) return null;
    return h("div.lab-rel", {}, h("p.lab-rel__h", {}, "Components in this analysis"),
      h("ul.lab-rel__list", {}, ...ids.map((c) => h("li", {}, h("button.lab-chip", { type: "button", "data-goto": c.id, title: "Show in the Product Explorer" }, c.name)))));
  }

  function evidenceBody() {
    return [
      h("p", {}, ENGINE.status),
      h("ul.lab-ev__list", {},
        h("li", {}, "Formulas: transcribed verbatim from the design source, SRC-03 pp. 6–8, and checked against an independent Python reference. Engine source values are reproduced at the source's printed precision."),
        h("li", {}, "Environment presets: SRC-03 p. 5 (Target Breeze, Dead-Still Traffic Jam, Active Expressway Slipstream, Monsoon Overcast Day)."),
        h("li", {}, "Display rounding follows the decimals printed in the source; calculations keep full precision."),
        h("li", {}, "Thermal model limits (register E04-a): gasket leak only in the no-gasket case; TEG output counted only during the sun hours; fixed power-management efficiency; fixed piezoelectric figure; pad resistance uses the TEG area."),
        h("li", {}, "Optical and ramp figures are relative model outputs, not visibility or crash evidence (register E05-a)."),
        h("li", {}, "Reserve figures are theoretical; the zero-harvest reserve and the scenario deficit reserve are different quantities (register E07-a)."),
        h("li", {}, "TEG thickness variants pending the supplier datasheet (register G3, E03); IP67 is a design target (G7); impact threshold pending (E01)."),
        h("li", {}, "Scenario inputs change conditions and assumptions. Design values stay at the approved design unless Design what-if is on, and the frozen 3D model never changes."))
    ];
  }

  // ------------------------------------------------------------------ Explorer focus (Explorer -> Lab)
  function showFocus(focus) {
    for (const f of fields.values()) f.el.removeAttribute("data-related");
    if (!focus?.id) { context.hidden = true; context.replaceChildren(); return; }
    const c = cat?.byId.get(focus.id);
    const keys = COMPONENT_INPUTS[focus.id] ?? [];
    for (const k of keys) {
      const f = fields.get(k); if (!f) continue;
      f.el.setAttribute("data-related", "");
      f.el.closest("details")?.setAttribute("open", "");
    }
    const designOnly = keys.length && keys.every((k) => DESIGN_KEYS.has(k));
    context.replaceChildren(
      h("p.lab-ctx__t", {}, h("span.lab-ctx__from", {}, "From the Product Explorer"), " ", h("strong", {}, c?.name ?? focus.id), " ",
        h("span.lab-ctx__id", {}, focus.id)),
      h("p.lab-ctx__n", {}, keys.length ? `${keys.length} related input${keys.length > 1 ? "s are" : " is"} marked.${designOnly ? " They are design values: enter Design what-if to explore them." : ""}` : "No engine input describes this part directly; its analysis is shown."),
      h("div.lab-ctx__acts", {}, h("button.btn.btn--sm", { type: "button", "data-goto": focus.id }, "Show in Product Explorer"),
        h("button.btn.btn--sm.btn--ghost", { type: "button", "data-act": "clear-focus" }, "Dismiss")));
    context.hidden = false;
    const tab = TOPIC_TAB[focus.topic] ?? "thermal";
    showTab(tab);
    // bring the first related input into the inputs panel's view (the panel scrolls on its own on desktop)
    const first = keys.map((k) => fields.get(k)?.el).find(Boolean);
    if (first && inputsAside.scrollHeight > inputsAside.clientHeight) inputsAside.scrollTo({ top: Math.max(0, first.offsetTop - 12) });
  }

  function showTab(id, focusTab = false) {
    activeTab = id;
    for (const b of tablist.querySelectorAll("[role=tab]")) { const on = b.dataset.tab === id; b.setAttribute("aria-selected", String(on)); b.tabIndex = on ? 0 : -1; if (on && focusTab) b.focus(); }
    for (const [pid, p] of Object.entries(panels)) p.hidden = pid !== id;
    renderPanel(id);
  }

  // ------------------------------------------------------------------ events
  const onInput = (e) => {
    const t = e.target, k = t.dataset?.key; if (!k) return;
    const raw = t.value.trim();
    const v = raw === "" ? NaN : Number(raw);
    if (t.type === "range") fields.get(k).numIn.value = raw;
    setInput(k, v);                 // NaN (empty or not a number) reaches the engine, which reports it
  };
  const onChange = (e) => { if (e.target.name === "lab-preset" && e.target.checked) applyPreset(e.target.value); };
  const onClick = (e) => {
    const go = e.target.closest("[data-goto]");
    if (go) { store.set("product", { selectedComponentId: go.dataset.goto }); router?.navigateTo("explorer"); return; }
    const tab = e.target.closest("[role=tab]");
    if (tab) return showTab(tab.dataset.tab);
    const a = e.target.closest("[data-act]")?.dataset.act;
    if (!a) return;
    if (a === "reset") store.set("engineering", { overrides: {}, design: {}, whatIf: false });
    else if (a === "whatif") store.set("engineering", eng().whatIf ? { whatIf: false, design: {} } : { whatIf: true });
    else if (a === "approved") store.set("engineering", { whatIf: false, design: {} });
    else if (a === "ptfe-short") { store.set("engineering", { design: { ...eng().design, t_PTFE: 0 } }); showTab("thermal"); }
    else if (a === "reset-group") {
      const g = GROUPS.find((x) => x.id === e.target.closest("[data-group]").dataset.group);
      if (g.design) store.set("engineering", { design: {} });
      else { const next = { ...eng().overrides }; for (const k of g.keys) delete next[k]; store.set("engineering", { overrides: next }); }
    } else if (a === "clear-focus") store.set("engineering", { focus: null });
    if (a === "whatif" && eng().whatIf) { const d = inputsAside.querySelector('[data-group="design"]'); d.open = true; d.scrollIntoView({ block: "nearest" }); }
  };
  const onKey = (e) => {
    const t = e.target.closest("[role=tab]"); if (!t || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
    const ids = TABS.map((x) => x[0]), i = ids.indexOf(t.dataset.tab);
    const n = e.key === "Home" ? 0 : e.key === "End" ? ids.length - 1 : (i + (e.key === "ArrowRight" ? 1 : -1) + ids.length) % ids.length;
    e.preventDefault(); showTab(ids[n], true);
  };
  root.addEventListener("input", onInput);
  root.addEventListener("change", onChange);
  root.addEventListener("click", onClick);
  root.addEventListener("keydown", onKey);
  const unsub = store.subscribe((s, slice, prev) => {
    if (slice === "engineering") {
      if (s.engineering.focus !== prev.focus) showFocus(s.engineering.focus);
      if (s.engineering.overrides !== prev.overrides || s.engineering.design !== prev.design || s.engineering.whatIf !== prev.whatIf) recompute();
    } else if (slice === "product" && s.product.ledState !== prev.ledState) { dirty.add("storage"); if (activeTab === "storage") renderPanel("storage"); }
  });

  recompute();
  if (eng().focus) showFocus(eng().focus);

  return {
    activate() {}, deactivate() {},
    dispose() { unsub(); root.removeEventListener("input", onInput); root.removeEventListener("change", onChange); root.removeEventListener("click", onClick); root.removeEventListener("keydown", onKey); },
    // Read-only inspection for tests and diagnostics.
    inspect: () => ({ ok: result.ok, preset: presetOf(), activeTab, lastMs, runs, whatIf: eng().whatIf, result }),
    showTab, recompute, fmt
  };
}

// Lab styles load with the Lab module, keeping the initial shell within its byte budget (S7).
function loadStyles() {
  const href = new URL("../../styles/lab.css", import.meta.url).href;
  if ([...document.styleSheets].some((s) => s.href === href)) return Promise.resolve();
  return new Promise((resolve) => {
    const l = document.createElement("link");
    l.rel = "stylesheet"; l.href = href; l.onload = l.onerror = () => resolve();
    document.head.append(l);
  });
}
