// HYPRN-67 spatial calculations from the shared component registry (M2a). Pure ES module.
// Inputs: the parsed 03_SHARED_ASSETS/3D_Models/registry/component_registry.json object.
// These are analytic (bounding-box) figures; the Blender validator measures the same
// quantities on meshes, and compareWithGeometryReport() cross-checks the two.

function primBox(pr) {
  if (pr.type === "box") return { min: pr.min.slice(), max: pr.max.slice() };
  if (pr.type === "cyl") {
    const ax = { X: 0, Y: 1, Z: 2 }[pr.axis];
    const others = [0, 1, 2].filter((i) => i !== ax);
    const min = [0, 0, 0], max = [0, 0, 0];
    min[ax] = pr.range[0]; max[ax] = pr.range[1];
    others.forEach((i, j) => { min[i] = pr.center[j] - pr.radius; max[i] = pr.center[j] + pr.radius; });
    return { min, max };
  }
  if (pr.type === "prism") {
    const ax = { X: 0, Y: 1, Z: 2 }[pr.axis];
    const others = [0, 1, 2].filter((i) => i !== ax);
    const min = [0, 0, 0], max = [0, 0, 0];
    min[ax] = pr.range[0]; max[ax] = pr.range[1];
    others.forEach((i, j) => { min[i] = Math.min(...pr.polygon.map((p) => p[j])); max[i] = Math.max(...pr.polygon.map((p) => p[j])); });
    return { min, max };
  }
  throw new Error(`unsupported primitive ${pr.type}`);
}

/** Axis-aligned bounds of a registry component's union primitives (rotation ignored). */
export function componentBox(reg, id) {
  const c = reg.components.find((x) => x.id === id);
  if (!c || !c.geometry.union) throw new Error(`no solid geometry for ${id}`);
  const boxes = c.geometry.union.map(primBox);
  return {
    min: [0, 1, 2].map((i) => Math.min(...boxes.map((b) => b.min[i]))),
    max: [0, 1, 2].map((i) => Math.max(...boxes.map((b) => b.max[i])))
  };
}

const span = (b, i) => b.max[i] - b.min[i];

export function computeSpatial(reg) {
  const ep = reg.engine_parameters;
  const z = reg.zones;
  const W_HS = ep.N_f * ep.t_f + (ep.N_f - 1) * ep.s_f;
  const baseStack = ep.t_pad + ep.t_base + ep.t_TIM1 + ep.t_TIM2 + ep.t_HS_base + ep.H_f;
  const tegVariants = reg.teg_thickness_variants_mm.map((t) => {
    const Z_stack = baseStack + t;
    const Z_clearance = ep.Z_max - Z_stack;
    return { t_TEG: t, Z_stack, Z_clearance, rule_ge_2mm: Z_clearance >= reg.checks_config.z_clearance_min_mm - 1e-9 };
  });
  const hs = componentBox(reg, "H67-A-HS-01");
  const hold = componentBox(reg, "H67-B-HOLD-01");
  const scap = componentBox(reg, "H67-B-SCAP-01");
  const pod = componentBox(reg, "H67-O-POD-01");
  const scapDims = [0, 1, 2].map((i) => span(scap, i));
  const zoneBWidth = z.B.x[1] - z.B.x[0];
  return {
    W_HS,
    W_HS_fits_upper_sub_bay: W_HS <= z.A_upper_sub_bay.x[1] - z.A_upper_sub_bay.x[0] + 1e-9,
    tegVariants,
    flange: {
      x: [hs.min[0], hs.max[0]], width: span(hs, 0),
      margin_x_low: hs.min[0] - z.A.x[0], margin_x_high: z.A.x[1] - hs.max[0],
      fits: hs.min[0] >= z.A.x[0] && hs.max[0] <= z.A.x[1] && hs.max[1] <= z.A.y[1]
    },
    zoneB: {
      width: zoneBWidth, holder_width: span(hold, 0), supercap_dims_assumed: scapDims,
      side_by_side_margin: zoneBWidth - span(hold, 0) - Math.min(...scapDims)
    },
    logo: {
      margin_from_zone_a: z.logo_safe_zone.x[0] - z.A.x[1],
      margin_from_rf_window: z.rf_window.x[0] - z.logo_safe_zone.x[1]
    },
    g1: { envelope_top_to_pod: pod.min[2] - z.pcb_envelope_g1.z[1] },
    impact_shadow: ep.Z_wbeam_wave - ep.Z_max
  };
}

/** Cross-check analytic registry figures against the Blender mesh report. */
export function compareWithGeometryReport(sp, rep, tol = 1e-4) {
  const c = rep.checks;
  const rows = [];
  const add = (name, a, b) => rows.push({ name, js: a, blender: b, pass: Math.abs(a - b) <= tol });
  add("W_HS (formula vs mesh)", sp.W_HS, c.measured_parameters.values.W_HS);
  sp.tegVariants.forEach((v, i) => add(`Z_clearance @ t_TEG ${v.t_TEG}`, v.Z_clearance, c.z_stack_teg_variants.variants[i].Z_clearance_formula));
  add("Z_stack @ 3.4 (formula vs mesh)", sp.tegVariants[0].Z_stack, c.measured_parameters.values.Z_stack_mesh);
  add("Flange width", sp.flange.width, c.G5_heatsink_flange.flange_width_x);
  add("Flange margin low", sp.flange.margin_x_low, c.G5_heatsink_flange.margin_x_low);
  add("Flange margin high", sp.flange.margin_x_high, c.G5_heatsink_flange.margin_x_high);
  add("Zone B side-by-side margin", sp.zoneB.side_by_side_margin, c.G4_zone_b.side_by_side_in_x_margin_mm);
  add("Logo margin from Zone A", sp.logo.margin_from_zone_a, c.logo_safe_zone.margin_from_zone_a_edge_mm);
  add("Logo margin from RF window", sp.logo.margin_from_rf_window, c.logo_safe_zone.margin_from_rf_window_mm);
  add("G1 envelope top to pod", sp.g1.envelope_top_to_pod, c.G1_pcb_envelope.gap_envelope_top_to_pod_mm);
  add("Impact shadow", sp.impact_shadow, c.mounting_context.impact_shadow_mm);
  return rows;
}
