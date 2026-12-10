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

const DISCOVERY_LABELS = {
  not_started: 'Not started',
  questionnaire_in_progress: 'In progress',
  assessment_ready: 'Assessment ready',
  completed: 'Completed',
};

export function discoveryLabel(status) {
  return DISCOVERY_LABELS[status] || DISCOVERY_LABELS.not_started;
}

const PROJECT_STATUS_WORDS = {
  Published: 'published',
  Submitted: 'waiting for review',
  'Changes Requested': 'needing changes',
  Rejected: 'rejected',
  Draft: 'draft',
  Unpublished: 'unpublished',
};

function projectBreakdown(byStatus = {}) {
  const parts = Object.entries(byStatus)
    .filter(([, count]) => count > 0)
    .map(([status, count]) => `${count} ${PROJECT_STATUS_WORDS[status] || status.toLowerCase()}`);
  return parts.length ? ` (${parts.join(', ')})` : '';
}

/** Label and value pairs for the admin profile panel. */
export function activityRows(activity = {}) {
  const n = (value) => Number(value) || 0;
  const projects = n(activity.projects_total);
  const applications = n(activity.applications_total);
  const internal = n(activity.internal_applications);
  const scans = n(activity.ats_scans);
  return [
    { label: 'Projects', value: `${projects}${projects ? projectBreakdown(activity.projects_by_status) : ''}` },
    { label: 'Job applications', value: `${applications}${internal ? ` (${internal} through AspirePath)` : ''}` },
    { label: 'Resumes', value: String(n(activity.resumes)) },
    {
      label: 'ATS checks',
      value: `${scans}${scans && activity.last_ats_score != null ? `, last score ${activity.last_ats_score}` : ''}`,
    },
    { label: 'Placement downloads', value: String(n(activity.placement_downloads)) },
    { label: 'Career Discovery', value: discoveryLabel(activity.career_discovery_status) },
    { label: 'Target role', value: activity.target_role || 'Not set' },
    { label: 'Skills tracked', value: String(n(activity.skills_tracked)) },
  ];
}
