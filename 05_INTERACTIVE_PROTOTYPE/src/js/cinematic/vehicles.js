// Stylised low-poly vehicles (M7 CP5A, Director D5): procedural silhouettes for the story's night corridor.
//
// Presentation only and ILLUSTRATIVE: generic body profiles (no make, model, livery or operator is depicted), built once
// from extruded side profiles, wheels and lamp patches. Each builder returns one merged geometry with vertex colours
// (paint parts are white, so a material or instance colour sets the paint; glass, tyres, rims and trim keep their own
// tones) and the lamp positions the caller lights. Local frame: front +x, up +y, ground at y = 0, centred on z.
// Nothing here animates; the caller places and lights the vehicles.

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const PAINT = [1, 1, 1], GLASS = [0.052, 0.065, 0.085], TYRE = [0.035, 0.035, 0.04], RIM = [0.42, 0.43, 0.45];
const TRIM = [0.12, 0.125, 0.13], HEAD = [0.95, 0.93, 0.86], TAIL = [0.55, 0.04, 0.03], PANEL = [0.06, 0.065, 0.07];

/** A part: non-indexed, no uv, one vertex colour, optional transform. */
function part(geo, rgb, m = null) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g !== geo) geo.dispose();
  g.deleteAttribute("uv");
  if (m) g.applyMatrix4(m);
  const n = g.attributes.position.count, c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.set(rgb, i * 3);
  g.setAttribute("color", new THREE.BufferAttribute(c, 3));
  return g;
}
const T = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);
/** A side profile (x, y), extruded across the width and centred on z. */
function extrude(shape, width, bevel = 0) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: width - 2 * bevel, curveSegments: 5, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1 });
  g.translate(0, 0, -(width - 2 * bevel) / 2);
  return g;
}
const poly = (pts) => { const s = new THREE.Shape(); pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); s.closePath(); return s; };
/** A quad from four corners (counter-clockwise seen from its front), lifted along its normal by `lift`. */
function quad(a, b, c, d, rgb, lift = 0.012) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3));
  g.computeVertexNormals();
  const n = new THREE.Vector3().fromBufferAttribute(g.attributes.normal, 0).multiplyScalar(lift);
  g.translate(n.x, n.y, n.z);
  return part(g, rgb);
}
/** A window quad on a sloped edge of the profile, from p (lower) to q (upper), across +-hw; facing forward (front) or back. */
function slopeGlass(p, q, hw, rgb = GLASS, front = true) {
  const z = front ? hw : -hw;
  return quad([p[0], p[1], z], [p[0], p[1], -z], [q[0], q[1], -z], [q[0], q[1], z], rgb);
}
/** A patch on a face of constant x (y0..y1, z0..z1, z0 < z1), facing +x (dir 1, the front) or -x (dir -1, the rear). */
function faceX(x, y0, y1, z0, z1, rgb, dir = 1) {
  return dir > 0 ? quad([x, y0, z1], [x, y0, z0], [x, y1, z0], [x, y1, z1], rgb) : quad([x, y0, z0], [x, y0, z1], [x, y1, z1], [x, y1, z0], rgb);
}
/** The same patch mirrored about z = 0 (z0 < z1 > 0). */
const pairX = (x, y0, y1, z0, z1, rgb, dir, out) => out.push(faceX(x, y0, y1, z0, z1, rgb, dir), faceX(x, y0, y1, -z1, -z0, rgb, dir));
function wheels(list, r, w, out) {
  for (const [x, z] of list) {
    out.push(part(new THREE.CylinderGeometry(r, r, w, 16).rotateX(Math.PI / 2), TYRE, T(x, r, z)));
    out.push(part(new THREE.CylinderGeometry(r * 0.6, r * 0.6, w + 0.02, 10).rotateX(Math.PI / 2), RIM, T(x, r, z)));
  }
}
/** The bottom edge with a wheel-arch notch at each axle (x ascending), drawn from rear to front. */
function arches(s, y, axles, r) {
  for (const x of axles) { s.lineTo(x - r, y); s.absarc(x, y + 0.03, r, Math.PI, 0, true); }
}

