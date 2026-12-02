/**
 * Client-side mirror of the applications list filter (GET /applications), so
 * an item edited out of the current filter leaves the list right away.
 */
export function matchesApplicationFilter(app, statusFilter, search) {
  if (!app) return false;
  const status = (statusFilter || '').trim();
  if (status && status.toLowerCase() !== 'all' && app.status !== status) return false;

  const term = (search || '').trim().toLowerCase();
  if (!term) return true;
  return [app.company_name, app.position_title].some(
    (value) => typeof value === 'string' && value.toLowerCase().includes(term),
  );
}

/** Replaces the updated item and drops it if it no longer fits the filter. */
export function applyApplicationUpdate(list, updated, statusFilter, search) {
  const items = Array.isArray(list) ? list : [];
  return items
    .map((app) => (app.id === updated.id ? updated : app))
    .filter((app) => app.id !== updated.id || matchesApplicationFilter(app, statusFilter, search));
}

/** True for a request cancelled on purpose (newer search, unmount). */
export function isCancelledRequest(error) {
  return error?.code === 'ERR_CANCELED' || error?.name === 'CanceledError' || error?.name === 'AbortError';
}

/** Message shown to the student when saving fails. */
export function describeApplicationSaveError(error) {
  const detail = error?.response?.data?.detail;
  if (typeof detail === 'string' && detail.trim()) return detail;
  if (Array.isArray(detail) && typeof detail[0]?.msg === 'string') return detail[0].msg;
  if (!error?.response) return 'Could not reach AspirePath. Check your connection and try again.';
  return 'Could not save this application. Please try again.';
}
