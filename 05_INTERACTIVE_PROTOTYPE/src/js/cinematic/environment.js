// Pilot-corridor environment (M7 CP5A art-direction preview; story only, Director D2-D4).
//
// A stylised tropical highway setting around the story's private corridor kit: cut-slope and verge terrain with a
// drainage swale and concrete drain, an oil-palm plantation, clustered rainforest canopy and roadside shrubs, two layers
// of forested ridges, an unlit overhead sign gantry (no text), sparse stars, and a procedural asphalt grade for the
// carriageway. Everything is ILLUSTRATIVE scenery (no surveyed route, place, operator or sign content is depicted) and
// is built once, deterministically, from primitives; instancing keeps it to a few draw calls. The kit and its shared
// module are untouched; the caller shows the group only on the pilot corridor (timeline `pilot`).
//
// Geometry facts it relies on (mirroring corridor-kit.js): node rail at z = 0, road on -z, verge rails at layout.vergeZ
// and layout.farVergeZ, the ground at y = 0, the road plane at y = 0 between the verge rails.

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

/** mulberry32: the same seed always gives the same scenery. */
function seeded(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** Smooth 1D value noise in [-1, 1] (deterministic; period 256). */
function noise1(seed) {
  const r = seeded(seed), v = Float32Array.from({ length: 256 }, () => r() * 2 - 1);
  return (x) => { const i = Math.floor(x), f = x - i, a = v[i & 255], b = v[(i + 1) & 255], s = f * f * (3 - 2 * f); return a + (b - a) * s; };
}
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const colourise = (g, fn) => {
  const p = g.attributes.position, c = new Float32Array(p.count * 3), o = [0, 0, 0];
  for (let i = 0; i < p.count; i++) { fn(p.getX(i), p.getY(i), p.getZ(i), o); c.set(o, i * 3); }
  g.setAttribute("color", new THREE.BufferAttribute(c, 3)); return g;
};
const flatPart = (g) => { const n = g.index ? g.toNonIndexed() : g; if (n !== g) g.dispose(); n.deleteAttribute("uv"); return n; };

/** Oil palm: a 6 m trunk and a crown of arching, folded fronds (two hanging dead fronds), ~130 triangles. */
function palmGeometry() {
  const parts = [];
  const trunk = flatPart(new THREE.CylinderGeometry(0.2, 0.3, 6, 6, 2, true).translate(0, 3, 0));
  parts.push(colourise(trunk, (x, y, z, o) => { const k = 0.75 + 0.25 * (y / 6); o[0] = 0.17 * k; o[1] = 0.14 * k; o[2] = 0.11 * k; }));
  const pos = [], col = [];
  const F = 9;
  for (let f = 0; f < F; f++) {
    const a = (f / F) * Math.PI * 2 + (f % 2) * 0.2, dead = f === 2 || f === 6;
    const ca = Math.cos(a), sa = Math.sin(a), len = dead ? 2.6 : 3.42 + (f % 3) * 0.25, lift = dead ? -0.2 : 0.9, droop = dead ? 3.22 : 2.1;
    const pt = (t, side) => {
      const r = len * t, y = 6 + lift * t - droop * t * t, w = (0.62 * Math.sin(Math.PI * Math.min(1, t * 1.15)) + 0.04) * side;
      const fold = Math.abs(side) > 0 ? -0.12 * Math.sin(Math.PI * t) : 0;
      return [ca * r - sa * w, y + fold, sa * r + ca * w];
    };
    const green = (t) => dead ? [0.2, 0.15, 0.08] : [0.07 + 0.06 * t, 0.12 + 0.104 * t, 0.06 + 0.04 * t];
    const ts = [0, 0.34, 0.68, 1];
    for (let k = 0; k < ts.length - 1; k++) {
      const t0 = ts[k], t1 = ts[k + 1];
      for (const side of [-1, 1]) {
        const a0 = pt(t0, 0), a1 = pt(t1, 0), b0 = pt(t0, side), b1 = pt(t1, side);
        pos.push(...a0, ...b0, ...b1, ...a0, ...b1, ...a1);
        const c0 = green(t0), c1 = green(t1);
        col.push(...c0, ...c0, ...c1, ...c0, ...c1, ...c1);
      }
    }
  }
  const crown = new THREE.BufferGeometry();
  crown.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); crown.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  crown.computeVertexNormals();
  parts.push(crown);
  return mergeGeometries(parts);
}
/** Rainforest canopy tree: a trunk and four faceted crown masses, darker underneath. Height ~10 m at scale 1. */
function canopyGeometry() {
  const parts = [];
  parts.push(colourise(flatPart(new THREE.CylinderGeometry(0.22, 0.38, 5, 5, 1, true).translate(0, 2.5, 0)), (x, y, z, o) => { o[0] = 0.12; o[1] = 0.104; o[2] = 0.08; }));
  const blobs = [[0, 7.4, 0, 3.1], [1.6, 6.4, 0.8, 2.3], [-1.5, 6.6, -0.6, 2.4], [0.3, 8.8, -0.4, 2.0]];
  blobs.forEach(([x, y, z, r], i) => {
    const g = flatPart(new THREE.IcosahedronGeometry(r, i === 0 ? 1 : 0)); g.scale(1, 0.78, 1); g.translate(x, y, z);
    parts.push(colourise(g, (px, py, pz, o) => { const k = smooth(4.6, 10.5, py); o[0] = 0.052 + 0.052 * k; o[1] = 0.09 + 0.104 * k; o[2] = 0.052 + 0.04 * k; }));
  });
  return mergeGeometries(parts);
}
/** Emergent rainforest tree: a tall clear bole and a broad, flat-topped crown above the canopy (~15 m at scale 1). */
function emergentGeometry() {
  const parts = [];
  parts.push(colourise(flatPart(new THREE.CylinderGeometry(0.265, 0.48, 12.5, 6, 1, true).translate(0, 6.25, 0)), (x, y, z, o) => { const k = y / 12.5; o[0] = 0.15 + 0.052 * k; o[1] = 0.135 + 0.04 * k; o[2] = 0.11 + 0.03 * k; }));
  [[0, 14.2, 0, 3.9], [2.6, 13.4, 1.1, 2.6], [-2.4, 13.6, -1.3, 2.8], [0.6, 13.1, -2.6, 2.2]].forEach(([x, y, z, r], i) => {
    const g = flatPart(new THREE.IcosahedronGeometry(r, i === 0 ? 1 : 0)); g.scale(1, 0.46, 1); g.translate(x, y, z);
    parts.push(colourise(g, (px, py, pz, o) => { const k = smooth(12.4, 15.6, py); o[0] = 0.06 + 0.06 * k; o[1] = 0.104 + 0.11 * k; o[2] = 0.055 + 0.045 * k; }));
  });
  return mergeGeometries(parts);
}
/** Roadside shrub: three low faceted masses (~1 m). */
function shrubGeometry() {
  const parts = [];
  for (const [x, y, z, r] of [[0, 0.45, 0, 0.62], [0.55, 0.35, 0.2, 0.45], [-0.5, 0.32, -0.15, 0.42]]) {
    const g = flatPart(new THREE.IcosahedronGeometry(r, 0)); g.scale(1, 0.8, 1); g.translate(x, y, z);
    parts.push(colourise(g, (px, py, pz, o) => { const k = smooth(0, 0.9, py); o[0] = 0.06 + 0.052 * k; o[1] = 0.104 + 0.08 * k; o[2] = 0.052 + 0.03 * k; }));
  }
  return mergeGeometries(parts);
}

