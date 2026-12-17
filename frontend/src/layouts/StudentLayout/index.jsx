import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { ExternalLink, X } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { StudentNavbar } from '@/components/navbar';
import { dashboardService } from '@/services/dashboardService';
import PageSkeleton from '@/components/common/PageSkeleton';
import { prefetchOnIdle } from '@/utils/prefetch';
import { studentPageImports, publicPageImports } from '@/routes/pageImports';
import Alert from '@/components/common/Alert';
import { clearDeletionCancelled, peekDeletionCancelled } from '@/utils/accountDeletion';
import { institutionService } from '@/services/institutionService';
import { isPlacementStaff } from '@/utils/campus';
import { WORKSPACE_SECTIONS, getPageKey, initials } from '@/constants/navigation';
import SidebarNav from '@/components/nav/SidebarNav';
import HubTabs from '@/components/nav/HubTabs';
import MobileTabBar from '@/components/nav/MobileTabBar';

function Logo({ onClick, small = false }) {
  return (
    <Link to="/dashboard" onClick={onClick} className="flex min-w-0 items-center" aria-label="AspirePath dashboard">
      <picture>
        <source srcSet="/logo.webp" type="image/webp" />
        <img src="/logo.png" alt="AspirePath" width="120" height="32" decoding="async" className={`${small ? 'h-7' : 'h-8'} w-auto object-contain`} />
      </picture>
    </Link>
  );
}

function UserCard({ user, onNavigate }) {
  const name = user?.full_name || '';
  return (
    <div className="space-y-1 border-t border-brand-border p-3">
      <Link
        to="/profile"
        onClick={onNavigate}
        className="flex items-center gap-3 rounded-xl p-2 transition-colors hover:bg-slate-100/70 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
      >
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-veryLight text-xs font-semibold text-brand-primary">
          {initials(name)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold text-slate-900">{name || 'Your profile'}</span>
          <span className="block truncate text-xs text-slate-500">{user?.headline || user?.email || ''}</span>
        </span>
      </Link>
      {user?.username && (
        <Link
          to={`/u/${user.username}`}
          target="_blank"
          rel="noopener noreferrer"
          onClick={onNavigate}
          className="flex items-center justify-between rounded-lg px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100/70 hover:text-slate-900"
        >
          My public profile
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="sr-only">(opens in a new tab)</span>
        </Link>
      )}
    </div>
  );
}

export default function StudentLayout() {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [deletionCancelled, setDeletionCancelled] = useState(() => peekDeletionCancelled());
  const [counts, setCounts] = useState({ projects: null, applications: null, saved: null });
  const [staff, setStaff] = useState(false);
  const location = useLocation();
  const { user } = useAuth();
  const menuButtonRef = useRef(null);
  const drawerRef = useRef(null);

  useEffect(() => {
    if (deletionCancelled) clearDeletionCancelled();
  }, [deletionCancelled]);

  // The placement dashboard link only shows for approved placement staff (or admins).
  useEffect(() => {
    let live = true;
    if (!user) return undefined;
    if (user.role === 'ADMIN') {
      setStaff(true);
      return undefined;
    }
    institutionService.getMine()
      .then((mine) => live && setStaff(isPlacementStaff(user, mine)))
      .catch(() => live && setStaff(false));
    return () => { live = false; };
  }, [user]);

  const fetchCounts = useCallback(async () => {
    if (!user) return;
    try {
      const summary = await dashboardService.getSummary();
      if (summary?.stats) {
        setCounts({
          projects: summary.stats.projects_count ?? 0,
          applications: summary.stats.active_applications_count ?? 0,
          saved: summary.stats.saved_items_count ?? 0,
        });
      }
    } catch (err) {
      console.error('Failed to load workspace counts for sidebar:', err);
    }
  }, [user]);

  useEffect(() => {
    fetchCounts();
    const onUpdate = () => fetchCounts();
    window.addEventListener('workspace-counts-updated', onUpdate);
    return () => window.removeEventListener('workspace-counts-updated', onUpdate);
  }, [fetchCounts]);

  // Load the other pages' code in the background so menu clicks open at once.
  useEffect(() => {
    prefetchOnIdle(studentPageImports);
    prefetchOnIdle(publicPageImports);
  }, []);

  // Close the phone menu whenever the page changes.
  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname]);

  // Phone menu: lock scroll, Escape closes, focus stays inside, focus returns to the menu button.
  useEffect(() => {
    if (!drawerOpen) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const panel = drawerRef.current;
    panel?.querySelector('a, button')?.focus();
    const onKey = (event) => {
      if (event.key === 'Escape') {
        setDrawerOpen(false);
        return;
      }
      if (event.key !== 'Tab' || !panel) return;
      const focusable = panel.querySelectorAll('a[href], button:not([disabled])');
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    const button = menuButtonRef.current;
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKey);
      button?.focus();
    };
  }, [drawerOpen]);

  // Staff get a link to their separate placement dashboard in the Campus group.
  const sections = useMemo(() => WORKSPACE_SECTIONS.map((section) => (
    section.title === 'Campus' && staff
      ? { ...section, items: [...section.items, { name: 'Placement dashboard', path: '/placement', icon: 'building' }] }
      : section
  )), [staff]);

  const closeDrawer = () => setDrawerOpen(false);

  return (
    <div className="flex min-h-screen bg-brand-bg text-brand-text">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-xl focus:bg-brand-primary focus:px-4 focus:py-2.5 focus:text-xs focus:font-bold focus:text-white focus:outline-none"
      >
        Skip to main content
      </a>

      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-brand-border bg-white lg:flex">
        <div className="flex h-16 items-center border-b border-brand-border px-5">
          <Logo />
        </div>
        <div className="flex-1 overflow-y-auto">
          <SidebarNav sections={sections} counts={counts} label="Workspace" />
        </div>
        <UserCard user={user} />
      </aside>

      {/* Phone menu: the same sidebar in a drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="fixed inset-0 bg-slate-900/40" onClick={closeDrawer} aria-hidden="true" />
          <div ref={drawerRef} className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col border-r border-brand-border bg-white shadow-modal animate-in slide-in-from-left duration-200">
            <div className="flex h-16 items-center justify-between border-b border-brand-border px-4">
              <Logo onClick={closeDrawer} small />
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
              <SidebarNav sections={sections} counts={counts} onNavigate={closeDrawer} label="Workspace" />
            </div>
            <UserCard user={user} onNavigate={closeDrawer} />
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <StudentNavbar onToggleSidebar={() => setDrawerOpen(true)} menuButtonRef={menuButtonRef} />
        <HubTabs staff={staff} />
        <main id="main-content" tabIndex="-1" data-shell="workspace" className="flex-1 overflow-y-auto p-4 pb-28 outline-none sm:p-6 sm:pb-28 lg:p-8">
          {deletionCancelled && (
            <Alert
              variant="success"
              title="Your account will not be deleted"
              onClose={() => setDeletionCancelled(false)}
              className="mx-auto mb-6 max-w-6xl"
            >
              You signed in during the 30-day period, so the deletion request is cancelled.
            </Alert>
          )}
          <Suspense key={getPageKey(location.pathname)} fallback={<PageSkeleton />}>
            <Outlet context={{ refreshSidebarCounts: fetchCounts }} />
          </Suspense>
        </main>
      </div>

      <MobileTabBar onMore={() => setDrawerOpen(true)} moreOpen={drawerOpen} />
    </div>
  );
}
