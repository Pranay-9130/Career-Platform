// Built-in name and description of each resume builder format. The backend keeps the same text in
// DEFAULT_FORMAT_DETAILS, and admins can rename formats in Settings.
export const RESUME_FORMAT_TEXT = {
  classic: {
    name: 'Classic ATS',
    description: 'Single column, serif type, no graphics. Reads cleanly in any ATS.',
  },
  modern: {
    name: 'Modern Professional',
    description: 'Sans serif with blue section headings and clear structure.',
  },
  technical: {
    name: 'Technical',
    description: 'Puts skills, projects, internships and certifications first.',
  },
};
