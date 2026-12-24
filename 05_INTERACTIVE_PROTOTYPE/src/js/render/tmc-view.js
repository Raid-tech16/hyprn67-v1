// TMC 3D corridor view with virtual CCTV (M5 CP2, decisions D5, D7; amendments A, B, D, E).
//
// A renderer view for the shared host: no clock, no state machine and no incident logic of its own. The TMC
// section passes each simulation snapshot to update(); this module only maps it to looks and renders on demand.
// Operating mode, connectivity, incident status and corridor warning stay separate channels (amendment E):
//   LED on the rail = the node's local operating mode (what a driver or a camera would see);
//   pin above node  = the TMC's view, classified by the schematic's own function (passed in as classify), so the
//                     pin and the schematic glyph always agree: colour of the last report, plus a ring for
//                     offline (grey) > pending verification (amber) > corridor warning kept amber (red) >
//                     recent impact event (white, a few seconds);
//   vehicles        = incident status (stopped vehicle while an impact incident is open; response unit after dispatch).
// Everything shown is illustrative: no crash dynamics, no hardware behaviour, no real CCTV.
//
// Virtual CCTV (amendment B): one renderer and one context. The CCTV camera renders into a small offscreen target
// at a reduced rate; every frame then draws that texture into a scissored inset (one extra draw call). Combined
// CPU workload is measured per frame; above budget the inset rate drops, then the inset pauses, before the main
// view is degraded.

import * as THREE from "three";
import { createCorridorKit } from "./corridor-kit.js";

const BUDGET_MS = 8;                     // combined CPU workload median (approved CP2 budget)
const CCTV_RATES = [5, 2];               // Hz, reduced frequency steps before pausing the inset
const CCTV_RES = [384, 216];             // offscreen target, CSS-independent (reduced resolution)
const IMPACT_RING_MS = 4000;
const STEP_MS = 5 * 1000;                // reduced motion: traffic positions step every 5 s instead of moving             // illustrative "impact event" ring duration (simulation time)
const PRODUCT_LAYER = 1;
const LED_IDS = ["H67-O-LED-01", "H67-O-LED-02", "H67-O-LED-03"];   // emergency red, maintenance amber, normal white (frozen model ids)
const LED_RGB = { red: 0xff2a1c, amber: 0xffa418, white: 0xf4f1e6 };  // illustrative display colours, not photometric
const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };

const LOOK = { normal_night: "white", standby_day: "off", maintenance: "amber", emergency: "red", propagated_warning: "red" };

const KIND_PIN = { ...LOOK, pending: "amber", maintenance_warned: "amber" };
const KIND_RING = { offline: "offline", pending: "pending", maintenance_warned: "corridor" };
/** Map one simulation snapshot to generic corridor looks (pure). classify: the schematic's glyphKind. */
export function looksFor(s, classify, { impactRingMs = IMPACT_RING_MS } = {}) {
  const recent = new Set(s.incidents.filter((i) => i.kind !== "node_offline" && i.detectedAt != null && s.t - i.detectedAt < impactRingMs).map((i) => i.node));
  return Object.values(s.nodes).map((n) => {
    const kind = classify(n);
    return { id: n.id, kind, led: LOOK[n.mode] ?? "unknown", pin: KIND_PIN[kind] ?? LOOK[n.reported] ?? "unknown",
      ring: KIND_RING[kind] ?? (recent.has(n.id) ? "impact" : null) };
  });
}

/** Incident-driven vehicles (pure). onSceneMs: scenario configuration (illustrative). */
export function vehiclesFor(s, onSceneMs) {
  const open = s.incidents.filter((i) => i.status !== "closed");
  const imp = open.find((i) => i.kind !== "node_offline");
  const resp = open.find((i) => ["dispatched", "on_scene", "recovering"].includes(i.status));
  let responder = null;
  if (resp) {
    const d = resp.history.find((h) => h.status === "dispatched");
    responder = { node: resp.node, k: resp.status === "dispatched" && d ? (s.t - d.t) / onSceneMs : 1, incident: resp.id };
  }
  return { stopped: imp ? imp.node : null, responder, clearLane1: null };
}

/**
 * deps: { host, container, corridor: { nodes, gateway, cameras, direction, laneOffsetM }, onSceneMs, classify(node),
 *         acquireModel?(variant, {signal}), reducedMotion(), onChange(evt) }
 */
