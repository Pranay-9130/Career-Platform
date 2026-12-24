import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  editedEssentialVerifiedFields,
  essentialPayload,
  profileModeFromQuery,
  profileStatusView,
  validateEssential,
} from '../src/utils/placementProfile.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('essentialPayload trims text and keeps 0 backlogs as 0', () => {
  const payload = essentialPayload({
    full_name: ' Asha ',
    phone: ' +91 98765 43210 ',
    degree: 'B.Tech',
    branch: 'CSE',
    graduation_year: '2027',
    cgpa: '8.4',
    cgpa_scale: '10',
    active_backlogs: '0',
    current_city: 'Hyderabad',
  });
  assert.deepEqual(payload, {
    full_name: 'Asha',
    phone: '+91 98765 43210',
    degree: 'B.Tech',
    branch: 'CSE',
    graduation_year: 2027,
    cgpa: 8.4,
    cgpa_scale: '10',
    active_backlogs: 0,
  });
});

test('validateEssential allows drafts and requires core fields on submit', () => {
  assert.deepEqual(validateEssential({ phone: '+91 98765 43210' }, { submit: false }), {});
  const errs = validateEssential({}, { submit: true });
  for (const field of ['full_name', 'phone', 'degree', 'branch', 'graduation_year', 'cgpa', 'active_backlogs']) {
    assert.ok(errs[field], `expected error for ${field}`);
  }
  const ok = validateEssential({
    full_name: 'Asha',
    phone: '+91 98765 43210',
    degree: 'B.Tech',
    branch: 'CSE',
    graduation_year: '2027',
    cgpa: '8.4',
    cgpa_scale: '10',
    active_backlogs: '0',
  }, { submit: true });
  assert.deepEqual(ok, {});
  assert.ok(validateEssential({ cgpa: '12', cgpa_scale: '10' }, { submit: false }).cgpa);
});

test('editedEssentialVerifiedFields detects only modified verified fields', () => {
  const values = { degree: 'B.Tech', cgpa: 8.1, cgpa_scale: '10', phone: '9876543210' };
  const verification = { degree: 'verified', cgpa: 'verified', cgpa_scale: 'verified' };
  const form = { ...values, cgpa: '8.6', phone: '9876543211' };
  assert.deepEqual(editedEssentialVerifiedFields(form, values, verification), ['cgpa']);
});

test('profileModeFromQuery defaults to essential and honors advanced or step params', () => {
  assert.equal(profileModeFromQuery(''), 'essential');
  assert.equal(profileModeFromQuery('?mode=essential'), 'essential');
  assert.equal(profileModeFromQuery('?mode=advanced'), 'advanced');
  assert.equal(profileModeFromQuery('?step=3'), 'advanced');
  assert.equal(profileModeFromQuery('?mode=advanced&step=5'), 'advanced');
});

test('profileStatusView keeps essential, full, and verification states separate', () => {
  const pending = profileStatusView({
    essential_complete: false,
    essential_percent: 43,
    complete: false,
    placement_percent: 17,
    verification_status: 'none',
    essential_missing: [{ field: 'cgpa', label: 'CGPA' }],
  });
  assert.equal(pending.label, 'Essential Profile Pending');
  assert.equal(pending.action, 'Complete Essential Profile');
  assert.equal(pending.percent, 43);

  const essentialOnly = profileStatusView({
    essential_complete: true,
    essential_percent: 100,
    complete: false,
    placement_percent: 44,
    verification_status: 'self_reported',
    missing: [{ field: 'tenth_score', label: '10th score', step: 3 }],
  });
  assert.equal(essentialOnly.label, 'Essential Profile Completed');
  assert.equal(essentialOnly.verificationLabel, 'Pending faculty verification');
  assert.equal(essentialOnly.to, '/placement-profile?mode=advanced&step=3');

  const full = profileStatusView({
    essential_complete: true,
    essential_percent: 100,
    complete: true,
    placement_percent: 100,
    verification_status: 'verified',
    missing: [],
  });
  assert.equal(full.label, 'Full Profile Completed');
  assert.equal(full.verificationLabel, 'Verified by faculty');
});

test('MyCollegePage pending approval screen renders required onboarding copy and states', () => {
  const page = read('src/pages/student/MyCollegePage.jsx');
  assert.match(page, /Complete your Placement Profile/);
  assert.match(page, /While your college verification is in progress, please complete your Placement Profile to be ready for upcoming campus placement drives, mock tests and mock interviews\./);
  assert.match(page, /Your Essential Placement Profile is completed\. You will receive a notification once your college linking request is approved\./);
  assert.match(page, /Complete Advanced Profile/);
});

test('PlacementProfilePage removes horizontal step scroll and exposes all required actions', () => {
  const page = read('src/pages/student/PlacementProfilePage.jsx');
  assert.doesNotMatch(page, /overflow-x-auto/);
  assert.match(page, /Save and finish later/);
  assert.match(page, /Submit Essential Profile/);
  assert.match(page, /Complete Advanced Profile/);
  assert.match(page, /TWELFTH_ROUTES/);
  assert.match(page, /Sufficient for college linking/i);
  assert.match(page, /Required for campus drive shortlisting/i);
});

test('CampusPlacementsPage links directly to missing drive fields and mock test essential requirement', () => {
  const page = read('src/pages/student/CampusPlacementsPage.jsx');
  assert.match(page, /Complete only these missing details/);
  assert.match(page, /essential_profile_complete === false/);
  assert.match(page, /Complete Essential Profile/);
  assert.match(page, /advanced_profile_complete === false/);
  assert.match(page, /shortlisted for campus drives/i);
});

test('PlacementStudentsPage displays membership, essential, advanced and verification columns', () => {
  const page = read('src/pages/placement/PlacementStudentsPage.jsx');
  assert.match(page, />Membership</);
  assert.match(page, />Essential</);
  assert.match(page, />Advanced</);
  assert.match(page, />Verification</);
  assert.match(page, /essential_pending/);
  assert.match(page, /essential_completed/);
  assert.match(page, /full_completed/);
});
