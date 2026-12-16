import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';

/**
 * A row of headline numbers in one panel, split by thin lines.
 * items: [{ label, value, hint, to, attention }]; attention marks a number that needs action.
 */
export default function AdminStatStrip({ items, loading = false, label = 'Key numbers' }) {
  return (
    <section aria-label={label} className="grid grid-cols-2 overflow-hidden rounded-2xl border border-slate-200 bg-white lg:grid-cols-4">
      {items.map((item, index) => {
        const body = (
          <>
            <span className="flex items-center gap-2 text-[13px] font-medium text-slate-500">
              {item.attention && !loading && <span className="h-1.5 w-1.5 rounded-full bg-amber-500" aria-hidden="true" />}
              {item.label}
              {item.to && <ArrowUpRight className="ml-auto h-3.5 w-3.5 text-slate-300 transition-colors group-hover:text-slate-600" aria-hidden="true" />}
            </span>
            <span className="mt-3 block font-display text-[32px] font-semibold leading-none tracking-tight text-slate-900 tabular-nums">
              {loading ? <span className="inline-block h-8 w-12 animate-pulse rounded-md bg-slate-100 align-middle" aria-label="Loading" /> : item.value}
            </span>
            {item.hint && <span className="mt-2 block text-xs text-slate-500">{item.hint}</span>}
          </>
        );
        const edge = [
          index % 2 === 1 ? 'border-l border-slate-200' : '',
          index >= 2 ? 'border-t border-slate-200 lg:border-t-0' : '',
          index % 4 !== 0 ? 'lg:border-l lg:border-slate-200' : 'lg:border-l-0',
        ].join(' ');
        const cell = `group block p-5 sm:p-6 ${edge}`;
        return item.to ? (
          <Link key={item.label} to={item.to} className={`${cell} transition-colors hover:bg-slate-50 focus:outline-none focus-visible:bg-slate-50`}>
            {body}
          </Link>
        ) : (
          <div key={item.label} className={cell}>{body}</div>
        );
      })}
    </section>
  );
}
