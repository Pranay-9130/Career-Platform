import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  FolderGit2,
  FileText,
  Sparkles,
  Send,
  ArrowRight,
  PlusCircle,
  Briefcase,
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  Compass,
  RefreshCw,
  TrendingUp,
  Award,
  BookOpen,
  BrainCircuit,
  Check,
  GraduationCap,
  CalendarCheck2,
  IndianRupee,
  Percent,
  Target,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { dashboardService } from '@/services/dashboardService';
import Button from '@/components/common/Button';
import Badge from '@/components/common/Badge';
import Skeleton from '@/components/common/Skeleton';
import Modal from '@/components/common/Modal';
import SkillIntelligenceSummaryCard from '@/components/dashboard/SkillIntelligenceSummaryCard';
import CareerGuidanceWelcomeModal from '@/components/dashboard/CareerGuidanceWelcomeModal';
import WhatsNewModal from '@/components/announcements/WhatsNewModal';
import WhatsNewDashboardWidget from '@/components/dashboard/WhatsNewDashboardWidget';
import { careerDiscoveryService } from '@/services/careerDiscoveryService';
import { announcementService } from '@/services/announcementService';

export default function DashboardPage() {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [discoverySummary, setDiscoverySummary] = useState(null);
  const [showWelcomeModal, setShowWelcomeModal] = useState(false);
  const [dismissDiscoveryCard, setDismissDiscoveryCard] = useState(
    () => localStorage.getItem('dismiss_discovery_welcome') === 'true'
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
  const [recFilter, setRecFilter] = useState('all'); // 'all' | 'project' | 'job'
  const [criteriaModalOpen, setCriteriaModalOpen] = useState(false);
  const hasDataRef = useRef(false);

  // Trigger welcome modal for new registrations or existing students who haven't completed discovery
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

      // Asynchronously fetch feature announcements without blocking critical dashboard summary metrics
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
      setError(
        err.response?.data?.detail ||
          'Unable to load dashboard summary right now. Please refresh.'
      );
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
        announcements: prev.announcements.map((a) =>
          a.id === ann.id ? { ...a, user_status: 'SEEN' } : a
        ),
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
        announcements: prev.announcements.map((a) =>
          a.id === ann.id ? { ...a, user_status: 'DEFERRED' } : a
        ),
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
        announcements: prev.announcements.map((a) =>
          a.id === ann.id ? { ...a, user_status: 'DISMISSED' } : a
        ),
        pending_popup_announcements: prev.pending_popup_announcements.filter((a) => a.id !== ann.id),
      }));
    }
    setShowWhatsNewModal(false);
  };

  // Greeting helper based on local time
  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 18) return 'Good afternoon';
    return 'Good evening';
  };

  // Relative time helper
  const formatRelativeTime = (timestamp) => {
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
      return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    } catch {
      return 'Recently';
    }
  };

  const displayName = data?.user?.full_name || user?.full_name || 'Student';
  const filteredRecommendations = (data?.recommended_opportunities || []).filter(
    (item) => recFilter === 'all' || item.category === recFilter
  );

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-12">
      {/* 1. Header Greeting & Action Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-extrabold text-brand-text tracking-tight flex items-center gap-2">
            <span>{getGreeting()}, {displayName.split(' ')[0]}</span>
            <span className="inline-block animate-wave origin-[70%_70%]">👋</span>
          </h1>
          <p className="text-sm text-brand-muted mt-1">
            Track your verified showcase projects, optimize resume score, and unlock internships.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Button
            variant="outline"
            size="sm"
            onClick={() => fetchDashboardData(true)}
            isLoading={refreshing}
            leftIcon={RefreshCw}
          >
            Refresh
          </Button>
        </div>
      </div>

      {/* 2. Error Fallback state */}
      {error && !loading && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-2xl flex items-center justify-between text-xs text-red-700">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-red-500 shrink-0" />
            <span>{error}</span>
          </div>
          <Button variant="outline" size="sm" onClick={() => fetchDashboardData()}>
            Retry
          </Button>
        </div>
      )}

      {/* Career Guidance Welcome Modal */}
      <CareerGuidanceWelcomeModal
        isOpen={showWelcomeModal}
        onClose={handleCloseWelcomeModal}
        onStart={handleStartCareerDiscovery}
      />

      {/* Feature Announcement "What's New" Modal */}
      <WhatsNewModal
        isOpen={showWhatsNewModal && !showWelcomeModal}
        announcements={announcementsData.pending_popup_announcements}
        onExplore={handleExploreAnnouncement}
        onMaybeLater={handleMaybeLaterAnnouncement}
        onClose={handleDismissAnnouncementModal}
      />

      {/* 3. Career Discovery Onboarding / Reminder Card */}
      {discoverySummary?.show_card && !discoverySummary?.is_completed && !dismissDiscoveryCard && (
        <div className="bg-gradient-to-r from-blue-900 via-indigo-950 to-slate-900 text-white rounded-3xl p-6 sm:p-7 shadow-lg relative overflow-hidden border border-blue-700/40">
          <div className="absolute right-0 top-0 translate-x-8 -translate-y-8 w-56 h-56 rounded-full bg-blue-500/20 blur-3xl pointer-events-none" />
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5 relative z-10">
            <div className="space-y-2 max-w-2xl">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/30 text-blue-200 text-xs font-bold uppercase tracking-wider border border-blue-400/30">
                <Compass className="w-3.5 h-3.5 text-blue-300" />
                <span>Your Career Journey Starts Here!</span>
              </div>
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
                Your Career Guidance Is Waiting!
              </h2>
              <p className="text-sm text-blue-100/90 leading-relaxed">
                Take a few minutes to discover suitable career paths and receive your personalized roadmap.
              </p>
              <div className="flex flex-wrap items-center gap-3 text-xs text-blue-200 pt-1">
                <span className="flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-blue-400" />
                  <span>3–5 min completion</span>
                </span>
                <span>•</span>
                <span className="flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                  <span>5 indicative assessment questions</span>
                </span>
                <span>•</span>
                <span className="flex items-center gap-1.5">
                  <Compass className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Personalized 7-stage roadmap</span>
                </span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
              <Link to="/career-discovery" title="Discover My Career Path">
                <Button variant="gradient" size="sm" rightIcon={ArrowRight} className="font-bold text-xs px-5 shadow-md">
                  {discoverySummary?.current_step > 1 ? 'Continue Career Discovery' : 'Start Career Discovery'}
                </Button>
              </Link>
              <button
                type="button"
                onClick={() => {
                  localStorage.setItem('dismiss_discovery_welcome', 'true');
                  setDismissDiscoveryCard(true);
                }}
                className="text-xs text-slate-400 hover:text-white transition-colors text-center py-1.5"
              >
                I'll explore the dashboard first
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Career Discovery Completed Summary Card */}
      {discoverySummary?.show_card && discoverySummary?.is_completed && (
        <div className="bg-gradient-to-r from-blue-50/90 via-indigo-50/60 to-white rounded-3xl border border-blue-200/80 p-6 sm:p-7 shadow-xs space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start sm:items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-600 text-white flex items-center justify-center shrink-0 shadow-md shadow-blue-500/20">
                <Compass className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[11px] font-extrabold uppercase px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-800 border border-blue-200">
                    Career Match: {discoverySummary.match_percentage}%
                  </span>
                  <h3 className="text-base sm:text-lg font-bold text-slate-900">
                    Target Path: {discoverySummary.primary_role}
                  </h3>
                </div>
                <p className="text-xs text-slate-600">
                  {discoverySummary.next_stage ? (
                    <span>Next Milestone: <strong>{discoverySummary.next_stage.title}</strong> — {discoverySummary.next_stage.description}</span>
                  ) : (
                    <span>All 7 roadmap stages completed! Explore verified job vacancies.</span>
                  )}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0 pl-15 md:pl-0">
              <Link to="/career-discovery">
                <Button variant="primary" size="sm" rightIcon={ArrowRight} className="text-xs font-bold px-4 py-2 shadow-xs">
                  View My Career Roadmap
                </Button>
              </Link>
              <Link to="/career-discovery" state={{ restart: true }}>
                <Button variant="outline" size="sm" className="text-xs font-semibold text-slate-600 border-slate-200 hover:text-slate-900">
                  Update Discovery
                </Button>
              </Link>
            </div>
          </div>

          {/* Recommended Roles, Strengths & Skill Gaps Badges */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-3 border-t border-blue-100/80 text-xs">
            {/* Recommended Roles */}
            <div className="p-3 rounded-2xl bg-white/80 border border-blue-100/80 space-y-1.5">
              <span className="font-bold text-slate-700 flex items-center gap-1.5">
                <Target className="w-3.5 h-3.5 text-blue-600" />
                Recommended Roles
              </span>
              <div className="flex flex-wrap gap-1.5">
                {(discoverySummary.recommended_roles || [discoverySummary.primary_role]).map((role, idx) => (
                  <span key={idx} className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 font-medium text-[11px] border border-blue-100">
                    {role}
                  </span>
                ))}
              </div>
            </div>

            {/* Strengths */}
            <div className="p-3 rounded-2xl bg-white/80 border border-emerald-100/80 space-y-1.5">
              <span className="font-bold text-slate-700 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                Key Strengths
              </span>
              <div className="flex flex-wrap gap-1.5">
                {(discoverySummary.strengths || ['Problem Solving']).map((st, idx) => (
                  <span key={idx} className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 font-medium text-[11px] border border-emerald-100">
                    {st}
                  </span>
                ))}
              </div>
            </div>

            {/* Skill Gaps to Improve */}
            <div className="p-3 rounded-2xl bg-white/80 border border-amber-100/80 space-y-1.5">
              <span className="font-bold text-slate-700 flex items-center gap-1.5">
                <TrendingUp className="w-3.5 h-3.5 text-amber-600" />
                Skill Gaps to Prioritize
              </span>
              <div className="flex flex-wrap gap-1.5">
                {(discoverySummary.missing_skills || discoverySummary.skill_gaps || ['System Design']).map((sk, idx) => (
                  <span key={idx} className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 font-medium text-[11px] border border-amber-200/60">
                    {sk}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 4. Top KPI Metric Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Metric 1: My Projects */}
        <Link
          to="/my-projects"
          className="group p-5 bg-white rounded-card border border-brand-border shadow-card hover:shadow-card-hover hover:border-brand-primary/40 transition-all flex flex-col justify-between"
        >
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-brand-muted uppercase tracking-wider">
                My Projects
              </span>
              <div className="w-9 h-9 rounded-xl bg-blue-50 text-brand-primary flex items-center justify-center group-hover:scale-110 transition-transform">
                <FolderGit2 className="w-4 h-4" />
              </div>
            </div>
            <div className="mt-4">
              {loading ? (
                <Skeleton className="h-8 w-16" />
              ) : (
                <div className="text-3xl font-extrabold font-display text-brand-text">
                  {data?.stats?.projects_count ?? 0}
                </div>
              )}
            </div>
          </div>
          <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-brand-muted">
            <span>
              {loading
                ? 'Loading...'
                : `${data?.stats?.projects_under_review ?? 0} in review • ${data?.stats?.projects_draft ?? 0} drafts`}
            </span>
            <ArrowRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-brand-primary group-hover:translate-x-1 transition-all" />
          </div>
        </Link>

        {/* Metric 2: Resume Status */}
        <Link
          to="/ats-analyzer"
          className="group p-5 bg-white rounded-card border border-brand-border shadow-card hover:shadow-card-hover hover:border-brand-primary/40 transition-all flex flex-col justify-between"
        >
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-brand-muted uppercase tracking-wider">
                Resume Status
              </span>
              <div className="w-9 h-9 rounded-xl bg-cyan-50 text-brand-cyan flex items-center justify-center group-hover:scale-110 transition-transform">
                <FileText className="w-4 h-4" />
              </div>
            </div>
            <div className="mt-4">
              {loading ? (
                <Skeleton className="h-8 w-28" />
              ) : !data?.has_resume ? (
                <div className="flex items-center gap-2">
                  <span className="text-xl font-bold font-display text-slate-500">
                    No resume uploaded
                  </span>
                </div>
              ) : (
                <div className="flex items-baseline gap-2">
                  {(data?.stats?.resume_completion_percentage ?? 0) > 0 ? (
                    <>
                      <span className="text-3xl font-extrabold font-display text-brand-text">
                        {data.stats.resume_completion_percentage}%
                      </span>
                      <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                        Available
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="text-2xl font-bold font-display text-brand-text">
                        Available
                      </span>
                      <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                        Uploaded
                      </span>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
          <div className="mt-3 pt-3 border-t border-slate-100">
            <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden mb-1.5">
              <div
                className="bg-brand-cyan h-full rounded-full transition-all duration-500"
                style={{
                  width: `${
                    loading
                      ? 0
                      : !data?.has_resume
                      ? 0
                      : (data?.stats?.resume_completion_percentage ?? 0) > 0
                      ? data.stats.resume_completion_percentage
                      : 100
                  }%`,
                }}
              />
            </div>
            <div className="flex items-center justify-between text-xs text-brand-muted">
              <span className="truncate max-w-[180px]" title={data?.latest_resume_title || ''}>
                {data?.has_resume
                  ? (data?.latest_resume_title || 'Active Resume')
                  : 'Upload resume in ATS Analyzer'}
              </span>
              <ArrowRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-brand-cyan group-hover:translate-x-1 transition-all shrink-0" />
            </div>
          </div>
        </Link>

        {/* Metric 3: ATS Score */}
        <Link
          to="/ats-analyzer"
          className="group p-5 bg-white rounded-card border border-brand-border shadow-card hover:shadow-card-hover hover:border-brand-primary/40 transition-all flex flex-col justify-between"
        >
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-brand-muted uppercase tracking-wider">
                ATS Score
              </span>
              <div className="w-9 h-9 rounded-xl bg-blue-50 text-brand-primary flex items-center justify-center group-hover:scale-110 transition-transform">
                <Sparkles className="w-4 h-4" />
              </div>
            </div>
            <div className="mt-4">
              {loading ? (
                <Skeleton className="h-8 w-20" />
              ) : (
                <div className="flex items-baseline gap-2">
                  <span className="text-3xl font-extrabold font-display text-brand-text">
                    {data?.stats?.ats_score !== null && data?.stats?.ats_score !== undefined
                      ? `${data.stats.ats_score}`
                      : '—'}
                  </span>
                  {data?.stats?.ats_score !== null && data?.stats?.ats_score !== undefined && (
                    <span className="text-xs font-medium text-slate-400">/ 100</span>
                  )}
                  {data?.stats?.ats_score !== null && data?.stats?.ats_score !== undefined ? (
                    <Badge variant="approved" size="sm" className="ml-auto">
                      Analyzed
                    </Badge>
                  ) : (
                    <Badge variant="neutral" size="sm" className="ml-auto">
                      Scan Needed
                    </Badge>
                  )}
                </div>
              )}
            </div>
          </div>
          <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-brand-muted">
            <span>
              {data?.stats?.ats_score !== null && data?.stats?.ats_score !== undefined
                ? 'Latest scanned match'
                : 'Upload CV for check'}
            </span>
            <ArrowRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-brand-primary group-hover:translate-x-1 transition-all" />
          </div>
        </Link>

        {/* Metric 4: Applications */}
        <Link
          to="/applications"
          className="group p-5 bg-white rounded-card border border-brand-border shadow-card hover:shadow-card-hover hover:border-brand-primary/40 transition-all flex flex-col justify-between"
        >
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-brand-muted uppercase tracking-wider">
                Applications
              </span>
              <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center group-hover:scale-110 transition-transform">
                <Send className="w-4 h-4" />
              </div>
            </div>
            <div className="mt-4">
              {loading ? (
                <Skeleton className="h-8 w-16" />
              ) : (
                <div className="text-3xl font-extrabold font-display text-brand-text">
                  {data?.stats?.active_applications_count ?? 0}
                </div>
              )}
            </div>
          </div>
          <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-brand-muted">
            <span>
              {loading
                ? 'Loading...'
                : `${data?.stats?.interviews_scheduled_count ?? 0} active interviews`}
            </span>
            <ArrowRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-emerald-600 group-hover:translate-x-1 transition-all" />
          </div>
        </Link>
      </div>

      {/* 5. Career Readiness Progress Meter Banner */}
      <div className="p-6 bg-gradient-to-r from-blue-900 via-brand-primary to-blue-700 rounded-3xl text-white shadow-md relative overflow-hidden">
        {/* Subtle background decorative shapes */}
        <div className="absolute right-0 top-0 w-96 h-96 bg-white/5 rounded-full blur-3xl pointer-events-none -mr-20 -mt-20" />
        <div className="absolute left-1/3 bottom-0 w-64 h-64 bg-cyan-400/10 rounded-full blur-2xl pointer-events-none" />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="max-w-2xl space-y-2">
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-white/20 backdrop-blur-sm text-[11px] font-bold text-white tracking-wide uppercase">
                {loading ? 'Calculating...' : data?.readiness_stage || 'Stage 1: Profile Setup'}
              </span>
              <span className="text-xs text-blue-100 flex items-center gap-1">
                <Award className="w-3.5 h-3.5 text-cyan-300" /> Career Readiness Track
              </span>
            </div>

            <h2 className="text-lg sm:text-xl font-bold font-display tracking-tight text-white">
              {loading ? (
                'Assessing profile strength...'
              ) : (
                <span>Profile Strength: <span className="text-cyan-300">{data?.readiness_score ?? 0}%</span> Ready for Job Market</span>
              )}
            </h2>

            <p className="text-xs sm:text-sm text-blue-100/90 leading-relaxed">
              {loading
                ? 'Gathering achievements and milestone metrics...'
                : data?.next_milestone ||
                  'Complete your profile details to unlock career readiness progress.'}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row lg:flex-col items-start lg:items-end gap-3 shrink-0">
            <div className="w-full sm:w-64 bg-blue-950/40 p-3 rounded-2xl border border-white/10 backdrop-blur-sm">
              <div className="flex justify-between text-xs font-semibold mb-1.5">
                <span className="text-blue-200">Readiness Score</span>
                <span className="text-cyan-300 font-bold">{data?.readiness_score ?? 0}%</span>
              </div>
              <div className="w-full bg-blue-950/80 h-2 rounded-full overflow-hidden">
                <div
                  className="bg-gradient-to-r from-cyan-400 to-blue-200 h-full rounded-full transition-all duration-700"
                  style={{ width: `${Math.min(Math.max(data?.readiness_score ?? 0, 0), 100)}%` }}
                />
              </div>
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <Link
                to={data?.readiness_details?.recommended_action_link || '/profile'}
                className="flex-1 sm:flex-initial"
              >
                <Button
                  size="sm"
                  variant="white"
                  className="w-full font-bold shadow-sm"
                >
                  {data?.readiness_details?.recommended_action_label || 'Boost Score'}
                </Button>
              </Link>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setCriteriaModalOpen(true)}
                className="text-white hover:bg-white/10 flex-1 sm:flex-initial font-semibold border border-white/20"
              >
                View Criteria
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* 5.5 Skill Intelligence Summary Card */}
      <SkillIntelligenceSummaryCard />

      {/* 5.6 Placement Preparation Center Widget */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 sm:p-6 transition-all hover:border-emerald-300">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-100 flex items-center justify-center shrink-0">
              <BookOpen className="w-5 h-5 text-emerald-600" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-display font-bold text-base text-slate-900">
                  Placement Preparation Center
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                  Technical Guides
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Structured technical question banks, interview frameworks, and domain study materials.
              </p>
            </div>
          </div>

          <Link
            to="/placement-preparation"
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 shadow-xs transition shrink-0"
          >
            <span>Explore All Tracks</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mt-4">
          <Link
            to="/placement-preparation/roles/python-developer"
            className="p-3.5 rounded-xl border border-slate-100 bg-slate-50/70 hover:bg-emerald-50/40 hover:border-emerald-200 transition-all group flex flex-col justify-between"
          >
            <div className="flex items-center justify-between mb-2">
              <span className="px-2 py-0.5 rounded text-[10px] font-extrabold bg-red-50 text-red-600 border border-red-100">
                PDF
              </span>
              <span className="text-[10px] text-slate-400 font-mono">12 pages</span>
            </div>
            <p className="text-xs font-bold text-slate-900 group-hover:text-emerald-700 transition">
              Interview Questions Guide
            </p>
            <span className="text-[11px] text-slate-500 mt-1">Core & Advanced Python</span>
          </Link>

          <Link
            to="/placement-preparation/roles/python-developer"
            className="p-3.5 rounded-xl border border-slate-100 bg-slate-50/70 hover:bg-emerald-50/40 hover:border-emerald-200 transition-all group flex flex-col justify-between"
          >
            <div className="flex items-center justify-between mb-2">
              <span className="px-2 py-0.5 rounded text-[10px] font-extrabold bg-red-50 text-red-600 border border-red-100">
                PDF
              </span>
              <span className="text-[10px] text-slate-400 font-mono">6 pages</span>
            </div>
            <p className="text-xs font-bold text-slate-900 group-hover:text-emerald-700 transition">
              Python OOP Concepts
            </p>
            <span className="text-[11px] text-slate-500 mt-1">Classes, Inheritance & MRO</span>
          </Link>

          <Link
            to="/placement-preparation/roles/python-developer"
            className="p-3.5 rounded-xl border border-slate-100 bg-slate-50/70 hover:bg-emerald-50/40 hover:border-emerald-200 transition-all group flex flex-col justify-between"
          >
            <div className="flex items-center justify-between mb-2">
              <span className="px-2 py-0.5 rounded text-[10px] font-extrabold bg-red-50 text-red-600 border border-red-100">
                PDF
              </span>
              <span className="text-[10px] text-slate-400 font-mono">5 pages</span>
            </div>
            <p className="text-xs font-bold text-slate-900 group-hover:text-emerald-700 transition">
              Exception Handling
            </p>
            <span className="text-[11px] text-slate-500 mt-1">Try/Except & Custom Errors</span>
          </Link>

          <Link
            to="/placement-preparation/roles/python-developer"
            className="p-3.5 rounded-xl border border-slate-100 bg-slate-50/70 hover:bg-emerald-50/40 hover:border-emerald-200 transition-all group flex flex-col justify-between"
          >
            <div className="flex items-center justify-between mb-2">
              <span className="px-2 py-0.5 rounded text-[10px] font-extrabold bg-red-50 text-red-600 border border-red-100">
                PDF
              </span>
              <span className="text-[10px] text-slate-400 font-mono">7 pages</span>
            </div>
            <p className="text-xs font-bold text-slate-900 group-hover:text-emerald-700 transition">
              SQL Interview Questions
            </p>
            <span className="text-[11px] text-slate-500 mt-1">Queries, Joins & Indexing</span>
          </Link>
        </div>
      </div>

      {/* 6. Quick Action Cards Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Link
          to="/career-discovery"
          className="p-3.5 bg-white rounded-2xl border border-brand-border shadow-xs hover:border-brand-primary/40 hover:bg-blue-50/40 transition-all flex items-center gap-3 group"
        >
          <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform">
            <Compass className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-brand-text truncate">Career Discovery</p>
            <p className="text-[11px] text-brand-muted truncate">Personalized roadmap</p>
          </div>
        </Link>

        <Link
          to="/ats-analyzer"
          className="p-3.5 bg-white rounded-2xl border border-brand-border shadow-xs hover:border-brand-primary/40 hover:bg-blue-50/40 transition-all flex items-center gap-3 group"
        >
          <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform">
            <Sparkles className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-brand-text truncate">Scan ATS</p>
            <p className="text-[11px] text-brand-muted truncate">Match job desc</p>
          </div>
        </Link>

        <Link
          to="/skill-intelligence"
          className="p-3.5 bg-white rounded-2xl border border-brand-border shadow-xs hover:border-brand-primary/40 hover:bg-blue-50/40 transition-all flex items-center gap-3 group"
        >
          <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform">
            <BrainCircuit className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-brand-text truncate">Skill Matrix</p>
            <p className="text-[11px] text-brand-muted truncate">Role gap analysis</p>
          </div>
        </Link>

        <Link
          to="/placement-preparation"
          className="p-3.5 bg-white rounded-2xl border border-brand-border shadow-xs hover:border-brand-primary/40 hover:bg-blue-50/40 transition-all flex items-center gap-3 group"
        >
          <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform">
            <BookOpen className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-brand-text truncate">Placement Prep</p>
            <p className="text-[11px] text-brand-muted truncate">Technical PDFs</p>
          </div>
        </Link>
      </div>

      {/* Feature Announcements "What's New" Section */}
      {announcementsData?.announcements?.length > 0 && (
        <WhatsNewDashboardWidget
          announcements={announcementsData.announcements}
          unreadCount={announcementsData.unread_count}
          onExplore={handleExploreAnnouncement}
        />
      )}

      {/* 6.5 College Survival Kit Section */}
      <div className="bg-white rounded-2xl border border-brand-border shadow-xs p-5 sm:p-6 transition-all hover:border-blue-300">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-brand-primary border border-blue-100 flex items-center justify-center shrink-0">
              <GraduationCap className="w-5 h-5 text-brand-primary" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-display font-bold text-base text-slate-900">
                  College Survival Kit
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                  NEW
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Your everyday college tools, all in one place.
              </p>
            </div>
          </div>

          <Link
            to="/college-survival-kit"
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-brand-primary bg-blue-50 hover:bg-blue-100/80 border border-blue-200/60 shadow-xs transition shrink-0"
          >
            <span>View All Tools</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 mt-4">
          {/* Card 1: Attendance Calculator */}
          <Link
            to="/college-survival-kit/attendance"
            className="p-3.5 rounded-xl border border-slate-100 bg-slate-50/70 hover:bg-blue-50/40 hover:border-blue-200 transition-all group flex flex-col justify-between"
          >
            <div>
              <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center mb-2.5 group-hover:scale-105 transition-transform">
                <CalendarCheck2 className="w-4 h-4" />
              </div>
              <p className="text-xs font-bold text-slate-900 group-hover:text-brand-primary transition">
                Attendance Calculator
              </p>
              <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                Track attendance & plan recovery days.
              </p>
            </div>
            <div className="pt-3 mt-2 border-t border-slate-200/60 flex items-center justify-between text-[11px] font-semibold text-brand-primary">
              <span>Open tool</span>
              <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
            </div>
          </Link>

          {/* Card 2: CGPA / SGPA Calculator */}
          <Link
            to="/college-survival-kit/cgpa"
            className="p-3.5 rounded-xl border border-slate-100 bg-slate-50/70 hover:bg-blue-50/40 hover:border-blue-200 transition-all group flex flex-col justify-between"
          >
            <div>
              <div className="w-8 h-8 rounded-lg bg-blue-50 text-brand-primary flex items-center justify-center mb-2.5 group-hover:scale-105 transition-transform">
                <GraduationCap className="w-4 h-4" />
              </div>
              <p className="text-xs font-bold text-slate-900 group-hover:text-brand-primary transition">
                CGPA / SGPA Calculator
              </p>
              <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                Calculate semester GPA & target scores.
              </p>
            </div>
            <div className="pt-3 mt-2 border-t border-slate-200/60 flex items-center justify-between text-[11px] font-semibold text-brand-primary">
              <span>Open tool</span>
              <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
            </div>
          </Link>

          {/* Card 3: Placement Eligibility Checker */}
          <Link
            to="/college-survival-kit/placement-eligibility"
            className="p-3.5 rounded-xl border border-slate-100 bg-slate-50/70 hover:bg-blue-50/40 hover:border-blue-200 transition-all group flex flex-col justify-between"
          >
            <div>
              <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center mb-2.5 group-hover:scale-105 transition-transform">
                <Briefcase className="w-4 h-4" />
              </div>
              <p className="text-xs font-bold text-slate-900 group-hover:text-brand-primary transition">
                Placement Eligibility
              </p>
              <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                Check criteria for Product & Tech roles.
              </p>
            </div>
            <div className="pt-3 mt-2 border-t border-slate-200/60 flex items-center justify-between text-[11px] font-semibold text-brand-primary">
              <span>Open tool</span>
              <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
            </div>
          </Link>

          {/* Card 4: CTC to In-Hand Salary */}
          <Link
            to="/college-survival-kit/salary"
            className="p-3.5 rounded-xl border border-slate-100 bg-slate-50/70 hover:bg-blue-50/40 hover:border-blue-200 transition-all group flex flex-col justify-between"
          >
            <div>
              <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center mb-2.5 group-hover:scale-105 transition-transform">
                <IndianRupee className="w-4 h-4" />
              </div>
              <p className="text-xs font-bold text-slate-900 group-hover:text-brand-primary transition">
                CTC to In-Hand Salary
              </p>
              <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                Estimate monthly take-home salary.
              </p>
            </div>
            <div className="pt-3 mt-2 border-t border-slate-200/60 flex items-center justify-between text-[11px] font-semibold text-brand-primary">
              <span>Open tool</span>
              <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
            </div>
          </Link>

          {/* Card 5: Marks & Percentage Calculator */}
          <Link
            to="/college-survival-kit/marks"
            className="p-3.5 rounded-xl border border-slate-100 bg-slate-50/70 hover:bg-blue-50/40 hover:border-blue-200 transition-all group flex flex-col justify-between"
          >
            <div>
              <div className="w-8 h-8 rounded-lg bg-cyan-50 text-cyan-600 flex items-center justify-center mb-2.5 group-hover:scale-105 transition-transform">
                <Percent className="w-4 h-4" />
              </div>
              <p className="text-xs font-bold text-slate-900 group-hover:text-brand-primary transition">
                Marks & Percentage
              </p>
              <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                Convert marks & find target exam scores.
              </p>
            </div>
            <div className="pt-3 mt-2 border-t border-slate-200/60 flex items-center justify-between text-[11px] font-semibold text-brand-primary">
              <span>Open tool</span>
              <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
            </div>
          </Link>
        </div>
      </div>

      {/* 7. Overview Breakdowns: Projects & Applications */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Project Overview Card */}
        <div className="bg-white rounded-card border border-brand-border shadow-card p-5 sm:p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-blue-50 text-brand-primary flex items-center justify-center">
                  <FolderGit2 className="w-4 h-4" />
                </div>
                <h3 className="font-display font-bold text-base text-brand-text">Project Overview</h3>
              </div>
              <Link to="/my-projects" className="text-xs font-semibold text-brand-primary hover:underline flex items-center gap-1">
                <span>View all</span>
                <ArrowRight className="w-3 h-3" />
              </Link>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4">
              <div className="p-3 bg-slate-50 rounded-xl text-center">
                <span className="text-[11px] font-bold text-slate-500 uppercase">Total</span>
                <p className="text-xl font-extrabold text-brand-text mt-1">{data?.stats?.projects_count ?? 0}</p>
              </div>
              <div className="p-3 bg-slate-50 rounded-xl text-center">
                <span className="text-[11px] font-bold text-amber-700 uppercase">Drafts</span>
                <p className="text-xl font-extrabold text-amber-700 mt-1">{data?.stats?.projects_draft ?? 0}</p>
              </div>
              <div className="p-3 bg-slate-50 rounded-xl text-center">
                <span className="text-[11px] font-bold text-blue-700 uppercase">In Review</span>
                <p className="text-xl font-extrabold text-brand-primary mt-1">{data?.stats?.projects_under_review ?? 0}</p>
              </div>
              <div className="p-3 bg-slate-50 rounded-xl text-center">
                <span className="text-[11px] font-bold text-emerald-700 uppercase">Published</span>
                <p className="text-xl font-extrabold text-emerald-700 mt-1">{data?.stats?.projects_published ?? 0}</p>
              </div>
            </div>
          </div>

          {(data?.stats?.projects_count ?? 0) === 0 && (
            <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-brand-muted">
              <span>No showcase projects created yet.</span>
              <Link to="/my-projects" className="text-brand-primary font-bold hover:underline">
                + Add Project
              </Link>
            </div>
          )}
        </div>

        {/* Applications Overview Card */}
        <div className="bg-white rounded-card border border-brand-border shadow-card p-5 sm:p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
                  <Send className="w-4 h-4" />
                </div>
                <h3 className="font-display font-bold text-base text-brand-text">Applications Overview</h3>
              </div>
              <Link to="/applications" className="text-xs font-semibold text-brand-primary hover:underline flex items-center gap-1">
                <span>Tracker</span>
                <ArrowRight className="w-3 h-3" />
              </Link>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4">
              <div className="p-3 bg-slate-50 rounded-xl text-center">
                <span className="text-[11px] font-bold text-slate-500 uppercase">Submitted</span>
                <p className="text-xl font-extrabold text-brand-text mt-1">{data?.stats?.active_applications_count ?? 0}</p>
              </div>
              <div className="p-3 bg-slate-50 rounded-xl text-center">
                <span className="text-[11px] font-bold text-sky-700 uppercase">In Review</span>
                <p className="text-xl font-extrabold text-sky-700 mt-1">{data?.stats?.applications_applied ?? 0}</p>
              </div>
              <div className="p-3 bg-slate-50 rounded-xl text-center">
                <span className="text-[11px] font-bold text-purple-700 uppercase">Interview</span>
                <p className="text-xl font-extrabold text-purple-700 mt-1">{data?.stats?.interviews_scheduled_count ?? 0}</p>
              </div>
              <div className="p-3 bg-slate-50 rounded-xl text-center">
                <span className="text-[11px] font-bold text-emerald-700 uppercase">Offers</span>
                <p className="text-xl font-extrabold text-emerald-700 mt-1">{data?.stats?.applications_offer ?? 0}</p>
              </div>
            </div>
          </div>

          {(data?.stats?.active_applications_count ?? 0) === 0 && (
            <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-brand-muted">
              <span>No submitted applications in pipeline.</span>
              <Link to="/jobs" className="text-brand-primary font-bold hover:underline">
                Explore Open Jobs
              </Link>
            </div>
          )}
        </div>
      </div>

      {/* 8. Recently Applied Section */}
      <div className="bg-white rounded-card border border-brand-border shadow-card p-5 sm:p-6">
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <Briefcase className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-display font-bold text-base text-brand-text">Recently Applied</h3>
              <p className="text-xs text-brand-muted">Track your submitted job applications and status progression.</p>
            </div>
          </div>
          <Link
            to="/applications"
            className="text-xs font-semibold text-brand-primary hover:underline inline-flex items-center gap-1"
          >
            <span>View all</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="mt-4">
          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="p-3.5 border border-slate-100 rounded-xl space-y-2">
                  <Skeleton className="h-4 w-1/3" />
                  <Skeleton className="h-3 w-1/4" />
                </div>
              ))}
            </div>
          ) : (data?.recent_applications || []).length === 0 ? (
            <div className="py-10 text-center rounded-2xl bg-slate-50/60 border border-dashed border-slate-200 p-6">
              <div className="w-12 h-12 rounded-2xl bg-white shadow-xs border border-slate-200 text-slate-400 flex items-center justify-center mx-auto mb-3">
                <Briefcase className="w-6 h-6" />
              </div>
              <h4 className="text-sm font-bold text-slate-800">You haven't applied to any jobs yet.</h4>
              <p className="text-xs text-brand-muted mt-1 max-w-sm mx-auto">
                Explore student internships, entry-level engineering roles, and apply to track your interviews here.
              </p>
              <div className="mt-4">
                <Link to="/jobs">
                  <Button size="sm" variant="primary" leftIcon={Briefcase}>
                    Explore Jobs
                  </Button>
                </Link>
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-slate-400 font-semibold uppercase tracking-wider text-[10px]">
                    <th className="pb-2.5">Position / Role</th>
                    <th className="pb-2.5">Company</th>
                    <th className="pb-2.5">Location</th>
                    <th className="pb-2.5">Date Applied</th>
                    <th className="pb-2.5">Status</th>
                    <th className="pb-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(data?.recent_applications || []).map((app) => {
                    const getStatusBadge = (st) => {
                      switch (st) {
                        case 'Interviewing':
                          return <Badge variant="secondary">Interviewing</Badge>;
                        case 'Offer':
                          return <Badge variant="approved">Offer</Badge>;
                        case 'Rejected':
                          return <Badge variant="danger">Rejected</Badge>;
                        case 'Applied':
                        default:
                          return <Badge variant="neutral">Applied</Badge>;
                      }
                    };

                    return (
                      <tr key={app.id} className="hover:bg-slate-50/60 transition-colors">
                        <td className="py-3 font-bold text-brand-text">{app.position_title}</td>
                        <td className="py-3 text-slate-600 font-medium">{app.company_name}</td>
                        <td className="py-3 text-slate-500">{app.job_location || 'Remote'}</td>
                        <td className="py-3 text-slate-500">{formatRelativeTime(app.applied_date)}</td>
                        <td className="py-3">{getStatusBadge(app.status)}</td>
                        <td className="py-3 text-right">
                          <Link
                            to="/applications"
                            className="text-brand-primary font-semibold hover:underline inline-flex items-center gap-1"
                          >
                            <span>Details</span>
                            <ArrowRight className="w-3 h-3" />
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* 9. Main Two-Column Layout: Activity Feed & Recommended Opportunities */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Recent Activity Timeline (7 Cols) */}
        <div className="lg:col-span-7 bg-white rounded-card border border-brand-border shadow-card p-5 sm:p-6 flex flex-col">
          <div className="flex items-center justify-between pb-4 border-b border-slate-100">
            <div className="flex items-center gap-2.5">
              <div className="w-7 h-7 rounded-lg bg-blue-50 text-brand-primary flex items-center justify-center">
                <Clock className="w-4 h-4" />
              </div>
              <h3 className="font-display font-bold text-base text-brand-text">
                Recent Activity
              </h3>
            </div>
            <span className="text-xs text-brand-muted font-medium">
              {(data?.recent_activity || []).length} events
            </span>
          </div>

          <div className="mt-4 flex-1">
            {loading ? (
              <div className="space-y-4 py-2">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="flex gap-3">
                    <Skeleton className="w-8 h-8 rounded-full shrink-0" />
                    <div className="flex-1 space-y-2">
                      <Skeleton className="h-4 w-3/4" />
                      <Skeleton className="h-3 w-1/3" />
                    </div>
                  </div>
                ))}
              </div>
            ) : (data?.recent_activity || []).length === 0 ? (
              <div className="py-12 text-center text-brand-muted">
                <Compass className="w-8 h-8 mx-auto text-slate-300 mb-2" />
                <p className="text-xs font-medium">No recent activity yet.</p>
                <p className="text-[11px] mt-1 text-slate-400">
                  Actions you take on projects or applications will appear here.
                </p>
              </div>
            ) : (
              <div className="relative pl-6 space-y-6 before:absolute before:left-2.5 before:top-3 before:bottom-3 before:w-0.5 before:bg-slate-100">
                {(data?.recent_activity || []).map((activity) => {
                  const getCategoryStyles = (cat) => {
                    switch (cat) {
                      case 'account':
                        return {
                          dot: 'bg-blue-500 ring-blue-100',
                          badge: 'neutral',
                        };
                      case 'resume':
                        return {
                          dot: 'bg-cyan-500 ring-cyan-100',
                          badge: 'cyan',
                        };
                      case 'application':
                        return {
                          dot: 'bg-emerald-500 ring-emerald-100',
                          badge: 'approved',
                        };
                      case 'project':
                      default:
                        return {
                          dot: 'bg-brand-primary ring-blue-100',
                          badge: 'primary',
                        };
                    }
                  };

                  const styles = getCategoryStyles(activity.category);

                  return (
                    <div key={activity.id} className="relative group">
                      {/* Timeline dot */}
                      <span
                        className={`absolute -left-6 top-1 w-2.5 h-2.5 rounded-full ring-4 ${styles.dot}`}
                      />

                      <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-brand-text">
                            {activity.action}
                          </span>
                          <span className="text-[10px] font-semibold uppercase px-1.5 py-0.2 rounded bg-slate-100 text-slate-600">
                            {activity.category}
                          </span>
                        </div>
                        <span className="text-[11px] text-slate-400">
                          {formatRelativeTime(activity.timestamp)}
                        </span>
                      </div>

                      <p className="text-xs text-brand-muted mt-1 leading-relaxed">
                        {activity.title}
                      </p>

                      {activity.link && (
                        <Link
                          to={activity.link}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand-primary hover:underline mt-1.5"
                        >
                          <span>View details</span>
                          <ArrowRight className="w-3 h-3" />
                        </Link>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Recommended Opportunities (5 Cols) */}
        <div className="lg:col-span-5 bg-white rounded-card border border-brand-border shadow-card p-5 sm:p-6 flex flex-col">
          <div className="flex items-center justify-between pb-4 border-b border-slate-100">
            <div className="flex items-center gap-2.5">
              <div className="w-7 h-7 rounded-lg bg-cyan-50 text-brand-cyan flex items-center justify-center">
                <TrendingUp className="w-4 h-4" />
              </div>
              <h3 className="font-display font-bold text-base text-brand-text">
                Recommended For You
              </h3>
            </div>
            {/* Filter Toggle */}
            <div className="flex items-center bg-slate-100 p-0.5 rounded-lg text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => setRecFilter('all')}
                className={`px-2 py-0.5 rounded-md transition-all ${
                  recFilter === 'all'
                    ? 'bg-white text-brand-primary shadow-xs'
                    : 'text-slate-500 hover:text-brand-text'
                }`}
              >
                All
              </button>
              <button
                type="button"
                onClick={() => setRecFilter('project')}
                className={`px-2 py-0.5 rounded-md transition-all ${
                  recFilter === 'project'
                    ? 'bg-white text-brand-primary shadow-xs'
                    : 'text-slate-500 hover:text-brand-text'
                }`}
              >
                Projects
              </button>
              <button
                type="button"
                onClick={() => setRecFilter('job')}
                className={`px-2 py-0.5 rounded-md transition-all ${
                  recFilter === 'job'
                    ? 'bg-white text-brand-primary shadow-xs'
                    : 'text-slate-500 hover:text-brand-text'
                }`}
              >
                Jobs
              </button>
            </div>
          </div>

          <div className="mt-4 flex-1 space-y-3">
            {loading ? (
              <div className="space-y-3">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="p-3.5 border border-slate-100 rounded-xl space-y-2">
                    <Skeleton className="h-4 w-3/4" />
                    <Skeleton className="h-3 w-1/2" />
                  </div>
                ))}
              </div>
            ) : filteredRecommendations.length === 0 ? (
              <div className="py-12 text-center text-brand-muted">
                <p className="text-xs">No opportunities matching this filter.</p>
              </div>
            ) : (
              filteredRecommendations.map((item) => {
                const isJob = item.category === 'job';

                return (
                  <div
                    key={item.id}
                    className="p-3.5 rounded-xl border border-brand-border bg-slate-50/50 hover:bg-white hover:border-brand-primary/40 hover:shadow-xs transition-all flex flex-col justify-between group"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                              isJob
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-blue-50 text-brand-primary border border-blue-200'
                            }`}
                          >
                            {isJob ? 'Role' : 'Project Guide'}
                          </span>
                          <span className="text-[11px] font-semibold text-slate-500">
                            {item.organization}
                          </span>
                        </div>
                        <span className="text-[10px] font-semibold text-brand-primary bg-blue-50/70 px-1.5 py-0.5 rounded">
                          {item.tag}
                        </span>
                      </div>

                      <h4 className="text-xs font-bold text-brand-text mt-2 group-hover:text-brand-primary transition-colors">
                        {item.title}
                      </h4>

                      <p className="text-[11px] text-brand-muted mt-0.5">
                        {item.domain} • {item.location}
                      </p>
                    </div>

                    <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between">
                      <span className="text-[11px] text-slate-400">
                        {isJob ? 'Verified employer' : 'Step-by-step mentor guide'}
                      </span>
                      <Link
                        to={item.link}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-brand-primary hover:underline"
                      >
                        <span>{isJob ? 'View Role' : 'Explore'}</span>
                        <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
                      </Link>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="mt-4 pt-3 border-t border-slate-100 text-center">
            <Link
              to={recFilter === 'job' ? '/jobs' : '/projects'}
              className="text-xs font-semibold text-brand-primary hover:underline inline-flex items-center gap-1"
            >
              <span>Explore all {recFilter === 'job' ? 'job postings' : 'projects'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </div>

      {/* 8. CAREER READINESS CRITERIA MODAL */}
      <Modal
        isOpen={criteriaModalOpen}
        onClose={() => setCriteriaModalOpen(false)}
        title="Career Readiness Track & Criteria"
        size="lg"
      >
        <div className="space-y-5">
          {/* Header Summary */}
          <div className="p-4 bg-gradient-to-r from-blue-900 to-brand-primary rounded-2xl text-white flex items-center justify-between shadow-sm">
            <div>
              <span className="text-[10px] uppercase font-bold tracking-wider text-cyan-200 block">
                {data?.readiness_stage || 'Stage 1: Profile Setup'}
              </span>
              <h3 className="font-display font-bold text-xl text-white">
                Readiness Score: <span className="text-cyan-300">{data?.readiness_score ?? 0}%</span>
              </h3>
              <p className="text-xs text-blue-100 mt-0.5">
                {data?.readiness_details?.stage_description || 'Track your progress from profile setup to industry candidate.'}
              </p>
            </div>
            <div className="w-14 h-14 rounded-2xl bg-white/10 backdrop-blur-sm border border-white/20 flex flex-col items-center justify-center shrink-0">
              <span className="text-lg font-extrabold text-cyan-300">{data?.readiness_score ?? 0}</span>
              <span className="text-[9px] font-bold text-blue-200 uppercase">/ 100</span>
            </div>
          </div>

          <p className="text-xs text-slate-600 leading-relaxed">
            Your Career Readiness Score is calculated from 5 documented platform criteria with transparent weights totalling 100%. Scores update automatically when you achieve verified milestones.
          </p>

          {/* Criteria List */}
          <div className="space-y-3">
            {(data?.readiness_details?.criteria || [
              { id: 'profile', name: 'Profile Foundation', weight: 20, score: 0, status: 'not_started', improvement: 'Add headline, bio, university, and social links in Profile.', link: '/profile' },
              { id: 'resume', name: 'Resume & ATS Optimization', weight: 20, score: 0, status: 'not_started', improvement: 'Select an ATS template and run a resume match scan.', link: '/templates' },
              { id: 'skills', name: 'Skill Intelligence & Roadmap', weight: 20, score: 0, status: 'not_started', improvement: 'Select target role and confirm technical skills.', link: '/skill-intelligence' },
              { id: 'projects', name: 'Practical Projects & Verification', weight: 25, score: 0, status: 'not_started', improvement: 'Create and submit a project with GitHub repo in My Projects.', link: '/my-projects' },
              { id: 'applications', name: 'Opportunities & Applications', weight: 15, score: 0, status: 'not_started', improvement: 'Submit internship or job applications to connect with employers.', link: '/jobs' },
            ]).map((crit) => (
              <div
                key={crit.id}
                className="p-3.5 bg-slate-50/70 rounded-2xl border border-slate-200 space-y-2 hover:border-brand-primary/30 transition-colors"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-brand-text">{crit.name}</span>
                    <span className="text-[10px] font-semibold text-slate-400">({crit.weight}% weight)</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-extrabold text-brand-primary">
                      {crit.score} / {crit.weight} pts
                    </span>
                    <Badge
                      variant={crit.status === 'completed' ? 'approved' : crit.status === 'in_progress' ? 'pending' : 'neutral'}
                      size="sm"
                    >
                      {crit.status === 'completed' ? 'Completed' : crit.status === 'in_progress' ? 'In Progress' : 'Not Started'}
                    </Badge>
                  </div>
                </div>

                {/* Progress bar */}
                <div className="w-full bg-slate-200 h-1.5 rounded-full overflow-hidden">
                  <div
                    className="bg-gradient-to-r from-brand-primary to-cyan-500 h-full rounded-full transition-all duration-500"
                    style={{ width: `${Math.min(Math.max(crit.percentage ?? ((crit.score / crit.weight) * 100), 0), 100)}%` }}
                  />
                </div>

                <div className="flex items-center justify-between text-[11px] pt-1">
                  <span className="text-slate-500 text-xs">{crit.improvement}</span>
                  <Link
                    to={crit.link}
                    onClick={() => setCriteriaModalOpen(false)}
                    className="shrink-0 text-brand-primary font-bold hover:underline inline-flex items-center gap-1 ml-2"
                  >
                    <span>Take Action</span>
                    <ArrowRight className="w-3 h-3" />
                  </Link>
                </div>
              </div>
            ))}
          </div>

          {/* Action Footer */}
          <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
            <span className="text-xs text-slate-500">
              Next Step: {data?.next_milestone}
            </span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setCriteriaModalOpen(false)}
            >
              Close
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
