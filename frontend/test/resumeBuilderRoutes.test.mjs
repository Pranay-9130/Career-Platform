import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('resume builder routes render the builder instead of redirecting', () => {
  const app = read('src/App.jsx');
  assert.match(app, /path="\/resume-builder" element={<ResumeListPage \/>}/);
  assert.match(app, /path="\/resume-builder\/:id" element={<ResumeEditorPage \/>}/);
  assert.doesNotMatch(app, /path="\/resume-builder" element={<Navigate/);
});

test('student navigation links to the resume builder', () => {
  const layout = read('src/layouts/StudentLayout/index.jsx');
  assert.match(layout, /name: 'Resume Builder',\s*path: '\/resume-builder'/);
});

test('service talks to the owner scoped resume builder API', () => {
  const src = read('src/services/resumeBuilderService.js');
  for (const route of ['/resumes`', '/import`', '/duplicate`', '/export`']) assert.ok(src.includes(route), route);
  assert.match(src, /responseType: 'blob'/);
});

test('Check with ATS saves first and hands the id to the analyzer', () => {
  const editor = read('src/pages/student/resumeBuilder/ResumeEditorPage.jsx');
  const ats = editor.slice(editor.indexOf('const checkWithAts'));
  assert.ok(ats.indexOf('flushOrWarn') < ats.indexOf('navigate('), 'flush before navigating');
  assert.match(ats, /\/ats-analyzer\?resume_id=/);
  assert.match(read('src/pages/student/AtsAnalyzerPage.jsx'), /searchParams\.get\('resume_id'\)/);
});

test('builder copy has no em or en dashes', () => {
  const dir = path.join(root, 'src/pages/student/resumeBuilder');
  const files = fs.readdirSync(dir).map((f) => path.join(dir, f));
  files.push(path.join(root, 'src/utils/resumeDocument.js'), path.join(root, 'src/utils/autosave.js'));
  for (const file of files) {
    assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /[\u2013\u2014]/, path.basename(file));
  }
});
