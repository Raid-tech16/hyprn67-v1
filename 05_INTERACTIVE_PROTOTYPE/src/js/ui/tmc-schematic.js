// TMC corridor schematic (M5 CP1). Offline SVG, no dependency, no WebGL (Director decision D6).
// A drawing of the synthetic corridor only: schematic spacing, not to scale, not a real route. It reads the
// simulation snapshot; it never holds operational state of its own. Every node state is shown by shape and text
// (accessible name and title) as well as colour.

import { MODE_LABEL } from "../tmc/sim.js";

// The SVG namespace is taken from the HTML parser (no URL literal in site code, static check S1).
const NS = (() => { const t = document.createElement("template"); t.innerHTML = "<svg></svg>"; return t.content.firstChild.namespaceURI; })();
const W = 1200, X0 = 70, DX = 96, Y_NODE = 150, Y_CAM = 96, Y_GW = 44;
export const SVG_NS = NS;
export const xOf = (pos) => X0 + pos * DX;

function s(tag, attrs = {}, ...kids) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null && v !== false) el.setAttribute(k, v);
  for (const c of kids) if (c != null) el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return el;
}

/** Glyph kind for what the TMC knows about a node (reported mode, link, pending verification). */
export function glyphKind(n) {
  if (n.link === "offline") return "offline";
  if (n.pending) return "pending";
  if (n.maintenance && n.corridorWarning && n.reported === "maintenance") return "maintenance_warned";
  return n.reported;   // standby_day | normal_night | maintenance | emergency | propagated_warning
}
export const GLYPH_TEXT = Object.freeze({
  ...MODE_LABEL,
  pending: "Impact pending TMC verification (amber)",
  maintenance_warned: "Maintenance (amber kept); corridor warning received",
  offline: "Offline: no heartbeat (last report shown)"
});

/** One glyph, centred on 0,0. Shapes differ by state so colour is never the only cue. */
export function glyph(kind, r = 11) {
  const g = s("g", { class: `tg tg--${kind}` });
  const d = r * 1.25;
  switch (kind) {
    case "normal_night": g.append(s("circle", { r, class: "tg__fill" })); break;
    case "standby_day": g.append(s("circle", { r: r - 1, class: "tg__ring" })); break;
    case "maintenance": g.append(s("path", { d: `M0 ${-d}L${d} 0L0 ${d}L${-d} 0Z`, class: "tg__fill" })); break;
    case "maintenance_warned":
      g.append(s("circle", { r: d + 3, class: "tg__warnring" }), s("path", { d: `M0 ${-d}L${d} 0L0 ${d}L${-d} 0Z`, class: "tg__fill" }),
        s("text", { class: "tg__mark", y: 4, "text-anchor": "middle" }, "!"));
      break;
    case "pending":
      g.append(s("path", { d: `M0 ${-d}L${d} 0L0 ${d}L${-d} 0Z`, class: "tg__fill" }),
        s("text", { class: "tg__mark", y: 4, "text-anchor": "middle" }, "?"));
      break;
    case "emergency": g.append(s("path", { d: `M0 ${-d}L${d} ${d * 0.8}L${-d} ${d * 0.8}Z`, class: "tg__fill" }),
      s("text", { class: "tg__mark", y: d * 0.55, "text-anchor": "middle" }, "!"));
      break;
    case "propagated_warning": g.append(s("path", { d: `M0 ${-d}L${d} ${d * 0.8}L${-d} ${d * 0.8}Z`, class: "tg__fill tg__fill--soft" })); break;
    case "offline": g.append(s("circle", { r: r - 1, class: "tg__ring" }), s("path", { d: `M${-r * 0.6} ${-r * 0.6}L${r * 0.6} ${r * 0.6}M${r * 0.6} ${-r * 0.6}L${-r * 0.6} ${r * 0.6}`, class: "tg__x" })); break;
  }
  return g;
}

