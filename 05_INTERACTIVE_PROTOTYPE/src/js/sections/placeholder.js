// M3 module for sections whose functional build belongs to a later milestone (M4-M7).
// The placeholder content is static HTML (honest, no controls). This module only satisfies the
// lifecycle contract so the registry, lazy loading and visibility events are exercised end to end.
// Each later milestone replaces this loader entry in main.js with its own module.

export async function create(el, ctx) {
  el.dataset.module = "placeholder";
  return {
    activate() { el.dataset.active = "true"; },
    deactivate() { el.dataset.active = "false"; },
    dispose() { delete el.dataset.active; delete el.dataset.module; }
  };
}
