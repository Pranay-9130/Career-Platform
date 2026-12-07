import test from 'node:test';
import assert from 'node:assert/strict';

import { calculateAttendance, estimateNewRegimeTax, finalExamMarksNeeded, planCgpaTarget } from '../src/utils/survivalKit.js';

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

test('attendance leave buffer is capped to the classes left', () => {
  // 45 of 50 is 90%; staying at 75% allows floor((4500 - 3750) / 75) = 10 skips, but only 5 classes remain
  const r = calculateAttendance({ totalClasses: 55, conducted: 50, attended: 45, targetPct: 75 });
  assert.equal(r.isAboveTarget, true);
  assert.equal(r.safeBunks, 5);
  assert.equal(calculateAttendance({ totalClasses: 100, conducted: 50, attended: 45, targetPct: 75 }).safeBunks, 10);
});

test('a 100% attendance target is out of reach after one missed class', () => {
  assert.equal(calculateAttendance({ totalClasses: 60, conducted: 10, attended: 9, targetPct: 100 }).classesNeeded, Infinity);
  assert.equal(calculateAttendance({ totalClasses: 60, conducted: 0, attended: 0, targetPct: 100 }).classesNeeded, 0);
});

test('CGPA planner gives the average SGPA needed', () => {
  // (8 * 8 - 7 * 4) / 4 = 9
  const r = planCgpaTarget({ currentCgpa: 7, completedSems: 4, totalSems: 8, targetCgpa: 8 });
  assert.equal(r.requiredSgpa, 9);
  assert.equal(r.isAchievable, true);
  assert.equal(r.alreadySecured, false);
});

test('CGPA planner treats an exact 10.0 requirement as achievable', () => {
  // (9.5 * 8 - 9 * 4) / 4 = 10, which floats can turn into 10.000000000000002
  const r = planCgpaTarget({ currentCgpa: 9, completedSems: 4, totalSems: 8, targetCgpa: 9.5 });
  assert.equal(r.requiredSgpa, 10);
  assert.equal(r.isAchievable, true);
});

test('CGPA planner says a target below the current CGPA is already secured', () => {
  const r = planCgpaTarget({ currentCgpa: 9, completedSems: 6, totalSems: 8, targetCgpa: 6 });
  assert.equal(r.alreadySecured, true);
  assert.equal(r.isAchievable, true);
  assert.equal(r.requiredSgpa, 0);
});

test('CGPA planner reports the best reachable CGPA when the target is too high', () => {
  const r = planCgpaTarget({ currentCgpa: 6, completedSems: 6, totalSems: 8, targetCgpa: 9 });
  assert.equal(r.isAchievable, false);
  assert.equal(r.maxAchievableCgpa, 7);
});

import { calculateSgpa, calculateCgpa, parseDecimal } from '../src/utils/survivalKit.js';

test('parseDecimal accepts fractional credits and rejects bad input', () => {
  assert.equal(parseDecimal('3.1'), 3.1);
  assert.equal(parseDecimal(' 4.5 '), 4.5);
  assert.equal(parseDecimal('2,5'), 2.5);
  assert.equal(Number.isNaN(parseDecimal('')), true);
  assert.equal(Number.isNaN(parseDecimal('abc')), true);
  assert.equal(Number.isNaN(parseDecimal('1e3')), true);
  assert.equal(Number.isNaN(parseDecimal('3.')), false);
});

test('SGPA weights grade points by fractional credits without early rounding', () => {
  const r = calculateSgpa([
    { credits: '3.1', gradePoint: '9' },
    { credits: '1.5', gradePoint: '8' },
    { credits: '4.5', gradePoint: '7.5' },
  ]);
  assert.deepEqual(r.errors, []);
  assert.equal(Math.round(r.totalCredits * 1e9) / 1e9, 9.1);
  assert.equal(Math.round(r.weightedPoints * 1e9) / 1e9, 73.65);
  assert.equal(r.sgpa.toFixed(2), '8.09');
});

test('SGPA flags negative, zero, non-numeric and above-scale values', () => {
  const r = calculateSgpa([
    { credits: '-1', gradePoint: '9' },
    { credits: '0', gradePoint: '8' },
    { credits: 'x', gradePoint: '11' },
  ]);
  assert.equal(r.sgpa, null);
  assert.deepEqual(
    r.errors.map((e) => `${e.index}:${e.field}`),
    ['0:credits', '1:credits', '2:credits', '2:gradePoint'],
  );
});

test('SGPA reports a zero credit total', () => {
  const r = calculateSgpa([]);
  assert.equal(r.sgpa, null);
  assert.equal(r.errors[0].field, 'total');
});

test('SGPA respects a custom grading scale', () => {
  const r = calculateSgpa([{ credits: '3', gradePoint: '3.7' }], { scaleMax: 4 });
  assert.deepEqual(r.errors, []);
  assert.equal(r.sgpa.toFixed(2), '3.70');
  assert.equal(calculateSgpa([{ credits: '3', gradePoint: '4.2' }], { scaleMax: 4 }).errors[0].field, 'gradePoint');
});

test('CGPA is the credit-weighted average of semester SGPAs', () => {
  const r = calculateCgpa([
    { credits: '20', sgpa: '8.5' },
    { credits: '22.5', sgpa: '7.9' },
    { credits: '18', sgpa: '9.12' },
  ]);
  assert.deepEqual(r.errors, []);
  assert.equal(r.totalCredits, 60.5);
  assert.equal(r.cgpa.toFixed(2), '8.46');
});

test('CGPA rejects SGPA above the scale and empty input', () => {
  assert.equal(calculateCgpa([{ credits: '20', sgpa: '10.5' }]).errors[0].field, 'sgpa');
  assert.equal(calculateCgpa([]).cgpa, null);
});

test('SGPA and CGPA panels use free decimal inputs, not a credit dropdown', async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync(new URL('../src/components/survivalKit/WeightedGradePanel.jsx', import.meta.url), 'utf-8');
  assert.match(src, /inputMode="decimal"/);
  assert.doesNotMatch(src, /\[1, 1\.5, 2, 3, 4, 5\]/);
  assert.match(src, /calculateSgpa/);
  assert.match(src, /calculateCgpa/);
  const calc = fs.readFileSync(new URL('../src/components/survivalKit/CgpaCalculator.jsx', import.meta.url), 'utf-8');
  assert.match(calc, /mode="cgpa"/);
});
