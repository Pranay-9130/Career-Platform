import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { REPORT_REASONS, buildReportPayload, reasonLabel, reportErrorMessage } from '../src/utils/projectReports.js';

test('report reasons match the backend list', () => {
  assert.deepEqual(REPORT_REASONS.map((r) => r.value), ['copied', 'broken_link', 'harmful', 'spam', 'other']);
});

test('payload trims details and rejects unknown reasons', () => {
  assert.deepEqual(buildReportPayload('spam', '  '), { reason: 'spam' });
  assert.deepEqual(buildReportPayload('copied', ' from repo x '), { reason: 'copied', details: 'from repo x' });
  assert.equal(buildReportPayload('nope', 'x'), null);
  assert.equal(buildReportPayload('other', 'a'.repeat(1200)).details.length, 1000);
});

test('labels and error messages', () => {
  assert.equal(reasonLabel('broken_link'), 'Broken link or missing code');
  assert.equal(reasonLabel('weird'), 'weird');
  assert.equal(reportErrorMessage({ response: { data: { detail: 'You already reported this project.' } } }), 'You already reported this project.');
  assert.equal(reportErrorMessage({ response: { status: 401 } }), 'Sign in to report a project.');
  assert.equal(reportErrorMessage({}), 'Could not send the report.');
});

test('detail page offers a report button and admin page is routed', () => {
  const detail = readFileSync(new URL('../src/pages/public/ProjectDetailPage.jsx', import.meta.url), 'utf8');
  assert.match(detail, /ReportProjectModal/);
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
  assert.match(app, /path="project-reports"/);
  const layout = readFileSync(new URL('../src/layouts/AdminLayout/index.jsx', import.meta.url), 'utf8');
  assert.match(layout, /\/admin\/project-reports/);
});
