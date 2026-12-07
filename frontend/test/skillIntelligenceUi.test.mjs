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

test('old tab links open the matching new tab', async () => {
  const { tabFromParam, SKILL_TABS } = await import('../src/utils/skillTabs.js');
  assert.deepEqual(SKILL_TABS.map((t) => t.key), ['overview', 'learn', 'roadmap', 'projects', 'skills']);
  assert.equal(tabFromParam(null), 'overview');
  assert.equal(tabFromParam('fit'), 'overview');
  assert.equal(tabFromParam('gaps'), 'learn');
  assert.equal(tabFromParam('recommendations'), 'learn');
  assert.equal(tabFromParam('resources'), 'learn');
  assert.equal(tabFromParam('mentor'), 'overview');
  assert.equal(tabFromParam('Roadmap'), 'roadmap');
  assert.equal(tabFromParam('nonsense'), 'overview');
});

test('arrow keys, Home and End move between tabs', async () => {
  const { tabAfterKey } = await import('../src/utils/skillTabs.js');
  assert.equal(tabAfterKey('overview', 'ArrowRight'), 'learn');
  assert.equal(tabAfterKey('skills', 'ArrowRight'), 'overview');
  assert.equal(tabAfterKey('overview', 'ArrowLeft'), 'skills');
  assert.equal(tabAfterKey('roadmap', 'Home'), 'overview');
  assert.equal(tabAfterKey('roadmap', 'End'), 'skills');
  assert.equal(tabAfterKey('roadmap', 'Enter'), null);
});

test('a student without a target role is asked to pick one, not shown a made-up role', () => {
  const page = read('src', 'pages', 'student', 'SkillIntelligencePage.jsx');
  assert.doesNotMatch(page, /const activeRoleTitle = .*'Frontend Developer'/);
  assert.match(page, /Pick the role you are aiming for/);
  assert.match(page, /\{!needsRole && \(/);
});
