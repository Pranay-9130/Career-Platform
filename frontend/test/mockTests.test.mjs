import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMockTestPayload, studentResultLabel } from '../src/utils/mockTests.js';

test('buildMockTestPayload parses standalone cohort audience', () => {
  const payload = buildMockTestPayload({
    title: 'DSA Mock 1',
    description: 'Arrays and trees',
    instructions: 'Bring ID',
    mode: 'offline',
    duration_minutes: '90',
    venue_or_link: 'Hall 2',
    max_score: '100',
    pass_score: '40',
    audience_kind: 'cohort',
    branches: 'CSE, IT',
    batches: '2026, 2027',
    sections: 'A',
  });
  assert.equal(payload.drive_id, null);
  assert.equal(payload.duration_minutes, 90);
  assert.deepEqual(payload.audience, {
    kind: 'cohort',
    branches: ['CSE', 'IT'],
    batches: [2026, 2027],
    sections: ['A'],
  });
});

test('studentResultLabel hides unpublished scores and formats published ones', () => {
  assert.equal(studentResultLabel(null), 'Not accepted');
  assert.equal(studentResultLabel({ status: 'accepted', result_state: 'draft', score: null }), 'Result pending');
  assert.equal(
    studentResultLabel({ status: 'attended', result_state: 'published', score: 74, max_score: 100, percentage: 74 }),
    '74 / 100 (74%)',
  );
  assert.equal(studentResultLabel({ status: 'absent', result_state: 'published' }), 'Absent');
});
