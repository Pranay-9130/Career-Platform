import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  apiError,
  cleanCode,
  decisionProblem,
  decisionsFor,
  emptyLinkForm,
  linkView,
  statusInfo,
  validateFacultyForm,
  validateLinkForm,
} from '../src/utils/institutions.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('linkView picks the right part of the page', () => {
  assert.equal(linkView(null), 'form');
  assert.equal(linkView({ status: 'pending_email' }), 'code');
  assert.equal(linkView({ status: 'pending_approval' }), 'waiting');
  assert.equal(linkView({ status: 'approved' }), 'approved');
  assert.equal(linkView({ status: 'rejected' }), 'turned-down');
  assert.equal(linkView({ status: 'revoked' }), 'turned-down');
  assert.equal(linkView({ status: 'rejected' }, true), 'form');
  assert.equal(linkView({ status: 'pending_email' }, true), 'form');
  // Waiting or approved links cannot be edited from the page.
  assert.equal(linkView({ status: 'pending_approval' }, true), 'waiting');
  assert.equal(linkView({ status: 'approved' }, true), 'approved');
});

test('student link form needs college, email, roll number and consent', () => {
  const errors = validateLinkForm(emptyLinkForm(null));
  assert.deepEqual(Object.keys(errors).sort(), ['college_email', 'consent', 'institution_id', 'roll_number']);
  assert.ok(validateLinkForm({ institution_id: 'x', college_email: 'nope', roll_number: '1', consent: true }).college_email);
  assert.deepEqual(
    validateLinkForm({ institution_id: 'x', college_email: 'a@college.edu', roll_number: '21CS001', consent: true }),
    {},
  );
});

test('emptyLinkForm prefills from an earlier link but never the consent', () => {
  const form = emptyLinkForm({ institution_id: 'c1', institutional_email: 'a@c.edu', roll_number: 'R1' });
  assert.deepEqual(form, { institution_id: 'c1', college_email: 'a@c.edu', roll_number: 'R1', consent: false });
});

test('faculty form needs a role', () => {
  const errors = validateFacultyForm({ institution_id: 'x', college_email: 'a@c.edu', designation: 'a' });
  assert.ok(errors.designation);
  assert.deepEqual(validateFacultyForm({ institution_id: 'x', college_email: 'a@c.edu', designation: 'TPO' }), {});
});

test('cleanCode keeps six digits only', () => {
  assert.equal(cleanCode(' 12a3-45 678'), '123456');
  assert.equal(cleanCode(null), '');
});

test('reject and remove need a reason, approve does not', () => {
  assert.equal(decisionProblem('approve', ''), '');
  assert.ok(decisionProblem('reject', '  '));
  assert.ok(decisionProblem('revoke', ''));
  assert.equal(decisionProblem('reject', 'Wrong roll number'), '');
});

test('decisionsFor matches what the server allows', () => {
  assert.deepEqual(decisionsFor('pending_approval'), ['approve', 'reject']);
  assert.deepEqual(decisionsFor('approved'), ['revoke']);
  assert.deepEqual(decisionsFor('pending_email'), []);
  assert.deepEqual(decisionsFor('rejected'), []);
});

test('statusInfo and apiError fall back safely', () => {
  assert.equal(statusInfo('approved').label, 'Approved');
  assert.equal(statusInfo('odd_state').label, 'odd state');
  assert.equal(apiError({ response: { data: { detail: 'Code expired.' } } }, 'x'), 'Code expired.');
  assert.equal(apiError({ response: { data: { detail: [{ msg: 'Value error, Bad email' }] } } }, 'x'), 'Bad email');
  assert.equal(apiError({ response: { status: 418, data: {} } }, 'fallback'), 'fallback (error 418)');
});

test('apiError explains server errors, timeouts and lost connections', () => {
  // A plain-text 500 from the server used to show only "Something went wrong".
  assert.equal(apiError({ response: { status: 500, data: 'Internal Server Error' } }, 'x'),
    'The server had a problem (error 500). Try again in a minute.');
  assert.equal(apiError({ response: { status: 502, data: '<html>' } }, 'x'),
    'The server had a problem (error 502). Try again in a minute.');
  assert.equal(apiError({ code: 'ECONNABORTED', message: 'timeout of 30000ms exceeded' }, 'x'),
    'The server is waking up. Wait a minute and try again.');
  assert.equal(apiError(new Error('Network Error'), 'x'),
    'Could not reach AspirePath. Check your connection and try again.');
  assert.equal(apiError({ response: { status: 500, data: { detail: 'Something failed on our side. Code: ab12cd34' } } }, 'x'),
    'Something failed on our side. Code: ab12cd34');
});

