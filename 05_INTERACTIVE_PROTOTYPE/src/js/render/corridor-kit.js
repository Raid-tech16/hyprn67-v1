// Procedural highway corridor kit (M5 CP2, decision D5). Reusable by the TMC view and, later, by M7.
//
// A pure scene builder: no DOM, no controls, no clock and no TMC knowledge. Callers pass plain descriptions
// (node slots, gateway, cameras) and drive it with explicit values (simulation time, generic node looks), so
// the same kit can serve the TMC now and M7's camera arrangements later. Nothing here animates by itself.
//
// Evidence (shown next to every view that uses the kit):
//   - Corridor layout, lane widths, post and lamp spacing, vehicles, cones and heights are ILLUSTRATIVE.
//   - Node spacing is COMPRESSED for legibility (one schematic slot = SLOT_M metres); not a surveyed route.
//   - The W-beam cross-section follows the registry's schematic profile (assumption A-08: 312 mm tall, 83 mm wave
//     depth, valley flat, crest flats); it is not an AASHTO M180 drawing.
//   - The product is mounted as SRC-03 describes: enclosure in the central valley, rear face on the valley face,
//     front face towards traffic. Mounting height of the rail is illustrative.
//   - Distant nodes are markers, not the product. The approved product geometry appears only through the frozen
//     model at true scale (close-up), placed with productTransform().
//   - Traffic is a deterministic loop of a function of the time passed in. It is not a traffic model and does
//     not react to warnings (no warning-effectiveness claim).

import * as THREE from "three";

export const CORRIDOR_NOTE = "Illustrative 3D corridor: compressed node spacing, illustrative road layout and traffic. " +
  "Not to scale and not a real route, except the product model in close-up (frozen model, true scale) and the W-beam " +
  "profile (registry schematic, 312 mm tall, 83 mm wave).";

const SLOT_M = 14;                 // compressed spacing per schematic slot (illustrative)
const MARGIN_M = 132;              // road beyond the first and last node
const LANE_W = 3.6;                // illustrative lane width
const LANES = 3;
const MEDIAN_W = 3.3;
const RAIL_Y = 0.6;                // illustrative height of the W-beam centre line above the road
const POST_STEP = 4;               // illustrative post spacing
const LAMP_STEP = 40;
const mm = (v) => v / 1000;

// W-beam schematic profile (registry A-08): [height from the rail centre line, depth towards traffic], millimetres.
// 312 mm tall, 83 mm wave depth, valley flat about the centre, 20 mm crest flats, edges returning to the back plane.
const WBEAM = [[-156, 6], [-117, 83], [-97, 83], [-57, 0], [57, 0], [97, 83], [117, 83], [156, 6]];

