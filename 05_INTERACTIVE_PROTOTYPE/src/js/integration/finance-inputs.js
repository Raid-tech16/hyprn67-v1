// Shared finance input definitions (M6 CP2). One list of editable engine inputs for every section that writes
// store.finance.overrides (Costing & Decision Simulator, Commercial Portal), so both sections write the same paths and
// read the same effective values back from the shared projection. No figures and no formulas: paths, labels, units,
// and how to read the current value from the public projection.

export const FIELDS = Object.freeze([
  { id: "price", view: "manufacturer", path: ["commercial", "selling_price_myr"], label: "Target selling price", unit: "RM/unit", get: (P) => P.unit.price, note: "Approved target for the pilot; not market-validated" },
  { id: "margin", view: "manufacturer", path: ["commercial", "distributor_margin"], label: "Distributor margin", unit: "%", pct: true, get: (P) => P.unit.distributor_margin, note: "Proposed distributor term, not agreed" },
  { id: "mrate", view: "manufacturer", path: ["manufacturer", "discount_rate"], label: "Manufacturer discount rate", unit: "%", pct: true, get: (P) => P.manufacturer.discount_rate },
  { id: "nodes", view: "concessionaire", kase: "pilot", path: ["deployment", "cases", "pilot", "explicit_nodes"], label: "Nodes", unit: "nodes", get: (P) => P.deployment.nodes },
  { id: "gws", view: "concessionaire", kase: "pilot", path: ["deployment", "cases", "pilot", "explicit_gateways"], label: "Gateways", unit: "gateways", get: (P) => P.deployment.gateways },
  { id: "len", view: "concessionaire", kase: "corridor_example", path: ["deployment", "cases", "corridor_example", "length_km"], label: "Corridor length", unit: "km", get: (P) => P.deployment.length_km },
  { id: "spacing", view: "concessionaire", kase: "corridor_example", path: ["deployment", "cases", "corridor_example", "spacing_m"], label: "Node spacing", unit: "m", get: (P) => P.deployment.spacing_m },
  { id: "sides", view: "concessionaire", kase: "corridor_example", path: ["deployment", "cases", "corridor_example", "sides"], label: "Sides equipped", unit: "sides", get: (P) => P.deployment.sides },
  { id: "years", view: "concessionaire", path: ["lifecycle", "study_years"], label: "Study period", unit: "years", get: (P) => P.lifecycle.years },
  { id: "lrate", view: "concessionaire", path: ["lifecycle", "real_discount_rate"], label: "Real discount rate", unit: "%", pct: true, get: (P) => P.lifecycle.discount_rate }
]);
export const CASE_PATH = Object.freeze(["deployment", "case_id"]);
export const CASE_LABEL = Object.freeze({ pilot: "Pilot (fixed node count)", corridor_example: "Corridor (length and spacing)" });

export const isNum = (v) => typeof v === "number" && Number.isFinite(v);
/** Text entry to a number; empty or malformed text becomes NaN, which the engine rejects (no stale result kept). */
export const parseNum = (raw) => (String(raw).trim() === "" ? NaN : Number(String(raw).trim().replace(/,/g, "")));
/** A ratio shown as a percentage in an input field (display conversion only). */
export const pctText = (v) => (isNum(v) ? String(Math.round(v * 100 * 1e6) / 1e6) : "");
/** Value typed into a field, converted for the engine (percent fields are entered in %). */
export const fieldValue = (f, raw) => { const v = parseNum(raw); return f.pct && isNum(v) ? v / 100 : v; };
/** Effective value as field text. */
export const fieldText = (f, P) => { const v = f.get(P); return f.pct ? pctText(v) : isNum(v) ? String(v) : ""; };

/** Invalid-field indication shared by Costing and Commercial (M6 CP2): malformed text (data-bad) or, when the engine
 *  rejects the current inputs, the field edited last (e.g. a negative count the field itself accepts as a number). */
export function markInvalid(inputs, status, lastEdited) {
  for (const i of inputs) i.setAttribute("aria-invalid", String(i.dataset.bad !== undefined || (status === "error" && i === lastEdited)));
}

/** Write one override path into store.finance.overrides (copy on write; the store notifies the shared scheduler). */
export function setOverride(store, pathArr, value) {
  const o = structuredClone(store.get().finance.overrides);
  let t = o; for (let i = 0; i < pathArr.length - 1; i++) t = (t[pathArr[i]] ??= {});
  t[pathArr[pathArr.length - 1]] = value;
  store.set("finance", { overrides: o });
}
