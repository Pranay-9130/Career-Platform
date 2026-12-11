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
  assert.equal(apiError(new Error('boom'), 'fallback'), 'fallback');
});

test('college pages are routed and in the menus', () => {
  const app = read('src/App.jsx');
  assert.match(app, /path="\/my-college" element={<MyCollegePage \/>}/);
  assert.match(app, /path="colleges" element={<AdminCollegesPage \/>}/);
  const imports = read('src/routes/pageImports.js');
  assert.match(imports, /MyCollegePage: \(\) => import\('..\/pages\/student\/MyCollegePage'\)/);
  assert.match(imports, /AdminCollegesPage: \(\) => import\('..\/pages\/admin\/AdminCollegesPage'\)/);
  assert.match(read('src/layouts/StudentLayout/index.jsx'), /path: '\/my-college'/);
  assert.match(read('src/layouts/AdminLayout/index.jsx'), /path: '\/admin\/colleges'/);
  assert.match(read('src/components/navbar/StudentNavbar.jsx'), /'\/my-college': \{ label: 'My college'/);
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
