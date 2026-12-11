import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const page = fs.readFileSync(path.join(root, 'src/pages/public/TemplatesPage.jsx'), 'utf8');

test('templates with a Word file offer PDF and Word downloads', () => {
  assert.match(page, /tpl\.docx_download_url && \(/);
  assert.match(page, /handleDownloadTemplate\(tpl, 'word'\)/);
  assert.match(page, /template\.docx_download_url : template\.download_url/);
  assert.match(page, /\.docx`/);
});

test('admin templates page has a button that loads the built-in templates', () => {
  const page = fs.readFileSync(path.join(root, 'src/pages/admin/AdminDashboardPage.jsx'), 'utf8');
  assert.match(page, /onClick=\{handleSeedScreenshotTemplates\}[\s\S]{0,400}Add built-in templates/);
});
