import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8');

test('the discovery welcome card is dismissed per user, not per computer', () => {
  const page = read('pages/student/DashboardPage.jsx');
  assert.doesNotMatch(page, /'dismiss_discovery_welcome'/);
  assert.match(page, /dismiss_discovery_welcome_\$\{user\?\.id\}/);
});

test('the guidelines page does not leave an unused shared flag behind', () => {
  const page = read('pages/public/SubmissionGuidelinesPage.jsx');
  assert.doesNotMatch(page, /student_guidelines_acknowledged/);
});

test('template download fallback opens the file without giving it this window', () => {
  const page = read('pages/public/TemplatesPage.jsx');
  assert.doesNotMatch(page, /window\.open\(downloadLink, '_blank'\)/);
  assert.match(page, /window\.open\(downloadLink, '_blank', 'noopener,noreferrer'\)/);
});
