import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { ArrowLeftRight, Building2, X } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { StudentNavbar } from '@/components/navbar';
import PageSkeleton from '@/components/common/PageSkeleton';
import LinkButton from '@/components/common/LinkButton';
import SidebarNav from '@/components/nav/SidebarNav';
import { PLACEMENT_SECTIONS, getPageKey } from '@/constants/navigation';
import { campusService } from '@/services/campusService';
import { institutionService } from '@/services/institutionService';
import { isPlacementStaff } from '@/utils/campus';
import { retryTransient } from '@/utils/retryTransient';
import { isColdStartError } from '@/services/apiWarmup';

function Logo({ onClick }) {
  return (
    <Link to="/placement" onClick={onClick} className="flex min-w-0 items-center gap-2" aria-label="Placement dashboard">
      <picture>
        <source srcSet="/logo.webp" type="image/webp" />
        <img src="/logo.png" alt="AspirePath" width="120" height="32" decoding="async" className="h-7 w-auto object-contain" />
      </picture>
    </Link>
  );
}

function CollegeChip({ overview }) {
  const colleges = overview?.colleges || [];
  if (!colleges.length) return null;
  return (
    <div className="mx-3 mt-3 flex items-center gap-2 rounded-xl border border-brand-border bg-slate-50 px-3 py-2.5">
      <Building2 className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
      <div className="min-w-0">
        <p className="text-[11px] text-slate-500">Placement cell</p>
        <p className="truncate text-sm font-semibold text-slate-900">
          {colleges.length === 1 ? colleges[0].name : `${colleges.length} colleges`}
        </p>
      </div>
    </div>
  );
}

function Footer({ onNavigate }) {
  return (
    <div className="border-t border-brand-border p-3">
      <Link
        to="/dashboard"
        onClick={onNavigate}
        className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100/70 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
      >
        <ArrowLeftRight className="h-4 w-4 text-slate-500" aria-hidden="true" />
        Student workspace
      </Link>
    </div>
  );
}

function NoAccess() {
  return (
    <div className="mx-auto mt-10 max-w-lg rounded-2xl border border-brand-border bg-white p-6 text-center">
      <h1 className="text-lg font-semibold text-slate-900">This dashboard is for placement staff</h1>
      <p className="mt-2 text-sm text-slate-600">
        Ask for staff access to your college on My college. If your college is not on AspirePath yet, you can add it.
      </p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        <LinkButton to="/my-college">Ask for staff access</LinkButton>
        <LinkButton to="/register-college" variant="outline">Add your college</LinkButton>
      </div>
    </div>
  );
}

/** Separate dashboard for college placement staff: its own sidebar, no student menus. */
export default function PlacementLayout() {
  const { user } = useAuth();
  const location = useLocation();
  const [staff, setStaff] = useState(null);
  const [overview, setOverview] = useState(null);
  const [overviewError, setOverviewError] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const menuButtonRef = useRef(null);
  const drawerRef = useRef(null);

  useEffect(() => {
    let live = true;
    if (!user) return undefined;
    if (user.role === 'ADMIN') {
      setStaff(true);
      return undefined;
    }
    // A sleeping API must not show real staff the "no access" page, so lost requests are retried.
    retryTransient(() => institutionService.getMine(), { isFinal: (error) => !live || !isColdStartError(error) })
      .then((mine) => live && setStaff(isPlacementStaff(user, mine)))
      .catch(() => live && setStaff(false));
    return () => { live = false; };
  }, [user]);

  const loadOverview = useCallback(async () => {
    setOverviewError(false);
    try {
      setOverview(await retryTransient(() => campusService.overview(), { isFinal: (error) => !isColdStartError(error) }));
    } catch {
      setOverview(null);
      setOverviewError(true);
    }
  }, []);

  useEffect(() => {
    if (staff) loadOverview();
  }, [staff, loadOverview, location.pathname]);

  useEffect(() => { setDrawerOpen(false); }, [location.pathname]);

  // Phone menu: Escape closes, focus stays inside, focus returns to the menu button.
  useEffect(() => {
    if (!drawerOpen) return undefined;
    const previous = document.body.style.overflow;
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
      document.body.style.overflow = previous;
      window.removeEventListener('keydown', onKey);
      button?.focus();
    };
  }, [drawerOpen]);

  const counts = { changes: overview?.pending_changes || null };
  const close = () => setDrawerOpen(false);

  return (
    <div className="flex min-h-screen bg-brand-bg text-brand-text">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-xl focus:bg-brand-primary focus:px-4 focus:py-2.5 focus:text-xs focus:font-bold focus:text-white focus:outline-none"
      >
        Skip to main content
      </a>

      {staff && (
        <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-brand-border bg-white lg:flex">
          <div className="flex h-16 items-center border-b border-brand-border px-5"><Logo /></div>
          <CollegeChip overview={overview} />
          <div className="flex-1 overflow-y-auto">
            <SidebarNav sections={PLACEMENT_SECTIONS} counts={counts} label="Placement dashboard" />
          </div>
          <Footer />
        </aside>
      )}

      {staff && drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="fixed inset-0 bg-slate-900/40" onClick={close} aria-hidden="true" />
          <div ref={drawerRef} className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col border-r border-brand-border bg-white shadow-modal">
            <div className="flex h-16 items-center justify-between border-b border-brand-border px-4">
              <Logo onClick={close} />
              <button type="button" onClick={close} aria-label="Close menu"
                className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900">
                <X className="h-5 w-5" />
              </button>
            </div>
            <CollegeChip overview={overview} />
            <div className="flex-1 overflow-y-auto">
              <SidebarNav sections={PLACEMENT_SECTIONS} counts={counts} onNavigate={close} label="Placement dashboard" />
            </div>
            <Footer onNavigate={close} />
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <StudentNavbar
          onToggleSidebar={staff ? () => setDrawerOpen(true) : undefined}
          menuButtonRef={menuButtonRef}
          showSearch={false}
        />
        <main id="main-content" tabIndex="-1" data-shell="placement" className="flex-1 overflow-y-auto p-4 outline-none sm:p-6 lg:p-8">
          {staff === null && <PageSkeleton />}
          {staff === false && <NoAccess />}
          {staff && (
            <Suspense key={getPageKey(location.pathname)} fallback={<PageSkeleton />}>
              <Outlet context={{ overview, overviewError, refreshOverview: loadOverview }} />
            </Suspense>
          )}
        </main>
      </div>
    </div>
  );
}