/** Tail-lamp wrap on both sides of the body (x0 < x1 near the rear, y0..y1, at |z| = hz), facing outward. */
function sideWrap(x0, x1, y0, y1, hz, rgb, out) {
  out.push(quad([x0, y0, hz], [x1, y0, hz], [x1, y1, hz], [x0, y1, hz], rgb), quad([x1, y0, -hz], [x0, y0, -hz], [x0, y1, -hz], [x1, y1, -hz], rgb));
}

/** Saloon (incident vehicle, traffic): 4.5 m x 1.78 m x 1.42 m. CP5B: a distinct boot deck, wrapped tail lamps, a plate recess. */
export function sedan() {
  const P = [];
  const b = new THREE.Shape(); b.moveTo(-2.22, 0.3); arches(b, 0.3, [-1.38, 1.4], 0.39);
  b.lineTo(2.12, 0.3); b.quadraticCurveTo(2.31, 0.32, 2.3, 0.53); b.lineTo(2.26, 0.67); b.quadraticCurveTo(2.2, 0.77, 1.92, 0.8);
  b.lineTo(0.95, 0.92); b.lineTo(-1.42, 0.97); b.lineTo(-2.08, 0.99); b.quadraticCurveTo(-2.2, 1, -2.24, 0.93);
  b.lineTo(-2.27, 0.66); b.quadraticCurveTo(-2.29, 0.32, -2.22, 0.3);
  P.push(part(extrude(b, 1.78, 0.052), PAINT));
  // the greenhouse (painted pillars and roof) ending at the boot, side windows set just proud of it, both screens
  const gh = [[0.97, 0.9], [0.14, 1.36], [-0.12, 1.41], [-0.62, 1.41], [-0.98, 1.37], [-1.46, 0.97]];
  P.push(part(extrude(poly(gh), 1.46), PAINT));
  P.push(part(extrude(poly([[0.84, 0.96], [0.16, 1.31], [-0.62, 1.35], [-0.94, 1.32], [-1.34, 1]]), 1.5), GLASS));
  P.push(part(new THREE.BoxGeometry(0.104, 0.4, 1.52), PAINT, T(-0.36, 1.14, 0)));               // B-pillar
  P.push(slopeGlass([0.93, 0.93], [0.17, 1.33], 0.66));
  P.push(slopeGlass([-1.42, 0.99], [-0.99, 1.35], 0.62, GLASS, false));
  // trim: sills, bumpers, grille, plate recess; mirrors
  P.push(part(new THREE.BoxGeometry(1.86, 0.104, 1.8), TRIM, T(0.01, 0.36, 0)));
  P.push(part(new THREE.BoxGeometry(0.16, 0.15, 1.66), TRIM, T(2.24, 0.39, 0)), part(new THREE.BoxGeometry(0.18, 0.2, 1.7), TRIM, T(-2.21, 0.42, 0)));
  P.push(faceX(2.33, 0.44, 0.55, -0.42, 0.42, PANEL, 1));
  P.push(faceX(-2.276, 0.54, 0.66, -0.27, 0.27, PANEL, -1));
  for (const z of [-0.96, 0.96]) P.push(part(new THREE.BoxGeometry(0.2, 0.12, 0.12), PAINT, T(0.82, 1, z)));
  // lamp patches (the caller adds the lit lamps and glows at the returned positions)
  pairX(2.31, 0.58, 0.68, 0.45, 0.8, HEAD, 1, P);
  pairX(-2.272, 0.72, 0.88, 0.36, 0.86, TAIL, -1, P);
  P.push(faceX(-2.272, 0.77, 0.81, -0.36, 0.36, TAIL, -1));                                         // light bar between them
  sideWrap(-2.22, -1.98, 0.74, 0.88, 0.902, TAIL, P);
  wheels([[-1.38, -0.76], [-1.38, 0.76], [1.4, -0.76], [1.4, 0.76]], 0.33, 0.24, P);
  return { geo: mergeGeometries(P), length: 4.5, width: 1.78, head: [[2.31, 0.62, -0.64], [2.31, 0.62, 0.64]], tail: [[-2.28, 0.8, -0.62], [-2.28, 0.8, 0.62]],
    haz: [[2.26, 0.7, -0.88], [2.26, 0.7, 0.88], [-2.24, 0.82, -0.88], [-2.24, 0.82, 0.88]], beacon: null, arrow: [] };
}

