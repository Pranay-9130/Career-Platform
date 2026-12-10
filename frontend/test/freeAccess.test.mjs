import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('badge has a free variant that differs from the difficulty colours', () => {
  const badge = read('../src/components/common/Badge.jsx');
  const styles = badge.match(/const variantStyles = \{([\s\S]*?)\};/)[1];
  const free = styles.match(/free: '([^']+)'/);
  assert.ok(free, 'Badge needs a free variant');
  const approved = styles.match(/approved: '([^']+)'/)[1];
  assert.notEqual(free[1], approved, 'Free must not look like the Beginner badge');
});

test('project cards show the Free access indicator', () => {
  const card = read('../src/components/cards/ProjectCard.jsx');
  assert.match(card, /<Badge variant="free"[^>]*>\s*Free\s*<\/Badge>/);
});

test('project page shows Free access and makes no open-source claim', () => {
  const page = read('../src/pages/public/ProjectDetailPage.jsx');
  assert.match(page, /<Badge variant="free"[^>]*>\s*Free access\s*<\/Badge>/);
  assert.doesNotMatch(page, /open-source for verified students/);
});
