// Engineering Lab visuals (M4 CP2): native SVG markup strings, drawn from engine results only.
// No engineering formula is evaluated here: every number shown comes from the engine's inputs or outputs.
// Geometry below is drawing arithmetic only (scales, positions, the trigonometry needed to draw an angle
// the engine already reports). Each diagram is role="img" with a text summary; the panel tables beside it
// carry the same values for assistive technology. Markup is parsed by the HTML parser, so no SVG
// namespace URL is written in site code (S1).

import { num } from "../core/format.js";

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const svg = (w, h, label, body, cls = "") =>
  `<svg class="lab-svg ${cls}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}" preserveAspectRatio="xMidYMid meet">${body}</svg>`;
const text = (x, y, s, cls = "", anchor = "start") => `<text x="${x}" y="${y}" class="${cls}" text-anchor="${anchor}">${esc(s)}</text>`;
const fin = (v) => typeof v === "number" && Number.isFinite(v);

/** Sign glyph used with colour (never colour alone). */
export const signGlyph = (v) => (!fin(v) ? "" : v > 0 ? "▲" : v < 0 ? "▼" : "●");

// ------------------------------------------------------------------ thermal pathway
/**
 * Series thermal-resistance pathway from rail to air, with the PTFE gasket as a parallel leak path.
 * Box widths are proportional to each resistance (display scaling only). Temperatures shown are the engine's
 * dT_total and dT_TEG; per-element temperature drops are not drawn because the engine does not report them.
 */
export function thermalSvg(inp, out, fmt) {
  const W = 720, H = 236, L = 92, R = W - 92, top = 76, bh = 58, gap = 6;
  const items = [
    ["Hot-side stack", "pad · base · TIM1 · contact", out.R_hot, "hot", "R_hot"],
    ["TEG", "thermoelectric module", inp.R_TEG, "teg", "R_TEG"],
    ["TIM2", "cold-side interface", inp.R_TIM2, "tim", "R_TIM2"],
    ["Heatsink", "copper fins to air", out.R_HS, "hs", "R_HS"]
  ];
  const sum = items.reduce((a, it) => a + it[2], 0);
  const minW = 64, avail = R - L - gap * (items.length + 1) - minW * items.length;
  let x = L + gap;
  const boxes = items.map(([name, sub, r, k, key]) => {
    const w = minW + avail * (r / sum);
    const b = { name, sub, r, k, key, x, w }; x += w + gap; return b;
  });
  const teg = boxes[1], hs = boxes[3];
  let s = "";
  // rail and air terminals
  s += `<rect class="lab-th__node lab-th__node--rail" x="8" y="${top}" width="${L - 16}" height="${bh}" rx="2"/>`;
  s += text(L / 2, top + 24, "Rail", "lab-svg__lbl lab-svg__lbl--inv", "middle") + text(L / 2, top + 44, fmt("T_rail", inp.T_rail, "°C"), "lab-svg__val lab-svg__val--inv", "middle");
  s += `<rect class="lab-th__node lab-th__node--air" x="${R + 8}" y="${top}" width="${W - R - 16}" height="${bh}" rx="2"/>`;
  s += text(R + (W - R) / 2, top + 24, "Air", "lab-svg__lbl", "middle") + text(R + (W - R) / 2, top + 44, fmt("T_air", inp.T_air, "°C"), "lab-svg__val", "middle");
  // heat-flow line and series elements
  s += `<line class="lab-th__flow" x1="${L - 8}" y1="${top + bh / 2}" x2="${R + 8}" y2="${top + bh / 2}"/>`;
  for (const b of boxes) {
    s += `<rect class="lab-th__el lab-th__el--${b.k}" x="${b.x}" y="${top}" width="${b.w}" height="${bh}" rx="2"/>`;
    s += text(b.x + b.w / 2, top + 20, b.name, "lab-svg__lbl", "middle");
    s += text(b.x + b.w / 2, top + 38, fmt(b.key, b.r, "K/W"), "lab-svg__val", "middle");
    if (b.w > 120) s += text(b.x + b.w / 2, top + 52, b.sub, "lab-svg__sub", "middle");
  }
  // overall difference bracket
  s += `<path class="lab-th__bracket" d="M${L - 8} 40v-8H${R + 8}v8"/>`;
  s += text(W / 2, 24, `Rail to air: ΔT ${fmt("dT_total", out.dT_total, "°C")}`, "lab-svg__lbl", "middle");
  // across the TEG
  s += `<path class="lab-th__bracket lab-th__bracket--teg" d="M${teg.x} ${top - 6}v-8H${teg.x + teg.w}v8"/>`;
  s += text(teg.x + teg.w / 2, top - 20, `Across TEG: ΔT ${fmt("dT_TEG", out.dT_TEG, "°C")}`, "lab-svg__lbl lab-svg__lbl--accent", "middle");
  // PTFE gasket: parallel leak path from the hot side to the heatsink
  const y2 = top + bh + 42, x1 = L + gap + 12, x2 = hs.x + 12;
  s += `<path class="lab-th__leak" d="M${x1} ${top + bh}V${y2}H${x2}V${top + bh}"/>`;
  s += `<rect class="lab-th__gasket" x="${(x1 + x2) / 2 - 70}" y="${y2 - 12}" width="140" height="24" rx="2"/>`;
  s += text((x1 + x2) / 2, y2 + 4, `PTFE gasket ${fmt("R_PTFE", out.R_PTFE, "K/W")}`, "lab-svg__val", "middle");
  s += text((x1 + x2) / 2, y2 + 28, inp.t_PTFE > 0 ? "Parallel leak path: not applied by the model while the gasket is present" : "No gasket (Al-to-Al short): leak path applied by the model", "lab-svg__sub", "middle");
  const label = `Thermal pathway: rail ${fmt("T_rail", inp.T_rail, "°C")} to air ${fmt("T_air", inp.T_air, "°C")}; ` +
    boxes.map((b) => `${b.name} ${fmt(b.key, b.r, "K/W")}`).join(", ") + `; temperature difference across the TEG ${fmt("dT_TEG", out.dT_TEG, "°C")}.`;
  return svg(W, H, label, s, "lab-th");
}

