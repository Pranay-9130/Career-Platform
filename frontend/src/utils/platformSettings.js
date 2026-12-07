export const SURVIVAL_TOOL_IDS = ['attendance', 'cgpa', 'placement-eligibility', 'salary', 'marks'];
export const RESUME_FORMAT_IDS = ['classic', 'modern', 'technical'];

export const DEFAULT_SETTINGS = {
  survival_tools: Object.fromEntries(SURVIVAL_TOOL_IDS.map((id) => [id, true])),
  resume_formats: [...RESUME_FORMAT_IDS],
  upload_limits: { project_zip_mb: 50, project_image_mb: 5 },
};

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

export function pickFormat(preferred, formats) {
  return formats.includes(preferred) ? preferred : formats[0];
}
