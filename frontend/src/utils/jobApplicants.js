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
