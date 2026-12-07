import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const pages = [
  '../src/pages/student/PlacementPrepLandingPage.jsx',
  '../src/pages/student/PlacementPrepRolePage.jsx',
];

test('role pages render every icon the seeded guides use', () => {
  for (const page of pages) {
    const src = readFileSync(new URL(page, import.meta.url), 'utf8');
    for (const icon of ['terminal', 'code', 'layout', 'cpu', 'barchart3', 'layers']) {
      assert.match(src, new RegExp(`case '${icon}':`), `${page} handles ${icon}`);
    }
  }
});
