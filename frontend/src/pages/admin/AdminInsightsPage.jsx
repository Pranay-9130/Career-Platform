import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import Button from '@/components/common/Button';
import api from '@/services/api';
import { METRIC_WINDOWS, formatCount } from '@/utils/adminMetrics';
import { levelRows, sharePercent } from '@/utils/adminInsights';

function Stat({ label, value, suffix = '' }) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-4">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
        {suffix ? value : formatCount(value)}
        {suffix}
      </p>
    </div>
  );
}

function RankedList({ id, title, rows, empty }) {
  const top = rows[0]?.count || 0;
  return (
    <section aria-labelledby={id} className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
      <h2 id={id} className="text-sm font-semibold text-slate-700">{title}</h2>
      {rows.length ? (
        <ul className="space-y-2">
          {rows.map((row) => (
            <li key={row.name} className="text-sm">
              <div className="flex justify-between gap-3">
                <span className="text-slate-700 truncate">{row.name}</span>
                <span className="font-semibold text-slate-900 tabular-nums">{formatCount(row.count)}</span>
              </div>
              <div className="h-1.5 mt-1 rounded-full bg-slate-100 overflow-hidden" aria-hidden="true">
                <div className="h-full rounded-full bg-brand-primary" style={{ width: `${sharePercent(row.count, top)}%` }} />
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-slate-500">{empty}</p>
      )}
    </section>
  );
}

export default function AdminInsightsPage() {
  const [windowValue, setWindowValue] = useState('30d');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await api.get('/admin/insights', { params: { window: windowValue } });
      setData(response.data);
    } catch {
      setError('Could not load insights.');
    } finally {
      setLoading(false);
    }
  }, [windowValue]);

  useEffect(() => {
    load();
  }, [load]);

  const levels = data ? levelRows(data.skill_levels) : [];
  const levelTotal = levels.reduce((sum, row) => sum + row.count, 0);

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-12">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 sm:text-[28px]">Career insights</h1>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-slate-500">
            Career Discovery and Skill Intelligence totals. Only counts are shown, never individual students.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor="insights-window" className="sr-only">Time period</label>
          <select id="insights-window" value={windowValue} onChange={(e) => setWindowValue(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700">
            {METRIC_WINDOWS.map((w) => <option key={w.value} value={w.value}>{w.label}</option>)}
          </select>
          <Button variant="outline" size="sm" leftIcon={RefreshCw} onClick={load}>Refresh</Button>
        </div>
      </div>

      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      {loading && !data ? <p className="text-sm text-slate-500">Loading insights...</p> : null}

      {data ? (
        <div className={`space-y-6 ${loading ? 'opacity-60' : ''}`}>
          <section aria-labelledby="funnel-heading" className="space-y-3">
            <h2 id="funnel-heading" className="text-sm font-semibold text-slate-700">Career Discovery in this period</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Stat label="Started" value={data.discovery.started} />
              <Stat label="Completed" value={data.discovery.completed} />
              <Stat label="Completion rate" value={data.discovery.completion_rate} suffix="%" />
            </div>
            <p className="text-xs text-slate-500">Completed counts students who finished in this period, even if they started earlier.</p>
          </section>

          <div className="grid md:grid-cols-2 gap-4">
            <RankedList id="interests-heading" title="Top interests" rows={data.top_interests}
              empty="No discovery answers in this period yet." />
            <RankedList id="roles-heading" title="Top recommended roles" rows={data.top_recommended_roles}
              empty="No completed discoveries in this period yet." />
            <RankedList id="skills-heading" title="Most added skills (students)" rows={data.top_skills}
              empty="No skills added in this period yet." />
            <RankedList id="targets-heading" title="Target roles chosen" rows={data.top_target_roles}
              empty="No target roles chosen in this period yet." />
          </div>

          <section aria-labelledby="levels-heading" className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
            <h2 id="levels-heading" className="text-sm font-semibold text-slate-700">Self-reported skill level</h2>
            {levels.length ? (
              <ul className="divide-y divide-slate-100">
                {levels.map((row) => (
                  <li key={row.level} className="flex justify-between py-2 text-sm">
                    <span className="text-slate-700">{row.label}</span>
                    <span className="font-semibold text-slate-900 tabular-nums">
                      {formatCount(row.count)} <span className="font-normal text-slate-500">({sharePercent(row.count, levelTotal)}%)</span>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-slate-500">No answers in this period yet.</p>
            )}
          </section>
        </div>
      ) : null}
    </div>
  );
}
