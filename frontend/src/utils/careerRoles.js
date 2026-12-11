// Helpers for the admin career roles page and the student role picker. Pure, so node --test covers them.
// Limits mirror backend/app/services/career_roles.py.

export const ROLE_LIMITS = {
  titleMax: 80,
  domainMax: 60,
  descriptionMin: 10,
  descriptionMax: 300,
  skillNameMax: 60,
  categoryMax: 40,
  durationMax: 30,
  textMax: 300,
  objectiveMax: 200,
  prerequisitesMax: 10,
  resourceTitleMax: 120,
  urlMax: 500,
};

// Used until the server sends its own options.
export const DEFAULT_OPTIONS = {
  resource_types: ['Documentation', 'Tutorial', 'Guide', 'Course'],
  categories: [],
  domains: [],
  max_skills: 30,
  max_resources: 6,
  max_objectives: 8,
};

// The four stages of the student roadmap (generate_learning_roadmap in the backend).
export const STAGE_OPTIONS = [
  { value: 1, label: 'Stage 1: Core fundamentals and tools' },
  { value: 2, label: 'Stage 2: Frameworks and APIs' },
  { value: 3, label: 'Stage 3: Data, storage and infrastructure' },
  { value: 4, label: 'Stage 4: Production, testing and capstones' },
];

export const ROLE_VIEWS = [
  { value: 'all', label: 'All' },
  { value: 'visible', label: 'Shown' },
  { value: 'hidden', label: 'Hidden' },
  { value: 'custom', label: 'Added by you' },
];

// Same cleanup as the server: control characters and runs of spaces become one space.
const squeeze = (value) => String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();

let keySeed = 0;
const nextKey = (prefix) => {
  keySeed += 1;
  return `${prefix}-${keySeed}`;
};

export function emptyResource() {
  return { key: nextKey('resource'), title: '', url: '', resource_type: 'Documentation' };
}

export function emptySkill() {
  return {
    key: nextKey('skill'),
    name: '',
    category: '',
    is_essential: true,
    learning_stage: 1,
    estimated_duration: '1-2 weeks',
    why_it_matters: '',
    objectivesText: '',
    practice_exercise: '',
    prerequisitesText: '',
    resources: [],
  };
}

export function emptyRoleForm() {
  return { title: '', domain: '', description: '', skills: [emptySkill()] };
}

/** A role from the server as editable form state (objectives one per line, prerequisites comma separated). */
export function roleToForm(role) {
  return {
    title: role.title || '',
    domain: role.domain || '',
    description: role.description || '',
    skills: (role.skills || []).map((skill) => ({
      key: nextKey('skill'),
      name: skill.name || '',
      category: skill.category || '',
      is_essential: skill.is_essential !== false,
      learning_stage: Number(skill.learning_stage) || 1,
      estimated_duration: skill.estimated_duration || '',
      why_it_matters: skill.why_it_matters || '',
      objectivesText: (skill.learning_objectives || []).join('\n'),
      practice_exercise: skill.practice_exercise || '',
      prerequisitesText: (skill.prerequisites || []).join(', '),
      resources: (skill.resources || []).map((resource) => ({
        key: nextKey('resource'),
        title: resource.title || '',
        url: resource.url || '',
        resource_type: resource.resource_type || 'Documentation',
      })),
    })),
  };
}

export const splitLines = (text) => String(text ?? '').split('\n').map(squeeze).filter(Boolean);

