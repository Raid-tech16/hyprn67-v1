// Story panels (M7 CP3; CP4 Acts V to VII): the data visuals beside the 3D scene, built once from StoryData's private
// projections and runs (cinematic/data.js) and the site's own content. Loaded with the story's data, never in the shell.
//
// - Values: the Costing section's value map (integration/story-values.js) on the private finance projections, formatted
//   exactly as the Costing section formats them (core/format.js: rm, rmTotal, ratioPct, num). Nothing here calculates.
//   No restricted component price or individual OPEX line reaches this module (public projections only).
// - CP4 (Director 4.5): Presentation content shows the target selling price, the proposed distributor margin, the
//   pilot corridor's deployment cost and, in Act VII, the lifecycle aggregates. No manufacturing-cost comparison,
//   contribution, batch curve or conditional scenario price appears in the story (they stay in the Costing section).
// - TMC: the simulator's own snapshots of StoryData's guided runs, labelled with the simulator's labels; a status that a
//   guided step caused is labelled as a guided step, never as an operator's decision.
// - Progressive reveal: each element carries the story position it appears at (--t0, in frames); CSS reads --u, so
//   nothing in the DOM changes while scrolling (one build, no per-frame text). Figures never interpolate.
//
// Returns Map(text item id -> { nodes, plain }): plain is the transcript's text for the same panel.

import { h } from "../ui/nav.js";
import { rm, rmTotal, num, ratioPct } from "../core/format.js";
import { inverse } from "./track.js";
import { OPS_MAP, SERVICE_U, SERVICE_STAGES, BEATS, TEXT } from "../content/story.js";

const R = (u) => `--t0: ${u.toFixed(3)}`;
const sp = (cls, kids, attrs = {}) => h(`span.${cls}`, attrs, ...[].concat(kids));
const at = (cls, u, kids, extra = "") => h(`span.${cls}.cv-r`, { style: `${R(u)}${extra ? `; ${extra}` : ""}` }, ...[].concat(kids));
const stopOf = (beat) => { const b = BEATS.find((x) => x.id === beat); return b.start + b.span - 0.25 + 0.04; };
const LED_OF = { normal_night: "white", standby_day: "off", maintenance: "amber", emergency: "red", propagated_warning: "red" };
const GUIDED = { under_review: "Under review", acknowledged: "Acknowledged", verified: "Verified", dispatched: "Response dispatched", recovering: "Cleared, recovering" };

