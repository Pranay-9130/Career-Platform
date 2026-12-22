/**
 * One place for every menu in the app: the student sidebar, the hub tabs above
 * related pages, the admin sidebar and the top bar titles. No React here, so
 * node --test can check it. Icons are names; components map them to glyphs.
 */

// ------------------------------------------------------------------ hubs
// A hub is a row of tabs the workspace draws above a group of related pages,
// so students can move between them without going back to the sidebar.
export const HUBS = {
  projects: {
    label: 'Projects',
    tabs: [
      { name: 'My projects', path: '/my-projects' },
      { name: 'Browse projects', path: '/projects', match: ['/projects/:slug'] },
      { name: 'Add a project', path: '/projects/submit', match: ['/projects/:slug/edit', '/projects/edit/:slug'] },
      { name: 'Marketplace', path: '/marketplace', match: ['/marketplace/*'] },
      { name: 'My library', path: '/library' },
    ],
  },
  resume: {
    label: 'Resume',
    tabs: [
      { name: 'ATS check', path: '/ats-analyzer' },
      { name: 'Resume builder', path: '/resume-builder', match: ['/resume-builder/*'] },
      { name: 'Templates', path: '/templates' },
    ],
  },
  jobs: {
    label: 'Jobs',
    tabs: [
      { name: 'Find jobs', path: '/jobs', match: ['/jobs/:id'] },
      { name: 'My applications', path: '/applications' },
      // Cross link: shown in the Jobs tabs, but the page belongs to the Campus hub.
      { name: 'Campus drives', path: '/campus-placements', crossLink: true },
    ],
  },
  campus: {
    label: 'Campus',
    tabs: [
      { name: 'Campus drives', path: '/campus-placements' },
      { name: 'Placement profile', path: '/placement-profile' },
      { name: 'My college', path: '/my-college' },
      // Staff only: opens the separate placement dashboard.
      { name: 'Placement dashboard', path: '/placement', staffOnly: true, crossLink: true },
    ],
  },
};

// ------------------------------------------------------------------ student sidebar
export const WORKSPACE_SECTIONS = [
  {
    title: null,
    items: [{ name: 'Dashboard', path: '/dashboard', icon: 'dashboard', exact: true }],
  },
  {
    title: 'Your 5 steps',
    items: [
      { name: 'Career Discovery', step: 1, path: '/career-discovery', icon: 'compass' },
      { name: 'Skill Intelligence', step: 2, path: '/skill-intelligence', icon: 'brain' },
      { name: 'Projects', step: 3, path: '/my-projects', icon: 'folder', hub: 'projects', badge: 'projects' },
      { name: 'Resume', step: 4, path: '/ats-analyzer', icon: 'resume', hub: 'resume' },
      { name: 'Jobs', step: 5, path: '/jobs', icon: 'briefcase', hub: 'jobs', badge: 'applications' },
    ],
  },
  {
    title: 'Campus',
    items: [
      { name: 'Campus placements', path: '/campus-placements', icon: 'landmark', hub: 'campus' },
    ],
  },
  {
    title: 'Tools',
    items: [
      { name: 'Placement Preparation', path: '/placement-preparation', icon: 'book' },
      { name: 'College Survival Kit', path: '/college-survival-kit', icon: 'cap' },
    ],
  },
  {
    title: 'You',
    items: [
      { name: 'Saved', path: '/saved', icon: 'bookmark', badge: 'saved' },
      { name: 'Profile', path: '/profile', icon: 'user', exact: true },
    ],
  },
];

