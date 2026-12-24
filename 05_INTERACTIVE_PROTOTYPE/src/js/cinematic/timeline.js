// Narrative timeline (M7 CP1; CP2: Acts III and IV): the story scene as a pure function of the scroll position u (fr).
//
// Narrative state (camera, environment, energy layers, reveal, explode, scenario weather) depends on u only, so
// scrolling back returns every earlier state exactly and a jump lands on the right state at once. Ambient time (traffic,
// shimmer, ripples, rain; ambient.js) is a separate input to the stage and never changes anything returned here
// (Director technical safeguard §4.4).
//
// Camera: keyframes at hold starts and ends (holds drift slightly, linearly); transitions ease in and out along a
// centripetal Catmull-Rom spline, so the camera arrives and settles at each major hold. The first key is the live
// hero's final frame (matched exactly by an off-axis frustum in the stage), so the handover has no visible seam.
// Act III keys are the approved M1b render framings (render_m1b.py SHOTS: product-local glTF metres, lens converted to
// a vertical field of view at 16:9), placed on the lifted product (cfg.local), so the studio sequence reuses the
// approved camera language instead of inventing new views.

import { clamp01, lerp, ease, ramp, window4, piecewise } from "./track.js";
import { OPS_MAP, SERVICE_U, DEPLOY_U } from "../content/story.js";

/** Centripetal Catmull-Rom between p1 and p2 (alpha 0.5), s in 0..1. Arrays of length 3. */
function catmull(p0, p1, p2, p3, s) {
  const d = (a, b) => Math.max(1e-6, Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])));
  const t0 = 0, t1 = t0 + d(p0, p1), t2 = t1 + d(p1, p2), t3 = t2 + d(p2, p3);
  const t = lerp(t1, t2, s);
  const L = (a, b, ta, tb) => a.map((v, i) => (ta === tb ? v : ((tb - t) / (tb - ta)) * v + ((t - ta) / (tb - ta)) * b[i]));
  const A1 = L(p0, p1, t0, t1), A2 = L(p1, p2, t1, t2), A3 = L(p2, p3, t2, t3);
  const B1 = L(A1, A2, t0, t2), B2 = L(A2, A3, t1, t3);
  return L(B1, B2, t1, t2);
}

// Approved M1b framings (product-local metres; [position, target, vertical fov deg]). Drift: a hold's slow push.
const SHOT = {
  hero: [[0.23, 0.145, 0.42], [0.06, 0.045, 0.02], 19],
  pod: [[0.274, 0.075, 0.102], [0.114, 0.045, 0.025], 21],
  edge: [[0.187, 0.139, 0.123], [0.112, 0.084, 0.038], 12],
  exploded: [[0.34, 0.235, 0.445], [0.06, 0.045, 0.045], 21],
  internals: [[0.18, 0.235, 0.282], [0.06, 0.045, 0.012], 19],
  energy: [[-0.087, 0.127, 0.082], [0.028, 0.042, 0.007], 21]
};
const toward = (p, t, k) => p.map((v, i) => v + (t[i] - v) * k);   // move a position toward its target (hold drift)

/**
 * Build the story timeline for a corridor placement.
 * cfg: { nx: node x (m), ax: traffic direction (+1/-1), laneOffset: rail to lane-1 centre (m), railY, centre: [x,y,z] of
 *        the product enclosure, match: { position, target } of the hero's final camera (null without a live hero),
 *        local(p, lifted): product-local point -> world (the stage's holder at rest or lifted) }
 */
