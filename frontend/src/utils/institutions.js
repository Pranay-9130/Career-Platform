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
  shared: 'Shared (college TPU reviews student links)',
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

/** Split "a.edu, @b.edu" into clean domains for a college request. */
export function parseDomains(value) {
  return [...new Set(String(value || '').split(/[\s,;]+/).map((d) => d.trim().toLowerCase().replace(/^@/, '')).filter(Boolean))];
}

/** Checks the add-your-college form before it is sent; the server checks again. */
export function validateCollegeRequest(form) {
  const errors = {};
  if (String(form.college_name || '').trim().length < 3) errors.college_name = 'Enter the full college name.';
  if (!String(form.city || '').trim()) errors.city = 'Enter the city.';
  const domains = parseDomains(form.domains);
  if (!domains.length) errors.domains = 'Add the domain your college emails use, for example aurora.edu.in.';
  else if (domains.length > 5) errors.domains = 'Add at most 5 domains.';
  const email = String(form.official_email || '').trim().toLowerCase();
  if (!EMAIL_RE.test(email)) errors.official_email = 'Enter your full official email.';
  else if (domains.length && !domains.includes(email.split('@')[1])) {
    errors.official_email = 'Use an email on one of the domains above.';
  }
  if (String(form.designation || '').trim().length < 2) errors.designation = 'Enter your role, for example Training and placement officer.';
  const website = String(form.website || '').trim();
  if (website && !/^https?:\/\/\S+$/i.test(website)) errors.website = 'Start the website with https://';
  const count = String(form.student_count || '').trim();
  if (count && !/^\d+$/.test(count)) errors.student_count = 'Enter a whole number.';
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
  // No answer at all: the free server is waking up, timed out, or the connection dropped.
  if (!err?.response) {
    const timedOut = err?.code === 'ECONNABORTED' || err?.code === 'ETIMEDOUT' || /timeout/i.test(err?.message || '');
    return timedOut
      ? 'The server is waking up. Wait a minute and try again.'
      : 'Could not reach AspirePath. Check your connection and try again.';
  }
  const code = err.response.status;
  if (code >= 500) return `The server had a problem (error ${code}). Try again in a minute.`;
  if (code) return `${fallback} (error ${code})`;
  return fallback;
}

// ------------------------------------------------------------ changes, history, recovery email

export const CHANGE_STATUS = {
  pending_email: { label: 'New email not confirmed', variant: 'underReview' },
  pending_approval: { label: 'Waiting for approval', variant: 'underReview' },
  approved: { label: 'Approved', variant: 'approved' },
  rejected: { label: 'Not approved', variant: 'rejected' },
  cancelled: { label: 'Cancelled', variant: 'neutral' },
};

export const CHANGE_TYPE_LABELS = {
  change_institution: 'College change',
  change_email: 'College email change',
  change_roll: 'Roll number change',
};

/** Lines that say what a change request changes, old value first. */
export function changeSummary(request) {
  if (!request) return [];
  const lines = [];
  if (request.old_institution_name !== request.new_institution_name) {
    lines.push(`College: ${request.old_institution_name || 'old college'} to ${request.new_institution_name || 'new college'}`);
  }
  if (request.old_email !== request.new_email) lines.push(`College email: ${request.old_email} to ${request.new_email}`);
  if (request.old_roll_number !== request.new_roll_number) {
    lines.push(`Roll number: ${request.old_roll_number} to ${request.new_roll_number}`);
  }
  return lines;
}

/** Which box to show for the student's latest change request. */
export function changeView(request) {
  switch (request?.status) {
    case 'pending_email':
      return 'code';
    case 'pending_approval':
      return 'waiting';
    case 'rejected':
      return 'rejected';
    default:
      return 'none';
  }
}

export const EVENT_LABELS = {
  requested: 'Link requested',
  email_verified: 'College email confirmed',
  auto_approved: 'Approved automatically',
  approved: 'Approved',
  rejected: 'Rejected',
  revoked: 'Access removed',
  change_requested: 'Change requested',
  change_email_verified: 'New college email confirmed',
  change_approved: 'Change approved',
  change_rejected: 'Change rejected',
  change_cancelled: 'Change cancelled by the student',
};

export function eventLabel(event) {
  return EVENT_LABELS[event] || String(event || '').replace(/_/g, ' ');
}

/** First form values: a new student whose login email is a college email gets it filled in. */
export function startingLinkForm(link, suggestion, loginEmail) {
  const form = emptyLinkForm(link);
  if (!link && suggestion?.id) {
    form.institution_id = suggestion.id;
    form.college_email = loginEmail || '';
  }
  return form;
}

export function validateRecoveryEmail(value, loginEmail) {
  const email = String(value || '').trim().toLowerCase();
  if (!email) return 'Enter a personal email.';
  if (!EMAIL_RE.test(email)) return 'Enter a full email address.';
  if (email === String(loginEmail || '').trim().toLowerCase()) return 'Use a different email from your login email.';
  return '';
}
