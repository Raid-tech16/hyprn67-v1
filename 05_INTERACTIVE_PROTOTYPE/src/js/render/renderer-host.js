// Shared 3D renderer host (M3 CP3). One WebGLRenderer and one canvas for the whole site.
//
// Ownership: views claim the host; the claim stack decides deterministically who owns the canvas.
// The most recent claim owns it; when the owner releases, the previous claimant still holding a
// claim gets it back. Only the owner renders; the canvas is moved into the owner's container.
//
// Rendering is on demand: a view calls invalidate() (next frame) or renderNow() (inside a frame that
// is already running, e.g. the journey's scroll frame, so the 3D and the CSS layers change together).
// Nothing renders continuously. Frames are skipped while the canvas is off-screen or the tab is hidden,
// and are capped at the tier's frame rate (benchmark() can run uncapped to measure capability).
//
// Recovery: a lost WebGL context pauses rendering and tells every view (they show the still); a restored
// context tells them to rebuild GPU-generated resources (environment maps), then renders again.
// Disposal is reference-counted by the claims: release() of the last claim does not destroy the
// renderer (views come and go while scrolling); dispose() does, and frees the GPU context.

// M7 CP1 refinement: rendering profiles (quality.js, contract §25.9) set the pixel ratio (with a drawing-buffer budget
// re-applied on every resize) and a detail factor that views read; setProfile() applies live. An opt-in claim trace
// (stats({ trace: true })) records claim / release / revoke / grant for the ownership investigation (M6 T46).

import * as THREE from "three";
import { TIERS, pickTier, adapt, DPR_STEPS, readProfile, resolveProfile, profileDpr, PROFILE_CHOICES, PROFILE_KEY } from "./quality.js";

