import React, { Suspense, useState, useEffect, useCallback } from 'react';
import { Outlet, Link, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  FolderGit2,
  Send,
  Bookmark,
  User,
  X,
  ShieldCheck,
  ExternalLink,
  ChevronRight,
  Briefcase,
  Compass,
  FileCheck,
  BrainCircuit,
  BookOpen,
  GraduationCap,
  ScanSearch,
  Store,
  Library,
  Building2,
  ClipboardList,
  Landmark,
  Users,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { StudentNavbar } from '@/components/navbar';
import { dashboardService } from '@/services/dashboardService';
import { FilePenLine } from 'lucide-react';
import PageSkeleton from '@/components/common/PageSkeleton';
import { prefetchOnIdle } from '@/utils/prefetch';
import { studentPageImports, publicPageImports } from '@/routes/pageImports';
import Alert from '@/components/common/Alert';
import { clearDeletionCancelled, peekDeletionCancelled } from '@/utils/accountDeletion';
import { institutionService } from '@/services/institutionService';
import { isPlacementStaff } from '@/utils/campus';

export default function StudentLayout() {
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [deletionCancelled, setDeletionCancelled] = useState(() => peekDeletionCancelled());
  useEffect(() => {
    if (deletionCancelled) clearDeletionCancelled();
  }, [deletionCancelled]);
  const [counts, setCounts] = useState({ projects: null, applications: null, saved: null });
  const location = useLocation();
  const { user } = useAuth();
  const [staff, setStaff] = useState(false);

  // Placement cell link only for approved placement staff (or admins).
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
      setCounts((prev) => ({
        projects: prev.projects ?? 0,
        applications: prev.applications ?? 0,
        saved: prev.saved ?? 0,
      }));
    }
  }, [user]);

  useEffect(() => {
    fetchCounts();
    const handleWorkspaceUpdate = () => {
      fetchCounts();
    };
    window.addEventListener('workspace-counts-updated', handleWorkspaceUpdate);
    return () => {
      window.removeEventListener('workspace-counts-updated', handleWorkspaceUpdate);
    };
  }, [fetchCounts]);

  // Load the other pages' code in the background so sidebar clicks open at once.
  useEffect(() => {
    prefetchOnIdle(studentPageImports);
    prefetchOnIdle(publicPageImports);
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

  // Sidebar groups. Step items follow the journey order in constants/journey.js.
  const navSections = [
    {
      title: null,
      items: [
        {
          name: 'Dashboard',
          path: '/dashboard',
          icon: LayoutDashboard,
        },
      ],
    },
    {
      title: 'Your 5 steps',
      items: [
        {
          name: 'Career Discovery',
          step: 1,
          path: '/career-discovery',
          icon: Compass,
        },
        {
          name: 'Skill Intelligence',
          step: 2,
          path: '/skill-intelligence',
          icon: BrainCircuit,
        },
        {
          name: 'My projects',
          step: 3,
          path: '/my-projects',
          icon: FolderGit2,
          badge: counts.projects ? String(counts.projects) : null,
        },
        {
          name: 'ATS Resume Analyzer',
          step: 4,
          path: '/ats-analyzer',
          icon: ScanSearch,
        },
        {
          name: 'Find jobs',
          step: 5,
          path: '/jobs',
          icon: Briefcase,
        },
      ],
    },
    {
      title: 'More tools',
      items: [
        {
          name: 'Placement Preparation',
          path: '/placement-preparation',
          icon: BookOpen,
        },
        {
          name: 'Resume Builder',
          path: '/resume-builder',
          icon: FilePenLine,
        },
        {
          name: 'Resume Templates',
          path: '/templates',
          icon: FileCheck,
        },
        {
          name: 'College Survival Kit',
          path: '/college-survival-kit',
          icon: GraduationCap,
        },
        {
          name: 'Browse projects',
          path: '/projects',
          icon: FolderGit2,
        },
        {
          name: 'Marketplace',
          path: '/marketplace',
          icon: Store,
        },
      ],
    },
    {
      title: 'My stuff',
      items: [
        {
          name: 'My applications',
          path: '/applications',
          icon: Send,
          badge: counts.applications ? String(counts.applications) : null,
        },
        {
          name: 'Saved',
          path: '/saved',
          icon: Bookmark,
          badge: counts.saved ? String(counts.saved) : null,
        },
        {
          name: 'My library',
          path: '/library',
          icon: Library,
        },
        {
          name: 'My college',
          path: '/my-college',
          icon: Building2,
        },
        {
          name: 'Placement profile',
          path: '/placement-profile',
          icon: ClipboardList,
        },
        {
          name: 'Campus placements',
          path: '/campus-placements',
          icon: Landmark,
        },
        ...(staff ? [{
          name: 'Placement cell',
          path: '/placement-cell',
          icon: Users,
        }] : []),
        {
          name: 'Profile',
          path: '/profile',
          icon: User,
        },
      ],
    },
  ];

  const getInitials = (name) => {
    if (!name) return 'ST';
    return name
      .split(' ')
      .map((part) => part[0])
      .join('')
      .substring(0, 2)
      .toUpperCase();
  };

  const displayName = user?.full_name || 'Student';
  const displayHeadline = user?.headline || 'Computer Science Student';

  const isPathActive = (path) =>
    location.pathname === path || (path !== '/dashboard' && location.pathname.startsWith(`${path}/`));

  const renderNavLinks = () => (
    <div className="p-3 space-y-5">
      {navSections.map((section, sectionIndex) => (
        <div key={section.title || `section-${sectionIndex}`}>
          {section.title ? (
            <p className="px-3 pb-1.5 text-xs font-semibold text-slate-500">{section.title}</p>
          ) : null}
          <nav className="space-y-0.5" aria-label={section.title || 'Dashboard'}>
            {section.items.map((item) => {
              const Icon = item.icon;
              const isActive = isPathActive(item.path);
              return (
                <Link
                  key={item.path}
                  to={item.path}
                  onClick={() => setMobileSidebarOpen(false)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary ${
                    isActive
                      ? 'bg-brand-veryLight text-brand-primary font-semibold'
                      : 'text-slate-700 hover:bg-slate-50 hover:text-slate-900 font-medium'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    {item.step ? (
                      <span
                        className={`flex items-center justify-center w-5 h-5 rounded-full text-[11px] font-bold shrink-0 ${
                          isActive ? 'bg-brand-primary text-white' : 'bg-slate-100 text-slate-600'
                        }`}
                        aria-label={`Step ${item.step}`}
                      >
                        {item.step}
                      </span>
                    ) : (
                      <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-brand-primary' : 'text-slate-400'}`} aria-hidden="true" />
                    )}
                    <span className="truncate">{item.name}</span>
                  </span>

                  {item.badge ? (
                    <span
                      className={`text-[11px] font-semibold px-1.5 py-0.5 rounded-full shrink-0 ${
                        isActive ? 'bg-brand-primary text-white' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {item.badge}
                    </span>
                  ) : null}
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

      {/* Desktop Persistent Sidebar */}
      <aside className="hidden lg:flex w-64 border-r border-brand-border bg-white flex-col shrink-0 sticky top-0 h-screen">
        {/* Brand Header */}
        <div className="h-16 flex items-center px-4 border-b border-brand-border justify-between">
          <Link
            to="/dashboard"
            className="flex items-center gap-2 group min-w-0"
          >
            <picture>
              <source srcSet="/logo.webp" type="image/webp" />
              <img
                src="/logo.png"
                alt="AspirePath"
                width="120"
                height="32"
                decoding="async"
                className="h-8 w-auto object-contain transition-transform group-hover:scale-[1.02]"
              />
            </picture>
          </Link>
        </div>

        {/* Navigation list */}
        <div className="flex-1 overflow-y-auto py-2">{renderNavLinks()}</div>

        {/* Sidebar Footer User Card */}
        <div className="p-3 border-t border-brand-border bg-slate-50/60 space-y-2">
          <Link
            to="/profile"
            className="flex items-center gap-3 p-2 rounded-xl hover:bg-white hover:shadow-xs border border-transparent hover:border-brand-border transition-all"
          >
            <div className="w-9 h-9 rounded-full bg-brand-veryLight border border-brand-border text-brand-primary flex items-center justify-center font-bold text-xs shrink-0">
              {getInitials(displayName)}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1">
                <p className="text-xs font-bold text-brand-text truncate">
                  {displayName}
                </p>
                {user?.is_verified && (
                  <ShieldCheck className="w-3.5 h-3.5 text-brand-primary shrink-0" />
                )}
              </div>
              <p className="text-[11px] text-slate-500 truncate">
                {displayHeadline}
              </p>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
          </Link>

          {user?.username && (
            <Link
              to={`/u/${user.username}`}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-brand-primary hover:bg-brand-veryLight transition-colors"
            >
              <span>My public profile</span>
              <ExternalLink className="w-3 h-3" />
            </Link>
          )}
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

          <div className="relative w-72 max-w-[85vw] h-full bg-white border-r border-brand-border shadow-2xl flex flex-col z-10 animate-in slide-in-from-left duration-200">
            <div className="h-16 flex items-center justify-between px-4 border-b border-brand-border">
              <Link
                to="/dashboard"
                onClick={() => setMobileSidebarOpen(false)}
                className="flex items-center gap-2 group min-w-0"
              >
                <picture>
                  <source srcSet="/logo.webp" type="image/webp" />
                  <img
                    src="/logo.png"
                    alt="AspirePath"
                    width="105"
                    height="28"
                    decoding="async"
                    className="h-7 w-auto object-contain"
                  />
                </picture>
              </Link>
              <button
                type="button"
                onClick={() => setMobileSidebarOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:text-brand-text hover:bg-slate-100 transition-colors"
                aria-label="Close sidebar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto">{renderNavLinks()}</div>

            <div className="p-3 border-t border-brand-border bg-slate-50/60">
              <Link
                to="/profile"
                onClick={() => setMobileSidebarOpen(false)}
                className="flex items-center gap-3 p-2 rounded-xl hover:bg-white"
              >
                <div className="w-8 h-8 rounded-full bg-brand-veryLight border border-brand-border text-brand-primary flex items-center justify-center font-bold text-xs">
                  {getInitials(displayName)}
                </div>
                <div className="flex-1 min-w-0 text-xs">
                  <p className="font-bold text-brand-text truncate">{displayName}</p>
                  <p className="text-[11px] text-slate-500">Profile</p>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400" />
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <StudentNavbar onToggleSidebar={() => setMobileSidebarOpen(true)} />
        <main
          id="main-content"
          tabIndex="-1"
          className="flex-1 p-4 sm:p-6 lg:p-8 overflow-y-auto outline-none"
        >
          {deletionCancelled && (
            <Alert
              variant="success"
              title="Your account will not be deleted"
              onClose={() => setDeletionCancelled(false)}
              className="max-w-6xl mx-auto mb-6"
            >
              You signed in during the 30-day period, so the deletion request is cancelled.
            </Alert>
          )}
          <Suspense key={location.pathname} fallback={<PageSkeleton />}>
            <Outlet context={{ refreshSidebarCounts: fetchCounts }} />
          </Suspense>
        </main>
      </div>
    </div>
  );
}
