import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { exportFileName, pageCount, pageSummary, roleLabel, userQueryParams } from '../src/utils/adminUsers.js';

test('query params drop empty filters and page by 25', () => {
  assert.deepEqual(userQueryParams({}, 0), { limit: 25, offset: 0 });
  assert.deepEqual(userQueryParams({ search: ' asha ', role: 'ADMIN', status: 'disabled' }, 2), {
    limit: 25, offset: 50, search: 'asha', role: 'ADMIN', status: 'disabled',
  });
});

test('paging text', () => {
  assert.equal(pageCount(0), 1);
  assert.equal(pageCount(51), 3);
  assert.equal(pageSummary(1, 10, 35), '26-35 of 35');
  assert.equal(pageSummary(0, 0, 0), 'No users');
});

test('labels and export file name', () => {
  assert.equal(roleLabel('CONTRIBUTOR'), 'Contributor');
  assert.equal(exportFileName('attachment; filename="aspirepath-users-20261207.csv"'), 'aspirepath-users-20261207.csv');
  assert.equal(exportFileName(undefined), 'aspirepath-users.csv');
});

test('users page is routed and in the admin nav', () => {
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
  assert.match(app, /path="users"/);
  const layout = readFileSync(new URL('../src/layouts/AdminLayout/index.jsx', import.meta.url), 'utf8');
  assert.match(layout, /\/admin\/users/);
});

test('activity rows read plainly for the admin profile panel', async () => {
  const { activityRows, discoveryLabel } = await import('../src/utils/adminUsers.js');
  assert.equal(discoveryLabel('completed'), 'Completed');
  assert.equal(discoveryLabel('questionnaire_in_progress'), 'In progress');
  assert.equal(discoveryLabel(undefined), 'Not started');

  const rows = activityRows({
    projects_total: 3,
    projects_by_status: { Published: 2, Submitted: 1 },
    applications_total: 2,
    internal_applications: 1,
    resumes: 1,
    ats_scans: 4,
    last_ats_score: 71,
    placement_downloads: 0,
    career_discovery_status: 'completed',
    target_role: 'Data Analyst',
    skills_tracked: 5,
  });
  const byLabel = Object.fromEntries(rows.map((r) => [r.label, r.value]));
  assert.equal(byLabel.Projects, '3 (2 published, 1 waiting for review)');
  assert.equal(byLabel['Job applications'], '2 (1 through AspirePath)');
  assert.equal(byLabel['ATS checks'], '4, last score 71');
  assert.equal(byLabel['Placement downloads'], '0');
  assert.equal(byLabel['Career Discovery'], 'Completed');
  assert.equal(byLabel['Target role'], 'Data Analyst');

  const empty = Object.fromEntries(activityRows({}).map((r) => [r.label, r.value]));
  assert.equal(empty.Projects, '0');
  assert.equal(empty['ATS checks'], '0');
  assert.equal(empty['Target role'], 'Not set');
});

test('user names open the profile panel', () => {
  const page = readFileSync(new URL('../src/pages/admin/AdminUsersPage.jsx', import.meta.url), 'utf8');
  assert.match(page, /<UserDetailModal userId=\{viewingId\}/);
  assert.match(page, /onClick=\{\(\) => setViewingId\(account\.id\)\}/);
  const modal = readFileSync(new URL('../src/components/admin/UserDetailModal.jsx', import.meta.url), 'utf8');
  assert.match(modal, /api\.get\(`\/admin\/users\/\$\{userId\}`/);
  assert.match(modal, /rel="noopener noreferrer"/);
});
