// HYPRN-67 engineering calculation engine (M2a).
// Pure ES module: no DOM, no rendering, no I/O. Runs in the browser and any ES2020 runtime.
//
// SECTION A is a verbatim transcription of SRC-03 pp. 6-8 ("Exact Calculation Engine").
// Constants, units and equations are unchanged; only line breaks from the PDF
// extract were rejoined. Do not edit Section A without a recorded source revision.
// SECTION B adds input validation, evidence labels and derived reserve figures
// around Section A without altering its results.
//
// Status: computational verification only (code reproduces the documented formula
// and an independent Python reference). Not physical or scientific validation.

// ============================================================ SECTION A (SRC-03 verbatim)
export const SOURCE_DEFAULTS = Object.freeze({
  // Environment
  T_rail: 58.0,        // °C
  T_air: 33.0,         // °C
  h: 11.5,             // W/(m²·K)
  t_sun: 5.0,          // h/day
  // Thermal stack constants
  A_TEG: 0.0016,       // m² (40 x 40 mm SP1848-27145)
  R_TEG: 2.00,         // K/W
  t_pad: 1.0,          // mm
  t_base: 3.0,         // mm
  t_TIM1: 0.1,         // mm
  t_TEG: 3.4,          // mm
  t_TIM2: 0.1,         // mm
  t_HS_base: 3.0,      // mm
  Z_max: 40.0,         // mm
  Z_wbeam_wave: 83.0,  // mm (AASHTO M180 recessed wave depth)
  k_pad: 3.0,          // W/(m·K)
  k_Al: 167.0,         // W/(m·K)
  k_TIM1: 3.0,         // W/(m·K)
  k_Cu: 400.0,         // W/(m·K)
  k_PTFE: 0.25,        // W/(m·K)
  R_contact: 0.26,     // K/W
  R_TIM2: 0.05,        // K/W
  // Copper heatsink geometry (Zone A)
  N_f: 8,              // count
  t_f: 1.0,            // mm
  H_f: 27.0,           // mm
  s_f: 6.0,            // mm
  L_HS: 50.0,          // mm
  // PTFE thermal break (conservative full-perimeter estimate)
  P_outer: 420.0,      // mm
  w_lip: 3.0,          // mm
  t_PTFE: 3.0,         // mm (0 = no gasket / Al-to-Al short)
  // Electrical, operating modes & LiFePO4 battery (Unidirectional +X Rev B+ Pod)
  alpha: 0.0485,       // V/K
  R_int: 4.0,          // Ohms
  eta_PMIC: 0.65,      // ratio
  E_piezo_day: 2.34,   // mWh/day
  E_out: 23.81,        // mWh/day (Normal white mode; single +X pod; NFC/reed standby = 0 µA)
  P_maint_avg: 25.0,   // mW (15% duty 590 nm amber roadwork strobe + 15-min LoRa, ADXL362 muted)
  P_emerg_avg: 32.31,  // mW (20% duty 625 nm red strobe + 1-min LoRa alerts)
  V_nom: 3.2,          // V
  C_mAh: 1500,         // mAh
  DoD: 0.70,           // ratio
  dT_target: 8.0,      // °C
  // Rev B+ Runway-Ramp Optical & Impact Geometry
  toe_out_deg: 4.0,    // deg outward from +X guardrail axis
  tir_fwhm_deg: 15.0,  // deg narrow-beam TIR lens FWHM
  ramp_deg: 18.0,      // deg CNC impact deflection ramp (<= 20 deg)
  pocket_recess: 7.0,  // mm recessed matte-black anti-glare optical pocket
  driver_dist_m: 120.0,// m reference oncoming driver distance
  lane_offset_m: 3.5   // m lateral distance from guardrail to Lane 1 eye-line
});

