import React, { useEffect, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { hubTabs, isTabActive } from '@/constants/navigation';

/**
 * Tabs drawn by the workspace above a group of related pages (Projects, Resume,
 * Jobs, Campus), so moving between them never needs the sidebar.
 */
export default function HubTabs({ staff = false }) {
  const { pathname } = useLocation();
  const hub = hubTabs(pathname, { staff });
  const activeRef = useRef(null);

  useEffect(() => {
    activeRef.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [pathname]);

  if (!hub) return null;

  return (
    <div className="sticky top-16 z-20 border-b border-brand-border bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/80">
      <nav aria-label={`${hub.label} pages`} className="flex gap-1 overflow-x-auto px-4 sm:px-6 lg:px-8 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {hub.tabs.map((tab) => {
          if (tab.crossLink) {
            return (
              <Link
                key={tab.path}
                to={tab.path}
                className="ml-auto inline-flex shrink-0 items-center gap-1 whitespace-nowrap px-3 py-3 text-sm font-medium text-slate-600 transition-colors hover:text-brand-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-primary"
              >
                {tab.name}
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            );
          }
          const active = isTabActive(tab, pathname);
          return (
            <Link
              key={tab.path}
              ref={active ? activeRef : undefined}
              to={tab.path}
              aria-current={active ? 'page' : undefined}
              className={`relative shrink-0 whitespace-nowrap px-3 py-3 text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-primary ${
                active ? 'font-semibold text-brand-primary' : 'font-medium text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.name}
              <span
                aria-hidden="true"
                className={`absolute inset-x-3 -bottom-px h-0.5 rounded-full ${active ? 'bg-brand-primary' : 'bg-transparent'}`}
              />
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
