// Display formatting only (M3 CP1). Engines keep full precision; rounding happens here, at render time,
// and formatted strings are never fed back into a calculation. Missing or non-finite values show "—".
// Locale en-MY; currency shown as "RM" with a thin space. Negative values use a true minus sign.

const LOCALE = "en-MY";
const MINUS = "−";
const NBSP = " ";
const cache = new Map();
const nf = (min, max) => {
  const k = `${min}:${max}`;
  if (!cache.has(k)) cache.set(k, new Intl.NumberFormat(LOCALE, { minimumFractionDigits: min, maximumFractionDigits: max }));
  return cache.get(k);
};
const ok = (v) => typeof v === "number" && Number.isFinite(v);
const signed = (v, body) => (v < 0 ? MINUS : "") + body(Math.abs(v));

export const DASH = "—";

/** Plain number with fixed decimals: num(1234.567, 1) -> "1,234.6" */
export function num(v, dp = 2) { return ok(v) ? signed(v, (a) => nf(dp, dp).format(a)) : DASH; }

/** Ringgit per unit (2 dp): rm(3115.17) -> "RM 3,115.17"; rm(-2180.17) -> "−RM 2,180.17" */
export function rm(v, dp = 2) { return ok(v) ? signed(v, (a) => `RM${NBSP}${nf(dp, dp).format(a)}`) : DASH; }

/** Ringgit totals (whole ringgit): rmTotal(19999.1) -> "RM 19,999" */
export function rmTotal(v) { return rm(v, 0); }

/** Value already in percent: pct(12.34) -> "12.3 %" */
export function pct(v, dp = 1) { return ok(v) ? `${num(v, dp)}${NBSP}%` : DASH; }

/** Ratio to percent: ratioPct(0.15) -> "15.0 %" */
export function ratioPct(v, dp = 1) { return ok(v) ? pct(v * 100, dp) : DASH; }

/** Quantity with unit: qty(141.07, "days", 1) -> "141.1 days" */
export function qty(v, unit, dp = 2) { return ok(v) ? `${num(v, dp)}${unit ? NBSP + unit : ""}` : DASH; }

/** Years, e.g. payback; null (never pays back) is shown as the caller's note, default "not reached" */
export function years(v, dp = 1, never = "not reached") { return v === null ? never : qty(v, "years", dp); }
