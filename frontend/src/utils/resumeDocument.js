/**
 * Resume builder document logic.
 *
 * Mirrors backend/app/services/resume_render.py: the same blocks drive the
 * live preview here and the PDF, DOCX and ATS text on the server. Keep both
 * in step; test/resumeDocument.test.mjs and the backend tests share a sample
 * and its expected text so a drift fails a test.
 */
import { categorizeSkills } from './skillCategorizer.js';

export const SECTION_KEYS = [
  'summary',
  'education',
  'experience',
  'internships',
  'projects',
  'skills',
  'certifications',
  'achievements',
];

export const SECTION_TITLES = {
  summary: 'Summary',
  education: 'Education',
  experience: 'Experience',
  internships: 'Internships',
  projects: 'Projects',
  skills: 'Skills',
  certifications: 'Certifications',
  achievements: 'Achievements',
};

export const PERSONAL_FIELDS = ['full_name', 'headline', 'email', 'phone', 'location', 'linkedin', 'github', 'portfolio'];

export const DEFAULT_TEMPLATE = 'classic';

// Sizes in points, shared with the server renderer.
export const TEMPLATES = {
  classic: {
    name: 'Classic ATS',
    description: 'Single column, serif type, no graphics. Reads cleanly in any ATS.',
    serif: true,
    align: 'center',
    margin: 0.6,
    nameSize: 20,
    headingSize: 11,
    bodySize: 10.5,
    leading: 1.3,
    accent: '#111827',
    muted: '#4B5563',
    rule: '#111827',
    sectionGap: 10,
    entryGap: 6,
  },
  modern: {
    name: 'Modern Professional',
    description: 'Sans serif with blue section headings and clear structure.',
    serif: false,
    align: 'left',
    margin: 0.6,
    nameSize: 22,
    headingSize: 10.5,
    bodySize: 10,
    leading: 1.35,
    accent: '#1D4ED8',
    muted: '#475569',
    rule: '#CBD5E1',
    sectionGap: 11,
    entryGap: 6,
  },
  technical: {
    name: 'Technical',
    description: 'Puts skills, projects, internships and certifications first.',
    sectionOrder: ['summary', 'skills', 'projects', 'internships', 'experience', 'certifications', 'education', 'achievements'],
    serif: false,
    align: 'left',
    margin: 0.5,
    nameSize: 16,
    headingSize: 9.5,
    bodySize: 9,
    leading: 1.25,
    accent: '#0F172A',
    muted: '#475569',
    rule: '#94A3B8',
    sectionGap: 7,
    entryGap: 4,
  },
};

const TEMPLATE_ALIASES = {
  'classic-tech': 'classic',
  'template-1': 'classic',
  'research-academic': 'classic',
  'template-3': 'classic',
  'modern-minimal': 'modern',
  'template-2': 'modern',
  compact: 'technical',
  'compact-dense': 'technical',
  'template-4': 'technical',
};

// Field limits, matching backend/app/schemas/resume_builder.py.
export const LIMITS = {
  title: 120,
  summary: 3000,
  bullet: 500,
  bullets: 12,
  skill: 60,
  skills: 100,
  education: 10,
  experience: 20,
  projects: 20,
  internships: 20,
  certifications: 30,
  achievements: 30,
};

const PERSONAL_LIMITS = {
  full_name: 120,
  headline: 160,
  email: 254,
  phone: 40,
  location: 120,
  linkedin: 300,
  github: 300,
  portfolio: 300,
};

const ENTRY_LIMITS = {
  location: 120,
  start_date: 40,
  end_date: 40,
  date: 40,
  gpa: 20,
  highlights: 1000,
  tech_stack: 300,
  link: 300,
  title: 200,
  details: 1000,
};

export function resolveTemplate(id) {
  const key = String(id ?? '').trim().toLowerCase();
  if (TEMPLATES[key]) return key;
  return TEMPLATE_ALIASES[key] || DEFAULT_TEMPLATE;
}

export function normalizeSectionOrder(order) {
  const result = [];
  if (Array.isArray(order)) {
    for (const key of order) {
      if (typeof key === 'string' && SECTION_KEYS.includes(key) && !result.includes(key)) result.push(key);
    }
  }
  for (const key of SECTION_KEYS) if (!result.includes(key)) result.push(key);
  return result;
}

// ---------------------------------------------------------------------------
// Coercion
// ---------------------------------------------------------------------------

