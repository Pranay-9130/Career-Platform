import React, { Suspense, useEffect, useState } from 'react';
import { Outlet, Link, useLocation } from 'react-router-dom';
import {
  Shield,
  LayoutDashboard,
  CheckSquare,
  Briefcase,
  Users,
  FileText,
  X,
  ExternalLink,
  GraduationCap,
  BookOpen,
  Megaphone,
  Mail,
  History,
  Flag,
  BarChart3,
  UserCog,
  Sparkles,
  Settings,
  Activity,
  Compass,
  PanelLeftClose,
  PanelLeftOpen,
  Route,
  Store,
  Building2,
} from 'lucide-react';
import { AdminNavbar } from '@/components/navbar';
import PageSkeleton from '@/components/common/PageSkeleton';
import { prefetchOnIdle } from '@/utils/prefetch';
import { adminPageImports } from '@/routes/pageImports';
import { browserStorage, readSidebarCollapsed, writeSidebarCollapsed } from '@/utils/sidebarPreference';

export default function AdminLayout() {
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => readSidebarCollapsed(browserStorage()));
  const location = useLocation();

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
    if (!mobileSidebarOpen) return undefined;

    const previousOverflow = document.body.style.overflow;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setMobileSidebarOpen(false);
    };

    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [mobileSidebarOpen]);

  const navSections = [
    {
      title: 'Platform Administration',
      items: [
        { name: 'Admin Dashboard', path: '/admin/dashboard', icon: LayoutDashboard },
        { name: 'Platform Metrics', path: '/admin/metrics', icon: BarChart3 },
        { name: 'Career Insights', path: '/admin/insights', icon: Compass },
        { name: 'Moderate Projects', path: '/admin/projects', icon: CheckSquare },
        { name: 'Live Projects', path: '/admin/project-catalog', icon: Sparkles },
        { name: 'Project Reports', path: '/admin/project-reports', icon: Flag },
        { name: 'Manage Jobs', path: '/admin/jobs', icon: Briefcase },
        { name: 'Students Directory', path: '/admin/students', icon: Users },
        { name: 'User Accounts', path: '/admin/users', icon: UserCog },
        { name: 'Resume Templates', path: '/admin/templates', icon: FileText },
        { name: 'Placement Preparation', path: '/admin/placement-preparation', icon: BookOpen },
        { name: 'Career Roles', path: '/admin/career-roles', icon: Route },
        { name: 'Feature Announcements', path: '/admin/announcements', icon: Megaphone },
        { name: 'Email Students', path: '/admin/emails', icon: Mail },
        { name: 'Action Log', path: '/admin/audit-log', icon: History },
        { name: 'Settings', path: '/admin/settings', icon: Settings },
        { name: 'Monitoring', path: '/admin/monitoring', icon: Activity },
        { name: 'Marketplace', path: '/admin/marketplace', icon: Store },
        { name: 'Colleges', path: '/admin/colleges', icon: Building2 },
      ],
    },
    {
      title: 'Quick Navigation',
      items: [
        { name: 'Student Workspace', path: '/dashboard', icon: GraduationCap },
        { name: 'Public Website', path: '/', icon: ExternalLink },
      ],
    },
  ];

  // compact: icons only (desktop sidebar folded); names stay for screen readers and tooltips.
  const renderNavLinks = ({ compact }) => (
    <div className={`${compact ? 'p-2' : 'p-3'} space-y-5`}>
      {navSections.map((section) => (
        <div key={section.title} className="space-y-1">
          <div className={`${compact ? 'sr-only' : ''} px-3 pb-1 text-[10px] font-bold tracking-wider text-slate-500 uppercase`}>
            {section.title}
          </div>
          <nav className="space-y-0.5" aria-label={section.title}>
            {section.items.map((item) => {
              const Icon = item.icon;
              const isActive = location.pathname === item.path;
              return (
                <Link
                  key={item.path}
                  to={item.path}
                  onClick={() => setMobileSidebarOpen(false)}
                  aria-current={isActive ? 'page' : undefined}
                  title={compact ? item.name : undefined}
                  className={`flex items-center gap-3 py-2.5 rounded-xl text-xs transition-all relative ${
                    compact ? 'justify-center px-0' : 'px-3'
                  } ${
                    isActive
                      ? 'bg-brand-veryLight text-brand-primary font-bold shadow-xs border-l-4 border-brand-primary'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 font-medium border-l-4 border-transparent'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 transition-colors ${
                      isActive ? 'text-brand-primary' : 'text-slate-400'
                    }`}
                  />
                  <span className={compact ? 'sr-only' : ''}>{item.name}</span>
                </Link>
              );
            })}
          </nav>
        </div>
      ))}
    </div>
  );

  return (
    <div className="min-h-screen flex bg-brand-bg text-brand-text">
      {/* Accessible Skip Link */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:px-4 focus:py-2.5 focus:bg-brand-primary focus:text-white focus:text-xs focus:font-bold focus:rounded-xl focus:shadow-2xl focus:outline-none focus:ring-2 focus:ring-white transition"
      >
        Skip to main content
      </a>

      {/* Desktop Persistent Admin Sidebar (folds down to icons) */}
      <aside className="hidden lg:flex w-64 data-[collapsed=true]:w-16 transition-[width] duration-200 border-r border-brand-border bg-white flex-col shrink-0 sticky top-0 h-screen"
        data-collapsed={collapsed ? 'true' : 'false'}
      >
        <div className={`h-16 flex items-center border-b border-brand-border ${collapsed ? 'justify-center px-2' : 'px-6'}`}>
          <Link
            to="/admin/dashboard"
            title={collapsed ? 'Admin Console' : undefined}
            className="flex items-center gap-2.5 font-display font-extrabold text-base text-slate-900 group"
          >
            <div className="w-8 h-8 rounded-xl bg-slate-900 text-white flex items-center justify-center text-xs font-bold shadow-sm shrink-0">
              <Shield className="w-4 h-4 text-brand-primary" />
            </div>
            <div className={collapsed ? 'sr-only' : 'flex flex-col'}>
              <span className="tracking-tight leading-none font-bold text-slate-900">
                Admin Console
              </span>
              <span className="text-[10px] font-bold text-brand-primary tracking-wider uppercase mt-1">
                Platform Moderation
              </span>
            </div>
          </Link>
        </div>
        <div id="admin-sidebar-nav" className="flex-1 overflow-y-auto overflow-x-hidden py-2">
          {renderNavLinks({ compact: collapsed })}
        </div>
        <div className={`border-t border-brand-border p-2 flex ${collapsed ? 'justify-center' : 'justify-end'}`}>
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-expanded={!collapsed}
            aria-controls="admin-sidebar-nav"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors focus:outline-none focus:ring-2 focus:ring-brand-primary"
          >
            {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer Backdrop & Sidebar */}
      {mobileSidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm transition-opacity"
            onClick={() => setMobileSidebarOpen(false)}
            aria-hidden="true"
          />
          <div className="relative w-64 max-w-[80vw] h-full bg-white border-r border-brand-border shadow-xl flex flex-col z-10 animate-in slide-in-from-left duration-200">
            <div className="h-16 flex items-center justify-between px-6 border-b border-brand-border">
              <Link
                to="/admin/dashboard"
                onClick={() => setMobileSidebarOpen(false)}
                className="flex items-center gap-2 font-display font-extrabold text-base text-slate-800"
              >
                <Shield className="w-4 h-4 text-brand-primary" />
                <span>Admin Console</span>
              </Link>
              <button
                type="button"
                onClick={() => setMobileSidebarOpen(false)}
                className="p-1 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors"
                aria-label="Close sidebar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">{renderNavLinks({ compact: false })}</div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <AdminNavbar onToggleSidebar={() => setMobileSidebarOpen(true)} />
        <main
          id="main-content"
          tabIndex="-1"
          className="flex-1 p-4 sm:p-6 lg:p-8 overflow-y-auto outline-none"
        >
          <Suspense key={location.pathname} fallback={<PageSkeleton />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
    </div>
  );
}
