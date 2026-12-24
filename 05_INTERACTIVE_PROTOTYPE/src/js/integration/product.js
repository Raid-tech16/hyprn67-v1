// Product catalogue adapter (M4 CP1). One record per registry component, for the Product Explorer.
//
// Sources, merged at run time and never copied:
//   - component_registry.json (frozen): id, name, zone, layer, material, quantity, evidence, source, assumptions.
//   - component_content.json: function summary, subsystem, source-stated specifications, limitations, Lab topics.
//   - spatial.componentBox (engineering engine): the modelled envelope, the axis-aligned bounds of the
//     registry geometry in the source frame (mm). Not a manufacturing dimension.
// Deliberately absent: bom_ref, prices, supplier rates or any cost figure (public-interface rule).
//
// Public naming (C01): milestone and revision tags in registry text are replaced for display by the
// fixed mapping below; the registry itself is unchanged. Assumption texts are not displayed (they are
// engineering notes with internal references); their IDs are.

import { componentBox } from "h67/eng/spatial.js";
import { getData } from "../render/assets.js";
import { evidence } from "../core/evidence.js";

const PUBLIC_TEXT = [
  [/\s*\(r2 conceptual mounting\)/g, " (conceptual mounting)"],
  [/\s*\(r2\)/g, ""],
  [/\br2\s+/g, ""],
  [/no geometry in M1a/g, "no modelled geometry"],
  [/\s*Runway-Ramp\b/g, ""],                                    // C01: design-edition term kept out of public text
  [/(\d+) deg\b/g, "$1°"]
];
export const publicText = (s = "") => PUBLIC_TEXT.reduce((t, [re, to]) => t.replace(re, to), String(s));

const ROUND = (v) => Math.round(v * 100) / 100;

function envelope(reg, c) {
  if (c.geometry?.type === "none" || !c.geometry?.union) return null;
  const b = componentBox(reg, c.id);
  return { min: b.min.map(ROUND), max: b.max.map(ROUND), size: b.max.map((v, i) => ROUND(v - b.min[i])) };
}

/** Evidence chips for a component, from the registry evidence text. Never "Verified". */
function chips(c, hasGeometry) {
  const out = [];
  if (/assumed/i.test(c.evidence)) out.push(evidence("assumed", { detail: "" }));
  out.push(evidence("pending", { detail: "" }));                 // no physical validation of any part exists
  return hasGeometry ? out : [evidence("pending", { detail: "" })];
}

let catalogueP = null;
/** Load and merge once per page. Resolves to { components, byId, subsystems, layers, materials, content }. */
export function loadCatalogue() {
  return (catalogueP ??= Promise.all([getData("component_registry"), getData("component_content")]).then(([reg, content]) => {
    const components = reg.components.map((c) => {
      const x = content.components[c.id];
      if (!x) throw new Error(`component_content has no entry for ${c.id}`);
      const env = envelope(reg, c);
      // Three entries have no 3D geometry: the two O-rings (registry type "none") and BUSH-01 (type "marker": four
      // assumed positions, exported as empty marker nodes with no mesh). Nothing is highlighted for any of them.
      const geometryKind = c.geometry?.type === "none" ? "none" : c.geometry?.type === "marker" ? "marker" : "solid";
      const hasGeometry = geometryKind === "solid" && !!env;
      return Object.freeze({
        id: c.id,
        name: x.public_name ?? x.display_name ?? publicText(c.name),     // concise public name (R05)
        designation: publicText(c.name),                                 // registry technical name, public-cleaned
        registryName: c.name,
        zone: c.zone, layer: c.layer, qty: c.qty,
        material: c.material, materialLabel: reg.materials[c.material]?.label ?? c.material, isMetal: !!c.is_metal,
        registryEvidence: publicText(c.evidence), registrySource: c.source,
        assumptions: [...(c.assumptions ?? [])],
        subsystem: x.subsystem, basis: x.basis, basisLabel: content.basis[x.basis], source: x.source,
        function: x.function, specs: x.specs.map(([label, value, src]) => Object.freeze({ label, value, source: src })),
        limitations: [...x.limitations], lab: [...x.lab],
        hasGeometry, geometryKind, markerCount: geometryKind === "marker" ? c.geometry.points.length : 0, envelope: env,
        evidence: chips(c, hasGeometry)
      });
    });
    const subsystems = Object.entries(content.subsystems).sort((a, b) => a[1].order - b[1].order)
      .map(([id, s]) => Object.freeze({ id, label: s.label, summary: s.summary, ids: components.filter((c) => c.subsystem === id).map((c) => c.id) }));
    // Product-level dimensions (R07, R08). Nominal body: the registry's design envelope (checks_config).
    // Modelled envelopes: union of the registry solid geometry (Calculated), without and with the mounting kit (layer 1).
    const union = (list) => {
      const boxes = list.filter((c) => c.envelope).map((c) => c.envelope);
      if (!boxes.length) return null;
      const min = [0, 1, 2].map((i) => Math.min(...boxes.map((b) => b.min[i]))), max = [0, 1, 2].map((i) => Math.max(...boxes.map((b) => b.max[i])));
      return { min, max, size: max.map((v, i) => ROUND(v - min[i])) };
    };
    const shell = reg.components.find((c) => c.id === "H67-S-SHELL-01");
    const product = Object.freeze({
      nominalBodyMm: reg.checks_config?.envelope_mm ? [...reg.checks_config.envelope_mm] : null,
      bodyEnvelope: union(components.filter((c) => c.layer !== 1)),
      mountedEnvelope: union(components),
      enclosureMaterial: shell ? (reg.materials[shell.material]?.label ?? shell.material) : null,
      count: components.length,
      withGeometry: components.filter((c) => c.hasGeometry).length
    });
    return Object.freeze({
      product,
      components, byId: new Map(components.map((c) => [c.id, c])), subsystems,
      layers: reg.layers, labTopics: content.lab_topics, generalLimitations: content.general_limitations,
      basis: content.basis, contentStatus: content.status, translationNote: content.translation_note
    });
  }).catch((e) => { catalogueP = null; throw e; }));
}

/** Format an envelope for display, in the source frame (mm). */
export function formatEnvelope(env) {
  if (!env) return null;
  const f = (v) => (Number.isInteger(v) ? String(v) : v.toFixed(2).replace(/0$/, ""));
  const ax = ["X", "Y", "Z"].map((a, i) => `${a} ${f(env.min[i])} to ${f(env.max[i])}`).join(", ");
  return { extent: `${ax} mm`, size: `${env.size.map(f).join(" × ")} mm` };
}
