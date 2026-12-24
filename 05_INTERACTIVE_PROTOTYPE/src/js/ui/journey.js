// Journey: one visual stage shared by adjacent immersive scenes (M3 CP2 refinement C03 specimen; CP3).
//
// Principle: the scene is a function of the scroll position, not a timeline that plays. Progress p is
// 0 when the first scene sits at its anchor and 1 when the last scene does. Everything visual is
// derived from p, so scrolling back reverses it exactly, a direct link or a Presentation step lands
// on the correct state at once, and nothing ever runs by itself.
//
// - Native document scrolling; one passive scroll listener, coalesced to one update per frame.
// - Per frame: one custom property (--p, read by CSS for environment and typography) and one
//   transform on the product layer. No layout reads in the scroll path; geometry is measured only on
//   resize, font load or mode change.
// - The product starts exactly where Arrival's own image sits, then moves to its pose in the road
//   scene. The in-flow image stays in the document (alt text, caption, layout) and is only hidden
//   while the stage shows the same still in the same place.
// - Live only at 900 px and wider with full motion (data-motion="full", js/core/motion.js). Otherwise
//   the CSS shows a static storytelling composition (the finished scene, p = 1) and enabled is false.
// - CP3: the live hero (render/hero-view.js) subscribes to p and draws the model into the product's
//   rect (productRect(p)), so the still and the live model share one placement.
// - M7: the final environments replace the drawn road; the progress contract stays.

const WIDE = "(min-width: 900px)";

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);   // cubic in-out
const lerp = (a, b, t) => a + (b - a) * t;

/** End pose of the product in the road scene, as fractions of the stage (centre x, centre y, width). */
export const PRODUCT_END = Object.freeze({ cx: 0.79, cy: 0.56, w: 0.34 });

export function createJourney({ el, motion, root = document.documentElement }) {
  const stage = el.querySelector(".journey__stage");
  const product = stage?.querySelector(".stage__product");
  const anchor = el.querySelector(".arrival__media img");
  const scenes = [...el.querySelectorAll(":scope > [data-section]")];
  if (!stage || !product || !anchor || scenes.length < 2) return null;

  const gate = matchMedia(WIDE);
  const allowed = () => gate.matches && !(motion ? motion.reduced : root.dataset.motion !== "full");
  const subs = new Set();
  let on = false, start = 0, end = 1, from = null, to = null, p = -1, raf = 0;

  const navH = () => parseFloat(getComputedStyle(root).scrollPaddingTop) || 0;

  function measure() {
    on = allowed();
    if (!on) {
      el.removeAttribute("data-ready"); el.style.removeProperty("--p"); product.style.transform = ""; p = -1; from = null;
      for (const f of subs) f(null);                    // null: the live journey is off (static composition)
      return;
    }
    const y = scrollY, n = navH();
    // Whole pixels: a re-measure at a fractional scroll offset (sub-pixel layout below) must not leave the
    // journey a hair past p = 0 at the top of the page (M4 CP1-R; C03 requires exactly 0 at Arrival).
    start = Math.round(scenes[0].getBoundingClientRect().top + y - n);
    end = Math.round(scenes.at(-1).getBoundingClientRect().top + y - n);
    // Arrival's image, relative to the stage as it stands at p = 0 (stage top = first scene top).
    const a = anchor.getBoundingClientRect(), s0 = scenes[0].getBoundingClientRect();
    const W = stage.clientWidth, H = stage.clientHeight;
    from = { x: a.left, y: a.top - s0.top, w: a.width };
    const w1 = W * PRODUCT_END.w, h1 = (w1 * 9) / 16;
    to = { x: W * PRODUCT_END.cx - w1 / 2, y: H * PRODUCT_END.cy - h1 / 2, w: w1 };
    product.style.setProperty("--pw", `${from.w}px`);
    p = -1;
    update();
    el.setAttribute("data-ready", "");
  }

  function update() {
    raf = 0;
    if (!on || !from) return;
    const np = clamp01(end > start ? (scrollY - start) / (end - start) : 0);
    if (np === p) return;
    p = np;
    el.style.setProperty("--p", p.toFixed(4));
    const r = rectAt(p);
    product.style.transform = `translate3d(${r.x.toFixed(1)}px, ${r.y.toFixed(1)}px, 0) scale(${(r.w / from.w).toFixed(4)})`;
    for (const f of subs) f(p);
  }
  /** Product rect at progress q, in stage pixels (x, y, w, h; 16:9). */
  function rectAt(q) {
    const t = ease(clamp01((q - 0.04) / 0.9));
    const w = lerp(from.w, to.w, t);
    return { x: lerp(from.x, to.x, t), y: lerp(from.y, to.y, t), w, h: (w * 9) / 16 };
  }
  const onScroll = () => { if (!raf) raf = requestAnimationFrame(update); };
  const offMotion = motion?.onChange(() => measure());

  addEventListener("scroll", onScroll, { passive: true });
  const ro = new ResizeObserver(() => measure());
  [el, ...scenes, anchor].forEach((n) => ro.observe(n));
  gate.addEventListener("change", measure);
  document.fonts?.ready.then(measure);
  measure();

  return {
    get progress() { return p < 0 ? 0 : p; },
    get enabled() { return on; },
    /** The stage element and the product rect at progress q (null while off). */
    stage,
    productRect(q = p) { return on && from ? rectAt(q < 0 ? 0 : q) : null; },
    /** Called with p on every change. Returns an unsubscribe function. */
    subscribe(f) { subs.add(f); return () => subs.delete(f); },
    measure,
    destroy() {
      removeEventListener("scroll", onScroll); ro.disconnect(); gate.removeEventListener("change", measure); offMotion?.();
      cancelAnimationFrame(raf); subs.clear();
      el.removeAttribute("data-ready"); el.style.removeProperty("--p"); product.style.transform = "";
    }
  };
}
