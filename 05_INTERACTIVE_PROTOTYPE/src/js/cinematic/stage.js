// Story stage (M7 CP1): the night corridor, the product and the illustrative energy layers, drawn on the site's one
// shared renderer (a claim on the existing host; the live hero keeps its base claim underneath).
//
// - Corridor: the M5 corridor kit (a private instance; the shared module is unchanged). Story extensions: sky dome,
//   night fog, lamp pools, an unlit stretch (lamps removed there), hairline schematic, and the TMC-only annotations
//   (status pins, rings, stems) hidden. Node markers are hidden: the product appears only as the frozen model, at true
//   scale, mounted with kit.productTransform().
// - Product: a clone of the shared frozen glTF (geometry and materials shared, read-only); LED and optic use per-view
//   material clones. Rendered in its own pass with the hero's studio rig, the shared environment, a night key, a moving
//   rim light and a key light.
// - Handover: at u = 0 the camera, lights, environment orientation, LED and hidden mounting hardware equal the live
//   hero's final frame, and an off-axis frustum places the product exactly in the hero's rect; the 3D corridor then
//   fades in over the drawn road (a multiply pass scales the corridor's colour and alpha).
// - Energy visuals are ILLUSTRATIVE (storyboard Act II): heat (copper) on the rail face, air streaks (pale steel, the
//   cooling condition), vibration ripples (steel-cyan) along the rail, and the convergence of heat and vibration on the
//   node. Their intensity is scaled by normalised calculated values from StoryData; no field measurement is implied.
// - Narrative parameters come from timeline.at(u); ambient time only moves traffic, shimmer, streaks and ripples.
// - CP1 refinement: overlay passes (schematic, air, convergence) fade inside the occupied text rects (SAFE_MASK,
//   compose.js); subjectNdc() gives the product's projected box for camera-aware framing; per-frame work allocates
//   nothing; the rendering profile's detail factor scales only particle and streak counts.
// - CP2 (Acts I to IV). Act I: headlight pools in the unlit stretch, the rail glint, a scanning schematic. Act III: a
//   graphite studio void replaces the corridor; the product lifts off the rail; catalogue subsystems separate along the
//   registry explode vectors (the Explorer's method, on this view's own clone; distances illustrative) and ghost with
//   the Explorer's X-ray tint (material clones; shared materials are never edited); illustrative energy flows run along
//   part centres; an illustrative LED beam and radio pulse. Act IV: the same corridor re-lit by day with the scenario
//   look (overcast and rain, wet road, airflow and heat shimmer scaled by each preset's own inputs and outputs relative
//   to the four presets). Nothing here displays a figure; every effect is labelled illustrative in the story text.

// - CP3 (Acts V to VIII). Act V: the graphite ledger again for the manufacturer's view; the corridor from above for the
//   concessionaire's, its nodes installed outward from the story's node (illustrative layout) and the time-lapse of
//   the lifecycle (two days and nights; illustrative). Act VI: the corridor's TMC looks (node LEDs, status pins and
//   rings, the work-zone cones, the stopped vehicle and the response unit) mapped from the TMC simulator's own
//   snapshots of StoryData's private guided runs, through the TMC view's own pure mappings (looksFor, vehiclesFor);
//   the product's LED follows the simulated mode of its node (red, amber and white dies, as the Explorer). Act VII: the
//   DX-01 service sequence on this view's clone (access and isolate as the X-ray ghost; the replaced component moves
//   along its registry explode direction at an illustrative service amplitude; highlight clones mark the old and new
//   part and the perimeter seal); shared materials are never edited. Act VIII: blue hour and illustrative massing of
//   a developed corridor (no lit windows: nothing implies the product powers buildings or lighting).

import * as THREE from "three";
import { createCorridorKit } from "../render/corridor-kit.js";
import { acquireEnvironment } from "../render/environment.js";
import { HERO_CAM, RIG } from "../render/hero-view.js";
import { looksFor, vehiclesFor } from "../render/tmc-view.js";
import { glyphKind } from "../ui/tmc-schematic.js";
import { createPilotEnvironment } from "./environment.js";
import { sedan, van, truck, hatch, suv, lorry } from "./vehicles.js";
import { createStoryTraffic, createWorkZone, WORK } from "./traffic.js";

// Energy language (D-05, storyboard B.8): copper thermal (soft, slow, upper crest), steel-cyan kinetic (crisp,
// travelling bands, lower flank), pale silver air. Desaturated, distinct from the operational status colours.
const C_HEAT_LO = new THREE.Color(0x7a4a2a), C_HEAT_HI = new THREE.Color(0xd99461);
const C_KIN = new THREE.Color(0x72aab6), C_AIR = new THREE.Color(0xb4c2cc), C_GLINT = new THREE.Color(0xf3ead9);
const C_BACK = new THREE.Color(0x2b3846);
/** Shared GLSL: fade a fragment inside the occupied text rects (drawing-buffer px; feather; floor). */
const SAFE_MASK = `uniform vec4 mR[4]; uniform float mN, mF, mFloor;
  float safeMask(){ vec2 p = gl_FragCoord.xy; float k = 1.0;
    for (int i = 0; i < 4; i++) { if (float(i) >= mN) break; vec4 r = mR[i]; vec2 d = max(r.xy - p, p - r.zw);
      k = min(k, mix(mFloor, 1.0, smoothstep(-mF, mF, max(d.x, d.y)))); }
    return k; }`;
const SKY_TOP = new THREE.Color(0x030508), SKY_HOR = new THREE.Color(0x141c28), HAZE = new THREE.Color(0x26303c);
const LED_DIE = "H67-O-LED-03", OPTICS = ["H67-O-TIR-01", "H67-O-TIR-02", "H67-O-TIR-03"];
// CP2: daylight and overcast skies (Act IV), the studio void (Act III), the Explorer's X-ray tint, flow colours
const DAY_TOP = new THREE.Color(0x5b83ad), DAY_HOR = new THREE.Color(0xc3d1dc), WET_TOP = new THREE.Color(0x565e67), WET_HOR = new THREE.Color(0x8a939a);
const VOID_IN = new THREE.Color(0x1a1f26), VOID_OUT = new THREE.Color(0x07090c), XRAY_TINT = new THREE.Color(0x9fb4c8);
// CP3: blue hour (Act VIII), service highlights (Act VII; illustrative tints), the LED dies of the frozen model
const BLUE_TOP = new THREE.Color(0x14223f), BLUE_HOR = new THREE.Color(0x4f6587);
const HL_OLD = new THREE.Color(0xd99461), HL_NEW = new THREE.Color(0x9fd0e8), HL_SEAL = new THREE.Color(0xe8d9b0);
const LED_DIES = { r: ["H67-O-LED-01", "emergency_red", "LED_RED", "#FF2A1C"], a: ["H67-O-LED-02", "maintenance_amber", "LED_AMBER", "#FFA418"] };
const MODE_LED = { normal_night: "w", emergency: "r", propagated_warning: "r", maintenance: "a" };
const SERVICE_AMP = 2.5;                                  // VII.4 removal: x the registry explode vector (illustrative)
const C_STORE = new THREE.Color(0xd9d3c4), C_SIGNAL = new THREE.Color(0xc6d4e2), C_BEAM = new THREE.Color(0xfff4e6);
// Illustrative flow paths (component ids, in the order the energy moves) and the radio pulse origin
const PATHS = [
  ["H67-I-PAD-01", "H67-S-BASE-01", "H67-A-TIM1-01", "H67-A-TEG-01", "H67-A-TIM2-01", "H67-A-HS-01"],   // heat in, out through copper
  ["H67-A-PZANC-01", "H67-A-PZT-01", "H67-A-PZMASS-01"],                                               // vibration in the harvester
  ["H67-A-TEG-01", "H67-C-PMIC-01", "H67-C-BMS-01", "H67-B-CELL-01"]                                    // managed and stored
];
const ANTENNA = "H67-C-ANT-01";
const LIFT = new THREE.Vector3(0, 0.22, -0.4);            // off the rail toward the road (world m); presentation only

function radialTexture(stops) {
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const g = c.getContext("2d"), r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [o, a] of stops) r.addColorStop(o, `rgba(255,255,255,${a})`);
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/**
 * deps: { host, journey, acquireModel, getData, variant, corridor (kit description), laneOffset, nodeId, scales: { heat, kinetic },
 *         signal }. Resolves to the stage controller; rejects on abort or load failure (the caller keeps the 2D stage).
 */