/** Comma separated names, trimmed, without blanks or repeats (case does not matter). */
export function splitNames(text) {
  const seen = new Set();
  return String(text ?? '').split(',').map(squeeze).filter((name) => {
    const key = name.toLowerCase();
    if (!name || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

const isBlankResource = (resource) => !squeeze(resource.title) && !String(resource.url ?? '').trim();

export function formToPayload(form, revision, { includeTitle = false } = {}) {
  const payload = {
    revision,
    domain: squeeze(form.domain),
    description: squeeze(form.description),
    skills: form.skills.map((skill) => ({
      name: squeeze(skill.name),
      category: squeeze(skill.category),
      is_essential: Boolean(skill.is_essential),
      learning_stage: Number(skill.learning_stage) || 1,
      estimated_duration: squeeze(skill.estimated_duration),
      why_it_matters: squeeze(skill.why_it_matters),
      learning_objectives: splitLines(skill.objectivesText),
      practice_exercise: squeeze(skill.practice_exercise),
      prerequisites: splitNames(skill.prerequisitesText),
      resources: skill.resources.filter((resource) => !isBlankResource(resource)).map((resource) => ({
        title: squeeze(resource.title),
        url: String(resource.url ?? '').trim(),
        resource_type: resource.resource_type,
      })),
    })),
  };
  return includeTitle ? { title: squeeze(form.title), ...payload } : payload;
}

export function isWebLink(value) {
  const text = String(value ?? '').trim();
  if (!text || /\s/.test(text)) return false;
  try {
    const url = new URL(text);
    return (url.protocol === 'http:' || url.protocol === 'https:') && Boolean(url.hostname);
  } catch {
    return false;
  }
}

export function titleProblem(title, existingTitles = []) {
  const text = squeeze(title);
  if (text.length < 2) return 'Give the role a title.';
  if (text.length > ROLE_LIMITS.titleMax) return `Keep the title to ${ROLE_LIMITS.titleMax} characters or fewer.`;
  if (!/\p{L}/u.test(text)) return 'Use a title with letters, for example Product Analyst.';
  if (/[\\/]/.test(text)) return 'Leave out slashes, for example UI and UX Designer.';
  if (text.toLowerCase() === 'other') return 'Other is kept for roles students type in themselves. Pick another title.';
  const clash = existingTitles.find((existing) => existing.toLowerCase() === text.toLowerCase());
  return clash ? `A role called ${clash} already exists.` : '';
}

const tooLong = (value, max) => squeeze(value).length > max;

/**
 * Field errors keyed like "domain", "skills.0.name" or "skills.0.resources.1.url".
 * An empty object means the form can be saved.
 */
export function validateRoleForm(form, { isNew = false, existingTitles = [], options = DEFAULT_OPTIONS } = {}) {
  const L = ROLE_LIMITS;
  const errors = {};
  if (isNew) {
    const problem = titleProblem(form.title, existingTitles);
    if (problem) errors.title = problem;
  }
  const domain = squeeze(form.domain);
  if (domain.length < 2) errors.domain = 'Add a domain, for example Data & Analytics.';
  else if (domain.length > L.domainMax) errors.domain = `Keep the domain to ${L.domainMax} characters or fewer.`;
  const description = squeeze(form.description);
  if (description.length < L.descriptionMin) errors.description = 'Describe the role in a sentence (10 characters or more).';
  else if (description.length > L.descriptionMax) errors.description = `Keep the description to ${L.descriptionMax} characters or fewer.`;
  if (!form.skills.length) errors.skills = 'Add at least one skill.';
  else if (form.skills.length > options.max_skills) errors.skills = `A role can have up to ${options.max_skills} skills.`;

  const seen = new Set();
  form.skills.forEach((skill, i) => {
    const at = (field) => `skills.${i}.${field}`;
    const name = squeeze(skill.name);
    if (!name) errors[at('name')] = 'Name the skill.';
    else if (name.length > L.skillNameMax) errors[at('name')] = `Keep the name to ${L.skillNameMax} characters or fewer.`;
    else if (seen.has(name.toLowerCase())) errors[at('name')] = `${name} is listed twice. Keep one.`;
    seen.add(name.toLowerCase());

    const category = squeeze(skill.category);
    if (category.length < 2) errors[at('category')] = 'Pick or type a category.';
    else if (category.length > L.categoryMax) errors[at('category')] = `Keep the category to ${L.categoryMax} characters or fewer.`;
    const duration = squeeze(skill.estimated_duration);
    if (!duration) errors[at('estimated_duration')] = 'Say how long it takes, for example 2 weeks.';
    else if (duration.length > L.durationMax) errors[at('estimated_duration')] = `Keep this to ${L.durationMax} characters or fewer.`;
    if (tooLong(skill.why_it_matters, L.textMax)) errors[at('why_it_matters')] = `Keep this to ${L.textMax} characters or fewer.`;
    if (tooLong(skill.practice_exercise, L.textMax)) errors[at('practice_exercise')] = `Keep this to ${L.textMax} characters or fewer.`;

    const objectives = splitLines(skill.objectivesText);
    if (objectives.length > options.max_objectives) {
      errors[at('objectives')] = `Up to ${options.max_objectives} objectives, one per line.`;
    } else if (objectives.some((line) => line.length > L.objectiveMax)) {
      errors[at('objectives')] = `Keep each objective to ${L.objectiveMax} characters or fewer.`;
    }
    const prerequisites = splitNames(skill.prerequisitesText);
    if (prerequisites.length > L.prerequisitesMax) {
      errors[at('prerequisites')] = `Up to ${L.prerequisitesMax} prerequisites.`;
    } else if (prerequisites.some((p) => p.length > L.skillNameMax)) {
      errors[at('prerequisites')] = `Keep each prerequisite to ${L.skillNameMax} characters or fewer.`;
    } else if (name && prerequisites.some((p) => p.toLowerCase() === name.toLowerCase())) {
      errors[at('prerequisites')] = `${name} cannot be its own prerequisite.`;
    }

    if (skill.resources.filter((resource) => !isBlankResource(resource)).length > options.max_resources) {
      errors[at('resources')] = `Up to ${options.max_resources} links per skill.`;
    }
    skill.resources.forEach((resource, j) => {
      if (isBlankResource(resource)) return;
      const linkAt = (field) => `skills.${i}.resources.${j}.${field}`;
      const linkTitle = squeeze(resource.title);
      if (linkTitle.length < 2) errors[linkAt('title')] = 'Name the link.';
      else if (linkTitle.length > L.resourceTitleMax) errors[linkAt('title')] = `Keep the name to ${L.resourceTitleMax} characters or fewer.`;
      const url = String(resource.url ?? '').trim();
      if (url.length > L.urlMax) errors[linkAt('url')] = `Keep the link to ${L.urlMax} characters or fewer.`;
      else if (!isWebLink(url)) errors[linkAt('url')] = 'Use a full link that starts with https://.';
      if (!options.resource_types.includes(resource.resource_type)) errors[linkAt('resource_type')] = 'Pick a type.';
    });
  });
  return errors;
}

/** Indexes of skills that have at least one error, so the editor can open them. */
export function skillsWithErrors(errors) {
  const found = new Set();
  Object.keys(errors).forEach((key) => {
    const match = /^skills\.(\d+)\./.exec(key);
    if (match) found.add(Number(match[1]));
  });
  return [...found].sort((a, b) => a - b);
}

export function moveItem(list, index, delta) {
  const target = index + delta;
  if (target < 0 || target >= list.length) return list;
  const next = [...list];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

export function filterRoles(roles, query, view) {
  const q = squeeze(query).toLowerCase();
  return roles.filter((role) => {
    if (view === 'visible' && role.hidden) return false;
    if (view === 'hidden' && !role.hidden) return false;
    if (view === 'custom' && role.source !== 'custom') return false;
    return !q || role.title.toLowerCase().includes(q) || (role.domain || '').toLowerCase().includes(q);
  });
}

export function viewCounts(roles) {
  return {
    all: roles.length,
    visible: roles.filter((role) => !role.hidden).length,
    hidden: roles.filter((role) => role.hidden).length,
    custom: roles.filter((role) => role.source === 'custom').length,
  };
}

export const studentsLabel = (count) => (count === 1 ? '1 student' : `${count || 0} students`);

export function deleteBlockedReason(role) {
  if (role.source !== 'custom') return 'Built-in roles cannot be deleted. Hide the role instead.';
  if (role.students > 0) {
    return `${studentsLabel(role.students)} ${role.students === 1 ? 'targets' : 'target'} this role. Hide it instead.`;
  }
  return '';
}

export function hideQuestion(role) {
  const keep = role.students
    ? ` The ${studentsLabel(role.students)} who already ${role.students === 1 ? 'targets' : 'target'} it keep their roadmap.`
    : '';
  return {
    title: `Hide ${role.title}?`,
    message: `Students will no longer see ${role.title} in the role list or in suggestions.${keep}`,
    confirmLabel: 'Hide role',
  };
}

export function resetQuestion(role) {
  return {
    title: `Reset ${role.title}?`,
    message: 'Your edits to this role are removed and the built-in skills, stages and links come back.',
    confirmLabel: 'Reset role',
  };
}

export function deleteQuestion(role) {
  return {
    title: `Delete ${role.title}?`,
    message: 'The role and its skills are removed for good.',
    confirmLabel: 'Delete role',
  };
}

export const DISCARD_QUESTION = {
  title: 'Discard your changes?',
  message: 'You have edits to this role that are not saved yet.',
  confirmLabel: 'Discard changes',
};

function errorPlace(loc) {
  const parts = [];
  for (let i = 0; i < loc.length; i += 1) {
    const part = loc[i];
    if (part === 'body') continue;
    if ((part === 'skills' || part === 'resources') && Number.isInteger(loc[i + 1])) {
      parts.push(`${part === 'skills' ? 'Skill' : 'link'} ${loc[i + 1] + 1}`);
      i += 1;
    } else if (typeof part === 'string') {
      parts.push(part.replace(/_/g, ' '));
    }
  }
  return parts.join(', ');
}

/** The server's message, including FastAPI validation lists, as one readable line. */
export function apiErrorText(err, fallback) {
  const detail = err?.response?.data?.detail;
  if (typeof detail === 'string' && detail) return detail;
  if (Array.isArray(detail) && detail.length) {
    const first = detail[0] || {};
    const message = String(first.msg || '').replace(/^Value error, /, '');
    const place = Array.isArray(first.loc) ? errorPlace(first.loc) : '';
    if (message) return place ? `${place}: ${message}` : message;
  }
  return fallback;
}

/**
 * Titles for the student role picker: the server's listed roles (or the built-in fallback when the
 * request failed), plus the student's saved role when it is no longer listed, so it still shows as chosen.
 */
export function pickerRoleTitles(apiRoles, savedRole, fallback = []) {
  const titles = Array.isArray(apiRoles) ? apiRoles.map((role) => role?.title).filter(Boolean) : [];
  const list = titles.length ? titles : [...fallback];
  const saved = squeeze(savedRole);
  if (saved && saved !== 'Other' && !list.includes(saved)) list.push(saved);
  return list;
}
