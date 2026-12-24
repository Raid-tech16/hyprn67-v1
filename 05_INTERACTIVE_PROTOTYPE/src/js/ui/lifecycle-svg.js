// Lifecycle schematic (M6 CP3): gateway groups for DX-03. Static SVG markup, no figures beyond counts.
// The node-to-gateway grouping is an ILLUSTRATIVE even split of the engine's node and gateway counts (not a network
// design); no detailed gateway model exists, so gateways are drawn as plain squares.

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

/** Even split of n nodes over g gateways (illustrative). */
export function evenSplit(n, g) {
  if (!(n > 0) || !(g > 0)) return [];
  const base = Math.floor(n / g), extra = n % g;
  return Array.from({ length: g }, (_, i) => base + (i < extra ? 1 : 0));
}

/** Text form of the grouping, readable at any width (the SVG labels scale with the drawing). */
export function groupCaption(nodes, gateways, affected = 0) {
  const g = evenSplit(nodes, gateways), pl = (k, w) => `${k} ${w}${k === 1 ? "" : "s"}`;
  return g.length ? `${pl(nodes, "node")} split evenly over ${pl(g.length, "gateway")}; gateway ${affected + 1} serves ${pl(g[affected], "node")}` : "";
}

/** state: gw-due | gw-swap | gw-notify | gw-restored | null; affected: index of the gateway being replaced. */
export function gatewaySvg({ nodes, gateways, affected = 0, state = null }) {
  const groups = evenSplit(nodes, gateways), G = groups.length;
  if (!G) return "";
  const W = 640, L = 12, R = 12, H = 92, y = 40, seg = (W - L - R) / G;
  let out = `<line class="lg-rail" x1="${L}" x2="${W - R}" y1="${y}" y2="${y}"/>`;
  groups.forEach((count, i) => {
    const x0 = L + i * seg, cx = x0 + seg / 2, hit = i === affected && state;
    const ticks = Math.min(count, Math.max(2, Math.floor(seg / 7)));
    out += `<g class="lg-group${hit ? " is-affected" : ""}" data-gw="${i}">`;
    for (let k = 0; k < ticks; k++) { const x = x0 + 6 + (k + 0.5) * (seg - 12) / ticks; out += `<line class="lg-node" x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${y - 8}" y2="${y + 8}"/>`; }
    out += `<rect class="lg-gw${hit && state === "gw-swap" ? " is-swap" : ""}${hit && (state === "gw-notify" || state === "gw-restored") ? " is-new" : ""}" x="${(cx - 7).toFixed(1)}" y="${y + 16}" width="14" height="14"/>`;
    out += `<text class="lg-t" x="${cx.toFixed(1)}" y="${y + 46}" text-anchor="middle">${G <= 8 || hit ? esc(`GW ${i + 1} · ${count}`) : ""}</text>`;
    if (i > 0) out += `<line class="lg-sep" x1="${x0.toFixed(1)}" x2="${x0.toFixed(1)}" y1="${y - 18}" y2="${y + 12}"/>`;
    out += "</g>";
  });
  const title = `Illustrative grouping: ${groupCaption(nodes, gateways, affected)}`;
  return `<svg class="lg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(title)}">${out}</svg>`;
}