export async function createStoryStage({ host, journey, acquireModel, getData, variant = "balanced", corridor, laneOffset, nodeId, scales, signal, detail = 1, dev = false, perf = false,
  groups = null, scenarioScales = null, ops = null, service = null, deployOrder = null, look = "cp5a" }) {
  const envOn = look !== "cp4";                            // CP5A art direction (?env=cp4: the CP4 look, for comparison)
  const [model, mats, perfMod] = await Promise.all([acquireModel(variant, { signal }), getData("visual_materials").catch(() => null),
    perf ? import("./perf.js").catch(() => null) : null]);
  if (signal?.aborted) { model.release(); throw new DOMException("Aborted", "AbortError"); }
  const renderer = host.renderer;
  const owned = [];
  const keep = (o) => { owned.push(o); return o; };
  // overlay mask uniforms (shared by reference by every masked material)
  const MU = { mR: { value: [0, 1, 2, 3].map(() => new THREE.Vector4()) }, mN: { value: 0 }, mF: { value: 14 }, mFloor: { value: 0.12 } };
  let maskRects = [], maskOrigin = { x: 0, y: 0 };

  // ================================================================ world: corridor + story extensions
  const world = new THREE.Scene();
  const kit = createCorridorKit(corridor);
  world.add(kit.group);
  kit.setDaylight(true);                                   // lights and halos only; sky and fog are the story's own
  const nx = kit.nodeX(nodeId), ax = kit.axis, railY = 0.6, halfL = kit.length / 2;
  for (const n of corridor.nodes) kit.setMarkerVisible(n.id, false);
  kit.setNodeLooks(corridor.nodes.map((n) => ({ id: n.id, led: "off", ring: null })), null);
  const dark = [Math.min(nx - 48 * ax, nx + 62 * ax), Math.max(nx - 48 * ax, nx + 62 * ax)];   // the unlit stretch
  const inDark = (x) => x > dark[0] && x < dark[1];
  const zero = new THREE.Matrix4().makeScale(0, 0, 0), m4 = new THREE.Matrix4();
  let hemi = null, moon = null, halos = null, carLights = null, lampHead = null, gatewayObj = null;
  const lampX = [], bodies = [], tmcPins = [], lampMeshes = [];
  let postMesh = null, markerBody = null, markMesh = null, carBody = null, carCab = null;
  const kitZone = [];                                      // CP5B: the kit's shoulder cones and board (the story draws its own taper)
  kit.group.traverse((o) => {
    const g = o.geometry?.parameters ?? {};
    if (o.isInstancedMesh && o.geometry.type === "BoxGeometry") {             // CP5A: the kit parts the pilot look replaces
      if (g.width === 0.15 && g.depth === 0.11) postMesh = o;
      else if (g.width === 0.5 && g.height === 0.36) markerBody = o;
      else if (g.width === 1 && g.height === 0.02) markMesh = o;
      else if (g.width === 4.3 && g.height === 1) carBody = o;
      else if (g.width === 2.2 && g.height === 0.7) carCab = o;
      else if (g.width === 1.4 && g.height === 1 && g.depth === 0.06) kitZone.push(o);
    }
    if (o.isInstancedMesh && o.geometry.type === "ConeGeometry") kitZone.push(o);
    if (o.isPoints && o.renderOrder >= 20) { o.visible = false; tmcPins.push(o); }    // TMC status pins and rings (CP3: Act VI)
    else if (o.isInstancedMesh && g.width === 0.04 && g.depth === 0.04) { o.visible = false; tmcPins.push(o); }   // pin stems
    else if (o.isMesh && o.geometry?.type === "RingGeometry") o.visible = false;      // TMC selection disc
    // vehicle bodies (box proxies, too crude at road level): the story shows traffic as its lights only (and, by day,
    // as the airflow it drives)
    else if (o.isInstancedMesh && ((g.width === 4.3 && g.height === 1) || (g.width === 2.2 && g.height === 0.7))) { o.visible = false; bodies.push(o); }
    else if (o.isPoints && o.material.size === 3.3) halos = o;
    else if (o.isPoints && o.material.size === 1.6) carLights = o;
    else if (o.name === "gateway") { o.visible = false; gatewayObj = o; }              // TMC gateway (CP3: from the V.3 deployment)
    else if (o.isHemisphereLight) hemi = o;
    else if (o.isDirectionalLight) moon = o;
    const lamp = o.isInstancedMesh && ((o.geometry.type === "CylinderGeometry" && g.height === 10) || (g.width === 0.08 && g.depth === 4.4) || (g.width === 0.7 && g.height === 0.12));
    if (lamp && g.width === 0.7 && o.material?.emissive) lampHead = { mat: o.material, base: o.material.emissiveIntensity };
    if (lamp) lampMeshes.push(o);
    if (lamp) {
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, m4); const x = m4.elements[12];
        if (inDark(x)) o.setMatrixAt(i, zero); else if (g.height === 10) lampX.push(x);
      }
      o.instanceMatrix.needsUpdate = true;
    }
  });
  carLights && (carLights.material.fog = false);           // in dense fog the vehicles become light streaks (II.1)
  // CP1 refinement, measured (GPU timer, 1366 x 768): the three full-width ground planes (ground, carriageway, median)
  // were ~6 of the ~9 ms world pass: unordered overdraw and a physically based shader on near-Lambertian surfaces
  // (roughness 0.85, metalness 0.04). The carriageway and median now draw first (early depth rejection of the ground
  // beneath them) and use a Lambert material in this private kit instance: world pass 8.5-9.1 -> 4.8-5.6 ms.
  const groundPlanes = [];
  {
    const planes = [];
    kit.group.traverse((o) => { if (o.isMesh && !o.isInstancedMesh && o.geometry.type === "PlaneGeometry" && o.material.type === "MeshStandardMaterial") planes.push(o); });
    planes.sort((a, b) => a.geometry.parameters.width * a.geometry.parameters.height - b.geometry.parameters.width * b.geometry.parameters.height);
    planes.forEach((p, i) => { p.renderOrder = -planes.length + i; p.material = keep(new THREE.MeshLambertMaterial({ color: p.material.color.clone() })); });
    for (const p of planes) groundPlanes.push({ mat: p.material, base: p.material.color.clone() });   // CP2: wet road (Act IV)
  }
  // CP5A: the pilot-corridor environment (story only; shown on the pilot corridor, timeline `pilot`). Layout facts mirror
  // corridor-kit.js (lane width 3.6 m, three lanes, 3.3 m median), read-only.
  let pilotEnv = null;
  // CP5B quality scalability: on the low tier (lite model variant) the dark-zone environment and its traffic are built
  // lighter (fewer instances and vehicles); workload only, same scenes and behaviour
  const envDetail = variant === "lite" ? Math.min(detail, 0.8) : detail;
  if (envOn) {
    const LW0 = 3.6, MW0 = 3.3, sh = laneOffset - LW0 / 2;
    const layout = { halfL, lane1: -laneOffset, medianZ: MW0 / 2, vergeZ: -laneOffset - 2.5 * LW0 - sh, farVergeZ: MW0 + laneOffset + 2.5 * LW0 + sh,
      lanes: [0, 1, 2].flatMap((i) => [-laneOffset - i * LW0, MW0 + laneOffset + i * LW0]) };
    const avoid = kit.cameras.map((c) => { const p = kit.cameraPose("cctv", { camera: c.id }).position; return [p.x, p.z - 0.4]; });
    pilotEnv = createPilotEnvironment({ layout, nx, ax, keep, detail: envDetail, avoid });
    world.add(pilotEnv.group);
    for (const g of groundPlanes.slice(0, 2)) pilotEnv.patchAsphalt(g.mat);   // median and carriageway (aK 0 outside the pilot corridor)
  }
  const nNodes = corridor.nodes.length;
  const haloBase = halos ? Float32Array.from(halos.geometry.attributes.color.array) : null;
  if (halos) {
    const pos = halos.geometry.attributes.position.array;
    for (let j = nNodes; j < pos.length / 3; j++) if (inDark(pos[j * 3])) haloBase.fill(0, j * 3, j * 3 + 3);
  }
  // sky dome
  const skyMat = keep(new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: SKY_TOP.clone() }, hor: { value: SKY_HOR.clone() }, glow: { value: 1 } },
    vertexShader: "varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "uniform vec3 top; uniform vec3 hor; uniform float glow; varying vec3 vP; void main(){ float h = clamp(vP.y, 0.0, 1.0); vec3 c = mix(hor, top, pow(h, 0.45)); c += vec3(0.05, 0.035, 0.02) * glow * exp(-h * 18.0); gl_FragColor = vec4(c, 1.0); }"
  }));
  const sky = new THREE.Mesh(keep(new THREE.SphereGeometry(700, 24, 12)), skyMat); sky.renderOrder = -10; sky.frustumCulled = false;
  world.add(sky);
  world.fog = new THREE.Fog(SKY_HOR.getHex(), 30, 420);
  // lamp pools on the road (warm, additive) under every remaining lamp head
  const poolTex = keep(radialTexture([[0, 0.55], [0.45, 0.22], [1, 0]]));
  const poolMat = keep(new THREE.MeshBasicMaterial({ map: poolTex, color: 0xffcf96, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.5 }));
  const pools = new THREE.InstancedMesh(keep(new THREE.PlaneGeometry(15, 11)), poolMat, lampX.length * 2);
  const MEDIAN_Z = 1.65;
  lampX.forEach((x, i) => {
    m4.compose(new THREE.Vector3(x, 0.03, -2.8), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2), new THREE.Vector3(1, 1, 1)); pools.setMatrixAt(i * 2, m4);
    m4.compose(new THREE.Vector3(x, 0.03, MEDIAN_Z * 2 + 3), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2), new THREE.Vector3(1, 1, 1)); pools.setMatrixAt(i * 2 + 1, m4);
  });
  pools.renderOrder = 1; world.add(pools); owned.push({ dispose: () => pools.dispose() });

  // ---------------------------------------------------------------- hairline schematic (I.3-I.4) of the same corridor
  const lane1 = -laneOffset, LW = 3.6;
  const xa = Math.min(nx - 95 * ax, nx + 75 * ax), xb = Math.max(nx - 95 * ax, nx + 75 * ax);
  const seg = [];
  const L = (x0, y0, z0, x1, y1, z1) => seg.push(x0, y0, z0, x1, y1, z1);
  for (const [y, z] of [[railY + 0.156, -0.006], [railY + 0.107, -0.083], [railY - 0.107, -0.083], [railY - 0.156, -0.006]]) L(xa, y, z, xb, y, z);
  for (const z of [lane1 + LW / 2, lane1 - LW / 2, lane1 - 1.5 * LW, lane1 - 2.5 * LW]) L(xa, 0.01, z, xb, 0.01, z);
  L(xa, railY, 3.3, xb, railY, 3.3);
  for (let x = -halfL + 2; x < halfL; x += 4) if (x > xa && x < xb) L(x, 0, 0.17, x, railY + 0.2, 0.17);
  for (let x = Math.ceil(xa / 10) * 10; x < xb; x += 10) L(x, 0.01, 0, x, 0.01, lane1 - 2.5 * LW);
  for (const x of lampX) if (x > xa && x < xb) L(x, 0, MEDIAN_Z, x, 10, MEDIAN_Z);
  const schemGeo = keep(new THREE.BufferGeometry()); schemGeo.setAttribute("position", new THREE.Float32BufferAttribute(seg, 3));
  const schemMat = keep(new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, fog: false,
    uniforms: { ...MU, color: { value: new THREE.Color(0xc8ccd1) }, opacity: { value: 0 }, front: { value: 1e4 }, node: { value: nx }, ax: { value: ax } },
    vertexShader: "varying float vS; uniform float node, ax; void main(){ vS = (position.x - node) * ax; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    // CP2 (I.3): the render-mode change scans along the corridor: drawn behind a moving front with a brighter edge
    fragmentShader: `uniform vec3 color; uniform float opacity, front; varying float vS; ${SAFE_MASK}
      void main(){ float k = 1.0 - smoothstep(front - 4.5, front, vS); float e = exp(-pow((vS - front) / 1.5, 2.0)) * 0.9;
        gl_FragColor = vec4(color, opacity * min(1.0, k + e) * safeMask()); }` }));
  const schematicScene = new THREE.Scene(); schematicScene.add(new THREE.LineSegments(schemGeo, schemMat));

  // ---------------------------------------------------------------- energy layers (illustrative)
  const U = { time: { value: 0 }, node: { value: nx }, ax: { value: ax }, conv: { value: 0 } };
  // Heat (copper) and vibration (steel-cyan) are drawn ON the node rail's own W-beam surface: an additive overlay that
  // shares the corridor's rail geometry (read-only), masked to the node rail (z ~ 0) near the node.
  // - heat: a slow shimmer held in the steel, warmer on the crests; as the paths converge it gathers into the node.
  // - vibration: bands travelling along the beam from passing traffic; as the paths converge they run inward to the node.
  const railMesh = (() => { let r = null; kit.group.traverse((o) => { if (!r && o.isMesh && !o.isInstancedMesh && o.geometry.index && o.material.metalness === 0.55) r = o; }); return r; })();
  const railFx = keep(new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
    uniforms: { ...U, heat: { value: 0 }, vib: { value: 0 }, glint: { value: 0 }, lo: { value: C_HEAT_LO }, hi: { value: C_HEAT_HI }, kin: { value: C_KIN }, gc: { value: C_GLINT }, railY: { value: railY },
      gspan: { value: new THREE.Vector2(140, 70) } },   // glint sweep (m): Act II around the node; Act I (CP2) past the road-level camera
    vertexShader: "varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }",
    fragmentShader: `uniform float time, node, ax, conv, heat, vib, glint, railY; uniform vec2 gspan; uniform vec3 lo, hi, kin, gc; varying vec3 vW;
      void main(){
        float mask = smoothstep(0.3, 0.15, abs(vW.z));
        float d = abs(vW.x - node), reach = smoothstep(52.0, 16.0, d);
        float hy = clamp((vW.y - railY) / 0.156, -1.0, 1.0);
        float upper = smoothstep(-0.25, 0.85, hy), lower = smoothstep(0.25, -0.85, hy);
        // thermal: a slow copper shimmer held in the upper crest
        float n = (sin(vW.x * 1.1 - time * 0.0007 + hy * 1.6) * 0.5 + 0.5) * (sin(vW.x * 0.23 + time * 0.0003) * 0.5 + 0.5);
        float spread = mix(1.0, 0.12 + 0.75 * exp(-d / 1.4), conv);
        float flow = conv * pow(fract(d * 0.22 + time * 0.00075), 9.0) * exp(-d / 12.0);
        float h = heat * ((0.3 + 0.7 * n) * (0.25 + 0.75 * upper) * spread * 0.42 + flow * 0.7) * reach;
        // kinetic: crisp thin steel-cyan bands travelling along the lower flank
        float g = 0.0;
        for (int k = 0; k < 3; k++) {
          float ph = mod(time + float(k) * 1100.0, 3300.0) / 3300.0;
          float x0 = node + (float(k) - 1.0) * 19.0 * ax;
          float r = mix(ph * 34.0, (1.0 - ph) * 30.0, conv);
          float dd = abs(vW.x - mix(x0, node, conv));
          g += exp(-pow((dd - r) / 0.55, 2.0)) * pow(0.5 + 0.5 * sin((dd - r) * 9.0), 3.0) * (1.0 - 0.7 * ph * (1.0 - conv));
        }
        float v = vib * (0.04 + 0.96 * clamp(g, 0.0, 1.0)) * lower * reach;
        // passing headlights: a moving specular glint on the upper crest (ambient life only)
        float xg = node + ax * (mod(time * 0.024, gspan.x) - gspan.y);
        float gl = glint * exp(-pow((vW.x - xg) / 1.1, 2.0)) * upper * upper;
        vec3 c = mix(lo, hi, n) * h + kin * v * 1.35 + gc * gl * 0.55;
        gl_FragColor = vec4(c * mask, 1.0); }`
  }));
  const fxRail = new THREE.Mesh(railMesh.geometry, railFx);
  fxRail.renderOrder = 5; fxRail.frustumCulled = false; world.add(fxRail);
  // a warm heat bloom in the air just off the beam (reads from a distance, where the beam is a few pixels tall)
  const bloomMat = keep(new THREE.MeshBasicMaterial({ map: poolTex, color: 0xd07a3c, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0, fog: false }));
  const bloom = new THREE.Mesh(keep(new THREE.PlaneGeometry(60, 1.4)), bloomMat);
  bloom.position.set(nx, railY + 0.06, -0.2); bloom.renderOrder = 4; bloom.frustumCulled = false; world.add(bloom);
  // air: streaks moving with the traffic between lane 1 and the rail (the convective cooling condition)
  // counts scale with the rendering profile's detail factor (workload only; the narrative is the same)
  const NA = Math.round(120 * detail), rnd = (() => { let a = 67; return () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; }; })();
  const streaks = Array.from({ length: NA }, () => ({ x0: rnd() * 90, v: 15 + rnd() * 14, len: 1.4 + rnd() * 3.1, y: 0.12 + rnd() * 1.25, z: -(0.25 + rnd() ** 1.6 * Math.max(0.5, laneOffset - 0.8)) }));
  const airPos = new Float32Array(NA * 6), airCol = new Float32Array(NA * 6);
  const airGeo = keep(new THREE.BufferGeometry());
  airGeo.setAttribute("position", new THREE.BufferAttribute(airPos, 3)); airGeo.setAttribute("color", new THREE.BufferAttribute(airCol, 3));
  const airMat = keep(new THREE.ShaderMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, vertexColors: true,
    uniforms: { ...MU, opacity: { value: 0 } },
    vertexShader: "varying vec3 vC; void main(){ vC = color; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `uniform float opacity; varying vec3 vC; ${SAFE_MASK} void main(){ gl_FragColor = vec4(vC * opacity * safeMask(), 1.0); }` }));
  const air = new THREE.LineSegments(airGeo, airMat); air.frustumCulled = false; air.renderOrder = 7; world.add(air);
  // a faint cool haze behind the product (foreground / background separation from II.3)
  const backTex = keep(radialTexture([[0, 0.9], [0.5, 0.35], [1, 0]]));
  const backMat = keep(new THREE.MeshBasicMaterial({ map: backTex, color: C_BACK, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, fog: false, opacity: 0 }));
  const back = new THREE.Mesh(keep(new THREE.PlaneGeometry(1, 1)), backMat); back.renderOrder = 9; back.frustumCulled = false; back.visible = false; world.add(back);
  // convergence: heat and vibration particles travelling along the rail to the node
  const NP = Math.round(180 * detail), pSeed = new Float32Array(NP), pSide = new Float32Array(NP), pType = new Float32Array(NP);
  for (let i = 0; i < NP; i++) { pSeed[i] = rnd(); pSide[i] = i % 2 ? 1 : -1; pType[i] = i % 4 < 2 ? 0 : 1; }
  const convGeo = keep(new THREE.BufferGeometry());
  convGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(NP * 3), 3));
  convGeo.setAttribute("seed", new THREE.BufferAttribute(pSeed, 1)); convGeo.setAttribute("side", new THREE.BufferAttribute(pSide, 1)); convGeo.setAttribute("kind", new THREE.BufferAttribute(pType, 1));
  const convMat = keep(new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    uniforms: { ...U, ...MU, level: { value: 0 }, heatC: { value: C_HEAT_HI }, kinC: { value: C_KIN }, railY: { value: railY }, pr: { value: 1 } },
    vertexShader: `attribute float seed, side, kind; uniform float time, node, ax, railY, pr; varying float vA; varying float vK;
      void main(){ float d = 32.0 * fract(seed * 7.13 - time * 0.00016 * (0.7 + 0.6 * fract(seed * 13.7)));
        vec3 p = vec3(node + side * d * ax, railY + (kind < 0.5 ? (fract(seed * 3.1) - 0.5) * 0.18 : (side > 0.0 ? 0.108 : -0.108)), -0.1);
        vA = smoothstep(32.0, 20.0, d) * smoothstep(0.0, 1.2, d); vK = kind;
        vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_PointSize = clamp(pr * 26.0 / -mv.z, 1.5, 9.0); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float level; uniform vec3 heatC, kinC; varying float vA; varying float vK; ${SAFE_MASK}
      void main(){ float r = length(gl_PointCoord - 0.5); float s = smoothstep(0.5, 0.0, r); float a = level * vA * s * safeMask();
        gl_FragColor = vec4(mix(heatC, kinC, vK) * a, a); }`
  }));
  const conv = new THREE.Points(convGeo, convMat); conv.frustumCulled = false; conv.renderOrder = 8; world.add(conv);

  // ---------------------------------------------------------------- CP2 world layers (illustrative, ambient-driven)
  // headlight pools (Act I): in the unlit stretch the road is lit only by the traffic's own headlights
  const lightArr = carLights?.geometry.attributes.position.array ?? new Float32Array(0), nCar = lightArr.length / 6;
  const flat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2), q2 = new THREE.Quaternion(), yAxis = new THREE.Vector3(0, 1, 0);
  const one = new THREE.Vector3(1, 1, 1), v3a = new THREE.Vector3(), tmpCol = new THREE.Color();
  const beamMat = keep(new THREE.MeshBasicMaterial({ map: poolTex, color: 0xffeed4, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0, fog: false }));
  const beams = new THREE.InstancedMesh(keep(new THREE.PlaneGeometry(1, 1)), beamMat, Math.max(1, nCar));
  beams.renderOrder = 2; beams.frustumCulled = false; beams.visible = false; world.add(beams); owned.push({ dispose: () => beams.dispose() });
  // wet road (Act IV monsoon): every vehicle light reflected as a streak stretched toward the viewer
  const wetMat = keep(new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0, fog: false, vertexColors: false }));
  const wet = new THREE.InstancedMesh(keep(new THREE.PlaneGeometry(1, 1)), wetMat, Math.max(1, nCar * 2));
  for (let i = 0; i < nCar * 2; i++) wet.setColorAt(i, tmpCol.set(i % 2 ? 0xff5a44 : 0xfff1d6));
  wet.renderOrder = 2; wet.frustumCulled = false; wet.visible = false; world.add(wet); owned.push({ dispose: () => wet.dispose() });
  // rain (Act IV monsoon): short falling streaks in a box around the camera's subject
  const NR = Math.round(900 * detail), rainSeed = Array.from({ length: NR }, () => [rnd(), rnd(), rnd(), 0.75 + rnd() * 0.5]);
  const rainPos = new Float32Array(NR * 6), rainGeo = keep(new THREE.BufferGeometry());
  rainGeo.setAttribute("position", new THREE.BufferAttribute(rainPos, 3));
  const rainMat = keep(new THREE.ShaderMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    uniforms: { ...MU, opacity: { value: 0 }, color: { value: new THREE.Color(0xaeb9c3) } },
    vertexShader: "void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `uniform float opacity; uniform vec3 color; ${SAFE_MASK} void main(){ gl_FragColor = vec4(color * opacity * safeMask(), 1.0); }` }));
  const rain = new THREE.LineSegments(rainGeo, rainMat); rain.frustumCulled = false; rain.renderOrder = 10; rain.visible = false; world.add(rain);
  const RAIN_BOX = [9, 4.5, 7];                                            // m around the subject (x along the road, y, z)
  // CP3 (Act VIII): illustrative massing of a developed corridor, set well back on both sides of the road. Unlit
  // volumes only (no windows, no light): the vision never suggests the product powers buildings or lighting.
  const NT = 150, townBase = [], trnd = (() => { let a = 1967; return () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; }; })();   // own seed: Acts I-IV untouched
  const townMat = keep(new THREE.MeshLambertMaterial({ color: 0x323d4c }));
  const town = new THREE.InstancedMesh(keep(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)), townMat, NT);
  for (let i = 0; i < NT; i++) {
    // within the corridor's ground; low on the camera's side (-z) so the rise never looks through a building
    const side = i % 2 ? 1 : -1, d = 46 + trnd() ** 1.4 * 130, x = (trnd() - 0.5) * 2 * Math.min(halfL + 120, 420);
    const w = 8 + trnd() * 22, dp = 8 + trnd() * 22, h = side > 0 ? 6 + trnd() ** 2.2 * (d > 110 ? 64 : 30) : 4 + trnd() ** 2.2 * 12;
    townBase.push([x, side > 0 ? d + 12 : -d - 14, w, h, dp]);
  }
  town.frustumCulled = false; town.visible = false; world.add(town); owned.push({ dispose: () => town.dispose() });
  let townK = -1;

  // ================================================================ product pass
  const prod = new THREE.Scene();
  const holder = new THREE.Group(); prod.add(holder);
  const tf = kit.productTransform(nodeId);
  holder.position.copy(tf.position); holder.quaternion.copy(tf.quaternion); holder.updateMatrixWorld(true);
  const root = model.gltf.scene.clone(true);
  holder.add(root);
  const layer1 = [], byId = new Map();
  root.traverse((o) => {
    o.visible = true;
    const u = o.userData || {};
    if (u.h67_id) byId.set(u.h67_id, o);
    if (u.h67_layer === 1 || (u.h67_role === "layer_group" && u.explode_layer === 1)) layer1.push(o);
  });
  // LED die and its nearest optic: per-view clones (illustrative normal_white, as the hero)
  const em = new THREE.Color(mats?.led_states?.normal_white?.LED_WHITE?.emissive_srgb ?? "#FFF4E6");
  const ledClones = [];
  const swap = (obj, k) => obj?.traverse((m) => { if (!m.isMesh) return; const c = m.material.clone(); c.emissive = em.clone(); c.emissiveIntensity = 0; ledClones.push({ mesh: m, original: m.material, clone: c, k }); m.material = c; });
  const die = byId.get(LED_DIE);
  if (die) {
    const centre = (o) => new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3());
    const dc = centre(die);
    swap(die, 1);
    swap(OPTICS.map((id) => byId.get(id)).filter(Boolean).sort((a, b) => centre(a).distanceTo(dc) - centre(b).distanceTo(dc))[0], 0.4);
  }
  for (const x of ledClones) x.ch = "w";
  // CP3 (Act VI, VII): the red and amber dies (Explorer LED states: the die meshes and each die's nearest optic;
  // colours from visual_materials, illustrative). An optic shared by two dies takes the colour of the one lit.
  const optOf = new Map(ledClones.filter((x) => x.k !== 1).map((x) => [x.mesh, x]));
  for (const x of optOf.values()) { x.ch = "opt"; x.cols = { w: em.clone() }; }
  for (const [ch, [id, state, key, fb]] of Object.entries(LED_DIES)) {
    const obj = byId.get(id); if (!obj) continue;
    const c = new THREE.Color(mats?.led_states?.[state]?.[key]?.emissive_srgb ?? fb);
    const meshes = []; obj.traverse((m) => { if (m.isMesh) meshes.push(m); });
    const dies = meshes.some((m) => /^H67_LED_/.test(m.material.name)) ? meshes.filter((m) => /^H67_LED_/.test(m.material.name)) : meshes;
    for (const m of dies) { const k = m.material.clone(); k.emissive = c.clone(); k.emissiveIntensity = 0; ledClones.push({ mesh: m, original: m.material, clone: k, k: 1, ch }); m.material = k; }
    const centre = (o) => new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3());
    const dc = centre(obj);
    const optic = OPTICS.map((i) => byId.get(i)).filter(Boolean).sort((a, b) => centre(a).distanceTo(dc) - centre(b).distanceTo(dc))[0];
    optic?.traverse((m) => {
      if (!m.isMesh) return;
      let x = optOf.get(m);
      if (!x) { const k = m.material.clone(); k.emissiveIntensity = 0; x = { mesh: m, original: m.material, clone: k, k: 0.4, ch: "opt", cols: {} }; ledClones.push(x); optOf.set(m, x); m.material = k; }
      x.cols[ch] = c.clone(); (x.ks ??= { w: 0.4 })[ch] = 1;          // a warning colour reads at a distance (illustrative)
    });
  }
  const T = new THREE.Vector3(...HERO_CAM.target);
  const local = (v) => holder.localToWorld(v.clone());
  const dirLight = (c, i, d) => { const l = new THREE.DirectionalLight(c, i); l.position.copy(T).add(new THREE.Vector3(...d)); l.target.position.copy(T); holder.add(l, l.target); return l; };
  const studio = RIG.map((r) => ({ light: dirLight(r.c, r.i, r.d), base: r.i }));
  const key = dirLight(0xfff1df, 0, [-0.35, 0.42, 0.5]);
  const fill = dirLight(0xb9c8dc, 0, [0.6, 0.15, 0.55]);            // soft cool fill: the key's falloff side stays readable
  const rim = dirLight(0xffffff, 0, [-0.9, 0.35, -0.6]);
  const night = dirLight(0x9fb3d6, 0, [0.4, 0.6, 0.45]);
  // ---------------------------------------------------------------- CP2: parts, subsystems, explode and ghost
  // Components (first node per registry id, as the Explorer), each with its catalogue group (subsystem, or "kit" for
  // the layer-1 mounting kit), its local box, and its explode end position from the registry vector (glTF metres, in
  // the model's own axes: the Explorer's method, applied to this view's clone).
  const restPos = holder.position.clone();
  holder.updateMatrixWorld(true);
  const groupOf = new Map();
  for (const [gid, s] of groups?.subsystems ?? []) for (const id of s.ids) groupOf.set(id, gid);
  for (const id of groups?.layer1 ?? []) groupOf.set(id, "kit");
  const comp = new Map(), parts = [];
  root.traverse((o) => { const id = o.userData?.h67_id; if (id && !comp.has(id)) comp.set(id, o); });
  const inv = new THREE.Matrix4();
  for (const [id, o] of comp) {
    const wb = new THREE.Box3().setFromObject(o);
    if (wb.isEmpty()) continue;
    const lb = wb.clone().applyMatrix4(inv.copy(o.matrixWorld).invert());      // the part's box in its own frame
    const rec = { id, o, g: groupOf.get(id) ?? null, box: lb, centre: lb.getCenter(new THREE.Vector3()), p0: o.position.clone(), p1: null, k: 0 };
    const ev = o.userData.explode_vector_gltf_m;
    if (Array.isArray(ev) && rec.g) {
      const p = root.worldToLocal(o.parent.localToWorld(rec.p0.clone())).add(new THREE.Vector3(...ev));
      rec.p1 = o.parent.worldToLocal(root.localToWorld(p));
    }
    parts.push(rec);
  }
  const partById = new Map(parts.map((p) => [p.id, p]));
  // ghost (X-ray) materials: per group and base material, clones only (the shared materials are never edited)
  const ledMeshes = new Set(ledClones.map((x) => x.mesh));
  const groupOfMesh = (m) => { for (let o = m; o && o !== root; o = o.parent) { const id = o.userData?.h67_id; if (id && groupOf.has(id)) return groupOf.get(id); } return null; };
  const ghostCache = new Map(), ghostMeshes = [];
  root.traverse((m) => {
    if (!m.isMesh || ledMeshes.has(m)) return;
    const g = groupOfMesh(m); if (!g) return;
    const key = `${g}|${m.material.uuid}`;
    let c = ghostCache.get(key);
    if (!c) {
      c = m.material.clone(); c.transparent = true; c.depthWrite = false; c.opacity = 1;
      if (c.color) c.color.lerp(XRAY_TINT, 0.6); if ("envMapIntensity" in c) c.envMapIntensity = 0.3;
      if (c.emissive) c.emissiveIntensity = 0;
      ghostCache.set(key, c);
    }
    ghostMeshes.push({ mesh: m, g, original: m.material, ghost: c, on: false });
  });
  const ghostByGroup = new Map();
  for (const [key, c] of ghostCache) { const g = key.split("|")[0]; if (!ghostByGroup.has(g)) ghostByGroup.set(g, []); ghostByGroup.get(g).push(c); }
  // CP3 (VII.3-VII.4): the DX-01 case's components (StoryData): [0] the replaced component, [1] the perimeter seal.
  // Highlight clones per mesh (emissive tint; the shared materials are never edited); the ghost state is kept.
  const ghostOf = new Map(ghostMeshes.map((g) => [g.mesh, g]));
  const svcIds = service?.components ?? [];
  const svcPart = partById.get(svcIds[0]) ?? null;
  const svcDir = svcPart ? (svcPart.p1 ? svcPart.p1.clone().sub(svcPart.p0) : new THREE.Vector3(0, 0.03, 0)) : null;
  const hlRecs = [];
  svcIds.forEach((id, i) => partById.get(id)?.o.traverse((m) => {
    if (!m.isMesh || ledMeshes.has(m)) return;
    const c = m.material.clone(); if (!c.emissive) return;
    c.emissive = (i === 0 ? HL_OLD : HL_SEAL).clone(); c.emissiveIntensity = 0;
    hlRecs.push({ mesh: m, which: i, clone: c, original: m.material, on: false });
  }));
  // the product's current world box (camera-aware framing, compose.js): the union of the shown parts
  const pBox = new THREE.Box3().setFromObject(root), bTmp = new THREE.Box3();
  const corners = [0, 1, 2, 3, 4, 5, 6, 7].map(() => new THREE.Vector3());
  const setCorners = () => corners.forEach((c, i) => c.set(i & 1 ? pBox.max.x : pBox.min.x, i & 2 ? pBox.max.y : pBox.min.y, i & 4 ? pBox.max.z : pBox.min.z));
  setCorners();
  // subsystem anchors (callouts) and flow paths, in world space, refreshed when the product moves
  const anchors = new Map(), wc = (p, out) => out.copy(p.centre).applyMatrix4(p.o.matrixWorld);
  const pathPts = PATHS.map((ids) => ids.map((id) => partById.get(id)).filter(Boolean).map(() => new THREE.Vector3()));
  const pathLen = PATHS.map(() => [0]);

  // illustrative energy flows (III.5, III.6): particles along part centres; thermal, kinetic, stored
  const NF = Math.round(160 * detail), fPos = new Float32Array(NF * 3), fCol = new Float32Array(NF * 3), fSeed = [];
  for (let i = 0; i < NF; i++) fSeed.push({ path: i % 4 < 2 ? 0 : i % 4 === 2 ? 1 : 2, s: rnd(), j: [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5], v: 0.8 + rnd() * 0.5 });
  const flowGeo = keep(new THREE.BufferGeometry());
  flowGeo.setAttribute("position", new THREE.BufferAttribute(fPos, 3)); flowGeo.setAttribute("color", new THREE.BufferAttribute(fCol, 3));
  const flowMat = keep(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, fog: false, vertexColors: true,
    uniforms: { ...MU, pr: { value: 1 } },
    vertexShader: "uniform float pr; varying vec3 vC; void main(){ vC = color; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = clamp(pr * 0.0024 / -mv.z, 2.5, 11.0); gl_Position = projectionMatrix * mv; }",
    fragmentShader: `varying vec3 vC; ${SAFE_MASK} void main(){ float r = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, r) * safeMask(); gl_FragColor = vec4(vC * a, a); }` }));
  const flow = new THREE.Points(flowGeo, flowMat); flow.frustumCulled = false; flow.renderOrder = 20; flow.visible = false; prod.add(flow);
  const flowLevel = [0, 0, 0], flowColour = [C_HEAT_HI, C_KIN, C_STORE];
  // illustrative LED beam (III.7): two crossed additive planes from the lit die, along the product's front (local +z)
  const beamGeo = keep(new THREE.PlaneGeometry(1, 1)); beamGeo.translate(0, 0.5, 0); beamGeo.rotateX(Math.PI / 2);
  const ledBeamMat = keep(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    uniforms: { ...MU, level: { value: 0 }, color: { value: C_BEAM } },
    vertexShader: "varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `uniform float level; uniform vec3 color; varying vec2 vU; ${SAFE_MASK}
      void main(){ float along = vU.y; float w = 0.06 + 0.94 * along; float x = abs(vU.x - 0.5) * 2.0 / w;
        float a = level * pow(1.0 - along, 1.6) * smoothstep(1.0, 0.2, x) * smoothstep(0.0, 0.04, along) * 0.55 * safeMask();
        gl_FragColor = vec4(color * a, a); }` }));
  const beamGroup = new THREE.Group(); beamGroup.visible = false; holder.add(beamGroup);
  for (const r of [0, Math.PI / 2]) { const m = new THREE.Mesh(beamGeo, ledBeamMat); m.rotation.z = r; m.renderOrder = 21; m.frustumCulled = false; beamGroup.add(m); }
  // illustrative radio pulse (III.7): three expanding rings from the antenna, facing the camera
  const ringGeo = keep(new THREE.RingGeometry(0.94, 1, 64));
  const rings = [0, 1, 2].map(() => { const m = new THREE.Mesh(ringGeo, keep(new THREE.MeshBasicMaterial({ color: C_SIGNAL, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, opacity: 0, side: THREE.DoubleSide }))); m.renderOrder = 22; m.frustumCulled = false; m.visible = false; prod.add(m); return m; });
  const ledPart = partById.get(LED_DIE), antPart = partById.get(ANTENNA);
  if (ledPart) { const p = ledPart.centre.clone().applyMatrix4(ledPart.o.matrixWorld); beamGroup.position.copy(holder.worldToLocal(p)); beamGroup.scale.set(0.3, 1, 1.1); }
  let env = acquireEnvironment(renderer, host.stats().restores);
  prod.environment = env.texture;
  prod.environmentRotation.setFromQuaternion(holder.quaternion);   // the reflections turn with the product (hero match)
  const envBase = prod.environmentRotation.clone();
  const CLOC = new THREE.Vector3(0.06, 0.045, 0.02), C = local(CLOC), Cnow = C.clone();   // Cnow: lifted (CP2)
  const heroPos = local(T.clone().add(new THREE.Vector3(Math.cos(HERO_CAM.el1) * Math.sin(HERO_CAM.az1), Math.sin(HERO_CAM.el1), Math.cos(HERO_CAM.el1) * Math.cos(HERO_CAM.az1)).multiplyScalar(HERO_CAM.dist)));
  const heroTgt = local(T);
  // world-side reveal light: a warm pool on the rail around the node, from the road side (the product pass has its own rig)
  const reveal = new THREE.PointLight(0xe9e5dd, 0, 4.5, 2);
  reveal.position.copy(C).add(new THREE.Vector3(0.15 * ax, 0.45, -0.85));
  world.add(reveal);

  // ================================================================ CP4: the story's scripted vehicles (Act VI)
  // Recognisable stylised vehicles (body, glass cabin, wheels, head and tail lights, hazard flashers, a beacon on the
  // service vehicles) on scripted paths from the timeline: car (the incident vehicle), unit (the response unit, from the
  // simulator's own dispatch progress), crew (the maintenance crew). Presentation only: no crash physics and no
  // deformation; the contact is a scripted slow approach to the rail (Director CP4 4.3). Built from primitives once.
  const VEH = (() => {
    const geo = { body: keep(new THREE.BoxGeometry(4.3, 0.6, 1.8)), cab: keep(new THREE.BoxGeometry(2.2, 0.54, 1.56)), van: keep(new THREE.BoxGeometry(3.25, 0.95, 1.8)),
      wheel: keep(new THREE.CylinderGeometry(0.34, 0.34, 0.24, 18).rotateX(Math.PI / 2)), lamp: keep(new THREE.BoxGeometry(0.06, 0.12, 0.34)),
      haz: keep(new THREE.BoxGeometry(0.11, 0.08, 0.12)), beacon: keep(new THREE.BoxGeometry(0.7, 0.14, 0.32)), pool: keep(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)) };
    const mat = { tyre: keep(new THREE.MeshStandardMaterial({ color: 0x101113, roughness: 0.92 })), glass: keep(new THREE.MeshStandardMaterial({ color: 0x0b1116, roughness: 0.12, metalness: 0.85 })),
      head: keep(new THREE.MeshBasicMaterial({ color: 0xfff3dc })), tail: keep(new THREE.MeshBasicMaterial({ color: 0xff2a1c })), amber: keep(new THREE.MeshBasicMaterial({ color: 0xffa418 })),
      pool: keep(new THREE.MeshBasicMaterial({ map: keep(radialTexture([[0, 0.55], [0.4, 0.22], [1, 0]])), color: 0xfff1d6, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.5 })),
      glow: (c) => keep(new THREE.SpriteMaterial({ map: haloSprite, color: c, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })) };
    const haloSprite = keep(radialTexture([[0, 1], [0.2, 0.55], [1, 0]]));
    mat.hg = mat.glow(0xfff1d6); mat.tg = mat.glow(0xff2a1c); mat.ag = mat.glow(0xffa418);
    function make(color, kind) {
      const g = new THREE.Group(); g.visible = false;
      const paint = keep(new THREE.MeshStandardMaterial({ color, roughness: 0.4, metalness: 0.5 }));
      const add = (o, x, y, z) => { o.position.set(x, y, z); g.add(o); return o; };
      const mesh = (gm, m, x, y, z) => add(new THREE.Mesh(gm, m), x, y, z);
      mesh(geo.body, paint, 0, 0.64, 0);
      if (kind === "car") mesh(geo.cab, mat.glass, -0.25, 1.21, 0); else mesh(geo.van, paint, -0.5, 1.4, 0), mesh(geo.cab, mat.glass, 1.02, 1.21, 0);
      for (const x of [-1.38, 1.38]) for (const z of [-0.8, 0.8]) mesh(geo.wheel, mat.tyre, x, 0.34, z);
      const glows = [];
      for (const z of [-0.6, 0.6]) {
        mesh(geo.lamp, mat.head, 2.16, 0.72, z); mesh(geo.lamp, mat.tail, -2.16, 0.74, z);
        glows.push(add(new THREE.Sprite(mat.hg), 2.3, 0.72, z), add(new THREE.Sprite(mat.tg), -2.3, 0.74, z));
      }
      for (const s of glows) s.scale.setScalar(s.material === mat.hg ? 1.1 : 0.7);
      const haz = [];
      for (const x of [2.1, -2.1]) for (const z of [-0.86, 0.86]) haz.push(mesh(geo.haz, mat.amber, x, 0.88, z));
      const beacon = kind === "car" ? null : mesh(geo.beacon, mat.amber, kind === "crew" ? -0.5 : 0, kind === "crew" ? 1.95 : 1.55, 0);
      const bGlow = beacon ? add(new THREE.Sprite(mat.ag), beacon.position.x, beacon.position.y + 0.12, 0) : null;
      const pool = mesh(geo.pool, mat.pool, 7.5, 0.04, 0); pool.scale.set(11, 1, 4.2); pool.renderOrder = 2;
      world.add(g);
      return { g, haz, beacon, bGlow, pool, on: false, hz: false };
    }
    // CP5A (Director D5): stylised low-poly silhouettes (vehicles.js) with lit lamps, glows, hazards, a beacon bar and the
    // crew truck's arrow board; the same scripted paths, hazards, beacons and headlight pools as CP4
    const lampGeo = { head: keep(new THREE.BoxGeometry(0.04, 0.104, 0.3)), tail: keep(new THREE.BoxGeometry(0.04, 0.09, 0.42)), dot: keep(new THREE.BoxGeometry(0.052, 0.11, 0.11)),
      bar: keep(new THREE.BoxGeometry(0.34, 0.13, 1.25)) };
    function make5(color, kind) {
      const spec = kind === "car" ? sedan() : kind === "unit" ? van() : truck();
      const g = new THREE.Group(); g.visible = false;
      const paint = keep(new THREE.MeshStandardMaterial({ color, vertexColors: true, roughness: 0.36, metalness: 0.32 }));
      g.add(new THREE.Mesh(keep(spec.geo), paint));
      const add = (o, [x, y, z]) => { o.position.set(x, y, z); g.add(o); return o; };
      for (const p of spec.head) { add(new THREE.Mesh(lampGeo.head, mat.head), p); add(new THREE.Sprite(mat.hg), [p[0] + 0.14, p[1], p[2]]).scale.setScalar(1.15); }
      for (const p of spec.tail) { add(new THREE.Mesh(lampGeo.tail, mat.tail), p); add(new THREE.Sprite(mat.tg), [p[0] - 0.104, p[1], p[2]]).scale.setScalar(0.62); }
      const haz = [...spec.haz, ...spec.arrow].map((p) => add(new THREE.Mesh(lampGeo.dot, mat.amber), p));
      const beacon = spec.beacon ? add(new THREE.Mesh(lampGeo.bar, mat.amber), [spec.beacon[0], spec.beacon[1], 0]) : null;
      const bGlow = beacon ? add(new THREE.Sprite(mat.ag), [spec.beacon[0], spec.beacon[1] + 0.12, 0]) : null;
      const pool = add(new THREE.Mesh(geo.pool, mat.pool), [spec.length / 2 + 5.4, 0.04, 0]); pool.scale.set(11, 1, 4.2); pool.renderOrder = 2;
      world.add(g);
      return { g, haz, beacon, bGlow, pool, on: false, hz: false };
    }
    if (envOn) make = make5;
    const all = { car: make(0xa9adb2, "car"), unit: make(0xf0f0ec, "unit"), crew: make(0xe8e2cf, "crew") };
    const base = ax > 0 ? 0 : Math.PI;
    /** st: { x, z, yaw (toward the rail +), vis, hazard, lights } in world metres. */
    function place(v, st) {
      const on = !!st?.vis;
      v.g.visible = on; v.on = on; if (!on) return;
      v.g.position.set(st.x, 0, st.z); v.g.rotation.y = base - ax * (st.yaw ?? 0);
      v.hz = !!st.hazard; v.pool.visible = st.lights !== false;
    }
    /** Ambient blink (ms): hazards and beacons; frozen with the ambient clock (Play/Pause). */
    function blink(t) {
      const ph = Math.floor(t / 420) % 2 === 0, bp = 0.55 + 0.45 * Math.sin(t / 95);
      for (const v of Object.values(all)) {
        if (!v.on) continue;
        for (const h of v.haz) h.visible = v.hz && ph;
        if (v.bGlow) { v.bGlow.scale.setScalar(1.3 * bp); v.bGlow.material.opacity = 1; }
      }
    }
    return { all, place, blink, groups: Object.values(all).map((v) => v.g) };
  })();
  // CP4: the gateway's transmission to the TMC (VI.6): a soft pulse rising from the gateway (illustrative)
  const gwPulse = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map: keep(radialTexture([[0, 0.9], [0.3, 0.35], [1, 0]])), color: 0xc6d4e2, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, opacity: 0 })));
  gwPulse.visible = false; world.add(gwPulse);

  // ================================================================ CP5A: the pilot-corridor look (story only)
  // - node glow: a soft additive wash on the shoulder and on the rail face around every lit node, in that node's own
  //   colour (white guidance, red warning, amber maintenance); illustrative, not photometric
  // - traffic: the kit's box proxies become stylised saloons (instanced, vehicles.js); the cabin proxies are hidden
  // - the kit's lamps, box posts and enlarged marker bodies are hidden (the pilot corridor is an unlit stretch; the
  //   node halo then reads without a dark centre); lane markings take a faint retroreflective response
  const nodeIdx = corridor.nodes.findIndex((n) => n.id === nodeId), gCol = new THREE.Color();
  const NG = { white: [0.6, 0.63, 0.66], red: [1, 0.104, 0.07], amber: [1, 0.56, 0.06] };   // CP5B node identities (illustrative)
  let glowG = null, glowR = null, cores = null, aura = null, pilotOn = false, trafficSim = null, workZone = null, tCtrl = {}, lastTrafU = null;
  const X9w = kit.nodeX("N-009") ?? nx + 42 * ax;
  if (envOn) {
    const gm = keep(new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    glowG = new THREE.InstancedMesh(keep(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)), gm, nNodes);
    glowR = new THREE.InstancedMesh(keep(new THREE.PlaneGeometry(1, 1).rotateY(Math.PI)), gm, nNodes);   // facing the road (-z)
    const p = new THREE.Vector3(), sz = new THREE.Vector3(), q0 = new THREE.Quaternion();
    corridor.nodes.forEach((n, i) => {
      const x = kit.nodeX(n.id);
      glowG.setMatrixAt(i, m4.compose(p.set(x, 0.035, -1.25), q0, sz.set(7.5, 1, 3.42)));
      glowR.setMatrixAt(i, m4.compose(p.set(x, railY, -0.11), q0, sz.set(8.6, 0.56, 1)));   // CP5B: a longer streak along the rail face
      glowG.setColorAt(i, gCol.setRGB(0, 0, 0)); glowR.setColorAt(i, gCol);
    });
    for (const m of [glowG, glowR]) { m.renderOrder = 3; m.frustumCulled = false; m.visible = false; world.add(m); keep({ dispose: () => m.dispose() }); }
    // CP5B (Director §4): a crisp source point at every lit node, constant on screen, so the line of nodes along the
    // guardrail stays legible into the distance (the halos shrink with distance); hidden by terrain and vehicles
    const cp = new Float32Array(nNodes * 3);
    corridor.nodes.forEach((n, i) => cp.set([kit.nodeX(n.id), railY + 0.02, -0.17], i * 3));
    const coreGeo = keep(new THREE.BufferGeometry());
    coreGeo.setAttribute("position", new THREE.BufferAttribute(cp, 3)); coreGeo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(nNodes * 3), 3));
    cores = new THREE.Points(coreGeo, keep(new THREE.PointsMaterial({ size: 5.5, sizeAttenuation: false, map: halos?.material.map ?? poolTex, vertexColors: true,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })));
    cores.renderOrder = 5; cores.frustumCulled = false; cores.visible = false; world.add(cores);
    // CP5B (CP4 finding 7, the finale's focal point): in wide views only, a faint cool aura around each lit node, constant
    // on screen, so the chain of nodes along the guardrail reads apart from the headlights. A marker of position, not a
    // light on the road (no illuminance is implied); off in every close shot.
    const auraGeo = keep(new THREE.BufferGeometry());
    auraGeo.setAttribute("position", coreGeo.attributes.position); auraGeo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(nNodes * 3), 3));
    aura = new THREE.Points(auraGeo, keep(new THREE.PointsMaterial({ size: 19, sizeAttenuation: false, map: halos?.material.map ?? poolTex, vertexColors: true,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })));
    aura.renderOrder = 4; aura.frustumCulled = false; aura.visible = false; world.add(aura);
    // CP5B (Director §2, §3): the story's own ordinary traffic on the pilot corridor (traffic.js: scripted car-following,
    // gap-accepting lane changes, closures and speed zones from the scenario), replacing the kit's deterministic loop
    // there; varied types, paints and spacing. Lorries keep to the verge-side lane. Illustrative only.
    const P_CAR = [0xd9dadb, 0xb5b9be, 0x8b9097, 0x666b72, 0xa3262a, 0x2f5288, 0xe9e7e1, 0x7b2b33, 0xc2b394, 0x46705f];
    const P_HEAVY = [0xe4e4e0, 0xcfd3d6, 0xd6c06a, 0xa6b6c6];
    trafficSim = createStoryTraffic({ ax, halfL, lane1, keep, tex: halos?.material.map ?? poolTex, detail: envDetail, types: [
      { name: "saloon", spec: sedan(), share: 0.4, paints: P_CAR, lanes: [0, 1, 2], vmax: 33 },
      { name: "hatchback", spec: hatch(), share: 0.2, paints: P_CAR, lanes: [0, 1, 2], vmax: 31 },
      { name: "suv", spec: suv(), share: 0.2, paints: P_CAR, lanes: [0, 1, 2], vmax: 32 },
      { name: "van", spec: van(), share: 0.08, paints: P_HEAVY, lanes: [1, 2], vmax: 27 },
      { name: "lorry", spec: lorry(), share: 0.12, paints: P_HEAVY, lanes: [2], vmax: 23 }] });
    world.add(trafficSim.group);
    workZone = createWorkZone({ keep, ax, x9: X9w, lane1, laneW: LW, vergeZ: -laneOffset - 2.5 * LW - (laneOffset - LW / 2) });
    world.add(workZone.group);
  }
  function setPilot(on) {
    if (!envOn || on === pilotOn) return;
    pilotOn = on;
    pilotEnv.group.visible = on; glowG.visible = on; glowR.visible = on; cores.visible = on; aura.visible = on;
    for (const m of lampMeshes) m.visible = !on;
    if (postMesh) postMesh.visible = !on;
    if (markerBody) markerBody.visible = !on;
    if (markMesh?.material.emissive) { markMesh.material.emissive.set(0x34332e); markMesh.material.emissiveIntensity = on ? 1 : 0; }
    trafficSim.group.visible = on; workZone.group.visible = on;
    if (carLights) carLights.visible = !on;                        // the kit's loop and its lights give way to the story traffic
    for (const m of kitZone) m.visible = !on;
    pilotEnv.asphalt.aK.value = on ? 1 : 0;
    if (halos) halos.material.size = on ? 4.6 : 3.3;                // the node halos carry the scene (no lamp halos here)
  }
  /** Node glow colours: the kit's halo colours (installed, lit markers) and, for the story's own node, its LED state. */
  function nodeGlow() {
    const hc = halos?.geometry.attributes.color.array; if (!hc) return;
    const cc = cores.geometry.attributes.color, ac = aura.geometry.attributes.color;
    for (let i = 0; i < nNodes; i++) {
      let r = hc[i * 3], g = hc[i * 3 + 1], b = hc[i * 3 + 2];
      if (i === nodeIdx) { if (ledLev.r) { r = 1; g = 0.16; b = 0.11; } else if (ledLev.a) { r = 0.8; g = 0.52; b = 0.08; } else if (ledLev.w) { r = 0.57; g = 0.56; b = 0.52; } else r = g = b = 0; }
      // CP5B (Director §4): three distinct identities on the pilot corridor (the kit's and the node's own state colours
      // mapped to one palette each): white guidance (neutral, slightly cool), red warning, amber maintenance
      const lum = Math.max(r, g, b);
      if (lum > 0.01) {
        const kind = g < 0.22 * r ? NG.red : r > 1.4 * g ? NG.amber : NG.white, e = Math.min(1, lum / (kind === NG.white ? 0.54 : 0.8));
        r = kind[0] * e; g = kind[1] * e; b = kind[2] * e;
      }
      // close to the lens the wash would flood the frame (the guardrail macros): it falls to a faint local glow
      const d = Math.hypot(camera.position.x - kit.nodeX(corridor.nodes[i].id), camera.position.y - railY, camera.position.z);
      const k = 0.12 + 0.88 * Math.min(1, Math.max(0, (d - 2.5) / 9)), kc = Math.min(1, Math.max(0, (d - 4) / 8));
      glowG.setColorAt(i, gCol.setRGB(r * 0.8 * k, g * 0.8 * k, b * 0.8 * k)); glowR.setColorAt(i, gCol.setRGB(r * 1.45 * k, g * 1.45 * k, b * 1.45 * k));
      cc.setXYZ(i, r * kc, g * kc, b * kc);
      const ka = 0.34 * Math.min(1, Math.max(0, (d - 45) / 50));       // wide views only
      ac.setXYZ(i, r * ka, g * ka, b * ka);
    }
    glowG.instanceColor.needsUpdate = true; glowR.instanceColor.needsUpdate = true; cc.needsUpdate = true; ac.needsUpdate = true;
  }

  // ================================================================ camera, passes
  const camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.05, 900);
  const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = (mat) => { const s = new THREE.Scene(); s.add(new THREE.Mesh(keep(new THREE.PlaneGeometry(2, 2)), mat)); return { s, mat }; };
  const fade = quad(keep(new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.SrcAlphaFactor })));
  const dim = quad(keep(new THREE.MeshBasicMaterial({ color: 0x07090c, transparent: true, depthTest: false, depthWrite: false })));
  // exposure dip (reveal anticipation): scales colour only; alpha stays, so the page under the canvas never shows through
  const darken = quad(keep(new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor })));
  // CP2 studio void (Act III): an opaque graphite field with a soft centre glow, over (or instead of) the corridor
  const voidQ = quad(keep(new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false,
    uniforms: { a: { value: 0 }, cIn: { value: VOID_IN }, cOut: { value: VOID_OUT }, asp: { value: 16 / 9 } },
    vertexShader: "varying vec2 vP; void main(){ vP = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }",
    fragmentShader: "uniform float a, asp; uniform vec3 cIn, cOut; varying vec2 vP; void main(){ float r = length(vec2(vP.x * asp * 0.56, vP.y)); gl_FragColor = vec4(mix(cIn, cOut, smoothstep(0.15, 1.35, r)), a); }" })));

  let S = null, W = journey.stage.clientWidth || 1, H = journey.stage.clientHeight || 1, frames = 0, drawn = 0, destroyed = false, claimed = false, release = null, lost = false;
  const stats = { cpu: [] };
  const tmpP = new THREE.Vector3(), tmpT = new THREE.Vector3(), tmpC = new THREE.Color();
  const probe = new THREE.PerspectiveCamera(40, 1, 0.05, 900);
  let lampsLast = -1;
  const gpu = perfMod?.createGpuTimer?.(renderer.getContext()) ?? null;

  // shifts are in NDC: a positive shift moves the image right (x) or up (y) by that amount
  function extents(cam) {
    const ty = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)), tx = ty * (W / H), s = -cam.shift, sy = -(cam.shiftY || 0);
    const sym = { l: -tx + s * tx, r: tx + s * tx, t: ty + sy * ty, b: -ty + sy * ty };
    const rct = cam.match > 0.0005 ? journey.productRect(1) : null;
    if (!rct) return sym;
    const hy = Math.tan(THREE.MathUtils.degToRad(HERO_CAM.vfov / 2)), hx = hy * HERO_CAM.aspect;
    const m = { l: -hx - (rct.x / rct.w) * 2 * hx, r: -hx + ((W - rct.x) / rct.w) * 2 * hx, t: hy + (rct.y / rct.h) * 2 * hy, b: hy - ((H - rct.y) / rct.h) * 2 * hy };
    const k = cam.match;
    return { l: sym.l + (m.l - sym.l) * k, r: sym.r + (m.r - sym.r) * k, t: sym.t + (m.t - sym.t) * k, b: sym.b + (m.b - sym.b) * k };
  }
  function project(e, near, far) {
    camera.near = near; camera.far = far;
    camera.projectionMatrix.makePerspective(e.l * near, e.r * near, e.t * near, e.b * near, near, far);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  }

  // ---------------------------------------------------------------- CP2: product pose (lift, explode) as a function of u
  let poseKey = "";
  const groupIds = [...(groups?.subsystems?.keys() ?? [])];
  const anchorAcc = new Map(groupIds.map((g) => [g, new THREE.Vector3()])), aTmp = new THREE.Vector3();
  /** Apply the lift and explode of state s (idempotent; nothing is recomputed when they are unchanged). */
  function pose(s) {
    const lift = s.lift ?? 0, ex = s.explode ?? null, rm = svcPart ? s.service?.remove ?? 0 : 0;
    let key = `${lift.toFixed(4)}|${s.kit ? 1 : 0}|${rm.toFixed(4)}`;
    if (ex) for (const g in ex) key += `|${ex[g].toFixed(4)}`;
    if (key === poseKey) return;
    poseKey = key;
    holder.position.copy(restPos).addScaledVector(LIFT, lift);
    for (const p of parts) {
      const k = p.p1 && ex ? ex[p.g] ?? 0 : 0;
      if (p === svcPart && rm > 0) { p.k = -1; p.o.position.copy(p.p0).addScaledVector(svcDir, SERVICE_AMP * rm); continue; }   // CP3 VII.4
      if (k !== p.k) { p.k = k; if (p.p1) p.o.position.lerpVectors(p.p0, p.p1, k); else p.o.position.copy(p.p0); }
    }
    holder.updateMatrixWorld(true);
    Cnow.copy(CLOC).applyMatrix4(holder.matrixWorld);
    pBox.makeEmpty();
    for (const g of groupIds) anchorAcc.get(g).set(0, 0, 0);
    const n = new Map();
    for (const p of parts) {
      if (p.g === "kit" && !s.kit) continue;
      pBox.union(bTmp.copy(p.box).applyMatrix4(p.o.matrixWorld));
      if (p.g && anchorAcc.has(p.g)) { anchorAcc.get(p.g).add(wc(p, aTmp)); n.set(p.g, (n.get(p.g) ?? 0) + 1); }
    }
    if (pBox.isEmpty()) pBox.setFromObject(root);
    setCorners();
    for (const g of groupIds) { const c = n.get(g); if (c) anchors.set(`sub:${g}`, anchorAcc.get(g).clone().divideScalar(c).toArray()); }
    PATHS.forEach((ids, i) => {
      const list = ids.map((id) => partById.get(id)).filter(Boolean), cum = pathLen[i];
      cum.length = 1;
      list.forEach((p, j) => { wc(p, pathPts[i][j]); if (j) cum.push(cum[j - 1] + pathPts[i][j].distanceTo(pathPts[i][j - 1])); });
    });
  }
  const lerp = THREE.MathUtils.lerp, sc = scenarioScales ?? {};
  const blend = (k, sm, ss) => { const d = scales[k] ?? 0; return d + sm * ((sc.monsoon?.[k] ?? d) - d) + ss * ((sc.slipstream?.[k] ?? d) - d); };
  let trafficMul = 1, airMul = 1, lastT = 0, trafT = 0, airT = 0;

  // ---------------------------------------------------------------- narrative state (pure inputs from timeline.at(u))
  function setState(s) {
    S = s;
    pose(s);
    const pil = envOn && !!s.pilot;                                    // CP5A: the pilot-corridor look
    setPilot(pil);
    const lampsK = pil ? 0 : s.lamps;                                  // the pilot corridor is an unlit stretch
    const c = s.camera;
    camera.position.set(...c.position); camera.up.set(0, 1, 0); camera.lookAt(tmpT.set(...c.target)); camera.updateMatrixWorld(true);
    camera.fov = c.fov || 40;
    // night environment
    const f = s.fog;
    world.fog.near = 30 + (2.5 - 30) * f; world.fog.far = 420 + (55 - 420) * f;
    skyMat.uniforms.glow.value = 1 - 0.6 * f;
    if (hemi) { hemi.intensity = 0.55 * (1 - 0.45 * f); hemi.color.set(0x6b7fa3); }
    if (moon) moon.intensity = 0.22;
    poolMat.opacity = 0.5 * lampsK;
    if (halos && lampsK !== lampsLast) { const a = halos.geometry.attributes.color; for (let j = nNodes * 3; j < haloBase.length; j++) a.array[j] = haloBase[j] * lampsK; a.needsUpdate = true; }
    lampsLast = lampsK;
    schemMat.uniforms.opacity.value = 0.62 * s.schematic;
    world.fog.color.copy(SKY_HOR).lerp(HAZE, f); skyMat.uniforms.hor.value.copy(SKY_HOR).lerp(HAZE, f);
    skyMat.uniforms.top.value.copy(SKY_TOP).lerp(HAZE, f * 0.45);              // II.1: the night turns to haze; the world recedes
    // CP2 Act IV: daylight, then the scenario look (overcast and rain for the monsoon preset); illustrative
    const day = s.day ?? 0, sm = s.scen?.monsoon ?? 0, ss = s.scen?.slipstream ?? 0, wetK = s.wet ?? 0;
    if (day > 0) {
      world.fog.near = lerp(world.fog.near, lerp(90, 24, sm), day); world.fog.far = lerp(world.fog.far, lerp(700, 230, sm), day);
      skyMat.uniforms.top.value.lerp(tmpC.copy(DAY_TOP).lerp(WET_TOP, sm), day);
      skyMat.uniforms.hor.value.lerp(tmpC.copy(DAY_HOR).lerp(WET_HOR, sm), day);
      world.fog.color.lerp(tmpC.copy(DAY_HOR).lerp(WET_HOR, sm), day);
    }
    skyMat.uniforms.glow.value *= 1 - day;
    if (hemi) { hemi.intensity = lerp(hemi.intensity, 1.1 - 0.3 * sm, day); hemi.color.lerp(tmpC.set(0xdfe8f2), day); }
    if (moon) { moon.intensity = lerp(0.22, 1.9 * (1 - 0.8 * sm), day); moon.color.set(0x9fb3d6).lerp(tmpC.set(0xfff6e8), day); }
    if (lampHead) lampHead.mat.emissiveIntensity = lampHead.base * (1 - day);
    if (carLights) carLights.material.opacity = 1 - day * (1 - 0.45 * sm);   // by day only the monsoon traffic runs its lights
    for (const g of groundPlanes) g.mat.color.copy(g.base).multiplyScalar(1 - 0.4 * wetK);
    schemMat.uniforms.front.value = -100 + 185 * (s.scan ?? 1);
    beamMat.opacity = 0.42 * (s.beams ?? 0); beams.visible = beamMat.opacity > 0.002;
    wetMat.opacity = 0.5 * wetK; wet.visible = wetMat.opacity > 0.002;
    rainMat.uniforms.opacity.value = 0.38 * (s.rain ?? 0); rain.visible = rainMat.uniforms.opacity.value > 0.002;
    // per-scenario scales (each preset's own values relative to the four presets; equal to CP1 outside Act IV)
    const heatK = blend("heat", sm, ss), airK = blend("air", sm, ss);
    airMul = scales.air > 0 ? airK / scales.air : 1;
    trafficMul = 1 - 0.3 * sm + 0.25 * ss;                                     // illustrative traffic pace (ambient only)
    // energy layers (intensity: timeline weight x normalised calculated value; illustrative)
    const hL = s.heat * (0.45 + 0.55 * heatK) + (s.heat4 ?? 0) * heatK, vL = s.vib * (0.5 + 0.5 * Math.min(1, scales.kinetic * 2.5));
    railFx.uniforms.gspan.value.set(s.u < 3.98 ? 220 : 140, s.u < 3.98 ? 150 : 70);
    railFx.uniforms.heat.value = hL; railFx.uniforms.vib.value = vL;
    const gL = (s.glint ?? 0) * (1 - s.fog * 0.4);
    railFx.uniforms.glint.value = gL;
    bloomMat.opacity = 0.28 * hL * (1 - 0.7 * s.converge);
    airMat.uniforms.opacity.value = s.air * (0.6 + 0.4 * airMul);
    U.conv.value = s.converge;
    convMat.uniforms.level.value = s.converge * (1 - s.key) * Math.max(s.heat, s.vib);
    fxRail.visible = hL + vL + gL > 0.002; bloom.visible = bloomMat.opacity > 0.002;
    air.visible = s.air > 0.002; conv.visible = convMat.uniforms.level.value > 0.002;
    // the reveal (anticipation): convergence, exposure dip, silhouette against a low back light, rim sweep, key + LED.
    // The local reveal light is clamped and falls to a faint level under the key (no bright band on the rail).
    reveal.intensity = 0.32 * s.silhouette * (1 - s.key) + 0.06 * s.key + 0.3 * (s.railLight ?? 0);
    reveal.visible = reveal.intensity > 0.0005;                      // both world light configurations are precompiled
    const bk = s.backdrop ?? 0;
    backMat.opacity = 0.55 * bk; back.visible = bk > 0.002;
    if (back.visible) {                                              // a camera-facing haze disc behind the product
      tmpP.copy(Cnow).sub(camera.position).normalize();
      back.position.copy(Cnow).addScaledVector(tmpP, 2.2); back.quaternion.copy(camera.quaternion);
      back.scale.setScalar(2.6 + camera.position.distanceTo(Cnow) * 0.9);
    }
    // product
    for (const o of layer1) o.visible = s.kit;
    // the hero's studio rig only matters during the handover; idle lights still cost per fragment (measured: product
    // pass 9.7 -> 6.6 ms at II.3, 14.6 -> 9.8 ms at II.4, 1920 x 1080), so they are hidden once at zero. Both light
    // configurations are compiled in the warm-up, so the switch never compiles a shader mid-motion.
    const studioOn = s.studio > 0.0005;
    for (const l of studio) { l.light.intensity = l.base * s.studio; l.light.visible = studioOn; }
    night.intensity = 0.5 * (1 - s.studio) * (1 - 0.85 * s.silhouette) * (1 - 0.6 * s.key) + day * 1.4 * (1 - 0.6 * sm);
    night.color.set(0x9fb3d6).lerp(tmpC.set(0xfff4e2), day);          // by day the same light reads as the sun
    key.intensity = 1.55 * s.key;                                     // softer key; the fill keeps the far side readable
    fill.intensity = 0.55 * s.key;
    // rim from behind-left: a sweep across the cut edges, then a held, controlled rim
    rim.intensity = Math.max(6.5 * s.rimLevel, 1.6 * s.key);         // held rim: the copper fins never clip to white
    rim.position.copy(T).add(tmpP.set(-1.7 + s.rim, 0.34, -0.62));
    prod.environmentIntensity = s.studio + (1 - s.studio) * (0.04 + 0.22 * s.silhouette * s.rimLevel + 0.8 * s.key);
    prod.environmentRotation.set(envBase.x, envBase.y + (s.envTurn ?? 0), envBase.z);
    const led = Math.max(s.studio, s.led);
    // CP3: in Act VI the node's simulated mode chooses the die (white, red, amber); VII.3-VII.4 the maintenance amber;
    // the product's light falls to zero before the VI.1 cut (blackout)
    const bo = 1 - (s.blackout ?? 0), snap = s.ops && ops ? ops(s.ops.scenario)?.at(s.ops.t) ?? null : null;
    ledLev.w = led; ledLev.r = 0; ledLev.a = 0;
    if (snap) { const c = MODE_LED[snap.nodes[nodeId]?.mode] ?? null; ledLev.w = c === "w" ? 1 : 0; if (c && c !== "w") ledLev[c] = 1; }
    else if ((s.ledAmber ?? 0) > 0) { ledLev.a = s.ledAmber; ledLev.w = led * (1 - s.ledAmber); }
    for (const x of ledClones) {
      if (x.ch !== "opt") { x.clone.emissiveIntensity = x.k * ledLev[x.ch] * bo; continue; }
      let best = null, lv = 0;
      for (const ch in x.cols) if (ledLev[ch] > lv) { lv = ledLev[ch]; best = ch; }
      if (best) x.clone.emissive.copy(x.cols[best]);
      x.clone.emissiveIntensity = (x.ks?.[best] ?? x.k) * lv * bo;
    }
    if (bo < 1) { key.intensity *= bo; fill.intensity *= bo; rim.intensity *= bo; night.intensity *= bo; prod.environmentIntensity *= bo; }
    // CP2 Act III: ghosted subsystems (X-ray clones; opacity per group), flows, beam, radio pulse, the studio void
    const gh = s.ghost ?? {};
    for (const [g, list] of ghostByGroup) { const op = 1 - 0.93 * (gh[g] ?? 0); for (const m of list) m.opacity = op; }
    for (const m of ghostMeshes) { const on = (gh[m.g] ?? 0) > 0.001; if (on !== m.on) { m.on = on; m.mesh.material = on ? m.ghost : m.original; } }
    const fl = s.flow ?? {};
    flowLevel[0] = fl.thermal ?? 0; flowLevel[1] = fl.kinetic ?? 0; flowLevel[2] = fl.stored ?? 0;
    flow.visible = flowLevel[0] + flowLevel[1] + flowLevel[2] > 0.002;
    ledBeamMat.uniforms.level.value = s.beam ?? 0; beamGroup.visible = !!ledPart && (s.beam ?? 0) > 0.002;
    const sig = s.signal ?? 0;
    for (const r of rings) r.visible = !!antPart && sig > 0.002;
    voidQ.mat.uniforms.a.value = s.void ?? 0;
    // ---- CP3: blue hour, the corridor's nodes and TMC looks, service highlights, the illustrative massing
    const bl = s.blue ?? 0;
    if (bl > 0) {
      skyMat.uniforms.top.value.lerp(BLUE_TOP, bl); skyMat.uniforms.hor.value.lerp(BLUE_HOR, bl); world.fog.color.lerp(BLUE_HOR, bl);
      skyMat.uniforms.glow.value = lerp(skyMat.uniforms.glow.value, 0.08, bl);   // no warm street-light haze over the vision
      world.fog.near = lerp(world.fog.near, 110, bl); world.fog.far = lerp(world.fog.far, 760, bl);   // the aerial reads to the horizon
      if (hemi) { hemi.intensity = lerp(hemi.intensity, 0.85, bl); hemi.color.lerp(tmpC.set(0x8da2c8), bl); }
      if (moon) moon.intensity = lerp(moon.intensity, 0.45, bl);
    }
    if (pil) {                                                         // CP5A: moonlight that reads the scenery's forms
      const nk = 1 - day;
      if (hemi) hemi.intensity *= 1 + 0.08 * nk;
      if (moon) moon.intensity += 0.2 * nk;
      // a faint sky glow at the horizon so the ridges and the canopy read as silhouettes (no street lighting implied)
      skyMat.uniforms.hor.value.lerp(tmpC.set(0x223044), 0.55 * nk); world.fog.color.lerp(tmpC, 0.35 * nk);
      skyMat.uniforms.glow.value *= 1 + 0.8 * nk;
      pilotEnv.setLook({ day, blue: bl });
    }
    applyNodes(s, snap);
    if (pil) nodeGlow();
    applyVehicles(s);
    if (trafficSim && pil) {                                           // CP5B: the scenario's constraints for the story traffic
      tCtrl = trafficCtrl(s);
      if (lastTrafU == null || Math.abs(s.u - lastTrafU) > 1.2) trafficSim.settle(tCtrl);   // a jump (deep link, chapter skip), not a fast scroll
      lastTrafU = s.u;
      trafficSim.setLook({ day });
      workZone.set(s.u);
    } else lastTrafU = null;
    const sv = s.service ?? {};
    for (const r of hlRecs) {
      const lv = r.which === 0 ? Math.max(sv.old ?? 0, sv.fresh ?? 0) : sv.seal ?? 0;
      if (lv > 0.002) {
        r.clone.emissive.copy(r.which === 0 ? ((sv.fresh ?? 0) > (sv.old ?? 0) ? HL_NEW : HL_OLD) : HL_SEAL); r.clone.emissiveIntensity = 0.85 * lv * bo;
        if (r.mesh.material !== r.clone) r.mesh.material = r.clone; r.on = true;
      } else if (r.on) { const g = ghostOf.get(r.mesh); r.mesh.material = g && g.on ? g.ghost : r.original; r.on = false; }
    }
    const tk = s.town ?? 0;
    if (tk !== townK) {
      townK = tk; town.visible = tk > 0.002;
      if (town.visible) { townBase.forEach(([x, z, w, h, d], i) => { m4.compose(v3a.set(x, 0, z), qI, tmpP.set(w, h * tk, d)); town.setMatrixAt(i, m4); }); town.instanceMatrix.needsUpdate = true; }
      pilotEnv?.setTown(tk, townBase.map(([x, z, w, , d]) => [x, z, w, d]));   // CP5B: planting gives way to the buildings
    }
    updateLayers(lastT);
  }
  // CP3 (Act V-VIII): corridor nodes. Installed nodes (deployment order; the story's own node is the product itself,
  // never a marker), their looks (Act VI: the TMC view's looksFor() over the simulator's snapshot; otherwise normal
  // white at night, standby by day), the work zone from the snapshot's maintenance flags, the scenario vehicles
  // (vehiclesFor), status pins, vehicle proxies and the gateway. Recomputed only when its inputs change.
  const ledLev = { w: 0, r: 0, a: 0 }, qI = new THREE.Quaternion(), NO_EVENTS = Object.freeze({});
  const nodeIds = corridor.nodes.map((n) => n.id), order = deployOrder ?? nodeIds;
  let nodesShown = 0, nodesKey = null, maintKey = "", trafficEv = NO_EVENTS, baseEv = NO_EVENTS, lastSnap = null, unitX = null, laneKey = "none";
  function applyNodes(s, snap) {
    const n = s.nodes ?? 0;
    if (n !== nodesShown) { order.forEach((id, i) => { if (id !== nodeId) kit.setMarkerVisible(id, i < n); }); nodesShown = n; }
    for (const o of tmcPins) o.visible = !!s.pins;
    for (const b of bodies) b.visible = !pilotOn && !!s.bodies;      // CP5B: on the pilot corridor the story traffic draws the vehicles
    if (gatewayObj) gatewayObj.visible = !!s.gateway;
    const k = snap ?? ((s.day ?? 0) > 0.5 ? "off" : "white");
    if (n > 0 && k !== nodesKey) {
      nodesKey = k;
      kit.setNodeLooks(snap ? looksFor(snap, glyphKind) : nodeIds.map((id) => ({ id, led: k, pin: k, ring: null })), null);
    }
    if (snap !== lastSnap) {
      lastSnap = snap;
      // CP4: the cones and board mark the work zone itself (the run's node); the crew's other activated nodes show amber
      const wz = snap ? ops(s.ops.scenario)?.node ?? null : null;
      const maint = snap ? nodeIds.filter((id) => snap.nodes[id]?.maintenance && id === wz).join(",") : "";
      if (maint !== maintKey) { maintKey = maint; kit.setMaintenance(maint ? maint.split(",") : []); }
      baseEv = snap ? vehiclesFor(snap, ops(s.ops.scenario).onSceneMs) : NO_EVENTS;
    }
  }
  /**
   * CP4: the scripted vehicles replace the kit's box proxies for the scenario's own vehicles (stopped vehicle, response
   * unit); lane-1 traffic keeps clear of the incident vehicle. The response unit follows the simulator's own dispatch
   * progress (vehiclesFor). The gateway pulse marks the transmission to the TMC.
   */
  function applyVehicles(s) {
    const c = s.car;
    if (baseEv.responder) unitX = kit.nodeX(baseEv.responder.node);
    VEH.place(VEH.all.car, c);
    VEH.place(VEH.all.crew, s.crew);
    const k = Math.min(1, Math.max(0, baseEv.responder?.k ?? 1)), away = s.unitAway ?? 0;
    const unitOn = unitX != null && s.ops?.scenario === "impact" && (!!baseEv.responder || (away > 0 && away < 1));
    VEH.place(VEH.all.unit, unitOn ? { x: unitX - ax * (15 + (1 - k) * 220) + ax * 160 * away, z: -1.35, yaw: 0, vis: true, hazard: true } : null);
    if (!unitOn && !baseEv.responder && s.ops?.scenario !== "impact") unitX = null;
    // lane 1: clear around the scripted vehicle, or closed upstream of the scene in the drivers' views (x: its end)
    const lc = s.laneClosed, cl = lc != null ? (ax > 0 ? { from: -1e4, to: lc } : { from: lc, to: 1e4 }) : c?.vis ? c.x : s.crew?.vis ? s.crew.x : null;
    const none = cl == null && baseEv === NO_EVENTS;
    const key = none ? "none" : cl == null ? "" : typeof cl === "number" ? cl.toFixed(2) : `${cl.from}|${cl.to}`;
    if (key !== laneKey) {
      laneKey = key;
      trafficEv = none ? NO_EVENTS : { stopped: null, responder: null, clearLane1: cl };   // the kit's own proxies stay hidden
      kit.setTraffic(trafT, trafficEv);
    }
    const gp = s.gwPulse ?? 0;
    gwPulse.visible = !!gatewayObj && gp > 0.002;
    if (gwPulse.visible) { gatewayObj.getWorldPosition(gwPulse.position); gwPulse.position.y += 2 + 6 * gp; gwPulse.scale.setScalar(4 + 10 * gp); gwPulse.material.opacity = Math.sin(Math.PI * gp) * 0.9; }
  }
  /**
   * CP5B (Director §3): the scenario as constraints on the ordinary traffic (story traffic, traffic.js), in world x.
   * Incident: the stopped vehicle (and the response unit once on scene) obstruct lane 0, so traffic merges before them
   * and never passes through; reduced speed and longer headways near the scene, then over the warned stretch upstream
   * once the warning has travelled; restored progressively after clearance. Planned works: lane 0 closed at N-009 for
   * the work zone's window (the cone taper), reduced speed on the approach. The camera's own "driver" in the drivers'
   * views is an obstacle in lane 0. People manage the traffic: nothing here is HYPRN-67 controlling a vehicle or lane.
   */
  const r01 = (u, a, b) => Math.min(1, Math.max(0, (u - a) / (b - a)));
  function trafficCtrl(s) {
    const u = s.u, obs = [], cls = [], zones = [], yields = [];
    const edge0 = lane1 + LW / 2, intrudes = (z, hw) => z - hw < edge0;
    const c = s.car;
    if (c?.vis) {
      if (u >= 28.4 && u < 34.98) cls.push({ lane: 0, x0: c.x - 3 * ax, x1: c.x + 4 * ax });   // stopped (CAR path)
      else if (intrudes(c.z, 0.95)) { obs.push({ id: "car", x: c.x, len: 4.6, lanes: [0] }); yields.push({ lane: 0, x0: c.x, x1: c.x + 70 * ax }); }
    }
    const un = VEH.all.unit;
    if (un.on) {
      const x = un.g.position.x, parked = (baseEv.responder?.k ?? 1) >= 0.999 && !(s.unitAway > 0);
      if (parked) cls.push({ lane: 0, x0: x - 7 * ax, x1: x + 3 * ax }); else obs.push({ id: "unit", x, len: 5, lanes: [0] });
    }
    const cr = s.crew, inZone = u > WORK.on && u < WORK.off;
    if (cr?.vis && intrudes(cr.z, 1) && !(inZone && Math.abs((cr.x - X9w) * ax - (WORK.taper + WORK.exit) / 2) < (WORK.exit - WORK.taper) / 2)) obs.push({ id: "crew", x: cr.x, len: 5.4, lanes: [0] });
    if (inZone) cls.push({ lane: 0, x0: X9w + WORK.taper * ax, x1: X9w + WORK.exit * ax });
    const kI = r01(u, 28.2, 28.7) * (1 - r01(u, 35.3, 35.95)), kW = r01(u, 29.15, 29.9) * (1 - r01(u, 35.3, 36.0));
    const kZ = r01(u, 35.75, 36.2) * (1 - r01(u, 39.3, 39.9));
    zones.push({ x0: nx - 90 * ax, x1: nx + 25 * ax, v: 11.6, T: 2.3, k: kI }, { x0: nx - 300 * ax, x1: nx - 90 * ax, v: 16.5, T: 2.0, k: kW },
      { x0: X9w - 236 * ax, x1: X9w + 30 * ax, v: 16.5, T: 1.9, k: kZ });
    const cp = camera.position;
    if (cp.y < 1.7 && Math.abs(cp.z - lane1) < 1.2) obs.push({ id: "ego", x: cp.x, len: 4.5, lanes: [0] });
    return { obs, cls, zones, yields, farK: 0.6 * kI };
  }
  /** Ambient-driven positions of the CP2 layers (only those on screen). t: ambient time (ms). */
  function updateLayers(t) {
    if (!S) return;
    const cp = camera.position;
    const st = pilotOn && trafficSim, LA = st ? trafficSim.lights.arr : lightArr, NC = st ? Math.min(nCar, trafficSim.lights.n) : nCar;
    if (beams.visible) {                                              // headlight pools ahead of each vehicle
      for (let i = 0; i < nCar; i++) {
        if (i >= NC) { beams.setMatrixAt(i, zero); continue; }
        const o = i * 6, dir = Math.sign(LA[o] - LA[o + 3]) || 1;
        m4.compose(v3a.set(LA[o] + dir * 7, 0.03, LA[o + 2]), flat, tmpP.set(13, 4.5, 1)); beams.setMatrixAt(i, m4);
      }
      beams.instanceMatrix.needsUpdate = true;
    }
    if (wet.visible) {                                                // every light reflected toward the viewer
      for (let i = 0; i < nCar * 2; i++) {
        if (i >= NC * 2) { wet.setMatrixAt(i, zero); continue; }
        const o = i * 3, x = LA[o], z = LA[o + 2];
        const dx = cp.x - x, dz = cp.z - z, d = Math.hypot(dx, dz) || 1;
        q2.setFromAxisAngle(yAxis, Math.atan2(dx, dz)).multiply(flat);
        m4.compose(v3a.set(x + (dx / d) * 2.6, 0.025, z + (dz / d) * 2.6), q2, tmpP.set(0.55, 5.6, 1)); wet.setMatrixAt(i, m4);
      }
      wet.instanceMatrix.needsUpdate = true;
    }
    if (rain.visible) {                                               // falling streaks around the subject
      const [cx, cy, cz] = S.camera.target;
      for (let i = 0; i < NR; i++) {
        const [a, b, c, v] = rainSeed[i], o = i * 6;
        const x = cx + (a - 0.5) * RAIN_BOX[0], z = cz + (c - 0.5) * RAIN_BOX[2];
        const y = cy - 1.2 + RAIN_BOX[1] * (1 - (((b + (t * v) / 540) % 1) + 1) % 1);
        rainPos[o] = x; rainPos[o + 1] = y; rainPos[o + 2] = z; rainPos[o + 3] = x + 0.06; rainPos[o + 4] = y + 0.34; rainPos[o + 5] = z;
      }
      rainGeo.attributes.position.needsUpdate = true;
    }
    if (flow.visible) {                                               // particles along the part-centre paths
      flowMat.uniforms.pr.value = (renderer.getPixelRatio() * H) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));   // px per m at 1 m
      for (let i = 0; i < NF; i++) {
        const f = fSeed[i], pts = pathPts[f.path], cum = pathLen[f.path], L = cum[cum.length - 1], lv = flowLevel[f.path], o = i * 3;
        if (pts.length < 2 || !(L > 0) || lv <= 0) { fCol[o] = fCol[o + 1] = fCol[o + 2] = 0; continue; }
        const s = (((f.s + t * 0.00021 * f.v) % 1) + 1) % 1, d = s * L;
        let j = 1; while (j < cum.length - 1 && d > cum[j]) j++;
        const k = (d - cum[j - 1]) / ((cum[j] - cum[j - 1]) || 1), A = pts[j - 1], B = pts[j];
        fPos[o] = A.x + (B.x - A.x) * k + f.j[0] * 0.008; fPos[o + 1] = A.y + (B.y - A.y) * k + f.j[1] * 0.008; fPos[o + 2] = A.z + (B.z - A.z) * k + f.j[2] * 0.008;
        const e = lv * Math.min(1, s * 8, (1 - s) * 8), col = flowColour[f.path];
        fCol[o] = col.r * e; fCol[o + 1] = col.g * e; fCol[o + 2] = col.b * e;
      }
      flowGeo.attributes.position.needsUpdate = true; flowGeo.attributes.color.needsUpdate = true;
    }
    if (rings[0].visible) {                                            // radio pulse: rings expanding from the antenna
      wc(antPart, v3a);
      rings.forEach((r, k) => {
        const ph = (((t / 1700 + k / 3) % 1) + 1) % 1;
        r.position.copy(v3a); r.quaternion.copy(camera.quaternion); r.scale.setScalar(0.012 + ph * 0.11);
        r.material.opacity = (S.signal ?? 0) * Math.pow(1 - ph, 1.5) * 0.85;
      });
    }
  }
  /** Ambient life (never narrative): traffic, shimmer, streaks, ripples. */
  function setAmbient(t) {
    // CP2: traffic and airflow run on their own integrated clocks, so a scenario's pace changes without a jump
    const dt = Math.min(100, Math.max(0, t - lastT)); lastT = t;
    if (t === 0) { trafT = 0; airT = 0; } else { trafT += dt * trafficMul; airT += dt * airMul; }
    if (pilotOn && trafficSim) {                                      // CP5B: the story traffic on its own ambient clock
      if (t === 0) { trafficSim.reset(); trafficSim.settle(tCtrl); } else trafficSim.update((dt / 1000) * trafficMul, tCtrl, t);
    } else kit.setTraffic(trafT, trafficEv);                          // CP3: the simulated scenario's vehicles (Act VI)
    VEH.blink(t);                                                     // CP4: hazards and beacons of the scripted vehicles
    U.time.value = t;
    updateLayers(t);
    if (!air.visible && t !== 0) return;                              // streak geometry only while the air layer shows
    const span = 90, cp = camera.position;
    for (let i = 0; i < NA; i++) {                                    // no allocation per frame (CP1 refinement)
      const k = streaks[i], o = i * 6;
      const d = ((((k.x0 + (k.v * airT) / 1000) % span) + span) % span) - span / 2;
      const x = nx + d * ax, edge = Math.min(1, (span / 2 - Math.abs(d)) / 10);
      airPos[o] = x; airPos[o + 1] = k.y; airPos[o + 2] = k.z; airPos[o + 3] = x - k.len * ax; airPos[o + 4] = k.y; airPos[o + 5] = k.z;
      // presentation only: streaks fade near the lens, so none crosses the frame at close range
      const near = Math.min(1, Math.max(0, (Math.hypot(x - cp.x, k.y - cp.y, k.z - cp.z) - 1.2) / 3));
      const m = 0.55 * edge * near;
      airCol[o] = C_AIR.r * m; airCol[o + 1] = C_AIR.g * m; airCol[o + 2] = C_AIR.b * m;
    }
    airGeo.attributes.position.needsUpdate = true; airGeo.attributes.color.needsUpdate = true;
  }
  /** Map the occupied text rects (client CSS px) to drawing-buffer px for the overlay mask. */
  function updateMask(r) {
    const dpr = r.getPixelRatio(), n = Math.min(4, maskRects.length);
    MU.mN.value = n;
    for (let i = 0; i < n; i++) {
      const m = maskRects[i];
      MU.mR.value[i].set((m.x0 - maskOrigin.x) * dpr, (H - (m.y1 - maskOrigin.y)) * dpr, (m.x1 - maskOrigin.x) * dpr, (H - (m.y0 - maskOrigin.y)) * dpr);
    }
    MU.mF.value = 14 * dpr;
  }

  // CP2 (measured): a depth pre-pass for the product. In the Act III close-ups the double-sided enclosure and its interior
  // overlap many times per pixel, and every layer was shaded (product pass 19-24 ms at 1366 Balanced, 7 ms at II.4).
  // Opaque meshes write depth first (colour off, pushed back by a polygon offset so the lit pass still passes LessEqual),
  // then the lit pass shades each visible pixel once: 24.0 -> 10.9 ms (III.3), 7.2 -> 3.2 ms (II.4). Ghosted (X-ray),
  // glass and overlay meshes are transparent and excluded per frame. Pixels only: same image, materials untouched.
  // Only within 1 m of the product (II.4, Act III, III.8): in the wide shots the product is small and the second
  // submission cost more than it saved (A/B on the CP1 sweep: product pass 0.4 -> 3.3 ms, stage CPU +2 ms).
  const PRE = 1;                                                       // camera layer used only by the pre-pass
  const PRE_DIST = 1;                                                  // m, camera to product centre
  const depthOnly = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  const preMeshes = [];
  prod.traverse((o) => { if (o.isMesh) preMeshes.push(o); });
  function drawProduct(r, close) {
    if (!close) { r.render(prod, camera); return; }
    for (const m of preMeshes) { const mt = m.material; if (!mt.transparent && mt.colorWrite !== false && mt.depthWrite !== false) m.layers.enable(PRE); else m.layers.disable(PRE); }
    const mask = camera.layers.mask;
    camera.layers.set(PRE); prod.overrideMaterial = depthOnly; r.render(prod, camera);
    prod.overrideMaterial = null; camera.layers.mask = mask;
    r.render(prod, camera);
  }

  function render(r, size) {
    if (destroyed || !S) return;
    const t0 = performance.now();
    W = size.w; H = size.h;
    r.setRenderTarget(null); r.setScissorTest(false); r.setViewport(0, 0, W, H); r.clear(true, true, true);
    updateMask(r);
    const e = extents(S.camera);
    gpu?.poll();
    const vd = S.void ?? 0;
    if (S.corridor > 0.002 && vd < 0.998) {                          // the studio void (CP2) covers the corridor entirely
      project(e, 0.05, 900);
      gpu?.begin("world"); r.render(world, camera); gpu?.end();
      if (S.corridor < 0.998) { fade.mat.opacity = S.corridor; r.render(fade.s, ortho); }   // handover: colour and alpha
      const dip = S.dip ?? 0;
      if (dip > 0.002) { darken.mat.opacity = 1 - 0.85 * dip; r.render(darken.s, ortho); }   // reveal: colour only
      if (S.schematic > 0.002) { gpu?.begin("schematic"); dim.mat.opacity = 0.8 * S.schematic; r.render(dim.s, ortho); r.render(schematicScene, camera); gpu?.end(); }
    }
    if (vd > 0.002) { voidQ.mat.uniforms.asp.value = W / H; r.render(voidQ.s, ortho); }
    const dist = camera.position.distanceTo(Cnow);
    if (dist < 1.6) { r.clearDepth(); project(e, 0.004, 40); } else project(e, 0.05, 900);
    gpu?.begin("product"); drawProduct(r, dist < PRE_DIST); gpu?.end();
    frames++; drawn++;
    stats.cpu.push(performance.now() - t0); if (stats.cpu.length > 240) stats.cpu.shift();
  }

  // ---------------------------------------------------------------- renderer view (claim on the shared host)
  const el = journey.stage.closest("[data-journey]");
  const view = {
    id: "story",
    container: journey.stage,
    mount(canvas) { canvas.className = "story__live"; const road = journey.stage.querySelector(".stage__road"); road ? road.after(canvas) : journey.stage.prepend(canvas); },
    render,
    onLost() { lost = true; el.removeAttribute("data-story-live"); },
    onRestored() { lost = false; prod.environment = env.refresh(host.stats().restores); if (claimed) el.setAttribute("data-story-live", ""); },
    // revoked by a section view (Explorer, TMC): give the claim up entirely, so the story never returns on top of it
    onRevoke() { claimed = false; el.removeAttribute("data-story-live"); const r = release; release = null; queueMicrotask(() => r?.()); },
    onGrant() { claimed = true; if (!lost) el.setAttribute("data-story-live", ""); }
  };
  // shader warm-up off the scroll path
  // (the overlay layers and the fade/dim quads are compiled here too, so their first use never stalls a frame)
  setAmbient(0);
  camera.position.copy(heroPos); camera.lookAt(heroTgt); camera.updateMatrixWorld(true);
  const vis = [fxRail, bloom, air, conv, back, beams, wet, rain, flow, beamGroup, ...rings, town, ...tmcPins, ...bodies, ...(gatewayObj ? [gatewayObj] : []), ...VEH.groups, gwPulse].map((o) => [o, o.visible]);
  for (const [o] of vis) o.visible = true;
  for (const r of hlRecs) r.mesh.material = r.clone;               // CP3: the service highlights
  renderer.compile(world, camera); renderer.compile(prod, camera); renderer.compile(schematicScene, camera);
  for (const r of hlRecs) r.mesh.material = r.original;
  for (const l of studio) l.light.visible = false;
  renderer.compile(prod, camera);                                   // the product without the studio rig (u > handover)
  for (const m of ghostMeshes) m.mesh.material = m.ghost;           // CP2: the ghosted (X-ray) subsystems
  renderer.compile(prod, camera);
  for (const m of ghostMeshes) m.mesh.material = m.original;
  for (const l of studio) l.light.visible = true;
  renderer.compile(voidQ.s, ortho);
  reveal.visible = false; renderer.compile(world, camera); reveal.visible = true;   // the world without the reveal light
  renderer.compile(fade.s, ortho); renderer.compile(dim.s, ortho); renderer.compile(darken.s, ortho);
  { const probe = new THREE.Mesh(new THREE.PlaneGeometry(0.001, 0.001), depthOnly); prod.add(probe); renderer.compile(prod, camera); prod.remove(probe); probe.geometry.dispose(); }   // the pre-pass shader
  for (const [o, v] of vis) o.visible = v;
  if (envOn) {                                                      // CP5A: the pilot look (traffic material, scenery, glows)
    setPilot(true); for (const v of VEH.groups) v.visible = true; for (const b of bodies) b.visible = true;
    renderer.compile(world, camera);
    setPilot(false); for (const [o, v] of vis) o.visible = v;
  }

  const api = {
    host,
    match:{ position: heroPos.toArray(), target: heroTgt.toArray() },
    centre: C.toArray(), nodeX: nx, axis: ax, xOf: (id) => kit.nodeX(id),
    /** CP3: the corridor kit's own camera arrangements for the timeline (TMC overview, CAM-02 CCTV). */
    poses: Object.fromEntries([["overview", kit.cameraPose("overview")], ["cctv2", kit.cameraPose("cctv", { camera: "CAM-02" })]]
      .map(([k, p]) => [k, { position: p.position.toArray(), target: p.target.toArray(), fov: p.fov }])),
    setState, setAmbient,
    /** CP2: apply a state's product pose (lift, explode) before framing (the director calls it ahead of setState). */
    pose,
    /** CP2: a product-local point (glTF m) in world space, on the holder at rest or lifted (timeline camera keys). */
    local(p, lifted = false) {
      const m = m4.compose(tmpP.copy(restPos).addScaledVector(LIFT, lifted ? 1 : 0), holder.quaternion, one);
      return tmpT.set(p[0], p[1], p[2]).applyMatrix4(m).toArray();
    },
    /** CP2: the world point an annotation follows: site, barrier, ops (I.3) or sub:<catalogue subsystem id> (III.4). */
    anchor(name) {
      const i = ["site", "barrier", "ops"].indexOf(name);
      if (i >= 0) return api.markerPoints[i];
      // CP5B Act VII pathway: the node, the rail beside it, the deployed corridor, the gateway mast, N-009, the road
      if (name === "path:gateway") { if (!gatewayObj) return null; const g = gatewayObj.getWorldPosition(aTmp); return [g.x, g.y + 5.4, g.z]; }
      if (name === "path:node" || name === "path:rail") {                  // on the product itself: its top, and its road-side face
        const c = pBox.getCenter(aTmp);
        return name === "path:node" ? [c.x - 0.04 * ax, pBox.max.y, c.z] : [c.x + 0.15 * ax, pBox.min.y + 0.01, pBox.min.z];
      }
      const pa = { "path:corridor": [nx + 12 * ax, 0.104, lane1 - 1.5 * LW],
        "path:n9": [X9w, railY + 0.104, -0.104], "path:road": [nx + 14 * ax, 1.2, lane1 - LW] }[name];
      return pa ?? anchors.get(name) ?? null;
    },
    /** Occupied text rects (client CSS px, compose.mask()) for the overlay mask. */
    setMask(rects) {
      maskRects = rects ?? [];
      const b = journey.stage.getBoundingClientRect(); maskOrigin = { x: b.left, y: b.top };
    },
    /**
     * The product's projected box in NDC ({ l, r, b, t }) for a camera state at zero composition shift (and no hero
     * match): the input to compose.solve. Uses a probe camera; the stage's own camera is untouched.
     */
    subjectNdc(cam) {
      probe.position.set(...cam.position); probe.up.set(0, 1, 0); probe.lookAt(tmpT.set(...cam.target));
      probe.fov = cam.fov || 40; probe.aspect = W / H; probe.near = 0.004; probe.far = 900; probe.updateProjectionMatrix(); probe.updateMatrixWorld(true);
      let l = Infinity, r = -Infinity, b = Infinity, t = -Infinity;
      for (const c of corners) { const v = tmpP.copy(c).project(probe); if (v.z > 1) continue; l = Math.min(l, v.x); r = Math.max(r, v.x); b = Math.min(b, v.y); t = Math.max(t, v.y); }
      return l === Infinity ? null : { l, r, b, t };
    },
    /** Development aid: per-pass GPU time where the browser exposes a timer (?dev=perf). */
    gpuTimes: ({ reset = false } = {}) => { const r = gpu?.report() ?? null; if (reset) gpu?.reset?.(); return r; },
    /** Take the shared canvas (idempotent). */
    claim() { if (claimed || destroyed) return; claimed = true; release = host.claim(view); if (host.owner === "story" && !lost) el.setAttribute("data-story-live", ""); },
    /** Give the canvas back (the hero's base claim returns). */
    unclaim() { if (!release) return; claimed = false; el.removeAttribute("data-story-live"); const r = release; release = null; r(); },
    get claimed() { return claimed && host.owner === "story"; },
    /** Screen positions (stage pixels) of world points, for DOM markers. */
    toScreen(pts) {
      if (!S) return pts.map(() => null);
      project(extents(S.camera), 0.05, 900);
      return pts.map((p) => { const v = tmpP.set(...p).project(camera); return v.z > 1 ? null : { x: (v.x + 1) / 2 * W, y: (1 - v.y) / 2 * H }; });
    },
    // conceptual "?" markers (I.3): the road surface, the barrier, and the corridor's operation (above the node)
    markerPoints: [[nx - 20 * ax, 0.15, lane1 - 2.2], [nx - 9 * ax, railY + 0.22, -0.1], [nx + 6 * ax, railY + 2.4, -0.1]],
    stats: () => { const c = [...stats.cpu].sort((a, b) => a - b); return { frames, drawn, cpuMedian: c[c.length >> 1] ?? null, cpuP95: c[Math.floor(c.length * 0.95)] ?? null, claimed: !!release, counts: kit.counts() }; },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      if (release) { const r = release; release = null; r(); }
      el.removeAttribute("data-story-live");
      for (const x of ledClones) { x.mesh.material = x.original; x.clone.dispose(); }
      for (const m of ghostMeshes) m.mesh.material = m.original;
      for (const r of hlRecs) { r.mesh.material = r.original; r.clone.dispose(); }
      for (const c of ghostCache.values()) c.dispose();
      for (const p of parts) p.o.position.copy(p.p0);
      for (const r of rings) r.material.dispose();
      depthOnly.dispose();
      holder.remove(root);
      kit.dispose();
      for (const o of owned) o.dispose?.();
      gpu?.dispose();
      env?.release(); env = null;
      model.release();
    }
  };
  // Inspection handles: a development aid only (?dev=stage or the test harness); absent in normal and presentation use
  if (dev) api.debug = { world, prod, reveal, railFx, bloomMat, backMat, key, fill, rim, night, camera, MU, fade, dim, halos, pools: poolMat,
    parts, ghostMeshes, holder, restPos, voidQ, flow, beamGroup, rings, rain, wet, beams, bodies, pilotEnv, glowG, glowR, get pilot() { return pilotOn; }, trafficSim, workZone, get trafficCtrl() { return tCtrl; },
    get box() { return pBox.clone(); }, get state() { return S; } };
  return api;
}
