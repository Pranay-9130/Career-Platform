import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { activityTiles, formatCount, projectStatusRows, windowLabel } from '../src/utils/adminMetrics.js';

const sample = {
  users: { total: 3, students: 2, new: 2, active: 1, disabled: 1 },
  projects_new: 2, jobs_new: 0, ats_scans: 1, resumes_created: 4, template_downloads: 5,
  prep_downloads: 1, discovery_completions: 0, skills_added: 7, skill_users: 2,
};

test('status rows keep a fixed order and append unknown statuses', () => {
  assert.deepEqual(projectStatusRows({ Draft: 1, Zeta: 2, Published: 3, Alpha: 4 }), [
    ['Published', 3], ['Draft', 1], ['Alpha', 4], ['Zeta', 2],
  ]);
  assert.deepEqual(projectStatusRows(), []);
});

test('activity tiles read from the metrics payload', () => {
  const tiles = activityTiles(sample);
  assert.equal(tiles.length, 10);
  assert.equal(tiles.find((t) => t.key === 'templates').value, 5);
  assert.equal(tiles.find((t) => t.key === 'skills').hint, '2 students');
  assert.equal(activityTiles({ ...sample, skill_users: 1 }).find((t) => t.key === 'skills').hint, '1 student');
  assert.deepEqual(activityTiles(null), []);
});

test('labels and counts', () => {
  assert.equal(windowLabel('90d'), 'Last 90 days');
  assert.equal(formatCount(123456), '1,23,456');
  assert.equal(formatCount(undefined), '0');
});

test('metrics page is routed and in the admin nav', () => {
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
  assert.match(app, /path="metrics"/);
  const layout = readFileSync(new URL('../src/layouts/AdminLayout/index.jsx', import.meta.url), 'utf8');
  assert.match(layout, /\/admin\/metrics/);
});