export function createTimeline({ nx, ax, laneOffset, railY = 0.6, centre, match = null, local = null, poses = null, xOf = null }) {
  const zs = -Math.min(1.5, laneOffset * 0.42);                     // shoulder, between the rail and lane 1
  const P = (dx, y, z) => [nx + dx * ax, y, z];
  const C = centre;
  const Cd = [C[0], C[1] - 0.03, C[2]];                              // aim below the centre: the product sits higher
  const orbit = (deg, dist, el) => {                                 // around the product, from the road side, upstream
    const a = (deg * Math.PI) / 180;
    return [C[0] - Math.sin(a) * dist * ax, C[1] + el * dist, C[2] - Math.cos(a) * dist];
  };
  // product-local framings: on the lifted product (Act III studio) or at rest on the rail (III.8)
  const W = (p, lifted) => (local ? local(p, lifted) : [C[0] + p[0], C[1] + p[1], C[2] + p[2]]);
  const shot = (name, lifted = true, drift = 0) => { const [p, t] = SHOT[name]; return [W(toward(p, t, drift), lifted), W(t, lifted), SHOT[name][2]]; };
  const L = (u, name, o = {}) => { const [p, t, f] = shot(name, o.rest ? false : true, o.drift ?? 0); return [u, p, t, o.fov ?? f, o.shift ?? 0, !!o.hold, !!o.through]; };
  const Lp = (u, p, t, fov, o = {}) => [u, W(p, !o.rest), W(t, !o.rest), fov, o.shift ?? 0, !!o.hold, !!o.through];
  const M = match ? { pos: match.position, tgt: match.target } : { pos: orbit(30, 0.47, 0.22), tgt: C };
  // CP3 framings. poses: the corridor kit's own camera arrangements (stage.poses: overview, cctv2, ...), with fallbacks
  // for a timeline built without a stage (tests). World x = 0 is the corridor's centre.
  const lane1 = -laneOffset;
  const pose = (k, fb) => (poses?.[k] ? [poses[k].position, poses[k].target, poses[k].fov] : fb);
  const drift = (p, t, k) => [toward(p, t, 1 - k), t];
  const ov = (k) => { const [p, t, f] = pose("overview", [[0, 40, 106], [0, -4, 2], 40]); return [...drift(p, t, k), Math.max(f, 54)]; };   // wider: the corridor beside the panel
  const cam = (name, k) => { const [p, t, f] = pose(name, [[nx, 8, -22], [nx, railY, lane1 / 2], 42]); return [...drift(p, t, k), f]; };
  const wide = (k, x0 = 0) => [[x0 - 34 * k, 30 * k, -66 * k], [x0 + 6, 0, -1], 42];   // the corridor, three-quarter from above the road
  const A = (u, w, shift, hold = false) => [[u, w[0], w[1], w[2], shift, hold]];
  const drv = (dx, hold = false) => [P(dx, 1.15, lane1), P(dx + 52, 0.9, lane1 * 0.7), 52, 0, hold];   // a driver in lane 1
  // CP4: the work zone's node (N-009; the kit's own position, or the schematic spacing without a stage) and its framings
  const X9 = xOf?.("N-009") ?? nx + 42 * ax;
  const Q = (dx, y, z) => [X9 + dx * ax, y, z];
  const drv9 = (dx, hold = false) => [Q(dx, 1.15, lane1), Q(dx + 52, 0.9, lane1 * 0.7), 52, 0, hold];
  // [u, position, target, vertical fov (deg), horizontal composition shift (fraction of half width), drift?, through?]
  // drift: the segment ending at this key is a hold (linear). through (CP1 refinement): the camera passes this key
  // without stopping; the move it belongs to is eased once from its first to its last key and timed by path length,
  // so a push-in and orbit read as one continuous move instead of two eased moves with a stop between them.
  const K = [
    [0.0, M.pos, M.tgt, 0, 0, false],
    [0.3, P(-2.6, 1.05, -1.5), [C[0], railY, 0], 40, 0, false],
    [0.55, P(-112, 0.62, zs), P(30, 0.72, zs * 0.4), 46, 0, false],
    [0.95, P(-64, 0.52, zs), P(60, 0.74, zs * 0.4), 46, 0, false],
    [1.2, P(-59, 0.52, zs), P(65, 0.74, zs * 0.4), 46, 0, true],
    [1.8, P(-40, 1.12, zs * 0.85), P(28, 0.62, -0.2), 44, 0, false],
    [2.05, P(-38.6, 1.13, zs * 0.85), P(29, 0.62, -0.2), 44, 0, true],
    [2.65, P(-35, 1.5, zs * 1.05), P(28, 0.5, -0.4), 44, 0, false],
    [2.9, P(-34.2, 1.52, zs * 1.05), P(28.5, 0.5, -0.4), 44, 0, true],
    [3.7, P(-33, 2.6, -3.6), P(22, 0.4, -0.3), 42, -0.4, false],
    [3.95, P(-32.4, 2.62, -3.62), P(22.4, 0.4, -0.3), 42, -0.4, true],
    [4.6, P(-16.5, 0.96, -1.05), P(6, 0.62, -0.05), 38, 0, false],
    [4.85, P(-15, 0.96, -1.05), P(7.5, 0.62, -0.05), 38, 0, true],
    [5.95, P(-9.2, 0.86, -1.2), P(2.5, 0.6, -0.08), 34, 0, false],
    [6.2, P(-8.7, 0.86, -1.2), P(3, 0.6, -0.08), 34, 0, true],
    [6.62, P(-2.4, 0.78, -0.95), C, 26, 0, false, true],           // passed through: one push-in and orbit
    [7.1, orbit(40, 0.74, 0.15), Cd, 20, 0, false],                 // II.3 hold: three-quarter, above the wordmark (solved)
    [7.35, orbit(43, 0.74, 0.15), Cd, 20, 0, true],
    [8.0, orbit(26, 0.64, 0.1), C, 19, 0.42, false],                // II.4 hold: product right, statement left (solved per viewport)
    [8.25, orbit(24, 0.63, 0.1), C, 19, 0.42, true],
    // ---- Act III (studio void; the product lifts off the rail, M1b framings on the lifted product)
    L(9.15, "hero"),                                                // III.1 identity: approved hero three-quarter
    L(9.4, "hero", { drift: 0.04, hold: true }),
    L(10.0, "pod"),                                                 // III.2 optics: approved pod macro
    L(10.25, "pod", { drift: 0.04, hold: true }),
    Lp(10.55, [-0.14, 0.12, -0.27], [0.06, 0.045, -0.01], 22, { through: true }),   // III.3: past the rear (heat in)
    Lp(10.85, [-0.075, 0.115, 0.205], [0.035, 0.052, 0.03], 23),     // ... round to the front louvers (out through copper)
    Lp(11.1, [-0.07, 0.113, 0.198], [0.035, 0.052, 0.03], 23, { hold: true }),
    L(12.3, "exploded"),                                            // III.4 one slow pull-out while the subsystems separate
    L(12.55, "exploded", { drift: 0.03, hold: true }),
    L(13.49, "internals"),                                           // III.5 the two harvests (others ghosted)
    L(13.75, "internals", { drift: 0.03, hold: true }),
    L(14.6, "exploded", { fov: 24 }),                               // III.6 storage and power management (others ghosted)
    L(14.85, "exploded", { fov: 24, drift: 0.03, hold: true }),
    Lp(15.5, [0.42, 0.2, 0.62], [0.11, 0.052, 0.16], 24),            // III.7 light for the driver, signal for the operator
    Lp(15.75, [0.41, 0.198, 0.605], [0.11, 0.052, 0.16], 24, { hold: true }),
    // III.8 back on the rail: the II.4 composition again, from the road side (a view from behind the rail would draw the
    // product over the W-beam: the product pass clears depth at close range)
    [16.8, orbit(30, 0.7, 0.16), C, 21, 0.3, false],
    [17.05, orbit(29, 0.69, 0.16), C, 21, 0.3, true],
    // ---- Act IV (daylight; one composition re-lit across the source presets)
    [18, P(-0.92, 0.82, -0.78), P(0.55, 0.6, -0.22), 30, 0, false],
    [18.25, P(-0.9, 0.82, -0.77), P(0.55, 0.6, -0.22), 30, 0, true],
    [19.0, P(-0.88, 0.81, -0.8), P(0.56, 0.6, -0.22), 30, 0, false],
    [19.25, P(-0.86, 0.81, -0.79), P(0.56, 0.6, -0.22), 30, 0, true],
    [19.9, P(-0.94, 0.8, -0.77), P(0.57, 0.6, -0.22), 30, 0, false],
    [20.15, P(-0.92, 0.8, -0.76), P(0.57, 0.6, -0.22), 30, 0, true],
    [21.2, P(-2.3, 1.15, -1.7), P(0.7, 0.6, -0.6), 32, 0, false],   // IV.4 wider: the comparison sheet on the right
    [21.45, P(-2.26, 1.14, -1.68), P(0.7, 0.6, -0.6), 32, 0, true],
    // ---- Act V (CP4). The unit alone in the graphite ledger beside its target price, then the corridor it is deployed
    // on (the camera settles before each plateau; the text enters once it has).
    Lp(22.1, [0.37, 0.23, 0.76], [0.06, 0.045, 0.02], 21, { rest: true, shift: -0.45 }),
    Lp(22.65, [0.362, 0.226, 0.745], [0.06, 0.045, 0.02], 21, { rest: true, shift: -0.45, hold: true }),
    Lp(23.4, [0.52, 0.31, 1.05], [0.06, 0.045, 0.02], 21, { rest: true, shift: -0.5 }),           // V.2: the unit recedes
    Lp(23.8, [0.53, 0.315, 1.07], [0.06, 0.045, 0.02], 21, { rest: true, shift: -0.5, hold: true }),
    ...A(24.55, wide(1), -0.38), ...A(25.1, wide(0.975), -0.38, true),                              // V.3 the pilot corridor, deployed
    // ---- Act VI (CP4). Night on the same corridor: down to the roadside; the incident from behind the rail (a three-
    // quarter view that keeps the stylised vehicle at a readable distance); the warning from above; the driver's view;
    // the TMC; recovery from above; the work zone at N-009 from upstream, its driver's view, and the works complete.
    // VI.1 normal operation: the white line of nodes (CP5A: lower, aimed below the horizon, so the line leads into the frame)
    [26.0, P(-58, 5.6, -10.4), P(34, -0.9, -0.45), 42, 0, false],
    [26.6, P(-56.5, 5.45, -10.15), P(34, -0.9, -0.45), 42, 0, true],
    [27.15, P(-16, 1.35, 3.45), P(-72, 0.9, lane1), 46, 0, false],            // VI.2 from behind the rail: a vehicle approaches
    [27.6, P(-15.6, 1.36, 3.35), P(-52, 0.9, lane1), 46, 0, true],
    [28.15, P(-17, 2.4, 2.6), P(-6, 0.7, -1.2), 44, 0, false],               // VI.3 behind the rail, turning with it: the contact
    [28.45, P(-15, 3.6, -3.25), P(-2, 0.6, -0.6), 42, 0, false],              // over the stopped car, on toward the node
    [28.85, orbit(66, 0.72, 0.1), C, 22, 0.32, false],                       // the guardrail macro: the warning faces the driver
    [29.1, orbit(64, 0.66, 0.1), C, 22, 0.32, true],
    [29.5, P(24, 24, -30), P(-30, 0, -1.5), 42, 0.36, false],                // VI.4 above the road, looking upstream
    [30.3, P(24.8, 24.3, -30.4), P(-30, 0, -1.5), 42, 0.36, true],
    [30.9, ...drv(-60)], [31.6, ...drv(-51, true)],                          // VI.5 the approaching driver (lane 1)
    [32.25, ...ov(1), -0.36, false],                                         // VI.6 rising to the TMC's corridor
    [32.7, ...ov(0.985), -0.36, true],
    [33.4, ...cam("cctv2", 1), -0.34, false],                                // VI.7 the operator's CCTV check
    [34.2, ...cam("cctv2", 0.99), -0.34, true],
    [34.75, P(-46, 30, -44), P(-6, 0, -2), 44, -0.34, false],                // VI.8 response and recovery, from above
    [35.8, P(-45.4, 29.7, -43.5), P(-6, 0, -2), 44, -0.34, true],
    [36.3, Q(-36, 4.4, lane1 - 4.2), Q(0, 0.6, -0.6), 40, -0.36, false],     // VI.9 the work zone at N-009, from upstream
    [37.3, Q(-35, 4.4, lane1 - 4.2), Q(0, 0.6, -0.6), 40, -0.36, true],
    [37.85, ...drv9(-47)], [38.3, ...drv9(-40, true)],                       // VI.10 the driver's view of the work zone
    [38.85, Q(-22, 10, -24), Q(2, 0.5, -1), 42, 0, false],                   // VI.11 works complete
    [39.5, Q(-21.4, 10.1, -24.3), Q(2, 0.5, -1), 42, 0, true],
    // ---- Act VII (CP4). Day over the corridor (the pathway); the service in the ledger; back on the rail, then out to the
    // corridor before the lifecycle figures.
    // CP5B (Director §5): the pathway in three shots: the node by day (1 TK-HEH, 2 Gentari); the deployed corridor with
    // its gateway and N-009 (3 concessionaire, 4 TMC, 5 maintenance and support); the road (6 road users)
    [39.9, orbit(36, 1.2, 0.34), C, 26, -0.42, false],
    [40.1, orbit(33, 1.16, 0.33), C, 26, -0.42, true],
    ...A(40.35, wide(0.9, 0), -0.36), ...A(40.55, wide(0.89, 0), -0.36, true),
    [40.72, P(-44, 4.6, -15.6), P(34, 0.2, -2.2), 44, -0.3, false],
    [41.2, P(-42.6, 4.55, -15.5), P(35, 0.2, -2.2), 44, -0.3, true],
    Lp(41.6, [0.37, 0.23, 0.76], [0.06, 0.045, 0.02], 21, { rest: true, shift: -0.45 }),           // VII.2 identify the cell
    Lp(42.2, [0.36, 0.3, 0.62], [0.06, 0.048, 0.02], 22, { rest: true, shift: -0.45 }),            // remove, replace, restore
    Lp(42.8, [0.355, 0.297, 0.612], [0.06, 0.048, 0.02], 22, { rest: true, shift: -0.45, hold: true }),
    [43.05, orbit(32, 0.78, 0.16), C, 22, -0.4, false, true],                // VII.3 the module on the rail, pulling out ...
    [43.5, P(-44, 22, -50), P(6, 0, 0), 42, -0.36, false],                   // ... to the corridor
    [44.1, P(-43.4, 21.8, -49.4), P(6, 0, 0), 42, -0.36, true],
    // ---- Act VIII. Blue hour, full circle: the operating node, the pull back along the corridor's white guidance, the
    // vision, the closing frame (which holds in Presentation Mode).
    [44.75, orbit(30, 0.72, 0.15), C, 21, 0, false],
    [45.3, orbit(27, 0.95, 0.17), C, 22, 0, true],
    [45.75, P(-34, 9, -14), P(30, 1, 8), 46, 0, false, true],
    [46.45, P(-80, 70, -150), P(30, 2, 60), 44, 0, false],
    [46.7, P(-81, 72, -153), P(30, 2, 60), 44, 0, true],
    [47.65, P(-92, 96, -180), P(34, 4, 72), 44, 0, false],
    [47.9, P(-93, 97, -184), P(34, 4, 72), 44, 0, true],
    [48.5, P(-100, 110, -200), P(36, 5, 80), 44, 0, false]
  ];
  const last = K.length - 1;
  // moves: a run of segments joined by "through" keys; timed by path length (position + target), eased once
  const len = (i) => Math.hypot(...K[i + 1][1].map((v, j) => v - K[i][1][j])) + Math.hypot(...K[i + 1][2].map((v, j) => v - K[i][2][j]));
  const moveOf = [];
  for (let i = 0; i < last; ) {
    let j = i; while (j + 1 < last && K[j + 1][6]) j++;
    const lens = []; for (let k = i; k <= j; k++) lens.push(len(k));
    const total = lens.reduce((a, b) => a + b, 0) || 1, mv = { a: i, b: j + 1, cum: [0] };
    lens.forEach((l, k) => mv.cum.push(mv.cum[k] + l / total));
    for (let k = i; k <= j; k++) moveOf[k] = mv;
    i = j + 1;
  }

  function camera(u) {
    const x = Math.min(Math.max(u, 0), K[last][0]);
    let i = 0; while (i < last - 1 && x >= K[i + 1][0]) i++;
    const mv = moveOf[i];
    let s;
    if (mv.b - mv.a > 1) {                                           // a move through pass-through keys
      const g = ease(clamp01((x - K[mv.a][0]) / (K[mv.b][0] - K[mv.a][0])));
      let k = 0; while (k < mv.cum.length - 2 && g >= mv.cum[k + 1]) k++;
      i = mv.a + k; s = clamp01((g - mv.cum[k]) / (mv.cum[k + 1] - mv.cum[k] || 1));
    } else {
      const lin = (x - K[i][0]) / (K[i + 1][0] - K[i][0]);
      s = K[i + 1][5] ? lin : ease(clamp01(lin));
    }
    const a = K[i], b = K[i + 1];
    const pt = (j, k) => K[Math.min(last, Math.max(0, j))][k];
    const pos = catmull(pt(i - 1, 1), a[1], b[1], pt(i + 2, 1), s);
    const tgt = catmull(pt(i - 1, 2), a[2], b[2], pt(i + 2, 2), s);
    const fa = a[3] || b[3], fb = b[3] || a[3];
    return { position: pos, target: tgt, fov: lerp(fa, fb, s), shift: lerp(a[4], b[4], s), shiftY: 0,
      match: 1 - ease(ramp(u, 0, 0.3)) };                            // weight of the hero-matched frustum
  }

  // Act III: subsystems separate one at a time (catalogue groups; registry explode vectors), hold slightly closed for
  // the harvest and storage beats, and close before the light beat. Windows in u: [start, end].
  const EXPLODE = { enclosure_mounting: [11.2, 11.45], optical: [11.38, 11.6], electronics_comms: [11.52, 11.75],
    storage_power: [11.66, 11.9], vibration: [11.8, 12.05], thermal: [11.94, 12.2] };
  const open = (u) => (1 - 0.45 * ease(ramp(u, 12.6, 12.95))) * (1 - ease(ramp(u, 14.9, 15.25)));
  const back3 = (u) => 1 - ramp(u, 14.95, 15.2);                   // everything solid again for the light beat
  const others = (u) => ramp(u, 12.6, 12.85) * back3(u);

  // CP3 Act VII service sequence (SERVICE_U: the DX-01 maintenance visual states, in their content order)
  const SU = Object.fromEntries(Object.entries(SERVICE_U).map(([k, v]) => [k.replace(/^mv-/, ""), v]));
  const opsAt = (u) => {
    for (const [scenario, m] of Object.entries(OPS_MAP)) if (u >= m.span[0] && u < m.span[1]) return { scenario, t: Math.round(piecewise(m.pts, u)) };
    return null;
  };
  // CP4 Act VI: scripted vehicle paths, [u, dx (m along traffic from the node), z (m), yaw toward the rail (rad)].
  // The incident vehicle: lane 1, a loss of control, a slow controlled contact with the rail just upstream of N-006,
  // stopped with hazards; driven away once cleared. No crash physics; illustrative motion only (Director CP4 4.3).
  const CAR = [[26.5, -150, lane1, 0], [27.75, -44, lane1, 0], [27.95, -30, lane1 + 0.25, -0.07], [28.12, -18, -1.75, 0.3], [28.24, -11.2, -1.18, 0.2],
    [28.4, -8, -1.25, 0.28], [34.98, -8, -1.25, 0.28], [35.12, -2, -1.7, 0.06], [35.4, 56, lane1, 0]];
  // the maintenance crew: along the shoulder to N-009, into the closed lane behind the cones; away once the works end
  const CREW = [[36.18, -190, -1.4, 0], [36.5, -16, -1.4, 0], [36.62, -6, -2.2, 0.15], [36.72, 1.5, -2.5, 0], [38.95, 1.5, -2.5, 0], [39.08, 8, -1.8, -0.12], [39.35, 90, lane1, 0]];
  const pathAt = (pts, u) => {
    for (let i = 1; i < pts.length; i++) if (u <= pts[i][0]) { const a = pts[i - 1], b = pts[i], k = clamp01((u - a[0]) / (b[0] - a[0] || 1)); return a.map((v, j) => v + (b[j] - v) * k); }
    return pts.at(-1);
  };
  const vehicle = (pts, x0, u, extra) => {
    if (u < pts[0][0] || u > pts.at(-1)[0]) return null;
    const [, dx, z, yaw] = pathAt(pts, u);
    return { x: x0 + dx * ax, z, yaw, vis: true, lights: true, ...extra };
  };

  /** Every narrative parameter at u (plain numbers, 0..1 unless stated). */
  function at(u) {
    // daylight: Act IV; CP4: Act VII by day, falling to dusk over the lifecycle figures (VII.3); Act VIII blue hour
    // (D-09 recommendation a). Acts V and VI are one continuous night on the pilot corridor.
    const day = Math.max(ease(ramp(u, 17.1, 17.66)) * (1 - ramp(u, 21.5, 21.85)),
      ease(ramp(u, 39.55, 39.95)) * (1 - 0.7 * ramp(u, 43.1, 43.5)) * (1 - ramp(u, 43.5, 43.9)));
    const blue = ease(ramp(u, 43.6, 44.2));
    const night1 = 1 - ramp(u, 21.5, 21.85);                          // Act II's receding world ends with Act IV
    const monsoon = ramp(u, 18.32, 18.62) * (1 - ramp(u, 19.28, 19.56));
    const slip = ramp(u, 19.3, 19.62) * (1 - ramp(u, 20.2, 20.55));
    const act4 = ramp(u, 17.3, 17.75) * (1 - ramp(u, 21.5, 21.95));  // Act IV energy visuals (illustrative)
    const explode = {}, o = open(u);
    for (const [g, [a, b]] of Object.entries(EXPLODE)) explode[g] = ease(ramp(u, a, b)) * o;
    explode.kit = ease(ramp(u, 8.28, 8.7)) * (1 - ease(ramp(u, 16.15, 16.62)));
    const vibOn = ramp(u, 12.6, 12.85) * (1 - ramp(u, 13.2, 13.4));
    // VII.4: access (enclosure and mounting translucent), isolate (the other subsystems step back), until reassembly
    const access = ramp(u, SU.access, SU.access + 0.06) * (1 - ramp(u, SU.reassemble, SU.reassemble + 0.12));
    const iso = ramp(u, SU.isolate, SU.isolate + 0.06) * (1 - ramp(u, SU.reassemble, SU.reassemble + 0.12));
    const ghost = {
      enclosure_mounting: Math.max(others(u), access), optical: Math.max(others(u), iso), electronics_comms: Math.max(others(u), iso),
      storage_power: ramp(u, 12.6, 12.85) * (1 - ramp(u, 13.82, 14.05)),
      thermal: Math.max(ramp(u, 13.82, 14.05) * back3(u), iso),
      vibration: Math.max(vibOn + ramp(u, 13.82, 14.05) * back3(u), iso),
      kit: Math.max(ramp(u, 8.5, 8.8) * (1 - ramp(u, 16.02, 16.28)), 0.9 * access)
    };
    // the replaced component (removed along its registry explode direction at the service amplitude, then the new one
    // seated) and the perimeter seal; ids come from the DX-01 case (StoryData), not from here
    const service = {
      remove: ease(ramp(u, SU.remove, SU.remove + 0.14)) * (1 - ease(ramp(u, SU.replace, SU.replace + 0.16))),
      old: window4(u, SU.identify, SU.identify + 0.06, SU.replace, SU.replace + 0.06),
      fresh: window4(u, SU.replace + 0.02, SU.replace + 0.08, SU.reassemble - 0.04, SU.reassemble + 0.04),
      seal: window4(u, SU.reseal, SU.reseal + 0.06, SU.normal - 0.02, SU.normal + 0.04)
    };
    return {
      u,
      camera: camera(u),
      card: 1 - ramp(u, 0.05, 0.2),                                   // the section's title card
      corridor: ease(ramp(u, 0.03, 0.34)),                            // the 3D corridor over the drawn road
      studio: 1 - ramp(u, 0, 0.3),                                    // the hero's studio rig on the product
      kit: u > 0.22 && ghost.kit < 0.995,                             // mounting hardware (hidden in the hero still and the void)
      lamps: (1 - 0.6 * ease(ramp(u, 3.95, 4.55)) * night1) * (1 - day),   // II.1: lamps dim to 40 %; off in daylight; full again from Act V
      fog: ease(ramp(u, 3.95, 4.6)) * (1 - 0.35 * ramp(u, 6.3, 6.9)) * (1 - day) * night1 + 0.12 * blue, // II.1: the world recedes (0 night, 1 dense)
      // I.3-I.4: hairline schematic of the same corridor; it scans in along the corridor, then steps back behind the
      // I.4 questions (one focal point)
      schematic: window4(u, 2.12, 2.4, 3.98, 4.32) * (1 - 0.66 * ease(ramp(u, 2.98, 3.14))),
      scan: ease(ramp(u, 2.08, 2.42)),
      // I.1-I.2: in the unlit stretch the road is lit only by passing headlights (ambient-driven pools)
      beams: Math.max(window4(u, 0.4, 0.75, 3.9, 4.25), window4(u, 25.5, 25.9, 31.7, 31.95), window4(u, 36.0, 36.3, 38.4, 38.6), window4(u, 44.2, 44.6, 45.6, 46.0)),
      // Act II (CP1 refinement). The energy layers hand over to the product and are gone before the II.3 hold.
      heat: ramp(u, 4.95, 5.22) * (1 - ease(ramp(u, 6.72, 7.02))),
      heat4: act4,                                                     // Act IV rail heat, scaled by each preset alone
      air: Math.max(ramp(u, 5.23, 5.5) * (1 - 0.6 * ramp(u, 6.3, 6.75)) * (1 - ramp(u, 15.6, 17.4)), act4),
      vib: ramp(u, 5.5, 5.77) * (1 - ease(ramp(u, 6.72, 7.02))),
      glint: Math.max(window4(u, 0.4, 0.8, 3.7, 3.95), window4(u, 4, 4.5, 6.45, 6.75), window4(u, 26.6, 26.9, 28.4, 28.7), window4(u, 44.3, 44.6, 45.3, 45.6)),   // passing headlights catch the rail
      converge: ease(ramp(u, 6.25, 6.7)),                             // heat and vibration paths meet at the node
      // anticipation dip (II.3); IV.4 dims the world behind the comparison sheet (colour only)
      // CP3: the day corridor steps back behind the Act VII panels
      dip: Math.max(window4(u, 6.5, 6.66, 6.76, 7.02), 0.5 * window4(u, 20.2, 20.5, 21.45, 21.7), 0.42 * window4(u, 39.6, 39.95, 41.1, 41.4)),
      silhouette: ramp(u, 6.66, 6.82),                                // the product outlined against the dark
      rim: ramp(u, 6.78, 7.04),                                       // rim-light sweep position 0..1
      rimLevel: window4(u, 6.76, 6.86, 6.98, 7.08),                   // the sweep's peak; it settles before the hold
      key: ease(ramp(u, 6.92, 7.08)),                                 // product key and environment light: complete at the hold
      // illustrative LED: normal white; daylight standby (off); CP3: white again from VII.5 (dusk) and in Act VIII. In
      // Act VI the LED follows the simulated node mode (ops); in VII.3-VII.4 the maintenance demonstration's amber
      led: Math.max(ramp(u, 6.98, 7.04) * (1 - ramp(u, 17.15, 17.45)), ramp(u, 24.3, 24.5) * (1 - ramp(u, 39.6, 39.9)), ramp(u, 43.3, 43.6)),
      ledAmber: window4(u, SU.identify - 0.06, SU.identify, SU.normal, SU.normal + 0.06),
      // reflection sweep (rad): the environment turns while the product is dark (dip), its highlight then travels
      // across the enclosure during the reveal and settles to an edge-lit graphite look; 0 before II.3 (hero match)
      envTurn: 1.6 * ramp(u, 6.7, 6.78) - ease(ramp(u, 6.8, 7.08)) - 0.3 * ease(ramp(u, 7.4, 8)) + 0.9 * ease(ramp(u, 8.3, 9.2)) - 0.9 * ease(ramp(u, 15.9, 16.6)),
      backdrop: ease(ramp(u, 6.95, 7.1)) * (1 - ramp(u, 8.3, 8.75)) + 0.8 * window4(u, 16.2, 16.6, 17.1, 17.5),   // faint haze behind the product (separation)
      railLight: Math.max(window4(u, 16.2, 16.6, 17.1, 17.5), window4(u, 28.3, 28.45, 29.0, 29.25), window4(u, 44.3, 44.6, 45.2, 45.5)),   // III.8, VI.3, VIII.1: the rail lit around the node
      // ---- Act III (CP3: the same graphite ledger for the manufacturer's view in Act V and the service in Act VII)
      void: Math.max(ease(ramp(u, 8.3, 8.85)) * (1 - ease(ramp(u, 15.95, 16.5))), window4(u, 21.5, 21.88, 23.95, 24.3),
        window4(u, 41.25, 41.55, 42.75, 43.0)),
      lift: ease(ramp(u, 8.3, 8.9)) * (1 - ease(ramp(u, 15.85, 16.45))),   // off the rail, and back onto it
      explode, ghost,
      flow: { thermal: window4(u, 12.8, 13.0, 13.75, 13.9), kinetic: window4(u, 13.25, 13.45, 13.75, 13.9), stored: window4(u, 14.05, 14.3, 14.85, 15) },
      beam: window4(u, 15.05, 15.3, 15.8, 16.0),                      // illustrative LED beam (not photometric)
      signal: window4(u, 15.15, 15.4, 15.8, 16.0),                    // illustrative radio pulse (not a radio model)
      // ---- Act IV (scenario weights blend the illustrative environment; figures never interpolate)
      day, scen: { monsoon, slipstream: slip }, rain: monsoon, wet: ramp(u, 18.32, 18.72) * (1 - ramp(u, 19.3, 19.75)),
      // ---- CP3 (Acts V to VIII)
      blue,
      // corridor nodes beside the story's own node: how many are installed (V.3 deployment, then all), and the TMC's
      // view (status pins and rings) once the alert reaches it
      // (the enlarged corridor markers are hidden again at road level in VIII.1, where they would sit beside the lens)
      nodes: Math.floor(12 * ramp(u, DEPLOY_U[0], DEPLOY_U[1]) + 1e-9),
      gateway: u >= 24.55,
      pins: u > 31.95 && u < 35.85,
      bodies: (u > 29.35 && u < 30.45) || (u > 31.85 && u < 35.85) || (u > 39.6 && u < 41.3) || u > 45.6,   // vehicle proxies only in views from above
      // CP4 Act VI: the scripted vehicles; the response unit leaves once the incident is cleared; the gateway pulse; lane 1
      // closed upstream of the scene in the drivers' views (traffic has moved over), as x: the closure's downstream end
      car: vehicle(CAR, nx, u, { hazard: u > 28.42 }),
      crew: vehicle(CREW, X9, u, { hazard: true }),
      unitAway: ramp(u, 35.15, 35.55),
      gwPulse: u > 31.85 && u < 32.25 ? ramp(u, 31.85, 32.25) : 0,
      laneClosed: u > 28.2 && u < 29.3 ? nx + 16 * ax : u > 30.35 && u < 31.7 ? nx + 6.5 * ax : u > 37.35 && u < 38.4 ? X9 + 10 * ax : null,
      ops: opsAt(u),                                                  // { scenario, t }: the simulated TMC state shown (Act VI)
      service,
      // CP5A: the pilot-corridor look (Act VI art direction). CP5B (Director §1): through Acts VII and VIII as well, so the
      // dark-zone corridor never shows streetlight poles; Acts I-IV keep the lit highway they introduce. The edge falls
      // where the graphite ledger covers the whole frame (before V.3), so nothing appears or disappears in view
      pilot: u > 23.9,
      town: ease(ramp(u, 45.6, 46.4)),                                // illustrative developed corridor (Act VIII)
      outro: ramp(u, 47.95, 48.5)
    };
  }
  return Object.freeze({ at, camera, keys: K.map((k) => k[0]), shoulder: zs });
}
