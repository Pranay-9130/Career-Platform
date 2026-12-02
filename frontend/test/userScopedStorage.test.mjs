import test from 'node:test';
import assert from 'node:assert/strict';

import {
  PROJECT_DRAFT_KEY,
  SAVED_PROJECTS_KEY,
  clearUserScopedData,
  readSavedProjects,
  readScoped,
  scopedKey,
  writeSavedProjects,
  writeScoped,
} from '../src/utils/userScopedStorage.js';

const memoryStorage = () => {
  const data = new Map();
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key),
    has: (key) => data.has(key),
  };
};

test('keys are scoped to the user id, or guest when signed out', () => {
  assert.equal(scopedKey(PROJECT_DRAFT_KEY, 42), 'student_project_draft:42');
  assert.equal(scopedKey(SAVED_PROJECTS_KEY, null), 'student_saved_projects:guest');
  assert.equal(scopedKey(SAVED_PROJECTS_KEY, ''), 'student_saved_projects:guest');
});

test('one user cannot read another user draft', () => {
  const storage = memoryStorage();
  writeScoped(PROJECT_DRAFT_KEY, 'a', { title: 'Mine' }, storage);
  assert.deepEqual(readScoped(PROJECT_DRAFT_KEY, 'a', storage), { title: 'Mine' });
  assert.equal(readScoped(PROJECT_DRAFT_KEY, 'b', storage), null);
  assert.equal(readScoped(PROJECT_DRAFT_KEY, null, storage), null);
});

test('old unscoped keys are removed on first read', () => {
  const storage = memoryStorage();
  storage.setItem(PROJECT_DRAFT_KEY, JSON.stringify({ title: 'Old' }));
  storage.setItem(SAVED_PROJECTS_KEY, JSON.stringify(['old-slug']));

  assert.deepEqual(readSavedProjects(null, storage), []);
  assert.equal(storage.has(PROJECT_DRAFT_KEY), false);
  assert.equal(storage.has(SAVED_PROJECTS_KEY), false);
});

test('saved projects round trip and tolerate bad data', () => {
  const storage = memoryStorage();
  writeSavedProjects(['p1', 'p2'], null, storage);
  assert.deepEqual(readSavedProjects(null, storage), ['p1', 'p2']);
  assert.deepEqual(readSavedProjects('u1', storage), []);

  storage.setItem(scopedKey(SAVED_PROJECTS_KEY, null), '{"not":"a list"}');
  assert.deepEqual(readSavedProjects(null, storage), []);
  storage.setItem(scopedKey(SAVED_PROJECTS_KEY, null), 'broken');
  assert.deepEqual(readSavedProjects(null, storage), []);
});

test('logout clears only the signed-in user data', () => {
  const storage = memoryStorage();
  writeScoped(PROJECT_DRAFT_KEY, 'a', { title: 'A' }, storage);
  writeScoped(PROJECT_DRAFT_KEY, 'b', { title: 'B' }, storage);
  writeSavedProjects(['guest-slug'], null, storage);

  clearUserScopedData('a', storage);
  assert.equal(readScoped(PROJECT_DRAFT_KEY, 'a', storage), null);
  assert.deepEqual(readScoped(PROJECT_DRAFT_KEY, 'b', storage), { title: 'B' });
  assert.deepEqual(readSavedProjects(null, storage), ['guest-slug']);

  clearUserScopedData(null, storage);
  assert.deepEqual(readScoped(PROJECT_DRAFT_KEY, 'b', storage), { title: 'B' });
});
