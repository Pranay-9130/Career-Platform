/** Skill levels in a fixed order, then any others alphabetically. */
const LEVEL_ORDER = ['beginner', 'intermediate', 'advanced'];

export function levelRows(levels = {}) {
  const entries = Object.entries(levels || {});
  const known = LEVEL_ORDER.filter((l) => levels?.[l] !== undefined).map((l) => [l, levels[l]]);
  const rest = entries.filter(([l]) => !LEVEL_ORDER.includes(l)).sort(([a], [b]) => a.localeCompare(b));
  return [...known, ...rest].map(([level, count]) => ({
    level,
    label: level.charAt(0).toUpperCase() + level.slice(1),
    count: Number(count) || 0,
  }));
}

/** Share of a total as a whole percent, for the bar widths. */
export function sharePercent(count, total) {
  const t = Number(total) || 0;
  if (t <= 0) return 0;
  return Math.min(100, Math.round(((Number(count) || 0) / t) * 100));
}
