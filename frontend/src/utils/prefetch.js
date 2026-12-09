const defaultSchedule = (fn) => {
  if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(fn, { timeout: 4000 });
  } else {
    setTimeout(fn, 1500);
  }
};

/**
 * Download page chunks in the background once the browser is idle, so a later
 * click on a nav link does not wait for the network. Skipped when the user has
 * turned on data saver. Failures are ignored: the route loads the chunk again
 * when it is opened.
 */
export function prefetchOnIdle(
  importers,
  {
    schedule = defaultSchedule,
    connection = typeof navigator !== 'undefined' ? navigator.connection : undefined,
  } = {},
) {
  if (connection?.saveData) return;
  schedule(() => {
    for (const load of Object.values(importers)) {
      Promise.resolve()
        .then(load)
        .catch(() => {});
    }
  });
}