// ------------------------------------------------------------------ daily energy balance
/** Harvested (TEG + piezo, stacked) against consumption, and the signed net with a zero reference. */
export function balanceSvg(inp, out, fmt) {
  const W = 720, H = 196, L = 128, R = W - 150, rows = [40, 92, 144], bh = 30;
  const lo = Math.min(0, out.E_net), hi = Math.max(out.E_in, inp.E_out, out.E_net, 0) || 1;
  const X = (v) => L + ((v - lo) / (hi - lo)) * (R - L);
  const x0 = X(0);
  const bar = (y, a, b, cls) => `<rect class="${cls}" x="${Math.min(X(a), X(b))}" y="${y - bh / 2}" width="${Math.max(1, Math.abs(X(b) - X(a)))}" height="${bh}"/>`;
  let s = "";
  s += text(L - 12, rows[0] + 5, "Harvested", "lab-svg__lbl", "end") + text(L - 12, rows[1] + 5, "Consumption", "lab-svg__lbl", "end") + text(L - 12, rows[2] + 5, "Net balance", "lab-svg__lbl", "end");
  s += bar(rows[0], 0, out.E_TEG_day, "lab-bal__teg") + bar(rows[0], out.E_TEG_day, out.E_in, "lab-bal__piezo");
  s += bar(rows[1], 0, inp.E_out, "lab-bal__load");
  const neg = out.E_net < 0;
  s += bar(rows[2], 0, out.E_net, neg ? "lab-bal__net lab-bal__net--neg" : "lab-bal__net lab-bal__net--pos");
  s += text(Math.max(X(out.E_in), x0) + 8, rows[0] + 5, fmt("E_in", out.E_in, "mWh/day"), "lab-svg__val");
  s += text(X(inp.E_out) + 8, rows[1] + 5, fmt("E_out", inp.E_out, "mWh/day"), "lab-svg__val");
  // a deficit bar runs left of zero; its label sits right of the zero line, clear of the row labels
  s += text((neg ? x0 : X(out.E_net)) + 8, rows[2] + 5, `${signGlyph(out.E_net)} ${fmt("E_net", out.E_net, "mWh/day")}${neg ? " (deficit)" : ""}`,
    `lab-svg__val ${neg ? "lab-svg__val--neg" : "lab-svg__val--pos"}`);
  s += `<line class="lab-svg__zero" x1="${x0}" y1="16" x2="${x0}" y2="${H - 22}"/>` + text(x0, H - 6, "0", "lab-svg__sub", "middle");
  s += `<rect class="lab-bal__teg" x="${L}" y="4" width="10" height="10"/>` + text(L + 16, 13, "TEG (after power management)", "lab-svg__sub");
  s += `<rect class="lab-bal__piezo" x="${L + 220}" y="4" width="10" height="10"/>` + text(L + 236, 13, "Piezoelectric (fixed figure)", "lab-svg__sub");
  const label = `Daily energy: harvested ${fmt("E_in", out.E_in, "mWh/day")} (TEG ${fmt("E_TEG_day", out.E_TEG_day, "mWh/day")}, piezo ${fmt("E_piezo_day", inp.E_piezo_day, "mWh/day")}); ` +
    `consumption ${fmt("E_out", inp.E_out, "mWh/day")}; net ${fmt("E_net", out.E_net, "mWh/day")} (${neg ? "deficit" : out.E_net > 0 ? "surplus" : "break-even"}).`;
  return svg(W, H, label, s, "lab-bal");
}

