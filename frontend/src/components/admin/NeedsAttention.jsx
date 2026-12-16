import React from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, Flag, FolderCheck, Mail, Megaphone, Plus } from 'lucide-react';

const SHORTCUTS = [
  { label: 'Post a job', to: '/admin/jobs', icon: Plus },
  { label: 'Email students', to: '/admin/emails', icon: Mail },
  { label: 'Write an announcement', to: '/admin/announcements', icon: Megaphone },
];

/** What is waiting on an admin today, then the jobs admins do most. */
export default function NeedsAttention({ stats, loading }) {
  const tasks = [
    { label: 'Projects to review', count: stats?.pending_submissions || 0, to: '/admin/projects', icon: FolderCheck },
    { label: 'Open project reports', count: stats?.flagged_reports || 0, to: '/admin/project-reports', icon: Flag },
  ];
  const waiting = tasks.filter((task) => task.count > 0);

  return (
    <section aria-label="Needs attention" className="flex flex-col rounded-2xl border border-slate-200 bg-white">
      <div className="border-b border-slate-100 px-5 py-4">
        <h2 className="text-sm font-semibold text-slate-900">Needs attention</h2>
      </div>
      <ul className="divide-y divide-slate-100">
        {loading ? (
          <li className="px-5 py-4"><span className="block h-4 w-40 animate-pulse rounded bg-slate-100" /></li>
        ) : waiting.length === 0 ? (
          <li className="px-5 py-4 text-sm text-slate-500">Nothing is waiting for you.</li>
        ) : (
          waiting.map(({ label, count, to, icon: Icon }) => (
            <li key={label}>
              <Link to={to} className="group flex items-center gap-3 px-5 py-3.5 text-sm transition-colors hover:bg-slate-50">
                <Icon className="h-4 w-4 text-amber-600" aria-hidden="true" />
                <span className="flex-1 font-medium text-slate-800">{label}</span>
                <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold tabular-nums text-amber-700">{count}</span>
                <ChevronRight className="h-4 w-4 text-slate-300 group-hover:text-slate-500" aria-hidden="true" />
              </Link>
            </li>
          ))
        )}
      </ul>
      <div className="mt-auto border-t border-slate-100 px-5 py-4">
        <p className="text-xs font-medium text-slate-500">Shortcuts</p>
        <div className="mt-2 flex flex-col gap-1">
          {SHORTCUTS.map(({ label, to, icon: Icon }) => (
            <Link key={label} to={to} className="-mx-2 flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900">
              <Icon className="h-4 w-4 text-slate-400" aria-hidden="true" />
              {label}
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
