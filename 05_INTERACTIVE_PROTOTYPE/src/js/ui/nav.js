// Navigation chrome (M3 CP2): top bar with section rail, section index drawer, dialog openers.
// The section list is read from the DOM (<section data-section>), the single source of section identity.
// Every link is an ordinary #section anchor, so the CP1 router handles history, deep links and focus
// (amendment C); nothing here touches history directly.

const BRAND_SRC = "../../03_SHARED_ASSETS/Brand_Assets/Derived/HYPRN67_monogram_trace.svg";
const num = (i) => String(i + 1).padStart(2, "0");

/** Tiny DOM builder: h("a.cls", {href}, child, ...). Text children become text nodes (no innerHTML). */
export function h(tag, attrs = {}, ...kids) {
  const [name, ...cls] = tag.split(".");
  const el = document.createElement(name);
  if (cls.length) el.className = cls.join(" ");
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v == null) continue;
    if (k === "dataset") Object.assign(el.dataset, v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return el;
}

// Public status only: milestone identifiers stay in data-owner and the project documents (Director, CP3).
// M4: a later section opts in with data-status="available" once its functional build is present.
const statusOf = (s) => (s.owner === "M3" || s.el?.dataset.status === "available" ? "Available" : "In development");
const kindOf = (s) => (s.kind === "immersive" ? "Immersive" : "Functional");

function modeSwitch(name) {
  const opt = (value, label) => h("label.seg__opt", {},
    h("input", { type: "radio", name, value, "data-mode-input": true }), h("span", {}, label));
  return h("fieldset.seg.mode-switch", {}, h("legend.visually-hidden", {}, "Mode"),
    opt("explore", "Explore"), opt("present", "Present"));
}

export function createNav({ root, sections, store, setMode, presenter = null }) {
  const list = sections.sections;

  // ---------- top bar ----------
  const railItems = list.map((s, i) => h("li", {},
    h("a.rail__item", { href: `#${s.id}`, "aria-label": `${num(i)} ${s.label}`, dataset: { kind: s.kind } },
      h("span.rail__num", { "aria-hidden": "true" }, num(i)),
      h("span.rail__label", { "aria-hidden": "true" }, s.short))));
  const current = h("p.nav__current", { "aria-hidden": "true" }, h("span.nav__current-num"), h("span.nav__current-label"));
  const bar = h("header.nav", {},
    h("div.nav__inner", {},
      h("a.nav__brand", { href: "#arrival", "aria-label": "HYPRN-67: go to Arrival" },
        h("img", { src: BRAND_SRC, alt: "", width: "18", height: "19" }), h("span", {}, "HYPRN-67")),
      h("nav.rail", { "aria-label": "Sections" }, h("ol", { role: "list" }, railItems)),
      current,
      h("div.nav__tools", {},
        modeSwitch("mode-nav"),
        h("button.btn.btn--sm.nav__index", { type: "button", "data-open": "index", "aria-haspopup": "dialog" },
          h("span.nav__index-glyph", { "aria-hidden": "true" }), "Index"))),
    h("div.nav__progress", { "aria-hidden": "true" }));
  root.append(bar);

  // ---------- section index drawer ----------
  // CP4: in Presentation Mode a functional section opens Explore Mode (shown by CSS on the meta line)
  const indexItems = list.map((s, i) => h("li", {},
    h("a.index__item", { href: `#${s.id}`, dataset: { kind: s.kind } },
      h("span.index__num", {}, num(i)),
      h("span.index__label", {}, s.label),
      h("span.index__meta", {}, `${kindOf(s)} · ${statusOf(s)}`))));
  const keys = h("dl.keymap", {},
    h("dt", {}, "Tab, Enter"), h("dd", {}, "Move through and follow links and controls"),
    h("dt", {}, "Esc"), h("dd", {}, "Close this panel"),
    h("dt", {}, "→ or Page Down"), h("dd", {}, "Next step (Presentation Mode)"),
    h("dt", {}, "← or Page Up"), h("dd", {}, "Previous step (Presentation Mode)"),
    h("dt", {}, "P"), h("dd", {}, "Pause or resume the animation (Presentation Mode)"),
    h("dt", {}, "Browser Back, Forward"), h("dd", {}, "Return to sections you navigated to"));
  const index = h("dialog.drawer.index", { id: "index", "aria-labelledby": "index-title" },
    h("div.panel__head", {}, h("h2.t-h3", { id: "index-title" }, "Sections"),
      h("button.btn.btn--ghost.btn--sm", { type: "button", "data-close": true }, "Close")),
    h("div.panel__body", {},
      h("ol.index__list", { role: "list" }, indexItems),
      h("div.index__group", {}, h("h3.t-eyebrow", {}, "Mode"), modeSwitch("mode-index"),
        h("p.index__note", {}, "Present: Arrival and the eight-act story, step by step. Explore: every section, free scrolling.")),
      presenter,
      h("div.index__group", {}, h("h3.t-eyebrow", {}, "Keyboard"), keys)));
  document.body.append(index);

  // ---------- dialogs: [data-open="id"] opens, [data-close] closes; native focus return ----------
  // Capture phase: a dialog is closed BEFORE the router (bubble phase) moves focus to the section
  // heading, so focus is not lost to the inert page or returned to the opener afterwards.
  function onClick(e) {
    if (e.target instanceof HTMLDialogElement && e.target.open) {   // click on the backdrop
      const r = e.target.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) e.target.close();
      return;
    }
    const opener = e.target.closest("[data-open]");
    if (opener) {
      const dlg = document.getElementById(opener.dataset.open);
      if (dlg?.showModal) {
        document.querySelectorAll("dialog[open]").forEach((d) => d !== dlg && d.close());
        if (!dlg.open) dlg.showModal();
      }
      return;
    }
    if (e.target.closest("[data-close]")) { e.target.closest("dialog")?.close(); return; }
    // following a section link from inside a dialog closes it first; the router then navigates
    const dlg = e.target.closest("dialog[open]");
    if (dlg && e.target.closest('a[href^="#"]')) dlg.close();
  }
  document.addEventListener("click", onClick, true);

  // ---------- mode inputs (both switches) ----------
  document.addEventListener("change", (e) => {
    if (e.target.matches?.("[data-mode-input]") && e.target.checked) setMode(e.target.value);
  });

  // ---------- reflect state ----------
  const links = [...document.querySelectorAll(".rail__item, .index__item")];
  function render(state) {
    const active = state.ui.activeSection;
    for (const a of links) {
      if (a.getAttribute("href") === `#${active}`) a.setAttribute("aria-current", "location");
      else a.removeAttribute("aria-current");
    }
    const i = list.findIndex((s) => s.id === active);
    current.querySelector(".nav__current-num").textContent = i >= 0 ? num(i) : "";
    current.querySelector(".nav__current-label").textContent = i >= 0 ? list[i].short : "";
    for (const input of document.querySelectorAll("[data-mode-input]")) input.checked = input.value === state.ui.mode;
  }
  render(store.get());
  const unsub = store.subscribe((s, slice) => { if (slice === "ui") render(s); });

  return { bar, index, destroy() { unsub(); document.removeEventListener("click", onClick, true); } };
}
