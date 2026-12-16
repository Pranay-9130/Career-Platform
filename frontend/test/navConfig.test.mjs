import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  ADMIN_SECTIONS, HUBS, PLACEMENT_SECTIONS, WORKSPACE_SECTIONS, getPageKey, getPageMeta, hubFor, hubTabs, initials, isItemActive,
  isSharedPath, matchPattern,
} from '../src/constants/navigation.js';

const app = fs.readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const pathsIn = (text) => [...text.matchAll(/path="([^"]+)"/g)].map((m) => m[1]);
const routes = pathsIn(app);
// Nested routes are relative to their parent: the placement dashboard block, then the admin block.
const placementBlock = app.slice(app.indexOf('path="/placement"'), app.indexOf('path="/admin"'));
const adminBlock = app.slice(app.indexOf('path="/admin"'));
const nested = (block, prefix) => pathsIn(block).filter((r) => !r.startsWith('/') && r !== '*').map((r) => `${prefix}/${r}`);
const placementRoutes = nested(placementBlock, '/placement');
const adminRoutes = nested(adminBlock, '/admin');
const allRoutes = [...routes.filter((r) => r.startsWith('/')), ...placementRoutes, ...adminRoutes];
const registered = (path) => allRoutes.some((route) => matchPattern(route, path.split('?')[0]));

test('every menu and hub link opens a real route', () => {
  const links = [
    ...WORKSPACE_SECTIONS.flatMap((s) => s.items),
    ...ADMIN_SECTIONS.flatMap((s) => s.items),
    ...PLACEMENT_SECTIONS.flatMap((s) => s.items),
    ...Object.values(HUBS).flatMap((h) => h.tabs),
  ].map((i) => i.path);
  for (const path of links) assert.ok(registered(path), `${path} is not a route`);
});

test('every admin page has its own title', () => {
  for (const route of adminRoutes.filter((r) => !r.endsWith('/'))) {
    const sample = route.replace(/:[^/]+/g, 'x');
    assert.notEqual(getPageMeta(sample).title, 'Admin', `${route} has no title`);
  }
});

test('related pages share one hub, and the sidebar item stays lit across it', () => {
  assert.equal(hubFor('/templates'), 'resume');
  assert.equal(hubFor('/resume-builder/abc'), 'resume');
  assert.equal(hubFor('/projects/my-app'), 'projects');
  assert.equal(hubFor('/jobs/12'), 'jobs');
  assert.equal(hubFor('/placement/drives/1'), null);
  const resume = WORKSPACE_SECTIONS[1].items.find((i) => i.name === 'Resume');
  assert.ok(isItemActive(resume, '/templates'));
  assert.ok(!isItemActive(resume, '/jobs'));
  const dashboard = WORKSPACE_SECTIONS[0].items[0];
  assert.ok(!isItemActive(dashboard, '/dashboard/x'));
});

test('the campus cross link on Jobs never steals the campus hub', () => {
  assert.equal(hubFor('/campus-placements'), 'campus');
  assert.ok(hubTabs('/jobs').tabs.some((t) => t.crossLink && t.path === '/campus-placements'));
});

test('placement dashboard tab only shows for staff', () => {
  assert.ok(!hubTabs('/my-college').tabs.some((t) => t.path === '/placement'));
  assert.ok(hubTabs('/my-college', { staff: true }).tabs.some((t) => t.path === '/placement'));
});

test('detail pages get a back link to their list', () => {
  assert.deepEqual(getPageMeta('/jobs/5').back, { label: 'Find jobs', path: '/jobs' });
  assert.deepEqual(getPageMeta('/placement-preparation/python-developer').back.path, '/placement-preparation');
  assert.equal(getPageMeta('/projects/submit').title, 'Add a project');
  assert.equal(getPageMeta('/projects/submit').back, null);
  assert.equal(getPageMeta('/admin/jobs/3/applicants').back.path, '/admin/jobs');
});

test('shared pages stay in the workspace for signed-in people and routes match', () => {
  for (const path of ['/jobs', '/jobs/1', '/projects', '/projects/x', '/templates', '/college-survival-kit/sgpa']) {
    assert.ok(isSharedPath(path), path);
  }
  assert.ok(!isSharedPath('/about'));
  assert.ok(!isSharedPath('/u/asha'));
  assert.match(app, /<Route element={<SharedLayout \/>}>/);
});

test('switching a tool or admin view keeps the page alive', () => {
  assert.equal(getPageKey('/college-survival-kit/sgpa'), getPageKey('/college-survival-kit/cgpa'));
  assert.equal(getPageKey('/admin/jobs'), getPageKey('/admin/students'));
  assert.notEqual(getPageKey('/jobs'), getPageKey('/projects'));
});

test('no made-up names or emails in the shell', () => {
  assert.equal(initials(''), '');
  assert.equal(initials('Asha Rao'), 'AR');
  for (const file of ['components/nav/AccountMenu.jsx', 'layouts/StudentLayout/index.jsx', 'components/navbar/StudentNavbar.jsx', 'components/navbar/AdminNavbar.jsx']) {
    const src = fs.readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /Computer Science Student|student@aspirepath\.com|Super Administrator|'AD'/, file);
  }
});
