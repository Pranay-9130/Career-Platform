import React, { useCallback, useEffect, useState } from 'react';
import { History, Trash2, Eye, Loader2 } from 'lucide-react';
import { resumeService } from '@/services/resumeService';
import {
  atsModeLabel,
  compareAtsRuns,
  describeDelta,
  formatAtsDate,
  sparklinePath,
  trendPoints,
} from '@/utils/atsHistory';

const PAGE_SIZE = 10;

function scoreTone(score) {
  if (score >= 75) return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  if (score >= 50) return 'bg-amber-50 text-amber-700 border-amber-200';
  return 'bg-red-50 text-red-700 border-red-200';
}

/**
 * Saved ATS checks for the signed-in student.
 * refreshKey changes after each new check; currentResult is that check's result,
 * compared with the previous check of the same kind.
 */
export default function AtsHistoryPanel({ refreshKey = 0, currentResult = null, onOpen }) {
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [comparison, setComparison] = useState(null);

  const load = useCallback(async (limit = PAGE_SIZE) => {
    setError('');
    try {
      const data = await resumeService.getAtsHistory({ limit });
      setItems(data?.items || []);
      setTotal(data?.total || 0);
      return data?.items || [];
    } catch {
      setError('Could not load your past checks.');
      return [];
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    setComparison(null);
    load().then(async (list) => {
      if (!active || !currentResult || list.length < 2) return;
      const previous = list.slice(1).find((item) => item.analysis_mode === list[0].analysis_mode);
      if (!previous) return;
      try {
        const detail = await resumeService.getAtsHistoryEntry(previous.id);
        if (active) setComparison(compareAtsRuns(currentResult, detail.result));
      } catch {
        // The comparison is optional.
      }
    });
    return () => {
      active = false;
    };
  }, [refreshKey, currentResult, load]);

  const handleOpen = async (item) => {
    setBusyId(item.id);
    try {
      const detail = await resumeService.getAtsHistoryEntry(item.id);
      onOpen?.(detail.result, detail);
    } catch {
      setError('Could not open that check.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (item) => {
    setBusyId(item.id);
    try {
      await resumeService.deleteAtsHistoryEntry(item.id);
      await load(Math.max(PAGE_SIZE, items.length));
    } catch {
      setError('Could not delete that check.');
    } finally {
      setBusyId(null);
    }
  };

  if (loading) {
    return (
      <section className="bg-white rounded-2xl border border-slate-200 p-5 text-xs text-slate-500" aria-busy="true">
        Loading your past checks...
      </section>
    );
  }

  if (!items.length && !error) return null;

  const points = trendPoints(items);

  return (
    <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4" aria-labelledby="ats-history-heading">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <History className="w-4 h-4 text-brand-primary" />
          <h2 id="ats-history-heading" className="font-display font-bold text-base text-slate-900">
            Your past checks
          </h2>
          <span className="text-xs text-slate-500">({total})</span>
        </div>
        {points.length > 1 && (
          <figure className="flex items-center gap-2" aria-label={`Score trend over your last ${points.length} checks`}>
            <svg width="240" height="48" viewBox="0 0 240 48" className="overflow-visible" role="img">
              <title>Scores from oldest to newest: {points.map((p) => p.score).join(', ')}</title>
              <line x1="4" y1="24" x2="236" y2="24" stroke="#e2e8f0" strokeDasharray="3 3" />
              <polyline points={sparklinePath(points)} fill="none" stroke="#2563eb" strokeWidth="2" strokeLinejoin="round" />
            </svg>
            <figcaption className="text-[11px] text-slate-500">Score trend</figcaption>
          </figure>
        )}
      </div>

      {comparison && (
        <div className="text-xs rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-1" role="status">
          <p className="font-semibold text-slate-800">{describeDelta(comparison.delta)}.</p>
          {comparison.fixed.length > 0 && (
            <p className="text-slate-600">Now covered: {comparison.fixed.join(', ')}</p>
          )}
          {comparison.stillMissing.length > 0 && (
            <p className="text-slate-600">Still missing: {comparison.stillMissing.join(', ')}</p>
          )}
        </div>
      )}

      {error && <p role="alert" className="text-xs text-red-600">{error}</p>}

      <ul className="divide-y divide-slate-100">
        {items.map((item) => (
          <li key={item.id} className="flex flex-wrap items-center gap-3 py-2.5 text-xs">
            <span className={`inline-flex min-w-[2.75rem] justify-center rounded-lg border px-2 py-1 font-bold ${scoreTone(item.score)}`}>
              {item.score}
            </span>
            <div className="flex-1 min-w-[10rem]">
              <p className="font-semibold text-slate-800 truncate">
                {item.target_title || item.resume_title || atsModeLabel(item.analysis_mode)}
              </p>
              <p className="text-slate-500">
                {atsModeLabel(item.analysis_mode)} on {formatAtsDate(item.created_at)}
                {item.resume_title && item.target_title ? `, ${item.resume_title}` : ''}
              </p>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => handleOpen(item)}
                disabled={busyId === item.id}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-brand-primary hover:bg-blue-50 disabled:opacity-50"
              >
                {busyId === item.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Eye className="w-3.5 h-3.5" />}
                Open
              </button>
              <button
                type="button"
                onClick={() => handleDelete(item)}
                disabled={busyId === item.id}
                aria-label={`Delete check from ${formatAtsDate(item.created_at)}`}
                className="inline-flex items-center rounded-lg p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </li>
        ))}
      </ul>

      {items.length < total && (
        <button
          type="button"
          onClick={() => load(items.length + PAGE_SIZE)}
          className="text-xs font-semibold text-brand-primary hover:underline"
        >
          Show more
        </button>
      )}
    </section>
  );
}
