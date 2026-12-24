// HYPRN-67 M2b cost engine: manufacturing cost, procurement and inventory allocation, contingency.
// JavaScript implementation of the CP1 costing method (COSTING_METHODOLOGY.md). It is verified against the
// independent Python reference (cost_engine/tools/cp1_bom_calc.py and cp1r_scenarios.py), not derived from it at run time.
// Pure functions over the single financial dataset; no I/O.

import { FinError, requireFinite } from "./money.js";

const EPS = 1e-9;

export class ManufacturingModel {
  constructor(ds) {
    this.ds = ds;
    this.fx = ds.fx.rates_to_myr;
    this.rates = Object.fromEntries(ds.rate_evidence.map((r) => [r.rate_id, r]));
    this.fab = Object.fromEntries(ds.fabrication_basis.parts.map((f) => [f.fab_id, f]));
    this.mach = ds.fabrication_basis.machine_rates_myr_per_h;
    this.mat = Object.fromEntries(ds.fabrication_basis.materials.map((m) => [m.material_id, m]));
    this.flags = new Set();
    this._cache = new Map();
  }

  toMyr(amount, currency) {
    if (!(currency in this.fx)) throw new FinError("NO_FX", `No FX rate for ${currency}`, currency);
    return amount * this.fx[currency];
  }

  normalisedBreaks(rid) {
    const r = this.rates[rid];
    if (!r) throw new FinError("UNKNOWN_RATE", `Unknown rate ${rid}`, rid);
    const tt = r.tax_treatment ?? "unclear";
    let div = 1.0;
    if (tt === "inclusive") {
      if (r.embedded_tax_rate === undefined || r.embedded_tax_rate === null) this.flags.add(`${rid}: tax-inclusive price with unknown rate: used as shown`);
      else div = 1.0 + r.embedded_tax_rate;
    } else if (tt === "unclear") {
      this.flags.add(`${rid}: tax treatment unclear: used as shown`);
    }
    const out = r.price_breaks.map((b) => [b.qty, this.toMyr(b.unit_price, r.currency) / div]);
    out.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    return out;
  }

  static tier(breaks, qty) {
    let price = breaks[0][1];
    for (const [q, p] of breaks) if (q <= qty) price = p;
    return price;
  }

  catalogue(line, B) {
    const r = this.rates[line.rate_ref];
    const breaks = this.normalisedBreaks(line.rate_ref);
    const upp = r.pack_size || 1;
    const need = line.qty_per_unit * B * (1.0 + (line.attrition ?? 0.0));
    let purch = Math.ceil(need / upp - EPS);
    purch = Math.max(purch, r.moq_purchase_units || 1);
    const price = ManufacturingModel.tier(breaks, purch);
    const perItem = price / upp;
    return { purchase_qty: purch * upp, need_qty: need, unit_rate_myr: perItem, outflow: purch * price, consumed: need * perItem };
  }

  consumable(line, B) {
    const r = this.rates[line.rate_ref];
    const breaks = this.normalisedBreaks(line.rate_ref);
    const content = r.pack_content;
    const need = line.qty_per_unit * B * (1.0 + (line.waste ?? 0.0));
    const packs = Math.max(Math.ceil(need / content - EPS), 1);
    const price = ManufacturingModel.tier(breaks, packs);
    return { purchase_qty: packs, need_qty: need, unit_rate_myr: price / content, outflow: packs * price, consumed: (need * price) / content };
  }

  materialRatePerKg(mid) {
    const m = this.mat[mid];
    const breaks = this.normalisedBreaks(m.stock_rate_ref);
    const price = breaks[0][1];
    const d = m.stock_dims_mm;
    let vol = d[0] * d[1] * d[2];
    if (m.stock_shape === "round") vol = Math.PI * (d[0] / 2.0) ** 2 * d[2];
    const kg = (vol * m.density_g_cm3) / 1e6;
    if (m.rate_override_ref) {
      const o = this.rates[m.rate_override_ref];
      const rkg = this.toMyr(o.price_breaks[0].unit_price, o.currency);
      return [rkg, rkg * kg, kg, vol];
    }
    return [price / kg, price, kg, vol];
  }

  lotGroupTotals(group, B) {
    let tot = 0.0, grpMin = 0.0;
    for (const l of this.ds.bom_lines) {
      if (l.cost_method !== "fabrication") continue;
      for (const fin of this.fab[l.fab_ref].finishing ?? []) {
        if (fin.lot_group === group) {
          tot += B * l.qty_per_unit * (fin.parts ?? 1);
          grpMin = Math.max(grpMin, this.toMyr(fin.min_lot ?? 0.0, fin.currency ?? "MYR"));
        }
      }
    }
    return [tot, grpMin];
  }

