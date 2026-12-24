// Section navigation and browser history (M3 CP1; amendment C).
// - Explicit navigation (a link, the CP2 nav, keyboard stepping) pushes ONE history entry: #<section-id>.
// - Back/forward restore the section of that entry.
// - Direct links (#lab) open at that section.
// - Passive scrolling only updates store.ui.activeSection; it never touches the URL or the history.
// - M4 CP2: a navigation keeps its section aligned through late layout changes (lazy sections growing
//   after they mount) until the reader scrolls themself; see "Target hold" below.

export function createRouter({ store, sectionIds }) {
  const ids = new Set(sectionIds);
  const idFromHash = (hash = location.hash) => {
    const id = decodeURIComponent(hash.replace(/^#/, ""));
    return ids.has(id) ? id : null;
  };
  const behavior = () => (store.get().ui.reducedMotion ? "auto" : "smooth");

  // Target hold (M4 CP2). A section that mounts lazily can grow after a navigation has started (the
  // Engineering Lab builds to its full height on mount). Without a hold, a navigation computed before
  // the growth lands short of its section, and a direct link opens in the wrong section; the browser's
  // scroll anchoring does not reliably compensate. While a target is held, a layout change re-aligns
  // it: an animated scroll is re-aimed at the section's new position, otherwise the page moves by the
  // difference at once. The rule that tells the two causes apart: if the section's position in the document
  // changed, layout moved it (re-align); if it did not and the page no longer shows it, something scrolled
  // (let go: a script or the reader moved on). The hold also ends on reader input (wheel, touch, pointer,
  // keyboard) or after HOLD_MS.
  // Recovery (M5 CP1 regression correction): reader input already releases the hold, so an animated navigation that
  // ends short of its section, or is still short when the hold expires, was not interrupted by the reader (e.g. the
  // browser was starved of animation frames). It is completed with ONE instant scroll to the section's current
  // position, without a history entry or a focus change; a second shortfall releases. Recovery always aims at the
  // section currently held, so a newer navigation supersedes an older one.
  const HOLD_MS = 4000;
  let held = null, holdTimer = 0, animating = false, aimTop = 0;   // aimTop: the section's document position
  let smoothNav = false, recovered = false, recoveries = 0, aimY = 0, opening = 0;   // opening: a direct link's pending first scroll
  const pad = () => parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
  const heldEl = () => (held ? document.getElementById(held) : null);
  const offset = () => { const el = heldEl(); return el ? el.getBoundingClientRect().top - pad() : 0; };
  const docTop = () => { const el = heldEl(); return el ? el.getBoundingClientRect().top + scrollY : 0; };
  /** Re-aligns if layout moved the section; returns true if it did (or let go). */
  function followLayout() {
    if (!heldEl()) return false;
    const t = docTop(), dt = t - aimTop;
    if (Math.abs(dt) <= 2) return false;
    // M7 CP1R: page not where the hold or anchoring put it = also scrolled: let go (contract, Target hold)
    const dy = scrollY - aimY;
    if (!animating && Math.abs(dy) > 2 && Math.abs(dy - dt) > 2) { release(); return true; }
    aimTop = t;
    if (animating) heldEl().scrollIntoView({ behavior: "smooth", block: "start" });
    else { const off = offset(); if (Math.abs(off) > 2) scrollBy({ top: off, behavior: "instant" }); aimY = scrollY; }
    return true;
  }
  function hold(id, smooth) {
    held = id; animating = smooth; smoothNav = smooth; recovered = false; aimTop = docTop(); aimY = scrollY;
    clearTimeout(holdTimer); holdTimer = setTimeout(expire, HOLD_MS);
  }
  function release() { held = null; animating = false; smoothNav = false; clearTimeout(holdTimer); cancelAnimationFrame(opening); }
  /** Completes an unfinished animated navigation once; returns true if it scrolled. */
  function recover() {
    if (!held || !smoothNav || recovered) return false;
    animating = false; recovered = true; aimTop = docTop();      // current settled layout
    const off = offset();
    if (Math.abs(off) <= 2) return false;
    recoveries++;
    scrollBy({ top: off, behavior: "instant" }); aimY = scrollY;
    return true;
  }
  function expire() { recover(); release(); }
  const onScroll = () => {
    if (!held || animating || followLayout()) return;
    if (Math.abs(offset()) > 2) release();
  };
  const onScrollEnd = () => {
    if (!held) return;
    // M8: the end of an earlier instant scroll is reported a frame late. If the page has not moved since this navigation
    // began, the event is that one, not ours: keep gliding (the expiry still completes a navigation that never moves; T57 G).
    if (animating && Math.abs(scrollY - aimY) < 1 && Math.abs(offset()) > 2) return;
    if (animating) aimY = scrollY;
    animating = false;
    if (followLayout() || Math.abs(offset()) <= 2) return;
    if (!recover()) release();
  };
  const ro = typeof ResizeObserver === "function" ? new ResizeObserver(() => { if (held) followLayout(); }) : null;
  ro?.observe(document.querySelector("main") ?? document.body);
  const userInput = { capture: true, passive: true };
  // Capture phase: a key that starts a new navigation releases first, then the navigation holds again.
  for (const t of ["wheel", "touchstart", "pointerdown", "keydown"]) addEventListener(t, release, userInput);
  addEventListener("scroll", onScroll, { passive: true });
  addEventListener("scrollend", onScrollEnd);

  function scrollToSection(id, { smooth = true, focus = true } = {}) {
    const el = document.getElementById(id);
    if (!el) return false;
    const b = smooth ? behavior() : "auto";
    cancelAnimationFrame(opening);           // a newer navigation supersedes a direct link that has not scrolled yet
    el.scrollIntoView({ behavior: b, block: "start" });
    hold(id, b === "smooth");
    if (focus) {
      // Move keyboard focus to the section heading without a second scroll jump.
      const h = el.querySelector("h1, h2");
      if (h) { if (!h.hasAttribute("tabindex")) h.setAttribute("tabindex", "-1"); h.focus({ preventScroll: true }); }
    }
    return true;
  }

  // M7 CP4: a guard (Presentation Mode boundary) runs before every navigation to a section: explicit, history, deep link.
  let guard = null;
  /** Explicit navigation: one history entry, unless already on that entry. */
  function navigateTo(id, { smooth = true } = {}) {
    if (!ids.has(id)) return false;
    guard?.(id);
    if (idFromHash() !== id) history.pushState({ h67: id }, "", `#${encodeURIComponent(id)}`);
    return scrollToSection(id, { smooth });
  }

  function onClick(e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest('a[href^="#"]');
    if (!a) return;
    const id = idFromHash(a.getAttribute("href"));
    if (!id) return;                       // not a section (e.g. skip link): native behaviour
    e.preventDefault();
    navigateTo(id);
  }
  // Back/forward: restore without animation, so history traversal is predictable.
  function onPop() { const id = idFromHash(); if (id) { guard?.(id); scrollToSection(id, { smooth: false, focus: false }); } }

  // The router, not the browser's saved scroll offset, decides where back/forward land: each entry
  // restores its own section. Without this, the browser's restoration races the popstate handler.
  if ("scrollRestoration" in history) history.scrollRestoration = "manual";
  document.addEventListener("click", onClick);
  addEventListener("popstate", onPop);

  // Direct link on load: correct for any late layout change (fonts, images, lazy sections) without animation.
  // M8: if that first frame comes late, reader input or a newer navigation cancels it (it pulled the reader back; T57 E, F).
  const initial = idFromHash();
  if (initial) opening = requestAnimationFrame(() => { guard?.(initial); scrollToSection(initial, { smooth: false, focus: false }); });

  return {
    navigateTo, scrollToSection, current: () => idFromHash(), setGuard: (f) => { guard = f; },
    /** The section a navigation is still holding in place, or null (tests and diagnostics). */
    held: () => held,
    /** Number of instant-scroll recoveries so far (tests and diagnostics). */
    recoveries: () => recoveries,
    destroy() {
      document.removeEventListener("click", onClick); removeEventListener("popstate", onPop);
      for (const t of ["wheel", "touchstart", "pointerdown", "keydown"]) removeEventListener(t, release, userInput);
      removeEventListener("scroll", onScroll); removeEventListener("scrollend", onScrollEnd); ro?.disconnect(); release();
    }
  };
}
