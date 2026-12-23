import React, { useEffect, useState } from 'react';
import { ArrowRight, CheckCircle2, ClipboardList } from 'lucide-react';
import Badge from '@/components/common/Badge';
import LinkButton from '@/components/common/LinkButton';
import { placementProfileService } from '@/services/placementProfileService';
import { profileStatusView } from '@/utils/placementProfile';

/** Shown on the dashboard with distinct essential, full and verification indicators. Hidden if it fails to load. */
export default function PlacementProfileCard() {
  const [state, setState] = useState(null);

  useEffect(() => {
    let live = true;
    placementProfileService.getState()
      .then((data) => live && setState(data))
      .catch(() => live && setState(null));
    return () => { live = false; };
  }, []);

  const view = profileStatusView(state);
  if (!view) return null;

  const isDone = view.fullComplete;
  const Icon = isDone ? CheckCircle2 : ClipboardList;

  return (
    <section
      aria-labelledby="placement-profile-card"
      className={`flex flex-col gap-4 rounded-card border bg-white p-5 sm:flex-row sm:items-center sm:p-6 ${
        isDone ? 'border-emerald-200' : view.essentialComplete ? 'border-brand-border' : 'border-brand-primary'
      }`}
    >
      <span
        className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${
          isDone ? 'bg-emerald-50 text-emerald-700' : 'bg-brand-veryLight text-brand-primary'
        }`}
      >
        <Icon className="h-6 w-6" aria-hidden="true" />
      </span>
      <div className="flex-1 min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="placement-profile-card" className="text-lg font-semibold text-slate-900">
            {isDone ? 'Placement profile complete' : view.essentialComplete ? 'Essential profile complete' : 'Complete your placement profile'}
          </h2>
          <Badge variant={view.variant} size="sm">{view.label}</Badge>
        </div>
        <p className="mt-1 text-sm text-slate-600">
          {view.essentialComplete
            ? view.next
            : `Complete these core details to get ready for campus drives and mock tests. ${view.next}`}
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <div className="h-2 flex-1 min-w-[140px] max-w-xs overflow-hidden rounded-full bg-slate-100" role="progressbar"
            aria-valuenow={view.percent} aria-valuemin={0} aria-valuemax={100} aria-label={view.progressLabel}>
            <div className={`h-full rounded-full ${isDone ? 'bg-emerald-600' : 'bg-brand-primary'}`} style={{ width: `${view.percent}%` }} />
          </div>
          <span className="text-sm font-medium text-slate-700">{view.percent}%</span>
          <span className="text-xs text-slate-500">· Faculty verification: {view.verificationLabel}</span>
        </div>
      </div>
      <LinkButton to={view.to} rightIcon={ArrowRight} variant={isDone ? 'outline' : 'primary'} className="shrink-0">
        {view.action}
      </LinkButton>
    </section>
  );
}