  fabrication(line, B) {
    const f = this.fab[line.fab_ref];
    const rate = this.mach[f.machine].base;
    const s = f.scrap ?? 0.0;
    const made = B * line.qty_per_unit * (1.0 + s);
    let matCons = 0.0, matOut = 0.0;
    for (const blk of f.blanks) {
      const [rkg, piecePrice, , pieceVol] = this.materialRatePerKg(blk.material_id);
      const dm = blk.dims_mm;
      const bvol = dm[0] * dm[1] * dm[2] * (blk.count ?? 1);
      const util = this.mat[blk.material_id].utilisation;
      const perPartKg = (bvol * this.mat[blk.material_id].density_g_cm3) / 1e6;
      const cons = ((made * perPartKg) / util) * rkg;
      const pieces = Math.max(Math.ceil((made * bvol) / (pieceVol * util) - EPS), 1);
      matCons += cons;
      matOut += pieces * piecePrice;
    }
    let machining = ((made * f.cycle_min) / 60.0) * rate;
    const setup = f.setup_h_per_batch * rate;
    let finishing = 0.0;
    const good = B * line.qty_per_unit;
    for (const fin of f.finishing ?? []) {
      const cur = fin.currency ?? "MYR";
      const perPart = this.toMyr(fin.per_part, cur);
      const minLot = this.toMyr(fin.min_lot ?? 0.0, cur);
      if (fin.lot_group) {
        const [totParts, grpMin] = this.lotGroupTotals(fin.lot_group, B);
        const charge = Math.max(grpMin, totParts * perPart);
        finishing += (charge * (good * (fin.parts ?? 1))) / totParts;
      } else {
        finishing += Math.max(minLot, good * (fin.parts ?? 1) * perPart);
      }
    }
    if (f.machine_minutes_secondary) {
      const sec = f.machine_minutes_secondary;
      machining += ((made * sec.minutes) / 60.0) * this.mach[sec.machine].base;
    }
    const consumed = matCons + machining + setup + finishing;
    const outflow = matOut + machining + setup + finishing;
    return { purchase_qty: null, need_qty: made, unit_rate_myr: null, outflow, consumed,
             split: { material: matCons, machining, setup, finishing } };
  }

  pcbFab(line, B) {
    const p = this.ds.pcb_fab_basis[line.pcb_ref];
    const need = B * line.qty_per_unit;
    const boards = Math.max(need, p.min_order_boards);
    const fee = this.toMyr(p.order_fee, p.currency);
    const perBoard = this.toMyr(p.rate_per_m2 * p.board_area_m2, p.currency);
    return { purchase_qty: boards, need_qty: need, unit_rate_myr: perBoard, outflow: fee + boards * perBoard, consumed: fee + need * perBoard };
  }

  pcba(line, B) {
    const p = this.ds.pcba_basis;
    const order = this.toMyr(p.setup_fee + p.stencil_fee + p.feeder_fee_per_unique_part * p.unique_part_types, p.currency);
    const perBoard = this.toMyr(p.per_joint * p.joints_per_board, p.currency);
    const consumed = order + B * perBoard;
    return { purchase_qty: B, need_qty: B, unit_rate_myr: perBoard, outflow: consumed, consumed };
  }

  allowance(line, B) {
    const v = line.allowance_myr_per_unit * B;
    return { purchase_qty: null, need_qty: B, unit_rate_myr: line.allowance_myr_per_unit, outflow: v, consumed: v };
  }

  lineCost(line, B) {
    switch (line.cost_method) {
      case "excluded": return null;
      case "catalogue": return this.catalogue(line, B);
      case "consumable": return this.consumable(line, B);
      case "fabrication": return this.fabrication(line, B);
      case "pcb_fab": return this.pcbFab(line, B);
      case "pcba": return this.pcba(line, B);
      case "allowance": return this.allowance(line, B);
      default: throw new FinError("UNKNOWN_COST_METHOD", `Unknown cost method ${line.cost_method}`, line.bom_id);
    }
  }

  assembly(B) {
    const a = this.ds.assembly_qc_basis;
    const lab = a.labour;
    const hourly = lab.base_rate_myr_per_h * (1.0 + lab.statutory_oncost) * (1.0 + lab.overhead_factor);
    let op = 0, test = 0;
    for (const o of a.operations) op += o.minutes;
    for (const o of a.tests) test += o.minutes;
    const rework = a.rework.fraction_units * a.rework.minutes_per_rework;
    const perUnit = ((op + test + rework) / 60.0) * hourly;
    const batchSetup = a.batch_setup_h * hourly;
    return { hourly_loaded: hourly, minutes_per_unit: op + test + rework, per_unit_labour: perUnit, batch_setup: batchSetup, consumed: perUnit * B + batchSetup };
  }

