// Product Explorer 3D view (M4 CP1). Draws the frozen GLB on the site-level shared renderer (host.js).
//
// - Read-only asset: the view clones gltf.scene (geometry and materials shared with any other view),
//   moves and hides only its own clone, and never edits a shared material: highlight, X-ray, ghost and
//   LED looks are per-view material clones, disposed with the view.
// - Explode follows the registry vectors (userData.explode_vector_gltf_m, glTF metres, world axes) and
//   restores the exact assembled positions. Camera and explode moves are interruptible tweens; instant
//   under reduced motion. Rendering is on demand (host.invalidate / renderNow), no continuous loop.
// - Ownership: show() claims the shared canvas, hide() releases it (the hero takes it back). The view
//   keeps its model while hidden; the section decides when to destroy() it (retention policy).
// - Orbit controls are connected only while the viewer is engaged, so page scrolling and touch panning
//   are never captured otherwise.
// - LED states are illustrative (colours from visual_materials_M1b.json led_states), not photometric.

import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { acquireEnvironment } from "./environment.js";

// Camera presets, glTF frame in metres (front face +Z, up +Y). From the approved M1b preview, plus rear.
export const VIEWS = Object.freeze({
  overview: { pos: [0.216, 0.137, 0.404], tgt: [0.06, 0.045, 0.02], label: "Overview" },   // M1b "hero" direction, 0.8 x distance
  front:    { pos: [0.06, 0.045, 0.46], tgt: [0.06, 0.045, 0.02], label: "Front" },
  pod:      { pos: [0.366, 0.060, 0.120], tgt: [0.112, 0.045, 0.024], label: "Optical pod" },   // M1b "pod" direction, 1.35 x distance
  rear:     { pos: [0.24, 0.12, -0.40], tgt: [0.06, 0.045, 0.0], label: "Rear and mounting" },
  top:      { pos: [0.10, 0.40, 0.25], tgt: [0.06, 0.045, 0.02], label: "Top" },
  exploded: { pos: [0.50, 0.22, 0.30], tgt: [0.06, 0.045, 0.055], label: "Exploded" }
});
const FOV = 24;

// Inspection rig (R10), Explorer scene only (the hero keeps its approved rig): key, broad fill, back and rim
// lights from the M1b preview directions, re-balanced so the dark anodised shell, the electronics and the
// optical bank read clearly, plus a soft hemisphere fill. Visualisation lighting, not a photometric match.
const RIG = [
  { d: [-0.30, 0.42, 0.40], i: 2.1, c: 0xffffff },       // key, upper front left
  { d: [0.45, 0.12, 0.50], i: 0.9, c: 0xf6f8fb },        // fill, front right
  { d: [0.30, 0.32, -0.40], i: 1.3, c: 0xf3f6fa },       // back
  { d: [-0.45, 0.25, -0.35], i: 1.1, c: 0xe8eef6 },      // rim, upper rear left: separates the silhouette from the background
  { d: [0.04, -0.40, 0.30], i: 0.35, c: 0xffffff }       // low front fill: lifts the underside and internal parts
];
const HEMI = { sky: 0xdfe6ee, ground: 0x15171b, i: 0.55 };
const ENV_INTENSITY = 1.2;

const LEDS = { normal_white: ["H67-O-LED-03", "LED_WHITE"], maintenance_amber: ["H67-O-LED-02", "LED_AMBER"], emergency_red: ["H67-O-LED-01", "LED_RED"] };
// Die emissive intensity per state, from the approved M1b preview (runtime-tuned, illustrative); optic tint lower.
const DIE_INTENSITY = { normal_white: 2.2, maintenance_amber: 1.5, emergency_red: 1.5 };
const OPTIC_INTENSITY = 0.8;
export const LED_STATES = Object.freeze(["off", "normal_white", "maintenance_amber", "emergency_red"]);
const TIRS = ["H67-O-TIR-01", "H67-O-TIR-02", "H67-O-TIR-03"];
const XRAY_IDS = new Set(["H67-S-SHELL-01", "H67-O-POD-01", "H67-C-WIN-01", "H67-O-LENS-01", "H67-I-GASK-01"]);
const HIGHLIGHT = new THREE.Color(0xcd8a50);
const XRAY_TINT = new THREE.Color(0x9fb4c8);
const DUR_CAM = 700, DUR_EXPLODE = 800;
const easeInOut = (k) => (k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2);

/**
 * Build the Explorer view (model loaded, not yet on screen). Rejects on abort or load error.
 * deps: { host, container, ids, acquireModel, getData, variant, signal, reducedMotion(), onChange(evt) }
 */