/** Hatchback (traffic): 4.05 m x 1.74 m x 1.48 m, a short rear overhang and a near-vertical tailgate. */
export function hatch() {
  const P = [];
  const b = new THREE.Shape(); b.moveTo(-1.98, 0.3); arches(b, 0.3, [-1.25, 1.3], 0.37);
  b.lineTo(1.9, 0.3); b.quadraticCurveTo(2.06, 0.32, 2.05, 0.52); b.lineTo(2.0, 0.66); b.quadraticCurveTo(1.95, 0.76, 1.7, 0.79);
  b.lineTo(0.85, 0.92); b.lineTo(-1.86, 0.95); b.lineTo(-1.98, 0.92); b.lineTo(-2.01, 0.58); b.quadraticCurveTo(-2.02, 0.32, -1.98, 0.3);
  P.push(part(extrude(b, 1.74, 0.052), PAINT));
  P.push(part(extrude(poly([[0.86, 0.9], [0.104, 1.4], [-0.2, 1.47], [-1.55, 1.45], [-1.8, 1.37], [-1.92, 0.94]]), 1.44), PAINT));
  P.push(part(extrude(poly([[0.74, 0.95], [0.12, 1.36], [-1.5, 1.4], [-1.72, 1.31], [-1.8, 0.98]]), 1.48), GLASS));
  P.push(part(new THREE.BoxGeometry(0.104, 0.42, 1.5), PAINT, T(-0.48, 1.15, 0)), part(new THREE.BoxGeometry(0.22, 0.4, 1.5), PAINT, T(-1.42, 1.15, 0)));
  P.push(slopeGlass([0.83, 0.92], [0.12, 1.38], 0.66));
  P.push(slopeGlass([-1.9, 0.99], [-1.79, 1.36], 0.58, GLASS, false));
  P.push(part(new THREE.BoxGeometry(0.265, 0.04, 1.3), PAINT, T(-1.8, 1.47, 0)));                  // roof spoiler
  P.push(part(new THREE.BoxGeometry(1.6, 0.104, 1.76), TRIM, T(0.02, 0.36, 0)));
  P.push(part(new THREE.BoxGeometry(0.15, 0.15, 1.62), TRIM, T(1.99, 0.39, 0)), part(new THREE.BoxGeometry(0.17, 0.19, 1.66), TRIM, T(-1.97, 0.42, 0)));
  P.push(faceX(2.07, 0.43, 0.54, -0.38, 0.38, PANEL, 1), faceX(-2.016, 0.52, 0.63, -0.265, 0.265, PANEL, -1));
  for (const z of [-0.94, 0.94]) P.push(part(new THREE.BoxGeometry(0.2, 0.12, 0.12), PAINT, T(0.72, 1, z)));
  pairX(2.04, 0.6, 0.7, 0.42, 0.78, HEAD, 1, P);
  pairX(-2.004, 0.74, 1.04, 0.56, 0.8, TAIL, -1, P);
  sideWrap(-1.98, -1.8, 0.76, 0.92, 0.882, TAIL, P);
  wheels([[-1.25, -0.74], [-1.25, 0.74], [1.3, -0.74], [1.3, 0.74]], 0.31, 0.22, P);
  return { geo: mergeGeometries(P), length: 4.05, width: 1.74, head: [[2.04, 0.66, -0.62], [2.04, 0.66, 0.62]], tail: [[-2.01, 0.9, -0.68], [-2.01, 0.9, 0.68]],
    haz: [], beacon: null, arrow: [] };
}

