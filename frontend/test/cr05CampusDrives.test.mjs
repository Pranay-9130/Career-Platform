import test from 'node:test';
import assert from 'node:assert/strict';
import { DRIVE_WIZARD_STEPS, drivePayload, EMPTY_CRITERIA, validateDrivePublish } from '../src/utils/campus.js';

test('DRIVE_WIZARD_STEPS defines 6 steps in required order', () => {
  assert.equal(DRIVE_WIZARD_STEPS.length, 6);
  assert.deepEqual(DRIVE_WIZARD_STEPS.map((s) => s.label), [
    'Company & role',
    'Eligibility',
    'Schedule & rounds',
    'Registration',
    'Shortlist preview',
    'Review & publish',
  ]);
});

test('validateDrivePublish catches missing fields, date order, and external URL', () => {
  const errors = validateDrivePublish({
    title: '',
    company_name: 'Acme',
    registration_open_at: '2026-12-25T10:00',
    deadline: '2026-12-24T10:00',
    registration_method: 'external',
    external_registration_url: '',
  });
  assert.ok(errors.includes('Role title is required.'));
  assert.ok(errors.includes('Registration open date must be before registration deadline.'));
  assert.ok(errors.includes('External registration URL is required for external registration.'));
});

test('drivePayload preserves new CR-05 fields when provided', () => {
  const payload = drivePayload(
    {
      title: 'SDE 1',
      company_name: 'Acme',
      job_type: 'Full-time',
      location: 'Remote',
      compensation: '10 LPA',
      description: 'Build APIs',
      deadline: '',
      recruiter_contact: 'hr@acme.com',
      employment_type: 'full_time',
      drive_type: 'on_campus',
      work_mode: 'remote',
      vacancies: '5',
      rounds: [{ name: 'Online Test', kind: 'assessment', venue_or_link: 'Lab 1' }, { name: '' }],
      registration_method: 'aspirepath',
    },
    EMPTY_CRITERIA,
  );
  assert.equal(payload.recruiter_contact, 'hr@acme.com');
  assert.equal(payload.vacancies, 5);
  assert.equal(payload.rounds.length, 1);
});
