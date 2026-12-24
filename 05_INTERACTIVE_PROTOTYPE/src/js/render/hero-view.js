// Live hero (M3 CP3): the frozen Balanced GLB drawn on the journey's shared stage.
//
// - Placement: the model is drawn into journey.productRect(p), the same rect the still occupies, with
//   the approved studio camera of the hero still (hero_34_right: target (60, 45, 20) mm, offset
//   (0.17, 0.10, 0.40) m in glTF axes, 62 mm lens on a 36 mm sensor, 16:9). At p = 0 the live frame and
//   the still coincide; the high-quality still stays in front until scrolling starts (p < 0.02) and the
//   live model takes over by p = 0.08 (CSS, from --p). Scrolling back returns to the still.
// - Transition: as the product travels to the guardrail the camera turns about the product (azimuth
//   23 deg -> 43 deg, elevation 13 deg -> 6 deg). It is a function of p only: reversible, no playback.
// - Lighting approximates the M1b studio rig (key, rim, fill, kick) and its softbox world with a
//   procedural environment map. It is an approximation of the still's look, not a match.
// - Mounting kit (layer 1) hidden, as in the hero still (a recorded framing choice); illustrative LED
//   state normal_white (die H67-O-LED-03 and its nearest TIR optic), colour from visual_materials_M1b.
// - The asset is read-only: nothing is written back; LED materials are per-view clones.
// - M4 CP1: the environment map is the shared one (environment.js, D2), and the renderer host is the
//   site-level one (host.js, D1). The hero holds the base claim; while another view (the Product
//   Explorer) owns the canvas the hero shows its still, and it takes the canvas back on onGrant.

import * as THREE from "three";
import { acquireEnvironment } from "./environment.js";

const TARGET = new THREE.Vector3(0.060, 0.045, 0.020);          // SRC_C (60, 45, 20) mm in glTF metres
const OFFSET = new THREE.Vector3(0.17, 0.10, 0.40);              // Blender (0.17, -0.40, 0.10) -> glTF
const LENS_MM = 62, SENSOR_MM = 36, ASPECT = 16 / 9;
const VFOV = THREE.MathUtils.radToDeg(2 * Math.atan((SENSOR_MM / 2 / LENS_MM) / ASPECT));
const R = Math.hypot(OFFSET.x, OFFSET.z), DIST = OFFSET.length();
const AZ0 = Math.atan2(OFFSET.x, OFFSET.z), EL0 = Math.atan2(OFFSET.y, R);
const AZ1 = AZ0 + THREE.MathUtils.degToRad(20), EL1 = THREE.MathUtils.degToRad(6);
export const LIVE_FROM = 0.015;                                  // below this the still is in front
/** The hero camera and studio rig, shared with the story stage (M7) so its first frame matches the hero's last. */
export const HERO_CAM = Object.freeze({ target: TARGET.toArray(), dist: DIST, az1: AZ1, el1: EL1, vfov: VFOV, aspect: ASPECT, near: 0.01, far: 10 });

// Blender area lights of studio_rig(), as directions from the target (Blender -> glTF axes) and a
// relative strength. The world softboxes moved to environment.js (shared, M4 CP1).
export const RIG = [
  { d: [-0.30, 0.40, 0.40], i: 1.6, c: 0xffffff },               // key, upper left front
  { d: [0.30, 0.30, -0.40], i: 2.6, c: 0xf3f6fa },               // rim, upper right back
  { d: [0.45, 0.02, 0.50], i: 0.35, c: 0xffffff },                // fill, front right
  { d: [-0.40, -0.02, -0.30], i: 1.1, c: 0xeef2f7 }              // kick, low left back
];

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/**
 * Build the live hero. Resolves to a controller, or rejects (the caller keeps the still).
 * deps: { journey, host, acquireModel, getData, variant, signal, reportError }
 */
