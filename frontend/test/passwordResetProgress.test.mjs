import test from 'node:test';
import assert from 'node:assert/strict';

import {
  FORGOT_PASSWORD_PROGRESS_KEY,
  PROGRESS_MAX_AGE_MS,
  RESET_LINK_KEY,
  clearForgotPasswordProgress,
  clearResetLinkParams,
  loadForgotPasswordProgress,
  resolveResetLinkParams,
  saveForgotPasswordProgress,
} from '../src/utils/passwordResetProgress.js';
import { describeAuthRequestError } from '../src/services/authErrors.js';

const memoryStorage = () => {
  const data = new Map();
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key),
    has: (key) => data.has(key),
  };
};

test('forgot-password progress survives a reload on the code step', () => {
  const storage = memoryStorage();
  const now = 1_000_000;
  saveForgotPasswordProgress({ step: 2, email: 'a@b.co', cooldownUntil: now + 45_000 }, storage, now);

  const restored = loadForgotPasswordProgress(storage, now + 5_000);
  assert.deepEqual(restored, { step: 2, email: 'a@b.co', resetToken: '', cooldown: 40 });
});

test('step 3 needs a reset token, otherwise it falls back to the code step', () => {
  const storage = memoryStorage();
  saveForgotPasswordProgress({ step: 3, email: 'a@b.co', resetToken: 'tok' }, storage, 0);
  assert.equal(loadForgotPasswordProgress(storage, 1).step, 3);
  assert.equal(loadForgotPasswordProgress(storage, 1).resetToken, 'tok');

  storage.setItem(
    FORGOT_PASSWORD_PROGRESS_KEY,
    JSON.stringify({ step: 3, email: 'a@b.co', resetToken: '', savedAt: 0 }),
  );
  assert.equal(loadForgotPasswordProgress(storage, 1).step, 2);
});

test('stale, broken or cleared progress starts over at step 1', () => {
  const storage = memoryStorage();
  saveForgotPasswordProgress({ step: 2, email: 'a@b.co' }, storage, 0);
  assert.equal(loadForgotPasswordProgress(storage, PROGRESS_MAX_AGE_MS + 1).step, 1);
  assert.equal(storage.has(FORGOT_PASSWORD_PROGRESS_KEY), false);

  storage.setItem(FORGOT_PASSWORD_PROGRESS_KEY, '{not json');
  assert.equal(loadForgotPasswordProgress(storage, 0).step, 1);

  saveForgotPasswordProgress({ step: 2, email: 'a@b.co' }, storage, 0);
  clearForgotPasswordProgress(storage);
  assert.equal(storage.has(FORGOT_PASSWORD_PROGRESS_KEY), false);
  assert.equal(loadForgotPasswordProgress(null, 0).step, 1);
});

test('reset link params are moved out of the URL and kept for reloads', () => {
  const storage = memoryStorage();
  const first = resolveResetLinkParams('?token=abc&email=a%40b.co&ref=mail', storage);
  assert.deepEqual(first, { token: 'abc', email: 'a@b.co', cleanSearch: '?ref=mail' });
  assert.equal(storage.has(RESET_LINK_KEY), true);

  const afterReload = resolveResetLinkParams('', storage);
  assert.deepEqual(afterReload, { token: 'abc', email: 'a@b.co', cleanSearch: null });

  clearResetLinkParams(storage);
  assert.deepEqual(resolveResetLinkParams('', storage), { token: '', email: '', cleanSearch: null });
  assert.equal(resolveResetLinkParams('?token=x&email=y', storage).cleanSearch, '');
});

test('auth request errors explain outages instead of a generic message', () => {
  const fallback = 'Fallback.';
  assert.match(describeAuthRequestError({ response: { status: 502 } }, fallback), /temporarily unavailable/);
  assert.match(describeAuthRequestError({ response: { status: 503 } }, fallback), /temporarily unavailable/);
  assert.match(describeAuthRequestError({ code: 'ECONNABORTED' }, fallback), /longer than expected/);
  assert.match(describeAuthRequestError({ code: 'ERR_NETWORK' }, fallback), /Could not reach/);
  assert.match(describeAuthRequestError({ response: { status: 429 } }, fallback), /Too many requests/);
  assert.equal(
    describeAuthRequestError({ response: { status: 429, data: { detail: 'Wait 30s.' } } }, fallback),
    'Wait 30s.',
  );
  assert.equal(
    describeAuthRequestError({ response: { status: 400, data: { detail: 'Bad code.' } } }, fallback),
    'Bad code.',
  );
  assert.equal(describeAuthRequestError({ response: { status: 404, data: {} } }, fallback), fallback);
});
