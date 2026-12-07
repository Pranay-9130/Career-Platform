// How a student's own project status is labelled and grouped on My Projects.

export const NEEDS_CHANGES_STATUSES = ['Changes Requested', 'Rejected'];

const META = {
  Published: { label: 'Published', tone: 'published', tab: 'published' },
  Submitted: { label: 'Under review', tone: 'review', tab: 'submitted' },
  'Under Review': { label: 'Under review', tone: 'review', tab: 'submitted' },
  'Changes Requested': { label: 'Changes requested', tone: 'changes', tab: 'needs_changes' },
  Rejected: { label: 'Rejected', tone: 'rejected', tab: 'needs_changes' },
  Draft: { label: 'Draft', tone: 'draft', tab: 'draft' },
};

export function projectStatusMeta(status) {
  return META[status] || { label: status || 'Draft', tone: 'draft', tab: 'draft' };
}

// Reviewer feedback the owner should act on, or null.
export function ownerFeedback(project) {
  if (!NEEDS_CHANGES_STATUSES.includes(project?.status)) return null;
  const note = String(project?.reviewer_notes || '').trim();
  return note || 'An admin asked for changes. Edit the project and submit it again.';
}
