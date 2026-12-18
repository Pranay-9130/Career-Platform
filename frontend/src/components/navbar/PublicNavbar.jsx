import React, { useEffect, useState, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Menu,
  X,
  ArrowRight,
  LayoutDashboard,
  LogOut,
  FolderGit2,
  PlusCircle,
  Send,
  User,
  ExternalLink,
  ChevronDown,
  Compass,
  Target,
  FileCheck2,
  BookOpen,
  Calculator,
  Smartphone,
} from 'lucide-react';
import { LinkButton, AppLink } from '@/components/common';
import { useAuth } from '@/context/AuthContext';
import { getDashboardPath } from '@/utils/navigation';

/*
 * Tools menu. Names are the module names students already know.
 * Keep these literal: test/featuresNavbar.test.mjs checks the names and /features/* links.
 * Descriptions match frontend/src/constants/journey.js.
 */
const TOOL_LINKS = [
  {
    name: 'Career Discovery',
    description: 'Answer a few questions and get a personal roadmap.',
    path: '/features/career-discovery',
    icon: Compass,
  },
  {
    name: 'Skill Intelligence',
    description: 'Pick a job role and see which skills you still need.',
    path: '/features/skill-intelligence',
    icon: Target,
  },
  {
    name: 'ATS Resume Analyzer',
    description: 'Upload your resume and get clear tips to improve it.',
    path: '/features/ats-analyzer',
    icon: FileCheck2,
  },
  {
    name: 'Placement Preparation',
    description: 'Practise common interview questions for your role.',
    path: '/features/placement-preparation',
    icon: BookOpen,
  },
  {
    name: 'College Survival Kit',
    description: 'Attendance, CGPA, eligibility and salary calculators.',
    path: '/features/college-survival-kit',
    icon: Calculator,
  },
];

const MAIN_LINKS = [
  { name: 'Projects', path: '/projects' },
  { name: 'Jobs', path: '/jobs' },
  { name: 'Templates', path: '/templates' },
  { name: 'About', path: '/about' },
];

const TOOL_PATH_PREFIXES = [
  '/features',
  '/career-discovery',
  '/ats-analyzer',
  '/skill-intelligence',
  '/placement-preparation',
  '/college-survival-kit',
];

const linkBase =
  'px-3 py-2 rounded-lg text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary';
const linkIdle = 'text-slate-600 hover:text-brand-primary hover:bg-slate-50';
const linkActive = 'text-brand-primary bg-brand-veryLight font-semibold';

function getInitials(name) {
  if (!name) return 'ST';
  return name
    .split(' ')
    .map((part) => part[0])
    .join('')
    .substring(0, 2)
    .toUpperCase();
}