export async function buildPanels(D) {
  const [Com, Sim, Sc] = await Promise.all([import("../content/commercial.js"), import("../tmc/sim.js"), import("../tmc/scenarios.js")]);
  const out = new Map();
  const item = (viz) => TEXT.find((t) => t.viz === viz);
  const put = (viz, nodes, plain) => { const t = item(viz); if (t && nodes) out.set(t.id, { nodes: [].concat(nodes), plain }); };
  // a reveal time clamped inside its beat: complete before the beat's hold stop
  const clampTo = (viz) => { const t = item(viz), s = stopOf(t.beat); return (u) => Math.min(Math.max(u, t.at + 0.02), s - 0.08); };

  // ================================================================ Act V: the target price and the pilot corridor
  const M = D.money("pilot");
  const X = M?.extras;
  if (M) {
    const unit = M.value("unit");
    // V.1 the target selling price per node and the proposed distributor's margin
    if (unit && X) {
      put("price", [
        at("cv-big", 22.18, [sp("cv-big__v", rm(unit.selling_price, 0), { dataset: { public: "unit.price" } }), sp("cv-k", "Per node, for the pilot")]),
        at("cv-line", 22.3, [sp("cv-k", "Proposed distributor margin (Gentari)"), sp("cv-v", ratioPct(X.unit.distributor_margin, 0))]),
        at("cv-line", 22.36, [sp("cv-k", "Net to TK-HEH per node"), sp("cv-v", rm(X.unit.net_revenue, 0))])
      ], `Target selling price ${rm(unit.selling_price, 0)} per node; proposed distributor margin (Gentari) ${ratioPct(X.unit.distributor_margin, 0)}; net to TK-HEH ${rm(X.unit.net_revenue, 0)} per node.`);
    }
    // V.3 the pilot corridor: nodes, gateway and the deployment cost (concessionaire view)
    const cor = M.value("corridor");
    if (cor && X) {
      put("deploy", [
        at("cv-big", 24.56, [sp("cv-big__v", `${num(cor.nodes, 0)} nodes · ${num(cor.gateways, 0)} ${cor.gateways === 1 ? "gateway" : "gateways"}`), sp("cv-k", cor.length_km != null ? `Proposed pilot layout · ${num(cor.length_km, 1)} km` : "Proposed pilot layout")]),
        at("cv-line", 24.65, [sp("cv-k", "Deployment cost (CAPEX)"), sp("cv-v", rmTotal(cor.capex_total))]),
        at("cv-line", 24.7, [sp("cv-k", "Per node, installed"), sp("cv-v", rm(X.deployment.capex_per_node, 0))])
      ], `Pilot corridor: ${num(cor.nodes, 0)} nodes and ${num(cor.gateways, 0)} gateway(s)${cor.length_km != null ? ` over ${num(cor.length_km, 1)} km` : ""}; deployment cost (CAPEX) ${rmTotal(cor.capex_total)}, ${rm(X.deployment.capex_per_node, 0)} per node installed.`);
    }
  }

  // ================================================================ Act VI: the TMC (simulated)
  const impact = D.ops("impact"), maint = D.ops("maintenance");
  const uOf = (scenario, t) => inverse(OPS_MAP[scenario].pts, t);
  const histAt = (run, status) => run.incidents.flatMap((i) => i.history).find((x) => x.status === status)?.t ?? null;
  const guidedStatus = (s) => GUIDED[s] ? `${GUIDED[s]} · guided step` : Sim.STATUS[s] ?? s;
  const strip = (snap, u, mark) => sp("cv-strip", Sc.NODES.map((n) => h("i.cv-r", { style: R(u), dataset: { led: LED_OF[snap.nodes[n.id]?.mode] ?? "off", node: n.id, mark: mark.includes(n.id) ? "1" : "0" }, title: n.id })));
  if (impact) {
    const inc = impact.incidents.find((i) => i.node === impact.node);
    const c3 = clampTo("tmc-alert");
    const tAlert = histAt(impact, "notified") ?? 3500;
    const snapA = impact.at(Math.max(tAlert, 3600));
    const up = Sc.NODES.filter((n) => snapA.nodes[n.id]?.mode === "propagated_warning").map((n) => n.id);
    put("tmc-alert", [
      at("cv-alert", c3(uOf("impact", tAlert)), [sp("cv-alert__k", `Alert · ${impact.node}`), sp("cv-alert__v", Sim.KIND[inc?.kind] ?? "")]),
      strip(snapA, c3(uOf("impact", tAlert) + 0.04), [impact.node]),
      at("cv-line", c3(uOf("impact", tAlert) + 0.08), [sp("cv-k", "Upstream warning"), sp("cv-v", up.join(", ") || "—")])
    ], `TMC view (simulated): alert from ${impact.node}, ${Sim.KIND[inc?.kind] ?? ""}; upstream warning at ${up.join(", ")}; status: ${Sim.STATUS.notified}.`);
    // VI.7 the guided steps (acknowledge, verify on CCTV, dispatch) and the proposed MySiRENS notice
    const c4 = clampTo("tmc-decide");
    const step = (type) => impact.trail.find((s) => s.type === type && s.ok);
    const rows = [["acknowledge", "Acknowledge the alert"], ["verify", "Verify on CAM-02"], ["dispatch", "Dispatch a response unit"]].filter(([k]) => step(k));
    put("tmc-decide", [
      sp("cv-sub", "Guided demonstration steps. In the TMC section, these decisions are yours."),
      ...rows.map(([k, label]) => at("cv-step", c4(uOf("impact", step(k).t)), [sp("cv-k", label), sp("cv-v", guidedStatus(step(k).status))])),
      at("cv-notice", c4(uOf("impact", step("verify")?.t ?? 7500) + 0.12), [sp("cv-notice__k", "MySiRENS · proposed integration"), sp("cv-notice__v", "Alert notice, illustrative. No live connection.")])
    ], `Guided demonstration steps (in the TMC section the decisions are the user's): ${rows.map(([k, l]) => `${l}: ${guidedStatus(step(k).status)}`).join("; ")}. MySiRENS: proposed integration; illustrative alert notice; no live connection.`);
    // VI.8 response and recovery
    const c5 = clampTo("tmc-recover");
    const tScene = histAt(impact, "on_scene"), tClear = step("clear")?.t ?? null, tClosed = histAt(impact, "closed");
    const rec = [];
    if (tScene != null) rec.push(["Response unit on scene", Sim.STATUS.on_scene, tScene]);
    if (tClear != null) rec.push(["Clear the incident", guidedStatus(step("clear").status), tClear]);
    const tBack = impact.end.events.filter((e) => e.source === "node" && /withdrawn/.test(e.text)).at(-1)?.t ?? null;   // the last node back to normal
    if (tBack != null) rec.push(["Warnings withdrawn", "Nodes return to normal (white)", tBack]);
    if (tClosed != null) rec.push(["Incident", Sim.STATUS.closed, tClosed]);
    const snapEnd = impact.at(impact.end.t);
    put("tmc-recover", [
      ...rec.map(([k, v, t]) => at("cv-step", c5(uOf("impact", t)), [sp("cv-k", k), sp("cv-v", v)])),
      strip(snapEnd, c5(uOf("impact", tClosed ?? 32500) + 0.02), [])
    ], `Response and recovery (simulated): ${rec.map(([k, v]) => `${k}: ${v}`).join("; ")}.`);
  }
  if (maint) {
    // VI.9 planned maintenance: the crew sets each node (the simulator's per-node maintenance action); no automatic
    // amber propagation. VI.11 the works end and white returns; detection stays active throughout.
    const c6 = clampTo("tmc-maint"), c7 = clampTo("tmc-done");
    const wz = maint.node, on = maint.trail.filter((x) => x.type === "maintenance" && x.on && x.ok), off = maint.trail.filter((x) => x.type === "maintenance" && !x.on && x.ok);
    const sOn = maint.at((on.at(-1)?.t ?? 3000) + 100), sEnd = maint.at(maint.end.t);
    const lbl = (m) => Sim.MODE_LABEL[m] ?? m;
    put("tmc-maint", [
      at("cv-line cv-line--amber", c6(35.96), [sp("cv-k", `Planned works · ${wz}`), sp("cv-v", "Scheduled with the TMC")]),
      ...on.map((x) => at("cv-step cv-step--amber", c6(uOf("maintenance", x.t)), [sp("cv-k", `${x.node} · set by the crew`), sp("cv-v", `${lbl(sOn.nodes[x.node]?.mode)} · guided step`)])),
      strip(sOn, c6(uOf("maintenance", on.at(-1)?.t ?? 3000) + 0.04), [wz]),
      at("cv-line", c6(uOf("maintenance", on.at(-1)?.t ?? 3000) + 0.08), [sp("cv-k", "No automatic propagation"), sp("cv-v", "Each node is set at the node")])
    ], `Planned works at ${wz} (simulated), scheduled with the TMC: ${on.map((x) => `${x.node} set by the crew (guided step): ${lbl(sOn.nodes[x.node]?.mode)}`).join("; ")}. No automatic propagation: each node is set at the node.`);
    put("tmc-done", [
      at("cv-line", c7(uOf("maintenance", off[0]?.t ?? 12000)), [sp("cv-k", "Works ended by the crew"), sp("cv-v", off.map((x) => x.node).join(", "))]),
      strip(sEnd, c7(uOf("maintenance", off.at(-1)?.t ?? 13000) + 0.02), []),
      at("cv-line", c7(uOf("maintenance", off.at(-1)?.t ?? 13000) + 0.06), [sp("cv-k", "Impact detection"), sp("cv-v", "Active throughout; in a work zone a person verifies")])
    ], `Works ended by the crew at ${off.map((x) => x.node).join(", ")}; every node back to ${lbl(sEnd.nodes[wz]?.mode)}. Impact detection stays active during works: in a work zone, an event goes to the TMC for a person to verify (simulated).`);
  }
  put("cctv", [at("cv-cam", 33.46, `Covers ${Sc.CAMERAS.find((c) => c.id === "CAM-02")?.covers.join(", ") ?? ""}`)], "CCTV view, CAM-02 (simulated), used for verification.");

  // ================================================================ Act VII: the proposed pathway, the service, the lifecycle
  {
    const A = Object.fromEntries(Com.ACTORS.map((a) => [a.id, a]));
    const P = Com.PATHWAY ?? [];
    // CP5B (Director §5): sequential, not a six-row list. A chain of the six parties fills step by step with the shots
    // (the camera moves from the node to the corridor to the road; the same steps are labelled in the scene), and one
    // line at a time says what the current party does. Proposed status in one closing line (the content's own note).
    const STEP_U = [39.92, 40, 40.36, 40.42, 40.48, 40.73];
    const chain = [], focus = [];
    P.forEach((p, i) => {
      const a = p.actor ? A[p.actor] : null;
      const name = a?.name ?? p.name, role = a?.role ?? p.role, t0 = STEP_U[i] ?? 40.9, t1 = STEP_U[i + 1] ?? 99;
      chain.push(h("span.cv-path", { style: `--t0: ${t0.toFixed(3)}; --i: ${i}` }, sp("cv-path__i", String(i + 1)), sp("cv-path__n", name)));
      focus.push(h("span.cv-focus__s", { style: `--t0: ${t0.toFixed(3)}; --t1: ${t1.toFixed(3)}` }, sp("cv-focus__r", role), sp("cv-k", p.text)));
    });
    const kids = [sp("cv-chain", chain), sp("cv-focus", focus), at("cv-tag", 40.79, Com.PATHWAY_NOTE ?? "")];
    put("eco", kids, `Proposed commercial pathway: ${P.map((p) => `${(p.actor ? A[p.actor]?.name : p.name)} (${p.text})`).join(" → ")}. ${Com.PATHWAY_NOTE ?? ""}`);
  }
  const S = D.service();
  const life = M?.value("lifecycle");
  if (S) {
    const r = life?.replacements.find((x) => x.id === S.replacement);
    const decLabel = S.option?.label ?? null;
    const stages = SERVICE_STAGES.filter((s) => SERVICE_U[s.from] != null);
    put("service", [
      at("cv-line", 41.58, [sp("cv-k", "Planned interval"), sp("cv-v", r ? r.years.map((y) => `year ${y}`).join(", ") : "In the lifecycle plan")]),
      ...(decLabel ? [at("cv-line", 41.6, [sp("cv-k", "Approval"), sp("cv-v", `${decLabel} · guided step`)])] : []),
      sp("cv-seq", stages.map((s, i) => h("span.cv-seq__s", { style: `--t0: ${SERVICE_U[s.from].toFixed(3)}; --t1: ${(SERVICE_U[stages[i + 1]?.from] ?? 99).toFixed(3)}` }, sp("cv-seq__i", String(i + 1)), sp("cv-k", s.label))))
    ], `${S.dx} ${S.title}: a scheduled replacement, not a fault${r ? ` (lifecycle plan: year ${r.years.join(", ")})` : ""}.${decLabel ? ` Approval (guided step): ${decLabel}.` : ""} Service in four stages: ${stages.map((s) => s.label).join(" → ")}. Illustrative service concept on the visual model, not a validated procedure.`);
  }
  // VII.3 the lifecycle aggregates on the corridor: per node, and the relationship of deployment, running costs and
  // planned replacements to the lifecycle cost (aggregate figures only; no per-event cost)
  if (life && X?.lifecycle) {
    const L = X.lifecycle, cor = M.value("corridor");
    put("lcc", [
      at("cv-big", 43.54, [sp("cv-big__v", rm(L.lcc_per_node, 0)), sp("cv-k", `${num(life.years, 0)} years, present value`)]),
      at("cv-line", 43.6, [sp("cv-k", "Equivalent annual cost per node"), sp("cv-v", rm(L.eac_per_node_year, 0))]),
      ...life.replacements.filter((x) => x.years.length).map((x, i) => at("cv-line cv-line--rep", 43.64 + i * 0.03, [sp("cv-k", x.label), sp("cv-v", x.years.map((y) => `year ${y}`).join(", "))])),
      at("cv-sum", 43.74, [
        sp("cv-sum__t", [sp("cv-k", "Deployment"), sp("cv-v", rmTotal(cor.capex_total))]), sp("cv-sum__op", "+"),
        sp("cv-sum__t", [sp("cv-k", "Running, a year"), sp("cv-v", rmTotal(life.opex_annual))]), sp("cv-sum__op", "+"),
        sp("cv-sum__t", [sp("cv-k", "Replacements"), sp("cv-v", "planned")]), sp("cv-sum__op", "→"),
        sp("cv-sum__t", [sp("cv-k", "Lifecycle cost (PV)"), sp("cv-v", rmTotal(life.lcc_pv))])
      ])
    ], `Lifecycle cost per node over ${num(life.years, 0)} years, present value ${rm(L.lcc_per_node, 0)}; equivalent annual cost per node ${rm(L.eac_per_node_year, 0)}; planned replacements: ${life.replacements.filter((x) => x.years.length).map((x) => `${x.label} year ${x.years.join(", ")}`).join("; ")}. Pilot corridor: deployment ${rmTotal(cor.capex_total)}, running costs ${rmTotal(life.opex_annual)} a year and planned replacements give a lifecycle cost of ${rmTotal(life.lcc_pv)} (present value).`);
  }
  return out;
}
