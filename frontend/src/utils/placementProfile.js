/** Placement profile wizard helpers (AspirePath 2.0, P2). Pure functions, tested with node --test. */

export const STEP_FIELDS = {
  1: ['full_name', 'phone', 'current_city'],
  2: ['degree', 'branch', 'specialization', 'graduation_year'],
  3: ['cgpa', 'cgpa_scale', 'tenth_score', 'tenth_scale', 'twelfth_route', 'twelfth_score', 'twelfth_scale',
    'diploma_score', 'diploma_scale'],
  4: ['active_backlogs', 'historical_backlogs', 'education_gap_months'],
  5: ['skills'],
  6: ['has_experience', 'resume_details'],
  7: ['github_url', 'linkedin_url', 'portfolio_url'],
  8: ['placement_status', 'preferences'],
};

export const TOTAL_STEPS = 8;
export const NUMBER_FIELDS = ['graduation_year', 'cgpa', 'tenth_score', 'twelfth_score', 'diploma_score',
  'active_backlogs', 'historical_backlogs', 'education_gap_months'];
export const WHOLE_NUMBER_FIELDS = ['graduation_year', 'active_backlogs', 'historical_backlogs', 'education_gap_months'];

export const CGPA_SCALES = [
  { value: '10', label: 'Out of 10' },
  { value: '5', label: 'Out of 5' },
  { value: '4', label: 'Out of 4' },
  { value: 'percent', label: 'Percentage' },
];
export const SCORE_SCALES = [
  { value: 'percent', label: 'Percentage' },
  { value: '10', label: 'CGPA out of 10' },
  { value: '5', label: 'CGPA out of 5' },
  { value: '4', label: 'CGPA out of 4' },
];
/** Standard names the server stores; typing another spelling ("b tech", "Computer Science") is fine too. */
export const DEGREE_OPTIONS = ['B.Tech', 'B.E.', 'M.Tech', 'M.E.', 'B.Sc', 'M.Sc', 'BCA', 'MCA', 'B.Com', 'BBA', 'MBA',
  'B.A.', 'B.Pharm', 'Diploma'];
export const BRANCH_OPTIONS = ['CSE', 'CSE (AI and ML)', 'CSE (Data Science)', 'AI and DS', 'IT', 'ECE', 'EEE', 'EE',
  'MECH', 'CIVIL', 'CHEM', 'EIE'];
export const SCALE_MAX = { percent: 100, 10: 10, 5: 5, 4: 4 };
export const TWELFTH_ROUTES = [
  { value: '12th', label: '12th (Intermediate / PUC)' },
  { value: 'diploma', label: 'Diploma' },
  { value: 'not_applicable', label: 'Not applicable' },
];
export const PLACEMENT_STATUSES = [
  { value: 'looking', label: 'Looking for a job or internship' },
  { value: 'placed', label: 'Already placed' },
  { value: 'higher_studies', label: 'Going for higher studies' },
  { value: 'not_interested', label: 'Not looking right now' },
];
export const JOB_TYPES = [
  { value: 'full_time', label: 'Full time' },
  { value: 'internship', label: 'Internship' },
  { value: 'part_time', label: 'Part time' },
  { value: 'contract', label: 'Contract' },
];

const text = (value) => (value === null || value === undefined ? '' : String(value));

/** API values to form state. Numbers become strings so inputs can be empty; null stays "not told yet". */
export function formFromValues(values = {}) {
  const form = {};
  for (const fields of Object.values(STEP_FIELDS)) {
    for (const field of fields) {
      if (field === 'skills') form.skills = Array.isArray(values.skills) ? [...values.skills] : [];
      else if (field === 'preferences') {
        const prefs = values.preferences || {};
        form.preferences = {
          roles: Array.isArray(prefs.roles) ? [...prefs.roles] : [],
          locations: Array.isArray(prefs.locations) ? [...prefs.locations] : [],
          job_types: Array.isArray(prefs.job_types) ? [...prefs.job_types] : [],
          open_to_relocate: typeof prefs.open_to_relocate === 'boolean' ? prefs.open_to_relocate : null,
        };
      } else if (field === 'resume_details') {
        form.resume_details = Object.fromEntries(Object.entries(values.resume_details || {}).map(([key, items]) => [key, [...items]]));
      } else if (field === 'has_experience') {
        form.has_experience = typeof values.has_experience === 'boolean' ? values.has_experience : null;
      } else form[field] = text(values[field]);
    }
  }
  return form;
}

export function toNumberOrNull(value) {
  const raw = String(value ?? '').trim();
  if (raw === '') return null;
  const number = Number(raw);
  return Number.isFinite(number) ? number : NaN;
}

