// Shared studio environment map (M4 CP1, decision D2). One procedural PMREM environment per renderer,
// shared by every 3D view (live hero, Product Explorer) and reference-counted: the last release frees it.
// Each view keeps its own direct lights (the hero's studio rig; the Explorer's neutral inspection rig),
// so the two views share one environment texture but not one lighting setup.
//
// The softboxes copy the approved M1b studio world (render_m1b.py SOFTBOXES): direction, half-angle and
// strength, scaled by ENV_K for visual tuning (moved unchanged from hero-view.js, M3 CP3). These are
// visual lighting parameters, not engineering values; static check S3 records the file-scoped exemption.
//
// Context loss: the PMREM render target lives on the GPU. After a restore, the first view to call
// refresh(epoch) rebuilds it; later views with the same epoch get the rebuilt texture.

import * as THREE from "three";

const SOFTBOXES = [
  [[-0.45, 0.02, 0.88], 38, 3.2], [[0.0, 1.0, -0.25], 42, 4.5], [[0.92, -0.05, 0.38], 14, 6.0],
  [[0.55, 0.12, -0.83], 30, 1.6], [[0.15, -0.30, 0.95], 34, 0.45], [[-0.80, -0.05, -0.45], 22, 1.4]
];
const ENV_K = 0.32;                                               // softbox radiance scale (visual tuning)
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

function studioEnvironment(renderer) {
  const env = new THREE.Scene();
  const geo = new THREE.SphereGeometry(5, 32, 16);
  const pos = geo.attributes.position, col = [];
  for (let i = 0; i < pos.count; i++) { const y = pos.getY(i) / 5; const v = 0.003 + 0.010 * clamp01((y + 0.2) / 1.2); col.push(v, v, v * 1.05); }
  geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  const dome = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ side: THREE.BackSide, vertexColors: true }));
  env.add(dome);
  const quads = [];
  for (const [d, half, s] of SOFTBOXES) {
    const dir = new THREE.Vector3(...d).normalize();
    const size = 2 * 4 * Math.tan(THREE.MathUtils.degToRad(half));
    const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ color: new THREE.Color().setScalar(s * ENV_K) }));
    m.position.copy(dir.multiplyScalar(4)); m.lookAt(0, 0, 0);
    env.add(m); quads.push(m);
  }
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(env, 0.035);
  pm.dispose();
  geo.dispose(); dome.material.dispose(); quads.forEach((q) => { q.geometry.dispose(); q.material.dispose(); });
  return rt;
}

const entries = new WeakMap();                                    // renderer -> { rt, refs, epoch }

/** Diagnostics and tests: reference count and whether the texture exists for this renderer. */
export function environmentRefs(renderer) {
  const e = entries.get(renderer);
  return e ? { refs: e.refs, built: !!e.rt, epoch: e.epoch } : { refs: 0, built: false, epoch: null };
}

/**
 * Acquire the shared environment for a renderer. Returns { texture, refresh(epoch), release() }.
 * epoch: the host's context-restore count, so a rebuild after a restore happens once per restore.
 */
export function acquireEnvironment(renderer, epoch = 0) {
  let e = entries.get(renderer);
  if (!e) { e = { rt: null, refs: 0, epoch }; entries.set(renderer, e); }
  if (!e.rt) { e.rt = studioEnvironment(renderer); e.epoch = epoch; }
  e.refs++;
  const entry = e;
  let held = true;
  return {
    get texture() { return entry.rt?.texture ?? null; },
    refresh(ep) {
      if (!held) return null;
      if (entry.epoch !== ep || !entry.rt) { entry.rt?.dispose(); entry.rt = studioEnvironment(renderer); entry.epoch = ep; }
      return entry.rt.texture;
    },
    release() {
      if (!held) return;
      held = false;
      if (--entry.refs > 0) return;
      entry.rt?.dispose(); entry.rt = null;
      if (entries.get(renderer) === entry) entries.delete(renderer);
    }
  };
}
