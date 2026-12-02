import React from 'react';

/**
 * Standard top of every page: one title, one short line, optional actions.
 * Replaces the custom hero blocks each page used to build on its own.
 */
export default function PageHeader({ title, subtitle, actions, children, align = 'left', as: Heading = 'h1', className = '' }) {
  const centered = align === 'center';

  return (
    <header className={`${centered ? 'text-center' : ''} ${className}`}>
      <div
        className={`flex flex-col gap-4 ${
          centered ? 'items-center' : 'sm:flex-row sm:items-end sm:justify-between'
        }`}
      >
        <div className={centered ? 'max-w-2xl' : 'max-w-3xl'}>
          <Heading className="text-2xl sm:text-3xl font-display font-bold text-slate-900 tracking-tight">
            {title}
          </Heading>
          {subtitle ? (
            <p className="mt-2 text-sm sm:text-base text-slate-600 leading-relaxed">{subtitle}</p>
          ) : null}
        </div>
        {actions ? <div className="flex flex-wrap gap-3 shrink-0">{actions}</div> : null}
      </div>
      {children ? <div className="mt-6">{children}</div> : null}
    </header>
  );
}