/** Form state for one step to the API payload. Empty text becomes null. */
export function stepPayload(step, form) {
  const out = {};
  for (const field of STEP_FIELDS[step] || []) {
    const value = form[field];
    if (NUMBER_FIELDS.includes(field)) out[field] = toNumberOrNull(value);
    else if (field === 'skills' || field === 'preferences' || field === 'has_experience' || field === 'resume_details') out[field] = value;
    else out[field] = String(value ?? '').trim() || null;
  }
  return out;
}

function checkScore(errors, form, score, scale, label) {
  const value = toNumberOrNull(form[score]);
  if (value === null) return;
  if (Number.isNaN(value) || value < 0) {
    errors[score] = `Enter your ${label} as a number.`;
    return;
  }
  if (!form[scale]) {
    errors[scale] = 'Choose the scale.';
    return;
  }
  const max = SCALE_MAX[form[scale]];
  if (value > max) errors[score] = `${label} cannot be more than ${max} on this scale.`;
}

function checkWhole(errors, form, field, label, low, high) {
  const value = toNumberOrNull(form[field]);
  if (value === null) return;
  if (Number.isNaN(value) || !Number.isInteger(value) || value < low || value > high) {
    errors[field] = `${label} must be a whole number from ${low} to ${high}.`;
  }
}

/** Same rules as the backend, so most mistakes show before saving. Empty fields are allowed (save and finish later). */
export function validateStep(step, form) {
  const errors = {};
  if (step === 1) {
    if (String(form.full_name || '').trim().length < 2) errors.full_name = 'Enter your full name.';
    const phone = String(form.phone || '').trim();
    if (phone && (!/^[0-9+\- ]+$/.test(phone) || phone.replace(/\D/g, '').length < 7)) {
      errors.phone = 'Enter the full phone number, digits only.';
    }
  }
  if (step === 2) checkWhole(errors, form, 'graduation_year', 'Graduation year', 2000, 2040);
  if (step === 3) {
    checkScore(errors, form, 'cgpa', 'cgpa_scale', 'CGPA');
    checkScore(errors, form, 'tenth_score', 'tenth_scale', '10th score');
    if (form.twelfth_route === '12th') checkScore(errors, form, 'twelfth_score', 'twelfth_scale', '12th score');
    if (form.twelfth_route === 'diploma') checkScore(errors, form, 'diploma_score', 'diploma_scale', 'Diploma score');
  }
  if (step === 4) {
    checkWhole(errors, form, 'active_backlogs', 'Active backlogs', 0, 60);
    checkWhole(errors, form, 'historical_backlogs', 'Backlogs ever', 0, 60);
    checkWhole(errors, form, 'education_gap_months', 'Education gap', 0, 240);
    const active = toNumberOrNull(form.active_backlogs);
    const ever = toNumberOrNull(form.historical_backlogs);
    if (!errors.historical_backlogs && active !== null && ever !== null && ever < active) {
      errors.historical_backlogs = 'Backlogs ever cannot be less than active backlogs.';
    }
  }
  return errors;
}

/** Adds a tag once, ignoring case and extra spaces. */
export function addTag(list, value, limit = 50) {
  const clean = String(value || '').replace(/\s+/g, ' ').trim();
  if (!clean || list.length >= limit || list.some((item) => item.toLowerCase() === clean.toLowerCase())) return list;
  return [...list, clean];
}

/** Fields of this step that are verified and were edited, so the student is told a change request goes out. */
export function editedVerifiedFields(step, form, values = {}, verification = {}) {
  const payload = stepPayload(step, form);
  return Object.keys(payload).filter((field) => {
    if (verification[field] !== 'verified') return false;
    const before = values[field] ?? null;
    return JSON.stringify(payload[field]) !== JSON.stringify(before);
  });
}

/** The dashboard card: what to show and where to send the student. */
export function completionPrompt(state) {
  if (!state || state.complete) return null;
  const first = state.missing?.[0];
  const step = first?.step || state.wizard_step || 1;
  return {
    percent: state.placement_percent ?? 0,
    action: state.started ? 'Continue your placement profile' : 'Start your placement profile',
    next: first ? `Next: ${first.label}` : '',
    to: `/placement-profile?step=${step}`,
  };
}

export const ESSENTIAL_FIELDS = [
  'full_name',
  'phone',
  'degree',
  'branch',
  'graduation_year',
  'cgpa',
  'cgpa_scale',
  'active_backlogs',
];

export const PROFILE_STATUS_META = {
  essential_pending: { label: 'Essential Profile Pending', variant: 'underReview' },
  essential_completed: { label: 'Essential Profile Completed', variant: 'published' },
  full_completed: { label: 'Full Profile Completed', variant: 'approved' },
};

export const VERIFICATION_STATUS_LABELS = {
  none: 'Not verified yet',
  self_reported: 'Pending faculty verification',
  partially_verified: 'Partially verified by faculty',
  verified: 'Verified by faculty',
};

export function essentialPayload(form) {
  const out = {};
  for (const field of ESSENTIAL_FIELDS) {
    const value = form[field];
    if (NUMBER_FIELDS.includes(field)) out[field] = toNumberOrNull(value);
    else out[field] = String(value ?? '').trim() || null;
  }
  return out;
}

