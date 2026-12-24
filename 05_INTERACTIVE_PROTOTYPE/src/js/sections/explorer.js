// Product Explorer section (M4 CP1).
//
// DOM side of the Explorer: component browser (searchable listbox grouped by subsystem), inspector
// (function, source-stated specifications, modelled envelope, evidence, limitations), viewer toolbar and
// the engagement model. The 3D view (render/explorer-view.js) is loaded on demand:
//   - desktop with full motion: automatically once the viewer is at least 15 % on screen;
//   - narrow screens or reduced motion: only after "Load 3D model" (D14);
//   - ?quality=off, no WebGL or a load error: the static still stays and the component information
//     keeps working (it never depends on 3D).
// The viewer captures pointer, wheel and keys only while engaged (click, or Enter on the viewer); Esc,
// "Done" or a click elsewhere releases it. The page scrolls normally otherwise.
// Shared state: product.selectedComponentId, product.ledState and product.variant (store.js).
// No prices or BOM references are read or shown. No Three.js import here (lazy, via dynamic import).

import { loadCatalogue, formatEnvelope } from "../integration/product.js";
import { renderEvidence } from "../core/evidence.js";
import { h } from "../ui/nav.js";

const VIEWS = [["overview", "Overview"], ["front", "Front"], ["pod", "Optical pod"], ["rear", "Rear"], ["top", "Top"]];
const LEDS = [["off", "Standby", "offline"], ["normal_white", "White", "normal"], ["maintenance_amber", "Amber", "maintenance"], ["emergency_red", "Red", "emergency"]];
const LED_NOTE = { off: "LEDs off (standby day mode).", normal_white: "Normal night guidance: white LED.",
  maintenance_amber: "Maintenance or roadwork mode: amber LED.", emergency_red: "Emergency or crash mode: red LED." };
const ZONES = { A: "Zone A, thermal and piezo harvesting", B: "Zone B, storage", C: "Zone C, electronics and optics", AB: "Zones A and B",
  BC: "Zones B and C", M: "Mounting", S: "Enclosure (all zones)" };
