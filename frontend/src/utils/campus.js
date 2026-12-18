/** Campus drives helpers (AspirePath 2.0, P3). Pure functions, tested with node --test. */

export const RESULT_VIEW = {
  eligible: { label: 'Eligible', variant: 'approved' },
  ineligible: { label: 'Not eligible', variant: 'rejected' },
  needs_review: { label: 'Needs review', variant: 'underReview' },
};

export const DRIVE_STATUS_VIEW = {
  draft: { label: 'Draft', variant: 'draft' },
  published: { label: 'Open', variant: 'published' },
  closed: { label: 'Closed', variant: 'neutral' },
  cancelled: { label: 'Cancelled', variant: 'rejected' },
};

export const APPLICATION_LABELS = {
  interested: 'Interested',
  withdrawn: 'Withdrawn',
  shortlisted: 'Shortlisted',
  not_shortlisted: 'Not shortlisted',
};

export const OUTCOMES = [
  { value: '', label: 'No outcome yet' },
  { value: 'selected', label: 'Selected' },
  { value: 'not_selected', label: 'Not selected' },
  { value: 'offer_declined', label: 'Offer declined' },
  { value: 'absent', label: 'Absent' },
];

export const DRIVE_LISTS = [
  { value: 'eligible', label: 'Eligible' },
  { value: 'needs_review', label: 'Needs review' },
  { value: 'ineligible', label: 'Not eligible' },
  { value: 'interested', label: 'Interested' },
  { value: 'shortlisted', label: 'Shortlisted' },
  { value: 'all', label: 'All students' },
];

export const JOB_TYPES = ['Full-time', 'Internship', 'Contract', 'Part-time'];
export const CGPA_SCALES = ['10', '5', '4', { value: 'percent', label: '%' }];
export const SCORE_SCALES = [
  { value: 'percent', label: '%' },
  { value: '10', label: 'out of 10' },
  { value: '5', label: 'out of 5' },
  { value: '4', label: 'out of 4' },
];

/** "CSE, IT" or "CSE\nIT" to ["CSE", "IT"], without blanks or repeats. */
export function splitList(text) {
  const out = [];
  for (const part of String(text || '').split(/[,\n]/)) {
    const clean = part.replace(/\s+/g, ' ').trim();
    if (clean && !out.some((item) => item.toLowerCase() === clean.toLowerCase())) out.push(clean);
  }
  return out;
}

