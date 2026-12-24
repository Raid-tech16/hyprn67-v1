// Story orchestrator (M7 CP1; CP1 refinement). Reads the scroll position, derives u (fr), and drives everything else
// from it: text choreography, composition (compose.js), the 3D stage (or the 2D fallback), the act index, the
// presenter's narrative control, the Explore handovers and the return chip. It writes only store.cinematic (beat, act,
// returnTo); every other slice is touched only through the handover manager, which captures before it changes anything
// (controller.js).
//
// Explore Mode: native scroll throughout (no listener on wheel or touch, no snapping, nothing plays by itself).
// Presentation Mode (CP1 refinement, contract §25.7): "continuous cinematic experience for the audience, controlled
// narrative progression for the presenter". Inside the presenter span (Arrival top, story card, the eight major holds,
// the Product Explorer's top) one intentional gesture or key plays ONE authored sequence to the next stop over its
// authored duration (sequencer.js), whatever the gesture's speed; momentum never starts a second sequence; same-
// direction input during a sequence is ignored (never queued); opposite input reverses; deliberate navigation (act
// index, Skip, return chip, links, history, Exit) cancels at once. The sequence drives u; u drives everything, so
// reversibility and direct jumps are unchanged. Ambient life runs on its own clock and never changes the narrative.
//
// CP4 (Director 4.2, 4.9): the presenter stops are Arrival, the card and the major holds only; a pass-through beat
// (BEATS[].pass) plays inside the sequence that crosses it, each beat keeping its authored duration and a short drift
// through its plateau (knotted path). The final hold is the end of Presentation Mode: forward input there is swallowed
// and the page is held at it, so the final frame stays. Play/Pause freezes the running sequence and the ambient clock,
// independent of the presenter timer.

import { BEATS, TEXT, ACTS, TRACK_END, HOLD_FR, SEQ, MARKERS, MARKER_IN, MARKER_OUT, SHEET } from "../content/story.js";
import { buildTrack, ramp, window4, ease } from "./track.js";
import { createText } from "./text.js";
import { createAmbient } from "./ambient.js";
import { createHandovers } from "./controller.js";
import { createGestureDetector, createSequence, nextStop, wheelDelta } from "./sequencer.js";
import { createComposer } from "./compose.js";

const STOP_TOL = 0.03, EDGE = 0.05;                      // fr: stop tolerance; story-edge tolerance for section stepping
const DWELL = 1600;                                       // ms: drift through a pass-through beat's plateau (default)
const KEYS = { ArrowDown: 1, " ": 1, ArrowUp: -1 };     // → / ← / PageDown / PageUp arrive through presentation.step
/** Visibility 0..1 of an annotation at u (entrance, recede once the statement is in, exit). */
export const markerK = (u, m) => ramp(u, m.at, m.at + MARKER_IN) * (1 - ramp(u, m.out, m.out + MARKER_OUT)) * (m.recede ? 1 - (1 - m.recede[2]) * ramp(u, m.recede[0], m.recede[1]) : 1);

