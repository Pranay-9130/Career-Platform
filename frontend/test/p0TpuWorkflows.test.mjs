import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBulkMembershipPayload,
  buildBulkProfilePayload,
  buildRosterFilterParams,
  formatBulkSummary,
} from '../src/utils/p0TpuWorkflows.js';

test('buildRosterFilterParams omits empty values and parses graduation year', () => {
  const params = buildRosterFilterParams({
    q: ' 21AU ',
    degree: 'B.Tech',
    branch: '',
    section: 'A',
    graduationYear: '2027',
    claimStatus: 'unclaimed',
    limit: 50,
    offset: 100,
  });
  assert.deepEqual(params, {
    limit: 50,
    offset: 100,
    q: '21AU',
    degree: 'B.Tech',
    section: 'A',
    graduation_year: 2027,
    claim_status: 'unclaimed',
  });
});

test('buildBulkProfilePayload attaches expected_state tokens and trims reason', () => {
  const rows = [
    { user_id: 'u1', state_token: 'self_reported:finished:t1' },
    { user_id: 'u2', state_token: 'self_reported:in_progress:t2' },
  ];
  const payload = buildBulkProfilePayload({
    selectedIds: new Set(['u1', 'u2']),
    rows,
    action: 'return_for_correction',
    attestation: true,
    reason: '  Fix CGPA scale  ',
  });
  assert.equal(payload.attestation, false);
  assert.equal(payload.reason, 'Fix CGPA scale');
  assert.deepEqual(payload.items, [
    { user_id: 'u1', expected_state: 'self_reported:finished:t1' },
    { user_id: 'u2', expected_state: 'self_reported:in_progress:t2' },
  ]);
});

test('buildBulkMembershipPayload attaches expected_state and attestation for approve', () => {
  const rows = [{ id: 'm1', state_token: 'pending_approval:R1:a@b.edu:t1' }];
  const payload = buildBulkMembershipPayload({
    selectedIds: new Set(['m1']),
    rows,
    action: 'approve',
    attestation: true,
    reason: 'ignored',
  });
  assert.equal(payload.attestation, true);
  assert.equal(payload.reason, null);
  assert.deepEqual(payload.items, [{ membership_id: 'm1', expected_state: 'pending_approval:R1:a@b.edu:t1' }]);
});

test('formatBulkSummary formats all four outcome buckets', () => {
  assert.equal(
    formatBulkSummary({ approved: [1, 2], skipped: [3], conflicting: [], failed: [4] }),
    'Approved/updated: 2, Skipped: 1, Conflicting: 0, Failed: 1',
  );
});
