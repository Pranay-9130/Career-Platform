export const TEMPLATE_ACTIONS = [
  { id: 'approve', label: 'Project approved' },
  { id: 'request_changes', label: 'Changes requested' },
  { id: 'reject', label: 'Project rejected' },
];

/** What the student will read, with sample values in place of the placeholders. */
export function previewTemplate(text, sample = { name: 'Asha', project: 'Smart Attendance App' }) {
  return String(text || '')
    .replaceAll('{name}', sample.name)
    .replaceAll('{project}', sample.project);
}

/** Problems to fix before saving, keyed by action and field. */
export function templateErrors(templates = {}) {
  const errors = {};
  for (const { id } of TEMPLATE_ACTIONS) {
    const t = templates?.[id] || {};
    const subject = String(t.subject || '');
    const intro = String(t.intro || '');
    if (!subject.trim()) errors[`${id}.subject`] = 'Add a subject.';
    else if (subject.length > 150) errors[`${id}.subject`] = 'Keep the subject under 150 characters.';
    else if (/[\r\n]/.test(subject)) errors[`${id}.subject`] = 'The subject must be one line.';
    if (!intro.trim()) errors[`${id}.intro`] = 'Add an opening line.';
    else if (intro.length > 600) errors[`${id}.intro`] = 'Keep the opening under 600 characters.';
  }
  return errors;
}
