import test from 'node:test';
import assert from 'node:assert/strict';

import { estimateNewRegimeTax } from '../src/utils/survivalKit.js';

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