export function createDirector({ el, pin, layer, hud, markersEl, chip, store, router, sections, journey, presentation, reportError = console.error }) {
  const track = buildTrack(BEATS, { hold: HOLD_FR, end: TRACK_END });
  const text = createText(layer, TEXT);
  const handovers = createHandovers({ store, sections });
  const compose = createComposer({ pin, layer, fixed: () => [hud.root, document.querySelector(".pitch"), chip.root] });
  const framed = track.beats.filter((b) => b.frame);
  compose.setTargets(framed.map((b) => ({ key: b.id, els: text.els(b.id, b.frame.clear) })));
  let stage = null, timeline = null, on = false, u = -1, lastU = null, frameH = 1, start = 0, navH = 0, raf = 0, destroyed = false;
  let beatId = null, returnTo = null, uBefore = -1, maskDirty = true, sheetK = -1;
  const holds = track.beats.filter((b) => !b.pass);
  const actTitle = new Map(ACTS.map((a) => [a.id, a.title]));
  const stats = { updates: 0, frames: 0, claims: 0, steps: 0, sequences: 0, completed: 0, ignored: 0, reversed: 0, cancelled: 0, gestures: 0, swallowed: 0, collisions: 0 };
  const markerRecs = [...markersEl.children].map((m, i) => ({ el: m, id: MARKERS[i]?.id, ringR: 18, lw: 120, lh: 18 }));
  const devInput = /[?&]dev=[\w,]*\binput\b/.test(location.search) || !!globalThis.H67_TEST?.input;   // dev/test only
  const inputLog = [];

  // ---------------------------------------------------------------- geometry (measured on resize, never per frame)
  const ids = sections?.sections?.map((s) => s.id) ?? [];
  const beforeStory = ids[ids.indexOf("story") - 1] ?? null;
  const secEl = (id) => (id ? document.getElementById(id) : null);
  function measure() {
    on = !!journey?.enabled && getComputedStyle(el).getPropertyValue("--story-fr").trim() !== "";
    el.toggleAttribute("data-cine", on);
    if (!on) { cancel("off"); stage?.unclaim(); ambient.set(false); syncInput(); return; }
    frameH = pin.clientHeight || 1;
    navH = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
    start = Math.round(el.getBoundingClientRect().top + scrollY - navH);
    const uTop = (s) => (s ? (Math.max(0, Math.round(s.getBoundingClientRect().top + scrollY - navH)) - start) / frameH : null);
    uBefore = uTop(secEl(beforeStory)) ?? -1;
    // label sizes, read once per resize with the markers shown for one synchronous read (no paint in between)
    const hid = markersEl.hasAttribute("data-on"), was = markerRecs.map((m) => m.el.hidden);
    markersEl.setAttribute("data-on", ""); for (const m of markerRecs) m.el.hidden = false;
    for (const m of markerRecs) { const l = m.el.querySelector(".cine-marker__l"), r = m.el.querySelector(".cine-marker__ring"); m.lw = l?.offsetWidth || m.lw; m.lh = l?.offsetHeight || m.lh; m.ringR = (r?.offsetWidth || 36) / 2; }
    markersEl.toggleAttribute("data-on", hid); markerRecs.forEach((m, i) => { m.el.hidden = was[i]; });
    compose.measure(); maskDirty = true;
    lastU = null; update(); syncInput();
  }
  const uAt = () => (scrollY - start) / frameH;
  const yOf = (q) => Math.round(start + q * frameH);
  /** Presenter stops (u): Arrival top, the story card, the major holds (CP4: the final hold is the last stop). */
  const stops = () => [uBefore, 0, ...holds.map((b) => track.stop(b))];
  const lastStop = () => track.stop(holds.at(-1));
  /**
   * The forward path to stop i (i >= 2): every beat after the previous hold up to hold i, each piece with its authored
   * duration; a pass-through beat adds its drift through the plateau. { dur, knots } (knots: sequencer.knotU).
   */
  function pathTo(i) {
    if (i < 2) return { dur: SEQ.arrival, knots: null };
    const to = holds[i - 2], from = i > 2 ? holds[i - 3] : null;
    const a = from ? track.beats.indexOf(from) + 1 : 0, z = track.beats.indexOf(to);
    const pieces = []; let uu = from ? track.stop(from) : 0;
    for (let j = a; j <= z; j++) {
      const b = track.beats[j], s = track.stop(b);
      pieces.push([b.dur ?? 2400, s, true]); uu = s;
      if (b.pass) { const e = b.start + b.span; pieces.push([b.dwell ?? DWELL, e, false]); uu = e; }
    }
    const dur = pieces.reduce((t, p) => t + p[0], 0) || 1;
    let t = 0; const knots = [[0, from ? track.stop(from) : 0, true]];
    for (const [d, q, e] of pieces) { t += d; knots.push([t / dur, q, e]); }
    return { dur, knots: knots.length > 2 ? knots : null };
  }
  /** Authored duration (ms) of the sequence that arrives at stop i (forward). */
  const durTo = (i) => pathTo(i).dur;

  // ---------------------------------------------------------------- per frame
  function update() {
    raf = 0;
    if (!on || destroyed) return;
    u = seqU ?? uAt();
    if (u !== lastU) {
      lastU = u;
      stats.updates++;
      el.style.setProperty("--u", u.toFixed(4));
      const sh = ease(ramp(u, SHEET[0], SHEET[1])) * (1 - ramp(u, SHEET[2], SHEET[3]));   // IV.4 comparison sheet wipe (3D and 2D)
      if (sh !== sheetK) { sheetK = sh; el.style.setProperty("--sheet", sh.toFixed(3)); }
      if (text.update(u)) { compose.refresh(); maskDirty = true; }
      const loc = track.locate(u);
      const b = u < 0 ? null : u > TRACK_END ? "out" : loc.beat.id;
      if (b !== beatId) {
        beatId = b;
        const beat = track.byId.get(b);
        store.set("cinematic", { beat: b, act: beat?.act ?? null });
        hud.beat.textContent = beat ? `${beat.id} · ${beat.label}` : "";
        for (const a of hud.acts) a.toggleAttribute("aria-current", a.dataset.act === beat?.act);
      }
      const ex = loc.beat.explore;
      const showChip = !!ex && loc.phase === "hold" && u <= TRACK_END && !present();   // CP4: Explore Mode only
      if (hud.explore.hidden === showChip) { hud.explore.hidden = !showChip; compose.refresh(); }
      if (showChip) { hud.explore.textContent = `${ex.label} →`; hud.explore.dataset.beat = loc.beat.id; }
      if (timeline) {
        const st = timeline.at(u);
        stage.pose?.(st);                                              // CP2: frame the product where it is (lift, explode)
        frameSubject(st);
        if (maskDirty) { stage.setMask?.(compose.mask()); maskDirty = false; }
        stage.setState(st);
      }
      claimFor(u);
      placeMarkers();
    }
    if (stage?.claimed) stage.host.renderNow();
  }
  /** Camera-aware composition: keep the product clear of its hold's text (BEATS[].frame; compose.solve). */
  function frameSubject(st) {
    for (const b of framed) {
      const f = b.frame, w = window4(u, f.from, f.to, b.end, b.end + 0.15);
      if (w <= 0) continue;
      const s = compose.solve(stage.subjectNdc?.(st.camera) ?? null, f, b.id);
      if (!s) continue;
      const pick = f.side === "left" ? Math.min : Math.max;           // never less clearance than the authored shift
      st.camera.shift += w * (pick(st.camera.shift, s.x) - st.camera.shift);
      st.camera.shiftY += w * (pick(st.camera.shiftY, s.y) - st.camera.shiftY);
      st.frame = { beat: b.id, w, fits: s.fits };
    }
  }
  function claimFor(q) {
    if (!stage) return;
    // The pin is fully on screen for 0 <= u <= TRACK_END and gone by TRACK_END + 1. The story only takes the canvas
    // from the hero's base claim (or an idle host): it never revokes a section view that is on screen (Explorer, TMC).
    const want = q > 0.0005 && q < TRACK_END + 0.75;
    const free = stage.host.owner === null || stage.host.owner === "hero" || stage.host.owner === "story";
    if (want && !stage.claimed && free) { stage.claim(); stats.claims++; }
    else if (!want && stage.claimed) stage.unclaim();
  }
  function placeMarkers() {
    const ks = MARKERS.map((m) => markerK(u, m));
    const any = ks.some((k) => k > 0);
    markersEl.toggleAttribute("data-on", any);
    if (!any) { for (const m of markerRecs) m.el.hidden = true; return; }
    // 3D: each annotation follows its stage anchor (I.3 corridor points; III.4 catalogue subsystem centres);
    // 2D fallback: the authored frame fractions
    const pts = stage
      ? stage.toScreen(MARKERS.map((m, i) => (ks[i] > 0 ? stage.anchor?.(m.anchor) ?? null : null) ?? [0, -1e4, 0]))
      : MARKERS.map((m) => ({ x: m.p2d[0] * pin.clientWidth, y: m.p2d[1] * frameH }));
    stats.collisions += compose.place(markerRecs, pts, ks, u);
  }
  const schedule = () => { if (!raf && !ambient.running) raf = requestAnimationFrame(update); };

  // ambient life: only while the story frame can be seen. Its frame also advances a running presenter sequence, so the
  // new u and the ambient time land in the same rendered frame.
  const ambient = createAmbient({ onFrame: (t, now) => { stats.frames++; tick(now); stage?.setAmbient(t); update(); ensureLoop(); } });
  const io = new IntersectionObserver((es) => { const vis = es.at(-1).isIntersecting; ambient.set(vis && on && !!stage); ensureLoop(); if (vis) schedule(); }, { threshold: 0 });
  io.observe(pin);

  // ---------------------------------------------------------------- presenter sequences (contract §25.7)
  const seq = createSequence(), gesture = createGestureDetector();
  let seqU = null, seqRaf = 0, lastSetY = null, segRec = null;
  const present = () => store.get().ui.mode === "present";
  const root = document.documentElement;
  const note = (type, d = 0, extra = null) => { if (devInput) { inputLog.push({ t: Math.round(performance.now()), type, d, u: +u.toFixed(3), ...extra }); if (inputLog.length > 400) inputLog.shift(); } };
  const sync = () => presentation?.sync?.();
  function begin(from, to, dur, back, knots = null) {
    seq.start(from, to, dur, performance.now(), back, knots);
    ambient.freeze(false); delete root.dataset.paused;
    seqU = from; lastSetY = scrollY; root.dataset.seq = "";
    stats.sequences++; note("start", Math.sign(to - from), { to: +to.toFixed(3), dur: Math.round(dur) });
    ensureLoop(); sync();
  }
  /** Play the segment [lo, hi] (forward authored duration fwd) towards d, from the current u. A full forward run
   *  from the segment's start follows the knotted path through its pass-through beats. */
  function playSeg(lo, hi, fwd, d, knots = null) {
    segRec = { lo, hi, fwd };
    const to = d > 0 ? hi : lo, back = d > 0 ? lo : hi;
    const full = d > 0 ? fwd : fwd * SEQ.reverse;
    const frac = Math.min(1, Math.abs(to - u) / (Math.abs(hi - lo) || 1));
    begin(u, to, full * frac, back, d > 0 && frac > 0.999 ? knots : null);
  }
  function endSeq() {
    seqU = null; lastSetY = null; delete root.dataset.seq;
    cancelAnimationFrame(seqRaf); seqRaf = 0; lastU = null; schedule(); sync();
  }
  /** Play/Pause (CP4): freeze or resume the running sequence and ambient life. Returns the new paused state. */
  function setPaused(on) {
    const now = performance.now();
    if (on) { seq.pause(now); ambient.freeze(true); root.dataset.paused = ""; note("pause"); }
    else { seq.resume(now); ambient.freeze(false); delete root.dataset.paused; note("resume"); }
    lastSetY = scrollY; ensureLoop(); schedule(); sync();
    return on;
  }
  const paused = () => seq.paused || ambient.frozen;
  const togglePause = () => setPaused(!paused());
  function cancel(why = "override") {
    if (ambient.frozen && why !== "pause") { ambient.freeze(false); delete root.dataset.paused; sync(); }
    if (!seq.running) return;
    seq.end(); stats.cancelled++; note("cancel", 0, { why }); endSeq();
  }
  function tick(now) {
    if (!seq.running || seq.paused) return;
    if (lastSetY !== null && Math.abs(scrollY - lastSetY) > 2) { cancel("external scroll"); return; }   // the reader or a navigation moved the page
    const r = seq.at(now);
    seqU = r.u;
    const y = yOf(r.u);
    if (Math.abs(scrollY - y) >= 0.5) scrollTo({ top: y, behavior: "instant" });
    lastSetY = scrollY;
    if (r.done) { seq.end(); stats.completed++; note("done"); endSeq(); seqU = null; }
  }
  const seqLoop = (now) => { seqRaf = 0; if (!seq.running || ambient.running) return; tick(now); update(); ensureLoop(); };
  function ensureLoop() { if (seq.running && !ambient.running && !seqRaf) seqRaf = requestAnimationFrame(seqLoop); }
  /**
   * One presenter intent (+1 / -1). keys: limit to the story's own stops (card .. II.4); beyond them the presentation
   * steps sections (router, one history entry: M3 contract). Returns true when handled.
   */
  function intent(d, { keys = false } = {}) {
    if (seq.running) {
      if (seq.paused && d === seq.dir) { setPaused(false); return true; }  // Next while paused resumes
      if (d === seq.dir) { stats.ignored++; note("ignored", d); return true; }   // never queued
      stats.reversed++; note("reverse", d);
      const s = segRec; playSeg(s.lo, s.hi, s.fwd, d);
      return true;
    }
    const S = stops(), q = (u = uAt());
    const lo = keys ? 1 : 0, hi = S.length - 1;
    const i = nextStop(S, q, d, STOP_TOL);
    if (i < lo || i > hi) return false;
    if (d > 0) { const p = pathTo(i); playSeg(S[i - 1] ?? S[i], S[i], p.dur, 1, p.knots); }
    else playSeg(S[i], S[i + 1] ?? S[i], durTo(i + 1), -1);
    return true;
  }
  /** The reader is where presenter control applies, for input in direction d. CP4: everything after Arrival's top
   *  is presenter-controlled; forward input at the final hold is swallowed (nothing follows the finale). */
  function engaged(q, d) {
    if (!on || !present() || destroyed) return false;
    if (q < uBefore - 0.02) return false;
    if (d < 0 && q <= uBefore + 0.02) return false;                  // nothing above Arrival
    return true;
  }
  /** Presenter bar state (presentation.setStory): the current hold, its act, and playback. */
  function info() {
    const q = seqU ?? uAt(), S = stops().slice(2);
    let k = 0; for (let i = 0; i < S.length; i++) if (S[i] <= q + STOP_TOL) k = i + 1;
    const target = seq.running ? holds.find((b) => Math.abs(track.stop(b) - seq.run.to) < 1e-6) : null;
    const b = target ?? (k > 0 ? holds[k - 1] : null);
    const a = b?.act ?? (q > EDGE ? track.locate(Math.max(0, q)).beat.act : null);
    return { k: target ? holds.indexOf(target) + 1 : k, n: holds.length, act: a ?? "I", label: a ? `Act ${a} · ${actTitle.get(a) ?? ""}` : "Dark to Signal",
      atEnd: !seq.running && q >= lastStop() - STOP_TOL, running: seq.running || ambient.running, paused: paused() };
  }
  function onWheel(e) {
    if (e.ctrlKey || e.defaultPrevented) return;
    const { dy, dx } = wheelDelta(e, frameH);
    const raw = devInput ? { dy: +dy.toFixed(1), deltaY: e.deltaY, mode: e.deltaMode, ts: +e.timeStamp.toFixed(1) } : null;   // replayable trace
    if (gesture.live(e.timeStamp)) { e.preventDefault(); gesture.feed(dy, e.timeStamp); stats.swallowed++; note("tail", Math.sign(dy), raw); return; }
    if (Math.abs(dx) > Math.abs(dy)) return;
    const d = Math.sign(dy);
    if (!d || !engaged(seqU ?? uAt(), d)) { gesture.reset(); return; }
    e.preventDefault();
    const k = gesture.feed(dy, e.timeStamp);
    note("wheel", d, raw);
    if (k) { stats.gestures++; note("gesture", k); intent(k); }
  }
  let touchY = null;
  const onTouchStart = (e) => { touchY = e.touches.length === 1 ? e.touches[0].clientY : null; gesture.reset(); };
  function onTouchMove(e) {
    if (touchY === null || e.touches.length !== 1) return;
    const y = e.touches[0].clientY, dy = touchY - y; touchY = y;
    const d = Math.sign(dy);
    if (!gesture.live(e.timeStamp) && (!d || !engaged(seqU ?? uAt(), d))) return;
    e.preventDefault();
    const k = gesture.feed(dy, e.timeStamp);
    if (devInput) note("touchmove", d, { dy: +dy.toFixed(1), ts: +e.timeStamp.toFixed(1) });
    if (k) { stats.gestures++; note("touch", k); intent(k); }
  }
  const TYPING = "input, select, textarea, [contenteditable=''], [contenteditable='true'], [data-captures-keys]";
  function onKey(e) {
    if (!present() || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    let d = KEYS[e.key]; if (!d) return;
    if (e.key === " " && e.shiftKey) d = -1; else if (e.shiftKey) return;
    // Space activates a focused button or link; arrows never do
    if (e.target?.closest?.(e.key === " " ? `${TYPING}, button, a, summary` : TYPING) || document.querySelector("dialog[open]")) return;
    const q = seqU ?? uAt();
    if (!engaged(q, d)) return;
    e.preventDefault();
    if (e.repeat) { stats.ignored++; note("repeat", d); return; }
    if (!intent(d, { keys: true })) presentation?.step?.(d);
  }
  // Listeners exist only in Presentation Mode, near the presenter span: Explore Mode's scrolling never meets them.
  let inputOn = false;
  function syncInput() {
    const want = !destroyed && on && present() && (seqU ?? uAt()) > uBefore - 1.2;
    if (want === inputOn || (!want && gesture.live(performance.now()))) return;
    inputOn = want;
    const m = want ? "addEventListener" : "removeEventListener";
    window[m]("wheel", onWheel, { passive: false });
    window[m]("touchstart", onTouchStart, { passive: true });
    window[m]("touchmove", onTouchMove, { passive: false });
    document[m]("keydown", onKey);
  }
  function onMode(s, slice, prev) {
    if (slice !== "ui" || s.ui.mode === prev?.mode) return;
    // The narrative position before the change: the last rendered u, not the scroll position. Turning Presentation
    // Mode's snapping on can make the browser re-snap synchronously to a stale target (the story's own top) before
    // this runs (observed in Chromium; CP1 refinement).
    const keep = seqU ?? u;
    compose.refresh(); maskDirty = true; lastU = null;                // the presenter bar came or went; the chip rule changed
    if (s.ui.mode !== "present") { cancel("exit"); gesture.reset(); }
    syncInput(); schedule();
    if (!on) return;
    // The presenter bar changes the frame height, so the same scroll position is a different u. Once the new geometry
    // is measured: leaving keeps the same narrative frame; entering settles from it on the nearest stop.
    requestAnimationFrame(() => {
      if (destroyed || !on) return;
      measure();
      // CP4: a deliberate navigation to another section switched the mode (the boundary guard): never pull it back
      const away = router?.held?.(); if (away && away !== "story") return;
      if (!present()) { if (keep >= 0 && keep <= TRACK_END) { scrollTo({ top: yOf(keep), behavior: "instant" }); lastU = null; update(); } return; }
      if (seq.running || keep < uBefore - 0.02 || keep > TRACK_END + 0.5) return;
      const S = stops();
      let j = 0; for (let i = 1; i < S.length; i++) if (Math.abs(S[i] - keep) < Math.abs(S[j] - keep)) j = i;
      scrollTo({ top: yOf(Math.abs(S[j] - keep) <= STOP_TOL ? S[j] : keep), behavior: "instant" }); lastU = null; update();   // same frame: no flash
      if (Math.abs(S[j] - keep) <= STOP_TOL) return;
      u = keep; segRec = { lo: Math.min(keep, S[j]), hi: Math.max(keep, S[j]), fwd: SEQ.settle }; begin(keep, S[j], SEQ.settle, keep);
    });
  }
  const unMode = store.subscribe(onMode);

  // ---------------------------------------------------------------- navigation
  const reduced = () => store.get().ui.reducedMotion || document.documentElement.dataset.motion !== "full";
  function goTo(q, { smooth = true } = {}) {
    cancel("navigation");
    scrollTo({ top: yOf(q), behavior: smooth && !reduced() ? "smooth" : "instant" });
  }
  /**
   * Presenter stepper (presentation.step: → / ← / Page Down / Page Up). Returns true when it handled the step.
   * cur: the section the presentation is at or still moving to; moving: a section step of the presentation is still in
   * flight. The story steps only once the presentation has arrived at the story, so a quick double press passes
   * through it as one section stop (M3 T12). Inside the story a step plays one authored sequence (contract §25.7);
   * before the card the presentation steps to Arrival. CP4: Next at the final hold is handled and does nothing (the
   * presentation never steps past the story).
   */
  function step(delta, cur = null, moving = false) {
    if (!on) return false;
    if (seq.running) { stats.steps++; return intent(delta); }           // ignored (same direction), resumed or reversed
    if (moving) return false;                                         // a section step still in flight: keep section stepping
    const q = uAt();
    if (q < -EDGE) return false;                                      // before the story: section stepping
    if (cur !== null && cur !== "story") return false;               // passing through on the way to another section
    u = q;
    if (delta > 0 && present() && q >= lastStop() - STOP_TOL) { stats.ignored++; note("final", 1); return true; }
    const ok = intent(delta, { keys: true });
    if (ok) stats.steps++;
    return ok;
  }
  /** Move to an act's first major hold. */
  function act(id) {
    const b = holds.find((x) => x.act === id) ?? track.beats.find((x) => x.act === id);   // CP4: the act's first hold
    if (!b) return false;
    cancel("act index");
    if (store.get().ui.activeSection !== "story" && router) router.navigateTo("story", { smooth: false });
    goTo(track.stop(b), { smooth: false });
    return true;
  }
  function skip() { cancel("skip"); router?.navigateTo("explorer"); }

  /** "Explore this": capture, enter the named state, move to the section; the return chip remembers the beat. */
  async function explore(beatIdArg) {
    const b = track.byId.get(beatIdArg); if (!b?.explore) return null;
    cancel("explore");
    const by = store.get().ui.mode === "present" ? "presenter" : "visitor";
    const res = await handovers.handover(b.explore.section, b.explore.state, { by });
    if (res.status === "ready" || res.status === "unavailable") {
      returnTo = { beat: b.id, u: track.stop(b), checkpoint: res.checkpoint ?? null, section: b.explore.section };
      store.set("cinematic", { returnTo: b.id });
      showReturn();
      router?.navigateTo(b.explore.section);
    }
    return res;
  }
  async function back() {
    if (!returnTo) return null;
    const r = returnTo; returnTo = null;
    const res = r.checkpoint ? await handovers.restore(r.checkpoint, { by: store.get().ui.mode === "present" ? "presenter" : "visitor" }) : { status: "none", restored: [], kept: [] };
    store.set("cinematic", { returnTo: null });
    router?.navigateTo("story", { smooth: false });
    goTo(r.u, { smooth: false });
    showReturn(res);
    return res;
  }
  function dismissReturn() {
    if (!returnTo) return;
    if (returnTo.checkpoint) handovers.release(returnTo.checkpoint);
    returnTo = null; store.set("cinematic", { returnTo: null }); showReturn();
  }
  let noteTimer = 0;
  function showReturn(res = null) {
    chip.root.hidden = !returnTo && !res;
    chip.go.hidden = !returnTo; chip.x.hidden = !returnTo;
    if (returnTo) chip.go.textContent = `← Back to the story · ${returnTo.beat}`;
    clearTimeout(noteTimer);
    chip.note.textContent = res && res.status === "restored"
      ? `Explore view restored${res.kept.length ? `; ${res.kept.length} setting${res.kept.length > 1 ? "s" : ""} you changed kept` : ""}.` : "";
    if (res) noteTimer = setTimeout(() => { chip.note.textContent = ""; if (!returnTo) chip.root.hidden = true; }, 4000);
  }

  // ---------------------------------------------------------------- events
  const onClick = (e) => {
    const a = e.target.closest("[data-act-go]"); if (a) { e.preventDefault(); act(a.dataset.actGo); return; }
    if (e.target.closest("[data-story-skip]")) { e.preventDefault(); skip(); return; }
    const x = e.target.closest("[data-story-explore]"); if (x) { e.preventDefault(); explore(x.dataset.beat); }
  };
  hud.root.addEventListener("click", onClick);
  chip.go.addEventListener("click", back);
  chip.x.addEventListener("click", dismissReturn);
  // CP4 final frame: in Presentation Mode the page is held at the final hold (scrollbar, keys, wheel cannot pass it)
  const onScroll = () => {
    if (seq.paused && lastSetY !== null && Math.abs(scrollY - lastSetY) > 2) cancel("external scroll");   // moved while paused
    if (on && present() && !seq.running) { const m = yOf(lastStop()); if (scrollY > m + 1) scrollTo({ top: m, behavior: "instant" }); }
    schedule(); if (inputOn || present()) syncInput();
  };
  addEventListener("scroll", onScroll, { passive: true });
  const onPop = () => cancel("history");
  addEventListener("popstate", onPop);
  const ro = new ResizeObserver(() => measure()); ro.observe(pin); ro.observe(el);
  const unJourney = journey?.subscribe((p) => { if ((p === null) === on) measure(); });
  presentation?.setStepper?.(step);
  presentation?.setStory?.({ info: () => (on ? info() : null), toggle: () => (on ? togglePause() : false), cancel: () => cancel("restart") });
  measure();

  return {
    track, text, handovers, compose,
    get u() { return u; },
    get on() { return on; },
    get beat() { return beatId; },
    get stage() { return stage; },
    get returnTo() { return returnTo; },
    /** Presenter control state (tests and the dev input overlay). */
    get sequence() { const r = seq.run; return { running: seq.running, paused: paused(), dir: seq.dir, to: r?.to ?? null, from: r?.from ?? null, dur: r?.dur ?? null, inputOn, stops: stops(), holds: holds.map((b) => b.id) }; },
    info, setPaused, togglePause, pathTo,
    inputLog: () => inputLog.slice(),
    /** Attach the 3D stage (or null for the 2D fallback). timeline: createTimeline(...) for that stage. */
    attach(s, tl) { stage = s; timeline = tl; el.toggleAttribute("data-3d", !!s); lastU = null; maskDirty = true; ambient.set(!!s && on); ensureLoop(); update(); },
    measure, step, act, skip, explore, back, dismissReturn, goTo, intent, cancel,
    yOf, stopOf: (id) => track.stop(track.byId.get(id)),
    stats: () => ({ ...stats, ambient: { running: ambient.running, frames: ambient.frames, intervals: ambient.intervals() }, text: text.writes }),
    clearIntervals: () => ambient.clearIntervals(),
    destroy() {
      cancel("destroy"); destroyed = true; syncInput(); ambient.destroy(); io.disconnect(); ro.disconnect(); unJourney?.(); unMode();
      removeEventListener("scroll", onScroll); removeEventListener("popstate", onPop); hud.root.removeEventListener("click", onClick);
      if (presentation?.setStepper) presentation.setStepper(null);
      presentation?.setStory?.(null);
      stage?.destroy(); text.destroy();
    }
  };
}

export { ACTS };
