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

test('announcement preview and confirm text', async () => {
  const { recipientSummary, studentsReached, announceQuestion } = await import('../src/utils/jobApplicants.js');
  const counts = { in_app: 3, email: 1 };
  assert.equal(recipientSummary(counts), '3 students get a notification and 1 student gets an email');
  assert.equal(recipientSummary(counts, { inApp: false, email: true }), '1 student gets an email');
  assert.equal(recipientSummary({}, { inApp: true, email: false }), '0 students get a notification');
  assert.equal(studentsReached(counts), 3);
  assert.equal(studentsReached(counts, { inApp: false, email: true }), 1);
  assert.equal(studentsReached(counts, { inApp: false, email: false }), 0);
  assert.equal(announceQuestion(1).title, 'Tell 1 student about this job?');
  assert.equal(announceQuestion(12).title, 'Tell 12 students about this job?');
  assert.match(announceQuestion(12).message, /only once/);
});

test('a sent announcement reads plainly', async () => {
  const { announcementRows } = await import('../src/utils/jobApplicants.js');
  const time = () => '10 Dec 2026, 10:00 am';
  const rows = Object.fromEntries(announcementRows({
    created_at: '2026-12-10T04:30:00Z', sent_by: 'Admin', batches: [2025, 2026],
    in_app: true, in_app_count: 3, email: { status: 'sending', total: 2, sent: 1, failed: 0 },
  }, time).map((r) => [r.label, r.value]));
  assert.equal(rows.Sent, '10 Dec 2026, 10:00 am by Admin');
  assert.equal(rows.Batches, '2025, 2026');
  assert.equal(rows['In-app'], '3 students');
  assert.equal(rows.Email, '1 of 2 sent (still sending)');
  const done = Object.fromEntries(announcementRows({
    created_at: 'x', batches: [], in_app: false, in_app_count: 0, email: { status: 'sent', total: 2, sent: 1, failed: 1 },
  }, time).map((r) => [r.label, r.value]));
  assert.equal(done.Batches, 'All batches');
  assert.equal(done['In-app'], 'Not sent');
  assert.equal(done.Email, '1 of 2 sent, 1 failed');
});

test('the applicants page can announce the job once', () => {
  const page = read('../src/pages/admin/AdminJobApplicantsPage.jsx');
  assert.match(page, /<JobAnnouncementCard jobId=\{jobId\} \/>/);
  const card = read('../src/components/admin/JobAnnouncementCard.jsx');
  assert.match(card, /await confirm\(announceQuestion\(/);
  assert.match(card, /jobApplicantService\.announce\(/);
  // Polls only while the email is still going out, and stops on unmount.
  assert.match(card, /isCampaignActive\(state\?\.announcement\?\.email\)/);
  assert.match(card, /clearTimeout\(timer\)/);
});