function text(value) {
  if (value === null || value === undefined) return '';
  if (Array.isArray(value)) return value.map(text).filter(Boolean).join(', ');
  return String(value).trim();
}

function bulletsOf(value) {
  if (value === null || value === undefined) return [];
  let items;
  if (typeof value === 'string') items = value.split('\n');
  else if (Array.isArray(value)) items = value;
  else items = [value];
  // Untrimmed so typing a space at the end of a bullet is not eaten.
  return items.map((b) => (b === null || b === undefined ? '' : String(b)));
}

function skillsOf(value) {
  const out = [];
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const items of Object.values(value)) out.push(...skillsOf(Array.isArray(items) ? items : [items]));
    return out;
  }
  let list = value;
  if (typeof list === 'string') list = list.split(',');
  if (Array.isArray(list)) {
    for (const item of list) {
      if (item && typeof item === 'object') {
        out.push(...skillsOf(item.items || item.skills || item.name || []));
      } else {
        const t = text(item);
        if (t) out.push(t);
      }
    }
  }
  return out;
}

const ENTRY_FIELDS = {
  education: ['institution', 'degree', 'location', 'start_date', 'end_date', 'gpa', 'highlights'],
  experience: ['role', 'company', 'location', 'start_date', 'end_date'],
  internships: ['role', 'company', 'location', 'start_date', 'end_date'],
  projects: ['name', 'tech_stack', 'link'],
  certifications: ['name', 'issuer', 'date', 'link'],
  achievements: ['title', 'date', 'details'],
};
const HAS_BULLETS = new Set(['experience', 'internships', 'projects']);
const HAS_CURRENT = new Set(['experience', 'internships']);

