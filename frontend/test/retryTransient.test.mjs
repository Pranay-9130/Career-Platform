import test from 'node:test';
import assert from 'node:assert/strict';

import { retryTransient } from '../src/utils/retryTransient.js';

const noSleep = () => Promise.resolve();

test('retries temporary failures until the server answers', async () => {
  let calls = 0;
  const result = await retryTransient(async () => {
    calls += 1;
    if (calls < 3) throw Object.assign(new Error('503'), { response: { status: 503 } });
    return 'ok';
  }, { delays: [10, 10], isFinal: () => false, sleep: noSleep });
  assert.equal(result, 'ok');
  assert.equal(calls, 3);
});

test('stops at once on a final error such as a rejected session', async () => {
  let calls = 0;
  await assert.rejects(
    retryTransient(async () => {
      calls += 1;
      throw Object.assign(new Error('401'), { response: { status: 401 } });
    }, { delays: [10, 10], isFinal: (e) => e.response?.status === 401, sleep: noSleep }),
  );
  assert.equal(calls, 1);
});

test('gives up after the last delay and rethrows the last error', async () => {
  let calls = 0;
  await assert.rejects(
    retryTransient(async () => {
      calls += 1;
      throw new Error(`fail ${calls}`);
    }, { delays: [10], isFinal: () => false, sleep: noSleep }),
    /fail 2/,
  );
  assert.equal(calls, 2);
});
