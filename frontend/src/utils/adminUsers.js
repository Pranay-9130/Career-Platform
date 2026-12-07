export const USER_ROLES = ['STUDENT', 'CONTRIBUTOR', 'ADMIN'];
export const USER_PAGE_SIZE = 25;

const ROLE_LABELS = { STUDENT: 'Student', CONTRIBUTOR: 'Contributor', ADMIN: 'Admin' };

export function roleLabel(role) {
  return ROLE_LABELS[role] || role;
}

/** Query params for the list and export endpoints; empty filters are left out. */
export function userQueryParams({ search = '', role = '', status = 'all' } = {}, page = 0) {
  const params = { limit: USER_PAGE_SIZE, offset: Math.max(0, page) * USER_PAGE_SIZE };
  if (search.trim()) params.search = search.trim();
  if (role) params.role = role;
  if (status && status !== 'all') params.status = status;
  return params;
}

export function pageCount(total) {
  return Math.max(1, Math.ceil((Number(total) || 0) / USER_PAGE_SIZE));
}

export function pageSummary(page, itemCount, total) {
  if (!total) return 'No users';
  const start = page * USER_PAGE_SIZE + 1;
  return `${start}-${start + itemCount - 1} of ${total}`;
}

export function exportFileName(disposition, fallback = 'aspirepath-users.csv') {
  const match = /filename="?([^";]+)"?/i.exec(disposition || '');
  return match ? match[1] : fallback;
}
