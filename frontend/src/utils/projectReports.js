export const REPORT_REASONS = [
  { value: 'copied', label: 'Copied from someone else' },
  { value: 'broken_link', label: 'Broken link or missing code' },
  { value: 'harmful', label: 'Harmful or unsafe content' },
  { value: 'spam', label: 'Spam or advertising' },
  { value: 'other', label: 'Something else' },
];

export const REPORT_QUEUES = [
  { value: 'open', label: 'Open' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'dismissed', label: 'Dismissed' },
  { value: 'all', label: 'All' },
];

export function reasonLabel(value) {
  return REPORT_REASONS.find((reason) => reason.value === value)?.label || value;
}

export function reportErrorMessage(error, fallback = 'Could not send the report.') {
  const detail = error?.response?.data?.detail;
  if (typeof detail === 'string' && detail) return detail;
  if (error?.response?.status === 401) return 'Sign in to report a project.';
  return fallback;
}

export function buildReportPayload(reason, details) {
  if (!REPORT_REASONS.some((item) => item.value === reason)) return null;
  const text = (details || '').trim();
  return text ? { reason, details: text.slice(0, 1000) } : { reason };
}