/** Sport-utility vehicle (traffic): 4.65 m x 1.84 m x 1.72 m, higher ride, an upright tailgate and roof rails. */
export function suv() {
  const P = [];
  const b = new THREE.Shape(); b.moveTo(-2.3, 0.42); arches(b, 0.42, [-1.4, 1.42], 0.43);
  b.lineTo(2.2, 0.42); b.quadraticCurveTo(2.36, 0.44, 2.35, 0.7); b.lineTo(2.3, 0.88); b.quadraticCurveTo(2.24, 0.98, 1.95, 1.02);
  b.lineTo(1, 1.1); b.lineTo(-2.2, 1.12); b.lineTo(-2.3, 1.08); b.lineTo(-2.32, 0.7); b.quadraticCurveTo(-2.345, 0.44, -2.3, 0.42);
  P.push(part(extrude(b, 1.84, 0.052), PAINT));
  P.push(part(extrude(poly([[1.02, 1.08], [0.3, 1.62], [0.052, 1.69], [-1.9, 1.69], [-2.15, 1.61], [-2.24, 1.1]]), 1.66), PAINT));
  P.push(part(extrude(poly([[0.9, 1.14], [0.3, 1.57], [-1.9, 1.63], [-2.1, 1.55], [-2.17, 1.16]]), 1.7), GLASS));
  P.push(part(new THREE.BoxGeometry(0.11, 0.44, 1.72), PAINT, T(-0.42, 1.36, 0)), part(new THREE.BoxGeometry(0.2, 0.42, 1.72), PAINT, T(-1.5, 1.37, 0)));
  P.push(slopeGlass([0.98, 1.12], [0.3, 1.6], 0.76));
  P.push(slopeGlass([-2.22, 1.15], [-2.12, 1.6], 0.68, GLASS, false));
  for (const z of [-0.7, 0.7]) P.push(part(new THREE.BoxGeometry(2.3, 0.052, 0.052), TRIM, T(-0.8, 1.73, z)));   // roof rails
  P.push(part(new THREE.BoxGeometry(4.5, 0.18, 1.87), TRIM, T(0, 0.52, 0)));                       // lower cladding
  P.push(part(new THREE.BoxGeometry(0.17, 0.2, 1.74), TRIM, T(2.3, 0.52, 0)), part(new THREE.BoxGeometry(0.18, 0.22, 1.76), TRIM, T(-2.29, 0.55, 0)));
  P.push(faceX(2.37, 0.6, 0.78, -0.48, 0.48, PANEL, 1), faceX(-2.326, 0.7, 0.82, -0.27, 0.27, PANEL, -1));
  for (const z of [-1, 1]) P.push(part(new THREE.BoxGeometry(0.22, 0.14, 0.13), PAINT, T(0.9, 1.2, z)));
  pairX(2.352, 0.82, 0.93, 0.48, 0.84, HEAD, 1, P);
  pairX(-2.322, 0.94, 1.08, 0.48, 0.88, TAIL, -1, P);
  P.push(faceX(-2.322, 0.99, 1.03, -0.48, 0.48, TAIL, -1));
  sideWrap(-2.28, -2.04, 0.96, 1.08, 0.932, TAIL, P);
  wheels([[-1.4, -0.8], [-1.4, 0.8], [1.42, -0.8], [1.42, 0.8]], 0.37, 0.265, P);
  return { geo: mergeGeometries(P), length: 4.65, width: 1.84, head: [[2.36, 0.87, -0.68], [2.36, 0.87, 0.68]], tail: [[-2.33, 1, -0.7], [-2.33, 1, 0.7]],
    haz: [], beacon: null, arrow: [] };
}

