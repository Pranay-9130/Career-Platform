import React, { useEffect, useState } from 'react';
import { ArrowRight, ClipboardList } from 'lucide-react';
import LinkButton from '@/components/common/LinkButton';
import { placementProfileService } from '@/services/placementProfileService';
import { completionPrompt } from '@/utils/placementProfile';

/** Shown first on the dashboard until the placement profile is complete. Hidden when it is done or fails to load. */
export default function PlacementProfileCard() {
  const [state, setState] = useState(null);

  useEffect(() => {
    let live = true;
    placementProfileService.getState()
      .then((data) => live && setState(data))
      .catch(() => live && setState(null));
    return () => { live = false; };
  }, []);

  const prompt = completionPrompt(state);
  if (!prompt) return null;

  return (
    <section aria-labelledby="placement-profile-card" className="flex flex-col gap-4 rounded-card border border-brand-primary bg-white p-5 sm:flex-row sm:items-center sm:p-6">
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-brand-veryLight text-brand-primary">
        <ClipboardList className="h-6 w-6" aria-hidden="true" />
      </span>
      <div className="flex-1 min-w-0">
        <h2 id="placement-profile-card" className="text-lg font-semibold text-slate-900">Complete your placement profile</h2>
        <p className="mt-1 text-sm text-slate-600">
          Colleges and recruiters use it to check which drives you can apply for. {prompt.next}
        </p>
        <div className="mt-3 flex items-center gap-3">
          <div className="h-2 flex-1 max-w-xs overflow-hidden rounded-full bg-slate-100" role="progressbar"
            aria-valuenow={prompt.percent} aria-valuemin={0} aria-valuemax={100} aria-label="Placement profile complete">
            <div className="h-full rounded-full bg-brand-primary" style={{ width: `${prompt.percent}%` }} />
          </div>
          <span className="text-sm font-medium text-slate-700">{prompt.percent}%</span>
        </div>
      </div>
      <LinkButton to={prompt.to} rightIcon={ArrowRight} className="shrink-0">{prompt.action}</LinkButton>
    </section>
  );
}
