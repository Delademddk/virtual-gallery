/**
 * Loading-time marks for the gallery, visible in the browser's Performance
 * panel (and to tests) as `azania:*` entries. They cost nothing measurable.
 */
function supported() {
  return typeof performance !== "undefined" && typeof performance.mark === "function";
}

export function markGallery(name: string) {
  if (!supported()) return;
  try {
    performance.mark(`azania:${name}`);
  } catch {
    // Timing is diagnostic only.
  }
}

/** Runs `work` and records how long it took as `azania:<name>`. */
export function timeGallery<T>(name: string, work: () => T): T {
  if (!supported()) return work();
  const start = performance.now();
  try {
    return work();
  } finally {
    try {
      performance.measure(`azania:${name}`, { start, end: performance.now() });
    } catch {
      // Timing is diagnostic only.
    }
  }
}
