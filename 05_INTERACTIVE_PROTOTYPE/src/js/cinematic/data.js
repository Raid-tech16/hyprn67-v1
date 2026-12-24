// StoryData (M7 CP1, decision D-03; extended in CP2): the story's private data provider.
//
// - Private runs only: it calls the approved adapters (runEngineering; a private finance scheduler; the product
//   catalogue) with approved defaults and named presets. It never reads or writes store.engineering, store.finance
//   or store.tmc, and never uses the site's shared finance scheduler, so the story cannot change what a visitor set
//   in Explore Mode.
// - Everything is computed once, before it is shown; crossing a beat boundary computes nothing (storyboard C.1).
// - Values carry their evidence label. At a stable hold the value shown is the engine value itself (hold());
//   between holds only interpolate() may be used, and its result is flagged interpolated and must not be presented
//   as a calculated result (Director technical safeguard §4.3). CP2 shows no interpolated value at all: Act IV
//   readouts cross-fade between exact held values.
// - CP2 display strings (format()) use the Engineering Lab's own display rule: the source-stated decimals for the
//   default case (engineering_presets.json), the Lab's display table for other outputs, three significant figures
//   below 1, the entered precision for inputs, and the site number format. Parity with the Lab's rendered tiles is
//   tested for every preset (T58), so a figure in the story is the figure a visitor finds in the Lab.

const ENG_KEYS = ["dT_total", "dT_TEG", "P_TEG", "E_TEG_day", "E_in", "E_net", "margin_pct", "E_batt_usable", "N_monsoon"];
const IN_KEYS = ["T_rail", "T_air", "h", "t_sun", "E_piezo_day", "E_out"];
// The Lab's display table for outputs without a source-stated precision (sections/lab.js DP_UI; display only).
const DP_UI = { dT_total: 1, reserve_scenario_days: 1 };
const fin = (v) => typeof v === "number" && Number.isFinite(v);
const decimalsOf = (v) => { const s = String(v); const i = s.indexOf("."); return i < 0 || /e/i.test(s) ? 0 : Math.min(6, s.length - i - 1); };

