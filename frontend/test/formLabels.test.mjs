import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { unlabeledControls } from './support/unlabeledControls.mjs';

// Every form field in these files has a name screen readers can announce.
const LABELED_FILES = [
  'src/pages/admin/AdminAnnouncementsPage.jsx',
  'src/pages/admin/AdminDashboardPage.jsx',
  'src/pages/admin/AdminPlacementPrepPage.jsx',
  'src/components/survivalKit/AttendanceCalculator.jsx',
  'src/components/survivalKit/CgpaCalculator.jsx',
  'src/components/survivalKit/MarksCalculator.jsx',
  'src/components/survivalKit/PlacementEligibilityChecker.jsx',
  'src/components/survivalKit/SalaryCalculator.jsx',
  'src/components/discovery/ProjectFilterSidebar.jsx',
  'src/pages/public/JobsPage.jsx',
  'src/pages/public/ProjectsPage.jsx',
  'src/pages/student/ApplicationsPage.jsx',
  'src/pages/student/AtsAnalyzerPage.jsx',
  'src/pages/student/CareerDiscoveryPage.jsx',
  'src/pages/student/MyProjectsPage.jsx',
  'src/pages/student/PlacementPrepLandingPage.jsx',
  'src/pages/student/PlacementPrepRolePage.jsx',
  'src/pages/student/SavedWorkspacePage.jsx',
  'src/pages/student/SkillIntelligencePage.jsx',
];

for (const file of LABELED_FILES) {
  test(`form fields in ${file} have accessible names`, () => {
    const path = fileURLToPath(new URL(`../${file}`, import.meta.url));
    assert.deepEqual(unlabeledControls(path), []);
  });
}
