// Helpers for the public resume template catalogue.

export const IMAGE_ZOOM = { min: 0.5, max: 3, step: 0.25, initial: 1 };

// The admin "badge" field is the template's category.
export function templateCategory(template) {
  return String(template?.badge || '').trim() || 'Professional';
}

export function templateCategories(templates) {
  const seen = [];
  for (const t of templates || []) {
    const c = templateCategory(t);
    if (!seen.some((s) => s.toLowerCase() === c.toLowerCase())) seen.push(c);
  }
  return ['All', ...seen];
}

export function filterByCategory(templates, category) {
  if (!category || category === 'All') return templates || [];
  return (templates || []).filter((t) => templateCategory(t).toLowerCase() === category.toLowerCase());
}

export function nextZoom(current, direction) {
  const next = Math.round((current + direction * IMAGE_ZOOM.step) * 100) / 100;
  return Math.min(IMAGE_ZOOM.max, Math.max(IMAGE_ZOOM.min, next));
}
