// TMC 3D corridor panel (M5 CP2): controls, shared-renderer lifecycle and non-WebGL fallback.
//
// The panel shows the same snapshot as the schematic and inspector (amendment E): the section calls update(s)
// from its single render point; there is no second clock, state machine or incident logic here. The render
// module (js/render/tmc-view.js, with the reusable corridor kit) loads lazily, only when the panel is on screen and
// a WebGL lease is granted. Without WebGL (or with ?quality=off) the panel says so and the schematic, panels and
// decisions remain the complete workflow. Virtual CCTV is simulated: a camera in the synthetic 3D scene.

import { h } from "../ui/nav.js";
import { glyphKind } from "../ui/tmc-schematic.js";

const AUTO_MIN_W = 900;                   // same breakpoint as the Explorer and the live journey
const RETAIN_MS = 30000;                  // view kept this long after the panel leaves the screen
const MODES = [["overview", "Overview"], ["node", "Selected node"], ["closeup", "Product close-up"], ["cctv", "CCTV camera"]];

export function createTmc3d({ ctx, corridor, onSceneMs, getSelected, reducedMotion }) {
  const stage = h("div.tmc-3d__stage", { "data-state": "idle" });
  const status = h("div.tmc-3d__status", { role: "status" });
  const cctvLbl = h("p.tmc-3d__cctv", { hidden: true });
  const loadBtn = h("button.btn.btn--sm", { type: "button", "data-act": "load-3d" }, "Load 3D corridor view");
  const modeSeg = h("div.seg.tmc-3d__modes", { role: "group", "aria-label": "3D camera" },
    ...MODES.map(([v, label]) => h("button.seg__opt", { type: "button", "data-mode": v, "aria-pressed": String(v === "overview") }, label)));
  const camSel = h("select.tmc-select", { "aria-label": "Virtual CCTV camera", "data-act": "cctv-camera" },
    ...corridor.cameras.map((c) => h("option", { value: c.id }, `${c.id} (${c.covers[0]}–${c.covers.at(-1)})`)));
  const insetIn = h("input", { type: "checkbox", checked: true, "data-act": "cctv-inset" });
  const bar = h("div.tmc-3d__bar", {}, modeSeg, h("label.tmc-3d__cam", {}, "Camera ", camSel), h("label.tmc-3d__inset", {}, insetIn, " CCTV inset"));
  stage.append(status, cctvLbl);
  const el = h("section.tmc-panel.tmc-3d", { "aria-labelledby": "tmc-3d-h" },
    h("h3.tmc-panel__h", { id: "tmc-3d-h" }, "3D corridor view ", h("span.tmc-badge", {}, "Simulated")),
    bar, stage,
    h("p.tmc-note", {}, "Illustrative 3D corridor (median-barrier installation, an assumption): node spacing is compressed; road layout, lighting and traffic are illustrative and not to scale. ",
      "Pins above the nodes show the TMC's view (as in the schematic); lights on the rail show each node's local state. Markers are enlarged for legibility; the product close-up shows the frozen product model at its true dimensions. ",
      "Virtual CCTV is a camera in this synthetic scene, not a real feed. Impacts and responses are scripted illustrations, not crash or hardware simulations."));

  let lease = null, view = null, state = "idle", reason = null, token = 0, visible = false, active = false, retain = 0, wanted = false;
  let mode = "overview", camPinned = false, last = null, info = null;
  const autoOk = () => !reducedMotion() && innerWidth >= AUTO_MIN_W;

  function setState(v, msg = "") {
    state = v; stage.dataset.state = v;
    status.replaceChildren(...(v === "idle" && !autoOk() ? [h("p", {}, "The 3D view is not loaded automatically on narrow screens or with reduced motion."), loadBtn]
      : v === "loading" ? [h("p", {}, "Loading the 3D corridor view…")]
      : v === "fallback" ? [h("p", {}, h("strong", {}, "3D view unavailable"), `: ${msg}. `, "The schematic, panels and decisions remain the complete workflow; virtual CCTV is not shown.")]
      : v === "lost" ? [h("p", {}, "The graphics context was lost. The 3D view resumes when it is restored; the schematic stays current.")]
      : v === "error" ? [h("p", {}, `3D view failed to load (${msg}). The schematic remains the complete workflow.`)]
      : []));
    syncBar();
  }
  function syncBar() {
    const live = state === "ready";
    for (const b of modeSeg.children) { b.setAttribute("aria-pressed", String(b.dataset.mode === mode)); b.disabled = !live; }
    camSel.disabled = !live; insetIn.disabled = !live || mode === "cctv";
    const i = info;
    cctvLbl.hidden = !live || !i || !(i.inset || mode === "cctv");
    if (!cctvLbl.hidden) cctvLbl.textContent = mode === "cctv" ? `Virtual CCTV ${camSel.value} · simulated` : `${camSel.value} · simulated · ${i.cctvHz} Hz`;
    cctvLbl.title = mode === "cctv" ? "" : "Virtual CCTV inset: a camera in this synthetic scene, refreshed at a reduced rate. Not a real feed.";
    if (live && i && i.insetRequested && !i.inset && mode !== "cctv" && i.cctvState === "paused") { cctvLbl.hidden = false; cctvLbl.textContent = "CCTV inset paused (performance budget)"; }
  }

  async function start() {
    if (lease || state === "loading") return;
    const my = ++token;
    setState("loading");
    try {
      const l = await ctx.renderers.acquire();
      if (my !== token) { l.release(); return; }
      if (!l.host) { lease = l; reason = l.reason; setState("fallback", l.reason); return; }
      lease = l;
      const [mod, assets] = await Promise.all([import("../render/tmc-view.js"), import("../render/assets.js")]);
      if (my !== token) return;
      view = mod.createTmcView({ host: l.host, container: stage, corridor, onSceneMs, classify: glyphKind, acquireModel: assets.acquireModel, reducedMotion,
        onChange: (i) => { info = i; if (i.lost && state === "ready") setState("lost"); else if (!i.lost && state === "lost") setState("ready"); else syncBar(); } });
      setState("ready");
      if (last) view.update(last.s, { selectedNode: last.sel });
      applyCamera();
      if (visible && active) view.show();
    } catch (e) {
      if (my !== token) return;
      reason = String(e?.message ?? e); setState("error", reason); ctx.reportError?.(e);
    }
  }
  function stop() {
    token++; clearTimeout(retain); retain = 0;
    view?.destroy(); view = null; info = null;
    lease?.release(); lease = null;
    if (state !== "fallback") setState("idle");
  }
  function refresh() {
    const on = visible && active;
    if (on) { clearTimeout(retain); retain = 0; if (!view && state !== "fallback" && (wanted || autoOk())) start(); else view?.show(); }
    else if (view) { view.hide(); if (!retain) retain = setTimeout(() => { retain = 0; if (!(visible && active)) stop(); }, RETAIN_MS); }
  }
  const io = new IntersectionObserver((es) => { visible = es.at(-1).isIntersecting; refresh(); }, { threshold: 0.15 });
  io.observe(stage);

  // camera follows the selected node's coverage unless the operator picked a camera
  const coverCam = (id) => corridor.cameras.find((c) => c.covers.includes(id))?.id ?? corridor.cameras[0].id;
  function applyCamera() {
    if (!view) return;
    const sel = getSelected();
    if (!camPinned && sel) camSel.value = coverCam(sel);
    view.setCamera({ mode, node: sel, camera: camSel.value });
  }
  modeSeg.addEventListener("click", (e) => { const b = e.target.closest("[data-mode]"); if (!b || b.disabled) return; mode = b.dataset.mode; applyCamera(); syncBar(); });
  camSel.addEventListener("change", () => { camPinned = true; applyCamera(); syncBar(); });
  insetIn.addEventListener("change", () => { view?.setInset(insetIn.checked); syncBar(); });
  loadBtn.addEventListener("click", () => { wanted = true; start(); });

  setState("idle");
  let lastSel;
  return {
    el,
    /** From the section's single render point: the same snapshot the schematic and inspector use. */
    update(s, sel) {
      last = { s, sel };
      if (!view) return;
      if (sel !== lastSel) { lastSel = sel; applyCamera(); }
      view.update(s, { selectedNode: sel });
    },
    activate() { active = true; refresh(); },
    deactivate() { active = false; refresh(); },
    dispose() { io.disconnect(); stop(); },
    /** Tests and diagnostics only. */
    inspect: () => ({ state, reason, mode, camera: camSel.value, view, info: view?.info() ?? null, visible, active, retaining: !!retain }),
    /** False once the panel knows it cannot show 3D (no WebGL, forced fallback or load error). */
    available: () => state !== "fallback" && state !== "error",
    /** CP3: show one virtual CCTV camera full view (existing camera switch; loads the view on demand). */
    showCamera(id) {
      if (!corridor.cameras.some((c) => c.id === id)) return;
      mode = "cctv"; camSel.value = id; camPinned = true;
      if (view) applyCamera(); else { wanted = true; start(); }
      syncBar();
      el.scrollIntoView({ block: "nearest" });
    },
    load: () => { wanted = true; return start(); }
  };
}
