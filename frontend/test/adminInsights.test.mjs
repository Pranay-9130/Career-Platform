import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { levelRows, sharePercent } from '../src/utils/adminInsights.js';

test('skill levels follow beginner, intermediate, advanced', () => {
  const rows = levelRows({ advanced: 1, other: 2, beginner: 4 });
  assert.deepEqual(rows.map((r) => r.level), ['beginner', 'advanced', 'other']);
  assert.equal(rows[0].label, 'Beginner');
  assert.deepEqual(levelRows(undefined), []);
});

test('share percent is safe for empty totals', () => {
  assert.equal(sharePercent(1, 3), 33);
  assert.equal(sharePercent(5, 0), 0);
  assert.equal(sharePercent(9, 4), 100);
});

test('insights page is routed, linked and reads the API', () => {
  const page = readFileSync(new URL('../src/pages/admin/AdminInsightsPage.jsx', import.meta.url), 'utf8');
  assert.match(page, /\/admin\/insights/);
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
  assert.match(app, /path="insights"/);
  const layout = readFileSync(new URL('../src/layouts/AdminLayout/index.jsx', import.meta.url), 'utf8');
  assert.match(layout, /\/admin\/insights/);
});