export function calculateTKHEH(p) {
  // 1. Mechanical clearance & W-beam shadow checks (mm)
  const W_HS = p.N_f * p.t_f + (p.N_f - 1) * p.s_f;
  const Z_stack = p.t_pad + p.t_base + p.t_TIM1 + p.t_TEG + p.t_TIM2 + p.t_HS_base + p.H_f;
  const Z_clearance = p.Z_max - Z_stack;
  const Z_shadow = p.Z_wbeam_wave - p.Z_max; // 43.0 mm recessed behind W-beam crests

  // 2. Hot-side series thermal resistance (K/W)
  const R_pad = (p.t_pad / 1000) / (p.k_pad * p.A_TEG);
  const R_base = (p.t_base / 1000) / (p.k_Al * p.A_TEG);
  const R_TIM1 = (p.t_TIM1 / 1000) / (p.k_TIM1 * p.A_TEG);
  const R_hot = R_pad + R_base + R_TIM1 + p.R_contact;

  // 3. Copper heatsink area (m²), fin efficiency & R_HS (K/W)
  const L_m = p.L_HS / 1000;
  const H_m = p.H_f / 1000;
  const t_m = p.t_f / 1000;
  const s_m = p.s_f / 1000;
  const A_sides = 2 * p.N_f * L_m * H_m;
  const A_tips = p.N_f * t_m * L_m;
  const A_base_exp = (p.N_f - 1) * s_m * L_m;
  const A_HS = A_sides + A_tips + A_base_exp;
  const m = Math.sqrt((2 * p.h) / (p.k_Cu * t_m));
  const mH = m * H_m;
  const eta_f = mH > 0 ? Math.tanh(mH) / mH : 1;
  const R_HS = 1 / (p.h * eta_f * A_HS);

  // 4. Thermal divider, PTFE perimeter break & target check
  const dT_total = Math.max(0, p.T_rail - p.T_air);
  const R_total = R_hot + p.R_TEG + p.R_TIM2 + R_HS;
  const A_gasket = (p.P_outer / 1000) * (p.w_lip / 1000);
  const R_PTFE = p.t_PTFE > 0
    ? (p.t_PTFE / 1000) / (p.k_PTFE * A_gasket)
    : (0.003) / (p.k_Al * A_gasket); // Al-to-Al direct short (~0.0143 K/W)
  const dT_TEG = p.t_PTFE > 0
    ? dT_total * (p.R_TEG / R_total)
    : dT_total * (p.R_TEG / R_total) * (R_PTFE / (R_PTFE + R_hot));
  const R_total_max = p.dT_target > 0 ? p.R_TEG * (dT_total / p.dT_target) : Infinity;
  const R_HS_max = R_total_max - (R_hot + p.R_TEG + p.R_TIM2);

  // 5. Electrical harvest & daily energy balance
  const V_oc = p.alpha * dT_TEG;
  const P_TEG = ((V_oc * V_oc) / (4 * p.R_int)) * 1000; // mW
  const E_TEG_day = P_TEG * p.t_sun * p.eta_PMIC;      // mWh/day
  const E_in = E_TEG_day + p.E_piezo_day;              // mWh/day
  const E_net = E_in - p.E_out;                        // mWh/day
  const margin_pct = (E_net / p.E_out) * 100;          // %

  // 6. Battery reserve & mode autonomies
  const E_batt_usable = p.V_nom * p.C_mAh * p.DoD;     // 3,360 mWh
  const N_monsoon = E_batt_usable / p.E_out;           // 141.1 days (Normal White)
  const t_maint_hr = E_batt_usable / p.P_maint_avg;    // 134.4 hours (Maintenance Amber 590 nm)
  const t_emerg_hr = E_batt_usable / p.P_emerg_avg;    // 104.0 hours (Emergency Red 625 nm)

  // 7. Rev B+ Optical Sightline & Impact Deflection Physics
  const sightline_deg = Math.atan2(p.lane_offset_m, p.driver_dist_m) * (180 / Math.PI);
  const sigma_deg = p.tir_fwhm_deg / (2 * Math.sqrt(2 * Math.LN2));
  const angular_err_deg = Math.abs(p.toe_out_deg - sightline_deg);
  const eye_candela_pct = Math.exp(-0.5 * Math.pow(angular_err_deg / sigma_deg, 2)) * 100;
  const omega_tir = 2 * Math.PI * (1 - Math.cos((p.tir_fwhm_deg / 2) * (Math.PI / 180)));
  const tir_axial_gain = Math.PI / omega_tir; // ~58.4x over Lambertian
  const normal_force_reduction_pct = (1 - Math.sin(p.ramp_deg * Math.PI / 180)) * 100; // 69.1%

  return {
    W_HS, Z_stack, Z_clearance, Z_shadow,
    R_hot, A_HS_cm2: A_HS * 10000, eta_f_pct: eta_f * 100,
    R_HS, R_HS_max, R_PTFE, dT_total, dT_TEG,
    V_oc, P_TEG, E_TEG_day, E_in, E_net, margin_pct,
    E_batt_usable, N_monsoon, t_maint_hr, t_emerg_hr,
    sightline_deg, eye_candela_pct, tir_axial_gain, normal_force_reduction_pct,
    checks: {
      widthPass: W_HS <= 55.0,
      depthPass: Z_clearance >= 2.0,
      thermalPass: dT_TEG >= p.dT_target,
      gasketPass: R_PTFE >= 5.0,
      energyPass: E_net > 0,
      opticalPass: eye_candela_pct >= 80.0,
      impactShadowPass: Z_shadow >= 35.0 && p.ramp_deg <= 20.0
    }
  };
}

