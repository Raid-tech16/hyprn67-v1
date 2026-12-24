// HYPRN-67 website bootstrap (M3 CP3).
// One store, one section registry, one router; CP2 adds the navigation chrome and the two modes;
// CP3 adds the motion switch and the shared 3D renderer with the live hero.
// Engines and Three.js are imported lazily, so the initial load stays light (no Three.js, no engine,
// no dataset until something asks; the live hero starts only after the page has loaded and settled).

import { createStore } from "./core/store.js";
import { createSectionRegistry } from "./core/sections.js";
import { createRouter } from "./core/router.js";
import { createNav } from "./ui/nav.js";
import { createPresentation, readSavedMode } from "./ui/presentation.js";
import { createJourney } from "./ui/journey.js";
import { createMotion } from "./core/motion.js";

const store = createStore();

// Reduced motion: follows the OS setting live (or ?motion=reduce); one switch for CSS and scripts.
const motion = createMotion({ store });

// A mode chosen earlier in this browser tab survives a reload (presenter refresh); default Explore.
store.set("ui", { mode: readSavedMode() ?? "explore" });

// Application-generated diagnostics are prefixed "[H67]" so they can be told apart from browser or
// environment messages in console audits (amendment F).
function reportError(message, err) { console.error(`[H67] ${message}`, err); }

// Site-level renderer host (M4 CP1, D1): one host for the live hero and the Product Explorer, leased by
// each and disposed by the last release. Loaded on first use only (no render module in the initial shell).
let providerP = null;
const renderers = Object.freeze({
  provider: () => (providerP ??= import("./render/host.js").then((m) => m.createHostProvider({ store, reportError }))),
  async acquire() { return (await this.provider()).acquire(); }
});

// Section loaders: one entry per section. Later milestones replace the placeholder entries.
const placeholder = () => import("./sections/placeholder.js");
const loaders = {
  arrival: () => import("./sections/arrival.js"),
  story: () => import("./sections/story.js"),         // M7 CP1 cinematic story
  explorer: () => import("./sections/explorer.js"),   // M4 CP1 (enabled after the host sub-gate passed)
  lab: () => import("./sections/lab.js"),             // M4 CP2 Engineering Lab
  costing: () => import("./sections/costing.js"),     // M6 CP1 Costing & Decision Simulator
  tmc: () => import("./sections/tmc.js"),             // M5 CP1 TMC operational foundation (no WebGL)
  commercial: () => import("./sections/commercial.js"), // M6 CP2 Commercial Portal
  lifecycle: () => import("./sections/lifecycle.js"),   // M6 CP3 Lifecycle & Customer Support
  vision: placeholder        // M7
};

const ctx = { store, reportError, renderers, motion };
const sections = createSectionRegistry({ store, loaders, ctx });
const router = createRouter({ store, sectionIds: sections.sections.map((s) => s.id) });
ctx.router = router;

const presentation = createPresentation({ store, router, sections });
const nav = createNav({ root: document.getElementById("nav-root"), sections, store, setMode: presentation.setMode, presenter: presentation.settings });

// Shared visual stage across Arrival and Dark to Signal (transition specimen); null if absent.
const journeyEl = document.querySelector("[data-journey]");
const journey = journeyEl ? createJourney({ el: journeyEl, motion }) : null;
Object.assign(ctx, { sections, presentation, journey });   // M7: the story orchestrates through these
// M7 CP1 refinement: rendering-quality select (lazy module, contract §25.9); CP4: in the index's presenter group
const qc = () => import("./ui/quality-control.js").then((m) => m.mountQualityControl({ bar: presentation.quality, renderers }), reportError);
document.readyState === "complete" ? qc() : addEventListener("load", qc, { once: true });

// ---- Live 3D hero (CP3) ----
// Starts after load and an idle moment, and only while the live journey is on (desktop, full motion).
// Any failure leaves the still in place: no WebGL, ?quality=off, software rendering, a load error or a
// failed performance probe. live.reason records why. stop() releases the model and frees the GPU.
const live = { state: "idle", reason: null, host: null, hero: null, tier: null, variant: null, error: null };
let liveCtl = null, liveWait = null, liveLease = null;
async function startLive() {
  if (!journey || live.state === "loading" || live.state === "live") return;
  const { qualityOverride, TIERS } = await import("./render/quality.js");
  const q = qualityOverride();
  if (q === "off") { Object.assign(live, { state: "still", reason: "forced fallback (?quality=off)" }); store.set("ui", { webgl: "off" }); return; }
  if (!journey.enabled) {                      // static composition: wait until the live journey is on
    liveWait ??= journey.subscribe((p) => { if (p !== null) { liveWait(); liveWait = null; startLive(); } });
    Object.assign(live, { state: "waiting", reason: "live journey off (narrow screen or reduced motion)" });
    return;
  }
  live.state = "loading"; live.reason = null;
  liveCtl = new AbortController();
  try {
    const [{ createHeroView }, assets] = await Promise.all([import("./render/hero-view.js"), import("./render/assets.js")]);
    const lease = await renderers.acquire();   // site-level host (M4 D1): shared with the Product Explorer
    if (!lease.host) { Object.assign(live, { state: "still", reason: lease.reason }); return; }
    liveLease = lease;
    const host = live.host = lease.host;
    live.tier = host.tier; live.variant = TIERS[host.tier].variant; live.models = assets.modelRefs;
    live.hero = await createHeroView({ journey, host, acquireModel: assets.acquireModel, getData: assets.getData,
      variant: live.variant, signal: liveCtl.signal, reportError });
    live.state = "live";
  } catch (e) {
    if (e?.name === "AbortError") { live.state = "idle"; liveLease?.release(); liveLease = null; live.host = null; return; }
    live.error = e; live.state = "still"; live.reason = e?.probe ? "performance probe below budget" : "load or render error";
    if (!e?.probe) reportError("Live hero unavailable; the still stays.", e);
    liveLease?.release(); liveLease = null; live.host = null;   // the host survives while the Explorer holds a lease
  }
}
function stopLive() {
  liveCtl?.abort(); liveWait?.(); liveWait = null;
  live.hero?.destroy(); live.hero = null;
  liveLease?.release(); liveLease = null; live.host = null;
  Object.assign(live, { state: "idle", reason: "stopped" });
}
live.start = startLive; live.stop = stopLive;
if (journey) {
  const idle = (f) => ("requestIdleCallback" in window ? requestIdleCallback(f, { timeout: 1200 }) : setTimeout(f, 300));
  const kick = () => idle(() => startLive());
  document.readyState === "complete" ? kick() : addEventListener("load", kick, { once: true });
}

// Active section on <html> for styling hooks; each section is marked once it has been on screen,
// which starts its short entrance (CSS; none under reduced motion). Content is never hidden first.
store.subscribe((s, slice) => { if (slice === "ui") document.documentElement.dataset.active = s.ui.activeSection ?? ""; });
document.documentElement.dataset.active = store.get().ui.activeSection ?? "";
const seenIO = new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) { e.target.dataset.seen = ""; seenIO.unobserve(e.target); }
}, { threshold: 0.08 });
sections.sections.forEach((s) => seenIO.observe(s.el));

// Debug and test handle (read-only use). Not part of the public interface.
window.H67 = Object.freeze({ store, sections, router, presentation, nav, journey, motion, live, renderers, version: "M7-CP4" });
