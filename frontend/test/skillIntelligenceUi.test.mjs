import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (...p) => fs.readFileSync(path.join(root, ...p), 'utf-8');

test('the OS dark theme does not switch parts of the app to dark colours', async () => {
  const config = (await import('../tailwind.config.js')).default;
  assert.equal(config.darkMode, 'class');
  assert.doesNotMatch(read('src', 'pages', 'student', 'SkillIntelligencePage.jsx'), /\bdark:/);
});

test('scrollbar helper classes used by the pages exist', () => {
  const css = read('src', 'index.css');
  assert.match(css, /\.scrollbar-none\s*\{/);
  assert.match(css, /\.scrollbar-thin\s*\{/);
});
