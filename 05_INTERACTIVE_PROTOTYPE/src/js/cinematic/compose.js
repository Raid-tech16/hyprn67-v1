// Composition rules (M7 CP1 refinement; INTEGRATION_CONTRACTS.md §25.8). Shared by every act.
//
// - Protected zones: the text zones that currently show an item (measured when a zone's visible set changes or the
//   frame resizes, never per frame), plus fixed chrome inside the story frame (the HUD band, the presenter bar, the
//   return chip). Nothing projected from 3D may cover them.
// - Annotation placement: each projected marker (a ring on a short stem above its 3D point, and a label) tries stem
//   heights and label sides in a fixed order and takes the first placement that clears every protected zone, every
//   placed marker and the frame margins. If none clears, the least-overlapping placement is used and the collision is
//   logged as an authoring error (tests fail on it). Font size, z-index and hiding are never used to "solve" overlap.
// - Camera-aware subject framing: a hold may keep the product's projected box on one side of a text zone; the
//   composition shift (frustum offset, so the camera pose itself is unchanged) is solved per viewport and eased in.
// - Overlay mask: occupied text rects in drawing-buffer pixels for the 3D overlay passes (schematic wireframe, air
//   streaks, convergence particles), which fade inside them (stage.js, SAFE_MASK).
// Every result is a function of (u, viewport, zone layout): the story stays reversible.

const MARGIN = 12;            // clearance around protected zones (px)
const EDGE = 18;              // frame margin (px)
const GAP = 28;               // subject clearance from its text zone (px)
const LIFTS = [34, 64, 96, 132, 172];
const ORDER = ["r", "l", "a", "b"];
const hits = (a, b, m = 0) => a.x < b.x + b.w + m && a.x + a.w + m > b.x && a.y < b.y + b.h + m && a.y + a.h + m > b.y;
const overlap = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