export function createTmcView({ host, container, corridor, onSceneMs, classify, acquireModel = null, reducedMotion = () => false, onChange = () => {} }) {
  const scene = new THREE.Scene();
  const kit = createCorridorKit(corridor);
  scene.add(kit.group);
  const camera = new THREE.PerspectiveCamera(36, 16 / 9, 0.02, 1200);
  camera.layers.enable(PRODUCT_LAYER);
  const cctvCam = new THREE.PerspectiveCamera(42, CCTV_RES[0] / CCTV_RES[1], 0.5, 600);
  const closeLight = new THREE.PointLight(0xffffff, 0, 3, 2); scene.add(closeLight);

  // CCTV offscreen target and the quad that shows it in the inset
  let rt = new THREE.WebGLRenderTarget(CCTV_RES[0], CCTV_RES[1], { depthBuffer: true });
  const quadScene = new THREE.Scene(), quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quadMat = new THREE.MeshBasicMaterial({ map: rt.texture });   // tone mapping and output conversion applied once, here
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), quadMat); quadScene.add(quad);

  const S = { mode: "overview", node: null, camera: "CAM-01", inset: true, dark: true, snapT: null };
  const perf = { main: [], cctv: [], total: [], mainCalls: 0, mainTris: 0, cctvCalls: 0, cctvTris: 0, insetCalls: 0,
    cctvRenders: 0, rateStep: 0, cctvState: "live", forceCctv: false };
  let cctvDirty = true, lastCctv = -1e9, wake = 0, release = null, claimed = false, destroyed = false, lost = false;
  let product = null, productCtl = null, frames = 0, hfov = null;

  // ---------------------------------------------------------------- camera
  function applyPose() {
    const kind = S.mode === "cctv" ? "cctv" : S.mode;
    const p = kit.cameraPose(kind, { node: S.node, camera: S.camera });
    if (!p) return;
    camera.position.copy(p.position); camera.lookAt(p.target); camera.fov = p.fov; hfov = p.hfov ?? null;
    camera.near = kind === "closeup" ? 0.02 : 0.5; camera.far = kind === "closeup" ? 200 : 1200;
    camera.updateProjectionMatrix();
    const c = kit.cameraPose("cctv", { camera: S.camera });
    cctvCam.position.copy(c.position); cctvCam.lookAt(c.target); cctvCam.fov = c.fov; cctvCam.updateProjectionMatrix();
    cctvDirty = true;
  }

  /** Overview, selected node, product close-up or a full-view CCTV camera. Camera arrangements only (no animation). */
  function setCamera({ mode = S.mode, node = S.node, camera: cam = S.camera } = {}) {
    S.mode = mode; S.node = node; S.camera = cam;
    if (mode === "closeup") ensureProduct(); else showProduct(false);
    applyPose(); host.invalidate(); emit();
  }

  // ---------------------------------------------------------------- product close-up (frozen model, true scale)
  function ensureProduct() {
    if (!acquireModel) return;
    if (product) { showProduct(true); return; }
    if (productCtl) return;
    productCtl = new AbortController();
    const h = acquireModel("lite", { signal: productCtl.signal });
    Promise.resolve(h).then((m) => {
      productCtl = null;
      if (destroyed) { m.release(); return; }
      const root = m.gltf.scene.clone(true);
      root.traverse((o) => { o.visible = true; });
      // The glTF frame is the SRC-03 spec frame (metres): enclosure X 0..0.12, Y 0..0.09, Z 0..0.04 (front +Z); the
      // clamp hardware extends behind Z = 0 onto the W-beam lips. The model is placed in that frame, never scaled.
      const box = new THREE.Box3().setFromObject(root), size = box.getSize(new THREE.Vector3());
      root.traverse((o) => o.layers.set(PRODUCT_LAYER));   // main camera only: the CCTV feed never draws the product
      const holder = new THREE.Group(); holder.add(root); holder.name = "product-closeup";
      scene.add(holder);
      const leds = {};
      const tirs = [];
      root.traverse((o) => { const id = o.userData?.h67_id; if (id && LED_IDS.includes(id)) leds[id] = o; if (id && /^H67-O-TIR-/.test(id)) tirs.push(o); });
      const centre = (o) => new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3());
      const optic = {};                                   // the TIR optic in front of each LED (nearest), tinted with it
      for (const id of LED_IDS) if (leds[id]) optic[id] = tirs.slice().sort((a, b) => centre(a).distanceTo(centre(leds[id])) - centre(b).distanceTo(centre(leds[id])))[0] ?? null;
      product = { m, holder, size, node: null, leds, optic, clones: [], led: null };
      showProduct(S.mode === "closeup");
      host.invalidate(); emit();
    }).catch(() => { productCtl = null; emit(); });
  }
  // The model's own LED shows the node's state (illustrative colour, as in the Explorer); originals are restored.
  function productLed(led) {
    if (!product || product.led === led) return;
    for (const { mesh, original, clone } of product.clones) { mesh.material = original; clone.dispose(); }
    product.clones = []; product.led = led;
    const id = { red: LED_IDS[0], amber: LED_IDS[1], white: LED_IDS[2] }[led];
    const tint = (root, k, test) => root?.traverse((o) => {
      if (!o.isMesh || !test(o)) return;
      const clone = o.material.clone(); clone.emissive = new THREE.Color(LED_RGB[led]); clone.emissiveIntensity = k;
      product.clones.push({ mesh: o, original: o.material, clone }); o.material = clone;
    });
    tint(product.leds[id], 1.6, (o) => /^H67_LED_/.test(o.material?.name ?? ""));
    tint(product.optic[id], 0.8, () => true);
  }
  function showProduct(on) {
    if (!product) { if (S.node) kit.setMarkerVisible(S.node, true); return; }
    if (product.node && product.node !== S.node) kit.setMarkerVisible(product.node, true);
    product.holder.visible = on && !!S.node;
    if (on && S.node) {
      const tf = kit.productTransform(S.node);              // enclosure dimensions (approved geometry), not the bounding box
      product.holder.position.copy(tf.position); product.holder.quaternion.copy(tf.quaternion);
      kit.setMarkerVisible(S.node, false); product.node = S.node;
      productLed(S.looks?.find((l) => l.id === S.node)?.led ?? null);
      closeLight.position.set(tf.centre.x - 0.3 * kit.axis, tf.centre.y + 0.25, -0.6); closeLight.intensity = 1.6;
    } else { if (product.node) kit.setMarkerVisible(product.node, true); product.node = null; closeLight.intensity = 0; }
  }

  // ---------------------------------------------------------------- simulation snapshot -> looks
  let lastKey = "";
  /** Called by the section from its single render point. Same snapshot -> same picture. */
  function update(s, { selectedNode = null } = {}) {
    const looks = looksFor(s, classify);
    const veh = vehiclesFor(s, onSceneMs);
    const maint = Object.values(s.nodes).filter((n) => n.maintenance).map((n) => n.id);
    const key = JSON.stringify([s.isDark, looks.map((l) => [l.led, l.pin, l.ring]), maint, selectedNode]);
    if (s.isDark !== S.dark || !lastKey) { S.dark = s.isDark; kit.setDaylight(s.isDark, scene); }
    if (key !== lastKey) { kit.setNodeLooks(looks, selectedNode); kit.setMaintenance(maint); lastKey = key; }
    kit.setTraffic(reducedMotion() ? Math.floor(s.t / STEP_MS) * STEP_MS : s.t, veh);   // reduced motion: traffic steps every 5 s
    S.snapT = s.t; S.looks = looks; S.vehicles = veh; S.selected = selectedNode; S.maint = maint;
    if (product?.node) productLed(looks.find((l) => l.id === product.node)?.led ?? null);
    cctvDirty = true;
    host.invalidate();
  }

  // ---------------------------------------------------------------- render
  function insetRect(size) {
    const w = Math.round(Math.min(Math.max(size.w * 0.3, Math.min(168, size.w * 0.4)), 360)), h = Math.round(w * CCTV_RES[1] / CCTV_RES[0]);
    return { x: size.w - w - 12, y: 12, w, h };               // GL viewport y is from the bottom: bottom-right corner
  }
  const insetOn = () => S.inset && S.mode !== "cctv" && perf.cctvState !== "paused";

  function render(renderer, size) {
    if (destroyed) return;
    const t0 = performance.now();
    frames++;
    // CCTV feed refresh (reduced resolution, reduced rate; forced in measurement mode)
    let cctvMs = 0;
    if (insetOn()) {
      const interval = 1000 / CCTV_RATES[perf.rateStep];
      if (perf.forceCctv || (cctvDirty && t0 - lastCctv >= interval)) {
        const a = performance.now();
        renderer.setRenderTarget(rt); renderer.setScissorTest(false);
        renderer.setViewport(0, 0, CCTV_RES[0], CCTV_RES[1]); renderer.clear();
        renderer.render(scene, cctvCam);
        perf.cctvCalls = renderer.info.render.calls; perf.cctvTris = renderer.info.render.triangles;
        renderer.setRenderTarget(null);
        cctvDirty = false; lastCctv = t0; perf.cctvRenders++;
        cctvMs = performance.now() - a;
      } else if (cctvDirty && !wake) {
        wake = setTimeout(() => { wake = 0; host.invalidate(); }, Math.max(0, interval - (t0 - lastCctv)) + 4);
      }
    }
    // main view
    const a = performance.now();
    camera.aspect = size.w / size.h;
    if (hfov) camera.fov = Math.max(30, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(hfov / 2)) / camera.aspect)));
    camera.updateProjectionMatrix();
    renderer.setScissorTest(false); renderer.setViewport(0, 0, size.w, size.h); renderer.clear();
    renderer.render(scene, camera);
    perf.mainCalls = renderer.info.render.calls; perf.mainTris = renderer.info.render.triangles;
    const mainMs = performance.now() - a;
    if (insetOn()) {
      const r = insetRect(size);
      renderer.setViewport(r.x, r.y, r.w, r.h); renderer.setScissor(r.x, r.y, r.w, r.h); renderer.setScissorTest(true);
      renderer.clearDepth(); renderer.render(quadScene, quadCam);
      perf.insetCalls = renderer.info.render.calls;
      renderer.setScissorTest(false);
    }
    const total = performance.now() - t0;
    push(perf.main, mainMs); if (cctvMs) push(perf.cctv, cctvMs); push(perf.total, total);
    adapt();
  }
  const push = (a, v) => { a.push(v); if (a.length > 60) a.shift(); };

  // Above budget: lower the CCTV rate, then pause the inset; the main view is never degraded first.
  function adapt() {
    if (perf.forceCctv || perf.total.length < 30 || perf.cctvState === "paused") return;
    if (median(perf.total) <= BUDGET_MS) return;
    if (perf.rateStep < CCTV_RATES.length - 1) perf.rateStep++;
    else { perf.cctvState = "paused"; emit(); }
    perf.total.length = 0;
  }

  // ---------------------------------------------------------------- lifecycle (shared host)
  const view = {
    id: "tmc", container,
    render,
    mount(canvas) { canvas.className = "tmc-3d__canvas"; canvas.removeAttribute("style"); container.prepend(canvas); },
    onLost() { lost = true; emit(); },
    onRestored() { lost = false; rt.dispose(); rt = new THREE.WebGLRenderTarget(CCTV_RES[0], CCTV_RES[1], { depthBuffer: true });
      quadMat.map = rt.texture; quadMat.needsUpdate = true; cctvDirty = true; lastKey = ""; emit(); },
    onRevoke() { claimed = false; emit(); },
    onGrant() { claimed = true; cctvDirty = true; emit(); }
  };
  function show() { if (destroyed || claimed) return; release = host.claim(view); claimed = true; cctvDirty = true; host.invalidate(); emit(); }
  function hide() { if (release) { release(); release = null; } claimed = false; emit(); }
  function emit() { onChange(info()); }

  function info() {
    return { claimed, lost, mode: S.mode, node: S.node, camera: S.camera, inset: insetOn(), insetRequested: S.inset,
      cctvState: perf.cctvState, cctvHz: insetOn() ? CCTV_RATES[perf.rateStep] : 0, productLoaded: !!product, productLoading: !!productCtl,
      productSize: product ? product.size.toArray() : null, productLed: product?.led ?? null, productLedMeshes: product?.clones.length ?? 0, snapT: S.snapT, frames };
  }

  function destroy() {
    if (destroyed) return;
    destroyed = true; clearTimeout(wake); productCtl?.abort();
    hide();
    if (product) { productLed(null); scene.remove(product.holder); product.m.release(); product = null; }
    kit.dispose(); rt.dispose(); quadMat.dispose(); quad.geometry.dispose();
  }

  applyPose();
  return {
    show, hide, destroy, update, setCamera, info,
    /** What the view currently shows (tests): the snapshot time and the looks and vehicles derived from it. */
    shown: () => ({ t: S.snapT, looks: S.looks, vehicles: S.vehicles, selected: S.selected, dark: S.dark, maintenance: S.maint }),
    /** Test hook: feed synthetic per-frame workload (ms) to the adaptive CCTV policy, as if measured. */
    injectWorkload(ms, n = 30) { for (let i = 0; i < n; i++) push(perf.total, ms); adapt(); emit(); return info(); },
    setInset(on) { S.inset = !!on; if (on && perf.cctvState === "paused") { perf.cctvState = "live"; perf.rateStep = 0; perf.total.length = 0; } cctvDirty = true; host.invalidate(); emit(); },
    cameras: kit.cameras, note: kit.note,
    /** Diagnostics for tests and evidence: per-part CPU medians (ms), draw calls and triangles of the last frame. */
    perf: () => ({ mainMedian: median(perf.main), cctvMedian: median(perf.cctv), totalMedian: median(perf.total),
      mainCalls: perf.mainCalls, mainTris: perf.mainTris, cctvCalls: perf.cctvCalls, cctvTris: perf.cctvTris, insetCalls: perf.insetCalls,
      cctvRenders: perf.cctvRenders, cctvHz: CCTV_RATES[perf.rateStep], cctvState: perf.cctvState, frames }),
    /** Measurement mode: refresh the CCTV feed on every frame (worst case) and suspend adaptation. */
    measure(on) { perf.forceCctv = !!on; perf.main.length = perf.cctv.length = perf.total.length = 0; },
    resetAdaptive() { perf.rateStep = 0; perf.cctvState = "live"; perf.total.length = 0; emit(); },
    counts: kit.counts,
    pose: () => ({ position: camera.position.toArray(), fov: camera.fov })
  };
}
