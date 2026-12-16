import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Alert from '@/components/common/Alert';
import Button from '@/components/common/Button';
import { campusService } from '@/services/campusService';
import { apiError } from '@/utils/institutions';
import { formatDate } from '@/utils/campus';
import { displayValue } from '@/utils/placementProfile';

export const panel = 'rounded-xl border border-brand-border bg-white';

/** Page heading for the placement dashboard; the top bar already names the page. */
export function PageHead({ title, note, action }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{title}</h1>
        {note && <p className="mt-1 text-sm text-slate-600">{note}</p>}
      </div>
      {action}
    </div>
  );
}

export function Stat({ label, value, to, note }) {
  const body = (
    <>
      <p className="text-2xl font-semibold tabular-nums text-slate-900">{value}</p>
      <p className="mt-0.5 text-sm text-slate-600">{label}</p>
      {note && <p className="mt-1 text-xs text-slate-500">{note}</p>}
    </>
  );
  return to
    ? <Link to={to} className={`${panel} block p-4 transition-colors hover:border-brand-primary`}>{body}</Link>
    : <div className={`${panel} p-4`}>{body}</div>;
}

export function Pilot({ metrics }) {
  if (!metrics) return null;
  const rows = [
    ['Finished placement profile', `${metrics.percent_finished}%`, `${metrics.profiles_finished} of ${metrics.students}`],
    ['Some details verified', `${metrics.percent_verified}%`, `${metrics.profiles_with_verified_details} of ${metrics.students}`],
    ['Interested students shortlisted', `${metrics.percent_shortlisted}%`, `${metrics.shortlisted} of ${metrics.interested}`],
    ['Selected', String(metrics.selected), `across ${metrics.drives_run} drives`],
  ];
  return (
    <section className={`${panel} p-5`} aria-labelledby="pilot-heading">
      <h2 id="pilot-heading" className="text-sm font-semibold text-slate-900">Pilot numbers</h2>
      <dl className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {rows.map(([label, value, note]) => (
          <div key={label}>
            <dt className="text-xs text-slate-600">{label}</dt>
            <dd className="text-xl font-semibold text-slate-900">{value} <span className="text-xs font-normal text-slate-500">{note}</span></dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Academic detail changes waiting for placement staff. With studentId, only that student's. */
export function ChangeList({ studentId, onDone }) {
  const [rows, setRows] = useState(null);
  const [reasons, setReasons] = useState({});
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const all = await campusService.academicChanges('pending');
      setRows(studentId ? all.filter((r) => String(r.user_id) === String(studentId)) : all);
    } catch (err) {
      setError(apiError(err, 'Could not load detail changes.'));
    }
  }, [studentId]);

  useEffect(() => { load(); }, [load]);

  const decide = async (row, action) => {
    try {
      await campusService.decideChange(row.id, action, reasons[row.id]);
      await load();
      onDone?.();
    } catch (err) {
      setError(apiError(err, 'Could not save the decision.'));
    }
  };

  if (error) return <Alert variant="error">{error}</Alert>;
  if (!rows) return <p className="text-sm text-slate-500">Loading...</p>;
  if (!rows.length) {
    return <div className={`${panel} border-dashed p-6 text-center text-sm text-slate-600`}>No detail changes waiting.</div>;
  }
  return (
    <ul className="space-y-3">
      {rows.map((row) => (
        <li key={row.id} className={`${panel} p-4 text-sm`}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              {!studentId && <Link to={`/placement/students/${row.user_id}`} className="font-medium text-brand-primary underline">{row.user_name}</Link>}
              <p className="text-slate-800">{row.label}: {displayValue(row.old_value)} to <strong>{displayValue(row.new_value)}</strong></p>
              {row.note && <p className="mt-1 text-slate-600">Student says: {row.note}</p>}
            </div>
            <p className="text-xs text-slate-500">{formatDate(row.created_at)}</p>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <input value={reasons[row.id] || ''} onChange={(e) => setReasons((r) => ({ ...r, [row.id]: e.target.value }))}
              placeholder="Reason (needed to reject)" aria-label="Reason"
              className="min-w-0 flex-1 rounded-lg border border-brand-border px-3 py-2 text-sm focus:border-brand-primary focus:outline-none" />
            <Button size="sm" onClick={() => decide(row, 'approve')}>Approve</Button>
            <Button size="sm" variant="outline" disabled={!(reasons[row.id] || '').trim()} onClick={() => decide(row, 'reject')}>Reject</Button>
          </div>
        </li>
      ))}
    </ul>
  );
}
