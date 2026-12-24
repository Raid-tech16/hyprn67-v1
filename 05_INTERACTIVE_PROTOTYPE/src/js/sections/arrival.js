// Arrival (hero). CP1: the still-image composition is static HTML and needs no script.
// CP2 adds the hero actions, entrance motion and the sourced value line here;
// CP3 may add the optional live Balanced GLB layer (D4), with the still kept as the fallback.

export async function create(el) {
  el.dataset.module = "arrival";
  return {
    activate() { el.dataset.active = "true"; },
    deactivate() { el.dataset.active = "false"; },
    dispose() { delete el.dataset.active; delete el.dataset.module; }
  };
}
