// SVG chart markup for the Costing & Decision Simulator (M6 CP1). Drawing arithmetic only: every value is an
// engine output passed in by the section, and every label is pre-formatted by the caller. No financial formula.

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const f1 = (v) => (Math.round(v * 10) / 10).toString();
const fin = (v) => typeof v === "number" && Number.isFinite(v);

/** Unit cost against batch size (categorical x). pts: [{label, v}], ref: index of the reference batch. */
export function batchSvg({ pts, ref, fmt, title }) {
  const W = 560, H = 210, L = 64, R = 16, T = 18, B = 34;
  const vals = pts.map((p) => p.v).filter(fin);
  if (!vals.length) return "";
  const max = Math.max(...vals) * 1.08, min = 0;
  const x = (i) => L + (i * (W - L - R)) / Math.max(1, pts.length - 1);
  const y = (v) => T + (1 - (v - min) / (max - min)) * (H - T - B);
  const line = pts.map((p, i) => (fin(p.v) ? `${i ? "L" : "M"}${f1(x(i))} ${f1(y(p.v))}` : "")).join(" ");
  const grid = [0.25, 0.5, 0.75, 1].map((k) => `<line class="cg-grid" x1="${L}" x2="${W - R}" y1="${f1(y(max * k / 1.08))}" y2="${f1(y(max * k / 1.08))}"/>`).join("");
  const dots = pts.map((p, i) => (fin(p.v) ? `<circle class="cg-dot${i === ref ? " cg-dot--ref" : ""}" cx="${f1(x(i))}" cy="${f1(y(p.v))}" r="${i === ref ? 5 : 3}"/>` : "")).join("");
  const xl = pts.map((p, i) => `<text class="cg-ax" x="${f1(x(i))}" y="${H - 12}" text-anchor="middle">${esc(p.label)}</text>`).join("");
  const r = pts[ref];
  const refMark = r && fin(r.v) ? `<line class="cg-ref" x1="${f1(x(ref))}" x2="${f1(x(ref))}" y1="${T}" y2="${H - B}"/><text class="cg-lab" x="${f1(x(ref) + 8)}" y="${f1(Math.max(T + 12, y(r.v) - 10))}">${esc(fmt(r.v))}</text>` : "";
  const top = `<text class="cg-ax" x="${L - 8}" y="${f1(y(max / 1.08) + 4)}" text-anchor="end">${esc(fmt(max / 1.08))}</text><text class="cg-ax" x="${L - 8}" y="${f1(y(0) + 4)}" text-anchor="end">${esc(fmt(0))}</text>`;
  return `<svg class="cg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(title)}">${grid}<line class="cg-axis" x1="${L}" x2="${W - R}" y1="${f1(y(0))}" y2="${f1(y(0))}"/>${top}<path class="cg-line" d="${line}"/>${refMark}${dots}${xl}</svg>`;
}

/** Cumulative undiscounted cost by year with replacement markers (years only, no amounts). */
export function cumulativeSvg({ pts, markers, fmt, title }) {
  const W = 560, H = 200, L = 70, R = 16, T = 16, B = 30;
  const vals = pts.map((p) => p.v).filter(fin);
  if (!vals.length) return "";
  const max = Math.max(...vals) * 1.06, n = pts.length - 1 || 1;
  const x = (t) => L + (t * (W - L - R)) / n;
  const y = (v) => T + (1 - v / max) * (H - T - B);
  const area = `M${x(0)} ${f1(y(0))} ` + pts.map((p) => `L${f1(x(p.year))} ${f1(y(p.v))}`).join(" ") + ` L${f1(x(pts[pts.length - 1].year))} ${f1(y(0))} Z`;
  const line = pts.map((p, i) => `${i ? "L" : "M"}${f1(x(p.year))} ${f1(y(p.v))}`).join(" ");
  const mk = markers.map((m) => `<g class="cg-mk"><line x1="${f1(x(m.year))}" x2="${f1(x(m.year))}" y1="${T}" y2="${H - B}"/><text x="${f1(x(m.year) + 4)}" y="${T + 10}">${esc(m.label)}</text></g>`).join("");
  const xl = pts.filter((p) => p.year % (pts.length > 16 ? 5 : pts.length > 8 ? 2 : 1) === 0 || p.year === pts.length - 1)
    .map((p) => `<text class="cg-ax" x="${f1(x(p.year))}" y="${H - 10}" text-anchor="middle">${p.year}</text>`).join("");
  const last = pts[pts.length - 1];
  return `<svg class="cg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(title)}"><path class="cg-area" d="${area}"/>${mk}<path class="cg-line" d="${line}"/>` +
    `<text class="cg-ax" x="${L - 8}" y="${f1(y(last.v) + 4)}" text-anchor="end">${esc(fmt(last.v))}</text><text class="cg-ax" x="${L - 8}" y="${f1(y(0) + 4)}" text-anchor="end">${esc(fmt(0))}</text>${xl}</svg>`;
}

/** Relative influence: one bar per input, length = its range as a share of the largest (0-1), ranked. No cost figures
 *  (a single input's absolute range can reveal an individual rate or unit price; M6 D2, D12). */
export function influenceSvg({ rows, title, heading }) {
  const W = 600, rowH = 32, L = 230, R = 56, T = 22, H = T + rows.length * rowH + 8;
  if (!rows.length || !rows.every((r) => fin(r.share))) return "";
  // Input label on one line, its evidence qualifier "(…)" on a second, smaller line, so long engine labels fit.
  const lab = (s, x, y) => { const i = s.lastIndexOf(" ("); return i < 0 ? `<text class="cg-tl" x="${x}" y="${y + 4}" text-anchor="end">${esc(s)}</text>`
    : `<text class="cg-tl" x="${x}" y="${y - 2}" text-anchor="end">${esc(s.slice(0, i))}<tspan class="cg-tq" x="${x}" dy="12">${esc(s.slice(i + 1))}</tspan></text>`; };
  const bars = rows.map((r, i) => {
    const yy = T + i * rowH, w = Math.max(1, r.share * (W - L - R));
    return `<g class="cg-tr${r.flag ? " cg-tr--flag" : ""}">${lab(r.label, L - 8, yy + rowH / 2)}` +
      `<rect x="${L}" y="${yy + 8}" width="${f1(w)}" height="${rowH - 16}"/>` +
      `<text class="cg-ax" x="${f1(L + w + 6)}" y="${yy + rowH / 2 + 4}">${Math.round(r.share * 100)}</text></g>`;   // index, largest = 100; deliberately no "%"
  }).join("");
  return `<svg class="cg cg--tornado" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(title)}">` +
    `<text class="cg-ax" x="0" y="12">${esc(heading)}</text>${bars}<line class="cg-axis" x1="${L}" x2="${L}" y1="${T}" y2="${H - 4}"/></svg>`;
}