// ============================================================ SECTION B (HYPRN-67 additions)
export const ENGINE_VERSION = "M2a-r1 (2026-12-14)";
export const VERIFICATION_STATUS =
  "Computational verification only: code reproduces the SRC-03 formulas and an independent Python reference. " +
  "Not physical or scientific validation; no prototype has been measured.";

// Source slider ranges (SRC-03 p.5). Values outside produce a warning, not a rejection.
export const SLIDER_RANGES = Object.freeze({
  T_rail: [30, 75], T_air: [20, 42], h: [5, 30], t_sun: [0, 8],
  N_f: [4, 14], t_f: [0.5, 2.0], H_f: [10, 30], s_f: [2.0, 10.0], t_PTFE: [0, 5.0],
  eta_PMIC: [0.40, 0.85], E_piezo_day: [0, 10], E_out: [10, 60], C_mAh: [500, 3000], DoD: [0.50, 0.90]
});

export const INPUT_UNITS = Object.freeze({
  T_rail: "°C", T_air: "°C", h: "W/(m²·K)", t_sun: "h/day", A_TEG: "m²", R_TEG: "K/W",
  t_pad: "mm", t_base: "mm", t_TIM1: "mm", t_TEG: "mm", t_TIM2: "mm", t_HS_base: "mm", Z_max: "mm", Z_wbeam_wave: "mm",
  k_pad: "W/(m·K)", k_Al: "W/(m·K)", k_TIM1: "W/(m·K)", k_Cu: "W/(m·K)", k_PTFE: "W/(m·K)", R_contact: "K/W", R_TIM2: "K/W",
  N_f: "count", t_f: "mm", H_f: "mm", s_f: "mm", L_HS: "mm", P_outer: "mm", w_lip: "mm", t_PTFE: "mm",
  alpha: "V/K", R_int: "Ω", eta_PMIC: "ratio", E_piezo_day: "mWh/day", E_out: "mWh/day", P_maint_avg: "mW", P_emerg_avg: "mW",
  V_nom: "V", C_mAh: "mAh", DoD: "ratio", dT_target: "°C", toe_out_deg: "deg", tir_fwhm_deg: "deg", ramp_deg: "deg",
  pocket_recess: "mm", driver_dist_m: "m", lane_offset_m: "m"
});

const POSITIVE = ["h", "A_TEG", "R_TEG", "k_pad", "k_Al", "k_TIM1", "k_Cu", "k_PTFE", "t_f", "H_f", "s_f", "L_HS",
  "P_outer", "w_lip", "R_int", "E_out", "P_maint_avg", "P_emerg_avg", "V_nom", "C_mAh", "driver_dist_m", "alpha"];
const NON_NEGATIVE = ["t_sun", "t_pad", "t_base", "t_TIM1", "t_TEG", "t_TIM2", "t_HS_base", "Z_max", "Z_wbeam_wave",
  "R_contact", "R_TIM2", "t_PTFE", "E_piezo_day", "dT_target", "lane_offset_m", "pocket_recess"];