export async function createHeroView({ journey, host, acquireModel, getData, variant = "balanced", signal, reportError = console.error }) {
  const t0 = performance.now();
  const [model, mats] = await Promise.all([acquireModel(variant, { signal }), getData("visual_materials").catch(() => null)]);
  if (signal?.aborted) { model.release(); throw new DOMException("Aborted", "AbortError"); }

  const scene = new THREE.Scene();
  const root = model.gltf.scene;
  scene.add(root);
  const hidden = [], byId = new Map();
  root.traverse((o) => {
    const u = o.userData || {};
    if (u.h67_id) byId.set(u.h67_id, o);
    if (u.h67_layer === 1 || (u.h67_role === "layer_group" && u.explode_layer === 1)) { if (o.visible) hidden.push(o); o.visible = false; }
  });

  // illustrative LED state (per-view material clones; the shared asset is not changed)
  const clones = [];
  const em = new THREE.Color(mats?.led_states?.normal_white?.LED_WHITE?.emissive_srgb ?? "#FFF4E6");
  const swapEmissive = (obj, intensity) => obj?.traverse((m) => {
    if (!m.isMesh) return;
    const c = m.material.clone(); c.emissive = em.clone(); c.emissiveIntensity = intensity;
    clones.push({ mesh: m, original: m.material, clone: c }); m.material = c;
  });
  const die = byId.get("H67-O-LED-03");
  if (die) {
    swapEmissive(die, 1);
    const centre = (o) => new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3());
    const dc = centre(die);
    const optic = ["H67-O-TIR-01", "H67-O-TIR-02", "H67-O-TIR-03"].map((id) => byId.get(id)).filter(Boolean)
      .sort((a, b) => centre(a).distanceTo(dc) - centre(b).distanceTo(dc))[0];
    swapEmissive(optic, 0.4);
  }

  for (const l of RIG) {
    const light = new THREE.DirectionalLight(l.c, l.i);
    light.position.copy(TARGET).add(new THREE.Vector3(...l.d));
    light.target.position.copy(TARGET);
    scene.add(light, light.target);
  }

  const camera = new THREE.PerspectiveCamera(VFOV, ASPECT, 0.01, 10);
  const pose = (p) => {
    const t = ease(clamp01((p - 0.04) / 0.9));
    const az = AZ0 + (AZ1 - AZ0) * t, el = EL0 + (EL1 - EL0) * t;
    camera.position.set(TARGET.x + DIST * Math.cos(el) * Math.sin(az), TARGET.y + DIST * Math.sin(el), TARGET.z + DIST * Math.cos(el) * Math.cos(az));
    camera.lookAt(TARGET);
  };

  let env = null, p = journey.progress, forceDraw = false, drawn = 0, live = false, destroyed = false;
  const el = journey.stage.closest("[data-journey]");
  const setLive = (v) => { live = v; v ? el.setAttribute("data-live", "") : el.removeAttribute("data-live"); };
  const owns = () => host.owner === "hero";                     // another view may hold the canvas (M4)

  const view = {
    id: "hero",
    container: journey.stage,
    mount(canvas) {
      canvas.className = "stage__live";
      const road = journey.stage.querySelector(".stage__road");
      road ? road.after(canvas) : journey.stage.prepend(canvas);
    },
    render(renderer, size) {
      renderer.setScissorTest(false);
      renderer.clear();
      const r = journey.productRect(p);
      if (!r || (!forceDraw && p < LIVE_FROM)) return;
      pose(p);
      renderer.setViewport(r.x, size.h - r.y - r.h, r.w, r.h);
      renderer.render(scene, camera);
      drawn++;
    },
    onLost() { setLive(false); },
    onRestored() {
      scene.environment = env.refresh(host.stats().restores);
      if (!destroyed && owns() && journey.enabled) setLive(true);
    },
    onRevoke() { setLive(false); },
    onGrant() { if (!destroyed && journey.enabled && host.state === "ready") setLive(true); }
  };

  const renderer = host.renderer;
  env = acquireEnvironment(renderer, host.stats().restores);
  scene.environment = env.texture;
  pose(0);
  renderer.compile(scene, camera);                              // shader warm-up off the scroll path
  const release = host.claim(view, { base: true });              // never takes the canvas from a view on screen

  // adaptive quality probe: a short continuous run with the model drawn (canvas still invisible)
  forceDraw = true;
  const probe = await host.probe({ ms: 600, view });             // measures the hero only (skipped if another view owns the canvas)
  forceDraw = false;
  if (probe.result === "fallback" || signal?.aborted) {
    release(); dispose();
    if (probe.result === "fallback") throw Object.assign(new Error("Live hero below the frame-time budget; the still stays."), { probe });
    throw new DOMException("Aborted", "AbortError");
  }

  const unsub = journey.subscribe((v) => {
    if (v === null) { setLive(false); return; }
    p = v;
    if (!owns()) return;                                         // the Explorer holds the canvas: the still shows
    if (!live && host.state === "ready") setLive(true);
    host.renderNow();
  });
  p = journey.progress;
  setLive(journey.enabled && host.state === "ready" && owns());
  host.invalidate();

  function dispose() {
    for (const c of clones) { c.mesh.material = c.original; c.clone.dispose(); }
    clones.length = 0;
    hidden.forEach((o) => { o.visible = true; });
    scene.remove(root);
    env?.release(); env = null;
    model.release();
  }

  return {
    get live() { return live; },
    get drawn() { return drawn; },
    get progress() { return p; },
    loadMs: Math.round(performance.now() - t0),
    url: model.url, bytes: model.bytes, variant, probe,
    hiddenIds: hidden.map((o) => o.userData.h67_id).filter(Boolean),
    camera: { vfov: VFOV, lensMm: LENS_MM, target: TARGET.toArray(), offset: OFFSET.toArray() },
    pose(q) { pose(q); return { position: camera.position.toArray(), target: TARGET.toArray() }; },
    destroy() {
      if (destroyed) return;
      destroyed = true; unsub(); setLive(false); release(); dispose();
    }
  };
}
