// Helpers for the project marketplace: prices are kept in paise on the server.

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

export function formatPrice(listingType, pricePaise) {
  if (listingType === 'free' || !pricePaise) return 'Free';
  const rupees = pricePaise / 100;
  const text = Number.isInteger(rupees) ? rupees.toLocaleString('en-IN') : rupees.toFixed(2);
  return `Rs ${text}`;
}

// "49" or "49.50" in rupees to whole paise; null when it is not a number.
export function rupeesToPaise(value) {
  const text = String(value ?? '').trim();
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null;
  return Math.round(Number(text) * 100);
}

export function validateListingDraft(draft, config) {
  if (!draft.projectId) return 'Pick a project to list.';
  if (!draft.category) return 'Pick a category.';
  if (!draft.license) return 'Pick a license.';
  if (draft.listingType === 'paid') {
    const paise = rupeesToPaise(draft.price);
    if (paise === null) return 'Enter the price in rupees, for example 49.';
    if (config && paise < config.min_price_paise) return `The lowest price is Rs ${config.min_price_paise / 100}.`;
    if (config && paise > config.max_price_paise) return `The highest price is Rs ${config.max_price_paise / 100}.`;
  }
  if (!draft.ownershipConfirmed) return 'Confirm that you wrote this project and can sell it.';
  return null;
}

export function listingPayload(draft) {
  return {
    listing_type: draft.listingType,
    price_paise: draft.listingType === 'paid' ? rupeesToPaise(draft.price) : null,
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