/** Validate a full parameter set. Hard errors make the scenario invalid; warnings are reported alongside results. */
export function validateInputs(p) {
  const errors = [];
  const warnings = [];
  for (const k of Object.keys(p)) {
    if (!(k in SOURCE_DEFAULTS)) errors.push({ key: k, code: "unknown_input", message: `Unknown input "${k}"` });
  }
  for (const k of Object.keys(SOURCE_DEFAULTS)) {
    const v = p[k];
    if (typeof v !== "number" || !Number.isFinite(v)) {
      errors.push({ key: k, code: "not_finite", message: `${k} must be a finite number` });
    }
  }
  if (errors.length) return { ok: false, errors, warnings };
  for (const k of POSITIVE) if (!(p[k] > 0)) errors.push({ key: k, code: "must_be_positive", message: `${k} must be > 0 (${INPUT_UNITS[k]})` });
  for (const k of NON_NEGATIVE) if (p[k] < 0) errors.push({ key: k, code: "must_be_non_negative", message: `${k} must be ≥ 0 (${INPUT_UNITS[k]})` });
  if (!Number.isInteger(p.N_f) || p.N_f < 1) errors.push({ key: "N_f", code: "fin_count", message: "N_f must be an integer ≥ 1" });
  if (p.t_sun > 24) errors.push({ key: "t_sun", code: "exceeds_day", message: "t_sun cannot exceed 24 h/day" });
  if (!(p.eta_PMIC > 0 && p.eta_PMIC <= 1)) errors.push({ key: "eta_PMIC", code: "ratio_range", message: "eta_PMIC must be in (0, 1]" });
  if (!(p.DoD > 0 && p.DoD <= 1)) errors.push({ key: "DoD", code: "ratio_range", message: "DoD must be in (0, 1]" });
  if (!(p.tir_fwhm_deg > 0 && p.tir_fwhm_deg < 180)) errors.push({ key: "tir_fwhm_deg", code: "angle_range", message: "tir_fwhm_deg must be in (0, 180)" });
  if (!(p.ramp_deg >= 0 && p.ramp_deg <= 90)) errors.push({ key: "ramp_deg", code: "angle_range", message: "ramp_deg must be in [0, 90]" });
  if (p.T_rail < -40 || p.T_rail > 120 || p.T_air < -40 || p.T_air > 120) {
    errors.push({ key: "T_rail/T_air", code: "temperature_range", message: "Temperatures outside -40..120 °C are outside the model's intended use" });
  }
  for (const [k, [lo, hi]] of Object.entries(SLIDER_RANGES)) {
    if (p[k] < lo || p[k] > hi) warnings.push({ key: k, code: "outside_source_range", message: `${k} = ${p[k]} is outside the SRC-03 slider range ${lo}–${hi} ${INPUT_UNITS[k]}` });
  }
  if (p.T_rail <= p.T_air) warnings.push({ key: "T_rail", code: "no_gradient", message: "T_rail ≤ T_air: the model clamps ΔT to 0, so TEG harvest is zero" });
  if (p.t_PTFE === 0) warnings.push({ key: "t_PTFE", code: "ptfe_short_demo", message: "t_PTFE = 0 selects the source's Al-to-Al short-circuit demonstration path" });
  return { ok: errors.length === 0, errors, warnings };
}

const L_MODEL = "Calculated (SRC-03 model)";
const L_REL = "Calculated (SRC-03 model): relative model output, not measured visibility or crash protection";
const L_RES = "Calculated (SRC-03 model): theoretical; self-discharge, temperature and BMS quiescent draw not modelled";
const L_GEO = "Calculated (geometry formula)";