export function createRendererHost({ store, tier: forcedTier = null, reportError = console.error } = {}) {
  const claims = [];                         // claim stack; owner = last
  const listeners = new Set(), profileListeners = new Set();
  let renderer = null, canvas = null, state = "idle", tier = null, step = 0;
  let raf = 0, dirty = false, lastRender = 0, visible = true, io = null, ro = null;
  let size = { w: 0, h: 0 };
  let choice = readProfile(), profile = null;
  const stats = { frames: 0, cpuMs: [], losses: 0, restores: 0, steps: [], probe: null, gpu: "" };
  const trace = [];                          // ring buffer (always on, 64 entries, no allocation per frame)
  const note = (ev, id) => { trace.push({ t: Math.round(performance.now()), ev, id, owner: claims.at(-1)?.id ?? null, n: claims.length }); if (trace.length > 64) trace.shift(); };

  const owner = () => claims.at(-1) ?? null;
  const dpr = () => profileDpr(profile, tier, step, size.w, size.h);
  function applyDpr() { if (!renderer) return; const d = dpr(); if (Math.abs(renderer.getPixelRatio() - d) > 1e-3) renderer.setPixelRatio(d); }
  const setState = (s) => { state = s; store?.set("ui", { webgl: s }); for (const f of listeners) f(s); };

  function gpuString(gl) {
    try {
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || "");
    } catch { return ""; }
  }

  function create() {
    if (renderer || state === "failed" || state === "disposed") return !!renderer;
    const cores = navigator.hardwareConcurrency || 4, memory = navigator.deviceMemory || 8;
    const pre = forcedTier ?? pickTier({ cores, memory, saveData: !!navigator.connection?.saveData });
    try {
      renderer = new THREE.WebGLRenderer({ antialias: (TIERS[pre] ?? TIERS.medium).antialias, alpha: true,
        powerPreference: "default", preserveDrawingBuffer: false, failIfMajorPerformanceCaveat: true });
    } catch (e) {
      renderer = null; setState("failed"); reportError("WebGL is not available; the still image stays.", e); return false;
    }
    canvas = renderer.domElement;
    canvas.setAttribute("aria-hidden", "true");
    canvas.dataset.h67Renderer = "";
    stats.gpu = gpuString(renderer.getContext());
    tier = forcedTier ?? pickTier({ gpu: stats.gpu, cores, memory, saveData: !!navigator.connection?.saveData });
    if (tier === "off") {                    // software rendering: keep the still
      renderer.dispose(); renderer.forceContextLoss(); renderer = null; canvas = null;
      setState("off"); return false;
    }
    renderer.setClearColor(0x000000, 0);
    renderer.autoClear = false;
    profile = resolveProfile(choice, tier);
    renderer.setPixelRatio(dpr());
    canvas.addEventListener("webglcontextlost", onLost);
    canvas.addEventListener("webglcontextrestored", onRestored);
    io = new IntersectionObserver((es) => { visible = es.at(-1).isIntersecting; if (visible && dirty) schedule(); });
    ro = new ResizeObserver(() => resize());
    document.addEventListener("visibilitychange", onVis);
    setState("ready");
    return true;
  }

  function onLost() { stats.losses++; cancelAnimationFrame(raf); raf = 0; setState("lost"); claims.forEach((c) => c.onLost?.()); }
  function onRestored() {
    stats.restores++; setState("ready");
    claims.forEach((c) => c.onRestored?.(renderer));
    resize(); invalidate();
  }
  function onVis() { if (!document.hidden && dirty) schedule(); }

  function resize() {
    const o = owner();
    if (!renderer || !o) return;
    const w = Math.round(o.container.clientWidth), h = Math.round(o.container.clientHeight);
    if (w === size.w && h === size.h) return;
    size = { w, h };
    applyDpr();                              // the profile's pixel budget depends on the drawing size
    renderer.setSize(w, h, false);           // CSS size comes from the view's stylesheet
    invalidate();
  }

  function attach(o) {
    io?.disconnect(); ro?.disconnect();
    if (!o || !canvas) return;
    o.mount ? o.mount(canvas) : o.container.appendChild(canvas);
    io.observe(o.container); ro.observe(o.container);
    size = { w: 0, h: 0 }; resize();
  }

  const canRender = () => renderer && state === "ready" && owner() && visible && !document.hidden && size.w > 0;

  function draw(now) {
    const o = owner();
    const t0 = performance.now();
    o.render(renderer, size);
    const cpu = performance.now() - t0;
    lastRender = now; dirty = false; stats.frames++;
    stats.cpuMs.push(cpu); if (stats.cpuMs.length > 120) stats.cpuMs.shift();
  }

  function frame(now) {
    raf = 0;
    if (!dirty || !canRender()) return;      // resumes from io/visibility when needed
    if (now - lastRender < 1000 / TIERS[tier].fpsCap - 2) { schedule(); return; }
    draw(now);
  }
  function schedule() { if (!raf) raf = requestAnimationFrame(frame); }
  function invalidate() { dirty = true; schedule(); }
  /** Render now if allowed (call from inside a running animation frame). Returns whether it drew. */
  function renderNow() {
    dirty = true;
    const now = performance.now();
    if (!canRender()) return false;
    if (now - lastRender < 1000 / TIERS[tier].fpsCap - 2) { schedule(); return false; }
    cancelAnimationFrame(raf); raf = 0;
    draw(now);
    return true;
  }

  /**
   * Continuous rendering for ms milliseconds, then back to on demand. capped=false measures uncapped
   * capability (limited only by the display's frame clock); capped=true applies the tier's cap.
   */
  // M5 CP4: measures one view only. It stops (null) if another view takes the canvas or the page is hidden, so a probe
  // never renders another view uncapped or folds that view's frames (or a hidden gap) into its verdict.
  function benchmark({ ms = 1000, capped = false, view = null } = {}) {
    return new Promise((resolve) => {
      const o0 = owner();
      if (!renderer || state !== "ready" || !o0 || (view && o0 !== view) || document.hidden) return resolve(null);
      const iv = [], cpu = []; let last = 0, t0 = 0, frames = 0;
      const gap = capped ? 1000 / TIERS[tier].fpsCap - 2 : 0;
      cancelAnimationFrame(raf); raf = 0;
      const tick = (now) => {
        if (!t0) t0 = now;
        if (state !== "ready" || owner() !== o0 || document.hidden) return resolve(null);
        if (now - last >= gap) {
          if (last) iv.push(now - last);
          const a = performance.now(); owner().render(renderer, size); cpu.push(performance.now() - a);
          last = now; frames++; stats.frames++;
        }
        if (now - t0 < ms) requestAnimationFrame(tick);
        else {
          const s = [...iv].sort((x, y) => x - y), c = [...cpu].sort((x, y) => x - y);
          const q = (a, f) => (a.length ? a[Math.min(a.length - 1, Math.floor(a.length * f))] : null);
          resolve({ capped, tier, dpr: renderer.getPixelRatio(), frames, fps: frames / ((now - t0) / 1000),
            intervalMedian: q(s, 0.5), intervalP95: q(s, 0.95), intervals: iv, cpuMedian: q(c, 0.5), cpuP95: q(c, 0.95) });
        }
      };
      requestAnimationFrame(tick);
    });
  }

  /**
   * Adaptive quality probe: short continuous run; step the resolution down while the median frame
   * interval misses the tier's budget; at the last step report "fallback" (the caller keeps the still).
   */
  async function probe({ ms = 600, view = null } = {}) {
    for (;;) {
      const r = await benchmark({ ms, capped: false, view });
      if (!r) return (stats.probe = { result: "skipped", tier, step });
      // a profile without adaptation (High, chosen by the presenter) is measured and reported, never stepped down
      if (!profile.adaptive) return (stats.probe = { result: "measured", tier, step, dpr: r.dpr, fps: r.fps, intervalMedian: r.intervalMedian, profile: profile.name });
      const verdict = adapt(r.intervals, { fpsCap: TIERS[tier].fpsCap, step });
      stats.steps.push({ step, dpr: r.dpr, intervalMedian: r.intervalMedian, verdict });
      if (verdict === "hold") return (stats.probe = { result: "ok", tier, step, dpr: r.dpr, fps: r.fps, intervalMedian: r.intervalMedian });
      if (verdict === "fallback") return (stats.probe = { result: "fallback", tier, step, dpr: r.dpr, fps: r.fps, intervalMedian: r.intervalMedian });
      step = Math.min(step + 1, DPR_STEPS.length - 1);
      size = { w: 0, h: 0 }; resize();
    }
  }
  /** Choose a rendering profile ("auto", "balanced", "high"); applies live. persist: keep it for this tab. */
  function setProfile(c, { persist = false } = {}) {
    if (!PROFILE_CHOICES.includes(c)) return false;
    choice = c;
    if (persist) { try { sessionStorage.setItem(PROFILE_KEY, c); } catch { /* storage unavailable: still applies */ } }
    if (!renderer) return true;                // applied when the renderer is created
    const prev = profile; profile = resolveProfile(choice, tier);
    if (prev?.name !== profile.name || prev?.adaptive !== profile.adaptive) step = 0;
    size = { w: 0, h: 0 }; resize(); invalidate();
    for (const f of profileListeners) f(profile);
    return true;
  }

  return {
    get state() { return state; },
    get tier() { return tier; },
    get renderer() { return renderer; },
    get canvas() { return canvas; },
    get owner() { return owner()?.id ?? null; },
    /** Create the renderer if needed. False when WebGL is unavailable, off or failed. */
    ensure: create,
    /**
     * Claim the canvas for a view: { id, container, render(renderer, size), mount?(canvas), onLost?(),
     * onRestored?(renderer), onRevoke?(), onGrant?() }. Returns release(). Re-claiming moves the view to the top.
     * onGrant (M4) is called when the view becomes the owner again because the claim above it was released.
     */
    claim(view, { base = false } = {}) {
      if (!create()) return () => {};
      const prev = owner();
      const i = claims.indexOf(view); if (i >= 0) claims.splice(i, 1);
      if (base && prev && prev !== view) {
        claims.unshift(view);                // M4: a base claim waits under the current owner (no revoke)
        note("claim-base", view.id);
      } else {
        claims.push(view);
        note(base ? "claim-base-top" : "claim", view.id);
        if (prev && prev !== view) { note("revoke", prev.id); prev.onRevoke?.(); }
        attach(view); invalidate();
      }
      return () => {
        const k = claims.indexOf(view); if (k < 0) { note("release-stale", view.id); return; }
        const wasOwner = k === claims.length - 1;
        claims.splice(k, 1);
        note(wasOwner ? "release-owner" : "release", view.id);
        if (wasOwner) {
          if (canvas?.parentNode) canvas.remove();
          attach(owner());
          if (owner()) { note("grant", owner().id); owner().onGrant?.(); invalidate(); }   // M4: the previous claimant takes the canvas back
        }
      };
    },
    invalidate, renderNow, benchmark, probe, setProfile,
    /** The resolved rendering profile ({ name, dprCap, maxPixels, detail, adaptive, auto? }) and the choice. */
    get profile() { return profile ?? resolveProfile(choice, tier); },
    get profileChoice() { return choice; },
    onProfile(f) { profileListeners.add(f); return () => profileListeners.delete(f); },
    onState(f) { listeners.add(f); return () => listeners.delete(f); },
    stats({ trace: withTrace = false } = {}) {
      const c = [...stats.cpuMs].sort((a, b) => a - b);
      return { state, tier, step, dpr: renderer?.getPixelRatio() ?? null, gpu: stats.gpu, frames: stats.frames,
        cpuMedian: c[Math.floor(c.length / 2)] ?? null, losses: stats.losses, restores: stats.restores,
        probe: stats.probe, steps: stats.steps.slice(), owner: owner()?.id ?? null, claims: claims.map((x) => x.id),
        memory: renderer ? { ...renderer.info.memory } : null, size: { ...size }, profile: (profile ?? resolveProfile(choice, tier)).name, profileChoice: choice,
        ...(withTrace ? { trace: trace.map((x) => ({ ...x })) } : {}) };
    },
    /** Free the GPU context and remove the canvas. The host cannot be used afterwards. */
    dispose() {
      cancelAnimationFrame(raf); raf = 0;
      io?.disconnect(); ro?.disconnect(); document.removeEventListener("visibilitychange", onVis);
      claims.splice(0).forEach((c) => c.onRevoke?.());
      if (renderer) {
        canvas.removeEventListener("webglcontextlost", onLost); canvas.removeEventListener("webglcontextrestored", onRestored);
        renderer.dispose(); renderer.forceContextLoss(); canvas.remove();
      }
      renderer = null; canvas = null; setState("disposed"); listeners.clear();
    }
  };
}
