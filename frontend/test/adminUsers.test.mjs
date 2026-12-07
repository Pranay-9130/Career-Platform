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
