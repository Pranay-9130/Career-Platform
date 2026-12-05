import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { recordRequests, loadService } from './support/serviceHarness.mjs';
import {
  deleteAccountPayload,
  formatDeletionDate,
  markDeletionCancelled,
  markDeletionScheduled,
  clearDeletionCancelled,
  clearDeletionScheduled,
  peekDeletionCancelled,
  peekDeletionScheduled,
  validateDeleteAccount,
} from '../src/utils/accountDeletion.js';

const { authService } = await loadService('authService.js');
const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function memoryStorage() {
  const data = new Map();
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k),
  };
}

test('deleteAccount posts the confirmation to /auth/delete-account', async () => {
  const calls = recordRequests(() => ({ success: true, purge_after: '2027-01-04T10:00:00+00:00' }));
  const result = await authService.deleteAccount({ password: 'my-pass-1' });
  assert.equal(result.success, true);
  assert.deepEqual(
    calls.map((c) => [c.method, c.url, c.data]),
    [['post', '/auth/delete-account', { password: 'my-pass-1' }]]
  );
});

test('delete form needs the secret and the typed word', () => {
  assert.match(validateDeleteAccount({ secret: '', typed: 'DELETE' }), /password/);
  assert.match(validateDeleteAccount({ useEmail: true, secret: ' ', typed: 'DELETE' }), /email/);
  assert.match(validateDeleteAccount({ secret: 'pw', typed: 'delet' }), /Type DELETE/);
  assert.equal(validateDeleteAccount({ secret: 'pw', typed: ' delete ' }), null);
});

test('payload sends a password or, for Google accounts, the email', () => {
  assert.deepEqual(deleteAccountPayload({ secret: ' pw ' }), { password: ' pw ' });
  assert.deepEqual(deleteAccountPayload({ useEmail: true, secret: ' a@example.com ' }), { confirm_email: 'a@example.com' });
});

test('deletion date is readable and bad input gives an empty string', () => {
  assert.match(formatDeletionDate('2027-01-04T10:00:00+00:00'), /2027/);
  assert.equal(formatDeletionDate('not a date'), '');
});

test('cancelled notice stays readable until cleared', () => {
  const storage = memoryStorage();
  assert.equal(peekDeletionCancelled(storage), false);
  markDeletionCancelled(storage);
  assert.equal(peekDeletionCancelled(storage), true);
  assert.equal(peekDeletionCancelled(storage), true);
  clearDeletionCancelled(storage);
  assert.equal(peekDeletionCancelled(storage), false);
});

test('scheduled notice carries the date until cleared', () => {
  const storage = memoryStorage();
  assert.equal(peekDeletionScheduled(storage), null);
  markDeletionScheduled('4 January 2027', storage);
  assert.match(peekDeletionScheduled(storage), /deleted on 4 January 2027/);
  clearDeletionScheduled(storage);
  assert.equal(peekDeletionScheduled(storage), null);
  markDeletionScheduled('', storage);
  assert.match(peekDeletionScheduled(storage), /in 30 days/);
});

test('profile shows the delete card and login records a cancelled deletion', () => {
  const read = (...p) => fs.readFileSync(path.join(projectRoot, 'src', ...p), 'utf-8');
  assert.match(read('pages', 'student', 'ProfilePage.jsx'), /<DeleteAccountCard \/>/);
  assert.match(read('components', 'auth', 'DeleteAccountCard.jsx'), /authService\.deleteAccount/);
  assert.match(read('pages', 'auth', 'LoginPage.jsx'), /deletion_cancelled\) markDeletionCancelled\(\)/);
  assert.match(read('layouts', 'StudentLayout', 'index.jsx'), /peekDeletionCancelled\(\)/);
});
