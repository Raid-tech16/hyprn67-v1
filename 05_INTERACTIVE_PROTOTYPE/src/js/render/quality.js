// Quality policy for the shared 3D renderer (M3 CP3). Pure functions: no WebGL, testable.
//
// Priority (Director, CP3): smoothness and stability > functional correctness > usability and
// accessibility > visual quality > cinematic complexity. So the policy degrades resolution first,
// then the model variant, and finally returns to the still image rather than show a struggling scene.
//
// URL flag ?quality=high|medium|low|off overrides the automatic choice (review and testing).
// "off" is the forced fallback: Three.js is never loaded and the still stays.

export const TIERS = Object.freeze({
  high:   Object.freeze({ name: "high",   dprCap: 2,    antialias: true,  variant: "balanced", fpsCap: 60 }),
  medium: Object.freeze({ name: "medium", dprCap: 1.25, antialias: true,  variant: "balanced", fpsCap: 60 }),
  low:    Object.freeze({ name: "low",    dprCap: 1,    antialias: false, variant: "lite",     fpsCap: 30 })
});

/** Resolution steps the adaptive controller walks down (fraction of the tier's DPR); the floor is 0.75 px/px. */
export const DPR_STEPS = Object.freeze([1, 0.85, 0.7]);
export const DPR_FLOOR = 0.75;

/** ?quality= value, or null. */
export function qualityOverride(search = location.search) {
  const m = /[?&]quality=(high|medium|low|off)\b/.exec(search);
  return m ? m[1] : null;
}

const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render|microsoft basic/i;
const INTEGRATED = /intel|uhd|iris|hd graphics|mali|adreno|powervr|videocore/i;

/**
 * Tier from what the browser reports. gpu is the WebGL renderer string ("" before a context exists).
 * Returns a tier name or "off" (software rendering: the still is better than a slow software scene).
 */
export function pickTier({ gpu = "", cores = 4, memory = 8, saveData = false, override = null } = {}) {
  if (override) return override;
  if (SOFTWARE.test(gpu)) return "off";
  if (saveData || memory <= 4 || cores <= 2) return "low";
  if (!gpu || INTEGRATED.test(gpu)) return "medium";   // unknown GPU: assume integrated graphics
  return "high";
}

/** Device pixel ratio for a tier at an adaptive step. */
export function dprFor(tier, step = 0, deviceDpr = globalThis.devicePixelRatio || 1) {
  const t = TIERS[tier] ?? TIERS.medium;
  const s = DPR_STEPS[Math.min(step, DPR_STEPS.length - 1)];
  return Math.max(Math.min(deviceDpr, t.dprCap) * s, Math.min(DPR_FLOOR, deviceDpr));
}

/**
 * Rendering profiles (M7 CP1 refinement, contract §25.9). A profile changes rendering workload only (pixel ratio, a
 * drawing-buffer budget, particle and streak counts): never narrative, text, engines, data or functional behaviour.
 * Both keep the tier's antialiasing, so a switch applies live without a new WebGL context.
 * - balanced: DPR cap 1.25 (and the tier's cap), drawing buffer at most 2.1 MP (the measured fill limit of the
 *   development laptop at 1920 x 1080), adaptive steps from the hero probe (measured before the story plays).
 * - high: DPR cap 2, no pixel budget, 1.5x story particles and streaks, no adaptive step (the presenter chose it).
 * Auto (default): high on a "high" tier device, otherwise balanced. No claim is made for untested hardware.
 */
export const PROFILES = Object.freeze({
  balanced: Object.freeze({ name: "balanced", dprCap: 1.25, maxPixels: 2.1e6, detail: 1, adaptive: true }),
  high:     Object.freeze({ name: "high",     dprCap: 2,    maxPixels: Infinity, detail: 1.5, adaptive: false })
});
export const PROFILE_CHOICES = Object.freeze(["auto", "balanced", "high"]);
export const PROFILE_KEY = "h67.quality";

/** The chosen profile: ?profile=, then the tab's stored choice, then "auto". */
export function readProfile(search = location.search, storage = globalThis.sessionStorage) {
  const m = /[?&]profile=(auto|balanced|high)\b/.exec(search);
  if (m) return m[1];
  try { const s = storage?.getItem(PROFILE_KEY); if (PROFILE_CHOICES.includes(s)) return s; } catch { /* storage unavailable */ }
  return "auto";
}
/** A choice resolved for a tier. Auto keeps the adaptive probe on every tier (the M3 behaviour). */
const AUTO = Object.freeze({ high: Object.freeze({ ...PROFILES.high, adaptive: true, auto: true }), balanced: Object.freeze({ ...PROFILES.balanced, auto: true }) });
export function resolveProfile(choice, tier) {
  return PROFILES[choice] ?? (tier === "high" ? AUTO.high : AUTO.balanced);
}
/** Pixel ratio for a profile at an adaptive step and a drawing size (CSS px). Floor: 0.75 px/px (or the device's). */
export function profileDpr(profile, tier, step = 0, w = 0, h = 0, deviceDpr = globalThis.devicePixelRatio || 1) {
  const p = profile ?? PROFILES.balanced, floor = Math.min(DPR_FLOOR, deviceDpr);
  const cap = p.adaptive ? Math.min(p.dprCap, (TIERS[tier] ?? TIERS.medium).dprCap) : p.dprCap;
  let d = Math.min(deviceDpr, cap) * (p.adaptive ? DPR_STEPS[Math.min(step, DPR_STEPS.length - 1)] : 1);
  if (w > 0 && h > 0 && w * h * d * d > p.maxPixels) d = Math.sqrt(p.maxPixels / (w * h));
  return Math.max(Math.round(d * 1000) / 1000, floor);
}

/**
 * Adaptive decision from a window of frame intervals (ms between consecutive rendered frames while the
 * scene is being driven). Returns "hold", "down" (next resolution step) or "fallback" (back to the still).
 */
export function adapt(intervals, { fpsCap = 60, step = 0 } = {}) {
  if (intervals.length < 30) return "hold";
  const s = [...intervals].sort((a, b) => a - b);
  const median = s[Math.floor(s.length / 2)];
  const budget = 1000 / fpsCap;
  if (median <= budget * 1.35) return "hold";
  return step < DPR_STEPS.length - 1 ? "down" : "fallback";
}
