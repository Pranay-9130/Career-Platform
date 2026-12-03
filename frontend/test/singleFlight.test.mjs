import test from 'node:test';
import assert from 'node:assert/strict';

import { createSingleFlight, isGuestBookmarked } from '../src/utils/singleFlight.js';

test('a second call while the first is running is ignored', async () => {
  const run = createSingleFlight();
  let calls = 0;
  let release;
  const action = () =>
    new Promise((resolve) => {
      calls += 1;
      release = () => resolve('done');
    });

  const first = run(action);
  assert.equal(run.isRunning(), true);
  const second = await run(action);
  assert.equal(second, undefined);
  assert.equal(calls, 1);

  release();
  assert.equal(await first, 'done');
  assert.equal(run.isRunning(), false);
});

test('the guard is released after a failure', async () => {
  const run = createSingleFlight();
  await assert.rejects(run(async () => { throw new Error('boom'); }), /boom/);
  assert.equal(run.isRunning(), false);
  assert.equal(await run(async () => 2), 2);
});

test('guest bookmark state matches slug or id', () => {
  assert.equal(isGuestBookmarked({ slug: 'a', id: 1 }, ['a']), true);
  assert.equal(isGuestBookmarked({ slug: 'a', id: 1 }, [1]), true);
  assert.equal(isGuestBookmarked({ slug: 'a', id: 1 }, ['b']), false);
  assert.equal(isGuestBookmarked(null, ['a']), false);
  assert.equal(isGuestBookmarked({ slug: 'a' }, null), false);
});
