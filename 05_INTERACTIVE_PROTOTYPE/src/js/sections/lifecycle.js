// Lifecycle & Customer Support section (M6 CP3).
//
// An asset maintenance and customer-support simulator for a proposed deployment (academic proof of concept):
// lifecycle timeline -> observation -> evidence -> asset -> proposed action -> human decision -> action -> record -> close.
// Reuse only (contracts §24.10):
//  - figures: the shared finance scheduler and public projection (integration/financial.js); aggregate values only;
//  - schedule: lifecycle/model.js timeline() reads the projection's replacement years and inspection frequency;
//  - observations: the M5 simulator (tmc/sim.js) on a private action list; the TMC section's state is never changed;
//  - advisory: the engineering engine through integration/engineering.js;
//  - 3D: the Product Explorer view (render/explorer-view.js) on the site's shared renderer (claim id "lifecycle"),
//    frozen model and registry IDs; lazy, released when off screen; a text readout replaces it without WebGL.
// Human decisions are never automatic. Controller calls are recorded as "Presenter (guided)", user clicks as "User".
// Controller API (M7): showState, state, states, openCase, act, maintenance, selectEvent, reset, whenSettled, cases, inspect.

import { financeFor } from "../integration/financial.js";
import { runEngineering, INPUTS, LAB_PRESETS, presetFile, states as engStates } from "../integration/engineering.js";
import { loadCatalogue } from "../integration/product.js";
import { KINDS } from "../core/evidence.js";
import { h } from "../ui/nav.js";
import { rmTotal, num, DASH } from "../core/format.js";
import * as C from "../content/lifecycle.js";
import { timeline, tmcRun, energyAdvisory, openCase, apply, available, withdraw, isFinal, dxDef, STEP_IDS } from "../lifecycle/model.js";
import { gatewaySvg, groupCaption } from "../ui/lifecycle-svg.js";

const PRESET_NAME = { target_breeze: "Default", dead_still: "Dead-Still", slipstream: "Slipstream", monsoon: "Monsoon" };
const RETAIN_MS = 30000, AUTO_MIN_W = 900;
const chip = (kind) => h("span.evidence__kind", { "data-kind": kind }, KINDS[kind].label);
const cat = (c) => h("span.lc-cat", { "data-cat": c }, C.CATEGORY[c].short);
const BY = { user: "User", presenter: "Presenter (guided)" };