// ------------------------------------------------------------------ scenario comparison
/** Net daily balance per environment preset (current system inputs applied to each), zero line marked. */
export function scenarioSvg(rows, fmt) {
  const W = 720, H = 256, T = 46, B = H - 66, L = 56, R = W - 16;   // room above and below for value labels
  const vals = rows.map((r) => r.E_net);
  const lo = Math.min(0, ...vals), hi = Math.max(0, ...vals);
  const span = hi - lo || 1, Y = (v) => T + ((hi - v) / span) * (B - T), y0 = Y(0);
  const slot = (R - L) / rows.length, bw = Math.min(84, slot * 0.56);
  let s = `<line class="lab-svg__zero" x1="${L}" y1="${y0}" x2="${R}" y2="${y0}"/>` + text(L - 6, y0 + 4, "0", "lab-svg__sub", "end");
  s += text(R, 14, "Net daily balance, mWh/day (break-even at 0)", "lab-svg__sub", "end");
  rows.forEach((r, i) => {
    const cx = L + slot * (i + 0.5), y = Y(r.E_net), neg = r.E_net < 0;
    s += `<rect class="lab-sc__bar ${neg ? "lab-sc__bar--neg" : "lab-sc__bar--pos"}${r.current ? " lab-sc__bar--cur" : ""}" x="${cx - bw / 2}" y="${Math.min(y, y0)}" width="${bw}" height="${Math.max(1, Math.abs(y - y0))}"/>`;
    s += text(cx, neg ? y + 16 : y - 6, `${signGlyph(r.E_net)} ${fmt("E_net", r.E_net, "")}`, `lab-svg__val ${neg ? "lab-svg__val--neg" : "lab-svg__val--pos"}`, "middle");
    s += text(cx, H - 24, r.label, r.current ? "lab-svg__lbl lab-svg__lbl--accent" : "lab-svg__lbl", "middle");
    if (r.current) s += text(cx, H - 8, "current", "lab-svg__sub", "middle");
  });
  const label = "Net daily energy by scenario: " + rows.map((r) => `${r.label} ${fmt("E_net", r.E_net, "mWh/day")}`).join("; ") + ".";
  return svg(W, H, label, s, "lab-sc");
}

// ------------------------------------------------------------------ optical sightline (plan view)
/**
 * Plan view of the pod beam and the driver's sightline. The lateral scale is exaggerated so that angles of a
 * few degrees are legible; every angle is labelled with its true value (inputs and the engine's sightline).
 */