let idCounter = 0;
export function newId() {
  idCounter += 1;
  return `i${Date.now().toString(36)}${idCounter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function emptyItem(section) {
  const item = { id: newId() };
  for (const field of ENTRY_FIELDS[section] || []) item[field] = '';
  if (HAS_CURRENT.has(section)) item.current = false;
  if (HAS_BULLETS.has(section)) item.bullets = [''];
  return item;
}

function entries(section, value) {
  if (!Array.isArray(value)) return [];
  return value
    .filter((raw) => raw && typeof raw === 'object' && !Array.isArray(raw))
    .map((raw) => {
      const item = { id: text(raw.id).slice(0, 64) || newId() };
      for (const field of ENTRY_FIELDS[section]) {
        // Keep the raw string while editing; trimming happens when rendering.
        const v = raw[field];
        item[field] = v === null || v === undefined ? '' : Array.isArray(v) ? text(v) : String(v);
      }
      if (HAS_CURRENT.has(section)) item.current = Boolean(raw.current);
      if (HAS_BULLETS.has(section)) item.bullets = bulletsOf(raw.bullets);
      return item;
    });
}

export function emptyResume(overrides = {}) {
  return normalizeResume({ title: 'Untitled resume', template_id: DEFAULT_TEMPLATE, ...overrides });
}

/** Turns an API response (or legacy row) into the editor shape. */
export function normalizeResume(data = {}) {
  const personalRaw = data.personal_info && typeof data.personal_info === 'object' ? data.personal_info : {};
  const personal = {};
  for (const field of PERSONAL_FIELDS) {
    const v = personalRaw[field];
    personal[field] = v === null || v === undefined ? '' : String(v);
  }
  return {
    id: data.id || null,
    title: data.title || 'Untitled resume',
    template_id: resolveTemplate(data.template_id),
    personal_info: personal,
    summary: data.summary === null || data.summary === undefined ? '' : String(data.summary),
    education: entries('education', data.education),
    experience: entries('experience', data.experience),
    internships: entries('internships', data.internships),
    projects: entries('projects', data.projects),
    skills: skillsOf(data.skills),
    certifications: entries('certifications', data.certifications),
    achievements: entries('achievements', data.achievements),
    section_order: normalizeSectionOrder(data.section_order),
    is_primary: Boolean(data.is_primary),
    latest_ats_score: data.latest_ats_score ?? null,
    updated_at: data.updated_at || null,
  };
}

const clip = (value, max) => String(value ?? '').slice(0, max);

/** Body for PUT /api/resume-builder/resumes/{id}, clipped to the server limits. */
export function toPayload(resume) {
  const entryPayload = (section, max) =>
    (resume[section] || []).slice(0, max).map((item) => {
      const out = { id: clip(item.id, 64) };
      for (const field of ENTRY_FIELDS[section]) out[field] = clip(item[field], ENTRY_LIMITS[field] ?? 200);
      if (HAS_CURRENT.has(section)) out.current = Boolean(item.current);
      if (HAS_BULLETS.has(section)) {
        out.bullets = (item.bullets || []).slice(0, LIMITS.bullets).map((b) => clip(b, LIMITS.bullet));
      }
      return out;
    });
  const personal = {};
  for (const field of PERSONAL_FIELDS) personal[field] = clip(resume.personal_info?.[field], PERSONAL_LIMITS[field]);
  return {
    title: clip(String(resume.title || '').trim() || 'Untitled resume', LIMITS.title),
    template_id: resolveTemplate(resume.template_id),
    personal_info: personal,
    summary: clip(resume.summary, LIMITS.summary),
    education: entryPayload('education', LIMITS.education),
    experience: entryPayload('experience', LIMITS.experience),
    internships: entryPayload('internships', LIMITS.internships),
    projects: entryPayload('projects', LIMITS.projects),
    skills: (resume.skills || [])
      .map((s) => clip(String(s).trim(), LIMITS.skill))
      .filter(Boolean)
      .slice(0, LIMITS.skills),
    certifications: entryPayload('certifications', LIMITS.certifications),
    achievements: entryPayload('achievements', LIMITS.achievements),
    section_order: normalizeSectionOrder(resume.section_order),
  };
}

// ---------------------------------------------------------------------------
// Editing helpers (pure, return new objects)
// ---------------------------------------------------------------------------

function move(list, from, to) {
  if (from < 0 || from >= list.length || to < 0 || to >= list.length || from === to) return list;
  const next = list.slice();
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

export function canAdd(resume, section) {
  return (resume[section] || []).length < (LIMITS[section] ?? Infinity);
}

export function addItem(resume, section, item = emptyItem(section)) {
  if (!canAdd(resume, section)) return resume;
  return { ...resume, [section]: [...(resume[section] || []), item] };
}

export function removeItem(resume, section, index) {
  return { ...resume, [section]: (resume[section] || []).filter((_, i) => i !== index) };
}

export function moveItem(resume, section, index, delta) {
  return { ...resume, [section]: move(resume[section] || [], index, index + delta) };
}

export function updateItem(resume, section, index, patch) {
  return {
    ...resume,
    [section]: (resume[section] || []).map((item, i) => (i === index ? { ...item, ...patch } : item)),
  };
}

function updateBullets(resume, section, index, fn) {
  const item = (resume[section] || [])[index];
  if (!item) return resume;
  return updateItem(resume, section, index, { bullets: fn(item.bullets || []) });
}

export function addBullet(resume, section, index) {
  return updateBullets(resume, section, index, (b) => (b.length >= LIMITS.bullets ? b : [...b, '']));
}

export function removeBullet(resume, section, index, bulletIndex) {
  return updateBullets(resume, section, index, (b) => b.filter((_, i) => i !== bulletIndex));
}

export function moveBullet(resume, section, index, bulletIndex, delta) {
  return updateBullets(resume, section, index, (b) => move(b, bulletIndex, bulletIndex + delta));
}

export function updateBullet(resume, section, index, bulletIndex, value) {
  return updateBullets(resume, section, index, (b) => b.map((x, i) => (i === bulletIndex ? value : x)));
}

/** The section order a template suggests; Classic and Modern keep the default. */
export function templateSectionOrder(templateId) {
  return normalizeSectionOrder(TEMPLATES[resolveTemplate(templateId)].sectionOrder);
}

/**
 * Switches the format without touching any content. The section order follows
 * the new format only while it still matches the old format's suggestion, so an
 * order the student set by hand is kept.
 */
export function switchTemplate(resume, templateId) {
  const next = resolveTemplate(templateId);
  const current = normalizeSectionOrder(resume.section_order);
  const untouched = current.join() === templateSectionOrder(resume.template_id).join();
  return {
    ...resume,
    template_id: next,
    section_order: untouched ? templateSectionOrder(next) : current,
  };
}

export function moveSection(resume, key, delta) {
  const order = normalizeSectionOrder(resume.section_order);
  const index = order.indexOf(key);
  return { ...resume, section_order: move(order, index, index + delta) };
}

export function addSkills(resume, raw) {
  const incoming = String(raw ?? '')
    .split(',')
    .map((s) => s.trim().slice(0, LIMITS.skill))
    .filter(Boolean);
  const seen = new Set((resume.skills || []).map((s) => s.toLowerCase()));
  const next = [...(resume.skills || [])];
  for (const s of incoming) {
    if (next.length >= LIMITS.skills) break;
    if (!seen.has(s.toLowerCase())) {
      seen.add(s.toLowerCase());
      next.push(s);
    }
  }
  return { ...resume, skills: next };
}

export function removeSkill(resume, index) {
  return { ...resume, skills: (resume.skills || []).filter((_, i) => i !== index) };
}

/**
 * Merges data from GET /api/resume-builder/import.
 * choices: { personal, summary, education, skills, projectIds: [] }
 * Only empty personal fields and an empty summary are filled, so nothing the
 * student typed is overwritten. Projects and education are appended without
 * duplicates (matched by name), skills are added without duplicates.
 */
export function mergeImport(resume, data, choices = {}) {
  let next = { ...resume, personal_info: { ...resume.personal_info } };
  if (!data) return next;
  if (choices.personal) {
    for (const field of PERSONAL_FIELDS) {
      const incoming = text(data.personal_info?.[field]);
      if (incoming && !text(next.personal_info[field])) next.personal_info[field] = incoming;
    }
  }
  if (choices.summary && !text(next.summary) && text(data.summary)) {
    next.summary = text(data.summary).slice(0, LIMITS.summary);
  }
  if (choices.education) {
    const have = new Set(next.education.map((e) => text(e.institution).toLowerCase()));
    for (const e of entries('education', data.education || [])) {
      if (!canAdd(next, 'education')) break;
      const key = text(e.institution).toLowerCase();
      if (key && have.has(key)) continue;
      have.add(key);
      next = addItem(next, 'education', { ...e, id: newId() });
    }
  }
  if (choices.skills) next = addSkills(next, (data.skills || []).join(','));
  const ids = new Set(choices.projectIds || []);
  if (ids.size) {
    const have = new Set(next.projects.map((p) => text(p.name).toLowerCase()));
    for (const p of data.projects || []) {
      if (!ids.has(p.id)) continue;
      if (!canAdd(next, 'projects')) break;
      const key = text(p.name).toLowerCase();
      if (key && have.has(key)) continue;
      have.add(key);
      next = addItem(next, 'projects', {
        id: newId(),
        name: text(p.name),
        tech_stack: text(p.tech_stack),
        link: text(p.link),
        bullets: (p.bullets || []).map(text).filter(Boolean).slice(0, LIMITS.bullets),
      });
    }
  }
  return next;
}

// ---------------------------------------------------------------------------
// Block model (same rules as resume_render.build_blocks)
// ---------------------------------------------------------------------------

export function clean(value) {
  return text(value).replace(/\s+/g, ' ').trim();
}

export function displayLink(value) {
  return clean(value)
    .replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '')
    .replace(/\/+$/, '');
}

export function joinParts(parts, sep = ' | ') {
  return parts.filter(Boolean).join(sep);
}

export function dateRange(start, end, current = false) {
  const s = clean(start);
  const e = current ? 'Present' : clean(end);
  if (s && e) return `${s} - ${e}`;
  return s || e;
}

function entryBlocks(title, subtitle, meta) {
  let t = title;
  let s = subtitle;
  if (!t && s) {
    t = s;
    s = '';
  }
  if (!(t || s || meta)) return [];
  return [{ kind: 'entry', title: t, subtitle: s, meta }];
}

function bulletBlocks(bullets) {
  return (bullets || []).map(clean).filter(Boolean).map((t) => ({ kind: 'bullet', text: t }));
}

function sectionBlocks(key, doc) {
  const blocks = [];
  if (key === 'summary') {
    if (clean(doc.summary)) blocks.push({ kind: 'paragraph', text: clean(doc.summary) });
  } else if (key === 'education') {
    for (const e of doc.education) {
      const gpa = clean(e.gpa);
      const meta = joinParts([clean(e.location), dateRange(e.start_date, e.end_date), gpa ? `GPA: ${gpa}` : '']);
      const entry = entryBlocks(clean(e.degree), clean(e.institution), meta);
      const highlights = clean(e.highlights);
      blocks.push(...entry);
      if (highlights) blocks.push({ kind: 'paragraph', text: highlights });
    }
  } else if (key === 'experience' || key === 'internships') {
    for (const e of doc[key]) {
      const meta = joinParts([clean(e.location), dateRange(e.start_date, e.end_date, Boolean(e.current))]);
      blocks.push(...entryBlocks(clean(e.role), clean(e.company), meta), ...bulletBlocks(e.bullets));
    }
  } else if (key === 'projects') {
    for (const p of doc.projects) {
      const meta = joinParts([clean(p.tech_stack), displayLink(p.link)]);
      blocks.push(...entryBlocks(clean(p.name), '', meta), ...bulletBlocks(p.bullets));
    }
  } else if (key === 'skills') {
    for (const group of categorizeSkills(doc.skills)) {
      const t = group.skills.map(clean).filter(Boolean).join(', ');
      if (t) blocks.push({ kind: 'skills', label: group.category, text: t });
    }
  } else if (key === 'certifications') {
    for (const c of doc.certifications) {
      const meta = joinParts([clean(c.date), displayLink(c.link)]);
      blocks.push(...entryBlocks(clean(c.name), clean(c.issuer), meta));
    }
  } else if (key === 'achievements') {
    for (const a of doc.achievements) {
      blocks.push(...entryBlocks(clean(a.title), '', clean(a.date)));
      if (clean(a.details)) blocks.push({ kind: 'paragraph', text: clean(a.details) });
    }
  }
  return blocks;
}

export function buildBlocks(data) {
  const doc = normalizeResume(data);
  const p = doc.personal_info;
  const blocks = [];
  if (clean(p.full_name)) blocks.push({ kind: 'name', text: clean(p.full_name) });
  if (clean(p.headline)) blocks.push({ kind: 'headline', text: clean(p.headline) });
  const contact = joinParts([
    clean(p.email),
    clean(p.phone),
    clean(p.location),
    displayLink(p.linkedin),
    displayLink(p.github),
    displayLink(p.portfolio),
  ]);
  if (contact) blocks.push({ kind: 'contact', text: contact });
  for (const key of doc.section_order) {
    const body = sectionBlocks(key, doc);
    if (body.length) blocks.push({ kind: 'heading', text: SECTION_TITLES[key], section: key }, ...body);
  }
  return blocks;
}

export function blocksToText(blocks) {
  return blocks
    .flatMap((b) => {
      switch (b.kind) {
        case 'heading':
          return [b.text.toUpperCase()];
        case 'entry':
          return b.meta ? [joinParts([b.title, b.subtitle], ', '), b.meta] : [joinParts([b.title, b.subtitle], ', ')];
        case 'bullet':
          return [`- ${b.text}`];
        case 'skills':
          return [b.label ? `${b.label}: ${b.text}` : b.text];
        default:
          return [b.text];
      }
    })
    .join('\n');
}

/** Rough completeness hints shown under the editor. */
// The PDF fonts only cover Western European characters (Windows-1252), the
// same check as pdf_safe_text in backend/app/services/resume_render.py.
const PDF_EXTRA_CHARS = '\u20ac\u201a\u0192\u201e\u2026\u2020\u2021\u02c6\u2030\u0160\u2039\u0152\u017d'
  + '\u2018\u2019\u201c\u201d\u2022\u2013\u2014\u02dc\u2122\u0161\u203a\u0153\u017e\u0178\u20b9';

function pdfCanDraw(ch) {
  if (ch.codePointAt(0) <= 0xff || PDF_EXTRA_CHARS.includes(ch)) return true;
  const base = ch.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
  return base.length > 0 && [...base].every((c) => c.codePointAt(0) <= 0xff || PDF_EXTRA_CHARS.includes(c));
}

export function hasPdfUnsupportedText(resume) {
  return ![...JSON.stringify(resume || {})].every(pdfCanDraw);
}

export function resumeHints(resume) {
  const hints = [];
  const p = resume.personal_info || {};
  if (!clean(p.full_name)) hints.push('Add your full name.');
  if (!clean(p.email) && !clean(p.phone)) hints.push('Add an email or phone number so recruiters can reach you.');
  if (!(resume.education || []).length) hints.push('Add your education.');
  if (!(resume.experience || []).length && !(resume.internships || []).length && !(resume.projects || []).length) {
    hints.push('Add an internship, job or project.');
  }
  if ((resume.skills || []).length < 5) hints.push('List at least 5 skills.');
  if (hasPdfUnsupportedText(resume)) {
    hints.push('Emoji and non-English letters, like Hindi, are left out of the PDF. The Word file keeps them.');
  }
  return hints;
}