// ------------------------------------------------------------------ admin sidebar
export const ADMIN_SECTIONS = [
  {
    title: 'Overview',
    items: [
      { name: 'Dashboard', path: '/admin/dashboard', icon: 'dashboard' },
      { name: 'Metrics', path: '/admin/metrics', icon: 'chart' },
      { name: 'Career insights', path: '/admin/insights', icon: 'compass' },
    ],
  },
  {
    title: 'Moderation',
    items: [
      { name: 'Review projects', path: '/admin/projects', icon: 'check', badge: 'pending_submissions' },
      { name: 'Live projects', path: '/admin/project-catalog', icon: 'sparkles' },
      { name: 'Project reports', path: '/admin/project-reports', icon: 'flag', badge: 'flagged_reports' },
      { name: 'Marketplace', path: '/admin/marketplace', icon: 'store' },
    ],
  },
  {
    title: 'People',
    items: [
      { name: 'Students', path: '/admin/students', icon: 'users' },
      { name: 'User accounts', path: '/admin/users', icon: 'userCog' },
      { name: 'Colleges', path: '/admin/colleges', icon: 'building' },
    ],
  },
  {
    title: 'Content',
    items: [
      { name: 'Jobs', path: '/admin/jobs', icon: 'briefcase', match: ['/admin/jobs/*'] },
      { name: 'Job discovery', path: '/admin/job-discovery', icon: 'compass' },
      { name: 'Resume templates', path: '/admin/templates', icon: 'resume' },
      { name: 'Placement preparation', path: '/admin/placement-preparation', icon: 'book' },
      { name: 'Career roles', path: '/admin/career-roles', icon: 'route' },
      { name: 'Announcements', path: '/admin/announcements', icon: 'megaphone' },
    ],
  },
  {
    title: 'System',
    items: [
      { name: 'Email students', path: '/admin/emails', icon: 'mail' },
      { name: 'Action log', path: '/admin/audit-log', icon: 'history' },
      { name: 'Monitoring', path: '/admin/monitoring', icon: 'activity' },
      { name: 'Settings', path: '/admin/settings', icon: 'settings' },
    ],
  },
];

// ------------------------------------------------------------------ placement dashboard
// A separate dashboard for college placement staff, with no student menus.
export const PLACEMENT_SECTIONS = [
  {
    title: null,
    items: [{ name: 'Overview', path: '/placement', icon: 'dashboard', exact: true }],
  },
  {
    title: 'Drives',
    items: [
      { name: 'All drives', path: '/placement/drives', icon: 'briefcase', except: ['/placement/drives/new'] },
      { name: 'New drive', path: '/placement/drives/new', icon: 'plus', exact: true },
      { name: 'Mock tests', path: '/placement/mock-tests', icon: 'clipboard' },
    ],
  },
  {
    title: 'Student Management',
    items: [
      { name: 'Students', path: '/placement/students', icon: 'users', match: ['/placement/students/:id'] },
      { name: 'Bulk Student Import', path: '/placement/import', icon: 'upload' },
      { name: 'Detail changes', path: '/placement/changes', icon: 'check', badge: 'changes' },
    ],
  },
  {
    title: 'College',
    items: [{ name: 'College and team', path: '/placement/college', icon: 'building' }],
  },
];

// ------------------------------------------------------------------ titles and back links
// Pages not in a menu, or detail pages that need a way back to their list.
const EXTRA_PAGES = [
  { path: '/projects/submit/guidelines', title: 'Submission guidelines', back: { label: 'Add a project', path: '/projects/submit' } },
  { path: '/submission-guidelines', title: 'Submission guidelines', back: { label: 'Add a project', path: '/projects/submit' } },
  { path: '/guidelines', title: 'Submission guidelines', back: { label: 'Add a project', path: '/projects/submit' } },
  { path: '/projects/:slug/edit', title: 'Edit project', back: { label: 'My projects', path: '/my-projects' } },
  { path: '/projects/edit/:slug', title: 'Edit project', back: { label: 'My projects', path: '/my-projects' } },
  { path: '/projects/:slug', title: 'Project', back: { label: 'Browse projects', path: '/projects' } },
  { path: '/jobs/:id', title: 'Job details', back: { label: 'Find jobs', path: '/jobs' } },
  { path: '/resume-builder/:id', title: 'Edit resume', back: { label: 'Resume builder', path: '/resume-builder' } },
  { path: '/placement-preparation/:roleSlug', title: 'Placement Preparation', back: { label: 'All roles', path: '/placement-preparation' } },
  { path: '/college-survival-kit/:toolId', title: 'College Survival Kit', back: { label: 'All tools', path: '/college-survival-kit' } },
  { path: '/marketplace/my-listings', title: 'My listings', back: { label: 'Marketplace', path: '/marketplace' } },
  { path: '/marketplace/:projectId', title: 'Marketplace', back: { label: 'Marketplace', path: '/marketplace' } },
  { path: '/placement/drives/:id/edit', title: 'Edit drive', back: { label: 'All drives', path: '/placement/drives' } },
  { path: '/placement/drives/:id', title: 'Drive', back: { label: 'All drives', path: '/placement/drives' } },
  { path: '/placement/students/:id', title: 'Student', back: { label: 'Students', path: '/placement/students' } },
  { path: '/register-college', title: 'Add your college', back: { label: 'My college', path: '/my-college' } },
  { path: '/admin/jobs/:jobId/applicants', title: 'Job applicants', back: { label: 'Jobs', path: '/admin/jobs' } },
];

