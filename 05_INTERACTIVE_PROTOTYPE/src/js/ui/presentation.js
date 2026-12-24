// Presentation Mode and Explore Mode (M3 CP2; M7 CP4 mode boundary).
// - Same sections, components, data and state in both modes; the mode changes the chrome and the scroll behaviour.
// - Explore: natural document scrolling, no snapping, no key overrides; every section is available.
// - Present (CP4, Director 4.9): Arrival and the eight-act story only. The functional sections are never reached by
//   stepping, scrolling, keys or the scrollbar (they are hidden and the page is held at the story's end); choosing one
//   deliberately (a link, the index, history, a deep link) switches to Explore first. Stepping uses the router (one
//   history entry per section step, amendment C) and, inside the story, the story's own presenter stops.
// - Presenter bar: Previous, the current act and stop, Next, Play/Pause (cinematic playback, independent of the
//   timer), the timer and Exit. Restart, show/hide timer and rendering quality sit in the index's presenter group.

import { PITCH, PITCH_TOTAL_S, PITCH_UNALLOCATED_S, PITCH_STATUS, PRESENT_SECTIONS, clock } from "../content/pitch.js";
import { h } from "./nav.js";

const STORAGE_KEY = "h67.mode";
const TIMER_KEY = "h67.timer";
const MODES = new Set(["explore", "present"]);
const PENDING_MS = 1200;     // a step still scrolling counts as the current stop for this long

export function readSavedMode() {
  try { const m = sessionStorage.getItem(STORAGE_KEY); return MODES.has(m) ? m : null; } catch { return null; }
}

