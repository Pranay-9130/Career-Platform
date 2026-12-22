import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';

// Auth Context & Guards
import { AuthProvider } from './context/AuthContext';
import { ProtectedRoute, RoleGuard } from './components/auth';
import PageLoadingFallback from './components/common/PageLoadingFallback';
import ScrollToTop from './components/common/ScrollToTop';
import { ErrorBoundary } from './components/common';
import NoIndex from './components/common/NoIndex';

// Layouts
import PublicLayout from './layouts/PublicLayout';
import { publicPageImports, studentPageImports, adminPageImports } from './routes/pageImports';

// Resilient dynamic chunk loader to prevent deployment stale-chunk errors
function lazyWithRetry(componentImport) {
  return lazy(async () => {
    const pageHasBeenForceRefreshed =
      typeof window !== 'undefined' &&
      window.sessionStorage.getItem('page-has-been-force-refreshed') === 'true';
    try {
      const component = await componentImport();
      if (typeof window !== 'undefined') {
        window.sessionStorage.setItem('page-has-been-force-refreshed', 'false');
      }
      return component;
    } catch (error) {
      if (!pageHasBeenForceRefreshed && typeof window !== 'undefined') {
        window.sessionStorage.setItem('page-has-been-force-refreshed', 'true');
        window.location.reload();
        return { default: () => null };
      }
      throw error;
    }
  });
}

const SharedLayout = lazyWithRetry(() => import('./layouts/SharedLayout'));
const AdminLayout = lazyWithRetry(() => import('./layouts/AdminLayout'));
const PlacementLayout = lazyWithRetry(() => import('./layouts/PlacementLayout'));

// Eagerly loaded entry page for instant initial rendering
import HomePage from './pages/public/HomePage';

// Lazy Loaded Secondary Public Pages
const AboutPage = lazyWithRetry(publicPageImports.AboutPage);
const ProjectsPage = lazyWithRetry(publicPageImports.ProjectsPage);
const ProjectDetailPage = lazyWithRetry(publicPageImports.ProjectDetailPage);
const JobsPage = lazyWithRetry(publicPageImports.JobsPage);
const JobDetailPage = lazyWithRetry(publicPageImports.JobDetailPage);
const TemplatesPage = lazyWithRetry(publicPageImports.TemplatesPage);
const ContactPage = lazyWithRetry(publicPageImports.ContactPage);
const DownloadAppPage = lazyWithRetry(publicPageImports.DownloadAppPage);
const DesignSystemShowcasePage = lazyWithRetry(publicPageImports.DesignSystemShowcasePage);
const SubmissionGuidelinesPage = lazyWithRetry(publicPageImports.SubmissionGuidelinesPage);
const TermsPage = lazyWithRetry(publicPageImports.TermsPage);
const PrivacyPage = lazyWithRetry(publicPageImports.PrivacyPage);
const PublicProfilePage = lazyWithRetry(publicPageImports.PublicProfilePage);
const PublicAtsAnalyzerPage = lazyWithRetry(publicPageImports.PublicAtsAnalyzerPage);
const PublicSkillIntelligencePage = lazyWithRetry(publicPageImports.PublicSkillIntelligencePage);
const PublicPlacementPrepPage = lazyWithRetry(publicPageImports.PublicPlacementPrepPage);
const PublicCollegeSurvivalKitPage = lazyWithRetry(publicPageImports.PublicCollegeSurvivalKitPage);
const CollegeSurvivalKitPage = lazyWithRetry(publicPageImports.CollegeSurvivalKitPage);
const NotFoundPage = lazyWithRetry(publicPageImports.NotFoundPage);

// Lazy Loaded Auth Pages
const LoginPage = lazyWithRetry(publicPageImports.LoginPage);
const RegisterPage = lazyWithRetry(publicPageImports.RegisterPage);
const ForgotPasswordPage = lazyWithRetry(publicPageImports.ForgotPasswordPage);
const ResetPasswordPage = lazyWithRetry(publicPageImports.ResetPasswordPage);

