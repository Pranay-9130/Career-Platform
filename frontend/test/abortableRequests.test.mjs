import test from 'node:test';
import assert from 'node:assert/strict';
import api, { clearApiCache } from '../src/services/api.js';
import { authStorage } from '../src/services/authStorage.js';

if (typeof globalThis.window === 'undefined') {
  const makeStorage = () => {
    const store = new Map();
    return {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
      clear: () => store.clear(),
    };
  };
  globalThis.localStorage = makeStorage();
  globalThis.sessionStorage = makeStorage();
  globalThis.window = {
    location: { hostname: 'localhost' },
    dispatchEvent: () => {},
    localStorage: globalThis.localStorage,
    sessionStorage: globalThis.sessionStorage,
  };
}

// Adapter that honors AbortSignal like the real XHR adapter.
const slowAdapter = (data) => (config) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => resolve({ status: 200, statusText: 'OK', headers: {}, config, data }),
      20
    );
    config.signal?.addEventListener('abort', () => {
      clearTimeout(timer);
      const err = new Error('canceled');
      err.name = 'CanceledError';
      err.code = 'ERR_CANCELED';
      reject(err);
    });
  });

test('aborting one caller does not cancel a second caller of the same GET', async () => {
  clearApiCache();
  authStorage.setToken('student-token-abort');
  api.defaults.adapter = slowAdapter([{ id: 'app-1' }]);

  // React StrictMode: the effect runs, is cleaned up (abort), then runs again.
  const first = new AbortController();
  const firstCall = api.get('/applications', { signal: first.signal });
  first.abort();
  const second = new AbortController();
  const secondCall = api.get('/applications', { signal: second.signal });

  await assert.rejects(firstCall);
  const response = await secondCall;
  assert.deepEqual(response.data, [{ id: 'app-1' }]);
});

test('GETs without a signal are still shared while in flight', async () => {
  clearApiCache();
  authStorage.setToken('student-token-share');
  let calls = 0;
  api.defaults.adapter = (config) => {
    calls += 1;
    return slowAdapter({ ok: true })(config);
  };

  const [a, b] = await Promise.all([api.get('/jobs/facets'), api.get('/jobs/facets')]);
  assert.equal(calls, 1);
  assert.deepEqual(a.data, b.data);
});
