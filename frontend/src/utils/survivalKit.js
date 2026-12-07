// Pure math behind the College Survival Kit calculators, kept out of JSX so it can be tested.

// New tax regime slabs for FY 2025-26 (Budget 2025): [upper limit, rate].
const NEW_REGIME_SLABS = [
  [400000, 0],
  [800000, 0.05],
  [1200000, 0.1],
  [1600000, 0.15],
  [2000000, 0.2],
  [2400000, 0.25],
  [Infinity, 0.3],
];
const REBATE_LIMIT = 1200000; // Section 87A: no tax up to 12 L taxable income
const CESS_RATE = 0.04; // Health and education cess

function surchargeRate(taxableIncome) {
  if (taxableIncome > 20000000) return 0.25;
  if (taxableIncome > 10000000) return 0.15;
  if (taxableIncome > 5000000) return 0.1;
  return 0;
}

// Annual income tax (with cess) under the new regime for a resident individual.
// Surcharge marginal relief above 50 L is not modelled, so the estimate can run slightly high there.
export function estimateNewRegimeTax(taxableIncome) {
  const income = Math.max(0, Number(taxableIncome) || 0);
  let tax = 0;
  let lower = 0;
  for (const [upper, rate] of NEW_REGIME_SLABS) {
    if (income <= lower) break;
    tax += (Math.min(income, upper) - lower) * rate;
    lower = upper;
  }
  if (income <= REBATE_LIMIT) return 0;
  // Marginal relief: just above 12 L, tax cannot exceed the income above 12 L.
  tax = Math.min(tax, income - REBATE_LIMIT);
  tax += tax * surchargeRate(income);
  return Math.round(tax * (1 + CESS_RATE));
}

// Marks still needed in the final exam to reach targetPct of the course total.
// Multiplying before dividing and trimming float noise keeps 55% of 100 at 55, not 55.00000000000001.
export function finalExamMarksNeeded(targetPct, internalObtained, courseMax) {
  const exact = (targetPct * courseMax) / 100 - internalObtained;
  return Math.ceil(Math.round(exact * 1e6) / 1e6);
}

// Attendance for a semester: where you stand, how many classes you must attend in a row
// to reach the target, and how many you can skip while staying above it.
export function calculateAttendance({ totalClasses, conducted, attended, targetPct }) {
  const total = Math.max(0, parseInt(totalClasses, 10) || 0);
  const target = Math.min(100, Math.max(1, parseInt(targetPct, 10) || 75));
  const validConducted = Math.min(total > 0 ? total : Infinity, Math.max(0, parseInt(conducted, 10) || 0));
  const validAttended = Math.min(validConducted, Math.max(0, parseInt(attended, 10) || 0));

  const currentPercentage = validConducted > 0 ? (validAttended / validConducted) * 100 : 0;
  const classesMissed = Math.max(0, validConducted - validAttended);
  const remainingClasses = Math.max(0, total - validConducted);
  const isAboveTarget = currentPercentage >= target;

  // (attended + x) / (conducted + x) = target / 100, solved for x
  let classesNeeded = 0;
  if (!isAboveTarget) {
    classesNeeded =
      target < 100
        ? Math.max(0, Math.ceil((target * validConducted - 100 * validAttended) / (100 - target)))
        : validConducted > validAttended
          ? Infinity // 100% is out of reach once a class is missed
          : 0;
  }

  // attended / (conducted + x) = target / 100, solved for x, capped to the classes left
  const safeBunks = isAboveTarget
    ? Math.min(Math.max(0, Math.floor((100 * validAttended - target * validConducted) / target)), remainingClasses)
    : 0;

  return {
    target,
    validTotal: total,
    validConducted,
    validAttended,
    currentPercentage,
    classesMissed,
    remainingClasses,
    isAboveTarget,
    classesNeeded,
    safeBunks,
    isAchievable: isAboveTarget || classesNeeded <= remainingClasses,
    maxPossibleFinalAttendance: total > 0 ? ((validAttended + remainingClasses) / total) * 100 : 0,
  };
}

