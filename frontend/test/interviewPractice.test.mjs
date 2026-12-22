import test from 'node:test';
import assert from 'node:assert/strict';
import { formatClock, questionOrder, resumeStep } from '../src/utils/interviewPractice.js';

const prompts = [{ question: 'a' }, { question: 'b' }, { question: 'a2', follow_up_to: 0 }];

test('a follow-up is asked right after its own question', () => {
  assert.deepEqual(questionOrder(prompts), [0, 2, 1]);
  assert.deepEqual(questionOrder([]), []);
});

test('a paused interview continues at the first open question', () => {
  assert.equal(resumeStep(prompts, {}), 0);
  assert.equal(resumeStep(prompts, { 0: 'done', 2: ' ' }), 1);
  assert.equal(resumeStep(prompts, { 0: 'x', 1: 'x', 2: 'x' }), 2);
});

test('clock never goes negative', () => {
  assert.equal(formatClock(65), '1:05');
  assert.equal(formatClock(-3), '0:00');
});
