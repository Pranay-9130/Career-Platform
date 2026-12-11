import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  apiErrorText,
  deleteBlockedReason,
  emptyRoleForm,
  emptySkill,
  filterRoles,
  formToPayload,
  isWebLink,
  moveItem,
  pickerRoleTitles,
  roleToForm,
  skillsWithErrors,
  splitNames,
  titleProblem,
  validateRoleForm,
  viewCounts,
} from '../src/utils/careerRoles.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

const ROLES = [
  { title: 'Data Analyst', domain: 'Data', source: 'built_in', hidden: false, edited: false, students: 3, skills: [] },
  { title: 'Product Analyst', domain: 'Product', source: 'custom', hidden: false, edited: false, students: 0, skills: [] },
  { title: 'Game Developer', domain: 'Games', source: 'built_in', hidden: true, edited: true, students: 1, skills: [] },
];

function validForm() {
  const form = emptyRoleForm();
  form.title = 'Product Analyst Two';
  form.domain = 'Product';
  form.description = 'Turns product data into decisions.';
  form.skills[0] = { ...emptySkill(), name: 'SQL', category: 'Data', estimated_duration: '2 weeks' };
  return form;
}

test('titleProblem rejects short, slashed, reserved and duplicate titles', () => {
  assert.equal(titleProblem('Product Analyst'), '');
  assert.match(titleProblem('a'), /title/);
  assert.match(titleProblem('UI/UX'), /slashes/);
  assert.match(titleProblem('other'), /Other/);
  assert.match(titleProblem('data analyst', ['Data Analyst']), /already exists/);
});

test('validateRoleForm passes a good form and flags bad fields by path', () => {
  assert.deepEqual(validateRoleForm(validForm(), { isNew: true }), {});
  const form = validForm();
  form.skills.push({ ...emptySkill(), name: 'sql', category: 'Data', estimated_duration: '1 week' });
  form.skills[0].resources = [{ key: 'r', title: 'Docs', url: 'not a link', resource_type: 'Documentation' }];
  const errors = validateRoleForm(form, { isNew: true });
  assert.match(errors['skills.1.name'], /twice/);
  assert.match(errors['skills.0.resources.0.url'], /https/);
  assert.deepEqual(skillsWithErrors(errors), [0, 1]);
});

test('formToPayload trims text, splits lists and drops blank links', () => {
  const form = validForm();
  form.skills[0].objectivesText = ' Joins \n\n Window functions ';
  form.skills[0].prerequisitesText = 'Excel, excel, Stats';
  form.skills[0].resources = [{ key: 'r', title: ' ', url: '', resource_type: 'Guide' }];
  const payload = formToPayload(form, 7, { includeTitle: true });
  assert.equal(payload.revision, 7);
  assert.equal(payload.title, 'Product Analyst Two');
  assert.deepEqual(payload.skills[0].learning_objectives, ['Joins', 'Window functions']);
  assert.deepEqual(payload.skills[0].prerequisites, ['Excel', 'Stats']);
  assert.deepEqual(payload.skills[0].resources, []);
  assert.equal('title' in formToPayload(form, 7), false);
});

test('roleToForm round trips through formToPayload', () => {
  const role = {
    title: 'X Role', domain: 'Data', description: 'Some role text here',
    skills: [{ name: 'SQL', category: 'Data', is_essential: false, learning_stage: 2, estimated_duration: '1 week',
      learning_objectives: ['a'], prerequisites: ['b'], resources: [{ title: 'T', url: 'https://x.dev', resource_type: 'Guide' }] }],
  };
  const payload = formToPayload(roleToForm(role), 1);
  assert.equal(payload.skills[0].is_essential, false);
  assert.equal(payload.skills[0].learning_stage, 2);
  assert.deepEqual(payload.skills[0].resources, role.skills[0].resources);
});

test('list helpers filter, count and move', () => {
  assert.deepEqual(filterRoles(ROLES, '', 'hidden').map((r) => r.title), ['Game Developer']);
  assert.deepEqual(filterRoles(ROLES, 'product', 'all').map((r) => r.title), ['Product Analyst']);
  assert.deepEqual(viewCounts(ROLES), { all: 3, visible: 2, hidden: 1, custom: 1 });
  assert.deepEqual(moveItem([1, 2, 3], 0, 1), [2, 1, 3]);
  assert.deepEqual(moveItem([1, 2, 3], 0, -1), [1, 2, 3]);
  assert.deepEqual(splitNames('a, A, ,b'), ['a', 'b']);
  assert.equal(isWebLink('https://example.com'), true);
  assert.equal(isWebLink('javascript:alert(1)'), false);
});

test('delete is blocked for built-in roles and roles students target', () => {
  assert.match(deleteBlockedReason(ROLES[0]), /Built-in/);
  assert.equal(deleteBlockedReason(ROLES[1]), '');
  assert.match(deleteBlockedReason({ ...ROLES[1], students: 2 }), /2 students target/);
});

test('apiErrorText reads string and validation details', () => {
  assert.equal(apiErrorText({ response: { data: { detail: 'Stale' } } }, 'x'), 'Stale');
  const err = { response: { data: { detail: [{ loc: ['body', 'skills', 0, 'name'], msg: 'Value error, Too long' }] } } };
  assert.equal(apiErrorText(err, 'x'), 'Skill 1, name: Too long');
  assert.equal(apiErrorText({}, 'fallback'), 'fallback');
});

test('pickerRoleTitles uses server roles, falls back, and keeps the saved role', () => {
  assert.deepEqual(pickerRoleTitles([{ title: 'A' }], 'B', ['Z']), ['A', 'B']);
  assert.deepEqual(pickerRoleTitles([], null, ['Z']), ['Z']);
  assert.deepEqual(pickerRoleTitles(null, 'Other', ['Z']), ['Z']);
});

test('admin career roles page is routed, in the nav and uses confirmations', () => {
  assert.match(read('src/App.jsx'), /path="career-roles" element={<AdminCareerRolesPage \/>}/);
  assert.match(read('src/routes/pageImports.js'), /AdminCareerRolesPage: \(\) => import\('..\/pages\/admin\/AdminCareerRolesPage'\)/);
  assert.match(read('src/layouts/AdminLayout/index.jsx'), /path: '\/admin\/career-roles'/);
  const page = read('src/pages/admin/AdminCareerRolesPage.jsx');
  assert.match(page, /useConfirmDialog/);
  for (const q of ['hideQuestion', 'resetQuestion', 'deleteQuestion', 'DISCARD_QUESTION']) assert.ok(page.includes(q), q);
  assert.doesNotMatch(page, /[–—]/);
});

test('student role picker reads roles from the server', () => {
  const page = read('src/pages/student/SkillIntelligencePage.jsx');
  assert.match(page, /pickerRoleTitles\(catalogRoles/);
  assert.match(page, /getTargetRoles\(\)/);
});
