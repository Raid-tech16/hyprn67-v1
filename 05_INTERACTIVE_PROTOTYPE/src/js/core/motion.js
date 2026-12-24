// Motion preference (M3 CP3). One switch for every motion-dependent behaviour.
//
// <html data-motion="full|reduce"> is first set by the inline head script (before first paint), from
// prefers-reduced-motion or the ?motion=reduce URL flag. This module keeps it in step with the OS
// setting, mirrors it into store.ui.reducedMotion and notifies listeners (journey, live hero).
// CSS keys every motion rule on the attribute, so the reduced path can be exercised at runtime:
// override("reduce" | "full" | null) is a test hook, not a public control.

export function createMotion({ store, root = document.documentElement }) {
  const forced = /[?&]motion=reduce\b/.test(location.search);
  const mq = matchMedia("(prefers-reduced-motion: reduce)");
  const subs = new Set();
  let override = null;

  const reduced = () => (override ? override === "reduce" : forced || mq.matches);
  function apply() {
    const r = reduced();
    const v = r ? "reduce" : "full";
    if (root.dataset.motion !== v) root.dataset.motion = v;
    store.set("ui", { reducedMotion: r });
    for (const f of subs) f(r);
  }
  mq.addEventListener("change", apply);
  apply();

  return {
    get reduced() { return reduced(); },
    /** Called with the reduced flag on every change. Returns an unsubscribe function. */
    onChange(f) { subs.add(f); return () => subs.delete(f); },
    /** Test hook: force a path ("reduce" | "full") or follow the preference again (null). */
    override(v) { override = v === "reduce" || v === "full" ? v : null; apply(); },
    destroy() { mq.removeEventListener("change", apply); subs.clear(); }
  };
}
