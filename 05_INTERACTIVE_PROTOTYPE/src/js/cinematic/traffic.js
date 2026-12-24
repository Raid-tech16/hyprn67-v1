// Story traffic (M7 CP5B, Director §3): lightweight scripted behaviour for the pilot corridor's ordinary traffic.
//
// Presentation only and ILLUSTRATIVE. Not a traffic model, not calibrated and not a physics engine: each vehicle follows
// the one ahead with a simple car-following rule (desired speed, time headway, comfortable braking), changes lane only
// into an accepted gap (signalling first, over several seconds), and never enters a closed or obstructed lane. The
// story's scenario (timeline u) sets only the constraints: speed and headway zones, lane closures and obstacles (the
// scripted incident vehicle, the response unit, the crew, the camera's own "driver" in the drivers' views). Traffic
// management stays with people: nothing here represents HYPRN-67 controlling a vehicle or closing a lane.
//
// Time: integrated on the story's ambient clock (frozen with Play/Pause). A jump in the story (a deep link, a skip) is
// followed by settle(): a short pre-roll under the new constraints, so the scene is consistent the first time it is
// seen (never a visible teleport during continuous scrolling or presenting).
// Frame: s is the distance along each carriageway's traffic direction; lanes 0..2, 0 next to the median rail.

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const LW = 3.6, MED = 3.3;
const V0 = [30, 27, 23.5];                 // m/s desired speed by lane (illustrative)
const A_MAX = 1.4, B_COMF = 2.6, S0 = 2.6, T_NORMAL = 1.25;
const LC_T = 4.2, SIG_T = 1.1, LOOK = 260;   // s lane-change duration, signal lead; m mandatory-merge look-ahead
const smooth = (p) => p * p * (3 - 2 * p);

/**
 * deps: { ax, halfL, lane1 (z of lane 0's centre, near carriageway), keep, tex (halo texture), detail,
 *         types: [{ spec (vehicles.js), share, paints: [hex], lanes: [allowed lanes], vmax (m/s) }] }
 */