export function validateEssential(form, { submit = false } = {}) {
  const errors = {};
  const name = String(form.full_name || '').trim();
  if (submit && name.length < 2) errors.full_name = 'Enter your full name.';
  else if (name && name.length < 2) errors.full_name = 'Enter your full name.';

  const phone = String(form.phone || '').trim();
  if (submit && !phone) {
    errors.phone = 'Enter your phone number.';
  } else if (phone && (!/^[0-9+\- ]+$/.test(phone) || phone.replace(/\D/g, '').length < 7)) {
    errors.phone = 'Enter the full phone number, digits only.';
  }

  if (submit && !String(form.degree || '').trim()) errors.degree = 'Enter your degree.';
  if (submit && !String(form.branch || '').trim()) errors.branch = 'Enter your branch.';

  const year = toNumberOrNull(form.graduation_year);
  if (submit && year === null) errors.graduation_year = 'Enter your graduation year.';
  else checkWhole(errors, form, 'graduation_year', 'Graduation year', 2000, 2040);

  const cgpa = toNumberOrNull(form.cgpa);
  if (submit && cgpa === null) errors.cgpa = 'Enter your current CGPA.';
  else checkScore(errors, form, 'cgpa', 'cgpa_scale', 'CGPA');
  if (submit && cgpa !== null && !form.cgpa_scale) errors.cgpa_scale = 'Choose the scale.';

  const backlogs = toNumberOrNull(form.active_backlogs);
  if (submit && backlogs === null) errors.active_backlogs = 'Enter 0 if you have no active backlogs.';
  else checkWhole(errors, form, 'active_backlogs', 'Active backlogs', 0, 60);

  return errors;
}

export function editedEssentialVerifiedFields(form, values = {}, verification = {}) {
  const payload = essentialPayload(form);
  return Object.keys(payload).filter((field) => {
    if (verification[field] !== 'verified') return false;
    const before = values[field] ?? null;
    return JSON.stringify(payload[field]) !== JSON.stringify(before);
  });
}

export function profileModeFromQuery(search) {
  const params = new URLSearchParams(search || '');
  const mode = params.get('mode');
  if (mode === 'advanced') return 'advanced';
  if (mode === 'essential') return 'essential';
  if (params.has('step')) return 'advanced';
  return 'essential';
}

export function profileStatusView(state) {
  if (!state) return null;
  const essentialComplete = Boolean(state.essential_complete ?? state.essential?.complete);
  const fullComplete = Boolean(state.complete ?? state.advanced_complete);
  const statusKey = fullComplete
    ? 'full_completed'
    : essentialComplete
      ? 'essential_completed'
      : 'essential_pending';
  const meta = PROFILE_STATUS_META[statusKey];
  const essentialPercent = state.essential_percent ?? state.essential?.percent ?? state.placement_percent ?? 0;
  const overallPercent = state.placement_percent ?? 0;
  const firstMissing = state.missing?.[0];
  const nextEssential = state.essential_missing?.[0] ?? state.essential?.missing?.[0];

  let action = 'Complete Essential Profile';
  let to = '/placement-profile';
  let next = nextEssential ? `Next: ${nextEssential.label}` : '';
  let percent = essentialPercent;
  let progressLabel = 'Essential profile progress';

  if (fullComplete) {
    action = 'View Placement Profile';
    to = '/placement-profile';
    next = 'All essential and advanced placement sections are completed.';
    percent = 100;
    progressLabel = 'Full profile complete';
  } else if (essentialComplete) {
    action = 'Complete Advanced Profile';
    to = firstMissing?.step ? `/placement-profile?mode=advanced&step=${firstMissing.step}` : '/placement-profile?mode=advanced';
    next = firstMissing
      ? `Required for campus drive shortlisting · Next: ${firstMissing.label}`
      : 'Complete all 8 sections to unlock campus drive shortlisting.';
    percent = overallPercent;
    progressLabel = 'Full profile progress';
  }

  return {
    statusKey,
    label: meta.label,
    variant: meta.variant,
    essentialComplete,
    fullComplete,
    essentialPercent,
    overallPercent,
    percent,
    progressLabel,
    verificationStatus: state.verification_status || 'none',
    verificationLabel: VERIFICATION_STATUS_LABELS[state.verification_status || 'none'] || 'Not verified yet',
    action,
    to,
    next,
  };
}

export function stepFromQuery(search, fallback = 1) {
  const value = Number(new URLSearchParams(search || '').get('step'));
  return Number.isInteger(value) && value >= 1 && value <= TOTAL_STEPS ? value : fallback;
}

export function displayValue(value) {
  if (value === null || value === undefined || value === '') return 'Not given';
  if (value === '12th') return '12th';
  if (value === 'not_applicable') return 'Not applicable';
  return String(value);
}
