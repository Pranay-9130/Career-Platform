import React from 'react';
import { ArrowRight } from 'lucide-react';
import LinkButton from '@/components/common/LinkButton';
import { getStep, getStepLink } from '@/constants/journey';
import { STEP_ICONS } from './icons';

/**
 * "Next step" card. Pass a step object or a step id.
 * Shown at the bottom of tool pages and at the top of the dashboard.
 */
export default function NextStepCard({ step, stepId, isAuthenticated = true, label = 'Next step', className = '' }) {
  const current = step || getStep(stepId);
  if (!current) return null;

  const Icon = STEP_ICONS[current.id];

  return (
    <div
      className={`flex flex-col sm:flex-row sm:items-center gap-4 p-5 sm:p-6 bg-white rounded-card border border-brand-border ${className}`}
    >
      {Icon ? (
        <span className="flex items-center justify-center w-11 h-11 rounded-xl bg-brand-veryLight text-brand-primary shrink-0">
          <Icon className="w-5 h-5" aria-hidden="true" />
        </span>
      ) : null}
      <div className="flex-1 min-w-0">
        <p className="text-xs font-semibold text-brand-primary">
          {label}: step {current.number} of 5
        </p>
        <p className="mt-0.5 text-base font-semibold text-slate-900">{current.title}</p>
        <p className="mt-0.5 text-sm text-slate-600">{current.description}</p>
      </div>
      <LinkButton to={getStepLink(current, isAuthenticated)} rightIcon={ArrowRight} className="shrink-0">
        {current.cta}
      </LinkButton>
    </div>
  );
}
