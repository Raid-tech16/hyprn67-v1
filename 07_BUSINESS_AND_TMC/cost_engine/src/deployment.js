// HYPRN-67 M2b cost engine: deployment quantities and concessionaire CAPEX (pure).
// Node-count convention D4 (amended): default ceil(L/s); ceil(L/s)+1 when both endpoints need nodes;
// fixed spacing from origin floor(L/s)+1; or an explicit count. Gateways account for sides, topology,
// coverage and capacity (all coverage/capacity values Assumed: E02 open).

import { FinError, requireFinite } from "./money.js";

const EPS = 1e-9;
const NODE_MODES = ["ceil", "ceil_plus_one", "from_origin", "explicit"];

export function nodeCount(c) {
  if (!NODE_MODES.includes(c.node_mode)) throw new FinError("UNKNOWN_NODE_MODE", `node_mode ${c.node_mode}`, "node_mode");
  const sides = requireFinite(c.sides, "sides", { min: 1, max: 2, integer: true });
  if (c.node_mode === "explicit") {
    const n = requireFinite(c.explicit_nodes, "explicit_nodes", { min: 0, integer: true });
    return { nodes: n, nodes_per_side: null, sides, mode: "explicit", basis: "explicit total node count" };
  }
  const L = requireFinite(c.length_km, "length_km", { min: 0 });
  const s = requireFinite(c.spacing_m, "spacing_m", { min: 0 });
  if (s === 0) throw new FinError("SPACING_ZERO", "spacing_m must be > 0", "spacing_m");
  const x = (L * 1000.0) / s;
  let perSide;
  if (c.node_mode === "ceil") perSide = Math.ceil(x - EPS);
  else if (c.node_mode === "ceil_plus_one") perSide = Math.ceil(x - EPS) + 1;
  else perSide = Math.floor(x + EPS) + 1;
  perSide = Math.max(perSide, 0);
  return { nodes: perSide * sides, nodes_per_side: perSide, sides, mode: c.node_mode,
           basis: { ceil: "ceil(L/s) per side", ceil_plus_one: "ceil(L/s)+1 per side (both endpoints)", from_origin: "floor(L/s)+1 per side (fixed spacing from origin)" }[c.node_mode] };
}

export function gatewayCount(c, nc) {
  if (c.gateway_mode === "explicit") {
    return { gateways: requireFinite(c.explicit_gateways, "explicit_gateways", { min: 0, integer: true }), basis: "explicit" };
  }
  if (c.gateway_mode !== "computed") throw new FinError("UNKNOWN_GATEWAY_MODE", `gateway_mode ${c.gateway_mode}`, "gateway_mode");
  if (nc.nodes === 0) return { gateways: 0, basis: "no nodes" };
  const L = requireFinite(c.length_km, "length_km", { min: 0 });
  const cov = requireFinite(c.coverage_km, "coverage_km", { min: 0 });
  if (cov === 0) throw new FinError("COVERAGE_ZERO", "coverage_km must be > 0", "coverage_km");
  const cap = requireFinite(c.capacity_nodes, "capacity_nodes", { min: 1, integer: true });
  const red = requireFinite(c.redundant_gateways ?? 0, "redundant_gateways", { min: 0, integer: true });
  const byCov = Math.max(1, Math.ceil(L / cov - EPS));
  if (c.topology === "shared") {
    const byCap = Math.ceil(nc.nodes / cap - EPS);
    return { gateways: Math.max(byCov, byCap) + red, by_coverage: byCov, by_capacity: byCap, basis: "shared across carriageway sides" };
  }
  if (c.topology === "per_side") {
    const perSideNodes = nc.nodes_per_side ?? Math.ceil(nc.nodes / nc.sides);
    const byCap = Math.ceil(perSideNodes / cap - EPS);
    return { gateways: nc.sides * Math.max(byCov, byCap) + red, by_coverage: byCov, by_capacity: byCap, basis: "separate gateway set per carriageway side" };
  }
  throw new FinError("UNKNOWN_TOPOLOGY", `topology ${c.topology}`, "topology");
}

export function deploymentCapex(c, rates, price, contingencyRates) {
  requireFinite(price, "selling_price_myr", { min: 0 });
  const nc = nodeCount(c);
  const gc = gatewayCount(c, nc);
  const N = nc.nodes, G = gc.gateways;
  const lr = requireFinite(rates.labour_rate_myr_per_h, "labour_rate_myr_per_h", { min: 0 });
  const npd = requireFinite(rates.nodes_per_day, "nodes_per_day", { min: 1, integer: true });
  const tmDays = N > 0 ? Math.ceil(N / npd - EPS) : 0;
  const lines = [
    { id: "acquisition", amount: N * price, evidence: "Provisional selling price x nodes (concessionaire pays the price; the BOM does not enter CAPEX)", provisional: false },
    { id: "gateway_equipment", amount: G * rates.gateway_unit_myr, evidence: "Catalogue reference (snippet)", provisional: true },
    { id: "gateway_installation", amount: G * rates.gateway_install_myr, evidence: "Assumed", provisional: true },
    { id: "node_installation", amount: N * rates.install_h_per_node * rates.install_crew * lr, evidence: "Calculated from Assumed time and crew", provisional: true },
    { id: "commissioning", amount: N * rates.commissioning_h_per_node * lr, evidence: "Calculated from Assumed time", provisional: true },
    { id: "traffic_management", amount: tmDays * rates.traffic_mgmt_myr_per_day, evidence: "Assumed", provisional: true, days: tmDays },
    { id: "mobilisation", amount: N > 0 ? rates.mobilisation_myr : 0, evidence: "Assumed", provisional: true },
  ];
  for (const l of lines) requireFinite(l.amount, `capex.${l.id}`, { min: 0 });
  let total = 0, provisionalBase = 0;
  for (const l of lines) { total += l.amount; if (l.provisional) provisionalBase += l.amount; }
  return {
    nodes: nc, gateways: gc, traffic_mgmt_days: tmDays, lines, capex_total: total,
    capex_per_node: N > 0 ? total / N : null,
    provisional_base: provisionalBase,
    contingency_sensitivity: (contingencyRates ?? []).map((r) => ({ rate: r, allowance: r * provisionalBase, capex_with_allowance: total + r * provisionalBase })),
    headline_includes_contingency: false,
  };
}

// Historical regression fixture only: (nodes x price + other) x (1 + uplift).
export function legacyCapex(f) {
  return (f.nodes * f.price + f.other) * (1 + f.uplift);
}
