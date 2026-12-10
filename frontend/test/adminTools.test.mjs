import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { recordRequests, loadService } from './support/serviceHarness.mjs';
import {
  MAX_BODY_CHARS,
  audiencePayload,
  campaignProgress,
  campaignStatusLabel,
  describeAudience,
  describeAuditDetails,
  formatAuditTime,
  studentCount,
  isCampaignActive,
  validateEmailDraft,
} from '../src/utils/adminEmail.js';

const { adminToolsService, emailPreferencesService } = await loadService('adminToolsService.js');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (...p) => fs.readFileSync(path.join(root, 'src', ...p), 'utf-8');

test('admin tools service hits the right endpoints', async () => {
  const calls = recordRequests(() => ({ items: [], total: 0 }));
  await adminToolsService.getAuditLog();
  await adminToolsService.getAuditLog({ action: 'POST /api/admin/jobs', limit: 10, offset: 20 });
  await adminToolsService.getAuditActions();
  await adminToolsService.previewEmailAudience({ verified_only: true });
  await adminToolsService.sendEmail({ subject: 'S', body: 'B', audience: {} });
  await adminToolsService.getEmailCampaigns();
  await adminToolsService.getEmailCampaign('c1');
  assert.deepEqual(
    calls.map((c) => [c.method, c.url, c.params || c.data]),
    [
      ['get', '/admin/audit-log', { limit: 50, offset: 0 }],
      ['get', '/admin/audit-log', { limit: 10, offset: 20, action: 'POST /api/admin/jobs' }],
      ['get', '/admin/audit-log/actions', undefined],
      ['post', '/admin/emails/preview', { audience: { verified_only: true } }],
      ['post', '/admin/emails', { subject: 'S', body: 'B', audience: {} }],
      ['get', '/admin/emails', { limit: 20, offset: 0 }],
      ['get', '/admin/emails/c1', undefined],
    ]
  );
});

test('email preferences service reads and saves the choice', async () => {
  const calls = recordRequests(() => ({ announcements: false }));
  await emailPreferencesService.get();
  await emailPreferencesService.update(false);
  assert.deepEqual(calls.map((c) => [c.method, c.url, c.data]), [
    ['get', '/users/me/email-preferences', undefined],
    ['put', '/users/me/email-preferences', { announcements: false }],
  ]);
});

test('draft needs a subject and a message within limits', () => {
  assert.match(validateEmailDraft({ subject: ' ', body: 'x' }), /subject/);
  assert.match(validateEmailDraft({ subject: 'Hi', body: '' }), /message/);
  assert.match(validateEmailDraft({ subject: 'Hi', body: 'x'.repeat(MAX_BODY_CHARS + 1) }), /under/);
  assert.equal(validateEmailDraft({ subject: 'Hi', body: 'Hello' }), null);
});

test('audience keeps only a sensible graduation year', () => {
  assert.deepEqual(audiencePayload(), { verified_only: false });
  assert.deepEqual(audiencePayload({ verifiedOnly: true, graduationYear: '2026' }), { verified_only: true, graduation_year: 2026 });
  assert.deepEqual(audiencePayload({ graduationYear: '20' }), { verified_only: false });
  assert.equal(describeAudience({ verified_only: true, graduation_year: 2026 }), 'Verified students, graduating in 2026');
  assert.equal(describeAudience({}), 'All students');
  // Job announcements send to the job's batches.
  assert.equal(describeAudience({ graduation_years: [2025, 2026] }), 'All students, graduating in 2025, 2026');
});

test('campaign labels and progress read plainly', () => {
  assert.equal(campaignStatusLabel('sending'), 'Sending');
  assert.equal(campaignProgress({ total: 40, sent: 12 }), '12 of 40 sent');
  assert.equal(campaignProgress({ total: 40, sent: 38, failed: 2 }), '38 of 40 sent, 2 failed');
  assert.equal(isCampaignActive({ status: 'queued' }), true);
  assert.equal(isCampaignActive({ status: 'sent' }), false);
});

test('audit details show the safe fields only', () => {
  assert.equal(describeAuditDetails({ body: { action: 'approve' } }), 'action: approve');
  assert.equal(describeAuditDetails({ body: { title: 'Intern', is_active: false } }), 'title: Intern, made inactive');
  assert.equal(describeAuditDetails({}), '');
});

test('admin pages are routed and linked, and students can opt out on Profile', () => {
  const app = read('App.jsx');
  assert.match(app, /path="emails" element=\{<AdminEmailPage \/>\}/);
  assert.match(app, /path="audit-log" element=\{<AdminAuditLogPage \/>\}/);
  const layout = read('layouts', 'AdminLayout', 'index.jsx');
  assert.match(layout, /path: '\/admin\/emails'/);
  assert.match(layout, /path: '\/admin\/audit-log'/);
  assert.match(read('pages', 'student', 'ProfilePage.jsx'), /<EmailPreferencesCard \/>/);
});

test('student counts read naturally for one and many', () => {
  assert.equal(studentCount(1), '1 student');
  assert.equal(studentCount(0), '0 students');
  assert.equal(studentCount(25), '25 students');
});

test('server times without a zone are read as UTC', () => {
  assert.equal(formatAuditTime('2026-12-07T02:52:23.821866'), formatAuditTime('2026-12-07T02:52:23.821866Z'));
  assert.equal(formatAuditTime('2026-12-07T02:52:23+00:00'), formatAuditTime('2026-12-07T02:52:23Z'));
  assert.equal(formatAuditTime('not a date'), '');
});
