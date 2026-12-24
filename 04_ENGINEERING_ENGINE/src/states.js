// HYPRN-67 conceptual operating-state logic (M2a, amended r2 14 Dec 2026). Pure ES module.
// Source: SRC-03 p.5 (3-state LED selector), p.26-27 (day off / night white, maintenance amber),
// SRC-03 p.2 ("temporary suppression of impact false alarms during rail work").
// The impact threshold is a configurable conceptual parameter, Pending validation (E01):
// SRC-03 states ">8 G" while the ADXL362 full-scale range is to be confirmed from the datasheet.
// No waveform validation has been physically demonstrated; this is decision logic for simulation only.
//
// r2 interpretation (director review, 14 Dec 2026): maintenance mode suppresses the local emergency
// ALARM (no red, no upstream cascade) but never discards the RECORD. An impact above threshold during
// maintenance is logged as "pending_tmc_verification" and sent as a simulated advisory uplink, so a
// human TMC operator confirms (emergency, tmc_confirmed) or dismisses it. Not modelled: the energy
// cost of that advisory uplink (not in the SRC-03 energy budget) and any automatic high-g escalation
// during maintenance (would need an invented threshold; open question for the director).
// Source note: the SRC-03 p.22 state diagram shows four states (day/night x normal/impact) and no
// maintenance state; the maintenance behaviour here follows SRC-03 p.2/p.5/p.27 text.

export const STATE_DEFAULTS = Object.freeze({
  impact_threshold_g: 8.0,        // SRC-03 ">8 G"; Pending (E01)
  sensor_full_scale_g: 8.0        // Pending datasheet (E01); used only to raise a warning
});

export const MODES = Object.freeze({
  standby_day: { led: "off", label: "Standby (daylight, LEDs off)", autonomy_key: null },
  normal_night: { led: "white", label: "Normal night guidance (white)", autonomy_key: "N_monsoon" },
  maintenance: { led: "amber", label: "Maintenance / roadwork (amber 590 nm; impact alarm suppressed, impacts logged for TMC verification)", autonomy_key: "t_maint_hr" },
  emergency: { led: "red", label: "Emergency impact (red 625 nm + LoRa alerts, simulated)", autonomy_key: "t_emerg_hr" }
});

export const EVIDENCE = "Simulated conceptual logic; threshold Pending validation (E01)";
export const TMC_DECISIONS = Object.freeze(["confirm_emergency", "dismiss"]);

/**
 * Decide the conceptual operating mode.
 * @param {{isDark:boolean, maintenanceActive:boolean, impactG:number}} s
 * @param {{impact_threshold_g?:number, sensor_full_scale_g?:number}} cfg
 * @returns {{ok:boolean, mode?:string, emergency_activated?:boolean, events?:object[], reason?:string, warnings?:string[], errors?:string[]}}
 */
export function operatingMode(s, cfg = {}) {
  const c = { ...STATE_DEFAULTS, ...cfg };
  const errors = [];
  const warnings = [];
  if (typeof s?.isDark !== "boolean") errors.push("isDark must be boolean");
  if (typeof s?.maintenanceActive !== "boolean") errors.push("maintenanceActive must be boolean");
  if (typeof s?.impactG !== "number" || !Number.isFinite(s.impactG) || s.impactG < 0) errors.push("impactG must be a finite number ≥ 0");
  if (!(c.impact_threshold_g > 0)) errors.push("impact_threshold_g must be > 0");
  if (errors.length) return { ok: false, errors };
  if (c.impact_threshold_g >= c.sensor_full_scale_g) {
    warnings.push(`Threshold ${c.impact_threshold_g} g is at or above the assumed sensor full scale ${c.sensor_full_scale_g} g: a strict ">" trigger may never fire on a saturated reading (E01, Pending).`);
  }
  const impact = s.impactG > c.impact_threshold_g;
  const events = [];
  let mode;
  let reason;
  let emergency_activated = false;
  if (s.maintenanceActive) {
    mode = "maintenance";
    if (impact) {
      events.push({
        type: "impact_during_maintenance",
        status: "pending_tmc_verification",
        g: s.impactG,
        threshold_g: c.impact_threshold_g,
        local_action: "none: amber kept, no red, no upstream cascade",
        uplink: "advisory to TMC (simulated; uplink energy not modelled)",
        evidence: EVIDENCE
      });
      reason = "Impact above threshold during maintenance: local alarm suppressed (SRC-03 p.2), event recorded for TMC human verification";
    } else {
      reason = "Maintenance trigger (NFC/reed) active";
    }
  } else if (impact) {
    mode = "emergency";
    emergency_activated = true;
    events.push({ type: "impact", activation: "automatic", g: s.impactG, threshold_g: c.impact_threshold_g, evidence: EVIDENCE });
    reason = `impactG ${s.impactG} g > threshold ${c.impact_threshold_g} g`;
  } else if (s.isDark) {
    mode = "normal_night";
    reason = "Dark and no event";
  } else {
    mode = "standby_day";
    reason = "Daylight: LEDs off (SRC-03 p.26)";
  }
  return { ok: true, mode, ...MODES[mode], emergency_activated, events, reason, warnings, evidence: EVIDENCE };
}

/**
 * Apply a TMC operator decision to a pending maintenance-impact event. Pure: returns new objects.
 * "confirm_emergency" -> emergency (activation tmc_confirmed); "dismiss" -> stays maintenance.
 * @param {object} event an "impact_during_maintenance" event from operatingMode()
 * @param {"confirm_emergency"|"dismiss"} decision
 */
export function resolveMaintenanceImpact(event, decision) {
  const errors = [];
  if (event?.type !== "impact_during_maintenance" || event?.status !== "pending_tmc_verification") {
    errors.push("event must be a pending impact_during_maintenance event");
  }
  if (!TMC_DECISIONS.includes(decision)) errors.push(`decision must be one of ${TMC_DECISIONS.join(", ")}`);
  if (errors.length) return { ok: false, errors };
  if (decision === "confirm_emergency") {
    return {
      ok: true, mode: "emergency", ...MODES.emergency, emergency_activated: true,
      event: { ...event, status: "confirmed_by_tmc", activation: "tmc_confirmed" },
      reason: "TMC operator confirmed the maintenance-period impact as an emergency", evidence: EVIDENCE
    };
  }
  return {
    ok: true, mode: "maintenance", ...MODES.maintenance, emergency_activated: false,
    event: { ...event, status: "dismissed_by_tmc" },
    reason: "TMC operator dismissed the maintenance-period impact (e.g. rail-work false alarm)", evidence: EVIDENCE
  };
}
