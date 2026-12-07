import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DIFFICULTIES, moveItem } from '../src/utils/placementAdmin.js';

test('moveItem moves within bounds and returns the same list otherwise', () => {
  const list = ['a', 'b', 'c'];
  assert.deepEqual(moveItem(list, 0, 1), ['b', 'a', 'c']);
  assert.deepEqual(moveItem(list, 2, -2), ['c', 'a', 'b']);
  assert.equal(moveItem(list, 0, -1), list);
  assert.equal(moveItem(list, 2, 1), list);
  assert.deepEqual(list, ['a', 'b', 'c']);
});

test('difficulties match the backend values', () => {
  assert.deepEqual(DIFFICULTIES, ['Beginner', 'Intermediate', 'Advanced']);
});

test('admin prep page has reorder, difficulty and usage', () => {
  const src = readFileSync(new URL('../src/pages/admin/AdminPlacementPrepPage.jsx', import.meta.url), 'utf8');
  assert.match(src, /adminReorderRoles|reorderRoles/);
  assert.match(src, /reorderTopics/);
  assert.match(src, /upload-difficulty/);
  assert.match(src, /edit-difficulty/);
  assert.match(src, /<PrepUsagePanel \/>/);
});