const BOX = [0.8, 0.81, 0.82], DOOR = [0.68, 0.69, 0.7], BAND = [0.62, 0.104, 0.07];
/** Rigid box lorry (traffic): 8.6 m x 2.5 m x 3.55 m, cab forward, a three-axle chassis and a rear marking band. */
export function lorry() {
  const P = [];
  P.push(part(new THREE.BoxGeometry(8.2, 0.28, 1.2), TRIM, T(0, 0.72, 0)));                        // chassis
  P.push(part(extrude(poly([[2.6, 0.85], [4.3, 0.85], [4.32, 1.6], [4.2, 2.7], [4, 2.95], [2.6, 2.95]]), 2.4, 0.04), PAINT));   // cab
  P.push(slopeGlass([4.29, 1.72], [4.18, 2.64], 1.04));
  P.push(part(extrude(poly([[4.16, 1.75], [4.06, 2.6], [3.3, 2.6], [3.3, 1.75]]), 2.44), GLASS));
  P.push(part(new THREE.BoxGeometry(0.2, 0.35, 2.36), TRIM, T(4.28, 0.75, 0)));
  P.push(faceX(4.33, 0.98, 1.45, -0.8, 0.8, PANEL, 1));
  for (const z of [-1.28, 1.28]) P.push(part(new THREE.BoxGeometry(0.12, 0.34, 0.08), TRIM, T(3.9, 2.2, z)));   // mirrors
  // the box body (its own light finish), rear doors, marking band, seam; side and rear underrun guards
  P.push(part(new THREE.BoxGeometry(6.75, 2.55, 2.5), BOX, T(-0.925, 2.275, 0)));
  P.push(faceX(-4.302, 1.05, 3.52, -1.2, 1.2, DOOR, -1));
  P.push(faceX(-4.306, 1.05, 1.22, -1.2, 1.2, BAND, -1));
  P.push(faceX(-4.31, 1.22, 3.52, -0.02, 0.02, TRIM, -1));
  for (const z of [-1.2, 1.2]) P.push(part(new THREE.BoxGeometry(4.6, 0.24, 0.06), TRIM, T(-0.6, 0.82, z)));
  P.push(part(new THREE.BoxGeometry(0.12, 0.12, 2.2), TRIM, T(-4.22, 0.52, 0)));
  pairX(4.335, 1, 1.18, 0.6, 1, HEAD, 1, P);
  pairX(-4.312, 1.32, 1.5, 0.82, 1.14, TAIL, -1, P);
  wheels([[3.22, -1], [3.22, 1], [-1.9, -1], [-1.9, 1], [-3.22, -1], [-3.22, 1]], 0.48, 0.32, P);
  return { geo: mergeGeometries(P), length: 8.6, width: 2.5, head: [[4.34, 1.08, -0.82], [4.34, 1.08, 0.82]], tail: [[-4.33, 1.41, -0.98], [-4.33, 1.41, 0.98]],
    haz: [], beacon: null, arrow: [] };
}

/** Response unit: a generic high-roof van, 4.9 m x 1.86 m x 1.95 m (no operator livery). */
export function van() {
  const P = [];
  const b = new THREE.Shape(); b.moveTo(-2.45, 0.32); arches(b, 0.32, [-1.55, 1.55], 0.41);
  b.lineTo(2.35, 0.32); b.quadraticCurveTo(2.5, 0.34, 2.5, 0.62); b.lineTo(2.42, 0.86); b.quadraticCurveTo(2.35, 0.98, 2.05, 1.02);
  b.lineTo(1.62, 1.08); b.lineTo(0.98, 1.86); b.quadraticCurveTo(0.85, 1.95, 0.6, 1.95); b.lineTo(-2.38, 1.95); b.quadraticCurveTo(-2.47, 1.94, -2.47, 1.8);
  b.lineTo(-2.47, 0.6); b.quadraticCurveTo(-2.48, 0.33, -2.45, 0.32);
  P.push(part(extrude(b, 1.86, 0.04), PAINT));
  P.push(slopeGlass([1.6, 1.11], [1, 1.83], 0.82));
  P.push(part(extrude(poly([[1.52, 1.17], [0.98, 1.8], [0.24, 1.8], [0.24, 1.17]]), 1.9), GLASS));
  P.push(part(extrude(poly([[0.06, 1.2], [0.06, 1.78], [-2.24, 1.78], [-2.24, 1.2]]), 1.9), GLASS));
  P.push(faceX(-2.49, 1.22, 1.78, -0.7, 0.7, GLASS, -1));
  P.push(part(new THREE.BoxGeometry(4.5, 0.13, 1.9), [0.16, 0.2, 0.28], T(-0.052, 0.8, 0)));       // side band (generic, unbranded)
  P.push(part(new THREE.BoxGeometry(0.16, 0.18, 1.8), TRIM, T(2.46, 0.42, 0)), part(new THREE.BoxGeometry(0.16, 0.18, 1.8), TRIM, T(-2.46, 0.42, 0)));
  P.push(faceX(2.51, 0.5, 0.64, -0.45, 0.45, PANEL, 1));
  for (const z of [-1, 1]) P.push(part(new THREE.BoxGeometry(0.16, 0.22, 0.12), TRIM, T(1.5, 1.3, z)));
  pairX(2.49, 0.7, 0.82, 0.5, 0.84, HEAD, 1, P);
  pairX(-2.49, 0.6, 1.12, 0.74, 0.9, TAIL, -1, P);
  P.push(part(new THREE.BoxGeometry(0.3, 0.08, 1.3), TRIM, T(-0.2, 1.99, 0)));                   // light-bar base
  wheels([[-1.55, -0.8], [-1.55, 0.8], [1.55, -0.8], [1.55, 0.8]], 0.35, 0.265, P);
  return { geo: mergeGeometries(P), length: 4.9, head: [[2.5, 0.79, -0.68], [2.5, 0.79, 0.68]], tail: [[-2.5, 0.86, -0.82], [-2.5, 0.86, 0.82]],
    haz: [[2.45, 0.92, -0.9], [2.45, 0.92, 0.9], [-2.49, 1.2, -0.82], [-2.49, 1.2, 0.82]], beacon: [-0.2, 2.1], arrow: [] };
}

