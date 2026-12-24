// Dark to Signal (section 02): the cinematic story (M7 CP1, Arrival -> Act II; M7 CP2, Acts III and IV; M7 CP3, Acts V
// to VIII).
// CP2: figures, scenario readouts, comparison rows and subsystem callouts are filled once from StoryData's private runs
// (formatted by the Engineering Lab's rule; never written in content); the transcript carries the same values.
// CP3: the Act V to VII panels are built once from StoryData (cinematic/panels.js: the Costing section's value map and
// formatting, the TMC simulator's snapshots of the guided runs, the guided DX-01 case); the transcript carries the same.
//
// Layout gate (CSS, synchronous, so the page height never changes after load): on desktop with full motion and
// scripts, the section is the story track (--story-fr frames, reserved in layout.css) with a pinned frame; elsewhere it
// is a static composition (the transcript below is then visible). The 3D stage is an enhancement inside the live
// layout: without WebGL, with ?quality=off or below the performance budget the same track runs over the drawn road
// and the still (2D fallback). Nothing plays by itself; the presenter's → / ← move between major holds.

import { ACTS, BEATS, TEXT, STORY_NOTE, TRACK_END, MARKERS, COMPARE, DEPLOY_ORDER } from "../content/story.js";
import { createDirector } from "../cinematic/director.js";
import { h } from "../ui/nav.js";

// Development aids (never in normal or presentation use): ?dev=stage exposes the stage's inspection handle,
// ?dev=input shows the presenter-input overlay, ?dev=perf records frame-phase timings. The test harness may opt in.
const DEV = new Set((/[?&]dev=([\w,]+)/.exec(location.search)?.[1] ?? "").split(",").filter(Boolean));
const devOn = (k) => DEV.has(k) || !!globalThis.H67_TEST?.[k];

