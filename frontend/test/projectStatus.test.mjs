import test from 'node:test';
import assert from 'node:assert/strict';

import { ownerFeedback, projectStatusMeta } from '../src/utils/projectStatus.js';

test('rejected and changes requested are not shown as drafts', () => {
  assert.equal(projectStatusMeta('Rejected').label, 'Rejected');
  assert.equal(projectStatusMeta('Rejected').tab, 'needs_changes');
  assert.equal(projectStatusMeta('Changes Requested').tab, 'needs_changes');
  assert.equal(projectStatusMeta('Submitted').label, 'Under review');
  assert.equal(projectStatusMeta('Draft').tab, 'draft');
});

test('owners see the reviewer reason only when they must act', () => {
  assert.equal(ownerFeedback({ status: 'Rejected', reviewer_notes: 'Repo is private.' }), 'Repo is private.');
  assert.match(ownerFeedback({ status: 'Changes Requested', reviewer_notes: '' }), /submit it again/);
  assert.equal(ownerFeedback({ status: 'Published', reviewer_notes: 'Approved.' }), null);
});
