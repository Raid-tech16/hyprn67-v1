// Section registry (M3 CP1). The DOM is the single source of section identity:
// <section data-section id data-label data-short data-kind data-owner>.
//
// Responsibilities:
//  1. Active-section indication, deterministic: the section containing the "focus line" (38 % of the
//     viewport height, below the nav) wins; if the line falls in a gap, the nearest section above it.
//     Exactly one section is active; document order breaks any tie (amendment E).
//  2. Lazy mount: a section's module is imported when it comes within one viewport.
//  3. Visibility lifecycle: activate() when on screen, deactivate() when off screen.
//     A mount that resolves after its section has left the screen is NOT activated (stale-load guard).
//
// Module contract (see INTEGRATION_CONTRACTS.md §2):
//   export async function create(el, ctx) -> { activate?(), deactivate?(), dispose?() }

const FOCUS_LINE = 0.38;

export function readSections(root = document) {
  return [...root.querySelectorAll("[data-section]")].map((el, index) => ({
    id: el.id, el, index,
    label: el.dataset.label, short: el.dataset.short || el.dataset.label,
    kind: el.dataset.kind, owner: el.dataset.owner
  }));
}

/** Pure: pick the active section id from section rects and the viewport. Exported for tests. */
export function pickActive(rects, viewportH, navH = 0) {
  if (!rects.length) return null;
  const line = navH + (viewportH - navH) * FOCUS_LINE;
  let best = null;
  for (const r of rects) {                      // rects in document order
    if (r.top <= line && r.bottom > line) return r.id;
    if (r.top <= line) best = r.id;             // nearest section starting above the line
  }
  return best ?? rects[0].id;
}

export function createSectionRegistry({ store, loaders, ctx }) {
  const sections = readSections();
  const byId = new Map(sections.map((s) => [s.id, s]));
  const inst = new Map();        // id -> { promise, instance, visible }
  const navH = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--nav-h")) * 16 || 0;

  // ---- 1. active section ----
  let raf = 0;
  const updateActive = () => {
    raf = 0;
    const rects = sections.map((s) => { const r = s.el.getBoundingClientRect(); return { id: s.id, top: r.top, bottom: r.bottom }; });
    store.set("ui", { activeSection: pickActive(rects, innerHeight, navH()) });
  };
  const schedule = () => { if (!raf) raf = requestAnimationFrame(updateActive); };
  // Ratio thresholds alone miss the focus line for a section taller than the viewport (its ratio stops
  // crossing thresholds before its top reaches the line; first seen with the built Engineering Lab, M4 CP2).
  // A passive scroll listener, coalesced to one update per frame, closes that gap.
  const activeIO = new IntersectionObserver(schedule, { threshold: [0, 0.25, 0.5, 0.75, 1] });
  sections.forEach((s) => activeIO.observe(s.el));
  addEventListener("resize", schedule, { passive: true });
  addEventListener("scroll", schedule, { passive: true });

  // ---- 2 + 3. lazy mount and visibility ----
  async function mount(s) {
    const rec = inst.get(s.id) ?? { visible: false };
    inst.set(s.id, rec);
    if (rec.promise) return rec.promise;
    const load = loaders[s.id];
    if (!load) return null;
    s.el.dataset.state = "loading";
    rec.promise = load()
      .then((mod) => mod.create(s.el, { ...ctx, section: s }))
      .then((instance) => {
        rec.instance = instance;
        s.el.dataset.state = "ready";
        if (rec.visible) instance?.activate?.();   // only if still on screen now
        return instance;
      })
      .catch((err) => {
        s.el.dataset.state = "error";
        ctx.reportError?.(`Section "${s.id}" failed to load`, err);
        return null;
      });
    return rec.promise;
  }
  const nearIO = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { mount(byId.get(e.target.id)); nearIO.unobserve(e.target); }
  }, { root: document, rootMargin: "100% 0px 100% 0px" });   // explicit root: rootMargin also applies inside frames
  const visIO = new IntersectionObserver((entries) => {
    for (const e of entries) {
      const rec = inst.get(e.target.id) ?? { visible: false };
      inst.set(e.target.id, rec);
      if (rec.visible === e.isIntersecting) continue;
      rec.visible = e.isIntersecting;
      if (!rec.instance) continue;              // not mounted yet: mount() checks rec.visible when it resolves
      if (rec.visible) rec.instance.activate?.(); else rec.instance.deactivate?.();
    }
  });
  sections.forEach((s) => { nearIO.observe(s.el); visIO.observe(s.el); });

  return {
    sections, byId,
    isVisible: (id) => !!inst.get(id)?.visible,
    instance: (id) => inst.get(id)?.instance ?? null,
    whenMounted: (id) => mount(byId.get(id)),
    refresh: schedule,
    destroy() {
      activeIO.disconnect(); nearIO.disconnect(); visIO.disconnect();
      removeEventListener("resize", schedule); removeEventListener("scroll", schedule);
      for (const rec of inst.values()) { rec.instance?.deactivate?.(); rec.instance?.dispose?.(); }
    }
  };
}
