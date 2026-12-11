/** College linking helpers (AspirePath 2.0, P1). Pure functions so they can be tested with node --test. */

export const LINK_STATUS = {
  pending_email: { label: 'Check your college email', variant: 'underReview' },
  pending_approval: { label: 'Waiting for approval', variant: 'underReview' },
  approved: { label: 'Approved', variant: 'approved' },
  rejected: { label: 'Not approved', variant: 'rejected' },
  revoked: { label: 'Removed', variant: 'rejected' },
};

export const COLLEGE_STATUS = {
  draft: { label: 'Draft', variant: 'draft' },
  approved: { label: 'Live', variant: 'approved' },
  disabled: { label: 'Turned off', variant: 'neutral' },
};

export const DOMAIN_KIND_LABELS = {
  student: 'Students',
  faculty: 'Faculty',
  shared: 'Shared (always checked by an admin)',
};

export function statusInfo(status, table = LINK_STATUS) {
  return table[status] || { label: String(status || 'Unknown').replace(/_/g, ' '), variant: 'neutral' };
}

/**
 * Which part of the student page to show.
 * form: no link yet, or the last one was turned down and can be sent again.
 */
export function linkView(link, editing = false) {
  if (!link) return 'form';
  if (editing && ['pending_email', 'rejected', 'revoked'].includes(link.status)) return 'form';
  switch (link.status) {
    case 'pending_email':
      return 'code';
    case 'pending_approval':
      return 'waiting';
    case 'approved':
      return 'approved';
    case 'rejected':
    case 'revoked':
      return 'turned-down';
    default:
      return 'form';
  }
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function emptyLinkForm(link) {
  return {
    institution_id: link?.institution_id || '',
    college_email: link?.institutional_email || '',
    roll_number: link?.roll_number || '',
    consent: false,
  };
}

export function validateLinkForm(form) {
  const errors = {};
  if (!form.institution_id) errors.institution_id = 'Choose your college.';
  const email = String(form.college_email || '').trim();
  if (!email) errors.college_email = 'Enter your college email.';
  else if (!EMAIL_RE.test(email)) errors.college_email = 'Enter a full email address.';
  if (!String(form.roll_number || '').trim()) errors.roll_number = 'Enter your roll number.';
  if (!form.consent) errors.consent = 'Please agree so your college can see these details.';
  return errors;
}

export function validateFacultyForm(form) {
  const errors = {};
  if (!form.institution_id) errors.institution_id = 'Choose your college.';
  const email = String(form.college_email || '').trim();
  if (!email) errors.college_email = 'Enter your college email.';
  else if (!EMAIL_RE.test(email)) errors.college_email = 'Enter a full email address.';
  if (String(form.designation || '').trim().length < 2) errors.designation = 'Enter your role, for example Placement officer.';
  return errors;
}

export function cleanCode(value) {
  return String(value || '').replace(/\D/g, '').slice(0, 6);
}

/** Reject and remove need a reason the student or teacher will see. */
export function decisionProblem(action, reason) {
  if ((action === 'reject' || action === 'revoke') && !String(reason || '').trim()) {
    return 'Write a reason. The person will see it.';
  }
  return '';
}

export function decisionsFor(status) {
  if (status === 'pending_approval') return ['approve', 'reject'];
  if (status === 'approved') return ['revoke'];
  return [];
}

export const DECISION_LABELS = { approve: 'Approve', reject: 'Reject', revoke: 'Remove access' };

export function apiError(err, fallback) {
  const detail = err?.response?.data?.detail;
  if (typeof detail === 'string' && detail) return detail;
  if (Array.isArray(detail) && detail[0]?.msg) return String(detail[0].msg).replace(/^Value error, /, '');
  return fallback;
}
