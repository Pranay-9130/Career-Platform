import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PROJECT_CATEGORIES } from '../src/constants/projectCategories.js';

test('frontend categories match the backend list', () => {
  const py = readFileSync(new URL('../../backend/app/core/project_categories.py', import.meta.url), 'utf8');
  const backend = [...py.matchAll(/^\s+"([^"]+)",\s*$/gm)].map((m) => m[1]);
  assert.deepEqual(PROJECT_CATEGORIES, backend);
});

test('discovery, submission and the catalog use the admin category list', () => {
  for (const path of [
    '../src/pages/public/ProjectsPage.jsx',
    '../src/pages/student/ProjectSubmissionPage.jsx',
    '../src/pages/admin/AdminProjectCatalogPage.jsx',
  ]) {
    const src = readFileSync(new URL(path, import.meta.url), 'utf8');
    assert.match(src, /projectCategories\(/);
  }
});

test('cards show a featured badge and the catalog page is routed', () => {
  const card = readFileSync(new URL('../src/components/cards/ProjectCard.jsx', import.meta.url), 'utf8');
  assert.match(card, /is_featured \?/);
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
  assert.match(app, /path="project-catalog"/);
  const layout = readFileSync(new URL('../src/layouts/AdminLayout/index.jsx', import.meta.url), 'utf8');
  assert.match(layout, /\/admin\/project-catalog/);
});
