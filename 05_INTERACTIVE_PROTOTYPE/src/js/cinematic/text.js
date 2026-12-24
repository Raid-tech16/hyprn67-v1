// Text choreography (M7 CP1; storyboard B.8 and C.3; CP1 refinement §25.8). A pure function of the scroll position u.
//
// Entrance: a line mask at the 18 degree ramp angle plus opacity over 0.06 fr (CSS reads --in). Exit: opacity plus a
// 10 px rise over 0.04 fr (--out). One zone at a time: items in a zone are authored so that the next enters as the
// previous exits. Per frame only the items whose state changed are written (two custom properties each).
// Focus (CP1 refinement): one dominant focal point. Once a beat's primary line (statement or wordmark) is fully in,
// that beat's secondary labels (energy layers) recede (data-recede); the active question is highlighted.
// The overlay is aria-hidden; the same lines are in the section's visually hidden transcript, so assistive technology
// reads the whole story regardless of the scroll position.

import { ramp } from "./track.js";

export const IN = 0.06, OUT = 0.04;
export const PRIMARY = new Set(["statement", "wordmark", "card"]);
const RECEDES = new Set(["layer"]);
const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

export function createText(layer, items) {
  const zones = new Map();
  const zone = (z) => { if (!zones.has(z)) { const el = h("div", `cine-zone cine-zone--${z}`); el.dataset.zone = z; layer.append(el); zones.set(z, el); } return zones.get(z); };
  const recs = items.map((it) => {
    const el = h("div", `cine-t cine-t--${it.role}`);
    el.dataset.id = it.id;
    if (it.energy) el.dataset.energy = it.energy;
    if (it.scenario) el.dataset.scenario = it.scenario;
    if (it.pre) el.append(h("span", "cine-t__p", it.pre));            // CP4: the closing card's wordmark line
    el.append(h("span", "cine-t__l", it.text));
    if (it.sub) el.append(h("span", "cine-t__s", it.sub));
    // CP2: data-filled items (engine figures, scenario readouts, comparison rows) get a slot, filled once from
    // StoryData (fill()); until then the slot is empty and the item says nothing it cannot support
    let slot = null;
    // CP3: "viz" panels (Acts V to VII) are filled the same way, once (cinematic/panels.js)
    if (it.fig || it.scenario || it.viz) { slot = h("span", "cine-t__x"); el.append(slot); el.dataset.empty = ""; }
    if (it.viz) el.dataset.viz = it.viz;
    zone(it.zone).append(el);
    return { it, el, slot, a: -1, x: -1, on: false, rc: false };
  });
  const byId = new Map(recs.map((r) => [r.it.id, r]));
  const questions = recs.filter((r) => r.it.role === "question");
  const primaryOf = new Map();
  for (const r of recs) if (PRIMARY.has(r.it.role) && !primaryOf.has(r.it.beat)) primaryOf.set(r.it.beat, r.it);
  let writes = 0;

  /** Apply u. Returns true when an item entered or left the screen (the composer re-measures the occupied zones). */
  function update(u) {
    let active = null, changed = false;
    for (const r of questions) if (u >= r.it.at) active = r;
    for (const r of recs) {
      const a = Math.round(ramp(u, r.it.at, r.it.at + IN) * 1000) / 1000;
      const x = Math.round(ramp(u, r.it.out, r.it.out + OUT) * 1000) / 1000;
      const on = a > 0 && x < 1;
      if (on !== r.on) { r.on = on; r.el.toggleAttribute("data-on", on); writes++; changed = true; }
      if (on && (a !== r.a || x !== r.x)) { r.el.style.setProperty("--in", a); r.el.style.setProperty("--out", x); r.a = a; r.x = x; writes++; }
      if (r.it.role === "question") r.el.toggleAttribute("data-active", r === active && on);
      if (RECEDES.has(r.it.role)) {
        const p = primaryOf.get(r.it.beat), rc = !!p && u >= p.at + IN;
        if (rc !== r.rc) { r.rc = rc; r.el.toggleAttribute("data-recede", rc); writes++; }
      }
    }
    return changed;
  }
  return {
    update,
    /** Items on screen at u (tests: one statement per zone). */
    visibleAt(u) { return recs.filter((r) => ramp(u, r.it.at, r.it.at + IN) > 0 && ramp(u, r.it.out, r.it.out + OUT) < 1).map((r) => r.it); },
    /** The overlay elements of a beat's items in a zone (composition targets). */
    els: (beat, zoneName = null) => recs.filter((r) => r.it.beat === beat && (!zoneName || r.it.zone === zoneName)).map((r) => r.el),
    get writes() { return writes; },
    /** Fill a data item's slot (nodes or text); returns false for an unknown item or an item without a slot. */
    fill(id, ...nodes) {
      const r = byId.get(id); if (!r?.slot) return false;
      r.slot.replaceChildren(...nodes); r.el.toggleAttribute("data-empty", !nodes.length);
      return true;
    },
    /** The overlay element of an item (tests and the story section). */
    el: (id) => byId.get(id)?.el ?? null,
    destroy() { for (const z of zones.values()) z.remove(); }
  };
}
