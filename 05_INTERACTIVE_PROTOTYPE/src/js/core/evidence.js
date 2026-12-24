// Evidence vocabulary (M3 CP1; amendment D). Every displayed metric carries one of these labels.
// "Verified" must say WHAT was verified. Verification scopes are limited to what this project has
// actually done: there is no scope for physical testing, certification or commercial validation,
// so the code cannot label anything that way.

export const KINDS = Object.freeze({
  verified:  { label: "Verified",            note: "Checked against the named reference; see scope" },
  catalogue: { label: "Catalogue reference", note: "Dated public listing; not a supplier quotation" },
  calculated:{ label: "Calculated",          note: "Documented formula applied to the stated inputs" },
  assumed:   { label: "Assumed",             note: "Working assumption without a supporting source" },
  simulated: { label: "Simulated",           note: "Output of a conceptual simulation or demonstration logic" },
  pending:   { label: "Pending validation",  note: "Requires physical, engineering or authority validation" }
});

export const SCOPES = Object.freeze({
  computational: "Computational verification: the code reproduces the documented formula or an independent reference. Not physical or scientific validation.",
  source:        "Source checked: the value matches the cited source document. The source itself is not independently validated.",
  supplier_price:"Supplier price checked: matches a dated public listing. Not a quotation, negotiated price or procurement estimate."
});

/** Build and check an evidence record. Throws on a misuse that would overstate the evidence. */
export function evidence(kind, { scope = null, detail = "" } = {}) {
  if (!(kind in KINDS)) throw new Error(`Unknown evidence kind "${kind}"`);
  if (kind === "verified") {
    if (!scope) throw new Error('"Verified" requires a scope stating what was verified');
    if (!(scope in SCOPES)) throw new Error(`Unknown verification scope "${scope}"`);
  } else if (scope) {
    throw new Error(`Scope is only used with "Verified" (got kind "${kind}")`);
  }
  const k = KINDS[kind];
  const label = kind === "verified" ? `Verified · ${scope === "computational" ? "computational" : scope === "source" ? "source" : "supplier listing"}` : k.label;
  return Object.freeze({ kind, label, scope, explanation: scope ? SCOPES[scope] : k.note, detail });
}

/** Map an engine evidence string (e.g. OUTPUT_META[x].evidence) to a kind, keeping the original text. */
export function fromEngineText(text = "") {
  const t = text.toLowerCase();
  const kind = t.startsWith("calculated") ? "calculated" : t.startsWith("assumed") ? "assumed"
    : t.startsWith("simulated") ? "simulated" : t.includes("pending") ? "pending" : "calculated";
  return evidence(kind, { detail: text });
}

/** DOM helper: <span class="evidence"><span class="evidence__kind">Label</span> detail</span> (no innerHTML). */
export function renderEvidence(rec, doc = document) {
  const wrap = doc.createElement("span");
  wrap.className = "evidence";
  const k = doc.createElement("span");
  k.className = "evidence__kind";
  k.dataset.kind = rec.kind;
  k.textContent = rec.label;
  k.title = rec.explanation;
  wrap.append(k);
  if (rec.detail) wrap.append(doc.createTextNode(rec.detail));
  return wrap;
}
