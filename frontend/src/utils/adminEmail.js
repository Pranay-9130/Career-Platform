// Pure helpers for the admin bulk email page.
export const MAX_SUBJECT_CHARS = 200;
export const MAX_BODY_CHARS = 5000;

export function validateEmailDraft({ subject = '', body = '' }) {
  if (!subject.trim()) return 'Add a subject.';
  if (subject.trim().length > MAX_SUBJECT_CHARS) return `Keep the subject under ${MAX_SUBJECT_CHARS} characters.`;
  if (!body.trim()) return 'Write the message.';
  if (body.trim().length > MAX_BODY_CHARS) return `Keep the message under ${MAX_BODY_CHARS} characters.`;
  return null;
}

export function audiencePayload({ verifiedOnly = false, graduationYear = '' } = {}) {
  const audience = { verified_only: Boolean(verifiedOnly) };
  const year = Number.parseInt(String(graduationYear).trim(), 10);
  if (Number.isInteger(year) && year >= 1990 && year <= 2100) audience.graduation_year = year;
  return audience;
}

export function describeAudience(audience = {}) {
  const parts = [audience.verified_only ? 'Verified students' : 'All students'];
  if (audience.graduation_year) parts.push(`graduating in ${audience.graduation_year}`);
  if (audience.graduation_years?.length) parts.push(`graduating in ${audience.graduation_years.join(', ')}`);
  return parts.join(', ');
}

const STATUS_LABELS = { queued: 'Queued', sending: 'Sending', sent: 'Sent', failed: 'Failed' };

export function campaignStatusLabel(status) {
  return STATUS_LABELS[status] || status || 'Unknown';
}

export function campaignProgress({ total = 0, sent = 0, failed = 0 } = {}) {
  const parts = [`${sent} of ${total} sent`];
  if (failed) parts.push(`${failed} failed`);
  return parts.join(', ');
}

export function isCampaignActive(campaign) {
  return campaign?.status === 'queued' || campaign?.status === 'sending';
}

export function studentCount(n) {
  return `${n} ${n === 1 ? 'student' : 'students'}`;
}

// The API sends UTC; a time with no zone (SQLite) is UTC too, not local time.
const HAS_ZONE = /(Z|[+-]\d{2}:?\d{2})$/i;

export function formatAuditTime(iso) {
  const text = typeof iso === 'string' && iso && !HAS_ZONE.test(iso) ? `${iso}Z` : iso;
  const date = new Date(text);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

// Short "what changed" text from the log row details.
export function describeAuditDetails(details = {}) {
  const body = details.body || {};
  const bits = [];
  for (const key of ['action', 'status', 'title', 'name', 'subject', 'company_name']) {
    if (body[key] !== undefined && body[key] !== null && body[key] !== '') bits.push(`${key.replace('_', ' ')}: ${body[key]}`);
  }
  if (body.is_active !== undefined) bits.push(body.is_active ? 'made active' : 'made inactive');
  return bits.join(', ');
}