// Lazy Loaded Student Workspace Pages
const DashboardPage = lazyWithRetry(studentPageImports.DashboardPage);
const ProfilePage = lazyWithRetry(studentPageImports.ProfilePage);
const ProjectSubmissionPage = lazyWithRetry(studentPageImports.ProjectSubmissionPage);
const MyProjectsPage = lazyWithRetry(studentPageImports.MyProjectsPage);
const ApplicationsPage = lazyWithRetry(studentPageImports.ApplicationsPage);
const SavedWorkspacePage = lazyWithRetry(studentPageImports.SavedWorkspacePage);
const AtsAnalyzerPage = lazyWithRetry(studentPageImports.AtsAnalyzerPage);
const ResumeListPage = lazyWithRetry(studentPageImports.ResumeListPage);
const ResumeEditorPage = lazyWithRetry(studentPageImports.ResumeEditorPage);
const SkillIntelligencePage = lazyWithRetry(studentPageImports.SkillIntelligencePage);
const CareerDiscoveryPage = lazyWithRetry(studentPageImports.CareerDiscoveryPage);
const PlacementPrepLandingPage = lazyWithRetry(studentPageImports.PlacementPrepLandingPage);
const PlacementPrepRolePage = lazyWithRetry(studentPageImports.PlacementPrepRolePage);