export function createPresentation({ store, router, sections, root = document.documentElement }) {
  const order = PRESENT_SECTIONS.filter((id) => sections.byId.has(id));
  const inPresent = new Set(order);
  const present = () => store.get().ui.mode === "present";

  // ---------- stepping ----------
  let pending = null, pendingAt = 0, stepper = null, story = null;
  const current = () => (pending && performance.now() - pendingAt < PENDING_MS ? pending : store.get().ui.activeSection);
  function step(delta) {
    if (stepper?.(delta, current(), performance.now() - pendingAt < PENDING_MS)) return true;   // M7: the story's stops
    const i = order.indexOf(current());
    const j = Math.min(order.length - 1, Math.max(0, (i < 0 ? 0 : i) + delta));
    if (i === j) return false;
    pending = order[j]; pendingAt = performance.now();
    return router.navigateTo(order[j]);
  }

  // ---------- presenter bar ----------
  const label = h("span.pitch__label");
  const numEl = h("span.pitch__num");
  const prev = h("button.btn.btn--sm.pitch__prev", { type: "button", "aria-label": "Previous" }, h("span", { "aria-hidden": "true" }, "←"), " Prev");
  const next = h("button.btn.btn--sm.pitch__next", { type: "button", "aria-label": "Next" }, "Next ", h("span", { "aria-hidden": "true" }, "→"));
  const playBtn = h("button.btn.btn--sm.pitch__play", { type: "button", "aria-pressed": "false", title: "Pause or resume the animation (P)" }, "Play");
  const clockEl = h("span.pitch__clock", { role: "timer", "aria-label": "Elapsed time", "aria-live": "off" }, "0:00");
  const startBtn = h("button.btn.btn--sm.btn--ghost.pitch__start", { type: "button", "aria-pressed": "false", title: "Start or pause the timer" }, "Start timer");
  const exitBtn = h("button.btn.btn--ghost.btn--sm.pitch__exit", { type: "button" }, "Exit");
  const segs = PITCH.map((p) => h("span.pitch__seg", { dataset: { id: p.id }, title: p.id === "arrival" ? "Arrival" : `Act ${p.id}`, style: `flex-grow:${p.s}` }));
  const rest = h("span.pitch__rest", { style: `flex-grow:${PITCH_UNALLOCATED_S}` });   // left empty, so the acts keep their own length on the track
  const marker = h("span.pitch__marker");
  const bar = h("div.pitch", { role: "region", "aria-label": "Presentation controls", hidden: true },
    h("div.pitch__track", { "aria-hidden": "true" }, segs, rest, marker),
    h("div.pitch__inner", {},
      h("div.pitch__nav", {}, prev, h("p.pitch__stop", {}, numEl, label), next, playBtn),
      h("div.pitch__time", {},
        h("span.pitch__clockset", {}, clockEl, h("span.pitch__total", {}, `/ ${clock(PITCH_TOTAL_S)}`), startBtn),
        exitBtn)),
    h("p.visually-hidden", {}, PITCH_STATUS));
  document.body.append(bar);

  // presenter settings (shown in the index drawer's presenter group)
  const restartBtn = h("button.btn.btn--sm", { type: "button", "data-close": true }, "Restart presentation");
  const hideBtn = h("button.btn.btn--ghost.btn--sm.pitch__hide", { type: "button", "aria-pressed": "false", title: "Hide the timer while the screen is shared" }, "Hide timer");
  const quality = h("div.index__quality");
  const settings = h("div.index__group.index__presenter", {}, h("h3.t-eyebrow", {}, "Presenter"), restartBtn, hideBtn, quality);

  // The real bar height feeds --pitch-h, so immersive frames end above the bar (C02).
  const syncBarH = () => root.style.setProperty("--pitch-h", bar.hidden ? "0px" : `${bar.getBoundingClientRect().height}px`);
  const barRO = new ResizeObserver(syncBarH);
  barRO.observe(bar);

  function setTimerHidden(on) {
    bar.toggleAttribute("data-timer-hidden", on);
    hideBtn.textContent = on ? "Show timer" : "Hide timer";
    hideBtn.setAttribute("aria-pressed", String(on));
    try { sessionStorage.setItem(TIMER_KEY, on ? "hidden" : "shown"); } catch { /* storage unavailable */ }
  }
  let savedTimer = null;
  try { savedTimer = sessionStorage.getItem(TIMER_KEY); } catch { /* storage unavailable */ }
  setTimerHidden(savedTimer === "hidden");
  hideBtn.addEventListener("click", () => setTimerHidden(!bar.hasAttribute("data-timer-hidden")));

  // ---------- timer: a real stopwatch; it never moves the page and never follows playback ----------
  let running = false, startedAt = 0, banked = 0, tick = 0;
  const elapsed = () => banked + (running ? (performance.now() - startedAt) / 1000 : 0);
  function paintTimer() {
    const e = elapsed();
    clockEl.textContent = clock(e);
    marker.style.left = `${Math.min(100, (e / PITCH_TOTAL_S) * 100)}%`;
    bar.toggleAttribute("data-over", e > PITCH_TOTAL_S);
  }
  function setRunning(on) {
    if (on === running) return;
    if (on) { startedAt = performance.now(); tick = setInterval(paintTimer, 500); }
    else { banked = elapsed(); clearInterval(tick); }
    running = on;
    startBtn.textContent = on ? "Pause timer" : banked > 0 ? "Resume timer" : "Start timer";
    startBtn.setAttribute("aria-pressed", String(on));
    paintTimer();
  }
  function resetTimer() { setRunning(false); banked = 0; startBtn.textContent = "Start timer"; paintTimer(); }
  startBtn.addEventListener("click", () => setRunning(!running));
  prev.addEventListener("click", () => step(-1));
  next.addEventListener("click", () => step(1));
  exitBtn.addEventListener("click", () => setMode("explore"));

  // ---------- Play/Pause: the story's animation only (the timer is separate) ----------
  function playPause() {
    if (!present()) return false;
    if (story?.toggle && current() === "story") return story.toggle();
    return step(1);                                     // at Arrival, Play begins the story
  }
  playBtn.addEventListener("click", () => playPause());

  function restart() {
    resetTimer();
    story?.cancel?.();
    router.navigateTo(order[0], { smooth: false });
  }
  restartBtn.addEventListener("click", () => { if (!present()) setMode("present"); restart(); });

  // ---------- keys (Presentation Mode only; never while typing or in a dialog) ----------
  const typing = (t) => t?.closest?.("input, select, textarea, [contenteditable=''], [contenteditable='true'], [data-captures-keys]");
  function onKey(e) {
    if (!present() || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (typing(e.target) || document.querySelector("dialog[open]")) return;
    if (e.key === "p" || e.key === "P") { e.preventDefault(); if (!e.repeat) playPause(); return; }
    const d = { ArrowRight: 1, PageDown: 1, ArrowLeft: -1, PageUp: -1 }[e.key];
    if (d) { e.preventDefault(); if (!e.repeat) step(d); return; }   // a held key never skips ahead
    if (e.key === "End" || e.key === "Home") e.preventDefault();   // no jump past the presenter's control
  }
  document.addEventListener("keydown", onKey);

  // ---------- the mode boundary ----------
  // Deliberately choosing a section that Presentation Mode does not show (a link, the index, Back/Forward, a deep
  // link) switches to Explore first; nothing incidental (stepping, wheel, keys, scrollbar) ever reaches one.
  router.setGuard?.((id) => { if (present() && !inPresent.has(id)) setMode("explore"); });
  // The page never scrolls past the story's end in Presentation Mode (the story holds its final frame itself; this is
  // the static-composition bound).
  const last = () => sections.byId.get(order.at(-1))?.el;
  function bound() {
    if (!present()) return;
    const el = last(); if (!el) return;
    const max = Math.max(0, el.getBoundingClientRect().bottom + scrollY - innerHeight);
    if (scrollY > max + 1) scrollTo({ top: max, behavior: "instant" });
  }
  addEventListener("scroll", bound, { passive: true });

  // ---------- mode ----------
  function setMode(mode) {
    if (!MODES.has(mode)) return false;
    try { sessionStorage.setItem(STORAGE_KEY, mode); } catch { /* storage unavailable: mode still applies */ }
    const was = store.get().ui.mode;
    const ok = store.set("ui", { mode });
    if (mode === "present" && was !== "present" && !inPresent.has(store.get().ui.activeSection)) router.navigateTo(order[0], { smooth: false });
    return ok;
  }
  function render(state) {
    const { mode, activeSection } = state.ui;
    root.dataset.mode = mode;
    bar.hidden = mode !== "present";
    syncBarH();
    if (mode !== "present") setRunning(false);
    if (pending && activeSection === pending) pending = null;
    const id = current() ?? order[0];
    const info = id === "story" ? story?.info?.() ?? null : null;
    const sec = sections.byId.get(id);
    numEl.textContent = info ? `${String(info.k).padStart(2, "0")}/${String(info.n).padStart(2, "0")}` : "";
    label.textContent = info ? info.label : sec?.label ?? "";
    prev.disabled = id === order[0] && !(info && info.k > 0);
    next.disabled = !!info && info.atEnd;
    const playing = !!info?.running && !info.paused;
    playBtn.textContent = info?.paused ? "Resume" : playing ? "Pause" : "Play";
    playBtn.setAttribute("aria-pressed", String(playing));
    playBtn.disabled = !!info && info.atEnd && !info.running;
    const seg = info?.act ?? (id === "story" ? "I" : "arrival");
    for (const s of segs) s.toggleAttribute("data-current", s.dataset.id === seg);
    for (const b of document.querySelectorAll('[data-action="present"]')) b.setAttribute("aria-pressed", String(mode === "present"));
  }
  render(store.get());
  const unsub = store.subscribe((s, slice) => { if (slice === "ui" || slice === "cinematic") render(s); });

  // [data-action="start"] enters Presentation Mode and begins the journey; [data-action="present"] toggles the mode
  function onAction(e) {
    if (e.target.closest('[data-action="start"]')) {
      setMode("present");
      router.navigateTo(order[0], { smooth: false });
      requestAnimationFrame(() => requestAnimationFrame(() => step(1)));
      return;
    }
    const b = e.target.closest('[data-action="present"]');
    if (b) setMode(store.get().ui.mode === "present" ? "explore" : "present");
  }
  document.addEventListener("click", onAction);

  return {
    setMode, step, bar, settings, quality, playPause, restart, setStepper: (f) => { stepper = f; },
    /** The story registers { info(), toggle(), cancel() } so the bar shows its act and stop and Play/Pause controls it. */
    setStory: (s) => { story = s; render(store.get()); },
    sync: () => render(store.get()),
    timer: { elapsed, start: () => setRunning(true), pause: () => setRunning(false), reset: resetTimer, setHidden: setTimerHidden },
    destroy() { unsub(); setRunning(false); barRO.disconnect(); document.removeEventListener("keydown", onKey); document.removeEventListener("click", onAction); removeEventListener("scroll", bound); bar.remove(); root.style.removeProperty("--pitch-h"); }
  };
}
