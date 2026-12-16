import test from 'node:test';
import assert from 'node:assert/strict';
import { api } from './support/serviceHarness.mjs';

const { waitForApi, isColdStartError, resetApiWarmup } = await import('../src/services/apiWarmup.js');

function scriptedAdapter(answers) {
  const calls = [];
  api.defaults.adapter = async (config) => {
    calls.push(config.url);
    const next = answers.shift() ?? 200;
    if (next === 'timeout') {
      const error = new Error('timeout of 25000ms exceeded');
      error.code = 'ECONNABORTED';
      error.config = config;
      throw error;
    }
    if (next !== 200) {
      const error = new Error(`Request failed with status code ${next}`);
      error.config = config;
      error.response = { status: next, data: {}, headers: {}, config };
      throw error;
    }
    return { status: 200, statusText: 'OK', headers: {}, config, data: { status: 'healthy' } };
  };
  return calls;
}

const noSleep = async () => {};

test('waitForApi resolves true when the health check answers', async () => {
  resetApiWarmup();
  const calls = scriptedAdapter([200]);
  assert.equal(await waitForApi({ sleep: noSleep }), true);
  assert.deepEqual(calls, ['/health']);
});

test('waitForApi keeps asking while the server boots, then resolves', async () => {
  resetApiWarmup();
  const calls = scriptedAdapter(['timeout', 503, 502, 200]);
  assert.equal(await waitForApi({ sleep: noSleep }), true);
  assert.equal(calls.length, 4);
});

test('waitForApi shares one check between callers and skips it while the server is known awake', async () => {
  resetApiWarmup();
  const calls = scriptedAdapter([200]);
  const [a, b] = await Promise.all([waitForApi({ sleep: noSleep }), waitForApi({ sleep: noSleep })]);
  assert.equal(a && b, true);
  assert.equal(await waitForApi({ sleep: noSleep }), true);
  assert.equal(calls.length, 1);
});

test('waitForApi gives up after the deadline and resolves false', async () => {
  resetApiWarmup();
  scriptedAdapter(Array(50).fill(503));
  let now = 0;
  const result = await waitForApi({ sleep: async (ms) => { now += ms; }, now: () => now, deadlineMs: 10000 });
  assert.equal(result, false);
});

test('isColdStartError matches timeouts, lost connections and gateway errors only', () => {
  assert.equal(isColdStartError({ code: 'ECONNABORTED' }), true);
  assert.equal(isColdStartError({ message: 'Network Error' }), true);
  assert.equal(isColdStartError({ response: { status: 502 } }), true);
  assert.equal(isColdStartError({ response: { status: 503 } }), true);
  assert.equal(isColdStartError({ response: { status: 504 } }), true);
  assert.equal(isColdStartError({ response: { status: 401 } }), false);
  assert.equal(isColdStartError({ response: { status: 422 } }), false);
  assert.equal(isColdStartError({ response: { status: 429 } }), false);
});

test('the app starts waking the API as soon as it loads', async () => {
  const { readFileSync } = await import('node:fs');
  const main = readFileSync(new URL('../src/main.jsx', import.meta.url), 'utf8');
  assert.match(main, /import \{ warmUpApi \} from '@\/services\/apiWarmup';/);
  assert.match(main, /warmUpApi\(\);/);
});