// Lazy Loaded Admin Pages
const AdminDashboardPage = lazyWithRetry(adminPageImports.AdminDashboardPage);
const AdminPlacementPrepPage = lazyWithRetry(adminPageImports.AdminPlacementPrepPage);
const AdminAnnouncementsPage = lazyWithRetry(adminPageImports.AdminAnnouncementsPage);
const AdminEmailPage = lazyWithRetry(adminPageImports.AdminEmailPage);
const AdminAuditLogPage = lazyWithRetry(adminPageImports.AdminAuditLogPage);
const AdminProjectReportsPage = lazyWithRetry(adminPageImports.AdminProjectReportsPage);
const AdminMetricsPage = lazyWithRetry(adminPageImports.AdminMetricsPage);
const AdminInsightsPage = lazyWithRetry(adminPageImports.AdminInsightsPage);
const AdminUsersPage = lazyWithRetry(adminPageImports.AdminUsersPage);
const AdminProjectCatalogPage = lazyWithRetry(adminPageImports.AdminProjectCatalogPage);
const AdminSettingsPage = lazyWithRetry(adminPageImports.AdminSettingsPage);
const AdminMonitoringPage = lazyWithRetry(adminPageImports.AdminMonitoringPage);
const AdminJobApplicantsPage = lazyWithRetry(adminPageImports.AdminJobApplicantsPage);
const AdminCareerRolesPage = lazyWithRetry(adminPageImports.AdminCareerRolesPage);
const MarketplacePage = lazyWithRetry(studentPageImports.MarketplacePage);
const MarketplaceDetailPage = lazyWithRetry(studentPageImports.MarketplaceDetailPage);
const MyListingsPage = lazyWithRetry(studentPageImports.MyListingsPage);
const LibraryPage = lazyWithRetry(studentPageImports.LibraryPage);
const AdminMarketplacePage = lazyWithRetry(adminPageImports.AdminMarketplacePage);
const MyCollegePage = lazyWithRetry(studentPageImports.MyCollegePage);
const PlacementProfilePage = lazyWithRetry(studentPageImports.PlacementProfilePage);
const CampusPlacementsPage = lazyWithRetry(studentPageImports.CampusPlacementsPage);
const RegisterCollegePage = lazyWithRetry(studentPageImports.RegisterCollegePage);
const PlacementOverviewPage = lazyWithRetry(studentPageImports.PlacementOverviewPage);
const PlacementDrivesPage = lazyWithRetry(studentPageImports.PlacementDrivesPage);
const PlacementMockTestsPage = lazyWithRetry(studentPageImports.PlacementMockTestsPage);
const PlacementStudentsPage = lazyWithRetry(studentPageImports.PlacementStudentsPage);
const PlacementImportPage = lazyWithRetry(studentPageImports.PlacementImportPage);
const PlacementChangesPage = lazyWithRetry(studentPageImports.PlacementChangesPage);
const PlacementCollegePage = lazyWithRetry(studentPageImports.PlacementCollegePage);
const LegacyPlacementRedirect = lazyWithRetry(studentPageImports.LegacyPlacementRedirect);
const DriveEditorPage = lazyWithRetry(studentPageImports.DriveEditorPage);
const DriveDetailPage = lazyWithRetry(studentPageImports.DriveDetailPage);
const StudentReviewPage = lazyWithRetry(studentPageImports.StudentReviewPage);
const AdminCollegesPage = lazyWithRetry(adminPageImports.AdminCollegesPage);
const AdminJobDiscoveryPage = lazyWithRetry(adminPageImports.AdminJobDiscoveryPage);

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <ScrollToTop />
        <ErrorBoundary>
          <Suspense fallback={<PageLoadingFallback />}>
            <Routes>
              {/* Public Marketing, Discovery & Portfolio Routes */}
              <Route element={<PublicLayout />}>
                <Route path="/" element={<HomePage />} />
                <Route path="/about" element={<AboutPage />} />
                <Route path="/contact" element={<ContactPage />} />
                <Route path="/terms" element={<TermsPage />} />
                <Route path="/terms-and-conditions" element={<Navigate to="/terms" replace />} />
                <Route path="/terms-of-service" element={<Navigate to="/terms" replace />} />
                <Route path="/privacy" element={<PrivacyPage />} />
                <Route path="/privacy-policy" element={<Navigate to="/privacy" replace />} />
                <Route path="/download-app" element={<DownloadAppPage />} />
                <Route path="/download" element={<Navigate to="/download-app" replace />} />
                <Route path="/design-system" element={<><NoIndex path="/design-system" /><DesignSystemShowcasePage /></>} />

                {/* Public Feature Preview Pages */}
                <Route path="/features/career-discovery" element={<Navigate to="/career-discovery" replace />} />
                <Route path="/features/ats-analyzer" element={<PublicAtsAnalyzerPage />} />
                <Route path="/features/skill-intelligence" element={<PublicSkillIntelligencePage />} />
                <Route path="/features/resume-builder" element={<Navigate to="/templates" replace />} />
                <Route path="/features/placement-preparation" element={<PublicPlacementPrepPage />} />
                <Route path="/features/college-survival-kit" element={<PublicCollegeSurvivalKitPage />} />

                {/* Public Student Portfolio Routes */}
                <Route path="/u/:username" element={<PublicProfilePage />} />
                <Route path="/profile/:username" element={<PublicProfilePage />} />
                <Route path="/portfolio/:username" element={<PublicProfilePage />} />

                {/* Auth Flow */}
                <Route path="/login" element={<><NoIndex path="/login" /><LoginPage /></>} />
                <Route path="/register" element={<><NoIndex path="/register" /><RegisterPage /></>} />
                <Route path="/forgot-password" element={<><NoIndex path="/forgot-password" /><ForgotPasswordPage /></>} />
                <Route path="/reset-password" element={<><NoIndex title="Reset Password" /><ResetPasswordPage /></>} />
              </Route>

              {/* Workspace: signed-in people keep the sidebar on every app page; shared pages fall back to the public layout for visitors */}
              <Route element={<SharedLayout />}>
                <Route path="/projects" element={<ProjectsPage />} />
                <Route
                  path="/projects/submit"
                  element={
                    <ProtectedRoute allowedRoles={['STUDENT', 'CONTRIBUTOR', 'ADMIN']}>
                      <ProjectSubmissionPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/projects/:slug/edit"
                  element={
                    <ProtectedRoute allowedRoles={['STUDENT', 'CONTRIBUTOR', 'ADMIN']}>
                      <ProjectSubmissionPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/projects/edit/:slug"
                  element={
                    <ProtectedRoute allowedRoles={['STUDENT', 'CONTRIBUTOR', 'ADMIN']}>
                      <ProjectSubmissionPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/projects/:slug"
                  element={<ProjectDetailPage />}
                />
                <Route path="/submission-guidelines" element={<SubmissionGuidelinesPage />} />
                <Route path="/guidelines" element={<SubmissionGuidelinesPage />} />
                <Route path="/projects/submit/guidelines" element={<SubmissionGuidelinesPage />} />
                <Route path="/jobs" element={<JobsPage />} />
                <Route
                  path="/jobs/:id"
                  element={
                    <ProtectedRoute>
                      <JobDetailPage />
                    </ProtectedRoute>
                  }
                />
                <Route path="/templates" element={<TemplatesPage />} />
                <Route path="/college-survival-kit" element={<CollegeSurvivalKitPage />} />
                <Route path="/college-survival-kit/:toolId" element={<CollegeSurvivalKitPage />} />
                {/* Student Workspace Routes: Protected by Session */}
                <Route element={<ProtectedRoute allowedRoles={['STUDENT', 'CONTRIBUTOR', 'ADMIN']} />}>
                  <Route path="/dashboard" element={<DashboardPage />} />
                  <Route path="/career-discovery" element={<CareerDiscoveryPage />} />
                  <Route path="/my-projects" element={<MyProjectsPage />} />
                  <Route path="/resume-builder" element={<ResumeListPage />} />
                  <Route path="/resume-builder/:id" element={<ResumeEditorPage />} />
                  <Route path="/ats-analyzer" element={<AtsAnalyzerPage />} />
                  <Route path="/skill-intelligence" element={<SkillIntelligencePage />} />
                  <Route path="/placement-preparation" element={<PlacementPrepLandingPage />} />
                  <Route path="/placement-preparation/:roleSlug" element={<PlacementPrepRolePage />} />
                  <Route path="/applications" element={<ApplicationsPage />} />
                  <Route path="/saved" element={<SavedWorkspacePage />} />
                  <Route path="/marketplace" element={<MarketplacePage />} />
                  <Route path="/my-college" element={<MyCollegePage />} />
                  <Route path="/placement-profile" element={<PlacementProfilePage />} />
                  <Route path="/campus-placements" element={<CampusPlacementsPage />} />
                  <Route path="/register-college" element={<RegisterCollegePage />} />
                  <Route path="/placement-cell/*" element={<LegacyPlacementRedirect />} />
                  <Route path="/marketplace/my-listings" element={<MyListingsPage />} />
                  <Route path="/marketplace/:projectId" element={<MarketplaceDetailPage />} />
                  <Route path="/library" element={<LibraryPage />} />
                  <Route path="/profile" element={<ProfilePage />} />
                  <Route path="/settings" element={<Navigate to="/profile" replace />} />
                </Route>
              </Route>

              {/* Placement dashboard: a separate layout for college placement staff */}
              <Route element={<ProtectedRoute allowedRoles={['STUDENT', 'CONTRIBUTOR', 'ADMIN']} />}>
                <Route path="/placement" element={<PlacementLayout />}>
                  <Route index element={<PlacementOverviewPage />} />
                  <Route path="drives" element={<PlacementDrivesPage />} />
                  <Route path="mock-tests" element={<PlacementMockTestsPage />} />
                  <Route path="drives/new" element={<DriveEditorPage />} />
                  <Route path="drives/:id" element={<DriveDetailPage />} />
                  <Route path="drives/:id/edit" element={<DriveEditorPage />} />
                  <Route path="students" element={<PlacementStudentsPage />} />
                  <Route path="import" element={<PlacementImportPage />} />
                  <Route path="students/:id" element={<StudentReviewPage />} />
                  <Route path="changes" element={<PlacementChangesPage />} />
                  <Route path="college" element={<PlacementCollegePage />} />
                </Route>
              </Route>

              {/* Admin Console Routes: Protected by Admin RoleGuard */}
              <Route element={<RoleGuard allowedRoles={['ADMIN']} />}>
                <Route path="/admin" element={<AdminLayout />}>
                  <Route index element={<Navigate to="/admin/dashboard" replace />} />
                  <Route path="dashboard" element={<AdminDashboardPage />} />
                  <Route path="metrics" element={<AdminMetricsPage />} />
                  <Route path="insights" element={<AdminInsightsPage />} />
                  <Route path="projects" element={<AdminDashboardPage />} />
                  <Route path="jobs" element={<AdminDashboardPage />} />
                  <Route path="jobs/:jobId/applicants" element={<AdminJobApplicantsPage />} />
                  <Route path="students" element={<AdminDashboardPage />} />
                  <Route path="users" element={<AdminUsersPage />} />
                  <Route path="templates" element={<AdminDashboardPage />} />
                  <Route path="placement-preparation" element={<AdminPlacementPrepPage />} />
                  <Route path="career-roles" element={<AdminCareerRolesPage />} />
                  <Route path="announcements" element={<AdminAnnouncementsPage />} />
                  <Route path="emails" element={<AdminEmailPage />} />
                  <Route path="audit-log" element={<AdminAuditLogPage />} />
                  <Route path="settings" element={<AdminSettingsPage />} />
                  <Route path="monitoring" element={<AdminMonitoringPage />} />
                  <Route path="project-reports" element={<AdminProjectReportsPage />} />
                  <Route path="project-catalog" element={<AdminProjectCatalogPage />} />
                  <Route path="marketplace" element={<AdminMarketplacePage />} />
                  <Route path="colleges" element={<AdminCollegesPage />} />
                  <Route path="job-discovery" element={<AdminJobDiscoveryPage />} />
                </Route>
              </Route>

              {/* 404 Fallback */}
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </Suspense>
        </ErrorBoundary>
      </BrowserRouter>
    </AuthProvider>
  );
}
