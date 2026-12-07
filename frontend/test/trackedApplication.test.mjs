import test from 'node:test';
import assert from 'node:assert/strict';

import { findTrackedApplication } from '../src/utils/jobHelpers.js';

test('finds the tracked application for the open job by job id', () => {
  const apps = [
    { id: 'a1', job_id: 'job-1', status: 'Applied' },
    { id: 'a2', job_id: 'job-2', status: 'Interviewing' },
  ];
  assert.equal(findTrackedApplication(apps, { id: 'job-2' })?.id, 'a2');
});

test('ignores manual entries without a job id and other jobs', () => {
  const apps = [
    { id: 'm1', job_id: null, company_name: 'Acme' },
    { id: 'a1', job_id: 'job-1' },
  ];
  assert.equal(findTrackedApplication(apps, { id: 'job-9' }), null);
  assert.equal(findTrackedApplication(apps, { id: null }), null);
});

test('handles missing data without throwing', () => {
  assert.equal(findTrackedApplication(undefined, { id: 'job-1' }), null);
  assert.equal(findTrackedApplication([null, {}], { id: 'job-1' }), null);
  assert.equal(findTrackedApplication([{ id: 'a', job_id: 7 }], { id: '7' })?.id, 'a');
});

test('job page asks for the application by job id, not by title', async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync(new URL('../src/pages/public/JobDetailPage.jsx', import.meta.url), 'utf8');
  assert.match(src, /getApplications\(\{ job_id: jobId \}\)/);
  assert.doesNotMatch(src, /search: jobTitle/);
});
