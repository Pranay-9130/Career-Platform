import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { DEFAULT_SETTINGS, gradingScales, parseScaleList, SURVIVAL_TOOL_LABELS } from '../src/utils/platformSettings.js';
import { kitUsageRows } from '../src/utils/adminMetrics.js';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('grading scales come from settings with a safe fallback', () => {
  assert.deepEqual(DEFAULT_SETTINGS.grading_scales, [10, 4]);
  assert.deepEqual(gradingScales({ grading_scales: [5, 10] }), [5, 10]);
  assert.deepEqual(gradingScales({ grading_scales: [] }), [10, 4]);
  assert.deepEqual(gradingScales({ grading_scales: ['x', 0, 7] }), [7]);
  assert.deepEqual(gradingScales(undefined), [10, 4]);
});

test('admin scale list parses comma separated numbers', () => {
  assert.deepEqual(parseScaleList('10, 4'), [10, 4]);
  assert.deepEqual(parseScaleList(' 10 ,, 5.5 '), [10, 5.5]);
  assert.deepEqual(parseScaleList('ten'), [NaN]);
});

test('kit usage rows are labelled and sorted by count', () => {
  const rows = kitUsageRows({ attendance: 1, cgpa: 5, unknown: 2 });
  assert.deepEqual(rows.map((r) => r.id), ['cgpa', 'unknown', 'attendance']);
  assert.equal(rows[0].label, SURVIVAL_TOOL_LABELS.cgpa);
  assert.equal(rows[1].label, 'unknown');
  assert.deepEqual(kitUsageRows(undefined), []);
});

test('pages use the scales, record tool use and show usage', () => {
  assert.match(read('../src/components/survivalKit/WeightedGradePanel.jsx'), /gradingScales\(/);
  assert.match(read('../src/pages/public/CollegeSurvivalKitPage.jsx'), /\/survival-kit\/usage/);
  assert.match(read('../src/pages/admin/AdminSettingsPage.jsx'), /parseScaleList\(/);
  assert.match(read('../src/pages/admin/AdminMetricsPage.jsx'), /kitUsageRows\(/);
});

test('project categories come from settings and the admin textarea', async () => {
  const { projectCategories, parseCategoryLines } = await import('../src/utils/platformSettings.js');
  const { PROJECT_CATEGORIES } = await import('../src/constants/projectCategories.js');
  assert.deepEqual(projectCategories({ project_categories: ['Robotics'] }), ['Robotics']);
  assert.deepEqual(projectCategories({ project_categories: [] }), PROJECT_CATEGORIES);
  assert.deepEqual(projectCategories(undefined), PROJECT_CATEGORIES);
  assert.deepEqual(parseCategoryLines('Robotics\r\n\n  Web   Development \n'), ['Robotics', 'Web Development']);
  assert.match(read('../src/pages/admin/AdminSettingsPage.jsx'), /parseCategoryLines\(/);
});
