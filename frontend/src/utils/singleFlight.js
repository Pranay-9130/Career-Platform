/**
 * Wraps an async action so repeat calls while it is running are ignored
 * (a double click must not send two requests). Returns undefined for a
 * skipped call.
 */
export function createSingleFlight() {
  let running = false;
  const run = async (action) => {
    if (running) return undefined;
    running = true;
    try {
      return await action();
    } finally {
      running = false;
    }
  };
  run.isRunning = () => running;
  return run;
}

/** Bookmark state for a signed-out visitor, from the browser saved list. */
export function isGuestBookmarked(project, savedList) {
  if (!project || !Array.isArray(savedList)) return false;
  return savedList.includes(project.slug) || savedList.includes(project.id);
}
