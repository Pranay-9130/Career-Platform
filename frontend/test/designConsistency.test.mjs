import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcFiles = [];
const walk = (dir) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (/\.(jsx?|css)$/.test(entry.name)) srcFiles.push(full);
  }
};
walk(path.join(root, 'src'));
const read = (f) => fs.readFileSync(f, 'utf8');

test('dark mode follows a class, not the OS setting', () => {
  assert.match(read(path.join(root, 'tailwind.config.js')), /darkMode:\s*'class'/);
});

test('no stray dark: classes in pages', () => {
  const hits = srcFiles.filter((f) => /\sdark:[a-z]/.test(read(f)));
  assert.deepEqual(hits.map((f) => path.relative(root, f)), []);
});

test('one brand blue: no sky-600 fill or focus ring in global css', () => {
  const css = read(path.join(root, 'src', 'index.css'));
  assert.doesNotMatch(css, /#0284c7/i);
  assert.match(css, /outline: 2px solid #2563EB/);
});

test('primary button hover is darker than its base', () => {
  const btn = read(path.join(root, 'src', 'components', 'common', 'Button.jsx'));
  assert.match(btn, /bg-brand-primary text-white hover:bg-blue-700/);
});

test('errors use red, not rose (except project category themes)', () => {
  const hits = srcFiles
    .filter((f) => !f.endsWith('ProjectDetailPage.jsx') && !f.includes('DesignSystem'))
    .filter((f) => /\brose-\d/.test(read(f)));
  assert.deepEqual(hits.map((f) => path.relative(root, f)), []);
});
