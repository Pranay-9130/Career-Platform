import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { RESUME_FORMAT_TEXT } from '../src/constants/resumeFormats.js';
import { DEFAULT_SETTINGS, formatDetail, formatUsageText } from '../src/utils/platformSettings.js';
import { TEMPLATES } from '../src/utils/resumeDocument.js';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('built-in format text is the same on both sides', () => {
  const py = read('../../backend/app/services/platform_settings.py');
  for (const [id, { name, description }] of Object.entries(RESUME_FORMAT_TEXT)) {
    assert.ok(py.includes(`"${id}": ("${name}", "${description}")`), id);
    assert.equal(TEMPLATES[id].name, name);
    assert.equal(TEMPLATES[id].description, description);
  }
  assert.deepEqual(DEFAULT_SETTINGS.resume_format_details, RESUME_FORMAT_TEXT);
});

test('format names come from settings, else the built-in text', () => {
  assert.deepEqual(formatDetail('modern'), RESUME_FORMAT_TEXT.modern);
  const settings = { resume_format_details: { modern: { name: ' Campus Modern ', description: '' } } };
  assert.deepEqual(formatDetail('modern', settings), {
    name: 'Campus Modern', description: RESUME_FORMAT_TEXT.modern.description,
  });
  assert.deepEqual(formatDetail('classic', settings), RESUME_FORMAT_TEXT.classic);
  assert.deepEqual(formatDetail('classic', null), RESUME_FORMAT_TEXT.classic);
  assert.deepEqual(formatDetail('unknown'), { name: 'unknown', description: '' });
});

test('format usage reads plainly', () => {
  assert.equal(formatUsageText({ resumes: 3, pdf_exports: 5, docx_exports: 1 }),
    '3 resumes, 5 PDF and 1 Word downloads');
  assert.equal(formatUsageText({ resumes: 1, pdf_exports: 0, docx_exports: 0 }), '1 resume, 0 PDF and 0 Word downloads');
  assert.equal(formatUsageText(undefined), '');
});

test('the chooser, the editor and settings use the admin names', () => {
  const list = read('../src/pages/student/resumeBuilder/ResumeListPage.jsx');
  assert.match(list, /formatDetail\(id, settings\)/);
  assert.match(list, /formatDetail\(resolveTemplate\(item\.template_id\), settings\)\.name/);
  const editor = read('../src/pages/student/resumeBuilder/ResumeEditorPage.jsx');
  // Only formats that are on, plus the one this resume already uses.
  assert.match(editor, /formats\.includes\(id\) \|\| id === value/);
  assert.match(editor, /formatDetail\(id, settings\)/);
  const page = read('../src/pages/admin/AdminSettingsPage.jsx');
  assert.match(page, /api\.get\('\/admin\/settings\/resume-format-usage'\)/);
  assert.match(page, /setFormatDetail\(id, 'name', e\.target\.value\)/);
  assert.match(page, /setFormatDetail\(id, 'description', e\.target\.value\)/);
  assert.doesNotMatch(page, /FORMAT_LABELS/);
});

test('admins see downloads per template', () => {
  const dashboard = read('../src/pages/admin/AdminDashboardPage.jsx');
  assert.match(dashboard, /tpl\.download_count/);
});