/** Deterministic pseudo-random sequence (mulberry32); the same seed always gives the same corridor. */
function seeded(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Soft round sprite for LED and lamp halos (procedural, no image file). */
function haloTexture() {
  const c = document.createElement("canvas"); c.width = c.height = 64;
  const g = c.getContext("2d"), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.25, "rgba(255,255,255,0.55)"); r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * Build the corridor.
 * nodes: [{ id, pos }] (pos = schematic slot); gateway: { pos }; cameras: [{ id, pos, covers: [nodeId] }];
 * direction: +1 when traffic in the near carriageway runs towards higher slots (shown left to right); laneOffsetM: guardrail to lane-1
 * line (from the engineering adapter, approved Lab geometry).
 */
export function createCorridorKit({ nodes, gateway, cameras, direction = 1, laneOffsetM, seed = 67 }) {
  const n = nodes.length;
  // Handedness. The frozen model's LED optics emit along its +X axis. Mounted upright with its front (+Z) towards the
  // road, they face approaching traffic (as the engine's sightline model assumes) only if the rail is on the driver's
  // right: slots run along +x with near-side traffic, and the rail is at z = 0 with the road on -z. The corridor is
  // therefore laid out for left-hand traffic (Malaysia) with the nodes on the MEDIAN barrier: an illustrative
  // installation assumption (Director, CP2 closeout), consistent with the frozen model's optical direction. It is not
  // a verified mounting side, and compatibility with verge installations is not claimed (Pending engineering
  // validation). The overview looks from behind the median rail, so N-001 appears on the left as in the schematic.
  const ax = direction;
  const slotX = (pos) => (pos - (n - 1) / 2) * SLOT_M * ax;
  const halfL = ((n - 1) / 2) * SLOT_M + MARGIN_M;
  const lane1 = -(laneOffsetM ?? LANE_W);                     // lane-1 centre line (z), near carriageway
  const laneZ = (i, far = false) => {
    if (!far) return lane1 - i * LANE_W;
    return MEDIAN_W - lane1 + i * LANE_W;                       // opposite carriageway beyond the median (+z)
  };
  const shoulder = -lane1 - LANE_W / 2;                         // rail to the lane-1 edge, mirrored at every rail
  const nearEdge = lane1 - (LANES - 0.5) * LANE_W;             // verge-side edge of the near carriageway
  const vergeZ = nearEdge - shoulder;                           // near verge rail
  const medianZ = MEDIAN_W / 2;                                 // median between the node rail (z = 0) and z = MEDIAN_W
  const farVergeZ = laneZ(LANES - 1, true) + LANE_W / 2 + shoulder;
  const roadMid = (vergeZ + farVergeZ) / 2;
  const nodeById = new Map(nodes.map((d, i) => [d.id, { ...d, i, x: slotX(d.pos) }]));

  const group = new THREE.Group(); group.name = "corridor";
  const owned = [];                                            // geometries, materials, textures to dispose
  const keep = (o) => { owned.push(o); return o; };
  const std = (color, extra = {}) => keep(new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0.04, ...extra }));
  const add = (o) => { group.add(o); return o; };

  // ---------------------------------------------------------------- ground and road
  const ground = add(new THREE.Mesh(keep(new THREE.PlaneGeometry(halfL * 2 + 400, 360)), std(0x2b3326)));
  ground.rotation.x = -Math.PI / 2; ground.position.set(0, -0.02, roadMid);
  const asphalt = std(0x34373c);
  const roadW = farVergeZ - vergeZ + 1.2;
  const road = add(new THREE.Mesh(keep(new THREE.PlaneGeometry(halfL * 2, roadW)), asphalt));
  road.rotation.x = -Math.PI / 2; road.position.set(0, 0, roadMid);
  const median = add(new THREE.Mesh(keep(new THREE.PlaneGeometry(halfL * 2, MEDIAN_W - 0.6)), std(0x3d4436)));
  median.rotation.x = -Math.PI / 2; median.position.set(0, 0.01, medianZ);

  // lane markings: dashes between lanes, continuous edge lines (instanced boxes)
  const markGeo = keep(new THREE.BoxGeometry(1, 0.02, 0.15));
  const marks = [];
  for (const far of [false, true]) {
    for (let i = 0; i < LANES - 1; i++) for (let x = -halfL; x < halfL; x += 12) marks.push([x + 3, (laneZ(i, far) + laneZ(i + 1, far)) / 2, 6]);
    const outer = far ? laneZ(LANES - 1, true) + LANE_W / 2 : nearEdge;
    const inner = far ? laneZ(0, true) - LANE_W / 2 : lane1 + LANE_W / 2;
    for (const z of [outer, inner]) marks.push([0, z, halfL * 2]);
  }
  const markMesh = add(new THREE.InstancedMesh(markGeo, std(0xd9d6cc, { roughness: 0.6 }), marks.length));
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v3 = new THREE.Vector3(), s3 = new THREE.Vector3();
  marks.forEach(([x, z, len], i) => { m4.compose(v3.set(x, 0.01, z), q.identity(), s3.set(len, 1, 1)); markMesh.setMatrixAt(i, m4); });

  // ---------------------------------------------------------------- W-beam guardrails (one geometry, four runs)
  // Each run: [z of the valley face, side (+1: crests towards -z, i.e. towards a carriageway on -z)].
  // Median: the node rail (z = 0, facing the near carriageway) and its counterpart facing the opposite one.
  const runs = [[0, 1], [MEDIAN_W, -1], [vergeZ, -1], [farVergeZ, 1]];
  const pos = [], idx = [];
  for (const [z0, side] of runs) {
    const base = pos.length / 3;
    for (const [h, d] of WBEAM) for (const x of [-halfL, halfL]) pos.push(x, RAIL_Y + mm(h), z0 - side * mm(d));
    for (let k = 0; k < WBEAM.length - 1; k++) { const a = base + k * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const railGeo = keep(new THREE.BufferGeometry());
  railGeo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); railGeo.setIndex(idx); railGeo.computeVertexNormals();
  add(new THREE.Mesh(railGeo, std(0xa9b0b6, { metalness: 0.55, roughness: 0.45, side: THREE.DoubleSide })));
  // posts behind each run (instanced)
  const posts = [];
  for (const [z0, side] of runs) for (let x = -halfL + 2; x < halfL; x += POST_STEP) posts.push([x, z0 + side * 0.17]);
  const postMesh = add(new THREE.InstancedMesh(keep(new THREE.BoxGeometry(0.15, RAIL_Y + 0.2, 0.11)), std(0x8d949a, { metalness: 0.4 }), posts.length));
  posts.forEach(([x, z], i) => { m4.makeTranslation(x, (RAIL_Y + 0.2) / 2, z); postMesh.setMatrixAt(i, m4); });

  // ---------------------------------------------------------------- road lighting (median, double arm)
  const lamps = [];
  for (let x = -halfL + 20; x < halfL; x += LAMP_STEP) lamps.push(x);
  const poleMesh = add(new THREE.InstancedMesh(keep(new THREE.CylinderGeometry(0.09, 0.14, 10, 6)), std(0x6f767c, { metalness: 0.4 }), lamps.length));
  const armMesh = add(new THREE.InstancedMesh(keep(new THREE.BoxGeometry(0.08, 0.08, 4.4)), std(0x6f767c, { metalness: 0.4 }), lamps.length));
  const lampMat = std(0x1b1d20, { emissive: new THREE.Color(0xffd7a0), emissiveIntensity: 0 });
  const headMesh = add(new THREE.InstancedMesh(keep(new THREE.BoxGeometry(0.7, 0.12, 0.3)), lampMat, lamps.length * 2));
  lamps.forEach((x, i) => {
    m4.makeTranslation(x, 5, medianZ); poleMesh.setMatrixAt(i, m4);
    m4.makeTranslation(x, 9.9, medianZ); armMesh.setMatrixAt(i, m4);
    m4.makeTranslation(x, 9.8, medianZ + 2.1); headMesh.setMatrixAt(i * 2, m4);
    m4.makeTranslation(x, 9.8, medianZ - 2.1); headMesh.setMatrixAt(i * 2 + 1, m4);
  });

  // ---------------------------------------------------------------- gateway and CCTV masts
  const gx = slotX(gateway.pos);
  const gw = add(new THREE.Group()); gw.name = "gateway";
  gw.add(new THREE.Mesh(keep(new THREE.BoxGeometry(0.9, 1.4, 0.6)), std(0xc9ccd0)));
  gw.children[0].position.set(gx, 0.7, 2.4);
  const gwMast = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.06, 0.08, 6, 6)), std(0x8d949a)); gwMast.position.set(gx + 0.6, 3, 2.4); gw.add(gwMast);
  const gwAnt = new THREE.Mesh(keep(new THREE.BoxGeometry(0.12, 0.7, 0.12)), std(0xe9ebee)); gwAnt.position.set(gx + 0.6, 6.3, 2.4); gw.add(gwAnt);
  const camRecs = cameras.map((c) => {
    const x = slotX(c.pos), z = vergeZ - 15.2, h = 8;   // set back from the near verge (illustrative)
    const xs = c.covers.map((id) => nodeById.get(id)?.x).filter((v) => v != null);
    const tx = xs.length ? (Math.min(...xs) + Math.max(...xs)) / 2 : x;
    return { id: c.id, covers: c.covers, mast: new THREE.Vector3(x, 0, z), eye: new THREE.Vector3(x, h, z + 0.4), target: new THREE.Vector3(tx, RAIL_Y, lane1 / 2) };
  });
  const mastMesh = add(new THREE.InstancedMesh(keep(new THREE.CylinderGeometry(0.08, 0.11, 8, 6)), std(0x6f767c), camRecs.length));
  const camHead = add(new THREE.InstancedMesh(keep(new THREE.BoxGeometry(0.5, 0.25, 0.25)), std(0xd9dcdf), camRecs.length));
  camRecs.forEach((c, i) => {
    m4.makeTranslation(c.mast.x, 4, c.mast.z); mastMesh.setMatrixAt(i, m4);
    const look = new THREE.Matrix4().lookAt(c.eye, c.target, new THREE.Vector3(0, 1, 0));
    m4.compose(c.eye, q.setFromRotationMatrix(look), s3.set(1, 1, 1)); camHead.setMatrixAt(i, m4);
  });

  // ---------------------------------------------------------------- nodes: markers on the near rail
  // Markers are deliberately larger than the product so they read at corridor distance (not to scale).
  const nodeList = [...nodeById.values()];
  const anchor = (rec) => new THREE.Vector3(rec.x, RAIL_Y, 0);
  const bodyMesh = add(new THREE.InstancedMesh(keep(new THREE.BoxGeometry(0.5, 0.36, 0.16)), std(0x2a2d31, { metalness: 0.5, roughness: 0.5 }), n));
  const ledMat = keep(new THREE.MeshBasicMaterial({ color: 0xffffff }));
  const ledMesh = add(new THREE.InstancedMesh(keep(new THREE.BoxGeometry(0.34, 0.11, 0.03)), ledMat, n));
  nodeList.forEach((r) => {
    m4.makeTranslation(r.x, RAIL_Y, -0.08); bodyMesh.setMatrixAt(r.i, m4);
    m4.makeTranslation(r.x, RAIL_Y + 0.06, -0.17); ledMesh.setMatrixAt(r.i, m4);
    ledMesh.setColorAt(r.i, new THREE.Color(0x202326));
  });
  // status pins: enlarged TMC annotations above each node (not part of the product), coloured like its LED state
  const PIN_Y = 3.6;
  // Constant screen size (sizeAttenuation off) so they stay legible from the overview; drawn on top of the scene.
  const spriteTex = (ring) => {
    const cv = document.createElement("canvas"); cv.width = cv.height = 64;
    const g = cv.getContext("2d"); g.beginPath(); g.arc(32, 32, ring ? 26 : 22, 0, Math.PI * 2);
    if (ring) { g.lineWidth = 7; g.strokeStyle = "#fff"; g.stroke(); }
    else { g.fillStyle = "#fff"; g.fill(); g.lineWidth = 5; g.strokeStyle = "rgba(10,12,16,0.9)"; g.stroke(); }
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return keep(t);
  };
  const spritePoints = (size, ring) => {
    const geo = keep(new THREE.BufferGeometry());
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    const p = add(new THREE.Points(geo, keep(new THREE.PointsMaterial({ size, sizeAttenuation: false, map: spriteTex(ring), vertexColors: true,
      transparent: true, alphaTest: 0.06, depthTest: false, depthWrite: false }))));
    p.frustumCulled = false; p.renderOrder = ring ? 21 : 20;
    return { geo, pos: geo.attributes.position, col: geo.attributes.color };
  };
  const pins = spritePoints(13, false), rings = spritePoints(27, true);
  const stemMesh = add(new THREE.InstancedMesh(keep(new THREE.BoxGeometry(0.04, PIN_Y - RAIL_Y - 0.6, 0.04)), std(0x6f767c), n));
  nodeList.forEach((r) => {
    pins.pos.setXYZ(r.i, r.x, PIN_Y, -0.3); rings.pos.setXYZ(r.i, r.x, -1000, 0);
    m4.makeTranslation(r.x, (PIN_Y + RAIL_Y + 0.2) / 2, -0.3); stemMesh.setMatrixAt(r.i, m4);
  });
  // halos (LEDs and street lamps), one Points object
  const haloTex = keep(haloTexture());
  const haloN = n + lamps.length * 2;
  const haloPos = new Float32Array(haloN * 3), haloCol = new Float32Array(haloN * 3);
  nodeList.forEach((r) => haloPos.set([r.x, RAIL_Y + 0.06, -0.3], r.i * 3));
  lamps.forEach((x, i) => { haloPos.set([x, 9.65, medianZ + 2.1], (n + i * 2) * 3); haloPos.set([x, 9.65, medianZ - 2.1], (n + i * 2 + 1) * 3); });
  const haloGeo = keep(new THREE.BufferGeometry());
  haloGeo.setAttribute("position", new THREE.BufferAttribute(haloPos, 3)); haloGeo.setAttribute("color", new THREE.BufferAttribute(haloCol, 3));
  const halos = add(new THREE.Points(haloGeo, keep(new THREE.PointsMaterial({ size: 3.3, map: haloTex, vertexColors: true, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true }))));
  halos.frustumCulled = false;
  // status rings above nodes (corridor warning on a maintenance node, pending verification, offline) and selection disc
  const selMesh = add(new THREE.Mesh(keep(new THREE.RingGeometry(1.1, 1.35, 32)), keep(new THREE.MeshBasicMaterial({ color: 0xcd8a50, side: THREE.DoubleSide }))));
  selMesh.rotation.x = -Math.PI / 2; selMesh.visible = false;

  // ---------------------------------------------------------------- maintenance cones and work-zone boards
  const CONES_PER = 7;
  const coneMesh = add(new THREE.InstancedMesh(keep(new THREE.ConeGeometry(0.18, 0.7, 8)), std(0xf26a1b, { emissive: new THREE.Color(0x3a1200) }), n * CONES_PER));
  const boardMesh = add(new THREE.InstancedMesh(keep(new THREE.BoxGeometry(1.4, 1, 0.06)), std(0xe0a020, { emissive: new THREE.Color(0x3a2600) }), n));
  const hide = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < n * CONES_PER; i++) coneMesh.setMatrixAt(i, hide);
  for (let i = 0; i < n; i++) boardMesh.setMatrixAt(i, hide);

  // ---------------------------------------------------------------- traffic (deterministic loop)
  const rnd = seeded(seed);
  const cars = [];
  const PER_LANE = 7;
  for (const far of [false, true]) for (let l = 0; l < LANES; l++) for (let c = 0; c < PER_LANE; c++) {
    cars.push({ far, lane: l, x0: -halfL + (c + rnd() * 0.6) * (2 * halfL / PER_LANE), v: 21 + l * 3 + rnd() * 3, hue: rnd() });
  }
  const carBody = add(new THREE.InstancedMesh(keep(new THREE.BoxGeometry(4.3, 1, 1.8)), std(0xffffff, { roughness: 0.4, metalness: 0.3 }), cars.length + 2));
  const carCab = add(new THREE.InstancedMesh(keep(new THREE.BoxGeometry(2.2, 0.7, 1.6)), std(0x1d2a33, { roughness: 0.2, metalness: 0.6 }), cars.length + 2));
  const PALETTE = [0xd8d9db, 0x2f3338, 0x9a1f1f, 0x23415f, 0x6b6f74, 0xc7c2b6];
  cars.forEach((c, i) => carBody.setColorAt(i, new THREE.Color(PALETTE[Math.floor(c.hue * PALETTE.length)])));
  carBody.setColorAt(cars.length, new THREE.Color(0xb9bcc0));          // stopped vehicle (scenario event)
  carBody.setColorAt(cars.length + 1, new THREE.Color(0xf2f2ee));      // response unit
  const lightsPos = new Float32Array((cars.length + 2) * 2 * 3), lightsCol = new Float32Array((cars.length + 2) * 2 * 3);
  const lightsGeo = keep(new THREE.BufferGeometry());
  lightsGeo.setAttribute("position", new THREE.BufferAttribute(lightsPos, 3)); lightsGeo.setAttribute("color", new THREE.BufferAttribute(lightsCol, 3));
  const carLights = add(new THREE.Points(lightsGeo, keep(new THREE.PointsMaterial({ size: 1.6, map: haloTex, vertexColors: true, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false }))));
  carLights.frustumCulled = false;
  for (const m of [carBody, carCab]) m.frustumCulled = false;          // instances move every frame
  const beacon = add(new THREE.Mesh(keep(new THREE.BoxGeometry(0.5, 0.18, 0.3)), keep(new THREE.MeshBasicMaterial({ color: 0xffa31a }))));
  beacon.visible = false;

  // ---------------------------------------------------------------- lighting
  const hemi = add(new THREE.HemisphereLight(0xdfe8f2, 0x2a2f26, 1));
  const sun = add(new THREE.DirectionalLight(0xffffff, 1)); sun.position.set(-80, 120, 60);

  // ---------------------------------------------------------------- state setters
  const LED = { white: 0xf4f1e6, amber: 0xffa418, red: 0xff2a1c, off: 0x202326, unknown: 0x5b6066 };
  const PIN = { ...LED, off: 0x4a4f55 };                       // a dark pin stays visible against the night sky
  const RING = { corridor: 0xff2a1c, pending: 0xffa418, offline: 0x8a9096, impact: 0xffffff };
  let dark = true, lastLooks = null;
  const hiddenMarkers = new Set();

  function setDaylight(isDark, scene) {
    dark = isDark;
    hemi.intensity = isDark ? 0.95 : 1.15; hemi.color.set(isDark ? 0x7d90b4 : 0xdfe8f2);
    sun.intensity = isDark ? 0.18 : 1.9; sun.color.set(isDark ? 0x9fb3d6 : 0xfff6e8);
    lampMat.emissiveIntensity = isDark ? 2.2 : 0;
    for (let i = 0; i < lamps.length * 2; i++) haloCol.set(isDark ? [0.55, 0.42, 0.25] : [0, 0, 0], (n + i) * 3);
    haloGeo.attributes.color.needsUpdate = true;
    if (scene) {
      const sky = isDark ? 0x0b0f17 : 0xa9c1d8;
      scene.background = new THREE.Color(sky);
      scene.fog = new THREE.Fog(sky, isDark ? 60 : 160, isDark ? 540 : 900);
    }
    if (lastLooks) setNodeLooks(lastLooks);
  }

  /** looks: [{ id, led and pin: white|amber|red|off|unknown, ring: null|corridor|pending|offline|impact }]; selected: node id. */
  function setNodeLooks(looks, selected = null) {
    lastLooks = looks;
    const c = new THREE.Color();
    for (const L of looks) {
      const r = nodeById.get(L.id); if (!r) continue;
      ledMesh.setColorAt(r.i, c.set(LED[L.led] ?? LED.off));
      c.set(LED[L.led] ?? LED.off);
      const glow = hiddenMarkers.has(L.id) ? 0 : L.led === "red" ? 1 : L.led === "amber" ? 0.8 : L.led === "white" ? (dark ? 0.6 : 0.25) : 0;
      c.set(LED[L.led] ?? LED.off).multiplyScalar(glow);
      haloCol.set([c.r, c.g, c.b], r.i * 3);
      c.set(PIN[L.pin ?? L.led] ?? PIN.off); pins.col.setXYZ(r.i, c.r, c.g, c.b);
      if (L.ring) { c.set(RING[L.ring]); rings.col.setXYZ(r.i, c.r, c.g, c.b); rings.pos.setXYZ(r.i, r.x, PIN_Y, -0.3); }
      else rings.pos.setXYZ(r.i, r.x, -1000, 0);
    }
    ledMesh.instanceColor.needsUpdate = true; haloGeo.attributes.color.needsUpdate = true;
    pins.col.needsUpdate = true; rings.pos.needsUpdate = true; rings.col.needsUpdate = true;
    if (selected !== undefined) {
      const r = nodeById.get(selected);
      selMesh.visible = !!r; if (r) selMesh.position.set(r.x, 0.03, -1.2);
    }
  }

  /** Show cones and a work-zone board on the shoulder at each listed node (illustrative layout). */
  function setMaintenance(ids) {
    const on = new Set(ids);
    for (const r of nodeList) {
      for (let k = 0; k < CONES_PER; k++) {
        const j = r.i * CONES_PER + k;
        if (!on.has(r.id)) { coneMesh.setMatrixAt(j, hide); continue; }
        const x = r.x - ax * (11 - k * 1.6), z = lane1 + LANE_W / 2 - 0.4 - Math.max(0, 3 - k) * 0.35;
        m4.makeTranslation(x, 0.35, z); coneMesh.setMatrixAt(j, m4);
      }
      if (on.has(r.id)) { m4.makeTranslation(r.x - ax * 12.5, 1.2, lane1 + LANE_W / 2 - 0.2); boardMesh.setMatrixAt(r.i, m4); }
      else boardMesh.setMatrixAt(r.i, hide);
    }
    coneMesh.instanceMatrix.needsUpdate = true; boardMesh.instanceMatrix.needsUpdate = true;
  }

  const wrap = (x) => { const L = halfL * 2; return ((((x + halfL) % L) + L) % L) - halfL; };
  /**
   * Traffic at time tMs (deterministic). events: { stopped: nodeId|null (scenario vehicle at the rail),
   * clearLane1: x|null (no moving car in lane 1 within 10 m, so nothing passes through the stopped vehicle) or a range
   * { from, to } (no moving car in lane 1 within it),
   * responder: { node, k } | null (response unit approaching on the shoulder, k 0..1) }.
   */
  function setTraffic(tMs, events = {}) {
    const t = tMs / 1000;
    const col = new THREE.Color();
    cars.forEach((c, i) => {
      const dir = (c.far ? -1 : 1) * ax;
      const x = wrap(c.x0 + dir * c.v * t), z = laneZ(c.lane, c.far);
      const cl = events.clearLane1;                                       // a position (within 10 m) or, M7 CP4, a range { from, to }
      const blocked = !c.far && c.lane === 0 && cl != null && (typeof cl === "number" ? Math.abs(x - cl) < 10 : x >= cl.from && x <= cl.to);
      const yaw = dir > 0 ? 0 : Math.PI;
      if (blocked) { carBody.setMatrixAt(i, hide); carCab.setMatrixAt(i, hide); }
      else {
        m4.compose(v3.set(x, 0.66, z), q.setFromAxisAngle(s3.set(0, 1, 0), yaw), s3.set(1, 1, 1).set(1, 1, 1)); carBody.setMatrixAt(i, m4);
        m4.compose(v3.set(x - dir * 0.3, 1.45, z), q, s3.set(1, 1, 1)); carCab.setMatrixAt(i, m4);
      }
      // headlights (front, warm white) and tail lights (rear, red), visible at night only
      const on = dark && !blocked ? 1 : 0;
      lightsPos.set([x + dir * 2.2, 0.7, z], i * 6); lightsPos.set([x - dir * 2.2, 0.75, z], i * 6 + 3);
      col.set(0xfff1d6).multiplyScalar(0.7 * on); lightsCol.set([col.r, col.g, col.b], i * 6);
      col.set(0xff2a1c).multiplyScalar(0.55 * on); lightsCol.set([col.r, col.g, col.b], i * 6 + 3);
    });
    // scenario vehicle stopped against the rail (illustrative; not a crash simulation)
    const s = cars.length;
    const stopped = events.stopped ? nodeById.get(events.stopped) : null;
    if (stopped) {
      m4.compose(v3.set(stopped.x - ax * 3, 0.66, -1.6), q.setFromAxisAngle(s3.set(0, 1, 0), -ax * 0.35), s3.set(1, 1, 1)); carBody.setMatrixAt(s, m4);
      m4.compose(v3.set(stopped.x - ax * 3.3, 1.45, -1.6), q, s3.set(1, 1, 1)); carCab.setMatrixAt(s, m4);
    } else { carBody.setMatrixAt(s, hide); carCab.setMatrixAt(s, hide); }
    for (let k = 0; k < 6; k++) lightsCol[(s * 2) * 3 + k] = 0;
    // response unit on the shoulder, approaching from upstream
    const R = events.responder ? nodeById.get(events.responder.node) : null;
    if (R) {
      const k = Math.min(1, Math.max(0, events.responder.k));
      const x = R.x - ax * (12 + (1 - k) * 220), z = lane1 + LANE_W / 2 - 1.2;
      m4.compose(v3.set(x, 0.66, z), q.setFromAxisAngle(s3.set(0, 1, 0), ax > 0 ? 0 : Math.PI), s3.set(1, 1, 1)); carBody.setMatrixAt(s + 1, m4);
      m4.compose(v3.set(x - ax * 0.3, 1.45, z), q, s3.set(1, 1, 1)); carCab.setMatrixAt(s + 1, m4);
      beacon.visible = true; beacon.position.set(x, 1.9, z);
    } else { carBody.setMatrixAt(s + 1, hide); carCab.setMatrixAt(s + 1, hide); beacon.visible = false; }
    for (let k = 0; k < 6; k++) lightsCol[((s + 1) * 2) * 3 + k] = 0;
    carBody.instanceMatrix.needsUpdate = true; carCab.instanceMatrix.needsUpdate = true;
    lightsGeo.attributes.position.needsUpdate = true; lightsGeo.attributes.color.needsUpdate = true;
  }

  /** Hide or show a node's marker (the close-up shows the real product model there instead). */
  function setMarkerVisible(id, on) {
    const r = nodeById.get(id); if (!r) return;
    if (on) { m4.makeTranslation(r.x, RAIL_Y, -0.08); bodyMesh.setMatrixAt(r.i, m4); m4.makeTranslation(r.x, RAIL_Y + 0.06, -0.17); ledMesh.setMatrixAt(r.i, m4); }
    else { bodyMesh.setMatrixAt(r.i, hide); ledMesh.setMatrixAt(r.i, hide); }
    bodyMesh.instanceMatrix.needsUpdate = true; ledMesh.instanceMatrix.needsUpdate = true;
    if (on) hiddenMarkers.delete(id); else hiddenMarkers.add(id);
    if (lastLooks) setNodeLooks(lastLooks);
  }

  /**
   * World transform for the frozen product model (glTF metres, origin at the enclosure corner, front +Z, up +Y)
   * mounted at a node: rear face on the W-beam valley face, front towards traffic (SRC-03), enclosure centred
   * on the rail centre line. The model's own dimensions are never scaled.
   */
  function productTransform(id, size = new THREE.Vector3(0.12, 0.09, 0.04)) {
    const r = nodeById.get(id); if (!r) return null;
    const rot = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);   // front (+Z) -> towards traffic (-z)
    const p = new THREE.Vector3(r.x + size.x / 2, RAIL_Y - size.y / 2, 0);
    return { position: p, quaternion: rot, centre: new THREE.Vector3(r.x, RAIL_Y, -size.z / 2) };
  }

  /**
   * Camera arrangements (position, target, fov). The TMC uses overview, node, closeup and cctv; the others are
   * prepared for M7 (no choreography here): aerial, lowRoad, guardrail, driver.
   */
  function cameraPose(kind, { node = null, x = 0, camera = null } = {}) {
    const r = node ? nodeById.get(node) : null;
    const nx = r ? r.x : x, up = ax;
    const P = (p, t, fov) => ({ position: new THREE.Vector3(...p), target: new THREE.Vector3(...t), fov });
    switch (kind) {
      case "overview": return { ...P([0, 40, roadMid + 106], [0, -4, roadMid], 40), hfov: 84 };   // hfov: keep the node span in frame at any aspect
      case "node": return P([nx - 11 * up, 5.5, -1.1], [nx + 1 * up, RAIL_Y + 0.4, -1.4], 44);   // above the shoulder, upstream, facing the LEDs
      case "closeup": return P([nx - 0.27 * up, RAIL_Y + 0.07, -0.2], [nx - 0.01 * up, RAIL_Y - 0.005, -0.02], 30);   // from upstream: the LED end faces approaching traffic
      case "aerial": return P([nx, 140, lane1 * 3 + 40], [nx, 0, lane1 * 3], 40);
      case "lowRoad": return P([nx - 30 * up, 0.35, lane1], [nx + 20 * up, 0.6, lane1 * 0.6], 50);
      case "guardrail": return P([nx - 6 * up, RAIL_Y + 0.25, -0.7], [nx + 14 * up, RAIL_Y, -0.2], 45);
      case "driver": return P([nx - 40 * up, 1.2, lane1], [nx + 40 * up, 1, lane1], 55);
      case "cctv": { const c = camRecs.find((k) => k.id === camera) ?? camRecs[0]; return { position: c.eye.clone(), target: c.target.clone(), fov: 42 }; }
      default: return null;
    }
  }

  function dispose() {
    group.removeFromParent();
    for (const o of owned) o.dispose?.();
    for (const m of [markMesh, postMesh, poleMesh, armMesh, headMesh, mastMesh, camHead, bodyMesh, ledMesh, stemMesh, coneMesh, boardMesh, carBody, carCab]) m.dispose();
    owned.length = 0;
  }

  setMaintenance([]); setTraffic(0); setDaylight(true);
  ledMesh.instanceColor.needsUpdate = true;
  return {
    group, note: CORRIDOR_NOTE, axis: ax, slotMetres: SLOT_M, length: halfL * 2,
    nodeX: (id) => nodeById.get(id)?.x ?? null,
    nodeAnchor: (id) => { const r = nodeById.get(id); return r ? anchor(r) : null; },
    cameras: camRecs.map((c) => ({ id: c.id, covers: [...c.covers] })),
    setDaylight, setNodeLooks, setMaintenance, setTraffic, setMarkerVisible, productTransform, cameraPose, dispose,
    /** Instance counts (diagnostics). */
    counts: () => ({ nodes: n, cars: cars.length, lamps: lamps.length, posts: posts.length, cones: n * CONES_PER, cameras: camRecs.length })
  };
}
