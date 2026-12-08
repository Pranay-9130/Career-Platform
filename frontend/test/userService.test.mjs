import test from 'node:test';
import assert from 'node:assert/strict';
import { recordRequests, loadService } from './support/serviceHarness.mjs';

const { userService } = await loadService('userService.js');
const { dashboardService } = await loadService('dashboardService.js');

test('profile reads and updates go to /users/me', async () => {
  const calls = recordRequests(() => ({ username: 'asha' }));
  assert.deepEqual(await userService.getProfile(), { username: 'asha' });
  await userService.updateProfile({ headline: 'Backend intern' });
  assert.deepEqual(
    calls.map((c) => [c.method, c.url, c.data]),
    [
      ['get', '/users/me', undefined],
      ['put', '/users/me', { headline: 'Backend intern' }],
    ]
  );
});

test('public profile is looked up by username', async () => {
  const calls = recordRequests(() => ({ username: 'asha_k' }));
  await userService.getPublicProfile('asha_k');
  assert.equal(calls[0].url, '/users/asha_k');
});

test('dashboard summary passes request options through', async () => {
  const calls = recordRequests(() => ({ projects: 2 }));
  const controller = new AbortController();
  const summary = await dashboardService.getSummary({ signal: controller.signal });
  assert.deepEqual(summary, { projects: 2 });
  assert.equal(calls[0].url, '/users/dashboard-summary');
  assert.equal(calls[0].signal, controller.signal);
});
