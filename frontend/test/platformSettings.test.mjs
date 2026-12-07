import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_SETTINGS, enabledFormats, enabledTools, pickFormat } from '../src/utils/platformSettings.js';

const tools = [{ id: 'attendance' }, { id: 'cgpa' }, { id: 'salary' }];

test('tools turned off are hidden, missing flags count as on', () => {
  assert.deepEqual(enabledTools(tools, { survival_tools: { cgpa: false } }).map((t) => t.id), ['attendance', 'salary']);
  assert.deepEqual(enabledTools(tools, { survival_tools: { attendance: false, cgpa: false, salary: false } }), tools);
  assert.equal(enabledTools(tools).length, 3);
});

test('formats fall back to all and the preferred one is kept when on', () => {
  assert.deepEqual(enabledFormats({ resume_formats: ['technical'] }), ['technical']);
  assert.deepEqual(enabledFormats({ resume_formats: ['bogus'] }), ['classic', 'modern', 'technical']);
  assert.equal(pickFormat('classic', ['modern', 'technical']), 'modern');
  assert.equal(pickFormat('modern', ['modern']), 'modern');
  assert.deepEqual(DEFAULT_SETTINGS.upload_limits, { project_zip_mb: 50, project_image_mb: 5 });
});

test('kit, chooser and admin page use the settings', () => {
  const kit = readFileSync(new URL('../src/pages/public/CollegeSurvivalKitPage.jsx', import.meta.url), 'utf8');
  assert.match(kit, /enabledTools\(SURVIVAL_TOOLS, settings\)/);
  const list = readFileSync(new URL('../src/pages/student/resumeBuilder/ResumeListPage.jsx', import.meta.url), 'utf8');
  assert.match(list, /formats\.includes\(id\)/);
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
  assert.match(app, /path="settings"/);
  const layout = readFileSync(new URL('../src/layouts/AdminLayout/index.jsx', import.meta.url), 'utf8');
  assert.match(layout, /\/admin\/settings/);
});
