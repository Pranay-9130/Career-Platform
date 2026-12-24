import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  campusDashboardView,
  criteriaForm,
  criteriaPayload,
  drivePayload,
  interestState,
  isPlacementStaff,
  splitList,
  toLocalInput,
  EMPTY_CRITERIA,
} from '../src/utils/campus.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('splitList trims, drops blanks and repeats', () => {
  assert.deepEqual(splitList(' CSE, it ,\nIT,, ECE '), ['CSE', 'it', 'ECE']);
  assert.deepEqual(splitList(''), []);
});

test('empty boxes are no rule, and 0 stays 0', () => {
  const out = criteriaPayload({ ...EMPTY_CRITERIA, max_active_backlogs: '0', min_cgpa: '7', batches: '2027, 2028' });
  assert.equal(out.max_active_backlogs, 0);
  assert.equal(out.max_gap_months, null);
  assert.equal(out.min_cgpa, 7);
  assert.equal(out.cgpa_scale, '10');
  assert.equal(out.min_tenth, null);
  assert.equal(out.tenth_scale, null); // no scale without a minimum
  assert.deepEqual(out.batches, [2027, 2028]);
  assert.equal(out.branches, null);
});

test('criteriaForm and criteriaPayload round trip', () => {
  const api = {
    degrees: ['B.Tech'], branches: ['CSE', 'IT'], batches: [2027], min_cgpa: 7, cgpa_scale: '10', min_tenth: 60,
    tenth_scale: 'percent', min_twelfth: null, twelfth_scale: null, min_diploma: null, diploma_scale: null,
    max_active_backlogs: 0, max_historical_backlogs: null, max_gap_months: null,
  };
  assert.deepEqual(criteriaPayload(criteriaForm(api)), api);
});

test('drivePayload sends nulls for empty optional text', () => {
  const body = drivePayload({ title: ' SDE ', company_name: 'Acme', job_type: 'Full-time', location: ' ',
    compensation: '', description: '', deadline: '' }, EMPTY_CRITERIA);
  assert.equal(body.title, 'SDE');
  assert.equal(body.location, null);
  assert.equal(body.deadline, null);
});

test('toLocalInput keeps local time', () => {
  const local = new Date(2027, 0, 5, 9, 30);
  assert.equal(toLocalInput(local.toISOString()), '2027-01-05T09:30');
  assert.equal(toLocalInput(null), '');
});

test('isPlacementStaff needs an approved faculty link or admin', () => {
  assert.equal(isPlacementStaff(null, null), false);
  assert.equal(isPlacementStaff({ role: 'ADMIN' }, null), true);
  assert.equal(isPlacementStaff({ role: 'STUDENT' }, { faculty: [{ status: 'pending_approval' }] }), false);
  assert.equal(isPlacementStaff({ role: 'STUDENT' }, { faculty: [{ status: 'approved' }] }), true);
});

test('interestState follows the server flags', () => {
  assert.equal(interestState({ status: 'published', result: 'eligible', can_apply: false, advanced_profile_complete: false }).label, 'Advanced profile required');
  assert.equal(interestState({ can_apply: true, status: 'published' }).action, 'interest');
  assert.equal(interestState({ application: 'interested' }).action, 'withdraw');
  assert.equal(interestState({ application: 'shortlisted' }).label, 'Shortlisted');
  assert.equal(interestState({ status: 'closed', result: 'eligible' }).label, 'Closed');
  assert.equal(interestState({ status: 'published', result: 'eligible', can_apply: false }).label, 'Deadline passed');
  assert.equal(interestState({ status: 'published', result: 'ineligible' }).action, null);
});

test('pages, routes and nav are wired', () => {
  const app = read('src/App.jsx');
  for (const route of ['/campus-placements', '/placement', 'drives/new', 'drives/:id', 'drives/:id/edit']) {
    assert.match(app, new RegExp(`path="${route.replace(/[/:]/g, (c) => `\\${c}`)}"`), route);
  }
  const layout = read('src/constants/navigation.js');
  assert.match(layout, /'\/campus-placements'/);
  assert.match(read('src/layouts/StudentLayout/index.jsx'), /isPlacementStaff/);
  assert.match(layout, /name: 'Campus drives', path: '\/campus-placements', crossLink: true/);
});

