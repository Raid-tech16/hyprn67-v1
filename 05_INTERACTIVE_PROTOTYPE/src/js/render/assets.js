// Asset access (M3 CP1, CP3). One manifest, one promise cache: each file is fetched and parsed once per page.
// CP1: data files. CP3: frozen GLBs, loaded in place from the manifest paths (same origin, no network
// beyond the local server), parsed once per variant and shared by reference count (acquireModel).

const ROOT = new URL("../../", import.meta.url);          // website root (05_INTERACTIVE_PROTOTYPE/src/)
const MANIFEST_URL = new URL("data/asset-manifest.json", ROOT);
const cache = new Map();                                  // absolute URL -> Promise

export class AssetError extends Error {
  constructor(key, url, cause) { super(`Asset "${key}" could not be loaded (${url})`); this.key = key; this.url = url; this.cause = cause; }
}

function fetchJSON(url, key) {
  const href = String(url);
  if (!cache.has(href)) {
    const p = fetch(href)
      .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      .catch((e) => { cache.delete(href); throw new AssetError(key, href, e); });  // allow a retry after failure
    cache.set(href, p);
  }
  return cache.get(href);
}

export const manifest = () => fetchJSON(MANIFEST_URL, "manifest");

/** Resolve a manifest path to an absolute URL (paths are relative to the website root). */
export const resolve = (path) => new URL(path, ROOT);

/** Load a data file by manifest key, e.g. getData("financial_dataset"). */
export async function getData(key) {
  const m = await manifest();
  const entry = m.data[key];
  if (!entry) throw new AssetError(key, "(not in manifest)");
  return fetchJSON(resolve(entry.path), key);
}

/** Manifest entry for a GLB variant (no download). Variant policy: INTEGRATION_CONTRACTS.md §6. */
export async function glbEntry(variant = "balanced") {
  const m = await manifest();
  const e = m.glb[variant];
  if (!e) throw new AssetError(`glb:${variant}`, "(not in manifest)");
  return { ...e, url: resolve(e.path) };
}

// ---- GLB models (CP3) ----------------------------------------------------------------------------
// One entry per variant: { refs, ctl, promise, gltf }. acquireModel() adds a reference and resolves with
// the shared glTF; release() drops it, and the last release disposes the GPU-side geometry and
// materials (or aborts the download if it has not finished). An acquirer whose AbortSignal fires
// before the model arrives is released at once and never receives it (stale-request protection).
// Views that need the same variant at the same time clone gltf.scene (geometry and materials shared).

const models = new Map();
let loaderP = null;
const gltfLoader = () => (loaderP ??= import("three/addons/loaders/GLTFLoader.js").then((m) => new m.GLTFLoader()));

export function disposeObject(root) {
  const mats = new Set();
  root.traverse((o) => {
    o.geometry?.dispose();
    if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => mats.add(m));
  });
  for (const m of mats) { for (const v of Object.values(m)) if (v?.isTexture) v.dispose(); m.dispose(); }
}

/** Variants currently held, with reference counts (diagnostics and tests). */
export const modelRefs = () => Object.fromEntries([...models].map(([k, e]) => [k, { refs: e.refs, loaded: !!e.gltf, bytes: e.bytes ?? null }]));

export function acquireModel(variant = "balanced", { signal } = {}) {
  let e = models.get(variant);
  if (!e) {
    e = { refs: 0, ctl: new AbortController(), gltf: null, bytes: null, url: null };
    const entry = e;
    entry.promise = (async () => {
      const g = await glbEntry(variant);
      entry.url = String(g.url);
      const r = await fetch(g.url, { signal: entry.ctl.signal });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const buf = await r.arrayBuffer();
      entry.bytes = buf.byteLength;
      const gltf = await (await gltfLoader()).parseAsync(buf, "");
      if (entry.refs === 0) { disposeObject(gltf.scene); throw new DOMException("Aborted", "AbortError"); }
      entry.gltf = gltf;
      return gltf;
    })();
    entry.promise.catch(() => { if (models.get(variant) === entry) models.delete(variant); });
    models.set(variant, entry);
  }
  const entry = e;
  entry.refs++;
  let held = true;
  const release = () => {
    if (!held) return;
    held = false;
    if (--entry.refs > 0) return;
    if (models.get(variant) === entry) models.delete(variant);
    if (entry.gltf) { disposeObject(entry.gltf.scene); entry.gltf = null; } else entry.ctl.abort();
  };
  return new Promise((resolve, reject) => {
    const onAbort = () => { release(); reject(new DOMException("Aborted", "AbortError")); };
    if (signal?.aborted) return onAbort();
    signal?.addEventListener("abort", onAbort, { once: true });
    entry.promise.then(
      (gltf) => { signal?.removeEventListener("abort", onAbort); if (held) resolve({ gltf, url: entry.url, bytes: entry.bytes, release }); },
      (err) => {
        signal?.removeEventListener("abort", onAbort);
        if (!held) return;
        held = false; entry.refs--;
        reject(err?.name === "AbortError" ? err : new AssetError(`glb:${variant}`, entry.url ?? variant, err));
      });
  });
}