export async function createExplorerView({ host, container, ids, acquireModel, getData, variant = "balanced", signal,
  reducedMotion = () => false, onChange = () => {}, viewId = "explorer" }) {   // viewId: claim id (M6 CP3 Lifecycle reuses this view)
  const scene = new THREE.Scene();
  for (const l of RIG) { const light = new THREE.DirectionalLight(l.c, l.i); light.position.set(...l.d); scene.add(light); }
  scene.add(new THREE.HemisphereLight(HEMI.sky, HEMI.ground, HEMI.i));
  scene.environmentIntensity = ENV_INTENSITY;
  const camera = new THREE.PerspectiveCamera(FOV, 16 / 10, 0.005, 10);
  camera.position.set(...VIEWS.overview.pos);
  const controls = new OrbitControls(camera);                   // not connected until engaged
  controls.target.set(...VIEWS.overview.tgt);
  controls.minDistance = 0.06; controls.maxDistance = 1.2; controls.enabled = false;
  // Measured feel: at the default rate a 100 px drag turned the product about 120 degrees.
  controls.rotateSpeed = 0.55; controls.zoomSpeed = 0.8; controls.panSpeed = 0.8; controls.dampingFactor = 0.12;
  controls.screenSpacePanning = true; controls.zoomToCursor = true;
  controls.update();

  const ghostMat = new THREE.MeshBasicMaterial({ color: 0x8b9097, transparent: true, opacity: 0.06, depthWrite: false });
  const box = new THREE.Box3();
  const boxHelper = new THREE.Box3Helper(box, HIGHLIGHT);
  boxHelper.material.depthTest = false; boxHelper.material.transparent = true; boxHelper.material.opacity = 0.85;
  boxHelper.renderOrder = 10; boxHelper.visible = false;
  scene.add(boxHelper);

  const S = { explode: false, xray: false, internals: false, kit: false, isolate: false, led: "off", selected: null, view: "overview" };
  let M = null;                                                  // installed model record
  let env = null, release = null, claimed = false, engaged = false, destroyed = false, state = "loading";
  let frames = 0, lastSelect = null, loadToken = 0, loadCtl = null;
  const mats = await getData("visual_materials").catch(() => null);

  // ---------------------------------------------------------------- model install
  function componentOf(o) {
    for (let p = o; p; p = p.parent) { const id = p.userData?.h67_id; if (id && ids.has(id)) return p; }
    return null;
  }
  function install(model, v) {
    const root = model.gltf.scene.clone(true);
    // The clone copies the source's current visibility, and another view may have hidden nodes on the shared
    // scene (the hero hides layer 1 and its group). This view starts from the file's state: everything shown.
    root.traverse((o) => { o.visible = true; });
    scene.add(root);
    root.updateMatrixWorld(true);
    const byId = new Map(), meshes = [], parts = [];
    root.traverse((o) => { const id = o.userData?.h67_id; if (id && ids.has(id) && !byId.has(id)) byId.set(id, o); });
    root.traverse((o) => {
      if (!o.isMesh) return;
      const c = componentOf(o);
      if (c) meshes.push({ mesh: o, id: c.userData.h67_id, original: o.material });
    });
    for (const [id, o] of byId) {
      const ev = o.userData.explode_vector_gltf_m;
      if (!Array.isArray(ev)) continue;
      const p0 = o.position.clone();
      const w = o.parent.localToWorld(p0.clone()).add(new THREE.Vector3(...ev));
      parts.push({ o, id, p0, p1: o.parent.worldToLocal(w) });
    }
    const layer = (id) => byId.get(id)?.userData.h67_layer ?? null;
    const centre = (o) => new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3());
    const optics = TIRS.map((id) => byId.get(id)).filter(Boolean);
    const opticFor = {};
    for (const [state, [id]] of Object.entries(LEDS)) {
      const led = byId.get(id); if (!led) continue;
      const c = centre(led);
      opticFor[state] = optics.slice().sort((a, b) => centre(a).distanceTo(c) - centre(b).distanceTo(c))[0] ?? null;
    }
    const meshesOf = new Map();
    for (const m of meshes) { if (!meshesOf.has(m.id)) meshesOf.set(m.id, []); meshesOf.get(m.id).push(m); }
    return { model, variant: v, root, byId, meshes, meshesOf, parts, layer, opticFor,
      cache: { highlight: new Map(), xray: new Map() }, led: [], explodeK: S.explode ? 1 : 0 };
  }
  function uninstall(r) {
    if (!r) return;
    for (const m of r.meshes) m.mesh.material = m.original;
    for (const c of r.cache.highlight.values()) c.dispose();
    for (const c of r.cache.xray.values()) c.dispose();
    for (const c of r.led) c.clone.dispose();
    scene.remove(r.root);
    r.model.release();
  }

  // ---------------------------------------------------------------- look (visibility and materials)
  function ledLook() {
    for (const c of M.led) c.clone.dispose();
    M.led = [];
    if (S.led === "off") return;
    const [id, key] = LEDS[S.led];
    const hex = mats?.led_states?.[S.led]?.[key]?.emissive_srgb;
    if (!hex) return;
    const colour = new THREE.Color(hex);
    for (const m of M.meshesOf.get(id) ?? []) {
      if (!/^H67_LED_/.test(m.original.name)) continue;
      const c = m.original.clone(); c.emissive = colour.clone(); c.emissiveIntensity = DIE_INTENSITY[S.led];
      M.led.push({ mesh: m.mesh, clone: c });
    }
    const optic = M.opticFor[S.led];
    for (const m of optic ? M.meshesOf.get(optic.userData.h67_id) ?? [] : []) {
      const c = m.original.clone(); c.emissive = colour.clone(); c.emissiveIntensity = OPTIC_INTENSITY;
      M.led.push({ mesh: m.mesh, clone: c });
    }
  }
  const cached = (map, base, make) => { let c = map.get(base); if (!c) { c = make(base); map.set(base, c); } return c; };
  const makeHighlight = (b) => { const c = b.clone(); c.emissive = HIGHLIGHT.clone(); c.emissiveIntensity = 0.35; return c; };
  // X-ray (R12): a faint, cool, unlit-looking shell so the internals read through it; drawn after opaque parts.
