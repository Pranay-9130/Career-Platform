import React from 'react';
import LinkButton from './LinkButton';

/** One icon, one line, one button. Use whenever a list or panel has nothing to show. */
export default function EmptyState({ icon: Icon, title, text, action, className = '' }) {
  return (
    <div className={`p-8 sm:p-10 text-center bg-white rounded-card border border-slate-200 ${className}`}>
      {Icon ? <Icon className="w-9 h-9 text-slate-300 mx-auto mb-3" aria-hidden="true" /> : null}
      {title ? <h3 className="text-sm font-semibold text-slate-900">{title}</h3> : null}
      {text ? <p className="mt-1 text-sm text-slate-600 max-w-md mx-auto">{text}</p> : null}
      {action ? (
        <div className="mt-4">
          <LinkButton to={action.to} size="sm" variant={action.variant || 'outline'}>
            {action.label}
          </LinkButton>
        </div>
      ) : null}
    </div>
  );
}
