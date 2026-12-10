import React, { useEffect, useState } from 'react';
import { placementPrepService } from '@/services/placementPrepService';
import { METRIC_WINDOWS } from '@/utils/adminMetrics';

export default function PrepUsagePanel() {
  const [windowValue, setWindowValue] = useState('30d');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    placementPrepService.adminGetUsage(windowValue)
      .then((data) => { if (!cancelled) setRows(data); })
      .catch(() => { if (!cancelled) setError('Could not load usage.'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [windowValue]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <p className="text-xs text-slate-600">Downloads per guide. Period counts start on 7 Dec 2026; the total includes earlier downloads.</p>
        <label htmlFor="prep-usage-window" className="sr-only">Time period</label>
        <select id="prep-usage-window" value={windowValue} onChange={(e) => setWindowValue(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700">
          {METRIC_WINDOWS.map((w) => <option key={w.value} value={w.value}>{w.label}</option>)}
        </select>
      </div>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
            <tr>
              <th scope="col" className="py-3 px-4">Guide</th>
              <th scope="col" className="py-3 px-4">Role</th>
              <th scope="col" className="py-3 px-4 text-right">In period</th>
              <th scope="col" className="py-3 px-4 text-right">Total</th>
            </tr>
          </thead>
          <tbody className={`divide-y divide-slate-100 ${loading ? 'opacity-60' : ''}`}>
            {rows.length === 0 ? (
              <tr><td colSpan={4} className="py-6 text-center text-slate-500">{loading ? 'Loading usage...' : 'No guides yet.'}</td></tr>
            ) : rows.map((row) => (
              <tr key={row.id}>
                <td className="py-3 px-4 font-semibold text-slate-900">
                  {row.title}{row.is_published ? '' : <span className="ml-2 font-normal text-slate-500">Unpublished</span>}
                </td>
                <td className="py-3 px-4 text-slate-600">{row.role_name || 'No role'}</td>
                <td className="py-3 px-4 text-right tabular-nums">{row.downloads}</td>
                <td className="py-3 px-4 text-right tabular-nums">{row.download_count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