  // Full batch result for a production/procurement batch of B units (B >= 1, integer).
  batch(B) {
    requireFinite(B, "batch_units", { min: 1, integer: true });
    if (this._cache.has(B)) return this._cache.get(B);
    const supportOf = this.ds.evidence_support_buckets;
    const rows = [];
    let totC = 0.0, totO = 0.0;
    const byCat = {}, bySup = {};
    for (const l of this.ds.bom_lines) {
      const r = this.lineCost(l, B);
      if (r === null) continue;
      const row = { ...r, bom_id: l.bom_id, unit_consumed: r.consumed / B, excess_inventory: Math.max(r.outflow - r.consumed, 0.0) };
      rows.push(row);
      totC += r.consumed;
      totO += r.outflow;
      byCat[l.category] = (byCat[l.category] ?? 0.0) + r.consumed;
      const sup = supportOf[l.evidence];
      if (sup === undefined) throw new FinError("UNKNOWN_EVIDENCE", `Evidence label not mapped: ${l.evidence}`, l.bom_id);
      bySup[sup] = (bySup[sup] ?? 0.0) + r.consumed;
    }
    const asm = this.assembly(B);
    byCat.assembly_qc = asm.consumed;
    bySup.calculated_estimate = (bySup.calculated_estimate ?? 0.0) + asm.consumed;
    const pa = this.ds.procurement_adjustments;
    const ship = pa.shipping_per_order_myr * pa.supplier_orders_per_batch;
    byCat.inbound_shipping = ship;
    bySup.unresolved_allowance = (bySup.unresolved_allowance ?? 0.0) + ship;
    const mfgBatch = totC + asm.consumed + ship;
    const out = {
      batch_units: B,
      material_and_parts_consumed_per_unit: totC / B,
      assembly_qc_per_unit: asm.consumed / B,
      inbound_shipping_per_unit: ship / B,
      manufacturing_cost_batch: mfgBatch,
      manufacturing_cost_per_unit: mfgBatch / B,
      procurement_outflow_batch: totO + asm.consumed + ship,
      procurement_burden_per_unit: (totO + asm.consumed + ship) / B,
      excess_inventory_value_batch: totO - totC,
      by_category_per_unit: Object.fromEntries(Object.entries(byCat).map(([k, v]) => [k, v / B])),
      support_consumed_batch: bySup,
      support_share_pct: Object.fromEntries(Object.entries(bySup).map(([k, v]) => [k, (100.0 * v) / mfgBatch])),
      assembly: asm,
      lines: rows,
    };
    this._cache.set(B, out);
    return out;
  }

  // Unit consumed cost of named BOM lines at batch B (used for spares).
  partsCostPerUnit(bomIds, B) {
    const b = this.batch(B);
    let s = 0.0;
    for (const id of bomIds) {
      const row = b.lines.find((x) => x.bom_id === id);
      if (!row) throw new FinError("UNKNOWN_BOM", `BOM line ${id} not costed in this scenario`, id);
      s += row.unit_consumed;
    }
    return s;
  }
}

// ---------- contingency (sensitivity allowances on the risk-cost base; never in the headline) ----------
export function contingency(batchResult, buckets, rates) {
  let base = 0.0;
  for (const k of buckets) base += batchResult.support_consumed_batch[k] ?? 0.0;
  const perUnit = base / batchResult.batch_units;
  return {
    risk_base_per_unit: perUnit,
    risk_base_share_pct: (100.0 * base) / batchResult.manufacturing_cost_batch,
    allowances: rates.map((r) => ({ rate: r, per_unit: r * perUnit, cost_with_allowance_per_unit: batchResult.manufacturing_cost_per_unit + r * perUnit })),
    headline_includes_contingency: false,
    label: "Sensitivity allowances only (Director-approved 25% / 50%); not evidence-based standards; headline cost excludes contingency",
  };
}

