import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import Button from '@/components/common/Button';
import api from '@/services/api';
import { METRIC_WINDOWS, activityTiles, formatCount, kitUsageRows, projectStatusRows } from '@/utils/adminMetrics';

function Stat({ label, value, hint }) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-4">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">{formatCount(value)}</p>
      {hint ? <p className="text-xs text-slate-500 mt-1">{hint}</p> : null}
    </div>
  );
}

export default function AdminMetricsPage() {
  const [windowValue, setWindowValue] = useState('30d');
  const [metrics, setMetrics] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await api.get('/admin/metrics', { params: { window: windowValue } });
      setMetrics(response.data);
    } catch {
      setError('Could not load metrics.');
    } finally {
      setLoading(false);
    }
  }, [windowValue]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-12">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 sm:text-[28px]">Metrics</h1>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-slate-500">Counted from live data. Downloads are tracked from 7 Dec 2026.</p>
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor="metrics-window" className="sr-only">Time period</label>
          <select id="metrics-window" value={windowValue} onChange={(e) => setWindowValue(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700">
            {METRIC_WINDOWS.map((w) => <option key={w.value} value={w.value}>{w.label}</option>)}
          </select>
          <Button variant="outline" size="sm" leftIcon={RefreshCw} onClick={load}>Refresh</Button>
        </div>
      </div>

      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      {loading && !metrics ? <p className="text-sm text-slate-500">Loading metrics...</p> : null}

      {metrics ? (
        <>
          <section aria-labelledby="totals-heading" className="space-y-3">
            <h2 id="totals-heading" className="text-sm font-semibold text-slate-700">Totals</h2>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
              <Stat label="Users" value={metrics.users.total} />
              <Stat label="Students" value={metrics.users.students} />
              <Stat label="Disabled accounts" value={metrics.users.disabled} />
              <Stat label="Jobs" value={metrics.jobs_total} />
              <Stat label="Open project reports" value={metrics.open_reports} />
              <Stat label="Prep guide downloads" value={metrics.prep_downloads_all_time} hint="All time" />
            </div>
          </section>

          <section aria-labelledby="activity-heading" className="space-y-3">
            <h2 id="activity-heading" className="text-sm font-semibold text-slate-700">Activity in this period</h2>
            <div className={`grid grid-cols-2 md:grid-cols-5 gap-3 ${loading ? 'opacity-60' : ''}`}>
              {activityTiles(metrics).map(({ key, ...tile }) => <Stat key={key} {...tile} />)}
            </div>
          </section>

          <section aria-labelledby="projects-heading" className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
            <h2 id="projects-heading" className="text-sm font-semibold text-slate-700">Projects by status (all time)</h2>
            {projectStatusRows(metrics.projects_by_status).length ? (
              <ul className="divide-y divide-slate-100">
                {projectStatusRows(metrics.projects_by_status).map(([status, count]) => (
                  <li key={status} className="flex justify-between py-2 text-sm">
                    <span className="text-slate-700">{status}</span>
                    <span className="font-semibold text-slate-900 tabular-nums">{formatCount(count)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-slate-500">No projects yet.</p>
            )}
          </section>

          <section aria-labelledby="kit-heading" className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
            <h2 id="kit-heading" className="text-sm font-semibold text-slate-700">College survival kit use in this period</h2>
            {kitUsageRows(metrics.kit_usage).length ? (
              <ul className="divide-y divide-slate-100">
                {kitUsageRows(metrics.kit_usage).map((row) => (
                  <li key={row.id} className="flex justify-between py-2 text-sm">
                    <span className="text-slate-700">{row.label}</span>
                    <span className="font-semibold text-slate-900 tabular-nums">{formatCount(row.count)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-slate-500">No tool opened in this period yet.</p>
            )}
            <p className="text-xs text-slate-500">Counts each time a student opens a tool. Tracked from 7 Dec 2026.</p>
          </section>
        </>
      ) : null}
    </div>
  );
}