// Average SGPA needed in the remaining semesters to finish at targetCgpa.
// Assumes every semester carries equal credits.
export function planCgpaTarget({ currentCgpa, completedSems, totalSems, targetCgpa }) {
  const current = Math.min(10, Math.max(0, parseFloat(currentCgpa) || 0));
  const completed = Math.max(1, parseInt(completedSems, 10) || 1);
  const total = Math.max(completed + 1, parseInt(totalSems, 10) || 8);
  const target = Math.min(10, Math.max(0, parseFloat(targetCgpa) || 0));
  const remainingSems = total - completed;

  // Trim float noise so an exact 10.0 is not reported as out of reach
  const raw = Math.round(((target * total - current * completed) / remainingSems) * 1e9) / 1e9;
  return {
    current,
    completed,
    total,
    target,
    remainingSems,
    requiredSgpa: Math.max(0, raw),
    alreadySecured: raw <= 0,
    isAchievable: raw <= 10,
    maxAchievableCgpa: (current * completed + 10 * remainingSems) / total,
  };
}

// Reads a typed number such as "3.1" or "2,5". Returns NaN for empty or non-decimal text.
export function parseDecimal(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : NaN;
  const text = String(value ?? '').trim().replace(',', '.');
  if (!/^-?\d*\.?\d*$/.test(text) || !/\d/.test(text)) return NaN;
  return Number(text);
}

function checkCredits(value, index, errors) {
  const credits = parseDecimal(value);
  if (Number.isNaN(credits)) errors.push({ index, field: 'credits', message: 'Enter credits as a number, like 3 or 1.5.' });
  else if (credits <= 0) errors.push({ index, field: 'credits', message: 'Credits must be more than 0.' });
  return credits;
}

function checkPoints(value, index, field, scaleMax, errors) {
  const points = parseDecimal(value);
  if (Number.isNaN(points)) errors.push({ index, field, message: 'Enter a number.' });
  else if (points < 0 || points > scaleMax) errors.push({ index, field, message: `Must be between 0 and ${scaleMax}.` });
  return points;
}

// SGPA = sum(credits x grade points) / sum(credits). Values stay unrounded; round only for display.
export function calculateSgpa(courses, { scaleMax = 10 } = {}) {
  const errors = [];
  let totalCredits = 0;
  let weightedPoints = 0;
  (courses || []).forEach((course, index) => {
    const credits = checkCredits(course.credits, index, errors);
    const points = checkPoints(course.gradePoint, index, 'gradePoint', scaleMax, errors);
    if (credits > 0 && points >= 0 && points <= scaleMax) {
      totalCredits += credits;
      weightedPoints += credits * points;
    }
  });
  if (!errors.length && totalCredits <= 0) {
    errors.push({ index: -1, field: 'total', message: 'Add at least one course with credits.' });
  }
  return { totalCredits, weightedPoints, sgpa: errors.length ? null : weightedPoints / totalCredits, errors };
}

// CGPA = credit-weighted average of semester SGPAs.
export function calculateCgpa(semesters, { scaleMax = 10 } = {}) {
  const errors = [];
  let totalCredits = 0;
  let weightedPoints = 0;
  (semesters || []).forEach((sem, index) => {
    const credits = checkCredits(sem.credits, index, errors);
    const sgpa = checkPoints(sem.sgpa, index, 'sgpa', scaleMax, errors);
    if (credits > 0 && sgpa >= 0 && sgpa <= scaleMax) {
      totalCredits += credits;
      weightedPoints += credits * sgpa;
    }
  });
  if (!errors.length && totalCredits <= 0) {
    errors.push({ index: -1, field: 'total', message: 'Add at least one semester with credits.' });
  }
  return { totalCredits, weightedPoints, cgpa: errors.length ? null : weightedPoints / totalCredits, errors };
}
