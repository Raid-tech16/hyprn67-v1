// Engineering engine adapter (M3 CP1). Thin by design: no formulas, no constants, no rounding.
// The M2a engine (04_ENGINEERING_ENGINE/src/engine.js) is the only source of engineering results.
// Financial metrics never appear here (SRC-05 §3.4: the Engineering Lab is technical only).

import {
  runScenario, validateInputs, SOURCE_DEFAULTS, SLIDER_RANGES, INPUT_UNITS, OUTPUT_META,
  ENGINE_VERSION, VERIFICATION_STATUS
} from "h67/eng/engine.js";
import { MODES, STATE_DEFAULTS, EVIDENCE as STATE_EVIDENCE, TMC_DECISIONS, operatingMode, resolveMaintenanceImpact } from "h67/eng/states.js";
import { getData } from "../render/assets.js";
import { fromEngineText } from "../core/evidence.js";

export const ENGINE = Object.freeze({ version: ENGINE_VERSION, status: VERIFICATION_STATUS });

/** Input catalogue for building controls: defaults, units and source slider ranges (read-only). */
export const INPUTS = Object.freeze(Object.fromEntries(Object.keys(SOURCE_DEFAULTS).map((k) => [k, Object.freeze({
  key: k, default: SOURCE_DEFAULTS[k], unit: INPUT_UNITS[k] ?? null, range: SLIDER_RANGES[k] ?? null
})])));

/**
 * Run one scenario. Returns the engine result plus presentation metadata.
 * { ok, inputs, outputs, derived, warnings, errors, meta, evidence: { [outputKey]: evidenceRecord }, engine }
 * Invalid input never throws: ok=false with field-level errors ({ key, code, message }).
 */
export function runEngineering(overrides = {}) {
  const r = runScenario(overrides);
  const evidence = r.ok ? Object.fromEntries(Object.entries(OUTPUT_META).map(([k, m]) => [k, fromEngineText(m.evidence)])) : {};
  return { ...r, errors: r.errors ?? [], meta: OUTPUT_META, evidence, engine: ENGINE };
}

/** Validate a complete input set without running (for live form feedback). */
export const validate = (fullInputs) => validateInputs(fullInputs);

/** Named presets (target_breeze, dead_still, slipstream, monsoon, ptfe_short) from the engine's data file. */
export async function presets() { return (await getData("engineering_presets")).presets; }

/**
 * Operating-state logic (normal / maintenance / emergency) for TMC and Lifecycle; labelled Simulated.
 * M5 CP1 adds the engine's existing TMC decision function for maintenance-period impacts (no new logic).
 */
export const states = Object.freeze({ MODES, STATE_DEFAULTS, evidence: STATE_EVIDENCE, TMC_DECISIONS, operatingMode, resolveMaintenanceImpact });

// ---- M4 CP2 additions (Engineering Lab). Still no formulas: data access and engine calls only.

/** The four environment presets offered in the Lab, in display order (keys of engineering_presets.json). */
export const LAB_PRESETS = Object.freeze(["target_breeze", "dead_still", "slipstream", "monsoon"]);

/** The whole presets file: presets plus source-stated reference values with their printed decimals (D12). */
export const presetFile = () => getData("engineering_presets");

/**
 * Frozen-model spatial figures: spatial.computeSpatial() on the frozen component registry, i.e. the approved
 * design as modelled in 3D. Independent of Lab inputs and of any design what-if (the 3D model never changes).
 */
let spatialP = null;
export function frozenSpatial() {
  return (spatialP ??= Promise.all([getData("component_registry"), import("h67/eng/spatial.js")]).then(([reg, sp]) =>
    Object.freeze({ spatial: sp.computeSpatial(reg), config: reg.checks_config, params: reg.engine_parameters })));
}
