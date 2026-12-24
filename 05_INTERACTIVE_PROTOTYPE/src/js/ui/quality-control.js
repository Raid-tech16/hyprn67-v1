// Rendering-quality control in the presenter bar (M7 CP1 refinement; INTEGRATION_CONTRACTS.md §25.9). Lazy module.
//
// A labelled native select (keyboard and screen-reader accessible): Auto, Balanced, High. It changes rendering
// workload only (render/quality.js PROFILES); the narrative, text, engines and data are identical in every profile.
// The choice applies live to the shared renderer (no new WebGL context) and is kept for this tab (sessionStorage),
// like the presentation mode and the timer choice. No claim is made for hardware that has not been tested.

import { PROFILE_CHOICES, PROFILE_KEY, readProfile, resolveProfile } from "../render/quality.js";
import { h } from "./nav.js";

const LABEL = { auto: "Auto", balanced: "Balanced", high: "High" };

export function mountQualityControl({ bar, renderers }) {
  if (!bar || bar.querySelector(".pitch__quality")) return null;
  // existing presenter-bar styles only (no new stylesheet in the shell)
  const sel = h("select.btn.btn--sm.btn--ghost.pitch__quality-select", { id: "pitch-quality", "aria-describedby": "pitch-quality-now" },
    ...PROFILE_CHOICES.map((c) => h("option", { value: c }, LABEL[c])));
  const now = h("span.pitch__total.pitch__quality-now", { id: "pitch-quality-now", "aria-live": "polite" });
  const wrap = h("span.pitch__clockset.pitch__quality", {}, h("label.pitch__total", { for: "pitch-quality" }, "Rendering"), sel, now);
  const slot = bar.querySelector(".pitch__time");
  (slot ?? bar).append(wrap);
  sel.value = readProfile();
  let provider = null;
  const show = () => {
    const host = provider?.host;
    const p = host && host.state === "ready" ? host.profile : resolveProfile(sel.value, null);
    now.textContent = sel.value === "auto" ? `(${LABEL[p.name]})` : "";
  };
  renderers.provider().then((p) => { provider = p; show(); }, () => {});
  sel.addEventListener("change", () => {
    const host = provider?.host;
    if (host && host.state === "ready") host.setProfile(sel.value, { persist: true });
    else { try { sessionStorage.setItem(PROFILE_KEY, sel.value); } catch { /* storage unavailable */ } }
    show();
  });
  show();
  return { el: wrap, select: sel, destroy() { wrap.remove(); } };
}
