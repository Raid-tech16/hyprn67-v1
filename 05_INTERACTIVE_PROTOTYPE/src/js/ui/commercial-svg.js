// SVG markup for the Commercial Portal (M6 CP2). Drawing arithmetic only: counts and amounts are engine outputs passed
// in by the section, labels are pre-formatted by the caller. No financial formula.

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const f1 = (v) => (Math.round(v * 10) / 10).toString();
const fin = (v) => typeof v === "number" && Number.isFinite(v);

/** Corridor strip: carriageway side(s) with node ticks and gateway markers, to show deployment scale.
 *  Up to MAX ticks per side are drawn individually; above that each tick stands for several nodes (stated). */
export function corridorSvg({ nodes, gateways, sides, title, scaleNote }) {
  if (!fin(nodes) || !fin(gateways) || nodes < 0) return "";
  const S = Math.max(1, Math.min(fin(sides) ? sides : 1, 2)), MAX = 60;
  const perSide = Math.ceil(nodes / S), ticks = Math.min(perSide, MAX);
  const W = 640, L = 16, R = 16, laneH = 34, T = 14, H = T + S * laneH + 30;
  const x = (i, n) => L + ((i + 0.5) / n) * (W - L - R);
  let out = "";
  for (let s = 0; s < S; s++) {
    const y = T + s * laneH + laneH / 2;
    out += `<line class="cs-rail" x1="${L}" x2="${W - R}" y1="${y}" y2="${y}"/>`;
    for (let i = 0; i < ticks; i++) out += `<line class="cs-node" x1="${f1(x(i, ticks))}" x2="${f1(x(i, ticks))}" y1="${y - 10}" y2="${y + 10}"/>`;
  }
  const yG = T + S * laneH + 8;
  for (let g = 0; g < gateways; g++) {
    const gx = x(g, Math.max(gateways, 1));
    out += `<g class="cs-gw"><line x1="${f1(gx)}" x2="${f1(gx)}" y1="${T}" y2="${yG}"/><rect x="${f1(gx - 6)}" y="${yG}" width="12" height="12"/></g>`;
  }
  return `<svg class="cg cg--corridor" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(title)}">${out}` +
    (scaleNote ? `<text class="cg-ax" x="${W - R}" y="${H - 2}" text-anchor="end">${esc(scaleNote)}</text>` : "") + `</svg>`;
}

/** Cost pathway: markers on one unit-cost scale (current estimate, favourable bound, conditional target, price). */
export function pathwaySvg({ marks, fmt, title }) {
  const ms = marks.filter((m) => fin(m.v));
  if (ms.length < 2) return "";
  const W = 640, L = 16, R = 16, H = 112, y = 52;
  const hi = Math.max(...ms.map((m) => m.v)) * 1.05, x = (v) => L + (v / hi) * (W - L - R);
  let out = `<line class="cg-axis" x1="${L}" x2="${W - R}" y1="${y}" y2="${y}"/>`;
  ms.forEach((m, i) => {
    const mx = x(m.v), up = i % 2 === 0, anchor = mx > W * 0.82 ? "end" : mx < W * 0.18 ? "start" : "middle";
    out += `<g class="cp-mk" data-mark="${esc(m.id)}"><line x1="${f1(mx)}" x2="${f1(mx)}" y1="${y - 10}" y2="${y + 10}"/><circle cx="${f1(mx)}" cy="${y}" r="5"/>` +
      `<text class="cg-lab" x="${f1(mx)}" y="${up ? y - 26 : y + 30}" text-anchor="${anchor}"${m.field ? ` data-public="${esc(m.field)}"` : ""}>${esc(fmt(m.v))}</text>` +
      `<text class="cg-ax" x="${f1(mx)}" y="${up ? y - 14 : y + 42}" text-anchor="${anchor}">${esc(m.label)}</text></g>`;
  });
  return `<svg class="cg cg--pathway" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(title)}" data-public-label="${esc(ms.map((m) => m.field).filter(Boolean).join(" "))}">${out}</svg>`;
}
