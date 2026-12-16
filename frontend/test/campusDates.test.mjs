import test from 'node:test';
import assert from 'node:assert/strict';
import { formatDate } from '../src/utils/campus.js';

test('server times without a zone are read as UTC', () => {
  assert.equal(formatDate('2026-12-13T07:06:42.550'), formatDate('2026-12-13T07:06:42.550Z'));
  assert.equal(formatDate('2026-12-13T07:06:42+00:00'), formatDate('2026-12-13T07:06:42Z'));
  assert.equal(formatDate(''), '');
  assert.equal(formatDate('not a date'), '');
});