export function createStoryTraffic({ ax, halfL, lane1, keep, tex, detail = 1, types }) {
  let seed = 90067;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const group = new THREE.Group(); group.name = "story-traffic"; group.visible = false;
  const per = detail < 0.75 ? 5 : detail < 1 ? 6 : 7;
  const cars = [];
  // deterministic type sequence by share; heavy vehicles only in their allowed lanes
  const pick = (lane) => {
    const ok = types.filter((t) => t.lanes.includes(lane));
    let r = rnd() * ok.reduce((a, t) => a + t.share, 0);
    for (const t of ok) { r -= t.share; if (r <= 0) return t; }
    return ok[0];
  };
  for (const far of [false, true]) for (let lane = 0; lane < 3; lane++) {
    const n = far ? per - 1 : per;
    for (let k = 0; k < n; k++) {
      const t = pick(lane);
      cars.push({ far, lane, y: lane, lc: null, pend: -1, mand: false, sigT: 0, s: 0, v: 0, a: 0, type: t, len: t.spec.length, f: 0.93 + rnd() * 0.12,
        paint: t.paints[Math.floor(rnd() * t.paints.length)], cool: rnd() * 2, hidden: false, ti: 0, k0: (k + 0.25 + rnd() * 0.5) / n, x: 0, z: 0, yaw: 0, brake: 0 });
    }
  }
  // one instanced mesh per vehicle type (merged geometry; instance colour = paint)
  const meshes = types.map((t) => {
    const list = cars.filter((c) => c.type === t);
    const mat = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.48, metalness: 0.06 }));
    const m = new THREE.InstancedMesh(keep(t.spec.geo), mat, Math.max(1, list.length));
    list.forEach((c, i) => { c.ti = i; m.setColorAt(i, new THREE.Color(c.paint)); });
    m.count = list.length; m.frustumCulled = false; group.add(m); keep({ dispose: () => m.dispose() });
    return m;
  });
  // lights: head lamps (larger sprites) and tail, brake and indicator lamps (additive points, world-sized)
  const N = cars.length;
  const pts = (n, size) => {
    const geo = keep(new THREE.BufferGeometry());
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    const p = new THREE.Points(geo, keep(new THREE.PointsMaterial({ size, map: tex, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })));
    p.frustumCulled = false; p.renderOrder = 4; group.add(p);
    return { pos: geo.attributes.position, col: geo.attributes.color };
  };
  const heads = pts(N * 2, 1.9), rears = pts(N * 4, 1.25);
  const lights = { arr: new Float32Array(N * 6), n: N };    // per vehicle: front centre, rear centre (headlight pools, wet road)

  let night = 1;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p3 = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0);
  const zOf = (c, y) => c.far ? MED - lane1 + y * LW : lane1 - y * LW;
  const dirOf = (c) => (c.far ? -1 : 1) * ax;

  function reset() {
    for (const c of cars) {
      c.s = -halfL + c.k0 * 2 * halfL; c.lane = c.y = Math.round(c.y); c.lc = null; c.pend = -1; c.sigT = 0; c.hidden = false;
      c.v = Math.min(V0[c.lane] * c.f, c.type.vmax); c.a = 0;
    }
  }
  reset();

  // ---------------------------------------------------------------- constraints (world x -> s on the near carriageway)
  const prevObs = new Map();
  let C = { obs: [], cls: [], zones: [], yields: [] };
  function compile(ctrl, dt) {
    const S = (x) => x * ax;
    const obs = (ctrl.obs ?? []).map((o) => {
      const s = S(o.x), pv = prevObs.get(o.id);
      const v = pv != null && dt > 0 ? Math.max(0, Math.min(45, (s - pv) / dt)) : 0;
      prevObs.set(o.id, s);
      return { s0: s - o.len / 2, s1: s + o.len / 2, lanes: o.lanes, v: o.stopped ? 0 : v };
    });
    for (const id of [...prevObs.keys()]) if (!(ctrl.obs ?? []).some((o) => o.id === id)) prevObs.delete(id);
    const seg = (a, b) => [Math.min(S(a), S(b)), Math.max(S(a), S(b))];
    C = {
      obs,
      cls: (ctrl.cls ?? []).map((c) => { const [sT, sE] = seg(c.x0, c.x1); return { lane: c.lane, sT, sE }; }),
      zones: (ctrl.zones ?? []).filter((z) => z.k > 0.001).map((z) => { const [s0, s1] = seg(z.x0, z.x1); return { s0, s1, v: z.v, T: z.T, k: z.k }; }),
      yields: (ctrl.yields ?? []).map((y) => { const [s0, s1] = seg(y.x0, y.x1); return { s0, s1, lane: y.lane }; }),
      farK: ctrl.farK ?? 0
    };
  }

  const occ = (c) => c.lc ? [c.lc.from, c.lc.to] : [c.lane];
  const shares = (a, b) => a.some((l) => b.includes(l));
  const closedAhead = (lane, s, range) => C.cls.find((k) => k.lane === lane && s < k.sT && k.sT - s < range) ?? null;
  const closedAt = (lane, s0, s1) => C.cls.some((k) => k.lane === lane && s1 > k.sT - 6 && s0 < k.sE);
  /** Nearest vehicle ahead and behind in a lane (sorted list of one carriageway). */
  function around(list, c, lane) {
    let lead = null, lag = null;
    for (const o of list) {
      if (o === c || o.hidden || !occ(o).includes(lane)) continue;
      if (o.s >= c.s) { if (!lead || o.s < lead.s) lead = o; } else if (!lag || o.s > lag.s) lag = o;
    }
    return { lead, lag };
  }
  function gapOK(list, c, lane, relaxed) {
    if (c.far === false && closedAt(lane, c.s - c.len, c.s + 40)) return false;
    const { lead, lag } = around(list, c, lane);
    const k = relaxed ? 0.66 : 1;
    // the gap ahead also covers the closing speed (a merge behind a slower vehicle needs room to ease off, not hard braking)
    const leadOK = !lead || lead.s - c.s - (lead.len + c.len) / 2 > Math.max(5, c.v * 0.85 * k) + Math.max(0, c.v - lead.v) * 1.4;
    const lagOK = !lag || c.s - lag.s - (lag.len + c.len) / 2 > Math.max(5, lag.v * 0.95 * k + Math.max(0, lag.v - c.v) * 1.4);
    if (!c.far) for (const o of C.obs) if (o.lanes.includes(lane) && o.s1 > c.s - c.len - 4 && o.s0 < c.s + c.len + 6) return false;
    return leadOK && lagOK;
  }

  // ---------------------------------------------------------------- one integration step
  function step(dt, tMs) {
    for (const far of [false, true]) {
      const list = cars.filter((c) => c.far === far && !c.hidden).sort((a, b) => a.s - b.s);
      // pending mandatory merges ask the vehicle behind in the target lane for a gap (courtesy)
      const asking = list.filter((c) => c.pend >= 0 && c.mand && !c.lc);
      for (let i = 0; i < list.length; i++) {
        const c = list[i], my = occ(c);
        let gap = 1e9, vl = 0;
        const lead = (g, v) => { if (g < gap) { gap = g; vl = v; } };
        for (let j = i + 1; j < list.length; j++) {
          const o = list[j];
          if (shares(my, occ(o))) { lead(o.s - c.s - (o.len + c.len) / 2, o.v); break; }
        }
        // a vehicle signalling to merge in front within 45 m: leave it room it can use (zip merge). The room exceeds the
        // merging vehicle's 5 m lag check, so a stopped queue cannot lock (CP5B long-hold finding)
        for (const o of asking) if (o !== c && o.s > c.s && o.s - c.s < 45 && my.includes(o.pend)) lead(o.s - c.s - (o.len + c.len) / 2 - 6, Math.min(o.v, c.v));
        let v0 = Math.min(c.type.vmax, V0[Math.min(...my)] * c.f), T = T_NORMAL;
        if (!far) {
          for (const o of C.obs) if (shares(my, o.lanes) && o.s1 > c.s) lead(o.s0 - c.s - c.len / 2, o.v);
          for (const k of C.cls) if (my.includes(k.lane) && c.s + c.len / 2 <= k.sT + 0.5) lead(k.sT - c.s - c.len / 2, 0);
          for (const z of C.zones) if (c.s + 60 > z.s0 && c.s < z.s1) { v0 = Math.min(v0, v0 + (z.v - v0) * z.k); T = Math.max(T, T_NORMAL + (z.T - T_NORMAL) * z.k); }
        } else if (C.farK > 0) v0 *= 1 - 0.25 * C.farK;               // the opposite carriageway eases slightly past the scene
        const dv = c.v - vl, sStar = S0 + c.v * T + (c.v * dv) / (2 * Math.sqrt(A_MAX * B_COMF));
        let a = A_MAX * (1 - Math.pow(c.v / Math.max(1, v0), 4) - Math.pow(sStar / Math.max(0.2, gap), 2));
        c.a = Math.max(-8, Math.min(A_MAX, a));
      }
      for (const c of list) {
        c.v = Math.max(0, c.v + c.a * dt); c.s += c.v * dt;
        c.brake = c.a < -0.7 || c.v < 0.5 ? 1 : Math.max(0, c.brake - dt * 3);
        // lane change in progress: a smooth lateral move over LC_T
        if (c.lc) {
          c.lc.p = Math.min(1, c.lc.p + dt / LC_T);
          c.y = c.lc.from + (c.lc.to - c.lc.from) * smooth(c.lc.p);
          if (c.lc.p >= 1) { c.lane = c.lc.to; c.y = c.lane; c.lc = null; c.pend = -1; c.cool = 3 + rnd() * 4; }
          continue;
        }
        if (c.pend >= 0) {                                              // signalling: move once the gap is there
          c.sigT -= dt;
          if (c.sigT <= 0 && gapOK(list, c, c.pend, c.mand)) { c.lc = { from: c.lane, to: c.pend, p: 0 }; }
          else if (!c.mand && c.sigT < -4) c.pend = -1;                  // a discretionary change not taken
          continue;
        }
        c.cool -= dt;
        if (c.cool > 0) continue;
        c.cool = 0.5 + rnd() * 0.4;
        let want = null, mand = false;
        const { lead } = around(list, c, c.lane), v0c = Math.min(c.type.vmax, V0[c.lane] * c.f);
        const blocked = lead && lead.s - c.s < 70 && lead.v < v0c - 3;          // held up: overtake toward the median
        const free = (lane, ahead) => { const r = around(list, c, lane); return !r.lead || r.lead.s - c.s > ahead; };
        const open = (lane) => far || (!closedAhead(lane, c.s, LOOK + 80) && !closedAt(lane, c.s - 10, c.s + 60));
        if (!far && (closedAhead(c.lane, c.s, LOOK) || C.yields.some((y) => y.lane === c.lane && c.s > y.s0 && c.s < y.s1))) { want = c.lane + 1; mand = true; }
        else if (c.lane > 0 && c.type.lanes.includes(c.lane - 1) && open(c.lane - 1) && blocked && free(c.lane - 1, 60)) want = c.lane - 1;
        // held up beside a closed median-side lane (the merge point): move away from the merge when the next lane is freer
        else if (!far && blocked && c.lane > 0 && !open(c.lane - 1) && c.lane < 2 && c.type.lanes.includes(c.lane + 1) && free(c.lane + 1, 40)) want = c.lane + 1;
        else if (c.lane < 2 && c.type.lanes.includes(c.lane + 1) && !blocked && free(c.lane + 1, 110) && rnd() < 0.052) want = c.lane + 1;   // keep left when the lane is free
        if (want == null && c.lane < 2 && !c.type.lanes.includes(c.lane)) { want = c.lane + 1; mand = true; }
        if (want != null && want >= 0 && want <= 2 && c.type.lanes.includes(want)) { c.pend = want; c.mand = mand; c.sigT = SIG_T; }
      }
      // never overlap (a guard, not the behaviour): keep each vehicle behind the one ahead in its lanes
      for (let i = list.length - 2; i >= 0; i--) {
        const c = list[i], my = occ(c);
        for (let j = i + 1; j < list.length; j++) {
          const o = list[j];
          if (!shares(my, occ(o))) continue;
          const lim = o.s - (o.len + c.len) / 2 - 0.8;
          if (c.s > lim) { c.s = lim; c.v = Math.min(c.v, o.v); }
          break;
        }
      }
      // the corridor's ends: a vehicle leaving downstream re-enters upstream when its lane has room
      for (const c of list) {
        if (c.s <= halfL + 6) continue;
        const lane = c.type.lanes.includes(c.lane) ? c.lane : c.type.lanes[0];
        const first = list.filter((o) => o !== c && !o.hidden && occ(o).includes(lane)).reduce((m, o) => Math.min(m, o.s), 1e9);
        if (first - -halfL > 40) { c.s = -halfL - 6; c.lane = c.y = lane; c.lc = null; c.pend = -1; c.v = Math.min(V0[lane] * c.f, c.type.vmax) * 0.9; }
      }
    }
  }

  // ---------------------------------------------------------------- drawing
  const HEAD = [1, 0.95, 0.84], TAIL = [1, 0.14, 0.09], AMB = [1, 0.6, 0.104];
  const lw = (c, lx, ly, lz, out, o) => {
    const cs = Math.cos(c.yaw), sn = Math.sin(c.yaw);
    out.setXYZ(o, c.x + lx * cs + lz * sn, ly, c.z - lx * sn + lz * cs);
  };
  function draw(tMs) {
    const blink = Math.floor((tMs ?? 0) / 380) % 2 === 0;
    for (const c of cars) {
      const mesh = meshes[types.indexOf(c.type)];
      const dir = dirOf(c);
      c.x = (c.far ? -1 : 1) * ax * c.s;
      c.z = zOf(c, c.y);
      const latV = c.lc ? (c.far ? 1 : -1) * LW * (c.lc.to - c.lc.from) * 6 * c.lc.p * (1 - c.lc.p) / LC_T : 0;
      c.yaw = Math.atan2(-latV, dir * Math.max(2, c.v));
      if (c.hidden || Math.abs(c.s) > halfL + 5) { mesh.setMatrixAt(c.ti, m4.makeScale(0, 0, 0)); }
      else mesh.setMatrixAt(c.ti, m4.compose(p3.set(c.x, 0, c.z), q.setFromAxisAngle(up, c.yaw), one));
      const i = cars.indexOf(c), vis = !c.hidden && Math.abs(c.s) <= halfL + 5 ? 1 : 0;
      const sp = c.type.spec, [hL, hR] = sp.head, [tL, tR] = sp.tail;
      lw(c, hL[0] + 0.104, hL[1], hL[2], heads.pos, i * 2); lw(c, hR[0] + 0.104, hR[1], hR[2], heads.pos, i * 2 + 1);
      lw(c, tL[0] - 0.08, tL[1], tL[2], rears.pos, i * 4); lw(c, tR[0] - 0.08, tR[1], tR[2], rears.pos, i * 4 + 1);
      // indicators on the side the vehicle is moving to (front and rear corners); local -z is the driver's left
      const side = (c.lc || c.pend >= 0) ? Math.sign((c.lc ? c.lc.to - c.lc.from : c.pend - c.lane) * (c.far ? -1 : 1)) : 0;
      const hw = (sp.width ?? 1.8) / 2;
      lw(c, hL[0], hL[1] + 0.08, side * hw, rears.pos, i * 4 + 2); lw(c, tL[0], tL[1] + 0.052, side * hw, rears.pos, i * 4 + 3);
      const hk = vis * night * 0.95, tk = vis * Math.max(night * (0.42 + 0.5 * c.brake), (1 - night) * 0.8 * c.brake);
      const ik = vis * (side !== 0 && blink ? 1 : 0) * (0.34 + 0.66 * night);
      for (const k of [0, 1]) heads.col.setXYZ(i * 2 + k, HEAD[0] * hk, HEAD[1] * hk, HEAD[2] * hk);
      for (const k of [0, 1]) rears.col.setXYZ(i * 4 + k, TAIL[0] * tk, TAIL[1] * tk, TAIL[2] * tk);
      for (const k of [2, 3]) rears.col.setXYZ(i * 4 + k, AMB[0] * ik, AMB[1] * ik, AMB[2] * ik);
      const L = lights.arr, o = i * 6, h2 = c.len / 2;
      if (vis) { L[o] = c.x + dir * h2; L[o + 1] = 0.7; L[o + 2] = c.z; L[o + 3] = c.x - dir * h2; L[o + 4] = 0.75; L[o + 5] = c.z; }
      else { L[o] = L[o + 3] = 1e5; L[o + 2] = L[o + 5] = 0; }
    }
    for (const m of meshes) m.instanceMatrix.needsUpdate = true;
    heads.pos.needsUpdate = heads.col.needsUpdate = rears.pos.needsUpdate = rears.col.needsUpdate = true;
  }

  return {
    group, lights,
    /** dt (s) on the ambient clock; ctrl in world x: { obs, cls, zones, yields, farK }. */
    update(dt, ctrl, tMs) {
      compile(ctrl, dt);
      let r = Math.min(dt, 0.25);
      while (r > 1e-4) { const h = Math.min(0.052, r); step(h, tMs); r -= h; }
      draw(tMs);
    },
    /** A short pre-roll under the current constraints (after a jump in the story). */
    settle(ctrl, seconds = 24) {
      compile(ctrl, 0);
      for (let t = 0; t < seconds; t += 0.2) step(0.2, 0);
      draw(0);
    },
    reset() { reset(); prevObs.clear(); },
    setLook({ day = 0 } = {}) { night = 1 - 0.92 * day; },
    stats() {
      const vis = cars.filter((c) => !c.hidden && Math.abs(c.s) <= halfL);
      return { n: cars.length, visible: vis.length, changing: vis.filter((c) => c.lc).length, signalling: vis.filter((c) => c.pend >= 0 && !c.lc).length,
        byLane: [0, 1, 2].map((l) => vis.filter((c) => !c.far && c.lane === l).length), meanV: vis.reduce((a, c) => a + c.v, 0) / (vis.length || 1),
        cars: cars.map((c, id) => ({ id, on: !c.hidden && Math.abs(c.s) <= halfL, far: c.far, lane: c.lane, y: +c.y.toFixed(3), s: +c.s.toFixed(2), v: +c.v.toFixed(2), len: c.len, type: c.type.name, sig: c.pend >= 0 })) };
    }
  };
}

