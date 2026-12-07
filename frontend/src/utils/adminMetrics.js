import { SURVIVAL_TOOL_LABELS } from './platformSettings.js';

export const METRIC_WINDOWS = [
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
  { value: '90d', label: 'Last 90 days' },
  { value: 'all', label: 'All time' },
];

const PROJECT_STATUS_ORDER = ['Published', 'Submitted', 'Changes Requested', 'Rejected', 'Draft', 'Unpublished'];

export function windowLabel(value) {
  return METRIC_WINDOWS.find((w) => w.value === value)?.label || value;
}

export function formatCount(value) {
  const n = Number(value) || 0;
  return n.toLocaleString('en-IN');
}

/** Known statuses first in a fixed order, then any others alphabetically. */
export function projectStatusRows(byStatus = {}) {
  const known = PROJECT_STATUS_ORDER.filter((s) => s in byStatus).map((s) => [s, byStatus[s]]);
  const rest = Object.keys(byStatus)
    .filter((s) => !PROJECT_STATUS_ORDER.includes(s))
    .sort()
    .map((s) => [s, byStatus[s]]);
  return [...known, ...rest];
}

/** Activity tiles for the chosen window, in reading order. */
export function activityTiles(metrics) {
  if (!metrics) return [];
  return [
    { key: 'users_new', label: 'New users', value: metrics.users.new },
    { key: 'users_active', label: 'Active users', value: metrics.users.active, hint: 'Signed in during the period' },
    { key: 'projects_new', label: 'Projects started', value: metrics.projects_new },
    { key: 'jobs_new', label: 'Jobs posted', value: metrics.jobs_new },
    { key: 'ats', label: 'ATS scans', value: metrics.ats_scans },
    { key: 'resumes', label: 'Resumes built', value: metrics.resumes_created },
    { key: 'templates', label: 'Template downloads', value: metrics.template_downloads },
    { key: 'prep', label: 'Prep guide downloads', value: metrics.prep_downloads },
    { key: 'discovery', label: 'Career discovery completed', value: metrics.discovery_completions },
    { key: 'skills', label: 'Skills added', value: metrics.skills_added, hint: `${formatCount(metrics.skill_users)} ${metrics.skill_users === 1 ? 'student' : 'students'}` },
  ];
}

/** Survival kit tool use in the period, most used first. */
export function kitUsageRows(kitUsage = {}) {
  return Object.entries(kitUsage || {})
    .map(([id, count]) => ({ id, label: SURVIVAL_TOOL_LABELS[id] || id, count: Number(count) || 0 }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}
