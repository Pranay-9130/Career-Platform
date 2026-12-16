import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('admins review college requests in their own tab', () => {
  assert.match(read('src/pages/admin/AdminCollegesPage.jsx'), /<CollegeRequestsTab \/>/);
  const tab = read('src/components/admin/CollegeRequestsTab.jsx');
  assert.match(tab, /adminDecideCollegeRequest/);
  assert.match(tab, /disabled={!reason.trim\(\)}/);
});