// ---------------------------------------------------------------- the work zone (Director §3: a recognisable taper)
const r01 = (u, a, b) => Math.min(1, Math.max(0, (u - a) / (b - a)));
function vc(geo, rgb, m = null) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g !== geo) geo.dispose();
  g.deleteAttribute("uv"); if (m) g.applyMatrix4(m);
  const c = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < c.length; i += 3) c.set(rgb, i);
  g.setAttribute("color", new THREE.BufferAttribute(c, 3));
  return g;
}
/** Closure window of lane 0 at N-009 (u) and its layout (m from the node along traffic). Shared with the stage's constraints. */
export const WORK = Object.freeze({ on: 35.85, off: 39.3, taper: -40, line: -12, end: 22, exit: 26 });
/**
 * A lane-0 closure in front of the work zone: an entry taper of cones across the lane, a line of cones along the lane
 * line past the crew, a short exit taper, and two advance signs (an amber diamond with an abstract merge arrow, no text).
 * Placed one by one from upstream as the works start and removed in reverse order after the crew leaves (u).
 * Illustrative layout, compressed like the corridor's spacing; not a traffic-management plan.
 */
export function createWorkZone({ keep, ax, x9, lane1, laneW = 3.6, vergeZ }) {
  const group = new THREE.Group(); group.name = "work-zone"; group.visible = false;
  const edge = lane1 + laneW / 2, line = lane1 - laneW / 2 + 0.3;
  const spots = [];
  for (let d = WORK.taper; d < WORK.line; d += 2.8) spots.push([d, edge - 0.25 + (line - edge + 0.25) * ((d - WORK.taper) / (WORK.line - WORK.taper))]);
  for (let d = WORK.line; d <= WORK.end; d += 4) spots.push([d, line]);
  for (let d = WORK.end + 2; d <= WORK.exit; d += 2) spots.push([d, line + (edge - 0.25 - line) * ((d - WORK.end) / (WORK.exit - WORK.end))]);
  const T = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);
  const cone = mergeGeometries([
    vc(new THREE.BoxGeometry(0.42, 0.04, 0.42), [0.08, 0.07, 0.07], T(0, 0.02, 0)),
    vc(new THREE.CylinderGeometry(0.03, 0.17, 0.66, 8), [0.95, 0.34, 0.07], T(0, 0.37, 0)),
    vc(new THREE.CylinderGeometry(0.083, 0.104, 0.12, 8), [0.92, 0.92, 0.9], T(0, 0.43, 0))]);
  const mat = keep(new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x2a1205 }));
  const cones = new THREE.InstancedMesh(keep(cone), mat, spots.length);
  cones.frustumCulled = false; group.add(cones); keep({ dispose: () => cones.dispose() });
  // advance signs: on the verge (for every lane) and one on the median shoulder before the taper; facing approaching traffic
  const sR = new THREE.Matrix4().makeRotationX(Math.PI / 4), arrowR = new THREE.Matrix4().makeRotationX(-0.6);
  const sign = mergeGeometries([
    vc(new THREE.CylinderGeometry(0.045, 0.045, 2.3, 6), [0.45, 0.47, 0.5], T(0, 1.15, 0)),
    vc(new THREE.BoxGeometry(0.03, 0.82, 0.82), [1, 0.64, 0.12], T(0, 2.55, 0).multiply(sR)),
    vc(new THREE.BoxGeometry(0.035, 0.46, 0.08), [0.06, 0.06, 0.06], T(-0.012 * ax, 2.52, 0.03).multiply(arrowR)),
    vc(new THREE.BoxGeometry(0.035, 0.12, 0.2), [0.06, 0.06, 0.06], T(-0.012 * ax, 2.36, 0.2))]);
  const signs = new THREE.InstancedMesh(keep(sign), keep(new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x1c1406 })), 3);
  const signAt = [[-170, (vergeZ ?? lane1 - 3 * laneW) + 0.9], [-95, (vergeZ ?? lane1 - 3 * laneW) + 0.9], [-62, -0.85]];
  signs.frustumCulled = false; group.add(signs); keep({ dispose: () => signs.dispose() });
  const m4 = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  let key = null;
  return {
    group, spots: spots.length,
    /** Cones and signs at story position u. */
    set(u) {
      const k = Math.round(u * 400);
      if (k === key) return; key = k;
      const n = spots.length;
      spots.forEach(([d, z], i) => {
        const a = WORK.on + 0.052 + 0.012 * i, b = WORK.off - 0.12 + 0.01 * (n - 1 - i);
        const sc = r01(u, a, a + 0.02) * (1 - r01(u, b, b + 0.02));
        cones.setMatrixAt(i, m4.compose(p.set(x9 + d * ax, 0, z), q.identity(), s.setScalar(sc || 1e-4)));
      });
      signAt.forEach(([d, z], i) => {
        const sc = r01(u, WORK.on - 0.02 + 0.02 * i, WORK.on + 0.02 * i) * (1 - r01(u, WORK.off + 0.02, WORK.off + 0.06));
        signs.setMatrixAt(i, m4.compose(p.set(x9 + d * ax, 0, z), q.identity(), s.setScalar(sc || 1e-4)));
      });
      cones.instanceMatrix.needsUpdate = true; signs.instanceMatrix.needsUpdate = true;
    }
  };
}