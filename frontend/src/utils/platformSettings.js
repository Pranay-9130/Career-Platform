import { PROJECT_CATEGORIES } from '../constants/projectCategories.js';
import { RESUME_FORMAT_TEXT } from '../constants/resumeFormats.js';

export const SURVIVAL_TOOL_IDS = ['attendance', 'cgpa', 'placement-eligibility', 'salary', 'marks'];
export const RESUME_FORMAT_IDS = ['classic', 'modern', 'technical'];
export const DEFAULT_GRADING_SCALES = [10, 4];

export const SURVIVAL_TOOL_LABELS = {
  attendance: 'Attendance calculator',
  cgpa: 'CGPA / SGPA calculator',
  'placement-eligibility': 'Placement eligibility checker',
  salary: 'CTC to in-hand salary',
  marks: 'Marks and percentage calculator',
};

export const DEFAULT_SETTINGS = {
  adaptive_career_discovery: false,
  interactive_preparation: false,
  ai_interview_feedback: false,
  isolated_coding_practice: false,
  voice_interviews: false,
  preparation_email_reminders: false,
  survival_tools: Object.fromEntries(SURVIVAL_TOOL_IDS.map((id) => [id, true])),
  resume_formats: [...RESUME_FORMAT_IDS],
  resume_format_details: Object.fromEntries(RESUME_FORMAT_IDS.map((id) => [id, { ...RESUME_FORMAT_TEXT[id] }])),
  upload_limits: { project_zip_mb: 50, project_image_mb: 5 },
  grading_scales: [...DEFAULT_GRADING_SCALES],
  project_categories: [...PROJECT_CATEGORIES],
};

/** Categories the admin allows for projects, falling back to the built-in list. */
export function projectCategories(settings = DEFAULT_SETTINGS) {
  const names = (settings?.project_categories || []).filter((n) => typeof n === 'string' && n.trim());
  return names.length ? names : [...PROJECT_CATEGORIES];
}

/** One category per line from the admin form; blank lines dropped, spacing tidied. */
export function parseCategoryLines(text) {
  return String(text || '')
    .split(/\r?\n/)
    .map((line) => line.split(/\s+/).filter(Boolean).join(' '))
    .filter(Boolean);
}

/** Scales the SGPA and CGPA calculators offer, first one preselected. */
export function gradingScales(settings = DEFAULT_SETTINGS) {
  const scales = (settings?.grading_scales || []).map(Number).filter((v) => Number.isFinite(v) && v > 0);
  return scales.length ? scales : [...DEFAULT_GRADING_SCALES];
}

/** "10, 4" from the admin form to [10, 4]; anything not a number stays NaN so the server rejects it. */
export function parseScaleList(text) {
  return String(text || '')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .map(Number);
}

/** Tools the admin left on; a tool missing from the settings counts as on. */
export function enabledTools(tools, settings = DEFAULT_SETTINGS) {
  const flags = settings?.survival_tools || {};
  const on = tools.filter((tool) => flags[tool.id] !== false);
  return on.length ? on : tools;
}

export function enabledFormats(settings = DEFAULT_SETTINGS) {
  const formats = (settings?.resume_formats || []).filter((id) => RESUME_FORMAT_IDS.includes(id));
  return formats.length ? formats : [...RESUME_FORMAT_IDS];
}

/** Name and description students see for a format: the admin's text, else the built-in one. */
export function formatDetail(id, settings = DEFAULT_SETTINGS) {
  const saved = settings?.resume_format_details?.[id] || {};
  const base = RESUME_FORMAT_TEXT[id] || { name: id, description: '' };
  const pick = (value, fallback) => (typeof value === 'string' && value.trim() ? value.trim() : fallback);
  return { name: pick(saved.name, base.name), description: pick(saved.description, base.description) };
}

export function formatUsageText(usage) {
  if (!usage) return '';
  const resumes = usage.resumes === 1 ? '1 resume' : `${usage.resumes || 0} resumes`;
  return `${resumes}, ${usage.pdf_exports || 0} PDF and ${usage.docx_exports || 0} Word downloads`;
}

export function pickFormat(preferred, formats) {
  return formats.includes(preferred) ? preferred : formats[0];
}
