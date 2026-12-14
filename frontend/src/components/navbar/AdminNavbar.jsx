import React from 'react';
import { Link } from 'react-router-dom';
import { GraduationCap, Menu } from 'lucide-react';
import AccountMenu from '@/components/nav/AccountMenu';
import PageTitle from '@/components/nav/PageTitle';

/** Admin top bar: page title from constants/navigation.js, student view link, account menu. */
export default function AdminNavbar({ onToggleSidebar, menuButtonRef }) {
  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-brand-border bg-white px-3 sm:px-6 lg:px-8">
      {onToggleSidebar && (
        <button
          ref={menuButtonRef}
          type="button"
          onClick={onToggleSidebar}
          aria-label="Open admin menu"
          className="shrink-0 rounded-xl p-2 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 lg:hidden"
        >
          <Menu className="h-5 w-5" />
        </button>
      )}
      <div className="min-w-0 flex-1">
        <PageTitle />
      </div>
      <div className="flex shrink-0 items-center gap-1 sm:gap-2">
        <Link
          to="/dashboard"
          className="hidden items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 sm:inline-flex"
        >
          <GraduationCap className="h-4 w-4 text-slate-500" aria-hidden="true" />
          Student view
        </Link>
        <AccountMenu admin />
      </div>
    </header>
  );
}
