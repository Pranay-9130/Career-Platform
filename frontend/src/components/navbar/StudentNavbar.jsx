import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Menu, Search, Shield } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import NotificationDropdown from './NotificationDropdown';
import AccountMenu from '@/components/nav/AccountMenu';
import PageTitle from '@/components/nav/PageTitle';

/**
 * Workspace top bar: page title (with a back link on detail pages), project
 * search that stays inside the workspace, notifications and the account menu.
 * Page titles come from constants/navigation.js.
 */
export default function StudentNavbar({ onToggleSidebar, menuButtonRef, showSearch = true }) {
  const [query, setQuery] = useState('');
  const navigate = useNavigate();
  const { user } = useAuth();

  const onSearch = (event) => {
    event.preventDefault();
    const q = query.trim();
    if (!q) return;
    navigate(`/projects?search=${encodeURIComponent(q)}`);
    setQuery('');
  };

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-brand-border bg-white px-3 sm:px-6 lg:px-8">
      {onToggleSidebar && (
        <button
          ref={menuButtonRef}
          type="button"
          onClick={onToggleSidebar}
          aria-label="Open menu"
          className="shrink-0 rounded-xl p-2 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 lg:hidden"
        >
          <Menu className="h-5 w-5" />
        </button>
      )}

      <div className="min-w-0 flex-1">
        <PageTitle />
      </div>

      {showSearch && (
      <form onSubmit={onSearch} role="search" className="relative hidden w-full max-w-xs md:block">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search projects"
          aria-label="Search projects"
          className="w-full rounded-xl border border-brand-border bg-slate-50 py-2 pl-9 pr-3 text-sm text-brand-text placeholder:text-slate-500 transition-colors focus:border-brand-primary focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
        />
      </form>
      )}

      <div className="flex shrink-0 items-center gap-1 sm:gap-2">
        {user?.role === 'ADMIN' && (
          <Link
            to="/admin/dashboard"
            className="hidden items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 sm:inline-flex"
          >
            <Shield className="h-4 w-4 text-slate-500" aria-hidden="true" />
            Admin console
          </Link>
        )}
        <NotificationDropdown />
        <AccountMenu />
      </div>
    </header>
  );
}
