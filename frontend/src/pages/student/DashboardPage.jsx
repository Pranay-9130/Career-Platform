import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  FolderGit2,
  FileCheck2,
  Send,
  ArrowRight,
  Briefcase,
  AlertTriangle,
  Compass,
  RefreshCw,
  CalendarCheck2,
  GraduationCap,
  ShieldCheck,
  IndianRupee,
  Percent,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { dashboardService } from '@/services/dashboardService';
import { careerDiscoveryService } from '@/services/careerDiscoveryService';
import { skillIntelligenceService } from '@/services/skillIntelligenceService';
import { announcementService } from '@/services/announcementService';
import Button from '@/components/common/Button';
import Badge from '@/components/common/Badge';
import Skeleton from '@/components/common/Skeleton';
import LinkButton from '@/components/common/LinkButton';
import EmptyState from '@/components/common/EmptyState';
import { Section, JourneyStrip, NextStepCard } from '@/components/layout';
import CareerGuidanceWelcomeModal from '@/components/dashboard/CareerGuidanceWelcomeModal';
import WhatsNewModal from '@/components/announcements/WhatsNewModal';
import WhatsNewDashboardWidget from '@/components/dashboard/WhatsNewDashboardWidget';
import PlacementProfileCard from '@/components/dashboard/PlacementProfileCard';
import CampusCard from '@/components/dashboard/CampusCard';
import DashboardExplore, { DashboardTools } from '@/components/dashboard/DashboardExplore';
import { getCompletedSteps, getNextStep } from '@/constants/journey';

const COLLEGE_CALCULATORS = [
  { name: 'Attendance', path: '/college-survival-kit/attendance', icon: CalendarCheck2 },
  { name: 'CGPA / SGPA', path: '/college-survival-kit/cgpa', icon: GraduationCap },
  { name: 'Placement eligibility', path: '/college-survival-kit/placement-eligibility', icon: ShieldCheck },
  { name: 'Salary in hand', path: '/college-survival-kit/salary', icon: IndianRupee },
  { name: 'Marks and percentage', path: '/college-survival-kit/marks', icon: Percent },
];

const APPLICATION_BADGES = {
  Interviewing: 'secondary',
  Offer: 'approved',
  Rejected: 'danger',
  Applied: 'neutral',
};

function getGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

function formatRelativeTime(timestamp) {
  if (!timestamp) return 'Just now';
  try {
    const date = new Date(timestamp);
    const diffMs = Date.now() - date.getTime();
    const diffMins = Math.floor(diffMs / (1000 * 60));
    const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

    if (diffMins < 5) return 'Just now';
    if (diffMins < 60) return `${diffMins}m ago`;
    if (diffHours < 24) return `${diffHours}h ago`;
    if (diffDays === 1) return 'Yesterday';
    if (diffDays < 7) return `${diffDays}d ago`;
    return date.toLocaleDateString('en-IN', { month: 'short', day: 'numeric' });
  } catch {
    return 'Recently';
  }
}

function StatCard({ to, icon: Icon, label, loading, children, footer }) {
  return (
    <Link
      to={to}
      className="group flex flex-col justify-between p-5 bg-white rounded-card border border-slate-200 hover:border-brand-light focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
    >
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-slate-600">{label}</span>
        <Icon className="w-5 h-5 text-brand-primary" aria-hidden="true" />
      </div>
      <div className="mt-3 min-h-[2.25rem]">{loading ? <Skeleton className="h-8 w-20" /> : children}</div>
      <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
        <span className="truncate">{loading ? 'Loading...' : footer}</span>
        <ArrowRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-brand-primary shrink-0" aria-hidden="true" />
      </div>
    </Link>
  );
}

