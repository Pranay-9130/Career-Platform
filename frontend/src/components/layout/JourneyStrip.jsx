import React from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2 } from 'lucide-react';
import { JOURNEY_STEPS, getStepLink } from '@/constants/journey';
import { STEP_ICONS } from './icons';

/**
 * The 5-step student journey as a row of cards.
 * `completed` is an object like { discover: true }. `activeId` highlights the next step.
 */
export default function JourneyStrip({ completed = {}, activeId, isAuthenticated = false, showDescriptions = true, className = '' }) {
  return (
    <ol className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 ${className}`}>
      {JOURNEY_STEPS.map((step) => {
        const Icon = STEP_ICONS[step.id];
        const isDone = Boolean(completed[step.id]);
        const isActive = activeId === step.id;

        return (
          <li key={step.id}>
            <Link
              to={getStepLink(step, isAuthenticated)}
              aria-current={isActive ? 'step' : undefined}
              className={`group flex h-full flex-col gap-2 p-4 rounded-card border bg-white transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary ${
                isActive ? 'border-brand-primary' : 'border-slate-200 hover:border-brand-light'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-xs font-semibold text-slate-500">
                  {Icon ? <Icon className="w-4 h-4 text-brand-primary" aria-hidden="true" /> : null}
                  Step {step.number}: {step.stage}
                </span>
                {isDone ? (
                  <CheckCircle2 className="w-4 h-4 text-brand-success" aria-label="Done" />
                ) : null}
              </div>
              <span className="text-sm font-semibold text-slate-900 group-hover:text-brand-primary">{step.title}</span>
              {showDescriptions ? <span className="text-xs text-slate-600 leading-relaxed">{step.description}</span> : null}
            </Link>
          </li>
        );
      })}
    </ol>
  );
}
