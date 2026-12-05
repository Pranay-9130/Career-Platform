import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { recordRequests, loadService } from './support/serviceHarness.mjs';
import { validatePasswordChange } from '../src/utils/passwordChange.js';

const { authService } = await loadService('authService.js');
const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('changePassword posts both passwords to /auth/change-password', async () => {
  const calls = recordRequests(() => ({ success: true, message: 'Your password has been changed.' }));
  const result = await authService.changePassword({ current_password: 'old-pass-1', new_password: 'new-pass-22' });
  assert.equal(result.success, true);
  assert.deepEqual(
    calls.map((c) => [c.method, c.url, c.data]),
    [['post', '/auth/change-password', { current_password: 'old-pass-1', new_password: 'new-pass-22' }]]
  );
});

test('password change form checks match the backend rules', () => {
  const ok = { current: 'old-pass-1', next: 'new-pass-22', confirm: 'new-pass-22' };
  assert.equal(validatePasswordChange(ok), null);
  assert.match(validatePasswordChange({ ...ok, current: '' }), /current password/);
  assert.match(validatePasswordChange({ ...ok, next: 'short', confirm: 'short' }), /at least 8/);
  assert.match(validatePasswordChange({ ...ok, next: 'x'.repeat(129), confirm: 'x'.repeat(129) }), /128/);
  assert.match(validatePasswordChange({ ...ok, next: 'old-pass-1', confirm: 'old-pass-1' }), /different/);
  assert.match(validatePasswordChange({ ...ok, confirm: 'new-pass-23' }), /do not match/);
});

test('profile page shows the change password card', () => {
  const page = fs.readFileSync(path.join(projectRoot, 'src', 'pages', 'student', 'ProfilePage.jsx'), 'utf-8');
  assert.match(page, /<ChangePasswordCard \/>/);
  const card = fs.readFileSync(path.join(projectRoot, 'src', 'components', 'auth', 'ChangePasswordCard.jsx'), 'utf-8');
  assert.match(card, /autoComplete="current-password"/);
  assert.match(card, /authService\.changePassword/);
});