/** Does a `/a/:b/*` style pattern match the path? `*` matches one or more segments. */
export function matchPattern(pattern, pathname) {
  const want = pattern.split('/').filter(Boolean);
  const have = pathname.split('/').filter(Boolean);
  for (let i = 0; i < want.length; i += 1) {
    if (want[i] === '*') return have.length > i;
    if (have[i] === undefined) return false;
    if (!want[i].startsWith(':') && want[i] !== have[i]) return false;
  }
  return want.length === have.length;
}

/** Which hub (if any) does this path belong to? Returns the hub key. */
export function hubFor(pathname) {
  for (const [key, hub] of Object.entries(HUBS)) {
    if (hub.tabs.some((tab) => !tab.crossLink && isTabActive(tab, pathname))) return key;
  }
  return null;
}

export function isTabActive(tab, pathname) {
  if (tab.crossLink) return false;
  if (pathname === tab.path) return true;
  return (tab.match || []).some((p) => matchPattern(p, pathname));
}

/** Sidebar item: active on its own path, its children, or any page of its hub. */
export function isItemActive(item, pathname) {
  if (pathname === item.path) return true;
  if ((item.except || []).includes(pathname)) return false;
  if (item.hub) return hubFor(pathname) === item.hub;
  if (item.exact) return false;
  if ((item.match || []).some((p) => matchPattern(p, pathname))) return true;
  return pathname.startsWith(`${item.path}/`);
}

const ALL_ITEMS = [
  ...WORKSPACE_SECTIONS.flatMap((s) => s.items),
  ...Object.values(HUBS).flatMap((h) => h.tabs),
  ...ADMIN_SECTIONS.flatMap((s) => s.items),
  ...PLACEMENT_SECTIONS.flatMap((s) => s.items),
];

/** Title for the top bar, plus a back link on detail pages. */
export function getPageMeta(pathname) {
  const exact = ALL_ITEMS.find((item) => item.path === pathname);
  if (exact) return { title: exact.name, back: null };
  const extra = EXTRA_PAGES.find((page) => matchPattern(page.path, pathname));
  if (extra) return { title: extra.title, back: extra.back || null };
  const parent = ALL_ITEMS.find((item) => item.path !== '/dashboard' && pathname.startsWith(`${item.path}/`));
  if (parent) return { title: parent.name, back: null };
  return { title: pathname.startsWith('/admin') ? 'Admin' : 'AspirePath', back: null };
}

// ------------------------------------------------------------------ shared pages
// Pages visitors can open too. Signed-in people see them inside the workspace,
// so the sidebar never disappears; visitors keep the public website layout.
export const SHARED_PATTERNS = [
  '/projects', '/projects/submit', '/projects/submit/guidelines', '/projects/:slug', '/projects/:slug/edit',
  '/projects/edit/:slug', '/submission-guidelines', '/guidelines', '/jobs', '/jobs/:id', '/templates',
  '/college-survival-kit', '/college-survival-kit/:toolId',
];

export function isSharedPath(pathname) {
  return SHARED_PATTERNS.some((p) => matchPattern(p, pathname));
}

/** Key for the page boundary: a page restarts only when a different page opens. */
export function getPageKey(pathname) {
  if (pathname.startsWith('/college-survival-kit')) return '/college-survival-kit';
  if (/^\/admin\/(dashboard|projects|jobs|students|templates)$/.test(pathname)) return '/admin/dashboard';
  return pathname;
}

/** Hub tabs to draw for a path, with staff-only tabs removed for others. */
export function hubTabs(pathname, { staff = false } = {}) {
  const key = hubFor(pathname);
  if (!key) return null;
  const hub = HUBS[key];
  return { key, label: hub.label, tabs: hub.tabs.filter((tab) => staff || !tab.staffOnly) };
}

/** Initials from a name; empty when there is no name (never a made-up value). */
export function initials(name) {
  if (!name || !name.trim()) return '';
  return name.trim().split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase();
}