export const OUTPUT_META = Object.freeze({
  W_HS: { unit: "mm", label: "Heatsink fin array width", evidence: L_GEO },
  Z_stack: { unit: "mm", label: "Z thermal stack height", evidence: L_GEO },
  Z_clearance: { unit: "mm", label: "Front clearance to Z_max", evidence: L_GEO },
  Z_shadow: { unit: "mm", label: "Impact shadow behind W-beam crests", evidence: L_GEO },
  R_hot: { unit: "K/W", label: "Hot-side series resistance", evidence: L_MODEL },
  A_HS_cm2: { unit: "cm²", label: "Heatsink wetted area", evidence: L_MODEL },
  eta_f_pct: { unit: "%", label: "Fin efficiency", evidence: L_MODEL },
  R_HS: { unit: "K/W", label: "Heatsink convective resistance", evidence: L_MODEL },
  R_HS_max: { unit: "K/W", label: "Max heatsink resistance for ΔT target", evidence: L_MODEL },
  R_PTFE: { unit: "K/W", label: "PTFE gasket resistance", evidence: L_MODEL },
  dT_total: { unit: "°C", label: "Rail-to-air temperature difference", evidence: L_MODEL },
  dT_TEG: { unit: "°C", label: "Temperature difference across TEG", evidence: L_MODEL },
  V_oc: { unit: "V", label: "TEG open-circuit voltage", evidence: L_MODEL },
  P_TEG: { unit: "mW", label: "TEG matched-load power", evidence: L_MODEL },
  E_TEG_day: { unit: "mWh/day", label: "TEG energy after PMIC", evidence: L_MODEL },
  E_in: { unit: "mWh/day", label: "Total harvested energy", evidence: L_MODEL },
  E_net: { unit: "mWh/day", label: "Net daily energy balance", evidence: L_MODEL },
  margin_pct: { unit: "%", label: "Net margin relative to load", evidence: L_MODEL },
  E_batt_usable: { unit: "mWh", label: "Usable battery energy", evidence: L_RES },
  N_monsoon: { unit: "days", label: "Zero-harvest autonomy at Normal load (source name N_monsoon)", evidence: L_RES },
  t_maint_hr: { unit: "h", label: "Maintenance (amber) autonomy, zero harvest", evidence: L_RES },
  t_emerg_hr: { unit: "h", label: "Emergency (red) autonomy, zero harvest", evidence: L_RES },
  sightline_deg: { unit: "deg", label: "Driver sightline angle", evidence: L_MODEL },
  eye_candela_pct: { unit: "%", label: "Relative peak intensity at driver eye", evidence: L_REL },
  tir_axial_gain: { unit: "×", label: "TIR axial gain over Lambertian", evidence: L_REL },
  normal_force_reduction_pct: { unit: "%", label: "Ramp normal-force reduction (1 − sin θ)", evidence: L_REL }
});

/**
 * Run one scenario: defaults ⊕ overrides → validated inputs → Section A results + derived figures.
 * Never throws for bad user input; returns { ok:false, errors } instead.
 */
export function runScenario(overrides = {}) {
  const inputs = { ...SOURCE_DEFAULTS, ...overrides };
  const validation = validateInputs(inputs);
  if (!validation.ok) {
    return { ok: false, inputs, errors: validation.errors, warnings: validation.warnings, status: VERIFICATION_STATUS };
  }
  const outputs = calculateTKHEH(inputs);
  const depleting = outputs.E_net < 0;
  const derived = {
    reserve_zero_harvest_days: outputs.N_monsoon,
    reserve_zero_harvest_label: "Zero-harvest autonomy: usable energy ÷ E_out (source variable N_monsoon). Assumes no harvesting at all.",
    reserve_scenario_days: depleting ? outputs.E_batt_usable / -outputs.E_net : null,
    reserve_scenario_label: depleting
      ? "Scenario reserve: usable energy ÷ |E_net| of this scenario (battery drains only by the deficit)."
      : "Scenario is net-positive under this model: no battery depletion is predicted (E_net ≥ 0).",
    reserve_evidence: L_RES,
    t_maint_days: outputs.t_maint_hr / 24,
    t_emerg_days: outputs.t_emerg_hr / 24
  };
  return {
    ok: true, inputs, outputs, derived,
    warnings: validation.warnings, meta: OUTPUT_META,
    engine: ENGINE_VERSION, status: VERIFICATION_STATUS
  };
}
