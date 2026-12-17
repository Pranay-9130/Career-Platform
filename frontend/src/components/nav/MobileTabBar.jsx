import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Menu } from 'lucide-react';
import { isItemActive } from '@/constants/navigation';
import { NAV_ICONS } from './icons';

// App style bottom tabs on phones and small tablets, like a native app.
// "More" opens the full menu drawer for everything else.
export const MOBILE_TABS = [
  { name: 'Home', path: '/dashboard', icon: 'dashboard', exact: true },
  { name: 'Jobs', path: '/jobs', icon: 'briefcase', hub: 'jobs' },
  { name: 'Projects', path: '/my-projects', icon: 'folder', hub: 'projects' },
  { name: 'Resume', path: '/ats-analyzer', icon: 'resume', hub: 'resume' },
];

export default function MobileTabBar({ onMore, moreOpen = false }) {
  const { pathname } = useLocation();
  const anyActive = MOBILE_TABS.some((tab) => isItemActive(tab, pathname));

  const itemClass = (active) =>
    `flex flex-1 flex-col items-center justify-center gap-0.5 pt-2 pb-1.5 text-[11px] font-semibold transition-colors focus:outline-none focus-visible:bg-slate-100 ${
      active ? 'text-brand-primary' : 'text-slate-500 hover:text-slate-800'
    }`;

  return (
    <nav
      aria-label="App tabs"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-brand-border bg-white/95 backdrop-blur lg:hidden"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      <ul className="mx-auto flex max-w-lg">
        {MOBILE_TABS.map((tab) => {
          const Icon = NAV_ICONS[tab.icon];
          const active = isItemActive(tab, pathname);
          return (
            <li key={tab.path} className="flex flex-1">
              <Link to={tab.path} aria-current={active ? 'page' : undefined} className={itemClass(active)}>
                <Icon className="h-6 w-6" strokeWidth={active ? 2.25 : 1.75} aria-hidden="true" />
                {tab.name}
              </Link>
            </li>
          );
        })}
        <li className="flex flex-1">
          <button
            type="button"
            onClick={onMore}
            aria-expanded={moreOpen}
            className={itemClass(moreOpen || !anyActive)}
          >
            <Menu className="h-6 w-6" strokeWidth={moreOpen || !anyActive ? 2.25 : 1.75} aria-hidden="true" />
            More
          </button>
        </li>
      </ul>
    </nav>
  );
}
