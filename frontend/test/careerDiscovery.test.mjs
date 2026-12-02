import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');

test('careerDiscoveryService defines all API integration methods', () => {
  const serviceSource = fs.readFileSync(
    path.join(projectRoot, 'src', 'services', 'careerDiscoveryService.js'),
    'utf-8'
  );

  assert.match(serviceSource, /getStatus/, 'Service must define getStatus');
  assert.match(serviceSource, /saveProgress/, 'Service must define saveProgress');
  assert.match(serviceSource, /saveAnswer/, 'Service must define saveAnswer');
  assert.match(serviceSource, /generateAssessment/, 'Service must define generateAssessment');
  assert.match(serviceSource, /submitAssessment/, 'Service must define submitAssessment');
  assert.match(serviceSource, /generateRoadmap/, 'Service must define generateRoadmap');
  assert.match(serviceSource, /updateRoadmapStage/, 'Service must define updateRoadmapStage');
  assert.match(serviceSource, /resetDiscovery/, 'Service must define resetDiscovery');
  assert.match(serviceSource, /getSummary/, 'Service must define getSummary');
});

test('App.jsx registers Career Discovery page and routes', () => {
  const appSource = fs.readFileSync(
    path.join(projectRoot, 'src', 'App.jsx'),
    'utf-8'
  );

  assert.match(appSource, /CareerDiscoveryPage/, 'App.jsx must import CareerDiscoveryPage');
  assert.match(appSource, /path="\/career-discovery"/, 'App.jsx must register /career-discovery route');
  assert.match(appSource, /path="\/features\/career-discovery"/, 'App.jsx must register /features/career-discovery route');
});

test('StudentLayout lists Career Discovery as step 1 and Resume Templates under More tools', () => {
  const layoutSource = fs.readFileSync(
    path.join(projectRoot, 'src', 'layouts', 'StudentLayout', 'index.jsx'),
    'utf-8'
  );

  assert.match(layoutSource, /name:\s*'Career Discovery'/, 'Sidebar must include Career Discovery');
  assert.match(layoutSource, /path:\s*'\/career-discovery'/, 'Sidebar must link to /career-discovery');

  // UX revamp (docs/ux-revamp/decisions.md): sidebar groups are "Your 5 steps", "More tools", "My stuff".
  assert.match(layoutSource, /title:\s*'Your 5 steps'[\s\S]*name:\s*'Career Discovery',\s*step:\s*1/, 'Career Discovery must be step 1');
  assert.match(layoutSource, /title:\s*'More tools'[\s\S]*name:\s*'Resume Templates'/, 'Resume Templates must be under More tools');
});

test('DashboardPage includes Career Discovery start card and the journey strip', () => {
  const dashboardSource = fs.readFileSync(
    path.join(projectRoot, 'src', 'pages', 'student', 'DashboardPage.jsx'),
    'utf-8'
  );

  assert.match(dashboardSource, /careerDiscoveryService/, 'DashboardPage must use careerDiscoveryService');
  assert.match(dashboardSource, /to="\/career-discovery"/, 'DashboardPage must link to /career-discovery');
  assert.match(dashboardSource, /Your career journey starts here/, 'DashboardPage must include the Career Discovery start card');
  assert.match(dashboardSource, /Discover My Career Path/, 'DashboardPage must include discovery CTA');

  // UX revamp: the quick actions bar was replaced by the journey strip, which always starts with Career Discovery.
  assert.match(dashboardSource, /JourneyStrip/, 'Dashboard must render the 5-step journey strip');
});

test('PublicNavbar and HomePage feature Career Discovery and exclude Resume Templates from Features', () => {
  const navbarSource = fs.readFileSync(
    path.join(projectRoot, 'src', 'components', 'navbar', 'PublicNavbar.jsx'),
    'utf-8'
  );
  assert.match(navbarSource, /name:\s*'Career Discovery'/, 'PublicNavbar must feature Career Discovery');
  assert.match(navbarSource, /path:\s*'\/features\/career-discovery'/, 'PublicNavbar must link to /features/career-discovery');

  const homeSource = fs.readFileSync(
    path.join(projectRoot, 'src', 'pages', 'public', 'HomePage.jsx'),
    'utf-8'
  );
  // UX revamp: Home lists tools from constants/journey.js and promotes Career Discovery as the starting point.
  assert.match(homeSource, /Career Discovery/, 'HomePage must promote Career Discovery');
  assert.match(homeSource, /TOOLS\.map/, 'HomePage must render the shared tool list');
  assert.match(homeSource, /to="\/career-discovery"/, 'HomePage must link to /career-discovery');
});

test('CareerGuidanceWelcomeModal renders complete onboarding content, benefits, metadata, and CTAs', () => {
  const modalSource = fs.readFileSync(
    path.join(projectRoot, 'src', 'components', 'dashboard', 'CareerGuidanceWelcomeModal.jsx'),
    'utf-8'
  );

  assert.match(modalSource, /Your Career Journey Starts Here!/, 'Modal must display title');
  assert.match(modalSource, /Discover your strengths, explore career opportunities/, 'Modal must display description');
  assert.match(modalSource, /Discover career paths matching your interests/, 'Benefit 1 must be present');
  assert.match(modalSource, /Understand your current technical skills/, 'Benefit 2 must be present');
  assert.match(modalSource, /Identify skills you need to improve/, 'Benefit 3 must be present');
  assert.match(modalSource, /Receive a personalized learning and career roadmap/, 'Benefit 4 must be present');
  assert.match(modalSource, /Estimated duration:[\s\S]*3[-–]5 minutes/, 'Estimated duration must be 3-5 min');
  assert.match(modalSource, /5-question indicative assessment/, 'Assessment detail must specify 5 questions');
  assert.match(modalSource, /Discover My Career Path/, 'Primary CTA must be Discover My Career Path');
  assert.match(modalSource, /I'll Explore AspirePath First/, 'Secondary CTA must be I\'ll Explore AspirePath First');
});

test('DashboardPage and RegisterPage seamlessly coordinate Career Guidance onboarding, reminders, and summary', () => {
  const registerSource = fs.readFileSync(
    path.join(projectRoot, 'src', 'pages', 'auth', 'RegisterPage.jsx'),
    'utf-8'
  );
  assert.match(
    registerSource,
    /fromRegistration:\s*true/,
    'RegisterPage must set fromRegistration flag upon successful registration'
  );

  const dashboardSource = fs.readFileSync(
    path.join(projectRoot, 'src', 'pages', 'student', 'DashboardPage.jsx'),
    'utf-8'
  );

  assert.match(dashboardSource, /CareerGuidanceWelcomeModal/, 'DashboardPage must import CareerGuidanceWelcomeModal');
  assert.match(dashboardSource, /user\.role === 'ADMIN'/, 'DashboardPage must suppress onboarding for ADMIN users');
  assert.match(dashboardSource, /NextStepCard/, 'DashboardPage must show the next step once the start card is dismissed');
  assert.match(dashboardSource, /Start Career Discovery/, 'DashboardPage must provide Start Career Discovery action');
  assert.match(dashboardSource, /View My Career Roadmap/, 'DashboardPage must provide View My Career Roadmap for completed students');
  assert.match(dashboardSource, /Recommended Roles/, 'DashboardPage must show recommended roles in summary');
  assert.match(dashboardSource, /Key Strengths/, 'DashboardPage must show strengths in summary');
  assert.match(dashboardSource, /Skill Gaps to Prioritize/, 'DashboardPage must show skill gaps in summary');
});