function ChipList({ title, items, tone }) {
  if (!items?.length) return null;
  const toneClass = {
    blue: 'bg-blue-50 text-blue-700 border-blue-100',
    green: 'bg-emerald-50 text-emerald-700 border-emerald-100',
    amber: 'bg-amber-50 text-amber-800 border-amber-200',
  }[tone];

  return (
    <div>
      <p className="text-xs font-semibold text-slate-700">{title}</p>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {items.map((item) => (
          <span key={item} className={`px-2 py-0.5 rounded-md border text-xs font-medium ${toneClass}`}>
            {item}
          </span>
        ))}
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [discoverySummary, setDiscoverySummary] = useState(null);
  const [skillSummary, setSkillSummary] = useState(null);
  const [showWelcomeModal, setShowWelcomeModal] = useState(false);
  const [dismissDiscoveryCard, setDismissDiscoveryCard] = useState(
    () => localStorage.getItem(`dismiss_discovery_welcome_${user?.id}`) === 'true'
  );
  const [announcementsData, setAnnouncementsData] = useState({
    announcements: [],
    unread_count: 0,
    pending_popup_announcements: [],
  });
  const [showWhatsNewModal, setShowWhatsNewModal] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const hasDataRef = useRef(false);

  // Welcome modal for new registrations or students who have not finished Career Discovery.
  useEffect(() => {
    if (!discoverySummary || !user) return;
    if (user.role === 'ADMIN') return;

    if (discoverySummary.is_completed) {
      setShowWelcomeModal(false);
      return;
    }

    const isModalDismissed =
      localStorage.getItem(`aspirepath_career_discovery_modal_dismissed_${user.id}`) === 'true';
    const isFromRegistration = location.state?.fromRegistration === true;

    if (isFromRegistration || !isModalDismissed) {
      setShowWelcomeModal(true);
    }
  }, [discoverySummary, user, location.state]);

  const handleCloseWelcomeModal = () => {
    if (user?.id) {
      localStorage.setItem(`aspirepath_career_discovery_modal_dismissed_${user.id}`, 'true');
    }
    setShowWelcomeModal(false);
    if (location.state?.fromRegistration) {
      window.history.replaceState({}, document.title);
    }
  };

  const handleStartCareerDiscovery = () => {
    if (user?.id) {
      localStorage.setItem(`aspirepath_career_discovery_modal_dismissed_${user.id}`, 'true');
    }
    setShowWelcomeModal(false);
    navigate('/career-discovery');
  };

  const fetchDashboardData = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else if (!hasDataRef.current) {
      setLoading(true);
    }
    setError(null);

    try {
      const [summary, disc] = await Promise.all([
        dashboardService.getSummary(isRefresh ? { _skipCache: true } : {}),
        careerDiscoveryService.getSummary().catch(() => null),
      ]);
      setData(summary);
      if (disc) setDiscoverySummary(disc);
      hasDataRef.current = true;

      // Same request the old Skill Intelligence summary card made; used for the "Learn" step tick.
      skillIntelligenceService
        .getDashboardSummary()
        .then((skills) => setSkillSummary(skills || null))
        .catch(() => {});

      // Announcements load in the background so they never block the dashboard.
      announcementService
        .getActiveAnnouncements()
        .then((annData) => {
          if (annData) {
            setAnnouncementsData(annData);
            if (annData.pending_popup_announcements?.length > 0 && user?.role !== 'ADMIN') {
              setShowWhatsNewModal(true);
            }
          }
        })
        .catch(() => {});
    } catch (err) {
      console.error('Failed to load dashboard metrics:', err);
      setError(err.response?.data?.detail || 'Your dashboard could not load. Please try again.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchDashboardData();
  }, [fetchDashboardData]);

  const handleExploreAnnouncement = (ann) => {
    if (ann?.id) {
      announcementService.trackAnnouncement(ann.id, 'SEEN').catch(() => {});
      setAnnouncementsData((prev) => ({
        ...prev,
        unread_count: Math.max(0, prev.unread_count - (ann.user_status === 'SEEN' ? 0 : 1)),
        announcements: prev.announcements.map((a) => (a.id === ann.id ? { ...a, user_status: 'SEEN' } : a)),
        pending_popup_announcements: prev.pending_popup_announcements.filter((a) => a.id !== ann.id),
      }));
    }
    setShowWhatsNewModal(false);
    if (ann?.link_url) {
      navigate(ann.link_url);
    }
  };

  const handleMaybeLaterAnnouncement = (ann) => {
    if (ann?.id) {
      announcementService.trackAnnouncement(ann.id, 'DEFERRED').catch(() => {});
      setAnnouncementsData((prev) => ({
        ...prev,
        announcements: prev.announcements.map((a) => (a.id === ann.id ? { ...a, user_status: 'DEFERRED' } : a)),
        pending_popup_announcements: prev.pending_popup_announcements.filter((a) => a.id !== ann.id),
      }));
    }
    setShowWhatsNewModal(false);
  };

  const handleDismissAnnouncementModal = (ann) => {
    if (ann?.id) {
      announcementService.trackAnnouncement(ann.id, 'DISMISSED').catch(() => {});
      setAnnouncementsData((prev) => ({
        ...prev,
        announcements: prev.announcements.map((a) => (a.id === ann.id ? { ...a, user_status: 'DISMISSED' } : a)),
        pending_popup_announcements: prev.pending_popup_announcements.filter((a) => a.id !== ann.id),
      }));
    }
    setShowWhatsNewModal(false);
  };

  const displayName = data?.user?.full_name || user?.full_name || 'Student';
  const hasAtsScore = data?.stats?.ats_score !== null && data?.stats?.ats_score !== undefined;

  const completed = getCompletedSteps({
    discoveryCompleted: discoverySummary?.is_completed,
    skillCheckDone: skillSummary?.has_target_role,
    projectCount: data?.stats?.projects_count,
    atsScanned: hasAtsScore,
    applicationCount: data?.stats?.active_applications_count,
  });
  const nextStep = getNextStep(completed);
  const doneCount = Object.values(completed).filter(Boolean).length;

  const showDiscoveryStart =
    discoverySummary?.show_card && !discoverySummary?.is_completed && !dismissDiscoveryCard;
  const showDiscoverySummary = discoverySummary?.show_card && discoverySummary?.is_completed;
  const recentApplications = (data?.recent_applications || []).slice(0, 5);
  const recommendations = (data?.recommended_opportunities || []).slice(0, 4);

  return (
    <div className="max-w-6xl mx-auto space-y-10 pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-slate-900 tracking-tight">
            {getGreeting()}, {displayName.split(' ')[0]}
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            {loading ? 'Loading your progress...' : `You have finished ${doneCount} of 5 steps.`}
          </p>
        </div>
        <Button variant="outline" size="sm" className="self-start sm:self-auto" onClick={() => fetchDashboardData(true)} isLoading={refreshing} leftIcon={RefreshCw}>
          Refresh
        </Button>
      </div>

      {error && !loading && (
        <div role="alert" className="p-4 bg-red-50 border border-red-200 rounded-card flex items-center justify-between gap-3 text-sm text-red-700">
          <span className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-red-500 shrink-0" aria-hidden="true" />
            {error}
          </span>
          <Button variant="outline" size="sm" onClick={() => fetchDashboardData()}>
            Try again
          </Button>
        </div>
      )}

      <CareerGuidanceWelcomeModal
        isOpen={showWelcomeModal}
        onClose={handleCloseWelcomeModal}
        onStart={handleStartCareerDiscovery}
      />

      <WhatsNewModal
        isOpen={showWhatsNewModal && !showWelcomeModal}
        announcements={announcementsData.pending_popup_announcements}
        onExplore={handleExploreAnnouncement}
        onMaybeLater={handleMaybeLaterAnnouncement}
        onClose={handleDismissAnnouncementModal}
      />

      {/* App style shortcuts to every tool */}
      <DashboardTools />

      {/* Placement profile comes first until it is complete (2.0). */}
      {user?.role !== 'ADMIN' && <PlacementProfileCard />}
      {user?.role !== 'ADMIN' && <CampusCard />}

      {/* 1. Next step */}
      <Section id="next-step" title="Your next step">
        {loading ? (
          <Skeleton className="h-28 w-full rounded-card" />
        ) : showDiscoveryStart ? (
          <div className="flex flex-col md:flex-row md:items-center gap-5 p-6 bg-white rounded-card border border-brand-primary">
            <span className="flex items-center justify-center w-12 h-12 rounded-xl bg-brand-veryLight text-brand-primary shrink-0">
              <Compass className="w-6 h-6" aria-hidden="true" />
            </span>
            <div className="flex-1">
              <p className="text-xs font-semibold text-brand-primary">Step 1 of 5. Your career journey starts here</p>
              <h3 className="mt-0.5 text-lg font-semibold text-slate-900">Find your career path with Career Discovery</h3>
              <p className="mt-1 text-sm text-slate-600">
                Answer a few questions about your interests and skills. Takes 3 to 5 minutes and gives you a 7-stage roadmap.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row md:flex-col items-stretch gap-2 shrink-0">
              <LinkButton to="/career-discovery" rightIcon={ArrowRight} title="Discover My Career Path">
                {discoverySummary?.current_step > 1 ? 'Continue Career Discovery' : 'Start Career Discovery'}
              </LinkButton>
              <button
                type="button"
                onClick={() => {
                  localStorage.setItem(`dismiss_discovery_welcome_${user?.id}`, 'true');
                  setDismissDiscoveryCard(true);
                }}
                className="text-sm text-slate-500 hover:text-slate-800 py-1.5"
              >
                Later
              </button>
            </div>
          </div>
        ) : (
          <NextStepCard step={nextStep} isAuthenticated />
        )}
      </Section>

      {/* 2. Progress */}
      <Section id="progress" title="Your progress" subtitle="Five steps from college to your first job. Ticks show what you have done.">
        <JourneyStrip completed={completed} activeId={nextStep.id} isAuthenticated showDescriptions={false} />

        {showDiscoverySummary ? (
          <div className="mt-4 p-5 bg-white rounded-card border border-slate-200 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <p className="text-sm text-slate-600">
                  Your career path: <strong className="text-slate-900">{discoverySummary.primary_role || 'Not chosen yet'}</strong>
                  {discoverySummary.match_percentage != null ? ` (${discoverySummary.match_percentage}% match)` : ''}
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  {discoverySummary.next_stage
                    ? `Next roadmap stage: ${discoverySummary.next_stage.title}`
                    : 'You finished all 7 roadmap stages. Time to apply for jobs.'}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <LinkButton to="/career-discovery" size="sm" rightIcon={ArrowRight}>
                  View My Career Roadmap
                </LinkButton>
                <LinkButton to="/career-discovery" state={{ restart: true }} size="sm" variant="outline">
                  Update Discovery
                </LinkButton>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-4 border-t border-slate-100">
              <ChipList title="Recommended Roles" items={discoverySummary.recommended_roles || [discoverySummary.primary_role].filter(Boolean)} tone="blue" />
              <ChipList title="Key Strengths" items={discoverySummary.strengths} tone="green" />
              <ChipList title="Skill Gaps to Prioritize" items={discoverySummary.missing_skills || discoverySummary.skill_gaps} tone="amber" />
            </div>
          </div>
        ) : null}
      </Section>

      {/* Everything: tools, internships, jobs, prep courses, projects */}
      <DashboardExplore />

      {/* 3. At a glance */}
      <Section id="at-a-glance" title="At a glance">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <StatCard
            to="/my-projects"
            icon={FolderGit2}
            label="My projects"
            loading={loading}
            footer={`${data?.stats?.projects_under_review ?? 0} in review, ${data?.stats?.projects_draft ?? 0} drafts`}
          >
            <span className="text-3xl font-bold font-display text-slate-900">{data?.stats?.projects_count ?? 0}</span>
          </StatCard>

          <StatCard
            to="/ats-analyzer"
            icon={FileCheck2}
            label="Resume score (ATS)"
            loading={loading}
            footer={
              !data?.has_resume
                ? 'Upload your resume in the ATS Resume Analyzer'
                : data?.latest_resume_title || 'Your latest resume'
            }
          >
            {!data?.has_resume ? (
              <span className="text-base font-semibold text-slate-500">No resume uploaded</span>
            ) : (
              <span className="flex items-baseline gap-2">
                <span className="text-3xl font-bold font-display text-slate-900">
                  {data?.stats?.ats_score !== null && data?.stats?.ats_score !== undefined ? `${data.stats.ats_score}` : '-'}
                </span>
                {hasAtsScore ? <span className="text-xs text-slate-500">/ 100</span> : null}
                <Badge variant={hasAtsScore ? 'approved' : 'neutral'} size="sm" className="ml-auto">
                  {hasAtsScore ? 'Analyzed' : 'Scan Needed'}
                </Badge>
              </span>
            )}
          </StatCard>

          <StatCard
            to="/applications"
            icon={Send}
            label="My applications"
            loading={loading}
            footer={`${data?.stats?.interviews_scheduled_count ?? 0} interviews`}
          >
            <span className="text-3xl font-bold font-display text-slate-900">{data?.stats?.active_applications_count ?? 0}</span>
          </StatCard>
        </div>
      </Section>

      {/* 4. Applications and recommendations */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <Section id="recent-applications" title="Recent applications" link={{ to: '/applications', label: 'See all' }}>
          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-16 w-full rounded-xl" />
              ))}
            </div>
          ) : recentApplications.length === 0 ? (
            <EmptyState
              icon={Briefcase}
              title="No applications yet"
              text="Apply to a job and track it here."
              action={{ to: '/jobs', label: 'Find jobs', variant: 'primary' }}
            />
          ) : (
            <ul className="bg-white rounded-card border border-slate-200 divide-y divide-slate-100">
              {recentApplications.map((app) => (
                <li key={app.id}>
                  <Link to="/applications" className="flex items-center justify-between gap-3 p-4 hover:bg-slate-50 focus:outline-none focus-visible:bg-slate-50">
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold text-slate-900 truncate">{app.position_title}</span>
                      <span className="block text-xs text-slate-500 truncate">
                        {app.company_name} · {app.job_location || 'Remote'} · {formatRelativeTime(app.applied_date)}
                      </span>
                    </span>
                    <Badge variant={APPLICATION_BADGES[app.status] || 'neutral'}>{app.status || 'Applied'}</Badge>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section id="recommended" title="Recommended for you" link={{ to: '/jobs', label: 'All jobs' }}>
          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-16 w-full rounded-xl" />
              ))}
            </div>
          ) : recommendations.length === 0 ? (
            <EmptyState
              icon={Compass}
              title="Nothing to suggest yet"
              text="Finish Career Discovery to get better suggestions."
              action={{ to: '/career-discovery', label: 'Open Career Discovery' }}
            />
          ) : (
            <ul className="bg-white rounded-card border border-slate-200 divide-y divide-slate-100">
              {recommendations.map((item) => {
                const isJob = item.category === 'job';
                return (
                  <li key={item.id}>
                    <Link to={item.link} className="flex items-center justify-between gap-3 p-4 hover:bg-slate-50 focus:outline-none focus-visible:bg-slate-50">
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold text-slate-900 truncate">{item.title}</span>
                        <span className="block text-xs text-slate-500 truncate">
                          {[item.organization, item.domain, item.location].filter(Boolean).join(' · ')}
                        </span>
                      </span>
                      <Badge variant={isJob ? 'approved' : 'primary'}>{isJob ? 'Job' : 'Project'}</Badge>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Section>
      </div>

      {/* 5. What's new + College Survival Kit */}
      {announcementsData?.announcements?.length > 0 && (
        <WhatsNewDashboardWidget
          announcements={announcementsData.announcements}
          unreadCount={announcementsData.unread_count}
          onExplore={handleExploreAnnouncement}
        />
      )}

      <section aria-labelledby="college-kit-heading" className="p-5 sm:p-6 bg-white rounded-card border border-slate-200">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 id="college-kit-heading" className="text-lg font-display font-bold text-slate-900">
              College Survival Kit
            </h2>
            <p className="text-sm text-slate-600">Your everyday college tools, all in one place.</p>
          </div>
          <LinkButton to="/college-survival-kit" variant="outline" size="sm" rightIcon={ArrowRight}>
            View All Tools
          </LinkButton>
        </div>
        <ul className="mt-4 grid grid-cols-2 md:grid-cols-5 gap-2">
          {COLLEGE_CALCULATORS.map((calc) => (
            <li key={calc.path}>
              <Link
                to={calc.path}
                className="flex items-center gap-2 p-3 h-full rounded-xl bg-brand-bg border border-slate-200 text-sm font-medium text-slate-800 hover:border-brand-light hover:text-brand-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
              >
                <calc.icon className="w-4 h-4 text-brand-primary shrink-0" aria-hidden="true" />
                {calc.name}
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
