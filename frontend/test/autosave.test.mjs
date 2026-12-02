import test from 'node:test';
import assert from 'node:assert/strict';

import { createAutosave, saveStatusLabel } from '../src/utils/autosave.js';

function fakeTimers() {
  const timers = new Map();
  let next = 1;
  return {
    setTimer(fn) {
      const id = next++;
      timers.set(id, fn);
      return id;
    },
    clearTimer(id) {
      timers.delete(id);
    },
    fire() {
      const fns = [...timers.values()];
      timers.clear();
      fns.forEach((fn) => fn());
    },
    get count() {
      return timers.size;
    },
  };
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const tick = () => new Promise((r) => setImmediate(r));

test('debounces edits and saves only the last value', async () => {
  const t = fakeTimers();
  const saved = [];
  const states = [];
  const a = createAutosave({ save: async (v) => saved.push(v), ...t, onChange: ({ state }) => states.push(state) });
  a.schedule(1);
  a.schedule(2);
  a.schedule(3);
  assert.equal(t.count, 1);
  assert.equal(a.state, 'dirty');
  t.fire();
  await tick();
  assert.deepEqual(saved, [3]);
  assert.equal(a.state, 'saved');
  assert.equal(a.hasUnsaved, false);
  assert.deepEqual(states.filter((s, i) => s !== states[i - 1]), ['dirty', 'saving', 'saved']);
});

test('edits during a save are saved right after it', async () => {
  const t = fakeTimers();
  const calls = [];
  const gates = [deferred(), deferred()];
  const a = createAutosave({
    save: (v) => {
      calls.push(v);
      return gates[calls.length - 1].promise;
    },
    ...t,
  });
  a.schedule('first');
  t.fire();
  assert.equal(a.state, 'saving');
  a.schedule('second');
  assert.equal(a.state, 'saving', 'stays saving while a request is in flight');
  t.fire();
  assert.deepEqual(calls, ['first'], 'no parallel request');
  gates[0].resolve();
  await tick();
  assert.deepEqual(calls, ['first', 'second']);
  gates[1].resolve();
  await tick();
  assert.equal(a.state, 'saved');
});

test('failure keeps the value and retry sends it again', async () => {
  const t = fakeTimers();
  let fail = true;
  const saved = [];
  const a = createAutosave({
    save: async (v) => {
      if (fail) throw new Error('offline');
      saved.push(v);
    },
    ...t,
  });
  a.schedule({ title: 'x' });
  t.fire();
  await tick();
  assert.equal(a.state, 'error');
  assert.equal(a.error.message, 'offline');
  assert.equal(a.hasUnsaved, true);
  fail = false;
  assert.equal(await a.retry(), true);
  assert.deepEqual(saved, [{ title: 'x' }]);
  assert.equal(a.state, 'saved');
});

test('flush saves immediately and waits for in flight saves', async () => {
  const t = fakeTimers();
  const saved = [];
  const a = createAutosave({ save: async (v) => saved.push(v), ...t });
  assert.equal(await a.flush(), true, 'nothing pending is fine');
  a.schedule('now');
  assert.equal(await a.flush(), true);
  assert.deepEqual(saved, ['now']);
  assert.equal(t.count, 0, 'pending timer cleared');
});

test('flush reports failure', async () => {
  const a = createAutosave({ save: async () => { throw new Error('500'); }, ...fakeTimers() });
  a.schedule(1);
  assert.equal(await a.flush(), false);
  assert.equal(a.state, 'error');
});

test('dispose stops timers and further scheduling', () => {
  const t = fakeTimers();
  const a = createAutosave({ save: async () => {}, ...t });
  a.schedule(1);
  a.dispose();
  assert.equal(t.count, 0);
  a.schedule(2);
  assert.equal(t.count, 0);
});

test('requires a save function and labels states plainly', () => {
  assert.throws(() => createAutosave({}));
  assert.equal(saveStatusLabel('saved'), 'Saved');
  assert.equal(saveStatusLabel('error'), 'Could not save');
  assert.equal(saveStatusLabel('idle'), '');
});