test('college pages are routed and in the menus', () => {
  const app = read('src/App.jsx');
  assert.match(app, /path="\/my-college" element={<MyCollegePage \/>}/);
  assert.match(app, /path="colleges" element={<AdminCollegesPage \/>}/);
  const imports = read('src/routes/pageImports.js');
  assert.match(imports, /MyCollegePage: \(\) => import\('..\/pages\/student\/MyCollegePage'\)/);
  assert.match(imports, /AdminCollegesPage: \(\) => import\('..\/pages\/admin\/AdminCollegesPage'\)/);
  assert.match(read('src/constants/navigation.js'), /path: '\/my-college'/);
  assert.match(read('src/constants/navigation.js'), /path: '\/admin\/colleges'/);
  assert.match(read('src/constants/navigation.js'), /name: 'My college', path: '\/my-college'/);
});

test('college copy has no long dashes', () => {
  for (const file of [
    'src/pages/student/MyCollegePage.jsx',
    'src/pages/admin/AdminCollegesPage.jsx',
    'src/utils/institutions.js',
  ]) {
    assert.doesNotMatch(read(file), /[–—]/, file);
  }
});

test('changeSummary lists only what changes, old value first', async () => {
  const { changeSummary } = await import('../src/utils/institutions.js');
  const base = {
    old_institution_name: 'Aurora', new_institution_name: 'Aurora',
    old_email: 'a@aurora.edu', new_email: 'a@aurora.edu', old_roll_number: '1', new_roll_number: '2',
  };
  assert.deepEqual(changeSummary(base), ['Roll number: 1 to 2']);
  assert.deepEqual(changeSummary({ ...base, new_institution_name: 'Nova', new_email: 'a@nova.edu', new_roll_number: '1' }), [
    'College: Aurora to Nova',
    'College email: a@aurora.edu to a@nova.edu',
  ]);
  assert.deepEqual(changeSummary(null), []);
});

test('changeView shows a box only for open or turned down changes', async () => {
  const { changeView } = await import('../src/utils/institutions.js');
  assert.equal(changeView(null), 'none');
  assert.equal(changeView({ status: 'pending_email' }), 'code');
  assert.equal(changeView({ status: 'pending_approval' }), 'waiting');
  assert.equal(changeView({ status: 'rejected' }), 'rejected');
  assert.equal(changeView({ status: 'approved' }), 'none');
  assert.equal(changeView({ status: 'cancelled' }), 'none');
});

test('eventLabel has a label for every history event the backend writes', async () => {
  const { eventLabel, EVENT_LABELS } = await import('../src/utils/institutions.js');
  const service = fs.readFileSync(path.join(root, '../backend/app/services/institutions.py'), 'utf8');
  const written = new Set([...service.matchAll(/log_event\(db, \w+, "([a-z_]+)"/g)].map((m) => m[1]));
  for (const status of ['approved', 'rejected', 'revoked']) written.add(status); // NEW_STATUS values
  for (const status of ['approved', 'rejected']) written.add(`change_${status}`); // f-string in decide_change
  for (const event of written) assert.ok(EVENT_LABELS[event], `missing label for ${event}`);
  assert.equal(eventLabel('something_new'), 'something new');
});

test('startingLinkForm fills in the suggested college and login email for new students only', async () => {
  const { startingLinkForm } = await import('../src/utils/institutions.js');
  const form = startingLinkForm(null, { id: 'c1' }, 'ravi@aurora.edu.in');
  assert.equal(form.institution_id, 'c1');
  assert.equal(form.college_email, 'ravi@aurora.edu.in');
  assert.equal(form.consent, false);
  const kept = startingLinkForm({ institution_id: 'c2', institutional_email: 'old@x.edu', roll_number: 'R' }, { id: 'c1' }, 'n@x');
  assert.equal(kept.institution_id, 'c2');
  assert.equal(startingLinkForm(null, null, 'n@x').college_email, '');
});

test('validateRecoveryEmail', async () => {
  const { validateRecoveryEmail } = await import('../src/utils/institutions.js');
  assert.equal(validateRecoveryEmail('', 'a@b.c'), 'Enter a personal email.');
  assert.equal(validateRecoveryEmail('nope', 'a@b.c'), 'Enter a full email address.');
  assert.equal(validateRecoveryEmail(' A@B.c ', 'a@b.c'), 'Use a different email from your login email.');
  assert.equal(validateRecoveryEmail('me@home.com', 'a@b.c'), '');
});

test('My college page offers changes and the recovery email; admin page shows changes and history', () => {
  const student = read('src/pages/student/MyCollegePage.jsx');
  assert.match(student, /requestChange/);
  assert.match(student, /addRecoveryEmail/);
  const admin = read('src/pages/admin/AdminCollegesPage.jsx');
  assert.match(admin, /id: 'changes'/);
  assert.match(admin, /adminHistory/);
});
