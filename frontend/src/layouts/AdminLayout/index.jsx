import React, { Suspense, useEffect, useRef, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { PanelLeftClose, PanelLeftOpen, Shield, X } from 'lucide-react';
import { AdminNavbar } from '@/components/navbar';
import PageSkeleton from '@/components/common/PageSkeleton';
import { prefetchOnIdle } from '@/utils/prefetch';
import { adminPageImports } from '@/routes/pageImports';
import { browserStorage, readSidebarCollapsed, writeSidebarCollapsed } from '@/utils/sidebarPreference';
import { ADMIN_SECTIONS, getPageKey } from '@/constants/navigation';
import SidebarNav from '@/components/nav/SidebarNav';
import { adminService } from '@/services/adminService';
import { ADMIN_STATS_EVENT } from '@/utils/adminStatsEvent';

function Brand({ compact = false, onClick }) {
  return (
    <Link to="/admin/dashboard" onClick={onClick} title={compact ? 'Admin console' : undefined} className="flex items-center gap-2.5">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-primary text-white">
        <Shield className="h-4 w-4" aria-hidden="true" />
      </span>
      <span className={compact ? 'sr-only' : 'leading-tight'}>
        <span className="block text-[14px] font-semibold text-slate-900">AspirePath</span>
        <span className="block text-[11px] font-medium text-slate-500">Admin console</span>
      </span>
    </Link>
  );
}

export default function AdminLayout() {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => readSidebarCollapsed(browserStorage()));
  const location = useLocation();
  const menuButtonRef = useRef(null);
  const drawerRef = useRef(null);
  // Counts beside "Review projects" and "Project reports". Only a hint: the pages show their own errors.
  const [counts, setCounts] = useState({});

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      writeSidebarCollapsed(browserStorage(), !prev);
      return !prev;
    });
  };

  useEffect(() => {
    prefetchOnIdle(adminPageImports);
  }, []);

  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    let current = true;
    adminService.getAdminStats().then((data) => { if (current) setCounts(data || {}); }).catch(() => {});
    return () => { current = false; };
  }, [location.pathname]);

  useEffect(() => {
    const onStats = (event) => setCounts(event.detail || {});
    window.addEventListener(ADMIN_STATS_EVENT, onStats);
    return () => window.removeEventListener(ADMIN_STATS_EVENT, onStats);
  }, []);

  useEffect(() => {
    if (!drawerOpen) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    drawerRef.current?.querySelector('a, button')?.focus();
    const onKey = (event) => {
      if (event.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    const button = menuButtonRef.current;
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKey);
      button?.focus();
    };
  }, [drawerOpen]);

  const closeDrawer = () => setDrawerOpen(false);

  return (
    <div className="admin-shell flex min-h-screen bg-brand-bg text-brand-text">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-xl focus:bg-brand-primary focus:px-4 focus:py-2.5 focus:text-xs focus:font-bold focus:text-white focus:outline-none"
      >
        Skip to main content
      </a>

      {/* Desktop sidebar (folds down to icons) */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-brand-border bg-white transition-[width] duration-200 data-[collapsed=true]:w-16 lg:flex"
        data-collapsed={collapsed ? 'true' : 'false'}
      >
        <div className={`flex h-16 items-center border-b border-brand-border ${collapsed ? 'justify-center px-2' : 'px-5'}`}>
          <Brand compact={collapsed} />
        </div>
        <div id="admin-sidebar-nav" className="flex-1 overflow-y-auto overflow-x-hidden">
          <SidebarNav sections={ADMIN_SECTIONS} counts={counts} compact={collapsed} label="Admin" />
        </div>
        <div className={`flex border-t border-brand-border p-2 ${collapsed ? 'justify-center' : 'justify-end'}`}>
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-expanded={!collapsed}
            aria-controls="admin-sidebar-nav"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
          >
            {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          </button>
        </div>
      </aside>

      {/* Phone menu: always full labels */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Admin menu">
          <div className="fixed inset-0 bg-slate-900/40" onClick={closeDrawer} aria-hidden="true" />
          <div ref={drawerRef} className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col border-r border-brand-border bg-white shadow-modal animate-in slide-in-from-left duration-200">
            <div className="flex h-16 items-center justify-between border-b border-brand-border px-4">
              <Brand onClick={closeDrawer} />
              <button
                type="button"
                onClick={closeDrawer}
                className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
                aria-label="Close menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">
              <SidebarNav sections={ADMIN_SECTIONS} counts={counts} compact={false} onNavigate={closeDrawer} label="Admin" />
            </div>
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <AdminNavbar onToggleSidebar={() => setDrawerOpen(true)} menuButtonRef={menuButtonRef} />
        <main id="main-content" tabIndex="-1" className="flex-1 overflow-y-auto p-4 outline-none sm:p-6 lg:p-8">
          <Suspense key={getPageKey(location.pathname)} fallback={<PageSkeleton />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
    </div>
  );
}
