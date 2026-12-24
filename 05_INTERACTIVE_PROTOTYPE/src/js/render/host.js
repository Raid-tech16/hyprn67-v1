// Site-level renderer host provider (M4 CP1, decision D1).
//
// M3 created the shared renderer host inside the live hero's start-up, so 3D existed only on the
// live-journey path, and a hero fallback disposed it. M4 needs the same single host for the Product
// Explorer as well, including on narrow screens and under reduced motion (on request, D14). So the host
// is now owned by this provider, not by any one view:
//
//   const lease = await provider.acquire();   // { host, release() } or { host: null, reason }
//
// - One host (one WebGLRenderer, one canvas) for the whole site, created on the first acquire.
// - Each module that uses 3D holds one lease. The last release disposes the host and frees the GPU
//   context; a failed or software-only start leaves no host and no context (the stills stay).
// - ?quality=off never loads Three.js: acquire() returns { host: null, reason } before importing it.
// - Canvas ownership inside the host is still the claim stack (renderer-host.js): leases decide whether a
//   host exists; claims decide which view draws.
//
// This module has no static Three.js import, so it can live in the initial shell (static check S8).

export function createHostProvider({ store, reportError = console.error } = {}) {
  let host = null, users = 0;

  async function acquire() {
    const { qualityOverride } = await import("./quality.js");
    const q = qualityOverride();
    if (q === "off") { store?.set("ui", { webgl: "off" }); return { host: null, reason: "forced fallback (?quality=off)", release() {} }; }
    const { createRendererHost } = await import("./renderer-host.js");
    if (!host || host.state === "disposed") host = createRendererHost({ store, tier: q, reportError });
    const h = host;
    if (!h.ensure()) {                         // no WebGL, failed or software rendering: no context exists
      const reason = `WebGL ${h.state}`;
      if (users === 0 && host === h) host = null;
      return { host: null, reason, release() {} };
    }
    users++;
    let held = true;
    return {
      host: h,
      release() {
        if (!held) return;
        held = false;
        if (--users > 0) return;
        if (host === h) host = null;
        h.dispose();
      }
    };
  }

  return {
    acquire,
    /** The current host, or null (diagnostics and tests). */
    get host() { return host; },
    /** Number of modules holding a lease. */
    get users() { return users; }
  };
}