/**
 * layout: { halfL, lane1, laneW, vergeZ, farVergeZ, medianZ }; nx, ax: the story node's x and the traffic axis;
 * keep: the stage's disposal list; detail: the rendering profile's workload factor (counts only); avoid: [x, z]
 * points kept clear (CCTV masts). Returns { group, setLook({ day, blue }), patchAsphalt(material), stats }.
 */
export function createPilotEnvironment({ layout, nx, ax, keep, detail = 1, avoid = [], seed = 2167 }) {
  const { halfL, vergeZ, farVergeZ, medianZ } = layout;
  const group = new THREE.Group(); group.name = "pilot-environment"; group.visible = false;
  const rnd = seeded(seed), nA = noise1(seed + 1), nB = noise1(seed + 2), nC = noise1(seed + 3);
  const counts = {};
  const X0 = -halfL - 200, X1 = halfL + 200;

  // ---------------------------------------------------------------- terrain: verge, swale, cut slope, plantation, hills
  // s: metres outward from a verge rail. Near side (-z, the camera side of Act VI): a grassed cut slope rising 6-10 m,
  // forest on its crest. Far side (+z): a low embankment, then flat plantation ground rising to hills.
  const S = [0, 0.9, 1.6, 2.3, 3, 3.8, 5, 6.5, 8.5, 11, 14, 18, 23, 29, 36, 44, 54, 66, 80, 96, 114, 134, 156, 180];
  const swale = (s) => -0.42 * Math.exp(-(((s - 2.3) / 0.75) ** 2));
  const hNear = (x, s) => swale(s) + smooth(4.5, 30, s) * (7.5 + 2.2 * nA(x * 0.011) + 1.2 * nB(x * 0.047)) + smooth(30, 150, s) * (4 + 6 * nC(x * 0.007))
    + 0.35 * nB(x * 0.21 + s * 0.3) * smooth(3.52, 9, s);
  const hFar = (x, s) => swale(s) - 0.55 * smooth(3.6, 9, s) + 0.6 * nA(x * 0.03 + s * 0.052) * smooth(9, 20, s) + smooth(100, 175, s) * (9 + 7 * nC(x * 0.009 + 4));
  const heightAt = (x, z) => (z < vergeZ ? hNear(x, vergeZ - z) : z > farVergeZ ? hFar(x, z - farVergeZ) : 0);
  const grass = (x, s, near, o) => {
    const v = 0.88 + 0.14 * nB(x * 0.09 + s * 0.17) + 0.08 * nA(x * 0.4 + s);
    let r, g, b;
    if (s < 1.7) { r = 0.16; g = 0.2; b = 0.12; }                                  // mown verge
    else if (s < 3.42) { r = 0.11; g = 0.14; b = 0.09; }                             // the wet swale
    else if (near && s < 30) { const k = smooth(4, 26, s); r = 0.16 + 0.052 * k; g = 0.2 + 0.03 * k; b = 0.11; }   // the grassed cut slope (lalang)
    else { r = 0.105; g = 0.135; b = 0.083; }                                       // plantation floor and forest ground (CP5B: a little lighter, so silhouettes read)
    o[0] = r * v; o[1] = g * v; o[2] = b * v;
  };
  const terrainMat = keep(new THREE.MeshLambertMaterial({ vertexColors: true }));
  for (const near of [true, false]) {
    const nxs = 170, pos = [], col = [], idx = [], o = [0, 0, 0];
    for (let j = 0; j < S.length; j++) for (let i = 0; i <= nxs; i++) {
      const x = X0 + ((X1 - X0) * i) / nxs, s = S[j] + 0.7, z = near ? vergeZ - s : farVergeZ + s;
      pos.push(x, near ? hNear(x, s) : hFar(x, s), z); grass(x, s, near, o); col.push(...o);
    }
    for (let j = 0; j < S.length - 1; j++) for (let i = 0; i < nxs; i++) {
      const a = j * (nxs + 1) + i, b = a + 1, c = a + nxs + 1, d = c + 1;
      if (near) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
    }
    const g = keep(new THREE.BufferGeometry());
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, terrainMat); m.renderOrder = -3; group.add(m);
  }
  // concrete drains in the swales (a leading line along each verge)
  const drainMat = keep(new THREE.MeshLambertMaterial({ color: 0x4a4e50 }));
  for (const z of [vergeZ - 3, farVergeZ + 3]) {
    const d = new THREE.Mesh(keep(new THREE.PlaneGeometry(X1 - X0, 0.7)), drainMat); d.rotation.x = -Math.PI / 2; d.position.set(0, -0.39, z); group.add(d);
  }

  // ---------------------------------------------------------------- vegetation (instanced; counts scale with detail)
  const clear = (x, z, r) => avoid.every(([ax0, az0]) => Math.hypot(x - ax0, z - az0) > r);
  const qy = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), m4 = new THREE.Matrix4(), p3 = new THREE.Vector3(), s3 = new THREE.Vector3(), c3 = new THREE.Color();
  const foliage = keep(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, flatShading: true }));
  const placed = [];
  function instanced(geo, list, name, tint) {
    const mesh = new THREE.InstancedMesh(keep(geo), foliage, Math.max(1, list.length));
    list.forEach(([x, z, sc, rot, k, tilt = 0], i) => {
      qy.setFromAxisAngle(up, rot);
      if (tilt) qy.premultiply(lean.setFromAxisAngle(ax3.set(Math.cos(rot * 3), 0, Math.sin(rot * 3)), tilt));
      m4.compose(p3.set(x, heightAt(x, z) - 0.052, z), qy, s3.set(sc, sc * (0.9 + 0.2 * k), sc)); mesh.setMatrixAt(i, m4);
      mesh.setColorAt(i, c3.setRGB(...tint(k)));
    });
    placed.push({ mesh, list });
    // drawn before the terrain and the road planes, so the foliage occludes them (early depth rejection, not overdraw)
    mesh.count = list.length; mesh.name = name; mesh.renderOrder = -4; group.add(mesh); keep({ dispose: () => mesh.dispose() }); counts[name] = list.length;
    return mesh;
  }
  // CP5B (Director §1): composition rather than a uniform planting. Far side: oil-palm estate in BLOCKS of different
  // ages (young, mature, old and tall), each with its own row offset and front edge, separated by estate tracks and
  // strips of secondary forest; occasional missing and leaning palms. Near side: an irregular forest edge on the
  // cut-slope crest with clumps and clearings from a density field, a few emergent trees above the canopy, pioneer
  // saplings and shrub drifts below it. Distant thinning at the lighter profiles. All deterministic from the seed.
  const far1 = Math.min(1, detail + 0.15), distK = detail >= 1.4 ? 1 : 0.66;
  const palms = [], trees = [], tall = [];
  const lean = new THREE.Quaternion(), ax3 = new THREE.Vector3();
  {
    let x = nx - 214;
    const AGES = [[0.64, 0.12, 8], [0.94, 0.16, 10], [1.12, 0.13, 9], [0.86, 0.2, 10]];   // scale, spread, rows
    let bi = 0;
    while (x < nx + 236) {
      const w = 70 + rnd() * 80, gap = 10 + rnd() * 14, [sc0, scV, rows0] = AGES[(bi * 3 + Math.floor(rnd() * 2)) % AGES.length];
      const rows = Math.max(3, rows0 - Math.floor(rnd() * 2)), front = 16 + rnd() * 6, off = rnd() * 9, PS = 8.6 + rnd() * 0.8, PR = 7.6 + rnd() * 0.6;
      for (let r = 0; r < rows; r++) for (let px = x + off + (r % 2) * PS / 2; px < x + w; px += PS) {
        if (rnd() > 0.93 * far1) continue;                                          // missing palms
        const s = front + r * PR + (rnd() - 0.5) * 1.1, xx = px + (rnd() - 0.5) * 1.3;
        palms.push([xx, farVergeZ + s, sc0 + (rnd() - 0.5) * 2 * scV, rnd() * 6.283, rnd(), rnd() < 0.12 ? 0.052 + rnd() * 0.07 : rnd() * 0.025]);
      }
      // the strip between blocks: a track with a grass verge, or regrowth (small trees and shrubs)
      if (rnd() < 0.55) for (let i = 0; i < 3 + Math.floor(rnd() * 4); i++) trees.push([x + w + gap * rnd(), farVergeZ + front + rnd() * rows * PR, 0.5 + rnd() * 0.45, rnd() * 6.283, rnd()]);
      x += w + gap; bi++;
    }
  }
  instanced(palmGeometry(), palms, "palms", (k) => [0.82 + 0.34 * k, 0.88 + 0.24 * k, 0.84 + 0.2 * k]);
  // forest from a density field (clumps and clearings): random candidates, kept by the local density
  const dens = (x, s, o) => smooth(-0.35, 0.45, nB(x * 0.012 + o) + 0.55 * nC(x * 0.041 + s * 0.03 + o));
  const thin = 0.55 + 0.45 * Math.min(1, detail);
  for (let i = 0; i < 1000; i++) {
    const xx = nx - 300 + rnd() * 620, s0 = rnd() ** 1.15 * 150, edge = 26 + 9 * (0.5 + 0.5 * nA(xx * 0.02 + 3)), s = edge + s0, z = vergeZ - s;
    const r1 = rnd(), r2 = rnd(), r3 = rnd(), r4 = rnd();
    if (!clear(xx, z, 9) || r1 > dens(xx, s, 0) * 0.58 * thin * (s > 110 ? distK : 1)) continue;
    const big = s0 < 25 ? 0.6 + r2 * 0.5 : 0.75 + r2 ** 1.5 * 1;                   // smaller trees at the edge
    (r3 < 0.09 && s0 > 12 ? tall : trees).push([xx, z, big, r4 * 6.283, rnd()]);
  }
  for (let i = 0; i < 516; i++) {                                                  // behind the estate
    const xx = nx - 300 + rnd() * 620, ss = 96 + rnd() * 80, r1 = rnd(), r2 = rnd(), r3 = rnd();
    if (r1 > dens(xx, ss, 31) * 0.6 * thin * (ss > 140 ? distK : 1)) continue;
    (r3 < 0.07 ? tall : trees).push([xx, farVergeZ + ss, 0.78 + r2 ** 1.5 * 0.95, rnd() * 6.283, rnd()]);
  }  // pioneer saplings on the slope below the forest edge (breaks the edge into a gradient)
  for (let i = 0; i < Math.round(70 * Math.min(1, detail)); i++) {
    const xx = nx - 260 + rnd() * 540, s = 10 + rnd() * 18, z = vergeZ - s;
    if (!clear(xx, z, 6) || dens(xx, s, 7) < 0.3) continue;
    trees.push([xx, z, 0.32 + rnd() * 0.22, rnd() * 6.283, rnd()]);
  }
  instanced(canopyGeometry(), trees, "canopy", (k) => [0.78 + 0.4 * k, 0.84 + 0.32 * k, 0.8 + 0.265 * k]);
  instanced(emergentGeometry(), tall, "emergent", (k) => [0.9 + 0.2 * k, 0.92 + 0.16 * k, 0.88 + 0.14 * k]);
  // shrubs: drifts along the verges beyond the swale and on the slope, gaps between
  const shrubs = [];
  for (let i = 0; i < Math.round(470 * detail); i++) {
    const near = rnd() < 0.6, x = nx - 220 + rnd() * 470 + 18 * nA(i * 0.37);
    const s = near ? 3.9 + rnd() ** 1.6 * 26 : 3.9 + rnd() ** 2.2 * 11;
    const z = near ? vergeZ - s : farVergeZ + s;
    if (!clear(x, z, 3)) continue;
    if (nB(x * 0.052 + (near ? 0 : 40)) < -0.2 && rnd() < 0.8) continue;
    shrubs.push([x, z, 0.6 + rnd() * 1.2, rnd() * 6.283, rnd()]);
  }
  instanced(shrubGeometry(), shrubs, "shrubs", (k) => [0.8 + 0.42 * k, 0.86 + 0.32 * k, 0.8 + 0.22 * k]);
  // ---------------------------------------------------------------- guardrail definition: I-section posts and spacer blocks
  // Replaces the kit's box posts on the pilot corridor (same runs and spacing; the W-beam itself is the kit's, unchanged).
  {
    const runs = [[0, 1], [medianZ * 2, -1], [vergeZ, -1], [farVergeZ, 1]], list = [];
    for (const [z0, side] of runs) for (let x = -halfL + 2; x < halfL; x += 4) list.push([x, z0, side]);
    const I = new THREE.Shape();                                                   // 152 x 102 mm I-section (illustrative)
    [[-0.051, -0.076], [0.051, -0.076], [0.051, -0.066], [0.004, -0.066], [0.004, 0.066], [0.051, 0.066], [0.051, 0.076], [-0.051, 0.076],
      [-0.051, 0.066], [-0.004, 0.066], [-0.004, -0.066], [-0.051, -0.066]].forEach(([x, y], i) => (i ? I.lineTo(x, y) : I.moveTo(x, y)));
    const postGeo = keep(new THREE.ExtrudeGeometry(I, { depth: 0.92, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, -0.12, 0));
    const blockGeo = keep(new THREE.BoxGeometry(0.15, 0.36, 0.13));
    const steelMat = keep(new THREE.MeshStandardMaterial({ color: 0x9aa2a8, metalness: 0.5, roughness: 0.5 }));
    const blockMat = keep(new THREE.MeshLambertMaterial({ color: 0x34373a }));
    const posts = new THREE.InstancedMesh(postGeo, steelMat, list.length), blocks = new THREE.InstancedMesh(blockGeo, blockMat, list.length);
    list.forEach(([x, z0, side], i) => {
      m4.makeTranslation(x, 0, z0 + side * 0.21); posts.setMatrixAt(i, m4);
      m4.makeTranslation(x, 0.6, z0 + side * 0.085); blocks.setMatrixAt(i, m4);
    });
    group.add(posts, blocks); keep({ dispose: () => { posts.dispose(); blocks.dispose(); } }); counts.posts = list.length;
  }

  // ---------------------------------------------------------------- forested ridges (two silhouette layers, fog-free)
  const RIDGE_NIGHT = [new THREE.Color(0x0a0f15), new THREE.Color(0x0f151e)], RIDGE_DAY = [new THREE.Color(0x6f8492), new THREE.Color(0x93a7b5)];
  const ridgeMats = [];
  const cz = (vergeZ + farVergeZ) / 2;
  [[380, 26, 30, 11], [600, 44, 52, 23]].forEach(([R, base, amp, sd], layer) => {
    const N = 320, pos = [], idx = [], nR = noise1(seed + 10 + sd), nF = noise1(seed + 20 + sd);
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2, top = base + amp * (0.5 + 0.5 * nR(i * 0.052)) + 3.52 * nF(i * 0.9) + 1.5 * nF(i * 2.7);
      const x = nx + Math.cos(a) * R * 1.25, z = cz + Math.sin(a) * R;
      pos.push(x, -12, z, x, top, z);
    }
    for (let i = 0; i < N; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const g = keep(new THREE.BufferGeometry()); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    const mat = keep(new THREE.MeshBasicMaterial({ color: RIDGE_NIGHT[layer].clone(), fog: false, side: THREE.DoubleSide }));
    ridgeMats.push(mat);
    const m = new THREE.Mesh(g, mat); m.renderOrder = -9 + layer * -0.5; m.frustumCulled = false; group.add(m);
  });

  // ---------------------------------------------------------------- an unlit overhead sign gantry (no text: abstract bars)
  {
    const gx = nx + 128 * ax, steel = keep(new THREE.MeshLambertMaterial({ color: 0x5d6368 }));
    const board = keep(new THREE.MeshLambertMaterial({ color: 0x0e3a24, emissive: new THREE.Color(0x02140b) }));
    const white = keep(new THREE.MeshLambertMaterial({ color: 0xcfd3cf, emissive: new THREE.Color(0x1c1e1c) }));
    const g = new THREE.Group(); g.position.set(gx, 0, 0);
    const box = (w, h, d, mat, x, y, z) => { const m = new THREE.Mesh(keep(new THREE.BoxGeometry(w, h, d)), mat); m.position.set(x, y, z); g.add(m); return m; };
    const zA = vergeZ - 1.4, zB = medianZ, span = zB - zA;
    for (const z of [zA, zB]) box(0.45, 7.4, 0.45, steel, 0, 3.7, z);
    box(0.5, 0.42, span + 0.6, steel, 0, 6.9, (zA + zB) / 2); box(0.32, 0.3, span + 0.6, steel, 0, 6.35, (zA + zB) / 2);
    const bz = (zA + zB) / 2 - 1.2, bw = 7.2;
    box(0.14, 2.5, bw, board, -0.3 * ax, 8.3, bz);
    for (const [y, h] of [[9.5, 0.06], [7.1, 0.06]]) box(0.16, h, bw - 0.25, white, -0.3 * ax, y, bz);
    for (const dz of [-bw / 2 + 0.12, bw / 2 - 0.12]) box(0.16, 2.35, 0.06, white, -0.3 * ax, 8.3, bz + dz);
    [[8.85, 3.6, -0.9], [8.25, 2.6, -1.4], [7.7, 3.1, -1.15]].forEach(([y, w, off]) => box(0.16, 0.3, w, white, -0.3 * ax, y, bz + off));
    box(0.16, 1.1, 0.9, white, -0.3 * ax, 8.3, bz + 2.4);                           // an abstract direction panel
    group.add(g);
  }

  // ---------------------------------------------------------------- sparse stars (fog-free, constant size)
  const NS = Math.round(380 * detail), sp = new Float32Array(NS * 3), sc = new Float32Array(NS * 3);
  for (let i = 0; i < NS; i++) {
    const a = rnd() * 6.283, y = 0.14 + rnd() ** 0.8 * 0.86, r = Math.sqrt(1 - y * y), k = 0.18 + rnd() ** 3 * 0.55;
    sp.set([nx + Math.cos(a) * r * 640, y * 640, cz + Math.sin(a) * r * 640], i * 3); sc.set([k * 0.9, k * 0.95, k], i * 3);
  }
  const starGeo = keep(new THREE.BufferGeometry()); starGeo.setAttribute("position", new THREE.BufferAttribute(sp, 3)); starGeo.setAttribute("color", new THREE.BufferAttribute(sc, 3));
  const starMat = keep(new THREE.PointsMaterial({ size: 1.6, sizeAttenuation: false, vertexColors: true, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
  const stars = new THREE.Points(starGeo, starMat); stars.renderOrder = -8; stars.frustumCulled = false; group.add(stars);

  // ---------------------------------------------------------------- asphalt grade (carriageway shader patch)
  const AU = { aK: { value: 0 }, aLanes: { value: layout.lanes } };
  /** A world-space aggregate, wheel-path polish and lane-centre staining on the road plane; aK = 0 leaves it unchanged. */
  function patchAsphalt(mat) {
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, AU);
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vAw;")
        .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvAw = (modelMatrix * vec4(transformed, 1.)).xyz;");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>
        varying vec3 vAw; uniform float aK; uniform float aLanes[6];
        float aH(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float aN(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3. - 2.0 * f);
          return mix(mix(aH(i), aH(i + vec2(1, 0)), u.x), mix(aH(i + vec2(0, 1)), aH(i + vec2(1, 1)), u.x), u.y); }`)
        .replace("#include <color_fragment>", `#include <color_fragment>
        if (aK > 0.0) {
          vec2 p = vAw.xz;
          float n = aN(p * 7.) * 0.45 + aN(p * 1.3) * 0.3 + aN(p * vec2(0.052, 0.4)) * 0.25;
          float wear = 0.0, stain = 0.0;
          for (int i = 0; i < 6; i++) { float d = vAw.z - aLanes[i];
            wear += exp(-pow((abs(d) - 0.88) / 0.3, 2.0)); stain += exp(-pow(d / 0.32, 2.0)); }
          float g = mix(0.8, 1.12, n) * (1. + 0.13 * wear) * (1. - 0.16 * stain * (0.6 + 0.4 * aN(p * vec2(0.08, 1.))));
          diffuseColor.rgb *= mix(1., g, aK);
        }`);
    };
    mat.customProgramCacheKey = () => "h67-asphalt";
    mat.needsUpdate = true;
  }

  const look = { day: -1, blue: -1 };
  /** Day and blue-hour grade of the fog-free layers (ridges, stars); the lit layers follow the stage's own lights. */
  function setLook({ day = 0, blue = 0 }) {
    if (day === look.day && blue === look.blue) return;
    look.day = day; look.blue = blue;
    ridgeMats.forEach((m, i) => m.color.copy(RIDGE_NIGHT[i]).lerp(RIDGE_DAY[i], day));
    starMat.opacity = (1 - day) * (1 - 0.7 * blue); stars.visible = starMat.opacity > 0.01;
  }
  // CP5B: Act VIII's developed corridor. Vegetation standing inside a building footprint (x, z, width, depth; with a
  // margin) gives way as the town rises (k 0..1), so buildings never intersect the planting.
  let townHits = null, townKey = -1;
  function setTown(k, boxes) {
    if (!townHits && boxes) townHits = placed.map(({ list }) => list.map(([x, z]) => boxes.some(([bx, bz, w, d]) => Math.abs(x - bx) < w / 2 + 2.5 && Math.abs(z - bz) < d / 2 + 2.5)));
    if (!townHits) return;
    const key = Math.round(k * 50);
    if (key === townKey) return; townKey = key;
    placed.forEach(({ mesh, list }, j) => {
      list.forEach(([x, z, sc, rot, kk, tilt = 0], i) => {
        if (!townHits[j][i]) return;
        const f = Math.max(1e-4, 1 - k);
        qy.setFromAxisAngle(up, rot);
        if (tilt) qy.premultiply(lean.setFromAxisAngle(ax3.set(Math.cos(rot * 3), 0, Math.sin(rot * 3)), tilt));
        m4.compose(p3.set(x, heightAt(x, z) - 0.052, z), qy, s3.set(sc * f, sc * (0.9 + 0.2 * kk) * f, sc * f)); mesh.setMatrixAt(i, m4);
      });
      mesh.instanceMatrix.needsUpdate = true;
    });
  }
  return { group, setLook, setTown, patchAsphalt, asphalt: AU, heightAt, stats: () => ({ ...counts }) };
}
