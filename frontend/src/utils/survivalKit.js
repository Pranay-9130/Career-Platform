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
