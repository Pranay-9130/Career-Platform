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
    <section aria-label="Account breakdown" className="rounded-2xl border border-brand-border bg-white p-4">
      <h2 className="text-sm font-semibold text-slate-900">Accounts</h2>
      <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3 lg:grid-cols-5">
        {BREAKDOWN_ITEMS.map((item) => (
          <div key={item.key}>
            <dt className="text-xs text-slate-500">{item.label}</dt>
            <dd className="text-lg font-semibold text-slate-900">{loading ? '...' : breakdownValue(stats, item.key)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
