// Tabs of the Skill Intelligence page. Old ?tab= values still open the right place.
export const SKILL_TABS = [
  { key: 'overview', label: 'Overview' },
  { key: 'learn', label: 'What to learn' },
  { key: 'roadmap', label: 'Roadmap' },
  { key: 'projects', label: 'Projects' },
  { key: 'skills', label: 'My skills' },
];

const OLD_TABS = {
  fit: 'overview',
  gaps: 'learn',
  recommendations: 'learn',
  resources: 'learn',
  mentor: 'overview',
};

export function tabFromParam(value) {
  const key = String(value || '').trim().toLowerCase();
  if (SKILL_TABS.some((t) => t.key === key)) return key;
  return OLD_TABS[key] || SKILL_TABS[0].key;
}

// Arrow keys move between tabs and wrap at the ends; Home and End jump.
export function tabAfterKey(current, key) {
  const keys = SKILL_TABS.map((t) => t.key);
  const index = Math.max(0, keys.indexOf(current));
  if (key === 'ArrowRight') return keys[(index + 1) % keys.length];
  if (key === 'ArrowLeft') return keys[(index - 1 + keys.length) % keys.length];
  if (key === 'Home') return keys[0];
  if (key === 'End') return keys[keys.length - 1];
  return null;
}