export function createComposer({ pin, layer, fixed = () => [] }) {
  let W = 1, H = 1, ox = 0, oy = 0;
  let occupied = [], chrome = [], targets = [];
  const zoneBox = new Map(), frameBox = new Map();
  const collisions = [];
  const rel = (r) => ({ x: r.left - ox, y: r.top - oy, w: r.width, h: r.height });
  const range = document.createRange();
  // the union of the rendered text lines (not the block boxes, which span the whole zone width)
  const union = (els) => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const c of els) {
      range.selectNodeContents(c);
      for (const b of range.getClientRects()) { if (!b.width || !b.height) continue; x0 = Math.min(x0, b.left); y0 = Math.min(y0, b.top); x1 = Math.max(x1, b.right); y1 = Math.max(y1, b.bottom); }
    }
    return x0 === Infinity ? null : { x: x0 - ox, y: y0 - oy, w: x1 - x0, h: y1 - y0 };
  };

  function measure() {
    const r = pin.getBoundingClientRect();
    W = r.width || 1; H = r.height || 1; ox = r.left; oy = r.top;
    zoneBox.clear(); frameBox.clear();
    for (const z of layer.querySelectorAll(".cine-zone")) zoneBox.set(z.dataset.zone, rel(z.getBoundingClientRect()));
    // the full layout box of each framed hold's text, measured with its items shown for one synchronous read (no
    // paint happens in between), so a subject is framed against the text before that text has entered
    for (const t of targets) {
      const prev = t.els.map((e) => [e.hasAttribute("data-on"), e.style.getPropertyValue("--in"), e.style.getPropertyValue("--out")]);
      for (const e of t.els) { e.setAttribute("data-on", ""); e.style.setProperty("--in", 1); e.style.setProperty("--out", 0); }
      const b = union(t.els);
      t.els.forEach((e, i) => { e.toggleAttribute("data-on", prev[i][0]); e.style.setProperty("--in", prev[i][1]); e.style.setProperty("--out", prev[i][2]); });
      if (b) frameBox.set(t.key, b);
    }
    refresh();
  }
  /** Text items whose full box frames a subject at a hold: [{ key (beat id), els }]. */
  function setTargets(list) { targets = list; }
  /** Re-measure the occupied text zones and the fixed chrome (call when a zone's visible set changes). */
  function refresh() {
    const r = pin.getBoundingClientRect(); ox = r.left; oy = r.top;
    occupied = [];
    for (const z of layer.querySelectorAll(".cine-zone")) {
      const b = union([...z.children].filter((c) => c.hasAttribute("data-on")));
      if (b) occupied.push({ zone: z.dataset.zone, ...b });
    }
    chrome = fixed().filter((e) => e && !e.hidden && e.getClientRects().length).map((e) => rel(e.getBoundingClientRect()))
      .filter((b) => b.w > 0 && b.h > 0 && b.y < H && b.y + b.h > 0);
  }
  const blocked = () => [...occupied, ...chrome];

  /**
   * Place markers. recs: [{ el, id, ringR, lw, lh }] (label sizes measured once per resize by the caller);
   * pts: projected 3D points in frame px (or null); ks: visibility 0..1. Returns the number of unresolved collisions.
   */
  function place(recs, pts, ks, u = null) {
    const B = blocked(), placed = [];
    let bad = 0;
    recs.forEach((m, i) => {
      const p = pts[i], k = ks[i];
      if (!p || !(k > 0)) { m.el.hidden = true; return; }
      m.el.hidden = false;
      let best = null, bestCost = Infinity;
      for (const lift of LIFTS) {
        for (const side of ORDER) {
          const c = candidate(p, m, lift, side);
          const rects = [c.ring, c.label];
          const outside = rects.some((r) => r.x < EDGE || r.y < EDGE || r.x + r.w > W - EDGE || r.y + r.h > H - EDGE);
          const cost = rects.reduce((s, r) => s + B.reduce((a, b) => a + (hits(r, b, MARGIN) ? 1 + overlap(r, b) : 0), 0) + placed.reduce((a, b) => a + (hits(r, b, 6) ? 1 + overlap(r, b) : 0), 0), 0) + (outside ? 1e6 : 0);
          if (cost === 0) { best = c; bestCost = 0; break; }
          if (cost < bestCost) { best = c; bestCost = cost; }
        }
        if (bestCost === 0) break;
      }
      if (bestCost > 0) { bad++; collisions.push({ u, id: m.id, cost: Math.round(bestCost) }); if (collisions.length > 200) collisions.shift(); }
      placed.push(best.ring, best.label);
      m.el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
      m.el.style.opacity = k.toFixed(3);
      m.el.style.setProperty("--lift", `${best.lift}px`);
      m.el.dataset.side = best.side;
      m.last = { ring: best.ring, label: best.label };
    });
    return bad;
  }
  function candidate(p, m, lift, side) {
    const R = m.ringR, cy = p.y - lift - R;
    const ring = { x: p.x - R, y: cy - R, w: 2 * R, h: 2 * R };
    const lx = side === "r" ? p.x + R + 8 : side === "l" ? p.x - R - 8 - m.lw : p.x - m.lw / 2;
    const ly = side === "a" ? cy - R - 6 - m.lh : side === "b" ? cy + R + 6 : cy - m.lh / 2;
    return { lift, side, ring, label: { x: lx, y: ly, w: m.lw, h: m.lh } };
  }

  /**
   * Composition shift (NDC) that keeps the subject's projected box `box` ({ l, r, b, t } in NDC at shift 0) clear of
   * the text zone `frame.clear` on `frame.side` ("right", "left" or "above"). Returns { x, y } shifts to add, or null.
   */
  function solve(box, frame, key = null) {
    const z = frameBox.get(key) ?? zoneBox.get(frame.clear);
    if (!z || !box) return null;
    const nx = (px) => (px / W) * 2 - 1, ny = (py) => 1 - (py / H) * 2, ex = (EDGE / W) * 2, ey = (EDGE / H) * 2;
    if (frame.side === "right") {
      const need = nx(z.x + z.w + GAP) - box.l, room = 1 - ex - box.r;
      return { x: Math.max(0, Math.min(need, room)), y: 0, fits: need <= room };
    }
    if (frame.side === "left") {
      const need = nx(z.x - GAP) - box.r, room = -1 + ex - box.l;
      return { x: Math.min(0, Math.max(need, room)), y: 0, fits: need >= room };
    }
    if (frame.side === "above") {
      const top = ny(z.y - GAP) - box.b, room = 1 - ey - box.t;      // shift up so the box bottom clears the zone top
      return { x: 0, y: Math.max(0, Math.min(top, room)), fits: top <= room };
    }
    return null;
  }

  /** Occupied text rects (with clearance) in client CSS px, for the 3D overlay mask (the stage maps them to its canvas). */
  function mask() {
    return occupied.slice(0, 4).map((r) => ({ x0: ox + r.x - MARGIN, y0: oy + r.y - MARGIN, x1: ox + r.x + r.w + MARGIN, y1: oy + r.y + r.h + MARGIN }));
  }

  return {
    measure, refresh, place, solve, mask, setTargets,
    get size() { return { w: W, h: H }; },
    frameBox: (key) => (frameBox.has(key) ? { ...frameBox.get(key) } : null),
    get occupied() { return occupied.map((r) => ({ ...r })); },
    get chrome() { return chrome.map((r) => ({ ...r })); },
    zone: (name) => (zoneBox.has(name) ? { ...zoneBox.get(name) } : null),
    /** Logged unresolved collisions (authoring errors), newest last. */
    collisions: () => collisions.slice(),
    clearCollisions: () => { collisions.length = 0; }
  };
}