export function opticalSvg(inp, out, fmt) {
  const W = 720, H = 252, x0 = 46, yR = 214, Lx = 610, yTop = 92;
  const rad = (d) => (d * Math.PI) / 180;
  const half = inp.tir_fwhm_deg / 2;
  // Lateral exaggeration chosen so the sightline and the beam axis use the drawing height; the wider beam
  // edges run beyond the frame and are clipped.
  const maxA = Math.min(80, Math.max(inp.toe_out_deg, out.sightline_deg, 0.5) * 1.6);
  const k = (yR - yTop) / (Lx * Math.tan(rad(maxA)));
  const P = (deg, len = Lx) => [x0 + len, yR - len * Math.tan(rad(Math.max(-80, Math.min(80, deg)))) * k];
  const [ax, ay] = P(inp.toe_out_deg), [ux, uy] = P(inp.toe_out_deg + half), [lx, ly] = P(inp.toe_out_deg - half);
  const [ex, ey] = P(out.sightline_deg);
  let s = `<defs><clipPath id="lab-op-clip"><rect x="0" y="${yTop - 18}" width="${W}" height="${H - yTop + 18}"/></clipPath></defs>`;
  s += `<g clip-path="url(#lab-op-clip)"><polygon class="lab-op__beam" points="${x0},${yR} ${ux},${uy} ${lx},${ly}"/></g>`;
  s += `<line class="lab-op__rail" x1="16" y1="${yR}" x2="${W - 12}" y2="${yR}"/>` + text(20, yR + 26, "Guardrail (+X, facing oncoming traffic)", "lab-svg__sub");
  s += `<line class="lab-op__axis" x1="${x0}" y1="${yR}" x2="${ax}" y2="${ay}"/>`;
  s += `<line class="lab-op__sight" x1="${x0}" y1="${yR}" x2="${ex}" y2="${ey}"/>`;
  s += `<rect class="lab-op__pod" x="${x0 - 10}" y="${yR - 10}" width="20" height="14" rx="2"/>` + text(x0 - 14, yR - 14, "Pod", "lab-svg__lbl", "end");
  s += `<circle class="lab-op__eye" cx="${ex}" cy="${ey}" r="6"/>` + text(ex, ey + 22, "Driver eye", "lab-svg__lbl", "middle");
  // legend (top left): every value at its true magnitude
  const lg = (y, sw, t, cls = "lab-svg__val") => sw + text(48, y + 4, t, cls);
  s += lg(18, `<line class="lab-op__sight" x1="16" y1="18" x2="40" y2="18"/>`, `Sightline ${fmt("sightline_deg", out.sightline_deg, "°")}: driver ${fmt("driver_dist_m", inp.driver_dist_m, "m")} ahead, ${fmt("lane_offset_m", inp.lane_offset_m, "m")} lateral`);
  s += lg(38, `<line class="lab-op__axis" x1="16" y1="38" x2="40" y2="38"/>`, `Beam axis: pod toe-out ${fmt("toe_out_deg", inp.toe_out_deg, "°")}`);
  s += lg(58, `<rect class="lab-op__beam" x="16" y="52" width="24" height="12"/>`, `TIR beam: ${fmt("tir_fwhm_deg", inp.tir_fwhm_deg, "°")} full width at half maximum`);
  s += text(48, 82, `Relative peak intensity at the eye: ${fmt("eye_candela_pct", out.eye_candela_pct, "%")}`, "lab-svg__val lab-svg__val--accent");
  s += text(W - 12, 18, "Plan view · lateral scale exaggerated", "lab-svg__sub", "end");
  s += text(W - 12, 34, "angles stated at true value", "lab-svg__sub", "end");
  const label = `Optical geometry: driver ${fmt("driver_dist_m", inp.driver_dist_m, "m")} ahead and ${fmt("lane_offset_m", inp.lane_offset_m, "m")} lateral, sightline ${fmt("sightline_deg", out.sightline_deg, "°")}; ` +
    `pod toe-out ${fmt("toe_out_deg", inp.toe_out_deg, "°")}, beam ${fmt("tir_fwhm_deg", inp.tir_fwhm_deg, "°")} FWHM; relative intensity at the eye ${fmt("eye_candela_pct", out.eye_candela_pct, "%")}.`;
  return svg(W, H, label, s, "lab-op");
}

export { num };
