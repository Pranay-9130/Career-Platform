import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  STEP_FIELDS,
  addTag,
  completionPrompt,
  editedVerifiedFields,
  formFromValues,
  stepFromQuery,
  stepPayload,
  toNumberOrNull,
  validateStep,
} from '../src/utils/placementProfile.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('step fields match the backend so a step never sends another step\'s data', () => {
  const service = read('../backend/app/services/placement_profile.py');
  for (const [step, fields] of Object.entries(STEP_FIELDS)) {
    for (const field of fields) assert.match(service, new RegExp(`"${field}"`), `${field} (step ${step})`);
  }
});

test('null stays empty and 0 stays 0', () => {
  const form = formFromValues({ active_backlogs: 0, cgpa: null, has_experience: false });
  assert.equal(form.active_backlogs, '0');
  assert.equal(form.cgpa, '');
  assert.equal(form.has_experience, false);
  assert.equal(formFromValues({}).has_experience, null);
  const payload = stepPayload(4, { active_backlogs: '0', historical_backlogs: '', education_gap_months: ' 6 ' });
  assert.deepEqual(payload, { active_backlogs: 0, historical_backlogs: null, education_gap_months: 6 });
  assert.equal(toNumberOrNull(''), null);
  assert.ok(Number.isNaN(toNumberOrNull('abc')));
});

test('stepPayload trims text and turns empty text into null', () => {
  assert.deepEqual(stepPayload(1, { full_name: ' Ravi ', phone: '', current_city: 'Pune' }), {
    full_name: 'Ravi', phone: null, current_city: 'Pune',
  });
});

test('resume details survive the experience step and older profiles stay editable', () => {
  assert.deepEqual(formFromValues({}).resume_details, {});
  const details = { projects: ['Weather dashboard'], certifications: ['Cloud Fundamentals'] };
  const form = formFromValues({ resume_details: details, has_experience: false });
  assert.deepEqual(stepPayload(6, form), { has_experience: false, resume_details: details });
  form.resume_details.projects.push('New project');
  assert.deepEqual(details.projects, ['Weather dashboard']);
});

test('validateStep mirrors the backend rules', () => {
  assert.equal(validateStep(1, { full_name: ' ' }).full_name, 'Enter your full name.');
  assert.ok(validateStep(1, { full_name: 'Ravi', phone: 'call me' }).phone);
  assert.deepEqual(validateStep(1, { full_name: 'Ravi', phone: '+91 98765 43210' }), {});
  assert.ok(validateStep(3, { cgpa: '11', cgpa_scale: '10' }).cgpa);
  assert.equal(validateStep(3, { cgpa: '8' }).cgpa_scale, 'Choose the scale.');
  assert.deepEqual(validateStep(3, { cgpa: '8.2', cgpa_scale: '10', twelfth_route: 'not_applicable', twelfth_score: '500' }), {});
  assert.ok(validateStep(3, { twelfth_route: 'diploma', diploma_score: '120', diploma_scale: 'percent' }).diploma_score);
  assert.ok(validateStep(4, { active_backlogs: '1.5' }).active_backlogs);
  assert.ok(validateStep(4, { active_backlogs: '3', historical_backlogs: '1' }).historical_backlogs);
  assert.deepEqual(validateStep(4, { active_backlogs: '0', historical_backlogs: '0', education_gap_months: '0' }), {});
  assert.ok(validateStep(2, { graduation_year: '1990' }).graduation_year);
  // Empty is fine: the student can save and finish later.
  assert.deepEqual(validateStep(3, {}), {});
});

test('addTag ignores duplicates and blanks', () => {
  assert.deepEqual(addTag(['Python'], ' python '), ['Python']);
  assert.deepEqual(addTag(['Python'], '  '), ['Python']);
  assert.deepEqual(addTag(['Python'], 'SQL'), ['Python', 'SQL']);
  assert.deepEqual(addTag(['a'], 'b', 1), ['a']);
});

test('editedVerifiedFields only lists verified fields that changed', () => {
  const values = { cgpa: 8.1, cgpa_scale: '10', tenth_score: 90 };
  const verification = { cgpa: 'verified', cgpa_scale: 'verified', tenth_score: 'self_reported' };
  const form = { ...formFromValues(values), cgpa: '8.6', tenth_score: '95' };
  assert.deepEqual(editedVerifiedFields(3, form, values, verification), ['cgpa']);
  assert.deepEqual(editedVerifiedFields(3, formFromValues(values), values, verification), []);
});

test('completionPrompt sends the student to the first missing step', () => {
  assert.equal(completionPrompt(null), null);
  assert.equal(completionPrompt({ complete: true }), null);
  const prompt = completionPrompt({
    complete: false, placement_percent: 40, started: true, wizard_step: 5,
    missing: [{ field: 'tenth_score', label: '10th score', step: 3 }],
  });
  assert.deepEqual(prompt, {
    percent: 40, action: 'Continue your placement profile', next: 'Next: 10th score', to: '/placement-profile?step=3',
  });
  assert.equal(completionPrompt({ complete: false, missing: [], started: false }).action, 'Start your placement profile');
});

test('stepFromQuery accepts only real steps', () => {
  assert.equal(stepFromQuery('?step=3'), 3);
  assert.equal(stepFromQuery('?step=9', 2), 2);
  assert.equal(stepFromQuery('?step=abc', 1), 1);
  assert.equal(stepFromQuery('', 4), 4);
});

test('wizard page, route, nav and dashboard card are wired', () => {
  assert.match(read('src/App.jsx'), /path="\/placement-profile"/);
  assert.match(read('src/routes/pageImports.js'), /PlacementProfilePage/);
  assert.match(read('src/constants/navigation.js'), /'\/placement-profile'/);
  const page = read('src/pages/student/PlacementProfilePage.jsx');
  assert.match(page, /Save and finish later/);
  assert.match(page, /Not applicable|TWELFTH_ROUTES/);
  assert.match(read('src/pages/student/DashboardPage.jsx'), /PlacementProfileCard/);
});

test('profile offers standard degree and branch names and a percentage CGPA scale', async () => {
  const mod = await import('../src/utils/placementProfile.js');
  assert.ok(mod.DEGREE_OPTIONS.includes('B.Tech'));
  assert.ok(mod.BRANCH_OPTIONS.includes('CSE'));
  assert.ok(mod.CGPA_SCALES.some((s) => s.value === 'percent'));
  assert.equal(mod.validateStep(3, { cgpa: '72', cgpa_scale: 'percent' }).cgpa, undefined);
});