export function createStoryData({
  engineering = () => import("../integration/engineering.js"),
  finance = () => import("../integration/financial.js"),
  product = () => import("../integration/product.js"),
  formatting = () => Promise.all([import("../core/format.js"), import("../ui/lab-svg.js")]),
  tmc = () => import("../tmc/sim.js"),
  lifecycle = () => import("../lifecycle/model.js"),
  storyValues = () => import("../integration/story-values.js")
} = {}) {
  let ready = null;
  const eng = new Map();            // preset -> frozen { inputs, outputs, derived, evidence }
  let fin_ = null;                  // frozen default projection (private scheduler), or null if unavailable
  let fin2_ = null;                 // CP3: the example corridor case (second private scheduler), or null
  let cat = null;                   // { subsystems: Map(id -> { label, ids }), nominalBodyMm, layer1 } or null
  let F = null;                     // { num, DASH, signGlyph, DP, inputKeys }
  const ops_ = new Map();           // CP3: TMC scenario id -> private guided run
  let service_ = null, SV_ = null, cp3err = null;
  const stats = { engineeringRuns: 0, financeRuns: 0, tmcRuns: 0, ms: 0 };

  async function load() {
    const t0 = performance.now();
    const [E, [fmtMod, svgMod]] = await Promise.all([engineering(), formatting()]);
    const file = await E.presetFile();
    const DP = {};
    for (const r of file.source_stated_values ?? []) if (r.case === "target_breeze") DP[r.key.replace(/^derived\./, "")] = r.decimals;
    const UNIT = (u) => (u === "deg" ? "°" : u === "ratio" || u === "count" ? "" : u ?? "");   // the Lab's unit rule
    F = { num: fmtMod.num, DASH: fmtMod.DASH, signGlyph: svgMod.signGlyph, DP, inputKeys: new Set(Object.keys(E.INPUTS)),
      unit: (k) => UNIT(E.INPUTS[k]?.unit) };
    for (const p of E.LAB_PRESETS) {
      const r = E.runEngineering(file.presets[p]?.inputs ?? {});
      stats.engineeringRuns++;
      if (!r.ok) continue;
      eng.set(p, Object.freeze({
        preset: p, label: file.presets[p]?.label ?? p,
        inputs: Object.freeze(Object.fromEntries(IN_KEYS.map((k) => [k, r.inputs[k]]))),
        outputs: Object.freeze(Object.fromEntries(ENG_KEYS.map((k) => [k, r.outputs[k]]))),
        derived: Object.freeze({ reserve_scenario_days: r.derived?.reserve_scenario_days ?? null }),
        evidence: Object.freeze(Object.fromEntries(ENG_KEYS.map((k) => [k, r.evidence?.[k] ?? null])))
      }));
    }
    try {
      const P = await product();
      const c = await P.loadCatalogue();
      cat = Object.freeze({
        subsystems: new Map(c.subsystems.map((s) => [s.id, Object.freeze({ id: s.id, label: s.label, ids: Object.freeze([...s.ids]) })])),
        layer1: Object.freeze(c.components.filter((x) => x.layer === 1).map((x) => x.id)),
        nominalBodyMm: c.product.nominalBodyMm
      });
    } catch { cat = null; }
    try {
      const Fi = await finance();
      const s = Fi.createFinanceScheduler({ debounceMs: 0, idle: false });  // private: not financeFor(store)
      s.update({});
      const st = await s.whenSettled();
      stats.financeRuns++;
      fin_ = st.status === "ready" ? Object.freeze({ key: st.key, full: st.full }) : null;
      // CP3 (Act V): the dataset's own example corridor case, in a second private scheduler (the Costing section's
      // deployment case input, never the shared store)
      const s2 = Fi.createFinanceScheduler({ debounceMs: 0, idle: false });
      s2.update({ deployment: { case_id: "corridor_example" } });
      const st2 = await s2.whenSettled();
      stats.financeRuns++;
      fin2_ = st2.status === "ready" ? Object.freeze({ key: st2.key, full: st2.full }) : null;
    } catch { fin_ = null; fin2_ = null; }
    try { await cp3(); } catch (e) { cp3err = String(e?.message ?? e); }
    stats.ms = performance.now() - t0;
    return api;
  }

  // ---------------------------------------------------------------- CP3 private runs (Acts V to VII)
  // TMC: the M5 simulator itself on private action lists (the Lifecycle tmcRun() precedent), so the story follows the
  // TMC section's operational semantics without reading or writing store.tmc. The demonstration's authored actions
  // carry by: "guided" and are labelled as guided demonstration steps wherever they show: never as an operator's
  // decision. Each authored step is applied at its authored time if the simulator allows it then, else at the first
  // time it becomes available (the simulator's own gate; nothing is forced).
  // Lifecycle: the DX-01 definition and its approving option's sequence from the Lifecycle catalogue; no case is opened
  // and the section's own case list and support log are never touched.
  async function cp3() {
    const [Sim, Sc, Lc, E, LcC, SV] = await Promise.all([tmc(), import("../tmc/scenarios.js"), lifecycle(), engineering(), import("../content/lifecycle.js"), storyValues()]);
    SV_ = SV;
    const { OPS_PLAN } = await import("../content/story.js");
    // CP4: each plan names its base scenario and may give the story's own baseline (the incident starts from normal
    // white guidance everywhere); a planned-maintenance plan has no trigger: its field steps are the simulator's own
    // per-node maintenance actions (crew-activated), applied only where the simulator accepts them.
    for (const [id, plan] of Object.entries(OPS_PLAN)) {
      const base = Sc.SCENARIOS[plan.base ?? id];
      const sc = Object.freeze({ ...base, baseline: plan.baseline ? Object.freeze({ ...base.baseline, ...plan.baseline }) : base.baseline, nodes: Sc.NODES });
      let actions = plan.trigger != null ? [Object.freeze({ type: "trigger", t: plan.trigger, by: "guided" })] : [];
      const trail = [];
      const node = plan.node ?? sc.trigger.node;
      for (const [n, on, at] of plan.field ?? []) {
        const a = Object.freeze({ type: "maintenance", node: n, on, t: at, by: "guided" });
        const after = Sim.simulate({ scenario: sc, actions: [...actions, a], t: at, states: E.states });
        const ok = !after.rejected.some((r) => r.t === at && r.node === n);
        if (ok) actions = [...actions, a];
        trail.push(Object.freeze({ type: "maintenance", node: n, on, ok, t: at, authored: at, status: after.nodes[n]?.mode ?? null }));
      }
      for (const [type, at] of plan.steps ?? []) {
        let t = at, s = Sim.simulate({ scenario: sc, actions, t, states: E.states });
        let inc = s.incidents.find((i) => i.node === node && i.status !== "closed") ?? null;
        const ok = () => inc && s.available.some((a) => a.type === type && a.incident === inc.id);
        for (let k = 0; k < 40 && !ok() && s.nextEventT != null; k++) {
          t = Math.max(t + 1, s.nextEventT); s = Sim.simulate({ scenario: sc, actions, t, states: E.states });
          inc = s.incidents.find((i) => i.node === node && i.status !== "closed") ?? null;
        }
        if (!ok()) { trail.push(Object.freeze({ type, ok: false, authored: at })); break; }
        actions = [...actions, Object.freeze({ type, incident: inc.id, t, by: "guided" })];
        const after = Sim.simulate({ scenario: sc, actions, t, states: E.states });
        trail.push(Object.freeze({ type, ok: !after.rejected.length, t, authored: at, status: after.incidents.find((i) => i.id === inc.id)?.status ?? null }));
      }
      stats.tmcRuns++;
      const end = Sim.simulate({ scenario: sc, actions, t: plan.end, states: E.states });
      let memo = { t: NaN, s: null };
      const at = (t) => {                                              // the snapshot at simulation time t (pure; one-entry memo)
        const q = Math.max(0, Math.round(t / 25) * 25);
        if (q !== memo.t) memo = { t: q, s: Sim.simulate({ scenario: sc, actions, t: q, states: E.states }) };
        return memo.s;
      };
      ops_.set(id, Object.freeze({
        id, scenario: sc, node, actions: Object.freeze(actions), trail: Object.freeze(trail), end, hash: Sim.logHash(end.events),
        incidents: end.incidents.map((i) => Object.freeze({ id: i.id, node: i.node, kind: i.kind, history: i.history.map((h) => ({ ...h })) })),
        onSceneMs: sc.config.onSceneMs, at
      }));
    }
    // Lifecycle DX-01 (scheduled cell replacement): the catalogue's own definition and the maintenance sequence of its
    // approving option, exactly what the Lifecycle reducer applies when a person approves. No case is opened, not even a
    // private one (S17): the story shows the sequence as a guided illustration, never as a decision taken.
    const d = Lc.dxDef("DX-01"), ap = LcC.DX.find((x) => x.id === d.id)?.decisions.find((x) => x.id === "approve") ?? null;
    const seq = ap?.seq ?? [];
    service_ = Object.freeze({ dx: d.id, title: d.title, asset: d.asset, components: Object.freeze([...d.components]), replacement: d.replacement, seq: Object.freeze([...seq]),
      labels: Object.freeze(Object.fromEntries(seq.map((k) => [k, LcC.MV[k]?.short ?? k]))), option: ap ? Object.freeze({ id: ap.id, label: ap.label }) : null });
  }

  /** The engine value for a key in a preset's private run (exact, for stable holds). */
  function hold(key, preset = "target_breeze") {
    const r = eng.get(preset);
    if (!r) return null;
    const src = key in r.outputs ? r.outputs : key in r.derived ? r.derived : key in r.inputs ? r.inputs : null;
    if (!src) return null;
    const evidence = r.evidence[key] ?? null;
    return Object.freeze({ key, value: src[key], preset, evidence, input: src === r.inputs, interpolated: false });
  }
  /** A transition value between two holds: flagged, never presented as a calculated result. */
  function interpolate(a, b, t) {
    if (!a || !b) return null;
    const k = t < 0 ? 0 : t > 1 ? 1 : t;
    return Object.freeze({ key: a.key, value: a.value + (b.value - a.value) * k, interpolated: k > 0 && k < 1, from: a.preset, to: b.preset });
  }
  /**
   * The display string for a value, by the Engineering Lab's rule (see the header). unit: as the Lab writes it.
   * Only held values are accepted: an interpolated value has no display string.
   */
  function format(key, v, unit = "") {
    if (!F) return null;
    if (v && typeof v === "object") { if (v.interpolated) return null; v = v.value; }
    if (!fin(v)) return F.DASH;
    let dp;
    if (F.inputKeys.has(key)) dp = decimalsOf(v);
    else {
      const base = F.DP[key] ?? DP_UI[key] ?? 2;
      dp = v === 0 || Math.abs(v) >= 1 ? base : Math.max(base, Math.ceil(-Math.log10(Math.abs(v))) + 2);
    }
    return `${F.num(v, dp)}${!unit ? "" : unit === "°" ? "°" : ` ${unit}`}`;
  }
  /** One scenario's held display set, as the Lab's summary tiles show it (story-side strings, parity-tested). */
  function scenario(preset) {
    const r = eng.get(preset);
    if (!r || !F) return null;
    const o = r.outputs, i = r.inputs, d = r.derived;
    const sign = o.E_net > 0 ? "pos" : o.E_net < 0 ? "neg" : "zero";
    return Object.freeze({
      preset, label: r.label, sign,
      net: `${F.signGlyph(o.E_net)} ${format("E_net", o.E_net, "mWh/day")}`,
      netStatus: o.E_net > 0 ? "Surplus (modelled)" : o.E_net < 0 ? "Deficit: the battery drains" : "Break-even",
      harvest: format("E_in", o.E_in, "mWh/day"),
      harvestSub: `TEG ${format("E_TEG_day", o.E_TEG_day)} · piezo ${format("E_piezo_day", i.E_piezo_day)}`,
      consumption: format("E_out", i.E_out, "mWh/day"),
      dT: format("dT_TEG", o.dT_TEG, "°C"),
      reserve: d.reserve_scenario_days === null ? "No depletion" : format("reserve_scenario_days", d.reserve_scenario_days, "days"),
      conditions: `Rail ${format("T_rail", i.T_rail, F.unit("T_rail"))} · air ${format("T_air", i.T_air, F.unit("T_air"))} · airflow ${format("h", i.h, F.unit("h"))} · sun ${format("t_sun", i.t_sun, F.unit("t_sun"))}`,
      // proportions for the illustrative balance bar (ratios of held values, not shown as figures)
      bar: Object.freeze({ harvest: o.E_in, use: i.E_out }),
      evidence: r.evidence.E_net?.label ?? null, evidenceDetail: r.evidence.E_net?.detail ?? null
    });
  }
  /**
   * Normalised visual scales (0..1) for the illustrative energy layers:
   * heat: rail-to-air temperature difference relative to the largest of the four presets;
   * kinetic: the modelled piezo share of the total harvested energy (assumed input over calculated total);
   * air: the preset's convection coefficient (an input) relative to the largest preset value.
   */
  function energyScales(preset = "target_breeze") {
    const r = eng.get(preset);
    if (!r) return { heat: 0.6, kinetic: 0.3, air: 0.6, basis: "fallback (no private run)" };
    const all = [...eng.values()];
    const maxDT = Math.max(...all.map((x) => x.outputs.dT_total).filter(Number.isFinite));
    const maxH = Math.max(...all.map((x) => x.inputs.h).filter(Number.isFinite));
    const heat = maxDT > 0 ? r.outputs.dT_total / maxDT : 0;
    const kinetic = r.outputs.E_in > 0 ? r.inputs.E_piezo_day / r.outputs.E_in : 0;
    const air = maxH > 0 ? r.inputs.h / maxH : 0;
    return { heat, kinetic, air, basis: `${preset}: dT_total ${r.outputs.dT_total.toFixed(2)} of max ${maxDT.toFixed(2)}; E_piezo_day / E_in; h of max h` };
  }

  const api = Object.freeze({
    load: () => (ready ??= load()),
    hold, interpolate, format, scenario, energyScales,
    presets: () => [...eng.keys()],
    run: (preset) => eng.get(preset) ?? null,
    /** Catalogue subsystem labels and member ids, the mounting kit (layer 1) and the nominal body (product data). */
    catalogue: () => cat,
    /** The private default finance projection (CP3), or null. */
    finance: () => fin_,
    /**
     * CP3 (Act V): the named finance states' values from the private projections, through the Costing section's own
     * value map (integration/story-values.js): pilot (the default case) and corridor (the dataset's example case).
     */
    money(caseId = "pilot") {
      const f = caseId === "corridor" ? fin2_ : fin_;
      if (!f || !SV_) return null;
      const P = f.full;
      return Object.freeze({ key: f.key, value: (id) => SV_.vizValues(id, P, P), extras: SV_.storyExtras(P), outcome: SV_.OUTCOME });
    },
    /** CP3 (Act VI): the private guided TMC run for a scenario id (impact, maintenance), or null. */
    ops: (id) => ops_.get(id) ?? null,
    /** CP3 (Act VII): the private guided DX-01 service case, or null. */
    service: () => service_,
    stats: () => ({ ...stats, cp3: cp3err })
  });
  return api;
}