// Restrained 16 px stroke icons (inline SVG, decorative: every control keeps a text label or aria-label).
const ICONS = {
  explode: "M8 2v3M8 11v3M2 8h3M11 8h3M5.5 5.5h5v5h-5z",
  xray: "M8 2.5a5.5 5.5 0 1 0 0 11a5.5 5.5 0 1 0 0-11M8 5.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5",
  internals: "M2 5l6-3l6 3l-6 3zM2 8l6 3l6-3M2 11l6 3l6-3",
  kit: "M4 2v12M12 2v12M4 6h8M4 10h8",
  isolate: "M8 1.5v3M8 11.5v3M1.5 8h3M11.5 8h3M8 5a3 3 0 1 0 0 6a3 3 0 1 0 0-6",
  dims: "M2 4v8M14 4v8M2 8h12M4 6.5L2 8l2 1.5M12 6.5L14 8l-2 1.5",
  fullscreen: "M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4",
  reset: "M3 8a5 5 0 1 0 1.5-3.5M3 2.5v3h3",
  nogeo: "M8 2.5a5.5 5.5 0 1 0 0 11a5.5 5.5 0 1 0 0-11M4.2 11.8l7.6-7.6"
};
// The HTML parser places <svg> in the SVG namespace, so no namespace URL is written in site code (S1).
function svgEl(attrs = {}) {
  const t = document.createElement("template"); t.innerHTML = "<svg></svg>";
  const s = t.content.firstChild;
  for (const [k, v] of Object.entries(attrs)) s.setAttribute(k, v);
  return s;
}
function icon(name) {
  const s = svgEl({ viewBox: "0 0 16 16", "aria-hidden": "true", class: "xp-icon" });
  const p = document.createElementNS(s.namespaceURI, "path"); p.setAttribute("d", ICONS[name] ?? ""); s.append(p);
  return s;
}
// Reader-facing wording for the primary inspector (R04): source codes and assumption IDs are removed from the
// displayed sentence; the dataset, the records and the Evidence & limitations panel keep the full traceability.
const forReader = (t) => String(t ?? "").replace(/\s*\((?:A-\d+(?:,\s*)?)+\)/g, "")
  .replace(/\b(not) described in SRC-\d+/gi, "$1 described in the design source")
  .replace(/\bthe SRC-\d+\s/g, "the design-source ").replace(/\bSRC-\d+\b/g, "the design source")
  .replace(/\b[A-Z]\d+ decision\b/g, "design decision")
  // validation-register and decision codes: "E02-a: …", "(E04-a)", "(G3)", "(G4, provisional)" -> "(provisional)"
  .replace(/\b[EG]\d+(?:-[a-z])?:\s*/g, "")
  .replace(/\s*\(\s*(?:[EG]\d+(?:-[a-z])?\s*,?\s*)+\)/g, "")
  .replace(/\(\s*(?:[EG]\d+(?:-[a-z])?\s*,\s*)+/g, "(")
  .replace(/\s+([.,;])/g, "$1");
const RETAIN_MS = 30000;                                       // model kept this long after the viewer leaves the screen
const AUTO_MIN_W = 900;                                          // same breakpoint as the live journey

export async function create(el, ctx) {
  const { store, renderers, reportError } = ctx;
  const cat = await loadCatalogue();
  const root = el.querySelector("[data-xp]");
  const stage = root.querySelector("[data-xp-stage]");
  const statusEl = root.querySelector("[data-xp-status]");
  el.dataset.module = "explorer";

  // ------------------------------------------------------------------ state
  const ui = { explodeAmount: 0, xray: false, internals: false, kit: false, isolate: false, dims: false, view: "overview", variant: null };
  const isFull = () => document.fullscreenElement === root || root.hasAttribute("data-expanded");
  let view = null, lease = null, mode = "idle", reason = null, startTok = 0, retainTimer = 0, visible = false, sectionActive = false;
  let defaultVariant = "balanced", tier = null;
  const reduced = () => store.get().ui.reducedMotion;
  const auto = () => !reduced() && innerWidth >= AUTO_MIN_W;
  const selected = () => store.get().product.selectedComponentId;

  // ------------------------------------------------------------------ toolbar (R14: grouped, restrained icons, labels kept)
  const tb = root.querySelector("[data-xp-toolbar]");
  const toggle = (key, label, title) => h("button.btn.btn--sm.xp-tool", { type: "button", "aria-pressed": "false", "data-tool": key, title }, icon(key), h("span.xp-tool__label", {}, label));
  const seg = (name, legend, opts, glyph = false) => h("fieldset.seg.xp-seg", { "data-seg": name },
    h("legend.visually-hidden", {}, legend),
    ...opts.map(([v, label, st]) => h("label.seg__opt", {}, h("input", { type: "radio", name: `xp-${name}`, value: v }),
      h("span", {}, glyph ? h(`i.status.status--${st}`, { "aria-hidden": "true" }, h("i.status__glyph")) : null, label))));
  const tools = {
    explode: toggle("explode", "Explode", "Separate the assembly along its registry explode vectors"),
    xray: toggle("xray", "X-ray", "Make the enclosure, pod, windows and gasket translucent"),
    internals: toggle("internals", "Internals", "Hide the outer layers (shell, heatsink, pod, windows and lenses)"),
    kit: toggle("kit", "Mounting", "Show the rear clamp bars, bolts and washers"),
    isolate: toggle("isolate", "Isolate", "Ghost every part except the selected one"),
    dims: toggle("dims", "Dimensions", "Show dimension lines: product body, mounted assembly or the selected part")
  };
  const amount = h("input.xp-amount", { type: "range", min: "0", max: "100", step: "1", value: "0", "aria-label": "Explosion amount", title: "Explosion amount" });
  const amountOut = h("output.xp-amount__val", { "aria-hidden": "true" }, "0%");
  const viewSeg = seg("view", "Camera view", VIEWS.map(([v, l]) => [v, l]));
  const ledSeg = seg("led", "Illustrative LED state", LEDS, true);
  const varSeg = seg("variant", "Model detail", [["balanced", "Balanced"], ["detail", "Detail"]]);
  const resetBtn = h("button.btn.btn--sm.btn--ghost.xp-tool", { type: "button", "data-tool": "reset", title: "Restore the default view and clear every setting" }, icon("reset"), h("span.xp-tool__label", {}, "Reset"));
  const fsBtn = h("button.btn.btn--sm.btn--ghost.xp-tool.xp-tool--icon", { type: "button", "data-tool": "fullscreen", "aria-pressed": "false", title: "Expand the inspector to fill the window (Esc to return)", "aria-label": "Expand view" }, icon("fullscreen"));
  // Inspection modes and LED state above the viewport; camera, model quality, full screen and reset on the viewport.
  tb.append(
    h("div.xp-toolbar__group", { role: "group", "aria-label": "Inspection" }, h("span.xp-toolbar__label", { "aria-hidden": "true" }, "Inspect"),
      h("span.xp-explode", {}, tools.explode, amount, amountOut), tools.xray, tools.internals, tools.kit, tools.isolate, tools.dims),
    h("div.xp-toolbar__group", { role: "group", "aria-label": "LED state" }, h("span.xp-toolbar__label", { "aria-hidden": "true" }, "LED"), ledSeg));
  const stageBar = h("div.xp-stagebar", {},
    h("div.xp-toolbar__group.xp-stagebar__views", { role: "group", "aria-label": "Camera view" }, viewSeg),
    h("div.xp-toolbar__group", { role: "group", "aria-label": "Model and view" }, varSeg, fsBtn, resetBtn));
  tb.hidden = false;
  const controlsOf = () => [...tb.querySelectorAll("button, input"), ...stageBar.querySelectorAll("button, input")];
  const radios = (name) => controlsOf().filter((c) => c.name === `xp-${name}`);
  const setRadio = (name, v) => radios(name).forEach((r) => { r.checked = r.value === v; });

  function syncToolbar() {
    for (const [k, b] of Object.entries(tools)) b.setAttribute("aria-pressed", String(!!ui[k]));
    tools.explode.setAttribute("aria-pressed", String(ui.explodeAmount > 0));
    amount.value = String(Math.round(ui.explodeAmount * 100)); amountOut.textContent = `${amount.value}%`;
    fsBtn.setAttribute("aria-pressed", String(isFull()));
    tools.isolate.disabled = !selected() || !cat.byId.get(selected())?.hasGeometry;
    setRadio("view", ui.view);
    setRadio("led", store.get().product.ledState);
    setRadio("variant", ui.variant === "detail" ? "detail" : "balanced");
    const live = mode === "ready";
    tb.toggleAttribute("data-disabled", !live);
    stageBar.hidden = !live;
    for (const c of controlsOf()) if (c !== tools.isolate) c.disabled = !live;
    if (!live) tools.isolate.disabled = true;
  }

  // ------------------------------------------------------------------ stage overlay and status
  const overlay = root.querySelector("[data-xp-overlay]");
  const hintId = "xp-hint";
  const hint = h("p.xp-hint", { id: hintId }, "");
  const doneBtn = h("button.btn.btn--sm.xp-done", { type: "button" }, "Done");
  const engageBtn = h("button.btn.btn--sm.btn--primary.xp-engage", { type: "button" }, "Inspect in 3D");
  const loadBtn = h("button.btn.btn--primary.xp-load", { type: "button" }, "Load 3D model");
  const card = h("div.xp-card", { role: "status" });
  const notice = h("div.xp-notice", { role: "status", hidden: true });
  // Dimension annotations (R07): one SVG layer over the canvas, redrawn by the view after each frame.
  const dimsLayer = svgEl({ class: "xp-dims", "aria-hidden": "true" }); dimsLayer.hidden = true;
  const dimsNote = h("p.xp-dims__note", { hidden: true }, "");
  // CP3: the same caption in the page flow under the stage. CSS shows exactly one of the two: this one on a
  // narrow stage (where the model fills the viewport width and any overlay position covers it), the overlay otherwise.
  const dimsCap = h("p.xp-dims__cap", { hidden: true }, "");
  overlay.append(dimsLayer, stageBar, card, h("div.xp-hintbar", {}, engageBtn, doneBtn, hint), notice, dimsNote);
  stage.after(dimsCap);
  stage.setAttribute("aria-describedby", hintId);

  function setMode(m, r = null) {
    mode = m; reason = r;
    root.dataset.mode = m;
    card.replaceChildren();
    if (m === "idle" && !auto()) card.append(h("p.xp-card__text", {}, "The interactive 3D model is not loaded automatically on narrow screens or with reduced motion."), loadBtn,
      h("p.xp-card__meta", {}, "Balanced model, about 0.7 MB, rendered on this device."));
    else if (m === "loading") card.append(h("p.loading", {}, "Loading the 3D model"));
    else if (m === "lost") card.append(h("p.xp-card__text", {}, "3D view paused: the graphics context was lost. It resumes automatically when the browser restores it."));
    else if (m === "fallback") card.append(h("p.xp-card__text", {}, "The interactive 3D view is not available here, so the rendered still is shown. Every component and its information remain available in the list."),
      h("p.xp-card__meta", {}, `Reason: ${r}`));
    card.hidden = !card.childElementCount;
    syncToolbar(); syncEngage(); syncStatus();
  }
  function syncEngage() {
    const on = !!view?.engaged;
    root.toggleAttribute("data-engaged", on);
    stage.toggleAttribute("data-captures-keys", on);
    engageBtn.hidden = on || mode !== "ready";
    doneBtn.hidden = !on;
    hint.textContent = mode !== "ready" ? "" : on
      ? "Drag to rotate · wheel to zoom · right-drag to pan · click a part to select it · arrow keys and + / − also work · Esc to finish"
      : "Click the model or press Enter to inspect it. The page keeps scrolling until you do.";
  }
  function syncStatus() {
    const v = ui.variant ?? defaultVariant;
    const label = v === "detail" ? "Detail" : v === "lite" ? "Lite" : "Balanced";
    statusEl.textContent = mode === "ready"
      ? `${label} model, rendered live on this device. Visualisation of the frozen product model: not a photograph, prototype or validated design. LED colours are illustrative. ${LED_NOTE[store.get().product.ledState] ?? ""}`
      : "Rendered still of the product model (Visualisation). The component list and information do not depend on the 3D view.";
    // M4 CP2: a design what-if in the Engineering Lab never changes this model; say so while it is on.
    if (store.get().engineering.whatIf) statusEl.textContent += " Engineering Lab design what-if is on: this model still shows the approved design, unchanged.";
  }
  function showNotice(text, actions = []) {
    notice.replaceChildren(...(text ? [h("span", {}, text), ...actions] : []));
    notice.hidden = !text;
  }

  // ------------------------------------------------------------------ component browser (listbox)
  const rail = root.querySelector("[data-xp-rail]");
  rail.replaceChildren();
  const tabList = h("div.xp-tabs", { role: "tablist", "aria-label": "Explorer panels" });
  const tabC = h("button.xp-tab", { type: "button", role: "tab", id: "xp-tab-list", "aria-controls": "xp-panel-list", "aria-selected": "true" }, `Components (${cat.components.length})`);
  const tabI = h("button.xp-tab", { type: "button", role: "tab", id: "xp-tab-insp", "aria-controls": "xp-panel-insp", "aria-selected": "false", tabindex: "-1" }, "Inspector");
  tabList.append(tabC, tabI);
  const panelList = h("div.xp-panel", { role: "tabpanel", id: "xp-panel-list", "aria-labelledby": "xp-tab-list" });
  const panelInsp = h("div.xp-panel", { role: "tabpanel", id: "xp-panel-insp", "aria-labelledby": "xp-tab-insp", hidden: true, tabindex: "-1" });
  const search = h("input.input.xp-search", { type: "search", id: "xp-search", placeholder: "Name, ID or material", autocomplete: "off", spellcheck: "false" });
  const count = h("p.xp-count", { "aria-live": "polite" }, "");
  const listbox = h("div.xp-list", { role: "listbox", tabindex: "0", "aria-label": "Components", id: "xp-list" });
  panelList.append(h("label.field__label", { for: "xp-search" }, "Filter components"), search, count, listbox);
  rail.append(tabList, panelList, panelInsp);

  const optId = (id) => `xp-opt-${id}`;
  const options = new Map();
  for (const s of cat.subsystems) {
    const gid = `xp-grp-${s.id}`;
    const grp = h("div.xp-group", { role: "group", "aria-labelledby": gid, "data-subsystem": s.id },
      h("p.xp-group__label", { id: gid, role: "presentation" }, h("span", {}, s.label), h("span.xp-group__n", { "aria-hidden": "true" }, String(s.ids.length))));
    for (const id of s.ids) {
      const c = cat.byId.get(id);
      // Parts without 3D geometry get a discreet glyph with an accessible explanation, not a repeated warning (R03).
      const flag = c.hasGeometry ? null : h("span.xp-opt__flag", { title: "Not modelled in 3D" }, icon("nogeo"), h("span.visually-hidden", {}, " (not modelled in 3D)"));
      const o = h("div.xp-opt", { role: "option", id: optId(id), "aria-selected": "false", "data-id": id, "data-nogeo": c.hasGeometry ? null : "" },
        h("span.xp-opt__name", {}, c.name, flag),
        h("span.xp-opt__meta", {}, id));
      options.set(id, o); grp.append(o);
    }
    listbox.append(grp);
  }
  let active = null;
  const shownOpts = () => [...options.values()].filter((o) => !o.hidden);
  function setActive(id, scroll = true) {
    if (active) options.get(active)?.classList.remove("is-active");
    active = id && options.has(id) ? id : null;
    if (active) { const o = options.get(active); o.classList.add("is-active"); listbox.setAttribute("aria-activedescendant", o.id); if (scroll) o.scrollIntoView({ block: "nearest" }); }
    else listbox.removeAttribute("aria-activedescendant");
  }
  function filter() {
    const q = search.value.trim().toLowerCase();
    let n = 0;
    for (const [id, o] of options) {
      const c = cat.byId.get(id);
      const hit = !q || [c.name, c.id, c.materialLabel, c.registryName].some((t) => t.toLowerCase().includes(q));
      o.hidden = !hit; if (hit) n++;
    }
    for (const g of listbox.querySelectorAll(".xp-group")) g.hidden = ![...g.querySelectorAll(".xp-opt")].some((o) => !o.hidden);
    count.textContent = q ? `${n} of ${cat.components.length} components` : `${cat.components.length} components in ${cat.subsystems.length} subsystems`;
    if (active && options.get(active).hidden) setActive(shownOpts()[0]?.dataset.id ?? null);
  }
  search.addEventListener("input", filter);
  search.addEventListener("keydown", (e) => { if (e.key === "ArrowDown") { e.preventDefault(); listbox.focus(); setActive(active ?? shownOpts()[0]?.dataset.id); } });
  listbox.addEventListener("focus", () => { if (!active) setActive(selected() && !options.get(selected())?.hidden ? selected() : shownOpts()[0]?.dataset.id, true); });
  listbox.addEventListener("keydown", (e) => {
    const list = shownOpts(), i = list.findIndex((o) => o.dataset.id === active);
    const go = (k) => { e.preventDefault(); const o = list[Math.max(0, Math.min(list.length - 1, k))]; if (o) setActive(o.dataset.id); };
    if (e.key === "ArrowDown") go(i + 1);
    else if (e.key === "ArrowUp") go(i - 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(list.length - 1);
    else if (e.key === "PageDown") go(i + 8);
    else if (e.key === "PageUp") go(i - 8);
    else if ((e.key === "Enter" || e.key === " ") && active) { e.preventDefault(); choose(active, { frame: true, from: "list" }); }
  });
  listbox.addEventListener("click", (e) => { const o = e.target.closest(".xp-opt"); if (o) { setActive(o.dataset.id, false); choose(o.dataset.id, { frame: true, from: "list" }); } });

  // tabs (automatic activation, arrow keys between tabs)
  function showTab(which, focus = false) {
    const insp = which === "insp";
    tabC.setAttribute("aria-selected", String(!insp)); tabI.setAttribute("aria-selected", String(insp));
    tabC.tabIndex = insp ? -1 : 0; tabI.tabIndex = insp ? 0 : -1;
    panelList.hidden = insp; panelInsp.hidden = !insp;
    if (focus) (insp ? tabI : tabC).focus();
  }
  tabC.addEventListener("click", () => showTab("list"));
  tabI.addEventListener("click", () => showTab("insp"));
  tabList.addEventListener("keydown", (e) => { if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); showTab(tabC.getAttribute("aria-selected") === "true" ? "insp" : "list", true); } });

  // ------------------------------------------------------------------ inspector
  const fill = (node, ...kids) => node.replaceChildren(...kids.filter((k) => k != null && k !== false));
  const row = (label, value) => h("tr", {}, h("th", { scope: "row" }, label), h("td", {}, value));
  const P = cat.product;
  const mm = (a) => a.map((v) => (Number.isInteger(v) ? String(v) : v.toFixed(1))).join(" × ") + " mm";
  // (M7 CP4: the "Evidence & limitations" button left with the limitations dialog, Director 4.8; evidence stays in context)
  function renderOverview() {
    // Default product overview (R08). Figures from the frozen registry (nominal body, enclosure material,
    // component count) and from the registry geometry (modelled mounted envelope, Calculated).
    fill(panelInsp,
      h("p.t-eyebrow.xp-insp__eyebrow", {}, "Product overview"),
      h("h3.xp-insp__title", {}, "HYPRN-67 · TK-HEH"),
      h("p.xp-insp__fn", {}, "Off-grid thermo-kinetic guardrail retrofit cassette: harvests heat and vibration, stores the energy, and drives sensing, radio and an illustrative three-colour guidance light."),
      h("table.spec.xp-spec", {}, h("caption.visually-hidden", {}, "Product data"), h("tbody", {},
        row("Body (nominal)", P.nominalBodyMm ? mm(P.nominalBodyMm) : "—"),
        row("Mounted assembly", P.mountedEnvelope ? `${mm(P.mountedEnvelope.size)} (modelled)` : "—"),
        row("Enclosure", P.enclosureMaterial ?? "—"),
        row("Registered components", `${P.count} (${P.withGeometry} modelled in 3D)`),
        row("Subsystems", String(cat.subsystems.length)),
        row("Protection", "IP67 design target (not tested or certified)"))),
      h("ul.xp-subsys", {}, ...cat.subsystems.map((s) => h("li", {},
        h("button.xp-subsys__btn", { type: "button", "data-subsystem": s.id }, h("span.xp-subsys__name", {}, s.label), h("span.xp-subsys__n", {}, String(s.ids.length)))))),
      h("p.xp-insp__note", {}, "Conceptual digital proof of concept: a visualisation of the design model, not a built, tested or validated product."));
  }
  panelInsp.addEventListener("click", (e) => {
    const s = e.target.closest(".xp-subsys__btn");
    if (s) { search.value = ""; filter(); showTab("list"); listbox.querySelector(`[data-subsystem="${s.dataset.subsystem}"]`)?.scrollIntoView({ block: "start" }); listbox.focus(); return; }
    if (e.target.closest("[data-back]")) { choose(null); showTab("list", true); return; }
    if (e.target.closest("[data-frame]")) focusPart(selected());
    // M4 CP2: Explorer -> Lab through shared state (engineering.focus); the Lab opens the matching analysis.
    const toLab = e.target.closest("[data-lab]");
    if (toLab) { store.set("engineering", { focus: { id: selected(), topic: toLab.dataset.lab } }); ctx.router?.navigateTo("lab"); return; }
 });
  function renderInspector(c) {
    if (!c) return renderOverview();
    // Product-inspection layout (R04): name, ID, material, dimensions, quantity, key specifications, function.
    // Source pages, assumption IDs, registry evidence text and translation status stay in the dataset and the
    // records; the qualification that matters (assumed values, design targets, not validated) stays visible.
    const sub = cat.subsystems.find((s) => s.id === c.subsystem);
    const env = formatEnvelope(c.envelope);
    const assumed = /assumed/i.test(c.registryEvidence);
    // One-line qualification for the reader: the part's first limitation without source codes or assumption
    // IDs (the full text stays in the dataset and the Evidence & limitations panel). A note that only repeats
    // "not modelled" is dropped: the inspector already states it.
    const note = forReader(c.limitations.find((t) => !/^No modelled geometry/i.test(t)) ?? "");
    const dims = env ? `${env.size} (modelled)` : c.geometryKind === "marker" ? `Not modelled · ${c.markerCount} assumed positions` : "Not modelled";
    const specRows = [
      row("Designation", c.designation),
      row("Material", c.materialLabel),
      c.specs.some((s) => /^(size|dimensions)$/i.test(s.label)) ? null : row("Dimensions", dims),
      row("Quantity", String(c.qty)),
      ...c.specs.map((s) => row(s.label, s.value))
    ];
    fill(panelInsp,
      h("button.btn.btn--sm.btn--ghost.xp-back", { type: "button", "data-back": "" }, "← All components"),
      h("p.t-eyebrow.xp-insp__eyebrow", {}, sub?.label ?? ""),
      h("h3.xp-insp__title", { id: "xp-insp-title" }, c.name),
      h("p.xp-insp__id", {}, c.id),
      h("div.xp-ev", {}, assumed ? h("span.xp-qual", { title: "Some values for this part are assumed in the design model" }, "Assumed values") : null,
        h("span.xp-qual.xp-qual--muted", { title: "No physical testing of any part exists" }, "Not validated")),
      c.hasGeometry ? null : h("p.xp-nogeo", {}, icon("nogeo"), c.geometryKind === "marker"
        ? ` Not shown in 3D: the design model records only ${c.markerCount} assumed positions for this part.`
        : " Not shown in 3D: this part has no modelled geometry. Its sealing role is a design target."),
      h("table.spec.xp-spec", {}, h("caption.visually-hidden", {}, "Specifications"), h("tbody", {}, ...specRows)),
      h("h4.xp-insp__h", {}, "Function"),
      h("p.xp-insp__fn", {}, forReader(c.function)),
      note ?h("p.xp-insp__note", {}, note) : null,
      h("div.xp-insp__actions", {},
        c.hasGeometry && mode === "ready" ? h("button.btn.btn--sm.xp-frame", { type: "button", "data-frame": "" }, "Focus in 3D") : null,
        c.lab.length ? h("button.btn.btn--sm.xp-tolab", { type: "button", "data-lab": c.lab[0] }, "Analyse in Engineering Lab") : null));
  }

  // ------------------------------------------------------------------ selection (one path for list, 3D and store)
  let applying = false;
  function choose(id, { frame = false, from = "store" } = {}) {
    const c = id ? cat.byId.get(id) : null;
    applying = true;
    try {
      for (const [oid, o] of options) o.setAttribute("aria-selected", String(oid === (c?.id ?? null)));
      if (!c || !c.hasGeometry) { ui.isolate = false; view?.setIsolate(false); }
      // R02: a part chosen in the list or picked in 3D is highlighted and framed by its bounds; parts without
      // geometry only update the inspector (no camera move).
      const focus = (frame || from === "list" || from === "pick") && !!c?.hasGeometry;
      showNotice(c && !c.hasGeometry ? `${c.name} is not modelled in 3D.` : "");   // before select: a reveal prompt may follow
      view?.select(c?.id ?? null, { frame: focus });                 // the reveal prompt follows the view's "focused" event
      if (view && focus) ui.view = "component";                       // framed on the part: no preset is current
      renderInspector(c);
      if (c && from !== "store") showTab("insp");
      updateDims(c?.id ?? null);
      if (from !== "store") store.set("product", { selectedComponentId: c ? c.id : null });
      syncToolbar();
    } finally { applying = false; }
  }
  function focusPart(id) {
    const c = cat.byId.get(id); if (!view || !c?.hasGeometry) return;
    view.select(id, { frame: true }); ui.view = "component"; syncToolbar();
  }
  // Obstructed part: offer a reveal (X-ray or isolate) instead of silently changing the view.
  function checkHidden(c) {
    if (!view || !c?.hasGeometry || ui.isolate) return;
    const vis = view.focusVisibility ?? view.visibility(c.id);       // share of sample rays reaching the part from the framed pose
    if (vis > 0.2) return;
    const act = (label, fn) => { const b = h("button.btn.btn--sm", { type: "button" }, label); b.addEventListener("click", () => { fn(); showNotice(""); view.select(c.id, { frame: true }); syncToolbar(); }); return b; };
    const acts = [];
    if (!ui.xray) acts.push(act("X-ray", () => { ui.xray = true; view.setXray(true); }));
    if (!ui.internals && c.layer < 6) acts.push(act("Hide outer layers", () => { ui.internals = true; view.setInternals(true); }));
    acts.push(act("Isolate", () => { ui.isolate = view.setIsolate(true); }));
    showNotice(`${c.name} is ${ui.xray || ui.internals ? "still " : ""}hidden behind other parts.`, acts);
  }
  const unsub = store.subscribe((s, slice, prev) => {
    if (slice === "engineering" && s.engineering.whatIf !== prev.whatIf) return syncStatus();
    if (slice !== "product" || applying) return;
    // A selection made elsewhere (the Engineering Lab's "Show in Product Explorer") is framed like a list choice.
    if (s.product.selectedComponentId !== prev.selectedComponentId) { choose(s.product.selectedComponentId, { frame: true }); if (s.product.selectedComponentId) showTab("insp"); }
    if (s.product.ledState !== prev.ledState) { view?.setLed(s.product.ledState); setRadio("led", s.product.ledState); syncStatus(); }
  });

  // ------------------------------------------------------------------ toolbar actions
  const onToolClick = (e) => {
    const b = e.target.closest("button[data-tool]"); if (!b || !view) return;
    const k = b.dataset.tool;
    if (k === "reset") return resetAll();
    if (k === "fullscreen") return toggleFull();
    if (k === "isolate") { ui.isolate = view.setIsolate(!ui.isolate); showNotice(""); }
    else if (k === "explode") {
      const on = !(ui.explodeAmount > 0);
      ui.explodeAmount = on ? 1 : 0; view.setExplode(on); ui.view = on ? "exploded" : "overview";
    } else {
      ui[k] = !ui[k];
      if (k === "xray") view.setXray(ui.xray);
      if (k === "internals") view.setInternals(ui.internals);
      if (k === "kit") { view.setKit(ui.kit); if (ui.kit && !selected()) { ui.view = "rear"; view.view("rear"); } }
    }
    updateDims();
    syncToolbar();
  };
  amount.addEventListener("input", () => {
    if (!view) return;
    ui.explodeAmount = Number(amount.value) / 100;
    view.setExplodeAmount(ui.explodeAmount);                         // direct, no camera move: the user is adjusting
    syncToolbar();
  });

  // ------------------------------------------------------------------ dimensions (R07)
  // Source of every label: the registry nominal body, the registry-geometry envelopes (Calculated) or the
  // selected part's modelled envelope. The view draws the matching 3D box edges; labels never come from the mesh.
  function dimsTarget(id) {
    const c = cat.byId.get(id);
    if (c?.hasGeometry && c.envelope) return { kind: "part", id: c.id, mm: c.envelope.size, label: `${c.name}: modelled envelope` };
    if (c) return null;                                              // part without geometry: no dimensions are invented
    if (ui.kit) return { kind: "mounted", mm: P.mountedEnvelope.size, label: "Mounted assembly: modelled envelope (registry geometry, calculated)" };
    return { kind: "body", mm: P.nominalBodyMm, label: "Product body: nominal design dimensions" };
  }
  function updateDims(id = selected()) {
    const t = ui.dims && view && mode === "ready" ? dimsTarget(id) : null;
    view?.setDimensions(t, dimsLayer);
    dimsLayer.hidden = !t;
    dimsNote.hidden = !ui.dims || mode !== "ready";
    dimsNote.textContent = !ui.dims ? "" : t ? t.label : "No dimensions: this part is not modelled in 3D.";
    dimsCap.hidden = dimsNote.hidden; dimsCap.textContent = dimsNote.textContent;
  }

  // ------------------------------------------------------------------ expanded inspection (R09): same canvas, same renderer
  // An in-page overlay that fills the window (no Fullscreen API: embedded and kiosk browsers grant and drop it
  // unpredictably). Exit with the same button or Esc; the page returns to where it was.
  let returnY = 0;
  function toggleFull() {
    if (isFull()) return exitFull();
    returnY = scrollY;
    expand(true);
  }
  function expand(on) { root.toggleAttribute("data-expanded", on); document.documentElement.toggleAttribute("data-xp-expanded", on); afterFull(); }
  function exitFull() {
    if (document.fullscreenElement === root) document.exitFullscreen();
    expand(false);
  }
  function afterFull() {
    syncToolbar();
    if (!isFull()) requestAnimationFrame(() => scrollTo({ top: returnY, behavior: "instant" }));
    lease?.host?.invalidate();
  }
  const onFsChange = () => afterFull();
  document.addEventListener("fullscreenchange", onFsChange);
  const onExpandKey = (e) => { if (e.key === "Escape" && root.hasAttribute("data-expanded") && !view?.engaged) expand(false); };
  document.addEventListener("keydown", onExpandKey);
  const onToolChange = (e) => {
    const r = e.target; if (!view || r.type !== "radio") return;
    if (r.name === "xp-view") { ui.view = r.value; view.view(r.value); }
    if (r.name === "xp-led") store.set("product", { ledState: r.value });
    if (r.name === "xp-variant") switchVariant(r.value === "detail" ? "detail" : defaultVariant);
  };
  for (const bar of [tb, stageBar]) { bar.addEventListener("click", onToolClick); bar.addEventListener("change", onToolChange); }
  async function switchVariant(v) {
    ui.variant = v; syncStatus();
    root.setAttribute("aria-busy", "true");
    try { await view.setVariant(v); } catch (e) { reportError?.("Explorer model switch failed; the previous model stays.", e); ui.variant = view.variant; }
    finally { root.removeAttribute("aria-busy"); setRadio("variant", ui.variant === "detail" ? "detail" : "balanced"); syncStatus(); }
  }
  function resetAll() {
    Object.assign(ui, { explodeAmount: 0, xray: false, internals: false, kit: false, isolate: false, dims: false, view: "overview" });
    view?.reset();
    updateDims();
    store.set("product", { selectedComponentId: null, ledState: "off" });
    choose(null);
    search.value = ""; filter();
    if (view && view.variant !== defaultVariant) switchVariant(defaultVariant);
    syncToolbar(); syncStatus();
  }

  // ------------------------------------------------------------------ engagement (pointer, keys)
  let down = null;
  function engage() { if (mode === "ready" && view && view.claimed) { view.engage(); stage.focus({ preventScroll: true }); } }
  engageBtn.addEventListener("click", (e) => { e.stopPropagation(); engage(); });
  doneBtn.addEventListener("click", (e) => { e.stopPropagation(); view?.disengage(); });
  loadBtn.addEventListener("click", () => start({ requested: true }));
  const onControl = (t) => !!t.closest("button, label, input, fieldset, .xp-card");
  stage.addEventListener("pointerdown", (e) => { down = onControl(e.target) ? null : { x: e.clientX, y: e.clientY }; });
  stage.addEventListener("pointerup", (e) => {
    if (!down || onControl(e.target)) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5; down = null;
    if (mode !== "ready" || !view) return;
    if (!view.engaged) { engage(); return; }
    if (!moved && e.button === 0) { const id = view.pickAt(e.clientX, e.clientY); if (id) choose(id, { from: "pick" }); }
  });
  stage.addEventListener("keydown", (e) => {
    if (!view || mode !== "ready") return;
    if (!view.engaged) { if ((e.key === "Enter" || e.key === " ") && e.target === stage) { e.preventDefault(); engage(); } return; }
    if (e.key !== "Escape" && e.target !== stage && onControl(e.target)) return;   // controls on the viewport keep their own keys
    const step = Math.PI / 36;
    const k = { ArrowLeft: [-step, 0, 1], ArrowRight: [step, 0, 1], ArrowUp: [0, step, 1], ArrowDown: [0, -step, 1], "+": [0, 0, 0.9], "=": [0, 0, 0.9], "-": [0, 0, 1 / 0.9], "_": [0, 0, 1 / 0.9] }[e.key];
    if (k) { e.preventDefault(); view.nudge(...k); }
    else if (e.key === "Escape") { e.preventDefault(); view.disengage(); stage.focus({ preventScroll: true }); }
  });
  const outside = (e) => { if (view?.engaged && !stage.contains(e.target)) view.disengage(); };
  document.addEventListener("pointerdown", outside, true);

  // ------------------------------------------------------------------ 3D lifecycle
  function onViewEvent(evt) {
    if (evt.type === "engage" || evt.type === "revoked") syncEngage();
    if (evt.type === "lost") setMode("lost");
    if (evt.type === "restored") setMode("ready");
    if (evt.type === "variant") { ui.variant = evt.variant; store.set("product", { variant: evt.variant }); syncStatus(); updateDims(); }
    if (evt.type === "focused" && evt.id === view?.settings.selected) checkHidden(cat.byId.get(evt.id));
  }
  async function start({ requested = false } = {}) {
    if (view || mode === "loading" || mode === "fallback") return;
    if (!requested && !auto()) { setMode("idle"); return; }
    const tok = ++startTok;
    setMode("loading");
    try {
      const l = await renderers.acquire();
      if (tok !== startTok) { l.release(); return; }
      if (!l.host) { setMode("fallback", l.reason); return; }
      lease = l; tier = l.host.tier;
      const [{ createExplorerView }, assets, { TIERS }] = await Promise.all([
        import("../render/explorer-view.js"), import("../render/assets.js"), import("../render/quality.js")]);
      defaultVariant = TIERS[tier]?.variant ?? "balanced";
      varSeg.querySelector('input[value="balanced"] + span').lastChild.textContent = defaultVariant === "lite" ? "Lite" : "Balanced";
      const v = await createExplorerView({ host: l.host, container: stage, ids: new Set(cat.byId.keys()),
        acquireModel: assets.acquireModel, getData: assets.getData, variant: ui.variant ?? defaultVariant,
        reducedMotion: reduced, onChange: onViewEvent });
      if (tok !== startTok) { v.destroy(); l.release(); if (lease === l) lease = null; return; }
      view = v; ui.variant = v.variant;
      v.setLed(store.get().product.ledState);
      if (selected()) v.select(selected());
      setMode("ready");
      if (visible || requested) v.show();
      renderInspector(cat.byId.get(selected()) ?? null);
      updateDims();
    } catch (e) {
      if (tok !== startTok) return;
      lease?.release(); lease = null;
      reportError?.("Product Explorer 3D view unavailable; the still stays.", e);
      setMode("fallback", "the 3D model could not be loaded");
    }
  }
  function stop() {
    ++startTok;
    clearTimeout(retainTimer); retainTimer = 0;
    view?.destroy(); view = null;
    lease?.release(); lease = null;
    if (mode !== "fallback") setMode("idle");
  }
  function onVisible(v) {
    visible = v;
    if (v) {
      clearTimeout(retainTimer); retainTimer = 0;
      if (view) view.show(); else if (mode === "idle") start();
    } else {
      view?.hide();
      if (view && !retainTimer) retainTimer = setTimeout(() => { retainTimer = 0; if (!visible) stop(); }, RETAIN_MS);
      if (mode === "loading" && !view) { /* keeps loading; shown when visible again */ }
    }
  }
  const io = new IntersectionObserver((es) => {
    const e = es.at(-1);
    if (e.intersectionRatio >= 0.15 && sectionActive) onVisible(true);
    else if (!e.isIntersecting) onVisible(false);
  }, { threshold: [0, 0.15] });

  // ------------------------------------------------------------------ M7 named-state controller (contract §25)
  // View states only (the camera presets): entering one never changes a selection, a toggle or the LED state.
  // captureView/applyView give the story's handover manager explicit capture and restoration of the Explore state.
  const VIEW_KEYS = ["view", "explodeAmount", "xray", "internals", "kit", "isolate", "dims"];
  function enterState(sid) {
    const v = /^xp-(\w+)$/.exec(sid ?? "")?.[1];
    if (!VIEWS.some(([id]) => id === v)) return false;
    ui.view = v; view?.view(v); syncToolbar();
    return true;
  }
  const captureView = () => Object.fromEntries(VIEW_KEYS.map((k) => [`xp.${k}`, ui[k]]));
  function applyView(vals) {
    for (const k of VIEW_KEYS) {
      const key = `xp.${k}`; if (!(key in vals) || ui[k] === vals[key]) continue;
      ui[k] = vals[key];
      if (!view) continue;
      if (k === "view" && ui.view !== "component") view.view(ui.view);
      else if (k === "explodeAmount") view.setExplodeAmount(ui.explodeAmount);
      else if (k === "xray") view.setXray(ui.xray);
      else if (k === "internals") view.setInternals(ui.internals);
      else if (k === "kit") view.setKit(ui.kit);
      else if (k === "isolate") ui.isolate = view.setIsolate(ui.isolate);
    }
    updateDims(); syncToolbar();
  }

  // initial render
  filter(); renderOverview(); setMode(new URLSearchParams(location.search).get("quality") === "off" ? "fallback" : "idle", "3D disabled for this page (quality setting)");
  if (mode === "idle" && !auto()) setMode("idle");
  if (selected()) choose(selected());
  const unMotion = ctx.motion?.onChange?.(() => { if (mode === "idle") setMode("idle"); });

  return {
    activate() { sectionActive = true; io.observe(stage); },
    deactivate() { sectionActive = false; io.unobserve(stage); onVisible(false); },
    dispose() {
      io.disconnect(); unsub(); unMotion?.(); stop();
      if (isFull()) exitFull();
      document.removeEventListener("fullscreenchange", onFsChange); document.removeEventListener("keydown", onExpandKey);
      document.removeEventListener("pointerdown", outside, true);
      delete el.dataset.module;
    },
    // diagnostics and tests (not a public interface)
    get view() { return view; },
    get mode() { return mode; },
    get reason() { return reason; },
    get settings() { return { ...ui }; },
    get leaseHeld() { return !!lease; },
    catalogue: cat,
    choose: (id, o) => choose(id, { from: "list", ...o }),
    start: () => start({ requested: true }),
    stop,
    // M7 controller (contract §25): enter a view state; explicit capture and restoration of the Explore view state
    enter: enterState,
    currentState: () => (VIEWS.some(([id]) => id === ui.view) ? `xp-${ui.view}` : null),
    captureView, applyView
  };
}
