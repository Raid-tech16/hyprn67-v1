// HYPRN-67 M2b cost engine: shared money and discounting helpers (pure, no I/O).
// Money is kept at full floating-point precision; round only for display (toSen).

export class FinError extends Error {
  constructor(code, message, path = null) {
    super(message);
    this.name = "FinError";
    this.code = code;
    this.path = path;
  }
}

export function requireFinite(v, path, { min = -Infinity, max = Infinity, integer = false, allowNull = false } = {}) {
  if (v === null || v === undefined) {
    if (allowNull) return v;
    throw new FinError("MISSING_INPUT", `${path} is required`, path);
  }
  if (typeof v !== "number" || !Number.isFinite(v)) throw new FinError("NOT_FINITE", `${path} must be a finite number`, path);
  if (integer && !Number.isInteger(v)) throw new FinError("NOT_INTEGER", `${path} must be an integer`, path);
  if (v < min || v > max) throw new FinError("OUT_OF_RANGE", `${path} = ${v} is outside [${min}, ${max}]`, path);
  return v;
}

export function requireRate(v, path) {
  // fraction in [0, 1)
  return requireFinite(v, path, { min: 0, max: 0.999999999 });
}

export const toSen = (v) => (v === null || v === undefined ? v : Math.round(v * 100) / 100);

// Present-value factor for a year-end cash flow at year t.
export const df = (r, t) => 1 / Math.pow(1 + r, t);

// Capital recovery factor; r = 0 gives 1/n.
export function crf(r, n) {
  requireFinite(n, "years", { min: 1, integer: true });
  if (r === 0) return 1 / n;
  const a = Math.pow(1 + r, n);
  return (r * a) / (a - 1);
}

// Interpolated payback: first time cumulative inflow reaches the investment.
// flows[t-1] is the cash flow at the end of year t. Returns null when not reached.
export function paybackYears(investment, flows) {
  if (investment <= 0) return 0;
  let cum = 0;
  for (let t = 1; t <= flows.length; t++) {
    const f = flows[t - 1];
    const prev = cum;
    cum += f;
    if (f > 0 && cum >= investment) return t - 1 + (investment - prev) / f;
  }
  return null;
}

export function deepMerge(base, over, path = "") {
  // Applies an override object onto a deep copy of base. Unknown keys are an error.
  const out = structuredClone(base);
  if (!over) return out;
  for (const [k, v] of Object.entries(over)) {
    const p = path ? `${path}.${k}` : k;
    if (!(k in out)) throw new FinError("UNKNOWN_INPUT", `Unknown input ${p}`, p);
    if (v && typeof v === "object" && !Array.isArray(v) && out[k] && typeof out[k] === "object" && !Array.isArray(out[k])) {
      out[k] = deepMerge(out[k], v, p);
    } else {
      out[k] = structuredClone(v);
    }
  }
  return out;
}
