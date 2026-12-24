// Development aid only (?dev=perf; M7 CP1 refinement, performance investigation). Never loaded in normal or
// presentation use. Measures before anything is optimised:
// - GPU time per render pass where the browser exposes EXT_disjoint_timer_query_webgl2 (otherwise "unavailable");
// - long animation frames (PerformanceObserver "long-animation-frame") with script attribution;
// - frame intervals while a presenter sequence plays.
// No data leaves the page: results are read from the console or the test harness.

export function createGpuTimer(gl) {
  const ext = gl?.getExtension?.("EXT_disjoint_timer_query_webgl2");
  if (!ext) return { begin() {}, end() {}, poll() {}, report: () => ({ available: false }), dispose() {} };
  const pending = [], acc = new Map();
  let open = null;
  return {
    begin(name) { if (open) return; const q = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, q); open = { q, name }; },
    end() { if (!open) return; gl.endQuery(ext.TIME_ELAPSED_EXT); pending.push(open); open = null; },
    poll() {
      const disjoint = gl.getParameter(ext.GPU_DISJOINT_EXT);
      while (pending.length) {
        const p = pending[0];
        if (!gl.getQueryParameter(p.q, gl.QUERY_RESULT_AVAILABLE)) break;
        pending.shift();
        if (!disjoint) { const ms = gl.getQueryParameter(p.q, gl.QUERY_RESULT) / 1e6; const a = acc.get(p.name) ?? []; a.push(ms); if (a.length > 600) a.shift(); acc.set(p.name, a); }
        gl.deleteQuery(p.q);
      }
    },
    report() {
      const out = { available: true };
      for (const [k, a] of acc) { const s = [...a].sort((x, y) => x - y); out[k] = { n: s.length, median: s[s.length >> 1], p95: s[Math.floor(s.length * 0.95)] }; }
      return out;
    },
    reset() { acc.clear(); },
    dispose() { for (const p of pending) gl.deleteQuery(p.q); pending.length = 0; }
  };
}

/** Long animation frames (Chromium LoAF) with the scripts that ran in them. stop() returns the records. */
export function observeLongFrames(threshold = 50) {
  const rec = [];
  let po = null;
  try {
    po = new PerformanceObserver((l) => {
      for (const e of l.getEntries()) {
        if (e.duration < threshold) continue;
        rec.push({ t: Math.round(e.startTime), dur: Math.round(e.duration), block: Math.round(e.blockingDuration ?? 0), render: Math.round((e.renderStart ? e.startTime + e.duration - e.renderStart : 0)),
          scripts: (e.scripts ?? []).map((s) => ({ src: (s.sourceURL || "").split("/").slice(-2).join("/"), fn: s.sourceFunctionName, dur: Math.round(s.duration), type: s.invokerType })) });
      }
    });
    po.observe({ type: "long-animation-frame", buffered: false });
  } catch { po = null; }
  return { available: !!po, stop() { po?.disconnect(); return rec.slice(); } };
}
