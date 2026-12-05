import test from 'node:test';
import assert from 'node:assert/strict';

import { estimateNewRegimeTax, finalExamMarksNeeded } from '../src/utils/survivalKit.js';

test('no tax up to 12 L taxable income under the 87A rebate', () => {
  assert.equal(estimateNewRegimeTax(0), 0);
  assert.equal(estimateNewRegimeTax(400000), 0);
  assert.equal(estimateNewRegimeTax(845760), 0);
  assert.equal(estimateNewRegimeTax(1200000), 0);
});

test('marginal relief caps tax just above 12 L at the excess income, plus cess', () => {
  assert.equal(estimateNewRegimeTax(1210000), 10400);
});

test('slab tax with 4% cess above the rebate limit', () => {
  // 20k + 40k + 60k = 1.2 L
  assert.equal(estimateNewRegimeTax(1600000), 124800);
  // 20k + 40k + 60k + 80k + 1 L + 30% of 1 L = 3.3 L
  assert.equal(estimateNewRegimeTax(2500000), 343200);
});

test('surcharge applies above 50 L', () => {
  // slabs to 24 L = 3 L, then 30% of 36 L = 10.8 L; 13.8 L + 10% surcharge + 4% cess
  assert.equal(estimateNewRegimeTax(6000000), Math.round(1380000 * 1.1 * 1.04));
});

test('bad input is treated as zero income', () => {
  assert.equal(estimateNewRegimeTax(undefined), 0);
  assert.equal(estimateNewRegimeTax(-5), 0);
});

test('final exam marks needed has no float off-by-one', () => {
  // 55% of 100 is 55.00000000000001 when computed as (55 / 100) * 100
  assert.equal(finalExamMarksNeeded(55, 20, 100), 35);
  assert.equal(finalExamMarksNeeded(68, 30, 75), 21);
  assert.equal(finalExamMarksNeeded(14, 0, 50), 7);
});

test('final exam marks needed rounds real fractions up', () => {
  assert.equal(finalExamMarksNeeded(75, 30, 99), 45); // 74.25 - 30 = 44.25
  assert.equal(finalExamMarksNeeded(40, 50, 100), -10);
});
