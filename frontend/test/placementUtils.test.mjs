import test from 'node:test';
import assert from 'node:assert/strict';
import { attentionItems, filterDrives } from '../src/utils/campus.js';
import { parseDomains, validateCollegeRequest } from '../src/utils/institutions.js';

test('needs your attention shows only real counts', () => {
  assert.deepEqual(attentionItems({ pending_changes: 0, flagged_interest: 0, drives: { draft: 0 }, waiting_links: 0 }), []);
  const rows = attentionItems({ pending_changes: 1, flagged_interest: 2, drives: { draft: 3 }, waiting_links: 1 });
  assert.deepEqual(rows.map((r) => r.to), ['/placement/changes', '/placement/drives?status=published', '/placement/drives?status=draft', '/placement/college']);
  assert.match(rows[0].text, /^1 detail change from/);
  assert.match(rows[1].text, /^2 interested students no longer match/);
  assert.equal(attentionItems(null).length, 0);
});

test('drives filter by status and text, and sort by deadline', () => {
  const drives = [
    { id: 1, title: 'SDE', company_name: 'Acme', status: 'published', deadline: '2026-12-30', created_at: '2026-12-01' },
    { id: 2, title: 'Analyst', company_name: 'Beta', status: 'draft', deadline: null, created_at: '2026-12-05' },
    { id: 3, title: 'SDE intern', company_name: 'Gamma', status: 'published', deadline: '2026-12-20', created_at: '2026-12-03' },
  ];
  assert.deepEqual(filterDrives(drives).map((d) => d.id), [2, 3, 1]);
  assert.deepEqual(filterDrives(drives, { status: 'published', sort: 'deadline' }).map((d) => d.id), [3, 1]);
  assert.deepEqual(filterDrives(drives, { search: 'beta' }).map((d) => d.id), [2]);
  assert.deepEqual(filterDrives(drives, { sort: 'deadline' }).map((d) => d.id), [3, 1, 2]);
});

test('add your college form checks domains and email before sending', () => {
  assert.deepEqual(parseDomains(' Nova.edu.in, @staff.nova.edu.in ;nova.edu.in'), ['nova.edu.in', 'staff.nova.edu.in']);
  const good = { college_name: 'Nova Institute', city: 'Hyderabad', domains: 'nova.edu.in', official_email: 'tpo@nova.edu.in', designation: 'TPO' };
  assert.deepEqual(validateCollegeRequest(good), {});
  assert.ok(validateCollegeRequest({ ...good, official_email: 'tpo@gmail.com' }).official_email);
  assert.ok(validateCollegeRequest({ ...good, domains: '' }).domains);
  assert.ok(validateCollegeRequest({ ...good, website: 'nova.edu.in' }).website);
  assert.ok(validateCollegeRequest({ ...good, student_count: '2k' }).student_count);
});
