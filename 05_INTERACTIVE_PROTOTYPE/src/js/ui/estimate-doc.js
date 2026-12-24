// Indicative Deployment Estimate (M6 CP2, Director D10): one self-contained HTML document built from the shared public
// projection only. Inline styles, no external request, no script beyond a print button, no hidden data. Aggregate
// figures only (D2, D12): no component, BOM-line, supplier-rate or per-event replacement amount can appear, because
// none is in the projection it reads.

import { rm, rmTotal, num, ratioPct, DASH } from "../core/format.js";
import { ESTIMATE } from "../content/commercial.js";
import { CASE_LABEL } from "../integration/finance-inputs.js";

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const fin = (v) => typeof v === "number" && Number.isFinite(v);

/** Short reference for the configuration (FNV-1a of the input key; identifies the inputs, reveals nothing). */
export function estimateRef(key) {
  let h = 0x811c9dc5;
  for (const ch of String(key ?? "")) { h ^= ch.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; }
  return `IDE-${h.toString(36).toUpperCase().padStart(7, "0")}`;
}
export const estimateFilename = (ref) => `HYPRN-67_Indicative_Deployment_Estimate_${ref}.html`;

/** P: a ready (full) public projection. Returns the HTML document as a string. */
export function estimateHtml(P, { key, generatedAt = new Date() } = {}) {
  const D = P.deployment, L = P.lifecycle, U = P.unit, band = P.decision?.bands?.concessionaire ?? null;
  const ref = estimateRef(key), when = generatedAt.toISOString().slice(0, 16).replace("T", " ") + " UTC";
  const row = (k, v, note = "", pub = "") => `<tr><th scope="row">${esc(k)}</th><td class="n"${pub ? ` data-public="${pub}"` : ""}>${esc(v)}</td>${note !== null ? `<td class="s">${esc(note)}</td>` : ""}</tr>`;
  const cfg = [
    row("Deployment case", CASE_LABEL[D.case_id] ?? D.case_id, ""),
    D.case_id === "corridor_example" ? row("Corridor length", fin(D.length_km) ? `${num(D.length_km, 2)} km` : DASH, "") : "",
    D.case_id === "corridor_example" ? row("Node spacing", fin(D.spacing_m) ? `${num(D.spacing_m, 0)} m` : DASH, "") : "",
    D.case_id === "corridor_example" ? row("Carriageway sides equipped", num(D.sides, 0), "") : "",
    row("Nodes", num(D.nodes, 0), D.rules?.node_basis ?? ""),
    row("Gateways", num(D.gateways, 0), D.rules?.gateway_basis ?? ""),
    row("Study period", `${num(L.years, 0)} years`, ""),
    row("Real discount rate", ratioPct(L.discount_rate, 1), "")
  ].join("");
  const capex = [
    row("Equipment unit price", rm(U.price), "Target selling price, not market-validated", "unit.price"),   // authorised public figure location
    row("Deployment CAPEX", rmTotal(D.capex_total), "Excludes contingency"),
    row("CAPEX per node", rm(D.capex_per_node, 0), ""),
    ...D.capex_with_contingency.map((c) => row(`CAPEX with ${ratioPct(c.allowance, 0)} contingency sensitivity`, rmTotal(c.total), "Sensitivity on the provisional cost lines, not a standard allowance"))
  ].join("");
  const lcc = [
    row("Annual operating cost", rmTotal(L.opex_annual), ""),
    row("Life-cycle cost (present value)", rmTotal(L.lcc_pv), `${num(L.years, 0)} years, real terms`),
    row("Life-cycle cost per node (present value)", rmTotal(L.lcc_per_node), ""),
    row("Equivalent annual cost per node", rmTotal(L.eac_per_node_year), ""),
    row("Undiscounted total over the study period", rmTotal(L.undiscounted_total), "")
  ].join("");
  const C = L.composition_undiscounted;
  const comp = [row("CAPEX", rmTotal(C.capex), null), row("Operation, maintenance and replacement", rmTotal(C.operation_and_replacement), null), row("End of life (net of residual value)", rmTotal(C.end_of_life), null)].join("");
  const repl = P.replacements.map((r) => `<tr><th scope="row">${esc(r.label)}</th><td>${num(r.interval_years, 0)} years</td><td>${r.years.length ? r.years.map((y) => `Year ${y}`).join(", ") : "None within the study period"}</td></tr>`).join("");
  const bandRows = band ? band.rows.map((b) => `<tr><th scope="row">${esc(b.id)} (×${b.factor})</th><td class="n">${rmTotal(b.capex_total)}</td><td class="n">${rmTotal(b.opex_annual)}</td><td class="n">${rmTotal(b.lcc_pv)}</td></tr>`).join("") : "";
  const li = (a) => a.map((t) => `<li>${esc(t)}</li>`).join("");

  return `<!DOCTYPE html>
<html lang="en-MY"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(ESTIMATE.title)} · ${esc(ref)}</title>
<style>
:root{--ink:#14171a;--muted:#5b626b;--rule:#d4d7db;--accent:#b5651d;color-scheme:light}
*{box-sizing:border-box}body{margin:0;font:14px/1.5 system-ui,"Segoe UI",Arial,sans-serif;color:var(--ink);background:#fff}
main{max-width:52rem;margin:0 auto;padding:2rem 1.5rem 3rem}
h1{font-size:1.6rem;margin:.2rem 0 .4rem;letter-spacing:-.01em}h2{font-size:1rem;margin:1.8rem 0 .5rem;padding-top:.6rem;border-top:2px solid var(--ink)}
.meta{font:12px/1.4 ui-monospace,Consolas,monospace;color:var(--muted);display:flex;flex-wrap:wrap;gap:.25rem 1.5rem}
.notice{margin:1rem 0;padding:.75rem 1rem;border:2px dashed var(--accent);font-weight:600}
table{width:100%;border-collapse:collapse;margin:.25rem 0}th,td{text-align:left;vertical-align:top;padding:.35rem .75rem .35rem 0;border-bottom:1px solid var(--rule)}
th{font-weight:500}td.n{font:600 13px/1.4 ui-monospace,Consolas,monospace;white-space:nowrap;text-align:right}td.s{color:var(--muted);font-size:12px}
thead th{font:500 11px/1.3 ui-monospace,Consolas,monospace;text-transform:uppercase;letter-spacing:.06em;color:var(--muted)}
ul{margin:.25rem 0;padding-left:1.2rem}li{margin:.15rem 0}p{margin:.4rem 0}.small{font-size:12px;color:var(--muted)}
.actions{margin-top:1.5rem}button{font:inherit;padding:.45rem .9rem;border:1px solid var(--ink);background:#fff;color:var(--ink);cursor:pointer}
@media print{.actions{display:none}main{padding:0}h2{break-after:avoid}table{break-inside:avoid}@page{margin:16mm}}
</style></head>
<body><main>
<p class="meta"><span>HYPRN-67</span><span>Reference ${esc(ref)}</span><span>Generated ${esc(when)}</span><span>Cost engine ${esc(P.engine.cost)}</span></p>
<h1>${esc(ESTIMATE.title)}</h1>
<p class="notice">${esc(ESTIMATE.notice)}</p>
<h2>Deployment configuration</h2><table>${cfg}</table>
<h2>Deployment CAPEX</h2><table>${capex}</table><p class="small">${esc(ESTIMATE.capexScope)}</p>
<h2>Operating and life-cycle cost</h2><table>${lcc}</table><p class="small">${esc(ESTIMATE.opexScope)}</p>
<h2>Life-cycle cost composition (undiscounted)</h2><table>${comp}</table>
<h2>Replacement schedule</h2><table><thead><tr><th>Item</th><th>Interval</th><th>Years in the study period</th></tr></thead><tbody>${repl}</tbody></table>
<p class="small">Replacement intervals are Assumed. Replacement costs are included only within the operating and life-cycle totals.</p>
${band ? `<h2>Illustrative band</h2><table><thead><tr><th>Case</th><th>CAPEX</th><th>Annual operating cost</th><th>Life-cycle cost (PV)</th></tr></thead><tbody>${bandRows}</tbody></table><p class="small">${esc(band.basis)}. Illustrative, not a forecast.</p>` : ""}
<h2>Assumptions</h2><ul>${li(ESTIMATE.assumptions)}</ul>
<h2>Exclusions</h2><ul>${li(ESTIMATE.exclusions)}</ul>
<p class="small">${esc(P.basis?.estimate_status ?? "")}</p>
<p class="small">${esc(ESTIMATE.footer)}</p>
<p class="actions"><button type="button" onclick="window.print()">Print or save as PDF</button></p>
</main></body></html>`;
}