// ---------- production plan: annual volume made in batches of the reference size ----------
export function productionPlan(model, units, refBatch) {
  requireFinite(units, "annual_units", { min: 0, integer: true });
  requireFinite(refBatch, "reference_batch", { min: 1, integer: true });
  if (units === 0) return { units: 0, batches: [], consumed: 0, outflow: 0, excess_inventory: 0, cost_per_unit: null };
  const full = Math.floor(units / refBatch);
  const rem = units - full * refBatch;
  const batches = [];
  if (full > 0) batches.push({ size: refBatch, count: full });
  if (rem > 0) batches.push({ size: rem, count: 1 });
  let consumed = 0, outflow = 0, excess = 0;
  for (const b of batches) {
    const r = model.batch(b.size);
    consumed += b.count * r.manufacturing_cost_batch;
    outflow += b.count * r.procurement_outflow_batch;
    excess += b.count * r.excess_inventory_value_batch;
  }
  return { units, batches, consumed, outflow, excess_inventory: excess, cost_per_unit: consumed / units,
           note: "Excess packs/stock are not carried between batches (conservative; disclosed)" };
}

// ---------- mapping integrity (56 engineering IDs) ----------
export function mappingIntegrity(ds, registry) {
  const regIds = registry.components.map((x) => x.id);
  const lineIds = new Set(ds.bom_lines.map((l) => l.bom_id));
  const mapped = ds.component_map.map((m) => m.eng_id);
  const count = (arr, v) => arr.filter((x) => x === v).length;
  const res = {
    registry_components: regIds.length,
    missing_from_map: regIds.filter((i) => !mapped.includes(i)).sort(),
    unknown_in_map: mapped.filter((i) => !regIds.includes(i)).sort(),
    duplicates_in_map: [...new Set(mapped.filter((i) => count(mapped, i) > 1))].sort(),
    map_refs_unknown_bom: [...new Set(ds.component_map.flatMap((m) => m.bom_ids).filter((b) => !lineIds.has(b)))].sort(),
    bom_lines_without_mapping: ds.bom_lines.filter((l) => !(l.eng_ids && l.eng_ids.length) && l.procurement_class !== "non_modelled").map((l) => l.bom_id),
  };
  const regQty = Object.fromEntries(registry.components.map((x) => [x.id, x.qty]));
  res.registry_qty_vs_map = ds.component_map.filter((m) => m.registry_qty !== undefined && m.registry_qty !== null && m.registry_qty !== regQty[m.eng_id]).map((m) => m.eng_id);
  res.pass = regIds.length === 56 && !res.missing_from_map.length && !res.unknown_in_map.length && !res.duplicates_in_map.length &&
             !res.map_refs_unknown_bom.length && !res.bom_lines_without_mapping.length && !res.registry_qty_vs_map.length;
  return res;
}

// ---------- scenario application (same ops as cp1r_scenarios.py) ----------
export function applyScenario(dsIn, scenarioId) {
  const ds = structuredClone(dsIn);
  const sc = ds.cp1_refinement_scenarios.scenarios.find((s) => s.id === scenarioId);
  if (!sc) throw new FinError("UNKNOWN_SCENARIO", `Unknown manufacturing scenario ${scenarioId}`, scenarioId);
  for (const op of sc.ops) {
    const fab = Object.fromEntries(ds.fabrication_basis.parts.map((f) => [f.fab_id, f]));
    const lines = Object.fromEntries(ds.bom_lines.map((l) => [l.bom_id, l]));
    const mrates = ds.fabrication_basis.machine_rates_myr_per_h;
    switch (op.op) {
      case "machine_rate_base": mrates[op.machine].base = op.value_myr; break;
      case "blank_dims": fab[op.fab_id].blanks[op.blank_index].dims_mm = op.dims_mm; break;
      case "material_rate_override":
        for (const m of ds.fabrication_basis.materials) if (m.material_id === op.material_id) m.rate_override_ref = op.rate_ref;
        break;
      case "cycle_factor":
        for (const f of ds.fabrication_basis.parts) if (f.machine === op.machine) f.cycle_min = f.cycle_min * op.factor;
        break;
      case "line_catalogue": {
        const l = lines[op.bom_id];
        l.cost_method = "catalogue"; l.rate_ref = op.rate_ref; l.evidence = op.evidence;
        l.procurement_class = "purchased"; l.qty_per_unit = 1; delete l.fab_ref; l.scenario_note = op.note ?? "";
        break;
      }
      case "add_machining_allowance": {
        const rate = mrates[op.machine].base;
        ds.bom_lines.push({ bom_id: op.bom_id, eng_ids: op.eng_ids, name: op.note, category: "mechanical_custom",
          procurement_class: "custom_fabricated", cost_method: "allowance", allowance_myr_per_unit: (op.minutes / 60.0) * rate,
          evidence: "Assumed" });
        break;
      }
      case "exclude_line": lines[op.bom_id].cost_method = "excluded"; break;
      default: throw new FinError("UNKNOWN_OP", `Unknown scenario op ${op.op}`, scenarioId);
    }
  }
  return { ds, scenario: { id: sc.id, family: sc.family, name: sc.name } };
}
