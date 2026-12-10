import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  APPLICANT_PAGE_SIZE,
  APPLICANT_STATUSES,
  applicantQueryParams,
  applicantStatusTone,
  statusChangeQuestion,
} from '../src/utils/jobApplicants.js';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('statuses match the backend and never include Saved', () => {
  assert.deepEqual(APPLICANT_STATUSES, ['Applied', 'Interviewing', 'Offer', 'Rejected']);
  const py = read('../../backend/app/api/routes/admin_job_applicants.py');
  assert.match(py, /APPLICANT_STATUSES = \("Applied", "Interviewing", "Offer", "Rejected"\)/);
});

test('query params drop empty filters and page by 25', () => {
  assert.equal(APPLICANT_PAGE_SIZE, 25);
  assert.deepEqual(applicantQueryParams({}, 0), { limit: 25, offset: 0 });
  assert.deepEqual(applicantQueryParams({ status: 'Offer', search: '  asha ' }, 2), {
    limit: 25, offset: 50, status: 'Offer', search: 'asha',
  });
  assert.deepEqual(applicantQueryParams({ status: 'all', search: '   ' }, -1), { limit: 25, offset: 0 });
});

test('status colours and the confirm question', () => {
  assert.equal(applicantStatusTone('Offer'), 'approved');
  assert.equal(applicantStatusTone('Rejected'), 'rejected');
  assert.equal(applicantStatusTone('Interviewing'), 'underReview');
  assert.equal(applicantStatusTone('Applied'), 'published');
  const q = statusChangeQuestion({ full_name: 'Asha Rao' }, 'Interviewing');
  assert.equal(q.title, 'Move Asha Rao to Interviewing?');
  assert.match(q.message, /gets a notification/);
  assert.equal(statusChangeQuestion({ full_name: 'Ben' }, 'Rejected').tone, 'danger');
  assert.equal(statusChangeQuestion({ full_name: 'Ben' }, 'Offer').tone, 'primary');
});

test('applicants page is routed and linked from the jobs list', () => {
  const app = read('../src/App.jsx');
  assert.match(app, /path="jobs\/:jobId\/applicants" element=\{<AdminJobApplicantsPage \/>\}/);
  const dashboard = read('../src/pages/admin/AdminDashboardPage.jsx');
  assert.match(dashboard, /to=\{`\/admin\/jobs\/\$\{job\.id\}\/applicants`\}/);
  assert.match(dashboard, /jobApplicantService\.counts\(\)/);
  const page = read('../src/pages/admin/AdminJobApplicantsPage.jsx');
  // Every status change notifies the student, so it is confirmed first.
  assert.match(page, /await confirm\(statusChangeQuestion\(/);
  assert.match(page, /jobApplicantService\.exportCsv\(/);
});
