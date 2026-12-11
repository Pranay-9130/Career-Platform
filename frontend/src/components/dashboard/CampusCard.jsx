import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Landmark } from 'lucide-react';
import Badge from '@/components/common/Badge';
import LinkButton from '@/components/common/LinkButton';
import { campusService } from '@/services/campusService';
import { RESULT_VIEW, campusCardView, formatDate } from '@/utils/campus';

const TONES = {
  ok: 'border-brand-border',
  neutral: 'border-brand-border',
  waiting: 'border-amber-200 bg-amber-50/40',
  problem: 'border-red-200 bg-red-50/40',
};

/** Dashboard card: college link state, campus counts and the next drives (2.0, P5). Hidden if it fails to load. */
export default function CampusCard() {
  const [summary, setSummary] = useState(null);

  useEffect(() => {
    let live = true;
    campusService.summary().then((data) => live && setSummary(data)).catch(() => live && setSummary(null));
    return () => { live = false; };
  }, []);

  const view = campusCardView(summary);
  if (!view) return null;
  const counts = summary.counts;

  return (
    <section aria-labelledby="campus-card" className={`rounded-card border bg-white p-5 sm:p-6 ${TONES[view.tone]}`}>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-brand-veryLight text-brand-primary">
          <Landmark className="h-6 w-6" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="campus-card" className="text-lg font-semibold text-slate-900">{view.title}</h2>
          {view.body && <p className="mt-1 text-sm text-slate-600">{view.body}</p>}
          {view.stats && (
            <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[['Open drives', counts.open_drives], ['Eligible', counts.eligible], ['Interested', counts.interested],
                ['Shortlisted', counts.shortlisted]].map(([label, value]) => (
                <div key={label} className="rounded-lg bg-slate-50 px-3 py-2">
                  <dt className="text-xs text-slate-600">{label}</dt>
                  <dd className="text-xl font-semibold text-slate-900">{value}</dd>
                </div>
              ))}
            </dl>
          )}
          {view.stats && summary.upcoming.length > 0 && (
            <ul className="mt-4 divide-y divide-slate-100 rounded-lg border border-slate-100">
              {summary.upcoming.map((drive) => {
                const result = RESULT_VIEW[drive.result];
                return (
                  <li key={drive.id}>
                    <Link to="/campus-placements" className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-sm hover:bg-slate-50">
                      <span className="min-w-0">
                        <span className="font-medium text-slate-900">{drive.title}</span>
                        <span className="text-slate-600"> · {drive.company_name}</span>
                        {drive.deadline && <span className="block text-xs text-slate-500">Apply by {formatDate(drive.deadline)}</span>}
                      </span>
                      {drive.application
                        ? <Badge variant="published" size="sm">{drive.application === 'shortlisted' ? 'Shortlisted' : 'Interest sent'}</Badge>
                        : result && <Badge variant={result.variant} size="sm">{result.label}</Badge>}
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        <LinkButton to={view.action.to} rightIcon={ArrowRight} variant={view.tone === 'ok' ? 'primary' : 'outline'} className="shrink-0">
          {view.action.label}
        </LinkButton>
      </div>
    </section>
  );
}
