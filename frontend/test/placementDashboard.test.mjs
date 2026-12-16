import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PLACEMENT_SECTIONS, getPageMeta, isItemActive } from '../src/constants/navigation.js';

const read = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const items = PLACEMENT_SECTIONS.flatMap((s) => s.items);
const item = (name) => items.find((i) => i.name === name);

test('placement dashboard has its own layout and no student menus', () => {
  const layout = read('src/layouts/PlacementLayout/index.jsx');
  assert.match(layout, /PLACEMENT_SECTIONS/);
  assert.doesNotMatch(layout, /WORKSPACE_SECTIONS/);
  assert.match(layout, /Student workspace/);
  assert.match(layout, /This dashboard is for placement staff/);
  assert.match(read('src/App.jsx'), /<Route path="\/placement" element={<PlacementLayout \/>}>/);
});

test('the right sidebar item stays lit on placement pages', () => {
  assert.ok(isItemActive(item('All drives'), '/placement/drives/abc'));
  assert.ok(!isItemActive(item('All drives'), '/placement/drives/new'));
  assert.ok(isItemActive(item('New drive'), '/placement/drives/new'));
  assert.ok(isItemActive(item('Students'), '/placement/students/abc'));
  assert.ok(!isItemActive(item('Overview'), '/placement/drives'));
  assert.equal(getPageMeta('/placement/drives/7').back.path, '/placement/drives');
  assert.equal(getPageMeta('/placement/students/7').back.path, '/placement/students');
  assert.equal(getPageMeta('/placement/college').title, 'College and team');
});

test('old placement cell links open the new pages', () => {
  const redirect = read('src/pages/placement/LegacyPlacementRedirect.jsx');
  assert.match(redirect, /replace\(\/\^\\\/placement-cell\/, '\/placement'\)/);
  assert.match(read('src/App.jsx'), /path="\/placement-cell\/\*"/);
});

test('a waking server does not lock placement staff out or leave the overview loading', () => {
  const layout = read('src/layouts/PlacementLayout/index.jsx');
  assert.match(layout, /retryTransient\(\s*\(\) => institutionService\.getMine\(\)/);
  assert.match(layout, /retryTransient\(\s*\(\) => campusService\.overview\(\)/);
  assert.match(layout, /overviewError/);
  const page = read('src/pages/placement/PlacementOverviewPage.jsx');
  assert.match(page, /overviewError/);
  assert.match(page, /Try again/);
});

test('an older student search answer cannot replace a newer one', () => {
  const page = read('src/pages/placement/PlacementStudentsPage.jsx');
  assert.match(page, /let current = true;/);
  assert.match(page, /if \(!current\) return;/);
  assert.match(page, /current = false;/);
});

test('a refused interest click reloads the drive so the card shows the new check', () => {
  const page = read('src/pages/student/CampusPlacementsPage.jsx');
  assert.match(page, /catch \(err\) \{\s*setMessage\(\{ type: 'error', text: apiError\(err, 'Something went wrong\. Try again\.'\) \}\);\s*\/\/[^\n]*\n\s*await load\(\);/);
});

test('the drive editor ignores an older eligible count', () => {
  const page = read('src/pages/student/DriveEditorPage.jsx');
  assert.match(page, /let current = true;[\s\S]*\.then\(\(p\) => current && setPreview/);
  assert.match(page, /current = false;\s*clearTimeout\(handle\);/);
});

test('drive detail shows only the answer for the latest list and search', () => {
  const page = read('src/pages/student/DriveDetailPage.jsx');
  assert.match(page, /const latest = useRef\(0\);/);
  assert.match(page, /const ticket = \+\+latest\.current;/);
  assert.match(page, /if \(ticket !== latest\.current\) return;/);
});

test('a failed apply on a job page tells the student', () => {
  const page = read('src/pages/public/JobDetailPage.jsx');
  assert.match(page, /setTrackError\(apiError\(err, 'Could not save your application\. Try again\.'\)\)/);
  assert.match(page, /\{trackError && <p role="alert"/);
});