export function createSchematic({ nodes, gateway, cameras, direction = 1, onSelect }) {
  const last = xOf(nodes.length - 1);
  const svg = s("svg", { class: "tmc-map__svg", viewBox: `0 0 ${W} 262`, role: "group", "aria-label": "Corridor schematic (synthetic, not to scale)" });
  // road
  const road = s("g", { class: "tmc-map__road", "aria-hidden": "true" },
    s("rect", { x: X0 - 40, y: 172, width: last - X0 + 80, height: 64, class: "tmc-map__carriageway" }),
    s("line", { x1: X0 - 40, x2: last + 40, y1: 204, y2: 204, class: "tmc-map__lane" }),
    s("line", { x1: X0 - 40, x2: last + 40, y1: Y_NODE + 12, y2: Y_NODE + 12, class: "tmc-map__rail" }));
  const arrowX = direction > 0 ? [X0 + 20, X0 + 170] : [X0 + 170, X0 + 20];
  const dir = s("g", { class: "tmc-map__dir" },
    s("line", { x1: arrowX[0], x2: arrowX[1], y1: 222, y2: 222, "marker-end": "url(#tmc-arrow)" }),
    s("text", { x: X0 + 186, y: 226 }, `Traffic direction: N-001 ${direction > 0 ? "→" : "←"} N-${String(nodes.length).padStart(3, "0")} (synthetic)`));
  const defs = s("defs", {}, s("marker", { id: "tmc-arrow", viewBox: "0 0 10 10", refX: 8, refY: 5, markerWidth: 6, markerHeight: 6, orient: "auto" },
    s("path", { d: "M0 0L10 5L0 10Z", class: "tmc-map__arrowhead" })));
  const zones = s("g", { class: "tmc-map__zones", "aria-hidden": "true" });
  const links = s("g", { class: "tmc-map__links", "aria-hidden": "true" });
  const gwX = xOf(gateway.pos);
  const gw = s("g", { class: "tmc-map__gw", transform: `translate(${gwX} ${Y_GW})` },
    s("rect", { x: -14, y: -12, width: 28, height: 24, class: "tmc-map__gwbox" }),
    s("text", { x: 22, y: 5 }, `${gateway.id} gateway (simulated)`));
  const cams = s("g", { class: "tmc-map__cams" });
  const camEls = new Map();
  for (const c of cameras) {
    const xs = c.covers.map((id) => xOf(nodes.find((n) => n.id === id).pos));
    const cx = xOf(c.pos);
    const g = s("g", { class: "tmc-map__cam", "data-cam": c.id },
      s("path", { d: `M${cx} ${Y_CAM}L${Math.max(...xs) + 26} ${Y_NODE - 16}L${Math.min(...xs) - 26} ${Y_NODE - 16}Z`, class: "tmc-map__fov" }),
      s("rect", { x: cx - 9, y: Y_CAM - 7, width: 14, height: 10, class: "tmc-map__cambody" }),
      s("path", { d: `M${cx + 5} ${Y_CAM - 4}L${cx + 11} ${Y_CAM - 7}L${cx + 11} ${Y_CAM + 6}L${cx + 5} ${Y_CAM + 3}Z`, class: "tmc-map__camlens" }),
      s("text", { x: cx, y: Y_CAM - 13, "text-anchor": "middle", class: "tmc-map__camlbl" }, c.id),
      s("title", {}, `${c.id}: virtual CCTV position (synthetic)`));
    camEls.set(c.id, g); cams.append(g);
  }
  const nodeG = s("g", { class: "tmc-map__nodes" });
  const nodeEls = new Map();
  for (const n of nodes) {
    const x = xOf(n.pos);
    const link = s("line", { x1: gwX, y1: Y_GW + 12, x2: x, y2: Y_NODE - 14, class: "tmc-map__link" });
    links.append(link);
    const holder = s("g", { class: "tmc-map__glyph" });
    const title = s("title");
    const g = s("g", { class: "tmc-map__node", transform: `translate(${x} ${Y_NODE})`, role: "button", tabindex: "0", "data-node": n.id },
      s("circle", { r: 19, class: "tmc-map__sel" }), s("circle", { r: 19, class: "tmc-map__alert" }), holder,
      s("text", { y: -22, "text-anchor": "middle", class: "tmc-map__nlbl" }, n.id.slice(2)), title);
    const pick = () => onSelect?.(n.id);
    g.addEventListener("click", pick);
    g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } });
    nodeEls.set(n.id, { g, holder, title, link, kind: null });
    nodeG.append(g);
  }
  svg.append(defs, road, zones, links, gw, cams, nodeG, dir);

  function update(snap, { selectedNode, incidentNode, incidentCams = [] }) {
    zones.replaceChildren();
    for (const n of Object.values(snap.nodes)) {
      const e = nodeEls.get(n.id);
      const kind = glyphKind(n);
      if (kind !== e.kind) { e.holder.replaceChildren(glyph(kind)); e.kind = kind; }
      const text = `${n.id}: ${GLYPH_TEXT[kind]}${n.link === "overdue" ? ", heartbeat overdue" : ""}${n.maintenance && kind !== "maintenance" && kind !== "pending" ? ", maintenance" : ""}${n.corridorWarning && kind !== "maintenance_warned" && kind !== "propagated_warning" ? `, corridor warning from ${n.corridorWarning.from}` : ""}`;
      e.title.textContent = text;
      e.g.setAttribute("aria-label", text);
      e.g.setAttribute("aria-pressed", String(n.id === selectedNode));
      e.g.classList.toggle("is-selected", n.id === selectedNode);
      e.g.classList.toggle("is-incident", n.id === incidentNode);
      e.link.setAttribute("class", `tmc-map__link tmc-map__link--${n.link}`);
      if (n.maintenance) {
        const x = xOf(n.pos);
        zones.append(s("rect", { x: x - 44, y: Y_NODE - 4, width: 88, height: 90, class: "tmc-map__zone" }),
          s("text", { x, y: 252, "text-anchor": "middle", class: "tmc-map__zonelbl" }, "Maintenance zone"));
      }
    }
    for (const [id, g] of camEls) g.classList.toggle("is-cued", incidentCams.includes(id));
  }
  return { el: svg, update };
}