export async function create(el, ctx) {
  const { store, renderers, reportError } = ctx;
  await loadStyles();
  const [catalogue, presetsFile] = await Promise.all([loadCatalogue(), presetFile()]);
  const sched = financeFor(store);
  const root = el.querySelector("[data-lifecycle]");
  el.dataset.module = "lifecycle";
  root.replaceChildren();
  root.dataset.state = "ready";

  // ------------------------------------------------------------------ state
  let fin = sched.state, P = null, TL = null, active = null, selectedEvent = null, mv = "mv-normal", preview = null;
  let tmcVariant = "impact", seq = 0, renders = 0, lastDomMs = 0, advisory = null;
  const cases = [];                     // session-only support log (newest last)
  const domMs = [];
  const reduced = () => store.get().ui.reducedMotion;

  // ------------------------------------------------------------------ skeleton
  const status = h("p.cost-status", { role: "status", "aria-live": "polite" });
  const head = h("div.lc-bar", {}, status, h("p.lc-note", {}, C.SIM_NOTE));
  const tlMeta = h("p.lc-tl__meta");
  const lanesEl = h("div.lc-tl__lanes");
  const axis = h("div.lc-tl__axis", { "aria-hidden": "true" });
  const tlInfo = h("p.lc-tl__info", { role: "status" });
  const kpis = h("dl.lc-fin");
  const finNote = h("p.lc-note", {}, C.FINANCE_NOTE, " ", h("a.com-link", { href: "#costing", "data-go-view": "concessionaire" }, "Full figures in Costing", " →"));
  const tlBlock = h("section.lc-block.lc-tl", { "data-block": "timeline", "aria-labelledby": "lc-h-tl" },
    h("h3.lc-block__h", { id: "lc-h-tl" }, "Lifecycle timeline"), tlMeta, h("div.lc-tl__plot", {}, lanesEl, axis), tlInfo, kpis, finNote);

  const obsList = h("div.lc-obs", { role: "group", "aria-label": "Observations and lifecycle events" },
    ...Object.entries(C.CATEGORY).map(([k, c]) => h("div.lc-obs__g", {}, h("p.lc-obs__h", {}, c.label),
      ...C.DX.filter((d) => d.category === k).map((d) => h("button.lc-obs__b", { type: "button", "data-dx": d.id, "aria-pressed": "false" },
        h("span.lc-obs__id", {}, d.id), h("span.lc-obs__t", {}, d.title), h("span.lc-obs__why", {}))))));

  const stepper = h("ol.lc-steps", { "aria-label": "Case workflow" }, ...C.STEPS.map(([id, label], i) => h("li", { "data-step": id }, h("span.lc-steps__n", {}, String(i + 1)), h("span", {}, label))));
  const caseHead = h("div.lc-case__head");
  const evid = h("details.lc-disc", { "data-part": "evidence" }, h("summary", {}, "Source, evidence and limitations"), h("div.lc-disc__b"));
  const assetEl = h("div.lc-asset", { "data-part": "asset" });
  const stage = h("div.lc-stage", { "data-lc-stage": "" }, h("div.lc-stage__still", {}, h("p", {}, "3D view not loaded. The component and maintenance state are listed below.")),
    h("button.btn.btn--sm.lc-load", { type: "button", "data-act": "load3d" }, "Load 3D view"));
  const mvOut = h("p.lc-mv", { role: "status", "aria-live": "polite" });
  const gwEl = h("div.lc-gw", { hidden: true });
  const advEl = h("div.lc-adv", { hidden: true });
  const tmcEl = h("div.lc-tmc", { hidden: true });
  const variantSeg = h("fieldset.seg.lc-var", { hidden: true }, h("legend.visually-hidden", {}, "Impact scenario"),
    ...[["impact", "Normal operation (N-006)"], ["maintenance", "During maintenance (N-009)"]].map(([v, l]) => h("label.seg__opt", {}, h("input", { type: "radio", name: "lc-var", value: v, checked: v === tmcVariant ? "" : null }), h("span", {}, l))));
  const proposal = h("div.lc-prop", { "data-part": "proposal" });
  const actions = h("div.lc-actions", { "data-part": "actions" });
  const result = h("p.lc-result", { role: "status" });
  const casePanel = h("section.lc-block.lc-case", { "data-block": "case", "aria-labelledby": "lc-h-case" },
    h("h3.lc-block__h", { id: "lc-h-case" }, "Case"), stepper, caseHead, variantSeg, evid, assetEl, stage, mvOut, gwEl, advEl, tmcEl, proposal, actions, result);
  const empty = h("p.lc-empty", {}, "Select an observation or a timeline event to open a simulated support case.");
  const work = h("div.lc-work", {}, h("section.lc-block", { "data-block": "observations", "aria-labelledby": "lc-h-obs" }, h("h3.lc-block__h", { id: "lc-h-obs" }, "Observations and events"), obsList), h("div.lc-work__main", {}, empty, casePanel));

  const logBody = h("tbody");
  const logBlock = h("section.lc-block.lc-log", { "data-block": "support", "aria-labelledby": "lc-h-log" },
    h("h3.lc-block__h", { id: "lc-h-log" }, "Simulated support log"), h("p.lc-note", {}, C.SUPPORT_NOTE, " ", h("a.com-link", { href: "#commercial" }, C.JOURNEY_LINK, " →")),
    h("div.lc-log__wrap", {}, h("table.cost-table.lc-log__t", {}, h("thead", {}, h("tr", {}, ...["Reference", "Diagnostic", "Node or asset", "Simulated time", "Observation", "Evidence", "Proposed action", "Status", "Resolution / action taken"].map((t) => h("th", { scope: "col" }, t)))), logBody)),
    h("button.btn.btn--sm.btn--ghost", { type: "button", "data-act": "clear-log" }, "Clear the session log"));
  root.append(head, tlBlock, work, logBlock);
  casePanel.hidden = true;

  // ------------------------------------------------------------------ timeline
  function renderTimeline() {
    TL = timeline(P);
    lanesEl.replaceChildren(); axis.replaceChildren();
    if (!TL) { tlMeta.textContent = fin.status === "error" ? "Schedule unavailable while the financial inputs are invalid." : "Loading the schedule…"; return; }
    const n = TL.years, x = (y) => `${(y / n) * 100}%`;
    tlMeta.textContent = `${n}-year study period · ${num(P.deployment.nodes, 0)} ${P.deployment.nodes === 1 ? "node" : "nodes"} · ${num(P.deployment.gateways, 0)} ${P.deployment.gateways === 1 ? "gateway" : "gateways"} · ${P.deployment.case_id === "pilot" ? "Pilot" : "Corridor example"}. Scheduled events from the cost model (assumed intervals).`;
    const lane = (id, label, sub, marks) => h("div.lc-lane", { "data-lane": id }, h("p.lc-lane__l", {}, label, sub ? h("span", {}, sub) : null), h("div.lc-lane__track", {}, ...marks));
    const mark = (ev, text, cls = "") => h(`button.lc-mk${cls}`, { type: "button", "data-ev": ev.id, style: `left:${x(ev.year)}`, title: text, "aria-label": text, "aria-pressed": String(selectedEvent === ev.id) });
    const rows = [lane("install", "Installation", "", [mark({ id: "install", year: 0 }, "Year 0: installation and commissioning", ".lc-mk--install"), mark({ id: "end", year: n }, `Year ${n}: study-end review`, ".lc-mk--end")])];
    for (const l of TL.lanes) {
      if (l.kind === "replacement") {
        const marks = l.years.map((y) => mark({ id: `${l.id}@${y}`, year: y }, `Year ${y}: ${l.label} (${l.dx})`));
        rows.push(lane(l.id, C.LANE_SHORT[l.id] ?? l.label, l.years.length ? `every ${l.interval} years (assumed)` : `every ${l.interval} years (assumed): none before year ${n}`, marks));
      } else {
        const ticks = l.years.map((y) => h("i.lc-tick", { style: `left:${x(y)}` }));
        const b = l.years.length ? mark({ id: `INSP@${l.years[0]}`, year: l.years[0] }, `Year ${l.years[0]}: inspection (DX-08)`, ".lc-mk--insp") : null;
        rows.push(lane("inspection", "Inspection", l.visits > 0 ? `${num(l.visits, 0)} visit per node per year (assumed)` : "no frequency established", [...ticks, b].filter(Boolean)));
      }
    }
    lanesEl.replaceChildren(...rows);
    const step = n <= 10 ? 1 : n <= 20 ? 2 : 5;
    for (let y = 0; y <= n; y += step) axis.append(h("span", { style: `left:${x(y)}` }, String(y)));
    if (n % step) axis.append(h("span", { style: `left:${x(n)}` }, String(n)));
    lanesEl.dataset.pending = String(fin.status === "pending");
  }
  function renderKpis() {
    const L = P?.lifecycle;
    const row = (k, label, v) => [h("dt", {}, label), h("dd", { "data-kpi": k }, v)];
    kpis.replaceChildren(...row("opex", "Annual OPEX (deployment, modelled)", L ? rmTotal(L.opex_annual) : DASH), ...row("lcc", `Life-cycle cost, present value${L ? `, ${L.years} years` : ""}`, L ? rmTotal(L.lcc_pv) : DASH),
      ...row("eac", "Equivalent annual cost per node", L ? `${rmTotal(L.eac_per_node_year)} / year` : DASH));
  }

  // ------------------------------------------------------------------ observations availability
  function whyUnavailable(d) {
    if (d.replacement) {
      if (!TL) return fin.status === "error" ? "inputs invalid" : "loading";
      const l = TL.lanes.find((x) => x.id === d.replacement);
      if (!l?.years.length) return `none in the ${TL.years}-year study`;
    }
    if (d.id === "DX-03" && P && !(P.deployment.gateways > 0)) return "no gateway in this deployment";
    if (d.id === "DX-06" && advisory?.invalid) return "the current Engineering Lab inputs are invalid (no advisory)";
    if (d.id === "DX-06" && !advisory?.advisory) return "no modelled deficit in any Lab scenario";
    return null;
  }
  function renderObs() {
    for (const b of obsList.querySelectorAll("[data-dx]")) {
      const why = whyUnavailable(dxDef(b.dataset.dx));
      b.disabled = !!why; b.querySelector(".lc-obs__why").textContent = why ? `Unavailable: ${why}` : "";
      b.setAttribute("aria-pressed", String(active?.dx === b.dataset.dx && !isFinal(active)));
    }
  }

  // ------------------------------------------------------------------ cases
  function eventFor(d, eventId = null) {
    if (d.replacement) {
      const l = TL?.lanes.find((x) => x.id === d.replacement); if (!l?.years.length) return null;
      const y = eventId ? Number(eventId.split("@")[1]) : l.years[0];
      return { id: `${d.replacement}@${y}`, year: y };
    }
    if (d.inspection) { const l = TL?.lanes.find((x) => x.id === "inspection"); const y = eventId ? Number(eventId.split("@")[1]) : l?.years[0]; return y ? { id: `INSP@${y}`, year: y } : null; }
    return null;
  }
  function observationOf(d, ev) {
    if (d.tmc) {
      const run = tmcRun(d.id === "DX-07" ? tmcVariant : "offline", [], engStates), o = run.observation;
      return { run, time: `Simulation t = ${num(o.t / 1000, 1)} s (TMC demonstration timing)`,
        text: d.id === "DX-04" ? `${run.node} not reporting (${o.statusLabel}). Last reported state: ${o.reportedLabel} at t = ${num(o.reportedAt / 1000, 1)} s.`
          : `${o.kindLabel} at ${run.node}${o.maintenance ? " (node in maintenance)" : ""}. ${o.statusLabel}.` };
    }
    if (d.id === "DX-06") { const a = advisory.advisory; return { time: `Design stage · ${a.label}${advisory.example ? " (example: the current Lab scenario is not in deficit)" : ""}`, text: `Modelled net energy ${num(a.E_net, 1)} mWh/day for ${a.label}.` }; }
    if (d.id === "DX-05") return { time: "Illustrative inspection (not scheduled)", text: d.symptom };
    if (d.inspection && !ev) return { time: "Unscheduled (no frequency established)", text: "Illustrative inspection request." };
    return { time: `Study year ${ev.year} (end of year)`, text: `${d.symptom} Year ${ev.year} of ${TL.years}.` };
  }
  function open(dxId, { eventId = null, by = "user", from = null } = {}) {
    const d = dxDef(dxId); if (!d || whyUnavailable(d)) return null;
    if (active && !isFinal(active)) store_(withdraw(active, `another case was opened (${dxId})`, by));
    const ev = eventFor(d, eventId);
    const o = observationOf(d, ev);
    seq++;
    let c = openCase(dxId, { seq, event: ev, time: o.time, by, observation: o.text + (from ? ` Opened from ${from}.` : "") });
    if (o.run) c = Object.freeze({ ...c, tmc: { scenario: o.run.scenario, node: o.run.node, observation: o.run.observation, trail: [] } });
    if (dxId === "DX-06") c = Object.freeze({ ...c, advisory: advSig() });   // what the case was opened for (stale check, CP4 D1)
    cases.push(c); active = c; selectedEvent = ev?.id ?? null; preview = null;
    setMV("mv-normal");
    render();
    return c;
  }
  function store_(c) { const i = cases.findIndex((x) => x.ref === c.ref); if (i >= 0) cases[i] = c; if (active?.ref === c.ref) active = c; }
  function act(type, id, by = "user") {
    if (!active) return { ok: false, reason: "no open case" };
    if (fin.status === "error" && dxDef(active.dx).replacement) return { ok: false, reason: "schedule unavailable while the financial inputs are invalid" };
    const r = apply(active, { type, id }, by);
    if (!r.ok) return r;
    let c = r.case;
    const d = dxDef(c.dx), dec = d.decisions.find((x) => x.id === c.decision);
    if (type === "decide" && dec?.sim) c = withTmc(c, dec.sim);
    if (type === "close") { const o = dec.outcomes.find((x) => x.id === id); if (o.sim) c = withTmc(c, [...dec.sim, ...o.sim]); }
    store_(c);
    if (type === "decide") setMV("mv-normal");
    if (type === "demo" && !dec.gateway) setMV(c.seq[c.demo - 1]);   // gateway states are drawn by the schematic, not the 3D view
    if (type === "close" || type === "record") setMV("mv-normal");
    render();
    if (type === "close" && c.opens) open(c.opens, { by, from: c.ref });
    return { ok: true, case: active };
  }
  function withTmc(c, decisions) {
    const run = tmcRun(c.tmc.scenario, decisions, engStates);
    return Object.freeze({ ...c, tmc: { ...c.tmc, trail: run.trail, final: run.final }, log: [...c.log, { step: c.step, by: "simulation", text: `TMC simulation (M5 semantics): ${run.trail.map((x) => `${x.type} → ${x.label ?? x.reason}`).join("; ")}` }] });
  }

  // ------------------------------------------------------------------ maintenance visual states (shared renderer)
  let view = null, lease = null, mode = new URLSearchParams(location.search).get("quality") === "off" ? "fallback" : "idle", startTok = 0, retain = 0, visible = false, sectionActive = false;
  const auto = () => !reduced() && innerWidth >= AUTO_MIN_W;
  const compsOf = () => (active ? dxDef(active.dx).components : []);
  function setMV(s) { mv = s; applyMV(); renderMV(); }
  function applyMV() {
    if (!view) return;
    const state = preview ?? mv, ids = preview ? previewIds : compsOf(), id = ids[0] ?? null;
    const resealId = ids.includes("H67-I-GASK-01") ? "H67-I-GASK-01" : null;
    const lens = id === "H67-O-LENS-01";
    view.setXray(false); view.setInternals(false); view.setIsolate(false); view.setExplodeAmount(0);
    if (state === "mv-normal") { view.reset(); view.setLed("off"); return; }
    view.setLed("maintenance_amber");
    view.select(state === "mv-reseal" ? (resealId ?? id) : id, { frame: !!id });
    if (!id) { view.view("overview"); if (state === "mv-access") view.setXray(true); return; }
    if (state === "mv-access") lens ? view.view("pod") : view.setXray(true);
    if (["mv-isolate", "mv-remove", "mv-replace"].includes(state)) { view.setIsolate(true); view.setExplodeAmount(state === "mv-remove" ? 1 : state === "mv-replace" ? 0.4 : 0); }
    if (state === "mv-reseal") view.setXray(true);
  }
  let previewIds = [];
  function renderMV() {
    const state = preview ?? mv, ids = preview ? previewIds : compsOf();
    const names = ids.map((i) => `${catalogue.byId.get(i)?.name ?? i} (${i})`);
    mvOut.textContent = !active && !preview ? "" : `${preview ? "Preview · " : ""}${C.MV[state]?.label ?? state}${names.length ? ` · ${state === "mv-reseal" && names[1] ? names[1] : names[0]}` : " · no specific component implicated"}${state === "mv-normal" ? "" : ". " + C.LED_NOTE}`;
    stage.dataset.mv = state;
  }
  function onViewEvent(e) { if (e.type === "lost") setMode("lost"); if (e.type === "restored") setMode("ready"); }
  function setMode(m, why = "") { mode = m; stage.dataset.mode = m; stage.querySelector(".lc-load").hidden = !(m === "idle" && !auto()); stage.querySelector(".lc-stage__still p").textContent = m === "fallback" ? `3D view unavailable${why ? `: ${why}` : ""}. The component and maintenance state are listed below.` : m === "loading" ? "Loading the 3D model…" : "3D view not loaded. The component and maintenance state are listed below."; }
  async function start({ requested = false } = {}) {
    if (view || mode === "loading" || mode === "fallback") return;
    if (!requested && !auto()) { setMode("idle"); return; }
    const tok = ++startTok; setMode("loading");
    try {
      const l = await renderers.acquire();
      if (tok !== startTok) { l.release(); return; }
      if (!l.host) { setMode("fallback", l.reason); l.release?.(); return; }
      lease = l;
      const [{ createExplorerView }, assets, { TIERS }] = await Promise.all([import("../render/explorer-view.js"), import("../render/assets.js"), import("../render/quality.js")]);
      const v = await createExplorerView({ host: l.host, container: stage, ids: new Set(catalogue.byId.keys()), acquireModel: assets.acquireModel, getData: assets.getData,
        variant: TIERS[l.host.tier]?.variant ?? "balanced", reducedMotion: reduced, onChange: onViewEvent, viewId: "lifecycle" });
      if (tok !== startTok) { v.destroy(); l.release(); if (lease === l) lease = null; return; }
      view = v; setMode("ready"); applyMV();
      if (visible || requested) v.show();
    } catch (e) {
      if (tok !== startTok) return;
      lease?.release(); lease = null; reportError?.("Lifecycle 3D view unavailable; the text readout stays.", e); setMode("fallback", "the 3D model could not be loaded");
    }
  }
  function stop() { ++startTok; clearTimeout(retain); retain = 0; view?.destroy(); view = null; lease?.release(); lease = null; if (mode !== "fallback") setMode("idle"); }
  function onVisible(v) {
    visible = v;
    if (v) { clearTimeout(retain); retain = 0; if (view) view.show(); else if (mode === "idle" && active && !casePanel.hidden) start(); }
    else { view?.hide(); if (view && !retain) retain = setTimeout(() => { retain = 0; if (!visible) stop(); }, RETAIN_MS); }
  }
  const io = new IntersectionObserver((es) => { const e = es.at(-1); if (e.intersectionRatio >= 0.15 && sectionActive) onVisible(true); else if (!e.isIntersecting) onVisible(false); }, { threshold: [0, 0.15] });

  // ------------------------------------------------------------------ case panel
  function renderCase() {
    const c = active;
    empty.hidden = !!c; casePanel.hidden = !c;
    // M6 CP4 (defect D2): after reset or withdrawal no hidden copy of the previous case stays in the DOM.
    if (!c) { for (const el of [caseHead, evid.querySelector(".lc-disc__b"), assetEl, gwEl, advEl, tmcEl, proposal, actions, result]) el.replaceChildren(); return; }
    const d = dxDef(c.dx), final = isFinal(c), sched = !!d.replacement || d.inspection;
    const si = STEP_IDS.indexOf(c.step);
    for (const li of stepper.children) { const i = STEP_IDS.indexOf(li.dataset.step); li.dataset.st = final || i < si ? "done" : i === si ? "now" : "todo"; li.toggleAttribute("aria-current", i === si && !final); }
    caseHead.replaceChildren(h("p.lc-case__id", {}, `${c.ref} · ${d.id} · `, h("code", {}, d.state)), h("h4.lc-case__t", {}, d.title),
      h("p.lc-case__chips", {}, cat(d.category), " ", chip(d.evidence), " ", h("span.lc-case__time", {}, c.time)), h("p.lc-case__obs", {}, c.observation));
    evid.querySelector(".lc-disc__b").replaceChildren(h("dl.lc-kv", {}, h("dt", {}, "Category"), h("dd", {}, C.CATEGORY[d.category].note),
      h("dt", {}, "Trigger"), h("dd", {}, d.trigger), h("dt", {}, "Limitation"), h("dd", {}, d.inspection && !c.event ? d.limitationNoFreq : d.limitation),
      ...(d.causes ? [h("dt", {}, "Possible causes (not detected)"), h("dd", {}, h("ul", {}, ...d.causes.map((x) => h("li", {}, x))))] : []),
      h("dt", {}, "Lifecycle cost"), h("dd", {}, d.finance)));
    evid.open = c.step === "review" || evid.open;
    const comps = d.components.map((i) => catalogue.byId.get(i)).filter(Boolean);
    assetEl.replaceChildren(h("p.lc-asset__h", {}, "Asset: ", h("strong", {}, d.asset)),
      comps.length ? h("p.lc-asset__c", {}, "Registered components: ", ...comps.flatMap((x, i) => [i ? ", " : "", h("span", { "data-comp": x.id }, `${x.name} (${x.id})`)])) : h("p.lc-asset__c", {}, "No specific component is implicated."),
      dec(c)?.seq && !dec(c).gateway ? h("p.lc-note", {}, C.SERVICE_NOTE) : "");   // replaceChildren() would print null as text
    const show3d = !d.gateway && d.id !== "DX-03" && d.id !== "DX-06";
    stage.hidden = !show3d; mvOut.hidden = !show3d;
    if (show3d && visible && !view && mode === "idle") start();
    gwEl.hidden = d.id !== "DX-03"; advEl.hidden = d.id !== "DX-06"; tmcEl.hidden = !d.tmc;
    for (const el of [gwEl, advEl, tmcEl]) if (el.hidden) el.replaceChildren();   // D2: no hidden content from another case
    if (d.id === "DX-03" && P) { const gs = c.seq && c.demo > 0 ? c.seq[c.demo - 1] : final && c.status === "resolved" ? "gw-restored" : "gw-due";
      gwEl.innerHTML = gatewaySvg({ nodes: P.deployment.nodes, gateways: P.deployment.gateways, affected: 0, state: gs });
      gwEl.append(h("p.lc-gw__cap", {}, `${C.GW_STATES[gs]} · ${groupCaption(P.deployment.nodes, P.deployment.gateways, 0)}`), h("p.lc-note", {}, `Illustrative even split of the engine's counts (gateway rule: ${P.deployment.rules?.gateway_basis ?? "engine"}); not a network design. The TMC notice is a simulated message; the TMC simulation is not changed.`)); }
    if (d.id === "DX-06" && advisory) advEl.replaceChildren(h("table.cost-table.lc-adv__t", {}, h("thead", {}, h("tr", {}, ...["Lab scenario", "Harvested", "Consumed", "Net (mWh/day)"].map((t) => h("th", { scope: "col" }, t)))),
      h("tbody", {}, ...[advisory.current, ...advisory.rows].map((r) => h("tr", { "data-adv": r.id, "data-deficit": String(r.ok && r.E_net < 0) }, h("th", { scope: "row" }, r.label), h("td.cost-num", {}, num(r.E_in, 1)), h("td.cost-num", {}, num(r.E_out, 1)), h("td.cost-num", {}, num(r.E_net, 1)))))),
      h("p.lc-note", {}, "Calculated by the engineering design model. A deficit is an advisory for review, not a fault. ", h("a.com-link", { href: "#lab" }, "Open the Energy tab in the Engineering Lab", " →")));
    if (d.tmc) tmcEl.replaceChildren(h("p.lc-tmc__h", {}, "TMC simulation (M5 semantics, private run): "), h("span", {}, c.tmc.final ? `after the decision: ${c.tmc.final.label}` : `${c.tmc.observation.statusLabel}; awaiting operator decision`),
      " ", h("a.com-link", { href: "#tmc" }, "Open the TMC Command Centre", " →"));
    variantSeg.hidden = d.id !== "DX-07" || c.step !== "select";
    proposal.replaceChildren(h("p.lc-prop__h", {}, "Proposed action"), h("p", {}, d.proposed), dec(c) ? h("p.lc-prop__d", {}, "Decision: ", h("strong", {}, dec(c).label), ` · ${BY[c.log.find((x) => x.step === "decision")?.by] ?? ""}`) : "");
    const blocked = fin.status === "error" && d.replacement;
    const av = available(c);
    actions.replaceChildren(...av.map((a) => h(`button.btn.btn--sm${a.type === "decide" || a.type === "close" ? "" : ".btn--ghost"}`, { type: "button", "data-a": a.type, "data-id": a.id ?? null, disabled: blocked ? "" : null },
      a.type === "demo" ? `${C.MV[a.id]?.short ?? C.GW_STATES[a.id] ?? a.id} →` : a.label)));
    if (c.step === "action" && c.seq) actions.prepend(h("p.lc-actions__p", {}, `Demonstration ${c.demo}/${c.seq.length}${c.demo ? `: ${C.MV[c.seq[c.demo - 1]]?.label ?? C.GW_STATES[c.seq[c.demo - 1]]}` : ""}`));
    if (c.step === "action" && !c.seq) actions.prepend(h("p.lc-actions__p", {}, "No maintenance action applies to this decision."));
    result.textContent = final ? `${C.STATUS[c.status]}. ${c.resolution}` : blocked ? "Schedule unavailable while the financial inputs are invalid: correct them in Costing or Commercial." : "";
    result.dataset.st = c.status;
  }
  const dec = (c) => (c?.decision ? dxDef(c.dx).decisions.find((x) => x.id === c.decision) : null);
  function renderLog() {
    logBody.replaceChildren(...cases.slice().reverse().map((c) => { const d = dxDef(c.dx);
      return h("tr", { "data-ref": c.ref, "data-status": c.status }, h("th", { scope: "row" }, c.ref), h("td", {}, d.id), h("td", {}, c.tmc ? `Node ${c.tmc.node}` : d.asset), h("td", {}, c.time),
        h("td", {}, c.observation), h("td", {}, `${C.CATEGORY[d.category].short} · ${KINDS[d.evidence].label}`), h("td", {}, c.proposed), h("td", {}, C.STATUS[c.status]),
        h("td", {}, c.resolution || (dec(c) ? `Decision: ${dec(c).label}` : "—"))); }));
    if (!cases.length) logBody.append(h("tr", {}, h("td", { colspan: "9" }, "No cases in this session.")));
  }

  // ------------------------------------------------------------------ render
  function render() {
    const t0 = performance.now();
    status.textContent = fin.status === "ready" ? "Figures current" : fin.status === "pending" ? "Updating figures…" : fin.status === "error" ? "Input error: schedule and figures unavailable" : "Loading financial model…";
    status.dataset.st = fin.status;
    renderTimeline(); renderKpis(); renderObs(); renderCase(); renderMV(); renderLog();
    root.dataset.calc = fin.status;
    lastDomMs = performance.now() - t0; renders++; domMs.push(lastDomMs); if (domMs.length > 60) domMs.shift();
  }
  function onFinance(s) {
    fin = s;
    const next = s.status === "ready" ? s.full : s.status === "pending" ? s.quick : null;
    if (next) P = next; else if (s.status === "error") P = null;
    // A scheduled case whose event no longer exists in the current schedule is withdrawn (never left as if still due).
    if (s.status === "ready" && active && !isFinal(active) && active.event) {
      const tl = timeline(P); if (!tl?.events.some((e) => e.id === active.event.id)) { store_(withdraw(active, "the schedule changed and this event is no longer in the study period", "user")); setMV("mv-normal"); }
    }
    render();
  }
  const advSig = () => (advisory?.advisory ? { id: advisory.advisory.id, E_net: advisory.advisory.E_net, example: advisory.example } : null);
  function onEngineering() {
    advisory = energyAdvisory({ eng: store.get().engineering, file: presetsFile, run: runEngineering, INPUTS, presets: LAB_PRESETS, names: PRESET_NAME });
    // M6 CP4 (defect D1): an unfinished DX-06 case opened for a different (or no longer available) advisory is withdrawn.
    if (active?.dx === "DX-06" && !isFinal(active) && JSON.stringify(active.advisory) !== JSON.stringify(advSig()))
      store_(withdraw(active, advisory?.invalid ? "the current Engineering Lab inputs became invalid; no advisory is current" : "the Engineering Lab inputs changed; the advisory is no longer current", "user"));
    renderObs(); if (active?.dx === "DX-06") renderCase();
  }

  // ------------------------------------------------------------------ events
  const onClick = (e) => {
    const t = e.target;
    const ob = t.closest("[data-dx]"); if (ob) return open(ob.dataset.dx);
    const mk = t.closest("[data-ev]"); if (mk) return selectEvent(mk.dataset.ev);
    const a = t.closest("[data-a]"); if (a) return act(a.dataset.a, a.dataset.id ?? undefined);
    if (t.closest("[data-act=load3d]")) return start({ requested: true });
    if (t.closest("[data-act=clear-log]")) { cases.length = 0; if (active && !isFinal(active)) cases.push(active); else { active = null; seq = 0; } render(); return; }
    const g = t.closest("a[data-go-view]"); if (g && store.get().finance.view !== g.dataset.goView) store.set("finance", { view: g.dataset.goView });
  };
  const onChange = (e) => { if (e.target.name === "lc-var" && e.target.checked) { tmcVariant = e.target.value; if (active?.dx === "DX-07" && active.step === "select") open("DX-07"); } };
  root.addEventListener("click", onClick); root.addEventListener("change", onChange);
  function selectEvent(id) {
    if (id === "install") { selectedEvent = id; tlInfo.textContent = C.INSTALL; renderTimeline(); return { info: C.INSTALL }; }
    if (id === "end") { selectedEvent = id; tlInfo.textContent = C.STUDY_END; renderTimeline(); return { info: C.STUDY_END }; }
    const ev = TL?.events.find((x) => x.id === id); if (!ev) return null;
    tlInfo.textContent = "";
    return open(ev.dx, { eventId: id });
  }

  const unsub = sched.subscribe(onFinance);
  const unEng = store.subscribe((s, slice) => { if (slice === "engineering") onEngineering(); });
  onEngineering();
  setMode(mode, mode === "fallback" ? "3D disabled for this page (quality setting)" : "");
  onFinance(sched.state);

  // ------------------------------------------------------------------ M7 controller
  function stateOf(id) {
    const def = C.LC_STATES.find((s) => s.id === id); if (!def) return null;
    const L = P?.lifecycle;
    const why = def.dx ? whyUnavailable(dxDef(def.dx)) : null;
    return { ...def, status: fin.status, key: fin.key ?? null, available: !why, reason: why,
      values: { years: L?.years ?? null, nodes: P?.deployment.nodes ?? null, opex_annual: L?.opex_annual ?? null, lcc_pv: L?.lcc_pv ?? null, eac_per_node_year: L?.eac_per_node_year ?? null,
        events: TL ? TL.events.map((e) => ({ id: e.id, kind: e.kind, year: e.year, dx: e.dx ?? null })) : null,
        case: active ? { ref: active.ref, dx: active.dx, step: active.step, status: active.status, decision: active.decision, demo: active.demo, guided: active.log.some((x) => x.by === "presenter") } : null,
        mv: preview ?? mv, preview: !!preview } };
  }
  function showState(id, { by = "presenter" } = {}) {
    const def = C.LC_STATES.find((s) => s.id === id); if (!def) return null;
    root.dataset.vizState = id;
    for (const b of root.querySelectorAll("[data-block]")) b.toggleAttribute("data-focus", (id === "lc-timeline" && b.dataset.block === "timeline") || (id === "lc-support" && b.dataset.block === "support") || (!!def.dx && b.dataset.block === "case"));
    if (def.dx && active?.dx !== def.dx) open(def.dx, { by });
    return stateOf(id);
  }
  return {
    activate() { sectionActive = true; io.observe(stage); },
    deactivate() { sectionActive = false; io.unobserve(stage); onVisible(false); },
    dispose() { io.disconnect(); unsub(); unEng(); stop(); root.removeEventListener("click", onClick); root.removeEventListener("change", onChange); delete el.dataset.module; },
    showState, state: stateOf, states: () => C.LC_STATES.map((s) => stateOf(s.id)),
    openCase: (dx, o = {}) => open(dx, { by: "presenter", ...o }),
    selectEvent,
    act: (type, id) => act(type, id, "presenter"),
    /** Presentation-only maintenance state (reversible; records nothing). maintenance(null) ends the preview. */
    maintenance(s, ids = null) { if (s !== null && !C.MV[s]) return false; preview = s; previewIds = ids ?? compsOf(); applyMV(); renderMV(); return true; },
    reset({ log = false } = {}) { if (active && !isFinal(active)) store_(withdraw(active, "reset", "presenter")); active = null; preview = null; selectedEvent = null; if (log) { cases.length = 0; seq = 0; } tlInfo.textContent = ""; setMV("mv-normal"); render(); },
    whenSettled: () => sched.whenSettled(),
    start3d: () => start({ requested: true }), stop3d: stop,
    cases: () => cases.map((c) => ({ ...c })),
    get view() { return view; }, get mode() { return mode; }, get leaseHeld() { return !!lease; },
    inspect: () => ({ status: fin.status, key: fin.key ?? null, renders, lastDomMs, domMs: [...domMs], timeline: TL ? { years: TL.years, signature: TL.signature } : null,
      active: active ? { ...active } : null, mv, preview, mode, view: view?.inspect() ?? null, claimed: view?.claimed ?? false, advisory,
      stage3d: { sectionActive, visible, retaining: !!retain, mode, view: !!view, lease: !!lease } })   // M7 CP1R: ownership diagnostics (read-only)
  };
}

function loadStyles() {
  const one = (name) => {
    const href = new URL(`../../styles/${name}.css`, import.meta.url).href;
    if ([...document.styleSheets].some((s) => s.href === href) || document.querySelector(`link[href="${href}"]`)) return Promise.resolve();
    return new Promise((resolve) => { const l = document.createElement("link"); l.rel = "stylesheet"; l.href = href; l.onload = l.onerror = () => resolve(); document.head.append(l); });
  };
  return Promise.all([one("costing"), one("commercial"), one("lifecycle")]);
}
