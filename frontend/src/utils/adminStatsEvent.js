// Sent when admin numbers change (a project approved, a report closed) so the
// sidebar counts update without another request.
export const ADMIN_STATS_EVENT = 'aspirepath:admin-stats';

export function announceAdminStats(stats) {
  if (typeof window === 'undefined' || !stats) return;
  window.dispatchEvent(new CustomEvent(ADMIN_STATS_EVENT, { detail: stats }));
}
