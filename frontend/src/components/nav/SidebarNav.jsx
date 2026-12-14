import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { isItemActive } from '@/constants/navigation';
import { NAV_ICONS } from './icons';

/**
 * One sidebar menu for students and admins, drawn from constants/navigation.js.
 * compact: icons only (folded admin sidebar); names stay for screen readers.
 */
export default function SidebarNav({ sections, counts = {}, compact = false, onNavigate, label = 'Main menu' }) {
  const { pathname } = useLocation();

  return (
    <nav aria-label={label} className={compact ? 'px-2 py-3 space-y-4' : 'px-3 py-4 space-y-5'}>
      {sections.map((section, index) => (
        <div key={section.title || `section-${index}`}>
          {section.title && (
            <p className={compact ? 'sr-only' : 'px-3 pb-1.5 text-[11px] font-medium text-slate-400'}>{section.title}</p>
          )}
          {compact && index > 0 && <div className="mx-2 mb-3 border-t border-slate-100" aria-hidden="true" />}
          <ul className="space-y-0.5">
            {section.items.map((item) => {
              const Icon = NAV_ICONS[item.icon];
              const active = isItemActive(item, pathname);
              const count = item.badge ? counts[item.badge] : null;
              return (
                <li key={item.path}>
                  <Link
                    to={item.path}
                    onClick={onNavigate}
                    aria-current={active ? 'page' : undefined}
                    title={compact ? item.name : undefined}
                    className={`group flex h-10 items-center gap-3 rounded-xl text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary ${
                      compact ? 'justify-center px-0' : 'px-3'
                    } ${active ? 'bg-brand-veryLight text-brand-primary font-semibold' : 'text-slate-700 font-medium hover:bg-slate-100/70 hover:text-slate-900'}`}
                  >
                    {Icon && (
                      <Icon
                        className={`h-[18px] w-[18px] shrink-0 ${active ? 'text-brand-primary' : 'text-slate-500 group-hover:text-slate-700'}`}
                        strokeWidth={active ? 2.2 : 1.8}
                        aria-hidden="true"
                      />
                    )}
                    <span className={compact ? 'sr-only' : 'min-w-0 flex-1 truncate'}>{item.name}</span>
                    {!compact && count ? (
                      <span className={`rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${active ? 'bg-brand-primary text-white' : 'bg-slate-100 text-slate-600'}`}>
                        {count}
                      </span>
                    ) : !compact && item.step ? (
                      <span className={`text-[11px] font-semibold tabular-nums ${active ? 'text-brand-primary' : 'text-slate-400'}`} aria-label={`Step ${item.step}`}>
                        {item.step}
                      </span>
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