test('export sends only the picked students (P4)', () => {
  const service = read('src/services/campusService.js');
  assert.match(service, /params\.append\('user_id', userId\)/);
  assert.match(read('src/pages/student/DriveDetailPage.jsx'), /Export \$\{selected\.length\} selected/);
});

test('campus card has a view for every college link state (P5)', async () => {
  const { campusCardView } = await import('../src/utils/campus.js');
  const states = ['none', 'pending_email', 'pending_approval', 'approved', 'change_pending', 'rejected', 'revoked', 'college_paused'];
  const backend = read('../backend/app/services/campus_drives.py');
  for (const state of states) {
    assert.match(backend, new RegExp(`"${state}"`), `backend knows ${state}`);
    const view = campusCardView({ state, college: 'Aurora', reason: 'Roll not found', counts: {}, upcoming: [] });
    assert.ok(view && view.title && view.action.to, state);
  }
  assert.equal(campusCardView({ state: 'approved', college: 'Aurora' }).stats, true);
  assert.equal(campusCardView({ state: 'pending_approval' }).stats, false);
  assert.equal(campusCardView({ state: 'rejected', reason: 'Roll not found' }).body, 'Roll not found');
  assert.equal(campusCardView({ state: 'none' }).action.to, '/my-college');
  assert.equal(campusCardView(null), null);
  assert.match(read('src/pages/student/DashboardPage.jsx'), /<CampusCard \/>/);
});

test('pilot numbers and list compare are wired (P6)', () => {
  const service = read('src/services/campusService.js');
  assert.match(service, /\/campus\/pilot-metrics/);
  assert.match(service, /\/compare`/);
  assert.match(read('src/pages/student/DriveDetailPage.jsx'), /Compare with your own list/);
  assert.match(read('src/pages/placement/shared.jsx'), /Pilot numbers/);
});

test('staff can verify details and decide changes (P6)', async () => {
  const { VERIFIABLE, verifiableNow } = await import('../src/utils/campus.js');
  const model = read('../backend/app/models/placement_profile.py');
  for (const [field] of VERIFIABLE) assert.match(model, new RegExp(`"${field}"`), field);
  assert.deepEqual(verifiableNow({ cgpa: 8, branch: 'CSE', degree: null, active_backlogs: 0 }, { branch: 'verified' }),
    ['cgpa', 'active_backlogs']);
  assert.match(read('src/App.jsx'), /path="students\/:id" element={<StudentReviewPage \/>}/);
  assert.match(read('src/pages/placement/PlacementChangesPage.jsx'), /Detail changes/);
});

test('campus dashboard groups active drives, application history and shortlisted upcoming rounds', () => {
  const rows = [
    { id: 'open', status: 'published', result: 'eligible', deadline: '2030-01-02T12:00:00Z' },
    { id: 'short', status: 'closed', result: 'eligible', application: 'shortlisted', rounds: [
      { name: 'Past interview', start_at: '2029-12-31T12:00:00Z' },
      { name: 'Technical interview', start_at: '2030-01-03T12:00:00Z' },
    ] },
    { id: 'expired', status: 'published', result: 'eligible', deadline: '2029-01-01T00:00:00Z' },
    { id: 'withdrawn', status: 'closed', application: 'withdrawn' },
  ];
  const dashboard = campusDashboardView(rows, Date.parse('2030-01-01T12:00:00Z'));
  assert.deepEqual(dashboard.open.map((drive) => drive.id), ['open']);
  assert.deepEqual(dashboard.eligible.map((drive) => drive.id), ['open']);
  assert.deepEqual(dashboard.applications.map((drive) => drive.id), ['short', 'withdrawn']);
  assert.deepEqual(dashboard.shortlisted.map((drive) => drive.id), ['short']);
  assert.deepEqual(dashboard.upcomingRounds.map((round) => round.name), ['Technical interview']);
});
