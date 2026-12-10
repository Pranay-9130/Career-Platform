// Statuses an admin can give an application sent through AspirePath.
// "Saved" is the student's own reminder and is never shown as an application.
export const APPLICANT_STATUSES = ['Applied', 'Interviewing', 'Offer', 'Rejected'];
export const APPLICANT_PAGE_SIZE = 25;

const TONES = {
  Applied: 'published',
  Interviewing: 'underReview',
  Offer: 'approved',
  Rejected: 'rejected',
};

export function applicantStatusTone(status) {
  return TONES[status] || 'neutral';
}

/** Query params for the applicants list and export; empty filters are left out. */
export function applicantQueryParams({ status = '', search = '' } = {}, page = 0) {
  const params = { limit: APPLICANT_PAGE_SIZE, offset: Math.max(0, page) * APPLICANT_PAGE_SIZE };
  if (status && status !== 'all') params.status = status;
  if (search.trim()) params.search = search.trim();
  return params;
}

export function statusChangeQuestion(applicant, status) {
  return {
    title: `Move ${applicant.full_name} to ${status}?`,
    message: `${applicant.full_name} gets a notification that their application is now ${status}.`,
    confirmLabel: `Move to ${status}`,
    tone: status === 'Rejected' ? 'danger' : 'primary',
  };
}

const reached = (n) => (n === 1 ? '1 student gets' : `${n} students get`);

/** "3 students get a notification and 2 students get an email" for the chosen channels. */
export function recipientSummary(recipients = {}, { inApp = true, email = true } = {}) {
  const parts = [];
  if (inApp) parts.push(`${reached(recipients.in_app || 0)} a notification`);
  if (email) parts.push(`${reached(recipients.email || 0)} an email`);
  return parts.join(' and ');
}

/** Distinct students reached: email goes to the same group minus those who turned emails off. */
export function studentsReached(recipients = {}, { inApp = true, email = true } = {}) {
  if (inApp) return recipients.in_app || 0;
  return email ? recipients.email || 0 : 0;
}

export function announceQuestion(count) {
  return {
    title: `Tell ${count === 1 ? '1 student' : `${count} students`} about this job?`,
    message: 'Each job can be announced only once, so check the job details first.',
    confirmLabel: 'Notify students',
    tone: 'primary',
  };
}

export function announcementRows(announcement, formatTime) {
  const a = announcement || {};
  const plural = (n) => (n === 1 ? '1 student' : `${n || 0} students`);
  const email = a.email
    ? `${a.email.sent} of ${a.email.total} sent${a.email.failed ? `, ${a.email.failed} failed` : ''}`
      + (a.email.status === 'queued' || a.email.status === 'sending' ? ' (still sending)' : '')
    : 'Not sent';
  return [
    { label: 'Sent', value: `${formatTime(a.created_at)}${a.sent_by ? ` by ${a.sent_by}` : ''}` },
    { label: 'Batches', value: a.batches?.length ? a.batches.join(', ') : 'All batches' },
    { label: 'In-app', value: a.in_app ? plural(a.in_app_count) : 'Not sent' },
    { label: 'Email', value: email },
  ];
}
