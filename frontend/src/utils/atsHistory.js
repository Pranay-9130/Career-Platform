// Pure helpers for the saved ATS checks list.

const MODE_LABELS = { health_check: 'Health check', job_match: 'Job match' };

export function atsModeLabel(mode) {
  return MODE_LABELS[mode] || 'ATS check';
}

export function formatAtsDate(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

// Oldest first, so a chart reads left to right.
export function trendPoints(items = []) {
  return [...items]
    .filter((item) => Number.isFinite(item?.score))
    .sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
    .map((item) => ({ id: item.id, score: item.score, date: item.created_at }));
}

// SVG polyline points for scores 0 to 100 in a width x height box.
export function sparklinePath(points, width = 240, height = 48, pad = 4) {
  if (!points.length) return '';
  const innerW = width - pad * 2;
  const innerH = height - pad * 2;
  const step = points.length > 1 ? innerW / (points.length - 1) : 0;
  return points
    .map((p, i) => {
      const x = pad + (points.length > 1 ? i * step : innerW / 2);
      const y = pad + innerH - (Math.max(0, Math.min(100, p.score)) / 100) * innerH;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
}

const lowerSet = (list) => new Set((list || []).map((s) => String(s).trim().toLowerCase()).filter(Boolean));

// Compare a check with the previous check of the same mode.
export function compareAtsRuns(current, previous) {
  if (!current || !previous) return null;
  const delta = (current.overall_score ?? 0) - (previous.overall_score ?? 0);
  const before = lowerSet(previous.missing_skills);
  const now = lowerSet(current.missing_skills);
  const fixed = [...before].filter((k) => !now.has(k));
  const stillMissing = [...now].filter((k) => before.has(k));
  return { delta, fixed, stillMissing };
}

export function describeDelta(delta) {
  if (delta > 0) return `Up ${delta} points from your previous check`;
  if (delta < 0) return `Down ${Math.abs(delta)} points from your previous check`;
  return 'Same score as your previous check';
}
