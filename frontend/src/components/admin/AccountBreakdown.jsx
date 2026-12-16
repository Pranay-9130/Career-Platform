import React from 'react';

// Each number counts one thing, so totals can be checked against each other.
export const BREAKDOWN_ITEMS = [
  { key: 'total_users', label: 'All accounts' },
  { key: 'students_only', label: 'Students' },
  { key: 'contributors', label: 'Contributors' },
  { key: 'admins', label: 'Admins' },
  { key: 'active_accounts', label: 'Active' },
  { key: 'verified_accounts', label: 'Email verified' },
  { key: 'completed_profiles', label: 'Profiles complete' },
  { key: 'active_last_30_days', label: 'Signed in, last 30 days' },
  { key: 'ats_scans', label: 'ATS scans' },
];

export function breakdownValue(stats, key) {
  const value = stats?.[key];
  if (value === null || value === undefined) return 'Not tracked';
  return String(value);
}

export default function AccountBreakdown({ stats, loading }) {
  return (
    <section aria-label="Account breakdown" className="h-full rounded-2xl border border-slate-200 bg-white">
      <div className="border-b border-slate-100 px-5 py-4">
        <h2 className="text-sm font-semibold text-slate-900">Accounts</h2>
      </div>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-5 px-5 py-5 sm:grid-cols-3">
        {BREAKDOWN_ITEMS.map((item) => (
          <div key={item.key}>
            <dt className="text-xs text-slate-500">{item.label}</dt>
            <dd className="mt-1 text-xl font-semibold tabular-nums text-slate-900">
              {loading ? <span className="inline-block h-5 w-8 animate-pulse rounded bg-slate-100 align-middle" aria-label="Loading" /> : breakdownValue(stats, item.key)}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