const makeXray = (b) => { const c = b.clone(); c.transparent = true; c.opacity = 0.07; c.depthWrite = false;
  if (c.color) c.color.lerp(XRAY_TINT, 0.6); if ("envMapIntensity" in c) c.envMapIntensity = 0.3; return c; };

  function visibleId(id) {
    const L = M.layer(id);
    if (id === S.selected) return true;
    if (L === 1 && !S.kit) return false;
    if (S.internals && L >= 6) return false;
    return true;
  }
  function applyLook() {
    if (!M) return;
    for (const [id, o] of M.byId) o.visible = visibleId(id);
    const led = new Map(M.led.map((c) => [c.mesh, c.clone]));
    for (const m of M.meshes) {
      const base = led.get(m.mesh) ?? m.original;
      const sel = m.id === S.selected;
      let mat = base;
      if (S.isolate && S.selected && !sel) mat = ghostMat;
      else if (sel) mat = cached(M.cache.highlight, base, makeHighlight);
      else if (S.xray && XRAY_IDS.has(m.id)) mat = cached(M.cache.xray, base, makeXray);
      m.mesh.material = mat;
    }
    updateBox();
    host.invalidate();
  }
  // Only a component with modelled meshes can be highlighted or framed. The two O-rings exist as empty nodes in
  // the GLB (registry: no geometry), so nothing is shown for them: no bracket, no substitute geometry.
  const modelled = (id) => !!id && !!M?.meshesOf.get(id)?.length;
  function updateBox() {
    const o = modelled(S.selected) ? M.byId.get(S.selected) : null;
    boxHelper.visible = !!o;
    if (o) box.setFromObject(o);
  }

  // ---------------------------------------------------------------- tweens (interruptible, no per-frame allocation)
  const cam = { active: false, t0: 0, dur: DUR_CAM, p0: new THREE.Vector3(), p1: new THREE.Vector3(), q0: new THREE.Vector3(), q1: new THREE.Vector3() };
  const exp = { active: false, t0: 0, dur: DUR_EXPLODE, k0: 0, k1: 0 };
  let raf = 0;
  const kick = () => { if (!raf && !destroyed) raf = requestAnimationFrame(loop); };
  function setExplodeK(k) {
    M.explodeK = k;
    for (const p of M.parts) p.o.position.lerpVectors(p.p0, p.p1, k);
    if (S.selected) updateBox();
  }
  function loop(now) {
    raf = 0;
    let busy = false;
    if (cam.active) {
      const k = Math.min(1, (now - cam.t0) / cam.dur), e = easeInOut(k);
      camera.position.lerpVectors(cam.p0, cam.p1, e); controls.target.lerpVectors(cam.q0, cam.q1, e);
      camera.lookAt(controls.target);
      if (k >= 1) cam.active = false; else busy = true;
    }
    if (exp.active && M) {
      const k = Math.min(1, (now - exp.t0) / exp.dur);
      setExplodeK(exp.k0 + (exp.k1 - exp.k0) * easeInOut(k));
      if (k >= 1) exp.active = false; else busy = true;
    }
    if (engaged && controls.update()) busy = true;
    if (!host.renderNow()) host.invalidate();
    if (busy) kick();
  }
  function moveCamera(pos, tgt) {
    if (reducedMotion()) {
      cam.active = false; camera.position.copy(pos); controls.target.copy(tgt); camera.lookAt(tgt); controls.update(); host.invalidate(); return;
    }
    cam.p0.copy(camera.position); cam.q0.copy(controls.target); cam.p1.copy(pos); cam.q1.copy(tgt);
    cam.t0 = performance.now(); cam.active = true; kick();
  }
  const _p = new THREE.Vector3(), _t = new THREE.Vector3(), _d = new THREE.Vector3(), _s = new THREE.Sphere(), _sph = new THREE.Spherical();

  // ---------------------------------------------------------------- framing (R02, R13)
  // Fit a box to the viewport from a direction: the distance at which all eight corners fall inside the
  // frustum (both axes, current aspect), with the stage bar and hint bar strips kept clear, times a margin.
  const _bx = new THREE.Box3(), _c = new THREE.Vector3(), _o = new THREE.Vector3(), _r = new THREE.Vector3(), _u = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0);
  const SAFE_V = 0.80, SAFE_H = 0.94;                            // share of the view kept clear of the overlay bars
  function fitPose(b, dir, margin) {
    b.getCenter(_c);
    _d.copy(dir).normalize();
    _r.crossVectors(UP, _d).normalize(); if (_r.lengthSq() < 1e-6) _r.set(1, 0, 0);
    _u.crossVectors(_d, _r).normalize();
    const tv = Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * SAFE_V, th = Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * camera.aspect * SAFE_H;
    let dist = 0;
    for (let i = 0; i < 8; i++) {
      _o.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).sub(_c);
      const along = _o.dot(_d);
      dist = Math.max(dist, Math.abs(_o.dot(_r)) / th + along, Math.abs(_o.dot(_u)) / tv + along);
    }
    dist = Math.min(controls.maxDistance, Math.max(controls.minDistance, dist * margin));
    return { pos: _p.copy(_c).addScaledVector(_d, dist), tgt: _t.copy(_c) };
  }
  /** Bounds of the parts currently shown (optionally at another explode amount), world metres. */
  function shownBounds(atK = null, filter = null) {
    const k0 = M.explodeK;
    if (atK !== null && atK !== k0) { for (const p of M.parts) p.o.position.lerpVectors(p.p0, p.p1, atK); }
    M.root.updateMatrixWorld(true);
    _bx.makeEmpty();
    for (const [id, o] of M.byId) {
      if (!o.visible || !modelled(id) || (filter && !filter(id))) continue;
      _bx.union(new THREE.Box3().setFromObject(o));
    }
    if (atK !== null && atK !== k0) { for (const p of M.parts) p.o.position.lerpVectors(p.p0, p.p1, k0); M.root.updateMatrixWorld(true); }
    return _bx;
  }
  const dirOf = (name) => _o.set(...VIEWS[name].pos).sub(_t.set(...VIEWS[name].tgt)).clone();
  /** Camera pose for a preset: its approved direction, distance and centre fitted to what is shown. */
  function presetPose(name) {
    if (!M) return { pos: new THREE.Vector3(...VIEWS[name].pos), tgt: new THREE.Vector3(...VIEWS[name].tgt) };
    const dir = dirOf(name);
    let b;
    if (name === "pod") b = shownBounds(null, (id) => /^H67-O-/.test(id) || id === "H67-C-WIN-01");
    else if (name === "exploded") b = shownBounds(1);
    else b = shownBounds(S.explode ? M.explodeK : 0);
    if (b.isEmpty()) b = shownBounds();
    const f = fitPose(b, dir, (name === "pod" ? 1.25 : 1.08) * (dims ? 1.3 : 1));   // room for dimension labels
    return { pos: f.pos.clone(), tgt: f.tgt.clone() };
  }
  /** Share (0..1) of sample rays from the camera's end pose that reach the part first (R02 obstruction check). */
  function visibility(id, at = null) {
    if (!modelled(id)) return 0;
    const from = at ?? (cam.active ? cam.p1 : camera.position);
    const o = M.byId.get(id); const b = new THREE.Box3().setFromObject(o); const c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3()).multiplyScalar(0.3);
    // centre plus four points across the part's largest faces; each ray stops just past its sample point, so
    // meshes behind the part are culled by their bounding spheres (keeps selection-to-frame short)
    const pts = [c, ...[[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0]].map((v) => c.clone().add(new THREE.Vector3(v[0] * s.x, v[1] * s.y, v[2] * s.z)))];
    let hit = 0;
    for (const p of pts) {
      ray.set(from, _d.subVectors(p, from).normalize()); ray.far = from.distanceTo(p) + s.length() + 1e-3;
      hits.length = 0; ray.intersectObject(M.root, true, hits);
      const first = hits.find((h) => shown(h.object) && h.object.material !== ghostMat && !(S.xray && XRAY_IDS.has(componentOf(h.object)?.userData.h67_id) && componentOf(h.object)?.userData.h67_id !== id));
      if (first && componentOf(first.object)?.userData.h67_id === id) hit++;
    }
    ray.far = Infinity;
    return hit / pts.length;
  }

  // ---------------------------------------------------------------- dimension annotations (R07)
  // Draws three dimension lines (X, Y, Z) on the edges of the target's 3D box nearest the camera. Labels are
  // the values given by the caller (registry nominal, registry-geometry envelope); the box only places them.
  let dims = null;                                               // { target, svg, els, box, glbMm }
  function setDimensions(target, svg) {
    const was = !!dims;
    if (dims?.svg) dims.svg.replaceChildren();
    dims = null;
    // a preset view refits when dimensions are switched on or off (more margin for the labels)
    const refit = () => { if (M && VIEWS[S.view] && !userMoved && was !== !!dims) { const f = presetPose(S.view); moveCamera(f.pos, f.tgt); } };
    if (!target || !svg || !M) { refit(); host.invalidate(); return null; }
    const SVGNS = svg.namespaceURI;                               // the caller's SVG layer gives the namespace
    const els = [0, 1, 2].map(() => {
      const g = document.createElementNS(SVGNS, "g"); g.setAttribute("class", "xp-dim");
      const ext = document.createElementNS(SVGNS, "path"); ext.setAttribute("class", "xp-dim__ext");
      const line = document.createElementNS(SVGNS, "path"); line.setAttribute("class", "xp-dim__line");
      const bg = document.createElementNS(SVGNS, "rect"); bg.setAttribute("class", "xp-dim__bg"); bg.setAttribute("rx", "2");
      const tx = document.createElementNS(SVGNS, "text"); tx.setAttribute("class", "xp-dim__txt");
      g.append(ext, line, bg, tx); svg.append(g);
      return { g, ext, line, bg, tx };
    });
    dims = { target, svg, els, box: new THREE.Box3(), glbMm: null };
    refit();
    host.invalidate();
    return true;
  }
  const _q = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  function toScreen(v, w, hgt) { _q[0].copy(v).project(camera); return [(_q[0].x + 1) / 2 * w, (1 - _q[0].y) / 2 * hgt, _q[0].z]; }
  function drawDimensions(size) {
    if (!dims) return;
    const t = dims.target, b = dims.box;
    const assembledOnly = t.kind !== "part";
    if (assembledOnly && M.explodeK > 0.001) { dims.svg.setAttribute("data-hidden", ""); return; }
    dims.svg.removeAttribute("data-hidden");
    if (t.kind === "part") b.setFromObject(M.byId.get(t.id));
    else b.copy(shownBounds(null, t.kind === "body" ? (id) => M.layer(id) !== 1 : null));
    dims.glbMm = b.getSize(new THREE.Vector3()).multiplyScalar(1000).toArray().map((v) => Math.round(v * 100) / 100);
    const W = size.w, H = size.h;                               // host size is in CSS pixels
    const cpos = camera.position, c = b.getCenter(new THREE.Vector3());
    const xs = cpos.x > c.x ? b.max.x : b.min.x, zs = cpos.z > c.z ? b.max.z : b.min.z, ys = b.min.y;
    // edges: X along the bottom near face, Y up the near vertical edge, Z along the bottom near side
    const edges = [
      [new THREE.Vector3(b.min.x, ys, zs), new THREE.Vector3(b.max.x, ys, zs)],
      [new THREE.Vector3(xs, b.min.y, zs), new THREE.Vector3(xs, b.max.y, zs)],
      [new THREE.Vector3(xs, ys, b.min.z), new THREE.Vector3(xs, ys, b.max.z)]
    ];
    const cc = toScreen(c, W, H), placed = [];
    edges.forEach(([a, e], i) => {
      const el = dims.els[i];
      const A = toScreen(a, W, H), E = toScreen(e, W, H);
      const len = Math.hypot(E[0] - A[0], E[1] - A[1]);
      if (len < 4 || A[2] > 1 || E[2] > 1) { el.g.setAttribute("display", "none"); return; }   // edge seen end-on
      el.g.removeAttribute("display");
      // offset the dimension line away from the box centre, perpendicular to the edge on screen
      let nx = -(E[1] - A[1]) / len, ny = (E[0] - A[0]) / len;
      const mx = (A[0] + E[0]) / 2, my = (A[1] + E[1]) / 2;
      if (nx * (mx - cc[0]) + ny * (my - cc[1]) < 0) { nx = -nx; ny = -ny; }
      const off = 18, a1 = [A[0] + nx * off, A[1] + ny * off], e1 = [E[0] + nx * off, E[1] + ny * off];
      const ux = (E[0] - A[0]) / len, uy = (E[1] - A[1]) / len, ah = 6, aw = 3;
      const arrow = (p, s) => `M${p[0] + s * ux * ah + nx * aw},${p[1] + s * uy * ah + ny * aw}L${p[0]},${p[1]}L${p[0] + s * ux * ah - nx * aw},${p[1] + s * uy * ah - ny * aw}`;
      el.ext.setAttribute("d", `M${A[0] + nx * 4},${A[1] + ny * 4}L${a1[0] + nx * 5},${a1[1] + ny * 5}M${E[0] + nx * 4},${E[1] + ny * 4}L${e1[0] + nx * 5},${e1[1] + ny * 5}`);
      el.line.setAttribute("d", `M${a1[0]},${a1[1]}L${e1[0]},${e1[1]}${len >= 24 ? arrow(a1, 1) + arrow(e1, -1) : ""}`);   // short: ticks only
      const v = t.mm[i], label = `${Number.isInteger(v) ? v : v.toFixed(1)} mm`;
      const tw = label.length * 6.6 + 8;
      let lx = (a1[0] + e1[0]) / 2 + nx * 12, ly = (a1[1] + e1[1]) / 2 + ny * 12;
      // labels never overlap: a colliding label moves further out along its own normal
      const hitsPlaced = () => placed.some((p) => Math.abs(p.x - lx) < (p.w + tw) / 2 + 2 && Math.abs(p.y - ly) < 18);
      for (let n = 0; n < 6 && hitsPlaced(); n++) { lx += nx * 14 || 14; ly += ny * 14; }
      placed.push({ x: lx, y: ly, w: tw });
      el.tx.textContent = label; el.tx.setAttribute("x", lx.toFixed(1)); el.tx.setAttribute("y", (ly + 4).toFixed(1));
      el.bg.setAttribute("x", (lx - tw / 2).toFixed(1)); el.bg.setAttribute("y", (ly - 8).toFixed(1));
      el.bg.setAttribute("width", tw.toFixed(1)); el.bg.setAttribute("height", "16");
    });
  }
  let focusVis = null, focusPending = null, focusRaf = 0, focusTimer = 0;
  let userMoved = false;                                        // a preset refits on resize until the user moves the camera
  controls.addEventListener("start", () => { cam.active = false; userMoved = true; });   // the user takes over: the camera move stops
  function snapPreset() {
    if (!M || userMoved || !VIEWS[S.view]) return;
    const k = M.explodeK; if (S.view !== "exploded" && !S.explode) setExplodeK(0);
    const f = presetPose(S.view); setExplodeK(k);
    cam.active = false; camera.position.copy(f.pos); controls.target.copy(f.tgt); camera.lookAt(f.tgt);
  }
  controls.addEventListener("change", kick);

  // ---------------------------------------------------------------- shared canvas
  const view = {
    id: viewId,
    container,
    mount(canvas) { canvas.className = "xp__canvas"; container.prepend(canvas); },
    render(renderer, size) {
      if (camera.aspect !== size.w / size.h) {
        camera.aspect = size.w / size.h; camera.updateProjectionMatrix();
        // viewer resized (expanded view, window): refit the preset or the focused part unless the user moved the camera
        if (S.view === "component" && S.selected && !userMoved) { if (!focusPending) focus(S.selected); }
        else if (!cam.active) snapPreset();
      }
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, size.w, size.h);
      renderer.clear();
      if (!M) return;
      renderer.render(scene, camera);
      if (dims) drawDimensions(size);
      frames++;
      if (lastSelect && !lastSelect.ms) { lastSelect.ms = performance.now() - lastSelect.t0; }
    },
    onLost() { state = "lost"; onChange({ type: "lost" }); },
    onRestored() { if (env) scene.environment = env.refresh(host.stats().restores); state = "ready"; onChange({ type: "restored" }); },
    onRevoke() { claimed = false; disengage(); onChange({ type: "revoked" }); },
    onGrant() { claimed = true; host.invalidate(); }
  };

  function disengage() {
    if (!engaged) return;
    engaged = false; controls.enabled = false; controls.disconnect(); cam.active = false;
    onChange({ type: "engage", engaged: false });
  }

  // ---------------------------------------------------------------- variant loading (stale-protected)
  async function load(v) {
    const tok = ++loadToken;
    loadCtl?.abort(); loadCtl = new AbortController();
    const onOuter = () => loadCtl?.abort();
    signal?.addEventListener("abort", onOuter, { once: true });
    const t0 = performance.now();
    onChange({ type: "loading", variant: v });
    try {
      const model = await acquireModel(v, { signal: loadCtl.signal });
      if (tok !== loadToken || destroyed) { model.release(); return false; }
      const prev = M;
      if (prev) for (const m of prev.meshes) m.mesh.material = m.original;
      M = install(model, v);
      setExplodeK(prev ? prev.explodeK : (S.explode ? 1 : 0));
      ledLook(); applyLook();
      uninstall(prev);
      if (!prev) {                                                // first model: fitted overview at the viewer's real aspect
        const r = container.getBoundingClientRect();
        if (r.width && r.height) { camera.aspect = r.width / r.height; camera.updateProjectionMatrix(); }
        snapPreset();
      }
      if (state === "loading") state = "ready";
      renderer().compile(scene, camera);
      host.invalidate();
      onChange({ type: "variant", variant: v, ms: Math.round(performance.now() - t0), bytes: model.bytes });
      return true;
    } catch (e) {
      if (tok !== loadToken || e?.name === "AbortError") return false;
      throw e;
    } finally { signal?.removeEventListener("abort", onOuter); }
  }
  const renderer = () => host.renderer;

  env = acquireEnvironment(renderer(), host.stats().restores);
  scene.environment = env.texture;
  try {
    if (!(await load(variant))) throw new DOMException("Aborted", "AbortError");
  } catch (e) { destroy(); throw e; }

  // ---------------------------------------------------------------- picking
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), hits = [];
  const shown = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
  function pickAt(clientX, clientY) {
    if (!M) return null;
    const r = container.getBoundingClientRect();
    ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    hits.length = 0;
    ray.intersectObject(M.root, true, hits);
    for (const h of hits) {
      const m = h.object;
      if (!shown(m) || m.material === ghostMat) continue;
      const c = componentOf(m); if (!c) continue;
      const id = c.userData.h67_id;
      if (S.xray && XRAY_IDS.has(id) && id !== S.selected) continue;   // X-ray: pick through the translucent enclosure
      return id;
    }
    return null;
  }

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    cancelAnimationFrame(raf); raf = 0;
    cancelAnimationFrame(focusRaf); clearTimeout(focusTimer); focusPending = null;
    loadCtl?.abort();
    disengage();
    release?.(); release = null; claimed = false;
    uninstall(M); M = null;
    if (controls.domElement) controls.dispose();          // never connected if the viewer was never engaged
    ghostMat.dispose(); boxHelper.geometry.dispose(); boxHelper.material.dispose();
    env?.release(); env = null;
  }

  // ---------------------------------------------------------------- public controller
  const api = {
    get state() { return state; },
    get variant() { return M?.variant ?? null; },
    get claimed() { return claimed; },
    get engaged() { return engaged; },
    get settings() { return { ...S }; },
    get frames() { return frames; },
    get selectLatency() { return lastSelect?.ms ?? null; },
    camera, controls,
    /** Claim the shared canvas (section on screen). */
    show() {
      if (destroyed || claimed) return;
      release = host.claim(view); claimed = host.owner === viewId;
      host.invalidate();
    },
    /** Release the shared canvas (section off screen); the model stays loaded. */
    hide() { disengage(); release?.(); release = null; claimed = false; cancelAnimationFrame(raf); raf = 0; },
    engage() {
      if (destroyed || engaged || !host.canvas) return;
      engaged = true; controls.connect(host.canvas); controls.enabled = true; controls.enableDamping = !reducedMotion();
      onChange({ type: "engage", engaged: true });
    },
    disengage,
    /** Switch variant. Asking for the variant already shown cancels any other load still in flight. */
    setVariant(v) {
      if (v !== M?.variant) return load(v);
      ++loadToken; loadCtl?.abort();
      onChange({ type: "variant", variant: v, ms: 0, bytes: M.model.bytes });
      return Promise.resolve(true);
    },
    select(id, { frame = false } = {}) {
      S.selected = id ?? null;
      if (!modelled(S.selected)) S.isolate = false;                 // nothing to isolate: never ghost the whole model
      lastSelect = { t0: performance.now(), ms: 0 };
      applyLook();
      const o = modelled(S.selected) ? M.byId.get(S.selected) : null;
      cancelAnimationFrame(focusRaf); clearTimeout(focusTimer); focusPending = null; focusVis = null;
      if (frame && o) {
        // The highlight and inspector show at once; the camera search runs just after that frame is painted
        // (it casts rays), then reports { type: "focused" } so the page can offer a reveal if needed.
        focusPending = S.selected;
        if (reducedMotion() || !claimed) focus(S.selected);
        else focusRaf = requestAnimationFrame(() => { focusTimer = setTimeout(() => focus(focusPending), 0); });
      }
      return !!o;
    }
  };
  function focus(id) {
      if (!id || id !== S.selected || !M || destroyed) { focusPending = null; return; }
      focusPending = null; userMoved = false;
      const o = M.byId.get(id);
      {
        // R02: framed by the part's bounds from the current viewing direction (kept above the horizon), with
        // enough margin to keep its surroundings in view; small parts get a closer, larger margin.
        const b = new THREE.Box3().setFromObject(o);
        const dir = _o.subVectors(cam.active ? cam.p1 : camera.position, cam.active ? cam.q1 : controls.target).normalize();
        if (dir.y < 0.12) { dir.y = 0.12; dir.normalize(); }
        const sz = b.getSize(new THREE.Vector3()).length();
        const margin = sz < 0.02 ? 2.6 : sz < 0.06 ? 2.0 : 1.5;
        // Keep the current angle when the part is clear from it; otherwise take the clearest approved preset
        // direction (front, overview, top, rear, pod). Ties keep the earlier, more familiar view.
        let best = null;
        for (const d of [dir.clone(), ...["overview", "front", "top", "rear", "pod"].map((n) => dirOf(n).normalize())]) {
          const f = fitPose(b, d, margin), pose = { pos: f.pos.clone(), tgt: f.tgt.clone() };
          const v = visibility(S.selected, pose.pos);
          if (!best || v > best.v + 0.15) best = { ...pose, v };
          if (best.v >= 0.7) break;
        }
        S.view = "component"; focusVis = best.v;
        moveCamera(best.pos, best.tgt);
      }
      onChange({ type: "focused", id, visibility: focusVis });
  }
  // getters stay live: copy property descriptors, not values
  Object.defineProperties(api, Object.getOwnPropertyDescriptors({
    /** Explode on or off as a tween (toolbar toggle); moves to the exploded preset and back. */
    setExplode(on) {
      S.explode = !!on;
      if (!M) return;
      if (reducedMotion()) { exp.active = false; setExplodeK(on ? 1 : 0); host.invalidate(); }
      else { exp.k0 = M.explodeK; exp.k1 = on ? 1 : 0; exp.t0 = performance.now(); exp.active = true; kick(); }
      if (on || S.view === "exploded") {
        S.view = on ? "exploded" : "overview";
        const f = on ? presetPose("exploded") : (() => { const k = M.explodeK; setExplodeK(0); const r = presetPose("overview"); setExplodeK(k); return r; })();
        moveCamera(f.pos, f.tgt);
      }
    },
    /** Explosion amount 0..1, applied directly (slider, R11). Exact frozen positions at 0. */
    setExplodeAmount(k) {
      if (!M) return;
      k = Math.min(1, Math.max(0, Number(k) || 0));
      exp.active = false; S.explode = k > 0;
      setExplodeK(k); host.invalidate();
    },
    setXray(on) { S.xray = !!on; applyLook(); },
    setInternals(on) { S.internals = !!on; applyLook(); },
    setKit(on) { S.kit = !!on; applyLook(); },
    setIsolate(on) { S.isolate = !!on && modelled(S.selected); applyLook(); return S.isolate; },
    setLed(s) { if (!LED_STATES.includes(s)) return; S.led = s; if (M) { ledLook(); applyLook(); } },
    view(name) {
      if (!VIEWS[name]) return;
      S.view = name; userMoved = false; const f = presetPose(name); moveCamera(f.pos, f.tgt);
    },
    /** Fitted pose of a preset at the current aspect and state (tests, report). */
    presetPose(name) { const f = presetPose(name); return { pos: f.pos.toArray(), tgt: f.tgt.toArray() }; },
    visibility: (id) => visibility(id),
    /** Visibility found by the last focus search (from its chosen pose), or null if nothing was framed since. */
    get focusVisibility() { return focusVis; },
    setDimensions,
    get dimensions() { return dims ? { kind: dims.target.kind, labelMm: dims.target.mm, glbMm: dims.glbMm } : null; },
    /** Keyboard orbit and zoom while engaged (radians, factor). */
    nudge(dAz = 0, dEl = 0, zoom = 1) {
      _d.subVectors(camera.position, controls.target);
      const sph = _sph.setFromVector3(_d);
      sph.theta += dAz; sph.phi = Math.min(Math.PI - 0.04, Math.max(0.04, sph.phi - dEl));   // keep clear of the poles
      sph.radius = Math.min(controls.maxDistance, Math.max(controls.minDistance, sph.radius * zoom));
      _d.setFromSpherical(sph); camera.position.copy(controls.target).add(_d); camera.lookAt(controls.target);
      cam.active = false; host.invalidate();
    },
    reset() {
      Object.assign(S, { xray: false, internals: false, kit: false, isolate: false, led: "off", selected: null });
      if (M) { ledLook(); applyLook(); }
      if (S.explode) { S.explode = false; if (M) { if (reducedMotion()) setExplodeK(0); else { exp.k0 = M.explodeK; exp.k1 = 0; exp.t0 = performance.now(); exp.active = true; kick(); } } }
      S.view = "overview"; userMoved = false;
      const k = M ? M.explodeK : 0; if (M) setExplodeK(0);
      const f = presetPose("overview"); if (M) setExplodeK(k);
      moveCamera(f.pos, f.tgt);
    },
    pickAt,
    /** Diagnostics for tests and the report. */
    inspect() {
      if (!M) return null;
      const visible = [...M.byId].filter(([, o]) => o.visible).map(([id]) => id);
      const atRest = M.parts.every((p) => p.o.position.equals(p.p0));
      return { variant: M.variant, ids: [...M.byId.keys()], visible, explodeK: M.explodeK, atRest, parts: M.parts.length,
        materialsSwapped: M.meshes.filter((m) => m.mesh.material !== m.original).length,
        ledClones: M.led.length, cache: { highlight: M.cache.highlight.size, xray: M.cache.xray.size },
        camera: { position: camera.position.toArray(), target: controls.target.toArray() }, box: boxHelper.visible ? [box.min.toArray(), box.max.toArray()] : null,
        meshCount: M.meshes.length, sharedGeometry: M.meshes.every((m) => !!m.mesh.geometry), tweening: cam.active || exp.active || !!focusPending };
    },
    /** Project a component's bounds centre to client coordinates (tests: click-to-pick). */
    screenPoint(id) {
      const o = modelled(id) ? M.byId.get(id) : null; if (!o) return null;
      box.setFromObject(o); box.getCenter(_p).project(camera);
      const r = container.getBoundingClientRect();
      updateBox();
      return { x: r.left + (_p.x + 1) / 2 * r.width, y: r.top + (1 - _p.y) / 2 * r.height };
    },
    /** Client-space rectangle of a component's projected bounds (tests: sampled click-to-pick). */
    screenRect(id) {
      const o = modelled(id) ? M.byId.get(id) : null; if (!o) return null;
      box.setFromObject(o);
      const r = container.getBoundingClientRect(), xs = [], ys = [];
      for (let i = 0; i < 8; i++) {
        _p.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(camera);
        xs.push(r.left + (_p.x + 1) / 2 * r.width); ys.push(r.top + (1 - _p.y) / 2 * r.height);
      }
      updateBox();
      return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
    },
    destroy
  }));
  return api;
}