export async function create(el, ctx) {
  await loadStyles();
  const { store, router, sections, journey, presentation, renderers, reportError } = ctx;
  el.dataset.module = "story";
  el.querySelector("[data-placeholder]")?.remove();
  const card = el.querySelector(":scope > .wrap");
  card?.classList.add("story__card");

  // ---------------------------------------------------------------- DOM
  const layer = h("div.cine", { "aria-hidden": "true" });
  // conceptual markers (I.3): a stem from the 3D point, a ring, a label; placed clear of the text by compose.js
  // CP2 subsystem callouts (III.4): the same annotation, a dot instead of the "?", the catalogue's subsystem label
  const markersEl = h("div.cine-markers", { "aria-hidden": "true" },
    ...MARKERS.map((m) => h(m.sub ? "span.cine-marker.cine-marker--callout" : m.path ? "span.cine-marker.cine-marker--step" : "span.cine-marker", { hidden: true, dataset: { id: m.id } },
      h("i.cine-marker__stem"), h("i.cine-marker__ring", {}, m.sub ? "" : m.ring ?? "?"), h("span.cine-marker__l", {}, m.text ?? ""))));
  const actBtns = ACTS.map((a) => a.built
    ? h("button.story-act", { type: "button", "data-act-go": a.id, title: `Act ${a.id}: ${a.title}` }, a.id)
    : h("span.story-act.story-act--later", { "data-act": a.id, title: `Act ${a.id}: ${a.title} (in production)` }, a.id));
  actBtns.forEach((b, i) => { b.dataset.act = ACTS[i].id; });
  const beatEl = h("span.story-hud__beat", { "aria-live": "off" });
  const exploreBtn = h("button.btn.btn--sm.story-hud__explore", { type: "button", "data-story-explore": "", hidden: true });
  const hudRoot = h("nav.story-hud", { "aria-label": "Story navigation" },
    h("div.story-hud__acts", { role: "group", "aria-label": "Act index" }, h("span.story-hud__k", {}, "Acts"), ...actBtns),
    beatEl, exploreBtn,
    h("button.btn.btn--sm.btn--ghost.story-hud__skip", { type: "button", "data-story-skip": "" }, "Skip to Explore ↓"));
  const shade = h("div.story__shade", { "aria-hidden": "true" });
  const pin = h("div.story__pin", {}, shade, layer, markersEl, hudRoot);
  if (card) pin.prepend(card);
  const snaps = h("div.story__snaps", { "aria-hidden": "true" });
  for (const b of BEATS) if (!b.pass) snaps.append(h("i.story__snap", { style: `top: calc(var(--frame-h) * ${b.start + b.span - 0.25 + 0.04})` }));   // CP4: presenter stops only
  // Transcript: the whole story in reading order. Visible as the static composition; visually hidden (still read by
  // assistive technology) in the live layout, where the overlay text is aria-hidden.
  const tLines = new Map();                                                  // transcript lines that carry a filled value
  const transcript = h("ol.story__transcript", { "aria-label": "Dark to Signal, Acts I to VIII" },
    ...BEATS.map((b) => h("li.story__line", {}, h("span.story__line-id", {}, `${b.id} · ${b.label}`),
      ...TEXT.filter((t) => t.beat === b.id).map((t) => {
        const p = h(`p.story__line-t.story__line-t--${t.role}`, {}, t.pre ? `${t.pre}: ` : "", t.text, t.sub ? ` ${t.sub}` : "");
        if (t.fig || t.scenario || t.viz) { const x = h("span.story__line-v"); p.append(x); tLines.set(t.id, x); }
        return p;
      }),
      b.explore ? h("a.story__line-x", { href: `#${b.explore.section}` }, `${b.explore.label} →`) : null)));
  const note = h("p.story__evidence", {}, STORY_NOTE);
  el.append(pin, snaps, transcript, note);
  // return chip (outside the section: it is shown while the reader is elsewhere)
  const chip = { go: h("button.btn.btn--sm.story-return__go", { type: "button" }), x: h("button.btn.btn--sm.btn--ghost.story-return__x", { type: "button", "aria-label": "Dismiss: keep the section as it is" }, "×"),
    note: h("span.story-return__note", { role: "status" }) };
  chip.root = h("div.story-return", { hidden: true }, chip.go, chip.x, chip.note);
  document.body.append(chip.root);

  const director = createDirector({ el, pin, layer, markersEl, chip, store, router, sections, journey, presentation, reportError,
    hud: { root: hudRoot, acts: actBtns, beat: beatEl, explore: exploreBtn } });
  let devOverlay = null;                                                   // dev aid: ?dev=input only (lazy, never in the shell)
  if (DEV.has("input")) import("../cinematic/dev-input.js").then((m) => { devOverlay = m.mountInputOverlay(director); }).catch((e) => reportError?.("Input overlay unavailable.", e));

  // ---------------------------------------------------------------- 3D stage (enhancement; the 2D track already works)
  const s3 = { state: "idle", reason: null, lease: null, data: null, ctl: null, error: null, held: false, detail: null };
  let unProfile = null;
  async function start3d() {
    if (s3.state !== "idle" || !director.on || s3.held) return;
    const ctl = (s3.ctl = new AbortController()), gone = () => ctl.signal.aborted;   // stop3d() aborts this load
    s3.state = "loading";
    try {
      const { qualityOverride, TIERS } = await import("../render/quality.js");
      if (gone()) return;
      if (qualityOverride() === "off") return fallback("forced fallback (?quality=off)");
      const lease = await renderers.acquire();
      if (gone()) { lease.release?.(); return; }
      if (!lease.host) return fallback(lease.reason);
      s3.lease = lease;
      const host = lease.host;
      if (host.stats().probe?.result === "fallback") return fallback("shared renderer below the frame-time budget (hero probe)");
      const [{ createStoryStage }, { createTimeline }, assets, T, E] = await Promise.all([
        import("../cinematic/stage.js"), import("../cinematic/timeline.js"),
        import("../render/assets.js"), import("../tmc/scenarios.js"), import("../integration/engineering.js"), prepare()]);
      if (gone()) return;
      const laneOffset = E.INPUTS.lane_offset_m.default;
      const corridor = { nodes: T.NODES, gateway: T.GATEWAY, cameras: T.CAMERAS, direction: T.SCENARIOS.impact.config.trafficDirection, laneOffsetM: laneOffset };
      // rendering profile (quality.js): only workload changes (particle and streak counts); never narrative content
      const detail = host.profile?.detail ?? 1;
      const stage = await createStoryStage({ host, journey, acquireModel: assets.acquireModel, getData: assets.getData, variant: TIERS[host.tier]?.variant ?? "balanced",
        corridor, laneOffset, nodeId: "N-006", scales: s3.data.energyScales(), signal: ctl.signal, detail, dev: devOn("stage"), perf: devOn("perf"),
        groups: s3.data.catalogue(), scenarioScales: { monsoon: s3.data.energyScales("monsoon"), slipstream: s3.data.energyScales("slipstream") },
        ops: s3.data.ops, service: s3.data.service(), deployOrder: DEPLOY_ORDER });
      if (gone()) { stage.destroy(); return; }
      const timeline = createTimeline({ nx: stage.nodeX, ax: stage.axis, laneOffset, centre: stage.centre, match: stage.match, local: stage.local, poses: stage.poses, xOf: stage.xOf });
      director.attach(stage, timeline);
      s3.state = "live"; s3.detail = detail;
      // a profile change that alters the story's workload rebuilds the stage on the next frame (state is a function of u)
      unProfile?.(); unProfile = host.onProfile?.((p) => { if (s3.state === "live" && p.detail !== s3.detail) { stop3d(); near(); } }) ?? null;
    } catch (e) {
      if (gone() || e?.name === "AbortError") return;                // stop3d() already reset the state
      s3.error = e; reportError?.("Story 3D stage unavailable; the 2D story stays.", e);
      fallback("load or render error");
    }
  }
  function fallback(reason) { s3.ctl = null; s3.state = "2d"; s3.reason = reason; s3.lease?.release(); s3.lease = null; director.attach(null, null); }
  /** Release every 3D resource (claim, GPU objects, model reference, lease); the 2D track keeps working. */
  function stop3d() {
    if (s3.state !== "live" && s3.state !== "loading") return;
    s3.ctl?.abort(); s3.ctl = null; unProfile?.(); unProfile = null;
    const st = director.stage; director.attach(null, null); st?.destroy();
    s3.lease?.release(); s3.lease = null; s3.state = "idle"; s3.releases++;
  }
  /** Diagnostics only (M6 T46 investigation): hold3d(true) keeps the 3D stage from being built while held. */
  function hold3d(on) { s3.held = !!on; if (on) stop3d(); else near(); }
  // CPU-only preparation at idle after load (StoryData's private runs; no lease, no GPU work), so building the stage on
  // approach is short. CP2: also under ?quality=off and in the static composition, because the story's figures, scenario
  // readouts and transcript values come from these runs (the 2D story shows the same values as the 3D story).
  let prep = null;
  const prepare = () => (prep ??= (async () => {
    const { createStoryData } = await import("../cinematic/data.js");
    const D = createStoryData(); await D.load(); s3.data = D; fillData(D);
    await fillPanels(D);
    return D;
  })());
  const idle = (f) => ("requestIdleCallback" in window ? requestIdleCallback(f, { timeout: 1200 }) : setTimeout(f, 300));
  const kick = () => idle(() => { prepare().catch((e) => { prep = null; unfilled(e); }); });

  // ---------------------------------------------------------------- CP2 data fills (exact held values only)
  const fills = { figures: 0, readouts: 0, rows: 0, callouts: 0, panels: 0, error: null };
  /** CP3: the Act V to VII panels (once; the transcript gets the same values as plain text). */
  async function fillPanels(D) {
    try {
      const { buildPanels } = await import("../cinematic/panels.js");
      const P = await buildPanels(D);
      for (const [id, p] of P) { director.text.fill(id, ...p.nodes); const x = tLines.get(id); if (x) x.textContent = ` ${p.plain}`; fills.panels++; }
      // CP5B: the Act VII pathway labels: each step's party, from the commercial content (one source)
      const Com = await import("../content/commercial.js");
      MARKERS.forEach((m, i) => {
        const p = m.path && Com.PATHWAY.find((x) => x.id === m.path);
        if (p) markersEl.children[i].querySelector(".cine-marker__l").textContent = p.actor ? Com.ACTORS.find((a) => a.id === p.actor)?.name ?? "" : p.name;
      });
    } catch (e) { fills.error = String(e?.message ?? e); reportError?.("Story panels unavailable.", e); }
    for (const t of TEXT) if (t.viz && director.text.el(t.id)?.hasAttribute("data-empty")) director.text.fill(t.id, span("cine-t__n", "Figure unavailable: the data did not load."));
    director.measure();
  }
  const span = (cls, text, data = {}) => h(`span.${cls}`, { dataset: data }, text);
  function fillData(D) {
    const cat = D.catalogue();
    for (const t of TEXT) {
      let nodes = null, plain = "";
      if (t.fig?.key === "envelope") {
        const mm = cat?.nominalBodyMm;
        if (!mm) continue;
        plain = `${mm.map((v) => (Number.isInteger(v) ? String(v) : v.toFixed(1))).join(" × ")} mm`;   // the Explorer's format
        nodes = [span("cine-t__v", ` · ${plain}`)];
        fills.figures++;
      } else if (t.fig) {
        const v = D.hold(t.fig.key, t.fig.preset);
        if (!v) continue;
        const value = D.format(t.fig.key, v, t.fig.unit);
        plain = `${t.fig.label}: ${value} (${t.fig.note})`;
        nodes = [span("cine-t__v", value, { key: t.fig.key, preset: t.fig.preset }), span("cine-t__k", t.fig.label), span("cine-t__n", t.fig.note)];
        fills.figures++;
      } else if (t.scenario && t.role === "readout") {
        const sc = D.scenario(t.scenario);
        if (!sc) continue;
        nodes = [
          span("cine-r__src", sc.label),
          span("cine-r__cond", sc.conditions),
          h("span.cine-r__net", { dataset: { sign: sc.sign, key: "E_net", preset: sc.preset } }, span("cine-r__v", sc.net), span("cine-r__k", `Net energy balance · ${sc.netStatus}`)),
          h("span.cine-r__rows", {},
            h("span.cine-r__row", { dataset: { key: "E_in" } }, span("cine-r__rk", "Harvested per day"), span("cine-r__rv", sc.harvest)),
            h("span.cine-r__row", { dataset: { key: "scen" } }, span("cine-r__rk", "Scenario deficit reserve"), span("cine-r__rv", sc.reserve))),
          balanceBar(sc),
          span("cine-r__ev", `${sc.evidenceDetail ?? sc.evidence ?? "Calculated"} for this source preset. Weather, traffic and energy visuals are illustrative.`)
        ];
        plain = `${sc.label}. ${sc.conditions}. Net energy balance ${sc.net} (${sc.netStatus}); harvested per day ${sc.harvest}; scenario deficit reserve ${sc.reserve}.`;
        fills.readouts++;
      } else if (t.scenario && t.role === "row") {
        const sc = D.scenario(t.scenario);
        if (!sc) continue;
        const max = Math.max(...COMPARE.map((p) => Math.abs(D.run(p)?.outputs.E_net ?? 0))) || 1;
        const w = (Math.abs(D.run(t.scenario).outputs.E_net) / max) * 100;
        nodes = [span("cine-row__src", sc.label), h("span.cine-row__bar", { dataset: { sign: sc.sign } }, h("i", { style: `width: ${w.toFixed(1)}%` })),
          span("cine-row__v", sc.net, { key: "E_net", preset: sc.preset, sign: sc.sign })];
        plain = `${sc.label}: net energy balance ${sc.net} (${sc.netStatus}).`;
        fills.rows++;
      }
      if (!nodes) continue;
      director.text.fill(t.id, ...nodes);
      const x = tLines.get(t.id); if (x) x.textContent = ` ${plain}`;
    }
    // subsystem callouts: the catalogue's own labels
    MARKERS.forEach((m, i) => {
      if (!m.sub) return;
      const label = cat?.subsystems.get(m.sub)?.label;
      if (!label) return;
      markersEl.children[i].querySelector(".cine-marker__l").textContent = label;
      fills.callouts++;
    });
    director.measure();
  }
  /** Illustrative balance bar: harvest and normal-mode consumption as lengths (ratios of held values; no new figure). */
  function balanceBar(sc) {
    const m = Math.max(sc.bar.harvest, sc.bar.use) || 1;
    return h("span.cine-bar", { "aria-hidden": "true", dataset: { sign: sc.sign } },
      h("span.cine-bar__row", {}, h("span.cine-bar__k", {}, "Harvest"), h("span.cine-bar__t", {}, h("i.cine-bar__h", { style: `width: ${((sc.bar.harvest / m) * 100).toFixed(1)}%` }))),
      h("span.cine-bar__row", {}, h("span.cine-bar__k", {}, "Use"), h("span.cine-bar__t", {}, h("i.cine-bar__u", { style: `width: ${((sc.bar.use / m) * 100).toFixed(1)}%` }))));
  }
  function unfilled(e) {
    fills.error = String(e?.message ?? e);
    for (const t of TEXT) if (t.fig || t.scenario || t.viz) director.text.fill(t.id, span("cine-t__n", "Figure unavailable: the engineering data did not load."));
  }
  document.readyState === "complete" ? kick() : addEventListener("load", kick, { once: true });
  // Retention by proximity (the Explorer's M4 rule, applied to the story): the stage, its lease, model reference and
  // GPU resources exist only while the reader is at or near the story. They are built in the last 30% of the Arrival
  // journey (the hero hands over at its end; before that the journey is the hero's alone, M4 T16) and released below
  // the middle of the journey or once the pin has left the screen, so elsewhere the hero (or the section on screen)
  // holds the only lease. The gap between the two bounds keeps a small movement from thrashing.
  const IN = [-0.3, TRACK_END + 0.75], OUT = [-0.5, TRACK_END + 0.95];
  s3.releases = 0;
  let rq = 0;
  function retain() {
    rq = 0;
    const q = director.u;
    if (!director.on || q <= OUT[0] || q >= OUT[1]) stop3d();
    else if (q > IN[0] && q < IN[1] && s3.state === "idle") start3d();
  }
  const near = () => { if (!rq) rq = requestAnimationFrame(retain); };   // after the director's own frame update
  addEventListener("scroll", near, { passive: true });
  const unJ = journey?.subscribe(near);
  near();

  return {
    activate() { el.dataset.active = "true"; }, deactivate() { el.dataset.active = "false"; },
    dispose() { devOverlay?.destroy(); unJ?.(); unProfile?.(); removeEventListener("scroll", near); cancelAnimationFrame(rq); s3.ctl?.abort(); director.destroy(); s3.lease?.release(); chip.root.remove(); delete el.dataset.module; },
    director,
    get stage3d() { return { ...s3, lease: !!s3.lease, ctl: !!s3.ctl }; },
    start3d, stop3d, hold3d, retention: { in: IN, out: OUT },
    /** CP2: StoryData (once loaded) and the count of filled data items (tests). */
    get data() { return s3.data; }, fills: () => ({ ...fills }), ready: () => prepare(),
    inspect: () => ({ on: director.on, u: director.u, beat: director.beat, stage: s3.state, reason: s3.reason, stats: director.stats(), stageStats: director.stage?.stats() ?? null, data: s3.data?.stats() ?? null })
  };
}

// Story styles load with the module, keeping the initial shell within its byte budget (S7).
function loadStyles() {
  const href = new URL("../../styles/story.css", import.meta.url).href;
  if ([...document.styleSheets].some((s) => s.href === href)) return Promise.resolve();
  return new Promise((resolve) => {
    const l = document.createElement("link");
    l.rel = "stylesheet"; l.href = href; l.onload = l.onerror = () => resolve();
    document.head.append(l);
  });
}