/** Maintenance crew: a generic light truck, cab forward, flat deck and a rear arrow board (merge away from the rail). */
export function truck() {
  const P = [];
  P.push(part(new THREE.BoxGeometry(5, 0.24, 1.1), TRIM, T(-0.052, 0.62, 0)));                  // chassis
  const cab = poly([[0.9, 0.62], [2.5, 0.62], [2.56, 1.16], [2.38, 1.26], [2.2, 2.08], [2.02, 2.2], [0.95, 2.2], [0.9, 2.12]]);
  P.push(part(extrude(cab, 1.96, 0.04), PAINT));
  P.push(slopeGlass([2.37, 1.3], [2.2, 2.04], 0.86));
  P.push(part(extrude(poly([[2.26, 1.36], [2.12, 1.98], [1.42, 1.98], [1.42, 1.36]]), 2.0), GLASS));
  P.push(part(new THREE.BoxGeometry(0.18, 0.2, 1.9), TRIM, T(2.54, 0.6, 0)));
  for (const z of [-1.08, 1.08]) P.push(part(new THREE.BoxGeometry(0.14, 0.265, 0.104), TRIM, T(2.1, 1.6, z)));
  // deck, low side rails and tailgate (paint), the arrow board on its frame
  P.push(part(new THREE.BoxGeometry(3.52, 0.12, 2.0), PAINT, T(-0.86, 0.95, 0)));
  for (const z of [-0.97, 0.97]) P.push(part(new THREE.BoxGeometry(3.52, 0.32, 0.06), PAINT, T(-0.86, 1.17, z)));
  P.push(part(new THREE.BoxGeometry(0.06, 0.32, 2.0), PAINT, T(-2.6, 1.17, 0)));
  for (const z of [-0.6, 0.6]) P.push(part(new THREE.BoxGeometry(0.08, 1.4, 0.08), TRIM, T(-2.2, 1.7, z)));
  P.push(part(new THREE.BoxGeometry(0.08, 0.95, 1.6), PANEL, T(-2.26, 2.1, 0)));
  pairX(2.57, 0.8, 0.95, 0.5, 0.9, HEAD, 1, P);
  pairX(-2.64, 0.85, 1, 0.7, 0.98, TAIL, -1, P);
  wheels([[1.75, -0.86], [1.75, 0.86], [-1.5, -0.86], [-1.5, 0.86]], 0.38, 0.3, P);
  // arrow lamps on the board's rear face (local -z is the driver's left: traffic moves away from the rail)
  const arrow = [[-0.62, 2.1], [-0.38, 2.3], [-0.38, 1.9], [-0.14, 2.1], [0.104, 2.1], [0.34, 2.1], [0.58, 2.1]].map(([z, y]) => [-2.31, y, z]);
  return { geo: mergeGeometries(P), length: 5.3, head: [[2.58, 0.88, -0.7], [2.58, 0.88, 0.7]], tail: [[-2.66, 0.93, -0.84], [-2.66, 0.93, 0.84]],
    haz: [[2.56, 1.05, -0.95], [2.56, 1.05, 0.95], [-2.64, 1.08, -0.95], [-2.64, 1.08, 0.95]], beacon: [1.5, 2.32], arrow };
}
