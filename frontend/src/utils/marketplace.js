// Helpers for the project marketplace. Every listing is free.

export const LISTING_STATUS_LABELS = {
  in_review: 'Waiting for review',
  live: 'Live',
  changes_requested: 'Changes requested',
  rejected: 'Rejected',
  delisted: 'Taken down',
};

export function listingStatusLabel(status) {
  return LISTING_STATUS_LABELS[status] || status || '';
}

export function validateListingDraft(draft) {
  if (!draft.projectId) return 'Pick a project to list.';
  if (!draft.category) return 'Pick a category.';
  if (!draft.license) return 'Pick a license.';
  if (!draft.ownershipConfirmed) return 'Confirm that you wrote this project and can share it.';
  return null;
}

export function listingPayload(draft) {
  return {
    category: draft.category,
    license: draft.license,
    setup_instructions: (draft.setupInstructions || '').trim(),
    ownership_confirmed: Boolean(draft.ownershipConfirmed),
  };
}

// The server returns "/api/marketplace/download/<token>"; point it at the API base the app uses.
export function downloadHref(url, baseURL) {
  const path = String(url || '').replace(/^\/api(?=\/)/, '');
  const base = String(baseURL || '/api').replace(/\/+$/, '');
  return `${base}${path}`;
}

export function errorMessage(error, fallback) {
  const detail = error?.response?.data?.detail;
  return typeof detail === 'string' && detail ? detail : fallback;
}
