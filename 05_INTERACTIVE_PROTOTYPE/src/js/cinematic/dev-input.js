// Dev aid only (M7 CP1 refinement): the presenter-input overlay, loaded lazily by the story section when the URL carries
// ?dev=input. It shows the gesture detector's live decisions (raw wheel/touch samples, gestures, ignored input,
// reversals, completed and cancelled sequences) and copies the trace as JSON, so a real touchpad trace can be pasted
// back to calibrate GESTURE (sequencer.js) and replayed as a synthetic test. Never part of normal or presentation use;
// nothing is sent anywhere (the copy goes to the local clipboard on the user's own click).

export function mountInputOverlay(director) {
  const box = document.createElement("aside");
  box.setAttribute("aria-label", "Developer input trace");
  box.style.cssText = "position:fixed;left:12px;top:72px;z-index:60;width:300px;max-height:46vh;overflow:auto;padding:8px 10px;" +
    "font:12px/1.4 ui-monospace,Consolas,monospace;color:#dfe6ee;background:rgba(10,14,20,.88);border:1px solid #3a4756;border-radius:6px";
  const head = document.createElement("div"), list = document.createElement("ol"), copy = document.createElement("button"), clear = document.createElement("button");
  head.style.cssText = "display:flex;gap:6px;align-items:center;margin-bottom:6px";
  list.style.cssText = "margin:0;padding-left:18px";
  copy.type = clear.type = "button"; copy.textContent = "Copy trace (JSON)"; clear.textContent = "Mark start";
  for (const b of [copy, clear]) b.style.cssText = "font:inherit;color:inherit;background:#1d2833;border:1px solid #4a5a6a;border-radius:4px;padding:2px 6px;cursor:pointer";
  const status = document.createElement("span"); status.setAttribute("aria-live", "polite");
  head.append(copy, clear, status); box.append(head, list); document.body.append(box);
  let from = 0, shown = -1, raf = 0;
  const KEEP = new Set(["gesture", "touch", "start", "done", "ignored", "reverse", "cancel", "repeat"]);
  function render() {
    raf = requestAnimationFrame(render);
    const log = director.inputLog().filter((e) => e.t >= from);
    if (log.length === shown) return; shown = log.length;
    const tails = log.filter((e) => e.type === "tail").length, samples = log.filter((e) => e.type === "wheel" || e.type === "touchmove").length;
    status.textContent = `${samples} samples · ${tails} tail`;
    list.replaceChildren(...log.filter((e) => KEEP.has(e.type)).slice(-14).map((e) => {
      const li = document.createElement("li");
      li.textContent = `${e.type}${e.d ? (e.d > 0 ? " ↓" : " ↑") : ""} u ${e.u}${e.to !== undefined ? ` → ${e.to}` : ""}${e.dur ? ` (${e.dur} ms)` : ""}${e.why ? ` ${e.why}` : ""}`;
      return li;
    }));
  }
  copy.addEventListener("click", async () => {
    const trace = { kind: "h67-input-trace", version: 1, ua: navigator.userAgent.replace(/\s+/g, " ").slice(0, 160), dpr: devicePixelRatio,
      viewport: [innerWidth, innerHeight], events: director.inputLog().filter((e) => e.t >= from) };
    const text = JSON.stringify(trace);
    try { await navigator.clipboard.writeText(text); status.textContent = `copied ${trace.events.length} events`; }
    catch { const t = document.createElement("textarea"); t.value = text; box.append(t); t.select(); status.textContent = "select-all and copy the text box"; }
  });
  clear.addEventListener("click", () => { from = performance.now(); shown = -1; });
  render();
  return { destroy() { cancelAnimationFrame(raf); box.remove(); } };
}
