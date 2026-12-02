import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';

/** A page section: heading, optional one-line subtitle, optional "see all" link. */
export default function Section({ id, title, subtitle, link, children, className = '' }) {
  const headingId = id ? `${id}-heading` : undefined;

  return (
    <section id={id} aria-labelledby={headingId} className={className}>
      {title ? (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between mb-5">
          <div>
            <h2 id={headingId} className="text-xl sm:text-2xl font-display font-bold text-slate-900 tracking-tight">
              {title}
            </h2>
            {subtitle ? <p className="mt-1 text-sm text-slate-600">{subtitle}</p> : null}
          </div>
          {link ? (
            <Link
              to={link.to}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-primary hover:text-blue-700 focus:outline-none focus-visible:underline"
            >
              {link.label}
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
          ) : null}
        </div>
      ) : null}
      {children}
    </section>
  );
}
