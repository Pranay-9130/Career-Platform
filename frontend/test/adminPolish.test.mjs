import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const adminPages = readdirSync(new URL('../src/pages/admin/', import.meta.url)).filter((f) => f.endsWith('.jsx'));

test('every admin page uses the same heading style', () => {
  for (const file of adminPages) {
    const src = read(`src/pages/admin/${file}`);
    const h1s = src.match(/<h1 className="[^"]*"/g) || [];
    for (const h1 of h1s) {
      assert.match(h1, /font-display text-2xl font-semibold tracking-tight text-slate-900/, `${file}: ${h1}`);
    }
  }
  const header = read('src/components/admin/AdminPageHeader.jsx');
  assert.match(header, /font-display text-2xl font-semibold tracking-tight text-slate-900/);
});

test('admin dashboard drops the eyebrow labels and the tab bar that repeated the sidebar', () => {
  const page = read('src/pages/admin/AdminDashboardPage.jsx');
  for (const gone of ['Admin Governance Console', 'Live Management', 'Admin Control Center', 'Console Overview', 'Refresh Console', 'Candidate Catalog']) {
    assert.ok(!page.includes(gone), gone);
  }
  assert.match(page, /<AdminPageHeader/);
  assert.match(page, /<AdminStatStrip/);
  assert.match(page, /<NeedsAttention stats=\{stats\} loading=\{loadingStats\} \/>/);
  assert.match(page, /announceAdminStats\(data\)/);
});

test('admin sidebar is white like the student one and shows counts for work that is waiting', () => {
  const layout = read('src/layouts/AdminLayout/index.jsx');
  assert.doesNotMatch(layout, /slate-950|tone="dark"/);
  assert.match(layout, /border-r border-brand-border bg-white/);
  assert.match(layout, /counts=\{counts\}/);
  assert.match(layout, /addEventListener\(ADMIN_STATS_EVENT/);
  const nav = read('src/constants/navigation.js');
  assert.match(nav, /'Review projects'.*badge: 'pending_submissions'/);
  assert.match(nav, /'Project reports'.*badge: 'flagged_reports'/);
  const sidebar = read('src/components/nav/SidebarNav.jsx');
  assert.match(sidebar, /tone = 'light'/);
  assert.doesNotMatch(sidebar, /dark: \{/);
});

test('admin pages do not add their own outer padding inside the padded shell', () => {
  for (const file of ['AdminCollegesPage.jsx', 'AdminPlacementPrepPage.jsx']) {
    const src = read(`src/pages/admin/${file}`);
    const root = src.match(/return \(\s*<div className="([^"]+)"/g) || [];
    assert.ok(!root.some((r) => /\bp-[46]\b/.test(r)), file);
  }
});

test('theme defines the class names pages already use', () => {
  const config = read('tailwind.config.js');
  for (const name of ["primaryDark:", "primaryHover:", "dark:", "secondary:", "'primary-hover':", "'xs':", "'2xs':", "'fade-in':", '.outline-hidden']) {
    assert.ok(config.includes(name), name);
  }
});

test('metrics shows an empty note instead of a blank project list', () => {
  const page = read('src/pages/admin/AdminMetricsPage.jsx');
  assert.match(page, /No projects yet\./);
  assert.match(page, /label="Prep guide downloads"/);
});

test('monitoring cards wrap their value instead of cutting it off', () => {
  const page = read('src/pages/admin/AdminMonitoringPage.jsx');
  assert.match(page, /mt-1 break-words text-lg font-semibold/);
  assert.doesNotMatch(page, /mt-1 truncate text-lg/);
});