export default function PublicNavbar() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [toolsMenuOpen, setToolsMenuOpen] = useState(false);
  const [logoError, setLogoError] = useState(false);

  const userMenuRef = useRef(null);
  const toolsMenuRef = useRef(null);

  const location = useLocation();
  const { isAuthenticated, user, logout } = useAuth();

  useEffect(() => {
    setMobileMenuOpen(false);
    setUserMenuOpen(false);
    setToolsMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!mobileMenuOpen) return undefined;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [mobileMenuOpen]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target)) setUserMenuOpen(false);
      if (toolsMenuRef.current && !toolsMenuRef.current.contains(e.target)) setToolsMenuOpen(false);
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setUserMenuOpen(false);
        setToolsMenuOpen(false);
        setMobileMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const isActive = (path) => {
    if (path === '/') return location.pathname === '/';
    return location.pathname === path || location.pathname.startsWith(`${path}/`);
  };
  const isToolsActive = TOOL_PATH_PREFIXES.some((prefix) => location.pathname.startsWith(prefix));

  const displayName = user?.full_name || 'Student';
  const displayEmail = user?.email || '';
  const isAdmin = user?.role === 'ADMIN';

  const accountLinks = [
    { name: 'Dashboard', path: getDashboardPath(user), icon: LayoutDashboard },
    ...(!isAdmin
      ? [
          { name: 'My projects', path: '/my-projects', icon: FolderGit2 },
          { name: 'Add a project', path: '/projects/submit', icon: PlusCircle },
          { name: 'My applications', path: '/applications', icon: Send },
        ]
      : []),
    { name: 'Profile', path: '/profile', icon: User },
  ];

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
        {/* Logo (markup unchanged; pinned by tests) */}
        <Link to="/" className="flex items-center gap-2.5 group shrink-0" aria-label="AspirePath Home">
          {!logoError ? (
            <picture>
              <source srcSet="/logo.webp" type="image/webp" />
              <img
                src="/logo.png"
                alt="AspirePath"
                width="140"
                height="36"
                onError={() => setLogoError(true)}
                className="h-9 w-auto max-h-9 object-contain"
              />
            </picture>
          ) : (
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-brand-primary flex items-center justify-center text-white font-extrabold text-sm shadow-xs">
                A
              </div>
              <span className="font-display font-extrabold text-xl tracking-tight text-slate-900">
                Aspire<span className="text-brand-primary">Path</span>
              </span>
            </div>
          )}
        </Link>

        {/* Desktop navigation */}
        <nav aria-label="Main" className="hidden lg:flex items-center gap-1">
          <Link
            to="/"
            aria-current={isActive('/') ? 'page' : undefined}
            className={`${linkBase} ${isActive('/') ? linkActive : linkIdle}`}
          >
            Home
          </Link>

          <div className="relative" ref={toolsMenuRef}>
            <button
              type="button"
              onClick={() => setToolsMenuOpen((open) => !open)}
              aria-expanded={toolsMenuOpen}
              aria-controls="tools-menu"
              className={`${linkBase} flex items-center gap-1 ${isToolsActive ? linkActive : linkIdle}`}
            >
              Tools
              <ChevronDown
                className={`w-4 h-4 transition-transform ${toolsMenuOpen ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
            </button>

            {toolsMenuOpen && (
              <div
                id="tools-menu"
                className="absolute top-full left-0 mt-2 w-[360px] bg-white rounded-card border border-slate-200 shadow-modal p-2 z-50"
              >
                <ul className="space-y-0.5">
                  {TOOL_LINKS.map((tool) => (
                    <li key={tool.path}>
                      <Link
                        to={tool.path}
                        className="flex items-start gap-3 p-3 rounded-xl hover:bg-brand-veryLight focus:outline-none focus-visible:bg-brand-veryLight"
                      >
                        <tool.icon className="w-5 h-5 mt-0.5 text-brand-primary shrink-0" aria-hidden="true" />
                        <span>
                          <span className="block text-sm font-semibold text-slate-900">{tool.name}</span>
                          <span className="block text-xs text-slate-600 mt-0.5">{tool.description}</span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {MAIN_LINKS.map((link) => (
            <Link
              key={link.path}
              to={link.path}
              aria-current={isActive(link.path) ? 'page' : undefined}
              className={`${linkBase} ${isActive(link.path) ? linkActive : linkIdle}`}
            >
              {link.name}
            </Link>
          ))}
        </nav>

        {/* Account area */}
        <div className="flex items-center gap-2">
          <AppLink
            aria-label="Get the app"
            className="inline-flex items-center gap-1.5 rounded-full border border-brand-primary/40 bg-brand-veryLight px-2.5 py-1.5 lg:px-3 text-sm font-semibold text-brand-primary hover:border-brand-primary hover:bg-white whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
          >
            <Smartphone className="w-4 h-4" aria-hidden="true" />
            <span className="hidden min-[400px]:inline lg:hidden">App</span>
            <span className="hidden lg:inline">Get the app</span>
          </AppLink>
          {isAuthenticated && (
            <LinkButton to={getDashboardPath(user)} size="sm" className="hidden sm:inline-flex whitespace-nowrap font-semibold">
              {user?.role === 'ADMIN' ? 'Admin console' : 'Dashboard'}
            </LinkButton>
          )}
          {isAuthenticated ? (
            <div className="relative" ref={userMenuRef}>
              <button
                type="button"
                onClick={() => setUserMenuOpen((open) => !open)}
                aria-expanded={userMenuOpen}
                aria-controls="account-menu"
                aria-label="Account menu"
                className="flex items-center gap-2 p-1.5 rounded-xl border border-slate-200 hover:border-brand-light transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
              >
                <span className="w-8 h-8 rounded-lg bg-brand-primary text-white flex items-center justify-center font-semibold text-xs">
                  {getInitials(displayName)}
                </span>
                <span className="hidden lg:block text-sm font-medium text-slate-800 truncate max-w-[120px]">
                  {displayName}
                </span>
                <ChevronDown className="w-4 h-4 text-slate-400" aria-hidden="true" />
              </button>

              {userMenuOpen && (
                <div
                  id="account-menu"
                  className="absolute right-0 mt-2 w-60 bg-white rounded-card border border-slate-200 shadow-modal py-2 z-50"
                >
                  <div className="px-4 py-2 border-b border-slate-100">
                    <p className="text-sm font-semibold text-slate-900 truncate">{displayName}</p>
                    <p className="text-xs text-slate-500 truncate">{displayEmail}</p>
                  </div>
                  <ul className="py-1">
                    {accountLinks.map((item) => (
                      <li key={item.path}>
                        <Link
                          to={item.path}
                          className="flex items-center gap-2.5 px-4 py-2 text-sm text-slate-700 hover:bg-brand-veryLight hover:text-brand-primary focus:outline-none focus-visible:bg-brand-veryLight"
                        >
                          <item.icon className="w-4 h-4 text-slate-400" aria-hidden="true" />
                          {item.name}
                        </Link>
                      </li>
                    ))}
                    {user?.username && (
                      <li>
                        <Link
                          to={`/u/${user.username}`}
                          className="flex items-center gap-2.5 px-4 py-2 text-sm text-slate-700 hover:bg-brand-veryLight hover:text-brand-primary focus:outline-none focus-visible:bg-brand-veryLight"
                        >
                          <ExternalLink className="w-4 h-4 text-slate-400" aria-hidden="true" />
                          My public profile
                        </Link>
                      </li>
                    )}
                  </ul>
                  <div className="border-t border-slate-100 pt-1">
                    <button
                      type="button"
                      onClick={logout}
                      className="w-full flex items-center gap-2.5 px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-50 text-left"
                    >
                      <LogOut className="w-4 h-4" aria-hidden="true" />
                      Sign out
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-1 sm:gap-2">
              <Link
                to="/login"
                className="hidden sm:inline-flex text-sm font-semibold text-slate-700 hover:text-brand-primary px-3 py-2 rounded-lg whitespace-nowrap"
              >
                Log in
              </Link>
              <LinkButton to="/register" size="sm" variant="gradient" rightIcon={ArrowRight} className="whitespace-nowrap font-semibold">
                Get started
              </LinkButton>
            </div>
          )}

          <button
            type="button"
            onClick={() => setMobileMenuOpen((open) => !open)}
            aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-navigation"
            className="lg:hidden p-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100"
          >
            {mobileMenuOpen ? <X className="w-6 h-6" aria-hidden="true" /> : <Menu className="w-6 h-6" aria-hidden="true" />}
          </button>
        </div>
      </div>

      {/* Mobile navigation: everything visible, no nested accordions */}
      {mobileMenuOpen && (
        <nav
          id="mobile-navigation"
          aria-label="Mobile"
          className="lg:hidden border-t border-slate-100 bg-white px-4 pt-3 pb-6 max-h-[85dvh] overflow-y-auto shadow-xl"
        >
          <ul className="space-y-0.5">
            {[{ name: 'Home', path: '/' }, ...MAIN_LINKS, { name: 'Contact', path: '/contact' }].map((link) => (
              <li key={link.path}>
                <Link
                  to={link.path}
                  aria-current={isActive(link.path) ? 'page' : undefined}
                  className={`block px-3 py-2.5 rounded-xl text-base ${isActive(link.path) ? linkActive : 'text-slate-800 font-medium hover:bg-slate-50'}`}
                >
                  {link.name}
                </Link>
              </li>
            ))}
          </ul>

          <AppLink
            className="mt-2 flex items-center gap-3 px-3 py-2.5 rounded-xl text-base text-slate-800 font-medium hover:bg-slate-50"
          >
            <Smartphone className="w-5 h-5 text-brand-primary" aria-hidden="true" />
            Get the app
          </AppLink>

          <p className="mt-5 px-3 text-xs font-semibold text-slate-500">Tools</p>
          <ul className="mt-1 space-y-0.5">
            {TOOL_LINKS.map((tool) => (
              <li key={tool.path}>
                <Link to={tool.path} className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-base text-slate-800 font-medium hover:bg-slate-50">
                  <tool.icon className="w-5 h-5 text-brand-primary" aria-hidden="true" />
                  {tool.name}
                </Link>
              </li>
            ))}
          </ul>

          {isAuthenticated ? (
            <>
              <p className="mt-5 px-3 text-xs font-semibold text-slate-500">My account</p>
              <ul className="mt-1 space-y-0.5">
                {accountLinks.map((item) => (
                  <li key={item.path}>
                    <Link to={item.path} className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-base text-slate-800 font-medium hover:bg-slate-50">
                      <item.icon className="w-5 h-5 text-slate-400" aria-hidden="true" />
                      {item.name}
                    </Link>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                onClick={async () => {
                  await logout();
                  setMobileMenuOpen(false);
                }}
                className="mt-4 w-full flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-semibold text-red-600 bg-red-50 border border-red-200"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
                Sign out
              </button>
            </>
          ) : (
            <div className="mt-5 flex flex-col gap-2">
              <LinkButton to="/register" variant="gradient" className="w-full py-2.5 font-semibold">
                Get started
              </LinkButton>
              <LinkButton to="/login" variant="outline" className="w-full py-2.5 font-semibold">
                Log in
              </LinkButton>
            </div>
          )}
        </nav>
      )}
    </header>
  );
}