const num = (value) => {
  const raw = String(value ?? '').trim();
  if (raw === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : raw; // the server explains a bad value
};

export const EMPTY_CRITERIA = {
  degrees: '', branches: '', batches: '', min_cgpa: '', cgpa_scale: '10', min_tenth: '', tenth_scale: 'percent',
  min_twelfth: '', twelfth_scale: 'percent', min_diploma: '', diploma_scale: 'percent', max_active_backlogs: '',
  max_historical_backlogs: '', max_gap_months: '',
};

/** API criteria to editable form strings. */
export function criteriaForm(criteria = {}) {
  const text = (v) => (v === null || v === undefined ? '' : String(v));
  return {
    ...EMPTY_CRITERIA,
    degrees: (criteria.degrees || []).join(', '),
    branches: (criteria.branches || []).join(', '),
    batches: (criteria.batches || []).join(', '),
    min_cgpa: text(criteria.min_cgpa),
    cgpa_scale: criteria.cgpa_scale || '10',
    min_tenth: text(criteria.min_tenth),
    tenth_scale: criteria.tenth_scale || 'percent',
    min_twelfth: text(criteria.min_twelfth),
    twelfth_scale: criteria.twelfth_scale || 'percent',
    min_diploma: text(criteria.min_diploma),
    diploma_scale: criteria.diploma_scale || 'percent',
    max_active_backlogs: text(criteria.max_active_backlogs),
    max_historical_backlogs: text(criteria.max_historical_backlogs),
    max_gap_months: text(criteria.max_gap_months),
  };
}

/** Form strings to the API body. An empty box means no rule (null), never 0. */
export function criteriaPayload(form) {
  const list = (value) => {
    const items = splitList(value);
    return items.length ? items : null;
  };
  const batches = list(form.batches);
  const out = {
    degrees: list(form.degrees),
    branches: list(form.branches),
    batches: batches ? batches.map(num) : null,
  };
  for (const [field, scale] of [['min_cgpa', 'cgpa_scale'], ['min_tenth', 'tenth_scale'],
    ['min_twelfth', 'twelfth_scale'], ['min_diploma', 'diploma_scale']]) {
    out[field] = num(form[field]);
    out[scale] = out[field] === null ? null : form[scale];
  }
  for (const field of ['max_active_backlogs', 'max_historical_backlogs', 'max_gap_months']) out[field] = num(form[field]);
  return out;
}

export function drivePayload(details, criteria) {
  return {
    title: details.title.trim(),
    company_name: details.company_name.trim(),
    job_type: details.job_type,
    location: details.location.trim() || null,
    compensation: details.compensation.trim() || null,
    description: details.description.trim() || null,
    deadline: details.deadline ? new Date(details.deadline).toISOString() : null,
    criteria: criteriaPayload(criteria),
  };
}

/** ISO date to the value a datetime-local input wants, in local time. */
export function toLocalInput(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function formatDate(iso) {
  if (!iso) return '';
  // Server times are UTC; a time with no zone (SQLite) would otherwise read as local time.
  const text = String(iso);
  const date = new Date(/T\d\d:\d\d(:\d\d(\.\d+)?)?$/.test(text) ? `${text}Z` : text);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

/** Placement staff: an approved faculty link on an approved college, or an admin. */
export function isPlacementStaff(user, mine) {
  if (!user) return false;
  if (user.role === 'ADMIN') return true;
  return (mine?.faculty || []).some((link) => link.status === 'approved');
}

/** What the student sees on a drive card next to the button. */
export function interestState(drive) {
  if (drive.application === 'shortlisted') return { label: 'Shortlisted', action: null };
  if (drive.application === 'interested') return { label: 'Interest sent', action: 'withdraw' };
  if (drive.application === 'not_shortlisted') return { label: 'Not shortlisted', action: null };
  if (drive.can_apply) return { label: '', action: 'interest' };
  if (drive.status !== 'published') return { label: 'Closed', action: null };
  if (drive.result === 'eligible') return { label: 'Deadline passed', action: null };
  return { label: '', action: null };
}

export function cgpaText(row) {
  if (row.cgpa === null || row.cgpa === undefined) return 'Not given';
  return `${row.cgpa}${row.cgpa_scale ? ` / ${row.cgpa_scale}` : ''}`;
}

/** Dashboard campus card for each college link state (P5). */
export function campusCardView(summary) {
  if (!summary) return null;
  const link = (label, to) => ({ label, to });
  const college = summary.college || 'your college';
  switch (summary.state) {
    case 'none':
      return { tone: 'neutral', title: 'Link your college', body: 'Link your college email to see campus drives your college runs.', action: link('Link my college', '/my-college'), stats: false };
    case 'pending_email':
      return { tone: 'waiting', title: 'Confirm your college email', body: `Enter the code we sent to your ${college} email to finish linking.`, action: link('Enter code', '/my-college'), stats: false };
    case 'pending_approval':
      return { tone: 'waiting', title: 'College link waiting for approval', body: `${college} checks your details. Campus drives show here once approved.`, action: link('View my college', '/my-college'), stats: false };
    case 'approved':
      return { tone: 'ok', title: `Campus placements at ${college}`, body: '', action: link('See campus drives', '/campus-placements'), stats: true };
    case 'change_pending':
      return { tone: 'ok', title: `Campus placements at ${college}`, body: 'Your detail change is waiting for approval. You can still use campus drives.', action: link('See campus drives', '/campus-placements'), stats: true };
    case 'rejected':
      return { tone: 'problem', title: 'College link not approved', body: summary.reason || 'Check your details and try again.', action: link('Fix my college link', '/my-college'), stats: false };
    case 'revoked':
      return { tone: 'problem', title: 'College link removed', body: summary.reason || 'Your college removed the link.', action: link('View my college', '/my-college'), stats: false };
    case 'college_paused':
      return { tone: 'waiting', title: 'Campus placements paused', body: `${college} is not taking part on AspirePath right now.`, action: link('View my college', '/my-college'), stats: false };
    default:
      return null;
  }
}

/** Academic fields placement staff can verify, in wizard order (matches VERIFIABLE_FIELDS in the backend). */
export const VERIFIABLE = [
  ['degree', 'Degree'], ['branch', 'Branch'], ['graduation_year', 'Graduation year'], ['cgpa', 'CGPA'],
  ['cgpa_scale', 'CGPA scale'], ['tenth_score', '10th score'], ['tenth_scale', '10th scale'],
  ['twelfth_route', 'After 10th'], ['twelfth_score', '12th score'], ['twelfth_scale', '12th scale'],
  ['diploma_score', 'Diploma score'], ['diploma_scale', 'Diploma scale'], ['active_backlogs', 'Active backlogs'],
  ['historical_backlogs', 'Backlogs ever'], ['education_gap_months', 'Education gap (months)'],
];

/** Fields with a value that are not verified yet: the ones staff can tick. */
export function verifiableNow(values = {}, verification = {}) {
  return VERIFIABLE.filter(([field]) => values[field] !== null && values[field] !== undefined && values[field] !== ''
    && verification[field] !== 'verified').map(([field]) => field);
}

/** What staff should look at first, built only from real counts. Empty when nothing waits. */
export function attentionItems(data) {
  if (!data) return [];
  const items = [];
  const plural = (n, one, many) => (n === 1 ? one : many);
  if (data.pending_changes) {
    items.push({ text: `${data.pending_changes} ${plural(data.pending_changes, 'detail change', 'detail changes')} from students to approve`, to: '/placement/changes' });
  }
  if (data.flagged_interest) {
    items.push({ text: `${data.flagged_interest} interested ${plural(data.flagged_interest, 'student no longer matches', 'students no longer match')} a drive after a rule change`, to: '/placement/drives?status=published' });
  }
  if (data.drives?.draft) {
    items.push({ text: `${data.drives.draft} ${plural(data.drives.draft, 'draft drive is', 'draft drives are')} not published yet`, to: '/placement/drives?status=draft' });
  }
  if (data.waiting_links) {
    items.push({ text: `${data.waiting_links} ${plural(data.waiting_links, 'student is', 'students are')} waiting for AspirePath to approve their college link`, to: '/placement/college' });
  }
  return items;
}

/** Drives page: status tab, text search on title and company, then sort. Pure, for tests. */
export function filterDrives(drives = [], { status = '', search = '', sort = 'newest' } = {}) {
  const q = search.trim().toLowerCase();
  const rows = drives.filter((d) => (!status || d.status === status)
    && (!q || `${d.title} ${d.company_name}`.toLowerCase().includes(q)));
  const time = (value, empty) => (value ? new Date(value).getTime() : empty);
  if (sort === 'deadline') {
    return [...rows].sort((a, b) => time(a.deadline, Infinity) - time(b.deadline, Infinity));
  }
  return [...rows].sort((a, b) => time(b.created_at, 0) - time(a.created_at, 0));
}

/** Where someone lands after signing in with no page asked for: staff go to their placement dashboard. */
export function landingFor(user, mine) {
  if (!user || user.role === 'ADMIN') return null;
  return isPlacementStaff(user, mine) ? '/placement' : '/dashboard';
}
