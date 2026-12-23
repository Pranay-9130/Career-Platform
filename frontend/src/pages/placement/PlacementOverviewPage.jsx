import React, { useEffect, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { ArrowRight, CalendarClock, Plus } from 'lucide-react';
import LinkButton from '@/components/common/LinkButton';
import { campusService } from '@/services/campusService';
import { attentionItems, formatDate } from '@/utils/campus';
import { PageHead, Pilot, Stat, panel } from './shared';

export default function PlacementOverviewPage() {
  const { overview, overviewError, refreshOverview } = useOutletContext() || {};
  const [metrics, setMetrics] = useState(null);

  useEffect(() => {
    // Pilot numbers need one college; admins with several colleges skip them here.
    if (overview?.colleges?.length === 1) campusService.pilotMetrics().then(setMetrics).catch(() => setMetrics(null));
  }, [overview?.colleges?.length]);

  if (!overview && overviewError) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-slate-700">Could not load your placement overview.</p>
        <button type="button" onClick={refreshOverview} className="text-sm font-semibold text-brand-primary hover:underline">
          Try again
        </button>
      </div>
    );
  }
  if (!overview) return <p className="text-sm text-slate-500">Loading...</p>;
  const college = overview.colleges.length === 1 ? overview.colleges[0].name : `${overview.colleges.length} colleges`;
  const attention = attentionItems(overview);

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12">
      <PageHead
        title={college}
        note="Your students, drives and what needs a decision today."
        action={<LinkButton to="/placement/drives/new" leftIcon={Plus}>New drive</LinkButton>}
      />

      <section className={`${panel} p-5`} aria-labelledby="attention-heading">
        <h2 id="attention-heading" className="text-sm font-semibold text-slate-900">Needs your attention</h2>
        {attention.length === 0 ? (
          <p className="mt-2 text-sm text-slate-600">Nothing is waiting for you.</p>
        ) : (
          <ul className="mt-2 divide-y divide-slate-100">
            {attention.map((item) => (
              <li key={item.to + item.text}>
                <Link to={item.to} className="group flex items-center justify-between gap-3 py-2.5 text-sm text-slate-800 hover:text-brand-primary">
                  {item.text}
                  <ArrowRight className="h-4 w-4 shrink-0 text-slate-400 group-hover:text-brand-primary" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
        <Stat label="Linked students" value={overview.students} to="/placement/students" />
        <Stat
          label="Essential completed"
          value={overview.profiles_essential_completed ?? overview.profiles_finished}
          note={`${overview.profiles_finished} full profile`}
          to="/placement/students?completion=essential_completed"
        />
        <Stat label="Open drives" value={overview.drives.published} to="/placement/drives?status=published" />
        <Stat label="Closed drives" value={overview.drives.closed} to="/placement/drives?status=closed" />
        <Stat label="Active registrations" value={overview.active_registrations ?? 0} to="/placement/drives" />
        <Stat label="Final selections" value={overview.final_selections ?? 0} to="/placement/drives" />
      </div>

      <section className={`${panel} p-5`} aria-labelledby="soon-heading">
        <div className="flex items-center gap-2">
          <CalendarClock className="h-4 w-4 text-slate-500" aria-hidden="true" />
          <h2 id="soon-heading" className="text-sm font-semibold text-slate-900">Closing in the next 14 days</h2>
        </div>
        {overview.upcoming.length === 0 ? (
          <p className="mt-2 text-sm text-slate-600">No open drive closes in the next two weeks.</p>
        ) : (
          <ul className="mt-2 divide-y divide-slate-100">
            {overview.upcoming.map((drive) => (
              <li key={drive.id}>
                <Link to={`/placement/drives/${drive.id}`} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm hover:text-brand-primary">
                  <span className="font-medium text-slate-900">{drive.title} · {drive.company_name}</span>
                  <span className="text-slate-600">Apply by {formatDate(drive.deadline)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Pilot metrics={metrics} />
    </div>
  );
}
