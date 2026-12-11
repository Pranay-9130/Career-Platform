// One place for every lazily loaded page, so routes and background preloading
// use the same chunks.

// Public, auth and shared pages
export const publicPageImports = {
  AboutPage: () => import('../pages/public/AboutPage'),
  ProjectsPage: () => import('../pages/public/ProjectsPage'),
  ProjectDetailPage: () => import('../pages/public/ProjectDetailPage'),
  JobsPage: () => import('../pages/public/JobsPage'),
  JobDetailPage: () => import('../pages/public/JobDetailPage'),
  TemplatesPage: () => import('../pages/public/TemplatesPage'),
  ContactPage: () => import('../pages/public/ContactPage'),
  DownloadAppPage: () => import('../pages/public/DownloadAppPage'),
  DesignSystemShowcasePage: () => import('../pages/public/DesignSystemShowcasePage'),
  SubmissionGuidelinesPage: () => import('../pages/public/SubmissionGuidelinesPage'),
  TermsPage: () => import('../pages/public/TermsPage'),
  PrivacyPage: () => import('../pages/public/PrivacyPage'),
  PublicProfilePage: () => import('../pages/public/PublicProfilePage'),
  PublicAtsAnalyzerPage: () => import('../pages/public/features/PublicAtsAnalyzerPage'),
  PublicSkillIntelligencePage: () => import('../pages/public/features/PublicSkillIntelligencePage'),
  PublicPlacementPrepPage: () => import('../pages/public/features/PublicPlacementPrepPage'),
  PublicCollegeSurvivalKitPage: () => import('../pages/public/features/PublicCollegeSurvivalKitPage'),
  CollegeSurvivalKitPage: () => import('../pages/public/CollegeSurvivalKitPage'),
  NotFoundPage: () => import('../pages/NotFoundPage'),
  LoginPage: () => import('../pages/auth/LoginPage'),
  RegisterPage: () => import('../pages/auth/RegisterPage'),
  ForgotPasswordPage: () => import('../pages/auth/ForgotPasswordPage'),
  ResetPasswordPage: () => import('../pages/auth/ResetPasswordPage'),
};

// Student workspace pages
export const studentPageImports = {
  DashboardPage: () => import('../pages/student/DashboardPage'),
  ProfilePage: () => import('../pages/student/ProfilePage'),
  ProjectSubmissionPage: () => import('../pages/student/ProjectSubmissionPage'),
  MyProjectsPage: () => import('../pages/student/MyProjectsPage'),
  ApplicationsPage: () => import('../pages/student/ApplicationsPage'),
  SavedWorkspacePage: () => import('../pages/student/SavedWorkspacePage'),
  AtsAnalyzerPage: () => import('../pages/student/AtsAnalyzerPage'),
  ResumeListPage: () => import('../pages/student/resumeBuilder/ResumeListPage'),
  ResumeEditorPage: () => import('../pages/student/resumeBuilder/ResumeEditorPage'),
  SkillIntelligencePage: () => import('../pages/student/SkillIntelligencePage'),
  CareerDiscoveryPage: () => import('../pages/student/CareerDiscoveryPage'),
  PlacementPrepLandingPage: () => import('../pages/student/PlacementPrepLandingPage'),
  PlacementPrepRolePage: () => import('../pages/student/PlacementPrepRolePage'),
  MarketplacePage: () => import('../pages/student/MarketplacePage'),
  MyCollegePage: () => import('../pages/student/MyCollegePage'),
  PlacementProfilePage: () => import('../pages/student/PlacementProfilePage'),
  MarketplaceDetailPage: () => import('../pages/student/MarketplaceDetailPage'),
  MyListingsPage: () => import('../pages/student/MyListingsPage'),
  LibraryPage: () => import('../pages/student/LibraryPage'),
};

// Admin pages
export const adminPageImports = {
  AdminDashboardPage: () => import('../pages/admin/AdminDashboardPage'),
  AdminPlacementPrepPage: () => import('../pages/admin/AdminPlacementPrepPage'),
  AdminAnnouncementsPage: () => import('../pages/admin/AdminAnnouncementsPage'),
  AdminEmailPage: () => import('../pages/admin/AdminEmailPage'),
  AdminAuditLogPage: () => import('../pages/admin/AdminAuditLogPage'),
  AdminProjectReportsPage: () => import('../pages/admin/AdminProjectReportsPage'),
  AdminMetricsPage: () => import('../pages/admin/AdminMetricsPage'),
  AdminInsightsPage: () => import('../pages/admin/AdminInsightsPage'),
  AdminUsersPage: () => import('../pages/admin/AdminUsersPage'),
  AdminProjectCatalogPage: () => import('../pages/admin/AdminProjectCatalogPage'),
  AdminSettingsPage: () => import('../pages/admin/AdminSettingsPage'),
  AdminMonitoringPage: () => import('../pages/admin/AdminMonitoringPage'),
  AdminJobApplicantsPage: () => import('../pages/admin/AdminJobApplicantsPage'),
  AdminCareerRolesPage: () => import('../pages/admin/AdminCareerRolesPage'),
  AdminMarketplacePage: () => import('../pages/admin/AdminMarketplacePage'),
  AdminCollegesPage: () => import('../pages/admin/AdminCollegesPage'),
};
